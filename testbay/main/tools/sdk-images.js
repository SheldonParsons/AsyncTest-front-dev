/**
 * 系统镜像清单（`cwz_system_images`）。
 *
 * 回答两个问题：**仓库里有哪些 x86_64 镜像能装**、**本机已经装了哪些**。
 * 有了这份清单，UI 才能让用户挑版本，`cwz_sdk_install` 才有具体的包名可喂。
 *
 * ## 为什么必须拼行再解析
 *
 * `sdkmanager --list` 是**宽表格**，Windows 控制台宽度不足时它按字符宽度硬折行：
 *
 * ```
 *   system-images;android-31;google_apis_playstore;x86_64 | 9 | Google Play In
 *     tel x86_64 Atom System Image | system-images\android-31\google_apis_playstore\x8
 *     6_64
 * ```
 *
 * 注意 `In` + `tel` = `Intel`、`x8` + `6_64` = `x86_64` —— 是**词内硬切**，
 * 拼回去时不能补空格。逐行正则会在这种输出上漏掉大半条目，所以先按
 * 「行首是不是新包名」判断续行，拼成完整行再抽字段。
 *
 * ## 为什么缓存 24 小时
 *
 * `--list` 要 30~60 秒（要联网问 Google 仓库）。UI 每次刷新环境都跑一遍的话，
 * 环境面板会卡到不可用。镜像清单本身变化极慢，一天一次足够。
 */

import path from 'node:path';

import { runTool } from '../core/adb.js';
import { TestBayError } from '../core/errors.js';
import { readJson, stateDir, writeJsonAtomic } from '../core/state.js';
import { installedSystemImages } from './env.js';

export const IMAGE_CACHE_NAME = 'sdk-repo-cache.json';
/** 清单缓存有效期：24 小时 */
export const IMAGE_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
/** `--list` 单次实测 30~60 秒，留足余量；超时说明网络或 sdkmanager 有问题 */
export const LIST_TIMEOUT_S = 180;

/** 只认这三个渠道：`default`（AOSP）/ `google_apis` / `google_apis_playstore` */
export const NORMAL_TAGS = new Set(['default', 'google_apis', 'google_apis_playstore']);
/** ATD 是「无界面测试专用」镜像，智爷明确不做，但清单里保留并打标 */
export const ATD_TAGS = new Set(['aosp_atd', 'google_atd']);
/** 只列 x86_64：Windows/Intel 主机上 arm64 镜像跑不起来 */
export const DEFAULT_ABI = 'x86_64';
/** 推荐位：稳定、生态最全的三个版本 */
export const RECOMMENDED_APIS = new Set([31, 33, 34]);

/** 镜像包名正则：`system-images;android-33;google_apis_playstore;x86_64` */
const PACKAGE_RE = /system-images;android-(\d+);([A-Za-z0-9_]+);([A-Za-z0-9_-]+)/;

/** 缓存文件路径 */
export function imageCachePath() {
  return path.join(stateDir(), IMAGE_CACHE_NAME);
}

/**
 * 把 `sdkmanager --list` 的折行表格拼回完整行。
 *
 * 判据只有一条：**行首是 `system-images;` 就是新条目，否则算上一条的续行**。
 * 只关心镜像，其它包（platform-tools / build-tools …）的折行一概不理。
 *
 * @param {string} text sdkmanager 的原始输出
 * @returns {string[]} 拼好的、以 `system-images;` 开头的完整行
 */
export function joinImageRows(text) {
  /** @type {string[]} */
  const rows = [];
  /** @type {string | null} */
  let buffer = null;

  const flush = () => {
    if (buffer) rows.push(buffer);
    buffer = null;
  };

  for (const raw of String(text ?? '').replace(/\r\n/g, '\n').split('\n')) {
    const line = raw.trim();
    if (!line) {
      flush();
      continue;
    }
    if (line.startsWith('system-images;')) {
      flush();
      buffer = line;
      continue;
    }
    // 续行：词内硬折，直接贴上去，不补空格
    if (buffer) buffer += line;
  }
  flush();
  return rows;
}

/**
 * 从一条完整行里抽出镜像四要素。
 * @param {string} row
 * @returns {{package: string, api: number, tag: string, abi: string} | null}
 */
export function parseImageRow(row) {
  const match = PACKAGE_RE.exec(String(row ?? ''));
  if (!match) return null;
  const api = Number(match[1]);
  if (!Number.isFinite(api)) return null;
  return {
    package: `system-images;android-${match[1]};${match[2]};${match[3]}`,
    api,
    tag: match[2],
    abi: match[3],
  };
}

/**
 * 按 `Installed packages:` / `Available Packages:` 两段切开。
 *
 * 段落标记不存在时（输出被截断、语言不同）整段当 available 处理，
 * 宁可多给几条也不要一条都不给。
 *
 * @param {string} text
 * @returns {{installed: string, available: string}}
 */
export function splitListSections(text) {
  const source = String(text ?? '').replace(/\r\n/g, '\n');
  const marker = /^Available Packages:\s*$/m.exec(source);
  if (!marker) return { installed: '', available: source };
  const at = marker.index;
  return {
    installed: source.slice(0, at),
    available: source.slice(at + marker[0].length),
  };
}

/**
 * 解析整份 `sdkmanager --list` 输出。
 *
 * @param {string} text
 * @returns {{installed: Array<{package: string, api: number, tag: string, abi: string}>, available: Array<{package: string, api: number, tag: string, abi: string}>}}
 */
export function parseSdkmanagerList(text) {
  const sections = splitListSections(text);
  const collect = (chunk) => {
    /** @type {Map<string, {package: string, api: number, tag: string, abi: string}>} */
    const unique = new Map();
    for (const row of joinImageRows(chunk)) {
      const parsed = parseImageRow(row);
      if (parsed && !unique.has(parsed.package)) unique.set(parsed.package, parsed);
    }
    return [...unique.values()];
  };
  return { installed: collect(sections.installed), available: collect(sections.available) };
}

/** 镜像路径 `android-31/google_apis_playstore/x86_64` → 包名 */
export function imagePathToPackage(image) {
  const parts = String(image ?? '').replace(/\\/g, '/').split('/').filter(Boolean);
  if (parts.length !== 3) return null;
  return `system-images;${parts.join(';')}`;
}

/** 包名 → 镜像路径（与 {@link imagePathToPackage} 互逆） */
export function packageToImagePath(pkg) {
  const parts = String(pkg ?? '').split(';').filter(Boolean);
  if (parts.length !== 4 || parts[0] !== 'system-images') return null;
  return parts.slice(1).join('/');
}

/** 渠道的中文名，UI 与 agent 都读这一份 */
export function tagLabel(tag) {
  switch (tag) {
    case 'google_apis_playstore':
      return 'Google Play 版';
    case 'google_apis':
      return 'Google APIs 版';
    case 'default':
      return 'AOSP 纯净版';
    case 'aosp_atd':
    case 'google_atd':
      return 'ATD 无界面测试版';
    default:
      return tag;
  }
}

/** 这个镜像进不进推荐位 */
export function isRecommended(api, tag) {
  return RECOMMENDED_APIS.has(Number(api)) && tag === 'google_apis_playstore';
}

/**
 * API level → 市场版 Android 版本名。
 *
 * `android-33` 的 33 是 API level，对应的是 **Android 13**。对外输出（工具出参、
 * 安装计划标签）一律带上版本名，否则用户会以为有 Android 33 这种东西。
 * 表里没有的返回 null，调用方就只说 API 号，不猜。
 */
const ANDROID_VERSIONS = {
  21: '5.0', 22: '5.1', 23: '6.0', 24: '7.0', 25: '7.1',
  26: '8.0', 27: '8.1', 28: '9', 29: '10', 30: '11',
  31: '12', 32: '12L', 33: '13', 34: '14', 35: '15', 36: '16',
};

/** `35` → `'15'`；未知返回 null（`36.1` 这类小版本按整数段取） */
export function androidVersionName(api) {
  const n = Number(api);
  if (!Number.isFinite(n)) return null;
  return ANDROID_VERSIONS[Math.floor(n)] ?? null;
}

/** `35` → `Android 15`；未知返回 `API 37` */
export function androidVersionLabel(api) {
  const name = androidVersionName(api);
  const n = Number(api);
  if (!Number.isFinite(n)) return '未知版本';
  return name ? `Android ${name}` : `API ${n}`;
}

/**
 * 读缓存。
 * @returns {{fetched_at: string, rows: Array<any>} | null}
 */
export function readImageCache() {
  const raw = readJson(imageCachePath(), null);
  if (!raw || typeof raw !== 'object') return null;
  if (!Array.isArray(raw.rows)) return null;
  return raw;
}

/** 缓存是否已过期（没有缓存也算过期） */
export function isCacheStale(cache, now = Date.now()) {
  if (!cache?.fetched_at) return true;
  const at = Date.parse(cache.fetched_at);
  if (!Number.isFinite(at)) return true;
  return now - at > IMAGE_CACHE_TTL_MS;
}

/** 写缓存 */
export function writeImageCache(rows) {
  const payload = { fetched_at: new Date().toISOString(), rows };
  writeJsonAtomic(imageCachePath(), payload);
  return payload;
}

/**
 * 跑一次 `sdkmanager --list`，只留镜像相关的行。
 *
 * @param {import('../core/config.js').Config} config
 */
export async function fetchImageList(config) {
  const sdkmanager = config?.sdkmanager;
  if (!sdkmanager) {
    throw new TestBayError(
      'E_SDK_REPO_UNAVAILABLE',
      '找不到 sdkmanager，读不了镜像清单',
      '先装 Android SDK Command-line Tools（环境面板「安装缺失组件」可以自动装）',
    );
  }

  let result;
  try {
    result = await runTool(sdkmanager, [`--sdk_root=${config.sdkRoot}`, '--list'], {
      env: config.sdkmanagerEnv(),
      timeout: LIST_TIMEOUT_S,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new TestBayError('E_SDK_REPO_UNAVAILABLE', '拉不到镜像仓库清单', message);
  }

  const output = `${result.stdout ?? ''}\n${result.stderr ?? ''}`;
  const parsed = parseSdkmanagerList(output);
  // 退出码非 0 但已经解析出条目时仍按成功处理：sdkmanager 常在结尾打一句
  // 「Warning: ...」就返回 1，清单其实是完整的，此时报错等于白白丢掉结果。
  if (result.code !== 0 && !parsed.available.length && !parsed.installed.length) {
    const tail = output.trim().split(/\r?\n/).filter(Boolean).slice(-3).join(' / ');
    throw new TestBayError(
      'E_SDK_REPO_UNAVAILABLE',
      '拉不到镜像仓库清单，检查网络或 sdkmanager 是否可用',
      tail || `sdkmanager 退出码 ${result.code}`,
    );
  }
  return parsed;
}

/**
 * 本机已装的镜像，附带 api/tag/abi 三要素。
 *
 * 走 `installedSystemImages`（扫磁盘）而不是 sdkmanager 输出：磁盘是唯一真相，
 * 而且这一步不该依赖网络。
 *
 * @param {string} sdkRoot
 */
export function installedImageDetails(sdkRoot) {
  return installedSystemImages(sdkRoot).map((image) => {
    const parts = image.split('/');
    const api = Number(String(parts[0] ?? '').replace(/^android-/, ''));
    return {
      image,
      package: imagePathToPackage(image),
      api: Number.isFinite(api) ? api : null,
      android_version: Number.isFinite(api) ? androidVersionName(api) : null,
      android_label: Number.isFinite(api) ? androidVersionLabel(api) : '未知版本',
      tag: parts[1] ?? '',
      abi: parts[2] ?? '',
    };
  });
}

/**
 * 把仓库原始行整理成给 UI 的 available 列表：过滤 ABI、打推荐/仅测试标记、排序。
 *
 * 抽成纯函数是为了能单测 —— 过滤规则错了会直接让用户看到跑不了的 arm64 镜像。
 *
 * @param {Array<{package: string, api: number, tag: string, abi: string}>} rows
 * @param {Set<string>} installedPackages
 */
export function buildAvailable(rows, installedPackages) {
  return (Array.isArray(rows) ? rows : [])
    .filter((row) => row?.abi === DEFAULT_ABI)
    .map((row) => ({
      package: row.package,
      api: row.api,
      android_version: androidVersionName(row.api),
      android_label: androidVersionLabel(row.api),
      tag: row.tag,
      tag_label: tagLabel(row.tag),
      abi: row.abi,
      installed: installedPackages.has(row.package),
      recommended: isRecommended(row.api, row.tag),
      test_only: ATD_TAGS.has(row.tag),
    }))
    .sort((left, right) => {
      // 推荐位在前 → API 高的在前 → 同版本按渠道名固定顺序
      if (left.recommended !== right.recommended) return left.recommended ? -1 : 1;
      if (left.api !== right.api) return right.api - left.api;
      return String(left.tag).localeCompare(String(right.tag));
    });
}

/**
 * `cwz_system_images` 主入口。
 *
 * @param {import('../core/config.js').Config} config
 * @param {{refresh?: boolean, available?: boolean}} [options]
 *   - `refresh: true` 跳过缓存重新问仓库
 *   - `available: false` 只列本机已装，不跑 sdkmanager（秒回）
 */
export async function systemImages(config, options = {}) {
  const refresh = Boolean(options.refresh);
  const wantAvailable = options.available !== false;

  const installed = installedImageDetails(config.sdkRoot);
  const installedPackages = new Set(installed.map((item) => item.package).filter(Boolean));

  if (!wantAvailable) {
    const cache = readImageCache();
    return {
      installed,
      available: [],
      cached_at: cache?.fetched_at ?? null,
      stale: false,
      note: '只列本机已装镜像（available=false）',
    };
  }

  /** @type {Array<{package: string, api: number, tag: string, abi: string}>} */
  let rows = [];
  let cachedAt = null;
  let stale = false;

  const cache = readImageCache();
  const usable = cache && !refresh && !isCacheStale(cache);

  if (usable) {
    rows = cache.rows;
    cachedAt = cache.fetched_at;
  } else {
    try {
      const parsed = await fetchImageList(config);
      // 仓库段的镜像才是「可装清单」；installed 段已经由磁盘扫描覆盖
      rows = parsed.available;
      const written = writeImageCache(rows);
      cachedAt = written.fetched_at;
    } catch (error) {
      if (!cache) throw error;
      // 有旧缓存就先用旧的，别让一次网络抖动把整页打空
      rows = cache.rows;
      cachedAt = cache.fetched_at;
      stale = true;
    }
  }

  const available = buildAvailable(rows, installedPackages);

  return {
    installed,
    available,
    cached_at: cachedAt,
    stale,
  };
}
