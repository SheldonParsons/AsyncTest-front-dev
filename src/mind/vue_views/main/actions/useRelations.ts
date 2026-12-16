import { ref, shallowRef } from 'vue';
import { rectIntersects, screenToWorld, type WorldRect } from '../geom/rect';
import type { WorldBoxes } from '../geom/worldBoxes';
import { getCollapsedNodeRightExtensionPx } from '../collapseTags';
import { getActiveMind } from './useDocUtils';
import type { Camera } from './useCamera';

export type MindRelationLineStyle = 'dashed' | 'solid' | 'dotted';
export type MindRelationArrowMode = 'end' | 'both' | 'none';

export type MindRelationGeom = {
  relationId: string;
  fromNodeId: string;
  toNodeId: string;
  path: Path2D;
  pathData: string;
  bbox: WorldRect;
  samplePoints: Array<{ x: number; y: number }>;
  startPoint: { x: number; y: number };
  endPoint: { x: number; y: number };
  controlPoint1: { x: number; y: number };
  controlPoint2: { x: number; y: number };
  midPoint: { x: number; y: number };
  label: string;
  lineStyle: MindRelationLineStyle;
  arrowMode: MindRelationArrowMode;
  color: string;
  hasCustomCurve: boolean;
};

type Point = { x: number; y: number };
type AnchorSide = 'left' | 'right' | 'top' | 'bottom';
type RelationObstacle = { nodeId: string; rect: WorldRect };

const ANCHOR_GAP_PX = 4;

function fmt(value: number) {
  return Number(value.toFixed(2));
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function cubicAt(p0: number, p1: number, p2: number, p3: number, t: number) {
  const oneMinusT = 1 - t;
  return (
    oneMinusT * oneMinusT * oneMinusT * p0 +
    3 * oneMinusT * oneMinusT * t * p1 +
    3 * oneMinusT * t * t * p2 +
    t * t * t * p3
  );
}

function sampleBezierPoints(
  startPoint: Point,
  controlPoint1: Point,
  controlPoint2: Point,
  endPoint: Point,
  steps = 28
) {
  const points: Point[] = [];
  for (let index = 0; index <= steps; index += 1) {
    const t = index / steps;
    points.push({
      x: cubicAt(startPoint.x, controlPoint1.x, controlPoint2.x, endPoint.x, t),
      y: cubicAt(startPoint.y, controlPoint1.y, controlPoint2.y, endPoint.y, t),
    });
  }
  return points;
}

function bboxFromPoints(points: Point[], margin = 10): WorldRect {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const point of points) {
    minX = Math.min(minX, point.x);
    minY = Math.min(minY, point.y);
    maxX = Math.max(maxX, point.x);
    maxY = Math.max(maxY, point.y);
  }
  return {
    x1: minX - margin,
    y1: minY - margin,
    x2: maxX + margin,
    y2: maxY + margin,
  };
}

function expandRect(rect: WorldRect, padding: number): WorldRect {
  return {
    x1: rect.x1 - padding,
    y1: rect.y1 - padding,
    x2: rect.x2 + padding,
    y2: rect.y2 + padding,
  };
}

function pointInRect(point: Point, rect: WorldRect) {
  return point.x >= rect.x1 && point.x <= rect.x2 && point.y >= rect.y1 && point.y <= rect.y2;
}

function orientation(a: Point, b: Point, c: Point) {
  const value = (b.y - a.y) * (c.x - b.x) - (b.x - a.x) * (c.y - b.y);
  if (Math.abs(value) < 0.0001) return 0;
  return value > 0 ? 1 : 2;
}

function onSegment(a: Point, b: Point, c: Point) {
  return (
    b.x <= Math.max(a.x, c.x) + 0.0001 &&
    b.x + 0.0001 >= Math.min(a.x, c.x) &&
    b.y <= Math.max(a.y, c.y) + 0.0001 &&
    b.y + 0.0001 >= Math.min(a.y, c.y)
  );
}

function segmentsIntersect(a1: Point, a2: Point, b1: Point, b2: Point) {
  const o1 = orientation(a1, a2, b1);
  const o2 = orientation(a1, a2, b2);
  const o3 = orientation(b1, b2, a1);
  const o4 = orientation(b1, b2, a2);
  if (o1 !== o2 && o3 !== o4) return true;
  if (o1 === 0 && onSegment(a1, b1, a2)) return true;
  if (o2 === 0 && onSegment(a1, b2, a2)) return true;
  if (o3 === 0 && onSegment(b1, a1, b2)) return true;
  if (o4 === 0 && onSegment(b1, a2, b2)) return true;
  return false;
}

function segmentIntersectsRect(startPoint: Point, endPoint: Point, rect: WorldRect) {
  if (pointInRect(startPoint, rect) || pointInRect(endPoint, rect)) return true;
  const topLeft = { x: rect.x1, y: rect.y1 };
  const topRight = { x: rect.x2, y: rect.y1 };
  const bottomLeft = { x: rect.x1, y: rect.y2 };
  const bottomRight = { x: rect.x2, y: rect.y2 };
  return (
    segmentsIntersect(startPoint, endPoint, topLeft, topRight) ||
    segmentsIntersect(startPoint, endPoint, topRight, bottomRight) ||
    segmentsIntersect(startPoint, endPoint, bottomRight, bottomLeft) ||
    segmentsIntersect(startPoint, endPoint, bottomLeft, topLeft)
  );
}

function buildCustomRelationCurve(
  startPoint: Point,
  endPoint: Point,
  cp1: Point,
  cp2: Point
) {
  const path = new Path2D();
  path.moveTo(startPoint.x, startPoint.y);
  path.bezierCurveTo(cp1.x, cp1.y, cp2.x, cp2.y, endPoint.x, endPoint.y);
  const pathData =
    `M ${fmt(startPoint.x)} ${fmt(startPoint.y)} ` +
    `C ${fmt(cp1.x)} ${fmt(cp1.y)} ${fmt(cp2.x)} ${fmt(cp2.y)} ${fmt(endPoint.x)} ${fmt(endPoint.y)}`;
  return {
    startPoint,
    endPoint,
    path,
    pathData,
    controlPoint1: cp1,
    controlPoint2: cp2,
    samplePoints: sampleBezierPoints(startPoint, cp1, cp2, endPoint),
  };
}

function resolveRelationMidPoint(startPoint: Point, cp1: Point, cp2: Point, endPoint: Point): Point {
  return {
    x: cubicAt(startPoint.x, cp1.x, cp2.x, endPoint.x, 0.5),
    y: cubicAt(startPoint.y, cp1.y, cp2.y, endPoint.y, 0.5),
  };
}

function resolveVisualNodeRect(
  rect: WorldRect,
  nodes: Record<string, any>,
  nodeId: string,
  descendantCache: Map<string, number>
): WorldRect {
  const rightExt = getCollapsedNodeRightExtensionPx(nodes, nodeId, descendantCache);
  if (rightExt <= 0) return rect;
  return {
    x1: rect.x1,
    y1: rect.y1,
    x2: rect.x2 + rightExt,
    y2: rect.y2,
  };
}

function getFaceAnchor(rect: WorldRect, side: AnchorSide): { point: Point; normal: Point } {
  const cx = (rect.x1 + rect.x2) / 2;
  const cy = (rect.y1 + rect.y2) / 2;
  switch (side) {
    case 'right':
      return { point: { x: rect.x2 + ANCHOR_GAP_PX, y: cy }, normal: { x: 1, y: 0 } };
    case 'left':
      return { point: { x: rect.x1 - ANCHOR_GAP_PX, y: cy }, normal: { x: -1, y: 0 } };
    case 'top':
      return { point: { x: cx, y: rect.y1 - ANCHOR_GAP_PX }, normal: { x: 0, y: -1 } };
    case 'bottom':
      return { point: { x: cx, y: rect.y2 + ANCHOR_GAP_PX }, normal: { x: 0, y: 1 } };
  }
}

function collectRelationObstacles(
  worldBoxes: WorldBoxes,
  nodes: Record<string, any>,
  excludeNodeIds: Set<string>,
  descendantCache: Map<string, number>
) {
  const obstacles: RelationObstacle[] = [];
  for (const [nodeId, rect] of worldBoxes.entries()) {
    if (excludeNodeIds.has(nodeId)) continue;
    const node = nodes[nodeId];
    if (!node) continue;
    obstacles.push({
      nodeId,
      rect: resolveVisualNodeRect(rect, nodes, nodeId, descendantCache),
    });
  }
  return obstacles;
}

function countCurveObstacleHits(
  samplePoints: Point[],
  obstacles: RelationObstacle[],
  probeBbox: WorldRect,
  padding = 10
): number {
  let hits = 0;
  for (const obstacle of obstacles) {
    const expanded = expandRect(obstacle.rect, padding);
    if (!rectIntersects(expanded, probeBbox)) continue;
    for (let index = 1; index < samplePoints.length; index += 1) {
      if (
        pointInRect(samplePoints[index - 1], expanded) ||
        pointInRect(samplePoints[index], expanded) ||
        segmentIntersectsRect(samplePoints[index - 1], samplePoints[index], expanded)
      ) {
        hits += 1;
        break;
      }
    }
  }
  return hits;
}

/**
 * XMind-style organic relation routing:
 * 1. Same-column / vertically stacked nodes -> graceful outward C-arc on the right (or left),
 *    never crushed into a narrow vertical gap between stacked siblings.
 * 2. Same-row nodes -> graceful top (or bottom) arch clearing horizontal branch lines.
 * 3. Diagonal nodes -> strictly face-normal-aligned sweeping 90° arch or smooth S-curve,
 *    always entering/exiting perpendicular to node borders so arrowheads never kink.
 */
function buildSmartRelationCurve(
  fromRect: WorldRect,
  toRect: WorldRect,
  obstacles: RelationObstacle[]
) {
  const fromCx = (fromRect.x1 + fromRect.x2) / 2;
  const fromCy = (fromRect.y1 + fromRect.y2) / 2;
  const toCx = (toRect.x1 + toRect.x2) / 2;
  const toCy = (toRect.y1 + toRect.y2) / 2;
  const centerDx = toCx - fromCx;
  const centerDy = toCy - fromCy;

  const horizontalOverlap = Math.min(fromRect.x2, toRect.x2) - Math.max(fromRect.x1, toRect.x1);
  const verticalOverlap = Math.min(fromRect.y2, toRect.y2) - Math.max(fromRect.y1, toRect.y1);

  // Case 1: Vertically stacked / horizontally overlapping nodes (e.g. siblings in a column)
  if (horizontalOverlap > -28) {
    const yMin = Math.min(fromRect.y1, toRect.y1) - 8;
    const yMax = Math.max(fromRect.y2, toRect.y2) + 8;
    const bandObstacles = obstacles.filter((o) => o.rect.y2 >= yMin && o.rect.y1 <= yMax);
    const bulge = clamp(Math.abs(toCy - fromCy) * 0.34, 52, 130);

    // Right outward C-arc
    const rStart = getFaceAnchor(fromRect, 'right').point;
    const rEnd = getFaceAnchor(toRect, 'right').point;
    const rightBaseX = Math.max(rStart.x, rEnd.x);
    const rightObstacleMaxX = bandObstacles.reduce(
      (max, o) => (o.rect.x2 > Math.min(fromRect.x2, toRect.x2) - 4 && o.rect.x1 < rightBaseX + 260 ? Math.max(max, o.rect.x2) : max),
      rightBaseX
    );
    const rightArcX = rightObstacleMaxX + bulge;
    const rightCurve = buildCustomRelationCurve(
      rStart,
      rEnd,
      { x: rightArcX, y: rStart.y },
      { x: rightArcX, y: rEnd.y }
    );
    const rightDetour = rightArcX - Math.min(rStart.x, rEnd.x);

    // Left outward C-arc
    const lStart = getFaceAnchor(fromRect, 'left').point;
    const lEnd = getFaceAnchor(toRect, 'left').point;
    const leftBaseX = Math.min(lStart.x, lEnd.x);
    const leftObstacleMinX = bandObstacles.reduce(
      (min, o) => (o.rect.x1 < Math.max(fromRect.x1, toRect.x1) + 4 && o.rect.x2 > leftBaseX - 260 ? Math.min(min, o.rect.x1) : min),
      leftBaseX
    );
    const leftArcX = leftObstacleMinX - bulge;
    const leftCurve = buildCustomRelationCurve(
      lStart,
      lEnd,
      { x: leftArcX, y: lStart.y },
      { x: leftArcX, y: lEnd.y }
    );
    const leftDetour = Math.max(lStart.x, lEnd.x) - leftArcX;

    // Prefer right side in right-expanding mind maps unless right side is heavily obstructed
    return rightDetour <= leftDetour + 140 ? rightCurve : leftCurve;
  }

  // Case 2: Same-row / vertically overlapping nodes (e.g. parent <-> child or same horizontal line)
  if (verticalOverlap > -18) {
    const xMin = Math.min(fromRect.x1, toRect.x1) - 8;
    const xMax = Math.max(fromRect.x2, toRect.x2) + 8;
    const bandObstacles = obstacles.filter((o) => o.rect.x2 >= xMin && o.rect.x1 <= xMax);
    const bulge = clamp(Math.abs(toCx - fromCx) * 0.24, 46, 130);

    const tStart = getFaceAnchor(fromRect, 'top').point;
    const tEnd = getFaceAnchor(toRect, 'top').point;
    const topBaseY = Math.min(tStart.y, tEnd.y);
    const topObstacleMinY = bandObstacles.reduce(
      (min, o) => (o.rect.y1 < Math.max(fromRect.y1, toRect.y1) + 4 && o.rect.y2 > topBaseY - 220 ? Math.min(min, o.rect.y1) : min),
      topBaseY
    );
    const topArcY = topObstacleMinY - bulge;
    const topCurve = buildCustomRelationCurve(
      tStart,
      tEnd,
      { x: tStart.x, y: topArcY },
      { x: tEnd.x, y: topArcY }
    );
    const topDetour = Math.max(tStart.y, tEnd.y) - topArcY;

    const bStart = getFaceAnchor(fromRect, 'bottom').point;
    const bEnd = getFaceAnchor(toRect, 'bottom').point;
    const bottomBaseY = Math.max(bStart.y, bEnd.y);
    const bottomObstacleMaxY = bandObstacles.reduce(
      (max, o) => (o.rect.y2 > Math.min(fromRect.y2, toRect.y2) - 4 && o.rect.y1 < bottomBaseY + 220 ? Math.max(max, o.rect.y2) : max),
      bottomBaseY
    );
    const bottomArcY = bottomObstacleMaxY + bulge;
    const bottomCurve = buildCustomRelationCurve(
      bStart,
      bEnd,
      { x: bStart.x, y: bottomArcY },
      { x: bEnd.x, y: bottomArcY }
    );
    const bottomDetour = bottomArcY - Math.min(bStart.y, bEnd.y);

    const topHits = countCurveObstacleHits(
      topCurve.samplePoints,
      obstacles,
      bboxFromPoints([tStart, topCurve.controlPoint1, topCurve.controlPoint2, tEnd, ...topCurve.samplePoints], 6),
      6
    );
    const bottomHits = countCurveObstacleHits(
      bottomCurve.samplePoints,
      obstacles,
      bboxFromPoints([bStart, bottomCurve.controlPoint1, bottomCurve.controlPoint2, bEnd, ...bottomCurve.samplePoints], 6),
      6
    );

    if (topHits > 0 && bottomHits > 0) {
      // Sandwiched row: use a graceful shallow arch near the facing corners to avoid stacked neighbors
      const goingRightRow = toCx >= fromCx;
      const shallowStart = {
        x: goingRightRow ? fromRect.x2 - Math.min(22, (fromRect.x2 - fromRect.x1) * 0.25) : fromRect.x1 + Math.min(22, (fromRect.x2 - fromRect.x1) * 0.25),
        y: fromRect.y1 - ANCHOR_GAP_PX,
      };
      const shallowEnd = {
        x: goingRightRow ? toRect.x1 + Math.min(22, (toRect.x2 - toRect.x1) * 0.25) : toRect.x2 - Math.min(22, (toRect.x2 - toRect.x1) * 0.25),
        y: toRect.y1 - ANCHOR_GAP_PX,
      };
      const shallowArcY = Math.min(shallowStart.y, shallowEnd.y) - 34;
      const shallowTop = buildCustomRelationCurve(
        shallowStart,
        shallowEnd,
        { x: shallowStart.x, y: shallowArcY },
        { x: shallowEnd.x, y: shallowArcY }
      );
      const shallowHits = countCurveObstacleHits(
        shallowTop.samplePoints,
        obstacles,
        bboxFromPoints([shallowStart, shallowTop.controlPoint1, shallowTop.controlPoint2, shallowEnd, ...shallowTop.samplePoints], 4),
        4
      );
      if (shallowHits < Math.min(topHits, bottomHits)) {
        return shallowTop;
      }
    }

    const topScore = topHits * 200 + topDetour;
    const bottomScore = bottomHits * 200 + bottomDetour + 20;
    return topScore <= bottomScore ? topCurve : bottomCurve;
  }

  // Case 3: Diagonal nodes — build clean face-normal candidate curves and pick cleanest one
  const goingRight = centerDx >= 0;
  const goingDown = centerDy >= 0;
  const horizStartSide: AnchorSide = goingRight ? 'right' : 'left';
  const horizEndSide: AnchorSide = goingRight ? 'left' : 'right';
  const vertStartSide: AnchorSide = goingDown ? 'bottom' : 'top';
  const vertEndSide: AnchorSide = goingDown ? 'top' : 'bottom';

  // Candidate A: 90° smooth architectural arch (vertical exit -> horizontal entry)
  const buildSweep = (sSide: AnchorSide, eSide: AnchorSide) => {
    const s = getFaceAnchor(fromRect, sSide);
    const e = getFaceAnchor(toRect, eSide);
    const spanX = Math.max(36, Math.abs(e.point.x - s.point.x));
    const spanY = Math.max(36, Math.abs(e.point.y - s.point.y));
    const cp1 = {
      x: s.point.x + s.normal.x * spanX * 0.62,
      y: s.point.y + s.normal.y * spanY * 0.62,
    };
    const cp2 = {
      x: e.point.x + e.normal.x * spanX * 0.62,
      y: e.point.y + e.normal.y * spanY * 0.62,
    };
    return buildCustomRelationCurve(s.point, e.point, cp1, cp2);
  };

  // Candidate B: Smooth horizontal S-curve (right -> left or left -> right)
  const buildSmoothHorizontalS = () => {
    const s = getFaceAnchor(fromRect, horizStartSide);
    const e = getFaceAnchor(toRect, horizEndSide);
    const handleX = clamp(Math.abs(e.point.x - s.point.x) * 0.48, 44, 150);
    return buildCustomRelationCurve(
      s.point,
      e.point,
      { x: s.point.x + s.normal.x * handleX, y: s.point.y },
      { x: e.point.x + e.normal.x * handleX, y: e.point.y }
    );
  };

  const isSteep = Math.abs(centerDy) > Math.abs(centerDx) * 0.8;
  const candidates = isSteep
    ? [
        buildSweep(vertStartSide, horizEndSide),
        buildSweep(horizStartSide, vertEndSide),
        buildSmoothHorizontalS(),
      ]
    : [
        buildSmoothHorizontalS(),
        buildSweep(horizStartSide, vertEndSide),
        buildSweep(vertStartSide, horizEndSide),
      ];

  let bestCandidate = candidates[0];
  let bestScore = Number.POSITIVE_INFINITY;
  for (let i = 0; i < candidates.length; i += 1) {
    const cand = candidates[i];
    const bbox = bboxFromPoints([cand.startPoint, cand.controlPoint1, cand.controlPoint2, cand.endPoint, ...cand.samplePoints], 8);
    const hits = countCurveObstacleHits(cand.samplePoints, obstacles, bbox, 8);
    const score = hits * 100 + i * 5;
    if (score < bestScore) {
      bestScore = score;
      bestCandidate = cand;
    }
    if (hits === 0 && i === 0) break;
  }

  return bestCandidate;
}

function pointToSegmentDistance(point: Point, startPoint: Point, endPoint: Point) {
  const dx = endPoint.x - startPoint.x;
  const dy = endPoint.y - startPoint.y;
  if (!dx && !dy) {
    return Math.hypot(point.x - startPoint.x, point.y - startPoint.y);
  }
  const t = Math.max(
    0,
    Math.min(1, ((point.x - startPoint.x) * dx + (point.y - startPoint.y) * dy) / (dx * dx + dy * dy))
  );
  const projectionX = startPoint.x + dx * t;
  const projectionY = startPoint.y + dy * t;
  return Math.hypot(point.x - projectionX, point.y - projectionY);
}

export function buildRelationDraftPreview(
  worldBoxes: WorldBoxes,
  nodes: Record<string, any>,
  fromNodeId: string,
  cursorWorldPoint: Point,
  targetNodeId?: string | null
) {
  const fromRect = worldBoxes.get(fromNodeId);
  if (!fromRect || !nodes[fromNodeId]) return null;
  const descCache = new Map<string, number>();
  const visualFrom = resolveVisualNodeRect(fromRect, nodes, fromNodeId, descCache);
  const targetRect = targetNodeId && nodes[targetNodeId] ? worldBoxes.get(targetNodeId) : null;
  const obstacles = collectRelationObstacles(
    worldBoxes,
    nodes,
    new Set([fromNodeId, ...(targetNodeId ? [targetNodeId] : [])]),
    descCache
  );
  if (targetRect && targetNodeId) {
    const visualTo = resolveVisualNodeRect(targetRect, nodes, targetNodeId, descCache);
    return buildSmartRelationCurve(visualFrom, visualTo, obstacles);
  }
  const fromCx = (visualFrom.x1 + visualFrom.x2) / 2;
  const fromCy = (visualFrom.y1 + visualFrom.y2) / 2;
  const dx = cursorWorldPoint.x - fromCx;
  const dy = cursorWorldPoint.y - fromCy;
  const startSide: AnchorSide =
    Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 'right' : 'left') : (dy >= 0 ? 'bottom' : 'top');
  const start = getFaceAnchor(visualFrom, startSide);
  const dist = Math.hypot(cursorWorldPoint.x - start.point.x, cursorWorldPoint.y - start.point.y);
  const handle = clamp(dist * 0.38, 28, 130);
  const cp1 = {
    x: start.point.x + start.normal.x * handle,
    y: start.point.y + start.normal.y * handle,
  };
  const cp2 = {
    x: cursorWorldPoint.x - (cursorWorldPoint.x - start.point.x) * 0.25,
    y: cursorWorldPoint.y - (cursorWorldPoint.y - start.point.y) * 0.25,
  };
  return buildCustomRelationCurve(start.point, cursorWorldPoint, cp1, cp2);
}

export function useRelations() {
  const relationGeoms = shallowRef<Map<string, MindRelationGeom>>(new Map());
  const relationCacheVersion = ref(0);
  let lastRelationGeomSignature = '';

  function rebuildRelationCache(doc: any, worldBoxes: WorldBoxes) {
    const activeMind = getActiveMind(doc);
    const relations = Array.isArray(activeMind?.relations) ? activeMind.relations : [];
    if (!relations.length) {
      if (relationGeoms.value.size > 0 || lastRelationGeomSignature !== '') {
        relationGeoms.value = new Map();
        lastRelationGeomSignature = '';
        relationCacheVersion.value += 1;
      }
      return;
    }
    const nodes = activeMind?.nodes || {};
    const nextGeoms = new Map<string, MindRelationGeom>();
    const signatureParts: string[] = [];
    const descCache = new Map<string, number>();
    const obstacles = collectRelationObstacles(worldBoxes, nodes, new Set(), descCache);

    relations.forEach((relation: any) => {
      const relationId =
        typeof relation?.id === 'string' && relation.id.trim() ? relation.id.trim() : null;
      const fromNodeId =
        typeof relation?.fromNodeId === 'string' && relation.fromNodeId.trim() ? relation.fromNodeId.trim() : null;
      const toNodeId =
        typeof relation?.toNodeId === 'string' && relation.toNodeId.trim() ? relation.toNodeId.trim() : null;
      if (!relationId || !fromNodeId || !toNodeId || fromNodeId === toNodeId) return;
      const fromRect = worldBoxes.get(fromNodeId);
      const toRect = worldBoxes.get(toNodeId);
      const fromNode = nodes[fromNodeId];
      const toNode = nodes[toNodeId];
      if (!fromRect || !toRect || !fromNode || !toNode) return;

      const visualFrom = resolveVisualNodeRect(fromRect, nodes, fromNodeId, descCache);
      const visualTo = resolveVisualNodeRect(toRect, nodes, toNodeId, descCache);
      const autoCurve = buildSmartRelationCurve(
        visualFrom,
        visualTo,
        obstacles.filter((item) => item.nodeId !== fromNodeId && item.nodeId !== toNodeId)
      );
      const startPoint = autoCurve.startPoint;
      const endPoint = autoCurve.endPoint;

      const hasCp1 =
        relation?.cp1Offset &&
        Number.isFinite(relation.cp1Offset.dx) &&
        Number.isFinite(relation.cp1Offset.dy);
      const hasCp2 =
        relation?.cp2Offset &&
        Number.isFinite(relation.cp2Offset.dx) &&
        Number.isFinite(relation.cp2Offset.dy);
      const hasCustomCurve = !!(hasCp1 || hasCp2);

      const curve = hasCustomCurve
        ? buildCustomRelationCurve(
            startPoint,
            endPoint,
            hasCp1
              ? { x: startPoint.x + relation.cp1Offset.dx, y: startPoint.y + relation.cp1Offset.dy }
              : autoCurve.controlPoint1,
            hasCp2
              ? { x: endPoint.x + relation.cp2Offset.dx, y: endPoint.y + relation.cp2Offset.dy }
              : autoCurve.controlPoint2
          )
        : autoCurve;

      const midPoint = resolveRelationMidPoint(startPoint, curve.controlPoint1, curve.controlPoint2, endPoint);
      const label = typeof relation?.label === 'string' ? relation.label.trim() : '';
      const lineStyle: MindRelationLineStyle =
        relation?.lineStyle === 'solid' || relation?.lineStyle === 'dotted' ? relation.lineStyle : 'dashed';
      const arrowMode: MindRelationArrowMode =
        relation?.arrowMode === 'both' || relation?.arrowMode === 'none' ? relation.arrowMode : 'end';
      const color =
        typeof relation?.color === 'string' && relation.color.trim() ? relation.color.trim() : '#4f46e5';
      const bbox = bboxFromPoints(
        [startPoint, curve.controlPoint1, curve.controlPoint2, endPoint, midPoint, ...curve.samplePoints],
        label ? 44 : 14
      );
      nextGeoms.set(relationId, {
        relationId,
        fromNodeId,
        toNodeId,
        path: curve.path,
        pathData: curve.pathData,
        bbox,
        samplePoints: curve.samplePoints,
        startPoint,
        endPoint,
        controlPoint1: curve.controlPoint1,
        controlPoint2: curve.controlPoint2,
        midPoint,
        label,
        lineStyle,
        arrowMode,
        color,
        hasCustomCurve,
      });
      signatureParts.push(`${relationId}|${fromNodeId}|${toNodeId}|${curve.pathData}|${label}|${lineStyle}|${arrowMode}|${color}`);
    });

    const nextSignature = signatureParts.join('||');
    if (nextSignature === lastRelationGeomSignature && nextGeoms.size === relationGeoms.value.size) return;
    lastRelationGeomSignature = nextSignature;
    relationGeoms.value = nextGeoms;
    relationCacheVersion.value += 1;
  }

  function queryVisibleRelationGeoms(viewRect: WorldRect) {
    const result: MindRelationGeom[] = [];
    for (const geom of relationGeoms.value.values()) {
      if (rectIntersects(geom.bbox, viewRect)) result.push(geom);
    }
    return result;
  }

  function hitTestRelation(screenX: number, screenY: number, camera: Camera, tolerancePx = 8) {
    const worldPoint = screenToWorld(camera, screenX, screenY);
    const toleranceWorld = tolerancePx / Math.max(camera.scale, 0.0001);
    const probeRect: WorldRect = {
      x1: worldPoint.x - toleranceWorld,
      y1: worldPoint.y - toleranceWorld,
      x2: worldPoint.x + toleranceWorld,
      y2: worldPoint.y + toleranceWorld,
    };
    let bestHit: { relationId: string; distance: number } | null = null;
    for (const geom of queryVisibleRelationGeoms(probeRect)) {
      let minDistance = Number.POSITIVE_INFINITY;
      for (let index = 1; index < geom.samplePoints.length; index += 1) {
        minDistance = Math.min(
          minDistance,
          pointToSegmentDistance(worldPoint, geom.samplePoints[index - 1], geom.samplePoints[index])
        );
        if (minDistance <= toleranceWorld) break;
      }
      if (geom.label) {
        const halfW = Math.max(24, geom.label.length * 6.5 + 14);
        const halfH = 14;
        if (
          Math.abs(worldPoint.x - geom.midPoint.x) <= halfW &&
          Math.abs(worldPoint.y - geom.midPoint.y) <= halfH
        ) {
          minDistance = 0;
        }
      }
      if (minDistance > toleranceWorld) continue;
      if (!bestHit || minDistance < bestHit.distance) {
        bestHit = { relationId: geom.relationId, distance: minDistance };
      }
    }
    return bestHit?.relationId ?? null;
  }

  function hitTestRelationControlHandle(
    screenX: number,
    screenY: number,
    camera: Camera,
    relationId: string | null | undefined,
    tolerancePx = 10
  ): 'cp1' | 'cp2' | null {
    if (!relationId) return null;
    const geom = relationGeoms.value.get(relationId);
    if (!geom) return null;
    const worldPoint = screenToWorld(camera, screenX, screenY);
    const tol = tolerancePx / Math.max(camera.scale, 0.0001);
    if (Math.hypot(worldPoint.x - geom.controlPoint1.x, worldPoint.y - geom.controlPoint1.y) <= tol) {
      return 'cp1';
    }
    if (Math.hypot(worldPoint.x - geom.controlPoint2.x, worldPoint.y - geom.controlPoint2.y) <= tol) {
      return 'cp2';
    }
    return null;
  }

  return {
    relationGeoms,
    relationCacheVersion,
    rebuildRelationCache,
    queryVisibleRelationGeoms,
    hitTestRelation,
    hitTestRelationControlHandle,
  };
}
