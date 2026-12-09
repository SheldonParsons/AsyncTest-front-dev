<template>
  <div class="vb-pg-page">
    <div class="vb-pg-container">
      <section class="vb-pg-hero">
        <div class="vb-pg-hero-head">
          <div>
            <span class="vb-pg-eyebrow">RETRIEVAL PLAYGROUND</span>
            <h1 class="vb-pg-title">混合检索调试台</h1>
            <p class="vb-pg-sub">
              验证当前项目的词法 BM25、精确子串、语义向量与 Cross-Encoder 精排召回效果，诊断降级与实体守卫行为。
            </p>
          </div>
          <div v-if="lastMeta" class="vb-pg-telemetry vb-mono">
            <span class="vb-tele-pill">模式：{{ lastMeta.modeUsed }}</span>
            <span class="vb-tele-pill">{{ lastMeta.latencyMs }} ms</span>
            <span class="vb-tele-pill is-emerald">命中 {{ hits.length }} 条</span>
          </div>
        </div>

        <form class="vb-pg-form" @submit.prevent="runDebugSearch">
          <div class="vb-pg-query-row">
            <VibeInput
              v-model="query"
              placeholder="输入自然语言问题、错误码（如 ERR_PAY_001）或业务规则关键词…"
              aria-label="检索测试问题"
              clearable
              @enter="runDebugSearch"
            >
              <template #prefix>
                <Search :size="15" :stroke-width="2" />
              </template>
            </VibeInput>
            <button
              type="submit"
              class="vb-btn vb-btn--primary vb-pg-submit"
              :disabled="loading || !projectId || !query.trim()"
            >
              <LoaderCircle v-if="loading" :size="14" :stroke-width="2" class="vb-spin" />
              <Zap v-else :size="14" :stroke-width="2" />
              <span>{{ loading ? '检索中…' : '运行检索' }}</span>
            </button>
          </div>

          <div class="vb-pg-filters">
            <VibeSelect
              v-model="mode"
              label="检索模式"
              :options="modeOptions"
              size="sm"
            />
            <VibeSelect
              v-model="limit"
              label="返回条数 (Top-K)"
              :options="limitOptions"
              size="sm"
            />
            <VibeInput
              v-model="pathPrefix"
              label="目录前缀过滤（可选）"
              placeholder="例如 billing/ 或 api/"
              mono
              clearable
              size="sm"
            />
          </div>
        </form>
      </section>

      <!-- Diagnostics Banners -->
      <div v-if="errorMsg" class="vb-alert is-error">
        <CircleAlert :size="15" :stroke-width="2" />
        <span>{{ errorMsg }}</span>
      </div>

      <div v-if="lastMeta?.degraded" class="vb-alert is-warn">
        <TriangleAlert :size="15" :stroke-width="2" />
        <span>
          <strong>检索已自动降级</strong>：<code>{{ lastMeta.degraded }}</code>（已无缝回退至词法召回，保障零失败返回）
        </span>
      </div>

      <div v-if="missingEntities.length" class="vb-alert is-blue">
        <ShieldAlert :size="15" :stroke-width="2" />
        <span>
          <strong>Hard Entity Guard 触发拒答</strong>：当前语料中未收录专有标识
          <code>{{ missingEntities.join('、') }}</code>，系统主动返回空结果以避免幻觉编造。
        </span>
      </div>

      <!-- Hit List -->
      <section v-if="hasSearched" class="vb-pg-results">
        <div v-if="!hits.length && !loading" class="vb-pg-empty">
          <Sparkles :size="26" :stroke-width="1.6" />
          <h3>未命中高相关片段</h3>
          <p>可以尝试切换「词法 BM25」或「精确子串」模式，或放宽目录前缀过滤条件。</p>
        </div>

        <article v-for="(hit, idx) in hits" :key="`${hit.path}-${hit.start_line}-${idx}`" class="vb-pg-card">
          <header class="vb-pg-card-head">
            <div class="vb-pg-card-left">
              <span class="vb-rank-pill vb-mono">#{{ idx + 1 }}</span>
              <h3 class="vb-pg-card-title">{{ hit.title }}</h3>
              <span class="vb-pg-card-path vb-mono">{{ hit.path }}</span>
              <span class="vb-pg-card-ln vb-mono">rev {{ hit.rev }} · L{{ hit.start_line }}-L{{ hit.end_line }}</span>
            </div>

            <div class="vb-pg-card-right">
              <span v-for="ch in hit.channels" :key="ch" class="vb-ch-badge" :class="`is-${ch}`">{{ ch }}</span>
              <span class="vb-score-badge vb-mono">score {{ hit.score.toFixed(4) }}</span>
            </div>
          </header>

          <div v-if="hit.heading_path?.length" class="vb-pg-crumb">
            <ListTree :size="12" :stroke-width="2" />
            <span>{{ hit.heading_path.join('  ›  ') }}</span>
          </div>

          <pre class="vb-pg-snippet vb-mono">{{ hit.content }}</pre>

          <footer class="vb-pg-card-foot">
            <span class="vb-pg-summary">{{ hit.summary }}</span>
            <div class="vb-pg-card-actions">
              <button type="button" class="vb-btn vb-btn--sm" @click="copyCitation(hit)">
                <Quote :size="12" :stroke-width="2" />
                <span>复制引用</span>
              </button>
              <button
                type="button"
                class="vb-btn vb-btn--primary vb-btn--sm"
                @click="emit('openHit', { path: hit.path, rev: hit.rev, start: hit.start_line, end: hit.end_line })"
              >
                <ArrowUpRight :size="13" :stroke-width="2" />
                <span>定位原文</span>
              </button>
            </div>
          </footer>
        </article>
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
import {
  ArrowUpRight,
  CircleAlert,
  ListTree,
  LoaderCircle,
  Quote,
  Search,
  ShieldAlert,
  Sparkles,
  TriangleAlert,
  Zap,
} from '@/components/icons/lucide'
import VibeInput from './VibeInput.vue'
import VibeSelect, { type VibeSelectOption } from './VibeSelect.vue'
import { buildKbShareLink, searchKb, type KbSearchHit } from '../api'

const props = defineProps<{
  projectId: number
}>()

const emit = defineEmits<{
  openHit: [payload: { path: string; rev: number; start: number; end: number }]
}>()

const query = ref('')
const mode = ref<'hybrid' | 'lexical' | 'exact'>('hybrid')
const limit = ref<number>(10)
const pathPrefix = ref('')
const loading = ref(false)
const hasSearched = ref(false)
const errorMsg = ref('')
const hits = ref<KbSearchHit[]>([])
const missingEntities = ref<string[]>([])
const lastMeta = ref<{ modeUsed: string; degraded: string | null; latencyMs: number } | null>(null)

const modeOptions: VibeSelectOption<'hybrid' | 'lexical' | 'exact'>[] = [
  { value: 'hybrid', label: '混合检索 (Hybrid)', sublabel: 'BM25 + 向量语义 + Cross-Encoder 精排' },
  { value: 'lexical', label: '纯词法 (Lexical)', sublabel: '全项目真 IDF Okapi BM25 + 精确加权' },
  { value: 'exact', label: '精确子串 (Exact)', sublabel: '大小写不敏感逐字子串匹配' },
]

const limitOptions: VibeSelectOption<number>[] = [
  { value: 5, label: 'Top 5', sublabel: '同 MCP 默认返回量' },
  { value: 10, label: 'Top 10' },
  { value: 15, label: 'Top 15' },
  { value: 20, label: 'Top 20' },
  { value: 30, label: 'Top 30（上限）' },
]

async function runDebugSearch() {
  const q = query.value.trim()
  if (!q || !props.projectId) return
  loading.value = true
  errorMsg.value = ''
  hasSearched.value = true
  const t0 = performance.now()
  try {
    const out = await searchKb(props.projectId, q, mode.value, limit.value, pathPrefix.value.trim())
    hits.value = out.results
    missingEntities.value = out.missing_entities
    lastMeta.value = {
      modeUsed: out.mode_used,
      degraded: out.degraded,
      latencyMs: Math.round((performance.now() - t0) * 10) / 10,
    }
  } catch (err: any) {
    errorMsg.value = err?.message || '检索调试失败'
  } finally {
    loading.value = false
  }
}

async function copyCitation(hit: KbSearchHit) {
  const link = buildKbShareLink(
    { path: hit.path, rev: hit.rev, raw_url: hit.raw_url },
    props.projectId,
    { start: hit.start_line, end: hit.end_line },
  )
  const sec = hit.heading_path?.length ? ` §${hit.heading_path[hit.heading_path.length - 1]}` : ''
  const loc = hit.end_line > hit.start_line ? `L${hit.start_line}-L${hit.end_line}` : `L${hit.start_line}`
  const cite = `[${hit.title || hit.path}${sec} (${loc})](${link})`
  try {
    await navigator.clipboard.writeText(cite)
    window.$toast?.({ title: 'Citation 引用已复制', type: 'success' })
  } catch {
    window.$toast?.({ title: '复制失败', type: 'error' })
  }
}

watch(
  () => props.projectId,
  () => {
    hits.value = []
    hasSearched.value = false
    lastMeta.value = null
    missingEntities.value = []
    errorMsg.value = ''
  },
)
</script>

<style scoped lang="scss">
.vb-pg-page {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  background: #f5f5f7;
  padding: 24px 28px 56px;
}

.vb-pg-container {
  max-width: 1040px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.vb-pg-hero {
  background: #ffffff;
  border-radius: 14px;
  padding: 22px 24px;
  box-shadow: 0 2px 14px rgba(0, 0, 0, 0.04);
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.vb-pg-hero-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
}

.vb-pg-eyebrow {
  display: inline-block;
  font-size: 10.5px;
  font-weight: 700;
  letter-spacing: 0.1em;
  color: #0071e3;
  margin-bottom: 4px;
}

.vb-pg-title {
  margin: 0;
  font-family: "SF Pro Display", -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif;
  font-size: 24px;
  font-weight: 600;
  letter-spacing: -0.24px;
  line-height: 1.15;
  color: #1d1d1f;
}

.vb-pg-sub {
  margin: 6px 0 0;
  font-size: 13px;
  color: rgba(0, 0, 0, 0.56);
}

.vb-pg-telemetry {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.vb-tele-pill {
  font-size: 11.5px;
  padding: 4px 10px;
  border-radius: 980px;
  background: #f5f5f7;
  color: rgba(0, 0, 0, 0.7);

  &.is-emerald {
    background: rgba(16, 185, 129, 0.12);
    color: #059669;
    font-weight: 600;
  }
}

.vb-pg-form {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.vb-pg-query-row {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 10px;
  align-items: center;
}

.vb-pg-submit {
  height: 36px;
  padding: 0 18px;
  border-radius: 11px;
}

.vb-pg-filters {
  display: grid;
  grid-template-columns: 1fr 1fr 1.2fr;
  gap: 12px;
}

.vb-alert {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 11px 15px;
  border-radius: 11px;
  font-size: 13px;

  &.is-error {
    background: rgba(217, 45, 32, 0.09);
    color: #b42318;
  }

  &.is-warn {
    background: rgba(245, 158, 11, 0.14);
    color: #92400e;
  }

  &.is-blue {
    background: rgba(0, 113, 227, 0.1);
    color: #0066cc;
  }
}

.vb-pg-results {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.vb-pg-empty {
  padding: 48px 20px;
  text-align: center;
  background: #ffffff;
  border-radius: 14px;
  color: rgba(0, 0, 0, 0.5);

  h3 {
    margin: 10px 0 6px;
    font-size: 16px;
    color: #1d1d1f;
  }

  p {
    margin: 0;
    font-size: 13px;
  }
}

.vb-pg-card {
  background: #ffffff;
  border-radius: 12px;
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.04);
  overflow: hidden;
}

.vb-pg-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  padding: 12px 16px;
  background: #fafafc;
  border-bottom: 1px solid rgba(0, 0, 0, 0.06);
}

.vb-pg-card-left,
.vb-pg-card-right {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.vb-rank-pill {
  font-size: 11px;
  font-weight: 700;
  padding: 2px 8px;
  border-radius: 980px;
  background: #1d1d1f;
  color: #ffffff;
}

.vb-pg-card-title {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
  color: #1d1d1f;
}

.vb-pg-card-path {
  font-size: 12px;
  color: rgba(0, 0, 0, 0.48);
}

.vb-pg-card-ln {
  font-size: 11px;
  padding: 2px 7px;
  border-radius: 980px;
  background: rgba(16, 185, 129, 0.12);
  color: #059669;
}

.vb-ch-badge {
  font-size: 11px;
  font-weight: 600;
  padding: 2px 8px;
  border-radius: 980px;
  background: rgba(0, 0, 0, 0.06);
  color: rgba(0, 0, 0, 0.65);

  &.is-vector {
    background: rgba(0, 113, 227, 0.11);
    color: #0066cc;
  }

  &.is-exact {
    background: rgba(16, 185, 129, 0.14);
    color: #059669;
  }
}

.vb-score-badge {
  font-size: 11.5px;
  font-weight: 600;
  color: #1d1d1f;
}

.vb-pg-crumb {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 7px 16px;
  font-size: 12px;
  color: #0066cc;
  background: rgba(0, 113, 227, 0.04);
  border-bottom: 1px solid rgba(0, 0, 0, 0.04);
}

.vb-pg-snippet {
  margin: 0;
  padding: 14px 16px;
  font-size: 12.5px;
  line-height: 1.65;
  color: #1d1d1f;
  white-space: pre-wrap;
  word-break: break-word;
  max-height: 260px;
  overflow-y: auto;
  background: #ffffff;
}

.vb-pg-card-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 16px;
  background: #fafafc;
  border-top: 1px solid rgba(0, 0, 0, 0.05);
}

.vb-pg-summary {
  font-size: 12px;
  color: rgba(0, 0, 0, 0.5);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.vb-pg-card-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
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
