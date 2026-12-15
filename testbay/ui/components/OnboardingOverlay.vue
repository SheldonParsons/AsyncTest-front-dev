<template>
  <div v-if="visible" class="ob-mask" role="dialog" aria-modal="true" aria-label="首次启动引导" @click.self="requestClose">
    <div class="ob-card">
      <header class="ob-head">
        <span class="ob-step">{{ stepLabel }}</span>
        <span class="ob-head-right">
          <span class="ob-count">{{ step }} / {{ STEPS }}</span>
          <button class="ob-close" type="button" title="关闭（Esc）" aria-label="关闭引导" @click="requestClose">
            <X :size="14" />
          </button>
        </span>
      </header>

      <p class="ob-kicker">{{ kicker }}</p>
      <h2>{{ title }}</h2>
      <p class="ob-desc">{{ desc }}</p>

      <!-- ① 迎接：确认 SDK 目录 -->
      <div v-if="step === 1" class="ob-sdk">
        <span class="ob-sdk-label">SDK 目录 · 组件会下载到这里</span>
        <code>{{ envData?.sdk_root || '未配置' }}</code>
        <button class="ob-btn ob-btn-mini" type="button" :disabled="sdkSaving" @click="emit('changeSdk')">
          <FolderOpen :size="13" /> {{ sdkSaving ? '写入中…' : '更改目录' }}
        </button>
      </div>

      <!-- ② 体检：逐项过 -->
      <div v-if="step === 2" class="ob-rows">
        <div v-for="item in requiredItems" :key="item.key" class="ob-row">
          <LoaderCircle v-if="envLoading" :size="13" class="is-spinning" />
          <CircleCheck v-else-if="item.ok" :size="13" class="tone-ok" />
          <CircleAlert v-else :size="13" class="tone-error" />
          <span class="ob-row-label">{{ item.label }}</span>
          <code class="ob-row-note">{{ envLoading ? '检查中…' : (item.detail || '—') }}</code>
        </div>
        <div v-if="envError" class="ob-error">{{ envError }}</div>
      </div>

      <!-- ③ 补齐依赖 -->
      <div v-if="step === 3" class="ob-rows">
        <div v-if="installPhase === 'planning'" class="ob-row">
          <LoaderCircle :size="13" class="is-spinning" />
          <span class="ob-row-label">正在比对仓库清单…</span>
        </div>
        <template v-else-if="installPhase === 'failed' || installPhase === 'blocked'">
          <div class="ob-row">
            <CircleAlert :size="13" class="tone-error" />
            <span class="ob-row-label">没能读到安装计划</span>
          </div>
          <div class="ob-error">{{ installError || '读取安装计划失败' }}</div>
          <div v-if="installHint" class="ob-hint">{{ installHint }}</div>
          <button class="ob-btn ob-btn-ghost ob-retry" type="button" @click="retryPrepare">重试读取</button>
        </template>
        <template v-else-if="installReady">
          <div class="ob-row">
            <CircleCheck :size="13" class="tone-ok" />
            <span class="ob-row-label">必需组件全部就绪</span>
          </div>
        </template>
        <template v-else>
          <div v-for="item in autoItems" :key="item.key" class="ob-row">
            <Download :size="13" class="tone-info" />
            <span class="ob-row-label">{{ item.label }}</span>
            <em class="ob-tag">可自动安装</em>
          </div>
          <!-- 系统级项默认折叠成一行灰字：检测结论不可靠，展开只会制造压力 -->
          <button v-if="systemItems.length" class="ob-note" type="button" @click="showSystem = !showSystem">
            {{ showSystem ? '收起系统级检查' : `另有 ${systemItems.length} 项系统级检查未通过 · 不影响使用` }}
          </button>
          <template v-if="showSystem">
            <div v-for="item in systemItems" :key="item.key" class="ob-row ob-row-muted">
              <Circle :size="13" class="tone-idle" />
              <span class="ob-row-label">{{ item.label }}</span>
              <em class="ob-row-note">{{ item.action || item.detail || '按提示处理' }}</em>
            </div>
          </template>
          <label v-if="autoItems.length" class="ob-license">
            <input v-model="licenseOk" type="checkbox" />
            <span>我同意让掌测舱自动接受 Android SDK 许可（仅限 SDK 组件，不含 AEHD 等系统驱动）</span>
          </label>
        </template>
      </div>

      <!-- ④ 安装进度 -->
      <div v-if="step === 4" class="ob-rows">
        <div class="ob-bar"><span :style="{ width: `${installPercent}%` }" /></div>
        <div class="ob-bar-meta">
          <span>{{ installDone }} / {{ installTotal }} 项</span>
          <code v-if="installPhase === 'running'">
            {{ installCurrent }} · 已用 {{ installElapsed }}<template v-if="installPercent > 0"> · {{ installPercent }}%</template>
          </code>
        </div>
        <template v-for="item in installPackages" :key="item.package">
          <div class="ob-row">
            <LoaderCircle v-if="installStatuses[item.package] === 'running'" :size="13" class="is-spinning" />
            <CircleCheck v-else-if="installStatuses[item.package] === 'done'" :size="13" class="tone-ok" />
            <CircleAlert v-else-if="installStatuses[item.package] === 'failed'" :size="13" class="tone-error" />
            <Circle v-else :size="13" class="tone-idle" />
            <span class="ob-row-label">{{ item.label }}</span>
            <code class="ob-row-note">{{ packageNote(item.package) }}</code>
          </div>
          <p v-if="installStatuses[item.package] === 'failed' && install.failures.value[item.package]" class="ob-row-reason">
            {{ install.failures.value[item.package] }}
          </p>
        </template>
        <div v-if="installError && installPhase !== 'cancelled'" class="ob-error">{{ installError }}</div>
        <div v-if="installHint" class="ob-hint">{{ installHint }}</div>
      </div>

      <!-- ⑤ 拉起模拟器 -->
      <div v-if="step === 5" class="ob-rows">
        <div class="ob-row">
          <CircleCheck :size="13" class="tone-ok" />
          <span class="ob-row-label">必需组件已就绪</span>
        </div>
        <template v-if="avds.length">
          <label class="ob-field">
            <span>选择模拟器实例</span>
            <select v-model="selectedAvd">
              <option v-for="name in avds" :key="name" :value="name">{{ name }}</option>
            </select>
          </label>
          <div class="ob-row">
            <Circle :size="13" :class="selectedOnline ? 'tone-ok' : 'tone-idle'" />
            <span class="ob-row-label">
              {{ selectedOnline ? `已上线 · ${selectedOnlineDevice?.serial}` : `${selectedAvd} · 未启动` }}
            </span>
          </div>
        </template>
        <template v-else>
          <div class="ob-row">
            <TriangleAlert :size="13" class="tone-warn" />
            <span class="ob-row-label">还没建模拟器实例（AVD），先建一台</span>
          </div>
          <label class="ob-field">
            <span>实例名称</span>
            <input v-model="avdName" type="text" placeholder="mvp_test" :disabled="!!busyAvd" />
          </label>
          <!-- 装了多个版本才需要选；只有一个时直接用它，少一步操作 -->
          <label v-if="imageOptions.length > 1" class="ob-field">
            <span>系统镜像</span>
            <select v-model="avdImage" :disabled="!!busyAvd">
              <option v-for="image in imageOptions" :key="image" :value="image">{{ imageLabelOf(image) }}</option>
            </select>
          </label>
          <p class="ob-hint">将使用镜像：{{ avdImage ? imageLabelOf(avdImage) : imageHint }}</p>
        </template>
        <div v-if="busyAvd" class="ob-row">
          <LoaderCircle :size="13" class="is-spinning" />
          <span class="ob-row-label">正在启动 {{ busyAvd }} · {{ stageLabel }} · {{ elapsed }}s</span>
        </div>
        <div v-if="startError || launchError" class="ob-error">{{ startError || launchError }}</div>
      </div>

      <!-- ⑥ 收尾 -->
      <div v-if="step === 6" class="ob-rows">
        <div class="ob-row">
          <CircleCheck :size="13" class="tone-ok" />
          <span class="ob-row-label">{{ deviceOnline ? `模拟器运行中 · ${activeSerial}` : '已跳过启动' }}</span>
        </div>
        <div class="ob-row">
          <CircleCheck :size="13" class="tone-ok" />
          <span class="ob-row-label">MCP 链路已就绪</span>
        </div>
        <div v-if="keyboardReady" class="ob-row">
          <CircleCheck :size="13" class="tone-ok" />
          <span class="ob-row-label">ADBKeyboard 中文输入</span>
          <em class="ob-row-note">已就绪</em>
        </div>
        <!-- 剩下的活一次点完：这里只列「能自动补的」，不给需要用户动手的项 -->
        <div v-if="fixItems.length" class="ob-divider">还有 {{ fixItems.length }} 项可以顺手补上：</div>
        <div v-for="item in fixItems" :key="item.key" class="ob-row">
          <LoaderCircle v-if="fixing && fixingKey === item.key" :size="13" class="is-spinning" />
          <Download v-else :size="13" class="tone-info" />
          <span class="ob-row-label">{{ item.label }}</span>
          <em class="ob-tag">可自动</em>
        </div>
        <div v-if="fixing && installTotal" class="ob-bar"><span :style="{ width: `${installPercent}%` }" /></div>
        <p v-if="fixItems.length" class="ob-hint">不补也不影响使用，环境面板里随时能再来一次。</p>
        <div v-if="startError || launchError" class="ob-error">{{ startError || launchError }}</div>
      </div>

      <footer class="ob-foot">
        <p class="ob-status">{{ status }}</p>
        <div class="ob-buttons">
          <button v-if="step === 1" class="ob-btn ob-btn-ghost" type="button" @click="emit('close')">稍后再说</button>
          <button v-if="step === 1" class="ob-btn" type="button" :disabled="envLoading" @click="beginCheck">
            开始检查
          </button>

          <button v-if="step === 2 && !envLoading && envError" class="ob-btn" type="button" @click="emit('refresh')">
            重试检查
          </button>

          <template v-if="step === 3">
            <button v-if="autoItems.length" class="ob-btn" type="button" :disabled="!licenseOk" @click="beginInstall">
              同意并安装 {{ autoItems.length }} 项
            </button>
            <button class="ob-btn ob-btn-ghost" type="button" @click="step = 5">
              {{ autoItems.length ? '跳过安装，下一步' : '下一步' }}
            </button>
          </template>

          <template v-if="step === 4">
            <button v-if="installPhase === 'running'" class="ob-btn ob-btn-ghost" type="button" @click="cancelInstall">
              取消安装
            </button>
            <button v-else-if="installPhase === 'cancelled'" class="ob-btn" type="button" @click="beginInstall">
              重新安装
            </button>
            <button v-else class="ob-btn" type="button" @click="step = 5">下一步</button>
          </template>

          <template v-if="step === 5">
            <button v-if="!avds.length" class="ob-btn" type="button" :disabled="!!busyAvd || !avdName" @click="createAndStart">
              创建并启动模拟器
            </button>
            <button
              v-else
              class="ob-btn"
              type="button"
              :disabled="!!busyAvd || selectedOnline"
              @click="emit('startDevice', selectedAvd)"
            >
              {{ selectedOnline ? '已启动' : (busyAvd ? '启动中…' : '启动模拟器') }}
            </button>
            <button class="ob-btn ob-btn-ghost" type="button" @click="step = 6">
              {{ selectedOnline ? '下一步' : '跳过' }}
            </button>
          </template>

          <template v-if="step === 6">
            <button
              v-if="fixItems.length"
              class="ob-btn ob-btn-ghost"
              type="button"
              :disabled="fixing"
              @click="emit('fixAll')"
            >
              <LoaderCircle v-if="fixing" :size="13" class="is-spinning" />
              {{ fixing ? '补齐中…' : `一键补齐 ${fixItems.length} 项` }}
            </button>
            <button class="ob-btn" type="button" @click="finish">进入控制台</button>
          </template>
        </div>
      </footer>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import {
  Circle,
  CircleAlert,
  CircleCheck,
  Download,
  FolderOpen,
  LoaderCircle,
  TriangleAlert,
  X,
} from '../icons';
import { imageLabelOf } from '../image-label';
import type { InstallController } from '../useInstall';

type EnvItem = { key: string; label: string; level: string; ok: boolean; detail: string; action?: string };
type ManualItem = { key: string; label: string; level?: string; kind?: string; action?: string; detail?: string };
type EnvData = {
  ok: boolean;
  sdk_root: string;
  items: EnvItem[];
  hint: string | null;
  avds?: string[];
  system_images?: string[];
  adb_keyboard?: { ok?: boolean };
  [key: string]: unknown;
};
type DeviceItem = { serial: string; state: string; avd?: string | null };

const STEPS = 6;
const STAGE_TEXT: Record<string, string> = {
  launching: '启动进程',
  booting: '开机中',
  bootanim: '开机动画',
  package: '加载应用',
  unlock: '解锁屏幕',
  ui: '界面就绪',
  ready: '完成',
};

const props = defineProps<{
  visible: boolean;
  envData: EnvData | null;
  envLoading: boolean;
  envError: string;
  install: InstallController;
  avds: string[];
  devices: DeviceItem[];
  busyAvd: string | null;
  stage: string;
  elapsed: number;
  sdkSaving: boolean;
  imeInstalling: boolean;
  /** 启动失败的原因（父组件统一记在 globalError，引导层挡住 toast，这里再显一次） */
  launchError: string;
}>();

const emit = defineEmits<{
  close: [];
  refresh: [];
  changeSdk: [];
  installConfirm: [];
  createAvd: [name: string, systemImage?: string];
  startDevice: [avd: string];
  fixAll: [];
  finish: [];
}>();

const step = ref(1);
const licenseOk = ref(false);
/** 系统级检查明细是否展开：默认折叠，展开只是给愿意深究的人看 */
const showSystem = ref(false);
const selectedAvd = ref('');
const avdName = ref('mvp_test');
const startError = ref('');

const requiredItems = computed(() => props.envData?.items.filter((i) => i.level === 'required') ?? []);
const installReady = computed(() => Boolean(props.envData?.ok));
/** 系统级检查的兜底名单：后端还没给 kind 时按 key 认 */
const SYSTEM_KEYS = new Set(['virtualization', 'acceleration', 'disk']);
/**
 * 引导第 3 步只折叠展示「系统级」项。
 *
 * 这些项（虚拟化、硬件加速）检测结论并不可靠，实际不影响首次使用；
 * 列成「需要你处理」只会让人以为不装就用不了。设备侧项（ADBKeyboard）
 * 也不在这里 —— 它在第 6 步跟其它剩余项一起「一键补齐」。
 */
const systemItems = computed(() => {
  const solved = new Set((props.envData?.items ?? []).filter((i) => i.ok).map((i) => i.key));
  return (props.install.manualItems.value as ManualItem[]).filter(
    (item) => !solved.has(item.key) && (item.kind === 'system' || SYSTEM_KEYS.has(item.key)),
  );
});
const autoItems = computed(() => {
  // 第 3 步的「可自动安装」= 安装计划里的包对应的体检项
  const keys = new Set(props.install.packages.value.map((item) => item.env_key));
  return requiredItems.value.filter((item) => !item.ok && keys.has(item.key));
});

const installPhase = computed(() => props.install.phase.value);
const installPercent = computed(() => props.install.percent.value);
const installDone = computed(() => props.install.doneCount.value);
const installTotal = computed(() => props.install.totalCount.value);
const installCurrent = computed(() => props.install.currentLabel.value);
const installElapsed = computed(() => {
  const total = props.install.elapsed.value ?? 0;
  if (total < 60) return `${total} 秒`;
  return `${Math.floor(total / 60)} 分 ${String(total % 60).padStart(2, '0')} 秒`;
});
const installPackages = computed(() => props.install.packages.value);
const installStatuses = computed(() => props.install.statuses.value);
const installError = computed(() => props.install.error.value);
const installHint = computed(() => props.install.hint.value);

const onlineDevice = computed(() => props.devices.find((item) => item.state === 'device') ?? null);
const deviceOnline = computed(() => Boolean(onlineDevice.value));
const onlineSerial = computed(() => onlineDevice.value?.serial ?? '');

/**
 * 「选中的这台」是否已经在线。
 *
 * 不能拿任意一台在线设备冒充：多开时先启动了 A，用户在引导里选 B，
 * 按钮要是显示「已启动」就骗人了。所以按 avd 名精确对。
 */
const selectedOnlineDevice = computed(() => {
  const avd = selectedAvd.value;
  if (!avd) return null;
  const exact = props.devices.find((item) => item.state === 'device' && item.avd === avd);
  if (exact) return exact;
  // adb 拿不到 avd 名（字段为空）时，只有「单实例 + 单在线设备」才敢认，宁可让点也不误灰
  const online = props.devices.filter((item) => item.state === 'device');
  if (online.length === 1 && !online[0].avd && props.avds.length === 1) return online[0];
  return null;
});
const selectedOnline = computed(() => Boolean(selectedOnlineDevice.value));
/** 第 6 步优先报选中实例的 serial，多开时不至于显示成另一台 */
const activeSerial = computed(() => selectedOnlineDevice.value?.serial ?? onlineSerial.value);
const keyboardReady = computed(() => Boolean(props.envData?.adb_keyboard?.ok));
/**
 * 第 6 步「一键补齐」的待办。
 *
 * 只收「点一下就能自动搞定」的：没装完的 SDK 包 + 设备侧输入法。
 * 系统级项（虚拟化/加速）不进来 —— 那些不是按个按钮就能好的，列出来只会让人卡在收尾页。
 */
const fixItems = computed<Array<{ key: string; label: string }>>(() => {
  const list: Array<{ key: string; label: string }> = [];
  for (const item of props.install.packages.value) {
    if (props.install.statuses.value[item.package] === 'done') continue;
    list.push({ key: item.package, label: item.label });
  }
  if (!keyboardReady.value && deviceOnline.value) {
    list.push({ key: 'adb_keyboard', label: 'ADBKeyboard 中文输入' });
  }
  return list;
});
const fixing = computed(() => props.install.running.value || props.imeInstalling);
/** 正在补哪一项：让列表里的那一行转圈，而不是整块一起转 */
const fixingKey = computed(() => (props.imeInstalling ? 'adb_keyboard' : props.install.current.value));
const imageHint = computed(() => {
  const first = props.envData?.system_images?.[0];
  return first ? imageLabelOf(first) : '未安装系统镜像';
});
/** 已装镜像列表：装了多版本时让用户挑，只有一个时下拉不显示 */
const imageOptions = computed(() => props.envData?.system_images ?? []);
const avdImage = ref('');
// 镜像列表是异步来的（体检报告晚于第 5 步渲染），到位后补一个默认值
watch(imageOptions, (list) => {
  if (!avdImage.value && list.length) avdImage.value = list[0];
}, { immediate: true });

/** `android-33/google_apis_playstore/x86_64` → `Android 13 · Google Play 版 · x86_64` */
const stageLabel = computed(() => STAGE_TEXT[props.stage] || '准备中');

const stepLabel = computed(() => ['① 迎接', '② 体检中', '③ 补齐依赖', '④ 安装进度', '⑤ 拉起模拟器', '⑥ 收尾'][step.value - 1]);
/** 第 3 步读计划失败的统一判定：此时不能显示「缺 N 项」，实际是没读到 */
const planFailed = computed(() => installPhase.value === 'failed' || installPhase.value === 'blocked');
const kicker = computed(() => {
  switch (step.value) {
    case 1: return '首次打开';
    case 2: return '后台静默扫描';
    case 3:
      if (planFailed.value) return '安装计划不可用';
      if (installReady.value) return '环境就绪';
      return autoItems.value.length ? `缺 ${autoItems.value.length} 项` : '无需安装';
    case 4: return `安装队列 · ${installDone.value}/${installTotal.value} 项完成`;
    case 5: return '环境就绪';
    default: return '就绪 · 可随时关闭';
  }
});
const title = computed(() => {
  switch (step.value) {
    case 1: return '嗨，先花 10 秒准备一下';
    case 2: return '正在检查环境';
    case 3:
      if (planFailed.value) return '没能读取安装计划';
      if (installReady.value) return '环境已经就绪';
      return autoItems.value.length ? '能装的我都装好' : '没有要装的了';
    case 4: return '正在安装缺失组件';
    case 5: return props.avds.length ? '好了，启动一台模拟器？' : '先建一台模拟器';
    default: return '准备完了';
  }
});
const desc = computed(() => {
  switch (step.value) {
    case 1:
      return '先确认 Android SDK 放在哪，组件会下载到这里。缺什么我一键装好，你只管下一步。';
    case 2:
      return '不转圈、不卡住。每项一行，勾完就过。';
    case 3:
      if (planFailed.value) return '比对仓库清单这一步没走通，重试一次；一直失败可以先跳过，到环境检测里单个装。';
      if (installReady.value) return '必需组件都齐了，可以直接拉起一台模拟器。';
      if (!autoItems.value.length) return '没有需要下载的组件，直接下一步。';
      return '能自动装的都在这里，一键开始；系统级检查不影响使用，真起不来时再看也不迟。';
    case 4:
      return '显示当前包与进度。可取消；关掉软件下次会接着装。';
    case 5:
      if (selectedOnline.value) return `${selectedAvd.value} 已经在跑了，直接下一步就行。`;
      return props.avds.length
        ? '启动后模拟器是独立窗口——你随时能关掉它，面板不受影响。'
        : `将用已安装镜像 ${imageHint.value} 创建实例，然后直接启动。`;
    default:
      return '模拟器起来了，Agent 就能通过 MCP 直接操作设备。';
  }
});
const status = computed(() => {
  if (props.busyAvd) return `正在启动 ${props.busyAvd} · ${stageLabel.value} · ${props.elapsed}s`;
  if (step.value === 2) return props.envLoading ? '正在检查…' : (props.envError || '');
  return '';
});

function packageNote(pkg: string) {
  switch (installStatuses.value[pkg]) {
    case 'running': return '进行中';
    case 'done': return '完成';
    // 完整原因单独一行显示，行内只放短标签
    case 'failed': return '失败';
    case 'cancelled': return '已取消';
    case 'skipped': return '已跳过（需设备在线）';
    default: return '等待中';
  }
}

function beginCheck() {
  step.value = 2;
  emit('refresh');
}

/** 第 3 步读计划失败后重跑一次（复用同一份体检报告，不再重新扫环境） */
async function retryPrepare() {
  await props.install.prepare(props.envData as Record<string, unknown> | null);
}

async function beginInstall() {
  if (!licenseOk.value) return;
  step.value = 4;
  emit('installConfirm');
}

async function cancelInstall() {
  await props.install.cancel();
}

function createAndStart() {
  startError.value = '';
  // 带上用户选的镜像：装了多版本时，不传就会落到「已装的第一项」，容易建错版本
  emit('createAvd', avdName.value.trim(), avdImage.value || undefined);
}

function finish() {
  emit('finish');
}

// 体检结束 → 自动进第 3 步（体检本身失败就留在第 2 步显示原因）
watch(
  () => props.envLoading,
  (loading, previous) => {
    if (!previous || loading || step.value !== 2) return;
    if (props.envError) return;
    if (!props.envData) return;
    // 进第 3 步前把安装计划拉过来，界面才能分「可自动 / 需手动」
    void props.install.prepare(props.envData as Record<string, unknown>);
    step.value = 3;
  },
);

// 安装结束 → 自动进第 5 步
watch(installPhase, (phase) => {
  if (step.value !== 4) return;
  if (phase === 'done') step.value = 5;
  if (phase === 'failed') startError.value = installError.value || '安装失败';
});

// 设备上线 → 进第 6 步
watch(deviceOnline, (online) => {
  if (online && step.value === 5) step.value = 6;
  if (online) startError.value = '';
});

// 选中这台启动成功 → 也进第 6 步。
// 上面那条只管「从无到有」，先启动过别的实例时 deviceOnline 早就是 true，不会触发。
watch(selectedOnline, (online) => {
  if (online && step.value === 5) step.value = 6;
  if (online) startError.value = '';
});

/**
 * 关闭引导。
 *
 * 任何一步都要能关：右上角 X、Esc、点遮罩。安装进行中也允许关 ——
 * 安装状态机在父层，关掉只是收起界面，任务照跑，环境面板能看进度。
 */
function requestClose() {
  emit('close');
}

function onKey(event: KeyboardEvent) {
  if (event.key === 'Escape') requestClose();
}

onBeforeUnmount(() => window.removeEventListener('keydown', onKey));

// 重新打开引导时回到第 1 步
watch(
  () => props.visible,
  (visible) => {
    if (visible) window.addEventListener('keydown', onKey);
    else window.removeEventListener('keydown', onKey);
    if (!visible) return;
    step.value = 1;
    licenseOk.value = false;
    showSystem.value = false;
    startError.value = '';
    if (props.avds.length) selectedAvd.value = props.avds[0];
  },
  { immediate: true },
);

watch(
  () => props.avds,
  (list) => {
    if (list.length && !list.includes(selectedAvd.value)) selectedAvd.value = list[0];
  },
  { immediate: true },
);

defineExpose({ step });
</script>

<style scoped>
.ob-mask { position: fixed; inset: 0; z-index: 60; display: flex; align-items: center; justify-content: center; padding: 20px; background: rgba(15, 23, 42, .38); backdrop-filter: blur(2px); }
.ob-card { width: min(720px, 100%); max-height: 100%; overflow: auto; display: flex; flex-direction: column; gap: 6px; padding: 22px 24px 16px; border-radius: 16px; background: #fff; box-shadow: 0 24px 60px rgba(15, 23, 42, .24); }
.ob-head { display: flex; align-items: center; justify-content: space-between; }
.ob-head-right { display: inline-flex; align-items: center; gap: 8px; }
.ob-close { display: inline-flex; align-items: center; justify-content: center; width: 24px; height: 24px; border: none; border-radius: 7px; background: transparent; color: #9ca3af; cursor: pointer; }
.ob-close:hover { background: #f3f4f6; color: #4b5563; }
.ob-step { font-size: 11px; font-weight: 700; color: #059669; letter-spacing: .04em; }
.ob-count { font-size: 11px; color: #9ca3af; }
.ob-kicker { margin: 14px 0 2px; font-size: 11px; color: #9ca3af; }
.ob-card h2 { margin: 0 0 6px; font-size: 17px; font-weight: 700; color: #111827; }
.ob-desc { margin: 0; font-size: 12px; line-height: 1.6; color: #6b7280; }
.ob-sdk { display: flex; align-items: center; gap: 10px; margin-top: 10px; padding: 9px 12px; border-radius: 10px; background: #f9fafb; border: 1px solid #e5e7eb; }
.ob-sdk-label { font-size: 10px; font-weight: 700; color: #6b7280; flex: none; }
.ob-sdk code { flex: 1; min-width: 0; font-family: Consolas, monospace; font-size: 11px; color: #374151; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ob-rows { display: flex; flex-direction: column; gap: 2px; margin-top: 14px; }
.ob-row { display: flex; align-items: center; gap: 7px; padding: 6px 0; border-top: 1px solid #f3f4f6; font-size: 12px; min-width: 0; }
.ob-row:first-child { border-top: 0; }
.ob-row-label { color: #1f2937; flex: none; }
.ob-row-note { margin-left: auto; font-family: Consolas, monospace; font-size: 10px; color: #9ca3af; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 55%; }
.ob-row-reason { margin: 0 0 4px 19px; font-size: 10px; line-height: 1.5; color: #b91c1c; word-break: break-word; }
.ob-row-muted .ob-row-label { color: #6b7280; }
.ob-note { align-self: flex-start; margin: 8px 0 0; padding: 0; border: none; background: transparent; font-family: inherit; font-size: 10px; color: #9ca3af; cursor: pointer; text-align: left; }
.ob-note:hover { color: #6b7280; text-decoration: underline; }
.ob-tag { margin-left: auto; font-style: normal; font-size: 10px; color: #059669; background: #ecfdf5; border-radius: 6px; padding: 2px 7px; }
.ob-divider { padding: 10px 0 4px; font-size: 10px; color: #9ca3af; border-top: 1px solid #f3f4f6; }
.ob-license { display: flex; align-items: flex-start; gap: 7px; margin-top: 10px; padding: 9px 11px; border-radius: 9px; background: #f9fafb; border: 1px dashed #d1d5db; font-size: 11px; color: #374151; cursor: pointer; }
.ob-license input { margin-top: 2px; accent-color: #10b981; }
.ob-field { display: flex; align-items: center; gap: 10px; padding: 6px 0; font-size: 12px; color: #374151; }
.ob-field span { flex: none; color: #6b7280; font-size: 11px; }
.ob-field select, .ob-field input { flex: 1; min-width: 0; height: 30px; padding: 0 9px; border: 1px solid #d1d5db; border-radius: 8px; font-size: 12px; font-family: inherit; color: #1f2937; background: #fff; }
.ob-bar { height: 6px; border-radius: 999px; background: #f1f5f9; overflow: hidden; margin-bottom: 4px; }
.ob-bar span { display: block; height: 100%; border-radius: 999px; background: linear-gradient(90deg, #34d399, #10b981); transition: width .25s ease; }
.ob-bar-meta { display: flex; align-items: center; gap: 10px; font-size: 10px; color: #6b7280; padding-bottom: 6px; }
.ob-bar-meta code { margin-left: auto; font-family: Consolas, monospace; color: #059669; }
.ob-error { margin-top: 8px; padding: 8px 10px; border-radius: 8px; background: #fef2f2; border: 1px solid #fecaca; color: #b91c1c; font-size: 11px; }
.ob-hint { margin: 6px 0 0; font-size: 10px; color: #9ca3af; }
/* 放在 flex column 里不跟着拉满宽度 */
.ob-retry { align-self: flex-start; margin-top: 8px; }
.ob-foot { display: flex; align-items: flex-end; justify-content: space-between; gap: 12px; margin-top: 18px; padding-top: 12px; border-top: 1px solid #f3f4f6; }
.ob-status { margin: 0; font-size: 11px; color: #059669; min-width: 0; }
.ob-buttons { display: flex; align-items: center; gap: 8px; flex: none; }
.ob-btn { display: inline-flex; align-items: center; gap: 5px; height: 32px; padding: 0 14px; border-radius: 9px; border: 1px solid #10b981; background: #10b981; color: #fff; font-size: 12px; font-weight: 600; cursor: pointer; font-family: inherit; }
.ob-btn:disabled { opacity: .5; cursor: not-allowed; }
.ob-btn-ghost { border-color: #d1d5db; background: #fff; color: #374151; }
.ob-btn-mini { height: 26px; padding: 0 9px; border-color: #d1d5db; background: #fff; color: #374151; font-size: 11px; }
.tone-ok { color: #10b981; }
.tone-idle { color: #9ca3af; }
.tone-error { color: #dc2626; }
.tone-warn { color: #d97706; }
.tone-info { color: #059669; }
.is-spinning { animation: ob-spin .8s linear infinite; }
@keyframes ob-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .is-spinning { animation: none; } }
</style>
