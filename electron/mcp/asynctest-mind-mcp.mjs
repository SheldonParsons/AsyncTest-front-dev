#!/usr/bin/env node
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { performance } from 'node:perf_hooks';
import {
  installProcessOutputSafety,
  isClosedProcessOutputError,
} from '../processOutputSafety.node.js';
import {
  ASYNCTEST_MIND_MCP_CAPABILITY_REVISION,
  ASYNCTEST_MIND_MCP_PROTOCOL_REVISION,
  ASYNCTEST_MIND_MCP_RESPONSE_PROFILE,
  ASYNCTEST_MIND_MCP_TIMEZONE,
  ASYNCTEST_MIND_MCP_UPDATED_AT,
  ASYNCTEST_MIND_MCP_VERSION,
  getAsyncTestMindMcpIdentity,
  normalizeMindMcpError,
} from './mindMcpProtocol.node.js';

export {
  ASYNCTEST_MIND_MCP_CAPABILITY_REVISION,
  ASYNCTEST_MIND_MCP_PROTOCOL_REVISION,
  ASYNCTEST_MIND_MCP_RESPONSE_PROFILE,
  ASYNCTEST_MIND_MCP_TIMEZONE,
  ASYNCTEST_MIND_MCP_UPDATED_AT,
  ASYNCTEST_MIND_MCP_VERSION,
};
export const ASYNCTEST_MIND_MCP_INSTRUCTIONS = [
  'Prefer outline -> subtree when needed -> one batched write -> save.',
  'Use mind_apply_node_operations for mixed edits (create, update text/note/metadata, delete_node, move_node, copy_subtree, markers, secrecy, titles), mind_create_nodes for large additions, and mind_delete_node for deleting a single node or branch (set deleteSubtree=true if the node has children). Never recreate a new file just to delete nodes.',
  'Write tools edit the open window and already return a compact changed summary.',
  'For disk file conversion use mind_convert_xmind_to_amind or mind_convert_amind_to_xmind with absolute sourceFilePath and outputFilePath. No document window or dialog is needed. Read the saved disk version, never autosave a dirty source. An open output document is protected even with overwrite=true.',
  'For a slow or uncertain file conversion, query mind_get_operation_status with outputFilePath (known before dispatch) or the returned operationId; never repeat an in-progress conversion. Report conversion warnings and do not confuse node counts or priority counts with business case counts.',
  'When a Mind window is already open, MCP operations run in the background without stealing foreground focus; only opening the very first Mind window brings it forward. Never call mind_manage_windows(action="focus_window") unless the user explicitly asks to bring AsyncTest Mind to the front.',
  'When multiple Mind windows are open, every write must pass the intended windowKey. Never infer a destructive target from window focus.',
  'Do not close an open document or rewrite its .amind file offline unless the user explicitly asks.',
  'Do not call diagnostic tools in the normal edit path unless a result requires investigation.',
  'If a write is slow, times out, or has an uncertain result, call mind_get_operation_status and follow agentAction; never repeat a write while inProgress=true.',
  'The first tool call establishes an Agent connection. Only active write calls lock their target Mind window.',
  'Call mind_end_agent_session when finishing; transport close and idle timeout also clean up stale sessions automatically.',
  'If MCP_CONTROL_REVOKED is returned, stop business calls. mind_get_control_status and mind_end_agent_session remain available. Reconnecting the MCP transport alone does not restore control.',
  'Understand restoration intent from ordinary language and conversation context, such as “重新连接思维导图”, “恢复 Agent 连接”, or “刚才我停了，现在接着改吧”. These are examples, not required keywords. Users do not need to know or type a tool name.',
  'When the user clearly asks to reconnect or resume Mind control, read mind_get_control_status. If control is revoked, call mind_request_control_restore yourself without asking for the same authorization again. A status question alone is not permission to restore.',
  'When approvalRequired=true or status=restore_requested, the request is waiting for desktop approval even if ok=false. Tell the user “请在思维导图右上角点击‘允许恢复’，然后回来告诉我继续”. Do not resend the request or tell the user to find a restore button before you have requested it.',
  'After the user says they approved, read mind_get_control_status and resume business calls only when controlEnabled=true. For an interrupted write, check mind_get_operation_status and wait while inProgress=true, then read the current document before continuing. Do not blindly replay the cancelled write.',
].join('\n');

const MIND_OPERATION_TYPES = [
  'update_text',
  'update_note',
  'update_metadata',
  'set_markers',
  'add_marker',
  'remove_marker',
  'set_root_secrecy',
  'create_node',
  'create_nodes',
  'delete_node',
  'move_node',
  'copy_subtree',
  'update_document_title',
  'update_board_title',
];

const MIND_NODE_SPEC_ITEM_SCHEMA = {
  type: 'object',
  description: 'Node definition for tree creation. Nested children may repeat this same structure.',
  properties: {
    text: { type: 'string', description: 'Node display text.' },
    note: { type: 'string', description: 'Optional plain-text note.' },
    markers: { type: 'array', items: { type: 'string' }, description: 'Optional marker keys.' },
    children: { type: 'array', items: { type: 'object' }, description: 'Optional nested child node specs with the same fields.' },
    secrecy: { type: ['object', 'null'], description: 'Optional secrecy object or null.' },
    metadata: { type: 'object', description: 'Optional extra node fields.' },
    index: { type: 'number', description: 'Optional insertion index.' },
    id: { type: 'string', description: 'Optional caller-supplied correlation id returned in idMap.' },
  },
  additionalProperties: true,
};

const MIND_OPERATION_ITEM_SCHEMA = {
  type: 'object',
  description: 'One atomic operation inside mind_apply_node_operations. Required fields depend on type: delete_node(nodeId, deleteSubtree?), update_text(nodeId, text), update_note(nodeId, note), update_metadata(nodeId, metadata), create_node(parentId, text, index?), create_nodes(parentId, nodes, maxNodes?), move_node(nodeId, newParentId, index?), copy_subtree(nodeId, newParentId, index?), set_markers(nodeId, markers), add_marker/remove_marker(nodeId, markerKey), set_root_secrecy(secrecy, nodeId?), update_document_title(title), update_board_title(title, boardId?).',
  properties: {
    type: {
      type: 'string',
      enum: MIND_OPERATION_TYPES,
      description: 'Operation kind. Use delete_node (with deleteSubtree=true when deleting a branch with children) to remove nodes.',
    },
    nodeId: { type: 'string', description: 'Target node id (required for update_text, update_note, update_metadata, delete_node, move_node, copy_subtree, set_markers, add_marker, remove_marker).' },
    parentId: { type: 'string', description: 'Parent node id (required for create_node and create_nodes).' },
    text: { type: 'string', description: 'Node text (for update_text and create_node).' },
    note: { type: 'string', description: 'Node plain-text note (for update_note).' },
    nodes: { type: 'array', items: MIND_NODE_SPEC_ITEM_SCHEMA, description: 'Nested node specs (for create_nodes).' },
    deleteSubtree: { type: 'boolean', description: 'For delete_node: must be true when the node has children; deletes the node and its entire subtree.' },
    newParentId: { type: 'string', description: 'Destination parent node id (for move_node and copy_subtree).' },
    index: { type: 'number', description: 'Optional zero-based insertion index (for create_node, move_node, copy_subtree).' },
    metadata: { type: 'object', description: 'Metadata patch object (for update_metadata).' },
    markers: { type: 'array', items: { type: 'string' }, description: 'Full marker key list (for set_markers).' },
    markerKey: { type: 'string', description: 'Single marker key (for add_marker and remove_marker).' },
    secrecy: { type: ['object', 'null'], description: 'Secrecy config or null (for set_root_secrecy).' },
    title: { type: 'string', description: 'New title (for update_document_title and update_board_title).' },
    boardId: { type: 'string', description: 'Optional board id; defaults to active board.' },
    maxNodes: { type: 'number', description: 'Optional safety limit for create_nodes (default 1000, max 5000).' },
  },
  required: ['type'],
  additionalProperties: true,
};

const TOOL_TIERS = {
  preferred: [
    'mind_list_windows',
    'mind_get_document_outline',
    'mind_get_subtree',
    'mind_search_nodes',
    'mind_create_nodes',
    'mind_delete_node',
    'mind_apply_node_operations',
    'mind_save_document',
    'mind_save_as_document',
  ],
  scenario: [
    'mind_read_file',
    'mind_manage_windows',
    'mind_create_document',
    'mind_import_file_subtree',
    'mind_convert_xmind_to_amind',
    'mind_convert_amind_to_xmind',
  ],
  diagnostic: [
    'mind_get_mcp_capabilities',
    'mind_get_diagnostics',
    'mind_get_operation_status',
  ],
  control: [
    'mind_get_control_status',
    'mind_end_agent_session',
    'mind_request_control_restore',
  ],
  compatibility: 'Legacy tools remain callable by cached conversations but are omitted from tools/list.',
};

export function getAsyncTestMindMcpCapabilities() {
  return {
    server: 'asynctest-mind',
    version: ASYNCTEST_MIND_MCP_VERSION,
    capabilityRevision: ASYNCTEST_MIND_MCP_CAPABILITY_REVISION,
    protocolRevision: ASYNCTEST_MIND_MCP_PROTOCOL_REVISION,
    updatedAt: ASYNCTEST_MIND_MCP_UPDATED_AT,
    timezone: ASYNCTEST_MIND_MCP_TIMEZONE,
    responseProfile: ASYNCTEST_MIND_MCP_RESPONSE_PROFILE,
    summary: 'AsyncTest Mind MCP 以已打开窗口内的一次批量事务为默认编辑路径，并默认返回精简响应。',
    breakingOrBehaviorChanges: [
      '编辑类工具默认只返回精简摘要。',
      'mind_create_nodes 默认不再返回 created[]；需要时请传 includeCreated=true。',
      'mind_apply_node_operations 默认不再返回 results[]；需要时请传 includeResults=true。',
      '读取类工具默认不返回备注、图片、metadata、样式和完整原始 JSON；需要时请显式传 include 参数或 mode=rawJson。',
      'MCP 写入使用单步撤销、revision 冲突保护、局部增量播放和用户停止锁。',
      '大批量写入会优先渲染首个新节点，再按帧渐进追加，让用户尽快看到反馈并感知节点增长。',
      'mind_get_operation_status 会返回进度、健康状态、Agent 下一步动作和是否允许重试。',
      '大型导入和批量事务在短暂无进度时保持运行状态，Agent 应查询状态并等待，只有硬超时才视为结果未知。',
      '长请求一旦发送，不会跨 socket、TCP 或文件桥自动重放。',
      'MCP 调用会自动建立连接；只有执行中的写操作锁定目标窗口，写操作结束后自动解除锁定。',
      '连接断开或连续 120 秒无调用时会自动结束会话；mind_end_agent_session 仍是推荐的主动结束方式。',
      '工具错误统一返回 { ok: false, error: { code, message, recoverable, retryAllowed, suggestedAction, details? } }。',
      'tools/list 仅公开核心、控制和诊断工具；旧工具名继续接受调用，用于兼容已缓存工具定义的会话。',
      '窗口和概要中的 nodeCount 仅统计从画板 roots 可达的节点；totalNodeCount 和 detachedNodeCount 用于诊断孤立记录。',
      '用户退出控制后，所有业务工具统一返回 MCP_CONTROL_REVOKED；恢复必须由 Agent 发起请求并由用户在 AsyncTest 中确认。',
      '用户可用自然语言要求重新连接或继续已暂停的思维导图操作；Agent 负责查询控制状态、申请恢复并引导桌面确认，无需用户输入工具名。',
      '对外公开 mind_get_control_status，暂停与等待恢复确认期间均可查询；允许恢复时同步解除因退出控制留下的窗口阻止标记。',
      '多窗口环境下写工具必须显式传入 windowKey；Agent 只锁定实际写入的窗口。',
      '新增两个磁盘文件转换工具：XMind 与 amind 双向转换；保留全部画板、备注、标记、折叠与内嵌图片，返回格式差异 warnings。',
      '文件转换默认禁止覆盖，拒绝覆盖已打开的目标；源文档的未保存编辑不参与转换。状态查询支持 operationId 或 outputFilePath。',
      'tools/list 公开 mind_delete_node，并完整声明 mind_apply_node_operations 的全部 14 种操作类型与字段（含 delete_node 与 deleteSubtree=true）。',
      'Mind 窗口已存在时，MCP 打开/新建文档、编辑与保存均在后台静默运行，不再抢占前台窗口焦点；仅首次新建 Mind 窗口时聚焦一次。',
      '优化后台窗口直提交、MCP 保存免去人为 1 秒等待以及事务重复拷贝，显著缩短写入与保存耗时。',
    ],
    recommendedUsage: [
      '读取精简树结构时，优先使用 mind_get_subtree 或 mind_get_document_outline。',
      '在已打开窗口中批量创建节点时，优先使用 mind_create_nodes。',
      '删除单个节点或整个分支时使用 mind_delete_node（有子节点需传 deleteSubtree=true）；需要批量删除或与增改移动合并为单步撤销时，使用 mind_apply_node_operations。',
      '需要把 .amind 或 .xmind 文件中的分支导入已打开窗口时，使用 mind_import_file_subtree。',
      '转换整份磁盘文件时使用 mind_convert_xmind_to_amind 或 mind_convert_amind_to_xmind；不需要先打开文件，也不要自行改后缀或解包重打包。',
      '编辑已打开且已有文件路径的文档后，使用 mind_save_document 保存。',
      '未保存窗口需要指定保存路径时，使用 mind_save_as_document。',
      '除非用户明确要求切到前台，否则不要调用 focus_window；Mind 窗口已打开时 MCP 会自动在后台完成操作。',
      '除非用户明确要求关闭窗口，否则不要关闭窗口后离线编辑 .amind 文件。',
      '收到 USER_STOPPED 后停止当前操作，不要重试被暂停的窗口；其他窗口不受影响。',
      '写调用结果未知或客户端超时时，先调用 mind_get_operation_status；状态为 working 时等待，failed 时遵循 retryAllowed 和 suggestedAction。',
      '完成当前用户任务时调用 mind_end_agent_session；异常断开和长时间空闲也会自动清理状态。',
      '用户说“重新连接思维导图”等明确恢复意图时，先查询 mind_get_control_status；revoked 时调用 mind_request_control_restore，restore_requested 时引导点击“允许恢复”，controlEnabled=true 后读取当前文档再继续。',
      '同时打开多个 Mind 窗口时，先使用 mind_list_windows 确认目标，再把明确的 windowKey 传给所有写工具。',
      '向用户报告节点数量时使用 nodeCount；只有排查数据问题时才使用 totalNodeCount 和 detachedNodeCount。',
    ],
    goldenPath: [
      'mind_get_document_outline',
      'mind_get_subtree (only when local detail is needed)',
      'mind_apply_node_operations, mind_create_nodes, or mind_delete_node',
      'mind_save_document or mind_save_as_document',
    ],
    supportedOperationTypes: MIND_OPERATION_TYPES,
    toolTiers: TOOL_TIERS,
    advertisedToolCount: 21,
    errorProtocol: {
      shape: '{ ok: false, error: { code, message, recoverable, retryAllowed, suggestedAction, details? } }',
      userStopped: 'USER_STOPPED only stops the current window operation.',
      controlRevoked: 'MCP_CONTROL_REVOKED blocks business calls. Control status, session cleanup, and user-authorized restoration requests remain available; desktop approval is required before resuming.',
    },
    compactResponseDefaults: {
      node: ['id', 'text', 'parentId', 'childIds', 'hasChildren'],
      outlineNode: ['id', 'text', 'childCount', 'children'],
      mutation: ['ok', 'windowKey', 'boardId', 'nodeId or changed ids', 'dirty'],
    },
    optionalIncludes: [
      'includeNotes',
      'includeImages',
      'includeMetadata',
      'includeNode',
      'includeCreated',
      'includeResults',
      'mode=rawJson',
    ],
  };
}

export function getAsyncTestMindAgentBriefing() {
  return {
    server: 'asynctest-mind',
    version: ASYNCTEST_MIND_MCP_VERSION,
    capabilityRevision: ASYNCTEST_MIND_MCP_CAPABILITY_REVISION,
    protocolRevision: ASYNCTEST_MIND_MCP_PROTOCOL_REVISION,
    purpose: 'Refresh an old Agent conversation with the current AsyncTest Mind editing contract.',
    goldenPath: [
      'Read mind_get_document_outline first.',
      'Use mind_get_subtree only when the target branch needs more context.',
      'Send one mind_apply_node_operations request for mixed edits, or mind_create_nodes for a large tree.',
      'Save with mind_save_document; use mind_save_as_document only for an unsaved window.',
    ],
    hardRules: [
      'Edit the open window. Never close it to rewrite .amind offline.',
      'Do not call capabilities, status, validation, or changed-summary tools in a normal edit path.',
      'Write responses already contain the compact decision summary.',
      'If USER_STOPPED is returned, stop the current operation and do not retry that paused window. Other windows remain available.',
      'Call mind_end_agent_session before finishing when possible; disconnect and idle timeout are automatic fallbacks.',
      'If MCP_CONTROL_REVOKED is returned, stop business calls. Natural-language requests to reconnect or resume Mind control authorize you to request restoration; users never need to type a tool name. Use mind_get_control_status, request restoration when revoked, and guide the user to click 允许恢复 in AsyncTest. Resume only after controlEnabled=true.',
      'When multiple Mind windows are open, call mind_list_windows and pass the intended windowKey to every write tool. Never choose a destructive target from focus alone.',
    ],
    toolTiers: TOOL_TIERS,
  };
}

function getEndpoint() {
  return getEndpoints()[0];
}

function getEndpoints() {
  if (process.platform === 'win32') {
    return [
      { type: 'pipe', path: '\\\\.\\pipe\\asynctest-mind-mcp' },
      { type: 'tcp', host: '127.0.0.1', port: 37651 },
    ];
  }
  const baseDir = process.platform === 'darwin' ? '/private/tmp' : os.tmpdir();
  return [
    { type: 'socket', path: path.join(baseDir, 'asynctest-mind-mcp.sock') },
    { type: 'tcp', host: '127.0.0.1', port: 37651 },
  ];
}

const tools = [
  {
    name: 'mind_get_mcp_capabilities',
    description: '[Diagnostic] Get version, behavior changes, and tool tiers. Call only after an MCP update or when an old conversation has stale assumptions; do not call in a normal edit flow.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    bridgeMethod: 'mind.capabilities',
  },
  {
    name: 'mind_get_diagnostics',
    description: '[Diagnostic] Read recent MCP timing traces. Use only to investigate a slow or failed call; normal edit flows should not call this tool.',
    inputSchema: {
      type: 'object',
      properties: {
        traceId: { type: 'string' },
        limit: { type: 'number', description: 'Recent trace count, default 20 and maximum 100.' },
      },
      additionalProperties: false,
    },
    bridgeMethod: 'mind.diagnostics',
  },
  {
    name: 'mind_get_agent_briefing',
    description: '[Diagnostic] Refresh an old conversation with the current golden path and hard rules. Call after an MCP update, not before normal edits.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    localHandler: getAsyncTestMindAgentBriefing,
  },
  {
    name: 'mind_get_control_status',
    description: '[Control] Read the application-wide Mind control state when the user asks to reconnect or says they approved restoration. Allowed while paused. If controlEnabled=true, continue from the current document; if revoked and the user authorized restoration, call mind_request_control_restore; if restore_requested, guide the user to click 允许恢复 in Mind. Do not call before every normal edit.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    bridgeMethod: 'mind.controlStatus',
  },
  {
    name: 'mind_end_agent_session',
    description: '[Recommended finalizer] Call before finishing the current user task. This closes the compact Agent 已连接 state; active write locks already end automatically. Transport close and idle timeout are fallbacks.',
    inputSchema: {
      type: 'object',
      properties: {
        reason: { type: 'string', description: 'Optional short completion reason.' },
      },
      additionalProperties: false,
    },
    bridgeMethod: 'mind.endAgentSession',
  },
  {
    name: 'mind_request_control_restore',
    description: '[Control] Request restoration when Mind control is revoked and the user clearly asks in ordinary language to reconnect or resume, for example “重新连接思维导图”, “恢复 Agent 连接”, or “刚才我停了，现在接着改吧”. Infer intent from context; do not require keywords, tool names, or another chat confirmation. This sends an approval request to Mind, not an immediate reconnection. When approvalRequired=true, tell the user to click 允许恢复 in the top-right of Mind and return to continue; check mind_get_control_status before resuming. Do not request restoration merely because a previous call was blocked or the user asked about status.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    bridgeMethod: 'mind.requestControlRestore',
  },
  {
    name: 'mind_get_operation_status',
    description: '[Recovery and progress] Inspect a visual write by windowKey or disk conversion by operationId/outputFilePath after a slow, timed-out, or uncertain call. For conversion, outputFilePath is known before dispatch, so use it when no response arrived. Returns progress, health, terminal result and warnings, and whether retry is safe. Do not repeat a write while inProgress=true. Status is retained in this desktop process; an unknown status requires checking the output file, never blind replay.',
    inputSchema: {
      type: 'object',
      properties: { windowKey: { type: 'string' }, operationId: { type: 'string' }, outputFilePath: { type: 'string', description: 'Absolute output path of the file conversion.' } },
      additionalProperties: false,
    },
    bridgeMethod: 'mind.operationStatus',
  },
  {
    name: 'mind_get_changed_summary',
    description: 'Diagnostic drill-down for a completed transaction. Write tools already return a compact changed summary, so call this only when transaction details are needed.',
    inputSchema: {
      type: 'object',
      properties: {
        transactionId: { type: 'string' },
        windowKey: { type: 'string', description: 'Omit when transactionId is provided.' },
      },
      additionalProperties: false,
    },
    bridgeMethod: 'mind.changedSummary',
  },
  {
    name: 'mind_get_app_status',
    description: '[Diagnostic] Check bridge availability. Normal document work should start with mind_list_windows instead.',
    inputSchema: {
      type: 'object',
      properties: {
        includeRuntimeState: { type: 'boolean', description: 'Default false. When true, asks each renderer for dirty/isSaving state.' },
      },
      additionalProperties: false,
    },
    bridgeMethod: 'mind.status',
  },
  {
    name: 'mind_get_recent_files',
    description: 'Get recently opened .amind files from AsyncTest.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    bridgeMethod: 'mind.recentFiles',
  },
  {
    name: 'mind_manage_windows',
    description: '[Scenario] Perform less frequent window actions through one entry point (app_status, recent_files, create_window, open_amind, open_xmind, focus_window, close_window, close_all_windows). Opening or creating a document focuses Mind only on the very first Mind window open; when a Mind window already exists it stays in the background without stealing focus. Never call focus_window, close_window, or close_all_windows unless the user explicitly asks.',
    inputSchema: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['app_status', 'recent_files', 'create_window', 'focus_window', 'close_window', 'close_all_windows', 'open_amind', 'open_xmind'],
        },
        windowKey: { type: 'string' },
        filePath: { type: 'string' },
        title: { type: 'string' },
        mode: { type: 'string', enum: ['save', 'discard', 'prompt'] },
        includeRuntimeState: { type: 'boolean' },
      },
      required: ['action'],
      additionalProperties: false,
    },
    bridgeMethodByAction: {
      app_status: 'mind.status',
      recent_files: 'mind.recentFiles',
      create_window: 'mind.createWindow',
      focus_window: 'mind.focusWindow',
      close_window: 'mind.closeWindow',
      close_all_windows: 'mind.closeAllWindows',
      open_amind: 'mind.openAmindFile',
      open_xmind: 'mind.openXmindFile',
    },
  },
  {
    name: 'mind_create_window',
    description: 'Create a new unsaved AsyncTest Mind window.',
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Optional document title.' },
      },
      additionalProperties: false,
    },
    bridgeMethod: 'mind.createWindow',
  },
  {
    name: 'mind_list_windows',
    description: '[Preferred] Start here when the target window is unknown. List open Mind windows compactly; request runtime state only when dirty/save state affects the decision.',
    inputSchema: {
      type: 'object',
      properties: {
        includeRuntimeState: { type: 'boolean', description: 'Default false. When true, asks each renderer for dirty/isSaving state.' },
      },
      additionalProperties: false,
    },
    bridgeMethod: 'mind.listWindows',
  },
  {
    name: 'mind_create_file',
    description: 'Low-level helper to create a .amind file through AsyncTest Mind internals. Prefer mind_create_document for agent workflows; never construct or zip .amind files yourself.',
    inputSchema: {
      type: 'object',
      properties: {
        filePath: { type: 'string' },
        title: { type: 'string' },
        rootText: { type: 'string' },
        children: { type: 'array', items: { type: 'object' } },
        rootMarkers: { type: 'array', items: { type: 'string' } },
        rootSecrecy: { type: 'object' },
        overwrite: { type: 'boolean' },
        openWindow: { type: 'boolean' },
      },
      required: ['filePath'],
      additionalProperties: false,
    },
    bridgeMethod: 'mind.createFile',
  },
  {
    name: 'mind_create_document',
    description: 'Create a Mind document using AsyncTest Mind internals. If filePath is provided, save it as .amind; if open=true (or filePath is omitted), open it in a Mind window (focusing only when opening the first Mind window; if a Mind window is already open, opens in the background without stealing focus). Use this instead of directly modifying .amind files.',
    inputSchema: {
      type: 'object',
      properties: {
        filePath: { type: 'string' },
        title: { type: 'string' },
        rootText: { type: 'string' },
        children: { type: 'array', items: MIND_NODE_SPEC_ITEM_SCHEMA, description: 'Optional nested child nodes under the root node.' },
        rootMarkers: { type: 'array', items: { type: 'string' } },
        rootSecrecy: { type: 'object' },
        overwrite: { type: 'boolean' },
        open: { type: 'boolean' },
      },
      additionalProperties: false,
    },
    bridgeMethod: 'mind.createDocument',
  },
  {
    name: 'mind_get_active_window',
    description: 'Get the currently focused AsyncTest Mind window, or the first open Mind window.',
    inputSchema: {
      type: 'object',
      properties: {
        includeRuntimeState: { type: 'boolean', description: 'Default false. When true, asks renderer for dirty/isSaving state.' },
      },
      additionalProperties: false,
    },
    bridgeMethod: 'mind.getActiveWindow',
  },
  {
    name: 'mind_get_document_outline',
    description: '[Preferred] First content read for an open document. Defaults to depth=1 and limit=80, and reports truncation; request only the relevant detailed subtree next.',
    inputSchema: {
      type: 'object',
      properties: {
        windowKey: { type: 'string' },
        depth: { type: 'number', description: 'Default 1. Increase only when the whole deeper outline is needed.' },
        limit: { type: 'number', description: 'Default 80 returned nodes. Increase explicitly only when needed.' },
      },
      additionalProperties: false,
    },
    bridgeMethod: 'mind.getDocumentOutline',
  },
  {
    name: 'mind_get_window_document',
    description: 'Get document metadata for an open Mind window.',
    inputSchema: {
      type: 'object',
      properties: { windowKey: { type: 'string' } },
      additionalProperties: false,
    },
    bridgeMethod: 'mind.getWindowDocument',
  },
  {
    name: 'mind_get_node',
    description: 'Read one node from an open Mind document.',
    inputSchema: {
      type: 'object',
      properties: {
        windowKey: { type: 'string' },
        nodeId: { type: 'string' },
        includeNotes: { type: 'boolean' },
        includeImages: { type: 'boolean' },
        includeMetadata: { type: 'boolean' },
      },
      required: ['nodeId'],
      additionalProperties: false,
    },
    bridgeMethod: 'mind.getNode',
  },
  {
    name: 'mind_get_nodes',
    description: 'Read multiple nodes from an open Mind document.',
    inputSchema: {
      type: 'object',
      properties: {
        windowKey: { type: 'string' },
        nodeIds: { type: 'array', items: { type: 'string' } },
        includeNotes: { type: 'boolean' },
        includeImages: { type: 'boolean' },
        includeMetadata: { type: 'boolean' },
      },
      required: ['nodeIds'],
      additionalProperties: false,
    },
    bridgeMethod: 'mind.getNodes',
  },
  {
    name: 'mind_get_subtree',
    description: '[Preferred] Focused read after outline identifies a target. Include ancestors or siblings only when local context is needed.',
    inputSchema: {
      type: 'object',
      properties: {
        windowKey: { type: 'string' },
        nodeId: { type: 'string' },
        depth: { type: 'number' },
        includeAncestors: { type: 'boolean', description: 'Default false. Include the compact root-to-parent chain.' },
        includeSiblings: { type: 'boolean', description: 'Default false. Include direct siblings of the target node.' },
        includeNotes: { type: 'boolean' },
        includeImages: { type: 'boolean' },
        includeMetadata: { type: 'boolean' },
      },
      required: ['nodeId'],
      additionalProperties: false,
    },
    bridgeMethod: 'mind.getSubtree',
  },
  {
    name: 'mind_get_parent_chain',
    description: 'Read the path from a node to the root in an open Mind document.',
    inputSchema: {
      type: 'object',
      properties: {
        windowKey: { type: 'string' },
        nodeId: { type: 'string' },
        includeNotes: { type: 'boolean' },
        includeImages: { type: 'boolean' },
        includeMetadata: { type: 'boolean' },
      },
      required: ['nodeId'],
      additionalProperties: false,
    },
    bridgeMethod: 'mind.getParentChain',
  },
  {
    name: 'mind_get_children',
    description: 'Read direct children of a node in an open Mind document.',
    inputSchema: {
      type: 'object',
      properties: {
        windowKey: { type: 'string' },
        nodeId: { type: 'string' },
        includeContent: { type: 'boolean' },
        includeNotes: { type: 'boolean' },
        includeImages: { type: 'boolean' },
        includeMetadata: { type: 'boolean' },
      },
      required: ['nodeId'],
      additionalProperties: false,
    },
    bridgeMethod: 'mind.getChildren',
  },
  {
    name: 'mind_search_nodes',
    description: 'Search node text and notes in an open Mind document.',
    inputSchema: {
      type: 'object',
      properties: {
        windowKey: { type: 'string' },
        query: { type: 'string' },
        limit: { type: 'number' },
        caseSensitive: { type: 'boolean' },
        includeNotes: { type: 'boolean' },
        includeImages: { type: 'boolean' },
      },
      required: ['query'],
      additionalProperties: false,
    },
    bridgeMethod: 'mind.searchNodes',
  },
  {
    name: 'mind_find_nodes_by_filter',
    description: 'Find nodes by structured filters in an open Mind document.',
    inputSchema: {
      type: 'object',
      properties: {
        windowKey: { type: 'string' },
        hasNote: { type: 'boolean' },
        hasImage: { type: 'boolean' },
        hasChildren: { type: 'boolean' },
        textIncludes: { type: 'string' },
        limit: { type: 'number' },
        includeNotes: { type: 'boolean' },
        includeImages: { type: 'boolean' },
        includeMetadata: { type: 'boolean' },
      },
      additionalProperties: false,
    },
    bridgeMethod: 'mind.findNodesByFilter',
  },
  {
    name: 'mind_get_selection',
    description: 'Get selected node ids in an open Mind window.',
    inputSchema: {
      type: 'object',
      properties: { windowKey: { type: 'string' } },
      additionalProperties: false,
    },
    bridgeMethod: 'mind.getSelection',
  },
  {
    name: 'mind_set_selection',
    description: 'Select nodes in an open Mind window.',
    inputSchema: {
      type: 'object',
      properties: {
        windowKey: { type: 'string' },
        nodeIds: { type: 'array', items: { type: 'string' } },
        primaryId: { type: 'string' },
      },
      required: ['nodeIds'],
      additionalProperties: false,
    },
    bridgeMethod: 'mind.setSelection',
  },
  {
    name: 'mind_update_node_text',
    description: 'Update node text in an open Mind document.',
    inputSchema: {
      type: 'object',
      properties: {
        windowKey: { type: 'string' },
        nodeId: { type: 'string' },
        text: { type: 'string' },
        includeNode: { type: 'boolean', description: 'Default false. Include the updated node only when needed.' },
      },
      required: ['nodeId', 'text'],
      additionalProperties: false,
    },
    bridgeMethod: 'mind.updateNodeText',
  },
  {
    name: 'mind_update_node_note',
    description: 'Update node note in an open Mind document.',
    inputSchema: {
      type: 'object',
      properties: {
        windowKey: { type: 'string' },
        nodeId: { type: 'string' },
        note: { type: 'string' },
        includeNode: { type: 'boolean', description: 'Default false. Include the updated node only when needed.' },
      },
      required: ['nodeId', 'note'],
      additionalProperties: false,
    },
    bridgeMethod: 'mind.updateNodeNote',
  },
  {
    name: 'mind_update_node_metadata',
    description: 'Patch node metadata such as icon, collapsed, markers, style, secrecy, or arbitrary extra fields.',
    inputSchema: {
      type: 'object',
      properties: {
        windowKey: { type: 'string' },
        nodeId: { type: 'string' },
        metadata: { type: 'object' },
        includeNode: { type: 'boolean', description: 'Default false. Include the updated node only when needed.' },
      },
      required: ['nodeId', 'metadata'],
      additionalProperties: false,
    },
    bridgeMethod: 'mind.updateNodeMetadata',
  },
  {
    name: 'mind_set_node_markers',
    description: 'Replace all marker keys on a node.',
    inputSchema: {
      type: 'object',
      properties: {
        windowKey: { type: 'string' },
        boardId: { type: 'string' },
        nodeId: { type: 'string' },
        markers: { type: 'array', items: { type: 'string' } },
        includeNode: { type: 'boolean', description: 'Default false. Include the updated node only when needed.' },
      },
      required: ['nodeId', 'markers'],
      additionalProperties: false,
    },
    bridgeMethod: 'mind.setNodeMarkers',
  },
  {
    name: 'mind_add_node_marker',
    description: 'Add a marker key to a node.',
    inputSchema: {
      type: 'object',
      properties: {
        windowKey: { type: 'string' },
        boardId: { type: 'string' },
        nodeId: { type: 'string' },
        markerKey: { type: 'string' },
        includeNode: { type: 'boolean', description: 'Default false. Include the updated node only when needed.' },
      },
      required: ['nodeId', 'markerKey'],
      additionalProperties: false,
    },
    bridgeMethod: 'mind.addNodeMarker',
  },
  {
    name: 'mind_remove_node_marker',
    description: 'Remove a marker key from a node.',
    inputSchema: {
      type: 'object',
      properties: {
        windowKey: { type: 'string' },
        boardId: { type: 'string' },
        nodeId: { type: 'string' },
        markerKey: { type: 'string' },
        includeNode: { type: 'boolean', description: 'Default false. Include the updated node only when needed.' },
      },
      required: ['nodeId', 'markerKey'],
      additionalProperties: false,
    },
    bridgeMethod: 'mind.removeNodeMarker',
  },
  {
    name: 'mind_set_root_secrecy',
    description: 'Set or clear secrecy level on a root node.',
    inputSchema: {
      type: 'object',
      properties: {
        windowKey: { type: 'string' },
        boardId: { type: 'string' },
        nodeId: { type: 'string' },
        secrecy: {
          anyOf: [
            { type: 'null' },
            {
              type: 'object',
              properties: {
                level: { type: 'string', enum: ['top-secret', 'confidential', 'secret'] },
                durationYears: { type: 'number' },
                markedAt: { type: 'string' },
              },
              required: ['level'],
              additionalProperties: false,
            },
          ],
        },
        includeNode: { type: 'boolean', description: 'Default false. Include the updated root node only when needed.' },
      },
      required: ['secrecy'],
      additionalProperties: false,
    },
    bridgeMethod: 'mind.setRootSecrecy',
  },
  {
    name: 'mind_create_node',
    description: 'Create a child node in an open Mind document.',
    inputSchema: {
      type: 'object',
      properties: {
        windowKey: { type: 'string' },
        parentId: { type: 'string' },
        text: { type: 'string' },
        includeNode: { type: 'boolean', description: 'Default false. Include the created node only when needed.' },
      },
      required: ['parentId', 'text'],
      additionalProperties: false,
    },
    bridgeMethod: 'mind.createNode',
  },
  {
    name: 'mind_create_nodes',
    description: '[Preferred] Add many nodes or a nested tree in one open-window transaction. Do not loop single-node tools, close the window, or modify .amind files directly.',
    inputSchema: {
      type: 'object',
      properties: {
        windowKey: { type: 'string' },
        parentId: { type: 'string' },
        nodes: { type: 'array', items: MIND_NODE_SPEC_ITEM_SCHEMA, description: 'Array of node specs ({ text, note?, markers?, children?, secrecy?, metadata?, index?, id? }).' },
        maxNodes: { type: 'number', description: 'Safety limit, default 1000 and max 5000.' },
        saveAfterApply: { type: 'boolean' },
        includeCreated: { type: 'boolean', description: 'Default false. Include per-node creation details only when needed.' },
      },
      required: ['parentId', 'nodes'],
      additionalProperties: false,
    },
    bridgeMethod: 'mind.createNodes',
  },
  {
    name: 'mind_delete_node',
    description: '[Preferred] Delete a node (or an entire branch when deleteSubtree=true) in an open Mind document. Root nodes cannot be deleted. Set deleteSubtree=true whenever the target node has children. For deleting multiple nodes or mixing deletes with other edits in one undo step, use mind_apply_node_operations with type="delete_node".',
    inputSchema: {
      type: 'object',
      properties: {
        windowKey: { type: 'string' },
        nodeId: { type: 'string', description: 'ID of the non-root node to delete.' },
        deleteSubtree: { type: 'boolean', description: 'Must be true when the node has children; deletes the node and all descendants.' },
        includeDeletedIds: { type: 'boolean', description: 'Default false. Include all deleted node ids only when needed.' },
      },
      required: ['nodeId'],
      additionalProperties: false,
    },
    bridgeMethod: 'mind.deleteNode',
  },
  {
    name: 'mind_move_node',
    description: 'Move a node under a new parent and optionally choose an insertion index.',
    inputSchema: {
      type: 'object',
      properties: {
        windowKey: { type: 'string' },
        nodeId: { type: 'string' },
        newParentId: { type: 'string' },
        index: { type: 'number' },
        includeNode: { type: 'boolean', description: 'Default false. Include the moved node only when needed.' },
      },
      required: ['nodeId', 'newParentId'],
      additionalProperties: false,
    },
    bridgeMethod: 'mind.moveNode',
  },
  {
    name: 'mind_copy_subtree',
    description: 'Copy a subtree under a new parent and return the new node id map.',
    inputSchema: {
      type: 'object',
      properties: {
        windowKey: { type: 'string' },
        nodeId: { type: 'string' },
        newParentId: { type: 'string' },
        index: { type: 'number' },
      },
      required: ['nodeId', 'newParentId'],
      additionalProperties: false,
    },
    bridgeMethod: 'mind.copySubtree',
  },
  {
    name: 'mind_apply_node_operations',
    description: '[Preferred] Apply mixed edits (create, update text/note/metadata, delete nodes or subtrees, move, copy subtree, markers, secrecy, titles) in one revision-protected, single-undo open-window transaction. Supported operation types: delete_node (set deleteSubtree=true if the node has children), update_text, update_note, update_metadata, create_node, create_nodes, move_node, copy_subtree, set_markers, add_marker, remove_marker, set_root_secrecy, update_document_title, update_board_title. Use mind_create_nodes for large pure additions. Use dryRun only when the requested edit is genuinely risky.',
    inputSchema: {
      type: 'object',
      properties: {
        windowKey: { type: 'string' },
        operations: { type: 'array', items: MIND_OPERATION_ITEM_SCHEMA, description: 'Ordered list of atomic node/document operations to apply in one transaction.' },
        saveAfterApply: { type: 'boolean' },
        rollbackOnError: { type: 'boolean' },
        dryRun: { type: 'boolean', description: 'Default false. Validate and summarize without committing; use only for genuinely risky edits.' },
        expectedRevision: { type: 'string' },
        includeResults: { type: 'boolean', description: 'Default false. Include per-operation results only when needed.' },
      },
      required: ['operations'],
      additionalProperties: false,
    },
    bridgeMethod: 'mind.applyNodeOperations',
  },
  {
    name: 'mind_save_document',
    description: 'Save an existing opened Mind document after window-based edits. If the document is unsaved, use mind_save_as_document instead.',
    inputSchema: {
      type: 'object',
      properties: { windowKey: { type: 'string' } },
      additionalProperties: false,
    },
    bridgeMethod: 'mind.saveDocument',
  },
  {
    name: 'mind_save_as_document',
    description: 'Save an open Mind document to a specified .amind file path. Use this for unsaved windows; never close the window and modify .amind files directly.',
    inputSchema: {
      type: 'object',
      properties: {
        windowKey: { type: 'string' },
        filePath: { type: 'string' },
        overwrite: { type: 'boolean' },
      },
      required: ['filePath'],
      additionalProperties: false,
    },
    bridgeMethod: 'mind.saveAsDocument',
  },
  {
    name: 'mind_update_document_title',
    description: 'Update the document manifest title for an open Mind document.',
    inputSchema: {
      type: 'object',
      properties: {
        windowKey: { type: 'string' },
        title: { type: 'string' },
      },
      required: ['title'],
      additionalProperties: false,
    },
    bridgeMethod: 'mind.updateDocumentTitle',
  },
  {
    name: 'mind_update_board_title',
    description: 'Update a board title in an open Mind document.',
    inputSchema: {
      type: 'object',
      properties: {
        windowKey: { type: 'string' },
        boardId: { type: 'string' },
        title: { type: 'string' },
      },
      required: ['title'],
      additionalProperties: false,
    },
    bridgeMethod: 'mind.updateBoardTitle',
  },
  {
    name: 'mind_read_open_document',
    description: 'Read content from an open Mind document, including unsaved changes.',
    inputSchema: {
      type: 'object',
      properties: {
        windowKey: { type: 'string' },
        mode: { type: 'string', enum: ['outline', 'node', 'subtree', 'search', 'rawJson'] },
        nodeId: { type: 'string' },
        query: { type: 'string' },
        depth: { type: 'number' },
        includeAncestors: { type: 'boolean' },
        includeSiblings: { type: 'boolean' },
        includeNotes: { type: 'boolean' },
        includeImages: { type: 'boolean' },
        includeMetadata: { type: 'boolean' },
        limit: { type: 'number' },
        format: { type: 'string', enum: ['json', 'markdown'] },
      },
      additionalProperties: false,
    },
    bridgeMethod: 'mind.readOpenDocument',
  },
  {
    name: 'mind_export_document',
    description: 'Export an open Mind document as outline JSON, markdown, or raw JSON.',
    inputSchema: {
      type: 'object',
      properties: {
        windowKey: { type: 'string' },
        format: { type: 'string', enum: ['outline', 'markdown', 'rawJson'] },
        depth: { type: 'number' },
      },
      additionalProperties: false,
    },
    bridgeMethod: 'mind.exportDocument',
  },
  {
    name: 'mind_read_file',
    description: 'Read .amind or .xmind file content without opening a window. This is read-only for analysis/import preview; to modify an open document, use window editing tools such as mind_create_nodes or mind_import_file_subtree.',
    inputSchema: {
      type: 'object',
      properties: {
        filePath: { type: 'string' },
        mode: { type: 'string', enum: ['outline', 'node', 'subtree', 'search', 'rawJson'] },
        nodeId: { type: 'string' },
        query: { type: 'string' },
        depth: { type: 'number' },
        includeNotes: { type: 'boolean' },
        includeImages: { type: 'boolean' },
        includeMetadata: { type: 'boolean' },
        limit: { type: 'number' },
      },
      required: ['filePath'],
      additionalProperties: false,
    },
    bridgeMethod: 'mind.readFile',
  },
  {
    name: 'mind_read_file_outline',
    description: 'Read a lightweight outline from a .amind or .xmind file without opening it. Defaults to depth=1 and limit=80, and reports truncation; request a relevant file subtree next.',
    inputSchema: {
      type: 'object',
      properties: {
        filePath: { type: 'string' },
        depth: { type: 'number', description: 'Default 1. Increase only when the whole deeper outline is needed.' },
        limit: { type: 'number', description: 'Default 80 returned nodes. Increase explicitly only when needed.' },
        format: { type: 'string', enum: ['json', 'markdown'] },
      },
      required: ['filePath'],
      additionalProperties: false,
    },
    bridgeMethod: 'mind.readFileOutline',
  },
  {
    name: 'mind_read_file_subtree',
    description: 'Read a subtree from a .amind or .xmind file without opening it. Read-only; use mind_import_file_subtree to copy it into an open document.',
    inputSchema: {
      type: 'object',
      properties: {
        filePath: { type: 'string' },
        nodeId: { type: 'string' },
        depth: { type: 'number' },
        includeAncestors: { type: 'boolean' },
        includeSiblings: { type: 'boolean' },
        includeNotes: { type: 'boolean' },
        includeImages: { type: 'boolean' },
        includeMetadata: { type: 'boolean' },
      },
      required: ['filePath', 'nodeId'],
      additionalProperties: false,
    },
    bridgeMethod: 'mind.readFileSubtree',
  },
  {
    name: 'mind_search_file_nodes',
    description: 'Search nodes in a .amind or .xmind file without opening it. Read-only; use window editing tools for modifications.',
    inputSchema: {
      type: 'object',
      properties: {
        filePath: { type: 'string' },
        query: { type: 'string' },
        limit: { type: 'number' },
        includeNotes: { type: 'boolean' },
        includeImages: { type: 'boolean' },
      },
      required: ['filePath', 'query'],
      additionalProperties: false,
    },
    bridgeMethod: 'mind.searchFileNodes',
  },
  {
    name: 'mind_import_file_subtree',
    description: 'Import a subtree from a .amind or .xmind file into an already open Mind window. Preferred when copying branches from existing files; do not close the target window or manually rewrite .amind files.',
    inputSchema: {
      type: 'object',
      properties: {
        sourceFilePath: { type: 'string' },
        sourceNodeId: { type: 'string', description: 'Omit to import the source root node.' },
        sourceBoardId: { type: 'string' },
        targetWindowKey: { type: 'string' },
        targetParentId: { type: 'string' },
        targetBoardId: { type: 'string' },
        titleOverride: { type: 'string' },
        includeNotes: { type: 'boolean' },
        includeImages: { type: 'boolean', description: 'Default false. Image asset copying is not guaranteed across files yet.' },
        includeIdMap: { type: 'boolean', description: 'Default false. Include the potentially large source-to-target node id map only when needed.' },
        index: { type: 'number' },
        expectedRevision: { type: ['string', 'number'], description: 'Optional optimistic concurrency guard.' },
        dryRun: { type: 'boolean', description: 'Validate and summarize the import without changing the open window.' },
        saveAfterApply: { type: 'boolean' },
      },
      required: ['sourceFilePath', 'targetParentId'],
      additionalProperties: false,
    },
    bridgeMethod: 'mind.importFileSubtree',
  },
  {
    name: 'mind_focus_window',
    description: 'Focus an open AsyncTest Mind window.',
    inputSchema: {
      type: 'object',
      properties: {
        windowKey: { type: 'string' },
      },
      required: ['windowKey'],
      additionalProperties: false,
    },
    bridgeMethod: 'mind.focusWindow',
  },
  {
    name: 'mind_close_window',
    description: 'Close a specific AsyncTest Mind window. Do not call this tool unless the user explicitly asks to close a window. mode is required: save, discard, or prompt.',
    inputSchema: {
      type: 'object',
      properties: {
        windowKey: { type: 'string' },
        mode: { type: 'string', enum: ['save', 'discard', 'prompt'] },
      },
      required: ['windowKey', 'mode'],
      additionalProperties: false,
    },
    bridgeMethod: 'mind.closeWindow',
  },
  {
    name: 'mind_close_all_windows',
    description: 'Close all open AsyncTest Mind windows. Do not call this tool unless the user explicitly asks to close windows. mode is required: save, discard, or prompt.',
    inputSchema: {
      type: 'object',
      properties: {
        mode: { type: 'string', enum: ['save', 'discard', 'prompt'] },
      },
      required: ['mode'],
      additionalProperties: false,
    },
    bridgeMethod: 'mind.closeAllWindows',
  },
  {
    name: 'mind_open_amind_file',
    description: 'Open a specified .amind file in a Mind window.',
    inputSchema: {
      type: 'object',
      properties: {
        filePath: { type: 'string' },
      },
      required: ['filePath'],
      additionalProperties: false,
    },
    bridgeMethod: 'mind.openAmindFile',
  },
  {
    name: 'mind_open_xmind_file',
    description: 'Import a specified .xmind file and open it in a new Mind window.',
    inputSchema: {
      type: 'object',
      properties: {
        filePath: { type: 'string' },
      },
      required: ['filePath'],
      additionalProperties: false,
    },
    bridgeMethod: 'mind.openXmindFile',
  },
];

for (const [from, to, bridgeMethod] of [['xmind', 'amind', 'mind.convertXmindToAmind'], ['amind', 'xmind', 'mind.convertAmindToXmind']]) {
  tools.push({
    name: `mind_convert_${from}_to_${to}`,
    description: `Convert a saved .${from} disk file into a .${to} file locally, without opening a window or showing a dialog. Supply absolute sourceFilePath/outputFilePath with the correct extensions. Source is preserved; unsaved source edits are excluded and reported. overwrite defaults to false; open target documents and aliases of the source are always rejected. Returns operationId, actual paths, board/node/note/priority/image counts and warnings. If slow or uncertain, query mind_get_operation_status with outputFilePath before retrying. Review and report warnings; node/priority counts do not establish business case counts.`,
    inputSchema: {
      type: 'object',
      properties: {
        sourceFilePath: { type: 'string', description: `Absolute path to an existing .${from} file.` },
        outputFilePath: { type: 'string', description: `Absolute .${to} output path in an existing directory.` },
        overwrite: { type: 'boolean', default: false },
      },
      required: ['sourceFilePath', 'outputFilePath'],
      additionalProperties: false,
    },
    bridgeMethod,
  });
}

const toolByName = new Map(tools.map((tool) => [tool.name, tool]));
const ADVERTISED_TOOL_NAMES = new Set([
  'mind_convert_xmind_to_amind',
  'mind_convert_amind_to_xmind',
  'mind_get_mcp_capabilities',
  'mind_get_diagnostics',
  'mind_get_operation_status',
  'mind_list_windows',
  'mind_get_document_outline',
  'mind_get_subtree',
  'mind_search_nodes',
  'mind_create_nodes',
  'mind_delete_node',
  'mind_apply_node_operations',
  'mind_save_document',
  'mind_save_as_document',
  'mind_create_document',
  'mind_import_file_subtree',
  'mind_read_file',
  'mind_manage_windows',
  'mind_get_control_status',
  'mind_end_agent_session',
  'mind_request_control_restore',
]);
const advertisedTools = tools.filter((tool) => ADVERTISED_TOOL_NAMES.has(tool.name));

export function getAdvertisedAsyncTestMindMcpTools() {
  return advertisedTools.map(({ bridgeMethod, bridgeMethodByAction, localHandler, ...tool }) => tool);
}

export function resolveAsyncTestMindToolBridgeMethod(toolName, input = {}) {
  const tool = toolByName.get(toolName);
  return tool?.bridgeMethodByAction?.[input.action] || tool?.bridgeMethod || null;
}
let bridgeRequestId = 1;
const mcpClientId = `stdio-${process.pid}-${randomUUID()}`;
const mcpIdentity = getAsyncTestMindMcpIdentity();
const stdioDiagnostics = [];
const MAX_STDIO_DIAGNOSTICS = 100;
const FILE_BRIDGE_TIMEOUT_MS = 330000;
const FILE_BRIDGE_POLL_MS = 80;
const SOCKET_CONNECT_TIMEOUT_MS = 5000;
const SOCKET_RESPONSE_TIMEOUT_MS = 330000;
let stdioOutputClosed = false;
let cleanupClosedStdioTransport = () => {};

async function appendDebugLog(message, detail) {
  try {
    const line = JSON.stringify({
      time: new Date().toISOString(),
      pid: process.pid,
      message,
      ...(detail === undefined ? {} : { detail }),
    });
    await fs.appendFile(path.join(os.tmpdir(), 'asynctest-mind-mcp.log'), `${line}\n`, 'utf8');
  } catch {
    // Logging must never break the stdio transport.
  }
}

function getFileBridgeDir() {
  return path.join(os.tmpdir(), 'asynctest-mind-mcp-bridge');
}

function writeMessage(message) {
  if (stdioOutputClosed || process.stdout.destroyed || process.stdout.writableEnded) return false;
  try {
    process.stdout.write(`${JSON.stringify(message)}\n`, (error) => {
      if (!error) return;
      if (isClosedProcessOutputError(error)) {
        stdioOutputClosed = true;
        void cleanupClosedStdioTransport('transport-broken-pipe');
        return;
      }
      void appendDebugLog('stdout-write-error', {
        code: error.code,
        message: error.message,
      });
    });
    return true;
  } catch (error) {
    if (isClosedProcessOutputError(error)) {
      stdioOutputClosed = true;
      void cleanupClosedStdioTransport('transport-broken-pipe');
      return false;
    }
    throw error;
  }
}

function writeResult(id, result) {
  writeMessage({ jsonrpc: '2.0', id, result });
}

function writeError(id, code, message, data) {
  writeMessage({
    jsonrpc: '2.0',
    id,
    error: { code, message, ...(data === undefined ? {} : { data }) },
  });
}

function createBridgeErrorFromPayload(payload, fallbackMessage = 'AsyncTest bridge request failed') {
  const error = new Error(payload?.message || fallbackMessage);
  if (payload && typeof payload === 'object') {
    error.code = payload.code;
    error.recoverable = payload.recoverable;
    error.suggestedAction = payload.suggestedAction;
    error.retryAllowed = payload.retryAllowed;
    if (payload.details && typeof payload.details === 'object') error.details = payload.details;
  }
  return error;
}

function createBridgeConnectionError(message) {
  const error = new Error(message);
  error.code = 'BRIDGE_UNAVAILABLE';
  error.recoverable = true;
  error.safeToRetry = true;
  return error;
}

function formatToolError(error) {
  const payload = { ok: false, error: normalizeMindMcpError(error) };
  return JSON.stringify(payload, null, 2);
}

function recordStdioDiagnostic(entry) {
  stdioDiagnostics.unshift(entry);
  if (stdioDiagnostics.length > MAX_STDIO_DIAGNOSTICS) stdioDiagnostics.length = MAX_STDIO_DIAGNOSTICS;
}

function mergeStdioDiagnostics(result) {
  if (!result || !Array.isArray(result.entries)) return result;
  const byTraceId = new Map(stdioDiagnostics.map((entry) => [entry.traceId, entry]));
  return {
    ...result,
    entries: result.entries.map((entry) => ({
      ...entry,
      stdioRoundTripMs: byTraceId.get(entry.traceId)?.stdioRoundTripMs ?? null,
      agentWaitMs: null,
    })),
    measurementNotes: {
      stdioRoundTripMs: 'Time observed inside the MCP stdio process, including bridge round-trip.',
      rendererMs: 'Time waiting for the Mind renderer request when applicable.',
      agentWaitMs: 'Unavailable inside MCP. Time between calls must not be treated as exact Agent thinking time.',
    },
  };
}

function sanitizeForMcpOutput(value) {
  if (typeof value === 'string') {
    if (value.startsWith('data:') && value.includes(';base64,')) return null;
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeForMcpOutput(item));
  }
  if (!value || typeof value !== 'object') return value;

  const result = {};
  for (const [key, childValue] of Object.entries(value)) {
    if (key.toLowerCase().endsWith('url') && typeof childValue === 'string' && childValue.startsWith('data:')) {
      result[key] = null;
      continue;
    }
    result[key] = sanitizeForMcpOutput(childValue);
  }
  return result;
}

function callBridge(method, params = {}) {
  const endpoints = getEndpoints();
  const id = bridgeRequestId++;

  function tryEndpoint(index, lastError) {
    const endpoint = endpoints[index];
    if (!endpoint) {
      return Promise.reject(lastError || new Error('Cannot connect to AsyncTest. Open AsyncTest first.'));
    }

    return new Promise((resolve, reject) => {
    const socket = endpoint.type === 'tcp'
      ? net.createConnection(endpoint.port, endpoint.host)
      : net.createConnection(endpoint.path);
    let buffer = '';
    let settled = false;
    let requestSent = false;

    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      fn(value);
    };

    socket.setTimeout(SOCKET_CONNECT_TIMEOUT_MS, () => {
      const error = requestSent
        ? new Error('Timed out waiting for AsyncTest Mind to finish the request.')
        : createBridgeConnectionError('Timed out connecting to AsyncTest. Open AsyncTest first.');
      finish(reject, error);
    });

    socket.on('connect', () => {
      requestSent = true;
      socket.setTimeout(SOCKET_RESPONSE_TIMEOUT_MS);
      socket.write(`${JSON.stringify({ id, method, params })}\n`);
    });

    socket.on('data', (chunk) => {
      buffer += chunk.toString('utf8');
      const newlineIndex = buffer.indexOf('\n');
      if (newlineIndex < 0) return;
      const line = buffer.slice(0, newlineIndex).trim();
      if (!line) return;
      try {
        const response = JSON.parse(line);
        if (response.ok) finish(resolve, response.result);
        else finish(reject, createBridgeErrorFromPayload(response.error));
      } catch (error) {
        finish(reject, error);
      }
    });

    socket.on('error', (cause) => {
      if (requestSent) {
        const error = new Error(`AsyncTest bridge connection closed while executing ${method}.`);
        error.cause = cause;
        finish(reject, error);
      } else {
        finish(reject, createBridgeConnectionError('Cannot connect to AsyncTest. Open AsyncTest first.'));
      }
    });
  }).catch((error) => {
    if (error?.safeToRetry === true) return tryEndpoint(index + 1, error);
    throw error;
  });
  }

  return tryEndpoint(0);
}

async function sleep(ms) {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function readJsonFile(filePath) {
  const raw = await fs.readFile(filePath, 'utf8');
  return JSON.parse(raw);
}

async function callFileBridge(method, params = {}) {
  const bridgeDir = getFileBridgeDir();
  await fs.mkdir(bridgeDir, { recursive: true });

  const id = bridgeRequestId++;
  const requestId = `${process.pid}-${Date.now()}-${randomUUID()}`;
  const requestPath = path.join(bridgeDir, `request-${requestId}.json`);
  const requestTmpPath = `${requestPath}.tmp`;
  const responsePath = path.join(bridgeDir, `response-${requestId}.json`);

  await appendDebugLog('file-bridge-request', { method, requestPath, responsePath });
  await fs.writeFile(
    requestTmpPath,
    JSON.stringify({ id, method, params, responsePath, createdAt: Date.now() }),
    'utf8'
  );
  await fs.rename(requestTmpPath, requestPath);

  const startedAt = Date.now();
  while (Date.now() - startedAt < FILE_BRIDGE_TIMEOUT_MS) {
    try {
      const response = await readJsonFile(responsePath);
      await fs.rm(responsePath, { force: true }).catch(() => {});
      await appendDebugLog('file-bridge-response', { method, ok: response.ok });
      if (response.ok) return response.result;
      throw createBridgeErrorFromPayload(response.error, 'AsyncTest file bridge request failed');
    } catch (error) {
      if (error?.code !== 'ENOENT') throw error;
    }
    await sleep(FILE_BRIDGE_POLL_MS);
  }

  await fs.rm(requestPath, { force: true }).catch(() => {});
  await fs.rm(requestTmpPath, { force: true }).catch(() => {});
  await appendDebugLog('file-bridge-timeout', { method, bridgeDir });
  throw new Error('Timed out connecting to AsyncTest. Open AsyncTest first.');
}

async function callAppBridge(method, params = {}) {
  try {
    return await callBridge(method, params);
  } catch (socketError) {
    if (socketError?.safeToRetry !== true) throw socketError;
    try {
      return await callFileBridge(method, params);
    } catch (fileError) {
      const socketMessage = socketError instanceof Error ? socketError.message : String(socketError);
      const fileMessage = fileError instanceof Error ? fileError.message : String(fileError);
      const error = new Error(`${fileMessage} Socket bridge: ${socketMessage}`);
      error.code = fileError?.code || socketError?.code;
      error.recoverable = fileError?.recoverable ?? socketError?.recoverable;
      error.suggestedAction = fileError?.suggestedAction ?? socketError?.suggestedAction;
      throw error;
    }
  }
}

async function handleToolsCall(id, params = {}) {
  const tool = toolByName.get(params.name);
  if (!tool) {
    writeError(id, -32602, `Unknown tool: ${params.name}`);
    return;
  }

  const input = params.arguments || {};
  const traceId = randomUUID();
  const startedAt = performance.now();
  let bridgeParams =
    params.name === 'mind_create_window'
      ? { payload: input.title ? { title: input.title } : {} }
      : { ...input };
  bridgeParams.mcpClientId = mcpClientId;
  bridgeParams.mcpToolName = params.name;
  bridgeParams.mcpTraceId = traceId;
  bridgeParams.mcpIdentity = mcpIdentity;
  if (params.name === 'mind_read_file_outline') bridgeParams = { ...bridgeParams, mode: 'outline' };
  if (params.name === 'mind_read_file_subtree') bridgeParams = { ...bridgeParams, mode: 'subtree' };
  if (params.name === 'mind_search_file_nodes') bridgeParams = { ...bridgeParams, mode: 'search' };
  if (params.name === 'mind_import_file_subtree' && input.targetWindowKey) {
    bridgeParams = { ...bridgeParams, windowKey: input.targetWindowKey };
  }
  if (
    ['mind_get_document_outline', 'mind_read_file_outline'].includes(params.name)
  ) {
    if (bridgeParams.depth == null) bridgeParams.depth = 1;
    if (bridgeParams.limit == null) bridgeParams.limit = 80;
  }
  if (
    ['mind_read_open_document', 'mind_read_file'].includes(params.name)
    && (!bridgeParams.mode || bridgeParams.mode === 'outline')
    && bridgeParams.depth == null
  ) {
    bridgeParams.depth = 1;
    if (bridgeParams.limit == null) bridgeParams.limit = 80;
  }
  const bridgeMethod = resolveAsyncTestMindToolBridgeMethod(params.name, input);
  if (params.name === 'mind_manage_windows' && input.action === 'create_window') {
    bridgeParams = { ...bridgeParams, payload: input.title ? { title: input.title } : {} };
  }

  try {
    let result;
    if (typeof tool.localHandler === 'function') {
      await callAppBridge('mind.touchAgentSession', bridgeParams);
      result = await tool.localHandler(bridgeParams);
    } else {
      if (!bridgeMethod) {
        const error = new Error(`Unsupported action for ${params.name}: ${input.action || '(missing)'}`);
        error.code = 'INVALID_ARGUMENT';
        throw error;
      }
      result = await callAppBridge(bridgeMethod, bridgeParams);
    }
    if (params.name === 'mind_get_diagnostics') result = mergeStdioDiagnostics(result);
    const safeResult = sanitizeForMcpOutput(result);
    writeResult(id, {
      _meta: { traceId },
      content: [
        {
          type: 'text',
          text: JSON.stringify(safeResult, null, 2),
        },
      ],
    });
  } catch (error) {
    writeResult(id, {
      isError: true,
      _meta: { traceId },
      content: [
        {
          type: 'text',
          text: formatToolError(error),
        },
      ],
    });
  } finally {
    recordStdioDiagnostic({
      traceId,
      toolName: params.name,
      finishedAt: new Date().toISOString(),
      stdioRoundTripMs: Math.round((performance.now() - startedAt) * 100) / 100,
    });
  }
}

async function handleMessage(message) {
  if (!message || message.jsonrpc !== '2.0') return;
  const { id, method, params } = message;

  if (method === 'initialize') {
    void callBridge('mind.registerMcpClient', {
      mcpClientId,
      mcpToolName: 'initialize',
      mcpIdentity,
    }).catch(() => {});
    writeResult(id, {
      protocolVersion: params?.protocolVersion || '2024-11-05',
      capabilities: { tools: {} },
      serverInfo: { name: 'asynctest-mind', version: ASYNCTEST_MIND_MCP_VERSION },
      instructions: ASYNCTEST_MIND_MCP_INSTRUCTIONS,
    });
    return;
  }

  if (method === 'tools/list') {
    writeResult(id, {
      tools: getAdvertisedAsyncTestMindMcpTools(),
    });
    return;
  }

  if (method === 'tools/call') {
    await handleToolsCall(id, params);
    return;
  }

  if (method?.startsWith('notifications/')) return;

  if (id !== undefined) {
    writeError(id, -32601, `Method not found: ${method}`);
  }
}

export function startMindMcpStdioServer() {
  void appendDebugLog('stdio-server-start', {
    argv: process.argv,
    cwd: process.cwd(),
    node: process.version,
    platform: process.platform,
  });
  let inputBuffer = '';
  let transportCleanupStarted = false;
  let transportExitScheduled = false;
  const clientHeartbeatTimer = setInterval(() => {
    void callBridge('mind.registerMcpClient', {
      mcpClientId,
      mcpToolName: 'heartbeat',
      mcpIdentity,
      establishSession: false,
    }).catch(() => {});
  }, 30000);
  const cleanupAgentSession = async (reason) => {
    if (transportCleanupStarted) return;
    transportCleanupStarted = true;
    clearInterval(clientHeartbeatTimer);
    await callBridge('mind.unregisterMcpClient', {
      mcpClientId,
      mcpToolName: 'transport-cleanup',
      reason,
    }).catch(() => {});
  };
  const closeStdioTransport = (reason) => {
    if (transportExitScheduled) return;
    transportExitScheduled = true;
    stdioOutputClosed = true;
    const forceExitTimer = setTimeout(() => process.exit(0), 1500);
    void cleanupAgentSession(reason).finally(() => {
      clearTimeout(forceExitTimer);
      process.exit(0);
    });
  };
  cleanupClosedStdioTransport = closeStdioTransport;
  installProcessOutputSafety({
    onBrokenPipe: ({ error, streamName }) => {
      void appendDebugLog('process-output-closed', {
        streamName,
        code: error.code,
        message: error.message,
      });
      if (streamName !== 'stdout') return;
      closeStdioTransport('transport-broken-pipe');
    },
    onUnexpectedError: ({ error, streamName }) => {
      void appendDebugLog('process-output-error', {
        streamName,
        code: error.code,
        message: error.message,
      });
    },
  });
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (chunk) => {
    inputBuffer += chunk;
    let newlineIndex = inputBuffer.indexOf('\n');
    while (newlineIndex >= 0) {
      const line = inputBuffer.slice(0, newlineIndex).trim();
      inputBuffer = inputBuffer.slice(newlineIndex + 1);
      newlineIndex = inputBuffer.indexOf('\n');
      if (!line) continue;
      try {
        void handleMessage(JSON.parse(line));
      } catch (error) {
        void appendDebugLog('message-parse-error', { message: error instanceof Error ? error.message : String(error) });
        writeError(null, -32700, error instanceof Error ? error.message : String(error));
      }
    }
  });
  process.stdin.on('end', () => {
    closeStdioTransport('transport-closed');
  });
  process.stdin.on('close', () => {
    closeStdioTransport('transport-closed');
  });
  process.on('uncaughtException', (error) => {
    void appendDebugLog('uncaughtException', { message: error.message, stack: error.stack });
    if (isClosedProcessOutputError(error)) {
      closeStdioTransport('transport-broken-pipe');
      return;
    }
    writeError(null, -32603, error.message);
  });
  process.on('unhandledRejection', (reason) => {
    void appendDebugLog('unhandledRejection', {
      message: reason instanceof Error ? reason.message : String(reason),
      stack: reason instanceof Error ? reason.stack : undefined,
    });
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  startMindMcpStdioServer();
}
