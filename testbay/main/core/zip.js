/**
 * 最小 zip 读取器（只解压，不压缩）。
 *
 * 为什么不引 `adm-zip` / `yauzl`：整仓运行时依赖只有 `iconv-lite` 一个，
 * SDK 安装只需要「把 Google 的 cmdline-tools.zip 解开」这一件事。
 * ZIP 的读取部分（EOCD 定位 + 中央目录遍历 + local header 偏移）不到 100 行，
 * 自己写少一个供应链风险点，也能顺手把防 zip-slip 做成硬约束。
 *
 * 支持：stored(0) / deflate(8)。不支持 ZIP64 与加密包 —— Google 的 SDK 包两者都不用。
 */

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

import { TestBayError } from './errors.js';

const EOCD_SIG = 0x06054b50;
const CD_SIG = 0x02014b50;
const LOCAL_SIG = 0x04034b50;
/** EOCD 固定 22 字节，后面最多跟 65535 字节注释 */
const EOCD_MAX_TAIL = 22 + 0xffff;

/**
 * 从尾部倒着找 EOCD 签名（注释里可能碰巧出现签名字节，所以要校验注释长度是否吻合）。
 * @param {Buffer} buffer
 */
function findEocd(buffer) {
  if (buffer.length < 22) return -1;
  const stop = Math.max(0, buffer.length - EOCD_MAX_TAIL);
  for (let i = buffer.length - 22; i >= stop; i -= 1) {
    if (buffer.readUInt32LE(i) !== EOCD_SIG) continue;
    const commentLen = buffer.readUInt16LE(i + 20);
    if (i + 22 + commentLen === buffer.length) return i;
  }
  return -1;
}

/**
 * 读中央目录，返回条目元数据。
 * @param {Buffer} buffer
 * @returns {Array<{name: string, method: number, compSize: number, uncompSize: number, localOffset: number}>}
 */
export function listZipEntries(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 22) {
    throw new TestBayError('E_SDK_ZIP_INVALID', '压缩包过短，不是有效 ZIP', `收到 ${buffer?.length ?? 0} 字节`);
  }
  const eocd = findEocd(buffer);
  if (eocd < 0) {
    throw new TestBayError('E_SDK_ZIP_INVALID', '找不到 ZIP 中央目录，文件可能未下载完整', '删掉 .part 文件重新下载');
  }
  const totalEntries = buffer.readUInt16LE(eocd + 10);
  const cdOffset = buffer.readUInt32LE(eocd + 16);
  if (totalEntries === 0xffff || cdOffset === 0xffffffff) {
    throw new TestBayError('E_SDK_ZIP_ZIP64', '不支持 ZIP64 压缩包');
  }

  /** @type {Array<any>} */
  const entries = [];
  let cursor = cdOffset;
  for (let index = 0; index < totalEntries; index += 1) {
    if (cursor + 46 > buffer.length || buffer.readUInt32LE(cursor) !== CD_SIG) {
      throw new TestBayError('E_SDK_ZIP_INVALID', `中央目录第 ${index + 1} 项损坏`);
    }
    const method = buffer.readUInt16LE(cursor + 10);
    const compSize = buffer.readUInt32LE(cursor + 20);
    const uncompSize = buffer.readUInt32LE(cursor + 24);
    const nameLen = buffer.readUInt16LE(cursor + 28);
    const extraLen = buffer.readUInt16LE(cursor + 30);
    const commentLen = buffer.readUInt16LE(cursor + 32);
    const localOffset = buffer.readUInt32LE(cursor + 42);
    const name = buffer.toString('utf8', cursor + 46, cursor + 46 + nameLen);
    entries.push({ name, method, compSize, uncompSize, localOffset });
    cursor += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

/**
 * 取某个条目的原始（可能压缩过的）字节。
 * local header 的文件名/扩展域长度可能和中央目录不同，必须以 local header 为准。
 */
function entryData(buffer, entry) {
  const at = entry.localOffset;
  if (at + 30 > buffer.length || buffer.readUInt32LE(at) !== LOCAL_SIG) {
    throw new TestBayError('E_SDK_ZIP_INVALID', `条目本地头损坏: ${entry.name}`);
  }
  const nameLen = buffer.readUInt16LE(at + 26);
  const extraLen = buffer.readUInt16LE(at + 28);
  const start = at + 30 + nameLen + extraLen;
  const end = start + entry.compSize;
  if (end > buffer.length) {
    throw new TestBayError('E_SDK_ZIP_INVALID', `条目数据越界: ${entry.name}`, '文件可能被截断');
  }
  return buffer.subarray(start, end);
}

/**
 * 把条目名拼到目标目录下，越界一律拒绝（zip-slip）。
 *
 * 三种越界写法都要拦：`../x`、`/abs`、`C:\abs`。`path.relative` 出来以 `..` 开头
 * 或仍是绝对路径，就说明解压目的地跑到 root 外面去了。
 * @param {string} root 已 resolve 的绝对目录
 * @param {string} name 压缩包里的条目名
 */
export function safeJoin(root, name) {
  const normalized = String(name ?? '').replace(/\\/g, '/');
  const isDir = normalized.endsWith('/');
  if (!normalized) {
    throw new TestBayError('E_SDK_ZIP_SLIP', '压缩包包含空文件名条目');
  }
  if (normalized.startsWith('/') || /^[A-Za-z]:/.test(normalized)) {
    throw new TestBayError('E_SDK_ZIP_SLIP', '压缩包包含绝对路径，已拒绝解压', normalized);
  }
  const dest = path.resolve(root, normalized);
  const rel = path.relative(root, dest);
  if (rel === '') {
    if (isDir) return root;
    throw new TestBayError('E_SDK_ZIP_SLIP', '压缩包包含越界路径，已拒绝解压', normalized);
  }
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new TestBayError('E_SDK_ZIP_SLIP', '压缩包包含越界路径，已拒绝解压', normalized);
  }
  return dest;
}

/**
 * 解压到目标目录，返回写出的文件清单。
 * @param {Buffer} buffer
 * @param {string} targetDir
 * @returns {string[]}
 */
export function extractZip(buffer, targetDir) {
  const root = path.resolve(targetDir);
  fs.mkdirSync(root, { recursive: true });

  /** @type {string[]} */
  const written = [];
  for (const entry of listZipEntries(buffer)) {
    const dest = safeJoin(root, entry.name);
    if (entry.name.endsWith('/')) {
      fs.mkdirSync(dest, { recursive: true });
      continue;
    }
    const raw = entryData(buffer, entry);
    let data;
    if (entry.method === 0) {
      data = raw;
    } else if (entry.method === 8) {
      data = zlib.inflateRawSync(raw);
    } else {
      throw new TestBayError('E_SDK_ZIP_METHOD', `不支持的压缩方法 ${entry.method}`, entry.name);
    }
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, data);
    written.push(dest);
  }
  return written;
}
