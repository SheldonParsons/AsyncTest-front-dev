<template>
  <div class="vb-audit-page">
    <div v-if="!canViewAudit" class="vb-audit-locked">
      <ShieldAlert :size="36" :stroke-width="1.6" />
      <h2>审计中心受限</h2>
      <p>审计日志、软删除回收站与 MCP 工具调用流水仅对授权专属审计账号开放。</p>
    </div>

    <div v-else class="vb-audit-container">
      <!-- Top Header + Sub-tab Switcher -->
      <section class="vb-audit-head-card">
        <div class="vb-audit-head-row">
          <div>
            <span class="vb-audit-eyebrow">EXCLUSIVE AUDIT CENTER · A80646</span>
            <h1 class="vb-audit-title">变更审计、回收站与 MCP 调用监控</h1>
            <p class="vb-audit-sub">
              全量追踪项目内 Web 人工编辑与 MCP Agent 写入差异，支持 1 秒无损回滚、软删除复活及工具调用性能诊断。
            </p>
          </div>

          <div class="vb-audit-head-controls">
            <div class="vb-audit-subtabs" role="tablist">
              <button
                type="button"
                class="vb-subtab"
                :class="{ active: subTab === 'changes' }"
                @click="subTab = 'changes'"
              >
                <History :size="14" :stroke-width="2" />
                <span>变更审计</span>
                <span v-if="auditData" class="vb-sub-cnt vb-mono">{{ auditData.stats.total_revisions }}</span>
              </button>
              <button
                type="button"
                class="vb-subtab"
                :class="{ active: subTab === 'trash' }"
                @click="subTab = 'trash'"
              >
                <ArchiveRestore :size="14" :stroke-width="2" />
                <span>软删除回收站</span>
                <span v-if="auditData" class="vb-sub-cnt vb-mono">{{ auditData.stats.deleted_count }}</span>
              </button>
              <button
                type="button"
                class="vb-subtab"
                :class="{ active: subTab === 'mcp' }"
                @click="switchToMcpLogs"
              >
                <Terminal :size="14" :stroke-width="2" />
                <span>MCP 调用流水</span>
                <span v-if="mcpLogsData" class="vb-sub-cnt vb-mono">{{ mcpLogsData.stats.total_calls }}</span>
              </button>
            </div>

            <button
              type="button"
              class="vb-blindspot-hero-btn"
              title="查看近 7/30/90 天零命中检索词 Top 20"
              @click="blindSpotsOpen = true"
            >
              <Search :size="13" :stroke-width="2" />
              <span>知识盲区 Top 20</span>
            </button>
          </div>
        </div>

        <!-- KPI Strip for Project Audit -->
        <div v-if="subTab !== 'mcp' && auditData" class="vb-audit-kpis">
          <div class="vb-akpi">
            <span>累计修订次数</span>
            <strong class="vb-mono">{{ auditData.stats.total_revisions }}</strong>
          </div>
          <div class="vb-akpi">
            <span>Web 人工操作</span>
            <strong class="vb-mono">{{ auditData.stats.web_writes }}</strong>
          </div>
          <div class="vb-akpi">
            <span>MCP Agent 写入</span>
            <strong class="vb-mono is-blue">{{ auditData.stats.mcp_writes }}</strong>
          </div>
          <div class="vb-akpi">
            <span>可复活软删除文档</span>
            <strong class="vb-mono is-emerald">{{ auditData.stats.deleted_count }}</strong>
          </div>
        </div>

        <!-- KPI Strip for MCP Audit -->
        <div v-if="subTab === 'mcp' && mcpLogsData" class="vb-audit-kpis">
          <div class="vb-akpi">
            <span>累计工具调用</span>
            <strong class="vb-mono">{{ mcpLogsData.stats.total_calls }}</strong>
          </div>
          <div class="vb-akpi">
            <span>成功调用</span>
            <strong class="vb-mono is-emerald">{{ mcpLogsData.stats.success_calls }}</strong>
          </div>
          <div class="vb-akpi">
            <span>异常/拒答调用</span>
            <strong class="vb-mono is-danger">{{ mcpLogsData.stats.error_calls }}</strong>
          </div>
          <div class="vb-akpi">
            <span>平均响应耗时</span>
            <strong class="vb-mono">{{ mcpLogsData.stats.avg_latency_ms }} ms</strong>
          </div>
        </div>
      </section>

      <div v-if="errorMsg" class="vb-audit-err">
        <CircleAlert :size="15" :stroke-width="2" />
        <span>{{ errorMsg }}</span>
      </div>

      <!-- SUB-TAB 1: Project Change Audit Timeline -->
      <section v-if="subTab === 'changes'" class="vb-audit-panel">
        <div class="vb-audit-filters">
          <VibeInput
            v-model="filters.q"
            placeholder="搜索文档路径、标题或变更原因…"
            size="sm"
            clearable
            @enter="loadProjectAudit(true)"
            @clear="loadProjectAudit(true)"
          >
            <template #prefix>
              <Search :size="13" :stroke-width="2" />
            </template>
          </VibeInput>
          <VibeSelect v-model="filters.op" :options="opOptions" size="sm" aria-label="按操作类型筛选" @change="loadProjectAudit(true)" />
          <VibeSelect v-model="filters.source" :options="sourceOptions" size="sm" aria-label="按来源筛选" @change="loadProjectAudit(true)" />
          <button type="button" class="vb-btn vb-btn--sm" :disabled="loadingAudit" @click="loadProjectAudit(true)">
            <RefreshCw :size="13" :stroke-width="2" :class="{ 'vb-spin': loadingAudit }" />
            <span>刷新</span>
          </button>
        </div>

        <div v-if="loadingAudit && !revisions.length" class="vb-empty">加载项目变更审计流…</div>
        <div v-else-if="!revisions.length" class="vb-empty">当前筛选条件下暂无变更审计记录</div>

        <div v-else class="vb-rev-list">
          <article v-for="r in revisions" :key="r.id || `${r.path}-${r.rev}`" class="vb-audit-rev-card">
            <header class="vb-audit-rev-hdr">
              <div class="vb-rev-left">
                <span class="vb-rev-badge vb-mono">rev {{ r.rev }}</span>
                <span class="vb-op-badge" :class="`is-${r.op}`">{{ opLabel(r.op) }}</span>
                <span class="vb-src-badge" :class="r.source === 'mcp' ? 'is-mcp' : 'is-web'">
                  {{ r.source === 'mcp' ? 'MCP Agent' : 'Web 工作区' }}
                </span>
                <span v-if="r.credential_name || r.token_prefix" class="vb-cred-tag vb-mono">
                  {{ r.credential_name || r.token_prefix }}
                </span>
                <button
                  type="button"
                  class="vb-path-link vb-mono"
                  @click="emit('openDoc', { path: r.path, rev: r.rev })"
                >
                  {{ r.path }}
                </button>
              </div>

              <div class="vb-rev-right">
                <span class="vb-actor">{{ r.actor_name || `用户 #${r.actor_user_id}` }}</span>
                <span class="vb-time vb-mono">{{ formatTime(r.created_at) }}</span>
                <button
                  type="button"
                  class="vb-btn vb-btn--sm"
                  @click="toggleExpandDiff(r.id || `${r.path}-${r.rev}`)"
                >
                  {{ expandedDiffs.has(String(r.id || `${r.path}-${r.rev}`)) ? '收起 Diff' : '展开 Diff' }}
                </button>
                <button
                  type="button"
                  class="vb-btn vb-btn--primary vb-btn--sm"
                  @click="openRollbackModal(r.path, r.rev, false)"
                >
                  <RotateCcw :size="12" :stroke-width="2" />
                  <span>回滚至此版</span>
                </button>
              </div>
            </header>

            <div class="vb-rev-summary-line">
              <span class="vb-rev-title">{{ r.title }}</span>
              <span v-if="r.reason" class="vb-rev-reason">· {{ r.reason }}</span>
            </div>

            <div v-if="expandedDiffs.has(String(r.id || `${r.path}-${r.rev}`))" class="vb-rev-diff-box">
              <VibeDiffViewer :diff-text="r.diff_unified" />
            </div>
          </article>

          <button
            v-if="auditData?.has_more"
            type="button"
            class="vb-more-btn"
            :disabled="loadingAudit"
            @click="loadProjectAudit(false)"
          >
            {{ loadingAudit ? '加载中…' : `加载更多审计记录（已加载 ${revisions.length} / ${auditData.total}）` }}
          </button>
        </div>
      </section>

      <!-- SUB-TAB 2: Soft-Deleted Recycle Bin -->
      <section v-else-if="subTab === 'trash'" class="vb-audit-panel">
        <div v-if="!deletedDocs.length" class="vb-empty">
          当前项目没有已软删除的文档。
        </div>
        <div v-else class="vb-table-wrap">
          <table class="vb-table">
            <thead>
              <tr>
                <th>文档路径与标题</th>
                <th>删除来源</th>
                <th>操作人</th>
                <th>删除原因</th>
                <th>删除时间</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="doc in deletedDocs" :key="doc.document_id">
                <td>
                  <div class="vb-strong">{{ doc.title }}</div>
                  <div class="vb-sub-mono vb-mono">{{ doc.path }} · rev {{ doc.rev }}</div>
                </td>
                <td>
                  <span class="vb-src-badge" :class="doc.source === 'mcp' ? 'is-mcp' : 'is-web'">
                    {{ doc.source === 'mcp' ? 'MCP Agent' : 'Web 工作区' }}
                  </span>
                </td>
                <td>{{ doc.actor_name }}</td>
                <td class="vb-muted">{{ doc.reason || '—' }}</td>
                <td class="vb-muted vb-mono">{{ formatTime(doc.deleted_at) }}</td>
                <td>
                  <div class="vb-row-actions">
                    <button
                      type="button"
                      class="vb-btn vb-btn--sm"
                      @click="emit('openDoc', { path: doc.path, rev: doc.restore_rev })"
                    >
                      预览快照
                    </button>
                    <button
                      type="button"
                      class="vb-btn vb-btn--primary vb-btn--sm"
                      @click="openRollbackModal(doc.path, doc.restore_rev, true)"
                    >
                      <ArchiveRestore :size="12" :stroke-width="2" />
                      <span>1 秒复活</span>
                    </button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <!-- SUB-TAB 3: MCP Tool Invocation Audit Logs -->
      <section v-else-if="subTab === 'mcp'" class="vb-audit-panel">
        <!-- Live Audit Log Capacity Overview Bar (a80646 visibility before manual pruning) -->
        <div v-if="mcpStorage" class="vb-storage-bar">
          <div class="vb-storage-main">
            <div class="vb-storage-head">
              <Database :size="14" :stroke-width="2" />
              <span class="vb-storage-title">审计日志存储现状</span>
              <span class="vb-storage-metric vb-mono">
                共 <strong>{{ mcpStorage.total_rows.toLocaleString() }}</strong> 条
              </span>
              <span class="vb-storage-metric vb-mono">
                占用 <strong>{{ mcpStorage.table_bytes > 0 ? `${mcpStorage.table_mb.toFixed(2)} MB` : '< 0.01 MB' }}</strong>
              </span>
              <span v-if="mcpStorage.oldest_at" class="vb-storage-range vb-mono">
                跨度 {{ formatDateShort(mcpStorage.oldest_at) }} ~ {{ formatDateShort(mcpStorage.newest_at) }}
              </span>
            </div>
            <div class="vb-storage-buckets vb-mono">
              <span class="vb-bucket-pill">30天前 <strong>{{ mcpStorage.older_than_30d.toLocaleString() }}</strong> 条</span>
              <span class="vb-bucket-pill">90天前 <strong>{{ mcpStorage.older_than_90d.toLocaleString() }}</strong> 条</span>
              <span class="vb-bucket-pill">180天前 <strong>{{ mcpStorage.older_than_180d.toLocaleString() }}</strong> 条</span>
            </div>
          </div>
          <button
            type="button"
            class="vb-btn vb-btn--danger vb-btn--sm"
            :disabled="mcpStorage.total_rows === 0"
            @click="openPruneModal"
          >
            <Trash2 :size="13" :stroke-width="2" />
            <span>主动清理日志</span>
          </button>
        </div>

        <div class="vb-mcp-toolbar">
          <div class="vb-mcp-filter-row">
            <div class="vb-mcp-search">
              <VibeInput
                v-model="mcpFilters.q"
                placeholder="搜索路径 / 检索词 / 错误码 / Request ID / 客户端…"
                size="sm"
                clearable
                @enter="loadMcpLogs(true)"
              >
                <template #prefix>
                  <Search :size="13" :stroke-width="2" />
                </template>
              </VibeInput>
            </div>
            <VibeSelect v-model="mcpFilters.tool_name" :options="mcpToolOptions" size="sm" aria-label="按工具筛选" @change="loadMcpLogs(true)" />
            <VibeSelect v-model="mcpFilters.ok" :options="mcpStatusOptions" size="sm" aria-label="按执行结果筛选" @change="loadMcpLogs(true)" />
            <VibeSelect v-model="mcpFilters.minLatencyMs" :options="mcpLatencyOptions" size="sm" aria-label="按耗时筛选" @change="loadMcpLogs(true)" />
            <label class="vb-scope-only-chk">
              <input v-model="mcpFilters.currentProjectOnly" type="checkbox" @change="loadMcpLogs(true)" />
              <span>仅看当前项目</span>
            </label>
          </div>

          <div class="vb-mcp-action-row">
            <button
              type="button"
              class="vb-btn vb-btn--sm"
              @click="blindSpotsOpen = true"
            >
              <Compass :size="13" :stroke-width="2" />
              <span>知识盲区 Top 20</span>
            </button>
            <button
              type="button"
              class="vb-btn vb-btn--primary vb-btn--sm"
              :disabled="Boolean(exportingDiagnostics) || !mcpLogs.length"
              @click="handleDownloadDiagnostics('json')"
            >
              <Download :size="13" :stroke-width="2" />
              <span>{{ exportingDiagnostics === 'json' ? '打包中…' : '下载 AI 排障包 (.json)' }}</span>
            </button>
            <button
              type="button"
              class="vb-btn vb-btn--sm"
              :disabled="Boolean(exportingDiagnostics) || !mcpLogs.length"
              @click="handleDownloadDiagnostics('md')"
            >
              <FileDown :size="13" :stroke-width="2" />
              <span>{{ exportingDiagnostics === 'md' ? '导出中…' : '下载排障报告 (.md)' }}</span>
            </button>
            <button type="button" class="vb-btn vb-btn--sm" :disabled="loadingMcpLogs" @click="loadMcpLogs(true)">
              <RefreshCw :size="13" :stroke-width="2" :class="{ 'vb-spin': loadingMcpLogs }" />
              <span>刷新</span>
            </button>
          </div>
        </div>

        <div v-if="mcpLogsData?.stats.by_tool?.length" class="vb-tool-bar">
          <span v-for="t in mcpLogsData.stats.by_tool" :key="t.tool_name" class="vb-tool-chip vb-mono">
            {{ t.tool_name }} <strong>{{ t.count }}</strong>
          </span>
          <span class="vb-tool-tip">点击任意行可展开完整入参、耗时拆解与错误现场；支持导出完整 JSON / Markdown 排障包。</span>
        </div>

        <div v-if="loadingMcpLogs && !mcpLogs.length" class="vb-empty">加载 MCP 工具调用流水…</div>
        <div v-else-if="!mcpLogs.length" class="vb-empty">暂无 MCP 工具调用审计日志（新发生的 MCP 工具调用将实时记录于此）。</div>

        <div v-else class="vb-table-wrap">
          <table class="vb-table vb-table--interactive">
            <thead>
              <tr>
                <th>时间 / ReqID</th>
                <th>工具</th>
                <th>调用方 / 凭证名</th>
                <th>客户端 / 来源</th>
                <th>项目与目标 / 诊断摘要</th>
                <th>耗时 / 体积</th>
                <th>状态</th>
                <th>排障</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="log in mcpLogs"
                :key="log.id"
                class="vb-clickable-row"
                :class="{ 'is-error-row': !log.ok }"
                @click="openMcpDetail(log)"
              >
                <td class="vb-muted vb-mono">
                  <div>{{ formatTime(log.created_at) }}</div>
                  <div v-if="log.request_id" class="vb-sub-tiny">{{ log.request_id }}</div>
                </td>
                <td><code class="vb-tool-pill vb-mono">{{ log.tool_name }}</code></td>
                <td>
                  <div class="vb-strong">{{ log.user_name }}</div>
                  <div class="vb-sub-mono vb-mono" :title="`凭证：${log.credential_name || '—'} (${log.token_prefix || '—'})`">
                    凭证: {{ log.credential_name || '—' }}<span v-if="log.token_prefix"> · {{ log.token_prefix }}</span>
                  </div>
                </td>
                <td class="vb-muted">
                  <div class="vb-client-primary">
                    <template v-if="log.client_name">
                      {{ log.client_name }}<span v-if="log.client_version">/{{ log.client_version }}</span>
                    </template>
                    <span v-else>—</span>
                  </div>
                  <div v-if="log.client_ip || (log.user_agent && log.user_agent !== `${log.client_name}/${log.client_version}`)" class="vb-sub-tiny vb-mono">
                    {{ log.client_ip || log.user_agent }}
                  </div>
                </td>
                <td>
                  <div v-if="formatLogProjects(log)" class="vb-strong">
                    {{ formatLogProjects(log) }}
                  </div>
                  <div class="vb-sub-mono vb-mono" :title="log.target_path || log.query_preview">
                    {{ log.target_path || log.query_preview || '—' }}
                  </div>
                  <div v-if="buildRowDiagnosticTags(log).length" class="vb-diag-mini-tags">
                    <span
                      v-for="tag in buildRowDiagnosticTags(log)"
                      :key="tag.text"
                      class="vb-diag-tag"
                      :class="tag.tone"
                    >
                      {{ tag.text }}
                    </span>
                  </div>
                </td>
                <td class="vb-mono">
                  <div :class="{ 'vb-slow-ms': log.latency_ms >= 1000 }">{{ log.latency_ms }} ms</div>
                  <div v-if="log.response_bytes" class="vb-sub-tiny">{{ formatBytes(log.response_bytes) }}</div>
                </td>
                <td>
                  <span class="vb-log-st" :class="log.ok ? 'is-ok' : 'is-err'">
                    {{ log.ok ? '成功' : (log.error_code || '失败') }}
                  </span>
                </td>
                <td @click.stop>
                  <div class="vb-row-actions">
                    <button
                      type="button"
                      class="vb-btn vb-btn--sm"
                      @click="openMcpDetail(log)"
                    >
                      详情
                    </button>
                    <button
                      type="button"
                      class="vb-icon-action"
                      aria-label="下载该条调用的排障 JSON"
                      title="下载该条调用的排障包 (.json)"
                      @click="handleDownloadDiagnostics('json', log.id)"
                    >
                      <Download :size="13" :stroke-width="2" />
                    </button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>

          <button
            v-if="mcpLogsData?.has_more"
            type="button"
            class="vb-more-btn"
            :disabled="loadingMcpLogs"
            @click="loadMcpLogs(false)"
          >
            {{ loadingMcpLogs ? '加载中…' : `加载更多调用记录（已加载 ${mcpLogs.length} / ${mcpLogsData.total}）` }}
          </button>
        </div>
      </section>
    </div>

    <!-- MCP Invocation Diagnostic Detail Modal -->
    <VibeModal
      :open="Boolean(selectedMcpLog)"
      :title="selectedMcpLog ? `MCP 调用诊断 · ${selectedMcpLog.tool_name}` : 'MCP 调用诊断'"
      :subtitle="selectedMcpLog ? `ReqID: ${selectedMcpLog.request_id || `#${selectedMcpLog.id}`} · ${formatTime(selectedMcpLog.created_at)} · ${selectedMcpLog.latency_ms} ms · ${formatBytes(selectedMcpLog.response_bytes || 0)}` : ''"
      width="820px"
      @close="selectedMcpLog = null"
    >
      <div v-if="selectedMcpLog" class="vb-diag-modal-body">
        <!-- Metadata 4-card summary -->
        <div class="vb-diag-meta-grid">
          <div class="vb-diag-meta-card">
            <span class="vb-diag-meta-lbl">调用方与凭证</span>
            <strong class="vb-diag-meta-val">{{ selectedMcpLog.user_name }}</strong>
            <span class="vb-diag-meta-sub vb-mono">凭证名: {{ selectedMcpLog.credential_name || '—' }} · {{ selectedMcpLog.token_prefix || '—' }}</span>
          </div>
          <div class="vb-diag-meta-card">
            <span class="vb-diag-meta-lbl">客户端与网络</span>
            <strong class="vb-diag-meta-val">
              {{ selectedMcpLog.client_name || '—' }}<template v-if="selectedMcpLog.client_version">/{{ selectedMcpLog.client_version }}</template>
            </strong>
            <span class="vb-diag-meta-sub vb-mono">
              IP: {{ selectedMcpLog.client_ip || '—' }} · 协议: {{ selectedMcpLog.mcp_protocol_version || '—' }}
            </span>
            <span v-if="selectedMcpLog.user_agent" class="vb-diag-meta-sub vb-mono" :title="selectedMcpLog.user_agent">
              UA: {{ selectedMcpLog.user_agent }}
            </span>
          </div>
          <div class="vb-diag-meta-card">
            <span class="vb-diag-meta-lbl">项目与目标</span>
            <strong class="vb-diag-meta-val">{{ formatLogProjects(selectedMcpLog) || '全授权范围 / 无指定项目' }}</strong>
            <span class="vb-diag-meta-sub vb-mono">{{ selectedMcpLog.target_path || selectedMcpLog.query_preview || '—' }}</span>
          </div>
          <div class="vb-diag-meta-card">
            <span class="vb-diag-meta-lbl">执行结果与响应体积</span>
            <div class="vb-diag-status-line">
              <span class="vb-log-st" :class="selectedMcpLog.ok ? 'is-ok' : 'is-err'">
                {{ selectedMcpLog.ok ? '执行成功' : (selectedMcpLog.error_code || '执行异常') }}
              </span>
              <strong class="vb-mono">{{ selectedMcpLog.latency_ms }} ms</strong>
            </div>
            <span class="vb-diag-meta-sub vb-mono">响应载荷 {{ formatBytes(selectedMcpLog.response_bytes || 0) }}</span>
          </div>
        </div>

        <!-- Stage Timings Waterfall (for kb_search) -->
        <div v-if="selectedTimings.length" class="vb-diag-section">
          <div class="vb-diag-sec-head">
            <h4>检索分阶段耗时拆解</h4>
            <span class="vb-mono vb-muted">
              总计 {{ selectedMcpLog.response_summary?.timings_ms?.total_ms ?? selectedMcpLog.latency_ms }} ms
            </span>
          </div>
          <div class="vb-waterfall-bar">
            <div
              v-for="seg in selectedTimings"
              :key="seg.key"
              class="vb-wf-seg"
              :style="{ width: `${seg.pct}%`, background: seg.color }"
              :title="`${seg.label}: ${seg.ms} ms`"
            />
          </div>
          <div class="vb-waterfall-legend">
            <span v-for="seg in selectedTimings" :key="seg.key" class="vb-wf-item vb-mono">
              <i class="vb-wf-dot" :style="{ background: seg.color }" />
              {{ seg.label }} <strong>{{ seg.ms }} ms</strong>
            </span>
          </div>
          <div v-if="selectedMcpLog.response_summary?.recall_stats" class="vb-recall-strip vb-mono">
            <span>词法召回 {{ selectedMcpLog.response_summary.recall_stats.lex_hits }}</span>
            <span>精确命中 {{ selectedMcpLog.response_summary.recall_stats.exact_hits }}</span>
            <span>向量召回 {{ selectedMcpLog.response_summary.recall_stats.vec_hits }}</span>
            <span>Rerank {{ selectedMcpLog.response_summary.recall_stats.rerank_used ? '已生效' : '未启用' }}</span>
            <span v-if="selectedMcpLog.response_summary.mode_used">模式 {{ selectedMcpLog.response_summary.mode_used }}</span>
          </div>
        </div>

        <!-- Error / Degradation Diagnostic Box -->
        <div
          v-if="!selectedMcpLog.ok || selectedMcpLog.response_summary?.degraded || selectedMcpLog.response_summary?.recall_stats?.rerank_error"
          class="vb-diag-err-box"
        >
          <div class="vb-diag-err-title">
            <CircleAlert :size="14" :stroke-width="2" />
            <span>
              {{ !selectedMcpLog.ok ? `调用失败 (${selectedMcpLog.error_code || 'error'})` : '检索链路触发降级 / 精排异常' }}
            </span>
          </div>
          <p v-if="selectedMcpLog.error_message" class="vb-diag-err-msg">{{ selectedMcpLog.error_message }}</p>
          <p v-if="selectedMcpLog.response_summary?.degraded" class="vb-diag-err-msg">
            Embedding 降级原因：{{ selectedMcpLog.response_summary.degraded }}
          </p>
          <p v-if="selectedMcpLog.response_summary?.recall_stats?.rerank_error" class="vb-diag-err-msg">
            Rerank 异常：{{ selectedMcpLog.response_summary.recall_stats.rerank_error }}
          </p>
          <pre v-if="selectedMcpLog.error_details && Object.keys(selectedMcpLog.error_details).length" class="vb-json-pre vb-mono">{{ formatJson(selectedMcpLog.error_details) }}</pre>
        </div>

        <!-- Request Args JSON -->
        <div class="vb-diag-section">
          <div class="vb-diag-sec-head">
            <h4>调用入参快照（Request Args）</h4>
            <button type="button" class="vb-btn vb-btn--sm" @click="copyText(formatJson(selectedMcpLog.request_args || {}), '已复制入参 JSON')">
              <Copy :size="12" :stroke-width="2" />
              <span>复制</span>
            </button>
          </div>
          <pre class="vb-json-pre vb-mono">{{ formatJson(selectedMcpLog.request_args || {}) }}</pre>
        </div>

        <!-- Response Summary JSON -->
        <div class="vb-diag-section">
          <div class="vb-diag-sec-head">
            <h4>返回诊断摘要（Response Summary）</h4>
            <button type="button" class="vb-btn vb-btn--sm" @click="copyText(formatJson(selectedMcpLog.response_summary || {}), '已复制返回摘要 JSON')">
              <Copy :size="12" :stroke-width="2" />
              <span>复制</span>
            </button>
          </div>
          <pre class="vb-json-pre vb-mono">{{ formatJson(selectedMcpLog.response_summary || {}) }}</pre>
        </div>
      </div>

      <template #footer>
        <button
          v-if="selectedMcpLog"
          type="button"
          class="vb-btn vb-btn--sm"
          @click="copyText(formatJson(selectedMcpLog), '已复制单条完整排障 JSON')"
        >
          <Copy :size="13" :stroke-width="2" />
          <span>复制 JSON</span>
        </button>
        <button
          v-if="selectedMcpLog"
          type="button"
          class="vb-btn vb-btn--sm"
          @click="handleDownloadDiagnostics('md', selectedMcpLog.id)"
        >
          <FileDown :size="13" :stroke-width="2" />
          <span>下载 .md</span>
        </button>
        <button
          v-if="selectedMcpLog"
          type="button"
          class="vb-btn vb-btn--primary vb-btn--sm"
          @click="handleDownloadDiagnostics('json', selectedMcpLog.id)"
        >
          <Download :size="13" :stroke-width="2" />
          <span>下载单条排障包 (.json)</span>
        </button>
        <button type="button" class="vb-btn vb-btn--sm" @click="selectedMcpLog = null">关闭</button>
      </template>
    </VibeModal>

    <!-- Manual MCP Audit Log Prune Modal (a80646 exclusive) -->
    <VibeModal
      :open="pruneModal.open"
      title="主动清理 MCP 审计日志"
      subtitle="先实时预览精确待删条数，确认后再执行分批清理（不可撤销，不设自动清理）"
      width="520px"
      @close="pruneModal.open = false"
    >
      <div class="vb-prune-body">
        <div v-if="mcpStorage" class="vb-prune-current vb-mono">
          <span>当前总计 <strong>{{ mcpStorage.total_rows.toLocaleString() }}</strong> 条</span>
          <span>表体积 <strong>{{ mcpStorage.table_mb.toFixed(2) }} MB</strong></span>
          <span v-if="mcpStorage.oldest_at">最早 {{ formatDateShort(mcpStorage.oldest_at) }}</span>
        </div>

        <div class="vb-prune-presets">
          <button
            v-for="opt in prunePresets"
            :key="opt.key"
            type="button"
            class="vb-preset-btn"
            :class="{ 'is-active': pruneModal.preset === opt.key }"
            @click="selectPrunePreset(opt.key)"
          >
            {{ opt.label }}
          </button>
        </div>

        <div v-if="pruneModal.preset === 'before_date'" class="vb-prune-date-row">
          <label class="vb-prune-date-label" for="vb-prune-date-input">清理该日期之前的全部日志（不含当日）：</label>
          <input
            id="vb-prune-date-input"
            v-model="pruneModal.beforeDate"
            type="date"
            class="vb-date-input vb-mono"
            @change="runPrunePreview"
          />
        </div>

        <div class="vb-prune-preview" :class="{ 'is-danger': (prunePreview?.matched_count || 0) > 0 }">
          <div v-if="prunePreviewLoading" class="vb-muted">正在统计待清理条数…</div>
          <div v-else-if="prunePreviewError" class="vb-diag-err-msg">{{ prunePreviewError }}</div>
          <template v-else-if="prunePreview">
            <div class="vb-prune-preview-row">
              <span>预计永久删除</span>
              <strong class="vb-prune-del-num vb-mono">{{ (prunePreview.matched_count || 0).toLocaleString() }} 条</strong>
            </div>
            <div class="vb-prune-preview-row">
              <span>清理后将保留</span>
              <strong class="vb-mono">{{ prunePreview.remaining_count.toLocaleString() }} 条</strong>
            </div>
            <div v-if="prunePreview.cutoff_at" class="vb-prune-preview-sub vb-mono">
              清理范围：创建时间早于 {{ formatTime(prunePreview.cutoff_at) }}
            </div>
            <div v-else-if="prunePreview.scope === 'all'" class="vb-prune-preview-sub">
              清理范围：清空全部历史 MCP 调用审计日志
            </div>
          </template>
        </div>
      </div>

      <template #footer>
        <button type="button" class="vb-btn" @click="pruneModal.open = false">取消</button>
        <button
          type="button"
          class="vb-btn vb-btn--danger"
          :disabled="pruningLogs || prunePreviewLoading || !prunePreview || (prunePreview.matched_count || 0) <= 0"
          @click="confirmPruneLogs"
        >
          <Trash2 :size="13" :stroke-width="2" />
          <span>
            {{
              pruningLogs
                ? '清理中…'
                : ((prunePreview?.matched_count || 0) > 0
                    ? `确认永久清理 ${(prunePreview?.matched_count || 0).toLocaleString()} 条`
                    : '当前范围无待清理记录')
            }}
          </span>
        </button>
      </template>
    </VibeModal>

    <!-- Rollback / Resurrect Confirmation Modal -->
    <VibeModal
      :open="rollbackModal.open"
      :title="rollbackModal.isResurrect ? '确认 1 秒复活已删除文档' : '确认审计回滚'"
      :subtitle="`目标文档：${rollbackModal.path}，恢复至 rev ${rollbackModal.targetRev}`"
      width="480px"
      @close="rollbackModal.open = false"
    >
      <VibeInput
        v-model="rollbackModal.reason"
        label="审计操作说明"
        placeholder="记录本次回滚或复活原因"
      />
      <template #footer>
        <button type="button" class="vb-btn" @click="rollbackModal.open = false">取消</button>
        <button type="button" class="vb-btn vb-btn--primary" :disabled="rollingBack" @click="confirmRollback">
          {{ rollingBack ? '执行中…' : (rollbackModal.isResurrect ? '立即 1 秒复活' : '确认回滚') }}
        </button>
      </template>
    </VibeModal>
    <!-- Knowledge Blind Spots Modal -->
    <BlindSpotsModal
      :open="blindSpotsOpen"
      :project-id="projectId"
      @close="blindSpotsOpen = false"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import {
  ArchiveRestore,
  CircleAlert,
  Compass,
  Copy,
  Database,
  Download,
  FileDown,
  History,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  Terminal,
  Trash2,
} from '@/components/icons/lucide'
import VibeInput from './VibeInput.vue'
import VibeSelect, { type VibeSelectOption } from './VibeSelect.vue'
import VibeModal from './VibeModal.vue'
import VibeDiffViewer from './VibeDiffViewer.vue'
import BlindSpotsModal from './BlindSpotsModal.vue'
import {
  downloadMcpAuditDiagnostics,
  fetchMcpAuditLogs,
  fetchProjectAudit,
  pruneMcpAuditLogs,
  revertKbDocument,
  type KbDeletedDocumentItem,
  type KbProjectAuditResponse,
  type McpAuditPruneResponse,
  type KbRevisionItem,
  type McpAuditLogItem,
  type McpAuditLogsResponse,
} from '../api'

const props = defineProps<{
  projectId: number
  canViewAudit: boolean
}>()

const emit = defineEmits<{
  openDoc: [payload: { path: string; rev: number }]
  docsMutated: []
}>()

const subTab = ref<'changes' | 'trash' | 'mcp'>('changes')
const loadingAudit = ref(false)
const loadingMcpLogs = ref(false)
const rollingBack = ref(false)
const errorMsg = ref('')

const auditData = ref<KbProjectAuditResponse | null>(null)
const revisions = ref<KbRevisionItem[]>([])
const deletedDocs = computed<KbDeletedDocumentItem[]>(() => auditData.value?.deleted_documents || [])
const expandedDiffs = ref<Set<string>>(new Set())

const mcpLogsData = ref<McpAuditLogsResponse | null>(null)
const blindSpotsOpen = ref(false)
const mcpLogs = ref<McpAuditLogItem[]>([])
const selectedMcpLog = ref<McpAuditLogItem | null>(null)
const exportingDiagnostics = ref<'' | 'json' | 'md'>('')

const filters = reactive({
  q: '',
  op: 'all',
  source: 'all' as 'all' | 'web' | 'mcp',
})

const mcpFilters = reactive({
  q: '',
  tool_name: 'all',
  ok: 'all' as 'all' | 'true' | 'false',
  minLatencyMs: 0,
  currentProjectOnly: false,
})

const rollbackModal = reactive({
  open: false,
  path: '',
  targetRev: 0,
  isResurrect: false,
  reason: '',
})

const opOptions: VibeSelectOption<string>[] = [
  { value: 'all', label: '全部操作' },
  { value: 'create', label: '新建 (create)' },
  { value: 'upsert', label: '整篇更新 (upsert)' },
  { value: 'patch', label: '局部补丁 (patch)' },
  { value: 'delete', label: '软删除 (delete)' },
  { value: 'revert', label: '回滚/复活 (revert)' },
]

const sourceOptions: VibeSelectOption<'all' | 'web' | 'mcp'>[] = [
  { value: 'all', label: '全部来源' },
  { value: 'web', label: 'Web / 桌面端人工' },
  { value: 'mcp', label: 'MCP Agent 自动写入' },
]

const mcpToolOptions: VibeSelectOption<string>[] = [
  { value: 'all', label: '全部 MCP 工具' },
  { value: 'kb_search', label: 'kb_search（检索）' },
  { value: 'kb_read', label: 'kb_read（读原文）' },
  { value: 'kb_tree', label: 'kb_tree（浏览目录）' },
  { value: 'kb_projects', label: 'kb_projects（项目列表）' },
  { value: 'kb_upsert', label: 'kb_upsert（新建/覆盖）' },
  { value: 'kb_patch', label: 'kb_patch（局部补丁）' },
  { value: 'kb_delete', label: 'kb_delete（软删除）' },
  { value: 'kb_history', label: 'kb_history（查历史）' },
  { value: 'kb_revert', label: 'kb_revert（回滚）' },
]

const mcpStatusOptions: VibeSelectOption<'all' | 'true' | 'false'>[] = [
  { value: 'all', label: '全部结果' },
  { value: 'true', label: '仅成功' },
  { value: 'false', label: '仅异常/拒答' },
]

const mcpLatencyOptions: VibeSelectOption<number>[] = [
  { value: 0, label: '全部耗时' },
  { value: 500, label: '慢调用 ≥ 500ms' },
  { value: 1500, label: '极慢 ≥ 1500ms' },
]

const selectedTimings = computed(() => {
  const t = selectedMcpLog.value?.response_summary?.timings_ms
  if (!t || typeof t !== 'object') return []
  const defs = [
    { key: 'lexical_ms', label: '词法召回', color: '#0071e3' },
    { key: 'vector_embed_ms', label: 'Query 向量编码', color: '#8b5cf6' },
    { key: 'vector_search_ms', label: '向量检索', color: '#10b981' },
    { key: 'rerank_ms', label: 'Rerank 精排', color: '#f59e0b' },
    { key: 'hydrate_ms', label: '正文装载', color: '#64748b' },
  ]
  const raw = defs
    .map((d) => ({ ...d, ms: Math.max(0, Number(t[d.key] || 0)) }))
    .filter((d) => d.ms > 0)
  const sum = raw.reduce((acc, item) => acc + item.ms, 0)
  if (sum <= 0) return []
  return raw.map((item) => ({
    ...item,
    pct: Math.max(4, Math.round((item.ms / sum) * 100)),
  }))
})

function openMcpDetail(log: McpAuditLogItem) {
  selectedMcpLog.value = log
}

function formatLogProjects(log: McpAuditLogItem): string {
  if (log.project_names && log.project_names.length) {
    if (log.project_names.length <= 2) return log.project_names.join('、')
    return `${log.project_names.slice(0, 2).join('、')} 等 ${log.project_names.length} 个项目`
  }
  if (log.project_name) return log.project_name
  if (log.project_id) return `项目 #${log.project_id}`
  return ''
}

function buildRowDiagnosticTags(log: McpAuditLogItem): Array<{ text: string; tone: string }> {
  const tags: Array<{ text: string; tone: string }> = []
  const rs = log.response_summary || {}
  if (log.tool_name === 'kb_search') {
    if (typeof rs.hit_count === 'number') {
      tags.push({ text: `命中 ${rs.hit_count} 条`, tone: rs.hit_count > 0 ? 'is-neutral' : 'is-warn' })
    }
    if (rs.degraded) tags.push({ text: '向量降级', tone: 'is-err' })
    if (rs.recall_stats?.rerank_error) tags.push({ text: '精排异常', tone: 'is-err' })
    if (Array.isArray(rs.missing_entities) && rs.missing_entities.length) {
      tags.push({ text: `缺实体 ${rs.missing_entities.length}`, tone: 'is-warn' })
    }
  } else if (log.tool_name === 'kb_read') {
    if (rs.rev) tags.push({ text: `rev ${rs.rev}`, tone: 'is-neutral' })
    if (rs.truncated) tags.push({ text: '已截断', tone: 'is-warn' })
  } else if (log.tool_name === 'kb_tree') {
    if (typeof rs.total_docs === 'number') tags.push({ text: `${rs.total_docs} 篇`, tone: 'is-neutral' })
  }
  if (!log.ok && log.error_message) {
    tags.push({ text: log.error_message.slice(0, 36), tone: 'is-err' })
  }
  return tags
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

function formatJson(obj: any): string {
  try {
    return JSON.stringify(obj, null, 2)
  } catch {
    return String(obj)
  }
}

async function copyText(text: string, toastTitle: string) {
  try {
    await navigator.clipboard.writeText(text)
    window.$toast?.({ title: toastTitle, type: 'success' })
  } catch {
    window.$toast?.({ title: '复制失败，请手动选中复制', type: 'error' })
  }
}

async function handleDownloadDiagnostics(format: 'json' | 'md', logId?: number) {
  if (!props.canViewAudit) return
  exportingDiagnostics.value = format
  try {
    const { blob, filename } = await downloadMcpAuditDiagnostics({
      format,
      log_id: logId,
      tool_name: logId ? undefined : mcpFilters.tool_name,
      ok: logId ? undefined : mcpFilters.ok,
      project_id: !logId && mcpFilters.currentProjectOnly && props.projectId ? props.projectId : undefined,
      q: logId ? undefined : mcpFilters.q.trim() || undefined,
      min_latency_ms: logId ? undefined : mcpFilters.minLatencyMs || undefined,
      limit: 100,
    })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    document.body.appendChild(a)
    a.click()
    a.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    window.$toast?.({ title: `已导出排障文件：${filename}`, type: 'success' })
  } catch (err: any) {
    window.$toast?.({ title: err?.message || '下载排障包失败', type: 'error' })
  } finally {
    exportingDiagnostics.value = ''
  }
}

function toggleExpandDiff(key: string | number) {
  const k = String(key)
  const next = new Set(expandedDiffs.value)
  if (next.has(k)) next.delete(k)
  else next.add(k)
  expandedDiffs.value = next
}

async function loadProjectAudit(reset = true) {
  if (!props.canViewAudit || !props.projectId) return
  loadingAudit.value = true
  errorMsg.value = ''
  try {
    const offset = reset ? 0 : revisions.value.length
    const res = await fetchProjectAudit(props.projectId, {
      q: filters.q.trim() || undefined,
      op: filters.op,
      source: filters.source,
      limit: 40,
      offset,
    })
    auditData.value = res
    revisions.value = reset ? res.revisions : [...revisions.value, ...res.revisions]
    if (reset && res.revisions.length) {
      // Auto-expand latest revision diff for immediate audit clarity
      const firstKey = String(res.revisions[0].id || `${res.revisions[0].path}-${res.revisions[0].rev}`)
      expandedDiffs.value = new Set([firstKey])
    }
  } catch (err: any) {
    errorMsg.value = err?.message || '加载审计数据失败'
  } finally {
    loadingAudit.value = false
  }
}

async function loadMcpLogs(reset = true) {
  if (!props.canViewAudit) return
  loadingMcpLogs.value = true
  errorMsg.value = ''
  try {
    const offset = reset ? 0 : mcpLogs.value.length
    const res = await fetchMcpAuditLogs({
      tool_name: mcpFilters.tool_name,
      ok: mcpFilters.ok,
      project_id: mcpFilters.currentProjectOnly && props.projectId ? props.projectId : undefined,
      q: mcpFilters.q.trim() || undefined,
      min_latency_ms: mcpFilters.minLatencyMs || undefined,
      limit: 50,
      offset,
    })
    mcpLogsData.value = res
    mcpLogs.value = reset ? res.logs : [...mcpLogs.value, ...res.logs]
  } catch (err: any) {
    errorMsg.value = err?.message || '加载 MCP 调用审计失败'
  } finally {
    loadingMcpLogs.value = false
  }
}

const mcpStorage = computed(() => mcpLogsData.value?.storage || null)

type PrunePresetKey = '180d' | '90d' | '30d' | 'before_date' | 'all'
const prunePresets: Array<{ key: PrunePresetKey; label: string }> = [
  { key: '180d', label: '清理 180 天前' },
  { key: '90d', label: '清理 90 天前' },
  { key: '30d', label: '清理 30 天前' },
  { key: 'before_date', label: '指定日期之前' },
  { key: 'all', label: '清空全部' },
]

const pruneModal = reactive<{ open: boolean; preset: PrunePresetKey; beforeDate: string }>({
  open: false,
  preset: '90d',
  beforeDate: new Date(Date.now() - 30 * 86400_000).toISOString().slice(0, 10),
})
const prunePreview = ref<McpAuditPruneResponse | null>(null)
const prunePreviewLoading = ref(false)
const prunePreviewError = ref('')
const pruningLogs = ref(false)

function formatDateShort(iso?: string | null): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return String(iso).slice(0, 10)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function buildPrunePayload(dryRun: boolean): {
  scope: 'older_than_days' | 'before_date' | 'all'
  days?: number
  before_date?: string
  dry_run: boolean
} {
  if (pruneModal.preset === '180d') return { scope: 'older_than_days', days: 180, dry_run: dryRun }
  if (pruneModal.preset === '90d') return { scope: 'older_than_days', days: 90, dry_run: dryRun }
  if (pruneModal.preset === '30d') return { scope: 'older_than_days', days: 30, dry_run: dryRun }
  if (pruneModal.preset === 'before_date') {
    return { scope: 'before_date', before_date: pruneModal.beforeDate, dry_run: dryRun }
  }
  return { scope: 'all', dry_run: dryRun }
}

async function runPrunePreview() {
  if (!props.canViewAudit) return
  prunePreviewLoading.value = true
  prunePreviewError.value = ''
  try {
    prunePreview.value = await pruneMcpAuditLogs(buildPrunePayload(true))
  } catch (err: any) {
    prunePreview.value = null
    prunePreviewError.value = err?.message || '统计待清理条数失败'
  } finally {
    prunePreviewLoading.value = false
  }
}

function openPruneModal() {
  pruneModal.open = true
  void runPrunePreview()
}

function selectPrunePreset(key: PrunePresetKey) {
  pruneModal.preset = key
  void runPrunePreview()
}

async function confirmPruneLogs() {
  if (!props.canViewAudit || pruningLogs.value) return
  pruningLogs.value = true
  try {
    const res = await pruneMcpAuditLogs(buildPrunePayload(false))
    pruneModal.open = false
    window.$toast?.({
      title: `已清理 ${(res.deleted_count || 0).toLocaleString()} 条 MCP 审计日志，剩余 ${res.remaining_count.toLocaleString()} 条`,
      type: 'success',
    })
    await loadMcpLogs(true)
  } catch (err: any) {
    window.$toast?.({ title: err?.message || '清理审计日志失败', type: 'error' })
  } finally {
    pruningLogs.value = false
  }
}

function switchToMcpLogs() {
  subTab.value = 'mcp'
  if (!mcpLogsData.value) void loadMcpLogs(true)
}

function openRollbackModal(path: string, targetRev: number, isResurrect: boolean) {
  rollbackModal.path = path
  rollbackModal.targetRev = targetRev
  rollbackModal.isResurrect = isResurrect
  rollbackModal.reason = isResurrect
    ? `审计中心 1 秒复活（rev ${targetRev}）`
    : `审计中心回滚至 rev ${targetRev}`
  rollbackModal.open = true
}

async function confirmRollback() {
  if (!props.projectId || !rollbackModal.path) return
  rollingBack.value = true
  errorMsg.value = ''
  try {
    await revertKbDocument(
      props.projectId,
      rollbackModal.path,
      rollbackModal.targetRev,
      rollbackModal.reason.trim(),
    )
    rollbackModal.open = false
    window.$toast?.({
      title: rollbackModal.isResurrect ? '文档已 1 秒复活并重新入库索引' : '文档已 1 秒回滚',
      type: 'success',
    })
    emit('docsMutated')
    await loadProjectAudit(true)
  } catch (err: any) {
    errorMsg.value = err?.message || '回滚执行失败'
  } finally {
    rollingBack.value = false
  }
}

function opLabel(op: string): string {
  const map: Record<string, string> = {
    create: '新建',
    upsert: '更新',
    patch: '局部改',
    delete: '删除',
    revert: '回滚',
  }
  return map[op] || op
}

function formatTime(iso: string | null | undefined): string {
  if (!iso) return '—'
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString('zh-CN', { hour12: false })
}

watch(
  () => [props.projectId, props.canViewAudit] as const,
  ([pid, can]) => {
    if (can && pid) {
      void loadProjectAudit(true)
      if (subTab.value === 'mcp' && mcpFilters.currentProjectOnly) {
        void loadMcpLogs(true)
      }
    }
  },
  { immediate: true },
)
</script>

<style scoped lang="scss">
.vb-audit-page {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  background: #f5f5f7;
  padding: 24px 28px 56px;
}

.vb-audit-locked {
  max-width: 460px;
  margin: 80px auto;
  padding: 36px 28px;
  border-radius: 16px;
  background: #ffffff;
  text-align: center;
  color: rgba(0, 0, 0, 0.52);

  h2 {
    margin: 12px 0 6px;
    font-size: 18px;
    color: #1d1d1f;
  }

  p {
    margin: 0;
    font-size: 13px;
    line-height: 1.55;
  }
}

.vb-audit-container {
  max-width: 1120px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.vb-audit-head-card {
  background: #1d1d1f;
  color: #ffffff;
  border-radius: 16px;
  padding: 22px 24px;
  box-shadow: 3px 5px 30px 0px rgba(0, 0, 0, 0.14);
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.vb-audit-head-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
}

.vb-audit-eyebrow {
  display: inline-block;
  font-size: 10.5px;
  font-weight: 700;
  letter-spacing: 0.1em;
  color: #6ee7b7;
  margin-bottom: 4px;
}

.vb-audit-title {
  margin: 0;
  font-family: "SF Pro Display", -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif;
  font-size: 22px;
  font-weight: 600;
  letter-spacing: -0.22px;
  color: #ffffff;
}

.vb-audit-sub {
  margin: 5px 0 0;
  font-size: 12.8px;
  color: rgba(255, 255, 255, 0.62);
}

.vb-audit-head-controls {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.vb-blindspot-hero-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 36px;
  padding: 0 14px;
  border-radius: 980px;
  border: 1px solid rgba(251, 191, 36, 0.42);
  background: rgba(251, 191, 36, 0.14);
  color: #fde68a;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
  transition: background-color 0.15s ease, border-color 0.15s ease;

  &:hover {
    background: rgba(251, 191, 36, 0.24);
    border-color: rgba(251, 191, 36, 0.68);
    color: #fef3c7;
  }
}

.vb-audit-subtabs {
  display: inline-flex;
  gap: 4px;
  padding: 3px;
  border-radius: 980px;
  background: rgba(255, 255, 255, 0.1);
}

.vb-subtab {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 30px;
  padding: 0 13px;
  border: 0;
  border-radius: 980px;
  background: transparent;
  color: rgba(255, 255, 255, 0.72);
  font-size: 12.5px;
  font-weight: 500;
  cursor: pointer;

  &.active {
    background: #0071e3;
    color: #ffffff;
    font-weight: 600;
  }
}

.vb-sub-cnt {
  font-size: 11px;
  padding: 0 6px;
  border-radius: 980px;
  background: rgba(255, 255, 255, 0.16);
}

.vb-audit-kpis {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 12px;
}

.vb-akpi {
  background: #272729;
  border-radius: 11px;
  padding: 13px 15px;
  display: flex;
  flex-direction: column;
  gap: 6px;

  span {
    font-size: 11.5px;
    color: rgba(255, 255, 255, 0.56);
  }

  strong {
    font-size: 22px;
    font-weight: 600;
    color: #ffffff;

    &.is-blue {
      color: #2997ff;
    }

    &.is-emerald {
      color: #6ee7b7;
    }

    &.is-danger {
      color: #fca5a5;
    }
  }
}

.vb-audit-err {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 14px;
  border-radius: 10px;
  background: rgba(217, 45, 32, 0.09);
  color: #b42318;
  font-size: 13px;
}

.vb-audit-panel {
  background: #ffffff;
  border-radius: 14px;
  padding: 18px 20px;
  box-shadow: 0 2px 14px rgba(0, 0, 0, 0.04);
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.vb-audit-filters {
  display: grid;
  grid-template-columns: 1.5fr 1fr 1fr auto;
  gap: 10px;
  align-items: center;

  &.vb-mcp-filters {
    grid-template-columns: 1.2fr 1fr auto auto;
  }
}

.vb-scope-only-chk {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12.5px;
  color: rgba(0, 0, 0, 0.72);
  white-space: nowrap;
  cursor: pointer;

  input {
    accent-color: #0071e3;
  }
}

.vb-rev-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.vb-audit-rev-card {
  border-radius: 12px;
  border: 1px solid rgba(0, 0, 0, 0.07);
  overflow: hidden;
  background: #ffffff;
}

.vb-audit-rev-hdr {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  padding: 10px 14px;
  background: #fafafc;
  border-bottom: 1px solid rgba(0, 0, 0, 0.05);
}

.vb-rev-left,
.vb-rev-right {
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
}

.vb-rev-badge {
  font-size: 11px;
  font-weight: 600;
  padding: 2px 8px;
  border-radius: 980px;
  background: #ededf2;
  color: #1d1d1f;
}

.vb-op-badge {
  font-size: 11px;
  font-weight: 600;
  padding: 2px 8px;
  border-radius: 980px;
  background: rgba(0, 0, 0, 0.06);
  color: #1d1d1f;

  &.is-create {
    background: rgba(16, 185, 129, 0.14);
    color: #065f46;
  }

  &.is-delete {
    background: rgba(217, 45, 32, 0.1);
    color: #b42318;
  }

  &.is-revert {
    background: rgba(0, 113, 227, 0.12);
    color: #0066cc;
  }
}

.vb-src-badge {
  font-size: 11px;
  font-weight: 600;
  padding: 2px 8px;
  border-radius: 980px;

  &.is-mcp {
    background: rgba(0, 113, 227, 0.12);
    color: #0066cc;
  }

  &.is-web {
    background: rgba(0, 0, 0, 0.06);
    color: rgba(0, 0, 0, 0.68);
  }
}

.vb-cred-tag {
  font-size: 11px;
  padding: 2px 7px;
  border-radius: 6px;
  background: rgba(16, 185, 129, 0.12);
  color: #065f46;
}

.vb-path-link {
  border: 0;
  background: transparent;
  padding: 0;
  color: #0066cc;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;

  &:hover {
    text-decoration: underline;
  }
}

.vb-actor {
  font-size: 12px;
  font-weight: 500;
  color: rgba(0, 0, 0, 0.72);
}

.vb-time {
  font-size: 11.5px;
  color: rgba(0, 0, 0, 0.44);
}

.vb-rev-summary-line {
  padding: 9px 14px;
  font-size: 12.5px;
  color: rgba(0, 0, 0, 0.72);
}

.vb-rev-title {
  font-weight: 600;
  color: #1d1d1f;
}

.vb-rev-reason {
  margin-left: 6px;
  color: rgba(0, 0, 0, 0.56);
}

.vb-rev-diff-box {
  padding: 0 12px 12px;
}

.vb-tool-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.vb-tool-chip {
  font-size: 11.5px;
  padding: 3px 10px;
  border-radius: 980px;
  background: #f5f5f7;
  color: rgba(0, 0, 0, 0.72);

  strong {
    margin-left: 4px;
    color: #0071e3;
  }
}

.vb-table-wrap {
  overflow-x: auto;
}

.vb-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 12.5px;

  th,
  td {
    text-align: left;
    padding: 11px 10px;
    border-bottom: 1px solid rgba(0, 0, 0, 0.06);
  }

  th {
    font-size: 11.5px;
    font-weight: 600;
    color: rgba(0, 0, 0, 0.48);
    white-space: nowrap;
  }
}

.vb-strong {
  font-weight: 600;
  color: #1d1d1f;
}

.vb-sub-mono {
  margin-top: 2px;
  font-size: 11.5px;
  color: rgba(0, 0, 0, 0.46);
  max-width: 280px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.vb-tool-pill {
  font-size: 11.5px;
  padding: 2px 8px;
  border-radius: 6px;
  background: rgba(0, 113, 227, 0.09);
  color: #0066cc;
  font-weight: 600;
}

.vb-log-st {
  font-size: 11px;
  font-weight: 600;
  padding: 2px 8px;
  border-radius: 980px;

  &.is-ok {
    background: rgba(16, 185, 129, 0.14);
    color: #059669;
  }

  &.is-err {
    background: rgba(217, 45, 32, 0.1);
    color: #b42318;
  }
}

.vb-row-actions {
  display: flex;
  align-items: center;
  gap: 6px;
}

.vb-mcp-toolbar {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.vb-mcp-filter-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.vb-mcp-search {
  flex: 1 1 240px;
  min-width: 200px;
}

.vb-mcp-action-row {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 8px;
}

.vb-tool-tip {
  margin-left: auto;
  font-size: 11.5px;
  color: rgba(0, 0, 0, 0.45);
}

.vb-table--interactive tbody tr.vb-clickable-row {
  cursor: pointer;
  transition: background 0.14s ease;

  &:hover {
    background: rgba(0, 113, 227, 0.045);
  }

  &.is-error-row {
    background: rgba(217, 45, 32, 0.03);

    &:hover {
      background: rgba(217, 45, 32, 0.065);
    }
  }
}

.vb-sub-tiny {
  margin-top: 2px;
  font-size: 10.5px;
  color: rgba(0, 0, 0, 0.4);
  max-width: 190px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.vb-client-primary {
  font-weight: 500;
  color: #1d1d1f;
  font-size: 12px;
}

.vb-slow-ms {
  color: #c2410c;
  font-weight: 700;
}

.vb-diag-mini-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 4px;
}

.vb-diag-tag {
  font-size: 10.5px;
  padding: 1px 6px;
  border-radius: 5px;
  font-weight: 600;

  &.is-neutral {
    background: rgba(0, 0, 0, 0.06);
    color: rgba(0, 0, 0, 0.62);
  }

  &.is-warn {
    background: rgba(245, 158, 11, 0.14);
    color: #b45309;
  }

  &.is-err {
    background: rgba(217, 45, 32, 0.1);
    color: #b42318;
  }
}

.vb-icon-action {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border-radius: 7px;
  border: 1px solid rgba(0, 0, 0, 0.1);
  background: #ffffff;
  color: rgba(0, 0, 0, 0.62);
  cursor: pointer;

  &:hover {
    border-color: rgba(0, 113, 227, 0.4);
    color: #0071e3;
    background: rgba(0, 113, 227, 0.06);
  }
}

.vb-diag-modal-body {
  display: flex;
  flex-direction: column;
  gap: 14px;
  max-height: 68vh;
  overflow-y: auto;
  padding-right: 4px;
}

.vb-diag-meta-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 10px;
}

.vb-diag-meta-card {
  padding: 11px 13px;
  border-radius: 10px;
  background: #f5f5f7;
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.vb-diag-meta-lbl {
  font-size: 11px;
  font-weight: 600;
  color: rgba(0, 0, 0, 0.45);
}

.vb-diag-meta-val {
  font-size: 13px;
  font-weight: 600;
  color: #1d1d1f;
  word-break: break-all;
}

.vb-diag-meta-sub {
  font-size: 11px;
  color: rgba(0, 0, 0, 0.54);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.vb-diag-status-line {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
}

.vb-diag-section {
  display: flex;
  flex-direction: column;
  gap: 7px;
}

.vb-diag-sec-head {
  display: flex;
  align-items: center;
  justify-content: space-between;

  h4 {
    margin: 0;
    font-size: 12.5px;
    font-weight: 600;
    color: #1d1d1f;
  }
}

.vb-waterfall-bar {
  display: flex;
  width: 100%;
  height: 10px;
  border-radius: 980px;
  overflow: hidden;
  background: #ececef;
  gap: 1px;
}

.vb-wf-seg {
  height: 100%;
  min-width: 4px;
}

.vb-waterfall-legend {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  font-size: 11.5px;
  color: rgba(0, 0, 0, 0.65);
}

.vb-wf-item {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

.vb-wf-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  display: inline-block;
}

.vb-recall-strip {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  padding: 7px 10px;
  border-radius: 8px;
  background: #f5f5f7;
  font-size: 11.5px;
  color: rgba(0, 0, 0, 0.65);
}

.vb-diag-err-box {
  padding: 12px 14px;
  border-radius: 10px;
  background: rgba(217, 45, 32, 0.06);
  border: 1px solid rgba(217, 45, 32, 0.18);
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.vb-diag-err-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12.5px;
  font-weight: 600;
  color: #b42318;
}

.vb-diag-err-msg {
  margin: 0;
  font-size: 12.5px;
  color: #7f1d1d;
  line-height: 1.5;
  white-space: pre-wrap;
  word-break: break-word;
}

.vb-json-pre {
  margin: 0;
  padding: 10px 12px;
  border-radius: 9px;
  background: #1d1d1f;
  color: #e5e7eb;
  font-size: 11.5px;
  line-height: 1.5;
  max-height: 210px;
  overflow: auto;
  white-space: pre-wrap;
  word-break: break-word;
}

.vb-muted {
  color: rgba(0, 0, 0, 0.5);
  font-size: 12px;
}

.vb-more-btn {
  width: 100%;
  height: 34px;
  margin-top: 8px;
  border-radius: 9px;
  border: 1px dashed rgba(0, 0, 0, 0.15);
  background: transparent;
  color: #0066cc;
  font-size: 12.5px;
  font-weight: 500;
  cursor: pointer;

  &:hover {
    background: rgba(0, 113, 227, 0.05);
  }
}

.vb-empty {
  padding: 32px 16px;
  text-align: center;
  border-radius: 10px;
  background: #f5f5f7;
  color: rgba(0, 0, 0, 0.48);
  font-size: 13px;
}

.vb-storage-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 14px;
  margin-bottom: 10px;
  border-radius: 10px;
  border: 1px solid rgba(0, 113, 227, 0.16);
  background: linear-gradient(180deg, rgba(0, 113, 227, 0.04) 0%, rgba(245, 245, 247, 0.7) 100%);
  flex-wrap: wrap;
}

.vb-storage-main {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.vb-storage-head {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  font-size: 12.5px;
  color: #1d1d1f;
}

.vb-storage-title {
  font-weight: 600;
}

.vb-storage-metric strong {
  color: #0066cc;
}

.vb-storage-range {
  font-size: 11.5px;
  color: rgba(0, 0, 0, 0.52);
}

.vb-storage-buckets {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.vb-bucket-pill {
  font-size: 11.5px;
  padding: 2px 8px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.85);
  border: 1px solid rgba(0, 0, 0, 0.08);
  color: rgba(0, 0, 0, 0.68);
}

.vb-btn--danger {
  background: #fff1f2;
  color: #be123c;
  border-color: rgba(190, 18, 60, 0.28);

  &:hover:not(:disabled) {
    background: #ffe4e6;
    border-color: rgba(190, 18, 60, 0.45);
  }
}

.vb-prune-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.vb-prune-current {
  display: flex;
  gap: 14px;
  flex-wrap: wrap;
  padding: 8px 12px;
  border-radius: 8px;
  background: #f5f5f7;
  font-size: 12px;
  color: rgba(0, 0, 0, 0.72);
}

.vb-prune-presets {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.vb-preset-btn {
  padding: 6px 12px;
  border-radius: 8px;
  border: 1px solid rgba(0, 0, 0, 0.14);
  background: #ffffff;
  color: #1d1d1f;
  font-size: 12.5px;
  font-weight: 500;
  cursor: pointer;

  &.is-active {
    background: #0071e3;
    border-color: #0071e3;
    color: #ffffff;
  }
}

.vb-prune-date-row {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.vb-prune-date-label {
  font-size: 12.5px;
  color: rgba(0, 0, 0, 0.72);
}

.vb-date-input {
  height: 32px;
  padding: 0 10px;
  border-radius: 8px;
  border: 1px solid rgba(0, 0, 0, 0.16);
  font-size: 12.5px;
}

.vb-prune-preview {
  padding: 12px 14px;
  border-radius: 10px;
  border: 1px solid rgba(0, 0, 0, 0.1);
  background: #f8fafc;
  display: flex;
  flex-direction: column;
  gap: 6px;

  &.is-danger {
    border-color: rgba(190, 18, 60, 0.25);
    background: #fff1f2;
  }
}

.vb-prune-preview-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 13px;
}

.vb-prune-del-num {
  color: #be123c;
  font-size: 15px;
}

.vb-prune-preview-sub {
  font-size: 11.5px;
  color: rgba(0, 0, 0, 0.56);
  margin-top: 2px;
}

.vb-spin {
  animation: vb-spin-kf 0.9s linear infinite;
}

@keyframes vb-spin-kf {
  to {
    transform: rotate(360deg);
  }
}
</style>
