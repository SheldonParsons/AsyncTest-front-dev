/**
 * 国内镜像直下（腾讯云镜像站）——把大包的下载从 Google 官方源挪到镜像站。
 *
 * 实测 Google 直连约 0.28 MB/s，1.36 GB 系统镜像要 40 分钟以上；
 * 镜像站约 13 MB/s，同一包约 2 分钟。镜像只提供**字节**：
 *   - 元数据（url / size / sha1）一律取自 Google 官方仓库 XML
 *   - 下载完必须通过官方校验值，否则删文件并回退 sdkmanager 走官方源
 *
 * 覆盖系统镜像（最大头）与主仓库里的 platform-tools / emulator / build-tools；
 * 任何一步失败都返回 `{ok:false,error}`，由调用方决定是否回退 sdkmanager。
 * 不在这里抛异常：回退逻辑在 sdk-install.js 里统一处理。
 */

import fs from 'node:fs';
import path from 'node:path';

import { TestBayError } from '../core/errors.js';
import { looksLikeSystemImageDir, packageExistsOnDisk } from '../core/sdk-queue.js';
import { systemImageRepositoryUrl } from './sdk-repository.js';

/** 镜像安装支持的包族（其余仍走 sdkmanager） */
const MIRROR_FAMILIES = new Set(['system-images', 'platform-tools', 'emulator', 'build-tools']);

/** 事件转发：消费方异常不影响安装 */
function emitEvent(ctx, event) {
  if (typeof ctx?.onEvent !== 'function') return;
  try {
    ctx.onEvent(event);
  } catch {
    /* ignore */
  }
}

/** 非空文件？ */
function fileSizeOf(target) {
  try {
    const stat = fs.statSync(target);
    return stat.isFile() ? stat.size : -1;
  } catch {
    return -1;
  }
}

function dirHasAnyFile(dir, names) {
  return names.some((name) => fileSizeOf(path.join(dir, name)) > 0);
}

/** 移除目录/文件（不存在也当成功） */
function rmrf(target) {
  try {
    fs.rmSync(target, { recursive: true, force: true });
  } catch {
    /* ignore */
  }
}

/** 在解压结果里找「真正的内容目录」：先看根，再逐层向下，最多 3 层 */
function findContentDir(root, predicate, depth = 0) {
  if (predicate(root)) return root;
  if (depth >= 3) return null;
  let entries = [];
  try {
    entries = fs.readdirSync(root, { withFileTypes: true }).filter((entry) => entry.isDirectory());
  } catch {
    return null;
  }
  for (const entry of entries) {
    const hit = findContentDir(path.join(root, entry.name), predicate, depth + 1);
    if (hit) return hit;
  }
  return null;
}

/** 把解压出来的目录搬到目标位置（先清掉不完整的目标目录） */
function placeDir(source, target) {
  fs.mkdirSync(path.dirname(target), { recursive: true });
  rmrf(target);
  try {
    fs.renameSync(source, target);
  } catch {
    // 跨盘或占用时退回递归复制
    fs.cpSync(source, target, { recursive: true });
    rmrf(source);
  }
}

/** 包名 → 可做文件名的安全片段 */
function safeName(pkg) {
  return String(pkg).replace(/[^A-Za-z0-9._-]+/g, '_');
}

/** `system-images;android-31;google_apis_playstore;x86_64` → 三段要素 */
function parseSystemImagePackage(pkg) {
  const parts = String(pkg ?? '').split(';').filter(Boolean);
  if (parts.length !== 4 || parts[0] !== 'system-images') return null;
  return { api: parts[1], tag: parts[2], abi: parts[3] };
}

/**
 * 生成 sdkmanager 风格的 `package.xml`（系统镜像目录里那份）。
 *
 * avdmanager / sdkmanager 靠这份元数据把目录识别成「已安装的本地包」；
 * 只有解压文件没有它，`avdmanager create avd -k system-images;...` 会找不到镜像。
 * 做法：把官方仓库 XML 里对应的 `<remotePackage>` 改成 `<localPackage>`，
 * 并把引用的许可文本一并带上（只做格式转换，不编造字段）。
 *
 * @param {string} xmlText sys-img2-1.xml 文本
 * @param {string} pkg
 */
export function buildSystemImagePackageXml(xmlText, pkg) {
  const text = String(xmlText ?? '');
  let inner = null;
  for (const match of text.matchAll(/<remotePackage\b([^>]*)>([\s\S]*?)<\/remotePackage>/g)) {
    const pathAttr = /path\s*=\s*["']([^"']*)["']/.exec(match[1])?.[1] ?? '';
    if (pathAttr === pkg) {
      inner = match[2];
      break;
    }
  }
  if (!inner) {
    throw new TestBayError('E_SDK_REPOSITORY_PARSE', `系统镜像仓库里找不到包: ${pkg}`);
  }

  const refs = [...new Set(
    [...inner.matchAll(/<uses-license\b[^>]*\bref\s*=\s*["']([^"']+)["']/g)].map((match) => match[1]),
  )];
  const licenses = [];
  for (const ref of refs) {
    const escaped = ref.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const match = new RegExp(`<license\\b[^>]*\\bid\\s*=\\s*["']${escaped}["'][^>]*>[\\s\\S]*?</license>`).exec(text);
    if (match) licenses.push(match[0]);
  }

  // 复用原 XML 根节点上的命名空间声明（xsi:type 的 sys-img 前缀靠它解析）
  const root = /<([A-Za-z][A-Za-z0-9_:-]*)(\s[^>]*)>/.exec(text.slice(text.indexOf('<sys-img:') >= 0 ? text.indexOf('<sys-img:') : 0))
    ?? /<([A-Za-z][A-Za-z0-9_:-]*)(\s[^>]*)>/.exec(text);
  const attrs = root?.[2] ?? ' xmlns:sys-img="http://schemas.android.com/sdk/android/repo/sys-img2/01"';

  const safePkg = String(pkg).replace(/&/g, '&amp;').replace(/"/g, '&quot;');
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    + `<ns2:repository xmlns:ns2="http://schemas.android.com/repository/android/common/02"${attrs}>`
    + licenses.join('')
    + `<localPackage path="${safePkg}" obsolete="false">${inner}</localPackage>`
    + '</ns2:repository>';
}

/**
 * 从镜像站装一个包：校验、解压、落位。
 *
 * @param {any} config
 * @param {string} pkg
 * @param {{onEvent?: Function, signal?: AbortSignal}} ctx
 * @param {any} d 依赖注入（与 sdk-install 的 deps 同构）
 * @returns {Promise<{ok: boolean, error: string, tail: string[], cancelled: boolean, source?: string}>}
 */
export async function installPackageFromMirror(config, pkg, ctx = {}, d = {}) {
  const family = String(pkg ?? '').split(';')[0];
  if (!MIRROR_FAMILIES.has(family)) {
    return { ok: false, error: '该包不走镜像直下', tail: [], cancelled: false, skipped: true };
  }
  if (family === 'build-tools' && !String(pkg).includes(';')) {
    // 裸 build-tools 不知道要哪个版本（安装状态机会先补全版本号再调 runner）
    return { ok: false, error: 'build-tools 缺少版本号', tail: [], cancelled: false, skipped: true };
  }

  const sdkRoot = config.sdkRoot;
  const tmpRoot = path.join(sdkRoot, '.tmp');
  const zipPath = path.join(tmpRoot, `mirror-${safeName(pkg)}.zip`);
  let extractRoot = null;

  try {
    let archive;
    let packageXml = null;
    if (family === 'system-images') {
      const spec = parseSystemImagePackage(pkg);
      if (!spec) throw new TestBayError('E_SDK_REPOSITORY_PARSE', `系统镜像包名不合法: ${pkg}`);
      const xml = await d.fetchSystemImageXml(spec.tag);
      archive = d.parseSystemImageArchive(xml, pkg, spec.tag);
      packageXml = buildSystemImagePackageXml(xml, pkg);
    } else {
      const xml = await d.fetchMainRepositoryXml();
      archive = d.parseRepositoryArchive(xml, pkg);
    }

    if (ctx.signal?.aborted) {
      return { ok: false, error: '已取消', tail: [], cancelled: true };
    }

    const mirror = d.mirrorUrl(archive.url);
    if (!mirror) {
      return { ok: false, error: `官方地址没有对应镜像: ${archive.url}`, tail: [], cancelled: false };
    }

    fs.mkdirSync(tmpRoot, { recursive: true });

    const expectedSize = Number(archive.size) || 0;
    let zipReady = false;
    if (expectedSize > 0 && fileSizeOf(zipPath) === expectedSize) {
      emitEvent(ctx, {
        type: 'output',
        package: pkg,
        line: `复用已下载的压缩包 ${path.basename(zipPath)}（${Math.round(expectedSize / 1048576)} MB），跳过重复下载`,
      });
      zipReady = true;
    } else if (fs.existsSync(zipPath)) {
      // 整包存在但大小对不上：是上次下坏的文件（.part 才有续传意义）
      rmrf(zipPath);
    }

    if (!zipReady) {
      const sizeText = expectedSize > 0 ? `（${Math.round(expectedSize / 1048576)} MB）` : '';
      emitEvent(ctx, {
        type: 'output',
        package: pkg,
        line: `从国内镜像下载 ${path.basename(archive.url)}${sizeText}`,
      });
      await d.downloadFile(mirror, zipPath, {
        signal: ctx.signal,
        onProgress: (info) => emitEvent(ctx, {
          type: 'download',
          package: pkg,
          percent: info.percent,
          bytes: info.bytes,
          total: info.total || expectedSize,
        }),
      });
    }

    // 官方校验值兜底：镜像内容不对（损坏/被篡改）直接判失败，回退官方源
    await d.verifyChecksum(zipPath, archive.kind, archive.checksum, pkg);

    extractRoot = fs.mkdtempSync(path.join(tmpRoot, 'mirror-extract-'));
    emitEvent(ctx, { type: 'output', package: pkg, line: '校验通过，正在解压…' });
    d.extractZip(fs.readFileSync(zipPath), extractRoot);

    if (ctx.signal?.aborted) {
      return { ok: false, error: '已取消', tail: [], cancelled: true };
    }

    /** @type {string | null} */
    let target = null;
    if (family === 'system-images') {
      const spec = parseSystemImagePackage(pkg);
      const content = findContentDir(extractRoot, (dir) => looksLikeSystemImageDir(dir));
      if (!content) throw new TestBayError('E_SDK_ARCHIVE_INVALID', `压缩包里没有系统镜像内容: ${pkg}`);
      target = path.join(sdkRoot, 'system-images', spec.api, spec.tag, spec.abi);
      placeDir(content, target);
      if (packageXml) fs.writeFileSync(path.join(target, 'package.xml'), packageXml, 'utf8');
    } else if (family === 'platform-tools') {
      const content = findContentDir(extractRoot, (dir) => dirHasAnyFile(dir, ['adb.exe', 'adb']));
      if (!content) throw new TestBayError('E_SDK_ARCHIVE_INVALID', '压缩包里没有 adb');
      target = path.join(sdkRoot, 'platform-tools');
      placeDir(content, target);
    } else if (family === 'emulator') {
      const content = findContentDir(extractRoot, (dir) => dirHasAnyFile(dir, ['emulator.exe', 'emulator']));
      if (!content) throw new TestBayError('E_SDK_ARCHIVE_INVALID', '压缩包里没有 emulator');
      target = path.join(sdkRoot, 'emulator');
      placeDir(content, target);
    } else if (family === 'build-tools') {
      const version = String(pkg).split(';')[1];
      const content = findContentDir(extractRoot, (dir) => dirHasAnyFile(dir, ['aapt2.exe', 'aapt.exe', 'aapt', 'apksigner.bat', 'apksigner']));
      if (!content) throw new TestBayError('E_SDK_ARCHIVE_INVALID', '压缩包里没有 build-tools 工具');
      target = path.join(sdkRoot, 'build-tools', version);
      placeDir(content, target);
    }

    if (!packageExistsOnDisk(sdkRoot, pkg)) {
      throw new TestBayError('E_SDK_ARCHIVE_INVALID', `解压后目标不完整: ${target ?? pkg}`);
    }
    rmrf(zipPath);
    emitEvent(ctx, { type: 'output', package: pkg, line: '国内镜像安装完成' });
    return { ok: true, error: '', tail: [], cancelled: false, source: 'mirror' };
  } catch (error) {
    const aborted = Boolean(ctx.signal?.aborted) || error?.code === 'E_SDK_CANCELLED';
    if (aborted) return { ok: false, error: '已取消', tail: [], cancelled: true };
    return {
      ok: false,
      error: String(error?.message ?? error),
      tail: [],
      cancelled: false,
    };
  } finally {
    if (extractRoot) rmrf(extractRoot);
  }
}

export { systemImageRepositoryUrl };
