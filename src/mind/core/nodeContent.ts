import type { RichTextDocument } from './richText';
import { cloneRichText, normalizeRichText, richTextFromPlain, richTextToPlain } from './richText';
import {
  cloneLexicalState,
  lexicalStateFromPlainText,
  lexicalStateFromRichText,
  plainTextFromLexicalState,
  richTextFromLexicalState,
  type SerializedLexicalEditorState,
} from './lexicalState';
import type { MindSummaryMeta } from './summaryMeta';
const MAX_NODE_IMAGE_WIDTH_PX = 1600;

export type MindNodeImage = null | {
  src: string;
  mime: string;
  width: number;
  height: number;
  naturalWidth: number;
  naturalHeight: number;
};

export type MindNodeSecrecyLevel = 'top-secret' | 'confidential' | 'secret';

export type MindNodeSecrecy = {
  level: MindNodeSecrecyLevel;
  durationYears?: number | null;
  markedAt?: string | null;
};

export type MindNodeLike = {
  title?: string;
  text?: string | { plain?: string };
  textPlain?: string;
  richText?: RichTextDocument;
  textLexical?: SerializedLexicalEditorState | null;
  style?: {
    shape?: {
      fill?: string;
      stroke?: string;
      fillPreset?: 'rough-hachure' | 'rough-cross' | 'rough-dots' | 'solid' | 'none';
      borderPreset?: 'clean' | 'rough-solid' | 'rough-dashed' | 'none';
      strokeWidthPx?: number;
    } | null;
    text?: {
      fontFamily?: string;
      fontSizePx?: number;
      fontWeight?: number;
      fontStyle?: 'normal' | 'italic';
      color?: string;
      textAlign?: 'left' | 'center' | 'right';
      widthPx?: number;
    } | null;
  } | null;
  image?: MindNodeImage;
  images?: unknown[];
  markers?: string[];
  labels?: string[];
  boundaries?: unknown[];
  note?: string | null;
  notes?: string | null;
  remark?: string | null;
  href?: string | null;
  xmindMeta?: { retained?: Record<string, any>; unknownMarkers?: unknown[] } | null;
  secrecy?: MindNodeSecrecy | null;
  nodeKind?: 'summary';
  summaries?: MindSummaryMeta[];
};

const SECRET_DURATION_YEAR_LABELS: Record<number, string> = {
  1: '一年',
  2: '二年',
  3: '三年',
  4: '四年',
  5: '五年',
  6: '六年',
  7: '七年',
  8: '八年',
  9: '九年',
  10: '十年',
};

function normalizeNodeSecrecyLevel(value: unknown): MindNodeSecrecyLevel | null {
  if (value === 'top-secret' || value === 'confidential' || value === 'secret') return value;
  return null;
}

export function normalizeNodeSecrecy(secrecy: unknown): MindNodeSecrecy | null {
  if (!secrecy || typeof secrecy !== 'object') return null;
  const candidate = secrecy as Record<string, unknown>;
  const level = normalizeNodeSecrecyLevel(candidate.level);
  if (!level) return null;
  const normalized: MindNodeSecrecy = { level };
  if (level === 'secret') {
    if (candidate.durationYears == null || candidate.durationYears === '') {
      normalized.durationYears = null;
    } else {
      const durationYears = Number(candidate.durationYears);
      if (Number.isInteger(durationYears) && durationYears >= 1 && durationYears <= 10) {
        normalized.durationYears = durationYears;
      } else {
        normalized.durationYears = null;
      }
    }
  }
  if (level === 'top-secret') {
    normalized.markedAt = typeof candidate.markedAt === 'string' && candidate.markedAt.trim()
      ? candidate.markedAt.trim()
      : null;
  }
  return normalized;
}

export function getNodeSecrecy(node: MindNodeLike | null | undefined): MindNodeSecrecy | null {
  return normalizeNodeSecrecy((node as MindNodeLike | null | undefined)?.secrecy ?? null);
}

export function setNodeSecrecy(node: MindNodeLike | null | undefined, secrecy: MindNodeSecrecy | null | undefined) {
  if (!node) return;
  const normalized = normalizeNodeSecrecy(secrecy ?? null);
  if (!normalized) {
    delete node.secrecy;
    return;
  }
  node.secrecy = normalized;
}

export type MindNodeSecrecyDisplayParts = {
  level: MindNodeSecrecyLevel;
  levelText: string;
  metaText: string | null;
};

export function getNodeSecrecyDisplayParts(
  secrecy: MindNodeSecrecy | null | undefined
): MindNodeSecrecyDisplayParts | null {
  const normalized = normalizeNodeSecrecy(secrecy ?? null);
  if (!normalized) return null;
  if (normalized.level === 'secret') {
    return {
      level: 'secret',
      levelText: '秘密',
      metaText:
        normalized.durationYears == null
          ? null
          : SECRET_DURATION_YEAR_LABELS[normalized.durationYears] ?? '一年',
    };
  }
  if (normalized.level === 'confidential') {
    return {
      level: 'confidential',
      levelText: '机密',
      metaText: '长期',
    };
  }
  return {
    level: 'top-secret',
    levelText: '绝密',
    metaText: normalized.markedAt || null,
  };
}

export function formatNodeSecrecyLabel(secrecy: MindNodeSecrecy | null | undefined) {
  const normalized = normalizeNodeSecrecy(secrecy ?? null);
  if (!normalized) return '';
  if (normalized.level === 'secret') {
    return normalized.durationYears == null
      ? '秘密▲'
      : `秘密▲${SECRET_DURATION_YEAR_LABELS[normalized.durationYears] ?? '一年'}`;
  }
  if (normalized.level === 'confidential') {
    return '机密▲长期';
  }
  return `绝密▲${normalized.markedAt || ''}`.replace(/▲$/, '');
}

export function getNodeNote(node: MindNodeLike | null | undefined): string {
  if (!node) return '';
  const raw = node.note ?? node.notes ?? node.remark ?? '';
  return typeof raw === 'string' ? raw : '';
}

export function hasNodeNote(node: MindNodeLike | null | undefined): boolean {
  return getNodeNote(node).trim().length > 0;
}

export function setNodeNote(node: MindNodeLike | null | undefined, note: string | null | undefined) {
  if (!node) return;
  const value = typeof note === 'string' ? note.replace(/\r\n?/g, '\n') : '';
  delete (node as any).notes;
  delete (node as any).remark;
  if (!value.trim()) {
    delete node.note;
    return;
  }
  node.note = value;
}

export function normalizeNodeHref(raw: string | null | undefined): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^(https?:\/\/|mailto:)/i.test(trimmed)) return trimmed;
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) return '';
  return `https://${trimmed}`;
}

export function getNodeHref(node: MindNodeLike | null | undefined): string {
  if (!node) return '';
  const direct = typeof node.href === 'string' ? node.href.trim() : '';
  if (direct) return direct;
  const retained = typeof node.xmindMeta?.retained?.href === 'string' ? node.xmindMeta.retained.href.trim() : '';
  if (retained && /^(https?:\/\/|mailto:)/i.test(retained)) return retained;
  return '';
}

export function hasNodeHref(node: MindNodeLike | null | undefined): boolean {
  return getNodeHref(node).length > 0;
}

export function setNodeHref(node: MindNodeLike | null | undefined, href: string | null | undefined) {
  if (!node) return;
  const normalized = normalizeNodeHref(href);
  if (!normalized) {
    delete node.href;
    if (node.xmindMeta?.retained && 'href' in node.xmindMeta.retained) {
      delete node.xmindMeta.retained.href;
    }
    return;
  }
  node.href = normalized;
  if (node.xmindMeta?.retained && 'href' in node.xmindMeta.retained) {
    delete node.xmindMeta.retained.href;
  }
}

export const MAX_NODE_LABELS = 20;
export const MAX_NODE_LABEL_LENGTH = 40;

export function normalizeNodeLabels(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim().slice(0, MAX_NODE_LABEL_LENGTH);
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    result.push(trimmed);
    if (result.length >= MAX_NODE_LABELS) break;
  }
  return result;
}

export function getNodeLabels(node: MindNodeLike | null | undefined): string[] {
  if (!node) return [];
  if (Array.isArray(node.labels)) return normalizeNodeLabels(node.labels);
  const retained = node.xmindMeta?.retained?.labels;
  if (Array.isArray(retained)) return normalizeNodeLabels(retained);
  return [];
}

export function hasNodeLabels(node: MindNodeLike | null | undefined): boolean {
  return getNodeLabels(node).length > 0;
}

export function setNodeLabels(node: MindNodeLike | null | undefined, labels: string[] | null | undefined) {
  if (!node) return;
  const normalized = normalizeNodeLabels(labels ?? []);
  if (!normalized.length) {
    delete node.labels;
  } else {
    node.labels = normalized;
  }
  if (node.xmindMeta?.retained && 'labels' in node.xmindMeta.retained) {
    delete node.xmindMeta.retained.labels;
  }
}

export function addNodeLabel(node: MindNodeLike | null | undefined, label: string) {
  if (!node) return;
  const trimmed = label.trim().slice(0, MAX_NODE_LABEL_LENGTH);
  if (!trimmed) return;
  setNodeLabels(node, [...getNodeLabels(node), trimmed]);
}

export function removeNodeLabel(node: MindNodeLike | null | undefined, label: string) {
  if (!node) return;
  const target = label.trim();
  setNodeLabels(
    node,
    getNodeLabels(node).filter((item) => item !== target)
  );
}

/**
 * 只读读取节点富文本结构（不深拷贝），保留原对象引用以命中布局缓存 WeakMap。
 * 任何需要就地修改富文本的调用方必须使用 getNodeRichText()。
 */
export function peekNodeRichText(node: MindNodeLike | null | undefined): RichTextDocument {
  if (!node) return richTextFromPlain('');
  if (node.richText && Array.isArray(node.richText.blocks) && node.richText.blocks.length > 0) {
    return node.richText;
  }
  return getNodeRichText(node);
}

export function getNodeRichText(node: MindNodeLike | null | undefined): RichTextDocument {
  if (!node) return richTextFromPlain('');
  if (node.richText) return normalizeRichText(cloneRichText(node.richText));
  if (node.textLexical) return richTextFromLexicalState(node.textLexical);
  if (typeof node.text === 'string') return richTextFromPlain(node.text);
  if (node.text && typeof node.text === 'object' && typeof node.text.plain === 'string') {
    return richTextFromPlain(node.text.plain);
  }
  if (typeof node.textPlain === 'string') return richTextFromPlain(node.textPlain);
  if (typeof node.title === 'string') return richTextFromPlain(node.title);
  return richTextFromPlain('');
}

export function getNodePlainText(node: MindNodeLike | null | undefined) {
  if (!node) return '';
  if (node.richText && Array.isArray(node.richText.blocks) && node.richText.blocks.length > 0) {
    return richTextToPlain(node.richText);
  }
  if (node.text && typeof node.text === 'object' && typeof node.text.plain === 'string' && !node.textLexical) {
    return node.text.plain;
  }
  return richTextToPlain(peekNodeRichText(node));
}

export function setNodeRichText(node: MindNodeLike | null | undefined, richText: RichTextDocument) {
  if (!node) return;
  const normalized = normalizeRichText(cloneRichText(richText));
  node.textLexical = lexicalStateFromRichText(normalized);
  node.richText = normalized;
  node.text = { plain: richTextToPlain(normalized) };
  if ('textPlain' in node) delete node.textPlain;
  if ('title' in node) delete node.title;
}

export function getNodeLexicalState(node: MindNodeLike | null | undefined): SerializedLexicalEditorState {
  if (!node) return lexicalStateFromPlainText('');
  if (node.richText) return lexicalStateFromRichText(node.richText);
  if (node.textLexical) return cloneLexicalState(node.textLexical);
  return lexicalStateFromRichText(getNodeRichText(node));
}

export function setNodeLexicalState(
  node: MindNodeLike | null | undefined,
  lexicalState: SerializedLexicalEditorState,
  richTextOverride?: RichTextDocument
) {
  if (!node) return;
  node.textLexical = cloneLexicalState(lexicalState);
  const richText = richTextOverride ? normalizeRichText(cloneRichText(richTextOverride)) : richTextFromLexicalState(lexicalState);
  node.richText = richText;
  node.text = { plain: richTextToPlain(richText) };
  if ('textPlain' in node) delete node.textPlain;
  if ('title' in node) delete node.title;
}

export function ensureNodeRichText(node: MindNodeLike | null | undefined, fallback = ''): RichTextDocument {
  const richText = getNodeRichText(node);
  if (richTextToPlain(richText) === '' && fallback) {
    const next = richTextFromPlain(fallback);
    setNodeRichText(node, next);
    return next;
  }
  if (node) setNodeRichText(node, richText);
  return richText;
}

export function ensureNodeLexicalState(node: MindNodeLike | null | undefined, fallback = ''): SerializedLexicalEditorState {
  if (!node) return lexicalStateFromPlainText(fallback);
  if (!node.textLexical) {
    if (node.richText) {
      node.textLexical = lexicalStateFromRichText(node.richText);
    } else {
      const plain = getNodePlainText(node) || fallback;
      node.textLexical = lexicalStateFromPlainText(plain);
    }
  }
  setNodeLexicalState(node, node.textLexical);
  return getNodeLexicalState(node);
}

export function setNodePlainText(node: MindNodeLike | null | undefined, plain: string) {
  if (!node) return;
  setNodeRichText(node, richTextFromPlain(plain));
}

export function getNodeImage(node: MindNodeLike | null | undefined): MindNodeImage {
  return normalizeNodeImage(node?.image ?? null);
}

export function setNodeImage(node: MindNodeLike | null | undefined, image: MindNodeImage) {
  if (!node) return;
  node.image = normalizeNodeImage(image);
}

export function cloneNodeImage(image: MindNodeImage) {
  return normalizeNodeImage(image);
}

export function normalizeNodeImage(image: MindNodeImage) {
  if (!image) return null;
  const nextImage = { ...image };
  if (nextImage.width <= MAX_NODE_IMAGE_WIDTH_PX) return nextImage;
  const ratio = MAX_NODE_IMAGE_WIDTH_PX / Math.max(nextImage.width, 0.0001);
  nextImage.width = MAX_NODE_IMAGE_WIDTH_PX;
  nextImage.height = Math.max(1, Math.round(nextImage.height * ratio));
  return nextImage;
}

export function ensureNodeContent(node: MindNodeLike | null | undefined, fallbackText = '') {
  if (!node) return;
  ensureNodeLexicalState(node, fallbackText);
  ensureNodeRichText(node, fallbackText);
  if (!('image' in node)) node.image = null;
}
