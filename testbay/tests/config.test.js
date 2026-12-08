/**
 * config 层测试：SDK/Java 探测、版本排序、配置分层与 SDK 目录持久化。
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  clearConfigCache,
  Config,
  latestBuildTools,
  loadConfig,
  resolveJava,
  resolveSdkmanager,
  saveSdkRoot,
  sdkRootFrom,
  versionKey,
} from '../main/core/config.js';
import { setStateDir } from '../main/core/state.js';

function tempDir(prefix = 'testbay-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function fakeSdk() {
  const root = tempDir('testbay-sdk-');
  fs.mkdirSync(path.join(root, 'platform-tools'), { recursive: true });
  fs.writeFileSync(path.join(root, 'platform-tools', 'adb.exe'), '');
  fs.mkdirSync(path.join(root, 'emulator'), { recursive: true });
  fs.writeFileSync(path.join(root, 'emulator', 'emulator.exe'), '');
  for (const version of ['33.0.1', '34.0.0', '30.0.2']) {
    fs.mkdirSync(path.join(root, 'build-tools', version), { recursive: true });
    fs.writeFileSync(path.join(root, 'build-tools', version, 'aapt.exe'), '');
  }
  fs.mkdirSync(path.join(root, 'cmdline-tools', 'latest', 'bin'), { recursive: true });
  fs.writeFileSync(path.join(root, 'cmdline-tools', 'latest', 'bin', 'sdkmanager.bat'), '');
  return root;
}

test('versionKey 把目录名切成可比数字数组', () => {
  assert.deepEqual(versionKey('34.0.0'), [34, 0, 0]);
  assert.deepEqual(versionKey('3.1.0-rc1'), [3, 1, 0, -1]);
  assert.deepEqual(versionKey('latest'), [-1]);
});

test('latestBuildTools 取版本号最大的 build-tools', () => {
  const root = fakeSdk();
  assert.equal(latestBuildTools(root), path.join(root, 'build-tools', '34.0.0', 'aapt.exe'));
});

test('latestBuildTools 目录缺失时返回约定路径', () => {
  const root = tempDir('testbay-empty-');
  assert.equal(latestBuildTools(root), path.join(root, 'build-tools', 'aapt.exe'));
});

test('resolveSdkmanager 优先 cmdline-tools/latest', () => {
  const root = fakeSdk();
  assert.equal(
    resolveSdkmanager(root, ''),
    path.join(root, 'cmdline-tools', 'latest', 'bin', 'sdkmanager.bat'),
  );
});

test('sdkRootFrom 显式配置优先于环境变量', () => {
  const explicit = tempDir('testbay-explicit-');
  assert.equal(sdkRootFrom({ sdk_root: explicit }), explicit);
});

test('loadConfig 合并用户层并算出各工具路径', () => {
  const root = fakeSdk();
  const state = tempDir('testbay-state-');
  setStateDir(state);
  fs.writeFileSync(path.join(state, 'config.json'), JSON.stringify({ sdk_root: root }), 'utf8');
  clearConfigCache();

  const config = loadConfig();
  assert.equal(config.sdkRoot, root);
  assert.equal(config.adb, path.join(root, 'platform-tools', 'adb.exe'));
  assert.equal(config.aapt, path.join(root, 'build-tools', '34.0.0', 'aapt.exe'));
  assert.ok(config.sdkmanager.endsWith('sdkmanager.bat'));
  assert.equal(config.defaultAvd, 'mvp_test');

  setStateDir(null);
  clearConfigCache();
});

test('saveSdkRoot 写入用户配置并保留其他键', () => {
  const state = tempDir('testbay-save-');
  const target = tempDir('testbay-target-');
  setStateDir(state);
  fs.writeFileSync(path.join(state, 'config.json'), JSON.stringify({ default_avd: 'keep_me' }), 'utf8');
  clearConfigCache();

  const saved = saveSdkRoot(target);
  assert.equal(saved, target);

  const raw = JSON.parse(fs.readFileSync(path.join(state, 'config.json'), 'utf8'));
  assert.equal(raw.sdk_root, target);
  assert.equal(raw.default_avd, 'keep_me');

  setStateDir(null);
  clearConfigCache();
});

test('saveSdkRoot 拒绝指向文件', () => {
  const state = tempDir('testbay-bad-');
  const file = path.join(state, 'not-a-dir.txt');
  fs.writeFileSync(file, 'x');
  setStateDir(state);
  clearConfigCache();

  assert.throws(() => saveSdkRoot(file), (error) => error.code === 'E_SDK_DIR_INVALID');

  setStateDir(null);
  clearConfigCache();
});

test('build-tools 晚于 config 装好时，同一个 config 的 aapt 也会跟到版本目录', () => {
  // 复现：清理过 SDK 后首次启动 → build-tools 不存在 → 安装器随后才装进去。
  // 定死路径会导致体检永远报「缺少 APK 解析工具」，且队列认定 build-tools 已装好不重试。
  const root = tempDir('testbay-late-');
  const state = tempDir('testbay-state-');
  setStateDir(state);
  fs.writeFileSync(path.join(state, 'config.json'), JSON.stringify({ sdk_root: root }), 'utf8');
  clearConfigCache();

  const config = loadConfig();
  assert.equal(config.aapt, path.join(root, 'build-tools', 'aapt.exe'));

  fs.mkdirSync(path.join(root, 'build-tools', '35.0.0'), { recursive: true });
  fs.writeFileSync(path.join(root, 'build-tools', '35.0.0', 'aapt.exe'), '');

  assert.equal(config.aapt, path.join(root, 'build-tools', '35.0.0', 'aapt.exe'));

  setStateDir(null);
  clearConfigCache();
});

test('cmdline-tools 晚于 config 装好时，同一个 config 的 sdkmanager 也会现场探测到', () => {
  const root = tempDir('testbay-late-cli-');
  const state = tempDir('testbay-state-');
  setStateDir(state);
  fs.writeFileSync(path.join(state, 'config.json'), JSON.stringify({ sdk_root: root }), 'utf8');
  clearConfigCache();

  const config = loadConfig();
  fs.mkdirSync(path.join(root, 'cmdline-tools', 'latest', 'bin'), { recursive: true });
  fs.writeFileSync(path.join(root, 'cmdline-tools', 'latest', 'bin', 'sdkmanager.bat'), '');

  assert.equal(
    config.sdkmanager,
    path.join(root, 'cmdline-tools', 'latest', 'bin', 'sdkmanager.bat'),
  );

  setStateDir(null);
  clearConfigCache();
});

test('显式配置的 aapt 仍然优先于磁盘探测', () => {
  const root = fakeSdk();
  const custom = path.join(root, 'custom', 'aapt.exe');
  fs.mkdirSync(path.dirname(custom), { recursive: true });
  fs.writeFileSync(custom, '');

  const config = new Config({
    sdkRoot: root,
    adb: '', emulator: '', aapt: custom, sdkmanager: '',
    defaultAvd: '', adbKeyboardPackage: '', adbKeyboardIme: '',
  });
  assert.equal(config.aapt, custom);
});


test('sdkmanagerEnv 打开官方逃生门绕过 JDK 版本误判', () => {
  const config = new Config({
    sdkRoot: 'D:/sdk',
    adb: '', emulator: '', aapt: '', sdkmanager: '',
    java: 'D:/Java/jdk-17/bin/java.exe',
    javaHome: 'D:/Java/jdk-17',
    defaultAvd: '', adbKeyboardPackage: '', adbKeyboardIme: '',
  });
  const env = config.sdkmanagerEnv();
  // 新版 sdkmanager.bat 按三位数比版本，17.0.5 会被误判成 17 < 170
  assert.equal(env.SKIP_JDK_VERSION_CHECK, '1');
  assert.equal(env.JAVA_HOME, 'D:/Java/jdk-17');
  assert.ok(env.PATH.startsWith(`D:/Java/jdk-17/bin${path.delimiter}`));
});

test('sdkmanagerEnv 在带括号的 JAVA_HOME 上删掉它，只靠 PATH 找 java', () => {
  const config = new Config({
    sdkRoot: 'D:/sdk',
    adb: '', emulator: '', aapt: '', sdkmanager: '',
    java: 'C:/Program Files (x86)/Java/jdk-17/bin/java.exe',
    javaHome: 'C:/Program Files (x86)/Java/jdk-17',
    defaultAvd: '', adbKeyboardPackage: '', adbKeyboardIme: '',
  });
  const env = config.sdkmanagerEnv();
  assert.equal(env.JAVA_HOME, undefined);
  assert.equal(env.SKIP_JDK_VERSION_CHECK, '1');
  assert.ok(env.PATH.startsWith(`C:/Program Files (x86)/Java/jdk-17/bin${path.delimiter}`));
});

/** 在状态目录里造一份「装好的」JRE */
function fakeBundledJre(state) {
  const home = path.join(state, 'jre');
  fs.mkdirSync(path.join(home, 'bin'), { recursive: true });
  const exe = path.join(home, 'bin', process.platform === 'win32' ? 'java.exe' : 'java');
  fs.writeFileSync(exe, '');
  fs.writeFileSync(path.join(home, 'release'), 'JAVA_VERSION="17"');
  return { home, exe };
}

test('掌测舱自装的 JRE 排在 Android Studio / JAVA_HOME 之前被认出来', () => {
  const state = tempDir('testbay-jre-home-');
  const { home, exe } = fakeBundledJre(state);
  setStateDir(state);

  const found = resolveJava({});
  assert.equal(found.java, exe);
  assert.equal(found.javaHome, home);

  setStateDir(null);
});

test('config 建于装 JRE 之前时，sdkmanagerEnv 会现场探测到新装的 JRE', () => {
  // 这条是干净机的关键路径：config 是安装开始前 loadConfig 出来的（java=null），
  // 装完 JRE 后同一个 config 对象还得能起 sdkmanager，否则第二个包必失败。
  const state = tempDir('testbay-jre-live-');
  setStateDir(state);
  const config = new Config({
    sdkRoot: state,
    adb: '', emulator: '', aapt: '', sdkmanager: '',
    java: null,
    javaHome: null,
    defaultAvd: '', adbKeyboardPackage: '', adbKeyboardIme: '',
  });
  assert.equal(config.java, null);

  const { home } = fakeBundledJre(state);

  const env = config.sdkmanagerEnv();
  assert.ok(env.PATH.startsWith(`${path.join(home, 'bin')}${path.delimiter}`));
  assert.equal(env.SKIP_JDK_VERSION_CHECK, '1');

  setStateDir(null);
});
