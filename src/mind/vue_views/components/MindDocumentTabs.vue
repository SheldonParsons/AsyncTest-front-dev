<template>
  <div ref="barRef" class="mind-document-bar">
    <div ref="tabsRef" class="mind-document-tabs" role="tablist" aria-label="打开的思维导图" @wheel="onTabsWheel">
      <button
        v-for="document in documents"
        :key="document.docId"
        :ref="(element) => setTabRef(document.docId, element)"
        class="mind-document-tab"
        :class="{
          'is-active': document.docId === activeDocId,
          'is-pinned': document.isPinned,
          'is-context-open': contextMenu.open && contextMenu.docId === document.docId,
          'is-dragging': draggingDocId === document.docId,
          'is-drop-before': dropIndicator?.docId === document.docId && dropIndicator?.position === 'before',
          'is-drop-after': dropIndicator?.docId === document.docId && dropIndicator?.position === 'after',
        }"
        type="button"
        role="tab"
        draggable="true"
        :aria-selected="document.docId === activeDocId"
        :title="getTabTooltip(document)"
        @click="emit('activate', document.docId)"
        @auxclick.middle.prevent="handleMiddleClose(document)"
        @contextmenu.prevent.stop="openContextMenu($event, document)"
        @dragstart="onTabDragStart($event, document)"
        @dragover="onTabDragOver($event, document)"
        @drop="onTabDrop($event, document)"
        @dragend="clearTabDragState"
      >
        <img class="mind-document-icon" :src="mindIcon" alt="" />
        <span class="mind-document-label">{{ stripAmindExtension(document.label) }}</span>
        <span v-if="document.isDirty" class="mind-document-dirty" aria-label="有未保存修改"></span>
        <span v-if="document.isSaving" class="mind-document-saving" aria-label="保存中"></span>
        <span
          v-else-if="document.isPinned"
          class="mind-document-pin-indicator"
          role="button"
          aria-label="取消固定标签"
          title="已固定（点击取消固定）"
          @click.stop="emit('togglePin', document.docId)"
        >
          <Pin :size="11" :stroke-width="2" aria-hidden="true" />
        </span>
        <span
          v-else
          class="mind-document-close"
          role="button"
          aria-label="关闭文档"
          title="关闭"
          @click.stop="emit('close', document.docId)"
        >×</span>
      </button>

      <button ref="newTabButtonRef" class="mind-document-tool mind-document-new" type="button"
        aria-label="新建思维导图" title="新建思维导图" @click="emit('new')">
        <span class="mind-document-plus" aria-hidden="true"></span>
      </button>
    </div>

    <div class="mind-document-list-shell">
      <button
        class="mind-document-tool"
        :class="{ 'is-active': listOpen }"
        type="button"
        aria-label="查看全部打开的文档"
        title="全部打开的文档"
        :aria-expanded="listOpen"
        @click.stop="listOpen = !listOpen"
      >
        <span class="mind-document-chevron" aria-hidden="true"></span>
      </button>

      <transition name="mind-document-list">
        <div v-if="listOpen" class="mind-document-list" @click.stop>
          <div class="mind-document-list-header">
            <span>打开的思维导图</span>
            <span>{{ documents.length }}</span>
          </div>
          <button
            v-for="document in documents"
            :key="`list-${document.docId}`"
            class="mind-document-list-item"
            :class="{ 'is-active': document.docId === activeDocId }"
            type="button"
            :title="getTabTooltip(document)"
            @click="activateFromList(document.docId)"
            @contextmenu.prevent.stop="openContextMenu($event, document)"
          >
            <img class="mind-document-list-icon" :src="mindIcon" alt="" />
            <div class="mind-document-list-text">
              <span class="mind-document-list-label">{{ stripAmindExtension(document.label) }}</span>
              <span v-if="getParentFolderHint(document.filePath)" class="mind-document-list-path">
                {{ getParentFolderHint(document.filePath) }}
              </span>
            </div>
            <Pin v-if="document.isPinned" class="mind-document-list-pin" :size="12" :stroke-width="2" aria-hidden="true" />
            <span v-if="document.isDirty" class="mind-document-dirty" aria-label="有未保存修改"></span>
          </button>
          <div v-if="!documents.length" class="mind-document-list-empty">暂无打开的文档</div>
        </div>
      </transition>
    </div>

    <Teleport to="body">
      <transition name="mind-tab-menu">
        <div
          v-if="contextMenu.open && contextDocument"
          ref="contextMenuRef"
          class="mind-tab-context-menu"
          role="menu"
          aria-label="文档标签操作菜单"
          :style="contextMenuStyle"
          @click.stop
          @contextmenu.prevent.stop
        >
          <button
            class="mind-tab-menu-item"
            type="button"
            role="menuitem"
            :disabled="contextDocument.isSaving"
            @mouseenter="closeExportSubmenuImmediately"
            @click="triggerContextAction('save')"
          >
            <Save class="mind-tab-menu-icon" :size="14" :stroke-width="1.9" aria-hidden="true" />
            <span class="mind-tab-menu-label">保存</span>
          </button>
          <button
            class="mind-tab-menu-item"
            type="button"
            role="menuitem"
            :disabled="contextDocument.isSaving"
            @mouseenter="closeExportSubmenuImmediately"
            @click="triggerContextAction('saveAs')"
          >
            <FileDown class="mind-tab-menu-icon" :size="14" :stroke-width="1.9" aria-hidden="true" />
            <span class="mind-tab-menu-label">另存为...</span>
          </button>

          <div
            class="mind-tab-menu-item mind-tab-menu-item--submenu"
            :class="{ 'is-disabled': contextDocument.isSaving, 'is-open': exportSubmenuOpen }"
            role="menuitem"
            aria-haspopup="menu"
            :aria-expanded="exportSubmenuOpen"
            @mouseenter="openExportSubmenu"
            @mouseleave="scheduleCloseExportSubmenu"
          >
            <ArrowUpRight class="mind-tab-menu-icon" :size="14" :stroke-width="1.9" aria-hidden="true" />
            <span class="mind-tab-menu-label">导出为</span>
            <ChevronRight class="mind-tab-menu-arrow" :size="14" :stroke-width="1.9" aria-hidden="true" />

            <div
              v-if="exportSubmenuOpen && !contextDocument.isSaving"
              class="mind-tab-submenu"
              :class="{ 'is-left': submenuFlipLeft }"
              role="menu"
              @mouseenter="openExportSubmenu"
              @mouseleave="scheduleCloseExportSubmenu"
            >
              <button class="mind-tab-menu-item" type="button" role="menuitem" @click="triggerExport('xmind')">
                <span class="mind-tab-menu-label">XMind (.xmind)</span>
              </button>
              <button class="mind-tab-menu-item" type="button" role="menuitem" @click="triggerExport('markdown')">
                <span class="mind-tab-menu-label">Markdown (.md)</span>
              </button>
              <button class="mind-tab-menu-item" type="button" role="menuitem" @click="triggerExport('json')">
                <span class="mind-tab-menu-label">JSON (.json)</span>
              </button>
              <button class="mind-tab-menu-item" type="button" role="menuitem" @click="triggerExport('png')">
                <span class="mind-tab-menu-label">PNG 图片 (.png)</span>
              </button>
            </div>
          </div>

          <div class="mind-tab-menu-divider" role="separator" />

          <button
            class="mind-tab-menu-item"
            type="button"
            role="menuitem"
            :disabled="!contextDocument.filePath"
            @mouseenter="closeExportSubmenuImmediately"
            @click="triggerContextAction('openFolder')"
          >
            <FolderOpen class="mind-tab-menu-icon" :size="14" :stroke-width="1.9" aria-hidden="true" />
            <span class="mind-tab-menu-label">{{ openFolderLabel }}</span>
          </button>
          <button
            class="mind-tab-menu-item"
            type="button"
            role="menuitem"
            :disabled="!contextDocument.filePath"
            @click="triggerContextAction('copyPath')"
          >
            <Copy class="mind-tab-menu-icon" :size="14" :stroke-width="1.9" aria-hidden="true" />
            <span class="mind-tab-menu-label">复制文件路径</span>
          </button>
          <button
            class="mind-tab-menu-item"
            type="button"
            role="menuitem"
            @click="triggerContextAction('copyName')"
          >
            <Copy class="mind-tab-menu-icon" :size="14" :stroke-width="1.9" aria-hidden="true" />
            <span class="mind-tab-menu-label">复制文件名</span>
          </button>

          <div class="mind-tab-menu-divider" role="separator" />

          <button
            class="mind-tab-menu-item"
            type="button"
            role="menuitem"
            @click="triggerContextAction('togglePin')"
          >
            <PinOff v-if="contextDocument.isPinned" class="mind-tab-menu-icon" :size="14" :stroke-width="1.9" aria-hidden="true" />
            <Pin v-else class="mind-tab-menu-icon" :size="14" :stroke-width="1.9" aria-hidden="true" />
            <span class="mind-tab-menu-label">{{ contextDocument.isPinned ? '取消固定' : '固定标签' }}</span>
          </button>
          <button
            class="mind-tab-menu-item"
            type="button"
            role="menuitem"
            @click="triggerContextAction('close')"
          >
            <X class="mind-tab-menu-icon" :size="14" :stroke-width="1.9" aria-hidden="true" />
            <span class="mind-tab-menu-label">关闭标签</span>
          </button>
          <button
            class="mind-tab-menu-item"
            type="button"
            role="menuitem"
            :disabled="!canCloseOthers"
            @click="triggerContextAction('closeOthers')"
          >
            <X class="mind-tab-menu-icon" :size="14" :stroke-width="1.9" aria-hidden="true" />
            <span class="mind-tab-menu-label">关闭其他标签</span>
          </button>
          <button
            class="mind-tab-menu-item"
            type="button"
            role="menuitem"
            :disabled="!canCloseRight"
            @click="triggerContextAction('closeRight')"
          >
            <ArrowRightToLine class="mind-tab-menu-icon" :size="14" :stroke-width="1.9" aria-hidden="true" />
            <span class="mind-tab-menu-label">关闭右侧标签</span>
          </button>
          <button
            class="mind-tab-menu-item"
            type="button"
            role="menuitem"
            :disabled="!canCloseSaved"
            @click="triggerContextAction('closeSaved')"
          >
            <CheckCheck class="mind-tab-menu-icon" :size="14" :stroke-width="1.9" aria-hidden="true" />
            <span class="mind-tab-menu-label">关闭已保存标签</span>
          </button>
          <button
            class="mind-tab-menu-item mind-tab-menu-item--danger"
            type="button"
            role="menuitem"
            :disabled="!canCloseAll"
            @click="triggerContextAction('closeAll')"
          >
            <X class="mind-tab-menu-icon" :size="14" :stroke-width="1.9" aria-hidden="true" />
            <span class="mind-tab-menu-label">关闭全部标签</span>
          </button>

          <template v-if="canReopenClosed">
            <div class="mind-tab-menu-divider" role="separator" />
            <button
              class="mind-tab-menu-item"
              type="button"
              role="menuitem"
              @click="triggerReopenClosed"
            >
              <RotateCcw class="mind-tab-menu-icon" :size="14" :stroke-width="1.9" aria-hidden="true" />
              <span class="mind-tab-menu-label">重新打开刚关闭的标签</span>
              <span class="mind-tab-menu-shortcut">{{ reopenShortcutHint }}</span>
            </button>
          </template>
        </div>
      </transition>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import mindIcon from '@/mind/core/action_icon/mind.svg';
import {
  ArrowRightToLine,
  ArrowUpRight,
  CheckCheck,
  ChevronRight,
  Copy,
  FileDown,
  FolderOpen,
  Pin,
  PinOff,
  RotateCcw,
  Save,
  X,
} from '@/components/icons/lucide';

export type MindDocumentTabItem = {
  docId: string;
  label: string;
  filePath: string | null;
  isDirty: boolean;
  isSaving: boolean;
  isPinned: boolean;
};

const props = withDefaults(defineProps<{
  documents: MindDocumentTabItem[];
  activeDocId: string | null;
  canReopenClosed?: boolean;
}>(), {
  canReopenClosed: false,
});

const emit = defineEmits<{
  (event: 'activate', docId: string): void;
  (event: 'close', docId: string): void;
  (event: 'new'): void;
  (event: 'togglePin', docId: string): void;
  (event: 'save', docId: string): void;
  (event: 'saveAs', docId: string): void;
  (event: 'export', payload: { docId: string; format: 'xmind' | 'markdown' | 'json' | 'png' }): void;
  (event: 'openFolder', docId: string): void;
  (event: 'copyPath', docId: string): void;
  (event: 'copyName', docId: string): void;
  (event: 'closeOthers', docId: string): void;
  (event: 'closeRight', docId: string): void;
  (event: 'closeSaved'): void;
  (event: 'closeAll'): void;
  (event: 'reopenClosed'): void;
  (event: 'reorder', payload: { fromDocId: string; toDocId: string; position: 'before' | 'after' }): void;
}>();

const barRef = ref<HTMLElement | null>(null);
const tabsRef = ref<HTMLElement | null>(null);
const newTabButtonRef = ref<HTMLElement | null>(null);
const contextMenuRef = ref<HTMLElement | null>(null);
const tabRefs = new Map<string, HTMLElement>();
const listOpen = ref(false);
const exportSubmenuOpen = ref(false);
const submenuFlipLeft = ref(false);
let exportSubmenuCloseTimer: number | null = null;
const draggingDocId = ref<string | null>(null);
const draggingPinned = ref<boolean>(false);
const dropIndicator = ref<{ docId: string; position: 'before' | 'after' } | null>(null);
const contextMenu = reactive({
  open: false,
  docId: '' as string,
  x: 0,
  y: 0,
});

const isMac = computed(() => window.electronAPI?.platform === 'darwin');
const openFolderLabel = computed(() => (isMac.value ? '在访达中显示' : '打开所在文件夹'));
const reopenShortcutHint = computed(() => (isMac.value ? '⇧⌘T' : 'Ctrl+Shift+T'));

function clearTabDragState() {
  draggingDocId.value = null;
  dropIndicator.value = null;
}

function onTabDragStart(event: DragEvent, docItem: MindDocumentTabItem) {
  closeContextMenu();
  draggingDocId.value = docItem.docId;
  draggingPinned.value = docItem.isPinned;
  dropIndicator.value = null;
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', docItem.docId);
  }
}

function onTabDragOver(event: DragEvent, targetItem: MindDocumentTabItem) {
  const fromId = draggingDocId.value;
  if (!fromId || fromId === targetItem.docId) {
    dropIndicator.value = null;
    return;
  }
  if (targetItem.isPinned !== draggingPinned.value) {
    dropIndicator.value = null;
    return;
  }
  event.preventDefault();
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
  const targetEl = event.currentTarget instanceof HTMLElement ? event.currentTarget : null;
  if (!targetEl) return;
  const rect = targetEl.getBoundingClientRect();
  const position: 'before' | 'after' = event.clientX < rect.left + rect.width / 2 ? 'before' : 'after';
  dropIndicator.value = { docId: targetItem.docId, position };
}

function onTabDrop(event: DragEvent, targetItem: MindDocumentTabItem) {
  event.preventDefault();
  const fromDocId = draggingDocId.value || event.dataTransfer?.getData('text/plain') || '';
  if (!fromDocId || fromDocId === targetItem.docId || targetItem.isPinned !== draggingPinned.value) {
    clearTabDragState();
    return;
  }
  const position = dropIndicator.value?.docId === targetItem.docId ? dropIndicator.value.position : 'before';
  clearTabDragState();
  emit('reorder', { fromDocId, toDocId: targetItem.docId, position });
}

const contextDocument = computed(() =>
  props.documents.find((item) => item.docId === contextMenu.docId) ?? null
);

const contextDocumentIndex = computed(() =>
  props.documents.findIndex((item) => item.docId === contextMenu.docId)
);

const canCloseOthers = computed(() =>
  props.documents.some((item) => item.docId !== contextMenu.docId && !item.isPinned)
);

const canCloseRight = computed(() => {
  const index = contextDocumentIndex.value;
  if (index < 0) return false;
  return props.documents.slice(index + 1).some((item) => !item.isPinned);
});

const canCloseSaved = computed(() =>
  props.documents.some((item) => !item.isPinned && !item.isDirty)
);

const canCloseAll = computed(() =>
  props.documents.some((item) => !item.isPinned)
);

const contextMenuStyle = computed(() => ({
  left: `${contextMenu.x}px`,
  top: `${contextMenu.y}px`,
}));

function stripAmindExtension(label: string) {
  return label.replace(/\.amind$/iu, '') || '思维导图';
}

function getTabTooltip(document: MindDocumentTabItem) {
  const name = stripAmindExtension(document.label);
  return document.filePath ? `${name}\n${document.filePath}` : `${name}（未保存到本地）`;
}

function getParentFolderHint(filePath: string | null) {
  if (!filePath) return '';
  const parts = String(filePath).split(/[\\/]/).filter(Boolean);
  if (parts.length < 2) return '';
  return parts.slice(-3, -1).join('/');
}

function setTabRef(docId: string, element: Element | null) {
  if (element instanceof HTMLElement) tabRefs.set(docId, element);
  else tabRefs.delete(docId);
}

function revealActiveTab() {
  if (!props.activeDocId) return;
  void nextTick(() => {
    const activeDocId = props.activeDocId || '';
    tabRefs.get(activeDocId)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    if (props.documents.at(-1)?.docId === activeDocId) {
      newTabButtonRef.value?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  });
}

function onTabsWheel(event: WheelEvent) {
  const container = tabsRef.value;
  if (!container || container.scrollWidth <= container.clientWidth) return;
  const delta = Math.abs(event.deltaX) >= Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
  if (!delta) return;
  event.preventDefault();
  container.scrollLeft += delta;
}

function activateFromList(docId: string) {
  listOpen.value = false;
  closeContextMenu();
  emit('activate', docId);
}

function handleMiddleClose(document: MindDocumentTabItem) {
  if (document.isPinned) return;
  emit('close', document.docId);
}

function clearExportSubmenuCloseTimer() {
  if (exportSubmenuCloseTimer != null) {
    window.clearTimeout(exportSubmenuCloseTimer);
    exportSubmenuCloseTimer = null;
  }
}

function closeExportSubmenuImmediately() {
  clearExportSubmenuCloseTimer();
  exportSubmenuOpen.value = false;
}

function closeContextMenu() {
  clearExportSubmenuCloseTimer();
  contextMenu.open = false;
  contextMenu.docId = '';
  exportSubmenuOpen.value = false;
}

async function openContextMenu(event: MouseEvent, document: MindDocumentTabItem) {
  listOpen.value = false;
  closeExportSubmenuImmediately();
  contextMenu.docId = document.docId;
  contextMenu.x = event.clientX;
  contextMenu.y = event.clientY;
  contextMenu.open = true;
  await nextTick();
  const menuEl = contextMenuRef.value;
  if (!menuEl) return;
  const rect = menuEl.getBoundingClientRect();
  const padding = 8;
  const maxX = Math.max(padding, window.innerWidth - rect.width - padding);
  const maxY = Math.max(padding, window.innerHeight - rect.height - padding);
  contextMenu.x = Math.min(Math.max(padding, event.clientX), maxX);
  contextMenu.y = Math.min(Math.max(padding, event.clientY), maxY);
  submenuFlipLeft.value = contextMenu.x + rect.width + 168 > window.innerWidth - padding;
}

function openExportSubmenu() {
  clearExportSubmenuCloseTimer();
  if (!contextDocument.value || contextDocument.value.isSaving) return;
  exportSubmenuOpen.value = true;
}

function scheduleCloseExportSubmenu() {
  clearExportSubmenuCloseTimer();
  exportSubmenuCloseTimer = window.setTimeout(() => {
    exportSubmenuOpen.value = false;
    exportSubmenuCloseTimer = null;
  }, 120);
}

function triggerContextAction(
  action: 'save' | 'saveAs' | 'openFolder' | 'copyPath' | 'copyName' | 'togglePin' | 'close' | 'closeOthers' | 'closeRight' | 'closeSaved' | 'closeAll'
) {
  const targetDocId = contextMenu.docId;
  if (!targetDocId) return;
  closeContextMenu();
  if (action === 'closeSaved') {
    emit('closeSaved');
    return;
  }
  if (action === 'closeAll') {
    emit('closeAll');
    return;
  }
  emit(action as any, targetDocId);
}

function triggerExport(format: 'xmind' | 'markdown' | 'json' | 'png') {
  const targetDocId = contextMenu.docId;
  if (!targetDocId) return;
  closeContextMenu();
  emit('export', { docId: targetDocId, format });
}

function triggerReopenClosed() {
  closeContextMenu();
  emit('reopenClosed');
}

function onWindowPointerDown(event: PointerEvent) {
  const target = event.target as Node | null;
  if (contextMenu.open && target && !contextMenuRef.value?.contains(target)) {
    closeContextMenu();
  }
  if (listOpen.value && (!target || !barRef.value?.contains(target))) {
    listOpen.value = false;
  }
}

function onWindowKeyDown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    listOpen.value = false;
    closeContextMenu();
  }
}

function onWindowBlur() {
  closeContextMenu();
}

watch(() => props.activeDocId, revealActiveTab);
watch(() => props.documents.length, () => {
  if (!props.documents.length) {
    listOpen.value = false;
    closeContextMenu();
  }
  revealActiveTab();
});
watch(() => props.documents, (docs) => {
  if (contextMenu.open && !docs.some((item) => item.docId === contextMenu.docId)) {
    closeContextMenu();
  }
});

onMounted(() => {
  window.addEventListener('pointerdown', onWindowPointerDown, true);
  window.addEventListener('keydown', onWindowKeyDown, true);
  window.addEventListener('blur', onWindowBlur);
  revealActiveTab();
});

onBeforeUnmount(() => {
  clearExportSubmenuCloseTimer();
  window.removeEventListener('pointerdown', onWindowPointerDown, true);
  window.removeEventListener('keydown', onWindowKeyDown, true);
  window.removeEventListener('blur', onWindowBlur);
});
</script>

<style scoped lang="scss">
.mind-document-bar {
  position: relative;
  z-index: 30;
  height: 30px;
  flex: 0 0 30px;
  min-width: 0;
  display: flex;
  align-items: flex-end;
  gap: 3px;
  padding: 0 10px;
  -webkit-app-region: no-drag;
}

.mind-document-tabs {
  min-width: 0;
  flex: 1 1 auto;
  display: flex;
  align-items: flex-end;
  gap: 2px;
  overflow-x: auto;
  overflow-y: hidden;
  overscroll-behavior: contain;
  scrollbar-width: none;
}

.mind-document-tabs::-webkit-scrollbar {
  display: none;
}

.mind-document-tab {
  position: relative;
  height: 25px;
  flex: 0 1 172px;
  min-width: 104px;
  max-width: 196px;
  padding: 0 6px 0 9px;
  border: 1px solid transparent;
  border-bottom: 0;
  border-radius: 10px 10px 0 0;
  background: transparent;
  color: rgba(23, 32, 51, 0.66);
  display: inline-flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
  transition: background-color 0.14s ease, color 0.14s ease, border-color 0.14s ease, opacity 0.14s ease;
}

.mind-document-tab.is-dragging {
  opacity: 0.45;
}

.mind-document-tab.is-drop-before::before,
.mind-document-tab.is-drop-after::after {
  content: '';
  position: absolute;
  top: 4px;
  bottom: 4px;
  width: 2px;
  border-radius: 999px;
  background: #2563eb;
  pointer-events: none;
}

.mind-document-tab.is-drop-before::before {
  left: -1px;
}

.mind-document-tab.is-drop-after::after {
  right: -1px;
}

.mind-document-tab:hover,
.mind-document-tab.is-context-open {
  background: rgba(255, 255, 255, 0.58);
  color: #172033;
}

.mind-document-tab.is-active {
  height: 27px;
  background: #ffffff;
  border-color: rgba(148, 163, 184, 0.2);
  color: #172033;
}

.mind-document-tab.is-context-open:not(.is-active) {
  border-color: rgba(148, 163, 184, 0.28);
}

.mind-document-tab.is-pinned {
  flex: 0 1 154px;
}

.mind-document-tab:first-child.is-active {
  border-left: 0;
}

.mind-document-icon,
.mind-document-list-icon {
  width: 16px;
  height: 13px;
  flex: 0 0 auto;
  display: block;
  object-fit: contain;
}

.mind-document-label,
.mind-document-list-label {
  min-width: 0;
  flex: 1 1 auto;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  text-align: left;
  font-size: 12px;
  line-height: 1;
  font-weight: 600;
  letter-spacing: 0;
}

.mind-document-dirty {
  width: 6px;
  height: 6px;
  flex: 0 0 6px;
  border-radius: 50%;
  background: #e3a020;
}

.mind-document-saving {
  width: 9px;
  height: 9px;
  flex: 0 0 9px;
  border: 1.5px solid rgba(100, 116, 139, 0.3);
  border-top-color: #64748b;
  border-radius: 50%;
  animation: mind-document-saving-spin 0.72s linear infinite;
}

.mind-document-pin-indicator {
  width: 18px;
  height: 18px;
  flex: 0 0 18px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 5px;
  color: #64748b;
  opacity: 0.76;
  transition: opacity 0.12s ease, background-color 0.12s ease, color 0.12s ease;
}

.mind-document-pin-indicator:hover {
  background: rgba(100, 116, 139, 0.14);
  color: #172033;
  opacity: 1;
}

.mind-document-close {
  width: 18px;
  height: 18px;
  flex: 0 0 18px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 5px;
  color: #697386;
  font-size: 15px;
  line-height: 1;
  opacity: 0;
  transition: opacity 0.12s ease, background-color 0.12s ease, color 0.12s ease;
}

.mind-document-tab:hover .mind-document-close,
.mind-document-tab.is-active .mind-document-close {
  opacity: 0.78;
}

.mind-document-close:hover {
  background: rgba(100, 116, 139, 0.14);
  color: #172033;
  opacity: 1;
}

.mind-document-tool {
  width: 27px;
  height: 27px;
  flex: 0 0 27px;
  margin: 0 0 1px;
  padding: 0;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: #657185;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: background-color 0.14s ease, color 0.14s ease;
}

.mind-document-new {
  width: 23px;
  height: 23px;
  flex: 0 0 23px;
  margin-bottom: 2px;
  border-radius: 5px;
}

.mind-document-tool:hover,
.mind-document-tool.is-active {
  background: rgba(255, 255, 255, 0.72);
  color: #172033;
}

.mind-document-plus {
  position: relative;
  width: 12px;
  height: 12px;
}

.mind-document-plus::before,
.mind-document-plus::after {
  content: '';
  position: absolute;
  left: 50%;
  top: 50%;
  border-radius: 1px;
  background: currentColor;
  transform: translate(-50%, -50%);
}

.mind-document-plus::before {
  width: 12px;
  height: 1.5px;
}

.mind-document-plus::after {
  width: 1.5px;
  height: 12px;
}

.mind-document-chevron {
  width: 7px;
  height: 7px;
  border-right: 1.5px solid currentColor;
  border-bottom: 1.5px solid currentColor;
  transform: translateY(-2px) rotate(45deg);
}

.mind-document-list-shell {
  position: relative;
  flex: 0 0 auto;
}

.mind-document-list {
  position: absolute;
  z-index: 200;
  top: 29px;
  right: 0;
  width: 280px;
  max-height: min(380px, calc(100vh - 110px));
  overflow-y: auto;
  padding: 6px;
  border: 1px solid rgba(148, 163, 184, 0.24);
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.98);
  box-shadow: 0 16px 38px rgba(15, 23, 42, 0.16);
}

.mind-document-list-header {
  height: 28px;
  padding: 0 7px;
  color: #778195;
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 11px;
}

.mind-document-list-item {
  width: 100%;
  min-height: 34px;
  padding: 5px 8px;
  border: 0;
  border-radius: 5px;
  background: transparent;
  color: #465166;
  display: flex;
  align-items: center;
  gap: 8px;
  cursor: pointer;
}

.mind-document-list-text {
  min-width: 0;
  flex: 1 1 auto;
  display: flex;
  flex-direction: column;
  gap: 2px;
  text-align: left;
}

.mind-document-list-path {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 10px;
  line-height: 1.1;
  color: #8a94a6;
}

.mind-document-list-pin {
  flex: 0 0 auto;
  color: #64748b;
}

.mind-document-list-item:hover,
.mind-document-list-item.is-active {
  background: #f0f3f5;
  color: #172033;
}

.mind-document-list-empty {
  padding: 18px 10px;
  color: #8a94a6;
  text-align: center;
  font-size: 12px;
}

.mind-document-list-enter-active,
.mind-document-list-leave-active {
  transition: opacity 0.13s ease, transform 0.13s ease;
  transform-origin: top right;
}

.mind-document-list-enter-from,
.mind-document-list-leave-to {
  opacity: 0;
  transform: translateY(-3px) scale(0.985);
}

@keyframes mind-document-saving-spin {
  to { transform: rotate(360deg); }
}

@media (max-width: 900px) {
  .mind-document-tab {
    flex-basis: 142px;
    min-width: 92px;
  }
}
</style>

<style lang="scss">
.mind-tab-context-menu {
  position: fixed;
  z-index: 3200;
  box-sizing: border-box;
  min-width: 204px;
  padding: 6px;
  border: 1px solid rgba(148, 163, 184, 0.24);
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.98);
  backdrop-filter: blur(12px);
  box-shadow: 0 14px 36px rgba(15, 23, 42, 0.16), 0 2px 6px rgba(15, 23, 42, 0.06);
  font-family: inherit;
  user-select: none;
}

.mind-tab-menu-item {
  position: relative;
  box-sizing: border-box;
  width: 100%;
  height: 30px;
  padding: 0 9px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: #1f2937;
  font-family: inherit;
  font-size: 12.5px;
  font-weight: 500;
  display: flex;
  align-items: center;
  gap: 8px;
  text-align: left;
  cursor: pointer;
  transition: background-color 0.12s ease, color 0.12s ease;
}

.mind-tab-menu-item:hover:not(:disabled):not(.is-disabled),
.mind-tab-menu-item.is-open:not(:disabled):not(.is-disabled) {
  background: #f1f5f9;
  color: #0f172a;
}

.mind-tab-menu-item:disabled,
.mind-tab-menu-item.is-disabled {
  color: #94a3b8;
  cursor: not-allowed;
}

.mind-tab-menu-item--danger:hover:not(:disabled):not(.is-disabled) {
  background: rgba(239, 68, 68, 0.08);
  color: #dc2626;
}

.mind-tab-menu-icon {
  flex: 0 0 auto;
  color: currentColor;
  opacity: 0.78;
}

.mind-tab-menu-label {
  flex: 1 1 auto;
  min-width: 0;
  white-space: nowrap;
}

.mind-tab-menu-arrow {
  flex: 0 0 auto;
  opacity: 0.65;
}

.mind-tab-menu-shortcut {
  flex: 0 0 auto;
  margin-left: 8px;
  font-size: 11px;
  color: #94a3b8;
  font-variant-numeric: tabular-nums;
}

.mind-tab-menu-divider {
  height: 1px;
  margin: 5px 6px;
  background: rgba(148, 163, 184, 0.22);
}

.mind-tab-submenu {
  position: absolute;
  box-sizing: border-box;
  top: -6px;
  left: calc(100% + 6px);
  min-width: 162px;
  padding: 6px;
  border: 1px solid rgba(148, 163, 184, 0.24);
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.98);
  backdrop-filter: blur(12px);
  box-shadow: 0 14px 36px rgba(15, 23, 42, 0.16), 0 2px 6px rgba(15, 23, 42, 0.06);
}

.mind-tab-submenu::before {
  content: '';
  position: absolute;
  top: 0;
  bottom: 0;
  left: -10px;
  width: 10px;
}

.mind-tab-submenu.is-left {
  left: auto;
  right: calc(100% + 6px);
}

.mind-tab-submenu.is-left::before {
  left: auto;
  right: -10px;
}

.mind-tab-menu-enter-active,
.mind-tab-menu-leave-active {
  transition: opacity 0.12s ease, transform 0.12s ease;
  transform-origin: top left;
}

.mind-tab-menu-enter-from,
.mind-tab-menu-leave-to {
  opacity: 0;
  transform: translateY(-2px) scale(0.98);
}
</style>
