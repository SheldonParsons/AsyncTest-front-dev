<template>
  <Teleport to="body">
      <div
        v-if="state.open && state.items.length"
        ref="menuRef"
        class="mind-canvas-context-menu"
        :style="menuStyle"
        role="menu"
        aria-label="画布操作菜单"
        @pointerdown.stop
        @mousedown.stop
        @click.stop
        @contextmenu.prevent.stop
      >
        <template v-for="(item, index) in state.items" :key="item.type === 'separator' ? `sep-${index}` : item.id">
          <div
            v-if="item.type === 'separator'"
            class="mind-canvas-menu-divider"
            role="separator"
          />

          <div
            v-else-if="Array.isArray(item.submenu) && item.submenu.length"
            class="mind-canvas-menu-item mind-canvas-menu-item--submenu"
            :class="{
              'is-disabled': item.enabled === false,
              'is-open': openSubmenuId === item.id,
            }"
            role="menuitem"
            aria-haspopup="menu"
            :aria-expanded="openSubmenuId === item.id"
            @mouseenter="openSubmenu(item.id, $event)"
            @mouseleave="scheduleCloseSubmenu"
          >
            <component
              v-if="resolveIcon(item.icon)"
              :is="resolveIcon(item.icon)"
              class="mind-canvas-menu-icon"
              :size="13.5"
              :stroke-width="1.9"
              aria-hidden="true"
            />
            <span class="mind-canvas-menu-label">{{ item.label }}</span>
            <ChevronRight class="mind-canvas-menu-arrow" :size="13" :stroke-width="1.9" aria-hidden="true" />

            <div
              v-if="openSubmenuId === item.id && item.enabled !== false"
              ref="submenuRef"
              class="mind-canvas-submenu"
              :class="{ 'is-left': submenuFlipLeft }"
              :style="submenuStyle"
              role="menu"
              @mouseenter="cancelCloseSubmenu"
              @mouseleave="scheduleCloseSubmenu"
            >
              <template
                v-for="(sub, subIdx) in item.submenu"
                :key="sub.type === 'separator' ? `sub-sep-${subIdx}` : sub.id"
              >
                <div
                  v-if="sub.type === 'separator'"
                  class="mind-canvas-menu-divider"
                  role="separator"
                />
                <div
                  v-else-if="Array.isArray(sub.submenu) && sub.submenu.length"
                  class="mind-canvas-menu-item mind-canvas-menu-item--submenu"
                  :class="{
                    'is-disabled': sub.enabled === false,
                    'is-open': openNestedSubmenuId === sub.id,
                  }"
                  role="menuitem"
                  aria-haspopup="menu"
                  :aria-expanded="openNestedSubmenuId === sub.id"
                  @mouseenter="openNestedSubmenu(sub.id, $event)"
                  @mouseleave="scheduleCloseNestedSubmenu"
                >
                  <component
                    v-if="resolveIcon(sub.icon)"
                    :is="resolveIcon(sub.icon)"
                    class="mind-canvas-menu-icon"
                    :size="13.5"
                    :stroke-width="1.9"
                    aria-hidden="true"
                  />
                  <span class="mind-canvas-menu-label">{{ sub.label }}</span>
                  <ChevronRight class="mind-canvas-menu-arrow" :size="13" :stroke-width="1.9" aria-hidden="true" />
                  <div
                    v-if="openNestedSubmenuId === sub.id && sub.enabled !== false"
                    ref="nestedSubmenuRef"
                    class="mind-canvas-submenu mind-canvas-submenu--nested"
                    :class="{ 'is-left': submenuFlipLeft }"
                    :style="nestedSubmenuStyle"
                    role="menu"
                    @mouseenter="cancelCloseNestedSubmenu"
                    @mouseleave="scheduleCloseNestedSubmenu"
                  >
                    <template
                      v-for="(leaf, leafIdx) in sub.submenu"
                      :key="leaf.type === 'separator' ? `leaf-sep-${leafIdx}` : leaf.id"
                    >
                      <div
                        v-if="leaf.type === 'separator'"
                        class="mind-canvas-menu-divider"
                        role="separator"
                      />
                      <button
                        v-else
                        class="mind-canvas-menu-item"
                        :class="{ 'mind-canvas-menu-item--danger': leaf.danger }"
                        type="button"
                        role="menuitem"
                        :disabled="leaf.enabled === false"
                        @click="selectItem(leaf)"
                      >
                        <span class="mind-canvas-menu-label">{{ leaf.label }}</span>
                      </button>
                    </template>
                  </div>
                </div>
                <button
                  v-else
                  class="mind-canvas-menu-item"
                  :class="{
                    'mind-canvas-menu-item--danger': sub.danger,
                  }"
                  type="button"
                  role="menuitem"
                  :disabled="sub.enabled === false"
                  @mouseenter="closeNestedSubmenuImmediately"
                  @click="selectItem(sub)"
                >
                  <img
                    v-if="sub.imageSrc"
                    class="mind-canvas-menu-marker-img"
                    :src="sub.imageSrc"
                    alt=""
                    aria-hidden="true"
                  />
                  <component
                    v-else-if="resolveIcon(sub.icon)"
                    :is="resolveIcon(sub.icon)"
                    class="mind-canvas-menu-icon"
                    :size="13.5"
                    :stroke-width="1.9"
                    aria-hidden="true"
                  />
                  <span class="mind-canvas-menu-label">{{ sub.label }}</span>
                  <span v-if="sub.shortcut" class="mind-canvas-menu-shortcut">{{ sub.shortcut }}</span>
                </button>
              </template>
            </div>
          </div>

          <button
            v-else
            class="mind-canvas-menu-item"
            :class="{
              'mind-canvas-menu-item--danger': item.danger,
            }"
            type="button"
            role="menuitem"
            :disabled="item.enabled === false"
            @mouseenter="closeSubmenuImmediately"
            @click="selectItem(item)"
          >
            <img
              v-if="item.imageSrc"
              class="mind-canvas-menu-marker-img"
              :src="item.imageSrc"
              alt=""
              aria-hidden="true"
            />
            <component
              v-else-if="resolveIcon(item.icon)"
              :is="resolveIcon(item.icon)"
              class="mind-canvas-menu-icon"
              :size="13.5"
              :stroke-width="1.9"
              aria-hidden="true"
            />
            <span class="mind-canvas-menu-label">{{ item.label }}</span>
            <span v-if="item.shortcut" class="mind-canvas-menu-shortcut">{{ item.shortcut }}</span>
          </button>
        </template>
      </div>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, type Component } from 'vue';
import {
  ArrowDown,
  ArrowUp,
  Braces,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  ClipboardPaste,
  Copy,
  CornerDownRight,
  CornerLeftUp,
  Crosshair,
  Download,
  Eraser,
  ExternalLink,
  FileText,
  Focus,
  FoldVertical,
  ImageIcon,
  Link2,
  ListPlus,
  MousePointerClick,
  Paintbrush,
  Palette,
  Pencil,
  Plus,
  RotateCcw,
  Scissors,
  Shield,
  SquareDashed,
  Tag,
  Tags,
  Trash2,
  UnfoldVertical,
  Upload,
} from '@/components/icons/lucide';

export type MindContextMenuIconName =
  | 'edit'
  | 'add-child'
  | 'add-sibling'
  | 'add-sibling-before'
  | 'add-parent'
  | 'cut'
  | 'copy'
  | 'paste'
  | 'image'
  | 'upload'
  | 'download'
  | 'note'
  | 'external-link'
  | 'drill'
  | 'arrow-up'
  | 'arrow-down'
  | 'palette'
  | 'paintbrush'
  | 'reset'
  | 'tag'
  | 'eraser'
  | 'link'
  | 'summary'
  | 'boundary'
  | 'tags'
  | 'shield'
  | 'collapse-single'
  | 'expand-single'
  | 'expand-all'
  | 'collapse-all'
  | 'delete'
  | 'plus'
  | 'select'
  | 'center';

export type MindContextMenuItem =
  | { type: 'separator' }
  | {
      type?: 'item';
      id: string;
      label: string;
      icon?: MindContextMenuIconName;
      imageSrc?: string;
      shortcut?: string;
      enabled?: boolean;
      danger?: boolean;
      submenu?: MindContextMenuItem[];
    };

const ICON_MAP: Record<MindContextMenuIconName, Component> = {
  edit: Pencil,
  'add-child': CornerDownRight,
  'add-sibling': ListPlus,
  'add-sibling-before': ArrowUp,
  'add-parent': CornerLeftUp,
  cut: Scissors,
  copy: Copy,
  paste: ClipboardPaste,
  image: ImageIcon,
  upload: Upload,
  download: Download,
  note: FileText,
  'external-link': ExternalLink,
  drill: Focus,
  'arrow-up': ArrowUp,
  'arrow-down': ArrowDown,
  palette: Palette,
  paintbrush: Paintbrush,
  reset: RotateCcw,
  tag: Tag,
  eraser: Eraser,
  link: Link2,
  summary: Braces,
  boundary: SquareDashed,
  tags: Tags,
  shield: Shield,
  'collapse-single': FoldVertical,
  'expand-single': UnfoldVertical,
  'expand-all': ChevronsUpDown,
  'collapse-all': ChevronsDownUp,
  delete: Trash2,
  plus: Plus,
  select: MousePointerClick,
  center: Crosshair,
};

function resolveIcon(name?: MindContextMenuIconName) {
  return name ? ICON_MAP[name] ?? null : null;
}

const menuRef = ref<HTMLElement | null>(null);
const submenuRef = ref<HTMLElement[] | HTMLElement | null>(null);
const nestedSubmenuRef = ref<HTMLElement[] | HTMLElement | null>(null);
const openSubmenuId = ref<string | null>(null);
const openNestedSubmenuId = ref<string | null>(null);
const submenuFlipLeft = ref(false);
const submenuTopOffset = ref(-5);
const nestedSubmenuTopOffset = ref(-5);
let submenuCloseTimer: number | null = null;
let nestedSubmenuCloseTimer: number | null = null;
let pendingResolver: ((actionId: string | null) => void) | null = null;

const state = reactive<{
  open: boolean;
  x: number;
  y: number;
  items: MindContextMenuItem[];
}>({
  open: false,
  x: 0,
  y: 0,
  items: [],
});

const menuStyle = computed(() => ({
  left: `${state.x}px`,
  top: `${state.y}px`,
}));

const submenuStyle = computed(() => ({
  top: `${submenuTopOffset.value}px`,
}));

const nestedSubmenuStyle = computed(() => ({
  top: `${nestedSubmenuTopOffset.value}px`,
}));

function cancelCloseNestedSubmenu() {
  if (nestedSubmenuCloseTimer != null) {
    window.clearTimeout(nestedSubmenuCloseTimer);
    nestedSubmenuCloseTimer = null;
  }
  cancelCloseSubmenu();
}

function closeNestedSubmenuImmediately() {
  if (nestedSubmenuCloseTimer != null) {
    window.clearTimeout(nestedSubmenuCloseTimer);
    nestedSubmenuCloseTimer = null;
  }
  openNestedSubmenuId.value = null;
}

function scheduleCloseNestedSubmenu() {
  if (nestedSubmenuCloseTimer != null) {
    window.clearTimeout(nestedSubmenuCloseTimer);
  }
  nestedSubmenuCloseTimer = window.setTimeout(() => {
    openNestedSubmenuId.value = null;
    nestedSubmenuCloseTimer = null;
  }, 120);
}

async function openNestedSubmenu(id: string, event: MouseEvent) {
  cancelCloseNestedSubmenu();
  openNestedSubmenuId.value = id;
  nestedSubmenuTopOffset.value = -5;
  await nextTick();
  const triggerEl = event.currentTarget as HTMLElement | null;
  const subEl = Array.isArray(nestedSubmenuRef.value) ? nestedSubmenuRef.value[0] : nestedSubmenuRef.value;
  if (!triggerEl || !subEl) return;
  const padding = 10;
  const triggerRect = triggerEl.getBoundingClientRect();
  const subRect = subEl.getBoundingClientRect();
  const projectedBottom = triggerRect.top - 5 + subRect.height;
  if (projectedBottom > window.innerHeight - padding) {
    const overflow = projectedBottom - (window.innerHeight - padding);
    nestedSubmenuTopOffset.value = Math.max(-(triggerRect.top - padding), -5 - overflow);
  }
}

function cancelCloseSubmenu() {
  if (submenuCloseTimer != null) {
    window.clearTimeout(submenuCloseTimer);
    submenuCloseTimer = null;
  }
}

function closeSubmenuImmediately() {
  cancelCloseSubmenu();
  closeNestedSubmenuImmediately();
  openSubmenuId.value = null;
}

function scheduleCloseSubmenu() {
  cancelCloseSubmenu();
  submenuCloseTimer = window.setTimeout(() => {
    openSubmenuId.value = null;
    openNestedSubmenuId.value = null;
    submenuCloseTimer = null;
  }, 120);
}

async function openSubmenu(id: string, event: MouseEvent) {
  cancelCloseSubmenu();
  if (openSubmenuId.value !== id) {
    closeNestedSubmenuImmediately();
  }
  openSubmenuId.value = id;
  submenuTopOffset.value = -5;
  await nextTick();
  const triggerEl = event.currentTarget as HTMLElement | null;
  const subEl = Array.isArray(submenuRef.value) ? submenuRef.value[0] : submenuRef.value;
  if (!triggerEl || !subEl) return;
  const padding = 10;
  const triggerRect = triggerEl.getBoundingClientRect();
  const subRect = subEl.getBoundingClientRect();
  const projectedBottom = triggerRect.top - 5 + subRect.height;
  if (projectedBottom > window.innerHeight - padding) {
    const overflow = projectedBottom - (window.innerHeight - padding);
    submenuTopOffset.value = Math.max(-(triggerRect.top - padding), -5 - overflow);
  }
}

function close(result: string | null = null) {
  closeSubmenuImmediately();
  state.open = false;
  state.items = [];
  const resolve = pendingResolver;
  pendingResolver = null;
  if (resolve) resolve(result);
}

function selectItem(item: Extract<MindContextMenuItem, { id: string }>) {
  if (item.enabled === false) return;
  close(item.id);
}

async function open(options: { x: number; y: number; items: MindContextMenuItem[] }): Promise<string | null> {
  if (pendingResolver) {
    close(null);
  }
  const items = Array.isArray(options.items) ? options.items : [];
  if (!items.length) return null;

  state.items = items;
  state.x = options.x;
  state.y = options.y;
  state.open = true;
  openSubmenuId.value = null;

  await nextTick();
  const el = menuRef.value;
  if (el) {
    const padding = 10;
    const rect = el.getBoundingClientRect();
    const maxX = Math.max(padding, window.innerWidth - rect.width - padding);
    const maxY = Math.max(padding, window.innerHeight - rect.height - padding);
    state.x = Math.min(Math.max(padding, options.x), maxX);
    state.y = Math.min(Math.max(padding, options.y), maxY);
    submenuFlipLeft.value = state.x + rect.width + 178 > window.innerWidth - padding;
  }

  return await new Promise<string | null>((resolve) => {
    pendingResolver = resolve;
  });
}

function onGlobalPointerDown(event: PointerEvent) {
  if (!state.open) return;
  const target = event.target as Node | null;
  if (target && menuRef.value?.contains(target)) return;
  close(null);
}

function onGlobalKeyDown(event: KeyboardEvent) {
  if (!state.open) return;
  if (event.key === 'Escape') {
    event.preventDefault();
    event.stopPropagation();
    close(null);
  }
}

function onGlobalWheel() {
  if (state.open) close(null);
}

function onWindowBlur() {
  if (state.open) close(null);
}

onMounted(() => {
  window.addEventListener('pointerdown', onGlobalPointerDown, true);
  window.addEventListener('keydown', onGlobalKeyDown, true);
  window.addEventListener('wheel', onGlobalWheel, { capture: true, passive: true });
  window.addEventListener('blur', onWindowBlur);
  window.addEventListener('resize', onWindowBlur);
});

onBeforeUnmount(() => {
  close(null);
  window.removeEventListener('pointerdown', onGlobalPointerDown, true);
  window.removeEventListener('keydown', onGlobalKeyDown, true);
  window.removeEventListener('wheel', onGlobalWheel, true);
  window.removeEventListener('blur', onWindowBlur);
  window.removeEventListener('resize', onWindowBlur);
});

defineExpose({ open, close });
</script>

<style lang="scss">
.mind-canvas-context-menu {
  position: fixed;
  z-index: 3250;
  box-sizing: border-box;
  min-width: 212px;
  padding: 5px;
  border-radius: 11px;
  border: 1px solid rgba(15, 23, 42, 0.09);
  background: rgba(255, 255, 255, 0.98);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  box-shadow:
    0 14px 34px rgba(15, 23, 42, 0.16),
    0 2px 8px rgba(15, 23, 42, 0.06);
  display: flex;
  flex-direction: column;
  gap: 1px;
  font-family: inherit;
  user-select: none;
}

.mind-canvas-menu-item {
  position: relative;
  width: 100%;
  height: 28px;
  padding: 0 9px;
  border: none;
  border-radius: 7px;
  background: transparent;
  color: #1f2937;
  font-family: inherit;
  font-size: 12.5px;
  font-weight: 500;
  display: flex;
  align-items: center;
  gap: 8px;
  text-align: left;
  cursor: pointer;
  box-sizing: border-box;
  transition: background-color 0.12s ease, color 0.12s ease;

  &:hover:not(:disabled):not(.is-disabled),
  &.is-open:not(:disabled):not(.is-disabled) {
    background: rgba(15, 23, 42, 0.06);
    color: #0f172a;
  }

  &:disabled,
  &.is-disabled {
    opacity: 0.42;
    cursor: not-allowed;
  }

  &--danger {
    color: #dc2626;

    &:hover:not(:disabled):not(.is-disabled) {
      background: rgba(220, 38, 38, 0.08);
      color: #b91c1c;
    }
  }
}

.mind-canvas-menu-icon {
  flex: 0 0 auto;
  color: currentColor;
  opacity: 0.8;
}

.mind-canvas-menu-marker-img {
  flex: 0 0 auto;
  width: 14px;
  height: 14px;
  object-fit: contain;
  display: block;
}

.mind-canvas-menu-label {
  flex: 1 1 auto;
  min-width: 0;
  white-space: nowrap;
}

.mind-canvas-menu-arrow {
  flex: 0 0 auto;
  opacity: 0.62;
}

.mind-canvas-menu-shortcut {
  flex: 0 0 auto;
  margin-left: 12px;
  font-size: 11px;
  font-weight: 500;
  color: #94a3b8;
  font-variant-numeric: tabular-nums;
}

.mind-canvas-menu-divider {
  height: 1px;
  margin: 3.5px 5px;
  background: rgba(15, 23, 42, 0.08);
}

.mind-canvas-submenu {
  position: absolute;
  box-sizing: border-box;
  top: -5px;
  left: calc(100% + 6px);
  min-width: 168px;
  padding: 5px;
  border-radius: 11px;
  border: 1px solid rgba(15, 23, 42, 0.09);
  background: rgba(255, 255, 255, 0.98);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  box-shadow:
    0 14px 34px rgba(15, 23, 42, 0.16),
    0 2px 8px rgba(15, 23, 42, 0.06);
  display: flex;
  flex-direction: column;
  gap: 1px;
  z-index: 3260;

  &::before {
    content: '';
    position: absolute;
    top: 0;
    bottom: 0;
    left: -10px;
    width: 10px;
  }

  &.is-left {
    left: auto;
    right: calc(100% + 6px);

    &::before {
      left: auto;
      right: -10px;
    }
  }
}

.mind-canvas-submenu--nested {
  max-height: min(360px, calc(100vh - 24px));
  overflow-y: auto;
}

.mind-canvas-menu-enter-active,
.mind-canvas-menu-leave-active {
  transition: opacity 0.08s ease-out, transform 0.08s ease-out;
  transform-origin: top left;
}

.mind-canvas-menu-enter-from,
.mind-canvas-menu-leave-to {
  opacity: 0;
  transform: translateY(-2px) scale(0.985);
}
</style>
