<template>
  <div
    v-if="visible"
    class="mind-boundary-toolbar"
    data-mind-scroll-overlay
    :style="toolbarStyle"
    @pointerdown.stop
    @mousedown.stop
    @click.stop
    @wheel.stop
  >
    <div class="mind-boundary-toolbar__title-row">
      <input
        ref="titleInputRef"
        v-model="draftTitle"
        type="text"
        class="mind-boundary-toolbar__input"
        placeholder="添加外框标题（可选）…"
        maxlength="40"
        @keydown.enter.prevent="commitTitle"
        @keydown.esc.prevent="emit('close')"
        @blur="commitTitle"
      />
    </div>
    <div class="mind-boundary-toolbar__controls">
      <div class="mind-boundary-toolbar__seg" role="group" aria-label="外框边框线型">
        <button
          type="button"
          class="mind-boundary-toolbar__btn"
          :class="{ 'is-active': borderStyle === 'dashed' }"
          title="虚线边框"
          @click="emit('update', { borderStyle: 'dashed' })"
        >
          虚线
        </button>
        <button
          type="button"
          class="mind-boundary-toolbar__btn"
          :class="{ 'is-active': borderStyle === 'solid' }"
          title="实线边框"
          @click="emit('update', { borderStyle: 'solid' })"
        >
          实线
        </button>
      </div>
      <span class="mind-boundary-toolbar__sep" />
      <div class="mind-boundary-toolbar__colors" role="group" aria-label="外框颜色预设">
        <button
          v-for="preset in presets"
          :key="preset.key"
          type="button"
          class="mind-boundary-toolbar__swatch"
          :class="{ 'is-active': normalizedStroke === preset.strokeColor.toLowerCase() }"
          :style="{ backgroundColor: preset.strokeColor }"
          :title="preset.name"
          :aria-label="`外框颜色 ${preset.name}`"
          @click="emit('update', { strokeColor: preset.strokeColor, fillColor: preset.fillColor })"
        />
      </div>
      <span class="mind-boundary-toolbar__sep" />
      <button
        type="button"
        class="mind-boundary-toolbar__icon-btn is-danger"
        aria-label="删除外框"
        title="删除外框 (Delete)"
        @click="emit('delete')"
      >
        <Trash2 :size="13" :stroke-width="2" />
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch, type CSSProperties } from 'vue';
import { Trash2 } from '@/components/icons/lucide';
import { MIND_BOUNDARY_PRESETS, type MindBoundaryBorderStyle } from '@/mind/core/boundaryMeta';

const props = defineProps<{
  visible: boolean;
  anchorX: number;
  anchorY: number;
  viewportW: number;
  viewportH: number;
  title: string;
  strokeColor: string;
  borderStyle: MindBoundaryBorderStyle;
  focusTitleToken: number;
}>();

const emit = defineEmits<{
  update: [patch: { title?: string; strokeColor?: string; fillColor?: string; borderStyle?: MindBoundaryBorderStyle }];
  delete: [];
  close: [];
}>();

const presets = MIND_BOUNDARY_PRESETS;
const titleInputRef = ref<HTMLInputElement | null>(null);
const draftTitle = ref(props.title);

const normalizedStroke = computed(() => (props.strokeColor || '#2563eb').trim().toLowerCase());

watch(
  () => [props.visible, props.title] as const,
  ([visible, title]) => {
    if (visible) draftTitle.value = title;
  },
  { immediate: true }
);

watch(
  () => props.focusTitleToken,
  async () => {
    if (!props.visible) return;
    await nextTick();
    titleInputRef.value?.focus();
    titleInputRef.value?.select();
  }
);

function commitTitle() {
  const next = draftTitle.value.trim();
  if (next !== props.title.trim()) {
    emit('update', { title: next });
  }
}

const toolbarStyle = computed<CSSProperties>(() => {
  const cardW = 286;
  const cardH = 82;
  const left = Math.max(12, Math.min(props.anchorX - cardW / 2, Math.max(12, props.viewportW - cardW - 12)));
  const preferTop = props.anchorY - cardH - 14;
  const top = preferTop >= 12 ? preferTop : Math.min(props.anchorY + 16, Math.max(12, props.viewportH - cardH - 12));
  return {
    left: `${Math.round(left)}px`,
    top: `${Math.round(top)}px`,
  };
});
</script>

<style scoped lang="scss">
.mind-boundary-toolbar {
  position: absolute;
  z-index: 46;
  width: 286px;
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

.mind-boundary-toolbar__input {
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
    border-color: #2563eb;
    background: #ffffff;
  }
}

.mind-boundary-toolbar__controls {
  display: flex;
  align-items: center;
  gap: 6px;
}

.mind-boundary-toolbar__seg {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 2px;
  border-radius: 7px;
  background: rgba(15, 23, 42, 0.05);
}

.mind-boundary-toolbar__btn {
  border: 0;
  border-radius: 5px;
  padding: 2px 7px;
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

.mind-boundary-toolbar__sep {
  width: 1px;
  height: 14px;
  background: rgba(15, 23, 42, 0.1);
}

.mind-boundary-toolbar__colors {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

.mind-boundary-toolbar__swatch {
  width: 15px;
  height: 15px;
  border-radius: 999px;
  border: 1.5px solid rgba(255, 255, 255, 0.9);
  box-shadow: 0 0 0 1px rgba(15, 23, 42, 0.18);
  cursor: pointer;
  padding: 0;
  transition: transform 0.12s ease;
  &.is-active {
    transform: scale(1.16);
    box-shadow: 0 0 0 2px #2563eb;
  }
}

.mind-boundary-toolbar__icon-btn {
  margin-left: auto;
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
