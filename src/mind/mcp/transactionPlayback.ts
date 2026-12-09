import {
  applyMindDocumentPatch,
  applyMindDocumentPatchNodeSubset,
  getMindDocumentPatchFocusNodeId,
  includeMindDocumentPatchAncestorInvalidations,
  getMindDocumentPatchMutationOptions,
  getMindDocumentPatchPlaybackNodeIds,
  getMindDocumentPatchSubsetMutationOptions,
  resolveVisibleFocusNodeId,
  type MindDocumentPatch,
} from '@/mind/mcp/documentPatch';

const MCP_CONTROL_REVOKED_MESSAGE =
  '用户已暂停思维导图的 Agent 控制，读取和编辑操作暂不可用。用户说“重新连接思维导图”“恢复 Agent 连接”或明确允许继续时，由 Agent 查询 mind_get_control_status 并调用 mind_request_control_restore 发起恢复申请，无需用户输入工具名或再次在对话中确认。申请后引导用户在思维导图右上角点击“允许恢复”；确认 controlEnabled=true 后才能继续。尚未获得用户恢复意愿时，不要自行申请。';

export type MindTransactionPlaybackPolicy = {
  mode: 'instant' | 'single' | 'step' | 'progressive';
  leadSingleCount: number;
  groupSize: number;
  delayMs: number;
};

type MindTransactionPlaybackContext = {
  target: any;
  patch: MindDocumentPatch;
  activeBoardId: string | null;
  preferInstant?: boolean;
  applyMutation: (reason: string, options?: Record<string, unknown>) => Promise<void>;
  selectNode: (nodeId: string) => void;
  isCancelled: () => Promise<boolean | { code?: string; message?: string }>;
  onProgress: (progress: { completedCount: number; totalCount: number; currentNodeId: string | null }) => Promise<void>;
};

export function getMindTransactionPlaybackPolicy(
  changedNodeCount: number,
  options?: { preferInstant?: boolean }
): MindTransactionPlaybackPolicy {
  if (options?.preferInstant === true) {
    return { mode: 'instant', leadSingleCount: 0, groupSize: Math.max(1, changedNodeCount), delayMs: 0 };
  }
  if (changedNodeCount <= 1) return { mode: 'single', leadSingleCount: 1, groupSize: 1, delayMs: 0 };
  if (changedNodeCount <= 12) {
    return { mode: 'step', leadSingleCount: changedNodeCount, groupSize: 1, delayMs: 24 };
  }
  if (changedNodeCount <= 60) return { mode: 'progressive', leadSingleCount: 4, groupSize: 12, delayMs: 8 };
  if (changedNodeCount <= 120) return { mode: 'progressive', leadSingleCount: 1, groupSize: 60, delayMs: 0 };
  if (changedNodeCount <= 1000) return { mode: 'progressive', leadSingleCount: 1, groupSize: 250, delayMs: 0 };
  return { mode: 'progressive', leadSingleCount: 1, groupSize: 512, delayMs: 0 };
}

function wait(delayMs: number) {
  if (delayMs <= 0) {
    return new Promise<void>((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(fallbackTimer);
        resolve();
      };
      const fallbackTimer = window.setTimeout(done, 32);
      requestAnimationFrame(done);
    });
  }
  return new Promise<void>((resolve) => window.setTimeout(resolve, delayMs));
}

function throwStopped(cancellation: boolean | { code?: string; message?: string }) {
  const controlRevoked = typeof cancellation === 'object' && cancellation?.code === 'MCP_CONTROL_REVOKED';
  const error: any = new Error(
    controlRevoked
      ? MCP_CONTROL_REVOKED_MESSAGE
      : 'User stopped AsyncTest Mind MCP operations for this window.'
  );
  error.code = controlRevoked ? 'MCP_CONTROL_REVOKED' : 'USER_STOPPED';
  error.retryAllowed = false;
  error.recoverable = true;
  if (controlRevoked) {
    error.retryAllowed = false;
    error.suggestedAction = 'Stop business calls. If the user clearly asks to reconnect or resume Mind control in ordinary language, read mind_get_control_status and call mind_request_control_restore when revoked. Guide them to click 允许恢复 in Mind, then check controlEnabled before continuing. Users do not need to type tool names; never restore without their request.';
  }
  throw error;
}

export async function playMindTransactionPatch(context: MindTransactionPlaybackContext) {
  const playbackStartedAt = performance.now();
  const nodeIds = getMindDocumentPatchPlaybackNodeIds(context.patch, context.activeBoardId);
  const policy = getMindTransactionPlaybackPolicy(nodeIds.length, { preferInstant: context.preferInstant === true });
  const groups: string[][] = [];
  if (policy.mode === 'instant') {
    if (nodeIds.length) groups.push(nodeIds);
  } else {
    const leadSingleCount = Math.min(policy.leadSingleCount, nodeIds.length);
    for (let index = 0; index < leadSingleCount; index += 1) {
      groups.push([nodeIds[index]]);
    }
    for (let index = leadSingleCount; index < nodeIds.length; index += policy.groupSize) {
      groups.push(nodeIds.slice(index, index + policy.groupSize));
    }
  }

  let completedCount = 0;
  let currentNodeId: string | null = null;
  let renderPassCount = 0;
  let firstRenderMs: number | null = null;
  try {
    if (!groups.length) {
      applyMindDocumentPatch(context.target, context.patch, 'after');
      const mutationOptions = includeMindDocumentPatchAncestorInvalidations(
        context.target,
        getMindDocumentPatchMutationOptions(context.patch, 'after', context.activeBoardId),
        context.activeBoardId
      );
      await context.applyMutation('mcp:transaction-finalize', {
        ...mutationOptions,
        useLayoutChangedNodeIds: true,
        flushImmediately: true,
        markDirty: false,
      });
      renderPassCount += 1;
      firstRenderMs = performance.now() - playbackStartedAt;
      return { ...policy, stopped: false, completedCount: 0, totalCount: 0, currentNodeId: null, renderPassCount, firstRenderMs };
    }

    if (groups.length === 1) {
      const cancellation = await context.isCancelled();
      if (cancellation) throwStopped(cancellation);
      applyMindDocumentPatch(context.target, context.patch, 'after');
      const rawFocusId = getMindDocumentPatchFocusNodeId(
        context.patch,
        groups[0],
        context.activeBoardId,
        currentNodeId
      );
      currentNodeId = resolveVisibleFocusNodeId(context.target, rawFocusId, context.activeBoardId);
      if (currentNodeId) context.selectNode(currentNodeId);
      const finalMutationOptions = includeMindDocumentPatchAncestorInvalidations(
        context.target,
        getMindDocumentPatchMutationOptions(context.patch, 'after', context.activeBoardId),
        context.activeBoardId
      );
      await context.applyMutation('mcp:transaction-finalize', {
        ...finalMutationOptions,
        ensureVisibleNodeIds: currentNodeId ? [currentNodeId] : [],
        smoothEnsureVisible: policy.mode !== 'instant',
        forceFullEdgeRebuild: true,
        useLayoutChangedNodeIds: true,
        flushImmediately: true,
        markDirty: false,
      });
      renderPassCount += 1;
      firstRenderMs = performance.now() - playbackStartedAt;
      completedCount = nodeIds.length;
      await context.onProgress({ completedCount, totalCount: nodeIds.length, currentNodeId });
      return { ...policy, stopped: false, completedCount, totalCount: nodeIds.length, currentNodeId, renderPassCount, firstRenderMs };
    }

    for (const group of groups) {
      const cancellation = await context.isCancelled();
      if (cancellation) throwStopped(cancellation);
      applyMindDocumentPatchNodeSubset(context.target, context.patch, group, context.activeBoardId);
      const rawFocusId = getMindDocumentPatchFocusNodeId(
        context.patch,
        group,
        context.activeBoardId,
        currentNodeId
      );
      currentNodeId = resolveVisibleFocusNodeId(context.target, rawFocusId, context.activeBoardId);
      if (currentNodeId) context.selectNode(currentNodeId);
      const mutationOptions = includeMindDocumentPatchAncestorInvalidations(
        context.target,
        getMindDocumentPatchSubsetMutationOptions(context.patch, group, context.activeBoardId),
        context.activeBoardId
      );
      await context.applyMutation('mcp:transaction-playback', {
        ...mutationOptions,
        ensureVisibleNodeIds: currentNodeId ? [currentNodeId] : [],
        smoothEnsureVisible: true,
        useLayoutChangedNodeIds: true,
        flushImmediately: true,
        markDirty: false,
      });
      renderPassCount += 1;
      firstRenderMs ??= performance.now() - playbackStartedAt;
      completedCount += group.length;
      await context.onProgress({ completedCount, totalCount: nodeIds.length, currentNodeId });
      if (completedCount < nodeIds.length) await wait(policy.delayMs);
    }

    applyMindDocumentPatch(context.target, context.patch, 'after');
    currentNodeId = resolveVisibleFocusNodeId(context.target, currentNodeId, context.activeBoardId);
    const finalMutationOptions = includeMindDocumentPatchAncestorInvalidations(
      context.target,
      getMindDocumentPatchMutationOptions(context.patch, 'after', context.activeBoardId),
      context.activeBoardId
    );
    await context.applyMutation('mcp:transaction-finalize', {
      invalidateSubtreeHeightNodeIds: finalMutationOptions.invalidateSubtreeHeightNodeIds,
      hiddenNodeIds: finalMutationOptions.hiddenNodeIds,
      ensureVisibleNodeIds: currentNodeId ? [currentNodeId] : [],
      smoothEnsureVisible: true,
      forceFullEdgeRebuild: true,
      useLayoutChangedNodeIds: true,
      flushImmediately: true,
      markDirty: false,
    });
    renderPassCount += 1;
    return { ...policy, stopped: false, completedCount, totalCount: nodeIds.length, currentNodeId, renderPassCount, firstRenderMs };
  } catch (error) {
    if ((error as any)?.code === 'USER_STOPPED') {
      return {
        ...policy,
        stopped: true,
        completedCount,
        totalCount: nodeIds.length,
        currentNodeId,
        renderPassCount,
        firstRenderMs,
      };
    }
    applyMindDocumentPatch(context.target, context.patch, 'before');
    const rollbackOptions = includeMindDocumentPatchAncestorInvalidations(
      context.target,
      getMindDocumentPatchMutationOptions(context.patch, 'before', context.activeBoardId),
      context.activeBoardId
    );
    await context.applyMutation('mcp:transaction-rollback', {
      ...rollbackOptions,
      useLayoutChangedNodeIds: true,
      flushImmediately: true,
      markDirty: false,
    });
    throw error;
  }
}
