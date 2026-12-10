/**
 * 文件传输：本地 ⇄ 设备。
 *
 * 与 Python `ops.file_push` / `ops.file_pull` 对齐：
 *   - 远程路径不能为空、不能以 `-` 开头（否则会被 adb 当成参数）
 *   - pull 的本地目标必须是文件路径，父目录自动创建
 *   - push 走写锁（会改动设备），pull 只是读，不加锁
 */

import fs from 'node:fs';
import path from 'node:path';

import { TestBayError } from '../core/errors.js';
import { adbRead, adbWrite, resolveSerial, tailText } from '../core/adb.js';

/** 远程路径校验：空或 `-` 开头都会被 adb 误解析成选项 */
function checkRemote(remote) {
  const value = typeof remote === 'string' ? remote.trim() : '';
  if (!value || value.startsWith('-')) {
    throw new TestBayError('E_UNKNOWN', `远程路径不合法: ${JSON.stringify(remote ?? '')}`);
  }
  return value;
}

/**
 * `cwz_file_push`：本地文件上传到设备。
 * @param {any} config
 * @param {{local: string, remote: string, serial?: string | null}} options
 */
export async function filePush(config, options = {}) {
  const { local, serial = null } = options;
  const remote = checkRemote(options.remote);

  const localPath = path.resolve(String(local ?? ''));
  let stat = null;
  try {
    stat = fs.statSync(localPath);
  } catch {
    stat = null;
  }
  if (!stat || !stat.isFile()) {
    throw new TestBayError('E_UNKNOWN', `本地文件不存在: ${localPath}`);
  }

  const target = await resolveSerial(config, serial);
  const result = await adbWrite(config, target, ['push', localPath, remote], { timeout: 300 });
  if (result.code !== 0) {
    throw new TestBayError('E_UNKNOWN', `上传失败: ${tailText(result)}`);
  }
  return {
    serial: target,
    direction: 'push',
    local: localPath,
    remote,
    bytes: stat.size,
  };
}

/**
 * `cwz_file_pull`：设备文件下载到本地。
 * @param {any} config
 * @param {{remote: string, local: string, serial?: string | null}} options
 */
export async function filePull(config, options = {}) {
  const { local, serial = null } = options;
  const remote = checkRemote(options.remote);

  const localPath = path.resolve(String(local ?? ''));
  let isDir = false;
  try {
    isDir = fs.statSync(localPath).isDirectory();
  } catch {
    isDir = false;
  }
  if (isDir) {
    throw new TestBayError('E_UNKNOWN', `本地目标必须是文件路径: ${localPath}`);
  }
  fs.mkdirSync(path.dirname(localPath), { recursive: true });

  const target = await resolveSerial(config, serial);
  const result = await adbRead(config, target, ['pull', remote, localPath], { timeout: 300 });

  let stat = null;
  try {
    stat = fs.statSync(localPath);
  } catch {
    stat = null;
  }
  if (result.code !== 0 || !stat || !stat.isFile()) {
    throw new TestBayError('E_UNKNOWN', `下载失败: ${tailText(result)}`);
  }
  return {
    serial: target,
    direction: 'pull',
    remote,
    local: localPath,
    bytes: stat.size,
  };
}
