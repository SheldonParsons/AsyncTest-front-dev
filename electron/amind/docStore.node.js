export function createDocStore() {
  // docId -> { doc, filePath, windowKey, importedFrom, diskFingerprint, recoveredFromId }
  const map = new Map();

  function create(docId, {
    doc,
    filePath = null,
    windowKey = null,
    importedFrom = null,
    diskFingerprint = null,
    recoveredFromId = null,
  }) {
    map.set(docId, { doc, filePath, windowKey, importedFrom, diskFingerprint, recoveredFromId });
    return map.get(docId);
  }

  function get(docId) {
    return map.get(docId) || null;
  }

  function mustGet(docId) {
    const entry = get(docId);
    if (!entry) throw new Error(`docStore: missing docId ${docId}`);
    return entry;
  }

  function setDoc(docId, doc) {
    const entry = mustGet(docId);
    entry.doc = doc;
    return entry;
  }

  function setFilePath(docId, filePath) {
    const entry = mustGet(docId);
    entry.filePath = filePath;
    return entry;
  }

  function setWindowKey(docId, windowKey) {
    const entry = mustGet(docId);
    entry.windowKey = windowKey;
    return entry;
  }

  function setDiskFingerprint(docId, diskFingerprint) {
    const entry = mustGet(docId);
    entry.diskFingerprint = diskFingerprint ?? null;
    return entry;
  }

  function setRecoveredFromId(docId, recoveredFromId) {
    const entry = mustGet(docId);
    entry.recoveredFromId = recoveredFromId ?? null;
    return entry;
  }

  function remove(docId) {
    map.delete(docId);
  }

  function entries() {
    return Array.from(map.entries());
  }

  return {
    create,
    get,
    mustGet,
    setDoc,
    setFilePath,
    setWindowKey,
    setDiskFingerprint,
    setRecoveredFromId,
    remove,
    entries,
  };
}
