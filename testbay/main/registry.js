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
import { apkInstall, apkInspect } from './tools/apk.js';
import { appLaunch } from './tools/app.js';
import { deviceList, deviceStart, deviceStop, showEmulator } from './tools/device.js';
import { envCheck } from './tools/env.js';
import { filePull, filePush } from './tools/file.js';
import { sdkDir } from './tools/sdk.js';

/**
 * @typedef {{name: string, description: string, inputSchema: object, handler: (args: any, hooks?: {onStage?: (stage: string) => void, signal?: AbortSignal}) => Promise<any>}} ToolDef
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

register({
  name: 'cwz_device_start',
  description: '幂等启动模拟器并等到可操作（开机完成、开机动画停止、包管理器可用、UI dump 成功、已解锁）',
  inputSchema: {
    type: 'object',
    properties: {
      avd: { type: 'string', description: 'AVD 名称，省略用配置默认' },
      headless: { type: 'boolean', description: '无窗口启动' },
      timeout: { type: 'integer', description: '等待秒数，默认 180' },
    },
    additionalProperties: false,
  },
  handler: async (args, hooks) => {
    const timeout = Number(args?.timeout);
    return deviceStart(loadConfig(), {
      avd: args?.avd ?? null,
      headless: Boolean(args?.headless),
      timeout: Number.isFinite(timeout) && timeout > 0 ? timeout : 180,
      onStage: hooks?.onStage,
      signal: hooks?.signal,
    });
  },
});

register({
  name: 'cwz_device_stop',
  description: '幂等停止设备；只停本程序启动的模拟器，不会误杀外部设备',
  inputSchema: {
    type: 'object',
    properties: { serial: { type: 'string', description: '设备序列号，省略用配置默认' } },
    additionalProperties: false,
  },
  handler: async (args) => deviceStop(loadConfig(), args?.serial ?? null),
});

register({
  name: 'cwz_show_emulator',
  description: '以窗口模式启动模拟器；已在运行则直接等到就绪',
  inputSchema: {
    type: 'object',
    properties: {
      avd: { type: 'string', description: 'AVD 名称，省略用配置默认' },
      timeout: { type: 'integer', description: '等待秒数，默认 180' },
    },
    additionalProperties: false,
  },
  handler: async (args, hooks) => {
    const timeout = Number(args?.timeout);
    return showEmulator(loadConfig(), {
      avd: args?.avd ?? null,
      timeout: Number.isFinite(timeout) && timeout > 0 ? timeout : 180,
      onStage: hooks?.onStage,
      signal: hooks?.signal,
    });
  },
});

register({
  name: 'cwz_apk_inspect',
  description: '读取 APK 包名、版本、ABI、minSdk、启动 Activity',
  inputSchema: {
    type: 'object',
    properties: { apk: { type: 'string', description: 'APK 绝对路径' } },
    required: ['apk'],
    additionalProperties: false,
  },
  handler: async (args) => apkInspect(loadConfig(), args?.apk),
});

register({
  name: 'cwz_apk_install',
  description: '预检后安装 APK（minSdk/ABI 不匹配只告警，不拦安装）',
  inputSchema: {
    type: 'object',
    properties: {
      apk: { type: 'string', description: 'APK 绝对路径' },
      replace: { type: 'boolean', description: '覆盖安装' },
      serial: { type: 'string', description: '设备序列号' },
    },
    required: ['apk'],
    additionalProperties: false,
  },
  handler: async (args) => apkInstall(loadConfig(), {
    apk: args?.apk,
    replace: Boolean(args?.replace),
    serial: args?.serial ?? null,
  }),
});

register({
  name: 'cwz_app_launch',
  description: '启动应用；activity 省略时按 LAUNCHER intent 拉起',
  inputSchema: {
    type: 'object',
    properties: {
      package: { type: 'string', description: '应用包名' },
      activity: { type: 'string', description: 'Activity 全名，可省略' },
      serial: { type: 'string', description: '设备序列号' },
    },
    required: ['package'],
    additionalProperties: false,
  },
  handler: async (args) => appLaunch(loadConfig(), {
    package: args?.package,
    activity: args?.activity ?? null,
    serial: args?.serial ?? null,
  }),
});

register({
  name: 'cwz_file_push',
  description: '本地文件上传到设备，返回本地/远程路径与字节数',
  inputSchema: {
    type: 'object',
    properties: {
      local: { type: 'string', description: '本地文件绝对路径' },
      remote: { type: 'string', description: '设备目标路径' },
      serial: { type: 'string', description: '设备序列号' },
    },
    required: ['local', 'remote'],
    additionalProperties: false,
  },
  handler: async (args) => filePush(loadConfig(), {
    local: args?.local,
    remote: args?.remote,
    serial: args?.serial ?? null,
  }),
});

register({
  name: 'cwz_file_pull',
  description: '从设备下载文件到本地，返回本地/远程路径与字节数',
  inputSchema: {
    type: 'object',
    properties: {
      remote: { type: 'string', description: '设备文件路径' },
      local: { type: 'string', description: '本地保存路径' },
      serial: { type: 'string', description: '设备序列号' },
    },
    required: ['remote', 'local'],
    additionalProperties: false,
  },
  handler: async (args) => filePull(loadConfig(), {
    remote: args?.remote,
    local: args?.local,
    serial: args?.serial ?? null,
  }),
});

/** 尚未接入的工具 → 所属批次 */
export const PENDING_TOOLS = {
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
 * @param {{onStage?: (stage: string) => void, signal?: AbortSignal}} [hooks] 长任务的阶段回调 / 取消信号
 * @returns {Promise<{ok: boolean, data: any, error: {code: string, message: string, hint?: string, data?: any} | null}>}
 */
export async function callTool(name, args = {}, hooks = {}) {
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
          hint: '该能力正在从 Python 迁移到 JS，当前批次开放环境检测、设备列表与模拟器启停',
        },
      };
    }
    return { ok: false, data: null, error: { code: 'E_TOOL_UNKNOWN', message: `未知工具: ${name}` } };
  }

  try {
    const data = await def.handler(args ?? {}, hooks);
    return { ok: true, data: data ?? null, error: null };
  } catch (error) {
    return { ok: false, data: null, error: toErrorPayload(error) };
  }
}
