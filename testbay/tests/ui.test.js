/**
 * 设备交互测试（批 D-2）。
 *
 * 覆盖两块：
 * 1. 纯函数（XML 扫描 / bounds / 坐标 / shell 引号）—— 这些是真正容易出错的地方，
 *    uiautomator 的 XML 属性值允许出现 `>`，用正则一把梭会在那里断掉。
 * 2. 端到端（假 adb）—— 验证 ui_dump 的筛选、tap 的中心点换算与歧义保护、
 *    swipe 的参数顺序、input_text 的空格转义、keyevent 的别名、logcat 的过滤。
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { setStateDir } from '../main/core/state.js';
import {
  KEYCODES,
  inputText,
  keyevent,
  logcat,
  parseBounds,
  parseNodes,
  parsePoint,
  shellQuote,
  swipe,
  tap,
  uiDump,
} from '../main/tools/ui.js';

const isWin = process.platform === 'win32';
const SERIAL = 'emulator-5554';

// ===== 纯函数 =====

test('parseNodes 扫出全部 node 属性', () => {
  const xml = `<hierarchy rotation="0"><node text="A" resource-id="pkg:id/a" class="android.widget.TextView" bounds="[0,0][10,10]"><node text="B" bounds="[1,1][2,2]" /></node></hierarchy>`;
  const nodes = parseNodes(xml);
  assert.equal(nodes.length, 2);
  assert.equal(nodes[0].text, 'A');
  assert.equal(nodes[0]['resource-id'], 'pkg:id/a');
  assert.equal(nodes[1].bounds, '[1,1][2,2]');
});

test('parseNodes 不会在属性值里的 > 处提前截断', () => {
  // XML 规范不要求转义属性值里的 >，uiautomator 实际也常原样输出
  const xml = '<node text="a > b" class="X" bounds="[0,0][5,5]" />';
  const nodes = parseNodes(xml);
  assert.equal(nodes.length, 1);
  assert.equal(nodes[0].text, 'a > b');
  assert.equal(nodes[0].bounds, '[0,0][5,5]');
});

test('parseNodes 解码 XML 实体', () => {
  const xml = '<node text="A &amp; B &lt;tag&gt; &quot;q&quot; it&apos;s &#65;" />';
  const [node] = parseNodes(xml);
  assert.equal(node.text, 'A & B <tag> "q" it\'s A');
});

test('parseNodes 区分 node 与 nodex 这类前缀相同的标签', () => {
  const xml = '<nodes a="1" /><node b="2" />';
  const nodes = parseNodes(xml);
  assert.equal(nodes.length, 1);
  assert.equal(nodes[0].b, '2');
});

test('parseNodes 空输入返回空数组', () => {
  assert.deepEqual(parseNodes(''), []);
  assert.deepEqual(parseNodes(null), []);
});

test('parseBounds 解析四角坐标', () => {
  assert.deepEqual(parseBounds('[40,100][200,160]'), [40, 100, 200, 160]);
  assert.equal(parseBounds('nonsense'), null);
  assert.equal(parseBounds(''), null);
});

test('parsePoint 支持字符串与数组', () => {
  assert.deepEqual(parsePoint('540,1200'), { x: 540, y: 1200 });
  assert.deepEqual(parsePoint(' 12 , 34 '), { x: 12, y: 34 });
  assert.deepEqual(parsePoint([7, 8]), { x: 7, y: 8 });
  assert.deepEqual(parsePoint([7.6, 8.4]), { x: 8, y: 8 });
});

test('parsePoint 拒绝非法输入', () => {
  assert.throws(() => parsePoint('abc'), /坐标不合法/);
  assert.throws(() => parsePoint('10'), /坐标不合法/);
  assert.throws(() => parsePoint(null), /坐标不合法/);
});

test('shellQuote 用单引号并转义内部单引号', () => {
  assert.equal(shellQuote('abc'), "'abc'");
  assert.equal(shellQuote("it's"), "'it'\\''s'");
  assert.equal(shellQuote('a b'), "'a b'");
});

// ===== 假 adb =====

/** 假 adb 会把这行 XML 当作控件树输出 */
const SAMPLE_XML = [
  '<?xml version=\'1.0\' encoding=\'UTF-8\' standalone=\'yes\' ?>',
  '<hierarchy rotation="0">',
  '<node index="0" text="Setting" resource-id="com.demo:id/title" class="android.widget.TextView" package="com.demo" content-desc="" clickable="true" enabled="true" checked="false" selected="false" focused="false" bounds="[40,100][200,160]" />',
  '<node index="1" text="Sub Item" resource-id="com.demo:id/sub" class="android.widget.TextView" package="com.demo" content-desc="subtitle" clickable="false" enabled="true" checked="false" selected="false" focused="false" bounds="[40,200][400,260]" />',
  '<node index="2" text="Dup" resource-id="com.demo:id/dup-a" class="android.widget.TextView" package="com.demo" content-desc="" clickable="true" enabled="true" checked="false" selected="false" focused="false" bounds="[0,300][100,340]" />',
  '<node index="3" text="Dup" resource-id="com.demo:id/dup-b" class="android.widget.TextView" package="com.demo" content-desc="" clickable="true" enabled="true" checked="false" selected="false" focused="false" bounds="[0,400][100,440]" />',
  '</hierarchy>',
  '',
].join('\n');

/**
 * 生成只认特定参数的假 adb。
 * `dumpMessage` 用来模拟 `null root node` 这类可重试失败。
 */
function writeFakeAdb(dir, xml, dumpMessage = 'UI hierchary dumped to: /sdcard/cwz_ui.xml') {
  const xmlPath = path.join(dir, 'ui-tree.xml');
  fs.writeFileSync(xmlPath, xml, 'utf8');
  const callsPath = path.join(dir, 'calls.log');
  fs.writeFileSync(callsPath, '', 'utf8');

  if (!isWin) {
    const script = [
      '#!/bin/sh',
      `echo "$*" >> "${callsPath}"`,
      'case "$*" in',
      `*"devices -l"*) echo "List of devices attached"; echo "${SERIAL}          device product:sdk model:sdk transport_id:1"; exit 0 ;;`,
      '*"wm size"*) echo "Physical size: 1080x2340"; exit 0 ;;',
      '*"dumpsys input"*) echo "  SurfaceOrientation: 0"; exit 0 ;;',
      '*"uiautomator dump"*) echo "' + dumpMessage + '"; exit 0 ;;',
      '*"cwz_ui.xml"*) cat "' + xmlPath + '"; exit 0 ;;',
      '*"logcat -c"*) exit 0 ;;',
      '*"logcat"*) echo "01-01 00:00:00.000 I/TAG( 1): hello"; echo "01-01 00:00:00.001 W/OTHER( 2): world"; exit 0 ;;',
      'esac',
      'echo OK',
      'exit 0',
    ].join('\n');
    const file = path.join(dir, 'adb');
    fs.writeFileSync(file, `${script}\n`, 'utf8');
    fs.chmodSync(file, 0o755);
    return file;
  }

  const lines = [
    '@echo off',
    `echo %* >> "${callsPath}"`,
    'echo %* | findstr /C:"devices -l" >nul',
    'if not errorlevel 1 goto DEV',
    'echo %* | findstr /C:"wm size" >nul',
    'if not errorlevel 1 goto SIZE',
    'echo %* | findstr /C:"dumpsys input" >nul',
    'if not errorlevel 1 goto ROT',
    'echo %* | findstr /C:"uiautomator dump" >nul',
    'if not errorlevel 1 goto DUMP',
    'echo %* | findstr /C:"cwz_ui.xml" >nul',
    'if not errorlevel 1 goto CAT',
    'echo %* | findstr /C:"logcat -c" >nul',
    'if not errorlevel 1 goto OK',
    'echo %* | findstr /C:"logcat" >nul',
    'if not errorlevel 1 goto LOG',
    'echo OK',
    'exit /b 0',
    ':DEV',
    'echo List of devices attached',
    `echo ${SERIAL}          device product:sdk model:sdk transport_id:1`,
    'exit /b 0',
    ':SIZE',
    'echo Physical size: 1080x2340',
    'exit /b 0',
    ':ROT',
    'echo   SurfaceOrientation: 0',
    'exit /b 0',
    ':DUMP',
    `echo ${dumpMessage}`,
    'exit /b 0',
    ':CAT',
    `type "${xmlPath}"`,
    'exit /b 0',
    ':LOG',
    'echo 01-01 00:00:00.000 I/TAG( 1): hello',
    'echo 01-01 00:00:00.001 W/OTHER( 2): world',
    'exit /b 0',
    ':OK',
    'exit /b 0',
  ];
  const file = path.join(dir, 'adb.bat');
  fs.writeFileSync(file, `${lines.join('\r\n')}\r\n`, 'utf8');
  return file;
}

function makeConfig(dir, adb) {
  return {
    adb,
    aapt: path.join(dir, 'aapt.exe'),
    emulator: path.join(dir, 'emulator.exe'),
    sdkRoot: dir,
    sdkmanager: null,
    java: null,
    javaHome: null,
    avdHome: path.join(dir, 'avd'),
    defaultAvd: 'mvp_test',
    defaultSerial: SERIAL,
    adbKeyboardPackage: 'com.android.adbkeyboard',
    adbKeyboardIme: 'com.android.adbkeyboard/.AdbIME',
    minFreeBytes: 0,
  };
}

/** 建临时工作目录 + 假 adb 的组合 */
function setup(xml = SAMPLE_XML, dumpMessage) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'testbay-ui-'));
  setStateDir(dir);
  const adb = writeFakeAdb(dir, xml, dumpMessage);
  const config = makeConfig(dir, adb);
  const calls = () => fs.readFileSync(path.join(dir, 'calls.log'), 'utf8');
  return { dir, config, calls };
}

// ===== ui_dump =====

test('uiDump 返回全部节点与屏幕信息', async () => {
  const { config } = setup();
  const result = await uiDump(config, {});
  assert.equal(result.serial, SERIAL);
  assert.deepEqual(result.screen, { width: 1080, height: 2340, rotation: 0 });
  assert.equal(result.count, 4);
  assert.equal(result.nodes[0].text, 'Setting');
  assert.equal(result.nodes[0].clickable, true);
  assert.equal(result.nodes[1].content_desc, 'subtitle');
  setStateDir(null);
});

test('uiDump 支持 text / id / desc / query 筛选', async () => {
  const { config } = setup();
  assert.equal((await uiDump(config, { text: 'Sub' })).count, 1);
  assert.equal((await uiDump(config, { id: 'dup-' })).count, 2);
  assert.equal((await uiDump(config, { desc: 'subtitle' })).count, 1);
  assert.equal((await uiDump(config, { query: 'com.demo:id/title' })).count, 1);
  assert.equal((await uiDump(config, { query: 'nope' })).count, 0);
  setStateDir(null);
});

test('uiDump 遇到 null root node 重试一次后仍失败要报错', async () => {
  const { config } = setup(SAMPLE_XML, 'ERROR: could not get idle state, null root node');
  await assert.rejects(
    () => uiDump(config, {}),
    (error) => {
      assert.equal(error.code, 'E_DEVICE_NOT_READY');
      return true;
    },
  );
  setStateDir(null);
});

test('uiDump 遇到非控件树内容要明确报错', async () => {
  const { config } = setup('not xml at all', 'UI hierchary dumped to: /sdcard/cwz_ui.xml');
  await assert.rejects(
    () => uiDump(config, {}),
    (error) => {
      assert.equal(error.code, 'E_UI_DUMP_INVALID');
      return true;
    },
  );
  setStateDir(null);
});

// ===== tap =====

test('tap 按坐标点击', async () => {
  const { config, calls } = setup();
  const result = await tap(config, { x: 540, y: 1200 });
  assert.deepEqual({ x: result.x, y: result.y }, { x: 540, y: 1200 });
  assert.equal(result.node, null);
  assert.match(calls(), /input tap 540 1200/);
  setStateDir(null);
});

test('tap 按控件点击取 bounds 中心', async () => {
  const { config, calls } = setup();
  const result = await tap(config, { text: 'Setting' });
  // [40,100][200,160] → 中心 (120, 130)
  assert.deepEqual({ x: result.x, y: result.y }, { x: 120, y: 130 });
  assert.equal(result.node?.resource_id, 'com.demo:id/title');
  assert.match(calls(), /input tap 120 130/);
  setStateDir(null);
});

test('tap 命中多个不同控件时报歧义而不是瞎点', async () => {
  const { config } = setup();
  await assert.rejects(
    () => tap(config, { text: 'Dup' }),
    (error) => {
      assert.equal(error.code, 'E_UI_AMBIGUOUS');
      assert.equal(error.data?.matches?.length, 2);
      return true;
    },
  );
  setStateDir(null);
});

test('tap 找不到控件时报 E_UI_NOT_FOUND', async () => {
  const { config } = setup();
  await assert.rejects(
    () => tap(config, { id: 'not-exist' }),
    (error) => {
      assert.equal(error.code, 'E_UI_NOT_FOUND');
      return true;
    },
  );
  setStateDir(null);
});

test('tap 拒绝坐标与选择器混用', async () => {
  const { config } = setup();
  await assert.rejects(() => tap(config, { x: 1, y: 2, text: 'A' }), /不能混用/);
  await assert.rejects(() => tap(config, { x: 1 }), /同时提供/);
  await assert.rejects(() => tap(config, {}), /且仅提供一个/);
  await assert.rejects(() => tap(config, { text: 'A', id: 'B' }), /且仅提供一个/);
  setStateDir(null);
});

// ===== swipe =====

test('swipe 按 x1 y1 x2 y2 duration 顺序下发', async () => {
  const { config, calls } = setup();
  const result = await swipe(config, { from: '10,20', to: [30, 40], duration: 500 });
  assert.deepEqual(result.from, [10, 20]);
  assert.deepEqual(result.to, [30, 40]);
  assert.equal(result.duration, 500);
  assert.match(calls(), /input swipe 10 20 30 40 500/);
  setStateDir(null);
});

test('swipe 的 duration 缺省 300、负数报错', async () => {
  const { config, calls } = setup();
  await swipe(config, { from: '0,0', to: '1,1' });
  assert.match(calls(), /input swipe 0 0 1 1 300/);
  await assert.rejects(() => swipe(config, { from: '0,0', to: '1,1', duration: -1 }), /不能为负数/);
  setStateDir(null);
});

// ===== input_text =====

test('inputText 纯 ASCII 走 input text 并把空格转成 %s', async () => {
  const { config, calls } = setup();
  const result = await inputText(config, { text: 'hello world' });
  assert.equal(result.method, 'input');
  assert.equal(result.length, 11);
  assert.match(calls(), /input text 'hello%sworld'/);
  setStateDir(null);
});

test('inputText 提交时补一个回车键', async () => {
  const { config, calls } = setup();
  const result = await inputText(config, { text: 'abc', submit: true });
  assert.equal(result.submitted, true);
  assert.match(calls(), /input keyevent 66/);
  setStateDir(null);
});

test('inputText 中文在 ADBKeyboard 缺失时报 E_ENV_MISSING', async () => {
  const { config } = setup();
  await assert.rejects(
    () => inputText(config, { text: '你好' }),
    (error) => {
      assert.equal(error.code, 'E_ENV_MISSING');
      assert.match(error.message, /ADBKeyboard/);
      return true;
    },
  );
  setStateDir(null);
});

test('inputText 空文本报错', async () => {
  const { config } = setup();
  await assert.rejects(() => inputText(config, { text: '' }), /不能为空/);
  await assert.rejects(() => inputText(config, {}), /不能为空/);
  setStateDir(null);
});

// ===== keyevent =====

test('keyevent 解析别名与数字 keycode', async () => {
  const { config, calls } = setup();
  assert.equal((await keyevent(config, { key: 'back' })).keycode, 4);
  assert.equal((await keyevent(config, { key: 'APP_SWITCH' })).keycode, KEYCODES.app_switch);
  assert.equal((await keyevent(config, { key: '187' })).keycode, 187);
  assert.match(calls(), /input keyevent 4/);
  assert.match(calls(), /input keyevent 187/);
  setStateDir(null);
});

test('keyevent 未知按键名报错并给出可用清单', async () => {
  const { config } = setup();
  await assert.rejects(
    () => keyevent(config, { key: 'nope' }),
    (error) => {
      assert.equal(error.code, 'E_UNKNOWN');
      assert.match(error.hint ?? '', /back/);
      return true;
    },
  );
  await assert.rejects(() => keyevent(config, { key: '' }), /不能为空/);
  setStateDir(null);
});

// ===== logcat =====

test('logcat 按行数读取并带回 tag 过滤参数', async () => {
  const { config, calls } = setup();
  const result = await logcat(config, { lines: 5, filter: 'TAG' });
  assert.equal(result.filter, 'TAG');
  assert.equal(result.cleared, false);
  assert.ok(result.count >= 2);
  assert.ok(result.lines.some((line) => line.includes('hello')));
  assert.match(calls(), /logcat -d -t 5 -s TAG/);
  setStateDir(null);
});

test('logcat 传 clear 时先清空缓冲', async () => {
  const { config, calls } = setup();
  const result = await logcat(config, { clear: true });
  assert.equal(result.cleared, true);
  assert.match(calls(), /logcat -c/);
  setStateDir(null);
});

test('logcat 行数非法时回落到 200', async () => {
  const { config, calls } = setup();
  await logcat(config, { lines: 0 });
  assert.match(calls(), /logcat -d -t 200/);
  setStateDir(null);
});
