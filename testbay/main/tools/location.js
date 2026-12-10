/**
 * `cwz_location_mock`：把模拟器 GPS 定位改到指定坐标。
 *
 * **为什么需要这个工具**：模拟器默认没有定位。强依赖定位的 app（格力云派工）
 * 在提交前的本地校验里直接拦「当前定位信息异常，请确保网络通畅」，请求根本
 * 发不出去 —— 看起来像网络问题，其实是定位为空。手工敲 `adb emu geo fix`
 * 能绕过，但坑极多，所以做成工具。
 *
 * **四条实测事实决定了实现方式**（2026-12-09 实测，Android 12 / API 31）：
 *
 * 1. 参数顺序是「经度在前」：`geo fix <lon> <lat> [alt] [satellites] [velocity]`。
 *    写反了同样返回 `OK`，坐标却落在错误位置 —— 所以**必须回读校验**，
 *    不能信命令回显。
 * 2. **注入是持久的，不是几秒的窗口**。14:58 注入珠海，15:07 再采集仍能拿到
 *    珠海省市区。坐标写进 emulator 的 GPS 状态后就一直有效，直到再次注入或
 *    模拟器重启。所以一次调用即可，不需要循环注入、也不需要人去卡时机。
 *    （此前「窗口约 5 秒」的判断是错的：那是 app 单次定位请求持续的时间，
 *    不是坐标有效期。）
 * 3. 但 `dumpsys location` 的 `last location` **只在 provider 活跃时刷新**。
 *    `ProviderRequest[OFF]` 时注入完立刻回读，拿到的还是上一次的旧坐标 ——
 *    这不代表注入没生效，只是没有新的 report 输出。因此回读只能当「强证据」，
 *    读不到时归为 `queued`（已下发待生效），**不能报失败**。
 * 4. `satellites` 参数完全无效：传 8 还是 12，`dumpsys` 恒为 0，腾讯定位 SDK
 *    也不因此拒绝。所以不对外暴露该参数，命令里固定占位。
 *
 * **坐标必须落在陆地**：注入海面（如 113.50, 22.20 珠海机场西南海域）会拿到
 * GPS 坐标但逆地理编码返回空，表现为「定位有值、省市区为空」的假故障。
 */

import { adbRead, resolveSerial, tailText } from '../core/adb.js';
import { TestBayError } from '../core/errors.js';

/**
 * 常用城市预设（WGS-84 十进制度，取市中心；珠海为格力总部实测点）。
 *
 * 与 `testbay/ui/components/ToolPanel.vue` 里的 `CITY_OPTIONS` 保持一致，
 * 那份只用于界面下拉填数；MCP 侧走这里，两处新增城市时一起改。
 */
export const CITY_PRESETS = Object.freeze({
  zhuhai: { label: '珠海', lat: 22.253092, lon: 113.531662 },
  guangzhou: { label: '广州', lat: 23.1291, lon: 113.264398 },
  shenzhen: { label: '深圳', lat: 22.543099, lon: 114.057868 },
  foshan: { label: '佛山', lat: 23.021478, lon: 113.121435 },
  dongguan: { label: '东莞', lat: 23.020673, lon: 113.751799 },
  changsha: { label: '长沙', lat: 28.228209, lon: 112.938814 },
  wuhan: { label: '武汉', lat: 30.592849, lon: 114.305539 },
  chongqing: { label: '重庆', lat: 29.56301, lon: 106.551556 },
  hefei: { label: '合肥', lat: 31.820591, lon: 117.227219 },
  zhengzhou: { label: '郑州', lat: 34.7466, lon: 113.6254 },
  beijing: { label: '北京', lat: 39.9042, lon: 116.407396 },
  shanghai: { label: '上海', lat: 31.2304, lon: 121.473701 },
});

const DEFAULT_ALT = 20;
/**
 * `geo fix` 的 velocity 单位是**节（knots）**，不是 m/s。
 * 默认 5 节 ≈ 2.57 m/s —— 模拟器 dumpsys 与腾讯定位 SDK 里看到的 `vel=2.57222`
 * / `speed=2.572722` 就是这个换算结果（2026-12-09 在云派工定位调试页确认）。
 */
const DEFAULT_VELOCITY = 5;
/**
 * 默认不等待：注入是持久的，一次下发就够。
 * `wait > 0` 时才循环重试，只为「恰好 provider 活跃、想拿到回读强证据」的场景。
 */
const DEFAULT_WAIT_SECONDS = 0;
const MAX_WAIT_SECONDS = 120;
/** 重试间隔：只在 wait > 0 时用 */
const INJECT_INTERVAL_MS = 250;
/** 坐标容差：1e-4 度约 11 米，足够识别「注入了但没生效」 */
const COORD_TOLERANCE = 1e-4;

/** 按 provider 切段，只保留 gps 段（fused 段的 last location 长得不一样，但也别混进来） */
export function gpsSection(dumpsysText) {
  const text = typeof dumpsysText === 'string' ? dumpsysText : '';
  if (!text) return '';

  const kept = [];
  let inside = false;
  let found = false;
  for (const line of text.split(/\r?\n/)) {
    // 形如 `  gps provider:` / `  fused provider:`
    const head = /^\s*([a-z][a-z0-9_]*)\s+provider:/.exec(line);
    if (head) {
      inside = head[1] === 'gps';
      found = found || inside;
      if (inside) kept.push(line);
      continue;
    }
    if (inside) kept.push(line);
  }

  // 少数版本不按 provider 分段；退到全文，正则本身只认 `Location[gps ...]`
  return found ? kept.join('\n') : text;
}

/**
 * 从 `dumpsys location` 里读 GPS 状态。
 *
 * @param {string} dumpsysText
 * @returns {{lat: number|null, lon: number|null, accuracy: number|null, started: boolean, requesting: boolean, request: string} | null}
 *   `requesting` 为 true 表示 app 正在请求定位（`ProviderRequest` 不是 OFF），
 *   也就是「现在注入能被输出成 location report」的窗口。
 */
export function parseGpsLocation(dumpsysText) {
  const section = gpsSection(dumpsysText);
  if (!section) return null;

  const startedMatch = /mStarted=(true|false)/.exec(section);
  const requestMatch = /ProviderRequest\[([^\]]*)\]/.exec(section);
  const started = startedMatch ? startedMatch[1] === 'true' : false;
  const request = requestMatch ? requestMatch[1].trim() : '';
  const requesting = request ? !/^OFF\b/i.test(request) : started;

  // 取最后一次：多段/多次 dump 时以最新一条为准
  const matches = [
    ...section.matchAll(/last location=Location\[gps\s+(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)([^\]]*)\]/g),
  ];
  const last = matches.length ? matches[matches.length - 1] : null;
  if (!last) {
    return { lat: null, lon: null, accuracy: null, et: null, started, requesting, request };
  }

  const tail = last[3] || '';
  const accuracy = /hAcc=([\d.]+)/.exec(tail);
  // et 是这条 report 的 elapsedRealtime 时间戳，形如 `+1d2h3m4s567ms`。
  // 注入前后比对它，才能区分「这次注入刷出来的」和「原本就躺在那的旧值」。
  const et = /(?:^|\s)et=(\S+)/.exec(tail);
  return {
    lat: Number(last[1]),
    lon: Number(last[2]),
    accuracy: accuracy ? Number(accuracy[1]) : null,
    et: et ? et[1] : null,
    started,
    requesting,
    request,
  };
}

/** 坐标比较（容差 1e-4 度） */
export function sameCoord(state, lat, lon) {
  if (!state || !Number.isFinite(state.lat) || !Number.isFinite(state.lon)) return false;
  return Math.abs(state.lat - lat) <= COORD_TOLERANCE && Math.abs(state.lon - lon) <= COORD_TOLERANCE;
}

function toNumber(value, fallback = null) {
  if (value === null || value === undefined || value === '') return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : Number.NaN;
}

/**
 * 把入参归一成目标坐标：`city` 提供默认值，显式 `lat`/`lon` 优先。
 * @returns {{lat: number, lon: number, city: string|null, label: string|null, alt: number, velocity: number}}
 */
export function resolveTarget(options = {}) {
  const rawCity = typeof options.city === 'string' ? options.city.trim().toLowerCase() : '';
  const preset = rawCity ? CITY_PRESETS[rawCity] : null;
  if (rawCity && !preset) {
    throw new TestBayError(
      'E_LOCATION_INVALID',
      `未知的城市预设: ${options.city}`,
      `可选：${Object.keys(CITY_PRESETS).join(' / ')}，或直接给 lat / lon`,
    );
  }

  const lat = toNumber(options.lat, preset?.lat ?? null);
  const lon = toNumber(options.lon, preset?.lon ?? null);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    throw new TestBayError(
      'E_LOCATION_INVALID',
      '缺少目标坐标',
      '传 city（如 zhuhai）或同时给 lat 与 lon',
    );
  }
  if (lat < -90 || lat > 90) {
    throw new TestBayError('E_LOCATION_INVALID', `纬度超出范围: ${lat}`, '纬度取值 -90 ~ 90');
  }
  if (lon < -180 || lon > 180) {
    throw new TestBayError('E_LOCATION_INVALID', `经度超出范围: ${lon}`, '经度取值 -180 ~ 180');
  }

  const alt = toNumber(options.alt, DEFAULT_ALT);
  const velocity = toNumber(options.velocity, DEFAULT_VELOCITY);
  return {
    lat,
    lon,
    city: rawCity || null,
    label: preset?.label ?? null,
    alt: Number.isFinite(alt) ? alt : DEFAULT_ALT,
    velocity: Number.isFinite(velocity) ? velocity : DEFAULT_VELOCITY,
  };
}

/** 统一固定 6 位小数，避免科学计数法被 adb 解析成别的值 */
function coord(value) {
  return Number(value).toFixed(6);
}

function sleep(ms) {
  return new Promise((resolve) => { setTimeout(resolve, ms); });
}

/** 读一次 GPS 状态；任何 adb 异常都降级成 null（下一轮再试） */
async function readGps(config, serial, adb) {
  try {
    const result = await adb(config, serial, ['shell', 'dumpsys', 'location'], { timeout: 15 });
    if (result.code !== 0) return null;
    return parseGpsLocation(String(result.stdout ?? ''));
  } catch {
    return null;
  }
}

/**
 * 把定位改到目标坐标。
 *
 * 默认只注入一次就返回（毫秒级）。注入是**持久**的：坐标写进模拟器 GPS 状态后
 * 一直有效，直到再次注入或模拟器重启，所以不需要循环注入，也不需要人去卡时机。
 *
 * 回读只当强证据用：命中目标坐标返回 `state: 'applied'`（本次刷新）或
 * `'already'`（模拟器本来就在那）；读不到则返回 `state: 'queued'`（已下发待生效）
 * —— provider 空闲时 `last location` 不刷新，这是正常现象，**不报失败**。
 * 只有模拟器明确回 KO / adb 报错才抛错。
 *
 * @param {any} config
 * @param {{lat?: number|string, lon?: number|string, city?: string, alt?: number, velocity?: number,
 *          wait?: number, serial?: string|null}} options
 * @param {{adbRead?: Function, resolveSerial?: Function, sleep?: Function}} [deps]
 *   依赖注入只为测试能离线跑（与 `createInstallRunner` 同一套思路）
 * @returns {Promise<{serial: string, requested: object, applied: object|null, verified: boolean,
 *          state: 'applied'|'already'|'queued', injected: number, providerActive: boolean,
 *          elapsedMs: number, hint: string}>}
 */
export async function locationMock(config, options = {}, deps = {}) {
  const adb = deps.adbRead ?? adbRead;
  const pickSerial = deps.resolveSerial ?? resolveSerial;
  const wait = deps.sleep ?? sleep;

  const target = resolveTarget(options);

  const rawWait = toNumber(options.wait, DEFAULT_WAIT_SECONDS);
  const effectiveWait = Number.isFinite(rawWait)
    ? Math.min(Math.max(rawWait, 0), MAX_WAIT_SECONDS)
    : DEFAULT_WAIT_SECONDS;
  const deadline = Date.now() + effectiveWait * 1000;

  const serial = await pickSerial(config, options.serial ?? null);
  if (!serial.startsWith('emulator-')) {
    throw new TestBayError(
      'E_EMULATOR_REQUIRED',
      `geo fix 只对模拟器有效，当前设备是 ${serial}`,
      '真机请装 mock location 类 app；本工具仅支持 emulator-* 设备',
    );
  }

  const requested = {
    lat: target.lat,
    lon: target.lon,
    city: target.city,
    label: target.label,
  };

  // 注入前快照：比对 et 才能判断 last location 是这次刷新的，还是之前就躺在那
  const before = await readGps(config, serial, adb);

  const startedAt = Date.now();
  let injected = 0;
  let observed = null;
  let sawActive = false;

  while (true) {
    const result = await adb(
      config,
      serial,
      // 参数顺序：lon lat alt satellites velocity。satellites 实测无效，仅占位。
      ['emu', 'geo', 'fix', coord(target.lon), coord(target.lat), coord(target.alt), '8', coord(target.velocity)],
      { timeout: 10 },
    );
    const text = `${result.stdout ?? ''}\n${result.stderr ?? ''}`;
    if (result.code !== 0 || /^\s*KO\b/m.test(text)) {
      throw new TestBayError(
        'E_LOCATION_NOT_APPLIED',
        '模拟器拒绝了定位注入',
        tailText(result) || '确认模拟器仍在运行，且 adb 控制台命令可用',
      );
    }
    injected += 1;

    const after = await readGps(config, serial, adb);
    if (after) {
      observed = after;
      if (after.requesting) sawActive = true;
      if (sameCoord(after, target.lat, target.lon)) {
        const refreshed = !before || !before.et || !after.et
          || before.et !== after.et
          || !sameCoord(before, target.lat, target.lon);
        return {
          serial,
          requested,
          applied: { lat: after.lat, lon: after.lon, accuracy: after.accuracy },
          verified: true,
          state: refreshed ? 'applied' : 'already',
          injected,
          providerActive: !!after.requesting,
          elapsedMs: Date.now() - startedAt,
          hint: refreshed ? '' : '模拟器此前已在该坐标，本次注入已重新下发（回读无变化说明 provider 空闲，属正常）',
        };
      }
    }

    if (Date.now() + INJECT_INTERVAL_MS >= deadline) break;
    await wait(INJECT_INTERVAL_MS);
  }

  // 回读不到 ≠ 没生效：provider 空闲时 last location 不刷新
  return {
    serial,
    requested,
    applied: null,
    verified: false,
    state: 'queued',
    injected,
    providerActive: sawActive,
    observed: observed ? { lat: observed.lat, lon: observed.lon, et: observed.et } : null,
    elapsedMs: Date.now() - startedAt,
    hint: '坐标已写入模拟器，app 下次请求定位时生效（持久有效，不会几秒后失效）。'
      + 'dumpsys 的 last location 只在 provider 活跃时刷新，现在读到的还是旧值，属正常，不必重试。',
  };
}
