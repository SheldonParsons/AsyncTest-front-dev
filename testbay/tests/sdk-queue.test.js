/**
 * SDK 安装队列测试：持久化、损坏保护、续跑合并、许可、取消。
 *
 * 每个用例用独立临时状态目录，绝不碰用户真实的 `%LOCALAPPDATA%\cwz-testbay`。
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  ADBKEYBOARD_PACKAGE,
  DEFAULT_SYSTEM_IMAGE,
  QUEUE_NAME,
  basePackage,
  buildQueue,
  cancelQueue,
  emptyQueueState,
  loadQueue,
  overall,
  packageRank,
  parseProgress,
  queuePath,
  resetQueue,
  saveQueue,
  setLicenseConfirmed,
} from '../main/core/sdk-queue.js';
import { setStateDir } from '../main/core/state.js';

function freshDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'testbay-queue-'));
  setStateDir(dir);
  return dir;
}

function planOf(...packages) {
  return { packages: packages.map((pkg) => ({ package: pkg, label: pkg })), blocked: null };
}

test('队列落在状态目录下的 sdk-install-queue.json', () => {
  const dir = freshDir();
  assert.equal(queuePath(), path.join(dir, QUEUE_NAME));
  assert.equal(path.basename(queuePath()), 'sdk-install-queue.json');
});

test('队列文件不存在时返回空态', () => {
  freshDir();
  const state = loadQueue();
  assert.equal(state.status, 'empty');
  assert.deepEqual(state.items, []);
  assert.equal(state.license_confirmed, false);
});

test('保存后可原样读回', () => {
  freshDir();
  const state = {
    ...emptyQueueState(),
    sdk_root: 'D:/sdk',
    status: 'pending',
    items: [{ package: 'platform-tools', label: 'ADB', status: 'pending', attempts: 0, progress: 0, error: null }],
  };
  saveQueue(state);
  const loaded = loadQueue();
  assert.equal(loaded.sdk_root, 'D:/sdk');
  assert.equal(loaded.items.length, 1);
  assert.equal(loaded.items[0].package, 'platform-tools');
});

test('队列文件损坏时报 E_SDK_QUEUE_CORRUPT 且不覆盖原文件', () => {
  const dir = freshDir();
  const file = path.join(dir, QUEUE_NAME);
  fs.writeFileSync(file, '{ this is not json', 'utf8');
  assert.throws(() => loadQueue(), (error) => {
    assert.equal(error.code, 'E_SDK_QUEUE_CORRUPT');
    assert.match(error.message, /队列文件损坏/);
    return true;
  });
  // 原始内容必须还在，用户的续跑记录不能被静默清掉
  assert.equal(fs.readFileSync(file, 'utf8'), '{ this is not json');
});

test('items 不是数组时也报损坏', () => {
  const dir = freshDir();
  fs.writeFileSync(path.join(dir, QUEUE_NAME), JSON.stringify({ items: 'oops' }), 'utf8');
  assert.throws(() => loadQueue(), (error) => error.code === 'E_SDK_QUEUE_CORRUPT');
});

test('basePackage 只折叠 build-tools 版本', () => {
  assert.equal(basePackage('build-tools;34.0.0'), 'build-tools');
  assert.equal(basePackage('platform-tools'), 'platform-tools');
  assert.equal(basePackage(DEFAULT_SYSTEM_IMAGE), DEFAULT_SYSTEM_IMAGE);
  assert.equal(basePackage(null), null);
});

test('packageRank 按固定安装顺序排', () => {
  const packages = ['system-images;android-31;google_apis;x86_64', 'emulator', 'cmdline-tools', 'platform-tools', 'adbkeyboard'];
  const sorted = [...packages].sort((a, b) => {
    const [ra, na] = packageRank(a);
    const [rb, nb] = packageRank(b);
    return ra - rb || (na < nb ? -1 : na > nb ? 1 : 0);
  });
  assert.deepEqual(sorted, ['cmdline-tools', 'platform-tools', 'emulator', 'system-images;android-31;google_apis;x86_64', 'adbkeyboard']);
});

test('parseProgress 取百分比，取不到返回 null', () => {
  assert.equal(parseProgress('Installing 45% Unzipping...').percent, 45);
  assert.equal(parseProgress('[====   ] 100%').percent, 100);
  // 百分号前紧贴数字才算进度（`100%` 在 URL 里也该被识别，与 Python 行为一致）
  assert.equal(parseProgress('Downloading https://x/100%file').percent, 100);
  assert.equal(parseProgress('Fetching repository 3 of 7'), null);
  assert.equal(parseProgress('no digits here'), null);
  assert.equal(parseProgress(''), null);
});

test('overall 按 done 计数', () => {
  const queue = {
    items: [{ status: 'done' }, { status: 'done' }, { status: 'failed' }, { status: 'pending' }],
  };
  assert.deepEqual(overall(queue), { type: 'overall', done: 2, total: 4, percent: 50 });
  assert.deepEqual(overall({ items: [] }), { type: 'overall', done: 0, total: 0, percent: 0 });
});

test('同 SDK 根且包集合一致时继承已完成状态', () => {
  const previous = {
    sdk_root: 'D:/sdk',
    license_confirmed: true,
    items: [
      { package: 'platform-tools', status: 'done', attempts: 1, progress: 100, error: null },
      { package: 'emulator', status: 'failed', attempts: 2, progress: 30, error: '网络中断' },
      { package: 'adbkeyboard', status: 'running', attempts: 1, progress: 60, error: null },
    ],
  };
  const queue = buildQueue(planOf('platform-tools', 'emulator', 'adbkeyboard'), previous, undefined, 'D:/sdk');
  assert.equal(queue.license_confirmed, true);
  assert.equal(queue.items[0].status, 'done');
  assert.equal(queue.items[1].status, 'failed');
  assert.equal(queue.items[1].error, '网络中断');
  // running 说明上次被打断，必须重跑
  assert.equal(queue.items[2].status, 'pending');
  assert.equal(queue.items[2].attempts, 1);
  assert.equal(queue.status, 'pending');
});

test('换了 SDK 根目录不继承旧队列', () => {
  const previous = {
    sdk_root: 'D:/old-sdk',
    license_confirmed: true,
    items: [{ package: 'platform-tools', status: 'done', attempts: 1, progress: 100, error: null }],
  };
  const queue = buildQueue(planOf('platform-tools'), previous, undefined, 'E:/new-sdk');
  assert.equal(queue.items[0].status, 'pending');
  // 许可确认跟的是人不是目录，仍然沿用
  assert.equal(queue.license_confirmed, true);
  assert.equal(queue.sdk_root, 'E:/new-sdk');
});

test('同目录但包集合变化不继承', () => {
  const previous = {
    sdk_root: 'D:/sdk',
    items: [{ package: 'platform-tools', status: 'done', attempts: 1, progress: 100, error: null }],
  };
  const queue = buildQueue(planOf('platform-tools', 'emulator'), previous, undefined, 'D:/sdk');
  assert.equal(queue.items[0].status, 'pending');
  assert.equal(queue.items[1].status, 'pending');
});

test('非法状态回落成 pending，licenseConfirmed 可显式覆盖', () => {
  const previous = {
    sdk_root: 'D:/sdk',
    license_confirmed: true,
    items: [{ package: 'platform-tools', status: 'weird', attempts: 0, progress: 0, error: null }],
  };
  const queue = buildQueue(planOf('platform-tools'), previous, false, 'D:/sdk');
  assert.equal(queue.items[0].status, 'pending');
  assert.equal(queue.license_confirmed, false);
});

test('计划里有 blocked 时队列直接是 blocked', () => {
  const blocked = { code: 'E_SDK_JAVA_MISSING', message: '没有可用的 Java' };
  const queue = buildQueue({ packages: [], blocked }, null, undefined, 'D:/sdk');
  assert.equal(queue.status, 'blocked');
  assert.deepEqual(queue.blocked, blocked);
  assert.deepEqual(queue.items, []);
});

test('setLicenseConfirmed 落盘并持久', () => {
  freshDir();
  saveQueue(emptyQueueState());
  assert.equal(loadQueue().license_confirmed, false);
  setLicenseConfirmed(true);
  assert.equal(loadQueue().license_confirmed, true);
  setLicenseConfirmed(false);
  assert.equal(loadQueue().license_confirmed, false);
});

test('cancelQueue 只把未完成项标取消，已完成的保持 done', () => {
  freshDir();
  saveQueue({
    ...emptyQueueState(),
    sdk_root: 'D:/sdk',
    status: 'running',
    current: 'emulator',
    items: [
      { package: 'platform-tools', label: 'ADB', status: 'done', attempts: 1, progress: 100, error: null },
      { package: 'emulator', label: '模拟器', status: 'running', attempts: 1, progress: 40, error: null },
      { package: 'adbkeyboard', label: '输入法', status: 'pending', attempts: 0, progress: 0, error: null },
    ],
  });
  const state = cancelQueue();
  assert.equal(state.status, 'cancelled');
  assert.equal(state.current, null);
  assert.deepEqual(state.items.map((item) => item.status), ['done', 'cancelled', 'cancelled']);
  assert.deepEqual(loadQueue().items.map((item) => item.status), ['done', 'cancelled', 'cancelled']);
});

test('cancelQueue 遇到全 done 不改状态', () => {
  freshDir();
  const saved = saveQueue({
    ...emptyQueueState(),
    sdk_root: 'D:/sdk',
    status: 'done',
    items: [{ package: 'platform-tools', label: 'ADB', status: 'done', attempts: 1, progress: 100, error: null }],
  });
  const state = cancelQueue();
  assert.equal(state.status, 'done');
  assert.equal(saved.items[0].status, 'done');
});

test('resetQueue 清空队列文件', () => {
  freshDir();
  saveQueue({
    ...emptyQueueState(),
    sdk_root: 'D:/sdk',
    status: 'done',
    items: [{ package: 'platform-tools', label: 'ADB', status: 'done', attempts: 1, progress: 100, error: null }],
  });
  const state = resetQueue();
  assert.equal(state.status, 'empty');
  assert.deepEqual(state.items, []);
  assert.deepEqual(loadQueue().items, []);
});

test('ADBKEYBOARD_PACKAGE 是伪包名', () => {
  assert.equal(ADBKEYBOARD_PACKAGE, 'adbkeyboard');
});
