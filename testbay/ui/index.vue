<template>
  <div class="tb-shell">
    <header class="tb-titlebar" :class="{ 'is-mac': isMac }">
      <div class="tb-brand">
        <img class="tb-mark" :src="testbayMark" alt="" aria-hidden="true" />
        <div class="tb-brand-text">
          <strong>掌测舱</strong>
          <small>移动端模拟工具</small>
        </div>
      </div>
      <div class="tb-titlebar-right">
        <span class="tb-badge" :class="statusClass">{{ badgeText }}</span>
        <div v-if="showWindowControls" class="tb-wincontrols">
          <WinWindowControls
            @minimize="windowAction('minimize')"
            @maximizeToggle="windowAction('maximizeToggle')"
            @close="windowAction('close')"
          />
        </div>
      </div>
    </header>

    <div class="tb-main">
      <DevicePanel
        :avds="deviceData?.avds ?? []"
        :devices="deviceData?.devices ?? []"
        :locks="deviceData?.locks ?? []"
        :loading="deviceLoading"
        :busy-avd="busyAvd"
        :elapsed="elapsed"
        :stage="stage"
        :stopping="stopping"
        @refresh="loadDevices"
        @start="startDevice"
        @stop="stopDevice"
        @create="onCreateAvd"
      />

      <section class="tb-right">
        <div class="tb-tabs" role="tablist" aria-label="工具区">
          <button
            v-for="tab in tabs"
            :key="tab.key"
            class="tb-tab"
            :class="{ 'is-active': activeTab === tab.key, 'is-disabled': tab.disabled }"
            type="button"
            role="tab"
            :aria-selected="activeTab === tab.key && !tab.disabled"
            :disabled="tab.disabled"
            :title="tab.disabled ? `${tab.label} · 下一批启用` : undefined"
            @click="selectTab(tab)"
          >{{ tab.label }}</button>
        </div>

        <div class="tb-tab-panel" role="tabpanel">
          <EnvPanel
            v-show="activeTab === 'env'"
            :data="envData"
            :loading="envLoading"
            :error="envError"
            :setting-sdk="sdkSaving"
            :install="installCtl"
            @refresh="loadEnv"
            @change-sdk="changeSdkDir"
            @onboarding="openOnboarding"
          />
          <AppPanel v-if="activeTab === 'app'" :devices="onlineDevices" :call="call" />
          <FilePanel
            v-if="activeTab === 'file'"
            :devices="onlineDevices"
            :image="screenImage"
            :screen-result="screenResult"
            :screen-loading="screenLoading"
            :screen-error="screenError"
            :call="call"
            @capture="captureScreen"
            @log="appendLog"
          />
          <ToolPanel v-if="activeTab === 'tool'" :devices="onlineDevices" :call="call" />
          <McpPanel v-if="activeTab === 'mcp'" />
          <LogPanel v-if="activeTab === 'log'" :logs="logs" @clear="logs = []" />
        </div>
      </section>
    </div>

    <footer class="tb-statusbar">
      <span class="tb-dot" :class="statusClass" />
      <span>{{ statusText }}</span>
      <span class="tb-status-right">F5 刷新 · Ctrl+S 截图 · Ctrl+1~6 切换 Tab</span>
    </footer>

    <Transition name="tb-toast">
      <div v-if="globalError" class="tb-toast" role="alert" title="点击立即关闭" @click="globalError = ''">{{ globalError }}</div>
    </Transition>

    <EnvPrompt
      :visible="envPromptVisible"
      :missing="envPromptMissing"
      @confirm="acceptEnvPrompt"
      @dismiss="dismissEnvPrompt"
    />

    <OnboardingOverlay
      :visible="onboardingVisible"
      :env-data="envData"
      :env-loading="envLoading"
      :env-error="envError"
      :install="installCtl"
      :avds="onboardingAvds"
      :devices="deviceData?.devices ?? []"
      :busy-avd="busyAvd"
      :stage="stage"
      :elapsed="elapsed"
      :sdk-saving="sdkSaving"
      :ime-installing="imeInstalling"
      :launch-error="globalError"
      @close="onboardingVisible = false"
      @refresh="loadEnv"
      @change-sdk="changeSdkDir"
      @install-confirm="onOnboardingInstall"
      @create-avd="onOnboardingCreateAvd"
      @start-device="startDevice"
      @install-ime="onOnboardingInstallIme"
      @finish="onOnboardingFinish"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import WinWindowControls from '@/components/layout/headers/WinWindowControls.vue';
import type { CallResult, ScreenResult, TestbayApi, TestbayStatus } from './types';
import testbayMark from './assets/testbay_full.webp';
import DevicePanel from './components/DevicePanel.vue';
import EnvPanel from './components/EnvPanel.vue';
import AppPanel from './components/AppPanel.vue';
import FilePanel from './components/FilePanel.vue';
import ToolPanel from './components/ToolPanel.vue';
import McpPanel from './components/McpPanel.vue';
import LogPanel from './components/LogPanel.vue';
import OnboardingOverlay from './components/OnboardingOverlay.vue';
import EnvPrompt from './components/EnvPrompt.vue';
import { useInstall } from './useInstall';

// 类型统一在 ../types.d.ts 声明（JS 化时从主工程 vite-env.d.ts 迁出，补齐 pickFile/mcpConfig）
type DeviceItem = { serial: string; state: string; avd?: string | null; [key: string]: unknown };
type DeviceData = { avds: string[]; devices: DeviceItem[]; locks: Record<string, unknown>[] };

type TabKey = 'env' | 'app' | 'file' | 'tool' | 'mcp' | 'log';
type TabDef = { key: TabKey; label: string; disabled: boolean };
type LogEntry = { id: number; at: string; name: string; ok: boolean; detail: string };

// 顺序与设计文档一致；批 3 起全部 Tab 可用
const tabs: TabDef[] = [
  { key: 'env', label: '环境检测', disabled: false },
  { key: 'app', label: '应用', disabled: false },
  { key: 'file', label: '文件', disabled: false },
  { key: 'tool', label: '工具', disabled: false },
  { key: 'mcp', label: 'MCP', disabled: false },
  { key: 'log', label: '日志', disabled: false },
];
const tabKeys: TabKey[] = tabs.map((tab) => tab.key);
const activeTab = ref<TabKey>('env');
const api = () => (window as any).electronAPI?.testbay as TestbayApi | undefined;

// ===== 窗口控制（独立窗口无系统边框，需自绘标题栏按钮）=====
const route = useRoute();
const isMac = (window as any).electronAPI?.platform === 'darwin';
const showWindowControls = !isMac && !!(window as any).electronAPI?.wm;
const windowKey = computed(() => {
  const raw = route.query.windowKey;
  return typeof raw === 'string' && raw.trim() ? raw.trim() : 'testbay-workbench';
});

function windowAction(action: 'minimize' | 'maximizeToggle' | 'close') {
  const wm = (window as any).electronAPI?.wm;
  if (!wm?.control) return;
  void wm.control(windowKey.value, action);
}

const runtime = ref<TestbayStatus | null>(null);
const envData = ref<CallResult['data'] | null>(null);
const deviceData = ref<DeviceData | null>(null);
const screenResult = ref<ScreenResult | null>(null);
const envLoading = ref(false);
const sdkSaving = ref(false);
const deviceLoading = ref(false);
const screenLoading = ref(false);
const envError = ref('');
const screenError = ref('');
const globalError = ref('');
/**
 * 红条自动消失（3 秒）。
 *
 * 红条是 fixed 浮层，压在界面右下角，引导层展开时会挡到按钮。
 * 它承载的都是「这一刻发生了什么」的提示，不是需要长期驻留的状态；
 * 真正的持续性问题由环境面板 / 设备列表就地展示，所以定时清掉是安全的。
 */
const TOAST_TTL = 3000;
let toastTimer: ReturnType<typeof setTimeout> | null = null;
watch(globalError, (value) => {
  if (toastTimer) {
    clearTimeout(toastTimer);
    toastTimer = null;
  }
  if (!value) return;
  toastTimer = setTimeout(() => {
    globalError.value = '';
    toastTimer = null;
  }, TOAST_TTL);
});
const logs = ref<LogEntry[]>([]);
let logSeq = 0;
const busyAvd = ref<string | null>(null);
const stopping = ref(false);
const stage = ref('');
const elapsed = ref(0);
const onboardingVisible = ref(false);
/** 环境缺口提示框：缺必需组件时先问一句要不要进引导，不直接把人拽进去 */
const envPromptVisible = ref(false);
const envPromptMissing = ref<{ key: string; label: string }[]>([]);
/**
 * 本次运行是否已经提示过。
 *
 * 掌测舱窗口关闭是「隐藏」语义，渲染进程常驻，所以这个变量等于「这一次启动内」。
 * 用户点了「稍后自己处理」是他的选择，不该被同一个缺口反复打扰；
 * 但下次启动仍会提醒——环境缺件不该被静默忽略。
 */
let envPrompted = false;
const imeInstalling = ref(false);
let tickTimer: ReturnType<typeof setInterval> | null = null;
/** 阶段推送的退订函数（启动模拟器时主进程主动推 booting/bootanim/package/unlock/ui/ready） */
let offStage: (() => void) | null = null;
/** 安装事件推送的退订函数（SDK 安装的下载百分比、逐包进度） */
let offEvent: (() => void) | null = null;

/**
 * SDK 组件安装状态机。
 *
 * 环境面板和首次引导共用这一份：安装是长任务，用户中途切 Tab 或关掉引导层
 * 都不该让进度丢失（掌测舱窗口关闭是「隐藏」语义，渲染进程常驻）。
 */
const installCtl = useInstall(call, {
  onFinish: () => {
    // 装完（或失败）都补一次体检：成功要看新状态，失败要看还缺什么
    void loadDevices();
    void loadEnv().then(() => {
      // 体检完再重算一次计划：有些包（输入法）要等设备在线才装得上，
      // 用户装完组件、起了模拟器之后，计划必须跟着改，否则界面还挂着旧结论
      const report = envData.value as Record<string, unknown> | null;
      void installCtl.prepare(report);
    });
  },
});

const screenImage = computed(() => screenResult.value?.dataUrl ?? null);
const onlineDevices = computed(() => deviceData.value?.devices.filter((d) => d.state === 'device') ?? []);

/**
 * 引导第 5 步的 AVD 列表：设备列表与体检报告两处来源合并。
 * emulator 没装时 `cwz_device_list` 会失败、deviceData 为空，但体检报告里
 * 仍能扫到磁盘上的 AVD —— 只认一处就会出现「明明有实例却要我新建」。
 */
const onboardingAvds = computed(() => {
  const fromDevice = deviceData.value?.avds ?? [];
  const fromEnv = ((envData.value as { avds?: string[] } | null)?.avds) ?? [];
  return [...new Set([...fromDevice, ...fromEnv])];
});

const statusClass = computed(() => {
  if (!runtime.value) return 'idle';
  if (!runtime.value.targetExists) return 'bad';
  if (busyAvd.value) return 'busy';
  return runtime.value.running && runtime.value.initialized ? 'ok' : 'idle';
});
const badgeText = computed(() => {
  if (!runtime.value) return '未检查';
  if (!runtime.value.targetExists) return '目标缺失';
  if (busyAvd.value) return '设备启动中';
  return runtime.value.running && runtime.value.initialized ? '链路就绪' : '待启动';
});
const statusText = computed(() => {
  if (busyAvd.value) return `正在启动 ${busyAvd.value} · ${stage.value || '准备中'}`;
  if (globalError.value) return globalError.value;
  if (!runtime.value) return '就绪 · 等待操作';
  if (!runtime.value.targetExists) return '掌测舱运行时缺失';
  return runtime.value.initialized ? '就绪 · 等待操作' : '链路尚未握手';
});

/** 运行日志：只记录用户主动触发的调用，启动预热/静默刷新不刷屏 */
function appendLog(name: string, reply: CallResult | null) {
  if (!reply) return;
  logs.value.unshift({
    id: ++logSeq,
    at: new Date().toLocaleTimeString('zh-CN', { hour12: false }),
    name,
    ok: reply.ok,
    detail: reply.ok ? '成功' : (reply.error?.message || '失败'),
  });
  if (logs.value.length > 200) logs.value.length = 200;
}

/**
 * 传给 IPC 之前必须摊平成纯数据。
 *
 * `envData` 这类 ref 里的对象在渲染进程被 Vue 包成了 reactive Proxy，
 * 而 contextBridge / ipcRenderer.invoke 走的是结构化克隆 —— Proxy 不是可克隆
 * 对象，直接传会抛「An object could not be cloned」。表现就是安装卡永远停在
 * 「读取安装计划失败 · 0 / 0 项」，因为带 report 参数的那次调用在序列化阶段
 * 就挂了，主进程根本没收到请求。
 */
function toPlainArgs(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object') return {};
  try {
    return JSON.parse(JSON.stringify(value)) as Record<string, unknown>;
  } catch {
    // 循环引用或含函数：宁可空参重跑一次体检，也不要让调用直接失败
    return {};
  }
}

async function call(name: string, args: Record<string, unknown> = {}): Promise<CallResult | null> {
  const client = api();
  if (!client) {
    globalError.value = '当前不是 Electron 环境，无法调用掌测舱 MCP';
    return null;
  }
  try {
    const reply = await client.call(name, toPlainArgs(args));
    appendLog(name, reply);
    return reply;
  } catch (e: any) {
    globalError.value = `调用 ${name} 失败：${e?.message || e}`;
    return null;
  }
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** 静默调用：用于链路预热阶段，不写 globalError（避免冷启动瞬间闪红字） */
async function quietCall(name: string, args: Record<string, unknown> = {}): Promise<CallResult | null> {
  const client = api();
  if (!client) return null;
  try {
    return await client.call(name, toPlainArgs(args));
  } catch {
    return null;
  }
}

/** 带一次重试的调用：应对 MCP 子进程刚拉起时的瞬时失败 */
async function callWithRetry(name: string, args: Record<string, unknown> = {}): Promise<CallResult | null> {
  const first = await quietCall(name, args);
  if (first?.ok) return first;
  // 链路层失败（bridge 未就绪）才重试；业务错误直接返回
  if (first?.error?.code !== 'E_BRIDGE') return first;
  await sleep(600);
  const second = await quietCall(name, args);
  return second ?? first;
}

/**
 * 首屏加载。
 * 掌测舱 MCP 子进程是懒启动的：页面 onMounted 瞬间直接调工具，子进程还在 spawn/初始化，
 * 首次调用必然打空，UI 会停在「未发现 AVD / 链路尚未握手」。这里先反复轻敲 device_list
 * 把链路拉起来（成功即顺带拿到设备列表），再补状态与环境，避免用户以为设备没识别到。
 */
async function bootstrap() {
  deviceLoading.value = true;
  envLoading.value = true;

  let bridgeReady = false;
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    const reply = await quietCall('cwz_device_list');
    if (reply?.ok) {
      deviceData.value = reply.data as DeviceData;
      bridgeReady = true;
      break;
    }
    if (reply && reply.error?.code && reply.error.code !== 'E_BRIDGE') {
      // 链路已通，只是业务报错（如 SDK 缺失），不必继续空转
      globalError.value = reply.error.message || '读取设备列表失败';
      bridgeReady = true;
      break;
    }
    await sleep(600);
  }

  deviceLoading.value = false;
  await loadStatus();

  if (bridgeReady) {
    await loadEnv();
  } else {
    envLoading.value = false;
    envError.value = '掌测舱链路启动失败，点「刷新」重试';
    globalError.value = globalError.value || '掌测舱链路启动失败，点「刷新」重试';
  }
}

/**
 * 体检发现缺必需组件时，先弹一次确认框。
 *
 * 触发条件从「引导还没完成过」改成「当前确实缺必需件」：
 * 环境齐的机器不该每次启动都被拦一遍，缺件的机器则必须被提醒。
 * 一次运行只问一次，用户拒绝后不再重复弹。
 */
function maybePromptEnv() {
  if (envPrompted) return;
  const report = envData.value as { items?: { key: string; label: string; level: string; ok: boolean }[] } | null;
  const missing = (report?.items ?? []).filter((item) => item.level === 'required' && !item.ok);
  if (!missing.length) return;
  envPrompted = true;
  envPromptMissing.value = missing.map((item) => ({ key: item.key, label: item.label }));
  envPromptVisible.value = true;
}

function acceptEnvPrompt() {
  envPromptVisible.value = false;
  openOnboarding();
}

function dismissEnvPrompt() {
  envPromptVisible.value = false;
}

/**
 * 进引导前把上一次失败的安装状态清掉。
 * 安装状态机是全局共享的（关掉引导层也不丢进度），旧错误会一路带到第 3 步，
 * 用户看到的就是「重开还是失败」。
 */
function primeInstallForOnboarding() {
  const phase = installCtl.phase.value;
  if (phase === 'failed' || phase === 'blocked') installCtl.reset();
}

/** 环境面板的「引导」按钮：手动重走一遍 */
function openOnboarding() {
  primeInstallForOnboarding();
  onboardingVisible.value = true;
}

async function loadStatus() {
  try {
    runtime.value = (await api()?.status()) ?? null;
  } catch (e: any) {
    globalError.value = `读取状态失败：${e?.message || e}`;
  }
}

async function loadEnv() {
  envLoading.value = true;
  envError.value = '';
  const reply = await callWithRetry('cwz_env_check');
  if (reply?.ok) {
    envData.value = reply.data;
    // 「装不了、需要你在系统里处理」那份清单是按上次体检算的。模拟器起来、
    // 系统里开了硬件加速之后它会过时，复检时就跟着新报告重算，别一直挂着旧指引
    void installCtl.refreshManual(reply.data as Record<string, unknown>);
  } else if (reply) envError.value = reply.error?.message || '环境检查失败';
  envLoading.value = false;
  await loadStatus();
  maybePromptEnv();
}

/** 更换 Android SDK 目录：主进程选目录 → MCP 持久化 → 重跑环境体检 */
async function changeSdkDir() {
  const picker = (window as any).electronAPI?.testbay?.pickFile;
  if (typeof picker !== 'function') {
    envError.value = '当前不是 Electron 环境，无法选择目录';
    return;
  }
  const picked = await picker({ mode: 'directory', title: '选择 Android SDK 目录' });
  if (picked?.canceled || !picked?.filePath) return;
  sdkSaving.value = true;
  envError.value = '';
  try {
    const reply = await call('cwz_sdk_dir', { path: picked.filePath });
    if (reply?.ok) await Promise.all([loadEnv(), loadDevices()]);
    else if (reply) envError.value = reply.error?.message || '设置 SDK 目录失败';
  } finally {
    sdkSaving.value = false;
  }
}

async function loadDevices() {
  deviceLoading.value = true;
  const reply = await callWithRetry('cwz_device_list');
  if (reply?.ok) {
    deviceData.value = reply.data as DeviceData;
    // 刷新成功就把上一次的设备类报错清掉：安装过程中 emulator 还没落地时
    // 请求过一次，红框会一直挂着，即便后来装好了看起来仍像故障
    globalError.value = '';
  } else if (reply) globalError.value = reply.error?.message || '读取设备列表失败';
  deviceLoading.value = false;
}

async function startDevice(avd: string | null) {
  if (!avd || busyAvd.value) return;
  busyAvd.value = avd;
  stage.value = 'launching';
  elapsed.value = 0;
  globalError.value = '';
  tickTimer = setInterval(() => { elapsed.value += 1; }, 1000);
  const reply = await call('cwz_device_start', { avd, timeout: 180 });
  if (tickTimer) { clearInterval(tickTimer); tickTimer = null; }
  busyAvd.value = null;
  stage.value = '';
  if (reply?.ok) {
    await loadDevices();
  } else if (reply) globalError.value = reply.error?.message || '启动设备失败';
}

async function stopDevice(serial: string | null) {  if (stopping.value) return;
  stopping.value = true;
  globalError.value = '';
  try {
    const reply = await call('cwz_device_stop', serial ? { serial } : {});
    if (reply?.ok) await loadDevices();
    else if (reply) globalError.value = reply.error?.message || '停止设备失败';
  } finally {
    stopping.value = false;
  }
}

async function captureScreen(args: { serial?: string; compare?: string }) {
  const client = api();
  if (!client) { globalError.value = '当前不是 Electron 环境，无法截图'; return; }
  screenLoading.value = true;
  screenError.value = '';
  try {
    const reply = await client.screen(toPlainArgs(args));
    appendLog('cwz_screen', reply);
    if (reply.ok) screenResult.value = reply.data as ScreenResult;
    else screenError.value = reply.error?.message || '截图失败';
  } catch (e: any) {
    screenError.value = `截图失败：${e?.message || e}`;
  } finally {
    screenLoading.value = false;
  }
}

function onCreateAvd() {
  // 设备面板的「创建模拟器」：走引导第 5 步那套（同样的后端能力）
  onboardingVisible.value = true;
}

// ===== 引导层回调 =====

/** 引导第 4 步：真正开始安装（许可已在第 3 步勾选） */
async function onOnboardingInstall() {
  await installCtl.start(envData.value as Record<string, unknown> | null, true);
}

/** 引导第 5 步：先建 AVD 再启动；已存在则复用（replace: true） */
async function onOnboardingCreateAvd(name: string) {
  const avd = String(name || '').trim();
  if (!avd) {
    globalError.value = '请先给模拟器起个名字';
    return;
  }
  globalError.value = '';
  const reply = await call('cwz_avd_create', { name: avd, replace: true });
  if (!reply?.ok) {
    globalError.value = reply?.error?.message || '创建模拟器失败';
    return;
  }
  await loadDevices();
  await startDevice(avd);
}

/** 引导第 6 步：补装中文输入法（要先有在线设备） */
async function onOnboardingInstallIme() {
  if (imeInstalling.value) return;
  imeInstalling.value = true;
  globalError.value = '';
  try {
    const reply = await call('cwz_ime_install', {});
    if (reply && !reply.ok) globalError.value = reply.error?.message || '安装中文输入法失败';
    await loadEnv();
  } finally {
    imeInstalling.value = false;
  }
}

/** 引导完成：落盘标记，之后不再自动弹 */
async function onOnboardingFinish() {
  onboardingVisible.value = false;
  await quietCall('cwz_onboarding_mark');
}

function selectTab(tab: TabDef) {
  if (!tab.disabled) activeTab.value = tab.key;
}

/**
 * 窗口从隐藏/最小化恢复时补一次轻量刷新。
 * 关闭按钮是「隐藏」语义（不销毁窗口），页面不会重新挂载，
 * 不补刷会看到过期状态（例如模拟器已在外部关掉，UI 仍显示运行中）。
 */
async function refreshQuietly() {
  try {
    const status = await api()?.status();
    if (status) runtime.value = status;
  } catch {
    /* 静默：切回窗口不该弹错误 */
  }
  const reply = await quietCall('cwz_device_list');
  if (reply?.ok) deviceData.value = reply.data as DeviceData;
}

function onVisibilityChange() {
  if (document.visibilityState === 'visible') void refreshQuietly();
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'F5') { event.preventDefault(); void Promise.all([loadEnv(), loadDevices()]); }
  if (event.ctrlKey && /^[1-6]$/.test(event.key)) {
    event.preventDefault();
    activeTab.value = tabKeys[Number(event.key) - 1];
  }
  if (event.ctrlKey && event.key.toLowerCase() === 's') {
    event.preventDefault();
    activeTab.value = 'file';
    void captureScreen({});
  }
}

onMounted(() => {
  window.addEventListener('keydown', onKeydown);
  document.addEventListener('visibilitychange', onVisibilityChange);
  const client = api();
  if (typeof client?.onStage === 'function') {
    offStage = client.onStage((payload) => {
      if (!payload?.stage) return;
      // 只有启动类长任务更新阶段；其它工具没有阶段语义
      if (payload.name === 'cwz_device_start' || payload.name === 'cwz_show_emulator') {
        stage.value = payload.stage;
      }
    });
  }
  if (typeof client?.onEvent === 'function') {
    offEvent = client.onEvent((payload) => {
      // SDK 安装的细粒度事件：下载百分比、逐包开始/完成/失败
      if (payload?.name === 'cwz_sdk_install' || payload?.name === 'cwz_ime_install') {
        installCtl.applyEvent(payload.event);
      }
    });
  }
  void bootstrap();
});
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown);
  document.removeEventListener('visibilitychange', onVisibilityChange);
  if (tickTimer) clearInterval(tickTimer);
  if (toastTimer) { clearTimeout(toastTimer); toastTimer = null; }
  if (offStage) { offStage(); offStage = null; }
  if (offEvent) { offEvent(); offEvent = null; }
});
</script>

<style scoped>
.tb-shell { height: 100vh; display: flex; flex-direction: column; overflow: hidden; background: linear-gradient(135deg, #f8fafc 0%, #f1f5f9 100%); font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'Microsoft YaHei', sans-serif; color: #1f2937; }
.tb-titlebar { height: 44px; flex: 0 0 44px; display: flex; align-items: center; justify-content: space-between; padding: 0; background: #fff; border-bottom: 1px solid #e5e7eb; -webkit-app-region: drag; user-select: none; }
.tb-titlebar.is-mac { padding-left: 92px; padding-right: 16px; }
.tb-brand { display: flex; align-items: center; gap: 10px; padding-left: 16px; }
.tb-titlebar-right { display: flex; align-items: center; gap: 12px; height: 100%; }
.tb-wincontrols { display: flex; align-items: center; height: 100%; -webkit-app-region: no-drag; }
/* 复用通用窗口控件，改成满高贴边的原生观感（原组件是 23px 绝对定位的小按钮） */
.tb-wincontrols :deep(.win-controls) { position: static; height: 100%; padding-left: 0; }
.tb-wincontrols :deep(.btn) { width: 46px; height: 100%; border-radius: 0; }
.tb-wincontrols :deep(.btn.minimize .icon) { transform: none; }
.tb-mark { display: block; width: 22px; height: 22px; object-fit: contain; }
.tb-brand-text { display: flex; align-items: baseline; gap: 8px; }
.tb-brand-text strong { font-size: 13px; font-weight: 600; }
.tb-brand-text small { font-size: 10px; color: #6b7280; }
.tb-badge { padding: 2px 8px; border-radius: 8px; font-size: 10px; background: #f3f4f6; color: #6b7280; }
.tb-badge.ok { background: #d1fae5; color: #065f46; }
.tb-badge.busy { background: #dbeafe; color: #1d4ed8; }
.tb-badge.bad { background: #fee2e2; color: #b91c1c; }
.tb-main { flex: 1; display: flex; min-height: 0; }
.tb-right { flex: 1; min-width: 0; display: flex; flex-direction: column; background: #fff; }
.tb-tabs { flex: none; display: flex; align-items: center; gap: 4px; padding: 0 16px; border-bottom: 1px solid #e5e7eb; background: #fff; overflow-x: auto; }
.tb-tab { position: relative; border: 0; background: transparent; padding: 10px 12px; font-size: 12px; color: #6b7280; cursor: pointer; white-space: nowrap; font-family: inherit; }
.tb-tab.is-active { color: #059669; font-weight: 700; }
.tb-tab.is-active::after { content: ''; position: absolute; left: 10px; right: 10px; bottom: 0; height: 2px; background: #10b981; border-radius: 2px 2px 0 0; }
.tb-tab.is-disabled { color: #c4c8ce; cursor: not-allowed; }
.tb-tab-panel { flex: 1; min-height: 0; overflow: auto; padding: 16px; display: flex; flex-direction: column; gap: 14px; }
.tb-statusbar { flex: 0 0 40px; display: flex; align-items: center; gap: 8px; padding: 0 16px; border-top: 1px solid #e5e7eb; background: #fff; font-size: 12px; color: #6b7280; }
.tb-status-right { margin-left: auto; font-size: 10px; color: #9ca3af; }
.tb-dot { width: 8px; height: 8px; border-radius: 50%; background: #9ca3af; flex: none; }
.tb-dot.ok { background: #10b981; }
.tb-dot.busy { background: #3b82f6; animation: tb-pulse 1.2s ease-in-out infinite; }
.tb-dot.bad { background: #dc2626; }
/* 引导层 z-index 是 60，提示条要压在它上面，否则引导里出错用户看不到原因 */
.tb-toast { position: fixed; z-index: 80; right: 20px; bottom: 54px; max-width: 360px; padding: 10px 14px; border-radius: 8px; background: #fef2f2; border: 1px solid #fecaca; color: #b91c1c; font-size: 12px; box-shadow: 0 8px 20px rgba(15,23,42,.1); cursor: pointer; }
.tb-toast-enter-active, .tb-toast-leave-active { transition: opacity .22s ease, transform .22s ease; }
.tb-toast-enter-from, .tb-toast-leave-to { opacity: 0; transform: translateY(6px); }
@keyframes tb-pulse { 50% { opacity: .35; } }
@media (prefers-reduced-motion: reduce) { .tb-dot.busy { animation: none; } }
</style>
