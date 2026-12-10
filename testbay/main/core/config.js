/**
 * 掌测舱配置层（JS 版）。
 *
 * 与 Python `core/config.py` 逐条对齐：
 *   - 三层优先级：包内默认 < 用户状态目录 < （Python 版的 EXE 旁覆盖，Electron 版取消）
 *   - SDK 根目录：显式配置 > ANDROID_HOME > ANDROID_SDK_ROOT > 常见安装位置
 *   - SDK 组件探测顺序：latest > 版本号降序 > tools/bin > PATH
 *   - Java：显式 java > java_home > Android Studio JBR > JAVA_HOME > PATH
 *
 * 不依赖 electron，便于纯 Node 单测。
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { TestBayError } from './errors.js';
import { jreDir, readJsonStrict, stateDir, writeJsonAtomic } from './state.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
/** 包内默认配置，内容与 Python `core/config.json` 一致 */
export const DEFAULT_CONFIG_PATH = path.join(HERE, 'config.default.json');

const DEFAULT_RAW = {
  sdk_root: '',
  adb: '',
  emulator: '',
  aapt: '',
  sdkmanager: '',
  java: '',
  java_home: '',
  avd_home: '',
  default_avd: 'mvp_test',
  default_serial: 'emulator-5554',
  adb_keyboard_package: 'com.android.adbkeyboard',
  adb_keyboard_ime: 'com.android.adbkeyboard/.AdbIME',
};

/**
 * 配置对象。字段名用 camelCase，语义与 Python dataclass 一一对应。
 */
export class Config {
  constructor(fields) {
    this.sdkRoot = fields.sdkRoot;
    this.adb = fields.adb;
    this.emulator = fields.emulator;
    /** @type {string | null} 显式配置的 aapt；为空则按磁盘现状实时解析 */
    this._explicitAapt = fields.aapt || null;
    /** @type {string | null} 显式配置的 sdkmanager；为空则按磁盘现状实时解析 */
    this._explicitSdkmanager = fields.sdkmanager || null;
    /** @type {string | null} */
    this.java = fields.java ?? null;
    /** @type {string | null} */
    this.javaHome = fields.javaHome ?? null;
    /** @type {string | null} */
    this.avdHome = fields.avdHome ?? null;
    this.defaultAvd = fields.defaultAvd;
    /** @type {string | null} */
    this.defaultSerial = fields.defaultSerial ?? null;
    this.adbKeyboardPackage = fields.adbKeyboardPackage;
    this.adbKeyboardIme = fields.adbKeyboardIme;
    /** @type {Record<string, string>} */
    this.raw = fields.raw ?? {};
  }

  /**
   * APK 解析工具：最新 build-tools 下的 aapt.exe。
   *
   * **不能在建 config 时算一次就定死。** 清理过 SDK 后首次启动时 build-tools 目录
   * 还不存在，`latestBuildTools()` 只能给出 `<sdk>/build-tools/aapt.exe` 这个约定
   * 路径；随后安装器把包落到 `<sdk>/build-tools/<版本>/aapt.exe`，缓存里的旧路径
   * 永远指不到文件 —— 表现就是「build-tools 明明装好了，体检却一直说缺少 APK 解析
   * 工具」，而队列以磁盘为真相认它 done，于是既不重装也修不好。每次访问都重新解析
   * 才跟得上磁盘变化（读两个目录，代价可以忽略）。显式配置仍然优先。
   * @returns {string}
   */
  get aapt() {
    return existingPath(this._explicitAapt) || latestBuildTools(this.sdkRoot);
  }

  set aapt(value) {
    this._explicitAapt = value || null;
  }

  /**
   * SDK 命令行工具：同理，cmdline-tools 可能正是本次安装才装进去的。
   * @returns {string | null}
   */
  get sdkmanager() {
    return resolveSdkmanager(this.sdkRoot, this._explicitSdkmanager);
  }

  set sdkmanager(value) {
    this._explicitSdkmanager = value || null;
  }

  /** 模拟器 / 一般 adb 命令的环境变量（对齐 `emulator_env()`） */
  emulatorEnv() {
    /** @type {Record<string, string>} */
    const env = { ...process.env };
    env.ANDROID_SDK_ROOT = this.sdkRoot;
    env.ANDROID_HOME = this.sdkRoot;
    if (this.avdHome) env.ANDROID_AVD_HOME = this.avdHome;
    if (this.javaHome) env.JAVA_HOME = this.javaHome;
    return env;
  }

  /**
   * sdkmanager 专用环境。
   *
   * 两个坑（Python 版只踩到第一个）：
   *   1. 19.0 版 sdkmanager.bat 解析带括号的 JAVA_HOME 会炸，所以带括号时删掉 JAVA_HOME、
   *      改用 PATH 前插 java/bin 让 bat 自己找到 java。
   *   2. 新版 bat 的版本检查按三位数比（`170` 代表 17.0），但 `java -version` 给出的
   *      `"17.0.5"` 在部分机器上只解析出 `17` → 小于 170 → 误报
   *      "Java version 17 or higher is required"，连 `--list` 都跑不了。
   *      这是 bat 的误判不是 JDK 真不对（本机两个 java 都是 17.0.5），
   *      官方逃生门就是 `SKIP_JDK_VERSION_CHECK`，这里主动打开。
   */
  sdkmanagerEnv() {
    const env = this.emulatorEnv();
    // 自装 JRE 可能是本次安装才落地的，config 里的 java 还停在构造时的 null。
    // 现场再探一次（命中不到才 spawn `where java`，代价可忽略），
    // 否则装完 JRE 的下一个包仍然起不来 sdkmanager。
    const live = this.java
      ? { java: this.java, javaHome: this.javaHome }
      : resolveJava(this.raw);
    const javaBin = live.java ? path.dirname(live.java) : (live.javaHome ? path.join(live.javaHome, 'bin') : null);
    if (javaBin) env.PATH = `${javaBin}${path.delimiter}${env.PATH ?? ''}`;
    if (live.javaHome && /[()]/.test(live.javaHome)) delete env.JAVA_HOME;
    env.SKIP_JDK_VERSION_CHECK = '1';
    return env;
  }
}

/** 展开 `~` / `%VAR%` / `$VAR`（对齐 `os.path.expandvars` + `expanduser`） */
export function expandPath(value) {
  if (typeof value !== 'string' || !value) throw new Error('missing path');
  let text = value
    .replace(/%([^%\s]+)%/g, (match, name) => process.env[name] ?? match)
    .replace(/\$\{([^}]+)\}/g, (match, name) => process.env[name] ?? match)
    .replace(/\$([A-Za-z_][A-Za-z0-9_]*)/g, (match, name) => process.env[name] ?? match);
  if (text === '~') text = os.homedir();
  else if (text.startsWith('~/') || text.startsWith('~\\')) text = path.join(os.homedir(), text.slice(2));
  return path.resolve(text);
}

function isFile(target) {
  try {
    return fs.statSync(target).isFile();
  } catch {
    return false;
  }
}

function isDir(target) {
  try {
    return fs.statSync(target).isDirectory();
  } catch {
    return false;
  }
}

function existingPath(value) {
  if (!value || typeof value !== 'string') return null;
  const target = expandPath(value);
  return isFile(target) ? target : null;
}

function existingDir(value) {
  if (!value || typeof value !== 'string') return null;
  const target = expandPath(value);
  return isDir(target) ? target : null;
}

/** 版本目录比较：按 `-` 与 `.` 切段，数字段取数值、非数字段记 -1，先比公共长度再比长度 */
export function versionKey(name) {
  return String(name)
    .replace(/-/g, '.')
    .split('.')
    .map((token) => (/^\d+$/.test(token) ? Number(token) : -1));
}

function compareVersionKey(a, b) {
  const common = Math.min(a.length, b.length);
  for (let i = 0; i < common; i += 1) {
    if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
  }
  if (a.length === b.length) return 0;
  return a.length < b.length ? -1 : 1;
}

/** 版本目录降序（对齐 Python `sorted(..., key=_version_key, reverse=True)`） */
function sortByVersionDesc(entries) {
  return [...entries].sort((left, right) => -compareVersionKey(versionKey(left.name), versionKey(right.name)));
}

function listSubdirs(folder) {
  try {
    return fs.readdirSync(folder, { withFileTypes: true }).filter((entry) => entry.isDirectory());
  } catch {
    return [];
  }
}

/** 最新 build-tools 下的 aapt.exe；目录不存在时仍返回约定路径 */
export function latestBuildTools(sdkRoot) {
  const folder = path.join(sdkRoot, 'build-tools');
  const versions = sortByVersionDesc(listSubdirs(folder));
  if (versions.length) return path.join(folder, versions[0].name, 'aapt.exe');
  return path.join(folder, 'aapt.exe');
}

/** SDK 根目录：显式配置 > 环境变量 > 常见安装位置（允许指向尚未创建的目录） */
export function sdkRootFrom(raw) {
  if (raw.sdk_root) return expandPath(raw.sdk_root);
  for (const key of ['ANDROID_HOME', 'ANDROID_SDK_ROOT']) {
    const value = process.env[key];
    if (value) return path.resolve(value);
  }
  const base = process.env.LOCALAPPDATA;
  /** @type {string[]} */
  const candidates = base ? [path.join(base, 'Android', 'Sdk')] : [];
  candidates.push(path.join(os.homedir(), 'AppData', 'Local', 'Android', 'Sdk'));
  for (const candidate of candidates) {
    if (isDir(candidate)) return candidate;
  }
  return candidates[0];
}

/** sdkmanager.bat 定位（对齐 `_sdkmanager`） */
export function resolveSdkmanager(sdkRoot, explicit) {
  const configured = existingPath(explicit);
  if (configured) return configured;
  /** @type {string[]} */
  const candidates = [path.join(sdkRoot, 'cmdline-tools', 'latest', 'bin', 'sdkmanager.bat')];
  const tools = path.join(sdkRoot, 'cmdline-tools');
  const versions = sortByVersionDesc(listSubdirs(tools).filter((entry) => entry.name !== 'latest'));
  for (const version of versions) candidates.push(path.join(tools, version.name, 'bin', 'sdkmanager.bat'));
  candidates.push(path.join(sdkRoot, 'tools', 'bin', 'sdkmanager.bat'));
  for (const candidate of candidates) {
    if (isFile(candidate)) return candidate;
  }
  return which('sdkmanager');
}

/** PATH 查找（对齐 `shutil.which`，Windows 按 PATHEXT 补扩展名） */
export function which(command) {
  const exts = process.platform === 'win32'
    ? (process.env.PATHEXT || '.COM;.EXE;.BAT;.CMD').split(';').filter(Boolean)
    : [''];
  const dirs = String(process.env.PATH ?? '').split(path.delimiter).filter(Boolean);
  for (const dir of dirs) {
    for (const ext of exts) {
      const candidate = path.join(dir, command + ext.toLowerCase());
      if (isFile(candidate)) return candidate;
      const upper = path.join(dir, command + ext.toUpperCase());
      if (upper !== candidate && isFile(upper)) return upper;
    }
    // 无扩展名但可直接执行的情况（Linux/macOS）
    const plain = path.join(dir, command);
    if (isFile(plain)) return plain;
  }
  return null;
}

function javaExe(home) {
  const candidate = path.join(home, 'bin', process.platform === 'win32' ? 'java.exe' : 'java');
  // Python 版要求 release 文件存在，用来排除残缺 JRE
  if (isFile(candidate) && isFile(path.join(home, 'release'))) return candidate;
  return null;
}

function javaHomeOf(java) {
  const home = path.dirname(path.dirname(java));
  const exe = javaExe(home);
  return exe && path.resolve(exe) === path.resolve(java) ? home : null;
}

/**
 * Java 定位：显式 java > 显式 java_home > 掌测舱自装 JRE > Android Studio JBR > JAVA_HOME > PATH。
 * Electron 版没有包内 JRE，自装的那份落在状态目录（见 `tools/jre.js`）。
 * @returns {{java: string | null, javaHome: string | null}}
 */
export function resolveJava(raw) {
  const explicit = existingPath(raw.java);
  if (explicit) return { java: explicit, javaHome: javaHomeOf(explicit) };

  const programFiles = process.env.ProgramFiles || 'C:\\Program Files';
  const localAppData = process.env.LOCALAPPDATA;
  /** @type {string[]} */
  const homes = [];
  if (raw.java_home) homes.push(expandPath(raw.java_home));
  // 掌测舱自己装的那份排在 IDE 之前：它随本程序一起管理，版本可控
  homes.push(jreDir());
  homes.push(path.join(programFiles, 'Android', 'Android Studio', 'jbr'));
  if (localAppData) homes.push(path.join(localAppData, 'Programs', 'Android Studio', 'jbr'));
  if (process.env.JAVA_HOME) homes.push(path.resolve(process.env.JAVA_HOME));

  for (const home of homes) {
    const java = javaExe(home);
    if (java) return { java, javaHome: home };
  }
  const found = which('java');
  if (found) return { java: found, javaHome: javaHomeOf(found) };
  return { java: null, javaHome: null };
}

/** 配置分层：包内默认 < 用户状态目录 */
export function configLayers() {
  return [DEFAULT_CONFIG_PATH, path.join(stateDir(), 'config.json')];
}

/** @type {Config | null} */
let cachedConfig = null;

/** 清缓存（保存 SDK 目录、改配置后必须调用，等价 Python `cache_clear`） */
export function clearConfigCache() {
  cachedConfig = null;
}

/**
 * 读取并合并配置。任一层 JSON 非法时抛 E_ENV_MISSING（与 Python 行为一致）。
 * @param {{fresh?: boolean}} [options]
 */
export function loadConfig(options = {}) {
  if (cachedConfig && !options.fresh) return cachedConfig;
  try {
    /** @type {Record<string, any>} */
    const raw = { ...DEFAULT_RAW };
    for (const layer of configLayers()) {
      const data = readJsonStrict(layer);
      for (const [key, value] of Object.entries(data)) {
        if (value !== null && value !== undefined) raw[key] = value;
      }
    }

    const sdkRoot = sdkRootFrom(raw);
    const { java, javaHome } = resolveJava(raw);
    const adb = existingPath(raw.adb) || path.join(sdkRoot, 'platform-tools', 'adb.exe');
    const emulator = existingPath(raw.emulator) || path.join(sdkRoot, 'emulator', 'emulator.exe');
    const avdHome = existingDir(raw.avd_home)
      || existingDir(process.env.ANDROID_AVD_HOME)
      || path.join(os.homedir(), '.android', 'avd');

    cachedConfig = new Config({
      sdkRoot,
      adb,
      emulator,
      // aapt / sdkmanager 只透传**显式配置**，没配就交给 Config 的 getter 实时解析：
      // 这两个组件的真实路径依赖「装完才有」的版本子目录，不能在 loadConfig 时定死
      aapt: raw.aapt,
      sdkmanager: raw.sdkmanager,
      java,
      javaHome,
      avdHome,
      defaultAvd: raw.default_avd || 'mvp_test',
      defaultSerial: raw.default_serial || null,
      adbKeyboardPackage: raw.adb_keyboard_package || 'com.android.adbkeyboard',
      adbKeyboardIme: raw.adb_keyboard_ime || 'com.android.adbkeyboard/.AdbIME',
      raw,
    });
    return cachedConfig;
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new TestBayError(
      'E_ENV_MISSING',
      `配置文件不可用: ${path.join(stateDir(), 'config.json')}`,
      `检查用户配置或包内 config.default.json 中的绝对路径（${detail}）`,
    );
  }
}

/**
 * 写入用户级 sdk_root，保留同级其他配置；返回规范化后的绝对路径。
 * @param {string} value
 */
export function saveSdkRoot(value) {
  if (!value || typeof value !== 'string') {
    throw new TestBayError('E_SDK_DIR_INVALID', 'SDK 目录为空');
  }
  const target = path.resolve(expandPath(value));
  if (fs.existsSync(target) && !isDir(target)) {
    throw new TestBayError('E_SDK_DIR_INVALID', `SDK 目录不是文件夹: ${target}`);
  }
  const configPath = path.join(stateDir(), 'config.json');
  try {
    /** @type {Record<string, any>} */
    const raw = readJsonStrict(configPath);
    raw.sdk_root = target;
    writeJsonAtomic(configPath, raw);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new TestBayError(
      'E_SDK_CONFIG_WRITE',
      `无法写入 SDK 配置: ${configPath}`,
      `检查用户配置 JSON 是否有效，以及该目录是否有写入权限（${detail}）`,
    );
  }
  clearConfigCache();
  return target;
}
