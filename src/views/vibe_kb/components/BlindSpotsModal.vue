<template>
  <VibeModal
    :open="open"
    title="知识盲区榜单（Top 20 零命中检索）"
    subtitle="直接聚合现有 MCP 审计流水中的 kb_search 零命中查询，帮助你发现团队最缺哪些业务文档。"
    width="780px"
    @close="emit('close')"
  >
    <div class="vb-bs-body">
      <div class="vb-bs-toolbar">
        <div class="vb-bs-pills">
          <button
            v-for="d in [7, 30, 90]"
            :key="d"
            type="button"
            class="vb-bs-pill"
            :class="{ active: days === d }"
            @click="switchDays(d)"
          >
            近 {{ d }} 天
          </button>
          <button
            v-if="projectId"
            type="button"
            class="vb-bs-pill"
            :class="{ active: scopeCurrentProject }"
            @click="toggleScope"
          >
            {{ scopeCurrentProject ? `仅当前项目 #${projectId}` : '全部项目' }}
          </button>
        </div>

        <button type="button" class="vb-btn vb-btn--sm" :disabled="loading" @click="loadData">
          <RefreshCw :size="13" :stroke-width="2" :class="{ 'vb-spin': loading }" />
          <span>刷新</span>
        </button>
      </div>

      <div v-if="data" class="vb-bs-summary vb-mono">
        <span>扫描检索 {{ data.scanned_search_calls }} 次</span>
        <span>·</span>
        <span>零命中 {{ data.total_zero_hit_calls }} 次</span>
        <span>·</span>
        <span>去重盲区词 {{ data.unique_blind_spots }} 个</span>
      </div>

      <p v-if="errorMsg" class="vb-bs-err">{{ errorMsg }}</p>
      <div v-else-if="loading && !data" class="vb-bs-empty">正在统计高频零命中查询…</div>
      <div v-else-if="!data?.items.length" class="vb-bs-empty">
        所选时间范围内暂无高频零命中知识盲区，当前知识库覆盖度良好。
      </div>

      <div v-else class="vb-bs-table-wrap">
        <table class="vb-bs-table">
          <thead>
            <tr>
              <th>#</th>
              <th>零命中查询词</th>
              <th>次数</th>
              <th>涉及人</th>
              <th>涉及项目</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(item, idx) in data.items" :key="item.query">
              <td class="vb-mono vb-muted">{{ idx + 1 }}</td>
              <td class="vb-bs-q">{{ item.query }}</td>
              <td class="vb-mono"><strong>{{ item.count }}</strong></td>
              <td class="vb-mono vb-muted">{{ item.user_count }}</td>
              <td class="vb-muted">{{ item.project_names.join(' / ') || '—' }}</td>
              <td>
                <button
                  type="button"
                  class="vb-btn vb-btn--sm"
                  @click="copySinglePrompt(item)"
                >
                  <Copy :size="12" :stroke-width="2" />
                  <span>补文档 Prompt</span>
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <template #footer>
      <button
        v-if="data?.items.length"
        type="button"
        class="vb-btn vb-btn--primary"
        @click="copyBatchPrompt"
      >
        <Copy :size="14" :stroke-width="2" />
        <span>复制 Top 10 补齐计划 Prompt</span>
      </button>
      <button type="button" class="vb-btn" @click="emit('close')">关闭</button>
    </template>
  </VibeModal>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
import { Copy, RefreshCw } from '@/components/icons/lucide'
import VibeModal from './VibeModal.vue'
import { fetchMcpBlindSpots, type McpBlindSpotItem, type McpBlindSpotsResponse } from '../api'

const props = defineProps<{
  open: boolean
  projectId?: number
}>()

const emit = defineEmits<{
  (e: 'close'): void
}>()

const loading = ref(false)
const errorMsg = ref('')
const days = ref(30)
const scopeCurrentProject = ref(false)
const data = ref<McpBlindSpotsResponse | null>(null)

async function loadData() {
  loading.value = true
  errorMsg.value = ''
  try {
    data.value = await fetchMcpBlindSpots({
      days: days.value,
      project_id: scopeCurrentProject.value && props.projectId ? props.projectId : undefined,
    })
  } catch (err: any) {
    errorMsg.value = err?.message || '加载知识盲区失败'
  } finally {
    loading.value = false
  }
}

function switchDays(d: number) {
  days.value = d
  void loadData()
}

function toggleScope() {
  scopeCurrentProject.value = !scopeCurrentProject.value
  void loadData()
}

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) void loadData()
  },
)

async function copyText(text: string, title: string) {
  try {
    await navigator.clipboard.writeText(text)
    window.$toast?.({ title, type: 'success' })
  } catch {
    window.$toast?.({ title: '复制失败，请手动复制', type: 'error' })
  }
}

function copySinglePrompt(item: McpBlindSpotItem) {
  const projHint = item.project_names.length ? `（涉及项目：${item.project_names.join('、')}）` : ''
  const prompt = `团队近期在 AsyncTest 知识库中高频检索「${item.query}」共 ${item.count} 次均未命中${projHint}。请结合代码/需求文档帮我整理一篇结构清晰的 Markdown 业务规则文档，并通过 MCP kb_upsert 录入对应项目知识库。`
  void copyText(prompt, '已复制单条补文档 Prompt')
}

function copyBatchPrompt() {
  if (!data.value?.items.length) return
  const lines = [
    `以下是团队近 ${days.value} 天在 AsyncTest 知识库中高频零命中的 Top 10 知识盲区，请协助梳理需要补充的知识文档清单与目录归属：`,
    '',
    ...data.value.items.slice(0, 10).map((it, i) => {
      const proj = it.project_names.length ? ` [${it.project_names.join('/')}]` : ''
      return `${i + 1}. 「${it.query}」— 零命中 ${it.count} 次（${it.user_count} 人）${proj}`
    }),
  ]
  void copyText(lines.join('\n'), '已复制 Top 10 补齐计划 Prompt')
}
</script>

<style scoped lang="scss">
.vb-bs-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.vb-bs-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}

.vb-bs-pills {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.vb-bs-pill {
  padding: 4px 10px;
  border-radius: 999px;
  border: 1px solid var(--vb-border, #e2e8f0);
  background: var(--vb-surface, #fff);
  color: var(--vb-ink-muted, #64748b);
  font-size: 12px;
  cursor: pointer;
  &.active {
    border-color: var(--vb-accent, #10b981);
    background: rgba(16, 185, 129, 0.1);
    color: #059669;
    font-weight: 600;
  }
}

.vb-bs-summary {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  color: var(--vb-ink-muted, #64748b);
}

.vb-bs-err {
  margin: 0;
  padding: 8px 10px;
  border-radius: 8px;
  background: rgba(239, 68, 68, 0.08);
  color: #dc2626;
  font-size: 12.5px;
}

.vb-bs-empty {
  padding: 28px 12px;
  text-align: center;
  color: var(--vb-ink-muted, #64748b);
  font-size: 13px;
}

.vb-bs-table-wrap {
  max-height: 360px;
  overflow-y: auto;
  border: 1px solid var(--vb-border, #e2e8f0);
  border-radius: 10px;
}

.vb-bs-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 12.5px;

  th,
  td {
    padding: 8px 10px;
    border-bottom: 1px solid var(--vb-border, #e2e8f0);
    text-align: left;
  }
  th {
    background: var(--vb-surface-2, #f8fafc);
    color: var(--vb-ink-muted, #64748b);
    font-weight: 600;
    font-size: 11.5px;
  }
  tr:last-child td {
    border-bottom: none;
  }
}

.vb-bs-q {
  font-weight: 500;
  color: var(--vb-ink, #0f172a);
  max-width: 280px;
  word-break: break-word;
}

.vb-muted {
  color: var(--vb-ink-muted, #64748b);
}
</style>
