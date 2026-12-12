import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import path from "path";
import config from "./app.config.js";
import vitePluginCompression from "vite-plugin-compression";
import monacoEditorPlugin from "vite-plugin-monaco-editor";
import { mindAgentPlugin } from "./vite/mindAgentPlugin";
import glsl from "vite-plugin-glsl";               // Vibe 首屏粒子：让 .vert/.frag 能作字符串 import
import topLevelAwait from "vite-plugin-top-level-await";
console.log('--- 当前编译变量 VITE_IS_ELECTRON:', process.env.VITE_IS_ELECTRON);
console.log(process.env.VITE_IS_ELECTRON === 'true');
const isElectron = process.env.VITE_IS_ELECTRON === 'true';
const apiProxyTarget = process.env.VITE_API_PROXY_TARGET || config.server;
const hmrPort = Number(process.env.VITE_HMR_PORT || 24678);

export default defineConfig({
  base: process.env.VITE_IS_ELECTRON === 'true' ? './' : '/',
  define: {
    __VUE_I18N_FULL_INSTALL__: true,
    __VUE_I18N_LEGACY_API__: false,
    __INTLIFY_PROD_DEVTOOLS__: false,
    'process.env.VITE_IS_ELECTRON': JSON.stringify(process.env.VITE_IS_ELECTRON),
    'process.env': {},
    'process.version': '"v22.0.0"', // 给一个虚拟版本号即可
    'process.platform': '"darwin"',
  },
  server: {
    host: "0.0.0.0",
    port: 3333,
    hmr: {
      //host: '0.0.0.0',
      port: hmrPort,
      protocol: "ws",
      // protocol: "wss", // 服务器开启
      // clientPort: 443, // 服务器开启
      path: "/_hmr",
    },
    proxy: {
      "/api/mock": {
        target: apiProxyTarget,
        rewrite: (path) => path.replace(/^\/api/, ""),
      },
      "/api/server": {
        target: config.server,
        rewrite: (path) => path.replace(/^\/api\/server/, ""),
      },
      "/api": {
        target: apiProxyTarget,
        rewrite: (path) => path.replace(/^\/api/, ""),
      },
      "/sse": {
        target: apiProxyTarget,
        rewrite: (path) => path.replace(/^\/sse/, ""),
      },
    },
  },
  css: {
    preprocessorOptions: {
      scss: {
        api: 'modern-compiler',
        silenceDeprecations: [
          'import',
          'global-builtin',
          'color-functions',
        ],
        quietDeps: true,
        verbose: false,
        additionalData:
          '@import "@/assets/scss/variable.scss";@import "@/assets/scss/main.scss";',
      },
    },
  },
  plugins: [
    glsl(),                 // Vibe 首屏粒子 shader（.vert/.frag → 字符串）
    topLevelAwait({ promiseExportName: "__tla", promiseImportName: (i) => `__tla_${i}` }),
    mindAgentPlugin(), // 仅 dev：监听 .mind-agent/ops.jsonl 并通过 HMR 推送指令
    vue({
      script: {
        defineModel: true, // 启用实验性功能
      },
    }),
    (monacoEditorPlugin as any).default({
      // 这里的列表是 Worker，Python 没有 Worker；且项目未使用 TS/JS 编辑器，移除 typescript worker（省 8.6 MB）
      languageWorkers: ['editorWorkerService', 'json'],
      // 强制指定你需要的高亮语言（防止默认加载全部）
      languages: ['json', 'python']
    }),
    vitePluginCompression({
      verbose: true,
      // Electron 走 file:// 读取 app.asar，从不使用 .gz，关闭可立省 ~5.3 MB 不可压缩冗余体积
      disable: isElectron,
      threshold: 10240,
      algorithm: "gzip",
      ext: ".gz",
    }),
  ],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
      // 掌测舱模块目录（自包含，合并时整目录搬迁）
      "@testbay": path.resolve(__dirname, "testbay"),
      "monaco-editor/esm/vs/editor/editor.api": "monaco-editor/esm/vs/editor/editor.main",
    },
  },
  optimizeDeps: {
    include: ['deep-diff'],
    exclude: ["fsevents", ...(isElectron ? [] : ["electron-updater", "electron"])],
    // three 的 WebGPU.js 用了顶层 await；dev 预打包(esbuild)默认 target 不支持 →
    // 单独放行该特性（vite-plugin-top-level-await 只管 Rollup 构建，不管 optimizeDeps）。
    esbuildOptions: {
      supported: { 'top-level-await': true },
    },
  },
  build: {
    outDir: "dist", // 统一输出到 dist，不再区分 client
    target: 'es2020',
    ssrManifest: false, // 关掉
    manifest: true,
    sourcemap: false,
    minify: 'esbuild',
    rollupOptions: {
      input: {
        main: path.resolve(__dirname, "index.html")
      },
      external: isElectron ? [] : ['/src/src-rust/']
    }
  }
});
