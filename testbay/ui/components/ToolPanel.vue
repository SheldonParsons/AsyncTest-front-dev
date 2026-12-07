<template>
  <section class="tp-root">
    <div class="tp-grid">
      <div class="tp-card">
        <div class="tp-card-head">
          <h4>控件树</h4>
          <button class="tp-btn tp-btn-ghost" type="button" :disabled="busy || !hasDevice" @click="dump">刷新控件树</button>
        </div>
        <label class="tp-field">
          <span>筛选（text / resource-id / content-desc）</span>
          <input v-model="query" type="text" placeholder="留空显示全部节点" @keyup.enter="dump" />
        </label>
        <div class="tp-tree">
          <p v-if="!nodes.length" class="tp-empty">{{ hasDevice ? '尚未读取控件树' : '无在线设备' }}</p>
          <button
            v-for="(node, index) in nodes"
            :key="`${node.resource_id || node.text || node.bounds || index}`"
            class="tp-node"
            type="button"
            :title="'点击填入左侧点击参数'"
            @click="useNode(node)"
          >
            <span class="tp-node-kind">{{ node.clickable ? '可点击' : '节点' }}</span>
            <code>{{ node.text || node.content_desc || node.resource_id || node.class }}</code>
            <small>{{ node.bounds }}</small>
          </button>
        </div>
        <p v-if="dumpMeta" class="tp-meta" role="status">{{ dumpMeta }}</p>
      </div>

      <div class="tp-card">
        <h4>设备交互</h4>
        <label class="tp-field">
          <span>设备</span>
          <select v-model="serial">
            <option value="">自动选择</option>
            <option v-for="item in devices" :key="item.serial" :value="item.serial">{{ item.serial }}</option>
          </select>
        </label>

        <div class="tp-group">
          <strong>点击</strong>
          <div class="tp-row">
            <input v-model.number="x" type="number" placeholder="x" />
            <input v-model.number="y" type="number" placeholder="y" />
            <button class="tp-btn tp-btn-ghost" type="button" :disabled="busy || !hasDevice" @click="tapCoordinate">坐标点击</button>
          </div>
          <div class="tp-row">
            <input v-model="tapText" type="text" placeholder="text 匹配（包含，忽略大小写）" />
            <button class="tp-btn tp-btn-ghost" type="button" :disabled="busy || !hasDevice || !tapText" @click="tapBy('text')">按 text</button>
          </div>
          <div class="tp-row">
            <input v-model="tapId" type="text" placeholder="resource-id" />
            <button class="tp-btn tp-btn-ghost" type="button" :disabled="busy || !hasDevice || !tapId" @click="tapBy('id')">按 id</button>
          </div>
        </div>

        <div class="tp-group">
          <strong>滑动</strong>
          <div class="tp-row">
            <input v-model="from" type="text" placeholder="起点 x,y" />
            <input v-model="to" type="text" placeholder="终点 x,y" />
            <input v-model.number="duration" type="number" min="0" placeholder="ms" />
            <button class="tp-btn tp-btn-ghost" type="button" :disabled="busy || !hasDevice || !from || !to" @click="swipe">滑动</button>
          </div>
        </div>

        <div class="tp-group">
          <strong>输入 / 按键</strong>
          <div class="tp-row">
            <input v-model="text" type="text" placeholder="输入文本（中文走 ADBKeyboard）" />
            <label class="tp-check"><input v-model="submit" type="checkbox" /> 回车</label>
            <button class="tp-btn tp-btn-ghost" type="button" :disabled="busy || !hasDevice || !text" @click="inputText">输入</button>
          </div>
          <div class="tp-row">
            <select v-model="key">
              <option value="back">back</option>
              <option value="home">home</option>
              <option value="enter">enter</option>
              <option value="app_switch">app_switch</option>
            </select>
            <button class="tp-btn tp-btn-ghost" type="button" :disabled="busy || !hasDevice" @click="keyevent">发送按键</button>
          </div>
        </div>
        <p v-if="actionResult" class="tp-meta" role="status">{{ actionResult }}</p>
      </div>
    </div>

    <div class="tp-card tp-logcat">
      <div class="tp-card-head">
        <h4>Logcat</h4>
        <div class="tp-actions">
          <label class="tp-check"><input v-model="clear" type="checkbox" /> 先清空</label>
          <button class="tp-btn tp-btn-ghost" type="button" :disabled="busy || !hasDevice" @click="readLogcat">读取日志</button>
        </div>
      </div>
      <div class="tp-row">
        <input v-model.number="lines" type="number" min="1" placeholder="行数" />
        <input v-model="filter" type="text" placeholder="tag 过滤（可选）" />
      </div>
      <pre v-if="logLines.length" class="tp-output">{{ logLines.join('\n') }}</pre>
      <p v-else class="tp-empty">{{ hasDevice ? '尚未读取日志' : '无在线设备' }}</p>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';

type DeviceItem = { serial: string; state: string; [key: string]: unknown };
type CallResult = { ok: boolean; data: any; error: { code: string; message: string } | null };
type CallFn = (name: string, args?: Record<string, unknown>) => Promise<CallResult | null>;
type UiNode = {
  text?: string; resource_id?: string; content_desc?: string; class?: string;
  bounds?: string; clickable?: boolean;
};

const props = defineProps<{ devices: DeviceItem[]; call: CallFn }>();

const serial = ref('');
const query = ref('');
const busy = ref(false);
const nodes = ref<UiNode[]>([]);
const dumpMeta = ref('');
const actionResult = ref('');
const x = ref<number | null>(null);
const y = ref<number | null>(null);
const tapText = ref('');
const tapId = ref('');
const from = ref('');
const to = ref('');
const duration = ref(300);
const text = ref('');
const submit = ref(false);
const key = ref('back');
const lines = ref(200);
const filter = ref('');
const clear = ref(false);
const logLines = ref<string[]>([]);

const hasDevice = computed(() => props.devices.length > 0);

watch(() => props.devices, (list) => {
  if (!list.some((d) => d.serial === serial.value)) serial.value = list[0]?.serial ?? '';
}, { immediate: true });

function withSerial(extra: Record<string, unknown>): Record<string, unknown> {
  return serial.value ? { ...extra, serial: serial.value } : extra;
}

function failText(reply: CallResult | null, fallback: string): string {
  return reply ? (reply.error?.message || fallback) : fallback;
}

async function run(name: string, args: Record<string, unknown>, onOk: (data: any) => void, fallback: string) {
  busy.value = true;
  actionResult.value = '';
  try {
    const reply = await props.call(name, withSerial(args));
    if (reply?.ok) onOk(reply.data);
    else actionResult.value = failText(reply, fallback);
  } finally {
    busy.value = false;
  }
}

async function dump() {
  busy.value = true;
  dumpMeta.value = '';
  try {
    const args: Record<string, unknown> = {};
    if (query.value.trim()) args.query = query.value.trim();
    const reply = await props.call('cwz_ui_dump', withSerial(args));
    if (reply?.ok) {
      nodes.value = (reply.data?.nodes ?? []) as UiNode[];
      dumpMeta.value = `共 ${reply.data?.count ?? nodes.value.length} 个节点`;
    } else {
      nodes.value = [];
      dumpMeta.value = failText(reply, '读取控件树失败');
    }
  } finally {
    busy.value = false;
  }
}

function useNode(node: UiNode) {
  tapText.value = node.text || '';
  tapId.value = node.resource_id || '';
  actionResult.value = '已填入点击参数，可点「按 text」或「按 id」';
}

function tapCoordinate() {
  if (x.value === null || y.value === null) { actionResult.value = '请填写 x / y 坐标'; return; }
  void run('cwz_tap', { x: x.value, y: y.value }, () => { actionResult.value = `已点击 ${x.value},${y.value}`; }, '点击失败');
}

function tapBy(kind: 'text' | 'id') {
  const args: Record<string, unknown> = kind === 'text' ? { text: tapText.value } : { id: tapId.value };
  void run('cwz_tap', args, () => { actionResult.value = '点击成功'; }, '点击失败');
}

function swipe() {
  void run('cwz_swipe', { from: from.value, to: to.value, duration: duration.value || 300 },
    () => { actionResult.value = `已滑动 ${from.value} → ${to.value}`; }, '滑动失败');
}

function inputText() {
  void run('cwz_input_text', { text: text.value, submit: submit.value },
    () => { actionResult.value = '输入完成'; }, '输入失败');
}

function keyevent() {
  void run('cwz_keyevent', { key: key.value }, () => { actionResult.value = `已发送 ${key.value}`; }, '按键失败');
}

async function readLogcat() {
  busy.value = true;
  actionResult.value = '';
  try {
    const args: Record<string, unknown> = { lines: lines.value || 200, clear: clear.value };
    if (filter.value.trim()) args.filter = filter.value.trim();
    const reply = await props.call('cwz_logcat', withSerial(args));
    if (reply?.ok) {
      logLines.value = (reply.data?.lines ?? []) as string[];
      actionResult.value = `读取 ${logLines.value.length} 行日志`;
    } else {
      logLines.value = [];
      actionResult.value = failText(reply, '读取日志失败');
    }
  } finally {
    busy.value = false;
  }
}
</script>

<style scoped>
.tp-root { display: flex; flex-direction: column; gap: 12px; }
.tp-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
.tp-card { display: flex; flex-direction: column; gap: 10px; padding: 14px 16px; background: #fff; border: 1px solid #e5e7eb; border-radius: 12px; min-width: 0; }
.tp-card h4 { margin: 0; font-size: 12px; font-weight: 600; color: #374151; }
.tp-card-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.tp-actions { display: flex; align-items: center; gap: 8px; }
.tp-field { display: flex; flex-direction: column; gap: 5px; }
.tp-field > span { font-size: 11px; color: #6b7280; }
.tp-field input, .tp-row input, .tp-row select { height: 30px; padding: 0 9px; border: 1px solid #d1d5db; border-radius: 8px; font-size: 11px; font-family: inherit; color: #1f2937; background: #fff; min-width: 0; }
.tp-field input:focus, .tp-row input:focus, .tp-row select:focus { outline: 2px solid rgba(16,185,129,.35); outline-offset: 1px; border-color: #10b981; }
.tp-group { display: flex; flex-direction: column; gap: 6px; padding-top: 6px; border-top: 1px dashed #e5e7eb; }
.tp-group strong { font-size: 11px; color: #6b7280; font-weight: 600; }
.tp-row { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.tp-row input { flex: 1 1 80px; }
.tp-row input[type='number'] { flex: 0 0 70px; }
.tp-row select { flex: 0 0 110px; }
.tp-check { display: inline-flex; align-items: center; gap: 4px; font-size: 11px; color: #6b7280; white-space: nowrap; }
.tp-btn { height: 30px; padding: 0 9px; border-radius: 8px; font-size: 11px; font-weight: 600; cursor: pointer; white-space: nowrap; }
.tp-btn:disabled { opacity: .5; cursor: not-allowed; }
.tp-btn-ghost { border: 1px solid #d1d5db; background: #fff; color: #1f2937; }
.tp-tree { display: flex; flex-direction: column; gap: 3px; max-height: 220px; overflow: auto; padding: 6px; background: #f9fafb; border-radius: 8px; }
.tp-node { display: flex; align-items: center; gap: 6px; width: 100%; padding: 5px 7px; border: 0; border-radius: 6px; background: transparent; text-align: left; cursor: pointer; font-family: inherit; }
.tp-node:hover { background: #ecfdf5; }
.tp-node-kind { flex: none; padding: 1px 5px; border-radius: 5px; font-size: 9px; background: #d1fae5; color: #065f46; }
.tp-node code { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 10px; color: #374151; }
.tp-node small { flex: none; font-size: 9px; color: #9ca3af; }
.tp-empty { margin: 0; font-size: 11px; color: #9ca3af; }
.tp-meta { margin: 0; font-size: 11px; color: #065f46; }
.tp-output { max-height: 220px; overflow: auto; margin: 0; padding: 9px 10px; border-radius: 8px; background: #0f172a; color: #d1fae5; font-size: 10px; line-height: 1.5; white-space: pre-wrap; word-break: break-all; }
@media (max-width: 760px) { .tp-grid { grid-template-columns: 1fr; } }
</style>
