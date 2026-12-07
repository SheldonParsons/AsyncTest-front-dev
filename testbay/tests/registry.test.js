/**
 * 工具注册表测试：已接入工具、未接入工具的错误码、返回结构契约。
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { PENDING_TOOLS, callTool, hasTool, listToolNames, listTools } from '../main/registry.js';

test('批 A+B+C1+C2a+截图 已接入 14 个工具', () => {
  const names = listToolNames();
  assert.deepEqual(names.sort(), [
    'cwz_apk_inspect',
    'cwz_apk_install',
    'cwz_app_launch',
    'cwz_device_list',
    'cwz_device_start',
    'cwz_device_stop',
    'cwz_env_check',
    'cwz_file_pull',
    'cwz_file_push',
    'cwz_screen',
    'cwz_sdk_dir',
    'cwz_sdk_plan',
    'cwz_sdk_queue',
    'cwz_show_emulator',
  ]);
});

test('设备与应用类工具不在待接入表里', () => {
  for (const name of [
    'cwz_device_start', 'cwz_device_stop', 'cwz_show_emulator',
    'cwz_apk_inspect', 'cwz_apk_install', 'cwz_app_launch',
    'cwz_file_push', 'cwz_file_pull', 'cwz_sdk_plan', 'cwz_sdk_queue',
    'cwz_screen',
  ]) {
    assert.equal(PENDING_TOOLS[name], undefined);
  }
});

test('tools/list 元数据含 name/description/inputSchema', () => {
  for (const tool of listTools()) {
    assert.equal(typeof tool.name, 'string');
    assert.equal(typeof tool.description, 'string');
    assert.equal(tool.inputSchema.type, 'object');
  }
});

test('未接入工具返回 E_TOOL_PENDING 并标注批次', async () => {
  assert.equal(PENDING_TOOLS.cwz_logcat, 'D');
  assert.equal(hasTool('cwz_logcat'), false);
  const reply = await callTool('cwz_logcat', {});
  assert.equal(reply.ok, false);
  assert.equal(reply.error.code, 'E_TOOL_PENDING');
  assert.match(reply.error.message, /批 D/);
});

test('未知工具返回 E_TOOL_UNKNOWN', async () => {
  const reply = await callTool('cwz_not_exists');
  assert.equal(reply.ok, false);
  assert.equal(reply.error.code, 'E_TOOL_UNKNOWN');
});

test('缺工具名返回 E_UNKNOWN', async () => {
  const reply = await callTool('');
  assert.equal(reply.ok, false);
  assert.equal(reply.error.code, 'E_UNKNOWN');
});

test('sdk_dir 缺参数返回 E_SDK_DIR_INVALID', async () => {
  const reply = await callTool('cwz_sdk_dir', {});
  assert.equal(reply.ok, false);
  assert.equal(reply.error.code, 'E_SDK_DIR_INVALID');
});

test('返回结构统一为 {ok,data,error}', async () => {
  const reply = await callTool('cwz_sdk_dir', { path: '' });
  assert.deepEqual(Object.keys(reply).sort(), ['data', 'error', 'ok']);
  assert.equal(reply.data, null);
});
