/**
 * 掌测舱 IPC 注册（主进程侧）。
 *
 * 与旧的 `testbayMain.node.js` 相比：不再有 Python 子进程，`call` 直接落到
 * `registry.callTool()`；`status` 语义从「子进程是否存活」改成「能力是否就绪」，
 * 但字段名保持兼容，UI 组件不用改。
 */

import fs from 'node:fs';

import { BrowserWindow, app, dialog, ipcMain } from 'electron';

import { loadConfig } from './core/config.js';
import { toErrorPayload } from './core/errors.js';
import { buildMcpLaunchConfig } from './mcp-config.js';
import { callTool } from './registry.js';

let registered = false;

/** 能力快照：字段名与旧 bridge 的 status 保持兼容 */
export function statusSnapshot() {
  /** @type {any} */
  let config = null;
  /** @type {string | null} */
  let configError = null;
  try {
    config = loadConfig();
  } catch (error) {
    configError = error instanceof Error ? error.message : String(error);
  }
  let adbReady = false;
  if (config) {
    try {
      adbReady = fs.statSync(config.adb).isFile();
    } catch {
      adbReady = false;
    }
  }
  return {
    running: true,
    pid: null,
    initialized: true,
    mode: 'in-process',
    command: 'in-process',
    args: [],
    cwd: process.cwd(),
    targetExists: adbReady,
    pending: 0,
    lastError: configError,
    stderrTail: configError ? [configError] : [],
    sdkRoot: config?.sdkRoot ?? null,
    adbPath: config?.adb ?? null,
  };
}

/** 注册全部 IPC handler（幂等，重复调用不重复注册） */
export function registerTestbayIpc() {
  if (registered) return;
  registered = true;

  ipcMain.handle('testbay:call', async (event, payload = {}) => {
    const { name, args } = payload || {};
    const sender = event.sender;
    // 长任务（启动模拟器）的阶段回调：直推渲染进程，UI 的进度条才有真实阶段。
    // `meta.avd` 让多开时能把「哪台在 booting」分开显示，不传的话两台会互相覆盖。
    return callTool(name, args || {}, {
      onStage: (stage, meta) => {
        if (!sender.isDestroyed()) sender.send('testbay:stage', { name, stage, ...(meta ?? {}) });
      },
      // SDK 安装这类任务要的是细粒度事件（下载百分比、解压输出），单独走一条通道
      onEvent: (detail) => {
        if (!sender.isDestroyed()) sender.send('testbay:event', { name, event: detail });
      },
    });
  });

  ipcMain.handle('testbay:status', async () => statusSnapshot());

  // 没有子进程可停；保留接口让 UI 的「停止」按钮不报错
  ipcMain.handle('testbay:stop', async () => ({ stopped: false, mode: 'in-process' }));

  // 截图：UI 直接拿 dataUrl 渲染。`compare` 像素对比本批未实现，传了也不报错。
  ipcMain.handle('testbay:screen', async (_event, args = {}) => {
    const payload = args && typeof args === 'object' ? args : {};
    return callTool('cwz_screen', {
      serial: payload.serial ?? null,
      out: payload.out ?? null,
    });
  });

  // APK / 文件读写都走系统对话框，主进程只返回绝对路径
  ipcMain.handle('testbay:pickFile', async (event, options = {}) => {
    const { mode = 'open', title, defaultPath } = options || {};
    const parent = BrowserWindow.fromWebContents(event.sender) || undefined;
    if (mode === 'save') {
      const result = await dialog.showSaveDialog(parent, { title: title || '选择保存位置', defaultPath });
      return { canceled: result.canceled, filePath: result.filePath || '' };
    }
    if (mode === 'directory') {
      const result = await dialog.showOpenDialog(parent, {
        title: title || '选择目录',
        defaultPath,
        properties: ['openDirectory'],
      });
      return { canceled: result.canceled, filePath: result.filePaths?.[0] || '' };
    }
    const filters = mode === 'apk'
      ? [{ name: 'APK 安装包', extensions: ['apk'] }, { name: '所有文件', extensions: ['*'] }]
      : [{ name: '所有文件', extensions: ['*'] }];
    const result = await dialog.showOpenDialog(parent, {
      title: title || '选择文件',
      defaultPath,
      filters,
      properties: ['openFile'],
    });
    return { canceled: result.canceled, filePath: result.filePaths?.[0] || '' };
  });

  ipcMain.handle('testbay:mcpConfig', async () => buildMcpLaunchConfig({
    execPath: process.execPath,
    appPath: app.getAppPath(),
    isPackaged: app.isPackaged,
    resourcesPath: process.resourcesPath,
  }));
}

/** 注销（测试或热重载用） */
export function unregisterTestbayIpc() {
  if (!registered) return;
  for (const channel of [
    'testbay:call',
    'testbay:status',
    'testbay:stop',
    'testbay:screen',
    'testbay:pickFile',
    'testbay:mcpConfig',
  ]) {
    ipcMain.removeHandler(channel);
  }
  registered = false;
}

/** 给外部调用方统一包装（保留旧命名，减少主工程改动） */
export function wrapToolError(error) {
  return { ok: false, data: null, error: toErrorPayload(error) };
}
