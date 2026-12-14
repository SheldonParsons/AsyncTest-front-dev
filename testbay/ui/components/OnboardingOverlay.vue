<template>
  <div v-if="visible" class="ob-mask" role="dialog" aria-modal="true" aria-label="首次启动引导">
    <div class="ob-card">
      <header class="ob-head">
        <span class="ob-step">{{ stepLabel }}</span>
        <span class="ob-count">{{ step }} / {{ STEPS }}</span>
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
          <div v-if="manualItems.length" class="ob-divider">以下几项需要你处理（勾选表示已知晓）：</div>
          <label v-for="item in manualItems" :key="item.key" class="ob-row ob-row-check">
            <input v-model="acked" type="checkbox" :value="item.key" />
            <span class="ob-row-label">{{ item.label }}</span>
            <em class="ob-row-note">{{ item.action || '按提示处理' }}</em>
          </label>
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
        <div v-if="installError" class="ob-error">{{ installError }}</div>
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
        <div class="ob-row">
          <CircleCheck v-if="keyboardReady" :size="13" class="tone-ok" />
          <TriangleAlert v-else :size="13" class="tone-warn" />
          <span class="ob-row-label">ADBKeyboard 中文输入</span>
          <em class="ob-row-note">{{ keyboardReady ? '已就绪' : (deviceOnline ? '未安装（可选）' : '需设备在线才能装') }}</em>
        </div>
        <p v-if="!keyboardReady && deviceOnline" class="ob-hint">
          Agent 输入中文要用它，不装也不影响其他功能。
        </p>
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
              取消（当前包会跑完）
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
              v-if="!keyboardReady && deviceOnline"
              class="ob-btn ob-btn-ghost"
              type="button"
              :disabled="imeInstalling"
              @click="installIme"
            >
              {{ imeInstalling ? '安装中…' : '装中文输入法' }}
            </button>
            <button class="ob-btn" type="button" @click="finish">进入控制台</button>
          </template>
        </div>
      </footer>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import {
  Circle,
  CircleAlert,
  CircleCheck,
  Download,
  FolderOpen,
  LoaderCircle,
  TriangleAlert,
} from '../icons';
import { imageLabelOf } from '../image-label';
import type { InstallController } from '../useInstall';

type EnvItem = { key: string; label: string; level: string; ok: boolean; detail: string; action?: string };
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
  installIme: [];
  finish: [];
}>();

const step = ref(1);
const licenseOk = ref(false);
const acked = ref<string[]>([]);
const selectedAvd = ref('');
const avdName = ref('mvp_test');
const startError = ref('');

const requiredItems = computed(() => props.envData?.items.filter((i) => i.level === 'required') ?? []);
const installReady = computed(() => Boolean(props.envData?.ok));
const manualItems = computed(() => {
  // 与环境面板同一条规则：体检已经 ok 的项不该再算「装不了」。
  // 否则用户装完组件、起了模拟器，这一步还要求他勾选已知晓。
  const solved = new Set((props.envData?.items ?? []).filter((i) => i.ok).map((i) => i.key));
  return props.install.manualItems.value.filter((item) => !solved.has(item.key));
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
    case 3: return planFailed.value ? '安装计划不可用' : (installReady.value ? '环境就绪' : `缺 ${autoItems.value.length + manualItems.value.length} 项`);
    case 4: return `安装队列 · ${installDone.value}/${installTotal.value} 项完成`;
    case 5: return '环境就绪';
    default: return '就绪 · 可随时关闭';
  }
});
const title = computed(() => {
  switch (step.value) {
    case 1: return '嗨，先花 10 秒准备一下';
    case 2: return '正在检查环境';
    case 3: return planFailed.value ? '没能读取安装计划' : (installReady.value ? '环境已经就绪' : '能装的我都装好');
    case 4: return '正在安装缺失组件';
    case 5: return props.avds.length ? '好了，启动一台模拟器？' : '先建一台模拟器';
    default: return '准备完了';
  }
});
const desc = computed(() => {
  switch (step.value) {
    case 1:
      return '先确认 Android SDK 放在哪，组件会下载到这里。缺的能装的我直接装好，装不了的我告诉你在哪点。';
    case 2:
      return '不转圈、不卡住。每项一行，勾完就过。';
    case 3:
      if (planFailed.value) return '比对仓库清单这一步没走通，重试一次；一直失败可以先跳过，到环境检测里单个装。';
      return installReady.value
        ? '必需组件都齐了，可以直接拉起一台模拟器。'
        : '能自动装的排在前面，一键开始；系统级的只给官方入口，不会偷偷动你的电脑。';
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
  if (step.value === 3 && manualItems.value.length) {
    const pending = manualItems.value.filter((item) => !acked.value.includes(item.key));
    return pending.length ? `还有 ${pending.length} 项需你确认` : '';
  }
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

function installIme() {
  emit('installIme');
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

// 重新打开引导时回到第 1 步
watch(
  () => props.visible,
  (visible) => {
    if (!visible) return;
    step.value = 1;
    licenseOk.value = false;
    acked.value = [];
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
.ob-row-check { cursor: pointer; }
.ob-row-check input { accent-color: #10b981; }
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
