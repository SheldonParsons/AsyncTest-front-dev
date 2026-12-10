/**
 * JRE 自动安装（Eclipse Temurin 17 JRE，Windows x64）。
 *
 * 为什么掌测舱要自己装 JRE：`sdkmanager` 是 Java 程序，`sdkmanager.bat` 起不来
 * 就一个 SDK 包都装不了。全新机器（没 Android Studio、没配 JAVA_HOME）上，
 * 安装计划会整体阻塞在「没有可用的 Java」，引导第 3 步直接空转。
 *
 * 定位放在状态目录（`%LOCALAPPDATA%\cwz-testbay\jre`）而不是 SDK 目录：
 * JRE 是「程序运行依赖」，换个 SDK 目录不该逼着用户重下 40MB。
 *
 * 下载源走 Adoptium 官方 assets API：先拿 JSON（含 sha256 与直链），再下 zip 校验，
 * 避免下到半截文件还照解压。
 */

import fs from 'node:fs';
import path from 'node:path';

import { TestBayError } from '../core/errors.js';
import { jreDir, stateDir } from '../core/state.js';
import { downloadFile, verifyChecksum } from '../core/download.js';
import { extractZip } from '../core/zip.js';

/** 计划里这一项的包名（不是 sdkmanager 包，安装器里走专线） */
export const JRE_PACKAGE = 'jre';
export const JRE_LABEL = 'Java 运行环境（JRE 17）';
export const JRE_MAJOR = 17;

const ASSETS_API = `https://api.adoptium.net/v3/assets/latest/${JRE_MAJOR}/hotspot`
  + '?os=windows&architecture=x64&image_type=jre&vendor=eclipse';

/** JRE 安装目录：状态目录下的 `jre/` */
export function jreHome() {
  return jreDir();
}

/**
 * `bin/java.exe` 就位才算装好。
 *
 * 对齐 `config.js::javaExe` 的判定：要 java 可执行文件 + `release` 标识文件。
 * 只看目录存在会把「解压到一半」当成装好了，下次仍起不来 sdkmanager。
 */
export function jreJavaExe(home = jreHome()) {
  const exe = path.join(home, 'bin', process.platform === 'win32' ? 'java.exe' : 'java');
  try {
    if (!fs.statSync(exe).isFile()) return null;
    if (!fs.statSync(path.join(home, 'release')).isFile()) return null;
  } catch {
    return null;
  }
  return exe;
}

/** 是否已经有一份可用的自装 JRE */
export function jreInstalled(home = jreHome()) {
  return Boolean(jreJavaExe(home));
}

/**
 * 问 Adoptium 要当前 17 的 JRE 包信息。
 * @returns {Promise<{url: string, checksum: string, kind: string, name: string, size: number|null}>}
 */
export async function resolveJreArchive(fetchImpl = globalThis.fetch) {
  if (typeof fetchImpl !== 'function') {
    throw new TestBayError('E_JRE_REPOSITORY', '当前运行环境没有 fetch，无法查询 JRE 下载地址');
  }
  let response;
  try {
    response = await fetchImpl(ASSETS_API, {
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(30_000),
    });
  } catch (error) {
    throw new TestBayError(
      'E_JRE_REPOSITORY',
      `查询 JRE 下载地址失败: ${error?.message || error}`,
      '检查网络能否访问 api.adoptium.net',
    );
  }
  if (!response.ok) {
    throw new TestBayError(
      'E_JRE_REPOSITORY',
      `查询 JRE 下载地址失败: HTTP ${response.status}`,
      '检查网络能否访问 api.adoptium.net',
    );
  }
  let assets;
  try {
    assets = await response.json();
  } catch (error) {
    throw new TestBayError('E_JRE_REPOSITORY', `JRE 仓库返回的不是合法 JSON: ${error?.message || error}`);
  }
  const pkg = assets?.[0]?.binary?.package;
  if (!pkg?.link || !pkg?.checksum) {
    throw new TestBayError('E_JRE_REPOSITORY', 'JRE 仓库没有返回可用的 Windows x64 包');
  }
  return {
    url: String(pkg.link),
    checksum: String(pkg.checksum),
    kind: 'sha256',
    name: String(pkg.name || `jre-${JRE_MAJOR}-win-x64.zip`),
    size: Number(pkg.size) || null,
  };
}

/**
 * 下载地址候选。
 *
 * GitHub releases 在国内经常「连得上但拉不动」，实测直接超时（30 秒无数据）。
 * 清华 TUNA 有 Adoptium 镜像且文件名与官方完全一致，所以按文件名拼镜像路径，
 * 放第一位；官方 GitHub 直链留作兜底。两个源是同一份构建，校验和通用。
 */
export function jreDownloadUrls(archive) {
  const urls = [];
  const name = String(archive?.name ?? '');
  if (/^OpenJDK\d+U-jre_x64_windows_hotspot_[\w.+-]+\.zip$/.test(name)) {
    urls.push(`https://mirrors.tuna.tsinghua.edu.cn/Adoptium/${JRE_MAJOR}/jre/x64/windows/${name}`);
  }
  if (archive?.url) urls.push(String(archive.url));
  return [...new Set(urls)];
}

function emitEvent(ctx, event) {
  if (typeof ctx?.onEvent !== 'function') return;
  try {
    ctx.onEvent(event);
  } catch {
    /* 事件消费方的问题不该打断安装 */
  }
}

/** 解压目录里唯一的顶层文件夹（Temurin 的 zip 是 `jdk-17.x.y+z-jre/` 这种结构） */
function singleTopDir(root) {
  let entries;
  try {
    entries = fs.readdirSync(root, { withFileTypes: true });
  } catch {
    return null;
  }
  const dirs = entries.filter((entry) => entry.isDirectory());
  const files = entries.filter((entry) => entry.isFile());
  if (dirs.length === 1 && files.length === 0) return path.join(root, dirs[0].name);
  return null;
}

/**
 * 下载并安装 JRE。
 *
 * @param {{onEvent?: Function, signal?: AbortSignal, home?: string}} [ctx]
 * @param {Record<string, any>} [overrides] 测试注入（fetch / downloadFile / verifyChecksum / extractZip）
 * @returns {Promise<{ok: boolean, home: string, skipped?: boolean, error?: string}>}
 */
export async function installJre(ctx = {}, overrides = {}) {
  const home = ctx.home ?? jreHome();
  if (jreInstalled(home)) return { ok: true, home, skipped: true };

  const resolveArchive = overrides.resolveArchive
    ?? (() => resolveJreArchive(overrides.fetch ?? globalThis.fetch));
  const download = overrides.downloadFile ?? downloadFile;
  const verify = overrides.verifyChecksum ?? verifyChecksum;
  const unzip = overrides.extractZip ?? extractZip;

  const archive = await resolveArchive();
  const cacheDir = path.join(stateDir(), 'cache');
  const zipPath = path.join(cacheDir, archive.name);

  try {
    const urls = jreDownloadUrls(archive);
    let lastError = null;
    let downloaded = false;
    for (const url of urls) {
      try {
        await download(url, zipPath, {
          signal: ctx.signal,
          onProgress: (info) => emitEvent(ctx, {
            type: 'download',
            package: JRE_PACKAGE,
            percent: info.percent,
            bytes: info.bytes,
            total: info.total,
          }),
        });
        downloaded = true;
        break;
      } catch (error) {
        lastError = error;
        // 换源前清掉半截文件：不同源的字节拼在一起会把校验搞成永远不过
        for (const file of [zipPath, `${zipPath}.part`]) {
          try {
            fs.rmSync(file, { force: true });
          } catch {
            /* ignore */
          }
        }
        emitEvent(ctx, {
          type: 'output',
          package: JRE_PACKAGE,
          line: `下载源不可用（${url.replace(/^https?:\/\/([^/]+).*/, '$1')}），换下一个`,
        });
        if (ctx.signal?.aborted) break;
      }
    }
    if (!downloaded) throw lastError ?? new TestBayError('E_JRE_DOWNLOAD', 'JRE 下载失败');
    if (archive.checksum) await verify(zipPath, archive.kind || 'sha256', archive.checksum, 'JRE');

    emitEvent(ctx, { type: 'output', package: JRE_PACKAGE, line: '下载完成，正在解压' });
    fs.mkdirSync(stateDir(), { recursive: true });
    const extractRoot = fs.mkdtempSync(path.join(stateDir(), 'jre-extract-'));
    try {
      unzip(fs.readFileSync(zipPath), extractRoot);
      const source = singleTopDir(extractRoot) ?? extractRoot;
      if (!fs.existsSync(path.join(source, 'bin', process.platform === 'win32' ? 'java.exe' : 'java'))) {
        throw new TestBayError('E_JRE_ARCHIVE_INVALID', 'JRE 压缩包里没有 bin/java');
      }
      // 半成品目录直接换掉，别让下次误判成已装
      fs.rmSync(home, { recursive: true, force: true });
      fs.mkdirSync(path.dirname(home), { recursive: true });
      try {
        fs.renameSync(source, home);
      } catch {
        // 跨盘/占用时退回递归复制（与 cmdline-tools 自举同一处理）
        fs.cpSync(source, home, { recursive: true });
      }
    } finally {
      fs.rmSync(extractRoot, { recursive: true, force: true });
    }
  } finally {
    // zip 留着没意义（40MB），下次版本变了也用不上
    try {
      fs.rmSync(zipPath, { force: true });
    } catch {
      /* ignore */
    }
  }

  if (!jreInstalled(home)) {
    throw new TestBayError('E_JRE_ARCHIVE_INVALID', 'JRE 解压后仍找不到 bin/java，安装未完成');
  }
  // 让下一次 loadConfig 把 java 解析到这份 JRE（体检/后续包都靠它）
  try {
    const { clearConfigCache } = await import('../core/config.js');
    clearConfigCache();
  } catch {
    /* 拿不到缓存清理也不影响本进程内的实时探测 */
  }
  emitEvent(ctx, { type: 'output', package: JRE_PACKAGE, line: `JRE 已就绪: ${home}` });
  return { ok: true, home };
}
