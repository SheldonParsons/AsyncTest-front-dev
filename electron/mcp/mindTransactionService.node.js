import { randomUUID } from 'node:crypto';
import {
  addMindDocNodeLabel,
  addMindDocNodeMarker,
  cloneJson,
  collapseMindDocToLevel,
  copyMindDocSubtree,
  createMindDocNode,
  createMindDocNodes,
  deleteMindDocNode,
  moveMindDocNode,
  removeMindDocNodeLabel,
  removeMindDocNodeMarker,
  setMindDocNodeCollapsed,
  setMindDocNodeLabels,
  setMindDocNodeMarkers,
  updateMindDocNodeMetadata,
  updateMindDocNodeNote,
  updateMindDocNodeRichText,
  updateMindDocNodeStyle,
  updateMindDocNodeText,
} from './mindContentService.node.js';

const OPERATION_METHODS = {
  update_text: (doc, op) => updateMindDocNodeText(doc, op.nodeId, op.text, op),
  update_rich_text: (doc, op) => updateMindDocNodeRichText(doc, op.nodeId, op, op),
  update_style: (doc, op) => updateMindDocNodeStyle(doc, op.nodeId, op.style, op),
  update_note: (doc, op) => updateMindDocNodeNote(doc, op.nodeId, op.note, op),
  update_metadata: (doc, op) => updateMindDocNodeMetadata(doc, op.nodeId, op.metadata, op),
  set_collapsed: (doc, op) => setMindDocNodeCollapsed(doc, op.nodeId, op.collapsed, op),
  collapse_to_level: (doc, op) => collapseMindDocToLevel(doc, op),
  set_markers: (doc, op) => setMindDocNodeMarkers(doc, op.nodeId, op.markers, op),
  add_marker: (doc, op) => addMindDocNodeMarker(doc, op.nodeId, op.markerKey, op),
  remove_marker: (doc, op) => removeMindDocNodeMarker(doc, op.nodeId, op.markerKey, op),
  set_labels: (doc, op) => setMindDocNodeLabels(doc, op.nodeId, op.labels, op),
  add_label: (doc, op) => addMindDocNodeLabel(doc, op.nodeId, op.label, op),
  remove_label: (doc, op) => removeMindDocNodeLabel(doc, op.nodeId, op.label, op),
  set_root_secrecy: (doc, op) => updateMindDocNodeMetadata(doc, op.nodeId || getRootNodeId(doc, op.boardId), { secrecy: op.secrecy }, op),
  create_node: (doc, op) => createMindDocNode(doc, op.parentId, op.text, op),
  create_nodes: (doc, op) => createMindDocNodes(doc, op.parentId, op.nodes, op),
  delete_node: (doc, op) => deleteMindDocNode(doc, op.nodeId, op),
  move_node: (doc, op) => moveMindDocNode(doc, op.nodeId, op.newParentId, op.index, op),
  copy_subtree: (doc, op) => copyMindDocSubtree(doc, op.nodeId, op.newParentId, op.index, op),
  update_document_title: (doc, op) => {
    if (!doc.manifest || typeof doc.manifest !== 'object') doc.manifest = {};
    doc.manifest.title = String(op.title ?? '').trim() || '思维导图';
    return { ok: true, title: doc.manifest.title };
  },
  update_board_title: (doc, op) => {
    const board = getBoard(doc, op.boardId);
    if (!board) throw new Error(`Mind board not found: ${op.boardId || '<active>'}`);
    board.title = String(op.title ?? '').trim() || '思维导图';
    return { ok: true, boardId: board.id, title: board.title };
  },
};

const OPERATION_TYPE_ALIASES = {
  delete: 'delete_node',
  remove: 'delete_node',
  remove_node: 'delete_node',
  update: 'update_text',
  set_text: 'update_text',
  rename: 'update_text',
  rename_node: 'update_text',
  highlight_text: 'update_rich_text',
  set_rich_text: 'update_rich_text',
  rich_text: 'update_rich_text',
  set_style: 'update_style',
  set_node_style: 'update_style',
  patch_style: 'update_style',
  collapse_node: 'set_collapsed',
  expand_node: 'set_collapsed',
  set_collapse: 'set_collapsed',
  expand_to_level: 'collapse_to_level',
  set_collapse_depth: 'collapse_to_level',
  fold_to_level: 'collapse_to_level',
  set_note: 'update_note',
  create: 'create_node',
  add: 'create_node',
  add_node: 'create_node',
  add_nodes: 'create_nodes',
  create_tree: 'create_nodes',
  move: 'move_node',
  copy: 'copy_subtree',
  set_metadata: 'update_metadata',
  patch_metadata: 'update_metadata',
};

export const SUPPORTED_MIND_OPERATION_TYPES = Object.keys(OPERATION_METHODS);

export function resolveMindOperationType(rawType) {
  if (typeof rawType !== 'string') return null;
  const trimmed = rawType.trim();
  if (!trimmed) return null;
  if (OPERATION_METHODS[trimmed]) return trimmed;
  const lowered = trimmed.toLowerCase();
  if (OPERATION_METHODS[lowered]) return lowered;
  return OPERATION_TYPE_ALIASES[lowered] || null;
}

function normalizeMarkers(value) {
  if (!Array.isArray(value)) return [];
  return value.map((item) => String(item || '').trim()).filter(Boolean);
}

function getBoard(doc, boardId) {
  const targetBoardId = boardId || doc?.mind?.activeMindId || doc?.mind?.order?.[0];
  return targetBoardId ? doc?.mind?.minds?.[targetBoardId] : null;
}

function getNode(doc, nodeId, boardId) {
  return getBoard(doc, boardId)?.nodes?.[nodeId] ?? null;
}

function getRootNodeId(doc, boardId) {
  const board = getBoard(doc, boardId);
  const rootId = board?.roots?.[0]?.rootId;
  if (!rootId) throw new Error('Root node not found');
  return rootId;
}

function collectNodeState(doc) {
  const state = new Map();
  const boards = doc?.mind?.minds && typeof doc.mind.minds === 'object' ? doc.mind.minds : {};
  for (const [boardId, board] of Object.entries(boards)) {
    const nodes = board?.nodes && typeof board.nodes === 'object' ? board.nodes : {};
    for (const [nodeId, node] of Object.entries(nodes)) {
      state.set(`${boardId}:${nodeId}`, {
        boardId,
        nodeId,
        parentId: node?.parentId ?? null,
        json: JSON.stringify(node),
      });
    }
  }
  return state;
}

export function summarizeMindDocumentChanges(beforeDoc, afterDoc, maxAffectedNodeIds = 24) {
  const before = collectNodeState(beforeDoc);
  const after = collectNodeState(afterDoc);
  const created = [];
  const deleted = [];
  const updated = [];
  const moved = [];

  for (const [key, item] of after) {
    const previous = before.get(key);
    if (!previous) {
      created.push(item.nodeId);
      continue;
    }
    if (previous.parentId !== item.parentId) moved.push(item.nodeId);
    if (previous.json !== item.json) updated.push(item.nodeId);
  }
  for (const [key, item] of before) {
    if (!after.has(key)) deleted.push(item.nodeId);
  }

  const affectedNodeIds = [...new Set([...created, ...updated, ...deleted, ...moved])];
  return {
    created: created.length,
    updated: updated.length,
    deleted: deleted.length,
    moved: moved.length,
    affectedNodeIds: affectedNodeIds.slice(0, maxAffectedNodeIds),
    affectedNodeCount: affectedNodeIds.length,
    truncated: affectedNodeIds.length > maxAffectedNodeIds,
  };
}

function validateOperations(operations) {
  if (!Array.isArray(operations)) {
    const error = new Error('operations must be an array');
    error.code = 'INVALID_ARGUMENT';
    throw error;
  }
  if (!operations.length) {
    const error = new Error('operations must not be empty');
    error.code = 'INVALID_ARGUMENT';
    throw error;
  }
  if (operations.length > 5000) {
    const error = new Error('operations exceeds the maximum of 5000');
    error.code = 'TOO_MANY_OPERATIONS';
    throw error;
  }
  return operations.map((operation, index) => {
    if (!operation || typeof operation !== 'object' || Array.isArray(operation)) {
      const error = new Error(`operations[${index}] must be an object`);
      error.code = 'INVALID_ARGUMENT';
      throw error;
    }
    const resolvedType = resolveMindOperationType(operation.type);
    if (!resolvedType) {
      const error = new Error(
        `Unsupported operation type: ${operation.type}. Supported types: ${SUPPORTED_MIND_OPERATION_TYPES.join(', ')}`
      );
      error.code = 'INVALID_ARGUMENT';
      error.recoverable = true;
      error.retryAllowed = true;
      error.suggestedAction = `Use one of the supported operation types: ${SUPPORTED_MIND_OPERATION_TYPES.join(', ')}. To delete a node or branch, use type="delete_node" (with deleteSubtree=true if it has children).`;
      error.details = {
        index,
        receivedType: operation.type ?? null,
        supportedTypes: SUPPORTED_MIND_OPERATION_TYPES,
      };
      throw error;
    }
    const rawLower = typeof operation.type === 'string' ? operation.type.trim().toLowerCase() : '';
    const normalizedOp = resolvedType === operation.type ? operation : { ...operation, type: resolvedType };
    if (resolvedType === 'set_collapsed' && typeof normalizedOp.collapsed !== 'boolean') {
      if (rawLower === 'collapse_node') return { ...normalizedOp, collapsed: true };
      if (rawLower === 'expand_node') return { ...normalizedOp, collapsed: false };
    }
    return normalizedOp;
  });
}

export function buildMindDocumentTransaction({ beforeDoc, operations, transactionId, includeResults = false }) {
  const normalizedOperations = validateOperations(operations);
  const afterDoc = cloneJson(beforeDoc);
  const results = [];
  for (const operation of normalizedOperations) {
    results.push(OPERATION_METHODS[operation.type](afterDoc, operation));
  }
  if (!afterDoc.manifest || typeof afterDoc.manifest !== 'object') afterDoc.manifest = {};
  afterDoc.manifest.updatedAt = new Date().toISOString();

  return buildPreparedMindDocumentTransaction({
    beforeDoc,
    afterDoc,
    transactionId,
    appliedCount: normalizedOperations.length,
    ...(includeResults ? { results } : {}),
  });
}

export function buildPreparedMindDocumentTransaction({
  beforeDoc,
  afterDoc,
  transactionId,
  appliedCount = 1,
  results,
}) {
  const resolvedTransactionId = transactionId || `mind-tx-${randomUUID()}`;
  const changed = summarizeMindDocumentChanges(beforeDoc, afterDoc);
  return {
    transactionId: resolvedTransactionId,
    afterDoc,
    changed,
    appliedCount,
    ...(Array.isArray(results) ? { results } : {}),
  };
}
