<template>
  <Teleport to="body">
    <Transition name="doc-fade">
      <div
        v-if="visible"
        class="doc-mask"
        role="dialog"
        aria-modal="true"
        aria-label="掌测舱使用指南"
        @click.self="emit('close')"
      >
        <section class="doc-drawer">
          <header class="doc-head">
            <div class="doc-head-title">
              <BookOpen :size="16" :stroke-width="1.8" />
              <h2>掌测舱使用指南</h2>
              <small>界面 · MCP · 最佳实践</small>
            </div>
            <button class="doc-close" type="button" title="关闭（Esc）" aria-label="关闭使用指南" @click="emit('close')">
              <X :size="16" :stroke-width="1.8" />
            </button>
          </header>
          <article class="doc-body" v-html="html" />
        </section>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted } from 'vue';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import { BookOpen, X } from '../icons';
// 直接内联 docs 下的同一份文档：文档改了界面自动跟着变，不维护第二份拷贝
import docSource from '../../../docs/掌测舱使用指南.md?raw';

/**
 * 文档里的配图（docs/assets/testbay/）交给 Vite 当静态资源打包。
 * Markdown 里写相对路径 `assets/testbay/xxx.png`，渲染前换成打包后的真实 URL，
 * 这样开发、打包（file://）两种环境都能显示。
 */
const docAssets = import.meta.glob('../../../docs/assets/testbay/*', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>;

function resolveAssets(html: string) {
  return html.replace(/src="(?:\.\/)?(assets\/testbay\/[^"]+)"/g, (match, rel: string) => {
    const key = Object.keys(docAssets).find((entry) => entry.endsWith(`/${rel}`));
    return key ? `src="${docAssets[key]}"` : match;
  });
}

const props = defineProps<{ visible: boolean }>();
const emit = defineEmits<{ (e: 'close'): void }>();

const html = computed(() => {
  const source = typeof docSource === 'string' ? docSource : '';
  const parsed = marked.parse(source, { gfm: true, breaks: false, async: false }) as unknown as string;
  return resolveAssets(DOMPurify.sanitize(parsed));
});

function onKeydown(event: KeyboardEvent) {
  if (!props.visible) return;
  if (event.key === 'Escape') {
    event.stopPropagation();
    emit('close');
  }
}

onMounted(() => window.addEventListener('keydown', onKeydown));
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown));
</script>

<style scoped>
.doc-mask { position: fixed; inset: 0; z-index: 70; display: flex; justify-content: flex-end; background: rgba(15, 23, 42, .38); backdrop-filter: blur(2px); }
.doc-drawer { width: min(820px, 94vw); height: 100%; display: flex; flex-direction: column; background: #fff; box-shadow: -18px 0 48px rgba(15, 23, 42, .22); }
.doc-head { flex: none; display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 12px 18px 12px 22px; border-bottom: 1px solid #e5e7eb; background: #fff; }
.doc-head-title { display: flex; align-items: center; gap: 8px; color: #059669; min-width: 0; }
.doc-head-title h2 { margin: 0; font-size: 14px; font-weight: 700; color: #111827; white-space: nowrap; }
.doc-head-title small { font-size: 11px; color: #9ca3af; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.doc-close { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; padding: 0; border: 0; border-radius: 8px; background: transparent; color: #6b7280; cursor: pointer; }
.doc-close:hover { color: #059669; background: #f0fdf4; }

.doc-fade-enter-active, .doc-fade-leave-active { transition: opacity .18s ease; }
.doc-fade-enter-from, .doc-fade-leave-to { opacity: 0; }

.doc-body { flex: 1; min-height: 0; overflow: auto; padding: 18px 26px 36px; font-size: 13px; line-height: 1.75; color: #374151; word-break: break-word; }
.doc-body :deep(h1) { margin: 0 0 10px; font-size: 21px; line-height: 1.35; font-weight: 700; color: #111827; }
.doc-body :deep(h2) { margin: 26px 0 10px; padding-bottom: 6px; border-bottom: 1px solid #e5e7eb; font-size: 16px; font-weight: 700; color: #111827; }
.doc-body :deep(h3) { margin: 18px 0 6px; font-size: 14px; font-weight: 700; color: #111827; }
.doc-body :deep(p) { margin: 8px 0; }
.doc-body :deep(ul), .doc-body :deep(ol) { margin: 8px 0; padding-left: 22px; display: flex; flex-direction: column; gap: 4px; }
.doc-body :deep(li) { margin: 0; }
.doc-body :deep(li > ul), .doc-body :deep(li > ol) { margin: 4px 0; }
.doc-body :deep(strong) { color: #111827; font-weight: 600; }
.doc-body :deep(code) { padding: 1px 5px; border-radius: 4px; background: #f3f4f6; color: #0f766e; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12px; }
.doc-body :deep(pre) { margin: 10px 0; padding: 12px 14px; overflow-x: auto; border: 1px solid #e5e7eb; border-radius: 10px; background: #f8fafc; }
.doc-body :deep(pre code) { padding: 0; background: transparent; color: #1f2937; font-size: 12px; line-height: 1.7; }
.doc-body :deep(blockquote) { margin: 10px 0; padding: 8px 12px; border-left: 3px solid #10b981; border-radius: 0 8px 8px 0; background: #f0fdf4; color: #374151; }
.doc-body :deep(blockquote p) { margin: 2px 0; }
.doc-body :deep(table) { width: 100%; margin: 10px 0 14px; border-collapse: collapse; font-size: 12px; line-height: 1.6; }
.doc-body :deep(th), .doc-body :deep(td) { padding: 6px 9px; border: 1px solid #e5e7eb; text-align: left; vertical-align: top; }
.doc-body :deep(th) { background: #f8fafc; color: #111827; font-weight: 600; white-space: nowrap; }
.doc-body :deep(td:first-child) { white-space: nowrap; }
.doc-body :deep(td code) { white-space: nowrap; }
.doc-body :deep(hr) { margin: 20px 0; border: 0; border-top: 1px solid #e5e7eb; }
.doc-body :deep(em) { color: #6b7280; }
.doc-body :deep(img) { display: block; width: 100%; height: auto; margin: 10px 0 14px; border: 1px solid #e5e7eb; border-radius: 12px; background: #f8fafc; box-shadow: 0 6px 18px rgba(15, 23, 42, .06); }
.doc-body :deep(p:has(> img)) { margin: 10px 0 14px; }
</style>
