<template>
  <section class="sp-root">
    <div class="sp-head">
      <h3>截图预览</h3>
      <div class="sp-head-actions">
        <button class="sp-btn sp-btn-primary" type="button" :disabled="loading || !hasDevice" :title="hasDevice ? '截取当前设备屏幕' : '无在线设备'" @click="onCapture()">
          <LoaderCircle v-if="loading" :size="14" class="is-spinning" />
          <Camera v-else :size="14" />
          {{ loading ? '截取中…' : '截图' }}
        </button>
      </div>
    </div>

    <div class="sp-body">
      <div class="sp-stage">
        <img v-if="image" :src="image" alt="设备屏幕截图" />
        <div v-else class="sp-empty">
          <ImageOff :size="24" />
          <span>{{ hasDevice ? '尚未截图' : '无在线设备，无法截图' }}</span>
        </div>
      </div>

      <div class="sp-side">
        <label class="sp-field">
          <span>设备</span>
          <select v-model="currentSerial" :disabled="loading">
            <option value="">自动选择</option>
            <option v-for="item in devices" :key="item.serial" :value="item.serial">{{ item.serial }}</option>
          </select>
        </label>
        <label class="sp-field">
          <span>基线截图（可选）</span>
          <input v-model="baseline" type="text" placeholder="用于像素比较的 PNG 路径" :disabled="loading" />
        </label>
        <button class="sp-btn sp-btn-ghost" type="button" :disabled="loading || !hasDevice || !baseline" @click="onCapture(true)">
          截图并比较
        </button>
        <div v-if="compare" class="sp-compare">
          <div><span>变化像素</span><code>{{ compare.changed_pixels }} / {{ compare.total_pixels }}</code></div>
          <div><span>变化比例</span><code>{{ percent }}</code></div>
          <div class="sp-bar"><i :style="{ width: barWidth }" /></div>
        </div>
        <p v-if="error" class="sp-error" role="alert">{{ error }}</p>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { Camera, ImageOff, LoaderCircle } from '@/components/icons/lucide';

type DeviceItem = { serial: string; state: string; [key: string]: unknown };
type ScreenResult = {
  serial: string;
  path: string;
  width: number;
  height: number;
  bytes: number;
  dataUrl?: string;
  compare?: { changed_pixels: number; total_pixels: number; changed_ratio: number; diff_path: string };
};

const props = defineProps<{
  devices: DeviceItem[];
  image: string | null;
  result: ScreenResult | null;
  loading: boolean;
  error: string;
}>();

const emit = defineEmits<{ capture: [args: { serial?: string; compare?: string }] }>();

const baseline = ref('');
const currentSerial = ref('');
const hasDevice = computed(() => props.devices.length > 0);
const compare = computed(() => props.result?.compare ?? null);
const percent = computed(() => compare.value ? `${(compare.value.changed_ratio * 100).toFixed(2)}%` : '—');
const barWidth = computed(() => compare.value ? `${Math.min(100, compare.value.changed_ratio * 100).toFixed(1)}%` : '0%');

watch(() => props.devices, (list) => {
  if (!list.some((d) => d.serial === currentSerial.value)) currentSerial.value = list[0]?.serial ?? '';
}, { immediate: true });

function onCapture(withCompare = false) {
  const args: { serial?: string; compare?: string } = {};
  if (currentSerial.value) args.serial = currentSerial.value;
  if (withCompare && baseline.value.trim()) args.compare = baseline.value.trim();
  emit('capture', args);
}
</script>

<style scoped>
.sp-root { flex: none; background: #fff; border: 1px solid #e5e7eb; border-radius: 12px; padding: 14px 16px; }
.sp-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px; }
.sp-head h3 { margin: 0; font-size: 13px; font-weight: 600; color: #111827; }
.sp-body { display: flex; gap: 16px; align-items: stretch; }
.sp-stage { flex: 1 1 45%; min-width: 0; min-height: 180px; display: flex; align-items: center; justify-content: center; background: #f9fafb; border: 1px dashed #d1d5db; border-radius: 10px; overflow: hidden; }
.sp-stage img { max-width: 100%; max-height: 220px; object-fit: contain; }
.sp-empty { display: flex; flex-direction: column; align-items: center; gap: 8px; color: #9ca3af; font-size: 11px; }
.sp-side { flex: 1 1 55%; display: flex; flex-direction: column; gap: 8px; min-width: 0; }
.sp-field { display: flex; flex-direction: column; gap: 4px; }
.sp-field span { font-size: 11px; color: #6b7280; }
.sp-field input, .sp-field select { height: 30px; padding: 0 9px; border: 1px solid #d1d5db; border-radius: 8px; font-size: 11px; font-family: inherit; color: #1f2937; background: #fff; min-width: 0; }
.sp-field input:focus, .sp-field select:focus { outline: 2px solid rgba(16,185,129,.35); outline-offset: 1px; border-color: #10b981; }
.sp-btn { height: 30px; display: inline-flex; align-items: center; justify-content: center; gap: 5px; padding: 0 10px; border-radius: 8px; font-size: 11px; font-weight: 600; cursor: pointer; }
.sp-btn:disabled { opacity: .5; cursor: not-allowed; }
.sp-btn-primary { align-self: flex-start; border: 1px solid #10b981; background: #10b981; color: #fff; }
.sp-btn-ghost { border: 1px solid #d1d5db; background: #fff; color: #1f2937; }
.sp-compare { display: flex; flex-direction: column; gap: 4px; padding: 8px 10px; background: #f9fafb; border-radius: 8px; }
.sp-compare > div:not(.sp-bar) { display: flex; justify-content: space-between; font-size: 11px; color: #6b7280; }
.sp-compare code { font-family: Consolas, monospace; color: #374151; }
.sp-bar { height: 6px; border-radius: 3px; background: #e5e7eb; overflow: hidden; margin-top: 4px; }
.sp-bar i { display: block; height: 100%; background: #10b981; }
.sp-error { margin: 0; font-size: 11px; color: #b91c1c; }
.is-spinning { animation: sp-spin .8s linear infinite; }
@keyframes sp-spin { to { transform: rotate(360deg); } }
@media (max-width: 760px) { .sp-body { flex-direction: column; } }
@media (prefers-reduced-motion: reduce) { .is-spinning { animation: none; } }
</style>
