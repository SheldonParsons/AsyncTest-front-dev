<template>
  <Teleport to="body">
    <transition name="mind-close-dialog-fade">
      <div
        v-if="visible"
        class="mind-close-dialog-overlay"
        @click="emit('cancel')"
      >
        <div class="mind-close-dialog" @click.stop>
          <div class="mind-close-dialog-ornament" aria-hidden="true"></div>
          <div class="mind-close-dialog-brand">
            <div class="mind-close-dialog-logo-shell">
              <img class="mind-close-dialog-logo" :src="logoSrc" alt="" />
            </div>
            <div class="mind-close-dialog-copy">
              <p class="mind-close-dialog-title">你需要保存当前修改吗？</p>
              <p class="mind-close-dialog-subtitle">如果不保存，你当前所有做的修改将会丢失</p>
            </div>
          </div>
          <div class="mind-close-dialog-actions">
            <button
              class="mind-close-dialog-button mind-close-dialog-button--save"
              type="button"
              :disabled="submitting"
              @click="emit('save')"
            >
              {{ submitting ? '保存中...' : '保存' }}
            </button>
            <button
              class="mind-close-dialog-button mind-close-dialog-button--ghost"
              type="button"
              :disabled="submitting"
              @click="emit('discard')"
            >
              不保存
            </button>
            <button
              class="mind-close-dialog-button mind-close-dialog-button--neutral"
              type="button"
              :disabled="submitting"
              @click="emit('cancel')"
            >
              取消
            </button>
          </div>
        </div>
      </div>
    </transition>
  </Teleport>
</template>

<script setup lang="ts">
defineProps<{
  visible: boolean;
  submitting: boolean;
  logoSrc: string;
}>();

const emit = defineEmits<{
  save: [];
  discard: [];
  cancel: [];
}>();
</script>

<style scoped lang="scss">
.mind-close-dialog-overlay {
  position: fixed;
  inset: 0;
  z-index: 3000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background:
    radial-gradient(circle at top, rgba(34, 197, 94, 0.1), transparent 32%),
    rgba(15, 23, 42, 0.32);
  backdrop-filter: blur(10px) saturate(1.08);
  -webkit-backdrop-filter: blur(10px) saturate(1.08);
}

.mind-close-dialog {
  position: relative;
  width: min(460px, calc(100vw - 32px));
  overflow: hidden;
  border-radius: 24px;
  padding: 24px;
  background:
    linear-gradient(180deg, rgba(255, 255, 255, 0.98), rgba(247, 250, 252, 0.96));
  box-shadow:
    0 28px 72px rgba(15, 23, 42, 0.18),
    inset 0 1px 0 rgba(255, 255, 255, 0.92);
  border: 1px solid rgba(226, 232, 240, 0.92);
}

.mind-close-dialog-ornament {
  position: absolute;
  inset: 0 auto auto 0;
  width: 100%;
  height: 110px;
  pointer-events: none;
  background:
    radial-gradient(circle at 18% 18%, rgba(34, 197, 94, 0.14), transparent 34%),
    radial-gradient(circle at 82% 0%, rgba(16, 185, 129, 0.1), transparent 26%);
}

.mind-close-dialog-brand {
  position: relative;
  display: flex;
  align-items: flex-start;
  gap: 16px;
}

.mind-close-dialog-logo-shell {
  flex: 0 0 auto;
  width: 58px;
  height: 58px;
  border-radius: 18px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background:
    linear-gradient(180deg, rgba(255, 255, 255, 0.96), rgba(240, 253, 244, 0.92));
  border: 1px solid rgba(34, 197, 94, 0.18);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.88),
    0 10px 24px rgba(15, 23, 42, 0.08);
}

.mind-close-dialog-logo {
  width: 30px;
  height: 30px;
  display: block;
}

.mind-close-dialog-copy {
  min-width: 0;
  padding-top: 2px;
}

.mind-close-dialog-title {
  margin: 0;
  color: #0f172a;
  font-size: 21px;
  line-height: 1.2;
  font-weight: 800;
  letter-spacing: -0.02em;
}

.mind-close-dialog-subtitle {
  margin: 10px 0 0 0;
  color: #475569;
  font-size: 13px;
  line-height: 1.7;
}

.mind-close-dialog-actions {
  position: relative;
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  margin-top: 26px;
}

.mind-close-dialog-button {
  height: 38px;
  padding: 0 16px;
  border-radius: 12px;
  border: 1px solid transparent;
  font-size: 13px;
  font-weight: 700;
  letter-spacing: 0.01em;
  cursor: pointer;
  transition:
    transform 0.16s ease,
    box-shadow 0.16s ease,
    background-color 0.16s ease,
    border-color 0.16s ease,
    color 0.16s ease;
}

.mind-close-dialog-button:disabled {
  cursor: not-allowed;
  opacity: 0.55;
  transform: none;
  box-shadow: none;
}

.mind-close-dialog-button:not(:disabled):hover {
  transform: translateY(-1px);
}

.mind-close-dialog-button--save {
  color: #ffffff;
  background: linear-gradient(135deg, #111827, #0f172a);
  box-shadow: 0 12px 24px rgba(15, 23, 42, 0.16);
}

.mind-close-dialog-button--save:not(:disabled):hover {
  box-shadow: 0 16px 28px rgba(15, 23, 42, 0.22);
}

.mind-close-dialog-button--ghost {
  color: #0f172a;
  background: rgba(255, 255, 255, 0.9);
  border-color: rgba(148, 163, 184, 0.38);
}

.mind-close-dialog-button--ghost:not(:disabled):hover {
  border-color: rgba(100, 116, 139, 0.5);
  box-shadow: 0 10px 20px rgba(15, 23, 42, 0.08);
}

.mind-close-dialog-button--neutral {
  color: #475569;
  background: rgba(241, 245, 249, 0.9);
  border-color: rgba(226, 232, 240, 0.95);
}

.mind-close-dialog-button--neutral:not(:disabled):hover {
  color: #334155;
  border-color: rgba(203, 213, 225, 0.98);
}

.mind-close-dialog-fade-enter-active,
.mind-close-dialog-fade-leave-active {
  transition: opacity 0.18s ease;
}

.mind-close-dialog-fade-enter-active .mind-close-dialog,
.mind-close-dialog-fade-leave-active .mind-close-dialog {
  transition:
    transform 0.22s ease,
    opacity 0.22s ease;
}

.mind-close-dialog-fade-enter-from,
.mind-close-dialog-fade-leave-to {
  opacity: 0;
}

.mind-close-dialog-fade-enter-from .mind-close-dialog,
.mind-close-dialog-fade-leave-to .mind-close-dialog {
  opacity: 0;
  transform: translateY(10px) scale(0.98);
}
</style>
