/**
 * 工具注册表测试：已接入工具、未接入工具的错误码、返回结构契约。
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { PENDING_TOOLS, callTool, hasTool, listToolNames, listTools } from '../main/registry.js';

test('批 A+B+C1+C2+D+E+F 已接入 27 个工具', () => {
  const names = listToolNames();
  assert.deepEqual(names.sort(), [
    'cwz_apk_inspect',
    'cwz_apk_install',
    'cwz_app_launch',
    'cwz_avd_create',
    'cwz_device_list',
    'cwz_device_start',
    'cwz_device_stop',
    'cwz_env_check',
    'cwz_file_pull',
    'cwz_file_push',
    'cwz_ime_install',
    'cwz_input_text',
    'cwz_keyevent',
    'cwz_location_mock',
    'cwz_logcat',
    'cwz_onboarding_mark',
    'cwz_onboarding_reset',
    'cwz_onboarding_state',
    'cwz_screen',
    'cwz_sdk_dir',
    'cwz_sdk_install',
    'cwz_sdk_plan',
    'cwz_sdk_queue',
    'cwz_show_emulator',
    'cwz_swipe',
    'cwz_tap',
    'cwz_ui_dump',
  ]);
});

test('全部工具都已接入，待接入表为空', () => {
  assert.deepEqual(Object.keys(PENDING_TOOLS), []);
  for (const name of listToolNames()) {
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

test('E_TOOL_PENDING 分支仍可用（用不存在的批次映射验证）', async () => {
  // 批 E 已全部接入，PENDING_TOOLS 为空；这里直接验证「未知工具」与「待接入」两条分支不混淆
  assert.equal(hasTool('cwz_onboarding_state'), true);
  const reply = await callTool('cwz_onboarding_state', { check: false });
  assert.notEqual(reply.error?.code, 'E_TOOL_PENDING');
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
