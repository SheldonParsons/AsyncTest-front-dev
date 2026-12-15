/**
 * SDK 安装队列。
 *
 * 对齐 Python `core/sdk_install.py` 的队列部分（`load_queue` / `save_queue` /
 * `_new_queue` / `set_license_confirmed` / `_overall` / `parse_progress`）。
 *
 * 队列落在 `%LOCALAPPDATA%\cwz-testbay\sdk-install-queue.json`，本质是「跨次启动的
 * 续跑凭据」：装到一半关掉程序，下次点安装只补没装成的项，不把已完成的包重下一遍。
 *
 * 纯 Node 实现，不依赖 electron，可直接单测。
 */

import fs from 'node:fs';
import path from 'node:path';

import { TestBayError } from './errors.js';
import { stateDir, writeJsonAtomic } from './state.js';

export const QUEUE_NAME = 'sdk-install-queue.json';

/** 没有已装系统镜像时推荐安装的镜像（与 Python 一致） */
export const DEFAULT_SYSTEM_IMAGE = 'system-images;android-31;google_apis_playstore;x86_64';

/** 输入法作为伪包参与队列，实际走 adb install + ime enable */
export const ADBKEYBOARD_PACKAGE = 'adbkeyboard';

/** 安装顺序：先有 sdkmanager 才能装别的，系统镜像最后（最大） */
/**
 * 安装顺序。
 *
 * `jre` 排第一：它是 sdkmanager 的运行前提（没有它一个 SDK 包都装不了），
 * 但它不是 sdkmanager 包 —— 走安装器里的专线，也不参与磁盘存在性判定。
 */
export const PACKAGE_ORDER = ['jre', 'cmdline-tools', 'platform-tools', 'emulator', 'build-tools', 'system-images'];

/** 需要跑的状态（running 说明上次被打断，要重跑） */
export const RUNNABLE_STATUSES = new Set(['pending', 'failed', 'cancelled', 'running']);

const VALID_STATUSES = new Set(['pending', 'failed', 'cancelled', 'blocked', 'done']);
const PROGRESS_RE = /(?<!\d)(100|[1-9]?\d)%/;

/** 队列文件路径 */
export function queuePath() {
  return path.join(stateDir(), QUEUE_NAME);
}

/** 空队列（首次安装前 / reset 之后） */
export function emptyQueueState() {
  return {
    version: 1,
    sdk_root: null,
    license_confirmed: false,
    status: 'empty',
    current: null,
    items: [],
  };
}

/**
 * 读队列。文件损坏时**抛错而不是静默覆盖**——用户的续跑记录不该被悄悄丢掉
 * （对齐 Python `load_queue` 的 E_SDK_QUEUE_CORRUPT）。
 */
export function loadQueue() {
  const file = queuePath();
  if (!fs.existsSync(file)) return emptyQueueState();
  let data;
  try {
    const text = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
    data = JSON.parse(text);
  } catch (error) {
    throw new TestBayError(
      'E_SDK_QUEUE_CORRUPT',
      `SDK 安装队列文件损坏: ${file}`,
      '请备份后删除该文件，或修复 JSON 后重试；掌测舱不会静默覆盖它',
      { path: file, reason: String(error?.message ?? error) },
    );
  }
  if (!data || typeof data !== 'object' || !Array.isArray(data.items)) {
    throw new TestBayError(
      'E_SDK_QUEUE_CORRUPT',
      `SDK 安装队列格式不对（缺少 items）: ${file}`,
      '请备份后删除该文件，或修复 JSON 后重试',
      { path: file },
    );
  }
  return { ...emptyQueueState(), ...data };
}

/** 原子写队列（.tmp + rename，避免中途退出留下半截 JSON） */
export function saveQueue(state) {
  writeJsonAtomic(queuePath(), state);
  return state;
}

/** `build-tools;34.0.0` → `build-tools`，用于跨版本比对同一条队列项 */
export function basePackage(pkg) {
  if (pkg && String(pkg).startsWith('build-tools;')) return 'build-tools';
  return pkg ?? null;
}

/** 文件存在且非空时返回字节数，否则 -1（空文件/目录都不算装好） */
function fileSizeOf(target) {
  try {
    const stat = fs.statSync(target);
    return stat.isFile() ? stat.size : -1;
  } catch {
    return -1;
  }
}

/** 目录下是否存在指定名字的非空文件之一 */
function dirHasAnyFile(dir, names) {
  return names.some((name) => fileSizeOf(path.join(dir, name)) > 0);
}

/**
 * 系统镜像目录是否**真的**装好了。
 *
 * 只看目录存在会误判：sdkmanager 失败/中断后常留下 `.installer/.installData` 之类的空壳，
 * 旧检查（目录非空就算装好）会把它当「已装」，环境体检变绿、安装队列跳过，
 * 实际没有 system.img，模拟器根本起不来。
 * 判据：`source.properties` 存在且非空，并且至少有一个非空的 `.img` 文件。
 *
 * @param {string} dir
 */
export function looksLikeSystemImageDir(dir) {
  if (fileSizeOf(path.join(dir, 'source.properties')) <= 0) return false;
  let entries = [];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return false;
  }
  for (const entry of entries) {
    if (!entry.isFile() || !/\.img$/i.test(entry.name)) continue;
    if (fileSizeOf(path.join(dir, entry.name)) > 0) return true;
  }
  return false;
}

/**
 * 这个包在 SDK 目录里是否真的落地了。
 *
 * 用来**校验继承来的 `done`**：队列是跨次启动的续跑凭据，一旦 SDK 目录被清空、
 * 换盘、或上一轮 sdkmanager 明明退出 0 却没真装（Linux/Windows 都见过），
 * 队列里那条 `done` 就成了假记录 —— 后续每次都跳过它，界面永远显示「装完了但用不了」。
 * 校验不了的类型（输入法装在设备上）一律按「存在」处理，不去无端打回 pending。
 *
 * 判定要求**关键可执行文件真实存在且非空**，空目录不算（见 looksLikeSystemImageDir）。
 *
 * @param {string} sdkRoot
 * @param {string} pkg
 */
export function packageExistsOnDisk(sdkRoot, pkg) {
  const root = String(sdkRoot ?? '');
  if (!root) return true;
  // 注意用「第一段」而不是 basePackage：basePackage 只把 build-tools 归一，
  // `system-images;...` 这种要自己切出根名，否则 switch 永远落到 default
  const base = String(pkg ?? '').split(';')[0];
  const nonEmptyFile = (rel) => fileSizeOf(path.join(root, rel)) > 0;
  const listDirs = (rel) => {
    try {
      return fs.readdirSync(path.join(root, rel), { withFileTypes: true }).filter((entry) => entry.isDirectory());
    } catch {
      return [];
    }
  };
  switch (base) {
    case 'cmdline-tools': {
      for (const dir of ['latest', ...listDirs('cmdline-tools').map((entry) => entry.name)]) {
        if (nonEmptyFile(path.join('cmdline-tools', dir, 'bin', 'sdkmanager.bat'))) return true;
      }
      return false;
    }
    case 'build-tools': {
      const hasTools = (dir) => dirHasAnyFile(dir, ['aapt2.exe', 'aapt.exe', 'aapt', 'apksigner.bat', 'apksigner']);
      // 带版本号就认那个版本目录，裸名只要 build-tools 下有任意一个装好的版本
      const version = String(pkg).includes(';') ? String(pkg).slice('build-tools;'.length) : '';
      if (version) return hasTools(path.join(root, 'build-tools', version));
      return listDirs('build-tools').some((entry) => hasTools(path.join(root, 'build-tools', entry.name)));
    }
    case 'system-images': {
      // `system-images;android-31;google_apis_playstore;x86_64`
      //   → `<sdk>/system-images/android-31/google_apis_playstore/x86_64`
      // 只看 `system-images` 目录在不在会误判：装了 A 镜像不代表 B 镜像也有
      const parts = String(pkg).split(';').filter(Boolean);
      if (parts.length >= 2) return looksLikeSystemImageDir(path.join(root, ...parts));
      for (const api of listDirs('system-images')) {
        for (const tag of listDirs(path.join('system-images', api.name))) {
          for (const abi of listDirs(path.join('system-images', api.name, tag.name))) {
            if (looksLikeSystemImageDir(path.join(root, 'system-images', api.name, tag.name, abi.name))) return true;
          }
        }
      }
      return false;
    }
    case 'platform-tools':
      return dirHasAnyFile(path.join(root, 'platform-tools'), ['adb.exe', 'adb']);
    case 'emulator':
      return dirHasAnyFile(path.join(root, 'emulator'), ['emulator.exe', 'emulator']);
    default:
      return true;
  }
}

/**
 * 这个包是不是「能看磁盘判断装没装」的 SDK 包。
 *
 * `adbkeyboard` 这类伪包装在设备上，SDK 目录里永远找不到 —— 拿它做磁盘验真
 * 会把「上一轮装好的输入法」每次都打回 pending。
 */
export function isDiskTracked(pkg) {
  return ['cmdline-tools', 'platform-tools', 'emulator', 'build-tools', 'system-images']
    .includes(String(pkg ?? '').split(';')[0]);
}

/** 排序键：按 PACKAGE_ORDER 固定顺序，同组内按包名 */
export function packageRank(pkg) {
  const name = String(pkg ?? '');
  for (let i = 0; i < PACKAGE_ORDER.length; i += 1) {
    const prefix = PACKAGE_ORDER[i];
    if (name === prefix || name.startsWith(`${prefix};`)) return [i, name];
  }
  return [PACKAGE_ORDER.length, name];
}

/** 从 sdkmanager 输出里取进度百分比：`[====   ] 45% Unzipping...` → 45 */
export function parseProgress(line) {
  const match = PROGRESS_RE.exec(String(line ?? ''));
  if (!match) return null;
  return { percent: Number(match[1]), text: String(line ?? '').trim() };
}

/**
 * 用安装计划生成新队列，并尽量继承上一轮的进度。
 *
 * 继承条件很严：**SDK 根目录相同 + 包集合完全一致**才算同一批任务，
 * 否则多半是用户换了目录，旧记录直接作废（不然会拿 A 目录的 done 去跳过 B 目录）。
 *
 * @param {{packages?: Array<any>, blocked?: any}} plan
 * @param {any} [previous]
 * @param {boolean|null|undefined} licenseConfirmed 显式覆盖；undefined 表示沿用
 * @param {string} sdkRoot
 */
export function buildQueue(plan, previous, licenseConfirmed, sdkRoot) {
  const prev = previous || {};
  /** @type {Map<string, any>} */
  const prevByBase = new Map();
  for (const item of prev.items || []) prevByBase.set(basePackage(item?.package), item);

  const specs = plan?.packages || [];
  const packages = specs.map((item) => item.package);
  const sameRoot = prev.sdk_root === String(sdkRoot);
  const prevBases = [...prevByBase.keys()].sort();
  const nextBases = [...new Set(packages.map(basePackage))].sort();
  const same = sameRoot && prevBases.length === nextBases.length
    && prevBases.every((name, i) => name === nextBases[i]);

  const items = specs.map((spec) => {
    const old = same ? prevByBase.get(basePackage(spec.package)) : null;
    let status = old && old.status !== 'running' ? old.status : 'pending';
    if (!VALID_STATUSES.has(status)) status = 'pending';
    // 磁盘是唯一真相：
    //   记着 done 但目录没了 → 退回 pending 重装（否则永远跳过、界面「装完了却用不了」）
    //   记着 failed 但目录其实在 → 直接算完成（上一轮装成功了却报错，别让它重下 1GB）
    if (isDiskTracked(spec.package)) {
      const onDisk = packageExistsOnDisk(sdkRoot, spec.package);
      if (onDisk && status !== 'running') status = 'done';
      else if (!onDisk && status === 'done') status = 'pending';
    }
    return {
      package: spec.package,
      label: spec.label ?? spec.package,
      status,
      attempts: Number(old?.attempts ?? 0) || 0,
      progress: Number(old?.progress ?? 0) || 0,
      error: old?.error ?? null,
    };
  });

  let confirmed = Boolean(prev.license_confirmed);
  if (licenseConfirmed !== undefined && licenseConfirmed !== null) confirmed = Boolean(licenseConfirmed);

  const blocked = plan?.blocked ?? null;
  return {
    version: 1,
    sdk_root: String(sdkRoot),
    license_confirmed: confirmed,
    status: blocked ? 'blocked' : 'pending',
    current: null,
    blocked,
    items,
  };
}

/** 持久化「自动接受 Android SDK 许可」的确认，之后安装不再每包问一次 */
export function setLicenseConfirmed(confirmed = true) {
  const state = loadQueue();
  state.license_confirmed = Boolean(confirmed);
  return saveQueue(state);
}

/** 整体进度（UI 顶部总进度条 + 百分比） */
export function overall(queue) {
  const items = queue?.items || [];
  const total = items.length;
  const done = items.filter((item) => item?.status === 'done').length;
  return { type: 'overall', done, total, percent: total ? Math.floor((done * 100) / total) : 0 };
}

/**
 * 取消：把还没跑完的项标成 cancelled 并落盘。
 *
 * 正在跑的那一项由调用方通过 AbortSignal 打断，这里只负责让「下次不再重跑」这件事
 * 写在磁盘上——程序被关掉时这是唯一的凭据。
 */
export function cancelQueue(reason = '已取消') {
  const state = loadQueue();
  let changed = false;
  for (const item of state.items) {
    if (item?.status === 'pending' || item?.status === 'running' || item?.status === 'failed') {
      item.status = 'cancelled';
      item.error = null;
      changed = true;
    }
  }
  // 没有可跑的项（全 done / 本来空）就原样返回，别把「已完成」误标成「已取消」
  if (!changed) return state;
  state.status = 'cancelled';
  state.current = null;
  state.blocked = null;
  state.cancelled_reason = reason;
  saveQueue(state);
  return state;
}

/** 进程是否还活着（Windows 下 kill(pid, 0) 也能用；EPERM 说明进程存在但无权限） */
export function isProcessAlive(pid) {
  const n = Number(pid);
  if (!Number.isInteger(n) || n <= 0) return false;
  try {
    process.kill(n, 0);
    return true;
  } catch (error) {
    return error?.code === 'EPERM';
  }
}

/**
 * 回收「孤儿 running」队列。
 *
 * 上一轮安装的调用方（MCP 进程 / 旧版 Electron）中途退出时，队列文件会永远停在
 * `running`：没人再去改它，界面永远显示「正在安装」，新的安装又会被当成重复任务。
 * 判据：队列记着 runner_pid 且该进程已不在（老队列没有 runner_pid，同样按中断处理）。
 * 只在**确认本进程没有活跃安装**时调用（registry 查 isInstallActive 后决定）。
 *
 * @param {any} queue
 * @param {{currentPid?: number}} [options]
 */
export function reconcileStaleQueue(queue, options = {}) {
  if (!queue || queue.status !== 'running') return queue;
  const pid = Number(queue.runner_pid);
  const currentPid = Number(options.currentPid ?? process.pid);
  if (pid > 0 && pid !== currentPid && isProcessAlive(pid)) return queue;

  for (const item of queue.items || []) {
    if (item?.status === 'running') {
      item.status = 'pending';
      item.error = '上次安装中断，等待续装';
    }
  }
  queue.status = 'interrupted';
  queue.current = null;
  queue.runner_pid = null;
  queue.interrupted_at = new Date().toISOString();
  saveQueue(queue);
  return queue;
}

/** 清空队列（换 SDK 目录或「重新开始」时用） */
export function resetQueue() {
  return saveQueue(emptyQueueState());
}
