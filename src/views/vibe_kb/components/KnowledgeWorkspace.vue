<template>
  <div class="vb-ws" :style="wsGridStyle">
    <!-- Left Rail (Pure Read-Only Tree & Search) -->
    <aside v-show="!railCollapsed" class="vb-rail">
      <div class="vb-rail-head">
        <VibeInput
          ref="searchInputRef"
          v-model="searchQuery"
          type="search"
          size="sm"
          placeholder="搜索原文、错误码、规则… (⌘K)"
          aria-label="搜索项目知识"
          clearable
          @update:model-value="onSearchInput"
          @enter="runSearch"
          @clear="clearSearch"
        >
          <template #prefix>
            <Search :size="13" :stroke-width="2" />
          </template>
        </VibeInput>

        <!-- Search Mode Pills when searching -->
        <div v-if="searchActive || searchQuery" class="vb-search-controls">
          <div class="vb-mode-chips">
            <button
              v-for="m in searchModes"
              :key="m.value"
              type="button"
              class="vb-chip-btn"
              :class="{ active: searchMode === m.value }"
              @click="switchSearchMode(m.value)"
            >
              {{ m.label }}
            </button>
          </div>
          <VibeSelect
            v-if="dirOptions.length > 1"
            v-model="searchPrefix"
            :options="dirOptions"
            size="sm"
            aria-label="限定检索目录"
            @change="runSearch"
          />
        </div>
      </div>

      <!-- Search Results List -->
      <div v-if="searchActive" class="vb-rail-scroll">
        <div class="vb-meta-row">
          <span>命中 {{ searchHits.length }} 条 · {{ searchModeUsed }}</span>
          <span v-if="searchLatencyMs !== null" class="vb-mono">{{ searchLatencyMs }} ms</span>
        </div>

        <div v-if="searchDegraded" class="vb-inline-alert is-warn">
          <TriangleAlert :size="13" :stroke-width="2" />
          <span>检索已降级：{{ searchDegraded }}</span>
        </div>

        <div v-if="searchMissingEntities.length" class="vb-inline-alert is-info">
          <ShieldAlert :size="13" :stroke-width="2" />
          <span>实体守卫：知识库未收录 <code>{{ searchMissingEntities.join(', ') }}</code></span>
        </div>

        <div v-if="searching" class="vb-empty-hint">检索中…</div>
        <div v-else-if="!searchHits.length" class="vb-empty-hint">未命中相关内容</div>

        <button
          v-for="(hit, idx) in searchHits"
          :key="`${hit.path}-${hit.start_line}-${idx}`"
          type="button"
          class="vb-hit-card"
          @click="openSearchHit(hit)"
        >
          <div class="vb-hit-top">
            <span class="vb-hit-title">{{ hit.title }}</span>
            <span class="vb-hit-ln vb-mono">L{{ hit.start_line }}-{{ hit.end_line }}</span>
          </div>
          <div class="vb-hit-path vb-mono">{{ hit.path }}</div>
          <div class="vb-hit-meta">
            <span v-for="ch in hit.channels" :key="ch" class="vb-ch-pill" :class="`is-${ch}`">{{ ch }}</span>
            <span class="vb-score vb-mono">{{ hit.score.toFixed(3) }}</span>
          </div>
          <div class="vb-hit-snippet">{{ hit.content.slice(0, 110) }}</div>
        </button>
      </div>

      <!-- Document Tree -->
      <div v-else class="vb-rail-scroll">
        <div class="vb-meta-row">
          <span>文档树（{{ totalDocs }}）</span>
          <div class="vb-meta-actions">
            <button
              type="button"
              class="vb-rail-pill-btn"
              aria-label="项目知识库健康体检"
              title="健康体检（重复/超重/无结构/陈旧/孤儿图）"
              :disabled="!projectId"
              @click="healthAuditOpen = true"
            >
              <Activity :size="12" :stroke-width="2" />
              <span>健康体检</span>
            </button>
            <button
              v-if="canViewAudit"
              type="button"
              class="vb-ghost-ico"
              aria-label="补齐当前项目缺失向量"
              title="补齐缺失向量"
              :disabled="!projectId || syncingProjectEmb"
              @click="onQuickSyncEmbeddings"
            >
              <Zap :size="13" :stroke-width="2" :class="{ 'vb-spin': syncingProjectEmb }" />
            </button>
            <button
              type="button"
              class="vb-ghost-ico"
              aria-label="刷新文档列表"
              title="刷新文档树"
              @click="loadTree"
            >
              <RefreshCw :size="13" :stroke-width="2" :class="{ 'vb-spin': loadingTree }" />
            </button>
          </div>
        </div>

        <!-- Tag Quick Filter -->
        <div v-if="allTags.length" class="vb-tag-filter-row">
          <button
            type="button"
            class="vb-tag-filter"
            :class="{ active: !selectedTag }"
            @click="selectedTag = ''"
          >
            全部
          </button>
          <button
            v-for="tag in allTags.slice(0, 12)"
            :key="tag"
            type="button"
            class="vb-tag-filter"
            :class="{ active: selectedTag === tag }"
            @click="selectedTag = selectedTag === tag ? '' : tag"
          >
            #{{ tag }}
          </button>
        </div>

        <div v-if="loadingTree && !treeDocs.length" class="vb-empty-hint">加载文档树…</div>
        <div v-else-if="!filteredTreeDocs.length" class="vb-empty-hint">
          {{ treeDocs.length ? '当前标签下无文档' : '当前项目暂无知识文档，请通过 MCP 客户端写入后刷新查看。' }}
        </div>

        <template v-else>
          <div v-for="node in flatTreeNodes" :key="node.key">
            <button
              v-if="node.type === 'folder'"
              type="button"
              class="vb-folder-row"
              :style="{ paddingLeft: `${node.depth * 14 + 8}px` }"
              @click="toggleFolder(node.folderPath)"
            >
              <ChevronRight v-if="collapsedFolders.has(node.folderPath)" :size="13" :stroke-width="2" />
              <ChevronDown v-else :size="13" :stroke-width="2" />
              <FolderOpen :size="14" :stroke-width="1.9" class="vb-folder-ico" />
              <span class="vb-folder-name">{{ node.name }}</span>
              <span class="vb-folder-cnt vb-mono">{{ node.count }}</span>
            </button>

            <button
              v-else
              type="button"
              class="vb-doc-row"
              :class="{ active: currentDoc?.path === node.doc.path }"
              :style="{ paddingLeft: `${node.depth * 14 + 12}px` }"
              @click="selectDocument(node.doc.path)"
              @contextmenu="openDocContextMenu($event, node.doc)"
            >
              <FileText :size="14" :stroke-width="1.9" class="vb-doc-ico" />
              <div class="vb-doc-info">
                <div class="vb-doc-name">{{ node.doc.title }}</div>
                <div v-if="node.doc.summary" class="vb-doc-sum">{{ node.doc.summary }}</div>
              </div>
              <Lock
                v-if="node.doc.is_protected"
                :size="12"
                :stroke-width="2.1"
                class="vb-doc-lock-ico"
                aria-label="已开启只读保护"
              />
              <span class="vb-rev-chip vb-mono">r{{ node.doc.rev }}</span>
            </button>
          </div>

          <button
            v-if="hasMoreDocs"
            type="button"
            class="vb-load-more"
            :disabled="loadingTree"
            @click="loadMoreTree"
          >
            {{ loadingTree ? '加载中…' : `加载更多文档（已显示 ${treeDocs.length} / ${totalDocs}）` }}
          </button>
        </template>
      </div>
    </aside>

    <!-- Drag Resize Handle -->
    <div
      v-show="!railCollapsed"
      class="vb-resize-handle"
      role="separator"
      aria-orientation="vertical"
      aria-label="调整文档栏宽度"
      @mousedown="startResize"
    />

    <!-- Main Read-Only Workspace Canvas -->
    <section class="vb-main">
      <!-- Empty Welcome -->
      <div v-if="!currentDoc" class="vb-welcome">
        <div class="vb-welcome-badge">
          <span class="vb-emerald-dot" />
          <span>AsyncTest Vibe v2 · 只读原文真相视图</span>
        </div>
        <h2 class="vb-welcome-h2">透明、精准、可溯源的团队知识库</h2>
        <p class="vb-welcome-desc">
          在左侧选择任意文档查看排版、带行号原文与修订差异，支持行号级深链引用；文档写入与维护统一通过 MCP 客户端完成。
        </p>
        <div class="vb-welcome-actions">
          <button
            type="button"
            class="vb-btn vb-btn--primary vb-btn--pill"
            @click="emit('switchTab', 'playground')"
          >
            <Sparkles :size="14" :stroke-width="2" />
            <span>打开检索调试台</span>
          </button>
          <button
            type="button"
            class="vb-btn vb-btn--pill"
            @click="emit('switchTab', 'mcp')"
          >
            <Link2 :size="14" :stroke-width="2" />
            <span>MCP 接入配置</span>
          </button>
        </div>
      </div>

      <!-- Active Document Read-Only Workspace -->
      <template v-else>
        <header class="vb-doc-toolbar">
          <div class="vb-crumb-group">
            <button
              type="button"
              class="vb-icon-btn"
              :aria-label="railCollapsed ? '展开文档目录栏' : '收起文档目录栏'"
              :title="railCollapsed ? '展开目录栏' : '收起目录栏'"
              @click="railCollapsed = !railCollapsed"
            >
              <PanelLeftOpen v-if="railCollapsed" :size="15" :stroke-width="1.9" />
              <PanelLeftClose v-else :size="15" :stroke-width="1.9" />
            </button>
            <span class="vb-crumb vb-mono" :title="currentDoc.path">{{ currentDoc.path }}</span>
            <span class="vb-rev-pill vb-mono">rev {{ currentDoc.rev }}</span>
            <span v-if="highlightRange" class="vb-hl-pill vb-mono">
              L{{ highlightRange.start }}<template v-if="highlightRange.end > highlightRange.start">-L{{ highlightRange.end }}</template>
            </span>
          </div>

          <div class="vb-mode-tabs" role="tablist">
            <button type="button" :class="{ active: viewMode === 'preview' }" @click="viewMode = 'preview'">
              <BookOpen :size="13" :stroke-width="1.9" />
              <span>排版</span>
            </button>
            <button type="button" :class="{ active: viewMode === 'raw' }" @click="viewMode = 'raw'">
              <Braces :size="13" :stroke-width="1.9" />
              <span>原文+行号</span>
            </button>
            <button type="button" :class="{ active: viewMode === 'history' }" @click="loadDocumentHistory">
              <History :size="13" :stroke-width="1.9" />
              <span>版本历史</span>
            </button>
          </div>

          <div class="vb-doc-actions">
            <button
              v-if="currentDoc.is_latest && !currentDoc.is_deleted"
              type="button"
              class="vb-lock-pill"
              :class="{ locked: Boolean(currentDoc.is_protected) }"
              :disabled="togglingProtection"
              :aria-label="currentDoc.is_protected ? '解除文档只读保护' : '开启文档只读保护'"
              :title="
                currentDoc.is_protected
                  ? '已开启只读保护：AI/MCP 无法直接覆盖或删除，将被引导写 drafts/；点击可临时解锁'
                  : '点击开启只读保护：防止 AI/MCP 误覆盖或误删核心规范'
              "
              @click="onToggleProtection"
            >
              <Lock v-if="currentDoc.is_protected" :size="13" :stroke-width="2.1" />
              <LockOpen v-else :size="13" :stroke-width="1.9" />
              <span>{{ currentDoc.is_protected ? '只读保护中' : '保护锁' }}</span>
            </button>
            <button
              type="button"
              class="vb-icon-btn"
              aria-label="复制 Markdown 引用格式"
              title="复制引用（同 MCP Citation）"
              @click="copyCitation"
            >
              <Check v-if="copiedKey === 'cite'" :size="15" :stroke-width="2" />
              <Quote v-else :size="15" :stroke-width="1.9" />
            </button>
            <button
              type="button"
              class="vb-icon-btn"
              aria-label="复制当前原文"
              title="复制原文"
              @click="copyRawContent"
            >
              <Check v-if="copiedKey === 'raw'" :size="15" :stroke-width="2" />
              <Copy v-else :size="15" :stroke-width="1.9" />
            </button>
            <button
              type="button"
              class="vb-icon-btn"
              aria-label="复制带版本与行号的深链"
              title="复制深链 URL"
              @click="copyDeepLink"
            >
              <Check v-if="copiedKey === 'link'" :size="15" :stroke-width="2" />
              <Link2 v-else :size="15" :stroke-width="1.9" />
            </button>
            <button
              type="button"
              class="vb-icon-btn"
              aria-label="下载原始 Markdown 文件"
              title="下载 .md"
              @click="onDownloadRaw"
            >
              <Download :size="15" :stroke-width="1.9" />
            </button>
          </div>
        </header>

        <!-- Historical Snapshot Banner (Read-only navigation to latest) -->
        <div v-if="!currentDoc.is_latest" class="vb-snap-banner">
          <TriangleAlert :size="15" :stroke-width="2" />
          <span>
            正在查看历史快照 <strong>rev {{ currentDoc.rev }}</strong>
            <template v-if="currentDoc.is_deleted">（该文档当前已软删除）</template>
            <template v-else>（最新版本 rev {{ currentDoc.latest_rev }}）</template>
          </span>
          <div v-if="!currentDoc.is_deleted" class="vb-snap-actions">
            <button
              type="button"
              class="vb-btn vb-btn--sm"
              @click="selectDocument(currentDoc.path, null)"
            >
              查看最新 rev {{ currentDoc.latest_rev }}
            </button>
          </div>
        </div>

        <!-- Drafts Comparison Banner (Closed-loop review for protected doc drafts/) -->
        <div v-if="draftTargetDoc" class="vb-draft-banner">
          <GitCompareArrows :size="15" :stroke-width="2" />
          <span>
            当前为对正式文档 <code class="vb-mono">{{ draftTargetDoc.path }}</code>（rev {{ draftTargetDoc.rev }}）的草稿修改建议
          </span>
          <div class="vb-snap-actions">
            <button
              type="button"
              class="vb-btn vb-btn--primary vb-btn--sm"
              @click="openDraftDiffModal"
            >
              <GitCompareArrows :size="12" :stroke-width="2" />
              <span>对比正式版 Diff</span>
            </button>
            <button
              type="button"
              class="vb-btn vb-btn--sm"
              @click="selectDocument(draftTargetDoc.path)"
            >
              打开正式版
            </button>
          </div>
        </div>

        <p v-if="errorMsg" class="vb-error-banner">{{ errorMsg }}</p>

        <!-- Mode 1: Editorial Preview + Sticky Outline -->
        <div v-if="viewMode === 'preview'" class="vb-preview-grid">
          <div class="vb-article-scroll">
            <article class="vb-article-card">
              <div class="vb-doc-meta-strip">
                <span v-if="currentDoc.updated_by_name">
                  <UserRound :size="12" :stroke-width="2" />
                  {{ currentDoc.updated_by_name }}
                </span>
                <span v-if="currentDoc.updated_at" class="vb-mono">
                  <Clock :size="12" :stroke-width="2" />
                  {{ formatTime(currentDoc.updated_at) }}
                </span>
                <span class="vb-mono">{{ currentDoc.total_lines }} 行</span>
                <span class="vb-mono">SHA {{ currentDoc.content_sha256.slice(0, 10) }}</span>
              </div>

              <h1 class="vb-doc-h1">{{ currentDoc.title }}</h1>
              <p v-if="currentDoc.summary" class="vb-doc-summary">{{ currentDoc.summary }}</p>

              <div v-if="currentDoc.tags?.length" class="vb-doc-tags">
                <span v-for="t in currentDoc.tags" :key="t" class="vb-doc-tag">#{{ t }}</span>
              </div>

              <div class="vb-markdown" v-html="renderedHtml" @click="onMarkdownClick" />
            </article>
          </div>

          <aside v-if="currentDoc.outline.length" class="vb-outline">
            <div class="vb-outline-hdr">
              <ListTree :size="13" :stroke-width="2" />
              <span>章节大纲</span>
            </div>
            <button
              v-for="(h, idx) in currentDoc.outline"
              :key="idx"
              type="button"
              class="vb-outline-item"
              :style="{ paddingLeft: `${(h.level - 1) * 11 + 8}px` }"
              @click="jumpToRawLines(h.start_line, h.end_line)"
            >
              <span class="vb-outline-text">{{ h.title }}</span>
              <span class="vb-outline-ln vb-mono">L{{ h.start_line }}</span>
            </button>
          </aside>
        </div>

        <!-- Mode 2: Verbatim Raw Source -->
        <div v-else-if="viewMode === 'raw'" class="vb-raw-pane">
          <div class="vb-raw-meta">
            <span>共 {{ rawLines.length }} 行 · SHA-256 <code class="vb-mono">{{ currentDoc.content_sha256.slice(0, 14) }}</code> · 点击行号定位（Shift + 点击选区间）</span>
            <button
              v-if="highlightRange"
              type="button"
              class="vb-btn vb-btn--sm"
              @click="copyCitation"
            >
              <Quote :size="12" :stroke-width="2" />
              <span>复制选中行引用</span>
            </button>
          </div>
          <div class="vb-raw-scroll">
            <div class="vb-code-table vb-mono">
              <div
                v-for="(line, i) in rawLines"
                :id="`kb-L${i + 1}`"
                :key="i"
                class="vb-code-row"
                :class="{ highlighted: isLineHighlighted(i + 1) }"
              >
                <button
                  type="button"
                  class="vb-ln-btn"
                  :aria-label="`定位第 ${i + 1} 行`"
                  @click="onLineNumberClick(i + 1, $event)"
                >
                  {{ i + 1 }}
                </button>
                <span class="vb-line-text">{{ line || ' ' }}</span>
              </div>
            </div>
          </div>
        </div>

        <!-- Mode 3: Document Version History (Read-Only Diff Inspection) -->
        <div v-else-if="viewMode === 'history'" class="vb-history-pane">
          <div v-if="loadingHistory" class="vb-empty-hint">加载修订历史…</div>
          <div v-else-if="!revisions.length" class="vb-empty-hint">暂无修订记录</div>
          <div v-for="r in revisions" :key="`${r.path}-${r.rev}`" class="vb-rev-card">
            <div class="vb-rev-hdr">
              <div class="vb-rev-left">
                <span class="vb-rev-pill vb-mono">rev {{ r.rev }}</span>
                <span class="vb-op-pill" :class="`is-${r.op}`">{{ opLabel(r.op) }}</span>
                <span v-if="canViewAudit && r.source === 'mcp'" class="vb-src-pill is-mcp">
                  MCP<template v-if="r.credential_name"> · {{ r.credential_name }}</template>
                </span>
                <span class="vb-rev-reason">{{ r.reason || r.title }}</span>
              </div>
              <div class="vb-rev-right">
                <span v-if="r.actor_name" class="vb-rev-actor">{{ r.actor_name }}</span>
                <span class="vb-rev-time vb-mono">{{ formatTime(r.created_at) }}</span>
                <button type="button" class="vb-btn vb-btn--sm" @click="selectDocument(r.path, r.rev, true)">
                  看该版原文
                </button>
              </div>
            </div>
            <VibeDiffViewer :diff-text="r.diff_unified" :show-header="Boolean(r.diff_unified)" />
          </div>
        </div>
      </template>
    </section>

    <!-- Health Audit Modal -->
    <HealthAuditModal
      :open="healthAuditOpen"
      :project-id="projectId"
      :can-view-audit="canViewAudit"
      @close="healthAuditOpen = false"
      @open-doc="(p) => selectDocument(p)"
    />

    <!-- Draft vs Official Document Diff Modal -->
    <VibeModal
      :open="draftDiffModalOpen"
      title="草稿建议 vs 正式文档对比"
      :subtitle="draftTargetDoc && currentDoc ? `${draftTargetDoc.path} (rev ${draftTargetDoc.rev}) → ${currentDoc.path} (rev ${currentDoc.rev})` : ''"
      width="920px"
      @close="draftDiffModalOpen = false"
    >
      <VibeDiffViewer :diff-text="draftDiffText" :show-header="true" />
      <template #footer>
        <button
          v-if="draftTargetDoc"
          type="button"
          class="vb-btn"
          @click="draftDiffModalOpen = false; selectDocument(draftTargetDoc.path)"
        >
          跳转正式文档
        </button>
        <button type="button" class="vb-btn vb-btn--primary" @click="draftDiffModalOpen = false">关闭</button>
      </template>
    </VibeModal>

    <!-- Markdown Image Lightbox Overlay -->
    <Teleport to="body">
      <div
        v-if="lightbox.open"
        class="vb-lightbox-mask"
        role="dialog"
        aria-modal="true"
        aria-label="图片放大预览"
        @click.self="closeLightbox"
      >
        <div class="vb-lightbox-bar">
          <span class="vb-lightbox-title">{{ lightbox.alt || '文档内嵌图片' }}</span>
          <div class="vb-lightbox-controls">
            <button
              type="button"
              class="vb-lb-btn"
              aria-label="缩小图片"
              @click="lightbox.scale = Math.max(0.5, +(lightbox.scale - 0.25).toFixed(2))"
            >
              <Minus :size="14" :stroke-width="2" />
            </button>
            <button
              type="button"
              class="vb-lb-btn vb-mono"
              aria-label="重置缩放比例"
              @click="lightbox.scale = 1"
            >
              {{ Math.round(lightbox.scale * 100) }}%
            </button>
            <button
              type="button"
              class="vb-lb-btn"
              aria-label="放大图片"
              @click="lightbox.scale = Math.min(3, +(lightbox.scale + 0.25).toFixed(2))"
            >
              <Plus :size="14" :stroke-width="2" />
            </button>
            <button
              type="button"
              class="vb-lb-btn"
              aria-label="关闭图片预览"
              @click="closeLightbox"
            >
              <X :size="15" :stroke-width="2" />
            </button>
          </div>
        </div>
        <div class="vb-lightbox-stage" @click.self="closeLightbox">
          <img
            :src="lightbox.src"
            :alt="lightbox.alt"
            class="vb-lightbox-img"
            :style="{ transform: `scale(${lightbox.scale})` }"
          />
        </div>
      </div>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { marked } from 'marked'
import DOMPurify from 'dompurify'
import {
  Activity,
  BookOpen,
  Braces,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  Download,
  FileText,
  FolderOpen,
  GitCompareArrows,
  History,
  Link2,
  ListTree,
  Lock,
  LockOpen,
  Minus,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Quote,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
  TriangleAlert,
  UserRound,
  X,
  Zap,
} from '@/components/icons/lucide'
import VibeInput from './VibeInput.vue'
import VibeSelect, { type VibeSelectOption } from './VibeSelect.vue'
import VibeModal from './VibeModal.vue'
import VibeDiffViewer from './VibeDiffViewer.vue'
import HealthAuditModal from './HealthAuditModal.vue'
import {
  buildKbShareLink,
  downloadKbRaw,
  encodeDocPath,
  fetchKbAssetBlob,
  fetchKbDocument,
  fetchKbHistory,
  fetchKbTree,
  searchKb,
  setKbDocumentProtection,
  syncProjectEmbeddings,
  type KbDocumentDetail,
  type KbRevisionItem,
  type KbSearchHit,
  type KbTreeDocument,
} from '../api'
import type { VibeWorkspaceTab } from './VibeWindowHeader.vue'

const props = defineProps<{
  projectId: number
  canViewAudit: boolean
}>()

const emit = defineEmits<{
  switchTab: [tab: VibeWorkspaceTab]
}>()

const route = useRoute()
const router = useRouter()

const railWidth = ref(300)
const railCollapsed = ref(false)
const wsGridStyle = computed(() =>
  railCollapsed.value
    ? { gridTemplateColumns: '1fr' }
    : { gridTemplateColumns: `${railWidth.value}px 4px 1fr` },
)

const searchInputRef = ref<InstanceType<typeof VibeInput> | null>(null)

const treeDocs = ref<KbTreeDocument[]>([])
const totalDocs = ref(0)
const hasMoreDocs = ref(false)
const loadingTree = ref(false)
const collapsedFolders = ref<Set<string>>(new Set())
const selectedTag = ref('')

const searchQuery = ref('')
const searchMode = ref<'hybrid' | 'lexical' | 'exact'>('hybrid')
const searchPrefix = ref('')
const searchActive = ref(false)
const searching = ref(false)
const searchHits = ref<KbSearchHit[]>([])
const searchLatencyMs = ref<number | null>(null)
const searchModeUsed = ref('hybrid')
const searchDegraded = ref<string | null>(null)
const searchMissingEntities = ref<string[]>([])

const searchModes = [
  { value: 'hybrid' as const, label: '混合' },
  { value: 'lexical' as const, label: '词法' },
  { value: 'exact' as const, label: '精确' },
]

const currentDoc = ref<KbDocumentDetail | null>(null)
const viewMode = ref<'preview' | 'raw' | 'history'>('preview')
const highlightRange = ref<{ start: number; end: number } | null>(null)
const errorMsg = ref('')
const copiedKey = ref('')

const revisions = ref<KbRevisionItem[]>([])
const loadingHistory = ref(false)

function notify(title: string, type: 'success' | 'error' | 'info' | 'warning' = 'success') {
  window.$toast?.({ title, type })
}

function preservedQuery(extra: Record<string, string | undefined> = {}): Record<string, string> {
  const out: Record<string, string> = {}
  const wk = typeof route.query.windowKey === 'string' ? route.query.windowKey : ''
  if (wk) out.windowKey = wk
  for (const [k, v] of Object.entries(extra)) {
    if (v) out[k] = v
  }
  return out
}

const allTags = computed(() => {
  const counts = new Map<string, number>()
  for (const d of treeDocs.value) {
    for (const t of d.tags || []) {
      counts.set(t, (counts.get(t) || 0) + 1)
    }
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([t]) => t)
})

const dirOptions = computed<VibeSelectOption<string>[]>(() => {
  const dirs = new Set<string>()
  for (const d of treeDocs.value) {
    const slash = d.path.indexOf('/')
    if (slash > 0) dirs.add(`${d.path.slice(0, slash)}/`)
  }
  return [
    { value: '', label: '全部目录' },
    ...[...dirs].sort().map((dir) => ({ value: dir, label: dir })),
  ]
})

const filteredTreeDocs = computed(() => {
  if (!selectedTag.value) return treeDocs.value
  return treeDocs.value.filter((d) => (d.tags || []).includes(selectedTag.value))
})

interface FolderTreeBucket {
  name: string
  path: string
  children: Map<string, FolderTreeBucket>
  docs: KbTreeDocument[]
}

type FlatTreeNode =
  | { type: 'folder'; key: string; name: string; folderPath: string; depth: number; count: number }
  | { type: 'doc'; key: string; doc: KbTreeDocument; depth: number }

function countBucketDocs(bucket: FolderTreeBucket): number {
  let c = bucket.docs.length
  for (const child of bucket.children.values()) c += countBucketDocs(child)
  return c
}

const flatTreeNodes = computed<FlatTreeNode[]>(() => {
  const root: FolderTreeBucket = { name: '', path: '', children: new Map(), docs: [] }
  for (const doc of filteredTreeDocs.value) {
    const segs = doc.path.split('/')
    let cur = root
    for (let i = 0; i < segs.length - 1; i++) {
      const seg = segs[i]
      const nextPath = cur.path ? `${cur.path}/${seg}` : seg
      let child = cur.children.get(seg)
      if (!child) {
        child = { name: seg, path: nextPath, children: new Map(), docs: [] }
        cur.children.set(seg, child)
      }
      cur = child
    }
    cur.docs.push(doc)
  }

  const out: FlatTreeNode[] = []
  const walk = (bucket: FolderTreeBucket, depth: number) => {
    const folders = [...bucket.children.values()].sort((a, b) => a.name.localeCompare(b.name))
    for (const f of folders) {
      out.push({
        type: 'folder',
        key: `dir:${f.path}`,
        name: f.name,
        folderPath: f.path,
        depth,
        count: countBucketDocs(f),
      })
      if (!collapsedFolders.value.has(f.path)) {
        walk(f, depth + 1)
      }
    }
    const docs = [...bucket.docs].sort((a, b) => a.path.localeCompare(b.path))
    for (const doc of docs) {
      out.push({ type: 'doc', key: `doc:${doc.path}`, doc, depth })
    }
  }
  walk(root, 0)
  return out
})

const rawLines = computed(() => {
  const text = currentDoc.value?.content ?? ''
  if (!text) return []
  return text.split('\n').map((l) => (l.endsWith('\r') ? l.slice(0, -1) : l))
})

const togglingProtection = ref(false)
const assetBlobUrls = ref<Record<string, string>>({})
const assetLoadingKeys = new Set<string>()
const KB_ASSET_REF_RE = /kb-asset:\/\/([A-Za-z0-9._-]+)/g

function revokeAllAssetBlobUrls() {
  for (const url of Object.values(assetBlobUrls.value)) {
    try {
      URL.revokeObjectURL(url)
    } catch {
      // ignore
    }
  }
  assetBlobUrls.value = {}
  assetLoadingKeys.clear()
}

async function hydrateDocAssets(doc: KbDocumentDetail | null) {
  if (!doc || !props.projectId || !doc.content || !doc.content.includes('kb-asset://')) return
  const refs = new Set<string>()
  for (const m of doc.content.matchAll(KB_ASSET_REF_RE)) {
    if (m[1]) refs.add(m[1])
  }
  for (const refName of refs) {
    const cacheKey = `${props.projectId}:${refName}`
    if (assetBlobUrls.value[cacheKey] || assetLoadingKeys.has(cacheKey)) continue
    assetLoadingKeys.add(cacheKey)
    fetchKbAssetBlob(props.projectId, refName)
      .then((blob) => {
        const objUrl = URL.createObjectURL(blob)
        assetBlobUrls.value = { ...assetBlobUrls.value, [cacheKey]: objUrl }
      })
      .catch(() => {
        // leave unresolved placeholder silently
      })
      .finally(() => {
        assetLoadingKeys.delete(cacheKey)
      })
  }
}

async function onToggleProtection() {
  if (!currentDoc.value || !props.projectId || togglingProtection.value) return
  const nextLocked = !Boolean(currentDoc.value.is_protected)
  togglingProtection.value = true
  errorMsg.value = ''
  try {
    const res = await setKbDocumentProtection(props.projectId, currentDoc.value.path, nextLocked)
    currentDoc.value = { ...currentDoc.value, is_protected: res.is_protected }
    treeDocs.value = treeDocs.value.map((d) =>
      d.path === res.path ? { ...d, is_protected: res.is_protected } : d,
    )
    notify(res.is_protected ? '已开启只读保护（AI 修改将被引导至 drafts/）' : '已解除只读保护')
  } catch (err: any) {
    errorMsg.value = err?.message || '切换文档保护状态失败'
  } finally {
    togglingProtection.value = false
  }
}

const renderedHtml = computed(() => {
  const raw = currentDoc.value?.content ?? ''
  if (!raw) return ''
  const resolved = raw.includes('kb-asset://')
    ? raw.replace(KB_ASSET_REF_RE, (full, refName: string) => {
        const key = `${props.projectId}:${refName}`
        return assetBlobUrls.value[key] || ''
      })
    : raw
  return DOMPurify.sanitize(marked.parse(resolved, { async: false }) as string, {
    ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto|tel|blob|data:image\/):|[^a-z]|[a-z+.-]+(?:[^a-z+.-:]|$))/i,
  })
})

watch(
  () => [props.projectId, currentDoc.value?.path, currentDoc.value?.rev] as const,
  ([newPid], oldVal) => {
    const oldPid = oldVal?.[0]
    if (oldPid && newPid !== oldPid) {
      revokeAllAssetBlobUrls()
    }
    void hydrateDocAssets(currentDoc.value)
  },
  { immediate: true },
)

function toggleFolder(folderPath: string) {
  const next = new Set(collapsedFolders.value)
  if (next.has(folderPath)) next.delete(folderPath)
  else next.add(folderPath)
  collapsedFolders.value = next
}

async function loadTree() {
  if (!props.projectId) {
    treeDocs.value = []
    totalDocs.value = 0
    hasMoreDocs.value = false
    return
  }
  loadingTree.value = true
  try {
    const res = await fetchKbTree(props.projectId, { limit: 300, offset: 0 })
    treeDocs.value = res.documents
    totalDocs.value = res.total_docs
    hasMoreDocs.value = res.has_more
  } catch (err: any) {
    errorMsg.value = err?.message || '加载文档树失败'
  } finally {
    loadingTree.value = false
  }
}

async function loadMoreTree() {
  if (!props.projectId || loadingTree.value) return
  loadingTree.value = true
  try {
    const res = await fetchKbTree(props.projectId, { limit: 300, offset: treeDocs.value.length })
    treeDocs.value = [...treeDocs.value, ...res.documents]
    totalDocs.value = res.total_docs
    hasMoreDocs.value = res.has_more
  } catch (err: any) {
    errorMsg.value = err?.message || '加载更多文档失败'
  } finally {
    loadingTree.value = false
  }
}

async function selectDocument(
  path: string,
  rev: number | null = null,
  forceRaw = false,
  range: { start: number; end: number } | null = null,
) {
  if (!props.projectId || !path) return
  errorMsg.value = ''
  if (range) highlightRange.value = range
  try {
    const detail = await fetchKbDocument(props.projectId, path, rev)
    currentDoc.value = detail
    if (forceRaw) {
      viewMode.value = 'raw'
    } else if (viewMode.value === 'history') {
      viewMode.value = 'preview'
    }
    const targetUrl = `/kb/${props.projectId}/doc/${encodeDocPath(path)}`
    const targetHash = highlightRange.value
      ? `#L${highlightRange.value.start}${highlightRange.value.end > highlightRange.value.start ? `-L${highlightRange.value.end}` : ''}`
      : ''
    const targetQuery = preservedQuery({ rev: rev ? String(rev) : undefined })
    if (route.path !== targetUrl || route.query.rev !== targetQuery.rev || route.hash !== targetHash) {
      void router.replace({ path: targetUrl, query: targetQuery, hash: targetHash })
    }
    if (viewMode.value === 'raw' && highlightRange.value) {
      await scrollToHighlightedLine()
    }
  } catch (err: any) {
    errorMsg.value = err?.message || '读取文档失败'
  }
}

function isLineHighlighted(lineNo: number): boolean {
  if (!highlightRange.value) return false
  return lineNo >= highlightRange.value.start && lineNo <= highlightRange.value.end
}

async function scrollToHighlightedLine() {
  if (!highlightRange.value) return
  await nextTick()
  const el = document.getElementById(`kb-L${highlightRange.value.start}`)
  el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
}

let searchTimer: number | null = null
function onSearchInput() {
  if (!searchQuery.value.trim()) {
    clearSearch()
    return
  }
  if (searchTimer) window.clearTimeout(searchTimer)
  searchTimer = window.setTimeout(() => void runSearch(), 220)
}

function switchSearchMode(m: 'hybrid' | 'lexical' | 'exact') {
  searchMode.value = m
  if (searchQuery.value.trim()) void runSearch()
}

async function runSearch() {
  const q = searchQuery.value.trim()
  if (!q || !props.projectId) {
    clearSearch()
    return
  }
  searchActive.value = true
  searching.value = true
  const t0 = performance.now()
  try {
    const out = await searchKb(props.projectId, q, searchMode.value, 18, searchPrefix.value)
    searchHits.value = out.results
    searchModeUsed.value = out.mode_used
    searchDegraded.value = out.degraded
    searchMissingEntities.value = out.missing_entities
    searchLatencyMs.value = Math.round((performance.now() - t0) * 10) / 10
  } catch (err: any) {
    errorMsg.value = err?.message || '检索失败'
  } finally {
    searching.value = false
  }
}

function clearSearch() {
  searchQuery.value = ''
  searchActive.value = false
  searchHits.value = []
  searchLatencyMs.value = null
  searchDegraded.value = null
  searchMissingEntities.value = []
}

async function openSearchHit(hit: KbSearchHit) {
  await selectDocument(hit.path, hit.rev, true, { start: hit.start_line, end: hit.end_line })
}

async function jumpToRawLines(start: number, end: number) {
  highlightRange.value = { start, end }
  viewMode.value = 'raw'
  await scrollToHighlightedLine()
}

function onLineNumberClick(lineNo: number, ev: MouseEvent) {
  if (ev.shiftKey && highlightRange.value) {
    const a = Math.min(highlightRange.value.start, lineNo)
    const b = Math.max(highlightRange.value.start, lineNo)
    highlightRange.value = { start: a, end: b }
  } else {
    highlightRange.value = { start: lineNo, end: lineNo }
  }
  if (currentDoc.value) {
    const hash = highlightRange.value.end > highlightRange.value.start
      ? `#L${highlightRange.value.start}-L${highlightRange.value.end}`
      : `#L${highlightRange.value.start}`
    void router.replace({
      path: `/kb/${props.projectId}/doc/${encodeDocPath(currentDoc.value.path)}`,
      query: preservedQuery({ rev: String(currentDoc.value.rev) }),
      hash,
    })
  }
}

async function loadDocumentHistory() {
  if (!currentDoc.value || !props.projectId) return
  viewMode.value = 'history'
  loadingHistory.value = true
  try {
    revisions.value = await fetchKbHistory(props.projectId, currentDoc.value.path, 50)
  } catch (err: any) {
    errorMsg.value = err?.message || '加载修订历史失败'
  } finally {
    loadingHistory.value = false
  }
}

async function copyText(text: string, key: string, toastText: string) {
  try {
    await navigator.clipboard.writeText(text)
    copiedKey.value = key
    notify(toastText)
    window.setTimeout(() => {
      if (copiedKey.value === key) copiedKey.value = ''
    }, 1600)
  } catch {
    notify('复制失败，请手动复制', 'error')
  }
}

function copyRawContent() {
  if (!currentDoc.value) return
  void copyText(currentDoc.value.content, 'raw', '原文已复制')
}

function copyDeepLink() {
  if (!currentDoc.value) return
  const link = buildKbShareLink(currentDoc.value, props.projectId, highlightRange.value)
  void copyText(link, 'link', '深链已复制')
}

function copyCitation() {
  if (!currentDoc.value) return
  const link = buildKbShareLink(currentDoc.value, props.projectId, highlightRange.value)
  const loc = highlightRange.value
    ? (highlightRange.value.end > highlightRange.value.start
      ? `L${highlightRange.value.start}-L${highlightRange.value.end}`
      : `L${highlightRange.value.start}`)
    : `L1-L${currentDoc.value.total_lines}`
  const cite = `[${currentDoc.value.title || currentDoc.value.path} (${loc})](${link})`
  void copyText(cite, 'cite', 'Markdown 引用已复制')
}

async function onDownloadRaw() {
  if (!currentDoc.value || !props.projectId) return
  try {
    const blob = await downloadKbRaw(props.projectId, currentDoc.value.path, currentDoc.value.rev)
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = currentDoc.value.path.split('/').pop() || 'document.md'
    a.click()
    URL.revokeObjectURL(url)
  } catch (err: any) {
    errorMsg.value = err?.message || '下载原文失败'
  }
}

async function openDocContextMenu(ev: MouseEvent, doc: KbTreeDocument) {
  if (!window.electronAPI?.wm?.popupMenu) return
  ev.preventDefault()
  ev.stopPropagation()
  const action = await window.electronAPI.wm.popupMenu({
    x: ev.clientX,
    y: ev.clientY,
    items: [
      { id: 'copy-path', label: '复制文档相对路径' },
      { id: 'copy-link', label: '复制深链 URL' },
      { id: 'copy-uri', label: '复制 MCP 资源 URI (kb://)' },
      { type: 'separator' },
      { id: 'history', label: '查看版本历史' },
    ],
  })
  if (!action) return
  if (action === 'copy-path') {
    void copyText(doc.path, '', '文档路径已复制')
  } else if (action === 'copy-link') {
    void copyText(buildKbShareLink(doc, props.projectId), '', '深链 URL 已复制')
  } else if (action === 'copy-uri') {
    void copyText(`kb://${props.projectId}/${doc.path}`, '', 'MCP URI 已复制')
  } else if (action === 'history') {
    await selectDocument(doc.path, null)
    await loadDocumentHistory()
  }
}

function startResize(ev: MouseEvent) {
  const startX = ev.clientX
  const startWidth = railWidth.value
  const onMove = (e: MouseEvent) => {
    railWidth.value = Math.max(248, Math.min(440, startWidth + (e.clientX - startX)))
  }
  const onUp = () => {
    window.removeEventListener('mousemove', onMove)
    window.removeEventListener('mouseup', onUp)
  }
  window.addEventListener('mousemove', onMove)
  window.addEventListener('mouseup', onUp)
}

function opLabel(op: string): string {
  const map: Record<string, string> = {
    create: '新建',
    upsert: '更新',
    patch: '局部改',
    delete: '删除',
    revert: '回滚',
  }
  return map[op] || op
}

function formatTime(iso: string): string {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString('zh-CN', { hour12: false })
}

function onGlobalKeydown(ev: KeyboardEvent) {
  if (ev.key === 'Escape' && lightbox.value.open) {
    closeLightbox()
    return
  }
  if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === 'k') {
    ev.preventDefault()
    railCollapsed.value = false
    void nextTick(() => searchInputRef.value?.focus())
  }
}

const healthAuditOpen = ref(false)
const syncingProjectEmb = ref(false)
const draftTargetDoc = ref<KbDocumentDetail | null>(null)
const draftDiffModalOpen = ref(false)
const draftDiffText = ref('')
const lightbox = ref<{ open: boolean; src: string; alt: string; scale: number }>({
  open: false,
  src: '',
  alt: '',
  scale: 1,
})

async function onQuickSyncEmbeddings() {
  if (!props.projectId || syncingProjectEmb.value) return
  syncingProjectEmb.value = true
  try {
    const res = await syncProjectEmbeddings(props.projectId)
    notify(
      res.encoded > 0
        ? `向量补齐完成：新编码 ${res.encoded} 块，复用 ${res.reused} 块`
        : '当前项目向量已齐备（或已有后台任务正在同步）',
    )
  } catch (err: any) {
    notify(err?.message || '触发向量补齐失败', 'error')
  } finally {
    syncingProjectEmb.value = false
  }
}

function onMarkdownClick(ev: MouseEvent) {
  const target = ev.target as HTMLElement | null
  if (!target || target.tagName !== 'IMG') return
  const img = target as HTMLImageElement
  if (!img.src) return
  lightbox.value = {
    open: true,
    src: img.src,
    alt: img.alt || '',
    scale: 1,
  }
}

function closeLightbox() {
  lightbox.value.open = false
}

function buildUnifiedDiff(oldText: string, newText: string, oldLabel: string, newLabel: string): string {
  const a = (oldText || '').split('\n')
  const b = (newText || '').split('\n')
  const n = a.length
  const m = b.length
  // Lightweight line diff (exact LCS for moderate docs, prefix/suffix fallback for huge docs)
  type Op = { type: ' ' | '-' | '+'; line: string }
  const ops: Op[] = []
  let start = 0
  while (start < n && start < m && a[start] === b[start]) start++
  let endA = n - 1
  let endB = m - 1
  while (endA >= start && endB >= start && a[endA] === b[endB]) {
    endA--
    endB--
  }
  for (let i = 0; i < start; i++) ops.push({ type: ' ', line: a[i] })
  const midA = a.slice(start, endA + 1)
  const midB = b.slice(start, endB + 1)
  if (midA.length * midB.length <= 200_000) {
    const dp: Int32Array[] = Array.from({ length: midA.length + 1 }, () => new Int32Array(midB.length + 1))
    for (let i = midA.length - 1; i >= 0; i--) {
      for (let j = midB.length - 1; j >= 0; j--) {
        dp[i][j] = midA[i] === midB[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1])
      }
    }
    let i = 0
    let j = 0
    while (i < midA.length && j < midB.length) {
      if (midA[i] === midB[j]) {
        ops.push({ type: ' ', line: midA[i] })
        i++
        j++
      } else if (dp[i + 1][j] >= dp[i][j + 1]) {
        ops.push({ type: '-', line: midA[i++] })
      } else {
        ops.push({ type: '+', line: midB[j++] })
      }
    }
    while (i < midA.length) ops.push({ type: '-', line: midA[i++] })
    while (j < midB.length) ops.push({ type: '+', line: midB[j++] })
  } else {
    for (const line of midA) ops.push({ type: '-', line })
    for (const line of midB) ops.push({ type: '+', line })
  }
  for (let i = endA + 1; i < n; i++) ops.push({ type: ' ', line: a[i] })
  if (!ops.some((o) => o.type !== ' ')) return ''

  const out: string[] = [`--- a/${oldLabel}`, `+++ b/${newLabel}`]
  const ctx = 3
  let idx = 0
  let oldLn = 1
  let newLn = 1
  while (idx < ops.length) {
    if (ops[idx].type === ' ') {
      oldLn++
      newLn++
      idx++
      continue
    }
    const hStart = Math.max(0, idx - ctx)
    let hEnd = idx
    let lastDiff = idx
    while (hEnd < ops.length) {
      if (ops[hEnd].type !== ' ') lastDiff = hEnd
      if (hEnd - lastDiff > ctx * 2) break
      hEnd++
    }
    hEnd = Math.min(ops.length, lastDiff + ctx + 1)
    let sOld = 1
    let sNew = 1
    for (let k = 0; k < hStart; k++) {
      if (ops[k].type !== '+') sOld++
      if (ops[k].type !== '-') sNew++
    }
    let cOld = 0
    let cNew = 0
    const body: string[] = []
    for (let k = hStart; k < hEnd; k++) {
      const op = ops[k]
      if (op.type !== '+') cOld++
      if (op.type !== '-') cNew++
      body.push(`${op.type}${op.line}`)
    }
    out.push(`@@ -${sOld},${cOld} +${sNew},${cNew} @@`)
    out.push(...body)
    for (let k = idx; k < hEnd; k++) {
      if (ops[k].type !== '+') oldLn++
      if (ops[k].type !== '-') newLn++
    }
    idx = hEnd
  }
  return out.join('\n')
}

function openDraftDiffModal() {
  if (!draftTargetDoc.value || !currentDoc.value) return
  draftDiffText.value = buildUnifiedDiff(
    draftTargetDoc.value.content || '',
    currentDoc.value.content || '',
    draftTargetDoc.value.path,
    currentDoc.value.path,
  )
  draftDiffModalOpen.value = true
}

watch(
  () => [props.projectId, currentDoc.value?.path, currentDoc.value?.rev] as const,
  async ([pid, docPath]) => {
    draftTargetDoc.value = null
    if (!pid || !docPath || !docPath.startsWith('drafts/')) return
    const targetPath = docPath.slice('drafts/'.length)
    if (!targetPath) return
    try {
      const target = await fetchKbDocument(pid, targetPath)
      if (currentDoc.value?.path === docPath && !target.is_deleted) {
        draftTargetDoc.value = target
      }
    } catch {
      draftTargetDoc.value = null
    }
  },
)

watch(
  () => props.projectId,
  async () => {
    currentDoc.value = null
    highlightRange.value = null
    selectedTag.value = ''
    searchPrefix.value = ''
    clearSearch()
    await loadTree()
  },
  { immediate: true },
)

onMounted(() => {
  window.addEventListener('keydown', onGlobalKeydown)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onGlobalKeydown)
  revokeAllAssetBlobUrls()
})

defineExpose({
  openDocument: (path: string, rev: number | null = null, forceRaw = false, range: { start: number; end: number } | null = null) =>
    selectDocument(path, rev, forceRaw, range),
  refreshTree: loadTree,
})
</script>

<style scoped lang="scss">
.vb-ws {
  flex: 1;
  min-height: 0;
  display: grid;
  overflow: hidden;
  background: #f5f5f7;
}

.vb-rail {
  position: relative;
  background: #ffffff;
  border-right: 1px solid rgba(0, 0, 0, 0.06);
  display: flex;
  flex-direction: column;
  min-height: 0;
  min-width: 0;
}

.vb-rail-head {
  padding: 12px 12px 10px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  border-bottom: 1px solid rgba(0, 0, 0, 0.06);
}

.vb-search-controls {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.vb-mode-chips {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 3px;
  padding: 2px;
  border-radius: 8px;
  background: #f5f5f7;
}

.vb-chip-btn {
  border: 0;
  height: 24px;
  border-radius: 6px;
  background: transparent;
  color: rgba(0, 0, 0, 0.56);
  font-size: 11.5px;
  font-weight: 500;
  cursor: pointer;

  &.active {
    background: #ffffff;
    color: #0071e3;
    font-weight: 600;
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.08);
  }
}

.vb-rail-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 6px 8px 18px;
}

.vb-meta-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 4px 6px 6px;
  font-size: 11.5px;
  font-weight: 600;
  color: rgba(0, 0, 0, 0.48);
}

.vb-meta-actions {
  display: flex;
  align-items: center;
  gap: 4px;
}

.vb-rail-pill-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 24px;
  padding: 0 8px;
  border: 1px solid rgba(0, 113, 227, 0.22);
  border-radius: 980px;
  background: rgba(0, 113, 227, 0.08);
  color: #0066cc;
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
  transition: background-color 0.15s ease, border-color 0.15s ease;

  &:hover:not(:disabled) {
    background: rgba(0, 113, 227, 0.15);
    border-color: rgba(0, 113, 227, 0.38);
  }

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
}

.vb-ghost-ico {
  width: 24px;
  height: 24px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: rgba(0, 0, 0, 0.5);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;

  &:hover:not(:disabled) {
    background: #f5f5f7;
    color: #0071e3;
  }
}

.vb-tag-filter-row {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  padding: 2px 4px 8px;
}

.vb-tag-filter {
  border: 0;
  padding: 2px 8px;
  border-radius: 980px;
  background: #f5f5f7;
  color: rgba(0, 0, 0, 0.6);
  font-size: 11px;
  cursor: pointer;

  &.active {
    background: #0071e3;
    color: #ffffff;
    font-weight: 600;
  }
}

.vb-folder-row {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 6px 8px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: rgba(0, 0, 0, 0.68);
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  text-align: left;

  &:hover {
    background: #f5f5f7;
  }
}

.vb-folder-ico {
  color: #0071e3;
  flex-shrink: 0;
}

.vb-folder-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.vb-folder-cnt {
  font-size: 10.5px;
  color: rgba(0, 0, 0, 0.38);
}

.vb-doc-row {
  width: 100%;
  display: flex;
  align-items: flex-start;
  gap: 7px;
  padding: 7px 8px;
  border: 0;
  border-radius: 9px;
  background: transparent;
  color: #1d1d1f;
  text-align: left;
  cursor: pointer;
  margin-bottom: 2px;
  transition: background-color 0.12s ease;

  &:hover {
    background: #f5f5f7;
  }

  &.active {
    background: rgba(0, 113, 227, 0.1);
    color: #0066cc;

    .vb-doc-ico {
      color: #0071e3;
    }

    .vb-rev-chip {
      background: rgba(0, 113, 227, 0.14);
      color: #0066cc;
    }
  }
}

.vb-doc-ico {
  margin-top: 2px;
  color: rgba(0, 0, 0, 0.42);
  flex-shrink: 0;
}

.vb-doc-info {
  flex: 1;
  min-width: 0;
}

.vb-doc-name {
  font-size: 12.8px;
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.vb-doc-sum {
  font-size: 11.2px;
  color: rgba(0, 0, 0, 0.48);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  margin-top: 1px;
}

.vb-rev-chip {
  font-size: 10.5px;
  padding: 1px 6px;
  border-radius: 980px;
  background: #f5f5f7;
  color: rgba(0, 0, 0, 0.48);
  flex-shrink: 0;
}

.vb-hit-card {
  width: 100%;
  text-align: left;
  border: 1px solid rgba(0, 0, 0, 0.07);
  border-radius: 10px;
  background: #fafafc;
  padding: 9px 10px;
  margin-bottom: 8px;
  cursor: pointer;
  transition: border-color 0.15s ease, background-color 0.15s ease;

  &:hover {
    border-color: #0071e3;
    background: #ffffff;
  }
}

.vb-hit-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}

.vb-hit-title {
  font-size: 12.5px;
  font-weight: 600;
  color: #1d1d1f;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.vb-hit-ln {
  font-size: 10.5px;
  padding: 1px 6px;
  border-radius: 980px;
  background: rgba(16, 185, 129, 0.12);
  color: #059669;
  flex-shrink: 0;
}

.vb-hit-path {
  font-size: 11px;
  color: rgba(0, 0, 0, 0.48);
  margin: 2px 0 4px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.vb-hit-meta {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-bottom: 4px;
}

.vb-ch-pill {
  font-size: 10px;
  font-weight: 600;
  padding: 1px 6px;
  border-radius: 980px;
  background: rgba(0, 0, 0, 0.06);
  color: rgba(0, 0, 0, 0.65);

  &.is-vector {
    background: rgba(0, 113, 227, 0.1);
    color: #0066cc;
  }

  &.is-exact {
    background: rgba(16, 185, 129, 0.14);
    color: #059669;
  }
}

.vb-score {
  margin-left: auto;
  font-size: 10.5px;
  color: rgba(0, 0, 0, 0.42);
}

.vb-hit-snippet {
  font-size: 11.5px;
  color: rgba(0, 0, 0, 0.72);
  line-height: 1.45;
}

.vb-inline-alert {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  padding: 7px 9px;
  border-radius: 8px;
  font-size: 11.5px;
  line-height: 1.45;
  margin-bottom: 8px;

  &.is-warn {
    background: rgba(245, 158, 11, 0.13);
    color: #92400e;
  }

  &.is-info {
    background: rgba(0, 113, 227, 0.09);
    color: #0066cc;
  }
}

.vb-load-more {
  width: 100%;
  margin-top: 8px;
  height: 30px;
  border: 1px dashed rgba(0, 0, 0, 0.14);
  border-radius: 8px;
  background: transparent;
  color: #0066cc;
  font-size: 12px;
  cursor: pointer;

  &:hover {
    background: rgba(0, 113, 227, 0.05);
  }
}

.vb-resize-handle {
  width: 4px;
  cursor: col-resize;
  background: transparent;
  transition: background-color 0.15s ease;

  &:hover {
    background: rgba(0, 113, 227, 0.35);
  }
}

.vb-main {
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  background: #f5f5f7;
  container-type: inline-size;
  container-name: vb-doc-main;
}

.vb-welcome {
  margin: auto;
  text-align: center;
  max-width: 520px;
  padding: 36px 28px;
}

.vb-welcome-badge {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 5px 12px;
  border-radius: 980px;
  background: #ffffff;
  color: rgba(0, 0, 0, 0.68);
  font-size: 12px;
  font-weight: 500;
  margin-bottom: 16px;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.05);
}

.vb-emerald-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #10b981;
}

.vb-welcome-h2 {
  margin: 0 0 10px;
  font-family: "SF Pro Display", -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif;
  font-size: 28px;
  font-weight: 600;
  letter-spacing: -0.3px;
  line-height: 1.16;
  color: #1d1d1f;
}

.vb-welcome-desc {
  margin: 0 0 22px;
  font-size: 14px;
  line-height: 1.6;
  color: rgba(0, 0, 0, 0.62);
}

.vb-welcome-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 10px;
}

.vb-doc-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 8px 16px;
  background: #ffffff;
  border-bottom: 1px solid rgba(0, 0, 0, 0.06);
}

.vb-crumb-group {
  flex: 1 1 140px;
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;

  .vb-icon-btn {
    flex-shrink: 0;
  }
}

.vb-crumb {
  min-width: 0;
  font-size: 13px;
  font-weight: 600;
  color: #1d1d1f;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.vb-rev-pill {
  font-size: 11px;
  font-weight: 600;
  padding: 2px 8px;
  border-radius: 980px;
  background: #f5f5f7;
  color: rgba(0, 0, 0, 0.65);
  flex-shrink: 0;
  white-space: nowrap;
}

.vb-hl-pill {
  font-size: 11px;
  font-weight: 600;
  padding: 2px 8px;
  border-radius: 980px;
  background: rgba(16, 185, 129, 0.14);
  color: #059669;
  flex-shrink: 0;
  white-space: nowrap;
}

.vb-mode-tabs {
  flex-shrink: 0;
  display: inline-flex;
  padding: 3px;
  border-radius: 980px;
  background: #f5f5f7;
  gap: 2px;

  button {
    flex-shrink: 0;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    height: 27px;
    padding: 0 11px;
    border: 0;
    border-radius: 980px;
    background: transparent;
    color: rgba(0, 0, 0, 0.58);
    font-size: 12px;
    font-weight: 500;
    white-space: nowrap;
    cursor: pointer;

    &.active {
      background: #ffffff;
      color: #0071e3;
      font-weight: 600;
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.08);
    }
  }
}

.vb-doc-actions {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  gap: 2px;

  .vb-icon-btn {
    flex-shrink: 0;
  }
}

.vb-snap-banner {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 9px 18px;
  background: rgba(245, 158, 11, 0.14);
  color: #92400e;
  font-size: 12.5px;
}

.vb-snap-actions {
  margin-left: auto;
  display: flex;
  gap: 8px;
}

.vb-error-banner {
  margin: 10px 18px 0;
  padding: 9px 13px;
  border-radius: 10px;
  background: rgba(217, 45, 32, 0.09);
  color: #b42318;
  font-size: 12.5px;
}

.vb-preview-grid {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: 1fr 224px;
  overflow: hidden;
}

.vb-article-scroll {
  overflow-y: auto;
  padding: 24px 28px 60px;
}

.vb-article-card {
  max-width: 840px;
  margin: 0 auto;
  padding: 30px 38px 44px;
  border-radius: 14px;
  background: #ffffff;
  box-shadow: 0 2px 14px rgba(0, 0, 0, 0.04);
}

.vb-doc-meta-strip {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 14px;
  font-size: 11.5px;
  color: rgba(0, 0, 0, 0.46);
  margin-bottom: 12px;

  span {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }
}

.vb-doc-h1 {
  margin: 0 0 12px;
  font-family: "SF Pro Display", -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif;
  font-size: 28px;
  font-weight: 600;
  letter-spacing: -0.28px;
  line-height: 1.15;
  color: #1d1d1f;
}

.vb-doc-summary {
  margin: 0 0 16px;
  padding: 11px 15px;
  border-left: 3px solid #10b981;
  border-radius: 0 8px 8px 0;
  background: rgba(16, 185, 129, 0.08);
  color: #065f46;
  font-size: 13.5px;
  line-height: 1.55;
}

.vb-doc-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 18px;
}

.vb-doc-tag {
  font-size: 11.5px;
  padding: 2px 9px;
  border-radius: 980px;
  background: rgba(0, 113, 227, 0.08);
  color: #0066cc;
}

.vb-markdown {
  font-size: 15px;
  line-height: 1.78;
  color: rgba(0, 0, 0, 0.84);

  :deep(h1),
  :deep(h2),
  :deep(h3) {
    font-family: "SF Pro Display", -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif;
    color: #1d1d1f;
    font-weight: 600;
    margin: 22px 0 9px;
    line-height: 1.24;
  }

  :deep(pre) {
    background: #1d1d1f;
    color: #f5f5f7;
    padding: 14px 16px;
    border-radius: 10px;
    overflow-x: auto;
    font-size: 12.8px;
  }

  :deep(code) {
    font-family: "SF Mono", ui-monospace, Menlo, monospace;
    background: #f5f5f7;
    padding: 2px 5px;
    border-radius: 5px;
    font-size: 13px;
  }

  :deep(pre code) {
    background: transparent;
    padding: 0;
  }

  :deep(table) {
    width: 100%;
    border-collapse: collapse;
    margin: 14px 0;
    font-size: 13px;
  }

  :deep(th),
  :deep(td) {
    border: 1px solid rgba(0, 0, 0, 0.09);
    padding: 8px 11px;
    text-align: left;
  }

  :deep(th) {
    background: #f5f5f7;
    font-weight: 600;
  }

  :deep(blockquote) {
    margin: 14px 0;
    padding: 9px 15px;
    border-left: 3px solid #0071e3;
    background: rgba(0, 113, 227, 0.05);
    border-radius: 0 8px 8px 0;
  }

  :deep(a) {
    color: #0066cc;
    text-decoration: none;

    &:hover {
      text-decoration: underline;
    }
  }

  :deep(img) {
    max-width: 100%;
    height: auto;
    border-radius: 10px;
    border: 1px solid rgba(0, 0, 0, 0.08);
    background: #f5f5f7;
    margin: 12px 0;
    display: block;
    box-shadow: 0 2px 10px rgba(0, 0, 0, 0.04);
  }
}

.vb-doc-lock-ico {
  flex-shrink: 0;
  color: #b45309;
  margin-right: 4px;
}

.vb-lock-pill {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 28px;
  padding: 0 10px;
  border-radius: 980px;
  border: 1px solid rgba(0, 0, 0, 0.12);
  background: #ffffff;
  color: rgba(0, 0, 0, 0.72);
  font-size: 12px;
  font-weight: 500;
  white-space: nowrap;
  cursor: pointer;
  transition: all 0.15s ease;

  &:hover:not(:disabled) {
    border-color: rgba(0, 0, 0, 0.24);
    background: #f5f5f7;
  }

  &.locked {
    border-color: rgba(180, 83, 9, 0.35);
    background: rgba(245, 158, 11, 0.12);
    color: #b45309;

    &:hover:not(:disabled) {
      background: rgba(245, 158, 11, 0.2);
    }
  }

  &:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }
}

.vb-outline {
  border-left: 1px solid rgba(0, 0, 0, 0.06);
  background: #ffffff;
  padding: 16px 10px;
  overflow-y: auto;
}

.vb-outline-hdr {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 11.5px;
  font-weight: 600;
  color: rgba(0, 0, 0, 0.48);
  padding: 0 8px 10px;
}

.vb-outline-item {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  padding: 5px 8px;
  font-size: 12px;
  color: rgba(0, 0, 0, 0.72);
  cursor: pointer;
  text-align: left;

  &:hover {
    background: #f5f5f7;
    color: #0071e3;
  }
}

.vb-outline-text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.vb-outline-ln {
  font-size: 10.5px;
  color: rgba(0, 0, 0, 0.36);
  flex-shrink: 0;
}

.vb-raw-pane {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  background: #ffffff;
}

.vb-raw-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 8px 18px;
  background: #fafafc;
  border-bottom: 1px solid rgba(0, 0, 0, 0.06);
  font-size: 12px;
  color: rgba(0, 0, 0, 0.56);
}

.vb-raw-scroll {
  flex: 1;
  min-height: 0;
  overflow: auto;
}

.vb-code-table {
  padding: 10px 0 48px;
  font-size: 13px;
  line-height: 1.7;
}

.vb-code-row {
  display: flex;
  padding-right: 20px;

  &.highlighted {
    background: rgba(16, 185, 129, 0.14);
    box-shadow: inset 3px 0 0 #10b981;
  }
}

.vb-ln-btn {
  width: 58px;
  flex-shrink: 0;
  border: 0;
  background: transparent;
  text-align: right;
  padding-right: 14px;
  color: rgba(0, 0, 0, 0.34);
  cursor: pointer;
  font: inherit;
  user-select: none;

  &:hover {
    color: #0071e3;
    font-weight: 600;
  }
}

.vb-line-text {
  flex: 1;
  white-space: pre-wrap;
  word-break: break-word;
  color: #1d1d1f;
}

.vb-history-pane {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 18px 24px 48px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.vb-rev-card {
  background: #ffffff;
  border-radius: 12px;
  box-shadow: 0 1px 6px rgba(0, 0, 0, 0.05);
  overflow: hidden;
}

.vb-rev-hdr {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 12px 16px;
  background: #fafafc;
  border-bottom: 1px solid rgba(0, 0, 0, 0.06);
}

.vb-rev-left,
.vb-rev-right {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.vb-op-pill {
  font-size: 11px;
  font-weight: 600;
  padding: 2px 8px;
  border-radius: 980px;
  background: rgba(0, 0, 0, 0.06);
  color: #1d1d1f;

  &.is-create {
    background: rgba(16, 185, 129, 0.14);
    color: #065f46;
  }

  &.is-delete {
    background: rgba(217, 45, 32, 0.1);
    color: #b42318;
  }

  &.is-revert {
    background: rgba(0, 113, 227, 0.12);
    color: #0066cc;
  }
}

.vb-src-pill {
  font-size: 11px;
  font-weight: 600;
  padding: 2px 8px;
  border-radius: 980px;
  background: rgba(0, 113, 227, 0.1);
  color: #0066cc;
}

.vb-rev-reason {
  font-size: 13px;
  font-weight: 600;
  color: #1d1d1f;
}

.vb-rev-actor {
  font-size: 12px;
  color: rgba(0, 0, 0, 0.62);
}

.vb-rev-time {
  font-size: 11.5px;
  color: rgba(0, 0, 0, 0.44);
}

.vb-empty-hint {
  padding: 24px 12px;
  text-align: center;
  font-size: 12.5px;
  color: rgba(0, 0, 0, 0.46);
  line-height: 1.55;
}

.vb-draft-banner {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 16px;
  background: rgba(59, 130, 246, 0.08);
  border-bottom: 1px solid rgba(59, 130, 246, 0.22);
  color: #1d4ed8;
  font-size: 12.5px;
  flex-wrap: wrap;
}

.vb-markdown :deep(img) {
  cursor: zoom-in;
  transition: opacity 0.14s ease;
  &:hover {
    opacity: 0.92;
  }
}

.vb-lightbox-mask {
  position: fixed;
  inset: 0;
  z-index: 4200;
  background: rgba(10, 15, 28, 0.88);
  backdrop-filter: blur(6px);
  display: flex;
  flex-direction: column;
}

.vb-lightbox-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 18px;
  color: #f8fafc;
  background: rgba(15, 23, 42, 0.72);
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
}

.vb-lightbox-title {
  font-size: 13px;
  color: rgba(248, 250, 252, 0.9);
}

.vb-lightbox-controls {
  display: flex;
  align-items: center;
  gap: 6px;
}

.vb-lb-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 30px;
  height: 30px;
  padding: 0 8px;
  border-radius: 7px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: rgba(255, 255, 255, 0.08);
  color: #f8fafc;
  font-size: 12px;
  cursor: pointer;
  &:hover {
    background: rgba(255, 255, 255, 0.18);
  }
}

.vb-lightbox-stage {
  flex: 1;
  min-height: 0;
  overflow: auto;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
}

.vb-lightbox-img {
  max-width: 90vw;
  max-height: 82vh;
  border-radius: 8px;
  box-shadow: 0 20px 60px rgba(0, 0, 0, 0.55);
  transition: transform 0.16s ease;
  transform-origin: center center;
}

@container vb-doc-main (max-width: 880px) {
  .vb-doc-toolbar {
    gap: 8px;
    padding: 7px 12px;
  }

  .vb-mode-tabs button {
    padding: 0 9px;
  }

  .vb-lock-pill {
    padding: 0 8px;

    span {
      display: none;
    }
  }
}

@container vb-doc-main (max-width: 820px) {
  .vb-preview-grid {
    grid-template-columns: 1fr;
  }

  .vb-outline {
    display: none;
  }

  .vb-article-scroll {
    padding: 18px 16px 48px;
  }

  .vb-article-card {
    padding: 22px 24px 36px;
  }
}

@container vb-doc-main (max-width: 720px) {
  .vb-doc-toolbar {
    flex-wrap: wrap;
    row-gap: 6px;
  }

  .vb-crumb-group {
    flex: 1 1 100%;
  }

  .vb-doc-actions {
    margin-left: auto;
  }

  .vb-lock-pill {
    padding: 0 9px;

    span {
      display: inline;
    }
  }
}

.vb-spin {
  animation: vb-spin-kf 0.9s linear infinite;
}

@keyframes vb-spin-kf {
  to {
    transform: rotate(360deg);
  }
}
</style>
