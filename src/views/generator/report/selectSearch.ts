import type { ReportSelectOption } from "./types";

const NOISE_PATTERN = /[^\p{L}\p{N}]+/gu;

function normalizeText(value: unknown): string {
  return String(value ?? "").toLowerCase();
}

function compactText(value: string): string {
  return value.replace(NOISE_PATTERN, "");
}

function subsequenceBonus(haystack: string, needle: string): number | null {
  if (!needle) return null;
  let pos = 0;
  let first = -1;
  let last = -1;
  let consecutive = 0;
  let maxConsecutive = 0;
  let lastMatch = -2;

  for (let i = 0; i < haystack.length && pos < needle.length; i++) {
    if (haystack[i] === needle[pos]) {
      if (first === -1) first = i;
      last = i;
      consecutive = i === lastMatch + 1 ? consecutive + 1 : 1;
      if (consecutive > maxConsecutive) maxConsecutive = consecutive;
      lastMatch = i;
      pos++;
    }
  }

  if (pos < needle.length) return null;
  const span = last - first + 1;
  const tightness = Math.round((needle.length / span) * 400);
  const positionBonus = Math.max(0, 200 - first * 2);
  const runBonus = Math.min(300, maxConsecutive * 40);
  return tightness + positionBonus + runBonus;
}

type TokenMatch = {
  kind: "literal" | "compact" | "subsequence";
  bonus: number;
};

function matchToken(
  token: string,
  tokenCompact: string,
  labelLower: string,
  valueLower: string,
  labelCompact: string,
  valueCompact: string,
): TokenMatch | null {
  const labelIdx = labelLower.indexOf(token);
  if (labelIdx >= 0) {
    return { kind: "literal", bonus: 40 - Math.min(30, labelIdx) };
  }
  const valueIdx = valueLower.indexOf(token);
  if (valueIdx >= 0) {
    return { kind: "literal", bonus: 25 - Math.min(20, valueIdx) };
  }
  if (tokenCompact) {
    const labelCompactIdx = labelCompact.indexOf(tokenCompact);
    if (labelCompactIdx >= 0) {
      return { kind: "compact", bonus: 20 - Math.min(18, labelCompactIdx) };
    }
    const valueCompactIdx = valueCompact.indexOf(tokenCompact);
    if (valueCompactIdx >= 0) {
      return { kind: "compact", bonus: 12 - Math.min(10, valueCompactIdx) };
    }
    const labelSub = subsequenceBonus(labelCompact, tokenCompact);
    if (labelSub !== null) {
      return { kind: "subsequence", bonus: Math.round(labelSub * 0.25) };
    }
    const valueSub = subsequenceBonus(valueCompact, tokenCompact);
    if (valueSub !== null) {
      return { kind: "subsequence", bonus: Math.round(valueSub * 0.15) };
    }
  }
  return null;
}

/**
 * 计算候选项与输入搜索词的相关度分值，不匹配时返回 null。
 * 优先级：精确匹配 > 前缀匹配 > 连续子串 > 多词全命中 > 子序列模糊匹配。
 */
export function scoreReportSelectOption(option: ReportSelectOption, rawQuery: string): number | null {
  const query = normalizeText(rawQuery).trim();
  if (!query) return 0;

  const tokens = query.split(/\s+/).filter(Boolean);
  const queryCompact = compactText(query);
  const labelLower = normalizeText(option.label);
  const valueLower = normalizeText(option.value);
  const labelCompact = compactText(labelLower);
  const valueCompact = compactText(valueLower);

  // 1. 精确匹配（6000-6300）
  if (labelLower === query) return 6300;
  if (valueLower === query) return 6200;
  if (tokens.length === 1 && queryCompact) {
    if (labelCompact === queryCompact) return 6100;
    if (valueCompact === queryCompact) return 6000;
  }

  // 2. 前缀匹配（4951-5300）
  const lengthPenalty = (text: string, target: string) =>
    Math.min(49, Math.max(0, text.length - target.length));
  if (labelLower.startsWith(query)) return 5300 - lengthPenalty(labelLower, query);
  if (valueLower.startsWith(query)) return 5200 - lengthPenalty(valueLower, query);
  if (tokens.length === 1 && queryCompact) {
    if (labelCompact.startsWith(queryCompact)) return 5100 - lengthPenalty(labelCompact, queryCompact);
    if (valueCompact.startsWith(queryCompact)) return 5000 - lengthPenalty(valueCompact, queryCompact);
  }

  // 3. 连续子串匹配（3951-4300）
  const posPenalty = (idx: number) => Math.min(49, idx);
  const labelIdx = labelLower.indexOf(query);
  if (labelIdx >= 0) return 4300 - posPenalty(labelIdx);
  const valueIdx = valueLower.indexOf(query);
  if (valueIdx >= 0) return 4200 - posPenalty(valueIdx);
  if (tokens.length === 1 && queryCompact) {
    const labelCompactIdx = labelCompact.indexOf(queryCompact);
    if (labelCompactIdx >= 0) return 4100 - posPenalty(labelCompactIdx);
    const valueCompactIdx = valueCompact.indexOf(queryCompact);
    if (valueCompactIdx >= 0) return 4000 - posPenalty(valueCompactIdx);
  }

  // 4. 空格分隔多关键词全命中（AND；3000-3400 / 含子序列 2200-2600）
  if (tokens.length > 1) {
    let hasSubsequence = false;
    let totalBonus = 0;
    for (const token of tokens) {
      const match = matchToken(
        token,
        compactText(token),
        labelLower,
        valueLower,
        labelCompact,
        valueCompact,
      );
      if (!match) return null;
      if (match.kind === "subsequence") hasSubsequence = true;
      totalBonus += match.bonus;
    }
    const avgBonus = Math.min(399, Math.round(totalBonus / tokens.length));
    return (hasSubsequence ? 2200 : 3000) + avgBonus;
  }

  // 5. 单关键词子序列模糊匹配（1000-1905）
  if (!queryCompact) return null;
  const labelSub = subsequenceBonus(labelCompact, queryCompact);
  if (labelSub !== null) return 1500 + Math.round(labelSub * 0.45);
  const valueSub = subsequenceBonus(valueCompact, queryCompact);
  if (valueSub !== null) return 1000 + Math.round(valueSub * 0.45);

  return null;
}

/**
 * 过滤并按相关度稳定排序候选项；空搜索词返回原顺序副本。
 */
export function filterReportSelectOptions(
  options: ReportSelectOption[],
  rawQuery: string,
): ReportSelectOption[] {
  if (!normalizeText(rawQuery).trim()) return options.slice();

  const matched: Array<{ option: ReportSelectOption; score: number; index: number }> = [];
  for (let index = 0; index < options.length; index++) {
    const option = options[index];
    const score = scoreReportSelectOption(option, rawQuery);
    if (score !== null) matched.push({ option, score, index });
  }

  matched.sort((a, b) => b.score - a.score || a.index - b.index);
  return matched.map((item) => item.option);
}
