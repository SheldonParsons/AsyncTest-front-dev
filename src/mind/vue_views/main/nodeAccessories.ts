import { getNodeHref, getNodeNote, hasNodeHref, hasNodeNote, type MindNodeLike } from '@/mind/core/nodeContent';
import type { WorldRect } from './geom/rect';

export type NodeAccessoryKind = 'note' | 'link';

export type NodeAccessoryItem = {
  kind: NodeAccessoryKind;
  value: string;
};

export type NodeAccessoryLayout = {
  items: NodeAccessoryItem[];
  inlineWidth: number;
};

export const NODE_ACCESSORY_BADGE_SIZE_PX = 18;
export const NODE_ACCESSORY_GAP_PX = 4;
export const NODE_ACCESSORY_TEXT_GAP_PX = 6;
const NODE_RIGHT_INSET_PX = 6;

export function resolveNodeAccessories(node: MindNodeLike | null | undefined): NodeAccessoryItem[] {
  const items: NodeAccessoryItem[] = [];
  if (hasNodeNote(node)) {
    items.push({ kind: 'note', value: getNodeNote(node) });
  }
  if (hasNodeHref(node)) {
    items.push({ kind: 'link', value: getNodeHref(node) });
  }
  return items;
}

export function measureNodeAccessories(node: MindNodeLike | null | undefined): NodeAccessoryLayout {
  const items = resolveNodeAccessories(node);
  if (!items.length) {
    return { items, inlineWidth: 0 };
  }
  const badgesWidth =
    items.length * NODE_ACCESSORY_BADGE_SIZE_PX + (items.length - 1) * NODE_ACCESSORY_GAP_PX;
  return {
    items,
    inlineWidth: NODE_ACCESSORY_TEXT_GAP_PX + badgesWidth,
  };
}

export function getNodeAccessoryRects(
  node: MindNodeLike | null | undefined,
  bodyRect: WorldRect
): Array<{ kind: NodeAccessoryKind; value: string; rect: WorldRect }> {
  const items = resolveNodeAccessories(node);
  if (!items.length) return [];
  const size = NODE_ACCESSORY_BADGE_SIZE_PX;
  const totalWidth = items.length * size + (items.length - 1) * NODE_ACCESSORY_GAP_PX;
  const startX = bodyRect.x2 - NODE_RIGHT_INSET_PX - totalWidth;
  const centerY = (bodyRect.y1 + bodyRect.y2) / 2;
  const y1 = centerY - size / 2;

  return items.map((item, index) => {
    const x1 = startX + index * (size + NODE_ACCESSORY_GAP_PX);
    return {
      kind: item.kind,
      value: item.value,
      rect: {
        x1,
        y1,
        x2: x1 + size,
        y2: y1 + size,
      },
    };
  });
}

export function hitTestNodeAccessory(
  node: MindNodeLike | null | undefined,
  bodyRect: WorldRect,
  worldX: number,
  worldY: number
): { kind: NodeAccessoryKind; value: string; rect: WorldRect } | null {
  const entries = getNodeAccessoryRects(node, bodyRect);
  const pad = 2;
  for (const entry of entries) {
    if (
      worldX >= entry.rect.x1 - pad &&
      worldX <= entry.rect.x2 + pad &&
      worldY >= entry.rect.y1 - pad &&
      worldY <= entry.rect.y2 + pad
    ) {
      return entry;
    }
  }
  return null;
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

function drawNoteVectorIcon(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  hovered: boolean
) {
  ctx.save();
  traceRoundedRect(ctx, x, y, size, size, 5);
  ctx.fillStyle = hovered ? 'rgba(254, 243, 199, 0.98)' : 'rgba(255, 251, 235, 0.94)';
  ctx.fill();
  ctx.strokeStyle = hovered ? 'rgba(217, 119, 6, 0.72)' : 'rgba(217, 119, 6, 0.42)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Mini document with folded corner + 2 lines
  const padX = 4.6;
  const padY = 3.6;
  const left = x + padX;
  const right = x + size - padX;
  const top = y + padY;
  const bottom = y + size - padY;
  const fold = 2.8;

  ctx.beginPath();
  ctx.moveTo(left + 1, top);
  ctx.lineTo(right - fold, top);
  ctx.lineTo(right, top + fold);
  ctx.lineTo(right, bottom - 1);
  ctx.quadraticCurveTo(right, bottom, right - 1, bottom);
  ctx.lineTo(left + 1, bottom);
  ctx.quadraticCurveTo(left, bottom, left, bottom - 1);
  ctx.lineTo(left, top + 1);
  ctx.quadraticCurveTo(left, top, left + 1, top);
  ctx.closePath();
  ctx.strokeStyle = hovered ? '#b45309' : '#d97706';
  ctx.lineWidth = 1.25;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // Two crisp horizontal text lines inside the mini doc
  ctx.beginPath();
  ctx.moveTo(left + 2, top + 4.8);
  ctx.lineTo(right - 2, top + 4.8);
  ctx.moveTo(left + 2, top + 7.4);
  ctx.lineTo(right - 3.2, top + 7.4);
  ctx.lineCap = 'round';
  ctx.lineWidth = 1.15;
  ctx.stroke();
  ctx.restore();
}

function drawLinkVectorIcon(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  hovered: boolean
) {
  ctx.save();
  traceRoundedRect(ctx, x, y, size, size, 5);
  ctx.fillStyle = hovered ? 'rgba(219, 234, 254, 0.98)' : 'rgba(239, 246, 255, 0.94)';
  ctx.fill();
  ctx.strokeStyle = hovered ? 'rgba(37, 99, 235, 0.72)' : 'rgba(37, 99, 235, 0.42)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Crisp external-link / diagonal chain arrow-up-right icon
  const cx = x + size / 2;
  const cy = y + size / 2;
  ctx.strokeStyle = hovered ? '#1d4ed8' : '#2563eb';
  ctx.lineWidth = 1.35;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Box open on top-right
  ctx.beginPath();
  ctx.moveTo(cx - 0.5, cy - 3.6);
  ctx.lineTo(cx - 3.6, cy - 3.6);
  ctx.lineTo(cx - 3.6, cy + 3.6);
  ctx.lineTo(cx + 3.6, cy + 3.6);
  ctx.lineTo(cx + 3.6, cy + 0.5);
  ctx.stroke();

  // Arrow pointing up-right
  ctx.beginPath();
  ctx.moveTo(cx - 0.4, cy + 0.4);
  ctx.lineTo(cx + 3.8, cy - 3.8);
  ctx.moveTo(cx + 1.1, cy - 3.8);
  ctx.lineTo(cx + 3.8, cy - 3.8);
  ctx.lineTo(cx + 3.8, cy - 1.1);
  ctx.stroke();
  ctx.restore();
}

export function drawNodeAccessories(
  ctx: CanvasRenderingContext2D,
  node: MindNodeLike | null | undefined,
  bodyRect: WorldRect,
  hoveredKind?: NodeAccessoryKind | null
) {
  const entries = getNodeAccessoryRects(node, bodyRect);
  if (!entries.length) return;
  for (const entry of entries) {
    const size = entry.rect.x2 - entry.rect.x1;
    const isHovered = hoveredKind === entry.kind;
    if (entry.kind === 'note') {
      drawNoteVectorIcon(ctx, entry.rect.x1, entry.rect.y1, size, isHovered);
    } else {
      drawLinkVectorIcon(ctx, entry.rect.x1, entry.rect.y1, size, isHovered);
    }
  }
}
