import { getNodeLexicalState, setNodeLexicalState } from '../nodeContent';
import { cloneLexicalState, type SerializedLexicalEditorState } from '../lexicalState';
import { cloneRichText, type RichTextDocument } from '../richText';
import type { MindNodes } from './subtreeSnapshot';

type SelectionSnapshot = {
  ids: string[];
  primaryId: string | null;
};

type CommandContext = {
  getNodes: () => MindNodes | null;
  setSelection: (nodeIds: Iterable<string>, primaryId?: string | null) => void;
  getAncestorIds?: (nodeId: string) => string[];
  invalidateNodeMeasure?: (node: object | null | undefined) => void;
  applyMutation: (
    reason: string,
    options?: {
      ensureVisibleNodeId?: string | null;
      ensureVisibleNodeIds?: string[];
      invalidateSubtreeHeightNodeIds?: string[];
      reuseParentIndex?: boolean;
      reuseDescendantCounts?: boolean;
      trustExistingNodeMeasureCache?: boolean;
      useLayoutChangedNodeIds?: boolean;
    }
  ) => Promise<void> | void;
};

type UpdateNodeLexicalStateCommandOptions = {
  nodeId: string;
  beforeLexicalStateJSON: SerializedLexicalEditorState;
  afterLexicalStateJSON: SerializedLexicalEditorState;
  beforeRichText?: RichTextDocument;
  afterRichText?: RichTextDocument;
  previousSelection: SelectionSnapshot;
  nextSelection: SelectionSnapshot;
};

export function createUpdateNodeLexicalStateCommand(
  context: CommandContext,
  options: UpdateNodeLexicalStateCommandOptions
) {
  const beforeLexicalStateJSON = cloneLexicalState(options.beforeLexicalStateJSON);
  const afterLexicalStateJSON = cloneLexicalState(options.afterLexicalStateJSON);
  const beforeRichText = options.beforeRichText ? cloneRichText(options.beforeRichText) : undefined;
  const afterRichText = options.afterRichText ? cloneRichText(options.afterRichText) : undefined;

  const buildScopedMutationOptions = (node: object) => {
    context.invalidateNodeMeasure?.(node);
    const ancestors = context.getAncestorIds ? context.getAncestorIds(options.nodeId) : [];
    const canUseIncremental = Boolean(context.getAncestorIds && context.invalidateNodeMeasure);
    return {
      ensureVisibleNodeId: options.nodeId,
      ...(canUseIncremental
        ? {
            invalidateSubtreeHeightNodeIds: [options.nodeId, ...ancestors],
            reuseParentIndex: true,
            reuseDescendantCounts: true,
            trustExistingNodeMeasureCache: true,
            useLayoutChangedNodeIds: true,
          }
        : {}),
    };
  };

  return {
    name: 'UpdateNodeLexicalStateCommand',
    async do() {
      const nodes = context.getNodes();
      const targetNode = nodes?.[options.nodeId];
      if (!targetNode) return;
      setNodeLexicalState(targetNode, afterLexicalStateJSON, afterRichText);
      context.setSelection(options.nextSelection.ids, options.nextSelection.primaryId);
      await context.applyMutation('history:update-node-lexical-state', buildScopedMutationOptions(targetNode));
    },
    async undo() {
      const nodes = context.getNodes();
      const targetNode = nodes?.[options.nodeId];
      if (!targetNode) return;
      setNodeLexicalState(targetNode, beforeLexicalStateJSON, beforeRichText);
      context.setSelection(options.previousSelection.ids, options.previousSelection.primaryId);
      await context.applyMutation('history:undo-update-node-lexical-state', buildScopedMutationOptions(targetNode));
    },
    async redo() {
      const nodes = context.getNodes();
      const targetNode = nodes?.[options.nodeId];
      if (!targetNode) return;
      setNodeLexicalState(targetNode, afterLexicalStateJSON, afterRichText);
      context.setSelection(options.nextSelection.ids, options.nextSelection.primaryId);
      await context.applyMutation('history:redo-update-node-lexical-state', buildScopedMutationOptions(targetNode));
    },
  };
}

export function isLexicalStateEqual(a: SerializedLexicalEditorState, b: SerializedLexicalEditorState) {
  return JSON.stringify(getComparableState(a)) === JSON.stringify(getComparableState(b));
}

function getComparableState(state: SerializedLexicalEditorState) {
  return getNodeLexicalState({ textLexical: state });
}
