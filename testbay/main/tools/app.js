/**
 * 应用启动。
 *
 * 两条路径（对齐 Python `ops.app_launch`）：
 *   - 给了 activity：`am start -W -n <component>`，能拿到启动耗时
 *   - 没给 activity：`monkey -p <pkg> -c LAUNCHER 1`，等价「点桌面图标」
 */

import { TestBayError } from '../core/errors.js';
import { adbWrite, resolveSerial, tailText } from '../core/adb.js';

/**
 * 拼 Android component 名。
 * `com.demo` + `.MainActivity` → `com.demo/.MainActivity`
 * `com.demo` + `MainActivity`  → `com.demo/.MainActivity`（不带点也补成相对形式）
 * 已经含 `/` 的原样返回。
 * @param {string} pkg
 * @param {string} activity
 */
export function buildComponent(pkg, activity) {
  if (activity.includes('/')) return activity;
  if (activity.startsWith('.')) return `${pkg}/${activity}`;
  if (!activity.includes('.')) return `${pkg}/.${activity}`;
  return `${pkg}/${activity}`;
}

/**
 * `cwz_app_launch`：启动应用。
 * @param {any} config
 * @param {{package: string, activity?: string | null, serial?: string | null}} options
 */
export async function appLaunch(config, options = {}) {
  const { package: pkg, activity = null, serial = null } = options;
  if (!pkg || typeof pkg !== 'string') {
    throw new TestBayError('E_UNKNOWN', '包名为空');
  }
  const target = await resolveSerial(config, serial);

  if (activity) {
    const component = buildComponent(pkg, activity);
    const result = await adbWrite(config, target, ['shell', 'am', 'start', '-W', '-n', component], { timeout: 60 });
    const output = `${result.stdout}${result.stderr}`;
    if (result.code !== 0 || output.includes('Error')) {
      throw new TestBayError('E_UNKNOWN', `启动失败: ${tailText(result)}`);
    }
    return { serial: target, package: pkg, activity: component, launched: true };
  }

  const result = await adbWrite(
    config,
    target,
    ['shell', 'monkey', '-p', pkg, '-c', 'android.intent.category.LAUNCHER', '1'],
    { timeout: 60 },
  );
  const output = `${result.stdout}${result.stderr}`;
  if (result.code !== 0 || !output.includes('Events injected: 1')) {
    throw new TestBayError('E_UNKNOWN', `启动失败: ${tailText(result)}`);
  }
  return { serial: target, package: pkg, launched: true };
}
