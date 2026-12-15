/**
 * 掌测舱工具注册表。
 *
 * JS 化后不再有「Python 子进程 + stdio JSON-RPC」两层，UI 与外部 MCP 客户端
 * 都直接调用这里的 handler。返回结构统一为 `{ok, data, error}`，与旧链路一致。
 *
 * 计划总工具数 30，按批次逐步填满：
 *   批 A：env_check / device_list / sdk_dir
 *   批 B：device_start / device_stop / show_emulator
 *   批 C1：apk_inspect / apk_install / app_launch / file_push / file_pull
 *   批 C2a：sdk_plan / sdk_queue（队列骨架，下载与安装动作在 C2b）
 *   批 C2b：sdk_install / ime_install
 *   批 D-1：screen（画面在掌测舱内查看）
 *   批 D-2：ui_dump / tap / swipe / input_text / keyevent / logcat
 *   批 E：onboarding_state / onboarding_mark / onboarding_reset / avd_create
 *   批 F：location_mock（定位模拟，Python 版没有；模拟器默认无定位，强依赖定位的 app 会被本地校验拦死）
 *   批 G（V3.2）：system_images（镜像清单，第 28 个）+ sdk_install 支持 packages
 *   批 H（V3.2）：avd_delete（删实例，第 29 个）+ avd_create 名称改为可选
 *   批 I（V3.2）：device_stop 必须点名 serial / avd，多开时不回退默认设备
 *   批 J：guide（引导问诊：现状 + 待向用户确认的问题清单 + 可选建议，第 30 个）
 *
 *   avd_create 是第 26 个：Python 版只在 GUI 内部有建 AVD 的能力（MCP 未暴露），
 *   引导第 5 步要「创建并启动」，环境面板「模拟器实例」缺失项也要有出口，故正式提为工具。
 */

import { loadConfig } from './core/config.js';
import { TestBayError, toErrorPayload } from './core/errors.js';
import { cancelQueue, loadQueue, reconcileStaleQueue, resetQueue, setLicenseConfirmed } from './core/sdk-queue.js';
import { apkInstall, apkInspect } from './tools/apk.js';
import { appLaunch } from './tools/app.js';
import { createAvd, deleteAvd } from './tools/avd.js';
import { deviceList, deviceStart, deviceStop, showEmulator } from './tools/device.js';
import { envCheck } from './tools/env.js';
import { filePull, filePush } from './tools/file.js';
import { guide } from './tools/guide.js';
import { CITY_PRESETS, locationMock } from './tools/location.js';
import { markDone, onboardingState, planFor, reset } from './tools/onboarding.js';
import { captureScreen } from './tools/screen.js';
import { sdkDir } from './tools/sdk.js';
import { systemImages } from './tools/sdk-images.js';
import { cancelActiveInstall, installAdbKeyboard, isInstallActive, startInstall } from './tools/sdk-install.js';
import { appendPackages, sdkPlan } from './tools/sdk-plan.js';
import { inputText, keyevent, logcat, swipe, tap, uiDump } from './tools/ui.js';

/**
 * @typedef {{name: string, description: string, inputSchema: object, handler: (args: any, hooks?: {onStage?: (stage: string) => void, signal?: AbortSignal}) => Promise<any>}} ToolDef
 */

/** @type {Map<string, ToolDef>} */
const registry = new Map();

/** @param {ToolDef} def */
function register(def) {
  registry.set(def.name, def);
}

register({
  name: 'cwz_env_check',
  description: '环境体检：SDK/ADB/模拟器/aapt/Java/磁盘/虚拟化/系统镜像/AVD/在线设备',
  inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  handler: async () => envCheck(loadConfig()),
});

register({
  name: 'cwz_device_list',
  description: '列出 AVD、在线设备与设备写锁',
  inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  handler: async () => deviceList(loadConfig()),
});

register({
  name: 'cwz_sdk_dir',
  description: '设置 Android SDK 根目录并写入用户配置',
  inputSchema: {
    type: 'object',
    properties: { path: { type: 'string', description: 'Android SDK 根目录绝对路径' } },
    required: ['path'],
  },
  handler: async (args) => sdkDir(args),
});

register({
  name: 'cwz_device_start',
  description: '幂等启动模拟器并等到可操作；默认带原生窗口（只多一个手机模拟器窗口，无控制台黑框）',
  inputSchema: {
    type: 'object',
    properties: {
      avd: { type: 'string', description: 'AVD 名称，省略用配置默认' },
      headless: { type: 'boolean', description: '是否无窗口启动，默认 false；自动化跑批可传 true' },
      timeout: { type: 'integer', description: '等待秒数，默认 180' },
    },
    additionalProperties: false,
  },
  handler: async (args, hooks) => {
    const timeout = Number(args?.timeout);
    return deviceStart(loadConfig(), {
      avd: args?.avd ?? null,
      headless: typeof args?.headless === 'boolean' ? args.headless : false,
      timeout: Number.isFinite(timeout) && timeout > 0 ? timeout : 180,
      onStage: hooks?.onStage,
      signal: hooks?.signal,
    });
  },
});

register({
  name: 'cwz_device_stop',
  description: '幂等停止设备；**必须指定 serial 或 avd**（多开时不再回退默认设备，避免关错）。'
    + '只停本程序启动的模拟器，不会误杀外部设备',
  inputSchema: {
    type: 'object',
    properties: {
      serial: { type: 'string', description: '设备序列号，形如 emulator-5554' },
      avd: { type: 'string', description: 'AVD 名称；与 serial 二选一，两者都不给会报 E_DEVICE_TARGET_REQUIRED' },
    },
    additionalProperties: false,
  },
  handler: async (args) => deviceStop(loadConfig(), {
    serial: args?.serial ?? null,
    avd: args?.avd ?? null,
  }),
});

register({
  name: 'cwz_show_emulator',
  description: '以窗口模式启动模拟器；已在运行则直接等到就绪',
  inputSchema: {
    type: 'object',
    properties: {
      avd: { type: 'string', description: 'AVD 名称，省略用配置默认' },
      timeout: { type: 'integer', description: '等待秒数，默认 180' },
    },
    additionalProperties: false,
  },
  handler: async (args, hooks) => {
    const timeout = Number(args?.timeout);
    return showEmulator(loadConfig(), {
      avd: args?.avd ?? null,
      timeout: Number.isFinite(timeout) && timeout > 0 ? timeout : 180,
      onStage: hooks?.onStage,
      signal: hooks?.signal,
    });
  },
});

register({
  name: 'cwz_screen',
  description: '抓取设备当前屏幕并保存为 PNG（返回尺寸与可直接渲染的 dataUrl）',
  inputSchema: {
    type: 'object',
    properties: {
      serial: { type: 'string', description: '设备序列号，省略用配置默认或唯一在线设备' },
      out: { type: 'string', description: '输出文件绝对路径，省略自动存到状态目录 screens/' },
    },
    additionalProperties: false,
  },
  handler: async (args) => captureScreen(loadConfig(), {
    serial: args?.serial ?? null,
    out: args?.out ?? null,
  }),
});

register({
  name: 'cwz_ui_dump',
  description: '读取当前界面控件树（可按 text / resource-id / content-desc 包含匹配筛选）',
  inputSchema: {
    type: 'object',
    properties: {
      serial: { type: 'string', description: '设备序列号，省略用配置默认或唯一在线设备' },
      text: { type: 'string', description: '按控件文本筛选（包含匹配，忽略大小写）' },
      id: { type: 'string', description: '按 resource-id 筛选（包含匹配）' },
      desc: { type: 'string', description: '按 content-desc 筛选（包含匹配）' },
      query: { type: 'string', description: '在 text / resource-id / content-desc 里任一命中即可' },
    },
    additionalProperties: false,
  },
  handler: async (args) => uiDump(loadConfig(), {
    serial: args?.serial ?? null,
    text: args?.text ?? '',
    id: args?.id ?? args?.node_id ?? '',
    desc: args?.desc ?? '',
    query: args?.query ?? '',
  }),
});

register({
  name: 'cwz_tap',
  description: '点击：给 x/y 坐标，或给 text / id / desc 之一按控件点击；两者不能混用',
  inputSchema: {
    type: 'object',
    properties: {
      serial: { type: 'string', description: '设备序列号' },
      x: { type: 'integer', description: '设备像素 x 坐标' },
      y: { type: 'integer', description: '设备像素 y 坐标' },
      text: { type: 'string', description: '控件文本（包含匹配）' },
      id: { type: 'string', description: '控件 resource-id（包含匹配）' },
      desc: { type: 'string', description: '控件 content-desc（包含匹配）' },
    },
    additionalProperties: false,
  },
  handler: async (args) => tap(loadConfig(), {
    serial: args?.serial ?? null,
    x: args?.x ?? null,
    y: args?.y ?? null,
    text: args?.text ?? '',
    id: args?.id ?? args?.node_id ?? '',
    desc: args?.desc ?? '',
  }),
});

register({
  name: 'cwz_swipe',
  description: '滑动：起点到终点，可指定时长（毫秒）',
  inputSchema: {
    type: 'object',
    properties: {
      serial: { type: 'string', description: '设备序列号' },
      from: { type: 'string', description: '起点坐标，格式 "x,y"' },
      to: { type: 'string', description: '终点坐标，格式 "x,y"' },
      duration: { type: 'integer', description: '滑动时长毫秒，默认 300' },
    },
    required: ['from', 'to'],
    additionalProperties: false,
  },
  handler: async (args) => swipe(loadConfig(), {
    serial: args?.serial ?? null,
    from: args?.from,
    to: args?.to,
    duration: args?.duration ?? 300,
  }),
});

register({
  name: 'cwz_input_text',
  description: '输入文本；中文等非 ASCII 自动走 ADBKeyboard（需已安装），纯英文走 input text',
  inputSchema: {
    type: 'object',
    properties: {
      serial: { type: 'string', description: '设备序列号' },
      text: { type: 'string', description: '要输入的文本' },
      submit: { type: 'boolean', description: '输入后按回车，默认 false' },
    },
    required: ['text'],
    additionalProperties: false,
  },
  handler: async (args) => inputText(loadConfig(), {
    serial: args?.serial ?? null,
    text: args?.text,
    submit: Boolean(args?.submit),
  }),
});

register({
  name: 'cwz_keyevent',
  description: '发送按键：back / home / enter / menu / power / volume-up 等，或直接传 keycode 数字',
  inputSchema: {
    type: 'object',
    properties: {
      serial: { type: 'string', description: '设备序列号' },
      key: { type: 'string', description: '按键名称或 keycode 数字' },
    },
    required: ['key'],
    additionalProperties: false,
  },
  handler: async (args) => keyevent(loadConfig(), {
    serial: args?.serial ?? null,
    key: args?.key,
  }),
});

register({
  name: 'cwz_logcat',
  description: '读取设备日志最近若干行，可按 tag 过滤或先清空',
  inputSchema: {
    type: 'object',
    properties: {
      serial: { type: 'string', description: '设备序列号' },
      lines: { type: 'integer', description: '读取行数，默认 200' },
      filter: { type: 'string', description: 'tag 过滤（等价 logcat -s <tag>）' },
      clear: { type: 'boolean', description: '读取前先清空缓冲区' },
    },
    additionalProperties: false,
  },
  handler: async (args) => logcat(loadConfig(), {
    serial: args?.serial ?? null,
    lines: args?.lines ?? 200,
    filter: args?.filter ?? args?.filter_tag ?? null,
    clear: Boolean(args?.clear),
  }),
});

register({
  name: 'cwz_location_mock',
  description: '把模拟器 GPS 定位改到指定坐标（仅 Android 模拟器，真机不支持）。'
    + '注入是持久的：调用一次即长期生效，直到再次调本工具或模拟器重启——'
    + '不需要先切页面、不需要等 app 发起定位请求、也不会几秒后失效，'
    + '拿到结果后直接继续操作 app 即可。'
    + '返回值看 state：applied（本次注入已被系统回读确认）/ already（模拟器本就在该坐标）/ '
    + 'queued（已下发待生效，provider 空闲时读不到回读值，属正常，不要重试）。'
    + '只有 error 才是真失败——底层命令返回 OK 不代表成功，但 ok=true 就代表坐标已写入。',
  inputSchema: {
    type: 'object',
    properties: {
      city: {
        type: 'string',
        enum: Object.keys(CITY_PRESETS),
        description: '城市预设，省去手填坐标（如 zhuhai）；与 lat/lon 同传时以 lat/lon 为准',
      },
      lat: { type: 'number', description: '纬度（十进制度），必须落在地面；珠海格力总部参考值 22.253092' },
      lon: { type: 'number', description: '经度；珠海格力总部参考值 113.531662' },
      alt: { type: 'number', description: '海拔米，默认 20；仅在定位引擎活跃时被写入' },
      velocity: { type: 'number', description: '速度，单位节（knots），默认 5 ≈ 2.57 m/s；同上' },
      wait: {
        type: 'integer',
        description: '最多等待回读确认的秒数，默认 0（立即返回）。一般不用传：'
          + '注入本就持久生效，等待只为拿到「本次注入已被回读」的强证据',
      },
      serial: { type: 'string', description: '模拟器序列号，省略用唯一在线设备' },
    },
    additionalProperties: false,
  },
  handler: async (args) => locationMock(loadConfig(), args ?? {}),
});

register({
  name: 'cwz_apk_inspect',
  description: '读取 APK 包名、版本、ABI、minSdk、启动 Activity',
  inputSchema: {
    type: 'object',
    properties: { apk: { type: 'string', description: 'APK 绝对路径' } },
    required: ['apk'],
    additionalProperties: false,
  },
  handler: async (args) => apkInspect(loadConfig(), args?.apk),
});

register({
  name: 'cwz_apk_install',
  description: '预检后安装 APK（minSdk/ABI 不匹配只告警，不拦安装）',
  inputSchema: {
    type: 'object',
    properties: {
      apk: { type: 'string', description: 'APK 绝对路径' },
      replace: { type: 'boolean', description: '覆盖安装' },
      serial: { type: 'string', description: '设备序列号' },
    },
    required: ['apk'],
    additionalProperties: false,
  },
  handler: async (args) => apkInstall(loadConfig(), {
    apk: args?.apk,
    replace: Boolean(args?.replace),
    serial: args?.serial ?? null,
  }),
});

register({
  name: 'cwz_app_launch',
  description: '启动应用；activity 省略时按 LAUNCHER intent 拉起',
  inputSchema: {
    type: 'object',
    properties: {
      package: { type: 'string', description: '应用包名' },
      activity: { type: 'string', description: 'Activity 全名，可省略' },
      serial: { type: 'string', description: '设备序列号' },
    },
    required: ['package'],
    additionalProperties: false,
  },
  handler: async (args) => appLaunch(loadConfig(), {
    package: args?.package,
    activity: args?.activity ?? null,
    serial: args?.serial ?? null,
  }),
});

register({
  name: 'cwz_file_push',
  description: '本地文件上传到设备，返回本地/远程路径与字节数',
  inputSchema: {
    type: 'object',
    properties: {
      local: { type: 'string', description: '本地文件绝对路径' },
      remote: { type: 'string', description: '设备目标路径' },
      serial: { type: 'string', description: '设备序列号' },
    },
    required: ['local', 'remote'],
    additionalProperties: false,
  },
  handler: async (args) => filePush(loadConfig(), {
    local: args?.local,
    remote: args?.remote,
    serial: args?.serial ?? null,
  }),
});

register({
  name: 'cwz_file_pull',
  description: '从设备下载文件到本地，返回本地/远程路径与字节数',
  inputSchema: {
    type: 'object',
    properties: {
      remote: { type: 'string', description: '设备文件路径' },
      local: { type: 'string', description: '本地保存路径' },
      serial: { type: 'string', description: '设备序列号' },
    },
    required: ['remote', 'local'],
    additionalProperties: false,
  },
  handler: async (args) => filePull(loadConfig(), {
    remote: args?.remote,
    local: args?.local,
    serial: args?.serial ?? null,
  }),
});

register({
  name: 'cwz_system_images',
  description: '列出 Android 系统镜像：本机已装了哪些（扫磁盘，秒回）、仓库里还有哪些能装（跑 sdkmanager --list，首次 30~60 秒，之后走 24 小时缓存）',
  inputSchema: {
    type: 'object',
    properties: {
      refresh: { type: 'boolean', description: '跳过缓存重新问仓库，默认 false' },
      available: { type: 'boolean', description: '是否列仓库可装项；传 false 只列本机已装，不跑 sdkmanager' },
    },
    additionalProperties: false,
  },
  handler: async (args) => systemImages(loadConfig(), {
    refresh: Boolean(args?.refresh),
    available: args?.available !== false,
  }),
});

register({
  name: 'cwz_sdk_plan',
  description: '算出 SDK 还缺哪些组件并按安装顺序返回，不下载不安装',
  inputSchema: {
    type: 'object',
    properties: {
      report: { type: 'object', description: '复用已有的环境体检结果；省略则内部重跑一次体检' },
    },
    additionalProperties: false,
  },
  handler: async (args) => sdkPlan(loadConfig(), { report: args?.report }),
});

register({
  name: 'cwz_sdk_queue',
  description: 'SDK 安装队列：查询进度 / 确认自动接受许可 / 取消未完成项 / 清空',
  inputSchema: {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        enum: ['get', 'license', 'cancel', 'reset'],
        description: 'get=查询（默认）· license=确认自动接受许可 · cancel=把未完成项标记取消 · reset=清空队列',
      },
      confirmed: { type: 'boolean', description: '配合 license，默认 true' },
    },
    additionalProperties: false,
  },
  handler: async (args) => {
    const action = String(args?.action ?? 'get').toLowerCase();
    if (action === 'get') {
      let queue = loadQueue();
      const sdkRoot = queue.sdk_root || loadConfig().sdkRoot;
      // 上次的安装进程中途退出（MCP 断连 / 关程序）会留下孤儿 running：
      // 没人改它、界面永远显示「正在安装」。确认本进程没在跑且持有进程已死 → 回收成 interrupted。
      if (queue.status === 'running' && !isInstallActive(sdkRoot)) {
        queue = reconcileStaleQueue(queue);
      }
      return queue;
    }
    if (action === 'license') return setLicenseConfirmed(args?.confirmed !== false);
    if (action === 'cancel') {
      const before = loadQueue();
      const root = before.sdk_root || loadConfig().sdkRoot;
      if (isInstallActive(root)) cancelActiveInstall(root);
      // 立刻落盘成 cancelled，轮询方下一拍就能看到终态（不必等子进程慢慢退出）
      return cancelQueue('用户取消');
    }
    if (action === 'reset') return resetQueue();
    throw new TestBayError('E_SDK_QUEUE_ACTION', `不支持的队列操作: ${action}`, '可选 get / license / cancel / reset');
  },
});

register({
  name: 'cwz_sdk_install',
  description: '按安装计划补齐 Android SDK 组件（下载/校验/解压/自动接受许可）；可额外指定 packages 装某个系统镜像。'
    + '**立即返回** `{started, running, queue}`，安装任务在后台继续；用 `cwz_sdk_queue`（action=get）轮询进度直到 status 变为 done/failed/cancelled/blocked。'
    + '不要连续重复调用启动第二个任务；要中止用 `cwz_sdk_queue` action=cancel。',
  inputSchema: {
    type: 'object',
    properties: {
      report: { type: 'object', description: '环境体检结果；省略则现场跑一次体检' },
      license_confirmed: { type: 'boolean', description: '是否确认自动接受 Android SDK 许可；省略沿用上次' },
      packages: {
        type: 'array',
        items: { type: 'string' },
        description: '额外要装的包，如 ["system-images;android-33;google_apis_playstore;x86_64"]；'
          + '追加在体检计划之后（缺 sdkmanager/adb 时仍会先补），省略则只按体检计划补齐',
      },
    },
    additionalProperties: false,
  },
  handler: async (args, hooks) => {
    const config = loadConfig();
    const report = args?.report && typeof args.report === 'object' ? args.report : null;
    // 用 planFor 而不是 resolveInstallPlan：它会把「必须等设备/第 5 步才处理」的项
    // 剔出去（如无在线设备时的 ADBKeyboard），否则界面上显示 4 项、实际跑 5 项，
    // 最后卡在装不了的那一项把整批判失败。
    const basePlan = report ? planFor(report, config) : await sdkPlan(config, {});
    // packages 是「追加」不是「替换」：体检缺的组件仍要补齐，否则镜像装不进去
    const plan = appendPackages(basePlan, args?.packages);
    const licenseConfirmed = typeof args?.license_confirmed === 'boolean' ? args.license_confirmed : undefined;
    // 已有任务在跑（本进程或其他进程）：直接返回快照，调用方沿用轮询即可
    if (isInstallActive(config.sdkRoot)) {
      return { started: false, running: true, queue: loadQueue() };
    }
    const started = startInstall(plan, {
      config,
      licenseConfirmed,
      onEvent: hooks?.onEvent,
      signal: hooks?.signal,
    });
    // 关键：不 await `started.promise` —— 1.36GB 镜像要下几分钟，阻塞在这里
    // 会让 MCP 工具调用假死、客户端超时，任务变成孤儿。进度看 cwz_sdk_queue。
    return { started: started.started, running: started.running, queue: started.queue };
  },
});

register({
  name: 'cwz_ime_install',
  description: '在在线设备上安装 ADBKeyboard 输入法并注册 IME（中文输入依赖它）',
  inputSchema: {
    type: 'object',
    properties: {
      serial: { type: 'string', description: '设备序列号；省略用配置默认或唯一在线设备' },
    },
    additionalProperties: false,
  },
  handler: async (args, hooks) => {
    const config = loadConfig();
    const result = await installAdbKeyboard(config, {
      serial: args?.serial ?? null,
      onEvent: hooks?.onEvent,
      signal: hooks?.signal,
    });
    if (!result.ok) {
      // 失败点不同，给的办法也不同：APK 装不上和「装上了但没启用」是两回事
      const tailText = (result.tail ?? []).slice(-2).join(' / ');
      const hint = result.stage === 'ime'
        ? `设备 ${result.serial}：APK 已在设备上，只是输入法没启用。可手动执行 adb -s ${result.serial} shell ime enable ${config.adbKeyboardIme}`
        : `设备 ${result.serial}：adb install 失败，确认设备在线且磁盘可写${tailText ? `；输出：${tailText}` : ''}`;
      throw new TestBayError('E_ADBKEYBOARD_INSTALL', result.error || '输入法安装失败', hint);
    }
    return result;
  },
});

register({
  name: 'cwz_avd_create',
  description: '用已安装的系统镜像创建一台模拟器实例（不下载任何东西；同名可复用）。'
    + '名称**先询问用户想叫什么**，用户不指定时用默认名 mvp_test。',
  inputSchema: {
    type: 'object',
    properties: {
      name: {
        type: 'string',
        description: 'AVD 名称（仅字母数字点下划线短横线）。**先询问用户想叫什么**；用户不指定时用默认名 mvp_test',
      },
      system_image: {
        type: 'string',
        description: '系统镜像，形如 android-31/google_apis_playstore/x86_64；省略则用已装的第一个；'
          + '装了多版本时务必带上，否则会建到别的版本上',
      },
      device: { type: 'string', description: '设备型号，默认 pixel_6' },
      replace: { type: 'boolean', description: '同名时直接复用而不是报错' },
    },
    additionalProperties: false,
  },
  handler: async (args) => createAvd(loadConfig(), {
    ...(args ?? {}),
    name: String(args?.name ?? '').trim() || 'mvp_test',
  }),
});

register({
  name: 'cwz_avd_delete',
  description: '删除一台模拟器实例（只删 AVD 定义，不动系统镜像）；运行中的实例会被拒绝，需先关机',
  inputSchema: {
    type: 'object',
    properties: { name: { type: 'string', description: '要删除的 AVD 名称' } },
    required: ['name'],
    additionalProperties: false,
  },
  handler: async (args) => deleteAvd(loadConfig(), args?.name),
});

register({
  name: 'cwz_guide',
  description: '掌测舱引导问诊（只读、不安装、不联网）：返回当前 SDK/模拟器状态摘要、缺口，'
    + '以及**该向用户确认的问题清单 questions（带选项）**与可选建议 suggestions。'
    + '涉及掌测舱/Android SDK/模拟器的任务，开场先调本工具（可传 goal）；'
    + '把 questions 逐条向用户提问（options 直接给用户选），不要替用户默认决定装不装、装哪个 Android 版本、开几台；'
    + '用户选定后再调用对应工具。',
  inputSchema: {
    type: 'object',
    properties: {
      goal: { type: 'string', description: '用户想做的事（如「装环境」「测 APK」「多开」）；省略则返回「你想先做什么」问题' },
      report: { type: 'object', description: '复用已有 cwz_env_check 结果；省略则现场跑一次体检' },
      want: { type: 'integer', description: '多开内存评估里「想开几台」，默认 2' },
    },
    additionalProperties: false,
  },
  handler: async (args) => guide(loadConfig(), {
    goal: args?.goal ?? '',
    report: args?.report,
    want: args?.want,
  }),
});

register({
  name: 'cwz_onboarding_state',
  description: '首次引导状态与分类计划（哪些能自动装 / 哪些只能给指引）',
  inputSchema: {
    type: 'object',
    properties: {
      report: { type: 'object', description: '环境体检结果；省略则现场跑一次体检' },
      check: { type: 'boolean', description: '传 false 则不跑体检，只返回状态' },
    },
    additionalProperties: false,
  },
  handler: async (args) => onboardingState(loadConfig(), args ?? {}),
});

register({
  name: 'cwz_onboarding_mark',
  description: '标记首次引导已完成（幂等）',
  inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  handler: async () => markDone(),
});

register({
  name: 'cwz_onboarding_reset',
  description: '重置首次引导，回到第 1 步',
  inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  handler: async () => reset(),
});

/** 尚未接入的工具 → 所属批次（批 E 已全部接入，保留空表兼容调用方） */
export const PENDING_TOOLS = {};

/** MCP `tools/list` 用的元数据 */
export function listTools() {
  return [...registry.values()].map(({ name, description, inputSchema }) => ({ name, description, inputSchema }));
}

/** 已实现工具名 */
export function listToolNames() {
  return [...registry.keys()];
}

/** 工具是否已接入 */
export function hasTool(name) {
  return registry.has(name);
}

/**
 * 调用工具，永不抛异常（错误统一进 error 字段）。
 * @param {string} name
 * @param {Record<string, any>} [args]
 * @param {{onStage?: (stage: string) => void, onEvent?: (event: any) => void, signal?: AbortSignal}} [hooks]
 *   长任务的阶段回调 / 细粒度事件（SDK 安装的下载与解压进度）/ 取消信号
 * @returns {Promise<{ok: boolean, data: any, error: {code: string, message: string, hint?: string, data?: any} | null}>}
 */
export async function callTool(name, args = {}, hooks = {}) {
  if (typeof name !== 'string' || !name) {
    return { ok: false, data: null, error: { code: 'E_UNKNOWN', message: '缺少工具名' } };
  }
  const def = registry.get(name);
  if (!def) {
    const batch = PENDING_TOOLS[name];
    if (batch) {
      return {
        ok: false,
        data: null,
        error: {
          code: 'E_TOOL_PENDING',
          message: `${name} 尚未接入（计划批 ${batch}）`,
          hint: '该能力正在从 Python 迁移到 JS，尚未接入本批次',
        },
      };
    }
    return { ok: false, data: null, error: { code: 'E_TOOL_UNKNOWN', message: `未知工具: ${name}` } };
  }

  try {
    const data = await def.handler(args ?? {}, hooks);
    return { ok: true, data: data ?? null, error: null };
  } catch (error) {
    return { ok: false, data: null, error: toErrorPayload(error) };
  }
}
