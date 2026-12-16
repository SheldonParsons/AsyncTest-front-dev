<template>
  <div class="theme-panel" @pointerdown.prevent @mousedown.prevent>
    <section class="inspector-section inspector-section--theme">
      <div class="inspector-section-header">
        <h3 class="inspector-section-title">画板配色方案</h3>
      </div>
      <div class="theme-card-grid">
        <button
          v-for="scheme in colorSchemes"
          :key="scheme.key"
          class="theme-card"
          :class="{ 'is-active': activeColorSchemeKey === scheme.key }"
          type="button"
          :title="scheme.name"
          @click="emit('selectColorScheme', scheme.key)"
        >
          <span
            class="theme-mini-canvas"
            :class="{ 'is-dark-preview': !!scheme.isDark }"
            :style="{ backgroundColor: scheme.canvasBg || '#ffffff' }"
            aria-hidden="true"
          >
            <span
              class="theme-mini-root"
              :style="{
                backgroundColor: scheme.root.fill,
                color: scheme.root.textColor,
              }"
            >
              主题
            </span>
            <span class="theme-mini-connector" />
            <span class="theme-mini-branches">
              <span
                v-for="(branchColor, branchIndex) in getThemeMiniBranches(scheme)"
                :key="`${scheme.key}-b-${branchIndex}`"
                class="theme-mini-branch-row"
              >
                <span class="theme-mini-pill" :style="{ backgroundColor: branchColor.secondary }" />
                <span class="theme-mini-leaf" :style="{ backgroundColor: branchColor.leaf }" />
              </span>
            </span>
          </span>
          <span class="theme-card-footer">
            <span class="theme-card-copy">
              <span class="theme-card-title">{{ scheme.name }}</span>
              <span class="theme-card-description">{{ scheme.description }}</span>
            </span>
            <span v-if="scheme.custom" class="theme-card-actions">
              <span
                class="theme-card-icon-btn"
                role="button"
                tabindex="0"
                title="编辑自定义方案"
                aria-label="编辑自定义方案"
                @click.stop="emit('openCustomScheme')"
                @keydown.enter.stop.prevent="emit('openCustomScheme')"
                @keydown.space.stop.prevent="emit('openCustomScheme')"
              >
                <Pencil :size="12" :stroke-width="2" />
              </span>
              <span
                class="theme-card-icon-btn is-danger"
                role="button"
                tabindex="0"
                title="删除自定义方案"
                aria-label="删除自定义方案"
                @click.stop="emit('deleteCustomScheme', scheme.key)"
                @keydown.enter.stop.prevent="emit('deleteCustomScheme', scheme.key)"
                @keydown.space.stop.prevent="emit('deleteCustomScheme', scheme.key)"
              >
                <Trash2 :size="12" :stroke-width="2" />
              </span>
            </span>
          </span>
        </button>
      </div>
      <button class="theme-custom-button" type="button" @click="emit('openCustomScheme')">
        <Plus :size="14" :stroke-width="2" />
        <span>自定义配色方案</span>
      </button>
    </section>

    <section class="inspector-section inspector-section--edge-style">
      <div class="inspector-section-header">
        <h3 class="inspector-section-title">分支连线形态</h3>
      </div>
      <div class="edge-style-grid" role="radiogroup" aria-label="分支连线形态">
        <button
          v-for="opt in edgeStyleOptions"
          :key="opt.key"
          type="button"
          class="edge-style-card"
          :class="{ 'is-active': activeEdgeStyle === opt.key }"
          :aria-checked="activeEdgeStyle === opt.key"
          role="radio"
          @click="emit('selectEdgeStyle', opt.key)"
        >
          <svg class="edge-style-preview" viewBox="0 0 64 30" aria-hidden="true">
            <template v-if="opt.key === 'polyline'">
              <path d="M 8 15 L 26 15 M 26 6 L 26 24 M 26 10 Q 26 6 30 6 L 56 6 M 26 20 Q 26 24 30 24 L 56 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
            </template>
            <template v-else-if="opt.key === 'bezier'">
              <path d="M 8 15 C 28 15 30 6 56 6 M 8 15 C 28 15 30 24 56 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
            </template>
            <template v-else>
              <path d="M 8 12 C 26 12 30 5 56 5 L 56 7 C 30 7 26 16 8 16 Z" fill="currentColor" opacity="0.92" />
              <path d="M 8 14 C 26 14 30 23 56 23 L 56 25 C 30 25 26 18 8 18 Z" fill="currentColor" opacity="0.6" />
            </template>
          </svg>
          <span class="edge-style-label">{{ opt.label }}</span>
        </button>
      </div>
    </section>

    <section class="inspector-section inspector-section--canvas-pattern">
      <div class="inspector-section-header">
        <h3 class="inspector-section-title">画布背景纹理</h3>
      </div>
      <div class="edge-style-grid" role="radiogroup" aria-label="画布背景纹理">
        <button
          v-for="opt in canvasPatternOptions"
          :key="opt.key"
          type="button"
          class="edge-style-card"
          :class="{ 'is-active': activeCanvasPattern === opt.key }"
          :aria-checked="activeCanvasPattern === opt.key"
          role="radio"
          @click="emit('selectCanvasPattern', opt.key)"
        >
          <svg class="edge-style-preview pattern-preview" viewBox="0 0 64 30" aria-hidden="true">
            <rect x="4" y="3" width="56" height="24" rx="5" fill="#ffffff" stroke="currentColor" stroke-opacity="0.16" stroke-width="1" />
            <template v-if="opt.key === 'dots'">
              <circle cx="14" cy="10" r="1.35" fill="currentColor" opacity="0.52" />
              <circle cx="26" cy="10" r="1.35" fill="currentColor" opacity="0.52" />
              <circle cx="38" cy="10" r="1.35" fill="currentColor" opacity="0.52" />
              <circle cx="50" cy="10" r="1.35" fill="currentColor" opacity="0.52" />
              <circle cx="14" cy="20" r="1.35" fill="currentColor" opacity="0.52" />
              <circle cx="26" cy="20" r="1.35" fill="currentColor" opacity="0.52" />
              <circle cx="38" cy="20" r="1.35" fill="currentColor" opacity="0.52" />
              <circle cx="50" cy="20" r="1.35" fill="currentColor" opacity="0.52" />
            </template>
            <template v-else-if="opt.key === 'grid'">
              <path d="M 18 4 V 26 M 32 4 V 26 M 46 4 V 26 M 5 11 H 59 M 5 19 H 59" fill="none" stroke="currentColor" stroke-opacity="0.34" stroke-width="1" />
            </template>
          </svg>
          <span class="edge-style-label">{{ opt.label }}</span>
        </button>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { Pencil, Plus, Trash2 } from '@/components/icons/lucide';
import type { MindBranchEdgeStyle, MindCanvasPattern, MindColorScheme } from '../colorSchemes';

defineProps<{
  colorSchemes: MindColorScheme[];
  activeColorSchemeKey: string;
  edgeStyleOptions: ReadonlyArray<{ key: MindBranchEdgeStyle; label: string }>;
  activeEdgeStyle: MindBranchEdgeStyle;
  canvasPatternOptions: ReadonlyArray<{ key: MindCanvasPattern; label: string }>;
  activeCanvasPattern: MindCanvasPattern;
}>();

const emit = defineEmits<{
  selectColorScheme: [key: string];
  openCustomScheme: [];
  deleteCustomScheme: [key: string];
  selectEdgeStyle: [style: MindBranchEdgeStyle];
  selectCanvasPattern: [pattern: MindCanvasPattern];
}>();

function getThemeMiniBranches(scheme: MindColorScheme) {
  if (scheme.branches?.length) {
    return scheme.branches.slice(0, 3).map((branch) => ({
      secondary: branch.secondary.fill,
      leaf: branch.default.fill,
    }));
  }
  return [
    { secondary: scheme.secondary.fill, leaf: scheme.default.fill },
    { secondary: scheme.secondary.fill, leaf: scheme.default.fill },
    { secondary: scheme.secondary.fill, leaf: scheme.default.fill },
  ];
}
</script>

<style scoped lang="scss">
.theme-panel {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.inspector-section {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px 0;
  border-bottom: 1px solid rgba(15, 23, 42, 0.065);
}

.inspector-section:last-child {
  border-bottom: none;
  padding-bottom: 2px;
}

.inspector-section-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.inspector-section-title {
  margin: 0;
  color: #334155;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.01em;
}

.theme-card-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 8px;
}

.theme-card {
  position: relative;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 8px;
  border: 1px solid rgba(15, 23, 42, 0.09);
  border-radius: 11px;
  background: #ffffff;
  cursor: pointer;
  transition:
    border-color 0.16s ease,
    box-shadow 0.16s ease,
    transform 0.16s ease;
}

.theme-card:hover {
  border-color: rgba(15, 23, 42, 0.28);
  box-shadow: 0 8px 18px -6px rgba(15, 23, 42, 0.1);
  transform: translateY(-1px);
}

.theme-card.is-active {
  border-color: #2563eb;
  box-shadow: 0 0 0 2px rgba(37, 99, 235, 0.16);
}

.theme-mini-canvas {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  height: 62px;
  padding: 8px 12px;
  border-radius: 8px;
  border: 1px solid rgba(15, 23, 42, 0.06);
  background-color: #f8fafc;
  background-image: radial-gradient(rgba(148, 163, 184, 0.24) 1px, transparent 1px);
  background-size: 10px 10px;
}

.theme-mini-canvas.is-dark-preview {
  border-color: rgba(255, 255, 255, 0.08);
  background-image: radial-gradient(rgba(226, 232, 240, 0.16) 1px, transparent 1px);
}

.theme-mini-root {
  flex: 0 0 auto;
  height: 24px;
  padding: 0 10px;
  border-radius: 6px;
  font-size: 10.5px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 2px 6px rgba(15, 23, 42, 0.12);
}

.theme-mini-connector {
  width: 12px;
  height: 1.5px;
  background: rgba(148, 163, 184, 0.55);
  border-radius: 999px;
}

.theme-mini-branches {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.theme-mini-branch-row {
  display: flex;
  align-items: center;
  gap: 4px;
}

.theme-mini-pill {
  width: 28px;
  height: 8px;
  border-radius: 999px;
}

.theme-mini-leaf {
  width: 38px;
  height: 7px;
  border-radius: 999px;
  box-shadow: inset 0 0 0 0.75px rgba(15, 23, 42, 0.08);
}

.theme-card-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 0 2px;
}

.theme-card-copy {
  display: flex;
  flex-direction: column;
  gap: 1px;
  text-align: left;
  min-width: 0;
}

.theme-card-title {
  color: #0f172a;
  font-size: 12px;
  font-weight: 700;
  line-height: 1.3;
}

.theme-card-description {
  color: #64748b;
  font-size: 11px;
  line-height: 1.3;
}

.theme-card-actions {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex: 0 0 auto;
}

.theme-card-icon-btn {
  width: 24px;
  height: 24px;
  border-radius: 6px;
  color: #64748b;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: background-color 0.14s ease, color 0.14s ease;
}

.theme-card-icon-btn:hover {
  background: rgba(15, 23, 42, 0.07);
  color: #0f172a;
}

.theme-card-icon-btn.is-danger:hover {
  background: rgba(255, 228, 230, 0.9);
  color: #be123c;
}

.theme-custom-button {
  width: 100%;
  height: 32px;
  border: 1px dashed rgba(15, 23, 42, 0.2);
  border-radius: 9px;
  background: rgba(248, 250, 252, 0.65);
  color: #334155;
  font-size: 12px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  cursor: pointer;
  transition:
    background-color 0.15s ease,
    border-color 0.15s ease,
    color 0.15s ease;
}

.theme-custom-button:hover {
  background: #ffffff;
  border-color: rgba(15, 23, 42, 0.42);
  color: #0f172a;
}

.edge-style-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}

.edge-style-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 10px 6px 8px;
  border-radius: 10px;
  border: 1px solid rgba(15, 23, 42, 0.1);
  background: #f8fafc;
  color: #475569;
  cursor: pointer;
  transition: border-color 0.14s ease, background-color 0.14s ease, color 0.14s ease;
}

.edge-style-card:hover {
  border-color: rgba(37, 99, 235, 0.45);
  background: #ffffff;
  color: #1e293b;
}

.edge-style-card.is-active {
  border-color: #2563eb;
  background: rgba(37, 99, 235, 0.08);
  color: #1d4ed8;
}

.edge-style-preview {
  width: 54px;
  height: 26px;
}

.edge-style-label {
  font-size: 11.5px;
  font-weight: 500;
}
</style>
