/**
 * 安装状态机测试。
 *
 * 用**假 runner** 驱动机器，所以不需要联网、不需要 SDK、不需要设备：
 * 队列落盘、许可门禁、逐包调度、失败即停、取消收尾、进度单调、续跑跳过 done，
 * 这些逻辑全部可以在几百毫秒里验完。
 *
 * 真下载/解压那部分由 C2b 的 runner 承担，届时另补集成测试。
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { TestBayError } from '../main/core/errors.js';
import { ADBKEYBOARD_PACKAGE, emptyQueueState, loadQueue, saveQueue } from '../main/core/sdk-queue.js';
import { setStateDir } from '../main/core/state.js';
import { installPackages } from '../main/tools/sdk-install.js';

const config = { sdkRoot: 'D:/fake/sdk' };

function freshState() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'testbay-install-'));
  setStateDir(dir);
  return dir;
}

function planOf(...packages) {
  return { packages: packages.map((pkg) => ({ package: pkg, label: pkg })), blocked: null };
}

/**
 * 假 runner：记录调用顺序，行为由 handlers 决定。
 * 默认全部成功、build-tools 解析成 34.0.0。
 */
function runnerOf(handlers = {}) {
  /** @type {string[]} */
  const calls = [];
  return {
    calls,
    async acceptLicenses() {
      calls.push('licenses');
      if (handlers.acceptLicenses) return handlers.acceptLicenses();
      return undefined;
    },
    async resolveBuildTools() {
      calls.push('resolve-build-tools');
      if (handlers.resolveBuildTools) return handlers.resolveBuildTools();
      return '34.0.0';
    },
    async installOne(pkg, ctx) {
      calls.push(`install:${pkg}`);
      if (handlers.installOne) return handlers.installOne(pkg, ctx);
      return { ok: true };
    },
  };
}

test('计划本身 blocked 时直接返回，不碰 runner', async () => {
  freshState();
  const runner = runnerOf();
  /** @type {any[]} */
  const events = [];
  const blocked = { code: 'E_SDK_JAVA_MISSING', message: '没有可用的 Java' };
  const queue = await installPackages({ packages: [], blocked }, {
    config, runner, onEvent: (event) => events.push(event), licenseConfirmed: true,
  });
  assert.equal(queue.status, 'blocked');
  assert.deepEqual(queue.blocked, blocked);
  assert.deepEqual(runner.calls, []);
  assert.deepEqual(events.map((event) => event.type), ['blocked', 'overall']);
});

test('未确认许可时停在 license 门禁', async () => {
  freshState();
  const runner = runnerOf();
  /** @type {any[]} */
  const events = [];
  const queue = await installPackages(planOf('platform-tools'), {
    config, runner, onEvent: (event) => events.push(event), licenseConfirmed: false,
  });
  assert.equal(queue.status, 'blocked');
  assert.equal(queue.blocked.code, 'E_SDK_LICENSE_NOT_CONFIRMED');
  assert.deepEqual(runner.calls, []);
  assert.equal(events[0].type, 'blocked');
  // 门禁结论要落盘，下次打开掌测舱能看到「停在许可确认」
  assert.equal(loadQueue().status, 'blocked');
  assert.equal(loadQueue().license_confirmed, false);
});

test('全部成功时队列置 done，逐包发事件', async () => {
  freshState();
  const runner = runnerOf();
  /** @type {any[]} */
  const events = [];
  const queue = await installPackages(planOf('platform-tools', 'emulator'), {
    config, runner, onEvent: (event) => events.push(event), licenseConfirmed: true,
  });
  assert.equal(queue.status, 'done');
  assert.equal(queue.current, null);
  assert.deepEqual(queue.items.map((item) => item.status), ['done', 'done']);
  assert.deepEqual(queue.items.map((item) => item.attempts), [1, 1]);
  assert.deepEqual(queue.items.map((item) => item.progress), [100, 100]);
  const types = events.map((event) => event.type);
  assert.deepEqual(types.filter((type) => type === 'package_start'), ['package_start', 'package_start']);
  assert.deepEqual(types.filter((type) => type === 'package_done'), ['package_done', 'package_done']);
  assert.deepEqual(events[events.length - 1], { type: 'overall', done: 2, total: 2, percent: 100 });
  assert.deepEqual(loadQueue().items.map((item) => item.status), ['done', 'done']);
});

test('中途失败即停，后续包不再尝试', async () => {
  freshState();
  const runner = runnerOf({
    installOne: (pkg) => (pkg === 'emulator' ? { ok: false, error: '网络中断', tail: ['line1', 'line2'] } : { ok: true }),
  });
  /** @type {any[]} */
  const events = [];
  const queue = await installPackages(planOf('platform-tools', 'emulator', ADBKEYBOARD_PACKAGE), {
    config, runner, onEvent: (event) => events.push(event), licenseConfirmed: true,
  });
  assert.equal(queue.status, 'failed');
  assert.deepEqual(queue.items.map((item) => item.status), ['done', 'failed', 'pending']);
  assert.equal(queue.items[1].error, '网络中断');
  assert.ok(!runner.calls.includes(`install:${ADBKEYBOARD_PACKAGE}`));
  const failed = events.find((event) => event.type === 'package_failed');
  assert.equal(failed.package, 'emulator');
  assert.deepEqual(failed.tail, ['line1', 'line2']);
});

test('signal 已中止时第一项就收尾为 cancelled', async () => {
  freshState();
  const runner = runnerOf();
  const controller = new AbortController();
  controller.abort();
  const queue = await installPackages(planOf('platform-tools', 'emulator'), {
    config, runner, signal: controller.signal, licenseConfirmed: true,
  });
  assert.equal(queue.status, 'cancelled');
  assert.equal(queue.items[0].status, 'cancelled');
  assert.equal(queue.items[1].status, 'pending');
  assert.deepEqual(runner.calls, []);
  assert.equal(loadQueue().status, 'cancelled');
});

test('安装过程抛 E_SDK_CANCELLED 也走取消收尾', async () => {
  freshState();
  const runner = runnerOf({
    installOne: () => {
      throw new TestBayError('E_SDK_CANCELLED', '下载已取消');
    },
  });
  /** @type {any[]} */
  const events = [];
  const queue = await installPackages(planOf('platform-tools'), {
    config, runner, onEvent: (event) => events.push(event), licenseConfirmed: true,
  });
  assert.equal(queue.status, 'cancelled');
  assert.equal(queue.items[0].status, 'cancelled');
  assert.equal(queue.items[0].error, null);
  assert.ok(events.some((event) => event.type === 'package_cancelled'));
});

test('普通异常记为失败，不会标成取消', async () => {
  freshState();
  const runner = runnerOf({
    installOne: () => {
      throw new Error('解压失败');
    },
  });
  const queue = await installPackages(planOf('platform-tools'), {
    config, runner, licenseConfirmed: true,
  });
  assert.equal(queue.status, 'failed');
  assert.equal(queue.items[0].status, 'failed');
  assert.equal(queue.items[0].error, '解压失败');
});

test('build-tools 定不了版本时 blocked', async () => {
  freshState();
  const runner = runnerOf({ resolveBuildTools: () => null });
  const queue = await installPackages(planOf('build-tools'), {
    config, runner, licenseConfirmed: true,
  });
  assert.equal(queue.status, 'blocked');
  assert.equal(queue.blocked.code, 'E_SDK_BUILD_TOOLS_UNKNOWN');
  assert.ok(!runner.calls.some((call) => call.startsWith('install:')));
});

test('build-tools 定到版本后包名补全版本号', async () => {
  freshState();
  const runner = runnerOf();
  const queue = await installPackages(planOf('build-tools'), {
    config, runner, licenseConfirmed: true,
  });
  assert.equal(queue.status, 'done');
  assert.equal(queue.items[0].package, 'build-tools;34.0.0');
  assert.ok(runner.calls.includes('install:build-tools;34.0.0'));
});

test('许可只接受一次（多个包不重复跑 sdkmanager --licenses）', async () => {
  freshState();
  const runner = runnerOf();
  await installPackages(planOf('platform-tools', 'emulator', ADBKEYBOARD_PACKAGE), {
    config, runner, licenseConfirmed: true,
  });
  assert.equal(runner.calls.filter((call) => call === 'licenses').length, 1);
});

test('cmdline-tools 与 adbkeyboard 不触发许可流程', async () => {
  freshState();
  const runner = runnerOf();
  await installPackages(planOf('cmdline-tools', ADBKEYBOARD_PACKAGE), {
    config, runner, licenseConfirmed: true,
  });
  assert.deepEqual(runner.calls, ['install:cmdline-tools', `install:${ADBKEYBOARD_PACKAGE}`]);
});

test('进度只许涨不许跌（下完包重报解压进度时）', async () => {
  freshState();
  /** @type {number[]} */
  const percents = [];
  const runner = runnerOf({
    installOne: async (pkg, ctx) => {
      ctx.onEvent({ type: 'package_progress', package: pkg, percent: 40 });
      ctx.onEvent({ type: 'package_progress', package: pkg, percent: 10 });
      ctx.onEvent({ type: 'download', package: pkg, percent: 5 });
      return { ok: true };
    },
  });
  const queue = await installPackages(planOf('platform-tools'), {
    config,
    runner,
    onEvent: (event) => {
      if (event.type === 'package_progress' || event.type === 'download') percents.push(event.percent);
    },
    licenseConfirmed: true,
  });
  assert.deepEqual(percents, [40, 40, 40]);
  assert.equal(queue.items[0].progress, 100);
});

test('上一轮已完成的包不会重装', async () => {
  freshState();
  // 继承 done 要验真，用真实目录并在里面放好 platform-tools
  const sdkRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'testbay-sdk-'));
  fs.mkdirSync(path.join(sdkRoot, 'platform-tools'), { recursive: true });
  saveQueue({
    ...emptyQueueState(),
    sdk_root: sdkRoot,
    license_confirmed: true,
    status: 'done',
    items: [
      { package: 'platform-tools', label: 'ADB', status: 'done', attempts: 1, progress: 100, error: null },
      { package: 'emulator', label: '模拟器', status: 'pending', attempts: 0, progress: 0, error: null },
    ],
  });
  const runner = runnerOf();
  const queue = await installPackages(planOf('platform-tools', 'emulator'), {
    config: { sdkRoot }, runner, licenseConfirmed: true,
  });
  assert.deepEqual(runner.calls, ['licenses', 'install:emulator']);
  assert.deepEqual(queue.items.map((item) => item.status), ['done', 'done']);
});

test('队列说 done 但目录里没有的包要重装', async () => {
  freshState();
  // 智爷那台机器的真实状态：队列记着 platform-tools done，SDK 目录里根本没有
  const sdkRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'testbay-sdk-'));
  saveQueue({
    ...emptyQueueState(),
    sdk_root: sdkRoot,
    license_confirmed: true,
    status: 'done',
    items: [
      { package: 'platform-tools', label: 'ADB', status: 'done', attempts: 1, progress: 100, error: null },
    ],
  });
  const runner = runnerOf();
  const queue = await installPackages(planOf('platform-tools'), {
    config: { sdkRoot }, runner, licenseConfirmed: true,
  });
  assert.deepEqual(runner.calls, ['licenses', 'install:platform-tools']);
  assert.equal(queue.items[0].status, 'done');
});

test('事件消费方抛异常不影响安装', async () => {
  freshState();
  const runner = runnerOf();
  const queue = await installPackages(planOf('platform-tools'), {
    config,
    runner,
    onEvent: () => {
      throw new Error('UI 崩了');
    },
    licenseConfirmed: true,
  });
  assert.equal(queue.status, 'done');
});

test('没有在线设备时跳过输入法，不把整批拖成失败', async () => {
  freshState();
  const runner = runnerOf();
  runner.hasOnlineDevice = async () => false;
  const queue = await installPackages(planOf('platform-tools', ADBKEYBOARD_PACKAGE), {
    config, runner, licenseConfirmed: true,
  });
  assert.deepEqual(runner.calls, ['licenses', 'install:platform-tools']);
  assert.equal(queue.items[0].status, 'done');
  // 保持 pending：等模拟器起来后这轮还能补装
  assert.equal(queue.items[1].status, 'pending');
  assert.equal(queue.status, 'done');
});

test('有在线设备时输入法照常安装', async () => {
  freshState();
  const runner = runnerOf();
  runner.hasOnlineDevice = async () => true;
  const queue = await installPackages(planOf(ADBKEYBOARD_PACKAGE), {
    config, runner, licenseConfirmed: true,
  });
  assert.deepEqual(runner.calls, ['install:adbkeyboard']);
  assert.equal(queue.items[0].status, 'done');
});

test('单包失败会自动重试一次，第二次成功就算完成', async () => {
  freshState();
  let rounds = 0;
  const runner = runnerOf({
    installOne: () => {
      rounds += 1;
      return rounds === 1
        ? { ok: false, error: 'emulator 没装进 SDK 目录（sdkmanager 退出码 0）' }
        : { ok: true };
    },
  });
  /** @type {any[]} */
  const events = [];
  const queue = await installPackages(planOf('emulator'), {
    config, runner, licenseConfirmed: true, onEvent: (event) => events.push(event),
  });
  assert.equal(rounds, 2);
  assert.equal(queue.status, 'done');
  assert.equal(queue.items[0].status, 'done');
  assert.equal(queue.items[0].attempts, 2);
  assert.ok(events.some((event) => event.type === 'output' && /第 2 次尝试/.test(event.line)));
});

test('重试两次都失败才真正判 failed', async () => {
  freshState();
  const runner = runnerOf({
    installOne: () => ({ ok: false, error: '网络中断' }),
  });
  const queue = await installPackages(planOf('emulator'), {
    config, runner, licenseConfirmed: true,
  });
  assert.equal(queue.status, 'failed');
  assert.equal(queue.items[0].status, 'failed');
  assert.equal(queue.items[0].attempts, 2);
  assert.equal(queue.items[0].error, '网络中断');
});
