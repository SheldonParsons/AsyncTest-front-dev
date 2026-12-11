/**
 * SDK 安装计划（`cwz_sdk_plan`）：只算「缺哪些包」，不下载、不安装。
 *
 * 对齐 Python `core/sdk_install.py::resolve_install_plan`：输入是 `cwz_env_check`
 * 的体检报告，输出是固定顺序的包列表，UI 拿来渲染「一键补齐」清单。
 *
 * 两个版本探测的区别（别混）：
 *   - `localBuildToolsVersion`：纯本地扫目录，安装计划用它（不联网、秒回）
 *   - `listedBuildToolsVersion`：跑 `sdkmanager --list` 问仓库，真正安装时用它
 *     （只有它能拿到比本机更新的版本，但慢且依赖 sdkmanager 可用）
 */

import fs from 'node:fs';
import path from 'node:path';

import { loadConfig } from '../core/config.js';
import { runTool } from '../core/adb.js';
import { ADBKEYBOARD_PACKAGE, DEFAULT_SYSTEM_IMAGE, packageRank } from '../core/sdk-queue.js';
import { envCheck } from './env.js';
import { androidVersionLabel, androidVersionName } from './sdk-images.js';
import { JRE_LABEL, JRE_PACKAGE } from './jre.js';

const VERSION_RE = /^\d+(?:\.\d+){0,3}$/;
const BUILD_TOOLS_RE = /\bbuild-tools[;/](\d+(?:\.\d+){1,3})(?![\d.\-])/;

/**
 * build-tools 版本上限。
 *
 * 仓库里能列到 37.x，但 build-tools 36 起对 JDK 的要求往上走，而掌测舱内置/检测
 * 到的多是 JDK 17；aapt2 只需要能 `dump badging`，老版本完全够用。超过这条线就
 * 往回收，避免为了「更新」把整条安装卡在 Java 版本上。
 */
export const BUILD_TOOLS_MAX = '35.0.0';
/**
 * 兜底版本：`sdkmanager --list` 拿不到时直接用官方稳定版。
 *
 * 这一步不能省。曾经就是「列不出仓库版本 → 抛 E_SDK_BUILD_TOOLS_UNKNOWN」把
 * 整个安装卡死：明明 cmdline-tools 刚装好、后续包一个都还没装，用户只看到一句
 * 「无法确定可安装的 Build-Tools 版本」，无路可走。
 */
export const FALLBACK_BUILD_TOOLS = '34.0.0';

/** 版本号按段比较（`34.0.0` < `34.0.10`） */
function compareVersion(left, right) {
  const a = String(left).split('.').map((part) => Number(part) || 0);
  const b = String(right).split('.').map((part) => Number(part) || 0);
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
    const diff = (a[i] ?? 0) - (b[i] ?? 0);
    if (diff) return diff;
  }
  return 0;
}

/**
 * 从仓库给出的 build-tools 版本里挑一个。
 *
 * 优先选不超过 {@link BUILD_TOOLS_MAX} 的最高版；整列表都在上限之上时退而取最高
 * （装得上总比卡住强）。空列表返回 null，由调用方继续往下退。
 *
 * @param {string[]} versions
 */
export function pickBuildToolsVersion(versions) {
  const best = maxVersion(versions);
  if (!best) return null;
  return maxVersion((versions || []).filter((version) => compareVersion(version, BUILD_TOOLS_MAX) <= 0)) ?? best;
}

/**
 * 体检报告里某项是否通过；报告缺这一项时按「通过」处理
 * （对齐 Python `_ok`，避免报告裁剪后把不存在的项当缺失反复提示）。
 * @param {any} report
 * @param {string} key
 */
export function reportOk(report, key) {
  for (const item of report?.items || []) {
    if (item?.key === key) return Boolean(item.ok);
  }
  return true;
}

/** 纯数字点分版本取最大；非版本名一律跳过 */
export function maxVersion(versions) {
  const valid = (versions || []).filter((name) => VERSION_RE.test(String(name)));
  if (!valid.length) return null;
  valid.sort((left, right) => String(left).localeCompare(String(right), undefined, { numeric: true }));
  return String(valid[valid.length - 1]);
}

/** 本地已装 build-tools 的最高版本（只看目录名，不跑命令） */
export function localBuildToolsVersion(sdkRoot) {
  const folder = path.join(String(sdkRoot ?? ''), 'build-tools');
  let entries = [];
  try {
    entries = fs.readdirSync(folder, { withFileTypes: true }).filter((entry) => entry.isDirectory());
  } catch {
    return null;
  }
  return maxVersion(entries.map((entry) => entry.name));
}

/**
 * `sdkmanager --list` 里的最高 build-tools 版本。
 * sdkmanager 不可用/超时/输出没匹配上时一律返回 null，由调用方回退本地版本。
 *
 * `sdkmanagerPath` 允许传入「刚探测到的」sdkmanager：全新 SDK 上
 * `config.sdkmanager` 在 loadConfig 时就定死了为 null，而 cmdline-tools 正是
 * 本次才装进去的，不现场传进来就永远问不到仓库版本。
 */
export async function listedBuildToolsVersion(config, sdkmanagerPath = null) {
  const sdkmanager = sdkmanagerPath || config?.sdkmanager;
  if (!sdkmanager) return null;
  let exists = false;
  try {
    exists = fs.statSync(sdkmanager).isFile();
  } catch {
    exists = false;
  }
  if (!exists) return null;
  try {
    const result = await runTool(sdkmanager, [`--sdk_root=${config.sdkRoot}`, '--list'], {
      env: config.sdkmanagerEnv(),
      timeout: 90,
    });
    const text = `${result.stdout ?? ''}\n${result.stderr ?? ''}`;
    const matches = [];
    for (const match of text.matchAll(new RegExp(BUILD_TOOLS_RE.source, 'g'))) matches.push(match[1]);
    return pickBuildToolsVersion(matches);
  } catch {
    return null;
  }
}

/**
 * 把体检报告映射成固定顺序的安装包列表。
 *
 * @param {any} report `cwz_env_check` 的 data
 * @param {import('../core/config.js').Config} [config]
 */
export function resolveInstallPlan(report, config) {
  const cfg = config ?? loadConfig();

  /** @type {Array<{package: string, env_key: string, label: string, reason: string}>} */
  const packages = [];
  const push = (pkg, envKey, label, reason) => packages.push({ package: pkg, env_key: envKey, label, reason });

  // sdkmanager 是 Java 程序：没有 JRE 连 --list 都跑不了。
  // 以前这里整体阻塞（E_SDK_JAVA_MISSING + 空计划），干净机只能空转；
  // 现在掌测舱自己能把 Temurin 17 装上，所以 JRE 就是计划里的第一项。
  if (!reportOk(report, 'java')) {
    push(JRE_PACKAGE, 'java', JRE_LABEL, '未找到可用的 Java，sdkmanager 跑不起来');
  }

  if (!reportOk(report, 'sdkmanager')) push('cmdline-tools', 'sdkmanager', 'SDK 命令行工具', '未找到可用的 sdkmanager');
  if (!reportOk(report, 'adb')) push('platform-tools', 'adb', 'ADB 平台工具', '未找到 adb');
  if (!reportOk(report, 'emulator')) push('emulator', 'emulator', '模拟器引擎', '未找到 emulator');
  if (!reportOk(report, 'aapt')) {
    // 本地已有 build-tools 就锁到那个版本；否则先留裸名，安装时再问仓库要最高版
    const version = localBuildToolsVersion(cfg.sdkRoot);
    push(version ? `build-tools;${version}` : 'build-tools', 'aapt', 'APK 解析工具', '未找到 aapt');
  }
  if (!(report?.system_images?.length)) {
    push(DEFAULT_SYSTEM_IMAGE, 'system_image', 'Android 系统镜像', '未找到已安装系统镜像');
  }
  if (!reportOk(report, 'adb_keyboard')) {
    push(ADBKEYBOARD_PACKAGE, 'adb_keyboard', 'ADBKeyboard 中文输入', '未安装或 IME 未注册');
  }

  // build-tools 在同一计划里可能既有目录版本又有裸名，按包名去重（保留先出现的）
  const unique = new Map();
  for (const item of packages) if (!unique.has(item.package)) unique.set(item.package, item);
  const ordered = [...unique.values()].sort((left, right) => {
    const [ri, li] = packageRank(left.package);
    const [rj, lj] = packageRank(right.package);
    if (ri !== rj) return ri - rj;
    return li < lj ? -1 : li > lj ? 1 : 0;
  });

  return { ok: true, blocked: null, default_system_image: DEFAULT_SYSTEM_IMAGE, packages: ordered };
}

/**
 * 给包名生成一个能读的标签。
 *
 * `system-images;android-33;google_apis_playstore;x86_64` → `Android 33 系统镜像（Google Play 版）`
 * 其它包名原样返回 —— 认不出来的东西不该被瞎起名。
 *
 * @param {string} pkg
 */
export function packageLabel(pkg) {
  const name = String(pkg ?? '');
  if (name.startsWith('system-images;')) {
    const parts = name.split(';');
    const api = String(parts[1] ?? '').replace(/^android-/, '');
    const tag = parts[2] ?? '';
    const tagName = tag === 'google_apis_playstore' ? 'Google Play 版'
      : tag === 'google_apis' ? 'Google APIs 版'
        : tag === 'default' ? 'AOSP 纯净版'
          : tag;
    // API level 与版本名一起给：`android-33` 是 Android 13，只说 33 会被误读成版本号
    const version = androidVersionName(api);
    return version
      ? `${androidVersionLabel(api)} 系统镜像（API ${api} · ${tagName}）`
      : `系统镜像（API ${api} · ${tagName}）`;
  }
  return name;
}

/**
 * 把用户指定的包**追加**到安装计划上。
 *
 * 是追加不是替换：`cwz_sdk_install` 的既有语义是「按体检计划补齐」，
 * 用户额外点名一个镜像时，缺 sdkmanager / adb / emulator 仍然要先补上，
 * 否则那个镜像根本装不进去。
 *
 * 去重按完整包名（`system-images;android-33;...` 各版本互不影响），
 * 排完序后镜像仍然落在最后 —— 体积最大，先装小的符合预期。
 *
 * @param {{packages?: Array<any>, [key: string]: any}} plan `resolveInstallPlan` / `planFor` 的结果
 * @param {string[]} extra 额外包名
 */
export function appendPackages(plan, extra) {
  const list = Array.isArray(plan?.packages) ? plan.packages.slice() : [];
  const seen = new Set(list.map((item) => item?.package));
  for (const raw of Array.isArray(extra) ? extra : []) {
    const pkg = String(raw ?? '').trim();
    if (!pkg || seen.has(pkg)) continue;
    seen.add(pkg);
    list.push({
      package: pkg,
      env_key: 'extra',
      label: packageLabel(pkg),
      reason: '按用户指定安装',
    });
  }
  list.sort((left, right) => {
    const [ri, li] = packageRank(left.package);
    const [rj, lj] = packageRank(right.package);
    if (ri !== rj) return ri - rj;
    return li < lj ? -1 : li > lj ? 1 : 0;
  });
  return { ...plan, packages: list };
}

/**
 * `cwz_sdk_plan` 入口。
 *
 * 默认自己跑一次体检；也接受外部传入 `report`（UI 刚刷新过体检结果时直接复用，
 * 省掉一次 10 秒级的探测）。
 *
 * @param {import('../core/config.js').Config} config
 * @param {{report?: any}} [args]
 */
export async function sdkPlan(config, args = {}) {
  const report = args?.report && typeof args.report === 'object' ? args.report : await envCheck(config);
  const plan = resolveInstallPlan(report, config);
  return {
    ...plan,
    sdk_root: String(config.sdkRoot),
    report_ok: Boolean(report?.ok),
  };
}
