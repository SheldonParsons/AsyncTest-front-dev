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
          <!-- 点开安装卡又不装了，得能退出来：否则许可勾选框一直挂着，像强制 -->
          <button v-if="phase === 'need-license'" class="ep-btn ep-btn-ghost" type="button" @click="dismissPlan">
            暂不安装
          </button>
          <button
            v-else-if="phase === 'running'"
            class="ep-btn ep-btn-ghost"
            type="button"
            @click="cancelInstall"
          >
            <X :size="13" /> 取消安装
          </button>
          <button v-else-if="phase === 'failed' || phase === 'blocked' || phase === 'cancelled'" class="ep-btn" type="button" :disabled="loading" @click="beginPlan">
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

      <div v-if="phase === 'running' || phase === 'done' || phase === 'failed' || phase === 'cancelled'" class="ep-progress">
        <div class="ep-bar"><span :style="{ width: `${percent}%` }" /></div>
        <div class="ep-progress-meta">
          <span>{{ doneCount }} / {{ totalCount }} 项</span>
          <span v-if="phase === 'running'" class="ep-current">
            {{ currentLabel }}<template v-if="downloadedText"> · {{ downloadedText }}</template> · 已用 {{ elapsedText }}<template v-if="percent > 0"> · {{ percent }}%</template>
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
        <p>以下几项需要你处理：</p>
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

    <!-- 多版本镜像：环境已就绪时也能装新版本（多版本可共存） -->
    <div class="ep-images">
      <div class="ep-images-head">
        <div class="ep-images-title">
          <Layers :size="15" />
          <div>
            <strong>Android 版本</strong>
            <p>{{ imageSummary }}</p>
          </div>
        </div>
        <button
          class="ep-btn ep-btn-mini ep-btn-inline"
          type="button"
          :disabled="imagesLoading"
          @click="toggleImages"
        >
          <LoaderCircle v-if="imagesLoading" :size="13" class="is-spinning" />
          {{ imagesOpen ? '收起' : '装其他 Android 版本' }}
        </button>
      </div>

      <div v-if="imagesOpen" class="ep-images-body">
        <p v-if="imagesLoading" class="ep-images-hint">
          <LoaderCircle :size="12" class="is-spinning" />
          正在读取镜像清单（首次约 30~60 秒，之后走缓存）
        </p>
        <p v-else-if="!imageRows.length" class="ep-images-hint">
          没读到可装镜像，点下面「重新读取仓库」重试
        </p>
        <div
          v-for="item in imageRows"
          :key="item.package"
          class="ep-image"
          :class="{ 'is-installed': item.installed }"
        >
          <span class="ep-image-api">
            {{ apiShort(item.api) }}
            <em v-if="androidVersion(item.api)" class="ep-image-apilevel">API {{ item.api }}</em>
          </span>
          <span class="ep-image-tag">{{ item.tag_label }}</span>
          <span class="ep-image-abi">{{ item.abi }}</span>
          <span v-if="item.installed" class="ep-image-badge">已装</span>
          <button
            v-else
            class="ep-image-btn"
            type="button"
            :disabled="imagesBusy"
            :title="`安装 ${item.package}`"
            @click="emit('installImage', item.package)"
          >
            安装
          </button>
        </div>
        <p class="ep-images-note">
          每个镜像约 2~3 GB，走国内镜像通常 2~5 分钟。多版本可以共存，装好后在设备栏选镜像建实例。
        </p>
        <div class="ep-images-actions">
          <button
            v-if="hiddenImageCount > 0 || showAllImages"
            class="ep-btn ep-btn-ghost ep-btn-mini ep-btn-inline"
            type="button"
            @click="showAllImages = !showAllImages"
          >
            {{ showAllImages ? '只看推荐版本' : `显示全部版本（还有 ${hiddenImageCount} 个）` }}
          </button>
          <button
            class="ep-btn ep-btn-ghost ep-btn-mini ep-btn-inline"
            type="button"
            :disabled="imagesLoading"
            @click="emit('loadImages', true)"
          >
            <RefreshCw :size="12" /> 重新读取仓库
          </button>
          <span v-if="images?.stale" class="ep-images-stale">网络没通，用的是旧缓存</span>
        </div>
      </div>
    </div>

    <div v-if="error" class="ep-error" role="alert">{{ error }}</div>

    <!-- 输入法安装失败：完整原因留在这儿，别只靠 3 秒就消失的 toast -->
    <div v-if="showImeError" class="ep-error ep-ime-error" role="alert">
      <span>{{ imeError }}</span>
      <button class="ep-btn ep-btn-mini ep-btn-inline" type="button" @click="copyImeError">
        {{ imeCopied ? '已复制' : '复制' }}
      </button>
    </div>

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
          <!-- ADBKeyboard 装到设备上（adb install），不是下载 SDK 包：给个直达按钮 -->
          <button
            v-if="item.key === 'adb_keyboard' && !item.ok"
            class="ep-btn ep-btn-mini ep-row-action"
            type="button"
            :disabled="imeInstalling || !hasOnlineDevice"
            :title="hasOnlineDevice ? '安装到当前在线模拟器' : '需要先启动一台模拟器'"
            @click="emit('installIme')"
          >
            <LoaderCircle v-if="imeInstalling" :size="11" class="is-spinning" />
            {{ imeInstalling ? '安装中' : '装输入法' }}
          </button>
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
  Layers,
  LoaderCircle,
  RefreshCw,
  TriangleAlert,
  X,
} from '../icons';
import { androidVersion, apiShort } from '../image-label';
import type { InstallController } from '../useInstall';

type EnvItem = { key: string; label: string; level: string; ok: boolean; detail: string; action?: string };
type EnvData = {
  ok: boolean;
  sdk_root: string;
  items: EnvItem[];
  hint: string | null;
  /** 在线设备列表：ADBKeyboard 装到设备上，没设备时按钮要禁掉 */
  devices?: Array<{ serial: string; state?: string }>;
  [key: string]: unknown;
};
/** `cwz_system_images` 的一行可装镜像 */
type ImageItem = {
  package: string;
  api: number;
  tag: string;
  tag_label: string;
  abi: string;
  installed: boolean;
  recommended: boolean;
  test_only: boolean;
};
type ImageData = {
  installed: Array<{ image: string; api: number | null; tag: string; abi: string }>;
  available: ImageItem[];
  cached_at: string | null;
  stale: boolean;
};

const props = defineProps<{
  data: EnvData | null;
  loading: boolean;
  error: string;
  settingSdk?: boolean;
  /** 安装状态机（由 index.vue 统一持有，引导面板共用同一份） */
  install?: InstallController | null;
  /** 镜像清单（懒加载：点开选择器才去问仓库） */
  images?: ImageData | null;
  imagesLoading?: boolean;
  /** 正在装 ADBKeyboard：与引导共用同一份状态 */
  imeInstalling?: boolean;
  /** 上次装输入法失败的原因：toast 会消失，这条留着能复制 */
  imeError?: string;
}>();
const emit = defineEmits<{
  refresh: [];
  changeSdk: [];
  onboarding: [];
  loadImages: [refresh: boolean];
  installImage: [pkg: string];
  installIme: [];
}>();

const licenseOk = ref(false);
const imagesOpen = ref(false);
/** 「复制」按钮的短暂反馈 */
const imeCopied = ref(false);

/** 复制输入法报错原文：能粘到聊天里给我看，比截图强 */
async function copyImeError() {
  const text = props.imeError ?? '';
  if (!text) return;
  let ok = false;
  try {
    await navigator.clipboard.writeText(text);
    ok = true;
  } catch {
    try {
      const area = document.createElement('textarea');
      area.value = text;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      ok = document.execCommand('copy');
      document.body.removeChild(area);
    } catch {
      ok = false;
    }
  }
  if (!ok) return;
  imeCopied.value = true;
  setTimeout(() => { imeCopied.value = false; }, 1500);
}

/** 已装镜像的 api 集合，用来在标题里说清「本机有几套」 */
const installedApis = computed(() => {
  const fromImages = (props.images?.installed ?? []).map((item) => item.api).filter((api) => api != null);
  const fromEnv = ((props.data as { system_images?: string[] } | null)?.system_images ?? [])
    .map((image) => Number(String(image).split('/')[0].replace(/^android-/, '')))
    .filter((api) => Number.isFinite(api));
  return [...new Set([...fromImages, ...fromEnv])].sort((a, b) => (a as number) - (b as number));
});

const imageSummary = computed(() => {
  const apis = installedApis.value as number[];
  if (!apis.length) return '本机还没有系统镜像，先装一个才能建实例';
  const text = apis.map((api) => apiShort(api)).join('、');
  return `本机已装 ${apis.length} 个版本：${text}；多版本可共存`;
});

/**
 * 列表：过滤 ATD（智爷明确不做无界面测试镜像）。
 * 默认只给「推荐版本 + 已装版本」——仓库里 android-21~36 全列出来会把重点淹掉，
 * 想看全的再点开，避免第一眼就是 60 多行。
 */
const showAllImages = ref(false);
const usableImages = computed(() => (props.images?.available ?? []).filter((item) => !item.test_only));
const imageRows = computed(() => {
  const list = usableImages.value;
  if (showAllImages.value) return list;
  return list.filter((item) => item.recommended || item.installed);
});
/** 被折叠掉的数量（给按钮上写「还有 N 个」） */
const hiddenImageCount = computed(() => {
  if (showAllImages.value) return 0;
  return usableImages.value.length - imageRows.value.length;
});

/** 安装中（无论走哪条路径）都禁用所有「安装」按钮，避免并发下载抢带宽 */
const imagesBusy = computed(() => props.install?.running.value ?? false);

function toggleImages() {
  imagesOpen.value = !imagesOpen.value;
  // 第一次展开才去问仓库：available 首跑 30~60 秒，不能挂在首屏
  if (imagesOpen.value && !props.images) emit('loadImages', false);
}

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
const downloadedText = computed(() => props.install?.downloadedText.value ?? '');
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
/** 有没有在线设备：ADBKeyboard 走 adb install，没设备时按钮必须禁掉 */
const hasOnlineDevice = computed(() => (props.data?.devices ?? []).some((item) => item.state === 'device'));
/** 体检已经绿了就说明输入法装好了，旧报错不该一直挂着 */
const showImeError = computed(() => {
  if (!props.imeError) return false;
  const item = (props.data?.items ?? []).find((entry) => entry.key === 'adb_keyboard');
  return !item?.ok;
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
    case 'cancelled':
      return '安装已取消';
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
        : `${doneCount.value} / ${totalCount.value} 项完成 · 正在下载安装（大包要几分钟，进度会自动更新）`;
    case 'done':
      return '必需组件齐备后就能启动模拟器了';
    case 'failed':
      return installError.value || '展开下面看每个包的原因';
    case 'blocked':
      return installError.value || '有前置条件没满足';
    case 'cancelled':
      return '未完成的组件可以点「重试」继续装，已下载的部分会续传';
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

/** 退出安装卡：回到 idle，许可勾选与包列表一起清掉 */
function dismissPlan() {
  licenseOk.value = false;
  props.install?.reset();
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
/* ===== 多版本镜像 ===== */
.ep-images { flex: none; display: flex; flex-direction: column; gap: 10px; padding: 12px 14px; border-radius: 12px; border: 1px solid #e5e7eb; background: #fff; }
.ep-images-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
.ep-images-title { display: flex; align-items: flex-start; gap: 8px; min-width: 0; color: #059669; }
.ep-images-title strong { display: block; font-size: 13px; font-weight: 700; color: #111827; }
.ep-images-title p { margin: 3px 0 0; font-size: 11px; color: #6b7280; }
.ep-images-body { display: flex; flex-direction: column; gap: 4px; padding-top: 8px; border-top: 1px dashed #e5e7eb; }
.ep-images-hint { display: flex; align-items: center; gap: 6px; margin: 2px 0 6px; font-size: 11px; color: #6b7280; }
.ep-image { display: flex; align-items: center; gap: 8px; padding: 5px 6px; border-radius: 8px; font-size: 11px; }
.ep-image:hover { background: #f9fafb; }
.ep-image.is-installed { opacity: .62; }
/* 版本名是主角，API 号作括注：用户认的是「Android 15」，不是 API 35 */
.ep-image-api { flex: none; display: inline-flex; align-items: baseline; gap: 4px; font-weight: 700; color: #111827; white-space: nowrap; }
.ep-image-apilevel { font-style: normal; font-size: 9px; font-weight: 500; color: #9ca3af; }
.ep-image-tag { flex: 1; min-width: 0; color: #374151; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ep-image-abi { flex: none; font-family: Consolas, monospace; font-size: 10px; color: #9ca3af; }
.ep-image-badge { flex: none; padding: 1px 7px; border-radius: 999px; background: #f0fdf4; border: 1px solid #d1fae5; color: #059669; font-size: 10px; font-weight: 600; }
.ep-image-btn { flex: none; height: 22px; padding: 0 10px; border-radius: 7px; border: 1px solid #10b981; background: #fff; color: #059669; font-size: 10px; font-weight: 600; cursor: pointer; font-family: inherit; }
.ep-image-btn:hover:not(:disabled) { background: #10b981; color: #fff; }
.ep-image-btn:disabled { opacity: .45; cursor: not-allowed; }
.ep-images-note { margin: 4px 0 0; font-size: 10px; line-height: 1.6; color: #9ca3af; }
.ep-images-actions { display: flex; align-items: center; gap: 10px; margin-top: 2px; }
.ep-images-stale { font-size: 10px; color: #d97706; }
.ep-error { padding: 9px 12px; border-radius: 8px; background: #fef2f2; border: 1px solid #fecaca; color: #b91c1c; font-size: 12px; }
/* 输入法报错：长句要能换行，复制按钮靠右 */
.ep-ime-error { display: flex; align-items: flex-start; gap: 8px; }
.ep-ime-error span { flex: 1; min-width: 0; word-break: break-word; line-height: 1.5; }
.ep-ime-error .ep-btn { flex: none; }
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
.ep-manual-action { flex: 1; min-width: 0; color: #9ca3af; font-size: 10px; }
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
/* 行内动作按钮：ADBKeyboard 是设备侧安装，直接在体检行上给入口 */
.ep-row-action { flex: none; margin-left: 2px; padding: 0 7px; height: 22px; font-size: 10px; }
.tone-ok { color: #10b981; }
.tone-warn { color: #d97706; }
.tone-error { color: #dc2626; }
.tone-idle { color: #9ca3af; }
.is-spinning { animation: ep-spin .8s linear infinite; }
@keyframes ep-spin { to { transform: rotate(360deg); } }
@media (max-width: 760px) { .ep-groups { grid-template-columns: 1fr; } }
@media (prefers-reduced-motion: reduce) { .is-spinning { animation: none; } }
</style>
