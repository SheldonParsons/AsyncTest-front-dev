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
