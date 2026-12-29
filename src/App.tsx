import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  BookOpen,
  CheckCheck,
  ListChecks,
  Moon,
  Settings,
  Shuffle,
  Sun,
} from 'lucide-react';
import { BUILT_IN_ENTRIES, CEFR_LEVELS, ENTRY_TYPES } from './data/curriculum';
import { calculateNextReview, createInitialProgress, getTodayKey } from './lib/srs';
import {
  getSubtreeFolderIds,
  makeLocalId,
  normalizeFolderHierarchy,
  wouldCreateFolderCycle,
} from './lib/customLists';
import { DEFAULT_SETTINGS, loadPersistedState, saveKey } from './lib/storage';
import {
  AppSettings,
  AppView,
  BackupPayload,
  CardBucket,
  CardProgress,
  CEFRLevel,
  CustomList,
  DailyActivity,
  EntryType,
  ListFolder,
  ReviewRating,
  SingleListExportPayload,
  VocabEntry,
} from './types';
import { AddToListModal } from './components/AddToListModal';
import { BucketsView } from './components/BucketsView';
import { FavoritesView } from './components/FavoritesView';
import { HomeRandomView } from './components/HomeRandomView';
import { LibraryView } from './components/LibraryView';
import { OfflineIndicator } from './components/OfflineIndicator';
import { ProgressView } from './components/ProgressView';

const NAV_ITEMS: {
  id: AppView;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'home', label: 'Keşfet', icon: Shuffle },
  { id: 'lists', label: 'Listeler', icon: ListChecks },
  { id: 'favorites', label: 'Favoriler', icon: Bookmark },
  { id: 'library', label: 'Sözlük', icon: BookOpen },
  { id: 'settings', label: 'Ayarlar', icon: Settings },
];

export default function App() {
  const [hydrated, setHydrated] = useState(false);
  const [view, setView] = useState<AppView>('home');
  const [listTab, setListTab] = useState<CardBucket>('to_study');
  const [listSection, setListSection] = useState<'buckets' | 'custom'>('buckets');
  const [addToListEntryId, setAddToListEntryId] = useState<string | null>(null);

  const [progress, setProgress] = useState<Record<string, CardProgress>>({});
  const [customEntries, setCustomEntries] = useState<VocabEntry[]>([]);
  const [activity, setActivity] = useState<Record<string, DailyActivity>>({});
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [listFolders, setListFolders] = useState<ListFolder[]>([]);
  const [customLists, setCustomLists] = useState<CustomList[]>([]);

  // Load persisted data from IndexedDB / localStorage
  useEffect(() => {
    let active = true;
    loadPersistedState().then((state) => {
      if (!active) return;
      setProgress(state.progress);
      setCustomEntries(state.customEntries);
      setActivity(state.activity);
      setSettings(state.settings);
      const normalized = normalizeFolderHierarchy(state.listFolders, state.customLists);
      setListFolders(normalized.folders);
      setCustomLists(normalized.lists);
      setHydrated(true);
    });
    return () => {
      active = false;
    };
  }, []);

  // Resolve effective light/dark appearance (supports 'system' mode)
  const [systemDark, setSystemDark] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    setSystemDark(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const isDarkMode = settings.theme === 'dark' || (settings.theme === 'system' && systemDark);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', isDarkMode);
    root.style.colorScheme = isDarkMode ? 'dark' : 'light';
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', isDarkMode ? '#0D1117' : '#4F8FF7');
    }
  }, [isDarkMode]);

  const allEntries = useMemo(() => {
    return [...customEntries, ...BUILT_IN_ENTRIES];
  }, [customEntries]);

  const validEntryIds = useMemo(() => new Set(allEntries.map((e) => e.id)), [allEntries]);

  const addToListEntry = useMemo(
    () => (addToListEntryId ? allEntries.find((e) => e.id === addToListEntryId) || null : null),
    [addToListEntryId, allEntries]
  );

  const selectedLevels = useMemo<CEFRLevel[]>(() => {
    const lvls = settings.randomLevels;
    return Array.isArray(lvls) ? lvls : [...CEFR_LEVELS];
  }, [settings.randomLevels]);

  const selectedTypes = useMemo<EntryType[]>(() => {
    const ts = settings.randomTypes;
    return Array.isArray(ts) ? ts : [...ENTRY_TYPES];
  }, [settings.randomTypes]);

  const allLevelsChecked = selectedLevels.length === CEFR_LEVELS.length;
  const allTypesChecked = selectedTypes.length === ENTRY_TYPES.length;

  const { remainingCount, selectedTotalCount } = useMemo(() => {
    if (selectedLevels.length === 0 || selectedTypes.length === 0) {
      return { remainingCount: 0, selectedTotalCount: 0 };
    }
    const levelSet = new Set<CEFRLevel>(selectedLevels);
    const typeSet = new Set<EntryType>(selectedTypes);
    let total = 0;
    let remaining = 0;
    for (const e of allEntries) {
      if (levelSet.has(e.level) && typeSet.has(e.type)) {
        total += 1;
        if (!progress[e.id]?.bucket) remaining += 1;
      }
    }
    return { remainingCount: remaining, selectedTotalCount: total };
  }, [allEntries, progress, selectedLevels, selectedTypes]);

  const handleUpdateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveKey('settings', next);
      return next;
    });
  }, []);

  const handleChangeRandomLevels = useCallback(
    (levels: CEFRLevel[]) => {
      handleUpdateSettings({ randomLevels: levels });
    },
    [handleUpdateSettings]
  );

  const handleChangeRandomTypes = useCallback(
    (types: EntryType[]) => {
      handleUpdateSettings({ randomTypes: types });
    },
    [handleUpdateSettings]
  );

  const handleSetBucket = useCallback((entryId: string, bucket: CardBucket | null) => {
    setProgress((prev) => {
      const current = prev[entryId] || createInitialProgress(entryId);
      const next = {
        ...prev,
        [entryId]: {
          ...current,
          bucket,
          bucketAt: bucket ? Date.now() : null,
        },
      };
      saveKey('progress', next);
      return next;
    });
  }, []);

  const handleClearBucket = useCallback((bucket: CardBucket) => {
    setProgress((prev) => {
      const next: Record<string, CardProgress> = {};
      for (const [id, p] of Object.entries(prev)) {
        next[id] = p.bucket === bucket ? { ...p, bucket: null, bucketAt: null } : p;
      }
      saveKey('progress', next);
      return next;
    });
  }, []);

  const handleToggleFavorite = useCallback((entryId: string) => {
    setProgress((prev) => {
      const current = prev[entryId] || createInitialProgress(entryId);
      const next = {
        ...prev,
        [entryId]: { ...current, favorite: !current.favorite },
      };
      saveKey('progress', next);
      return next;
    });
  }, []);

  const handleClearFavorites = useCallback(() => {
    setProgress((prev) => {
      const next: Record<string, CardProgress> = {};
      for (const [id, p] of Object.entries(prev)) {
        next[id] = p.favorite ? { ...p, favorite: false } : p;
      }
      saveKey('progress', next);
      return next;
    });
  }, []);

  const handleToggleViewed = useCallback((entryId: string) => {
    setProgress((prev) => {
      const current = prev[entryId] || createInitialProgress(entryId);
      const nextViewed = !current.viewed;
      const next = {
        ...prev,
        [entryId]: {
          ...current,
          viewed: nextViewed,
          viewedAt: nextViewed ? Date.now() : null,
        },
      };
      saveKey('progress', next);
      return next;
    });
  }, []);

  const handleMarkStatus = useCallback((entryId: string, status: 'mastered' | 'new') => {
    const now = Date.now();
    setProgress((prev) => {
      const current = prev[entryId] || createInitialProgress(entryId);
      const updated: CardProgress =
        status === 'mastered'
          ? {
              ...current,
              status: 'mastered',
              interval: Math.max(30, current.interval),
              repetition: Math.max(4, current.repetition),
              nextReview: now + 30 * 24 * 60 * 60 * 1000,
              lastReviewed: now,
              bucket: 'known',
              bucketAt: now,
            }
          : {
              ...createInitialProgress(entryId),
              favorite: current.favorite,
            };
      const next = { ...prev, [entryId]: updated };
      saveKey('progress', next);
      return next;
    });
  }, []);

  const handleDeleteEntry = useCallback((id: string) => {
    setCustomEntries((prev) => {
      const next = prev.filter((e) => e.id !== id);
      saveKey('customEntries', next);
      return next;
    });
    setProgress((prev) => {
      if (!(id in prev)) return prev;
      const next = { ...prev };
      delete next[id];
      saveKey('progress', next);
      return next;
    });
    setCustomLists((prev) => {
      let changed = false;
      const now = Date.now();
      const next = prev.map((l) => {
        if (!l.entryIds.includes(id)) return l;
        changed = true;
        return { ...l, entryIds: l.entryIds.filter((eid) => eid !== id), updatedAt: now };
      });
      if (changed) saveKey('customLists', next);
      return changed ? next : prev;
    });
  }, []);

  // Custom Folder & List Handlers
  const handleCreateFolder = useCallback((name: string, parentId: string | null): string => {
    const now = Date.now();
    const id = makeLocalId('fld');
    const folder: ListFolder = { id, name: name.trim(), parentId, createdAt: now, updatedAt: now };
    setListFolders((prev) => {
      const next = [...prev, folder];
      saveKey('listFolders', next);
      return next;
    });
    return id;
  }, []);

  const handleRenameFolder = useCallback((folderId: string, name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const now = Date.now();
    setListFolders((prev) => {
      const next = prev.map((f) => (f.id === folderId ? { ...f, name: trimmed, updatedAt: now } : f));
      saveKey('listFolders', next);
      return next;
    });
  }, []);

  const handleMoveFolder = useCallback((folderId: string, targetParentId: string | null) => {
    const now = Date.now();
    setListFolders((prev) => {
      if (wouldCreateFolderCycle(prev, folderId, targetParentId)) return prev;
      const next = prev.map((f) =>
        f.id === folderId ? { ...f, parentId: targetParentId, updatedAt: now } : f
      );
      saveKey('listFolders', next);
      return next;
    });
  }, []);

  const handleDeleteFolder = useCallback(
    (folderId: string, mode: 'move_to_root' | 'delete_all') => {
      const now = Date.now();
      const subtreeIds = getSubtreeFolderIds(listFolders, folderId);

      if (mode === 'move_to_root') {
        setListFolders((prev) => {
          const next = prev
            .filter((f) => f.id !== folderId)
            .map((f) => (f.parentId === folderId ? { ...f, parentId: null, updatedAt: now } : f));
          saveKey('listFolders', next);
          return next;
        });
        setCustomLists((prev) => {
          const next = prev.map((l) =>
            l.folderId === folderId ? { ...l, folderId: null, updatedAt: now } : l
          );
          saveKey('customLists', next);
          return next;
        });
      } else {
        setListFolders((prev) => {
          const next = prev.filter((f) => !subtreeIds.has(f.id));
          saveKey('listFolders', next);
          return next;
        });
        setCustomLists((prev) => {
          const next = prev.filter((l) => !l.folderId || !subtreeIds.has(l.folderId));
          saveKey('customLists', next);
          return next;
        });
      }
    },
    [listFolders]
  );

  const handleCreateList = useCallback((name: string, folderId: string | null): string => {
    const now = Date.now();
    const id = makeLocalId('lst');
    const list: CustomList = {
      id,
      name: name.trim(),
      folderId,
      entryIds: [],
      createdAt: now,
      updatedAt: now,
    };
    setCustomLists((prev) => {
      const next = [...prev, list];
      saveKey('customLists', next);
      return next;
    });
    return id;
  }, []);

  const handleCreateListAndAdd = useCallback(
    (name: string, folderId: string | null, entryId: string) => {
      const now = Date.now();
      const list: CustomList = {
        id: makeLocalId('lst'),
        name: name.trim(),
        folderId,
        entryIds: [entryId],
        createdAt: now,
        updatedAt: now,
      };
      setCustomLists((prev) => {
        const next = [...prev, list];
        saveKey('customLists', next);
        return next;
      });
    },
    []
  );

  const handleRenameList = useCallback((listId: string, name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const now = Date.now();
    setCustomLists((prev) => {
      const next = prev.map((l) => (l.id === listId ? { ...l, name: trimmed, updatedAt: now } : l));
      saveKey('customLists', next);
      return next;
    });
  }, []);

  const handleMoveList = useCallback((listId: string, targetFolderId: string | null) => {
    const now = Date.now();
    setCustomLists((prev) => {
      const next = prev.map((l) =>
        l.id === listId ? { ...l, folderId: targetFolderId, updatedAt: now } : l
      );
      saveKey('customLists', next);
      return next;
    });
  }, []);

  const handleDeleteList = useCallback((listId: string) => {
    setCustomLists((prev) => {
      const next = prev.filter((l) => l.id !== listId);
      saveKey('customLists', next);
      return next;
    });
  }, []);

  const handleToggleEntryInList = useCallback((listId: string, entryId: string) => {
    const now = Date.now();
    setCustomLists((prev) => {
      const next = prev.map((l) => {
        if (l.id !== listId) return l;
        const exists = l.entryIds.includes(entryId);
        return {
          ...l,
          entryIds: exists ? l.entryIds.filter((id) => id !== entryId) : [...l.entryIds, entryId],
          updatedAt: now,
        };
      });
      saveKey('customLists', next);
      return next;
    });
  }, []);

  const handleRemoveEntryFromList = useCallback((listId: string, entryId: string) => {
    const now = Date.now();
    setCustomLists((prev) => {
      const next = prev.map((l) => {
        if (l.id !== listId || !l.entryIds.includes(entryId)) return l;
        return {
          ...l,
          entryIds: l.entryIds.filter((id) => id !== entryId),
          updatedAt: now,
        };
      });
      saveKey('customLists', next);
      return next;
    });
  }, []);

  const handleReorderListEntries = useCallback((listId: string, nextEntryIds: string[]) => {
    const now = Date.now();
    setCustomLists((prev) => {
      const next = prev.map((l) => {
        if (l.id !== listId) return l;
        return {
          ...l,
          entryIds: Array.from(new Set(nextEntryIds)),
          updatedAt: now,
        };
      });
      saveKey('customLists', next);
      return next;
    });
  }, []);

  const handleImportSingleList = useCallback(
    (payload: SingleListExportPayload, folderId: string | null): { listId: string; cardCount: number; addedCustomCount: number } => {
      const now = Date.now();
      let addedCustomCount = 0;

      const existingCustomIds = new Set(customEntries.map((e) => e.id));
      const newCustoms: VocabEntry[] = [];
      for (const item of payload.customEntries) {
        if (!existingCustomIds.has(item.id)) {
          newCustoms.push({ ...item, isCustom: true });
          existingCustomIds.add(item.id);
        }
      }
      if (newCustoms.length > 0) {
        addedCustomCount = newCustoms.length;
        setCustomEntries((prev) => {
          const next = [...newCustoms, ...prev];
          saveKey('customEntries', next);
          return next;
        });
      }

      const allowedIds = new Set<string>([
        ...BUILT_IN_ENTRIES.map((e) => e.id),
        ...existingCustomIds,
      ]);
      const validIds = payload.entryIds.filter((id) => allowedIds.has(id));
      const listId = makeLocalId('lst');
      const newList: CustomList = {
        id: listId,
        name: payload.name,
        folderId,
        entryIds: validIds,
        createdAt: now,
        updatedAt: now,
      };
      setCustomLists((prev) => {
        const next = [...prev, newList];
        saveKey('customLists', next);
        return next;
      });
      return { listId, cardCount: validIds.length, addedCustomCount };
    },
    [customEntries]
  );

  const handleRateCard = useCallback((entryId: string, rating: ReviewRating) => {
    const now = Date.now();
    let wasNew = false;
    setProgress((prev) => {
      const current = prev[entryId];
      wasNew = !current || current.status === 'new';
      const updated = calculateNextReview(current, entryId, rating, now);
      const next = { ...prev, [entryId]: updated };
      saveKey('progress', next);
      return next;
    });
    const todayKey = getTodayKey(new Date(now));
    setActivity((prev) => {
      const cur = prev[todayKey] || { date: todayKey, reviewed: 0, correct: 0, newLearned: 0 };
      const updated: DailyActivity = {
        ...cur,
        reviewed: cur.reviewed + 1,
        correct: cur.correct + (rating >= 3 ? 1 : 0),
        newLearned: cur.newLearned + (wasNew ? 1 : 0),
      };
      const next = { ...prev, [todayKey]: updated };
      saveKey('activity', next);
      return next;
    });
  }, []);

  const handleImportBackup = useCallback(
    (payload: BackupPayload, mode: 'merge' | 'replace') => {
      const incomingFolders = payload.listFolders || [];
      const incomingLists = payload.customLists || [];

      if (mode === 'replace') {
        const normalized = normalizeFolderHierarchy(incomingFolders, incomingLists);
        setProgress(payload.progress);
        setCustomEntries(payload.customEntries);
        setActivity(payload.activity);
        setSettings(payload.settings);
        setListFolders(normalized.folders);
        setCustomLists(normalized.lists);
        saveKey('progress', payload.progress);
        saveKey('customEntries', payload.customEntries);
        saveKey('activity', payload.activity);
        saveKey('settings', payload.settings);
        saveKey('listFolders', normalized.folders);
        saveKey('customLists', normalized.lists);
      } else {
        setProgress((prev) => {
          const merged = { ...prev };
          for (const [id, incoming] of Object.entries(payload.progress)) {
            const cur = merged[id];
            if (!cur || (incoming.lastReviewed || 0) >= (cur.lastReviewed || 0)) {
              merged[id] = incoming;
            }
          }
          saveKey('progress', merged);
          return merged;
        });
        setCustomEntries((prev) => {
          const byId = new Map<string, VocabEntry>();
          prev.forEach((e) => byId.set(e.id, e));
          payload.customEntries.forEach((e) => byId.set(e.id, e));
          const merged = Array.from(byId.values());
          saveKey('customEntries', merged);
          return merged;
        });
        setActivity((prev) => {
          const merged = { ...prev };
          for (const [date, incoming] of Object.entries(payload.activity)) {
            const cur = merged[date];
            if (!cur || incoming.reviewed >= cur.reviewed) {
              merged[date] = incoming;
            }
          }
          saveKey('activity', merged);
          return merged;
        });

        const mergedFoldersMap = new Map<string, ListFolder>();
        for (const f of listFolders) mergedFoldersMap.set(f.id, f);
        for (const incoming of incomingFolders) {
          const cur = mergedFoldersMap.get(incoming.id);
          if (!cur || incoming.updatedAt >= cur.updatedAt) {
            mergedFoldersMap.set(incoming.id, incoming);
          }
        }

        const mergedListsMap = new Map<string, CustomList>();
        for (const l of customLists) mergedListsMap.set(l.id, l);
        for (const incoming of incomingLists) {
          const cur = mergedListsMap.get(incoming.id);
          if (!cur) {
            mergedListsMap.set(incoming.id, incoming);
          } else {
            const newer = incoming.updatedAt >= cur.updatedAt ? incoming : cur;
            mergedListsMap.set(incoming.id, {
              ...newer,
              entryIds: Array.from(new Set([...cur.entryIds, ...incoming.entryIds])),
            });
          }
        }

        const normalized = normalizeFolderHierarchy(
          Array.from(mergedFoldersMap.values()),
          Array.from(mergedListsMap.values())
        );
        setListFolders(normalized.folders);
        setCustomLists(normalized.lists);
        saveKey('listFolders', normalized.folders);
        saveKey('customLists', normalized.lists);
      }
    },
    [customLists, listFolders]
  );

  const handleResetProgress = useCallback(() => {
    setProgress({});
    setActivity({});
    saveKey('progress', {});
    saveKey('activity', {});
  }, []);

  const navigate = (nextView: AppView) => {
    setView(nextView);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const handleOpenLists = (tab: CardBucket) => {
    setListSection('buckets');
    setListTab(tab);
    navigate('lists');
  };

  return (
    <div
      className={`flex flex-col bg-[#F7F8FA] text-[#14181F] dark:bg-[#0D1117] dark:text-[#EDF1F7] ${
        view === 'home'
          ? 'h-screen supports-[height:100dvh]:h-dvh overflow-hidden'
          : 'min-h-screen'
      }`}
    >
      {/* Ultra-Compact Header */}
      <header className="sticky top-0 z-30 bg-[#F7F8FA]/95 dark:bg-[#0D1117]/95 backdrop-blur-md border-b border-[#E4E7EC] dark:border-[#1E2733] pt-safe">
        <div className="max-w-5xl mx-auto px-2.5 sm:px-5 pt-[7px] pb-[4px] md:pt-[10px] md:pb-[7px] flex items-center justify-between gap-3">
          {/* Zone 1: Remaining / Selected Total Ratio */}
          <button
            type="button"
            onClick={() => navigate('home')}
            className="inline-flex items-center h-[20px] font-mono text-xs sm:text-[13px] tabular-nums leading-none whitespace-nowrap shrink-0 cursor-pointer"
            title="Seçili seviye ve türlerde kalan / toplam kart sayısı"
          >
            <strong className="font-semibold text-[#14181F] dark:text-[#EDF1F7]">
              {remainingCount}
            </strong>
            <span className="text-[#64748B] dark:text-[#64748B] mx-0.5">/</span>
            <span className="text-[#526071] dark:text-[#94A3B8]">{selectedTotalCount}</span>
          </button>

          {/* Zone 2: Desktop Nav */}
          <nav
            aria-label="Ana gezinme"
            className="hidden md:flex items-center gap-8 text-sm font-medium"
          >
            {NAV_ITEMS.map((item) => {
              const active = view === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigate(item.id)}
                  className={`relative leading-[20px] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'text-[#357ABD] dark:text-[#85B4FB]'
                      : 'text-[#526071] dark:text-[#94A3B8] hover:text-[#14181F] dark:hover:text-[#EDF1F7]'
                  }`}
                >
                  {item.label}
                  {active && (
                    <span className="absolute left-0 right-0 -bottom-[7px] h-[2px] bg-[#4F8FF7] dark:bg-[#74A8FA]" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Master Stacked Checkboxes (All Levels & All Types) + Aligned Theme Toggle */}
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              role="checkbox"
              aria-checked={allLevelsChecked}
              onClick={() => {
                handleChangeRandomLevels(allLevelsChecked ? [] : [...CEFR_LEVELS]);
                if (view !== 'home') navigate('home');
              }}
              aria-label={allLevelsChecked ? 'Tüm seviyeleri kaldır' : 'Tüm seviyeleri seç'}
              title={
                allLevelsChecked
                  ? 'Seviyeler: Tümü seçili (kaldırmak için tıkla)'
                  : 'Seviyeler: Tümünü seç'
              }
              className="relative inline-flex items-center h-[20px] shrink-0 cursor-pointer group rounded-[5px] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4F8FF7]/60 after:content-[''] after:absolute after:-inset-y-2 after:-inset-x-1.5"
            >
              <span
                className={`relative z-10 inline-flex items-center justify-center w-[20px] h-[20px] rounded-[5px] border-[1.5px] transition-colors ${
                  allLevelsChecked
                    ? 'bg-[#4F8FF7] border-[#4F8FF7] text-white'
                    : 'bg-white dark:bg-[#121820] border-[#4F8FF7] dark:border-[#74A8FA] group-hover:bg-[#EEF4FE] dark:group-hover:bg-[#15253E]'
                }`}
              >
                {allLevelsChecked && (
                  <CheckCheck className="w-3.5 h-3.5 stroke-[2.5]" aria-hidden="true" />
                )}
              </span>
              <span
                aria-hidden="true"
                className={`-ml-[2px] w-[4px] h-[14px] rounded-r-[3px] border-y border-r transition-colors ${
                  allLevelsChecked
                    ? 'bg-[#4F8FF7]/40 border-[#4F8FF7]/65 dark:bg-[#74A8FA]/35 dark:border-[#74A8FA]/60'
                    : 'bg-[#EEF4FE] border-[#4F8FF7]/55 dark:bg-[#15253E] dark:border-[#74A8FA]/55'
                }`}
              />
              <span
                aria-hidden="true"
                className={`-ml-[1px] w-[3px] h-[9px] rounded-r-[2px] border-y border-r transition-colors ${
                  allLevelsChecked
                    ? 'bg-[#4F8FF7]/25 border-[#4F8FF7]/45 dark:bg-[#74A8FA]/20 dark:border-[#74A8FA]/40'
                    : 'bg-[#EEF4FE]/60 border-[#4F8FF7]/35 dark:bg-[#15253E]/70 dark:border-[#74A8FA]/35'
                }`}
              />
            </button>

            <button
              type="button"
              role="checkbox"
              aria-checked={allTypesChecked}
              onClick={() => {
                handleChangeRandomTypes(allTypesChecked ? [] : [...ENTRY_TYPES]);
                if (view !== 'home') navigate('home');
              }}
              aria-label={allTypesChecked ? 'Tüm türleri kaldır' : 'Tüm türleri seç'}
              title={
                allTypesChecked
                  ? 'Türler: Tümü seçili (kaldırmak için tıkla)'
                  : 'Türler: Tümünü seç'
              }
              className="relative inline-flex items-center h-[20px] shrink-0 cursor-pointer group rounded-[5px] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#6366F1]/60 after:content-[''] after:absolute after:-inset-y-2 after:-inset-x-1.5"
            >
              <span
                className={`relative z-10 inline-flex items-center justify-center w-[20px] h-[20px] rounded-[5px] border-[1.5px] transition-colors ${
                  allTypesChecked
                    ? 'bg-[#6366F1] border-[#6366F1] text-white'
                    : 'bg-white dark:bg-[#121820] border-[#6366F1] dark:border-[#818CF8] group-hover:bg-[#F0F1FE] dark:group-hover:bg-[#1C213B]'
                }`}
              >
                {allTypesChecked && (
                  <CheckCheck className="w-3.5 h-3.5 stroke-[2.5]" aria-hidden="true" />
                )}
              </span>
              <span
                aria-hidden="true"
                className={`-ml-[2px] w-[4px] h-[14px] rounded-r-[3px] border-y border-r transition-colors ${
                  allTypesChecked
                    ? 'bg-[#6366F1]/40 border-[#6366F1]/65 dark:bg-[#818CF8]/35 dark:border-[#818CF8]/60'
                    : 'bg-[#F0F1FE] border-[#6366F1]/55 dark:bg-[#1C213B] dark:border-[#818CF8]/55'
                }`}
              />
              <span
                aria-hidden="true"
                className={`-ml-[1px] w-[3px] h-[9px] rounded-r-[2px] border-y border-r transition-colors ${
                  allTypesChecked
                    ? 'bg-[#6366F1]/25 border-[#6366F1]/45 dark:bg-[#818CF8]/20 dark:border-[#818CF8]/40'
                    : 'bg-[#F0F1FE]/60 border-[#6366F1]/35 dark:bg-[#1C213B]/70 dark:border-[#818CF8]/35'
                }`}
              />
            </button>

            <button
              type="button"
              onClick={() => handleUpdateSettings({ theme: isDarkMode ? 'light' : 'dark' })}
              aria-label={isDarkMode ? 'Açık temaya geç' : 'Koyu temaya geç'}
              title={isDarkMode ? 'Açık temaya geç' : 'Koyu temaya geç'}
              className="relative inline-flex items-center justify-center w-[34px] h-[20px] rounded-md border border-[#DCE2E9] dark:border-[#242F3D] bg-white dark:bg-[#161D26] text-[#526071] dark:text-[#C5D0DC] hover:text-[#14181F] dark:hover:text-[#EDF1F7] hover:border-[#4F8FF7] dark:hover:border-[#74A8FA] transition-colors shrink-0 cursor-pointer after:content-[''] after:absolute after:-inset-y-2 after:-inset-x-0.5"
            >
              {isDarkMode ? (
                <Sun className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <Moon className="w-3.5 h-3.5" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content — Minimal Outer Spacing on Mobile */}
      <main
        className={`flex-1 w-full max-w-5xl mx-auto px-1.5 sm:px-5 ${
          view === 'home'
            ? 'min-h-0 flex flex-col overflow-hidden pt-1.5 sm:pt-3 pb-[calc(54px+env(safe-area-inset-bottom,0px)+6px)] md:pb-4'
            : 'pt-1.5 sm:pt-4 pb-20 md:pb-12'
        }`}
      >
        {!hydrated ? (
          <div className="py-20 text-center text-sm text-[#64748B] dark:text-[#8E9CAD]">
            Yerel kütüphane hazırlanıyor...
          </div>
        ) : view === 'home' ? (
          <HomeRandomView
            entries={allEntries}
            progress={progress}
            settings={settings}
            onUpdateSettings={handleUpdateSettings}
            onChangeRandomLevels={handleChangeRandomLevels}
            onChangeRandomTypes={handleChangeRandomTypes}
            onSetBucket={handleSetBucket}
            onToggleFavorite={handleToggleFavorite}
            onOpenLists={handleOpenLists}
            onOpenAddToList={setAddToListEntryId}
          />
        ) : view === 'lists' ? (
          <div className="px-1.5 sm:px-0 pt-1">
            <BucketsView
              entries={allEntries}
              progress={progress}
              settings={settings}
              activeTab={listTab}
              activeSection={listSection}
              onChangeSection={setListSection}
              onChangeTab={setListTab}
              onSetBucket={handleSetBucket}
              onClearBucket={handleClearBucket}
              onGoHome={() => navigate('home')}
              folders={listFolders}
              lists={customLists}
              onUpdateSettings={handleUpdateSettings}
              onToggleFavorite={handleToggleFavorite}
              onCreateFolder={handleCreateFolder}
              onRenameFolder={handleRenameFolder}
              onMoveFolder={handleMoveFolder}
              onDeleteFolder={handleDeleteFolder}
              onCreateList={handleCreateList}
              onRenameList={handleRenameList}
              onMoveList={handleMoveList}
              onDeleteList={handleDeleteList}
              onToggleEntryInList={handleToggleEntryInList}
              onRemoveEntryFromList={handleRemoveEntryFromList}
              onReorderListEntries={handleReorderListEntries}
              onImportSingleList={handleImportSingleList}
              onRateCard={handleRateCard}
              onOpenAddToList={setAddToListEntryId}
            />
          </div>
        ) : view === 'favorites' ? (
          <div className="px-1.5 sm:px-0 pt-1">
            <FavoritesView
              entries={allEntries}
              progress={progress}
              settings={settings}
              onToggleFavorite={handleToggleFavorite}
              onSetBucket={handleSetBucket}
              onClearFavorites={handleClearFavorites}
              onGoHome={() => navigate('home')}
              onGoLibrary={() => navigate('library')}
              onOpenAddToList={setAddToListEntryId}
            />
          </div>
        ) : view === 'library' ? (
          <div className="px-1.5 sm:px-0 pt-1">
            <LibraryView
              entries={allEntries}
              progress={progress}
              settings={settings}
              onToggleFavorite={handleToggleFavorite}
              onToggleViewed={handleToggleViewed}
              onSetBucket={handleSetBucket}
              onMarkStatus={handleMarkStatus}
              onDeleteEntry={handleDeleteEntry}
              onOpenAddToList={setAddToListEntryId}
            />
          </div>
        ) : (
          <div className="px-1.5 sm:px-0 pt-1">
            <ProgressView
              entries={allEntries}
              customEntries={customEntries}
              progress={progress}
              activity={activity}
              settings={settings}
              listFolders={listFolders}
              customLists={customLists}
              onUpdateSettings={handleUpdateSettings}
              onImportBackup={handleImportBackup}
              onResetProgress={handleResetProgress}
            />
          </div>
        )}
      </main>

      {/* Quiet Desktop Footer */}
      <footer
        className={`hidden md:block shrink-0 border-t border-[#E4E7EC] dark:border-[#1E2733] ${
          view === 'home' ? 'py-3' : 'py-5'
        }`}
      >
        <div className="max-w-5xl mx-auto px-5 flex items-center justify-between text-xs text-[#64748B] dark:text-[#8E9CAD]">
          <span>Sözce — Çevrimdışı öncelikli İngilizce–Türkçe çalışma defteri</span>
          <span>Veriler yalnızca bu cihazda saklanır</span>
        </div>
      </footer>

      {/* Roomy 5-Tab Mobile Bottom Bar */}
      <nav
        aria-label="Mobil gezinme"
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-[#F7F8FA]/95 dark:bg-[#0D1117]/95 backdrop-blur-md border-t border-[#E4E7EC] dark:border-[#1E2733] pb-safe"
      >
        <div className="grid grid-cols-5 h-[54px]">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = view === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.id)}
                className={`flex flex-col items-center justify-center gap-0.5 min-h-[44px] transition-colors cursor-pointer ${
                  active
                    ? 'text-[#357ABD] dark:text-[#85B4FB]'
                    : 'text-[#64748B] dark:text-[#8E9CAD]'
                }`}
              >
                <Icon className="w-5 h-5" aria-hidden="true" />
                <span className="text-[10px] font-medium tracking-tight leading-none whitespace-nowrap">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      <AddToListModal
        entry={addToListEntry}
        folders={listFolders}
        lists={customLists}
        validEntryIds={validEntryIds}
        onClose={() => setAddToListEntryId(null)}
        onToggleEntryInList={handleToggleEntryInList}
        onCreateListAndAdd={handleCreateListAndAdd}
      />

      <OfflineIndicator />
    </div>
  );
}
