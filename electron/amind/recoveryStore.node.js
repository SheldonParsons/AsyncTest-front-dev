import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

const RECOVERY_DIR_NAME = 'mind-recovery';
const RECOVERY_INDEX_FILE = 'index.json';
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

  function getIndexFilePath() {
    return path.join(recoveryDir, RECOVERY_INDEX_FILE);
  }

  async function readIndexMap() {
    try {
      const raw = await fs.readFile(getIndexFilePath(), 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && parsed.drafts && typeof parsed.drafts === 'object') {
        return { ...parsed.drafts };
      }
    } catch {
      // Missing or corrupted index will be self-healed on next read/write.
    }
    return {};
  }

  async function writeIndexMap(draftsMap) {
    try {
      await ensureDir();
      const idxPath = getIndexFilePath();
      const tmpIdx = `${idxPath}.${process.pid}.${Date.now()}.tmp`;
      await fs.writeFile(
        tmpIdx,
        JSON.stringify({ version: RECOVERY_SCHEMA_VERSION, drafts: draftsMap }),
        'utf8'
      );
      await fs.rename(tmpIdx, idxPath);
    } catch {
      // Index is strictly an acceleration sidecar; never fail primary draft operations.
    }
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

    const meta = {
      recoveryId,
      docId: docId || null,
      filePath: filePath ? path.resolve(filePath) : null,
      title: resolvedTitle,
      savedAt,
      nodeCount: countDocNodes(doc),
    };

    const payload = {
      version: RECOVERY_SCHEMA_VERSION,
      ...meta,
      doc,
    };

    await fs.writeFile(tmpPath, JSON.stringify(payload), 'utf8');
    await fs.rename(tmpPath, targetPath);

    const indexMap = await readIndexMap();
    indexMap[recoveryId] = meta;

    // If a previously unsaved doc was later saved to a filePath, remove any old doc-keyed draft too.
    if (filePath && docId) {
      const oldUnsavedId = computeRecoveryId({ docId, filePath: null });
      if (oldUnsavedId !== recoveryId) {
        await fs.rm(getDraftFilePath(oldUnsavedId), { force: true }).catch(() => {});
        delete indexMap[oldUnsavedId];
      }
    }
    await writeIndexMap(indexMap);

    return meta;
  }

  async function clearDraft({ docId = null, filePath = null, recoveryId = null, onlyIfDocIdMatches = null } = {}) {
    const idsToDelete = new Set();
    if (recoveryId) idsToDelete.add(recoveryId);
    if (filePath) idsToDelete.add(computeRecoveryId({ docId, filePath }));
    if (docId) idsToDelete.add(computeRecoveryId({ docId, filePath: null }));

    const indexMap = await readIndexMap();
    let indexChanged = false;
    let cleared = 0;
    await Promise.all(
      [...idsToDelete].map(async (id) => {
        const targetPath = getDraftFilePath(id);
        try {
          if (onlyIfDocIdMatches) {
            const indexedMeta = indexMap[id];
            if (indexedMeta && indexedMeta.docId && indexedMeta.docId !== onlyIfDocIdMatches) {
              return;
            }
            if (!indexedMeta) {
              const raw = await fs.readFile(targetPath, 'utf8');
              const parsed = JSON.parse(raw);
              if (parsed?.docId && parsed.docId !== onlyIfDocIdMatches) {
                return;
              }
            }
          }
          await fs.rm(targetPath, { force: true });
          if (id in indexMap) {
            delete indexMap[id];
            indexChanged = true;
          }
          cleared += 1;
        } catch {
          // ignore
        }
      })
    );
    if (indexChanged) await writeIndexMap(indexMap);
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

    const indexMap = await readIndexMap();
    const existingIds = new Set();
    let indexDirty = false;
    const drafts = [];
    for (const fileName of files) {
      if (!fileName.endsWith('.json') || fileName === RECOVERY_INDEX_FILE) continue;
      const fallbackRecoveryId = fileName.slice(0, -5);
      existingIds.add(fallbackRecoveryId);
      let meta = indexMap[fallbackRecoveryId];
      if (!meta || typeof meta !== 'object') {
        const fullPath = path.join(recoveryDir, fileName);
        try {
          const raw = await fs.readFile(fullPath, 'utf8');
          const parsed = JSON.parse(raw);
          if (!parsed || typeof parsed !== 'object' || !parsed.doc) continue;
          const resolvedId = parsed.recoveryId || fallbackRecoveryId;
          meta = {
            recoveryId: resolvedId,
            docId: parsed.docId ?? null,
            filePath: parsed.filePath ?? null,
            title: parsed.title || '未命名思维导图',
            savedAt: parsed.savedAt || null,
            nodeCount: Number(parsed.nodeCount) || countDocNodes(parsed.doc),
          };
          indexMap[fallbackRecoveryId] = meta;
          indexDirty = true;
        } catch {
          // Ignore corrupted or partial draft files gracefully.
          continue;
        }
      }
      const recoveryId = meta.recoveryId || fallbackRecoveryId;
      if (excludedRecoverySet.has(recoveryId)) continue;
      if (meta.docId && excludedDocSet.has(meta.docId)) continue;
      const normPath = normalizePathKey(meta.filePath);
      if (normPath && excludedFileKeySet.has(normPath)) continue;
      drafts.push({
        recoveryId,
        docId: meta.docId ?? null,
        filePath: meta.filePath ?? null,
        title: meta.title || '未命名思维导图',
        savedAt: meta.savedAt || null,
        nodeCount: Number(meta.nodeCount) || 0,
      });
    }

    for (const indexedId of Object.keys(indexMap)) {
      if (!existingIds.has(indexedId)) {
        delete indexMap[indexedId];
        indexDirty = true;
      }
    }
    if (indexDirty) {
      await writeIndexMap(indexMap);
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
