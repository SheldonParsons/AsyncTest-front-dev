/**
 * 掌测舱 IPC 主进程服务（批 0）
 *
 * 注册 testbay:call / testbay:status / testbay:stop，统一返回 {ok,data,error}；
 * app 退出时 kill 子进程，避免残留 Python 进程。
 */
import { ipcMain, app } from 'electron';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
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

  // 截图：结果落在系统临时目录（不污染项目），读回 PNG 转 data URL 供渲染进程直接预览
  ipcMain.handle('testbay:screen', async (_event, { serial, compare } = {}) => {
    const out = path.join(app.getPath('temp'), `testbay-screen-${Date.now()}.png`);
    const args = { out };
    if (serial) args.serial = serial;
    if (compare) args.compare = compare;
    const reply = await bridge.call('cwz_screen', args);
    if (!reply?.ok) return reply;
    try {
      const buf = await readFile(reply.data?.path || out);
      return {
        ...reply,
        data: { ...reply.data, dataUrl: `data:image/png;base64,${buf.toString('base64')}` },
      };
    } catch (error) {
      return {
        ok: false,
        data: null,
        error: { code: 'E_SCREEN_READ', message: String(error?.message || error) },
      };
    }
  });

  return bridge;
}

export function cleanupTestbay() {
  bridge?.stop();
  bridge = null;
}
