/**
 * 掌测舱 IPC 主进程服务（批 0）
 *
 * 注册 testbay:call / testbay:status / testbay:stop，统一返回 {ok,data,error}；
 * app 退出时 kill 子进程，避免残留 Python 进程。
 */
import { ipcMain, app } from 'electron';
import { createTestbayBridge } from './testbayBridge.node.js';

let bridge = null;

export function initTestbayMain() {
  if (bridge) return bridge;
  bridge = createTestbayBridge({
    appPath: app.getAppPath(),
    isPackaged: app.isPackaged,
    resourcesPath: process.resourcesPath,
    logger: (...args) => console.log(...args),
  });

  ipcMain.handle('testbay:call', async (_event, { name, args } = {}) => {
    return bridge.call(name, args || {});
  });

  ipcMain.handle('testbay:status', async () => bridge.status());

  ipcMain.handle('testbay:stop', async () => bridge.stop());

  return bridge;
}

export function cleanupTestbay() {
  bridge?.stop();
  bridge = null;
}
