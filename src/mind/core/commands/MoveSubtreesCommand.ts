import type { Command } from '../history';
import type { MindNodes } from './subtreeSnapshot';
import type { SelectionSnapshot } from './BatchAddChildCommand';

export type MoveSubtreesCommandContext = {
  getNodes: () => MindNodes | null;
  setSelection: (nodeIds: Iterable<string>, primaryId?: string | null) => void;
  applyMutation: (
    reason: string,
    options?: {
      ensureVisibleNodeIds?: string[];
      invalidateSubtreeHeightNodeIds?: string[];
      touchedParentIds?: string[];
      forceFullEdgeRebuild?: boolean;
      reuseDescendantCounts?: boolean;
      trustExistingNodeMeasureCache?: boolean;
      useLayoutChangedNodeIds?: boolean;
    }
  ) => Promise<void> | void;
};

export type MoveSubtreesCommandOptions = {
  movingRootIds: string[];
  beforeChildrenByParent: Record<string, string[]>;
  afterChildrenByParent: Record<string, string[]>;
  touchedParentIds: string[];
  invalidateSubtreeHeightNodeIds: string[];
  previousSelection: SelectionSnapshot;
  nextSelection: SelectionSnapshot;
  forceFullEdgeRebuild?: boolean;
  applyDoState?: (nodes: MindNodes) => void;
  applyUndoState?: (nodes: MindNodes) => void;
};

export function createMoveSubtreesCommand(
  context: MoveSubtreesCommandContext,
  options: MoveSubtreesCommandOptions
): Command {
  const {
    movingRootIds,
    beforeChildrenByParent,
    afterChildrenByParent,
    touchedParentIds,
    invalidateSubtreeHeightNodeIds,
    previousSelection,
    nextSelection,
    forceFullEdgeRebuild = false,
    applyDoState,
    applyUndoState,
  } = options;

  function applyChildrenSnapshots(nodes: MindNodes, snapshots: Record<string, string[]>) {
    for (const [parentId, children] of Object.entries(snapshots)) {
      const parent = nodes[parentId];
      if (!parent) continue;
      parent.children = [...children];
    }
  }

  return {
    name: 'MoveSubtreesCommand',
    do: () => {
      const nodes = context.getNodes();
      if (!nodes) return;
      applyChildrenSnapshots(nodes, afterChildrenByParent);
      applyDoState?.(nodes);
      context.setSelection(nextSelection.ids, nextSelection.primaryId);
      void context.applyMutation('history:move-subtrees', {
        ensureVisibleNodeIds: movingRootIds,
        invalidateSubtreeHeightNodeIds,
        touchedParentIds,
        forceFullEdgeRebuild,
        reuseDescendantCounts: false,
        trustExistingNodeMeasureCache: false,
        useLayoutChangedNodeIds: true,
      });
    },
    undo: () => {
      const nodes = context.getNodes();
      if (!nodes) return;
      applyChildrenSnapshots(nodes, beforeChildrenByParent);
      applyUndoState?.(nodes);
      context.setSelection(previousSelection.ids, previousSelection.primaryId);
      void context.applyMutation('history:undo-move-subtrees', {
        ensureVisibleNodeIds: previousSelection.ids,
        invalidateSubtreeHeightNodeIds,
        touchedParentIds,
        forceFullEdgeRebuild,
        reuseDescendantCounts: false,
        trustExistingNodeMeasureCache: false,
        useLayoutChangedNodeIds: true,
      });
    },
    redo: () => {
      const nodes = context.getNodes();
      if (!nodes) return;
      applyChildrenSnapshots(nodes, afterChildrenByParent);
      applyDoState?.(nodes);
      context.setSelection(nextSelection.ids, nextSelection.primaryId);
      void context.applyMutation('history:redo-move-subtrees', {
        ensureVisibleNodeIds: movingRootIds,
        invalidateSubtreeHeightNodeIds,
        touchedParentIds,
        forceFullEdgeRebuild,
        reuseDescendantCounts: false,
        trustExistingNodeMeasureCache: false,
        useLayoutChangedNodeIds: true,
      });
    },
  };
}
