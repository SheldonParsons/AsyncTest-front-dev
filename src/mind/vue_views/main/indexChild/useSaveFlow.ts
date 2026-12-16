import type { Ref } from 'vue';
import { ensureMindRoots, toIpcDoc, toPlainDoc } from '../actions/useDocUtils';
import { exportMindPreviewPng } from '../exportPreview';
import type { MindRemoteBinding } from '@/mind/vue_views/remoteBinding';

type SaveResult = {
  filePath?: string | null;
  savedAt?: string | null;
  title?: string | null;
  needSaveAs?: boolean;
} | null | undefined;

type SaveDocumentAsOptions = {
  skipPrepare?: boolean;
  preparedDoc?: any;
  managedSavingState?: boolean;
  savedRevision?: number;
};

type SaveDocumentOptions = {
  forceRemoteSave?: boolean;
  skipRemoteExistsCheck?: boolean;
  skipMinimumDuration?: boolean;
  suppressAlert?: boolean;
};

type UseSaveFlowOptions = {
  getDoc: () => any;
  getDocId: () => string | null | undefined;
  getFilePath: () => string | null | undefined;
  getDocumentTitleForSave: () => string;
  clearPersistTimer: () => void;
  hasEditingSession: () => boolean;
  commitEditingSession: () => void;
  flushPendingDocumentMutation: () => Promise<void>;
  writeViewportToDoc: () => void;
  emitFilePathChange: (value: string | null) => void;
  emitSaveState: (filePath?: string | null) => void;
  isSaving: Ref<boolean>;
  saveError: Ref<string | null>;
  contentRevision: Ref<number>;
  lastSavedContentRevision: Ref<number>;
  getRemoteBinding?: () => MindRemoteBinding | null;
  saveRemoteDocument?: (binding: MindRemoteBinding, saveOptions?: SaveDocumentOptions) => Promise<SaveResult>;
  clearRemoteBindingOnFailure?: () => Promise<boolean> | boolean;
  reloadFromDisk?: () => Promise<boolean>;
};

type RemoteBindingInvalidError = Error & {
  remoteBindingInvalid?: boolean;
};

export function useSaveFlow(options: UseSaveFlowOptions) {
  let activeSavePromise: Promise<boolean> | null = null;
  let pendingSaveRequested = false;
  let pendingForceRemoteSave = false;
  let pendingSkipMinimumDuration = false;
  let pendingSuppressAlert = false;

  function getSaveAsBaseName() {
    const normalizedRootText = options.getDocumentTitleForSave()
      .replace(/\s+/g, '')
      .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '')
      .trim();
    return normalizedRootText || '思维导图';
  }

  async function syncDocumentToMainProcess() {
    const doc = options.getDoc();
    const docId = options.getDocId();
    if (!doc || !docId) return null;
    ensureMindRoots(doc);
    doc.manifest = doc.manifest || {};
    doc.manifest.title = options.getDocumentTitleForSave();
    options.writeViewportToDoc();
    const plain = toIpcDoc(doc);
    await window.electronAPI.amind.docUpdate({ docId, doc: plain });
    return plain;
  }

  async function flushForSave() {
    if (!options.getDoc() || !options.getDocId()) return null;
    options.clearPersistTimer();
    if (options.hasEditingSession()) options.commitEditingSession();
    await options.flushPendingDocumentMutation();
    return await syncDocumentToMainProcess();
  }

  function applySaveResult(result: SaveResult, savedRevision?: number) {
    const doc = options.getDoc();
    if (!result) return options.getFilePath() ?? null;
    if (doc?.manifest) {
      if (typeof result.savedAt === 'string' && result.savedAt) {
        doc.manifest.updatedAt = result.savedAt;
      }
      if (typeof result.title === 'string' && result.title) {
        doc.manifest.title = result.title;
      }
    }
    const nextSavedRevision =
      typeof savedRevision === 'number'
        ? savedRevision
        : options.contentRevision.value;
    options.lastSavedContentRevision.value = Math.max(
      options.lastSavedContentRevision.value,
      nextSavedRevision
    );
    options.saveError.value = null;
    if (typeof result.filePath === 'string') {
      options.emitFilePathChange(result.filePath);
      return result.filePath;
    }
    return options.getFilePath() ?? null;
  }

  async function persistRecentPreview(
    docSnapshot: any,
    previewOptions: { filePath?: string | null; savedAt?: string | null; title?: string | null }
  ) {
    const filePath = typeof previewOptions.filePath === 'string' && previewOptions.filePath ? previewOptions.filePath : null;
    if (!filePath || !docSnapshot) {
      console.warn('[mind-preview-debug] skip persistRecentPreview', {
        hasDocSnapshot: !!docSnapshot,
        filePath,
        title: previewOptions.title ?? docSnapshot?.manifest?.title ?? null,
        updatedAt: previewOptions.savedAt ?? docSnapshot?.manifest?.updatedAt ?? null,
      });
      return;
    }
    console.info('[mind-preview-debug] start persistRecentPreview', {
      filePath,
      title: previewOptions.title ?? docSnapshot?.manifest?.title ?? null,
      updatedAt: previewOptions.savedAt ?? docSnapshot?.manifest?.updatedAt ?? null,
      activeMindId: docSnapshot?.mind?.activeMindId ?? null,
      manifestTitle: docSnapshot?.manifest?.title ?? null,
    });
    const pngBytes = await exportMindPreviewPng(docSnapshot);
    if (!pngBytes?.length) {
      console.warn('[mind-preview-debug] exportMindPreviewPng returned empty bytes', {
        filePath,
        title: previewOptions.title ?? docSnapshot?.manifest?.title ?? null,
        activeMindId: docSnapshot?.mind?.activeMindId ?? null,
      });
      return;
    }
    console.info('[mind-preview-debug] preview png generated', {
      filePath,
      byteLength: pngBytes.length,
      title: previewOptions.title ?? docSnapshot?.manifest?.title ?? null,
    });
    const savePreviewResult = await window.electronAPI.amind.saveRecentPreview({
      filePath,
      bytes: pngBytes,
      title: typeof previewOptions.title === 'string' && previewOptions.title
        ? previewOptions.title
        : docSnapshot?.manifest?.title ?? null,
      updatedAt: typeof previewOptions.savedAt === 'string' && previewOptions.savedAt
        ? previewOptions.savedAt
        : docSnapshot?.manifest?.updatedAt ?? null,
    });
    console.info('[mind-preview-debug] saveRecentPreview resolved', {
      filePath,
      previewPath: savePreviewResult?.previewPath ?? null,
      previewUpdatedAt: savePreviewResult?.previewUpdatedAt ?? null,
      updatedAt: savePreviewResult?.updatedAt ?? null,
      title: savePreviewResult?.title ?? null,
    });
  }

  let recentPreviewTimerId: number | null = null;
  let recentPreviewToken = 0;

  function scheduleRecentPreviewPersist(
    docSnapshot: any,
    previewOptions: { filePath?: string | null; savedAt?: string | null; title?: string | null }
  ) {
    const token = ++recentPreviewToken;
    if (recentPreviewTimerId != null) {
      window.clearTimeout(recentPreviewTimerId);
      recentPreviewTimerId = null;
    }
    recentPreviewTimerId = window.setTimeout(() => {
      recentPreviewTimerId = null;
      if (token !== recentPreviewToken) return;
      void persistRecentPreview(docSnapshot, previewOptions).catch((error) => {
        console.error('[mind-preview-save]', error);
      });
    }, 350);
  }

  function notifySaveFailure(error: unknown, suppressAlert = false) {
    const message = error instanceof Error ? error.message : '保存失败';
    options.saveError.value = message;
    console.error('[mind-save]', error);
    if (!suppressAlert) window.alert(message);
  }

  function notifyRemoteBindingWarning(message: string, suppressAlert = false) {
    options.saveError.value = message;
    if (typeof window.$toast === 'function') {
      window.$toast({ title: message, type: 'warning' });
      return;
    }
    if (!suppressAlert) window.alert(message);
  }

  function isRemoteBindingInvalidError(error: unknown): error is RemoteBindingInvalidError {
    return error instanceof Error && (error as RemoteBindingInvalidError).remoteBindingInvalid === true;
  }

  function waitForMinimumDuration(startedAt: number, minimumMs: number) {
    const elapsed = Date.now() - startedAt;
    if (elapsed >= minimumMs) return Promise.resolve();
    return new Promise<void>((resolve) => {
      window.setTimeout(resolve, minimumMs - elapsed);
    });
  }

  async function saveDocumentAs(saveOptions?: SaveDocumentAsOptions) {
    const docId = options.getDocId();
    const doc = options.getDoc();
    const managedSavingState = saveOptions?.managedSavingState === true;
    if (!docId || (options.isSaving.value && !managedSavingState)) return false;
    let nextFilePath = options.getFilePath() ?? null;
    const startedAt = Date.now();
    if (!managedSavingState) {
      options.isSaving.value = true;
      options.emitSaveState(nextFilePath);
    }
    try {
      const preparedDoc = saveOptions?.skipPrepare ? saveOptions?.preparedDoc ?? toPlainDoc(doc) : await flushForSave();
      const preparedRevision =
        typeof saveOptions?.savedRevision === 'number'
          ? saveOptions.savedRevision
          : options.contentRevision.value;
      if (!preparedDoc) return false;
      const defaultPath = options.getFilePath() ?? `${getSaveAsBaseName()}.amind`;
      const result = await window.electronAPI.amind.saveAsDialog({
        docId,
        defaultPath,
      });
      if (!result) return false;
      nextFilePath = applySaveResult(result, preparedRevision);
      scheduleRecentPreviewPersist(preparedDoc, {
        filePath: nextFilePath,
        savedAt: result?.savedAt ?? null,
        title: result?.title ?? null,
      });
      return true;
    } catch (error) {
      notifySaveFailure(error);
      return false;
    } finally {
      if (!managedSavingState) {
        await waitForMinimumDuration(startedAt, 1000);
        options.isSaving.value = false;
        options.emitSaveState(nextFilePath);
      }
    }
  }

  async function saveLocalDocument(
    preparedDoc: any,
    preparedRevision: number,
    saveOptions?: SaveDocumentOptions
  ) {
    const docId = options.getDocId();
    let nextFilePath = options.getFilePath() ?? null;
    if (!docId) {
      return {
        success: false,
        filePath: nextFilePath,
        savedAt: null as string | null,
        title: null as string | null,
        previewHandled: false,
      };
    }
    // Strategy X: User-initiated manual save always prioritizes the current window content
    // without popping a blocking external-conflict modal (top HUD pill already alerts on focus).
    const preferCurrentContentOnSave = saveOptions?.suppressAlert !== true;
    let result = await window.electronAPI.amind.save({
      docId,
      forceOverwrite: preferCurrentContentOnSave,
    });
    if (result?.externalConflict) {
      if (saveOptions?.suppressAlert === true) {
        options.saveError.value = '磁盘文件已被外部修改，已中止保存';
        return {
          success: false,
          filePath: nextFilePath,
          savedAt: null as string | null,
          title: null as string | null,
          previewHandled: true,
        };
      }
      const decision = await window.electronAPI.amind.confirmExternalConflict?.({
        filePath: result.filePath ?? nextFilePath,
        missing: result.missing === true,
      });
      const action = decision?.action ?? 'cancel';
      if (action === 'reload') {
        const reloaded = await options.reloadFromDisk?.();
        return {
          success: reloaded === true,
          filePath: options.getFilePath() ?? nextFilePath,
          savedAt: null as string | null,
          title: null as string | null,
          previewHandled: true,
        };
      }
      if (action === 'saveAs') {
        const success = await saveDocumentAs({
          skipPrepare: true,
          preparedDoc,
          managedSavingState: true,
          savedRevision: preparedRevision,
        });
        return {
          success,
          filePath: options.getFilePath() ?? null,
          savedAt: typeof options.getDoc()?.manifest?.updatedAt === 'string' ? options.getDoc().manifest.updatedAt : null,
          title: typeof options.getDoc()?.manifest?.title === 'string' ? options.getDoc().manifest.title : null,
          previewHandled: success,
        };
      }
      if (action !== 'overwrite') {
        return {
          success: false,
          filePath: nextFilePath,
          savedAt: null as string | null,
          title: null as string | null,
          previewHandled: true,
        };
      }
      result = await window.electronAPI.amind.save({
        docId,
        doc: preparedDoc,
        forceOverwrite: true,
      });
    }
    if (result?.needSaveAs) {
      const success = await saveDocumentAs({
        skipPrepare: true,
        preparedDoc,
        managedSavingState: true,
        savedRevision: preparedRevision,
      });
      return {
        success,
        filePath: options.getFilePath() ?? null,
        savedAt: typeof options.getDoc()?.manifest?.updatedAt === 'string' ? options.getDoc().manifest.updatedAt : null,
        title: typeof options.getDoc()?.manifest?.title === 'string' ? options.getDoc().manifest.title : null,
        previewHandled: success,
      };
    }
    nextFilePath = applySaveResult(result, preparedRevision);
    return {
      success: true,
      filePath: nextFilePath,
      savedAt: result?.savedAt ?? null,
      title: result?.title ?? null,
      previewHandled: false,
    };
  }

  async function runSingleSave(saveOptions?: SaveDocumentOptions) {
    const docId = options.getDocId();
    if (!docId) return false;
    const remoteBinding = options.getRemoteBinding?.() ?? null;
    // 本地保存/关闭不隐式联网；仅用户明确触发上传时使用远程绑定。
    const hasRemoteTarget = !!(saveOptions?.forceRemoteSave && remoteBinding && options.saveRemoteDocument);
    const hasLocalTarget = !!options.getFilePath();
    let nextFilePath = options.getFilePath() ?? null;
    const startedAt = Date.now();
    options.isSaving.value = true;
    options.emitSaveState(nextFilePath);
    try {
      let prepared = await flushForSave();
      if (!prepared) return false;
      let preparedRevision = options.contentRevision.value;
      const hasUnsavedChanges = preparedRevision !== options.lastSavedContentRevision.value;
      const shouldForceRemoteSave = saveOptions?.forceRemoteSave === true;
      let remoteSaveError: unknown = null;
      let remoteBindingCleared = false;
      let shouldClearRemoteBindingAfterSave = false;

      if (!hasUnsavedChanges && hasRemoteTarget && !shouldForceRemoteSave) {
        if (!hasLocalTarget) {
          return true;
        }
      } else if (hasRemoteTarget && remoteBinding && options.saveRemoteDocument) {
        console.info('[mind-preview-debug] saveDocument using remote binding', {
          filePath: nextFilePath,
          remoteBinding,
        });
        try {
          const result = await options.saveRemoteDocument(remoteBinding, saveOptions);
          if (!hasLocalTarget) {
            nextFilePath = applySaveResult(result, preparedRevision);
            scheduleRecentPreviewPersist(prepared, {
              filePath: nextFilePath,
              savedAt: result?.savedAt ?? null,
              title: result?.title ?? null,
            });
            console.info('[mind-preview-debug] remote save finished', {
              filePath: nextFilePath,
              savedAt: result?.savedAt ?? null,
              title: result?.title ?? null,
            });
            return true;
          }
          console.info('[mind-preview-debug] remote save finished for dual binding', {
            filePath: nextFilePath,
            savedAt: result?.savedAt ?? null,
            title: result?.title ?? null,
          });
        } catch (error) {
          if (isRemoteBindingInvalidError(error) && options.clearRemoteBindingOnFailure) {
            shouldClearRemoteBindingAfterSave = true;
          }
          if (!hasLocalTarget) {
            if (shouldClearRemoteBindingAfterSave) {
              const message = error instanceof Error ? error.message : '原绑定远程文件已不存在，已自动解除绑定';
              notifyRemoteBindingWarning(message, saveOptions?.suppressAlert === true);
              remoteBindingCleared = await Promise.resolve(options.clearRemoteBindingOnFailure());
              return false;
            }
            notifySaveFailure(error, saveOptions?.suppressAlert === true);
            return false;
          }
          remoteSaveError = error;
          console.error('[mind-save] remote save failed, continuing local save', error);
        }
      }

      if (!hasLocalTarget) {
        const saved = await saveDocumentAs({
          skipPrepare: true,
          preparedDoc: prepared,
          managedSavingState: true,
          savedRevision: preparedRevision,
        });
        nextFilePath = options.getFilePath() ?? nextFilePath;
        return saved;
      }

      console.info('[mind-preview-debug] saveDocument using local file', {
        filePath: nextFilePath,
        docId,
        remoteBinding: hasRemoteTarget ? remoteBinding : null,
      });

      const localResult = await saveLocalDocument(prepared, preparedRevision, saveOptions);
      nextFilePath = localResult.filePath ?? nextFilePath;
      if (!localResult.success) {
        return false;
      }

      if (!localResult.previewHandled) {
        console.info('[mind-preview-debug] local save finished', {
          filePath: nextFilePath,
          savedAt: localResult.savedAt ?? null,
          title: localResult.title ?? null,
        });
        scheduleRecentPreviewPersist(prepared, {
          filePath: nextFilePath,
          savedAt: localResult.savedAt ?? null,
          title: localResult.title ?? null,
        });
      }

      if (remoteSaveError) {
        const baseMessage = remoteSaveError instanceof Error ? remoteSaveError.message : '远程保存失败';
        if (shouldClearRemoteBindingAfterSave && options.clearRemoteBindingOnFailure) {
          const warningMessage = `${baseMessage}，旧的远程绑定已自动解除，本地文件已保存`;
          notifyRemoteBindingWarning(warningMessage, saveOptions?.suppressAlert === true);
          remoteBindingCleared = await Promise.resolve(options.clearRemoteBindingOnFailure());
        }
        const message = remoteBindingCleared
          ? `${baseMessage}，旧绑定已自动解除，本地文件已保存`
          : `远程保存失败，本地文件已保存：${baseMessage}`;
        options.saveError.value = message;
        if (!remoteBindingCleared && saveOptions?.suppressAlert !== true) {
          window.alert(message);
        }
        return false;
      }

      return true;
    } catch (error) {
      notifySaveFailure(error, saveOptions?.suppressAlert === true);
      return false;
    } finally {
      if (saveOptions?.skipMinimumDuration !== true) {
        await waitForMinimumDuration(startedAt, 1000);
      }
      options.isSaving.value = false;
      options.emitSaveState(nextFilePath);
    }
  }

  async function saveDocument(saveOptions?: SaveDocumentOptions) {
    const docId = options.getDocId();
    if (!docId) return false;
    const shouldForceRemoteSave = saveOptions?.forceRemoteSave === true;
    const shouldSkipMinimumDuration = saveOptions?.skipMinimumDuration === true;
    const shouldSuppressAlert = saveOptions?.suppressAlert === true;

    if (activeSavePromise) {
      pendingSaveRequested = true;
      pendingForceRemoteSave = pendingForceRemoteSave || shouldForceRemoteSave;
      pendingSkipMinimumDuration = pendingSkipMinimumDuration || shouldSkipMinimumDuration;
      pendingSuppressAlert = pendingSuppressAlert || shouldSuppressAlert;
      return await activeSavePromise;
    }

    if (options.isSaving.value) return false;

    activeSavePromise = (async () => {
      let saved = false;
      let forceRemoteSave = shouldForceRemoteSave;
      let skipMinimumDuration = shouldSkipMinimumDuration;
      let suppressAlert = shouldSuppressAlert;
      do {
        pendingSaveRequested = false;
        pendingForceRemoteSave = false;
        pendingSkipMinimumDuration = false;
        pendingSuppressAlert = false;
        saved = await runSingleSave({ forceRemoteSave, skipMinimumDuration, suppressAlert });
        forceRemoteSave = pendingForceRemoteSave;
        skipMinimumDuration = pendingSkipMinimumDuration;
        suppressAlert = pendingSuppressAlert;
      } while (pendingSaveRequested && saved);
      return saved;
    })().finally(() => {
      activeSavePromise = null;
    });

    return await activeSavePromise;
  }

  return {
    saveDocument,
    saveDocumentAs,
  };
}
