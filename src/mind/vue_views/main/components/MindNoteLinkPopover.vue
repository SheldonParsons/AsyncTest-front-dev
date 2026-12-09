<template>
  <Teleport to="body">
    <div
      v-if="visible"
      ref="popoverRef"
      class="mind-accessory-popover"
      :style="popoverStyle"
      role="dialog"
      :aria-label="mode === 'note' ? '编辑节点备注' : '编辑节点链接'"
      @pointerdown.stop
      @mousedown.stop
      @click.stop
      @keydown.stop="onKeyDown"
    >
      <div class="mind-accessory-popover__header">
        <div class="mind-accessory-popover__title-wrap">
          <FileText v-if="mode === 'note'" :size="14" :stroke-width="2" class="mind-accessory-popover__icon is-note" />
          <ExternalLink v-else :size="14" :stroke-width="2" class="mind-accessory-popover__icon is-link" />
          <span class="mind-accessory-popover__title">{{ mode === 'note' ? '节点备注' : '节点超链接' }}</span>
          <span v-if="nodeTitle" class="mind-accessory-popover__node-name" :title="nodeTitle">{{ nodeTitle }}</span>
        </div>
        <button
          type="button"
          class="mind-accessory-popover__close"
          aria-label="关闭弹窗"
          @click="emit('close')"
        >
          <X :size="14" :stroke-width="2" />
        </button>
      </div>

      <template v-if="mode === 'note'">
        <textarea
          ref="noteTextareaRef"
          v-model="draftNote"
          class="mind-accessory-popover__textarea"
          placeholder="输入测试账号、SQL、接口入参或详细预期结果…"
          rows="6"
          spellcheck="false"
        />
        <div class="mind-accessory-popover__footer">
          <button
            v-if="hasInitialValue"
            type="button"
            class="mind-accessory-popover__btn mind-accessory-popover__btn--danger"
            @click="handleClear"
          >
            <Trash2 :size="13" :stroke-width="1.9" />
            <span>清空</span>
          </button>
          <span v-else class="mind-accessory-popover__hint">{{ saveHintText }}</span>
          <div class="mind-accessory-popover__actions">
            <button type="button" class="mind-accessory-popover__btn" @click="emit('close')">取消</button>
            <button
              type="button"
              class="mind-accessory-popover__btn mind-accessory-popover__btn--primary"
              @click="handleSave"
            >
              保存
            </button>
          </div>
        </div>
      </template>

      <template v-else>
        <div class="mind-accessory-popover__link-body">
          <input
            ref="linkInputRef"
            v-model="draftLink"
            type="url"
            class="mind-accessory-popover__input"
            placeholder="https://example.com/prd 或 Jira/文档链接"
            spellcheck="false"
            @keydown.enter.prevent="handleSave"
          />
          <div v-if="linkError" class="mind-accessory-popover__error">{{ linkError }}</div>
        </div>
        <div class="mind-accessory-popover__footer">
          <div class="mind-accessory-popover__left-actions">
            <button
              v-if="hasInitialValue"
              type="button"
              class="mind-accessory-popover__btn mind-accessory-popover__btn--danger"
              @click="handleClear"
            >
              <Trash2 :size="13" :stroke-width="1.9" />
              <span>移除</span>
            </button>
            <button
              v-if="normalizedPreviewUrl"
              type="button"
              class="mind-accessory-popover__btn"
              @click="emit('openExternal', normalizedPreviewUrl)"
            >
              <ExternalLink :size="13" :stroke-width="1.9" />
              <span>打开</span>
            </button>
          </div>
          <div class="mind-accessory-popover__actions">
            <button type="button" class="mind-accessory-popover__btn" @click="emit('close')">取消</button>
            <button
              type="button"
              class="mind-accessory-popover__btn mind-accessory-popover__btn--primary"
              @click="handleSave"
            >
              保存
            </button>
          </div>
        </div>
      </template>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch, type CSSProperties } from 'vue';
import { ExternalLink, FileText, Trash2, X } from '@/components/icons/lucide';
import { normalizeNodeHref } from '@/mind/core/nodeContent';

const props = defineProps<{
  visible: boolean;
  mode: 'note' | 'link';
  nodeTitle: string;
  initialValue: string;
  anchorX: number;
  anchorY: number;
}>();

const emit = defineEmits<{
  save: [value: string];
  clear: [];
  close: [];
  openExternal: [url: string];
}>();

const popoverRef = ref<HTMLDivElement | null>(null);
const noteTextareaRef = ref<HTMLTextAreaElement | null>(null);
const linkInputRef = ref<HTMLInputElement | null>(null);
const draftNote = ref('');
const draftLink = ref('');
const linkError = ref('');

const isMac = typeof navigator !== 'undefined' && /mac/i.test(navigator.platform || navigator.userAgent || '');
const saveHintText = computed(() => (isMac ? '⌘ + Enter 保存 · Esc 取消' : 'Ctrl + Enter 保存 · Esc 取消'));
const hasInitialValue = computed(() => props.initialValue.trim().length > 0);
const normalizedPreviewUrl = computed(() => normalizeNodeHref(draftLink.value));

const popoverStyle = computed<CSSProperties>(() => {
  const width = props.mode === 'note' ? 348 : 368;
  const estHeight = props.mode === 'note' ? 248 : 146;
  const margin = 12;
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const left = Math.max(margin, Math.min(props.anchorX, vw - width - margin));
  const top = Math.max(margin, Math.min(props.anchorY, vh - estHeight - margin));
  return {
    left: `${left}px`,
    top: `${top}px`,
    width: `${width}px`,
  };
});

watch(
  () => [props.visible, props.mode, props.initialValue] as const,
  async ([visible, mode, initialValue]) => {
    if (!visible) return;
    linkError.value = '';
    if (mode === 'note') {
      draftNote.value = initialValue;
      await nextTick();
      noteTextareaRef.value?.focus();
      const len = draftNote.value.length;
      noteTextareaRef.value?.setSelectionRange(len, len);
    } else {
      draftLink.value = initialValue;
      await nextTick();
      linkInputRef.value?.focus();
      linkInputRef.value?.select();
    }
  },
  { immediate: true }
);

function handleSave() {
  if (props.mode === 'note') {
    emit('save', draftNote.value);
    return;
  }
  const raw = draftLink.value.trim();
  if (!raw) {
    emit('clear');
    return;
  }
  const normalized = normalizeNodeHref(raw);
  if (!normalized) {
    linkError.value = '仅支持 http://、https:// 或 mailto: 链接';
    return;
  }
  emit('save', normalized);
}

function handleClear() {
  emit('clear');
}

function onKeyDown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    event.preventDefault();
    emit('close');
    return;
  }
  if (props.mode === 'note' && (event.metaKey || event.ctrlKey) && event.key === 'Enter') {
    event.preventDefault();
    handleSave();
  }
}

function onGlobalPointerDown(event: PointerEvent) {
  if (!props.visible) return;
  const target = event.target as Node | null;
  if (popoverRef.value && target && popoverRef.value.contains(target)) return;
  if (props.mode === 'note' && draftNote.value !== props.initialValue) {
    emit('save', draftNote.value);
    return;
  }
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
.mind-accessory-popover {
  position: fixed;
  z-index: 2400;
  border-radius: 13px;
  border: 1px solid rgba(15, 23, 42, 0.12);
  background: rgba(255, 255, 255, 0.94);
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

.mind-accessory-popover__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.mind-accessory-popover__title-wrap {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.mind-accessory-popover__icon {
  flex-shrink: 0;
  &.is-note {
    color: #d97706;
  }
  &.is-link {
    color: #2563eb;
  }
}

.mind-accessory-popover__title {
  font-size: 13px;
  font-weight: 600;
  color: #0f172a;
  flex-shrink: 0;
}

.mind-accessory-popover__node-name {
  font-size: 12px;
  color: #64748b;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.mind-accessory-popover__close {
  width: 24px;
  height: 24px;
  border-radius: 6px;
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

.mind-accessory-popover__textarea {
  width: 100%;
  box-sizing: border-box;
  border-radius: 9px;
  border: 1px solid rgba(15, 23, 42, 0.14);
  background: rgba(248, 250, 252, 0.9);
  padding: 9px 10px;
  font-size: 13px;
  line-height: 1.55;
  color: #0f172a;
  resize: vertical;
  min-height: 118px;
  max-height: 300px;
  font-family: -apple-system, BlinkMacSystemFont, 'PingFang SC', 'Microsoft YaHei', sans-serif;
  outline: none;
  &:focus {
    border-color: #2563eb;
    background: #ffffff;
    box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.12);
  }
}

.mind-accessory-popover__link-body {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.mind-accessory-popover__input {
  width: 100%;
  box-sizing: border-box;
  height: 34px;
  border-radius: 8px;
  border: 1px solid rgba(15, 23, 42, 0.15);
  background: rgba(248, 250, 252, 0.9);
  padding: 0 10px;
  font-size: 13px;
  color: #0f172a;
  outline: none;
  &:focus {
    border-color: #2563eb;
    background: #ffffff;
    box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.12);
  }
}

.mind-accessory-popover__error {
  font-size: 12px;
  color: #dc2626;
}

.mind-accessory-popover__footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.mind-accessory-popover__left-actions,
.mind-accessory-popover__actions {
  display: flex;
  align-items: center;
  gap: 6px;
}

.mind-accessory-popover__hint {
  font-size: 11.5px;
  color: #94a3b8;
}

.mind-accessory-popover__btn {
  height: 28px;
  padding: 0 10px;
  border-radius: 7px;
  border: 1px solid rgba(15, 23, 42, 0.12);
  background: #ffffff;
  color: #334155;
  font-size: 12px;
  font-weight: 500;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  cursor: pointer;
  &:hover {
    background: #f1f5f9;
    color: #0f172a;
  }
  &--primary {
    border-color: #0f172a;
    background: #0f172a;
    color: #ffffff;
    &:hover {
      background: #1e293b;
      color: #ffffff;
    }
  }
  &--danger {
    border-color: rgba(220, 38, 38, 0.22);
    background: rgba(254, 242, 242, 0.9);
    color: #dc2626;
    &:hover {
      background: #fee2e2;
      color: #b91c1c;
    }
  }
}
</style>
