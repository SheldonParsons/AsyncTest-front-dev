<template>
    <div class="mind-dashboard-page">
        <section class="mind-hero">
            <div class="mind-hero-main">
                <div class="mind-hero-logo-shell" aria-hidden="true">
                    <img class="mind-hero-logo" :src="mindLogo" alt="" />
                </div>
                <div class="mind-hero-copy">
                    <p class="mind-hero-eyebrow">AsyncTest Mind</p>
                    <h1 class="mind-hero-title">最近打开</h1>
                    <p class="mind-hero-description">
                        在这里继续你最近编辑过的思维导图，或者快速新建一张新的图。
                    </p>
                </div>
            </div>

            <div class="mind-hero-actions">
                <button class="mind-hero-button mind-hero-button--primary" type="button" @click="openMindNewInstance">
                    新建思维导图
                </button>
                <button class="mind-hero-button" type="button" @click="openLocalMindFile">
                    打开本地文件
                </button>
                <button class="mind-hero-button" type="button" @click="openMcpConfigDialog">
                    MCP 配置
                </button>
            </div>
        </section>

        <section v-if="mcpConnectionState?.hasVersionMismatch" class="mcp-version-warning" role="status">
            <strong>当前 AI Agent 仍在使用旧版 MCP</strong>
            <span>请重启 AI Agent，使其加载 AsyncTest 内置的最新 MCP。</span>
        </section>

        <section v-if="recoveryDrafts.length" class="mind-recovery-card" role="status">
            <div class="mind-recovery-card-head">
                <div class="mind-recovery-card-title">
                    <History :size="16" :stroke-width="2" />
                    <strong>检测到 {{ recoveryDrafts.length }} 份未保存的异常退出草稿</strong>
                </div>
                <span class="mind-recovery-card-subtitle">你可以恢复到编辑窗口继续保存，或直接丢弃。</span>
            </div>
            <div class="mind-recovery-card-list">
                <div v-for="draft in recoveryDrafts" :key="draft.recoveryId" class="mind-recovery-card-item">
                    <div class="mind-recovery-card-item-info">
                        <span class="mind-recovery-card-item-name" :title="draft.filePath || draft.title">{{ draft.title }}</span>
                        <span class="mind-recovery-card-item-meta">
                            {{ formatUpdatedAt(draft.savedAt) }} · {{ draft.nodeCount }} 个主题
                        </span>
                    </div>
                    <div class="mind-recovery-card-item-actions">
                        <button class="mind-recovery-btn mind-recovery-btn--primary" type="button"
                            @click="restoreRecoveryDraft(draft.recoveryId)">
                            <RotateCcw :size="13" :stroke-width="2" />
                            <span>恢复草稿</span>
                        </button>
                        <button class="mind-recovery-btn" type="button"
                            @click="discardRecoveryDraft(draft.recoveryId)">
                            <Trash2 :size="13" :stroke-width="2" />
                            <span>丢弃</span>
                        </button>
                    </div>
                </div>
            </div>
        </section>

        <section class="mind-recents-shell">
            <section v-if="recentMindEntries.length" class="mind-recents-grid">
                <article
                    v-for="entry in recentMindEntries"
                    :key="entry.filePath"
                    class="mind-recent-card"
                    @click="openRecentMind(entry.filePath)"
                    @contextmenu="openRecentContextMenu($event, entry)"
                >
                    <div class="mind-recent-preview">
                        <img
                            v-if="entry.previewUrl"
                            class="mind-recent-preview-image"
                            :src="entry.previewUrl"
                            :alt="entry.title || getRecentLabel(entry.filePath)"
                            @error="handlePreviewError(entry.filePath)"
                        />
                        <div v-else class="mind-recent-preview-placeholder">
                            <div class="mind-recent-placeholder-header">
                                <img class="mind-recent-placeholder-logo" :src="mindLogo" alt="" />
                                <span class="mind-recent-placeholder-label">Mind</span>
                            </div>
                            <span class="mind-recent-placeholder-name">{{ getRecentLabel(entry.filePath) }}</span>
                        </div>
                    </div>

                    <div class="mind-recent-meta">
                        <h3 class="mind-recent-name">{{ getRecentLabel(entry.filePath) }}</h3>
                        <p class="mind-recent-time">{{ formatUpdatedAt(entry.updatedAt) }}</p>
                    </div>
                </article>
            </section>

            <section v-else class="mind-recents-empty">
                <p class="mind-recents-empty-title">还没有最近打开的思维导图</p>
                <p class="mind-recents-empty-description">保存一次文件后，这里会显示自动生成的预览图片。</p>
            </section>
        </section>

        <div v-if="mcpConfigVisible" class="mcp-config-overlay" @click.self="closeMcpConfigDialog">
            <section class="mcp-config-dialog" role="dialog" aria-modal="true" aria-labelledby="mcp-config-title">
                <header class="mcp-config-header">
                    <div>
                        <p class="mcp-config-eyebrow">MCP</p>
                        <h2 id="mcp-config-title" class="mcp-config-title">stdio 配置</h2>
                        <p v-if="mcpConfig?.version" class="mcp-config-version">
                            应用内置版本 v{{ mcpConfig.version }}
                            <span v-if="mcpConfig.capabilityRevision"> · 能力版本 {{ mcpConfig.capabilityRevision }}</span>
                            <span v-if="mcpConfig.protocolRevision"> · 协议版本 {{ mcpConfig.protocolRevision }}</span>
                            <span v-if="mcpConfig.updatedAt"> · 更新日期 {{ mcpConfig.updatedAt }}</span>
                        </p>
                        <p v-if="connectedMcpVersionText" class="mcp-config-version">
                            当前连接 {{ connectedMcpVersionText }}
                        </p>
                        <p v-if="mcpConfig?.connection?.hasVersionMismatch" class="mcp-config-version-warning">
                            当前 AI Agent 仍在使用旧版 MCP，请重启 AI Agent。
                        </p>
                    </div>
                    <button class="mcp-config-close" type="button" aria-label="关闭" @click="closeMcpConfigDialog"></button>
                </header>

                <div v-if="mcpConfigLoading" class="mcp-config-state">正在读取配置...</div>
                <div v-else-if="mcpConfigError" class="mcp-config-state is-error">{{ mcpConfigError }}</div>
                <div v-else-if="mcpConfig" class="mcp-config-body">
                    <section class="mcp-config-item">
                        <div class="mcp-config-item-head">
                            <span class="mcp-config-label">服务名</span>
                            <button class="mcp-config-copy" type="button" @click="copyMcpValue(mcpConfig.serverName)">
                                复制
                            </button>
                        </div>
                        <div class="mcp-config-code is-single-line">{{ mcpConfig.serverName }}</div>
                    </section>

                    <section class="mcp-config-item">
                        <div class="mcp-config-item-head">
                            <span class="mcp-config-label">Command（启动命令）</span>
                            <button class="mcp-config-copy" type="button" @click="copyMcpValue(mcpConfig.command)">
                                复制
                            </button>
                        </div>
                        <div class="mcp-config-code is-single-line">{{ mcpConfig.command }}</div>
                    </section>

                    <section class="mcp-config-item">
                        <div class="mcp-config-item-head">
                            <span class="mcp-config-label">Args（启动参数）</span>
                            <button class="mcp-config-copy" type="button" @click="copyMcpValue(formatPrimaryMcpArg(mcpConfig.args))">
                                复制
                            </button>
                        </div>
                        <div class="mcp-config-code is-single-line">{{ formatPrimaryMcpArg(mcpConfig.args) }}</div>
                    </section>

                    <section v-if="hasMcpEnv(mcpConfig.env)" class="mcp-config-item">
                        <div class="mcp-config-item-head">
                            <span class="mcp-config-label">Env（环境变量）</span>
                            <button class="mcp-config-copy" type="button" @click="copyMcpValue(formatMcpEnv(mcpConfig.env))">
                                复制
                            </button>
                        </div>
                        <pre class="mcp-config-code is-block is-compact">{{ formatMcpEnv(mcpConfig.env) }}</pre>
                    </section>

                    <section class="mcp-config-item mcp-config-update-hint">
                        <div class="mcp-config-item-head">
                            <span class="mcp-config-label">MCP 更新后提示</span>
                            <button class="mcp-config-copy" type="button" @click="copyMcpValue(mcpRefreshPrompt)">
                                复制提示词
                            </button>
                        </div>
                        <p class="mcp-config-hint-text">
                            AsyncTest Mind MCP 已更新。如需继续使用旧会话，请复制下面提示发送给 AI Agent，让它重新读取最新能力说明。
                        </p>
                        <div class="mcp-config-code mcp-config-prompt">{{ mcpRefreshPrompt }}</div>
                    </section>

                    <section class="mcp-config-item mcp-config-item--separated">
                        <div class="mcp-config-item-head">
                            <span class="mcp-config-label">通用 stdio JSON</span>
                            <button class="mcp-config-copy" type="button" @click="copyMcpValue(mcpConfig.stdioJsonText)">
                                复制全部
                            </button>
                        </div>
                        <pre class="mcp-config-code is-block">{{ mcpConfig.stdioJsonText }}</pre>
                    </section>

                </div>
            </section>
        </div>
    </div>
</template>

<script lang="ts" setup>
import { DEBUG_NEW_MIND_SEED } from '@/mind/vue_views/main/constants';
import { History, RotateCcw, Trash2 } from '@/components/icons/lucide';
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';

const mindLogo = 'https://asynctest.oss-cn-shenzhen.aliyuncs.com/core/logo/mind_full.svg';

type RecentMindEntry = {
    filePath: string;
    title?: string | null;
    updatedAt?: string | null;
    previewUrl?: string | null;
};

type RecoveryDraftItem = {
    recoveryId: string;
    docId: string | null;
    filePath: string | null;
    title: string;
    savedAt: string | null;
    nodeCount: number;
};

type MindMcpConfig = {
    serverName: string;
    transport: string;
    version?: string;
    capabilityRevision?: number;
    protocolRevision?: number;
    updatedAt?: string;
    timezone?: string;
    responseProfile?: string;
    command: string;
    args: string[];
    env?: Record<string, string>;
    stdioJson: Record<string, {
        type: string;
        command: string;
        args: string[];
        env?: Record<string, string>;
    }>;
    stdioJsonText: string;
    codexToml: string;
    note?: string;
    connection?: MindMcpConnectionState;
};

type MindMcpConnectionState = {
    hasVersionMismatch?: boolean;
    connectedMcpClients?: Array<{
        version?: string | null;
        capabilityRevision?: number | null;
        protocolRevision?: number | null;
        mismatch?: boolean;
    }>;
};

const recentMindEntries = ref<RecentMindEntry[]>([]);
const recoveryDrafts = ref<RecoveryDraftItem[]>([]);
const mcpConfigVisible = ref(false);
const mcpConfigLoading = ref(false);
const mcpConfigError = ref<string | null>(null);
const mcpConfig = ref<MindMcpConfig | null>(null);
const mcpConnectionState = ref<MindMcpConnectionState | null>(null);
const connectedMcpVersionText = computed(() => {
    const clients = mcpConfig.value?.connection?.connectedMcpClients || [];
    if (!clients.length) return '';
    return [...new Set(clients.map((client) => {
        const version = client.version ? `v${client.version}` : '未知版本';
        const capability = client.capabilityRevision == null ? '' : ` / 能力版本 ${client.capabilityRevision}`;
        return `${version}${capability}`;
    }))].join('、');
});
const mcpRefreshPrompt = 'AsyncTest Mind MCP 已更新。请先调用 mind_get_mcp_capabilities 查看当前能力版本和推荐用法，并以最新返回信息为准重新评估工具选择，不要沿用旧会话中对旧版 MCP 的判断。';
let removeRecentUpdateListener: (() => void) | null = null;
let removeMcpControlListener: (() => void) | null = null;

onMounted(() => {
    void loadRecentMindEntries();
    void loadRecoveryDrafts();
    removeRecentUpdateListener = window.electronAPI.on('amind:recents-updated', () => {
        void loadRecentMindEntries();
        void loadRecoveryDrafts();
    });
    window.addEventListener('focus', handleWindowFocus);
    removeMcpControlListener = window.electronAPI.on('mind:mcp-control', (_event: unknown, payload: MindMcpConnectionState) => {
        mcpConnectionState.value = payload;
        if (mcpConfig.value) mcpConfig.value = { ...mcpConfig.value, connection: payload };
    });
    void window.electronAPI.invoke('mind:mcpGetControlStatus').then((payload: MindMcpConnectionState) => {
        mcpConnectionState.value = payload;
    });
});

onBeforeUnmount(() => {
    removeRecentUpdateListener?.();
    removeRecentUpdateListener = null;
    removeMcpControlListener?.();
    removeMcpControlListener = null;
    window.removeEventListener('focus', handleWindowFocus);
});

function handleWindowFocus() {
    void loadRecentMindEntries();
    void loadRecoveryDrafts();
}

async function loadRecoveryDrafts() {
    try {
        const list = await window.electronAPI.amind.recoveryListDrafts?.();
        recoveryDrafts.value = Array.isArray(list) ? list : [];
    } catch {
        recoveryDrafts.value = [];
    }
}

async function restoreRecoveryDraft(recoveryId: string) {
    try {
        await window.electronAPI.amind.recoveryRestoreDraft?.({ recoveryId });
        await loadRecoveryDrafts();
        window.$toast({ title: '已恢复未保存草稿', type: 'success' });
    } catch {
        window.$toast({ title: '恢复草稿失败', type: 'error' });
    }
}

async function discardRecoveryDraft(recoveryId: string) {
    try {
        await window.electronAPI.amind.recoveryClearDraft?.({ recoveryId });
        await loadRecoveryDrafts();
    } catch {
        window.$toast({ title: '丢弃草稿失败', type: 'error' });
    }
}

async function loadRecentMindEntries() {
    try {
        const entries = await window.electronAPI.amind.recentEntries();
        console.info('[mind-preview-debug] loadRecentMindEntries', {
            count: Array.isArray(entries) ? entries.length : 0,
            entries: Array.isArray(entries)
                ? entries.map((entry) => ({
                    filePath: entry?.filePath ?? null,
                    title: entry?.title ?? null,
                    updatedAt: entry?.updatedAt ?? null,
                    hasPreviewUrl: !!entry?.previewUrl,
                    previewUrlLength: typeof entry?.previewUrl === 'string' ? entry.previewUrl.length : 0,
                }))
                : [],
        });
        recentMindEntries.value = Array.isArray(entries) ? entries : [];
    } catch {
        recentMindEntries.value = [];
    }
}

async function openMindNewInstance() {
    try {
        await window.electronAPI.amind.newAndOpenWindow(
            DEBUG_NEW_MIND_SEED ? { seedConfig: DEBUG_NEW_MIND_SEED } : {}
        );
    } catch {
        window.$toast({ title: '新建思维导图失败', type: 'error' });
    }
}

async function openLocalMindFile() {
    try {
        await window.electronAPI.amind.openDialog();
        await loadRecentMindEntries();
    } catch {
        window.$toast({ title: '打开本地文件失败', type: 'error' });
    }
}

async function openMcpConfigDialog() {
    mcpConfigVisible.value = true;
    mcpConfigLoading.value = true;
    mcpConfigError.value = null;
    try {
        const result = await window.electronAPI.mcp?.mindConfig?.();
        if (!result?.command || !Array.isArray(result?.args) || !result?.stdioJsonText) {
            throw new Error('MCP 配置信息不完整');
        }
        mcpConfig.value = result;
    } catch (error) {
        mcpConfig.value = null;
        mcpConfigError.value = error instanceof Error ? error.message : '读取 MCP 配置失败';
    } finally {
        mcpConfigLoading.value = false;
    }
}

function closeMcpConfigDialog() {
    mcpConfigVisible.value = false;
}

function formatMcpArgs(args: string[]) {
    return JSON.stringify(args, null, 2);
}

function formatPrimaryMcpArg(args: string[]) {
    return args[0] ?? '';
}

function hasMcpEnv(env: Record<string, string> | undefined) {
    return !!env && Object.keys(env).length > 0;
}

function formatMcpEnv(env: Record<string, string> | undefined) {
    if (!env) return '';
    return Object.entries(env)
        .map(([key, value]) => `${key}=${value}`)
        .join('\n');
}

async function copyMcpValue(value: string) {
    try {
        await navigator.clipboard.writeText(value);
        window.$toast({ title: '已复制配置', type: 'success' });
    } catch {
        window.$toast({ title: '复制失败', type: 'error' });
    }
}

async function openRecentMind(filePath: string) {
    try {
        await window.electronAPI.amind.openFileInWindow({ filePath });
    } catch {
        window.$toast({ title: '找不到该最近文件', type: 'error' });
        await window.electronAPI.amind.removeRecent({ filePath });
        await loadRecentMindEntries();
    }
}

async function removeRecentEntry(filePath: string, options: { notifyMissing?: boolean } = {}) {
    await window.electronAPI.amind.removeRecent({ filePath });
    await loadRecentMindEntries();
    if (options.notifyMissing) {
        window.$toast({ title: '文件不存在，已移除最近打开记录', type: 'info' });
    }
}

async function ensureRecentFileExists(filePath: string) {
    const result = await window.electronAPI.amind.fileExists({ filePath });
    if (result?.ok && result?.exists) return true;
    await removeRecentEntry(filePath, { notifyMissing: true });
    return false;
}

async function revealRecentMindInFolder(filePath: string) {
    const exists = await ensureRecentFileExists(filePath);
    if (!exists) return;
    const result = await window.electronAPI.amind.openFolder({ filePath });
    if (!result?.ok) {
        window.$toast({ title: result?.error || '打开文件目录失败', type: 'error' });
        if (result?.error === '当前文件不存在' || result?.error === '当前文件目录不存在') {
            await removeRecentEntry(filePath, { notifyMissing: true });
        }
    }
}

async function removeRecentMind(filePath: string) {
    const exists = await window.electronAPI.amind.fileExists({ filePath });
    if (!exists?.ok || !exists?.exists) {
        await removeRecentEntry(filePath, { notifyMissing: true });
        return;
    }
    await removeRecentEntry(filePath);
    window.$toast({ title: '已移除最近打开记录', type: 'success' });
}

async function openRecentContextMenu(event: MouseEvent, entry: RecentMindEntry) {
    event.preventDefault();
    event.stopPropagation();
    const action = await window.electronAPI.wm.popupMenu({
        x: event.clientX,
        y: event.clientY,
        items: [
            { id: 'open-folder', label: '打开文件目录' },
            { id: 'remove-recent', label: '移除' },
        ],
    });
    if (action === 'open-folder') {
        await revealRecentMindInFolder(entry.filePath);
        return;
    }
    if (action === 'remove-recent') {
        await removeRecentMind(entry.filePath);
    }
}

function handlePreviewError(filePath: string) {
    const target = recentMindEntries.value.find((entry) => entry.filePath === filePath);
    if (target) target.previewUrl = null;
}

function getRecentLabel(filePath: string) {
    const parts = String(filePath ?? '').split(/[\\/]/).filter(Boolean);
    return parts[parts.length - 1] || filePath;
}

function formatUpdatedAt(value?: string | null) {
    if (!value) return '尚无保存时间';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '尚无保存时间';
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')} ${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}
</script>

<style lang="scss" scoped>
.mind-dashboard-page {
    height: 100vh;
    min-height: 0;
    box-sizing: border-box;
    padding: 24px;
    background: #ffffff;
    display: flex;
    flex-direction: column;
    gap: 18px;
    overflow: hidden;
}

.mind-recents-shell {
    flex: 1 1 auto;
    min-height: 0;
    overflow-y: auto;
    overflow-x: hidden;
    padding: 4px 4px 8px 0;
}

.mcp-version-warning {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 10px 14px;
    border: 1px solid #f1c98f;
    border-radius: 8px;
    background: #fff8ed;
    color: #7a4510;
    font-size: 13px;
    line-height: 1.45;
}

.mcp-version-warning strong {
    white-space: nowrap;
}

.mind-recovery-card {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 12px 16px;
    border: 1px solid #e5e7eb;
    border-radius: 14px;
    background: linear-gradient(180deg, #ffffff, #f8fafc);
    box-shadow: 0 8px 24px rgba(15, 23, 42, 0.05);
    color: #0f172a;
}

.mind-recovery-card-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 6px 12px;
}

.mind-recovery-card-title {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    font-size: 13px;
    color: #0f172a;
}

.mind-recovery-card-title svg {
    color: #2563eb;
}

.mind-recovery-card-subtitle {
    font-size: 12px;
    color: #64748b;
}

.mind-recovery-card-list {
    display: flex;
    flex-direction: column;
    gap: 6px;
}

.mind-recovery-card-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 8px 10px 8px 12px;
    border-radius: 10px;
    background: #ffffff;
    border: 1px solid rgba(15, 23, 42, 0.07);
}

.mind-recovery-card-item-info {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
    flex: 1 1 auto;
}

.mind-recovery-card-item-name {
    font-size: 13px;
    font-weight: 600;
    color: #0f172a;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.mind-recovery-card-item-meta {
    flex: 0 0 auto;
    font-size: 12px;
    color: #64748b;
}

.mind-recovery-card-item-actions {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex: 0 0 auto;
}

.mind-recovery-btn {
    height: 28px;
    padding: 0 10px;
    border-radius: 7px;
    border: 1px solid rgba(15, 23, 42, 0.14);
    background: #ffffff;
    color: #334155;
    font-size: 12px;
    font-weight: 500;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    cursor: pointer;
    transition: background-color 120ms ease, border-color 120ms ease;
}

.mind-recovery-btn:hover {
    background: #f8fafc;
    border-color: rgba(15, 23, 42, 0.28);
}

.mind-recovery-btn--primary {
    border-color: #111418;
    background: #111418;
    color: #ffffff;
}

.mind-recovery-btn--primary:hover {
    border-color: #252a31;
    background: #252a31;
    color: #ffffff;
}

.mind-hero {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    padding: 14px 18px;
    border-radius: 18px;
    background:
        radial-gradient(circle at top left, rgba(16, 185, 129, 0.08), transparent 30%),
        linear-gradient(180deg, #ffffff, #f8fafc);
    border: 1px solid #e5e7eb;
    box-shadow: 0 18px 44px rgba(15, 23, 42, 0.08);
}

.mind-hero-main {
    display: flex;
    align-items: center;
    gap: 12px;
    min-width: 0;
}

.mind-hero-logo-shell {
    width: 48px;
    height: 48px;
    border-radius: 14px;
    display: flex;
    align-items: center;
    justify-content: center;
    background:
        linear-gradient(180deg, rgba(255, 255, 255, 0.96), rgba(240, 253, 244, 0.96)),
        rgba(16, 185, 129, 0.04);
    border: 1px solid rgba(16, 185, 129, 0.18);
    box-shadow:
        inset 0 1px 0 rgba(255, 255, 255, 0.9),
        0 8px 22px rgba(15, 23, 42, 0.06);
}

.mind-hero-logo {
    width: 30px;
    height: 24px;
    display: block;
    object-fit: contain;
}

.mind-hero-copy {
    min-width: 0;
    max-width: 720px;
}

.mind-hero-eyebrow {
    margin: 0 0 2px 0;
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: #34d399;
}

.mind-hero-title {
    margin: 0;
    font-size: 22px;
    line-height: 1.1;
    font-weight: 800;
    color: #111827;
}

.mind-hero-description {
    margin: 4px 0 0 0;
    font-size: 12px;
    line-height: 1.45;
    color: #6b7280;
}

.mind-hero-actions {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
}

.mind-hero-button {
    border: 1px solid #d1d5db;
    border-radius: 10px;
    padding: 8px 12px;
    background: #ffffff;
    color: #1f2937;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
    transition: transform 0.18s ease, box-shadow 0.18s ease, border-color 0.18s ease;
}

.mind-hero-button:hover {
    transform: translateY(-1px);
    box-shadow: 0 10px 24px rgba(15, 23, 42, 0.08);
    border-color: rgba(16, 185, 129, 0.3);
}

.mind-hero-button--primary {
    background: linear-gradient(135deg, #ffffff, #f9fafb);
    color: #ffffff;
    border-color: rgba(16, 185, 129, 0.28);
    box-shadow: 0 14px 30px rgba(15, 23, 42, 0.08);
    color: #065f46;
}

.mind-recents-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
    gap: 14px;
    padding-top: 4px;
}

.mind-recent-card {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 12px;
    border-radius: 18px;
    background: linear-gradient(180deg, #ffffff, #fbfbfc);
    border: 1px solid #e5e7eb;
    cursor: pointer;
    transition: transform 0.18s ease, box-shadow 0.18s ease, border-color 0.18s ease;
    box-shadow: 0 8px 20px rgba(15, 23, 42, 0.06);
}

.mind-recent-card:hover {
    transform: translateY(-2px);
    border-color: rgba(16, 185, 129, 0.34);
    box-shadow: 0 16px 30px rgba(15, 23, 42, 0.1);
}

.mind-recent-preview {
    position: relative;
    width: 100%;
    aspect-ratio: 16 / 9;
    overflow: hidden;
    border-radius: 14px;
    background: linear-gradient(135deg, #ffffff, #f3f4f6);
    border: 1px solid #e5e7eb;
}

.mind-recent-preview-image {
    width: 100%;
    height: 100%;
    display: block;
    object-fit: cover;
}

.mind-recent-preview-placeholder {
    box-sizing: border-box;
    width: 100%;
    height: 100%;
    display: flex;
    flex-direction: column;
    justify-content: flex-start;
    align-items: flex-start;
    gap: 6px;
    padding: 10px;
    background:
        radial-gradient(circle at top left, rgba(16, 185, 129, 0.08), transparent 42%),
        linear-gradient(160deg, #ffffff, #f3f4f6);
}

.mind-recent-placeholder-header {
    width: 100%;
    display: flex;
    align-items: center;
    gap: 8px;
}

.mind-recent-placeholder-logo {
    width: 22px;
    height: 17px;
    display: block;
    object-fit: contain;
}

.mind-recent-placeholder-label {
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: #34d399;
}

.mind-recent-placeholder-name {
    display: block;
    width: 100%;
    font-size: 13px;
    font-weight: 700;
    line-height: 1.35;
    color: #111827;
    overflow: hidden;
    text-overflow: ellipsis;
    display: -webkit-box;
    -webkit-line-clamp: 4;
    line-clamp: 4;
    -webkit-box-orient: vertical;
    word-break: break-all;
    overflow-wrap: break-word;
}

.mind-recent-meta {
    min-width: 0;
}

.mind-recent-name {
    margin: 0;
    font-size: 14px;
    font-weight: 700;
    color: #111827;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.mind-recent-time {
    margin: 6px 0 0 0;
    font-size: 12px;
    color: #6b7280;
}

.mind-recents-empty {
    padding: 28px;
    border-radius: 22px;
    background: linear-gradient(180deg, #ffffff, #fbfbfc);
    border: 1px solid #e5e7eb;
    text-align: center;
    color: #6b7280;
    box-shadow: 0 12px 30px rgba(15, 23, 42, 0.06);
}

.mind-recents-empty-title {
    margin: 0;
    font-size: 15px;
    font-weight: 700;
    color: #111827;
}

.mind-recents-empty-description {
    margin: 8px 0 0 0;
    font-size: 13px;
}

.mcp-config-overlay {
    position: fixed;
    inset: 0;
    z-index: 1000;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 24px;
    background: rgba(15, 23, 42, 0.36);
    backdrop-filter: blur(10px);
}

.mcp-config-dialog {
    width: min(760px, 100%);
    max-height: min(82vh, 720px);
    overflow: hidden;
    display: flex;
    flex-direction: column;
    border-radius: 22px;
    background: linear-gradient(180deg, #ffffff, #f9fafb);
    border: 1px solid rgba(229, 231, 235, 0.95);
    box-shadow: 0 24px 70px rgba(15, 23, 42, 0.24);
}

.mcp-config-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    padding: 22px 24px 18px;
    border-bottom: 1px solid #e5e7eb;
}

.mcp-config-eyebrow {
    margin: 0 0 6px;
    color: #10b981;
    font-size: 12px;
    font-weight: 800;
    letter-spacing: 0.08em;
}

.mcp-config-title {
    margin: 0;
    color: #111827;
    font-size: 22px;
    font-weight: 800;
    line-height: 1.2;
}

.mcp-config-version {
    margin: 7px 0 0;
    color: #6b7280;
    font-size: 12px;
    font-weight: 700;
}

.mcp-config-version-warning {
    margin: 8px 0 0;
    color: #9a4e0b;
    font-size: 12px;
    font-weight: 700;
}

.mcp-config-close {
    position: relative;
    width: 32px;
    height: 32px;
    flex: 0 0 auto;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 0;
    border: 0;
    border-radius: 8px;
    appearance: none;
    background: transparent;
    color: #6b7280;
    cursor: pointer;
    transition: background-color 0.18s ease, color 0.18s ease;
}

.mcp-config-close::before,
.mcp-config-close::after {
    position: absolute;
    top: 50%;
    left: 50%;
    width: 16px;
    height: 2px;
    content: '';
    border-radius: 999px;
    background: currentColor;
}

.mcp-config-close::before {
    transform: translate(-50%, -50%) rotate(45deg);
}

.mcp-config-close::after {
    transform: translate(-50%, -50%) rotate(-45deg);
}

.mcp-config-close:hover {
    background: #f3f4f6;
    color: #111827;
}

.mcp-config-body {
    min-height: 0;
    overflow: auto;
    padding: 20px 24px 24px;
    display: flex;
    flex-direction: column;
    gap: 14px;
}

.mcp-config-state {
    padding: 28px 24px;
    color: #6b7280;
    font-size: 14px;
}

.mcp-config-state.is-error {
    color: #b91c1c;
}

.mcp-config-item {
    border: 1px solid #e5e7eb;
    border-radius: 16px;
    background: rgba(255, 255, 255, 0.76);
    padding: 14px;
}

.mcp-config-item--separated {
    margin-top: 8px;
}

.mcp-config-update-hint {
    background: #f8fafc;
}

.mcp-config-item-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 10px;
}

.mcp-config-label {
    color: #374151;
    font-size: 12px;
    font-weight: 800;
}

.mcp-config-copy {
    border: 1px solid #d1d5db;
    border-radius: 10px;
    background: #ffffff;
    color: #1f2937;
    font-size: 12px;
    font-weight: 700;
    padding: 7px 10px;
    cursor: pointer;
    transition: border-color 0.18s ease, box-shadow 0.18s ease, transform 0.18s ease;
}

.mcp-config-copy:hover {
    transform: translateY(-1px);
    border-color: rgba(16, 185, 129, 0.34);
    box-shadow: 0 8px 18px rgba(15, 23, 42, 0.08);
}

.mcp-config-code {
    box-sizing: border-box;
    width: 100%;
    color: #111827;
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace;
    font-size: 12px;
    line-height: 1.55;
    user-select: text;
    overflow-wrap: anywhere;
}

.mcp-config-code.is-single-line {
    min-height: auto;
    padding: 0;
    white-space: normal;
}

.mcp-config-code.is-block {
    margin: 0;
    max-height: 220px;
    padding: 0;
    white-space: pre;
    overflow: auto;
}

.mcp-config-code.is-compact {
    max-height: 120px;
}

.mcp-config-hint-text {
    margin: 0 0 10px;
    color: #4b5563;
    font-size: 13px;
    line-height: 1.65;
}

.mcp-config-prompt {
    color: #1f2937;
    line-height: 1.7;
}
</style>
