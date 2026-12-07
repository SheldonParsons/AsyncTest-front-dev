export interface MindMarkerGroupDef {
  key: 'level' | 'task' | 'flag' | 'star' | 'user' | 'other';
  label: string;
  exclusive: boolean;
}

export interface MindMarkerMeta {
  key: string;
  groupKey: MindMarkerGroupDef['key'];
  groupLabel: string;
  name: string;
  label: string;
  semanticHint: string;
}

export interface MindMarkerGroupedEntry extends MindMarkerGroupDef {
  items: Array<Pick<MindMarkerMeta, 'key' | 'name' | 'label' | 'semanticHint'>>;
}

export declare const MIND_MARKER_GROUPS: ReadonlyArray<MindMarkerGroupDef>;
export declare const MIND_MARKER_CATALOG: ReadonlyArray<MindMarkerMeta>;
export declare const MIND_MARKER_MAP: Map<string, MindMarkerMeta>;
export declare const MIND_MARKER_GROUPED_CATALOG: ReadonlyArray<MindMarkerGroupedEntry>;

export declare function getMindMarkerMeta(markerKey: string | null | undefined): MindMarkerMeta | null;
export declare function isValidMindMarkerKey(markerKey: string | null | undefined): boolean;
export declare function assertValidMindMarkerKey(markerKey: unknown): MindMarkerMeta;
export declare function normalizeMindMarkerKeys(
  markerKeys: unknown,
  options?: { strict?: boolean; exclusiveByGroup?: boolean }
): string[];
export declare function upsertMindMarkerKey(currentKeys: unknown, markerKey: unknown): string[];
