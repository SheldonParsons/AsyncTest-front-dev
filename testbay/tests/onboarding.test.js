/**
 * 首次引导状态与计划测试。
 *
 * 每个用例用独立临时状态目录，绝不碰用户真实的 `%LOCALAPPDATA%\cwz-testbay`。
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  STATE_NAME,
  STEPS,
  loadState,
  markDone,
  planFor,
  reset,
  saveState,
  statePath,
} from '../main/tools/onboarding.js';
import { setStateDir } from '../main/core/state.js';

/** 建一个隔离状态目录 */
function useTempState() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cwz-onb-'));
  setStateDir(dir);
  return dir;
}

/** 最小可用配置：planFor 只用到 sdkRoot（build-tools 版本探测） */
function fakeConfig(sdkRoot) {
  return { sdkRoot, sdkmanager: null };
}

test('首次启动：没有状态文件时回退为未完成第 1 步', () => {
  useTempState();
  const state = loadState();
  assert.equal(state.done, false);
  assert.equal(state.step, 1);
  assert.equal(state.updated, '');
  assert.ok(statePath().endsWith(STATE_NAME));
});

test('状态文件损坏：回退默认值而不是抛异常', () => {
  const dir = useTempState();
  fs.writeFileSync(path.join(dir, STATE_NAME), '{ 这不是 json', 'utf8');
  const state = loadState();
  assert.equal(state.done, false);
  assert.equal(state.step, 1);
});

test('保存后能读回，且 step 越界会被归一为 1', () => {
  useTempState();
  saveState({ done: false, step: 3 });
  assert.equal(loadState().step, 3);

  saveState({ done: false, step: 99 });
  assert.equal(loadState().step, 1);

  saveState({ done: false, step: 0 });
  assert.equal(loadState().step, 1);
});

test('markDone 幂等：done=true 且停在最后一步', () => {
  useTempState();
  markDone();
  const first = loadState();
  assert.equal(first.done, true);
  assert.equal(first.step, STEPS);
  markDone();
  // `updated` 每次写入都取当前时间（精度到秒），两次调用跨秒边界必然不同 ——
  // 幂等要断言的是 done/step，不是时间戳
  const second = loadState();
  assert.equal(second.done, first.done);
  assert.equal(second.step, first.step);
});

test('reset 回到第 1 步且清掉 done', () => {
  useTempState();
  markDone();
  const state = reset();
  assert.equal(state.done, false);
  assert.equal(state.step, 1);
  assert.equal(loadState().done, false);
});

test('planFor：必需缺失项按「能否自动装」分成两组', () => {
  const dir = useTempState();
  const report = {
    ok: false,
    items: [
      { key: 'java', level: 'recommended', ok: true },
      { key: 'adb', label: 'ADB 平台工具', level: 'required', ok: false },
      { key: 'emulator', label: '模拟器引擎', level: 'required', ok: false },
      { key: 'virtualization', label: 'CPU 虚拟化', level: 'required', ok: false },
      { key: 'adb_keyboard', label: 'ADBKeyboard', level: 'recommended', ok: false },
    ],
    devices: [],
    avds: [],
    system_images: [],
  };
  const plan = planFor(report, fakeConfig(dir));

  const autoLabels = plan.auto_installable.map((item) => item.key);
  assert.ok(autoLabels.includes('adb'));
  assert.ok(autoLabels.includes('emulator'));

  // 虚拟化装不了，只能给指引
  const manualKeys = plan.manual.map((item) => item.key);
  assert.ok(manualKeys.includes('virtualization'));
  // 没有在线设备时 ADBKeyboard 必须落到 manual，否则装起来必然失败
  assert.ok(manualKeys.includes('adb_keyboard'));
  assert.match(plan.manual.find((item) => item.key === 'adb_keyboard').action, /第 5 步/);
  // 计划里的包也应剔除无设备时装不了的项
  assert.equal(plan.packages.some((spec) => spec.env_key === 'adb_keyboard'), false);
});

test('planFor：有在线设备时 ADBKeyboard 归入自动安装', () => {
  const dir = useTempState();
  const report = {
    ok: false,
    items: [
      { key: 'adb', label: 'ADB 平台工具', level: 'required', ok: true },
      { key: 'adb_keyboard', label: 'ADBKeyboard', level: 'recommended', ok: false },
    ],
    devices: [{ serial: 'emulator-5554', state: 'device' }],
    avds: ['mvp_test'],
    system_images: ['android-31/google_apis_playstore/x86_64'],
  };
  const plan = planFor(report, fakeConfig(dir));
  assert.equal(plan.manual.some((item) => item.key === 'adb_keyboard'), false);
  assert.ok(plan.packages.some((spec) => spec.env_key === 'adb_keyboard'));
  assert.equal(plan.avd, 'mvp_test');
});

test('planFor：环境就绪时两组都为空', () => {
  const dir = useTempState();
  const report = {
    ok: true,
    items: [
      { key: 'adb', level: 'required', ok: true },
      { key: 'emulator', level: 'required', ok: true },
      { key: 'adb_keyboard', level: 'recommended', ok: true },
    ],
    devices: [{ serial: 'emulator-5554', state: 'device' }],
    avds: ['mvp_test'],
    system_images: ['android-31/google_apis_playstore/x86_64'],
  };
  const plan = planFor(report, fakeConfig(dir));
  assert.equal(plan.ready, true);
  assert.deepEqual(plan.auto_installable, []);
  assert.deepEqual(plan.packages, []);
});
