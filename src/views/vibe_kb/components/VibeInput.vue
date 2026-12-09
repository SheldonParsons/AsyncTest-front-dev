<template>
  <div class="vb-field" :class="[`is-${size}`, { 'has-error': Boolean(error), 'is-disabled': disabled }]">
    <div v-if="label || $slots.labelRight" class="vb-field-head">
      <label v-if="label" :for="inputId" class="vb-field-label">
        {{ label }}
        <span v-if="required" class="vb-field-req">*</span>
      </label>
      <slot name="labelRight" />
    </div>

    <div class="vb-input-box" :class="{ 'is-focused': focused }">
      <span v-if="$slots.prefix" class="vb-input-affix">
        <slot name="prefix" />
      </span>

      <input
        :id="inputId"
        ref="inputRef"
        :value="modelValue"
        :type="effectiveType"
        :placeholder="placeholder"
        :disabled="disabled"
        :readonly="readonly"
        :maxlength="maxlength"
        :min="min"
        :max="max"
        :step="step"
        :autocomplete="autocomplete"
        :spellcheck="spellcheck"
        :aria-label="ariaLabel || label || placeholder"
        class="vb-input-native"
        :class="{ 'vb-mono': mono }"
        @input="onInput"
        @focus="focused = true; $emit('focus', $event)"
        @blur="focused = false; $emit('blur', $event)"
        @keydown.enter="$emit('enter', $event)"
      />

      <button
        v-if="clearable && hasValue && !disabled && !readonly"
        type="button"
        class="vb-input-btn"
        aria-label="清空输入"
        @mousedown.prevent
        @click="clear"
      >
        <X :size="13" :stroke-width="2" />
      </button>

      <button
        v-if="type === 'password' && !disabled"
        type="button"
        class="vb-input-btn"
        :aria-label="passwordVisible ? '隐藏密钥' : '显示密钥'"
        @mousedown.prevent
        @click="passwordVisible = !passwordVisible"
      >
        <EyeOff v-if="passwordVisible" :size="14" :stroke-width="1.9" />
        <Eye v-else :size="14" :stroke-width="1.9" />
      </button>

      <span v-if="$slots.suffix" class="vb-input-affix">
        <slot name="suffix" />
      </span>
    </div>

    <p v-if="error" class="vb-field-msg is-error">{{ error }}</p>
    <p v-else-if="hint" class="vb-field-msg">{{ hint }}</p>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { Eye, EyeOff, X } from '@/components/icons/lucide'

const props = withDefaults(
  defineProps<{
    modelValue: string | number | null | undefined
    type?: 'text' | 'password' | 'number' | 'search' | 'url'
    label?: string
    placeholder?: string
    hint?: string
    error?: string
    ariaLabel?: string
    clearable?: boolean
    disabled?: boolean
    readonly?: boolean
    required?: boolean
    mono?: boolean
    size?: 'sm' | 'md'
    maxlength?: number
    min?: number
    max?: number
    step?: number | string
    autocomplete?: string
    spellcheck?: boolean
  }>(),
  {
    type: 'text',
    label: '',
    placeholder: '',
    hint: '',
    error: '',
    ariaLabel: '',
    clearable: false,
    disabled: false,
    readonly: false,
    required: false,
    mono: false,
    size: 'md',
    autocomplete: 'off',
    spellcheck: false,
  },
)

const emit = defineEmits<{
  'update:modelValue': [value: any]
  clear: []
  enter: [ev: KeyboardEvent]
  focus: [ev: FocusEvent]
  blur: [ev: FocusEvent]
}>()

const uid = Math.random().toString(36).slice(2, 9)
const inputId = `vb-in-${uid}`
const inputRef = ref<HTMLInputElement | null>(null)
const focused = ref(false)
const passwordVisible = ref(false)

const effectiveType = computed(() => {
  if (props.type === 'password') return passwordVisible.value ? 'text' : 'password'
  return props.type
})

const hasValue = computed(() => {
  const v = props.modelValue
  return v !== null && v !== undefined && String(v).length > 0
})

function onInput(ev: Event) {
  const raw = (ev.target as HTMLInputElement).value
  if (props.type === 'number') {
    emit('update:modelValue', raw === '' ? '' : Number(raw))
  } else {
    emit('update:modelValue', raw)
  }
}

function clear() {
  emit('update:modelValue', props.type === 'number' ? 0 : '')
  emit('clear')
  inputRef.value?.focus()
}

defineExpose({
  focus: () => inputRef.value?.focus(),
  select: () => inputRef.value?.select(),
})
</script>

<style scoped lang="scss">
.vb-field {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
}

.vb-field-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.vb-field-label {
  font-size: 12px;
  font-weight: 600;
  color: rgba(0, 0, 0, 0.74);
  letter-spacing: -0.12px;
}

.vb-field-req {
  color: #d92d20;
  margin-left: 2px;
}

.vb-input-box {
  display: flex;
  align-items: center;
  gap: 7px;
  height: 36px;
  padding: 0 11px;
  border-radius: 11px;
  border: 1px solid rgba(0, 0, 0, 0.11);
  background: #fafafc;
  transition: background-color 0.15s ease, border-color 0.15s ease, box-shadow 0.15s ease;

  &:hover:not(.is-focused) {
    background: #ffffff;
    border-color: rgba(0, 0, 0, 0.2);
  }

  &.is-focused {
    background: #ffffff;
    border-color: #0071e3;
    box-shadow: 0 0 0 3.5px rgba(0, 113, 227, 0.16);
  }
}

.vb-field.is-sm .vb-input-box {
  height: 31px;
  padding: 0 9px;
  border-radius: 9px;
}

.vb-field.has-error .vb-input-box {
  border-color: #d92d20;
  background: #fffafa;

  &.is-focused {
    box-shadow: 0 0 0 3.5px rgba(217, 45, 32, 0.14);
  }
}

.vb-field.is-disabled .vb-input-box {
  opacity: 0.55;
  cursor: not-allowed;
}

.vb-input-affix {
  display: inline-flex;
  align-items: center;
  color: rgba(0, 0, 0, 0.45);
  flex-shrink: 0;
  font-size: 12px;
}

.vb-input-native {
  flex: 1;
  min-width: 0;
  width: 100%;
  height: 100%;
  border: 0;
  padding: 0;
  background: transparent;
  color: #1d1d1f;
  font-family: "SF Pro Text", -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif;
  font-size: 13px;
  letter-spacing: -0.15px;

  &:focus {
    outline: none;
  }

  &::placeholder {
    color: rgba(0, 0, 0, 0.38);
  }

  &::-webkit-search-cancel-button {
    -webkit-appearance: none;
  }
}

.vb-field.is-sm .vb-input-native {
  font-size: 12.5px;
}

.vb-input-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: rgba(0, 0, 0, 0.42);
  cursor: pointer;
  flex-shrink: 0;
  transition: background-color 0.14s ease, color 0.14s ease;

  &:hover {
    background: rgba(0, 0, 0, 0.06);
    color: #1d1d1f;
  }
}

.vb-field-msg {
  margin: 0;
  font-size: 11.5px;
  line-height: 1.45;
  color: rgba(0, 0, 0, 0.48);

  &.is-error {
    color: #d92d20;
  }
}
</style>
