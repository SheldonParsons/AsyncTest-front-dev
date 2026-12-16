<template>
  <div class="vb-mcp-page" :class="{ 'is-embedded': embedded }">
    <header v-if="!embedded" class="vb-mcp-standalone-hdr">
      <button type="button" class="vb-btn vb-btn--sm" @click="goBackToWorkspace">
        <ArrowLeft :size="14" :stroke-width="2" />
        <span>返回知识库</span>
      </button>
      <div class="vb-mcp-hdr-title">
        <h1>MCP 接入与凭证管理</h1>
        <span>Streamable HTTP · WorkBuddy · Codex · Antigravity · Cursor</span>
      </div>
      <button type="button" class="vb-icon-btn" aria-label="刷新 MCP 状态" :disabled="loading" @click="load">
        <RefreshCw :size="15" :stroke-width="2" :class="{ 'vb-spin': loading }" />
      </button>
    </header>

    <div class="vb-mcp-container">
      <!-- One-time Created Token Banner -->
      <section v-if="createdToken" class="vb-token-banner">
        <div class="vb-token-banner-top">
          <div class="vb-token-title">
            <CircleCheck :size="16" :stroke-width="2" />
            <span>个人 MCP Token 已生成（仅展示一次，请立即保存或复制下方客户端配置）</span>
          </div>
          <button type="button" class="vb-icon-btn" aria-label="关闭 Token 提示" @click="createdToken = ''">
            <X :size="14" :stroke-width="2" />
          </button>
        </div>
        <div class="vb-token-code-row">
          <code class="vb-mono">{{ createdToken }}</code>
          <button type="button" class="vb-btn vb-btn--primary vb-btn--sm" @click="copyText(createdToken, 'Token 已复制')">
            <Copy :size="13" :stroke-width="2" />
            <span>复制 Token</span>
          </button>
        </div>
      </section>

      <div v-if="errorMsg" class="vb-mcp-alert is-error">
        <CircleAlert :size="15" :stroke-width="2" />
        <span>{{ errorMsg }}</span>
      </div>

      <!-- Dark Hero: Endpoint & Client Snippets -->
      <section class="vb-mcp-dark-card">
        <div class="vb-mcp-dark-head">
          <div>
            <span class="vb-mcp-eyebrow">STREAMABLE HTTP MCP</span>
            <h2 class="vb-mcp-dark-title">AI 客户端直连知识库</h2>
            <p class="vb-mcp-dark-sub">
              统一使用 <code>Authorization: Bearer &lt;token&gt;</code>，实时按你的 AsyncTest 项目成员权限动态隔离。
            </p>
          </div>
          <div class="vb-mcp-head-right">
            <span class="vb-status-pill" :class="serviceStatusClass">
              <span class="vb-dot" />
              {{ serviceStatusLabel }}
            </span>
            <button type="button" class="vb-dark-refresh" aria-label="刷新 MCP 接入配置" :disabled="loading" @click="load">
              <RefreshCw :size="14" :stroke-width="2" :class="{ 'vb-spin': loading }" />
            </button>
          </div>
        </div>

        <div v-if="service && !service.enabled" class="vb-mcp-diag">
          <TriangleAlert :size="14" :stroke-width="2" />
          <span v-if="service.status === 'misconfigured'">
            后端已开启 <code>VIBE_MCP_ENABLED</code>，但 <code>MCP_PUBLIC_URL</code> 格式校验未通过（需以 <code>/mcp</code> 结尾的 HTTPS 或本地/允许的内网地址）。
          </span>
          <span v-else>
            Knowledge MCP 尚未启用，请在服务端配置 <code>VIBE_MCP_ENABLED=1</code> 与 <code>MCP_PUBLIC_URL</code>。
          </span>
        </div>

        <div class="vb-endpoint-grid">
          <div class="vb-kv-dark">
            <span class="vb-k-dark">MCP Endpoint URL</span>
            <div class="vb-ep-row">
              <code class="vb-mono">{{ endpointUrl }}</code>
              <button type="button" class="vb-ep-copy" @click="copyText(endpointUrl, 'Endpoint 已复制')">
                <Copy :size="13" :stroke-width="2" />
                <span>复制</span>
              </button>
            </div>
          </div>

          <div class="vb-kv-dark">
            <span class="vb-k-dark">当前账号已授权项目（{{ projects.length }}）</span>
            <div class="vb-proj-pills">
              <span v-for="p in projects" :key="p.id" class="vb-proj-pill">
                {{ p.name }} <em class="vb-mono">#{{ p.id }}</em>
              </span>
              <span v-if="!projects.length" class="vb-dark-muted">暂无已授权项目</span>
            </div>
          </div>
        </div>

        <div class="vb-snippet-shell">
          <div class="vb-snippet-tabs">
            <button
              v-for="tab in snippetTabs"
              :key="tab.key"
              type="button"
              class="vb-snip-tab"
              :class="{ active: activeSnippet === tab.key }"
              @click="activeSnippet = tab.key"
            >
              {{ tab.label }}
            </button>
            <button
              type="button"
              class="vb-ep-copy vb-snip-copy"
              @click="copyText(currentSnippet, '客户端配置片段已复制')"
            >
              <Copy :size="13" :stroke-width="2" />
              <span>复制配置</span>
            </button>
          </div>
          <pre class="vb-snip-pre vb-mono"><code>{{ currentSnippet }}</code></pre>
        </div>
      </section>

      <!-- Credentials Management Card -->
      <section class="vb-cred-card">
        <header class="vb-cred-head">
          <div class="vb-cred-title-group">
            <div class="vb-cred-ico"><KeyRound :size="16" :stroke-width="2" /></div>
            <div>
              <h2>个人 MCP 访问凭证</h2>
              <p>明文 Token 仅签发瞬间可见，服务端只存储 SHA-256 摘要；撤销后立即阻断对应客户端请求。</p>
            </div>
          </div>
          <div class="vb-quota-pill vb-mono" :class="{ 'is-full': activeCredentialCount >= maxActive }">
            有效配额 {{ activeCredentialCount }} / {{ maxActive }}
          </div>
        </header>

        <!-- Create Form -->
        <form class="vb-create-box" @submit.prevent="handleCreate">
          <div class="vb-create-top">
            <VibeInput
              v-model="form.name"
              label="凭证备注名称"
              placeholder="例如：WorkBuddy MacBook / Codex 工作站"
              :maxlength="100"
              required
              size="sm"
            />
            <VibeSelect
              v-model="form.expires_in_days"
              label="有效期"
              :options="expiryOptions"
              size="sm"
            />
            <div class="vb-create-submit-wrap">
              <button
                type="submit"
                class="vb-btn vb-btn--primary vb-create-btn"
                :disabled="creating || !service?.enabled || !form.name.trim() || !form.scopes.length || activeCredentialCount >= maxActive"
              >
                <LoaderCircle v-if="creating" :size="14" :stroke-width="2" class="vb-spin" />
                <Plus v-else :size="14" :stroke-width="2.2" />
                <span>{{ creating ? '签发中…' : '签发新凭证' }}</span>
              </button>
            </div>
          </div>

          <div class="vb-scope-grid">
            <label v-for="sc in scopeOptions" :key="sc" class="vb-scope-card" :class="{ checked: form.scopes.includes(sc) }">
              <input v-model="form.scopes" type="checkbox" :value="sc" />
              <div class="vb-scope-info">
                <span class="vb-scope-code vb-mono">{{ sc }}</span>
                <span class="vb-scope-desc">{{ scopeDesc(sc) }}</span>
              </div>
            </label>
          </div>
        </form>

        <!-- Filter Bar -->
        <div class="vb-cred-toolbar">
          <div class="vb-filter-pills">
            <button
              v-for="f in statusFilters"
              :key="f.value"
              type="button"
              class="vb-fpill"
              :class="{ active: statusFilter === f.value }"
              @click="statusFilter = f.value"
            >
              {{ f.label }}
              <span class="vb-mono">{{ f.count }}</span>
            </button>
          </div>
        </div>

        <div v-if="!filteredCredentials.length" class="vb-empty">
          {{ credentials.length ? '当前筛选条件下无凭证记录' : '暂无个人 MCP 凭证，签发后即可在任意 MCP 客户端中接入知识库。' }}
        </div>

        <div v-else class="vb-table-wrap">
          <table class="vb-table">
            <thead>
              <tr>
                <th>凭证名称</th>
                <th>Token 前缀</th>
                <th>权限范围</th>
                <th>状态</th>
                <th>调用次数</th>
                <th>最近客户端</th>
                <th>有效期</th>
                <th>最近使用</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="item in filteredCredentials" :key="item.id">
                <td class="vb-cell-strong">
                  <div>{{ item.name }}</div>
                  <div class="vb-cell-sub vb-mono">创建于 {{ formatTime(item.created_at) }}</div>
                </td>
                <td><code class="vb-prefix vb-mono">{{ item.token_prefix }}…</code></td>
                <td>
                  <div class="vb-scopes-cell">
                    <span v-for="sc in item.scopes" :key="sc" class="vb-scope-tag vb-mono">{{ sc }}</span>
                  </div>
                </td>
                <td>
                  <span class="vb-badge" :class="`is-${resolveCredentialStatus(item)}`">
                    {{ statusLabel(resolveCredentialStatus(item)) }}
                  </span>
                </td>
                <td class="vb-mono">{{ item.call_count ?? 0 }}</td>
                <td class="vb-muted">
                  <template v-if="item.last_client_name">
                    {{ item.last_client_name }}<span v-if="item.last_client_version"> / {{ item.last_client_version }}</span>
                  </template>
                  <span v-else>—</span>
                </td>
                <td class="vb-muted vb-mono">
                  {{ item.permanent || !item.expires_at ? '长期有效' : formatDate(item.expires_at) }}
                </td>
                <td class="vb-muted vb-mono">{{ formatTime(item.last_used_at) }}</td>
                <td>
                  <button
                    v-if="resolveCredentialStatus(item) === 'active'"
                    type="button"
                    class="vb-btn vb-btn--danger vb-btn--sm"
                    aria-label="撤销该凭证"
                    @click="openRevokeModal(item)"
                  >
                    <Trash2 :size="13" :stroke-width="2" />
                    <span>撤销</span>
                  </button>
                  <span v-else class="vb-muted">—</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </div>

    <!-- Newly Issued Token Modal (Mandatory One-Time Copy Opportunity) -->
    <VibeModal
      :open="tokenModal.open"
      title="MCP 访问凭证已签发"
      :subtitle="`凭证名称：${tokenModal.name}（${tokenModal.prefix}…）· 明文 Token 仅在当前弹窗展示一次，关闭后无法再次查看。`"
      width="640px"
      @close="attemptCloseTokenModal"
    >
      <div class="vb-issued-modal-body">
        <div class="vb-issued-warn">
          <TriangleAlert :size="15" :stroke-width="2" />
          <span>请立即复制保存下方 Token 或完整客户端配置；关闭弹窗后内存中的明文将立即清除。</span>
        </div>

        <div class="vb-issued-block">
          <div class="vb-issued-label">明文 Bearer Token</div>
          <div class="vb-issued-code-row">
            <code class="vb-mono">{{ createdToken }}</code>
            <button type="button" class="vb-btn vb-btn--primary vb-btn--sm vb-shrink-0" @click="copyCreatedToken">
              <Copy :size="13" :stroke-width="2" />
              <span>{{ tokenModal.copied ? '已复制 Token' : '复制 Token' }}</span>
            </button>
          </div>
        </div>

        <div class="vb-issued-block">
          <div class="vb-issued-label-row">
            <span class="vb-issued-label">已自动填入 Token 的客户端配置（{{ snippetTabs.find((t) => t.key === activeSnippet)?.label }}）</span>
            <button type="button" class="vb-btn vb-btn--sm" @click="copyCreatedSnippet">
              <Copy :size="12" :stroke-width="2" />
              <span>复制完整配置</span>
            </button>
          </div>
          <pre class="vb-issued-pre vb-mono"><code>{{ currentSnippet }}</code></pre>
        </div>

        <p v-if="tokenModal.closeWarnArmed && !tokenModal.copied" class="vb-issued-close-warn">
          你尚未点击复制按钮，确认直接关闭并永久隐藏该明文 Token 吗？再次点击「确认关闭」将关闭弹窗。
        </p>
      </div>
      <template #footer>
        <button type="button" class="vb-btn vb-btn--primary" @click="copyCreatedSnippet">
          <Copy :size="13" :stroke-width="2" />
          <span>复制完整配置</span>
        </button>
        <button type="button" class="vb-btn" @click="attemptCloseTokenModal">
          {{ tokenModal.copied ? '我已保存，关闭' : tokenModal.closeWarnArmed ? '确认关闭' : '关闭' }}
        </button>
      </template>
    </VibeModal>

    <!-- Revoke Confirmation Modal -->
    <VibeModal
      :open="revokeModal.open"
      title="确认撤销 MCP 凭证"
      :subtitle="`撤销「${revokeModal.item?.name || ''}」(${revokeModal.item?.token_prefix || ''}…) 后，使用该 Token 的所有 AI 客户端请求将立即返回 401 失效。`"
      width="460px"
      @close="revokeModal.open = false"
    >
      <div v-if="revokeModal.item" class="vb-revoke-meta vb-mono">
        <span>累计调用 {{ revokeModal.item.call_count ?? 0 }} 次</span>
        <span>·</span>
        <span>最近使用 {{ formatTime(revokeModal.item.last_used_at) }}</span>
      </div>
      <p class="vb-revoke-note">撤销操作不可恢复，如需继续接入请重新签发新凭证。</p>
      <template #footer>
        <button type="button" class="vb-btn" @click="revokeModal.open = false">取消</button>
        <button type="button" class="vb-btn vb-btn--danger-solid" :disabled="revoking" @click="confirmRevoke">
          {{ revoking ? '撤销中…' : '确认立即撤销' }}
        </button>
      </template>
    </VibeModal>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import GlobalStatus from '@/global'
import {
  ArrowLeft,
  CircleAlert,
  CircleCheck,
  Copy,
  KeyRound,
  LoaderCircle,
  Plus,
  RefreshCw,
  Trash2,
  TriangleAlert,
  X,
} from '@/components/icons/lucide'
import VibeInput from './components/VibeInput.vue'
import VibeSelect, { type VibeSelectOption } from './components/VibeSelect.vue'
import VibeModal from './components/VibeModal.vue'
import {
  createMcpCredential,
  fetchMcpAccess,
  resolveCredentialStatus,
  revokeMcpCredential,
  type McpCredentialItem,
  type McpServiceConfig,
} from './api'

const props = withDefaults(
  defineProps<{
    embedded?: boolean
  }>(),
  { embedded: false },
)

const route = useRoute()
const router = useRouter()

const loading = ref(false)
const creating = ref(false)
const revoking = ref(false)
const errorMsg = ref('')
const createdToken = ref('')

const service = ref<McpServiceConfig | null>(null)
const projects = ref<Array<{ id: string; name: string }>>([])
const scopeOptions = ref<string[]>(['knowledge:read', 'knowledge:write', 'knowledge:audit:read'])
const credentials = ref<McpCredentialItem[]>([])
const maxActive = ref(10)
const statusFilter = ref<'all' | 'active' | 'inactive'>('all')

const form = reactive({
  name: '',
  scopes: ['knowledge:read', 'knowledge:write'] as string[],
  expires_in_days: 90,
})

const revokeModal = reactive<{
  open: boolean
  item: McpCredentialItem | null
}>({
  open: false,
  item: null,
})

const tokenModal = reactive({
  open: false,
  name: '',
  prefix: '',
  copied: false,
  closeWarnArmed: false,
})

async function copyCreatedToken() {
  if (!createdToken.value) return
  await copyText(createdToken.value, '明文 Token 已复制')
  tokenModal.copied = true
  tokenModal.closeWarnArmed = false
}

async function copyCreatedSnippet() {
  await copyText(currentSnippet.value, '含当前 Token 的完整配置已复制')
  tokenModal.copied = true
  tokenModal.closeWarnArmed = false
}

function attemptCloseTokenModal() {
  if (!tokenModal.copied && !tokenModal.closeWarnArmed) {
    tokenModal.closeWarnArmed = true
    return
  }
  tokenModal.open = false
  tokenModal.closeWarnArmed = false
  createdToken.value = ''
}

const expiryOptions: VibeSelectOption<number>[] = [
  { value: 30, label: '30 天', sublabel: '适合短期协作或临时验证' },
  { value: 90, label: '90 天（推荐）', sublabel: '常规个人开发终端周期' },
  { value: 365, label: '365 天', sublabel: '年度长效个人凭证' },
  { value: 0, label: '长期有效', sublabel: '永不过期，需手动撤销' },
]

const activeSnippet = ref<'json' | 'codex' | 'curl'>('json')
const snippetTabs = [
  { key: 'json' as const, label: 'WorkBuddy / Antigravity / Cursor (JSON)' },
  { key: 'codex' as const, label: 'Codex (TOML)' },
  { key: 'curl' as const, label: 'HTTP Header 示例' },
]

const serviceStatusClass = computed(() => {
  if (service.value?.enabled) return 'is-on'
  if (service.value?.status === 'misconfigured') return 'is-warn'
  return 'is-off'
})

const serviceStatusLabel = computed(() => {
  if (service.value?.enabled) return '服务已启用'
  if (service.value?.status === 'misconfigured') return '配置异常'
  return '未启用'
})

const endpointUrl = computed(() => {
  if (service.value?.public_url) return service.value.public_url
  if (service.value?.endpoint_url) return service.value.endpoint_url
  const envApi = String(import.meta.env.VITE_API_URL || '').trim()
  if (window.location.origin.startsWith('http')) {
    return `${window.location.origin.replace(/\/$/, '')}/mcp`
  }
  if (/^https?:\/\//i.test(envApi)) {
    try {
      return `${new URL(envApi).origin}/mcp`
    } catch {
      // ignore
    }
  }
  return `${GlobalStatus.get_product_host().replace(/\/$/, '')}/mcp`
})

const currentSnippet = computed(() => {
  const tokenPlaceholder = createdToken.value || '<YOUR_MCP_TOKEN>'
  const serverName = service.value?.server_name || 'asynctest-knowledge'
  const envVar = service.value?.token_env_var || 'ASYNCTEST_MCP_TOKEN'
  if (activeSnippet.value === 'codex') {
    return `[mcp_servers.${serverName}]\nurl = "${endpointUrl.value}"\nbearer_token_env_var = "${envVar}"\n# export ${envVar}="${tokenPlaceholder}"`
  }
  if (activeSnippet.value === 'curl') {
    return `curl -X POST "${endpointUrl.value}" \\\n  -H "Authorization: Bearer ${tokenPlaceholder}" \\\n  -H "Content-Type: application/json" \\\n  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'`
  }
  return JSON.stringify(
    {
      mcpServers: {
        [serverName]: {
          url: endpointUrl.value,
          headers: {
            Authorization: `Bearer ${tokenPlaceholder}`,
          },
        },
      },
    },
    null,
    2,
  )
})

const activeCredentialCount = computed(
  () => credentials.value.filter((c) => resolveCredentialStatus(c) === 'active').length,
)

const inactiveCredentialCount = computed(
  () => credentials.value.length - activeCredentialCount.value,
)

const statusFilters = computed(() => [
  { value: 'all' as const, label: '全部凭证', count: credentials.value.length },
  { value: 'active' as const, label: '有效', count: activeCredentialCount.value },
  { value: 'inactive' as const, label: '已撤销/过期', count: inactiveCredentialCount.value },
])

const filteredCredentials = computed(() => {
  if (statusFilter.value === 'active') {
    return credentials.value.filter((c) => resolveCredentialStatus(c) === 'active')
  }
  if (statusFilter.value === 'inactive') {
    return credentials.value.filter((c) => resolveCredentialStatus(c) !== 'active')
  }
  return credentials.value
})

function scopeDesc(sc: string): string {
  const map: Record<string, string> = {
    'knowledge:read': '只读浏览项目树、混合检索与原文读取',
    'knowledge:write': '允许新建、局部补丁、删除与 1 秒回滚文档',
    'knowledge:audit:read': '允许读取修订历史与审计元数据',
  }
  return map[sc] || '自定义权限域'
}

function statusLabel(st: 'active' | 'revoked' | 'expired'): string {
  if (st === 'active') return '有效'
  if (st === 'expired') return '已过期'
  return '已撤销'
}

function notify(title: string, type: 'success' | 'error' = 'success') {
  window.$toast?.({ title, type })
}

async function copyText(text: string, toastTitle: string) {
  try {
    await navigator.clipboard.writeText(text)
    notify(toastTitle)
  } catch {
    notify('复制失败，请手动复制', 'error')
  }
}

function formatTime(iso: string | null | undefined): string {
  if (!iso) return '未使用'
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString('zh-CN', { hour12: false })
}

function formatDate(iso: string | null | undefined): string {
  if (!iso) return '长期有效'
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('zh-CN')
}

function goBackToWorkspace() {
  const query = route.query.windowKey ? { windowKey: String(route.query.windowKey) } : {}
  void router.push({ path: '/kb', query })
}

async function load() {
  loading.value = true
  errorMsg.value = ''
  try {
    const data = await fetchMcpAccess()
    service.value = data.service
    projects.value = data.projects || []
    maxActive.value = data.max_active_credentials || 10
    if (data.scope_options?.length) {
      scopeOptions.value = data.scope_options
    }
    if (data.default_scopes?.length && !form.scopes.length) {
      form.scopes = [...data.default_scopes]
    }
    credentials.value = data.credentials || []
  } catch (err: any) {
    errorMsg.value = err?.message || '加载 MCP 接入信息失败'
  } finally {
    loading.value = false
  }
}

async function handleCreate() {
  if (!form.name.trim() || !form.scopes.length) return
  creating.value = true
  errorMsg.value = ''
  try {
    const res = await createMcpCredential({
      name: form.name.trim(),
      scopes: [...form.scopes],
      expires_in_days: form.expires_in_days,
    })
    createdToken.value = res.token
    tokenModal.name = res.credential?.name || form.name.trim()
    tokenModal.prefix = res.credential?.token_prefix || res.token.slice(0, 14)
    tokenModal.copied = false
    tokenModal.closeWarnArmed = false
    tokenModal.open = true
    form.name = ''
    notify('个人 MCP 凭证已签发，请在弹窗中立即复制')
    await load()
  } catch (err: any) {
    errorMsg.value = err?.message || '创建 MCP 凭证失败'
  } finally {
    creating.value = false
  }
}

function openRevokeModal(item: McpCredentialItem) {
  revokeModal.item = item
  revokeModal.open = true
}

async function confirmRevoke() {
  if (!revokeModal.item) return
  revoking.value = true
  errorMsg.value = ''
  try {
    await revokeMcpCredential(revokeModal.item.id)
    revokeModal.open = false
    revokeModal.item = null
    notify('凭证已撤销并立即失效')
    await load()
  } catch (err: any) {
    errorMsg.value = err?.message || '撤销 MCP 凭证失败'
  } finally {
    revoking.value = false
  }
}

onMounted(() => {
  void load()
})
</script>

<style scoped lang="scss">
.vb-mcp-page {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  background: #f5f5f7;
  padding: 24px 28px 56px;

  &:not(.is-embedded) {
    min-height: 100vh;
    padding-top: 0;
  }
}

.vb-mcp-standalone-hdr {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  height: 54px;
  padding: 0 24px;
  margin: 0 -28px 22px;
  background: #ffffff;
  border-bottom: 1px solid rgba(0, 0, 0, 0.07);
}

.vb-mcp-hdr-title {
  display: flex;
  align-items: baseline;
  gap: 12px;
  margin-right: auto;

  h1 {
    margin: 0;
    font-size: 16px;
    font-weight: 600;
  }

  span {
    font-size: 12px;
    color: rgba(0, 0, 0, 0.48);
  }
}

.vb-mcp-container {
  max-width: 1080px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.vb-token-banner {
  background: rgba(16, 185, 129, 0.1);
  border: 1px solid rgba(16, 185, 129, 0.35);
  border-radius: 14px;
  padding: 15px 18px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.vb-token-banner-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.vb-token-title {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  font-weight: 600;
  color: #065f46;
}

.vb-token-code-row {
  display: flex;
  align-items: center;
  gap: 10px;

  code {
    flex: 1;
    min-width: 0;
    padding: 8px 12px;
    border-radius: 9px;
    background: #ffffff;
    color: #065f46;
    font-size: 12.5px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

.vb-mcp-alert {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 14px;
  border-radius: 10px;
  font-size: 13px;

  &.is-error {
    background: rgba(217, 45, 32, 0.09);
    color: #b42318;
  }
}

.vb-mcp-dark-card {
  background: #1d1d1f;
  color: #ffffff;
  border-radius: 16px;
  padding: 22px 24px;
  box-shadow: 3px 5px 30px 0px rgba(0, 0, 0, 0.14);
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.vb-mcp-dark-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 14px;
  flex-wrap: wrap;
}

.vb-mcp-eyebrow {
  display: inline-block;
  font-size: 10.5px;
  font-weight: 700;
  letter-spacing: 0.1em;
  color: #2997ff;
  margin-bottom: 4px;
}

.vb-mcp-dark-title {
  margin: 0;
  font-family: "SF Pro Display", -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif;
  font-size: 22px;
  font-weight: 600;
  letter-spacing: -0.22px;
  color: #ffffff;
}

.vb-mcp-dark-sub {
  margin: 5px 0 0;
  font-size: 12.8px;
  color: rgba(255, 255, 255, 0.62);

  code {
    color: #7cc4ff;
    font-family: "SF Mono", ui-monospace, Menlo, monospace;
  }
}

.vb-mcp-head-right {
  display: flex;
  align-items: center;
  gap: 8px;
}

.vb-status-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 27px;
  padding: 0 11px;
  border-radius: 980px;
  font-size: 12px;
  font-weight: 600;

  .vb-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
  }

  &.is-on {
    background: rgba(16, 185, 129, 0.22);
    color: #6ee7b7;

    .vb-dot {
      background: #10b981;
    }
  }

  &.is-warn {
    background: rgba(245, 158, 11, 0.24);
    color: #fcd34d;

    .vb-dot {
      background: #f59e0b;
    }
  }

  &.is-off {
    background: rgba(255, 255, 255, 0.12);
    color: rgba(255, 255, 255, 0.65);

    .vb-dot {
      background: rgba(255, 255, 255, 0.5);
    }
  }
}

.vb-dark-refresh {
  width: 30px;
  height: 30px;
  border-radius: 8px;
  border: 1px solid rgba(255, 255, 255, 0.15);
  background: rgba(255, 255, 255, 0.08);
  color: #ffffff;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;

  &:hover {
    background: rgba(255, 255, 255, 0.16);
  }
}

.vb-mcp-diag {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 13px;
  border-radius: 10px;
  background: rgba(245, 158, 11, 0.18);
  color: #fde68a;
  font-size: 12.5px;
}

.vb-endpoint-grid {
  display: grid;
  grid-template-columns: 1.15fr 1fr;
  gap: 14px;
}

.vb-kv-dark {
  display: flex;
  flex-direction: column;
  gap: 7px;
}

.vb-k-dark {
  font-size: 11.5px;
  color: rgba(255, 255, 255, 0.54);
}

.vb-ep-row {
  display: flex;
  align-items: center;
  gap: 8px;

  code {
    flex: 1;
    min-width: 0;
    padding: 8px 11px;
    border-radius: 9px;
    background: #272729;
    color: #f5f5f7;
    font-size: 12px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

.vb-ep-copy {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 30px;
  padding: 0 11px;
  border-radius: 8px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: rgba(255, 255, 255, 0.08);
  color: #ffffff;
  font-size: 12px;
  cursor: pointer;

  &:hover {
    background: rgba(255, 255, 255, 0.16);
  }
}

.vb-proj-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.vb-proj-pill {
  font-size: 12px;
  padding: 4px 10px;
  border-radius: 980px;
  background: #272729;
  color: rgba(255, 255, 255, 0.88);

  em {
    font-style: normal;
    color: rgba(255, 255, 255, 0.5);
    margin-left: 4px;
    font-size: 11px;
  }
}

.vb-dark-muted {
  font-size: 12px;
  color: rgba(255, 255, 255, 0.45);
}

.vb-snippet-shell {
  border-radius: 12px;
  background: #000000;
  border: 1px solid rgba(255, 255, 255, 0.1);
  overflow: hidden;
}

.vb-snippet-tabs {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 8px 10px;
  background: #272729;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
}

.vb-snip-tab {
  border: 0;
  background: transparent;
  padding: 5px 11px;
  border-radius: 980px;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.65);
  cursor: pointer;

  &.active {
    background: #0071e3;
    color: #ffffff;
    font-weight: 600;
  }
}

.vb-snip-copy {
  margin-left: auto;
}

.vb-snip-pre {
  margin: 0;
  padding: 14px 16px;
  color: #e5e7eb;
  font-size: 12px;
  line-height: 1.6;
  overflow-x: auto;
}

.vb-cred-card {
  background: #ffffff;
  border-radius: 14px;
  padding: 22px 24px;
  box-shadow: 0 2px 14px rgba(0, 0, 0, 0.04);
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.vb-cred-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.vb-cred-title-group {
  display: flex;
  align-items: center;
  gap: 10px;

  h2 {
    margin: 0;
    font-family: "SF Pro Display", -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif;
    font-size: 18px;
    font-weight: 600;
    color: #1d1d1f;
  }

  p {
    margin: 2px 0 0;
    font-size: 12px;
    color: rgba(0, 0, 0, 0.5);
  }
}

.vb-cred-ico {
  width: 34px;
  height: 34px;
  border-radius: 9px;
  background: rgba(0, 113, 227, 0.1);
  color: #0071e3;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.vb-quota-pill {
  font-size: 12px;
  font-weight: 600;
  padding: 4px 12px;
  border-radius: 980px;
  background: #f5f5f7;
  color: rgba(0, 0, 0, 0.7);

  &.is-full {
    background: rgba(245, 158, 11, 0.16);
    color: #b45309;
  }
}

.vb-create-box {
  padding: 16px;
  border-radius: 12px;
  background: #f5f5f7;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.vb-create-top {
  display: grid;
  grid-template-columns: 1.5fr 0.9fr auto;
  gap: 12px;
  align-items: end;
}

.vb-create-btn {
  height: 31px;
  border-radius: 9px;
}

.vb-scope-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 10px;
}

.vb-scope-card {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 10px 12px;
  border-radius: 10px;
  border: 1px solid rgba(0, 0, 0, 0.08);
  background: #ffffff;
  cursor: pointer;
  transition: border-color 0.15s ease, background-color 0.15s ease;

  &.checked {
    border-color: #0071e3;
    background: rgba(0, 113, 227, 0.04);
  }

  input {
    margin-top: 2px;
    accent-color: #0071e3;
  }
}

.vb-scope-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.vb-scope-code {
  font-size: 12px;
  font-weight: 600;
  color: #1d1d1f;
}

.vb-scope-desc {
  font-size: 11px;
  color: rgba(0, 0, 0, 0.5);
  line-height: 1.4;
}

.vb-cred-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.vb-filter-pills {
  display: inline-flex;
  gap: 4px;
  padding: 3px;
  border-radius: 980px;
  background: #f5f5f7;
}

.vb-fpill {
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
  cursor: pointer;

  &.active {
    background: #ffffff;
    color: #0071e3;
    font-weight: 600;
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.08);
  }
}

.vb-table-wrap {
  overflow-x: auto;
}

.vb-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 12.5px;

  th,
  td {
    text-align: left;
    padding: 11px 10px;
    border-bottom: 1px solid rgba(0, 0, 0, 0.06);
    vertical-align: middle;
  }

  th {
    font-size: 11.5px;
    font-weight: 600;
    color: rgba(0, 0, 0, 0.48);
    white-space: nowrap;
  }
}

.vb-cell-strong {
  font-weight: 600;
  color: #1d1d1f;
}

.vb-cell-sub {
  margin-top: 2px;
  font-size: 11px;
  font-weight: 400;
  color: rgba(0, 0, 0, 0.44);
}

.vb-prefix {
  font-size: 11.5px;
  padding: 2px 7px;
  border-radius: 6px;
  background: #f5f5f7;
  color: #1d1d1f;
}

.vb-scopes-cell {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.vb-scope-tag {
  font-size: 10.5px;
  padding: 1px 7px;
  border-radius: 980px;
  background: rgba(0, 113, 227, 0.09);
  color: #0066cc;
}

.vb-badge {
  display: inline-block;
  font-size: 11px;
  font-weight: 600;
  padding: 2px 9px;
  border-radius: 980px;

  &.is-active {
    background: rgba(16, 185, 129, 0.14);
    color: #059669;
  }

  &.is-expired {
    background: rgba(245, 158, 11, 0.15);
    color: #b45309;
  }

  &.is-revoked {
    background: rgba(0, 0, 0, 0.06);
    color: rgba(0, 0, 0, 0.48);
  }
}

.vb-muted {
  color: rgba(0, 0, 0, 0.5);
  font-size: 12px;
}

.vb-empty {
  padding: 28px;
  text-align: center;
  border-radius: 10px;
  background: #f5f5f7;
  color: rgba(0, 0, 0, 0.48);
  font-size: 13px;
}

.vb-revoke-meta {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 10px;
  padding: 8px 10px;
  border-radius: 8px;
  background: rgba(15, 23, 42, 0.04);
  font-size: 12px;
  color: rgba(0, 0, 0, 0.68);
}

.vb-issued-modal-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.vb-issued-warn {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 9px 11px;
  border-radius: 8px;
  background: rgba(245, 158, 11, 0.12);
  color: #92400e;
  font-size: 12.5px;
  line-height: 1.5;
}

.vb-issued-block {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.vb-issued-label-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.vb-issued-label {
  font-size: 12px;
  font-weight: 600;
  color: rgba(0, 0, 0, 0.65);
}

.vb-issued-code-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 9px 11px;
  border-radius: 8px;
  border: 1px solid rgba(16, 185, 129, 0.35);
  background: rgba(16, 185, 129, 0.06);

  code {
    min-width: 0;
    flex: 1;
    font-size: 12.5px;
    word-break: break-all;
    color: #065f46;
  }
}

.vb-shrink-0 {
  flex-shrink: 0;
}

.vb-issued-pre {
  margin: 0;
  padding: 10px 12px;
  border-radius: 8px;
  background: #0f172a;
  color: #e2e8f0;
  font-size: 11.5px;
  line-height: 1.55;
  max-height: 180px;
  overflow: auto;
}

.vb-issued-close-warn {
  margin: 0;
  padding: 8px 10px;
  border-radius: 8px;
  background: rgba(239, 68, 68, 0.1);
  color: #dc2626;
  font-size: 12.5px;
}

.vb-revoke-note {
  margin: 0;
  font-size: 13px;
  color: rgba(0, 0, 0, 0.65);
  line-height: 1.55;
}

.vb-spin {
  animation: vb-spin-kf 0.9s linear infinite;
}

@keyframes vb-spin-kf {
  to {
    transform: rotate(360deg);
  }
}

@media (max-width: 960px) {
  .vb-endpoint-grid,
  .vb-create-top,
  .vb-scope-grid {
    grid-template-columns: 1fr;
  }
}
</style>
