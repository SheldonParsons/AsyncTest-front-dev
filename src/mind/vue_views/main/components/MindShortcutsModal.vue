<template>
  <Teleport to="body">
    <div
      v-if="visible"
      class="mind-shortcuts-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="思维导图快捷键速查"
      @pointerdown.self="emit('close')"
      @keydown.esc.stop.prevent="emit('close')"
    >
      <div class="mind-shortcuts-modal" @pointerdown.stop @click.stop>
        <div class="mind-shortcuts-modal__header">
          <div class="mind-shortcuts-modal__title-row">
            <Keyboard :size="16" :stroke-width="2" />
            <h2>快捷键速查</h2>
          </div>
          <button
            type="button"
            class="mind-shortcuts-modal__close"
            aria-label="关闭快捷键速查"
            @click="emit('close')"
          >
            <X :size="15" :stroke-width="2" />
          </button>
        </div>

        <div class="mind-shortcuts-modal__grid">
          <section v-for="group in shortcutGroups" :key="group.title" class="mind-shortcuts-group">
            <h3 class="mind-shortcuts-group__title">{{ group.title }}</h3>
            <div class="mind-shortcuts-group__list">
              <div v-for="row in group.items" :key="row.label" class="mind-shortcuts-row">
                <span class="mind-shortcuts-row__label">{{ row.label }}</span>
                <span class="mind-shortcuts-row__keys">
                  <kbd v-for="(keyText, idx) in row.keys" :key="idx" class="mind-shortcuts-kbd">{{ keyText }}</kbd>
                </span>
              </div>
            </div>
          </section>
        </div>

        <div class="mind-shortcuts-modal__footer">
          <span>按 <kbd class="mind-shortcuts-kbd">?</kbd> 或 <kbd class="mind-shortcuts-kbd">{{ mod }}</kbd><kbd class="mind-shortcuts-kbd">/</kbd> 随时打开 · <kbd class="mind-shortcuts-kbd">Esc</kbd> 关闭</span>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted } from 'vue';
import { Keyboard, X } from '@/components/icons/lucide';

const props = defineProps<{
  visible: boolean;
}>();

const emit = defineEmits<{
  close: [];
}>();

const isMac = typeof navigator !== 'undefined' && /mac/i.test(navigator.platform || navigator.userAgent || '');
const mod = computed(() => (isMac ? '⌘' : 'Ctrl'));
const alt = computed(() => (isMac ? '⌥' : 'Alt'));
const shift = computed(() => (isMac ? '⇧' : 'Shift'));

const shortcutGroups = computed(() => [
  {
    title: '结构与节点编辑',
    items: [
      { label: '新增子主题', keys: ['Tab'] },
      { label: '下方新增同级主题', keys: ['Enter'] },
      { label: '上方新增同级主题', keys: [shift.value, 'Enter'] },
      { label: '插入父主题', keys: [mod.value, 'Enter'] },
      { label: '同级节点上移 / 下移', keys: [alt.value, '↑ / ↓'] },
      { label: '进入编辑 / 节点内换行', keys: ['Space', '/', shift.value, 'Enter'] },
      { label: '添加 / 编辑超链接', keys: [mod.value, 'K'] },
      { label: '管理自由标签', keys: [mod.value, 'L'] },
      { label: '删除选中节点', keys: ['Delete'] },
    ],
  },
  {
    title: '文本样式与剪贴板',
    items: [
      { label: '加粗 / 斜体', keys: [mod.value, 'B', '/', 'I'] },
      { label: '下划线 / 删除线', keys: [mod.value, 'U', '/', mod.value, shift.value, 'X'] },
      { label: '复制 / 剪切 / 粘贴', keys: [mod.value, 'C', '/', 'X', '/', 'V'] },
      { label: '撤销 / 重做', keys: [mod.value, 'Z', '/', mod.value, shift.value, 'Z'] },
      { label: '全选所有节点', keys: [mod.value, 'A'] },
      { label: '全选所有叶子节点', keys: [mod.value, 'T'] },
    ],
  },
  {
    title: '用例评审与快捷标记',
    items: [
      { label: '优先级标记 P1 ~ P7', keys: [mod.value, '1 ~ 7'] },
      { label: '标记为通过（绿色对勾）', keys: [mod.value, 'R'] },
      { label: '标记为失败 / 阻塞', keys: [mod.value, 'E'] },
      { label: '折叠 / 展开当前分支', keys: ['/'] },
      { label: '仅显示此分支（下钻 / 退出）', keys: ['F6'] },
    ],
  },
  {
    title: '视图、搜索与文件',
    items: [
      { label: '切换导图 / 大纲视图', keys: [mod.value, shift.value, 'O'] },
      { label: '专注评审模式（全屏无打扰）', keys: [mod.value, shift.value, '\\'] },
      { label: '搜索与筛选面板', keys: [mod.value, 'F'] },
      { label: '展开 / 收起右侧格式面板', keys: [mod.value, '.'] },
      { label: '居中根节点 / 适应画布', keys: [mod.value, '0', '/', mod.value, shift.value, '0'] },
      { label: '保存 / 另存为', keys: [mod.value, 'S', '/', mod.value, shift.value, 'S'] },
      { label: '方向键切换选中节点', keys: ['↑', '↓', '←', '→'] },
    ],
  },
]);

function onWindowKeyDown(event: KeyboardEvent) {
  if (!props.visible) return;
  if (event.key === 'Escape') {
    event.preventDefault();
    event.stopPropagation();
    emit('close');
  }
}

onMounted(() => {
  window.addEventListener('keydown', onWindowKeyDown, true);
});

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onWindowKeyDown, true);
});
</script>

<style scoped lang="scss">
.mind-shortcuts-backdrop {
  position: fixed;
  inset: 0;
  z-index: 2500;
  background: rgba(15, 23, 42, 0.28);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
}

.mind-shortcuts-modal {
  width: min(760px, 100%);
  max-height: min(82vh, 640px);
  overflow: hidden;
  border-radius: 16px;
  border: 1px solid rgba(15, 23, 42, 0.12);
  background: rgba(255, 255, 255, 0.96);
  backdrop-filter: blur(22px) saturate(160%);
  box-shadow:
    0 24px 60px rgba(15, 23, 42, 0.2),
    0 6px 18px rgba(15, 23, 42, 0.08);
  color: #0f172a;
  display: flex;
  flex-direction: column;
}

.mind-shortcuts-modal__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 16px 20px 12px;
  border-bottom: 1px solid rgba(15, 23, 42, 0.08);
  flex-shrink: 0;
}

.mind-shortcuts-modal__title-row {
  display: flex;
  align-items: center;
  gap: 8px;
  h2 {
    margin: 0;
    font-size: 15px;
    font-weight: 600;
  }
}

.mind-shortcuts-modal__close {
  width: 28px;
  height: 28px;
  border-radius: 8px;
  border: 0;
  background: transparent;
  color: #64748b;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  &:hover {
    background: rgba(15, 23, 42, 0.07);
    color: #0f172a;
  }
}

.mind-shortcuts-modal__grid {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px 24px;
  padding: 16px 20px 18px;
  @media (max-width: 640px) {
    grid-template-columns: 1fr;
  }
}

.mind-shortcuts-group {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.mind-shortcuts-group__title {
  margin: 0;
  font-size: 12px;
  font-weight: 600;
  color: #64748b;
  letter-spacing: 0.02em;
}

.mind-shortcuts-group__list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.mind-shortcuts-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  font-size: 12.5px;
  padding: 5px 8px;
  border-radius: 8px;
  background: rgba(248, 250, 252, 0.9);
  border: 1px solid rgba(15, 23, 42, 0.05);
}

.mind-shortcuts-row__label {
  color: #1e293b;
}

.mind-shortcuts-row__keys {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  flex-shrink: 0;
}

.mind-shortcuts-kbd {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 20px;
  height: 20px;
  padding: 0 5px;
  border-radius: 5px;
  border: 1px solid rgba(15, 23, 42, 0.16);
  background: #ffffff;
  box-shadow: 0 1px 0 rgba(15, 23, 42, 0.08);
  font-family: -apple-system, BlinkMacSystemFont, 'SF Mono', Menlo, monospace;
  font-size: 11px;
  font-weight: 500;
  color: #334155;
}

.mind-shortcuts-modal__footer {
  padding: 10px 20px 14px;
  border-top: 1px solid rgba(15, 23, 42, 0.08);
  font-size: 12px;
  color: #64748b;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  flex-shrink: 0;
}
</style>
