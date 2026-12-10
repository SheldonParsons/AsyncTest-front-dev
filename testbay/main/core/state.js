/**
 * 状态目录与 JSON 文件读写。
 *
 * 对齐 Python 版 `core/config.py::state_dir()`：默认落在 `%LOCALAPPDATA%\cwz-testbay`，
 * 这样从 Python 版迁移过来的用户配置（config.json / devices / onboarding）可以直接复用。
 *
 * 本模块不依赖 electron，纯 Node 可直接单测；需要自定义目录时调 `setStateDir()`。
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/** @type {string | null} */
let stateDirOverride = null;

/**
 * 覆盖状态目录（测试或宿主注入 app.getPath('userData') 时使用）。
 * @param {string | null} dir
 */
export function setStateDir(dir) {
  stateDirOverride = dir ? path.resolve(dir) : null;
}

/** 状态目录：`%LOCALAPPDATA%\cwz-testbay`，与 Python 版一致 */
export function stateDir() {
  if (stateDirOverride) return stateDirOverride;
  const base = process.env.LOCALAPPDATA || process.env.TEMP || os.homedir();
  return path.join(base, 'cwz-testbay');
}

/**
 * 掌测舱自装 JRE 的落地目录。
 *
 * 放在状态目录而不是 SDK 目录：JRE 是「程序运行依赖」，用户换 SDK 目录时
 * 不该被逼着重新下一遍 40MB。
 */
export function jreDir() {
  return path.join(stateDir(), 'jre');
}

/**
 * 读 JSON；文件不存在或内容损坏时返回 fallback（与 Python 的静默回退一致）。
 * @param {string} filePath
 * @param {any} [fallback]
 */
export function readJson(filePath, fallback = {}) {
  try {
    const text = fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '');
    const data = JSON.parse(text);
    return data ?? fallback;
  } catch {
    return fallback;
  }
}

/**
 * 读 JSON，但语法错误会抛出（用于「配置必须合法」的场景，对齐 Python `_read_json`）。
 * @param {string} filePath
 */
export function readJsonStrict(filePath) {
  if (!fs.existsSync(filePath)) return {};
  const text = fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '');
  const data = JSON.parse(text);
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error(`配置必须是 JSON 对象: ${filePath}`);
  }
  return data;
}

/**
 * 原子写 JSON：先写 .tmp 再 rename，避免进程中途退出留下半截配置。
 * @param {string} filePath
 * @param {any} data
 */
export function writeJsonAtomic(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const temp = `${filePath}.tmp`;
  fs.writeFileSync(temp, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(temp, filePath);
}

/**
 * 文件名安全化：把非 [字母数字-_。] 的字符替换成下划线（对齐 Python 的推导式）。
 * @param {string} value
 */
export function safeSegment(value) {
  return String(value ?? '').replace(/[^A-Za-z0-9\-_.]/g, '_');
}

/** 删除文件，不存在时静默（对齐 `Path.unlink(missing_ok=True)`） */
export function removeFile(filePath) {
  try {
    fs.unlinkSync(filePath);
  } catch {
    /* 不存在或占用，忽略 */
  }
}
