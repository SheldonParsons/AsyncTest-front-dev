/**
 * 设备启停测试：假 adb / 假 emulator（.bat 按参数分支），覆盖
 *   - AVD 不存在 → E_DEVICE_NOT_FOUND
 *   - 已运行 → 幂等返回 already_running，并按序推阶段
 *   - 归属记录读写删
 *   - stop 的三种短路（无设备 / 无归属 / 归属有效）
 *   - waitReady 超时
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { setStateDir } from '../main/core/state.js';
import {
  deviceList,
  deviceStart,
  deviceStop,
  readOwned,
  removeOwned,
  saveOwned,
  waitReady,
} from '../main/tools/device.js';

const isWin = process.platform === 'win32';
const AVD = 'mvp_test';
const SERIAL = 'emulator-5554';

/** 生成一只假 adb：按参数分支吐固定输出，kill 后写标记文件让设备「下线」 */
function makeFakeTools(options = {}) {
  const { bootCompleted = '1', avdName = AVD, bootanim = 'stopped', uiDump = 'UI hierchary dumped to: /sdcard/cwz_ready.xml' } = options;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'testbay-device-'));
  const flag = path.join(dir, 'killed.flag');

  if (!isWin) {
    // 非 Windows 用 shell 脚本（保留同一套分支语义，Linux/macOS 也能跑）
    const adb = path.join(dir, 'adb');
    fs.writeFileSync(adb, `#!/bin/sh
case "$*" in
  *"devices -l"*) echo "List of devices attached"; [ -f "${flag}" ] || echo "${SERIAL}          device product:sdk model:sdk transport_id:1" ;;
  *"emu avd name"*) echo OK; echo "${avdName}" ;;
  *"emu kill"*) : > "${flag}"; echo OK ;;
  *"sys.boot_completed"*) echo "${bootCompleted}" ;;
  *"init.svc.bootanim"*) echo "${bootanim}" ;;
  *"pm path android"*) echo "package:/system/framework/framework-res.apk" ;;
  *"uiautomator dump"*) echo "${uiDump}" ;;
  *) echo OK ;;
esac
exit 0
`, 'utf8');
    fs.chmodSync(adb, 0o755);
    const emulator = path.join(dir, 'emulator');
    fs.writeFileSync(emulator, `#!/bin/sh\necho "${AVD}"\n`, 'utf8');
    fs.chmodSync(emulator, 0o755);
    return { dir, flag, adb, emulator };
  }

  const adb = path.join(dir, 'adb.bat');
  const lines = [
    '@echo off',
    'echo %* | findstr /C:"devices -l" >nul',
    'if not errorlevel 1 goto DEVICES',
    'echo %* | findstr /C:"emu avd name" >nul',
    'if not errorlevel 1 goto AVDNAME',
    'echo %* | findstr /C:"emu kill" >nul',
    'if not errorlevel 1 goto KILL',
    'echo %* | findstr /C:"sys.boot_completed" >nul',
    'if not errorlevel 1 goto BOOTED',
    'echo %* | findstr /C:"init.svc.bootanim" >nul',
    'if not errorlevel 1 goto BOOTANIM',
    'echo %* | findstr /C:"pm path android" >nul',
    'if not errorlevel 1 goto PMPATH',
    'echo %* | findstr /C:"uiautomator dump" >nul',
    'if not errorlevel 1 goto UIDUMP',
    'echo OK',
    'exit /b 0',
    ':DEVICES',
    'echo List of devices attached',
    `if exist "${flag}" exit /b 0`,
    `echo ${SERIAL}          device product:sdk model:sdk transport_id:1`,
    'exit /b 0',
    ':AVDNAME',
    'echo OK',
    `echo ${avdName}`,
    'exit /b 0',
    ':KILL',
    `type nul > "${flag}"`,
    'echo OK',
    'exit /b 0',
    ':BOOTED',
    `echo ${bootCompleted}`,
    'exit /b 0',
    ':BOOTANIM',
    `echo ${bootanim}`,
    'exit /b 0',
    ':PMPATH',
    'echo package:/system/framework/framework-res.apk',
    'exit /b 0',
    ':UIDUMP',
    `echo ${uiDump}`,
    'exit /b 0',
  ];
  fs.writeFileSync(adb, `${lines.join('\r\n')}\r\n`, 'utf8');

  const emulator = path.join(dir, 'emulator.bat');
  fs.writeFileSync(emulator, `@echo off\r\necho ${AVD}\r\n`, 'utf8');
  return { dir, flag, adb, emulator };
}

function makeConfig(tools, overrides = {}) {
  return {
    adb: tools.adb,
    emulator: tools.emulator,
    aapt: path.join(tools.dir, 'aapt.exe'),
    sdkmanager: null,
    sdkRoot: tools.dir,
    java: null,
    javaHome: null,
    avdHome: path.join(tools.dir, 'avd-empty'),
    defaultAvd: AVD,
    defaultSerial: SERIAL,
    adbKeyboardPackage: 'com.android.adbkeyboard',
    adbKeyboardIme: 'com.android.adbkeyboard/.AdbIME',
    emulatorEnv: () => ({ ...process.env }),
    ...overrides,
  };
}

/** 每个用例独立的用户状态目录，避免写锁和归属记录互相污染 */
function useTempState(tag) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `testbay-state-${tag}-`));
  setStateDir(dir);
  return dir;
}

test('device_list 在 emulator 未安装时降级为磁盘扫描，不整页报错', async () => {
  // 模拟器引擎还在下载时界面会刷新设备列表：过去这里会抛「找不到 emulator」，
  // 红框一直挂到重启。设备列表只负责列东西，缺引擎由体检提示。
  useTempState('no-emulator');
  const tools = makeFakeTools();
  const avdHome = path.join(tools.dir, 'avd-fallback');
  fs.mkdirSync(path.join(avdHome, 'pixel.avd'), { recursive: true });
  fs.writeFileSync(path.join(avdHome, 'pixel.ini'), '', 'utf8');

  const config = makeConfig(tools, {
    emulator: path.join(tools.dir, 'emulator-not-installed.exe'),
    avdHome,
  });

  const result = await deviceList(config);
  assert.deepEqual(result.avds, ['pixel']);
  assert.ok(Array.isArray(result.devices));
});

test('device_list 在 adb 未安装时降级为空设备列表，不整页报错', async () => {
  // 全新 SDK 目录下 adb 还没落地，首屏就会查一次设备列表。
  // 查询接口不该因此抛错（那会在界面弹「找不到可执行文件 adb.exe」的红框），
  // 缺 adb 由环境体检提示。
  useTempState('no-adb');
  const tools = makeFakeTools();
  const config = makeConfig(tools, { adb: path.join(tools.dir, 'adb-not-installed.exe') });

  const result = await deviceList(config);
  assert.deepEqual(result.devices, []);
  assert.ok(Array.isArray(result.avds));
});

test('device_start 遇到不存在的 AVD 抛 E_DEVICE_NOT_FOUND', async () => {
  useTempState('missing-avd');
  const tools = makeFakeTools();
  await assert.rejects(
    () => deviceStart(makeConfig(tools), { avd: 'no_such_avd', timeout: 5 }),
    (error) => error.code === 'E_DEVICE_NOT_FOUND',
  );
});

test('device_start 对已运行 AVD 幂等，不重复拉起', async () => {
  useTempState('already');
  const tools = makeFakeTools();
  const stages = [];
  const result = await deviceStart(makeConfig(tools), {
    avd: AVD,
    timeout: 20,
    onStage: (stage) => stages.push(stage),
  });

  assert.equal(result.started, false);
  assert.equal(result.already_running, true);
  assert.equal(result.serial, SERIAL);
  assert.equal(result.ready, true);
  assert.deepEqual(result.checks, {
    boot_completed: true,
    bootanim_stopped: true,
    package_manager: true,
    unlocked: true,
    ui_dump: true,
  });
  // 阶段必须严格按 UI 词典顺序推，且不重复
  assert.deepEqual(stages, ['booting', 'bootanim', 'package', 'unlock', 'ui', 'ready']);
});

test('wait_ready 在设备始终未就绪时抛 E_DEVICE_NOT_READY 并带 checks', async () => {
  useTempState('not-ready');
  const tools = makeFakeTools({ bootCompleted: '0' });
  await assert.rejects(
    () => waitReady(makeConfig(tools), SERIAL, { timeout: 1 }),
    (error) => error.code === 'E_DEVICE_NOT_READY' && error.data?.boot_completed === false,
  );
});

test('归属记录可读写删除', () => {
  useTempState('owned');
  saveOwned(SERIAL, AVD, 4321);
  assert.deepEqual(readOwned(SERIAL), { serial: SERIAL, avd: AVD, pid: 4321 });
  removeOwned(SERIAL);
  assert.equal(readOwned(SERIAL), null);
});

test('device_stop 对离线设备直接返回 already_stopped', async () => {
  useTempState('stop-offline');
  const tools = makeFakeTools();
  fs.writeFileSync(tools.flag, '', 'utf8'); // 假 adb 判定无设备在线
  const result = await deviceStop(makeConfig(tools), SERIAL);
  assert.equal(result.stopped, false);
  assert.equal(result.already_stopped, true);
});

test('device_stop 不碰没有归属记录的设备', async () => {
  useTempState('stop-foreign');
  const tools = makeFakeTools();
  const result = await deviceStop(makeConfig(tools), SERIAL);
  assert.equal(result.stopped, false);
  assert.equal(result.already_running, true);
  assert.equal(result.owned, false);
  // 关键：没有归属记录时绝不能发 emu kill
  assert.equal(fs.existsSync(tools.flag), false);
});

test('device_stop 停掉本程序启动的设备并清理归属记录', async () => {
  useTempState('stop-owned');
  const tools = makeFakeTools();
  saveOwned(SERIAL, AVD, process.pid); // 用当前进程 pid 保证 pidAlive 为真
  const result = await deviceStop(makeConfig(tools), SERIAL);
  assert.equal(result.stopped, true);
  assert.equal(result.owned, true);
  assert.equal(fs.existsSync(tools.flag), true);
  assert.equal(readOwned(SERIAL), null);
});

test('device_stop 归属 pid 已死时只清记录，不误杀', async () => {
  useTempState('stop-dead-pid');
  const tools = makeFakeTools();
  saveOwned(SERIAL, AVD, 999999); // 几乎不可能存在的 pid
  const result = await deviceStop(makeConfig(tools), SERIAL);
  assert.equal(result.stopped, false);
  assert.equal(result.already_running, true);
  assert.equal(result.owned, false);
  assert.equal(fs.existsSync(tools.flag), false);
  assert.equal(readOwned(SERIAL), null);
});
