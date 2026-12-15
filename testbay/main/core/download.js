/**
 * 文件下载器：HTTPS 流式落盘 + Range 续传 + 进度回调 + 可取消。
 *
 * 对齐 Python `core/sdk_install.py::_download`：
 *   - 先写 `<目标>.part`，下完再 rename —— 中途失败不会留下半个「看起来完整」的文件
 *   - `.part` 已存在且非空时带 `Range: bytes=N-`，服务端回 206 就接着写
 *   - 服务端回 200（不支持续传）就把 offset 归零重写，绝不把两段拼成脏文件
 *
 * 用 `node:http(s)` 而不是 fetch：要拿逐块进度和 Range 语义，底层 request 最直接。
 */

import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import path from 'node:path';

import { TestBayError } from './errors.js';

const MAX_REDIRECTS = 5;
const IDLE_TIMEOUT_MS = 30_000;
const REDIRECT_CODES = new Set([301, 302, 303, 307, 308]);
/**
 * 默认 User-Agent。
 *
 * Node 的 http 客户端默认**不发** UA，而部分镜像站（清华 TUNA 就是）会对空 UA
 * 直接回 403 —— 表现为「明明浏览器/curl 能下，程序里 403」，很难查。带上一个
 * 明确的 UA 既能过掉这类拦截，也方便服务端定位流量来源。调用方可以覆盖。
 */
const DEFAULT_UA = 'cwz-testbay/1.0 (+electron)';

/** 取消检查统一出口，省得每处都写 signal?.aborted */
function throwIfAborted(signal) {
  if (signal?.aborted) throw new TestBayError('E_SDK_CANCELLED', '下载已取消');
}

/** `.part` 现有字节数，读不到按 0 */
function partSize(part) {
  try {
    const stat = fs.statSync(part);
    return stat.isFile() ? stat.size : 0;
  } catch {
    return 0;
  }
}

/**
 * 单次请求（不含重定向）。
 * @returns {Promise<{redirect: true, location: string} | {bytes: number, total: number}>}
 */
function requestOnce(url, ctx) {
  return new Promise((resolve, reject) => {
    let parsed;
    try {
      parsed = new URL(url);
    } catch {
      reject(new TestBayError('E_SDK_DOWNLOAD', `下载地址不合法: ${url}`));
      return;
    }
    const lib = parsed.protocol === 'https:' ? https : parsed.protocol === 'http:' ? http : null;
    if (!lib) {
      reject(new TestBayError('E_SDK_DOWNLOAD', `不支持的协议: ${parsed.protocol}`, url));
      return;
    }

    const headers = { ...ctx.headers };
    if (ctx.offset > 0) headers.Range = `bytes=${ctx.offset}-`;

    const req = lib.request(parsed, { method: 'GET', headers }, (res) => {
      const status = Number(res.statusCode) || 0;
      if (REDIRECT_CODES.has(status)) {
        const location = res.headers.location;
        res.resume();
        if (!location) {
          reject(new TestBayError('E_SDK_DOWNLOAD', `重定向缺少 Location（HTTP ${status}）`, url));
          return;
        }
        resolve({ redirect: true, location: new URL(location, parsed).toString() });
        return;
      }

      if (status !== 200 && status !== 206) {
        res.resume();
        reject(new TestBayError('E_SDK_DOWNLOAD', `下载失败 HTTP ${status}`, url));
        return;
      }

      // 206 才能接着写；200 说明服务端不认 Range，必须从头写
      const offset = status === 206 ? ctx.offset : 0;
      const declared = Number(res.headers['content-length'] || 0);
      const total = declared > 0 ? declared + offset : 0;
      let written = offset;

      const stream = fs.createWriteStream(ctx.part, { flags: offset > 0 ? 'a' : 'w' });
      let settled = false;
      const fail = (error) => {
        if (settled) return;
        settled = true;
        stream.destroy();
        res.destroy();
        reject(error);
      };

      res.on('data', (chunk) => {
        if (ctx.signal?.aborted) {
          fail(new TestBayError('E_SDK_CANCELLED', '下载已取消'));
          return;
        }
        if (settled) return;
        written += chunk.length;
        if (!stream.write(chunk)) res.pause();
        if (typeof ctx.onProgress === 'function') {
          try {
            ctx.onProgress({
              bytes: written,
              total,
              percent: total > 0 ? Math.min(100, Math.floor((written * 100) / total)) : 0,
            });
          } catch {
            /* 消费方自己的问题，不影响下载 */
          }
        }
      });
      stream.on('drain', () => res.resume());

      res.on('end', () => {
        if (settled) return;
        settled = true;
        stream.end(() => resolve({ bytes: written, total: total || written }));
      });
      res.on('error', (error) => fail(new TestBayError('E_SDK_DOWNLOAD', '下载中断', String(error?.message ?? error))));
      stream.on('error', (error) => fail(new TestBayError('E_SDK_DOWNLOAD', '写入失败', String(error?.message ?? error))));
    });

    req.setTimeout(IDLE_TIMEOUT_MS, () => {
      req.destroy(new TestBayError('E_SDK_DOWNLOAD', `下载超时（${IDLE_TIMEOUT_MS / 1000} 秒无数据）`, url));
    });
    req.on('error', (error) => {
      if (error instanceof TestBayError) reject(error);
      else reject(new TestBayError('E_SDK_DOWNLOAD', `下载失败: ${url}`, String(error?.message ?? error)));
    });
    // 取消要能立刻打断连接：只在 data 回调里查 signal 的话，无数据的挂起连接会拖到超时
    const onAbort = () => req.destroy(new TestBayError('E_SDK_CANCELLED', '下载已取消'));
    if (ctx.signal) {
      if (ctx.signal.aborted) {
        req.destroy();
        reject(new TestBayError('E_SDK_CANCELLED', '下载已取消'));
        return;
      }
      ctx.signal.addEventListener?.('abort', onAbort, { once: true });
      req.on('close', () => ctx.signal?.removeEventListener?.('abort', onAbort));
    }
    req.end();
  });
}

/**
 * 下载到本地文件，支持续传。
 *
 * @param {string} url
 * @param {string} dest
 * @param {{onProgress?: (info: {bytes: number, total: number, percent: number}) => void,
 *          signal?: AbortSignal, headers?: Record<string, string>}} [options]
 * @returns {Promise<{path: string, bytes: number, total: number}>}
 */
export async function downloadFile(url, dest, options = {}) {
  const target = path.resolve(dest);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const part = `${target}.part`;
  const offset = partSize(part);

  const ctx = {
    part,
    offset,
    headers: { 'User-Agent': DEFAULT_UA, ...(options.headers ?? {}) },
    onProgress: options.onProgress,
    signal: options.signal,
  };

  let current = url;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    throwIfAborted(options.signal);
    const result = await requestOnce(current, ctx);
    if (result && result.redirect) {
      current = result.location;
      continue;
    }
    throwIfAborted(options.signal);
    fs.renameSync(part, target);
    return { path: target, bytes: result.bytes, total: result.total };
  }
  throw new TestBayError('E_SDK_DOWNLOAD', `重定向次数超过 ${MAX_REDIRECTS} 次`, url);
}

/**
 * 校验文件摘要，不匹配就删文件（留着会让下次续传接着用坏数据）。
 * @param {string} file
 * @param {'sha1'|'sha256'} kind
 * @param {string} expected
 * @param {string} [label]
 */
export async function verifyChecksum(file, kind, expected, label = '文件') {
  const { createHash } = await import('node:crypto');
  const algorithm = String(kind).toLowerCase() === 'sha256' ? 'sha256' : 'sha1';
  const hash = createHash(algorithm);
  await new Promise((resolve, reject) => {
    const stream = fs.createReadStream(file);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', resolve);
    stream.on('error', reject);
  });
  const actual = hash.digest('hex').toLowerCase();
  if (actual !== String(expected).toLowerCase()) {
    try {
      fs.rmSync(file, { force: true });
    } catch {
      /* ignore */
    }
    throw new TestBayError('E_SDK_CHECKSUM', `${label} 下载校验失败`, `期望 ${expected}，实际 ${actual}`);
  }
  return actual;
}
