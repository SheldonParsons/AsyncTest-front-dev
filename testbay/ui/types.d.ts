/**
 * 掌测舱渲染进程类型声明（自主声明，不依赖主工程 `src/vite-env.d.ts`）。
 *
 * 历史遗留：Python 版把这些类型散在主工程全局声明里，且漏了批 3 新增的
 * `pickFile` / `mcpConfig`。JS 化后统一收到这里并补齐。
 */

export type TestbayCallError = {
  code: string;
  message: string;
  hint?: string;
  data?: unknown;
} | null;

export type CallResult<T = any> = {
  ok: boolean;
  data: T;
  error: TestbayCallError;
};

export type TestbayStatus = {
  running: boolean;
  pid: number | null;
  initialized: boolean;
  mode: string;
  command: string;
  args: string[];
  cwd: string;
  targetExists: boolean;
  pending: number;
  lastError: string | null;
  stderrTail: string[];
  sdkRoot?: string | null;
  adbPath?: string | null;
};

export type PickFileOptions = {
  mode?: 'open' | 'save' | 'directory' | 'apk';
  title?: string;
  defaultPath?: string;
};

export type PickFileResult = { canceled: boolean; filePath: string };

export type ScreenResult = {
  serial: string;
  path: string;
  width: number;
  height: number;
  bytes: number;
  dataUrl?: string;
  compare?: {
    changed_pixels: number;
    total_pixels: number;
    changed_ratio: number;
    diff_path: string;
  };
};

export type McpConfigPayload = {
  serverName: string;
  transport: string;
  mode: string;
  command: string;
  args: string[];
  env: Record<string, string>;
  serverPath?: string;
  stdioJsonText: string;
  codexToml: string;
  note: string;
  targetExists: boolean;
};

/** 长任务阶段推送载荷（启动模拟器时由主进程主动发） */
export type StagePayload = { name: string; stage: string };

/** 细粒度事件载荷（SDK 安装的下载百分比、解压输出、队列汇总） */
export type TestbayEventPayload = { name: string; event: any };

/** `window.electronAPI.testbay` 的完整形状（与 preload 暴露的 8 个方法一致） */
export type TestbayApi = {
  call: (name: string, args?: Record<string, unknown>) => Promise<CallResult>;
  status: () => Promise<TestbayStatus>;
  stop: () => Promise<{ stopped: boolean }>;
  screen: (args?: { serial?: string; compare?: string }) => Promise<CallResult<ScreenResult>>;
  pickFile: (options?: PickFileOptions) => Promise<PickFileResult>;
  mcpConfig: () => Promise<McpConfigPayload>;
  /** 订阅阶段推送，返回取消订阅函数 */
  onStage: (callback: (payload: StagePayload) => void) => () => void;
  /** 订阅细粒度事件推送，返回取消订阅函数 */
  onEvent: (callback: (payload: TestbayEventPayload) => void) => () => void;
};

export {};
