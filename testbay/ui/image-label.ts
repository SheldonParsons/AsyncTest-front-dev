/**
 * 镜像与版本号的显示口径（UI 共用一份，别在各组件里各写一遍）。
 *
 * 为什么要这张表：`system-images;android-33;...` 里的 33 是 **API level**，
 * 不是市场版 Android 版本号。直接显示「Android 33」会让人以为存在 Android 33
 * —— 实际 Android 33 就是 Android 13。对外的每一处展示都要把版本名说清楚，
 * API 号只作为括注出现。
 */

/** API level → 市场版版本名（只列 SDK 仓库里还拿得到的） */
const ANDROID_VERSIONS: Record<number, string> = {
  21: '5.0',
  22: '5.1',
  23: '6.0',
  24: '7.0',
  25: '7.1',
  26: '8.0',
  27: '8.1',
  28: '9',
  29: '10',
  30: '11',
  31: '12',
  32: '12L',
  33: '13',
  34: '14',
  35: '15',
  36: '16',
};

/**
 * API level → 版本名（`35` → `15`）。
 * 表里没有的返回 null —— 宁可只说 API 号，也不要瞎猜版本名。
 */
export function androidVersion(api: number | string | null | undefined): string | null {
  const n = Number(api);
  if (!Number.isFinite(n)) return null;
  // android-36.1 这类小版本号按整数段取（36.1 → 16）
  return ANDROID_VERSIONS[Math.floor(n)] ?? null;
}

/** 短标签：`Android 15`；表里没有时退化成 `API 37` */
export function apiShort(api: number | string | null | undefined): string {
  const version = androidVersion(api);
  if (version) return `Android ${version}`;
  const n = Number(api);
  return Number.isFinite(n) ? `API ${n}` : '未知版本';
}

/** 完整标签：`Android 15 · API 35`；未知版本名时只给 `API 37` */
export function apiLabel(api: number | string | null | undefined): string {
  const version = androidVersion(api);
  const n = Number(api);
  if (!Number.isFinite(n)) return '未知版本';
  return version ? `Android ${version} · API ${n}` : `API ${n}`;
}

/** 渠道中文名（与主进程 tagLabel 保持同一套说法） */
export function tagLabel(tag: string): string {
  switch (tag) {
    case 'google_apis_playstore':
      return 'Google Play 版';
    case 'google_apis':
      return 'Google APIs 版';
    case 'default':
      return 'AOSP 纯净版';
    case 'aosp_atd':
    case 'google_atd':
      return 'ATD 无界面测试版';
    default:
      return tag;
  }
}

/**
 * `android-33/google_apis_playstore/x86_64` → `Android 13 · Google Play 版 · x86_64`
 */
export function imageLabelOf(image: string): string {
  const [apiRaw = '', tag = '', abi = ''] = String(image).split('/');
  const api = apiRaw.replace(/^android-/, '');
  const parts = [apiShort(api), tagLabel(tag), abi].filter(Boolean);
  return parts.join(' · ');
}
