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
│   ├── registry.js      工具注册表（29 个工具，按批次填满）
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

## 当前进度（批 F 定位模拟已交付）

| 批次 | 内容 | 状态 |
|---|---|---|
| A | 地基与接线、`env_check` / `device_list` / `sdk_dir` | 已完成 |
| B | 设备启停 `device_start/stop`、`show_emulator`、就绪等待、归属记录、阶段推送 | 已完成 |
| C1 | `apk_inspect` / `apk_install` / `app_launch` / `file_push` / `file_pull` | 已完成 |
| C2a | `sdk_plan`（缺哪些包）+ `sdk_queue`（队列/许可/取消）+ 安装状态机 | 已完成 |
| C2b | `sdk_install` / `ime_install`：cmdline-tools 自举、下载校验、解压、sdkmanager 流式进度 | 已完成 |
| D-1 | 设备启动窗口形态修正（带窗口、无控制台黑框）+ `screen` 截图 | 已完成 |
| D-2 | `ui_dump` / `tap` / `swipe` / `input_text` / `keyevent` / `logcat` | 已完成 |
| E | 六步引导、安装入口、`avd_create`、`onboarding_*` | 已完成（打包验收待做） |
| F | `location_mock` 定位模拟：工具 + 界面卡片 + 城市预设 | 已完成（成功路径待手验） |

**29 个工具全部接入**，`PENDING_TOOLS` 为空。`cwz_avd_create` 是第 26 个：Python 版只在 GUI 内部能建 AVD（MCP 未暴露），引导第 5 步要「创建并启动」，故正式提为工具。`cwz_location_mock` 是第 27 个，Python 版完全没有，见下节。

V3.2 又加了两个（见 `docs/掌测舱V3.2-多版本镜像与多开-实施计划.md`）：`cwz_system_images`（镜像清单，第 28 个）、`cwz_avd_delete`（删实例，第 29 个）。同批还改了三条既有语义：`cwz_avd_create` 的 `name` 改为可选（缺省 `mvp_test`）、`cwz_sdk_install` 新增 `packages` 追加参数、`cwz_device_stop` **必须点名 serial 或 avd**（多开时不回退默认设备，避免关错）。语义变更清单见 `DEPENDENCIES.md` 第 4 节。

## 首次引导与「一键补齐」

首次打开（`onboarding.json` 里 `done=false`）自动弹六步引导：

1. **迎接** — 确认 SDK 目录（组件下载到这里，可改）
2. **体检** — 逐项跑环境检查
3. **补齐依赖** — 分两组：能自动装的排前面（勾选许可见）；系统级的只给指引
4. **安装进度** — 逐包状态 + 总进度 + 当前包百分比，可取消
5. **拉起模拟器** — 有 AVD 就启动，没有就先建（`avd_create`）再启动
6. **收尾** — 设备在线后可补装 ADBKeyboard，然后进控制台

引导状态落 `%LOCALAPPDATA%\cwz-testbay\onboarding.json`（原子写，坏文件回退「未完成」）。完成后不再自动弹；要重走一遍，点环境面板的「引导」按钮。

**环境面板同时有安装入口**：缺项时出现「安装缺失组件」卡，点开是安装计划（包名 + 原因）、许可勾选、进度、取消。装完自动复检。

**分类规则**（`planFor`）：`avd` 不进「需你手动处理」——它是第 5 步的事；`adb_keyboard` 在没有在线设备时也归手动（`adb install` 打不到设备必然失败，先给假成功只会让人更懵）。

**两个易错点已修**：

- `env_check` 的 AVD 列表改成**先扫磁盘再问 emulator**。emulator 没装时 `avds` 恒为空，会把「明明有实例」误报成「缺少模拟器实例」
- `resolveBuildTools` 改成**现场探测 sdkmanager**。全新 SDK 上 `config.sdkmanager` 在 `loadConfig` 时定死为 null，而 cmdline-tools 是本次才装进去的，不现场探测就永远拿不到 build-tools 版本 → 队列直接 blocked

**启动只多一个手机窗口**：`cwz_device_start` 默认带原生窗口，点一次「启动」只多出一个模拟器界面，不切 Tab、不自动抓图、没有多余按钮。

**为什么会有个 cmd 黑框**：`emulator.exe` 和 `qemu-system-x86_64.exe` 都是 **CONSOLE 子系统程序**（PE `Subsystem=3`）。直接 `spawn` + `windowsHide: true` 会让 emulator 完全没有控制台，于是 qemu 找不到可继承的控制台，自己新建一个窗口——那个「qemu 的 cmd 黑框」就是它（叉掉它模拟器就没了）。

**现在的做法**：用 `Start-Process -WindowStyle Hidden` 启动，emulator 拿到一个「存在但隐藏」的控制台，qemu 继承它就不再新建窗口。pid 通过 `-PassThru` 拿回来，归属判断不变。PowerShell 通道不可用时回退直连 `spawn`（能启动，但会退回有黑框的老行为）。

`headless: true`（`-no-window`）只留给自动化跑批用，UI 不走这条路。`cwz_show_emulator` 保留给外部 MCP 客户端补窗口。

SDK 安装的队列落在 `%LOCALAPPDATA%\cwz-testbay\sdk-install-queue.json`，是跨次启动的续跑凭据：装到一半关掉程序，下次只补没装成的包。队列文件损坏会报 `E_SDK_QUEUE_CORRUPT` 而**不会静默覆盖**。

启动类长任务会通过 `testbay:stage` 通道把阶段推给渲染进程（`launching → booting → bootanim → package → unlock → ui → ready`），UI 的进度文案直接用这个序列。

SDK 安装的细粒度事件走 `testbay:event` 通道（`download` / `output` / `package_progress` / `package_done` / `package_failed` / `overall`），`electronAPI.testbay.onEvent` 订阅。

未接入的工具调用会返回 `E_TOOL_PENDING` 并标注所属批次，不会静默失败。

## SDK 真装（批 C2b）

四个新模块，都不引第三方依赖：

| 模块 | 职责 | 关键约束 |
|---|---|---|
| `core/download.js` | HTTPS 流式下载 | `.part` + Range 续传；服务端回 200 就归零重写，绝不拼脏数据；`AbortSignal` 可取消 |
| `core/zip.js` | 解压 | 只支持 stored/deflate；**zip-slip 硬拒绝**（`../`、`/abs`、`C:\abs` 全拦）；不支持 ZIP64 |
| `tools/sdk-repository.js` | 读 Google 仓库 XML | 只挑 channel-0 + 版本 ≤19.0.0 + windows；下载地址必须是 `dl.google.com` 的 https |
| `core/adb.js::runStream` | 流式跑命令 | 按 `\r\n` / `\r` / `\n` 切行，兼容 sdkmanager 的 `\r` 进度条 |

**为什么锁 cmdline-tools 19.0.0**：23.0 起 `sdkmanager.bat` 只转发 `android.exe`，Windows 上装大包会报「文件被占用」，19.0 是最后一个经典实现。

**为什么现场探测 sdkmanager 而不是用 `config.sdkmanager`**：那个值在 `loadConfig()` 时就定死了，而 cmdline-tools 正是本次刚装进去的——同一个 config 对象里它永远是 `null`，于是「先装 cmdline-tools 再装 platform-tools」会在第二个包直接失败。runner 每次安装前重新 `resolveSdkmanager()`。

**ADBKeyboard**：优先用 `testbay/assets/adbkeyboard.apk` 内置件（离线可用），缺失时按 Gitee → GitHub 依次下载，两个源各用自己的 SHA256。装完自动 `ime enable`。

**runner 可测**：`createInstallRunner(config, overrides)` 的第二个参数能替换下载、解压、仓库解析、sdkmanager 调用，测试因此能离线跑完整链路（含真解压）。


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

## 定位模拟（批 F）

模拟器默认没有 GPS。强依赖定位的业务 app（如格力云派工）在**提交前的本地校验**里直接拦「当前定位信息异常，请确保网络通畅」——看起来像网络问题，实际是定位为空，请求根本没发出去。`cwz_location_mock` 就是把这个坑封成工具。

```jsonc
// cwz_location_mock
{ "city": "zhuhai" }                              // 12 个城市预设
{ "lat": 22.253092, "lon": 113.531662 }           // 或直接给坐标（与 city 同传时以 lat/lon 为准）
{ "wait": 5, "serial": "emulator-5554" }          // wait 默认 0，见下
```

**注入是持久的**：调一次就长期有效，直到再次调本工具或模拟器重启。不需要先切页面、不用卡时机、也不会几秒后失效。

返回里的 `state` 是三态，**只有 `error` 才是失败**：

| `state` | 含义 | 要不要重试 |
|---|---|---|
| `applied` | 本次注入被回读确认（et 已刷新） | 不用 |
| `already` | 模拟器此前就在该坐标，本次已重新下发 | 不用 |
| `queued` | 已下发待生效。provider 空闲时 `dumpsys` 不刷新 `last location`，读不到回读值，**属正常** | 不用 |

`wait` 默认 0（毫秒级返回）。传大于 0 时才会循环注入、尝试拿到回读强证据；一般不用传。
`injected` / `providerActive` / `observed` 用于诊断。

### Agent 调用顺序

**不需要预热，直接调即可**——注入持久生效，调完立刻接着操作 app。只有 `error` 时才需要处理：`keyevent back` 退出当前页 → `tap` 重新进入 → 重调本工具。

（早前版本要求「先 tap 进采集页、工具阻塞 30 秒等窗口」，那个设计基于错误的「5 秒窗口」判断，已废弃。）

### 几条实测结论（决定了实现方式）

- **`adb emu geo fix` 是经度在前**（`<lon> <lat>`），写反了照样返回 `OK`，坐标却静默落到错误位置 —— 所以不能信命令回显，只能回读校验
- **注入是持久的**：14:58 注入珠海，15:07 再采集仍能拿到珠海省市区，坐标写进 emulator 后一直有效
- **但 `dumpsys` 的 `last location` 只在 provider 活跃时刷新**：`ProviderRequest[OFF]` 时注入完立刻回读拿到的还是旧值，这不代表没生效 —— 所以回读只当强证据，读不到归 `queued` 而不是报错
- **`satellites` 参数无效**（传 8 还是 12，dumpsys 恒为 0），所以不对外暴露，别指望用它骗校验
- **坐标必须落在陆地**：注入海面会「GPS 有值、省市区为空」，腾讯定位 SDK 不报错但逆地理编码返回空
- 只对 `emulator-*` 生效，真机直接报 `E_EMULATOR_REQUIRED`

界面上是「工具」Tab 的第三张卡：城市下拉 + 经纬度 + 注入按钮 + 三态徽标（已生效 / 已下发 / 失败）。城市表在 UI 与 `main/tools/location.js` 各一份（UI 那份只负责填数，注入永远传 lat/lon），新增城市需两处同步。

## 测试

```bash
npm run test:testbay   # node:test，不需要额外框架
```

## 注意

- `testbay-workbench` 窗口的 `close → hide` 拦截必须保留（Windows 销毁该 frameless 窗口会触发 `0xc000041d` 崩溃，表现为「点 X 整个 app 退出」）
- 状态目录沿用 `%LOCALAPPDATA%\cwz-testbay`，方便继承 Python 版留下的用户配置
