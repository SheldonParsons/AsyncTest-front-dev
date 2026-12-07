import type { Command } from '@/mind/core/history';
import {
  applyMindDocumentPatch,
  buildMindDocumentPatch,
  getMindDocumentPatchMutationOptions,
  includeMindDocumentPatchAncestorInvalidations,
  resolveVisibleFocusNodeId,
  type MindDocumentPatch,
} from '@/mind/mcp/documentPatch';

export type MindTransactionChangeSummary = {
  created: number;
  updated: number;
  deleted: number;
  moved: number;
  affectedNodeIds: string[];
  affectedNodeCount: number;
  truncated: boolean;
};

export type MindTransactionCommit = {
  transactionId: string;
  expectedRevision?: string | null;
  afterDoc?: any;
  patch?: MindDocumentPatch;
  changed: MindTransactionChangeSummary;
};

type MindTransactionCommandContext = {
  getCurrentDoc: () => any;
  getMutableDoc: () => any;
  getActiveBoardId: () => string | null;
  bumpRevision: () => void;
  applyMutation: (reason: string, options?: Record<string, unknown>) => Promise<void>;
};

function clonePlain<T>(value: T): T {
  return JSON.parse(JSON.stringify(value));
}

function getFocusNodeIds(changed: MindTransactionChangeSummary): string[] {
  return changed.affectedNodeIds.slice(0, 12);
}

export function createMindTransactionCommand(
  commit: MindTransactionCommit,
  context: MindTransactionCommandContext
): Command {
  const patch = commit.patch ?? buildMindDocumentPatch(
    clonePlain(context.getCurrentDoc()),
    clonePlain(commit.afterDoc)
  );

  const apply = (direction: 'before' | 'after', reason: string) => {
    applyMindDocumentPatch(context.getMutableDoc(), patch, direction);
    context.bumpRevision();
    const activeBoardId = context.getActiveBoardId();
    const mutationOptions = includeMindDocumentPatchAncestorInvalidations(
      context.getMutableDoc(),
      getMindDocumentPatchMutationOptions(patch, direction, activeBoardId),
      activeBoardId
    );
    const fallbackFocusIds = [...new Set(
      getFocusNodeIds(commit.changed)
        .map((id) => resolveVisibleFocusNodeId(context.getMutableDoc(), id, activeBoardId))
        .filter((id): id is string => !!id)
    )];
    void context.applyMutation(reason, {
      ...mutationOptions,
      forceFullEdgeRebuild: true,
      useLayoutChangedNodeIds: true,
      ensureVisibleNodeIds: mutationOptions.ensureVisibleNodeIds.length
        ? mutationOptions.ensureVisibleNodeIds
        : fallbackFocusIds,
    });
  };

  return {
    name: `McpTransactionCommand:${commit.transactionId}`,
    do: () => apply('after', 'mcp:transaction-commit'),
    undo: () => apply('before', 'mcp:undo-transaction'),
    redo: () => apply('after', 'mcp:redo-transaction'),
  };
}
