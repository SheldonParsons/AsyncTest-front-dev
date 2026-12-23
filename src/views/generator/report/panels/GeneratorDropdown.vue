<template>
  <ComboboxRoot
    ref="rootRef"
    :model-value="modelValue"
    :open="open"
    :disabled="disabled"
    :ignore-filter="true"
    :reset-search-term-on-blur="false"
    :reset-search-term-on-select="false"
    open-on-click
    class="report-select-root"
    @update:model-value="selectOption"
    @update:open="onOpen"
  >
    <ComboboxAnchor
      class="report-select-anchor"
      :class="{
        'is-disabled': disabled,
        'has-value': !!modelValue,
        'is-open': open,
      }"
    >
      <ComboboxInput
        ref="inputRef"
        v-bind="$attrs"
        v-model="inputText"
        :display-value="displayValue"
        :placeholder="inputPlaceholder"
        :disabled="disabled"
        class="report-select-input"
        @input="onRawInput"
      />
      <button
        v-if="open && !disabled && inputText"
        type="button"
        class="report-select-clear"
        aria-label="清空搜索"
        @mousedown.prevent
        @click.stop="clearSearch"
      >
        <X :size="14" />
      </button>
      <span v-if="loading" class="report-select-spinner" aria-hidden="true" />
      <ComboboxTrigger
        class="report-select-trigger"
        :disabled="disabled"
        :aria-label="`展开${triggerLabel || placeholder}`"
        ><ChevronDown :size="15"
      /></ComboboxTrigger>
    </ComboboxAnchor>
    <ComboboxPortal>
      <ComboboxContent
        class="report-select-content"
        position="popper"
        :side-offset="6"
        :collision-padding="12"
      >
        <ComboboxViewport class="report-select-viewport">
          <div v-if="loading || loadError" class="report-select-empty" role="status">
            <span v-if="loading" class="report-select-spinner" aria-hidden="true" />
            {{ loading ? "正在重新查询…" : loadError }}
          </div>
          <ComboboxEmpty v-else class="report-select-empty">
            <span class="report-select-empty-mark" aria-hidden="true" />
            {{ options.length ? "没有匹配项，换个关键词试试" : emptyText || "暂无可选项" }}
          </ComboboxEmpty>
          <ComboboxItem
            v-for="option in loading || loadError ? [] : filteredOptions"
            :key="option.value"
            :value="option.value"
            :text-value="option.label"
            class="report-select-item"
          >
            <span class="report-select-item-text">{{ option.label }}</span>
            <ComboboxItemIndicator class="report-select-item-indicator">
              <Check :size="14" />
            </ComboboxItemIndicator>
          </ComboboxItem>
        </ComboboxViewport>
      </ComboboxContent>
    </ComboboxPortal>
  </ComboboxRoot>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from "vue";
import {
  ComboboxRoot,
  ComboboxAnchor,
  ComboboxInput,
  ComboboxTrigger,
  ComboboxPortal,
  ComboboxContent,
  ComboboxViewport,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxItemIndicator,
} from "reka-ui";
import { Check, ChevronDown, X } from "@/components/icons/lucide";
import { filterReportSelectOptions } from "../selectSearch";
import type { ReportSelectOption } from "../types";

defineOptions({ inheritAttrs: false });
const props = defineProps<{
  modelValue: string;
  options: ReportSelectOption[];
  placeholder: string;
  disabled?: boolean;
  loading?: boolean;
  loadError?: string;
  triggerLabel?: string;
  /** 已满足上级条件但确实没有数据时显示的文案。 */
  emptyText?: string;
}>();
const emit = defineEmits<{
  "update:modelValue": [value: string];
  change: [value: string];
  open: [];
}>();
const rootRef = ref<{ highlightFirstItem?: () => void } | null>(null);
const inputRef = ref<{ $el?: HTMLInputElement } | null>(null);
const open = ref(false);
const inputText = ref("");
const searchQuery = ref("");
let openedByInput = false;

const selectedLabel = computed(() => displayValue(props.modelValue));
const inputPlaceholder = computed(() =>
  open.value && selectedLabel.value ? selectedLabel.value : props.placeholder,
);
const filteredOptions = computed(() =>
  filterReportSelectOptions(props.options, open.value ? searchQuery.value : ""),
);

// 旧草稿先恢复 ID，禅道选项稍后返回。关闭态同步显示已选文案；
// 展开态仅在外部切换 modelValue 时重置搜索，避免覆盖用户正在输入的词。
watch(
  [() => props.modelValue, selectedLabel],
  ([value], previous) => {
    if (!open.value || value !== previous?.[0]) {
      searchQuery.value = "";
      inputText.value = selectedLabel.value;
    }
  },
  { immediate: true },
);

watch(inputText, (value) => {
  if (open.value) searchQuery.value = value;
});

watch(
  [filteredOptions, () => props.loading, () => props.loadError],
  async () => {
    if (!open.value || props.loading || props.loadError || !searchQuery.value.trim()) return;
    await nextTick();
    rootRef.value?.highlightFirstItem?.();
  },
);

function displayValue(value: unknown) {
  return (
    props.options.find((option) => option.value === value)?.label ||
    (value ? "已保存的选择，等待加载" : "")
  );
}
function onRawInput() {
  if (!open.value) openedByInput = true;
}
function clearSearch() {
  inputText.value = "";
  searchQuery.value = "";
  inputRef.value?.$el?.focus?.();
}
function selectOption(value: unknown) {
  if (props.loading || props.loadError || typeof value !== "string" || value === props.modelValue) return;
  emit("update:modelValue", value);
  emit("change", value);
}
function onOpen(value: boolean) {
  open.value = value;
  if (value) {
    if (openedByInput) {
      openedByInput = false;
      searchQuery.value = inputText.value;
    } else {
      searchQuery.value = "";
      inputText.value = "";
    }
    emit("open");
  } else {
    openedByInput = false;
    searchQuery.value = "";
    inputText.value = selectedLabel.value;
  }
}
</script>

<style lang="scss">
/* ComboboxRoot 没有自己的盒子，若不显式撑满，它会按内容宽度收缩，
   导致下拉框比同列的输入框窄、长文案被截断。 */
.report-select-root {
  display: block;
  width: 100%;
  min-width: 0;
}
/* 锚点与 ReportField 的 input 共用同一套高度 / 边框 / 圆角 / 聚焦环，
   因此下拉与文本框混排在同一列时，上下边缘必然重合。 */
.report-select-anchor {
  position: relative;
  display: flex;
  align-items: center;
  width: 100%;
  min-width: 0;
  height: 40px;
  background: #ffffff;
  border: 1px solid #dcdcdc;
  border-radius: 8px;
  transition:
    border-color 0.16s ease,
    box-shadow 0.2s ease,
    background 0.16s ease;
}
/* 与 ReportField 的输入框同规则：hover 与 focus 各只画一条边界，
   都贴在框上，不外扩。 */
.report-select-anchor:hover:not(.is-disabled):not(:focus-within) {
  border-color: #b4b4b4;
}
.report-select-anchor:focus-within,
.report-select-anchor:has(.report-select-trigger[data-state="open"]) {
  border-color: #171717;
  box-shadow: inset 0 0 0 0.5px #171717;
}
.report-select-anchor.is-disabled {
  background: #f6f6f6;
  border-color: #e6e6e6;
}
.report-select-anchor.is-disabled .report-select-input {
  color: #a0a0a0;
}
.report-select-input {
  flex: 1;
  min-width: 0;
  width: 100%;
  height: 100%;
  padding: 0 12px !important;
  font-family: inherit;
  font-size: 13px;
  color: #171717;
  background: transparent !important;
  border: 0 !important;
  box-shadow: none !important;
  outline: none;
}
.report-select-input::placeholder {
  color: #adadad;
}
.report-select-anchor.is-open.has-value .report-select-input::placeholder {
  color: #8a8a8a;
}
.report-select-clear {
  flex-shrink: 0;
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  margin-right: 2px;
  padding: 0;
  color: #8a8a8a;
  background: transparent;
  border: 0;
  border-radius: 5px;
  cursor: pointer;
  transition:
    color 0.14s ease,
    background 0.14s ease;
}
.report-select-clear:hover {
  color: #171717;
  background: #f4f4f4;
}
.report-select-spinner {
  flex-shrink: 0;
  width: 13px;
  height: 13px;
  margin-right: 2px;
  border: 1.5px solid #dcdcdc;
  border-top-color: #6b6b6b;
  border-radius: 50%;
  animation: report-select-spin 0.7s linear infinite;
}
.report-select-trigger {
  flex-shrink: 0;
  display: grid;
  place-items: center;
  width: 32px;
  height: 100%;
  color: #8a8a8a;
  background: none;
  border: 0;
  cursor: pointer;
  transition:
    color 0.16s ease,
    transform 0.24s cubic-bezier(0.22, 1, 0.36, 1);
}
.report-select-anchor:hover:not(.is-disabled) .report-select-trigger {
  color: #171717;
}
.report-select-anchor:has(.report-select-trigger[data-state="open"]) .report-select-trigger {
  color: #171717;
  transform: rotate(180deg);
}
.report-select-content {
  z-index: 12000;
  width: var(--reka-combobox-trigger-width);
  max-height: min(300px, var(--reka-combobox-content-available-height));
  overflow: hidden;
  background: #ffffff;
  border: 1px solid #e6e6e6;
  border-radius: 10px;
  box-shadow:
    0 1px 2px rgb(16 16 16 / 4%),
    0 10px 32px rgb(16 16 16 / 12%);
  font-family: inherit;
  transform-origin: var(--reka-combobox-content-transform-origin);
}
.report-select-content[data-state="open"] {
  animation: report-select-in 0.17s cubic-bezier(0.22, 1, 0.36, 1);
}
.report-select-content[data-state="closed"] {
  animation: report-select-out 0.12s ease-in forwards;
}
@keyframes report-select-in {
  from {
    opacity: 0;
    transform: scale(0.97) translateY(-3px);
  }
  to {
    opacity: 1;
    transform: scale(1) translateY(0);
  }
}
@keyframes report-select-out {
  from {
    opacity: 1;
  }
  to {
    opacity: 0;
  }
}
@media (prefers-reduced-motion: reduce) {
  .report-select-content[data-state="open"],
  .report-select-content[data-state="closed"] {
    animation: none;
  }
}
.report-select-viewport {
  padding: 5px;
  max-height: inherit;
  overflow-y: auto;
  scrollbar-width: thin;
  scrollbar-color: #d4d4d4 transparent;
}
.report-select-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 8px 10px;
  font-size: 13px;
  line-height: 1.45;
  color: #3d3d3d;
  border-radius: 6px;
  cursor: pointer;
  outline: none;
  transition: background 0.12s ease;
}
.report-select-item-text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.report-select-item[data-highlighted] {
  background: #f4f4f4;
  color: #171717;
}
.report-select-item[data-state="checked"] {
  color: #171717;
  font-weight: 600;
}
.report-select-item-indicator {
  flex-shrink: 0;
  color: #171717;
}
.report-select-item-indicator:empty {
  display: none;
}
.report-select-empty {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 14px 10px;
  color: #969696;
  font-size: 12px;
  line-height: 1.5;
}
.report-select-empty-mark {
  flex-shrink: 0;
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: #cfcfcf;
}
@keyframes report-select-spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
