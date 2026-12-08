/**
 * AVD 创建（`cwz_avd_create`）。
 *
 * 对齐 Python `core/ops.py::create_avd`：用**已安装的**系统镜像建一台设备，
 * 本工具不下载任何东西 —— 缺镜像要先走 `cwz_sdk_install`。
 *
 * 这一步在 Python 版只存在于 GUI 内部（MCP 没暴露），JS 化时正式提为工具：
 * 引导第 5 步要「创建并启动」，环境面板的「模拟器实例」缺失项也要有出口。
 */

import fs from 'node:fs';
import path from 'node:path';

import { runTool, tailText } from '../core/adb.js';
import { TestBayError } from '../core/errors.js';
import { avdsFromDisk, installedSystemImages, listAvds } from './env.js';

const NAME_RE = /^[A-Za-z0-9._-]+$/;

/**
 * 定位 avdmanager。
 *
 * 优先用 sdkmanager 同目录的（说明 cmdline-tools 已就位），
 * 再回退到 `cmdline-tools/latest/bin`。
 *
 * @param {import('../core/config.js').Config} config
 */
export function resolveAvdmanager(config) {
  const exe = process.platform === 'win32' ? 'avdmanager.bat' : 'avdmanager';
  /** @type {string[]} */
  const candidates = [];
  if (config?.sdkmanager) candidates.push(path.join(path.dirname(config.sdkmanager), exe));
  candidates.push(path.join(config.sdkRoot, 'cmdline-tools', 'latest', 'bin', exe));
  for (const candidate of candidates) {
    try {
      if (fs.statSync(candidate).isFile()) return candidate;
    } catch {
      /* 继续找下一个 */
    }
  }
  return null;
}

/** `android-31/google_apis_playstore/x86_64` → `system-images;android-31;google_apis_playstore;x86_64` */
export function systemImagePackage(image) {
  const parts = String(image ?? '').replace(/\\/g, '/').split('/').filter(Boolean);
  if (parts.length !== 3 || !parts[0].startsWith('android-')) {
    throw new TestBayError(
      'E_SYSTEM_IMAGE_INVALID',
      `系统镜像路径无效：${image ?? '（空）'}`,
      '应为 android-版本/渠道/架构，例如 android-31/google_apis_playstore/x86_64',
    );
  }
  return `system-images;${parts.join(';')}`;
}

/** avdmanager 的输出五花八门，按关键字映射成可行动的错误码 */
function raiseCreateError(output, name, image, device) {
  const low = String(output ?? '').toLowerCase();
  if (low.includes('already exists') || low.includes('already has')) {
    throw new TestBayError('E_AVD_EXISTS', `AVD 名称已存在：${name}`, '换一个名称，或先删除同名 AVD');
  }
  if (low.includes('no space left') || low.includes('not enough space') || low.includes('disk full')) {
    throw new TestBayError('E_DISK_FULL', '磁盘空间不足，无法创建模拟器', '清理磁盘后重试');
  }
  if (
    low.includes('package path is not valid')
    || low.includes('failed to find package')
    || low.includes('is not installed')
    || low.includes('unknown package')
  ) {
    throw new TestBayError('E_SYSTEM_IMAGE_MISSING', `系统镜像未安装：${image}`, '先在环境面板点「安装缺失组件」');
  }
  if (low.includes('invalid --device') || (low.includes('device') && low.includes('does not exist'))) {
    throw new TestBayError('E_AVD_DEVICE_INVALID', `设备型号不可用：${device}`, '换一个设备型号再试');
  }
  const tail = nextTail(output);
  throw new TestBayError('E_AVD_CREATE', `创建模拟器失败：${tail || '未知错误'}`, '检查 Android SDK、系统镜像和磁盘状态');
}

function nextTail(output) {
  const lines = String(output ?? '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  return lines.length ? lines[lines.length - 1] : '';
}

/**
 * 创建一台 AVD。
 *
 * @param {import('../core/config.js').Config} config
 * @param {{name?: string, system_image?: string, device?: string, replace?: boolean}} [options]
 */
export async function createAvd(config, options = {}) {
  const name = String(options.name ?? '').trim();
  const device = String(options.device ?? 'pixel_6').trim() || 'pixel_6';
  const images = installedSystemImages(config.sdkRoot);
  const image = String(options.system_image ?? images[0] ?? '').trim();

  if (!name) {
    throw new TestBayError('E_AVD_NAME_INVALID', '请先给模拟器起个名字', '只能包含英文字母、数字、点、下划线和短横线，例如 mvp_test');
  }
  if (!NAME_RE.test(name)) {
    throw new TestBayError(
      'E_AVD_NAME_INVALID',
      'AVD 名称只能包含英文字母、数字、点、下划线和短横线',
      '例如 mvp_test',
    );
  }
  if (!image) {
    throw new TestBayError('E_SYSTEM_IMAGE_MISSING', '还没有可用的系统镜像', '先在环境面板点「安装缺失组件」装一个系统镜像');
  }
  if (!images.includes(image)) {
    throw new TestBayError('E_SYSTEM_IMAGE_MISSING', `系统镜像未安装：${image}`, '先在环境面板点「安装缺失组件」');
  }

  const tool = resolveAvdmanager(config);
  if (!tool) {
    throw new TestBayError(
      'E_AVDMANAGER_MISSING',
      '找不到 avdmanager',
      '安装 Android SDK Command-line Tools 后重新体检',
    );
  }

  /** @type {string[]} */
  let existing = [];
  try {
    existing = await listAvds(config);
  } catch {
    // emulator 还没装时 `-list-avds` 跑不起来，但 AVD 目录里可能已有同名实例
    existing = avdsFromDisk(config);
  }
  if (existing.includes(name)) {
    // replace 交给调用方决定（引导里同名直接复用，不弹错）
    if (options.replace) return { avd: name, system_image: image, device, created: false, reused: true };
    throw new TestBayError('E_AVD_EXISTS', `AVD 名称已存在：${name}`, '换一个名称，或先删除同名 AVD');
  }

  const result = await runTool(
    tool,
    ['create', 'avd', '-n', name, '-k', systemImagePackage(image), '-d', device],
    {
      env: config.emulatorEnv(),
      timeout: 300,
      // avdmanager 会追问「是否自定义硬件配置」，回答 no 用默认值
      inputText: 'no\n',
    },
  );
  if (result.code !== 0) {
    raiseCreateError(`${result.stdout ?? ''}\n${result.stderr ?? ''}` || tailText(result), name, image, device);
  }

  return { avd: name, system_image: image, device, created: true, reused: false };
}
