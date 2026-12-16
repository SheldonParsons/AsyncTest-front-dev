import type { NodeShapeStyle } from '@/mind/model/amindDoc';
import type { MindNodeRole } from './nodeStyles';

export type MindBuiltinColorSchemeKey =
  | 'basic'
  | 'rainbow'
  | 'paper-warm'
  | 'nordic-mist'
  | 'matcha-studio'
  | 'editorial-ink'
  | 'dark-slate'
  | 'dark-midnight';
export type MindColorSchemeKey = string;
export type MindBranchEdgeStyle = 'polyline' | 'bezier' | 'tapered';
export type MindCanvasPattern = 'none' | 'dots' | 'grid';

export type MindCanvasTheme = {
  isDark: boolean;
  canvasBg: string;
  edgeDefaultColor: string;
  summaryBracketColor: string;
  canvasPatternColor: string;
};

export type MindColorSchemeLayerStyle = {
  fill: string;
  stroke: string;
  textColor: string;
  fillPreset?: NonNullable<NodeShapeStyle['fillPreset']>;
  borderPreset?: NonNullable<NodeShapeStyle['borderPreset']>;
  strokeWidthPx?: number;
  fontSizePx?: number;
  fontWeight?: number;
};

export type MindColorSchemeBranchStyle = {
  secondary: MindColorSchemeLayerStyle;
  default: MindColorSchemeLayerStyle;
};

export type MindColorScheme = {
  key: MindColorSchemeKey;
  name: string;
  description: string;
  isDark?: boolean;
  canvasBg?: string;
  edgeDefaultColor?: string;
  summaryBracketColor?: string;
  canvasPatternColor?: string;
  root: MindColorSchemeLayerStyle;
  secondary: MindColorSchemeLayerStyle;
  default: MindColorSchemeLayerStyle;
  branches?: MindColorSchemeBranchStyle[];
  custom?: boolean;
};

function rgb(r: number, g: number, b: number) {
  return `rgb(${r}, ${g}, ${b})`;
}

function darkenTintRgb(r: number, g: number, b: number, baseR: number, baseG: number, baseB: number, tintWeight = 0.16) {
  const mix = (channel: number, base: number) => Math.round(base * (1 - tintWeight) + channel * tintWeight);
  return rgb(mix(r, baseR), mix(g, baseG), mix(b, baseB));
}

function lightenRgb(r: number, g: number, b: number, amount = 0.82) {
  const mix = (channel: number) => Math.round(channel + (255 - channel) * amount);
  return rgb(mix(r), mix(g), mix(b));
}

const BASIC_ROOT: MindColorSchemeLayerStyle = {
  fill: '#D0D0D0',
  stroke: 'rgba(0, 0, 0, 0)',
  textColor: '#111111',
  fillPreset: 'solid',
  borderPreset: 'none',
};

const BASIC_SECONDARY: MindColorSchemeLayerStyle = {
  fill: '#D02F48',
  stroke: '#111111',
  textColor: '#ffffff',
  fillPreset: 'rough-hachure',
  borderPreset: 'rough-solid',
};

const BASIC_DEFAULT: MindColorSchemeLayerStyle = {
  fill: '#EEEEEE',
  stroke: '#111111',
  textColor: '#111111',
  fillPreset: 'rough-hachure',
  borderPreset: 'rough-solid',
};

const RAINBOW_SECONDARY_TEXT_STYLE = {
  fontSizePx: 16,
  fontWeight: 400,
} as const;

const RAINBOW_DEFAULT_TEXT_STYLE = {
  fontSizePx: 14,
  fontWeight: 400,
} as const;

export const mindColorSchemes: ReadonlyArray<MindColorScheme> = [
  {
    key: 'rainbow',
    name: '彩虹',
    description: '轻盈多分支',
    root: {
      fill: rgb(0, 2, 39),
      stroke: 'rgba(0, 0, 0, 0)',
      textColor: '#ffffff',
      fillPreset: 'solid',
      borderPreset: 'none',
      fontSizePx: 32,
    },
    secondary: {
      fill: rgb(230, 82, 68),
      stroke: rgb(230, 82, 68),
      textColor: '#ffffff',
      fillPreset: 'solid',
      borderPreset: 'none',
      ...RAINBOW_SECONDARY_TEXT_STYLE,
    },
    default: {
      fill: lightenRgb(230, 82, 68),
      stroke: rgb(230, 82, 68),
      textColor: '#1f2937',
      fillPreset: 'solid',
      borderPreset: 'none',
      ...RAINBOW_DEFAULT_TEXT_STYLE,
    },
    branches: [
      {
        secondary: { fill: rgb(230, 82, 68), stroke: rgb(230, 82, 68), textColor: '#ffffff', fillPreset: 'solid', borderPreset: 'none', ...RAINBOW_SECONDARY_TEXT_STYLE },
        default: { fill: lightenRgb(230, 82, 68), stroke: rgb(230, 82, 68), textColor: '#1f2937', fillPreset: 'solid', borderPreset: 'none', ...RAINBOW_DEFAULT_TEXT_STYLE },
      },
      {
        secondary: { fill: rgb(234, 164, 93), stroke: rgb(234, 164, 93), textColor: '#111111', fillPreset: 'solid', borderPreset: 'none', ...RAINBOW_SECONDARY_TEXT_STYLE },
        default: { fill: lightenRgb(234, 164, 93), stroke: rgb(234, 164, 93), textColor: '#1f2937', fillPreset: 'solid', borderPreset: 'none', ...RAINBOW_DEFAULT_TEXT_STYLE },
      },
      {
        secondary: { fill: rgb(238, 212, 78), stroke: rgb(238, 212, 78), textColor: '#111111', fillPreset: 'solid', borderPreset: 'none', ...RAINBOW_SECONDARY_TEXT_STYLE },
        default: { fill: lightenRgb(238, 212, 78), stroke: rgb(238, 212, 78), textColor: '#1f2937', fillPreset: 'solid', borderPreset: 'none', ...RAINBOW_DEFAULT_TEXT_STYLE },
      },
      {
        secondary: { fill: rgb(83, 183, 127), stroke: rgb(83, 183, 127), textColor: '#ffffff', fillPreset: 'solid', borderPreset: 'none', ...RAINBOW_SECONDARY_TEXT_STYLE },
        default: { fill: lightenRgb(83, 183, 127), stroke: rgb(83, 183, 127), textColor: '#1f2937', fillPreset: 'solid', borderPreset: 'none', ...RAINBOW_DEFAULT_TEXT_STYLE },
      },
      {
        secondary: { fill: rgb(79, 105, 246), stroke: rgb(79, 105, 246), textColor: '#ffffff', fillPreset: 'solid', borderPreset: 'none', ...RAINBOW_SECONDARY_TEXT_STYLE },
        default: { fill: lightenRgb(79, 105, 246), stroke: rgb(79, 105, 246), textColor: '#1f2937', fillPreset: 'solid', borderPreset: 'none', ...RAINBOW_DEFAULT_TEXT_STYLE },
      },
      {
        secondary: { fill: rgb(76, 73, 183), stroke: rgb(76, 73, 183), textColor: '#ffffff', fillPreset: 'solid', borderPreset: 'none', ...RAINBOW_SECONDARY_TEXT_STYLE },
        default: { fill: lightenRgb(76, 73, 183), stroke: rgb(76, 73, 183), textColor: '#1f2937', fillPreset: 'solid', borderPreset: 'none', ...RAINBOW_DEFAULT_TEXT_STYLE },
      },
    ],
  },
  {
    key: 'basic',
    name: '基础',
    description: '当前默认配色',
    isDark: false,
    canvasBg: '#ffffff',
    root: BASIC_ROOT,
    secondary: BASIC_SECONDARY,
    default: BASIC_DEFAULT,
  },
  {
    key: 'paper-warm',
    name: '暖纸书卷',
    description: '低蓝光暖纸底 · 柔和人文色系',
    isDark: false,
    canvasBg: '#FAF8F4',
    edgeDefaultColor: '#9C8B7A',
    summaryBracketColor: '#7C6A58',
    canvasPatternColor: 'rgba(120, 96, 72, 0.16)',
    root: {
      fill: '#2C221E',
      stroke: 'rgba(0, 0, 0, 0)',
      textColor: '#FAF8F4',
      fillPreset: 'solid',
      borderPreset: 'none',
      fontSizePx: 32,
    },
    secondary: {
      fill: '#C65D47',
      stroke: '#C65D47',
      textColor: '#ffffff',
      fillPreset: 'solid',
      borderPreset: 'none',
      ...RAINBOW_SECONDARY_TEXT_STYLE,
    },
    default: {
      fill: '#F7E7E2',
      stroke: '#C65D47',
      textColor: '#2C221E',
      fillPreset: 'solid',
      borderPreset: 'none',
      ...RAINBOW_DEFAULT_TEXT_STYLE,
    },
    branches: [
      {
        secondary: { fill: '#C65D47', stroke: '#C65D47', textColor: '#ffffff', fillPreset: 'solid', borderPreset: 'none', ...RAINBOW_SECONDARY_TEXT_STYLE },
        default: { fill: '#F7E7E2', stroke: '#C65D47', textColor: '#2C221E', fillPreset: 'solid', borderPreset: 'none', ...RAINBOW_DEFAULT_TEXT_STYLE },
      },
      {
        secondary: { fill: '#C88A36', stroke: '#C88A36', textColor: '#ffffff', fillPreset: 'solid', borderPreset: 'none', ...RAINBOW_SECONDARY_TEXT_STYLE },
        default: { fill: '#F7EEDB', stroke: '#C88A36', textColor: '#2C221E', fillPreset: 'solid', borderPreset: 'none', ...RAINBOW_DEFAULT_TEXT_STYLE },
      },
      {
        secondary: { fill: '#5D8256', stroke: '#5D8256', textColor: '#ffffff', fillPreset: 'solid', borderPreset: 'none', ...RAINBOW_SECONDARY_TEXT_STYLE },
        default: { fill: '#E5EFE3', stroke: '#5D8256', textColor: '#2C221E', fillPreset: 'solid', borderPreset: 'none', ...RAINBOW_DEFAULT_TEXT_STYLE },
      },
      {
        secondary: { fill: '#3D7A80', stroke: '#3D7A80', textColor: '#ffffff', fillPreset: 'solid', borderPreset: 'none', ...RAINBOW_SECONDARY_TEXT_STYLE },
        default: { fill: '#E1EEF0', stroke: '#3D7A80', textColor: '#2C221E', fillPreset: 'solid', borderPreset: 'none', ...RAINBOW_DEFAULT_TEXT_STYLE },
      },
      {
        secondary: { fill: '#56638A', stroke: '#56638A', textColor: '#ffffff', fillPreset: 'solid', borderPreset: 'none', ...RAINBOW_SECONDARY_TEXT_STYLE },
        default: { fill: '#E6E9F2', stroke: '#56638A', textColor: '#2C221E', fillPreset: 'solid', borderPreset: 'none', ...RAINBOW_DEFAULT_TEXT_STYLE },
      },
      {
        secondary: { fill: '#8B5A78', stroke: '#8B5A78', textColor: '#ffffff', fillPreset: 'solid', borderPreset: 'none', ...RAINBOW_SECONDARY_TEXT_STYLE },
        default: { fill: '#F1E6ED', stroke: '#8B5A78', textColor: '#2C221E', fillPreset: 'solid', borderPreset: 'none', ...RAINBOW_DEFAULT_TEXT_STYLE },
      },
    ],
  },
  {
    key: 'nordic-mist',
    name: '北欧雾蓝',
    description: '清透冷灰底 · 适合技术架构评审',
    isDark: false,
    canvasBg: '#F4F7FB',
    edgeDefaultColor: '#7B8FA6',
    summaryBracketColor: '#5B7088',
    canvasPatternColor: 'rgba(51, 82, 118, 0.15)',
    root: {
      fill: '#172A45',
      stroke: 'rgba(0, 0, 0, 0)',
      textColor: '#ffffff',
      fillPreset: 'solid',
      borderPreset: 'none',
      fontSizePx: 32,
    },
    secondary: {
      fill: '#3B6EA5',
      stroke: '#3B6EA5',
      textColor: '#ffffff',
      fillPreset: 'solid',
      borderPreset: 'none',
      ...RAINBOW_SECONDARY_TEXT_STYLE,
    },
    default: {
      fill: '#E3EDF8',
      stroke: '#3B6EA5',
      textColor: '#1E293B',
      fillPreset: 'solid',
      borderPreset: 'none',
      ...RAINBOW_DEFAULT_TEXT_STYLE,
    },
    branches: [
      {
        secondary: { fill: '#3B6EA5', stroke: '#3B6EA5', textColor: '#ffffff', fillPreset: 'solid', borderPreset: 'none', ...RAINBOW_SECONDARY_TEXT_STYLE },
        default: { fill: '#E3EDF8', stroke: '#3B6EA5', textColor: '#1E293B', fillPreset: 'solid', borderPreset: 'none', ...RAINBOW_DEFAULT_TEXT_STYLE },
      },
      {
        secondary: { fill: '#2F8F9D', stroke: '#2F8F9D', textColor: '#ffffff', fillPreset: 'solid', borderPreset: 'none', ...RAINBOW_SECONDARY_TEXT_STYLE },
        default: { fill: '#DFF1F4', stroke: '#2F8F9D', textColor: '#1E293B', fillPreset: 'solid', borderPreset: 'none', ...RAINBOW_DEFAULT_TEXT_STYLE },
      },
      {
        secondary: { fill: '#6B6BA8', stroke: '#6B6BA8', textColor: '#ffffff', fillPreset: 'solid', borderPreset: 'none', ...RAINBOW_SECONDARY_TEXT_STYLE },
        default: { fill: '#EAEAF6', stroke: '#6B6BA8', textColor: '#1E293B', fillPreset: 'solid', borderPreset: 'none', ...RAINBOW_DEFAULT_TEXT_STYLE },
      },
      {
        secondary: { fill: '#4D7C8A', stroke: '#4D7C8A', textColor: '#ffffff', fillPreset: 'solid', borderPreset: 'none', ...RAINBOW_SECONDARY_TEXT_STYLE },
        default: { fill: '#E4EEF1', stroke: '#4D7C8A', textColor: '#1E293B', fillPreset: 'solid', borderPreset: 'none', ...RAINBOW_DEFAULT_TEXT_STYLE },
      },
      {
        secondary: { fill: '#4F5D8C', stroke: '#4F5D8C', textColor: '#ffffff', fillPreset: 'solid', borderPreset: 'none', ...RAINBOW_SECONDARY_TEXT_STYLE },
        default: { fill: '#E5E8F2', stroke: '#4F5D8C', textColor: '#1E293B', fillPreset: 'solid', borderPreset: 'none', ...RAINBOW_DEFAULT_TEXT_STYLE },
      },
      {
        secondary: { fill: '#508A78', stroke: '#508A78', textColor: '#ffffff', fillPreset: 'solid', borderPreset: 'none', ...RAINBOW_SECONDARY_TEXT_STYLE },
        default: { fill: '#E2F0EB', stroke: '#508A78', textColor: '#1E293B', fillPreset: 'solid', borderPreset: 'none', ...RAINBOW_DEFAULT_TEXT_STYLE },
      },
    ],
  },
  {
    key: 'matcha-studio',
    name: '青岚工作室',
    description: '微青自然底 · 清爽有序层次',
    isDark: false,
    canvasBg: '#F4F8F5',
    edgeDefaultColor: '#6D8A7B',
    summaryBracketColor: '#4E6B5D',
    canvasPatternColor: 'rgba(45, 92, 68, 0.15)',
    root: {
      fill: '#1A362D',
      stroke: 'rgba(0, 0, 0, 0)',
      textColor: '#ffffff',
      fillPreset: 'solid',
      borderPreset: 'none',
      fontSizePx: 32,
    },
    secondary: {
      fill: '#2F855A',
      stroke: '#2F855A',
      textColor: '#ffffff',
      fillPreset: 'solid',
      borderPreset: 'none',
      ...RAINBOW_SECONDARY_TEXT_STYLE,
    },
    default: {
      fill: '#E1F2E8',
      stroke: '#2F855A',
      textColor: '#1B2E26',
      fillPreset: 'solid',
      borderPreset: 'none',
      ...RAINBOW_DEFAULT_TEXT_STYLE,
    },
    branches: [
      {
        secondary: { fill: '#2F855A', stroke: '#2F855A', textColor: '#ffffff', fillPreset: 'solid', borderPreset: 'none', ...RAINBOW_SECONDARY_TEXT_STYLE },
        default: { fill: '#E1F2E8', stroke: '#2F855A', textColor: '#1B2E26', fillPreset: 'solid', borderPreset: 'none', ...RAINBOW_DEFAULT_TEXT_STYLE },
      },
      {
        secondary: { fill: '#31828A', stroke: '#31828A', textColor: '#ffffff', fillPreset: 'solid', borderPreset: 'none', ...RAINBOW_SECONDARY_TEXT_STYLE },
        default: { fill: '#E0F0F2', stroke: '#31828A', textColor: '#1B2E26', fillPreset: 'solid', borderPreset: 'none', ...RAINBOW_DEFAULT_TEXT_STYLE },
      },
      {
        secondary: { fill: '#4C9A70', stroke: '#4C9A70', textColor: '#ffffff', fillPreset: 'solid', borderPreset: 'none', ...RAINBOW_SECONDARY_TEXT_STYLE },
        default: { fill: '#E4F4EB', stroke: '#4C9A70', textColor: '#1B2E26', fillPreset: 'solid', borderPreset: 'none', ...RAINBOW_DEFAULT_TEXT_STYLE },
      },
      {
        secondary: { fill: '#B98548', stroke: '#B98548', textColor: '#ffffff', fillPreset: 'solid', borderPreset: 'none', ...RAINBOW_SECONDARY_TEXT_STYLE },
        default: { fill: '#F5EDE0', stroke: '#B98548', textColor: '#1B2E26', fillPreset: 'solid', borderPreset: 'none', ...RAINBOW_DEFAULT_TEXT_STYLE },
      },
      {
        secondary: { fill: '#C46B5E', stroke: '#C46B5E', textColor: '#ffffff', fillPreset: 'solid', borderPreset: 'none', ...RAINBOW_SECONDARY_TEXT_STYLE },
        default: { fill: '#F6E8E6', stroke: '#C46B5E', textColor: '#1B2E26', fillPreset: 'solid', borderPreset: 'none', ...RAINBOW_DEFAULT_TEXT_STYLE },
      },
      {
        secondary: { fill: '#6E6AA8', stroke: '#6E6AA8', textColor: '#ffffff', fillPreset: 'solid', borderPreset: 'none', ...RAINBOW_SECONDARY_TEXT_STYLE },
        default: { fill: '#EAE9F5', stroke: '#6E6AA8', textColor: '#1B2E26', fillPreset: 'solid', borderPreset: 'none', ...RAINBOW_DEFAULT_TEXT_STYLE },
      },
    ],
  },
  {
    key: 'editorial-ink',
    name: '极简墨稿',
    description: '黑白灰克制层级 · 适合打印与汇报',
    isDark: false,
    canvasBg: '#F7F7F5',
    edgeDefaultColor: '#71717A',
    summaryBracketColor: '#52525B',
    canvasPatternColor: 'rgba(24, 24, 27, 0.14)',
    root: {
      fill: '#18181B',
      stroke: 'rgba(0, 0, 0, 0)',
      textColor: '#ffffff',
      fillPreset: 'solid',
      borderPreset: 'none',
      fontSizePx: 32,
    },
    secondary: {
      fill: '#3F3F46',
      stroke: '#3F3F46',
      textColor: '#ffffff',
      fillPreset: 'solid',
      borderPreset: 'none',
      ...RAINBOW_SECONDARY_TEXT_STYLE,
    },
    default: {
      fill: '#FFFFFF',
      stroke: '#A1A1AA',
      textColor: '#18181B',
      fillPreset: 'solid',
      borderPreset: 'clean',
      strokeWidthPx: 1,
      ...RAINBOW_DEFAULT_TEXT_STYLE,
    },
  },
  {
    key: 'dark-slate',
    name: '护眼深灰',
    description: '低眩光长时评审',
    isDark: true,
    canvasBg: '#161b22',
    edgeDefaultColor: '#7d8590',
    summaryBracketColor: '#8b949e',
    root: {
      fill: '#2563eb',
      stroke: '#60a5fa',
      textColor: '#ffffff',
      fillPreset: 'solid',
      borderPreset: 'none',
      fontSizePx: 32,
      fontWeight: 700,
    },
    secondary: {
      fill: rgb(224, 108, 117),
      stroke: rgb(224, 108, 117),
      textColor: '#ffffff',
      fillPreset: 'solid',
      borderPreset: 'none',
      ...RAINBOW_SECONDARY_TEXT_STYLE,
    },
    default: {
      fill: darkenTintRgb(224, 108, 117, 30, 36, 44, 0.16),
      stroke: rgb(224, 108, 117),
      textColor: '#e6edf3',
      fillPreset: 'solid',
      borderPreset: 'clean',
      strokeWidthPx: 1,
      ...RAINBOW_DEFAULT_TEXT_STYLE,
    },
    branches: [
      {
        secondary: { fill: rgb(224, 108, 117), stroke: rgb(224, 108, 117), textColor: '#ffffff', fillPreset: 'solid', borderPreset: 'none', ...RAINBOW_SECONDARY_TEXT_STYLE },
        default: { fill: darkenTintRgb(224, 108, 117, 30, 36, 44, 0.18), stroke: 'rgba(224, 108, 117, 0.72)', textColor: '#e6edf3', fillPreset: 'solid', borderPreset: 'clean', strokeWidthPx: 1, ...RAINBOW_DEFAULT_TEXT_STYLE },
      },
      {
        secondary: { fill: rgb(219, 154, 96), stroke: rgb(219, 154, 96), textColor: '#161b22', fillPreset: 'solid', borderPreset: 'none', ...RAINBOW_SECONDARY_TEXT_STYLE },
        default: { fill: darkenTintRgb(219, 154, 96, 30, 36, 44, 0.18), stroke: 'rgba(219, 154, 96, 0.72)', textColor: '#e6edf3', fillPreset: 'solid', borderPreset: 'clean', strokeWidthPx: 1, ...RAINBOW_DEFAULT_TEXT_STYLE },
      },
      {
        secondary: { fill: rgb(107, 191, 138), stroke: rgb(107, 191, 138), textColor: '#111827', fillPreset: 'solid', borderPreset: 'none', ...RAINBOW_SECONDARY_TEXT_STYLE },
        default: { fill: darkenTintRgb(107, 191, 138, 30, 36, 44, 0.18), stroke: 'rgba(107, 191, 138, 0.72)', textColor: '#e6edf3', fillPreset: 'solid', borderPreset: 'clean', strokeWidthPx: 1, ...RAINBOW_DEFAULT_TEXT_STYLE },
      },
      {
        secondary: { fill: rgb(86, 182, 194), stroke: rgb(86, 182, 194), textColor: '#111827', fillPreset: 'solid', borderPreset: 'none', ...RAINBOW_SECONDARY_TEXT_STYLE },
        default: { fill: darkenTintRgb(86, 182, 194, 30, 36, 44, 0.18), stroke: 'rgba(86, 182, 194, 0.72)', textColor: '#e6edf3', fillPreset: 'solid', borderPreset: 'clean', strokeWidthPx: 1, ...RAINBOW_DEFAULT_TEXT_STYLE },
      },
      {
        secondary: { fill: rgb(97, 175, 239), stroke: rgb(97, 175, 239), textColor: '#0f172a', fillPreset: 'solid', borderPreset: 'none', ...RAINBOW_SECONDARY_TEXT_STYLE },
        default: { fill: darkenTintRgb(97, 175, 239, 30, 36, 44, 0.18), stroke: 'rgba(97, 175, 239, 0.72)', textColor: '#e6edf3', fillPreset: 'solid', borderPreset: 'clean', strokeWidthPx: 1, ...RAINBOW_DEFAULT_TEXT_STYLE },
      },
      {
        secondary: { fill: rgb(180, 142, 196), stroke: rgb(180, 142, 196), textColor: '#111827', fillPreset: 'solid', borderPreset: 'none', ...RAINBOW_SECONDARY_TEXT_STYLE },
        default: { fill: darkenTintRgb(180, 142, 196, 30, 36, 44, 0.18), stroke: 'rgba(180, 142, 196, 0.72)', textColor: '#e6edf3', fillPreset: 'solid', borderPreset: 'clean', strokeWidthPx: 1, ...RAINBOW_DEFAULT_TEXT_STYLE },
      },
    ],
  },
  {
    key: 'dark-midnight',
    name: '深邃午夜',
    description: '高对比暗黑聚焦',
    isDark: true,
    canvasBg: '#0f172a',
    edgeDefaultColor: '#94a3b8',
    summaryBracketColor: '#94a3b8',
    root: {
      fill: '#f8fafc',
      stroke: '#e2e8f0',
      textColor: '#0f172a',
      fillPreset: 'solid',
      borderPreset: 'none',
      fontSizePx: 32,
      fontWeight: 700,
    },
    secondary: {
      fill: '#f43f5e',
      stroke: '#f43f5e',
      textColor: '#ffffff',
      fillPreset: 'solid',
      borderPreset: 'none',
      ...RAINBOW_SECONDARY_TEXT_STYLE,
    },
    default: {
      fill: darkenTintRgb(244, 63, 94, 24, 34, 54, 0.18),
      stroke: '#fb7185',
      textColor: '#f1f5f9',
      fillPreset: 'solid',
      borderPreset: 'clean',
      strokeWidthPx: 1,
      ...RAINBOW_DEFAULT_TEXT_STYLE,
    },
    branches: [
      {
        secondary: { fill: '#f43f5e', stroke: '#f43f5e', textColor: '#ffffff', fillPreset: 'solid', borderPreset: 'none', ...RAINBOW_SECONDARY_TEXT_STYLE },
        default: { fill: darkenTintRgb(244, 63, 94, 24, 34, 54, 0.2), stroke: 'rgba(251, 113, 133, 0.72)', textColor: '#f1f5f9', fillPreset: 'solid', borderPreset: 'clean', strokeWidthPx: 1, ...RAINBOW_DEFAULT_TEXT_STYLE },
      },
      {
        secondary: { fill: '#fb923c', stroke: '#fb923c', textColor: '#0f172a', fillPreset: 'solid', borderPreset: 'none', ...RAINBOW_SECONDARY_TEXT_STYLE },
        default: { fill: darkenTintRgb(251, 146, 60, 24, 34, 54, 0.2), stroke: 'rgba(251, 146, 60, 0.72)', textColor: '#f1f5f9', fillPreset: 'solid', borderPreset: 'clean', strokeWidthPx: 1, ...RAINBOW_DEFAULT_TEXT_STYLE },
      },
      {
        secondary: { fill: '#eab308', stroke: '#eab308', textColor: '#0f172a', fillPreset: 'solid', borderPreset: 'none', ...RAINBOW_SECONDARY_TEXT_STYLE },
        default: { fill: darkenTintRgb(234, 179, 8, 24, 34, 54, 0.2), stroke: 'rgba(250, 204, 21, 0.72)', textColor: '#f1f5f9', fillPreset: 'solid', borderPreset: 'clean', strokeWidthPx: 1, ...RAINBOW_DEFAULT_TEXT_STYLE },
      },
      {
        secondary: { fill: '#14b8a6', stroke: '#14b8a6', textColor: '#0f172a', fillPreset: 'solid', borderPreset: 'none', ...RAINBOW_SECONDARY_TEXT_STYLE },
        default: { fill: darkenTintRgb(20, 184, 166, 24, 34, 54, 0.2), stroke: 'rgba(45, 212, 191, 0.72)', textColor: '#f1f5f9', fillPreset: 'solid', borderPreset: 'clean', strokeWidthPx: 1, ...RAINBOW_DEFAULT_TEXT_STYLE },
      },
      {
        secondary: { fill: '#3b82f6', stroke: '#3b82f6', textColor: '#ffffff', fillPreset: 'solid', borderPreset: 'none', ...RAINBOW_SECONDARY_TEXT_STYLE },
        default: { fill: darkenTintRgb(59, 130, 246, 24, 34, 54, 0.2), stroke: 'rgba(96, 165, 250, 0.72)', textColor: '#f1f5f9', fillPreset: 'solid', borderPreset: 'clean', strokeWidthPx: 1, ...RAINBOW_DEFAULT_TEXT_STYLE },
      },
      {
        secondary: { fill: '#8b5cf6', stroke: '#8b5cf6', textColor: '#ffffff', fillPreset: 'solid', borderPreset: 'none', ...RAINBOW_SECONDARY_TEXT_STYLE },
        default: { fill: darkenTintRgb(139, 92, 246, 24, 34, 54, 0.2), stroke: 'rgba(167, 139, 250, 0.72)', textColor: '#f1f5f9', fillPreset: 'solid', borderPreset: 'clean', strokeWidthPx: 1, ...RAINBOW_DEFAULT_TEXT_STYLE },
      },
    ],
  },
] as const;

const colorSchemeByKey = Object.fromEntries(mindColorSchemes.map((scheme) => [scheme.key, scheme])) as Record<
  MindBuiltinColorSchemeKey,
  MindColorScheme
>;
const CUSTOM_COLOR_SCHEME_STORAGE_KEY = 'async-test:mind:custom-color-schemes:v1';

let customColorSchemeCache: MindColorScheme[] | null = null;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function normalizeLayerStyle(value: unknown, fallback: MindColorSchemeLayerStyle): MindColorSchemeLayerStyle {
  const source = isPlainObject(value) ? value : {};
  const fill = typeof source.fill === 'string' && source.fill.trim() ? source.fill : fallback.fill;
  const stroke = typeof source.stroke === 'string' && source.stroke.trim() ? source.stroke : fallback.stroke;
  const textColor = typeof source.textColor === 'string' && source.textColor.trim() ? source.textColor : fallback.textColor;
  const fillPreset =
    source.fillPreset === 'rough-hachure' ||
    source.fillPreset === 'rough-cross' ||
    source.fillPreset === 'rough-dots' ||
    source.fillPreset === 'solid' ||
    source.fillPreset === 'none'
      ? source.fillPreset
      : fallback.fillPreset;
  const borderPreset =
    source.borderPreset === 'clean' ||
    source.borderPreset === 'rough-solid' ||
    source.borderPreset === 'rough-dashed' ||
    source.borderPreset === 'none'
      ? source.borderPreset
      : fallback.borderPreset;
  const strokeWidthPx = Number.isFinite(source.strokeWidthPx) ? Number(source.strokeWidthPx) : fallback.strokeWidthPx;
  const fontSizePx = Number.isFinite(source.fontSizePx) ? Number(source.fontSizePx) : fallback.fontSizePx;
  const fontWeight = Number.isFinite(source.fontWeight) ? Number(source.fontWeight) : fallback.fontWeight;
  return {
    fill,
    stroke,
    textColor,
    fillPreset,
    borderPreset,
    ...(Number.isFinite(strokeWidthPx) ? { strokeWidthPx } : {}),
    ...(Number.isFinite(fontSizePx) ? { fontSizePx } : {}),
    ...(Number.isFinite(fontWeight) ? { fontWeight } : {}),
  };
}

function normalizeCustomColorScheme(value: unknown): MindColorScheme | null {
  if (!isPlainObject(value)) return null;
  const rawKey = typeof value.key === 'string' ? value.key.trim() : '';
  const key = rawKey.startsWith('custom:') ? rawKey : '';
  if (!key) return null;
  const name = typeof value.name === 'string' && value.name.trim() ? value.name.trim() : '自定义配色';
  return {
    key,
    name,
    description: typeof value.description === 'string' && value.description.trim() ? value.description.trim() : '本地自定义',
    root: normalizeLayerStyle(value.root, colorSchemeByKey.rainbow.root),
    secondary: normalizeLayerStyle(value.secondary, colorSchemeByKey.rainbow.secondary),
    default: normalizeLayerStyle(value.default, colorSchemeByKey.rainbow.default),
    custom: true,
  };
}

export function loadCustomMindColorSchemes(): MindColorScheme[] {
  if (typeof window === 'undefined') return [];
  if (customColorSchemeCache) return customColorSchemeCache;
  try {
    const raw = window.localStorage.getItem(CUSTOM_COLOR_SCHEME_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    customColorSchemeCache = Array.isArray(parsed)
      ? parsed.map(normalizeCustomColorScheme).filter((scheme): scheme is MindColorScheme => !!scheme)
      : [];
  } catch {
    customColorSchemeCache = [];
  }
  return customColorSchemeCache;
}

export function saveCustomMindColorSchemes(schemes: MindColorScheme[]) {
  customColorSchemeCache = schemes.map((scheme) => ({
    ...scheme,
    custom: true,
    branches: undefined,
  }));
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(CUSTOM_COLOR_SCHEME_STORAGE_KEY, JSON.stringify(customColorSchemeCache));
}

export function getAllMindColorSchemes(): MindColorScheme[] {
  return [...mindColorSchemes, ...loadCustomMindColorSchemes()];
}

export function isMindColorSchemeKey(value: unknown): value is MindColorSchemeKey {
  return typeof value === 'string' && !!value.trim();
}

export function getMindColorScheme(key: MindColorSchemeKey | string | null | undefined): MindColorScheme {
  if (!isMindColorSchemeKey(key)) return colorSchemeByKey.rainbow;
  return colorSchemeByKey[key as MindBuiltinColorSchemeKey] ?? loadCustomMindColorSchemes().find((scheme) => scheme.key === key) ?? colorSchemeByKey.rainbow;
}

export function resolveMindDocumentColorSchemeKey(doc: any): MindColorSchemeKey {
  const key = doc?.manifest?.colorSchemeKey;
  if (!isMindColorSchemeKey(key)) return 'rainbow';
  return getMindColorScheme(key).key;
}

export function getMindCanvasTheme(doc: any): MindCanvasTheme {
  const scheme = getMindColorScheme(resolveMindDocumentColorSchemeKey(doc));
  const isDark = !!scheme.isDark;
  return {
    isDark,
    canvasBg: scheme.canvasBg || (isDark ? '#161b22' : '#ffffff'),
    edgeDefaultColor: scheme.edgeDefaultColor || (isDark ? '#8b949e' : '#8E97A6'),
    summaryBracketColor: scheme.summaryBracketColor || (isDark ? '#8b949e' : '#64748b'),
    canvasPatternColor: scheme.canvasPatternColor || (isDark ? 'rgba(226, 232, 240, 0.14)' : 'rgba(15, 23, 42, 0.13)'),
  };
}

export function resolveMindCanvasPattern(doc: any): MindCanvasPattern {
  const raw = doc?.manifest?.canvasPattern;
  if (raw === 'dots' || raw === 'grid' || raw === 'none') return raw;
  return 'none';
}

export function setMindCanvasPattern(doc: any, pattern: MindCanvasPattern) {
  if (!doc) return;
  if (!doc.manifest || typeof doc.manifest !== 'object') {
    doc.manifest = {};
  }
  if (pattern === 'none') {
    delete doc.manifest.canvasPattern;
    return;
  }
  doc.manifest.canvasPattern = pattern;
}

/**
 * 在当前世界坐标系下的矩形区域内绘制细腻的点阵或网格背景（支持缩放自适应步进防摩尔纹）。
 */
export function drawCanvasBackgroundPattern(
  ctx: CanvasRenderingContext2D,
  worldRect: { x1: number; y1: number; x2: number; y2: number },
  scale: number,
  pattern: MindCanvasPattern,
  patternColor: string
) {
  if (pattern === 'none') return;
  const safeScale = Math.max(0.05, Number.isFinite(scale) ? scale : 1);
  let step = pattern === 'dots' ? 24 : 28;
  while (step * safeScale < 12) {
    step *= 2;
  }
  const startX = Math.floor(worldRect.x1 / step) * step;
  const endX = Math.ceil(worldRect.x2 / step) * step;
  const startY = Math.floor(worldRect.y1 / step) * step;
  const endY = Math.ceil(worldRect.y2 / step) * step;

  // Guard against extreme zoomed-out pathological line counts
  const cols = Math.ceil((endX - startX) / step);
  const rows = Math.ceil((endY - startY) / step);
  if (cols <= 0 || rows <= 0) return;
  if (cols > 320 || rows > 320) {
    const mult = Math.ceil(Math.max(cols, rows) / 240);
    step *= mult;
  }

  const alignedStartX = Math.floor(worldRect.x1 / step) * step;
  const alignedEndX = Math.ceil(worldRect.x2 / step) * step;
  const alignedStartY = Math.floor(worldRect.y1 / step) * step;
  const alignedEndY = Math.ceil(worldRect.y2 / step) * step;

  ctx.save();
  if (safeScale < 0.45) {
    ctx.globalAlpha = Math.max(0.35, safeScale / 0.45);
  }
  if (pattern === 'dots') {
    const dotSize = Math.max(1.2, 1.55 / Math.sqrt(safeScale));
    const half = dotSize / 2;
    ctx.fillStyle = patternColor;
    for (let x = alignedStartX; x <= alignedEndX; x += step) {
      for (let y = alignedStartY; y <= alignedEndY; y += step) {
        ctx.fillRect(x - half, y - half, dotSize, dotSize);
      }
    }
  } else if (pattern === 'grid') {
    ctx.strokeStyle = patternColor;
    ctx.lineWidth = Math.max(0.5, 0.85 / safeScale);
    ctx.beginPath();
    for (let x = alignedStartX; x <= alignedEndX; x += step) {
      ctx.moveTo(x, alignedStartY);
      ctx.lineTo(x, alignedEndY);
    }
    for (let y = alignedStartY; y <= alignedEndY; y += step) {
      ctx.moveTo(alignedStartX, y);
      ctx.lineTo(alignedEndX, y);
    }
    ctx.stroke();
  }
  ctx.restore();
}

export function resolveMindEdgeStyle(doc: any): MindBranchEdgeStyle {
  const raw = doc?.manifest?.edgeStyle;
  if (raw === 'bezier' || raw === 'tapered' || raw === 'polyline') return raw;
  return 'polyline';
}

export function setMindEdgeStyle(doc: any, style: MindBranchEdgeStyle) {
  if (!doc) return;
  if (!doc.manifest || typeof doc.manifest !== 'object') {
    doc.manifest = {};
  }
  doc.manifest.edgeStyle = style;
}

export function getMindColorSchemeStyleForRole(
  schemeOrKey: MindColorScheme | MindColorSchemeKey | string | null | undefined,
  role: MindNodeRole,
  options: { branchIndex?: number | null } = {}
): MindColorSchemeLayerStyle {
  const scheme = typeof schemeOrKey === 'object' && schemeOrKey ? schemeOrKey : getMindColorScheme(schemeOrKey);
  const branchIndex = Number.isFinite(options.branchIndex) ? Number(options.branchIndex) : null;
  const branch =
    branchIndex != null && scheme.branches?.length
      ? scheme.branches[((branchIndex % scheme.branches.length) + scheme.branches.length) % scheme.branches.length]
      : null;

  if (role === 'root') return scheme.root;
  if (role === 'secondary') return branch?.secondary ?? scheme.secondary;
  return branch?.default ?? scheme.default;
}
