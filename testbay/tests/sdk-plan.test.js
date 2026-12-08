/**
 * 安装计划测试：把体检报告映射成「缺哪几个包」。
 *
 * 覆盖 Python `resolve_install_plan` 的三条硬规则：
 *   1. 没 Java 直接 blocked（sdkmanager 跑不起来，列什么都没意义）
 *   2. 缺失项按固定顺序进列表，同名包去重
 *   3. build-tools 本地有版本就锁版本，没有就留裸名等安装时问仓库
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { ADBKEYBOARD_PACKAGE, DEFAULT_SYSTEM_IMAGE } from '../main/core/sdk-queue.js';
import {
  localBuildToolsVersion,
  maxVersion,
  pickBuildToolsVersion,
  reportOk,
  resolveInstallPlan,
} from '../main/tools/sdk-plan.js';

/** 造一份体检报告：默认全部缺失 */
function reportOf(overrides = {}, extra = {}) {
  const defaults = {
    java: false,
    sdkmanager: false,
    adb: false,
    emulator: false,
    aapt: false,
    adb_keyboard: false,
  };
  const flags = { ...defaults, ...overrides };
  return {
    ok: false,
    items: Object.entries(flags).map(([key, ok]) => ({ key, ok })),
    system_images: [],
    ...extra,
  };
}

function fakeConfig(sdkRoot = path.join(os.tmpdir(), 'testbay-no-such-sdk')) {
  return { sdkRoot };
}

test('reportOk：有该项按 ok 判断，没该项视为通过', () => {
  const report = reportOf({ adb: true });
  assert.equal(reportOk(report, 'adb'), true);
  assert.equal(reportOk(report, 'emulator'), false);
  assert.equal(reportOk(report, 'virtualization'), true);
  assert.equal(reportOk(undefined, 'adb'), true);
});

test('maxVersion 取数值最大的版本号，忽略非版本名', () => {
  assert.equal(maxVersion(['9.0.0', '34.0.0', '34.0.1', 'latest']), '34.0.1');
  assert.equal(maxVersion(['36.0.0-rc1', '34.0.0']), '34.0.0');
  assert.equal(maxVersion([]), null);
  assert.equal(maxVersion(['latest', 'preview']), null);
});

test('localBuildToolsVersion 读 build-tools 目录下的最高版本', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'testbay-sdk-'));
  fs.mkdirSync(path.join(root, 'build-tools', '34.0.0'), { recursive: true });
  fs.mkdirSync(path.join(root, 'build-tools', '35.0.0'), { recursive: true });
  fs.mkdirSync(path.join(root, 'build-tools', 'notes'), { recursive: true });
  assert.equal(localBuildToolsVersion(root), '35.0.0');
  assert.equal(localBuildToolsVersion(path.join(root, 'nope')), null);
});

test('没有 Java 时把 JRE 排到计划第一项，不再整体 blocked', () => {
  // sdkmanager 是 Java 程序，但掌测舱自己能装 Temurin 17：
  // 干净机上应该「先装 JRE 再装 SDK」，而不是给一句「没有可用的 Java」就停住。
  const plan = resolveInstallPlan(reportOf({ java: false }), fakeConfig());
  assert.equal(plan.ok, true);
  assert.equal(plan.blocked, null);
  assert.equal(plan.packages[0].package, 'jre');
  assert.equal(plan.packages[0].env_key, 'java');
  assert.match(plan.packages[0].label, /Java/);
  assert.equal(plan.default_system_image, DEFAULT_SYSTEM_IMAGE);
});

test('全缺时六项按安装顺序返回', () => {
  const plan = resolveInstallPlan(reportOf({ java: true }), fakeConfig());
  assert.equal(plan.ok, true);
  assert.equal(plan.blocked, null);
  assert.deepEqual(plan.packages.map((item) => item.package), [
    'cmdline-tools',
    'platform-tools',
    'emulator',
    'build-tools',
    DEFAULT_SYSTEM_IMAGE,
    ADBKEYBOARD_PACKAGE,
  ]);
  // env_key 是 UI 用来把包对应回体检条目的钥匙，不能丢
  assert.deepEqual(plan.packages.map((item) => item.env_key), [
    'sdkmanager', 'adb', 'emulator', 'aapt', 'system_image', 'adb_keyboard',
  ]);
  for (const item of plan.packages) {
    assert.equal(typeof item.label, 'string');
    assert.equal(typeof item.reason, 'string');
  }
});

test('本地已有 build-tools 时锁定该版本', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'testbay-sdk-'));
  fs.mkdirSync(path.join(root, 'build-tools', '33.0.2'), { recursive: true });
  const plan = resolveInstallPlan(reportOf({ java: true }), fakeConfig(root));
  const buildTools = plan.packages.find((item) => item.env_key === 'aapt');
  assert.equal(buildTools.package, 'build-tools;33.0.2');
});

test('已装系统镜像时不再推荐镜像', () => {
  const report = reportOf({ java: true, sdkmanager: true, adb: true, emulator: true, aapt: true, adb_keyboard: true }, {
    system_images: ['android-34/google_apis/x86_64'],
  });
  const plan = resolveInstallPlan(report, fakeConfig());
  assert.deepEqual(plan.packages, []);
  assert.equal(plan.ok, true);
});

test('只缺输入法时只返回一项', () => {
  const report = reportOf({ java: true, sdkmanager: true, adb: true, emulator: true, aapt: true }, {
    system_images: ['android-34/google_apis/x86_64'],
  });
  const plan = resolveInstallPlan(report, fakeConfig());
  assert.deepEqual(plan.packages.map((item) => item.package), [ADBKEYBOARD_PACKAGE]);
  assert.equal(plan.packages[0].reason, '未安装或 IME 未注册');
});

test('报告缺 items 时按全通过处理，只剩空系统镜像进计划', () => {
  const plan = resolveInstallPlan({ system_images: [] }, fakeConfig());
  assert.deepEqual(plan.packages.map((item) => item.package), [DEFAULT_SYSTEM_IMAGE]);
});

test('同名包不会重复出现', () => {
  // build-tools 目录版本与裸名只会命中一次，这里顺带确认去重表生效
  const plan = resolveInstallPlan(reportOf({ java: true }), fakeConfig());
  const names = plan.packages.map((item) => item.package);
  assert.equal(new Set(names).size, names.length);
});

test('pickBuildToolsVersion 优先取上限内的最高版', () => {
  assert.equal(pickBuildToolsVersion(['33.0.1', '34.0.0', '37.0.0']), '34.0.0');
  assert.equal(pickBuildToolsVersion(['34.0.9', '34.0.10']), '34.0.10');
});

test('pickBuildToolsVersion 全都超上限时取最高的', () => {
  // 退而求其次：装个新版总比整个流程卡在「不知道装哪个」强
  assert.equal(pickBuildToolsVersion(['36.0.0', '37.0.0']), '37.0.0');
});

test('pickBuildToolsVersion 过滤非版本名，空列表返回 null', () => {
  assert.equal(pickBuildToolsVersion([]), null);
  assert.equal(pickBuildToolsVersion(['preview', 'rc1']), null);
  assert.equal(pickBuildToolsVersion(['34.0.0-rc1']), null);
});
