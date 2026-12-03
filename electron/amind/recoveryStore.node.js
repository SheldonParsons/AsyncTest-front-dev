import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

const RECOVERY_DIR_NAME = 'mind-recovery';
const RECOVERY_SCHEMA_VERSION = 1;
const DEFAULT_MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;
const DEFAULT_MAX_DRAFTS = 30;

function normalizePathKey(filePath) {
  if (!filePath || typeof filePath !== 'string') return null;
  const resolved = path.resolve(filePath);
  return process.platform === 'win32' || process.platform === 'darwin'
    ? resolved.toLowerCase()
    : resolved;
}

function hashKey(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex').slice(0, 16);
}

function sanitizeIdPart(raw) {
  return String(raw || '')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 48);
}

function countDocNodes(doc) {
  const minds = doc?.mind?.minds;
  if (!minds || typeof minds !== 'object') return 0;
  let total = 0;
  for (const board of Object.values(minds)) {
    if (board?.nodes && typeof board.nodes === 'object') {
      total += Object.keys(board.nodes).length;
    }
  }
  return total;
}

export function createMindRecoveryStore({ userDataPath }) {
  const recoveryDir = path.join(userDataPath, RECOVERY_DIR_NAME);

  function computeRecoveryId({ docId, filePath }) {
    const normPath = normalizePathKey(filePath);
    if (normPath) return `file-${hashKey(normPath)}`;
    return `doc-${sanitizeIdPart(docId || Date.now().toString(36))}`;
  }

  function getDraftFilePath(recoveryId) {
    const safeId = sanitizeIdPart(recoveryId);
    if (!safeId) throw new Error('Invalid recoveryId');
    return path.join(recoveryDir, `${safeId}.json`);
  }

  async function ensureDir() {
    await fs.mkdir(recoveryDir, { recursive: true });
  }

  async function saveDraft({ docId, filePath = null, title = null, doc }) {
    if (!doc || typeof doc !== 'object') return null;
    await ensureDir();
    const recoveryId = computeRecoveryId({ docId, filePath });
    const targetPath = getDraftFilePath(recoveryId);
    const tmpPath = `${targetPath}.${process.pid}.${Date.now()}.tmp`;
    const savedAt = new Date().toISOString();
    const resolvedTitle =
      (typeof title === 'string' && title.trim())
      || (typeof doc?.manifest?.title === 'string' && doc.manifest.title.trim())
      || (filePath ? path.basename(filePath, path.extname(filePath)) : '思维导图');

    const payload = {
      version: RECOVERY_SCHEMA_VERSION,
      recoveryId,
      docId: docId || null,
      filePath: filePath ? path.resolve(filePath) : null,
      title: resolvedTitle,
      savedAt,
      nodeCount: countDocNodes(doc),
      doc,
    };

    await fs.writeFile(tmpPath, JSON.stringify(payload), 'utf8');
    await fs.rename(tmpPath, targetPath);

    // If a previously unsaved doc was later saved to a filePath, remove any old doc-keyed draft too.
    if (filePath && docId) {
      const oldUnsavedId = computeRecoveryId({ docId, filePath: null });
      if (oldUnsavedId !== recoveryId) {
        await fs.rm(getDraftFilePath(oldUnsavedId), { force: true }).catch(() => {});
      }
    }

    return {
      recoveryId,
      docId: payload.docId,
      filePath: payload.filePath,
      title: payload.title,
      savedAt: payload.savedAt,
      nodeCount: payload.nodeCount,
    };
  }

  async function clearDraft({ docId = null, filePath = null, recoveryId = null, onlyIfDocIdMatches = null } = {}) {
    const idsToDelete = new Set();
    if (recoveryId) idsToDelete.add(recoveryId);
    if (filePath) idsToDelete.add(computeRecoveryId({ docId, filePath }));
    if (docId) idsToDelete.add(computeRecoveryId({ docId, filePath: null }));

    let cleared = 0;
    await Promise.all(
      [...idsToDelete].map(async (id) => {
        const targetPath = getDraftFilePath(id);
        try {
          if (onlyIfDocIdMatches) {
            const raw = await fs.readFile(targetPath, 'utf8');
            const parsed = JSON.parse(raw);
            if (parsed?.docId && parsed.docId !== onlyIfDocIdMatches) {
              return;
            }
          }
          await fs.rm(targetPath, { force: true });
          cleared += 1;
        } catch {
          // ignore
        }
      })
    );
    return { cleared };
  }

  async function readDraft(recoveryId) {
    const targetPath = getDraftFilePath(recoveryId);
    const raw = await fs.readFile(targetPath, 'utf8');
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || !parsed.doc || typeof parsed.doc !== 'object') {
      throw new Error('Invalid recovery draft content');
    }
    return parsed;
  }

  async function listDrafts({ excludeDocIds = [], excludeFilePaths = [], excludeRecoveryIds = [] } = {}) {
    const excludedDocSet = new Set(excludeDocIds.filter(Boolean));
    const excludedFileKeySet = new Set(excludeFilePaths.map(normalizePathKey).filter(Boolean));
    const excludedRecoverySet = new Set(excludeRecoveryIds.filter(Boolean));

    let files = [];
    try {
      files = await fs.readdir(recoveryDir);
    } catch (error) {
      if (error?.code === 'ENOENT') return [];
      throw error;
    }

    const drafts = [];
    for (const fileName of files) {
      if (!fileName.endsWith('.json')) continue;
      const fullPath = path.join(recoveryDir, fileName);
      try {
        const raw = await fs.readFile(fullPath, 'utf8');
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object' || !parsed.doc) continue;
        const recoveryId = parsed.recoveryId || fileName.slice(0, -5);
        if (excludedRecoverySet.has(recoveryId)) continue;
        if (parsed.docId && excludedDocSet.has(parsed.docId)) continue;
        const normPath = normalizePathKey(parsed.filePath);
        if (normPath && excludedFileKeySet.has(normPath)) continue;
        drafts.push({
          recoveryId,
          docId: parsed.docId ?? null,
          filePath: parsed.filePath ?? null,
          title: parsed.title || '未命名思维导图',
          savedAt: parsed.savedAt || null,
          nodeCount: Number(parsed.nodeCount) || countDocNodes(parsed.doc),
        });
      } catch {
        // Ignore corrupted or partial draft files gracefully.
      }
    }

    drafts.sort((left, right) => {
      const a = Date.parse(left.savedAt || '') || 0;
      const b = Date.parse(right.savedAt || '') || 0;
      return b - a;
    });
    return drafts;
  }

  async function pruneOldDrafts({ maxAgeMs = DEFAULT_MAX_AGE_MS, maxCount = DEFAULT_MAX_DRAFTS } = {}) {
    const drafts = await listDrafts();
    const now = Date.now();
    const toDelete = [];
    drafts.forEach((draft, index) => {
      const ts = Date.parse(draft.savedAt || '') || 0;
      if (index >= maxCount || (ts > 0 && now - ts > maxAgeMs)) {
        toDelete.push(draft.recoveryId);
      }
    });
    await Promise.all(toDelete.map((recoveryId) => clearDraft({ recoveryId })));
    return toDelete.length;
  }

  return {
    recoveryDir,
    computeRecoveryId,
    saveDraft,
    clearDraft,
    readDraft,
    listDrafts,
    pruneOldDrafts,
  };
}
