<template>
  <div
    v-if="visible"
    class="ep-mask"
    role="dialog"
    aria-modal="true"
    aria-labelledby="ep-title"
    @click.self="emit('dismiss')"
  >
    <div class="ep-card">
      <header class="ep-head">
        <span class="ep-badge"><TriangleAlert :size="12" /> 环境检查</span>
        <button class="ep-close" type="button" title="关闭" aria-label="关闭" @click="emit('dismiss')">
          <X :size="14" />
        </button>
      </header>

      <h2 id="ep-title">当前环境缺少 {{ missing.length }} 项必需组件</h2>
      <p class="ep-desc">补齐后才能启动模拟器和安装应用。是否进入引导？</p>

      <ul class="ep-list">
        <li v-for="item in missing" :key="item.key">
          <span class="ep-dot" />
          <span class="ep-name">{{ item.label }}</span>
          <span v-if="MANUAL_KEYS.has(item.key)" class="ep-tag">需你在系统确认</span>
        </li>
      </ul>

      <p class="ep-note">
        引导里大部分组件会自动下载安装；标了「需你在系统确认」的项（如硬件加速驱动），会在对应步骤给你操作指引。
      </p>

      <footer class="ep-actions">
        <button class="ep-btn ep-btn-ghost" type="button" @click="emit('dismiss')">稍后自己处理</button>
        <button class="ep-btn ep-btn-main" type="button" @click="emit('confirm')">进入引导</button>
      </footer>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, watch } from 'vue';

import { TriangleAlert, X } from '../icons';

type MissingItem = { key: string; label: string };

const props = defineProps<{ visible: boolean; missing: MissingItem[] }>();
const emit = defineEmits<{ (e: 'confirm'): void; (e: 'dismiss'): void }>();

/**
 * 这几项的「缺失」是系统层面的，掌测舱无法自己动手——
 * 面板上标出来，免得用户以为进了引导就全自动了。
 */
const MANUAL_KEYS = new Set(['virtualization', 'acceleration', 'disk']);

/** Esc 关闭：提示框会挡住主界面，必须有不用鼠标的出口 */
function onKey(event: KeyboardEvent) {
  if (event.key === 'Escape') emit('dismiss');
}

watch(
  () => props.visible,
  (visible) => {
    if (visible) window.addEventListener('keydown', onKey);
    else window.removeEventListener('keydown', onKey);
  },
);

onBeforeUnmount(() => window.removeEventListener('keydown', onKey));
</script>

<style scoped>
.ep-mask {
  position: fixed;
  inset: 0;
  z-index: 70;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
  background: rgba(15, 23, 42, .38);
  backdrop-filter: blur(2px);
}

.ep-card {
  width: min(440px, 100%);
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 16px 20px 16px;
  border-radius: 14px;
  background: #fff;
  box-shadow: 0 24px 60px rgba(15, 23, 42, .24);
}

.ep-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.ep-badge {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 11px;
  font-weight: 700;
  color: #b45309;
  letter-spacing: .04em;
}

.ep-close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: #9ca3af;
  cursor: pointer;
}

.ep-close:hover {
  background: #f3f4f6;
  color: #4b5563;
}

.ep-card h2 {
  margin: 6px 0 0;
  font-size: 16px;
  font-weight: 700;
  color: #111827;
}

.ep-desc {
  margin: 0;
  font-size: 12px;
  line-height: 1.6;
  color: #6b7280;
}

.ep-list {
  margin: 6px 0 0;
  padding: 8px 12px;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 7px;
  border-radius: 10px;
  background: #f9fafb;
  border: 1px solid #e5e7eb;
}

.ep-list li {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 12px;
  color: #374151;
  min-width: 0;
}

.ep-dot {
  width: 5px;
  height: 5px;
  flex: none;
  border-radius: 50%;
  background: #f59e0b;
}

.ep-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ep-tag {
  flex: none;
  padding: 1px 6px;
  border-radius: 999px;
  font-size: 10px;
  color: #92400e;
  background: #fef3c7;
  border: 1px solid #fde68a;
}

.ep-note {
  margin: 2px 0 0;
  font-size: 11px;
  line-height: 1.6;
  color: #9ca3af;
}

.ep-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 8px;
}

.ep-btn {
  padding: 7px 14px;
  border-radius: 8px;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  border: 1px solid transparent;
}

.ep-btn-ghost {
  background: #fff;
  border-color: #e5e7eb;
  color: #4b5563;
}

.ep-btn-ghost:hover {
  background: #f9fafb;
}

.ep-btn-main {
  background: #059669;
  color: #fff;
}

.ep-btn-main:hover {
  background: #047857;
}
</style>
