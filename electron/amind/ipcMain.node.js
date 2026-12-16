import fs from 'node:fs';
import path from 'node:path';
import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron';
import { AMIND_EXT } from './constants.js';
import { buildAmindBuffer, createEmptyDoc, readAmindAsset, readAmindBuffer, readAmindFile, writeAmindFile } from './amindFileService.node.js';
import { inspectAmindReachability, readXmindAsAmindDoc, writeXmindFile } from './xmindFileService.node.js';
import { docToMarkdown, markdownToDoc, readMarkdownFile, writeMarkdownFile } from './markdownService.node.js';
import { docToJson, jsonToDoc, readJsonFile, writeJsonFile } from './jsonService.node.js';
import { createAmindAssetCache } from './amindAssetCache.node.js';
import { createRecentStore } from './recentStore.js';
import { createDocStore } from './docStore.node.js';
import { createMindFontService } from './fontService.node.js';
import { createMindRecoveryStore } from './recoveryStore.node.js';
import { migrateLegacyMindStyles } from './styleMigration.node.js';
import { removeMindRootDescendants } from './mcpDocumentService.node.js';
import { createMindDocNodes } from '../mcp/mindContentService.node.js';
import { normalizeMindMarkerKeys } from '../../src/mind/markerRegistry.js';

const MIND_WORKSPACE_WINDOW_KEY = 'mind:workspace';

function readRichTextPlain(richText) {
  if (!richText || typeof richText !== 'object' || !Array.isArray(richText.blocks)) return '';
  return richText.blocks
    .map((block) => (Array.isArray(block?.inlines) ? block.inlines.map((inline) => inline?.text ?? '').join('') : ''))
    .join('\n')
    .trim();
}

function readLexicalPlain(node) {
  if (!node || typeof node !== 'object') return '';
  if (typeof node.text === 'string') return node.text;
  if (!Array.isArray(node.children)) return '';
  const childText = node.children.map((child) => readLexicalPlain(child)).join('');
  return node.type === 'linebreak' ? '\n' : childText;
}

function readMindNodePlainText(node) {
  if (!node || typeof node !== 'object') return '';
  const richText = readRichTextPlain(node.richText);
  if (richText) return richText;
  const lexical = readLexicalPlain(node.textLexical?.root ?? node.textLexical);
  if (lexical.trim()) return lexical.trim();
  if (typeof node.text === 'string' && node.text.trim()) return node.text.trim();
  if (node.text && typeof node.text === 'object' && typeof node.text.plain === 'string' && node.text.plain.trim()) {
    return node.text.plain.trim();
  }
  if (typeof node.textPlain === 'string' && node.textPlain.trim()) return node.textPlain.trim();
  if (typeof node.title === 'string' && node.title.trim()) return node.title.trim();
  return '';
}

function sanitizeExportBaseName(raw) {
  const cleaned = `${raw ?? ''}`
    .replace(/\s+/g, '')
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '')
    .trim();
  return cleaned || '思维导图';
}

function getDocXmindDefaultPath(doc, requestedDefaultPath) {
  const requestedName = typeof requestedDefaultPath === 'string' ? requestedDefaultPath.trim() : '';
  const requestedBaseName = requestedName ? path.basename(requestedName) : '';
  if (requestedBaseName && requestedBaseName !== '思维导图.xmind') {
    return requestedName;
  }

  const activeMindId = typeof doc?.mind?.activeMindId === 'string' ? doc.mind.activeMindId : null;
  const activeMind = activeMindId ? doc?.mind?.minds?.[activeMindId] : null;
  const rootId = typeof activeMind?.roots?.[0]?.rootId === 'string' ? activeMind.roots[0].rootId : null;
  const rootNode = rootId && activeMind?.nodes ? activeMind.nodes[rootId] : null;
  const rootTitle = readMindNodePlainText(rootNode);
  const manifestTitle = typeof doc?.manifest?.title === 'string' ? doc.manifest.title.trim() : '';
  return `${sanitizeExportBaseName(rootTitle || manifestTitle)}.xmind`;
}

export function initAmindMain({ userDataPath, recentFallbackUserDataPaths = [], windowManager }) {
  const recentStore = createRecentStore({ userDataPath, fallbackUserDataPaths: recentFallbackUserDataPaths });
  const assetCache = createAmindAssetCache();
  const recoveryStore = createMindRecoveryStore({ userDataPath });
  void recoveryStore.pruneOldDrafts().catch(() => {});

  const docStore = createDocStore();
  const mindFontService = createMindFontService({
    userDataPath,
    onStatusChange: (catalog) => {
      if (!windowManager) return;
      windowManager.broadcast('amind:mind-fonts-updated', catalog);
    },
  });

  // fileKey -> docId （用于：同文件单窗口）
  const fileIndex = new Map();
  const workspaceDocumentIds = [];
  let activeWorkspaceDocId = null;

  function newDocId() {
    return `doc:${Date.now()}:${Math.random().toString(16).slice(2)}`;
  }

  function addRecentForMac(filePath) {
    if (process.platform !== 'darwin') return;
    try { app.addRecentDocument(filePath); } catch { }
  }

  function notifyRecentEntriesChanged() {
    if (!windowManager) return;
    windowManager.sendTo('main', 'amind:recents-updated', {});
  }

  function normalizeFileKey(filePath) {
    const abs = path.resolve(filePath);
    let real = abs;
    try {
      real = fs.realpathSync.native(abs);
    } catch {
      // ignore
    }
    if (process.platform === 'win32' || process.platform === 'darwin') {
      real = real.toLowerCase();
    }
    return real;
  }

  function getFileKey({ docId, filePath }) {
    return filePath || docId;
  }

  function readDiskFingerprint(filePath) {
    if (!filePath || typeof filePath !== 'string') return null;
    try {
      const stat = fs.statSync(filePath);
      return {
        exists: true,
        mtimeMs: Math.round(stat.mtimeMs),
        size: stat.size,
      };
    } catch (error) {
      if (error?.code === 'ENOENT') return { exists: false, mtimeMs: null, size: null };
      return null;
    }
  }

  function checkEntryExternalChange(entry) {
    if (!entry?.filePath || !entry?.diskFingerprint) {
      return { changed: false, missing: false, filePath: entry?.filePath ?? null };
    }
    const current = readDiskFingerprint(entry.filePath);
    if (!current) {
      return { changed: false, missing: false, filePath: entry.filePath };
    }
    if (!current.exists) {
      return {
        changed: true,
        missing: true,
        filePath: entry.filePath,
        diskMtimeMs: null,
        diskSize: null,
        baselineMtimeMs: entry.diskFingerprint.mtimeMs ?? null,
      };
    }
    const changed =
      current.mtimeMs !== entry.diskFingerprint.mtimeMs
      || current.size !== entry.diskFingerprint.size;
    return {
      changed,
      missing: false,
      filePath: entry.filePath,
      diskMtimeMs: current.mtimeMs,
      diskSize: current.size,
      baselineMtimeMs: entry.diskFingerprint.mtimeMs ?? null,
    };
  }

  function buildMindWindowTitle(filePath) {
    return filePath ? `AsyncTest Mind - ${path.basename(filePath)}` : 'AsyncTest Mind';
  }

  function buildImportWindowTitle(title) {
    return title ? `AsyncTest Mind - ${title}` : 'AsyncTest Mind';
  }

  function shouldFocusMindWindow(focusWindow, existedBefore) {
    if (focusWindow === false || focusWindow === 'never') return false;
    if (focusWindow === 'if-created') return !existedBefore;
    return true;
  }

  function showMindWindow(windowKey = MIND_WORKSPACE_WINDOW_KEY) {
    if (!windowKey || !windowManager) return false;
    const shown = typeof windowManager.bringToFront === 'function'
      ? windowManager.bringToFront(windowKey)
      : false;
    if (!shown) {
      const win = windowManager.get(windowKey);
      if (!win) return false;
      if (win.isMinimized()) win.restore();
      win.show();
      win.focus();
    }
    return true;
  }

  function getWorkspaceSnapshot({ includeDocs = true } = {}) {
    return {
      windowKey: MIND_WORKSPACE_WINDOW_KEY,
      activeDocId: activeWorkspaceDocId,
      documents: workspaceDocumentIds
        .map((docId) => {
          const entry = docStore.get(docId);
          if (!entry) return null;
          return {
            docId,
            filePath: entry.filePath ?? null,
            ...(includeDocs ? { doc: entry.doc } : {}),
            recovered: !!entry.recoveredFromId,
          };
        })
        .filter(Boolean),
    };
  }

  function getActiveWorkspaceDocId() {
    return activeWorkspaceDocId;
  }

  function getMindDocumentTargetKey(docId) {
    return `${MIND_WORKSPACE_WINDOW_KEY}#${docId}`;
  }

  function refreshWorkspaceWindowTitle() {
    if (!windowManager) return;
    const win = windowManager.get(MIND_WORKSPACE_WINDOW_KEY);
    if (!win) return;
    const entry = activeWorkspaceDocId ? docStore.get(activeWorkspaceDocId) : null;
    const title = entry?.filePath
      ? buildMindWindowTitle(entry.filePath)
      : buildImportWindowTitle(entry?.doc?.manifest?.title);
    win.setTitle(title || 'AsyncTest Mind');
  }

  function notifyWorkspaceChanged(reason, docId = activeWorkspaceDocId, { includeDocs = true } = {}) {
    if (!windowManager?.get(MIND_WORKSPACE_WINDOW_KEY)) return;
    windowManager.sendTo(MIND_WORKSPACE_WINDOW_KEY, 'amind:workspace-changed', {
      ...getWorkspaceSnapshot({ includeDocs }),
      reason,
      docId: docId ?? null,
    });
  }

  function attachDocumentToWorkspace(docId, { activate = true } = {}) {
    const entry = docStore.mustGet(docId);
    if (!workspaceDocumentIds.includes(docId)) workspaceDocumentIds.push(docId);
    entry.windowKey = MIND_WORKSPACE_WINDOW_KEY;
    if (activate || !activeWorkspaceDocId) activeWorkspaceDocId = docId;
    return entry;
  }

  function activateWorkspaceDocument(docId, { notify = true } = {}) {
    if (!workspaceDocumentIds.includes(docId) || !docStore.get(docId)) return false;
    activeWorkspaceDocId = docId;
    refreshWorkspaceWindowTitle();
    if (notify) notifyWorkspaceChanged('activate-document', docId, { includeDocs: false });
    return true;
  }

  function removeDocumentFromIndexes(docId, { clearRecovery = true } = {}) {
    const entry = docStore.get(docId);
    if (!entry) return;
    if (clearRecovery) {
      void recoveryStore.clearDraft({
        docId,
        filePath: entry.filePath,
        recoveryId: entry.recoveredFromId,
        onlyIfDocIdMatches: entry.recoveredFromId ? null : docId,
      }).catch(() => {});
    }
    if (entry.filePath) {
      const fk = normalizeFileKey(entry.filePath);
      if (fileIndex.get(fk) === docId) fileIndex.delete(fk);
    }
    docStore.remove(docId);
  }

  function closeWorkspaceDocument(docId, { notify = true } = {}) {
    const index = workspaceDocumentIds.indexOf(docId);
    if (index < 0) return { closed: false, ...getWorkspaceSnapshot({ includeDocs: false }) };
    workspaceDocumentIds.splice(index, 1);
    removeDocumentFromIndexes(docId);
    if (activeWorkspaceDocId === docId) {
      activeWorkspaceDocId = workspaceDocumentIds[index] ?? workspaceDocumentIds[index - 1] ?? null;
    }
    refreshWorkspaceWindowTitle();
    if (notify) notifyWorkspaceChanged('close-document', docId, { includeDocs: false });
    return { closed: true, ...getWorkspaceSnapshot({ includeDocs: false }) };
  }

  function clearMindWorkspaceDocuments() {
    const documentIds = [...workspaceDocumentIds];
    workspaceDocumentIds.length = 0;
    activeWorkspaceDocId = null;
    documentIds.forEach((id) => removeDocumentFromIndexes(id));
  }

  function normalizeRemoteBindingKey(remoteBinding) {
    if (!remoteBinding || typeof remoteBinding !== 'object') return null;
    const projectId = `${remoteBinding.projectId ?? ''}`.trim();
    const fileId = remoteBinding.fileId === null || remoteBinding.fileId === undefined
      ? ''
      : `${remoteBinding.fileId}`.trim();
    const filePath = `${remoteBinding.filePath ?? remoteBinding.path ?? ''}`.trim();
    if (!projectId) return null;
    if (fileId) return `project:${projectId}:file:${fileId}`;
    if (filePath) return `project:${projectId}:path:${filePath}`;
    return null;
  }

  function findDocIdByRemoteBinding(remoteBinding) {
    const targetKey = normalizeRemoteBindingKey(remoteBinding);
    if (!targetKey) return null;
    for (const [docId, entry] of docStore.entries()) {
      const entryKey = normalizeRemoteBindingKey(entry?.doc?.manifest?.remoteBinding);
      if (entryKey && entryKey === targetKey) {
        return docId;
      }
    }
    return null;
  }

  function refreshWindowTitle(docId) {
    if (!windowManager) return;
    const entry = docStore.get(docId);
    if (!entry?.windowKey || activeWorkspaceDocId !== docId) return;
    refreshWorkspaceWindowTitle();
  }

  async function openMindWindow({ docId, filePath, title, focusWindow = 'always' }) {
    if (!windowManager) throw new Error('initAmindMain requires windowManager');

    const windowKey = MIND_WORKSPACE_WINDOW_KEY;
    const existedBefore = !!windowManager.get(windowKey);
    const shouldFocus = shouldFocusMindWindow(focusWindow, existedBefore);
    attachDocumentToWorkspace(docId, { activate: true });

    await windowManager.createOrFocus(windowKey, {
      key: windowKey,
      title: title || 'AsyncTest Mind',
      route: '/mind',
      width: 1600,
      height: 820,
      x: 100,
      y: 120,
      modal: false,
      alwaysOnTop: false,
      focusExisting: shouldFocus,
      showInactive: !shouldFocus,
      trafficLightPosition: { x: 16, y: 20 },
      nativeHeaderless: true,
      openDevTools: true,
      closeBehavior: 'platform',
      managedCloseAction: 'destroy',
      query: { windowKey },

      onClosed: () => {
        clearMindWorkspaceDocuments();
      },

      beforeClose: async (closeOptions = {}) => {
        if (typeof windowManager.requestCloseFromRenderer === 'function') {
          return await windowManager.requestCloseFromRenderer(windowKey, {
            source: closeOptions?.source ?? null,
            forceSaveBeforeClose: closeOptions?.forceSaveBeforeClose === true,
            discardChanges: closeOptions?.discardChanges === true,
          });
        }
        return true;
      },
    });

    refreshWorkspaceWindowTitle();
    notifyWorkspaceChanged('open-document', docId);
    if (shouldFocus) showMindWindow(windowKey);
    return { windowKey, documentKey: getMindDocumentTargetKey(docId) };
  }

  async function newAndOpenWindow(payload = {}, options = {}) {
    const docId = newDocId();
    const title = typeof payload.title === 'string' && payload.title.trim() ? payload.title.trim() : undefined;
    const focusWindow = options.focusWindow ?? payload.focusWindow ?? 'always';
    const doc = createDocumentFromMcpOptions({ ...payload, title });
    console.info('[mind-style-debug:main] create new window doc manifest', {
      renderStylePreset: doc?.manifest?.renderStylePreset ?? null,
      title: doc?.manifest?.title ?? null,
      payload,
    });
    docStore.create(docId, { doc, filePath: null, windowKey: null });

    const opened = await openMindWindow({
      docId,
      filePath: null,
      title: buildImportWindowTitle(doc?.manifest?.title),
      focusWindow,
    });
    return { docId, filePath: null, windowKey: opened?.windowKey ?? null };
  }

  async function openFileInWindow(filePath, options = {}) {
    const absInput = path.resolve(filePath);
    const focusWindow = options.focusWindow ?? 'always';

    const fkInput = normalizeFileKey(absInput);
    const existingDocId = fileIndex.get(fkInput);
    if (existingDocId) {
      const entry = docStore.mustGet(existingDocId);
      activateWorkspaceDocument(existingDocId);
      if (entry.windowKey && shouldFocusMindWindow(focusWindow, !!windowManager?.get(entry.windowKey))) {
        showMindWindow(entry.windowKey);
      }
      return { reused: true, docId: existingDocId, filePath: entry.filePath, windowKey: entry.windowKey ?? null };
    }

    const { path: realAbs, doc } = await readAmindFile(absInput);
    migrateLegacyMindStyles(doc);
    await mindFontService.normalizeDocFonts(doc);

    const fkReal = normalizeFileKey(realAbs);
    const existingDocId2 = fileIndex.get(fkReal);
    if (existingDocId2) {
      const entry = docStore.mustGet(existingDocId2);
      activateWorkspaceDocument(existingDocId2);
      if (entry.windowKey && shouldFocusMindWindow(focusWindow, !!windowManager?.get(entry.windowKey))) {
        showMindWindow(entry.windowKey);
      }
      return { reused: true, docId: existingDocId2, filePath: entry.filePath, windowKey: entry.windowKey ?? null };
    }

    await recentStore.add(realAbs, {
      title: doc?.manifest?.title ?? undefined,
      updatedAt: doc?.manifest?.updatedAt ?? undefined,
    });
    addRecentForMac(realAbs);
    notifyRecentEntriesChanged();

    const docId = newDocId();
    docStore.create(docId, {
      doc,
      filePath: realAbs,
      windowKey: null,
      diskFingerprint: readDiskFingerprint(realAbs),
    });
    fileIndex.set(fkReal, docId);

    const opened = await openMindWindow({ docId, filePath: realAbs, title: buildMindWindowTitle(realAbs), focusWindow });

    return { reused: false, docId, filePath: realAbs, windowKey: opened?.windowKey ?? null };
  }

  // Mind Agent：按指定路径创建 .amind（含默认 root+4 子节点）并打开窗口。
  async function createFileAndOpenAt(filePath, title) {
    let abs = path.resolve(filePath);
    if (!abs.toLowerCase().endsWith(AMIND_EXT)) abs += AMIND_EXT;
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    if (!fs.existsSync(abs)) {
      const doc = createEmptyDoc(
        typeof title === 'string' && title.trim() ? title.trim() : '思维导图',
        {}
      );
      await writeAmindFile(abs, doc);
    }
    return await openFileInWindow(abs);
  }

  async function createFileAt(filePath, options = {}) {
    let abs = path.resolve(filePath);
    if (!abs.toLowerCase().endsWith(AMIND_EXT)) abs += AMIND_EXT;
    const overwrite = options.overwrite === true;
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    if (!overwrite && fs.existsSync(abs)) {
      const error = new Error(`File already exists: ${abs}`);
      error.code = 'FILE_ALREADY_EXISTS';
      throw error;
    }
    const doc = createDocumentFromMcpOptions(options);
    const result = await writeAmindFile(abs, doc);
    await recentStore.add(result.path, {
      title: result.doc?.manifest?.title ?? undefined,
      updatedAt: result.doc?.manifest?.updatedAt ?? undefined,
    });
    addRecentForMac(result.path);
    notifyRecentEntriesChanged();
    if (options.openWindow === true) {
      const opened = await openFileInWindow(result.path, { focusWindow: options.focusWindow });
      return { ...opened, created: true };
    }
    return {
      created: true,
      opened: false,
      filePath: result.path,
      savedAt: result.doc?.manifest?.updatedAt ?? null,
      title: result.doc?.manifest?.title ?? null,
    };
  }

  function cloneForMcpDoc(value) {
    return value == null ? value : JSON.parse(JSON.stringify(value));
  }

  function normalizeMcpNodeSpec(spec) {
    if (typeof spec === 'string') return { text: spec };
    return spec && typeof spec === 'object' ? spec : { text: '' };
  }

  function createDocumentFromMcpOptions(options = {}) {
    const title = typeof options.title === 'string' && options.title.trim() ? options.title.trim() : '思维导图';
    const doc = createEmptyDoc(title, options);
    const activeBoardId = doc?.mind?.activeMindId;
    const board = activeBoardId ? doc?.mind?.minds?.[activeBoardId] : null;
    const rootId = board?.roots?.[0]?.rootId;
    const rootNode = rootId ? board?.nodes?.[rootId] : null;
    if (!board || !rootNode) return doc;

    if (typeof options.rootText === 'string') rootNode.text = options.rootText;
    if (Array.isArray(options.rootMarkers)) {
      rootNode.markers = normalizeMindMarkerKeys(options.rootMarkers, { strict: true, exclusiveByGroup: true });
    }
    if (options.rootSecrecy !== undefined) rootNode.secrecy = options.rootSecrecy == null ? null : cloneForMcpDoc(options.rootSecrecy);

    if (Array.isArray(options.children)) {
      removeMindRootDescendants(board, rootId);
      createMindDocNodes(doc, rootId, options.children, { boardId: activeBoardId, maxNodes: 5000 });
    }
    return doc;
  }

  async function saveAsDocument({ docId, filePath, doc, overwrite = true } = {}) {
    if (!docId) throw new Error('docId is required');
    if (!filePath || typeof filePath !== 'string') throw new Error('filePath is required');
    const entry = docStore.mustGet(docId);
    const docToSave = doc && typeof doc === 'object' ? doc : entry.doc;

    let targetPath = path.resolve(filePath);
    if (!targetPath.toLowerCase().endsWith(AMIND_EXT)) targetPath += AMIND_EXT;
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    if (!overwrite && fs.existsSync(targetPath)) {
      const error = new Error(`File already exists: ${targetPath}`);
      error.code = 'FILE_ALREADY_EXISTS';
      throw error;
    }

    const oldFilePath = entry.filePath;
    const oldFk = oldFilePath ? normalizeFileKey(oldFilePath) : null;
    const fileKeyOldForAssets = getFileKey({ docId, filePath: oldFilePath });
    const dirtyAssets = assetCache.listDirty(fileKeyOldForAssets);

    const { path: abs, doc: saved } = await writeAmindFile(targetPath, docToSave, {
      assetsToWrite: dirtyAssets.map(a => ({ assetId: a.assetId, ext: a.ext, bytes: a.bytes })),
    });

    for (const a of dirtyAssets) {
      assetCache.putBytes({
        fileKey: abs,
        assetId: a.assetId,
        ext: a.ext,
        mime: a.mime,
        bytes: a.bytes,
        dirty: false,
      });
    }
    assetCache.markClean(fileKeyOldForAssets, dirtyAssets.map(a => ({ assetId: a.assetId, ext: a.ext })));

    docStore.setFilePath(docId, abs);
    docStore.setDoc(docId, saved);
    docStore.setDiskFingerprint(docId, readDiskFingerprint(abs));
    void recoveryStore.clearDraft({ docId, filePath: oldFilePath, recoveryId: entry.recoveredFromId }).catch(() => {});
    void recoveryStore.clearDraft({ docId, filePath: abs }).catch(() => {});
    docStore.setRecoveredFromId(docId, null);
    refreshWindowTitle(docId);

    if (oldFk && fileIndex.get(oldFk) === docId) fileIndex.delete(oldFk);
    fileIndex.set(normalizeFileKey(abs), docId);

    await recentStore.add(abs, {
      title: saved?.manifest?.title ?? undefined,
      updatedAt: saved?.manifest?.updatedAt ?? undefined,
    });
    addRecentForMac(abs);
    notifyRecentEntriesChanged();

    return {
      needSaveAs: false,
      docId,
      filePath: abs,
      savedAt: saved?.manifest?.updatedAt ?? null,
      title: saved?.manifest?.title ?? null,
    };
  }

  async function importXmindFileInWindow(filePath, options = {}) {
    const { path: abs, doc } = await readXmindAsAmindDoc(filePath);
    migrateLegacyMindStyles(doc);
    await mindFontService.normalizeDocFonts(doc);
    console.info('[mind-style-debug:main] import xmind doc manifest', {
      sourcePath: abs,
      renderStylePreset: doc?.manifest?.renderStylePreset ?? null,
      title: doc?.manifest?.title ?? null,
    });
    const docId = newDocId();
    docStore.create(docId, { doc, filePath: null, windowKey: null, importedFrom: abs });
    await openMindWindow({
      docId,
      filePath: null,
      title: buildImportWindowTitle(doc?.manifest?.title || path.basename(abs, '.xmind')),
      focusWindow: options.focusWindow ?? 'always',
    });
    return {
      reused: false,
      docId,
      filePath: null,
      importedFrom: abs,
    };
  }

  async function importMarkdownFileInWindow(filePath) {
    const { path: abs, content } = await readMarkdownFile(filePath);
    const doc = markdownToDoc(content, path.basename(abs));
    migrateLegacyMindStyles(doc);
    await mindFontService.normalizeDocFonts(doc);
    const docId = newDocId();
    docStore.create(docId, { doc, filePath: null, windowKey: null });
    await openMindWindow({
      docId,
      filePath: null,
      title: buildImportWindowTitle(doc?.manifest?.title || path.basename(abs, '.md')),
    });
    return {
      reused: false,
      docId,
      filePath: null,
      importedFrom: abs,
    };
  }

  async function importJsonFileInWindow(filePath) {
    const { path: abs, content } = await readJsonFile(filePath);
    const doc = jsonToDoc(content, path.basename(abs));
    migrateLegacyMindStyles(doc);
    await mindFontService.normalizeDocFonts(doc);
    const docId = newDocId();
    docStore.create(docId, { doc, filePath: null, windowKey: null });
    await openMindWindow({
      docId,
      filePath: null,
      title: buildImportWindowTitle(doc?.manifest?.title || path.basename(abs, '.json')),
    });
    return {
      reused: false,
      docId,
      filePath: null,
      importedFrom: abs,
    };
  }

  // ===== IPC =====

  ipcMain.handle('amind:new', async (event, payload = {}) => {
    const docId = newDocId();
    const title = typeof payload.title === 'string' && payload.title.trim() ? payload.title.trim() : undefined;
    const doc = createEmptyDoc(title, payload);
    console.info('[mind-style-debug:main] create new doc manifest', {
      renderStylePreset: doc?.manifest?.renderStylePreset ?? null,
      title: doc?.manifest?.title ?? null,
      payload,
    });
    docStore.create(docId, { doc, filePath: null, windowKey: null });
    return { docId, filePath: null };
  });

  ipcMain.handle('amind:newAndOpenWindow', async (event, payload = {}) => {
    return await newAndOpenWindow(payload);
  });

  ipcMain.handle('amind:openFileInWindow', async (event, { filePath }) => {
    return await openFileInWindow(filePath);
  });

  ipcMain.handle('amind:createFileAndOpen', async (event, payload = {}) => {
    const { filePath, title } = payload || {};
    if (!filePath || typeof filePath !== 'string') {
      throw new Error('createFileAndOpen requires filePath');
    }
    return await createFileAndOpenAt(filePath, title);
  });

  // Mind Agent 开发监听（仅 dev）：监听 .mind-agent/control.json，
  // 外部 Agent 写入 {action:'createFileAndOpen', filePath, title, id} 即创建文件并开窗口。
  if (!app.isPackaged) {
    try {
      const controlDir = path.join(app.getAppPath(), '.mind-agent');
      const controlPath = path.join(controlDir, 'control.json');
      fs.mkdirSync(controlDir, { recursive: true });
      let lastControlId = null;
      const handleControl = async () => {
        try {
          if (!fs.existsSync(controlPath)) return;
          const raw = fs.readFileSync(controlPath, 'utf-8').trim();
          if (!raw) return;
          const cmd = JSON.parse(raw);
          if (!cmd || cmd.action !== 'createFileAndOpen' || !cmd.filePath) return;
          if (cmd.id && cmd.id === lastControlId) return;
          lastControlId = cmd.id ?? null;
          await createFileAndOpenAt(cmd.filePath, cmd.title);
          // 处理后清空 control.json，避免重启/重复触发时再次自动开窗口
          try { fs.writeFileSync(controlPath, ''); } catch {}
          console.info('[mind-agent:main] createFileAndOpen 完成:', cmd.filePath);
        } catch (error) {
          console.error('[mind-agent:main] 处理 control.json 失败:', error);
        }
      };
      fs.watch(controlDir, (_evt, fname) => {
        if (fname === 'control.json') void handleControl();
      });
      // 不在启动时自动处理 control.json：仅响应启动后的新写入，避免重启重放上次指令
      console.info('[mind-agent:main] 监听控制文件:', controlPath);
    } catch (error) {
      console.error('[mind-agent:main] 初始化控制监听失败:', error);
    }
  }

  ipcMain.handle('amind:openRemoteBufferInWindow', async (event, { bytes, fileName, remoteBinding } = {}) => {
    const existingDocId = findDocIdByRemoteBinding(remoteBinding);
    if (existingDocId) {
      const entry = docStore.mustGet(existingDocId);
      activateWorkspaceDocument(existingDocId);
      if (entry.windowKey) showMindWindow(entry.windowKey);
      return {
        reused: true,
        docId: existingDocId,
        filePath: entry.filePath,
      };
    }

    const fileBuffer = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes || []);
    const sourcePath = fileName || `remote${AMIND_EXT}`;
    const { doc } = await readAmindBuffer(fileBuffer, sourcePath);
    migrateLegacyMindStyles(doc);
    await mindFontService.normalizeDocFonts(doc);
    doc.manifest = doc.manifest || {};
    if (remoteBinding && typeof remoteBinding === 'object') {
      doc.manifest.remoteBinding = { ...remoteBinding };
    }

    const docId = newDocId();
    docStore.create(docId, { doc, filePath: null, windowKey: null });
    await openMindWindow({
      docId,
      filePath: null,
      title: buildImportWindowTitle(doc?.manifest?.title || path.basename(sourcePath, AMIND_EXT)),
    });
    return {
      reused: false,
      docId,
      filePath: null,
    };
  });

  ipcMain.handle('amind:openFolder', async (event, { filePath }) => {
    if (!filePath) return { ok: false, error: '当前文件尚未保存，无法打开文件目录' };
    const absPath = path.resolve(filePath);
    const dirPath = path.dirname(absPath);
    if (!fs.existsSync(dirPath)) return { ok: false, error: '当前文件目录不存在' };
    if (!fs.existsSync(absPath)) return { ok: false, error: '当前文件不存在' };
    shell.showItemInFolder(absPath);
    return { ok: true, dirPath, filePath: absPath };
  });

  ipcMain.handle('amind:fileExists', async (event, { filePath }) => {
    if (!filePath) return { ok: false, exists: false, error: '缺少文件路径' };
    const absPath = path.resolve(filePath);
    return {
      ok: true,
      exists: fs.existsSync(absPath),
      filePath: absPath,
    };
  });

  ipcMain.handle('amind:docGet', async (event, { docId }) => {
    const { doc, filePath, recoveredFromId } = docStore.mustGet(docId);
    return { docId, filePath, doc, recovered: !!recoveredFromId };
  });

  ipcMain.handle('amind:docUpdate', async (event, { docId, doc }) => {
    const entry = docStore.setDoc(docId, doc);
    return { docId, filePath: entry.filePath };
  });

  ipcMain.handle('amind:viewportUpdate', async (event, { docId, boardId, viewport } = {}) => {
    const entry = docStore.get(docId);
    if (!entry?.doc || !viewport || typeof viewport !== 'object') {
      return { ok: false };
    }
    const targetBoardId = boardId || entry.doc?.mind?.activeMindId || entry.doc?.mind?.order?.[0];
    const board = targetBoardId ? entry.doc?.mind?.minds?.[targetBoardId] : null;
    if (!board || typeof board !== 'object') return { ok: false };
    board.view = board.view && typeof board.view === 'object' ? board.view : {};
    board.view.viewport = {
      ...(board.view.viewport && typeof board.view.viewport === 'object' ? board.view.viewport : {}),
      ...viewport,
    };
    return { ok: true, docId, boardId: targetBoardId };
  });

  ipcMain.handle('amind:checkExternalChange', async (event, { docId } = {}) => {
    const entry = docStore.get(docId);
    if (!entry) return { changed: false, missing: false, filePath: null };
    return checkEntryExternalChange(entry);
  });

  ipcMain.handle('amind:reloadFromDisk', async (event, { docId } = {}) => {
    const entry = docStore.mustGet(docId);
    if (!entry.filePath) throw new Error('reloadFromDisk requires a saved filePath');
    const { path: realAbs, doc } = await readAmindFile(entry.filePath);
    migrateLegacyMindStyles(doc);
    await mindFontService.normalizeDocFonts(doc);
    docStore.setFilePath(docId, realAbs);
    docStore.setDoc(docId, doc);
    docStore.setDiskFingerprint(docId, readDiskFingerprint(realAbs));
    void recoveryStore.clearDraft({ docId, filePath: realAbs, recoveryId: entry.recoveredFromId }).catch(() => {});
    docStore.setRecoveredFromId(docId, null);
    refreshWindowTitle(docId);
    return {
      ok: true,
      docId,
      filePath: realAbs,
      doc,
      savedAt: doc?.manifest?.updatedAt ?? null,
      title: doc?.manifest?.title ?? null,
    };
  });

  ipcMain.handle('amind:confirmExternalConflict', async (event, { filePath, missing = false } = {}) => {
    const parentWin = windowManager?.get(MIND_WORKSPACE_WINDOW_KEY) || undefined;
    const fileName = filePath ? path.basename(filePath) : '当前文档';
    if (missing) {
      const { response } = await dialog.showMessageBox(parentWin, {
        type: 'warning',
        title: '原文件已移动或删除',
        message: `磁盘上的「${fileName}」已被移动或删除。`,
        detail: '你可以选择直接重新写回原路径，或另存为新文件。',
        buttons: ['重新写回原路径', '另存为新文件', '取消'],
        defaultId: 0,
        cancelId: 2,
        noLink: true,
      });
      if (response === 0) return { action: 'overwrite' };
      if (response === 1) return { action: 'saveAs' };
      return { action: 'cancel' };
    }
    const { response } = await dialog.showMessageBox(parentWin, {
      type: 'warning',
      title: '文件已在外部修改',
      message: `「${fileName}」在磁盘上的内容已发生变更。`,
      detail: '直接保存将覆盖外部修改。请选择如何处理：',
      buttons: ['从磁盘重新加载', '覆盖磁盘文件', '另存为新文件', '取消'],
      defaultId: 0,
      cancelId: 3,
      noLink: true,
    });
    if (response === 0) return { action: 'reload' };
    if (response === 1) return { action: 'overwrite' };
    if (response === 2) return { action: 'saveAs' };
    return { action: 'cancel' };
  });

  ipcMain.handle('amind:recoverySaveDraft', async (event, { docId, doc, title } = {}) => {
    const entry = docStore.get(docId);
    if (!entry) return null;
    const targetDoc = doc && typeof doc === 'object' ? doc : entry.doc;
    return await recoveryStore.saveDraft({
      docId,
      filePath: entry.filePath ?? null,
      title: title ?? targetDoc?.manifest?.title ?? null,
      doc: targetDoc,
    });
  });

  ipcMain.handle('amind:recoveryClearDraft', async (event, { docId = null, filePath = null, recoveryId = null } = {}) => {
    const entry = docId ? docStore.get(docId) : null;
    return await recoveryStore.clearDraft({
      docId,
      filePath: filePath ?? entry?.filePath ?? null,
      recoveryId: recoveryId ?? entry?.recoveredFromId ?? null,
    });
  });

  ipcMain.handle('amind:recoveryListDrafts', async () => {
    const openEntries = docStore.entries();
    const excludeDocIds = openEntries.map(([id]) => id);
    const excludeRecoveryIds = openEntries.map(([, entry]) => entry?.recoveredFromId).filter(Boolean);
    return await recoveryStore.listDrafts({ excludeDocIds, excludeRecoveryIds });
  });

  ipcMain.handle('amind:recoveryRestoreDraft', async (event, { recoveryId } = {}) => {
    if (!recoveryId || typeof recoveryId !== 'string') throw new Error('recoveryId is required');
    const draft = await recoveryStore.readDraft(recoveryId);
    const doc = draft.doc;
    migrateLegacyMindStyles(doc);
    await mindFontService.normalizeDocFonts(doc);

    const hasExistingFile = !!(draft.filePath && fs.existsSync(draft.filePath));
    const targetFilePath = hasExistingFile ? path.resolve(draft.filePath) : null;

    if (targetFilePath) {
      const fk = normalizeFileKey(targetFilePath);
      const existingDocId = fileIndex.get(fk);
      if (existingDocId) {
        const existingEntry = docStore.mustGet(existingDocId);
        docStore.setDoc(existingDocId, doc);
        docStore.setRecoveredFromId(existingDocId, recoveryId);
        activateWorkspaceDocument(existingDocId);
        if (windowManager?.get(MIND_WORKSPACE_WINDOW_KEY)) {
          windowManager.sendTo(MIND_WORKSPACE_WINDOW_KEY, 'amind:draft-restored', {
            docId: existingDocId,
            filePath: existingEntry.filePath,
            doc,
          });
        }
        showMindWindow();
        return {
          reused: true,
          docId: existingDocId,
          filePath: existingEntry.filePath,
          doc,
          recovered: true,
        };
      }
    }

    const docId = newDocId();
    docStore.create(docId, {
      doc,
      filePath: targetFilePath,
      windowKey: null,
      diskFingerprint: targetFilePath ? readDiskFingerprint(targetFilePath) : null,
      recoveredFromId: recoveryId,
    });
    if (targetFilePath) {
      fileIndex.set(normalizeFileKey(targetFilePath), docId);
    }

    const title = targetFilePath
      ? buildMindWindowTitle(targetFilePath)
      : buildImportWindowTitle(draft.title || doc?.manifest?.title);
    const opened = await openMindWindow({ docId, filePath: targetFilePath, title, focusWindow: 'always' });
    return { reused: false, docId, filePath: targetFilePath, windowKey: opened?.windowKey ?? null, recovered: true };
  });

  ipcMain.handle('amind:workspaceGet', async () => getWorkspaceSnapshot());

  ipcMain.handle('amind:workspaceActivateDocument', async (event, { docId } = {}) => {
    const activated = activateWorkspaceDocument(docId);
    if (activated) showMindWindow();
    return { activated, ...getWorkspaceSnapshot({ includeDocs: false }) };
  });

  ipcMain.handle('amind:workspaceCloseDocument', async (event, { docId } = {}) => {
    if (!docId) return { closed: false, ...getWorkspaceSnapshot({ includeDocs: false }) };
    return closeWorkspaceDocument(docId);
  });

  ipcMain.handle('amind:workspaceReorderDocuments', async (event, { docIds } = {}) => {
    if (!Array.isArray(docIds) || !docIds.length) {
      return { reordered: false, ...getWorkspaceSnapshot({ includeDocs: false }) };
    }
    const currentSet = new Set(workspaceDocumentIds);
    const nextOrder = [];
    for (const id of docIds) {
      if (typeof id === 'string' && currentSet.has(id) && !nextOrder.includes(id)) {
        nextOrder.push(id);
      }
    }
    for (const id of workspaceDocumentIds) {
      if (!nextOrder.includes(id)) nextOrder.push(id);
    }
    workspaceDocumentIds.length = 0;
    workspaceDocumentIds.push(...nextOrder);
    return { reordered: true, ...getWorkspaceSnapshot({ includeDocs: false }) };
  });

  ipcMain.handle('amind:prepareMindFonts', async () => {
    return await mindFontService.prepareFonts();
  });

  ipcMain.handle('amind:retryMindFontDownload', async (event, payload = {}) => {
    return await mindFontService.retryFontDownload(payload);
  });

  ipcMain.handle('amind:readMindFontFace', async (event, payload = {}) => {
    return await mindFontService.readFontFace(payload);
  });

  ipcMain.handle('amind:recents', async () => recentStore.load());

  ipcMain.handle('amind:recentEntries', async () => recentStore.loadRendererEntries());

  ipcMain.handle('amind:removeRecent', async (event, { filePath }) => {
    if (!filePath) return recentStore.load();
    const next = await recentStore.remove(filePath);
    notifyRecentEntriesChanged();
    return next;
  });

  ipcMain.handle('amind:openDialog', async () => {
    const { canceled, filePaths } = await dialog.showOpenDialog({
      properties: ['openFile'],
      filters: [
        { name: 'Mind Files', extensions: [AMIND_EXT.slice(1), 'xmind', 'md', 'json'] },
        { name: 'AsyncTest Mind', extensions: [AMIND_EXT.slice(1)] },
        { name: 'XMind', extensions: ['xmind'] },
        { name: 'Markdown', extensions: ['md'] },
        { name: 'JSON', extensions: ['json'] },
      ],
    });
    if (canceled || !filePaths?.[0]) return null;
    const selectedPath = filePaths[0];
    if (selectedPath.toLowerCase().endsWith('.xmind')) {
      return await importXmindFileInWindow(selectedPath);
    }
    if (selectedPath.toLowerCase().endsWith('.md')) {
      return await importMarkdownFileInWindow(selectedPath);
    }
    if (selectedPath.toLowerCase().endsWith('.json')) {
      return await importJsonFileInWindow(selectedPath);
    }
    return await openFileInWindow(selectedPath);
  });

  async function writeXmindForManualExport(filePath, doc, thumbnail) {
    try {
      const result = await writeXmindFile(filePath, doc, thumbnail);
      return { path: result.path, skippedUnreachableNodes: 0 };
    } catch (error) {
      if (error?.details?.reason !== 'UNREACHABLE_NODES') throw error;
      const summary = inspectAmindReachability(doc);
      const unreachableCount = summary.unreachableNodeCount || error?.details?.unreachableNodeCount || 0;
      const reachableCount = summary.reachableNodeCount || error?.details?.reachableNodeCount || 0;
      const parentWin = windowManager?.get(MIND_WORKSPACE_WINDOW_KEY) || undefined;
      const { response } = await dialog.showMessageBox(parentWin, {
        type: 'warning',
        title: '检测到历史残留节点',
        message: `当前文档包含 ${unreachableCount} 个不在画布中的历史残留节点。`,
        detail: `这些节点在画布中不可见（通常由旧版本删除或移动操作残留）。是否跳过这些残留节点，仅将画布上全部 ${reachableCount} 个有效节点导出为 XMind？（原 .amind 文件不会被修改）`,
        buttons: ['跳过残留并导出', '取消'],
        defaultId: 0,
        cancelId: 1,
        noLink: true,
      });
      if (response !== 0) return null;
      const result = await writeXmindFile(filePath, doc, thumbnail, {
        ignoreUnreachableNodes: true,
      });
      return { path: result.path, skippedUnreachableNodes: unreachableCount };
    }
  }

  ipcMain.handle('amind:exportXmindDialog', async (event, { docId, defaultPath, thumbnailBytes }) => {
    const entry = docStore.mustGet(docId);
    const { canceled, filePath } = await dialog.showSaveDialog({
      defaultPath: getDocXmindDefaultPath(entry.doc, defaultPath),
      filters: [{ name: 'XMind', extensions: ['xmind'] }],
    });
    if (canceled || !filePath) return null;
    const thumbnail = thumbnailBytes ? Buffer.from(thumbnailBytes) : null;
    const result = await writeXmindForManualExport(filePath, entry.doc, thumbnail);
    if (!result) return null;
    return {
      docId,
      filePath: result.path,
      skippedUnreachableNodes: result.skippedUnreachableNodes,
    };
  });

  ipcMain.handle('amind:exportXmindDocDialog', async (event, { doc, defaultPath, thumbnailBytes }) => {
    const { canceled, filePath } = await dialog.showSaveDialog({
      defaultPath: getDocXmindDefaultPath(doc, defaultPath),
      filters: [{ name: 'XMind', extensions: ['xmind'] }],
    });
    if (canceled || !filePath) return null;
    const thumbnail = thumbnailBytes ? Buffer.from(thumbnailBytes) : null;
    const result = await writeXmindForManualExport(filePath, doc, thumbnail);
    if (!result) return null;
    return {
      filePath: result.path,
      skippedUnreachableNodes: result.skippedUnreachableNodes,
    };
  });

  ipcMain.handle('amind:exportAmindDialog', async (event, { doc, defaultPath }) => {
    const { canceled, filePath } = await dialog.showSaveDialog({
      defaultPath: defaultPath || `思维导图${AMIND_EXT}`,
      filters: [{ name: 'AsyncTest Mind', extensions: [AMIND_EXT.slice(1)] }],
    });
    if (canceled || !filePath) return null;
    const result = await writeAmindFile(filePath, doc);
    return {
      filePath: result.path,
    };
  });

  ipcMain.handle('amind:exportMarkdownDialog', async (event, { docId, defaultPath }) => {
    const entry = docStore.mustGet(docId);
    const { canceled, filePath } = await dialog.showSaveDialog({
      defaultPath: defaultPath || '思维导图.md',
      filters: [{ name: 'Markdown', extensions: ['md'] }],
    });
    if (canceled || !filePath) return null;
    const mdContent = docToMarkdown(entry.doc);
    const result = await writeMarkdownFile(filePath, mdContent);
    return { docId, filePath: result.path };
  });

  ipcMain.handle('amind:exportJsonDialog', async (event, { docId, defaultPath }) => {
    const entry = docStore.mustGet(docId);
    const { canceled, filePath } = await dialog.showSaveDialog({
      defaultPath: defaultPath || '思维导图.json',
      filters: [{ name: 'JSON', extensions: ['json'] }],
    });
    if (canceled || !filePath) return null;
    const jsonContent = docToJson(entry.doc);
    const result = await writeJsonFile(filePath, jsonContent);
    return { docId, filePath: result.path };
  });

  ipcMain.handle('amind:exportPngDialog', async (event, { defaultPath, bytes } = {}) => {
    if (!bytes) throw new Error('exportPngDialog requires PNG bytes');
    const { canceled, filePath } = await dialog.showSaveDialog({
      defaultPath: defaultPath || '思维导图.png',
      filters: [{ name: 'PNG 图片', extensions: ['png'] }],
    });
    if (canceled || !filePath) return null;
    const abs = path.resolve(filePath.toLowerCase().endsWith('.png') ? filePath : `${filePath}.png`);
    const buffer = Buffer.isBuffer(bytes)
      ? bytes
      : bytes instanceof Uint8Array
        ? Buffer.from(bytes)
        : Buffer.from(bytes);
    await fs.promises.writeFile(abs, buffer);
    return { filePath: abs };
  });

  ipcMain.handle('amind:exportSvgDialog', async (event, { defaultPath, svg } = {}) => {
    if (typeof svg !== 'string' || !svg.trim()) throw new Error('exportSvgDialog requires SVG markup');
    const { canceled, filePath } = await dialog.showSaveDialog({
      defaultPath: defaultPath || '思维导图.svg',
      filters: [{ name: 'SVG 矢量图', extensions: ['svg'] }],
    });
    if (canceled || !filePath) return null;
    const abs = path.resolve(filePath.toLowerCase().endsWith('.svg') ? filePath : `${filePath}.svg`);
    await fs.promises.writeFile(abs, svg, 'utf8');
    return { filePath: abs };
  });

  ipcMain.handle('amind:exportPdfDialog', async (event, { defaultPath, svg, width, height } = {}) => {
    if (typeof svg !== 'string' || !svg.trim()) throw new Error('exportPdfDialog requires SVG markup');
    const { canceled, filePath } = await dialog.showSaveDialog({
      defaultPath: defaultPath || '思维导图.pdf',
      filters: [{ name: 'PDF 文档', extensions: ['pdf'] }],
    });
    if (canceled || !filePath) return null;
    const abs = path.resolve(filePath.toLowerCase().endsWith('.pdf') ? filePath : `${filePath}.pdf`);
    const safeW = Math.max(200, Math.min(12000, Number(width) || 1200));
    const safeH = Math.max(150, Math.min(12000, Number(height) || 800));
    const pageWidthIn = Math.max(3, safeW / 96);
    const pageHeightIn = Math.max(2, safeH / 96);
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8" /><style>@page{margin:0;size:${safeW}px ${safeH}px;}html,body{margin:0;padding:0;width:${safeW}px;height:${safeH}px;overflow:hidden;}svg{display:block;width:${safeW}px;height:${safeH}px;}</style></head><body>${svg}</body></html>`;
    const printWin = new BrowserWindow({
      show: false,
      width: Math.min(1600, Math.ceil(safeW)),
      height: Math.min(1200, Math.ceil(safeH)),
      webPreferences: {
        javascript: false,
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
    try {
      await printWin.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
      const pdfBuffer = await printWin.webContents.printToPDF({
        printBackground: true,
        margins: { marginType: 'none' },
        pageSize: {
          width: pageWidthIn,
          height: pageHeightIn,
        },
      });
      await fs.promises.writeFile(abs, pdfBuffer);
      return { filePath: abs };
    } finally {
      if (!printWin.isDestroyed()) printWin.destroy();
    }
  });

  ipcMain.handle('amind:exportMarkdownDocDialog', async (event, { doc, defaultPath } = {}) => {
    if (!doc) throw new Error('exportMarkdownDocDialog requires doc');
    const { canceled, filePath } = await dialog.showSaveDialog({
      defaultPath: defaultPath || '分支.md',
      filters: [{ name: 'Markdown', extensions: ['md'] }],
    });
    if (canceled || !filePath) return null;
    const mdContent = docToMarkdown(doc);
    const result = await writeMarkdownFile(filePath, mdContent);
    return { filePath: result.path };
  });

  ipcMain.handle('amind:buildUploadPayload', async (event, { docId, fallbackFileName } = {}) => {
    const entry = docStore.mustGet(docId);
    const fileKey = getFileKey({ docId, filePath: entry.filePath });
    const dirtyAssets = assetCache.listDirty(fileKey);
    const buildResult = await buildAmindBuffer(entry.filePath || fallbackFileName || `思维导图${AMIND_EXT}`, entry.doc, {
      assetsToWrite: dirtyAssets.map(a => ({ assetId: a.assetId, ext: a.ext, bytes: a.bytes })),
    });
    return {
      docId,
      fileName: path.basename(buildResult.path),
      bytes: Uint8Array.from(buildResult.buffer),
      savedAt: buildResult.doc?.manifest?.updatedAt ?? null,
      title: buildResult.doc?.manifest?.title ?? null,
    };
  });

  ipcMain.handle('amind:save', async (event, { docId, doc, forceOverwrite = false }) => {
    const entry = docStore.mustGet(docId);
    if (!entry.filePath) return { needSaveAs: true };

    if (forceOverwrite !== true) {
      const externalStatus = checkEntryExternalChange(entry);
      if (externalStatus.changed) {
        return {
          needSaveAs: false,
          externalConflict: true,
          missing: externalStatus.missing === true,
          docId,
          filePath: entry.filePath,
          diskMtimeMs: externalStatus.diskMtimeMs ?? null,
          baselineMtimeMs: externalStatus.baselineMtimeMs ?? null,
        };
      }
    }

    const docToSave = doc && typeof doc === 'object' ? doc : entry.doc;

    const fileKey = getFileKey({ docId, filePath: entry.filePath });
    const dirtyAssets = assetCache.listDirty(fileKey);

    const { path: abs, doc: saved } = await writeAmindFile(entry.filePath, docToSave, {
      assetsToWrite: dirtyAssets.map(a => ({ assetId: a.assetId, ext: a.ext, bytes: a.bytes })),
    });

    assetCache.markClean(fileKey, dirtyAssets.map(a => ({ assetId: a.assetId, ext: a.ext })));

    docStore.setFilePath(docId, abs);
    docStore.setDoc(docId, saved);
    docStore.setDiskFingerprint(docId, readDiskFingerprint(abs));
    void recoveryStore.clearDraft({ docId, filePath: abs, recoveryId: entry.recoveredFromId }).catch(() => {});
    docStore.setRecoveredFromId(docId, null);
    refreshWindowTitle(docId);

    await recentStore.add(abs, {
      title: saved?.manifest?.title ?? undefined,
      updatedAt: saved?.manifest?.updatedAt ?? undefined,
    });
    addRecentForMac(abs);
    notifyRecentEntriesChanged();

    return {
      needSaveAs: false,
      externalConflict: false,
      docId,
      filePath: abs,
      savedAt: saved?.manifest?.updatedAt ?? null,
      title: saved?.manifest?.title ?? null,
    };
  });

  /**
   * 你提的点：saveAsDialog 需要把 filePath “传给 windows”
   * 正确做法：
   * - 更新 docStore.filePath
   * - 更新 fileIndex（解绑旧路径，绑定新路径）
   * - 通知 renderer（可选，但建议）
   */
  ipcMain.handle('amind:saveAsDialog', async (event, { docId, defaultPath, doc }) => {
    const entry = docStore.mustGet(docId);
    const docToSave = doc && typeof doc === 'object' ? doc : entry.doc;

    const oldFilePath = entry.filePath; // 可能为 null
    const oldFk = oldFilePath ? normalizeFileKey(oldFilePath) : null;

    const { canceled, filePath } = await dialog.showSaveDialog({
      defaultPath: defaultPath || `Untitled${AMIND_EXT}`,
      filters: [{ name: 'AsyncTest Mind', extensions: [AMIND_EXT.slice(1)] }],
    });
    if (canceled || !filePath) return null;

    const fileKeyOldForAssets = getFileKey({ docId, filePath: oldFilePath });
    const dirtyAssets = assetCache.listDirty(fileKeyOldForAssets);

    const { path: abs, doc: saved } = await writeAmindFile(filePath, docToSave, {
      assetsToWrite: dirtyAssets.map(a => ({ assetId: a.assetId, ext: a.ext, bytes: a.bytes })),
    });

    // 迁移 assetCache：docId/old -> new abs
    for (const a of dirtyAssets) {
      assetCache.putBytes({
        fileKey: abs,
        assetId: a.assetId,
        ext: a.ext,
        mime: a.mime,
        bytes: a.bytes,
        dirty: false,
      });
    }
    assetCache.markClean(fileKeyOldForAssets, dirtyAssets.map(a => ({ assetId: a.assetId, ext: a.ext })));

    // 更新 docStore
    docStore.setFilePath(docId, abs);
    docStore.setDoc(docId, saved);
    docStore.setDiskFingerprint(docId, readDiskFingerprint(abs));
    void recoveryStore.clearDraft({ docId, filePath: oldFilePath, recoveryId: entry.recoveredFromId }).catch(() => {});
    void recoveryStore.clearDraft({ docId, filePath: abs }).catch(() => {});
    docStore.setRecoveredFromId(docId, null);
    refreshWindowTitle(docId);

    // 更新 fileIndex：解绑旧，绑定新
    if (oldFk && fileIndex.get(oldFk) === docId) fileIndex.delete(oldFk);
    const newFk = normalizeFileKey(abs);
    fileIndex.set(newFk, docId);

    await recentStore.add(abs, {
      title: saved?.manifest?.title ?? undefined,
      updatedAt: saved?.manifest?.updatedAt ?? undefined,
    });
    addRecentForMac(abs);
    notifyRecentEntriesChanged();

    return {
      docId,
      filePath: abs,
      savedAt: saved?.manifest?.updatedAt ?? null,
      title: saved?.manifest?.title ?? null,
    };
  });

  ipcMain.handle('amind:saveRecentPreview', async (event, { filePath, bytes, title, updatedAt }) => {
    if (!filePath) throw new Error('saveRecentPreview requires filePath');
    const previewBytes =
      bytes instanceof Uint8Array
        ? bytes
        : Array.isArray(bytes)
          ? Uint8Array.from(bytes)
          : new Uint8Array(bytes ?? []);
    console.info('[mind-preview-debug:main] saveRecentPreview invoked', {
      filePath,
      byteLength: previewBytes.length,
      title: typeof title === 'string' && title ? title : null,
      updatedAt: typeof updatedAt === 'string' && updatedAt ? updatedAt : null,
    });
    const entry = await recentStore.savePreview(filePath, previewBytes, {
      title: typeof title === 'string' && title ? title : undefined,
      updatedAt: typeof updatedAt === 'string' && updatedAt ? updatedAt : undefined,
    });
    console.info('[mind-preview-debug:main] saveRecentPreview stored', {
      filePath,
      previewPath: entry?.previewPath ?? null,
      previewUpdatedAt: entry?.previewUpdatedAt ?? null,
      updatedAt: entry?.updatedAt ?? null,
      title: entry?.title ?? null,
    });
    notifyRecentEntriesChanged();
    return entry;
  });

  // assets（保持不变）
  ipcMain.handle('amind:assetAddFromFile', async (event, { docId, sourceImagePath }) => {
    const entry = docStore.mustGet(docId);
    const fileKey = getFileKey({ docId, filePath: entry.filePath });
    return await assetCache.addFromFile({ fileKey, sourceImagePath });
  });

  ipcMain.handle('amind:assetAddFromBytes', async (event, { docId, bytes, mime }) => {
    const entry = docStore.mustGet(docId);
    const fileKey = getFileKey({ docId, filePath: entry.filePath });
    return await assetCache.addFromBytes({ fileKey, bytes, mime });
  });

  ipcMain.handle('amind:assetGetBytes', async (event, { docId, assetId, ext }) => {
    const entry = docStore.mustGet(docId);
    const fileKey = getFileKey({ docId, filePath: entry.filePath });

    const cached = assetCache.getBytes({ fileKey, assetId, ext });
    if (cached?.bytes) return { assetId, ext, bytes: cached.bytes, mime: cached.mime };

    if (!entry.filePath) throw new Error('assetGetBytes: file not saved yet and cache miss');

    const bytes = await readAmindAsset(entry.filePath, { assetId, ext });
    assetCache.putBytes({ fileKey, assetId, ext, mime: 'application/octet-stream', bytes, dirty: false });
    return { assetId, ext, bytes, mime: 'application/octet-stream' };
  });

  return {
    recentStore,
    recoveryStore,
    assetCache,
    docStore,
    fileIndex,
    newAndOpenWindow,
    createFileAt,
    saveAsDocument,
    openFileInWindow,
    importXmindFileInWindow,
    importMarkdownFileInWindow,
    getWorkspaceSnapshot,
    getActiveWorkspaceDocId,
    getMindDocumentTargetKey,
    activateWorkspaceDocument,
    closeWorkspaceDocument,
  };
}
