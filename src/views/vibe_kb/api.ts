import { harnessBlobRequest, harnessRequest, HarnessRequestError } from '@/api/harness'
import GlobalStatus from '@/global'

export { HarnessRequestError }

export interface KbPermissions {
  is_admin: boolean
  can_view_audit: boolean
}

export interface KbProjectItem {
  project_id: number
  name: string
  doc_count: number
  updated_at: string | null
}

export interface KbProjectsResponse {
  projects: KbProjectItem[]
  permissions: KbPermissions
}

export interface KbOutlineItem {
  level: number
  title: string
  heading_path?: string[]
  start_line: number
  end_line: number
}

export interface KbTreeDocument {
  path: string
  title: string
  summary: string
  tags: string[]
  rev: number
  is_protected?: boolean
  updated_at: string
  raw_url: string
  outline?: KbOutlineItem[]
  outline_truncated?: boolean
  outline_total?: number
}

export interface KbDirSummaryItem {
  dir: string
  doc_count: number
  sample_titles: string[]
}

export interface KbTreeResponse {
  documents: KbTreeDocument[]
  total_docs: number
  has_more: boolean
}

export interface KbDocumentDetail {
  project_id: number
  path: string
  title: string
  summary: string
  tags?: string[]
  rev: number
  latest_rev: number
  is_latest: boolean
  is_deleted?: boolean
  is_protected?: boolean
  updated_at?: string | null
  updated_by?: number
  updated_by_name?: string
  content_sha256: string
  total_lines: number
  start_line: number
  end_line: number
  content: string
  outline: KbOutlineItem[]
  raw_url: string
}

export interface KbSearchHit {
  project_id: number
  path: string
  title: string
  summary: string
  rev: number
  heading_path: string[]
  start_line: number
  end_line: number
  content: string
  score: number
  channels: string[]
  raw_url: string
}

export interface KbSearchResponse {
  query: string
  mode_used: string
  degraded: string | null
  missing_entities: string[]
  results: KbSearchHit[]
}

export interface KbRevisionItem {
  id?: number
  path: string
  rev: number
  op: 'create' | 'upsert' | 'patch' | 'delete' | 'revert' | string
  title: string
  summary: string
  reason: string
  actor_user_id: number
  actor_name?: string
  actor_username?: string
  source?: 'web' | 'mcp'
  credential_id?: number | null
  credential_name?: string
  token_prefix?: string
  content_sha256?: string
  is_doc_deleted?: boolean
  diff_unified: string
  created_at: string
  raw_url: string
}

export interface KbDeletedDocumentItem {
  document_id: number
  path: string
  title: string
  summary: string
  rev: number
  restore_rev: number
  deleted_at: string | null
  actor_user_id: number
  actor_name: string
  source: 'web' | 'mcp'
  credential_name: string
  reason: string
}

export interface KbProjectAuditResponse {
  project_id: number
  total: number
  has_more: boolean
  stats: {
    total_revisions: number
    mcp_writes: number
    web_writes: number
    deleted_count: number
  }
  revisions: KbRevisionItem[]
  deleted_documents: KbDeletedDocumentItem[]
}

export interface KbGlobalEmbeddingSummary {
  embedding_enabled: boolean
  total_projects: number
  projects_missing: number
  missing_project_ids: number[]
  total_chunks: number
  unique_chunks: number
  embedded_unique_chunks: number
  missing_unique_chunks: number
  coverage_pct: number
  bg_worker_busy: boolean
  bg_worker_pending_count: number
}

export interface KbEmbeddingStatus {
  project_id: number
  active_docs: number
  total_chunks: number
  unique_chunks: number
  embedded_chunks: number
  missing_chunks: number
  coverage_pct: number
  bg_worker_busy: boolean
  bg_worker_pending: boolean
  global_summary?: KbGlobalEmbeddingSummary
  embedding: {
    enabled: boolean
    model: string
    protocol: string
    dim: number
    model_sig: string
    updated_at: string | null
  }
  rerank: {
    enabled: boolean
    model: string
    protocol: string
    updated_at: string | null
  }
}

export interface KbSyncEmbeddingsResult {
  encoded: number
  reused: number
  skipped?: number
  status?: KbEmbeddingStatus
}

export interface KbSyncAllEmbeddingsResult {
  queued_projects: number[]
  queued_count: number
  skipped_disabled: boolean
  global_summary: KbGlobalEmbeddingSummary
  status?: KbEmbeddingStatus
}

export type RetrievalModelRole = 'embedding' | 'rerank'

export interface KbRetrievalConfigItem {
  role: RetrievalModelRole
  enabled: boolean
  protocol: string
  endpoint: string
  has_api_key: boolean
  model: string
  dim: number
  batch_size: number
  timeout_s: number
  options: Record<string, any>
  updated_at: string | null
  auto_queued_count?: number
  auto_queued_projects?: number[]
}

export interface KbRetrievalConfigUpdatePayload {
  enabled: boolean
  protocol: string
  endpoint: string
  api_key?: string
  clear_api_key?: boolean
  model: string
  dim?: number
  batch_size?: number
  timeout_s?: number
  options?: Record<string, any>
}

export interface KbRetrievalTestResult {
  ok: boolean
  role: RetrievalModelRole
  model: string
  protocol: string
  latency_ms: number
  detected_dim?: number
  scores?: number[]
  message: string
}

export interface McpServiceConfig {
  enabled: boolean
  status?: 'enabled' | 'misconfigured' | 'disabled' | string
  public_url?: string
  endpoint_url?: string
  server_name?: string
  token_env_var?: string
  protocol_versions?: string[]
}

export interface McpCredentialItem {
  id: number
  name: string
  token_prefix: string
  scopes: string[]
  status?: 'active' | 'revoked' | 'expired' | string
  is_active?: boolean
  permanent?: boolean
  expires_at: string | null
  last_used_at: string | null
  last_client_name?: string
  last_client_version?: string
  call_count?: number
  created_at: string
  revoked_at?: string | null
}

export interface McpAccessResponse {
  ok: boolean
  permissions?: KbPermissions
  max_active_credentials?: number
  service: McpServiceConfig
  projects: Array<{ id: string; name: string }>
  scope_options: string[]
  default_scopes: string[]
  credentials: McpCredentialItem[]
}

export interface McpAuditLogItem {
  id: number
  request_id?: string
  project_id: number | null
  project_name: string
  project_ids?: number[]
  project_names?: string[]
  user_id: number
  user_name: string
  credential_id: number | null
  credential_name: string
  token_prefix: string
  tool_name: string
  target_path: string
  query_preview: string
  client_name: string
  client_version: string
  user_agent?: string
  client_ip?: string
  mcp_protocol_version?: string
  request_args?: Record<string, any>
  response_summary?: Record<string, any>
  response_bytes?: number
  ok: boolean
  error_code: string
  error_message?: string
  error_details?: Record<string, any>
  latency_ms: number
  created_at: string
}

export interface McpAuditStorageSummary {
  total_rows: number
  oldest_at: string | null
  newest_at: string | null
  table_bytes: number
  table_mb: number
  older_than_30d: number
  older_than_90d: number
  older_than_180d: number
}

export interface McpAuditLogsResponse {
  total: number
  has_more: boolean
  stats: {
    total_calls: number
    success_calls: number
    error_calls: number
    avg_latency_ms: number
    by_tool: Array<{ tool_name: string; count: number }>
  }
  storage?: McpAuditStorageSummary
  logs: McpAuditLogItem[]
}

export interface McpAuditPruneResponse {
  ok: boolean
  dry_run: boolean
  scope: 'older_than_days' | 'before_date' | 'all' | string
  cutoff_at: string | null
  total_before: number
  matched_count?: number
  deleted_count?: number
  remaining_count: number
  storage: McpAuditStorageSummary
}

export function encodeDocPath(path: string): string {
  return path
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/')
}

function withQuery(path: string, params: Record<string, string | number | boolean | undefined | null>): string {
  const qs = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') {
      qs.set(k, String(v))
    }
  }
  const s = qs.toString()
  return s ? `${path}?${s}` : path
}

export function resolveCredentialStatus(item: McpCredentialItem): 'active' | 'revoked' | 'expired' {
  if (item.status === 'active' || item.status === 'revoked' || item.status === 'expired') {
    return item.status
  }
  if (item.revoked_at) return 'revoked'
  if (item.expires_at) {
    const exp = Date.parse(item.expires_at)
    if (!Number.isNaN(exp) && exp <= Date.now()) return 'expired'
  }
  return 'active'
}

export function buildKbShareLink(
  doc: Pick<KbDocumentDetail, 'path' | 'rev' | 'raw_url'>,
  projectId: number,
  range?: { start: number; end: number } | null,
): string {
  const hash = range
    ? `#L${range.start}${range.end > range.start ? `-L${range.end}` : ''}`
    : ''
  if (doc.raw_url && /^https?:\/\//i.test(doc.raw_url)) {
    const cleanBase = doc.raw_url.split('#')[0]
    return `${cleanBase}${hash}`
  }
  const envApiUrl = String(import.meta.env.VITE_API_URL || '').trim()
  let origin = ''
  if (typeof window !== 'undefined' && window.location.origin.startsWith('http')) {
    origin = window.location.origin
  } else if (/^https?:\/\//i.test(envApiUrl)) {
    try {
      origin = new URL(envApiUrl).origin
    } catch {
      origin = ''
    }
  }
  if (!origin) {
    origin = GlobalStatus.get_product_host()
  }
  return `${origin.replace(/\/$/, '')}/kb/${projectId}/doc/${encodeDocPath(doc.path)}?rev=${doc.rev}${hash}`
}

export async function listKbProjectsWithMeta(): Promise<KbProjectsResponse> {
  const res = await harnessRequest<{
    ok: boolean
    projects: KbProjectItem[]
    permissions?: KbPermissions
  }>('GET', '/vibe-kb/projects')
  return {
    projects: res.projects || [],
    permissions: {
      is_admin: Boolean(res.permissions?.is_admin),
      can_view_audit: Boolean(res.permissions?.can_view_audit),
    },
  }
}

export async function listKbProjects(): Promise<KbProjectItem[]> {
  const res = await listKbProjectsWithMeta()
  return res.projects
}

export async function fetchKbTree(
  projectId: number,
  options: { pathPrefix?: string; limit?: number; offset?: number; includeOutline?: boolean } = {},
): Promise<KbTreeResponse> {
  const res = await harnessRequest<{
    ok: boolean
    documents: KbTreeDocument[]
    total_docs?: number
    has_more?: boolean
  }>(
    'GET',
    withQuery(`/vibe-kb/projects/${projectId}/tree`, {
      path_prefix: options.pathPrefix || undefined,
      include_outline: options.includeOutline === false ? 0 : 1,
      limit: options.limit ?? 500,
      offset: options.offset ?? 0,
    }),
  )
  const docs = res.documents || []
  return {
    documents: docs,
    total_docs: res.total_docs ?? docs.length,
    has_more: Boolean(res.has_more),
  }
}

export async function fetchKbDirSummary(
  projectId: number,
  pathPrefix = '',
): Promise<{ total_docs: number; directories: KbDirSummaryItem[] }> {
  const res = await harnessRequest<{
    ok: boolean
    total_docs: number
    directories: KbDirSummaryItem[]
  }>(
    'GET',
    withQuery(`/vibe-kb/projects/${projectId}/tree`, {
      path_prefix: pathPrefix || undefined,
      group_by_dir: 1,
    }),
  )
  return {
    total_docs: res.total_docs || 0,
    directories: res.directories || [],
  }
}

export async function searchKb(
  projectId: number,
  q: string,
  mode: 'hybrid' | 'lexical' | 'exact' = 'hybrid',
  limit = 12,
  pathPrefix = '',
): Promise<KbSearchResponse> {
  const res = await harnessRequest<{
    ok: boolean
    query?: string
    mode_used: string
    degraded: string | null
    missing_entities?: string[]
    results: KbSearchHit[]
  }>(
    'GET',
    withQuery(`/vibe-kb/projects/${projectId}/search`, {
      q,
      mode,
      limit,
      path_prefix: pathPrefix || undefined,
    }),
  )
  return {
    query: res.query || q,
    mode_used: res.mode_used || mode,
    degraded: res.degraded || null,
    missing_entities: res.missing_entities || [],
    results: res.results || [],
  }
}

export async function fetchKbDocument(
  projectId: number,
  path: string,
  rev?: number | null,
): Promise<KbDocumentDetail> {
  return harnessRequest<KbDocumentDetail>(
    'GET',
    withQuery(`/vibe-kb/projects/${projectId}/docs/${encodeDocPath(path)}`, {
      rev: rev || undefined,
    }),
  )
}

export async function setKbDocumentProtection(
  projectId: number,
  path: string,
  isProtected: boolean,
): Promise<{ ok: boolean; project_id: number; path: string; rev: number; is_protected: boolean }> {
  return harnessRequest('POST', `/vibe-kb/projects/${projectId}/protection/${encodeDocPath(path)}`, {
    is_protected: isProtected,
  })
}

export async function fetchKbAssetBlob(projectId: number, assetRef: string): Promise<Blob> {
  const res = await harnessBlobRequest(
    `/vibe-kb/projects/${projectId}/assets/${encodeURIComponent(assetRef)}`,
  )
  return res.blob
}

export async function upsertKbDocument(
  projectId: number,
  path: string,
  payload: {
    title: string
    summary: string
    tags?: string[]
    content_md: string
    base_rev?: number | null
    reason?: string
  },
): Promise<{ path: string; rev: number; content_sha256: string; raw_url: string }> {
  return harnessRequest('PUT', `/vibe-kb/projects/${projectId}/docs/${encodeDocPath(path)}`, payload)
}

export async function deleteKbDocument(
  projectId: number,
  path: string,
  baseRev: number,
  reason = '',
): Promise<{ path: string; deleted_rev: number }> {
  return harnessRequest('DELETE', `/vibe-kb/projects/${projectId}/docs/${encodeDocPath(path)}`, {
    base_rev: baseRev,
    reason,
  })
}

export async function fetchKbHistory(
  projectId: number,
  path?: string,
  limit = 40,
): Promise<KbRevisionItem[]> {
  const res = await harnessRequest<{ ok: boolean; revisions: KbRevisionItem[] }>(
    'GET',
    withQuery(`/vibe-kb/projects/${projectId}/history`, {
      path: path || undefined,
      limit,
    }),
  )
  return res.revisions || []
}

export async function fetchProjectAudit(
  projectId: number,
  params: {
    path?: string
    op?: string
    source?: 'all' | 'web' | 'mcp'
    q?: string
    limit?: number
    offset?: number
  } = {},
): Promise<KbProjectAuditResponse> {
  return harnessRequest<KbProjectAuditResponse>(
    'GET',
    withQuery(`/vibe-kb/projects/${projectId}/audit`, {
      path: params.path || undefined,
      op: params.op && params.op !== 'all' ? params.op : undefined,
      source: params.source && params.source !== 'all' ? params.source : undefined,
      q: params.q || undefined,
      limit: params.limit ?? 40,
      offset: params.offset ?? 0,
    }),
  )
}

export async function revertKbDocument(
  projectId: number,
  path: string,
  targetRev: number,
  reason = '',
): Promise<{ path: string; rev: number; content_sha256: string; raw_url: string }> {
  return harnessRequest('POST', `/vibe-kb/projects/${projectId}/revert/${encodeDocPath(path)}`, {
    target_rev: targetRev,
    reason,
  })
}

export async function downloadKbRaw(projectId: number, path: string, rev?: number | null): Promise<Blob> {
  const res = await harnessBlobRequest(
    withQuery(`/vibe-kb/projects/${projectId}/raw/${encodeDocPath(path)}`, {
      rev: rev || undefined,
      download: 1,
    }),
  )
  return res.blob
}

export async function fetchProjectEmbeddingStatus(projectId: number): Promise<KbEmbeddingStatus> {
  return harnessRequest<KbEmbeddingStatus>('GET', `/vibe-kb/projects/${projectId}/embedding-status`)
}

export async function syncProjectEmbeddings(projectId: number): Promise<KbSyncEmbeddingsResult> {
  return harnessRequest<KbSyncEmbeddingsResult>('POST', `/vibe-kb/projects/${projectId}/sync-embeddings`, {})
}

export async function fetchGlobalEmbeddingSummary(): Promise<{ global_summary: KbGlobalEmbeddingSummary }> {
  return harnessRequest<{ global_summary: KbGlobalEmbeddingSummary }>('GET', '/vibe-kb/admin/embedding-summary')
}

export async function syncAllProjectsEmbeddings(projectId?: number): Promise<KbSyncAllEmbeddingsResult> {
  return harnessRequest<KbSyncAllEmbeddingsResult>('POST', '/vibe-kb/admin/sync-all-embeddings', {
    only_missing: true,
    project_id: projectId || undefined,
  })
}

export async function fetchRetrievalConfig(role: RetrievalModelRole): Promise<KbRetrievalConfigItem> {
  return harnessRequest<KbRetrievalConfigItem>('GET', `/vibe-kb/admin/retrieval-config/${role}`)
}

export async function updateRetrievalConfig(
  role: RetrievalModelRole,
  payload: KbRetrievalConfigUpdatePayload,
): Promise<KbRetrievalConfigItem> {
  return harnessRequest<KbRetrievalConfigItem>('PUT', `/vibe-kb/admin/retrieval-config/${role}`, payload)
}

export async function testRetrievalConfig(
  role: RetrievalModelRole,
  payload: Partial<KbRetrievalConfigUpdatePayload>,
): Promise<KbRetrievalTestResult> {
  return harnessRequest<KbRetrievalTestResult>('POST', `/vibe-kb/admin/retrieval-config/${role}/test`, payload)
}

export async function fetchMcpAccess(): Promise<McpAccessResponse> {
  return harnessRequest<McpAccessResponse>('GET', '/vibe-kb/mcp/access')
}

export async function createMcpCredential(payload: {
  name: string
  scopes: string[]
  expires_in_days: number
}): Promise<{ ok: boolean; credential: McpCredentialItem; token: string; service: McpServiceConfig }> {
  return harnessRequest('POST', '/vibe-kb/mcp/credentials', payload)
}

export async function revokeMcpCredential(credentialId: number): Promise<void> {
  await harnessRequest('DELETE', `/vibe-kb/mcp/credentials/${credentialId}`)
}

export async function fetchMcpAuditLogs(
  params: {
    tool_name?: string
    ok?: 'all' | 'true' | 'false'
    credential_id?: number
    project_id?: number
    q?: string
    min_latency_ms?: number
    limit?: number
    offset?: number
  } = {},
): Promise<McpAuditLogsResponse> {
  return harnessRequest<McpAuditLogsResponse>(
    'GET',
    withQuery('/vibe-kb/mcp/audit-logs', {
      tool_name: params.tool_name && params.tool_name !== 'all' ? params.tool_name : undefined,
      ok: params.ok && params.ok !== 'all' ? params.ok : undefined,
      credential_id: params.credential_id || undefined,
      project_id: params.project_id || undefined,
      q: params.q?.trim() || undefined,
      min_latency_ms: params.min_latency_ms && params.min_latency_ms > 0 ? params.min_latency_ms : undefined,
      limit: params.limit ?? 50,
      offset: params.offset ?? 0,
    }),
  )
}

export async function downloadMcpAuditDiagnostics(
  params: {
    format?: 'json' | 'md'
    log_id?: number
    tool_name?: string
    ok?: 'all' | 'true' | 'false'
    credential_id?: number
    project_id?: number
    q?: string
    min_latency_ms?: number
    limit?: number
  } = {},
): Promise<{ blob: Blob; filename: string }> {
  const fmt = params.format === 'md' ? 'md' : 'json'
  const res = await harnessBlobRequest(
    withQuery('/vibe-kb/mcp/audit-logs/export', {
      format: fmt,
      log_id: params.log_id || undefined,
      tool_name: params.tool_name && params.tool_name !== 'all' ? params.tool_name : undefined,
      ok: params.ok && params.ok !== 'all' ? params.ok : undefined,
      credential_id: params.credential_id || undefined,
      project_id: params.project_id || undefined,
      q: params.q?.trim() || undefined,
      min_latency_ms: params.min_latency_ms && params.min_latency_ms > 0 ? params.min_latency_ms : undefined,
      limit: params.limit ?? 100,
    }),
  )
  const fallbackName = params.log_id
    ? `vibe-kb-mcp-diagnostics-log-${params.log_id}.${fmt}`
    : `vibe-kb-mcp-diagnostics.${fmt}`
  return {
    blob: res.blob,
    filename: res.filename || fallbackName,
  }
}

export interface KbHealthDuplicatePair {
  path_a: string
  title_a: string
  path_b: string
  title_b: string
  similarity: number
}

export interface KbHealthHeavyDoc {
  path: string
  title: string
  size_bytes: number
  size_kb: number
}

export interface KbHealthUnstructuredDoc {
  path: string
  title: string
  size_bytes: number
}

export interface KbHealthStaleDoc {
  path: string
  title: string
  updated_at: string
  days_stale: number
}

export interface KbHealthAuditReport {
  ok: boolean
  project_id: number
  latency_ms: number
  summary: {
    active_docs: number
    deleted_docs: number
    total_chunks: number
    embedded_chunks: number
    coverage_pct: number
    duplicate_pairs_count: number
    heavy_docs_count: number
    unstructured_docs_count: number
    stale_docs_count: number
    local_assets_count: number
    orphan_assets_count: number
  }
  duplicate_pairs: KbHealthDuplicatePair[]
  heavy_docs: KbHealthHeavyDoc[]
  unstructured_docs: KbHealthUnstructuredDoc[]
  stale_docs: KbHealthStaleDoc[]
  orphan_assets: string[]
}

export interface KbPruneOrphansResult {
  ok: boolean
  dry_run: boolean
  project_id: number
  orphan_count?: number
  orphan_refs?: string[]
  deleted_count?: number
  deleted_refs?: string[]
  freed_bytes?: number
}

export interface McpBlindSpotItem {
  query: string
  count: number
  user_count: number
  last_seen: string
  project_ids: number[]
  project_names: string[]
}

export interface McpBlindSpotsResponse {
  ok: boolean
  days: number
  project_id: number | null
  scanned_search_calls: number
  total_zero_hit_calls: number
  unique_blind_spots: number
  items: McpBlindSpotItem[]
}

export async function fetchProjectHealthAudit(projectId: number): Promise<KbHealthAuditReport> {
  return harnessRequest<KbHealthAuditReport>('GET', `/vibe-kb/projects/${projectId}/health-audit`)
}

export async function pruneProjectOrphanAssets(
  projectId: number,
  dryRun = false,
): Promise<KbPruneOrphansResult> {
  return harnessRequest<KbPruneOrphansResult>('POST', `/vibe-kb/projects/${projectId}/assets/prune-orphans`, {
    dry_run: dryRun,
  })
}

export async function fetchMcpBlindSpots(
  params: { days?: number; project_id?: number } = {},
): Promise<McpBlindSpotsResponse> {
  return harnessRequest<McpBlindSpotsResponse>(
    'GET',
    withQuery('/vibe-kb/mcp/audit-logs/blind-spots', {
      days: params.days || 30,
      project_id: params.project_id || undefined,
    }),
  )
}

export async function pruneMcpAuditLogs(payload: {
  scope: 'older_than_days' | 'before_date' | 'all'
  days?: number
  before_date?: string
  dry_run: boolean
}): Promise<McpAuditPruneResponse> {
  return harnessRequest<McpAuditPruneResponse>('POST', '/vibe-kb/mcp/audit-logs/prune', payload)
}
