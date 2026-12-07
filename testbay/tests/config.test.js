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
  latestBuildTools,
  loadConfig,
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
