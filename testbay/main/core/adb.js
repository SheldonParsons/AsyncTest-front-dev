/**
 * 外部命令执行器 + adb 封装（JS 版）。
 *
 * 与 Python `core/adb.py` 对齐的 Windows 细节（踩过的坑，一条都不能省）：
 *   1. `.bat` / `.cmd`（sdkmanager / avdmanager）必须经 `cmd /d /s /c` 启动，直接 spawn 会失败
 *   2. `windowsHide: true` 替代 `CREATE_NO_WINDOW`，否则弹黑框
 *   3. 子进程输出可能是 GBK，先按 UTF-8 解，出现替换字符再回退 GBK
 *   4. 超时必须 kill 整个进程树（`taskkill /T /F`），否则孙进程不退出
 */

import { spawn, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { StringDecoder } from 'node:string_decoder';

import iconv from 'iconv-lite';

import { TestBayError } from './errors.js';
import { removeFile, safeSegment, stateDir } from './state.js';

const IS_WIN = process.platform === 'win32';
const MAX_OUTPUT_BYTES = 32 * 1024 * 1024;
const LOCK_WAIT_MS = 10_000;
const LOCK_STALE_MS = 120_000;

/**
 * cmd.exe 的参数引用：只含安全字符时原样，否则双引号包裹并把内部引号翻倍。
 * 对齐 Python `_cmd_quote`。
 * @param {string} value
 */
function cmdQuote(value) {
  if (value && !/[ \t"&|<>^()]/.test(value)) return value;
  return `"${String(value).replace(/"/g, '""')}"`;
}

function decodeText(buffer) {
  if (!buffer || buffer.length === 0) return '';
  const utf8 = buffer.toString('utf8');
  let text = utf8;
  if (utf8.includes('\uFFFD')) {
    try {
      const gbk = iconv.decode(buffer, 'gbk');
      // 只有 GBK 解码确实消除了乱码才采用，避免把真 UTF-8 文本弄坏
      if (!gbk.includes('\uFFFD')) text = gbk;
    } catch {
      /* 保留 utf8 结果 */
    }
  }
  return text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}

/** 杀进程树：Windows 用 taskkill /T /F，其余平台先试进程组 */
function killTree(pid) {
  if (!pid) return;
  if (IS_WIN) {
    try {
      spawnSync('taskkill', ['/pid', String(pid), '/T', '/F'], { windowsHide: true });
    } catch {
      /* 进程可能已退出 */
    }
    return;
  }
  try {
    process.kill(-pid, 'SIGKILL');
  } catch {
    try {
      process.kill(pid, 'SIGKILL');
    } catch {
      /* ignore */
    }
  }
}

/**
 * 执行外部命令。
 * @param {string} executable 绝对路径
 * @param {string[]} args
 * @param {{env?: Record<string,string>, timeout?: number, binary?: boolean, inputText?: string}} [options]
 * @returns {Promise<{stdout: string | Buffer, stderr: string | Buffer, code: number}>}
 */
export async function runTool(executable, args = [], options = {}) {
  const { env = undefined, timeout = 60, binary = false, inputText = undefined } = options;

  let exists = false;
  try {
    exists = fs.statSync(executable).isFile();
  } catch {
    exists = false;
  }
  if (!exists) {
    throw new TestBayError(
      'E_ENV_MISSING',
      `找不到可执行文件: ${executable}`,
      '检查包内 / 用户目录 / EXE 旁 config.json 中的绝对路径',
    );
  }

  return new Promise((resolve, reject) => {
    const isBatch = IS_WIN && /\.(bat|cmd)$/i.test(executable);
    /** @type {import('node:child_process').SpawnOptions} */
    const spawnOptions = {
      env,
      windowsHide: true,
      // 打包 GUI 会 FreeConsole，继承的 stdin 句柄会失效；无输入时显式 ignore
      stdio: [inputText === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'],
    };

    let child;
    try {
      if (isBatch) {
        const script = [executable, ...args].map((part) => cmdQuote(String(part))).join(' ');
        child = spawn(script, { ...spawnOptions, shell: true });
      } else {
        child = spawn(executable, args, spawnOptions);
      }
    } catch (error) {
      reject(new TestBayError('E_ENV_MISSING', `无法启动: ${executable}`, String(error?.message ?? error)));
      return;
    }

    /** @type {Buffer[]} */
    const outChunks = [];
    /** @type {Buffer[]} */
    const errChunks = [];
    let outBytes = 0;
    let errBytes = 0;
    let truncated = false;
    let settled = false;
    let timer = null;

    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      fn(value);
    };

    const collect = (chunks, chunk, size) => {
      if (size >= MAX_OUTPUT_BYTES) {
        truncated = true;
        return size;
      }
      chunks.push(chunk);
      return size + chunk.length;
    };

    child.stdout?.on('data', (chunk) => {
      outBytes = collect(outChunks, chunk, outBytes);
    });
    child.stderr?.on('data', (chunk) => {
      errBytes = collect(errChunks, chunk, errBytes);
    });

    child.on('error', (error) => {
      finish(reject, new TestBayError('E_ENV_MISSING', `无法启动: ${executable}`, String(error?.message ?? error)));
    });

    child.on('close', (code) => {
      const stdoutBuf = Buffer.concat(outChunks);
      const stderrBuf = Buffer.concat(errChunks);
      if (truncated) {
        errChunks.push(Buffer.from('\n[输出超过 32 MiB，已截断]'));
      }
      finish(resolve, {
        stdout: binary ? stdoutBuf : decodeText(stdoutBuf),
        stderr: binary ? stderrBuf : decodeText(Buffer.concat(errChunks)),
        code: typeof code === 'number' ? code : -1,
      });
    });

    if (inputText !== undefined) {
      child.stdin.write(inputText, 'utf8');
      child.stdin.end();
    }

    if (timeout && timeout > 0) {
      timer = setTimeout(() => {
        killTree(child.pid);
        finish(reject, new TestBayError('E_ADB_TIMEOUT', `命令超时（${Math.round(timeout)} 秒）`));
      }, timeout * 1000);
    }
  });
}

/**
 * 流式执行：边跑边按行回调，适合 `sdkmanager --install` 这种长时间吐进度条的命令。
 *
 * 与 `runTool` 的区别只有一点：不等进程结束才返回，每读到一行就回调一次。
 * sdkmanager 用 `\r` 原地刷新进度，所以三种换行都要切（`\r\n` / `\r` / `\n`），
 * 且空行直接丢弃——否则进度条刷一次就塞一堆空串进来。
 *
 * @param {string} executable
 * @param {string[]} args
 * @param {{env?: Record<string,string>, onLine?: (line: string) => void, signal?: AbortSignal,
 *          timeout?: number, tailLines?: number}} [options]
 * @returns {Promise<{code: number, tail: string[], cancelled: boolean}>}
 */
export async function runStream(executable, args = [], options = {}) {
  const {
    env = undefined,
    onLine = null,
    signal = null,
    timeout = 0,
    tailLines = 40,
    idleTimeoutMs = 0,
    activityProbe = null,
  } = options;

  let exists = false;
  try {
    exists = fs.statSync(executable).isFile();
  } catch {
    exists = false;
  }
  if (!exists) {
    throw new TestBayError('E_ENV_MISSING', `找不到可执行文件: ${executable}`);
  }
  if (signal?.aborted) return { code: 130, tail: [], cancelled: true };

  const isBatch = IS_WIN && /\.(bat|cmd)$/i.test(executable);
  /** @type {import('node:child_process').SpawnOptions} */
  const spawnOptions = {
    env,
    windowsHide: true,
    // 不喂 stdin：sdkmanager 不需要交互（接受许可走 runTool 的 inputText）
    stdio: ['ignore', 'pipe', 'pipe'],
  };

  let child;
  if (isBatch) {
    const script = [executable, ...args].map((part) => cmdQuote(String(part))).join(' ');
    child = spawn(script, { ...spawnOptions, shell: true });
  } else {
    child = spawn(executable, args, spawnOptions);
  }

  /** @type {string[]} */
  const tail = [];
  const push = (line) => {
    const text = line.trimEnd();
    if (!text) return;
    tail.push(text);
    if (tail.length > tailLines) tail.splice(0, tail.length - tailLines);
    if (typeof onLine === 'function') {
      try {
        onLine(text);
      } catch {
        /* 回调自己的问题不该打断子进程 */
      }
    }
  };

  /** 单行超过这个长度就强制吐出，避免进度条不带换行时把内存吃光 */
  const MAX_LINE = 8192;
  const makeSplitter = () => {
    let buffer = '';
    return (chunk) => {
      buffer += chunk;
      for (;;) {
        const index = buffer.search(/[\r\n]/);
        if (index < 0) break;
        push(buffer.slice(0, index));
        buffer = buffer.slice(index + 1);
      }
      if (buffer.length > MAX_LINE) {
        push(buffer);
        buffer = '';
      }
    };
  };
  const splitOut = makeSplitter();
  const splitErr = makeSplitter();
  const decoderOut = new StringDecoder('utf8');
  const decoderErr = new StringDecoder('utf8');
  /** 最近一次「有进展」的时间：任何输出，或 activityProbe 读数变化（如临时目录在变大） */
  let lastActivity = Date.now();
  const touch = () => {
    lastActivity = Date.now();
  };

  child.stdout?.on('data', (chunk) => {
    touch();
    splitOut(decoderOut.write(chunk));
  });
  child.stderr?.on('data', (chunk) => {
    touch();
    splitErr(decoderErr.write(chunk));
  });

  return new Promise((resolve, reject) => {
    let settled = false;
    let cancelled = false;
    let stalled = false;
    let timer = null;
    let watchdog = null;

    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      if (watchdog) clearInterval(watchdog);
      signal?.removeEventListener?.('abort', onAbort);
      fn(value);
    };

    function onAbort() {
      if (settled) return;
      cancelled = true;
      killTree(child.pid);
    }

    if (signal) signal.addEventListener?.('abort', onAbort, { once: true });

    child.on('error', (error) => {
      finish(reject, new TestBayError('E_ENV_MISSING', `无法启动: ${executable}`, String(error?.message ?? error)));
    });

    child.on('close', (code) => {
      splitOut(decoderOut.end());
      splitErr(decoderErr.end());
      finish(resolve, {
        code: cancelled ? 130 : (typeof code === 'number' ? code : -1),
        tail,
        cancelled,
        stalled,
      });
    });

    if (timeout && timeout > 0) {
      timer = setTimeout(() => {
        killTree(child.pid);
        finish(reject, new TestBayError('E_ADB_TIMEOUT', `命令超时（${Math.round(timeout)} 秒）: ${path.basename(executable)}`));
      }, timeout * 1000);
    }

    // 无进展看门狗：只在「既没输出、探针读数也没变」持续超时时才动手，
    // 大包下载慢但仍在增长时不会误杀；真的卡死（sdkmanager 挂住、网络半开）才中止。
    if (idleTimeoutMs && idleTimeoutMs > 0) {
      let lastProbe = null;
      const tickMs = Math.max(200, Math.min(15000, Math.floor(idleTimeoutMs / 4)));
      watchdog = setInterval(() => {
        if (settled) return;
        if (typeof activityProbe === 'function') {
          let probe = null;
          try {
            probe = activityProbe();
          } catch {
            probe = null;
          }
          if (probe !== null && probe !== undefined && probe !== lastProbe) {
            lastProbe = probe;
            lastActivity = Date.now();
          }
        }
        if (Date.now() - lastActivity >= idleTimeoutMs) {
          stalled = true;
          tail.push(`超过 ${Math.round(idleTimeoutMs / 60000)} 分钟无输出且无文件增长，已中止`);
          killTree(child.pid);
          finish(resolve, { code: -1, tail, cancelled: false, stalled: true });
        }
      }, tickMs);
      watchdog.unref?.();
    }
  });
}

/** 取输出的最后一行非空文本（对齐 `_error_tail` / `_tail`） */
export function tailText(result) {
  const text = `${typeof result.stdout === 'string' ? result.stdout : ''}\n${typeof result.stderr === 'string' ? result.stderr : ''}`;
  const lines = text.split('\n').map((line) => line.trim()).filter(Boolean);
  return lines.length ? lines[lines.length - 1] : '';
}

/** adb 调用（不带设备） */
export function adbGlobal(config, args, options = {}) {
  return runTool(config.adb, args, options);
}

/** adb 调用（显式 -s <serial>，项目纪律：不用全局默认设备） */
export function adbRead(config, serial, args, options = {}) {
  return runTool(config.adb, ['-s', serial, ...args], options);
}

/**
 * adb 写操作：先拿设备写锁再执行，避免与 UI 并发操作互相踩（对齐 `adb_write`）。
 * @param {any} config
 * @param {string} serial
 * @param {string[]} args
 * @param {{avd?: string | null, timeout?: number}} [options]
 */
export async function adbWrite(config, serial, args, options = {}) {
  const { avd = null, ...rest } = options;
  return withWriteLock({ serial, avd }, () => adbRead(config, serial, args, rest));
}

/** adb 只读字节流（截图 / uiautomator dump 等） */
export async function adbReadBytes(config, serial, args, options = {}) {
  const result = await adbRead(config, serial, args, { ...options, binary: true });
  if (result.code !== 0) {
    const stderr = decodeText(result.stderr);
    throw new TestBayError('E_ADB_TIMEOUT', `adb 读取失败: ${tailText({ stdout: '', stderr })}`);
  }
  return result.stdout;
}

/**
 * 解析 `adb devices -l`。
 * @returns {Promise<Array<{serial: string, state: string} & Record<string, string>>>}
 */
export async function listDevices(config) {
  const result = await adbGlobal(config, ['devices', '-l'], { timeout: 20 });
  if (result.code !== 0) {
    throw new TestBayError('E_ENV_MISSING', `adb devices 失败: ${tailText(result)}`);
  }
  /** @type {Array<any>} */
  const devices = [];
  for (const rawLine of String(result.stdout).split('\n')) {
    const line = rawLine.trim();
    if (!line || line.startsWith('List of devices') || line.startsWith('*')) continue;
    const parts = line.split(/\s+/);
    if (parts.length < 2) continue;
    const item = { serial: parts[0], state: parts[1] };
    for (const token of parts.slice(2)) {
      const index = token.indexOf(':');
      if (index > 0) item[token.slice(0, index)] = token.slice(index + 1);
    }
    devices.push(item);
  }
  return devices;
}

/** 选定设备序列号（显式 > 配置默认 > 唯一在线设备），对齐 `resolve_serial` */
export async function resolveSerial(config, requested = null) {
  const devices = await listDevices(config);
  /** @type {Map<string, any>} */
  const bySerial = new Map(devices.map((item) => [item.serial, item]));

  if (requested) {
    const item = bySerial.get(requested);
    if (!item) {
      throw new TestBayError('E_DEVICE_NOT_FOUND', `找不到设备: ${requested}`, '运行设备列表查看在线设备');
    }
    if (item.state !== 'device') {
      throw new TestBayError('E_DEVICE_NOT_READY', `设备状态为 ${item.state}: ${requested}`);
    }
    return requested;
  }

  if (config.defaultSerial) {
    const preferred = bySerial.get(config.defaultSerial);
    if (preferred && preferred.state === 'device') return config.defaultSerial;
  }

  const online = devices.filter((item) => item.state === 'device').map((item) => item.serial);
  if (online.length === 1) return online[0];
  if (online.length === 0) {
    throw new TestBayError('E_DEVICE_NOT_FOUND', '没有在线设备', '先在设备栏启动一台模拟器');
  }
  throw new TestBayError('E_DEVICE_NOT_FOUND', '存在多台在线设备，请指定 serial', '在设备栏选择目标设备');
}

/** 解析模拟器所属 AVD：先问 adb，失败返回 unknown */
export async function getAvdName(config, serial) {
  if (!serial.startsWith('emulator-')) return 'unknown';
  try {
    const result = await adbRead(config, serial, ['emu', 'avd', 'name'], { timeout: 10 });
    if (result.code === 0) {
      for (const line of String(result.stdout).split('\n')) {
        const value = line.trim();
        if (value && value !== 'OK') return value;
      }
    }
  } catch {
    /* 回退 getprop */
  }
  try {
    const result = await adbRead(config, serial, ['shell', 'getprop', 'ro.boot.qemu.avd_name'], { timeout: 10 });
    return result.code === 0 ? String(result.stdout).trim() || 'unknown' : 'unknown';
  } catch {
    return 'unknown';
  }
}

/** 进程是否存活（`process.kill(pid, 0)` 探活，权限不足按存活处理） */
export function pidAlive(pid) {
  const target = Number(pid);
  if (!Number.isFinite(target) || target <= 0) return false;
  try {
    process.kill(target, 0);
    return true;
  } catch (error) {
    // EPERM 表示进程存在但无权限探活，不能判死，否则会误删归属记录
    return error?.code === 'EPERM';
  }
}

function lockPath(serial, avd) {
  return path.join(stateDir(), 'locks', `${safeSegment(avd)}__${safeSegment(serial)}.lock`);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * 设备写锁：同一 AVD + serial 上的写操作串行，避免并发 adb 互相踩。
 * 对齐 Python `write_lock`（含 stale 清理）。
 * @template T
 * @param {{serial: string, avd?: string | null}} key
 * @param {() => Promise<T>} fn
 * @returns {Promise<T>}
 */
export async function withWriteLock(key, fn) {
  const avd = key.avd || 'unknown';
  const target = lockPath(key.serial, avd);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const token = randomUUID();
  const payload = JSON.stringify({
    pid: process.pid,
    created_at: Date.now() / 1000,
    serial: key.serial,
    avd,
    token,
  });
  const deadline = Date.now() + LOCK_WAIT_MS;

  for (;;) {
    try {
      fs.writeFileSync(target, payload, { flag: 'wx', encoding: 'utf8' });
      break;
    } catch (error) {
      if (error?.code !== 'EEXIST') throw error;
      try {
        const age = Date.now() - fs.statSync(target).mtimeMs;
        const owner = JSON.parse(fs.readFileSync(target, 'utf8'));
        if (age > LOCK_STALE_MS && !pidAlive(owner?.pid)) {
          removeFile(target);
          continue;
        }
      } catch {
        /* 锁文件正在被改写，继续等 */
      }
      if (Date.now() >= deadline) {
        throw new TestBayError('E_LOCKED', `设备写锁被占用: ${key.serial}`, `若确认无操作，可删除: ${target}`);
      }
      await sleep(200);
    }
  }

  try {
    return await fn();
  } finally {
    try {
      const owner = JSON.parse(fs.readFileSync(target, 'utf8'));
      if (owner?.token === token) removeFile(target);
    } catch {
      /* ignore */
    }
  }
}

/** 列出当前锁（device_list 的 locks 字段） */
export function listLocks() {
  const folder = path.join(stateDir(), 'locks');
  let names = [];
  try {
    names = fs.readdirSync(folder).filter((name) => name.endsWith('.lock'));
  } catch {
    return [];
  }
  return names.map((name) => {
    const filePath = path.join(folder, name);
    try {
      return { file: name, ...JSON.parse(fs.readFileSync(filePath, 'utf8')) };
    } catch {
      return { file: name, invalid: true };
    }
  });
}
