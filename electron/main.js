import { app, BrowserWindow, Menu, ipcMain, shell, clipboard, dialog, nativeImage } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { installProcessOutputSafety } from './processOutputSafety.node.js';
import { writeStartupFailure } from './startupFailure.node.js';

import { initUpdater, stopUpdater } from './updater.js';
import { WindowManager } from './windowManager.js';
import { initAmindMain } from './amind/ipcMain.node.js';
import { initGeneratorMain } from './generator/ipcMain.node.js';
import { initReportMain } from './generator/reportMain.node.js';
import { initProjectFilesMain } from './projectFiles.node.js';
import { initLspMain, cleanupLsp } from './lsp/pyrightServer.js';
import { initPythonRunnerMain, cleanupPythonRunner } from './pythonRunner.js';
import { initTestbayMain, cleanupTestbay } from '../testbay/main/index.js';
import {
  handleMindMcpRendererProgress,
  handleMindMcpRendererReady,
  handleMindMcpRendererResponse,
  initMindMcpAppBridgeServer,
} from './mcp/appBridgeServer.node.js';
import {
  getMindOperationStatus,
  resumeMindControlStoppedOperations,
  resumeMindOperations,
  stopMindOperation,
  updateMindOperationProgressForWindow,
} from './mcp/mindOperationManager.node.js';
import {
  approveMindAgentControlRestore,
  getMindAgentControlState,
  rejectMindAgentControlRestore,
  revokeMindAgentControl,
} from './mcp/mindAgentControlManager.node.js';
import {
  ASYNCTEST_MIND_MCP_CAPABILITY_REVISION,
  ASYNCTEST_MIND_MCP_PROTOCOL_REVISION,
  ASYNCTEST_MIND_MCP_RESPONSE_PROFILE,
  ASYNCTEST_MIND_MCP_TIMEZONE,
  ASYNCTEST_MIND_MCP_UPDATED_AT,
  ASYNCTEST_MIND_MCP_VERSION,
  startMindMcpStdioServer,
} from './mcp/asynctest-mind-mcp.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
installProcessOutputSafety();
const rustEngine = require('../src-rust/index.cjs');
const isDevelopmentRuntime = !app.isPackaged;
const defaultUserDataPath = app.getPath('userData');
const recentFallbackUserDataPaths = [];
const configuredRuntimeDataRoot = String(process.env.ASYNCTEST_RUNTIME_DATA_ROOT || '').trim();

if (configuredRuntimeDataRoot) {
  if (!path.isAbsolute(configuredRuntimeDataRoot)) {
    throw new Error('ASYNCTEST_RUNTIME_DATA_ROOT must be an absolute path');
  }
  const runtimeUserDataPath = path.join(configuredRuntimeDataRoot, 'user-data');
  const runtimeSessionDataPath = path.join(configuredRuntimeDataRoot, 'session-data');
  fs.mkdirSync(runtimeUserDataPath, { recursive: true });
  fs.mkdirSync(runtimeSessionDataPath, { recursive: true });
  recentFallbackUserDataPaths.push(defaultUserDataPath);
  app.setPath('userData', runtimeUserDataPath);
  app.setPath('sessionData', runtimeSessionDataPath);
}

// 开发版必须拥有独立的本地身份。否则它会与正式版共享 userData 和单实例锁，
// 导致后启动的应用立即退出，并让 Cookie、IndexedDB、MCP 状态等互相污染。
if (isDevelopmentRuntime) {
  app.setName('AsyncTest Dev');
  if (!configuredRuntimeDataRoot) {
    recentFallbackUserDataPaths.push(defaultUserDataPath);
    const developmentUserDataPath = path.join(app.getPath('appData'), 'async-test-dev');
    fs.mkdirSync(developmentUserDataPath, { recursive: true });
    app.setPath('userData', developmentUserDataPath);
  }
}

if (process.argv.includes('--asynctest-mind-mcp')) {
  if (process.platform === 'darwin') {
    app.setActivationPolicy?.('accessory');
    app.dock?.hide?.();
  }
  startMindMcpStdioServer();
  await new Promise(() => {});
}

let mainWindow = null;
let windowManager = null;
let isQuitting = false;
let isQuitApproved = false;
let pendingAppQuitPromise = null;
let mainCloseRequestedFromRenderer = false;
let mindNodesClipboardPayload = null;
let mindNodesClipboardText = null;
let mindMcpBridge = null;
let reportMain = null;

// amind 主模块实例（必须由 initAmindMain 返回 openFileInWindow 等能力）
let amindMain = null;

// ===== 单实例锁（Windows 必需）=====
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  // 立即退出，避免第二实例继续初始化窗口/端口/管道导致更新交接期异常
  app.exit(0);
}

// ===== 打开文件：多入口统一调度（pending + 去重，避免兜底重复触发）=====
const pendingOpenQueue = []; // { abs, source }
const scheduledAbsSet = new Set(); // 同一�� abs 只 schedule 一次（open-file/argv/second-instance）
let gotMacOpenFileEventThisLaunch = false;

function isQuittingForUpdate() {
  return app['__isQuittingForUpdate'] === true;
}

function extractAmindPathsFromArgv(argv) {
  if (!Array.isArray(argv)) return [];
  // 支持一次传多个文件
  return argv.filter(a => typeof a === 'string' && a.toLowerCase().endsWith('.amind'));
}

function extractAmindPathsFromEnv() {
  const raw = process.env.AMIND_OPEN;
  if (typeof raw !== 'string' || !raw.trim()) return [];

  // 允许 AMIND_OPEN="/a.amind:/b.amind"
  const parts = raw.split(':').map(s => s.trim()).filter(Boolean);
  return parts.filter(p => p.toLowerCase().endsWith('.amind'));
}

function scheduleOpenAmind(filePath, source) {
  if (!filePath) return;

  const abs = path.resolve(filePath);

  // 兜底不重复触发：同一个 abs 生命周期只 schedule 一次
  if (scheduledAbsSet.has(abs)) return;
  scheduledAbsSet.add(abs);

  pendingOpenQueue.push({ abs, source });

  if (app.isReady() && windowManager && amindMain) {
    flushPendingOpenQueue().catch(console.error);
  }
}

async function flushPendingOpenQueue() {
  if (!windowManager || !amindMain) return;

  while (pendingOpenQueue.length) {
    const { abs } = pendingOpenQueue.shift();

    // 处理前先移除 scheduled 标记：保证同一文件以后还能再次 schedule（例如窗口关闭后重新双击）
    scheduledAbsSet.delete(abs);

    await amindMain.openFileInWindow(abs);
  }
}

// ===== 平台入口事件 =====

// mac：Finder 双击 / Dock Recent / 打开方式
if (process.platform === 'darwin') {
  app.on('open-file', (event, filePath) => {
    event.preventDefault();
    gotMacOpenFileEventThisLaunch = true;
    scheduleOpenAmind(filePath, 'mac:open-file');
  });
}

// win/linux：第二实例（已打开时再次双击文件）
// mac 也可能触发（比如命令行重复启动）
app.on('second-instance', async (event, argv) => {
  const files = extractAmindPathsFromArgv(argv);
  if (files.length) {
    for (const f of files) scheduleOpenAmind(f, 'second-instance');
  } else {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
      mainWindow.focus();
    }
  }
});

// ===== 创建主窗口 =====
async function createMainWindow() {
  const configuredDevServerURL = String(process.env.ASYNCTEST_DEV_SERVER_URL || '').trim();
  if (configuredDevServerURL && !/^https?:\/\//i.test(configuredDevServerURL)) {
    throw new Error('ASYNCTEST_DEV_SERVER_URL must use http or https');
  }
  windowManager = new WindowManager({
    preloadPath: path.join(__dirname, 'preload.js'),
    isDev: isDevelopmentRuntime,
    devBaseURL: configuredDevServerURL || 'http://localhost:3333',
    prodIndexHTML: path.join(__dirname, '../dist/index.html'),
  });

  mainWindow = await windowManager.createOrFocus('main', {
    width: 1600,
    height: 820,
    minWidth: 1300,
    minHeight: 820,
    trafficLightPosition: { x: 12, y: 12 },
    openDevTools: true,
    title: isDevelopmentRuntime ? 'AsyncTest Dev' : 'AsyncTest',
    frameless: true,
    nativeHeaderless: true,
    query: { windowKey: 'main' },
    route: '/',
    onReadyToShow: (win) => {
      if (process.platform === 'darwin') {
        win.setWindowButtonVisibility(false);
      }
    },
    closeBehavior: 'platform',
  });

  // 主窗口关闭策略：mac 默认 hide 而不是退出
  mainWindow.on('close', (event) => {
    if (isQuitting || isQuittingForUpdate()) return;
    if (process.platform === 'darwin') {
      event.preventDefault();
      mainWindow?.hide();
      return;
    }

    const shouldQuit = mainCloseRequestedFromRenderer || !!mainWindow?.isVisible();
    mainCloseRequestedFromRenderer = false;
    if (!shouldQuit) {
      event.preventDefault();
      return;
    }

    event.preventDefault();
    void requestAppQuit();
  });

  return mainWindow;
}

function isManagedWindowVisible(win) {
  return !!win && !win.isDestroyed() && !win.isMinimized() && win.isVisible();
}

function isManagedWindowHidden(win) {
  return !!win && !win.isDestroyed() && !win.isMinimized() && !win.isVisible();
}

function getManagedWindowEntries() {
  if (!windowManager) return [];
  return windowManager
    .listKeys()
    .map((key) => [key, windowManager.get(key)])
    .filter((entry) => !!entry[1]);
}

function shouldRestoreMainWindowOnActivate() {
  const managedEntries = getManagedWindowEntries();
  if (managedEntries.some(([, win]) => isManagedWindowVisible(win))) {
    return false;
  }

  const childWindowsHiddenOrClosed = managedEntries
    .filter(([key]) => key !== 'main')
    .every(([, win]) => isManagedWindowHidden(win));

  const main = mainWindow && !mainWindow.isDestroyed() ? mainWindow : null;
  const mainHiddenOrClosed = !main || isManagedWindowHidden(main);

  return childWindowsHiddenOrClosed && mainHiddenOrClosed;
}

function getManagedChildWindowKeys() {
  if (!windowManager) return [];
  return windowManager.listKeys().filter((key) => key !== 'main');
}

function resolveWindowKeyFromWebContents(webContents) {
  if (!windowManager || !webContents) return null;
  for (const key of windowManager.listKeys()) {
    const win = windowManager.get(key);
    if (win?.webContents === webContents) return key;
  }
  return null;
}

async function requestAppQuit() {
  if (isQuitApproved || isQuittingForUpdate()) {
    isQuitting = true;
    return true;
  }

  if (pendingAppQuitPromise) {
    return await pendingAppQuitPromise;
  }

  pendingAppQuitPromise = (async () => {
    try {
      for (const key of getManagedChildWindowKeys()) {
        // 掌测舱是「隐藏式关闭」窗口，退出时不需要向它确认，交给 app.quit 统一收尾
        if (key === 'testbay-workbench') continue;
        const childWin = windowManager?.get(key);
        if (!childWin) continue;

        windowManager?.bringToFront(key);
        const closed = await windowManager.requestManagedClose(key);
        if (!closed) {
          isQuitting = false;
          return false;
        }
      }

      isQuitApproved = true;
      isQuitting = true;
      app.quit();
      return true;
    } catch (error) {
      console.error('requestAppQuit failed', error);
      isQuitting = false;
      return false;
    } finally {
      pendingAppQuitPromise = null;
    }
  })();

  return await pendingAppQuitPromise;
}

// ===== 通用 IPC（放 createMainWindow 外，防重复绑定）=====
ipcMain.on('open-url', (event, url) => {
  if (typeof url !== 'string') return;
  try {
    const target = new URL(url);
    if (target.protocol !== 'http:' && target.protocol !== 'https:') return;
    void shell.openExternal(target.href).catch(() => {
      console.warn('Unable to open external web link');
    });
  } catch { /* Ignore malformed URLs from renderer content. */ }
});
ipcMain.handle('ping', async () => 'pong');

function normalizeClipboardPlainText(value) {
  return typeof value === 'string' ? value.replace(/\r\n/g, '\n').replace(/\r/g, '\n') : '';
}

ipcMain.handle('clipboard:writeMindNodes', async (event, { text, payload } = {}) => {
  if (typeof payload !== 'string' || !payload) return false;
  const plainText = typeof text === 'string' ? text : '';
  clipboard.writeText(plainText);
  mindNodesClipboardText = normalizeClipboardPlainText(plainText);
  mindNodesClipboardPayload = payload;
  return true;
});

ipcMain.handle('clipboard:readMindNodes', async () => {
  if (!mindNodesClipboardPayload) return null;
  if (normalizeClipboardPlainText(clipboard.readText()) !== mindNodesClipboardText) return null;
  return mindNodesClipboardPayload;
});

ipcMain.handle('clipboard:readMindPastePayload', async (event, options = {}) => {
  const probeOnly = Boolean(options?.probeOnly);
  const text = clipboard.readText() || '';
  const hasNodePayload = Boolean(
    mindNodesClipboardPayload && normalizeClipboardPlainText(text) === mindNodesClipboardText
  );
  const image = clipboard.readImage();
  const hasImage = !image.isEmpty();
  if (probeOnly) {
    return {
      hasContent: hasNodePayload || hasImage || text.trim().length > 0,
      hasNodePayload,
      hasImage,
      hasText: text.trim().length > 0,
    };
  }
  return {
    nodePayload: hasNodePayload ? mindNodesClipboardPayload : null,
    text,
    hasImage,
    imagePngBase64: hasImage ? image.toPNG().toString('base64') : null,
  };
});

ipcMain.handle('clipboard:writePngImage', async (event, { bytes } = {}) => {
  if (!bytes) return false;
  const buffer = Buffer.isBuffer(bytes)
    ? bytes
    : bytes instanceof Uint8Array
      ? Buffer.from(bytes)
      : Array.isArray(bytes)
        ? Buffer.from(bytes)
        : null;
  if (!buffer || !buffer.length) return false;
  const image = nativeImage.createFromBuffer(buffer);
  if (image.isEmpty()) return false;
  clipboard.writeImage(image);
  return true;
});

ipcMain.on('set-traffic-lights', (event, visible) => {
  if (mainWindow && process.platform === 'darwin') {
    mainWindow.setWindowButtonVisibility(visible);
  }
});

ipcMain.handle('wm:open', async (event, options) => {
  const opts = options || {};
  const { key } = opts;
  if (!key) throw new Error('wm:open 缺少 key（窗口唯一标识）');
  const existedBefore = windowManager.has(key);

  const config = {
    ...opts,
    parentKey: Object.prototype.hasOwnProperty.call(opts, 'parentKey') ? opts.parentKey : null,
    query: {
      ...(opts.query || {}),
      windowKey: key,
    },
  };

  const win = await windowManager.createOrFocus(key, config);
  if (!existedBefore) {
    // 掌测舱：关闭按钮只隐藏窗口，不销毁。
    //
    // Windows 上销毁这个 frameless 窗口时，Chromium 的窗口回调会抛未处理异常
    // （事件日志：electron.exe 0xc000041d STATUS_FATAL_USER_CALLBACK_EXCEPTION），
    // 把整个主进程打崩 —— 用户看到的就是「点 X 后整个 AsyncTest 都退出了」。
    // 改成隐藏既绕开该崩溃路径，又能保留页面与设备/链路状态，重新进入即秒开。
    if (key === 'testbay-workbench') {
      win.on('close', (event) => {
        if (isQuitting || isQuitApproved || isQuittingForUpdate()) return;
        event.preventDefault();
        win.hide();
      });
    }
    win.once('closed', () => {
      // 退出或更新重装期间严禁反向拉起主窗口，避免窗口销毁竞态引发 Windows 崩溃
      if (isQuitting || isQuitApproved || isQuittingForUpdate()) return;
      // 兜底：关掉子窗口后，若主窗口不可见，立即恢复，避免「像整个 app 都退了」
      if (key !== 'main' && mainWindow && !mainWindow.isDestroyed() && !mainWindow.isVisible()) {
        mainWindow.show();
        mainWindow.focus();
      }
    });
  }
  const shouldKeepMainVisible = key === 'admin-debug-console' || opts.hideMainOnOpen === false;
  if (!existedBefore && !shouldKeepMainVisible) {
    windowManager.hide('main');
  }
  return { key, id: win.id };
});

/**
 * 关闭子窗口（Windows 安全版）。
 *
 * 直接在当前 IPC 回调栈里同步 win.close()，会同步销毁 webContents/窗口，
 * Windows 上偶发 0xc000041d（STATUS_FATAL_USER_CALLBACK_EXCEPTION）把主进程打崩
 * —— 事件日志已抓到 3 次（掌测舱点 X 关闭时）。
 * 推迟到下一轮事件循环，让当前消息回调先返回，规避销毁期竞态。
 */
function closeChildWindowSafely(key) {
  setTimeout(() => {
    try {
      const win = windowManager?.get(key);
      if (win && !win.isDestroyed()) win.close();
    } catch (error) {
      console.warn('[wm] deferred close failed', key, error?.message || error);
    }
  }, 0);
}

ipcMain.handle('wm:control', async (event, { key, action }) => {
  if (!key || !action) return false;
  const senderKey = resolveWindowKeyFromWebContents(event.sender);
  if (senderKey && senderKey !== key) {
    console.warn('[wm:control] blocked cross-window control request', { senderKey, targetKey: key, action });
    return false;
  }

  switch (action) {
    case 'minimize':
      windowManager.minimize(key);
      return true;
    case 'maximizeToggle':
      windowManager.maximizeToggle(key);
      return true;
    case 'close':
      if (process.platform === 'win32' && key.startsWith('mind:')) {
        return await windowManager.requestManagedClose(key);
      }
      if (key === 'main' && senderKey === 'main') {
        mainCloseRequestedFromRenderer = true;
      }
      if (key === 'main') {
        windowManager.close(key);
      } else {
        closeChildWindowSafely(key);
      }
      return true;
    case 'hide':
      windowManager.hide(key);
      return true;
    default:
      return false;
  }
});

ipcMain.handle('wm:closeResponse', async (event, { key, allow }) => {
  const senderKey = resolveWindowKeyFromWebContents(event.sender);
  if (senderKey && senderKey !== key) {
    console.warn('[wm:closeResponse] blocked mismatched close response', { senderKey, targetKey: key, allow: !!allow });
    return false;
  }
  return windowManager.resolveCloseRequest(key, !!allow);
});

ipcMain.handle('mind:mcpResponse', async (event, payload = {}) => {
  const senderKey = resolveWindowKeyFromWebContents(event.sender);
  if (!senderKey?.startsWith('mind:')) return false;
  return handleMindMcpRendererResponse(senderKey, payload);
});

ipcMain.handle('mind:mcpRendererReady', async (event, payload = {}) => {
  const senderKey = resolveWindowKeyFromWebContents(event.sender);
  if (!senderKey?.startsWith('mind:')) return false;
  return handleMindMcpRendererReady(senderKey, payload);
});

function resolveMindDocumentOperationKey(senderKey, payload = {}) {
  const docId = typeof payload?.docId === 'string' ? payload.docId.trim() : '';
  return docId ? `${senderKey}#${docId}` : senderKey;
}

ipcMain.handle('mind:mcpStopOperation', async (event, payload = {}) => {
  const senderKey = resolveWindowKeyFromWebContents(event.sender);
  if (!senderKey?.startsWith('mind:')) return false;
  const operationKey = resolveMindDocumentOperationKey(senderKey, payload);
  const result = stopMindOperation(operationKey, payload?.reason || 'user');
  event.sender.send('mind:mcp-operation', {
    status: 'stopped',
    transactionId: result.transactionId,
    totalCount: result.totalCount,
    completedCount: result.completedCount,
    currentNodeId: null,
  });
  return result;
});

ipcMain.handle('mind:mcpResumeOperations', async (event, payload = {}) => {
  const senderKey = resolveWindowKeyFromWebContents(event.sender);
  if (!senderKey?.startsWith('mind:')) return false;
  const result = resumeMindOperations(resolveMindDocumentOperationKey(senderKey, payload));
  event.sender.send('mind:mcp-operation', { status: 'idle', transactionId: null });
  return result;
});

ipcMain.handle('mind:mcpGetOperationStatus', async (event, payload = {}) => {
  const senderKey = resolveWindowKeyFromWebContents(event.sender);
  if (!senderKey?.startsWith('mind:')) return { status: 'idle', blocked: false };
  return getMindOperationStatus(resolveMindDocumentOperationKey(senderKey, payload));
});

ipcMain.handle('mind:mcpUpdateOperationProgress', async (event, payload = {}) => {
  const senderKey = resolveWindowKeyFromWebContents(event.sender);
  if (!senderKey?.startsWith('mind:')) return false;
  const operationKey = resolveMindDocumentOperationKey(senderKey, payload);
  const currentStatus = getMindOperationStatus(operationKey);
  if (currentStatus.blocked) return currentStatus;
  const status = updateMindOperationProgressForWindow(operationKey, payload);
  handleMindMcpRendererProgress(senderKey, {
    ...payload,
    transactionId: status.transactionId,
  });
  event.sender.send('mind:mcp-operation', status);
  return status;
});

ipcMain.handle('mind:mcpGetControlStatus', async () => {
  return getMindAgentControlState();
});

ipcMain.handle('mind:mcpExitControl', async () => {
  const controlStateBeforeExit = getMindAgentControlState();
  const mindOperationKeys = [...new Set([
    ...(controlStateBeforeExit.executingWindowKeys || []),
    ...(controlStateBeforeExit.lockedWindowKeys || []),
  ])];
  const result = revokeMindAgentControl('user-exited-control');
  for (const operationKey of mindOperationKeys) {
    stopMindOperation(operationKey, 'control-exited');
  }
  return result;
});

ipcMain.handle('mind:mcpApproveControlRestore', async () => {
  // 退出控制后活动记录已清空，按窗口实际停止原因恢复，避免残留阻止标记。
  resumeMindControlStoppedOperations();
  return approveMindAgentControlRestore();
});

ipcMain.handle('mind:mcpRejectControlRestore', async () => {
  return rejectMindAgentControlRestore();
});

ipcMain.handle('wm:close', async (event, key) => {
  if (!key) return false;
  const senderKey = resolveWindowKeyFromWebContents(event.sender);
  if (senderKey && senderKey !== key) {
    console.warn('[wm:close] blocked cross-window close request', { senderKey, targetKey: key });
    return false;
  }
  if (process.platform === 'win32' && key.startsWith('mind:')) {
    return await windowManager.requestManagedClose(key);
  }
  if (key === 'main' && senderKey === 'main') {
    mainCloseRequestedFromRenderer = true;
  }
  if (key === 'main') {
    windowManager.close(key);
  } else {
    closeChildWindowSafely(key);
  }
  return true;
});

ipcMain.handle('wm:focus', async (event, key) => {
  if (!key) return false;
  windowManager.focus(key);
  return true;
});

ipcMain.handle('wm:list', async () => {
  return windowManager.listKeys();
});

// 查询窗口当前是否最大化（renderer 初始化窗口控制按钮图标用）
ipcMain.handle('wm:isMaximized', async (event, key) => {
  if (!key) return false;
  const win = windowManager.get(key);
  return win ? win.isMaximized() : false;
});

ipcMain.handle('wm:sendTo', async (event, { targetKey, channel, payload }) => {
  if (!targetKey || !channel) return false;
  windowManager.sendTo(targetKey, channel, payload);
  return true;
});

ipcMain.handle('wm:broadcast', async (event, { channel, payload }) => {
  if (!channel) return false;
  windowManager.broadcast(channel, payload);
  return true;
});

function quoteTomlString(value) {
  return JSON.stringify(String(value));
}

function getMindMcpLaunchConfig() {
  const scriptPath = path.join(app.getAppPath(), 'electron/mcp/asynctest-mind-mcp.mjs');
  const command = app.isPackaged
    ? process.execPath
    : (process.env.npm_node_execpath || process.env.NODE || 'node');
  const args = [scriptPath];
  const env = app.isPackaged ? { ELECTRON_RUN_AS_NODE: '1' } : {};
  const serverName = 'asynctest-mind';
  const toml = [
    `[mcp_servers.${serverName}]`,
    `command = ${quoteTomlString(command)}`,
    `args = [${args.map(quoteTomlString).join(', ')}]`,
    ...(Object.keys(env).length ? [`env = { ${Object.entries(env).map(([key, value]) => `${key} = ${quoteTomlString(value)}`).join(', ')} }`] : []),
  ].join('\n');
  const stdioJson = {
    [serverName]: {
      type: 'stdio',
      command,
      args,
      ...(Object.keys(env).length ? { env } : {}),
    },
  };

  return {
    serverName,
    transport: 'stdio',
    version: ASYNCTEST_MIND_MCP_VERSION,
    capabilityRevision: ASYNCTEST_MIND_MCP_CAPABILITY_REVISION,
    protocolRevision: ASYNCTEST_MIND_MCP_PROTOCOL_REVISION,
    updatedAt: ASYNCTEST_MIND_MCP_UPDATED_AT,
    timezone: ASYNCTEST_MIND_MCP_TIMEZONE,
    responseProfile: ASYNCTEST_MIND_MCP_RESPONSE_PROFILE,
    command,
    args,
    env,
    stdioJson,
    stdioJsonText: JSON.stringify(stdioJson, null, 2),
    codexToml: toml,
    note: 'Open AsyncTest before using this stdio MCP server.',
    connection: getMindAgentControlState(),
  };
}

ipcMain.handle('mcp:mindConfig', async () => {
  return getMindMcpLaunchConfig();
});

// 掌测舱的 IPC 与 MCP 配置全部由 testbay/main/ipc.js 注册（JS 化后无 Python 子进程）。

ipcMain.handle('wm:popupMenu', async (event, options = {}) => {
  const browserWindow = BrowserWindow.fromWebContents(event.sender);
  if (!browserWindow) return null;
  const items = Array.isArray(options.items) ? options.items : [];
  if (!items.length) return null;

  return await new Promise((resolve) => {
    let chosenId = null;
    let settled = false;
    const resolveOnce = (value) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };
    const buildMenuItems = (menuItems = []) =>
      menuItems.map((item) => {
        if (item?.type === 'separator') {
          return { type: 'separator' };
        }
        const template = {
          label: item.label,
          enabled: item.enabled !== false,
        };
        if (typeof item.accelerator === 'string' && item.accelerator.trim()) {
          template.accelerator = item.accelerator.trim();
          template.registerAccelerator = false;
        }
        if (Array.isArray(item.submenu) && item.submenu.length) {
          template.submenu = Menu.buildFromTemplate(buildMenuItems(item.submenu));
        } else {
          template.click = () => {
            chosenId = item.id ?? null;
            resolveOnce(chosenId);
          };
        }
        return template;
      });
    const menu = Menu.buildFromTemplate(
      buildMenuItems(items)
    );
    menu.popup({
      window: browserWindow,
      x: Number.isFinite(options.x) ? Math.round(options.x) : undefined,
      y: Number.isFinite(options.y) ? Math.round(options.y) : undefined,
      callback: () => resolveOnce(chosenId),
    });
  });
});

async function prepareForUpdateInstall() {
  // 1. 若有思维导图等需要未保存确认的子窗口，在拉起安装器之前先完成确认，
  //    避免 app.quit() 被 beforeClose 阻塞进而触发 NSIS 强杀进程。
  for (const key of getManagedChildWindowKeys()) {
    if (key === 'testbay-workbench') continue;
    const childWin = windowManager?.get(key);
    if (!childWin) continue;

    windowManager?.bringToFront(key);
    const closed = await windowManager.requestManagedClose(key);
    if (!closed) {
      return false;
    }
  }

  // 2. 确认进入更新退出阶段：标记状态、同步清理子进程与后台桥接，并先隐藏窗口减少闪烁与竞态
  isQuitApproved = true;
  isQuitting = true;
  app['__isQuittingForUpdate'] = true;

  stopUpdater();
  cleanupLsp();
  cleanupPythonRunner();
  cleanupTestbay();
  try { mindMcpBridge?.close?.(); } catch {}

  if (reportMain?.close) {
    await Promise.race([
      Promise.resolve(reportMain.close()).catch(() => {}),
      new Promise((resolve) => setTimeout(resolve, 1500)),
    ]);
  }

  for (const win of BrowserWindow.getAllWindows()) {
    try {
      if (win && !win.isDestroyed()) win.hide();
    } catch {}
  }

  return true;
}

// ===== App 生命周期 =====
let startupStage = '等待应用准备';
if (gotLock) {
app.whenReady().then(async () => {
  startupStage = '初始化报告服务';
  reportMain = await initReportMain();
  startupStage = '创建主窗口';
  const win = await createMainWindow();

  startupStage = '初始化功能模块';
  amindMain = initAmindMain({
    userDataPath: app.getPath('userData'),
    recentFallbackUserDataPaths,
    windowManager,
  });
  mindMcpBridge = initMindMcpAppBridgeServer({ amindMain, windowManager });

  initGeneratorMain(reportMain.service);
  initProjectFilesMain();
  initLspMain();
  initPythonRunnerMain();
  initTestbayMain();

  startupStage = '恢复待打开的文件';
  await flushPendingOpenQueue();

  const argvFiles = extractAmindPathsFromArgv(process.argv);
  const envFiles = isDevelopmentRuntime && argvFiles.length === 0 ? extractAmindPathsFromEnv() : [];

  const files = argvFiles.length ? argvFiles : envFiles;

  // mac：收到 open-file 就不处理 argv/env（避免重复）
  const shouldHandleCli = process.platform !== 'darwin' || gotMacOpenFileEventThisLaunch === false;

  if (shouldHandleCli && files.length) {
    for (const f of files) scheduleOpenAmind(f, argvFiles.length ? 'argv' : 'env');
    await flushPendingOpenQueue();
  }

  startupStage = '初始化自动更新';
  initUpdater(win, { prepareForUpdateInstall });
  ipcMain.emit('check-for-update');
}).catch(error => {
  const { message, logPath } = writeStartupFailure({
    error, stage: startupStage, version: app.getVersion(),
    userDataPath: app.getPath('userData'), fallbackDirectory: app.getPath('temp'),
  });
  try {
    dialog.showErrorBox('AsyncTest 启动失败', [
      '应用未能完成启动。请将此提示和日志文件发给开发人员。',
      `发生位置：${startupStage}`, `错误信息：${message}`,
      logPath ? `日志文件：${logPath}` : '日志无法保存，请保留此提示。',
    ].join('\n\n'));
  } finally { app.exit(1); }
});
}

app.on('activate', () => {
  if (shouldRestoreMainWindowOnActivate()) {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
      mainWindow.focus();
    } else {
      createMainWindow();
    }
  }
});

app.on('before-quit', (event) => {
  stopUpdater();
  cleanupLsp();
  cleanupPythonRunner();
  cleanupTestbay();
  if (isQuitApproved || isQuittingForUpdate()) {
    mindMcpBridge?.close?.();
    void reportMain?.close?.();
    isQuitting = true;
    return;
  }

  event.preventDefault();
  void requestAppQuit();
});

app.on('window-all-closed', () => {
});
