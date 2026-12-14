/**
 * 首次启动引导的状态与计划（`cwz_onboarding_*`）。
 *
 * 对齐 Python `core/onboarding.py`：状态落在状态目录的 `onboarding.json`，
 * 与安装队列同处一地。纯逻辑，不碰界面，也不主动安装任何东西 ——
 * `planFor` 只把体检报告分成「能自动装」和「只能给指引」两类。
 *
 * 为什么状态要落盘而不是前端 localStorage：掌测舱窗口关闭是「隐藏」语义，
 * 渲染进程可能常驻；但用户换机器、清 %LOCALAPPDATA% 之后应当回到首次引导。
 * 放在状态目录能跟 SDK 配置、安装队列一起被同一个动作重置。
 */

import fs from 'node:fs';
import path from 'node:path';

import { readJson, stateDir, writeJsonAtomic } from '../core/state.js';
import { ADBKEYBOARD_PACKAGE } from '../core/sdk-queue.js';
import { reportOk, resolveInstallPlan } from './sdk-plan.js';

export const STATE_NAME = 'onboarding.json';
export const STEPS = 6;

const EMPTY = { done: false, step: 1, updated: '' };
/** 这些包能自动装，但前提是「已经有一台在线设备」（adb install 打不到设备就必失败） */
const DEVICE_DEPENDENT_KEYS = new Set(['adb_keyboard']);
/**
 * 引导第 3 步不处理的键：`avd` 由第 5 步「创建并启动」专门解决，
 * 放进「需要你在系统里处理」会让人误以为要手动操作。
 */
const HANDLED_LATER_KEYS = new Set(['avd']);
/**
 * 系统级检查项。
 *
 * 这几项（虚拟化、硬件加速、磁盘）**检测结论并不可靠**：`emulator -accel-check`
 * 在 AEHD 被占用、WHPX 已启用但返回非 0 等情况下都会报不通过，而模拟器实际能跑。
 * 所以它们不该出现在引导第 3 步的「你要处理」清单里 —— 那是纯心理压力。
 * 归到 `kind: 'system'`，界面默认折叠成一行灰字，环境面板里才给明细。
 */
const SYSTEM_KEYS = new Set(['virtualization', 'acceleration', 'disk']);

/** 引导状态文件路径 */
export function statePath() {
  return path.join(stateDir(), STATE_NAME);
}

function nowIso() {
  return new Date().toISOString().slice(0, 19);
}

function normalizeStep(value) {
  return Number.isInteger(value) && value >= 1 && value <= STEPS ? value : 1;
}

/**
 * 读状态。坏文件/缺文件一律回退「未完成」，绝不抛异常 ——
 * 引导状态读不出来不该让整个窗口打不开。
 */
export function loadState() {
  const raw = readJson(statePath(), null);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ...EMPTY };
  return {
    done: Boolean(raw.done),
    step: normalizeStep(raw.step),
    updated: typeof raw.updated === 'string' ? raw.updated : '',
  };
}

/** 原子写状态；写失败只在返回值里体现，不影响调用方继续 */
export function saveState(state = {}) {
  const payload = {
    done: Boolean(state.done),
    step: normalizeStep(state.step),
    updated: typeof state.updated === 'string' && state.updated ? state.updated : nowIso(),
  };
  try {
    writeJsonAtomic(statePath(), payload);
  } catch {
    /* 磁盘只读/被占用：引导照样能走下去，只是下次还会弹 */
  }
  return payload;
}

/** 置为已完成（幂等） */
export function markDone() {
  return saveState({ done: true, step: STEPS });
}

/** 回到第 1 步，供「重新引导」入口用 */
export function reset() {
  return saveState({ ...EMPTY, updated: nowIso() });
}

/**
 * 把体检报告分类成引导第 3 步要展示的两组。
 *
 * - `auto_installable`：必需缺失项里 `resolve_install_plan` 能自动装的
 * - `manual`：系统级/磁盘/需要在线设备等只能给指引的
 *
 * @param {any} report `cwz_env_check` 的 data
 * @param {import('../core/config.js').Config} [config]
 */
export function planFor(report, config) {
  const items = Array.isArray(report?.items) ? report.items : [];
  const missing = items.filter((item) => item?.level === 'required' && !item?.ok);

  /** @type {Array<any>} */
  let resolved = null;
  try {
    resolved = resolveInstallPlan(report, config);
  } catch {
    // 报告残缺（例如没跑完体检）时按「没有可自动安装项」处理，不让引导崩掉
    resolved = null;
  }
  const packages = resolved?.packages ?? [];
  /** 真正走 sdkmanager 的包；设备侧伪包（ADBKeyboard）单独挂到 manual */
  const sdkPackages = packages.filter((spec) => spec?.package !== ADBKEYBOARD_PACKAGE);

  const autoKeys = new Set(sdkPackages.map((spec) => spec?.env_key).filter(Boolean));
  const hasDevice = Array.isArray(report?.devices) && report.devices.length > 0;
  const deferred = new Set();
  for (const spec of packages) {
    if (DEVICE_DEPENDENT_KEYS.has(spec?.env_key) && !hasDevice) deferred.add(spec.env_key);
  }

  const auto = [];
  const manual = [];
  for (const item of missing) {
    const key = item?.key;
    if (HANDLED_LATER_KEYS.has(key)) continue;
    if (autoKeys.has(key) && !deferred.has(key)) {
      auto.push(item);
      continue;
    }
    const entry = { ...item };
    // system：检测结论不可靠、默认折叠；device：设备侧包（adb install），第 6 步补
    entry.kind = SYSTEM_KEYS.has(key) ? 'system' : 'device';
    if (deferred.has(key)) entry.action = '这项要先把模拟器启动起来（第 5 步），回来再装';
    manual.push(entry);
  }

  // 推荐级但依赖设备的项（不在 required 里）也要给出可见提示，避免静默失败
  const knownKeys = new Set(missing.map((item) => item?.key));
  for (const key of deferred) {
    if (knownKeys.has(key)) continue;
    const found = items.find((item) => item?.key === key) ?? {};
    const label = found.label ?? packages.find((spec) => spec?.env_key === key)?.label ?? key;
    manual.push({
      key,
      label,
      level: 'recommended',
      kind: 'device',
      action: '这项要先把模拟器启动起来（第 5 步），回来再装',
    });
  }

  // ADBKeyboard 是设备侧伪包（adb install），不是 SDK 组件。
  // 它确实要用户处理，但必须说成「装到模拟器上」而不是「下载 SDK 包 + 接受许可」。
  if (!reportOk(report, 'adb_keyboard')) {
    const label = items.find((item) => item?.key === 'adb_keyboard')?.label ?? 'ADBKeyboard 中文输入';
    const action = hasDevice
      ? '点「装输入法」安装到当前模拟器（约 300 KB，不走 SDK 下载）'
      : '先把模拟器启动起来（第 5 步），再回来装中文输入法';
    const existing = manual.find((item) => item?.key === 'adb_keyboard');
    if (existing) existing.action = action;
    else manual.push({ key: 'adb_keyboard', label, level: 'recommended', kind: 'device', action });
  }

  const avds = Array.isArray(report?.avds) ? report.avds : [];
  return {
    ready: Boolean(report?.ok),
    // 透传 Java 之类的硬阻断：引导要能说清「为什么一个都装不了」
    blocked: resolved?.blocked ?? null,
    auto_installable: auto,
    manual,
    avd: avds.length ? avds[0] : null,
    // 只留真正走 sdkmanager 的包。
    // ADBKeyboard 是设备侧伪包（adb install），留在里面会让界面弹出
    // 「同意 Android SDK 许可 · 共 1 个包需要联网下载几十到几百 MB」——两件事都不成立。
    packages: sdkPackages.filter((spec) => !deferred.has(spec?.env_key)),
  };
}

/**
 * `cwz_onboarding_state` 入口：状态 + 分类后的计划一次给全，
 * 前端开引导时不必再跑两次工具。
 *
 * @param {import('../core/config.js').Config} config
 * @param {{report?: any, check?: boolean}} [args]
 */
export async function onboardingState(config, args = {}) {
  const state = loadState();
  let report = args?.report && typeof args.report === 'object' ? args.report : null;
  if (!report && args?.check !== false) {
    const { envCheck } = await import('./env.js');
    report = await envCheck(config);
  }
  return {
    ...state,
    state_path: statePath(),
    steps: STEPS,
    plan: report ? planFor(report, config) : null,
    env_ok: report ? Boolean(report.ok) : null,
  };
}

/** 状态目录里是否有引导文件（前端用来区分「真首次」和「已完成」） */
export function hasStateFile() {
  try {
    return fs.existsSync(statePath());
  } catch {
    return false;
  }
}
