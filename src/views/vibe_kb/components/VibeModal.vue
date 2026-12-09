<template>
  <Teleport to="body">
    <Transition name="vb-modal">
      <div
        v-if="open"
        class="vb-modal-backdrop"
        @click.self="closeOnBackdrop && emit('close')"
      >
        <section
          class="vb-modal-card"
          :style="{ width: width }"
          role="dialog"
          aria-modal="true"
          :aria-label="title"
        >
          <header class="vb-modal-header">
            <div class="vb-modal-titles">
              <h3 class="vb-modal-title">{{ title }}</h3>
              <p v-if="subtitle" class="vb-modal-sub">{{ subtitle }}</p>
            </div>
            <button
              type="button"
              class="vb-modal-close"
              aria-label="关闭弹窗"
              @click="emit('close')"
            >
              <X :size="16" :stroke-width="2" />
            </button>
          </header>

          <div class="vb-modal-body">
            <slot />
          </div>

          <footer v-if="$slots.footer" class="vb-modal-footer">
            <slot name="footer" />
          </footer>
        </section>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted } from 'vue'
import { X } from '@/components/icons/lucide'

const props = withDefaults(
  defineProps<{
    open: boolean
    title: string
    subtitle?: string
    width?: string
    closeOnBackdrop?: boolean
  }>(),
  {
    subtitle: '',
    width: '500px',
    closeOnBackdrop: true,
  },
)

const emit = defineEmits<{
  close: []
}>()

function onKeydown(ev: KeyboardEvent) {
  if (ev.key === 'Escape' && props.open) {
    emit('close')
  }
}

onMounted(() => document.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => document.removeEventListener('keydown', onKeydown))
</script>

<style lang="scss">
.vb-modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 2500;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: rgba(0, 0, 0, 0.38);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
}

.vb-modal-card {
  max-width: calc(100vw - 40px);
  max-height: calc(100vh - 48px);
  display: flex;
  flex-direction: column;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.96);
  backdrop-filter: saturate(180%) blur(24px);
  -webkit-backdrop-filter: saturate(180%) blur(24px);
  box-shadow: 3px 5px 30px 0px rgba(0, 0, 0, 0.22);
  border: 1px solid rgba(0, 0, 0, 0.08);
  overflow: hidden;
  font-family: "SF Pro Text", -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif;
  color: #1d1d1f;
}

.vb-modal-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 18px 20px 14px;
  border-bottom: 1px solid rgba(0, 0, 0, 0.06);
}

.vb-modal-titles {
  min-width: 0;
}

.vb-modal-title {
  margin: 0;
  font-family: "SF Pro Display", -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif;
  font-size: 18px;
  font-weight: 600;
  letter-spacing: -0.22px;
  line-height: 1.25;
  color: #1d1d1f;
}

.vb-modal-sub {
  margin: 4px 0 0;
  font-size: 12.5px;
  color: rgba(0, 0, 0, 0.56);
  line-height: 1.45;
}

.vb-modal-close {
  width: 30px;
  height: 30px;
  border-radius: 8px;
  border: 0;
  background: transparent;
  color: rgba(0, 0, 0, 0.48);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  flex-shrink: 0;

  &:hover {
    background: rgba(0, 0, 0, 0.06);
    color: #1d1d1f;
  }
}

.vb-modal-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 16px 20px;
}

.vb-modal-footer {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  padding: 12px 20px 16px;
  background: #fafafc;
  border-top: 1px solid rgba(0, 0, 0, 0.06);
}

.vb-modal-enter-active,
.vb-modal-leave-active {
  transition: opacity 0.16s ease;

  .vb-modal-card {
    transition: transform 0.2s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.16s ease;
  }
}

.vb-modal-enter-from,
.vb-modal-leave-to {
  opacity: 0;

  .vb-modal-card {
    transform: scale(0.96) translateY(6px);
    opacity: 0;
  }
}
</style>
