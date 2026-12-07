<template>
  <section class="fp-root">
    <ScreenPreview
      :devices="devices"
      :image="image"
      :result="screenResult"
      :loading="screenLoading"
      :error="screenError"
      :call="call"
      @capture="(args) => emit('capture', args)"
      @log="(name, reply) => emit('log', name, reply)"
    />

    <div class="fp-grid">
      <div class="fp-card">
        <h4>上传到设备</h4>
        <label class="fp-field">
          <span>本地文件</span>
          <span class="fp-inline">
            <input v-model="localPush" type="text" placeholder="选择或粘贴本地文件绝对路径" />
            <button class="fp-btn fp-btn-ghost" type="button" :disabled="busy" @click="pick('open', 'push')">浏览</button>
          </span>
        </label>
        <label class="fp-field">
          <span>设备路径</span>
          <input v-model="remotePush" type="text" placeholder="/sdcard/Download/file.txt" />
        </label>
        <label class="fp-field">
          <span>设备</span>
          <select v-model="pushSerial">
            <option value="">自动选择</option>
            <option v-for="item in devices" :key="item.serial" :value="item.serial">{{ item.serial }}</option>
          </select>
        </label>
        <div class="fp-actions">
          <button class="fp-btn fp-btn-primary" type="button" :disabled="busy || !localPush || !remotePush" @click="push">上传</button>
        </div>
        <p v-if="pushResult" class="fp-result" role="status">{{ pushResult }}</p>
      </div>

      <div class="fp-card">
        <h4>下载到本地</h4>
        <label class="fp-field">
          <span>设备路径</span>
          <input v-model="remotePull" type="text" placeholder="/sdcard/Download/file.txt" />
        </label>
        <label class="fp-field">
          <span>保存为</span>
          <span class="fp-inline">
            <input v-model="localPull" type="text" placeholder="选择本地保存路径" />
            <button class="fp-btn fp-btn-ghost" type="button" :disabled="busy" @click="pick('save', 'pull')">浏览</button>
          </span>
        </label>
        <label class="fp-field">
          <span>设备</span>
          <select v-model="pullSerial">
            <option value="">自动选择</option>
            <option v-for="item in devices" :key="item.serial" :value="item.serial">{{ item.serial }}</option>
          </select>
        </label>
        <div class="fp-actions">
          <button class="fp-btn fp-btn-primary" type="button" :disabled="busy || !remotePull || !localPull" @click="pull">下载</button>
        </div>
        <p v-if="pullResult" class="fp-result" role="status">{{ pullResult }}</p>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue';
import ScreenPreview from './ScreenPreview.vue';

type DeviceItem = { serial: string; state: string; [key: string]: unknown };
type ScreenResult = {
  serial: string; path: string; width: number; height: number; bytes: number; dataUrl?: string;
  compare?: { changed_pixels: number; total_pixels: number; changed_ratio: number; diff_path: string };
};
type CallResult = { ok: boolean; data: any; error: { code: string; message: string } | null };
type CallFn = (name: string, args?: Record<string, unknown>) => Promise<CallResult | null>;

const props = defineProps<{
  devices: DeviceItem[];
  image: string | null;
  screenResult: ScreenResult | null;
  screenLoading: boolean;
  screenError: string;
  call: CallFn;
}>();
const emit = defineEmits<{
  capture: [args: { serial?: string; compare?: string }];
  log: [name: string, reply: CallResult];
}>();

const localPush = ref('');
const remotePush = ref('');
const localPull = ref('');
const remotePull = ref('');
const pushSerial = ref('');
const pullSerial = ref('');
const busy = ref(false);
const pushResult = ref('');
const pullResult = ref('');

watch(() => props.devices, (list) => {
  const first = list[0]?.serial ?? '';
  if (!list.some((d) => d.serial === pushSerial.value)) pushSerial.value = first;
  if (!list.some((d) => d.serial === pullSerial.value)) pullSerial.value = first;
}, { immediate: true });

function withSerial(serial: string, extra: Record<string, unknown>): Record<string, unknown> {
  return serial ? { ...extra, serial } : extra;
}

function failText(reply: CallResult | null, fallback: string): string {
  return reply ? (reply.error?.message || fallback) : fallback;
}

async function pick(mode: 'open' | 'save', target: 'push' | 'pull') {
  const picker = (window as any).electronAPI?.testbay?.pickFile;
  if (typeof picker !== 'function') { pushResult.value = '当前环境不支持文件选择，请手动粘贴路径'; return; }
  const picked = await picker({ mode, title: mode === 'save' ? '选择保存位置' : '选择文件' });
  if (picked?.canceled || !picked?.filePath) return;
  if (target === 'push') { localPush.value = picked.filePath; pushResult.value = ''; }
  else { localPull.value = picked.filePath; pullResult.value = ''; }
}

async function push() {
  if (!localPush.value || !remotePush.value) return;
  busy.value = true;
  pushResult.value = '';
  try {
    const reply = await props.call('cwz_file_push', withSerial(pushSerial.value, {
      local: localPush.value, remote: remotePush.value,
    }));
    pushResult.value = reply?.ok
      ? `已上传 ${reply.data?.bytes ?? '?'} 字节 → ${reply.data?.remote || remotePush.value}`
      : failText(reply, '上传失败');
  } finally {
    busy.value = false;
  }
}

async function pull() {
  if (!remotePull.value || !localPull.value) return;
  busy.value = true;
  pullResult.value = '';
  try {
    const reply = await props.call('cwz_file_pull', withSerial(pullSerial.value, {
      remote: remotePull.value, local: localPull.value,
    }));
    pullResult.value = reply?.ok
      ? `已下载 ${reply.data?.bytes ?? '?'} 字节 → ${reply.data?.local || localPull.value}`
      : failText(reply, '下载失败');
  } finally {
    busy.value = false;
  }
}
</script>

<style scoped>
.fp-root { display: flex; flex-direction: column; gap: 14px; }
.fp-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
.fp-card { display: flex; flex-direction: column; gap: 10px; padding: 14px 16px; background: #fff; border: 1px solid #e5e7eb; border-radius: 12px; min-width: 0; }
.fp-card h4 { margin: 0; font-size: 12px; font-weight: 600; color: #374151; }
.fp-field { display: flex; flex-direction: column; gap: 5px; }
.fp-field > span:first-child { font-size: 11px; color: #6b7280; }
.fp-field input, .fp-field select { height: 30px; padding: 0 9px; border: 1px solid #d1d5db; border-radius: 8px; font-size: 11px; font-family: inherit; color: #1f2937; background: #fff; min-width: 0; }
.fp-field input:focus, .fp-field select:focus { outline: 2px solid rgba(16,185,129,.35); outline-offset: 1px; border-color: #10b981; }
.fp-inline { display: flex; gap: 6px; }
.fp-inline input { flex: 1; }
.fp-actions { display: flex; gap: 8px; }
.fp-btn { height: 30px; padding: 0 10px; border-radius: 8px; font-size: 11px; font-weight: 600; cursor: pointer; white-space: nowrap; }
.fp-btn:disabled { opacity: .5; cursor: not-allowed; }
.fp-btn-primary { border: 1px solid #10b981; background: #10b981; color: #fff; }
.fp-btn-ghost { border: 1px solid #d1d5db; background: #fff; color: #1f2937; }
.fp-result { margin: 0; font-size: 11px; color: #065f46; word-break: break-all; }
@media (max-width: 760px) { .fp-grid { grid-template-columns: 1fr; } }
</style>
