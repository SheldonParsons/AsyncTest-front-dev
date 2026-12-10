<template>
  <div class="ep-root">
    <div class="ep-summary" :class="summaryTone">
      <div class="ep-summary-main">
        <LoaderCircle v-if="loading" :size="20" class="is-spinning" />
        <CircleCheck v-else-if="ready" :size="20" />
        <CircleAlert v-else-if="checked" :size="20" />
        <Circle v-else :size="20" />
        <div>
          <strong>{{ summaryTitle }}</strong>
          <p>{{ summarySub }}</p>
        </div>
      </div>
      <div class="ep-summary-side">
        <span class="ep-count">{{ requiredOk }} / {{ requiredTotal }} 必需</span>
        <button class="ep-btn ep-btn-mini ep-btn-inline" type="button" title="重新走一遍首次引导（检查 → 装组件 → 起模拟器）" @click="emit('onboarding')">
          引导
        </button>
        <button class="ep-btn" type="button" :disabled="loading" aria-label="重新检查环境" @click="emit('refresh')">
          <RefreshCw :size="14" :class="{ 'is-spinning': loading }" /> 复检
        </button>
      </div>
    </div>

    <div class="ep-sdk">
      <span class="ep-sdk-label">SDK 目录</span>
      <code>{{ data?.sdk_root || '未配置' }}</code>
      <button class="ep-btn ep-btn-mini" type="button" :disabled="loading || settingSdk" @click="emit('changeSdk')">
        <FolderOpen :size="13" /> {{ settingSdk ? '写入中…' : '更换' }}
      </button>
    </div>

    <div v-if="showInstall" class="ep-install" :class="installTone">
      <div class="ep-install-head">
        <div class="ep-install-title">
          <LoaderCircle v-if="phase === 'planning' || phase === 'running'" :size="15" class="is-spinning" />
          <Download v-else-if="phase === 'need-license' || phase === 'idle'" :size="15" />
          <CircleCheck v-else-if="phase === 'done'" :size="15" class="tone-ok" />
          <TriangleAlert v-else :size="15" class="tone-warn" />
          <div>
            <strong>{{ installTitle }}</strong>
            <p>{{ installSub }}</p>
          </div>
        </div>
        <div class="ep-install-actions">
          <button
            v-if="phase === 'idle'"
            class="ep-btn"
            type="button"
            :disabled="!install"
            @click="beginPlan"
          >
            <Download :size="13" /> 安装缺失组件
          </button>
          <button
            v-else-if="phase === 'need-license'"
            class="ep-btn"
            type="button"
            :disabled="!licenseOk"
            @click="confirmInstall"
          >
            <Check :size="13" /> 同意并安装 {{ packages.length }} 项
          </button>
          <button
            v-else-if="phase === 'running'"
            class="ep-btn ep-btn-ghost"
            type="button"
            @click="cancelInstall"
          >
            <X :size="13" /> 取消（当前包会跑完）
          </button>
          <button v-else-if="phase === 'failed' || phase === 'blocked'" class="ep-btn" type="button" :disabled="loading" @click="beginPlan">
            <RefreshCw :size="13" /> 重试
          </button>
          <button v-else class="ep-btn ep-btn-ghost" type="button" :disabled="loading" @click="emit('refresh')">
            <RefreshCw :size="13" /> 重新检查
          </button>
        </div>
      </div>

      <div v-if="phase === 'need-license'" class="ep-license">
        <label>
          <input v-model="licenseOk" type="checkbox" />
          <span>我同意让掌测舱自动接受 Android SDK 许可（仅限 SDK 组件，不含 AEHD 等系统驱动）</span>
        </label>
      </div>

      <div v-if="phase === 'running' || phase === 'done' || phase === 'failed'" class="ep-progress">
        <div class="ep-bar"><span :style="{ width: `${percent}%` }" /></div>
        <div class="ep-progress-meta">
          <span>{{ doneCount }} / {{ totalCount }} 项</span>
          <span v-if="phase === 'running'" class="ep-current">
            {{ currentLabel }} · 已用 {{ elapsedText }}<template v-if="percent > 0"> · {{ percent }}%</template>
          </span>
        </div>
      </div>

      <div v-if="packages.length && phase !== 'idle'" class="ep-pkg-list">
        <template v-for="item in packages" :key="item.package">
          <div class="ep-pkg" :class="`is-${statuses[item.package] || 'waiting'}`">
            <LoaderCircle v-if="statuses[item.package] === 'running'" :size="12" class="is-spinning" />
            <CircleCheck v-else-if="statuses[item.package] === 'done'" :size="12" class="tone-ok" />
            <CircleAlert v-else-if="statuses[item.package] === 'failed'" :size="12" class="tone-error" />
            <Circle v-else :size="12" class="tone-idle" />
            <span class="ep-pkg-label">{{ item.label }}</span>
            <code>{{ item.package }}</code>
            <em :title="statusText(item.package)">{{ shortStatus(item.package) }}</em>
          </div>
          <!-- 失败原因单独占一行：sdkmanager 的真实输出就一两句关键提示，
               塞在行内会被省略号吃掉，用户只能看到「失败」两个字 -->
          <p v-if="statuses[item.package] === 'failed' && failText(item.package)" class="ep-pkg-reason">
            {{ failText(item.package) }}
          </p>
        </template>
      </div>

      <div v-if="visibleManualItems.length" class="ep-manual">
        <p>以下几项装不了，需要你在系统里处理：</p>
        <div v-for="item in visibleManualItems" :key="item.key" class="ep-manual-row">
          <TriangleAlert :size="12" class="tone-warn" />
          <span class="ep-manual-label">{{ item.label }}</span>
          <span class="ep-manual-action">{{ item.action || '按提示处理' }}</span>
        </div>
      </div>

      <div v-if="installError" class="ep-install-error">
        {{ installError }}
        <small v-if="installHint">{{ installHint }}</small>
      </div>
    </div>

    <div v-if="error" class="ep-error" role="alert">{{ error }}</div>

    <div class="ep-groups">
      <section v-for="group in groups" :key="group.level" class="ep-group">
        <div class="ep-group-head">
          <h3>{{ group.title }}</h3>
          <span>{{ group.okCount }} / {{ group.items.length }}</span>
        </div>
        <div v-for="item in group.items" :key="item.key" class="ep-row" :title="item.detail || ''">
          <CircleCheck v-if="item.ok" :size="14" class="tone-ok" />
          <TriangleAlert v-else-if="item.level === 'recommended'" :size="14" class="tone-warn" />
          <CircleAlert v-else-if="item.level === 'required'" :size="14" class="tone-error" />
          <Circle v-else :size="14" class="tone-idle" />
          <span class="ep-row-label">{{ item.label }}</span>
          <code class="ep-row-detail">{{ item.detail || '—' }}</code>
        </div>
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import {
  Check,
  Circle,
  CircleAlert,
  CircleCheck,
  Download,
  FolderOpen,
  LoaderCircle,
  RefreshCw,
  TriangleAlert,
  X,
} from '../icons';
import type { InstallController } from '../useInstall';

type EnvItem = { key: string; label: string; level: string; ok: boolean; detail: string; action?: string };
type EnvData = {
  ok: boolean;
  sdk_root: string;
  items: EnvItem[];
  hint: string | null;
  [key: string]: unknown;
};

const props = defineProps<{
  data: EnvData | null;
  loading: boolean;
  error: string;
  settingSdk?: boolean;
  /** 安装状态机（由 index.vue 统一持有，引导面板共用同一份） */
  install?: InstallController | null;
}>();
const emit = defineEmits<{ refresh: []; changeSdk: []; onboarding: [] }>();

const licenseOk = ref(false);

const checked = computed(() => !!props.data);
const ready = computed(() => !!props.data?.ok);
const required = computed(() => props.data?.items.filter((i) => i.level === 'required') ?? []);
const requiredOk = computed(() => required.value.filter((i) => i.ok).length);
const requiredTotal = computed(() => required.value.length || 8);
const missingRequired = computed(() => required.value.filter((i) => !i.ok).length);

/** 安装相关的响应式投影：controller 里的 ref 在模板里要 .value，这里统一摊平 */
const phase = computed(() => props.install?.phase.value ?? 'idle');
const packages = computed(() => props.install?.packages.value ?? []);
const percent = computed(() => props.install?.percent.value ?? 0);
const currentLabel = computed(() => props.install?.currentLabel.value ?? '');
const doneCount = computed(() => props.install?.doneCount.value ?? 0);
const totalCount = computed(() => props.install?.totalCount.value ?? 0);
const statuses = computed<Record<string, string>>(() => props.install?.statuses.value ?? {});
const manualItems = computed(() => props.install?.manualItems.value ?? []);

/**
 * 「装不了」清单可能比体检结果旧：用户后来启动了模拟器、在系统里开了硬件加速，
 * 那几条指引就过期了。以最新体检为准 —— 报告里已经 ok 的项不再提示，
 * 否则会出现「全部绿了，下面还写着装不了」。
 */
const visibleManualItems = computed(() => {
  const solved = new Set((props.data?.items ?? []).filter((item) => item.ok).map((item) => item.key));
  return manualItems.value.filter((item) => !solved.has(item.key));
});
const installError = computed(() => props.install?.error.value ?? '');
const installHint = computed(() => props.install?.hint.value ?? '');
const elapsedText = computed(() => {
  const total = props.install?.elapsed.value ?? 0;
  if (total < 60) return `${total} 秒`;
  return `${Math.floor(total / 60)} 分 ${String(total % 60).padStart(2, '0')} 秒`;
});

/** 环境不健康时才出现安装卡；装完后仍留着让用户看到结果 */
const showInstall = computed(() => {
  if (!checked.value) return false;
  if (phase.value !== 'idle') return true;
  return !ready.value;
});

const installTitle = computed(() => {
  switch (phase.value) {
    case 'planning':
      return '正在读取安装计划…';
    case 'need-license':
      return '安装前确认许可';
    case 'running':
      return '正在安装缺失组件';
    case 'done':
      return ready.value ? '组件已就绪' : '组件已装好，点「重新检查」确认';
    case 'failed':
      // 一个包都没拿到 = 计划没读出来，不是「装到一半失败」
      return packages.value.length ? '安装未完成' : '没能读取安装计划';
    case 'blocked':
      return '安装被阻断';
    default:
      return `缺少 ${missingRequired.value} 项必需`;
  }
});

const installSub = computed(() => {
  switch (phase.value) {
    case 'planning':
      return '正在比对本机 SDK 与仓库清单';
    case 'need-license':
      return `共 ${packages.value.length} 个包，需要联网下载，几十 MB 到几百 MB 不等`;
    case 'running':
      // sdkmanager 在非交互环境里不回显百分比，大包（系统镜像 1GB+）会长时间停在 0%，
      // 明确说明「在下载、别关」比空转的进度条有用
      return percent.value > 0
        ? `${doneCount.value} / ${totalCount.value} 项完成，可随时取消（关掉软件下次接着装）`
        : `${doneCount.value} / ${totalCount.value} 项完成 · 正在下载安装（sdkmanager 不回显进度，大包要几分钟）`;    case 'done':
      return '必需组件齐备后就能启动模拟器了';
    case 'failed':
      return installError.value || '展开下面看每个包的原因';
    case 'blocked':
      return installError.value || '有前置条件没满足';
    default:
      return '可自动安装的直接装好，装不了的在下面列出处理方式';
  }
});

const installTone = computed(() => {
  if (phase.value === 'done') return 'ok';
  if (phase.value === 'failed' || phase.value === 'blocked') return 'bad';
  return 'warn';
});

function statusText(pkg: string) {
  switch (statuses.value[pkg]) {
    case 'running':
      return '进行中';
    case 'done':
      return '完成';
    case 'failed':
      return props.install?.failures.value?.[pkg] || '失败';
    case 'cancelled':
      return '已取消';
    case 'skipped':
      return '已跳过（需设备在线）';
    default:
      return '等待中';
  }
}

/** 行内只放短标签，完整原因由 failText 单独一行展示 */
function shortStatus(pkg: string) {
  if (statuses.value[pkg] === 'failed') return '失败';
  return statusText(pkg);
}

function failText(pkg: string) {
  return props.install?.failures.value?.[pkg] || '';
}

async function beginPlan() {
  licenseOk.value = false;
  await props.install?.prepare(props.data as Record<string, unknown> | null);
}

async function confirmInstall() {
  if (!licenseOk.value) return;
  await props.install?.start(props.data as Record<string, unknown> | null, true);
}

async function cancelInstall() {
  await props.install?.cancel();
}

const groups = computed(() => [
  { level: 'required', title: '必需', items: required.value },
  { level: 'recommended', title: '推荐', items: props.data?.items.filter((i) => i.level === 'recommended') ?? [] },
  { level: 'optional', title: '可选', items: props.data?.items.filter((i) => i.level === 'optional') ?? [] },
].map((g) => ({ ...g, okCount: g.items.filter((i) => i.ok).length })));

const summaryTone = computed(() => {
  if (!checked.value) return 'idle';
  return ready.value ? 'ok' : 'warn';
});
const summaryTitle = computed(() => {
  if (props.loading && !checked.value) return '正在检查环境…';
  if (!checked.value) return '尚未检查环境';
  if (ready.value) return '环境就绪';
  return `缺少 ${props.data?.items.filter((i) => i.level === 'required' && !i.ok).length ?? 0} 项必需`;
});
const summarySub = computed(() => {
  if (!checked.value) return '点「复检」运行环境体检，读取 SDK / AVD / 设备状态';
  return props.data?.hint || '必需项齐备，可以启动模拟器';
});
</script>

<style scoped>
.ep-root { display: flex; flex-direction: column; gap: 12px; flex: none; }
.ep-summary { flex: none; display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 14px 16px; border-radius: 12px; border: 1px solid #e5e7eb; background: #f9fafb; }
.ep-summary.ok { background: linear-gradient(135deg, #f0fdf4, #f8fafc); border-color: #d1fae5; color: #065f46; }
.ep-summary.warn { background: linear-gradient(135deg, #fff8ed, #f8fafc); border-color: #fde68a; color: #7a4510; }
.ep-summary-main { display: flex; align-items: center; gap: 12px; min-width: 0; }
.ep-summary-main strong { font-size: 14px; font-weight: 700; }
.ep-summary-main p { margin: 3px 0 0; font-size: 11px; color: #6b7280; }
.ep-summary-side { display: flex; align-items: center; gap: 10px; flex: none; }
.ep-count { font-size: 11px; font-weight: 600; padding: 3px 8px; border-radius: 8px; background: rgba(255,255,255,.8); border: 1px solid #d1fae5; }
.ep-btn { display: inline-flex; align-items: center; gap: 5px; height: 30px; padding: 0 10px; border-radius: 8px; border: 1px solid #10b981; background: #10b981; color: #fff; font-size: 11px; font-weight: 600; cursor: pointer; }
.ep-btn:disabled { opacity: .55; cursor: not-allowed; }
.ep-sdk { flex: none; display: flex; align-items: center; gap: 10px; padding: 9px 12px; background: #f9fafb; border: 1px solid #e5e7eb; border-radius: 10px; }
.ep-sdk-label { font-size: 10px; font-weight: 700; color: #6b7280; letter-spacing: .05em; }
.ep-sdk code { flex: 1; min-width: 0; font-family: Consolas, monospace; font-size: 11px; color: #374151; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ep-btn-mini { margin-left: auto; height: 26px; padding: 0 9px; border-color: #d1d5db; background: #fff; color: #374151; }
/* 放在 summary 行里时不要 auto margin：那里由 flex gap 控制间距 */
.ep-btn-inline { margin-left: 0; }
.ep-error { padding: 9px 12px; border-radius: 8px; background: #fef2f2; border: 1px solid #fecaca; color: #b91c1c; font-size: 12px; }
.ep-install { flex: none; display: flex; flex-direction: column; gap: 10px; padding: 13px 14px; border-radius: 12px; border: 1px solid #e5e7eb; background: #fff; }
.ep-install.warn { border-color: #fde68a; background: linear-gradient(135deg, #fffbf2, #fff); }
.ep-install.ok { border-color: #d1fae5; background: linear-gradient(135deg, #f0fdf4, #fff); }
.ep-install.bad { border-color: #fecaca; background: linear-gradient(135deg, #fef2f2, #fff); }
.ep-install-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
.ep-install-title { display: flex; align-items: flex-start; gap: 8px; min-width: 0; }
.ep-install-title strong { display: block; font-size: 13px; font-weight: 700; color: #111827; }
.ep-install-title p { margin: 3px 0 0; font-size: 11px; color: #6b7280; }
.ep-install-actions { flex: none; display: flex; gap: 6px; }
.ep-btn-ghost { border-color: #d1d5db; background: #fff; color: #374151; }
.ep-license { padding: 9px 11px; border-radius: 9px; background: #f9fafb; border: 1px dashed #d1d5db; }
.ep-license label { display: flex; align-items: flex-start; gap: 7px; font-size: 11px; color: #374151; cursor: pointer; }
.ep-license input { margin: 2px 0 0; accent-color: #10b981; }
.ep-progress { display: flex; flex-direction: column; gap: 5px; }
.ep-bar { height: 6px; border-radius: 999px; background: #f1f5f9; overflow: hidden; }
.ep-bar span { display: block; height: 100%; border-radius: 999px; background: linear-gradient(90deg, #34d399, #10b981); transition: width .25s ease; }
.ep-progress-meta { display: flex; align-items: center; gap: 10px; font-size: 10px; color: #6b7280; }
.ep-current { margin-left: auto; font-family: Consolas, monospace; color: #059669; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 60%; }
.ep-pkg-list { display: flex; flex-direction: column; gap: 3px; }
.ep-pkg { display: flex; align-items: center; gap: 6px; padding: 4px 0; border-top: 1px solid #f3f4f6; font-size: 11px; }
.ep-pkg-label { color: #1f2937; flex: none; }
.ep-pkg code { font-family: Consolas, monospace; font-size: 10px; color: #9ca3af; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ep-pkg em { margin-left: auto; font-style: normal; font-size: 10px; color: #9ca3af; flex: none; max-width: 42%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ep-pkg.is-running em { color: #059669; }
.ep-pkg.is-done em { color: #10b981; }
.ep-pkg.is-failed em { color: #dc2626; }
.ep-pkg-reason { margin: 0 0 4px 18px; font-size: 10px; line-height: 1.5; color: #b91c1c; word-break: break-word; }
.ep-manual { padding-top: 8px; border-top: 1px dashed #e5e7eb; }
.ep-manual p { margin: 0 0 5px; font-size: 10px; color: #9ca3af; }
.ep-manual-row { display: flex; align-items: flex-start; gap: 6px; padding: 2px 0; font-size: 11px; }
.ep-manual-label { flex: none; color: #374151; }
.ep-manual-action { color: #9ca3af; font-size: 10px; }
.ep-install-error { padding: 8px 10px; border-radius: 8px; background: #fef2f2; border: 1px solid #fecaca; color: #b91c1c; font-size: 11px; display: flex; flex-direction: column; gap: 3px; }
.ep-install-error small { color: #9ca3af; font-size: 10px; }
.ep-groups { flex: none; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; align-items: start; }
.ep-group { background: #fff; border: 1px solid #e5e7eb; border-radius: 12px; padding: 12px; }
.ep-group-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px; }
.ep-group-head h3 { margin: 0; font-size: 13px; font-weight: 600; color: #111827; }
.ep-group-head span { font-size: 10px; color: #9ca3af; }
.ep-row { display: flex; align-items: center; gap: 6px; padding: 5px 0; border-top: 1px solid #f3f4f6; min-width: 0; }
.ep-row-label { font-size: 11px; color: #1f2937; flex: none; }
.ep-row-detail { margin-left: auto; font-family: Consolas, monospace; font-size: 10px; color: #9ca3af; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 45%; }
.tone-ok { color: #10b981; }
.tone-warn { color: #d97706; }
.tone-error { color: #dc2626; }
.tone-idle { color: #9ca3af; }
.is-spinning { animation: ep-spin .8s linear infinite; }
@keyframes ep-spin { to { transform: rotate(360deg); } }
@media (max-width: 760px) { .ep-groups { grid-template-columns: 1fr; } }
@media (prefers-reduced-motion: reduce) { .is-spinning { animation: none; } }
</style>
