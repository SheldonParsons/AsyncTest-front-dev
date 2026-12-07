import { getNodeLabels, hasNodeLabels, type MindNodeLike } from '@/mind/core/nodeContent';
import type { WorldRect } from './geom/rect';

export const NODE_LABEL_TOP_GAP_PX = 3;
export const NODE_LABEL_PILL_HEIGHT_PX = 17;
export const NODE_LABEL_BAND_HEIGHT_PX = NODE_LABEL_TOP_GAP_PX + NODE_LABEL_PILL_HEIGHT_PX;
export const NODE_LABEL_RADIUS_PX = 4;
const NODE_LABEL_PILL_GAP_PX = 4;
const NODE_LABEL_PILL_PAD_X = 6;
const NODE_LABEL_INSET_X = 4;
const NODE_LABEL_FONT = '500 10.5px -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif';

export type NodeLabelColorStyle = {
  bg: string;
  border: string;
  text: string;
};

// Refined XMind-inspired flat pastel tag palette — crisp and clearly distinguishable on both white canvas and tinted boundaries
const LIGHT_LABEL_PALETTE: ReadonlyArray<NodeLabelColorStyle> = [
  { bg: '#dbeafe', border: 'transparent', text: '#1e40af' },
  { bg: '#d1fae5', border: 'transparent', text: '#065f46' },
  { bg: '#fde68a', border: 'transparent', text: '#92400e' },
  { bg: '#fecdd3', border: 'transparent', text: '#9f1239' },
  { bg: '#e9d5ff', border: 'transparent', text: '#6b21a8' },
  { bg: '#cffafe', border: 'transparent', text: '#155e75' },
  { bg: '#fed7aa', border: 'transparent', text: '#9a3412' },
  { bg: '#e0e7ff', border: 'transparent', text: '#3730a3' },
];

const DARK_LABEL_PALETTE: ReadonlyArray<NodeLabelColorStyle> = [
  { bg: 'rgba(99, 102, 241, 0.24)', border: 'transparent', text: '#c7d2fe' },
  { bg: 'rgba(16, 185, 129, 0.22)', border: 'transparent', text: '#a7f3d0' },
  { bg: 'rgba(245, 158, 11, 0.22)', border: 'transparent', text: '#fde68a' },
  { bg: 'rgba(244, 63, 94, 0.24)', border: 'transparent', text: '#fecdd3' },
  { bg: 'rgba(168, 85, 247, 0.24)', border: 'transparent', text: '#e9d5ff' },
  { bg: 'rgba(14, 165, 233, 0.24)', border: 'transparent', text: '#bae6fd' },
  { bg: 'rgba(148, 163, 184, 0.22)', border: 'transparent', text: '#e2e8f0' },
  { bg: 'rgba(79, 70, 229, 0.24)', border: 'transparent', text: '#c7d2fe' },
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
  let total = NODE_LABEL_INSET_X * 2;
  if (ctx) {
    ctx.save();
    ctx.font = NODE_LABEL_FONT;
    labels.forEach((label, idx) => {
      const tw = Math.ceil(ctx.measureText(label).width);
      total += tw + NODE_LABEL_PILL_PAD_X * 2 + (idx > 0 ? NODE_LABEL_PILL_GAP_PX : 0);
    });
    ctx.restore();
    return total;
  }
  labels.forEach((label, idx) => {
    total += label.length * 10 + NODE_LABEL_PILL_PAD_X * 2 + (idx > 0 ? NODE_LABEL_PILL_GAP_PX : 0);
  });
  return total;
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
  let cursorX = bodyRect.x1 + NODE_LABEL_INSET_X;

  ctx.save();
  ctx.font = NODE_LABEL_FONT;
  for (let i = 0; i < labels.length; i += 1) {
    const label = labels[i];
    const tw = Math.ceil(ctx.measureText(label).width);
    const pillW = Math.max(22, tw + NODE_LABEL_PILL_PAD_X * 2);
    const remaining = labels.length - i;
    if (i > 0 && cursorX + pillW > maxRight && remaining >= 1) {
      const moreText = `+${remaining}`;
      const moreW = Math.max(22, Math.ceil(ctx.measureText(moreText).width) + NODE_LABEL_PILL_PAD_X * 2);
      pills.push({
        label: moreText,
        x: cursorX,
        y,
        w: moreW,
        h: NODE_LABEL_PILL_HEIGHT_PX,
        colors: isDark
          ? { bg: 'rgba(148, 163, 184, 0.24)', border: 'transparent', text: '#cbd5e1' }
          : { bg: '#f1f5f9', border: 'transparent', text: '#475569' },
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

function traceTagRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  const r = Math.min(NODE_LABEL_RADIUS_PX, w / 2, h / 2);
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
    traceTagRect(ctx, pill.x, pill.y, pill.w, pill.h);
    ctx.fillStyle = pill.colors.bg;
    ctx.fill();
    if (pill.colors.border && pill.colors.border !== 'transparent') {
      ctx.strokeStyle = pill.colors.border;
      ctx.lineWidth = 0.75;
      ctx.stroke();
    }
    ctx.fillStyle = pill.colors.text;
    ctx.fillText(pill.label, pill.x + pill.w / 2, pill.y + pill.h / 2 + 0.4);
  }
  ctx.restore();
}
