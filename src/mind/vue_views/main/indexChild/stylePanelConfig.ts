import rough from 'roughjs';
import type { Options } from 'roughjs/bin/core';
import { getMindFontDefinitions, resolveMindFontKey } from '@/mind/fontRegistry.js';
import type { MindNodeBorderPreset, MindNodeFillPreset } from '../nodeStyles';

export const styleColorSwatches = [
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
] as const;

export const styleFillColorSwatches = styleColorSwatches;
export const styleOutlineColorSwatches = styleColorSwatches;

export const styleFillOptions = [
  {
    key: 'rough-hachure',
    label: '手绘斜线',
    shortLabel: '斜线',
    caption: 'Hachure',
    previewSvg: buildFillPreviewSvg({
      fillStyle: 'hachure',
      fillColor: '#f59e0b',
      strokeColor: '#334155',
      roughness: 0.85,
      hachureGap: 2.6,
      fillWeight: 2.6,
    }),
  },
  {
    key: 'rough-cross',
    label: '交叉排线',
    shortLabel: '交叉',
    caption: 'Cross-hatch',
    previewSvg: buildFillPreviewSvg({
      fillStyle: 'cross-hatch',
      fillColor: '#a855f7',
      strokeColor: '#334155',
      roughness: 0.9,
      hachureGap: 4.5,
      fillWeight: 1.4,
    }),
  },
  {
    key: 'rough-dots',
    label: '点状填充',
    shortLabel: '点状',
    caption: 'Dots',
    previewSvg: buildFillPreviewSvg({
      fillStyle: 'dots',
      fillColor: '#0ea5e9',
      strokeColor: '#334155',
      roughness: 0.85,
      hachureGap: 5.5,
      fillWeight: 1.5,
    }),
  },
  {
    key: 'solid',
    label: '纯色填充',
    shortLabel: '纯色',
    caption: 'Solid',
    previewSvg: buildFillPreviewSvg({
      fillStyle: 'solid',
      fillColor: '#1e293b',
      strokeColor: '#0f172a',
      roughness: 0.15,
      fillWeight: 0.8,
    }),
  },
  {
    key: 'none',
    label: '无填充',
    shortLabel: '无',
    caption: 'None',
    previewSvg: buildNoneFillPreviewSvg(),
  },
] as const;

export const styleBorderOptions = [
  {
    key: 'clean',
    label: '标准实线',
    shortLabel: '实线',
    caption: 'Clean',
    previewSvg: buildCleanBorderPreviewSvg(),
  },
  {
    key: 'rough-solid',
    label: '手绘实线',
    shortLabel: '手绘',
    caption: 'Rough solid',
    previewSvg: buildRoughBorderPreviewSvg({
      strokeColor: '#1e293b',
      strokeWidth: 1.6,
      roughness: 0.95,
      bowing: 0.9,
    }),
  },
  {
    key: 'rough-dashed',
    label: '手绘虚线',
    shortLabel: '虚线',
    caption: 'Rough dashed',
    previewSvg: buildRoughDashedBorderPreviewSvg({
      strokeColor: '#1e293b',
      strokeWidth: 1.6,
      roughness: 0.95,
      bowing: 0.95,
    }),
  },
  {
    key: 'none',
    label: '无边框',
    shortLabel: '无',
    caption: 'None',
    previewSvg: buildNoBorderPreviewSvg(),
  },
] as const;

export const styleStrokeWidthOptions = [
  { key: 'hairline', label: '极细', previewPx: 1 },
  { key: 'thin', label: '细', previewPx: 2 },
  { key: 'medium', label: '中等', previewPx: 3 },
  { key: 'thick', label: '粗', previewPx: 4 },
  { key: 'heavy', label: '极粗', previewPx: 6 },
] as const;

const currentPlatform = typeof window !== 'undefined' ? window.electronAPI?.platform : undefined;

export type StyleFontKey = 'platform-default' | 'alibaba-puhuiti' | 'source-han-serif' | 'maru-sc';

type StyleFontDefinition = {
  key: StyleFontKey;
  label: string;
  sample: string;
  fontFamily: string;
  downloadable: boolean;
};

export const styleFontDefinitions: ReadonlyArray<StyleFontDefinition> = getMindFontDefinitions(currentPlatform).map((option) => ({
  key: option.key as StyleFontKey,
  label: option.label,
  sample: option.sample,
  fontFamily: option.fontFamily,
  downloadable: !!option.downloadable,
}));

export const styleFontSizes = [12, 14, 16, 18, 20, 24, 28, 32, 36, 48] as const;

export const styleTextToggleOptions = [
  { key: 'bold', label: '粗体', glyph: 'B', previewClass: 'is-bold' },
  { key: 'italic', label: '斜体', glyph: 'I', previewClass: 'is-italic' },
  { key: 'underline', label: '下划线', glyph: 'U', previewClass: 'is-underline' },
  { key: 'strike', label: '删除线', glyph: 'S', previewClass: 'is-strike' },
] as const;

export const styleTextAlignOptions = [
  { key: 'left', label: '左对齐' },
  { key: 'center', label: '居中对齐' },
  { key: 'right', label: '右对齐' },
] as const;

export type StyleFillPresetKey = (typeof styleFillOptions)[number]['key'];
export type StyleBorderPresetKey = (typeof styleBorderOptions)[number]['key'];
export type StyleBorderWidthKey = (typeof styleStrokeWidthOptions)[number]['key'];
export type StyleFontSizeValue = (typeof styleFontSizes)[number];
export type StyleTextToggleKey = (typeof styleTextToggleOptions)[number]['key'];
export type StyleTextAlignKey = (typeof styleTextAlignOptions)[number]['key'];

export function mapFillPresetKeyToNodePreset(key: StyleFillPresetKey): MindNodeFillPreset {
  if (key === 'rough-cross') return 'rough-cross';
  if (key === 'rough-dots') return 'rough-dots';
  if (key === 'solid') return 'solid';
  if (key === 'none') return 'none';
  return 'rough-hachure';
}

export function mapNodeFillPresetToPanelKey(preset: MindNodeFillPreset): StyleFillPresetKey {
  return preset;
}

export function mapBorderPresetKeyToNodePreset(key: StyleBorderPresetKey): MindNodeBorderPreset {
  if (key === 'clean') return 'clean';
  if (key === 'rough-dashed') return 'rough-dashed';
  if (key === 'none') return 'none';
  return 'rough-solid';
}

export function mapNodeBorderPresetToPanelKey(preset: MindNodeBorderPreset): StyleBorderPresetKey {
  return preset;
}

export function resolveStrokeWidthKey(strokeWidthPx: number): StyleBorderWidthKey {
  return styleStrokeWidthOptions.reduce((closest, option) => {
    const closestDistance = Math.abs(closest.previewPx - strokeWidthPx);
    const nextDistance = Math.abs(option.previewPx - strokeWidthPx);
    return nextDistance < closestDistance ? option : closest;
  }).key;
}

export function mapBorderWidthKeyToStrokeWidth(key: StyleBorderWidthKey) {
  return styleStrokeWidthOptions.find((option) => option.key === key)?.previewPx ?? 3;
}

export function resolveFontOptionKey(fontFamily: string): StyleFontKey {
  return resolveMindFontKey(fontFamily, currentPlatform) as StyleFontKey;
}

export function resolveFontSizeValue(fontSizePx: number): StyleFontSizeValue {
  return styleFontSizes.reduce((closest, option) => {
    const closestDistance = Math.abs(closest - fontSizePx);
    const nextDistance = Math.abs(option - fontSizePx);
    return nextDistance < closestDistance ? option : closest;
  });
}

function normalizeStyleToken(value: string | null | undefined) {
  return (value ?? '').trim().toLowerCase();
}

function buildPreviewSvgFrame(inner: string) {
  return [
    '<svg viewBox="0 0 48 34" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">',
    inner,
    '</svg>',
  ].join('');
}

function createPreviewRoundedRectPathData(x: number, y: number, width: number, height: number, radius: number) {
  const r = Math.max(0, Math.min(radius, width / 2, height / 2));
  if (r <= 0) {
    return `M ${x} ${y} L ${x + width} ${y} L ${x + width} ${y + height} L ${x} ${y + height} Z`;
  }
  return [
    `M ${x + r} ${y}`,
    `L ${x + width - r} ${y}`,
    `Q ${x + width} ${y} ${x + width} ${y + r}`,
    `L ${x + width} ${y + height - r}`,
    `Q ${x + width} ${y + height} ${x + width - r} ${y + height}`,
    `L ${x + r} ${y + height}`,
    `Q ${x} ${y + height} ${x} ${y + height - r}`,
    `L ${x} ${y + r}`,
    `Q ${x} ${y} ${x + r} ${y}`,
    'Z',
  ].join(' ');
}

function renderRoughPathToSvg(pathData: string, options: Options) {
  const generator = rough.generator();
  const drawable = generator.path(pathData, {
    seed: 19,
    preserveVertices: false,
    ...options,
  });

  return generator.toPaths(drawable).map((path) => [
    `<path d="${path.d}"`,
    `fill="${path.fill ?? 'none'}"`,
    `stroke="${path.stroke ?? 'none'}"`,
    `stroke-width="${path.strokeWidth ?? 1}"`,
    options.strokeLineDash?.length ? `stroke-dasharray="${options.strokeLineDash.join(' ')}"` : '',
    'stroke-linecap="round"',
    'stroke-linejoin="round"',
    '/>',
  ].filter(Boolean).join(' ')).join('');
}

function buildFillPreviewSvg(options: {
  fillStyle: NonNullable<Options['fillStyle']>;
  fillColor: string;
  strokeColor: string;
  roughness: number;
  hachureGap?: number;
  fillWeight: number;
}) {
  const roundedPath = createPreviewRoundedRectPathData(6, 5, 36, 24, 7);
  return buildPreviewSvgFrame(renderRoughPathToSvg(roundedPath, {
    fill: options.fillColor,
    fillStyle: options.fillStyle,
    fillWeight: options.fillWeight,
    hachureGap: options.hachureGap,
    hachureAngle: 58,
    stroke: options.strokeColor,
    strokeWidth: 1.25,
    roughness: options.roughness,
    bowing: 0.85,
    disableMultiStrokeFill: options.fillStyle === 'solid',
  }));
}

function buildNoneFillPreviewSvg() {
  return buildPreviewSvgFrame([
    '<rect x="6" y="5" width="36" height="24" rx="7" fill="rgba(248, 250, 252, 0.7)" stroke="rgba(148, 163, 184, 0.8)" stroke-dasharray="3.5 3.5" stroke-width="1.2" />',
    '<path d="M12 24 L36 10" stroke="rgba(148, 163, 184, 0.85)" stroke-width="1.6" stroke-linecap="round" />',
  ].join(''));
}

function buildCleanBorderPreviewSvg() {
  return buildPreviewSvgFrame([
    '<rect x="6" y="5" width="36" height="24" rx="7" fill="#f8fafc" stroke="#1e293b" stroke-width="1.6" />',
  ].join(''));
}

function buildRoughBorderPreviewSvg(options: {
  strokeColor: string;
  strokeWidth: number;
  roughness: number;
  bowing: number;
  strokeLineDash?: number[];
}) {
  const roundedPath = createPreviewRoundedRectPathData(6, 5, 36, 24, 7);
  return buildPreviewSvgFrame([
    '<rect x="6" y="5" width="36" height="24" rx="7" fill="#f8fafc" stroke="none" />',
    renderRoughPathToSvg(roundedPath, {
      fill: 'transparent',
      stroke: options.strokeColor,
      strokeWidth: options.strokeWidth,
      roughness: options.roughness,
      bowing: options.bowing,
      strokeLineDash: options.strokeLineDash,
      fillStyle: 'solid',
      disableMultiStrokeFill: true,
    }),
  ].join(''));
}

function buildRoughDashedBorderPreviewSvg(options: {
  strokeColor: string;
  strokeWidth: number;
  roughness: number;
  bowing: number;
}) {
  return buildRoughBorderPreviewSvg({
    ...options,
    strokeLineDash: [5, 4],
  });
}

function buildNoBorderPreviewSvg() {
  return buildPreviewSvgFrame([
    '<rect x="6" y="5" width="36" height="24" rx="7" fill="#e2e8f0" stroke="none" />',
    '<path d="M12 24 L36 10" stroke="rgba(100, 116, 139, 0.78)" stroke-width="1.6" stroke-linecap="round" />',
  ].join(''));
}

export function isDarkColorSwatch(color: string | null | undefined): boolean {
  const value = normalizeStyleToken(color);
  if (!value || value === 'transparent' || value.startsWith('rgba(0, 0, 0, 0)')) return false;
  const hex = value.replace('#', '');
  if (/^[0-9a-f]{6}$/.test(hex)) {
    const r = parseInt(hex.slice(0, 2), 16);
    const g = parseInt(hex.slice(2, 4), 16);
    const b = parseInt(hex.slice(4, 6), 16);
    const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    return luminance < 0.58;
  }
  return false;
}
