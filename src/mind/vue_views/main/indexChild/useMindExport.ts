import type { ComputedRef, Ref } from 'vue';
import { getNodePlainText } from '@/mind/core/nodeContent';
import { ensureMindRoots, ensureMultiMindDoc, toIpcDoc } from '../actions/useDocUtils';
import {
  buildBranchSubtreeDoc,
  buildFilteredSearchExportDoc,
  exportMindHighResPng,
  exportMindPreviewPng,
} from '../exportPreview';
import { exportMindSvg } from '../exportSvg';

export type UseMindExportOptions = {
  getDoc: () => any;
  getDocId: () => string | undefined;
  getFilePath: () => string | null | undefined;
  getNodeById: (nodeId: string | null | undefined) => any;
  getDocumentTitleForSave: (docSnapshot?: any) => string;
  getFileDisplayName: (filePath?: string | null) => string;
  isSaving: Ref<boolean>;
  searchPanelTab: Ref<'text' | 'mark'>;
  searchExportFormat: Ref<'xmind' | 'amind'>;
  isExportingSearchResults: Ref<boolean>;
  canExportCurrentSearchResults: ComputedRef<boolean>;
  currentSearchResults: ComputedRef<Array<{ nodeId: string }>>;
  closeSearchExportDropdown: () => void;
  clearPersistTimer: () => void;
  hasEditingSession: () => boolean;
  commitEditingSession: () => void;
  flushPendingDocumentMutation: () => Promise<void>;
  writeViewportToDoc: () => unknown;
};

export function useMindExport(options: UseMindExportOptions) {
  function getDocumentTitleForExport(docSnapshot: any = options.getDoc()) {
    return options.getDocumentTitleForSave(docSnapshot) || '思维导图';
  }

  function sanitizeExportBaseName(raw: string) {
    return raw
      .replace(/\s+/g, '')
      .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '')
      .trim() || '思维导图';
  }

  function getLocalFileBaseName(filePath: string | null | undefined = options.getFilePath() ?? null) {
    const fileName = options.getFileDisplayName(filePath);
    return fileName.replace(/\.[^.]+$/u, '').trim();
  }

  function getExportXmindBaseName(
    docSnapshot: any = options.getDoc(),
    filePath: string | null | undefined = options.getFilePath() ?? null
  ) {
    const localFileBaseName = getLocalFileBaseName(filePath);
    if (localFileBaseName) return sanitizeExportBaseName(localFileBaseName);
    return sanitizeExportBaseName(options.getDocumentTitleForSave(docSnapshot) || getDocumentTitleForExport(docSnapshot));
  }

  function getSearchResultsExportBaseName() {
    const suffix = options.searchPanelTab.value === 'text' ? '搜索结果' : '标记结果';
    return sanitizeExportBaseName(`${getDocumentTitleForExport()}-${suffix}`);
  }

  function buildSearchResultsExportDoc(resultNodeIds: string[]) {
    const doc = options.getDoc();
    if (!doc) return null;
    const exportTitle = `${getDocumentTitleForExport()} - ${options.searchPanelTab.value === 'text' ? '搜索结果' : '标记结果'}`;
    return buildFilteredSearchExportDoc(doc, resultNodeIds, exportTitle);
  }

  async function exportPlainDocAsXmind(doc: any, defaultPath: string) {
    const thumbnailBytes = await exportMindPreviewPng(doc).catch(() => null);
    const result = await window.electronAPI.amind.exportXmindDocDialog({
      doc,
      defaultPath,
      thumbnailBytes: thumbnailBytes ?? undefined,
    });
    return !!result?.filePath;
  }

  async function exportPlainDocAsAmind(doc: any, defaultPath: string) {
    const result = await window.electronAPI.amind.exportAmindDialog({
      doc,
      defaultPath,
    });
    return !!result?.filePath;
  }

  async function exportCurrentSearchResults() {
    const doc = options.getDoc();
    if (!doc || options.isSaving.value || !options.canExportCurrentSearchResults.value) return false;
    options.closeSearchExportDropdown();
    const resultNodeIds = Array.from(
      new Set(
        options.currentSearchResults.value
          .map((entry) => entry.nodeId)
          .filter((nodeId) => typeof nodeId === 'string' && !!options.getNodeById(nodeId))
      )
    );
    if (!resultNodeIds.length) {
      window.$toast?.({ title: '当前搜索结果没有可导出的节点', type: 'error' });
      return false;
    }
    options.isExportingSearchResults.value = true;
    try {
      options.clearPersistTimer();
      if (options.hasEditingSession()) options.commitEditingSession();
      await options.flushPendingDocumentMutation();
      const exportDoc = buildSearchResultsExportDoc(resultNodeIds);
      if (!exportDoc) {
        window.$toast?.({ title: '构建导出文档失败', type: 'error' });
        return false;
      }
      const defaultPath = `${getSearchResultsExportBaseName()}.${options.searchExportFormat.value === 'xmind' ? 'xmind' : 'amind'}`;
      const exported = options.searchExportFormat.value === 'xmind'
        ? await exportPlainDocAsXmind(exportDoc, defaultPath)
        : await exportPlainDocAsAmind(exportDoc, defaultPath);
      if (!exported) return false;
      window.$toast?.({ title: '导出完成' });
      return true;
    } catch (error) {
      console.error('[mind-export-search-results]', error);
      window.$toast?.({
        title: error instanceof Error ? error.message : '导出搜索结果失败',
        type: 'error',
      });
      return false;
    } finally {
      options.isExportingSearchResults.value = false;
    }
  }

  async function exportXmind() {
    const doc = options.getDoc();
    const docId = options.getDocId();
    if (!doc || !docId || options.isSaving.value) return false;
    try {
      options.clearPersistTimer();
      if (options.hasEditingSession()) options.commitEditingSession();
      await options.flushPendingDocumentMutation();
      ensureMultiMindDoc(doc);
      options.writeViewportToDoc();
      const ipcDoc = toIpcDoc(doc);
      await window.electronAPI.amind.docUpdate({ docId, doc: ipcDoc });
      const defaultPath = `${getExportXmindBaseName(ipcDoc, options.getFilePath())}.xmind`;
      const thumbnailBytes = await exportMindPreviewPng(ipcDoc).catch(() => null);
      const result = await window.electronAPI.amind.exportXmindDialog({
        docId,
        defaultPath,
        thumbnailBytes: thumbnailBytes ?? undefined,
      });
      if (result?.filePath && result?.skippedUnreachableNodes > 0) {
        window.$toast?.({
          title: `已跳过 ${result.skippedUnreachableNodes} 个历史残留节点并导出 XMind`,
          type: 'success',
        });
      }
      return !!result?.filePath;
    } catch (error) {
      console.error('[mind-export-xmind]', error);
      const title = error instanceof Error ? error.message : '导出 XMind 失败';
      window.$toast({ title, type: 'error' });
      return false;
    }
  }

  async function exportMarkdown() {
    const doc = options.getDoc();
    const docId = options.getDocId();
    if (!doc || !docId || options.isSaving.value) return false;
    try {
      options.clearPersistTimer();
      if (options.hasEditingSession()) options.commitEditingSession();
      await options.flushPendingDocumentMutation();
      ensureMultiMindDoc(doc);
      options.writeViewportToDoc();
      const ipcDoc = toIpcDoc(doc);
      await window.electronAPI.amind.docUpdate({ docId, doc: ipcDoc });
      const defaultPath = `${getExportXmindBaseName(ipcDoc, options.getFilePath())}.md`;
      const result = await window.electronAPI.amind.exportMarkdownDialog({
        docId,
        defaultPath,
      });
      return !!result?.filePath;
    } catch (error) {
      console.error('[mind-export-markdown]', error);
      const title = error instanceof Error ? error.message : '导出 Markdown 失败';
      window.$toast({ title, type: 'error' });
      return false;
    }
  }

  async function exportJson() {
    const doc = options.getDoc();
    const docId = options.getDocId();
    if (!doc || !docId || options.isSaving.value) return false;
    try {
      options.clearPersistTimer();
      if (options.hasEditingSession()) options.commitEditingSession();
      await options.flushPendingDocumentMutation();
      ensureMultiMindDoc(doc);
      options.writeViewportToDoc();
      const ipcDoc = toIpcDoc(doc);
      await window.electronAPI.amind.docUpdate({ docId, doc: ipcDoc });
      const defaultPath = `${getExportXmindBaseName(ipcDoc, options.getFilePath())}.json`;
      const result = await window.electronAPI.amind.exportJsonDialog({
        docId,
        defaultPath,
      });
      return !!result?.filePath;
    } catch (error) {
      console.error('[mind-export-json]', error);
      const title = error instanceof Error ? error.message : '导出 JSON 失败';
      window.$toast({ title, type: 'error' });
      return false;
    }
  }

  async function exportPng() {
    const doc = options.getDoc();
    const docId = options.getDocId();
    if (!doc || !docId) return false;
    try {
      options.clearPersistTimer();
      if (options.hasEditingSession()) options.commitEditingSession();
      await options.flushPendingDocumentMutation();
      ensureMindRoots(doc);
      const rendered = await exportMindHighResPng(doc, { dpr: 2 });
      if (!rendered?.bytes?.length) {
        window.$toast?.({ title: '生成高清图片失败', type: 'error' });
        return false;
      }
      const defaultPath = `${getExportXmindBaseName(doc, options.getFilePath())}.png`;
      const result = await window.electronAPI.amind.exportPngDialog({
        defaultPath,
        bytes: rendered.bytes,
      });
      if (result?.filePath) {
        window.$toast?.({ title: '已导出高清 PNG 图片', type: 'success' });
        return true;
      }
      return false;
    } catch (error) {
      console.error('[mind-export-png]', error);
      const title = error instanceof Error ? error.message : '导出 PNG 失败';
      window.$toast?.({ title, type: 'error' });
      return false;
    }
  }

  async function exportSvg(rootNodeId?: string | null) {
    const doc = options.getDoc();
    if (!doc) return false;
    try {
      options.clearPersistTimer();
      if (options.hasEditingSession()) options.commitEditingSession();
      await options.flushPendingDocumentMutation();
      ensureMindRoots(doc);
      const rendered = await exportMindSvg(doc, { rootNodeId: rootNodeId ?? undefined });
      if (!rendered?.svg) {
        window.$toast?.({ title: '生成 SVG 矢量图失败', type: 'error' });
        return false;
      }
      const branchTitle = rootNodeId
        ? (getNodePlainText(options.getNodeById(rootNodeId)) || '分支').replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 40)
        : null;
      const defaultPath = `${branchTitle || getExportXmindBaseName(doc, options.getFilePath())}.svg`;
      if (typeof window.electronAPI?.amind?.exportSvgDialog === 'function') {
        try {
          const result = await window.electronAPI.amind.exportSvgDialog({
            defaultPath,
            svg: rendered.svg,
          });
          if (result?.filePath) {
            window.$toast?.({ title: '已导出 SVG 矢量图', type: 'success' });
            return true;
          }
          return false;
        } catch (ipcErr) {
          const msg = ipcErr instanceof Error ? ipcErr.message : String(ipcErr);
          if (!msg.includes('No handler registered')) throw ipcErr;
        }
      }
      const blob = new Blob([rendered.svg], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = defaultPath;
      a.click();
      URL.revokeObjectURL(url);
      window.$toast?.({ title: '已导出 SVG 矢量图', type: 'success' });
      return true;
    } catch (error) {
      console.error('[mind-export-svg]', error);
      window.$toast?.({ title: error instanceof Error ? error.message : '导出 SVG 失败', type: 'error' });
      return false;
    }
  }

  async function exportPdf(rootNodeId?: string | null) {
    const doc = options.getDoc();
    if (!doc) return false;
    try {
      options.clearPersistTimer();
      if (options.hasEditingSession()) options.commitEditingSession();
      await options.flushPendingDocumentMutation();
      ensureMindRoots(doc);
      const rendered = await exportMindSvg(doc, { rootNodeId: rootNodeId ?? undefined });
      if (!rendered?.svg) {
        window.$toast?.({ title: '生成 PDF 文档失败', type: 'error' });
        return false;
      }
      const branchTitle = rootNodeId
        ? (getNodePlainText(options.getNodeById(rootNodeId)) || '分支').replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 40)
        : null;
      const defaultPath = `${branchTitle || getExportXmindBaseName(doc, options.getFilePath())}.pdf`;
      if (typeof window.electronAPI?.amind?.exportPdfDialog === 'function') {
        try {
          const result = await window.electronAPI.amind.exportPdfDialog({
            defaultPath,
            svg: rendered.svg,
            width: rendered.width,
            height: rendered.height,
          });
          if (result?.filePath) {
            window.$toast?.({ title: '已导出 PDF 文档', type: 'success' });
            return true;
          }
          return false;
        } catch (ipcErr) {
          const msg = ipcErr instanceof Error ? ipcErr.message : String(ipcErr);
          if (msg.includes('No handler registered')) {
            window.$toast?.({ title: '请先重启桌面端应用以启用 PDF 矢量打印能力', type: 'error' });
            return false;
          }
          throw ipcErr;
        }
      }
      window.$toast?.({ title: '当前环境不支持直接导出 PDF', type: 'error' });
      return false;
    } catch (error) {
      console.error('[mind-export-pdf]', error);
      window.$toast?.({ title: error instanceof Error ? error.message : '导出 PDF 失败', type: 'error' });
      return false;
    }
  }

  async function exportBranchAs(nodeId: string, format: 'png' | 'svg' | 'pdf' | 'xmind' | 'markdown') {
    const doc = options.getDoc();
    if (!doc || !nodeId) return false;
    const safeBase = (getNodePlainText(options.getNodeById(nodeId)) || '分支')
      .replace(/[\\/:*?"<>|\s]+/g, '_')
      .slice(0, 40) || '分支';
    if (format === 'svg') return exportSvg(nodeId);
    if (format === 'pdf') return exportPdf(nodeId);
    try {
      if (options.hasEditingSession()) options.commitEditingSession();
      await options.flushPendingDocumentMutation();
      if (format === 'png') {
        const rendered = await exportMindHighResPng(doc, { rootNodeId: nodeId, dpr: 2 });
        if (!rendered?.bytes?.length) {
          window.$toast?.({ title: '生成分支 PNG 失败', type: 'error' });
          return false;
        }
        const result = await window.electronAPI.amind.exportPngDialog({
          defaultPath: `${safeBase}.png`,
          bytes: rendered.bytes,
        });
        if (result?.filePath) {
          window.$toast?.({ title: '已导出分支 PNG 图片', type: 'success' });
          return true;
        }
        return false;
      }
      const branchDoc = buildBranchSubtreeDoc(doc, nodeId);
      if (!branchDoc) return false;
      if (format === 'xmind') {
        const exported = await exportPlainDocAsXmind(branchDoc, `${safeBase}.xmind`);
        if (exported) window.$toast?.({ title: '已导出分支 XMind', type: 'success' });
        return exported;
      }
      if (format === 'markdown') {
        const result = await window.electronAPI.amind.exportMarkdownDocDialog({
          doc: branchDoc,
          defaultPath: `${safeBase}.md`,
        });
        if (result?.filePath) {
          window.$toast?.({ title: '已导出分支 Markdown', type: 'success' });
          return true;
        }
        return false;
      }
      return false;
    } catch (error) {
      console.error('[mind-export-branch]', error);
      window.$toast?.({ title: error instanceof Error ? error.message : '导出分支失败', type: 'error' });
      return false;
    }
  }

  async function writePngViaWebClipboard(bytes: Uint8Array) {
    if (typeof navigator === 'undefined' || !navigator.clipboard?.write || typeof ClipboardItem === 'undefined') {
      return false;
    }
    const pngBlob = new Blob([Uint8Array.from(bytes)], { type: 'image/png' });
    const writeOnce = () => navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })]);
    try {
      if (!document.hasFocus()) {
        window.focus();
        await new Promise((resolve) => window.setTimeout(resolve, 60));
      }
      await writeOnce();
      return true;
    } catch (error) {
      // Native context menu dismissal can momentarily blur the window; refocus and retry once.
      if (error instanceof DOMException && error.name === 'NotAllowedError') {
        window.focus();
        await new Promise((resolve) => window.setTimeout(resolve, 100));
        await writeOnce();
        return true;
      }
      throw error;
    }
  }

  async function copyBranchAsImage(nodeId: string) {
    const doc = options.getDoc();
    if (!doc || !nodeId) return false;
    try {
      if (options.hasEditingSession()) options.commitEditingSession();
      await options.flushPendingDocumentMutation();
      const rendered = await exportMindHighResPng(doc, { rootNodeId: nodeId, dpr: 2 });
      if (!rendered?.bytes?.length) {
        window.$toast?.({ title: '生成分支图片失败', type: 'error' });
        return false;
      }
      let copied = false;
      if (typeof window.electronAPI?.mindClipboard?.writePngImage === 'function') {
        copied = await window.electronAPI.mindClipboard.writePngImage({
          bytes: rendered.bytes,
        });
      }
      if (!copied) {
        copied = await writePngViaWebClipboard(rendered.bytes);
      }
      if (copied) {
        window.$toast?.({ title: '已复制分支图片到剪贴板', type: 'success' });
        return true;
      }
      window.$toast?.({ title: '写入剪贴板失败', type: 'error' });
      return false;
    } catch (error) {
      console.error('[mind-copy-branch-image]', error);
      const title = error instanceof Error ? error.message : '复制分支图片失败';
      window.$toast?.({ title, type: 'error' });
      return false;
    }
  }

  return {
    getDocumentTitleForExport,
    sanitizeExportBaseName,
    getLocalFileBaseName,
    getExportXmindBaseName,
    getSearchResultsExportBaseName,
    buildSearchResultsExportDoc,
    exportPlainDocAsXmind,
    exportPlainDocAsAmind,
    exportCurrentSearchResults,
    exportXmind,
    exportMarkdown,
    exportJson,
    exportPng,
    exportSvg,
    exportPdf,
    exportBranchAs,
    copyBranchAsImage,
  };
}
