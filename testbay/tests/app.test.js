/**
 * APK / 应用 / 文件工具测试。
 *
 * 纯函数（badging 解析、component 拼装）直接断言；
 * 依赖外部命令的部分用假 adb / 假 aapt（.bat 按参数分支），不碰真机。
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { setStateDir } from '../main/core/state.js';
import { apkInstall, apkInspect, parseBadging } from '../main/tools/apk.js';
import { appLaunch, buildComponent } from '../main/tools/app.js';
import { filePull, filePush } from '../main/tools/file.js';

const isWin = process.platform === 'win32';
const SERIAL = 'emulator-5554';

const BADGING = [
  "package: name='com.demo.app' versionCode='1024' versionName='1.0.24' platformBuildVersionName='14'",
  'sdkVersion:\'31\'',
  "targetSdkVersion:'34'",
  "application-label:'DemoApp'",
  "application-label-zh-CN:'DemoApp'",
  "launchable-activity: name='com.demo.app.MainActivity'  label='' icon=''",
  "native-code: 'arm64-v8a' 'armeabi-v7a'",
].join('\n');

/**
 * 生成一只按参数分支输出的假命令。
 * @param {Array<{match: string, lines: string[], after?: string}>} branches
 * @param {string} dir
 * @param {string} name
 */
function writeFakeTool(branches, dir, name) {
  if (!isWin) {
    const script = ['#!/bin/sh', ...branches.flatMap((b) => [
      `case "$*" in *"${b.match}"*)`,
      ...b.lines.map((line) => `  echo "${line.replace(/"/g, '\\"')}"`),
      ...(b.after ? [`  ${b.after}`] : []),
      '  exit 0 ;;',
      'esac',
    ]), 'echo OK', 'exit 0'].join('\n');
    const file = path.join(dir, name);
    fs.writeFileSync(file, `${script}\n`, 'utf8');
    fs.chmodSync(file, 0o755);
    return file;
  }
  const lines = ['@echo off'];
  branches.forEach((branch, index) => {
    lines.push(`echo %* | findstr /C:"${branch.match}" >nul`);
    lines.push(`if not errorlevel 1 goto B${index}`);
  });
  lines.push('echo OK', 'exit /b 0');
  branches.forEach((branch, index) => {
    lines.push(`:B${index}`);
    branch.lines.forEach((line) => lines.push(`echo ${line}`));
    if (branch.after) lines.push(branch.after);
    lines.push('exit /b 0');
  });
  const file = path.join(dir, `${name}.bat`);
  fs.writeFileSync(file, `${lines.join('\r\n')}\r\n`, 'utf8');
  return file;
}

function makeEnv(options = {}) {
  const {
    badging = BADGING,
    deviceSdk = '31',
    deviceAbis = 'x86_64,arm64-v8a',
    installOutput = 'Success',
    pullTo = null,
  } = options;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'testbay-app-'));
  const adb = writeFakeTool([
    { match: 'devices -l', lines: ['List of devices attached', `${SERIAL}          device product:sdk model:sdk transport_id:1`] },
    { match: 'ro.build.version.sdk', lines: [deviceSdk] },
    { match: 'ro.product.cpu.abilist', lines: [deviceAbis] },
    { match: 'install', lines: [installOutput] },
    { match: 'am start', lines: ['Starting: Intent { cmp=com.demo.app/.MainActivity }', 'Status: ok'] },
    { match: 'monkey', lines: ['Events injected: 1'] },
    { match: 'push', lines: ['1 file pushed'] },
    { match: 'pull', lines: ['1 file pulled'], after: pullTo ? `copy /y nul "${pullTo}" >nul` : undefined },
    { match: 'ro.build.version.sdk', lines: [deviceSdk] },
  ], dir, 'adb');

  const aapt = writeFakeTool([
    { match: 'dump badging', lines: badging.split('\n') },
  ], dir, 'aapt');

  return {
    dir,
    adb,
    aapt,
    config: {
      adb,
      aapt,
      emulator: path.join(dir, 'emulator.exe'),
      sdkRoot: dir,
      sdkmanager: null,
      java: null,
      javaHome: null,
      avdHome: path.join(dir, 'avd'),
      defaultAvd: 'mvp_test',
      defaultSerial: SERIAL,
      adbKeyboardPackage: 'com.android.adbkeyboard',
      adbKeyboardIme: 'com.android.adbkeyboard/.AdbIME',
      emulatorEnv: () => ({ ...process.env }),
    },
  };
}

function useTempState(tag) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `testbay-state-${tag}-`));
  setStateDir(dir);
  return dir;
}

/** 造一个占位 APK 文件（只校验扩展名与存在性，不读内容） */
function makeApk(dir, name = 'demo.apk') {
  const file = path.join(dir, name);
  fs.writeFileSync(file, 'PK\u0003\u0004fake-apk', 'binary');
  return file;
}

test('parseBadging 解析包名/版本/minSdk/ABI/启动页', () => {
  const info = parseBadging(BADGING);
  assert.equal(info.package, 'com.demo.app');
  assert.equal(info.version_code, '1024');
  assert.equal(info.version_name, '1.0.24');
  assert.equal(info.min_sdk, 31);
  assert.equal(info.target_sdk, 34);
  assert.deepEqual(info.abis, ['arm64-v8a', 'armeabi-v7a']);
  assert.equal(info.label, 'DemoApp');
  assert.equal(info.launchable_activity, 'com.demo.app.MainActivity');
});

test('parseBadging 缺 package 抛 E_APK_INVALID', () => {
  assert.throws(() => parseBadging('nothing here'), (error) => error.code === 'E_APK_INVALID');
});

test('buildComponent 四种拼法', () => {
  assert.equal(buildComponent('com.demo', '.MainActivity'), 'com.demo/.MainActivity');
  assert.equal(buildComponent('com.demo', 'MainActivity'), 'com.demo/.MainActivity');
  assert.equal(buildComponent('com.demo', 'com.demo.MainActivity'), 'com.demo/com.demo.MainActivity');
  assert.equal(buildComponent('com.demo', 'com.other/.Act'), 'com.other/.Act');
});

test('apkInspect 对非 APK 文件抛 E_APK_INVALID', async () => {
  useTempState('apk-bad');
  const env = makeEnv();
  const txt = path.join(env.dir, 'x.txt');
  fs.writeFileSync(txt, 'nope', 'utf8');
  await assert.rejects(
    () => apkInspect(env.config, txt),
    (error) => error.code === 'E_APK_INVALID',
  );
});

test('apkInspect 走 aapt 并补齐路径与体积', async () => {
  useTempState('apk-inspect');
  const env = makeEnv();
  const apk = makeApk(env.dir);
  const info = await apkInspect(env.config, apk);
  assert.equal(info.package, 'com.demo.app');
  assert.equal(info.apk, apk);
  assert.ok(info.size > 0);
});

test('apkInstall 在 minSdk 高于设备 API 时拦下', async () => {
  useTempState('apk-minsdk');
  const env = makeEnv({ badging: BADGING.replace("sdkVersion:'31'", "sdkVersion:'34'"), deviceSdk: '31' });
  const apk = makeApk(env.dir);
  await assert.rejects(
    () => apkInstall(env.config, { apk }),
    (error) => error.code === 'E_APK_INVALID' && /minSdk 34/.test(error.message),
  );
});

test('apkInstall ABI 不匹配只告警，仍然安装', async () => {
  useTempState('apk-abi');
  const env = makeEnv({ deviceAbis: 'x86_64' });
  const apk = makeApk(env.dir);
  const result = await apkInstall(env.config, { apk, replace: true });
  assert.equal(result.installed, true);
  assert.equal(result.replaced, true);
  assert.equal(result.serial, SERIAL);
  assert.match(result.warning, /ABI/);
});

test('apkInstall 解析失败时降级为 warning 并继续安装', async () => {
  useTempState('apk-fallback');
  const env = makeEnv({ badging: 'garbage output' });
  const apk = makeApk(env.dir);
  const result = await apkInstall(env.config, { apk });
  assert.equal(result.installed, true);
  assert.match(result.warning, /跳过预检/);
});

test('appLaunch 带 activity 走 am start 并回填完整 component', async () => {
  useTempState('launch-activity');
  const env = makeEnv();
  const result = await appLaunch(env.config, { package: 'com.demo.app', activity: '.MainActivity' });
  assert.equal(result.launched, true);
  assert.equal(result.activity, 'com.demo.app/.MainActivity');
  assert.equal(result.serial, SERIAL);
});

test('appLaunch 不带 activity 走 monkey', async () => {
  useTempState('launch-monkey');
  const env = makeEnv();
  const result = await appLaunch(env.config, { package: 'com.demo.app' });
  assert.equal(result.launched, true);
  assert.equal(result.package, 'com.demo.app');
});

test('filePush 拒绝以 - 开头的远程路径', async () => {
  useTempState('push-bad');
  const env = makeEnv();
  const local = path.join(env.dir, 'a.txt');
  fs.writeFileSync(local, 'x', 'utf8');
  await assert.rejects(
    () => filePush(env.config, { local, remote: '-rf /sdcard' }),
    (error) => /远程路径不合法/.test(error.message),
  );
});

test('filePush 上传成功返回字节数', async () => {
  useTempState('push-ok');
  const env = makeEnv();
  const local = path.join(env.dir, 'a.txt');
  fs.writeFileSync(local, 'hello', 'utf8');
  const result = await filePush(env.config, { local, remote: '/sdcard/a.txt' });
  assert.equal(result.direction, 'push');
  assert.equal(result.remote, '/sdcard/a.txt');
  assert.equal(result.bytes, 5);
});

test('filePull 本地目标是目录时拒绝', async () => {
  useTempState('pull-dir');
  const env = makeEnv();
  await assert.rejects(
    () => filePull(env.config, { remote: '/sdcard/a.txt', local: env.dir }),
    (error) => /必须是文件路径/.test(error.message),
  );
});

test('filePull 下载成功并创建父目录', async () => {
  useTempState('pull-ok');
  const target = path.join(os.tmpdir(), `testbay-pull-${Date.now()}`, 'sub', 'out.txt');
  const env = makeEnv({ pullTo: target });
  const result = await filePull(env.config, { remote: '/sdcard/out.txt', local: target });
  assert.equal(result.direction, 'pull');
  assert.equal(result.local, path.resolve(target));
  assert.ok(result.bytes >= 0);
});
