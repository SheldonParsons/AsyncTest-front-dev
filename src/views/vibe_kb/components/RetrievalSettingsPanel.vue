<template>
  <div class="vb-ret-page">
    <div v-if="!isAdmin" class="vb-ret-locked">
      <Info :size="20" :stroke-width="2" />
      <h2>无权访问向量与模型管理</h2>
      <p>向量索引状态、同步与全局检索模型配置仅限授权管理员账号访问。</p>
    </div>

    <div v-else class="vb-ret-container">
      <!-- Section 1: Read-only Project Vector Index Status & Manual Sync (Visible to ALL members) -->
      <section class="vb-dark-hero">
        <div class="vb-dark-hero-top">
          <div>
            <span class="vb-dark-eyebrow">VECTOR INDEX &amp; RETRIEVAL HEALTH</span>
            <h1 class="vb-dark-title">项目向量索引与检索状态</h1>
            <p class="vb-dark-sub">
              实时观测当前项目的文档分块向量覆盖度，按内容哈希增量补齐缺失向量（不重复编码未变动分块）。
            </p>
          </div>
          <div class="vb-dark-actions">
            <button
              type="button"
              class="vb-dark-ghost-btn"
              :disabled="loadingStatus"
              @click="loadStatus(false)"
            >
              <RefreshCw :size="14" :stroke-width="2" :class="{ 'vb-spin': loadingStatus }" />
              <span>刷新状态</span>
            </button>
            <button
              type="button"
              class="vb-dark-ghost-btn is-accent"
              :disabled="syncingAll || syncing || (effectiveGlobalSummary !== null && !effectiveGlobalSummary.embedding_enabled)"
              @click="handleSyncAllProjects"
            >
              <LoaderCircle v-if="syncingAll" :size="14" :stroke-width="2" class="vb-spin" />
              <Layers v-else :size="14" :stroke-width="2" />
              <span>{{ syncingAll ? '入队中…' : '补齐全部项目' }}</span>
            </button>
            <button
              type="button"
              class="vb-btn vb-btn--primary vb-btn--pill"
              :disabled="syncing || !projectId || (embStatus !== null && !embStatus.embedding.enabled)"
              @click="handleSyncEmbeddings"
            >
              <LoaderCircle v-if="syncing" :size="14" :stroke-width="2" class="vb-spin" />
              <Zap v-else :size="14" :stroke-width="2" />
              <span>{{ syncing ? '同步向量中…' : '同步当前项目' }}</span>
            </button>
          </div>
        </div>

        <!-- Global Summary Bar -->
        <div v-if="effectiveGlobalSummary" class="vb-global-bar">
          <div class="vb-global-bar-left">
            <Layers :size="13" :stroke-width="2" />
            <span>
              全库总览（所有项目，不限当前账号成员范围）：<strong>{{ effectiveGlobalSummary.total_projects }}</strong> 个活跃项目 ·
              全库向量覆盖率 <strong class="vb-mono">{{ effectiveGlobalSummary.coverage_pct }}%</strong>
              （唯一分块 {{ effectiveGlobalSummary.embedded_unique_chunks }}/{{ effectiveGlobalSummary.unique_chunks }}）
            </span>
          </div>
          <div class="vb-global-bar-right">
            <span
              v-if="effectiveGlobalSummary.bg_worker_busy || effectiveGlobalSummary.bg_worker_pending_count > 0"
              class="vb-global-pill is-running"
            >
              <LoaderCircle :size="12" :stroke-width="2" class="vb-spin" />
              <span>后台补齐队列运行中（待处理 {{ effectiveGlobalSummary.bg_worker_pending_count }}）</span>
            </span>
            <span
              v-else-if="effectiveGlobalSummary.embedding_enabled && effectiveGlobalSummary.missing_unique_chunks === 0"
              class="vb-global-pill is-done"
            >
              <CircleCheck :size="12" :stroke-width="2" />
              <span>全库已 100% 同步</span>
            </span>
            <span
              v-else-if="effectiveGlobalSummary.embedding_enabled"
              class="vb-global-pill is-warn"
            >
              <span>{{ effectiveGlobalSummary.projects_missing }} 个项目待补齐 · 缺 {{ effectiveGlobalSummary.missing_unique_chunks }} 唯一分块</span>
            </span>
          </div>
        </div>

        <!-- KPI Metrics Grid -->
        <div v-if="embStatus" class="vb-kpi-grid">
          <div class="vb-kpi-card">
            <span class="vb-kpi-label">向量覆盖率</span>
            <div class="vb-kpi-val-row">
              <strong class="vb-kpi-val vb-mono">{{ embStatus.coverage_pct }}%</strong>
              <span class="vb-kpi-pill" :class="embStatus.missing_chunks === 0 && embStatus.embedding.enabled ? 'is-emerald' : 'is-warn'">
                {{ !embStatus.embedding.enabled ? '纯词法模式' : (embStatus.missing_chunks === 0 ? '已全量同步' : `缺 ${embStatus.missing_chunks} 块`) }}
              </span>
            </div>
            <div class="vb-progress-track">
              <div
                class="vb-progress-fill"
                :class="{ 'is-complete': embStatus.coverage_pct >= 100 }"
                :style="{ width: `${Math.min(100, Math.max(0, embStatus.coverage_pct))}%` }"
              />
            </div>
          </div>

          <div class="vb-kpi-card">
            <span class="vb-kpi-label">活跃文档 / 检索分块</span>
            <div class="vb-kpi-val-row">
              <strong class="vb-kpi-val vb-mono">{{ embStatus.active_docs }}</strong>
              <span class="vb-kpi-unit">篇 · {{ embStatus.embedded_chunks }}/{{ embStatus.total_chunks }} chunks</span>
            </div>
            <span class="vb-kpi-foot">唯一哈希分块 {{ embStatus.unique_chunks }} · 后台队列 {{ embStatus.bg_worker_busy || embStatus.bg_worker_pending ? '运行中' : '空闲' }}</span>
          </div>

          <div class="vb-kpi-card">
            <span class="vb-kpi-label">当前 Embedding 模型</span>
            <div class="vb-kpi-val-row">
              <strong class="vb-kpi-model vb-mono">{{ embStatus.embedding.enabled ? embStatus.embedding.model : '未启用' }}</strong>
            </div>
            <span class="vb-kpi-foot">
              <template v-if="embStatus.embedding.enabled">
                {{ embStatus.embedding.protocol }} · 维度 {{ embStatus.embedding.dim || '自动' }}
              </template>
              <template v-else>当前仅使用全项目 BM25 + 精确检索</template>
            </span>
          </div>

          <div class="vb-kpi-card">
            <span class="vb-kpi-label">当前 Rerank 精排模型</span>
            <div class="vb-kpi-val-row">
              <strong class="vb-kpi-model vb-mono">{{ embStatus.rerank.enabled ? embStatus.rerank.model : '未启用' }}</strong>
            </div>
            <span class="vb-kpi-foot">
              <template v-if="embStatus.rerank.enabled">{{ embStatus.rerank.protocol }} · Cross-Encoder 已生效</template>
              <template v-else>未开启二阶段精排</template>
            </span>
          </div>
        </div>

        <div v-if="syncResultBanner" class="vb-sync-toast">
          <CircleCheck :size="15" :stroke-width="2" />
          <span>{{ syncResultBanner }}</span>
        </div>

        <div v-if="statusUnavailable" class="vb-sync-toast is-info">
          <Info :size="15" :stroke-width="2" />
          <span>当前连接的后端尚未重启加载新版状态接口（<code>/embedding-status</code>），仍可直接使用右上角「立即同步补齐向量」或下方管理员模型配置。</span>
        </div>

        <div v-else-if="statusError" class="vb-sync-toast is-err">
          <CircleAlert :size="15" :stroke-width="2" />
          <span>{{ statusError }}</span>
        </div>
      </section>

      <!-- Section 2: Global Retrieval Model Config (Admin Only) -->
      <section v-if="isAdmin" class="vb-admin-section">
        <div class="vb-section-head">
          <div>
            <h2 class="vb-section-title">全局检索模型配置（管理员）</h2>
            <p class="vb-section-sub">
              直接对接 <code>/vibe-kb/admin/retrieval-config/&lt;embedding|rerank&gt;</code>，支持在线探测连通性与实测向量维度，保存后即时清缓存生效。
            </p>
          </div>
          <button type="button" class="vb-btn vb-btn--sm" :disabled="loadingAdmin" @click="loadAdminConfigs">
            <RefreshCw :size="13" :stroke-width="2" :class="{ 'vb-spin': loadingAdmin }" />
            <span>重新读取</span>
          </button>
        </div>

        <div class="vb-model-grid">
          <!-- Embedding Config Card -->
          <article class="vb-model-card">
            <header class="vb-model-card-head">
              <div class="vb-model-title-group">
                <div class="vb-model-ico is-blue"><Database :size="16" :stroke-width="2" /></div>
                <div>
                  <h3>Embedding 向量模型</h3>
                  <p>用于混合检索语义向量召回与增量向量缓存</p>
                </div>
              </div>
              <VibeSwitch v-model="embForm.enabled" tone="emerald" aria-label="启用 Embedding 模型" />
            </header>

            <div class="vb-form-grid">
              <VibeSelect
                v-model="embForm.protocol"
                label="接口协议"
                :options="embProtocolOptions"
                @change="applyEmbPreset"
              />
              <VibeInput
                v-model="embForm.model"
                label="模型名称"
                placeholder="如 text-embedding-v4 / bge-m3"
                mono
              />
              <div class="vb-span-2">
                <VibeInput
                  v-model="embForm.endpoint"
                  label="Endpoint URL"
                  placeholder="https://dashscope.aliyuncs.com/compatible-mode/v1/embeddings"
                  mono
                />
              </div>
              <div class="vb-span-2">
                <VibeInput
                  v-model="embForm.api_key"
                  type="password"
                  label="API Key"
                  :placeholder="embHasKey ? '已配置密钥；留空则保持不变，输入新值将覆盖' : '请输入 Bearer API Key'"
                  :hint="embHasKey ? '服务端安全保存，不回显明文。' : '当前尚未配置 API Key。'"
                  mono
                >
                  <template #labelRight>
                    <label v-if="embHasKey" class="vb-clear-key-chk">
                      <input v-model="embForm.clear_api_key" type="checkbox" />
                      <span>保存时清空密钥</span>
                    </label>
                  </template>
                </VibeInput>
              </div>
              <VibeInput
                v-model="embForm.dim"
                type="number"
                label="向量维度 (dim)"
                :min="0"
                :max="8192"
                hint="填 0 表示按模型默认维度；可点击下方探测自动获取"
                mono
              />
              <VibeInput
                v-model="embForm.batch_size"
                type="number"
                label="单批编码数量 (1-64)"
                :min="1"
                :max="64"
                mono
              />
              <VibeInput
                v-model="embForm.timeout_s"
                type="number"
                label="请求超时（秒）"
                :min="1"
                :max="120"
                mono
              />
              <VibeInput
                v-if="embForm.protocol === 'dashscope'"
                v-model="embForm.output_type"
                label="DashScope output_type（可选）"
                placeholder="默认留空，如 dense"
                mono
              />
              <div v-else class="vb-span-2">
                <VibeInput
                  v-model="embForm.query_instruct"
                  label="查询指令 query_instruct（可选）"
                  placeholder="仅对 query 侧生效，不填则直传原文"
                />
              </div>
            </div>

            <div v-if="embFeedback" class="vb-feedback" :class="embFeedback.ok ? 'is-ok' : 'is-err'">
              <CircleCheck v-if="embFeedback.ok" :size="14" :stroke-width="2" />
              <CircleAlert v-else :size="14" :stroke-width="2" />
              <span>{{ embFeedback.text }}</span>
              <button
                v-if="embFeedback.detectedDim && embFeedback.detectedDim !== Number(embForm.dim)"
                type="button"
                class="vb-inline-apply"
                @click="embForm.dim = embFeedback.detectedDim"
              >
                回填维度 {{ embFeedback.detectedDim }}
              </button>
            </div>

            <footer class="vb-model-card-foot">
              <button
                type="button"
                class="vb-btn vb-btn--sm"
                :disabled="testingRole === 'embedding' || savingRole === 'embedding'"
                @click="handleTest('embedding')"
              >
                <LoaderCircle v-if="testingRole === 'embedding'" :size="13" :stroke-width="2" class="vb-spin" />
                <Activity v-else :size="13" :stroke-width="2" />
                <span>测试连通性与探测维度</span>
              </button>
              <button
                type="button"
                class="vb-btn vb-btn--primary vb-btn--sm"
                :disabled="savingRole === 'embedding'"
                @click="handleSave('embedding')"
              >
                <Save :size="13" :stroke-width="2" />
                <span>{{ savingRole === 'embedding' ? '保存中…' : '保存 Embedding 配置' }}</span>
              </button>
            </footer>
          </article>

          <!-- Rerank Config Card -->
          <article class="vb-model-card">
            <header class="vb-model-card-head">
              <div class="vb-model-title-group">
                <div class="vb-model-ico is-emerald"><SlidersHorizontal :size="16" :stroke-width="2" /></div>
                <div>
                  <h3>Rerank 精排模型</h3>
                  <p>对 Top-30 多路召回候选执行 Cross-Encoder 重排</p>
                </div>
              </div>
              <VibeSwitch v-model="rrForm.enabled" tone="emerald" aria-label="启用 Rerank 模型" />
            </header>

            <div class="vb-form-grid">
              <VibeSelect
                v-model="rrForm.protocol"
                label="接口协议"
                :options="rrProtocolOptions"
                @change="applyRrPreset"
              />
              <VibeInput
                v-model="rrForm.model"
                label="模型名称"
                placeholder="如 qwen3-rerank / bge-reranker-v2-m3"
                mono
              />
              <div class="vb-span-2">
                <VibeInput
                  v-model="rrForm.endpoint"
                  label="Endpoint URL"
                  placeholder="https://dashscope.aliyuncs.com/compatible-api/v1/reranks"
                  mono
                />
              </div>
              <div class="vb-span-2">
                <VibeInput
                  v-model="rrForm.api_key"
                  type="password"
                  label="API Key"
                  :placeholder="rrHasKey ? '已配置密钥；留空则保持不变，输入新值将覆盖' : '请输入 Bearer API Key'"
                  :hint="rrHasKey ? '服务端安全保存，不回显明文。' : '当前尚未配置 API Key。'"
                  mono
                >
                  <template #labelRight>
                    <label v-if="rrHasKey" class="vb-clear-key-chk">
                      <input v-model="rrForm.clear_api_key" type="checkbox" />
                      <span>保存时清空密钥</span>
                    </label>
                  </template>
                </VibeInput>
              </div>
              <VibeInput
                v-model="rrForm.timeout_s"
                type="number"
                label="请求超时（秒）"
                :min="1"
                :max="120"
                hint="在线检索精排内部会做严格交互超时保护（最长 6 秒）"
                mono
              />
            </div>

            <div v-if="rrFeedback" class="vb-feedback" :class="rrFeedback.ok ? 'is-ok' : 'is-err'">
              <CircleCheck v-if="rrFeedback.ok" :size="14" :stroke-width="2" />
              <CircleAlert v-else :size="14" :stroke-width="2" />
              <span>{{ rrFeedback.text }}</span>
            </div>

            <footer class="vb-model-card-foot">
              <button
                type="button"
                class="vb-btn vb-btn--sm"
                :disabled="testingRole === 'rerank' || savingRole === 'rerank'"
                @click="handleTest('rerank')"
              >
                <LoaderCircle v-if="testingRole === 'rerank'" :size="13" :stroke-width="2" class="vb-spin" />
                <Activity v-else :size="13" :stroke-width="2" />
                <span>测试精排连通性</span>
              </button>
              <button
                type="button"
                class="vb-btn vb-btn--primary vb-btn--sm"
                :disabled="savingRole === 'rerank'"
                @click="handleSave('rerank')"
              >
                <Save :size="13" :stroke-width="2" />
                <span>{{ savingRole === 'rerank' ? '保存中…' : '保存 Rerank 配置' }}</span>
              </button>
            </footer>
          </article>
        </div>
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import {
  Activity,
  CircleAlert,
  CircleCheck,
  Database,
  Info,
  Layers,
  LoaderCircle,
  RefreshCw,
  Save,
  SlidersHorizontal,
  Zap,
} from '@/components/icons/lucide'
import VibeInput from './VibeInput.vue'
import VibeSelect, { type VibeSelectOption } from './VibeSelect.vue'
import VibeSwitch from './VibeSwitch.vue'
import {
  fetchGlobalEmbeddingSummary,
  fetchProjectEmbeddingStatus,
  fetchRetrievalConfig,
  HarnessRequestError,
  syncAllProjectsEmbeddings,
  syncProjectEmbeddings,
  testRetrievalConfig,
  updateRetrievalConfig,
  type KbEmbeddingStatus,
  type KbGlobalEmbeddingSummary,
  type RetrievalModelRole,
} from '../api'

const props = defineProps<{
  projectId: number
  isAdmin: boolean
}>()

const emit = defineEmits<{
  statusUpdated: [status: KbEmbeddingStatus]
}>()

const loadingStatus = ref(false)
const syncing = ref(false)
const syncingAll = ref(false)
const embStatus = ref<KbEmbeddingStatus | null>(null)
const globalSummary = ref<KbGlobalEmbeddingSummary | null>(null)
const statusUnavailable = ref(false)
const statusError = ref('')
const syncResultBanner = ref('')
let pollTimer: number | null = null

const effectiveGlobalSummary = computed<KbGlobalEmbeddingSummary | null>(
  () => embStatus.value?.global_summary || globalSummary.value,
)

const loadingAdmin = ref(false)
const savingRole = ref<RetrievalModelRole | null>(null)
const testingRole = ref<RetrievalModelRole | null>(null)

const embHasKey = ref(false)
const rrHasKey = ref(false)

const embFeedback = ref<{ ok: boolean; text: string; detectedDim?: number } | null>(null)
const rrFeedback = ref<{ ok: boolean; text: string } | null>(null)

const embForm = reactive({
  enabled: false,
  protocol: 'openai-compatible',
  endpoint: '',
  api_key: '',
  clear_api_key: false,
  model: '',
  dim: 1024,
  batch_size: 16,
  timeout_s: 15,
  query_instruct: '',
  output_type: '',
})

const rrForm = reactive({
  enabled: false,
  protocol: 'openai-compatible',
  endpoint: '',
  api_key: '',
  clear_api_key: false,
  model: '',
  timeout_s: 15,
})

const embProtocolOptions = computed<VibeSelectOption<string>[]>(() => {
  const base: VibeSelectOption<string>[] = [
    { value: 'openai-compatible', label: 'OpenAI-compatible', sublabel: '兼容 OpenAI / DashScope 兼容模式 / 内网 vLLM' },
    { value: 'dashscope', label: 'DashScope 原生', sublabel: '阿里云灵积 /services/embeddings/text-embedding' },
    { value: 'dashscope-embedding.v1', label: 'DashScope Embedding v1', sublabel: '阿里云灵积原生协议（兼容旧版迁移）' },
  ]
  if (embForm.protocol && !base.some((o) => o.value === embForm.protocol)) {
    base.unshift({ value: embForm.protocol, label: embForm.protocol, sublabel: '当前服务端自定义协议' })
  }
  return base
})

const rrProtocolOptions = computed<VibeSelectOption<string>[]>(() => {
  const base: VibeSelectOption<string>[] = [
    { value: 'openai-compatible', label: 'OpenAI / Cohere 兼容', sublabel: '兼容 DashScope compatible-api / vLLM / Cohere' },
    { value: 'dashscope-rerank.v1', label: 'DashScope Rerank v1', sublabel: '阿里云灵积兼容精排（兼容旧版迁移）' },
    { value: 'dashscope-native-rerank', label: 'DashScope 原生 Rerank', sublabel: '/services/rerank/text-rerank' },
  ]
  if (rrForm.protocol && !base.some((o) => o.value === rrForm.protocol)) {
    base.unshift({ value: rrForm.protocol, label: rrForm.protocol, sublabel: '当前服务端自定义协议' })
  }
  return base
})

function applyEmbPreset(proto: string) {
  if (!embForm.endpoint) {
    if (proto === 'dashscope') {
      embForm.endpoint = 'https://dashscope.aliyuncs.com/api/v1/services/embeddings/text-embedding/text-embedding'
      if (!embForm.model) embForm.model = 'text-embedding-v4'
    } else {
      embForm.endpoint = 'https://dashscope.aliyuncs.com/compatible-mode/v1/embeddings'
      if (!embForm.model) embForm.model = 'text-embedding-v4'
    }
  }
}

function applyRrPreset(proto: string) {
  if (!rrForm.endpoint) {
    if (proto === 'dashscope-native-rerank') {
      rrForm.endpoint = 'https://dashscope.aliyuncs.com/api/v1/services/rerank/text-rerank/text-rerank'
      if (!rrForm.model) rrForm.model = 'gte-rerank-v2'
    } else {
      rrForm.endpoint = 'https://dashscope.aliyuncs.com/compatible-api/v1/reranks'
      if (!rrForm.model) rrForm.model = 'qwen3-rerank'
    }
  }
}

function stopPolling() {
  if (pollTimer !== null) {
    window.clearTimeout(pollTimer)
    pollTimer = null
  }
}

function schedulePollIfBusy(st: KbEmbeddingStatus | null, gs: KbGlobalEmbeddingSummary | null = null) {
  stopPolling()
  if (!props.isAdmin) return
  const summary = st?.global_summary || gs
  const busy = Boolean(
    st?.bg_worker_busy
    || st?.bg_worker_pending
    || summary?.bg_worker_busy
    || (summary?.bg_worker_pending_count || 0) > 0,
  )
  if (busy) {
    pollTimer = window.setTimeout(() => {
      void loadStatus(true)
    }, 2500)
  }
}

async function loadStatus(silent = false) {
  if (!props.isAdmin) return
  if (!silent) loadingStatus.value = true
  statusError.value = ''
  statusUnavailable.value = false
  try {
    if (props.projectId) {
      const st = await fetchProjectEmbeddingStatus(props.projectId)
      embStatus.value = st
      if (st.global_summary) globalSummary.value = st.global_summary
      emit('statusUpdated', st)
      schedulePollIfBusy(st, st.global_summary || null)
    } else {
      embStatus.value = null
      const res = await fetchGlobalEmbeddingSummary()
      globalSummary.value = res.global_summary
      schedulePollIfBusy(null, res.global_summary)
    }
  } catch (err: any) {
    stopPolling()
    if (!silent) embStatus.value = null
    if (err instanceof HarnessRequestError && err.status === 404) {
      statusUnavailable.value = true
    } else if (!silent) {
      statusError.value = err?.message || '读取项目向量状态失败'
    }
  } finally {
    if (!silent) loadingStatus.value = false
  }
}

async function handleSyncAllProjects() {
  if (!props.isAdmin) return
  syncingAll.value = true
  statusError.value = ''
  syncResultBanner.value = ''
  try {
    const res = await syncAllProjectsEmbeddings(props.projectId || undefined)
    if (res.global_summary) globalSummary.value = res.global_summary
    if (res.status) {
      embStatus.value = res.status
      emit('statusUpdated', res.status)
      schedulePollIfBusy(res.status, res.global_summary)
    } else {
      schedulePollIfBusy(null, res.global_summary)
    }
    if (res.skipped_disabled) {
      syncResultBanner.value = '当前全局 Embedding 模型尚未启用，已跳过全库补齐。'
    } else if (res.queued_count === 0) {
      syncResultBanner.value = '全库所有活跃项目均已 100% 完成向量同步，无需补齐。'
    } else {
      syncResultBanner.value = `已将 ${res.queued_count} 个缺向量项目排入后台补齐队列，页面将自动刷新进度。`
    }
    window.$toast?.({ title: res.queued_count > 0 ? `已排入 ${res.queued_count} 个项目后台补齐` : '全库向量已就绪', type: 'success' })
  } catch (err: any) {
    statusError.value = err?.message || '触发全库向量补齐失败'
  } finally {
    syncingAll.value = false
  }
}

async function handleSyncEmbeddings() {
  if (!props.isAdmin || !props.projectId) return
  syncing.value = true
  statusError.value = ''
  syncResultBanner.value = ''
  try {
    const res = await syncProjectEmbeddings(props.projectId)
    if (res.status) {
      embStatus.value = res.status
      emit('statusUpdated', res.status)
    } else {
      await loadStatus()
    }
    if (res.skipped) {
      syncResultBanner.value = '当前全局 Embedding 模型尚未启用，已跳过向量编码。'
    } else {
      syncResultBanner.value = `向量同步完成：新增编码 ${res.encoded} 个分块，命中缓存复用 ${res.reused} 个分块。`
    }
    window.$toast?.({ title: '项目向量同步完成', type: 'success' })
  } catch (err: any) {
    statusError.value = err?.message || '触发向量同步失败'
  } finally {
    syncing.value = false
  }
}

async function loadAdminConfigs() {
  if (!props.isAdmin) return
  loadingAdmin.value = true
  try {
    const [emb, rr] = await Promise.all([
      fetchRetrievalConfig('embedding'),
      fetchRetrievalConfig('rerank'),
    ])
    embForm.enabled = emb.enabled
    embForm.protocol = emb.protocol || 'openai-compatible'
    embForm.endpoint = emb.endpoint || ''
    embForm.api_key = ''
    embForm.clear_api_key = false
    embForm.model = emb.model || ''
    embForm.dim = emb.dim || 0
    embForm.batch_size = emb.batch_size || 16
    embForm.timeout_s = emb.timeout_s || 15
    embForm.query_instruct = String(emb.options?.query_instruct || '')
    embForm.output_type = String(emb.options?.output_type || '')
    embHasKey.value = emb.has_api_key

    rrForm.enabled = rr.enabled
    rrForm.protocol = rr.protocol || 'openai-compatible'
    rrForm.endpoint = rr.endpoint || ''
    rrForm.api_key = ''
    rrForm.clear_api_key = false
    rrForm.model = rr.model || ''
    rrForm.timeout_s = rr.timeout_s || 15
    rrHasKey.value = rr.has_api_key
  } catch (err: any) {
    embFeedback.value = { ok: false, text: err?.message || '读取全局模型配置失败' }
  } finally {
    loadingAdmin.value = false
  }
}

function buildRolePayload(role: RetrievalModelRole) {
  if (role === 'embedding') {
    const options: Record<string, any> = {}
    if (embForm.query_instruct.trim()) options.query_instruct = embForm.query_instruct.trim()
    if (embForm.output_type.trim()) options.output_type = embForm.output_type.trim()
    return {
      enabled: embForm.enabled,
      protocol: embForm.protocol,
      endpoint: embForm.endpoint.trim(),
      api_key: embForm.api_key.trim() || undefined,
      clear_api_key: embForm.clear_api_key || undefined,
      model: embForm.model.trim(),
      dim: Number(embForm.dim) || 0,
      batch_size: Math.max(1, Math.min(64, Number(embForm.batch_size) || 16)),
      timeout_s: Math.max(1, Math.min(120, Number(embForm.timeout_s) || 15)),
      options,
    }
  }
  return {
    enabled: rrForm.enabled,
    protocol: rrForm.protocol,
    endpoint: rrForm.endpoint.trim(),
    api_key: rrForm.api_key.trim() || undefined,
    clear_api_key: rrForm.clear_api_key || undefined,
    model: rrForm.model.trim(),
    timeout_s: Math.max(1, Math.min(120, Number(rrForm.timeout_s) || 15)),
  }
}

async function handleTest(role: RetrievalModelRole) {
  testingRole.value = role
  if (role === 'embedding') embFeedback.value = null
  else rrFeedback.value = null
  try {
    const res = await testRetrievalConfig(role, buildRolePayload(role))
    if (role === 'embedding') {
      embFeedback.value = { ok: true, text: res.message, detectedDim: res.detected_dim }
    } else {
      rrFeedback.value = { ok: true, text: res.message }
    }
  } catch (err: any) {
    const fb = { ok: false, text: err?.message || '连通性测试失败' }
    if (role === 'embedding') embFeedback.value = fb
    else rrFeedback.value = fb
  } finally {
    testingRole.value = null
  }
}

async function handleSave(role: RetrievalModelRole) {
  savingRole.value = role
  try {
    const updated = await updateRetrievalConfig(role, buildRolePayload(role))
    if (role === 'embedding') {
      embHasKey.value = updated.has_api_key
      embForm.api_key = ''
      embForm.clear_api_key = false
      const queued = Number(updated.auto_queued_count || 0)
      embFeedback.value = {
        ok: true,
        text: queued > 0
          ? `Embedding 配置已保存，已自动将 ${queued} 个缺向量项目排入后台补齐队列。`
          : 'Embedding 全局配置已保存并清除查询缓存。',
      }
      if (queued > 0) {
        syncResultBanner.value = `检测到 Embedding 模型变更/启用，已自动将全库 ${queued} 个缺向量项目排入后台队列补齐。`
      }
    } else {
      rrHasKey.value = updated.has_api_key
      rrForm.api_key = ''
      rrForm.clear_api_key = false
      rrFeedback.value = { ok: true, text: 'Rerank 全局配置已保存并清除精排缓存。' }
    }
    window.$toast?.({ title: `${role === 'embedding' ? 'Embedding' : 'Rerank'} 配置已保存`, type: 'success' })
    await loadStatus()
  } catch (err: any) {
    const fb = { ok: false, text: err?.message || '保存配置失败' }
    if (role === 'embedding') embFeedback.value = fb
    else rrFeedback.value = fb
  } finally {
    savingRole.value = null
  }
}

watch(
  () => props.projectId,
  () => {
    syncResultBanner.value = ''
    void loadStatus()
  },
  { immediate: true },
)

watch(
  () => props.isAdmin,
  (val) => {
    if (val) void loadAdminConfigs()
  },
)

onMounted(() => {
  if (props.isAdmin) void loadAdminConfigs()
})

onBeforeUnmount(() => {
  stopPolling()
})
</script>

<style scoped lang="scss">
.vb-ret-page {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  background: #f5f5f7;
  padding: 24px 28px 56px;
}

.vb-ret-container {
  max-width: 1100px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.vb-dark-hero {
  background: #1d1d1f;
  color: #ffffff;
  border-radius: 16px;
  padding: 24px 26px;
  box-shadow: 3px 5px 30px 0px rgba(0, 0, 0, 0.14);
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.vb-dark-hero-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
}

.vb-dark-eyebrow {
  display: inline-block;
  font-size: 10.5px;
  font-weight: 700;
  letter-spacing: 0.1em;
  color: #2997ff;
  margin-bottom: 5px;
}

.vb-dark-title {
  margin: 0;
  font-family: "SF Pro Display", -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif;
  font-size: 24px;
  font-weight: 600;
  letter-spacing: -0.24px;
  line-height: 1.15;
  color: #ffffff;
}

.vb-dark-sub {
  margin: 6px 0 0;
  font-size: 13px;
  color: rgba(255, 255, 255, 0.65);
}

.vb-dark-actions {
  display: flex;
  align-items: center;
  gap: 10px;
}

.vb-dark-ghost-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 34px;
  padding: 0 13px;
  border-radius: 980px;
  border: 1px solid rgba(255, 255, 255, 0.18);
  background: rgba(255, 255, 255, 0.08);
  color: #ffffff;
  font-size: 12.5px;
  cursor: pointer;

  &:hover:not(:disabled) {
    background: rgba(255, 255, 255, 0.15);
  }

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }

  &.is-accent {
    border-color: rgba(41, 151, 255, 0.42);
    background: rgba(0, 113, 227, 0.18);
    color: #93c5fd;

    &:hover:not(:disabled) {
      background: rgba(0, 113, 227, 0.28);
      color: #ffffff;
    }
  }
}

.vb-global-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px;
  padding: 10px 14px;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.05);
  border: 1px solid rgba(255, 255, 255, 0.08);
  font-size: 12.5px;
  color: rgba(255, 255, 255, 0.78);
}

.vb-global-bar-left {
  display: inline-flex;
  align-items: center;
  gap: 7px;

  strong {
    color: #ffffff;
    font-weight: 600;
  }
}

.vb-global-bar-right {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.vb-global-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 10px;
  border-radius: 980px;
  font-size: 11.5px;
  font-weight: 600;

  &.is-done {
    background: rgba(16, 185, 129, 0.18);
    color: #34d399;
  }

  &.is-warn {
    background: rgba(245, 158, 11, 0.18);
    color: #fbbf24;
  }

  &.is-running {
    background: rgba(41, 151, 255, 0.2);
    color: #60a5fa;
  }
}

.vb-kpi-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 12px;
}

.vb-kpi-card {
  background: #272729;
  border-radius: 12px;
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 7px;
}

.vb-kpi-label {
  font-size: 11.5px;
  color: rgba(255, 255, 255, 0.56);
}

.vb-kpi-val-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}

.vb-kpi-val {
  font-size: 24px;
  font-weight: 600;
  color: #ffffff;
  line-height: 1.1;
}

.vb-kpi-model {
  font-size: 15px;
  font-weight: 600;
  color: #ffffff;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.vb-kpi-unit {
  font-size: 11.5px;
  color: rgba(255, 255, 255, 0.62);
}

.vb-kpi-pill {
  font-size: 10.5px;
  font-weight: 600;
  padding: 2px 8px;
  border-radius: 980px;

  &.is-emerald {
    background: rgba(16, 185, 129, 0.22);
    color: #6ee7b7;
  }

  &.is-warn {
    background: rgba(245, 158, 11, 0.24);
    color: #fcd34d;
  }
}

.vb-kpi-foot {
  font-size: 11.5px;
  color: rgba(255, 255, 255, 0.5);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.vb-progress-track {
  height: 5px;
  border-radius: 980px;
  background: rgba(255, 255, 255, 0.12);
  overflow: hidden;
}

.vb-progress-fill {
  height: 100%;
  border-radius: 980px;
  background: #2997ff;
  transition: width 0.35s ease;

  &.is-complete {
    background: #10b981;
  }
}

.vb-sync-toast {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 14px;
  border-radius: 10px;
  background: rgba(16, 185, 129, 0.18);
  color: #a7f3d0;
  font-size: 12.5px;

  &.is-info {
    background: rgba(41, 151, 255, 0.16);
    color: #bae0ff;
  }

  &.is-err {
    background: rgba(217, 45, 32, 0.24);
    color: #fecaca;
  }
}

.vb-admin-section {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.vb-section-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 12px;
}

.vb-section-title {
  margin: 0;
  font-family: "SF Pro Display", -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif;
  font-size: 20px;
  font-weight: 600;
  letter-spacing: -0.2px;
  color: #1d1d1f;
}

.vb-section-sub {
  margin: 4px 0 0;
  font-size: 12.5px;
  color: rgba(0, 0, 0, 0.54);
}

.vb-model-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16px;
}

.vb-model-card {
  background: #ffffff;
  border-radius: 14px;
  padding: 20px;
  box-shadow: 0 2px 14px rgba(0, 0, 0, 0.04);
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.vb-model-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding-bottom: 12px;
  border-bottom: 1px solid rgba(0, 0, 0, 0.06);
}

.vb-model-title-group {
  display: flex;
  align-items: center;
  gap: 10px;

  h3 {
    margin: 0;
    font-size: 15px;
    font-weight: 600;
    color: #1d1d1f;
  }

  p {
    margin: 2px 0 0;
    font-size: 12px;
    color: rgba(0, 0, 0, 0.5);
  }
}

.vb-model-ico {
  width: 34px;
  height: 34px;
  border-radius: 9px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;

  &.is-blue {
    background: rgba(0, 113, 227, 0.1);
    color: #0071e3;
  }

  &.is-emerald {
    background: rgba(16, 185, 129, 0.12);
    color: #059669;
  }
}

.vb-form-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}

.vb-span-2 {
  grid-column: span 2;
}

.vb-clear-key-chk {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 11.5px;
  color: rgba(0, 0, 0, 0.56);
  cursor: pointer;
}

.vb-feedback {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 9px 12px;
  border-radius: 10px;
  font-size: 12.5px;

  &.is-ok {
    background: rgba(16, 185, 129, 0.11);
    color: #065f46;
  }

  &.is-err {
    background: rgba(217, 45, 32, 0.09);
    color: #b42318;
  }
}

.vb-inline-apply {
  margin-left: auto;
  border: 0;
  border-radius: 980px;
  padding: 3px 10px;
  background: #0071e3;
  color: #ffffff;
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
}

.vb-model-card-foot {
  margin-top: auto;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding-top: 12px;
  border-top: 1px solid rgba(0, 0, 0, 0.06);
}

.vb-ret-locked {
  max-width: 460px;
  margin: 88px auto;
  padding: 28px 24px;
  border-radius: 16px;
  background: #ffffff;
  text-align: center;
  color: #1d1d1f;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  box-shadow: 0 2px 12px rgba(0, 0, 0, 0.04);

  h2 {
    margin: 0;
    font-size: 16px;
    font-weight: 600;
  }

  p {
    margin: 0;
    font-size: 13px;
    color: rgba(0, 0, 0, 0.56);
    line-height: 1.5;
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

@media (max-width: 980px) {
  .vb-kpi-grid {
    grid-template-columns: repeat(2, 1fr);
  }

  .vb-model-grid {
    grid-template-columns: 1fr;
  }
}
</style>
