<template>
  <div class="tb-shell">
    <header class="tb-titlebar">
      <div class="tb-brand">
        <img class="tb-mark" src="/logo/testbay_full.png" alt="" aria-hidden="true" />
        <div class="tb-brand-text">
          <strong>掌测舱</strong>
          <small>移动端模拟工具</small>
        </div>
      </div>
      <span class="tb-badge" :class="statusClass">{{ badgeText }}</span>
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
        @refresh="loadDevices"
        @start="startDevice"
        @stop="stopDevice"
        @create="onCreateAvd"
      />

      <section class="tb-right">
        <div class="tb-toolbar">
          <button class="tb-btn tb-btn-primary" type="button" disabled title="批 3 启用">
            <Plus :size="14" /> 装 APK
          </button>
          <span class="tb-toolbar-tip">环境检测 · 设备调试</span>
        </div>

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
          <EnvPanel v-show="activeTab === 'env'" :data="envData" :loading="envLoading" :error="envError" @refresh="loadEnv" />
          <ScreenPreview
            v-show="activeTab === 'file'"
            :devices="onlineDevices"
            :image="screenImage"
            :result="screenResult"
            :loading="screenLoading"
            :error="screenError"
            @capture="captureScreen"
          />
        </div>
      </section>
    </div>

    <footer class="tb-statusbar">
      <span class="tb-dot" :class="statusClass" />
      <span>{{ statusText }}</span>
      <span class="tb-status-right">F5 刷新 · Ctrl+S 截图 · Ctrl+1 环境检测 · Ctrl+2 文件</span>
    </footer>

    <div v-if="globalError" class="tb-toast" role="alert">{{ globalError }}</div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { Plus } from '@/components/icons/lucide';
import DevicePanel from './components/DevicePanel.vue';
import EnvPanel from './components/EnvPanel.vue';
import ScreenPreview from './components/ScreenPreview.vue';

type Status = {
  running: boolean;
  pid: number | null;
  initialized: boolean;
  mode: string;
  targetExists: boolean;
  lastError: string | null;
  [key: string]: unknown;
};
type CallResult = { ok: boolean; data: any; error: { code: string; message: string } | null };
type DeviceItem = { serial: string; state: string; avd?: string | null; [key: string]: unknown };
type DeviceData = { avds: string[]; devices: DeviceItem[]; locks: Record<string, unknown>[] };
type ScreenResult = {
  serial: string; path: string; width: number; height: number; bytes: number; dataUrl?: string;
  compare?: { changed_pixels: number; total_pixels: number; changed_ratio: number; diff_path: string };
};
type TestbayApi = {
  call: (name: string, args?: Record<string, unknown>) => Promise<CallResult>;
  status: () => Promise<Status>;
  stop: () => Promise<{ stopped: boolean }>;
  screen: (args?: { serial?: string; compare?: string }) => Promise<CallResult>;
};

type TabKey = 'env' | 'app' | 'file' | 'tool' | 'mcp' | 'log';
type TabDef = { key: TabKey; label: string; disabled: boolean };

// 顺序与设计文档一致；当前仅「环境检测」与「文件」可用，其余为占位
const tabs: TabDef[] = [
  { key: 'env', label: '环境检测', disabled: false },
  { key: 'app', label: '应用', disabled: true },
  { key: 'file', label: '文件', disabled: false },
  { key: 'tool', label: '工具', disabled: true },
  { key: 'mcp', label: 'MCP', disabled: true },
  { key: 'log', label: '日志', disabled: true },
];
const activeTab = ref<TabKey>('env');
const api = () => (window as any).electronAPI?.testbay as TestbayApi | undefined;

const runtime = ref<Status | null>(null);
const envData = ref<CallResult['data'] | null>(null);
const deviceData = ref<DeviceData | null>(null);
const screenResult = ref<ScreenResult | null>(null);
const envLoading = ref(false);
const deviceLoading = ref(false);
const screenLoading = ref(false);
const envError = ref('');
const screenError = ref('');
const globalError = ref('');
const busyAvd = ref<string | null>(null);
const stage = ref('');
const elapsed = ref(0);
let tickTimer: ReturnType<typeof setInterval> | null = null;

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

async function call(name: string, args: Record<string, unknown> = {}): Promise<CallResult | null> {
  const client = api();
  if (!client) {
    globalError.value = '当前不是 Electron 环境，无法调用掌测舱 MCP';
    return null;
  }
  try {
    return await client.call(name, args);
  } catch (e: any) {
    globalError.value = `调用 ${name} 失败：${e?.message || e}`;
    return null;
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
  const reply = await call('cwz_env_check');
  if (reply?.ok) envData.value = reply.data;
  else if (reply) envError.value = reply.error?.message || '环境检查失败';
  envLoading.value = false;
  await loadStatus();
}

async function loadDevices() {
  deviceLoading.value = true;
  const reply = await call('cwz_device_list');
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
  if (reply?.ok) await loadDevices();
  else if (reply) globalError.value = reply.error?.message || '启动设备失败';
}

async function stopDevice(serial: string | null) {
  const reply = await call('cwz_device_stop', serial ? { serial } : {});
  if (reply?.ok) await loadDevices();
  else if (reply) globalError.value = reply.error?.message || '停止设备失败';
}

async function captureScreen(args: { serial?: string; compare?: string }) {
  const client = api();
  if (!client) { globalError.value = '当前不是 Electron 环境，无法截图'; return; }
  screenLoading.value = true;
  screenError.value = '';
  try {
    const reply = await client.screen(args);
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

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'F5') { event.preventDefault(); void Promise.all([loadEnv(), loadDevices()]); }
  if (event.ctrlKey && event.key === '1') { event.preventDefault(); activeTab.value = 'env'; }
  if (event.ctrlKey && event.key === '2') { event.preventDefault(); activeTab.value = 'file'; }
  if (event.ctrlKey && event.key.toLowerCase() === 's') {
    event.preventDefault();
    activeTab.value = 'file';
    void captureScreen({});
  }
}

onMounted(() => {
  window.addEventListener('keydown', onKeydown);
  void Promise.all([loadStatus(), loadEnv(), loadDevices()]);
});
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown);
  if (tickTimer) clearInterval(tickTimer);
});
</script>

<style scoped>
.tb-shell { height: 100vh; display: flex; flex-direction: column; overflow: hidden; background: linear-gradient(135deg, #f8fafc 0%, #f1f5f9 100%); font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'Microsoft YaHei', sans-serif; color: #1f2937; }
.tb-titlebar { height: 44px; flex: 0 0 44px; display: flex; align-items: center; justify-content: space-between; padding: 0 16px; background: #fff; border-bottom: 1px solid #e5e7eb; }
.tb-brand { display: flex; align-items: center; gap: 10px; }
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
.tb-toolbar { flex: none; display: flex; align-items: center; gap: 12px; padding: 10px 16px; border-bottom: 1px solid #e5e7eb; }
.tb-toolbar-tip { font-size: 11px; color: #9ca3af; }
.tb-btn { height: 32px; display: inline-flex; align-items: center; gap: 6px; padding: 0 12px; border-radius: 10px; font-size: 12px; font-weight: 600; cursor: pointer; }
.tb-btn-primary { border: 1px solid #10b981; background: #10b981; color: #fff; }
.tb-btn:disabled { opacity: .5; cursor: not-allowed; }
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
