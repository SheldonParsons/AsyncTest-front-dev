import { ref } from 'vue';
import { getNodeSecrecy } from '@/mind/core/nodeContent';
import { getInlineFont } from '@/mind/core/richText';
import { collectSubtreeNodeIds } from '@/mind/core/commands/subtreeSnapshot';
import {
  getNodeBoundaries,
  setNodeBoundaries,
  type MindBoundaryMeta,
} from '@/mind/core/boundaryMeta';
import {
  getNodeSummaries,
  getRegularChildIds,
  setNodeSummaries,
  type MindSummaryMeta,
} from '@/mind/core/summaryMeta';
import { ensureMindRoots, ensureMultiMindDoc, getActiveMind, toPlainDoc } from './actions/useDocUtils';
import { useEdges } from './actions/useEdges';
import { useLayout, type Box, type LayoutBounds } from './actions/useLayout';
import { getNodeImageWorldRect } from './imageInteraction';
import {
  getNodeBodyWorldRect,
  getNodeMarkerRowStartX,
  getNodeMarkerRowWorldRect,
  resolveNodeMarkers,
  NODE_MARKER_ICON_SIZE_PX,
  NODE_MARKER_STEP_PX,
} from './nodeMarkers';
import { getMindNodeDefaultVisualStyle, resolveMindSummaryVisualColors } from './nodeStyles';
import { resolveSummaryBracketGeometryForSummaryNode } from './summaryHandles';
import {
  drawCanvasBackgroundPattern,
  getMindCanvasTheme,
  resolveMindCanvasPattern,
} from './colorSchemes';
import { drawRootSecrecyBadge, getRootSecrecyBadgeWorldRect } from './rootSecrecyBadge';
import { drawNodeAccessories } from './nodeAccessories';
import { collectMindBoundaryRects, drawMindBoundaries } from './nodeBoundaries';
import { drawNodeLabels } from './nodeLabels';
import {
  getNodeTextStyle,
  measureNodeVisualLayout,
  NODE_DEFAULT_FONT_FAMILY,
  NODE_DEFAULT_FONT_SIZE,
  NODE_TEXT_INSET_X,
} from './textLayout';
import { boxToRect, type WorldRect } from './geom/rect';

function drawSummaryBracketsForExport(
  ctx: CanvasRenderingContext2D,
  doc: any,
  nodes: Record<string, any>,
  worldBoxes: Map<string, WorldRect>,
  lineWidth: number
) {
  ctx.save();
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const parentNode of Object.values(nodes)) {
    if (!parentNode || parentNode.collapsed) continue;
    for (const summary of getNodeSummaries(parentNode)) {
      const sGeom = resolveSummaryBracketGeometryForSummaryNode(nodes, worldBoxes, summary.summaryNodeId);
      const summaryRect = worldBoxes.get(summary.summaryNodeId);
      if (!sGeom || !summaryRect) continue;
      const summaryBodyRect = getNodeBodyWorldRect(nodes[summary.summaryNodeId], summaryRect);
      const tipX = summaryBodyRect.x1 - 4;
      const baseSpan = sGeom.bottomY - sGeom.topY;
      const halfSpan = Math.max(12, baseSpan / 2);
      const capR = Math.min(11, halfSpan * 0.42);
      const tipR = Math.min(11, halfSpan * 0.42);
      const midY = (sGeom.topY + sGeom.bottomY) / 2;
      const tipPullX = sGeom.braceStemX + (tipX - sGeom.braceStemX) * 0.48;
      const summaryColors = resolveMindSummaryVisualColors(doc, summary.summaryNodeId);
      ctx.strokeStyle = summaryColors.bracketColor;
      ctx.beginPath();
      ctx.moveTo(sGeom.braceNearX, sGeom.topY);
      ctx.bezierCurveTo(sGeom.braceStemX, sGeom.topY, sGeom.braceStemX, sGeom.topY + capR * 0.35, sGeom.braceStemX, sGeom.topY + capR);
      ctx.lineTo(sGeom.braceStemX, midY - tipR);
      ctx.bezierCurveTo(sGeom.braceStemX, midY - tipR * 0.25, tipPullX, midY, tipX, midY);
      ctx.bezierCurveTo(tipPullX, midY, sGeom.braceStemX, midY + tipR * 0.25, sGeom.braceStemX, midY + tipR);
      ctx.lineTo(sGeom.braceStemX, sGeom.bottomY - capR);
      ctx.bezierCurveTo(sGeom.braceStemX, sGeom.bottomY - capR * 0.35, sGeom.braceStemX, sGeom.bottomY, sGeom.braceNearX, sGeom.bottomY);
      ctx.stroke();
    }
  }
  ctx.restore();
}

const PREVIEW_WIDTH = 360;
const PREVIEW_HEIGHT = 202;
const PREVIEW_DPR = 2;
const PREVIEW_PADDING = 20;
const PREVIEW_BACKGROUND = '#ffffff';
const NODE_CORNER_RADIUS = 10;
const MIN_PREVIEW_SCALE = 0.04;
const MAX_PREVIEW_SCALE = 2.5;
const HD_DEFAULT_PADDING = 48;
const HD_DEFAULT_DPR = 2;
const HD_MAX_EDGE_PX = 8192;
const HD_MAX_AREA_PX = 48_000_000;

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function rectWidth(rect: WorldRect) {
  return rect.x2 - rect.x1;
}

function rectHeight(rect: WorldRect) {
  return rect.y2 - rect.y1;
}

function getNodeCornerRadius(rect: WorldRect) {
  return Math.min(NODE_CORNER_RADIUS, rectWidth(rect) / 2, rectHeight(rect) / 2);
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  rect: WorldRect,
  radius: number,
  fillStyle: string,
  strokeStyle: string,
  lineWidth: number
) {
  const width = rectWidth(rect);
  const height = rectHeight(rect);
  const safeRadius = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(rect.x1 + safeRadius, rect.y1);
  ctx.arcTo(rect.x2, rect.y1, rect.x2, rect.y2, safeRadius);
  ctx.arcTo(rect.x2, rect.y2, rect.x1, rect.y2, safeRadius);
  ctx.arcTo(rect.x1, rect.y2, rect.x1, rect.y1, safeRadius);
  ctx.arcTo(rect.x1, rect.y1, rect.x2, rect.y1, safeRadius);
  ctx.closePath();
  if (fillStyle && fillStyle !== 'rgba(0, 0, 0, 0)') {
    ctx.fillStyle = fillStyle;
    ctx.fill();
  }
  if (strokeStyle && strokeStyle !== 'rgba(0, 0, 0, 0)' && lineWidth > 0) {
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

function buildWorldBoxesForPreview(layoutLocal: Map<string, Box>) {
  const worldBoxes = new Map<string, WorldRect>();
  for (const [nodeId, box] of layoutLocal.entries()) {
    worldBoxes.set(nodeId, boxToRect(box));
  }
  return worldBoxes;
}

function mergeBounds(current: LayoutBounds | null, rect: WorldRect): LayoutBounds {
  const minX = current ? Math.min(current.minX, rect.x1) : rect.x1;
  const minY = current ? Math.min(current.minY, rect.y1) : rect.y1;
  const maxX = current ? Math.max(current.maxX, rect.x2) : rect.x2;
  const maxY = current ? Math.max(current.maxY, rect.y2) : rect.y2;
  return {
    minX,
    minY,
    maxX,
    maxY,
    width: maxX - minX,
    height: maxY - minY,
    centerX: (minX + maxX) / 2,
    centerY: (minY + maxY) / 2,
  };
}

function computePreviewBounds(worldBoxes: Map<string, WorldRect>, extraBBoxes: WorldRect[]) {
  let bounds: LayoutBounds | null = null;
  for (const rect of worldBoxes.values()) {
    bounds = mergeBounds(bounds, rect);
  }
  for (const rect of extraBBoxes) {
    bounds = mergeBounds(bounds, rect);
  }
  return bounds;
}

function computePreviewCamera(bounds: LayoutBounds) {
  const availableWidth = Math.max(1, PREVIEW_WIDTH - PREVIEW_PADDING * 2);
  const availableHeight = Math.max(1, PREVIEW_HEIGHT - PREVIEW_PADDING * 2);
  const scale = clamp(
    Math.min(
      availableWidth / Math.max(bounds.width, 1),
      availableHeight / Math.max(bounds.height, 1)
    ),
    MIN_PREVIEW_SCALE,
    MAX_PREVIEW_SCALE
  );
  const tx = PREVIEW_PADDING + (availableWidth - bounds.width * scale) / 2 - bounds.minX * scale;
  const ty = PREVIEW_PADDING + (availableHeight - bounds.height * scale) / 2 - bounds.minY * scale;
  return { scale, tx, ty };
}

async function loadImage(src: string) {
  return await new Promise<HTMLImageElement | null>((resolve) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = src;
  });
}

async function loadPreviewImages(doc: any) {
  const nodes = getActiveMind(doc)?.nodes ?? {};
  const nodeSrcs = Object.values(nodes)
    .map((node: any) => node?.image?.src)
    .filter((src): src is string => typeof src === 'string' && src.length > 0);
  const markerSrcs = Object.values(nodes).flatMap((node: any) =>
    resolveNodeMarkers(node).map((m) => m.src)
  );
  const sources = Array.from(new Set([...nodeSrcs, ...markerSrcs]));
  const imageEntries = await Promise.all(
    sources.map(async (src) => [src, await loadImage(src)] as const)
  );
  return new Map(imageEntries.filter((entry): entry is readonly [string, HTMLImageElement] => !!entry[1]));
}

async function exportCanvasToPngBytes(canvas: HTMLCanvasElement) {
  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob((value) => resolve(value), 'image/png');
  });
  if (!blob) return null;
  return new Uint8Array(await blob.arrayBuffer());
}

export async function exportMindPreviewPng(doc: any) {
  if (typeof document === 'undefined' || !getActiveMind(doc)?.nodes) return null;
  if (document.fonts?.ready) {
    await document.fonts.ready.catch(() => {});
  }
  ensureMindRoots(doc);

  const canvas = document.createElement('canvas');
  canvas.width = PREVIEW_WIDTH * PREVIEW_DPR;
  canvas.height = PREVIEW_HEIGHT * PREVIEW_DPR;
  canvas.style.width = `${PREVIEW_WIDTH}px`;
  canvas.style.height = `${PREVIEW_HEIGHT}px`;

  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const canvasRef = ref<HTMLCanvasElement | null>(canvas);
  const { layoutLocal, rebuildLayout } = useLayout({ doc }, canvasRef);
  rebuildLayout();
  if (!layoutLocal.size) return null;

  const worldBoxes = buildWorldBoxesForPreview(layoutLocal);
  const activeMind = getActiveMind(doc);
  const activeNodes = activeMind?.nodes ?? {};
  const rootNodeIds = new Set<string>(
    (activeMind?.roots ?? [])
      .map((root: any) => root?.rootId)
      .filter((id: unknown): id is string => typeof id === 'string' && id.length > 0)
  );
  const { parentEdgeGeoms, rebuildEdgeCache } = useEdges();
  rebuildEdgeCache(doc, worldBoxes);
  const markerBBoxes = Array.from(worldBoxes.entries())
    .map(([nodeId, rect]) => getNodeMarkerRowWorldRect(activeNodes[nodeId], rect))
    .filter((rect): rect is WorldRect => !!rect);
  const secrecyBadgeBBoxes = Array.from(rootNodeIds)
    .map((rootId) => {
      const rect = worldBoxes.get(rootId);
      const node = activeNodes[rootId];
      if (!rect || !node) return null;
      return getRootSecrecyBadgeWorldRect(ctx, getNodeBodyWorldRect(node, rect), getNodeSecrecy(node));
    })
    .filter((rect): rect is WorldRect => !!rect);
  const boundaryItems = collectMindBoundaryRects(activeNodes, worldBoxes);
  const boundaryBBoxes = boundaryItems.map((item) => item.rect);
  const bounds = computePreviewBounds(
    worldBoxes,
    [...parentEdgeGeoms.value.map((geom) => geom.bbox), ...markerBBoxes, ...secrecyBadgeBBoxes, ...boundaryBBoxes]
  );
  if (!bounds) return null;

  const imageMap = await loadPreviewImages(doc);
  const { scale, tx, ty } = computePreviewCamera(bounds);

  const previewTheme = getMindCanvasTheme(doc);
  ctx.setTransform(PREVIEW_DPR, 0, 0, PREVIEW_DPR, 0, 0);
  ctx.clearRect(0, 0, PREVIEW_WIDTH, PREVIEW_HEIGHT);
  ctx.fillStyle = previewTheme.canvasBg;
  ctx.fillRect(0, 0, PREVIEW_WIDTH, PREVIEW_HEIGHT);

  ctx.save();
  ctx.translate(tx, ty);
  ctx.scale(scale, scale);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (boundaryItems.length) {
    drawMindBoundaries(ctx, boundaryItems, { isDark: previewTheme.isDark });
  }

  for (const geom of parentEdgeGeoms.value) {
    const childIds = Array.from(geom.childBranchPaths.keys());
    const firstChildVisual = childIds[0] ? getMindNodeDefaultVisualStyle(doc, childIds[0]) : null;
    const parentVisual = getMindNodeDefaultVisualStyle(doc, geom.parentId);
    const trunkStroke = firstChildVisual?.stroke || parentVisual?.stroke || previewTheme.edgeDefaultColor;
    if (geom.trunkPath) {
      ctx.strokeStyle = trunkStroke;
      ctx.lineWidth = 1.4 / Math.max(scale, 0.0001);
      ctx.stroke(geom.trunkPath);
    }
    for (const [childId, branchPath] of geom.childBranchPaths.entries()) {
      const childVisual = getMindNodeDefaultVisualStyle(doc, childId);
      const strokeColor = childVisual?.stroke || trunkStroke;
      const taperedPath = geom.taperedBranchPaths?.get(childId);
      if (taperedPath) {
        ctx.fillStyle = strokeColor;
        ctx.fill(taperedPath);
      } else {
        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = 1.4 / Math.max(scale, 0.0001);
        ctx.stroke(branchPath);
      }
    }
  }

  const nodes = getActiveMind(doc)?.nodes ?? {};
  drawSummaryBracketsForExport(ctx, doc, nodes, worldBoxes, 1.7 / Math.max(scale, 0.0001));
  const textCache = new Map();
  for (const [nodeId, rect] of worldBoxes.entries()) {
    const node = nodes[nodeId];
    if (!node) continue;
    const bodyRect = getNodeBodyWorldRect(node, rect);
    const visual = getMindNodeDefaultVisualStyle(doc, nodeId);
    const fill = visual.fillPreset === 'none' ? 'rgba(0, 0, 0, 0)' : visual.fill;
    const stroke = visual.borderPreset === 'none' ? 'rgba(0, 0, 0, 0)' : visual.stroke;
    const lineWidth = visual.borderPreset === 'none' ? 0 : 1.2 / Math.max(scale, 0.0001);

    if (visual.borderPreset === 'rough-dashed') {
      ctx.save();
      ctx.setLineDash([6 / Math.max(scale, 0.0001), 5 / Math.max(scale, 0.0001)]);
      drawRoundedRect(ctx, bodyRect, getNodeCornerRadius(bodyRect), fill, stroke, lineWidth);
      ctx.restore();
    } else {
      drawRoundedRect(ctx, bodyRect, getNodeCornerRadius(bodyRect), fill, stroke, lineWidth);
    }

    const visualLayout = measureNodeVisualLayout(ctx, node, textCache, { doc, nodeId, collapseEmptyText: true });
    const markerIW = visualLayout.markerInlineWidth;
    const accessoryIW = visualLayout.accessoryInlineWidth;

    if (visualLayout.image?.src) {
      const loadedImage = imageMap.get(visualLayout.image.src);
      const contentRect = markerIW > 0 || accessoryIW > 0
        ? { x1: bodyRect.x1 + markerIW, y1: bodyRect.y1, x2: bodyRect.x2 - accessoryIW, y2: bodyRect.y2 }
        : bodyRect;
      const imageRect = loadedImage
        ? getNodeImageWorldRect(contentRect, {
            w: visualLayout.image.width,
            h: visualLayout.image.height,
          })
        : null;
      if (loadedImage && imageRect) {
        ctx.drawImage(loadedImage, imageRect.x, imageRect.y, imageRect.width, imageRect.height);
      }
    }

    // Draw inline markers inside the left edge of the body, vertically centered.
    const resolvedMarkers = resolveNodeMarkers(node);
    if (resolvedMarkers.length) {
      const bodyH = bodyRect.y2 - bodyRect.y1;
      const startX = getNodeMarkerRowStartX(node, bodyRect);
      const markerY = bodyRect.y1 + (bodyH - NODE_MARKER_ICON_SIZE_PX) / 2;
      for (let i = resolvedMarkers.length - 1; i >= 0; i--) {
        const mImg = imageMap.get(resolvedMarkers[i].src);
        if (mImg) {
          const mx = startX + i * NODE_MARKER_STEP_PX;
          ctx.drawImage(mImg, mx, markerY, NODE_MARKER_ICON_SIZE_PX, NODE_MARKER_ICON_SIZE_PX);
        }
      }
    }

    const textStyle = getNodeTextStyle(node, { doc, nodeId });
    const textRegionWidth = rectWidth(bodyRect) - NODE_TEXT_INSET_X * 2 - markerIW - accessoryIW;
    const textLeftX = bodyRect.x1 + NODE_TEXT_INSET_X + markerIW;
    let lineY = bodyRect.y1 + visualLayout.textGeometry.textGlyphTop;
    ctx.textBaseline = 'top';
    for (const line of visualLayout.textLayout.richLines) {
      const effectiveAlign = line.align ?? textStyle.textAlign;
      const baseX =
        effectiveAlign === 'center'
          ? textLeftX + Math.max(0, (textRegionWidth - line.width) / 2)
          : effectiveAlign === 'right'
            ? bodyRect.x2 - NODE_TEXT_INSET_X - accessoryIW - line.width
            : textLeftX;
      let cursorX = baseX;
      for (const segment of line.segments) {
        ctx.font =
          segment.font ||
          getInlineFont(
            segment.marks,
            NODE_DEFAULT_FONT_FAMILY,
            NODE_DEFAULT_FONT_SIZE,
            textStyle.fontWeight,
            textStyle.fontStyle
          );
        ctx.fillStyle = segment.color || textStyle.color;
        ctx.fillText(segment.text.includes('\t') ? segment.text.replace(/\t/g, '    ') : segment.text, cursorX, lineY);
        cursorX += segment.width;
      }
      lineY += line.height;
    }

    drawNodeAccessories(ctx, node, bodyRect);
    drawNodeLabels(ctx, node, bodyRect, previewTheme.isDark);
    if (rootNodeIds.has(nodeId)) {
      drawRootSecrecyBadge(ctx, bodyRect, getNodeSecrecy(node));
    }
  }

  ctx.restore();
  return await exportCanvasToPngBytes(canvas);
}

export function buildBranchSubtreeDoc(sourceDoc: any, rootNodeId: string) {
  const plain = toPlainDoc(sourceDoc);
  const activeBoardId = plain?.mind?.activeMindId;
  const activeBoard = activeBoardId ? plain?.mind?.minds?.[activeBoardId] : null;
  if (!activeBoard?.nodes?.[rootNodeId]) return null;

  const collectedIds = new Set<string>();
  const visit = (nodeId: string) => {
    if (!nodeId || collectedIds.has(nodeId)) return;
    const node = activeBoard.nodes[nodeId];
    if (!node) return;
    collectedIds.add(nodeId);
    const children = Array.isArray(node.children) ? node.children : [];
    for (const childId of children) visit(childId);
    const summaries = Array.isArray(node.summaries) ? node.summaries : [];
    for (const summary of summaries) {
      if (typeof summary?.summaryNodeId === 'string') visit(summary.summaryNodeId);
    }
  };
  visit(rootNodeId);

  const subNodes: Record<string, any> = {};
  for (const id of collectedIds) {
    subNodes[id] = activeBoard.nodes[id];
  }
  const sourceLayout = activeBoard.roots?.[0]?.layout ?? { direction: 'right', hGap: 30, vGap: 10 };
  const subRelations = Array.isArray(activeBoard.relations)
    ? activeBoard.relations.filter(
        (rel: any) =>
          typeof rel?.fromNodeId === 'string' &&
          typeof rel?.toNodeId === 'string' &&
          rel.fromNodeId !== rel.toNodeId &&
          collectedIds.has(rel.fromNodeId) &&
          collectedIds.has(rel.toNodeId)
      )
    : [];

  plain.mind = {
    version: 1,
    activeMindId: 'branch-export',
    order: ['branch-export'],
    minds: {
      'branch-export': {
        id: 'branch-export',
        title: activeBoard.title || '分支',
        roots: [
          {
            rootId: rootNodeId,
            pos: { x: 200, y: 140 },
            layout: { ...sourceLayout },
            rootKind: 'main',
          },
        ],
        nodes: subNodes,
        relations: subRelations,
        view: { viewport: {} },
      },
    },
  };
  return plain;
}

export function buildFilteredSearchExportDoc(
  sourceDoc: any,
  resultNodeIds: string[],
  exportTitle: string
) {
  if (!sourceDoc) return null;
  const exportDoc = toPlainDoc(sourceDoc);
  ensureMultiMindDoc(exportDoc);
  const activeMind = getActiveMind(exportDoc);
  if (!activeMind) return null;
  const nodes = activeMind.nodes as Record<string, any> | null | undefined;
  if (!nodes) return null;

  const rawRoots = Array.isArray(activeMind.roots) ? activeMind.roots : [];
  const reachableNodeIds = new Set<string>();
  const parentIndex = new Map<string, string>();
  const visitReachable = (nodeId: string) => {
    if (!nodeId || reachableNodeIds.has(nodeId)) return;
    const node = nodes[nodeId];
    if (!node) return;
    reachableNodeIds.add(nodeId);
    const regularChildren = getRegularChildIds(node);
    for (const childId of regularChildren) {
      if (!childId || !nodes[childId] || reachableNodeIds.has(childId)) continue;
      parentIndex.set(childId, nodeId);
      visitReachable(childId);
    }
    for (const summary of getNodeSummaries(node)) {
      if (summary.endIndex >= regularChildren.length) continue;
      const summaryNodeId = summary.summaryNodeId;
      if (!summaryNodeId || !nodes[summaryNodeId] || reachableNodeIds.has(summaryNodeId)) continue;
      parentIndex.set(summaryNodeId, nodeId);
      visitReachable(summaryNodeId);
    }
  };
  for (const root of rawRoots) {
    if (typeof root?.rootId === 'string' && nodes[root.rootId]) {
      visitReachable(root.rootId);
    }
  }

  const includedNodeIds = new Set<string>();
  for (const nodeId of resultNodeIds) {
    if (typeof nodeId !== 'string' || !reachableNodeIds.has(nodeId)) continue;
    let cursor: string | undefined = nodeId;
    while (cursor) {
      includedNodeIds.add(cursor);
      cursor = parentIndex.get(cursor);
    }
    for (const descendantId of collectSubtreeNodeIds(nodes, nodeId)) {
      if (reachableNodeIds.has(descendantId)) includedNodeIds.add(descendantId);
    }
  }

  const rootId = typeof rawRoots[0]?.rootId === 'string' ? rawRoots[0].rootId : null;
  if (rootId && reachableNodeIds.has(rootId)) includedNodeIds.add(rootId);
  if (!includedNodeIds.size || (rootId && !includedNodeIds.has(rootId))) return null;

  // Fixed-point closure for summaries:
  // 1) If a parent retains >=1 child inside a summary's range, keep the summary subtree too.
  // 2) If a summary node (or its descendant) itself matched search, retain its covered children so the summary range stays valid.
  let changed = true;
  while (changed) {
    changed = false;
    const snapshotIds = Array.from(includedNodeIds);
    for (const nodeId of snapshotIds) {
      const node = nodes[nodeId];
      if (!node) continue;
      const origChildren = getRegularChildIds(node);
      for (const summary of getNodeSummaries(node)) {
        if (!reachableNodeIds.has(summary.summaryNodeId)) continue;
        if (summary.endIndex >= origChildren.length) continue;
        const coveredChildIds = origChildren.slice(summary.startIndex, summary.endIndex + 1);
        const hasKeptCoveredChild = coveredChildIds.some((cid) => includedNodeIds.has(cid));
        const hasSummaryNode = includedNodeIds.has(summary.summaryNodeId);

        if (hasKeptCoveredChild && !hasSummaryNode) {
          for (const subId of collectSubtreeNodeIds(nodes, summary.summaryNodeId)) {
            if (reachableNodeIds.has(subId) && !includedNodeIds.has(subId)) {
              includedNodeIds.add(subId);
              changed = true;
            }
          }
        } else if (hasSummaryNode && !hasKeptCoveredChild) {
          for (const cid of coveredChildIds) {
            if (reachableNodeIds.has(cid) && !includedNodeIds.has(cid)) {
              includedNodeIds.add(cid);
              changed = true;
            }
          }
        }
      }
    }
  }

  const nextNodes: Record<string, any> = {};
  for (const nodeId of includedNodeIds) {
    const node = nodes[nodeId];
    if (!node) continue;
    const clonedNode = JSON.parse(JSON.stringify(node));
    const origChildren = getRegularChildIds(node);
    const keptChildren: string[] = [];
    const origToNewChildIdx = new Map<number, number>();
    origChildren.forEach((childId, origIdx) => {
      if (includedNodeIds.has(childId) && reachableNodeIds.has(childId)) {
        origToNewChildIdx.set(origIdx, keptChildren.length);
        keptChildren.push(childId);
      }
    });
    clonedNode.children = keptChildren;

    // Remap summaries against kept children and drop dangling/empty summaries.
    const origSummaries = getNodeSummaries(node);
    const nextSummaries: MindSummaryMeta[] = [];
    for (const summary of origSummaries) {
      if (!includedNodeIds.has(summary.summaryNodeId) || !reachableNodeIds.has(summary.summaryNodeId)) continue;
      let minNew = Infinity;
      let maxNew = -1;
      for (let i = summary.startIndex; i <= summary.endIndex; i += 1) {
        const mapped = origToNewChildIdx.get(i);
        if (mapped !== undefined) {
          if (mapped < minNew) minNew = mapped;
          if (mapped > maxNew) maxNew = mapped;
        }
      }
      if (minNew <= maxNew && maxNew < keptChildren.length) {
        nextSummaries.push({
          ...summary,
          startIndex: minNew,
          endIndex: maxNew,
        });
      }
    }
    setNodeSummaries(clonedNode, nextSummaries);

    // Remap range boundaries against kept children; keep self boundaries intact.
    const origBoundaries = getNodeBoundaries(node);
    if (origBoundaries.length) {
      const nextBoundaries: MindBoundaryMeta[] = [];
      for (const boundary of origBoundaries) {
        if (boundary.scope === 'self') {
          nextBoundaries.push({ ...boundary });
          continue;
        }
        let minNew = Infinity;
        let maxNew = -1;
        for (let i = boundary.startIndex; i <= boundary.endIndex; i += 1) {
          const mapped = origToNewChildIdx.get(i);
          if (mapped !== undefined) {
            if (mapped < minNew) minNew = mapped;
            if (mapped > maxNew) maxNew = mapped;
          }
        }
        if (minNew <= maxNew && maxNew < keptChildren.length) {
          nextBoundaries.push({
            ...boundary,
            startIndex: minNew,
            endIndex: maxNew,
          });
        }
      }
      setNodeBoundaries(clonedNode, nextBoundaries);
    }
    if (keptChildren.length !== origChildren.length && clonedNode?.xmindMeta?.retained?.boundaries) {
      delete clonedNode.xmindMeta.retained.boundaries;
    }

    nextNodes[nodeId] = clonedNode;
  }
  if (rootId && !nextNodes[rootId]) return null;

  const nextRoots = rawRoots.filter((root: any) => typeof root?.rootId === 'string' && !!nextNodes[root.rootId]);
  if (!nextRoots.length) return null;

  // Final reachability guard: guarantee zero unreachable/orphan nodes and valid tree references.
  const finalVisited = new Set<string>();
  const walkFinal = (nodeId: string) => {
    if (!nodeId || finalVisited.has(nodeId)) return;
    const node = nextNodes[nodeId];
    if (!node) return;
    finalVisited.add(nodeId);
    for (const childId of getRegularChildIds(node)) walkFinal(childId);
    for (const summary of getNodeSummaries(node)) walkFinal(summary.summaryNodeId);
  };
  for (const root of nextRoots) walkFinal(root.rootId);
  for (const nodeId of Object.keys(nextNodes)) {
    if (!finalVisited.has(nodeId)) delete nextNodes[nodeId];
  }
  if (rootId && !nextNodes[rootId]) return null;

  activeMind.nodes = nextNodes;
  activeMind.title = exportTitle;
  activeMind.roots = nextRoots;
  activeMind.relations = Array.isArray(activeMind.relations)
    ? activeMind.relations.filter(
        (rel: any) =>
          typeof rel?.fromNodeId === 'string' &&
          typeof rel?.toNodeId === 'string' &&
          rel.fromNodeId !== rel.toNodeId &&
          !!nextNodes[rel.fromNodeId] &&
          !!nextNodes[rel.toNodeId]
      )
    : [];
  activeMind.view = {
    ...(activeMind.view ?? {}),
    viewport: {},
  };
  const activeMindId = typeof activeMind.id === 'string' && activeMind.id ? activeMind.id : 'mind-1';
  exportDoc.mind = {
    ...(exportDoc.mind ?? {}),
    activeMindId,
    order: [activeMindId],
    minds: {
      [activeMindId]: activeMind,
    },
  };
  exportDoc.manifest = {
    ...(exportDoc.manifest ?? {}),
    title: exportTitle,
  };
  return exportDoc;
}

export async function exportMindHighResPng(
  sourceDoc: any,
  options: {
    rootNodeId?: string | null;
    dpr?: number;
    padding?: number;
    background?: string;
  } = {}
): Promise<{ bytes: Uint8Array; width: number; height: number; dpr: number } | null> {
  if (typeof document === 'undefined' || !getActiveMind(sourceDoc)?.nodes) return null;
  if (document.fonts?.ready) {
    await document.fonts.ready.catch(() => {});
  }

  const targetDoc = options.rootNodeId
    ? buildBranchSubtreeDoc(sourceDoc, options.rootNodeId)
    : toPlainDoc(sourceDoc);
  if (!targetDoc) return null;
  ensureMindRoots(targetDoc);

  const measureCanvas = document.createElement('canvas');
  measureCanvas.width = 16;
  measureCanvas.height = 16;
  const measureCanvasRef = ref<HTMLCanvasElement | null>(measureCanvas);
  const { layoutLocal, rebuildLayout } = useLayout({ doc: targetDoc }, measureCanvasRef);
  rebuildLayout();
  if (!layoutLocal.size) return null;

  const worldBoxes = buildWorldBoxesForPreview(layoutLocal);
  const activeMind = getActiveMind(targetDoc);
  const activeNodes = activeMind?.nodes ?? {};
  const rootNodeIds = new Set<string>(
    (activeMind?.roots ?? [])
      .map((root: any) => root?.rootId)
      .filter((id: unknown): id is string => typeof id === 'string' && id.length > 0)
  );
  const measureCtx = measureCanvas.getContext('2d');
  const { parentEdgeGeoms, rebuildEdgeCache } = useEdges();
  rebuildEdgeCache(targetDoc, worldBoxes);
  const markerBBoxes = Array.from(worldBoxes.entries())
    .map(([nodeId, rect]) => getNodeMarkerRowWorldRect(activeNodes[nodeId], rect))
    .filter((rect): rect is WorldRect => !!rect);
  const secrecyBadgeBBoxes = measureCtx
    ? Array.from(rootNodeIds)
        .map((rootId) => {
          const rect = worldBoxes.get(rootId);
          const node = activeNodes[rootId];
          if (!rect || !node) return null;
          return getRootSecrecyBadgeWorldRect(measureCtx, getNodeBodyWorldRect(node, rect), getNodeSecrecy(node));
        })
        .filter((rect): rect is WorldRect => !!rect)
    : [];
  const boundaryItems = collectMindBoundaryRects(activeNodes, worldBoxes);
  const boundaryBBoxes = boundaryItems.map((item) => item.rect);
  const bounds = computePreviewBounds(
    worldBoxes,
    [...parentEdgeGeoms.value.map((geom) => geom.bbox), ...markerBBoxes, ...secrecyBadgeBBoxes, ...boundaryBBoxes]
  );
  if (!bounds) return null;

  const padding = Math.max(16, options.padding ?? HD_DEFAULT_PADDING);
  const cssWidth = Math.max(64, Math.ceil(bounds.width + padding * 2));
  const cssHeight = Math.max(64, Math.ceil(bounds.height + padding * 2));
  const requestedDpr = Math.max(1, Math.min(3, options.dpr ?? HD_DEFAULT_DPR));
  const edgeDprCap = Math.min(HD_MAX_EDGE_PX / cssWidth, HD_MAX_EDGE_PX / cssHeight);
  const areaDprCap = Math.sqrt(HD_MAX_AREA_PX / (cssWidth * cssHeight));
  const effectiveScale = Math.max(0.05, Math.min(requestedDpr, edgeDprCap, areaDprCap));

  const pixelWidth = Math.min(HD_MAX_EDGE_PX, Math.max(1, Math.round(cssWidth * effectiveScale)));
  const pixelHeight = Math.min(HD_MAX_EDGE_PX, Math.max(1, Math.round(cssHeight * effectiveScale)));

  const canvas = document.createElement('canvas');
  canvas.width = pixelWidth;
  canvas.height = pixelHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const imageMap = await loadPreviewImages(targetDoc);

  const hdTheme = getMindCanvasTheme(targetDoc);
  const hdPattern = resolveMindCanvasPattern(targetDoc);
  ctx.setTransform(effectiveScale, 0, 0, effectiveScale, 0, 0);
  ctx.clearRect(0, 0, cssWidth, cssHeight);
  ctx.fillStyle = options.background ?? hdTheme.canvasBg;
  ctx.fillRect(0, 0, cssWidth, cssHeight);

  const tx = padding - bounds.minX;
  const ty = padding - bounds.minY;

  ctx.save();
  ctx.translate(tx, ty);
  if (hdPattern !== 'none') {
    drawCanvasBackgroundPattern(
      ctx,
      { x1: -tx, y1: -ty, x2: cssWidth - tx, y2: cssHeight - ty },
      1,
      hdPattern,
      hdTheme.canvasPatternColor
    );
  }
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (boundaryItems.length) {
    drawMindBoundaries(ctx, boundaryItems, { isDark: hdTheme.isDark });
  }

  // Draw colorful branch edges matching live canvas visuals
  for (const geom of parentEdgeGeoms.value) {
    const childIds = Array.from(geom.childBranchPaths.keys());
    const firstChildVisual = childIds[0] ? getMindNodeDefaultVisualStyle(targetDoc, childIds[0]) : null;
    const parentVisual = getMindNodeDefaultVisualStyle(targetDoc, geom.parentId);
    const trunkStroke = firstChildVisual?.stroke || parentVisual?.stroke || hdTheme.edgeDefaultColor;
    if (geom.trunkPath) {
      ctx.strokeStyle = trunkStroke;
      ctx.lineWidth = 1.6;
      ctx.stroke(geom.trunkPath);
    }
    for (const [childId, branchPath] of geom.childBranchPaths.entries()) {
      const childVisual = getMindNodeDefaultVisualStyle(targetDoc, childId);
      const strokeColor = childVisual?.stroke || trunkStroke;
      const taperedPath = geom.taperedBranchPaths?.get(childId);
      if (taperedPath) {
        ctx.fillStyle = strokeColor;
        ctx.fill(taperedPath);
      } else {
        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = 1.6;
        ctx.stroke(branchPath);
      }
    }
  }

  drawSummaryBracketsForExport(ctx, targetDoc, activeNodes, worldBoxes, 1.7);

  const textCache = new Map();
  for (const [nodeId, rect] of worldBoxes.entries()) {
    const node = activeNodes[nodeId];
    if (!node) continue;
    const bodyRect = getNodeBodyWorldRect(node, rect);
    const visual = getMindNodeDefaultVisualStyle(targetDoc, nodeId);
    const fill = visual.fillPreset === 'none' ? 'rgba(0, 0, 0, 0)' : visual.fill;
    const stroke = visual.borderPreset === 'none' ? 'rgba(0, 0, 0, 0)' : visual.stroke;
    const lineWidth = visual.borderPreset === 'none' ? 0 : 1.4;

    if (visual.borderPreset === 'rough-dashed') {
      ctx.save();
      ctx.setLineDash([6, 5]);
      drawRoundedRect(ctx, bodyRect, getNodeCornerRadius(bodyRect), fill, stroke, lineWidth);
      ctx.restore();
    } else {
      drawRoundedRect(ctx, bodyRect, getNodeCornerRadius(bodyRect), fill, stroke, lineWidth);
    }

    const visualLayout = measureNodeVisualLayout(ctx, node, textCache, { doc: targetDoc, nodeId, collapseEmptyText: true });
    const markerIW = visualLayout.markerInlineWidth;
    const accessoryIW = visualLayout.accessoryInlineWidth;

    if (visualLayout.image?.src) {
      const loadedImage = imageMap.get(visualLayout.image.src);
      const contentRect = markerIW > 0 || accessoryIW > 0
        ? { x1: bodyRect.x1 + markerIW, y1: bodyRect.y1, x2: bodyRect.x2 - accessoryIW, y2: bodyRect.y2 }
        : bodyRect;
      const imageRect = loadedImage
        ? getNodeImageWorldRect(contentRect, {
            w: visualLayout.image.width,
            h: visualLayout.image.height,
          })
        : null;
      if (loadedImage && imageRect) {
        ctx.drawImage(loadedImage, imageRect.x, imageRect.y, imageRect.width, imageRect.height);
      }
    }

    const resolvedMarkers = resolveNodeMarkers(node);
    if (resolvedMarkers.length) {
      const bodyH = bodyRect.y2 - bodyRect.y1;
      const startX = getNodeMarkerRowStartX(node, bodyRect);
      const markerY = bodyRect.y1 + (bodyH - NODE_MARKER_ICON_SIZE_PX) / 2;
      for (let i = resolvedMarkers.length - 1; i >= 0; i--) {
        const mImg = imageMap.get(resolvedMarkers[i].src);
        if (mImg) {
          const mx = startX + i * NODE_MARKER_STEP_PX;
          ctx.drawImage(mImg, mx, markerY, NODE_MARKER_ICON_SIZE_PX, NODE_MARKER_ICON_SIZE_PX);
        }
      }
    }

    const textStyle = getNodeTextStyle(node, { doc: targetDoc, nodeId });
    const textRegionWidth = rectWidth(bodyRect) - NODE_TEXT_INSET_X * 2 - markerIW - accessoryIW;
    const textLeftX = bodyRect.x1 + NODE_TEXT_INSET_X + markerIW;
    let lineY = bodyRect.y1 + visualLayout.textGeometry.textGlyphTop;
    ctx.textBaseline = 'top';
    for (const line of visualLayout.textLayout.richLines) {
      const effectiveAlign = line.align ?? textStyle.textAlign;
      const baseX =
        effectiveAlign === 'center'
          ? textLeftX + Math.max(0, (textRegionWidth - line.width) / 2)
          : effectiveAlign === 'right'
            ? bodyRect.x2 - NODE_TEXT_INSET_X - accessoryIW - line.width
            : textLeftX;
      let cursorX = baseX;
      for (const segment of line.segments) {
        ctx.font =
          segment.font ||
          getInlineFont(
            segment.marks,
            NODE_DEFAULT_FONT_FAMILY,
            NODE_DEFAULT_FONT_SIZE,
            textStyle.fontWeight,
            textStyle.fontStyle
          );
        ctx.fillStyle = segment.color || textStyle.color;
        ctx.fillText(segment.text.includes('\t') ? segment.text.replace(/\t/g, '    ') : segment.text, cursorX, lineY);
        cursorX += segment.width;
      }
      lineY += line.height;
    }

    drawNodeAccessories(ctx, node, bodyRect);
    drawNodeLabels(ctx, node, bodyRect, hdTheme.isDark);
    if (rootNodeIds.has(nodeId)) {
      drawRootSecrecyBadge(ctx, bodyRect, getNodeSecrecy(node));
    }
  }

  ctx.restore();
  const bytes = await exportCanvasToPngBytes(canvas);
  if (!bytes) return null;
  return {
    bytes,
    width: pixelWidth,
    height: pixelHeight,
    dpr: effectiveScale,
  };
}
