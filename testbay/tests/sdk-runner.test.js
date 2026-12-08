/**
 * 真实安装 runner 测试。
 *
 * 全部离线：下载、仓库解析、校验、sdkmanager 调用都通过 `createInstallRunner`
 * 的第二个参数注入假的实现，只有 zip 解压和文件落位用真的——
 * 那两步正是最容易写错的地方，必须真跑。
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { createInstallRunner } from '../main/tools/sdk-install.js';
import { setStateDir } from '../main/core/state.js';
import { makeZip } from './fixtures/zip.js';

function tempSdk() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'testbay-runner-'));
}

function makeConfig(dir) {
  return {
    sdkRoot: dir,
    sdkmanager: null,
    raw: {},
    adbKeyboardIme: 'com.android.adbkeyboard/.AdbIME',
    sdkmanagerEnv: () => ({ ...process.env }),
  };
}

const CMDLINE_ZIP = makeZip([
  { name: 'cmdline-tools/bin/sdkmanager.bat', content: Buffer.from('@echo off\r\n'), method: 0 },
  { name: 'cmdline-tools/bin/avdmanager.bat', content: Buffer.from('@echo off\r\n'), method: 0 },
  { name: 'cmdline-tools/lib/sdkmanager-classpath.jar', content: Buffer.from('jar-bytes'), method: 8 },
]);

const JRE_ZIP = makeZip([
  { name: 'jdk-17.0.13+11-jre/bin/java.exe', content: Buffer.from('stub-java'), method: 0 },
  { name: 'jdk-17.0.13+11-jre/release', content: Buffer.from('JAVA_VERSION="17"'), method: 8 },
]);

/** 默认注入：仓库 XML 固定、下载就写一份合法 zip、校验恒过 */
function baseOverrides(extra = {}) {
  return {
    fetchRepositoryXml: async () => '<sdk:sdk-repository/>',
    parseCmdlineToolsArchive: () => ({
      url: 'https://dl.google.com/android/repository/cmdline-tools.zip',
      kind: 'sha1',
      checksum: 'abc',
      version: '19.0.0',
    }),
    downloadFile: async (url, dest) => {
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, CMDLINE_ZIP);
      return { path: dest, bytes: CMDLINE_ZIP.length, total: CMDLINE_ZIP.length };
    },
    verifyChecksum: async () => 'abc',
    ...extra,
  };
}

test('installOne(cmdline-tools) 完成自举并清掉临时包', async () => {
  const dir = tempSdk();
  const runner = createInstallRunner(makeConfig(dir), baseOverrides());

  const result = await runner.installOne('cmdline-tools', {});
  assert.equal(result.ok, true);
  assert.equal(fs.existsSync(path.join(dir, 'cmdline-tools', 'latest', 'bin', 'sdkmanager.bat')), true);
  assert.equal(fs.existsSync(path.join(dir, 'cmdline-tools', 'latest', 'lib', 'sdkmanager-classpath.jar')), true);
  assert.equal(fs.existsSync(path.join(dir, '.tmp', 'sdk-cmdline-tools.zip')), false, '下载的 zip 要清掉');
});

test('installOne(jre) 走专线把 JRE 装进状态目录，不碰 sdkmanager', async () => {
  const dir = tempSdk();
  const state = fs.mkdtempSync(path.join(os.tmpdir(), 'testbay-runner-state-'));
  setStateDir(state);
  try {
    const runner = createInstallRunner(makeConfig(dir), baseOverrides({
      resolveArchive: async () => ({
        url: 'https://example.invalid/jre.zip',
        checksum: 'abc',
        kind: 'sha256',
        name: 'jre.zip',
      }),
      downloadFile: async (url, dest) => {
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.writeFileSync(dest, JRE_ZIP);
        return { path: dest, bytes: JRE_ZIP.length, total: JRE_ZIP.length };
      },
    }));

    const result = await runner.installOne('jre', {});
    assert.equal(result.ok, true);
    const javaRel = process.platform === 'win32' ? 'bin/java.exe' : 'bin/java';
    assert.equal(fs.existsSync(path.join(state, 'jre', ...javaRel.split('/'))), true);
    // JRE 不该被塞进 SDK 目录
    assert.equal(fs.existsSync(path.join(dir, 'jre')), false);
  } finally {
    setStateDir(null);
  }
});

test('目标目录已存在时不覆盖', async () => {
  const dir = tempSdk();
  fs.mkdirSync(path.join(dir, 'cmdline-tools', 'latest'), { recursive: true });
  const runner = createInstallRunner(makeConfig(dir), baseOverrides());

  await assert.rejects(
    () => runner.installOne('cmdline-tools', {}),
    (error) => {
      assert.equal(error.code, 'E_SDK_CMDLINE_EXISTS');
      return true;
    },
  );
});

test('压缩包里没有 sdkmanager.bat 时报 E_SDK_ARCHIVE_INVALID', async () => {
  const dir = tempSdk();
  const badZip = makeZip([{ name: 'cmdline-tools/README.txt', content: Buffer.from('x'), method: 0 }]);
  const runner = createInstallRunner(makeConfig(dir), baseOverrides({
    downloadFile: async (url, dest) => {
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, badZip);
      return { path: dest, bytes: badZip.length, total: badZip.length };
    },
  }));

  await assert.rejects(
    () => runner.installOne('cmdline-tools', {}),
    (error) => {
      assert.equal(error.code, 'E_SDK_ARCHIVE_INVALID');
      return true;
    },
  );
});

test('普通包走 sdkmanager，输出与百分比都转成事件', async () => {
  const dir = tempSdk();
  const events = [];
  let seenArgs = null;
  const runner = createInstallRunner(makeConfig(dir), baseOverrides({
    sdkmanager: () => 'C:/fake/sdkmanager.bat',
    runStream: async (exe, args, options) => {
      seenArgs = args;
      // 真装会在 SDK 目录里落 platform-tools；退出码 0 之后还要过这道验真
      fs.mkdirSync(path.join(dir, 'platform-tools'), { recursive: true });
      options.onLine('[====    ] 45% Unzipping... platform-tools');
      options.onLine('done');
      return { code: 0, tail: ['done'], cancelled: false };
    },
  }));

  const result = await runner.installOne('platform-tools', { onEvent: (event) => events.push(event) });
  assert.equal(result.ok, true);
  assert.equal(seenArgs[0], `--sdk_root=${dir}`);
  assert.deepEqual(seenArgs.slice(1), ['--install', 'platform-tools']);
  assert.ok(events.some((event) => event.type === 'output' && event.line === 'done'));
  assert.ok(events.some((event) => event.type === 'package_progress' && event.percent === 45));
});

test('sdkmanager 缺失时安装返回失败而不是崩', async () => {
  const dir = tempSdk();
  const runner = createInstallRunner(makeConfig(dir), baseOverrides({ sdkmanager: () => null }));
  const result = await runner.installOne('platform-tools', {});
  assert.equal(result.ok, false);
  assert.match(result.error, /sdkmanager/);
});

test('acceptLicenses 找不到 sdkmanager 时抛 E_SDKMANAGER_MISSING', async () => {
  const dir = tempSdk();
  const runner = createInstallRunner(makeConfig(dir), baseOverrides({ sdkmanager: () => null }));
  await assert.rejects(
    () => runner.acceptLicenses(),
    (error) => {
      assert.equal(error.code, 'E_SDKMANAGER_MISSING');
      return true;
    },
  );
});

test('acceptLicenses 用 --licenses 并喂 y', async () => {
  const dir = tempSdk();
  let captured = null;
  const runner = createInstallRunner(makeConfig(dir), baseOverrides({
    sdkmanager: () => 'C:/fake/sdkmanager.bat',
    runTool: async (exe, args, options) => {
      captured = { exe, args, options };
      return { code: 0, stdout: 'All SDK package licenses accepted.', stderr: '' };
    },
  }));

  await runner.acceptLicenses();
  // 许可要落到目标 SDK：不带 --sdk_root 会写进别的目录，装到一半又读不到
  assert.deepEqual(captured.args, [`--sdk_root=${dir}`, '--licenses']);
  assert.ok(captured.args.includes('--licenses'));
  assert.ok(captured.options.inputText.split('\n').filter(Boolean).every((line) => line === 'y'));
  assert.ok(captured.options.inputText.split('\n').filter(Boolean).length >= 10);
});

test('acceptLicenses 失败时抛 E_SDK_LICENSE_FAILED 并带上最后一行', async () => {
  const dir = tempSdk();
  const runner = createInstallRunner(makeConfig(dir), baseOverrides({
    sdkmanager: () => 'C:/fake/sdkmanager.bat',
    runTool: async () => ({ code: 1, stdout: '', stderr: 'java.lang.UnsupportedClassVersionError' }),
  }));

  await assert.rejects(
    () => runner.acceptLicenses(),
    (error) => {
      assert.equal(error.code, 'E_SDK_LICENSE_FAILED');
      assert.match(error.hint ?? '', /UnsupportedClassVersionError/);
      return true;
    },
  );
});

test('adbkeyboard 走 adb install 再注册 IME', async () => {
  const dir = tempSdk();
  const calls = [];
  const runner = createInstallRunner(makeConfig(dir), baseOverrides({
    resolveSerial: async () => 'emulator-5554',
    adbWrite: async (_config, _serial, args) => {
      calls.push(args.join(' '));
      if (args[0] === 'install') return { code: 0, stdout: 'Success', stderr: '' };
      return { code: 0, stdout: '', stderr: '' };
    },
  }));

  const result = await runner.installOne('adbkeyboard', {});
  assert.equal(result.ok, true);
  assert.equal(result.serial, 'emulator-5554');
  assert.ok(calls[0].startsWith('install -r '), `第一条应是 install，实际 ${calls[0]}`);
  assert.equal(calls[1], 'shell ime enable com.android.adbkeyboard/.AdbIME');
});

test('adb install 没返回 Success 时算失败', async () => {
  const dir = tempSdk();
  const runner = createInstallRunner(makeConfig(dir), baseOverrides({
    resolveSerial: async () => 'emulator-5554',
    adbWrite: async () => ({ code: 1, stdout: '', stderr: 'Failure [INSTALL_FAILED_ALREADY_EXISTS]' }),
  }));

  const result = await runner.installOne('adbkeyboard', {});
  assert.equal(result.ok, false);
  assert.match(result.error, /INSTALL_FAILED/);
});

test('resolveBuildTools 拿不到仓库版本时回退本地已装版本', async () => {
  const dir = tempSdk();
  fs.mkdirSync(path.join(dir, 'build-tools', '33.0.1'), { recursive: true });
  const runner = createInstallRunner(makeConfig(dir), baseOverrides({
    listedBuildTools: async () => null,
  }));
  assert.equal(await runner.resolveBuildTools(), '33.0.1');
});

test('resolveBuildTools 仓库和本地都没有时用内置兜底版，绝不返回 null', async () => {
  // 这就是智爷那次卡死的路径：`sdkmanager --list` 没结果 → 以前直接 blocked
  const dir = tempSdk();
  const runner = createInstallRunner(makeConfig(dir), baseOverrides({
    listedBuildTools: async () => null,
  }));
  assert.equal(await runner.resolveBuildTools(), '34.0.0');
});

test('resolveBuildTools 优先用仓库给的版本', async () => {
  const dir = tempSdk();
  fs.mkdirSync(path.join(dir, 'build-tools', '30.0.3'), { recursive: true });
  const runner = createInstallRunner(makeConfig(dir), baseOverrides({
    listedBuildTools: async () => '34.0.0',
  }));
  assert.equal(await runner.resolveBuildTools(), '34.0.0');
});
