<template>
  <div
    v-if="visible"
    class="mind-relation-toolbar"
    data-mind-scroll-overlay
    :style="toolbarStyle"
    @pointerdown.stop
    @mousedown.stop
    @click.stop
    @wheel.stop
  >
    <div class="mind-relation-toolbar__label-row">
      <input
        ref="labelInputRef"
        v-model="draftLabel"
        type="text"
        class="mind-relation-toolbar__input"
        placeholder="输入连线说明文字…"
        @keydown.enter.prevent="commitLabel"
        @keydown.esc.prevent="emit('close')"
        @blur="commitLabel"
      />
    </div>
    <div class="mind-relation-toolbar__controls">
      <div class="mind-relation-toolbar__seg" role="group" aria-label="连线线型">
        <button
          v-for="opt in lineStyleOptions"
          :key="opt.key"
          type="button"
          class="mind-relation-toolbar__btn"
          :class="{ 'is-active': lineStyle === opt.key }"
          :title="opt.label"
          @click="emit('updateStyle', { lineStyle: opt.key })"
        >
          {{ opt.short }}
        </button>
      </div>
      <span class="mind-relation-toolbar__sep" />
      <div class="mind-relation-toolbar__seg" role="group" aria-label="连线箭头">
        <button
          v-for="opt in arrowModeOptions"
          :key="opt.key"
          type="button"
          class="mind-relation-toolbar__btn"
          :class="{ 'is-active': arrowMode === opt.key }"
          :title="opt.label"
          @click="emit('updateStyle', { arrowMode: opt.key })"
        >
          {{ opt.short }}
        </button>
      </div>
      <span class="mind-relation-toolbar__sep" />
      <div class="mind-relation-toolbar__colors" role="group" aria-label="连线颜色">
        <button
          v-for="c in colorSwatches"
          :key="c"
          type="button"
          class="mind-relation-toolbar__swatch"
          :class="{ 'is-active': normalizedColor === c.toLowerCase() }"
          :style="{ backgroundColor: c }"
          :aria-label="`颜色 ${c}`"
          @click="emit('updateStyle', { color: c })"
        />
      </div>
      <span class="mind-relation-toolbar__sep" />
      <button
        v-if="hasCustomCurve"
        type="button"
        class="mind-relation-toolbar__icon-btn"
        aria-label="重置连线弧度"
        title="重置连线弧度"
        @click="emit('resetCurve')"
      >
        <RotateCcw :size="13" :stroke-width="2" />
      </button>
      <button
        type="button"
        class="mind-relation-toolbar__icon-btn is-danger"
        aria-label="删除连线"
        title="删除连线"
        @click="emit('delete')"
      >
        <Trash2 :size="13" :stroke-width="2" />
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch, type CSSProperties } from 'vue';
import { RotateCcw, Trash2 } from '@/components/icons/lucide';

export type MindRelationLineStyle = 'dashed' | 'solid' | 'dotted';
export type MindRelationArrowMode = 'end' | 'both' | 'none';

const props = defineProps<{
  visible: boolean;
  anchorX: number;
  anchorY: number;
  viewportW: number;
  viewportH: number;
  label: string;
  lineStyle: MindRelationLineStyle;
  arrowMode: MindRelationArrowMode;
  color: string;
  hasCustomCurve: boolean;
  focusLabelToken: number;
}>();

const emit = defineEmits<{
  updateLabel: [label: string];
  updateStyle: [patch: { lineStyle?: MindRelationLineStyle; arrowMode?: MindRelationArrowMode; color?: string }];
  resetCurve: [];
  delete: [];
  close: [];
}>();

const labelInputRef = ref<HTMLInputElement | null>(null);
const draftLabel = ref(props.label);

const lineStyleOptions: ReadonlyArray<{ key: MindRelationLineStyle; label: string; short: string }> = [
  { key: 'dashed', label: '虚线', short: '虚线' },
  { key: 'solid', label: '实线', short: '实线' },
  { key: 'dotted', label: '点线', short: '点线' },
];

const arrowModeOptions: ReadonlyArray<{ key: MindRelationArrowMode; label: string; short: string }> = [
  { key: 'end', label: '单向箭头', short: '→' },
  { key: 'both', label: '双向箭头', short: '↔' },
  { key: 'none', label: '无箭头', short: '—' },
];

const colorSwatches = ['#4f46e5', '#2563eb', '#e11d48', '#d97706', '#059669', '#64748b'];

const normalizedColor = computed(() => (props.color || '#4f46e5').trim().toLowerCase());

watch(
  () => [props.visible, props.label] as const,
  ([visible, label]) => {
    if (visible) draftLabel.value = label;
  },
  { immediate: true }
);

watch(
  () => props.focusLabelToken,
  async () => {
    if (!props.visible) return;
    await nextTick();
    labelInputRef.value?.focus();
    labelInputRef.value?.select();
  }
);

function commitLabel() {
  const next = draftLabel.value.trim();
  if (next !== props.label.trim()) {
    emit('updateLabel', next);
  }
}

const toolbarStyle = computed<CSSProperties>(() => {
  const cardW = 330;
  const cardH = 82;
  const left = Math.max(12, Math.min(props.anchorX - cardW / 2, Math.max(12, props.viewportW - cardW - 12)));
  const preferTop = props.anchorY - cardH - 18;
  const top = preferTop >= 12 ? preferTop : Math.min(props.anchorY + 18, Math.max(12, props.viewportH - cardH - 12));
  return {
    left: `${Math.round(left)}px`,
    top: `${Math.round(top)}px`,
  };
});
</script>

<style scoped lang="scss">
.mind-relation-toolbar {
  position: absolute;
  z-index: 46;
  width: 330px;
  padding: 8px 10px;
  border-radius: 12px;
  border: 1px solid rgba(15, 23, 42, 0.12);
  background: rgba(255, 255, 255, 0.96);
  backdrop-filter: blur(16px) saturate(150%);
  box-shadow:
    0 14px 34px rgba(15, 23, 42, 0.16),
    0 2px 8px rgba(15, 23, 42, 0.06);
  display: flex;
  flex-direction: column;
  gap: 7px;
}

.mind-relation-toolbar__input {
  width: 100%;
  box-sizing: border-box;
  padding: 5px 8px;
  border-radius: 7px;
  border: 1px solid rgba(15, 23, 42, 0.12);
  background: #f8fafc;
  color: #0f172a;
  font-size: 12px;
  outline: none;
  &:focus {
    border-color: #4f46e5;
    background: #ffffff;
  }
}

.mind-relation-toolbar__controls {
  display: flex;
  align-items: center;
  gap: 5px;
}

.mind-relation-toolbar__seg {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 2px;
  border-radius: 7px;
  background: rgba(15, 23, 42, 0.05);
}

.mind-relation-toolbar__btn {
  border: 0;
  border-radius: 5px;
  padding: 2px 6px;
  background: transparent;
  color: #475569;
  font-size: 11px;
  font-weight: 500;
  cursor: pointer;
  &:hover {
    color: #0f172a;
  }
  &.is-active {
    background: #ffffff;
    color: #1d4ed8;
    box-shadow: 0 1px 2px rgba(15, 23, 42, 0.08);
  }
}

.mind-relation-toolbar__sep {
  width: 1px;
  height: 14px;
  background: rgba(15, 23, 42, 0.1);
}

.mind-relation-toolbar__colors {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.mind-relation-toolbar__swatch {
  width: 14px;
  height: 14px;
  border-radius: 999px;
  border: 1.5px solid rgba(255, 255, 255, 0.9);
  box-shadow: 0 0 0 1px rgba(15, 23, 42, 0.18);
  cursor: pointer;
  padding: 0;
  &.is-active {
    transform: scale(1.16);
    box-shadow: 0 0 0 2px #2563eb;
  }
}

.mind-relation-toolbar__icon-btn {
  width: 24px;
  height: 24px;
  border-radius: 6px;
  border: 0;
  background: transparent;
  color: #475569;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  &:hover {
    background: rgba(15, 23, 42, 0.07);
    color: #0f172a;
  }
  &.is-danger:hover {
    background: rgba(239, 68, 68, 0.12);
    color: #dc2626;
  }
}
</style>
