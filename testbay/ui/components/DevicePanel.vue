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

      <div v-for="avd in avds" :key="avd" class="dp-row">
        <button
          type="button"
          class="dp-device"
          :class="{ 'is-selected': selected === avd, 'is-busy': isBusy(avd) }"
          :aria-pressed="selected === avd"
          @click="selected = avd"
          @dblclick="emit('start', avd)"
        >
          <span class="dp-device-top">
            <LoaderCircle v-if="isBusy(avd)" class="dp-icon is-busy-icon" :size="16" />
            <CirclePlay v-else-if="runningAvd(avd)" class="dp-icon is-running" :size="16" />
            <CircleAlert v-else-if="errorAvd(avd)" class="dp-icon is-error" :size="16" />
            <Circle v-else class="dp-icon is-stopped" :size="16" />
            <span class="dp-name">{{ avd }}</span>
          </span>
          <span class="dp-device-sub">
            {{ stateText(avd) }}
          </span>
          <span v-if="isBusy(avd)" class="dp-boot">
            <LoaderCircle :size="13" class="is-spinning" />
            <span>{{ stageTextOf(avd) }}</span>
            <code>{{ clockOf(avd) }}</code>
          </span>
        </button>
        <!-- 运行中的实例不给删：删除会留下半截数据目录 -->
        <button
          class="dp-del"
          :class="{ 'is-confirm': pendingDelete === avd }"
          type="button"
          :disabled="deleting === avd || runningAvd(avd)"
          :title="runningAvd(avd) ? '该实例正在运行，请先关机再删除' : (pendingDelete === avd ? '再点一次确认删除' : '删除该实例')"
          :aria-label="`删除 ${avd}`"
          @click.stop="onDelete(avd)"
        >
          <LoaderCircle v-if="deleting === avd" :size="13" class="is-spinning" />
          <Trash2 v-else :size="13" />
        </button>
      </div>

      <div v-for="item in externalDevices" :key="item.serial" class="dp-device dp-external">
        <span class="dp-device-top">
          <CirclePlay class="dp-icon is-running" :size="16" />
          <span class="dp-name">{{ item.serial }}</span>
        </span>
        <span class="dp-device-sub">运行中 · 外部设备</span>
      </div>

      <!-- 新建实例：名称默认 mvp_test，撞名时自动建议 mvp_test_2 -->
      <div v-if="creating" class="dp-create">
        <label class="dp-field">
          <span>实例名称</span>
          <input v-model="newName" type="text" placeholder="mvp_test" :disabled="creatingBusy" @keyup.enter="submitCreate" />
        </label>
        <p v-if="nameTaken" class="dp-create-warn">
          该名称已存在，换一个（建议 {{ suggestedName }}），或直接双击启动它
        </p>
        <label v-if="imageOptions.length > 1" class="dp-field">
          <span>系统镜像</span>
          <select v-model="newImage" :disabled="creatingBusy">
            <option v-for="img in imageOptions" :key="img" :value="img">{{ imageLabelOf(img) }}</option>
          </select>
        </label>
        <p v-else-if="imageOptions.length" class="dp-create-note">镜像：{{ imageLabelOf(imageOptions[0]) }}</p>
        <p v-else class="dp-create-warn">还没装系统镜像，先去环境面板装一个</p>
        <div class="dp-create-actions">
          <button
            class="dp-btn dp-btn-primary"
            type="button"
            :disabled="creatingBusy || !newName.trim() || nameTaken || !imageOptions.length"
            @click="submitCreate"
          >
            <LoaderCircle v-if="creatingBusy" :size="13" class="is-spinning" />
            {{ creatingBusy ? '创建中…' : '创建' }}
          </button>
          <button class="dp-btn dp-btn-ghost" type="button" :disabled="creatingBusy" @click="closeCreate">取消</button>
        </div>
      </div>
    </div>

    <div class="dp-actions">
      <button
        class="dp-btn dp-btn-primary"
        type="button"
        :disabled="loading || !selected || (selected ? isBusy(selected) : false) || selectedRunning"
        @click="emit('start', selected)"
      >
        <LoaderCircle v-if="selected && isBusy(selected)" :size="14" class="is-spinning" />
        <Play v-else :size="14" />
        {{ selectedRunning ? '已启动' : (selected && isBusy(selected) ? '启动中…' : '启动') }}
      </button>
      <button
        class="dp-btn dp-btn-ghost"
        :class="{ 'is-confirm': confirmStop }"
        type="button"
        :disabled="loading || anyStopping || !stopTarget"
        @click="onStop"
      >
        <LoaderCircle v-if="anyStopping" :size="14" class="is-spinning" />
        <CircleStop v-else :size="14" />
        {{ anyStopping ? '停止中…' : confirmStop ? `确认停止 · ${countdown}s` : stopExternal ? '停止外部设备' : '停止设备' }}
      </button>
    </div>

    <div class="dp-foot">
      <button class="dp-new" type="button" :disabled="creating" @click="openCreate">
        <Plus :size="13" /> 新建实例
      </button>
      <p class="dp-hint">F5 刷新 · 双击设备启动</p>
    </div>
  </aside>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { Circle, CircleAlert, CirclePlay, CircleStop, LoaderCircle, Play, Plus, RefreshCw, Trash2 } from '../icons';
import { imageLabelOf } from '../image-label';

type DeviceItem = { serial: string; state: string; avd?: string | null; [key: string]: unknown };

const props = defineProps<{
  avds: string[];
  devices: DeviceItem[];
  locks: Record<string, unknown>[];
  loading: boolean;
  /** 正在启动的 AVD 列表（多开：可以有多台同时在启动） */
  busyAvds: string[];
  /** 正在停止的 serial / avd 集合 */
  stoppingSerials: string[];
  /** avd → { stage, elapsed }：每台自己的启动阶段与计时 */
  progress: Record<string, { stage: string; elapsed: number }>;
  /** 本机已装系统镜像（`android-33/google_apis/x86_64` 形式），多于一个时新建面板才出下拉 */
  images?: string[];
  /** 正在删除的 AVD 名称（父组件持有请求状态） */
  deleting?: string | null;
  /** 新建实例面板是否展开：父组件持有，创建成功后由父组件关掉 */
  creating?: boolean;
}>();

const emit = defineEmits<{
  refresh: [];
  start: [avd: string | null];
  stop: [serial: string | null, avd?: string];
  create: [];
  /** 新建实例：名称 + 可选镜像 */
  createAvd: [name: string, systemImage?: string];
  /** 删除实例 */
  deleteAvd: [name: string];
  /** 新建面板开关（v-model:creating） */
  'update:creating': [value: boolean];
}>();

const selected = ref<string | null>(null);
const confirmStop = ref(false);
const countdown = ref(3);
let stopTimer: ReturnType<typeof setInterval> | null = null;

/** 新建面板：开关交给父组件（创建成功后由父组件关掉），子组件只管表单内容 */
const creatingBusy = ref(false);
const newName = ref('mvp_test');
const newImage = ref('');

/** 删除确认：第一次点变红，第二次才真删 */
const pendingDelete = ref<string | null>(null);
let deleteTimer: ReturnType<typeof setTimeout> | null = null;

watch(() => props.avds, (list) => {
  if (!selected.value || !list.includes(selected.value)) selected.value = list[0] ?? null;
}, { immediate: true });

const imageOptions = computed(() => props.images ?? []);

watch(imageOptions, (list) => {
  if (!newImage.value && list.length) newImage.value = list[0];
}, { immediate: true });

/** 名称是否已被占用（撞名时禁止提交，避免用户以为建了新的其实复用了旧的） */
const nameTaken = computed(() => {
  const name = newName.value.trim();
  return Boolean(name) && props.avds.includes(name);
});

/** 撞名建议：mvp_test → mvp_test_2 → mvp_test_3 … */
const suggestedName = computed(() => {
  const base = newName.value.trim().replace(/_\d+$/, '') || 'mvp_test';
  let index = 2;
  while (props.avds.includes(`${base}_${index}`)) index += 1;
  return `${base}_${index}`;
});

/** 打开新建面板：预填一个没被占用的名字 */
function openCreate() {
  newName.value = props.avds.includes('mvp_test') ? suggestedName.value : 'mvp_test';
  if (!newImage.value && imageOptions.value.length) newImage.value = imageOptions.value[0];
  emit('update:creating', true);
}

function closeCreate() {
  emit('update:creating', false);
}

// 面板被关掉时清掉忙态：创建成功后面板由父组件关闭，残留的「创建中…」会跟着下次打开
watch(() => props.creating, (open) => {
  if (!open) creatingBusy.value = false;
});

function submitCreate() {
  const name = newName.value.trim();
  if (!name || nameTaken.value || creatingBusy.value) return;
  creatingBusy.value = true;
  emit('createAvd', name, newImage.value || undefined);
}

/** 两次点击确认：第一次变红等 3 秒，第二次真删 */
function onDelete(avd: string) {
  if (props.deleting === avd) return;
  if (pendingDelete.value === avd) {
    if (deleteTimer) { clearTimeout(deleteTimer); deleteTimer = null; }
    pendingDelete.value = null;
    emit('deleteAvd', avd);
    return;
  }
  pendingDelete.value = avd;
  if (deleteTimer) clearTimeout(deleteTimer);
  deleteTimer = setTimeout(() => {
    pendingDelete.value = null;
    deleteTimer = null;
  }, 3000);
}

const externalDevices = computed(() => props.devices.filter((d) => !d.avd));
const stopSerial = computed(() => props.devices.find((d) => d.avd === selected.value)?.serial ?? null);
const stopTarget = computed(() => stopSerial.value ?? (externalDevices.value[0]?.serial ?? null));
const stopExternal = computed(() => !stopSerial.value && !!externalDevices.value.length);

/** 选中的这台已经在跑：启动按钮直接置灰，别再让人点一次白等 */
const selectedRunning = computed(() => (selected.value ? runningAvd(selected.value) : false));

/** 任意一台在启动中：用于禁用「启动」按钮的通用态（单台判断在模板里按 avd 做） */
const anyBusy = computed(() => props.busyAvds.length > 0);
const anyStopping = computed(() => props.stoppingSerials.length > 0);

const STAGE_TEXT: Record<string, string> = {
  launching: '拉起进程', booting: '系统启动', bootanim: '开机动画',
  package: '包管理', unlock: '解锁', ui: '界面自检', ready: '就绪',
};

/** 某台 AVD 的阶段文案 */
function stageTextOf(avd: string) {
  const stage = props.progress?.[avd]?.stage ?? '';
  return STAGE_TEXT[stage] || stage || '启动中';
}

/** 某台 AVD 的计时 */
function clockOf(avd: string) {
  const s = Math.max(0, props.progress?.[avd]?.elapsed || 0);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

function isBusy(avd: string) {
  return props.busyAvds.includes(avd);
}

/** 这台 AVD 对应的 serial 是否正在停止 */
function isStopping(avd: string) {
  const serial = props.devices.find((d) => d.avd === avd)?.serial;
  if (serial && props.stoppingSerials.includes(serial)) return true;
  return props.stoppingSerials.includes(avd);
}

function runningAvd(avd: string) {
  return props.devices.some((d) => d.avd === avd && d.state === 'device');
}
function errorAvd(avd: string) {
  return props.devices.some((d) => d.avd === avd && d.state !== 'device');
}
function stateText(avd: string) {
  if (isBusy(avd)) return '启动中 · 请稍候';
  if (isStopping(avd)) return '停止中 · 请稍候';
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
    // 带上 avd：多开时后端要靠它精确定位，光传 serial 也够，但 avd 能让回显更明确
    emit('stop', stopTarget.value, stopExternal.value ? undefined : (selected.value ?? undefined));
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
onBeforeUnmount(() => {
  clearStopTimer();
  if (deleteTimer) { clearTimeout(deleteTimer); deleteTimer = null; }
});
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
/* 行容器：给删除按钮留定位基准；按钮不占布局，hover 才浮出来 */
.dp-row { position: relative; display: flex; }
.dp-del { position: absolute; top: 6px; right: 6px; display: inline-flex; align-items: center; justify-content: center; width: 22px; height: 22px; padding: 0; border: 1px solid transparent; border-radius: 7px; background: transparent; color: #9ca3af; cursor: pointer; opacity: 0; transition: .15s ease; }
.dp-row:hover .dp-del { opacity: 1; }
.dp-del:hover:not(:disabled) { color: #dc2626; border-color: #fecaca; background: #fef2f2; }
.dp-del.is-confirm { opacity: 1; color: #fff; border-color: #dc2626; background: #dc2626; }
.dp-del:disabled { opacity: 0; cursor: not-allowed; }
.dp-row:hover .dp-del:disabled { opacity: .35; }
.dp-create { display: flex; flex-direction: column; gap: 8px; padding: 11px; border: 1px dashed #d1d5db; border-radius: 12px; background: #fff; min-width: 0; }
.dp-field { display: flex; flex-direction: column; gap: 4px; min-width: 0; font-size: 10px; color: #6b7280; }
/* box-sizing 必须显式给：面板宽度由外层 padding 撑，content-box 下 width:100% 会再加上
   左右 padding 和边框，输入框直接溢出到面板外（名称框看着「出了框」就是这个原因） */
.dp-field input, .dp-field select { box-sizing: border-box; width: 100%; max-width: 100%; min-width: 0; height: 28px; padding: 0 8px; border: 1px solid #d1d5db; border-radius: 8px; font-size: 11px; font-family: inherit; color: #1f2937; background: #fff; }
.dp-field input:focus, .dp-field select:focus { outline: none; border-color: #10b981; }
.dp-create-warn { margin: 0; font-size: 10px; line-height: 1.5; color: #b45309; }
.dp-create-note { margin: 0; font-size: 10px; color: #9ca3af; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dp-create-actions { display: flex; gap: 6px; }
.dp-create-actions .dp-btn { height: 28px; font-size: 11px; }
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
.dp-foot { display: flex; flex-direction: column; gap: 4px; padding: 0 12px 10px; background: #fff; }
.dp-new { display: inline-flex; align-items: center; justify-content: center; gap: 5px; width: 100%; height: 28px; border: 1px dashed #d1d5db; border-radius: 9px; background: #fff; color: #374151; font-size: 11px; font-weight: 600; cursor: pointer; font-family: inherit; }
.dp-new:hover:not(:disabled) { border-color: rgba(16,185,129,.6); color: #059669; background: #f0fdf4; }
.dp-new:disabled { opacity: .5; cursor: not-allowed; }
.dp-btn { flex: 1; height: 34px; display: inline-flex; align-items: center; justify-content: center; gap: 5px; border-radius: 10px; font-size: 12px; font-weight: 600; cursor: pointer; transition: .18s ease; }
.dp-btn:disabled { opacity: .5; cursor: not-allowed; }
.dp-btn-primary { border: 1px solid #10b981; background: #10b981; color: #fff; }
.dp-btn-primary:hover:not(:disabled) { background: #059669; }
.dp-btn-ghost { border: 1px solid #d1d5db; background: #fff; color: #1f2937; }
.dp-btn-ghost:hover:not(:disabled) { border-color: rgba(16,185,129,.4); }
.dp-btn-ghost.is-confirm { border-color: #dc2626; color: #dc2626; background: #fef2f2; }
.dp-hint { margin: 0; text-align: center; font-size: 10px; color: #9ca3af; }
.is-spinning { animation: dp-spin .8s linear infinite; }
@keyframes dp-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .is-spinning { animation: none; } }
</style>
