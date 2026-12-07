<template>
  <section class="ap-root">
    <div class="ap-head">
      <h3>应用管理</h3>
      <span class="ap-hint">APK 预检 / 安装 / 启动</span>
    </div>

    <div class="ap-grid">
      <div class="ap-card">
        <h4>APK 安装</h4>
        <label class="ap-field">
          <span>APK 路径</span>
          <span class="ap-inline">
            <input v-model="apk" type="text" placeholder="选择或粘贴 APK 绝对路径" />
            <button class="ap-btn ap-btn-ghost" type="button" :disabled="busy" @click="pickApk">浏览</button>
          </span>
        </label>
        <div class="ap-actions">
          <button class="ap-btn ap-btn-ghost" type="button" :disabled="busy || !apk" @click="inspect">解析 APK</button>
          <label class="ap-check"><input v-model="replace" type="checkbox" /> 覆盖安装</label>
          <button class="ap-btn ap-btn-primary" type="button" :disabled="busy || !apk || !hasDevice" @click="install">
            {{ busy ? '处理中…' : '安装' }}
          </button>
        </div>

        <div v-if="info" class="ap-info">
          <div><span>包名</span><code>{{ info.package || '—' }}</code></div>
          <div><span>版本</span><code>{{ info.version_name || '—' }}</code></div>
          <div><span>minSdk</span><code>{{ info.min_sdk ?? '—' }}</code></div>
          <div><span>ABI</span><code>{{ abiText }}</code></div>
          <div><span>启动 Activity</span><code>{{ info.launchable_activity || '—' }}</code></div>
        </div>
        <p v-if="warning" class="ap-warning" role="alert">{{ warning }}</p>
        <p v-if="result" class="ap-result" role="status">{{ result }}</p>
      </div>

      <div class="ap-card">
        <h4>启动应用</h4>
        <label class="ap-field">
          <span>包名</span>
          <input v-model="packageName" type="text" placeholder="com.example.app" />
        </label>
        <label class="ap-field">
          <span>Activity（可选）</span>
          <input v-model="activity" type="text" placeholder=".MainActivity" />
        </label>
        <label class="ap-field">
          <span>设备</span>
          <select v-model="serial">
            <option value="">自动选择</option>
            <option v-for="item in devices" :key="item.serial" :value="item.serial">{{ item.serial }}</option>
          </select>
        </label>
        <div class="ap-actions">
          <button class="ap-btn ap-btn-primary" type="button" :disabled="busy || !packageName || !hasDevice" @click="launch">启动</button>
        </div>
        <p v-if="launchResult" class="ap-result" role="status">{{ launchResult }}</p>
        <p class="ap-tip">未填 Activity 时使用 APK 的启动 Activity 或直接拉起包。</p>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';

type DeviceItem = { serial: string; state: string; [key: string]: unknown };
type CallResult = { ok: boolean; data: any; error: { code: string; message: string } | null };
type CallFn = (name: string, args?: Record<string, unknown>) => Promise<CallResult | null>;
type ApkInfo = {
  package?: string; version_name?: string; min_sdk?: number | null;
  abis?: string[]; launchable_activity?: string | null;
};

const props = defineProps<{ devices: DeviceItem[]; call: CallFn }>();

const apk = ref('');
const packageName = ref('');
const activity = ref('');
const serial = ref('');
const replace = ref(true);
const busy = ref(false);
const info = ref<ApkInfo | null>(null);
const warning = ref('');
const result = ref('');
const launchResult = ref('');

const hasDevice = computed(() => props.devices.length > 0);
const abiText = computed(() => info.value?.abis?.join(', ') || '—');

watch(() => props.devices, (list) => {
  if (!list.some((d) => d.serial === serial.value)) serial.value = list[0]?.serial ?? '';
}, { immediate: true });

function argsWithSerial(extra: Record<string, unknown> = {}): Record<string, unknown> {
  return serial.value ? { ...extra, serial: serial.value } : extra;
}

function message(reply: CallResult | null, fallback: string): string {
  if (!reply) return fallback;
  return reply.ok ? '' : (reply.error?.message || fallback);
}

async function pickApk() {
  const picker = (window as any).electronAPI?.testbay?.pickFile;
  if (typeof picker !== 'function') { result.value = '当前环境不支持文件选择，请手动粘贴路径'; return; }
  const picked = await picker({ mode: 'apk', title: '选择 APK' });
  if (!picked?.canceled && picked?.filePath) {
    apk.value = picked.filePath;
    info.value = null;
    warning.value = '';
    result.value = '';
  }
}

async function inspect() {
  if (!apk.value.trim()) return;
  busy.value = true;
  result.value = '';
  warning.value = '';
  try {
    const reply = await props.call('cwz_apk_inspect', { apk: apk.value.trim() });
    if (reply?.ok) {
      info.value = reply.data as ApkInfo;
      if (info.value?.package) packageName.value = info.value.package;
    } else {
      info.value = null;
      result.value = message(reply, 'APK 解析失败');
    }
  } finally {
    busy.value = false;
  }
}

async function install() {
  if (!apk.value.trim() || !hasDevice.value) return;
  busy.value = true;
  result.value = '';
  warning.value = '';
  try {
    const reply = await props.call('cwz_apk_install', argsWithSerial({ apk: apk.value.trim(), replace: replace.value }));
    if (reply?.ok) {
      result.value = `安装成功：${reply.data?.package || apk.value.trim()}`;
      warning.value = reply.data?.warning || '';
      if (reply.data?.package) packageName.value = reply.data.package;
    } else {
      result.value = message(reply, '安装失败');
    }
  } finally {
    busy.value = false;
  }
}

async function launch() {
  if (!packageName.value.trim() || !hasDevice.value) return;
  busy.value = true;
  launchResult.value = '';
  try {
    const args: Record<string, unknown> = { package: packageName.value.trim() };
    if (activity.value.trim()) args.activity = activity.value.trim();
    const reply = await props.call('cwz_app_launch', argsWithSerial(args));
    if (reply?.ok) launchResult.value = `已启动：${reply.data?.component || packageName.value.trim()}`;
    else launchResult.value = message(reply, '启动失败');
  } finally {
    busy.value = false;
  }
}
</script>

<style scoped>
.ap-root { display: flex; flex-direction: column; gap: 12px; }
.ap-head { display: flex; align-items: baseline; gap: 10px; }
.ap-head h3 { margin: 0; font-size: 13px; font-weight: 600; color: #111827; }
.ap-hint, .ap-tip { font-size: 11px; color: #9ca3af; }
.ap-tip { margin: 0; }
.ap-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
.ap-card { display: flex; flex-direction: column; gap: 10px; padding: 14px; background: #fff; border: 1px solid #e5e7eb; border-radius: 12px; min-width: 0; }
.ap-card h4 { margin: 0; font-size: 12px; font-weight: 600; color: #374151; }
.ap-field { display: flex; flex-direction: column; gap: 5px; }
.ap-field > span:first-child { font-size: 11px; color: #6b7280; }
.ap-field input, .ap-field select { height: 30px; padding: 0 9px; border: 1px solid #d1d5db; border-radius: 8px; font-size: 11px; font-family: inherit; color: #1f2937; background: #fff; min-width: 0; }
.ap-field input:focus, .ap-field select:focus { outline: 2px solid rgba(16,185,129,.35); outline-offset: 1px; border-color: #10b981; }
.ap-inline { display: flex; gap: 6px; }
.ap-inline input { flex: 1; }
.ap-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.ap-check { display: inline-flex; align-items: center; gap: 4px; font-size: 11px; color: #6b7280; }
.ap-btn { height: 30px; padding: 0 10px; border-radius: 8px; font-size: 11px; font-weight: 600; cursor: pointer; white-space: nowrap; }
.ap-btn:disabled { opacity: .5; cursor: not-allowed; }
.ap-btn-primary { border: 1px solid #10b981; background: #10b981; color: #fff; }
.ap-btn-ghost { border: 1px solid #d1d5db; background: #fff; color: #1f2937; }
.ap-info { display: flex; flex-direction: column; gap: 4px; padding: 9px 10px; background: #f9fafb; border-radius: 8px; }
.ap-info > div { display: flex; justify-content: space-between; gap: 10px; font-size: 11px; color: #6b7280; }
.ap-info code { font-family: Consolas, monospace; color: #374151; word-break: break-all; text-align: right; }
.ap-result { margin: 0; font-size: 11px; color: #065f46; }
.ap-warning { margin: 0; font-size: 11px; color: #b45309; }
@media (max-width: 760px) { .ap-grid { grid-template-columns: 1fr; } }
</style>
