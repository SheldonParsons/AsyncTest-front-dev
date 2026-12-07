/**
 * 截图工具测试。
 *
 * 伪 adb 只能输出文本，没法伪造 PNG 二进制流，所以这里覆盖两件事：
 * 1. `pngSize` 纯函数在合法/非法数据上的行为（这是真正容易出错的解析部分）
 * 2. `captureScreen` 收到非 PNG 数据时必须明确报 `E_PNG_INVALID`，不能静默落盘
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { setStateDir } from '../main/core/state.js';
import { captureScreen, pngSize, screensDir } from '../main/tools/screen.js';

const isWin = process.platform === 'win32';
const SERIAL = 'emulator-5554';

/** 构造一个只有 PNG 签名 + IHDR 的 33 字节最小结构（够 pngSize 读尺寸） */
function makePngHeader(width, height) {
  const buf = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buf, 0);
  buf.writeUInt32BE(13, 8);
  buf.write('IHDR', 12, 'latin1');
  buf.writeUInt32BE(width, 16);
  buf.writeUInt32BE(height, 20);
  buf[24] = 8; // bit depth
  buf[25] = 6; // color type RGBA
  return buf;
}

test('pngSize 读取 IHDR 里的宽高', () => {
  assert.deepEqual(pngSize(makePngHeader(1080, 2340)), { width: 1080, height: 2340 });
  assert.deepEqual(pngSize(makePngHeader(1, 1)), { width: 1, height: 1 });
});

test('pngSize 拒绝非 PNG 数据', () => {
  // 要超过 24 字节才会走到签名校验，否则先被长度检查拦下
  const notPng = Buffer.from('error: no devices found, check adb connection', 'utf8');
  assert.ok(notPng.length > 24);
  assert.throws(() => pngSize(notPng), /不是 PNG 格式/);
});

test('pngSize 拒绝过短数据', () => {
  assert.throws(() => pngSize(Buffer.from([0x89, 0x50])), /数据过短/);
  assert.throws(() => pngSize(null), /数据过短/);
});

test('pngSize 拒绝首块不是 IHDR 的文件', () => {
  const broken = makePngHeader(10, 10);
  broken.write('IDAT', 12, 'latin1');
  assert.throws(() => pngSize(broken), /不是 IHDR/);
});

/** 生成一只按参数分支输出的假 adb */
function writeFakeAdb(dir, screencapText) {
  if (!isWin) {
    const script = [
      '#!/bin/sh',
      'case "$*" in',
      `*"devices -l"*) echo "List of devices attached"; echo "${SERIAL}          device product:sdk model:sdk transport_id:1"; exit 0 ;;`,
      `*"screencap"*) echo "${screencapText}"; exit 0 ;;`,
      'esac',
      'echo OK',
      'exit 0',
    ].join('\n');
    const file = path.join(dir, 'adb');
    fs.writeFileSync(file, `${script}\n`, 'utf8');
    fs.chmodSync(file, 0o755);
    return file;
  }
  const lines = [
    '@echo off',
    'echo %* | findstr /C:"devices -l" >nul',
    'if not errorlevel 1 goto DEV',
    'echo %* | findstr /C:"screencap" >nul',
    'if not errorlevel 1 goto SHOT',
    'echo OK',
    'exit /b 0',
    ':DEV',
    'echo List of devices attached',
    `echo ${SERIAL}          device product:sdk model:sdk transport_id:1`,
    'exit /b 0',
    ':SHOT',
    `echo ${screencapText}`,
    'exit /b 0',
  ];
  const file = path.join(dir, 'adb.bat');
  fs.writeFileSync(file, `${lines.join('\r\n')}\r\n`, 'utf8');
  return file;
}

function makeConfig(dir, adb) {
  return {
    adb,
    aapt: path.join(dir, 'aapt.exe'),
    emulator: path.join(dir, 'emulator.exe'),
    sdkRoot: dir,
    sdkmanager: null,
    java: null,
    javaHome: null,
    avdHome: path.join(dir, 'avd'),
    defaultAvd: 'mvp_test',
    defaultSerial: SERIAL,
    adbKeyboardPackage: 'com.android.adbkeyboard',
    minFreeBytes: 0,
  };
}

/**
 * 造一只「exec-out 拿不到图、pull 能拿到」的假 adb：
 * 模拟 Windows 上 stdout 管道被 Ctrl-Z 截断、只能靠设备端落盘 + pull 兜底的场景。
 */
function writeFakeAdbWithPull(dir, pngPath) {
  if (!isWin) {
    const script = [
      '#!/bin/sh',
      'case "$*" in',
      `*"devices -l"*) echo "List of devices attached"; echo "${SERIAL}          device product:sdk model:sdk transport_id:1"; exit 0 ;;`,
      '*" pull "*) cp "$4" "$5"; exit 0 ;;',
      '*"screencap"*) echo "truncated"; exit 0 ;;',
      'esac',
      'echo OK',
      'exit 0',
    ].join('\n');
    const file = path.join(dir, 'adb');
    fs.writeFileSync(file, `${script}\n`, 'utf8');
    fs.chmodSync(file, 0o755);
    return file;
  }
  const lines = [
    '@echo off',
    'echo %* | findstr /C:"devices -l" >nul',
    'if not errorlevel 1 goto DEV',
    'echo %* | findstr /C:" pull " >nul',
    'if not errorlevel 1 goto PULL',
    'echo %* | findstr /C:"screencap" >nul',
    'if not errorlevel 1 goto SHOT',
    'echo OK',
    'exit /b 0',
    ':DEV',
    'echo List of devices attached',
    `echo ${SERIAL}          device product:sdk model:sdk transport_id:1`,
    'exit /b 0',
    ':SHOT',
    'echo truncated',
    'exit /b 0',
    ':PULL',
    `copy /y "${pngPath}" "%~5" >nul`,
    'echo 1 file pulled',
    'exit /b 0',
  ];
  const file = path.join(dir, 'adb.bat');
  fs.writeFileSync(file, `${lines.join('\r\n')}\r\n`, 'utf8');
  return file;
}

test('exec-out 只拿到截断数据时回退到 pull 通道', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'testbay-screen-pull-'));
  setStateDir(dir);
  const pngPath = path.join(dir, 'source.png');
  fs.writeFileSync(pngPath, makePngHeader(1080, 2340));
  const config = makeConfig(dir, writeFakeAdbWithPull(dir, pngPath));

  const result = await captureScreen(config, { serial: SERIAL });
  assert.equal(result.width, 1080);
  assert.equal(result.height, 2340);
  assert.equal(result.bytes, 33);
  assert.ok(result.dataUrl.startsWith('data:image/png;base64,'));
  assert.ok(fs.existsSync(result.path), '成功时应当落盘');

  setStateDir(null);
});

test('两条路线都拿不到 PNG 时报错且不落盘', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'testbay-screen-bad-'));
  setStateDir(dir);
  // 这里用普通假 adb：pull 分支不存在，回退路线也拿不到文件
  const config = makeConfig(dir, writeFakeAdb(dir, 'truncated'));

  await assert.rejects(
    () => captureScreen(config, { serial: SERIAL }),
    (error) => {
      assert.equal(error.code, 'E_PNG_INVALID');
      assert.match(error.message, /exec-out/);
      assert.match(error.message, /pull/);
      return true;
    },
  );

  const shots = fs.existsSync(screensDir()) ? fs.readdirSync(screensDir()) : [];
  assert.deepEqual(shots, [], '失败时不应留下文件');

  setStateDir(null);
});

test('captureScreen 遇到非 PNG 数据要报错且不落盘', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'testbay-screen-'));
  setStateDir(dir);
  const adb = writeFakeAdb(dir, 'error: device offline');
  const config = makeConfig(dir, adb);

  await assert.rejects(
    () => captureScreen(config, { serial: SERIAL }),
    (error) => {
      assert.equal(error.code, 'E_PNG_INVALID');
      return true;
    },
  );

  const shots = fs.existsSync(screensDir()) ? fs.readdirSync(screensDir()) : [];
  assert.deepEqual(shots, [], '失败时不应留下文件');

  setStateDir(null);
});
