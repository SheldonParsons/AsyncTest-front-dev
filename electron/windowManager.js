import { app, BrowserWindow, dialog } from 'electron';

/**
 * WindowManager:
 * - create/get/close/focus/list
 * - sendTo/broadcast
 * - closed 自动清理
 * - 支持 beforeClose：关闭前询问 renderer（未保存确认）
 * - 支持 onClosed：真正 closed 后业务清理（比如 docStore/fileIndex）
 */
export class WindowManager {
  /**
   * @param {{ preloadPath: string, isDev: boolean, devBaseURL?: string, prodIndexHTML?: string }} options
   */
  constructor(options) {
    this.options = options;
    /** @type {Map<string, BrowserWindow>} */
    this.windows = new Map();

    // key -> { resolve, timer }
    this._closeRequests = new Map();
    /** @type {Map<string, Promise<boolean>>} */
    this._closeAttempts = new Map();
    /** @type {Map<string, () => Promise<boolean>>} */
    this._managedCloseHandlers = new Map();
  }

  has(key) {
    return this.windows.has(key);
  }

  get(key) {
    const win = this.windows.get(key);
    if (win && !win.isDestroyed()) return win;
    this.windows.delete(key);
    return null;
  }

  listKeys() {
    return [...this.windows.keys()];
  }

  /**
   * 主进程请求 renderer 决定是否允许关闭。
   * renderer 需监听 'wm:before-close' 并调用 ipc invoke 'wm:closeResponse' 回传。
   * @param {string} key
   * @param {Record<string, any>} payload
   * @returns {Promise<boolean>}
   */
  async requestCloseFromRenderer(key, payload = {}) {
    const win = this.get(key);
    if (!win) return true;

    // 已有等待中的请求，复用（避免并发）
    if (this._closeRequests.has(key)) {
      const req = this._closeRequests.get(key);
      return await new Promise((resolve) => {
        const prevResolve = req.resolve;
        req.resolve = (v) => {
          prevResolve(v);
          resolve(v);
        };
      });
    }

    const TIMEOUT_MS = this.options.closeResponseTimeoutMs ?? 10000;

    const p = new Promise((resolve) => {
      const timer = setTimeout(async () => {
        const timedOutRequest = this._closeRequests.get(key);
        if (!timedOutRequest) return;
        // 渲染器未响应时给出原生退出通道，不静默丢弃未保存内容。
        let allow = false;
        try {
          const response = await dialog.showMessageBox(win, {
            type: 'warning', title: '窗口未响应',
            message: '此窗口未能响应关闭请求。',
            detail: '可以继续等待，或关闭此窗口。强制关闭可能丢失尚未保存的内容，磁盘上的文件不会被删除。',
            buttons: ['继续等待', '关闭此窗口'], defaultId: 0, cancelId: 0, noLink: true,
          });
          allow = response.response === 1;
        } catch { allow = false; }
        const request = this._closeRequests.get(key);
        if (request === timedOutRequest) {
          this._closeRequests.delete(key);
          request.resolve(allow);
        }
      }, TIMEOUT_MS);

    this._closeRequests.set(key, { resolve, timer });
  });

  win.webContents.send('wm:before-close', { key, ...(payload || {}) });
  return await p;
}

  /**
   * renderer 回传 close 决策（由 main.js 的 ipcMain.handle('wm:closeResponse') 调用）
   * @param {string} key
   * @param {boolean} allow
   */
  resolveCloseRequest(key, allow) {
    const req = this._closeRequests.get(key);
    if (!req) return false;
    clearTimeout(req.timer);
    this._closeRequests.delete(key);
    req.resolve(!!allow);
    return true;
  }

  async requestManagedClose(key, options = {}) {
    const handler = this._managedCloseHandlers.get(key);
    if (typeof handler === 'function') {
      return await handler(options);
    }

    const win = this.get(key);
    if (!win) return true;
    win.close();
    return !this.get(key);
  }

  /**
   * 创建或复用窗口（默认：如果已存在则 focus/show）
   * @param {string} key
   * @param {{
   *  width?: number,
   *  height?: number,
   *  minWidth?: number,
   *  minHeight?: number,
   *  title?: string,
   *  parentKey?: string|null,
   *  modal?: boolean,
   *  show?: boolean,
   *  resizable?: boolean,
   *  route?: string,
   *  hash?: string,
   *  query?: Record<string, any>,
   *  alwaysOnTop?: boolean,
   *  frameless?: boolean,
   *  nativeHeaderless?: boolean,
   *  openDevTools?: boolean,
   *  closeBehavior?: 'platform'|'close'|'hide',
   *  trafficLightPosition?: {x:number,y:number},
   *  onReadyToShow?: (win: BrowserWindow) => void,
   *  onClosed?: () => void,
   *  beforeClose?: (options?: Record<string, any>) => Promise<boolean>|boolean,
   *  managedCloseAction?: 'close'|'destroy',
    * }} config
    */
  async createOrFocus(key, config = {}) {
    const existing = this.get(key);
    if (existing) {
      if (config.focusExisting !== false) {
        if (existing.isMinimized()) existing.restore();
        existing.show();
        existing.focus();
      }
      return existing;
    }

    const {
      width = 1200,
      height = 800,
      minWidth = 800,
      minHeight = 600,
      title = key,
      x,
      y,
      parentKey,
      modal = false,
      openDevTools = false,
      nativeHeaderless = true,
      closeBehavior = 'platform',
      trafficLightPosition = { x: 12, y: 12 },
      show = true,
      showInactive = false,
      resizable = true,
      route = '/',
      hash,
      query,
      alwaysOnTop = false,
      frameless = false,
      onReadyToShow,
      onClosed,
      beforeClose,
      managedCloseAction = 'close',
    } = config;

    const parent = parentKey ? this.get(parentKey) : null;
    const isMac = process.platform === 'darwin';

    const win = new BrowserWindow({
      width,
      height,
      minWidth,
      minHeight,
      title,
      show: false,
      resizable,
      x,
      y,
      parent: parent || undefined,
      modal: parent ? modal : false,
      trafficLightPosition,
      ...(nativeHeaderless
        ? (isMac
          ? { titleBarStyle: 'hiddenInset', frame: true }
          : { frame: false })
        : {}),
      frame: frameless ? false : undefined,
      alwaysOnTop,
      transparent: config.transparent === true,
      ...(config.backgroundColor ? { backgroundColor: config.backgroundColor } : {}),
      ...(config.vibrancy ? { vibrancy: config.vibrancy } : {}),
      webPreferences: {
        preload: this.options.preloadPath,
        nodeIntegration: false,
        contextIsolation: true,
        webSecurity: false,
      },
    });

    this.windows.set(key, win);

    // 最大化状态推送：renderer（自定义窗口控制按钮）据此切换 最大化/还原 图标。
    // 覆盖所有触发途径（按钮、Win+↑、拖到屏幕顶等），不靠 renderer 自己猜。
    win.on('maximize', () => {
      win.webContents.send('wm:maximize-state', { key, maximized: true });
    });
    win.on('unmaximize', () => {
      win.webContents.send('wm:maximize-state', { key, maximized: false });
    });

    win.webContents.on('did-finish-load', () => {
      if (config.title) win.setTitle(config.title);
    });

    if (this.options.isDev && openDevTools) {
      win.webContents.openDevTools({ mode: 'detach' });
    }

    // closed：统一清理 + 回调
    win.on('closed', () => {
      this.windows.delete(key);
      this._managedCloseHandlers.delete(key);
      this._closeAttempts.delete(key);

      const req = this._closeRequests.get(key);
      if (req) {
        clearTimeout(req.timer);
        this._closeRequests.delete(key);
      }

      if (typeof onClosed === 'function') onClosed();
    });

    // close：hide / beforeClose 拦截
    let bypassCloseOnce = false;
    const requestManagedClose = async (closeOptions = {}) => {
      const currentWin = this.get(key);
      if (!currentWin) return true;

      if (this._closeAttempts.has(key)) {
        return await this._closeAttempts.get(key);
      }

      const closePromise = (async () => {
        let allow = true;
        if (typeof beforeClose === 'function') {
          try {
            allow = await Promise.resolve(beforeClose(closeOptions));
          } catch {
            allow = false;
          }
        }

        if (!allow) return false;

        const targetWin = this.get(key);
        if (!targetWin) return true;

        return await new Promise((resolve) => {
          let settled = false;
          const onClosed = () => finish(true);
          const finish = (value) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            targetWin.removeListener('closed', onClosed);
            if (!value) {
              bypassCloseOnce = false;
            }
            resolve(value);
          };
          const timer = setTimeout(() => {
            finish(!this.get(key));
          }, 15000);

          targetWin.once('closed', onClosed);
          const useDestroy = managedCloseAction === 'destroy';
          bypassCloseOnce = !useDestroy;

          try {
            if (useDestroy) {
              targetWin.destroy();
            } else {
              targetWin.close();
            }
          } catch {
            finish(false);
          }
        });
      })().finally(() => {
        this._closeAttempts.delete(key);
      });

      this._closeAttempts.set(key, closePromise);
      return await closePromise;
    };

    this._managedCloseHandlers.set(key, requestManagedClose);

    win.on('close', (event) => {
      // 更新重装或已批准退出阶段不再拦截窗口关闭，避免阻塞 app.quit() 被 NSIS 强杀
      if (app['__isQuittingForUpdate'] === true) return;

      const finalBehavior =
        closeBehavior === 'platform'
          ? 'close'
          : closeBehavior;

      if (finalBehavior === 'hide') {
        event.preventDefault();
        win.hide();
        return;
      }

      if (bypassCloseOnce) return;

      if (typeof beforeClose === 'function') {
        event.preventDefault();
        void requestManagedClose();
        return;
      }
    });

    win.once('ready-to-show', () => {
      if (show) {
        if (showInactive === true && typeof win.showInactive === 'function') {
          win.showInactive();
        } else {
          win.show();
        }
      }
      if (typeof onReadyToShow === 'function') onReadyToShow(win);
    });

    const finalURL = this._buildURL({ route, hash, query });

    if (this.options.isDev) {
      await win.loadURL(finalURL);
    } else {
      await win.loadFile(this.options.prodIndexHTML, {
        hash: hash ?? this._hashFromRouteQuery(route, query),
      });
    }

    return win;
  }

  close(key) {
    const win = this.get(key);
    if (win) win.close();
  }

  minimize(key) {
    const win = this.get(key);
    if (win) win.minimize();
  }

  maximizeToggle(key) {
    const win = this.get(key);
    if (!win) return;
    if (win.isMaximized()) win.unmaximize();
    else win.maximize();
  }

  hide(key) {
    const win = this.get(key);
    if (win) win.hide();
  }

  focus(key) {
    const win = this.get(key);
    if (win) {
      win.show();
      win.focus();
    }
  }

  bringToFront(key) {
    const win = this.get(key);
    if (!win) return false;

    if (win.isMinimized()) win.restore();
    win.show();
    if (typeof win.moveTop === 'function') {
      try {
        win.moveTop();
      } catch {}
    }
    win.focus();
    return true;
  }

  sendTo(key, channel, payload) {
    const win = this.get(key);
    if (win) win.webContents.send(channel, payload);
  }

  broadcast(channel, payload) {
    for (const [, win] of this.windows) {
      if (win && !win.isDestroyed()) {
        win.webContents.send(channel, payload);
      }
    }
  }

  _buildURL({ route = '/', hash, query }) {
    const base = this.options.devBaseURL || 'http://localhost:3333';
    const finalHash = hash ?? this._hashFromRouteQuery(route, query);
    return `${base}${finalHash ? `#${finalHash}` : ''}`;
  }

  _hashFromRouteQuery(route, query) {
    const qs =
      query && Object.keys(query).length
        ? `?${new URLSearchParams(query).toString()}`
        : '';
    const r = route.startsWith('/') ? route : `/${route}`;
    return `${r}${qs}`;
  }
}
