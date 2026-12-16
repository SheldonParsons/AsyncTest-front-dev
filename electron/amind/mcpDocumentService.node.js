export function removeMindRootDescendants(board, rootId) {
  const nodes = board?.nodes && typeof board.nodes === 'object' ? board.nodes : null;
  const rootNode = nodes?.[rootId];
  if (!nodes || !rootNode) return 0;

  const removedNodeIds = new Set();
  const collect = (nodeId) => {
    if (!nodeId || nodeId === rootId || removedNodeIds.has(nodeId) || !nodes[nodeId]) return;
    removedNodeIds.add(nodeId);
    const current = nodes[nodeId];
    const children = Array.isArray(current.children) ? current.children : [];
    children.forEach(collect);
    const summaries = Array.isArray(current.summaries) ? current.summaries : [];
    summaries.forEach((summary) => {
      if (typeof summary?.summaryNodeId === 'string') collect(summary.summaryNodeId);
    });
  };
  (Array.isArray(rootNode.children) ? rootNode.children : []).forEach(collect);
  (Array.isArray(rootNode.summaries) ? rootNode.summaries : []).forEach((summary) => {
    if (typeof summary?.summaryNodeId === 'string') collect(summary.summaryNodeId);
  });
  removedNodeIds.forEach((nodeId) => delete nodes[nodeId]);
  rootNode.children = [];
  if ('summaries' in rootNode) delete rootNode.summaries;
  if (Array.isArray(board.relations)) {
    board.relations = board.relations.filter(
      (rel) =>
        rel &&
        typeof rel.fromNodeId === 'string' &&
        typeof rel.toNodeId === 'string' &&
        !removedNodeIds.has(rel.fromNodeId) &&
        !removedNodeIds.has(rel.toNodeId) &&
        !!nodes[rel.fromNodeId] &&
        !!nodes[rel.toNodeId]
    );
  }
  return removedNodeIds.size;
}

