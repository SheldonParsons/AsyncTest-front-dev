/**
 * SDK 安装执行器（状态机部分）。
 *
 * 对齐 Python `core/sdk_install.py::install_packages` 的**调度逻辑**：
 * 队列落盘 → 许可门禁 → 逐包跑 → 进度单调递增 → 失败即停 → 取消可续。
 *
 * 真正的动作（下载 cmdline-tools 包 / SHA 校验 / 解压 / 调 sdkmanager / 装 ADBKeyboard）
 * 由 `runner` 承担，默认实现留待 C2b 补齐（现在抛 `E_SDK_STAGE_PENDING`）。
 * 这样拆的好处：状态机、事件流、取消语义、续跑记录全都能用假 runner 单测覆盖，
 * 不需要联网、不需要 SDK、不需要设备。
 *
 * 事件类型（与 Python 一致，UI 直接消费）：
 *   blocked / package_start / package_progress / package_done /
 *   package_failed / package_cancelled / download / output / overall
 */

import { TestBayError } from '../core/errors.js';
import {
  ADBKEYBOARD_PACKAGE,
  RUNNABLE_STATUSES,
  basePackage,
  buildQueue,
  loadQueue,
  overall,
  saveQueue,
} from '../core/sdk-queue.js';
import { localBuildToolsVersion, listedBuildToolsVersion } from './sdk-plan.js';

const OUTPUT_TAIL_LINES = 40;
/** 进度落盘节流：sdkmanager 一秒能吐几十行，全写盘会把磁盘打满 */
const SAVE_THROTTLE_MS = 1000;

/** 这两个包不依赖 sdkmanager 的许可（cmdline-tools 自举 / 输入法走 adb install） */
function needsLicenses(pkg) {
  return pkg !== ADBKEYBOARD_PACKAGE && pkg !== 'cmdline-tools';
}

/**
 * 默认 runner：能力尚未接完的部分显式报「待接入」，绝不假装成功。
 * @param {import('../core/config.js').Config} config
 */
export function createInstallRunner(config) {
  return {
    /** 自动接受 Android SDK 许可（`sdkmanager --licenses` 喂 y） */
    async acceptLicenses() {
      throw new TestBayError(
        'E_SDK_STAGE_PENDING',
        '自动接受 SDK 许可尚未接入（C2b）',
        '当前批次只提供安装计划与队列状态机，下载与安装动作在 C2b 补齐',
      );
    },
    /** build-tools 目标版本：优先问仓库，问不到回退本地已装版本 */
    async resolveBuildTools() {
      return (await listedBuildToolsVersion(config)) || localBuildToolsVersion(config.sdkRoot);
    },
    /**
     * 安装单个包。
     * @returns {Promise<{ok: boolean, error?: string, tail?: string[], cancelled?: boolean}>}
     */
    async installOne(pkg) {
      throw new TestBayError(
        'E_SDK_STAGE_PENDING',
        `安装 ${pkg} 的下载与解压尚未接入（C2b）`,
        '当前批次只提供安装计划与队列状态机，下载与安装动作在 C2b 补齐',
      );
    },
  };
}

/** 事件回调必须吞异常：UI 崩了不该把安装线程一起带走 */
function safeEmit(onEvent) {
  return (event) => {
    if (typeof onEvent !== 'function') return;
    try {
      onEvent(event);
    } catch {
      /* 事件消费方自己的问题，不打断安装 */
    }
  };
}

/**
 * 取消收尾：当前项标 cancelled、队列置 cancelled、落盘后广播。
 * 对齐 Python `_cancel_item`。
 */
function cancelItem(queue, item, emit) {
  item.status = 'cancelled';
  item.error = null;
  queue.status = 'cancelled';
  queue.current = null;
  saveQueue(queue);
  emit({ type: 'package_cancelled', package: item.package, error: '已取消' });
  emit(overall(queue));
  return queue;
}

/** 阻塞收尾：把导致无法继续安装的原因写进队列并广播 */
function blockQueue(queue, blocked, emit) {
  queue.blocked = blocked;
  queue.status = 'blocked';
  queue.current = null;
  saveQueue(queue);
  emit({ type: 'blocked', blocked });
  emit(overall(queue));
  return queue;
}

/**
 * 按计划跑一遍安装队列。
 *
 * @param {{packages?: Array<any>, blocked?: any}} plan `cwz_sdk_plan` 的输出
 * @param {{
 *   config: import('../core/config.js').Config,
 *   runner?: any,
 *   state?: any,
 *   licenseConfirmed?: boolean|null,
 *   onEvent?: (event: any) => void,
 *   signal?: AbortSignal,
 * }} options
 */
export async function installPackages(plan, options) {
  const { config, signal } = options;
  const emit = safeEmit(options.onEvent);
  const runner = options.runner ?? createInstallRunner(config);

  const previous = options.state ?? loadQueue();
  const queue = buildQueue(plan, previous, options.licenseConfirmed, config.sdkRoot);
  saveQueue(queue);

  if (queue.blocked) {
    emit({ type: 'blocked', blocked: queue.blocked });
    emit(overall(queue));
    return queue;
  }
  if (!queue.license_confirmed) {
    return blockQueue(queue, {
      code: 'E_SDK_LICENSE_NOT_CONFIRMED',
      message: '尚未确认自动接受 Android SDK 许可',
      hint: '在掌测舱环境卡片里确认许可后重试',
    }, emit);
  }

  queue.status = 'running';
  saveQueue(queue);

  /** @type {any} */
  let current = null;
  let lastSave = 0;
  let licensesReady = false;

  /** 包装一层：进度只许涨不许跌（sdkmanager 下完包会从 0% 重报解压进度） */
  const forward = (event) => {
    let next = event;
    if (current && (event?.type === 'package_progress' || event?.type === 'download')) {
      const percent = Math.max(Number(event.percent) || 0, Number(current.progress) || 0);
      current.progress = percent;
      next = { ...event, percent };
      const now = Date.now();
      if (now - lastSave >= SAVE_THROTTLE_MS) {
        lastSave = now;
        saveQueue(queue);
      }
    }
    emit(next);
  };

  for (const item of queue.items) {
    if (!RUNNABLE_STATUSES.has(item.status)) continue;
    if (signal?.aborted) return cancelItem(queue, item, emit);

    if (needsLicenses(item.package) && !licensesReady) {
      try {
        await runner.acceptLicenses();
      } catch (error) {
        const blocked = error instanceof TestBayError
          ? error.toJSON()
          : { code: 'E_SDK_LICENSE_FAILED', message: String(error?.message ?? error) };
        return blockQueue(queue, blocked, emit);
      }
      licensesReady = true;
    }

    if (basePackage(item.package) === 'build-tools') {
      let version = null;
      try {
        version = await runner.resolveBuildTools();
      } catch {
        version = null;
      }
      if (!version) {
        return blockQueue(queue, {
          code: 'E_SDK_BUILD_TOOLS_UNKNOWN',
          message: '无法确定可安装的 Build-Tools 版本',
          hint: '确认 sdkmanager 能列出 build-tools 后重试，或在 Android Studio SDK Manager 中装任意稳定版',
        }, emit);
      }
      item.package = `build-tools;${version}`;
    }

    item.status = 'running';
    item.attempts = Number(item.attempts || 0) + 1;
    item.error = null;
    item.progress = 0;
    queue.current = item.package;
    current = item;
    lastSave = 0;
    saveQueue(queue);
    emit({ type: 'package_start', package: item.package });
    emit(overall(queue));

    let ok = false;
    let error = null;
    /** @type {string[]} */
    let tail = [];
    let cancelled = false;
    try {
      const result = await runner.installOne(item.package, { onEvent: forward, signal, config });
      if (result && typeof result === 'object') {
        ok = Boolean(result.ok);
        error = result.error ?? null;
        tail = Array.isArray(result.tail) ? result.tail.slice(-OUTPUT_TAIL_LINES) : [];
        cancelled = Boolean(result.cancelled);
      } else {
        ok = Boolean(result);
      }
    } catch (err) {
      if (err instanceof TestBayError) {
        ok = false;
        error = err.message;
        tail = err.hint ? [err.hint] : [];
        cancelled = err.code === 'E_SDK_CANCELLED';
      } else {
        ok = false;
        error = String(err?.message ?? err);
      }
    }
    cancelled = cancelled || Boolean(signal?.aborted);
    current = null;

    if (ok) {
      item.status = 'done';
      item.progress = 100;
      queue.current = null;
      saveQueue(queue);
      emit({ type: 'package_done', package: item.package });
      emit(overall(queue));
      continue;
    }
    if (cancelled) return cancelItem(queue, item, emit);

    item.status = 'failed';
    item.error = error || '安装失败';
    queue.current = null;
    queue.status = 'failed';
    saveQueue(queue);
    emit({ type: 'package_failed', package: item.package, error: item.error, tail });
    emit(overall(queue));
    return queue;
  }

  queue.status = 'done';
  queue.current = null;
  saveQueue(queue);
  return queue;
}
