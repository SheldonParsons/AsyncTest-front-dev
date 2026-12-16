import type { Options } from 'roughjs/bin/core';
import type { MindNodeLike } from '@/mind/core/nodeContent';
import type { NodeStyle } from '@/mind/model/amindDoc';
import type { NodeTextStyle } from './textLayout';
import { buildCanvasFont } from '@/mind/core/text/font';
import type { RichTextAlign } from '@/mind/core/richText';
import { getMindPlatformDefaultFontFamily } from '@/mind/fontRegistry.js';
import { getNodeSummaryNodeIds } from '@/mind/core/summaryMeta';
import { getActiveMind } from './actions/useDocUtils';
import {
  getMindCanvasTheme,
  getMindColorSchemeStyleForRole,
  resolveMindDocumentColorSchemeKey,
  type MindColorSchemeLayerStyle,
} from './colorSchemes';

const DEFAULT_FONT_FAMILY = getMindPlatformDefaultFontFamily(
  typeof window !== 'undefined' ? window.electronAPI?.platform : undefined
);
const DEFAULT_LINE_HEIGHT = 20;

export type MindNodeFillPreset = 'rough-hachure' | 'rough-cross' | 'rough-dots' | 'solid' | 'none';
export type MindNodeBorderPreset = 'clean' | 'rough-solid' | 'rough-dashed' | 'none';

export type MindNodeShapeStyle = {
  fill?: string;
  stroke?: string;
  fillPreset?: MindNodeFillPreset;
  borderPreset?: MindNodeBorderPreset;
  strokeWidthPx?: number;
};

export type MindNodeTextStyleOverrides = {
  fontFamily?: string;
  fontSizePx?: number;
  fontWeight?: number;
  fontStyle?: 'normal' | 'italic';
  color?: string;
  textAlign?: RichTextAlign;
  widthPx?: number;
};

export type MindNodeStyle = {
  shape?: MindNodeShapeStyle | null;
  text?: MindNodeTextStyleOverrides | null;
};

export type MindNodeRole = 'root' | 'secondary' | 'default';
export type MindDocumentRenderStylePreset = 'clean' | 'rough';

export type MindNodeDefaultVisualStyle = {
  role: MindNodeRole;
  hasBorder: boolean;
  fill: string;
  stroke: string;
  fillPreset: MindNodeFillPreset;
  borderPreset: MindNodeBorderPreset;
  strokeWidthPx?: number;
  textColor: string;
  fontSizePx: number;
  fontWeight: number;
  fontStyle: 'normal' | 'italic';
  textAlign: RichTextAlign;
  lineHeightPx: number;
  roughNodeOptions: Pick<Options, 'fillStyle' | 'fillWeight' | 'hachureGap' | 'hachureAngle'>;
  cacheKey: string;
};

type BranchIndexCacheEntry = {
  doc: any;
  activeMind: any;
  map: Map<string, number | null>;
};

let branchIndexCache: BranchIndexCacheEntry | null = null;

const DENSE_HAND_DRAWN_FILL = {
  fillStyle: 'hachure',
  fillWeight: 3.8,
  hachureGap: 1.25,
  hachureAngle: 58,
} satisfies Pick<Options, 'fillStyle' | 'fillWeight' | 'hachureGap' | 'hachureAngle'>;

const ROOT_STYLE = {
  role: 'root',
  hasBorder: false,
  fill: '#D0D0D0',
  stroke: 'rgba(0, 0, 0, 0)',
  fillPreset: 'solid',
  borderPreset: 'none',
  textColor: '#111111',
  fontSizePx: 36,
  fontWeight: 700,
  fontStyle: 'normal',
  textAlign: 'left',
  lineHeightPx: Math.max(DEFAULT_LINE_HEIGHT, Math.ceil(36 * 1.3)),
  roughNodeOptions: DENSE_HAND_DRAWN_FILL,
  cacheKey: 'root',
} satisfies MindNodeDefaultVisualStyle;

const ROUGH_SECONDARY_STYLE = {
  role: 'secondary',
  hasBorder: true,
  fill: '#D02F48',
  stroke: '#111111',
  fillPreset: 'rough-hachure',
  borderPreset: 'rough-solid',
  textColor: '#ffffff',
  fontSizePx: 18,
  fontWeight: 700,
  fontStyle: 'normal',
  textAlign: 'left',
  lineHeightPx: Math.max(DEFAULT_LINE_HEIGHT, Math.ceil(18 * 1.3)),
  roughNodeOptions: DENSE_HAND_DRAWN_FILL,
  cacheKey: 'secondary-rough',
} satisfies MindNodeDefaultVisualStyle;

const CLEAN_SECONDARY_STYLE = {
  ...ROUGH_SECONDARY_STYLE,
  fillPreset: 'solid',
  borderPreset: 'clean',
  cacheKey: 'secondary-clean',
} satisfies MindNodeDefaultVisualStyle;

const ROUGH_DEFAULT_STYLE = {
  role: 'default',
  hasBorder: true,
  fill: '#EEEEEE',
  stroke: '#111111',
  fillPreset: 'rough-hachure',
  borderPreset: 'rough-solid',
  textColor: '#111111',
  fontSizePx: 14,
  fontWeight: 400,
  fontStyle: 'normal',
  textAlign: 'left',
  lineHeightPx: Math.max(DEFAULT_LINE_HEIGHT, Math.ceil(14 * 1.3)),
  roughNodeOptions: DENSE_HAND_DRAWN_FILL,
  cacheKey: 'default-rough',
} satisfies MindNodeDefaultVisualStyle;

const CLEAN_DEFAULT_STYLE = {
  ...ROUGH_DEFAULT_STYLE,
  fillPreset: 'solid',
  borderPreset: 'clean',
  cacheKey: 'default-clean',
} satisfies MindNodeDefaultVisualStyle;

const ROUGH_FILL_OPTIONS_BY_PRESET: Record<MindNodeFillPreset, Pick<Options, 'fillStyle' | 'fillWeight' | 'hachureGap' | 'hachureAngle'>> = {
  'rough-hachure': DENSE_HAND_DRAWN_FILL,
  'rough-cross': {
    fillStyle: 'cross-hatch',
    fillWeight: 1.7,
    hachureGap: 5,
    hachureAngle: 58,
  },
  'rough-dots': {
    fillStyle: 'dots',
    fillWeight: 1.4,
    hachureGap: 7,
    hachureAngle: 58,
  },
  solid: {
    fillStyle: 'solid',
    fillWeight: 0.8,
    hachureGap: 0,
    hachureAngle: 0,
  },
  none: {
    fillStyle: 'solid',
    fillWeight: 0.8,
    hachureGap: 0,
    hachureAngle: 0,
  },
};

export function getMindNodeRole(doc: any, nodeId: string | null | undefined): MindNodeRole {
  if (!doc || !nodeId) return 'default';
  const activeMind = getActiveMind(doc);
  const roots = Array.isArray(activeMind?.roots) ? activeMind.roots : [];
  const nodes = activeMind?.nodes ?? {};

  for (const root of roots) {
    const rootId = root?.rootId;
    if (!rootId || !nodes[rootId]) continue;
    if (rootId === nodeId) return 'root';
    const childIds = Array.isArray(nodes[rootId]?.children) ? nodes[rootId].children : [];
    if (childIds.includes(nodeId)) return 'secondary';
  }

  return 'default';
}

export function getNodeStyleOverrides(doc: any, nodeId: string | null | undefined): MindNodeStyle | null {
  if (!doc || !nodeId) return null;
  return getActiveMind(doc)?.nodes?.[nodeId]?.style ?? null;
}

export function resolveMindDocumentRenderStylePreset(doc: any): MindDocumentRenderStylePreset {
  return doc?.manifest?.renderStylePreset === 'clean' ? 'clean' : 'rough';
}

function buildInheritedShapeStyle(baseStyle: MindNodeDefaultVisualStyle, sourceStyle: MindNodeDefaultVisualStyle) {
  return {
    ...baseStyle,
    fill: sourceStyle.fill,
    stroke: sourceStyle.stroke,
    fillPreset: sourceStyle.fillPreset,
    borderPreset: sourceStyle.borderPreset,
    hasBorder: sourceStyle.borderPreset !== 'none',
    roughNodeOptions: sourceStyle.roughNodeOptions,
    cacheKey: `${baseStyle.cacheKey}|inherit:${sourceStyle.cacheKey}`,
  } satisfies MindNodeDefaultVisualStyle;
}

function buildInheritedTextStyle(
  baseText: NodeStyle['text'],
  sourceText: NonNullable<NodeStyle['text']> | null | undefined
): NonNullable<NodeStyle['text']> {
  return {
    fontFamily: sourceText?.fontFamily ?? baseText?.fontFamily ?? DEFAULT_FONT_FAMILY,
    fontSizePx: sourceText?.fontSizePx ?? baseText?.fontSizePx ?? ROUGH_DEFAULT_STYLE.fontSizePx,
    fontWeight: sourceText?.fontWeight ?? baseText?.fontWeight ?? ROUGH_DEFAULT_STYLE.fontWeight,
    fontStyle: sourceText?.fontStyle ?? baseText?.fontStyle ?? ROUGH_DEFAULT_STYLE.fontStyle,
    color: sourceText?.color ?? baseText?.color ?? ROUGH_DEFAULT_STYLE.textColor,
    textAlign: sourceText?.textAlign ?? baseText?.textAlign ?? ROUGH_DEFAULT_STYLE.textAlign,
  };
}

function buildInheritedFontFamilyTextStyle(
  baseText: NodeStyle['text'],
  sourceText: NonNullable<NodeStyle['text']> | null | undefined
): NonNullable<NodeStyle['text']> {
  return {
    fontFamily: sourceText?.fontFamily ?? baseText?.fontFamily ?? DEFAULT_FONT_FAMILY,
    fontSizePx: baseText?.fontSizePx ?? ROUGH_DEFAULT_STYLE.fontSizePx,
    fontWeight: baseText?.fontWeight ?? ROUGH_DEFAULT_STYLE.fontWeight,
    fontStyle: baseText?.fontStyle ?? ROUGH_DEFAULT_STYLE.fontStyle,
    color: baseText?.color ?? ROUGH_DEFAULT_STYLE.textColor,
    textAlign: baseText?.textAlign ?? ROUGH_DEFAULT_STYLE.textAlign,
  };
}

function mergeColorSchemeIntoVisualStyle(
  baseStyle: MindNodeDefaultVisualStyle,
  schemeStyle: MindColorSchemeLayerStyle
): MindNodeDefaultVisualStyle {
  const fillPreset = schemeStyle.fillPreset ?? baseStyle.fillPreset;
  const borderPreset = schemeStyle.borderPreset ?? baseStyle.borderPreset;
  return {
    ...baseStyle,
    fill: schemeStyle.fill,
    stroke: schemeStyle.stroke,
    fillPreset,
    borderPreset,
    ...(Number.isFinite(schemeStyle.strokeWidthPx) ? { strokeWidthPx: Number(schemeStyle.strokeWidthPx) } : {}),
    hasBorder: borderPreset !== 'none',
    textColor: schemeStyle.textColor,
    fontSizePx: Number.isFinite(schemeStyle.fontSizePx) ? Number(schemeStyle.fontSizePx) : baseStyle.fontSizePx,
    fontWeight: Number.isFinite(schemeStyle.fontWeight) ? Number(schemeStyle.fontWeight) : baseStyle.fontWeight,
    roughNodeOptions: ROUGH_FILL_OPTIONS_BY_PRESET[fillPreset],
    cacheKey: [
      baseStyle.cacheKey,
      `schemeFill:${schemeStyle.fill}`,
      `schemeStroke:${schemeStyle.stroke}`,
      `schemeText:${schemeStyle.textColor}`,
      `schemeFillPreset:${fillPreset}`,
      `schemeBorderPreset:${borderPreset}`,
      `schemeStrokeWidth:${schemeStyle.strokeWidthPx ?? 'theme'}`,
      `schemeFontSize:${schemeStyle.fontSizePx ?? 'theme'}`,
      `schemeFontWeight:${schemeStyle.fontWeight ?? 'theme'}`,
    ].join('|'),
  };
}

export function clearMindNodeStyleCache(doc?: any) {
  if (!doc || branchIndexCache?.doc === doc) branchIndexCache = null;
}

function buildMindNodeBranchIndexMap(doc: any): Map<string, number | null> {
  const activeMind = getActiveMind(doc);
  const branchIndexByNodeId = new Map<string, number | null>();
  const roots = Array.isArray(activeMind?.roots) ? activeMind.roots : [];
  const nodes = activeMind?.nodes ?? {};

  for (const root of roots) {
    const rootId = root?.rootId;
    if (!rootId || !nodes[rootId]) continue;
    branchIndexByNodeId.set(rootId, null);
    const childIds = Array.isArray(nodes[rootId]?.children) ? nodes[rootId].children : [];
    childIds.forEach((childId: string, index: number) => {
      const stack = [childId];
      while (stack.length) {
        const currentId = stack.pop();
        if (typeof currentId !== 'string' || !nodes[currentId]) continue;
        if (branchIndexByNodeId.has(currentId)) continue;
        branchIndexByNodeId.set(currentId, index);
        const currentChildren = Array.isArray(nodes[currentId]?.children) ? nodes[currentId].children : [];
        stack.push(...currentChildren);
        const summaryIds = getNodeSummaryNodeIds(nodes[currentId]);
        if (summaryIds.length) stack.push(...summaryIds);
      }
    });
  }

  Object.keys(nodes).forEach((nodeId) => {
    if (!branchIndexByNodeId.has(nodeId)) branchIndexByNodeId.set(nodeId, null);
  });

  return branchIndexByNodeId;
}

export function getMindNodeBranchIndex(doc: any, nodeId: string | null | undefined): number | null {
  if (!doc || !nodeId) return null;
  const activeMind = getActiveMind(doc);
  if (!branchIndexCache || branchIndexCache.doc !== doc || branchIndexCache.activeMind !== activeMind) {
    branchIndexCache = {
      doc,
      activeMind,
      map: buildMindNodeBranchIndexMap(doc),
    };
  }
  return branchIndexCache.map.get(nodeId) ?? null;
}

function resolveBaseVisualStyle(
  role: MindNodeRole,
  renderStylePreset: MindDocumentRenderStylePreset,
  doc?: any,
  branchIndex?: number | null
) {
  const baseStyle =
    role === 'root'
      ? ROOT_STYLE
      : role === 'secondary'
        ? renderStylePreset === 'clean'
          ? CLEAN_SECONDARY_STYLE
          : ROUGH_SECONDARY_STYLE
        : renderStylePreset === 'clean'
          ? CLEAN_DEFAULT_STYLE
          : ROUGH_DEFAULT_STYLE;
  const schemeKey = resolveMindDocumentColorSchemeKey(doc);
  return mergeColorSchemeIntoVisualStyle(
    baseStyle,
    getMindColorSchemeStyleForRole(schemeKey, role, { branchIndex })
  );
}

function parseColorRgb(color: string | null | undefined): [number, number, number] | null {
  if (typeof color !== 'string') return null;
  const trimmed = color.trim();
  const shortMatch = /^#([0-9a-f]{3})$/i.exec(trimmed);
  if (shortMatch) {
    const [r, g, b] = shortMatch[1].split('').map((ch) => parseInt(ch + ch, 16));
    return [r, g, b];
  }
  const fullMatch = /^#([0-9a-f]{6})$/i.exec(trimmed);
  if (fullMatch) {
    const hex = fullMatch[1];
    return [
      parseInt(hex.slice(0, 2), 16),
      parseInt(hex.slice(2, 4), 16),
      parseInt(hex.slice(4, 6), 16),
    ];
  }
  const rgbMatch = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/i.exec(trimmed);
  if (rgbMatch) {
    const alpha = rgbMatch[4] != null ? Number(rgbMatch[4]) : 1;
    if (!Number.isFinite(alpha) || alpha <= 0) return null;
    const r = Math.max(0, Math.min(255, Math.round(Number(rgbMatch[1]))));
    const g = Math.max(0, Math.min(255, Math.round(Number(rgbMatch[2]))));
    const b = Math.max(0, Math.min(255, Math.round(Number(rgbMatch[3]))));
    return [r, g, b];
  }
  return null;
}

function blendHexColors(baseHex: string, accentHex: string, accentRatio: number): string {
  const base = parseColorRgb(baseHex);
  const accent = parseColorRgb(accentHex);
  if (!base || !accent) return accentHex || baseHex;
  const t = Math.max(0, Math.min(1, accentRatio));
  const r = Math.round(base[0] * (1 - t) + accent[0] * t);
  const g = Math.round(base[1] * (1 - t) + accent[1] * t);
  const b = Math.round(base[2] * (1 - t) + accent[2] * t);
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

function isLegacyDefaultSummaryShape(shapeStyle: MindNodeShapeStyle | null | undefined): boolean {
  if (!shapeStyle) return false;
  const fill = typeof shapeStyle.fill === 'string' ? shapeStyle.fill.trim().toUpperCase() : '';
  const stroke = typeof shapeStyle.stroke === 'string' ? shapeStyle.stroke.trim().toUpperCase() : '';
  return fill === '#F49D00' && stroke === '#111111';
}

function isLegacyDefaultSummaryText(
  shapeStyle: MindNodeShapeStyle | null | undefined,
  textStyle: MindNodeTextStyleOverrides | null | undefined
): boolean {
  if (!isLegacyDefaultSummaryShape(shapeStyle) || !textStyle) return false;
  const color = typeof textStyle.color === 'string' ? textStyle.color.trim().toUpperCase() : '';
  return color === '#111111';
}

export function resolveMindSummaryVisualColors(doc: any, summaryNodeId: string | null | undefined) {
  const schemeKey = resolveMindDocumentColorSchemeKey(doc);
  const canvasTheme = getMindCanvasTheme(doc);
  const branchIndex = getMindNodeBranchIndex(doc, summaryNodeId);
  const branchSecondary =
    branchIndex != null
      ? getMindColorSchemeStyleForRole(schemeKey, 'secondary', { branchIndex })
      : null;
  const rawAccent =
    branchSecondary?.stroke && parseColorRgb(branchSecondary.stroke)
      ? branchSecondary.stroke
      : branchSecondary?.fill && parseColorRgb(branchSecondary.fill)
        ? branchSecondary.fill
        : canvasTheme.summaryBracketColor;

  if (canvasTheme.isDark) {
    return {
      bracketColor: blendHexColors('#94a3b8', rawAccent, 0.58),
      fill: blendHexColors('#1e293b', rawAccent, 0.16),
      stroke: blendHexColors('#334155', rawAccent, 0.72),
      textColor: '#f1f5f9',
      strokeWidthPx: 1.5,
    };
  }
  const surfaceBase = parseColorRgb(canvasTheme.canvasBg) ? canvasTheme.canvasBg : '#ffffff';
  return {
    bracketColor: blendHexColors('#64748b', rawAccent, 0.72),
    fill: blendHexColors(surfaceBase, rawAccent, 0.08),
    stroke: blendHexColors(surfaceBase, rawAccent, 0.68),
    textColor: blendHexColors('#1e293b', rawAccent, 0.18),
    strokeWidthPx: 1.5,
  };
}

export function getMindNodeDefaultVisualStyle(doc: any, nodeId: string | null | undefined): MindNodeDefaultVisualStyle {
  const role = getMindNodeRole(doc, nodeId);
  const renderStylePreset = resolveMindDocumentRenderStylePreset(doc);
  const branchIndex = getMindNodeBranchIndex(doc, nodeId);
  const baseStyle = resolveBaseVisualStyle(role, renderStylePreset, doc, branchIndex);
  const activeMind = getActiveMind(doc);
  const node = nodeId ? activeMind?.nodes?.[nodeId] ?? null : null;
  const isSummaryNode = node?.nodeKind === 'summary';
  const rawShapeStyle = getNodeStyleOverrides(doc, nodeId)?.shape ?? null;
  const useSummaryDefault = isSummaryNode && (!rawShapeStyle || isLegacyDefaultSummaryShape(rawShapeStyle));

  if (useSummaryDefault) {
    const summaryColors = resolveMindSummaryVisualColors(doc, nodeId);
    const fillPreset: MindNodeFillPreset = 'solid';
    const borderPreset: MindNodeBorderPreset = 'clean';
    return {
      ...baseStyle,
      hasBorder: true,
      fill: summaryColors.fill,
      stroke: summaryColors.stroke,
      fillPreset,
      borderPreset,
      strokeWidthPx: summaryColors.strokeWidthPx,
      textColor: summaryColors.textColor,
      fontWeight: 600,
      roughNodeOptions: ROUGH_FILL_OPTIONS_BY_PRESET[fillPreset],
      cacheKey: [
        baseStyle.cacheKey,
        'summaryDefault',
        `fill:${summaryColors.fill}`,
        `stroke:${summaryColors.stroke}`,
        `text:${summaryColors.textColor}`,
        `strokeWidth:${summaryColors.strokeWidthPx}`,
      ].join('|'),
    };
  }

  const shapeStyle = rawShapeStyle;
  const fillPreset = shapeStyle?.fillPreset ?? baseStyle.fillPreset;
  const borderPreset = shapeStyle?.borderPreset ?? baseStyle.borderPreset;
  const fill = shapeStyle?.fill ?? baseStyle.fill;
  const stroke = shapeStyle?.stroke ?? baseStyle.stroke;
  return {
    ...baseStyle,
    hasBorder: borderPreset !== 'none',
    fill,
    stroke,
    fillPreset,
    borderPreset,
    ...(Number.isFinite(shapeStyle?.strokeWidthPx) ? { strokeWidthPx: Number(shapeStyle?.strokeWidthPx) } : {}),
    roughNodeOptions: ROUGH_FILL_OPTIONS_BY_PRESET[fillPreset],
    cacheKey: [
      baseStyle.cacheKey,
      `fill:${fill}`,
      `stroke:${stroke}`,
      `fillPreset:${fillPreset}`,
      `borderPreset:${borderPreset}`,
      `strokeWidth:${shapeStyle?.strokeWidthPx ?? 'theme'}`,
    ].join('|'),
  };
}

export function buildDefaultNodeTextStyle(doc: any, nodeId: string | null | undefined): NodeTextStyle {
  const style = getMindNodeDefaultVisualStyle(doc, nodeId);
  const overrides = getNodeStyleOverrides(doc, nodeId);
  const textStyle = overrides?.text ?? null;
  const activeMind = getActiveMind(doc);
  const isSummaryNode = !!(nodeId && activeMind?.nodes?.[nodeId]?.nodeKind === 'summary');
  const ignoreLegacySummaryText = isSummaryNode && isLegacyDefaultSummaryText(overrides?.shape, textStyle);
  const fontFamily = textStyle?.fontFamily ?? DEFAULT_FONT_FAMILY;
  const fontSizePx = textStyle?.fontSizePx ?? style.fontSizePx;
  const fontWeight = ignoreLegacySummaryText
    ? style.fontWeight
    : (textStyle?.fontWeight ?? style.fontWeight);
  const fontStyle = textStyle?.fontStyle ?? style.fontStyle;
  const lineHeightPx = Math.max(DEFAULT_LINE_HEIGHT, Math.ceil(fontSizePx * 1.3));
  return {
    fontFamily,
    fontSizePx,
    fontWeight,
    fontStyle,
    lineHeightPx,
    color: ignoreLegacySummaryText ? style.textColor : (textStyle?.color ?? style.textColor),
    textAlign: textStyle?.textAlign ?? style.textAlign,
    letterSpacingPx: 0,
    canvasFontString: buildCanvasFont({
      fontFamily,
      fontSizePx,
      fontWeight,
      fontStyle,
    }),
  };
}

export function resolveNodeStyleContext(node: MindNodeLike | null | undefined, options?: { doc?: any; nodeId?: string | null }) {
  return {
    node,
    doc: options?.doc,
    nodeId: options?.nodeId ?? null,
    defaults: buildDefaultNodeTextStyle(options?.doc, options?.nodeId),
    visual: getMindNodeDefaultVisualStyle(options?.doc, options?.nodeId),
  };
}

export function createInitialNodeStyleForRole(role: MindNodeRole): NodeStyle {
  return createInitialNodeStyleForRoleWithDoc(role, null);
}

export function createInitialNodeStyleForRoleWithDoc(role: MindNodeRole, doc: any): NodeStyle {
  const renderStylePreset = resolveMindDocumentRenderStylePreset(doc);
  const visual = resolveBaseVisualStyle(role, renderStylePreset, doc);
  return {
    shape: {
      fill: visual.fill,
      stroke: visual.stroke,
      fillPreset: visual.fillPreset,
      borderPreset: visual.borderPreset,
      strokeWidthPx: visual.strokeWidthPx,
    },
    text: {
      fontFamily: DEFAULT_FONT_FAMILY,
      fontSizePx: visual.fontSizePx,
      fontWeight: visual.fontWeight,
      fontStyle: visual.fontStyle,
      color: visual.textColor,
      textAlign: visual.textAlign,
    },
  };
}

function resolveRenderedNodeStyleForInsert(doc: any, nodeId: string | null | undefined) {
  const activeMind = getActiveMind(doc);
  if (!nodeId || !activeMind?.nodes?.[nodeId]) return null;

  const visual = getMindNodeDefaultVisualStyle(doc, nodeId);
  const text = buildDefaultNodeTextStyle(doc, nodeId);
  return {
    shape: {
      fill: visual.fill,
      stroke: visual.stroke,
      fillPreset: visual.fillPreset,
      borderPreset: visual.borderPreset,
      strokeWidthPx: visual.strokeWidthPx,
    } satisfies NonNullable<NodeStyle['shape']>,
    text: {
      fontFamily: text.fontFamily,
      fontSizePx: text.fontSizePx,
      fontWeight: text.fontWeight,
      fontStyle: text.fontStyle,
      color: text.color,
      textAlign: text.textAlign,
    } satisfies NonNullable<NodeStyle['text']>,
  };
}

export function createInitialNodeStyleForInsert(options: {
  role: MindNodeRole;
  doc: any;
  parentId?: string | null;
  insertIndex?: number;
}): NodeStyle {
  const role = options.role;
  const renderStylePreset = resolveMindDocumentRenderStylePreset(options.doc);
  let visual: MindNodeDefaultVisualStyle;
  let shape: NonNullable<NodeStyle['shape']>;
  let text: NonNullable<NodeStyle['text']>;
  const parentEffectiveStyle = options.parentId ? resolveRenderedNodeStyleForInsert(options.doc, options.parentId) : null;
  const parentText = parentEffectiveStyle?.text ?? (options.parentId ? getNodeStyleOverrides(options.doc, options.parentId)?.text ?? null : null);

  if (!options.parentId) {
    visual = resolveBaseVisualStyle(role, renderStylePreset, options.doc);
    shape = {
      fill: visual.fill,
      stroke: visual.stroke,
      fillPreset: visual.fillPreset,
      borderPreset: visual.borderPreset,
    };
  } else {
    const parentRole = getMindNodeRole(options.doc, options.parentId);
    if (parentRole === 'root') {
      const activeMind = getActiveMind(options.doc);
      const nodes = activeMind?.nodes ?? {};
      const siblingIds = Array.isArray(nodes[options.parentId]?.children) ? nodes[options.parentId].children : [];
      const branchIndex = Number.isFinite(options.insertIndex) ? options.insertIndex ?? siblingIds.length : siblingIds.length;
      visual = resolveBaseVisualStyle('secondary', renderStylePreset, options.doc, branchIndex);
      shape = {
        fill: visual.fill,
        stroke: visual.stroke,
        fillPreset: visual.fillPreset,
        borderPreset: visual.borderPreset,
        strokeWidthPx: visual.strokeWidthPx,
      };
    } else if (parentRole === 'secondary') {
      visual = resolveBaseVisualStyle('default', renderStylePreset, options.doc, getMindNodeBranchIndex(options.doc, options.parentId));
      shape = {
        fill: visual.fill,
        stroke: visual.stroke,
        fillPreset: visual.fillPreset,
        borderPreset: visual.borderPreset,
        strokeWidthPx: visual.strokeWidthPx,
      };
    } else {
      visual = resolveBaseVisualStyle('default', renderStylePreset, options.doc, getMindNodeBranchIndex(options.doc, options.parentId));
      shape = {
        fill: parentEffectiveStyle?.shape.fill ?? visual.fill,
        stroke: parentEffectiveStyle?.shape.stroke ?? visual.stroke,
        fillPreset: parentEffectiveStyle?.shape.fillPreset ?? visual.fillPreset,
        borderPreset: parentEffectiveStyle?.shape.borderPreset ?? visual.borderPreset,
        strokeWidthPx: parentEffectiveStyle?.shape.strokeWidthPx,
      };
    }
  }

  const textBase =
    role === 'root'
      ? ROOT_STYLE
      : role === 'secondary'
        ? ROUGH_SECONDARY_STYLE
        : ROUGH_DEFAULT_STYLE;
  const roleVisual = !options.parentId ? visual : null;

  if (!options.parentId) {
    text = {
      fontFamily: DEFAULT_FONT_FAMILY,
      fontSizePx: roleVisual?.fontSizePx ?? textBase.fontSizePx,
      fontWeight: roleVisual?.fontWeight ?? textBase.fontWeight,
      fontStyle: roleVisual?.fontStyle ?? textBase.fontStyle,
      color: roleVisual?.textColor ?? textBase.textColor,
      textAlign: roleVisual?.textAlign ?? textBase.textAlign,
    };
  } else {
    const parentRole = getMindNodeRole(options.doc, options.parentId);
    if (parentRole === 'root') {
      const activeMind = getActiveMind(options.doc);
      const nodes = activeMind?.nodes ?? {};
      const siblingIds = Array.isArray(nodes[options.parentId]?.children) ? nodes[options.parentId].children : [];
      const branchIndex = Number.isFinite(options.insertIndex) ? options.insertIndex ?? siblingIds.length : siblingIds.length;
      const secondaryVisual = resolveBaseVisualStyle('secondary', renderStylePreset, options.doc, branchIndex);
      text = buildInheritedFontFamilyTextStyle(
        {
          fontFamily: DEFAULT_FONT_FAMILY,
          fontSizePx: secondaryVisual.fontSizePx,
          fontWeight: secondaryVisual.fontWeight,
          fontStyle: secondaryVisual.fontStyle,
          color: secondaryVisual.textColor,
          textAlign: secondaryVisual.textAlign,
        },
        parentText
      );
    } else if (parentRole === 'secondary') {
      const defaultVisual = resolveBaseVisualStyle('default', renderStylePreset, options.doc, getMindNodeBranchIndex(options.doc, options.parentId));
      text = buildInheritedFontFamilyTextStyle(
        {
          fontFamily: DEFAULT_FONT_FAMILY,
          fontSizePx: 16,
          fontWeight: defaultVisual.fontWeight,
          fontStyle: defaultVisual.fontStyle,
          color: defaultVisual.textColor,
          textAlign: defaultVisual.textAlign,
        },
        parentText
      );
    } else {
      text = buildInheritedTextStyle(
        {
          fontFamily: DEFAULT_FONT_FAMILY,
          fontSizePx: textBase.fontSizePx,
          fontWeight: textBase.fontWeight,
          fontStyle: textBase.fontStyle,
          color: textBase.textColor,
          textAlign: textBase.textAlign,
        },
        parentText
      );
    }
  }

  return {
    shape,
    text,
  };
}
