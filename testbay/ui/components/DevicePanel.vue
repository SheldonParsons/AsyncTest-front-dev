<template>
  <aside class="dp-root">
    <div class="dp-head">
      <h2>设备</h2>
      <button class="dp-refresh" type="button" :disabled="loading" aria-label="刷新设备列表" @click="emit('refresh')">
        <RefreshCw :size="16" :class="{ 'is-spinning': loading }" />
        <span>刷新</span>
      </button>
    </div>

    <div class="dp-list">
      <div v-if="loading && !avds.length && !devices.length" class="dp-empty">
        <LoaderCircle :size="26" class="is-spinning" />
        <span>正在读取设备…</span>
      </div>

      <div v-else-if="!avds.length && !devices.length" class="dp-empty">
        <Circle :size="26" />
        <span>未发现 AVD</span>
        <button class="dp-btn dp-btn-primary" type="button" @click="emit('create')">
          <Plus :size="14" /> 创建模拟器
        </button>
      </div>

      <button
        v-for="avd in avds"
        :key="avd"
        type="button"
        class="dp-device"
        :class="{ 'is-selected': selected === avd, 'is-busy': busyAvd === avd }"
        :aria-pressed="selected === avd"
        @click="selected = avd"
        @dblclick="emit('start', avd)"
      >
        <span class="dp-device-top">
          <LoaderCircle v-if="busyAvd === avd" class="dp-icon is-busy-icon" :size="16" />
          <CirclePlay v-else-if="runningAvd(avd)" class="dp-icon is-running" :size="16" />
          <CircleAlert v-else-if="errorAvd(avd)" class="dp-icon is-error" :size="16" />
          <Circle v-else class="dp-icon is-stopped" :size="16" />
          <span class="dp-name">{{ avd }}</span>
        </span>
        <span class="dp-device-sub">
          {{ stateText(avd) }}
        </span>
        <span v-if="busyAvd === avd" class="dp-boot">
          <LoaderCircle :size="13" class="is-spinning" />
          <span>{{ stageText }}</span>
          <code>{{ clock }}</code>
        </span>
      </button>

      <div v-for="item in externalDevices" :key="item.serial" class="dp-device dp-external">
        <span class="dp-device-top">
          <CirclePlay class="dp-icon is-running" :size="16" />
          <span class="dp-name">{{ item.serial }}</span>
        </span>
        <span class="dp-device-sub">运行中 · 外部设备</span>
      </div>
    </div>

    <div class="dp-actions">
      <button
        class="dp-btn dp-btn-primary"
        type="button"
        :disabled="loading || !!busyAvd || stopping || !selected"
        @click="emit('start', selected)"
      >
        <LoaderCircle v-if="busyAvd" :size="14" class="is-spinning" />
        <Play v-else :size="14" />
        {{ busyAvd ? '启动中…' : '启动' }}
      </button>
      <button
        class="dp-btn dp-btn-ghost"
        :class="{ 'is-confirm': confirmStop }"
        type="button"
        :disabled="loading || !!busyAvd || stopping || !stopTarget"
        @click="onStop"
      >
        <LoaderCircle v-if="stopping" :size="14" class="is-spinning" />
        <CircleStop v-else :size="14" />
        {{ stopping ? '停止中…' : confirmStop ? `确认停止 · ${countdown}s` : stopExternal ? '停止外部设备' : '停止设备' }}
      </button>
    </div>

    <p class="dp-hint">F5 刷新 · 双击设备启动</p>
  </aside>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { Circle, CircleAlert, CirclePlay, CircleStop, LoaderCircle, Play, Plus, RefreshCw } from '../icons';

type DeviceItem = { serial: string; state: string; avd?: string | null; [key: string]: unknown };

const props = defineProps<{
  avds: string[];
  devices: DeviceItem[];
  locks: Record<string, unknown>[];
  loading: boolean;
  busyAvd: string | null;
  elapsed: number;
  stage: string;
  stopping: boolean;
}>();

const emit = defineEmits<{
  refresh: [];
  start: [avd: string | null];
  stop: [serial: string | null];
  create: [];
}>();

const selected = ref<string | null>(null);
const confirmStop = ref(false);
const countdown = ref(3);
let stopTimer: ReturnType<typeof setInterval> | null = null;

watch(() => props.avds, (list) => {
  if (!selected.value || !list.includes(selected.value)) selected.value = list[0] ?? null;
}, { immediate: true });

const externalDevices = computed(() => props.devices.filter((d) => !d.avd));
const stopSerial = computed(() => props.devices.find((d) => d.avd === selected.value)?.serial ?? null);
const stopTarget = computed(() => stopSerial.value ?? (externalDevices.value[0]?.serial ?? null));
const stopExternal = computed(() => !stopSerial.value && !!externalDevices.value.length);

const clock = computed(() => {
  const s = Math.max(0, props.elapsed || 0);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
});

const stageText = computed(() => ({
  launching: '拉起进程', booting: '系统启动', bootanim: '开机动画',
  package: '包管理', unlock: '解锁', ui: '界面自检', ready: '就绪',
}[props.stage] || props.stage || '启动中'));

function runningAvd(avd: string) {
  return props.devices.some((d) => d.avd === avd && d.state === 'device');
}
function errorAvd(avd: string) {
  return props.devices.some((d) => d.avd === avd && d.state !== 'device');
}
function stateText(avd: string) {
  if (props.busyAvd === avd) return '启动中 · 请稍候';
  if (props.stopping && props.devices.some((d) => d.avd === avd)) return '停止中 · 请稍候';
  const item = props.devices.find((d) => d.avd === avd);
  if (item?.state === 'device') return `运行中 · ${item.serial}`;
  if (item) return `已连接 · ${item.state}`;
  return '已停止';
}

function clearStopTimer() {
  if (stopTimer) { clearInterval(stopTimer); stopTimer = null; }
}
function onStop() {
  if (confirmStop.value) {
    clearStopTimer();
    confirmStop.value = false;
    emit('stop', stopTarget.value);
    return;
  }
  confirmStop.value = true;
  countdown.value = 3;
  clearStopTimer();
  stopTimer = setInterval(() => {
    countdown.value -= 1;
    if (countdown.value <= 0) {
      clearStopTimer();
      confirmStop.value = false;
    }
  }, 1000);
}
onBeforeUnmount(clearStopTimer);
</script>

<style scoped>
.dp-root { width: 248px; flex: 0 0 248px; display: flex; flex-direction: column; background: #f8fafc; border-right: 1px solid #e5e7eb; min-height: 0; }
.dp-head { display: flex; align-items: center; justify-content: space-between; padding: 16px 14px 10px; }
.dp-head h2 { margin: 0; font-size: 14px; font-weight: 600; color: #111827; }
.dp-refresh { display: inline-flex; align-items: center; gap: 4px; border: 0; background: transparent; color: #6b7280; font-size: 11px; cursor: pointer; padding: 4px; border-radius: 8px; }
.dp-refresh:hover:not(:disabled) { color: #059669; background: #f0fdf4; }
.dp-refresh:disabled { opacity: .5; cursor: not-allowed; }
.dp-list { flex: 1; overflow: auto; padding: 0 12px 12px; display: flex; flex-direction: column; gap: 8px; }
.dp-device { display: flex; flex-direction: column; gap: 5px; width: 100%; text-align: left; padding: 10px 11px; background: #fff; border: 1px solid #e5e7eb; border-radius: 12px; cursor: pointer; transition: .18s ease; font-family: inherit; }
.dp-device:hover { border-color: rgba(16,185,129,.5); }
.dp-device.is-selected { border-color: #10b981; background: #f0fdf4; }
.dp-device.is-busy { border-color: #3b82f6; }
.dp-external { cursor: default; }
.dp-device-top { display: flex; align-items: center; gap: 7px; }
.dp-icon { flex: none; }
.is-running { color: #10b981; }
.is-stopped { color: #9ca3af; }
.is-error { color: #dc2626; }
.is-busy-icon { color: #3b82f6; }
.dp-name { font-size: 12px; font-weight: 600; color: #1f2937; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dp-device-sub { font-size: 11px; color: #6b7280; padding-left: 23px; }
.dp-boot { display: flex; align-items: center; gap: 5px; padding-left: 23px; font-size: 10px; color: #3b82f6; }
.dp-boot code { margin-left: auto; font-family: Consolas, monospace; color: #6b7280; }
.dp-empty { display: flex; flex-direction: column; align-items: center; gap: 10px; padding: 36px 8px; color: #9ca3af; font-size: 12px; }
.dp-actions { display: flex; gap: 8px; padding: 12px; border-top: 1px solid #e5e7eb; background: #fff; }
.dp-btn { flex: 1; height: 34px; display: inline-flex; align-items: center; justify-content: center; gap: 5px; border-radius: 10px; font-size: 12px; font-weight: 600; cursor: pointer; transition: .18s ease; }
.dp-btn:disabled { opacity: .5; cursor: not-allowed; }
.dp-btn-primary { border: 1px solid #10b981; background: #10b981; color: #fff; }
.dp-btn-primary:hover:not(:disabled) { background: #059669; }
.dp-btn-ghost { border: 1px solid #d1d5db; background: #fff; color: #1f2937; }
.dp-btn-ghost:hover:not(:disabled) { border-color: rgba(16,185,129,.4); }
.dp-btn-ghost.is-confirm { border-color: #dc2626; color: #dc2626; background: #fef2f2; }
.dp-hint { margin: 0; padding: 0 12px 12px; text-align: center; font-size: 10px; color: #9ca3af; background: #fff; }
.is-spinning { animation: dp-spin .8s linear infinite; }
@keyframes dp-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .is-spinning { animation: none; } }
</style>
