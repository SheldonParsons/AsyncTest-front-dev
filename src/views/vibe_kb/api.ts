import { harnessBlobRequest, harnessRequest } from '@/api/harness'

export interface KbProjectItem {
  project_id: number
  name: string
  doc_count: number
  updated_at: string | null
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
  updated_at: string
  raw_url: string
  outline?: KbOutlineItem[]
}

export interface KbDocumentDetail {
  project_id: number
  path: string
  title: string
  summary: string
  rev: number
  latest_rev: number
  is_latest: boolean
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

export interface KbRevisionItem {
  path: string
  rev: number
  op: 'create' | 'upsert' | 'patch' | 'delete' | 'revert' | string
  title: string
  summary: string
  reason: string
  actor_user_id: number
  diff_unified: string
  created_at: string
  raw_url: string
}

function encodeDocPath(path: string): string {
  return path
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/')
}

function withQuery(path: string, params: Record<string, string | number | undefined | null>): string {
  const qs = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') {
      qs.set(k, String(v))
    }
  }
  const s = qs.toString()
  return s ? `${path}?${s}` : path
}

export async function listKbProjects(): Promise<KbProjectItem[]> {
  const res = await harnessRequest<{ ok: boolean; projects: KbProjectItem[] }>('GET', '/vibe-kb/projects')
  return res.projects || []
}

export async function fetchKbTree(projectId: number, pathPrefix = ''): Promise<KbTreeDocument[]> {
  const res = await harnessRequest<{ ok: boolean; documents: KbTreeDocument[] }>(
    'GET',
    withQuery(`/vibe-kb/projects/${projectId}/tree`, {
      path_prefix: pathPrefix || undefined,
      include_outline: 1,
    }),
  )
  return res.documents || []
}

export async function searchKb(
  projectId: number,
  q: string,
  mode: 'hybrid' | 'lexical' | 'exact' = 'hybrid',
  limit = 12,
): Promise<{ mode_used: string; degraded: string | null; results: KbSearchHit[] }> {
  const res = await harnessRequest<{
    ok: boolean
    mode_used: string
    degraded: string | null
    results: KbSearchHit[]
  }>(
    'GET',
    withQuery(`/vibe-kb/projects/${projectId}/search`, { q, mode, limit }),
  )
  return {
    mode_used: res.mode_used || mode,
    degraded: res.degraded || null,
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
  limit = 30,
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

export interface McpServiceConfig {
  enabled: boolean
  status?: string
  public_url?: string
  endpoint_url?: string
  server_name?: string
  token_env_var?: string
}

export interface McpCredentialItem {
  id: number
  name: string
  token_prefix: string
  scopes: string[]
  status: string
  is_active?: boolean
  expires_at: string | null
  last_used_at: string | null
  created_at: string
  revoked_at?: string | null
}

export interface McpAccessResponse {
  ok: boolean
  service: McpServiceConfig
  projects: Array<{ id: string; name: string }>
  scope_options: string[]
  default_scopes: string[]
  credentials: McpCredentialItem[]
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
