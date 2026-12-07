/**
 * 设备相关工具：列表、启停、就绪等待、唤出模拟器。
 *
 * 与 Python `ops.device_*` 对齐的语义（这批的坑都在这里）：
 *   1. 幂等：已经在跑的 AVD 不再拉第二个，直接等就绪后返回 `already_running: true`
 *   2. 归属记录：只有本程序启动的模拟器才允许用 `emu kill` 停掉，防误杀用户自己开的
 *   3. 停止失败不强制杀进程：宁可报超时，也不 `taskkill` 掉别人的模拟器
 *   4. 阶段回调：launching → booting → bootanim → package → unlock → ui → ready（UI 词典一致）
 */

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

import { TestBayError } from '../core/errors.js';
import { adbRead, adbWrite, getAvdName, listDevices, listLocks, pidAlive } from '../core/adb.js';
import { removeFile, safeSegment, stateDir } from '../core/state.js';
import { listAvds } from './env.js';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** 设备归属记录路径（Python `_owned_path`） */
export function ownedPath(serial) {
  return path.join(stateDir(), 'devices', `${safeSegment(serial)}.json`);
}

/** 读归属记录；缺失或损坏返回 null */
export function readOwned(serial) {
  try {
    return JSON.parse(fs.readFileSync(ownedPath(serial), 'utf8'));
  } catch {
    return null;
  }
}

/** 写归属记录：记录是「本程序启动的」唯一凭证，停止前必须命中 */
export function saveOwned(serial, avd, pid) {
  const target = ownedPath(serial);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, JSON.stringify({ serial, avd, pid }), 'utf8');
}

/** 删归属记录（停止成功或归属已失效时） */
export function removeOwned(serial) {
  removeFile(ownedPath(serial));
}

/** 解析设备所属 AVD；adb 查不到时用归属记录兜底（防 adb 重启后丢失） */
export async function avdNameForDevice(config, serial) {
  const name = await getAvdName(config, serial);
  if (name && name.toLowerCase() !== 'unknown') return name;
  const owned = readOwned(serial);
  if (owned && owned.avd) return String(owned.avd);
  return null;
}

/**
 * `cwz_device_list`：AVD 列表 + 在线设备 + 写锁。
 */
export async function deviceList(config) {
  const avds = await listAvds(config);
  const devices = await listDevices(config);
  for (const item of devices) {
    item.avd = await avdNameForDevice(config, item.serial);
  }
  return { avds, devices, locks: listLocks() };
}

/** 找某个 AVD 当前对应的在线 serial（同 AVD 多开时取第一台） */
export async function deviceSerialForAvd(config, avd) {
  for (const item of await listDevices(config)) {
    if (item.state !== 'device') continue;
    if ((await avdNameForDevice(config, item.serial)) === avd) return item.serial;
  }
  return null;
}

function abortedError(serial, signal) {
  return new TestBayError(
    'E_DEVICE_START_CANCELLED',
    `已取消等待设备启动: ${serial}`,
    signal?.reason ? String(signal.reason) : undefined,
    { serial },
  );
}

function throwIfAborted(serial, signal) {
  if (signal?.aborted) throw abortedError(serial, signal);
}

/** 可被中止打断的等待 */
async function sleepOrAbort(serial, ms, signal) {
  if (!signal) {
    await sleep(ms);
    return;
  }
  throwIfAborted(serial, signal);
  await new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => {
      clearTimeout(timer);
      resolve();
    }, { once: true });
  });
  throwIfAborted(serial, signal);
}

/**
 * 等设备真正可操作：boot_completed → 开机动画停止 → 包管理器可用 → 解锁 → UI dump 成功。
 * @param {any} config
 * @param {string} serial
 * @param {{timeout?: number, onStage?: (stage: string) => void, signal?: AbortSignal}} [options]
 */
export async function waitReady(config, serial, options = {}) {
  const { timeout = 180, onStage = null, signal = null } = options;
  const deadline = Date.now() + timeout * 1000;
  const checks = {
    boot_completed: false,
    bootanim_stopped: false,
    package_manager: false,
    unlocked: false,
    ui_dump: false,
  };
  const reported = new Set();

  const report = (stage) => {
    if (reported.has(stage)) return;
    reported.add(stage);
    if (onStage) onStage(stage);
  };

  while (Date.now() < deadline) {
    throwIfAborted(serial, signal);
    const states = new Map((await listDevices(config)).map((item) => [item.serial, item.state]));
    if (states.get(serial) !== 'device') {
      await sleepOrAbort(serial, 1000, signal);
      continue;
    }

    report('booting');
    const boot = await adbRead(config, serial, ['shell', 'getprop', 'sys.boot_completed'], { timeout: 10 });
    checks.boot_completed = String(boot.stdout).trim() === '1';
    if (!checks.boot_completed) {
      await sleepOrAbort(serial, 1000, signal);
      continue;
    }

    report('bootanim');
    const bootanim = await adbRead(config, serial, ['shell', 'getprop', 'init.svc.bootanim'], { timeout: 10 });
    checks.bootanim_stopped = String(bootanim.stdout).trim() === 'stopped';
    if (!checks.bootanim_stopped) {
      await sleepOrAbort(serial, 1000, signal);
      continue;
    }

    report('package');
    const packageManager = await adbRead(config, serial, ['shell', 'pm', 'path', 'android'], { timeout: 20 });
    checks.package_manager = String(packageManager.stdout).includes('package:');
    if (!checks.package_manager) {
      await sleepOrAbort(serial, 1000, signal);
      continue;
    }

    report('unlock');
    try {
      await adbWrite(config, serial, ['shell', 'input', 'keyevent', '82'], { avd: null, timeout: 20 });
      checks.unlocked = true;
    } catch {
      // 解锁失败不阻断：有些 AVD 本来就没锁屏
      checks.unlocked = false;
    }
    await sleepOrAbort(serial, 500, signal);

    report('ui');
    const dump = await adbRead(
      config,
      serial,
      ['shell', 'uiautomator', 'dump', '/sdcard/cwz_ready.xml'],
      { timeout: 30 },
    );
    const dumpOutput = `${dump.stdout}${dump.stderr}`.toLowerCase();
    checks.ui_dump = dump.code === 0 && dumpOutput.includes('dumped');
    if (checks.ui_dump) {
      report('ready');
      return { serial, ready: true, checks };
    }
    await sleepOrAbort(serial, 1000, signal);
  }

  throw new TestBayError(
    'E_DEVICE_NOT_READY',
    `设备在 ${Math.round(timeout)} 秒内未就绪: ${serial}`,
    JSON.stringify(checks),
    checks,
  );
}

/**
 * `cwz_device_start`：幂等启动并等到可操作。
 * @param {any} config
 * @param {{avd?: string | null, headless?: boolean, timeout?: number, onStage?: Function, signal?: AbortSignal}} [options]
 */
export async function deviceStart(config, options = {}) {
  const { avd = null, headless = false, timeout = 180, onStage = null, signal = null } = options;
  const targetAvd = avd || config.defaultAvd;

  const avds = await listAvds(config);
  if (!avds.includes(targetAvd)) {
    throw new TestBayError('E_DEVICE_NOT_FOUND', `AVD 不存在: ${targetAvd}`, '运行 emulator -list-avds 查看可用 AVD');
  }

  const running = await deviceSerialForAvd(config, targetAvd);
  if (running) {
    const ready = await waitReady(config, running, { timeout, onStage, signal });
    return { started: false, already_running: true, avd: targetAvd, ...ready };
  }

  throwIfAborted(targetAvd, signal);
  if (onStage) onStage('launching');

  const args = ['-avd', targetAvd, '-no-snapshot', '-no-audio'];
  if (headless) args.push('-no-window', '-gpu', 'swiftshader_indirect');

  /** @type {Error | null} */
  let spawnError = null;
  const child = spawn(config.emulator, args, {
    cwd: path.dirname(config.emulator),
    env: config.emulatorEnv(),
    // 模拟器不读 stdin、输出也不需要，全 ignore 防管道占满
    stdio: 'ignore',
    windowsHide: true,
    // 独立进程组：掌测舱窗口隐藏/退出后模拟器继续跑（与 Python Popen 行为一致）
    detached: true,
  });
  child.on('error', (error) => {
    spawnError = error instanceof Error ? error : new Error(String(error));
  });
  child.unref();

  const deadline = Date.now() + timeout * 1000;
  while (Date.now() < deadline) {
    throwIfAborted(targetAvd, signal);
    if (spawnError) {
      throw new TestBayError(
        'E_ENV_MISSING',
        `无法启动模拟器: ${config.emulator}`,
        String(spawnError.message || spawnError),
      );
    }
    if (child.exitCode !== null) {
      throw new TestBayError(
        'E_DEVICE_NOT_READY',
        `模拟器进程提前退出: ${targetAvd}（退出码 ${child.exitCode}）`,
        '检查 AVD 是否损坏，或用 emulator -avd 手动启动看报错',
      );
    }

    const serial = await deviceSerialForAvd(config, targetAvd);
    if (serial) {
      saveOwned(serial, targetAvd, child.pid);
      const remaining = Math.max(1, Math.round((deadline - Date.now()) / 1000));
      const ready = await waitReady(config, serial, { timeout: remaining, onStage, signal });
      return { started: true, already_running: false, avd: targetAvd, pid: child.pid, ...ready };
    }
    await sleepOrAbort(targetAvd, 1000, signal);
  }

  throw new TestBayError('E_DEVICE_NOT_READY', `模拟器在 ${Math.round(timeout)} 秒内未上线: ${targetAvd}`);
}

/**
 * `cwz_device_stop`：只停本程序启动的模拟器。
 * @param {any} config
 * @param {string | null} [serial]
 */
export async function deviceStop(config, serial = null) {
  const online = new Set((await listDevices(config)).map((item) => item.serial));
  let target = serial;
  if (!target) {
    target = config.defaultSerial;
    if (!target) {
      return { stopped: false, already_stopped: true, already_running: false, owned: false, serial: null };
    }
  }
  if (!online.has(target)) {
    // 设备短暂离线不删归属记录，避免一次误判后永久无法停止
    return { stopped: false, already_stopped: true, already_running: false, owned: false, serial: target };
  }

  const owned = readOwned(target);
  const currentAvd = await avdNameForDevice(config, target);
  if (!owned || owned.avd !== currentAvd || !pidAlive(owned.pid)) {
    removeOwned(target);
    return { stopped: false, already_stopped: false, already_running: true, owned: false, serial: target };
  }

  await adbWrite(config, target, ['emu', 'kill'], { avd: currentAvd, timeout: 20 });
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    const now = new Set((await listDevices(config)).map((item) => item.serial));
    if (!now.has(target)) {
      removeOwned(target);
      return { stopped: true, already_stopped: false, already_running: false, owned: true, serial: target };
    }
    await sleep(1000);
  }
  throw new TestBayError(
    'E_ADB_TIMEOUT',
    `设备未在 30 秒内停止: ${target}`,
    '为避免误杀其他模拟器，本工具不会强制结束进程',
  );
}

/**
 * `cwz_show_emulator`：确保模拟器以前台窗口运行。
 *
 * 决策点 D2 不迁 Python 的 `emulator_host.py`（独立 GUI 进程 + 画面内嵌），
 * 唤出语义退化为「用窗口模式启动 / 已在运行时直接等就绪」。
 */
export async function showEmulator(config, options = {}) {
  const { avd = null, timeout = 180, onStage = null, signal = null } = options;
  const result = await deviceStart(config, { avd, headless: false, timeout, onStage, signal });
  return { ...result, shown: !result.already_running, window: 'native' };
}
