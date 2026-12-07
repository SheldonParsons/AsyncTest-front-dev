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
      <div
        class="sp-stage"
        :class="{ 'is-tappable': canTap, 'is-tapping': tapping }"
        :title="canTap ? '点一下画面 = 点设备上的同一位置' : undefined"
        @click="onStageClick"
      >
        <img v-if="image" ref="imgRef" :src="image" alt="设备屏幕截图" />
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
        <p v-if="canTap" class="sp-tap-hint">
          <MousePointerClick :size="12" />
          {{ tapping ? '正在点击设备…' : (tapHint || '点画面即可操作设备，事件后自动刷新') }}
        </p>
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
import { Camera, ImageOff, LoaderCircle, MousePointerClick } from '../icons';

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
type CallResult = { ok: boolean; data: any; error: { code: string; message: string } | null };
type CallFn = (name: string, args?: Record<string, unknown>) => Promise<CallResult | null>;

const props = defineProps<{
  devices: DeviceItem[];
  image: string | null;
  result: ScreenResult | null;
  loading: boolean;
  error: string;
  call?: CallFn;
}>();

const emit = defineEmits<{
  capture: [args: { serial?: string; compare?: string }];
  log: [name: string, reply: CallResult];
}>();

const baseline = ref('');
const currentSerial = ref('');
const imgRef = ref<HTMLImageElement | null>(null);
const tapping = ref(false);
const tapHint = ref('');
const hasDevice = computed(() => props.devices.length > 0);
const compare = computed(() => props.result?.compare ?? null);
const percent = computed(() => compare.value ? `${(compare.value.changed_ratio * 100).toFixed(2)}%` : '—');
const barWidth = computed(() => compare.value ? `${Math.min(100, compare.value.changed_ratio * 100).toFixed(1)}%` : '0%');
/** 有图 + 有调用通道时才允许点画面操作设备 */
const canTap = computed(() => Boolean(props.call) && Boolean(props.image) && Boolean(props.result));

watch(() => props.devices, (list) => {
  if (!list.some((d) => d.serial === currentSerial.value)) currentSerial.value = list[0]?.serial ?? '';
}, { immediate: true });

function onCapture(withCompare = false) {
  const args: { serial?: string; compare?: string } = {};
  if (currentSerial.value) args.serial = currentSerial.value;
  if (withCompare && baseline.value.trim()) args.compare = baseline.value.trim();
  emit('capture', args);
}

/**
 * 点画面即点设备。
 *
 * 三个坐标系要对齐，少一步点下去就偏：
 *   1. 截图在界面里被缩放过（`max-height: 220px`），元素框 ≠ 图片像素
 *   2. `object-fit: contain` 会在元素框内居中留白，直接按元素框算会把留白当内容
 *   3. 图片像素还不一定等于设备坐标——screencap 可能被系统降采样，所以要按
 *      「设备宽高 / 图片宽高」再放大一次
 */
async function onStageClick(event: MouseEvent) {
  if (!canTap.value || tapping.value) return;
  const img = imgRef.value;
  const result = props.result;
  if (!img || !result) return;

  const rect = img.getBoundingClientRect();
  const imageW = img.naturalWidth || result.width;
  const imageH = img.naturalHeight || result.height;
  if (!rect.width || !rect.height || !imageW || !imageH) return;

  const scale = Math.min(rect.width / imageW, rect.height / imageH);
  const drawW = imageW * scale;
  const drawH = imageH * scale;
  const offsetX = (rect.width - drawW) / 2;
  const offsetY = (rect.height - drawH) / 2;
  const localX = event.clientX - rect.left - offsetX;
  const localY = event.clientY - rect.top - offsetY;
  // 点在容器留白上（不在图片里）直接忽略，避免往屏幕角落瞎点
  if (localX < 0 || localY < 0 || localX > drawW || localY > drawH) return;

  const x = Math.round((localX / drawW) * result.width);
  const y = Math.round((localY / drawH) * result.height);
  const serial = result.serial || currentSerial.value || undefined;

  tapping.value = true;
  tapHint.value = '';
  try {
    const reply = await props.call!('cwz_tap', { x, y, ...(serial ? { serial } : {}) });
    if (reply) emit('log', 'cwz_tap', reply);
    tapHint.value = reply?.ok ? `已点击 ${x}, ${y}` : (reply?.error?.message || '点击失败');
    // 界面切换有动画，等一小会儿再抓图，否则拍到的还是上一帧
    if (reply?.ok) {
      await new Promise((resolve) => setTimeout(resolve, 320));
      emit('capture', serial ? { serial } : {});
    }
  } finally {
    setTimeout(() => { tapping.value = false; }, 400);
  }
}
</script>

<style scoped>
.sp-root { flex: none; background: #fff; border: 1px solid #e5e7eb; border-radius: 12px; padding: 14px 16px; }
.sp-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px; }
.sp-head h3 { margin: 0; font-size: 13px; font-weight: 600; color: #111827; }
.sp-body { display: flex; gap: 16px; align-items: stretch; }
.sp-stage { flex: 1 1 45%; min-width: 0; min-height: 180px; display: flex; align-items: center; justify-content: center; background: #f9fafb; border: 1px dashed #d1d5db; border-radius: 10px; overflow: hidden; }
.sp-stage.is-tappable { cursor: crosshair; border-style: solid; border-color: #a7f3d0; }
.sp-stage.is-tappable:hover { border-color: #10b981; }
.sp-stage.is-tapping { opacity: .7; }
.sp-stage img { max-width: 100%; max-height: 220px; object-fit: contain; -webkit-user-drag: none; user-select: none; }
.sp-empty { display: flex; flex-direction: column; align-items: center; gap: 8px; color: #9ca3af; font-size: 11px; }
.sp-tap-hint { display: flex; align-items: center; gap: 5px; margin: 0; font-size: 10px; color: #059669; }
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
