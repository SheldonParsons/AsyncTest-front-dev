import { getNodeLabels, hasNodeLabels, type MindNodeLike } from '@/mind/core/nodeContent';
import type { WorldRect } from './geom/rect';

export const NODE_LABEL_TOP_GAP_PX = 4;
export const NODE_LABEL_PILL_HEIGHT_PX = 19;
export const NODE_LABEL_BAND_HEIGHT_PX = NODE_LABEL_TOP_GAP_PX + NODE_LABEL_PILL_HEIGHT_PX;
const NODE_LABEL_PILL_GAP_PX = 5;
const NODE_LABEL_PILL_PAD_X = 7;
const NODE_LABEL_FONT = '500 11px -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif';

export type NodeLabelColorStyle = {
  bg: string;
  border: string;
  text: string;
};

const LIGHT_LABEL_PALETTE: ReadonlyArray<NodeLabelColorStyle> = [
  { bg: '#eff6ff', border: '#bfdbfe', text: '#1d4ed8' },
  { bg: '#ecfdf5', border: '#a7f3d0', text: '#047857' },
  { bg: '#fffbeb', border: '#fde68a', text: '#b45309' },
  { bg: '#fdf2f8', border: '#fbcfe8', text: '#be185d' },
  { bg: '#f5f3ff', border: '#ddd6fe', text: '#6d28d9' },
  { bg: '#ecfeff', border: '#a5f3fc', text: '#0e7490' },
  { bg: '#fff7ed', border: '#fed7aa', text: '#c2410c' },
  { bg: '#f1f5f9', border: '#cbd5e1', text: '#334155' },
];

const DARK_LABEL_PALETTE: ReadonlyArray<NodeLabelColorStyle> = [
  { bg: 'rgba(59, 130, 246, 0.22)', border: 'rgba(96, 165, 250, 0.45)', text: '#93c5fd' },
  { bg: 'rgba(16, 185, 129, 0.22)', border: 'rgba(52, 211, 153, 0.45)', text: '#6ee7b7' },
  { bg: 'rgba(245, 158, 11, 0.22)', border: 'rgba(251, 191, 36, 0.45)', text: '#fcd34d' },
  { bg: 'rgba(244, 63, 94, 0.22)', border: 'rgba(251, 113, 133, 0.45)', text: '#fda4af' },
  { bg: 'rgba(139, 92, 246, 0.22)', border: 'rgba(167, 139, 250, 0.45)', text: '#c4b5fd' },
  { bg: 'rgba(6, 182, 212, 0.22)', border: 'rgba(34, 211, 238, 0.45)', text: '#67e8f9' },
  { bg: 'rgba(249, 115, 22, 0.22)', border: 'rgba(251, 146, 60, 0.45)', text: '#fdba74' },
  { bg: 'rgba(148, 163, 184, 0.22)', border: 'rgba(148, 163, 184, 0.45)', text: '#cbd5e1' },
];

export function resolveNodeLabelColor(label: string, isDark = false): NodeLabelColorStyle {
  let hash = 0;
  for (let i = 0; i < label.length; i += 1) {
    hash = ((hash << 5) - hash + label.charCodeAt(i)) | 0;
  }
  const palette = isDark ? DARK_LABEL_PALETTE : LIGHT_LABEL_PALETTE;
  const idx = Math.abs(hash) % palette.length;
  return palette[idx];
}

export function getNodeLabelBandHeight(node: MindNodeLike | null | undefined): number {
  return hasNodeLabels(node) ? NODE_LABEL_BAND_HEIGHT_PX : 0;
}

export type LaidOutNodeLabelPill = {
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
  colors: NodeLabelColorStyle;
};

export function measureNodeLabelRowWidth(
  ctx: CanvasRenderingContext2D | null | undefined,
  node: MindNodeLike | null | undefined
): number {
  const labels = getNodeLabels(node);
  if (!labels.length) return 0;
  let total = 0;
  if (ctx) {
    ctx.save();
    ctx.font = NODE_LABEL_FONT;
    labels.forEach((label, idx) => {
      const tw = Math.ceil(ctx.measureText(label).width);
      total += tw + NODE_LABEL_PILL_PAD_X * 2 + (idx > 0 ? NODE_LABEL_PILL_GAP_PX : 0);
    });
    ctx.restore();
    return total + 4;
  }
  labels.forEach((label, idx) => {
    total += label.length * 10 + NODE_LABEL_PILL_PAD_X * 2 + (idx > 0 ? NODE_LABEL_PILL_GAP_PX : 0);
  });
  return total + 4;
}

export function layoutNodeLabelPills(
  ctx: CanvasRenderingContext2D,
  node: MindNodeLike | null | undefined,
  bodyRect: WorldRect,
  isDark = false
): LaidOutNodeLabelPill[] {
  const labels = getNodeLabels(node);
  if (!labels.length) return [];
  const pills: LaidOutNodeLabelPill[] = [];
  const y = bodyRect.y2 + NODE_LABEL_TOP_GAP_PX;
  const maxRight = bodyRect.x2 + 24;
  let cursorX = bodyRect.x1 + 2;

  ctx.save();
  ctx.font = NODE_LABEL_FONT;
  for (let i = 0; i < labels.length; i += 1) {
    const label = labels[i];
    const tw = Math.ceil(ctx.measureText(label).width);
    const pillW = Math.max(24, tw + NODE_LABEL_PILL_PAD_X * 2);
    const remaining = labels.length - i;
    if (i > 0 && cursorX + pillW > maxRight && remaining >= 1) {
      const moreText = `+${remaining}`;
      const moreW = Math.max(24, Math.ceil(ctx.measureText(moreText).width) + NODE_LABEL_PILL_PAD_X * 2);
      pills.push({
        label: moreText,
        x: cursorX,
        y,
        w: moreW,
        h: NODE_LABEL_PILL_HEIGHT_PX,
        colors: isDark
          ? { bg: 'rgba(148, 163, 184, 0.25)', border: 'rgba(148, 163, 184, 0.45)', text: '#e2e8f0' }
          : { bg: '#f1f5f9', border: '#cbd5e1', text: '#475569' },
      });
      break;
    }
    pills.push({
      label,
      x: cursorX,
      y,
      w: pillW,
      h: NODE_LABEL_PILL_HEIGHT_PX,
      colors: resolveNodeLabelColor(label, isDark),
    });
    cursorX += pillW + NODE_LABEL_PILL_GAP_PX;
  }
  ctx.restore();
  return pills;
}

function tracePill(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  const r = h / 2;
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function drawNodeLabels(
  ctx: CanvasRenderingContext2D,
  node: MindNodeLike | null | undefined,
  bodyRect: WorldRect,
  isDark = false
) {
  if (!hasNodeLabels(node)) return;
  const pills = layoutNodeLabelPills(ctx, node, bodyRect, isDark);
  if (!pills.length) return;
  ctx.save();
  ctx.font = NODE_LABEL_FONT;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const pill of pills) {
    tracePill(ctx, pill.x, pill.y, pill.w, pill.h);
    ctx.fillStyle = pill.colors.bg;
    ctx.fill();
    ctx.strokeStyle = pill.colors.border;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = pill.colors.text;
    ctx.fillText(pill.label, pill.x + pill.w / 2, pill.y + pill.h / 2 + 0.5);
  }
  ctx.restore();
}
