import {
  getNodeBoundaries,
  resolveBoundaryFillForTheme,
  type MindBoundaryMeta,
} from '@/mind/core/boundaryMeta';
import { getRegularChildIds } from '@/mind/core/summaryMeta';
import { getCollapsedNodeRightExtensionPx } from './collapseTags';
import type { WorldRect } from './geom/rect';
import type { WorldBoxes } from './geom/worldBoxes';

export type ResolvedMindBoundary = {
  hostNodeId: string;
  boundary: MindBoundaryMeta;
  rect: WorldRect;
  titlePillRect: WorldRect | null;
};

const BOUNDARY_PAD_X = 12;
const BOUNDARY_PAD_Y = 10;
const BOUNDARY_TITLE_EXTRA_TOP = 8;
const BOUNDARY_CORNER_RADIUS = 12;
const BOUNDARY_TITLE_HEIGHT = 19;
const BOUNDARY_TITLE_RADIUS = 5;
const BOUNDARY_TITLE_FONT = '500 11px -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif';

function collectVisibleSubtreeBounds(
  nodes: Record<string, any>,
  worldBoxes: WorldBoxes,
  rootId: string,
  descCache: Map<string, number>,
  outCoveredIds?: Set<string>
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
    outCoveredIds?.add(id);
    const rect = worldBoxes.get(id);
    const node = nodes[id];
    if (rect && node) {
      const rightExt = getCollapsedNodeRightExtensionPx(nodes, id, descCache);
      minX = Math.min(minX, rect.x1);
      minY = Math.min(minY, rect.y1);
      maxX = Math.max(maxX, rect.x2 + rightExt);
      maxY = Math.max(maxY, rect.y2);
    }
    if (node && !node.collapsed && Array.isArray(node.children)) {
      for (const cid of node.children) stack.push(cid);
    }
  }
  if (!Number.isFinite(minX)) return null;
  return { x1: minX, y1: minY, x2: maxX, y2: maxY };
}

function estimateTitlePillWidth(title: string): number {
  let units = 0;
  for (const ch of title) {
    units += /[\u4e00-\u9fff\u3000-\u303f\uff00-\uffef]/.test(ch) ? 11.5 : 6.8;
  }
  return Math.max(36, Math.ceil(units) + 18);
}

export function collectMindBoundaryRects(
  nodes: Record<string, any>,
  worldBoxes: WorldBoxes
): ResolvedMindBoundary[] {
  if (!nodes || !worldBoxes.size) return [];
  const entries: Array<ResolvedMindBoundary & { coveredIds: Set<string>; hasTitle: boolean }> = [];
  const descCache = new Map<string, number>();

  const buildTitlePillRect = (rect: WorldRect, title?: string): WorldRect | null => {
    const trimmed = title?.trim();
    if (!trimmed) return null;
    return {
      x1: rect.x1 + 12,
      y1: rect.y1 - BOUNDARY_TITLE_HEIGHT / 2,
      x2: rect.x1 + 12 + estimateTitlePillWidth(trimmed),
      y2: rect.y1 + BOUNDARY_TITLE_HEIGHT / 2,
    };
  };

  for (const [hostNodeId, hostNode] of Object.entries(nodes)) {
    if (!hostNode) continue;
    const boundaries = getNodeBoundaries(hostNode);
    if (!boundaries.length) continue;

    for (const boundary of boundaries) {
      let targetRootIds: string[] = [];
      if (boundary.scope === 'self') {
        if (!worldBoxes.has(hostNodeId)) continue;
        targetRootIds = [hostNodeId];
      } else {
        if (hostNode.collapsed) continue;
        const regularChildren = getRegularChildIds(hostNode);
        targetRootIds = regularChildren
          .slice(boundary.startIndex, boundary.endIndex + 1)
          .filter((cid) => worldBoxes.has(cid));
      }
      if (!targetRootIds.length) continue;

      const coveredIds = new Set<string>();
      let minX = Number.POSITIVE_INFINITY;
      let minY = Number.POSITIVE_INFINITY;
      let maxX = Number.NEGATIVE_INFINITY;
      let maxY = Number.NEGATIVE_INFINITY;
      for (const tid of targetRootIds) {
        const sub = collectVisibleSubtreeBounds(nodes, worldBoxes, tid, descCache, coveredIds);
        if (!sub) continue;
        minX = Math.min(minX, sub.x1);
        minY = Math.min(minY, sub.y1);
        maxX = Math.max(maxX, sub.x2);
        maxY = Math.max(maxY, sub.y2);
      }
      if (!Number.isFinite(minX)) continue;

      const hasTitle = Boolean(boundary.title?.trim());
      const rect: WorldRect = {
        x1: minX - BOUNDARY_PAD_X,
        y1: minY - BOUNDARY_PAD_Y - (hasTitle ? BOUNDARY_TITLE_EXTRA_TOP : 0),
        x2: maxX + BOUNDARY_PAD_X,
        y2: maxY + BOUNDARY_PAD_Y,
      };
      entries.push({
        hostNodeId,
        boundary,
        rect,
        titlePillRect: buildTitlePillRect(rect, boundary.title),
        coveredIds,
        hasTitle,
      });
    }
  }

  // Expand outer boundaries cleanly around nested inner boundaries so concentric frames and titles never collide
  entries.sort((a, b) => a.coveredIds.size - b.coveredIds.size);
  for (let i = 0; i < entries.length; i += 1) {
    const outer = entries[i];
    for (let j = 0; j < i; j += 1) {
      const inner = entries[j];
      if (!inner.coveredIds.size || inner.coveredIds.size >= outer.coveredIds.size) continue;
      let isSubset = true;
      for (const id of inner.coveredIds) {
        if (!outer.coveredIds.has(id)) {
          isSubset = false;
          break;
        }
      }
      if (!isSubset) continue;
      const innerTop = inner.titlePillRect ? inner.titlePillRect.y1 : inner.rect.y1;
      const extraTop = 12 + (outer.hasTitle ? BOUNDARY_TITLE_EXTRA_TOP : 0);
      outer.rect = {
        x1: Math.min(outer.rect.x1, inner.rect.x1 - 12),
        y1: Math.min(outer.rect.y1, innerTop - extraTop),
        x2: Math.max(outer.rect.x2, inner.rect.x2 + 12),
        y2: Math.max(outer.rect.y2, inner.rect.y2 + 12),
      };
      outer.titlePillRect = buildTitlePillRect(outer.rect, outer.boundary.title);
    }
  }

  const result: ResolvedMindBoundary[] = entries.map(({ hostNodeId, boundary, rect, titlePillRect }) => ({
    hostNodeId,
    boundary,
    rect,
    titlePillRect,
  }));

  // Draw larger outer boundaries first so nested inner boundaries render cleanly on top
  result.sort((a, b) => {
    const areaA = (a.rect.x2 - a.rect.x1) * (a.rect.y2 - a.rect.y1);
    const areaB = (b.rect.x2 - b.rect.x1) * (b.rect.y2 - b.rect.y1);
    return areaB - areaA;
  });
  return result;
}

function traceRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const safeR = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + safeR, y);
  ctx.arcTo(x + w, y, x + w, y + h, safeR);
  ctx.arcTo(x + w, y + h, x, y + h, safeR);
  ctx.arcTo(x, y + h, x, y, safeR);
  ctx.arcTo(x, y, x + w, y, safeR);
  ctx.closePath();
}

export function drawMindBoundaries(
  ctx: CanvasRenderingContext2D,
  boundaries: ResolvedMindBoundary[],
  options: {
    isDark: boolean;
    selectedBoundaryId?: string | null;
    hoverBoundaryId?: string | null;
    scale?: number;
  }
) {
  if (!boundaries.length) return;
  const invScale = 1 / Math.max(options.scale ?? 1, 0.25);

  for (const item of boundaries) {
    const { boundary, rect } = item;
    const isSelected = options.selectedBoundaryId === boundary.id;
    const isHover = options.hoverBoundaryId === boundary.id;
    const strokeColor = boundary.strokeColor || '#3b82f6';
    const fillColor = resolveBoundaryFillForTheme(boundary, options.isDark);
    const w = Math.max(1, rect.x2 - rect.x1);
    const h = Math.max(1, rect.y2 - rect.y1);

    ctx.save();
    traceRoundedRect(ctx, rect.x1, rect.y1, w, h, BOUNDARY_CORNER_RADIUS);
    ctx.fillStyle = fillColor;
    ctx.fill();

    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = (isSelected ? 2.2 : isHover ? 1.8 : 1.4) * Math.min(1.35, Math.max(0.85, invScale));
    if (boundary.borderStyle !== 'solid') {
      ctx.setLineDash([6, 4]);
    } else {
      ctx.setLineDash([]);
    }
    ctx.stroke();
    ctx.setLineDash([]);

    const titleText = boundary.title?.trim() || '';
    if (titleText) {
      ctx.font = BOUNDARY_TITLE_FONT;
      const measuredW = Math.ceil(ctx.measureText(titleText).width);
      const pillW = Math.max(32, measuredW + 14);
      const pillH = BOUNDARY_TITLE_HEIGHT;
      const px = rect.x1 + 12;
      const py = rect.y1 - pillH / 2;
      traceRoundedRect(ctx, px, py, pillW, pillH, BOUNDARY_TITLE_RADIUS);
      ctx.fillStyle = strokeColor;
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(titleText, px + pillW / 2, py + pillH / 2 + 0.5);
    }

    ctx.restore();
  }
}

export function hitTestMindBoundary(
  boundaries: ResolvedMindBoundary[],
  worldX: number,
  worldY: number,
  toleranceWorld = 8
): ResolvedMindBoundary | null {
  // Check innermost boundaries first (reverse draw order)
  for (let i = boundaries.length - 1; i >= 0; i -= 1) {
    const item = boundaries[i];
    if (item.titlePillRect) {
      const p = item.titlePillRect;
      if (
        worldX >= p.x1 - toleranceWorld &&
        worldX <= p.x2 + toleranceWorld &&
        worldY >= p.y1 - toleranceWorld &&
        worldY <= p.y2 + toleranceWorld
      ) {
        return item;
      }
    }
    const r = item.rect;
    const withinOuter =
      worldX >= r.x1 - toleranceWorld &&
      worldX <= r.x2 + toleranceWorld &&
      worldY >= r.y1 - toleranceWorld &&
      worldY <= r.y2 + toleranceWorld;
    if (!withinOuter) continue;
    const nearLeft = Math.abs(worldX - r.x1) <= toleranceWorld;
    const nearRight = Math.abs(worldX - r.x2) <= toleranceWorld;
    const nearTop = Math.abs(worldY - r.y1) <= toleranceWorld;
    const nearBottom = Math.abs(worldY - r.y2) <= toleranceWorld;
    if (nearLeft || nearRight || nearTop || nearBottom) {
      return item;
    }
  }
  return null;
}
