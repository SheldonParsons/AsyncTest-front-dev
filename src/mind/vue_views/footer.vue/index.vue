<template>
    <div class="footer-container">
        <div class="footer-board-tabs">
            <div
                v-for="board in boards"
                :key="board.id"
                class="footer-board-tab-shell"
            >
                <input
                    v-if="editingBoardId === board.id"
                    :ref="setRenameInputRef"
                    v-model="editingTitle"
                    class="footer-board-input"
                    type="text"
                    spellcheck="false"
                    @click.stop
                    @keydown.enter.prevent="commitRename(board)"
                    @keydown.esc.prevent="cancelRename"
                    @blur="commitRename(board)"
                />
                <button
                    v-else
                    class="footer-board-tab"
                    :class="{
                        'is-active': activeBoardId === board.id,
                        'is-context-open': boardMenu.open && boardMenu.boardId === board.id,
                    }"
                    type="button"
                    :title="board.title"
                    @click="emit('switchBoard', board.id)"
                    @dblclick.stop.prevent="startRename(board)"
                    @contextmenu.prevent.stop="openBoardContextMenu($event, board)"
                >
                    <span class="footer-board-tab-label">{{ board.title }}</span>
                </button>
            </div>
            <button
                class="footer-board-add-btn"
                type="button"
                aria-label="新增画板"
                :disabled="!canAddBoard"
                :title="canAddBoard ? '新增画板' : `最多支持 ${maxBoards} 个画板（兼容 XMind 导出）`"
                @click="emit('addBoard')"
            >
                <Plus :size="13" :stroke-width="2" />
            </button>
        </div>

        <div v-if="!hasLocalFileBinding" class="footer-warning-text">
            当前文件未保存到本地，或仅保存在远程文件中。
        </div>

        <div class="footer-right">
            <div class="footer-node-count">
                {{ footerCountText }}
            </div>

            <span class="footer-divider" aria-hidden="true"></span>

            <div class="footer-view-tools">
                <div class="footer-view-switch" role="tablist" aria-label="视图切换">
                    <button
                        class="footer-view-switch-btn"
                        :class="{ 'is-active': viewMode === 'canvas' }"
                        type="button"
                        role="tab"
                        :aria-selected="viewMode === 'canvas'"
                        title="思维导图画布 (⇧⌘O)"
                        @click="emit('setViewMode', 'canvas')"
                    >
                        <GitBranch :size="12" :stroke-width="2" />
                        <span>导图</span>
                    </button>
                    <button
                        class="footer-view-switch-btn"
                        :class="{ 'is-active': viewMode === 'outliner' }"
                        type="button"
                        role="tab"
                        :aria-selected="viewMode === 'outliner'"
                        title="大纲视图 (⇧⌘O)"
                        @click="emit('setViewMode', 'outliner')"
                    >
                        <ListTree :size="12" :stroke-width="2" />
                        <span>大纲</span>
                    </button>
                </div>

                <div ref="levelWrapperRef" class="footer-popover-wrapper">
                    <button
                        class="footer-tool-btn"
                        :class="{ 'is-active': showLevelPopover }"
                        type="button"
                        aria-label="按层级展开或折叠"
                        title="按层级展开/折叠"
                        @click.stop="toggleLevelPopover"
                    >
                        <ListTree :size="14" :stroke-width="1.9" />
                    </button>
                    <div v-if="showLevelPopover" class="footer-up-popover footer-level-popover" @click.stop>
                        <button class="footer-popover-item" type="button" @click="selectExpandLevel('all')">
                            <span>全部展开</span>
                        </button>
                        <button class="footer-popover-item" type="button" @click="selectExpandLevel(1)">
                            <span>展开至 1 级</span>
                        </button>
                        <button class="footer-popover-item" type="button" @click="selectExpandLevel(2)">
                            <span>展开至 2 级</span>
                        </button>
                        <button class="footer-popover-item" type="button" @click="selectExpandLevel(3)">
                            <span>展开至 3 级</span>
                        </button>
                        <div class="footer-popover-divider" />
                        <button class="footer-popover-item" type="button" @click="selectExpandLevel(0)">
                            <span>折叠至根节点</span>
                        </button>
                    </div>
                </div>

                <button
                    class="footer-tool-btn"
                    :class="{ 'is-active': showMinimap }"
                    type="button"
                    aria-label="切换画布小地图"
                    :title="showMinimap ? '隐藏小地图' : '显示小地图'"
                    @click="emit('toggleMinimap')"
                >
                    <MapIcon :size="14" :stroke-width="1.9" />
                </button>

                <button
                    class="footer-tool-btn"
                    type="button"
                    aria-label="进入专注评审模式"
                    :title="`专注评审模式 (${zenShortcutHint})`"
                    @click="emit('toggleZenMode')"
                >
                    <Maximize2 :size="14" :stroke-width="1.9" />
                </button>

                <button
                    class="footer-tool-btn"
                    type="button"
                    aria-label="快捷键速查"
                    title="快捷键速查 (?)"
                    @click="emit('toggleShortcuts')"
                >
                    <Keyboard :size="14" :stroke-width="1.9" />
                </button>
            </div>

            <span class="footer-divider" aria-hidden="true"></span>

            <div class="footer-zoom-controls">
                <button
                    class="footer-zoom-btn"
                    type="button"
                    aria-label="缩小画布"
                    title="缩小"
                    :disabled="scalePercent <= MIN_PERCENT"
                    @click="stepZoom(-STEP)"
                >
                    <Minus :size="13" :stroke-width="2" />
                </button>
                <div ref="zoomWrapperRef" class="footer-zoom-value-wrapper" @click.stop="toggleZoomPopover">
                    <span class="footer-zoom-value">{{ scalePercent }}%</span>
                    <div v-if="showZoomPopover" class="footer-up-popover footer-zoom-popover" @click.stop>
                        <button class="footer-popover-item" type="button" @click="triggerFitToCanvas">
                            <Maximize2 :size="13" :stroke-width="1.9" />
                            <span class="footer-popover-label">适应画布</span>
                            <span class="footer-popover-hint">{{ fitShortcutHint }}</span>
                        </button>
                        <button class="footer-popover-item" type="button" @click="triggerCenterOnRoot">
                            <Crosshair :size="13" :stroke-width="1.9" />
                            <span class="footer-popover-label">居中根节点</span>
                            <span class="footer-popover-hint">{{ centerShortcutHint }}</span>
                        </button>
                        <div class="footer-popover-divider" />
                        <button
                            v-for="opt in popoverOptions"
                            :key="opt"
                            class="footer-zoom-option"
                            :class="{ 'is-current': opt === scalePercent }"
                            type="button"
                            @click="selectZoom(opt)"
                        >
                            <span>{{ opt }}%</span>
                            <span v-if="opt === scalePercent" class="footer-zoom-current-tag">当前</span>
                        </button>
                    </div>
                </div>
                <button
                    class="footer-zoom-btn"
                    type="button"
                    aria-label="放大画布"
                    title="放大"
                    :disabled="scalePercent >= MAX_PERCENT"
                    @click="stepZoom(STEP)"
                >
                    <Plus :size="13" :stroke-width="2" />
                </button>
            </div>
        </div>

        <Teleport to="body">
            <div
                v-if="boardMenu.open && contextBoard"
                ref="boardMenuRef"
                class="footer-board-context-menu"
                :style="boardMenuStyle"
                role="menu"
                @click.stop
                @contextmenu.prevent
            >
                <button class="footer-board-menu-item" type="button" role="menuitem" @click="handleBoardMenuRename">
                    <Pencil :size="13" :stroke-width="1.9" />
                    <span>重命名</span>
                </button>
                <button
                    class="footer-board-menu-item"
                    type="button"
                    role="menuitem"
                    :disabled="!canAddBoard"
                    @click="handleBoardMenuDuplicate"
                >
                    <Copy :size="13" :stroke-width="1.9" />
                    <span>复制画板</span>
                    <span v-if="!canAddBoard" class="footer-board-menu-hint">上限 {{ maxBoards }} 个</span>
                </button>
                <div class="footer-board-menu-divider" />
                <button
                    class="footer-board-menu-item footer-board-menu-item--danger"
                    type="button"
                    role="menuitem"
                    :disabled="boards.length <= 1"
                    @click="handleBoardMenuDelete"
                >
                    <Trash2 :size="13" :stroke-width="1.9" />
                    <span>删除画板</span>
                </button>
            </div>
        </Teleport>
    </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import { Copy, Crosshair, GitBranch, Keyboard, ListTree, MapIcon, Maximize2, Minus, Pencil, Plus, Trash2 } from '@/components/icons/lucide';

const MIN_PERCENT = 10;
const MAX_PERCENT = 400;
const STEP = 5;
const PRESETS = [10, 25, 50, 80, 100, 120, 150, 200, 300, 400];

export type FooterBoardItem = {
    id: string;
    title: string;
    nodeCount?: number;
};

const props = withDefaults(defineProps<{
    totalNodes?: number;
    selectedNodes?: number;
    boards?: FooterBoardItem[];
    activeBoardId?: string | null;
    maxBoards?: number;
    hasLocalFileBinding?: boolean;
    scale?: number;
    showMinimap?: boolean;
    viewMode?: 'canvas' | 'outliner';
}>(), {
    totalNodes: 0,
    selectedNodes: 0,
    boards: () => [],
    activeBoardId: null,
    maxBoards: 3,
    hasLocalFileBinding: false,
    scale: 1,
    showMinimap: false,
    viewMode: 'canvas',
});

const emit = defineEmits<{
    (event: 'switchBoard', boardId: string): void;
    (event: 'renameBoard', payload: { boardId: string; title: string }): void;
    (event: 'addBoard'): void;
    (event: 'duplicateBoard', boardId: string): void;
    (event: 'deleteBoard', boardId: string): void;
    (event: 'zoomTo', scale: number): void;
    (event: 'fitToCanvas'): void;
    (event: 'centerOnRoot'): void;
    (event: 'expandToLevel', level: number | 'all'): void;
    (event: 'toggleMinimap'): void;
    (event: 'toggleZenMode'): void;
    (event: 'toggleShortcuts'): void;
    (event: 'setViewMode', mode: 'canvas' | 'outliner'): void;
}>();

const isMac = computed(() => (window as any)?.electronAPI?.platform === 'darwin');
const centerShortcutHint = computed(() => (isMac.value ? '⌘0' : 'Ctrl+0'));
const fitShortcutHint = computed(() => (isMac.value ? '⇧⌘0' : 'Ctrl+Shift+0'));
const zenShortcutHint = computed(() => (isMac.value ? '⇧⌘\\' : 'Ctrl+Shift+\\'));
const canAddBoard = computed(() => props.boards.length < props.maxBoards);
const scalePercent = computed(() => Math.round(props.scale * 100));

const popoverOptions = computed(() => {
    const current = scalePercent.value;
    const set = new Set(PRESETS);
    set.add(current);
    return [...set].sort((a, b) => a - b);
});

const footerCountText = computed(() => {
    if (props.selectedNodes > 0) return `主题 ${props.selectedNodes}/${props.totalNodes}`;
    return `主题 ${props.totalNodes}`;
});

function stepZoom(delta: number) {
    const next = Math.min(MAX_PERCENT, Math.max(MIN_PERCENT, scalePercent.value + delta));
    emit('zoomTo', next / 100);
}

function selectZoom(percent: number) {
    emit('zoomTo', percent / 100);
    showZoomPopover.value = false;
}

function triggerFitToCanvas() {
    emit('fitToCanvas');
    showZoomPopover.value = false;
}

function triggerCenterOnRoot() {
    emit('centerOnRoot');
    showZoomPopover.value = false;
}

function selectExpandLevel(level: number | 'all') {
    emit('expandToLevel', level);
    showLevelPopover.value = false;
}

// Popovers
const showZoomPopover = ref(false);
const showLevelPopover = ref(false);
const zoomWrapperRef = ref<HTMLElement | null>(null);
const levelWrapperRef = ref<HTMLElement | null>(null);

function toggleZoomPopover() {
    showLevelPopover.value = false;
    closeBoardContextMenu();
    showZoomPopover.value = !showZoomPopover.value;
}

function toggleLevelPopover() {
    showZoomPopover.value = false;
    closeBoardContextMenu();
    showLevelPopover.value = !showLevelPopover.value;
}

// Board context menu
const boardMenuRef = ref<HTMLElement | null>(null);
const boardMenu = reactive({
    open: false,
    boardId: '',
    x: 0,
    y: 0,
});
const contextBoard = computed(() => props.boards.find((b) => b.id === boardMenu.boardId) ?? null);
const boardMenuStyle = computed(() => ({
    left: `${boardMenu.x}px`,
    top: `${boardMenu.y}px`,
}));

function closeBoardContextMenu() {
    boardMenu.open = false;
    boardMenu.boardId = '';
}

function openBoardContextMenu(event: MouseEvent, board: FooterBoardItem) {
    showZoomPopover.value = false;
    showLevelPopover.value = false;
    boardMenu.boardId = board.id;
    boardMenu.open = true;
    const menuWidth = 166;
    const menuHeight = 114;
    const pad = 8;
    const x = Math.min(Math.max(pad, event.clientX), Math.max(pad, window.innerWidth - menuWidth - pad));
    const y = Math.max(pad, event.clientY - menuHeight - 6);
    boardMenu.x = x;
    boardMenu.y = y;
}

function handleBoardMenuRename() {
    const target = contextBoard.value;
    closeBoardContextMenu();
    if (target) startRename(target);
}

function handleBoardMenuDuplicate() {
    const target = contextBoard.value;
    closeBoardContextMenu();
    if (target && canAddBoard.value) emit('duplicateBoard', target.id);
}

function handleBoardMenuDelete() {
    const target = contextBoard.value;
    closeBoardContextMenu();
    if (target && props.boards.length > 1) emit('deleteBoard', target.id);
}

function onGlobalPointerDown(e: Event) {
    const target = e.target as Node | null;
    if (showZoomPopover.value && zoomWrapperRef.value && !zoomWrapperRef.value.contains(target)) {
        showZoomPopover.value = false;
    }
    if (showLevelPopover.value && levelWrapperRef.value && !levelWrapperRef.value.contains(target)) {
        showLevelPopover.value = false;
    }
    if (boardMenu.open && boardMenuRef.value && !boardMenuRef.value.contains(target)) {
        closeBoardContextMenu();
    }
}

function onGlobalKeyDown(e: KeyboardEvent) {
    if (e.key === 'Escape') {
        showZoomPopover.value = false;
        showLevelPopover.value = false;
        closeBoardContextMenu();
    }
}

onMounted(() => {
    document.addEventListener('pointerdown', onGlobalPointerDown, true);
    window.addEventListener('keydown', onGlobalKeyDown, true);
});
onBeforeUnmount(() => {
    document.removeEventListener('pointerdown', onGlobalPointerDown, true);
    window.removeEventListener('keydown', onGlobalKeyDown, true);
});

// Board inline rename
const editingBoardId = ref<string | null>(null);
const editingTitle = ref('');
const renameInputRef = ref<HTMLInputElement | null>(null);

function setRenameInputRef(el: Element | null) {
    renameInputRef.value = el instanceof HTMLInputElement ? el : null;
}

function startRename(board: FooterBoardItem) {
    editingBoardId.value = board.id;
    editingTitle.value = board.title;
    void nextTick(() => {
        renameInputRef.value?.focus();
        renameInputRef.value?.select();
    });
}

function cancelRename() {
    editingBoardId.value = null;
    editingTitle.value = '';
}

function commitRename(board: FooterBoardItem) {
    if (editingBoardId.value !== board.id) return;
    const title = editingTitle.value.trim();
    if (title && title !== board.title) {
        emit('renameBoard', {
            boardId: board.id,
            title,
        });
    }
    cancelRename();
}
</script>

<style lang="scss" scoped>
.footer-container {
    height: 38px;
    box-sizing: border-box;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 5px 14px 7px;
}

.footer-board-tabs {
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 6px;
    overflow-x: auto;
    scrollbar-width: none;
}

.footer-board-tabs::-webkit-scrollbar {
    display: none;
}

.footer-board-tab-shell {
    flex: 0 0 auto;
    width: 98px;
}

.footer-board-tab,
.footer-board-input {
    width: 100%;
    height: 24px;
    padding: 0 9px;
    box-sizing: border-box;
    border-radius: 8px;
    font-size: 12px;
    line-height: 24px;
}

.footer-board-tab {
    border: 1px solid rgba(148, 163, 184, 0.28);
    background: rgba(255, 255, 255, 0.78);
    color: rgba(23, 32, 51, 0.7);
    cursor: pointer;
    transition: background-color 0.16s ease, border-color 0.16s ease, color 0.16s ease;
    display: inline-flex;
    align-items: center;
    justify-content: center;
}

.footer-board-tab:hover,
.footer-board-tab.is-context-open {
    background: rgba(255, 255, 255, 0.96);
    border-color: rgba(100, 116, 139, 0.34);
    color: rgba(23, 32, 51, 0.92);
}

.footer-board-tab.is-active {
    background: #111111;
    border-color: #111111;
    color: #ffffff;
}

.footer-board-tab-label {
    display: block;
    width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.footer-board-input {
    border: 1px solid rgba(17, 17, 17, 0.22);
    background: #ffffff;
    color: #111111;
    outline: none;
    box-shadow: 0 0 0 2px rgba(17, 17, 17, 0.06);
}

.footer-board-input:focus {
    border-color: rgba(17, 17, 17, 0.52);
    box-shadow: 0 0 0 2px rgba(17, 17, 17, 0.08);
}

.footer-board-add-btn {
    flex: 0 0 auto;
    width: 24px;
    height: 24px;
    padding: 0;
    border: 1px solid rgba(148, 163, 184, 0.28);
    border-radius: 7px;
    background: rgba(255, 255, 255, 0.7);
    color: rgba(23, 32, 51, 0.7);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    transition: background-color 0.14s ease, color 0.14s ease, border-color 0.14s ease;

    &:hover:not(:disabled) {
        background: #ffffff;
        border-color: rgba(100, 116, 139, 0.4);
        color: #111111;
    }

    &:disabled {
        opacity: 0.38;
        cursor: not-allowed;
    }
}

.footer-warning-text {
    flex: 0 1 auto;
    max-width: 320px;
    font-size: 12px;
    line-height: 1;
    color: #9a6700;
    text-align: left;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    user-select: none;
}

.footer-right {
    display: flex;
    align-items: center;
    gap: 8px;
    flex: 0 0 auto;
}

.footer-node-count {
    font-size: 12px;
    line-height: 1;
    color: rgba(23, 32, 51, 0.72);
    letter-spacing: 0.01em;
    user-select: none;
    flex: 0 0 auto;
}

.footer-divider {
    width: 1px;
    height: 12px;
    background: rgba(15, 23, 42, 0.12);
    flex: 0 0 auto;
}

.footer-view-tools {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    flex: 0 0 auto;
}

.footer-view-switch {
    display: inline-flex;
    align-items: center;
    padding: 2px;
    margin-right: 4px;
    border-radius: 7px;
    background: rgba(15, 23, 42, 0.06);
    gap: 2px;
}

.footer-view-switch-btn {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    height: 20px;
    padding: 0 7px;
    border: 0;
    border-radius: 5px;
    background: transparent;
    color: #475569;
    font-size: 11px;
    font-weight: 500;
    cursor: pointer;
    transition: background-color 0.14s ease, color 0.14s ease;
    &:hover {
        color: #0f172a;
    }
    &.is-active {
        background: #ffffff;
        color: #1d4ed8;
        font-weight: 600;
        box-shadow: 0 1px 2px rgba(15, 23, 42, 0.08);
    }
}

.footer-popover-wrapper {
    position: relative;
}

.footer-tool-btn,
.footer-zoom-btn {
    width: 24px;
    height: 24px;
    display: flex;
    align-items: center;
    justify-content: center;
    border: none;
    background: transparent;
    border-radius: 6px;
    color: rgba(23, 32, 51, 0.65);
    cursor: pointer;
    transition: background-color 0.14s ease, color 0.14s ease;
    padding: 0;

    &:hover:not(:disabled) {
        background: rgba(0, 0, 0, 0.06);
        color: rgba(23, 32, 51, 0.92);
    }

    &:active:not(:disabled) {
        background: rgba(0, 0, 0, 0.1);
    }

    &.is-active {
        background: rgba(15, 23, 42, 0.1);
        color: #111418;
    }

    &:disabled {
        opacity: 0.3;
        cursor: default;
    }
}

.footer-zoom-controls {
    display: flex;
    align-items: center;
    gap: 2px;
    flex: 0 0 auto;
}

.footer-zoom-value-wrapper {
    position: relative;
    cursor: pointer;
    user-select: none;
}

.footer-zoom-value {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 46px;
    height: 24px;
    padding: 0 6px;
    border-radius: 6px;
    font-size: 12px;
    font-variant-numeric: tabular-nums;
    color: rgba(23, 32, 51, 0.78);
    transition: background-color 0.14s ease, color 0.14s ease;

    &:hover {
        background: rgba(0, 0, 0, 0.06);
        color: #111111;
    }
}

.footer-up-popover {
    position: absolute;
    bottom: calc(100% + 8px);
    right: 0;
    padding: 5px;
    border-radius: 11px;
    border: 1px solid rgba(15, 23, 42, 0.09);
    background: rgba(255, 255, 255, 0.96);
    backdrop-filter: blur(14px);
    -webkit-backdrop-filter: blur(14px);
    box-shadow:
        0 14px 34px rgba(15, 23, 42, 0.14),
        0 2px 8px rgba(15, 23, 42, 0.06);
    display: flex;
    flex-direction: column;
    gap: 1px;
    z-index: 60;
    box-sizing: border-box;
}

.footer-level-popover {
    min-width: 136px;
}

.footer-zoom-popover {
    min-width: 174px;
    max-height: 360px;
    overflow-y: auto;
}

.footer-popover-item,
.footer-zoom-option {
    width: 100%;
    height: 28px;
    padding: 0 9px;
    border: none;
    border-radius: 7px;
    background: transparent;
    color: #1f2937;
    font-size: 12px;
    display: flex;
    align-items: center;
    gap: 7px;
    cursor: pointer;
    text-align: left;
    box-sizing: border-box;
    transition: background-color 0.12s ease, color 0.12s ease;

    &:hover {
        background: rgba(15, 23, 42, 0.06);
        color: #0f172a;
    }
}

.footer-popover-label {
    flex: 1 1 auto;
    white-space: nowrap;
}

.footer-popover-hint {
    font-size: 11px;
    color: #94a3b8;
    font-variant-numeric: tabular-nums;
}

.footer-popover-divider {
    height: 1px;
    margin: 4px 4px;
    background: rgba(15, 23, 42, 0.08);
}

.footer-zoom-option {
    justify-content: space-between;
    font-variant-numeric: tabular-nums;

    &.is-current {
        background: rgba(15, 23, 42, 0.07);
        font-weight: 600;
        color: #111418;
    }
}

.footer-zoom-current-tag {
    font-size: 10px;
    color: #64748b;
    font-weight: 500;
}
</style>

<style lang="scss">
.footer-board-context-menu {
    position: fixed;
    z-index: 3200;
    width: 166px;
    padding: 5px;
    border-radius: 11px;
    border: 1px solid rgba(15, 23, 42, 0.09);
    background: rgba(255, 255, 255, 0.96);
    backdrop-filter: blur(14px);
    -webkit-backdrop-filter: blur(14px);
    box-shadow:
        0 14px 34px rgba(15, 23, 42, 0.16),
        0 2px 8px rgba(15, 23, 42, 0.06);
    display: flex;
    flex-direction: column;
    gap: 1px;
    box-sizing: border-box;
}

.footer-board-menu-item {
    width: 100%;
    height: 30px;
    padding: 0 9px;
    border: none;
    border-radius: 7px;
    background: transparent;
    color: #1f2937;
    font-size: 12.5px;
    display: flex;
    align-items: center;
    gap: 8px;
    cursor: pointer;
    box-sizing: border-box;
    transition: background-color 0.12s ease, color 0.12s ease;

    &:hover:not(:disabled) {
        background: rgba(15, 23, 42, 0.06);
        color: #0f172a;
    }

    &:disabled {
        opacity: 0.42;
        cursor: not-allowed;
    }

    &--danger {
        color: #dc2626;

        &:hover:not(:disabled) {
            background: rgba(220, 38, 38, 0.08);
            color: #b91c1c;
        }
    }
}

.footer-board-menu-hint {
    margin-left: auto;
    font-size: 11px;
    color: #94a3b8;
}

.footer-board-menu-divider {
    height: 1px;
    margin: 4px 5px;
    background: rgba(15, 23, 42, 0.08);
}
</style>
