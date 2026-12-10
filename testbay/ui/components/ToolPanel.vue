<template>
  <section class="tp-root">
    <div class="tp-grid">
      <div class="tp-card tp-card--tree">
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

      <div class="tp-card tp-card--device">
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

      <div class="tp-card tp-card--loc">
        <div class="tp-card-head">
          <h4>定位模拟</h4>
          <span v-if="locState" class="tp-badge" :class="locBadge.cls">{{ locBadge.text }}</span>
        </div>
        <div class="tp-tip">
          <strong>点一次就长期有效</strong>
          <span>坐标写入模拟器后一直有效，重启模拟器才需重新注入。</span>
        </div>
        <label class="tp-field">
          <span>城市预设</span>
          <select v-model="locCity" @change="applyCity">
            <option value="">手动输入</option>
            <option v-for="item in CITY_OPTIONS" :key="item.key" :value="item.key">{{ item.label }}</option>
          </select>
        </label>
        <div class="tp-row">
          <input v-model.number="locLat" type="number" step="0.000001" placeholder="纬度" />
          <input v-model.number="locLon" type="number" step="0.000001" placeholder="经度" />
        </div>
        <div class="tp-row">
          <button class="tp-btn tp-btn-primary tp-loc-btn" type="button" :disabled="busy || !hasDevice" @click="injectLocation">
            {{ locRunning ? '注入中…' : '注入定位' }}
          </button>
        </div>
        <p v-if="locResult" class="tp-meta" :class="{ 'is-bad': locState === 'bad' }" role="status">{{ locResult }}</p>
      </div>

      <div class="tp-card tp-card--logcat">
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
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';

type DeviceItem = { serial: string; state: string; [key: string]: unknown };
type CallResult = { ok: boolean; data: any; error: { code: string; message: string; hint?: string } | null };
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

/**
 * 城市预设：只用于把坐标填进输入框，注入时传的是 lat/lon。
 * 取值与 `testbay/main/tools/location.js` 的 `CITY_PRESETS` 保持一致，新增城市时两处一起改。
 */
const CITY_OPTIONS = [
  { key: 'zhuhai', label: '珠海', lat: 22.253092, lon: 113.531662 },
  { key: 'guangzhou', label: '广州', lat: 23.1291, lon: 113.264398 },
  { key: 'shenzhen', label: '深圳', lat: 22.543099, lon: 114.057868 },
  { key: 'foshan', label: '佛山', lat: 23.021478, lon: 113.121435 },
  { key: 'dongguan', label: '东莞', lat: 23.020673, lon: 113.751799 },
  { key: 'changsha', label: '长沙', lat: 28.228209, lon: 112.938814 },
  { key: 'wuhan', label: '武汉', lat: 30.592849, lon: 114.305539 },
  { key: 'chongqing', label: '重庆', lat: 29.56301, lon: 106.551556 },
  { key: 'hefei', label: '合肥', lat: 31.820591, lon: 117.227219 },
  { key: 'zhengzhou', label: '郑州', lat: 34.7466, lon: 113.6254 },
  { key: 'beijing', label: '北京', lat: 39.9042, lon: 116.407396 },
  { key: 'shanghai', label: '上海', lat: 31.2304, lon: 121.473701 },
];

const locCity = ref('zhuhai');
const locLat = ref<number | null>(22.253092);
const locLon = ref<number | null>(113.531662);
const locRunning = ref(false);
const locState = ref<'' | 'applied' | 'queued' | 'bad'>('');
const locResult = ref('');

/**
 * 徽标三态。
 * `queued` 不是失败：provider 空闲时 dumpsys 读不到回读值，坐标其实已经写进去了。
 * 用琥珀色而不是红色，避免让人以为要重试。
 */
const locBadge = computed(() => {
  if (locState.value === 'applied') return { text: '已生效', cls: 'is-ok' };
  if (locState.value === 'queued') return { text: '已下发', cls: 'is-warn' };
  if (locState.value === 'bad') return { text: '失败', cls: 'is-bad' };
  return { text: '', cls: '' };
});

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

function applyCity() {
  const picked = CITY_OPTIONS.find((item) => item.key === locCity.value);
  if (!picked) return;
  locLat.value = picked.lat;
  locLon.value = picked.lon;
  locResult.value = '';
  locState.value = '';
}

/**
 * 注入定位。
 *
 * 后端只下发一次就返回（注入持久生效），所以这里没有倒计时、也不传 wait。
 * 结果分三态：回读确认（已生效）/ 已下发待生效 / 真失败。
 */
async function injectLocation() {
  const lat = Number(locLat.value);
  const lon = Number(locLon.value);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    locState.value = 'bad';
    locResult.value = '请填写经纬度，或选一个城市预设';
    return;
  }

  busy.value = true;
  locRunning.value = true;
  locState.value = '';
  locResult.value = '注入中…';
  try {
    const reply = await props.call('cwz_location_mock', withSerial({ lat, lon }));
    if (reply?.ok) {
      const data = reply.data ?? {};
      const applied = data.applied ?? {};
      if (data.state === 'applied') {
        locState.value = 'applied';
        locResult.value = `已生效并回读确认：${applied.lat},${applied.lon}（精度 ${applied.accuracy ?? '-'} m）`;
      } else if (data.state === 'already') {
        locState.value = 'applied';
        locResult.value = `模拟器本就在 ${applied.lat},${applied.lon}，已重新下发`;
      } else {
        locState.value = 'queued';
        locResult.value = '已下发。坐标已写入模拟器，app 下次请求定位时就会用这个位置——持久有效，不用重试。';
      }
    } else {
      const error = reply?.error;
      locState.value = 'bad';
      locResult.value = error?.hint ? `${error.message}：${error.hint}` : (error?.message ?? '注入失败');
    }
  } finally {
    busy.value = false;
    locRunning.value = false;
  }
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
/*
 * 12 栅格：上排「控件树 6 / 设备交互 6」等宽，下排「定位模拟 4 / Logcat 8」。
 * 定位卡内容少、Logcat 越宽越好，4:8 正好填满上排两列的总宽，不留空档。
 */
.tp-grid { display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); gap: 12px; align-items: stretch; }
.tp-card { display: flex; flex-direction: column; gap: 10px; padding: 14px 16px; background: #fff; border: 1px solid #e5e7eb; border-radius: 12px; min-width: 0; }
.tp-card--tree { grid-column: span 6; }
.tp-card--device { grid-column: span 6; }
.tp-card--loc { grid-column: span 4; }
.tp-card--logcat { grid-column: span 8; }
.tp-card h4 { margin: 0; font-size: 12px; font-weight: 600; color: #374151; }
.tp-card-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.tp-actions { display: flex; align-items: center; gap: 8px; }
.tp-field { display: flex; flex-direction: column; gap: 5px; }
.tp-field > span { font-size: 11px; color: #6b7280; }
.tp-field input, .tp-field select, .tp-row input, .tp-row select { height: 30px; padding: 0 9px; border: 1px solid #d1d5db; border-radius: 8px; font-size: 11px; font-family: inherit; color: #1f2937; background: #fff; min-width: 0; }
.tp-field input:focus, .tp-field select:focus, .tp-row input:focus, .tp-row select:focus { outline: 2px solid rgba(16,185,129,.35); outline-offset: 1px; border-color: #10b981; }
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
.tp-btn-primary { border: 1px solid #059669; background: #10b981; color: #fff; }
.tp-badge { flex: none; padding: 1px 6px; border-radius: 5px; font-size: 10px; font-weight: 600; }
.tp-badge.is-ok { background: #d1fae5; color: #065f46; }
.tp-badge.is-warn { background: #fef3c7; color: #92400e; }
.tp-badge.is-bad { background: #fee2e2; color: #991b1b; }
.tp-hint { font-size: 10px; color: #9ca3af; }
.tp-tip { display: flex; flex-direction: column; gap: 3px; padding: 8px 10px; border-radius: 8px; background: #fffbeb; border: 1px solid #fde68a; }
.tp-tip strong { font-size: 11px; font-weight: 600; color: #92400e; }
.tp-tip span { font-size: 10px; line-height: 1.55; color: #a16207; }
.tp-tree { display: flex; flex-direction: column; gap: 3px; max-height: 220px; overflow: auto; padding: 6px; background: #f9fafb; border-radius: 8px; }
/* 控件树与设备交互等高，让树区吃掉剩余高度，空态垂直居中——否则卡片底部会拖一大片死白 */
.tp-card--tree .tp-tree { flex: 1 1 auto; max-height: none; min-height: 120px; }
.tp-card--tree .tp-tree > .tp-empty { margin: auto; }
.tp-node { display: flex; align-items: center; gap: 6px; width: 100%; padding: 5px 7px; border: 0; border-radius: 6px; background: transparent; text-align: left; cursor: pointer; font-family: inherit; }
.tp-node:hover { background: #ecfdf5; }
.tp-node-kind { flex: none; padding: 1px 5px; border-radius: 5px; font-size: 9px; background: #d1fae5; color: #065f46; }
.tp-node code { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 10px; color: #374151; }
.tp-node small { flex: none; font-size: 9px; color: #9ca3af; }
.tp-empty { margin: 0; font-size: 11px; color: #9ca3af; }
.tp-meta { margin: 0; font-size: 11px; color: #065f46; }
.tp-meta.is-bad { color: #991b1b; }
.tp-output { max-height: 220px; overflow: auto; margin: 0; padding: 9px 10px; border-radius: 8px; background: #0f172a; color: #d1fae5; font-size: 10px; line-height: 1.5; white-space: pre-wrap; word-break: break-all; }
/* Logcat 与定位卡并排后，让它吃掉剩余高度，别缩成一条细缝 */
.tp-card--logcat .tp-output { flex: 1 1 auto; max-height: 320px; }
.tp-card--logcat .tp-empty { flex: 1 1 auto; display: flex; align-items: center; justify-content: center; }
/* 定位卡只有 1/3 列宽，主按钮撑满更稳，也避免和右侧内容挤在一行 */
.tp-loc-btn { width: 100%; }
@media (max-width: 1000px) {
  .tp-card--loc { grid-column: span 6; }
  .tp-card--logcat { grid-column: span 6; }
}
@media (max-width: 760px) {
  .tp-grid { grid-template-columns: minmax(0, 1fr); }
  .tp-card--tree, .tp-card--device, .tp-card--loc, .tp-card--logcat { grid-column: auto; }
}
</style>
