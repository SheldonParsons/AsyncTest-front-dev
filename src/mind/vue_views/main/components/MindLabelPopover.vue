<template>
  <Teleport to="body">
    <div
      v-if="visible"
      ref="popoverRef"
      class="mind-label-popover"
      data-mind-scroll-overlay
      :style="popoverStyle"
      role="dialog"
      aria-label="管理节点自由标签"
      @pointerdown.stop
      @mousedown.stop
      @click.stop
      @wheel.stop
      @keydown.stop="onKeyDown"
    >
      <div class="mind-label-popover__header">
        <div class="mind-label-popover__title-wrap">
          <Tag :size="13" :stroke-width="2" class="mind-label-popover__icon" />
          <span class="mind-label-popover__title">标签</span>
          <span v-if="nodeTitle" class="mind-label-popover__node-name" :title="nodeTitle">{{ nodeTitle }}</span>
        </div>
        <button
          type="button"
          class="mind-label-popover__close"
          aria-label="关闭标签弹窗"
          @click="emit('close')"
        >
          <X :size="13" :stroke-width="2" />
        </button>
      </div>

      <div v-if="labels.length" class="mind-label-popover__chips">
        <span
          v-for="label in labels"
          :key="label"
          class="mind-label-popover__chip"
          :style="getChipStyle(label)"
        >
          <span class="mind-label-popover__chip-text">{{ label }}</span>
          <button
            type="button"
            class="mind-label-popover__chip-remove"
            :aria-label="`移除标签 ${label}`"
            title="移除此标签"
            @click="handleRemove(label)"
          >
            <X :size="10" :stroke-width="2.3" />
          </button>
        </span>
      </div>

      <div class="mind-label-popover__input-box">
        <input
          ref="inputRef"
          v-model="draftText"
          type="text"
          class="mind-label-popover__input"
          placeholder="输入标签，按 Enter 添加…"
          :maxlength="maxLength"
          @keydown.enter.prevent="handleAddDraft"
        />
        <button
          v-if="canAddDraft"
          type="button"
          class="mind-label-popover__inline-add"
          aria-label="添加输入标签"
          title="回车添加"
          @click="handleAddDraft"
        >
          <Plus :size="12" :stroke-width="2.4" />
        </button>
        <kbd v-else class="mind-label-popover__kbd">↵</kbd>
      </div>

      <div v-if="availableSuggestions.length" class="mind-label-popover__suggestions">
        <div class="mind-label-popover__section-label">快速添加画板已有标签</div>
        <div class="mind-label-popover__suggestion-list">
          <button
            v-for="item in availableSuggestions"
            :key="item.label"
            type="button"
            class="mind-label-popover__suggestion"
            :style="getChipStyle(item.label)"
            :title="`点击为当前节点添加「${item.label}」`"
            @click="handleAddExisting(item.label)"
          >
            <Plus :size="10" :stroke-width="2.4" class="mind-label-popover__suggestion-plus" />
            <span>{{ item.label }}</span>
            <span class="mind-label-popover__suggestion-count">{{ item.count }}</span>
          </button>
        </div>
      </div>

      <div class="mind-label-popover__footer">
        <span class="mind-label-popover__hint">Enter 添加 · Esc 关闭</span>
        <button
          v-if="labels.length"
          type="button"
          class="mind-label-popover__clear-btn"
          @click="emit('update', [])"
        >
          清空全部
        </button>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch, type CSSProperties } from 'vue';
import { Plus, Tag, X } from '@/components/icons/lucide';
import { MAX_NODE_LABEL_LENGTH, MAX_NODE_LABELS, normalizeNodeLabels } from '@/mind/core/nodeContent';
import { resolveNodeLabelColor } from '../nodeLabels';

export type MindBoardLabelSuggestion = {
  label: string;
  count: number;
};

const props = defineProps<{
  visible: boolean;
  nodeTitle: string;
  labels: string[];
  suggestions: MindBoardLabelSuggestion[];
  anchorX: number;
  anchorY: number;
}>();

const emit = defineEmits<{
  update: [labels: string[]];
  close: [];
}>();

const popoverRef = ref<HTMLDivElement | null>(null);
const inputRef = ref<HTMLInputElement | null>(null);
const draftText = ref('');

const maxLabels = MAX_NODE_LABELS;
const maxLength = MAX_NODE_LABEL_LENGTH;

const popoverStyle = computed<CSSProperties>(() => {
  const width = 304;
  const estHeight = 200;
  const margin = 12;
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const left = Math.max(margin, Math.min(props.anchorX, vw - width - margin));
  const top = Math.max(margin, Math.min(props.anchorY, vh - estHeight - margin));
  return {
    left: `${Math.round(left)}px`,
    top: `${Math.round(top)}px`,
    width: `${width}px`,
  };
});

const canAddDraft = computed(() => {
  const cleaned = draftText.value.replace(/\s+/g, ' ').trim();
  if (!cleaned) return false;
  if (props.labels.includes(cleaned)) return false;
  if (props.labels.length >= maxLabels) return false;
  return true;
});

// Strictly show board labels NOT yet attached to this node so clicking always adds (never deletes unexpectedly).
const availableSuggestions = computed(() => {
  const q = draftText.value.trim().toLowerCase();
  const currentSet = new Set(props.labels);
  return props.suggestions
    .filter((item) => !currentSet.has(item.label) && (!q || item.label.toLowerCase().includes(q)))
    .slice(0, 14);
});

watch(
  () => props.visible,
  async (visible) => {
    if (!visible) return;
    draftText.value = '';
    await nextTick();
    inputRef.value?.focus();
  },
  { immediate: true }
);

function getChipStyle(label: string): CSSProperties {
  const palette = resolveNodeLabelColor(label, false);
  return {
    backgroundColor: palette.bg,
    color: palette.text,
  };
}

function handleAddDraft() {
  const cleaned = draftText.value.replace(/\s+/g, ' ').trim();
  if (!cleaned) return;
  const next = normalizeNodeLabels([...props.labels, cleaned]);
  draftText.value = '';
  if (next.length !== props.labels.length || next.some((v, idx) => v !== props.labels[idx])) {
    emit('update', next);
  }
}

function handleRemove(label: string) {
  emit('update', props.labels.filter((item) => item !== label));
}

function handleAddExisting(label: string) {
  if (props.labels.includes(label)) return;
  emit('update', normalizeNodeLabels([...props.labels, label]));
}

function onKeyDown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    event.preventDefault();
    emit('close');
  }
}

function onGlobalPointerDown(event: PointerEvent) {
  if (!props.visible) return;
  const target = event.target as Node | null;
  if (popoverRef.value && target && popoverRef.value.contains(target)) return;
  emit('close');
}

onMounted(() => {
  window.addEventListener('pointerdown', onGlobalPointerDown, true);
});

onBeforeUnmount(() => {
  window.removeEventListener('pointerdown', onGlobalPointerDown, true);
});
</script>

<style scoped lang="scss">
.mind-label-popover {
  position: fixed;
  z-index: 2400;
  border-radius: 12px;
  border: 1px solid rgba(15, 23, 42, 0.1);
  background: rgba(255, 255, 255, 0.96);
  backdrop-filter: blur(20px) saturate(160%);
  -webkit-backdrop-filter: blur(20px) saturate(160%);
  box-shadow:
    0 16px 38px rgba(15, 23, 42, 0.14),
    0 2px 8px rgba(15, 23, 42, 0.06);
  padding: 11px 12px 10px;
  display: flex;
  flex-direction: column;
  gap: 9px;
  color: #0f172a;
}

.mind-label-popover__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.mind-label-popover__title-wrap {
  display: flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
}

.mind-label-popover__icon {
  color: #64748b;
  flex-shrink: 0;
}

.mind-label-popover__title {
  font-size: 12.5px;
  font-weight: 600;
  color: #0f172a;
  flex-shrink: 0;
}

.mind-label-popover__node-name {
  font-size: 11px;
  color: #94a3b8;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.mind-label-popover__close {
  width: 22px;
  height: 22px;
  border-radius: 6px;
  border: 0;
  background: transparent;
  color: #94a3b8;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  flex-shrink: 0;
  &:hover {
    background: rgba(15, 23, 42, 0.06);
    color: #0f172a;
  }
}

.mind-label-popover__chips {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}

.mind-label-popover__chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 5px 2px 7px;
  border-radius: 5px;
  font-size: 11.5px;
  font-weight: 500;
  line-height: 1.45;
}

.mind-label-popover__chip-remove {
  width: 15px;
  height: 15px;
  border: 0;
  border-radius: 4px;
  padding: 0;
  background: transparent;
  color: inherit;
  opacity: 0.6;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: opacity 0.12s ease, background-color 0.12s ease;
  &:hover {
    opacity: 1;
    background: rgba(15, 23, 42, 0.1);
  }
}

.mind-label-popover__input-box {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 0 7px 0 9px;
  height: 32px;
  border-radius: 8px;
  border: 1px solid rgba(15, 23, 42, 0.12);
  background: #f8fafc;
  transition: border-color 0.14s ease, background-color 0.14s ease, box-shadow 0.14s ease;
  &:focus-within {
    border-color: #3b82f6;
    background: #ffffff;
    box-shadow: 0 0 0 2.5px rgba(59, 130, 246, 0.12);
  }
}

.mind-label-popover__input {
  flex: 1;
  min-width: 0;
  border: 0;
  background: transparent;
  color: #0f172a;
  font-size: 12px;
  outline: none;
  &::placeholder {
    color: #94a3b8;
  }
}

.mind-label-popover__inline-add {
  width: 20px;
  height: 20px;
  border-radius: 5px;
  border: 0;
  background: #2563eb;
  color: #ffffff;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  flex-shrink: 0;
  &:hover {
    background: #1d4ed8;
  }
}

.mind-label-popover__kbd {
  font-family: inherit;
  font-size: 10.5px;
  line-height: 1;
  padding: 2px 5px;
  border-radius: 4px;
  border: 1px solid rgba(15, 23, 42, 0.1);
  background: #ffffff;
  color: #94a3b8;
  flex-shrink: 0;
}

.mind-label-popover__suggestions {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.mind-label-popover__section-label {
  font-size: 10.5px;
  color: #94a3b8;
  font-weight: 500;
}

.mind-label-popover__suggestion-list {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  max-height: 86px;
  overflow-y: auto;
}

.mind-label-popover__suggestion {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 2px 7px 2px 5px;
  border-radius: 5px;
  border: 0;
  font-size: 11px;
  font-weight: 500;
  cursor: pointer;
  opacity: 0.88;
  transition: opacity 0.12s ease, transform 0.1s ease;
  &:hover {
    opacity: 1;
    transform: translateY(-0.5px);
  }
}

.mind-label-popover__suggestion-plus {
  opacity: 0.72;
}

.mind-label-popover__suggestion-count {
  font-size: 10px;
  opacity: 0.6;
  margin-left: 1px;
}

.mind-label-popover__footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding-top: 2px;
}

.mind-label-popover__hint {
  font-size: 10.5px;
  color: #94a3b8;
}

.mind-label-popover__clear-btn {
  border: 0;
  background: transparent;
  color: #94a3b8;
  font-size: 11px;
  padding: 2px 5px;
  border-radius: 5px;
  cursor: pointer;
  &:hover {
    color: #dc2626;
    background: rgba(239, 68, 68, 0.08);
  }
}
</style>
