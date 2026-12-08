<template>
  <div class="mcp-page">
    <header class="mcp-header">
      <div class="mcp-header-left">
        <button
          class="mcp-back-btn"
          type="button"
          aria-label="返回知识库工作台"
          @click="router.push('/kb')"
        >
          <ArrowLeft :size="16" :stroke-width="2" />
          <span>返回知识库</span>
        </button>
        <div class="mcp-title-group">
          <h1 class="mcp-title">MCP 接入与凭证管理</h1>
          <span class="mcp-subtitle">适用于 WorkBuddy · Codex · Antigravity · Cursor 等标准 MCP 客户端</span>
        </div>
      </div>
      <button
        class="mcp-icon-btn"
        type="button"
        aria-label="刷新 MCP 状态"
        title="刷新"
        :disabled="loading"
        @click="load"
      >
        <RefreshCw :size="16" :stroke-width="1.9" :class="{ spinning: loading }" />
      </button>
    </header>

    <main class="mcp-main">
      <div v-if="errorMsg" class="mcp-alert mcp-alert-error">
        <CircleAlert :size="16" :stroke-width="2" />
        <span>{{ errorMsg }}</span>
      </div>

      <section v-if="createdToken" class="mcp-token-banner">
        <div class="mcp-token-banner-head">
          <div class="mcp-token-banner-title">
            <CircleCheck :size="16" :stroke-width="2" />
            <span>个人 MCP Token 已生成（仅展示一次，请立即保存）</span>
          </div>
          <button
            class="mcp-icon-btn"
            type="button"
            aria-label="关闭 Token 提示"
            @click="createdToken = ''"
          >
            <X :size="15" :stroke-width="2" />
          </button>
        </div>
        <div class="mcp-code-row">
          <code class="mcp-token-code">{{ createdToken }}</code>
          <button class="mcp-btn-secondary" type="button" @click="copyText(createdToken, 'Token 已复制')">
            <Copy :size="14" :stroke-width="2" />
            <span>复制 Token</span>
          </button>
        </div>
      </section>

      <!-- Service Endpoint & Client Snippets -->
      <section class="mcp-card">
        <div class="mcp-card-head">
          <div class="mcp-card-title">
            <Link2 :size="16" :stroke-width="2" />
            <span>MCP 接入端点</span>
          </div>
          <span class="mcp-badge" :class="service?.enabled ? 'is-on' : 'is-off'">
            {{ service?.enabled ? '已启用' : '未启用' }}
          </span>
        </div>

        <div class="mcp-kv-grid">
          <div class="mcp-kv">
            <span class="mcp-k">Streamable HTTP Endpoint</span>
            <div class="mcp-code-row">
              <code>{{ endpointUrl }}</code>
              <button class="mcp-btn-secondary" type="button" @click="copyText(endpointUrl, '端点已复制')">
                <Copy :size="14" :stroke-width="2" />
                <span>复制</span>
              </button>
            </div>
          </div>
          <div class="mcp-kv">
            <span class="mcp-k">已授权项目 ({{ projects.length }})</span>
            <div class="mcp-project-pills">
              <span v-for="p in projects" :key="p.id" class="mcp-proj-pill">
                {{ p.name }} <em>#{{ p.id }}</em>
              </span>
              <span v-if="!projects.length" class="mcp-muted">当前账号暂无已授权项目</span>
            </div>
          </div>
        </div>

        <div class="mcp-snippet-box">
          <div class="mcp-snippet-tabs">
            <button
              v-for="tab in snippetTabs"
              :key="tab.key"
              type="button"
              class="mcp-tab"
              :class="{ active: activeSnippet === tab.key }"
              @click="activeSnippet = tab.key"
            >
              {{ tab.label }}
            </button>
            <button
              class="mcp-btn-secondary mcp-snippet-copy"
              type="button"
              @click="copyText(currentSnippet, '配置片段已复制')"
            >
              <Copy :size="14" :stroke-width="2" />
              <span>复制配置</span>
            </button>
          </div>
          <pre class="mcp-pre"><code>{{ currentSnippet }}</code></pre>
        </div>
      </section>

      <!-- Create Credential -->
      <section class="mcp-card">
        <div class="mcp-card-head">
          <div class="mcp-card-title">
            <Shield :size="16" :stroke-width="2" />
            <span>个人 MCP 凭证 ({{ credentials.length }})</span>
          </div>
        </div>

        <form class="mcp-create-form" @submit.prevent="handleCreate">
          <input
            v-model.trim="form.name"
            class="mcp-input"
            type="text"
            placeholder="凭证备注，例如：WorkBuddy MacBook"
            maxlength="64"
            required
          />
          <select v-model.number="form.expires_in_days" class="mcp-select" aria-label="凭证有效期">
            <option :value="30">30 天</option>
            <option :value="90">90 天</option>
            <option :value="365">365 天</option>
            <option :value="0">长期有效</option>
          </select>
          <div class="mcp-scopes">
            <label v-for="sc in scopeOptions" :key="sc" class="mcp-scope-item">
              <input v-model="form.scopes" type="checkbox" :value="sc" />
              <span>{{ sc }}</span>
            </label>
          </div>
          <button
            class="mcp-btn-primary"
            type="submit"
            :disabled="creating || !service?.enabled || !form.name || !form.scopes.length"
          >
            <Plus :size="15" :stroke-width="2.2" />
            <span>{{ creating ? '创建中...' : '新建凭证' }}</span>
          </button>
        </form>

        <div v-if="!credentials.length" class="mcp-empty">暂无个人 MCP 凭证，新建后即可在任意 MCP 客户端中接入知识库。</div>

        <div v-else class="mcp-table-wrap">
          <table class="mcp-table">
            <thead>
              <tr>
                <th>名称</th>
                <th>前缀</th>
                <th>权限</th>
                <th>状态</th>
                <th>最近使用</th>
                <th>创建时间</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="item in credentials" :key="item.id">
                <td class="mcp-cell-strong">{{ item.name }}</td>
                <td><code>{{ item.token_prefix }}...</code></td>
                <td>
                  <span v-for="sc in item.scopes" :key="sc" class="mcp-scope-tag">{{ sc }}</span>
                </td>
                <td>
                  <span class="mcp-badge" :class="item.status === 'active' ? 'is-on' : 'is-off'">
                    {{ item.status === 'active' ? '有效' : '已撤销' }}
                  </span>
                </td>
                <td class="mcp-muted">{{ formatTime(item.last_used_at) }}</td>
                <td class="mcp-muted">{{ formatTime(item.created_at) }}</td>
                <td>
                  <button
                    v-if="item.status === 'active'"
                    class="mcp-danger-btn"
                    type="button"
                    aria-label="撤销该凭证"
                    @click="handleRevoke(item)"
                  >
                    <Trash2 :size="14" :stroke-width="2" />
                    <span>撤销</span>
                  </button>
                  <span v-else class="mcp-muted">-</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </main>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import GlobalStatus from '@/global'
import {
  ArrowLeft,
  CircleAlert,
  CircleCheck,
  Copy,
  Link2,
  Plus,
  RefreshCw,
  Shield,
  Trash2,
  X,
} from '@/components/icons/lucide'
import {
  createMcpCredential,
  fetchMcpAccess,
  revokeMcpCredential,
  type McpCredentialItem,
  type McpServiceConfig,
} from './api'

const router = useRouter()
const loading = ref(false)
const creating = ref(false)
const errorMsg = ref('')
const createdToken = ref('')

const service = ref<McpServiceConfig | null>(null)
const projects = ref<Array<{ id: string; name: string }>>([])
const scopeOptions = ref<string[]>(['knowledge:read', 'knowledge:write'])
const credentials = ref<McpCredentialItem[]>([])

const form = reactive({
  name: '',
  scopes: ['knowledge:read', 'knowledge:write'] as string[],
  expires_in_days: 90,
})

const activeSnippet = ref<'json' | 'codex'>('json')
const snippetTabs = [
  { key: 'json' as const, label: 'WorkBuddy / Antigravity / Cursor (JSON)' },
  { key: 'codex' as const, label: 'Codex (TOML)' },
]

const endpointUrl = computed(() => {
  if (service.value?.public_url) return service.value.public_url
  if (service.value?.endpoint_url) return service.value.endpoint_url
  const origin = window.location.origin.startsWith('http')
    ? window.location.origin
    : GlobalStatus.get_product_host()
  return `${origin.replace(/\/$/, '')}/mcp`
})

const currentSnippet = computed(() => {
  const tokenPlaceholder = createdToken.value || '<YOUR_MCP_TOKEN>'
  const serverName = service.value?.server_name || 'asynctest-kb'
  if (activeSnippet.value === 'codex') {
    return `[mcp_servers.${serverName}]\nurl = "${endpointUrl.value}"\nbearer_token_env_var = "ASYNCTEST_KB_TOKEN"\n# export ASYNCTEST_KB_TOKEN="${tokenPlaceholder}"`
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

function notify(title: string, type: 'success' | 'error' = 'success') {
  if (window.$toast) {
    window.$toast({ title, type })
  }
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
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleString('zh-CN', { hour12: false })
}

async function load() {
  loading.value = true
  errorMsg.value = ''
  try {
    const data = await fetchMcpAccess()
    service.value = data.service
    projects.value = data.projects || []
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
  creating.value = true
  errorMsg.value = ''
  try {
    const res = await createMcpCredential({
      name: form.name,
      scopes: [...form.scopes],
      expires_in_days: form.expires_in_days,
    })
    createdToken.value = res.token
    form.name = ''
    notify('MCP 凭证已创建')
    await load()
  } catch (err: any) {
    errorMsg.value = err?.message || '创建 MCP 凭证失败'
  } finally {
    creating.value = false
  }
}

async function handleRevoke(item: McpCredentialItem) {
  if (!window.confirm(`确认撤销 MCP 凭证「${item.name}」吗？撤销后对应客户端将立即失效。`)) return
  errorMsg.value = ''
  try {
    await revokeMcpCredential(item.id)
    notify('凭证已撤销')
    await load()
  } catch (err: any) {
    errorMsg.value = err?.message || '撤销 MCP 凭证失败'
  }
}

onMounted(() => {
  void load()
})
</script>

<style scoped lang="scss">
.mcp-page {
  min-height: 100vh;
  background: #f6f8fb;
  color: #151923;
  display: flex;
  flex-direction: column;
}

.mcp-header {
  height: 56px;
  padding: 0 24px;
  background: #ffffff;
  border-bottom: 1px solid #e6ebf2;
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.mcp-header-left {
  display: flex;
  align-items: center;
  gap: 16px;
}

.mcp-back-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 32px;
  padding: 0 12px;
  border-radius: 8px;
  border: 1px solid #dbe2ec;
  background: #ffffff;
  color: #243042;
  font-size: 13px;
  cursor: pointer;

  &:hover {
    background: #f2f5fa;
  }
}

.mcp-title-group {
  display: flex;
  align-items: baseline;
  gap: 12px;
}

.mcp-title {
  margin: 0;
  font-size: 16px;
  font-weight: 600;
}

.mcp-subtitle {
  font-size: 12px;
  color: #6b7688;
}

.mcp-main {
  width: 100%;
  max-width: 980px;
  margin: 24px auto;
  padding: 0 20px 40px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.mcp-alert {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 14px;
  border-radius: 10px;
  font-size: 13px;
}

.mcp-alert-error {
  background: #fef2f2;
  color: #b91c1c;
  border: 1px solid #fecaca;
}

.mcp-token-banner {
  background: #ecfdf5;
  border: 1px solid #a7f3d0;
  border-radius: 12px;
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.mcp-token-banner-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.mcp-token-banner-title {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  font-weight: 600;
  color: #065f46;
}

.mcp-card {
  background: #ffffff;
  border: 1px solid #e6ebf2;
  border-radius: 12px;
  padding: 18px 20px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.mcp-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.mcp-card-title {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 14px;
  font-weight: 600;
}

.mcp-badge {
  font-size: 12px;
  padding: 2px 8px;
  border-radius: 999px;
  font-weight: 500;

  &.is-on {
    background: #ecfdf5;
    color: #047857;
  }

  &.is-off {
    background: #f1f5f9;
    color: #64748b;
  }
}

.mcp-kv-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 14px;
}

.mcp-kv {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.mcp-k {
  font-size: 12px;
  color: #64748b;
}

.mcp-code-row {
  display: flex;
  align-items: center;
  gap: 8px;

  code {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    padding: 7px 10px;
    border-radius: 8px;
    background: #f4f6fa;
    border: 1px solid #e5eaf2;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 12px;
  }
}

.mcp-token-code {
  background: #ffffff !important;
  color: #065f46;
}

.mcp-project-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.mcp-proj-pill {
  font-size: 12px;
  padding: 3px 8px;
  border-radius: 6px;
  background: #f1f5f9;
  color: #334155;

  em {
    font-style: normal;
    color: #64748b;
    margin-left: 4px;
  }
}

.mcp-snippet-box {
  border: 1px solid #e5eaf2;
  border-radius: 10px;
  overflow: hidden;
}

.mcp-snippet-tabs {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 8px 10px;
  background: #f8fafc;
  border-bottom: 1px solid #e5eaf2;
}

.mcp-tab {
  border: none;
  background: transparent;
  padding: 5px 10px;
  border-radius: 6px;
  font-size: 12px;
  color: #475569;
  cursor: pointer;

  &.active {
    background: #ffffff;
    color: #0f172a;
    font-weight: 600;
    box-shadow: 0 1px 2px rgba(15, 23, 42, 0.08);
  }
}

.mcp-snippet-copy {
  margin-left: auto;
}

.mcp-pre {
  margin: 0;
  padding: 12px 14px;
  background: #0f172a;
  color: #e2e8f0;
  font-size: 12px;
  line-height: 1.55;
  overflow-x: auto;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
}

.mcp-create-form {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}

.mcp-input,
.mcp-select {
  height: 34px;
  padding: 0 10px;
  border-radius: 8px;
  border: 1px solid #d7dfe9;
  font-size: 13px;
  background: #ffffff;
}

.mcp-input {
  flex: 1;
  min-width: 220px;
}

.mcp-scopes {
  display: flex;
  align-items: center;
  gap: 10px;
}

.mcp-scope-item {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
  color: #334155;
}

.mcp-btn-primary,
.mcp-btn-secondary,
.mcp-danger-btn,
.mcp-icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  border-radius: 8px;
  font-size: 12px;
  cursor: pointer;
}

.mcp-btn-primary {
  height: 34px;
  padding: 0 14px;
  border: none;
  background: #1d4ed8;
  color: #ffffff;
  font-weight: 500;

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
}

.mcp-btn-secondary {
  height: 30px;
  padding: 0 10px;
  border: 1px solid #d7dfe9;
  background: #ffffff;
  color: #1e293b;

  &:hover {
    background: #f1f5f9;
  }
}

.mcp-icon-btn {
  width: 32px;
  height: 32px;
  border: 1px solid #dbe2ec;
  background: #ffffff;
  color: #334155;
}

.mcp-danger-btn {
  height: 28px;
  padding: 0 9px;
  border: 1px solid #fecaca;
  background: #fff5f5;
  color: #dc2626;
}

.mcp-table-wrap {
  overflow-x: auto;
}

.mcp-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 13px;

  th,
  td {
    text-align: left;
    padding: 10px 8px;
    border-bottom: 1px solid #eef2f6;
  }

  th {
    font-size: 12px;
    color: #64748b;
    font-weight: 500;
  }
}

.mcp-cell-strong {
  font-weight: 500;
}

.mcp-scope-tag {
  display: inline-block;
  margin-right: 4px;
  padding: 1px 6px;
  border-radius: 4px;
  background: #eff6ff;
  color: #1d4ed8;
  font-size: 11px;
}

.mcp-muted {
  color: #64748b;
  font-size: 12px;
}

.mcp-empty {
  padding: 20px;
  text-align: center;
  color: #64748b;
  font-size: 13px;
  background: #f8fafc;
  border-radius: 8px;
}

.spinning {
  animation: mcp-spin 0.9s linear infinite;
}

@keyframes mcp-spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
