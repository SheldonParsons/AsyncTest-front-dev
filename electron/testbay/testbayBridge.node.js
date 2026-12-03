/**
 * 掌测舱 MCP stdio 客户端（批 0）
 *
 * Electron Main 通过子进程 stdio JSON-RPC 调掌测舱 16 个 cwz_* 工具：
 *   - initialize 握手，tools/call 调用
 *   - id → Promise 映射，行分隔 JSON 响应
 *   - result.content[0].text 拆成 { ok, data, error }
 * 掌测舱本体零改动；stdout 只走 JSON-RPC，日志走 stderr。
 *
 * 不 import electron，便于在纯 Node 下做链路自测。
 */
import { spawn } from 'node:child_process';
import readline from 'node:readline';
import { resolveTestbayRuntime } from './testbayRuntime.node.js';

const INIT_TIMEOUT_MS = 10_000;
const CALL_TIMEOUT_MS = 300_000; // device_start 最长 180s，留足余量

/**
 * @param {{ appPath: string, isPackaged: boolean, resourcesPath?: string, logger?: (...args: any[]) => void }} opts
 */
export function createTestbayBridge(opts) {
  const runtime = resolveTestbayRuntime(opts);
  const log = typeof opts.logger === 'function' ? opts.logger : () => {};

  let child = null;
  let initialized = false;
  let nextId = 1;
  const pending = new Map(); // id -> { resolve, reject, timer }
  let lastError = null;
  const stderrTail = [];

  function rejectAll(reason) {
    for (const [id, entry] of pending.entries()) {
      clearTimeout(entry.timer);
      entry.reject(reason);
      pending.delete(id);
    }
  }

  function send(method, params, timeoutMs) {
    return new Promise((resolve, reject) => {
      if (!child || child.exitCode !== null || !child.stdin.writable) {
        reject(new Error('掌测舱 MCP 子进程不可用'));
        return;
      }
      const id = nextId++;
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`掌测舱 MCP 调用超时: ${method}`));
      }, timeoutMs);
      pending.set(id, { resolve, reject, timer });
      const line = JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n';
      child.stdin.write(line, (err) => {
        if (err && pending.has(id)) {
          clearTimeout(timer);
          pending.delete(id);
          reject(err);
        }
      });
    });
  }

  function onLine(line) {
    const text = line.trim();
    if (!text) return;
    let msg;
    try {
      msg = JSON.parse(text);
    } catch {
      log('[testbay] 忽略非 JSON 输出:', text.slice(0, 200));
      return;
    }
    if (typeof msg.id === 'undefined') return;
    const entry = pending.get(msg.id);
    if (!entry) return;
    clearTimeout(entry.timer);
    pending.delete(msg.id);
    if (msg.error) {
      entry.reject(new Error(msg.error.message || `JSON-RPC error ${msg.error.code}`));
      return;
    }
    entry.resolve(msg.result);
  }

  function ensureStarted() {
    if (child && child.exitCode === null) return;

    lastError = null;
    stderrTail.length = 0;
    log('[testbay] spawn', runtime.command, runtime.args.join(' '), 'cwd=', runtime.cwd);
    try {
      child = spawn(runtime.command, runtime.args, {
        cwd: runtime.cwd,
        stdio: ['pipe', 'pipe', 'pipe'],
        env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUNBUFFERED: '1' },
        windowsHide: true,
      });
    } catch (err) {
      lastError = err.message;
      throw new Error(`启动掌测舱 MCP 失败: ${err.message}`);
    }

    const rl = readline.createInterface({ input: child.stdout, crlfDelay: Infinity });
    rl.on('line', onLine);

    child.stderr.on('data', (chunk) => {
      const text = chunk.toString('utf8').trim();
      if (!text) return;
      stderrTail.push(text);
      if (stderrTail.length > 20) stderrTail.shift();
    });

    child.on('error', (err) => {
      lastError = err.message;
      initialized = false;
      child = null;
      rejectAll(new Error(`掌测舱 MCP 进程错误: ${err.message}`));
    });

    child.on('exit', (code, signal) => {
      initialized = false;
      child = null;
      if (code !== 0 && signal !== 'SIGTERM') {
        lastError = `进程退出 code=${code} signal=${signal || '-'}`;
        log('[testbay] exit', lastError, stderrTail.slice(-3).join(' | '));
      }
      rejectAll(new Error(lastError || '掌测舱 MCP 子进程已退出'));
    });
  }

  async function ensureInitialized() {
    ensureStarted();
    if (initialized) return;
    const result = await send('initialize', {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: { name: 'asynctest-desktop', version: '1.0.0' },
    }, INIT_TIMEOUT_MS);
    initialized = true;
    // 掌测舱对 notifications/* 不回包，发完即忘，保持 MCP 握手契约完整
    try {
      const line = JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n';
      child?.stdin.write(line);
    } catch { /* ignore */ }
    return result;
  }

  /**
   * 调用一个掌测舱工具
   * @returns {Promise<{ok: boolean, data: any, error: any}>}
   */
  async function call(name, args = {}) {
    if (typeof name !== 'string' || !name) {
      return { ok: false, data: null, error: { code: 'E_UNKNOWN', message: '缺少工具名' } };
    }
    try {
      await ensureInitialized();
      const result = await send('tools/call', { name, arguments: args || {} }, CALL_TIMEOUT_MS);
      const content = Array.isArray(result?.content) ? result.content : [];
      const text = content.find((c) => c && c.type === 'text')?.text;
      let payload;
      try {
        payload = text ? JSON.parse(text) : null;
      } catch {
        payload = { ok: false, data: null, error: { code: 'E_BAD_RESPONSE', message: '工具返回不是合法 JSON' } };
      }
      if (!payload || typeof payload !== 'object') {
        payload = { ok: false, data: null, error: { code: 'E_BAD_RESPONSE', message: '工具返回为空' } };
      }
      if (result?.isError && payload.ok !== false) {
        payload = { ...payload, ok: false, error: payload.error || { code: 'E_TOOL_ERROR', message: '工具执行失败' } };
      }
      return { ok: payload.ok === true, data: payload.data ?? null, error: payload.error ?? null };
    } catch (err) {
      lastError = err.message;
      return { ok: false, data: null, error: { code: 'E_BRIDGE', message: err.message } };
    }
  }

  function status() {
    return {
      running: !!child && child.exitCode === null,
      pid: child?.pid ?? null,
      initialized,
      mode: runtime.mode,
      command: runtime.command,
      args: runtime.args,
      cwd: runtime.cwd,
      targetExists: runtime.targetExists,
      pending: pending.size,
      lastError,
      stderrTail: stderrTail.slice(-5),
    };
  }

  function stop() {
    const proc = child;
    child = null;
    initialized = false;
    rejectAll(new Error('掌测舱 MCP 已停止'));
    if (proc && proc.exitCode === null) {
      try { proc.kill('SIGTERM'); } catch { /* ignore */ }
    }
    return { stopped: !!proc };
  }

  return { call, status, stop, runtime };
}
