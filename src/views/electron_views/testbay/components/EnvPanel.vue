<template>
  <div class="ep-root">
    <div class="ep-summary" :class="summaryTone">
      <div class="ep-summary-main">
        <LoaderCircle v-if="loading" :size="20" class="is-spinning" />
        <CircleCheck v-else-if="ready" :size="20" />
        <CircleAlert v-else-if="checked" :size="20" />
        <Circle v-else :size="20" />
        <div>
          <strong>{{ summaryTitle }}</strong>
          <p>{{ summarySub }}</p>
        </div>
      </div>
      <div class="ep-summary-side">
        <span class="ep-count">{{ requiredOk }} / {{ requiredTotal }} 必需</span>
        <button class="ep-btn" type="button" :disabled="loading" aria-label="重新检查环境" @click="emit('refresh')">
          <RefreshCw :size="14" :class="{ 'is-spinning': loading }" /> 复检
        </button>
      </div>
    </div>

    <div class="ep-sdk">
      <span class="ep-sdk-label">SDK 目录</span>
      <code>{{ data?.sdk_root || '未配置' }}</code>
      <button class="ep-btn ep-btn-mini" type="button" :disabled="loading || settingSdk" @click="emit('changeSdk')">
        <FolderOpen :size="13" /> {{ settingSdk ? '写入中…' : '更换' }}
      </button>
    </div>

    <div v-if="error" class="ep-error" role="alert">{{ error }}</div>

    <div class="ep-groups">
      <section v-for="group in groups" :key="group.level" class="ep-group">
        <div class="ep-group-head">
          <h3>{{ group.title }}</h3>
          <span>{{ group.okCount }} / {{ group.items.length }}</span>
        </div>
        <div v-for="item in group.items" :key="item.key" class="ep-row" :title="item.detail || ''">
          <CircleCheck v-if="item.ok" :size="14" class="tone-ok" />
          <TriangleAlert v-else-if="item.level === 'recommended'" :size="14" class="tone-warn" />
          <CircleAlert v-else-if="item.level === 'required'" :size="14" class="tone-error" />
          <Circle v-else :size="14" class="tone-idle" />
          <span class="ep-row-label">{{ item.label }}</span>
          <code class="ep-row-detail">{{ item.detail || '—' }}</code>
        </div>
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { Circle, CircleAlert, CircleCheck, FolderOpen, LoaderCircle, RefreshCw, TriangleAlert } from '@/components/icons/lucide';

type EnvItem = { key: string; label: string; level: string; ok: boolean; detail: string; action?: string };
type EnvData = {
  ok: boolean;
  sdk_root: string;
  items: EnvItem[];
  hint: string | null;
  [key: string]: unknown;
};

const props = defineProps<{ data: EnvData | null; loading: boolean; error: string; settingSdk?: boolean }>();
const emit = defineEmits<{ refresh: []; changeSdk: [] }>();

const checked = computed(() => !!props.data);
const ready = computed(() => !!props.data?.ok);
const required = computed(() => props.data?.items.filter((i) => i.level === 'required') ?? []);
const requiredOk = computed(() => required.value.filter((i) => i.ok).length);
const requiredTotal = computed(() => required.value.length || 8);

const groups = computed(() => [
  { level: 'required', title: '必需', items: required.value },
  { level: 'recommended', title: '推荐', items: props.data?.items.filter((i) => i.level === 'recommended') ?? [] },
  { level: 'optional', title: '可选', items: props.data?.items.filter((i) => i.level === 'optional') ?? [] },
].map((g) => ({ ...g, okCount: g.items.filter((i) => i.ok).length })));

const summaryTone = computed(() => {
  if (!checked.value) return 'idle';
  return ready.value ? 'ok' : 'warn';
});
const summaryTitle = computed(() => {
  if (props.loading && !checked.value) return '正在检查环境…';
  if (!checked.value) return '尚未检查环境';
  if (ready.value) return '环境就绪';
  return `缺少 ${props.data?.items.filter((i) => i.level === 'required' && !i.ok).length ?? 0} 项必需`;
});
const summarySub = computed(() => {
  if (!checked.value) return '点「复检」运行环境体检，读取 SDK / AVD / 设备状态';
  return props.data?.hint || '必需项齐备，可以启动模拟器';
});
</script>

<style scoped>
.ep-root { display: flex; flex-direction: column; gap: 12px; flex: none; }
.ep-summary { flex: none; display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 14px 16px; border-radius: 12px; border: 1px solid #e5e7eb; background: #f9fafb; }
.ep-summary.ok { background: linear-gradient(135deg, #f0fdf4, #f8fafc); border-color: #d1fae5; color: #065f46; }
.ep-summary.warn { background: linear-gradient(135deg, #fff8ed, #f8fafc); border-color: #fde68a; color: #7a4510; }
.ep-summary-main { display: flex; align-items: center; gap: 12px; min-width: 0; }
.ep-summary-main strong { font-size: 14px; font-weight: 700; }
.ep-summary-main p { margin: 3px 0 0; font-size: 11px; color: #6b7280; }
.ep-summary-side { display: flex; align-items: center; gap: 10px; flex: none; }
.ep-count { font-size: 11px; font-weight: 600; padding: 3px 8px; border-radius: 8px; background: rgba(255,255,255,.8); border: 1px solid #d1fae5; }
.ep-btn { display: inline-flex; align-items: center; gap: 5px; height: 30px; padding: 0 10px; border-radius: 8px; border: 1px solid #10b981; background: #10b981; color: #fff; font-size: 11px; font-weight: 600; cursor: pointer; }
.ep-btn:disabled { opacity: .55; cursor: not-allowed; }
.ep-sdk { flex: none; display: flex; align-items: center; gap: 10px; padding: 9px 12px; background: #f9fafb; border: 1px solid #e5e7eb; border-radius: 10px; }
.ep-sdk-label { font-size: 10px; font-weight: 700; color: #6b7280; letter-spacing: .05em; }
.ep-sdk code { flex: 1; min-width: 0; font-family: Consolas, monospace; font-size: 11px; color: #374151; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ep-btn-mini { margin-left: auto; height: 26px; padding: 0 9px; border-color: #d1d5db; background: #fff; color: #374151; }
.ep-error { padding: 9px 12px; border-radius: 8px; background: #fef2f2; border: 1px solid #fecaca; color: #b91c1c; font-size: 12px; }
.ep-groups { flex: none; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; align-items: start; }
.ep-group { background: #fff; border: 1px solid #e5e7eb; border-radius: 12px; padding: 12px; }
.ep-group-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px; }
.ep-group-head h3 { margin: 0; font-size: 13px; font-weight: 600; color: #111827; }
.ep-group-head span { font-size: 10px; color: #9ca3af; }
.ep-row { display: flex; align-items: center; gap: 6px; padding: 5px 0; border-top: 1px solid #f3f4f6; min-width: 0; }
.ep-row-label { font-size: 11px; color: #1f2937; flex: none; }
.ep-row-detail { margin-left: auto; font-family: Consolas, monospace; font-size: 10px; color: #9ca3af; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 45%; }
.tone-ok { color: #10b981; }
.tone-warn { color: #d97706; }
.tone-error { color: #dc2626; }
.tone-idle { color: #9ca3af; }
.is-spinning { animation: ep-spin .8s linear infinite; }
@keyframes ep-spin { to { transform: rotate(360deg); } }
@media (max-width: 760px) { .ep-groups { grid-template-columns: 1fr; } }
@media (prefers-reduced-motion: reduce) { .is-spinning { animation: none; } }
</style>
