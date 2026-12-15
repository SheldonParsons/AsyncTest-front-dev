/**
 * 引导问诊（`cwz_guide`）：把「现在缺什么」翻译成「该问用户什么」。
 *
 * 背景：MCP 服务端不能直接和用户对话，只能把**结构化的问题 + 选项**交回给 Agent，
 * 由 Agent 去问用户。没有这个工具时，Agent 只会闷头调 `cwz_sdk_install`，
 * 不会告诉用户「你 SDK 在临时目录」「还能装 Android 13」「内存只够单开」。
 *
 * 设计三条约束：
 *   1. **只读**：不安装、不改配置、不联网（镜像候选只读 24 小时缓存，没有就用内置推荐）。
 *   2. **不替用户决策**：questions 里所有选项都是「给用户选的」，recommended 只是建议。
 *   3. **低噪音**：内存/磁盘/虚拟化这类系统项只做 `suggestions`，不进 `gaps` 强阻断，
 *      沿用「减压」原则（见 onboarding.js 的 SYSTEM_KEYS 注释）。
 */

import os from 'node:os';
import path from 'node:path';

import { envCheck } from './env.js';
import { planFor } from './onboarding.js';
import { buildAvailable, isCacheStale, readImageCache } from './sdk-images.js';

/** 单台模拟器内存占用参考（GB）：与 device.js 的 MEMORY_WARN_GIB / 实测区间保持一致 */
export const PER_INSTANCE_GIB = 2.5;
/** 多开默认假设：想同时开 2 台 */
export const DEFAULT_WANT_INSTANCES = 2;

/**
 * 镜像清单没缓存时的内置推荐（Android 13 为首选，其次 14、12）。
 * 特意不联网：`sdkmanager --list` 要 30~60 秒，引导问诊不能被它卡住。
 */
export const FALLBACK_IMAGE_CHOICES = [
  {
    package: 'system-images;android-33;google_apis_playstore;x86_64',
    api: 33,
    label: 'Android 13（Google Play 版，推荐）',
  },
  {
    package: 'system-images;android-34;google_apis_playstore;x86_64',
    api: 34,
    label: 'Android 14（Google Play 版）',
  },
  {
    package: 'system-images;android-31;google_apis_playstore;x86_64',
    api: 31,
    label: 'Android 12（Google Play 版）',
  },
];

/**
 * 路径是不是「临时目录」语义：`temp`、`temp2`、`sdk-temp`、`/tmp/xxx`。
 * 只认整段名或分隔符后的段，避免把 `temporary` 这类正常库名误伤。
 */
export function isTempSdkRoot(sdkRoot) {
  const base = path.basename(String(sdkRoot ?? '').replace(/[\\/]+$/, ''));
  if (!base) return false;
  return /^(?:temp|tmp)\d*$/i.test(base) || /[-_. ](?:temp|tmp)\d*$/i.test(base);
}

/**
 * 多开内存评估（纯函数，便于单测）。
 *
 * - `can_open_now`：按当前**可用**内存还能再开几台（单台按 {@link PER_INSTANCE_GIB} 算）
 * - `short_by_gib`：想开 `want` 台还差多少 GB（比如「还差 2G，不好多开」）
 * - `level`：ok（够开 want 台）/ warn（能开但不够 want 台）/ critical（连一台都吃力）
 *
 * @param {{totalBytes?: number, freeBytes?: number, running?: number, want?: number}} [input]
 */
export function assessMemory(input = {}) {
  const totalBytes = Number(input.totalBytes) || 0;
  const freeBytes = Number(input.freeBytes) || 0;
  const running = Math.max(0, Math.trunc(Number(input.running) || 0));
  const want = Math.max(1, Math.trunc(Number(input.want) || DEFAULT_WANT_INSTANCES));

  const totalGib = Math.round((totalBytes / 1024 ** 3) * 10) / 10;
  const freeGib = Math.round((freeBytes / 1024 ** 3) * 10) / 10;
  const canOpenNow = Math.max(0, Math.floor(freeBytes / (PER_INSTANCE_GIB * 1024 ** 3)));
  const neededGib = want * PER_INSTANCE_GIB;
  const shortByGib = Math.max(0, Math.round((neededGib - freeGib) * 10) / 10);

  let level = 'ok';
  let message = `可用内存 ${freeGib} GB（共 ${totalGib} GB），单台模拟器约吃 ${PER_INSTANCE_GIB} GB，够开 ${want} 台`;
  if (freeGib < 1.5) {
    level = 'critical';
    message = `可用内存只剩 ${freeGib} GB（共 ${totalGib} GB），单台模拟器约吃 ${PER_INSTANCE_GIB} GB，内存严重不足，先关掉其他程序再开`;
  } else if (shortByGib > 0) {
    level = 'warn';
    message = `可用内存 ${freeGib} GB（共 ${totalGib} GB），单台模拟器约吃 ${PER_INSTANCE_GIB} GB：`
      + `最多还能开 ${canOpenNow} 台，想开 ${want} 台还差约 ${shortByGib} GB，多开容易卡`;
  }

  return {
    total_gib: totalGib,
    free_gib: freeGib,
    per_instance_gib: PER_INSTANCE_GIB,
    running,
    can_open_now: canOpenNow,
    want,
    short_by_gib: shortByGib,
    level,
    message,
  };
}

/** `android-31/google_apis/x86_64` → `system-images;android-31;google_apis;x86_64` */
function imagePathToPackage(image) {
  const parts = String(image ?? '').split('/');
  if (parts.length < 3) return String(image ?? '');
  return `system-images;${parts[0]};${parts[1]};${parts[2]}`;
}

/**
 * 可选的其他 Android 版本候选（纯函数）。
 *
 * 优先用镜像清单缓存里的推荐项（`recommended && 未安装 && 非测试专用`）；
 * 没有缓存时退回内置推荐，并按「已装 API 不重复推荐」过滤。
 * 排序固定：Android 13（api 33）排第一，其余按 API 从高到低。
 *
 * @param {string[]} installedImages `installedSystemImages()` 的相对路径
 * @param {Array<any>|null} [cachedRows] 镜像清单缓存的 rows
 */
export function versionCandidates(installedImages = [], cachedRows = null) {
  const installed = new Set((installedImages || []).map(imagePathToPackage));
  const installedApis = new Set(
    [...installed]
      .map((pkg) => Number((/^system-images;android-(\d+)/.exec(pkg) ?? [])[1]))
      .filter(Number.isFinite),
  );

  /** @type {Array<{package: string, api: number, label: string}>} */
  let candidates = [];
  if (Array.isArray(cachedRows) && cachedRows.length) {
    candidates = buildAvailable(cachedRows, installed)
      .filter((row) => row.recommended && !row.installed && !row.test_only)
      .map((row) => ({
        package: row.package,
        api: Number(row.api),
        label: `${row.android_label}（${row.tag_label}）`,
      }));
  }
  if (!candidates.length) {
    candidates = FALLBACK_IMAGE_CHOICES
      .filter((item) => !installed.has(item.package) && !installedApis.has(item.api))
      .map((item) => ({ ...item }));
  }

  candidates.sort((left, right) => {
    if (left.api === 33 && right.api !== 33) return -1;
    if (right.api === 33 && left.api !== 33) return 1;
    return Number(right.api) - Number(left.api);
  });
  return candidates.slice(0, 3);
}

function uniqueLabels(list) {
  return [...new Set((list || []).map((item) => item?.label).filter(Boolean))];
}

/**
 * 纯函数主装配：输入体检报告与安装计划，输出引导结构。
 * 不读磁盘、不读 os、不碰状态目录 —— 这些 IO 都在 `guide()` 里做。
 *
 * @param {{
 *   report?: any, plan?: any, sdkRoot?: string, memory?: any, goal?: string,
 *   candidates?: Array<any>, cachedRows?: Array<any>|null,
 * }} [input]
 */
export function buildGuide(input = {}) {
  const report = input.report ?? {};
  const plan = input.plan ?? null;
  const sdkRoot = String(input.sdkRoot ?? report?.sdk_root ?? '');
  const memory = input.memory ?? null;
  const goal = String(input.goal ?? '').trim();
  const candidates = Array.isArray(input.candidates) ? input.candidates : [];
  const cachedRows = input.cachedRows ?? null;

  const installedImages = Array.isArray(report?.system_images) ? report.system_images : [];
  const avds = Array.isArray(report?.avds) ? report.avds : [];
  const devices = Array.isArray(report?.devices) ? report.devices : [];
  const items = Array.isArray(report?.items) ? report.items : [];

  // 「就绪」只看 SDK/系统组件，不含 avd：envCheck 的 ok 会因为「还没建实例」而变 false，
  // 那不该说成「缺组件」，否则会出现「缺 。」这种空清单问题。
  const requiredMissing = items.filter((item) => item?.level === 'required' && !item?.ok);
  const sdkRequiredMissing = requiredMissing.filter((item) => item?.key !== 'avd');
  const ready = items.length
    ? sdkRequiredMissing.length === 0
    : Boolean(report?.ok);
  const needsAvd = ready && avds.length === 0;

  const autoGaps = (Array.isArray(plan?.auto_installable) ? plan.auto_installable : [])
    .map((item) => ({ key: item?.key ?? '', label: item?.label ?? item?.key ?? '', action: item?.action ?? '' }));
  const manualGaps = (Array.isArray(plan?.manual) ? plan.manual : [])
    .map((item) => ({
      key: item?.key ?? '',
      label: item?.label ?? item?.key ?? '',
      kind: item?.kind ?? 'manual',
      action: item?.action ?? '',
    }));
  const sdkPackages = (Array.isArray(plan?.packages) ? plan.packages : [])
    .map((spec) => spec?.package)
    .filter(Boolean);

  // 「就绪阻断」的缺失项：不含设备侧伪包（输入法要等模拟器起来才装，不是就绪前提）
  const missingLabels = uniqueLabels([...autoGaps, ...manualGaps])
    .filter((label) => label !== 'ADBKeyboard 中文输入');

  const questions = [];
  if (!goal) {
    questions.push({
      id: 'goal',
      text: '你想先做什么？',
      options: [
        {
          label: ready ? '启动 / 新建模拟器' : '补齐环境并启动模拟器（推荐）',
          then: ready ? 'cwz_device_start（没有实例先 cwz_avd_create）' : 'cwz_sdk_install → cwz_avd_create → cwz_device_start',
        },
        { label: '装 / 测一个 APK', then: 'cwz_apk_inspect → cwz_apk_install → cwz_app_launch' },
        { label: '多开几台模拟器', then: '按内存评估结果决定开几台 → cwz_avd_create → cwz_device_start' },
        { label: '换 SDK 目录，或装别的 Android 版本', then: 'cwz_sdk_dir / cwz_system_images' },
      ],
    });
  }

  if (!ready || autoGaps.length) {
    const missing = missingLabels.length
      ? missingLabels
      : sdkRequiredMissing.map((item) => item?.label).filter(Boolean);
    const missingText = missing.length ? `缺 ${missing.join('、')}。` : '';
    questions.push({
      id: 'install_missing',
      optional: false,
      text: `当前 SDK 目录（${sdkRoot}）还没就绪：${missingText}`
        + '可自动安装，走国内镜像通常几分钟。要现在补齐吗？',
      options: [
        { label: '现在补齐（推荐）', then: sdkPackages.length ? `cwz_sdk_install（约 ${sdkPackages.length} 个包）` : 'cwz_sdk_install' },
        { label: '先不装，只看看' },
      ],
      packages: sdkPackages,
      ...(plan?.blocked ? { blocked: plan.blocked } : {}),
    });
  }

  if (needsAvd) {
    questions.push({
      id: 'avd_create',
      optional: true,
      text: `SDK 组件已齐全，但还没有模拟器实例（已装镜像：${installedImages.join('、') || '暂无'}）。要现在建一台吗？`
        + '默认名 mvp_test；也可以换名字/版本。',
      options: [
        { label: '建一台默认实例 mvp_test（推荐）', then: 'cwz_avd_create' },
        { label: '我要指定名字 / 版本', then: '先问用户想叫什么、用哪个镜像，再调 cwz_avd_create { name, system_image }' },
        { label: '先不建' },
      ],
    });
  }

  if (isTempSdkRoot(sdkRoot)) {
    questions.push({
      id: 'sdk_dir',
      optional: true,
      text: `当前 SDK 目录是 ${sdkRoot}（看起来是临时目录），长期使用建议换到固定位置。要换吗？`,
      options: [
        { label: '先保持当前目录' },
        { label: '换目录（需要你告诉我新的绝对路径）', then: 'cwz_sdk_dir' },
      ],
      follow_up: '选「换目录」时先向用户询问新的 SDK 目录绝对路径，再调用 cwz_sdk_dir { path }',
    });
  }

  if (candidates.length) {
    const installedText = installedImages.length ? installedImages.join('、') : '暂无';
    questions.push({
      id: 'other_android_versions',
      optional: true,
      text: `已装镜像：${installedText}。模拟器还能装其他 Android 版本：`
        + `${candidates.map((item) => item.label).join('、')}（约 1~2 GB，走国内镜像几分钟）。要额外装一个吗？`,
      options: [
        { label: '先不装别的' },
        ...candidates.map((item) => ({
          label: `装 ${item.label}`,
          then: `cwz_sdk_install packages=["${item.package}"]`,
        })),
      ],
      candidates,
    });
  }

  if (memory && memory.level !== 'ok') {
    questions.push({
      id: 'multi_open_memory',
      optional: true,
      text: `${memory.message}。多开要怎么安排？`,
      options: [
        { label: '先开 1 台' },
        { label: `还是要开 ${memory.want} 台（可能卡顿）` },
        { label: '先关掉其他程序释放内存，再决定开几台' },
      ],
    });
  }

  const suggestions = [];
  const questionIds = new Set(questions.map((item) => item.id));
  // 已经在 questions 里当问题问过的项不再重复塞进 suggestions（省 token、防啰嗦）
  if (!questionIds.has('other_android_versions') && installedImages.length) {
    suggestions.push({
      id: 'other_android_versions',
      level: 'info',
      text: '已覆盖内置推荐的其他 Android 版本；要完整仓库清单可调用 cwz_system_images（首次约 30~60 秒）',
    });
  }
  if (memory && !questionIds.has('multi_open_memory')) {
    suggestions.push({ id: 'memory', level: 'info', text: memory.message });
  }
  if (manualGaps.some((item) => item.key === 'adb_keyboard')) {
    suggestions.push({
      id: 'adb_keyboard',
      level: 'info',
      text: '中文输入法（ADBKeyboard）要等模拟器启动后再装：cwz_ime_install',
    });
  }

  const imageText = installedImages.length ? `已装镜像：${installedImages.join('、')}` : '未装系统镜像';
  const avdText = avds.length ? `已有实例：${avds.join('、')}` : '还没有模拟器实例（可调 cwz_avd_create 新建）';
  const summary = ready
    ? `SDK 组件已齐全（${sdkRoot}）；${imageText}；${avdText}`
    : `当前 SDK（${sdkRoot}）还没就绪：缺 ${missingLabels.join('、') || sdkRequiredMissing.map((item) => item?.label).filter(Boolean).join('、') || '若干组件'}，可自动补齐（走国内镜像）`;

  const runningEmulators = devices.filter((item) => String(item?.serial ?? '').startsWith('emulator-')).length;
  const nextTools = [];
  if (!ready) nextTools.push('cwz_sdk_install', 'cwz_sdk_queue');
  if (!avds.length) nextTools.push('cwz_avd_create');
  nextTools.push('cwz_device_start');

  return {
    sdk_root: sdkRoot,
    ready,
    goal: goal || null,
    summary,
    status: {
      sdk_root: sdkRoot,
      ready,
      installed_images: installedImages,
      avds,
      running_emulators: runningEmulators,
      online_devices: devices.map((item) => item?.serial).filter(Boolean),
      disk_free_gib: typeof report?.disk?.free_gib === 'number' ? report.disk.free_gib : null,
      memory: memory ?? null,
    },
    gaps: {
      auto_installable: autoGaps,
      manual: manualGaps,
      blocked: plan?.blocked ?? null,
      packages: sdkPackages,
    },
    questions,
    suggestions,
    next_tools: nextTools,
    note: 'MCP 不能直接与用户对话：请把 questions 逐条向用户提问（把 options 直接给用户选），得到答复后再调用对应工具；'
      + '不要替用户默认决定装不装、装哪个 Android 版本、开几台。',
  };
}

/**
 * `cwz_guide` 主入口。
 *
 * @param {import('../core/config.js').Config} config
 * @param {{goal?: string, report?: any, want?: number}} [options]
 */
export async function guide(config, options = {}) {
  const report = options?.report && typeof options.report === 'object'
    ? options.report
    : await envCheck(config);
  const plan = planFor(report, config);
  const sdkRoot = String(config?.sdkRoot ?? report?.sdk_root ?? '');

  const devices = Array.isArray(report?.devices) ? report.devices : [];
  const running = devices.filter((item) => String(item?.serial ?? '').startsWith('emulator-')).length;
  const wantRaw = Number(options?.want);
  const want = Number.isFinite(wantRaw) && wantRaw > 0 ? wantRaw : DEFAULT_WANT_INSTANCES;
  const memory = assessMemory({
    totalBytes: safeTotalMem(),
    freeBytes: safeFreeMem(),
    running,
    want,
  });

  const cache = readImageCacheSafe();
  const cachedRows = cache && !cache.stale ? cache.rows : null;
  const candidates = versionCandidates(report?.system_images ?? [], cachedRows);

  return buildGuide({
    report,
    plan,
    sdkRoot,
    memory,
    goal: String(options?.goal ?? '').trim(),
    candidates,
    cachedRows,
  });
}

function safeTotalMem() {
  try {
    return os.totalmem();
  } catch {
    return 0;
  }
}

function safeFreeMem() {
  try {
    return os.freemem();
  } catch {
    return 0;
  }
}

/** 读镜像清单缓存；任何异常都当没有缓存，引导问诊绝不因为缓存坏掉而失败 */
function readImageCacheSafe() {
  try {
    const cache = readImageCache();
    if (!cache) return null;
    return { rows: cache.rows, stale: isCacheStale(cache) };
  } catch {
    return null;
  }
}
