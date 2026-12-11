<template>
  <VibeModal
    :open="open"
    title="知识库健康体检（0-LLM）"
    subtitle="基于现有向量与元信息实时扫描，零模型费用，不修改任何正文。"
    width="820px"
    @close="emit('close')"
  >
    <div class="vb-ha-body">
      <div class="vb-ha-topbar">
        <div v-if="report" class="vb-ha-meta vb-mono">
          <span>活跃文档 {{ report.summary.active_docs }}</span>
          <span>·</span>
          <span>向量覆盖 {{ report.summary.coverage_pct }}% ({{ report.summary.embedded_chunks }}/{{ report.summary.total_chunks }})</span>
          <span>·</span>
          <span>回收站 {{ report.summary.deleted_docs }}</span>
          <span>·</span>
          <span>耗时 {{ report.latency_ms }} ms</span>
        </div>
        <div class="vb-ha-top-actions">
          <button
            v-if="canViewAudit"
            type="button"
            class="vb-btn vb-btn--sm"
            :disabled="syncingEmbed || !projectId"
            @click="onSyncEmbeddings"
          >
            <Zap :size="13" :stroke-width="2" />
            <span>{{ syncingEmbed ? '补齐中…' : '补齐缺失向量' }}</span>
          </button>
          <button
            type="button"
            class="vb-btn vb-btn--sm"
            :disabled="loading"
            @click="loadReport"
          >
            <RefreshCw :size="13" :stroke-width="2" :class="{ 'vb-spin': loading }" />
            <span>重新体检</span>
          </button>
        </div>
      </div>

      <p v-if="errorMsg" class="vb-ha-err">{{ errorMsg }}</p>

      <div v-if="loading && !report" class="vb-ha-loading">正在扫描项目知识库健康度…</div>

      <template v-else-if="report">
        <!-- 5 Health Dimension Tabs -->
        <div class="vb-ha-kpis">
          <button
            v-for="tab in tabs"
            :key="tab.key"
            type="button"
            class="vb-ha-kpi"
            :class="{ active: activeTab === tab.key, 'has-issue': tab.count > 0 }"
            @click="activeTab = tab.key"
          >
            <span class="vb-ha-kpi-label">{{ tab.label }}</span>
            <strong class="vb-mono">{{ tab.count }}</strong>
          </button>
        </div>

        <!-- Tab 1: Duplicate Pairs -->
        <div v-if="activeTab === 'dup'" class="vb-ha-list">
          <div v-if="!report.duplicate_pairs.length" class="vb-ha-ok">
            <CircleCheck :size="16" :stroke-width="2" />
            <span>未检测到高度相似的重复文档对（余弦相似度 ≥ 0.90）。</span>
          </div>
          <div v-for="(p, i) in report.duplicate_pairs" :key="i" class="vb-ha-row">
            <div class="vb-ha-pair">
              <button type="button" class="vb-ha-link vb-mono" @click="jumpTo(p.path_a)">{{ p.path_a }}</button>
              <span class="vb-ha-vs">↔</span>
              <button type="button" class="vb-ha-link vb-mono" @click="jumpTo(p.path_b)">{{ p.path_b }}</button>
            </div>
            <span class="vb-ha-badge is-warn vb-mono">相似度 {{ (p.similarity * 100).toFixed(1) }}%</span>
          </div>
        </div>

        <!-- Tab 2: Heavy Docs -->
        <div v-else-if="activeTab === 'heavy'" class="vb-ha-list">
          <div v-if="!report.heavy_docs.length" class="vb-ha-ok">
            <CircleCheck :size="16" :stroke-width="2" />
            <span>所有文档体积均健康（无超过 350 KB 接近 512 KB 上限的超重文档）。</span>
          </div>
          <div v-for="d in report.heavy_docs" :key="d.path" class="vb-ha-row">
            <div>
              <button type="button" class="vb-ha-link vb-mono" @click="jumpTo(d.path)">{{ d.path }}</button>
              <div class="vb-ha-sub">{{ d.title }}</div>
            </div>
            <span class="vb-ha-badge is-danger vb-mono">{{ d.size_kb }} KB</span>
          </div>
        </div>

        <!-- Tab 3: Unstructured Docs -->
        <div v-else-if="activeTab === 'unstructured'" class="vb-ha-list">
          <div v-if="!report.unstructured_docs.length" class="vb-ha-ok">
            <CircleCheck :size="16" :stroke-width="2" />
            <span>所有长文档均具备清晰的 Markdown 章节结构。</span>
          </div>
          <div v-for="d in report.unstructured_docs" :key="d.path" class="vb-ha-row">
            <div>
              <button type="button" class="vb-ha-link vb-mono" @click="jumpTo(d.path)">{{ d.path }}</button>
              <div class="vb-ha-sub">{{ d.title }}</div>
            </div>
            <span class="vb-ha-badge vb-mono">{{ (d.size_bytes / 1024).toFixed(1) }} KB · 无标题</span>
          </div>
        </div>

        <!-- Tab 4: Stale Docs -->
        <div v-else-if="activeTab === 'stale'" class="vb-ha-list">
          <div v-if="!report.stale_docs.length" class="vb-ha-ok">
            <CircleCheck :size="16" :stroke-width="2" />
            <span>暂无超过 180 天未维护的陈旧文档。</span>
          </div>
          <div v-for="d in report.stale_docs" :key="d.path" class="vb-ha-row">
            <div>
              <button type="button" class="vb-ha-link vb-mono" @click="jumpTo(d.path)">{{ d.path }}</button>
              <div class="vb-ha-sub">{{ d.title }}</div>
            </div>
            <span class="vb-ha-badge vb-mono">{{ d.days_stale }} 天未更新</span>
          </div>
        </div>

        <!-- Tab 5: Orphan Assets -->
        <div v-else class="vb-ha-list">
          <div v-if="!report.orphan_assets.length" class="vb-ha-ok">
            <CircleCheck :size="16" :stroke-width="2" />
            <span>当前项目共 {{ report.summary.local_assets_count }} 张本地图片，无未引用的孤儿文件。</span>
          </div>
          <template v-else>
            <div class="vb-ha-orphan-bar">
              <span>检测到 {{ report.orphan_assets.length }} 张孤儿图片（任何活跃文档及历史修订均未引用，可安全清理）。</span>
              <button
                v-if="canViewAudit"
                type="button"
                :class="confirmOrphan ? 'vb-btn vb-btn--danger-solid vb-btn--sm' : 'vb-btn vb-btn--danger vb-btn--sm'"
                :disabled="pruningOrphans"
                @click="onPruneOrphans"
              >
                <Trash2 :size="13" :stroke-width="2" />
                <span>{{ confirmOrphan ? '再次点击确认永久清理' : pruningOrphans ? '清理中…' : '清理全部孤儿图片' }}</span>
              </button>
            </div>
            <div class="vb-ha-chip-wrap">
              <code v-for="refName in report.orphan_assets" :key="refName" class="vb-ha-orphan-chip vb-mono">
                kb-asset://{{ refName }}
              </code>
            </div>
          </template>
        </div>
      </template>
    </div>

    <template #footer>
      <button
        v-if="report && totalIssues > 0"
        type="button"
        class="vb-btn vb-btn--primary"
        @click="copyAgentPrompt"
      >
        <Copy :size="14" :stroke-width="2" />
        <span>复制给 Agent 的整理 Prompt</span>
      </button>
      <button type="button" class="vb-btn" @click="emit('close')">关闭</button>
    </template>
  </VibeModal>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { CircleCheck, Copy, RefreshCw, Trash2, Zap } from '@/components/icons/lucide'
import VibeModal from './VibeModal.vue'
import {
  fetchProjectHealthAudit,
  pruneProjectOrphanAssets,
  syncProjectEmbeddings,
  type KbHealthAuditReport,
} from '../api'

const props = defineProps<{
  open: boolean
  projectId: number
  canViewAudit: boolean
}>()

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'open-doc', path: string): void
}>()

const loading = ref(false)
const syncingEmbed = ref(false)
const pruningOrphans = ref(false)
const confirmOrphan = ref(false)
const errorMsg = ref('')
const report = ref<KbHealthAuditReport | null>(null)
const activeTab = ref<'dup' | 'heavy' | 'unstructured' | 'stale' | 'orphan'>('dup')

const tabs = computed(() => {
  const s = report.value?.summary
  return [
    { key: 'dup' as const, label: '疑似重复对', count: s?.duplicate_pairs_count ?? 0 },
    { key: 'heavy' as const, label: '超重文档', count: s?.heavy_docs_count ?? 0 },
    { key: 'unstructured' as const, label: '无结构长文', count: s?.unstructured_docs_count ?? 0 },
    { key: 'stale' as const, label: '长期陈旧', count: s?.stale_docs_count ?? 0 },
    { key: 'orphan' as const, label: '孤儿图片', count: s?.orphan_assets_count ?? 0 },
  ]
})

const totalIssues = computed(() => tabs.value.reduce((acc, t) => acc + t.count, 0))

async function loadReport() {
  if (!props.projectId) return
  loading.value = true
  errorMsg.value = ''
  confirmOrphan.value = false
  try {
    report.value = await fetchProjectHealthAudit(props.projectId)
    const firstIssue = tabs.value.find((t) => t.count > 0)
    if (firstIssue) activeTab.value = firstIssue.key
  } catch (err: any) {
    errorMsg.value = err?.message || '健康体检加载失败'
  } finally {
    loading.value = false
  }
}

watch(
  () => [props.open, props.projectId] as const,
  ([isOpen]) => {
    if (isOpen) void loadReport()
  },
)

function jumpTo(path: string) {
  emit('open-doc', path)
  emit('close')
}

async function onSyncEmbeddings() {
  if (!props.projectId) return
  syncingEmbed.value = true
  try {
    const res = await syncProjectEmbeddings(props.projectId)
    const msg = res.encoded > 0
      ? `向量补齐完成：新编码 ${res.encoded} 块，复用 ${res.reused} 块`
      : '当前项目向量已全部齐备，或后台正在并发补齐中'
    window.$toast?.({ title: msg, type: 'success' })
    await loadReport()
  } catch (err: any) {
    window.$toast?.({ title: err?.message || '触发向量补齐失败', type: 'error' })
  } finally {
    syncingEmbed.value = false
  }
}

async function onPruneOrphans() {
  if (!confirmOrphan.value) {
    confirmOrphan.value = true
    return
  }
  pruningOrphans.value = true
  try {
    const res = await pruneProjectOrphanAssets(props.projectId, false)
    const kb = ((res.freed_bytes || 0) / 1024).toFixed(1)
    window.$toast?.({
      title: `已清理 ${res.deleted_count || 0} 张孤儿图片（释放 ${kb} KB）`,
      type: 'success',
    })
    confirmOrphan.value = false
    await loadReport()
  } catch (err: any) {
    window.$toast?.({ title: err?.message || '清理孤儿图片失败', type: 'error' })
  } finally {
    pruningOrphans.value = false
  }
}

async function copyAgentPrompt() {
  const r = report.value
  if (!r) return
  const lines: string[] = [
    `请帮我治理 AsyncTest 知识库项目 project=${r.project_id} 的以下健康体检问题（先逐项通过 kb_read 核对原文并给出整理方案，受保护文档请将修改提案写入 drafts/ 目录，确认后再执行修改）：`,
    '',
  ]
  if (r.duplicate_pairs.length) {
    lines.push('1. 疑似重复/冲突文档对：')
    r.duplicate_pairs.slice(0, 10).forEach((p) => {
      lines.push(`   - ${p.path_a} <-> ${p.path_b}（相似度 ${(p.similarity * 100).toFixed(1)}%）`)
    })
  }
  if (r.heavy_docs.length) {
    lines.push('2. 接近 512KB 上限的超重文档（建议按模块拆分）：')
    r.heavy_docs.slice(0, 10).forEach((d) => lines.push(`   - ${d.path}（${d.size_kb} KB）`))
  }
  if (r.unstructured_docs.length) {
    lines.push('3. 缺少 Markdown 标题层级的无结构长文（建议补充 #/## 目录）：')
    r.unstructured_docs.slice(0, 10).forEach((d) => lines.push(`   - ${d.path}`))
  }
  if (r.stale_docs.length) {
    lines.push('4. 超过 180 天未更新的陈旧文档（建议确认是否废弃或补充最新规则）：')
    r.stale_docs.slice(0, 10).forEach((d) => lines.push(`   - ${d.path}（${d.days_stale} 天未更新）`))
  }
  try {
    await navigator.clipboard.writeText(lines.join('\n'))
    window.$toast?.({ title: '已复制治理 Prompt，可直接发给 WorkBuddy / AI 助手', type: 'success' })
  } catch {
    window.$toast?.({ title: '复制失败，请检查剪贴板权限', type: 'error' })
  }
}
</script>

<style scoped lang="scss">
.vb-ha-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.vb-ha-topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}

.vb-ha-meta {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  color: var(--vb-ink-muted, #64748b);
  flex-wrap: wrap;
}

.vb-ha-top-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.vb-ha-err {
  margin: 0;
  padding: 8px 10px;
  border-radius: 8px;
  background: rgba(239, 68, 68, 0.08);
  color: #dc2626;
  font-size: 12.5px;
}

.vb-ha-loading {
  padding: 28px 0;
  text-align: center;
  color: var(--vb-ink-muted, #64748b);
  font-size: 13px;
}

.vb-ha-kpis {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 8px;
}

.vb-ha-kpi {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 4px;
  padding: 10px 12px;
  border-radius: 10px;
  border: 1px solid var(--vb-border, #e2e8f0);
  background: var(--vb-surface, #fff);
  cursor: pointer;
  transition: all 0.14s ease;

  &:hover {
    border-color: var(--vb-accent, #10b981);
  }
  &.active {
    border-color: var(--vb-accent, #10b981);
    background: rgba(16, 185, 129, 0.06);
  }
  &.has-issue strong {
    color: #d97706;
  }
  strong {
    font-size: 18px;
    color: var(--vb-ink, #0f172a);
  }
}

.vb-ha-kpi-label {
  font-size: 11.5px;
  color: var(--vb-ink-muted, #64748b);
}

.vb-ha-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-height: 360px;
  overflow-y: auto;
  padding-right: 2px;
}

.vb-ha-ok {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 16px;
  border-radius: 10px;
  background: rgba(16, 185, 129, 0.08);
  color: #059669;
  font-size: 13px;
}

.vb-ha-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 9px 12px;
  border-radius: 8px;
  border: 1px solid var(--vb-border, #e2e8f0);
  background: var(--vb-surface, #fff);
}

.vb-ha-pair {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.vb-ha-vs {
  color: var(--vb-ink-muted, #94a3b8);
  font-size: 12px;
}

.vb-ha-link {
  border: none;
  background: none;
  padding: 0;
  color: #0284c7;
  font-size: 12px;
  cursor: pointer;
  text-align: left;
  &:hover {
    text-decoration: underline;
  }
}

.vb-ha-sub {
  font-size: 11.5px;
  color: var(--vb-ink-muted, #64748b);
  margin-top: 2px;
}

.vb-ha-badge {
  flex-shrink: 0;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11px;
  background: rgba(100, 116, 139, 0.12);
  color: #475569;
  &.is-warn {
    background: rgba(245, 158, 11, 0.14);
    color: #b45309;
  }
  &.is-danger {
    background: rgba(239, 68, 68, 0.12);
    color: #dc2626;
  }
}

.vb-ha-orphan-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 12px;
  border-radius: 8px;
  background: rgba(245, 158, 11, 0.08);
  font-size: 12.5px;
  color: #92400e;
}

.vb-ha-chip-wrap {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.vb-ha-orphan-chip {
  padding: 3px 8px;
  border-radius: 6px;
  font-size: 11.5px;
  background: var(--vb-surface-2, #f8fafc);
  border: 1px solid var(--vb-border, #e2e8f0);
  color: var(--vb-ink-muted, #475569);
}
</style>
