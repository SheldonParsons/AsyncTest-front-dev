/// <reference types="vite/client" />

declare module '*.vue' {
  import type { DefineComponent } from 'vue'
  const component: DefineComponent<{}, {}, any>
  export default component
}


// src/vite-env.d.ts 或 src/monaco.d.ts

// 解决 python.contribution 报错
declare module 'monaco-editor/esm/vs/basic-languages/python/python.contribution';

// 解决 python 语言定义报错 (为了保险起见，建议把这个也加上)
declare module 'monaco-editor/esm/vs/basic-languages/python/python';

// 如果你将来用了 json，可能也需要加这个
declare module 'monaco-editor/esm/vs/language/json/monaco.contribution';

declare module 'monaco-editor/esm/vs/basic-languages/mysql/mysql.contribution'

declare module 'monaco-editor/esm/vs/editor/editor.main'



export interface IElectronAPI {
  toggleTrafficLights: (visible: boolean) => void;
  openExternal: (url: string) => void;
  on: (event: any, params: any) => (() => void);
  send: (event: any) => void;
  invoke: (event: any, params?: any) => Promise<any>;
  wm: any,
  platform: any,
  mcp?: {
    mindConfig: () => Promise<{
      serverName: string;
      transport: string;
      version?: string;
      capabilityRevision?: number;
      protocolRevision?: number;
      updatedAt?: string;
      timezone?: string;
      responseProfile?: string;
      command: string;
      args: string[];
      env?: Record<string, string>;
      stdioJson: Record<string, {
        type: string;
        command: string;
        args: string[];
        env?: Record<string, string>;
      }>;
      stdioJsonText: string;
      codexToml: string;
      note?: string;
      connection?: Record<string, unknown>;
    }>;
  },
  testbay?: import('@testbay/ui/types').TestbayApi,
  mindClipboard?: {
    writeNodeClipboard: (payload: { text: string; payload: string }) => Promise<boolean>;
    readNodeClipboard: () => Promise<string | null>;
    readPastePayload?: (options?: { probeOnly?: boolean }) => Promise<{
      hasContent?: boolean;
      hasNodePayload?: boolean;
      hasImage?: boolean;
      hasText?: boolean;
      nodePayload?: string | null;
      text?: string;
      imagePngBase64?: string | null;
    }>;
    writePngImage?: (payload: { bytes: Uint8Array }) => Promise<boolean>;
  },
  amind: any,
  generator: any,
  report: any,
  projectFiles?: {
    saveCurrentFolderZip: (payload: {
      zipBytes: Uint8Array;
      defaultFileName: string;
      convertAmindToXmind?: boolean;
    }) => Promise<{
      canceled: boolean;
      filePath?: string;
      convertedCount?: number;
      failedAmindFiles?: Array<{ path: string; message: string }>;
    }>;
  },
}

declare global {
  interface Window {
    electronAPI: IElectronAPI;
    $toast: (options: { title: string; type?: string; position?: 'bottom-right' | 'bottom-left'; duration?: number; actionText?: string }) => void;
    $updateHeaderLoginStatus: () => void;
  }
}
