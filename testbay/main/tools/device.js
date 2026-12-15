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
import os from 'node:os';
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

/** 单台模拟器的内存占用参考区间（本机实测 2~3 GB），用于软提示阈值 */
const MEMORY_WARN_GIB = 3;
const MEMORY_CRITICAL_GIB = 1.5;
/** 单台模拟器的内存占用参考（GB）；与 guide.js 的 PER_INSTANCE_GIB 同值 */
const PER_INSTANCE_GIB = 2.5;

/**
 * 多开前的内存软提示。
 *
 * **一律不硬拦**：能不能多开取决于用户自己机器的能力，程序只负责把话说明白。
 * 阈值来自实测：单台吃 2~3 GB，可用低于 3 GB 时第二台大概率卡，低于 1.5 GB
 * 基本会被系统换页拖死。
 */
export function memoryHint() {
  let free = 0;
  let total = 0;
  try {
    free = os.freemem();
    total = os.totalmem();
  } catch {
    return null;
  }
  const freeGib = Math.round((free / 1024 ** 3) * 10) / 10;
  const totalGib = Math.round((total / 1024 ** 3) * 10) / 10;
  const canOpenNow = Math.max(0, Math.floor(free / (PER_INSTANCE_GIB * 1024 ** 3)));
  if (free < MEMORY_CRITICAL_GIB * 1024 ** 3) {
    return {
      free_gib: freeGib,
      total_gib: totalGib,
      per_instance_gib: PER_INSTANCE_GIB,
      can_open_now: canOpenNow,
      level: 'critical',
      message: `可用内存只剩 ${freeGib} GB，内存严重不足，建议先关一台`,
    };
  }
  if (free < MEMORY_WARN_GIB * 1024 ** 3) {
    const shortByGib = Math.max(0, Math.round((PER_INSTANCE_GIB * 2 - freeGib) * 10) / 10);
    return {
      free_gib: freeGib,
      total_gib: totalGib,
      per_instance_gib: PER_INSTANCE_GIB,
      can_open_now: canOpenNow,
      short_by_gib: shortByGib,
      level: 'warn',
      message: `当前可用内存 ${freeGib} GB，多开可能卡顿${shortByGib > 0 ? `（想开 2 台还差约 ${shortByGib} GB）` : ''}`,
    };
  }
  return {
    free_gib: freeGib,
    total_gib: totalGib,
    per_instance_gib: PER_INSTANCE_GIB,
    can_open_now: canOpenNow,
    level: 'ok',
    message: '',
  };
}

/**
 * 环境变量去重（Windows 大小写陷阱）。
 *
 * Windows 自己的环境变量不区分大小写，Node 的 `process.env` 里却可能同时列出
 * `HTTPS_PROXY` 和 `https_proxy` 两份（代理客户端注入时很常见）。进程直接 spawn 没问题，
 * 但 PowerShell 的 `.NET` 字典是**区分大小写**的 —— `Start-Process` 继承环境时会抛
 * `已添加项。字典中的关键字:"HTTPS_PROXY"所添加的关键字:"https_proxy"`，
 * 结果是模拟器根本拉不起来，然后被误判成「启动失败」再去兜底启动第二台，撞上 AVD 锁。
 *
 * 规则：按小写归并，保留**全大写**的那份（Windows 里的惯例写法）。
 *
 * @param {Record<string, string | undefined>} env
 * @returns {Record<string, string>}
 */
export function dedupeEnv(env) {
  /** @type {Map<string, string>} */
  const picked = new Map();
  for (const key of Object.keys(env ?? {})) {
    const value = env[key];
    if (value === undefined) continue;
    const lower = key.toLowerCase();
    const kept = picked.get(lower);
    // 已有同名键时，全大写形式优先（`HTTPS_PROXY` 优于 `https_proxy`）
    if (kept === undefined || (key === key.toUpperCase() && kept !== kept.toUpperCase())) {
      picked.set(lower, key);
    }
  }
  /** @type {Record<string, string>} */
  const out = {};
  for (const key of picked.values()) {
    const value = env[key];
    if (value !== undefined) out[key] = value;
  }
  return out;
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
 *
 * **env 必须显式传**：`config.ini` 里的 `image.sysdir.1` 是相对路径（`system-images\android-34\...`），
 * emulator 靠 `ANDROID_SDK_ROOT` / `ANDROID_HOME` 把它拼成绝对路径。不传就用宿主进程的环境 ——
 * 机器上只要存在一个旧版 Android Studio 装的 SDK，`ANDROID_HOME` 就指向那个空目录，
 * emulator 报 `FATAL | Cannot find AVD system path` 然后立刻退出（表现为「进程提前退出」）。
 * PowerShell 子进程会把它自己的环境传给 `Start-Process` 拉起的进程，所以在 spawn 这一层设就够。
 *
 * @param {string} exe
 * @param {string[]} args
 * @param {{env?: Record<string, string>, logPath?: string | null}} [options]
 */
function spawnHiddenConsole(exe, args, options = {}) {
  const quote = (value) => `'${String(value).replace(/'/g, "''")}'`;
  const redirect = options.logPath
    ? ` -RedirectStandardOutput ${quote(options.logPath)} -RedirectStandardError ${quote(`${options.logPath}.err`)}`
    : '';
  // pid 走文件而不是 stdout：emu 会再拉起 qemu，子进程继承 PowerShell 的 stdout 句柄后，
  // 我们这边 pipe 要等**整棵进程树**退出才关 —— 曾经因此拿不到 pid、把成功启动误判成失败，
  // 又触发兜底再启一台，撞上 AVD 锁报「multiple emulators」。stdio 直接 ignore + 文件回传最稳。
  const pidFile = options.pidFile;
  const errFile = pidFile ? `${pidFile}.error` : null;
  const writePid = `Set-Content -LiteralPath ${quote(pidFile)} -Value $p.Id -Encoding ascii`;
  const writeErr = `Set-Content -LiteralPath ${quote(errFile)} -Value $_.Exception.Message -Encoding utf8`;
  const script = pidFile
    ? [
      '$ErrorActionPreference = "Stop"',
      `$ok = $false; try { $p = Start-Process -FilePath ${quote(exe)} -ArgumentList @(${args.map(quote).join(',')}) -WindowStyle Hidden -PassThru${redirect}; ${writePid}; $ok = $true } catch { ${writeErr} }; if ($ok) { Wait-Process -Id $p.Id -ErrorAction SilentlyContinue }`,
    ].join('; ')
    : [
      '$ErrorActionPreference = "Stop"',
      `$p = Start-Process -FilePath ${quote(exe)} -ArgumentList @(${args.map(quote).join(',')}) -WindowStyle Hidden -PassThru${redirect}`,
      'Write-Output $p.Id',
    ].join('; ');
  return spawn(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', script],
    {
      // 有 pidFile 时完全不管它的输出：绝不持有 pipe
      stdio: pidFile ? 'ignore' : ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
      env: dedupeEnv(options.env ?? process.env),
    },
  );
}

/**
 * 单台 AVD 的启动日志路径（每次启动覆盖）。
 *
 * 模拟器失败原因只出现在它自己的 stdout/stderr 里（`FATAL | Cannot find AVD system path` 之类），
 * 进程一退出这些东西就没了。落一份到磁盘，UI 报「提前退出」时才能把真实原因带出来。
 */
export function emulatorLogPath(avd) {
  return path.join(stateDir(), 'logs', `emulator-${safeSegment(avd)}.log`);
}

/**
 * 读一个文本文件，读不到返回空串（pid / 错误回传文件用）。
 * @param {string} filePath
 */
function readTextFile(filePath) {
  try {
    return fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '').trim();
  } catch {
    return '';
  }
}

/** 读 PowerShell 回传的 pid；还没写或内容非法返回 null */
function readPidFile(filePath) {
  const text = readTextFile(filePath);
  if (!text) return null;
  const pid = Number.parseInt(text, 10);
  return Number.isFinite(pid) && pid > 0 ? pid : null;
}

/** 读日志尾部 N 行；文件不在就返回空串 */
export function readEmulatorLog(avd, maxLines = 40) {  try {
    const text = fs.readFileSync(emulatorLogPath(avd), 'utf8');
    const lines = text.split(/\r?\n/).filter((line) => line.trim());
    return lines.slice(-maxLines).join('\n');
  } catch {
    return '';
  }
}

/** 从日志里挑出最有解释力的一行（FATAL / ERROR 优先，其次最后一行 WARNING） */
export function pickFailureReason(logText) {
  const lines = String(logText ?? '').split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const fatal = lines.find((line) => /\b(FATAL|ERROR)\b/i.test(line));
  if (fatal) return fatal;
  const warning = lines.filter((line) => /\bWARNING\b/i.test(line)).pop();
  return warning || lines[lines.length - 1] || '';
}

/**
 * 启动模拟器并拿到它的 pid。
 *
 * 优先走隐藏控制台通道；PowerShell 不可用（组策略/安全软件拦截）时回退直连 spawn
 * —— 回退路径能启动，但会退回「有黑框」的老行为，属于可用性兜底。
 *
 * @param {any} config
 * @param {string[]} args
 * @param {string} avd 用来定位日志文件（多开时各写各的）
 * @returns {Promise<{pid: number | null, error: Error | null}>}
 */
function launchEmulator(config, args, avd) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };

    const logPath = emulatorLogPath(avd);
    const pidFile = `${logPath}.pid`;
    const errFile = `${pidFile}.error`;
    try {
      fs.mkdirSync(path.dirname(logPath), { recursive: true });
      // 上一轮的结果必须清掉，否则会读到旧 pid 误判成功
      fs.rmSync(pidFile, { force: true });
      fs.rmSync(errFile, { force: true });
    } catch {
      // 清不掉就让 pidFile 逻辑自己兜（读到旧值也只是多等一轮）
    }

    try {
      // env 必须显式传：宿主进程的 ANDROID_HOME 可能指向另一个（空的）SDK，
      // emulator 会去那儿找 system-images 然后 FATAL 退出
      spawnHiddenConsole(config.emulator, args, { env: config.emulatorEnv(), logPath, pidFile });
    } catch (error) {
      finish({ pid: null, error: error instanceof Error ? error : new Error(String(error)) });
      return;
    }

    const deadline = Date.now() + 15_000;
    const poll = () => {
      if (settled) return;

      const pid = readPidFile(pidFile);
      if (pid) {
        finish({ pid, error: null });
        return;
      }
      const launchError = readTextFile(errFile);
      if (launchError) {
        finish({
          pid: null,
          error: new TestBayError(
            'E_ENV_MISSING',
            `无法启动模拟器: ${config.emulator}（${launchError}）`,
            'PowerShell 拉起进程失败',
          ),
        });
        return;
      }
      if (Date.now() > deadline) {
        finish({
          pid: null,
          error: new TestBayError(
            'E_ENV_MISSING',
            `启动模拟器超时: ${config.emulator}`,
            'PowerShell 未能在 15 秒内返回进程号',
          ),
        });
        return;
      }
      // 不要 unref：stdio 已经是 ignore，这个轮询定时器是唯一撑着事件循环等结果的东西，
      // unref 掉会让 node 在结果回来前直接退出（顶层 await 悬空）
      setTimeout(poll, 100);
    };
    poll();
  });
}

/** 直连 spawn 兜底：隐藏控制台通道不可用时使用（会有控制台黑框） */
function launchDirect(config, args, avd) {
  let fd = null;
  try {
    fs.mkdirSync(path.dirname(emulatorLogPath(avd)), { recursive: true });
    fd = fs.openSync(emulatorLogPath(avd), 'w');
  } catch {
    fd = null;
  }
  const child = spawn(config.emulator, args, {
    cwd: path.dirname(config.emulator),
    env: dedupeEnv(config.emulatorEnv()),
    stdio: ['ignore', fd ?? 'ignore', fd ?? 'ignore'],
    windowsHide: true,
    detached: true,
  });
  if (fd !== null) {
    try { fs.closeSync(fd); } catch { /* 已被子进程接管 */ }
  }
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
 * 清掉 AVD 目录里残留的「多开锁」。
 *
 * `multiinstance.lock` / `hardware-qemu.ini.lock` 由 emulator 启动时创建、**正常退出时删除**。
 * 进程被强杀（或 GPU 崩溃）时会残留，下次启动直接报
 * `FATAL | Running multiple emulators with the same AVD` 然后秒退 —— 用户看到的就是
 * 「刚建好的实例启动不了」。
 *
 * 只在**确认 adb 上没有该 AVD 的在线设备**时才调用，不主动在启动前清，避免真有另一台
 * 正在 boot 时把锁删掉造成两个进程写同一份 qcow2。
 *
 * @returns {boolean} 是否真的删掉了东西
 */
export function clearStaleAvdLocks(config, avd) {
  const home = config?.avdHome;
  if (!home) return false;
  const dir = path.join(home, `${avd}.avd`);
  let removed = false;
  for (const name of ['multiinstance.lock', 'hardware-qemu.ini.lock']) {
    const target = path.join(dir, name);
    try {
      if (!fs.existsSync(target)) continue;
      fs.rmSync(target, { recursive: true, force: true });
      removed = true;
    } catch {
      // 文件被占用就留着，交给下一次
    }
  }
  return removed;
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

  // 阶段回调带上 AVD：多开时前端要把「哪台在 booting」分开显示，
  // 只推 stage 不推 avd 会让两台同时启动时文案互相覆盖
  const emitStage = (stage) => {
    if (onStage) onStage(stage, { avd: targetAvd });
  };
  const memory = memoryHint();

  const running = await deviceSerialForAvd(config, targetAvd);
  if (running) {
    const ready = await waitReady(config, running, { timeout, onStage: emitStage, signal });
    return { started: false, already_running: true, avd: targetAvd, memory, ...ready };
  }

  throwIfAborted(targetAvd, signal);
  emitStage('launching');

  const args = emulatorArgs(targetAvd, headless);
  let launched = await launchEmulator(config, args, targetAvd);
  if (launched.error) {
    // PowerShell 通道被拦（组策略 / 安全软件）：退回直连 spawn。
    // 能启动，但会退回「有控制台黑框」的老行为，属于可用性兜底。
    launched = launchDirect(config, args, targetAvd);
  }
  if (launched.error) throw launched.error;
  let pid = launched.pid;
  let retriedLocks = false;

  let deadline = Date.now() + timeout * 1000;
  while (Date.now() < deadline) {
    throwIfAborted(targetAvd, signal);

    // 先看设备有没有上线：设备已在就不追究 pid（可能是外部先拉起来的）
    const serial = await deviceSerialForAvd(config, targetAvd);
    if (serial) {
      saveOwned(serial, targetAvd, pid);
      const remaining = Math.max(1, Math.round((deadline - Date.now()) / 1000));
      const ready = await waitReady(config, serial, { timeout: remaining, onStage: emitStage, signal });
      return { started: true, already_running: false, avd: targetAvd, pid, memory, ...ready };
    }

    if (pid && !pidAlive(pid)) {
      // 真实原因只出现在模拟器自己的日志里（找不到 SDK / 缺镜像 / 内存不足），
      // 只报「进程提前退出」等于让用户去猜
      const logText = readEmulatorLog(targetAvd, 60);
      const reason = pickFailureReason(logText);

      // 上次异常退出残留的多开锁：确认 adb 上没有任何设备在线 → 清锁重试一次。
      // 只要还看得到一个设备（哪怕 offline / unauthorized）就不动锁 —— 那可能是另一台
      // 正在 boot，删了锁会让两个进程写同一份 qcow2。
      if (!retriedLocks && /multiple emulators with the same avd/i.test(logText)) {
        const states = (await listDevices(config)).map((item) => item.state);
        const anyDevice = states.some((state) => state === 'device' || state === 'offline' || state === 'unauthorized');
        if (!anyDevice && clearStaleAvdLocks(config, targetAvd)) {
          retriedLocks = true;
          emitStage('launching');
          let retry = await launchEmulator(config, args, targetAvd);
          if (retry.error) retry = launchDirect(config, args, targetAvd);
          if (!retry.error) {
            pid = retry.pid;
            deadline = Date.now() + timeout * 1000;
            continue;
          }
        }
      }

      throw new TestBayError(
        'E_DEVICE_NOT_READY',
        `模拟器进程提前退出: ${targetAvd}（pid ${pid}）${reason ? `\n原因：${reason}` : ''}`,
        memory?.level === 'critical'
          ? '可用内存严重不足，模拟器可能被系统杀掉；先关掉其它模拟器再试'
          : `完整日志：${emulatorLogPath(targetAvd)}`,
        reason ? { avd: targetAvd, reason, log_path: emulatorLogPath(targetAvd) } : undefined,
      );
    }
    await sleepOrAbort(targetAvd, 1000, signal);
  }

  throw new TestBayError('E_DEVICE_NOT_READY', `模拟器在 ${Math.round(timeout)} 秒内未上线: ${targetAvd}`);
}

/**
 * `cwz_device_stop`：只停本程序启动的模拟器。
 *
 * **必须点名目标**（serial 或 avd），不再回退 `config.defaultSerial`。
 * 多开时「不传就用默认设备」正是关错设备的根源 —— 用户点了 B 的关机，
 * 结果关掉的是 A。两者都不给时直接抛 `E_DEVICE_TARGET_REQUIRED`。
 *
 * 传了 serial 的老调用完全不受影响。
 *
 * @param {any} config
 * @param {{serial?: string | null, avd?: string | null} | string | null} [options]
 *   兼容旧签名：直接传 serial 字符串
 */
export async function deviceStop(config, options = {}) {
  const target = typeof options === 'string' || options === null
    ? { serial: options, avd: null }
    : (options ?? {});
  const requestedSerial = String(target?.serial ?? '').trim();
  const requestedAvd = String(target?.avd ?? '').trim();

  if (!requestedSerial && !requestedAvd) {
    throw new TestBayError(
      'E_DEVICE_TARGET_REQUIRED',
      '请指定要关闭哪台设备（serial 或 avd）',
      '多开时不再回退默认设备：点哪台关哪台，避免关错',
    );
  }

  let serial = requestedSerial;
  let avdName = requestedAvd;
  if (!serial && avdName) {
    serial = (await deviceSerialForAvd(config, avdName)) ?? '';
    if (!serial) {
      // 该 AVD 当前没有在线设备：本来就停着，按幂等语义直接返回
      return {
        stopped: false,
        already_stopped: true,
        already_running: false,
        owned: false,
        serial: null,
        avd: avdName,
      };
    }
  }

  const online = new Set((await listDevices(config)).map((item) => item.serial));
  if (!online.has(serial)) {
    // 设备短暂离线不删归属记录，避免一次误判后永久无法停止
    return {
      stopped: false,
      already_stopped: true,
      already_running: false,
      owned: false,
      serial,
      avd: avdName || null,
    };
  }

  const owned = readOwned(serial);
  const currentAvd = await avdNameForDevice(config, serial);
  if (!avdName) avdName = currentAvd ?? '';
  // pid 有可能拿不到（隐藏控制台通道异常时）：此时退回「按 AVD 名认定归属」，
  // 不能因为缺 pid 就让设备永远停不掉。
  const pidOk = !owned?.pid || pidAlive(owned.pid);
  if (!owned || owned.avd !== currentAvd || !pidOk) {
    removeOwned(serial);
    return {
      stopped: false,
      already_stopped: false,
      already_running: true,
      owned: false,
      serial,
      avd: currentAvd ?? null,
    };
  }

  await adbWrite(config, serial, ['emu', 'kill'], { avd: currentAvd, timeout: 20 });
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    const now = new Set((await listDevices(config)).map((item) => item.serial));
    if (!now.has(serial)) {
      removeOwned(serial);
      return {
        stopped: true,
        already_stopped: false,
        already_running: false,
        owned: true,
        serial,
        avd: currentAvd ?? avdName ?? null,
      };
    }
    await sleep(1000);
  }
  throw new TestBayError(
    'E_ADB_TIMEOUT',
    `设备未在 30 秒内停止: ${serial}`,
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
