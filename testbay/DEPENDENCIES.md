# 掌测舱外部依赖清单

> 合并交付核心文档。掌测舱代码本身零第三方运行时依赖（不需要 Python / Node / Java 安装），
> 但它要驱动 Android 工具链——把这套模块搬到任何 Electron 工程前，按本清单准备环境。

## 1. 外部依赖

### 1.1 必需（缺失则对应功能不可用）

| 依赖 | 典型路径 / 来源 | 支撑功能 | 缺失表现 |
|---|---|---|---|
| Android SDK 根目录 | `%LOCALAPPDATA%\Android\Sdk` 或用户配置 | 全局 | 环境检测报「SDK 未配置」 |
| `platform-tools/adb.exe` | SDK 内 | 几乎所有工具 | 设备列表为空、工具调用失败 |
| `build-tools/<ver>/aapt.exe` | SDK 内 | `apk_inspect` | APK 解析失败 |
| `build-tools/<ver>/aapt2.exe` | SDK 内（可选回退） | APK 解析兜底 | 新打包 APK 可能读不到 manifest |
| `emulator/emulator.exe` | SDK 内 | `device_start` | 无法启动模拟器、AVD 列表读不到 |
| `cmdline-tools/<ver>/bin/sdkmanager.bat` | SDK 内 | `sdk_plan` / `sdk_install` | 无法自动安装 SDK 组件 |
| `cmdline-tools/<ver>/bin/avdmanager.bat` | SDK 内 | 创建 AVD | 无法自动建 AVD |
| `system-images/…` | SDK 内 | 创建 AVD | 无可用系统镜像 |
| AVD 目录 | `~/.android/avd` | 设备列表 / 启动 | 列不到 AVD |

### 1.2 推荐（影响体验）

| 依赖 | 来源 | 支撑功能 | 缺失表现 |
|---|---|---|---|
| `ADBKeyboard.apk` | 优先内置件 `testbay/assets/adbkeyboard.apk`；缺失时 `https://gitee.com/Dillon82/ADBKeyBoard/raw/master/ADBKeyboard.apk`（备源 GitHub） | 中文/特殊字符输入 | 中文输入不可用 |
| AEHD 加速器 | Windows 驱动 | 模拟器硬件加速 | 模拟器启动慢或失败 |
| Java / JRE（17+） | `JAVA_HOME`、PATH，或 Android Studio 自带 JBR | `sdkmanager` 运行 | 无法自动装 SDK 组件 |

### 1.3 网络

| URL | 用途 |
|---|---|
| `https://dl.google.com/android/repository/repository2-3.xml` | 解析官方仓库、定位 cmdline-tools 版本 |
| `dl.google.com` | 下载 SDK 包 |
| `gitee.com` / `github.com` | 下载 ADBKeyboard.apk（双源回退） |

### 1.4 文件系统与环境变量

| 项 | 用途 |
|---|---|
| `%LOCALAPPDATA%\cwz-testbay` | 状态目录：`config.json`、`devices/*.json`、`locks/*.lock`、`onboarding.json`、`sdk-install-queue.json`、`screens/*.png` |
| `LOCALAPPDATA` / `JAVA_HOME` / `ANDROID_HOME` / `ANDROID_SDK_ROOT` | SDK 与 Java 自动探测 |
| `ANDROID_AVD_HOME` | 自定义 AVD 目录 |

> 状态目录刻意沿用 `%LOCALAPPDATA%\cwz-testbay`（而不是 Electron 的 `userData`），
> 这样从 Python 版升级上来的用户，之前设置过的 SDK 目录不用重配。

### 1.5 Windows 特有处理（迁移时必须保留）

- `.bat` / `.cmd`（sdkmanager、avdmanager）必须经 `cmd /d /s /c` 启动，直接 spawn 会失败
- `windowsHide: true` 替代 `CREATE_NO_WINDOW`，避免弹黑框
- 子进程输出可能是 GBK，`iconv-lite` 回退转码后再解析
- 超时后必须 kill 整个进程树（`taskkill /T /F`），否则孙进程不退出
- 无 stdin 输入时显式 `ignore`：打包后的 GUI 会 FreeConsole，继承的 stdin 句柄已失效
- **`adb exec-out` 的二进制输出可能被 `\x1a`（Ctrl-Z）截断**：PNG 签名第 7 个字节恰好是 `0x1A`，管道按文本模式处理时会当 EOF，截图数据被截在 0~6 字节。`screen` 因此准备了「设备端落盘 + `adb pull`」的兜底路线
- **`emulator.exe` / `qemu-system-x86_64.exe` 是 CONSOLE 子系统程序**：只给 `CREATE_NO_WINDOW` 会让 qemu 自建一个可见控制台（那个「cmd 黑框」），要用「存在但隐藏的控制台」启动

### 1.6 Node 侧依赖

掌测舱只用 Node 内置模块，加一个主工程本来就有的 `iconv-lite`。

| 依赖 | 用途 | 引入批次 |
|---|---|---|
| `iconv-lite` | GBK 转码（主工程已有） | 批 A |
| `node:test` + `node:assert` | 单元测试（内置） | 批 A |

**刻意没引的依赖**（都实现了等价的内置版本）：

| 没引 | 替代实现 | 原因 |
|---|---|---|
| `jszip` / `adm-zip` | `core/zip.js` 手写 ZIP 读取 | 只需解 Google 的 cmdline-tools.zip，读取部分不到 100 行，还能把防 zip-slip 做成硬约束 |
| `undici` / `axios` | `core/download.js`（`node:https`） | 需要 Range 续传与逐块进度回调，底层 request 最直接 |
| `fast-xml-parser` | 手写扫描器（uiautomator 控件树 / 仓库 XML） | 两处 XML 结构都极规整、标签种类少，省一个依赖 |
| `pngjs` | 只读 PNG 的 IHDR 拿宽高 | 截图不需要解码像素；真要像素对比时再议 |

## 2. 主工程接线点（合并时照单施工）

| # | 文件 | 改动 | 级别 |
|---:|---|---|---|
| 1 | `src/views/electron_views/dashboard.vue` | 入口卡片 + `handleEnterTestBay()` + 图标 import | **唯一允许的 UI 改动** |
| 2 | `src/router/index.ts` | `/testbay` 路由指向 `@testbay/ui/index.vue` | 声明式接线 |
| 3 | `vite.config.ts` | alias `@testbay` → `<root>/testbay` | 构建接线 |
| 4 | `tsconfig.json` | `paths` 加 `@testbay/*`；`include` 加 `testbay/ui/**/*` | 类型接线 |
| 5 | `electron/main.js` | `import { initTestbayMain, cleanupTestbay } from '../testbay/main/index.js'`，在 ready / quit 调用 | 生命周期接线 |
| 6 | `electron/preload.js` | 暴露 `electronAPI.testbay`：`call` / `status` / `stop` / `screen` / `pickFile` / `mcpConfig` | API 接线 |
| 7 | `package.json` | `build.files` 加 `testbay/**/*`；`scripts` 加 `test:testbay` | 打包接线 |

**合并步骤**：① 复制整个 `testbay/` 目录 → ② 按上表改 7 个接线点 → ③ `yarn install` → ④ 跑验收。

**注意**：`electron/main.js` 里 `testbay-workbench` 窗口的 `close → hide` 拦截**必须保留**（点 X 不退出 app，曾修过 `0xc000041d` 崩溃），合并时不能丢。

## 3. 外部 Agent 的 MCP 接入（可选）

掌测舱自带 MCP stdio 服务，外部 Agent 可直连。配置由「MCP」Tab 生成，形如：

```json
{
  "cwz-testbay": {
    "type": "stdio",
    "command": "<AsyncTest 的 electron.exe 绝对路径>",
    "args": ["<安装目录>/resources/app.asar/testbay/main/mcp-server.js"],
    "env": { "ELECTRON_RUN_AS_NODE": "1" }
  }
}
```

用 Electron 自带 Node 启动，用户无额外环境要求。
