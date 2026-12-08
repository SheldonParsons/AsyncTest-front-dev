/**
 * Google SDK 仓库元数据解析（只读 cmdline-tools 那一小块）。
 *
 * 对齐 Python `core/sdk_install.py::_repository_archive` + `_official_url`：
 * 从 `repository2-3.xml` 里挑出「稳定通道 + 版本 ≤ 19.0.0 + windows」的
 * cmdline-tools 压缩包，返回下载地址与校验值。
 *
 * **为什么用正则而不上 XML 解析器**：repository2-3.xml 是 Google 机器生成的，
 * 结构规整、无 CDATA、属性值里没有 `>`，凡是这里用得上的字段都在固定层级。
 * 手写 DOM 反而要维护一堆嵌套状态。仓库 XML 的格式由 Google 决定，真变了
 * 解析会直接抛 E_SDK_REPOSITORY_PARSE，不会静默装错东西。
 *
 * **为什么锁 19.0.0**：23.0 起 sdkmanager.bat 只转发 android.exe，
 * Windows 上装大包会报「文件被占用」，19.0 是最后一个经典实现。
 */

import http from 'node:http';
import https from 'node:https';

import { TestBayError } from '../core/errors.js';

export const REPOSITORY_URL = 'https://dl.google.com/android/repository/repository2-3.xml';
export const OFFICIAL_HOST = 'dl.google.com';
/** cmdline-tools 版本上限：再高就换成 android.exe 转发了 */
export const CMDLINE_TOOLS_MAX_VERSION = [19, 0, 0];

/** 仓库 XML 约 4 MB，留点余量；再大说明拿到的是错页 */
const MAX_XML_BYTES = 32 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 30_000;

/**
 * 把仓库里的相对地址拼成绝对地址，并强制 Google 官方 HTTPS——
 * 仓库文件是网络来的，不能让它把我们指到任意主机去下载可执行文件。
 * @param {string} url
 * @param {string} [base]
 */
export function officialUrl(url, base = REPOSITORY_URL) {
  let absolute;
  try {
    absolute = new URL(String(url ?? '').trim(), base).toString();
  } catch {
    throw new TestBayError('E_SDK_REPOSITORY_PARSE', `仓库里的下载地址不合法: ${url}`);
  }
  const parsed = new URL(absolute);
  if (parsed.protocol !== 'https:' || parsed.hostname !== OFFICIAL_HOST) {
    throw new TestBayError('E_SDK_SOURCE_UNTRUSTED', `拒绝非 Google 官方 HTTPS 地址: ${absolute}`);
  }
  return absolute;
}

/** 取第一个 `<tag ...>text</tag>` 的文本 */
function tagText(xml, tag) {
  const match = new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`).exec(xml);
  return match ? match[1].trim() : null;
}

/** 版本三段转数字数组，缺项按 0 */
function revisionOf(xml) {
  const block = /<revision\b[^>]*>([\s\S]*?)<\/revision>/.exec(xml);
  if (!block) return [0, 0, 0];
  return ['major', 'minor', 'micro'].map((tag) => {
    const value = tagText(block[1], tag);
    const num = Number(value);
    return Number.isFinite(num) ? num : 0;
  });
}

/** 版本数组比较：a>b 返回正数 */
function compareVersion(a, b) {
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
    const left = a[i] ?? 0;
    const right = b[i] ?? 0;
    if (left !== right) return left - right;
  }
  return 0;
}

/** 包块里是否声明了稳定通道（channel-0） */
function isStable(xml) {
  return /<channelRef\b[^>]*\bref\s*=\s*["']channel-0["']/.test(xml);
}

/**
 * 从仓库 XML 里挑出最合适的 cmdline-tools 压缩包。
 * @param {string} xmlText
 * @param {string} [baseUrl]
 * @returns {{url: string, kind: 'sha1'|'sha256', checksum: string, version: string}}
 */
export function parseCmdlineToolsArchive(xmlText, baseUrl = REPOSITORY_URL) {
  const text = String(xmlText ?? '');
  if (!text.includes('remotePackage')) {
    throw new TestBayError('E_SDK_REPOSITORY_PARSE', '仓库内容里没有 remotePackage', '可能是网络返回了错误页');
  }

  /** @type {{version: number[], url: string, kind: string, checksum: string} | null} */
  let best = null;

  for (const match of text.matchAll(/<remotePackage\b([^>]*)>([\s\S]*?)<\/remotePackage>/g)) {
    const pathAttr = /path\s*=\s*["']([^"']*)["']/.exec(match[1])?.[1] ?? '';
    if (!pathAttr.startsWith('cmdline-tools;')) continue;
    if (!isStable(match[2])) continue;

    const version = revisionOf(match[2]);
    if (compareVersion(version, CMDLINE_TOOLS_MAX_VERSION) > 0) continue;
    if (best && compareVersion(version, best.version) <= 0) continue;

    for (const archive of match[2].matchAll(/<archive\b[^>]*>([\s\S]*?)<\/archive>/g)) {
      const body = archive[1];
      const host = tagText(body, 'host-os');
      // 没有 host-os 视为通用包；只要 windows 的
      if (host && host !== 'windows') continue;

      const complete = /<complete\b[^>]*>([\s\S]*?)<\/complete>/.exec(body)?.[1];
      if (!complete) continue;
      const url = tagText(complete, 'url');
      const checksumMatch = /<checksum\b([^>]*)>([^<]*)<\/checksum>/.exec(complete);
      if (!url || !checksumMatch) continue;
      const checksum = checksumMatch[2].trim();
      if (!checksum) continue;
      const kind = (/type\s*=\s*["']([^"']*)["']/.exec(checksumMatch[1])?.[1] ?? 'sha1').toLowerCase();

      best = {
        version,
        url: officialUrl(url, baseUrl),
        kind: kind === 'sha256' ? 'sha256' : 'sha1',
        checksum,
      };
      break;
    }
  }

  if (!best) {
    throw new TestBayError(
      'E_SDK_REPOSITORY_PARSE',
      '官方仓库里没有可用的 Windows cmdline-tools',
      '可能是 Google 调整了包结构；也可以先在 Android Studio 里装一次 cmdline-tools，再回来重试',
    );
  }
  return {
    url: best.url,
    kind: best.kind,
    checksum: best.checksum,
    version: best.version.join('.'),
  };
}

/**
 * 拉仓库 XML 文本。
 * @param {{url?: string, timeout?: number}} [options]
 */
export async function fetchRepositoryXml(options = {}) {
  const url = options.url ?? REPOSITORY_URL;
  const timeout = options.timeout ?? FETCH_TIMEOUT_MS;
  const parsed = new URL(url);
  const lib = parsed.protocol === 'https:' ? https : http;

  return new Promise((resolve, reject) => {
    const req = lib.get(parsed, { headers: { 'Accept-Encoding': 'identity' } }, (res) => {
      const status = Number(res.statusCode) || 0;
      if (status !== 200) {
        res.resume();
        reject(new TestBayError('E_SDK_REPOSITORY', `读取 SDK 仓库失败 HTTP ${status}`, url));
        return;
      }
      /** @type {Buffer[]} */
      const chunks = [];
      let size = 0;
      res.on('data', (chunk) => {
        size += chunk.length;
        if (size > MAX_XML_BYTES) {
          res.destroy();
          reject(new TestBayError('E_SDK_REPOSITORY', '仓库内容异常大，已中止', url));
          return;
        }
        chunks.push(chunk);
      });
      res.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
      res.on('error', (error) => reject(new TestBayError('E_SDK_REPOSITORY', '读取 SDK 仓库中断', String(error?.message ?? error))));
    });
    req.setTimeout(timeout, () => {
      req.destroy(new TestBayError('E_SDK_REPOSITORY', `读取 SDK 仓库超时（${Math.round(timeout / 1000)} 秒）`, url));
    });
    req.on('error', (error) => {
      if (error instanceof TestBayError) reject(error);
      else reject(new TestBayError('E_SDK_REPOSITORY', '读取 SDK 仓库失败', String(error?.message ?? error)));
    });
  });
}
