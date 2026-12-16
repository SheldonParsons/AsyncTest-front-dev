import { getNodeImage, peekNodeRichText, type MindNodeImage, type MindNodeLike } from '@/mind/core/nodeContent';
import { getInlineFont, type RichTextAlign, type RichTextDocument, type RichTextInline, type RichTextMarks } from '@/mind/core/richText';
import { buildCanvasFont } from '@/mind/core/text/font';
import { getDomTextBaselineMetrics } from '@/mind/core/text/domTextCalibration';
import { buildDefaultNodeTextStyle } from './nodeStyles';
import { measureNodeMarkerRow } from './nodeMarkers';
import { measureNodeAccessories } from './nodeAccessories';
import { getNodeLabelBandHeight, measureNodeLabelRowWidth } from './nodeLabels';
import {
  measureNodeTextPlain,
  NODE_H_HARD_MAX,
  NODE_TEXT_MAX_WIDTH_PX,
  NODE_TEXT_MIN_WIDTH_PX,
  NODE_W_HARD_MAX,
} from '@/mind/core/text/measureNodeText';

export const NODE_DEFAULT_FONT_FAMILY = '"Helvetica Neue", "PingFang SC", "Microsoft YaHei", sans-serif';
export const NODE_DEFAULT_FONT_SIZE = 14;
export const NODE_FONT = buildCanvasFont({
  fontStyle: 'normal',
  fontWeight: 400,
  fontSizePx: NODE_DEFAULT_FONT_SIZE,
  fontFamily: NODE_DEFAULT_FONT_FAMILY,
});
export const NODE_MIN_W = 20;
export const NODE_MAX_W = NODE_TEXT_MAX_WIDTH_PX + 16;
export const NODE_TEXT_INSET_X = 6;
export const NODE_TEXT_INSET_Y = 6;
export const NODE_LINE_HEIGHT = 20;
export const NODE_IMAGE_TEXT_GAP = 8;
export const NODE_PADDING_X = NODE_TEXT_INSET_X * 2;
export const NODE_PADDING_Y = NODE_TEXT_INSET_Y * 2;
export const NODE_CONTENT_MAX_W = NODE_TEXT_MAX_WIDTH_PX;
export const EMPTY_NODE_MIN_W = Math.max(1, Math.round((NODE_TEXT_MIN_WIDTH_PX + NODE_PADDING_X) / 3));

export type NodeTextStyle = {
  fontFamily: string;
  fontSizePx: number;
  fontWeight: number;
  fontStyle: 'normal' | 'italic';
  lineHeightPx: number;
  color: string;
  textAlign: RichTextAlign;
  letterSpacingPx: number;
  canvasFontString: string;
};

export type TextVerticalMetrics = {
  ascentPx: number;
  descentPx: number;
  contentHeightPx: number;
  topLeadingPx: number;
  baselineOffsetPx: number;
  /**
   * 字体元数据 ascent/descent（fontBoundingBox*），仅作参考与降级计算用。
   * 注意：不能当作 'top' 锚点到基线的距离（与 Chromium 内部锚点不同源），
   * 锚点距离用实测的 baselineOffsetPx。
   */
  fontAscentPx: number;
  fontDescentPx: number;
};

const domTextTopOffsetCache = new Map<string, number>();
const richTextLayoutKeyCache = new WeakMap<RichTextDocument, string>();
let mindFontLayoutEpoch = 0;
const mindFontEpochListeners = new Set<() => void>();

export function getMindFontLayoutEpoch() {
  return mindFontLayoutEpoch;
}

export function bumpMindFontLayoutEpoch() {
  mindFontLayoutEpoch += 1;
  textVerticalMetricsCache.clear();
  domTextTopOffsetCache.clear();
  mindFontEpochListeners.forEach((listener) => {
    try {
      listener();
    } catch {
      // ignore listener errors
    }
  });
}

export function subscribeMindFontLayoutEpoch(listener: () => void) {
  mindFontEpochListeners.add(listener);
  return () => {
    mindFontEpochListeners.delete(listener);
  };
}

let cachedGraphemeSegmenter: Intl.Segmenter | null | undefined;
function segmentGraphemes(text: string): string[] {
  if (!text) return [];
  if (cachedGraphemeSegmenter === undefined) {
    cachedGraphemeSegmenter =
      typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function'
        ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
        : null;
  }
  if (!cachedGraphemeSegmenter) return Array.from(text);
  const graphemes: string[] = [];
  for (const item of cachedGraphemeSegmenter.segment(text)) {
    graphemes.push(item.segment);
  }
  return graphemes;
}

const TAB_VISUAL_SPACES = '    ';
function normalizeMeasurableCanvasText(text: string) {
  return text.includes('\t') ? text.replace(/\t/g, TAB_VISUAL_SPACES) : text;
}

export type RichTextLineSegment = {
  text: string;
  width: number;
  font: string;
  fontSize: number;
  color: string;
  marks?: RichTextMarks;
};

export type RichTextLine = {
  align: RichTextAlign;
  segments: RichTextLineSegment[];
  width: number;
  height: number;
};

export type NodeTextLayout = {
  lines: string[];
  richLines: RichTextLine[];
  w: number;
  h: number;
  contentWidth: number;
  contentHeight: number;
  lineCount: number;
  lineHeight: number;
  wrapMode: 'anywhere';
};

export type NodeTextGeometry = {
  imageBlockHeight: number;
  contentBoxTop: number;
  contentBoxHeight: number;
  textLineBoxTop: number;
  textLineBoxHeight: number;
  textGlyphTop: number;
  textGlyphHeight: number;
  verticalMetrics: TextVerticalMetrics;
};

export type NodeVisualLayout = {
  textLayout: NodeTextLayout;
  image: MindNodeImage;
  width: number;
  height: number;
  bodyHeight: number;
  textGeometry: NodeTextGeometry;
  textOffsetY: number;
  textHeight: number;
  markerInlineWidth: number;
  accessoryInlineWidth: number;
};

export function isRichTextFullyEmpty(richText: RichTextDocument | null | undefined) {
  return (richText?.blocks ?? []).every((block) =>
    (block.inlines ?? []).every((inline) => String(inline.text ?? '') === '')
  );
}

function getTextBearingInlines(richText: RichTextDocument): RichTextInline[] {
  const inlines = richText.blocks.flatMap((block) => block.inlines ?? []);
  const textInlines = inlines.filter((inline) => String(inline.text ?? '').length > 0);
  return textInlines.length ? textInlines : inlines;
}

function getUniformExplicitInlineMark<T extends keyof RichTextMarks>(
  richText: RichTextDocument,
  key: T
): RichTextMarks[T] | undefined {
  const inlines = getTextBearingInlines(richText);
  if (!inlines.length) return undefined;
  let uniformValue: RichTextMarks[T] | undefined;
  for (const inline of inlines) {
    const marks = inline.marks;
    if (!marks || marks[key] === undefined) return undefined;
    const nextValue = marks[key];
    if (uniformValue === undefined) {
      uniformValue = nextValue;
      continue;
    }
    if (uniformValue !== nextValue) return undefined;
  }
  return uniformValue;
}

export type NodeWidthStyleContext = {
  doc?: any;
  nodeId?: string | null;
  markerInlineWidth?: number;
  baseStyle?: NodeTextStyle;
};

export function getNodeMinimumWidth(
  node: MindNodeLike | null | undefined,
  richText?: RichTextDocument,
  image?: MindNodeImage | null,
  styleContext?: NodeWidthStyleContext
) {
  const activeRichText = richText ?? peekNodeRichText(node);
  const activeImage = image ?? getNodeImage(node);
  const resolvedStyle = styleContext?.baseStyle ?? getNodeTextStyle(node, styleContext);
  const oneCharMinWidth = Math.max(NODE_MIN_W, resolvedStyle.fontSizePx + NODE_PADDING_X);
  return Math.max(
    isRichTextFullyEmpty(activeRichText) && !activeImage ? EMPTY_NODE_MIN_W : NODE_MIN_W,
    oneCharMinWidth
  );
}

export function getNodeMinimumContentWidth(
  node: MindNodeLike | null | undefined,
  richText?: RichTextDocument,
  image?: MindNodeImage | null,
  styleContext?: NodeWidthStyleContext
) {
  return Math.max(1, getNodeMinimumWidth(node, richText, image, styleContext) - NODE_PADDING_X);
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

export function getNodePreferredContentWidth(
  node: MindNodeLike | null | undefined,
  richText?: RichTextDocument,
  image?: MindNodeImage | null,
  styleContext?: NodeWidthStyleContext
) {
  const rawWidth = node?.style?.text?.widthPx;
  if (!Number.isFinite(rawWidth)) return null;
  const minContentWidth = getNodeMinimumContentWidth(node, richText, image, styleContext);
  const markerInlineWidth = Math.max(0, styleContext?.markerInlineWidth ?? 0);
  const maxContentWidth = Math.max(minContentWidth, NODE_W_HARD_MAX - NODE_PADDING_X - markerInlineWidth);
  return clamp(Math.round(rawWidth as number), minContentWidth, maxContentWidth);
}

export function resolveNodeContentWidthConstraint(
  node: MindNodeLike | null | undefined,
  richText?: RichTextDocument,
  image?: MindNodeImage | null,
  styleContext?: NodeWidthStyleContext
) {
  const minContentWidth = getNodeMinimumContentWidth(node, richText, image, styleContext);
  const preferredContentWidth = getNodePreferredContentWidth(node, richText, image, styleContext);
  if (preferredContentWidth != null) {
    return {
      maxWidth: preferredContentWidth,
      minContentWidth: preferredContentWidth,
      preferredContentWidth,
    };
  }
  const markerInlineWidth = Math.max(0, styleContext?.markerInlineWidth ?? 0);
  return {
    maxWidth: Math.min(NODE_CONTENT_MAX_W, Math.max(minContentWidth, NODE_W_HARD_MAX - NODE_PADDING_X - markerInlineWidth)),
    minContentWidth,
    preferredContentWidth: null,
  };
}

const textVerticalMetricsCache = new Map<string, TextVerticalMetrics>();
let verticalMetricsFontsListenerBound = false;

function bindVerticalMetricsFontsListener() {
  if (verticalMetricsFontsListenerBound || typeof document === 'undefined' || !document.fonts?.addEventListener) return;
  verticalMetricsFontsListenerBound = true;
  document.fonts.addEventListener('loadingdone', () => {
    bumpMindFontLayoutEpoch();
  });
}

/**
 * 解析 canvas font 字符串（buildCanvasFont 产物或 ctx.font 归一化结果），
 * 供 DOM 基线探针使用。canvas getter 会省略 normal 的 style/weight，需容错。
 */
function parseCanvasFontString(font: string): {
  fontStyle: 'normal' | 'italic';
  fontWeight: number;
  fontSizePx: number;
  fontFamily: string;
} | null {
  const match = /^\s*(?:(italic|oblique|normal)\s+)?(?:(normal|bold|\d{3})\s+)?([\d.]+)px\s+(.+)$/.exec(font);
  if (!match) return null;
  const fontStyle = match[1] === 'italic' || match[1] === 'oblique' ? 'italic' : 'normal';
  const fontWeight = match[2] === 'bold' ? 700 : Number.parseInt(match[2] ?? '400', 10) || 400;
  const fontSizePx = Number.parseFloat(match[3]);
  if (!Number.isFinite(fontSizePx) || fontSizePx <= 0) return null;
  return { fontStyle, fontWeight, fontSizePx, fontFamily: match[4].trim() };
}

export function measureTextVerticalMetrics(
  ctx: CanvasRenderingContext2D,
  options: {
    font: string;
    fontSizePx: number;
    lineHeightPx: number;
  }
): TextVerticalMetrics {
  const cacheKey = `${options.font}__${options.lineHeightPx}`;
  const cached = textVerticalMetricsCache.get(cacheKey);
  if (cached) return cached;

  bindVerticalMetricsFontsListener();

  ctx.save();
  ctx.font = options.font;
  ctx.textBaseline = 'alphabetic';
  const metrics = ctx.measureText('Mg');
  // 关键实测：同一段文字分别在 alphabetic / top 两种 textBaseline 下测墨迹 ascent，
  // 差值 = 画布 'top' 绘制锚点到字母基线的【真实】距离（不依赖任何字体元数据假设，
  // fontBoundingBoxAscent 与 Chromium 内部 'top' 锚点并不同源，直接用会整体偏移）。
  ctx.textBaseline = 'top';
  const metricsFromTopAnchor = ctx.measureText('Mg');
  ctx.restore();

  const measuredAscent =
    metrics.actualBoundingBoxAscent ||
    metrics.fontBoundingBoxAscent ||
    Math.ceil(options.fontSizePx * 0.8);
  const measuredDescent =
    metrics.actualBoundingBoxDescent ||
    metrics.fontBoundingBoxDescent ||
    Math.max(1, Math.ceil(options.fontSizePx * 0.2));
  const contentHeightPx = Math.max(1, measuredAscent + measuredDescent);
  const fontAscentPx = metrics.fontBoundingBoxAscent || measuredAscent;
  const fontDescentPx = metrics.fontBoundingBoxDescent || measuredDescent;

  const topAnchorToBaselinePx =
    Number.isFinite(metrics.actualBoundingBoxAscent) && Number.isFinite(metricsFromTopAnchor.actualBoundingBoxAscent)
      ? metrics.actualBoundingBoxAscent - metricsFromTopAnchor.actualBoundingBoxAscent
      : fontAscentPx;

  /**
   * 目标基线位置 = DOM 行盒的真实基线（探针实测，含浏览器 strut 半行距模型），
   * 绘制锚点（textBaseline='top'）= 目标基线 - 实测锚点距离。
   * 两个量都来自实测，canvas 字形与 DOM（编辑态）字形严格落在同一条基线上，
   * 对字体、系统、字号无假设。DOM 不可用（SSR 等）时退回字体元数据半行距模型。
   */
  const parsedFont = parseCanvasFontString(options.font);
  let baselineTargetPx: number;
  if (typeof document !== 'undefined' && parsedFont) {
    baselineTargetPx = getDomTextBaselineMetrics({
      fontFamily: parsedFont.fontFamily,
      fontSizePx: parsedFont.fontSizePx,
      fontWeight: parsedFont.fontWeight,
      fontStyle: parsedFont.fontStyle,
      lineHeightPx: options.lineHeightPx,
    }).baselineOffsetPx;
  } else {
    baselineTargetPx = (options.lineHeightPx - (fontAscentPx + fontDescentPx)) / 2 + fontAscentPx;
  }
  const topLeadingPx = baselineTargetPx - topAnchorToBaselinePx;

  const verticalMetrics = {
    ascentPx: measuredAscent,
    descentPx: measuredDescent,
    contentHeightPx,
    topLeadingPx,
    // 绘制锚点（textBaseline='top'）到字母基线的实测距离
    baselineOffsetPx: topAnchorToBaselinePx,
    fontAscentPx,
    fontDescentPx,
  } satisfies TextVerticalMetrics;
  textVerticalMetricsCache.set(cacheKey, verticalMetrics);
  return verticalMetrics;
}

export function measureDomTextTopOffset(options: {
  fontFamily: string;
  fontSizePx: number;
  fontWeight: number;
  fontStyle: 'normal' | 'italic';
  lineHeightPx: number;
  letterSpacingPx?: number;
}) {
  if (typeof document === 'undefined') {
    return Math.max(0, (options.lineHeightPx - options.fontSizePx) / 2);
  }
  const cacheKey = JSON.stringify(options);
  const cached = domTextTopOffsetCache.get(cacheKey);
  if (cached != null) return cached;

  const wrapper = document.createElement('div');
  wrapper.style.position = 'fixed';
  wrapper.style.left = '-10000px';
  wrapper.style.top = '0';
  wrapper.style.visibility = 'hidden';
  wrapper.style.pointerEvents = 'none';
  wrapper.style.whiteSpace = 'pre';
  wrapper.style.margin = '0';
  wrapper.style.padding = '0';
  wrapper.style.border = '0';
  wrapper.style.fontFamily = options.fontFamily;
  wrapper.style.fontSize = `${options.fontSizePx}px`;
  wrapper.style.fontWeight = `${options.fontWeight}`;
  wrapper.style.fontStyle = options.fontStyle;
  wrapper.style.lineHeight = `${options.lineHeightPx}px`;
  wrapper.style.letterSpacing = `${options.letterSpacingPx ?? 0}px`;

  const textNode = document.createTextNode('Mg');
  wrapper.appendChild(textNode);
  document.body.appendChild(wrapper);

  const range = document.createRange();
  range.selectNodeContents(textNode);
  const wrapperRect = wrapper.getBoundingClientRect();
  const rangeRect = range.getBoundingClientRect();
  const topOffset = Math.max(0, rangeRect.top - wrapperRect.top);

  document.body.removeChild(wrapper);
  domTextTopOffsetCache.set(cacheKey, topOffset);
  return topOffset;
}

export function getNodeTextStyle(
  node: MindNodeLike | null | undefined,
  options?: { doc?: any; nodeId?: string | null; richText?: RichTextDocument }
): NodeTextStyle {
  const richText = options?.richText ?? peekNodeRichText(node);
  const firstBlock = richText.blocks[0];
  const uniformFontFamily = getUniformExplicitInlineMark(richText, 'fontFamily');
  const uniformFontSize = getUniformExplicitInlineMark(richText, 'fontSize');
  const uniformBold = getUniformExplicitInlineMark(richText, 'bold');
  const uniformItalic = getUniformExplicitInlineMark(richText, 'italic');
  const uniformColor = getUniformExplicitInlineMark(richText, 'color');
  const defaults = buildDefaultNodeTextStyle(options?.doc, options?.nodeId);
  const fontFamily = uniformFontFamily ?? defaults.fontFamily;
  const fontSizePx = uniformFontSize ?? defaults.fontSizePx;
  const fontWeight = uniformBold === true ? 700 : uniformBold === false ? 400 : defaults.fontWeight;
  const fontStyle = uniformItalic === true ? 'italic' : uniformItalic === false ? 'normal' : defaults.fontStyle;
  const lineHeightPx = Math.max(NODE_LINE_HEIGHT, Math.ceil(fontSizePx * 1.3));
  return {
    fontFamily,
    fontSizePx,
    fontWeight,
    fontStyle,
    lineHeightPx,
    color: uniformColor ?? defaults.color,
    textAlign: firstBlock?.align ?? defaults.textAlign,
    letterSpacingPx: 0,
    canvasFontString: buildCanvasFont({ fontFamily, fontSizePx, fontWeight, fontStyle }),
  };
}

export function measureNodeTextLayout(
  ctx: CanvasRenderingContext2D,
  input: string | RichTextDocument,
  cache?: Map<string, NodeTextLayout>,
  options?: { maxWidth?: number; baseStyle?: NodeTextStyle; minContentWidth?: number }
): NodeTextLayout {
  const richText = typeof input === 'string' ? { blocks: [{ align: 'left', inlines: [{ text: input }] }] } : input;
  const baseStyle =
    options?.baseStyle ??
    ({
      fontFamily: NODE_DEFAULT_FONT_FAMILY,
      fontSizePx: NODE_DEFAULT_FONT_SIZE,
      fontWeight: 400,
      fontStyle: 'normal',
      lineHeightPx: NODE_LINE_HEIGHT,
      color: '#1f2937',
      textAlign: 'left',
      letterSpacingPx: 0,
      canvasFontString: NODE_FONT,
    } satisfies NodeTextStyle);
  const maxWidth = options?.maxWidth ?? NODE_CONTENT_MAX_W;
  const minContentWidth = Math.max(1, options?.minContentWidth ?? NODE_TEXT_MIN_WIDTH_PX);
  const richTextKey = typeof input === 'string' ? input : getRichTextLayoutCacheKey(richText);
  const baseStyleKey = [
    baseStyle.fontFamily,
    baseStyle.fontSizePx,
    baseStyle.fontWeight,
    baseStyle.fontStyle,
    baseStyle.lineHeightPx,
    baseStyle.color,
    baseStyle.textAlign,
    baseStyle.letterSpacingPx,
  ].join('|');
  const key = `${mindFontLayoutEpoch}::${richTextKey}::${baseStyleKey}::${maxWidth}::${minContentWidth}`;
  const cached = cache?.get(key);
  if (cached) return cached;

  const tokens = richText.blocks.flatMap((block, blockIndex) => {
    const blockTokens = block.inlines.flatMap((inline) => splitInlineToTokens(inline));
    if (!blockTokens.length) blockTokens.push(createInlineToken('', inlineMarksWithDefaults(undefined, baseStyle)));
    if (blockIndex < richText.blocks.length - 1) {
      blockTokens.push({ text: '\n', marks: inlineMarksWithDefaults(undefined, baseStyle), isNewline: true });
    }
    return blockTokens.map((token) => ({ ...token, align: block.align ?? baseStyle.textAlign }));
  });

  const richLines: RichTextLine[] = [];
  let currentLine = createEmptyRichLine(baseStyle.textAlign, baseStyle.lineHeightPx);

  for (const token of tokens) {
    if (token.isNewline) {
      currentLine.align = token.align;
      finalizeRichLine(currentLine, richLines, baseStyle.lineHeightPx);
      currentLine = createEmptyRichLine(token.align, baseStyle.lineHeightPx);
      continue;
    }
    const segment = createMeasuredSegment(ctx, token.text, token.marks, baseStyle);
    let appendPreview = previewRichLineAppend(ctx, currentLine, segment);
    // Match CSS Text L3 `white-space: pre-wrap`: trailing ASCII spaces hang at line end
    // rather than wrapping onto the start of the next line.
    const isHangingTrailingSpace = token.text === ' ' && currentLine.segments.length > 0;
    if (!isHangingTrailingSpace && currentLine.segments.length > 0 && currentLine.width + appendPreview.addedWidth > maxWidth) {
      finalizeRichLine(currentLine, richLines, baseStyle.lineHeightPx);
      currentLine = createEmptyRichLine(token.align, baseStyle.lineHeightPx);
      appendPreview = previewRichLineAppend(ctx, currentLine, segment);
    }
    currentLine.align = token.align;
    applyRichLineAppend(currentLine, segment, appendPreview);
    currentLine.height = Math.max(currentLine.height, Math.max(baseStyle.lineHeightPx, Math.ceil(segment.fontSize * 1.3)));
  }
  finalizeRichLine(currentLine, richLines, baseStyle.lineHeightPx);

  const lines = richLines.map((line) => line.segments.map((segment) => segment.text).join(''));
  const contentWidth = richLines.reduce((max, line) => {
    const lastSeg = line.segments[line.segments.length - 1];
    let rightOverhang = 0;
    if (lastSeg && lastSeg.text && (lastSeg.marks?.italic === true || (lastSeg.marks?.italic !== false && baseStyle.fontStyle === 'italic'))) {
      ctx.save();
      ctx.font = lastSeg.font;
      const m = ctx.measureText(normalizeMeasurableCanvasText(lastSeg.text));
      ctx.restore();
      if (Number.isFinite(m.actualBoundingBoxRight)) {
        rightOverhang = clamp(m.actualBoundingBoxRight - m.width, 0, 6);
      }
    }
    return Math.max(max, line.width + rightOverhang);
  }, 0);
  const lineHeight = richLines.reduce((max, line) => Math.max(max, line.height), baseStyle.lineHeightPx);
  const totalLinesHeight = richLines.reduce((sum, line) => sum + line.height, 0);
  const resolvedContentWidth = Math.min(
    NODE_W_HARD_MAX - NODE_PADDING_X,
    Math.max(minContentWidth, Math.ceil(contentWidth))
  );
  const resolvedContentHeight = Math.min(NODE_H_HARD_MAX, Math.max(lineHeight, totalLinesHeight));

  const layout = {
    lines,
    richLines,
    w: clamp(Math.max(minContentWidth, contentWidth) + NODE_PADDING_X, EMPTY_NODE_MIN_W, NODE_W_HARD_MAX),
    h: clamp(resolvedContentHeight + NODE_PADDING_Y, NODE_LINE_HEIGHT + NODE_PADDING_Y, NODE_H_HARD_MAX),
    contentWidth: resolvedContentWidth,
    contentHeight: resolvedContentHeight,
    lineCount: richLines.length,
    lineHeight,
    wrapMode: 'anywhere' as const,
  } satisfies NodeTextLayout;

  cache?.set(key, layout);
  return layout;
}

function getRichTextLayoutCacheKey(richText: RichTextDocument) {
  const cachedKey = richTextLayoutKeyCache.get(richText);
  if (cachedKey) return cachedKey;
  const key = JSON.stringify(richText);
  richTextLayoutKeyCache.set(richText, key);
  return key;
}

export function computeNodeTextGeometry(
  ctx: CanvasRenderingContext2D,
  textLayout: NodeTextLayout,
  baseStyle: NodeTextStyle,
  image?: MindNodeImage | null
): NodeTextGeometry {
  const verticalMetrics = measureTextVerticalMetrics(ctx, {
    font: baseStyle.canvasFontString,
    fontSizePx: baseStyle.fontSizePx,
    lineHeightPx: baseStyle.lineHeightPx,
  });
  const imageBlockHeight = image ? image.height + NODE_IMAGE_TEXT_GAP : 0;
  const textLineBoxHeight = Math.max(baseStyle.lineHeightPx, textLayout.contentHeight);
  const contentBoxTop = imageBlockHeight;
  const contentBoxHeight = textLineBoxHeight + NODE_TEXT_INSET_Y * 2;
  const textLineBoxTop = contentBoxTop + (contentBoxHeight - textLineBoxHeight) / 2;
  return {
    imageBlockHeight,
    contentBoxTop,
    contentBoxHeight,
    textLineBoxTop,
    textLineBoxHeight,
    textGlyphTop: textLineBoxTop + verticalMetrics.topLeadingPx,
    textGlyphHeight: Math.max(verticalMetrics.contentHeightPx, textLayout.lineCount * verticalMetrics.contentHeightPx),
    verticalMetrics,
  };
}

export function measureNodeVisualLayout(
  ctx: CanvasRenderingContext2D,
  node: MindNodeLike,
  cache?: Map<string, NodeTextLayout>,
  options?: { richText?: RichTextDocument; maxTextWidth?: number; doc?: any; nodeId?: string | null; collapseEmptyText?: boolean }
): NodeVisualLayout {
  const richText = options?.richText ?? peekNodeRichText(node);
  const baseStyle = getNodeTextStyle(node, { doc: options?.doc, nodeId: options?.nodeId, richText });
  const image = getNodeImage(node);
  const markerRow = measureNodeMarkerRow(node);
  const markerIW = markerRow.inlineWidth;
  const accessoryIW = measureNodeAccessories(node).inlineWidth;
  const styleContext: NodeWidthStyleContext = {
    doc: options?.doc,
    nodeId: options?.nodeId,
    markerInlineWidth: markerIW + accessoryIW,
    baseStyle,
  };
  const widthConstraint = resolveNodeContentWidthConstraint(node, richText, image, styleContext);
  const textLayout = measureNodeTextLayout(ctx, richText, cache, {
    maxWidth: options?.maxTextWidth ?? widthConstraint.maxWidth,
    baseStyle,
    minContentWidth: widthConstraint.minContentWidth,
  });
  const textGeometry = computeNodeTextGeometry(ctx, textLayout, baseStyle, image);

  const shouldCollapseText = !!options?.collapseEmptyText && isRichTextFullyEmpty(richText) && !!image;
  if (shouldCollapseText) {
    textGeometry.imageBlockHeight = image!.height;
    textGeometry.contentBoxTop = image!.height;
    textGeometry.contentBoxHeight = 0;
    textGeometry.textLineBoxTop = image!.height;
    textGeometry.textLineBoxHeight = 0;
    textGeometry.textGlyphTop = image!.height;
    textGeometry.textGlyphHeight = 0;
  }

  const minNodeWidth = getNodeMinimumWidth(node, richText, image, styleContext);
  const labelRowWidth = measureNodeLabelRowWidth(ctx, node);
  const width = clamp(
    Math.max(
      Math.max(textLayout.contentWidth, image?.width ?? 0) + NODE_PADDING_X + markerIW + accessoryIW,
      labelRowWidth
    ),
    minNodeWidth,
    NODE_W_HARD_MAX
  );
  const textOffsetY = textGeometry.textLineBoxTop;
  const textHeight = textGeometry.textLineBoxHeight;
  const bodyHeight = shouldCollapseText
    ? clamp(image!.height + NODE_PADDING_Y, baseStyle.lineHeightPx + NODE_PADDING_Y, NODE_H_HARD_MAX)
    : clamp(
      textGeometry.contentBoxTop + textGeometry.contentBoxHeight,
      baseStyle.lineHeightPx + NODE_PADDING_Y,
      NODE_H_HARD_MAX
    );
  const labelBandHeight = getNodeLabelBandHeight(node);
  const height = bodyHeight + labelBandHeight;
  return {
    textLayout,
    image,
    width,
    height,
    bodyHeight,
    textGeometry,
    textOffsetY,
    textHeight,
    markerInlineWidth: markerIW,
    accessoryInlineWidth: accessoryIW,
  };
}

type InlineToken = {
  text: string;
  marks: RichTextMarks;
  isNewline?: boolean;
};

function inlineMarksWithDefaults(marks: RichTextMarks | undefined, baseStyle: NodeTextStyle): RichTextMarks {
  return {
    ...marks,
    color: marks?.color ?? baseStyle.color,
    fontFamily: marks?.fontFamily ?? baseStyle.fontFamily,
    fontSize: marks?.fontSize ?? baseStyle.fontSizePx,
  };
}

function createInlineToken(text: string, marks: RichTextMarks): InlineToken {
  return { text, marks };
}

function splitInlineToTokens(inline: RichTextInline): InlineToken[] {
  const chars = segmentGraphemes(inline.text ?? '');
  if (!chars.length) return [];
  return chars.map((char) =>
    char === '\n' || char === '\r\n' || char === '\r'
      ? { text: '\n', marks: { ...(inline.marks ?? {}) }, isNewline: true }
      : createInlineToken(char, { ...(inline.marks ?? {}) })
  );
}

function createMeasuredSegment(
  ctx: CanvasRenderingContext2D,
  text: string,
  marks: RichTextMarks,
  baseStyle: NodeTextStyle
): RichTextLineSegment {
  const fontFamily = marks.fontFamily ?? baseStyle.fontFamily;
  const fontSize = marks.fontSize ?? baseStyle.fontSizePx;
  const font = getInlineFont(marks, fontFamily, fontSize, baseStyle.fontWeight, baseStyle.fontStyle);
  ctx.save();
  ctx.font = font;
  const width = ctx.measureText(normalizeMeasurableCanvasText(text)).width;
  ctx.restore();
  return {
    text,
    width,
    font,
    fontSize,
    color: marks.color ?? baseStyle.color,
    marks,
  };
}

function areRichTextMarksEqual(a: RichTextMarks | undefined, b: RichTextMarks | undefined) {
  if (a === b) return true;
  return (
    !!a?.bold === !!b?.bold &&
    !!a?.italic === !!b?.italic &&
    !!a?.underline === !!b?.underline &&
    !!a?.strike === !!b?.strike &&
    (a?.color ?? undefined) === (b?.color ?? undefined) &&
    (a?.fontFamily ?? undefined) === (b?.fontFamily ?? undefined) &&
    (a?.fontSize ?? undefined) === (b?.fontSize ?? undefined)
  );
}

function areRichLineSegmentStylesEqual(a: RichTextLineSegment | undefined, b: RichTextLineSegment) {
  if (!a) return false;
  return (
    a.font === b.font &&
    a.color === b.color &&
    areRichTextMarksEqual(a.marks, b.marks)
  );
}

function measureRichSegmentTextWidth(ctx: CanvasRenderingContext2D, font: string, text: string) {
  ctx.save();
  ctx.font = font;
  const width = ctx.measureText(normalizeMeasurableCanvasText(text)).width;
  ctx.restore();
  return width;
}

function previewRichLineAppend(
  ctx: CanvasRenderingContext2D,
  line: RichTextLine,
  segment: RichTextLineSegment
) {
  const previous = line.segments[line.segments.length - 1];
  if (!areRichLineSegmentStylesEqual(previous, segment)) {
    return {
      mergeWithPrevious: false,
      addedWidth: segment.width,
      mergedWidth: segment.width,
    };
  }
  const mergedWidth = measureRichSegmentTextWidth(ctx, previous.font, previous.text + segment.text);
  const previousWidth = measureRichSegmentTextWidth(ctx, previous.font, previous.text);
  return {
    mergeWithPrevious: true,
    addedWidth: mergedWidth - previousWidth,
    mergedWidth,
  };
}

function applyRichLineAppend(
  line: RichTextLine,
  segment: RichTextLineSegment,
  preview: { mergeWithPrevious: boolean; addedWidth: number; mergedWidth: number }
) {
  if (!preview.mergeWithPrevious) {
    line.segments.push(segment);
    line.width += segment.width;
    return;
  }
  const previous = line.segments[line.segments.length - 1];
  if (!previous) {
    line.segments.push(segment);
    line.width += segment.width;
    return;
  }
  previous.text += segment.text;
  previous.width = preview.mergedWidth;
  line.width += preview.addedWidth;
}

function createEmptyRichLine(align: RichTextAlign, height: number): RichTextLine {
  return {
    align,
    segments: [],
    width: 0,
    height,
  };
}

function finalizeRichLine(line: RichTextLine, lines: RichTextLine[], fallbackHeight: number) {
  if (line.segments.length === 0) {
    lines.push({
      align: line.align,
      segments: [
        {
          text: '',
          width: 0,
          font: NODE_FONT,
          fontSize: NODE_DEFAULT_FONT_SIZE,
          color: '#1f2937',
          marks: undefined,
        },
      ],
      width: 0,
      height: fallbackHeight,
    });
    return;
  }
  const mergedSegments: RichTextLineSegment[] = [];
  for (const segment of line.segments) {
    const previous = mergedSegments[mergedSegments.length - 1];
    if (
      previous &&
      previous.font === segment.font &&
      previous.color === segment.color &&
      areRichTextMarksEqual(previous.marks, segment.marks)
    ) {
      previous.text += segment.text;
      previous.width += segment.width;
    } else {
      mergedSegments.push({ ...segment });
    }
  }
  lines.push({
    align: line.align,
    segments: mergedSegments,
    width: line.width,
    height: Math.max(fallbackHeight, line.height),
  });
}
