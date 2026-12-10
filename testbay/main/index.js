/**
 * 掌测舱主进程模块入口。
 *
 * 主工程只需要两行接线：
 *   import { initTestbayMain, cleanupTestbay } from '../testbay/main/index.js'
 *   app.whenReady() 后 initTestbayMain()；app 退出前 cleanupTestbay()
 */

import { clearConfigCache } from './core/config.js';
import { setStateDir } from './core/state.js';
import { registerTestbayIpc, statusSnapshot, unregisterTestbayIpc } from './ipc.js';
import { listToolNames } from './registry.js';

let initialized = false;

/**
 * @param {{stateDir?: string}} [options] 仅在测试或宿主要求时覆盖状态目录；
 *   默认沿用 `%LOCALAPPDATA%\cwz-testbay`，以便复用 Python 版留下的用户配置。
 */
export function initTestbayMain(options = {}) {
  if (initialized) return statusSnapshot();
  if (options.stateDir) setStateDir(options.stateDir);
  registerTestbayIpc();
  initialized = true;
  console.log('[testbay] in-process 模块已就绪，工具数:', listToolNames().length);
  return statusSnapshot();
}

export function cleanupTestbay() {
  unregisterTestbayIpc();
  clearConfigCache();
  initialized = false;
}

export function getTestbayStatus() {
  return statusSnapshot();
}

export { callTool, listTools } from './registry.js';
export { buildMcpLaunchConfig } from './mcp-config.js';
