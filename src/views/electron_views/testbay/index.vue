<template>
  <div class="tb-skeleton">
    <header class="tb-titlebar">
      <div class="tb-brand">
        <span class="tb-mark" aria-hidden="true">A</span>
        <div class="tb-brand-text">
          <strong>掌测舱</strong>
          <small>Android 设备调试</small>
        </div>
      </div>
      <span class="tb-badge" :class="statusClass">{{ badgeText }}</span>
    </header>

    <main class="tb-body">
      <section class="tb-card">
        <div class="tb-card-head">
          <h2>批 0 · 契约自检</h2>
          <p>验证 Renderer → Main → 掌测舱 MCP 链路是否打通</p>
        </div>

        <div class="tb-actions">
          <button class="tb-btn tb-btn-primary" :disabled="loading" @click="runEnvCheck">
            <span v-if="loading" class="tb-spinner" aria-hidden="true"></span>
            {{ loading ? '正在检查…' : '环境自检' }}
          </button>
          <button class="tb-btn tb-btn-ghost" :disabled="loading" @click="loadStatus">刷新状态</button>
        </div>

        <div v-if="error" class="tb-alert tb-alert-error" role="alert">{{ error }}</div>

        <div class="tb-status">
          <div><span>运行时</span><code>{{ runtime.status?.mode ?? '—' }}</code></div>
          <div><span>进程</span><code>{{ runtime.status?.running ? '运行中 #' + runtime.status.pid : '未启动' }}</code></div>
          <div><span>握手</span><code>{{ runtime.status?.initialized ? '已初始化' : '未初始化' }}</code></div>
          <div><span>目标</span><code>{{ runtime.status?.targetExists ? '可用' : '缺失' }}</code></div>
        </div>

        <div v-if="result" class="tb-result">
          <div class="tb-result-head">
            <span>环境自检结果</span>
            <span class="tb-result-flag" :class="result.ok ? 'ok' : 'bad'">{{ result.ok ? 'READY' : 'ERROR' }}</span>
          </div>
          <pre>{{ prettyResult }}</pre>
        </div>
      </section>
    </main>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';

type Status = {
  running: boolean;
  pid: number | null;
  initialized: boolean;
  mode: string;
  command: string;
  args: string[];
  cwd: string;
  targetExists: boolean;
  pending: number;
  lastError: string | null;
  stderrTail: string[];
};
type CallResult = { ok: boolean; data: any; error: { code: string; message: string } | null };

const api = () => (window as any).electronAPI?.testbay;
const loading = ref(false);
const result = ref<CallResult | null>(null);
const error = ref('');
const runtime = ref<{ status: Status | null }>({ status: null });

const prettyResult = computed(() => {
  try { return JSON.stringify(result.value?.data ?? result.value?.error, null, 2); }
  catch { return String(result.value?.data); }
});

const statusClass = computed(() => {
  if (!runtime.value.status) return 'idle';
  if (!runtime.value.status.targetExists) return 'bad';
  return runtime.value.status.running ? 'ok' : 'idle';
});

const badgeText = computed(() => {
  const s = runtime.value.status;
  if (!s) return '未检查';
  if (!s.targetExists) return '目标缺失';
  if (s.running) return s.initialized ? '链路就绪' : '进程运行中';
  return '待启动';
});

async function loadStatus() {
  try {
    runtime.value.status = (await api()?.status()) ?? null;
  } catch (e: any) {
    error.value = `读取状态失败: ${e?.message || e}`;
  }
}

async function runEnvCheck() {
  if (!api()) {
    error.value = '当前不是 Electron 环境，无法调用掌测舱 MCP';
    return;
  }
  loading.value = true;
  error.value = '';
  result.value = null;
  try {
    const reply: CallResult = await api().call('cwz_env_check', {});
    result.value = reply;
    if (!reply.ok) error.value = reply.error?.message || '环境自检失败';
  } catch (e: any) {
    error.value = `调用失败: ${e?.message || e}`;
  } finally {
    loading.value = false;
    await loadStatus();
  }
}

onMounted(loadStatus);
</script>

<style scoped>
.tb-skeleton { min-height: 100vh; display: flex; flex-direction: column; background: linear-gradient(135deg, #f8fafc 0%, #f1f5f9 100%); font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'Microsoft YaHei', sans-serif; color: #1f2937; }
.tb-titlebar { height: 44px; flex: 0 0 44px; display: flex; align-items: center; justify-content: space-between; padding: 0 16px; background: #ffffff; border-bottom: 1px solid #e5e7eb; }
.tb-brand { display: flex; align-items: center; gap: 10px; }
.tb-mark { display: inline-flex; align-items: center; justify-content: center; width: 24px; height: 24px; border-radius: 7px; background: #10b981; color: #fff; font-weight: 800; font-size: 14px; }
.tb-brand-text { display: flex; align-items: baseline; gap: 8px; }
.tb-brand-text strong { font-size: 13px; font-weight: 600; }
.tb-brand-text small { font-size: 10px; color: #6b7280; }
.tb-badge { padding: 2px 8px; border-radius: 8px; font-size: 10px; background: #f3f4f6; color: #6b7280; }
.tb-badge.ok { background: #d1fae5; color: #065f46; }
.tb-badge.bad { background: #fee2e2; color: #b91c1c; }
.tb-body { flex: 1; padding: 24px; overflow: auto; }
.tb-card { max-width: 900px; margin: 0 auto; background: #fff; border: 1px solid #e5e7eb; border-radius: 12px; padding: 24px; box-shadow: 0 8px 20px rgba(15,23,42,.06); }
.tb-card-head h2 { margin: 0 0 4px; font-size: 16px; font-weight: 700; color: #111827; }
.tb-card-head p { margin: 0 0 18px; font-size: 12px; color: #6b7280; }
.tb-actions { display: flex; gap: 10px; margin-bottom: 18px; }
.tb-btn { height: 36px; padding: 0 14px; border-radius: 10px; font-size: 12px; font-weight: 600; cursor: pointer; display: inline-flex; align-items: center; gap: 8px; transition: .18s ease; }
.tb-btn:disabled { opacity: .55; cursor: not-allowed; }
.tb-btn-primary { border: 1px solid #10b981; background: #10b981; color: #fff; }
.tb-btn-primary:hover:not(:disabled) { background: #059669; }
.tb-btn-ghost { border: 1px solid #d1d5db; background: #fff; color: #1f2937; }
.tb-btn-ghost:hover:not(:disabled) { border-color: rgba(16,185,129,.3); }
.tb-spinner { width: 12px; height: 12px; border: 2px solid rgba(255,255,255,.5); border-top-color: #fff; border-radius: 50%; animation: tb-spin .7s linear infinite; }
@keyframes tb-spin { to { transform: rotate(360deg); } }
.tb-alert { border-radius: 8px; padding: 10px 12px; font-size: 12px; margin-bottom: 16px; }
.tb-alert-error { background: #fef2f2; border: 1px solid #fecaca; color: #b91c1c; }
.tb-status { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px 24px; margin-bottom: 18px; }
.tb-status > div { display: flex; justify-content: space-between; align-items: baseline; padding: 8px 10px; background: #f9fafb; border-radius: 8px; }
.tb-status span { font-size: 11px; color: #6b7280; }
.tb-status code { font-size: 11px; color: #1f2937; font-family: Consolas, monospace; }
.tb-result { border: 1px solid #e5e7eb; border-radius: 10px; overflow: hidden; }
.tb-result-head { display: flex; justify-content: space-between; align-items: center; padding: 8px 12px; background: #f9fafb; border-bottom: 1px solid #e5e7eb; font-size: 12px; font-weight: 600; }
.tb-result-flag { font-size: 10px; padding: 2px 8px; border-radius: 8px; }
.tb-result-flag.ok { background: #d1fae5; color: #065f46; }
.tb-result-flag.bad { background: #fee2e2; color: #b91c1c; }
.tb-result pre { margin: 0; padding: 12px; max-height: 360px; overflow: auto; font-family: Consolas, monospace; font-size: 11px; line-height: 1.5; color: #374151; background: #fff; }
@media (prefers-reduced-motion: reduce) { .tb-spinner { animation: none; } }
</style>
