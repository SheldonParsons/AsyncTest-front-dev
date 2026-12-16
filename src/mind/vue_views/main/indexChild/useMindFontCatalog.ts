import { computed, ref } from 'vue';
import { bumpMindFontLayoutEpoch } from '../textLayout';
import { styleFontDefinitions, type StyleFontKey } from './stylePanelConfig';

export type MindFontFaceEntry = {
  variant: 'regular' | 'bold';
  weight: number;
  style: 'normal' | 'italic';
  format: string;
  filePath: string;
  exists: boolean;
};

export type MindFontCatalogEntry = {
  key: StyleFontKey;
  label: string;
  sample: string;
  fontFamily: string;
  familyName: string;
  downloadable: boolean;
  status: 'ready' | 'downloading' | 'failed' | 'unavailable';
  error?: string | null;
  faces: MindFontFaceEntry[];
};

export type MindFontCatalogPayload = {
  version?: number;
  platform?: string;
  fonts?: MindFontCatalogEntry[];
};

export type MindFontPanelOption = (typeof styleFontDefinitions)[number] & {
  status: 'ready' | 'downloading' | 'failed' | 'unavailable';
  disabled: boolean;
  helperText: string;
  statusLabel: string;
};

export function useMindFontCatalog(options: { hasEditingSession: () => boolean }) {
  const mindFontCatalogEntries = ref<Record<string, MindFontCatalogEntry>>({});
  const mindFontRegistrationState = ref<Record<string, 'ready' | 'failed'>>({});
  const registeredMindFontFaceKeys = new Set<string>();

  function getMindFontCatalogEntry(key: StyleFontKey) {
    return mindFontCatalogEntries.value[key] ?? null;
  }

  function getMindFontOptionStatus(key: StyleFontKey): MindFontPanelOption['status'] {
    if (key === 'platform-default') return 'ready';
    const entry = getMindFontCatalogEntry(key);
    if (!entry) return 'unavailable';
    if (entry.status === 'failed') return 'failed';
    if (entry.status === 'downloading') return 'downloading';
    if (entry.status === 'ready') {
      if (mindFontRegistrationState.value[key] === 'failed') return 'failed';
      return mindFontRegistrationState.value[key] === 'ready' ? 'ready' : 'downloading';
    }
    return 'unavailable';
  }

  function buildMindFontHelperText(
    option: (typeof styleFontDefinitions)[number],
    status: MindFontPanelOption['status'],
    entry: MindFontCatalogEntry | null
  ) {
    if (status === 'failed') return entry?.error?.trim() || '下载失败';
    if (status === 'downloading') return option.downloadable ? '下载中，完成后可选' : option.sample;
    if (status === 'unavailable') return option.downloadable ? '等待检查字体缓存' : option.sample;
    return option.sample;
  }

  function buildMindFontStatusLabel(status: MindFontPanelOption['status']) {
    if (status === 'downloading') return '下载中';
    if (status === 'failed') return '失败';
    if (status === 'unavailable') return '未就绪';
    return '';
  }

  const styleFontOptions = computed<MindFontPanelOption[]>(() =>
    styleFontDefinitions.map((option) => {
      const entry = getMindFontCatalogEntry(option.key as StyleFontKey);
      const status = getMindFontOptionStatus(option.key as StyleFontKey);
      return {
        ...option,
        status,
        disabled: options.hasEditingSession() || status === 'downloading' || status === 'unavailable',
        helperText: buildMindFontHelperText(option, status, entry),
        statusLabel: buildMindFontStatusLabel(status),
      };
    })
  );

  async function registerMindFontFace(entry: MindFontCatalogEntry, face: MindFontFaceEntry) {
    if (typeof document === 'undefined' || !document.fonts) return false;
    const faceKey = `${entry.key}:${face.weight}:${face.filePath}`;
    if (registeredMindFontFaceKeys.has(faceKey)) return true;
    const payload = await window.electronAPI.amind.readMindFontFace({
      key: entry.key,
      variant: face.variant,
    });
    const bytes =
      payload?.bytes instanceof Uint8Array
        ? payload.bytes
        : Array.isArray(payload?.bytes)
          ? Uint8Array.from(payload.bytes)
          : new Uint8Array(payload?.bytes ?? []);
    const fontFace = new FontFace(entry.familyName, bytes, {
      style: face.style,
      weight: `${face.weight}`,
    });
    await fontFace.load();
    (document.fonts as FontFaceSet & { add: (face: FontFace) => void }).add(fontFace);
    registeredMindFontFaceKeys.add(faceKey);
    return true;
  }

  async function registerMindFontEntry(entry: MindFontCatalogEntry) {
    if (!entry.downloadable || entry.status !== 'ready') return;
    try {
      for (const face of entry.faces) {
        if (!face.exists) continue;
        await registerMindFontFace(entry, face);
      }
      mindFontRegistrationState.value = {
        ...mindFontRegistrationState.value,
        [entry.key]: 'ready',
      };
    } catch (error) {
      console.error('[mind-font] failed to register font', { key: entry.key, error });
      mindFontRegistrationState.value = {
        ...mindFontRegistrationState.value,
        [entry.key]: 'failed',
      };
    }
  }

  async function applyMindFontCatalog(payload: MindFontCatalogPayload | null | undefined) {
    const entries = Array.isArray(payload?.fonts) ? payload.fonts : [];
    const nextEntries: Record<string, MindFontCatalogEntry> = {};
    let registeredAny = false;
    for (const entry of entries) {
      if (!entry?.key) continue;
      nextEntries[entry.key] = entry;
      const prevState = mindFontRegistrationState.value[entry.key];
      await registerMindFontEntry(entry);
      if (mindFontRegistrationState.value[entry.key] === 'ready' && prevState !== 'ready') {
        registeredAny = true;
      }
    }
    mindFontCatalogEntries.value = nextEntries;
    if (registeredAny) {
      bumpMindFontLayoutEpoch();
    }
  }

  async function bootstrapMindFonts() {
    if (!window.electronAPI?.amind?.prepareMindFonts) return;
    try {
      const payload = await window.electronAPI.amind.prepareMindFonts();
      await applyMindFontCatalog(payload);
    } catch (error) {
      console.error('[mind-font] failed to prepare fonts', error);
    }
  }

  async function retryMindFontDownload(key: StyleFontKey) {
    if (!window.electronAPI?.amind?.retryMindFontDownload || key === 'platform-default') return;
    try {
      const payload = await window.electronAPI.amind.retryMindFontDownload({ key });
      await applyMindFontCatalog(payload);
    } catch (error) {
      console.error('[mind-font] failed to retry font download', { key, error });
    }
  }

  return {
    mindFontCatalogEntries,
    mindFontRegistrationState,
    styleFontOptions,
    getMindFontCatalogEntry,
    getMindFontOptionStatus,
    applyMindFontCatalog,
    bootstrapMindFonts,
    retryMindFontDownload,
  };
}
