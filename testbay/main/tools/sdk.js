/**
 * SDK 目录工具。
 *
 * `cwz_sdk_dir` 只是把用户选的目录写进配置并让上层重读，能力等价于 Python
 * `core/config.py::save_sdk_root`。
 */

import { saveSdkRoot } from '../core/config.js';
import { TestBayError } from '../core/errors.js';

/**
 * @param {{path?: string}} args
 * @returns {Promise<{sdk_root: string}>}
 */
export async function sdkDir(args = {}) {
  const target = typeof args.path === 'string' ? args.path.trim() : '';
  if (!target) {
    throw new TestBayError('E_SDK_DIR_INVALID', '未提供 SDK 目录路径', '点「更换」选择 Android SDK 根目录');
  }
  const saved = saveSdkRoot(target);
  return { sdk_root: saved };
}
