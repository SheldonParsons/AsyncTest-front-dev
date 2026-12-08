/**
 * 流式执行测试。
 *
 * 用 `process.execPath` + 临时 .cjs 脚本当被测进程：比写 .bat/.sh 稳，
 * 而且能精确造出 `\r` 刷新进度条这种真实 sdkmanager 行为。
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { runStream } from '../main/core/adb.js';

function tempScript(name, body) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'testbay-stream-'));
  const file = path.join(dir, name);
  fs.writeFileSync(file, body, 'utf8');
  return file;
}

test('按行回调，兼容 \\r 刷新的进度条', async () => {
  const script = tempScript('emit.cjs', [
    "process.stdout.write('第一行\\n');",
    "process.stdout.write('progress 10%\\rprogress 55%\\rprogress 100%\\n');",
    "process.stderr.write('警告行\\n');",
    'process.exit(0);',
  ].join('\n'));

  const seen = [];
  const result = await runStream(process.execPath, [script], { onLine: (line) => seen.push(line) });

  assert.equal(result.code, 0);
  assert.equal(result.cancelled, false);
  assert.deepEqual(seen.slice(0, 1), ['第一行']);
  assert.ok(seen.includes('progress 10%'), '进度条要拆成独立行');
  assert.ok(seen.includes('progress 55%'));
  assert.ok(seen.includes('progress 100%'));
  assert.ok(seen.includes('警告行'), 'stderr 也要计入');
});

test('tail 只保留最后 N 行', async () => {
  const script = tempScript('many.cjs', [
    'for (let i = 1; i <= 60; i += 1) process.stdout.write(`line-${i}\\n`);',
    'process.exit(0);',
  ].join('\n'));

  const result = await runStream(process.execPath, [script], { tailLines: 5 });
  assert.deepEqual(result.tail, ['line-56', 'line-57', 'line-58', 'line-59', 'line-60']);
});

test('非零退出码原样返回', async () => {
  const script = tempScript('fail.cjs', [
    "process.stdout.write('boom\\n');",
    'process.exit(3);',
  ].join('\n'));

  const result = await runStream(process.execPath, [script]);
  assert.equal(result.code, 3);
  assert.equal(result.cancelled, false);
  assert.deepEqual(result.tail, ['boom']);
});

test('取消信号会杀掉子进程并标记 cancelled', async () => {
  const script = tempScript('loop.cjs', [
    "process.stdout.write('start\\n');",
    'setInterval(() => process.stdout.write("tick\\n"), 20);',
  ].join('\n'));

  const controller = new AbortController();
  const started = Date.now();
  setTimeout(() => controller.abort(), 80);

  const result = await runStream(process.execPath, [script], { signal: controller.signal });
  assert.equal(result.cancelled, true);
  assert.equal(result.code, 130);
  assert.ok(Date.now() - started < 10_000, '取消后应很快返回');
});

test('超时会 reject 并杀掉进程', async () => {
  const script = tempScript('hang.cjs', 'setInterval(() => {}, 1000);\n');
  await assert.rejects(
    () => runStream(process.execPath, [script], { timeout: 0.3 }),
    (error) => {
      assert.equal(error.code, 'E_ADB_TIMEOUT');
      return true;
    },
  );
});

test('可执行文件不存在时报 E_ENV_MISSING', async () => {
  await assert.rejects(
    () => runStream(path.join(os.tmpdir(), 'definitely-not-here.exe'), []),
    (error) => {
      assert.equal(error.code, 'E_ENV_MISSING');
      return true;
    },
  );
});
