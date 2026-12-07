// 共享的思维导图 Marker（图标）注册表：供渲染层、Electron 主进程与 Mind MCP 统一使用。

export const MIND_MARKER_GROUPS = [
  { key: 'level', label: '优先级', exclusive: true },
  { key: 'task', label: '任务', exclusive: true },
  { key: 'flag', label: '旗帜', exclusive: true },
  { key: 'star', label: '星星', exclusive: true },
  { key: 'user', label: '人像', exclusive: true },
  { key: 'other', label: '符号', exclusive: true },
];

const RAW_MARKERS = [
  // level (优先级 1~7)
  { groupKey: 'level', name: 'level1', label: '优先级 1（红）', semanticHint: 'P0/P1 最高优先级' },
  { groupKey: 'level', name: 'level2', label: '优先级 2（橙）', semanticHint: 'P1/P2 高优先级' },
  { groupKey: 'level', name: 'level3', label: '优先级 3（黄）', semanticHint: 'P2 中优先级' },
  { groupKey: 'level', name: 'level4', label: '优先级 4（绿）', semanticHint: 'P3 普通优先级' },
  { groupKey: 'level', name: 'level5', label: '优先级 5（蓝）', semanticHint: 'P4 低优先级' },
  { groupKey: 'level', name: 'level6', label: '优先级 6（紫）', semanticHint: 'P5 极低优先级' },
  { groupKey: 'level', name: 'level7', label: '优先级 7（灰）', semanticHint: '参考/最低优先级' },

  // task (任务进度)
  { groupKey: 'task', name: '15', label: '进度 15%', semanticHint: '刚启动 / 刚开始执行' },
  { groupKey: 'task', name: '40', label: '进度 40%', semanticHint: '进行中（约 40%）' },
  { groupKey: 'task', name: '50', label: '进度 50%', semanticHint: '进行中（一半）' },
  { groupKey: 'task', name: '65', label: '进度 65%', semanticHint: '进行中（大部完成）' },
  { groupKey: 'task', name: '90', label: '进度 90%', semanticHint: '接近完成 / 待收尾' },
  { groupKey: 'task', name: '100', label: '已完成（绿勾）', semanticHint: '已完成 / 测试通过（Pass）' },

  // flag (旗帜)
  { groupKey: 'flag', name: 'flag1', label: '红旗', semanticHint: '高风险 / 阻塞 / 重点关注' },
  { groupKey: 'flag', name: 'flag2', label: '橙旗', semanticHint: '提醒 / 预警' },
  { groupKey: 'flag', name: 'flag3', label: '黄旗', semanticHint: '待观察 / 注意事项' },
  { groupKey: 'flag', name: 'flag4', label: '绿旗', semanticHint: '安全 / 正常 / 里程碑' },
  { groupKey: 'flag', name: 'flag5', label: '蓝旗', semanticHint: '信息标记 / 分组标识' },
  { groupKey: 'flag', name: 'flag6', label: '紫旗', semanticHint: '特殊标记' },
  { groupKey: 'flag', name: 'flag7', label: '灰旗', semanticHint: '次要标记 / 已归档' },

  // star (星星)
  { groupKey: 'star', name: 'star1', label: '红星', semanticHint: '核心重点' },
  { groupKey: 'star', name: 'star2', label: '橙星', semanticHint: '次重点' },
  { groupKey: 'star', name: 'star3', label: '黄星', semanticHint: '亮点 / 推荐' },
  { groupKey: 'star', name: 'star4', label: '绿星', semanticHint: '良好 / 达标' },
  { groupKey: 'star', name: 'star5', label: '蓝星', semanticHint: '收藏 / 关注' },
  { groupKey: 'star', name: 'star6', label: '紫星', semanticHint: '专项特性' },
  { groupKey: 'star', name: 'star7', label: '灰星', semanticHint: '一般' },

  // user (人像)
  { groupKey: 'user', name: 'user1', label: '人员 1（红）', semanticHint: '责任人 / 角色 1' },
  { groupKey: 'user', name: 'user2', label: '人员 2（橙）', semanticHint: '责任人 / 角色 2' },
  { groupKey: 'user', name: 'user3', label: '人员 3（黄）', semanticHint: '责任人 / 角色 3' },
  { groupKey: 'user', name: 'user4', label: '人员 4（绿）', semanticHint: '责任人 / 角色 4' },
  { groupKey: 'user', name: 'user5', label: '人员 5（蓝）', semanticHint: '责任人 / 角色 5' },
  { groupKey: 'user', name: 'user6', label: '人员 6（紫）', semanticHint: '责任人 / 角色 6' },
  { groupKey: 'user', name: 'user7', label: '人员 7（灰）', semanticHint: '责任人 / 角色 7' },

  // other (符号)
  { groupKey: 'other', name: 'call', label: '电话', semanticHint: '需沟通 / 联系确认' },
  { groupKey: 'other', name: 'error', label: '感叹号（红）', semanticHint: '错误 / 失败（Fail）/ 阻塞缺陷' },
  { groupKey: 'other', name: 'exit', label: '退出/停止', semanticHint: '终止 / 不执行 / 退出条件' },
  { groupKey: 'other', name: 'game', label: '游戏手柄', semanticHint: '交互 / 体验相关' },
  { groupKey: 'other', name: 'heart', label: '红心', semanticHint: '核心体验 / 喜爱' },
  { groupKey: 'other', name: 'ignore', label: '禁止/忽略', semanticHint: '跳过 / 忽略 / 本期不做' },
  { groupKey: 'other', name: 'lightbulb', label: '灯泡', semanticHint: '想法 / 优化建议 / 提示' },
  { groupKey: 'other', name: 'music', label: '音符', semanticHint: '音视频 / 媒体相关' },
  { groupKey: 'other', name: 'pen', label: '铅笔', semanticHint: '待补充 / 编写中' },
  { groupKey: 'other', name: 'plane', label: '飞机', semanticHint: '发布 / 上线 / 外部流转' },
  { groupKey: 'other', name: 'question', label: '问号（蓝）', semanticHint: '疑问 / 待评审确认' },
  { groupKey: 'other', name: 'tag', label: '标签', semanticHint: '分类标记' },
  { groupKey: 'other', name: 'thumbs-down', label: '踩（不通过）', semanticHint: '反对 / 测试不通过 / 需驳回' },
  { groupKey: 'other', name: 'thumbs-up', label: '赞（认可）', semanticHint: '赞同 / 评审通过' },
  { groupKey: 'other', name: 'time', label: '沙漏', semanticHint: '等待 / 延期 / 耗时关注' },
  { groupKey: 'other', name: 'zap', label: '闪电', semanticHint: '性能 / 高并发 / 紧急' },
];

const GROUP_LABEL_MAP = new Map(MIND_MARKER_GROUPS.map((g) => [g.key, g.label]));

export const MIND_MARKER_CATALOG = RAW_MARKERS.map((item) => ({
  key: `${item.groupKey}:${item.name}`,
  groupKey: item.groupKey,
  groupLabel: GROUP_LABEL_MAP.get(item.groupKey) || item.groupKey,
  name: item.name,
  label: item.label,
  semanticHint: item.semanticHint,
}));

export const MIND_MARKER_MAP = new Map(MIND_MARKER_CATALOG.map((item) => [item.key, item]));

export const MIND_MARKER_GROUPED_CATALOG = MIND_MARKER_GROUPS.map((group) => ({
  key: group.key,
  label: group.label,
  exclusive: group.exclusive,
  items: MIND_MARKER_CATALOG.filter((item) => item.groupKey === group.key).map(({ key, name, label, semanticHint }) => ({
    key,
    name,
    label,
    semanticHint,
  })),
}));

export function getMindMarkerMeta(markerKey) {
  if (typeof markerKey !== 'string') return null;
  const trimmed = markerKey.trim();
  if (!trimmed) return null;
  return MIND_MARKER_MAP.get(trimmed) || null;
}

export function isValidMindMarkerKey(markerKey) {
  return !!getMindMarkerMeta(markerKey);
}

export function assertValidMindMarkerKey(markerKey) {
  const meta = getMindMarkerMeta(markerKey);
  if (!meta) {
    const error = new Error(
      `Invalid marker key: ${JSON.stringify(markerKey)}. Call mind_get_mcp_capabilities to inspect all ${MIND_MARKER_CATALOG.length} supported marker keys (e.g. "level:level1", "task:100", "other:question", "other:error").`
    );
    error.code = 'INVALID_ARGUMENT';
    error.recoverable = true;
    error.retryAllowed = true;
    error.details = {
      invalidMarkerKey: markerKey ?? null,
      groups: MIND_MARKER_GROUPS.map((g) => g.key),
      examples: ['level:level1', 'task:100', 'other:question', 'other:error', 'flag:flag1'],
    };
    throw error;
  }
  return meta;
}

/**
 * Normalize marker keys with validation and desktop-consistent same-group exclusivity.
 * Later keys in the same group win (matching desktop upsertNodeMarker behavior).
 */
export function normalizeMindMarkerKeys(markerKeys, { strict = true, exclusiveByGroup = true } = {}) {
  if (!Array.isArray(markerKeys)) {
    if (strict) {
      const error = new Error('markers must be an array of valid marker keys');
      error.code = 'INVALID_ARGUMENT';
      throw error;
    }
    return [];
  }
  const result = [];
  for (const raw of markerKeys) {
    const key = typeof raw === 'string' ? raw.trim() : '';
    if (!key) continue;
    const meta = strict ? assertValidMindMarkerKey(key) : getMindMarkerMeta(key);
    if (!meta) continue;
    if (exclusiveByGroup) {
      for (let i = result.length - 1; i >= 0; i -= 1) {
        if (getMindMarkerMeta(result[i])?.groupKey === meta.groupKey) {
          result.splice(i, 1);
        }
      }
    } else if (result.includes(meta.key)) {
      continue;
    }
    result.push(meta.key);
  }
  return result;
}

export function upsertMindMarkerKey(currentKeys, markerKey) {
  const meta = assertValidMindMarkerKey(markerKey);
  const existing = Array.isArray(currentKeys) ? currentKeys : [];
  const next = [];
  for (const raw of existing) {
    const key = typeof raw === 'string' ? raw.trim() : '';
    if (!key) continue;
    const itemMeta = getMindMarkerMeta(key);
    if (itemMeta && itemMeta.groupKey === meta.groupKey) continue;
    if (!next.includes(key)) next.push(key);
  }
  next.push(meta.key);
  return next;
}
