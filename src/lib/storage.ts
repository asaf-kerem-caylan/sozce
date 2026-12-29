import {
  AppSettings,
  BackupPayload,
  CardProgress,
  CustomList,
  DailyActivity,
  ListFolder,
  SingleListExportPayload,
  ThemeMode,
  VocabEntry,
} from '../types';

const DB_NAME = 'sozce-local-db';
const DB_VERSION = 1;
const STORE_NAME = 'state';

const KEYS = {
  progress: 'progress',
  customEntries: 'customEntries',
  activity: 'activity',
  settings: 'settings',
  listFolders: 'listFolders',
  customLists: 'customLists',
} as const;

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'system',
  dailyGoal: 20,
  accent: 'en-GB',
  speechRate: 0.95,
  voiceGender: 'male',
  voiceURI: '',
  autoPronounce: false,
  quizUpdatesSrs: true,
  randomLevels: ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'],
  randomTypes: ['kelime', 'collocation', 'phrasal', 'deyim', 'kalip'],
  slideshowFlipDelaySec: 3,
  slideshowNextDelaySec: 4,
  slideshowSpeakExample: true,
  cardViewMode: 'flip',
  meaningOnlyMode: false,
};

export interface PersistedState {
  progress: Record<string, CardProgress>;
  customEntries: VocabEntry[];
  activity: Record<string, DailyActivity>;
  settings: AppSettings;
  listFolders: ListFolder[];
  customLists: CustomList[];
}

function openDatabase(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function idbGet<T>(db: IDBDatabase, key: string): Promise<T | undefined> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => resolve(req.result as T | undefined);
      req.onerror = () => resolve(undefined);
    } catch {
      resolve(undefined);
    }
  });
}

function idbSet<T>(db: IDBDatabase, key: string, value: T): Promise<void> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

function readLocalFallback<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(`sozce-${key}`);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeLocalFallback<T>(key: string, value: T): void {
  try {
    localStorage.setItem(`sozce-${key}`, JSON.stringify(value));
  } catch {
    // Storage quota exceeded or disabled
  }
}

export async function loadPersistedState(): Promise<PersistedState> {
  const initialTheme: ThemeMode = (() => {
    try {
      const saved = localStorage.getItem('sozce-theme');
      if (saved === 'dark' || saved === 'light' || saved === 'system') return saved;
      return 'system';
    } catch {
      return 'light';
    }
  })();

  const defaultSettings: AppSettings = { ...DEFAULT_SETTINGS, theme: initialTheme };
  const db = await openDatabase();

  if (db) {
    const [progress, customEntries, activity, settings, listFolders, customLists] = await Promise.all([
      idbGet<Record<string, CardProgress>>(db, KEYS.progress),
      idbGet<VocabEntry[]>(db, KEYS.customEntries),
      idbGet<Record<string, DailyActivity>>(db, KEYS.activity),
      idbGet<AppSettings>(db, KEYS.settings),
      idbGet<ListFolder[]>(db, KEYS.listFolders),
      idbGet<CustomList[]>(db, KEYS.customLists),
    ]);
    db.close();
    return {
      progress: progress ?? readLocalFallback(KEYS.progress, {}),
      customEntries: customEntries ?? readLocalFallback(KEYS.customEntries, []),
      activity: activity ?? readLocalFallback(KEYS.activity, {}),
      settings: settings ? { ...defaultSettings, ...settings } : defaultSettings,
      listFolders: Array.isArray(listFolders) ? listFolders : readLocalFallback(KEYS.listFolders, []),
      customLists: Array.isArray(customLists) ? customLists : readLocalFallback(KEYS.customLists, []),
    };
  }

  return {
    progress: readLocalFallback(KEYS.progress, {}),
    customEntries: readLocalFallback(KEYS.customEntries, []),
    activity: readLocalFallback(KEYS.activity, {}),
    settings: readLocalFallback(KEYS.settings, defaultSettings),
    listFolders: readLocalFallback(KEYS.listFolders, []),
    customLists: readLocalFallback(KEYS.customLists, []),
  };
}

export async function saveKey<K extends keyof PersistedState>(key: K, value: PersistedState[K]): Promise<void> {
  writeLocalFallback(key, value);
  if (key === 'settings') {
    const s = value as AppSettings;
    try {
      localStorage.setItem('sozce-theme', s.theme);
    } catch {
      // ignore
    }
  }
  const db = await openDatabase();
  if (db) {
    await idbSet(db, key, value);
    db.close();
  }
}

export function buildBackupPayload(state: PersistedState): BackupPayload {
  return {
    app: 'sozce',
    version: 2,
    exportedAt: new Date().toISOString(),
    progress: state.progress,
    customEntries: state.customEntries,
    activity: state.activity,
    settings: state.settings,
    listFolders: state.listFolders,
    customLists: state.customLists,
  };
}

export function triggerFileDownload(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportEntriesToCsv(entries: VocabEntry[], progress: Record<string, CardProgress>): string {
  const escapeCsv = (val: string) => `"${val.replace(/"/g, '""')}"`;
  const headers = ['Seviye', 'Tür', 'Konu', 'İngilizce', 'IPA', 'Türkçe', 'İngilizce Tanım', 'Örnek (EN)', 'Örnek (TR)', 'Not', 'Durum'];
  const rows = entries.map((e) => {
    const p = progress[e.id];
    return [
      e.level,
      e.type,
      e.topic,
      e.term,
      e.ipa,
      e.trMeaning,
      e.enDefinition,
      e.exampleEn,
      e.exampleTr,
      e.usageNote || '',
      p?.status || 'new',
    ]
      .map(escapeCsv)
      .join(',');
  });
  return '\uFEFF' + [headers.map(escapeCsv).join(','), ...rows].join('\n');
}

function sanitizeFolders(raw: unknown): ListFolder[] {
  if (!Array.isArray(raw)) return [];
  const now = Date.now();
  const seen = new Set<string>();
  const out: ListFolder[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const f = item as Record<string, unknown>;
    if (typeof f.id !== 'string' || !f.id.trim() || typeof f.name !== 'string' || !f.name.trim()) continue;
    if (seen.has(f.id)) continue;
    seen.add(f.id);
    out.push({
      id: f.id,
      name: f.name.trim(),
      parentId: typeof f.parentId === 'string' && f.parentId.trim() ? f.parentId : null,
      createdAt: typeof f.createdAt === 'number' && Number.isFinite(f.createdAt) ? f.createdAt : now,
      updatedAt: typeof f.updatedAt === 'number' && Number.isFinite(f.updatedAt) ? f.updatedAt : now,
    });
  }
  // Drop dangling or self-referencing parentIds safely
  const validIds = new Set(out.map((f) => f.id));
  return out.map((f) => ({
    ...f,
    parentId: f.parentId && f.parentId !== f.id && validIds.has(f.parentId) ? f.parentId : null,
  }));
}

function sanitizeCustomLists(raw: unknown, validFolderIds: Set<string>): CustomList[] {
  if (!Array.isArray(raw)) return [];
  const now = Date.now();
  const seen = new Set<string>();
  const out: CustomList[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const l = item as Record<string, unknown>;
    if (typeof l.id !== 'string' || !l.id.trim() || typeof l.name !== 'string' || !l.name.trim()) continue;
    if (seen.has(l.id)) continue;
    seen.add(l.id);
    const entryIds = Array.isArray(l.entryIds)
      ? Array.from(new Set(l.entryIds.filter((id): id is string => typeof id === 'string' && id.trim().length > 0)))
      : [];
    const folderId =
      typeof l.folderId === 'string' && validFolderIds.has(l.folderId) ? l.folderId : null;
    out.push({
      id: l.id,
      name: l.name.trim(),
      folderId,
      entryIds,
      createdAt: typeof l.createdAt === 'number' && Number.isFinite(l.createdAt) ? l.createdAt : now,
      updatedAt: typeof l.updatedAt === 'number' && Number.isFinite(l.updatedAt) ? l.updatedAt : now,
    });
  }
  return out;
}

export function validateBackup(raw: unknown): BackupPayload | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (obj.app !== 'sozce' || typeof obj.progress !== 'object' || !Array.isArray(obj.customEntries)) {
    return null;
  }
  const listFolders = sanitizeFolders(obj.listFolders);
  const validFolderIds = new Set(listFolders.map((f) => f.id));
  const customLists = sanitizeCustomLists(obj.customLists, validFolderIds);

  return {
    app: 'sozce',
    version: typeof obj.version === 'number' ? obj.version : 1,
    exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : new Date().toISOString(),
    progress: (obj.progress || {}) as Record<string, CardProgress>,
    customEntries: obj.customEntries as VocabEntry[],
    activity: (obj.activity && typeof obj.activity === 'object' ? obj.activity : {}) as Record<string, DailyActivity>,
    settings: (() => {
      const merged = { ...DEFAULT_SETTINGS, ...(obj.settings && typeof obj.settings === 'object' ? obj.settings : {}) } as AppSettings;
      if (merged.theme !== 'light' && merged.theme !== 'dark' && merged.theme !== 'system') {
        merged.theme = 'system';
      }
      return merged;
    })(),
    listFolders,
    customLists,
  };
}

export function slugifyFilename(input: string): string {
  const trMap: Record<string, string> = {
    ç: 'c',
    ğ: 'g',
    ı: 'i',
    ö: 'o',
    ş: 's',
    ü: 'u',
    Ç: 'c',
    Ğ: 'g',
    İ: 'i',
    Ö: 'o',
    Ş: 's',
    Ü: 'u',
  };
  const replaced = input.replace(/[çğıöşüÇĞİÖŞÜ]/g, (ch) => trMap[ch] || ch);
  const slug = replaced
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return slug || 'liste';
}

export function buildSingleListExportPayload(
  list: CustomList,
  entries: VocabEntry[]
): SingleListExportPayload {
  const entryMap = new Map<string, VocabEntry>();
  for (const e of entries) entryMap.set(e.id, e);
  const embeddedCustom: VocabEntry[] = [];
  for (const id of list.entryIds) {
    const e = entryMap.get(id);
    if (e?.isCustom) embeddedCustom.push(e);
  }
  return {
    app: 'sozce-list',
    version: 1,
    exportedAt: new Date().toISOString(),
    name: list.name,
    entryIds: [...list.entryIds],
    customEntries: embeddedCustom,
  };
}

export function validateSingleListImport(raw: unknown): SingleListExportPayload | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (obj.app !== 'sozce-list' || typeof obj.name !== 'string' || !obj.name.trim() || !Array.isArray(obj.entryIds)) {
    return null;
  }
  const entryIds = Array.from(
    new Set(obj.entryIds.filter((id): id is string => typeof id === 'string' && id.trim().length > 0))
  );
  const customEntries: VocabEntry[] = Array.isArray(obj.customEntries)
    ? (obj.customEntries.filter(
        (item) =>
          item &&
          typeof item === 'object' &&
          typeof (item as Record<string, unknown>).id === 'string' &&
          typeof (item as Record<string, unknown>).term === 'string' &&
          typeof (item as Record<string, unknown>).trMeaning === 'string'
      ) as VocabEntry[])
    : [];

  return {
    app: 'sozce-list',
    version: 1,
    exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : new Date().toISOString(),
    name: obj.name.trim(),
    entryIds,
    customEntries,
  };
}
