<template>
  <div class="vibe-root vb-app-shell">
    <!-- Native Headerless Frosted Dark Glass Top Bar -->
    <VibeWindowHeader
      :active-tab="activeTab"
      :projects="projects"
      :selected-project-id="selectedProjectId"
      :is-admin="isAdmin"
      :can-view-audit="canViewAudit"
      :user-label="userLabel"
      :user-username="userUsername"
      :vector-coverage-label="vectorCoverageLabel"
      :vector-healthy="vectorHealthy"
      @update:active-tab="handleTabSwitch"
      @update:selected-project-id="selectedProjectId = $event"
      @project-change="handleProjectChange"
    />

    <div v-if="bootError" class="vb-boot-err">
      <CircleAlert :size="15" :stroke-width="2" />
      <span>{{ bootError }}</span>
      <button type="button" class="vb-btn vb-btn--sm" @click="bootstrap">重试</button>
    </div>

    <!-- Main Multi-View Body (Keep KnowledgeWorkspace mounted to preserve active doc & draft) -->
    <main class="vb-shell-body">
      <KnowledgeWorkspace
        v-show="activeTab === 'workspace'"
        ref="workspaceRef"
        :project-id="selectedProjectId"
        :can-view-audit="canViewAudit"
        @switch-tab="handleTabSwitch"
      />

      <RetrievalPlayground
        v-if="activeTab === 'playground'"
        :project-id="selectedProjectId"
        @open-hit="openDocFromExternal"
      />

      <RetrievalSettingsPanel
        v-if="activeTab === 'retrieval' && canViewAudit"
        :project-id="selectedProjectId"
        :is-admin="canViewAudit"
        @status-updated="vectorStatus = $event"
      />

      <McpSettings
        v-if="activeTab === 'mcp'"
        embedded
      />

      <AuditCenterPanel
        v-if="activeTab === 'audit' && canViewAudit"
        :project-id="selectedProjectId"
        :can-view-audit="canViewAudit"
        @open-doc="openDocFromAudit"
        @docs-mutated="onDocsMutated"
      />
    </main>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { CircleAlert } from '@/components/icons/lucide'
import { useCurrentUserProfile } from '@/composables/useCurrentUserProfile'
import VibeWindowHeader, { type VibeWorkspaceTab } from './components/VibeWindowHeader.vue'
import KnowledgeWorkspace from './components/KnowledgeWorkspace.vue'
import RetrievalPlayground from './components/RetrievalPlayground.vue'
import RetrievalSettingsPanel from './components/RetrievalSettingsPanel.vue'
import AuditCenterPanel from './components/AuditCenterPanel.vue'
import McpSettings from './McpSettings.vue'
import {
  fetchProjectEmbeddingStatus,
  listKbProjectsWithMeta,
  type KbEmbeddingStatus,
  type KbPermissions,
  type KbProjectItem,
} from './api'

const route = useRoute()
const router = useRouter()
const { profile, fetchProfile } = useCurrentUserProfile()

const workspaceRef = ref<InstanceType<typeof KnowledgeWorkspace> | null>(null)
const projects = ref<KbProjectItem[]>([])
const selectedProjectId = ref<number>(0)
const bootError = ref('')
const serverPermissions = ref<KbPermissions>({ is_admin: false, can_view_audit: false })
const vectorStatus = ref<KbEmbeddingStatus | null>(null)

const activeTab = ref<VibeWorkspaceTab>('workspace')

const canViewAudit = computed(() => serverPermissions.value.can_view_audit)

const isAdmin = computed(() => serverPermissions.value.is_admin && serverPermissions.value.can_view_audit)

const userLabel = computed(
  () => profile.value?.display_name || profile.value?.nick_name || profile.value?.username || '',
)

const userUsername = computed(() => profile.value?.username || '')

const vectorCoverageLabel = computed(() => {
  if (!canViewAudit.value) return ''
  const st = vectorStatus.value
  if (!st) return ''
  if (!st.embedding.enabled) return '纯词法模式'
  if (st.missing_chunks === 0) return `向量 ${st.coverage_pct}%`
  return `向量 ${st.coverage_pct}% · 缺 ${st.missing_chunks}`
})

const vectorHealthy = computed(() => {
  const st = vectorStatus.value
  return Boolean(st && st.embedding.enabled && st.missing_chunks === 0)
})

function preservedQuery(extra: Record<string, string | undefined> = {}): Record<string, string> {
  const out: Record<string, string> = {}
  const wk = typeof route.query.windowKey === 'string' ? route.query.windowKey : ''
  if (wk) out.windowKey = wk
  for (const [k, v] of Object.entries(extra)) {
    if (v) out[k] = v
  }
  return out
}

function resolveTabFromRoute(): VibeWorkspaceTab {
  const metaTab = route.meta.vibeTab as VibeWorkspaceTab | undefined
  if (metaTab && ['workspace', 'playground', 'retrieval', 'mcp', 'audit'].includes(metaTab)) {
    return metaTab
  }
  if (route.path === '/kb/mcp') return 'mcp'
  if (route.path === '/kb/playground') return 'playground'
  if (route.path === '/kb/retrieval') return 'retrieval'
  if (route.path === '/kb/audit') return 'audit'
  return 'workspace'
}

function isExclusiveTab(tab: VibeWorkspaceTab): boolean {
  return tab === 'audit' || tab === 'retrieval'
}

function handleTabSwitch(tab: VibeWorkspaceTab) {
  if (isExclusiveTab(tab) && !canViewAudit.value) return
  activeTab.value = tab
  const q = preservedQuery()
  if (tab === 'mcp') {
    if (route.path !== '/kb/mcp') void router.replace({ path: '/kb/mcp', query: q })
  } else if (tab === 'playground') {
    if (route.path !== '/kb/playground') void router.replace({ path: '/kb/playground', query: q })
  } else if (tab === 'retrieval') {
    if (route.path !== '/kb/retrieval') void router.replace({ path: '/kb/retrieval', query: q })
  } else if (tab === 'audit') {
    if (route.path !== '/kb/audit') void router.replace({ path: '/kb/audit', query: q })
  } else {
    const target = selectedProjectId.value ? `/kb/${selectedProjectId.value}` : '/kb'
    if (!route.path.startsWith(`/kb/${selectedProjectId.value}/doc/`) && route.path !== target) {
      void router.replace({ path: target, query: q })
    }
  }
}

async function refreshVectorStatus() {
  if (!canViewAudit.value || !selectedProjectId.value) {
    vectorStatus.value = null
    return
  }
  try {
    vectorStatus.value = await fetchProjectEmbeddingStatus(selectedProjectId.value)
  } catch {
    vectorStatus.value = null
  }
}

function handleProjectChange(projectId: number) {
  selectedProjectId.value = projectId
  void refreshVectorStatus()
  if (activeTab.value === 'workspace' && projectId) {
    void router.replace({ path: `/kb/${projectId}`, query: preservedQuery() })
  }
}

async function onDocsMutated() {
  await refreshProjectsListOnly()
  void workspaceRef.value?.refreshTree()
  void refreshVectorStatus()
}

async function refreshProjectsListOnly() {
  try {
    const res = await listKbProjectsWithMeta()
    projects.value = res.projects
    serverPermissions.value = res.permissions
  } catch {
    // non-fatal
  }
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

function parseLineHash(hash: string): { start: number; end: number } | null {
  const m = /^#L(\d+)(?:-L?(\d+))?$/i.exec((hash || '').trim())
  if (!m) return null
  const s = Math.max(1, Number(m[1]))
  const e = m[2] ? Math.max(s, Number(m[2])) : s
  return { start: s, end: e }
}

async function syncDeepLinkFromRoute() {
  const tab = resolveTabFromRoute()
  activeTab.value = isExclusiveTab(tab) && !canViewAudit.value ? 'workspace' : tab

  const routeProj = Number(route.params.projectId || 0)
  if (routeProj && projects.value.some((p) => p.project_id === routeProj)) {
    selectedProjectId.value = routeProj
  }
  const docPath = decodeDocRoutePath(route.params.pathMatch as string | string[] | undefined)
  if (docPath && selectedProjectId.value) {
    activeTab.value = 'workspace'
    await nextTick()
    const revNum = route.query.rev ? Number(route.query.rev) : null
    const range = parseLineHash(route.hash)
    await workspaceRef.value?.openDocument(docPath, revNum && revNum > 0 ? revNum : null, Boolean(range), range)
  }
}

async function openDocFromExternal(payload: { path: string; rev: number; start: number; end: number }) {
  activeTab.value = 'workspace'
  await nextTick()
  await workspaceRef.value?.openDocument(payload.path, payload.rev, true, {
    start: payload.start,
    end: payload.end,
  })
}

async function openDocFromAudit(payload: { path: string; rev: number }) {
  activeTab.value = 'workspace'
  await nextTick()
  await workspaceRef.value?.openDocument(payload.path, payload.rev, true, null)
}

async function bootstrap() {
  bootError.value = ''
  activeTab.value = resolveTabFromRoute()
  try {
    const [, projRes] = await Promise.all([
      fetchProfile().catch(() => null),
      listKbProjectsWithMeta(),
    ])
    projects.value = projRes.projects
    serverPermissions.value = projRes.permissions

    if (isExclusiveTab(activeTab.value) && !serverPermissions.value.can_view_audit) {
      activeTab.value = 'workspace'
      void router.replace({ path: '/kb', query: preservedQuery() })
    }

    const routeProj = Number(route.params.projectId || 0)
    if (routeProj && projects.value.some((p) => p.project_id === routeProj)) {
      selectedProjectId.value = routeProj
    } else if (!selectedProjectId.value && projects.value.length) {
      selectedProjectId.value = projects.value[0].project_id
    }

    await refreshVectorStatus()
    await syncDeepLinkFromRoute()
  } catch (err: any) {
    bootError.value = err?.message || '初始化 Vibe 知识库失败'
  }
}

let removeAuthLoginListener: (() => void) | null = null

onMounted(() => {
  void bootstrap()

  if (window.electronAPI?.on) {
    removeAuthLoginListener = window.electronAPI.on('auth:login', () => {
      void bootstrap()
    })
  }
})

onBeforeUnmount(() => {
  removeAuthLoginListener?.()
  removeAuthLoginListener = null
})

watch(
  () => [route.path, route.query.rev, route.hash],
  () => {
    const nextTab = resolveTabFromRoute()
    if (isExclusiveTab(nextTab) && !canViewAudit.value) {
      activeTab.value = 'workspace'
      void router.replace({ path: '/kb', query: preservedQuery() })
      return
    }
    if (nextTab !== activeTab.value) {
      activeTab.value = nextTab
    }
  },
)
</script>

<style lang="scss">
@import './vibe-tokens.scss';
</style>

<style scoped lang="scss">
.vb-app-shell {
  height: 100vh;
  width: 100%;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: #f5f5f7;
}

.vb-boot-err {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 18px;
  background: rgba(217, 45, 32, 0.09);
  color: #b42318;
  font-size: 12.5px;

  button {
    margin-left: auto;
  }
}

.vb-shell-body {
  flex: 1;
  min-height: 0;
  min-width: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
</style>
