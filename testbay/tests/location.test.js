/**
 * 定位模拟工具测试。
 *
 * 全部离线跑：`adbRead` / `resolveSerial` / `sleep` 走依赖注入，不碰真机。
 * 重点覆盖三件事：
 * 1. `dumpsys location` 解析不能被 fused 段带偏（这是最容易错的地方）
 * 2. 注入是**持久**的：provider 空闲时回读不到 ≠ 没生效，必须返回 queued 而不是报错
 * 3. 命令返回 KO 才是真失败，不能吞
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  CITY_PRESETS,
  gpsSection,
  locationMock,
  parseGpsLocation,
  resolveTarget,
  sameCoord,
} from '../main/tools/location.js';

const SERIAL = 'emulator-5554';
const TARGET = CITY_PRESETS.zhuhai;

/** gps 在前、fused 在后：正常顺序，坐标就是目标值 */
const DUMPS_GPS_HIT = `Current Location Manager state:
  Location Listeners:
    Record[Passive, com.gree.app.dispatch, HIGH_ACCURACY]
  gps provider:
    last location=Location[gps 22.253092,113.531662 hAcc=5.0 et=+1d2h3m4s567ms alt=20.0 vel=5.0]
    mStarted=true
    ProviderRequest[@0, HIGH_ACCURACY]
  fused provider:
    last location=Location[fused 39.904200,116.407396 hAcc=30 et=+1d2h3m4s567ms alt=0.0 vel=0.0]
    mStarted=false
    ProviderRequest[OFF]
`;

/** fused 在前、gps 在后：顺序反过来也不能取错 */
const DUMPS_FUSED_FIRST = `Current Location Manager state:
  fused provider:
    last location=Location[fused 39.904200,116.407396 hAcc=30 et=+1d2h3m4s567ms alt=0.0 vel=0.0]
    mStarted=false
    ProviderRequest[OFF]
  gps provider:
    last location=Location[gps 22.253092,113.531662 hAcc=5.0 et=+1d2h3m4s567ms alt=20.0 vel=5.0]
    mStarted=true
    ProviderRequest[@0, HIGH_ACCURACY]
`;

/** provider 空闲：last location 还是上一次的旧值，请求窗口是 OFF */
const DUMPS_IDLE = `Current Location Manager state:
  gps provider:
    last location=Location[gps 22.9,113.0 hAcc=5.0 et=+1d1h2m3s456ms alt=20.0 vel=5.0]
    mStarted=false
    ProviderRequest[OFF]
`;

function makeConfig() {
  return { adb: 'adb.exe', defaultSerial: SERIAL };
}

/**
 * 假 adb：`dumpsys` 按「第几次 dumpsys」返回不同文本（可以是函数）。
 * 注意 locationMock 会先读一次 before 快照，所以注入后的回读是第 2 次。
 */
function fakeAdb(dumpsys, emuStdout = 'OK\n') {
  const calls = [];
  const read = async (_config, _serial, args = []) => {
    const line = args.join(' ');
    calls.push(line);
    if (args[0] === 'emu') return { code: 0, stdout: emuStdout, stderr: '' };
    if (args[0] === 'shell' && args[1] === 'dumpsys') {
      const seen = calls.filter((item) => item.startsWith('shell dumpsys')).length;
      const text = typeof dumpsys === 'function' ? dumpsys(seen) : dumpsys;
      return { code: 0, stdout: text, stderr: '' };
    }
    return { code: 0, stdout: '', stderr: '' };
  };
  read.calls = calls;
  return read;
}

const noWait = async () => {};

test('gpsSection 只保留 gps 段，fused 段整段丢掉', () => {
  const section = gpsSection(DUMPS_GPS_HIT);
  assert.match(section, /gps provider:/);
  assert.match(section, /22\.253092/);
  assert.doesNotMatch(section, /fused provider:/);
  assert.doesNotMatch(section, /39\.904200/);
});

test('parseGpsLocation 取 gps 的 last location，不被 fused 覆盖', () => {
  const a = parseGpsLocation(DUMPS_GPS_HIT);
  assert.equal(a.lat, 22.253092);
  assert.equal(a.lon, 113.531662);
  assert.equal(a.accuracy, 5);
  assert.equal(a.et, '+1d2h3m4s567ms');
  assert.equal(a.requesting, true);

  const b = parseGpsLocation(DUMPS_FUSED_FIRST);
  assert.equal(b.lat, 22.253092, 'fused 在前时也要拿到 gps 的坐标');
  assert.equal(b.lon, 113.531662);
});

test('parseGpsLocation 识别 provider 空闲', () => {
  const state = parseGpsLocation(DUMPS_IDLE);
  assert.equal(state.lat, 22.9);
  assert.equal(state.et, '+1d1h2m3s456ms');
  assert.equal(state.requesting, false);
  assert.equal(state.started, false);
});

test('parseGpsLocation 没有 gps 段 / 空文本时返回空结构', () => {
  assert.equal(parseGpsLocation(''), null);
  assert.equal(parseGpsLocation(null), null);
  const noLocation = parseGpsLocation('  gps provider:\n    mStarted=false\n    ProviderRequest[OFF]\n');
  assert.equal(noLocation.lat, null);
  assert.equal(noLocation.et, null);
  assert.equal(noLocation.requesting, false);
});

test('sameCoord 用 1e-4 度容差', () => {
  assert.equal(sameCoord({ lat: 22.253092, lon: 113.531662 }, 22.253092, 113.531662), true);
  assert.equal(sameCoord({ lat: 22.25319, lon: 113.5317 }, 22.253092, 113.531662), true, '约 11 米内算命中');
  assert.equal(sameCoord({ lat: 22.9, lon: 113.0 }, 22.253092, 113.531662), false);
  assert.equal(sameCoord(null, 22.25, 113.53), false);
});

test('resolveTarget 用城市预设填坐标', () => {
  const target = resolveTarget({ city: 'zhuhai' });
  assert.equal(target.lat, TARGET.lat);
  assert.equal(target.lon, TARGET.lon);
  assert.equal(target.label, '珠海');
  assert.equal(target.alt, 20);
  assert.equal(target.velocity, 5);
});

test('resolveTarget 显式 lat/lon 覆盖城市预设', () => {
  const target = resolveTarget({ city: 'zhuhai', lat: 23.1, lon: 113.2 });
  assert.equal(target.lat, 23.1);
  assert.equal(target.lon, 113.2);
});

test('resolveTarget 拒绝未知城市、缺坐标、越界坐标', () => {
  assert.throws(() => resolveTarget({ city: 'atlantis' }), (error) => {
    assert.equal(error.code, 'E_LOCATION_INVALID');
    assert.match(error.hint, /zhuhai/);
    return true;
  });
  assert.throws(() => resolveTarget({}), /缺少目标坐标/);
  assert.throws(() => resolveTarget({ lat: 91, lon: 113 }), /纬度超出范围/);
  assert.throws(() => resolveTarget({ lat: 22, lon: 181 }), /经度超出范围/);
});

test('注入一次，回读被本次刷新 → state=applied', async () => {
  // 第 1 次是 before 快照（旧值），第 2 次是注入后的回读（目标值，et 也变了）
  const adb = fakeAdb((seen) => (seen === 1 ? DUMPS_IDLE : DUMPS_GPS_HIT));
  const result = await locationMock(makeConfig(), { city: 'zhuhai' }, {
    adbRead: adb,
    resolveSerial: async () => SERIAL,
    sleep: noWait,
  });

  assert.equal(result.verified, true);
  assert.equal(result.state, 'applied');
  assert.equal(result.injected, 1, '默认只注入一次，不循环');
  assert.equal(result.hint, '');
  assert.equal(result.serial, SERIAL);
  assert.equal(result.requested.city, 'zhuhai');
  assert.deepEqual(
    { lat: result.applied.lat, lon: result.applied.lon, accuracy: result.applied.accuracy },
    { lat: TARGET.lat, lon: TARGET.lon, accuracy: 5 },
  );

  // 注入命令必须是「经度在前」，写反了会静默落到错误位置
  const inject = adb.calls.find((line) => line.startsWith('emu geo fix'));
  assert.equal(inject, `emu geo fix ${TARGET.lon.toFixed(6)} ${TARGET.lat.toFixed(6)} 20.000000 8 5.000000`);
});

test('模拟器本就在目标坐标 → state=already，不误报为本次刷新', async () => {
  const adb = fakeAdb(DUMPS_GPS_HIT);
  const result = await locationMock(makeConfig(), { city: 'zhuhai' }, {
    adbRead: adb,
    resolveSerial: async () => SERIAL,
    sleep: noWait,
  });

  assert.equal(result.verified, true);
  assert.equal(result.state, 'already');
  assert.match(result.hint, /此前已在该坐标/);
});

test('provider 空闲、回读不到 → 返回 queued 而不是报错', async () => {
  const adb = fakeAdb(DUMPS_IDLE);
  const result = await locationMock(makeConfig(), { city: 'zhuhai' }, {
    adbRead: adb,
    resolveSerial: async () => SERIAL,
    sleep: noWait,
  });

  assert.equal(result.verified, false);
  assert.equal(result.state, 'queued', '注入是持久的，读不到回读值不算失败');
  assert.equal(result.applied, null);
  assert.equal(result.injected, 1);
  assert.match(result.hint, /持久有效/);
  assert.equal(result.observed.lat, 22.9, '要把当前回读到的旧坐标带回来便于排查');

  // 默认不该为了等窗口而空转
  assert.equal(adb.calls.filter((line) => line.startsWith('emu geo fix')).length, 1);
});

test('显式 wait>0 时才循环重试，命中即返回', async () => {
  // before=IDLE，注入后第 2、3 次仍 IDLE，第 4 次才变成目标值
  const adb = fakeAdb((seen) => (seen >= 4 ? DUMPS_GPS_HIT : DUMPS_IDLE));
  const result = await locationMock(makeConfig(), { lat: TARGET.lat, lon: TARGET.lon, wait: 5 }, {
    adbRead: adb,
    resolveSerial: async () => SERIAL,
    sleep: noWait,
  });

  assert.equal(result.verified, true);
  assert.equal(result.state, 'applied');
  assert.ok(result.injected >= 2, `应重试过，实际 ${result.injected} 次`);
});

test('模拟器回 KO 时立即失败，不吞错', async () => {
  const adb = fakeAdb(DUMPS_GPS_HIT, 'KO: unknown command\n');

  const startedAt = Date.now();
  await assert.rejects(
    () => locationMock(makeConfig(), { city: 'zhuhai' }, {
      adbRead: adb,
      resolveSerial: async () => SERIAL,
      sleep: noWait,
    }),
    (error) => {
      assert.equal(error.code, 'E_LOCATION_NOT_APPLIED');
      assert.match(error.message, /拒绝了定位注入/);
      return true;
    },
  );
  assert.ok(Date.now() - startedAt < 2000, 'KO 属于致命错误，不该重试到超时');
});

test('真机（非 emulator-*）直接报 E_EMULATOR_REQUIRED', async () => {
  await assert.rejects(
    () => locationMock(makeConfig(), { city: 'zhuhai' }, {
      adbRead: fakeAdb(DUMPS_GPS_HIT),
      resolveSerial: async () => 'R58M12345',
      sleep: noWait,
    }),
    (error) => {
      assert.equal(error.code, 'E_EMULATOR_REQUIRED');
      assert.match(error.hint, /mock location/);
      return true;
    },
  );
});
