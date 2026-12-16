import {
  MAX_MIND_BOARDS,
  addMindBoardToDoc,
  deleteMindBoardFromDoc,
  duplicateMindBoardInDoc,
  ensureMultiMindDoc,
  getActiveMind,
  setActiveMindId,
} from '../actions/useDocUtils';

export type UseMindBoardsOptions = {
  getDoc: () => any;
  resetTransientBeforeBoardChange: (reason: string) => void;
  resetTransientForSwitchBoard: () => void;
  holdLocalDocWatchSuppression: () => () => void;
  clearHistory: () => void;
  applyDocumentMutation: (reason: string) => Promise<void>;
  redrawAllInternal: (reason: string, options: { restoreViewport: boolean }) => Promise<unknown>;
  emitSaveState: () => void;
  emitNodeCountState: () => void;
  syncStylePanelFromSelection: () => void;
  requestRender: () => void;
  saveDocument: () => Promise<boolean>;
};

export function useMindBoards(options: UseMindBoardsOptions) {
  async function addMindBoard(title?: string) {
    const doc = options.getDoc();
    if (!doc) return false;
    options.resetTransientBeforeBoardChange('add-mind-board');
    const releaseDocWatchSuppression = options.holdLocalDocWatchSuppression();
    const result = addMindBoardToDoc(doc, { title, maxBoards: MAX_MIND_BOARDS });
    if (!result.ok) {
      releaseDocWatchSuppression();
      if (result.reason === 'limit') {
        window.$toast?.({ title: `最多支持 ${MAX_MIND_BOARDS} 个画板（兼容 XMind 导出）`, type: 'warning' });
      }
      return false;
    }
    options.clearHistory();
    try {
      await options.applyDocumentMutation('mind-board-add');
      await options.redrawAllInternal('mind-board-add', { restoreViewport: true });
    } finally {
      releaseDocWatchSuppression();
    }
    options.emitSaveState();
    options.emitNodeCountState();
    options.syncStylePanelFromSelection();
    options.requestRender();
    return true;
  }

  async function duplicateMindBoard(boardId: string) {
    const doc = options.getDoc();
    if (!doc || !boardId) return false;
    options.resetTransientBeforeBoardChange('duplicate-mind-board');
    const releaseDocWatchSuppression = options.holdLocalDocWatchSuppression();
    const result = duplicateMindBoardInDoc(doc, boardId, { maxBoards: MAX_MIND_BOARDS });
    if (!result.ok) {
      releaseDocWatchSuppression();
      if (result.reason === 'limit') {
        window.$toast?.({ title: `最多支持 ${MAX_MIND_BOARDS} 个画板（兼容 XMind 导出）`, type: 'warning' });
      }
      return false;
    }
    options.clearHistory();
    try {
      await options.applyDocumentMutation('mind-board-duplicate');
      await options.redrawAllInternal('mind-board-duplicate', { restoreViewport: true });
    } finally {
      releaseDocWatchSuppression();
    }
    options.emitSaveState();
    options.emitNodeCountState();
    options.syncStylePanelFromSelection();
    options.requestRender();
    return true;
  }

  async function deleteMindBoard(boardId: string, deleteOptions: { skipConfirm?: boolean } = {}) {
    const doc = options.getDoc();
    if (!doc || !boardId) return false;
    ensureMultiMindDoc(doc);
    if ((doc?.mind?.order?.length ?? 0) <= 1) {
      window.$toast?.({ title: '至少保留 1 个画板', type: 'warning' });
      return false;
    }
    const board = doc?.mind?.minds?.[boardId];
    if (!board) return false;
    const nodeCount = board?.nodes && typeof board.nodes === 'object' ? Object.keys(board.nodes).length : 0;
    if (!deleteOptions.skipConfirm && nodeCount > 1) {
      const confirmed = window.confirm(
        `确定要删除画板「${board.title || '未命名画板'}」（含 ${nodeCount} 个主题）吗？删除后无法撤销。`
      );
      if (!confirmed) return false;
    }
    options.resetTransientBeforeBoardChange('delete-mind-board');
    const releaseDocWatchSuppression = options.holdLocalDocWatchSuppression();
    const result = deleteMindBoardFromDoc(doc, boardId);
    if (!result.ok) {
      releaseDocWatchSuppression();
      return false;
    }
    options.clearHistory();
    try {
      await options.applyDocumentMutation('mind-board-delete');
      await options.redrawAllInternal('mind-board-delete', { restoreViewport: true });
    } finally {
      releaseDocWatchSuppression();
    }
    options.emitSaveState();
    options.emitNodeCountState();
    options.syncStylePanelFromSelection();
    options.requestRender();
    return true;
  }

  async function switchMindBoard(boardId: string) {
    const doc = options.getDoc();
    if (!doc) return false;
    const activeBoardId = getActiveMind(doc)?.id ?? null;
    if (!boardId || boardId === activeBoardId) return true;

    options.resetTransientForSwitchBoard();

    const releaseDocWatchSuppression = options.holdLocalDocWatchSuppression();
    const switched = setActiveMindId(doc, boardId);
    if (!switched) {
      releaseDocWatchSuppression();
      return false;
    }

    options.emitSaveState();
    try {
      await options.redrawAllInternal('switch-mind-board', { restoreViewport: true });
    } finally {
      releaseDocWatchSuppression();
    }
    options.emitNodeCountState();
    options.syncStylePanelFromSelection();
    options.requestRender();
    return true;
  }

  async function renameMindBoard(boardId: string, title: string) {
    const doc = options.getDoc();
    if (!doc) return false;
    ensureMultiMindDoc(doc);
    const board = doc?.mind?.minds?.[boardId];
    const normalizedTitle = title.trim();
    if (!board || !normalizedTitle) return false;
    if (board.title === normalizedTitle) return true;
    board.title = normalizedTitle;
    await options.applyDocumentMutation('mind-board-rename');
    return await options.saveDocument();
  }

  return {
    addMindBoard,
    duplicateMindBoard,
    deleteMindBoard,
    switchMindBoard,
    renameMindBoard,
  };
}
