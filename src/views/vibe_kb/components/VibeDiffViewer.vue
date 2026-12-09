<template>
  <div class="vb-diff-wrap">
    <div v-if="showHeader" class="vb-diff-bar">
      <div class="vb-diff-stats vb-mono">
        <span class="is-add">+{{ stats.added }}</span>
        <span class="is-del">-{{ stats.removed }}</span>
        <span v-if="hunks.length" class="is-meta">{{ hunks.length }} 处变更区块</span>
      </div>
      <div class="vb-diff-modes">
        <button
          type="button"
          class="vb-diff-mode-btn"
          :class="{ active: mode === 'unified' }"
          @click="mode = 'unified'"
        >
          行内对比
        </button>
        <button
          type="button"
          class="vb-diff-mode-btn"
          :class="{ active: mode === 'split' }"
          @click="mode = 'split'"
        >
          左右分栏
        </button>
      </div>
    </div>

    <div v-if="!diffText || !hunks.length" class="vb-diff-empty">
      暂无文本内容差异（仅元信息变更或空差异）
    </div>

    <div v-else-if="mode === 'unified'" class="vb-diff-unified vb-mono">
      <div v-for="(hunk, hi) in hunks" :key="hi" class="vb-diff-hunk">
        <button
          type="button"
          class="vb-hunk-hdr"
          @click="toggleHunk(hi)"
        >
          <ChevronRight v-if="collapsed.has(hi)" :size="13" :stroke-width="2" />
          <ChevronDown v-else :size="13" :stroke-width="2" />
          <span>{{ hunk.header }}</span>
        </button>
        <div v-show="!collapsed.has(hi)" class="vb-hunk-rows">
          <div
            v-for="(row, ri) in hunk.lines"
            :key="ri"
            class="vb-diff-row"
            :class="`is-${row.type}`"
          >
            <span class="vb-diff-ln">{{ row.oldNo ?? '' }}</span>
            <span class="vb-diff-ln">{{ row.newNo ?? '' }}</span>
            <span class="vb-diff-sig">{{ row.type === 'add' ? '+' : row.type === 'del' ? '-' : ' ' }}</span>
            <span class="vb-diff-code">{{ row.text || ' ' }}</span>
          </div>
        </div>
      </div>
    </div>

    <div v-else class="vb-diff-split vb-mono">
      <div v-for="(hunk, hi) in hunks" :key="hi" class="vb-diff-hunk">
        <button
          type="button"
          class="vb-hunk-hdr"
          @click="toggleHunk(hi)"
        >
          <ChevronRight v-if="collapsed.has(hi)" :size="13" :stroke-width="2" />
          <ChevronDown v-else :size="13" :stroke-width="2" />
          <span>{{ hunk.header }}</span>
        </button>
        <div v-show="!collapsed.has(hi)" class="vb-split-rows">
          <div
            v-for="(pair, pi) in hunk.splitRows"
            :key="pi"
            class="vb-split-row"
          >
            <div class="vb-split-cell" :class="pair.left ? `is-${pair.left.type}` : 'is-empty'">
              <span class="vb-diff-ln">{{ pair.left?.oldNo ?? '' }}</span>
              <span class="vb-diff-code">{{ pair.left?.text ?? '' }}</span>
            </div>
            <div class="vb-split-cell" :class="pair.right ? `is-${pair.right.type}` : 'is-empty'">
              <span class="vb-diff-ln">{{ pair.right?.newNo ?? '' }}</span>
              <span class="vb-diff-code">{{ pair.right?.text ?? '' }}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { ChevronDown, ChevronRight } from '@/components/icons/lucide'

interface DiffLine {
  type: 'ctx' | 'add' | 'del'
  oldNo: number | null
  newNo: number | null
  text: string
}

interface SplitPair {
  left: DiffLine | null
  right: DiffLine | null
}

interface DiffHunk {
  header: string
  lines: DiffLine[]
  splitRows: SplitPair[]
}

const props = withDefaults(
  defineProps<{
    diffText: string
    defaultMode?: 'unified' | 'split'
    showHeader?: boolean
  }>(),
  {
    defaultMode: 'unified',
    showHeader: true,
  },
)

const mode = ref<'unified' | 'split'>(props.defaultMode)
const collapsed = ref<Set<number>>(new Set())

function toggleHunk(idx: number) {
  const next = new Set(collapsed.value)
  if (next.has(idx)) next.delete(idx)
  else next.add(idx)
  collapsed.value = next
}

function buildSplitRows(lines: DiffLine[]): SplitPair[] {
  const pairs: SplitPair[] = []
  let i = 0
  while (i < lines.length) {
    const cur = lines[i]
    if (cur.type === 'ctx') {
      pairs.push({ left: cur, right: cur })
      i += 1
      continue
    }
    const dels: DiffLine[] = []
    const adds: DiffLine[] = []
    while (i < lines.length && lines[i].type === 'del') {
      dels.push(lines[i])
      i += 1
    }
    while (i < lines.length && lines[i].type === 'add') {
      adds.push(lines[i])
      i += 1
    }
    const maxLen = Math.max(dels.length, adds.length)
    for (let k = 0; k < maxLen; k++) {
      pairs.push({ left: dels[k] || null, right: adds[k] || null })
    }
  }
  return pairs
}

const parsed = computed(() => {
  const raw = props.diffText || ''
  if (!raw.trim()) {
    return { hunks: [] as DiffHunk[], added: 0, removed: 0 }
  }
  const rawLines = raw.split('\n')
  const hunks: DiffHunk[] = []
  let curHunk: { header: string; lines: DiffLine[] } | null = null
  let oldLine = 1
  let newLine = 1
  let added = 0
  let removed = 0

  for (let i = 0; i < rawLines.length; i++) {
    const line = rawLines[i]
    if (line.startsWith('--- ') || line.startsWith('+++ ')) continue
    if (line.startsWith('@@')) {
      const m = /^@@\s+-(\d+)(?:,\d+)?\s+\+(\d+)(?:,\d+)?\s+@@/.exec(line)
      if (m) {
        oldLine = Number(m[1])
        newLine = Number(m[2])
      }
      curHunk = { header: line, lines: [] }
      hunks.push({ header: line, lines: curHunk.lines, splitRows: [] })
      continue
    }
    if (!curHunk) {
      if (!line) continue
      curHunk = { header: '@@ 变更内容 @@', lines: [] }
      hunks.push({ header: curHunk.header, lines: curHunk.lines, splitRows: [] })
    }
    if (line.startsWith('+')) {
      added += 1
      curHunk.lines.push({ type: 'add', oldNo: null, newNo: newLine++, text: line.slice(1) })
    } else if (line.startsWith('-')) {
      removed += 1
      curHunk.lines.push({ type: 'del', oldNo: oldLine++, newNo: null, text: line.slice(1) })
    } else if (line.startsWith(' ')) {
      curHunk.lines.push({ type: 'ctx', oldNo: oldLine++, newNo: newLine++, text: line.slice(1) })
    } else if (line === '\\ No newline at end of file') {
      continue
    } else if (i < rawLines.length - 1) {
      curHunk.lines.push({ type: 'ctx', oldNo: oldLine++, newNo: newLine++, text: line })
    }
  }

  for (const h of hunks) {
    h.splitRows = buildSplitRows(h.lines)
  }

  return { hunks, added, removed }
})

const hunks = computed(() => parsed.value.hunks)
const stats = computed(() => ({ added: parsed.value.added, removed: parsed.value.removed }))
</script>

<style scoped lang="scss">
.vb-diff-wrap {
  border-radius: 10px;
  border: 1px solid rgba(0, 0, 0, 0.07);
  background: #ffffff;
  overflow: hidden;
}

.vb-diff-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 7px 12px;
  background: #fafafc;
  border-bottom: 1px solid rgba(0, 0, 0, 0.06);
}

.vb-diff-stats {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 11.5px;
  font-weight: 600;

  .is-add {
    color: #059669;
  }

  .is-del {
    color: #d92d20;
  }

  .is-meta {
    color: rgba(0, 0, 0, 0.45);
    font-weight: 500;
  }
}

.vb-diff-modes {
  display: inline-flex;
  padding: 2px;
  border-radius: 7px;
  background: rgba(0, 0, 0, 0.05);
  gap: 2px;
}

.vb-diff-mode-btn {
  border: 0;
  background: transparent;
  padding: 3px 9px;
  border-radius: 5px;
  font-size: 11.5px;
  font-weight: 500;
  color: rgba(0, 0, 0, 0.6);
  cursor: pointer;

  &.active {
    background: #ffffff;
    color: #1d1d1f;
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.08);
  }
}

.vb-diff-empty {
  padding: 16px;
  text-align: center;
  font-size: 12px;
  color: rgba(0, 0, 0, 0.45);
}

.vb-diff-unified,
.vb-diff-split {
  font-size: 12px;
  line-height: 1.55;
  overflow-x: auto;
}

.vb-hunk-hdr {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 5px 10px;
  border: 0;
  background: rgba(0, 113, 227, 0.06);
  color: #0066cc;
  font-family: inherit;
  font-size: 11.5px;
  text-align: left;
  cursor: pointer;

  &:hover {
    background: rgba(0, 113, 227, 0.1);
  }
}

.vb-diff-row {
  display: grid;
  grid-template-columns: 44px 44px 18px 1fr;
  padding: 0 10px 0 0;

  &.is-add {
    background: rgba(16, 185, 129, 0.1);
    color: #065f46;

    .vb-diff-sig {
      color: #059669;
      font-weight: 700;
    }
  }

  &.is-del {
    background: rgba(217, 45, 32, 0.09);
    color: #991b1b;

    .vb-diff-sig {
      color: #d92d20;
      font-weight: 700;
    }
  }
}

.vb-diff-ln {
  padding: 0 8px 0 4px;
  text-align: right;
  color: rgba(0, 0, 0, 0.34);
  user-select: none;
  flex-shrink: 0;
}

.vb-diff-sig {
  text-align: center;
  user-select: none;
}

.vb-diff-code {
  white-space: pre-wrap;
  word-break: break-word;
  padding-right: 8px;
}

.vb-split-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  border-bottom: 1px solid rgba(0, 0, 0, 0.03);
}

.vb-split-cell {
  display: grid;
  grid-template-columns: 44px 1fr;
  min-width: 0;
  padding: 0 6px 0 0;

  &:first-child {
    border-right: 1px solid rgba(0, 0, 0, 0.07);
  }

  &.is-add {
    background: rgba(16, 185, 129, 0.1);
    color: #065f46;
  }

  &.is-del {
    background: rgba(217, 45, 32, 0.09);
    color: #991b1b;
  }

  &.is-empty {
    background: #f5f5f7;
  }
}
</style>
