/**
 * 设备交互：控件树 / 点击 / 滑动 / 文本输入 / 按键 / 日志。
 *
 * 对齐 Python `core/ops.py` 的 ui_dump / tap / swipe / input_text / keyevent / logcat。
 *
 * **为什么自己解析 XML 而不引 fast-xml-parser**：`uiautomator dump` 的输出结构极其固定
 * —— 只有 `<hierarchy>` / `<node>` 两种标签，`<node>` 一定是自闭合，属性全部双引号包裹。
 * 为这点东西加一个通用解析器不划算，而且通用解析器会把整棵树建成 JS 对象，节点上万时
 * 内存和耗时都不必要。这里只做「扫出所有 <node> 的属性和值」，够用且快。
 */

import { TestBayError } from '../core/errors.js';
import { adbRead, adbReadBytes, adbWrite, resolveSerial, tailText } from '../core/adb.js';

/** 具名按键 → Android keycode（对齐 Python `KEYCODES`） */
export const KEYCODES = {
  back: 4,
  home: 3,
  enter: 66,
  menu: 82,
  'app-switch': 187,
  app_switch: 187,
  power: 26,
  'volume-up': 24,
  volume_up: 24,
  'volume-down': 25,
  volume_down: 25,
  delete: 67,
  tab: 61,
  escape: 111,
  search: 84,
  'dpad-up': 19,
  'dpad-down': 20,
  'dpad-left': 21,
  'dpad-right': 22,
  'dpad-center': 23,
  wakeup: 224,
  sleep: 223,
};

/** uiautomator 的 dump 落在设备这个路径（每次覆盖，无需清理） */
const DUMP_PATH = '/sdcard/cwz_ui.xml';

/**
 * 设备 shell 的单参数引号化。
 *
 * `adb shell` 会把多个参数用空格拼成一条命令交给设备上的 sh，所以值必须自己引号化。
 * 单引号内不做任何展开，最安全；字面单引号用 `'\''` 拆开。
 * @param {string} value
 */
export function shellQuote(value) {
  return `'${String(value).replace(/'/g, "'\\''")}'`;
}

/** XML 实体解码：uiautomator 会把 & < > " 写成实体 */
function decodeEntities(value) {
  return value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, code) => String.fromCharCode(parseInt(code, 16)))
    // `&amp;` 必须最后处理，否则 `&amp;lt;` 会被二次解码成 `<`
    .replace(/&amp;/g, '&');
}

const ATTR_RE = /([A-Za-z_][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;

/** 解析一个标签内部的属性串 */
function parseAttrs(text) {
  /** @type {Record<string, string>} */
  const attrs = {};
  ATTR_RE.lastIndex = 0;
  let match = ATTR_RE.exec(text);
  while (match) {
    const raw = match[2] !== undefined ? match[2] : match[3];
    attrs[match[1]] = decodeEntities(raw);
    match = ATTR_RE.exec(text);
  }
  return attrs;
}

/**
 * 从 uiautomator 的 XML 里扫出所有 `<node>` 的属性。
 *
 * 手写扫描而不是正则一把梭：属性值里允许出现 `>`（XML 规范不要求转义），
 * 正则遇到它就会提前截断。这里跟踪引号状态找真正的标签结束位置。
 * @param {string} xml
 * @returns {Array<Record<string, string>>}
 */
export function parseNodes(xml) {
  const text = String(xml ?? '');
  /** @type {Array<Record<string, string>>} */
  const nodes = [];
  let cursor = 0;

  for (;;) {
    const start = text.indexOf('<node', cursor);
    if (start < 0) break;
    const boundary = text[start + 5];
    // `<node>` / `<node>` / `<nodes>` 要区分开，只认后接空白、`/` 或 `>` 的
    if (boundary !== undefined && !/[\s/>]/.test(boundary)) {
      cursor = start + 5;
      continue;
    }

    let index = start + 5;
    /** @type {string | null} */
    let quote = null;
    while (index < text.length) {
      const char = text[index];
      if (quote) {
        if (char === quote) quote = null;
      } else if (char === '"' || char === "'") {
        quote = char;
      } else if (char === '>') {
        break;
      }
      index += 1;
    }
    nodes.push(parseAttrs(text.slice(start + 5, index)));
    cursor = index + 1;
  }

  return nodes;
}

/** `[x1,y1][x2,y2]` → [x1, y1, x2, y2]，不合法返回 null */
export function parseBounds(value) {
  const match = /\[(\d+),(\d+)\]\[(\d+),(\d+)\]/.exec(String(value ?? ''));
  if (!match) return null;
  return match.slice(1, 5).map((item) => Number(item));
}

/** 把设备原始节点整理成对外的字段子集 */
function toNode(attrs) {
  return {
    text: attrs.text ?? '',
    resource_id: attrs['resource-id'] ?? '',
    content_desc: attrs['content-desc'] ?? '',
    class: attrs.class ?? '',
    package: attrs.package ?? '',
    bounds: attrs.bounds ?? '',
    clickable: attrs.clickable === 'true',
    enabled: attrs.enabled === 'true',
    checked: attrs.checked === 'true',
    selected: attrs.selected === 'true',
    focused: attrs.focused === 'true',
  };
}

/** 单节点是否命中筛选条件（空条件视为通过，全部条件为「包含 + 忽略大小写」） */
function nodeMatches(node, filters) {
  for (const [expected, actual] of [
    [filters.text, node.text],
    [filters.id, node.resource_id],
    [filters.desc, node.content_desc],
  ]) {
    if (!expected) continue;
    if (!String(actual ?? '').toLowerCase().includes(String(expected).toLowerCase())) return false;
  }
  if (filters.query) {
    const needle = String(filters.query).toLowerCase();
    const fields = [node.text, node.resource_id, node.content_desc];
    return fields.some((field) => String(field ?? '').toLowerCase().includes(needle));
  }
  return true;
}

/**
 * 屏幕尺寸与旋转角度。
 * `wm size` 可能同时给出 Physical 与 Override，取最后一个（Override 才是当前生效值）。
 * @param {any} config
 * @param {string} serial
 * @returns {Promise<{width: number, height: number, rotation: number | null}>}
 */
export async function screenInfo(config, serial) {
  const sizeResult = await adbRead(config, serial, ['shell', 'wm', 'size'], { timeout: 20 });
  const sizes = [...String(sizeResult.stdout).matchAll(/(?:Override|Physical) size:\s*(\d+)x(\d+)/g)];
  const last = sizes.length ? sizes[sizes.length - 1] : null;
  const width = last ? Number(last[1]) : 0;
  const height = last ? Number(last[2]) : 0;

  let rotation = null;
  try {
    const rotationResult = await adbRead(config, serial, ['shell', 'dumpsys', 'input'], { timeout: 30 });
    const match = /SurfaceOrientation:\s*(\d)/.exec(String(rotationResult.stdout));
    if (match) rotation = Number(match[1]) * 90;
  } catch {
    /* 旋转拿不到不影响主流程 */
  }
  return { width, height, rotation };
}

/**
 * `cwz_ui_dump`：读控件树。
 *
 * `uiautomator dump` 在界面切换的瞬间会返回 `null root node`，Python 版重试一次，
 * 这里保持一致（只重试这一种可恢复失败，其它错误直接抛）。
 *
 * @param {any} config
 * @param {{serial?: string | null, text?: string, id?: string, node_id?: string, desc?: string, query?: string}} [options]
 */
export async function uiDump(config, options = {}) {
  const { serial: requested = null, query = '' } = options;
  const text = options.text ?? '';
  const id = options.id ?? options.node_id ?? '';
  const desc = options.desc ?? '';

  const serial = await resolveSerial(config, requested);
  const screen = await screenInfo(config, serial);

  let dumpOutput = '';
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const dump = await adbRead(config, serial, ['shell', 'uiautomator', 'dump', DUMP_PATH], { timeout: 30 });
    dumpOutput = `${dump.stdout}${dump.stderr}`;
    if (dump.code === 0 && dumpOutput.toLowerCase().includes('dumped')) break;
    const retryable = dumpOutput.toLowerCase().includes('null root node');
    if (attempt > 0 || !retryable) {
      throw new TestBayError('E_DEVICE_NOT_READY', `uiautomator dump 失败: ${dumpOutput.trim()}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }

  const buffer = await adbReadBytes(config, serial, ['exec-out', 'cat', DUMP_PATH], { timeout: 30 });
  const xml = Buffer.isBuffer(buffer) ? buffer.toString('utf8') : String(buffer);
  if (!xml.includes('<hierarchy')) {
    throw new TestBayError(
      'E_UI_DUMP_INVALID',
      '控件树 XML 内容异常',
      `收到 ${xml.length} 字节，未找到 <hierarchy> 根节点`,
    );
  }

  const nodes = parseNodes(xml).map(toNode).filter((node) => nodeMatches(node, { text, id, desc, query }));
  return { serial, screen, count: nodes.length, nodes };
}

/**
 * 解析坐标入参：接受 `"x,y"` 字符串、`[x, y]` 数组、`{x, y}` 对象。
 * @returns {{x: number, y: number}}
 */
export function parsePoint(value, label = '坐标') {
  /** @type {any} */
  let raw = value;
  if (typeof raw === 'string') raw = raw.split(',');
  if (Array.isArray(raw) && raw.length >= 2) {
    const x = Number(raw[0]);
    const y = Number(raw[1]);
    if (Number.isFinite(x) && Number.isFinite(y)) return { x: Math.round(x), y: Math.round(y) };
  }
  throw new TestBayError('E_UNKNOWN', `${label}不合法: ${JSON.stringify(value)}`, '格式形如 "540,1200"');
}

/**
 * `cwz_tap`：坐标点击或按控件选择器点击。
 *
 * 选择器模式的约束沿用 Python：三个选择器**有且只有一个**，命中多个不同 bounds 时
 * 报 `E_UI_AMBIGUOUS` 而不是盲点第一个 —— 点错位置的代价比报错大。
 *
 * @param {any} config
 * @param {{serial?: string | null, x?: number | null, y?: number | null, text?: string, id?: string, node_id?: string, desc?: string}} [options]
 */
export async function tap(config, options = {}) {
  const { serial: requested = null } = options;
  const serial = await resolveSerial(config, requested);

  const hasX = options.x !== undefined && options.x !== null && String(options.x) !== '';
  const hasY = options.y !== undefined && options.y !== null && String(options.y) !== '';
  const text = options.text ?? '';
  const id = options.id ?? options.node_id ?? '';
  const desc = options.desc ?? '';

  /** @type {any} */
  let node = null;
  /** @type {number} */
  let x;
  /** @type {number} */
  let y;

  if (hasX || hasY) {
    if (!hasX || !hasY) {
      throw new TestBayError('E_UNKNOWN', 'x 和 y 必须同时提供');
    }
    if (text || id || desc) {
      throw new TestBayError('E_UNKNOWN', '坐标与控件选择器不能混用');
    }
    x = Math.round(Number(options.x));
    y = Math.round(Number(options.y));
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      throw new TestBayError('E_UNKNOWN', `坐标不合法: ${options.x},${options.y}`);
    }
  } else {
    const provided = [text, id, desc].filter(Boolean);
    if (provided.length !== 1) {
      throw new TestBayError('E_UNKNOWN', '请提供 x/y 坐标，或且仅提供一个 text / id / desc 选择器');
    }
    const result = await uiDump(config, { serial, text, id, desc });
    const matches = result.nodes;
    if (!matches.length) {
      throw new TestBayError('E_UI_NOT_FOUND', '没有匹配的控件', '先读控件树确认选择器');
    }
    const uniqueBounds = new Set(matches.map((item) => item.bounds));
    if (uniqueBounds.size > 1) {
      throw new TestBayError(
        'E_UI_AMBIGUOUS',
        `匹配到 ${matches.length} 个不同控件，请改用更精确的选择器`,
        '可改用 resource-id 或直接给坐标',
        { matches: matches.slice(0, 10) },
      );
    }
    node = matches[0];
    const bounds = parseBounds(node.bounds);
    if (!bounds) {
      throw new TestBayError('E_UI_NOT_FOUND', `控件 bounds 无效: ${node.bounds}`);
    }
    x = Math.floor((bounds[0] + bounds[2]) / 2);
    y = Math.floor((bounds[1] + bounds[3]) / 2);
  }

  const result = await adbWrite(config, serial, ['shell', 'input', 'tap', String(x), String(y)], { timeout: 20 });
  if (result.code !== 0) {
    throw new TestBayError('E_UNKNOWN', `点击失败: ${tailText(result)}`);
  }
  return { serial, x, y, node };
}

/**
 * `cwz_swipe`：滑动。
 * @param {any} config
 * @param {{serial?: string | null, from: string | number[], to: string | number[], duration?: number}} options
 */
export async function swipe(config, options = {}) {
  const from = parsePoint(options.from, '起点坐标');
  const to = parsePoint(options.to, '终点坐标');
  const duration = Number(options.duration);
  const ms = Number.isFinite(duration) ? Math.round(duration) : 300;
  if (ms < 0) {
    throw new TestBayError('E_UNKNOWN', 'duration 不能为负数');
  }

  const serial = await resolveSerial(config, options.serial ?? null);
  const result = await adbWrite(
    config,
    serial,
    ['shell', 'input', 'swipe', String(from.x), String(from.y), String(to.x), String(to.y), String(ms)],
    { timeout: 30 },
  );
  if (result.code !== 0) {
    throw new TestBayError('E_UNKNOWN', `滑动失败: ${tailText(result)}`);
  }
  return { serial, from: [from.x, from.y], to: [to.x, to.y], duration: ms };
}

/** ADBKeyboard 是否可用（装好且 IME 已注册） */
async function adbKeyboardStatus(config, serial) {
  const pkgResult = await adbRead(config, serial, ['shell', 'pm', 'list', 'packages', config.adbKeyboardPackage]);
  const imeResult = await adbRead(config, serial, ['shell', 'ime', 'list', '-s']);
  const installed = String(pkgResult.stdout).includes(config.adbKeyboardPackage);
  const registered = String(imeResult.stdout).includes(config.adbKeyboardIme);
  if (!installed) return { ready: false, reason: 'ADBKeyboard 未安装' };
  if (!registered) return { ready: false, reason: 'ADBKeyboard IME 未注册' };
  return { ready: true, reason: '' };
}

/**
 * `cwz_input_text`：输入文本。
 *
 * 纯 ASCII 走 `input text`（空格必须写成 `%s`，否则 adb 只输入第一个词）；
 * 含非 ASCII 或 `%s` 字面量则走 ADBKeyboard 广播 —— `input text` 在 Android 上
 * 只支持 ASCII 子集，中文直接吞掉。ADBKeyboard 缺失时报 `E_ENV_MISSING`。
 *
 * @param {any} config
 * @param {{serial?: string | null, text: string, submit?: boolean}} options
 */
export async function inputText(config, options = {}) {
  const text = typeof options.text === 'string' ? options.text : '';
  if (!text) {
    throw new TestBayError('E_UNKNOWN', '输入文本不能为空');
  }
  const submit = Boolean(options.submit);
  const serial = await resolveSerial(config, options.serial ?? null);

  // eslint-disable-next-line no-control-regex
  const nonAscii = /[^\x00-\x7F]/.test(text);
  const useKeyboard = nonAscii || text.includes('%s');
  const method = useKeyboard ? 'adbkeyboard' : 'input';
  /** @type {boolean | null} */
  let imeRestored = null;

  if (useKeyboard) {
    const status = await adbKeyboardStatus(config, serial);
    if (!status.ready) {
      throw new TestBayError('E_ENV_MISSING', status.reason, '安装 ADBKeyboard 并启用其输入法后再试');
    }
    const current = await adbRead(config, serial, ['shell', 'settings', 'get', 'secure', 'default_input_method']);
    const originalIme = String(current.stdout).trim();
    try {
      await adbWrite(config, serial, ['shell', 'ime', 'set', config.adbKeyboardIme], { timeout: 20 });
      const encoded = Buffer.from(text, 'utf8').toString('base64');
      const result = await adbWrite(
        config,
        serial,
        ['shell', 'am', 'broadcast', '-a', 'ADB_INPUT_B64', '--es', 'msg', encoded],
        { timeout: 30 },
      );
      if (result.code !== 0) {
        throw new TestBayError('E_UNKNOWN', `ADBKeyboard 输入广播失败: ${tailText(result)}`);
      }
      await new Promise((resolve) => setTimeout(resolve, 250));
    } finally {
      try {
        if (originalIme && originalIme !== config.adbKeyboardIme) {
          await adbWrite(config, serial, ['shell', 'ime', 'set', originalIme], { timeout: 20 });
        }
        imeRestored = true;
      } catch {
        imeRestored = false;
      }
    }
  } else {
    const escaped = text.replace(/ /g, '%s');
    const result = await adbWrite(config, serial, ['shell', 'input', 'text', shellQuote(escaped)], { timeout: 30 });
    if (result.code !== 0) {
      throw new TestBayError('E_UNKNOWN', `输入失败: ${tailText(result)}`);
    }
  }

  if (submit) {
    await adbWrite(config, serial, ['shell', 'input', 'keyevent', '66'], { timeout: 20 });
  }

  return { serial, method, submitted: submit, length: text.length, ime_restored: imeRestored };
}

/**
 * `cwz_keyevent`：发送按键。
 * @param {any} config
 * @param {{serial?: string | null, key: string}} options
 */
export async function keyevent(config, options = {}) {
  const raw = options.key;
  const value = String(raw ?? '').trim().toLowerCase();
  if (!value) {
    throw new TestBayError('E_UNKNOWN', '按键不能为空', '可传 back / home / enter 等名称，或 Android keycode 数字');
  }
  let code = KEYCODES[value];
  if (code === undefined) {
    if (!/^\d+$/.test(value)) {
      throw new TestBayError(
        'E_UNKNOWN',
        `不支持的按键: ${raw}`,
        `可用名称: ${Object.keys(KEYCODES).join(' / ')}；也可直接传 keycode 数字`,
      );
    }
    code = Number(value);
  }

  const serial = await resolveSerial(config, options.serial ?? null);
  const result = await adbWrite(config, serial, ['shell', 'input', 'keyevent', String(code)], { timeout: 20 });
  if (result.code !== 0) {
    throw new TestBayError('E_UNKNOWN', `发送按键失败: ${tailText(result)}`);
  }
  return { serial, key: raw, keycode: code };
}

/**
 * `cwz_logcat`：读最近若干行日志。
 * @param {any} config
 * @param {{serial?: string | null, lines?: number, filter?: string | null, filter_tag?: string | null, clear?: boolean}} options
 */
export async function logcat(config, options = {}) {
  const requested = Number(options.lines);
  const lines = Number.isFinite(requested) && requested > 0 ? Math.round(requested) : 200;
  const filter = options.filter ?? options.filter_tag ?? null;
  const clear = Boolean(options.clear);

  const serial = await resolveSerial(config, options.serial ?? null);
  if (clear) {
    await adbWrite(config, serial, ['logcat', '-c'], { timeout: 30 });
  }

  const args = ['logcat', '-d', '-t', String(lines)];
  // 这里不能加 shell 引号：logcat 是 adb 自己的子命令，参数不经过设备 shell，
  // 加了引号反而会把引号当成 tag 的一部分，永远匹配不到。
  if (filter) args.push('-s', String(filter));
  const result = await adbRead(config, serial, args, { timeout: 60 });
  if (result.code !== 0) {
    throw new TestBayError('E_ADB_TIMEOUT', `logcat 失败: ${tailText(result)}`);
  }
  const output = String(result.stdout).replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const logLines = output.split('\n').filter((line, index, list) => line !== '' || index < list.length - 1);
  return { serial, count: logLines.length, filter: filter || null, cleared: clear, lines: logLines };
}
