/**
 * 环境体检（`cwz_env_check`）。
 *
 * 对齐 Python `core/ops.py::env_check`：只读探测，不在后台安装任何东西；
 * 系统级依赖只报告，由 UI 引导用户处理。
 */

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

import { listDevices, resolveSerial, runTool, adbRead, tailText } from '../core/adb.js';
import { Config } from '../core/config.js';
import { TestBayError } from '../core/errors.js';
import { looksLikeSystemImageDir } from '../core/sdk-queue.js';

const MIN_FREE_BYTES = 20 * 1024 ** 3;

/** 单项检查结果（对齐 `_env_item`） */
export function envItem(key, label, level, ok, detail, action = '') {
  return { key, label, level, ok, detail, action };
}

/** 执行 `<tool> --version` 类检查；缺文件或超时都降级成 {ok:false,error} */
async function toolStatus(executable, args, options = {}) {
  if (!executable) return { ok: false, path: null, error: '未找到可执行文件' };
  let exists = false;
  try {
    exists = fs.statSync(executable).isFile();
  } catch {
    exists = false;
  }
  if (!exists) return { ok: false, path: String(executable), error: '文件不存在' };
  try {
    const result = await runTool(executable, args, { timeout: 20, ...options });
    const output = `${result.stdout ?? ''}\n${result.stderr ?? ''}`.trim();
    return {
      ok: result.code === 0,
      path: String(executable),
      version: output ? output.split('\n')[0] : '',
      output: result.code === 0 ? null : output,
    };
  } catch (error) {
    const message = error instanceof TestBayError ? error.message : String(error?.message ?? error);
    return { ok: false, path: String(executable), error: message };
  }
}

/** 直接扫 AVD 目录：`emulator -list-avds` 偶发失败/空输出时不丢实例 */
export function avdsFromDisk(config) {
  const home = config.avdHome;
  if (!home) return [];
  /** @type {string[]} */
  const names = [];
  let entries = [];
  try {
    entries = fs.readdirSync(home, { withFileTypes: true });
  } catch {
    return [];
  }
  for (const entry of entries) {
    if (entry.isFile() && path.extname(entry.name).toLowerCase() === '.ini') {
      names.push(path.basename(entry.name, '.ini'));
    } else if (entry.isDirectory() && path.extname(entry.name).toLowerCase() === '.avd') {
      names.push(path.basename(entry.name, '.avd'));
    }
  }
  // 一台 AVD 在磁盘上是 `xxx.ini` + `xxx.avd` 成对的，两个分支都会命中同一个名字，
  // 不去重会让「模拟器实例」显示成 `mvp_test, mvp_test`
  return [...new Set(names)].sort();
}

/** AVD 列表：emulator 输出与磁盘扫描合并去重 */
export async function listAvds(config) {
  let exists = false;
  try {
    exists = fs.statSync(config.emulator).isFile();
  } catch {
    exists = false;
  }
  if (!exists) throw new TestBayError('E_ENV_MISSING', `找不到 emulator: ${config.emulator}`);

  const result = await runTool(config.emulator, ['-list-avds'], { env: config.emulatorEnv(), timeout: 20 });
  if (result.code !== 0) {
    throw new TestBayError('E_ENV_MISSING', `读取 AVD 列表失败: ${tailText(result)}`);
  }
  const names = new Set(
    String(result.stdout).split('\n').map((line) => line.trim()).filter(Boolean),
  );
  for (const name of avdsFromDisk(config)) names.add(name);
  return [...names].sort();
}

/** 已安装系统镜像，返回 `android-34/google_apis/x86_64` 形式的相对路径 */
export function installedSystemImages(sdkRoot) {
  const root = path.join(sdkRoot, 'system-images');
  /** @type {string[]} */
  const found = [];
  let apiDirs = [];
  try {
    apiDirs = fs.readdirSync(root, { withFileTypes: true }).filter((entry) => entry.isDirectory());
  } catch {
    return [];
  }
  for (const api of apiDirs) {
    const apiPath = path.join(root, api.name);
    let kindDirs = [];
    try {
      kindDirs = fs.readdirSync(apiPath, { withFileTypes: true }).filter((entry) => entry.isDirectory());
    } catch {
      continue;
    }
    for (const kind of kindDirs) {
      const kindPath = path.join(apiPath, kind.name);
      let archDirs = [];
      try {
        archDirs = fs.readdirSync(kindPath, { withFileTypes: true }).filter((entry) => entry.isDirectory());
      } catch {
        continue;
      }
      for (const arch of archDirs) {
        const archPath = path.join(kindPath, arch.name);
        // 必须看到真实的 system.img / source.properties：中断留下的空壳目录不算装好
        if (looksLikeSystemImageDir(archPath)) found.push([api.name, kind.name, arch.name].join('/'));
      }
    }
  }
  return found.sort();
}

/** 磁盘剩余空间：优先 fs.statfs，Windows 上不可用时回退 wmic */
export function diskStatus(sdkRoot) {
  let target = sdkRoot;
  while (!fs.existsSync(target) && path.dirname(target) !== target) target = path.dirname(target);
  let free = null;
  try {
    const stats = fs.statfsSync(target);
    free = stats.bavail * stats.bsize;
  } catch {
    free = diskFreeViaWmic(target);
  }
  if (free === null) return { ok: false, path: target, error: '无法读取磁盘空间' };
  return {
    ok: free >= MIN_FREE_BYTES,
    path: target,
    free_bytes: free,
    free_gib: Math.round((free / 1024 ** 3) * 10) / 10,
    required_gib: 20,
  };
}

function diskFreeViaWmic(target) {
  if (process.platform !== 'win32') return null;
  const drive = path.parse(target).root.replace(/\\$/, '');
  try {
    const result = spawnSync(
      'wmic',
      ['logicaldisk', 'where', `caption='${drive}'`, 'get', 'freespace', '/value'],
      { windowsHide: true, timeout: 8000, encoding: 'utf8' },
    );
    if (result.status !== 0) return null;
    const match = /FreeSpace=(\d+)/i.exec(result.stdout || '');
    return match ? Number(match[1]) : null;
  } catch {
    return null;
  }
}

/** CPU 虚拟化：Python 用 IsProcessorFeaturePresent，JS 走 CIM（带缓存，避免每次刷新都等） */
let virtualizationCache = null;

export function virtualizationStatus() {
  if (process.platform !== 'win32') {
    return { ok: false, output: '仅支持在 Windows 上检测 CPU 虚拟化' };
  }
  if (virtualizationCache && Date.now() - virtualizationCache.at < 300_000) return virtualizationCache.value;

  let value = { ok: false, output: '无法检测 CPU 虚拟化状态' };
  try {
    const result = spawnSync(
      'powershell',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        '(Get-CimInstance Win32_Processor -Property VirtualizationFirmwareEnabled).VirtualizationFirmwareEnabled',
      ],
      { windowsHide: true, timeout: 10_000, encoding: 'utf8' },
    );
    const text = String(result.stdout || '').trim().toLowerCase();
    if (text === 'true') value = { ok: true, output: 'CPU 虚拟化已启用' };
    else if (text === 'false') value = { ok: false, output: 'CPU 虚拟化未启用' };
  } catch {
    /* 保持降级结果 */
  }
  virtualizationCache = { at: Date.now(), value };
  return value;
}

/** 清虚拟化缓存（测试用） */
export function clearVirtualizationCache() {
  virtualizationCache = null;
}

/**
 * 环境体检主入口。
 * @param {Config} config
 */
export async function envCheck(config) {
  if (!(config instanceof Config)) {
    throw new TestBayError('E_ENV_MISSING', '环境配置不可用');
  }

  // 五项探活互相独立，并行跑（串行要等五条命令依次结束，引导问诊会明显变慢）
  const [adb, emulator, aapt, sdkmanager, java] = await Promise.all([
    toolStatus(config.adb, ['version']),
    toolStatus(config.emulator, ['-version'], { env: config.emulatorEnv() }),
    toolStatus(config.aapt, ['version']),
    config.sdkmanager
      ? toolStatus(config.sdkmanager, ['--version'], { env: config.sdkmanagerEnv() })
      : Promise.resolve({ ok: false, path: null, error: '未找到 sdkmanager' }),
    config.java
      ? toolStatus(config.java, ['-version'], { env: config.emulatorEnv() })
      : Promise.resolve({ ok: false, path: null, error: '未找到可用 Java' }),
  ]);
  const tools = { adb, emulator, aapt };
  java.path = config.java ?? null;
  java.home = config.javaHome ?? null;

  // AVD 目录与 SDK 目录是两处：emulator 没装不代表没有实例。
  // 先扫磁盘拿到真实情况，emulator 可用时再用它的输出补全（合并去重在 listAvds 内做）。
  /** @type {string[]} */
  let avds = avdsFromDisk(config);
  /** @type {Array<any>} */
  let devices = [];
  if (tools.emulator.ok) {
    try {
      avds = await listAvds(config);
    } catch {
      /* 保留磁盘扫描结果 */
    }
  }
  if (tools.adb.ok) {
    try {
      devices = await listDevices(config);
    } catch {
      /* 设备探测失败不影响环境结论 */
    }
  }

  /** @type {{ok: boolean, output: string, busy?: boolean}} */
  let accel = { ok: false, output: '未检查 · 安装模拟器引擎后自动检查' };
  if (devices.length) {
    // 模拟器占用 AEHD 时 -accel-check 会卡死并留下 helper 进程，直接跳过。
    accel = { ok: true, busy: true, output: '模拟器已运行，AEHD 正在被占用，跳过加速自检' };
  } else if (fs.existsSync(config.emulator)) {
    try {
      const result = await runTool(config.emulator, ['-accel-check'], {
        env: config.emulatorEnv(),
        timeout: 20,
      });
      const output = `${result.stdout ?? ''}\n${result.stderr ?? ''}`.trim();
      accel = { ok: result.code === 0, output };
      if (result.code !== 0 && output.includes('ACCESS_DENIED') && devices.length) {
        accel = { ok: true, busy: true, output: `${output}\n（模拟器已运行，AEHD 正在被占用）` };
      }
    } catch (error) {
      accel = { ok: false, output: error instanceof TestBayError ? error.message : String(error?.message ?? error) };
    }
  }

  let keyboardReady = false;
  /** @type {any} */
  const keyboard = { ok: false, installed: false, registered: false };
  /** @type {string | null} */
  let serial = null;
  if (tools.adb.ok && devices.length) {
    try {
      serial = await resolveSerial(config, config.defaultSerial);
      const packageResult = await adbRead(config, serial, ['shell', 'pm', 'list', 'packages', config.adbKeyboardPackage]);
      const imeResult = await adbRead(config, serial, ['shell', 'ime', 'list', '-s']);
      keyboard.installed = String(packageResult.stdout).includes(config.adbKeyboardPackage);
      keyboard.registered = String(imeResult.stdout).includes(config.adbKeyboardIme);
      keyboardReady = keyboard.installed && keyboard.registered;
      keyboard.ok = keyboardReady;
      keyboard.serial = serial;
    } catch (error) {
      keyboard.error = error instanceof TestBayError ? error.message : String(error?.message ?? error);
    }
  } else {
    keyboard.error = '没有在线设备，无法检查 ADBKeyboard';
  }

  const disk = diskStatus(config.sdkRoot);
  const virtualization = virtualizationStatus();
  const systemImages = installedSystemImages(config.sdkRoot);
  const imagesDetail = systemImages.length ? systemImages.join(', ') : '未找到已安装系统镜像';
  const diskDetail = 'free_gib' in disk
    ? `${disk.path ?? config.sdkRoot} 可用 ${disk.free_gib} GiB`
    : (disk.error ?? '无法读取磁盘空间');

  const required = [
    // Java 排第一：sdkmanager 是 Java 程序，没有它后面每一项都装不了。
    // 掌测舱能自己装（见 tools/jre.js），所以给「可自动安装」而不是手动指引。
    envItem('java', 'Java 运行环境', 'required', java.ok,
      java.version || java.error || '', '点「安装缺失组件」自动装 JRE 17，或配置 java / JAVA_HOME'),
    envItem('adb', 'ADB 平台工具', 'required', tools.adb.ok,
      tools.adb.version || tools.adb.error || '', '补齐 Android SDK Platform-Tools'),
    envItem('emulator', '模拟器引擎', 'required', tools.emulator.ok,
      tools.emulator.version || tools.emulator.error || '', '补齐 Android SDK Emulator'),
    envItem('aapt', 'APK 解析工具', 'required', tools.aapt.ok,
      tools.aapt.version || tools.aapt.error || '', '补齐 Android SDK Build-Tools'),
    envItem('virtualization', 'CPU 虚拟化', 'required', virtualization.ok,
      virtualization.output, '进入 BIOS/UEFI 开启 VT-x 或 AMD-V'),
    envItem('acceleration', '硬件加速（AEHD / WHPX）', 'required', accel.ok,
      accel.output, '安装 AEHD 需 UAC 确认；WHPX 需在 Windows 功能中启用'),
    envItem('disk', '磁盘空间', 'required', disk.ok, diskDetail,
      '清理目标磁盘或把 Android SDK 移到空间充足的磁盘'),
    envItem('system_image', 'Android 系统镜像', 'required', systemImages.length > 0, imagesDetail,
      '点「安装缺失组件」安装 Android 系统镜像'),
    envItem('avd', '模拟器实例', 'required', avds.length > 0, avds.join(', ') || '未找到 AVD',
      '用引导第 5 步或设备栏「创建模拟器」建一台（需先装好系统镜像）'),
  ];
  const recommended = [
    envItem('sdkmanager', 'SDK 命令行工具', 'recommended', sdkmanager.ok,
      sdkmanager.version || sdkmanager.error || '', '安装 Android SDK Command-line Tools'),
    envItem('adb_keyboard', 'ADBKeyboard 中文输入', 'recommended', keyboardReady,
      keyboardReady ? `已就绪 · ${serial}` : (keyboard.error || '未安装或 IME 未注册'),
      '装到模拟器上（adb install），不需要下载 SDK 组件'),
  ];
  const optional = [
    envItem('device', '在线设备', 'optional', devices.length > 0,
      devices.map((item) => item.serial).join(', ') || '未连接', ''),
  ];

  const missingRequired = required.filter((item) => !item.ok).map((item) => item.label);
  const missingRecommended = recommended.filter((item) => !item.ok).map((item) => item.label);
  let hint = null;
  if (missingRequired.length) hint = `缺少必需项：${missingRequired.join('、')}`;
  else if (missingRecommended.length) hint = `推荐项未就绪：${missingRecommended.join('、')}`;

  return {
    ok: missingRequired.length === 0,
    sdk_root: String(config.sdkRoot),
    tools,
    sdkmanager,
    java,
    disk,
    virtualization,
    system_images: systemImages,
    aehd: accel,
    avds,
    devices,
    adb_keyboard: keyboard,
    items: [...required, ...recommended, ...optional],
    hint,
  };
}
