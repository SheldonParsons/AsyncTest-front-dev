<template>
  <button
    type="button"
    role="switch"
    class="vb-switch"
    :class="[`is-${tone}`, { 'is-checked': modelValue, 'is-disabled': disabled }]"
    :aria-checked="modelValue"
    :aria-label="ariaLabel"
    :disabled="disabled"
    @click="toggle"
  >
    <span class="vb-switch-thumb" />
  </button>
</template>

<script setup lang="ts">
const props = withDefaults(
  defineProps<{
    modelValue: boolean
    disabled?: boolean
    ariaLabel?: string
    tone?: 'blue' | 'emerald'
  }>(),
  {
    disabled: false,
    ariaLabel: '开关切换',
    tone: 'blue',
  },
)

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  change: [value: boolean]
}>()

function toggle() {
  if (props.disabled) return
  const next = !props.modelValue
  emit('update:modelValue', next)
  emit('change', next)
}
</script>

<style scoped lang="scss">
.vb-switch {
  position: relative;
  width: 40px;
  height: 24px;
  padding: 2px;
  border: 0;
  border-radius: 980px;
  background: rgba(0, 0, 0, 0.16);
  cursor: pointer;
  flex-shrink: 0;
  transition: background-color 0.2s cubic-bezier(0.22, 1, 0.36, 1);

  &:focus-visible {
    outline: 2px solid #0071e3;
    outline-offset: 2px;
  }

  &.is-checked.is-blue {
    background: #0071e3;
  }

  &.is-checked.is-emerald {
    background: #10b981;
  }

  &.is-disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
}

.vb-switch-thumb {
  display: block;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: #ffffff;
  box-shadow: 0 2px 5px rgba(0, 0, 0, 0.2);
  transform: translateX(0);
  transition: transform 0.2s cubic-bezier(0.22, 1, 0.36, 1);
}

.vb-switch.is-checked .vb-switch-thumb {
  transform: translateX(16px);
}
</style>
