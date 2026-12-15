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

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { adbWrite, runStream, runTool, resolveSerial, tailText } from '../core/adb.js';
import { resolveSdkmanager } from '../core/config.js';
import { downloadFile, verifyChecksum } from '../core/download.js';
import { TestBayError } from '../core/errors.js';
import {
  ADBKEYBOARD_PACKAGE,
  RUNNABLE_STATUSES,
  basePackage,
  buildQueue,
  isDiskTracked,
  isProcessAlive,
  loadQueue,
  overall,
  packageExistsOnDisk,
  parseProgress,
  saveQueue,
} from '../core/sdk-queue.js';
import { stateDir } from '../core/state.js';
import { extractZip } from '../core/zip.js';
import {
  fetchRepositoryXml,
  fetchSystemImageXml,
  mirrorUrl,
  parseCmdlineToolsArchive,
  parseRepositoryArchive,
  parseSystemImageArchive,
} from './sdk-repository.js';
import { buildSystemImagePackageXml, installPackageFromMirror } from './sdk-mirror.js';
import { JRE_PACKAGE, installJre, jreHome } from './jre.js';
import { FALLBACK_BUILD_TOOLS, localBuildToolsVersion, listedBuildToolsVersion } from './sdk-plan.js';

const OUTPUT_TAIL_LINES = 40;
/** 单个包最多尝试次数（含首次）：网络抖动导致「退出 0 却没落地」时自动再来一次 */
const MAX_INSTALL_ATTEMPTS = 2;
/** 进度落盘节流：sdkmanager 一秒能吐几十行，全写盘会把磁盘打满 */
const SAVE_THROTTLE_MS = 1000;
/**
 * 无进展看门狗：sdkmanager 装 1GB 包时几十分钟不吐一行输出是常态（实测 26% 卡 40 分钟），
 * **不能**用总时长超时；但「既没输出、临时目录也不涨」超过这个时间，就说明真卡死了。
 */
const SDK_IDLE_TIMEOUT_MS = 10 * 60 * 1000;
/** 主仓库 XML 缓存：同一轮里 emulator / platform-tools / build-tools 共用一份，别下 3 遍 4MB */
const REPO_XML_TTL_MS = 10 * 60 * 1000;

/** ADBKeyboard 内置件（可选）与备用下载源，SHA 各按来源区分 */
const ADBKEYBOARD_SHA256 = '6560c411bbaa24f6184390cf1682192f78f7ae2e3f0d95cdca27c4bd281458c4';
const ADBKEYBOARD_FALLBACK_SHA256 = '41a8a0996d7397a2390d1ca16a75cb66c4a7bdaa89cf4e63600a4d3fb346fbbb';
const ADBKEYBOARD_URLS = [
  'https://gitee.com/Dillon82/ADBKeyBoard/raw/master/ADBKeyboard.apk',
  'https://github.com/senzhk/ADBKeyBoard/releases/download/v2.5-dev/keyboardservice-debug.apk',
];

const HERE = path.dirname(fileURLToPath(import.meta.url));
/** `testbay/` 根目录：内置 APK 放在 `testbay/assets/` */
const TESTBAY_ROOT = path.resolve(HERE, '..', '..');

/** 这两个包不依赖 sdkmanager 的许可（cmdline-tools 自举 / 输入法走 adb install） */
function needsLicenses(pkg) {
  // JRE 是 sdkmanager 的前置条件，装它的时候 sdkmanager 根本还不存在
  return pkg !== ADBKEYBOARD_PACKAGE && pkg !== 'cmdline-tools' && pkg !== JRE_PACKAGE;
}

/**
 * 这一批里有没有需要 sdkmanager 许可的包。
 *
 * 许可门禁必须按批判断：队列里只有 ADBKeyboard（adb install 到设备上）时
 * 让用户勾「同意自动接受 Android SDK 许可」纯属误伤，它根本不经过 sdkmanager。
 *
 * @param {Array<{package?: string}>} items
 */
export function planNeedsLicense(items) {
  return (Array.isArray(items) ? items : []).some((item) => needsLicenses(item?.package));
}

/**
 * 现场探测 sdkmanager。
 *
 * **不能用 `config.sdkmanager`**：那个值在 `loadConfig()` 时就定死了，
 * 而 cmdline-tools 正是本次安装刚装进去的 —— 同一个 config 对象里它永远是 null，
 * 于是「先装 cmdline-tools 再装 platform-tools」会在第二个包直接失败。
 */
function freshSdkmanager(config) {
  return resolveSdkmanager(config.sdkRoot, config.raw?.sdkmanager);
}

/** 内置 APK 存在与否（打包时带上 `testbay/assets/adbkeyboard.apk` 即可离线安装） */
function bundledAdbKeyboard() {
  const candidate = path.join(TESTBAY_ROOT, 'assets', 'adbkeyboard.apk');
  try {
    return fs.statSync(candidate).isFile() ? candidate : null;
  } catch {
    return null;
  }
}

/** runner 内部转发事件（消费方异常不影响安装） */
function emitEvent(ctx, event) {
  if (typeof ctx?.onEvent !== 'function') return;
  try {
    ctx.onEvent(event);
  } catch {
    /* ignore */
  }
}

/**
 * 真实动作的依赖集合。
 *
 * 抽这一层不是为了抽象，是为了**可测**：下载、解压、仓库解析、sdkmanager 调用
 * 一旦硬编码在函数体里，整条安装链路就只能靠联网真跑来验证。测试传
 * `createInstallRunner(config, { downloadFile: fake, ... })` 就能离线跑完整流程。
 */
function deps(overrides = {}) {
  return {
    fetchRepositoryXml,
    fetchMainRepositoryXml: fetchMainRepositoryXmlCached,
    fetchSystemImageXml,
    parseCmdlineToolsArchive,
    parseRepositoryArchive,
    parseSystemImageArchive,
    buildSystemImagePackageXml,
    mirrorUrl,
    downloadFile,
    verifyChecksum,
    extractZip,
    runStream,
    runTool,
    sdkmanager: freshSdkmanager,
    listedBuildTools: listedBuildToolsVersion,
    localBuildTools: localBuildToolsVersion,
    adbWrite,
    resolveSerial,
    ...overrides,
  };
}

/** 主仓库 XML 缓存（10 分钟）：只缓存成功的正文，失败不缓存，下次好重试 */
let repoXmlCache = { at: 0, text: '' };
async function fetchMainRepositoryXmlCached() {
  if (repoXmlCache.text && Date.now() - repoXmlCache.at < REPO_XML_TTL_MS) return repoXmlCache.text;
  const text = await fetchRepositoryXml();
  repoXmlCache = { at: Date.now(), text };
  return text;
}

/** `<sdk>/.temp` 与 `.tmp` 的总字节数：用于判断 sdkmanager 是否还在下载（看门狗的活动探针） */
function tempDirBytes(sdkRoot) {
  let total = 0;
  const stack = [path.join(sdkRoot, '.temp'), path.join(sdkRoot, '.tmp')];
  while (stack.length) {
    const dir = stack.pop();
    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        stack.push(full);
      } else {
        try {
          total += fs.statSync(full).size;
        } catch {
          /* 文件可能正被删/挪 */
        }
      }
    }
  }
  return total;
}

/** 在解压目录里找 `bin/sdkmanager.bat` */
function findSdkmanager(root) {
  const guess = path.join(root, 'cmdline-tools', 'bin', 'sdkmanager.bat');
  if (fs.existsSync(guess)) return guess;
  /** @type {string[]} */
  const stack = [root];
  while (stack.length) {
    const dir = stack.pop();
    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) stack.push(full);
      else if (entry.name === 'sdkmanager.bat' && path.basename(dir) === 'bin') return full;
    }
  }
  return null;
}

/**
 * cmdline-tools 自举：下载官方仓库指定的 zip → SHA 校验 → 解压 → 挪到 cmdline-tools/latest。
 * 目标已存在时**不覆盖**（里面可能有用户手动放的东西）。
 */
async function bootstrapCmdlineTools(config, ctx = {}, d = deps()) {
  const destination = path.join(config.sdkRoot, 'cmdline-tools', 'latest');
  if (fs.existsSync(destination)) {
    throw new TestBayError('E_SDK_CMDLINE_EXISTS', `目标已存在，不覆盖: ${destination}`, '如需重装，先手动删掉该目录');
  }

  const xml = await d.fetchRepositoryXml();
  const archive = d.parseCmdlineToolsArchive(xml);

  const tmpRoot = path.join(config.sdkRoot, '.tmp');
  fs.mkdirSync(tmpRoot, { recursive: true });
  const zipPath = path.join(tmpRoot, 'sdk-cmdline-tools.zip');

  try {
    // 镜像优先、官方兜底：两个源是同一份文件，校验值都按官方 XML 来
    const mirror = d.mirrorUrl(archive.url);
    const candidates = [mirror, archive.url].filter((url, index, all) => url && all.indexOf(url) === index);
    let lastError = null;
    for (const url of candidates) {
      try {
        fs.rmSync(zipPath, { force: true });
        await d.downloadFile(url, zipPath, {
          signal: ctx.signal,
          onProgress: (info) => emitEvent(ctx, {
            type: 'download',
            package: 'cmdline-tools',
            percent: info.percent,
            bytes: info.bytes,
            total: info.total,
          }),
        });
        await d.verifyChecksum(zipPath, archive.kind, archive.checksum, 'cmdline-tools');
        lastError = null;
        break;
      } catch (error) {
        lastError = error;
        if (error?.code === 'E_SDK_CANCELLED' || ctx.signal?.aborted) throw error;
        fs.rmSync(zipPath, { force: true });
        fs.rmSync(`${zipPath}.part`, { force: true });
        emitEvent(ctx, {
          type: 'output',
          package: 'cmdline-tools',
          line: `下载源不可用（${String(error?.message ?? error)}），换下一个源重试`,
        });
      }
    }
    if (lastError) throw lastError;

    const extractRoot = fs.mkdtempSync(path.join(tmpRoot, 'cmdline-tools-'));
    try {
      d.extractZip(fs.readFileSync(zipPath), extractRoot);
      const found = findSdkmanager(extractRoot);
      if (!found) {
        throw new TestBayError('E_SDK_ARCHIVE_INVALID', 'cmdline-tools 压缩包里没有 bin/sdkmanager.bat');
      }
      // .../cmdline-tools/bin/sdkmanager.bat → .../cmdline-tools
      const source = path.dirname(path.dirname(found));
      fs.mkdirSync(path.dirname(destination), { recursive: true });
      try {
        fs.renameSync(source, destination);
      } catch {
        // 跨盘或占用时退回递归复制
        fs.cpSync(source, destination, { recursive: true });
      }
    } finally {
      fs.rmSync(extractRoot, { recursive: true, force: true });
    }
  } finally {
    fs.rmSync(zipPath, { force: true });
    fs.rmSync(`${zipPath}.part`, { force: true });
  }

  // 搬运完再确认一次：目录在但缺 bin 也算没装成（杀软删过 dll、解压不全都见过）
  if (!fs.existsSync(path.join(destination, 'bin', 'sdkmanager.bat'))) {
    throw new TestBayError(
      'E_SDK_CMDLINE_INCOMPLETE',
      `cmdline-tools 落地不完整: ${destination}`,
      '删掉该目录后重试；如反复失败，检查杀软是否拦截了解压',
    );
  }
}

/** 拿到可用的 ADBKeyboard APK 路径：内置件优先，缺失时按序尝试备用源 */
async function resolveAdbKeyboardApk(config, ctx = {}, d = deps()) {
  const tmpRoot = path.join(config.sdkRoot, '.tmp');
  fs.mkdirSync(tmpRoot, { recursive: true });
  const apk = path.join(tmpRoot, 'adbkeyboard.apk');

  const bundled = bundledAdbKeyboard();
  if (bundled) {
    fs.copyFileSync(bundled, apk);
    await d.verifyChecksum(apk, 'sha256', ADBKEYBOARD_SHA256, 'ADBKeyboard');
    return apk;
  }

  let lastError = null;
  for (const url of ADBKEYBOARD_URLS) {
    try {
      await d.downloadFile(url, apk, {
        signal: ctx.signal,
        onProgress: (info) => emitEvent(ctx, {
          type: 'download',
          package: ADBKEYBOARD_PACKAGE,
          percent: info.percent,
          bytes: info.bytes,
          total: info.total,
        }),
      });
      const expected = url.startsWith('https://github.com/') ? ADBKEYBOARD_FALLBACK_SHA256 : ADBKEYBOARD_SHA256;
      await d.verifyChecksum(apk, 'sha256', expected, 'ADBKeyboard');
      return apk;
    } catch (error) {
      lastError = error;
      fs.rmSync(apk, { force: true });
      fs.rmSync(`${apk}.part`, { force: true });
    }
  }
  throw new TestBayError(
    'E_ADBKEYBOARD_DOWNLOAD',
    '输入法安装包获取失败（内置件缺失，备用源均不可用）',
    String(lastError?.message ?? lastError),
  );
}

/**
 * 安装 ADBKeyboard 到当前设备并注册 IME。
 * `cwz_ime_install` 直接调这个，不走队列。
 *
 * 三步各自独立判断，别把「这台设备最终能不能打中文」跟「这次 adb 返回什么」绑死：
 *   1. 包已经在设备上 → 跳过 install（重复 `install -r` 在部分 ROM 上会报版本降级/已存在）
 *   2. `ime enable` 失败 → 再试 `ime set`（有的 ROM 只认 set）
 *   3. 失败信息必须说清停在哪一步，否则界面只有一句看不懂的 adb 输出
 *
 * @param {any} config
 * @param {{serial?: string | null, onEvent?: Function, signal?: AbortSignal}} [options]
 */
export async function installAdbKeyboard(config, options = {}, d = deps()) {
  const serial = await d.resolveSerial(config, options.serial ?? null);
  const pkg = config.adbKeyboardPackage;
  const ime = config.adbKeyboardIme;
  /** @type {string[]} */
  const tail = [];
  const log = (line) => {
    tail.push(line);
    appendLog(sdkLogPath(), `[ime ${new Date().toISOString()}] ${line}\n`);
  };

  // ① 已经装过就别再 install：目标状态是「设备上有这个包」，不是「这次 adb 返回 Success」
  let alreadyInstalled = false;
  try {
    const listed = await d.adbWrite(config, serial, ['shell', 'pm', 'list', 'packages', pkg], { timeout: 30 });
    const out = String(listed.stdout ?? '').trim();
    alreadyInstalled = out.includes(pkg);
    log(`pm list packages ${pkg} → ${out || '(空)'}`);
  } catch (error) {
    log(`pm list packages 失败：${error?.message ?? error}`);
  }

  if (!alreadyInstalled) {
    const apk = await resolveAdbKeyboardApk(config, options, d);
    const installed = await d.adbWrite(config, serial, ['install', '-r', apk], { timeout: 300 });
    const output = `${installed.stdout ?? ''}\n${installed.stderr ?? ''}`;
    const lines = output.split('\n').map((line) => line.trim()).filter(Boolean);
    log(`adb install 退出码 ${installed.code}：${lines.join(' | ') || '(无输出)'}`);
    const success = installed.code === 0 && output.includes('Success');
    // 「已经存在 / 版本降级」也视为目标达成，继续去注册 IME
    const tolerable = /INSTALL_FAILED_ALREADY_EXISTS|INSTALL_FAILED_VERSION_DOWNGRADE/i.test(output);
    if (!success && !tolerable) {
      return {
        ok: false,
        serial,
        stage: 'install',
        error: `安装 APK 失败：${lines.length ? lines[lines.length - 1] : `adb 退出码 ${installed.code}`}`,
        tail,
        cancelled: false,
      };
    }
  }

  // ② 注册 IME：enable 失败再试 set，两个都失败才算失败
  const enabled = await d.adbWrite(config, serial, ['shell', 'ime', 'enable', ime], { timeout: 30 });
  const enableOut = `${enabled.stdout ?? ''}\n${enabled.stderr ?? ''}`.trim();
  log(`ime enable 退出码 ${enabled.code}：${enableOut || '(无输出)'}`);
  if (enabled.code !== 0) {
    const applied = await d.adbWrite(config, serial, ['shell', 'ime', 'set', ime], { timeout: 30 });
    const setOut = `${applied.stdout ?? ''}\n${applied.stderr ?? ''}`.trim();
    log(`ime set 退出码 ${applied.code}：${setOut || '(无输出)'}`);
    if (applied.code !== 0) {
      return {
        ok: false,
        serial,
        stage: 'ime',
        // 这一步失败时 APK 其实已经装上了，说清楚，用户复检能看到包在、只是没启用
        error: `APK 已装到设备，但 IME 没启用：${setOut || enableOut || '未知原因'}`,
        tail,
        cancelled: false,
      };
    }
  }
  return { ok: true, serial, stage: 'done', error: '', tail, cancelled: false, already_installed: alreadyInstalled };
}

/**
 * 用 sdkmanager 装一个包，实时把输出与百分比推给 UI。
 */
/** sdkmanager 全量输出落到日志：失败时只带尾巴，事后还能翻全文 */
function sdkLogPath() {
  try {
    const dir = path.join(stateDir(), 'logs');
    fs.mkdirSync(dir, { recursive: true });
    return path.join(dir, 'sdk-install.log');
  } catch {
    return null;
  }
}

function appendLog(file, text) {
  if (!file) return;
  try {
    fs.appendFileSync(file, text, 'utf8');
  } catch {
    /* 日志写不进去不该影响安装 */
  }
}

/**
 * 从 sdkmanager 输出里挑出「有用的话」贴进错误消息。
 *
 * 进度条行（`[====   ] 45% ...`）对诊断没价值，全滤掉；只留最后几行真实提示，
 * 否则界面永远只显示一句「没装进 SDK 目录」，用户和我都无从下手。
 */
function tailDetail(tail, lines = 3, max = 300) {
  const picked = (Array.isArray(tail) ? tail : [])
    .filter((line) => line && !/^\s*\[=*\s*\]/.test(line))
    // Windows 中文 locale 下 bat 的提示经 UTF-8 管道会变成一串问号/替换符，
    // 贴出来纯粹干扰阅读；保留后面能看懂的英文行
    .filter((line) => !/^[?\uFFFD\s]+$/.test(line))
    .slice(-lines);
  if (!picked.length) return '';
  const text = picked.join(' / ');
  return `；sdkmanager 输出：${text.length > max ? `…${text.slice(-max)}` : text}`;
}

async function installWithSdkmanager(config, pkg, ctx = {}, d = deps()) {
  // 目录里已经有就不用再折腾：重试时少下一次 1GB（也顺手挡掉并发重复下载）
  if (isDiskTracked(pkg) && packageExistsOnDisk(config.sdkRoot, pkg)) {
    emitEvent(ctx, { type: 'output', package: pkg, line: `${pkg} 已存在于 SDK 目录，跳过下载` });
    return { ok: true, error: '', tail: [`${pkg} 已存在`], cancelled: false };
  }

  // 国内镜像直下（系统镜像 1GB+ 的大头走这里）：失败一律回退 sdkmanager，不在此处判死
  const mirrorResult = await installPackageFromMirror(config, pkg, ctx, d);
  if (mirrorResult?.ok) {
    return { ok: true, error: '', tail: [], cancelled: false, source: mirrorResult.source };
  }
  if (mirrorResult?.cancelled) {
    return { ok: false, error: '已取消', tail: [], cancelled: true };
  }
  if (mirrorResult && !mirrorResult.skipped) {
    appendLog(sdkLogPath(), `[mirror] ${pkg} 直下失败：${mirrorResult.error}\n`);
    emitEvent(ctx, {
      type: 'output',
      package: pkg,
      line: `镜像站直下失败（${mirrorResult.error}），回退官方 sdkmanager`,
    });
  }

  const sdkmanager = d.sdkmanager(config);
  if (!sdkmanager) {
    return { ok: false, error: '找不到 sdkmanager', tail: [], cancelled: false };
  }

  const logFile = sdkLogPath();
  appendLog(logFile, `\n=== ${new Date().toISOString()} install ${pkg} → ${config.sdkRoot}\n`);

  const result = await d.runStream(sdkmanager, [`--sdk_root=${config.sdkRoot}`, '--install', pkg], {
    env: config.sdkmanagerEnv(),
    signal: ctx.signal,
    idleTimeoutMs: SDK_IDLE_TIMEOUT_MS,
    activityProbe: () => tempDirBytes(config.sdkRoot),
    onLine: (line) => {
      appendLog(logFile, `${line}\n`);
      emitEvent(ctx, { type: 'output', package: pkg, line });
      const progress = parseProgress(line);
      if (progress) emitEvent(ctx, { type: 'package_progress', package: pkg, percent: progress.percent });
    },
  });

  if (result.cancelled) return { ok: false, error: '已取消', tail: result.tail, cancelled: true };
  if (result.stalled) {
    const minutes = Math.round(SDK_IDLE_TIMEOUT_MS / 60000);
    return {
      ok: false,
      error: `下载长时间无进展（${minutes} 分钟无输出且临时目录未增长），已中止${tailDetail(result.tail)}`,
      tail: result.tail,
      cancelled: false,
    };
  }
  if (result.code !== 0) {
    const last = result.tail.length ? result.tail[result.tail.length - 1] : `sdkmanager 退出码 ${result.code}`;
    return { ok: false, error: last, tail: result.tail, cancelled: false };
  }
  // 「退出码 0」不等于「装上了」：sdkmanager 偶发成功退出却什么都没落地（被杀软拦、
  // 仓库索引过期、--sdk_root 没生效）。这里必须看磁盘，否则队列会记成 done 永远跳过。
  if (!packageExistsOnDisk(config.sdkRoot, pkg)) {
    return {
      ok: false,
      error: `${pkg} 没装进 SDK 目录（sdkmanager 退出码 0）${tailDetail(result.tail)}`,
      tail: result.tail,
      cancelled: false,
    };
  }
  return { ok: true, error: '', tail: result.tail, cancelled: false };
}

/**
 * 安装执行器：把「真实动作」注入状态机。
 *
 * 状态机（`installPackages`）负责调度、重试、取消、落盘，这里只负责三件事：
 * 接受许可、定 build-tools 版本、装单个包。
 *
 * @param {import('../core/config.js').Config} config
 */
export function createInstallRunner(config, overrides = {}) {
  const d = deps(overrides);
  return {
    /** 自动接受 Android SDK 许可（`sdkmanager --licenses` 喂 y） */
    async acceptLicenses() {
      const sdkmanager = d.sdkmanager(config);
      if (!sdkmanager) {
        throw new TestBayError(
          'E_SDKMANAGER_MISSING',
          '找不到 sdkmanager，无法接受 SDK 许可',
          '先安装 cmdline-tools，或检查 SDK 目录是否正确',
        );
      }
      // 带 --sdk_root：许可要落到目标 SDK 目录，否则装到一半 sdkmanager 又读不到许可
      const result = await d.runTool(sdkmanager, [`--sdk_root=${config.sdkRoot}`, '--licenses'], {
        env: config.sdkmanagerEnv(),
        inputText: 'y\n'.repeat(50),
        timeout: 180,
      });
      if (result.code !== 0) {
        throw new TestBayError('E_SDK_LICENSE_FAILED', '自动接受 SDK 许可失败', tailText(result) || null);
      }
    },

    /** build-tools 目标版本：仓库 → 本地已装 → 内置兜底，**永不返回 null** */
    async resolveBuildTools() {
      // 现场探测 sdkmanager：全新 SDK 上它是本次 cmdline-tools 自举后才有的，
      // config.sdkmanager 在 loadConfig 时就已经定死为 null
      const listed = await d.listedBuildTools(config, d.sdkmanager(config));
      if (listed) return listed;
      const local = d.localBuildTools(config.sdkRoot);
      if (local) return local;
      // 兜底：列不出仓库版本不代表没得装，直接用稳定版；真装不上会由安装失败报错
      return FALLBACK_BUILD_TOOLS;
    },

    /** 是否有在线设备（装输入法这类设备侧包的前提） */
    async hasOnlineDevice() {
      try {
        await d.resolveSerial(config, null);
        return true;
      } catch {
        return false;
      }
    },

    /**
     * 安装单个包。
     * @returns {Promise<{ok: boolean, error?: string, tail?: string[], cancelled?: boolean}>}
     */
    async installOne(pkg, ctx = {}) {
      if (pkg === JRE_PACKAGE) return installJre({ ...ctx, home: jreHome() }, d);
      if (pkg === ADBKEYBOARD_PACKAGE) return installAdbKeyboard(config, ctx, d);
      if (pkg === 'cmdline-tools') {
        await bootstrapCmdlineTools(config, ctx, d);
        return { ok: true, error: '', tail: [], cancelled: false };
      }
      return installWithSdkmanager(config, pkg, ctx, d);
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

/** 正在跑的安装任务：sdkRoot → { controller, startedAt } */
const activeJobs = new Map();

/** 该 SDK 目录当前是否有本进程内的安装任务在跑 */
export function isInstallActive(sdkRoot) {
  return activeJobs.has(String(sdkRoot ?? ''));
}

/** 取消一个活跃任务：只发中止信号，收尾由队列循环统一做 */
export function cancelActiveInstall(sdkRoot) {
  const job = activeJobs.get(String(sdkRoot ?? ''));
  if (!job) return false;
  try {
    job.controller.abort();
  } catch {
    /* ignore */
  }
  return true;
}

/**
 * 进程退出前兜底中止所有任务（MCP 服务断开时调用）：
 * 不发中止信号的话，子进程 sdkmanager 会变孤儿继续下 1GB。
 */
export function abortAllInstalls() {
  for (const job of activeJobs.values()) {
    try {
      job.controller.abort();
    } catch {
      /* ignore */
    }
  }
  return activeJobs.size;
}

/** 收尾时清掉 runner_pid：队列停在终态后不该再被当成「有人正在装」 */
function markFinished(queue, status) {
  queue.status = status;
  queue.current = null;
  queue.runner_pid = null;
  queue.finished_at = new Date().toISOString();
  return queue;
}

/**
 * 取消收尾：当前项标 cancelled、队列置 cancelled、落盘后广播。
 * 对齐 Python `_cancel_item`。
 */
function cancelItem(queue, item, emit) {
  item.status = 'cancelled';
  item.error = null;
  markFinished(queue, 'cancelled');
  saveQueue(queue);
  emit({ type: 'package_cancelled', package: item.package, error: '已取消' });
  emit(overall(queue));
  return queue;
}

/** 阻塞收尾：把导致无法继续安装的原因写进队列并广播 */
function blockQueue(queue, blocked, emit) {
  queue.blocked = blocked;
  queue.runner_pid = null;
  queue.status = 'blocked';
  queue.current = null;
  saveQueue(queue);
  emit({ type: 'blocked', blocked });
  emit(overall(queue));
  return queue;
}

/**
 * 按计划启动安装队列（**立即返回队列快照**，后台继续跑）。
 *
 * 为什么不等装完再返回：装 1.36GB 系统镜像要几分钟，MCP 客户端等几十秒就超时，
 * 调用方断开后子进程还变孤儿。现在 `cwz_sdk_install` 立即回 `{started, queue}`，
 * 调用方用 `cwz_sdk_queue` 轮询；MCP 进程断开时 `abortAllInstalls()` 杀掉子进程。
 *
 * 返回对象里的 `promise` 在队列进入终态（done / failed / cancelled / blocked）时 resolve，
 * 完成前不会 reject（后台任务抛异常会记进队列，不能把宿主进程带崩）。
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
 * @returns {{started: boolean, running: boolean, queue: any, promise: Promise<any>}}
 */
export function startInstall(plan, options) {
  const { config } = options;
  const emit = safeEmit(options.onEvent);
  const key = String(config.sdkRoot ?? '');

  if (activeJobs.has(key)) {
    const queue = loadQueue();
    return { started: false, running: true, queue, promise: Promise.resolve(queue) };
  }

  const previous = options.state ?? loadQueue();
  // 别的进程正在装同一 SDK 目录：不起第二个 sdkmanager（会撞同一个 .temp 锁）
  if (
    previous.status === 'running'
    && Number(previous.runner_pid) > 0
    && Number(previous.runner_pid) !== process.pid
    && isProcessAlive(previous.runner_pid)
  ) {
    return { started: false, running: true, queue: previous, promise: Promise.resolve(previous) };
  }

  const queue = buildQueue(plan, previous, options.licenseConfirmed, config.sdkRoot);
  saveQueue(queue);

  if (queue.blocked) {
    emit({ type: 'blocked', blocked: queue.blocked });
    emit(overall(queue));
    return { started: false, running: false, queue, promise: Promise.resolve(queue) };
  }
  // 许可门禁按批判断，不是无条件拦：只有 ADBKeyboard 这类设备侧包时不该要求确认
  if (planNeedsLicense(queue.items) && !queue.license_confirmed) {
    const blockedQueue = blockQueue(queue, {
      code: 'E_SDK_LICENSE_NOT_CONFIRMED',
      message: '尚未确认自动接受 Android SDK 许可',
      hint: '在掌测舱环境卡片里确认许可后重试',
    }, emit);
    return { started: false, running: false, queue: blockedQueue, promise: Promise.resolve(blockedQueue) };
  }

  queue.status = 'running';
  queue.runner_pid = process.pid;
  queue.started_at = new Date().toISOString();
  saveQueue(queue);

  const controller = new AbortController();
  const external = options.signal;
  const onExternalAbort = () => controller.abort();
  if (external) {
    if (external.aborted) controller.abort();
    else external.addEventListener?.('abort', onExternalAbort, { once: true });
  }

  activeJobs.set(key, { controller, startedAt: Date.now(), sdkRoot: config.sdkRoot });
  const runner = options.runner ?? createInstallRunner(config);
  const promise = runQueue(queue, {
    ...options,
    runner,
    emit,
    signal: controller.signal,
  })
    .catch((error) => {
      // 后台任务不能把宿主进程带崩：异常记进队列终态就够
      queue.items.forEach((item) => {
        if (item.status === 'running') {
          item.status = 'failed';
          item.error = String(error?.message ?? error);
        }
      });
      markFinished(queue, 'failed');
      try {
        saveQueue(queue);
      } catch {
        /* ignore */
      }
      emit({ type: 'package_failed', error: String(error?.message ?? error) });
      emit(overall(queue));
      return queue;
    })
    .finally(() => {
      activeJobs.delete(key);
      external?.removeEventListener?.('abort', onExternalAbort);
    });

  return { started: true, running: true, queue, promise };
}

/**
 * 队列主循环：逐包调度、重试、取消、落盘。
 * 入参 queue 已由 startInstall 建好并置为 running。
 */
async function runQueue(queue, options) {
  const { config, signal, emit, runner } = options;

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

    // 设备侧包（输入法）没有在线设备就装不了：跳过并保持 pending，
    // 判失败会把前面装好的结果一起拖成 failed，用户还得整批重来
    if (item.package === ADBKEYBOARD_PACKAGE && typeof runner.hasOnlineDevice === 'function') {
      const online = await runner.hasOnlineDevice().catch(() => false);
      if (!online) {
        emit({ type: 'package_skipped', package: item.package, reason: '没有在线设备，先跳过' });
        continue;
      }
    }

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
        // 走到这里说明三级退路都空了：把现场信息带上，别让用户只看到一句无解的话
        const sdkmanagerPath = freshSdkmanager(config);
        return blockQueue(queue, {
          code: 'E_SDK_BUILD_TOOLS_UNKNOWN',
          message: '无法确定可安装的 Build-Tools 版本',
          hint: `sdkmanager: ${sdkmanagerPath ?? '未找到'}；本机已装 build-tools: ${localBuildToolsVersion(config.sdkRoot) ?? '无'}；可在 Android Studio SDK Manager 装任意稳定版后重试`,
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

    // sdkmanager 在 Windows 上偶发「下载完退出 0 却没解压落地」—— 多半是网络抖动
    // 或安全软件拦了一把。给自己一次自动重试：sdkmanager 会把半截包留在
    // `<sdk>/.temp` 里，重试是续传而不是从零再下一遍，代价很小；
    // 人工点重试则要多等一次下载 + 重新走完整队列。
    for (let round = 0; round < MAX_INSTALL_ATTEMPTS; round += 1) {
      if (round > 0) {
        emit({ type: 'output', package: item.package, line: `第 ${round + 1} 次尝试（上次：${error || '未知原因'}）` });
        item.attempts = Number(item.attempts || 0) + 1;
        item.error = null;
        item.progress = 0;
        saveQueue(queue);
      }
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
      if (ok || cancelled) break;
    }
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
    markFinished(queue, 'failed');
    saveQueue(queue);
    emit({ type: 'package_failed', package: item.package, error: item.error, tail });
    emit(overall(queue));
    return queue;
  }

  markFinished(queue, 'done');
  saveQueue(queue);
  return queue;
}

/**
 * 按计划跑一遍安装队列（等装完才 resolve；单测与内部调用用）。
 * 需要「立即返回、后台继续」的入口请用 {@link startInstall}。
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
  return startInstall(plan, options).promise;
}
