<template>
  <Teleport to="body">
    <Transition name="ast-update-modal" @after-enter="onModalAfterEnter">
      <div
        v-if="visible"
        class="ast-update-backdrop"
        @click.self="handleBackdropClick"
      >
        <section
          ref="modalRef"
          class="ast-update-card"
          :class="{
            'is-force': updateInfo.isForce,
            'is-downloading': showDownloadingSection,
            'is-complete': downloadComplete,
            'is-nudged': forceNudge,
          }"
          role="dialog"
          aria-modal="true"
          :aria-labelledby="dialogTitleId"
          tabindex="-1"
        >
          <button
            v-if="canDismiss"
            type="button"
            class="ast-update-close"
            aria-label="关闭更新提示"
            title="关闭"
            @click="dismissDialog"
          >
            <X :size="15" :stroke-width="2" aria-hidden="true" />
          </button>

          <header class="ast-update-header">
            <div class="ast-update-logo-tile" aria-hidden="true">
              <img
                src="https://asynctest.oss-cn-shenzhen.aliyuncs.com/core/logo/app_logo/LOGO_DARK.png"
                alt="Logo"
              />
              <span
                class="ast-update-logo-dot"
                :class="{
                  'is-downloading': showDownloadingSection,
                  'is-ready': downloadComplete,
                  'is-force': updateInfo.isForce && showUpdateIntro,
                }"
              />
            </div>

            <div class="ast-update-heading">
              <div class="ast-update-title-row">
                <h2 :id="dialogTitleId" class="ast-update-title">
                  {{ headerTitle }}
                </h2>
                <span v-if="displayVersion" class="ast-update-version-pill">
                  v{{ displayVersion }}
                </span>
                <span
                  v-if="updateInfo.isForce"
                  class="ast-update-force-pill"
                >
                  强制更新
                </span>
              </div>
              <div class="ast-update-meta">
                <CalendarDays :size="12" :stroke-width="1.9" aria-hidden="true" />
                <span>{{ headerMetaText }}</span>
              </div>
            </div>
          </header>

          <Transition name="ast-update-stage" mode="out-in">
            <!-- 1. 发现新版本 -->
            <div
              v-if="showUpdateIntro"
              :key="`intro-${updateInfo.version}`"
              class="ast-update-stage ast-update-stage--intro"
            >
              <div class="ast-notes-shell">
                <div class="ast-notes-bar">
                  <span class="ast-notes-bar-label">更新内容</span>
                </div>

                <div class="ast-notes-scroll-wrap">
                  <div
                    ref="notesViewportRef"
                    class="ast-notes-viewport"
                    @scroll="updateNotesScrollState"
                  >
                    <div
                      v-if="parsedNotes"
                      class="ast-update-markdown"
                      v-html="renderedMarkdown"
                    />
                    <p v-else class="ast-notes-empty">
                      当前版本包含功能体验优化与稳定性提升，建议更新以获取最佳桌面体验。
                    </p>
                  </div>
                  <div
                    class="ast-notes-fade"
                    :class="{ 'is-visible': hasOverflowBottom }"
                    aria-hidden="true"
                  />
                </div>
              </div>

              <div
                v-if="updateInfo.isForce"
                class="ast-force-banner"
                role="status"
                aria-live="polite"
              >
                <ShieldAlert :size="15" :stroke-width="2" class="ast-force-banner-icon" aria-hidden="true" />
                <span>此版本包含重要更新，您需要更新后才能继续使用</span>
              </div>

              <footer class="ast-update-footer">
                <div class="ast-update-footer-note">
                  <span v-if="updateInfo.isForce" class="ast-footer-lock-hint">
                    无法跳过此版本更新
                  </span>
                </div>
                <div class="ast-update-footer-actions">
                  <button
                    v-if="canDismiss"
                    type="button"
                    class="ast-update-btn ast-update-btn--secondary"
                    @click="dismissDialog"
                  >
                    暂不更新
                  </button>
                  <button
                    type="button"
                    class="ast-update-btn ast-update-btn--primary"
                    @click="startDownload"
                  >
                    <Download :size="15" :stroke-width="2" aria-hidden="true" />
                    <span>立即更新</span>
                  </button>
                </div>
              </footer>
            </div>

            <!-- 2. 下载进度 -->
            <div
              v-else-if="showDownloadingSection"
              key="downloading"
              class="ast-update-stage ast-update-stage--progress"
            >
              <div class="ast-status-panel">
                <div class="ast-status-top">
                  <div class="ast-status-lead">
                    <div class="ast-status-emblem ast-status-emblem--downloading" aria-hidden="true">
                      <LoaderCircle :size="18" :stroke-width="2" class="ast-spin" />
                    </div>
                    <div class="ast-status-copy">
                      <div class="ast-status-title">正在下载更新安装包</div>
                      <div class="ast-status-sub">{{ downloadStageCopy }}</div>
                    </div>
                  </div>

                  <div class="ast-progress-readout" aria-live="polite">
                    <span class="ast-progress-num">{{ normalizedPercentage }}</span><span class="ast-progress-unit">%</span>
                  </div>
                </div>

                <div
                  class="ast-progress-track"
                  role="progressbar"
                  :aria-valuenow="normalizedPercentage"
                  aria-valuemin="0"
                  aria-valuemax="100"
                  :aria-label="`正在下载更新 ${normalizedPercentage}%`"
                >
                  <div
                    class="ast-progress-fill"
                    :class="{ 'is-active': normalizedPercentage > 0 && normalizedPercentage < 100 }"
                    :style="{ width: `${normalizedPercentage}%` }"
                  />
                </div>

                <div class="ast-progress-foot-hint">
                  请稍候，下载完成后将自动提示安装
                </div>
              </div>

              <footer class="ast-update-footer ast-update-footer--passive">
                <div class="ast-passive-status">
                  <span class="ast-pulse-dot" aria-hidden="true" />
                  <span>正在后台下载更新，期间请勿退出应用</span>
                </div>
              </footer>
            </div>

            <!-- 3. 下载完成 -->
            <div
              v-else-if="downloadComplete"
              key="complete"
              class="ast-update-stage ast-update-stage--complete"
            >
              <div class="ast-status-panel ast-status-panel--ready">
                <div class="ast-status-top">
                  <div class="ast-status-lead">
                    <div class="ast-status-emblem ast-status-emblem--ready" aria-hidden="true">
                      <CircleCheck :size="20" :stroke-width="2.1" />
                    </div>
                    <div class="ast-status-copy">
                      <div class="ast-status-title">下载完成，安装包已准备就绪</div>
                      <div class="ast-status-sub">
                        {{
                          displayVersion
                            ? `AsyncTest v${displayVersion} 已完成下载，点击下方按钮退出并安装。`
                            : '新版本已准备就绪，点击下方按钮退出并安装。'
                        }}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div
                v-if="updateInfo.isForce"
                class="ast-force-banner"
                role="status"
                aria-live="polite"
              >
                <ShieldAlert :size="15" :stroke-width="2" class="ast-force-banner-icon" aria-hidden="true" />
                <span>此版本为强制更新，需重启完成安装后才能继续使用</span>
              </div>

              <footer class="ast-update-footer">
                <div class="ast-update-footer-note">
                  <span v-if="updateInfo.isForce" class="ast-footer-lock-hint">
                    即将退出并安装更新
                  </span>
                </div>
                <div class="ast-update-footer-actions">
                  <button
                    v-if="canDismiss"
                    type="button"
                    class="ast-update-btn ast-update-btn--secondary"
                    @click="dismissDialog"
                  >
                    暂不重启
                  </button>
                  <button
                    type="button"
                    class="ast-update-btn ast-update-btn--primary"
                    @click="startInstall"
                  >
                    <RotateCw :size="15" :stroke-width="2" aria-hidden="true" />
                    <span>立即重启安装</span>
                  </button>
                </div>
              </footer>
            </div>
          </Transition>
        </section>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import {
  CalendarDays,
  CircleCheck,
  Download,
  LoaderCircle,
  RotateCw,
  ShieldAlert,
  X,
} from '@/components/icons/lucide';

const FORCE_DOWNLOAD_STATE_FOR_DEBUG = false;

interface UpdateInfoState {
  version: string;
  notes: unknown;
  isForce: boolean;
  publishDate: string;
}

type ChangelogBadgeKind = 'feat' | 'opt' | 'fix' | 'change' | 'tip' | 'remove' | 'security';

interface ChangelogBadgeSpec {
  kind: ChangelogBadgeKind;
  label: string;
}

const BADGE_SPEC_RULES: Array<{ pattern: RegExp; kind: ChangelogBadgeKind; defaultLabel?: string }> = [
  { pattern: /^(新增|功能)$/, kind: 'feat' },
  { pattern: /^(优化|改进|增强|性能|体验)$/, kind: 'opt' },
  { pattern: /^修复$/, kind: 'fix' },
  { pattern: /^(变更|调整|重构)$/, kind: 'change' },
  { pattern: /^(提示|注意|说明)$/, kind: 'tip' },
  { pattern: /^(移除|删除|废弃)$/, kind: 'remove' },
  { pattern: /^安全$/, kind: 'security' },
];

const LEADING_KEYWORD_REGEX =
  /^\s*(新增|功能|优化|改进|增强|性能|体验|修复|变更|调整|重构|提示|注意|说明|移除|删除|废弃|安全)\s*[：:]\s*/;

const STRONG_KEYWORD_WITH_COLON_REGEX =
  /^(新增|功能|优化|改进|增强|性能|体验|修复|变更|调整|重构|提示|注意|说明|移除|删除|废弃|安全)\s*[：:]$/;

const STRONG_KEYWORD_ONLY_REGEX =
  /^(新增|功能|优化|改进|增强|性能|体验|修复|变更|调整|重构|提示|注意|说明|移除|删除|废弃|安全)$/;

const LEADING_COLON_REGEX = /^\s*[：:]\s*/;

const dialogTitleId = `ast-update-dialog-title-${Math.random().toString(36).slice(2, 8)}`;

const modalRef = ref<HTMLElement | null>(null);
const notesViewportRef = ref<HTMLElement | null>(null);

const visible = ref(false);
const updateInfo = ref<UpdateInfoState>({
  version: '',
  notes: '',
  isForce: false,
  publishDate: '',
});
const percentage = ref(0);
const downloading = ref(false);
const downloadComplete = ref(false);
const hasOverflowBottom = ref(false);
const forceNudge = ref(false);

let nudgeTimer: ReturnType<typeof setTimeout> | null = null;
let notesResizeObserver: ResizeObserver | null = null;

// --- 数据解析逻辑（保留 JSON / Markdown 双格式兼容） ---

function extractNotesContent(raw: unknown): string {
  if (!raw) return '';
  if (typeof raw === 'object') {
    const candidate = (raw as Record<string, unknown>).notes;
    return typeof candidate === 'string' ? candidate : '';
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return '';
    try {
      const data = JSON.parse(trimmed);
      if (typeof data === 'string') return data;
      if (data && typeof data === 'object' && typeof (data as Record<string, unknown>).notes === 'string') {
        return (data as Record<string, unknown>).notes as string;
      }
      return raw;
    } catch {
      return raw;
    }
  }
  return String(raw);
}

function resolveBadgeSpec(word: string): ChangelogBadgeSpec | null {
  for (const rule of BADGE_SPEC_RULES) {
    if (rule.pattern.test(word)) {
      return { kind: rule.kind, label: rule.defaultLabel || word };
    }
  }
  return null;
}

function trimLeadingEmptyNodes(container: Element) {
  while (container.firstChild) {
    const first = container.firstChild;
    if (first.nodeType === Node.TEXT_NODE && !(first.textContent || '').trim()) {
      container.removeChild(first);
      continue;
    }
    break;
  }
}

function extractLeadingSemanticBadge(container: Element): ChangelogBadgeSpec | null {
  trimLeadingEmptyNodes(container);
  const first = container.firstChild;
  if (!first) return null;

  if (first.nodeType === Node.TEXT_NODE) {
    const text = first.textContent || '';
    const match = text.match(LEADING_KEYWORD_REGEX);
    if (!match) return null;

    const rest = text.slice(match[0].length);
    const totalRemaining = rest.trim() + (container.textContent || '').slice(text.length).trim();
    if (!totalRemaining) return null;

    const spec = resolveBadgeSpec(match[1]);
    if (!spec) return null;

    if (rest) {
      first.textContent = rest;
    } else {
      container.removeChild(first);
    }
    return spec;
  }

  if (first.nodeType === Node.ELEMENT_NODE) {
    const el = first as Element;
    if ((el.tagName === 'STRONG' || el.tagName === 'B') && el.children.length === 0) {
      const inner = (el.textContent || '').trim();
      const withColon = inner.match(STRONG_KEYWORD_WITH_COLON_REGEX);
      if (withColon) {
        const spec = resolveBadgeSpec(withColon[1]);
        if (!spec) return null;
        const followingText = (container.textContent || '').slice((el.textContent || '').length).trim();
        if (!followingText) return null;
        container.removeChild(el);
        trimLeadingEmptyNodes(container);
        if (container.firstChild?.nodeType === Node.TEXT_NODE) {
          container.firstChild.textContent = (container.firstChild.textContent || '').replace(/^\s+/, '');
        }
        return spec;
      }

      const keywordOnly = inner.match(STRONG_KEYWORD_ONLY_REGEX);
      if (keywordOnly && el.nextSibling?.nodeType === Node.TEXT_NODE) {
        const nextText = el.nextSibling.textContent || '';
        const colonMatch = nextText.match(LEADING_COLON_REGEX);
        if (!colonMatch) return null;
        const spec = resolveBadgeSpec(keywordOnly[1]);
        if (!spec) return null;
        const afterColon = nextText.slice(colonMatch[0].length);
        const totalRemaining =
          afterColon.trim() + (container.textContent || '').slice((el.textContent || '').length + nextText.length).trim();
        if (!totalRemaining) return null;
        el.nextSibling.textContent = afterColon;
        if (!afterColon) {
          container.removeChild(el.nextSibling);
        }
        container.removeChild(el);
        return spec;
      }
    }
  }

  return null;
}

function createChangelogItemNode(doc: Document, badge: ChangelogBadgeSpec, contentNodes: ChildNode[]): HTMLElement {
  const item = doc.createElement('div');
  item.className = 'ast-changelog-item';

  const badgeEl = doc.createElement('span');
  badgeEl.className = `ast-changelog-badge ast-changelog-badge--${badge.kind}`;
  badgeEl.textContent = badge.label;

  const bodyEl = doc.createElement('div');
  bodyEl.className = 'ast-changelog-body';
  for (const node of contentNodes) {
    bodyEl.appendChild(node);
  }

  item.appendChild(badgeEl);
  item.appendChild(bodyEl);
  return item;
}

function enhanceChangelogHtml(sanitizedHtml: string): string {
  if (!sanitizedHtml || typeof DOMParser === 'undefined') return sanitizedHtml;

  const parser = new DOMParser();
  const doc = parser.parseFromString(`<div id="ast-notes-root">${sanitizedHtml}</div>`, 'text/html');
  const root = doc.getElementById('ast-notes-root');
  if (!root) return sanitizedHtml;

  root.querySelectorAll('a').forEach((anchor) => {
    anchor.setAttribute('target', '_blank');
    anchor.setAttribute('rel', 'noopener noreferrer');
  });

  // 1) 处理标题形式的日志条目（例如项目中使用的 #### 新增：... / #### 修复：...）
  const headings = Array.from(root.querySelectorAll('h3, h4, h5, h6'));
  for (const heading of headings) {
    const badge = extractLeadingSemanticBadge(heading);
    if (!badge) continue;
    const item = createChangelogItemNode(doc, badge, Array.from(heading.childNodes));
    heading.replaceWith(item);
  }

  // 2) 处理列表项中的日志条目（支持 tight list 与 loose list 的 <li><p>...</p></li>）
  const listItems = Array.from(root.querySelectorAll('li'));
  for (const li of listItems) {
    const firstEl = li.firstElementChild;
    if (
      firstEl &&
      firstEl.tagName === 'P' &&
      li.firstChild === firstEl
    ) {
      const badge = extractLeadingSemanticBadge(firstEl);
      if (badge) {
        li.classList.add('is-badged');
        const entry = createChangelogItemNode(doc, badge, Array.from(firstEl.childNodes));
        firstEl.replaceWith(entry);
        continue;
      }
    }

    const badge = extractLeadingSemanticBadge(li);
    if (!badge) continue;
    li.classList.add('is-badged');

    const inlineNodes: ChildNode[] = [];
    const nestedLists: ChildNode[] = [];
    let hitNestedList = false;
    for (const node of Array.from(li.childNodes)) {
      if (
        !hitNestedList &&
        node.nodeType === Node.ELEMENT_NODE &&
        ((node as Element).tagName === 'UL' || (node as Element).tagName === 'OL')
      ) {
        hitNestedList = true;
      }
      if (hitNestedList) {
        nestedLists.push(node);
      } else {
        inlineNodes.push(node);
      }
    }

    li.textContent = '';
    li.appendChild(createChangelogItemNode(doc, badge, inlineNodes));
    for (const nested of nestedLists) {
      li.appendChild(nested);
    }
  }

  // 3) 处理段落中的日志条目（兼容单行段落及 <br> 换行的纯文本多条日志）
  const paragraphs = Array.from(root.querySelectorAll('p')).filter(
    (p) => p.parentElement?.tagName !== 'LI'
  );
  for (const p of paragraphs) {
    const hasBr = Boolean(p.querySelector('br'));
    if (!hasBr) {
      const badge = extractLeadingSemanticBadge(p);
      if (!badge) continue;
      p.replaceWith(createChangelogItemNode(doc, badge, Array.from(p.childNodes)));
      continue;
    }

    const segments: ChildNode[][] = [[]];
    for (const child of Array.from(p.childNodes)) {
      if (child.nodeType === Node.ELEMENT_NODE && (child as Element).tagName === 'BR') {
        segments.push([]);
      } else {
        segments[segments.length - 1].push(child);
      }
    }

    const fragment = doc.createDocumentFragment();
    let matchedAny = false;
    for (const seg of segments) {
      const hasContent = seg.some((n) => (n.textContent || '').trim() || n.nodeType === Node.ELEMENT_NODE);
      if (!hasContent) continue;
      const probe = doc.createElement('div');
      for (const n of seg) probe.appendChild(n.cloneNode(true));
      const badge = extractLeadingSemanticBadge(probe);
      if (badge) {
        matchedAny = true;
        fragment.appendChild(createChangelogItemNode(doc, badge, Array.from(probe.childNodes)));
      } else {
        const para = doc.createElement('p');
        for (const n of seg) para.appendChild(n.cloneNode(true));
        fragment.appendChild(para);
      }
    }

    if (matchedAny) {
      p.replaceWith(fragment);
    }
  }

  return root.innerHTML;
}

const parsedNotes = computed(() => extractNotesContent(updateInfo.value.notes));

const renderedMarkdown = computed(() => {
  const content = parsedNotes.value;
  if (!content) return '';
  const rawHtml = marked.parse(content, {
    async: false,
    gfm: true,
    breaks: true,
  }) as string;
  const sanitized = DOMPurify.sanitize(rawHtml, {
    USE_PROFILES: { html: true },
    ADD_ATTR: ['target', 'rel'],
  });
  return enhanceChangelogHtml(sanitized);
});

const parsedDate = computed(() => {
  return updateInfo.value.publishDate || '最新版本';
});

const hasPublishDate = computed(() => {
  const d = String(updateInfo.value.publishDate || '').trim();
  return Boolean(d);
});

const displayVersion = computed(() => {
  return String(updateInfo.value.version || '').trim().replace(/^v/i, '');
});

const normalizedPercentage = computed(() => {
  const num = Number(percentage.value);
  if (!Number.isFinite(num)) return 0;
  return Math.max(0, Math.min(100, Math.round(num)));
});

const showUpdateIntro = computed(
  () => !FORCE_DOWNLOAD_STATE_FOR_DEBUG && !downloading.value && !downloadComplete.value
);

const showDownloadingSection = computed(() => {
  if (downloadComplete.value) return false;
  return FORCE_DOWNLOAD_STATE_FOR_DEBUG || downloading.value;
});

const canDismiss = computed(() => !updateInfo.value.isForce && !downloading.value);

const headerTitle = computed(() => {
  if (downloadComplete.value) return '更新已准备就绪';
  if (showDownloadingSection.value) return '正在下载更新';
  return '发现新版本';
});

const headerMetaText = computed(() => {
  if (showDownloadingSection.value) {
    return 'AsyncTest 桌面端 · 正在获取更新包';
  }
  if (downloadComplete.value) {
    return hasPublishDate.value
      ? `发布于 ${parsedDate.value} · 安装包就绪`
      : 'AsyncTest 桌面端 · 安装包就绪';
  }
  return hasPublishDate.value
    ? `发布于 ${parsedDate.value} · AsyncTest 桌面端`
    : 'AsyncTest 桌面端 · 最新版本';
});

const downloadStageCopy = computed(() => {
  if (normalizedPercentage.value >= 99) return '即将完成下载，正在准备安装文件…';
  if (normalizedPercentage.value > 0) return '正在拉取最新客户端资源，请保持网络畅通';
  return '正在连接更新服务并初始化下载…';
});

// --- 滚动渐隐提示与交互控制 ---

const updateNotesScrollState = () => {
  const el = notesViewportRef.value;
  if (!el) {
    hasOverflowBottom.value = false;
    return;
  }
  const remaining = el.scrollHeight - el.scrollTop - el.clientHeight;
  hasOverflowBottom.value = remaining > 4;
};

const setupNotesObserver = () => {
  notesResizeObserver?.disconnect();
  notesResizeObserver = null;
  if (typeof ResizeObserver === 'undefined' || !notesViewportRef.value) return;
  notesResizeObserver = new ResizeObserver(() => {
    updateNotesScrollState();
  });
  notesResizeObserver.observe(notesViewportRef.value);
  if (notesViewportRef.value.firstElementChild) {
    notesResizeObserver.observe(notesViewportRef.value.firstElementChild);
  }
};

const triggerForceNudge = () => {
  forceNudge.value = false;
  if (nudgeTimer) {
    clearTimeout(nudgeTimer);
    nudgeTimer = null;
  }
  requestAnimationFrame(() => {
    forceNudge.value = true;
    nudgeTimer = setTimeout(() => {
      forceNudge.value = false;
      nudgeTimer = null;
    }, 280);
  });
};

const dismissDialog = () => {
  if (!canDismiss.value) {
    triggerForceNudge();
    return;
  }
  visible.value = false;
};

const handleBackdropClick = () => {
  dismissDialog();
};

const handleGlobalKeydown = (event: KeyboardEvent) => {
  if (!visible.value || event.key !== 'Escape') return;
  event.preventDefault();
  event.stopPropagation();
  if (!canDismiss.value) {
    triggerForceNudge();
    return;
  }
  visible.value = false;
};

const onModalAfterEnter = () => {
  updateNotesScrollState();
  setupNotesObserver();
  modalRef.value?.focus({ preventScroll: true });
};

// --- Electron 更新事件监听（严格保留现有 IPC 协议） ---

let removeUpdateListener: (() => void) | null = null;
let removeProgressListener: (() => void) | null = null;
let removeNotAvailableListener: (() => void) | null = null;
let removeDownloadedListener: (() => void) | null = null;
let removeErrorListener: (() => void) | null = null;
let readyTimer: ReturnType<typeof setInterval> | null = null;
let readyTimeoutTimer: ReturnType<typeof setTimeout> | null = null;

const stopPinging = () => {
  if (readyTimer) {
    clearInterval(readyTimer);
    readyTimer = null;
    console.log('--- 握手完成，停止呼叫 ---');
  }
  if (readyTimeoutTimer) {
    clearTimeout(readyTimeoutTimer);
    readyTimeoutTimer = null;
  }
};

function openDebugDownloadDialog() {
  updateInfo.value = {
    version: '2.2.0-debug',
    notes: 'debug download dialog preview',
    isForce: false,
    publishDate: '2026-04-10',
  };
  downloading.value = true;
  downloadComplete.value = false;
  percentage.value = 42;
  visible.value = true;
}

onMounted(() => {
  window.addEventListener('keydown', handleGlobalKeydown, true);

  if (FORCE_DOWNLOAD_STATE_FOR_DEBUG) {
    openDebugDownloadDialog();
  }

  if (window.electronAPI) {
    // 1. 发现更新
    removeUpdateListener = window.electronAPI.on('update-available', (_event: unknown, info: any) => {
      console.log('收到更新详情:', info);
      stopPinging();

      updateInfo.value = {
        version: info?.version ?? '',
        notes: info?.notes ?? '',
        isForce: Boolean(info?.isForce),
        publishDate: info?.publishDate ?? '',
      };
      downloading.value = FORCE_DOWNLOAD_STATE_FOR_DEBUG;
      downloadComplete.value = false;
      percentage.value = FORCE_DOWNLOAD_STATE_FOR_DEBUG ? 42 : 0;

      visible.value = true;
    });

    // 2. 进度监控
    removeProgressListener = window.electronAPI.on('download-progress', (_event: unknown, percent: any) => {
      percentage.value = percent;
    });

    // 3. 已经是最新版
    removeNotAvailableListener = window.electronAPI.on('update-not-available', (_event: unknown, info: string) => {
      stopPinging();
      window.$toast?.({ title: '已经是最新版:' + info });
    });

    // 4. 下载完成
    removeDownloadedListener = window.electronAPI.on('update-downloaded', (_event: unknown, payload?: { isForce?: boolean }) => {
      downloading.value = false;
      downloadComplete.value = true;
      percentage.value = 100;
      if (payload?.isForce) {
        updateInfo.value = {
          ...updateInfo.value,
          isForce: true,
        };
      }
      visible.value = true;
    });

    // 5. 下载或校验异常，退出卡死态并提示重试
    removeErrorListener = window.electronAPI.on('updater-error', (_event: unknown, message: unknown) => {
      console.error('自动更新异常:', message);
      if (downloading.value) {
        downloading.value = false;
        downloadComplete.value = false;
        percentage.value = 0;
        window.$toast?.({
          title: '更新包下载或校验失败，请稍后重试',
          type: 'error',
        });
      }
    });

    // 启动握手轮询
    readyTimer = setInterval(() => {
      window.electronAPI.send('renderer-ready-for-update');
    }, 800);

    readyTimeoutTimer = setTimeout(stopPinging, 15000);
  }
});

onUnmounted(() => {
  window.removeEventListener('keydown', handleGlobalKeydown, true);
  notesResizeObserver?.disconnect();
  notesResizeObserver = null;
  if (nudgeTimer) {
    clearTimeout(nudgeTimer);
    nudgeTimer = null;
  }
  removeUpdateListener?.();
  removeProgressListener?.();
  removeNotAvailableListener?.();
  removeDownloadedListener?.();
  removeErrorListener?.();
  stopPinging();
});

watch(
  [visible, showUpdateIntro, renderedMarkdown],
  async () => {
    if (!visible.value || !showUpdateIntro.value) {
      notesResizeObserver?.disconnect();
      return;
    }
    await nextTick();
    updateNotesScrollState();
    setupNotesObserver();
  },
  { flush: 'post' }
);

// --- 操作逻辑 ---

const startDownload = () => {
  if (downloading.value || downloadComplete.value) return;
  downloading.value = true;
  window.electronAPI?.send('start-download');
};

const startInstall = () => {
  window.electronAPI?.send('install-now');
};
</script>

<style scoped lang="scss">
.ast-update-backdrop {
  position: fixed;
  inset: 0;
  z-index: 3200;
  display: grid;
  place-items: center;
  padding: 20px;
  box-sizing: border-box;
  background:
    radial-gradient(520px 280px at 50% 34%, rgba(16, 185, 129, 0.075), transparent 68%),
    rgba(15, 23, 42, 0.34);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
}

.ast-update-card {
  position: relative;
  width: min(504px, calc(100vw - 36px));
  max-height: min(620px, calc(100vh - 48px));
  display: flex;
  flex-direction: column;
  overflow: hidden;
  box-sizing: border-box;
  border-radius: 20px;
  border: 1px solid rgba(15, 23, 42, 0.09);
  background:
    radial-gradient(360px 120px at 14% 0%, rgba(16, 185, 129, 0.085), transparent 72%),
    radial-gradient(240px 90px at 88% 0%, rgba(16, 185, 129, 0.04), transparent 70%),
    linear-gradient(180deg, rgba(255, 255, 255, 0.97) 0%, rgba(251, 252, 253, 0.95) 100%);
  backdrop-filter: blur(22px) saturate(140%);
  -webkit-backdrop-filter: blur(22px) saturate(140%);
  box-shadow:
    0 28px 68px -12px rgba(15, 23, 42, 0.22),
    0 10px 24px -6px rgba(15, 23, 42, 0.08),
    inset 0 1px 0 rgba(255, 255, 255, 0.95);
  color: #111827;
  font-family: -apple-system, BlinkMacSystemFont, 'SF Pro Text', 'PingFang SC', 'Hiragino Sans GB', 'Helvetica Neue', sans-serif;
  outline: none;

  &::before {
    content: '';
    position: absolute;
    top: 0;
    left: 24px;
    right: 24px;
    height: 1px;
    background: linear-gradient(
      90deg,
      transparent 0%,
      rgba(16, 185, 129, 0.36) 24%,
      rgba(16, 185, 129, 0.14) 76%,
      transparent 100%
    );
    pointer-events: none;
  }

  &.is-nudged {
    animation: ast-card-nudge 260ms cubic-bezier(0.36, 0.07, 0.19, 0.97);
  }
}

.ast-update-close {
  position: absolute;
  top: 16px;
  right: 16px;
  z-index: 2;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 1px solid transparent;
  border-radius: 8px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: transparent;
  color: #64748b;
  cursor: pointer;
  transition: background-color 0.15s ease, color 0.15s ease, border-color 0.15s ease;

  &:hover {
    background: rgba(15, 23, 42, 0.055);
    color: #111827;
  }

  &:active {
    background: rgba(15, 23, 42, 0.09);
  }

  &:focus-visible {
    outline: 2px solid rgba(16, 185, 129, 0.55);
    outline-offset: 2px;
  }
}

.ast-update-header {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 20px 52px 16px 24px;
  box-sizing: border-box;
}

.ast-update-logo-tile {
  position: relative;
  flex: 0 0 auto;
  width: 44px;
  height: 44px;
  border-radius: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: linear-gradient(155deg, #ffffff 0%, #f4f7f6 100%);
  border: 1px solid rgba(15, 23, 42, 0.08);
  box-shadow:
    0 6px 14px -4px rgba(15, 23, 42, 0.1),
    0 0 0 1px rgba(16, 185, 129, 0.08),
    inset 0 1px 0 rgba(255, 255, 255, 0.96);

  img {
    width: 28px;
    height: 28px;
    object-fit: contain;
    display: block;
  }
}

.ast-update-logo-dot {
  position: absolute;
  top: -2px;
  right: -2px;
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: #10b981;
  border: 2px solid #ffffff;
  box-shadow: 0 1px 3px rgba(16, 185, 129, 0.4);

  &.is-force {
    background: #f59e0b;
    box-shadow: 0 1px 3px rgba(245, 158, 11, 0.45);
  }

  &.is-downloading {
    background: #10b981;
    animation: ast-dot-pulse 1.5s ease-in-out infinite;
  }

  &.is-ready {
    background: #059669;
  }
}

.ast-update-heading {
  min-width: 0;
  flex: 1 1 auto;
}

.ast-update-title-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.ast-update-title {
  margin: 0;
  font-size: 17px;
  font-weight: 650;
  line-height: 1.3;
  letter-spacing: -0.02em;
  color: #111827;
}

.ast-update-version-pill {
  display: inline-flex;
  align-items: center;
  height: 21px;
  padding: 0 8px;
  border-radius: 999px;
  background: rgba(16, 185, 129, 0.1);
  border: 1px solid rgba(16, 185, 129, 0.24);
  color: #047857;
  font-family: 'SF Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 11.5px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  line-height: 1;
}

.ast-update-force-pill {
  display: inline-flex;
  align-items: center;
  height: 21px;
  padding: 0 7px;
  border-radius: 999px;
  background: rgba(245, 158, 11, 0.11);
  border: 1px solid rgba(245, 158, 11, 0.25);
  color: #b45309;
  font-size: 11px;
  font-weight: 600;
  line-height: 1;
}

.ast-update-meta {
  margin-top: 4px;
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  line-height: 1.4;
  color: #64748b;

  svg {
    flex: 0 0 auto;
    color: #94a3b8;
  }

  span {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

.ast-update-stage {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

// --- 更新日志卡片 ---

.ast-notes-shell {
  flex: 1 1 auto;
  min-height: 0;
  margin: 0 24px 14px;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border-radius: 14px;
  background: rgba(248, 250, 252, 0.86);
  border: 1px solid rgba(15, 23, 42, 0.068);
  box-shadow: inset 0 1px 2px rgba(15, 23, 42, 0.02);
}

.ast-notes-bar {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 15px;
  border-bottom: 1px solid rgba(15, 23, 42, 0.055);
  background: rgba(255, 255, 255, 0.56);
}

.ast-notes-bar-label {
  font-size: 11.5px;
  font-weight: 600;
  letter-spacing: 0.02em;
  color: #475569;
}

.ast-notes-scroll-wrap {
  position: relative;
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
}

.ast-notes-viewport {
  flex: 1 1 auto;
  min-height: 0;
  max-height: min(296px, 44vh);
  overflow-y: auto;
  overflow-x: hidden;
  padding: 13px 15px 18px;
  box-sizing: border-box;
  scroll-behavior: smooth;
  overscroll-behavior: contain;

  scrollbar-width: thin;
  scrollbar-color: rgba(15, 23, 42, 0.16) transparent;

  &::-webkit-scrollbar {
    width: 5px;
    height: 0;
  }

  &::-webkit-scrollbar-track {
    background: transparent;
  }

  &::-webkit-scrollbar-thumb {
    background: rgba(15, 23, 42, 0.16);
    border-radius: 999px;

    &:hover {
      background: rgba(15, 23, 42, 0.3);
    }
  }
}

.ast-notes-fade {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 34px;
  pointer-events: none;
  background: linear-gradient(
    to bottom,
    rgba(248, 250, 252, 0) 0%,
    rgba(248, 250, 252, 0.88) 70%,
    rgba(248, 250, 252, 0.98) 100%
  );
  opacity: 0;
  transition: opacity 0.18s ease;

  &.is-visible {
    opacity: 1;
  }
}

.ast-notes-empty {
  margin: 4px 0;
  font-size: 13px;
  line-height: 1.65;
  color: #64748b;
}

// --- Markdown & 语义徽章排版（严格作用域隔离 + 禁止横向滚动） ---

.ast-update-markdown {
  max-width: 100%;
  font-size: 13.5px;
  line-height: 1.66;
  color: #334155;
  overflow-wrap: anywhere;
  word-break: break-word;

  :deep(> *:first-child) {
    margin-top: 0;
  }

  :deep(> *:last-child) {
    margin-bottom: 0;
  }

  :deep(h1),
  :deep(h2) {
    margin: 14px 0 10px;
    padding-bottom: 7px;
    border-bottom: 1px solid rgba(15, 23, 42, 0.06);
    font-size: 13px;
    font-weight: 650;
    line-height: 1.45;
    color: #0f172a;
    letter-spacing: -0.01em;
    overflow-wrap: anywhere;
  }

  :deep(h3),
  :deep(h4),
  :deep(h5),
  :deep(h6) {
    margin: 13px 0 6px;
    font-size: 13.5px;
    font-weight: 600;
    line-height: 1.5;
    color: #111827;
    overflow-wrap: anywhere;
  }

  :deep(p) {
    margin: 0 0 9px;
    overflow-wrap: anywhere;
    word-break: break-word;
  }

  :deep(ul),
  :deep(ol) {
    margin: 0 0 10px;
    padding-left: 18px;
  }

  :deep(li) {
    margin: 0 0 6px;
    overflow-wrap: anywhere;
    word-break: break-word;

    &::marker {
      color: #94a3b8;
    }

    &.is-badged {
      list-style: none;
      margin-left: -18px;
    }

    > ul,
    > ol {
      margin-top: 6px;
      margin-bottom: 4px;
    }
  }

  :deep(strong),
  :deep(b) {
    font-weight: 600;
    color: #111827;
  }

  :deep(a) {
    color: #059669;
    text-decoration: underline;
    text-underline-offset: 2px;
    overflow-wrap: anywhere;
    word-break: break-word;

    &:hover {
      color: #047857;
    }
  }

  :deep(code) {
    padding: 1px 5px;
    border-radius: 5px;
    background: rgba(15, 23, 42, 0.055);
    border: 1px solid rgba(15, 23, 42, 0.065);
    color: #0f172a;
    font-family: 'SF Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 12px;
    white-space: break-spaces;
    word-break: break-word;
  }

  :deep(pre) {
    max-width: 100%;
    margin: 8px 0 10px;
    padding: 10px 12px;
    border-radius: 9px;
    border: 1px solid rgba(15, 23, 42, 0.08);
    background: rgba(255, 255, 255, 0.85);
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    word-break: break-word;
    overflow-x: hidden;
    box-sizing: border-box;

    code {
      padding: 0;
      border: none;
      background: transparent;
      font-size: 12px;
      line-height: 1.55;
      white-space: pre-wrap;
      word-break: break-word;
    }
  }

  :deep(blockquote) {
    margin: 8px 0 10px;
    padding: 2px 0 2px 12px;
    border-left: 2.5px solid rgba(16, 185, 129, 0.45);
    color: #475569;
  }

  :deep(hr) {
    margin: 12px 0;
    border: 0;
    border-top: 1px solid rgba(15, 23, 42, 0.07);
  }

  :deep(.ast-changelog-item) {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: start;
    gap: 10px;
    margin: 0 0 10px;

    &:last-child {
      margin-bottom: 0;
    }
  }

  :deep(.ast-changelog-badge) {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    height: 20px;
    padding: 0 7px;
    margin-top: 1.5px;
    border-radius: 6px;
    font-size: 11px;
    font-weight: 600;
    line-height: 1;
    white-space: nowrap;
    letter-spacing: 0.01em;
    box-sizing: border-box;
  }

  :deep(.ast-changelog-badge--feat) {
    background: rgba(16, 185, 129, 0.11);
    border: 1px solid rgba(16, 185, 129, 0.24);
    color: #047857;
  }

  :deep(.ast-changelog-badge--opt) {
    background: rgba(14, 165, 233, 0.09);
    border: 1px solid rgba(14, 165, 233, 0.22);
    color: #0369a1;
  }

  :deep(.ast-changelog-badge--fix) {
    background: rgba(245, 158, 11, 0.11);
    border: 1px solid rgba(245, 158, 11, 0.24);
    color: #b45309;
  }

  :deep(.ast-changelog-badge--change) {
    background: rgba(99, 102, 241, 0.09);
    border: 1px solid rgba(99, 102, 241, 0.2);
    color: #4338ca;
  }

  :deep(.ast-changelog-badge--tip) {
    background: rgba(15, 23, 42, 0.055);
    border: 1px solid rgba(15, 23, 42, 0.11);
    color: #334155;
  }

  :deep(.ast-changelog-badge--remove) {
    background: rgba(244, 63, 94, 0.09);
    border: 1px solid rgba(244, 63, 94, 0.2);
    color: #be123c;
  }

  :deep(.ast-changelog-badge--security) {
    background: rgba(5, 150, 105, 0.12);
    border: 1px solid rgba(5, 150, 105, 0.26);
    color: #065f46;
  }

  :deep(.ast-changelog-body) {
    min-width: 0;
    font-size: 13.5px;
    line-height: 1.66;
    font-weight: 400;
    color: #334155;
    overflow-wrap: anywhere;
    word-break: break-word;
  }
}

// --- 强制更新提示条 ---

.ast-force-banner {
  flex: 0 0 auto;
  margin: 0 24px 14px;
  padding: 9px 12px;
  border-radius: 10px;
  border: 1px solid rgba(217, 119, 6, 0.24);
  background: linear-gradient(180deg, rgba(254, 243, 199, 0.52) 0%, rgba(254, 249, 195, 0.3) 100%);
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12.5px;
  font-weight: 500;
  line-height: 1.45;
  color: #92400e;
  box-sizing: border-box;

  .ast-force-banner-icon {
    flex: 0 0 auto;
    color: #d97706;
  }

  span {
    min-width: 0;
    overflow-wrap: anywhere;
  }
}

// --- 下载进度态 & 完成态面板 ---

.ast-status-panel {
  margin: 0 24px 18px;
  padding: 18px;
  border-radius: 14px;
  border: 1px solid rgba(15, 23, 42, 0.068);
  background: rgba(248, 250, 252, 0.86);
  box-sizing: border-box;

  &--ready {
    border-color: rgba(16, 185, 129, 0.24);
    background: linear-gradient(180deg, rgba(16, 185, 129, 0.075) 0%, rgba(248, 250, 252, 0.9) 100%);
  }
}

.ast-status-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
}

.ast-status-lead {
  min-width: 0;
  flex: 1 1 auto;
  display: flex;
  align-items: center;
  gap: 12px;
}

.ast-status-emblem {
  flex: 0 0 auto;
  width: 38px;
  height: 38px;
  border-radius: 11px;
  display: inline-flex;
  align-items: center;
  justify-content: center;

  &--downloading {
    background: rgba(16, 185, 129, 0.1);
    border: 1px solid rgba(16, 185, 129, 0.22);
    color: #059669;
  }

  &--ready {
    width: 42px;
    height: 42px;
    border-radius: 12px;
    background: linear-gradient(135deg, #10b981 0%, #059669 100%);
    color: #ffffff;
    box-shadow:
      0 8px 18px -4px rgba(16, 185, 129, 0.36),
      0 0 0 4px rgba(16, 185, 129, 0.12);
    animation: ast-ready-pop 0.32s cubic-bezier(0.22, 1, 0.36, 1);
  }
}

.ast-spin {
  animation: ast-rotate 1.15s linear infinite;
}

.ast-status-copy {
  min-width: 0;
  flex: 1 1 auto;
}

.ast-status-title {
  font-size: 14px;
  font-weight: 600;
  line-height: 1.4;
  color: #111827;
}

.ast-status-sub {
  margin-top: 3px;
  font-size: 12.5px;
  line-height: 1.5;
  color: #64748b;
  overflow-wrap: anywhere;
}

.ast-progress-readout {
  flex: 0 0 auto;
  display: inline-flex;
  align-items: baseline;
  font-family: 'SF Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-variant-numeric: tabular-nums;
  line-height: 1;
}

.ast-progress-num {
  font-size: 24px;
  font-weight: 650;
  letter-spacing: -0.03em;
  color: #111827;
}

.ast-progress-unit {
  margin-left: 2px;
  font-size: 13px;
  font-weight: 600;
  color: #10b981;
}

.ast-progress-track {
  margin-top: 16px;
  width: 100%;
  height: 8px;
  border-radius: 999px;
  background: rgba(15, 23, 42, 0.08);
  box-shadow: inset 0 1px 2px rgba(15, 23, 42, 0.06);
  overflow: hidden;
}

.ast-progress-fill {
  position: relative;
  height: 100%;
  min-width: 0;
  border-radius: 999px;
  background: linear-gradient(90deg, #111827 0%, #065f46 55%, #10b981 100%);
  transition: width 0.24s cubic-bezier(0.22, 1, 0.36, 1);

  &.is-active::after {
    content: '';
    position: absolute;
    inset: 0;
    background: linear-gradient(
      90deg,
      transparent 0%,
      rgba(255, 255, 255, 0.28) 50%,
      transparent 100%
    );
    animation: ast-progress-sheen 1.6s ease-in-out infinite;
  }
}

.ast-progress-foot-hint {
  margin-top: 10px;
  font-size: 12px;
  line-height: 1.45;
  color: #64748b;
}

// --- 统一底部操作栏 ---

.ast-update-footer {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 13px 24px 16px;
  border-top: 1px solid rgba(15, 23, 42, 0.065);
  background: rgba(248, 250, 252, 0.72);
  box-sizing: border-box;

  &--passive {
    padding: 13px 24px;
  }
}

.ast-update-footer-note {
  min-width: 0;
  flex: 1 1 auto;
}

.ast-footer-lock-hint {
  font-size: 12px;
  font-weight: 500;
  color: #64748b;
}

.ast-passive-status {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  color: #64748b;
}

.ast-pulse-dot {
  flex: 0 0 auto;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #10b981;
  animation: ast-dot-pulse 1.5s ease-in-out infinite;
}

.ast-update-footer-actions {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 10px;
}

.ast-update-btn {
  height: 36px;
  padding: 0 16px;
  border-radius: 10px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  font-family: inherit;
  font-size: 13.5px;
  font-weight: 550;
  line-height: 1;
  white-space: nowrap;
  cursor: pointer;
  box-sizing: border-box;
  transition:
    background-color 0.16s ease,
    border-color 0.16s ease,
    box-shadow 0.16s ease,
    transform 0.12s ease,
    color 0.16s ease;

  &:focus {
    outline: none;
  }

  &:focus-visible {
    outline: 2px solid rgba(16, 185, 129, 0.55);
    outline-offset: 2px;
  }

  svg {
    flex: 0 0 auto;
  }

  &--secondary {
    background: #ffffff;
    border: 1px solid rgba(15, 23, 42, 0.12);
    color: #374151;
    box-shadow: 0 1px 2px rgba(15, 23, 42, 0.04);

    &:hover {
      background: #f8fafc;
      border-color: rgba(15, 23, 42, 0.22);
      color: #111827;
    }

    &:active {
      background: #f1f5f9;
      transform: scale(0.985);
    }
  }

  &--primary {
    padding: 0 18px;
    background: linear-gradient(180deg, #1f2937 0%, #111827 100%);
    border: 1px solid #111827;
    color: #ffffff;
    box-shadow:
      0 2px 6px rgba(15, 23, 42, 0.18),
      inset 0 1px 0 rgba(255, 255, 255, 0.12);

    &:hover {
      background: linear-gradient(180deg, #1f2937 0%, #0b1220 100%);
      border-color: #10b981;
      box-shadow:
        0 6px 16px -4px rgba(16, 185, 129, 0.3),
        0 2px 6px rgba(15, 23, 42, 0.18),
        inset 0 1px 0 rgba(255, 255, 255, 0.14);
      transform: translateY(-0.5px);
    }

    &:active {
      transform: translateY(0) scale(0.985);
    }
  }
}

// --- 动效与无障碍降级 ---

.ast-update-modal-enter-active,
.ast-update-modal-leave-active {
  transition: opacity 0.2s cubic-bezier(0.22, 1, 0.36, 1);

  .ast-update-card {
    transition:
      opacity 0.2s cubic-bezier(0.22, 1, 0.36, 1),
      transform 0.22s cubic-bezier(0.22, 1, 0.36, 1);
  }
}

.ast-update-modal-enter-from,
.ast-update-modal-leave-to {
  opacity: 0;

  .ast-update-card {
    opacity: 0;
    transform: translateY(8px) scale(0.975);
  }
}

.ast-update-stage-enter-active,
.ast-update-stage-leave-active {
  transition: opacity 0.15s ease, transform 0.15s ease;
}

.ast-update-stage-enter-from {
  opacity: 0;
  transform: translateY(4px);
}

.ast-update-stage-leave-to {
  opacity: 0;
  transform: translateY(-4px);
}

@keyframes ast-rotate {
  from {
    transform: rotate(0deg);
  }
  to {
    transform: rotate(360deg);
  }
}

@keyframes ast-progress-sheen {
  0% {
    transform: translateX(-100%);
  }
  100% {
    transform: translateX(100%);
  }
}

@keyframes ast-dot-pulse {
  0%,
  100% {
    opacity: 1;
    transform: scale(1);
  }
  50% {
    opacity: 0.48;
    transform: scale(0.86);
  }
}

@keyframes ast-ready-pop {
  from {
    opacity: 0;
    transform: scale(0.84);
  }
  to {
    opacity: 1;
    transform: scale(1);
  }
}

@keyframes ast-card-nudge {
  0%,
  100% {
    transform: translateX(0);
  }
  25% {
    transform: translateX(-4px);
  }
  55% {
    transform: translateX(4px);
  }
  80% {
    transform: translateX(-2px);
  }
}

@media (prefers-reduced-motion: reduce) {
  .ast-update-modal-enter-active,
  .ast-update-modal-leave-active,
  .ast-update-modal-enter-active .ast-update-card,
  .ast-update-modal-leave-active .ast-update-card,
  .ast-update-stage-enter-active,
  .ast-update-stage-leave-active,
  .ast-update-btn,
  .ast-progress-fill,
  .ast-notes-fade {
    transition-duration: 0.01ms !important;
  }

  .ast-spin,
  .ast-pulse-dot,
  .ast-progress-fill.is-active::after,
  .ast-status-emblem--ready,
  .ast-update-card.is-nudged {
    animation: none !important;
  }
}
</style>
