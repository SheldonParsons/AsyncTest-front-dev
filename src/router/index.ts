import { createRouter, createWebHistory, createMemoryHistory, createWebHashHistory } from 'vue-router'
import { readLocalAuthToken } from '@/utils/authNavigation'


///Users/sheldon/Documents/GithubProject/AsyncTest-front-dev/src/views/electron_views/dashboard.vue

const isElectronRouter = import.meta.env.VITE_IS_ELECTRON === 'true';
const vibeRoutes = [
  {
    path: '/vibe',
    name: 'vibeWorkbench',
    redirect: '/kb'
  },
  {
    path: '/vibe/knowledge',
    name: 'vibeKnowledge',
    redirect: '/kb'
  },
  {
    path: '/vibe/browser',
    name: 'vibeKnowledgeBrowser',
    redirect: '/kb'
  },
  {
    path: '/vibe/settings',
    name: 'vibeSettings',
    redirect: '/kb/mcp'
  },
  {
    path: '/vibe/settings/trace',
    name: 'vibeSettingsTrace',
    redirect: '/kb/mcp'
  },
  {
    path: '/vibe/chat',
    name: 'vibeChat',
    redirect: '/kb'
  },
  {
    path: '/kb',
    name: 'vibeKbWorkspace',
    component: () => import('@/views/vibe_kb/index.vue'),
    meta: { requiresVibeAuth: true, vibeTab: 'workspace' }
  },
  {
    path: '/kb/mcp',
    name: 'vibeKbMcpSettings',
    component: () => import('@/views/vibe_kb/index.vue'),
    meta: { requiresVibeAuth: true, vibeTab: 'mcp' }
  },
  {
    path: '/kb/playground',
    name: 'vibeKbPlayground',
    component: () => import('@/views/vibe_kb/index.vue'),
    meta: { requiresVibeAuth: true, vibeTab: 'playground' }
  },
  {
    path: '/kb/retrieval',
    name: 'vibeKbRetrieval',
    component: () => import('@/views/vibe_kb/index.vue'),
    meta: { requiresVibeAuth: true, vibeTab: 'retrieval' }
  },
  {
    path: '/kb/audit',
    name: 'vibeKbAudit',
    component: () => import('@/views/vibe_kb/index.vue'),
    meta: { requiresVibeAuth: true, vibeTab: 'audit' }
  },
  {
    path: '/kb/:projectId(\\d+)',
    name: 'vibeKbProject',
    component: () => import('@/views/vibe_kb/index.vue'),
    meta: { requiresVibeAuth: true, vibeTab: 'workspace' }
  },
  {
    path: '/kb/:projectId(\\d+)/doc/:pathMatch(.*)*',
    name: 'vibeKbDocument',
    component: () => import('@/views/vibe_kb/index.vue'),
    meta: { requiresVibeAuth: true, vibeTab: 'workspace' }
  }
]
const routes = [
  {
    path: '/',
    redirect: isElectronRouter ? '/dashboard' : '/login'
  },
  {
    path: '/dashboard',
    name: 'dashboard',
    component: () => import('@/views/electron_views/dashboard.vue')
  }, ...
  (isElectronRouter ? [{
    path: '/mindDashboard',
    name: 'mindDashboard',
    component: () => import('@/views/electron_views/mind/index.vue')
  },
  {
    path: '/mind',
    name: 'mind',
    component: () => import('@/mind/vue_views/index.vue')
  },
  {
    path: '/generator',
    name: 'generator',
    component: () => import('@/views/generator/index.vue')
  },
  {
    path: '/testbay',
    name: 'testbay',
    component: () => import('@testbay/ui/index.vue')
  }] : []),
  ...vibeRoutes,
  {
    path: '/login',
    name: 'login',
    component: () => import('@/components/FirstPage.vue'),
    meta: {
      title: 'AsyncTest - Asynchronous Way of Testing',
      keepAlive: false
    }
  },
  {
    path: '/home',
    name: 'home',
    component: () => import('@/views/home/homeIndex.vue'),
    children: [
      {
        path: '/home/main',
        name: 'main',
        component: () => import('@/views/home/main/mainView.vue'),
        children: [
          {
            path: '/home/main/project/interface/project/:project',
            name: 'interface',
            component: () => import('@/views/api/index.vue')
          },
          {
            path: '/home/main/project/case/project/:project',
            name: 'case',
            component: () => import('@/views/case/index.vue')
          },
          {
            path: '/home/main/project/:project/settings',
            name: 'settings',
            component: () => import('@/views/settings/index.vue'),
            children: [
              {
                path: '/home/main/project/:project/settings/source/database',
                name: 'settings_source_database',
                component: () => import('@/views/settings/source_management/database.vue')
              },
              {
                path: '/home/main/project/:project/settings/source/datasource',
                name: 'settings_source_datasource',
                component: () => import('@/views/settings/source_management/datasource.vue')
              },
              {
                path: '/home/main/project/:project/settings/source/files/:pathMatch(.*)*',
                name: 'settings_source_files',
                component: () => import('@/views/settings/source_management/files.vue')
              },
              {
                path: '/home/main/project/:project/settings/source/asyncexecutor',
                name: 'settings_asyncexecutor',
                component: () => import('@/views/settings/source_management/async_executor.vue')
              },
              {
                path: '/home/main/project/:project/settings/source/componenttest',
                name: 'settings_componenttest',
                component: () => import('@/views/settings/source_management/componenttest.vue')
              },
              {
                path: '/home/main/project/:project/settings/source/usertoken',
                name: 'settings_user_token',
                component: () => import('@/views/settings/source_management/user_api_token.vue')
              }
            ]
          },
          {
            path: '/home/main/project/ai/:project',
            name: 'ai',
            component: () => import('@/views/ai/index.vue'),
            children: [
              {
                path: '/home/main/project/audit/interface/project/:project/',
                name: 'audit',
                component: () => import('@/views/audit/index.vue')
              },
              {
                path: '/home/main/project/ai/application/arrange/project/:project/:application',
                name: 'ai_application_arrange',
                component: () => import('@/views/ai/application/arrange/index.vue')
              },
              {
                path: '/home/main/project/ai/requirement/project/:project/',
                name: 'ai_requirement_group',
                component: () => import('@/views/ai/requirement/index.vue')
              },
              {
                path: '/home/main/project/ai/requirement/project/:project/group/:group',
                name: 'ai_requirement',
                component: () => import('@/views/ai/requirement/requirement.vue')
              },
              {
                path: '/home/main/project/ai/application/conversation/project/:project/',
                name: 'application_conversation',
                component: () => import('@/views/ai//application/conversation/index.vue')
              },
              {
                path: '/home/main/project/ai/application/ground/project/:project',
                name: 'ai_application_ground',
                component: () => import('@/views/ai/application/index.vue')
              },
              {
                path: '/home/main/project/ai/custom/plugin/project/:project',
                name: 'ai_custom_plugin',
                component: () => import('@/views/ai/custom_plugin/index.vue')
              },
              {
                path: '/home/main/project/ai/knwoledge/project/:project',
                name: 'ai_knowledge',
                component: () => import('@/views/ai/knowledge/index.vue'),
                children: [
                  {
                    path: '/home/main/project/ai/knwoledge/base/project/:project/',
                    name: 'ai_knowledge_base',
                    component: () => import('@/views/ai/knowledge/base/index.vue')
                  },
                  {
                    path: '/home/main/project/ai/knwoledge/document/project/:project/:knowledge',
                    name: 'ai_knowledge_document',
                    component: () => import('@/views/ai/knowledge/document/index.vue')
                  },
                  {
                    path: '/home/main/project/ai/knwoledge/document/create/project/:project/:knowledge',
                    name: 'ai_knowledge_createdocument',
                    component: () => import('@/views/ai/knowledge/create_document/index.vue')
                  },
                  {
                    path: '/home/main/project/ai/knwoledge/document/segment/project/:project/:knowledge/:document',
                    name: 'ai_knowledge_document_segment',
                    component: () => import('@/views/ai/knowledge/segment/index.vue')
                  }
                ]
              }
            ]
          },
          {
            path: '/home/main/project/other/tools/:project',
            name: 'otherwise',
            component: () => import('@/views/otherwise/index.vue')
          },
          {
            path: '/home/main/project/other/reporting/:project',
            name: 'reporting',
            component: () => import('@/views/otherwise/reporting/index.vue')
          }
        ]
      },
      {
        path: '/home/project',
        name: 'project',
        component: () => import('@/views/home/project/projectView.vue')
      },
      {
        path: '/home/team', name: 'teamManagement',
        component: () => import('@/views/team/TeamPage.vue'), meta: { requiresTeamAuth: true },
      },
      {
        path: '/home/admin/users', name: 'globalUserManagement',
        component: () => import('@/views/team/GlobalUsersPage.vue'),
        meta: { requiresTeamAuth: true, teamCapability: 'manage_all_users' },
      },
      {
        path: '/home/admin/approvals', name: 'globalApprovalManagement',
        component: () => import('@/views/team/GlobalApprovalsPage.vue'),
        meta: { requiresTeamAuth: true, teamCapability: 'review_all_join_requests' },
      },
      {
        path: '/home/task',
        name: 'task',
        redirect: { name: 'teamManagement', query: { tab: 'approvals' } }
      },
    ]
  }
]
// src/router/index.ts
console.log("Router module loading..."); // 放在文件最顶行

// 使用更稳健的方式判断 Electron 环境
const isElectron = typeof window !== 'undefined' &&
  window.navigator.userAgent.toLowerCase().includes('electron');

console.log("Is Electron:", isElectron);

const router = createRouter({
  history: import.meta.env.SSR
    ? createMemoryHistory()
    : (isElectron ? createWebHashHistory() : createWebHistory()),
  routes
})

router.beforeEach(async (to, from) => {
  if (to.meta.requiresTeamAuth) {
    if (!readLocalAuthToken()) return { name: isElectron ? 'dashboard' : 'login' }
    const { isSessionAuthorized } = await import('@/utils/authNavigation')
    if (to.path === from.path && isSessionAuthorized()) return true
    const { fetchCurrentUserProfile } = await import('@/composables/useCurrentUserProfile')
    const profile = await fetchCurrentUserProfile(true)
    if (!profile) return { name: isElectron ? 'dashboard' : 'login' }
    const capability = to.meta.teamCapability as 'manage_all_users' | 'review_all_join_requests' | undefined
    if (capability && !profile.capabilities[capability]) return { name: 'teamManagement', query: to.query.windowKey ? { windowKey: to.query.windowKey } : {} }
    return true
  }
  if (!to.meta.requiresVibeAuth || readLocalAuthToken()) return true
  return {
    name: isElectron ? 'dashboard' : 'login',
    query: !isElectron && to.fullPath && to.fullPath !== '/' ? { redirect: to.fullPath } : {},
  }
})

export default router;
