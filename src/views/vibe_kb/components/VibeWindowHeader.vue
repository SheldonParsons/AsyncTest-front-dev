<template>
  <header class="vb-win-header" :class="{ 'is-mac': isElectron && isMac, 'is-win': isElectron && !isMac }">
    <!-- macOS hiddenInset traffic light safe zone -->
    <div v-if="isElectron && isMac" class="vb-mac-traffic-reserve" />

    <!-- Brand + Project Selector -->
    <div class="vb-hdr-left no-drag">
      <div class="vb-hdr-brand">
        <span class="vb-brand-dot" aria-hidden="true" />
        <span class="vb-brand-name">AsyncTest Vibe</span>
        <span class="vb-brand-ver vb-mono">v2</span>
      </div>

      <div class="vb-hdr-divider" />

      <div class="vb-hdr-project">
        <VibeSelect
          :model-value="selectedProjectId"
          :options="projectOptions"
          placeholder="暂无授权项目"
          aria-label="切换知识库项目"
          size="sm"
          variant="dark"
          searchable
          search-placeholder="搜索项目…"
          :min-popover-width="240"
          @update:model-value="emit('update:selectedProjectId', Number($event))"
          @change="emit('projectChange', Number($event))"
        >
          <template #prefix>
            <FolderOpen :size="13" :stroke-width="2" />
          </template>
        </VibeSelect>
      </div>
    </div>

    <!-- Center Segmented Navigation Pills -->
    <nav class="vb-hdr-nav no-drag" aria-label="Vibe 工作区导航">
      <button
        v-for="tab in visibleTabs"
        :key="tab.key"
        type="button"
        class="vb-nav-pill"
        :class="{ active: activeTab === tab.key }"
        @click="emit('update:activeTab', tab.key)"
      >
        <component :is="tab.icon" :size="14" :stroke-width="1.9" />
        <span>{{ tab.label }}</span>
        <span v-if="tab.key === 'audit'" class="vb-audit-dot" title="专属审计权限" />
      </button>
    </nav>

    <!-- Right Status + User Badge + Windows Controls -->
    <div class="vb-hdr-right no-drag">
      <button
        v-if="canViewAudit && vectorCoverageLabel"
        type="button"
        class="vb-vec-chip"
        :class="{ 'is-ready': vectorHealthy, 'is-partial': !vectorHealthy }"
        title="查看向量索引与检索状态"
        @click="emit('update:activeTab', 'retrieval')"
      >
        <span class="vb-vec-dot" />
        <span class="vb-mono">{{ vectorCoverageLabel }}</span>
      </button>

      <div v-if="userLabel" class="vb-user-chip" :title="userTooltip">
        <UserRound :size="13" :stroke-width="2" />
        <span>{{ userLabel }}</span>
        <span v-if="canViewAudit" class="vb-role-pill">审计</span>
      </div>
    </div>

    <!-- Windows custom window controls matching mind/headers/index.vue -->
    <div v-if="isElectron && !isMac" class="vb-win-controls no-drag">
      <button type="button" class="vb-wc-btn" aria-label="最小化窗口" title="最小化" @click="controlWindow('minimize')">
        <Minus :size="14" :stroke-width="1.8" />
      </button>
      <button type="button" class="vb-wc-btn" aria-label="最大化或还原窗口" title="最大化/还原" @click="controlWindow('maximizeToggle')">
        <Maximize2 :size="12" :stroke-width="1.9" />
      </button>
      <button type="button" class="vb-wc-btn is-close" aria-label="关闭窗口" title="关闭" @click="controlWindow('close')">
        <X :size="14" :stroke-width="1.9" />
      </button>
    </div>
  </header>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import {
  BookOpen,
  Cpu,
  FolderOpen,
  Link2,
  Maximize2,
  Minus,
  ShieldCheck,
  Sparkles,
  UserRound,
  X,
} from '@/components/icons/lucide'
import VibeSelect, { type VibeSelectOption } from './VibeSelect.vue'
import type { KbProjectItem } from '../api'

export type VibeWorkspaceTab = 'workspace' | 'playground' | 'retrieval' | 'mcp' | 'audit'

const props = defineProps<{
  activeTab: VibeWorkspaceTab
  projects: KbProjectItem[]
  selectedProjectId: number
  isAdmin: boolean
  canViewAudit: boolean
  userLabel: string
  userUsername: string
  vectorCoverageLabel: string
  vectorHealthy: boolean
}>()

const emit = defineEmits<{
  'update:activeTab': [tab: VibeWorkspaceTab]
  'update:selectedProjectId': [projectId: number]
  projectChange: [projectId: number]
}>()

const route = useRoute()
const isElectron = import.meta.env.VITE_IS_ELECTRON === 'true'
const isMac = computed(() => window.electronAPI?.platform === 'darwin')
const windowKey = computed(() => {
  const raw = route.query.windowKey
  return typeof raw === 'string' && raw.trim() ? raw.trim() : 'vibe-workbench'
})

const duplicateNames = computed(() => {
  const counts = new Map<string, number>()
  for (const p of props.projects) {
    counts.set(p.name, (counts.get(p.name) || 0) + 1)
  }
  return new Set([...counts.entries()].filter(([, n]) => n > 1).map(([k]) => k))
})

const projectOptions = computed<VibeSelectOption<number>[]>(() =>
  props.projects.map((p) => ({
    value: p.project_id,
    label: duplicateNames.value.has(p.name) ? `${p.name} (#${p.project_id})` : p.name,
    sublabel: `项目 #${p.project_id}`,
    badge: `${p.doc_count} 篇`,
  })),
)

const visibleTabs = computed(() => {
  const base: Array<{ key: VibeWorkspaceTab; label: string; icon: any }> = [
    { key: 'workspace', label: '知识库', icon: BookOpen },
    { key: 'playground', label: '检索调试', icon: Sparkles },
  ]
  if (props.canViewAudit) {
    base.push({ key: 'retrieval', label: '向量与模型', icon: Cpu })
  }
  base.push({ key: 'mcp', label: 'MCP 接入', icon: Link2 })
  if (props.canViewAudit) {
    base.push({ key: 'audit', label: '审计中心', icon: ShieldCheck })
  }
  return base
})

const userTooltip = computed(() => {
  const parts = [props.userLabel]
  if (props.userUsername) parts.push(`@${props.userUsername}`)
  if (props.canViewAudit) parts.push('专属管理与审计权限')
  return parts.join(' · ')
})

function controlWindow(action: 'minimize' | 'maximizeToggle' | 'close') {
  void window.electronAPI?.wm?.control?.(windowKey.value, action)
}
</script>

<style scoped lang="scss">
.vb-win-header {
  height: 48px;
  flex: 0 0 48px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 0 14px;
  background: rgba(20, 20, 22, 0.88);
  backdrop-filter: saturate(180%) blur(20px);
  -webkit-backdrop-filter: saturate(180%) blur(20px);
  color: #ffffff;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  -webkit-app-region: drag;
  user-select: none;
  z-index: 40;
}

.no-drag {
  -webkit-app-region: no-drag;
}

.vb-mac-traffic-reserve {
  width: 72px;
  flex: 0 0 72px;
  height: 100%;
  -webkit-app-region: no-drag;
}

.vb-hdr-left {
  flex: 0 1 auto;
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.vb-hdr-brand {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  white-space: nowrap;
}

.vb-brand-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #10b981;
  box-shadow: 0 0 10px rgba(16, 185, 129, 0.75);
}

.vb-brand-name {
  font-family: "SF Pro Display", -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif;
  font-size: 13.5px;
  font-weight: 600;
  letter-spacing: -0.15px;
  color: #ffffff;
}

.vb-brand-ver {
  font-size: 10px;
  font-weight: 600;
  padding: 1px 6px;
  border-radius: 980px;
  background: rgba(16, 185, 129, 0.2);
  color: #6ee7b7;
}

.vb-hdr-divider {
  width: 1px;
  height: 16px;
  background: rgba(255, 255, 255, 0.14);
}

.vb-hdr-project {
  flex: 0 1 210px;
  width: 210px;
  min-width: 130px;
}

.vb-hdr-nav {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 3px;
  border-radius: 980px;
  background: rgba(255, 255, 255, 0.08);
}

.vb-nav-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 30px;
  padding: 0 12px;
  border: 0;
  border-radius: 980px;
  background: transparent;
  color: rgba(255, 255, 255, 0.72);
  font-size: 12.5px;
  font-weight: 500;
  letter-spacing: -0.12px;
  cursor: pointer;
  white-space: nowrap;
  transition: background-color 0.16s ease, color 0.16s ease;

  &:hover {
    color: #ffffff;
    background: rgba(255, 255, 255, 0.08);
  }

  &.active {
    background: #0071e3;
    color: #ffffff;
    font-weight: 600;
  }

  &:focus-visible {
    outline: 2px solid #2997ff;
    outline-offset: 2px;
  }
}

.vb-audit-dot {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: #10b981;
}

.vb-hdr-right {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  gap: 8px;
  margin-left: auto;
}

.vb-vec-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 26px;
  padding: 0 10px;
  border-radius: 980px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(255, 255, 255, 0.07);
  color: rgba(255, 255, 255, 0.84);
  font-size: 11px;
  cursor: pointer;
  white-space: nowrap;
  transition: background-color 0.15s ease;

  &:hover {
    background: rgba(255, 255, 255, 0.14);
  }

  .vb-vec-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: #f59e0b;
  }

  &.is-ready .vb-vec-dot {
    background: #10b981;
  }
}

.vb-user-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 28px;
  padding: 0 10px;
  border-radius: 980px;
  background: rgba(255, 255, 255, 0.08);
  color: rgba(255, 255, 255, 0.88);
  font-size: 12px;
  white-space: nowrap;
}

.vb-role-pill {
  font-size: 10px;
  font-weight: 600;
  padding: 1px 6px;
  border-radius: 980px;
  background: rgba(16, 185, 129, 0.24);
  color: #6ee7b7;

  &.is-admin {
    background: rgba(41, 151, 255, 0.24);
    color: #7cc4ff;
  }
}

.vb-win-controls {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  margin-left: 4px;
}

.vb-wc-btn {
  width: 30px;
  height: 28px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: rgba(255, 255, 255, 0.72);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: background-color 0.14s ease, color 0.14s ease;

  &:hover {
    background: rgba(255, 255, 255, 0.14);
    color: #ffffff;
  }

  &.is-close:hover {
    background: #e81123;
    color: #ffffff;
  }
}
@media (max-width: 1120px) {
  .vb-win-header {
    gap: 8px;
    padding: 0 10px;
  }

  .vb-brand-ver {
    display: none;
  }

  .vb-nav-pill {
    padding: 0 9px;
    font-size: 12px;
  }
}
</style>
