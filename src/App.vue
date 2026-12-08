<template>
  <div style="height: 100%;display: flex;flex-direction: column;">
    <div class="header-affix" v-if="flag && route.path !== '/login' && isMainWindow" @mouseenter="switchWindowBtn(true)"
      @mouseleave="switchWindowBtn(false)">
      <div class="drag-layer"></div>
      <commonHeader ref="commonHeaderRef" @up="upZIndex" class="ui-layer" />
    </div>
    <router-view v-if="flag" class="main-router" @doubleCheckLoginStatus="check_login_status" />
    <ToastView ref="toastRef" />
    <BackupPasswordPrompt />
    <UpdateDialog v-if="isMainWindow"></UpdateDialog>
  </div>
</template>
<script setup lang="ts">
import "@/assets/scss/team-glass.scss";
import BackupPasswordPrompt from "@/components/layout/dialogs/BackupPasswordPrompt.vue";
import commonHeader from "./components/layout/headers/commonHeader.vue";
import { useRoute, useRouter } from 'vue-router'
import { onBeforeUnmount, onMounted, ref, computed } from "vue";
import ToastView from '@/views/api/public_dialog/motion_dev_component/toast_animation.vue'
import UpdateDialog from "@/views/electron_views/global/UpdateDialog.vue";
import {
  clearLocalAuthState,
  navigateToUnauthenticated,
  refreshLocalAuthState,
} from '@/utils/authNavigation'

const upHeaderZIndex = ref(false);
const isElectron = import.meta.env.VITE_IS_ELECTRON === 'true';
const isVibeWorkbench = computed(() => route.path === '/kb' || route.path.startsWith('/kb/') || route.path === '/vibe' || route.path.startsWith('/vibe/'));
const isMainWindow = computed(() => !isVibeWorkbench.value && (route.query.windowKey || 'main') === 'main');
const toastRef = ref()
const commonHeaderRef = ref()
const route = useRoute()
const router = useRouter()
const flag = ref(false);
let removeVibeAuthLogoutListener: (() => void) | null = null
let removeVibeAuthLoginListener: (() => void) | null = null

onMounted(async () => {
  // 等首个真实路由解析完成，避免子窗口短暂挂载主窗口 header 并触发认证请求。
  await router.isReady()
  flag.value = true;
  // 全局挂载方法，供全项目调用
  if (toastRef.value?.showToast) {
    // @ts-ignore
    window.$toast = toastRef.value.showToast
  }
  // 全局挂载 commonHeader 更新登录状态的方法
  // @ts-ignore
  window.$updateHeaderLoginStatus = () => {
    commonHeaderRef.value?.updateLoginStatus()
  }

  refreshLocalAuthState()
  if (isElectron && window.electronAPI?.on) {
    removeVibeAuthLogoutListener = window.electronAPI.on('auth:logout', () => {
      clearLocalAuthState()
      if (!isVibeWorkbench.value) return
      void navigateToUnauthenticated({ forceVibe: true })
    })
    removeVibeAuthLoginListener = window.electronAPI.on('auth:login', () => {
      if (!isVibeWorkbench.value) return
      refreshLocalAuthState()
    })
  }
});

onBeforeUnmount(() => {
  removeVibeAuthLogoutListener?.()
  removeVibeAuthLogoutListener = null
  removeVibeAuthLoginListener?.()
  removeVibeAuthLoginListener = null
})

function check_login_status() {
  commonHeaderRef.value?.updateLoginStatus()
}

function switchWindowBtn(open: boolean) {
  if (window.electronAPI && isElectron) {
    window.electronAPI.toggleTrafficLights(open);
  }
}

function upZIndex(flag: boolean) {
  upHeaderZIndex.value = flag;
}

</script>

<style lang="scss">
#app {
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
}

// .header-affix {
//   width: 100%;
//   border-bottom: 1px solid rgba(0, 0, 0, 0.07);
//   -webkit-app-region: no-drag;
// }

.header-affix {
  width: 100%;
  height: 55px;
  flex: 0 0 55px;
  box-sizing: border-box;
  /* 固定外框高度，避免路由内容的 100vh 或最小高度挤压公共顶栏。 */
  position: relative;
  background-color: transparent;
  /* 这一层必须是 no-drag，否则 mouseenter 会被拦截 */
  -webkit-app-region: no-drag;
  border-bottom: 1px solid rgba(0, 0, 0, 0.07);
  z-index: 100;
}

/* 仅约束带公共顶栏的页面；登录页和独立 Vibe 窗口保留原布局。 */
.header-affix + .main-router {
  flex: 1 1 0;
  min-height: 0;
  min-width: 0;
}

</style>
