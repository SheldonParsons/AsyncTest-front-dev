/**
 * 掌测舱工具注册表。
 *
 * JS 化后不再有「Python 子进程 + stdio JSON-RPC」两层，UI 与外部 MCP 客户端
 * 都直接调用这里的 handler。返回结构统一为 `{ok, data, error}`，与旧链路一致。
 *
 * 计划总工具数 24（17 个现有 + 批 4 待补 7 个），按批次逐步填满：
 *   批 A：env_check / device_list / sdk_dir
 *   批 B：device_start / device_stop / show_emulator
 *   批 C：apk_* / app_launch / file_* / sdk_plan / sdk_install / ime_install
 *   批 D：ui_* / tap / swipe / input_text / keyevent / screen / logcat
 *   批 E：onboarding_*
 */

import { loadConfig } from './core/config.js';
import { toErrorPayload } from './core/errors.js';
import { deviceList } from './tools/device.js';
import { envCheck } from './tools/env.js';
import { sdkDir } from './tools/sdk.js';

/**
 * @typedef {{name: string, description: string, inputSchema: object, handler: (args: any) => Promise<any>}} ToolDef
 */

/** @type {Map<string, ToolDef>} */
const registry = new Map();

/** @param {ToolDef} def */
function register(def) {
  registry.set(def.name, def);
}

register({
  name: 'cwz_env_check',
  description: '环境体检：SDK/ADB/模拟器/aapt/Java/磁盘/虚拟化/系统镜像/AVD/在线设备',
  inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  handler: async () => envCheck(loadConfig()),
});

register({
  name: 'cwz_device_list',
  description: '列出 AVD、在线设备与设备写锁',
  inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  handler: async () => deviceList(loadConfig()),
});

register({
  name: 'cwz_sdk_dir',
  description: '设置 Android SDK 根目录并写入用户配置',
  inputSchema: {
    type: 'object',
    properties: { path: { type: 'string', description: 'Android SDK 根目录绝对路径' } },
    required: ['path'],
  },
  handler: async (args) => sdkDir(args),
});

/** 尚未接入的工具 → 所属批次 */
export const PENDING_TOOLS = {
  cwz_device_start: 'B',
  cwz_device_stop: 'B',
  cwz_show_emulator: 'B',
  cwz_apk_inspect: 'C',
  cwz_apk_install: 'C',
  cwz_app_launch: 'C',
  cwz_file_push: 'C',
  cwz_file_pull: 'C',
  cwz_sdk_plan: 'C',
  cwz_sdk_install: 'C',
  cwz_ime_install: 'C',
  cwz_ui_dump: 'D',
  cwz_tap: 'D',
  cwz_swipe: 'D',
  cwz_input_text: 'D',
  cwz_keyevent: 'D',
  cwz_screen: 'D',
  cwz_logcat: 'D',
  cwz_onboarding_state: 'E',
  cwz_onboarding_mark: 'E',
  cwz_onboarding_reset: 'E',
};

/** MCP `tools/list` 用的元数据 */
export function listTools() {
  return [...registry.values()].map(({ name, description, inputSchema }) => ({ name, description, inputSchema }));
}

/** 已实现工具名 */
export function listToolNames() {
  return [...registry.keys()];
}

/** 工具是否已接入 */
export function hasTool(name) {
  return registry.has(name);
}

/**
 * 调用工具，永不抛异常（错误统一进 error 字段）。
 * @param {string} name
 * @param {Record<string, any>} [args]
 * @returns {Promise<{ok: boolean, data: any, error: {code: string, message: string, hint?: string, data?: any} | null}>}
 */
export async function callTool(name, args = {}) {
  if (typeof name !== 'string' || !name) {
    return { ok: false, data: null, error: { code: 'E_UNKNOWN', message: '缺少工具名' } };
  }
  const def = registry.get(name);
  if (!def) {
    const batch = PENDING_TOOLS[name];
    if (batch) {
      return {
        ok: false,
        data: null,
        error: {
          code: 'E_TOOL_PENDING',
          message: `${name} 尚未接入（计划批 ${batch}）`,
          hint: '该能力正在从 Python 迁移到 JS，当前批次只开放环境检测与设备列表',
        },
      };
    }
    return { ok: false, data: null, error: { code: 'E_TOOL_UNKNOWN', message: `未知工具: ${name}` } };
  }

  try {
    const data = await def.handler(args ?? {});
    return { ok: true, data: data ?? null, error: null };
  } catch (error) {
    return { ok: false, data: null, error: toErrorPayload(error) };
  }
}
