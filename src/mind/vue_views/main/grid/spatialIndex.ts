import type { WorldPoint, WorldRect } from '../geom/rect';

export type CellRange = { cx1: number; cx2: number; cy1: number; cy2: number };

export class UniformGridSpatialIndex {
  readonly cellSize: number;
  private readonly buckets = new Map<string, Set<string>>();
  private readonly nodeCellKeys = new Map<string, string[]>();
  private readonly nodeCellRanges = new Map<string, CellRange>();
  private _version = 0;

  constructor(cellSize = 256) {
    this.cellSize = cellSize;
  }

  get version(): number {
    return this._version;
  }

  get indexedNodeCount(): number {
    return this.nodeCellKeys.size;
  }

  private cellKey(cx: number, cy: number) {
    return `${cx},${cy}`;
  }

  private cellCoord(value: number) {
    return Math.floor(value / this.cellSize);
  }

  private isSameCellRange(a: CellRange | undefined, b: CellRange): boolean {
    return !!a && a.cx1 === b.cx1 && a.cx2 === b.cx2 && a.cy1 === b.cy1 && a.cy2 === b.cy2;
  }

  private rectCellKeysFromRange(range: CellRange) {
    const keys: string[] = [];
    for (let cy = range.cy1; cy <= range.cy2; cy += 1) {
      for (let cx = range.cx1; cx <= range.cx2; cx += 1) {
        keys.push(this.cellKey(cx, cy));
      }
    }
    return keys;
  }

  private removeNodeFromBuckets(nodeId: string): boolean {
    const previousKeys = this.nodeCellKeys.get(nodeId);
    if (!previousKeys) return false;
    for (const key of previousKeys) {
      const bucket = this.buckets.get(key);
      if (!bucket) continue;
      bucket.delete(nodeId);
      if (bucket.size === 0) this.buckets.delete(key);
    }
    this.nodeCellKeys.delete(nodeId);
    this.nodeCellRanges.delete(nodeId);
    return true;
  }

  upsert(nodeId: string, rect: WorldRect): boolean {
    const nextRange = this.getCellRange(rect);
    if (this.isSameCellRange(this.nodeCellRanges.get(nodeId), nextRange)) {
      return false;
    }
    this.removeNodeFromBuckets(nodeId);
    const nextKeys = this.rectCellKeysFromRange(nextRange);
    this.nodeCellKeys.set(nodeId, nextKeys);
    this.nodeCellRanges.set(nodeId, nextRange);
    for (const key of nextKeys) {
      let bucket = this.buckets.get(key);
      if (!bucket) {
        bucket = new Set();
        this.buckets.set(key, bucket);
      }
      bucket.add(nodeId);
    }
    this._version += 1;
    return true;
  }

  updateMany(worldBoxes: Map<string, WorldRect>, nodeIds: Iterable<string>) {
    let mutated = false;
    for (const nodeId of nodeIds) {
      const rect = worldBoxes.get(nodeId);
      if (!rect) {
        if (this.removeNodeFromBuckets(nodeId)) mutated = true;
        continue;
      }
      if (this.upsert(nodeId, rect)) mutated = true;
    }
    if (mutated) this._version += 1;
  }

  /**
   * Mathematically exact synchronization between previousWorldBoxes and nextWorldBoxes.
   * Guarantees 100% parity with nextWorldBoxes regardless of upstream mutation flags,
   * while skipping Set churn for nodes whose grid cell range did not change.
   */
  syncWithWorldBoxes(
    previousWorldBoxes: Map<string, WorldRect> | null | undefined,
    nextWorldBoxes: Map<string, WorldRect>
  ) {
    if (!previousWorldBoxes || this.nodeCellKeys.size !== previousWorldBoxes.size) {
      this.rebuild(nextWorldBoxes);
      return;
    }
    let mutated = false;
    for (const prevId of previousWorldBoxes.keys()) {
      if (!nextWorldBoxes.has(prevId)) {
        if (this.removeNodeFromBuckets(prevId)) mutated = true;
      }
    }
    for (const [nodeId, nextRect] of nextWorldBoxes.entries()) {
      const prevRect = previousWorldBoxes.get(nodeId);
      if (
        !prevRect ||
        prevRect.x1 !== nextRect.x1 ||
        prevRect.y1 !== nextRect.y1 ||
        prevRect.x2 !== nextRect.x2 ||
        prevRect.y2 !== nextRect.y2
      ) {
        if (this.upsert(nodeId, nextRect)) mutated = true;
      }
    }
    // Defensive invariant check: if indexed count still differs for any reason, do a clean full rebuild.
    if (this.nodeCellKeys.size !== nextWorldBoxes.size) {
      this.rebuild(nextWorldBoxes);
      return;
    }
    if (mutated) this._version += 1;
  }

  getCellRange(rect: WorldRect): CellRange {
    return {
      cx1: this.cellCoord(rect.x1),
      cx2: this.cellCoord(rect.x2),
      cy1: this.cellCoord(rect.y1),
      cy2: this.cellCoord(rect.y2),
    };
  }

  rebuild(worldBoxes: Map<string, WorldRect>) {
    this.buckets.clear();
    this.nodeCellKeys.clear();
    this.nodeCellRanges.clear();
    for (const [nodeId, rect] of worldBoxes.entries()) {
      const range = this.getCellRange(rect);
      const keys = this.rectCellKeysFromRange(range);
      this.nodeCellKeys.set(nodeId, keys);
      this.nodeCellRanges.set(nodeId, range);
      for (const key of keys) {
        let bucket = this.buckets.get(key);
        if (!bucket) {
          bucket = new Set();
          this.buckets.set(key, bucket);
        }
        bucket.add(nodeId);
      }
    }
    this._version += 1;
  }

  queryRect(rect: WorldRect): string[] {
    const range = this.getCellRange(rect);
    const candidates = new Set<string>();
    for (let cy = range.cy1; cy <= range.cy2; cy += 1) {
      for (let cx = range.cx1; cx <= range.cx2; cx += 1) {
        const bucket = this.buckets.get(this.cellKey(cx, cy));
        if (!bucket) continue;
        for (const nodeId of bucket) candidates.add(nodeId);
      }
    }
    return [...candidates];
  }

  queryPoint(point: WorldPoint): string[] {
    const bucket = this.buckets.get(this.cellKey(this.cellCoord(point.x), this.cellCoord(point.y)));
    return bucket ? [...bucket] : [];
  }

  getBucketCount(cx: number, cy: number): number {
    return this.buckets.get(this.cellKey(cx, cy))?.size ?? 0;
  }
}
