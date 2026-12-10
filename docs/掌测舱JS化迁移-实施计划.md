# 掌测舱 JS 化迁移 · 实施计划

> 状态：**全部功能完工（2026-12-10 智爷确认）** —— 批 A、B、C1、C2a、C2b（SDK 真装能力）、D-1（启动窗口形态修正 + 截图）、D-2（设备交互）、E（六步引导 + 安装入口）（2026-12-07）、JRE 自动安装（12-08）、引导改「缺件才弹确认框」（12-09）、批 F（定位模拟，含界面入口与城市预设）（12-09）均已实施并推送。**仅剩分发前的打包验收**（`build.ps1` + EXE 三种入口实测；仓库中确无该脚本，属交付事项而非功能缺口）
> 基线：GitHub `cwztestbay` @ `71d7d4d`（2026-12-10）
> 后续增量需求见《掌测舱V3.2-多版本镜像与多开-实施计划》  
> 目标：把掌测舱从「独立 Python 子进程服务」改造为「AsyncTest Electron 主进程内的 JS 模块」  
> 本文只管工程批次、迁移映射、文件改动与交付清单。UI 视觉以《掌测舱接入AsyncTest-界面设计方案》+ 视觉稿 v2 为准。

---

## 一、背景与三条铁律

现有实现是 `Electron Main → spawn(py -3.11 -m cwz_testbay mcp) → stdio JSON-RPC → Python core`。用户机器必须装 Python 3.11 才能用掌测舱，这跟「掌测舱是 AsyncTest 的一个模块」这个定位冲突。

本次架构变更立三条铁律，贯穿全部批次：

| # | 铁律               | 含义                                                                                                |
| - | ---------------- | ------------------------------------------------------------------------------------------------- |
| 1 | **零 Python 运行时** | 不再 spawn 任何 Python 进程；所有能力用 JS 在主进程内实现。用户不需要安装 Python、不需要 pip、不需要虚拟环境                             |
| 2 | **唯一仓库**         | 只在 Gitee 暂存仓 `AsyncTest-front-dev-temp` 开发。GitHub 原库与掌测舱原仓只读，仅作迁移素材                               |
| 3 | **单目录自包含**       | 掌测舱全部实现代码集中在一个顶层目录 `testbay/`。对 AsyncTest 主工程的改动**只允许 dashboard 的入口卡片一处**，其余接线点全部登记在交付清单里，合并时照单施工 |

### 明确不做的四件事

- 不保留 Python 子进程、不保留 `py -3.11` 启动链路
- 不改 GitHub 原库（`AsyncTest-front-dev`，停 `0e672df`）、不新建任何仓库
- 不在 dashboard 之外给主工程新增掌测舱入口
- 不要求用户安装 Python / Java / Node（详见第六节：Java 与 Node 均为可选或内置）

---

## 二、现状盘点（实测）

### 2.1 Python 侧要迁移的能力

| 模块                    |         行数 |     函数数 | 说明                                                |
| --------------------- | ---------: | ------: | ------------------------------------------------- |
| `core/ops.py`         |       1039 |      45 | 17 个对外工具的实现主体 + 内部辅助                              |
| `core/sdk_install.py` |        697 |      32 | SDK 包下载/解压/校验/进度/取消，最复杂的一块                        |
| `core/adb.py`         |        278 |      16 | `runTool` 进程执行器 + adb 封装，含 Windows `.bat`/超时/编码处理 |
| `core/config.py`      |        247 |      16 | 多层配置、SDK/Java 自动探测、状态目录、SDK 根目录持久化                |
| `core/png.py`         |        185 |       7 | 手写 PNG 编解码与像素比较（标准库 `zlib/struct/binascii`）       |
| `core/onboarding.py`  |        140 |       7 | 六步引导状态                                            |
| `core/errors.py`      |         18 |       — | `TestBayError` + 错误码                              |
| `mcp_server.py`       |        388 |       — | 17 个工具注册 + JSON-RPC 主循环                           |
| **合计（不含 GUI/CLI）**    | **约 2992** | **123** | —                                                 |

**关键有利因素：Python core 零第三方依赖。** import 清单全是标准库（subprocess、urllib、zipfile、zlib、xml.etree、threading、pathlib、hashlib…）。迁移是「同逻辑换语言」，不涉及替代第三方库的选型风险。

**关键不利因素：边角处理密集。** `ops.py` 54 处、`sdk_install.py` 30 处、`adb.py` 19 处防御性代码（编码、超时、重试、Windows `CREATE_NO_WINDOW`、`cmd /c` 转发 `.bat`、路径转义）。这些是踩坑换来的，JS 实现必须逐条对齐，不能重写「干净版」。

### 2.2 AsyncTest 侧现状（暂存仓 `6e61190`）

| 位置                                             | 内容                                            | 迁移后处理                                   |
| ---------------------------------------------- | --------------------------------------------- | --------------------------------------- |
| `electron/testbay/testbayBridge.node.js` (209) | spawn Python + stdio JSON-RPC + id→Promise    | **删除**，能力被 JS 注册表替代                     |
| `electron/testbay/testbayRuntime.node.js` (51) | dev/packaged 运行时路径解析                          | **删除**，不再有外部运行时                         |
| `electron/testbay/testbayMain.node.js` (90)    | IPC 注册 + 截图读回 + 文件对话框                         | 迁入 `testbay/main/`，去掉 bridge 依赖         |
| `src/views/electron_views/testbay/` (9 组件)     | 六个 Tab 的完整 UI                                 | 迁入 `testbay/ui/`，组件代码基本不动               |
| `electron/main.js`                             | 2 处 import + init/cleanup + MCP 配置生成 + 窗口隐藏拦截 | 收敛为 2 行 import/init；窗口隐藏拦截保留；MCP 配置生成迁出 |
| `electron/preload.js`                          | `electronAPI.testbay` 6 个方法                   | 收敛为 1 个通用 `call`（其余保留或迁出）               |
| `src/router/index.ts`                          | `/testbay` 路由                                 | 路径改指 `testbay/ui/index.vue`             |
| `src/views/electron_views/dashboard.vue`       | 入口卡片 + `handleEnterTestBay`                   | **保留**，这是唯一允许的主工程 UI 改动                 |
| `public/logo/testbay_*.png`                    | 两张图标                                          | 迁入 `testbay/ui/assets/`                 |

**注意**：`electron/pythonRunner.js` 是 AsyncTest 原有的「用户跑 Python 脚本」功能，**不属于掌测舱**，本次不动、不删。

### 2.2b 历史已提交代码搬迁清单（逐文件）

上面 2.2 只列了「掌测舱目录」和几个明显接线点。为落实铁律 3，**把批 0~批 3 六次提交碰过的全部文件逐一盘清**，避免合并时遗漏散落在主工程里的掌测舱代码：

| 提交                            | 文件                                                          | 本次处理                                                                                                                                                                              |
| ----------------------------- | ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `a0ee15e` 批 0                 | `electron/testbay/testbayBridge.node.js`                    | **删除**（JS 注册表替代）                                                                                                                                                                  |
| `a0ee15e` 批 0                 | `electron/testbay/testbayRuntime.node.js`                   | **删除**（无外部运行时）                                                                                                                                                                    |
| `a0ee15e` 批 0                 | `electron/testbay/testbayMain.node.js`                      | 迁入 `testbay/main/`，去 bridge 依赖                                                                                                                                                    |
| `114559b`                     | `testbay/index.vue`                                         | 迁入 `testbay/ui/`                                                                                                                                                                  |
| `8f79296` 批 1                 | `public/logo/testbay_full*.png`                             | 迁入 `testbay/ui/assets/`                                                                                                                                                           |
| `8f79296` 批 1                 | `dashboard.vue`                                             | **保留**（唯一入口改动）                                                                                                                                                                    |
| `626ca7b` 批 2                 | `src/views/electron_views/testbay/components/*.vue`         | 迁入 `testbay/ui/components/`                                                                                                                                                       |
| `626ca7b` 批 2                 | `src/components/icons/lucide.ts`                            | **注意**：批 2 加了 `Camera/Circle/CirclePlay/CircleStop/ImageOff` 5 个导出，但 Mind 模块也在用同名图标 → **保留导出不删**，掌测舱组件改为从 `testbay/ui/icons.js` 自行 re-export，两边解耦                                 |
| `626ca7b` 批 2 + `a0ee15e` 批 0 | `src/vite-env.d.ts`                                         | **注意**：全局声明里有 `testbay?: {call/status/stop/screen}` 类型块（批 0 加 21 行、批 2 加 5 行），且**漏声明了批 3 的 `pickFile`/`mcpConfig`** → 迁入 `testbay/ui/types.d.ts` 自行声明，主工程全局声明里的 `testbay` 块**删除** |
| `8a3e31d` 批 2 收尾              | `electron/main.js`                                          | 收敛为 2 行 import/init；**窗口 close→hide 拦截保留**（防崩溃）                                                                                                                                   |
| `8a3e31d` 批 2 收尾              | `DevicePanel.vue` / `index.vue`                             | 迁入 `testbay/ui/`                                                                                                                                                                  |
| `6e61190` 批 3                 | `electron/main.js`（MCP 配置生成 46 行）                           | 迁出到 `testbay/main/mcp-config.js`（D1 定案后决定保留或删）                                                                                                                                    |
| `6e61190` 批 3                 | `electron/preload.js`                                       | 收敛为通用 `call` + 保留 `pickFile`/`screen`；`mcpConfig` 随 D1                                                                                                                            |
| `6e61190` 批 3                 | `src/views/electron_views/testbay/components/*.vue`（5 个新组件） | 迁入 `testbay/ui/components/`                                                                                                                                                       |
| 全部批次                          | `src/router/index.ts`                                       | 路径改指 `testbay/ui/index.vue`                                                                                                                                                       |
| 批 0/1/2                       | `src/views/electron_views/testbay/index.vue`                | 迁入 `testbay/ui/index.vue`                                                                                                                                                         |

**两个易漏点小结**：

1. `src/vite-env.d.ts` 的 `testbay` 类型块 —— 散在主工程全局声明，且历史上有字段遗漏，本次一并修正
2. `lucide.ts` 的 5 个图标导出 —— 因为 Mind 也用，不能直接删，改为掌测舱自带 re-export 解耦

**保留在主工程的掌测舱痕迹（仅 4 处，均为接线）**：`dashboard.vue` 入口卡片、`router` 一行、`main.js` 两行 import/init、`preload.js` API 暴露。其余全部归 `testbay/`。

### 2.3 可复用的现有依赖

暂存仓 `package.json` 已有：

| 依赖                  | 用途       | 迁移中用处                      |
| ------------------- | -------- | -------------------------- |
| `jszip` 3.10.1      | ZIP 解压   | SDK cmdline-tools 包解压      |
| `iconv-lite` 0.4.24 | 编码转换     | adb / `.bat` 输出的 GBK→UTF-8 |
| `undici` 8.9.0      | HTTP 客户端 | 下载 SDK 仓库 XML 与安装包         |

需新增的依赖（详见 6.2）：`pngjs`（PNG 像素比较）、XML 解析（建议 `fast-xml-parser`）。测试用 Node 22 内置 `node:test` + `node:assert`，**不引入测试框架**。

---

## 三、目标架构

### 3.1 调用链

```
dashboard 卡片（唯一主工程 UI 改动）
      │  wm:open
      ▼
testbay/ui/index.vue  ──electronAPI.testbay.call(name, args)──▶  IPC
                                                                  │
                                                                  ▼
                                              testbay/main/ipc.js  →  registry.js
                                                                  │
                                                                  ▼
                                              testbay/main/tools/*  →  core/*
                                                                  │
                                                                  ▼
                                              spawn(adb/aapt/emulator/sdkmanager)  ← 外部 Android 工具链
```

变化点：**砍掉 Python 子进程与 stdio JSON-RPC 两层**，UI 调用经 IPC 直接落到主进程内的 JS 工具函数。返回结构 `{ok, data, error}` 保持不变，Vue 组件零改动。

### 3.2 目录结构（唯一自包含目录）

```
testbay/
├── README.md                    模块说明与快速接入
├── DEPENDENCIES.md              ★ 外部环境依赖清单（合并交付核心）
├── main/                        Electron 主进程侧
│   ├── index.js                 模块入口：initTestbay() / cleanupTestbay()
│   ├── registry.js              17+8 个工具注册表（name/schema/handler）
│   ├── ipc.js                   IPC handler 注册（call/status/file/dialog/screen）
│   ├── mcp-server.js            Node MCP stdio 服务（可选，见决策点 D1）
│   ├── tools/
│   │   ├── env.js               cwz_env_check + 环境项汇总
│   │   ├── device.js            device_list/start/stop + wait_ready
│   │   ├── apk.js               apk_inspect / apk_install
│   │   ├── app.js               app_launch
│   │   ├── ui.js                ui_dump / tap / swipe / input_text / keyevent
│   │   ├── screen.js            screen（含 PNG 比较）
│   │   ├── logcat.js            logcat
│   │   ├── file.js              file_push / file_pull
│   │   ├── sdk.js               sdk_dir / sdk_plan / sdk_install / ime_install
│   │   └── onboarding.js        onboarding_state / mark / reset
│   └── core/
│       ├── adb.js               runTool + adbRead/Write/Bytes + Windows 进程细节
│       ├── config.js            多层配置 + SDK/Java 探测 + 状态目录
│       ├── png.js               PNG 编解码与像素比较
│       ├── errors.js            TestBayError + 统一错误码
│       └── state.js             状态文件（owned devices / onboarding）读写
├── ui/                          渲染进程侧（Vue 组件，从现有目录迁入）
│   ├── index.vue
│   ├── components/              AppPanel / DevicePanel / EnvPanel / FilePanel /
│   │                            LogPanel / McpPanel / ScreenPreview / ToolPanel
│   ├── assets/                  testbay_full.png / testbay_full_light.png
│   ├── icons.ts                 掌测舱自用图标 re-export（与主工程 lucide.ts 解耦）
│   └── types.d.ts               electronAPI.testbay 类型声明（从 vite-env.d.ts 迁出，补齐 pickFile/mcpConfig）
└── tests/                       node:test 单元测试
    ├── config.test.js
    ├── adb.test.js
    ├── registry.test.js
    ├── png.test.js
    └── ui-ops.test.js
```

**为什么主进程与 UI 物理分开**：Electron 架构约束——主进程代码必须被 Node/Electron 直接 import（不能走 Vite 编译），UI 代码必须被 Vite 打包。技术上无法塞进同一个物理目录。方案是把两者都收进顶层 `testbay/`，从「掌测舱模块」视角仍是一个独立文件夹，合并时整个目录搬迁即可。

---

## 四、视角一：Python 代码迁移

### 4.1 17 个现有工具 → JS 实现映射

|  # | MCP 工具             | JS 实现             | 依赖的外部工具                                      |
| -: | ------------------ | ----------------- | -------------------------------------------- |
|  1 | `cwz_env_check`    | `tools/env.js`    | adb/aapt/emulator/avdmanager/sdkmanager/java |
|  2 | `cwz_device_list`  | `tools/device.js` | adb、AVD 目录                                   |
|  3 | `cwz_device_start` | `tools/device.js` | emulator、adb                                 |
|  4 | `cwz_device_stop`  | `tools/device.js` | adb                                          |
|  5 | `cwz_apk_inspect`  | `tools/apk.js`    | aapt / aapt2                                 |
|  6 | `cwz_apk_install`  | `tools/apk.js`    | adb                                          |
|  7 | `cwz_app_launch`   | `tools/app.js`    | adb                                          |
|  8 | `cwz_ui_dump`      | `tools/ui.js`     | adb（uiautomator dump + exec-out cat）         |
|  9 | `cwz_tap`          | `tools/ui.js`     | adb                                          |
| 10 | `cwz_swipe`        | `tools/ui.js`     | adb                                          |
| 11 | `cwz_input_text`   | `tools/ui.js`     | adb / ADBKeyboard                            |
| 12 | `cwz_keyevent`     | `tools/ui.js`     | adb                                          |
| 13 | `cwz_screen`       | `tools/screen.js` | adb + PNG 编解码                                |
| 14 | `cwz_logcat`       | `tools/logcat.js` | adb                                          |
| 15 | `cwz_file_push`    | `tools/file.js`   | adb                                          |
| 16 | `cwz_file_pull`    | `tools/file.js`   | adb                                          |
| 17 | `cwz_sdk_dir`      | `tools/sdk.js`    | 状态目录写权限                                      |

### 4.2 批 4 待补的 8 个工具（本次一并迁移到位）

`onboarding_state` / `onboarding_mark` / `onboarding_reset` → `tools/onboarding.js`；`sdk_plan` → `tools/sdk-plan.js`、`sdk_install` / `ime_install` → `tools/sdk-install.js`，队列读写 → `core/sdk-queue.js`；另有 JS 化新增的 `sdk_queue`（查询/许可/取消/清空）→ `core/sdk-queue.js`；`show_emulator` → `tools/device.js`；`cwz_sdk_dir` 已在上表。这些在 Python 侧只有 `onboarding.py` 和 `sdk_install.py` 的底层函数，**没有 MCP 工具层**——JS 化时直接在 registry 注册，省掉一次「先在 Python 加工具、再迁移」的往返。


### 4.2b JS 化新增：定位模拟 `cwz_location_mock`

Python 版没有这个工具。来源是实测一个强依赖定位的业务 app（格力云派工）在模拟器上跑不通采集：模拟器默认无定位，app 在**本地提交前校验**里直接拦「当前定位信息异常，请确保网络通畅」，请求根本没发出去。手工敲 `adb emu geo fix` 能绕过，但坑极多，值得做成工具。

**工具签名**

```jsonc
// cwz_location_mock
{
  "city": "zhuhai",          // 可选，城市预设（12 个），省去手填坐标
  "lat": 22.253092,          // 与 city 二选一；同时给时以 lat/lon 为准
  "lon": 113.531662,
  "alt": 20,                 // 可选，海拔，默认 20
  "velocity": 5,             // 可选，速度，单位节（knots），默认 5 ≈ 2.57 m/s
  "wait": 0,                 // 可选，最多等回读确认的秒数，默认 0（立即返回）
  "serial": "emulator-5554"  // 可选，缺省取唯一在线设备
}
→ {
  "ok": true,
  "serial": "emulator-5554",
  "requested": { "lat": 22.253092, "lon": 113.531662, "city": "zhuhai", "label": "珠海" },
  "applied":   { "lat": 22.253092, "lon": 113.531662, "accuracy": 5 } | null,
  "verified": true,
  "state": "applied",        // applied | already | queued，见下
  "injected": 1,             // 实际注入次数，默认 1
  "providerActive": true,    // 回读时 provider 是否在请求定位
  "elapsedMs": 693,
  "hint": ""
}
```

**`state` 三态，只有 `error` 才是失败**

| `state` | 含义 | 处理 |
|---|---|---|
| `applied` | 本次注入被回读确认（`et` 已刷新） | 继续操作 app |
| `already` | 模拟器此前就在该坐标，本次已重新下发 | 继续操作 app |
| `queued` | 已下发待生效。provider 空闲时 `dumpsys` 不刷新 `last location`，读不到回读值，**属正常** | 不要重试，直接操作 app |

`verified` 保留为 `state !== 'queued'` 的布尔简写。

**错误码**：`E_LOCATION_INVALID`（坐标缺失/越界/未知城市）· `E_EMULATOR_REQUIRED`（serial 不是 `emulator-*`，真机不支持）· `E_LOCATION_NOT_APPLIED`（**只用于模拟器明确回 `KO` / adb 报错**，不是「回读没命中」——回读没命中归 `queued`）。

**实现要点（全部来自 2026-12-09 实测）**

1. **命令参数顺序是「经度在前」**：`adb -s <serial> emu geo fix <lon> <lat> [alt] [satellites] [velocity]`。写成 `<lat> <lon>` 会静默注入到错误位置，而且同样返回 `OK`。
2. **注入是持久的，不是几秒的窗口**：14:58 注入珠海，15:07 再采集仍拿到珠海省市区。坐标写进 emulator 的 GPS 状态后一直有效，直到再次注入或模拟器重启。**一次调用即可**，不需要循环注入、也不需要人卡时机。
3. **`dumpsys location` 的 `last location` 只在 provider 活跃时刷新**：`ProviderRequest[OFF]` 时注入完立刻回读，拿到的还是上一次的旧值。这不代表没生效，只是没有新 report 输出。所以回读只能当「强证据」：命中 → `applied`（比 `et` 判断是否本次刷新，未刷新则 `already`）；读不到 → `queued`，**不报失败**。
4. **`satellites` 参数无效**：无论传 8 还是 12，dumpsys 恒为 `satellites=0, maxCn0=0`。实测腾讯定位 SDK 也不因此拒绝。**不要靠伪造卫星数骗校验**，本工具不暴露该参数。
5. **`alt` / `velocity` 只在 GNSS 引擎活跃时被保存**：provider 空闲时注入只保留经纬度，alt/vel 保留上一次的值（实测注入后 `alt` 仍是上一轮的 20.0）。这两个是可选的附加信息，缺失不影响定位可用性。
6. **坐标必须落在陆地**：注入到海面（如 `113.50, 22.20` 珠海机场西南海域）会拿到 GPS 坐标但逆地理编码返回空，表现为「定位有值、省市区为空」的假故障。所以 `lat`/`lon` 的 description 里直接写了珠海格力总部的参考坐标，降低模型编海上坐标的概率。
7. `hAcc`（精度）实测恒为 **5.0 m**，与任何参数无关，无需伪造。

**与 app 的配合方式**

没有配合要求：**注入 → 直接操作 app**。腾讯定位 SDK 请求定位时，`gps provider` 从 emulator 的 GPS 状态里取出当前坐标并输出 report，自然就是注入值。既不要求 app 先停在某个页面，也不要求在窗口期内重复注入。

**这条是对早前设计的纠正**：先前判断「窗口约 5 秒、必须循环注入 30 秒骑窗口」，是把「app 单次定位请求持续约 5 秒」误当成「坐标有效期」。实测证明坐标持久有效后，`hold` 参数与循环注入已删除，改为默认注入一次即返回（实测端到端 693 ms）。`wait` 参数保留，默认 0，仅在需要「本次注入被回读确认」的强证据时才传。

**实测效果**：注入珠海坐标后走完采集提交，接口返回 `statusCode: 200`，响应体带 `collectionGpsProvince=广东省 / collectionGpsCity=珠海市 / collectionGpsVillage=香洲区`；SDK 还把坐标纠正成 `113.531662, 22.253092`（不是注入的原始值）——说明它确实做了定位 + 逆地理编码，不是照抄。

**界面入口（2026-12-09 已实现）**：「工具」Tab 的 `ToolPanel` 增加第三张卡「定位模拟」——顶部琥珀色提示块（「点一次就长期有效」，明确不用挑时机）、城市预设下拉（选中即填坐标，可再改）、经纬度输入、注入按钮、结果行。徽标三态：**已生效**（绿，回读确认）/ **已下发**（琥珀，`queued`，不是失败）/ **失败**（红，仅 `error`）。注入是毫秒级操作，无倒计时。城市表在 UI 与 `main/tools/location.js` 各存一份（UI 那份只用于填数，注入永远传 lat/lon），新增城市需两处同步。

**不做**：地图选点、在截图预览上叠加坐标。成本收益不划算。

**实施记录（2026-12-09）**：`tools/location.js` 单文件承载全部逻辑（无新 core 模块——无状态、不落盘、只依赖 adb）。导出 `CITY_PRESETS` / `gpsSection` / `parseGpsLocation` / `sameCoord` / `resolveTarget` / `locationMock`，纯函数单独导出便于离线单测。`locationMock(config, options, deps)` 第三参数支持注入 `adbRead` / `resolveSerial` / `sleep`（与 `createInstallRunner` 同一套思路），测试不碰真机。工具注册为 `cwz_location_mock`（第 27 个）。真实 dumpsys 里 `ProviderRequest` 前缀是 `service: ProviderRequest[OFF]`，正则已兼容。真机实测（emulator-5554）：provider 空闲时注入按新语义返回 `state: "already"`（模拟器此前已在该坐标），端到端 693 ms，不再空转 30 秒。

**手工验证（2026-12-09 智爷已验）**：14:58 注入珠海，15:07 再走采集，本地校验未报定位异常，接口正常返回省市区 —— 这是推翻「5 秒窗口」判断、改成持久语义的直接依据。

### 4.3 底层能力映射

| Python                | JS                                                                 | 迁移要点                                                                                                                                   |
| --------------------- | ------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------- |
| `core/adb.py`         | `core/adb.js`                                                      | `spawn` 替代 `subprocess.run`；保留超时后 kill 进程组、Windows `CREATE_NO_WINDOW`（`windowsHide: true`）、`.bat` 经 `cmd /d /c` 转发、`LOCALAPPDATA` 编码处理 |
| `core/config.py`      | `core/config.js`                                                   | 保留三层配置优先级（内置 → 用户状态 → EXE 旁）、SDK 自动探测顺序、Java 探测；`state_dir()` 用 `app.getPath('userData')` 或 `LOCALAPPDATA`                             |
| `core/sdk_install.py` | `core/sdk-queue.js` + `tools/sdk-plan.js` + `tools/sdk-install.js` | 按职责三分：队列持久化 / 安装计划 / 执行状态机。官方仓库 XML 解析、`cmdline-tools` 引导安装、SHA256 校验、`sdkmanager` 进度事件、取消令牌在 C2b；原有 30 处防御逻辑逐条对齐                      |
| `core/png.py`         | `core/png.js`                                                      | 建议改用 `pngjs` 做编解码，只保留像素比较逻辑（原 Python 手写 185 行可缩到约 50 行）                                                                                |
| `core/onboarding.py`  | `core/state.js` + `tools/onboarding.js`                            | 状态文件 JSON 读写，六步文案照搬                                                                                                                    |
| `core/errors.py`      | `core/errors.js`                                                   | 错误码字符串不变，前端 `{ok,data,error}` 契约不变                                                                                                     |

### 4.4 测试策略

- 用 Node 22 内置 `node:test`，测试文件放 `testbay/tests/`，脚本 `test:testbay`
- Python 的 232 项测试**不能自动迁移**，按行为重写。优先级：
  1. `config`（SDK/Java 探测优先级、状态目录）
  2. `adb`（runTool 超时、`.bat` 转发、编码）
  3. `registry`（17+8 工具的输入校验与返回结构）
  4. `png`（像素比较百分比）
  5. `sdk`（下载/校验/进度，用本地 fixture，不真打网络）
- 不追求 232 项逐一对应；追求**核心行为覆盖 + 端到端自测清单**（见第七节）

---

## 五、视角二：唯一仓库

### 5.1 仓库纪律

| 角色        | 路径                                          | remote                                                     | 纪律                               |
| --------- | ------------------------------------------- | ---------------------------------------------------------- | -------------------------------- |
| **唯一工作仓** | `D:/PycharmWorkspace/AsyncTest-testbay-dev` | `https://gitee.com/c-coffee/async-test-front-dev-temp.git` | 所有改动、提交、推送都在这里                   |
| 只读参考      | `D:/PycharmWorkspace/AsyncTest-front-dev`   | GitHub 原库                                                  | 停 `0e672df`，不 commit/push/rebase |
| 只读参考      | `D:/PycharmWorkspace/cwz TestBay V1.0`      | —                                                          | Python 源码迁移素材；不 commit/push      |

### 5.2 现有未提交改动的处理

掌测舱原仓当前有 2 个未提交文件：`cwz_testbay/mcp_server.py`、`tests/test_mcp.py`（新增 `cwz_sdk_dir` 工具）。**新方向下 Python 代码全部废弃，这两个改动不提交、不合入**，保留在工作区即可，不主动回退（避免破坏性操作）。其能力由 `tools/sdk.js` 承接。

### 5.3 提交节奏

- 每批做完报「改动 + 自测结果 + 是否需手工验证 + 验证步骤」
- 需手工验证的先不提交，等智爷点头后一次性**中文 message** 提交推送
- commit 前缀建议：`feat(testbay-js):` / `refactor(testbay-js):` / `test(testbay-js):`

---

## 六、视角三：合并交付清单

### 6.1 ★ 外部环境依赖清单（`testbay/DEPENDENCIES.md`）

这是合并交付的核心内容。掌测舱不依赖 Python，但**依赖 Android 工具链**。合并到任何 Electron 工程前，必须按此清单准备环境。

#### 必需（缺少则对应功能不可用）

| 依赖                                       | 典型路径 / 来源                          | 支撑功能                       | 缺失表现                   |
| ---------------------------------------- | ---------------------------------- | -------------------------- | ---------------------- |
| Android SDK 根目录                          | `%LOCALAPPDATA%\Android\Sdk` 或用户配置 | 全局                         | 环境检测报「SDK 未配置」         |
| `platform-tools/adb.exe`                 | SDK 内                              | 几乎所有工具                     | 设备列表为空、工具调用失败          |
| `build-tools/<ver>/aapt.exe`             | SDK 内                              | `apk_inspect`              | APK 解析失败               |
| `build-tools/<ver>/aapt2.exe`            | SDK 内（可选回退）                        | APK 解析兜底                   | 新打包 APK 可能读不到 manifest |
| `emulator/emulator.exe`                  | SDK 内                              | `device_start`             | 无法启动模拟器                |
| `cmdline-tools/<ver>/bin/sdkmanager.bat` | SDK 内                              | `sdk_plan` / `sdk_install` | 无法自动安装 SDK 组件          |
| `cmdline-tools/<ver>/bin/avdmanager.bat` | SDK 内                              | 创建 AVD                     | 无法自动建 AVD              |
| `system-images/…`                        | SDK 内                              | 创建 AVD                     | 无可用系统镜像                |
| AVD 目录                                   | `~/.android/avd`                   | 设备列表 / 启动                  | 列不到 AVD                |

#### 推荐（影响体验）

| 依赖                | 来源                                                                             | 支撑功能            | 缺失表现         |
| ----------------- | ------------------------------------------------------------------------------ | --------------- | ------------ |
| `ADBKeyboard.apk` | `https://gitee.com/Dillon82/ADBKeyBoard/raw/master/ADBKeyboard.apk`（备源 GitHub） | 中文/特殊字符输入       | 中文输入不可用      |
| AEHD 加速器          | Windows 驱动                                                                     | 模拟器硬件加速         | 模拟器启动慢或失败    |
| Java / JRE        | `JAVA_HOME` 或 SDK 内置                                                           | `sdkmanager` 运行 | 无法自动装 SDK 组件 |

#### 网络依赖

| URL                                                          | 用途                         |
| ------------------------------------------------------------ | -------------------------- |
| `https://dl.google.com/android/repository/repository2-3.xml` | 解析官方仓库、定位 cmdline-tools 版本 |
| `dl.google.com`                                              | 下载 SDK 包                   |
| `gitee.com` / `github.com`                                   | 下载 ADBKeyboard.apk（双源回退）   |

#### 文件系统与环境变量

| 项                                                                  | 用途                                              |
| ------------------------------------------------------------------ | ----------------------------------------------- |
| `%LOCALAPPDATA%`                                                   | 状态目录（config.json、owned devices、onboarding.json） |
| `LOCALAPPDATA` / `JAVA_HOME` / `ANDROID_HOME` / `ANDROID_SDK_ROOT` | SDK 与 Java 自动探测                                 |
| `app.getPath('userData')`                                          | 用户配置持久化（替代 Python 的 state_dir）                  |

#### Windows 特有处理（迁移时必须保留）

- `.bat`（sdkmanager/avdmanager）必须经 `cmd /d /c` 启动，直接 spawn 会失败
- `windowsHide: true` 替代 `CREATE_NO_WINDOW`，避免弹黑框
- 子进程输出可能 GBK 编码，需 `iconv-lite` 转码后再解析
- 超时后必须 kill 整个进程树，否则孙进程不退出（原 `emulator -accel-check` 踩过坑）

#### Node 侧新增依赖（合并时一并安装）

| 依赖                          | 用途                          | 体积量级 |
| --------------------------- | --------------------------- | ---- |
| `pngjs`                     | PNG 编解码 / 像素比较              | 小    |
| `fast-xml-parser`           | uiautomator XML / 仓库 XML 解析 | 小    |
| `node:test` + `node:assert` | 测试（内置，无需安装）                 | 0    |

### 6.2 主工程接线点清单（合并时照单施工）

|  # | 文件                                       | 改动                                                                                                | 级别              |
| -: | ---------------------------------------- | ------------------------------------------------------------------------------------------------- | --------------- |
|  1 | `src/views/electron_views/dashboard.vue` | 加第 6 张卡片 + `handleEnterTestBay()`                                                                 | **唯一允许的 UI 改动** |
|  2 | `src/router/index.ts`                    | 加 `/testbay` 路由，component 指向 `testbay/ui/index.vue`                                               | 声明式接线           |
|  3 | `vite.config.*`                          | 加 alias `@testbay` → `<root>/testbay`（可选，也可用相对路径）                                                 | 构建接线            |
|  4 | `electron/main.js`                       | `import { initTestbay, cleanupTestbay } from '../testbay/main/index.js'` + 在 app ready / quit 时调用 | 生命周期接线          |
|  5 | `electron/preload.js`                    | 暴露 `electronAPI.testbay.call/status/stop/pickFile/screen`                                         | API 接线          |
|  6 | `package.json`                           | `build.files` 加 `testbay/**/*`（白名单不含则打包丢失）                                                        | 打包接线            |
|  7 | `package.json`                           | dependencies 加 `pngjs`、`fast-xml-parser`；scripts 加 `test:testbay`                                 | 依赖接线            |

**合并步骤**：① 复制整个 `testbay/` 目录 → ② 按上表改 7 个接线点 → ③ `yarn install` → ④ 按第七节验收。

**注意**：`electron/main.js` 里现有的「`testbay-workbench` 窗口 close 拦截 → hide」逻辑**必须保留**（点 X 不退出 app，曾修过 `0xc000041d` 崩溃），合并时不能丢。

---

## 七、批次划分与验收

### 批 A · 地基与接线（最小闭环）· ✅ 已实施

- 建 `testbay/` 目录骨架、`core/{errors,config,adb,state}.js`、`registry.js`、`ipc.js`、`main/index.js`
- 改 7 个接线点；删除旧的 `testbayBridge.node.js` / `testbayRuntime.node.js`
- 实现 `cwz_env_check` + `cwz_device_list`，UI 迁入 `testbay/ui/`
- **验收**：dashboard 点卡片进掌测舱，环境检测和设备列表显示真实数据；主进程无 Python 进程（`tasklist` 查不到 `python.exe`）；`node --check` 全过；`vue-tsc` testbay 相关 0 报错

**实施记录（2026-12-07）**，与上面计划有 5 处差异：

1. `ui/icons.js` → **`icons.ts`**：项目是 TS 工程，`.js` 模块在 strict 下报 TS7016，改 TS 后零声明成本
2. 配置层级砍掉 Python 的「EXE 旁 config.json」覆盖（Electron 无此惯例），改为 **包内默认 + 用户状态目录**两层
3. 顺带落地 `mcp-config.js` + `mcp-server.js`（D1 已定）：MCP 服务端先暴露已接入的 3 个工具，批 E 只做打包验证与补齐
4. `cwz_sdk_dir` 一并实现（原本算批 C）：`EnvPanel` 的「更换」按钮在批 A 就可用，不留残功能
5. 未接入的 21 个工具统一返回 `E_TOOL_PENDING` 并标注所属批次，不返回含糊的「未知工具」

自测：`node --test` 22 项全绿；`vue-tsc` 213 条历史报错持平、testbay 相关 0；`vite build` 通过；`main.js`/`preload.js`/全部新文件 `node --check` 通过。**Electron 实机点按需智爷手验**（当前环境起不了 GUI）。

### 批 B · 设备与模拟器 · ✅ 已实施

- `device_start` / `device_stop` / `wait_ready` / `show_emulator`
- 对齐超时、进度、owned devices 状态文件
- **验收**：能幂等启停模拟器；长任务期间 UI 按钮禁用且有加载态；关窗后无残留 adb/emulator 进程

**实施记录（2026-12-07）**，与上面计划有 3 处差异：

1. **阶段推送走新增 IPC 通道** `testbay:stage`：`callTool(name, args, {onStage})` → `webContents.send` → `electronAPI.testbay.onStage`。Python 版的 `on_stage` 回调在 MCP 层根本没接到 UI，这次补上了，UI 的 `launching/booting/bootanim/package/unlock/ui` 文案终于有真实数据源
2. **`show_emulator` 退化为「窗口模式启动」**（D2 定案不迁 `emulator_host.py`），返回 `shown` / `window: 'native'`；已在运行时只等就绪，不重复拉起
3. **`wait_ready` 不做独立 MCP 工具**（与 Python 一致）：它是 `device_start` 的内部阶段，只导出函数供测试与后续批 C/D 复用

自测：`node --test` **31 项全绿**（新增 8 项设备用例，含幂等、阶段顺序、归属记录、三种 stop 短路、就绪超时）；`vue-tsc` 213 条历史报错持平、testbay 相关 0；`vite build` 通过。**真机启停需智爷手验**（本机无 SDK/AVD，只能验证报错链路）。


### 批 C · 应用与文件 · ✅ C1、C2a、C2b 全部实施

- `apk_inspect` / `apk_install` / `app_launch` / `file_push` / `file_pull` / `sdk_dir`
- SDK 安装能力 `sdk_plan` / `sdk_install` / `ime_install`（含下载/校验/进度/取消）
- **验收**：选 APK 能解析并安装；push/pull 走系统对话框；设置 SDK 目录后环境项刷新；装组件时进度实时可见且可取消

**实施记录（2026-12-07）**：按体量拆成两段实施，C1 先交付。

- **C1 已完成**：`tools/apk.js`（aapt badging 解析 + aapt2 回退 + minSdk/ABI 预检，解析失败降级为 warning 继续装）、`tools/app.js`（`am start -W -n` 与 `monkey -c LAUNCHER` 两条路径）、`tools/file.js`（远程路径防 `-` 注入、pull 自动建父目录）。UI 的「应用」「文件」两个 Tab 从 `E_TOOL_PENDING` 变为可用，无需改前端。
- **C2a 已完成（2026-12-07）**：`core/sdk-queue.js`（队列读写 + 损坏保护 + 续跑合并 + 许可 + 取消 + 进度解析）、`tools/sdk-plan.js`（`resolve_install_plan` 完整移植 + 本地/仓库双版本探测）、`tools/sdk-install.js`（安装状态机：许可门禁、build-tools 定版、逐包调度、失败即停、取消收尾、进度单调 + 1s 节流落盘）。新增工具 `cwz_sdk_plan` / `cwz_sdk_queue`（后者是 JS 化新增：Python 版由 GUI 直接操作队列，没有对应 MCP 工具）。
- **C2b 已完成（2026-12-07）**：四个新模块，全部零第三方依赖。
  - `core/download.js`：`node:http(s)` 流式下载，`.part` 临时文件 + `Range` 续传；服务端回 200（不认 Range）时把 offset 归零整体重写，**绝不把两段拼成脏文件**；`AbortSignal` 可取消；`verifyChecksum` 校验失败会删掉坏文件（留着会让下次续传接着用）。
  - `core/zip.js`：手写 ZIP 读取（EOCD 定位 + 中央目录 + local header），支持 stored(0)/deflate(8)。**zip-slip 硬拒绝**：`../x`、`/abs`、`C:\abs` 三种写法全拦。不支持 ZIP64（SDK 包用不到）。仓库里没有 zip 写库，测试自带 `tests/fixtures/zip.js` 构造器。
  - `tools/sdk-repository.js`：正则切片解析 `repository2-3.xml`，只挑 channel-0 稳定通道 + 版本 ≤19.0.0 + windows 的 cmdline-tools；下载地址强制 `dl.google.com` 的 https（仓库是网络来的，不能让它把可执行文件指到任意主机）。
  - `core/adb.js::runStream`：按 `\r\n`/`\r`/`\n` 切行，兼容 sdkmanager 的 `\r` 原地刷新进度条；支持 AbortSignal 与超时（走 `killTree`）。
- **C2b 的两个关键修正**：
  1. **sdkmanager 现场探测**：`config.sdkmanager` 在 `loadConfig()` 时就定死了，而 cmdline-tools 正是本次刚装进去的——同一个 config 对象里它永远是 `null`，会导致「先装 cmdline-tools 再装 platform-tools」在第二个包直接失败。runner 改为每次 `resolveSdkmanager(config.sdkRoot, config.raw?.sdkmanager)`。
  2. **runner 可注入**：`createInstallRunner(config, overrides)` 的第二个参数能替换下载、解压、仓库解析、sdkmanager 调用，测试因此能**离线跑完整自举链路**（含真解压真落位），不必依赖网络。
- **ADBKeyboard**：优先内置件 `testbay/assets/adbkeyboard.apk`（离线可用），缺失时按 Gitee → GitHub 依次下载，两个源各用自己的 SHA256。装完自动 `ime enable`。`cwz_ime_install` 不走队列，直接对在线设备执行。
- **事件通道**：SDK 安装的细粒度事件（`download` / `output` / `package_progress` / `package_done` / `package_failed` / `overall`）走新增的 `testbay:event` IPC 通道 → `electronAPI.testbay.onEvent`。消费方是 `ui/useInstall.ts`（环境面板与引导层共用同一份状态机）。
- **拆两段的原因**：C2a 不联网也能验（计划 + 队列 + 状态机），C2b 必须真下载。先让「缺哪些包」「装到一半能续」这两件用户能感知的事可用。

自测：C1 `node --test` 45 项全绿；C2a 追加 43 项（计划映射、队列往返/损坏/续跑、状态机全分支）后 **88 项全绿**；C2b 追加 30 项（zip 7 / 下载 7 / 仓库解析 7 / 流式执行 6 / runner 10，含真解压与真续传）后 **161 项全绿**。

### 批 D · 工具区 · ✅ D-1（启动窗口形态修正 + 截图）、D-2（设备交互）已实施

- `ui_dump` / `tap` / `swipe` / `input_text` / `keyevent` / `screen` / `logcat`
- PNG 比较用 `pngjs`；XML 解析用 `fast-xml-parser`
- **验收**：控件树刷新与筛选、点节点自动填参、坐标点击/滑动/中文输入/back、截图预览与像素比较、logcat 尾部日志

**实施记录（2026-12-07）**：按「先解决窗口问题」拆成 D-1 / D-2。

- **D-1 已完成**：`cwz_device_start` 默认**带原生窗口**启动 —— 用户点一次「启动」只多出一个手机模拟器窗口，界面里不做任何额外动作（不切 Tab、不自动抓图、不加多余按钮）。
  - **黑框根因（本轮定位）**：`emulator.exe` 与 `qemu-system-x86_64.exe` 都是 **CONSOLE 子系统程序**（PE `Subsystem=3`）。直接 `spawn` + `windowsHide: true`（`CREATE_NO_WINDOW`）会让 emulator **完全没有**控制台，qemu 无处继承就自己新建一个 —— 用户看到的那个「qemu 的 cmd 黑框」就是它。
  - **解法**：改走 `Start-Process -WindowStyle Hidden`（`spawnHiddenConsole`），emulator 得到一个**存在但隐藏**的控制台，qemu 继承它不再新建；pid 用 `-PassThru` 拿回来，归属记录逻辑不变。PowerShell 通道被组策略/安全软件拦时回退直连 `spawn`（`launchDirect`），能启动但会退回有黑框的老行为。
  - 已知风险点：`-WindowStyle Hidden` 会把经典 Win32 GUI 程序的主窗口一起隐藏（regedit 对照实测：普通启动有句柄，隐藏启动为 0）。模拟器用 Qt，Qt 的 `show_sys` 硬编码 `SW_SHOW` 不读 STARTUPINFO，理论上不受影响；若实测窗口不出来，再加 `EnumWindows + ShowWindow` 强制显示。
  - `-no-window`（`headless: true`）保留给自动化跑批，UI 不再使用。
  - `cwz_show_emulator` 保留（外部 MCP 客户端在 headless 启动后可按需补窗口），`headless: false` + 幂等等就绪。
  - 新增 `tools/screen.js` 实现 `cwz_screen`：`adb exec-out screencap -p` 抓图 + 自读 IHDR 拿尺寸 + 落盘 + 返回 `dataUrl` 供界面直接渲染。截图能力独立于启动流程，用户点「文件」标签页或 `Ctrl+S` 才触发。
- **D-2 已完成**：新增 `tools/ui.js`，六个工具全部接入（已接入工具数 14 → 20）。
  - `ui_dump`：读控件树，支持 `text` / `id` / `desc` 包含匹配与 `query` 跨字段匹配，同时返回屏幕尺寸与旋转角。`uiautomator dump` 遇到 `null root node` 重试一次（界面切换瞬间的已知抖动），其它失败直接抛 `E_DEVICE_NOT_READY`。
  - `tap`：坐标模式与选择器模式二选一，混用直接报错。选择器命中多个不同 bounds 时报 `E_UI_AMBIGUOUS` 并附候选列表，**不盲点第一个**。
  - `swipe` / `input_text` / `keyevent` / `logcat`：对齐 Python 语义。`input_text` 检测到非 ASCII 或 `%s` 字面量就切 ADBKeyboard 广播（`input text` 只吃 ASCII 子集，中文会被静默吞掉），用完恢复原输入法；纯 ASCII 走 `input text` 且空格转成 `%s`。
  - **XML 解析不引 `fast-xml-parser`**：`uiautomator dump` 只有 `<hierarchy>` / `<node>` 两种标签，手写扫描器跟踪引号状态，避免被属性值里合法的 `>` 提前截断，同时省一个依赖。`screen` 的 `compare` 像素比较仍缺 PNG 解码，留到需要时再引 `pngjs`。
  - **UI 打通「点画面即点设备」**：`ScreenPreview` 加点击交互，坐标换算过三道 —— 界面缩放、`object-fit: contain` 的居中留白、图片像素与设备分辨率的比例。点击后自动重抓一帧（等 320ms 让界面动画走完）。
  - 自测：新增 29 项单测（XML 扫描含 `>` / 实体 / 前缀同名标签、bounds、坐标解析、shell 引号、以及六个工具的端到端分支），全量 **122 项全绿**；vue-tsc 掌测舱源码 0 报错（总数 213 持平）；vite build 通过。
- 实测：启动 70.9 秒，阶段推进 `launching→booting→bootanim→package→unlock→ui→ready` 全通；截图 1080×2340 / 492 KB；停止归属判定命中 `owned: true`（`emulator.exe` 会留驻，`pidAlive` 可靠）；`headless: false` 时 `qemu-system-x86_64.exe` 持有唯一可见窗口，`conhost` 的 `MainWindowHandle` 为 0。

### 批 E · MCP、引导与交付 · ✅ 引导与安装入口已实施，打包验收待做

- Node MCP stdio 服务（决策点 D1 定案后实施）
- **六步引导已实施（2026-12-07）**：`tools/onboarding.js`（`loadState`/`saveState`/`markDone`/`reset`/`planFor` 移植）+ `OnboardingOverlay.vue` 六步界面 + `cwz_onboarding_state/mark/reset` 三工具 + `cwz_avd_create`（第 26 个工具，原 GUI 内部能力）。状态落 `onboarding.json`，`done=false` 时自动弹，完成后不再打扰，环境面板「引导」按钮可重走
- **环境面板加了安装入口**：缺项时出「安装缺失组件」卡（计划清单 + 许可勾选 + 逐包进度 + 取消），装完自动复检。之前 C2b 的后端能力没有 UI 出口，用户只能看到「缺少 N 项必需」却无处可点
- **`SettingsPanel` 不再单做**：安装入口直接落在环境面板（用户第一眼就在那看到缺项），避免"设置里才能装"的绕路
- `DEPENDENCIES.md` / `README.md` 定稿；合并交付清单演练
- **验收**：`yarn build:win:prod` 成功；安装包不含任何 Python 文件；全新机器（无 Python）启动掌测舱功能完整；合并交付清单照单可在另一个仓复现

### 批 F · 定位模拟 · ✅ 已实施（2026-12-09，语义已修正为「持久注入」）

- 新增 `tools/location.js`，注册 `cwz_location_mock`（**第 27 个工具**），工具契约见 4.2b
- 实现：注入一次 → 回读当强证据（`applied` / `already` / `queued`）→ 只有模拟器回 KO / adb 报错才抛 `E_LOCATION_NOT_APPLIED`
- 错误码：`E_LOCATION_INVALID`（坐标缺失 / 越界 / 未知城市）、`E_EMULATOR_REQUIRED`（serial 不是 `emulator-*`）、`E_LOCATION_NOT_APPLIED`（注入命令本身失败）。无在线设备交给 `resolveSerial` 统一报 `E_DEVICE_NOT_FOUND`
- UI：「工具」Tab 第三张卡「定位模拟」——城市预设下拉、经纬度、注入按钮、三态徽标（已生效 / 已下发 / 失败），无倒计时
- 测试：`location.test.js` 14 项 —— 命令行拼接顺序、gps/fused 段区分、`et` 刷新判定、`queued` 不报错、`wait>0` 才重试、KO 立即失败、真机拒批
- **验收**：单测全绿；真机（emulator-5554）provider 空闲时返回 `already` / 693 ms；**9 分钟后采集仍拿到珠海省市区（智爷手验通过）**

**为什么单列一批**：不属于 A~E 任何批的范围（Python 版没有对应能力），也不依赖其他批的改动，可随时插入。必要性来自真实业务——没有它，任何「进页面就要求定位」的 app 在掌测舱里都走不完主流程。

---

## 八、待智爷拍板的决策点

| #  | 决策点                                      | 选项                                                                                         | 建议    | 定案                     |
| -- | ---------------------------------------- | ------------------------------------------------------------------------------------------ | ----- | ---------------------- |
| D1 | 外部 Agent 的 MCP 配置复制还要不要？                 | A. 保留，用 Node 写 MCP stdio server（Electron 自带 Node，不依赖用户装 Node）<br />B. 去掉 MCP tab，掌测舱只服务 UI | **A** | ✅ **A**（已实现）           |
| D2 | `emulator_host.py`（745 行，唤出模拟器独立窗口）是否迁移？ | A. 迁移为 JS<br />B. 不做，仅用 adb 启停                                                             | **B** | ✅ **B**                |
| D3 | `DEPENDENCIES.md` 里的 Java 依赖怎么处理？        | A. 要求用户装 Java<br />B. 打包内置 JRE<br />C. 只做提示，不强制                                            | **C** | ✅ **C**                |
| D4 | Python 原仓那 2 个未提交改动                      | A. 保留不动<br />B. 回退                                                                         | **A** | ✅ **A**（Python 代码整体废弃） |

---

## 附：验收总清单

- [ ] `tasklist` 中无 `python.exe` 由掌测舱拉起
- [ ] 用户机器未装 Python，掌测舱全部功能可用
- [ ] 所有掌测舱实现代码在 `testbay/` 一个目录内
- [ ] 主工程改动仅限 dashboard 入口卡片 + 6 处声明式接线
- [ ] `DEPENDENCIES.md` 完整列出外部工具、URL、环境变量、Windows 特有问题
- [ ] `yarn build:win:prod` 成功，安装包不含 Python
- [ ] `node --test testbay/tests/` 全绿
- [ ] `vue-tsc --noEmit` 的 testbay 相关报错为 0
- [ ] `cwz_location_mock` 在 GPS provider 空闲时返回明确失败，不谎报 `verified=true`
