#!/usr/bin/env node
/**
 * 掌测舱 MCP stdio 服务（决策点 D1）。
 *
 * 由外部 Agent 通过下面这行配置启动，不需要用户安装 Python 或 Node：
 *   command = <AsyncTest 的 electron.exe>
 *   args    = [<appPath>/testbay/main/mcp-server.js]
 *   env     = { ELECTRON_RUN_AS_NODE = "1" }
 *
 * 协议：JSON-RPC 2.0，一行一条消息。stdout 只写协议数据，日志一律走 stderr。
 */

import { createInterface } from 'node:readline';

import { callTool, listTools } from './registry.js';
import { abortAllInstalls } from './tools/sdk-install.js';

const SERVER_INFO = { name: 'cwz-testbay', version: '1.0.0' };
const SUPPORTED_PROTOCOLS = ['2025-06-18', '2025-03-26', '2024-11-05'];

/**
 * 注入给 Agent 的协作约定（MCP initialize 的标准 instructions 字段）。
 *
 * MCP 服务端不能直接和用户对话，只能靠这段约定让 Agent 学会「先问再做」：
 * 不写的话，Agent 会直接调工具装组件/开模拟器，不会告诉用户「缺什么、还能装
 * 别的 Android 版本、内存只够单开」。
 */
const INSTRUCTIONS = [
  '掌测舱（Android SDK / 模拟器）MCP 使用约定：',
  '1. 涉及掌测舱、Android SDK、模拟器、APK 安装的任务，开场先调用 cwz_guide（可传 goal）。',
  '2. cwz_guide 返回的 questions 必须逐条向用户提问（把 options 直接给用户选），不要替用户默认决定：'
    + '装不装缺失组件、装哪个 Android 版本、开几台模拟器、是否更换 SDK 目录。',
  '3. 用户选定后再调用对应工具（cwz_sdk_install / cwz_avd_create / cwz_device_start 等）；'
    + 'SDK 安装用 cwz_sdk_queue 轮询进度，不要连续重复调用 cwz_sdk_install。',
  '4. 动作执行完成后可再调用一次 cwz_guide 确认状态变化。',
].join('\n');

function write(message) {
  process.stdout.write(`${JSON.stringify(message)}\n`);
}

function reply(id, result) {
  write({ jsonrpc: '2.0', id, result });
}

function replyError(id, code, message) {
  write({ jsonrpc: '2.0', id, error: { code, message } });
}

async function handleRequest(message) {
  const { id, method, params } = message;
  switch (method) {
    case 'initialize': {
      const requested = params?.protocolVersion;
      const protocolVersion = SUPPORTED_PROTOCOLS.includes(requested) ? requested : SUPPORTED_PROTOCOLS[0];
      reply(id, {
        protocolVersion,
        capabilities: { tools: { listChanged: false } },
        serverInfo: SERVER_INFO,
        instructions: INSTRUCTIONS,
      });
      return;
    }
    case 'ping':
      reply(id, {});
      return;
    case 'tools/list':
      reply(id, { tools: listTools() });
      return;
    case 'tools/call': {
      const name = params?.name;
      const args = params?.arguments ?? {};
      const result = await callTool(name, args);
      reply(id, {
        content: [{ type: 'text', text: JSON.stringify(result) }],
        isError: result.ok === false,
      });
      return;
    }
    default:
      replyError(id, -32601, `未知方法: ${method}`);
  }
}

const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });

/**
 * 客户端断开 / 进程被要求退出：中止后台安装任务（会杀掉 sdkmanager 进程树）。
 * 不处理的话，`cwz_sdk_install` 的后台任务会把 sdkmanager 留成孤儿继续下 1GB。
 */
let shuttingDown = false;
function shutdown(reason) {
  if (shuttingDown) return;
  shuttingDown = true;
  const active = abortAllInstalls();
  if (active > 0) process.stderr.write(`[cwz-testbay] ${reason}，正在中止 ${active} 个安装任务…\n`);
  // 给子进程收尾一点时间；不能无限等，客户端可能已经走了
  setTimeout(() => process.exit(0), 1500).unref();
}

rl.on('close', () => shutdown('stdin 已关闭'));
process.on('SIGTERM', () => shutdown('收到 SIGTERM'));
process.on('SIGINT', () => shutdown('收到 SIGINT'));

rl.on('line', async (line) => {
  const text = line.trim();
  if (!text) return;
  let message;
  try {
    message = JSON.parse(text);
  } catch {
    process.stderr.write(`[cwz-testbay] 忽略非 JSON 输入: ${text.slice(0, 200)}\n`);
    return;
  }
  // 通知（无 id）不回包：notifications/initialized 等
  if (message.id === undefined || message.id === null) return;
  try {
    await handleRequest(message);
  } catch (error) {
    process.stderr.write(`[cwz-testbay] 处理失败: ${error?.stack || error}\n`);
    replyError(message.id, -32603, String(error?.message ?? error));
  }
});

process.stderr.write(`[cwz-testbay] MCP stdio 服务已启动，工具数: ${listTools().length}\n`);
