<template>
  <Teleport to="body">
    <transition name="mind-image-preview-fade">
      <div
        v-if="visible"
        class="mind-image-preview-overlay"
        @click="emit('close')"
      >
        <div class="mind-image-preview-shell" @click.stop>
          <button
            class="mind-image-preview-close"
            type="button"
            aria-label="关闭图片预览"
            @click="emit('close')"
          >
            ×
          </button>
          <img
            class="mind-image-preview-image"
            :src="src"
            :alt="title || '图片预览'"
          />
          <div v-if="title" class="mind-image-preview-caption">
            {{ title }}
          </div>
        </div>
      </div>
    </transition>
  </Teleport>
</template>

<script setup lang="ts">
defineProps<{
  visible: boolean;
  src: string;
  title?: string;
}>();

const emit = defineEmits<{
  close: [];
}>();
</script>

<style scoped lang="scss">
.mind-image-preview-overlay {
  position: fixed;
  inset: 0;
  z-index: 3100;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 32px;
  background: rgba(2, 6, 23, 0.72);
  backdrop-filter: blur(10px) saturate(1.04);
  -webkit-backdrop-filter: blur(10px) saturate(1.04);
}

.mind-image-preview-shell {
  position: relative;
  max-width: min(92vw, 1400px);
  max-height: min(90vh, 980px);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
}

.mind-image-preview-close {
  position: absolute;
  top: -10px;
  right: -10px;
  width: 34px;
  height: 34px;
  border: 1px solid rgba(255, 255, 255, 0.18);
  border-radius: 999px;
  background: rgba(15, 23, 42, 0.72);
  color: #ffffff;
  font-size: 22px;
  line-height: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  box-shadow: 0 10px 28px rgba(15, 23, 42, 0.22);
}

.mind-image-preview-image {
  display: block;
  max-width: min(92vw, 1400px);
  max-height: min(84vh, 920px);
  object-fit: contain;
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.96);
  box-shadow:
    0 24px 60px rgba(15, 23, 42, 0.3),
    inset 0 1px 0 rgba(255, 255, 255, 0.8);
}

.mind-image-preview-caption {
  max-width: min(80vw, 960px);
  padding: 8px 14px;
  border-radius: 999px;
  background: rgba(15, 23, 42, 0.58);
  color: rgba(255, 255, 255, 0.92);
  font-size: 12px;
  line-height: 1.4;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.mind-image-preview-fade-enter-active,
.mind-image-preview-fade-leave-active {
  transition: opacity 0.18s ease;
}

.mind-image-preview-fade-enter-active .mind-image-preview-shell,
.mind-image-preview-fade-leave-active .mind-image-preview-shell {
  transition:
    transform 0.2s ease,
    opacity 0.2s ease;
}

.mind-image-preview-fade-enter-from,
.mind-image-preview-fade-leave-to {
  opacity: 0;
}

.mind-image-preview-fade-enter-from .mind-image-preview-shell,
.mind-image-preview-fade-leave-to .mind-image-preview-shell {
  opacity: 0;
  transform: translateY(8px) scale(0.985);
}
</style>
