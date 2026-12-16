import { createRequire } from "module";
import { ipcMain, app } from "electron";
import log from "electron-log";
import path from "path";
import fs from "node:fs";

const require = createRequire(import.meta.url);
const { autoUpdater } = require("electron-updater");

function normalizeBase(base) {
  if (!base) return "";
  return base.endsWith("/") ? base : base + "/";
}

function getUpdateBaseUrl() {
  // 1) 生产：读 resources/update-config.json
  try {
    const cfgPath = path.join(process.resourcesPath, "update-config.json");
    const raw = fs.readFileSync(cfgPath, "utf8");
    const cfg = JSON.parse(raw);
    if (cfg?.base && typeof cfg.base === "string") return normalizeBase(cfg.base);
  } catch {
    // ignore
  }

  // 2) 开发兜底：env
  if (process.env.VITE_UPDATE_URL) return normalizeBase(process.env.VITE_UPDATE_URL);

  return "";
}

function computeFeedUrl(base) {
  if (!base) return "";

  if (process.platform === "darwin") {
    return `${base}mac/${process.arch}/`;
  }

  if (process.platform === "win32") {
    return `${base}win/x64/`;
  }

  return "";
}

let checkInterval = null;
let cachedUpdateInfo = null;
let isCheckingUpdate = false;
let isInstallingUpdate = false;

function parseReleaseNotesPayload(rawNotes) {
  if (typeof rawNotes === "object" && rawNotes !== null) {
    return rawNotes;
  }
  if (typeof rawNotes === "string") {
    try {
      return JSON.parse(rawNotes);
    } catch {
      log.warn("releaseNotes 解析 JSON 失败，当作纯文本处理");
      return { notes: rawNotes, isForce: rawNotes.includes("[FORCE]") };
    }
  }
  return {};
}

export function initUpdater(mainWindow, options = {}) {
  const { prepareForUpdateInstall } = options;
  log.info("electron-log file =", log.transports.file.getFile().path);
  autoUpdater.logger = log;
  autoUpdater.autoDownload = false;

  const safeSendToMainWindow = (channel, ...args) => {
    if (!mainWindow || mainWindow.isDestroyed() || mainWindow.webContents.isDestroyed()) {
      return false;
    }
    try {
      mainWindow.webContents.send(channel, ...args);
      return true;
    } catch (err) {
      log.warn(`向主窗口发送 ${channel} 失败:`, err?.message ?? String(err));
      return false;
    }
  };

  if (!app.isPackaged) {
    autoUpdater.forceDevUpdateConfig = true;
    const devConfigPath = path.join(process.cwd(), "dev-app-update.yml");
    autoUpdater.updateConfigPath = devConfigPath;
    log.info("开发模式配置路径已修正:", devConfigPath);
  }

  const base = getUpdateBaseUrl();
  const feed = computeFeedUrl(base);

  if (feed) {
    autoUpdater.setFeedURL({
      provider: "generic",
      url: feed,
      // 阿里云 OSS 不支持 HTTP 多段 Range（multipart/byteranges），
      // 关闭后 electron-updater 会改用单段 Range 分块拉取，避免增量下载失败回退全量。
      useMultipleRangeRequest: false,
    });
  } else {
    log.warn("autoUpdater feedURL not set (missing update-config.json base?)");
  }

  const checkUpdate = () => {
    if (isCheckingUpdate || isInstallingUpdate) return;
    isCheckingUpdate = true;
    autoUpdater.checkForUpdates().catch((err) => {
      log.error("例行检查失败:", err?.message ?? String(err));
    }).finally(() => {
      isCheckingUpdate = false;
    });
  };

  if (checkInterval) clearInterval(checkInterval);
  checkInterval = setInterval(checkUpdate, 2 * 60 * 60 * 1000);

  autoUpdater.on("before-quit-for-update", () => {
    app["__isQuittingForUpdate"] = true;
  });

  autoUpdater.on("update-available", (info) => {
    const parsedNotes = parseReleaseNotesPayload(info.releaseNotes);

    cachedUpdateInfo = {
      version: info.version,
      notes: parsedNotes.notes || "",
      isForce: !!parsedNotes.isForce,
      publishDate: parsedNotes.publishDate || "",
    };

    log.info("准备向前端发送格式化后的数据:", cachedUpdateInfo);
    sendUpdateToRenderer();
  });

  const sendUpdateToRenderer = () => {
    if (cachedUpdateInfo && mainWindow && !mainWindow.isDestroyed()) {
      log.info("正在向窗口发送信号, 窗口标题:", mainWindow.getTitle());
      safeSendToMainWindow("update-available", cachedUpdateInfo);
    } else {
      log.error("无法发送信号：mainWindow 丢失、销毁或缓存为空");
    }
  };

  ipcMain.on("renderer-ready-for-update", () => {
    log.info("渲染进程报告：已准备就绪，正在检查是否有缓存的更新信息...");
    if (cachedUpdateInfo) sendUpdateToRenderer();
    else checkUpdate();
  });

  ipcMain.on("renderer-confirmed-receipt", () => {
    log.info("!!! 确认：渲染进程已经收到了更新信号 !!!");
  });

  autoUpdater.on("update-not-available", (info) => {
    log.info("已经是最新版:", info.version);
    safeSendToMainWindow("update-not-available", info.version);
  });

  autoUpdater.on("error", (err) => {
    log.error("更新器报错:", err);
    safeSendToMainWindow("updater-error", err?.message ?? String(err));
  });

  autoUpdater.on("download-progress", (progressObj) => {
    safeSendToMainWindow("download-progress", Math.floor(progressObj.percent));
  });

  autoUpdater.on("update-downloaded", (info) => {
    log.info("更新下载完成");
    const parsedNotes = parseReleaseNotesPayload(info.releaseNotes);
    const isForce = Boolean(parsedNotes.isForce || cachedUpdateInfo?.isForce);
    safeSendToMainWindow("update-downloaded", { isForce });
  });

  ipcMain.on("check-for-update", () => {
    checkUpdate();
  });

  ipcMain.on("start-download", () => {
    log.info("用户点击：开始下载更新");
    autoUpdater.downloadUpdate().catch((err) => {
      log.error("下载更新失败:", err?.message ?? String(err));
      safeSendToMainWindow("updater-error", err?.message ?? String(err));
    });
  });

  ipcMain.on("install-now", () => {
    if (isInstallingUpdate) return;
    isInstallingUpdate = true;
    log.info("用户点击：立即重启安装");

    // 推迟到下一轮事件循环执行，脱离当前 IPC 回调栈（规避 Windows 无边框窗口销毁 0xc000041d）
    setTimeout(async () => {
      try {
        if (typeof prepareForUpdateInstall === "function") {
          const canProceed = await prepareForUpdateInstall();
          if (canProceed === false) {
            log.info("用户取消了未保存确认，中止本次重启安装");
            isInstallingUpdate = false;
            return;
          }
        }

        app["__isQuittingForUpdate"] = true;
        if (process.platform === "win32") {
          // Windows 采用静默覆盖 + 自动拉起，体验对齐 macOS
          autoUpdater.quitAndInstall(true, true);
          // 兜底：若安装器已拉起但 Electron 退出被未知句柄拖住，2.5 秒后强制退出释放目录锁
          const forceExitTimer = setTimeout(() => {
            log.warn("Windows 更新退出超时，执行 app.exit(0) 释放安装目录锁");
            app.exit(0);
          }, 2500);
          forceExitTimer.unref?.();
        } else {
          autoUpdater.quitAndInstall();
        }
      } catch (err) {
        log.error("执行重启安装失败:", err);
        isInstallingUpdate = false;
        app["__isQuittingForUpdate"] = false;
        safeSendToMainWindow("updater-error", err?.message ?? String(err));
      }
    }, 0);
  });
}

export function stopUpdater() {
  if (checkInterval) {
    clearInterval(checkInterval);
    checkInterval = null;
  }
}