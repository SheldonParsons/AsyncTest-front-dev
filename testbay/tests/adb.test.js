/**
 * adb 执行器测试：输出捕获、缺文件、超时杀进程、Windows .bat 转发、设备解析。
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { listDevices, runTool } from '../main/core/adb.js';

const isWin = process.platform === 'win32';

test('runTool 捕获 stdout 与退出码', async () => {
  const result = await runTool(process.execPath, ['-e', 'console.log("hello-testbay")']);
  assert.equal(result.code, 0);
  assert.match(String(result.stdout), /hello-testbay/);
});

test('runTool 非零退出码原样返回', async () => {
  const result = await runTool(process.execPath, ['-e', 'process.exit(3)']);
  assert.equal(result.code, 3);
});

test('runTool 缺可执行文件抛 E_ENV_MISSING', async () => {
  await assert.rejects(
    () => runTool(path.join(os.tmpdir(), 'definitely-missing', 'nope.exe'), []),
    (error) => error.code === 'E_ENV_MISSING',
  );
});

test('runTool 超时抛 E_ADB_TIMEOUT 并结束进程', async () => {
  const started = Date.now();
  await assert.rejects(
    () => runTool(process.execPath, ['-e', 'setTimeout(() => {}, 30000)'], { timeout: 1 }),
    (error) => error.code === 'E_ADB_TIMEOUT',
  );
  assert.ok(Date.now() - started < 10_000, '超时应在 10 秒内返回');
});

test('runTool 支持 stdin 输入', async () => {
  const result = await runTool(
    process.execPath,
    ['-e', 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>process.stdout.write(s.toUpperCase()))'],
    { inputText: 'abc' },
  );
  assert.match(String(result.stdout), /ABC/);
});

test('runTool 经 cmd 转发 .bat', { skip: isWin ? false : '仅 Windows' }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'testbay-bat-'));
  const bat = path.join(dir, 'hello.bat');
  fs.writeFileSync(bat, '@echo off\r\necho bat-forwarded\r\n', 'utf8');
  const result = await runTool(bat, []);
  assert.match(String(result.stdout), /bat-forwarded/);
});

test('listDevices 解析 adb devices -l 输出', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'testbay-adb-'));
  const fakeAdb = path.join(dir, isWin ? 'adb.bat' : 'adb');
  const output = [
    'List of devices attached',
    'emulator-5554          device product:sdk_gphone64_x86_64 model:sdk_gphone64 transport_id:1',
    '192.168.1.9:5555       offline',
  ].join('\r\n');
  if (isWin) {
    fs.writeFileSync(fakeAdb, `@echo off\r\necho ${output.replace(/\r\n/g, '\r\necho ')}\r\n`, 'utf8');
  } else {
    fs.writeFileSync(fakeAdb, `#!/bin/sh\nprintf '%s\\n' "${output.replace(/\r\n/g, '\n').replace(/\n/g, '\\n')}"\n`, 'utf8');
    fs.chmodSync(fakeAdb, 0o755);
  }

  const devices = await listDevices({ adb: fakeAdb });
  assert.equal(devices.length, 2);
  assert.equal(devices[0].serial, 'emulator-5554');
  assert.equal(devices[0].state, 'device');
  assert.equal(devices[0].product, 'sdk_gphone64_x86_64');
  assert.equal(devices[1].serial, '192.168.1.9:5555');
  assert.equal(devices[1].state, 'offline');
});
