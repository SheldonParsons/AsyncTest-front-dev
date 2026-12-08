<template>
  <div class="kb-shell">
    <!-- Left Navigation Rail -->
    <aside class="kb-rail">
      <div class="kb-rail-top">
        <div class="kb-brand">
          <BookOpen class="kb-icon" :size="17" :stroke-width="2" />
          <span class="kb-brand-text">Vibe 知识库</span>
          <span class="kb-pill">v2</span>
        </div>
        <button
          class="kb-icon-btn"
          type="button"
          aria-label="打开 MCP 接入设置"
          title="MCP 接入设置"
          @click="router.push('/kb/mcp')"
        >
          <Link2 :size="16" :stroke-width="1.9" />
        </button>
      </div>

      <!-- Project Selector -->
      <div class="kb-proj-row">
        <select
          v-model.number="selectedProjectId"
          class="kb-select"
          aria-label="选择知识库项目"
          @change="onProjectChange"
        >
          <option v-if="!projects.length" :value="0">暂无已授权项目</option>
          <option v-for="p in projects" :key="p.project_id" :value="p.project_id">
            {{ formatProjectOption(p) }}
          </option>
        </select>
        <button
          class="kb-primary-sm"
          type="button"
          aria-label="新建知识文档"
          title="新建文档"
          :disabled="!selectedProjectId"
          @click="openCreateDialog"
        >
          <Plus :size="15" :stroke-width="2.2" />
        </button>
      </div>

      <!-- Instant Search -->
      <div class="kb-search-wrap">
        <Search class="kb-search-ico" :size="15" :stroke-width="1.9" />
        <input
          v-model="searchQuery"
          class="kb-search-input"
          type="search"
          placeholder="搜索原文、接口、规则… (回车)"
          aria-label="搜索项目知识"
          @keydown.enter="runSearch"
          @input="onSearchInput"
        />
        <button
          v-if="searchQuery"
          class="kb-clear-btn"
          type="button"
          aria-label="清空搜索"
          @click="clearSearch"
        >
          <X :size="13" :stroke-width="2" />
        </button>
      </div>

      <!-- Search Results Mode -->
      <div v-if="searchActive" class="kb-list-scroll">
        <div class="kb-section-meta">
          <span>命中 {{ searchHits.length }} 条</span>
          <span v-if="searchLatencyMs !== null" class="kb-mono">{{ searchLatencyMs }} ms</span>
        </div>
        <div v-if="searching" class="kb-empty-small">检索中…</div>
        <div v-else-if="!searchHits.length" class="kb-empty-small">未命中相关内容</div>
        <button
          v-for="(hit, idx) in searchHits"
          :key="`${hit.path}-${hit.start_line}-${idx}`"
          type="button"
          class="kb-hit-card"
          @click="openSearchHit(hit)"
        >
          <div class="kb-hit-title">
            <span>{{ hit.title }}</span>
            <span class="kb-line-tag kb-mono">L{{ hit.start_line }}-{{ hit.end_line }}</span>
          </div>
          <div class="kb-hit-path kb-mono">{{ hit.path }}</div>
          <div class="kb-hit-snippet">{{ hit.content.slice(0, 120) }}</div>
        </button>
      </div>

      <!-- Document Tree Mode -->
      <div v-else class="kb-list-scroll">
        <div class="kb-section-meta">
          <span>文档树（{{ treeDocs.length }}）</span>
          <button
            class="kb-ghost-xs"
            type="button"
            aria-label="刷新文档列表"
            @click="loadTree"
          >
            <RefreshCw :size="13" :stroke-width="1.9" />
          </button>
        </div>
        <div v-if="loadingTree" class="kb-empty-small">加载文档树…</div>
        <div v-else-if="!treeDocs.length" class="kb-empty-small">
          该项目暂无知识文档，点右上角 <b>+</b> 立即创建。
        </div>
        <template v-else>
          <div v-for="group in groupedTree" :key="group.folder" class="kb-folder-group">
            <button
              v-if="group.folder"
              type="button"
              class="kb-folder-hdr"
              @click="toggleFolder(group.folder)"
            >
              <ChevronRight
                v-if="collapsedFolders.has(group.folder)"
                :size="14"
                :stroke-width="2"
              />
              <ChevronDown v-else :size="14" :stroke-width="2" />
              <FolderOpen :size="14" :stroke-width="1.9" />
              <span>{{ group.folder }}</span>
            </button>
            <div v-show="!group.folder || !collapsedFolders.has(group.folder)">
              <button
                v-for="doc in group.docs"
                :key="doc.path"
                type="button"
                class="kb-doc-row"
                :class="{ active: currentDoc?.path === doc.path }"
                @click="selectDocument(doc.path)"
              >
                <FileText class="kb-doc-ico" :size="14" :stroke-width="1.9" />
                <div class="kb-doc-info">
                  <div class="kb-doc-name">{{ doc.title }}</div>
                  <div v-if="doc.summary" class="kb-doc-sum">{{ doc.summary }}</div>
                </div>
                <span class="kb-rev-chip kb-mono">r{{ doc.rev }}</span>
              </button>
            </div>
          </div>
        </template>
      </div>
    </aside>

    <!-- Main Content Workspace -->
    <section class="kb-main">
      <!-- Empty Welcome -->
      <div v-if="!currentDoc && !creating" class="kb-welcome">
        <BookOpen :size="40" :stroke-width="1.5" class="kb-welcome-ico" />
        <h2>透明、精准的团队知识原文工作区</h2>
        <p>左侧选择任意文档查看排版或带行号原文，直接在线编辑、1 秒回滚，或通过 MCP 接入你的 AI 客户端。</p>
        <div class="kb-welcome-actions">
          <button
            class="kb-btn-primary"
            type="button"
            :disabled="!selectedProjectId"
            @click="openCreateDialog"
          >
            <Plus :size="16" :stroke-width="2" />
            <span>新建知识文档</span>
          </button>
        </div>
      </div>

      <!-- Create New Document View -->
      <div v-else-if="creating" class="kb-editor-pane">
        <div class="kb-toolbar">
          <div class="kb-crumb">新建知识文档</div>
          <div class="kb-actions">
            <button class="kb-btn" type="button" @click="creating = false">取消</button>
            <button class="kb-btn-primary" type="button" :disabled="saving" @click="submitCreate">
              <Save :size="15" :stroke-width="2" />
              <span>{{ saving ? '保存中…' : '保存并立即可搜' }}</span>
            </button>
          </div>
        </div>
        <div class="kb-edit-form">
          <div class="kb-field-row">
            <label>文档路径（如 <code>billing/refund.md</code>）</label>
            <input v-model="draft.path" class="kb-input kb-mono" placeholder="rules/policy.md" />
          </div>
          <div class="kb-field-grid">
            <div class="kb-field-row">
              <label>标题</label>
              <input v-model="draft.title" class="kb-input" placeholder="简明准确的文档标题" />
            </div>
            <div class="kb-field-row">
              <label>一句话摘要（直接提升检索准确度）</label>
              <input v-model="draft.summary" class="kb-input" placeholder="概括这篇文档解决什么问题" />
            </div>
          </div>
          <div class="kb-field-row kb-grow">
            <label>Markdown 正文（逐字原样保存）</label>
            <textarea
              v-model="draft.content_md"
              class="kb-textarea kb-mono"
              placeholder="# 一级标题&#10;&#10;在这里编写正文…"
            />
          </div>
          <p v-if="errorMsg" class="kb-error-banner">{{ errorMsg }}</p>
        </div>
      </div>

      <!-- Active Document Workspace -->
      <template v-else-if="currentDoc">
        <header class="kb-toolbar">
          <div class="kb-crumb-group">
            <span class="kb-crumb kb-mono">{{ currentDoc.path }}</span>
            <span class="kb-rev-pill kb-mono">rev {{ currentDoc.rev }}</span>
            <span v-if="highlightRange" class="kb-hl-pill kb-mono">
              已定位 L{{ highlightRange.start }}<template v-if="highlightRange.end > highlightRange.start">-L{{ highlightRange.end }}</template>
            </span>
          </div>

          <div class="kb-mode-tabs" role="tablist">
            <button
              type="button"
              :class="{ active: viewMode === 'preview' }"
              @click="viewMode = 'preview'"
            >
              <BookOpen :size="14" :stroke-width="1.9" />
              <span>排版</span>
            </button>
            <button
              type="button"
              :class="{ active: viewMode === 'raw' }"
              @click="viewMode = 'raw'"
            >
              <Braces :size="14" :stroke-width="1.9" />
              <span>原文+行号</span>
            </button>
            <button
              type="button"
              :class="{ active: viewMode === 'edit' }"
              @click="enterEditMode"
            >
              <Pencil :size="14" :stroke-width="1.9" />
              <span>直编</span>
            </button>
            <button
              type="button"
              :class="{ active: viewMode === 'history' }"
              @click="openHistoryMode"
            >
              <History :size="14" :stroke-width="1.9" />
              <span>历史</span>
            </button>
          </div>

          <div class="kb-actions">
            <button
              class="kb-icon-btn"
              type="button"
              aria-label="复制当前原文"
              title="复制原文"
              @click="copyRawContent"
            >
              <Check v-if="copiedKey === 'raw'" :size="15" :stroke-width="2" />
              <Copy v-else :size="15" :stroke-width="1.9" />
            </button>
            <button
              class="kb-icon-btn"
              type="button"
              aria-label="复制带版本与行号的原文链接"
              title="复制引用链接"
              @click="copyDeepLink"
            >
              <Check v-if="copiedKey === 'link'" :size="15" :stroke-width="2" />
              <Link2 v-else :size="15" :stroke-width="1.9" />
            </button>
            <button
              class="kb-icon-btn"
              type="button"
              aria-label="下载原始 Markdown 文件"
              title="下载 .md 原文"
              @click="onDownloadRaw"
            >
              <Download :size="15" :stroke-width="1.9" />
            </button>
            <button
              class="kb-icon-btn danger"
              type="button"
              aria-label="软删除当前文档"
              title="删除文档（可 1 秒回滚）"
              @click="onDeleteCurrent"
            >
              <Trash2 :size="15" :stroke-width="1.9" />
            </button>
          </div>
        </header>

        <!-- Historical Snapshot Notice Banner -->
        <div v-if="!currentDoc.is_latest" class="kb-snap-banner">
          <TriangleAlert :size="15" :stroke-width="2" />
          <span>正在查看历史引用快照 <b>rev {{ currentDoc.rev }}</b>（最新版本为 rev {{ currentDoc.latest_rev }}）</span>
          <div class="kb-snap-actions">
            <button class="kb-btn-xs" type="button" @click="selectDocument(currentDoc.path, null)">
              查看最新 rev {{ currentDoc.latest_rev }}
            </button>
            <button class="kb-btn-xs primary" type="button" @click="onRevert(currentDoc.rev)">
              <RotateCcw :size="13" :stroke-width="2" />
              <span>1 秒回滚至此版本</span>
            </button>
          </div>
        </div>

        <p v-if="errorMsg" class="kb-error-banner kb-mx">{{ errorMsg }}</p>

        <!-- Mode 1: Rendered Markdown Preview + Sticky Outline -->
        <div v-if="viewMode === 'preview'" class="kb-preview-layout">
          <article class="kb-article">
            <h1 class="kb-doc-h1">{{ currentDoc.title }}</h1>
            <p v-if="currentDoc.summary" class="kb-doc-summary-box">{{ currentDoc.summary }}</p>
            <div class="kb-markdown" v-html="renderedHtml" />
          </article>
          <aside v-if="currentDoc.outline.length" class="kb-outline">
            <div class="kb-outline-title">
              <ListTree :size="14" :stroke-width="2" />
              <span>章节大纲</span>
            </div>
            <button
              v-for="(h, idx) in currentDoc.outline"
              :key="idx"
              type="button"
              class="kb-outline-item"
              :style="{ paddingLeft: `${(h.level - 1) * 12 + 8}px` }"
              @click="jumpToRawLines(h.start_line, h.end_line)"
            >
              <span>{{ h.title }}</span>
              <span class="kb-mono kb-outline-ln">L{{ h.start_line }}</span>
            </button>
          </aside>
        </div>

        <!-- Mode 2: Verbatim Raw Source with Line Numbers & Deep-Link Highlight -->
        <div v-else-if="viewMode === 'raw'" class="kb-raw-scroll">
          <div class="kb-raw-meta">
            <span>共 {{ rawLines.length }} 行 · SHA-256 <code class="kb-mono">{{ currentDoc.content_sha256.slice(0, 12) }}</code> · 点击行号定位（Shift+点击选区间）</span>
          </div>
          <div class="kb-code-table kb-mono">
            <div
              v-for="(line, i) in rawLines"
              :id="`kb-L${i + 1}`"
              :key="i"
              class="kb-code-row"
              :class="{ highlighted: isLineHighlighted(i + 1) }"
            >
              <button
                type="button"
                class="kb-ln-btn"
                :aria-label="`定位第 ${i + 1} 行`"
                @click="onLineNumberClick(i + 1, $event)"
              >
                {{ i + 1 }}
              </button>
              <span class="kb-line-text">{{ line || ' ' }}</span>
            </div>
          </div>
        </div>

        <!-- Mode 3: Direct Markdown Editor -->
        <div v-else-if="viewMode === 'edit'" class="kb-edit-form">
          <div class="kb-edit-bar">
            <span class="kb-muted">基于 <code>rev {{ currentDoc.rev }}</code> 编辑（乐观锁保护）</span>
            <div class="kb-actions">
              <button class="kb-btn" type="button" @click="viewMode = 'preview'">取消</button>
              <button class="kb-btn-primary" type="button" :disabled="saving" @click="submitEdit">
                <Save :size="15" :stroke-width="2" />
                <span>{{ saving ? '保存中…' : '保存变更' }}</span>
              </button>
            </div>
          </div>
          <div class="kb-field-grid">
            <div class="kb-field-row">
              <label>标题</label>
              <input v-model="draft.title" class="kb-input" />
            </div>
            <div class="kb-field-row">
              <label>一句话摘要</label>
              <input v-model="draft.summary" class="kb-input" />
            </div>
          </div>
          <div class="kb-field-row">
            <label>变更说明（可选，记入修订历史）</label>
            <input v-model="draft.reason" class="kb-input" placeholder="例如：更新退款到账时效" />
          </div>
          <div class="kb-field-row kb-grow">
            <label>Markdown 原文（逐字节保存）</label>
            <textarea v-model="draft.content_md" class="kb-textarea kb-mono" />
          </div>
        </div>

        <!-- Mode 4: Revision History & 1-Second Rollback -->
        <div v-else-if="viewMode === 'history'" class="kb-history-scroll">
          <div v-if="loadingHistory" class="kb-empty-small">加载历史版本…</div>
          <div v-else-if="!revisions.length" class="kb-empty-small">暂无修订记录</div>
          <div v-for="r in revisions" :key="`${r.path}-${r.rev}`" class="kb-rev-card">
            <div class="kb-rev-hdr">
              <div class="kb-rev-left">
                <span class="kb-rev-pill kb-mono">rev {{ r.rev }}</span>
                <span class="kb-op-pill" :class="r.op">{{ opLabel(r.op) }}</span>
                <span class="kb-rev-reason">{{ r.reason || r.title }}</span>
              </div>
              <div class="kb-rev-right">
                <span class="kb-muted kb-mono">{{ formatTime(r.created_at) }}</span>
                <button class="kb-btn-xs" type="button" @click="selectDocument(r.path, r.rev, true)">
                  看该版原文
                </button>
                <button
                  v-if="r.rev !== currentDoc.latest_rev"
                  class="kb-btn-xs primary"
                  type="button"
                  @click="onRevert(r.rev)"
                >
                  <RotateCcw :size="12" :stroke-width="2" />
                  <span>1 秒回滚</span>
                </button>
              </div>
            </div>
            <pre v-if="r.diff_unified" class="kb-diff kb-mono"><template v-for="(dl, idx) in r.diff_unified.split('\n')" :key="idx"><span :class="diffLineClass(dl)">{{ dl }}
</span></template></pre>
          </div>
        </div>
      </template>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { marked } from 'marked'
import DOMPurify from 'dompurify'
import GlobalStatus from '@/global'
import {
  BookOpen, Braces, Check, ChevronDown, ChevronRight, Copy, Download,
  FileText, FolderOpen, History, Link2, ListTree, Pencil, Plus,
  RefreshCw, RotateCcw, Save, Search, Trash2, TriangleAlert, X,
} from '@/components/icons/lucide'
import {
  deleteKbDocument,
  downloadKbRaw,
  fetchKbDocument,
  fetchKbHistory,
  fetchKbTree,
  listKbProjects,
  revertKbDocument,
  searchKb,
  upsertKbDocument,
  type KbDocumentDetail,
  type KbProjectItem,
  type KbRevisionItem,
  type KbSearchHit,
  type KbTreeDocument,
} from './api'

const route = useRoute()
const router = useRouter()

const projects = ref<KbProjectItem[]>([])
const selectedProjectId = ref<number>(0)
const treeDocs = ref<KbTreeDocument[]>([])
const loadingTree = ref(false)
const collapsedFolders = ref<Set<string>>(new Set())

const searchQuery = ref('')
const searchActive = ref(false)
const searching = ref(false)
const searchHits = ref<KbSearchHit[]>([])
const searchLatencyMs = ref<number | null>(null)

const currentDoc = ref<KbDocumentDetail | null>(null)
const viewMode = ref<'preview' | 'raw' | 'edit' | 'history'>('preview')
const highlightRange = ref<{ start: number; end: number } | null>(null)
const creating = ref(false)
const saving = ref(false)
const errorMsg = ref('')
const copiedKey = ref('')

const revisions = ref<KbRevisionItem[]>([])
const loadingHistory = ref(false)

const draft = reactive({
  path: '',
  title: '',
  summary: '',
  reason: '',
  content_md: '',
})

const duplicateProjectNames = computed(() => {
  const counts = new Map<string, number>()
  for (const p of projects.value) {
    counts.set(p.name, (counts.get(p.name) || 0) + 1)
  }
  return new Set([...counts.entries()].filter(([, n]) => n > 1).map(([k]) => k))
})

function formatProjectOption(p: KbProjectItem): string {
  const suffix = duplicateProjectNames.value.has(p.name) ? ` (#${p.project_id})` : ''
  return `${p.name}${suffix} (${p.doc_count})`
}

const groupedTree = computed(() => {
  const map = new Map<string, KbTreeDocument[]>()
  for (const doc of treeDocs.value) {
    const slash = doc.path.lastIndexOf('/')
    const folder = slash > 0 ? doc.path.slice(0, slash) : ''
    const arr = map.get(folder) || []
    arr.push(doc)
    map.set(folder, arr)
  }
  return [...map.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([folder, docs]) => ({ folder, docs }))
})

// INV-7: canonical LF line splitter matching backend split_lines_canonical
const rawLines = computed(() => {
  const text = currentDoc.value?.content ?? ''
  if (!text) return []
  return text.split('\n').map((l) => (l.endsWith('\r') ? l.slice(0, -1) : l))
})

const renderedHtml = computed(() => {
  const raw = currentDoc.value?.content ?? ''
  return DOMPurify.sanitize(marked.parse(raw, { async: false }) as string)
})

function parseLineHash(hash: string): { start: number; end: number } | null {
  const m = /^#L(\d+)(?:-L?(\d+))?$/i.exec((hash || '').trim())
  if (!m) return null
  const s = Math.max(1, Number(m[1]))
  const e = m[2] ? Math.max(s, Number(m[2])) : s
  return { start: s, end: e }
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

function toggleFolder(folder: string) {
  const next = new Set(collapsedFolders.value)
  if (next.has(folder)) next.delete(folder)
  else next.add(folder)
  collapsedFolders.value = next
}

async function loadProjects() {
  errorMsg.value = ''
  try {
    projects.value = await listKbProjects()
    const routeProj = Number(route.params.projectId || 0)
    if (routeProj && projects.value.some((p) => p.project_id === routeProj)) {
      selectedProjectId.value = routeProj
    } else if (!selectedProjectId.value && projects.value.length) {
      selectedProjectId.value = projects.value[0].project_id
    }
  } catch (err: any) {
    errorMsg.value = err?.message || '加载项目列表失败'
  }
}

async function loadTree() {
  if (!selectedProjectId.value) {
    treeDocs.value = []
    return
  }
  loadingTree.value = true
  try {
    treeDocs.value = await fetchKbTree(selectedProjectId.value)
  } catch (err: any) {
    errorMsg.value = err?.message || '加载文档树失败'
  } finally {
    loadingTree.value = false
  }
}

function encodeDocRoutePath(path: string): string {
  return path.split('/').map((seg) => encodeURIComponent(seg)).join('/')
}

function decodeDocRoutePath(pathMatch: string | string[] | undefined): string {
  const parts = Array.isArray(pathMatch) ? pathMatch : pathMatch ? [pathMatch] : []
  return parts
    .map((seg) => {
      try {
        return decodeURIComponent(String(seg))
      } catch {
        return String(seg)
      }
    })
    .filter(Boolean)
    .join('/')
}

async function selectDocument(path: string, rev: number | null = null, forceRaw = false) {
  if (!selectedProjectId.value || !path) return
  creating.value = false
  errorMsg.value = ''
  try {
    const detail = await fetchKbDocument(selectedProjectId.value, path, rev)
    currentDoc.value = detail
    if (forceRaw) {
      viewMode.value = 'raw'
    } else if (viewMode.value === 'edit' || viewMode.value === 'history') {
      viewMode.value = 'preview'
    }
    const targetQuery = rev ? { rev: String(rev) } : {}
    const targetHash = highlightRange.value
      ? `#L${highlightRange.value.start}${highlightRange.value.end > highlightRange.value.start ? `-L${highlightRange.value.end}` : ''}`
      : ''
    const targetUrl = `/kb/${selectedProjectId.value}/doc/${encodeDocRoutePath(path)}`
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

async function onProjectChange() {
  currentDoc.value = null
  creating.value = false
  highlightRange.value = null
  clearSearch()
  await loadTree()
  if (selectedProjectId.value) {
    void router.replace({ path: `/kb/${selectedProjectId.value}` })
  }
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

async function runSearch() {
  const q = searchQuery.value.trim()
  if (!q || !selectedProjectId.value) {
    clearSearch()
    return
  }
  searchActive.value = true
  searching.value = true
  const t0 = performance.now()
  try {
    const out = await searchKb(selectedProjectId.value, q, 'hybrid', 15)
    searchHits.value = out.results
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
}

async function openSearchHit(hit: KbSearchHit) {
  highlightRange.value = { start: hit.start_line, end: hit.end_line }
  await selectDocument(hit.path, hit.rev, true)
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
      path: `/kb/${selectedProjectId.value}/doc/${encodeDocRoutePath(currentDoc.value.path)}`,
      query: { rev: String(currentDoc.value.rev) },
      hash,
    })
  }
}

function openCreateDialog() {
  creating.value = true
  errorMsg.value = ''
  draft.path = ''
  draft.title = ''
  draft.summary = ''
  draft.reason = ''
  draft.content_md = ''
}

async function submitCreate() {
  if (!selectedProjectId.value || !draft.path.trim() || !draft.content_md) {
    errorMsg.value = '请填写文档路径和正文内容'
    return
  }
  saving.value = true
  errorMsg.value = ''
  try {
    const saved = await upsertKbDocument(selectedProjectId.value, draft.path.trim(), {
      title: draft.title.trim() || draft.path.trim(),
      summary: draft.summary.trim(),
      content_md: draft.content_md,
      reason: 'Web 工作区新建',
    })
    creating.value = false
    await loadTree()
    await selectDocument(saved.path)
  } catch (err: any) {
    errorMsg.value = err?.message || '保存失败'
  } finally {
    saving.value = false
  }
}

function enterEditMode() {
  if (!currentDoc.value) return
  draft.path = currentDoc.value.path
  draft.title = currentDoc.value.title
  draft.summary = currentDoc.value.summary
  draft.reason = ''
  draft.content_md = currentDoc.value.content
  errorMsg.value = ''
  viewMode.value = 'edit'
}

async function submitEdit() {
  if (!currentDoc.value || !selectedProjectId.value) return
  saving.value = true
  errorMsg.value = ''
  try {
    await upsertKbDocument(selectedProjectId.value, currentDoc.value.path, {
      title: draft.title.trim() || currentDoc.value.title,
      summary: draft.summary.trim(),
      content_md: draft.content_md,
      base_rev: currentDoc.value.rev,
      reason: draft.reason.trim() || 'Web 工作区在线编辑',
    })
    await loadTree()
    highlightRange.value = null
    await selectDocument(currentDoc.value.path, null)
    viewMode.value = 'preview'
  } catch (err: any) {
    errorMsg.value = err?.message || '保存失败（可能存在并发版本冲突，请刷新后重试）'
  } finally {
    saving.value = false
  }
}

async function openHistoryMode() {
  if (!currentDoc.value || !selectedProjectId.value) return
  viewMode.value = 'history'
  loadingHistory.value = true
  try {
    revisions.value = await fetchKbHistory(selectedProjectId.value, currentDoc.value.path, 40)
  } catch (err: any) {
    errorMsg.value = err?.message || '加载修订历史失败'
  } finally {
    loadingHistory.value = false
  }
}

async function onRevert(targetRev: number) {
  if (!currentDoc.value || !selectedProjectId.value) return
  if (!window.confirm(`确认将 ${currentDoc.value.path} 回滚到 rev ${targetRev}？`)) return
  errorMsg.value = ''
  try {
    await revertKbDocument(selectedProjectId.value, currentDoc.value.path, targetRev, `Web 一键回滚至 rev ${targetRev}`)
    await loadTree()
    await selectDocument(currentDoc.value.path, null)
    if (viewMode.value === 'history') {
      await openHistoryMode()
    }
  } catch (err: any) {
    errorMsg.value = err?.message || '回滚失败'
  }
}

async function onDeleteCurrent() {
  if (!currentDoc.value || !selectedProjectId.value) return
  if (!window.confirm(`确认软删除文档 ${currentDoc.value.path}？（历史快照仍保留，可随时回滚）`)) return
  errorMsg.value = ''
  try {
    await deleteKbDocument(selectedProjectId.value, currentDoc.value.path, currentDoc.value.rev, 'Web 工作区删除')
    currentDoc.value = null
    await loadTree()
  } catch (err: any) {
    errorMsg.value = err?.message || '删除失败'
  }
}

async function copyRawContent() {
  if (!currentDoc.value) return
  await navigator.clipboard.writeText(currentDoc.value.content)
  copiedKey.value = 'raw'
  window.setTimeout(() => { if (copiedKey.value === 'raw') copiedKey.value = '' }, 1600)
}

async function copyDeepLink() {
  if (!currentDoc.value) return
  const hash = highlightRange.value
    ? `#L${highlightRange.value.start}${highlightRange.value.end > highlightRange.value.start ? `-L${highlightRange.value.end}` : ''}`
    : ''
  const origin = window.location.origin.startsWith('http')
    ? window.location.origin
    : GlobalStatus.get_product_host()
  const link = `${origin.replace(/\/$/, '')}/kb/${selectedProjectId.value}/doc/${encodeDocRoutePath(currentDoc.value.path)}?rev=${currentDoc.value.rev}${hash}`
  await navigator.clipboard.writeText(link)
  copiedKey.value = 'link'
  window.setTimeout(() => { if (copiedKey.value === 'link') copiedKey.value = '' }, 1600)
}

async function onDownloadRaw() {
  if (!currentDoc.value || !selectedProjectId.value) return
  try {
    const blob = await downloadKbRaw(selectedProjectId.value, currentDoc.value.path, currentDoc.value.rev)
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

function diffLineClass(line: string): string {
  if (line.startsWith('+') && !line.startsWith('+++')) return 'diff-add'
  if (line.startsWith('-') && !line.startsWith('---')) return 'diff-del'
  if (line.startsWith('@@')) return 'diff-hunk'
  return ''
}

function formatTime(iso: string): string {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString('zh-CN', { hour12: false })
}

async function syncFromRoute() {
  const docPath = decodeDocRoutePath(route.params.pathMatch as string | string[] | undefined)
  const revNum = route.query.rev ? Number(route.query.rev) : null
  const range = parseLineHash(route.hash)
  highlightRange.value = range
  if (docPath && selectedProjectId.value) {
    await selectDocument(docPath, revNum && revNum > 0 ? revNum : null, Boolean(range))
  }
}

onMounted(async () => {
  await loadProjects()
  await loadTree()
  await syncFromRoute()
})

watch(() => route.hash, async (newHash) => {
  const range = parseLineHash(newHash)
  if (range) {
    highlightRange.value = range
    viewMode.value = 'raw'
    await scrollToHighlightedLine()
  }
})
</script>

<style scoped lang="scss">
.kb-shell {
  display: grid;
  grid-template-columns: 288px 1fr;
  height: 100vh;
  background: #f8fafc;
  color: #0f172a;
  font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "SF Pro Text", sans-serif;
}
.kb-mono { font-family: "SF Mono", ui-monospace, Menlo, monospace; }

/* Left Rail */
.kb-rail {
  background: #ffffff;
  border-right: 1px solid #e2e8f0;
  display: flex;
  flex-direction: column;
  min-height: 0;
}
.kb-rail-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 14px 14px 10px;
  border-bottom: 1px solid #f1f5f9;
}
.kb-brand { display: flex; align-items: center; gap: 8px; font-weight: 700; font-size: 14.5px; }
.kb-icon { color: #10b981; }
.kb-pill {
  font-size: 10.5px; font-weight: 700; padding: 1px 6px; border-radius: 999px;
  background: #d1fae5; color: #065f46;
}
.kb-proj-row { display: flex; gap: 6px; padding: 10px 12px 8px; }
.kb-select {
  flex: 1; min-width: 0; height: 32px; border: 1px solid #cbd5e1; border-radius: 7px;
  padding: 0 8px; font-size: 13px; background: #fff; color: #0f172a;
}
.kb-primary-sm {
  width: 32px; height: 32px; border-radius: 7px; border: 0;
  background: #0f172a; color: #fff; display: flex; align-items: center; justify-content: center; cursor: pointer;
}
.kb-primary-sm:hover { background: #1e293b; }
.kb-primary-sm:disabled { opacity: 0.4; cursor: not-allowed; }

.kb-search-wrap {
  position: relative; margin: 0 12px 10px; display: flex; align-items: center;
}
.kb-search-ico { position: absolute; left: 9px; color: #94a3b8; pointer-events: none; }
.kb-search-input {
  width: 100%; height: 32px; padding: 0 26px 0 30px; border: 1px solid #e2e8f0;
  border-radius: 7px; background: #f8fafc; font-size: 12.5px; color: #0f172a;
}
.kb-search-input:focus { outline: none; border-color: #10b981; background: #fff; }
.kb-clear-btn {
  position: absolute; right: 6px; border: 0; background: transparent; color: #64748b;
  cursor: pointer; display: flex; padding: 2px;
}

.kb-list-scroll { flex: 1; overflow-y: auto; padding: 4px 10px 16px; }
.kb-section-meta {
  display: flex; justify-content: space-between; align-items: center;
  font-size: 11.5px; color: #64748b; padding: 4px 6px 6px; font-weight: 600;
}
.kb-ghost-xs {
  border: 0; background: transparent; color: #64748b; cursor: pointer; padding: 2px; border-radius: 4px;
}
.kb-ghost-xs:hover { background: #f1f5f9; color: #0f172a; }
.kb-empty-small { font-size: 12.5px; color: #64748b; padding: 14px 8px; text-align: center; }

.kb-folder-hdr {
  width: 100%; display: flex; align-items: center; gap: 5px; border: 0; background: transparent;
  padding: 5px 6px; font-size: 12px; font-weight: 600; color: #475569; cursor: pointer; border-radius: 6px;
}
.kb-folder-hdr:hover { background: #f1f5f9; }
.kb-doc-row {
  width: 100%; display: flex; align-items: flex-start; gap: 7px; border: 0; background: transparent;
  padding: 7px 8px; border-radius: 8px; cursor: pointer; text-align: left; margin-bottom: 2px;
}
.kb-doc-row:hover { background: #f1f5f9; }
.kb-doc-row.active { background: #ecfdf5; color: #065f46; }
.kb-doc-ico { margin-top: 2px; color: #64748b; flex-shrink: 0; }
.kb-doc-row.active .kb-doc-ico { color: #10b981; }
.kb-doc-info { flex: 1; min-width: 0; }
.kb-doc-name { font-size: 13px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.kb-doc-sum { font-size: 11.5px; color: #64748b; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; margin-top: 1px; }
.kb-rev-chip { font-size: 10.5px; color: #64748b; background: #f1f5f9; padding: 1px 5px; border-radius: 4px; }

.kb-hit-card {
  width: 100%; text-align: left; border: 1px solid #e2e8f0; background: #fff; border-radius: 9px;
  padding: 8px 10px; margin-bottom: 8px; cursor: pointer;
}
.kb-hit-card:hover { border-color: #10b981; background: #f0fdf4; }
.kb-hit-title { display: flex; justify-content: space-between; gap: 6px; font-size: 12.5px; font-weight: 700; }
.kb-line-tag { font-size: 10.5px; color: #059669; background: #d1fae5; padding: 1px 5px; border-radius: 4px; }
.kb-hit-path { font-size: 11px; color: #64748b; margin: 2px 0 4px; }
.kb-hit-snippet { font-size: 11.5px; color: #334155; line-height: 1.45; }

/* Main Canvas */
.kb-main { display: flex; flex-direction: column; min-width: 0; min-height: 0; }
.kb-welcome {
  margin: auto; text-align: center; max-width: 440px; padding: 32px;
  color: #475569;
}
.kb-welcome-ico { color: #10b981; margin-bottom: 12px; }
.kb-welcome h2 { font-size: 20px; color: #0f172a; margin-bottom: 8px; }
.kb-welcome p { font-size: 13.5px; line-height: 1.65; margin-bottom: 18px; }
.kb-welcome-actions { display: flex; justify-content: center; }

.kb-toolbar {
  display: flex; align-items: center; justify-content: space-between; gap: 12px;
  padding: 10px 20px; background: #fff; border-bottom: 1px solid #e2e8f0;
}
.kb-crumb-group { display: flex; align-items: center; gap: 8px; min-width: 0; }
.kb-crumb { font-size: 13px; font-weight: 600; color: #0f172a; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.kb-rev-pill {
  font-size: 11px; font-weight: 700; padding: 2px 7px; border-radius: 999px;
  background: #f1f5f9; color: #334155;
}
.kb-hl-pill {
  font-size: 11px; font-weight: 700; padding: 2px 7px; border-radius: 999px;
  background: #d1fae5; color: #065f46;
}
.kb-mode-tabs {
  display: flex; background: #f1f5f9; padding: 3px; border-radius: 8px; gap: 2px;
}
.kb-mode-tabs button {
  display: flex; align-items: center; gap: 5px; border: 0; background: transparent;
  padding: 5px 10px; border-radius: 6px; font-size: 12.5px; font-weight: 600;
  color: #475569; cursor: pointer;
}
.kb-mode-tabs button.active { background: #fff; color: #0f172a; box-shadow: 0 1px 3px rgba(0,0,0,0.08); }

.kb-actions { display: flex; align-items: center; gap: 6px; }
.kb-icon-btn {
  width: 30px; height: 30px; border: 1px solid #e2e8f0; border-radius: 7px;
  background: #fff; color: #334155; display: flex; align-items: center; justify-content: center; cursor: pointer;
}
.kb-icon-btn:hover { background: #f8fafc; color: #0f172a; }
.kb-icon-btn.danger:hover { border-color: #fecdd3; background: #fff1f2; color: #be123c; }
.kb-btn {
  height: 32px; padding: 0 12px; border: 1px solid #cbd5e1; border-radius: 7px;
  background: #fff; color: #334155; font-size: 12.5px; font-weight: 600; cursor: pointer;
}
.kb-btn-primary {
  height: 32px; padding: 0 14px; border: 0; border-radius: 7px;
  background: #0f172a; color: #fff; font-size: 12.5px; font-weight: 600;
  display: inline-flex; align-items: center; gap: 6px; cursor: pointer;
}
.kb-btn-primary:hover { background: #1e293b; }
.kb-btn-xs {
  display: inline-flex; align-items: center; gap: 4px; height: 26px; padding: 0 9px;
  border: 1px solid #cbd5e1; border-radius: 6px; background: #fff; font-size: 12px; font-weight: 600; cursor: pointer;
}
.kb-btn-xs.primary { border-color: #10b981; background: #10b981; color: #fff; }

.kb-snap-banner {
  display: flex; align-items: center; gap: 8px; padding: 8px 20px;
  background: #fffbeb; border-bottom: 1px solid #fde68a; color: #92400e; font-size: 12.5px;
}
.kb-snap-actions { margin-left: auto; display: flex; gap: 8px; }
.kb-error-banner {
  padding: 8px 12px; border-radius: 7px; background: #fef2f2; border: 1px solid #fecaca;
  color: #991b1b; font-size: 12.5px; margin-top: 8px;
}
.kb-mx { margin: 10px 20px 0; }

/* Preview */
.kb-preview-layout {
  flex: 1; display: grid; grid-template-columns: 1fr 220px; min-height: 0; overflow: hidden;
}
.kb-article {
  overflow-y: auto; padding: 28px 40px 60px; max-width: 880px; width: 100%; margin: 0 auto;
}
.kb-doc-h1 { font-size: 26px; font-weight: 800; margin-bottom: 10px; }
.kb-doc-summary-box {
  padding: 10px 14px; border-left: 3px solid #10b981; background: #f0fdf4;
  color: #065f46; font-size: 13.5px; margin-bottom: 20px; border-radius: 0 6px 6px 0;
}
.kb-markdown { font-size: 14.5px; line-height: 1.8; color: #1e293b; }
.kb-markdown :deep(h1), .kb-markdown :deep(h2), .kb-markdown :deep(h3) { margin: 20px 0 8px; font-weight: 700; }
.kb-markdown :deep(pre) { background: #0f172a; color: #e2e8f0; padding: 12px 14px; border-radius: 8px; overflow-x: auto; }
.kb-markdown :deep(code) { background: #f1f5f9; padding: 1px 5px; border-radius: 4px; font-size: 13px; }
.kb-markdown :deep(pre code) { background: transparent; padding: 0; }
.kb-markdown :deep(table) { border-collapse: collapse; width: 100%; margin: 12px 0; font-size: 13px; }
.kb-markdown :deep(th), .kb-markdown :deep(td) { border: 1px solid #e2e8f0; padding: 7px 10px; text-align: left; }

.kb-outline {
  border-left: 1px solid #e2e8f0; background: #fff; padding: 16px 10px; overflow-y: auto;
}
.kb-outline-title {
  display: flex; align-items: center; gap: 6px; font-size: 12px; font-weight: 700;
  color: #64748b; padding: 0 8px 10px;
}
.kb-outline-item {
  width: 100%; display: flex; justify-content: space-between; gap: 6px; border: 0;
  background: transparent; padding: 5px 8px; border-radius: 6px; font-size: 12px;
  color: #334155; cursor: pointer; text-align: left;
}
.kb-outline-item:hover { background: #f1f5f9; color: #0f172a; }
.kb-outline-ln { color: #94a3b8; font-size: 11px; }

/* Raw View */
.kb-raw-scroll { flex: 1; overflow: auto; background: #fff; }
.kb-raw-meta {
  padding: 8px 20px; font-size: 12px; color: #64748b; background: #f8fafc; border-bottom: 1px solid #e2e8f0;
}
.kb-code-table { padding: 10px 0 40px; font-size: 13px; line-height: 1.7; }
.kb-code-row { display: flex; padding: 0 20px 0 0; }
.kb-code-row.highlighted {
  background: rgba(16, 185, 129, 0.16);
  box-shadow: inset 3px 0 0 #10b981;
}
.kb-ln-btn {
  width: 56px; flex-shrink: 0; border: 0; background: transparent; text-align: right;
  padding-right: 14px; color: #94a3b8; cursor: pointer; font: inherit; user-select: none;
}
.kb-ln-btn:hover { color: #059669; font-weight: 700; }
.kb-line-text { white-space: pre-wrap; word-break: break-word; color: #0f172a; flex: 1; }

/* Editor */
.kb-editor-pane { flex: 1; display: flex; flex-direction: column; min-height: 0; }
.kb-edit-form { flex: 1; display: flex; flex-direction: column; gap: 12px; padding: 16px 24px; min-height: 0; }
.kb-edit-bar { display: flex; justify-content: space-between; align-items: center; }
.kb-muted { font-size: 12.5px; color: #64748b; }
.kb-field-grid { display: grid; grid-template-columns: 1fr 1.4fr; gap: 12px; }
.kb-field-row { display: flex; flex-direction: column; gap: 5px; }
.kb-field-row.kb-grow { flex: 1; min-height: 0; }
.kb-field-row label { font-size: 12px; font-weight: 600; color: #475569; }
.kb-input {
  height: 34px; border: 1px solid #cbd5e1; border-radius: 7px; padding: 0 10px; font-size: 13px; background: #fff;
}
.kb-textarea {
  flex: 1; min-height: 280px; border: 1px solid #cbd5e1; border-radius: 8px;
  padding: 12px; font-size: 13px; line-height: 1.65; resize: none; background: #fff;
}

/* History */
.kb-history-scroll { flex: 1; overflow-y: auto; padding: 16px 24px 40px; }
.kb-rev-card {
  background: #fff; border: 1px solid #e2e8f0; border-radius: 10px; margin-bottom: 12px; overflow: hidden;
}
.kb-rev-hdr {
  display: flex; justify-content: space-between; align-items: center; gap: 10px;
  padding: 10px 14px; background: #f8fafc; border-bottom: 1px solid #e2e8f0;
}
.kb-rev-left, .kb-rev-right { display: flex; align-items: center; gap: 8px; }
.kb-op-pill {
  font-size: 11px; font-weight: 700; padding: 2px 7px; border-radius: 999px; background: #e2e8f0; color: #334155;
}
.kb-op-pill.create { background: #d1fae5; color: #065f46; }
.kb-op-pill.delete { background: #fee2e2; color: #991b1b; }
.kb-op-pill.revert { background: #dbeafe; color: #1e40af; }
.kb-rev-reason { font-size: 13px; font-weight: 600; color: #0f172a; }
.kb-diff { margin: 0; padding: 10px 14px; font-size: 12px; line-height: 1.55; overflow-x: auto; background: #fff; }
.diff-add { display: inline-block; width: 100%; background: #ecfdf5; color: #065f46; }
.diff-del { display: inline-block; width: 100%; background: #fef2f2; color: #991b1b; }
.diff-hunk { display: inline-block; width: 100%; color: #2563eb; background: #eff6ff; }
</style>
