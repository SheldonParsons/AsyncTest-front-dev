<template>
  <div class="mind-outliner" :class="{ 'is-dark': isDark }" data-mind-scroll-overlay @pointerdown.stop @wheel.stop>
    <div class="mind-outliner__toolbar">
      <div class="mind-outliner__toolbar-left">
        <span class="mind-outliner__badge">
          <ListTree :size="14" :stroke-width="2" />
          <span>大纲视图</span>
        </span>
        <span class="mind-outliner__meta">共 {{ rows.length }} 个可见主题 · 支持 Enter 新增、Tab 降级、Shift+Tab 升级、Alt+↑/↓ 调序</span>
      </div>
      <div class="mind-outliner__toolbar-right">
        <button
          type="button"
          class="mind-outliner__tool-btn"
          title="全部展开"
          @click="emit('expandAll')"
        >
          <ChevronsUpDown :size="13" :stroke-width="2" />
          <span>全部展开</span>
        </button>
        <button
          type="button"
          class="mind-outliner__tool-btn"
          title="全部收起"
          @click="emit('collapseAll')"
        >
          <ChevronsDownUp :size="13" :stroke-width="2" />
          <span>全部收起</span>
        </button>
        <button
          type="button"
          class="mind-outliner__switch-btn"
          :title="`切换回导图画布 (${switchShortcutHint})`"
          @click="emit('switchToCanvas')"
        >
          <GitBranch :size="13" :stroke-width="2" />
          <span>返回导图</span>
        </button>
      </div>
    </div>

    <div ref="listRef" class="mind-outliner__list" role="tree" aria-label="思维导图大纲" @scroll.passive="onListScroll">
      <div
        class="mind-outliner__sheet"
        :style="isVirtualized ? { paddingTop: `${virtualTopSpacerPx + 14}px`, paddingBottom: `${virtualBottomSpacerPx + 24}px` } : undefined"
      >
        <div
          v-for="row in renderedRows"
          :key="row.nodeId"
          class="mind-outliner__row"
          :class="{
            'is-root': row.depth === 0,
            'is-secondary': row.depth === 1,
            'is-selected': selectedNodeId === row.nodeId,
            'is-drop-before': dragOverState?.nodeId === row.nodeId && dragOverState.position === 'before',
            'is-drop-inside': dragOverState?.nodeId === row.nodeId && dragOverState.position === 'inside',
            'is-drop-after': dragOverState?.nodeId === row.nodeId && dragOverState.position === 'after',
          }"
          :style="{ paddingLeft: `${Math.min(row.depth, 10) * 24 + 12}px` }"
          :draggable="row.depth > 0"
          role="treeitem"
          :aria-expanded="row.hasChildren ? !row.collapsed : undefined"
          @click="emit('selectNode', row.nodeId)"
          @dragstart="onRowDragStart($event, row)"
          @dragover.prevent="onRowDragOver($event, row)"
          @dragleave="onRowDragLeave(row)"
          @drop.prevent="onRowDrop($event, row)"
          @dragend="onRowDragEnd"
        >
          <button
            v-if="row.hasChildren"
            type="button"
            class="mind-outliner__chevron"
            :aria-label="row.collapsed ? '展开分支' : '折叠分支'"
            @click.stop="emit('toggleCollapse', row.nodeId)"
          >
            <ChevronRight v-if="row.collapsed" :size="14" :stroke-width="2" />
            <ChevronDown v-else :size="14" :stroke-width="2" />
          </button>
          <span v-else class="mind-outliner__bullet" :style="{ backgroundColor: row.accentColor }" aria-hidden="true" />

          <span v-if="row.markers.length" class="mind-outliner__markers">
            <img
              v-for="marker in row.markers"
              :key="marker.key"
              :src="marker.src"
              :alt="marker.label"
              :title="marker.label"
              class="mind-outliner__marker-img"
            />
          </span>

          <textarea
            :ref="(el) => setInputRef(row.nodeId, el as HTMLTextAreaElement | null)"
            :value="draftTextById[row.nodeId] ?? row.text"
            rows="1"
            spellcheck="false"
            class="mind-outliner__input"
            :class="{
              'is-root': row.depth === 0,
              'is-secondary': row.depth === 1,
            }"
            placeholder="输入主题内容…"
            @focus="onInputFocus(row)"
            @input="onInputChange(row.nodeId, $event)"
            @blur="commitInputIfDirty(row.nodeId, row.text)"
            @keydown="onInputKeyDown($event, row, row.rowIndex)"
          />

          <span v-if="row.labels.length" class="mind-outliner__labels">
            <button
              v-for="label in row.labels"
              :key="label"
              type="button"
              class="mind-outliner__label-pill"
              :style="getLabelPillStyle(label)"
              :title="`点击管理标签：${label}`"
              @click.stop="emit('editLabels', { nodeId: row.nodeId, x: $event.clientX, y: $event.clientY })"
            >
              {{ label }}
            </button>
          </span>

          <span v-if="row.collapsed && row.descendantCount > 0" class="mind-outliner__collapsed-pill">
            +{{ row.descendantCount }}
          </span>

          <div class="mind-outliner__badges">
            <button
              v-if="row.hasNote"
              type="button"
              class="mind-outliner__acc-btn mind-outliner__acc-btn--note"
              :title="row.notePreview"
              aria-label="编辑节点备注"
              @click.stop="emit('editNote', { nodeId: row.nodeId, x: $event.clientX, y: $event.clientY })"
            >
              <FileText :size="12" :stroke-width="2" />
            </button>
            <button
              v-if="row.hasHref"
              type="button"
              class="mind-outliner__acc-btn mind-outliner__acc-btn--link"
              :title="row.href"
              aria-label="打开超链接"
              @click.stop="emit('openHref', row.href)"
            >
              <ExternalLink :size="12" :stroke-width="2" />
            </button>
          </div>

          <div class="mind-outliner__row-actions">
            <button
              type="button"
              class="mind-outliner__row-btn"
              title="新增子主题"
              aria-label="新增子主题"
              @click.stop="handleAddChildClick(row.nodeId)"
            >
              <Plus :size="13" :stroke-width="2" />
            </button>
            <button
              type="button"
              class="mind-outliner__row-btn"
              title="管理自由标签"
              aria-label="管理自由标签"
              @click.stop="emit('editLabels', { nodeId: row.nodeId, x: $event.clientX, y: $event.clientY })"
            >
              <Tag :size="12" :stroke-width="2" />
            </button>
            <button
              type="button"
              class="mind-outliner__row-btn"
              title="添加/编辑备注"
              aria-label="编辑备注"
              @click.stop="emit('editNote', { nodeId: row.nodeId, x: $event.clientX, y: $event.clientY })"
            >
              <FileText :size="12" :stroke-width="2" />
            </button>
            <button
              type="button"
              class="mind-outliner__row-btn"
              title="添加/编辑超链接"
              aria-label="编辑超链接"
              @click.stop="emit('editLink', { nodeId: row.nodeId, x: $event.clientX, y: $event.clientY })"
            >
              <ExternalLink :size="12" :stroke-width="2" />
            </button>
            <button
              type="button"
              class="mind-outliner__row-btn"
              title="在导图中定位此节点"
              aria-label="在导图中定位"
              @click.stop="emit('focusInCanvas', row.nodeId)"
            >
              <Focus :size="12" :stroke-width="2" />
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, reactive, ref, watch } from 'vue';
import {
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  ExternalLink,
  FileText,
  Focus,
  GitBranch,
  ListTree,
  Plus,
  Tag,
} from '@/components/icons/lucide';
import { getNodeHref, getNodeLabels, getNodeNote, getNodePlainText, hasNodeHref, hasNodeNote } from '@/mind/core/nodeContent';
import { getActiveMind } from '../actions/useDocUtils';
import { resolveNodeMarkers } from '../nodeMarkers';
import { resolveNodeLabelColor } from '../nodeLabels';
import { getMindNodeDefaultVisualStyle } from '../nodeStyles';

export type OutlinerRow = {
  rowIndex: number;
  nodeId: string;
  parentId: string | null;
  indexInParent: number;
  depth: number;
  text: string;
  hasChildren: boolean;
  collapsed: boolean;
  descendantCount: number;
  markers: Array<{ key: string; label: string; src: string }>;
  labels: string[];
  hasNote: boolean;
  notePreview: string;
  hasHref: boolean;
  href: string;
  accentColor: string;
};

const props = defineProps<{
  doc: any;
  revision: number;
  selectedNodeId: string | null;
  isDark: boolean;
  focusNodeToken: { nodeId: string; seq: number } | null;
}>();

const emit = defineEmits<{
  selectNode: [nodeId: string];
  commitText: [payload: { nodeId: string; text: string }];
  addSiblingAfter: [nodeId: string];
  addChild: [nodeId: string];
  deleteNode: [payload: { nodeId: string; fallbackFocusId: string | null }];
  indentNode: [nodeId: string];
  outdentNode: [nodeId: string];
  reorderNode: [payload: { nodeId: string; direction: -1 | 1 }];
  moveNode: [payload: { sourceNodeId: string; targetNodeId: string; position: 'before' | 'inside' | 'after' }];
  toggleCollapse: [nodeId: string];
  expandAll: [];
  collapseAll: [];
  editNote: [payload: { nodeId: string; x: number; y: number }];
  editLink: [payload: { nodeId: string; x: number; y: number }];
  editLabels: [payload: { nodeId: string; x: number; y: number }];
  openHref: [href: string];
  focusInCanvas: [nodeId: string];
  switchToCanvas: [];
}>();

const isMac = computed(() => (window as any)?.electronAPI?.platform === 'darwin');
const switchShortcutHint = computed(() => (isMac.value ? '⇧⌘O' : 'Ctrl+Shift+O'));

const listRef = ref<HTMLDivElement | null>(null);
const listScrollTop = ref(0);
const listViewportHeight = ref(720);
const VIRTUALIZE_THRESHOLD = 200;
const ESTIMATED_ROW_HEIGHT_PX = 40;
const VIRTUAL_OVERSCAN_ROWS = 24;

const inputRefMap = new Map<string, HTMLTextAreaElement>();
const resizedTextByEl = new WeakMap<HTMLTextAreaElement, string>();
const draftTextById = reactive<Record<string, string>>({});
const draggedNodeId = ref<string | null>(null);
const dragOverState = ref<{ nodeId: string; position: 'before' | 'inside' | 'after' } | null>(null);

function onListScroll() {
  if (!listRef.value) return;
  listScrollTop.value = listRef.value.scrollTop;
  if (listRef.value.clientHeight > 0) {
    listViewportHeight.value = listRef.value.clientHeight;
  }
}

function setInputRef(nodeId: string, el: HTMLTextAreaElement | null) {
  if (el) {
    inputRefMap.set(nodeId, el);
    const currentValue = el.value;
    if (resizedTextByEl.get(el) !== currentValue) {
      resizedTextByEl.set(el, currentValue);
      autoResizeTextarea(el);
    }
  } else {
    inputRefMap.delete(nodeId);
  }
}

function autoResizeTextarea(el: HTMLTextAreaElement) {
  el.style.height = 'auto';
  el.style.height = `${Math.max(24, el.scrollHeight)}px`;
}

function getLabelPillStyle(label: string) {
  const p = resolveNodeLabelColor(label, props.isDark);
  return {
    backgroundColor: p.bg,
    borderColor: p.border,
    color: p.text,
  };
}

function buildDescendantCountMap(nodes: Record<string, any>, roots: any[]): Map<string, number> {
  const counts = new Map<string, number>();
  const visiting = new Set<string>();
  const dfs = (nodeId: string): number => {
    const cached = counts.get(nodeId);
    if (cached !== undefined) return cached;
    if (!nodeId || visiting.has(nodeId) || !nodes[nodeId]) return 0;
    visiting.add(nodeId);
    const children: string[] = Array.isArray(nodes[nodeId].children) ? nodes[nodeId].children : [];
    let total = 0;
    for (const cid of children) {
      if (!nodes[cid] || visiting.has(cid)) continue;
      total += 1 + dfs(cid);
    }
    visiting.delete(nodeId);
    counts.set(nodeId, total);
    return total;
  };
  for (const r of roots) {
    if (r?.rootId) dfs(r.rootId);
  }
  return counts;
}

const rows = computed<OutlinerRow[]>(() => {
  props.revision;
  const activeMind = getActiveMind(props.doc);
  const nodes = activeMind?.nodes ?? {};
  const roots = Array.isArray(activeMind?.roots) ? activeMind.roots : [];
  const descendantMap = buildDescendantCountMap(nodes, roots);
  const result: OutlinerRow[] = [];
  const visited = new Set<string>();

  const walk = (nodeId: string, parentId: string | null, indexInParent: number, depth: number) => {
    if (!nodeId || visited.has(nodeId) || !nodes[nodeId]) return;
    visited.add(nodeId);
    const node = nodes[nodeId];
    const children: string[] = Array.isArray(node.children) ? node.children.filter((id: string) => !!nodes[id]) : [];
    const visual = getMindNodeDefaultVisualStyle(props.doc, nodeId);
    const note = getNodeNote(node);
    result.push({
      rowIndex: result.length,
      nodeId,
      parentId,
      indexInParent,
      depth,
      text: getNodePlainText(node),
      hasChildren: children.length > 0,
      collapsed: !!node.collapsed,
      descendantCount: descendantMap.get(nodeId) ?? 0,
      markers: resolveNodeMarkers(node).map((m: any) => ({ key: m.key, label: m.label, src: m.src })),
      labels: getNodeLabels(node),
      hasNote: hasNodeNote(node),
      notePreview: note.length > 80 ? `${note.slice(0, 80)}…` : note,
      hasHref: hasNodeHref(node),
      href: getNodeHref(node),
      accentColor: visual.stroke || visual.fill || '#64748b',
    });
    if (!node.collapsed) {
      children.forEach((childId, idx) => walk(childId, nodeId, idx, depth + 1));
    }
  };

  roots.forEach((r: any, idx: number) => {
    if (r?.rootId) walk(r.rootId, null, idx, 0);
  });
  return result;
});

const isVirtualized = computed(() => rows.value.length > VIRTUALIZE_THRESHOLD);
const virtualRange = computed(() => {
  const total = rows.value.length;
  if (!isVirtualized.value) {
    return { start: 0, end: total };
  }
  const visibleCount = Math.max(20, Math.ceil(listViewportHeight.value / ESTIMATED_ROW_HEIGHT_PX));
  const firstVisible = Math.floor(Math.max(0, listScrollTop.value) / ESTIMATED_ROW_HEIGHT_PX);
  const start = Math.max(0, firstVisible - VIRTUAL_OVERSCAN_ROWS);
  const end = Math.min(total, firstVisible + visibleCount + VIRTUAL_OVERSCAN_ROWS);
  return { start, end };
});
const renderedRows = computed(() => {
  if (!isVirtualized.value) return rows.value;
  const { start, end } = virtualRange.value;
  return rows.value.slice(start, end);
});
const virtualTopSpacerPx = computed(() => (isVirtualized.value ? virtualRange.value.start * ESTIMATED_ROW_HEIGHT_PX : 0));
const virtualBottomSpacerPx = computed(() =>
  isVirtualized.value ? Math.max(0, (rows.value.length - virtualRange.value.end) * ESTIMATED_ROW_HEIGHT_PX) : 0
);

watch(
  rows,
  (nextRows) => {
    const activeIds = new Set(nextRows.map((r) => r.nodeId));
    for (const key of Object.keys(draftTextById)) {
      if (!activeIds.has(key)) delete draftTextById[key];
    }
    const dirtyResizeEls: HTMLTextAreaElement[] = [];
    for (const row of nextRows) {
      const el = inputRefMap.get(row.nodeId);
      if (document.activeElement !== el) {
        draftTextById[row.nodeId] = row.text;
      }
      if (el && resizedTextByEl.get(el) !== row.text) {
        resizedTextByEl.set(el, row.text);
        dirtyResizeEls.push(el);
      }
    }
    if (dirtyResizeEls.length) {
      void nextTick(() => {
        for (const el of dirtyResizeEls) autoResizeTextarea(el);
      });
    }
  },
  { immediate: true }
);

async function scrollAndFocusRowIndex(index: number) {
  const target = rows.value[index];
  if (!target) return;
  if (isVirtualized.value && listRef.value) {
    const { start, end } = virtualRange.value;
    if (index < start || index >= end) {
      const targetScroll = Math.max(0, index * ESTIMATED_ROW_HEIGHT_PX - listViewportHeight.value / 3);
      listRef.value.scrollTop = targetScroll;
      listScrollTop.value = targetScroll;
      await nextTick();
    }
  }
  const el = inputRefMap.get(target.nodeId);
  if (el) {
    el.focus();
    const len = el.value.length;
    el.setSelectionRange(len, len);
    el.scrollIntoView({ block: 'nearest' });
  }
}

watch(
  () => props.focusNodeToken,
  async (token) => {
    if (!token?.nodeId) return;
    await nextTick();
    const idx = rows.value.findIndex((r) => r.nodeId === token.nodeId);
    if (idx >= 0) {
      await scrollAndFocusRowIndex(idx);
    }
  }
);

function onInputFocus(row: OutlinerRow) {
  emit('selectNode', row.nodeId);
  if (!(row.nodeId in draftTextById)) {
    draftTextById[row.nodeId] = row.text;
  }
}

function onInputChange(nodeId: string, event: Event) {
  const el = event.target as HTMLTextAreaElement;
  draftTextById[nodeId] = el.value;
  resizedTextByEl.set(el, el.value);
  autoResizeTextarea(el);
}

function commitInputIfDirty(nodeId: string, originalText: string) {
  const draft = draftTextById[nodeId];
  if (typeof draft === 'string' && draft !== originalText) {
    emit('commitText', { nodeId, text: draft });
  }
}

function focusRowByIndex(index: number) {
  void scrollAndFocusRowIndex(index);
}

function handleAddChildClick(nodeId: string) {
  const row = rows.value.find((r) => r.nodeId === nodeId);
  if (row) commitInputIfDirty(row.nodeId, row.text);
  emit('addChild', nodeId);
}

function onInputKeyDown(event: KeyboardEvent, row: OutlinerRow, rowIndex: number) {
  if (event.isComposing) return;
  const isMod = event.metaKey || event.ctrlKey;

  if (event.key === 'Enter' && !event.shiftKey && !isMod && !event.altKey) {
    event.preventDefault();
    commitInputIfDirty(row.nodeId, row.text);
    if (row.depth === 0) emit('addChild', row.nodeId);
    else emit('addSiblingAfter', row.nodeId);
    return;
  }

  if (event.key === 'Tab' && !isMod && !event.altKey) {
    event.preventDefault();
    commitInputIfDirty(row.nodeId, row.text);
    if (event.shiftKey) emit('outdentNode', row.nodeId);
    else emit('indentNode', row.nodeId);
    return;
  }

  if (event.altKey && !isMod && !event.shiftKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
    event.preventDefault();
    commitInputIfDirty(row.nodeId, row.text);
    emit('reorderNode', { nodeId: row.nodeId, direction: event.key === 'ArrowUp' ? -1 : 1 });
    return;
  }

  if (!event.altKey && !isMod && !event.shiftKey && event.key === 'ArrowUp') {
    const el = event.target as HTMLTextAreaElement;
    if (el.selectionStart === 0 && el.selectionEnd === 0 && rowIndex > 0) {
      event.preventDefault();
      commitInputIfDirty(row.nodeId, row.text);
      focusRowByIndex(rowIndex - 1);
    }
    return;
  }

  if (!event.altKey && !isMod && !event.shiftKey && event.key === 'ArrowDown') {
    const el = event.target as HTMLTextAreaElement;
    if (el.selectionStart === el.value.length && rowIndex < rows.value.length - 1) {
      event.preventDefault();
      commitInputIfDirty(row.nodeId, row.text);
      focusRowByIndex(rowIndex + 1);
    }
    return;
  }

  if (event.key === 'Backspace' && !isMod && !event.altKey && row.depth > 0) {
    const currentVal = draftTextById[row.nodeId] ?? row.text;
    if (currentVal.length === 0) {
      event.preventDefault();
      const prevRow = rows.value[Math.max(0, rowIndex - 1)];
      emit('deleteNode', { nodeId: row.nodeId, fallbackFocusId: prevRow?.nodeId ?? null });
    }
  }
}

function onRowDragStart(event: DragEvent, row: OutlinerRow) {
  if (row.depth === 0) {
    event.preventDefault();
    return;
  }
  draggedNodeId.value = row.nodeId;
  event.dataTransfer?.setData('text/plain', row.nodeId);
  if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
}

function onRowDragOver(event: DragEvent, row: OutlinerRow) {
  if (!draggedNodeId.value || draggedNodeId.value === row.nodeId) return;
  const target = event.currentTarget as HTMLElement | null;
  if (!target) return;
  const rect = target.getBoundingClientRect();
  const ratio = (event.clientY - rect.top) / Math.max(1, rect.height);
  const position: 'before' | 'inside' | 'after' =
    row.depth === 0 ? 'inside' : ratio < 0.28 ? 'before' : ratio > 0.72 ? 'after' : 'inside';
  dragOverState.value = { nodeId: row.nodeId, position };
}

function onRowDragLeave(row: OutlinerRow) {
  if (dragOverState.value?.nodeId === row.nodeId) {
    dragOverState.value = null;
  }
}

function onRowDrop(event: DragEvent, row: OutlinerRow) {
  const sourceId = draggedNodeId.value;
  const state = dragOverState.value;
  draggedNodeId.value = null;
  dragOverState.value = null;
  if (!sourceId || !state || sourceId === row.nodeId) return;
  emit('moveNode', {
    sourceNodeId: sourceId,
    targetNodeId: row.nodeId,
    position: state.position,
  });
}

function onRowDragEnd() {
  draggedNodeId.value = null;
  dragOverState.value = null;
}
</script>

<style scoped lang="scss">
.mind-outliner {
  position: absolute;
  inset: 0;
  z-index: 35;
  display: flex;
  flex-direction: column;
  background: #f8fafc;
  color: #0f172a;
}

.mind-outliner.is-dark {
  background: #161b22;
  color: #e6edf3;
}

.mind-outliner__toolbar {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 20px;
  border-bottom: 1px solid rgba(15, 23, 42, 0.08);
  background: rgba(255, 255, 255, 0.9);
  backdrop-filter: blur(12px);
}

.mind-outliner.is-dark .mind-outliner__toolbar {
  background: rgba(22, 27, 34, 0.92);
  border-bottom-color: rgba(255, 255, 255, 0.08);
}

.mind-outliner__toolbar-left {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.mind-outliner__badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px;
  border-radius: 999px;
  background: rgba(37, 99, 235, 0.1);
  color: #2563eb;
  font-size: 12px;
  font-weight: 600;
  flex-shrink: 0;
}

.mind-outliner.is-dark .mind-outliner__badge {
  background: rgba(96, 165, 250, 0.16);
  color: #60a5fa;
}

.mind-outliner__meta {
  font-size: 12px;
  color: #64748b;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.mind-outliner.is-dark .mind-outliner__meta {
  color: #8b949e;
}

.mind-outliner__toolbar-right {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

.mind-outliner__tool-btn,
.mind-outliner__switch-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 5px 10px;
  border-radius: 8px;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  transition: background-color 0.14s ease, border-color 0.14s ease;
}

.mind-outliner__tool-btn {
  border: 1px solid rgba(15, 23, 42, 0.1);
  background: #ffffff;
  color: #334155;
  &:hover {
    background: #f1f5f9;
  }
}

.mind-outliner.is-dark .mind-outliner__tool-btn {
  border-color: rgba(255, 255, 255, 0.12);
  background: #21262d;
  color: #c9d1d9;
  &:hover {
    background: #30363d;
  }
}

.mind-outliner__switch-btn {
  border: 1px solid #2563eb;
  background: #2563eb;
  color: #ffffff;
  &:hover {
    background: #1d4ed8;
  }
}

.mind-outliner__list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 24px 20px 64px;
}

.mind-outliner__sheet {
  max-width: 860px;
  margin: 0 auto;
  padding: 20px 18px;
  border-radius: 16px;
  border: 1px solid rgba(15, 23, 42, 0.08);
  background: #ffffff;
  box-shadow: 0 8px 30px rgba(15, 23, 42, 0.04);
}

.mind-outliner.is-dark .mind-outliner__sheet {
  background: #0d1117;
  border-color: rgba(255, 255, 255, 0.08);
  box-shadow: 0 8px 30px rgba(0, 0, 0, 0.35);
}

.mind-outliner__row {
  position: relative;
  display: flex;
  align-items: flex-start;
  gap: 6px;
  padding-top: 5px;
  padding-bottom: 5px;
  padding-right: 10px;
  border-radius: 8px;
  transition: background-color 0.12s ease;

  &:hover {
    background: rgba(15, 23, 42, 0.035);
    .mind-outliner__row-actions {
      opacity: 1;
    }
  }

  &.is-selected {
    background: rgba(37, 99, 235, 0.07);
  }

  &.is-drop-before {
    box-shadow: inset 0 2px 0 #2563eb;
  }

  &.is-drop-after {
    box-shadow: inset 0 -2px 0 #2563eb;
  }

  &.is-drop-inside {
    background: rgba(37, 99, 235, 0.14);
  }
}

.mind-outliner.is-dark .mind-outliner__row {
  &:hover {
    background: rgba(255, 255, 255, 0.05);
  }
  &.is-selected {
    background: rgba(59, 130, 246, 0.15);
  }
}

.mind-outliner__chevron {
  width: 20px;
  height: 24px;
  border: 0;
  background: transparent;
  color: #64748b;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  flex-shrink: 0;
  border-radius: 5px;
  &:hover {
    background: rgba(15, 23, 42, 0.07);
    color: #0f172a;
  }
}

.mind-outliner.is-dark .mind-outliner__chevron {
  color: #8b949e;
  &:hover {
    background: rgba(255, 255, 255, 0.1);
    color: #f0f6fc;
  }
}

.mind-outliner__bullet {
  width: 6px;
  height: 6px;
  border-radius: 999px;
  margin: 9px 7px 0;
  flex-shrink: 0;
}

.mind-outliner__markers {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  margin-top: 4px;
  flex-shrink: 0;
}

.mind-outliner__marker-img {
  width: 16px;
  height: 16px;
  object-fit: contain;
}

.mind-outliner__input {
  flex: 1;
  min-width: 0;
  border: 0;
  outline: none;
  background: transparent;
  color: inherit;
  font-family: -apple-system, BlinkMacSystemFont, 'PingFang SC', 'Microsoft YaHei', sans-serif;
  font-size: 14px;
  line-height: 24px;
  resize: none;
  overflow: hidden;
  padding: 0;
  margin: 0;

  &.is-root {
    font-size: 20px;
    font-weight: 700;
    line-height: 30px;
  }

  &.is-secondary {
    font-size: 15.5px;
    font-weight: 600;
    line-height: 25px;
  }
}

.mind-outliner__collapsed-pill {
  margin-top: 3px;
  padding: 1px 6px;
  border-radius: 999px;
  background: rgba(100, 116, 139, 0.14);
  color: #475569;
  font-size: 11px;
  font-weight: 600;
  flex-shrink: 0;
}

.mind-outliner.is-dark .mind-outliner__collapsed-pill {
  background: rgba(148, 163, 184, 0.2);
  color: #cbd5e1;
}

.mind-outliner__badges {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-top: 2px;
  flex-shrink: 0;
}

.mind-outliner__acc-btn {
  width: 20px;
  height: 20px;
  border-radius: 5px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  padding: 0;
}

.mind-outliner__labels {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 2px;
  flex-shrink: 0;
  max-width: 240px;
}

.mind-outliner__label-pill {
  padding: 1px 7px;
  border-radius: 999px;
  border: 1px solid transparent;
  font-size: 11px;
  font-weight: 500;
  line-height: 1.45;
  cursor: pointer;
  white-space: nowrap;
}

.mind-outliner__acc-btn--note {
  border: 1px solid rgba(217, 119, 6, 0.4);
  background: #fffbeb;
  color: #d97706;
}

.mind-outliner__acc-btn--link {
  border: 1px solid rgba(37, 99, 235, 0.4);
  background: #eff6ff;
  color: #2563eb;
}

.mind-outliner__row-actions {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  opacity: 0;
  margin-top: 1px;
  flex-shrink: 0;
  transition: opacity 0.12s ease;
}

.mind-outliner__row-btn {
  width: 22px;
  height: 22px;
  border: 0;
  border-radius: 5px;
  background: transparent;
  color: #64748b;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  &:hover {
    background: rgba(15, 23, 42, 0.08);
    color: #0f172a;
  }
}

.mind-outliner.is-dark .mind-outliner__row-btn {
  color: #8b949e;
  &:hover {
    background: rgba(255, 255, 255, 0.1);
    color: #f0f6fc;
  }
}
</style>
