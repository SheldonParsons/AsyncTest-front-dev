import { getNodeSummaries, getRegularChildIds } from '@/mind/core/summaryMeta';
import type { WorldRect } from './geom/rect';
import type { WorldBoxes } from './geom/worldBoxes';
import { getNodeBodyWorldRect } from './nodeMarkers';

export type SummaryHandleKind = 'start' | 'end';

export type SummaryBracketHandleGeometry = {
  parentId: string;
  summaryId: string;
  summaryNodeId: string;
  startIndex: number;
  endIndex: number;
  braceNearX: number;
  braceStemX: number;
  topY: number;
  bottomY: number;
  midY: number;
};

function collectSubtreeBounds(
  nodes: Record<string, any>,
  worldBoxes: WorldBoxes,
  rootId: string
): WorldRect | null {
  const visited = new Set<string>();
  const stack = [rootId];
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  while (stack.length) {
    const id = stack.pop()!;
    if (!id || visited.has(id)) continue;
    visited.add(id);
    const rect = worldBoxes.get(id);
    const node = nodes[id];
    if (rect && node) {
      const body = getNodeBodyWorldRect(node, rect);
      minX = Math.min(minX, body.x1);
      minY = Math.min(minY, body.y1);
      maxX = Math.max(maxX, body.x2);
      maxY = Math.max(maxY, body.y2);
    }
    if (node && !node.collapsed && Array.isArray(node.children)) {
      for (const cid of node.children) stack.push(cid);
    }
  }
  if (!Number.isFinite(minX)) return null;
  return { x1: minX, y1: minY, x2: maxX, y2: maxY };
}

export function resolveSummaryBracketGeometryForSummaryNode(
  nodes: Record<string, any>,
  worldBoxes: WorldBoxes,
  summaryNodeId: string
): SummaryBracketHandleGeometry | null {
  const summaryRect = worldBoxes.get(summaryNodeId);
  if (!summaryRect) return null;
  for (const [parentId, parentNode] of Object.entries(nodes)) {
    const summaries = getNodeSummaries(parentNode);
    const summary = summaries.find((item) => item.summaryNodeId === summaryNodeId);
    if (!summary) continue;
    const regularChildren = getRegularChildIds(parentNode);
    const rangeChildIds = regularChildren.slice(summary.startIndex, summary.endIndex + 1);
    if (!rangeChildIds.length) return null;
    let rangeTop = Number.POSITIVE_INFINITY;
    let rangeBottom = Number.NEGATIVE_INFINITY;
    let rangeMaxX = Number.NEGATIVE_INFINITY;
    for (const childId of rangeChildIds) {
      const bounds = collectSubtreeBounds(nodes, worldBoxes, childId);
      if (!bounds) continue;
      rangeTop = Math.min(rangeTop, bounds.y1);
      rangeBottom = Math.max(rangeBottom, bounds.y2);
      rangeMaxX = Math.max(rangeMaxX, bounds.x2);
    }
    if (!Number.isFinite(rangeTop)) return null;
    const summaryBodyRect = getNodeBodyWorldRect(nodes[summaryNodeId], summaryRect);
    const braceStemX = summaryBodyRect.x1 - 16;
    const braceNearX = braceStemX - 14;
    const rangeCenterY = (rangeTop + rangeBottom) / 2;
    const baseSpan = Math.max(rangeBottom - rangeTop, Math.max(34, summaryRect.y2 - summaryRect.y1));
    const topY = rangeCenterY - baseSpan / 2;
    const bottomY = rangeCenterY + baseSpan / 2;
    return {
      parentId,
      summaryId: summary.id,
      summaryNodeId,
      startIndex: summary.startIndex,
      endIndex: summary.endIndex,
      braceNearX,
      braceStemX,
      topY,
      bottomY,
      midY: rangeCenterY,
    };
  }
  return null;
}

export function hitTestSummaryBracketHandle(
  nodes: Record<string, any>,
  worldBoxes: WorldBoxes,
  summaryNodeId: string,
  worldX: number,
  worldY: number,
  toleranceWorld: number
): { kind: SummaryHandleKind; geom: SummaryBracketHandleGeometry } | null {
  const geom = resolveSummaryBracketGeometryForSummaryNode(nodes, worldBoxes, summaryNodeId);
  if (!geom) return null;
  const distTop = Math.hypot(worldX - geom.braceNearX, worldY - geom.topY);
  if (distTop <= toleranceWorld) {
    return { kind: 'start', geom };
  }
  const distBottom = Math.hypot(worldX - geom.braceNearX, worldY - geom.bottomY);
  if (distBottom <= toleranceWorld) {
    return { kind: 'end', geom };
  }
  return null;
}

export function resolveSummaryRangeIndexForWorldY(
  nodes: Record<string, any>,
  worldBoxes: WorldBoxes,
  parentId: string,
  worldY: number
): number | null {
  const parentNode = nodes[parentId];
  if (!parentNode) return null;
  const regularChildren = getRegularChildIds(parentNode);
  if (!regularChildren.length) return null;
  let bestIndex = 0;
  let bestDistance = Number.POSITIVE_INFINITY;
  regularChildren.forEach((childId, index) => {
    const rect = worldBoxes.get(childId);
    if (!rect) return;
    const centerY = (rect.y1 + rect.y2) / 2;
    const dist = Math.abs(worldY - centerY);
    if (dist < bestDistance) {
      bestDistance = dist;
      bestIndex = index;
    }
  });
  return bestIndex;
}
