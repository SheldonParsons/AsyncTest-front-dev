import { ref } from 'vue';
import { getNodeSecrecy, getNodeSecrecyDisplayParts } from '@/mind/core/nodeContent';
import { getNodeSummaries } from '@/mind/core/summaryMeta';
import { ensureMindRoots, getActiveMind, toPlainDoc } from './actions/useDocUtils';
import { useEdges } from './actions/useEdges';
import { useLayout, type Box } from './actions/useLayout';
import { useRelations } from './actions/useRelations';
import { getMindCanvasTheme, resolveMindCanvasPattern } from './colorSchemes';
import { buildBranchSubtreeDoc } from './exportPreview';
import { boxToRect, type WorldRect } from './geom/rect';
import { getNodeImageWorldRect } from './imageInteraction';
import { getNodeAccessoryRects } from './nodeAccessories';
import { collectMindBoundaryRects } from './nodeBoundaries';
import { resolveBoundaryFillForTheme } from '@/mind/core/boundaryMeta';
import { layoutNodeLabelPills } from './nodeLabels';
import {
  getNodeBodyWorldRect,
  getNodeMarkerRowStartX,
  getNodeMarkerRowWorldRect,
  NODE_MARKER_ICON_SIZE_PX,
  NODE_MARKER_STEP_PX,
  resolveNodeMarkers,
} from './nodeMarkers';
import { getMindNodeDefaultVisualStyle, resolveMindSummaryVisualColors } from './nodeStyles';
import { resolveSummaryBracketGeometryForSummaryNode } from './summaryHandles';
import {
  getNodeTextStyle,
  measureNodeVisualLayout,
  NODE_DEFAULT_FONT_FAMILY,
  NODE_DEFAULT_FONT_SIZE,
  NODE_TEXT_INSET_X,
} from './textLayout';

const SVG_DEFAULT_PADDING = 48;

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function fmt(n: number): string {
  return Number(n.toFixed(2)).toString();
}

function getNodeCornerRadius(rect: WorldRect): number {
  const height = Math.max(0, rect.y2 - rect.y1);
  return Math.min(10, Math.max(4, height / 2));
}

function buildArrowPolygonPoints(
  tip: { x: number; y: number },
  from: { x: number; y: number },
  length = 10,
  spread = Math.PI / 7
): string {
  const angle = Math.atan2(tip.y - from.y, tip.x - from.x);
  const p1x = tip.x - Math.cos(angle - spread) * length;
  const p1y = tip.y - Math.sin(angle - spread) * length;
  const p2x = tip.x - Math.cos(angle + spread) * length;
  const p2y = tip.y - Math.sin(angle + spread) * length;
  return `${fmt(tip.x)},${fmt(tip.y)} ${fmt(p1x)},${fmt(p1y)} ${fmt(p2x)},${fmt(p2y)}`;
}

async function fetchUrlAsDataUrl(url: string): Promise<string | null> {
  if (!url) return null;
  if (url.startsWith('data:')) return url;
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

export async function exportMindSvg(
  sourceDoc: any,
  options: {
    rootNodeId?: string | null;
    padding?: number;
    background?: string;
  } = {}
): Promise<{ svg: string; width: number; height: number } | null> {
  if (!sourceDoc || typeof document === 'undefined') return null;
  const targetDoc = options.rootNodeId
    ? buildBranchSubtreeDoc(sourceDoc, options.rootNodeId)
    : toPlainDoc(sourceDoc);
  if (!targetDoc) return null;
  ensureMindRoots(targetDoc);

  const measureCanvas = document.createElement('canvas');
  measureCanvas.width = 16;
  measureCanvas.height = 16;
  const measureCtx = measureCanvas.getContext('2d');
  if (!measureCtx) return null;

  const canvasRef = ref<HTMLCanvasElement | null>(measureCanvas);
  const { layoutLocal, rebuildLayout } = useLayout({ doc: targetDoc }, canvasRef);
  rebuildLayout();
  if (!layoutLocal.size) return null;

  const worldBoxes = new Map<string, WorldRect>();
  for (const [nodeId, box] of layoutLocal.entries()) {
    worldBoxes.set(nodeId, boxToRect(box as Box));
  }

  const activeMind = getActiveMind(targetDoc);
  const activeNodes = activeMind?.nodes ?? {};

  const { parentEdgeGeoms, rebuildEdgeCache } = useEdges();
  rebuildEdgeCache(targetDoc, worldBoxes);

  const { relationGeoms, rebuildRelationCache } = useRelations();
  rebuildRelationCache(targetDoc, worldBoxes);

  const boundaryItems = collectMindBoundaryRects(activeNodes, worldBoxes);

  // Compute full bounding box
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  const includeRect = (r: WorldRect | null | undefined) => {
    if (!r) return;
    minX = Math.min(minX, r.x1);
    minY = Math.min(minY, r.y1);
    maxX = Math.max(maxX, r.x2);
    maxY = Math.max(maxY, r.y2);
  };
  for (const [nodeId, rect] of worldBoxes.entries()) {
    includeRect(rect);
    includeRect(getNodeMarkerRowWorldRect(activeNodes[nodeId], rect));
  }
  for (const geom of parentEdgeGeoms.value) includeRect(geom.bbox);
  for (const rel of relationGeoms.value.values()) includeRect(rel.bbox);
  for (const b of boundaryItems) {
    includeRect(b.rect);
    includeRect(b.titlePillRect);
  }

  if (!Number.isFinite(minX)) return null;

  const padding = Math.max(20, options.padding ?? SVG_DEFAULT_PADDING);
  const width = Math.max(120, Math.ceil(maxX - minX + padding * 2));
  const height = Math.max(80, Math.ceil(maxY - minY + padding * 2));
  const tx = padding - minX;
  const ty = padding - minY;
  const theme = getMindCanvasTheme(targetDoc);
  const canvasPattern = resolveMindCanvasPattern(targetDoc);
  const background = options.background ?? theme.canvasBg;

  // Pre-inline marker SVG/PNG icons as data URLs so exported SVG is 100% self-contained
  const markerSrcSet = new Set<string>();
  for (const nodeId of worldBoxes.keys()) {
    for (const marker of resolveNodeMarkers(activeNodes[nodeId])) {
      if (marker.src) markerSrcSet.add(marker.src);
    }
  }
  const markerDataUrlMap = new Map<string, string>();
  await Promise.all(
    Array.from(markerSrcSet).map(async (src) => {
      const dataUrl = await fetchUrlAsDataUrl(src);
      if (dataUrl) markerDataUrlMap.set(src, dataUrl);
    })
  );

  const parts: string[] = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`
  );
  if (canvasPattern === 'dots') {
    parts.push(
      `<defs><pattern id="mind-bg-pattern" width="24" height="24" patternUnits="userSpaceOnUse"><circle cx="12" cy="12" r="1.15" fill="${escapeXml(theme.canvasPatternColor)}" /></pattern></defs>`
    );
  } else if (canvasPattern === 'grid') {
    parts.push(
      `<defs><pattern id="mind-bg-pattern" width="28" height="28" patternUnits="userSpaceOnUse"><path d="M 28 0 L 0 0 0 28" fill="none" stroke="${escapeXml(theme.canvasPatternColor)}" stroke-width="0.85" /></pattern></defs>`
    );
  }
  parts.push(`<rect x="0" y="0" width="${width}" height="${height}" fill="${escapeXml(background)}" />`);
  if (canvasPattern !== 'none') {
    parts.push(`<rect x="0" y="0" width="${width}" height="${height}" fill="url(#mind-bg-pattern)" />`);
  }
  parts.push(`<g transform="translate(${fmt(tx)}, ${fmt(ty)})">`);

  // 0. Boundaries (behind edges & nodes)
  if (boundaryItems.length) {
    parts.push(`<g class="mind-boundaries">`);
    for (const item of boundaryItems) {
      const { boundary, rect } = item;
      const bw = Math.max(1, rect.x2 - rect.x1);
      const bh = Math.max(1, rect.y2 - rect.y1);
      const strokeColor = boundary.strokeColor || '#3b82f6';
      const fillColor = resolveBoundaryFillForTheme(boundary, theme.isDark);
      const dashAttr = boundary.borderStyle === 'solid' ? '' : ' stroke-dasharray="7 5"';
      parts.push(
        `<rect x="${fmt(rect.x1)}" y="${fmt(rect.y1)}" width="${fmt(bw)}" height="${fmt(bh)}" rx="14" fill="${escapeXml(fillColor)}" stroke="${escapeXml(strokeColor)}" stroke-width="1.6"${dashAttr} />`
      );
      if (boundary.title?.trim()) {
        const t = boundary.title.trim();
        measureCtx.font = '500 11px -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif';
        const pillW = Math.max(32, Math.ceil(measureCtx.measureText(t).width) + 14);
        const px = rect.x1 + 12;
        const py = rect.y1 - 9.5;
        parts.push(
          `<rect x="${fmt(px)}" y="${fmt(py)}" width="${fmt(pillW)}" height="19" rx="5" fill="${escapeXml(strokeColor)}" />`
        );
        parts.push(
          `<text x="${fmt(px + pillW / 2)}" y="${fmt(py + 13)}" text-anchor="middle" font-family='-apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif' font-size="11" font-weight="500" fill="#ffffff">${escapeXml(t)}</text>`
        );
      }
    }
    parts.push(`</g>`);
  }

  // 1. Branch edges
  parts.push(`<g class="mind-edges" stroke-linecap="round" stroke-linejoin="round">`);
  for (const geom of parentEdgeGeoms.value) {
    const childIds = Array.from(geom.childBranchPaths.keys());
    const firstChildVisual = childIds[0] ? getMindNodeDefaultVisualStyle(targetDoc, childIds[0]) : null;
    const parentVisual = getMindNodeDefaultVisualStyle(targetDoc, geom.parentId);
    const trunkStroke = firstChildVisual?.stroke || parentVisual?.stroke || theme.edgeDefaultColor;
    if (geom.trunkPathData) {
      parts.push(
        `<path d="${geom.trunkPathData}" fill="none" stroke="${escapeXml(trunkStroke)}" stroke-width="1.6" />`
      );
    }
    for (const [childId, pathData] of geom.childBranchPathData.entries()) {
      const childVisual = getMindNodeDefaultVisualStyle(targetDoc, childId);
      const strokeColor = childVisual?.stroke || trunkStroke;
      const taperedData = geom.taperedBranchPathData?.get(childId);
      if (taperedData) {
        parts.push(`<path d="${taperedData}" fill="${escapeXml(strokeColor)}" stroke="none" />`);
      } else {
        parts.push(
          `<path d="${pathData}" fill="none" stroke="${escapeXml(strokeColor)}" stroke-width="1.6" />`
        );
      }
    }
  }
  parts.push(`</g>`);

  // 2. Summary brackets
  parts.push(`<g class="mind-summaries" fill="none" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">`);
  for (const parentNode of Object.values(activeNodes) as any[]) {
    if (!parentNode || parentNode.collapsed) continue;
    for (const summary of getNodeSummaries(parentNode)) {
      const sGeom = resolveSummaryBracketGeometryForSummaryNode(activeNodes, worldBoxes, summary.summaryNodeId);
      const summaryRect = worldBoxes.get(summary.summaryNodeId);
      if (!sGeom || !summaryRect) continue;
      const summaryBodyRect = getNodeBodyWorldRect(activeNodes[summary.summaryNodeId], summaryRect);
      const tipX = summaryBodyRect.x1 - 4;
      const baseSpan = sGeom.bottomY - sGeom.topY;
      const halfSpan = Math.max(12, baseSpan / 2);
      const capR = Math.min(11, halfSpan * 0.42);
      const tipR = Math.min(11, halfSpan * 0.42);
      const midY = (sGeom.topY + sGeom.bottomY) / 2;
      const tipPullX = sGeom.braceStemX + (tipX - sGeom.braceStemX) * 0.48;
      const summaryColors = resolveMindSummaryVisualColors(targetDoc, summary.summaryNodeId);
      const braceD =
        `M ${fmt(sGeom.braceNearX)} ${fmt(sGeom.topY)} ` +
        `C ${fmt(sGeom.braceStemX)} ${fmt(sGeom.topY)} ${fmt(sGeom.braceStemX)} ${fmt(sGeom.topY + capR * 0.35)} ${fmt(sGeom.braceStemX)} ${fmt(sGeom.topY + capR)} ` +
        `L ${fmt(sGeom.braceStemX)} ${fmt(midY - tipR)} ` +
        `C ${fmt(sGeom.braceStemX)} ${fmt(midY - tipR * 0.25)} ${fmt(tipPullX)} ${fmt(midY)} ${fmt(tipX)} ${fmt(midY)} ` +
        `C ${fmt(tipPullX)} ${fmt(midY)} ${fmt(sGeom.braceStemX)} ${fmt(midY + tipR * 0.25)} ${fmt(sGeom.braceStemX)} ${fmt(midY + tipR)} ` +
        `L ${fmt(sGeom.braceStemX)} ${fmt(sGeom.bottomY - capR)} ` +
        `C ${fmt(sGeom.braceStemX)} ${fmt(sGeom.bottomY - capR * 0.35)} ${fmt(sGeom.braceStemX)} ${fmt(sGeom.bottomY)} ${fmt(sGeom.braceNearX)} ${fmt(sGeom.bottomY)}`;
      parts.push(`<path d="${braceD}" stroke="${escapeXml(summaryColors.bracketColor)}" />`);
    }
  }
  parts.push(`</g>`);

  // 3. Cross-node relations
  if (relationGeoms.value.size) {
    parts.push(`<g class="mind-relations">`);
    for (const rel of relationGeoms.value.values()) {
      const dashAttr =
        rel.lineStyle === 'solid'
          ? ''
          : rel.lineStyle === 'dotted'
            ? ' stroke-dasharray="2.5 5.5"'
            : ' stroke-dasharray="8 6"';
      parts.push(
        `<path d="${rel.pathData}" fill="none" stroke="${escapeXml(rel.color)}" stroke-width="1.7" stroke-linecap="round"${dashAttr} />`
      );
      if (rel.arrowMode !== 'none' && rel.samplePoints.length >= 2) {
        const endPts = buildArrowPolygonPoints(rel.endPoint, rel.samplePoints[rel.samplePoints.length - 2]);
        parts.push(`<polygon points="${endPts}" fill="${escapeXml(rel.color)}" />`);
        if (rel.arrowMode === 'both') {
          const startPts = buildArrowPolygonPoints(rel.startPoint, rel.samplePoints[1]);
          parts.push(`<polygon points="${startPts}" fill="${escapeXml(rel.color)}" />`);
        }
      }
      if (rel.label) {
        measureCtx.font = '500 12px -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif';
        const tw = Math.ceil(measureCtx.measureText(rel.label).width);
        const pillW = Math.max(28, tw + 18);
        const pillH = 22;
        const rx = rel.midPoint.x - pillW / 2;
        const ry = rel.midPoint.y - pillH / 2;
        const pillFill = theme.isDark ? '#1e293b' : '#ffffff';
        const pillText = theme.isDark ? '#f1f5f9' : '#1e293b';
        parts.push(
          `<rect x="${fmt(rx)}" y="${fmt(ry)}" width="${fmt(pillW)}" height="${pillH}" rx="11" fill="${pillFill}" stroke="${escapeXml(rel.color)}" stroke-width="1.1" />`
        );
        parts.push(
          `<text x="${fmt(rel.midPoint.x)}" y="${fmt(rel.midPoint.y + 4)}" text-anchor="middle" font-family='-apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif' font-size="12" font-weight="500" fill="${pillText}">${escapeXml(rel.label)}</text>`
        );
      }
    }
    parts.push(`</g>`);
  }

  // 4. Nodes (box, image, markers, text, note/link badges)
  parts.push(`<g class="mind-nodes">`);
  const textCache = new Map();
  for (const [nodeId, rect] of worldBoxes.entries()) {
    const node = activeNodes[nodeId];
    if (!node) continue;
    const bodyRect = getNodeBodyWorldRect(node, rect);
    const visual = getMindNodeDefaultVisualStyle(targetDoc, nodeId);
    const fill = visual.fillPreset === 'none' ? 'none' : visual.fill;
    const stroke = visual.borderPreset === 'none' ? 'none' : visual.stroke;
    const strokeW = visual.borderPreset === 'none' ? 0 : (visual.strokeWidthPx ?? 1.4);
    const dashAttr = visual.borderPreset === 'rough-dashed' ? ' stroke-dasharray="6 5"' : '';
    const cornerR = getNodeCornerRadius(bodyRect);
    const bw = Math.max(0, bodyRect.x2 - bodyRect.x1);
    const bh = Math.max(0, bodyRect.y2 - bodyRect.y1);

    parts.push(
      `<rect x="${fmt(bodyRect.x1)}" y="${fmt(bodyRect.y1)}" width="${fmt(bw)}" height="${fmt(bh)}" rx="${fmt(cornerR)}" fill="${escapeXml(fill)}" stroke="${escapeXml(stroke)}" stroke-width="${fmt(strokeW)}"${dashAttr} />`
    );

    const visualLayout = measureNodeVisualLayout(measureCtx, node, textCache, {
      doc: targetDoc,
      nodeId,
      collapseEmptyText: true,
    });
    const markerIW = visualLayout.markerInlineWidth;
    const accessoryIW = visualLayout.accessoryInlineWidth;

    if (visualLayout.image?.src) {
      const contentRect =
        markerIW > 0 || accessoryIW > 0
          ? { x1: bodyRect.x1 + markerIW, y1: bodyRect.y1, x2: bodyRect.x2 - accessoryIW, y2: bodyRect.y2 }
          : bodyRect;
      const imgRect = getNodeImageWorldRect(contentRect, {
        w: visualLayout.image.width,
        h: visualLayout.image.height,
      });
      if (imgRect) {
        parts.push(
          `<image href="${escapeXml(visualLayout.image.src)}" x="${fmt(imgRect.x)}" y="${fmt(imgRect.y)}" width="${fmt(imgRect.width)}" height="${fmt(imgRect.height)}" preserveAspectRatio="xMidYMid slice" />`
        );
      }
    }

    // Markers
    const markers = resolveNodeMarkers(node);
    if (markers.length) {
      const rowStartX = getNodeMarkerRowStartX(node, bodyRect);
      const rowCenterY = (bodyRect.y1 + bodyRect.y2) / 2;
      markers.forEach((marker: any, idx: number) => {
        const dataUrl = markerDataUrlMap.get(marker.src);
        if (!dataUrl) return;
        const mx = rowStartX + idx * NODE_MARKER_STEP_PX;
        const my = rowCenterY - NODE_MARKER_ICON_SIZE_PX / 2;
        parts.push(
          `<image href="${escapeXml(dataUrl)}" x="${fmt(mx)}" y="${fmt(my)}" width="${NODE_MARKER_ICON_SIZE_PX}" height="${NODE_MARKER_ICON_SIZE_PX}" />`
        );
      });
    }

    // Rich text lines
    const textStyle = getNodeTextStyle(node, { doc: targetDoc, nodeId });
    const baseTextX = bodyRect.x1 + NODE_TEXT_INSET_X + markerIW;
    const availableTextW = Math.max(0, bw - NODE_TEXT_INSET_X * 2 - markerIW - accessoryIW);
    const startY = bodyRect.y1 + visualLayout.textOffsetY;
    let currentLineTopY = startY;

    for (const line of visualLayout.textLayout.richLines) {
      const lineHeight = line.height || textStyle.lineHeightPx;
      let cursorX = baseTextX;
      if (line.align === 'center') cursorX = baseTextX + Math.max(0, (availableTextW - line.width) / 2);
      else if (line.align === 'right') cursorX = baseTextX + Math.max(0, availableTextW - line.width);
      const baselineY = currentLineTopY + lineHeight * 0.78;

      for (const seg of line.segments) {
        if (!seg.text) {
          cursorX += seg.width;
          continue;
        }
        const fontFamily = seg.marks?.fontFamily || textStyle.fontFamily || NODE_DEFAULT_FONT_FAMILY;
        const fontSize = seg.fontSize || textStyle.fontSizePx || NODE_DEFAULT_FONT_SIZE;
        const fontWeight = seg.marks?.bold ? 700 : (textStyle.fontWeight || 400);
        const fontStyle = seg.marks?.italic ? 'italic' : (textStyle.fontStyle || 'normal');
        const fillColor = seg.color || textStyle.color || '#1f2937';
        const decorations: string[] = [];
        if (seg.marks?.underline) decorations.push('underline');
        if (seg.marks?.strike) decorations.push('line-through');
        const decoAttr = decorations.length ? ` text-decoration="${decorations.join(' ')}"` : '';

        parts.push(
          `<text x="${fmt(cursorX)}" y="${fmt(baselineY)}" font-family="${escapeXml(fontFamily)}" font-size="${fmt(fontSize)}" font-weight="${fontWeight}" font-style="${fontStyle}" fill="${escapeXml(fillColor)}" xml:space="preserve"${decoAttr}>${escapeXml(seg.text)}</text>`
        );
        cursorX += seg.width;
      }
      currentLineTopY += lineHeight;
    }

    // Accessories (Note & Link crisp vector badges)
    const accRects = getNodeAccessoryRects(node, bodyRect);
    for (const acc of accRects) {
      const ax = acc.rect.x1;
      const ay = acc.rect.y1;
      const asize = acc.rect.x2 - acc.rect.x1;
      if (acc.kind === 'note') {
        parts.push(
          `<rect x="${fmt(ax)}" y="${fmt(ay)}" width="${fmt(asize)}" height="${fmt(asize)}" rx="5" fill="#fffbeb" stroke="#d97706" stroke-opacity="0.45" stroke-width="1" />`
        );
        parts.push(
          `<path d="M ${fmt(ax + 5)} ${fmt(ay + 3.8)} L ${fmt(ax + asize - 7)} ${fmt(ay + 3.8)} L ${fmt(ax + asize - 4.5)} ${fmt(ay + 6.3)} L ${fmt(ax + asize - 4.5)} ${fmt(ay + asize - 3.8)} L ${fmt(ax + 5)} ${fmt(ay + asize - 3.8)} Z M ${fmt(ax + 6.8)} ${fmt(ay + 8.6)} L ${fmt(ax + asize - 6.8)} ${fmt(ay + 8.6)} M ${fmt(ax + 6.8)} ${fmt(ay + 11.2)} L ${fmt(ax + asize - 8)} ${fmt(ay + 11.2)}" fill="none" stroke="#d97706" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round" />`
        );
      } else {
        parts.push(
          `<a href="${escapeXml(acc.value)}" target="_blank">` +
            `<rect x="${fmt(ax)}" y="${fmt(ay)}" width="${fmt(asize)}" height="${fmt(asize)}" rx="5" fill="#eff6ff" stroke="#2563eb" stroke-opacity="0.45" stroke-width="1" />` +
            `<path d="M ${fmt(ax + 8.2)} ${fmt(ay + 4.4)} L ${fmt(ax + 5)} ${fmt(ay + 4.4)} L ${fmt(ax + 5)} ${fmt(ay + asize - 4.4)} L ${fmt(ax + asize - 4.4)} ${fmt(ay + asize - 4.4)} L ${fmt(ax + asize - 4.4)} ${fmt(ay + 9.2)} M ${fmt(ax + 8.4)} ${fmt(ay + asize - 8.4)} L ${fmt(ax + asize - 4.2)} ${fmt(ay + 4.2)} M ${fmt(ax + asize - 8.2)} ${fmt(ay + 4.2)} L ${fmt(ax + asize - 4.2)} ${fmt(ay + 4.2)} L ${fmt(ax + asize - 4.2)} ${fmt(ay + 8.2)}" fill="none" stroke="#2563eb" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round" />` +
            `</a>`
        );
      }
    }

    // Free-text Label tags below bodyRect
    const labelPills = layoutNodeLabelPills(measureCtx, node, bodyRect, theme.isDark);
    for (const pill of labelPills) {
      parts.push(
        `<rect x="${fmt(pill.x)}" y="${fmt(pill.y)}" width="${fmt(pill.w)}" height="${fmt(pill.h)}" rx="4" fill="${escapeXml(pill.colors.bg)}" />`
      );
      parts.push(
        `<text x="${fmt(pill.x + pill.w / 2)}" y="${fmt(pill.y + pill.h / 2 + 3.5)}" text-anchor="middle" font-family='-apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif' font-size="10.5" font-weight="500" fill="${escapeXml(pill.colors.text)}">${escapeXml(pill.label)}</text>`
      );
    }

    // Secrecy pill on root if set
    const secrecy = getNodeSecrecy(node);
    const secrecyParts = secrecy ? getNodeSecrecyDisplayParts(secrecy) : null;
    if (secrecyParts && bodyRect.x2 > bodyRect.x1) {
      const displayLabel = secrecyParts.metaText
        ? `${secrecyParts.levelText} · ${secrecyParts.metaText}`
        : secrecyParts.levelText;
      measureCtx.font = '600 12px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
      const tw = Math.ceil(measureCtx.measureText(displayLabel).width);
      const badgeW = tw + 22;
      const badgeH = 24;
      const bx = badgeW <= bodyRect.x2 - bodyRect.x1 ? bodyRect.x1 : bodyRect.x1 + (bodyRect.x2 - bodyRect.x1 - badgeW) / 2;
      const by = bodyRect.y1 - badgeH - 6;
      const badgeBg =
        secrecyParts.level === 'top-secret'
          ? '#881337'
          : secrecyParts.level === 'confidential'
            ? '#DC2626'
            : '#D97706';
      parts.push(
        `<rect x="${fmt(bx)}" y="${fmt(by)}" width="${fmt(badgeW)}" height="${badgeH}" rx="7" fill="${badgeBg}" />`
      );
      parts.push(
        `<text x="${fmt(bx + badgeW / 2)}" y="${fmt(by + badgeH / 2 + 4)}" text-anchor="middle" font-family='-apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif' font-size="12" font-weight="600" fill="#ffffff">${escapeXml(displayLabel)}</text>`
      );
    }
  }
  parts.push(`</g>`);
  parts.push(`</g></svg>`);

  return {
    svg: parts.join('\n'),
    width,
    height,
  };
}
