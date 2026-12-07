import {
  getNodeSecrecyDisplayParts,
  type MindNodeSecrecy,
  type MindNodeSecrecyDisplayParts,
  type MindNodeSecrecyLevel,
} from '@/mind/core/nodeContent';
import type { WorldRect } from './geom/rect';

const SECRECY_FONT_FAMILY =
  '"-apple-system", "BlinkMacSystemFont", "PingFang SC", "Hiragino Sans GB", "Helvetica Neue", "Microsoft YaHei", sans-serif';

export const ROOT_SECRECY_BADGE_HEIGHT_PX = 22;
export const ROOT_SECRECY_BADGE_GAP_PX = 8;

const BADGE_PAD_LEFT_PX = 8;
const BADGE_PAD_RIGHT_PX = 9.5;
const ICON_WIDTH_PX = 10.5;
const ICON_HEIGHT_PX = 11.5;
const ICON_TEXT_GAP_PX = 4.5;
const DIVIDER_GAP_PX = 6;
const DIVIDER_WIDTH_PX = 1;
const DIVIDER_HEIGHT_PX = 9.5;
const LEVEL_FONT_SIZE_PX = 11;
const META_FONT_SIZE_PX = 10.5;

type SecrecyBadgeTheme = {
  fillTop: string;
  fillBottom: string;
  border: string;
  innerHighlight: string;
  iconFill: string;
  iconAccent: string;
  levelText: string;
  divider: string;
  metaText: string;
  shadowColor: string;
  shadowBlur: number;
  shadowOffsetY: number;
};

const SECRECY_BADGE_THEMES: Record<MindNodeSecrecyLevel, SecrecyBadgeTheme> = {
  secret: {
    fillTop: '#FFFDF5',
    fillBottom: '#FEF3C7',
    border: 'rgba(217, 119, 6, 0.42)',
    innerHighlight: 'rgba(255, 255, 255, 0.85)',
    iconFill: '#D97706',
    iconAccent: '#FFFBEB',
    levelText: '#92400E',
    divider: 'rgba(180, 83, 9, 0.28)',
    metaText: '#B45309',
    shadowColor: 'rgba(146, 64, 14, 0.10)',
    shadowBlur: 6,
    shadowOffsetY: 2,
  },
  confidential: {
    fillTop: '#FFF8F8',
    fillBottom: '#FEE2E2',
    border: 'rgba(220, 38, 38, 0.36)',
    innerHighlight: 'rgba(255, 255, 255, 0.82)',
    iconFill: '#DC2626',
    iconAccent: '#FEF2F2',
    levelText: '#991B1B',
    divider: 'rgba(185, 28, 28, 0.25)',
    metaText: '#B91C1C',
    shadowColor: 'rgba(153, 27, 27, 0.11)',
    shadowBlur: 6,
    shadowOffsetY: 2,
  },
  'top-secret': {
    fillTop: '#DC2626',
    fillBottom: '#991B1B',
    border: 'rgba(127, 29, 29, 0.78)',
    innerHighlight: 'rgba(255, 255, 255, 0.22)',
    iconFill: '#FDE68A',
    iconAccent: '#991B1B',
    levelText: '#FFFFFF',
    divider: 'rgba(255, 255, 255, 0.32)',
    metaText: 'rgba(255, 255, 255, 0.92)',
    shadowColor: 'rgba(127, 29, 29, 0.26)',
    shadowBlur: 8,
    shadowOffsetY: 2.5,
  },
};

type SecrecyBadgeLayout = {
  parts: MindNodeSecrecyDisplayParts;
  rect: WorldRect;
  iconX: number;
  iconY: number;
  levelX: number;
  levelWidth: number;
  dividerX: number | null;
  metaX: number | null;
  metaWidth: number;
};

function traceCapsulePath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number
) {
  const safeRadius = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + safeRadius, y);
  ctx.arcTo(x + width, y, x + width, y + height, safeRadius);
  ctx.arcTo(x + width, y + height, x, y + height, safeRadius);
  ctx.arcTo(x, y + height, x, y, safeRadius);
  ctx.arcTo(x, y, x + width, y, safeRadius);
  ctx.closePath();
}

function drawSecrecyShieldIcon(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  fillColor: string,
  accentColor: string
) {
  const cx = x + width / 2;
  const shoulderY = y + height * 0.17;
  const midY = y + height * 0.52;
  const bottomY = y + height;

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(cx, y);
  ctx.quadraticCurveTo(x + width * 0.76, y + height * 0.11, x + width, shoulderY);
  ctx.lineTo(x + width, midY);
  ctx.bezierCurveTo(
    x + width,
    y + height * 0.78,
    x + width * 0.74,
    y + height * 0.92,
    cx,
    bottomY
  );
  ctx.bezierCurveTo(
    x + width * 0.26,
    y + height * 0.92,
    x,
    y + height * 0.78,
    x,
    midY
  );
  ctx.lineTo(x, shoulderY);
  ctx.quadraticCurveTo(x + width * 0.24, y + height * 0.11, cx, y);
  ctx.closePath();
  ctx.fillStyle = fillColor;
  ctx.fill();

  // Crisp micro keyhole inside shield
  const keyholeCircleY = y + height * 0.43;
  ctx.beginPath();
  ctx.arc(cx, keyholeCircleY, 1.35, 0, Math.PI * 2);
  ctx.fillStyle = accentColor;
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(cx, keyholeCircleY + 0.8);
  ctx.lineTo(cx, keyholeCircleY + 3.0);
  ctx.strokeStyle = accentColor;
  ctx.lineWidth = 1.25;
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.restore();
}

function measureRootSecrecyBadgeLayout(
  ctx: CanvasRenderingContext2D,
  bodyRect: WorldRect,
  secrecy: MindNodeSecrecy | null | undefined
): SecrecyBadgeLayout | null {
  const parts = getNodeSecrecyDisplayParts(secrecy);
  if (!parts) return null;

  ctx.save();
  ctx.font = `600 ${LEVEL_FONT_SIZE_PX}px ${SECRECY_FONT_FAMILY}`;
  const levelWidth = ctx.measureText(parts.levelText).width;
  let metaWidth = 0;
  if (parts.metaText) {
    ctx.font = `500 ${META_FONT_SIZE_PX}px ${SECRECY_FONT_FAMILY}`;
    metaWidth = ctx.measureText(parts.metaText).width;
  }
  ctx.restore();

  const metaSectionWidth = parts.metaText
    ? DIVIDER_GAP_PX * 2 + DIVIDER_WIDTH_PX + metaWidth
    : 0;
  const badgeWidth = Math.ceil(
    BADGE_PAD_LEFT_PX +
      ICON_WIDTH_PX +
      ICON_TEXT_GAP_PX +
      levelWidth +
      metaSectionWidth +
      BADGE_PAD_RIGHT_PX
  );
  const badgeHeight = ROOT_SECRECY_BADGE_HEIGHT_PX;
  const bodyWidth = bodyRect.x2 - bodyRect.x1;

  // Anchor cleanly to the left eyebrow edge of the root card when it fits,
  // and center gracefully if the root card is narrower than the badge.
  const badgeX =
    badgeWidth <= bodyWidth - 4
      ? bodyRect.x1 + 2
      : bodyRect.x1 + (bodyWidth - badgeWidth) / 2;
  const badgeY = bodyRect.y1 - badgeHeight - ROOT_SECRECY_BADGE_GAP_PX;

  const iconX = badgeX + BADGE_PAD_LEFT_PX;
  const iconY = badgeY + (badgeHeight - ICON_HEIGHT_PX) / 2;
  const levelX = iconX + ICON_WIDTH_PX + ICON_TEXT_GAP_PX;
  const dividerX = parts.metaText ? levelX + levelWidth + DIVIDER_GAP_PX : null;
  const metaX = dividerX != null ? dividerX + DIVIDER_WIDTH_PX + DIVIDER_GAP_PX : null;

  return {
    parts,
    rect: {
      x1: badgeX,
      y1: badgeY,
      x2: badgeX + badgeWidth,
      y2: badgeY + badgeHeight,
    },
    iconX,
    iconY,
    levelX,
    levelWidth,
    dividerX,
    metaX,
    metaWidth,
  };
}

export function getRootSecrecyBadgeWorldRect(
  ctx: CanvasRenderingContext2D,
  bodyRect: WorldRect,
  secrecy: MindNodeSecrecy | null | undefined
): WorldRect | null {
  const layout = measureRootSecrecyBadgeLayout(ctx, bodyRect, secrecy);
  if (!layout) return null;
  // Include subtle drop shadow spread for export bounds safety
  return {
    x1: layout.rect.x1 - 4,
    y1: layout.rect.y1 - 4,
    x2: layout.rect.x2 + 4,
    y2: layout.rect.y2 + 6,
  };
}

export function drawRootSecrecyBadge(
  ctx: CanvasRenderingContext2D,
  bodyRect: WorldRect,
  secrecy: MindNodeSecrecy | null | undefined
) {
  const layout = measureRootSecrecyBadgeLayout(ctx, bodyRect, secrecy);
  if (!layout) return;

  const { rect, parts } = layout;
  const width = rect.x2 - rect.x1;
  const height = rect.y2 - rect.y1;
  const radius = height / 2;
  const theme = SECRECY_BADGE_THEMES[parts.level];

  ctx.save();

  // 1. Soft elevation + vertical gradient pill fill
  const gradient = ctx.createLinearGradient(rect.x1, rect.y1, rect.x1, rect.y2);
  gradient.addColorStop(0, theme.fillTop);
  gradient.addColorStop(1, theme.fillBottom);

  ctx.save();
  ctx.shadowColor = theme.shadowColor;
  ctx.shadowBlur = theme.shadowBlur;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = theme.shadowOffsetY;
  traceCapsulePath(ctx, rect.x1, rect.y1, width, height, radius);
  ctx.fillStyle = gradient;
  ctx.fill();
  ctx.restore();

  // 2. Crisp 1px outer border
  traceCapsulePath(ctx, rect.x1 + 0.5, rect.y1 + 0.5, width - 1, height - 1, Math.max(1, radius - 0.5));
  ctx.strokeStyle = theme.border;
  ctx.lineWidth = 1;
  ctx.stroke();

  // 3. Subtle top inner highlight for tactile depth
  ctx.save();
  traceCapsulePath(ctx, rect.x1 + 1, rect.y1 + 1, width - 2, height - 2, Math.max(1, radius - 1));
  ctx.clip();
  ctx.beginPath();
  ctx.moveTo(rect.x1 + radius * 0.7, rect.y1 + 1.25);
  ctx.lineTo(rect.x2 - radius * 0.7, rect.y1 + 1.25);
  ctx.strokeStyle = theme.innerHighlight;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();

  // 4. Crisp vector shield icon
  drawSecrecyShieldIcon(
    ctx,
    layout.iconX,
    layout.iconY,
    ICON_WIDTH_PX,
    ICON_HEIGHT_PX,
    theme.iconFill,
    theme.iconAccent
  );

  // 5. Level text (秘密 / 机密 / 绝密)
  const textCenterY = rect.y1 + height / 2 + 0.2;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = `600 ${LEVEL_FONT_SIZE_PX}px ${SECRECY_FONT_FAMILY}`;
  ctx.fillStyle = theme.levelText;
  ctx.fillText(parts.levelText, layout.levelX, textCenterY);

  // 6. Optional hairline divider + duration / date metadata
  if (parts.metaText && layout.dividerX != null && layout.metaX != null) {
    const dividerTop = rect.y1 + (height - DIVIDER_HEIGHT_PX) / 2;
    ctx.fillStyle = theme.divider;
    ctx.fillRect(layout.dividerX, dividerTop, DIVIDER_WIDTH_PX, DIVIDER_HEIGHT_PX);

    ctx.font = `500 ${META_FONT_SIZE_PX}px ${SECRECY_FONT_FAMILY}`;
    ctx.fillStyle = theme.metaText;
    ctx.fillText(parts.metaText, layout.metaX, textCenterY);
  }

  ctx.restore();
}
