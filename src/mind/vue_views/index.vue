<template>
    <div class="mind-container" :class="{ 'is-zen-mode': isZenMode }">
        <MindHeader v-show="!isZenMode">
            <div class="mind-header-user-section">
                <div class="mind-header-action-item">
                    <AccountMenu :logged-in="isLoggedIn" @profile="handleAvatarClick" @login="handleAvatarClick">
                    <button class="mind-header-avatar-container" type="button" aria-label="账户菜单"
                        title="账户菜单" >
                        <el-avatar :key="userAvatarRenderKey" :size="36" :src="userImage" class="mind-header-user-avatar" />
                    </button>
                    </AccountMenu>
                </div>
                <div v-if="isLoggedIn" class="mind-header-action-item">
                    <button class="mind-header-user-action-btn mind-header-logout-btn" type="button"
                        aria-label="退出登录" @click="logout">
                        <AnimatedLogoutIcon :size="18" />
                    </button>
                </div>
            </div>
            <div class="mind-header-meta">
                <div class="mind-header-title">
                    <button class="mind-header-home-button" type="button" aria-label="显示主窗口" @click="showMainWindow">
                        <img class="mind-header-home-icon" :src="homeIcon" alt="" />
                    </button>
                    <span class="mind-header-name">{{ saveState.displayName }}</span>
                    <span v-if="saveState.isDirty" class="mind-header-dirty-dot"></span>
                    <SaveActionsMenu :can-save="!!docId && !saveState.isSaving"
                        :can-save-as="!!docId && !saveState.isSaving" :can-open-folder="!!filePath"
                        :can-export-xmind="!!docId && !saveState.isSaving"
                        :can-export-markdown="!!docId && !saveState.isSaving"
                        :can-export-json="!!docId && !saveState.isSaving"
                        :can-export-png="!!docId && !saveState.isSaving"
                        :can-export-svg="!!docId && !saveState.isSaving"
                        :can-export-pdf="!!docId && !saveState.isSaving"
                        :recent-paths="recentPaths" @save="onSaveClick" @saveAs="onSaveAsClick"
                        @openFolder="onOpenFolderClick" @quickNew="onQuickNewClick" @openLocal="onOpenLocalClick"
                        @exportXmind="onExportXmindClick" @exportMarkdown="onExportMarkdownClick"
                        @exportJson="onExportJsonClick" @exportPng="onExportPngClick"
                        @exportSvg="onExportSvgClick" @exportPdf="onExportPdfClick"
                        @healthCheck="onDocumentHealthCheckClick"
                        @openRecent="onOpenRecentClick" @menuOpen="loadRecentPaths" />
                    <span v-if="saveState.isSaving" class="mind-header-saving-indicator">保存中...</span>
                </div>
            </div>
            <div class="mind-header-shortcuts">
                <div class="mind-header-shortcut-strip">
                    <button class="mind-header-shortcut-entry" :class="{ 'is-disabled': !hasSelectedNodes }" type="button"
                        :disabled="!hasSelectedNodes" @click="onHeaderBranchClick">
                        <img class="mind-header-shortcut-icon" :src="nextNodeIcon" alt="" />
                        <span class="mind-header-shortcut-label">分支</span>
                    </button>
                    <button class="mind-header-shortcut-entry" :class="{ 'is-disabled': !hasSelectedNodes }" type="button"
                        :disabled="!hasSelectedNodes" @click="onHeaderChildBranchClick">
                        <img class="mind-header-shortcut-icon" :src="childNodeIcon" alt="" />
                        <span class="mind-header-shortcut-label">子分支</span>
                    </button>
                    <span class="mind-header-shortcut-divider" aria-hidden="true"></span>
                    <button class="mind-header-shortcut-entry"
                        :class="{ 'is-disabled': !nodeCountState.canCreateRelation }" type="button"
                        :disabled="!nodeCountState.canCreateRelation" @click="onHeaderRelationClick">
                        <img class="mind-header-shortcut-icon" :src="connectIcon" alt="" />
                        <span class="mind-header-shortcut-label">连线</span>
                    </button>
                    <button class="mind-header-shortcut-entry"
                        :class="{ 'is-disabled': !nodeCountState.canCreateSummary }" type="button"
                        :disabled="!nodeCountState.canCreateSummary" @click="onHeaderSummaryClick">
                        <img class="mind-header-shortcut-icon" :src="sumIcon" alt="" />
                        <span class="mind-header-shortcut-label">概要</span>
                    </button>
                    <button class="mind-header-shortcut-entry"
                        :class="{ 'is-disabled': !nodeCountState.canCreateBoundary }" type="button"
                        :disabled="!nodeCountState.canCreateBoundary" @click="onHeaderBoundaryClick">
                        <SquareDashed class="mind-header-shortcut-icon" :size="16" :stroke-width="1.8" />
                        <span class="mind-header-shortcut-label">外框</span>
                    </button>
                </div>
            </div>
            <div class="mind-header-panel-actions">
                <button class="mind-header-share-button" type="button" aria-label="分享" @click="onShareClick">
                    分享
                </button>
                <div class="mind-header-panel-entry">
                    <button class="mind-header-panel-button" :class="{ 'is-active': showSearchPanel }" type="button"
                        aria-label="打开搜索面板" @click="toggleSearchPanel">
                        <img class="mind-header-panel-icon" :src="searchIcon" alt="" />
                    </button>
                    <span class="mind-header-panel-label">搜索</span>
                </div>
                <div class="mind-header-panel-entry">
                    <button class="mind-header-panel-button" :class="{ 'is-active': showFormatPanel }" type="button"
                        aria-label="打开格式面板" @click="toggleFormatPanel">
                        <img class="mind-header-panel-icon" :src="settingsIcon" alt="" />
                    </button>
                    <span class="mind-header-panel-label">格式</span>
                </div>
            </div>
        </MindHeader>
        <MindDocumentTabs v-show="!isZenMode" :documents="documentTabs" :active-doc-id="activeDocumentId"
            :can-reopen-closed="canReopenClosedTab"
            @activate="activateDocument" @close="closeDocumentTab" @new="onQuickNewClick"
            @toggle-pin="togglePinDocumentTab" @save="saveDocumentTab" @save-as="saveAsDocumentTab"
            @export="exportDocumentTab" @open-folder="openFolderForDocumentTab"
            @copy-path="copyFilePathForDocumentTab" @copy-name="copyFileNameForDocumentTab"
            @close-others="closeOtherDocumentTabs" @close-right="closeRightDocumentTabs"
            @close-saved="closeSavedDocumentTabs" @close-all="closeAllDocumentTabs"
            @reopen-closed="reopenClosedDocumentTab" @reorder="reorderDocumentTabs" />
        <div v-if="openDocuments.length" class="mind-document-stage"
            :class="{ 'is-first-document-active': activeDocumentId === documentTabs[0]?.docId }">
            <MindMain v-for="session in openDocuments" v-show="session.docId === activeDocumentId"
                :key="session.docId" :ref="(element) => setMindMainRef(session.docId, element)"
                class="mind-document-surface" :doc="session.doc" :filePath="session.filePath" :docId="session.docId"
                :windowKey="getMindDocumentWindowKey(session.docId)" :active="session.docId === activeDocumentId"
                :initial-dirty="session.recovered"
                :show-search-panel="session.showSearchPanel" :show-format-panel="session.showFormatPanel"
                :show-minimap="session.showMinimap"
                @filePathChange="(value) => changeFilePath(session.docId, value)"
                @docReloaded="(payload) => handleDocReloaded(session.docId, payload)"
                @saveStateChange="(value) => updateSaveState(session.docId, value)"
                @nodeCountChange="(value) => updateNodeCountState(session.docId, value)"
                @toggleSearchPanel="toggleSearchPanelFor(session.docId)"
                @toggleFormatPanel="toggleFormatPanelFor(session.docId)"
                @scaleChange="(value) => onScaleChange(session.docId, value)"
                @viewModeChange="(value) => onViewModeChange(session.docId, value)">
            </MindMain>
            <div v-if="isZenMode" class="mind-zen-drag-strip" aria-hidden="true"></div>
            <transition name="mind-zen-pill-fade">
                <button
                    v-if="isZenMode"
                    type="button"
                    class="mind-zen-exit-pill"
                    :title="`退出专注评审模式 (${zenShortcutHint})`"
                    aria-label="退出专注评审模式"
                    @click="toggleZenMode"
                >
                    <Minimize2 :size="13" :stroke-width="2" aria-hidden="true" />
                    <span>退出专注</span>
                    <kbd>{{ zenShortcutHint }}</kbd>
                </button>
            </transition>
            <div v-if="activeExternalChangeNotice || visibleRecoveryDrafts.length" class="mind-floating-notices">
                <div v-if="activeExternalChangeNotice" class="mind-status-banner mind-status-banner--warning" role="status">
                    <div class="mind-status-banner-main">
                        <span class="mind-status-banner-badge mind-status-banner-badge--warning" aria-hidden="true">
                            <TriangleAlert :size="14" :stroke-width="2" />
                        </span>
                        <span class="mind-status-banner-text">
                            <template v-if="activeExternalChangeNotice.missing">
                                磁盘文件 <strong>{{ getNoticeFileName(activeExternalChangeNotice.filePath) }}</strong> 已被移动或删除
                            </template>
                            <template v-else>
                                文件 <strong>{{ getNoticeFileName(activeExternalChangeNotice.filePath) }}</strong> 已在外部修改
                            </template>
                        </span>
                    </div>
                    <div class="mind-status-banner-actions">
                        <button v-if="!activeExternalChangeNotice.missing" type="button"
                            class="mind-status-banner-btn mind-status-banner-btn--primary"
                            :disabled="isReloadingExternalChange"
                            @click="reloadActiveDocumentFromDisk">
                            <RefreshCw :size="13" :stroke-width="2" />
                            <span>{{ isReloadingExternalChange ? '加载中...' : '重新加载' }}</span>
                        </button>
                        <button v-else type="button"
                            class="mind-status-banner-btn mind-status-banner-btn--primary"
                            @click="onSaveAsClick">
                            <span>另存为...</span>
                        </button>
                        <button type="button" class="mind-status-banner-btn" @click="dismissActiveExternalChangeNotice">
                            忽略
                        </button>
                    </div>
                </div>
                <div v-if="visibleRecoveryDrafts.length" class="mind-status-banner mind-status-banner--recovery" role="status">
                    <div class="mind-status-banner-main">
                        <span class="mind-status-banner-badge mind-status-banner-badge--recovery" aria-hidden="true">
                            <History :size="14" :stroke-width="2" />
                        </span>
                        <span class="mind-status-banner-text">
                            <template v-if="isPrimaryDraftForActiveFile">
                                发现当前文件的未保存草稿
                            </template>
                            <template v-else>
                                发现 {{ visibleRecoveryDrafts.length }} 份未保存草稿：<strong>{{ visibleRecoveryDrafts[0].title }}</strong>
                            </template>
                            <span v-if="visibleRecoveryDrafts[0].savedAt" class="mind-status-banner-meta">
                                · {{ formatDraftSavedAt(visibleRecoveryDrafts[0].savedAt) }}
                            </span>
                        </span>
                    </div>
                    <div class="mind-status-banner-actions">
                        <button type="button" class="mind-status-banner-btn mind-status-banner-btn--primary"
                            @click="restoreRecoveryDraft(visibleRecoveryDrafts[0].recoveryId)">
                            <RotateCcw :size="13" :stroke-width="2" />
                            <span>恢复草稿</span>
                        </button>
                        <button type="button" class="mind-status-banner-btn"
                            @click="discardRecoveryDraft(visibleRecoveryDrafts[0].recoveryId)">
                            丢弃
                        </button>
                        <button v-if="visibleRecoveryDrafts.length > 1" type="button" class="mind-status-banner-btn"
                            @click="recoveryBannerExpanded = !recoveryBannerExpanded">
                            {{ recoveryBannerExpanded ? '收起' : `全部 ${visibleRecoveryDrafts.length}` }}
                        </button>
                        <button type="button" class="mind-status-banner-icon-btn" aria-label="暂时收起草稿提示"
                            @click="recoveryBannerDismissed = true">
                            <X :size="14" :stroke-width="2" />
                        </button>
                    </div>
                    <div v-if="recoveryBannerExpanded && visibleRecoveryDrafts.length > 1" class="mind-recovery-draft-list">
                        <div v-for="draft in visibleRecoveryDrafts" :key="draft.recoveryId" class="mind-recovery-draft-row">
                            <span class="mind-recovery-draft-name" :title="draft.filePath || draft.title">{{ draft.title }}</span>
                            <span class="mind-recovery-draft-meta">{{ formatDraftSavedAt(draft.savedAt) }} · {{ draft.nodeCount }} 主题</span>
                            <div class="mind-recovery-draft-row-actions">
                                <button type="button" class="mind-status-banner-btn mind-status-banner-btn--primary"
                                    @click="restoreRecoveryDraft(draft.recoveryId)">恢复</button>
                                <button type="button" class="mind-status-banner-btn"
                                    @click="discardRecoveryDraft(draft.recoveryId)">丢弃</button>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
        <div v-else class="mind-empty-workspace">
            <img class="mind-empty-workspace-icon" :src="homeIcon" alt="" />
            <p class="mind-empty-workspace-title">打开一张思维导图</p>
            <div class="mind-empty-workspace-actions">
                <button type="button" class="mind-empty-workspace-primary" @click="onQuickNewClick">新建</button>
                <button type="button" @click="onOpenLocalClick">打开文件</button>
            </div>
        </div>
        <MindFooter v-if="activeSession" v-show="!isZenMode" class="mind-footer-container" :total-nodes="nodeCountState.totalNodes"
            :selected-nodes="nodeCountState.selectedNodes" :boards="mindBoards" :active-board-id="activeBoardId"
            :max-boards="MAX_MIND_BOARDS"
            :has-local-file-binding="!!filePath" :scale="currentScale" :show-minimap="showMinimap"
            :view-mode="activeViewMode"
            @switch-board="onSwitchBoard" @rename-board="onRenameBoard" @add-board="onAddBoard"
            @duplicate-board="onDuplicateBoard" @delete-board="onDeleteBoard"
            @zoom-to="onZoomTo" @fit-to-canvas="onFitToCanvas" @center-on-root="onCenterOnRoot"
            @expand-to-level="onExpandToLevel" @toggle-minimap="toggleMinimap"
            @toggle-zen-mode="toggleZenMode"
            @toggle-shortcuts="onToggleShortcuts" @set-view-mode="onSetViewMode"></MindFooter>
        <div v-else class="mind-empty-footer"></div>
        <UserProfileDialog ref="userProfileDialogRef" />
        <DialogAnimation ref="loginDialogRef" title="登录" bgtype="white" :showCancel="false" :showComfirm="false">
            <LoginComponent :redirect-on-success="false" @loginSuccess="handleLoginSuccess" />
        </DialogAnimation>
        <RemoteBindingDialog v-model="remoteBindingDialogVisible" :binding="currentRemoteBinding"
            :invalid-binding="invalidRemoteBinding" :default-file-name="remoteBindingDefaultFileName"
            :preferred-project-id="preferredBindingProjectId" @bind="handleBindRemoteFile"
            @save-to-directory="handleSaveToDirectoryAndBind" @unbind="handleUnbindRemoteFile" />
    </div>
</template>

<script lang="ts" setup>
import MindHeader from '@/mind/vue_views/headers/index.vue'
import MindMain from '@/mind/vue_views/main/index.vue'
import MindFooter from '@/mind/vue_views/footer.vue/index.vue'
import MindDocumentTabs from '@/mind/vue_views/components/MindDocumentTabs.vue'
import SaveActionsMenu from '@/mind/vue_views/components/SaveActionsMenu.vue'
import RemoteBindingDialog from '@/mind/vue_views/components/RemoteBindingDialog.vue'
import { isSessionAuthorized, setAuthStatus, readLocalAuthToken, clearLocalAuthState, vibeAuthState } from '@/utils/authNavigation'
import AccountMenu from '@/components/layout/AccountMenu.vue'
import UserProfileDialog from '@/components/layout/dialogs/UserProfileDialog.vue'
import AnimatedLogoutIcon from "@/assets/svg/header/AnimatedLogoutIcon.vue"
import DialogAnimation from '@/components/common/general/dialog.vue'
import LoginComponent from '@/views/electron_views/login.vue'
import settingsIcon from '@/mind/core/action_icon/settings.svg'
import homeIcon from '@/mind/core/action_icon/home.svg'
import searchIcon from '@/mind/core/action_icon/search.svg'
import nextNodeIcon from '@/mind/core/action_icon/next_node.svg'
import childNodeIcon from '@/mind/core/action_icon/child_node.svg'
import connectIcon from '@/mind/core/action_icon/connect.svg'
import sumIcon from '@/mind/core/action_icon/sum.svg'
import { DEBUG_NEW_MIND_SEED } from '@/mind/vue_views/main/constants'
import { MAX_MIND_BOARDS, ensureMultiMindDoc, getActiveMind, getActiveMindId, listMindBoards } from '@/mind/vue_views/main/actions/useDocUtils'
import { getNodePlainText } from '@/mind/core/nodeContent'
import { ApiCheckProjectFileExists } from '@/api/project/index'
import { ensureAmindFileName, getRemoteBinding, type MindRemoteBinding } from '@/mind/vue_views/remoteBinding'
import { History, Minimize2, RefreshCw, RotateCcw, SquareDashed, TriangleAlert, X } from '@/components/icons/lucide'
import { onMounted, onBeforeUnmount, ref, computed, nextTick, watch, markRaw } from 'vue';
import { useRoute } from 'vue-router';
import { useStore } from '@/store'
import { ApiCheckPermissionStatus, ClearServerCookie } from '@/api/layout/cookies'
import asyncTest from '@/db'
import GlobalStatus from '@/global'
import { useCurrentUserProfile } from '@/composables/useCurrentUserProfile'

const route = useRoute();
const store: any = useStore()

type MindMainExpose = {
    saveDocument: () => Promise<boolean>;
    saveDocumentAs: () => Promise<boolean>;
    reloadFromDisk?: () => Promise<boolean>;
    applyRestoredDraft?: (nextDoc: any) => Promise<boolean>;
    flushRecoveryDraftNow?: () => Promise<boolean>;
    exportXmind: () => Promise<boolean>;
    exportMarkdown: () => Promise<boolean>;
    exportJson: () => Promise<boolean>;
    exportPng?: () => Promise<boolean>;
    exportSvg?: () => Promise<boolean>;
    exportPdf?: () => Promise<boolean>;
    runDocumentHealthCheck?: () => Promise<boolean>;
    copyBranchAsImage?: (nodeId: string) => Promise<boolean>;
    switchMindBoard: (boardId: string) => Promise<boolean>;
    renameMindBoard: (boardId: string, title: string) => Promise<boolean>;
    addMindBoard?: (title?: string) => Promise<boolean>;
    duplicateMindBoard?: (boardId: string) => Promise<boolean>;
    deleteMindBoard?: (boardId: string, options?: { skipConfirm?: boolean }) => Promise<boolean>;
    updateRemoteBindingState: (binding: MindRemoteBinding | null) => Promise<boolean>;
    saveToRemoteBindingTarget: (binding: MindRemoteBinding) => Promise<boolean>;
    refreshSaveStatePresentation: () => void;
    triggerHeaderBranchAction: () => boolean;
    triggerHeaderChildBranchAction: () => boolean;
    triggerHeaderRelationAction: () => boolean;
    triggerHeaderSummaryAction: () => boolean;
    triggerHeaderBoundaryAction?: () => boolean;
    zoomTo: (scale: number) => void;
    adjustCameraOffsetForChromeDelta?: (deltaX: number, deltaY: number) => void;
    fitToCanvas?: () => void;
    centerOnRoot?: () => void;
    expandToLevel?: (level: number | 'all') => boolean;
    toggleShortcutsModal?: () => void;
    setViewMode?: (mode: 'canvas' | 'outliner') => void;
    toggleViewMode?: () => void;
    handleMindMcpRequest: (method: string, params?: any) => Promise<any>;
    needsCloseConfirmation: () => boolean;
    requestDocumentClose: () => Promise<boolean>;
};

type RecoveryDraftItem = {
    recoveryId: string;
    docId: string | null;
    filePath: string | null;
    title: string;
    savedAt: string | null;
    nodeCount: number;
};

type ExternalChangeNotice = {
    docId: string;
    filePath: string;
    missing: boolean;
    signature: string;
};

type MindDocumentSession = {
    docId: string;
    filePath: string | null;
    doc: any;
    recovered: boolean;
    showSearchPanel: boolean;
    showFormatPanel: boolean;
    showMinimap: boolean;
    saveState: {
        isDirty: boolean;
        isSaving: boolean;
        displayName: string;
    };
    nodeCountState: {
        totalNodes: number;
        selectedNodes: number;
        canCreateRelation: boolean;
        canCreateSummary: boolean;
        canCreateBoundary?: boolean;
    };
    currentScale: number;
};

const openDocuments = ref<MindDocumentSession[]>([]);
const activeDocumentId = ref<string | null>(null);
const pinnedDocIds = ref<string[]>([]);
const recentlyClosedFilePaths = ref<string[]>([]);
const recoveryDrafts = ref<RecoveryDraftItem[]>([]);
const recoveryBannerDismissed = ref(false);
const recoveryBannerExpanded = ref(false);
const externalChangeByDocId = ref<Record<string, ExternalChangeNotice>>({});
const dismissedExternalSignatureByDocId = new Map<string, string>();
const isReloadingExternalChange = ref(false);
const visibleRecoveryDrafts = computed(() => {
    if (recoveryBannerDismissed.value) return [];
    const activePath = activeSession.value?.filePath?.toLowerCase() ?? null;
    if (!activePath) return recoveryDrafts.value;
    return [...recoveryDrafts.value].sort((left, right) => {
        const leftMatches = left.filePath?.toLowerCase() === activePath ? 1 : 0;
        const rightMatches = right.filePath?.toLowerCase() === activePath ? 1 : 0;
        return rightMatches - leftMatches;
    });
});
const isPrimaryDraftForActiveFile = computed(() => {
    const primaryPath = visibleRecoveryDrafts.value[0]?.filePath?.toLowerCase() ?? null;
    const activePath = activeSession.value?.filePath?.toLowerCase() ?? null;
    return !!(primaryPath && activePath && primaryPath === activePath);
});
const activeExternalChangeNotice = computed(() => {
    const id = activeDocumentId.value;
    if (!id) return null;
    return externalChangeByDocId.value[id] ?? null;
});
const windowKey = ref<any>(null);
const mindMainRefs = new Map<string, MindMainExpose>();
const mindMainRefsVersion = ref(0);
const recentPaths = ref<string[]>([]);
const activeSession = computed(() =>
    openDocuments.value.find((session) => session.docId === activeDocumentId.value) ?? null
);
const docId = computed(() => activeSession.value?.docId ?? '');
const filePath = computed<string | null>({
    get: () => activeSession.value?.filePath ?? null,
    set: (value) => {
        if (activeSession.value) activeSession.value.filePath = value;
    },
});
const doc = computed<any>({
    get: () => activeSession.value?.doc ?? null,
    set: (value) => {
        if (activeSession.value) {
            activeSession.value.doc = value && typeof value === 'object' ? markRaw(value) : value;
            bumpDocMetaVersion();
        }
    },
});
const showSearchPanel = computed<boolean>({
    get: () => activeSession.value?.showSearchPanel ?? false,
    set: (value) => {
        if (activeSession.value) activeSession.value.showSearchPanel = value;
    },
});
const showFormatPanel = computed<boolean>({
    get: () => activeSession.value?.showFormatPanel ?? false,
    set: (value) => {
        if (activeSession.value) activeSession.value.showFormatPanel = value;
    },
});
const showMinimap = computed<boolean>({
    get: () => activeSession.value?.showMinimap ?? false,
    set: (value) => {
        if (activeSession.value) activeSession.value.showMinimap = value;
    },
});
const saveState = computed(() => activeSession.value?.saveState ?? {
    isDirty: false,
    isSaving: false,
    displayName: '思维导图',
});
const mindMainRef = computed(() => {
    void mindMainRefsVersion.value;
    return activeDocumentId.value ? mindMainRefs.get(activeDocumentId.value) ?? null : null;
});
const isLoggedIn = computed(() => { void vibeAuthState.status; return isSessionAuthorized(); });
const {
    avatarUrl: userImage,
    avatarRenderKey: userAvatarRenderKey,
    fetchProfile,
    applyProfile,
    clearProfile,
    ensureProfileSync,
} = useCurrentUserProfile();
const userProfileDialogRef = ref<InstanceType<typeof UserProfileDialog> | null>(null);
const loginDialogRef = ref<any>(null);
const remoteBindingDialogVisible = ref(false);
const invalidRemoteBinding = ref<MindRemoteBinding | null>(null);
let removeAuthLogoutListener: (() => void) | null = null;
let removeAuthLoginListener: (() => void) | null = null;
let removeMcpRequestListener: (() => void) | null = null;
let removeMcpDocUpdatedListener: (() => void) | null = null;
let removeWorkspaceChangedListener: (() => void) | null = null;
let removeDraftRestoredListener: (() => void) | null = null;
let removeBeforeCloseListener: (() => void) | null = null;
const nodeCountState = computed(() => activeSession.value?.nodeCountState ?? {
    totalNodes: 0,
    selectedNodes: 0,
    canCreateRelation: false,
    canCreateSummary: false,
    canCreateBoundary: false,
});
const hasSelectedNodes = computed(() => nodeCountState.value.selectedNodes > 0);
const isMac = computed(() => window.electronAPI?.platform === 'darwin');
const zenShortcutHint = computed(() => (isMac.value ? '⇧⌘\\' : 'Ctrl+Shift+\\'));
const isZenMode = ref(false);
let savedPanelsBeforeZen: { docId: string; showSearchPanel: boolean; showFormatPanel: boolean } | null = null;

function toggleZenMode() {
    if (!activeSession.value) return;
    const entering = !isZenMode.value;
    const topChromeHeightPx = 85; // 55px MindHeader + 30px MindDocumentTabs
    const stageMarginXPx = 10;
    if (entering) {
        savedPanelsBeforeZen = {
            docId: activeSession.value.docId,
            showSearchPanel: activeSession.value.showSearchPanel,
            showFormatPanel: activeSession.value.showFormatPanel,
        };
        activeSession.value.showSearchPanel = false;
        activeSession.value.showFormatPanel = false;
        isZenMode.value = true;
        mindMainRef.value?.adjustCameraOffsetForChromeDelta?.(stageMarginXPx, topChromeHeightPx);
    } else {
        isZenMode.value = false;
        if (savedPanelsBeforeZen && savedPanelsBeforeZen.docId === activeSession.value.docId) {
            activeSession.value.showSearchPanel = savedPanelsBeforeZen.showSearchPanel;
            activeSession.value.showFormatPanel = savedPanelsBeforeZen.showFormatPanel;
        }
        savedPanelsBeforeZen = null;
        mindMainRef.value?.adjustCameraOffsetForChromeDelta?.(-stageMarginXPx, -topChromeHeightPx);
    }
}

const docMetaVersion = ref(0);
function bumpDocMetaVersion() {
    docMetaVersion.value += 1;
}
const mindBoards = computed(() => {
    docMetaVersion.value;
    return listMindBoards(doc.value);
});
const activeBoardId = computed(() => {
    docMetaVersion.value;
    return getActiveMindId(doc.value);
});
const currentScale = computed(() => activeSession.value?.currentScale ?? 1);

const documentTabs = computed(() => {
    const pinnedSet = new Set(pinnedDocIds.value);
    const items = openDocuments.value.map((session) => ({
        docId: session.docId,
        label: session.saveState.displayName || session.doc?.manifest?.title || '思维导图',
        filePath: session.filePath,
        isDirty: session.saveState.isDirty,
        isSaving: session.saveState.isSaving,
        isPinned: pinnedSet.has(session.docId),
    }));
    const pinned = items.filter((item) => item.isPinned);
    const unpinned = items.filter((item) => !item.isPinned);
    return [...pinned, ...unpinned];
});

const canReopenClosedTab = computed(() => {
    const openPaths = new Set(openDocuments.value.map((session) => session.filePath).filter(Boolean));
    return recentlyClosedFilePaths.value.some((targetPath) => !openPaths.has(targetPath));
});

function onScaleChange(targetDocId: string, scale: number) {
    const session = openDocuments.value.find((item) => item.docId === targetDocId);
    if (session) session.currentScale = scale;
}

function onZoomTo(scale: number) {
    mindMainRef.value?.zoomTo(scale);
}
const currentRemoteBinding = computed(() => {
    docMetaVersion.value;
    return getRemoteBinding(doc.value);
});
const preferredBindingProjectId = computed(() =>
    `${currentRemoteBinding.value?.projectId ?? invalidRemoteBinding.value?.projectId ?? ""}`.trim()
);
function getLocalFileBaseName(filePathValue: string | null | undefined) {
    if (!filePathValue) return '';
    const fileName = String(filePathValue).split(/[\\/]/).filter(Boolean).pop() ?? '';
    return fileName.replace(/\.[^.]+$/u, '').trim();
}

function getCurrentMainRootTitle() {
    const activeMind = getActiveMind(doc.value);
    const rootId = typeof activeMind?.roots?.[0]?.rootId === 'string' ? activeMind.roots[0].rootId : null;
    const rootNode = rootId && activeMind?.nodes ? activeMind.nodes[rootId] : null;
    const title = getNodePlainText(rootNode).trim();
    return title || `${doc.value?.manifest?.title ?? saveState.value.displayName ?? '思维导图'}`.trim() || '思维导图';
}

const remoteBindingDefaultFileName = computed(() => {
    docMetaVersion.value;
    const localFileBaseName = getLocalFileBaseName(filePath.value);
    return ensureAmindFileName(localFileBaseName || getCurrentMainRootTitle() || '思维导图');
});

function getSessionDisplayName(filePathValue: string | null, documentValue: any) {
    if (filePathValue) {
        return String(filePathValue).split(/[\\/]/).filter(Boolean).pop() || '思维导图';
    }
    const remoteFileName = getRemoteBinding(documentValue)?.fileName;
    return remoteFileName || `${documentValue?.manifest?.title ?? '思维导图'}`.trim() || '思维导图';
}

function createDocumentSession(payload: any): MindDocumentSession | null {
    const nextDocId = typeof payload?.docId === 'string' ? payload.docId : '';
    if (!nextDocId || !payload?.doc) return null;
    ensureMultiMindDoc(payload.doc);
    const nextFilePath = typeof payload.filePath === 'string' ? payload.filePath : null;
    const isRecovered = payload.recovered === true;
    return {
        docId: nextDocId,
        filePath: nextFilePath,
        doc: markRaw(payload.doc),
        recovered: isRecovered,
        showSearchPanel: false,
        showFormatPanel: false,
        showMinimap: false,
        saveState: {
            isDirty: isRecovered,
            isSaving: false,
            displayName: getSessionDisplayName(nextFilePath, payload.doc),
        },
        nodeCountState: {
            totalNodes: 0,
            selectedNodes: 0,
            canCreateRelation: false,
            canCreateSummary: false,
            canCreateBoundary: false,
        },
        currentScale: 1,
    };
}

function applyWorkspaceSnapshot(snapshot: any) {
    const incomingDocuments = Array.isArray(snapshot?.documents) ? snapshot.documents : [];
    const existingById = new Map(openDocuments.value.map((session) => [session.docId, session]));
    const nextSessions: MindDocumentSession[] = [];
    for (const payload of incomingDocuments) {
        const incomingDocId = typeof payload?.docId === 'string' ? payload.docId : '';
        if (!incomingDocId) continue;
        const existing = existingById.get(incomingDocId);
        if (existing) {
            if (typeof payload.filePath === 'string' || payload.filePath === null) {
                existing.filePath = payload.filePath ?? null;
            }
            nextSessions.push(existing);
            continue;
        }
        const created = createDocumentSession(payload);
        if (created) {
            nextSessions.push(created);
        } else if (!payload?.doc && window.electronAPI?.amind?.docGet) {
            void window.electronAPI.amind.docGet({ docId: incomingDocId }).then((fetched: any) => {
                if (!fetched?.doc || openDocuments.value.some((s) => s.docId === incomingDocId)) return;
                const hydrated = createDocumentSession(fetched);
                if (hydrated) openDocuments.value = [...openDocuments.value, hydrated];
            }).catch(() => {});
        }
    }
    openDocuments.value = nextSessions;
    const nextActiveDocId = typeof snapshot?.activeDocId === 'string' ? snapshot.activeDocId : null;
    activeDocumentId.value = nextSessions.some((session) => session.docId === nextActiveDocId)
        ? nextActiveDocId
        : nextSessions[0]?.docId ?? null;
    let refsChanged = false;
    for (const storedDocId of [...mindMainRefs.keys()]) {
        if (!nextSessions.some((session) => session.docId === storedDocId)) {
            mindMainRefs.delete(storedDocId);
            refsChanged = true;
        }
    }
    if (refsChanged) mindMainRefsVersion.value += 1;
    const nextDocIdSet = new Set(nextSessions.map((session) => session.docId));
    pinnedDocIds.value = pinnedDocIds.value.filter((id) => nextDocIdSet.has(id));
}

function setMindMainRef(targetDocId: string, element: any) {
    const next = (element as MindMainExpose | null) ?? null;
    const prev = mindMainRefs.get(targetDocId) ?? null;
    if (prev === next) return;
    if (next) mindMainRefs.set(targetDocId, next);
    else mindMainRefs.delete(targetDocId);
    mindMainRefsVersion.value += 1;
}

async function reportMindMcpRendererReady() {
    await nextTick();
    await window.electronAPI.invoke('mind:mcpRendererReady', {
        docIds: openDocuments.value
            .filter((session) => mindMainRefs.has(session.docId))
            .map((session) => session.docId),
    });
}

function getMindDocumentWindowKey(targetDocId: string) {
    const physicalWindowKey = typeof windowKey.value === 'string' && windowKey.value ? windowKey.value : 'mind:workspace';
    return `${physicalWindowKey}#${targetDocId}`;
}

async function activateDocument(targetDocId: string) {
    if (!openDocuments.value.some((session) => session.docId === targetDocId)) return;
    remoteBindingDialogVisible.value = false;
    invalidRemoteBinding.value = null;
    activeDocumentId.value = targetDocId;
    const snapshot = await window.electronAPI.amind.workspaceActivateDocument({ docId: targetDocId });
    applyWorkspaceSnapshot(snapshot);
}

function rememberClosedFilePath(closedFilePath: string | null | undefined) {
    if (!closedFilePath) return;
    recentlyClosedFilePaths.value = [
        closedFilePath,
        ...recentlyClosedFilePaths.value.filter((item) => item !== closedFilePath),
    ].slice(0, 10);
}

async function closeDocumentTab(targetDocId: string): Promise<boolean> {
    const targetSession = openDocuments.value.find((session) => session.docId === targetDocId) ?? null;
    if (!targetSession) return false;
    const closedFilePath = targetSession.filePath;
    let controller = mindMainRefs.get(targetDocId) ?? null;
    if (!controller) {
        await nextTick();
        controller = mindMainRefs.get(targetDocId) ?? null;
    }
    if (controller?.needsCloseConfirmation() && targetDocId !== activeDocumentId.value) {
        await activateDocument(targetDocId);
        await nextTick();
        controller = mindMainRefs.get(targetDocId) ?? controller;
    }
    if (controller && !(await controller.requestDocumentClose())) return false;
    pinnedDocIds.value = pinnedDocIds.value.filter((id) => id !== targetDocId);
    const snapshot = await window.electronAPI.amind.workspaceCloseDocument({ docId: targetDocId });
    applyWorkspaceSnapshot(snapshot);
    rememberClosedFilePath(closedFilePath);
    return true;
}

function togglePinDocumentTab(targetDocId: string) {
    if (pinnedDocIds.value.includes(targetDocId)) {
        pinnedDocIds.value = pinnedDocIds.value.filter((id) => id !== targetDocId);
    } else {
        pinnedDocIds.value = [...pinnedDocIds.value, targetDocId];
    }
}

function reorderDocumentTabs(payload: { fromDocId: string; toDocId: string; position: 'before' | 'after' }) {
    const { fromDocId, toDocId, position } = payload;
    if (!fromDocId || !toDocId || fromDocId === toDocId) return;
    const pinnedSet = new Set(pinnedDocIds.value);
    const fromPinned = pinnedSet.has(fromDocId);
    const toPinned = pinnedSet.has(toDocId);
    if (fromPinned !== toPinned) return;

    if (fromPinned) {
        const nextPinned = pinnedDocIds.value.filter((id) => id !== fromDocId);
        const targetIdx = nextPinned.indexOf(toDocId);
        if (targetIdx < 0) return;
        const insertIdx = position === 'after' ? targetIdx + 1 : targetIdx;
        nextPinned.splice(insertIdx, 0, fromDocId);
        pinnedDocIds.value = nextPinned;
    }

    const nextDocs = [...openDocuments.value];
    const fromIdx = nextDocs.findIndex((session) => session.docId === fromDocId);
    if (fromIdx < 0) return;
    const [moved] = nextDocs.splice(fromIdx, 1);
    const toIdx = nextDocs.findIndex((session) => session.docId === toDocId);
    if (toIdx < 0) return;
    const insertIdx = position === 'after' ? toIdx + 1 : toIdx;
    nextDocs.splice(insertIdx, 0, moved);
    openDocuments.value = nextDocs;

    void window.electronAPI.amind.workspaceReorderDocuments?.({
        docIds: openDocuments.value.map((session) => session.docId),
    });
}

function switchRelativeDocumentTab(delta: number) {
    const tabs = documentTabs.value;
    if (tabs.length < 2 || !activeDocumentId.value) return;
    const currentIndex = tabs.findIndex((item) => item.docId === activeDocumentId.value);
    if (currentIndex < 0) return;
    const nextIndex = (currentIndex + delta + tabs.length) % tabs.length;
    const nextTab = tabs[nextIndex];
    if (nextTab) void activateDocument(nextTab.docId);
}

function isEditableKeyboardTarget(target: EventTarget | null) {
    if (!(target instanceof HTMLElement)) return false;
    if (target.isContentEditable) return true;
    const tag = target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
    return !!target.closest('[contenteditable="true"], .mind-node-editor-overlay');
}

function handleWorkspaceKeyDown(event: KeyboardEvent) {
    if (event.isComposing) return;
    const isMod = isMac.value ? event.metaKey : event.ctrlKey;
    const lowerKey = event.key.toLowerCase();

    // ⇧⌘\ / Ctrl+Shift+\: Toggle Zen review mode
    if (isMod && event.shiftKey && !event.altKey && (event.code === 'Backslash' || event.key === '\\' || event.key === '|')) {
        if (!activeSession.value) return;
        event.preventDefault();
        event.stopPropagation();
        toggleZenMode();
        return;
    }

    // ⇧⌘T / Ctrl+Shift+T: Reopen recently closed tab
    if (isMod && event.shiftKey && !event.altKey && lowerKey === 't') {
        if (!canReopenClosedTab.value) return;
        event.preventDefault();
        event.stopPropagation();
        void reopenClosedDocumentTab();
        return;
    }

    // ⌘N / Ctrl+N: New mind map tab (skip while typing in inputs/editors)
    if (isMod && !event.shiftKey && !event.altKey && lowerKey === 'n') {
        if (isEditableKeyboardTarget(event.target)) return;
        event.preventDefault();
        event.stopPropagation();
        void onQuickNewClick();
        return;
    }

    // Ctrl+Tab / Ctrl+Shift+Tab: Cycle open tabs
    if (event.ctrlKey && !event.metaKey && !event.altKey && event.key === 'Tab') {
        if (documentTabs.value.length < 2) return;
        event.preventDefault();
        event.stopPropagation();
        switchRelativeDocumentTab(event.shiftKey ? -1 : 1);
        return;
    }

    // ⌥⌘← / ⌥⌘→ (macOS) or Ctrl+Alt+← / →: Switch previous/next tab
    if (isMod && event.altKey && !event.shiftKey && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
        if (documentTabs.value.length < 2) return;
        event.preventDefault();
        event.stopPropagation();
        switchRelativeDocumentTab(event.key === 'ArrowLeft' ? -1 : 1);
    }
}

async function closeMultipleDocumentTabs(targetDocIds: string[]) {
    for (const targetDocId of targetDocIds) {
        if (!openDocuments.value.some((session) => session.docId === targetDocId)) continue;
        const closed = await closeDocumentTab(targetDocId);
        if (!closed) break;
    }
}

function closeOtherDocumentTabs(keepDocId: string) {
    const targets = documentTabs.value
        .filter((item) => item.docId !== keepDocId && !item.isPinned)
        .map((item) => item.docId);
    void closeMultipleDocumentTabs(targets);
}

function closeRightDocumentTabs(pivotDocId: string) {
    const pivotIndex = documentTabs.value.findIndex((item) => item.docId === pivotDocId);
    if (pivotIndex < 0) return;
    const targets = documentTabs.value
        .slice(pivotIndex + 1)
        .filter((item) => !item.isPinned)
        .map((item) => item.docId);
    void closeMultipleDocumentTabs(targets);
}

function closeSavedDocumentTabs() {
    const targets = documentTabs.value
        .filter((item) => !item.isPinned && !item.isDirty)
        .map((item) => item.docId);
    void closeMultipleDocumentTabs(targets);
}

function closeAllDocumentTabs() {
    const targets = documentTabs.value
        .filter((item) => !item.isPinned)
        .map((item) => item.docId);
    void closeMultipleDocumentTabs(targets);
}

function saveDocumentTab(targetDocId: string) {
    void mindMainRefs.get(targetDocId)?.saveDocument();
}

function saveAsDocumentTab(targetDocId: string) {
    void mindMainRefs.get(targetDocId)?.saveDocumentAs();
}

function exportDocumentTab(payload: { docId: string; format: 'xmind' | 'markdown' | 'json' | 'png' }) {
    const controller = mindMainRefs.get(payload.docId);
    if (!controller) return;
    if (payload.format === 'xmind') void controller.exportXmind();
    else if (payload.format === 'markdown') void controller.exportMarkdown();
    else if (payload.format === 'json') void controller.exportJson();
    else if (payload.format === 'png') void controller.exportPng?.();
}

async function openFolderForDocumentTab(targetDocId: string) {
    const session = openDocuments.value.find((item) => item.docId === targetDocId);
    if (!session?.filePath) return;
    const result = await window.electronAPI.amind.openFolder({ filePath: session.filePath });
    if (!result?.ok) {
        toast(result?.error || '打开文件目录失败');
    }
}

async function copyTextWithToast(text: string, successLabel: string) {
    try {
        await navigator.clipboard.writeText(text);
        toast(successLabel);
    } catch {
        toast('复制失败');
    }
}

function copyFilePathForDocumentTab(targetDocId: string) {
    const session = openDocuments.value.find((item) => item.docId === targetDocId);
    if (!session?.filePath) return;
    void copyTextWithToast(session.filePath, '已复制文件路径');
}

function copyFileNameForDocumentTab(targetDocId: string) {
    const tab = documentTabs.value.find((item) => item.docId === targetDocId);
    if (!tab) return;
    const baseName = tab.label.replace(/\.amind$/iu, '') || '思维导图';
    void copyTextWithToast(baseName, '已复制文件名');
}

async function reopenClosedDocumentTab() {
    const openPaths = new Set(openDocuments.value.map((session) => session.filePath).filter(Boolean));
    const nextIndex = recentlyClosedFilePaths.value.findIndex((targetPath) => !openPaths.has(targetPath));
    if (nextIndex < 0) return;
    const [targetPath] = recentlyClosedFilePaths.value.splice(nextIndex, 1);
    try {
        await window.electronAPI.amind.openFileInWindow({ filePath: targetPath });
    } catch {
        toast('原文件已移动或不存在，无法重新打开');
    }
}

let handlingWorkspaceClose = false;
async function handleWorkspaceBeforeClose(key: string) {
    if (handlingWorkspaceClose) return;
    handlingWorkspaceClose = true;
    try {
        const orderedSessions = [...openDocuments.value].sort((left, right) => {
            if (left.docId === activeDocumentId.value) return -1;
            if (right.docId === activeDocumentId.value) return 1;
            return 0;
        });
        for (const session of orderedSessions) {
            let controller = mindMainRefs.get(session.docId);
            if (controller?.needsCloseConfirmation() && session.docId !== activeDocumentId.value) {
                await activateDocument(session.docId);
                await nextTick();
                controller = mindMainRefs.get(session.docId) ?? controller;
            }
            if (controller && !(await controller.requestDocumentClose())) {
                await window.electronAPI.wm.closeResponse({ key, allow: false });
                return;
            }
        }
        await window.electronAPI.wm.closeResponse({ key, allow: true });
    } catch {
        await window.electronAPI.wm.closeResponse({ key, allow: false });
    } finally {
        handlingWorkspaceClose = false;
    }
}

onMounted(async () => {
    ensureProfileSync();
    windowKey.value = route.query.windowKey
    if (window.electronAPI?.on) {
        removeAuthLogoutListener = window.electronAPI.on('auth:logout', (_event: any, payload: { sourceWindow?: string } = {}) => {
            if (payload?.sourceWindow === windowKey.value) return;
            applyLoggedOutState();
        });
        removeAuthLoginListener = window.electronAPI.on('auth:login', (_event: any, payload: { sourceWindow?: string } = {}) => {
            if (payload?.sourceWindow === windowKey.value) return;
            updateLoginStatus();
        });
        removeMcpRequestListener = window.electronAPI.on('mind:mcp-request', async (_event: any, payload: any) => {
            const requestId = payload?.requestId;
            if (!requestId) return;
            try {
                const requestedDocId = typeof payload?.params?.docId === 'string'
                    ? payload.params.docId
                    : `${payload?.params?.windowKey ?? ''}`.split('#').at(-1);
                const targetDocId = openDocuments.value.some((session) => session.docId === requestedDocId)
                    ? requestedDocId
                    : activeDocumentId.value;
                if (!targetDocId) throw new Error('Mind document target is missing');
                let targetController = mindMainRefs.get(targetDocId);
                if (!targetController) {
                    await nextTick();
                    targetController = mindMainRefs.get(targetDocId);
                }
                if (!targetController?.handleMindMcpRequest) {
                    throw new Error('Mind content view is not ready');
                }
                const result = await targetController.handleMindMcpRequest(payload?.method, {
                    ...(payload?.params || {}),
                    docId: targetDocId,
                });
                await window.electronAPI.invoke('mind:mcpResponse', { requestId, ok: true, result });
            } catch (error) {
                await window.electronAPI.invoke('mind:mcpResponse', {
                    requestId,
                    ok: false,
                    error: {
                        message: error instanceof Error ? error.message : String(error),
                        code: (error as any)?.code,
                        recoverable: (error as any)?.recoverable,
                        retryAllowed: (error as any)?.retryAllowed,
                        suggestedAction: (error as any)?.suggestedAction,
                        details: (error as any)?.details,
                    },
                });
            }
        });
        removeMcpDocUpdatedListener = window.electronAPI.on('mind:mcp-doc-updated', (_event: any, payload: any) => {
            const targetSession = openDocuments.value.find((session) => session.docId === payload?.docId);
            if (!targetSession || !payload?.doc) return;
            ensureMultiMindDoc(payload.doc);
            targetSession.doc = markRaw(payload.doc);
            bumpDocMetaVersion();
            if (Object.prototype.hasOwnProperty.call(payload, 'filePath')) {
                targetSession.filePath = payload.filePath ?? null;
            }
        });
        removeWorkspaceChangedListener = window.electronAPI.on('amind:workspace-changed', (_event: any, payload: any) => {
            applyWorkspaceSnapshot(payload);
            void reportMindMcpRendererReady();
            void loadRecoveryDrafts();
        });
        removeDraftRestoredListener = window.electronAPI.on('amind:draft-restored', async (_event: any, payload: any) => {
            const targetDocId = typeof payload?.docId === 'string' ? payload.docId : '';
            if (!targetDocId || !payload?.doc) return;
            const session = openDocuments.value.find((item) => item.docId === targetDocId);
            if (session) {
                session.recovered = true;
            }
            await nextTick();
            await mindMainRefs.get(targetDocId)?.applyRestoredDraft?.(payload.doc);
            void loadRecoveryDrafts();
        });
        removeBeforeCloseListener = window.electronAPI.on('wm:before-close', (_event: any, payload: any) => {
            if (payload?.key !== windowKey.value) return;
            void handleWorkspaceBeforeClose(payload.key);
        });
    }
    window.addEventListener('focus', handleWorkspaceWindowFocus);
    window.addEventListener('keydown', handleWorkspaceKeyDown, true);
    const workspace = await window.electronAPI.amind.workspaceGet();
    applyWorkspaceSnapshot(workspace);
    await reportMindMcpRendererReady();
    await loadRecentPaths();
    await loadRecoveryDrafts();
    await checkActiveDocumentExternalChange();
});

onBeforeUnmount(() => {
    window.removeEventListener('focus', handleWorkspaceWindowFocus);
    window.removeEventListener('keydown', handleWorkspaceKeyDown, true);
    removeAuthLogoutListener?.();
    removeAuthLogoutListener = null;
    removeAuthLoginListener?.();
    removeAuthLoginListener = null;
    removeMcpRequestListener?.();
    removeMcpRequestListener = null;
    removeMcpDocUpdatedListener?.();
    removeMcpDocUpdatedListener = null;
    removeWorkspaceChangedListener?.();
    removeWorkspaceChangedListener = null;
    removeDraftRestoredListener?.();
    removeDraftRestoredListener = null;
    removeBeforeCloseListener?.();
    removeBeforeCloseListener = null;
});

watch(activeDocumentId, (nextId) => {
    if (!nextId) return;
    void checkExternalChangeForDoc(nextId);
});

function handleWorkspaceWindowFocus() {
    void checkActiveDocumentExternalChange();
    void loadRecoveryDrafts();
}

function getNoticeFileName(targetFilePath: string | null | undefined) {
    if (!targetFilePath) return '当前文档';
    return String(targetFilePath).split(/[\\/]/).filter(Boolean).pop() || targetFilePath;
}

function formatDraftSavedAt(value?: string | null) {
    if (!value) return '刚刚';
    const ts = Date.parse(value);
    if (Number.isNaN(ts)) return '刚刚';
    const diffMs = Math.max(0, Date.now() - ts);
    const diffMin = Math.floor(diffMs / 60000);
    if (diffMin < 1) return '刚刚';
    if (diffMin < 60) return `${diffMin} 分钟前`;
    const date = new Date(ts);
    return `${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')} ${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

function clearExternalChangeNotice(targetDocId: string) {
    if (externalChangeByDocId.value[targetDocId]) {
        const next = { ...externalChangeByDocId.value };
        delete next[targetDocId];
        externalChangeByDocId.value = next;
    }
    dismissedExternalSignatureByDocId.delete(targetDocId);
}

async function checkExternalChangeForDoc(targetDocId: string) {
    const session = openDocuments.value.find((item) => item.docId === targetDocId);
    if (!session?.filePath) {
        clearExternalChangeNotice(targetDocId);
        return;
    }
    try {
        const status = await window.electronAPI.amind.checkExternalChange?.({ docId: targetDocId });
        if (!status?.changed) {
            clearExternalChangeNotice(targetDocId);
            return;
        }
        const signature = `${status.missing ? 'missing' : status.diskMtimeMs ?? ''}:${status.diskSize ?? ''}`;
        if (dismissedExternalSignatureByDocId.get(targetDocId) === signature) {
            return;
        }
        externalChangeByDocId.value = {
            ...externalChangeByDocId.value,
            [targetDocId]: {
                docId: targetDocId,
                filePath: status.filePath || session.filePath,
                missing: status.missing === true,
                signature,
            },
        };
    } catch {
        // Ignore transient stat failures.
    }
}

async function checkActiveDocumentExternalChange() {
    if (!activeDocumentId.value) return;
    await checkExternalChangeForDoc(activeDocumentId.value);
}

function dismissActiveExternalChangeNotice() {
    const notice = activeExternalChangeNotice.value;
    if (!notice) return;
    dismissedExternalSignatureByDocId.set(notice.docId, notice.signature);
    const next = { ...externalChangeByDocId.value };
    delete next[notice.docId];
    externalChangeByDocId.value = next;
}

async function reloadActiveDocumentFromDisk() {
    const targetDocId = activeDocumentId.value;
    if (!targetDocId || isReloadingExternalChange.value) return;
    isReloadingExternalChange.value = true;
    try {
        const ok = await mindMainRefs.get(targetDocId)?.reloadFromDisk?.();
        if (ok) {
            clearExternalChangeNotice(targetDocId);
            toast('已从磁盘重新加载最新内容');
        }
    } finally {
        isReloadingExternalChange.value = false;
    }
}

async function loadRecoveryDrafts() {
    try {
        const list = await window.electronAPI.amind.recoveryListDrafts?.();
        recoveryDrafts.value = Array.isArray(list) ? list : [];
        if (recoveryDrafts.value.length <= 1) {
            recoveryBannerExpanded.value = false;
        }
    } catch {
        recoveryDrafts.value = [];
    }
}

async function restoreRecoveryDraft(recoveryId: string) {
    try {
        await window.electronAPI.amind.recoveryRestoreDraft?.({ recoveryId });
        await loadRecoveryDrafts();
        toast('已恢复未保存草稿，请按需保存');
    } catch {
        toast('恢复草稿失败');
    }
}

async function discardRecoveryDraft(recoveryId: string) {
    try {
        await window.electronAPI.amind.recoveryClearDraft?.({ recoveryId });
        await loadRecoveryDrafts();
    } catch {
        toast('丢弃草稿失败');
    }
}

function changeFilePath(targetDocId: string, value: any) {
    const session = openDocuments.value.find((item) => item.docId === targetDocId);
    if (session) session.filePath = value ?? null;
    clearExternalChangeNotice(targetDocId);
}

function handleDocReloaded(targetDocId: string, payload: { doc: any; filePath: string | null }) {
    const session = openDocuments.value.find((item) => item.docId === targetDocId);
    if (session) {
        session.doc = payload.doc && typeof payload.doc === 'object' ? markRaw(payload.doc) : payload.doc;
        session.filePath = payload.filePath ?? session.filePath;
        session.recovered = false;
    }
    bumpDocMetaVersion();
    clearExternalChangeNotice(targetDocId);
}

function updateSaveState(targetDocId: string, value: { isDirty: boolean; isSaving: boolean; displayName: string }) {
    const session = openDocuments.value.find((item) => item.docId === targetDocId);
    if (session) {
        session.saveState = value;
        if (!value.isDirty && !value.isSaving) {
            session.recovered = false;
            clearExternalChangeNotice(targetDocId);
        }
    }
    bumpDocMetaVersion();
}

function updateNodeCountState(targetDocId: string, value: { totalNodes: number; selectedNodes: number; canCreateSummary?: boolean; canCreateRelation?: boolean; canCreateBoundary?: boolean }) {
    const session = openDocuments.value.find((item) => item.docId === targetDocId);
    if (!session) return;
    session.nodeCountState = {
        totalNodes: value.totalNodes,
        selectedNodes: value.selectedNodes,
        canCreateSummary: value.canCreateSummary === true,
        canCreateRelation: value.canCreateRelation === true,
        canCreateBoundary: value.canCreateBoundary === true,
    };
}

function onHeaderBranchClick() {
    mindMainRef.value?.triggerHeaderBranchAction();
}

function onHeaderChildBranchClick() {
    mindMainRef.value?.triggerHeaderChildBranchAction();
}

function onHeaderRelationClick() {
    mindMainRef.value?.triggerHeaderRelationAction();
}

function onHeaderSummaryClick() {
    mindMainRef.value?.triggerHeaderSummaryAction();
}

function onHeaderBoundaryClick() {
    mindMainRef.value?.triggerHeaderBoundaryAction?.();
}

function toggleFormatPanel() {
    showFormatPanel.value = !showFormatPanel.value;
}

function toggleFormatPanelFor(targetDocId: string) {
    const session = openDocuments.value.find((item) => item.docId === targetDocId);
    if (session) session.showFormatPanel = !session.showFormatPanel;
}

function toggleSearchPanel() {
    showSearchPanel.value = !showSearchPanel.value;
}

function toggleSearchPanelFor(targetDocId: string) {
    const session = openDocuments.value.find((item) => item.docId === targetDocId);
    if (session) session.showSearchPanel = !session.showSearchPanel;
}

async function showMainWindow() {
    await window.electronAPI?.wm?.open({ key: 'main' });
    await window.electronAPI?.wm?.focus('main');
}

function onSaveClick() {
    void mindMainRef.value?.saveDocument();
}

function onSaveAsClick() {
    void mindMainRef.value?.saveDocumentAs();
}

function onExportXmindClick() {
    void mindMainRef.value?.exportXmind();
}

function onExportMarkdownClick() {
    void mindMainRef.value?.exportMarkdown();
}

function onExportJsonClick() {
    void mindMainRef.value?.exportJson();
}

function onExportPngClick() {
    void mindMainRef.value?.exportPng?.();
}

function onExportSvgClick() {
    void mindMainRef.value?.exportSvg?.();
}

function onExportPdfClick() {
    void mindMainRef.value?.exportPdf?.();
}

async function loadRecentPaths() {
    try {
        const recents = await window.electronAPI.amind.recents();
        recentPaths.value = Array.isArray(recents) ? recents : [];
    } catch {
        recentPaths.value = [];
    }
}

function toast(title: string) {
    if (typeof window.$toast === 'function') {
        window.$toast({ title })
    }
}

function checkLoginStatus() {
    const currentCookie = asyncTest.cookies.getCookie(GlobalStatus.cookieTag);
    return currentCookie !== false;
}

async function applyLoggedOutStateAndBroadcast() {
    await ClearServerCookie();
    applyLoggedOutState();
    if (window.electronAPI?.wm?.broadcast) {
        await window.electronAPI.wm.broadcast('auth:logout', { sourceWindow: windowKey.value || 'mind' });
    }
}

async function ensureShareLoginReady() {
    if (!checkLoginStatus()) {
        await applyLoggedOutStateAndBroadcast();
        loginDialogRef.value?.open();
        return false;
    }

    const response = await ApiCheckPermissionStatus({});
    if (response.status === 'unavailable') {
        window.$toast({ title: '当前无法连接服务器，请联网后上传；本地编辑和保存不受影响', type: 'warning' });
        return false;
    }
    if (response.status === 'unauthorized') {
        await applyLoggedOutStateAndBroadcast();
        loginDialogRef.value?.open();
        return false;
    }

    setAuthStatus('authorized');
    return true;
}

async function handleAvatarClick() {
    if (!readLocalAuthToken()) { loginDialogRef.value?.open(); return; }
    const loaded = await fetchProfile(true);
    if (loaded) { await userProfileDialogRef.value?.open(false); return; }
    if (!readLocalAuthToken()) loginDialogRef.value?.open();
    else window.$toast({ title: '离线状态下无法获取个人信息，本地思维导图可正常使用', type: 'warning' });
}

function applyLoggedOutState() {
    clearLocalAuthState();
    clearProfile();
}

function updateLoginStatus() {
    setAuthStatus(readLocalAuthToken() ? 'unknown' : 'unauthorized');
    if (!readLocalAuthToken()) clearProfile();
}

async function logout() {
    await ClearServerCookie();
    window.$toast({ title: '退出登录' });
    applyLoggedOutState();
    if (window.electronAPI?.wm?.broadcast) {
        await window.electronAPI.wm.broadcast('auth:logout', { sourceWindow: windowKey.value || 'mind' });
    }
}

async function validateCurrentRemoteBinding() {
    const binding = currentRemoteBinding.value;
    if (!binding) {
        invalidRemoteBinding.value = null;
        return true;
    }
    const response: any = await ApiCheckProjectFileExists({
        project: binding.projectId,
        folder: binding.folder,
        name: binding.fileName,
    });
    if (response?.result === 0) {
        invalidRemoteBinding.value = binding;
        await mindMainRef.value?.updateRemoteBindingState(null);
        mindMainRef.value?.refreshSaveStatePresentation();
        window.$toast({
            title: response?.data || response?.msg || '原绑定文件当前无法访问，已自动解除绑定，请重新选择目标',
            type: 'warning'
        });
        return true;
    }
    if (response?.data?.exists) {
        invalidRemoteBinding.value = null;
        return true;
    }
    invalidRemoteBinding.value = binding;
    await mindMainRef.value?.updateRemoteBindingState(null);
    mindMainRef.value?.refreshSaveStatePresentation();
    window.$toast({ title: '原绑定文件已不存在，已自动解除绑定', type: 'warning' });
    return true;
}

async function onShareClick() {
    if (!(await ensureShareLoginReady())) return;
    const ready = await validateCurrentRemoteBinding();
    if (!ready) return;
    remoteBindingDialogVisible.value = true;
}

function handleLoginSuccess() {
    loginDialogRef.value?.close();
    setAuthStatus('authorized');

    if (window.electronAPI?.wm?.broadcast) {
        void window.electronAPI.wm.broadcast('auth:login', { sourceWindow: windowKey.value || 'mind' });
    }
}

async function handleBindRemoteFile(binding: MindRemoteBinding) {
    invalidRemoteBinding.value = null;
    const updated = await mindMainRef.value?.updateRemoteBindingState(binding);
    if (!updated) return;
    window.$toast({ title: `已绑定到 ${binding.filePath}`, type: 'success' });
}

async function handleSaveToDirectoryAndBind(payload: {
    binding: MindRemoteBinding;
    overwriteExisting: boolean;
    done: (success: boolean) => void | Promise<void>;
}) {
    invalidRemoteBinding.value = null;
    if (currentRemoteBinding.value) {
        const unbound = await mindMainRef.value?.updateRemoteBindingState(null);
        if (!unbound) {
            await payload.done(false);
            return;
        }
    }
    const saved = await mindMainRef.value?.saveToRemoteBindingTarget(payload.binding);
    if (!saved) {
        await payload.done(false);
        return;
    }
    const title = payload.overwriteExisting
        ? `已覆盖并绑定 ${payload.binding.filePath}`
        : `已保存并绑定 ${payload.binding.filePath}`;
    window.$toast({ title, type: 'success' });
    mindMainRef.value?.refreshSaveStatePresentation();
    await payload.done(true);
}

async function handleUnbindRemoteFile() {
    invalidRemoteBinding.value = null;
    const updated = await mindMainRef.value?.updateRemoteBindingState(null);
    if (!updated) return;
    window.$toast({ title: '已取消远程绑定', type: 'success' });
}

async function onOpenFolderClick() {
    if (!filePath.value) return;
    const result = await window.electronAPI.amind.openFolder({ filePath: filePath.value });
    if (!result?.ok) {
        toast(result?.error || '打开文件目录失败');
    }
}

async function onQuickNewClick() {
    try {
        await window.electronAPI.amind.newAndOpenWindow(
            DEBUG_NEW_MIND_SEED ? { seedConfig: DEBUG_NEW_MIND_SEED } : {}
        );
    } catch {
        toast('快速新建失败');
    }
}

async function onOpenRecentClick(targetPath: string) {
    try {
        await window.electronAPI.amind.openFileInWindow({ filePath: targetPath });
    } catch {
        toast('找不到该最近文件');
        await window.electronAPI.amind.removeRecent({ filePath: targetPath });
        await loadRecentPaths();
    }
}

async function onOpenLocalClick() {
    try {
        await window.electronAPI.amind.openDialog();
        await loadRecentPaths();
    } catch {
        toast('打开本地文件失败');
    }
}

async function onSwitchBoard(boardId: string) {
    await mindMainRef.value?.switchMindBoard(boardId);
    bumpDocMetaVersion();
}

async function onRenameBoard(payload: { boardId: string; title: string }) {
    await mindMainRef.value?.renameMindBoard(payload.boardId, payload.title);
    bumpDocMetaVersion();
}

async function onAddBoard() {
    await mindMainRef.value?.addMindBoard?.();
    bumpDocMetaVersion();
}

async function onDuplicateBoard(boardId: string) {
    await mindMainRef.value?.duplicateMindBoard?.(boardId);
    bumpDocMetaVersion();
}

async function onDeleteBoard(boardId: string) {
    await mindMainRef.value?.deleteMindBoard?.(boardId);
    bumpDocMetaVersion();
}

function onFitToCanvas() {
    mindMainRef.value?.fitToCanvas?.();
}

function onCenterOnRoot() {
    mindMainRef.value?.centerOnRoot?.();
}

function onExpandToLevel(level: number | 'all') {
    mindMainRef.value?.expandToLevel?.(level);
}

function onDocumentHealthCheckClick() {
    void mindMainRef.value?.runDocumentHealthCheck?.();
}

function toggleMinimap() {
    showMinimap.value = !showMinimap.value;
}

function onToggleShortcuts() {
    mindMainRef.value?.toggleShortcutsModal?.();
}

const viewModeByDocId = ref<Record<string, 'canvas' | 'outliner'>>({});
const activeViewMode = computed<'canvas' | 'outliner'>(() => {
    const id = activeDocumentId.value;
    return (id && viewModeByDocId.value[id]) || 'canvas';
});

function onViewModeChange(targetDocId: string, mode: 'canvas' | 'outliner') {
    viewModeByDocId.value[targetDocId] = mode;
}

function onSetViewMode(mode: 'canvas' | 'outliner') {
    if (activeDocumentId.value) {
        viewModeByDocId.value[activeDocumentId.value] = mode;
    }
    mindMainRef.value?.setViewMode?.(mode);
}
</script>

<style lang="scss" scoped>
.mind-container :deep(.window-header) {
    flex: 0 0 55px;
}

.mind-container :deep(.header-content) {
    flex: 1 1 auto;
    min-width: 0;
}

.mind-container :deep(.save-actions-menu),
.mind-container :deep(.save-actions-trigger),
.mind-container :deep(.mind-header-home-button),
.mind-container :deep(.mind-header-panel-actions),
.mind-container :deep(.mind-header-panel-entry),
.mind-container :deep(.mind-header-panel-button),
.mind-container :deep(.mind-header-user-section),
.mind-container :deep(.mind-header-avatar-container),
.mind-container :deep(.mind-header-user-action-btn),
.mind-container :deep(.mind-header-action-item),
.mind-container :deep(.mind-header-shortcut-entry) {
    -webkit-app-region: no-drag;
}

.mind-container {
    width: 100%;
    height: 100%;
    background-color: rgb(237, 240, 242);
    display: flex;
    flex-direction: column;
    border-radius: 10px;

    .mind-floating-notices {
        position: absolute;
        top: 14px;
        left: 50%;
        transform: translateX(-50%);
        z-index: 40;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 8px;
        max-width: min(640px, calc(100% - 36px));
        pointer-events: none;
    }

    .mind-status-banner {
        pointer-events: auto;
        width: fit-content;
        max-width: 100%;
        padding: 7px 8px 7px 10px;
        border-radius: 14px;
        border: 1px solid rgba(15, 23, 42, 0.08);
        background: rgba(255, 255, 255, 0.92);
        backdrop-filter: blur(16px);
        -webkit-backdrop-filter: blur(16px);
        box-shadow:
            0 12px 32px rgba(15, 23, 42, 0.1),
            0 2px 6px rgba(15, 23, 42, 0.04),
            inset 0 1px 0 rgba(255, 255, 255, 0.85);
        color: #1e293b;
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 8px 14px;
        font-size: 12.5px;
        line-height: 1.4;
        box-sizing: border-box;
        animation: mind-hud-enter 180ms cubic-bezier(0.22, 1, 0.36, 1);
    }

    .mind-status-banner-badge {
        width: 26px;
        height: 26px;
        border-radius: 8px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        flex: 0 0 auto;
    }

    .mind-status-banner-badge--warning {
        background: rgba(245, 158, 11, 0.14);
        color: #b45309;
    }

    .mind-status-banner-badge--recovery {
        background: rgba(37, 99, 235, 0.1);
        color: #2563eb;
    }

    .mind-status-banner-main {
        display: inline-flex;
        align-items: center;
        gap: 9px;
        min-width: 0;
        flex: 1 1 auto;
    }

    .mind-status-banner-text {
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        color: #334155;
    }

    .mind-status-banner-text strong {
        color: #0f172a;
        font-weight: 600;
    }

    .mind-status-banner-meta {
        color: #64748b;
        font-weight: 400;
    }

    .mind-status-banner-actions {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        flex: 0 0 auto;
    }

    .mind-status-banner-btn {
        height: 27px;
        padding: 0 10px;
        border-radius: 8px;
        border: 1px solid transparent;
        background: transparent;
        color: #475569;
        font-size: 12px;
        font-weight: 500;
        display: inline-flex;
        align-items: center;
        gap: 5px;
        cursor: pointer;
        transition: background-color 120ms ease, color 120ms ease, transform 120ms ease;
    }

    .mind-status-banner-btn:hover:not(:disabled) {
        background: rgba(15, 23, 42, 0.06);
        color: #0f172a;
    }

    .mind-status-banner-btn:disabled {
        opacity: 0.55;
        cursor: default;
    }

    .mind-status-banner-btn--primary {
        background: #111418;
        color: #ffffff;
        padding: 0 11px;
        box-shadow: 0 2px 6px rgba(15, 23, 42, 0.16);
    }

    .mind-status-banner-btn--primary:hover:not(:disabled) {
        background: #252a31;
        color: #ffffff;
    }

    .mind-status-banner-icon-btn {
        width: 26px;
        height: 26px;
        padding: 0;
        border: none;
        border-radius: 8px;
        background: transparent;
        color: #64748b;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        transition: background-color 120ms ease, color 120ms ease;
    }

    .mind-status-banner-icon-btn:hover {
        color: #0f172a;
        background: rgba(15, 23, 42, 0.06);
    }

    .mind-recovery-draft-list {
        flex: 1 0 100%;
        display: flex;
        flex-direction: column;
        gap: 6px;
        padding: 8px 4px 2px;
        border-top: 1px solid rgba(15, 23, 42, 0.07);
    }

    .mind-recovery-draft-row {
        display: flex;
        align-items: center;
        gap: 10px;
    }

    .mind-recovery-draft-name {
        flex: 1 1 auto;
        min-width: 0;
        font-weight: 600;
        color: #0f172a;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    .mind-recovery-draft-meta {
        flex: 0 0 auto;
        font-size: 11.5px;
        color: #64748b;
    }

    .mind-recovery-draft-row-actions {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        flex: 0 0 auto;
    }

    @keyframes mind-hud-enter {
        from {
            opacity: 0;
            transform: translateY(-6px) scale(0.985);
        }
        to {
            opacity: 1;
            transform: translateY(0) scale(1);
        }
    }

    .mind-document-stage {
        position: relative;
        flex: 1 1 auto;
        min-height: 0;
        min-width: 0;
        margin-left: 10px;
        margin-right: 10px;
    }

    .mind-container.is-zen-mode {
        border-radius: 0;

        .mind-document-stage {
            margin-left: 0;
            margin-right: 0;
        }

        :deep(.main-container) {
            border-radius: 0;
        }
    }

    .mind-zen-drag-strip {
        position: absolute;
        top: 0;
        left: 92px;
        right: 148px;
        height: 28px;
        z-index: 35;
        -webkit-app-region: drag;
        pointer-events: none;
    }

    .mind-zen-exit-pill {
        position: absolute;
        top: 12px;
        right: 16px;
        z-index: 44;
        height: 30px;
        padding: 0 11px;
        border-radius: 999px;
        border: 1px solid rgba(15, 23, 42, 0.12);
        background: rgba(255, 255, 255, 0.78);
        color: #334155;
        font-size: 12px;
        font-weight: 600;
        display: inline-flex;
        align-items: center;
        gap: 6px;
        cursor: pointer;
        opacity: 0.56;
        backdrop-filter: blur(12px) saturate(1.1);
        -webkit-backdrop-filter: blur(12px) saturate(1.1);
        box-shadow: 0 6px 18px rgba(15, 23, 42, 0.08);
        -webkit-app-region: no-drag;
        transition: opacity 0.18s ease, background-color 0.18s ease, transform 0.18s ease, box-shadow 0.18s ease;

        kbd {
            font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
            font-size: 10.5px;
            font-weight: 600;
            padding: 1px 5px;
            border-radius: 5px;
            background: rgba(15, 23, 42, 0.07);
            color: #475569;
        }

        &:hover {
            opacity: 1;
            background: rgba(255, 255, 255, 0.96);
            color: #0f172a;
            transform: translateY(-0.5px);
            box-shadow: 0 10px 24px rgba(15, 23, 42, 0.12);
        }
    }

    .mind-zen-pill-fade-enter-active,
    .mind-zen-pill-fade-leave-active {
        transition: opacity 0.18s ease, transform 0.18s ease;
    }

    .mind-zen-pill-fade-enter-from,
    .mind-zen-pill-fade-leave-to {
        opacity: 0;
        transform: translateY(-6px);
    }

    .mind-document-surface {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
    }

    .mind-document-stage.is-first-document-active :deep(.main-container) {
        border-top-left-radius: 0;
    }

    .mind-empty-workspace {
        flex: 1 1 auto;
        min-height: 0;
        margin: 0 10px;
        border-radius: 10px;
        background: #ffffff;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 12px;
    }

    .mind-empty-workspace-icon {
        width: 28px;
        height: 28px;
        opacity: 0.48;
    }

    .mind-empty-workspace-title {
        margin: 0;
        color: #596579;
        font-size: 14px;
        font-weight: 600;
    }

    .mind-empty-workspace-actions {
        display: flex;
        align-items: center;
        gap: 8px;
    }

    .mind-empty-workspace-actions button {
        height: 30px;
        padding: 0 13px;
        border: 1px solid rgba(100, 116, 139, 0.22);
        border-radius: 7px;
        background: #ffffff;
        color: #435066;
        font-size: 12px;
        font-weight: 600;
        cursor: pointer;
        transition: background-color 120ms ease, border-color 120ms ease, color 120ms ease;
    }

    .mind-empty-workspace-actions button:hover {
        border-color: rgba(71, 85, 105, 0.38);
        background: #f8fafc;
    }

    .mind-empty-workspace-actions .mind-empty-workspace-primary {
        border-color: #111418;
        background: #111418;
        color: #ffffff;
    }

    .mind-empty-workspace-actions .mind-empty-workspace-primary:hover {
        border-color: #252a31;
        background: #252a31;
        color: #ffffff;
    }

    .mind-empty-workspace-actions .mind-empty-workspace-primary:active {
        border-color: #090b0e;
        background: #090b0e;
        color: #ffffff;
    }

    .mind-empty-footer {
        height: 38px;
        flex: 0 0 38px;
    }

    .mind-header-user-section {
        flex: 0 0 auto;
        display: flex;
        align-items: center;
        gap: 6px;
        margin-right: 10px;
        padding: 4px 6px 4px 4px;
        background: rgba(0, 0, 0, 0.03);
        border-radius: 10px;
        border: 1px solid rgba(0, 0, 0, 0.06);
    }

    .mind-header-action-item {
        position: relative;
        flex: 0 0 auto;
    }

    .mind-header-avatar-container {
        position: relative;
        display: inline-flex;
        padding: 0;
        border: 0;
        border-radius: 50%;
        background: transparent;
        color: inherit;
        line-height: 0;
        cursor: pointer;
    }

    .mind-header-avatar-container:focus-visible {
        outline: 2px solid #111111;
        outline-offset: 3px;
    }

    .mind-header-user-avatar {
        transition: all 0.3s cubic-bezier(0.34, 1.56, 0.64, 1);
        border: 2px solid rgba(0, 0, 0, 0.08);
        will-change: transform;
    }

    .mind-header-avatar-container:hover .mind-header-user-avatar {
        transform: scale(1.08) rotate(5deg);
        box-shadow: 0 4px 12px rgba(16, 185, 129, 0.3);
    }

    .mind-header-user-action-btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 36px;
        height: 36px;
        border: none;
        border-radius: 8px;
        background: transparent;
        color: #64748b;
        cursor: pointer;
        transition: all 0.25s cubic-bezier(0.34, 1.56, 0.64, 1);
        position: relative;
    }

    .mind-header-user-action-btn::before {
        content: '';
        position: absolute;
        inset: 0;
        border-radius: 8px;
        background: rgba(16, 185, 129, 0.1);
        opacity: 0;
        transition: opacity 0.25s ease;
    }

    .mind-header-user-action-btn:hover {
        color: #059669;
    }

    .mind-header-user-action-btn:hover::before {
        opacity: 1;
    }

    .mind-header-meta {
        display: flex;
        align-items: center;
        flex: 0 1 auto;
        width: fit-content;
        max-width: min(30%, 420px);
        min-width: 0;
        padding: 6px 14px 6px 10px;
        border-radius: 14px;
        background: linear-gradient(180deg, rgba(255, 255, 255, 0.7), rgba(245, 247, 250, 0.46));
        backdrop-filter: blur(14px);
        -webkit-backdrop-filter: blur(14px);
        box-shadow:
            inset 0 1px 0 rgba(255, 255, 255, 0.72),
            0 10px 26px rgba(15, 23, 42, 0.06);
    }

    .mind-header-title {
        display: flex;
        align-items: center;
        gap: 9px;
        min-width: 0;
        width: fit-content;
        max-width: 100%;
    }

    .mind-header-name {
        flex: 1 1 auto;
        min-width: 0;
        font-size: 14px;
        font-weight: 600;
        color: #172033;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        letter-spacing: 0.01em;
    }

    .mind-header-home-button {
        flex: 0 0 auto;
        width: 30px;
        height: 30px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        padding: 0;
        border: none;
        border-radius: 8px;
        background: transparent;
        cursor: pointer;
        transition: background-color 0.16s ease;
    }

    .mind-header-home-button:hover {
        background: rgba(148, 163, 184, 0.18);
    }

    .mind-header-home-icon {
        width: 18px;
        height: 18px;
        display: block;
    }

    .mind-header-dirty-dot {
        width: 8px;
        height: 8px;
        border-radius: 999px;
        background: #f59e0b;
        box-shadow: 0 0 0 4px rgba(245, 158, 11, 0.14);
        flex: 0 0 auto;
    }

    .mind-header-saving-indicator {
        font-size: 12px;
        color: #8a94a6;
        font-weight: 500;
        white-space: nowrap;
        flex: 0 0 auto;
    }

    .mind-header-panel-actions {
        flex: 0 0 auto;
        margin-left: auto;
        display: flex;
        align-items: center;
        gap: 10px;
    }

    .mind-header-shortcuts {
        flex: 1 1 auto;
        min-width: 0;
        display: flex;
        justify-content: center;
        align-items: center;
        padding: 0 14px;
        transform: translateX(-28px);
    }

    .mind-header-shortcut-strip {
        display: inline-flex;
        align-items: center;
        gap: 1px;
        padding: 2px 0;
    }

    .mind-header-shortcut-entry {
        width: 52px;
        min-width: 52px;
        padding: 5px 4px 4px;
        border: none;
        border-radius: 12px;
        background: transparent;
        color: #253047;
        display: inline-flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 5px;
        cursor: pointer;
        transition:
            transform 0.16s ease,
            background-color 0.16s ease,
            color 0.16s ease,
            opacity 0.16s ease;
    }

    .mind-header-shortcut-entry:hover:not(:disabled) {
        transform: translateY(-1px);
        background: rgba(148, 163, 184, 0.16);
    }

    .mind-header-shortcut-entry:active:not(:disabled) {
        transform: translateY(0);
    }

    .mind-header-shortcut-entry:disabled,
    .mind-header-shortcut-entry.is-disabled {
        cursor: default;
        color: #9aa4b2;
        opacity: 0.58;
    }

    .mind-header-shortcut-icon {
        width: 17px;
        height: 17px;
        display: block;
        opacity: 0.9;
    }

    .mind-header-shortcut-label {
        font-size: 11px;
        line-height: 1;
        font-weight: 600;
        letter-spacing: 0.01em;
        user-select: none;
        pointer-events: none;
    }

    .mind-header-shortcut-divider {
        width: 1px;
        align-self: stretch;
        margin: 3px 2px;
        background: linear-gradient(180deg, rgba(148, 163, 184, 0), rgba(148, 163, 184, 0.55), rgba(148, 163, 184, 0));
    }

    .mind-header-share-button {
        height: 34px;
        padding: 0 16px;
        border: none;
        border-radius: 11px;
        background: #101317;
        color: #f8fafc;
        font-size: 12px;
        font-weight: 700;
        letter-spacing: 0.02em;
        box-shadow:
            0 10px 24px rgba(15, 23, 42, 0.16),
            inset 0 1px 0 rgba(255, 255, 255, 0.12);
        cursor: pointer;
        transition:
            transform 0.18s ease,
            box-shadow 0.18s ease,
            background-color 0.18s ease;
    }

    .mind-header-share-button:hover {
        background: #171b21;
        transform: translateY(-1px);
        box-shadow:
            0 14px 30px rgba(15, 23, 42, 0.2),
            inset 0 1px 0 rgba(255, 255, 255, 0.16);
    }

    .mind-header-share-button:active {
        transform: translateY(0);
    }

    .mind-header-panel-entry {
        flex: 0 0 auto;
        width: 44px;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 2px;
    }

    .mind-header-panel-button {
        width: 28px;
        height: 28px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        border: none;
        border-radius: 8px;
        background: transparent;
        cursor: pointer;
        transition: background-color 0.16s ease, transform 0.16s ease;
    }

    .mind-header-panel-button:hover,
    .mind-header-panel-button.is-active {
        background: rgba(156, 163, 175, 0.22);
        transform: translateY(-1px);
    }

    .mind-header-panel-button.is-active {
        box-shadow: inset 0 0 0 1px rgba(15, 23, 42, 0.08);
    }

    .mind-header-panel-icon {
        width: 16px;
        height: 16px;
        display: block;
        opacity: 0.82;
    }

    .mind-header-panel-label {
        font-size: 11px;
        line-height: 1;
        color: #6b7280;
        user-select: none;
        pointer-events: none;
    }

    .mind-footer-container {
        margin-left: 10px;
        margin-right: 10px;
    }

}
</style>
