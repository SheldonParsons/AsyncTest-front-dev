/**
 * APK 解析与安装。
 *
 * 与 Python `ops.apk_inspect` / `ops.apk_install` 对齐：
 *   - 解析走 `aapt dump badging`，失败时回退同目录的 aapt2（新版 APK 用的是
 *     更紧的 zip 布局，旧 aapt 会读不到 manifest）
 *   - 安装前做 minSdk / ABI 预检，但**预检失败不拦安装**：主机 aapt 读不出来
 *     不代表设备装不上，降级成 warning 继续
 */

import fs from 'node:fs';
import path from 'node:path';

import { TestBayError } from '../core/errors.js';
import { adbRead, adbWrite, resolveSerial, runTool, tailText } from '../core/adb.js';

/**
 * 解析 `aapt dump badging` 输出。
 * @param {string} output
 */
export function parseBadging(output) {
  const text = String(output ?? '');
  const pkg = text.match(/package: name='([^']*)' versionCode='([^']*)' versionName='([^']*)'/);
  if (!pkg) {
    throw new TestBayError('E_APK_INVALID', 'aapt 未返回 package 信息');
  }
  const native = text.match(/native-code: (.*)/);
  const abis = native ? [...native[1].matchAll(/'([^']+)'/g)].map((m) => m[1]) : [];
  const label = text.match(/application-label(?:-[^:]+)?:'([^']*)'/);
  const launchable = text.match(/launchable-activity: name='([^']*)'/);
  const minSdk = text.match(/sdkVersion:'(\d+)'/);
  const targetSdk = text.match(/targetSdkVersion:'(\d+)'/);
  return {
    package: pkg[1],
    version_code: pkg[2],
    version_name: pkg[3],
    min_sdk: minSdk ? Number(minSdk[1]) : null,
    target_sdk: targetSdk ? Number(targetSdk[1]) : null,
    abis,
    label: label ? label[1] : null,
    launchable_activity: launchable ? launchable[1] : null,
  };
}

/** 校验 APK 路径并返回绝对路径 */
function resolveApk(apk) {
  if (!apk || typeof apk !== 'string') {
    throw new TestBayError('E_APK_INVALID', 'APK 路径为空');
  }
  const target = path.resolve(apk);
  let stat = null;
  try {
    stat = fs.statSync(target);
  } catch {
    stat = null;
  }
  if (!stat || !stat.isFile() || path.extname(target).toLowerCase() !== '.apk') {
    throw new TestBayError('E_APK_INVALID', `APK 不存在或格式错误: ${target}`);
  }
  return { apkPath: target, size: stat.size };
}

/**
 * `cwz_apk_inspect`：读包名 / 版本 / minSdk / ABI / 启动 Activity。
 * @param {any} config
 * @param {string} apk
 */
export async function apkInspect(config, apk) {
  const { apkPath, size } = resolveApk(apk);
  let result = await runTool(config.aapt, ['dump', 'badging', apkPath], { timeout: 60 });

  if (result.code !== 0) {
    const aapt2 = path.join(
      path.dirname(config.aapt),
      process.platform === 'win32' ? 'aapt2.exe' : 'aapt2',
    );
    let hasAapt2 = false;
    try {
      hasAapt2 = fs.statSync(aapt2).isFile();
    } catch {
      hasAapt2 = false;
    }
    if (hasAapt2) {
      const retry = await runTool(aapt2, ['dump', 'badging', apkPath], { timeout: 60 });
      if (retry.code === 0) result = retry;
    }
  }

  if (result.code !== 0) {
    throw new TestBayError('E_APK_INVALID', `APK 解析失败: ${tailText(result)}`);
  }
  return { ...parseBadging(result.stdout), apk: apkPath, size };
}

/**
 * `cwz_apk_install`：预检后安装。
 * @param {any} config
 * @param {{apk: string, replace?: boolean, serial?: string | null}} options
 */
export async function apkInstall(config, options = {}) {
  const { replace = false, serial = null } = options;
  const { apkPath } = resolveApk(options.apk);

  /** @type {any} */
  let info = {};
  /** @type {string | null} */
  let warning = null;
  try {
    info = await apkInspect(config, apkPath);
  } catch (error) {
    // 只有「解析不出来」可以降级；其它错误（找不到 aapt 等）照旧抛
    if (!(error instanceof TestBayError) || error.code !== 'E_APK_INVALID') throw error;
    info = {};
    warning = `APK 解析失败，已跳过预检直接安装: ${error.message}`;
  }

  const target = await resolveSerial(config, serial);
  const sdkProp = await adbRead(config, target, ['shell', 'getprop', 'ro.build.version.sdk'], { timeout: 20 });
  const deviceSdk = Number(String(sdkProp.stdout).trim() || 0);
  if (info.min_sdk && deviceSdk && deviceSdk < info.min_sdk) {
    throw new TestBayError('E_APK_INVALID', `APK minSdk ${info.min_sdk} 高于设备 API ${deviceSdk}`);
  }

  const abiProp = await adbRead(config, target, ['shell', 'getprop', 'ro.product.cpu.abilist'], { timeout: 20 });
  const deviceAbis = String(abiProp.stdout)
    .trim()
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  const abis = info.abis ?? [];
  if (abis.length && deviceAbis.length && !abis.some((abi) => deviceAbis.includes(abi))) {
    const abiWarning = `APK ABI ${abis} 与设备 ${deviceAbis} 不直接匹配`;
    warning = warning ? `${warning}；${abiWarning}` : abiWarning;
  }

  const args = ['install'];
  if (replace) args.push('-r');
  args.push(apkPath);
  const result = await adbWrite(config, target, args, { timeout: 300 });
  const output = `${result.stdout}${result.stderr}`;
  if (result.code !== 0 || !output.includes('Success')) {
    throw new TestBayError('E_APK_INSTALL_FAILED', `安装失败: ${tailText(result)}`);
  }
  return {
    serial: target,
    package: info.package ?? null,
    version_name: info.version_name ?? null,
    installed: true,
    replaced: Boolean(replace),
    warning,
  };
}
