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
            @refresh="loadEnv"
            @change-sdk="changeSdkDir"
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

    <div v-if="globalError" class="tb-toast" role="alert">{{ globalError }}</div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import WinWindowControls from '@/components/layout/headers/WinWindowControls.vue';
import type { CallResult, ScreenResult, TestbayApi, TestbayStatus } from './types';
import testbayMark from './assets/testbay_full.png';
import DevicePanel from './components/DevicePanel.vue';
import EnvPanel from './components/EnvPanel.vue';
import AppPanel from './components/AppPanel.vue';
import FilePanel from './components/FilePanel.vue';
import ToolPanel from './components/ToolPanel.vue';
import McpPanel from './components/McpPanel.vue';
import LogPanel from './components/LogPanel.vue';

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
const logs = ref<LogEntry[]>([]);
let logSeq = 0;
const busyAvd = ref<string | null>(null);
const stopping = ref(false);
const stage = ref('');
const elapsed = ref(0);
let tickTimer: ReturnType<typeof setInterval> | null = null;
/** 阶段推送的退订函数（启动模拟器时主进程主动推 booting/bootanim/package/unlock/ui/ready） */
let offStage: (() => void) | null = null;

const screenImage = computed(() => screenResult.value?.dataUrl ?? null);
const onlineDevices = computed(() => deviceData.value?.devices.filter((d) => d.state === 'device') ?? []);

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

async function call(name: string, args: Record<string, unknown> = {}): Promise<CallResult | null> {
  const client = api();
  if (!client) {
    globalError.value = '当前不是 Electron 环境，无法调用掌测舱 MCP';
    return null;
  }
  try {
    const reply = await client.call(name, args);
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
    return await client.call(name, args);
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
  if (reply?.ok) envData.value = reply.data;
  else if (reply) envError.value = reply.error?.message || '环境检查失败';
  envLoading.value = false;
  await loadStatus();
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
  if (reply?.ok) deviceData.value = reply.data as DeviceData;
  else if (reply) globalError.value = reply.error?.message || '读取设备列表失败';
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
    const reply = await client.screen(args);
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
  globalError.value = '创建模拟器将在设置批次开放（需 SDK 组件安装能力）';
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
  void bootstrap();
});
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown);
  document.removeEventListener('visibilitychange', onVisibilityChange);
  if (tickTimer) clearInterval(tickTimer);
  if (offStage) { offStage(); offStage = null; }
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
.tb-toast { position: fixed; right: 20px; bottom: 54px; max-width: 360px; padding: 10px 14px; border-radius: 8px; background: #fef2f2; border: 1px solid #fecaca; color: #b91c1c; font-size: 12px; box-shadow: 0 8px 20px rgba(15,23,42,.1); }
@keyframes tb-pulse { 50% { opacity: .35; } }
@media (prefers-reduced-motion: reduce) { .tb-dot.busy { animation: none; } }
</style>
