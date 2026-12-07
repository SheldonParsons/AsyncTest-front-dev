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
          <Tag :size="14" :stroke-width="2" class="mind-label-popover__icon" />
          <span class="mind-label-popover__title">自由标签</span>
          <span v-if="nodeTitle" class="mind-label-popover__node-name" :title="nodeTitle">{{ nodeTitle }}</span>
        </div>
        <button
          type="button"
          class="mind-label-popover__close"
          aria-label="关闭自由标签弹窗"
          @click="emit('close')"
        >
          <X :size="14" :stroke-width="2" />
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
            @click="handleRemove(label)"
          >
            <X :size="11" :stroke-width="2.2" />
          </button>
        </span>
      </div>
      <div v-else class="mind-label-popover__empty">
        暂无自由标签，输入文本后回车添加（例如：仅 iOS、需联调、回归）
      </div>

      <div class="mind-label-popover__input-row">
        <input
          ref="inputRef"
          v-model="draftText"
          type="text"
          class="mind-label-popover__input"
          placeholder="输入标签名称后按回车…"
          :maxlength="maxLength"
          @keydown.enter.prevent="handleAddDraft"
        />
        <button
          type="button"
          class="mind-label-popover__add-btn"
          :disabled="!canAddDraft"
          @click="handleAddDraft"
        >
          <Plus :size="13" :stroke-width="2.2" />
          <span>添加</span>
        </button>
      </div>

      <div v-if="filteredSuggestions.length" class="mind-label-popover__suggestions">
        <div class="mind-label-popover__section-label">画板已有标签（点击快速切换）</div>
        <div class="mind-label-popover__suggestion-list">
          <button
            v-for="item in filteredSuggestions"
            :key="item.label"
            type="button"
            class="mind-label-popover__suggestion"
            :class="{ 'is-selected': labels.includes(item.label) }"
            :style="getChipStyle(item.label)"
            @click="handleToggle(item.label)"
          >
            <span>{{ item.label }}</span>
            <span class="mind-label-popover__suggestion-count">{{ item.count }}</span>
          </button>
        </div>
      </div>

      <div class="mind-label-popover__footer">
        <button
          v-if="labels.length"
          type="button"
          class="mind-label-popover__clear-btn"
          @click="emit('update', [])"
        >
          <Trash2 :size="12" :stroke-width="2" />
          <span>清空标签</span>
        </button>
        <span v-else class="mind-label-popover__hint">支持最多 {{ maxLabels }} 个标签 · 与图标标记独立</span>
        <button type="button" class="mind-label-popover__done-btn" @click="emit('close')">完成</button>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch, type CSSProperties } from 'vue';
import { Plus, Tag, Trash2, X } from '@/components/icons/lucide';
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
  const width = 340;
  const estHeight = 250;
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
  if (props.labels.length >= maxLabels && !props.labels.includes(cleaned)) return false;
  return true;
});

const filteredSuggestions = computed(() => {
  const q = draftText.value.trim().toLowerCase();
  const list = props.suggestions.filter((item) => !q || item.label.toLowerCase().includes(q));
  return list.slice(0, 18);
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
    borderColor: palette.border,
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
  const next = props.labels.filter((item) => item !== label);
  emit('update', next);
}

function handleToggle(label: string) {
  if (props.labels.includes(label)) {
    emit('update', props.labels.filter((item) => item !== label));
  } else {
    emit('update', normalizeNodeLabels([...props.labels, label]));
  }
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
  border-radius: 13px;
  border: 1px solid rgba(15, 23, 42, 0.12);
  background: rgba(255, 255, 255, 0.96);
  backdrop-filter: blur(18px) saturate(160%);
  -webkit-backdrop-filter: blur(18px) saturate(160%);
  box-shadow:
    0 18px 44px rgba(15, 23, 42, 0.16),
    0 4px 12px rgba(15, 23, 42, 0.08);
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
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
  gap: 6px;
  min-width: 0;
}

.mind-label-popover__icon {
  color: #2563eb;
  flex-shrink: 0;
}

.mind-label-popover__title {
  font-size: 13px;
  font-weight: 600;
  color: #0f172a;
  flex-shrink: 0;
}

.mind-label-popover__node-name {
  font-size: 11px;
  color: #64748b;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.mind-label-popover__close {
  width: 24px;
  height: 24px;
  border-radius: 7px;
  border: 0;
  background: transparent;
  color: #64748b;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  flex-shrink: 0;
  &:hover {
    background: rgba(15, 23, 42, 0.07);
    color: #0f172a;
  }
}

.mind-label-popover__chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.mind-label-popover__chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 7px 2px 8px;
  border-radius: 999px;
  border: 1px solid transparent;
  font-size: 11px;
  font-weight: 500;
  line-height: 1.4;
}

.mind-label-popover__chip-remove {
  width: 14px;
  height: 14px;
  border: 0;
  border-radius: 999px;
  padding: 0;
  background: transparent;
  color: inherit;
  opacity: 0.72;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  &:hover {
    opacity: 1;
    background: rgba(15, 23, 42, 0.08);
  }
}

.mind-label-popover__empty {
  font-size: 11px;
  color: #64748b;
  background: #f8fafc;
  border: 1px dashed rgba(15, 23, 42, 0.14);
  border-radius: 8px;
  padding: 8px 10px;
  line-height: 1.45;
}

.mind-label-popover__input-row {
  display: flex;
  align-items: center;
  gap: 6px;
}

.mind-label-popover__input {
  flex: 1;
  min-width: 0;
  padding: 6px 9px;
  border-radius: 8px;
  border: 1px solid rgba(15, 23, 42, 0.14);
  background: #f8fafc;
  color: #0f172a;
  font-size: 12px;
  outline: none;
  &:focus {
    border-color: #2563eb;
    background: #ffffff;
  }
}

.mind-label-popover__add-btn {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 6px 10px;
  border-radius: 8px;
  border: 0;
  background: #0f172a;
  color: #ffffff;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  flex-shrink: 0;
  &:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }
  &:hover:not(:disabled) {
    background: #1e293b;
  }
}

.mind-label-popover__suggestions {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding-top: 2px;
}

.mind-label-popover__section-label {
  font-size: 11px;
  color: #64748b;
  font-weight: 500;
}

.mind-label-popover__suggestion-list {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  max-height: 92px;
  overflow-y: auto;
}

.mind-label-popover__suggestion {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 8px;
  border-radius: 999px;
  border: 1px solid transparent;
  font-size: 11px;
  font-weight: 500;
  cursor: pointer;
  opacity: 0.85;
  transition: opacity 0.12s ease, box-shadow 0.12s ease;
  &:hover {
    opacity: 1;
  }
  &.is-selected {
    opacity: 1;
    box-shadow: 0 0 0 1.5px #2563eb;
  }
}

.mind-label-popover__suggestion-count {
  font-size: 10px;
  opacity: 0.72;
}

.mind-label-popover__footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding-top: 2px;
  border-top: 1px solid rgba(15, 23, 42, 0.08);
}

.mind-label-popover__hint {
  font-size: 11px;
  color: #94a3b8;
}

.mind-label-popover__clear-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  border: 0;
  background: transparent;
  color: #dc2626;
  font-size: 11px;
  font-weight: 500;
  padding: 4px 6px;
  border-radius: 6px;
  cursor: pointer;
  &:hover {
    background: rgba(239, 68, 68, 0.1);
  }
}

.mind-label-popover__done-btn {
  border: 0;
  background: #f1f5f9;
  color: #0f172a;
  font-size: 12px;
  font-weight: 500;
  padding: 4px 12px;
  border-radius: 7px;
  cursor: pointer;
  &:hover {
    background: #e2e8f0;
  }
}
</style>
