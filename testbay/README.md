# 掌测舱（Control Watch Zone / TestBay）

AsyncTest 桌面端里的「移动端模拟工具」模块。**纯 JS 实现，不依赖 Python 运行时**——之前是把掌测舱当作独立 Python 进程用 MCP stdio 调，现在全部能力跑在 Electron 主进程内。

## 为什么改

原方案要求用户机器装 Python 3.11 才能用掌测舱，这与「它是 AsyncTest 的一个模块」的定位冲突。JS 化后：

- 用户不需要 Python、pip、虚拟环境
- 不再有「Python 子进程 + JSON-RPC」两层，UI 调用经 IPC 直接落到主进程函数
- 返回结构 `{ok, data, error}` 保持不变，前端组件基本无需改动

## 目录

```
testbay/
├── DEPENDENCIES.md      外部环境依赖清单（合并交付核心，必读）
├── main/                主进程侧（被 Electron 直接 import，不经 Vite）
│   ├── index.js         模块入口：initTestbayMain() / cleanupTestbay()
│   ├── registry.js      工具注册表（24 个工具，按批次填满）
│   ├── ipc.js           IPC handler：call/status/stop/screen/pickFile/mcpConfig
│   ├── mcp-config.js    外部 Agent 的 MCP 配置生成
│   ├── mcp-server.js    MCP stdio 服务（Electron 自带 Node 启动）
│   ├── tools/           env / device / sdk / …
│   └── core/            adb 执行器、配置探测、状态目录、错误类型
├── ui/                  渲染进程侧（Vue，由 Vite 打包）
│   ├── index.vue        主界面
│   ├── components/      六个 Tab 的面板
│   ├── assets/          图标
│   ├── icons.ts         自用图标（与主工程 lucide 解耦）
│   └── types.d.ts       electronAPI.testbay 类型声明
└── tests/               node:test 单元测试
```

主进程与 UI 物理分开是 Electron 架构约束：主进程代码必须被 Node/Electron 直接 import，UI 必须经 Vite 打包。从「模块」视角看，两者都在 `testbay/` 一个目录内，合并时整目录搬迁即可。

## 接入（合并到其他 Electron 工程）

复制整个 `testbay/` 目录，然后按 `DEPENDENCIES.md` 第 2 节的 7 个接线点施工。保留在主工程的掌测舱痕迹只有 4 处：

1. `dashboard.vue` — 入口卡片（唯一允许的 UI 改动）
2. `router/index.ts` — 一行路由指向 `@testbay/ui/index.vue`
3. `electron/main.js` — 两行 import/init
4. `electron/preload.js` — 暴露 `electronAPI.testbay`

## 当前进度（批 D-2 设备交互已交付）

| 批次 | 内容 | 状态 |
|---|---|---|
| A | 地基与接线、`env_check` / `device_list` / `sdk_dir` | 已完成 |
| B | 设备启停 `device_start/stop`、`show_emulator`、就绪等待、归属记录、阶段推送 | 已完成 |
| C1 | `apk_inspect` / `apk_install` / `app_launch` / `file_push` / `file_pull` | 已完成 |
| C2a | `sdk_plan`（缺哪些包）+ `sdk_queue`（队列/许可/取消）+ 安装状态机骨架 | 已完成 |
| C2b | `sdk_install` / `ime_install`：cmdline-tools 自举、下载校验、解压、sdkmanager 流式进度 | 待做 |
| D-1 | 设备启动窗口形态修正（带窗口、无控制台黑框）+ `screen` 截图 | 已完成 |
| D-2 | `ui_dump` / `tap` / `swipe` / `input_text` / `keyevent` / `logcat` | 已完成 |
| E | 六步引导、SettingsPanel、交付文档定稿、打包验收 | 待做 |

**已接入 20 / 25 个工具**，剩下 5 个全在 C2b（`sdk_install`、`ime_install`）和 E（`onboarding_*`）。

**启动只多一个手机窗口**：`cwz_device_start` 默认带原生窗口，点一次「启动」只多出一个模拟器界面，不切 Tab、不自动抓图、没有多余按钮。

**为什么会有个 cmd 黑框**：`emulator.exe` 和 `qemu-system-x86_64.exe` 都是 **CONSOLE 子系统程序**（PE `Subsystem=3`）。直接 `spawn` + `windowsHide: true` 会让 emulator 完全没有控制台，于是 qemu 找不到可继承的控制台，自己新建一个窗口——那个「qemu 的 cmd 黑框」就是它（叉掉它模拟器就没了）。

**现在的做法**：用 `Start-Process -WindowStyle Hidden` 启动，emulator 拿到一个「存在但隐藏」的控制台，qemu 继承它就不再新建窗口。pid 通过 `-PassThru` 拿回来，归属判断不变。PowerShell 通道不可用时回退直连 `spawn`（能启动，但会退回有黑框的老行为）。

`headless: true`（`-no-window`）只留给自动化跑批用，UI 不走这条路。`cwz_show_emulator` 保留给外部 MCP 客户端补窗口。

SDK 安装的队列落在 `%LOCALAPPDATA%\cwz-testbay\sdk-install-queue.json`，是跨次启动的续跑凭据：装到一半关掉程序，下次只补没装成的包。队列文件损坏会报 `E_SDK_QUEUE_CORRUPT` 而**不会静默覆盖**。

C2b 的执行动作由 `tools/sdk-install.js` 的 runner 承担，当前默认 runner 对下载/解压/许可抛 `E_SDK_STAGE_PENDING`；状态机、事件流、取消、续跑已完整可用（由假 runner 单测覆盖）。

启动类长任务会通过 `testbay:stage` 通道把阶段推给渲染进程（`launching → booting → bootanim → package → unlock → ui → ready`），UI 的进度文案直接用这个序列。

未接入的工具调用会返回 `E_TOOL_PENDING` 并标注所属批次，不会静默失败。

## 设备交互（批 D-2）

「完全通过界面控制」靠这两块拼起来：

- **看得见**：`cwz_screen` 抓图，界面里直接渲染 `dataUrl`
- **点得动**：在截图上点一下 = 点设备同一位置。换算要过三道：截图在界面里被缩放 → `object-fit: contain` 的居中留白 → 图片像素与实际设备分辨率的比例。算错任何一步点击都会偏

工具层面六个：`ui_dump`（控件树，可按 text / resource-id / content-desc 包含匹配）、`tap`（坐标或选择器）、`swipe`、`input_text`、`keyevent`、`logcat`。

几条刻意的设计：

- **`tap` 不做「随便点第一个」**：选择器命中多个不同 bounds 时报 `E_UI_AMBIGUOUS` 并带上候选列表。点错位置的代价比报错大
- **中文输入必须走 ADBKeyboard**：Android 的 `input text` 只吃 ASCII 子集，中文会被静默吞掉。检测到非 ASCII 或文本含 `%s` 字面量就切 ADBKeyboard 广播，用完恢复原输入法；ADBKeyboard 没装则报 `E_ENV_MISSING` 并提示先装
- **空格写成 `%s`**：`input text` 遇到空格只输入第一个词，这是 adb 的老坑
- **控件树自己解析**：`uiautomator dump` 的输出只有 `<hierarchy>` / `<node>` 两种标签，为它引一个通用 XML 解析器不划算。手写扫描器会跟踪引号状态，不会被属性值里的 `>` 骗到提前截断

## 测试

```bash
npm run test:testbay   # node:test，不需要额外框架
```

## 注意

- `testbay-workbench` 窗口的 `close → hide` 拦截必须保留（Windows 销毁该 frameless 窗口会触发 `0xc000041d` 崩溃，表现为「点 X 整个 app 退出」）
- 状态目录沿用 `%LOCALAPPDATA%\cwz-testbay`，方便继承 Python 版留下的用户配置
