/**
 * SDK 组件安装状态机（渲染进程侧）。
 *
 * 环境面板和首次引导都要「装组件」，但它们的界面完全不同。把状态与调用
 * 抽到这里，两份界面共用一套进度、许可、取消逻辑，不会出现「引导里能取消、
 * 面板里不能」这种不一致。
 *
 * 进度有两个来源，别混：
 *   - `overall` 事件：队列里已完成包数 / 总包数，画总进度条用它
 *   - `package_progress` / `download`：当前包的下载百分比，画当前包细进度用它
 */

import { computed, ref } from 'vue';

import { androidVersion, tagLabel } from './image-label';
import type { CallResult } from './types';

export type PlanPackage = { package: string; env_key: string; label: string; reason: string };
export type InstallPlan = {
  ok: boolean;
  blocked: { code: string; message: string; hint?: string } | null;
  default_system_image?: string;
  packages: PlanPackage[];
};
/** 只能给指引、装不了的项（CPU 虚拟化、磁盘、需要在线设备等） */
export type ManualItem = { key: string; label: string; level?: string; action?: string; detail?: string };

export type InstallEvent = {
  type: string;
  package?: string;
  percent?: number;
  bytes?: number;
  total?: number;
  done?: number;
  totalCount?: number;
  error?: string;
  line?: string;
  blocked?: { code: string; message: string; hint?: string };
};

export type PackageStatus = 'waiting' | 'running' | 'done' | 'failed' | 'cancelled' | 'skipped';

export type InstallPhase = 'idle' | 'planning' | 'need-license' | 'running' | 'done' | 'failed' | 'blocked' | 'cancelled';

/** `cwz_sdk_queue` 返回的队列快照（只列这里用得到的字段） */
export type InstallQueueLike = {
  status?: string;
  current?: string | null;
  blocked?: { code: string; message: string; hint?: string } | null;
  items?: Array<{ package: string; status: string; error?: string | null; progress?: number }>;
};

type CallFn = (name: string, args?: Record<string, unknown>) => Promise<CallResult | null>;

export function useInstall(call: CallFn, options: { onFinish?: (ok: boolean) => void } = {}) {
  const phase = ref<InstallPhase>('idle');
  const plan = ref<InstallPlan | null>(null);
  const percent = ref(0);
  const doneCount = ref(0);
  const totalCount = ref(0);
  const current = ref('');
  const currentPercent = ref(0);
  const error = ref('');
  const hint = ref('');
  /** 包名 → 状态 */
  const statuses = ref<Record<string, PackageStatus>>({});
  /** 包名 → 错误信息 */
  const failures = ref<Record<string, string>>({});
  /** 装不了、只能给指引的项 */
  const manualItems = ref<ManualItem[]>([]);
  /** 本轮安装已用时（秒）。sdkmanager 在非交互环境里**不回显进度**，
   *  1GB 的系统镜像要下好几分钟，光看 0% 会以为卡死，得有确定性反馈 */
  const elapsed = ref(0);
  /** 当前包已下载字节 / 总字节（镜像直下会持续给真实数字） */
  const downloadBytes = ref(0);
  const downloadTotal = ref(0);
  let timer: ReturnType<typeof setInterval> | null = null;
  let pollTimer: ReturnType<typeof setInterval> | null = null;

  function startTimer() {
    stopTimer();
    const begin = Date.now();
    elapsed.value = 0;
    timer = setInterval(() => {
      elapsed.value = Math.floor((Date.now() - begin) / 1000);
    }, 1000);
  }

  function stopTimer() {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
  }

  function stopPoll() {
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
  }

  /** 「等这一轮装完」的等待者：fixAll 这类串行流程需要等前一步真正结束 */
  let doneResolvers: Array<(ok: boolean) => void> = [];
  function settleWaiters(ok: boolean) {
    const list = doneResolvers;
    doneResolvers = [];
    for (const resolve of list) resolve(ok);
  }
  function waitDone(): Promise<boolean> {
    if (!running.value) return Promise.resolve(phase.value === 'done');
    return new Promise((resolve) => doneResolvers.push(resolve));
  }

  const downloadedText = computed(() => {
    if (!downloadBytes.value) return '';
    const mb = (value: number) => `${(value / 1048576).toFixed(1)} MB`;
    return downloadTotal.value > 0
      ? `${mb(downloadBytes.value)} / ${mb(downloadTotal.value)}`
      : mb(downloadBytes.value);
  });

  const packages = computed(() => plan.value?.packages ?? []);
  const running = computed(() => phase.value === 'running' || phase.value === 'planning');
  const hasWork = computed(() => packages.value.length > 0);
  const currentLabel = computed(
    () => packages.value.find((item) => item.package === current.value)?.label ?? current.value,
  );

  function reset() {
    stopTimer();
    stopPoll();
    settleWaiters(false);
    elapsed.value = 0;
    downloadBytes.value = 0;
    downloadTotal.value = 0;
    phase.value = 'idle';
    percent.value = 0;
    doneCount.value = 0;
    totalCount.value = 0;
    current.value = '';
    currentPercent.value = 0;
    error.value = '';
    hint.value = '';
    statuses.value = {};
    failures.value = {};
    manualItems.value = [];
  }

  /**
   * 拉安装计划（只算不装）。
   *
   * 走 `cwz_onboarding_state` 而不是 `cwz_sdk_plan`：前者除了包列表还给出
   * 「装不了、只给指引」的项，界面才能把 CPU 虚拟化/磁盘这类一并说明白。
   */
  async function prepare(report?: Record<string, unknown> | null) {
    phase.value = 'planning';
    error.value = '';
    hint.value = '';
    failures.value = {};
    try {
      const reply = await call('cwz_onboarding_state', report ? { report } : {});
      if (!reply?.ok) {
        phase.value = 'failed';
        error.value = reply?.error?.message || '读取安装计划失败';
        hint.value = reply?.error?.hint || '';
        // 清掉上一轮残留：否则界面会把旧包列表当成「这次读到的计划」
        plan.value = { ok: false, blocked: null, packages: [] };
        statuses.value = {};
        totalCount.value = 0;
        doneCount.value = 0;
        percent.value = 0;
        return null;
      }
      const data = reply.data as {
        plan?: { ready?: boolean; packages?: PlanPackage[]; manual?: ManualItem[] } | null;
      };
      const next: InstallPlan = {
        ok: Boolean(data?.plan?.ready),
        blocked: null,
        packages: data?.plan?.packages ?? [],
      };
      plan.value = next;
      manualItems.value = data?.plan?.manual ?? [];
      statuses.value = {};
      totalCount.value = next.packages.length;
      doneCount.value = 0;
      percent.value = 0;
      for (const item of next.packages) statuses.value[item.package] = 'waiting';
      phase.value = next.packages.length ? 'need-license' : 'done';
      return next;
    } catch (e: any) {
      phase.value = 'failed';
      error.value = e?.message || String(e);
      return null;
    }
  }

  /**
   * 只刷新「装不了、需要你在系统里处理」的清单。
   *
   * 这份清单是**准备安装那一刻**的分类结论（有没有在线设备、硬件加速开没开）。
   * 用户之后启动模拟器、在系统里打开 WHPX 都会让它过时，而界面上那几条指引会一直挂着，
   * 看起来像「明明好了还说没装」。复检时跟着体检结果重算一遍。
   */
  async function refreshManual(report?: Record<string, unknown> | null) {
    try {
      const reply = await call('cwz_onboarding_state', report ? { report } : {});
      if (!reply?.ok) return;
      const data = reply.data as { plan?: { manual?: ManualItem[] } | null };
      manualItems.value = data?.plan?.manual ?? [];
    } catch {
      /* 拉不到就保留旧清单，刷新失败不该把界面打崩 */
    }
  }

  /** 事件回调：接到主进程推来的安装事件 */
  function applyEvent(event: InstallEvent) {
    if (!event || typeof event.type !== 'string') return;
    const pkg = planKeyOf(event.package ?? '');
    switch (event.type) {
      case 'package_start':
        if (pkg) {
          statuses.value[pkg] = 'running';
          current.value = pkg;
          currentPercent.value = 0;
          downloadBytes.value = 0;
          downloadTotal.value = 0;
        }
        break;
      case 'package_progress':
      case 'download':
        if (event.percent != null) {
          const value = Math.max(0, Math.min(100, Number(event.percent)));
          currentPercent.value = value;
          // 总进度 = 已完成包 + 当前包进度折算
          const base = totalCount.value ? (doneCount.value * 100) / totalCount.value : 0;
          const step = totalCount.value ? value / totalCount.value : 0;
          percent.value = Math.min(100, Math.floor(base + step));
        }
        if (typeof event.bytes === 'number') downloadBytes.value = event.bytes;
        if (typeof event.total === 'number' && event.total > 0) downloadTotal.value = event.total;
        break;
      case 'package_done':
        if (pkg) statuses.value[pkg] = 'done';
        doneCount.value = Math.min(totalCount.value, doneCount.value + 1);
        current.value = '';
        currentPercent.value = 0;
        downloadBytes.value = 0;
        downloadTotal.value = 0;
        break;
      case 'package_failed':
        if (pkg) {
          statuses.value[pkg] = 'failed';
          if (event.error) failures.value[pkg] = event.error;
        }
        current.value = '';
        break;
      case 'package_cancelled':
        if (pkg) statuses.value[pkg] = 'cancelled';
        current.value = '';
        break;
      case 'package_skipped':
        // 没在线设备时装不了设备侧包：跳过而不是失败，等能用时再补
        if (pkg) statuses.value[pkg] = 'skipped';
        current.value = '';
        break;
      case 'overall':
        if (typeof event.total === 'number') totalCount.value = event.total;
        if (typeof event.done === 'number') doneCount.value = event.done;
        if (typeof event.percent === 'number') percent.value = Math.max(percent.value, event.percent);
        break;
      case 'blocked':
        if (event.blocked) {
          phase.value = 'blocked';
          error.value = event.blocked.message || '安装被阻断';
          hint.value = event.blocked.hint || '';
        }
        break;
      default:
        break;
    }
  }

  /**
   * 把「队列里的包名」对齐到「计划里的包名」。
   *
   * 计划阶段拿不到 build-tools 的版本（要问仓库），只能先写裸名 `build-tools`；
   * 而安装时队列项会被改写成 `build-tools;35.0.0`，事件里的 package 也是带版本的。
   * 两边按精确包名对账的话，那一行永远收不到 `package_done`，界面就卡在「等待中」。
   * 所以按「计划包名 + `;`」前缀把事件归回计划里的那一项。
   */
  function planKeyOf(pkg: string): string {
    if (!pkg) return pkg;
    const hit = packages.value.find(
      (item) => item.package === pkg || pkg.startsWith(`${item.package};`),
    );
    return hit?.package ?? pkg;
  }

  const TERMINAL_QUEUE_STATUSES = new Set(['done', 'failed', 'cancelled', 'blocked', 'interrupted']);

  function statusWord(status: string | undefined): PackageStatus {
    switch (status) {
      case 'done': return 'done';
      case 'failed': return 'failed';
      case 'cancelled': return 'cancelled';
      case 'running': return 'running';
      default: return 'waiting';
    }
  }

  /** 把队列快照同步进界面状态（轮询与首次返回共用） */
  function syncFromQueue(queue: InstallQueueLike | null | undefined) {
    const items = Array.isArray(queue?.items) ? queue.items : [];
    if (!items.length) return;
    const next: Record<string, PackageStatus> = { ...statuses.value };
    let total = 0;
    let done = 0;
    let runningPkg = '';
    for (const item of items) {
      const key = planKeyOf(String(item?.package ?? ''));
      const mapped = statusWord(String(item?.status ?? 'pending'));
      if (mapped === 'done') done += 1;
      if (mapped === 'running') runningPkg = key;
      if (mapped === 'failed' && item?.error) failures.value[key] = String(item.error);
      // 设备侧包因无在线设备被跳过时队列里仍是 pending：别在轮询时把「已跳过」抹成「等待中」
      next[key] = (mapped === 'waiting' && statuses.value[key] === 'skipped') ? 'skipped' : mapped;
      total += 1;
    }
    statuses.value = next;
    totalCount.value = total;
    doneCount.value = done;
    if (runningPkg) current.value = runningPkg;
    if (queue?.current) current.value = planKeyOf(String(queue.current));
    if (total) percent.value = Math.max(percent.value, Math.floor((done * 100) / total));
  }

  /** 队列进终态：收尾、通知外部、停掉轮询 */
  function finishWithQueue(queue: InstallQueueLike | null | undefined) {
    stopPoll();
    stopTimer();
    current.value = '';
    downloadBytes.value = 0;
    downloadTotal.value = 0;
    const status = String(queue?.status ?? '');
    if (status === 'blocked') {
      phase.value = 'blocked';
      error.value = queue?.blocked?.message || '安装被阻断';
      hint.value = queue?.blocked?.hint || '';
      options.onFinish?.(false);
      settleWaiters(false);
      return;
    }
    if (status === 'cancelled') {
      phase.value = 'cancelled';
      error.value = '安装已取消';
      hint.value = '未完成的组件可以点「重试」继续装';
      options.onFinish?.(false);
      settleWaiters(false);
      return;
    }
    if (status === 'interrupted') {
      phase.value = 'failed';
      error.value = '上次安装中断了，点「重试」可以继续装（已下载的部分会续传）';
      hint.value = '';
      options.onFinish?.(false);
      settleWaiters(false);
      return;
    }
    const failedItem = (queue?.items ?? []).find((item) => item.status === 'failed');
    const failed = status === 'failed' || Boolean(failedItem);
    phase.value = failed ? 'failed' : 'done';
    if (failed) {
      error.value = failedItem?.error || '部分组件安装失败，展开可看每个包的原因';
      options.onFinish?.(false);
    } else {
      percent.value = 100;
      options.onFinish?.(true);
    }
    settleWaiters(!failed);
  }

  /**
   * 轮询后台安装队列。
   *
   * `cwz_sdk_install` 现在立即返回（任务在后台继续），不能靠一次 await 等它装完；
   * 事件流负责细进度（下载百分比），轮询负责「装到哪了 / 是否结束」这个事实，
   * 事件丢了也不会让界面永远停在「安装中」。
   */
  function beginPolling() {
    stopPoll();
    let inFlight = false;
    const tick = async () => {
      if (inFlight || !running.value) return;
      inFlight = true;
      try {
        const reply = await call('cwz_sdk_queue', { action: 'get' });
        if (!reply?.ok) return;
        const queue = reply.data as InstallQueueLike | null;
        if (!queue || !Array.isArray(queue.items)) return;
        syncFromQueue(queue);
        if (TERMINAL_QUEUE_STATUSES.has(String(queue.status ?? ''))) finishWithQueue(queue);
      } catch {
        /* 下一拍再试 */
      } finally {
        inFlight = false;
      }
    };
    pollTimer = setInterval(() => void tick(), 1000);
    setTimeout(() => void tick(), 200);
  }

  /**
   * 真正开始安装（后台任务）
   *
   * @param report 体检报告，透传给后端省一次探测
   * @param licenseConfirmed 是否已确认自动接受许可
   * @param extra 额外要装的包名（用户点名的系统镜像）；后端会把它**追加**在体检计划之后
   */
  async function start(
    report?: Record<string, unknown> | null,
    licenseConfirmed = true,
    extra: string[] = [],
  ) {
    if (running.value) return null;
    phase.value = 'running';
    error.value = '';
    hint.value = '';
    failures.value = {};
    downloadBytes.value = 0;
    downloadTotal.value = 0;
    startTimer();
    stopPoll();
    try {
      const args: Record<string, unknown> = { license_confirmed: licenseConfirmed };
      if (report) args.report = report;
      if (extra.length) args.packages = extra;
      const reply = await call('cwz_sdk_install', args);
      if (!reply?.ok) {
        stopTimer();
        const code = reply?.error?.code ?? '';
        if (code === 'E_SDK_LICENSE_NOT_CONFIRMED') {
          phase.value = 'need-license';
        } else {
          phase.value = 'failed';
        }
        error.value = reply?.error?.message || '安装失败';
        hint.value = reply?.error?.hint || '';
        options.onFinish?.(false);
        settleWaiters(false);
        return reply;
      }
      const data = reply.data as {
        started?: boolean;
        running?: boolean;
        queue?: InstallQueueLike | null;
        items?: Array<{ package: string; status: string; error?: string | null }>;
      } | null;
      if (data?.queue && Array.isArray(data.queue.items)) {
        syncFromQueue(data.queue);
        // 被 blocked / 许可门禁 / 已结束：直接收尾；否则后台在跑，开始轮询
        if (TERMINAL_QUEUE_STATUSES.has(String(data.queue.status ?? '')) || data.running === false) {
          finishWithQueue(data.queue);
        } else {
          beginPolling();
        }
        return reply;
      }
      // 兼容旧返回结构（直接给 items）
      for (const item of data?.items ?? []) {
        const key = planKeyOf(item.package);
        if (item.status === 'done') statuses.value[key] = 'done';
        else if (item.status === 'failed') {
          statuses.value[key] = 'failed';
          if (item.error) failures.value[key] = item.error;
        } else if (item.status === 'cancelled') statuses.value[key] = 'cancelled';
        else statuses.value[key] = 'waiting';
      }
      const failed = (data?.items ?? []).some((item) => item.status === 'failed');
      stopTimer();
      phase.value = failed ? 'failed' : 'done';
      percent.value = failed ? percent.value : 100;
      if (failed) error.value = '部分组件安装失败，展开可看每个包的原因';
      options.onFinish?.(!failed);
      settleWaiters(!failed);
      return reply;
    } catch (e: any) {
      stopTimer();
      phase.value = 'failed';
      error.value = e?.message || String(e);
      options.onFinish?.(false);
      settleWaiters(false);
      return null;
    } finally {
      // 注意：不在这里清 current / 停计时器 —— 后台任务还在跑，收尾统一由 finishWithQueue 做
    }
  }

  /** 取消：通知后端中止当前任务（会杀掉 sdkmanager 子进程），并立即收尾界面 */
  async function cancel() {
    const reply = await call('cwz_sdk_queue', { action: 'cancel' });
    if (reply && !reply.ok) {
      error.value = reply.error?.message || '取消失败';
      return;
    }
    const queue = reply?.data as InstallQueueLike | null;
    if (queue && Array.isArray(queue.items)) {
      syncFromQueue(queue);
      if (TERMINAL_QUEUE_STATUSES.has(String(queue.status ?? ''))) finishWithQueue(queue);
    }
  }

  /** 镜像包名 → 中文标签（与主进程 `packageLabel` 保持一致） */
  function imageLabel(pkg: string): string {
    if (!String(pkg).startsWith('system-images;')) return pkg;
    const [, apiRaw = '', tag = ''] = String(pkg).split(';');
    const api = apiRaw.replace(/^android-/, '');
    const version = androidVersion(api);
    const head = version ? `Android ${version} 系统镜像（API ${api} · ${tagLabel(tag)}）`
      : `系统镜像（API ${api} · ${tagLabel(tag)}）`;
    return head;
  }

  /**
   * 只装用户点名的镜像（环境已就绪时的主要路径）。
   *
   * 为什么先 prepare 再合并：后端 `cwz_sdk_install` 的 `packages` 是**追加**语义，
   * 环境缺件时它会顺带把组件一起装上。前端不把基础计划算进来，进度条就会显示
   * 「1 项」而实际跑「4 项」。所以先拿一次计划，把额外包按同样规则并进去。
   */
  async function startExtra(extra: string[], report?: Record<string, unknown> | null) {
    const packages = (Array.isArray(extra) ? extra : [])
      .map((pkg) => String(pkg ?? '').trim())
      .filter(Boolean);
    if (!packages.length || running.value) return null;

    const base = await prepare(report);
    const basePackages = base?.packages ?? [];
    const seen = new Set(basePackages.map((item) => item.package));
    const merged: PlanPackage[] = [...basePackages];
    for (const pkg of packages) {
      if (seen.has(pkg)) continue;
      seen.add(pkg);
      merged.push({ package: pkg, env_key: 'extra', label: imageLabel(pkg), reason: '按用户指定安装' });
    }

    plan.value = { ok: Boolean(plan.value?.ok), blocked: null, packages: merged };
    totalCount.value = merged.length;
    doneCount.value = 0;
    percent.value = 0;
    statuses.value = {};
    for (const item of merged) statuses.value[item.package] = 'waiting';

    return start(report, true, packages);
  }

  return {
    phase,
    plan,
    packages,
    percent,
    doneCount,
    totalCount,
    current,
    currentLabel,
    currentPercent,
    error,
    hint,
    statuses,
    failures,
    manualItems,
    elapsed,
    downloadBytes,
    downloadTotal,
    downloadedText,
    running,
    hasWork,
    reset,
    prepare,
    refreshManual,
    start,
    startExtra,
    cancel,
    waitDone,
    applyEvent,
  };
}

export type InstallController = ReturnType<typeof useInstall>;
