/**
 * 外部 Agent 的 MCP 配置生成（决策点 D1：保留，走 Electron 自带 Node）。
 *
 * 旧的 Python 方案要用户装 Python 3.11；现在配置指向 `testbay/main/mcp-server.js`，
 * 用 `process.execPath` + `ELECTRON_RUN_AS_NODE=1` 启动，用户零额外环境。
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));

/** MCP 服务端入口（随包分发） */
export const MCP_SERVER_FILENAME = 'mcp-server.js';

function quoteTomlString(value) {
  return `"${String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

/**
 * @param {{execPath?: string, appPath?: string, isPackaged?: boolean, resourcesPath?: string}} [runtime]
 */
export function buildMcpLaunchConfig(runtime = {}) {
  const execPath = runtime.execPath || process.execPath;
  const appPath = runtime.appPath || process.cwd();
  const isPackaged = Boolean(runtime.isPackaged);
  const serverPath = isPackaged
    ? path.join(appPath, 'testbay', 'main', MCP_SERVER_FILENAME)
    : path.join(HERE, MCP_SERVER_FILENAME);

  const serverName = 'cwz-testbay';
  const command = execPath;
  const args = [serverPath];
  // Electron 以 Node 模式启动脚本，不需要用户装 Node
  const env = { ELECTRON_RUN_AS_NODE: '1' };

  const stdioJson = {
    [serverName]: { type: 'stdio', command, args, env },
  };
  const toml = [
    `[mcp_servers.${serverName}]`,
    `command = ${quoteTomlString(command)}`,
    `args = [${args.map(quoteTomlString).join(', ')}]`,
    `env = { ${Object.entries(env).map(([key, value]) => `${key} = ${quoteTomlString(value)}`).join(', ')} }`,
  ].join('\n');

  let targetExists = false;
  try {
    targetExists = fs.statSync(serverPath).isFile();
  } catch {
    targetExists = false;
  }

  return {
    serverName,
    transport: 'stdio',
    mode: isPackaged ? 'packaged' : 'dev',
    command,
    args,
    env,
    serverPath,
    stdioJson,
    stdioJsonText: JSON.stringify(stdioJson, null, 2),
    codexToml: toml,
    targetExists,
    note: targetExists
      ? '使用 AsyncTest 内置 Node 运行，无需安装 Python 或 Node；外部 Agent 直连即可。'
      : 'MCP 服务端入口尚未随包分发（计划批 E 落地），配置已生成但暂时连不上。',
  };
}
