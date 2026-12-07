/**
 * `cwz_screen`：抓设备屏幕并落盘。
 *
 * 对齐 Python `core/ops.py::screen()`，但去掉了 `compare` 像素对比
 * （Python 侧依赖 PNG 解码，本仓暂无解码依赖；对比能力留到需要时再补）。
 * 额外返回 `dataUrl`，供界面直接 <img> 渲染，避免渲染进程再读一次文件。
 */

import fs from 'node:fs';
import path from 'node:path';

import { adbReadBytes, resolveSerial } from '../core/adb.js';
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

/** 截图输出目录：`<state>/screens` */
export function screensDir() {
  return path.join(stateDir(), 'screens');
}

/**
 * 抓一张当前屏幕。
 * @param {any} config
 * @param {{serial?: string | null, out?: string | null}} [options]
 */
export async function captureScreen(config, options = {}) {
  const { serial: requested = null, out = null } = options;
  const serial = await resolveSerial(config, requested);

  const buffer = await adbReadBytes(config, serial, ['exec-out', 'screencap', '-p'], { timeout: 60 });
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
