/**
 * `cwz_screen`：抓设备屏幕并落盘。
 *
 * 对齐 Python `core/ops.py::screen()`，但去掉了 `compare` 像素对比
 * （Python 侧依赖 PNG 解码，本仓暂无解码依赖；对比能力留到需要时再补）。
 * 额外返回 `dataUrl`，供界面直接 <img> 渲染，避免渲染进程再读一次文件。
 *
 * **为什么有两条取值路线**：Windows 上 `adb exec-out screencap -p` 的二进制
 * 要经 stdout 管道回到 Node。管道句柄一旦被当成文本模式，遇 `\x1a`（Ctrl-Z）
 * 就当 EOF —— 而 PNG 签名的第 7 个字节恰好是 `0x1A`，于是数据被截在 6 字节，
 * 表现为「截图数据过短」。所以 exec-out 拿不到完整 PNG 时，退到
 * 「设备端落盘 + adb pull」，那是 adb 自己的文件传输通道，不经过 stdout。
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { adbRead, adbReadBytes, resolveSerial } from '../core/adb.js';
import { TestBayError } from '../core/errors.js';
import { safeSegment, stateDir } from '../core/state.js';

/** PNG 8 字节签名 */
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/**
 * 从 PNG 头读尺寸（不依赖解码库）。
 * IHDR 必须是首个 chunk：偏移 8 是长度，12 是类型，16/20 是宽高（大端）。
 * @param {Buffer} buffer
 * @returns {{width: number, height: number}}
 */
export function pngSize(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 24) {
    throw new TestBayError('E_PNG_INVALID', '截图数据过短，不是有效 PNG', `收到 ${buffer?.length ?? 0} 字节`);
  }
  if (!buffer.subarray(0, 8).equals(PNG_SIGNATURE)) {
    throw new TestBayError('E_PNG_INVALID', '截图数据不是 PNG 格式', '常见原因：adb 输出被换行符污染，或设备未就绪');
  }
  if (buffer.toString('latin1', 12, 16) !== 'IHDR') {
    throw new TestBayError('E_PNG_INVALID', 'PNG 首块不是 IHDR', '文件可能被截断');
  }
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

/** 数据是否完整到能读出尺寸（签名 + 长度 + IHDR 全过才算） */
export function looksLikePng(buffer) {
  try {
    pngSize(buffer);
    return true;
  } catch {
    return false;
  }
}

/** 截图输出目录：`<state>/screens` */
export function screensDir() {
  return path.join(stateDir(), 'screens');
}

/** 错误取一句话（诊断串里不能塞整个堆栈） */
function brief(error) {
  const text = error instanceof Error ? error.message : String(error);
  return text.length > 70 ? `${text.slice(0, 70)}…` : text;
}

/** 静默删文件 */
function removeQuiet(target) {
  if (!target) return;
  try {
    fs.rmSync(target, { force: true });
  } catch {
    /* ignore */
  }
}

/**
 * 抓一张当前屏幕。
 * @param {any} config
 * @param {{serial?: string | null, out?: string | null}} [options]
 */
export async function captureScreen(config, options = {}) {
  const { serial: requested = null, out = null } = options;
  const serial = await resolveSerial(config, requested);

  /** 成功走过的路线记一笔，失败时拼进 hint，省得用户只看到一句"过短" */
  const attempts = [];
  /** @type {Buffer | null} */
  let buffer = null;

  // 路线一：exec-out 直取二进制（最快，绝大多数环境可用）
  try {
    const bytes = await adbReadBytes(config, serial, ['exec-out', 'screencap', '-p'], { timeout: 60 });
    attempts.push(`exec-out ${bytes.length}B`);
    if (looksLikePng(bytes)) buffer = bytes;
  } catch (error) {
    attempts.push(`exec-out 失败(${brief(error)})`);
  }

  // 路线二：设备端落盘 + pull，绕开 stdout 二进制管道
  if (!buffer) {
    const stampId = `${process.pid}-${Date.now()}`;
    const remote = `/data/local/tmp/cwz-screen-${stampId}.png`;
    const local = path.join(os.tmpdir(), `cwz-screen-${stampId}.png`);
    try {
      await adbRead(config, serial, ['shell', 'screencap', '-p', remote], { timeout: 60 });
      await adbRead(config, serial, ['pull', remote, local], { timeout: 60 });
      /** @type {Buffer | null} */
      let pulled = null;
      try {
        pulled = fs.readFileSync(local);
      } catch {
        pulled = null;
      }
      attempts.push(`pull ${pulled ? pulled.length : 0}B`);
      if (pulled && looksLikePng(pulled)) buffer = pulled;
    } catch (error) {
      attempts.push(`pull 失败(${brief(error)})`);
    } finally {
      removeQuiet(local);
      // 设备端临时文件尽量清掉；失败不影响已经拿到或即将报错的结果
      try {
        await adbRead(config, serial, ['shell', 'rm', '-f', remote], { timeout: 15 });
      } catch {
        /* ignore */
      }
    }
  }

  if (!buffer) {
    throw new TestBayError(
      'E_PNG_INVALID',
      `截图失败：adb 没有返回完整的 PNG 数据（${attempts.join(' · ')}）`,
      '字节数为 0 多为设备正在启动或已掉线；只有个位数是 Windows 下 adb 二进制管道被 Ctrl-Z 截断。'
        + '重启模拟器后重试，仍失败请把这条提示原文发回',
    );
  }

  const { width, height } = pngSize(buffer);

  const target = out
    ? path.resolve(out)
    : path.join(screensDir(), `${safeSegment(serial)}-${stamp()}.png`);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, buffer);

  return {
    serial,
    path: target,
    width,
    height,
    bytes: buffer.length,
    dataUrl: `data:image/png;base64,${buffer.toString('base64')}`,
  };
}

/** 文件名时间戳：20261207-103455 */
function stamp() {
  const now = new Date();
  const pad = (value) => String(value).padStart(2, '0');
  return [
    now.getFullYear(),
    pad(now.getMonth() + 1),
    pad(now.getDate()),
    '-',
    pad(now.getHours()),
    pad(now.getMinutes()),
    pad(now.getSeconds()),
  ].join('');
}
