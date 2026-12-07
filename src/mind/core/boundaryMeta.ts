export type MindBoundaryBorderStyle = 'dashed' | 'solid';
export type MindBoundaryScope = 'self' | 'range';

export type MindBoundaryMeta = {
  id: string;
  scope: MindBoundaryScope;
  startIndex: number;
  endIndex: number;
  title?: string;
  fillColor?: string;
  strokeColor?: string;
  borderStyle?: MindBoundaryBorderStyle;
};

export type MindBoundaryPreset = {
  key: string;
  name: string;
  strokeColor: string;
  fillColor: string;
  darkFillColor: string;
};

export const MIND_BOUNDARY_PRESETS: ReadonlyArray<MindBoundaryPreset> = [
  {
    key: 'blue',
    name: '蓝灰',
    strokeColor: '#3b82f6',
    fillColor: 'rgba(59, 130, 246, 0.07)',
    darkFillColor: 'rgba(59, 130, 246, 0.14)',
  },
  {
    key: 'emerald',
    name: '青绿',
    strokeColor: '#10b981',
    fillColor: 'rgba(16, 185, 129, 0.07)',
    darkFillColor: 'rgba(16, 185, 129, 0.14)',
  },
  {
    key: 'amber',
    name: '琥珀',
    strokeColor: '#f59e0b',
    fillColor: 'rgba(245, 158, 11, 0.08)',
    darkFillColor: 'rgba(245, 158, 11, 0.14)',
  },
  {
    key: 'rose',
    name: '玫红',
    strokeColor: '#f43f5e',
    fillColor: 'rgba(244, 63, 94, 0.07)',
    darkFillColor: 'rgba(244, 63, 94, 0.14)',
  },
  {
    key: 'violet',
    name: '紫罗兰',
    strokeColor: '#8b5cf6',
    fillColor: 'rgba(139, 92, 246, 0.07)',
    darkFillColor: 'rgba(139, 92, 246, 0.14)',
  },
  {
    key: 'slate',
    name: '中性灰',
    strokeColor: '#64748b',
    fillColor: 'rgba(100, 116, 139, 0.07)',
    darkFillColor: 'rgba(148, 163, 184, 0.14)',
  },
];

export const DEFAULT_BOUNDARY_PRESET = MIND_BOUNDARY_PRESETS[0];

type MindBoundaryHostLike = {
  boundaries?: unknown;
};

function normalizeBoundaryIndex(value: unknown): number | null {
  const numeric = Number(value);
  if (!Number.isInteger(numeric) || numeric < 0) return null;
  return numeric;
}

export function normalizeBoundaryMeta(value: unknown): MindBoundaryMeta | null {
  if (!value || typeof value !== 'object') return null;
  const candidate = value as Record<string, unknown>;
  const id = typeof candidate.id === 'string' && candidate.id.trim() ? candidate.id.trim() : null;
  if (!id) return null;
  const scope: MindBoundaryScope = candidate.scope === 'self' ? 'self' : 'range';
  let startIndex = -1;
  let endIndex = -1;
  if (scope === 'range') {
    const s = normalizeBoundaryIndex(candidate.startIndex);
    const e = normalizeBoundaryIndex(candidate.endIndex);
    if (s == null || e == null) return null;
    startIndex = Math.min(s, e);
    endIndex = Math.max(s, e);
  }
  const title = typeof candidate.title === 'string' ? candidate.title.trim() : '';
  const strokeColor =
    typeof candidate.strokeColor === 'string' && candidate.strokeColor.trim()
      ? candidate.strokeColor.trim()
      : DEFAULT_BOUNDARY_PRESET.strokeColor;
  const fillColor =
    typeof candidate.fillColor === 'string' && candidate.fillColor.trim()
      ? candidate.fillColor.trim()
      : DEFAULT_BOUNDARY_PRESET.fillColor;
  const borderStyle: MindBoundaryBorderStyle = candidate.borderStyle === 'solid' ? 'solid' : 'dashed';
  return {
    id,
    scope,
    startIndex,
    endIndex,
    ...(title ? { title } : {}),
    strokeColor,
    fillColor,
    borderStyle,
  };
}

export function getNodeBoundaries(node: MindBoundaryHostLike | null | undefined): MindBoundaryMeta[] {
  const raw = Array.isArray(node?.boundaries) ? node.boundaries : [];
  return raw
    .map((item) => normalizeBoundaryMeta(item))
    .filter((item): item is MindBoundaryMeta => !!item);
}

export function setNodeBoundaries(
  node: MindBoundaryHostLike | null | undefined,
  boundaries: MindBoundaryMeta[]
) {
  if (!node) return;
  if (!boundaries.length) {
    delete (node as { boundaries?: MindBoundaryMeta[] }).boundaries;
    return;
  }
  (node as { boundaries?: MindBoundaryMeta[] }).boundaries = boundaries.map((b) => ({ ...b }));
}

export function adjustBoundariesForSiblingInsert(
  boundaries: MindBoundaryMeta[],
  insertIndex: number
): MindBoundaryMeta[] {
  return boundaries.map((b) => {
    if (b.scope !== 'range') return { ...b };
    if (insertIndex <= b.startIndex) {
      return { ...b, startIndex: b.startIndex + 1, endIndex: b.endIndex + 1 };
    }
    if (insertIndex <= b.endIndex) {
      return { ...b, endIndex: b.endIndex + 1 };
    }
    return { ...b };
  });
}

export function adjustBoundariesForSiblingRemove(
  boundaries: MindBoundaryMeta[],
  removedIndices: number[]
): MindBoundaryMeta[] {
  const removedSet = new Set(removedIndices);
  const next: MindBoundaryMeta[] = [];
  for (const b of boundaries) {
    if (b.scope !== 'range') {
      next.push({ ...b });
      continue;
    }
    let keptStart = -1;
    let keptEnd = -1;
    let newIndex = 0;
    for (let i = 0; i <= b.endIndex; i += 1) {
      if (removedSet.has(i)) continue;
      if (i >= b.startIndex && i <= b.endIndex) {
        if (keptStart === -1) keptStart = newIndex;
        keptEnd = newIndex;
      }
      newIndex += 1;
    }
    if (keptStart >= 0 && keptEnd >= keptStart) {
      next.push({ ...b, startIndex: keptStart, endIndex: keptEnd });
    }
  }
  return next;
}

export function resolveBoundaryFillForTheme(boundary: MindBoundaryMeta, isDark: boolean): string {
  const preset = MIND_BOUNDARY_PRESETS.find(
    (p) => p.strokeColor.toLowerCase() === (boundary.strokeColor || '').toLowerCase()
  );
  if (isDark && preset) return preset.darkFillColor;
  return boundary.fillColor || (isDark ? DEFAULT_BOUNDARY_PRESET.darkFillColor : DEFAULT_BOUNDARY_PRESET.fillColor);
}
