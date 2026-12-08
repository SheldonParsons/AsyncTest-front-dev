/**
 * AVD 创建测试：名称校验、系统镜像校验、avdmanager 定位。
 *
 * 不真的跑 avdmanager —— 那会在用户机器上留下真实 AVD。这里只覆盖
 * 「参数有问题时能否给出可行动的报错」，真正的创建由手验覆盖。
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { Config } from '../main/core/config.js';
import { TestBayError } from '../main/core/errors.js';
import { createAvd, resolveAvdmanager, systemImagePackage } from '../main/tools/avd.js';

/** 建一个只有目录结构的假 SDK */
function fakeSdk({ withImages = [], withCmdlineTools = false } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cwz-sdk-'));
  for (const image of withImages) {
    fs.mkdirSync(path.join(root, 'system-images', ...image.split('/')), { recursive: true });
    fs.writeFileSync(path.join(root, 'system-images', ...image.split('/'), 'system.img'), 'x');
  }
  if (withCmdlineTools) {
    const bin = path.join(root, 'cmdline-tools', 'latest', 'bin');
    fs.mkdirSync(bin, { recursive: true });
    fs.writeFileSync(path.join(bin, process.platform === 'win32' ? 'avdmanager.bat' : 'avdmanager'), '@echo off\n');
  }
  return new Config({
    sdkRoot: root,
    adb: path.join(root, 'platform-tools', process.platform === 'win32' ? 'adb.exe' : 'adb'),
    emulator: path.join(root, 'emulator', process.platform === 'win32' ? 'emulator.exe' : 'emulator'),
    aapt: path.join(root, 'build-tools', '33.0.1', process.platform === 'win32' ? 'aapt.exe' : 'aapt'),
    sdkmanager: null,
    defaultAvd: 'mvp_test',
    adbKeyboardPackage: 'com.android.adbkeyboard',
    adbKeyboardIme: 'com.android.adbkeyboard/.AdbIME',
  });
}

test('systemImagePackage：路径转 SDK 包名', () => {
  assert.equal(
    systemImagePackage('android-31/google_apis_playstore/x86_64'),
    'system-images;android-31;google_apis_playstore;x86_64',
  );
  // 反斜杠写法也要认（用户可能从资源管理器复制路径）
  assert.equal(
    systemImagePackage('android-34\\google_apis\\x86_64'),
    'system-images;android-34;google_apis;x86_64',
  );
});

test('systemImagePackage：段数或前缀不对要报 E_SYSTEM_IMAGE_INVALID', () => {
  for (const bad of ['android-31/x86_64', 'google_apis/x86_64/arm64', '']) {
    assert.throws(
      () => systemImagePackage(bad),
      (error) => error instanceof TestBayError && error.code === 'E_SYSTEM_IMAGE_INVALID',
    );
  }
});

test('createAvd：名称为空或含非法字符时拒绝', async () => {
  const config = fakeSdk({ withImages: ['android-31/google_apis/x86_64'], withCmdlineTools: true });
  for (const name of ['', '中文名字', 'a b', 'a/b']) {
    await assert.rejects(
      () => createAvd(config, { name, system_image: 'android-31/google_apis/x86_64' }),
      (error) => error instanceof TestBayError && error.code === 'E_AVD_NAME_INVALID',
    );
  }
});

test('createAvd：系统镜像没装时报 E_SYSTEM_IMAGE_MISSING', async () => {
  const config = fakeSdk({ withImages: ['android-31/google_apis/x86_64'], withCmdlineTools: true });
  await assert.rejects(
    () => createAvd(config, { name: 'demo', system_image: 'android-34/google_apis/x86_64' }),
    (error) => error instanceof TestBayError && error.code === 'E_SYSTEM_IMAGE_MISSING',
  );
});

test('createAvd：一个镜像都没有时直接给安装指引', async () => {
  const config = fakeSdk({ withCmdlineTools: true });
  await assert.rejects(
    () => createAvd(config, { name: 'demo' }),
    (error) => error instanceof TestBayError
      && error.code === 'E_SYSTEM_IMAGE_MISSING'
      && /安装缺失组件/.test(error.hint),
  );
});

test('createAvd：缺 cmdline-tools 时报 E_AVDMANAGER_MISSING', async () => {
  const config = fakeSdk({ withImages: ['android-31/google_apis/x86_64'] });
  await assert.rejects(
    () => createAvd(config, { name: 'demo', system_image: 'android-31/google_apis/x86_64' }),
    (error) => error instanceof TestBayError && error.code === 'E_AVDMANAGER_MISSING',
  );
});

test('resolveAvdmanager：优先用 sdkmanager 同目录的 avdmanager', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cwz-sdk-'));
  const bin = path.join(root, 'cmdline-tools', '19.0', 'bin');
  fs.mkdirSync(bin, { recursive: true });
  const exe = process.platform === 'win32' ? 'avdmanager.bat' : 'avdmanager';
  fs.writeFileSync(path.join(bin, exe), '');
  // 真实 cmdline-tools 里 sdkmanager 与 avdmanager 同目录共存；Config 的 sdkmanager
  // 现在按磁盘实时解析（显式路径不存在会回退探测），造数据要跟真实布局一致
  fs.writeFileSync(path.join(bin, process.platform === 'win32' ? 'sdkmanager.bat' : 'sdkmanager'), '');
  fs.mkdirSync(path.join(root, 'cmdline-tools', 'latest', 'bin'), { recursive: true });
  fs.writeFileSync(path.join(root, 'cmdline-tools', 'latest', 'bin', exe), '');

  const config = new Config({
    sdkRoot: root,
    adb: '', emulator: '', aapt: '',
    sdkmanager: path.join(bin, process.platform === 'win32' ? 'sdkmanager.bat' : 'sdkmanager'),
    defaultAvd: 'mvp_test',
    adbKeyboardPackage: 'com.android.adbkeyboard',
    adbKeyboardIme: 'com.android.adbkeyboard/.AdbIME',
  });
  assert.equal(resolveAvdmanager(config), path.join(bin, exe));
});
