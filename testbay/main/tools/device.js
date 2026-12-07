/**
 * 设备相关工具（批 A 只含列表；启停见批 B）。
 */

import fs from 'node:fs';
import path from 'node:path';

import { getAvdName, listDevices, listLocks } from '../core/adb.js';
import { safeSegment, stateDir } from '../core/state.js';
import { listAvds } from './env.js';

/** 设备归属记录路径（Python `_owned_path`） */
export function ownedPath(serial) {
  return path.join(stateDir(), 'devices', `${safeSegment(serial)}.json`);
}

/** 读归属记录；损坏时返回 null */
export function readOwned(serial) {
  try {
    return JSON.parse(fs.readFileSync(ownedPath(serial), 'utf8'));
  } catch {
    return null;
  }
}

/** 解析设备所属 AVD；adb 查不到时用归属记录兜底（防 adb 重启后丢失） */
export async function avdNameForDevice(config, serial) {
  const name = await getAvdName(config, serial);
  if (name && name.toLowerCase() !== 'unknown') return name;
  const owned = readOwned(serial);
  if (owned && owned.avd) return String(owned.avd);
  return null;
}

/**
 * `cwz_device_list`：AVD 列表 + 在线设备 + 写锁。
 */
export async function deviceList(config) {
  const avds = await listAvds(config);
  const devices = await listDevices(config);
  for (const item of devices) {
    item.avd = await avdNameForDevice(config, item.serial);
  }
  return { avds, devices, locks: listLocks() };
}
