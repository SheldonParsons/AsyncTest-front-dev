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

## 当前进度（批 C1 已交付）

| 批次 | 内容 | 状态 |
|---|---|---|
| A | 地基与接线、`env_check` / `device_list` / `sdk_dir` | 已完成 |
| B | 设备启停 `device_start/stop`、`show_emulator`、就绪等待、归属记录、阶段推送 | 已完成 |
| C1 | `apk_inspect` / `apk_install` / `app_launch` / `file_push` / `file_pull` | 已完成 |
| C2 | SDK 安装 `sdk_plan` / `sdk_install` / `ime_install`（下载/校验/进度/取消） | 待做 |
| D | 工具区（控件树/点击/滑动/输入/截图/logcat） | 待做 |
| E | 六步引导、SettingsPanel、交付文档定稿、打包验收 | 待做 |

启动类长任务会通过 `testbay:stage` 通道把阶段推给渲染进程（`launching → booting → bootanim → package → unlock → ui → ready`），UI 的进度文案直接用这个序列。

未接入的工具调用会返回 `E_TOOL_PENDING` 并标注所属批次，不会静默失败。

## 测试

```bash
npm run test:testbay   # node:test，不需要额外框架
```

## 注意

- `testbay-workbench` 窗口的 `close → hide` 拦截必须保留（Windows 销毁该 frameless 窗口会触发 `0xc000041d` 崩溃，表现为「点 X 整个 app 退出」）
- 状态目录沿用 `%LOCALAPPDATA%\cwz-testbay`，方便继承 Python 版留下的用户配置
