<template>
  <div ref="rootRef" class="vb-select" :class="[`is-${size}`, `is-${variant}`, { 'is-open': open, 'is-disabled': disabled }]">
    <label v-if="label" class="vb-select-label">{{ label }}</label>
    <button
      ref="triggerRef"
      type="button"
      class="vb-select-trigger"
      :disabled="disabled"
      :aria-label="ariaLabel || label || placeholder"
      aria-haspopup="listbox"
      :aria-expanded="open"
      @click="toggle"
      @keydown="onTriggerKeydown"
    >
      <span v-if="$slots.prefix" class="vb-select-prefix">
        <slot name="prefix" />
      </span>
      <span class="vb-select-value" :class="{ 'is-placeholder': !selectedOption }">
        {{ selectedOption ? selectedOption.label : placeholder }}
      </span>
      <span v-if="selectedOption?.badge" class="vb-select-badge vb-mono">{{ selectedOption.badge }}</span>
      <ChevronDown class="vb-select-caret" :size="14" :stroke-width="2" />
    </button>

    <Teleport to="body">
      <Transition name="vb-pop">
        <div
          v-if="open"
          ref="popoverRef"
          class="vb-select-popover"
          :class="[`is-${variant}`]"
          :style="popoverStyle"
          role="listbox"
          @keydown="onPopoverKeydown"
        >
          <div v-if="searchable" class="vb-select-search">
            <Search class="vb-select-search-ico" :size="13" :stroke-width="2" />
            <input
              ref="searchInputRef"
              v-model="keyword"
              type="text"
              class="vb-select-search-input"
              :placeholder="searchPlaceholder"
              aria-label="筛选选项"
              @keydown.stop="onPopoverKeydown"
            />
            <button
              v-if="keyword"
              type="button"
              class="vb-select-search-clear"
              aria-label="清空筛选"
              @click="keyword = ''"
            >
              <X :size="12" :stroke-width="2" />
            </button>
          </div>

          <div class="vb-select-list">
            <div v-if="!filteredOptions.length" class="vb-select-empty">{{ emptyText }}</div>
            <button
              v-for="(opt, idx) in filteredOptions"
              :key="String(opt.value)"
              type="button"
              role="option"
              class="vb-select-option"
              :class="{
                'is-selected': isSelected(opt.value),
                'is-highlighted': idx === highlightedIndex,
                'is-disabled': opt.disabled,
              }"
              :aria-selected="isSelected(opt.value)"
              :disabled="opt.disabled"
              @mouseenter="highlightedIndex = idx"
              @click="selectOption(opt)"
            >
              <span class="vb-select-opt-main">
                <span class="vb-select-opt-label">{{ opt.label }}</span>
                <span v-if="opt.sublabel" class="vb-select-opt-sub">{{ opt.sublabel }}</span>
              </span>
              <span v-if="opt.badge" class="vb-select-opt-badge vb-mono">{{ opt.badge }}</span>
              <Check v-if="isSelected(opt.value)" class="vb-select-opt-check" :size="14" :stroke-width="2.4" />
            </button>
          </div>
        </div>
      </Transition>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { Check, ChevronDown, Search, X } from '@/components/icons/lucide'

export interface VibeSelectOption<T = string | number> {
  value: T
  label: string
  sublabel?: string
  badge?: string
  disabled?: boolean
}

const props = withDefaults(
  defineProps<{
    modelValue: string | number | null | undefined
    options: VibeSelectOption<any>[]
    placeholder?: string
    label?: string
    ariaLabel?: string
    searchable?: boolean
    searchPlaceholder?: string
    emptyText?: string
    disabled?: boolean
    size?: 'sm' | 'md'
    variant?: 'light' | 'dark'
    minPopoverWidth?: number
  }>(),
  {
    placeholder: '请选择',
    label: '',
    ariaLabel: '',
    searchable: false,
    searchPlaceholder: '搜索…',
    emptyText: '无匹配选项',
    disabled: false,
    size: 'md',
    variant: 'light',
    minPopoverWidth: 180,
  },
)

const emit = defineEmits<{
  'update:modelValue': [value: any]
  change: [value: any]
}>()

const rootRef = ref<HTMLElement | null>(null)
const triggerRef = ref<HTMLButtonElement | null>(null)
const popoverRef = ref<HTMLElement | null>(null)
const searchInputRef = ref<HTMLInputElement | null>(null)
const open = ref(false)
const keyword = ref('')
const highlightedIndex = ref(0)
const popoverStyle = ref<Record<string, string>>({})

const selectedOption = computed(() =>
  props.options.find((o) => o.value === props.modelValue) || null,
)

const filteredOptions = computed(() => {
  const q = keyword.value.trim().toLowerCase()
  if (!q) return props.options
  return props.options.filter(
    (o) =>
      o.label.toLowerCase().includes(q)
      || (o.sublabel && o.sublabel.toLowerCase().includes(q))
      || (o.badge && o.badge.toLowerCase().includes(q)),
  )
})

function isSelected(val: any): boolean {
  return val === props.modelValue
}

function updatePosition() {
  const el = triggerRef.value
  if (!el) return
  const rect = el.getBoundingClientRect()
  const width = Math.max(rect.width, props.minPopoverWidth)
  const spaceBelow = window.innerHeight - rect.bottom - 12
  const estHeight = Math.min(310, filteredOptions.value.length * 38 + (props.searchable ? 46 : 14))
  const openUp = spaceBelow < Math.min(estHeight, 220) && rect.top > spaceBelow
  let left = rect.left
  if (left + width > window.innerWidth - 10) {
    left = Math.max(10, window.innerWidth - width - 10)
  }
  popoverStyle.value = openUp
    ? {
        position: 'fixed',
        left: `${Math.round(left)}px`,
        bottom: `${Math.round(window.innerHeight - rect.top + 6)}px`,
        width: `${Math.round(width)}px`,
        zIndex: '2600',
      }
    : {
        position: 'fixed',
        left: `${Math.round(left)}px`,
        top: `${Math.round(rect.bottom + 6)}px`,
        width: `${Math.round(width)}px`,
        zIndex: '2600',
      }
}

async function openMenu() {
  if (props.disabled) return
  open.value = true
  keyword.value = ''
  const curIdx = props.options.findIndex((o) => o.value === props.modelValue)
  highlightedIndex.value = curIdx >= 0 ? curIdx : 0
  await nextTick()
  updatePosition()
  if (props.searchable) {
    searchInputRef.value?.focus()
  }
}

function closeMenu() {
  open.value = false
  keyword.value = ''
}

function toggle() {
  if (open.value) closeMenu()
  else void openMenu()
}

function selectOption(opt: VibeSelectOption<any>) {
  if (opt.disabled) return
  emit('update:modelValue', opt.value)
  emit('change', opt.value)
  closeMenu()
  triggerRef.value?.focus()
}

function onTriggerKeydown(ev: KeyboardEvent) {
  if (ev.key === 'Enter' || ev.key === ' ' || ev.key === 'ArrowDown') {
    ev.preventDefault()
    if (!open.value) void openMenu()
  } else if (ev.key === 'Escape' && open.value) {
    ev.preventDefault()
    closeMenu()
  }
}

function onPopoverKeydown(ev: KeyboardEvent) {
  const list = filteredOptions.value
  if (ev.key === 'Escape') {
    ev.preventDefault()
    closeMenu()
    triggerRef.value?.focus()
    return
  }
  if (!list.length) return
  if (ev.key === 'ArrowDown') {
    ev.preventDefault()
    highlightedIndex.value = (highlightedIndex.value + 1) % list.length
  } else if (ev.key === 'ArrowUp') {
    ev.preventDefault()
    highlightedIndex.value = (highlightedIndex.value - 1 + list.length) % list.length
  } else if (ev.key === 'Enter') {
    ev.preventDefault()
    const target = list[highlightedIndex.value]
    if (target) selectOption(target)
  }
}

function onDocMouseDown(ev: MouseEvent) {
  if (!open.value) return
  const target = ev.target as Node | null
  if (!target) return
  if (rootRef.value?.contains(target) || popoverRef.value?.contains(target)) return
  closeMenu()
}

function onViewportChange() {
  if (open.value) updatePosition()
}

watch(filteredOptions, () => {
  if (highlightedIndex.value >= filteredOptions.value.length) {
    highlightedIndex.value = 0
  }
})

onMounted(() => {
  document.addEventListener('mousedown', onDocMouseDown)
  window.addEventListener('resize', onViewportChange)
  window.addEventListener('scroll', onViewportChange, true)
})

onBeforeUnmount(() => {
  document.removeEventListener('mousedown', onDocMouseDown)
  window.removeEventListener('resize', onViewportChange)
  window.removeEventListener('scroll', onViewportChange, true)
})
</script>

<style scoped lang="scss">
.vb-select {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
}

.vb-select-label {
  font-size: 12px;
  font-weight: 600;
  color: rgba(0, 0, 0, 0.72);
  letter-spacing: -0.12px;
}

.vb-select-trigger {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  min-width: 0;
  height: 36px;
  padding: 0 11px;
  border-radius: 11px;
  border: 1px solid rgba(0, 0, 0, 0.11);
  background: #fafafc;
  color: #1d1d1f;
  font-family: "SF Pro Text", -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif;
  font-size: 13px;
  font-weight: 500;
  letter-spacing: -0.15px;
  cursor: pointer;
  text-align: left;
  transition: background-color 0.15s ease, border-color 0.15s ease, box-shadow 0.15s ease;

  &:hover:not(:disabled) {
    background: #ffffff;
    border-color: rgba(0, 0, 0, 0.2);
  }

  &:focus-visible {
    outline: none;
    background: #ffffff;
    border-color: #0071e3;
    box-shadow: 0 0 0 3.5px rgba(0, 113, 227, 0.16);
  }

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
}

.vb-select.is-sm .vb-select-trigger {
  height: 31px;
  padding: 0 10px;
  border-radius: 9px;
  font-size: 12.5px;
}

.vb-select.is-open .vb-select-trigger {
  background: #ffffff;
  border-color: #0071e3;
  box-shadow: 0 0 0 3.5px rgba(0, 113, 227, 0.16);
}

.vb-select.is-dark .vb-select-trigger {
  background: rgba(255, 255, 255, 0.1);
  border-color: rgba(255, 255, 255, 0.14);
  color: #ffffff;

  &:hover:not(:disabled) {
    background: rgba(255, 255, 255, 0.16);
    border-color: rgba(255, 255, 255, 0.24);
  }
}

.vb-select.is-dark.is-open .vb-select-trigger {
  background: rgba(255, 255, 255, 0.18);
  border-color: #2997ff;
  box-shadow: 0 0 0 3px rgba(41, 151, 255, 0.25);
}

.vb-select-prefix {
  display: inline-flex;
  align-items: center;
  color: rgba(0, 0, 0, 0.52);
  flex-shrink: 0;
}

.vb-select.is-dark .vb-select-prefix {
  color: rgba(255, 255, 255, 0.72);
}

.vb-select-value {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;

  &.is-placeholder {
    color: rgba(0, 0, 0, 0.42);
    font-weight: 400;
  }
}

.vb-select.is-dark .vb-select-value.is-placeholder {
  color: rgba(255, 255, 255, 0.55);
}

.vb-select-badge {
  font-size: 11px;
  padding: 1px 6px;
  border-radius: 980px;
  background: rgba(0, 0, 0, 0.06);
  color: rgba(0, 0, 0, 0.62);
  flex-shrink: 0;
}

.vb-select.is-dark .vb-select-badge {
  background: rgba(255, 255, 255, 0.14);
  color: rgba(255, 255, 255, 0.85);
}

.vb-select-caret {
  color: rgba(0, 0, 0, 0.46);
  flex-shrink: 0;
  transition: transform 0.18s cubic-bezier(0.22, 1, 0.36, 1);
}

.vb-select.is-dark .vb-select-caret {
  color: rgba(255, 255, 255, 0.7);
}

.vb-select.is-open .vb-select-caret {
  transform: rotate(180deg);
}
</style>

<style lang="scss">
.vb-select-popover {
  border-radius: 12px;
  padding: 5px;
  background: rgba(255, 255, 255, 0.94);
  backdrop-filter: saturate(180%) blur(24px);
  -webkit-backdrop-filter: saturate(180%) blur(24px);
  border: 1px solid rgba(0, 0, 0, 0.09);
  box-shadow: 0 16px 40px rgba(0, 0, 0, 0.14), 0 2px 6px rgba(0, 0, 0, 0.06);
  font-family: "SF Pro Text", -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif;

  &.is-dark {
    background: rgba(34, 34, 38, 0.94);
    border-color: rgba(255, 255, 255, 0.14);
    box-shadow: 0 18px 44px rgba(0, 0, 0, 0.42);
    color: #ffffff;
  }
}

.vb-select-search {
  position: relative;
  display: flex;
  align-items: center;
  margin-bottom: 5px;
  padding: 0 2px;
}

.vb-select-search-ico {
  position: absolute;
  left: 11px;
  color: rgba(0, 0, 0, 0.42);
  pointer-events: none;
}

.vb-select-popover.is-dark .vb-select-search-ico {
  color: rgba(255, 255, 255, 0.5);
}

.vb-select-search-input {
  width: 100%;
  height: 30px;
  padding: 0 26px 0 28px;
  border-radius: 8px;
  border: 1px solid rgba(0, 0, 0, 0.09);
  background: #f5f5f7;
  color: #1d1d1f;
  font-size: 12.5px;

  &:focus {
    outline: none;
    background: #ffffff;
    border-color: #0071e3;
  }
}

.vb-select-popover.is-dark .vb-select-search-input {
  background: rgba(255, 255, 255, 0.1);
  border-color: rgba(255, 255, 255, 0.12);
  color: #ffffff;

  &::placeholder {
    color: rgba(255, 255, 255, 0.45);
  }

  &:focus {
    background: rgba(255, 255, 255, 0.14);
    border-color: #2997ff;
  }
}

.vb-select-search-clear {
  position: absolute;
  right: 8px;
  border: 0;
  background: transparent;
  color: rgba(0, 0, 0, 0.45);
  display: flex;
  padding: 2px;
  cursor: pointer;
}

.vb-select-list {
  max-height: 256px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.vb-select-empty {
  padding: 14px 10px;
  text-align: center;
  font-size: 12px;
  color: rgba(0, 0, 0, 0.45);
}

.vb-select-popover.is-dark .vb-select-empty {
  color: rgba(255, 255, 255, 0.52);
}

.vb-select-option {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 10px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: #1d1d1f;
  font-size: 13px;
  text-align: left;
  cursor: pointer;
  transition: background-color 0.12s ease, color 0.12s ease;

  &.is-highlighted:not(.is-disabled) {
    background: rgba(0, 113, 227, 0.08);
  }

  &.is-selected {
    color: #0071e3;
    font-weight: 600;
    background: rgba(0, 113, 227, 0.08);
  }

  &.is-disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }
}

.vb-select-popover.is-dark .vb-select-option {
  color: rgba(255, 255, 255, 0.9);

  &.is-highlighted:not(.is-disabled) {
    background: rgba(255, 255, 255, 0.1);
  }

  &.is-selected {
    color: #2997ff;
    background: rgba(41, 151, 255, 0.16);
  }
}

.vb-select-opt-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.vb-select-opt-label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.vb-select-opt-sub {
  font-size: 11px;
  color: rgba(0, 0, 0, 0.48);
  font-weight: 400;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.vb-select-popover.is-dark .vb-select-opt-sub {
  color: rgba(255, 255, 255, 0.55);
}

.vb-select-opt-badge {
  font-size: 11px;
  padding: 1px 6px;
  border-radius: 980px;
  background: rgba(0, 0, 0, 0.06);
  color: rgba(0, 0, 0, 0.6);
  flex-shrink: 0;
}

.vb-select-popover.is-dark .vb-select-opt-badge {
  background: rgba(255, 255, 255, 0.12);
  color: rgba(255, 255, 255, 0.8);
}

.vb-select-opt-check {
  color: #0071e3;
  flex-shrink: 0;
}

.vb-select-popover.is-dark .vb-select-opt-check {
  color: #2997ff;
}

.vb-pop-enter-active,
.vb-pop-leave-active {
  transition: opacity 0.14s ease, transform 0.16s cubic-bezier(0.22, 1, 0.36, 1);
}

.vb-pop-enter-from,
.vb-pop-leave-to {
  opacity: 0;
  transform: translateY(-4px) scale(0.985);
}
</style>
