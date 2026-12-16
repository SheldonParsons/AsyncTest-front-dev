<template>
  <div
    v-if="visible"
    class="mind-minimap"
    :class="{ 'is-shifted-left': !!shiftLeft }"
    role="region"
    aria-label="画布小地图"
    @pointerdown.stop
    @wheel.stop.prevent
  >
    <canvas
      ref="canvasRef"
      class="mind-minimap-canvas"
      :width="CANVAS_WIDTH * DPR"
      :height="CANVAS_HEIGHT * DPR"
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerUp"
      @pointercancel="onPointerUp"
    />
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue';
import type { Camera } from '../actions/useCamera';
import type { LayoutBounds } from '../actions/useLayout';
import type { WorldRect } from '../geom/rect';
import { getActiveMind } from '../actions/useDocUtils';
import { getMindNodeDefaultVisualStyle } from '../nodeStyles';

const CANVAS_WIDTH = 204;
const CANVAS_HEIGHT = 128;
const PADDING = 12;
const DPR = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 2;

const props = defineProps<{
  visible: boolean;
  doc: any;
  worldBoxes: Map<string, WorldRect>;
  layoutBounds: LayoutBounds | null;
  camera: Camera;
  viewportW: number;
  viewportH: number;
  revision: number;
  shiftLeft?: boolean;
}>();

const emit = defineEmits<{
  (event: 'navigate', payload: { worldX: number; worldY: number }): void;
  (event: 'navigateEnd'): void;
}>();

const canvasRef = ref<HTMLCanvasElement | null>(null);
let staticLayerCanvas: HTMLCanvasElement | null = null;
let staticLayerSignature = '';
let rafId: number | null = null;
let draggingPointerId: number | null = null;
let dragOffsetWorldX = 0;
let dragOffsetWorldY = 0;

/**
 * 固定以导图内容包围盒（加稳定边距）作为小地图坐标系，
 * 绝不随视口移动动态缩放小地图，彻底避免拖拽时小地图忽大忽小。
 */
function computeTransform() {
  const bounds = props.layoutBounds;
  if (!bounds || bounds.width <= 0 || bounds.height <= 0) return null;

  const vpW = Math.max(1, props.viewportW);
  const vpH = Math.max(1, props.viewportH);
  const s = Math.max(0.01, props.camera.scale);
  const viewMinX = -props.camera.tx / s;
  const viewMinY = -props.camera.ty / s;
  const viewMaxX = (vpW - props.camera.tx) / s;
  const viewMaxY = (vpH - props.camera.ty) / s;

  const marginX = Math.max(160, bounds.width * 0.14);
  const marginY = Math.max(120, bounds.height * 0.14);
  const minX = bounds.minX - marginX;
  const minY = bounds.minY - marginY;
  const maxX = bounds.maxX + marginX;
  const maxY = bounds.maxY + marginY;
  const totalW = Math.max(1, maxX - minX);
  const totalH = Math.max(1, maxY - minY);

  const availW = CANVAS_WIDTH - PADDING * 2;
  const availH = CANVAS_HEIGHT - PADDING * 2;
  const mapScale = Math.min(availW / totalW, availH / totalH);
  const offsetX = PADDING + (availW - totalW * mapScale) / 2 - minX * mapScale;
  const offsetY = PADDING + (availH - totalH * mapScale) / 2 - minY * mapScale;

  return {
    mapScale,
    offsetX,
    offsetY,
    viewMinX,
    viewMinY,
    viewMaxX,
    viewMaxY,
    viewCenterX: (viewMinX + viewMaxX) / 2,
    viewCenterY: (viewMinY + viewMaxY) / 2,
  };
}

function ensureStaticNodesLayer(transform: NonNullable<ReturnType<typeof computeTransform>>) {
  const bounds = props.layoutBounds;
  const activeMind = getActiveMind(props.doc);
  const nextSignature = [
    props.revision,
    props.worldBoxes.size,
    activeMind?.id ?? '',
    props.doc?.manifest?.colorSchemeKey ?? '',
    bounds ? `${bounds.minX.toFixed(1)},${bounds.minY.toFixed(1)},${bounds.maxX.toFixed(1)},${bounds.maxY.toFixed(1)}` : 'none',
  ].join('|');

  if (staticLayerCanvas && staticLayerSignature === nextSignature) {
    return staticLayerCanvas;
  }

  if (!staticLayerCanvas) {
    staticLayerCanvas = document.createElement('canvas');
    staticLayerCanvas.width = CANVAS_WIDTH * DPR;
    staticLayerCanvas.height = CANVAS_HEIGHT * DPR;
  }
  const sCtx = staticLayerCanvas.getContext('2d');
  if (!sCtx) return null;

  sCtx.setTransform(DPR, 0, 0, DPR, 0, 0);
  sCtx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

  const { mapScale, offsetX, offsetY } = transform;
  const rootIds = new Set<string>(
    Array.isArray(activeMind?.roots)
      ? activeMind.roots.map((root: any) => root?.rootId).filter(Boolean)
      : []
  );

  for (const [nodeId, rect] of props.worldBoxes.entries()) {
    const x = rect.x1 * mapScale + offsetX;
    const y = rect.y1 * mapScale + offsetY;
    const w = Math.max(2, (rect.x2 - rect.x1) * mapScale);
    const h = Math.max(1.5, (rect.y2 - rect.y1) * mapScale);
    if (rootIds.has(nodeId)) {
      sCtx.fillStyle = '#111827';
    } else {
      const visual = getMindNodeDefaultVisualStyle(props.doc, nodeId);
      sCtx.fillStyle = visual?.stroke && visual.stroke !== 'rgba(0, 0, 0, 0)'
        ? visual.stroke
        : '#94a3b8';
    }
    sCtx.globalAlpha = rootIds.has(nodeId) ? 0.92 : 0.68;
    sCtx.fillRect(x, y, w, h);
  }
  sCtx.globalAlpha = 1;
  staticLayerSignature = nextSignature;
  return staticLayerCanvas;
}

function renderNow() {
  rafId = null;
  if (!props.visible) return;
  const canvas = canvasRef.value;
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

  const transform = computeTransform();
  if (!transform) return;
  const { mapScale, offsetX, offsetY, viewMinX, viewMinY, viewMaxX, viewMaxY } = transform;

  const staticLayer = ensureStaticNodesLayer(transform);
  if (staticLayer) {
    ctx.drawImage(staticLayer, 0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  }

  // Draw current viewport rectangle (clamped softly so border stays visible at edges)
  const rawVx = viewMinX * mapScale + offsetX;
  const rawVy = viewMinY * mapScale + offsetY;
  const rawVw = (viewMaxX - viewMinX) * mapScale;
  const rawVh = (viewMaxY - viewMinY) * mapScale;

  const vw = Math.min(CANVAS_WIDTH - 4, Math.max(10, rawVw));
  const vh = Math.min(CANVAS_HEIGHT - 4, Math.max(8, rawVh));
  const vx = Math.min(CANVAS_WIDTH - vw - 2, Math.max(2, rawVx));
  const vy = Math.min(CANVAS_HEIGHT - vh - 2, Math.max(2, rawVy));

  ctx.fillStyle = 'rgba(37, 99, 235, 0.11)';
  ctx.strokeStyle = 'rgba(37, 99, 235, 0.85)';
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.roundRect(vx, vy, vw, vh, 3);
  ctx.fill();
  ctx.stroke();
}

function scheduleRender() {
  if (!props.visible || rafId != null) return;
  rafId = window.requestAnimationFrame(renderNow);
}

function eventToWorldPoint(event: PointerEvent, transform: NonNullable<ReturnType<typeof computeTransform>>) {
  const canvas = canvasRef.value;
  if (!canvas) return null;
  const rect = canvas.getBoundingClientRect();
  const localX = ((event.clientX - rect.left) / Math.max(1, rect.width)) * CANVAS_WIDTH;
  const localY = ((event.clientY - rect.top) / Math.max(1, rect.height)) * CANVAS_HEIGHT;
  return {
    worldX: (localX - transform.offsetX) / transform.mapScale,
    worldY: (localY - transform.offsetY) / transform.mapScale,
  };
}

function onPointerDown(event: PointerEvent) {
  if (event.button !== 0) return;
  const transform = computeTransform();
  if (!transform) return;
  const point = eventToWorldPoint(event, transform);
  if (!point) return;

  draggingPointerId = event.pointerId;
  canvasRef.value?.setPointerCapture?.(event.pointerId);

  const insideViewport =
    point.worldX >= transform.viewMinX &&
    point.worldX <= transform.viewMaxX &&
    point.worldY >= transform.viewMinY &&
    point.worldY <= transform.viewMaxY;

  if (insideViewport) {
    // Grabbed inside the viewport box: preserve offset so dragging feels 1:1 with zero jump
    dragOffsetWorldX = transform.viewCenterX - point.worldX;
    dragOffsetWorldY = transform.viewCenterY - point.worldY;
  } else {
    // Clicked outside the viewport box: jump-center immediately
    dragOffsetWorldX = 0;
    dragOffsetWorldY = 0;
    emit('navigate', point);
  }
}

function onPointerMove(event: PointerEvent) {
  if (draggingPointerId !== event.pointerId) return;
  const transform = computeTransform();
  if (!transform) return;
  const point = eventToWorldPoint(event, transform);
  if (!point) return;
  emit('navigate', {
    worldX: point.worldX + dragOffsetWorldX,
    worldY: point.worldY + dragOffsetWorldY,
  });
}

function onPointerUp(event: PointerEvent) {
  if (draggingPointerId !== event.pointerId) return;
  draggingPointerId = null;
  dragOffsetWorldX = 0;
  dragOffsetWorldY = 0;
  try {
    canvasRef.value?.releasePointerCapture?.(event.pointerId);
  } catch {
    // ignore
  }
  emit('navigateEnd');
}

watch(
  () => [
    props.visible,
    props.revision,
    props.worldBoxes.size,
    props.camera.scale,
    props.camera.tx,
    props.camera.ty,
    props.viewportW,
    props.viewportH,
    props.layoutBounds?.minX,
    props.layoutBounds?.minY,
    props.layoutBounds?.maxX,
    props.layoutBounds?.maxY,
  ],
  () => {
    if (props.visible) scheduleRender();
  },
  { immediate: true }
);

onBeforeUnmount(() => {
  if (rafId != null) {
    window.cancelAnimationFrame(rafId);
    rafId = null;
  }
  staticLayerCanvas = null;
  staticLayerSignature = '';
});
</script>

<style scoped lang="scss">
.mind-minimap {
  position: absolute;
  right: 18px;
  bottom: 18px;
  z-index: 24;
  width: 204px;
  height: 128px;
  border-radius: 12px;
  border: 1px solid rgba(15, 23, 42, 0.1);
  background: rgba(255, 255, 255, 0.92);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  box-shadow:
    0 12px 28px rgba(15, 23, 42, 0.1),
    0 2px 6px rgba(15, 23, 42, 0.04);
  overflow: hidden;
  user-select: none;
  transition: right 0.22s cubic-bezier(0.22, 1, 0.36, 1);
}

.mind-minimap.is-shifted-left {
  right: 306px;
}

.mind-minimap-canvas {
  width: 100%;
  height: 100%;
  display: block;
  cursor: grab;

  &:active {
    cursor: grabbing;
  }
}
</style>
