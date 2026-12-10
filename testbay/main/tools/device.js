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
import { listAvds, avdsFromDisk } from './env.js';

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
 *
 * 这是「看现状」的查询，不是操作：任何一件工具没装都不该整页失败。
 * - 缺 emulator.exe → `-list-avds` 跑不了，降级成磁盘扫描（AVD 目录客观存在）
 * - 缺 adb.exe → 一台设备都列不出来，降级成空列表
 *
 * 缺什么由环境体检负责提示，查询接口只如实返回「现在能看到什么」。
 */
export async function deviceList(config) {
  let avds;
  try {
    avds = await listAvds(config);
  } catch {
    avds = avdsFromDisk(config);
  }
  let devices = [];
  try {
    devices = await listDevices(config);
  } catch {
    devices = [];
  }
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

/** 组装 `emulator` 命令行参数 */
function emulatorArgs(avd, headless) {
  const args = ['-avd', avd, '-no-snapshot', '-no-audio'];
  if (headless) args.push('-no-window', '-gpu', 'swiftshader_indirect');
  return args;
}

/**
 * 用 `Start-Process -WindowStyle Hidden` 拉起模拟器，返回 PowerShell 子进程。
 *
 * **为什么绕这一层**：`emulator.exe` 和它拉起的 `qemu-system-x86_64.exe` 都是
 * CONSOLE 子系统程序（PE Subsystem=3）。直接 `spawn` + `windowsHide: true` 会让
 * emulator 完全**没有**控制台，于是 qemu 找不到可继承的控制台，自己新建一个 ——
 * 用户看到的就是那个「qemu 的 cmd 黑框」（叉掉它模拟器就没了）。
 *
 * `Start-Process -WindowStyle Hidden` 给 emulator 分配一个**存在但隐藏**的控制台，
 * qemu 继承它，不再新建窗口。模拟器的 GUI 窗口由 Qt 自己 `ShowWindow`，不受影响。
 */
function spawnHiddenConsole(exe, args) {
  const quote = (value) => `'${String(value).replace(/'/g, "''")}'`;
  const script = [
    '$ErrorActionPreference = "Stop"',
    `$p = Start-Process -FilePath ${quote(exe)} -ArgumentList @(${args.map(quote).join(',')}) -WindowStyle Hidden -PassThru`,
    'Write-Output $p.Id',
  ].join('; ');
  return spawn(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', script],
    { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true },
  );
}

/**
 * 启动模拟器并拿到它的 pid。
 *
 * 优先走隐藏控制台通道；PowerShell 不可用（组策略/安全软件拦截）时回退直连 spawn
 * —— 回退路径能启动，但会退回「有黑框」的老行为，属于可用性兜底。
 *
 * @returns {Promise<{pid: number | null, error: Error | null}>}
 */
function launchEmulator(config, args) {
  return new Promise((resolve) => {
    let settled = false;
    let stdout = '';
    let stderr = '';
    const finish = (result) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };

    let child;
    try {
      child = spawnHiddenConsole(config.emulator, args);
    } catch (error) {
      finish({ pid: null, error: error instanceof Error ? error : new Error(String(error)) });
      return;
    }

    const timer = setTimeout(() => {
      try {
        child.kill();
      } catch {
        // 已经退出就不用管
      }
      finish({
        pid: null,
        error: new TestBayError(
          'E_ENV_MISSING',
          `启动模拟器超时: ${config.emulator}`,
          'PowerShell 未能在 15 秒内返回进程号',
        ),
      });
    }, 15_000);
    if (typeof timer.unref === 'function') timer.unref();

    child.stdout?.on('data', (chunk) => { stdout += chunk.toString(); });
    child.stderr?.on('data', (chunk) => { stderr += chunk.toString(); });
    child.on('error', (error) => {
      clearTimeout(timer);
      finish({ pid: null, error: error instanceof Error ? error : new Error(String(error)) });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      const pid = Number.parseInt(stdout.trim(), 10);
      if (code === 0 && Number.isFinite(pid) && pid > 0) {
        finish({ pid, error: null });
        return;
      }
      finish({
        pid: null,
        error: new TestBayError(
          'E_ENV_MISSING',
          `无法启动模拟器: ${config.emulator}`,
          stderr.trim() || `PowerShell 退出码 ${code}`,
        ),
      });
    });
  });
}

/** 直连 spawn 兜底：隐藏控制台通道不可用时使用（会有控制台黑框） */
function launchDirect(config, args) {
  const child = spawn(config.emulator, args, {
    cwd: path.dirname(config.emulator),
    env: config.emulatorEnv(),
    stdio: 'ignore',
    windowsHide: true,
    detached: true,
  });
  if (typeof child.pid !== 'number') {
    return {
      pid: null,
      error: new TestBayError('E_ENV_MISSING', `无法启动模拟器: ${config.emulator}`, '进程创建失败'),
    };
  }
  child.unref();
  return { pid: child.pid, error: null };
}

/**
 * `cwz_device_start`：幂等启动并等到可操作。
 *
 * 默认 **带原生窗口**启动 —— 用户点一次「启动」只多出一个手机模拟器窗口，界面里
 * 不做任何额外动作。要全程无窗口（自动化跑批）才传 `headless: true`。
 *
 * 控制台黑框的成因与规避见 {@link spawnHiddenConsole}。
 *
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

  const args = emulatorArgs(targetAvd, headless);
  let launched = await launchEmulator(config, args);
  if (launched.error) {
    // PowerShell 通道被拦（组策略 / 安全软件）：退回直连 spawn。
    // 能启动，但会退回「有控制台黑框」的老行为，属于可用性兜底。
    launched = launchDirect(config, args);
  }
  if (launched.error) throw launched.error;
  const pid = launched.pid;

  const deadline = Date.now() + timeout * 1000;
  while (Date.now() < deadline) {
    throwIfAborted(targetAvd, signal);

    // 先看设备有没有上线：设备已在就不追究 pid（可能是外部先拉起来的）
    const serial = await deviceSerialForAvd(config, targetAvd);
    if (serial) {
      saveOwned(serial, targetAvd, pid);
      const remaining = Math.max(1, Math.round((deadline - Date.now()) / 1000));
      const ready = await waitReady(config, serial, { timeout: remaining, onStage, signal });
      return { started: true, already_running: false, avd: targetAvd, pid, ...ready };
    }

    if (pid && !pidAlive(pid)) {
      throw new TestBayError(
        'E_DEVICE_NOT_READY',
        `模拟器进程提前退出: ${targetAvd}（pid ${pid}）`,
        '检查 AVD 是否损坏，或用 emulator -avd 手动启动看报错',
      );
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
  // pid 有可能拿不到（隐藏控制台通道异常时）：此时退回「按 AVD 名认定归属」，
  // 不能因为缺 pid 就让设备永远停不掉。
  const pidOk = !owned?.pid || pidAlive(owned.pid);
  if (!owned || owned.avd !== currentAvd || !pidOk) {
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
 * `device_start` 默认就是窗口模式，所以这里退化为「强制 headless=false + 幂等等就绪」，
 * 留给外部 MCP 客户端在 `headless: true` 启动后按需补窗口。
 */
export async function showEmulator(config, options = {}) {
  const { avd = null, timeout = 180, onStage = null, signal = null } = options;
  const result = await deviceStart(config, { avd, headless: false, timeout, onStage, signal });
  return { ...result, shown: !result.already_running, window: 'native' };
}
