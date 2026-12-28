import { AppSettings, BackupPayload, CardProgress, DailyActivity, ThemeMode, VocabEntry } from '../types';

const DB_NAME = 'sozce-local-db';
const DB_VERSION = 1;
const STORE_NAME = 'state';

const KEYS = {
  progress: 'progress',
  customEntries: 'customEntries',
  activity: 'activity',
  settings: 'settings',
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
    const [progress, customEntries, activity, settings] = await Promise.all([
      idbGet<Record<string, CardProgress>>(db, KEYS.progress),
      idbGet<VocabEntry[]>(db, KEYS.customEntries),
      idbGet<Record<string, DailyActivity>>(db, KEYS.activity),
      idbGet<AppSettings>(db, KEYS.settings),
    ]);
    db.close();
    return {
      progress: progress ?? readLocalFallback(KEYS.progress, {}),
      customEntries: customEntries ?? readLocalFallback(KEYS.customEntries, []),
      activity: activity ?? readLocalFallback(KEYS.activity, {}),
      settings: settings ? { ...defaultSettings, ...settings } : defaultSettings,
    };
  }

  return {
    progress: readLocalFallback(KEYS.progress, {}),
    customEntries: readLocalFallback(KEYS.customEntries, []),
    activity: readLocalFallback(KEYS.activity, {}),
    settings: readLocalFallback(KEYS.settings, defaultSettings),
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
    version: 1,
    exportedAt: new Date().toISOString(),
    progress: state.progress,
    customEntries: state.customEntries,
    activity: state.activity,
    settings: state.settings,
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

export function validateBackup(raw: unknown): BackupPayload | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (obj.app !== 'sozce' || typeof obj.progress !== 'object' || !Array.isArray(obj.customEntries)) {
    return null;
  }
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
  };
}
