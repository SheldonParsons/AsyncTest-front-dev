<template>
  <section class="mp-root">
    <div class="mp-head">
      <h3>掌测舱 MCP 配置</h3>
      <p>把下面的配置复制到你的 Agent，即可直接连接掌测舱 MCP 并使用全部能力。</p>
    </div>

    <div class="mp-toolbar">
      <div class="mp-format">
        <button type="button" :class="{ 'is-active': format === 'stdio' }" @click="format = 'stdio'">通用 stdio JSON</button>
        <button type="button" :class="{ 'is-active': format === 'codex' }" @click="format = 'codex'">Codex TOML</button>
      </div>
      <button class="mp-copy" type="button" :disabled="!configText" @click="copyConfig">
        {{ copied ? '已复制' : '复制配置' }}
      </button>
    </div>

    <p v-if="loading" class="mp-hint">正在读取当前实例配置…</p>
    <p v-else-if="error" class="mp-error" role="alert">{{ error }}</p>
    <template v-else-if="config">
      <pre class="mp-code">{{ configText }}</pre>
      <p class="mp-hint">{{ config.note }}</p>
      <p v-if="!config.targetExists" class="mp-warn" role="alert">当前未检测到掌测舱运行时，配置已生成但连接会失败。</p>
    </template>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';

type McpConfig = {
  serverName: string;
  transport: string;
  mode: string;
  command: string;
  args: string[];
  env: Record<string, string>;
  stdioJsonText: string;
  codexToml: string;
  note: string;
  targetExists: boolean;
};

const config = ref<McpConfig | null>(null);
const loading = ref(true);
const error = ref('');
const copied = ref(false);
const format = ref<'stdio' | 'codex'>('stdio');

const configText = computed(() => (
  format.value === 'stdio' ? (config.value?.stdioJsonText ?? '') : (config.value?.codexToml ?? '')
));

async function loadConfig() {
  loading.value = true;
  error.value = '';
  try {
    const reply = await (window as any).electronAPI?.testbay?.mcpConfig?.();
    if (!reply?.stdioJsonText) throw new Error('主进程未返回 MCP 配置');
    config.value = reply as McpConfig;
  } catch (e: any) {
    error.value = `读取 MCP 配置失败：${e?.message || e}`;
  } finally {
    loading.value = false;
  }
}

async function copyConfig() {
  if (!configText.value) return;
  try {
    await navigator.clipboard.writeText(configText.value);
    copied.value = true;
    window.setTimeout(() => { copied.value = false; }, 1800);
  } catch {
    copied.value = false;
  }
}

onMounted(() => { void loadConfig(); });
</script>

<style scoped>
.mp-root { display: flex; flex-direction: column; gap: 12px; }
.mp-head h3 { margin: 0 0 5px; font-size: 13px; font-weight: 600; color: #111827; }
.mp-head p { margin: 0; font-size: 11px; color: #9ca3af; }
.mp-toolbar { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.mp-format { display: inline-flex; padding: 2px; border: 1px solid #e5e7eb; border-radius: 9px; background: #f9fafb; }
.mp-format button { height: 26px; padding: 0 10px; border: 0; border-radius: 7px; background: transparent; color: #6b7280; font-size: 11px; font-family: inherit; cursor: pointer; }
.mp-format button.is-active { background: #fff; color: #059669; font-weight: 700; box-shadow: 0 1px 3px rgba(15,23,42,.08); }
.mp-copy { height: 30px; padding: 0 12px; border: 1px solid #10b981; border-radius: 8px; background: #10b981; color: #fff; font-size: 11px; font-weight: 600; cursor: pointer; }
.mp-copy:disabled { opacity: .5; cursor: not-allowed; }
.mp-code { max-height: 420px; overflow: auto; margin: 0; padding: 14px 16px; border: 1px solid #e5e7eb; border-radius: 12px; background: #0f172a; color: #d1fae5; font-family: Consolas, 'Courier New', monospace; font-size: 11px; line-height: 1.6; white-space: pre-wrap; word-break: break-all; }
.mp-hint { margin: 0; font-size: 11px; color: #9ca3af; }
.mp-error, .mp-warn { margin: 0; padding: 9px 12px; border-radius: 8px; font-size: 11px; background: #fef2f2; border: 1px solid #fecaca; color: #b91c1c; }
@media (max-width: 760px) { .mp-toolbar { flex-direction: column; align-items: stretch; } .mp-copy { align-self: flex-start; } }
</style>
