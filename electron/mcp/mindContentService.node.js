import path from 'node:path';
import { readAmindFile } from '../amind/amindFileService.node.js';
import { readXmindAsAmindDoc } from '../amind/xmindFileService.node.js';
import { structuralChildIds, remapSummariesByChildren, createSummaryTransition, createMoveSummaryTransition } from '../amind/summaryTransition.js';
import {
  assertValidMindMarkerKey,
  getMindMarkerMeta,
  normalizeMindMarkerKeys,
  upsertMindMarkerKey,
} from '../../src/mind/markerRegistry.js';

export const MIND_STYLE_PRESETS = {
  fillPresets: ['rough-hachure', 'rough-cross', 'rough-dots', 'solid', 'none'],
  borderPresets: ['clean', 'rough-solid', 'rough-dashed', 'none'],
  strokeWidthPx: [1, 2, 3, 4, 6],
  fontSizes: [12, 14, 16, 18, 20, 24, 28, 32, 36, 48],
  textAligns: ['left', 'center', 'right'],
  fontStyles: ['normal', 'italic'],
  richTextMarks: ['bold', 'italic', 'underline', 'strike', 'color', 'fontSize', 'fontFamily'],
  colorSwatches: [
    '#ffffff',
    'rgba(0, 0, 0, 0)',
    '#000000',
    '#EEEEEE',
    '#111111',
    '#eab308',
    '#f97316',
    '#ef4444',
    '#D02F48',
    '#8b5cf6',
    '#3b82f6',
    '#14b8a6',
    '#22c55e',
    '#D0D0D0',
  ],
  recommendedReviewHighlightColors: {
    textBlue: '#2563eb',
    textRed: '#dc2626',
    textAmber: '#d97706',
    textGreen: '#16a34a',
    textPurple: '#7c3aed',
    nodeFillAmber: '#fef3c7',
    nodeFillRed: '#fee2e2',
    nodeFillBlue: '#dbeafe',
    nodeFillGreen: '#dcfce7',
  },
};

const VALID_FILL_PRESETS = new Set(MIND_STYLE_PRESETS.fillPresets);
const VALID_BORDER_PRESETS = new Set(MIND_STYLE_PRESETS.borderPresets);
const VALID_TEXT_ALIGNS = new Set(MIND_STYLE_PRESETS.textAligns);
const VALID_FONT_STYLES = new Set(MIND_STYLE_PRESETS.fontStyles);

function createInvalidArgError(message, details) {
  const error = new Error(message);
  error.code = 'INVALID_ARGUMENT';
  error.recoverable = true;
  error.retryAllowed = true;
  if (details !== undefined) error.details = details;
  return error;
}

function sameJsonValue(a, b) {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

function sanitizeColorString(value, fieldName) {
  if (typeof value !== 'string') {
    throw createInvalidArgError(`${fieldName} must be a non-empty CSS color string`);
  }
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 64) {
    throw createInvalidArgError(`${fieldName} must be a valid CSS color string`);
  }
  return trimmed;
}

function sanitizeRichTextMarks(rawMarks) {
  if (rawMarks == null) return undefined;
  if (typeof rawMarks !== 'object' || Array.isArray(rawMarks)) {
    throw createInvalidArgError('marks must be an object');
  }
  const out = {};
  for (const boolKey of ['bold', 'italic', 'underline', 'strike']) {
    if (rawMarks[boolKey] === true || rawMarks[boolKey] === false) {
      out[boolKey] = rawMarks[boolKey];
    } else if (rawMarks[boolKey] !== undefined && rawMarks[boolKey] !== null) {
      throw createInvalidArgError(`marks.${boolKey} must be a boolean`);
    }
  }
  if (rawMarks.color !== undefined && rawMarks.color !== null) {
    out.color = sanitizeColorString(rawMarks.color, 'marks.color');
  }
  if (rawMarks.fontFamily !== undefined && rawMarks.fontFamily !== null) {
    if (typeof rawMarks.fontFamily !== 'string' || !rawMarks.fontFamily.trim()) {
      throw createInvalidArgError('marks.fontFamily must be a non-empty string');
    }
    out.fontFamily = rawMarks.fontFamily.trim();
  }
  if (rawMarks.fontSize !== undefined && rawMarks.fontSize !== null) {
    const size = Number(rawMarks.fontSize);
    if (!Number.isFinite(size) || size < 8 || size > 96) {
      throw createInvalidArgError('marks.fontSize must be a number between 8 and 96');
    }
    out.fontSize = Math.round(size);
  }
  return Object.keys(out).length ? out : undefined;
}

export function normalizeRichTextDocument(doc) {
  const rawBlocks = Array.isArray(doc?.blocks) ? doc.blocks : [];
  const blocks = rawBlocks.map((block) => {
    const align = typeof block?.align === 'string' && VALID_TEXT_ALIGNS.has(block.align) ? block.align : 'left';
    const inlines = [];
    for (const inline of Array.isArray(block?.inlines) ? block.inlines : []) {
      const text = typeof inline?.text === 'string' ? inline.text : String(inline?.text ?? '');
      const marks = sanitizeRichTextMarks(inline?.marks);
      if (!inlines.length) {
        inlines.push(marks ? { text, marks } : { text });
        continue;
      }
      const prev = inlines[inlines.length - 1];
      if (sameJsonValue(prev.marks, marks)) {
        prev.text += text;
      } else {
        inlines.push(marks ? { text, marks } : { text });
      }
    }
    return {
      align,
      inlines: inlines.length ? inlines : [{ text: '' }],
    };
  });
  return {
    blocks: blocks.length ? blocks : [{ align: 'left', inlines: [{ text: '' }] }],
  };
}

export function richTextDocumentFromPlain(plain, align = 'left') {
  const safeAlign = VALID_TEXT_ALIGNS.has(align) ? align : 'left';
  const lines = String(plain ?? '').replace(/\r\n?/g, '\n').split('\n');
  return normalizeRichTextDocument({
    blocks: lines.map((line) => ({
      align: safeAlign,
      inlines: [{ text: line }],
    })),
  });
}

export function richTextDocumentFromSegments(segments, align = 'left') {
  if (!Array.isArray(segments) || !segments.length) {
    throw createInvalidArgError('segments must be a non-empty array of { text, marks? }');
  }
  const safeAlign = VALID_TEXT_ALIGNS.has(align) ? align : 'left';
  const blocks = [{ align: safeAlign, inlines: [] }];
  for (const seg of segments) {
    if (!seg || typeof seg !== 'object' || Array.isArray(seg)) {
      throw createInvalidArgError('Each segment must be an object with text and optional marks');
    }
    const rawText = typeof seg.text === 'string' ? seg.text : String(seg.text ?? '');
    const marks = sanitizeRichTextMarks(seg.marks);
    const parts = rawText.replace(/\r\n?/g, '\n').split('\n');
    parts.forEach((part, partIdx) => {
      if (partIdx > 0) {
        blocks.push({ align: safeAlign, inlines: [] });
      }
      const currentBlock = blocks[blocks.length - 1];
      currentBlock.inlines.push(marks ? { text: part, marks: { ...marks } } : { text: part });
    });
  }
  return normalizeRichTextDocument({ blocks });
}

export function richTextDocumentToPlain(richText) {
  return normalizeRichTextDocument(richText).blocks
    .map((block) => block.inlines.map((inline) => inline.text).join(''))
    .join('\n');
}

export function getNodeRichTextDocument(node) {
  if (node?.richText && Array.isArray(node.richText.blocks)) {
    return normalizeRichTextDocument(cloneJson(node.richText));
  }
  return richTextDocumentFromPlain(getNodeText(node));
}

function applyHighlightsToRichTextDocument(baseDoc, highlights) {
  if (!Array.isArray(highlights) || !highlights.length) {
    throw createInvalidArgError('highlights must be a non-empty array of { match, marks, occurrence?, caseSensitive? }');
  }
  let current = normalizeRichTextDocument(baseDoc);
  let totalMatches = 0;

  for (const rule of highlights) {
    if (!rule || typeof rule !== 'object' || Array.isArray(rule)) {
      throw createInvalidArgError('Each highlight entry must be an object');
    }
    const matchText = typeof rule.match === 'string' ? rule.match : '';
    if (!matchText) {
      throw createInvalidArgError('highlight.match must be a non-empty string');
    }
    const nextMarks = sanitizeRichTextMarks(rule.marks);
    if (!nextMarks) {
      throw createInvalidArgError('highlight.marks must include at least one valid mark (e.g. color, bold, italic, underline, strike)');
    }
    const caseSensitive = rule.caseSensitive !== false;
    const occurrence = rule.occurrence ?? 'all';
    const targetOccurrence = occurrence === 'first'
      ? 1
      : occurrence === 'all'
        ? null
        : (Number.isInteger(occurrence) && occurrence >= 1 ? occurrence : (() => {
            throw createInvalidArgError('highlight.occurrence must be "all", "first", or a positive integer');
          })());
    const needle = caseSensitive ? matchText : matchText.toLowerCase();
    let seenOccurrence = 0;

    const nextBlocks = current.blocks.map((block) => {
      const chars = [];
      for (const inline of block.inlines) {
        for (let i = 0; i < inline.text.length; i += 1) {
          chars.push({
            ch: inline.text[i],
            marks: inline.marks ? { ...inline.marks } : undefined,
          });
        }
      }
      const linePlain = chars.map((c) => c.ch).join('');
      const haystack = caseSensitive ? linePlain : linePlain.toLowerCase();
      let cursor = 0;
      while (cursor <= haystack.length - needle.length) {
        const idx = haystack.indexOf(needle, cursor);
        if (idx === -1) break;
        seenOccurrence += 1;
        const shouldApply = targetOccurrence == null || seenOccurrence === targetOccurrence;
        if (shouldApply) {
          totalMatches += 1;
          for (let pos = idx; pos < idx + needle.length; pos += 1) {
            chars[pos].marks = { ...(chars[pos].marks || {}), ...nextMarks };
          }
        }
        cursor = idx + needle.length;
        if (targetOccurrence != null && seenOccurrence >= targetOccurrence) break;
      }
      return {
        align: block.align,
        inlines: chars.length
          ? chars.map((c) => (c.marks ? { text: c.ch, marks: c.marks } : { text: c.ch }))
          : [{ text: '' }],
      };
    });

    current = normalizeRichTextDocument({ blocks: nextBlocks });
  }

  return { richText: current, matchedHighlightCount: totalMatches };
}

function applyRichTextUpdateToNode(node, payload = {}) {
  const alignOverride = typeof payload.align === 'string'
    ? (VALID_TEXT_ALIGNS.has(payload.align)
        ? payload.align
        : (() => { throw createInvalidArgError(`Invalid align: ${payload.align}`); })())
    : null;

  let nextDoc = null;
  let matchedHighlightCount = null;

  if (payload.richText && typeof payload.richText === 'object') {
    nextDoc = normalizeRichTextDocument(payload.richText);
  } else if (Array.isArray(payload.segments)) {
    nextDoc = richTextDocumentFromSegments(payload.segments, alignOverride || 'left');
  } else if (Array.isArray(payload.highlights)) {
    let baseDoc;
    if (payload.text !== undefined) {
      baseDoc = richTextDocumentFromPlain(payload.text, alignOverride || 'left');
    } else if (payload.clearExistingMarks === true) {
      baseDoc = richTextDocumentFromPlain(getNodeText(node), alignOverride || 'left');
    } else {
      baseDoc = getNodeRichTextDocument(node);
    }
    const applied = applyHighlightsToRichTextDocument(baseDoc, payload.highlights);
    nextDoc = applied.richText;
    matchedHighlightCount = applied.matchedHighlightCount;
  } else if (payload.text !== undefined) {
    nextDoc = richTextDocumentFromPlain(payload.text, alignOverride || 'left');
  } else {
    throw createInvalidArgError('update_rich_text requires one of: highlights, segments, richText, or text');
  }

  if (alignOverride) {
    nextDoc = normalizeRichTextDocument({
      blocks: nextDoc.blocks.map((block) => ({ ...block, align: alignOverride })),
    });
  }

  const plain = richTextDocumentToPlain(nextDoc);
  node.richText = nextDoc;
  node.text = { plain };
  delete node.textLexical;
  delete node.textPlain;
  delete node.title;
  return { richText: nextDoc, plain, matchedHighlightCount };
}

function applyStylePatchToNode(node, stylePatch, { reset = false, overrideInlineTextMarks = false } = {}) {
  if (reset) {
    delete node.style;
  }
  if (stylePatch == null) {
    if (!reset) {
      throw createInvalidArgError('update_style requires style object or reset=true');
    }
    return node.style ?? null;
  }
  if (typeof stylePatch !== 'object' || Array.isArray(stylePatch)) {
    throw createInvalidArgError('style must be an object');
  }

  const nextStyle = node.style && typeof node.style === 'object' ? cloneJson(node.style) : {};
  const overriddenInlineKeys = new Set();

  if ('shape' in stylePatch) {
    if (stylePatch.shape === null) {
      delete nextStyle.shape;
    } else if (typeof stylePatch.shape === 'object' && !Array.isArray(stylePatch.shape)) {
      const shape = nextStyle.shape && typeof nextStyle.shape === 'object' ? { ...nextStyle.shape } : {};
      for (const [k, v] of Object.entries(stylePatch.shape)) {
        if (v === undefined) continue;
        if (v === null) {
          delete shape[k];
          continue;
        }
        if (k === 'fill' || k === 'stroke') {
          shape[k] = sanitizeColorString(v, `style.shape.${k}`);
        } else if (k === 'fillPreset') {
          if (!VALID_FILL_PRESETS.has(v)) {
            throw createInvalidArgError(`Invalid style.shape.fillPreset: ${v}. Allowed: ${MIND_STYLE_PRESETS.fillPresets.join(', ')}`);
          }
          shape.fillPreset = v;
        } else if (k === 'borderPreset') {
          if (!VALID_BORDER_PRESETS.has(v)) {
            throw createInvalidArgError(`Invalid style.shape.borderPreset: ${v}. Allowed: ${MIND_STYLE_PRESETS.borderPresets.join(', ')}`);
          }
          shape.borderPreset = v;
        } else if (k === 'strokeWidthPx') {
          const width = Number(v);
          if (!Number.isFinite(width) || width < 1 || width > 12) {
            throw createInvalidArgError('style.shape.strokeWidthPx must be a number between 1 and 12');
          }
          shape.strokeWidthPx = width;
        } else {
          throw createInvalidArgError(`Unsupported style.shape field: ${k}`);
        }
      }
      if (Object.keys(shape).length) nextStyle.shape = shape;
      else delete nextStyle.shape;
    } else {
      throw createInvalidArgError('style.shape must be an object or null');
    }
  }

  if ('text' in stylePatch) {
    if (stylePatch.text === null) {
      delete nextStyle.text;
    } else if (typeof stylePatch.text === 'object' && !Array.isArray(stylePatch.text)) {
      const text = nextStyle.text && typeof nextStyle.text === 'object' ? { ...nextStyle.text } : {};
      for (const [k, v] of Object.entries(stylePatch.text)) {
        if (v === undefined) continue;
        if (v === null) {
          if (k === 'bold') delete text.fontWeight;
          else if (k === 'italic') delete text.fontStyle;
          else delete text[k];
          continue;
        }
        if (k === 'color') {
          text.color = sanitizeColorString(v, 'style.text.color');
          overriddenInlineKeys.add('color');
        } else if (k === 'fontFamily') {
          if (typeof v !== 'string' || !v.trim()) throw createInvalidArgError('style.text.fontFamily must be a non-empty string');
          text.fontFamily = v.trim();
          overriddenInlineKeys.add('fontFamily');
        } else if (k === 'fontSizePx') {
          const size = Number(v);
          if (!Number.isFinite(size) || size < 8 || size > 96) {
            throw createInvalidArgError('style.text.fontSizePx must be a number between 8 and 96');
          }
          text.fontSizePx = Math.round(size);
          overriddenInlineKeys.add('fontSize');
        } else if (k === 'fontWeight') {
          const weight = Number(v);
          if (!Number.isFinite(weight) || weight < 100 || weight > 900) {
            throw createInvalidArgError('style.text.fontWeight must be a number between 100 and 900');
          }
          text.fontWeight = Math.round(weight);
          overriddenInlineKeys.add('bold');
        } else if (k === 'bold') {
          if (typeof v !== 'boolean') throw createInvalidArgError('style.text.bold must be a boolean');
          text.fontWeight = v ? 700 : 400;
          overriddenInlineKeys.add('bold');
        } else if (k === 'fontStyle') {
          if (!VALID_FONT_STYLES.has(v)) {
            throw createInvalidArgError(`Invalid style.text.fontStyle: ${v}. Allowed: normal, italic`);
          }
          text.fontStyle = v;
          overriddenInlineKeys.add('italic');
        } else if (k === 'italic') {
          if (typeof v !== 'boolean') throw createInvalidArgError('style.text.italic must be a boolean');
          text.fontStyle = v ? 'italic' : 'normal';
          overriddenInlineKeys.add('italic');
        } else if (k === 'textAlign') {
          if (!VALID_TEXT_ALIGNS.has(v)) {
            throw createInvalidArgError(`Invalid style.text.textAlign: ${v}. Allowed: left, center, right`);
          }
          text.textAlign = v;
        } else if (k === 'widthPx') {
          const w = Number(v);
          if (!Number.isFinite(w) || w < 40 || w > 2000) {
            throw createInvalidArgError('style.text.widthPx must be a number between 40 and 2000');
          }
          text.widthPx = Math.round(w);
        } else {
          throw createInvalidArgError(`Unsupported style.text field: ${k}`);
        }
      }
      if (Object.keys(text).length) nextStyle.text = text;
      else delete nextStyle.text;
    } else {
      throw createInvalidArgError('style.text must be an object or null');
    }
  }

  for (const key of Object.keys(stylePatch)) {
    if (key !== 'shape' && key !== 'text') {
      throw createInvalidArgError(`Unsupported style section: ${key}. Use style.shape and/or style.text.`);
    }
  }

  if (Object.keys(nextStyle).length) node.style = nextStyle;
  else delete node.style;

  if (overrideInlineTextMarks && overriddenInlineKeys.size && node.richText && Array.isArray(node.richText.blocks)) {
    const cleaned = normalizeRichTextDocument({
      blocks: node.richText.blocks.map((block) => ({
        ...block,
        inlines: (block.inlines || []).map((inline) => {
          if (!inline.marks) return inline;
          const nextMarks = { ...inline.marks };
          for (const key of overriddenInlineKeys) delete nextMarks[key];
          return Object.keys(nextMarks).length ? { text: inline.text, marks: nextMarks } : { text: inline.text };
        }),
      })),
    });
    node.richText = cleaned;
    delete node.textLexical;
  }

  return node.style ?? null;
}

export function cloneJson(value) {
  if (value == null || typeof value !== 'object') return value;
  if (typeof structuredClone === 'function') {
    try {
      return structuredClone(value);
    } catch {
      // Fallback for values containing non-cloneable fields.
    }
  }
  return JSON.parse(JSON.stringify(value));
}

export function getActiveBoard(doc, boardId) {
  const mind = doc?.mind;
  const resolvedBoardId = boardId || mind?.activeMindId || mind?.order?.[0];
  const board = resolvedBoardId ? mind?.minds?.[resolvedBoardId] : null;
  if (!board) throw new Error(`Mind board not found: ${resolvedBoardId || '<active>'}`);
  return { boardId: resolvedBoardId, board };
}

export function getNodeText(node) {
  if (!node || typeof node !== 'object') return '';
  if (typeof node.text === 'string') return node.text;
  if (typeof node.text?.plain === 'string') return node.text.plain;
  if (typeof node.textPlain === 'string') return node.textPlain;
  if (typeof node.title === 'string') return node.title;
  const richText = node.richText;
  if (Array.isArray(richText)) {
    return richText.map((run) => (typeof run?.text === 'string' ? run.text : '')).join('');
  }
  if (Array.isArray(richText?.blocks)) {
    return richText.blocks
      .map((block) => (Array.isArray(block?.inlines)
        ? block.inlines.map((inline) => (typeof inline?.text === 'string' ? inline.text : '')).join('')
        : ''))
      .join('\n');
  }
  return '';
}

export function getNodeNote(node) {
  if (!node || typeof node !== 'object') return null;
  const note = node.note ?? node.notes ?? node.remark ?? null;
  return typeof note === 'string' ? note : note == null ? null : cloneJson(note);
}

export function getImageSummary(node) {
  const summaries = [];
  if (node?.image && typeof node.image === 'object') {
    summaries.push({
      assetId: node.image.assetId ?? null,
      ext: node.image.ext ?? null,
      width: node.image.w ?? node.image.width ?? null,
      height: node.image.h ?? node.image.height ?? null,
    });
  }
  if (Array.isArray(node?.images)) {
    node.images.forEach((image) => {
      if (!image || typeof image !== 'object') return;
      summaries.push({
        assetId: image.assetId ?? null,
        ext: image.ext ?? null,
        width: image.w ?? image.width ?? null,
        height: image.h ?? image.height ?? null,
      });
    });
  }
  return summaries;
}

function findParentId(board, nodeId) {
  const directParentId = board?.nodes?.[nodeId]?.parentId;
  if (typeof directParentId === 'string' && directParentId) {
    const directParent = board?.nodes?.[directParentId];
    if (directParent && structuralChildIds(directParent).includes(nodeId)) {
      return directParentId;
    }
  }
  for (const [parentId, parent] of Object.entries(board?.nodes || {})) {
    if (structuralChildIds(parent).includes(nodeId)) return parentId;
  }
  return null;
}

export function serializeNode(board, nodeId, options = {}) {
  const node = board?.nodes?.[nodeId];
  if (!node) return null;
  const children = Array.isArray(node.children) ? node.children : [];
  const base = {
    id: nodeId,
    text: getNodeText(node),
    parentId: node.parentId ?? findParentId(board, nodeId),
    childIds: children,
    hasChildren: children.length > 0,
  };
  if (Number.isInteger(options.depth)) base.depth = options.depth;
  if (options.includeCollapsed) base.collapsed = !!node.collapsed;
  if (options.includeMarkers) {
    base.markers = Array.isArray(node.markers)
      ? [...node.markers]
      : (Array.isArray(node.markerKeys) ? [...node.markerKeys] : []);
  }
  if (options.includeLabels) {
    base.labels = getNormalizedNodeLabelList(node);
  }
  if (options.includeRichText) base.richText = getNodeRichTextDocument(node);
  if (options.includeStyle) base.style = cloneJson(node.style ?? null);
  if (options.includeNotes) base.note = getNodeNote(node);
  if (options.includeImages) {
    const images = getImageSummary(node);
    base.images = images;
    base.imageCount = images.length;
  }
  if (options.includeMetadata) {
    base.metadata = {
      collapsed: !!node.collapsed,
      icon: node.icon ?? null,
      markers: cloneJson(node.markers ?? node.markerKeys ?? null),
      labels: getNormalizedNodeLabelList(node),
      style: cloneJson(node.style ?? null),
      secrecy: cloneJson(node.secrecy ?? null),
      nodeKind: node.nodeKind ?? null,
    };
  }
  return base;
}

export function buildOutlineNode(board, nodeId, depth, maxDepth, budget = null, options = {}) {
  if (budget && budget.remaining <= 0) return null;
  const node = board?.nodes?.[nodeId];
  if (!node) return null;
  if (budget) budget.remaining -= 1;
  const result = {
    id: nodeId,
    text: getNodeText(node),
    childCount: Array.isArray(node.children) ? node.children.length : 0,
  };
  if (options.includeCollapsed) result.collapsed = !!node.collapsed;
  if (options.includeMarkers) {
    result.markers = Array.isArray(node.markers)
      ? [...node.markers]
      : (Array.isArray(node.markerKeys) ? [...node.markerKeys] : []);
  }
  if (options.includeLabels) {
    result.labels = getNormalizedNodeLabelList(node);
  }
  if (maxDepth == null || depth < maxDepth) {
    const children = (Array.isArray(node.children) ? node.children : [])
      .map((childId) => buildOutlineNode(board, childId, depth + 1, maxDepth, budget, options))
      .filter(Boolean);
    if (children.length) result.children = children;
  }
  return result;
}

export function getMindBoardNodeStatistics(board) {
  const nodes = board?.nodes && typeof board.nodes === 'object' ? board.nodes : {};
  const roots = Array.isArray(board?.roots) ? board.roots : [];
  const reachable = new Set();
  const visible = new Set();
  const visit = (nodeId, target, respectCollapsed) => {
    if (!nodeId || target.has(nodeId) || !nodes[nodeId]) return;
    target.add(nodeId);
    if (respectCollapsed && nodes[nodeId].collapsed === true) return;
    const children = Array.isArray(nodes[nodeId].children) ? nodes[nodeId].children : [];
    children.forEach((childId) => visit(childId, target, respectCollapsed));
  };
  roots.forEach((root) => {
    visit(root?.rootId, reachable, false);
    visit(root?.rootId, visible, true);
  });
  const totalNodeCount = Object.keys(nodes).length;
  return {
    nodeCount: reachable.size,
    reachableNodeCount: reachable.size,
    visibleNodeCount: visible.size,
    totalNodeCount,
    detachedNodeCount: Math.max(0, totalNodeCount - reachable.size),
  };
}

export function summarizeMindDoc(doc, options = {}) {
  const { boardId, board } = getActiveBoard(doc, options.boardId);
  const roots = Array.isArray(board.roots) ? board.roots : [];
  const statistics = getMindBoardNodeStatistics(board);
  const limit = Number.isInteger(options.limit) ? Math.max(1, options.limit) : null;
  const budget = limit == null ? null : { remaining: limit };
  const outlineRoots = roots
    .map((root) => buildOutlineNode(board, root.rootId, 0, options.depth, budget, options))
    .filter(Boolean);
  const countOutlineNodes = (nodes) => (Array.isArray(nodes) ? nodes : []).reduce(
    (total, node) => total + 1 + countOutlineNodes(node?.children),
    0,
  );
  const returnedNodeCount = countOutlineNodes(outlineRoots);
  return {
    title: doc?.manifest?.title ?? board?.title ?? null,
    boardId,
    ...statistics,
    returnedNodeCount,
    truncated: returnedNodeCount < statistics.reachableNodeCount,
    depth: Number.isInteger(options.depth) ? options.depth : null,
    limit,
    roots: outlineRoots,
  };
}

export function getMindDocNode(doc, nodeId, options = {}) {
  const { boardId, board } = getActiveBoard(doc, options.boardId);
  const node = serializeNode(board, nodeId, options);
  if (!node) throw new Error(`Node not found: ${nodeId}`);
  return { boardId, node };
}

export function getMindDocSubtree(doc, nodeId, options = {}) {
  const { boardId, board } = getActiveBoard(doc, options.boardId);
  const maxDepth = Number.isInteger(options.depth) ? options.depth : null;
  function walk(currentId, depth) {
    const node = serializeNode(board, currentId, options);
    if (!node) return null;
    if (maxDepth == null || depth < maxDepth) {
      node.children = node.childIds.map((childId) => walk(childId, depth + 1)).filter(Boolean);
    }
    return node;
  }
  const subtree = walk(nodeId, 0);
  if (!subtree) throw new Error(`Node not found: ${nodeId}`);
  const result = { boardId, subtree };
  const node = board.nodes?.[nodeId];
  const parentId = node?.parentId ?? findParentId(board, nodeId);
  if (options.includeAncestors === true) {
    const ancestors = [];
    let currentId = parentId;
    const seen = new Set();
    while (currentId && !seen.has(currentId)) {
      seen.add(currentId);
      const current = serializeNode(board, currentId, options);
      if (!current) break;
      ancestors.unshift(current);
      currentId = current.parentId;
    }
    result.ancestors = ancestors;
  }
  if (options.includeSiblings === true && parentId) {
    const parent = board.nodes?.[parentId];
    result.siblings = (Array.isArray(parent?.children) ? parent.children : [])
      .filter((siblingId) => siblingId !== nodeId)
      .map((siblingId) => serializeNode(board, siblingId, options))
      .filter(Boolean);
  }
  return result;
}

export function getMindDocNodes(doc, nodeIds, options = {}) {
  const { boardId, board } = getActiveBoard(doc, options.boardId);
  return {
    boardId,
    nodes: (Array.isArray(nodeIds) ? nodeIds : [])
      .map((nodeId) => serializeNode(board, nodeId, options))
      .filter(Boolean),
  };
}

export function getMindDocChildren(doc, nodeId, options = {}) {
  const { boardId, board } = getActiveBoard(doc, options.boardId);
  const node = board?.nodes?.[nodeId];
  if (!node) throw new Error(`Node not found: ${nodeId}`);
  return {
    boardId,
    parentId: nodeId,
    children: (Array.isArray(node.children) ? node.children : [])
      .map((childId) => serializeNode(board, childId, options))
      .filter(Boolean),
  };
}

export function getMindDocParentChain(doc, nodeId, options = {}) {
  const { boardId, board } = getActiveBoard(doc, options.boardId);
  if (!board?.nodes?.[nodeId]) throw new Error(`Node not found: ${nodeId}`);
  const chain = [];
  let currentId = nodeId;
  const seen = new Set();
  while (currentId && !seen.has(currentId)) {
    seen.add(currentId);
    const node = serializeNode(board, currentId, options);
    if (!node) break;
    chain.unshift(node);
    currentId = node.parentId;
  }
  return { boardId, nodeId, chain };
}

function collectReachableEntriesWithDepth(board, { parentId = null, includeSelf = false } = {}) {
  const nodes = board?.nodes && typeof board.nodes === 'object' ? board.nodes : {};
  const roots = Array.isArray(board?.roots) ? board.roots : [];
  const depthByNodeId = new Map();
  const ordered = [];
  const seen = new Set();

  const walkFull = (nodeId, depth) => {
    if (!nodeId || seen.has(nodeId) || !nodes[nodeId]) return;
    seen.add(nodeId);
    depthByNodeId.set(nodeId, depth);
    ordered.push({ nodeId, node: nodes[nodeId], depth });
    const children = Array.isArray(nodes[nodeId].children) ? nodes[nodeId].children : [];
    for (const childId of children) {
      walkFull(childId, depth + 1);
    }
  };
  for (const root of roots) {
    walkFull(root?.rootId, 0);
  }

  if (!parentId) return ordered;
  if (!nodes[parentId] || !depthByNodeId.has(parentId)) {
    throw createInvalidArgError(`Parent node not found in reachable tree: ${parentId}`);
  }
  const subtree = [];
  const subSeen = new Set();
  const walkSub = (nodeId, isRoot) => {
    if (!nodeId || subSeen.has(nodeId) || !nodes[nodeId]) return;
    subSeen.add(nodeId);
    if (!isRoot || includeSelf) {
      subtree.push({ nodeId, node: nodes[nodeId], depth: depthByNodeId.get(nodeId) ?? 0 });
    }
    const children = Array.isArray(nodes[nodeId].children) ? nodes[nodeId].children : [];
    for (const childId of children) {
      walkSub(childId, false);
    }
  };
  walkSub(parentId, true);
  return subtree;
}

function getNormalizedNodeMarkerList(node) {
  const raw = Array.isArray(node?.markers)
    ? node.markers
    : (Array.isArray(node?.markerKeys) ? node.markerKeys : []);
  return raw.map((item) => (typeof item === 'string' ? item.trim() : '')).filter(Boolean);
}

const MAX_MIND_NODE_LABELS = 12;
const MAX_MIND_NODE_LABEL_LENGTH = 24;

function normalizeMindNodeLabels(raw) {
  if (!Array.isArray(raw)) {
    throw createInvalidArgError('labels must be an array of strings');
  }
  const seen = new Set();
  const result = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const cleaned = item.replace(/\s+/g, ' ').trim().slice(0, MAX_MIND_NODE_LABEL_LENGTH);
    if (!cleaned || seen.has(cleaned)) continue;
    seen.add(cleaned);
    result.push(cleaned);
    if (result.length >= MAX_MIND_NODE_LABELS) break;
  }
  return result;
}

function getNormalizedNodeLabelList(node) {
  if (!Array.isArray(node?.labels)) return [];
  const seen = new Set();
  const result = [];
  for (const item of node.labels) {
    if (typeof item !== 'string') continue;
    const cleaned = item.replace(/\s+/g, ' ').trim().slice(0, MAX_MIND_NODE_LABEL_LENGTH);
    if (!cleaned || seen.has(cleaned)) continue;
    seen.add(cleaned);
    result.push(cleaned);
    if (result.length >= MAX_MIND_NODE_LABELS) break;
  }
  return result;
}

export function searchMindDocNodes(doc, query, options = {}) {
  const { boardId, board } = getActiveBoard(doc, options.boardId);
  const needle = typeof query === 'string' ? query.trim() : '';
  const textIncludes = typeof options.textIncludes === 'string' ? options.textIncludes.trim() : '';
  const noteIncludes = typeof options.noteIncludes === 'string' ? options.noteIncludes.trim() : '';

  const rawMarkerKeys = Array.isArray(options.markerKeys)
    ? options.markerKeys
    : (typeof options.markerKey === 'string' && options.markerKey.trim() ? [options.markerKey.trim()] : []);
  const markerKeys = rawMarkerKeys.map((key) => assertValidMindMarkerKey(key).key);

  const markerMatchMode = options.markerMatchMode ?? 'all';
  if (!['all', 'any', 'none'].includes(markerMatchMode)) {
    throw createInvalidArgError(`Invalid markerMatchMode: ${markerMatchMode}. Allowed: all, any, none`);
  }

  const rawLabels = Array.isArray(options.labels)
    ? options.labels
    : (typeof options.label === 'string' && options.label.trim() ? [options.label.trim()] : []);
  const filterLabels = rawLabels
    .map((item) => (typeof item === 'string' ? item.replace(/\s+/g, ' ').trim() : ''))
    .filter(Boolean);
  const labelMatchMode = options.labelMatchMode ?? 'all';
  if (!['all', 'any', 'none'].includes(labelMatchMode)) {
    throw createInvalidArgError(`Invalid labelMatchMode: ${labelMatchMode}. Allowed: all, any, none`);
  }

  const hasMinDepth = Number.isInteger(options.minDepth);
  const hasMaxDepth = Number.isInteger(options.maxDepth);
  const hasAnyFilter = Boolean(
    needle
    || textIncludes
    || noteIncludes
    || markerKeys.length
    || typeof options.hasMarkers === 'boolean'
    || filterLabels.length
    || typeof options.hasLabels === 'boolean'
    || typeof options.collapsed === 'boolean'
    || typeof options.hasChildren === 'boolean'
    || typeof options.hasNote === 'boolean'
    || typeof options.hasImage === 'boolean'
    || hasMinDepth
    || hasMaxDepth
    || options.parentId
    || options.countOnly === true
    || options.includeMarkerStats === true
    || options.includeLabelStats === true
  );
  if (!hasAnyFilter) {
    throw createInvalidArgError('Provide query or at least one filter (markerKeys, hasMarkers, labels, hasLabels, parentId, minDepth, maxDepth, collapsed, hasChildren, hasNote, countOnly, includeMarkerStats, includeLabelStats)');
  }

  const caseSensitive = options.caseSensitive === true;
  const normalizedNeedle = caseSensitive ? needle : needle.toLowerCase();
  const normalizedTextIncludes = caseSensitive ? textIncludes : textIncludes.toLowerCase();
  const normalizedNoteIncludes = caseSensitive ? noteIncludes : noteIncludes.toLowerCase();
  const countOnly = options.countOnly === true;
  const includeMarkerStats = options.includeMarkerStats === true || countOnly;
  const includeLabelStats = options.includeLabelStats === true;
  const limit = Math.max(1, Math.min(500, Number.parseInt(String(options.limit ?? 50), 10) || 50));
  const offset = Math.max(0, Number.parseInt(String(options.offset ?? 0), 10) || 0);

  const candidates = collectReachableEntriesWithDepth(board, {
    parentId: typeof options.parentId === 'string' && options.parentId.trim() ? options.parentId.trim() : null,
    includeSelf: options.includeSelf === true,
  });

  const matched = [];
  const byMarker = {};
  const byGroup = {};
  let markedCount = 0;
  let unmarkedCount = 0;
  const byLabel = {};
  let labeledCount = 0;
  let unlabeledCount = 0;

  for (const entry of candidates) {
    const { nodeId, node, depth } = entry;
    if (hasMinDepth && depth < options.minDepth) continue;
    if (hasMaxDepth && depth > options.maxDepth) continue;

    const childCount = Array.isArray(node.children) ? node.children.length : 0;
    if (typeof options.hasChildren === 'boolean' && (childCount > 0) !== options.hasChildren) continue;
    if (typeof options.collapsed === 'boolean' && (!!node.collapsed) !== options.collapsed) continue;

    const noteRaw = getNodeNote(node);
    const noteStr = typeof noteRaw === 'string' ? noteRaw : '';
    if (typeof options.hasNote === 'boolean' && (noteStr.trim().length > 0) !== options.hasNote) continue;

    if (typeof options.hasImage === 'boolean') {
      const hasImg = Boolean(node?.image) || (Array.isArray(node?.images) && node.images.length > 0);
      if (hasImg !== options.hasImage) continue;
    }

    const nodeMarkers = getNormalizedNodeMarkerList(node);
    if (typeof options.hasMarkers === 'boolean' && (nodeMarkers.length > 0) !== options.hasMarkers) continue;

    if (markerKeys.length) {
      if (markerMatchMode === 'all' && !markerKeys.every((key) => nodeMarkers.includes(key))) continue;
      if (markerMatchMode === 'any' && !markerKeys.some((key) => nodeMarkers.includes(key))) continue;
      if (markerMatchMode === 'none' && markerKeys.some((key) => nodeMarkers.includes(key))) continue;
    }

    const nodeLabels = getNormalizedNodeLabelList(node);
    if (typeof options.hasLabels === 'boolean' && (nodeLabels.length > 0) !== options.hasLabels) continue;

    if (filterLabels.length) {
      if (labelMatchMode === 'all' && !filterLabels.every((lbl) => nodeLabels.includes(lbl))) continue;
      if (labelMatchMode === 'any' && !filterLabels.some((lbl) => nodeLabels.includes(lbl))) continue;
      if (labelMatchMode === 'none' && filterLabels.some((lbl) => nodeLabels.includes(lbl))) continue;
    }

    if (needle || textIncludes || noteIncludes) {
      const text = getNodeText(node);
      const cmpText = caseSensitive ? text : text.toLowerCase();
      const cmpNote = caseSensitive ? noteStr : noteStr.toLowerCase();
      if (needle && !cmpText.includes(normalizedNeedle) && !cmpNote.includes(normalizedNeedle)) continue;
      if (textIncludes && !cmpText.includes(normalizedTextIncludes)) continue;
      if (noteIncludes && !cmpNote.includes(normalizedNoteIncludes)) continue;
    }

    matched.push(entry);

    if (includeMarkerStats) {
      if (nodeMarkers.length) {
        markedCount += 1;
        const groupsSeen = new Set();
        for (const key of nodeMarkers) {
          byMarker[key] = (byMarker[key] || 0) + 1;
          const groupKey = getMindMarkerMeta(key)?.groupKey || key.split(':')[0] || 'unknown';
          if (!groupsSeen.has(groupKey)) {
            groupsSeen.add(groupKey);
            byGroup[groupKey] = (byGroup[groupKey] || 0) + 1;
          }
        }
      } else {
        unmarkedCount += 1;
      }
    }

    if (includeLabelStats) {
      if (nodeLabels.length) {
        labeledCount += 1;
        for (const lbl of nodeLabels) {
          byLabel[lbl] = (byLabel[lbl] || 0) + 1;
        }
      } else {
        unlabeledCount += 1;
      }
    }
  }

  const totalMatchedCount = matched.length;
  const results = countOnly
    ? []
    : matched.slice(offset, offset + limit).map(({ nodeId, depth }) => serializeNode(board, nodeId, {
        depth,
        includeNotes: options.includeNotes === true,
        includeImages: options.includeImages === true,
        includeMetadata: options.includeMetadata === true,
        includeMarkers: options.includeMarkers === true || markerKeys.length > 0 || typeof options.hasMarkers === 'boolean',
        includeLabels: options.includeLabels === true || filterLabels.length > 0 || typeof options.hasLabels === 'boolean',
        includeCollapsed: options.includeCollapsed === true || typeof options.collapsed === 'boolean',
        includeRichText: options.includeRichText === true,
        includeStyle: options.includeStyle === true,
      }));

  const response = {
    boardId,
    query: needle || null,
    totalMatchedCount,
    returnedCount: results.length,
    truncated: !countOnly && offset + results.length < totalMatchedCount,
    results,
  };
  if (includeMarkerStats) {
    response.markerStats = {
      totalMatched: totalMatchedCount,
      markedCount,
      unmarkedCount,
      byMarker,
      byGroup,
    };
  }
  if (includeLabelStats) {
    response.labelStats = {
      totalMatched: totalMatchedCount,
      labeledCount,
      unlabeledCount,
      byLabel,
    };
  }
  return response;
}

export function findMindDocNodesByFilter(doc, options = {}) {
  return searchMindDocNodes(doc, options.query ?? '', options);
}

export function outlineToMarkdown(outline) {
  const lines = [];
  function walk(node, depth) {
    if (!node) return;
    lines.push(`${'  '.repeat(depth)}- ${node.text || '(空节点)'}`);
    if (Array.isArray(node.children)) {
      node.children.forEach((child) => walk(child, depth + 1));
    }
  }
  (outline?.roots || []).forEach((root) => walk(root, 0));
  return lines.join('\n');
}

let nodeIdSequence = 0;

function makeNodeId(board, base = 'mcp-node') {
  const timestamp = Date.now().toString(36);
  let id;
  do {
    nodeIdSequence += 1;
    id = `${base}-${timestamp}-${nodeIdSequence}`;
  } while (board.nodes?.[id]);
  return id;
}

function touchDoc(doc) {
  if (!doc.manifest || typeof doc.manifest !== 'object') doc.manifest = {};
  doc.manifest.updatedAt = new Date().toISOString();
  return doc;
}

function collectSubtreeIds(board, nodeId, result = []) {
  const seen = new Set(result), pending = [nodeId];
  while (pending.length) {
    const id = pending.pop();
    if (!board?.nodes?.[id]) continue;
    if (seen.has(id)) throw new Error(`Invalid repeated or circular node reference: ${id}`);
    seen.add(id); result.push(id);
    pending.push(...structuralChildIds(board.nodes[id]).reverse());
  }
  return result;
}

export function updateMindDocNodeText(doc, nodeId, text, options = {}) {
  const { boardId, board } = getActiveBoard(doc, options.boardId);
  const node = board?.nodes?.[nodeId];
  if (!node) throw new Error(`Node not found: ${nodeId}`);
  node.text = String(text ?? '');
  delete node.richText;
  delete node.textLexical;
  delete node.textPlain;
  delete node.title;
  touchDoc(doc);
  const result = { boardId, ok: true, nodeId, changedCount: 1, dirty: true };
  if (options.includeNode === true) {
    result.node = serializeNode(board, nodeId, options);
  }
  return result;
}

export function updateMindDocNodeNote(doc, nodeId, note, options = {}) {
  const { boardId, board } = getActiveBoard(doc, options.boardId);
  const node = board?.nodes?.[nodeId];
  if (!node) throw new Error(`Node not found: ${nodeId}`);
  node.note = String(note ?? '');
  touchDoc(doc);
  const result = { boardId, ok: true, nodeId, changedCount: 1, dirty: true };
  if (options.includeNode === true) {
    result.node = serializeNode(board, nodeId, options);
  }
  return result;
}

export function updateMindDocNodeMetadata(doc, nodeId, metadata = {}, options = {}) {
  const { boardId, board } = getActiveBoard(doc, options.boardId);
  const node = board?.nodes?.[nodeId];
  if (!node) throw new Error(`Node not found: ${nodeId}`);
  if (metadata && typeof metadata === 'object') {
    for (const [key, value] of Object.entries(metadata)) {
      if (value === undefined) continue;
      if (key === 'metadata') continue;
      node[key] = cloneJson(value);
    }
  }
  touchDoc(doc);
  const result = { boardId, ok: true, nodeId, changedCount: 1, dirty: true };
  if (options.includeNode === true) {
    result.node = serializeNode(board, nodeId, options);
  }
  return result;
}

export function updateMindDocNodeRichText(doc, nodeId, payload = {}, options = {}) {
  const { boardId, board } = getActiveBoard(doc, options.boardId ?? payload.boardId);
  const node = board?.nodes?.[nodeId];
  if (!node) throw new Error(`Node not found: ${nodeId}`);
  const applied = applyRichTextUpdateToNode(node, payload);
  touchDoc(doc);
  const result = {
    boardId,
    ok: true,
    nodeId,
    changedCount: 1,
    ...(applied.matchedHighlightCount != null ? { matchedHighlightCount: applied.matchedHighlightCount } : {}),
    dirty: true,
  };
  if (options.includeNode === true) {
    result.node = serializeNode(board, nodeId, { ...options, includeRichText: true });
  }
  return result;
}

export function updateMindDocNodeStyle(doc, nodeId, stylePatch, options = {}) {
  const { boardId, board } = getActiveBoard(doc, options.boardId);
  const node = board?.nodes?.[nodeId];
  if (!node) throw new Error(`Node not found: ${nodeId}`);
  applyStylePatchToNode(node, stylePatch, {
    reset: options.reset === true,
    overrideInlineTextMarks: options.overrideInlineTextMarks === true,
  });
  touchDoc(doc);
  const result = { boardId, ok: true, nodeId, changedCount: 1, dirty: true };
  if (options.includeNode === true) {
    result.node = serializeNode(board, nodeId, { ...options, includeStyle: true });
  }
  return result;
}

export function setMindDocNodeCollapsed(doc, nodeId, collapsed, options = {}) {
  const { boardId, board } = getActiveBoard(doc, options.boardId);
  const node = board?.nodes?.[nodeId];
  if (!node) throw new Error(`Node not found: ${nodeId}`);
  if (typeof collapsed !== 'boolean') {
    throw createInvalidArgError('collapsed must be a boolean');
  }
  const recursive = options.recursive === true;
  const affectedNodeIds = [];
  const visit = (id) => {
    const current = board.nodes?.[id];
    if (!current) return;
    const hasChildren = Array.isArray(current.children) && current.children.length > 0;
    const nextCollapsed = collapsed && hasChildren;
    const prevCollapsed = !!current.collapsed;
    if (prevCollapsed !== nextCollapsed) {
      if (nextCollapsed) current.collapsed = true;
      else delete current.collapsed;
      affectedNodeIds.push(id);
    }
    if (recursive && hasChildren) {
      for (const childId of current.children) visit(childId);
    }
  };
  visit(nodeId);
  touchDoc(doc);
  const result = {
    boardId,
    ok: true,
    nodeId,
    collapsed,
    changedCount: affectedNodeIds.length,
    dirty: true,
  };
  if (options.includeNode === true) {
    result.node = serializeNode(board, nodeId, { ...options, includeCollapsed: true });
  }
  return result;
}

export function collapseMindDocToLevel(doc, options = {}) {
  const { boardId, board } = getActiveBoard(doc, options.boardId);
  const rawDepth = options.visibleDepth ?? options.maxVisibleDepth ?? options.maxDepth ?? options.level;
  if (!Number.isInteger(rawDepth) || rawDepth < 0) {
    throw createInvalidArgError('visibleDepth must be a non-negative integer (0 = only root visible, 1 = root + depth 1 visible, etc.)');
  }
  const visibleDepth = rawDepth;
  const nodes = board?.nodes && typeof board.nodes === 'object' ? board.nodes : {};
  const roots = Array.isArray(board?.roots) ? board.roots : [];
  const startNodeId = typeof options.rootNodeId === 'string' && options.rootNodeId.trim()
    ? options.rootNodeId.trim()
    : null;
  if (startNodeId && !nodes[startNodeId]) {
    throw new Error(`Node not found: ${startNodeId}`);
  }

  let expandedCount = 0;
  let collapsedCount = 0;
  let changedCount = 0;
  const seen = new Set();

  const walk = (nodeId, depth) => {
    if (!nodeId || seen.has(nodeId) || !nodes[nodeId]) return;
    seen.add(nodeId);
    const current = nodes[nodeId];
    const children = Array.isArray(current.children) ? current.children : [];
    const hasChildren = children.length > 0;
    const prevCollapsed = !!current.collapsed;
    const shouldCollapse = hasChildren && depth >= visibleDepth;
    if (shouldCollapse) {
      collapsedCount += 1;
      if (!prevCollapsed) {
        current.collapsed = true;
        changedCount += 1;
      }
    } else {
      if (hasChildren) expandedCount += 1;
      if (prevCollapsed) {
        delete current.collapsed;
        changedCount += 1;
      }
    }
    for (const childId of children) {
      walk(childId, depth + 1);
    }
  };

  if (startNodeId) {
    walk(startNodeId, 0);
  } else {
    for (const root of roots) {
      walk(root?.rootId, 0);
    }
  }

  touchDoc(doc);
  return {
    boardId,
    ok: true,
    visibleDepth,
    expandedCount,
    collapsedCount,
    changedCount,
    dirty: true,
  };
}

export function setMindDocNodeMarkers(doc, nodeId, markers, options = {}) {
  const { boardId, board } = getActiveBoard(doc, options.boardId);
  const node = board?.nodes?.[nodeId];
  if (!node) throw new Error(`Node not found: ${nodeId}`);
  const normalized = normalizeMindMarkerKeys(markers ?? [], { strict: true, exclusiveByGroup: true });
  node.markers = normalized;
  touchDoc(doc);
  const result = { boardId, ok: true, nodeId, markers: normalized, changedCount: 1, dirty: true };
  if (options.includeNode === true) {
    result.node = serializeNode(board, nodeId, { ...options, includeMarkers: true });
  }
  return result;
}

export function addMindDocNodeMarker(doc, nodeId, markerKey, options = {}) {
  const { boardId, board } = getActiveBoard(doc, options.boardId);
  const node = board?.nodes?.[nodeId];
  if (!node) throw new Error(`Node not found: ${nodeId}`);
  const current = getNormalizedNodeMarkerList(node);
  const next = upsertMindMarkerKey(current, markerKey);
  node.markers = next;
  touchDoc(doc);
  const result = { boardId, ok: true, nodeId, markers: next, changedCount: 1, dirty: true };
  if (options.includeNode === true) {
    result.node = serializeNode(board, nodeId, { ...options, includeMarkers: true });
  }
  return result;
}

export function removeMindDocNodeMarker(doc, nodeId, markerKey, options = {}) {
  const { boardId, board } = getActiveBoard(doc, options.boardId);
  const node = board?.nodes?.[nodeId];
  if (!node) throw new Error(`Node not found: ${nodeId}`);
  const target = typeof markerKey === 'string' ? markerKey.trim() : '';
  if (!target) throw createInvalidArgError('markerKey is required');
  const next = getNormalizedNodeMarkerList(node).filter((item) => item !== target);
  node.markers = next;
  touchDoc(doc);
  const result = { boardId, ok: true, nodeId, markers: next, changedCount: 1, dirty: true };
  if (options.includeNode === true) {
    result.node = serializeNode(board, nodeId, { ...options, includeMarkers: true });
  }
  return result;
}

export function setMindDocNodeLabels(doc, nodeId, labels, options = {}) {
  const { boardId, board } = getActiveBoard(doc, options.boardId);
  const node = board?.nodes?.[nodeId];
  if (!node) throw new Error(`Node not found: ${nodeId}`);
  const normalized = normalizeMindNodeLabels(labels ?? []);
  if (normalized.length) node.labels = normalized;
  else delete node.labels;
  touchDoc(doc);
  const result = { boardId, ok: true, nodeId, labels: normalized, changedCount: 1, dirty: true };
  if (options.includeNode === true) {
    result.node = serializeNode(board, nodeId, { ...options, includeLabels: true });
  }
  return result;
}

export function addMindDocNodeLabel(doc, nodeId, label, options = {}) {
  const { boardId, board } = getActiveBoard(doc, options.boardId);
  const node = board?.nodes?.[nodeId];
  if (!node) throw new Error(`Node not found: ${nodeId}`);
  const target = typeof label === 'string' ? label.replace(/\s+/g, ' ').trim().slice(0, MAX_MIND_NODE_LABEL_LENGTH) : '';
  if (!target) throw createInvalidArgError('label is required');
  const next = normalizeMindNodeLabels([...getNormalizedNodeLabelList(node), target]);
  node.labels = next;
  touchDoc(doc);
  const result = { boardId, ok: true, nodeId, labels: next, changedCount: 1, dirty: true };
  if (options.includeNode === true) {
    result.node = serializeNode(board, nodeId, { ...options, includeLabels: true });
  }
  return result;
}

export function removeMindDocNodeLabel(doc, nodeId, label, options = {}) {
  const { boardId, board } = getActiveBoard(doc, options.boardId);
  const node = board?.nodes?.[nodeId];
  if (!node) throw new Error(`Node not found: ${nodeId}`);
  const target = typeof label === 'string' ? label.replace(/\s+/g, ' ').trim() : '';
  if (!target) throw createInvalidArgError('label is required');
  const next = getNormalizedNodeLabelList(node).filter((item) => item !== target);
  if (next.length) node.labels = next;
  else delete node.labels;
  touchDoc(doc);
  const result = { boardId, ok: true, nodeId, labels: next, changedCount: 1, dirty: true };
  if (options.includeNode === true) {
    result.node = serializeNode(board, nodeId, { ...options, includeLabels: true });
  }
  return result;
}

export function createMindDocNode(doc, parentId, text, options = {}) {
  const { boardId, board } = getActiveBoard(doc, options.boardId);
  const parent = board?.nodes?.[parentId];
  if (!parent) throw new Error(`Parent node not found: ${parentId}`);
  if (!board.nodes) board.nodes = {};
  const nodeId = makeNodeId(board);
  const node = {
    id: nodeId,
    text: String(text ?? ''),
    parentId,
    children: [],
    images: [],
  };
  board.nodes[nodeId] = node;
  applyNodeSpecToNode(node, options);
  if (!Array.isArray(node.children) || !node.children.length) {
    delete node.collapsed;
  }
  if (!Array.isArray(parent.children)) parent.children = [];
  const index = Number.isInteger(options.index) ? Math.max(0, Math.min(options.index, parent.children.length)) : parent.children.length;
  parent.children.splice(index, 0, nodeId);
  touchDoc(doc);
  const result = { boardId, ok: true, parentId, nodeId, createdCount: 1, dirty: true };
  if (options.includeNode === true) {
    result.node = serializeNode(board, nodeId, options);
  }
  return result;
}

function normalizeNodeSpec(spec) {
  if (typeof spec === 'string') return { text: spec };
  return spec && typeof spec === 'object' ? spec : { text: '' };
}

function applyNodeSpecToNode(node, spec) {
  if (!spec || typeof spec !== 'object') return;
  if (spec.note != null) node.note = String(spec.note);
  if (Array.isArray(spec.markers)) {
    node.markers = normalizeMindMarkerKeys(spec.markers, { strict: true, exclusiveByGroup: true });
  }
  if (Array.isArray(spec.labels)) {
    const normalizedLabels = normalizeMindNodeLabels(spec.labels);
    if (normalizedLabels.length) node.labels = normalizedLabels;
    else delete node.labels;
  }
  if (spec.secrecy !== undefined) node.secrecy = spec.secrecy == null ? null : cloneJson(spec.secrecy);
  if (typeof spec.collapsed === 'boolean') {
    if (spec.collapsed) node.collapsed = true;
    else delete node.collapsed;
  }
  if (spec.style && typeof spec.style === 'object') {
    applyStylePatchToNode(node, spec.style, { reset: false });
  }
  if (spec.richText || Array.isArray(spec.segments) || Array.isArray(spec.highlights)) {
    applyRichTextUpdateToNode(node, {
      text: spec.text ?? spec.title,
      richText: spec.richText,
      segments: spec.segments,
      highlights: spec.highlights,
      align: spec.align,
    });
  }
  if (spec.metadata && typeof spec.metadata === 'object') {
    Object.assign(node, cloneJson(spec.metadata));
  }
}

function countNodeSpecs(nodes) {
  let count = 0;
  for (const rawSpec of Array.isArray(nodes) ? nodes : []) {
    const spec = normalizeNodeSpec(rawSpec);
    count += 1 + countNodeSpecs(spec.children);
  }
  return count;
}

function createMindDocNodeTree(doc, board, parentId, rawSpec, created, idMap, options = {}) {
  const spec = normalizeNodeSpec(rawSpec);
  const result = createMindDocNode(doc, parentId, spec.text ?? spec.title ?? '', { index: spec.index, boardId: options.boardId });
  const node = board.nodes[result.nodeId];
  applyNodeSpecToNode(node, spec);
  if (spec.id || spec.sourceId || spec.clientId) idMap[String(spec.id || spec.sourceId || spec.clientId)] = result.nodeId;
  created.push({
    nodeId: result.nodeId,
    parentId,
    text: getNodeText(node),
    sourceId: spec.id || spec.sourceId || spec.clientId || null,
  });
  if (Array.isArray(spec.children)) {
    spec.children.forEach((child) => createMindDocNodeTree(doc, board, result.nodeId, child, created, idMap, options));
  }
  if (!Array.isArray(node.children) || !node.children.length) {
    delete node.collapsed;
  }
  return result.nodeId;
}

export function createMindDocNodes(doc, parentId, nodes, options = {}) {
  const { boardId, board } = getActiveBoard(doc, options.boardId);
  if (!board?.nodes?.[parentId]) throw new Error(`Parent node not found: ${parentId}`);
  const createdCount = countNodeSpecs(nodes);
  const maxNodes = Math.max(1, Math.min(5000, Number.parseInt(String(options.maxNodes ?? 1000), 10) || 1000));
  if (createdCount > maxNodes) throw new Error(`Too many nodes: ${createdCount}. maxNodes is ${maxNodes}`);
  const created = [];
  const idMap = {};
  const rootNodeIds = [];
  (Array.isArray(nodes) ? nodes : []).forEach((spec) => {
    rootNodeIds.push(createMindDocNodeTree(doc, board, parentId, spec, created, idMap, options));
  });
  touchDoc(doc);
  const result = {
    boardId,
    ok: true,
    parentId,
    createdCount,
    rootNodeIds,
    idMap,
    dirty: true,
  };
  if (options.includeCreated === true) result.created = created;
  return result;
}

export function deleteMindDocNode(doc, nodeId, options = {}) {
  const { boardId, board } = getActiveBoard(doc, options.boardId);
  const node = board?.nodes?.[nodeId];
  if (!node) throw new Error(`Node not found: ${nodeId}`);
  if ((board.roots || []).some((root) => root.rootId === nodeId)) {
    const error = new Error('Cannot delete root node');
    error.code = 'INVALID_ARGUMENT';
    error.suggestedAction = 'Root nodes cannot be deleted. Delete its child branches (with deleteSubtree=true) or update the root text instead.';
    throw error;
  }
  const childIds = structuralChildIds(node);
  if (childIds.length && options.deleteSubtree !== true) {
    const error = new Error('Node has children; set deleteSubtree=true');
    error.code = 'INVALID_ARGUMENT';
    error.suggestedAction = 'Retry with deleteSubtree=true to delete this node together with all of its descendant nodes.';
    throw error;
  }
  const parentId = findParentId(board, nodeId);
  const parent = parentId ? board.nodes?.[parentId] : null;
  const beforeChildren = Array.isArray(parent?.children) ? [...parent.children] : [];
  const beforeSummaries = cloneJson(parent?.summaries || []);
  const afterChildren = beforeChildren.filter(id => id !== nodeId);
  const afterSummaries = remapSummariesByChildren(beforeSummaries.filter(summary => summary.summaryNodeId !== nodeId), beforeChildren, afterChildren);
  const summaryChange = createSummaryTransition(board, new Map(parent ? [[parentId, beforeSummaries]] : []), new Map(parent ? [[parentId, afterSummaries]] : []));
  const deletedIds = collectSubtreeIds(board, nodeId, []);
  if (parent && Array.isArray(parent.children)) parent.children = parent.children.filter((id) => id !== nodeId);
  deletedIds.forEach((id) => delete board.nodes[id]);
  summaryChange.apply(board);
  deletedIds.push(...summaryChange.removedNodeIds);
  const deleted = new Set(deletedIds);
  if (Array.isArray(board.relations)) board.relations = board.relations.filter(relation => !deleted.has(relation.fromNodeId) && !deleted.has(relation.toNodeId));
  touchDoc(doc);
  const result = { boardId, ok: true, nodeId, deletedCount: deletedIds.length, dirty: true };
  if (options.includeDeletedIds === true) result.deletedIds = deletedIds;
  return result;
}

export function moveMindDocNode(doc, nodeId, newParentId, index, options = {}) {
  const { boardId, board } = getActiveBoard(doc, options.boardId);
  const node = board?.nodes?.[nodeId];
  const newParent = board?.nodes?.[newParentId];
  if (!node) throw new Error(`Node not found: ${nodeId}`);
  if (!newParent) throw new Error(`New parent node not found: ${newParentId}`);
  if ((board.roots || []).some((root) => root.rootId === nodeId)) throw new Error('Cannot move root node');
  if (collectSubtreeIds(board, nodeId, []).includes(newParentId)) throw new Error('Cannot move a node under its own subtree');
  const oldParentId = findParentId(board, nodeId);
  const oldParent = oldParentId ? board.nodes?.[oldParentId] : null;
  if (oldParent?.summaries?.some(summary => summary.summaryNodeId === nodeId)) throw new Error('概要请连同覆盖的分支一起移动，不能单独改变概要归属。');
  const parentIds = [...new Set([oldParentId, newParentId].filter(Boolean))];
  const beforeChildren = Object.fromEntries(parentIds.map(id => [id, [...(board.nodes[id]?.children || [])]]));
  const afterChildren = Object.fromEntries(parentIds.map(id => [id, beforeChildren[id].filter(child => child !== nodeId)]));
  const insertIndex = Number.isInteger(index) ? Math.max(0, Math.min(index, afterChildren[newParentId].length)) : afterChildren[newParentId].length;
  afterChildren[newParentId].splice(insertIndex, 0, nodeId);
  const summaryChange = createMoveSummaryTransition(board, beforeChildren, afterChildren, [nodeId], newParentId);
  for (const id of parentIds) board.nodes[id].children = afterChildren[id];
  node.parentId = newParentId;
  summaryChange.apply(board);
  touchDoc(doc);
  const result = { boardId, ok: true, nodeId, oldParentId, newParentId, index: insertIndex, dirty: true };
  if (options.includeNode === true) {
    result.node = serializeNode(board, nodeId, options);
  }
  return result;
}

export function copyMindDocSubtree(doc, nodeId, newParentId, index, options = {}) {
  const { boardId, board } = getActiveBoard(doc, options.boardId);
  if (!board?.nodes?.[nodeId]) throw new Error(`Node not found: ${nodeId}`);
  const newParent = board?.nodes?.[newParentId];
  if (!newParent) throw new Error(`New parent node not found: ${newParentId}`);
  const idMap = new Map();
  function cloneNode(oldId, parentId) {
    const oldNode = board.nodes[oldId];
    const newId = makeNodeId(board, 'mcp-copy');
    idMap.set(oldId, newId);
    const copied = cloneJson(oldNode);
    copied.id = newId;
    copied.parentId = parentId;
    copied.children = [];
    board.nodes[newId] = copied;
    (Array.isArray(oldNode.children) ? oldNode.children : []).forEach((childId) => {
      const childCopyId = cloneNode(childId, newId);
      copied.children.push(childCopyId);
    });
    return newId;
  }
  const rootCopyId = cloneNode(nodeId, newParentId);
  if (!Array.isArray(newParent.children)) newParent.children = [];
  const insertIndex = Number.isInteger(index) ? Math.max(0, Math.min(index, newParent.children.length)) : newParent.children.length;
  newParent.children.splice(insertIndex, 0, rootCopyId);
  touchDoc(doc);
  const idMapObject = Object.fromEntries(idMap.entries());
  return {
    boardId,
    ok: true,
    rootCopyId,
    copiedCount: Object.keys(idMapObject).length,
    idMap: idMapObject,
    dirty: true,
  };
}

function resolveMindFileDoc(filePath) {
  if (!filePath || typeof filePath !== 'string') throw new Error('filePath is required');
  const abs = path.resolve(filePath);
  const ext = path.extname(abs).toLowerCase();
  return { abs, ext };
}

async function readMindFileDoc(filePath) {
  const { abs, ext } = resolveMindFileDoc(filePath);
  const source = ext === '.xmind'
    ? await readXmindAsAmindDoc(abs)
    : await readAmindFile(abs);
  return {
    path: source.path || abs,
    fileType: ext === '.xmind' ? 'xmind' : 'amind',
    doc: source.doc,
  };
}

export async function importMindFileSubtree(targetDoc, params = {}) {
  const source = await readMindFileDoc(params.sourceFilePath);
  const { boardId: sourceBoardId, board: sourceBoard } = getActiveBoard(source.doc, params.sourceBoardId);
  const sourceNodeId = params.sourceNodeId || sourceBoard?.roots?.[0]?.rootId;
  if (!sourceNodeId || !sourceBoard?.nodes?.[sourceNodeId]) {
    throw new Error(`Source node not found: ${sourceNodeId || '<root>'}`);
  }

  const { boardId: targetBoardId, board: targetBoard } = getActiveBoard(targetDoc, params.targetBoardId || params.boardId);
  const targetParentId = params.targetParentId || params.parentId;
  const targetParent = targetParentId ? targetBoard?.nodes?.[targetParentId] : null;
  if (!targetParent) throw new Error(`Target parent node not found: ${targetParentId || '<required>'}`);

  const includeNotes = params.includeNotes !== false;
  const includeImages = params.includeImages === true;
  const idMap = {};
  let importedCount = 0;

  function cloneSourceNode(oldId, parentId, isRoot = false) {
    const oldNode = sourceBoard.nodes[oldId];
    const newId = makeNodeId(targetBoard, 'mcp-import');
    idMap[oldId] = newId;
    const copied = cloneJson(oldNode);
    copied.id = newId;
    copied.parentId = parentId;
    if (isRoot && params.titleOverride != null) {
      copied.text = String(params.titleOverride);
      delete copied.richText;
    } else {
      copied.text = getNodeText(copied);
    }
    if (!includeNotes) {
      delete copied.note;
      delete copied.notes;
      delete copied.remark;
    }
    if (!includeImages) {
      delete copied.image;
      copied.images = [];
    }
    copied.children = [];
    targetBoard.nodes[newId] = copied;
    importedCount += 1;
    (Array.isArray(oldNode.children) ? oldNode.children : []).forEach((childId) => {
      const childCopyId = cloneSourceNode(childId, newId, false);
      copied.children.push(childCopyId);
    });
    return newId;
  }

  const rootNodeId = cloneSourceNode(sourceNodeId, targetParentId, true);
  if (!Array.isArray(targetParent.children)) targetParent.children = [];
  const index = Number.isInteger(params.index) ? Math.max(0, Math.min(params.index, targetParent.children.length)) : targetParent.children.length;
  targetParent.children.splice(index, 0, rootNodeId);
  touchDoc(targetDoc);
  return {
    ok: true,
    sourceFilePath: source.path,
    sourceFileType: source.fileType,
    sourceBoardId,
    sourceNodeId,
    targetBoardId,
    targetParentId,
    rootNodeId,
    importedCount,
    idMap,
    dirty: true,
  };
}

export async function readMindFileContent(filePath, options = {}) {
  const source = await readMindFileDoc(filePath);
  const doc = source.doc;
  let mode = options.mode || 'outline';
  if (!options.mode && options.nodeId && options.depth !== undefined) mode = 'subtree';
  if (
    !options.mode
    && (
      options.query
      || Array.isArray(options.markerKeys)
      || typeof options.hasMarkers === 'boolean'
      || Array.isArray(options.labels)
      || typeof options.hasLabels === 'boolean'
      || options.countOnly === true
      || options.includeMarkerStats === true
      || options.includeLabelStats === true
    )
  ) {
    mode = 'search';
  }
  const common = {
    filePath: source.path,
    fileType: source.fileType,
    title: doc?.manifest?.title ?? null,
  };
  if (mode === 'rawJson') return { ...common, doc };
  if (mode === 'node') return { ...common, ...getMindDocNode(doc, options.nodeId, options) };
  if (mode === 'subtree') return { ...common, ...getMindDocSubtree(doc, options.nodeId, options) };
  if (mode === 'search') return { ...common, ...searchMindDocNodes(doc, options.query, options) };
  const outline = summarizeMindDoc(doc, options);
  if (options.format === 'markdown') return { ...common, markdown: outlineToMarkdown(outline), outline };
  return { ...common, outline };
}
