<template>
  <section class="lp-root">
    <div class="lp-head">
      <div>
        <h3>运行日志</h3>
        <p class="lp-sub">记录本次会话中掌测舱工具的调用结果（最多 200 条）。</p>
      </div>
      <button class="lp-btn" type="button" :disabled="!logs.length" @click="emit('clear')">清空</button>
    </div>

    <div class="lp-list">
      <p v-if="!logs.length" class="lp-empty">尚无工具调用记录</p>
      <div v-for="entry in logs" :key="entry.id" class="lp-item" :class="entry.ok ? 'is-ok' : 'is-fail'">
        <span class="lp-time">{{ entry.at }}</span>
        <span class="lp-name">{{ entry.name }}</span>
        <span class="lp-state">{{ entry.ok ? '成功' : '失败' }}</span>
        <span class="lp-detail">{{ entry.detail }}</span>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
type LogEntry = { id: number; at: string; name: string; ok: boolean; detail: string };

defineProps<{ logs: LogEntry[] }>();
const emit = defineEmits<{ clear: [] }>();
</script>

<style scoped>
.lp-root { display: flex; flex-direction: column; gap: 12px; }
.lp-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
.lp-head h3 { margin: 0 0 4px; font-size: 13px; font-weight: 600; color: #111827; }
.lp-sub { margin: 0; font-size: 11px; color: #9ca3af; }
.lp-btn { flex: none; height: 30px; padding: 0 10px; border: 1px solid #d1d5db; border-radius: 8px; background: #fff; color: #1f2937; font-size: 11px; font-weight: 600; cursor: pointer; }
.lp-btn:disabled { opacity: .5; cursor: not-allowed; }
.lp-list { display: flex; flex-direction: column; gap: 4px; max-height: 420px; overflow: auto; padding: 8px; background: #fff; border: 1px solid #e5e7eb; border-radius: 12px; }
.lp-empty { margin: 0; padding: 18px; text-align: center; font-size: 11px; color: #9ca3af; }
.lp-item { display: grid; grid-template-columns: 62px 130px 34px minmax(0, 1fr); align-items: baseline; gap: 8px; padding: 6px 8px; border-radius: 6px; font-size: 10px; background: #f9fafb; }
.lp-item.is-fail { background: #fef2f2; }
.lp-time { color: #9ca3af; font-family: Consolas, monospace; }
.lp-name { font-family: Consolas, monospace; color: #374151; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.lp-state { color: #059669; }
.lp-item.is-fail .lp-state { color: #b91c1c; }
.lp-detail { color: #6b7280; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
@media (max-width: 760px) { .lp-item { grid-template-columns: 56px 110px 34px; } .lp-detail { grid-column: 1 / -1; } }
</style>
