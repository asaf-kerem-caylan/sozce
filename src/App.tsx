import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { BarChart3, BookmarkCheck, BookOpen, HelpCircle, Home, Layers, Moon, Plus, Sun } from 'lucide-react';
import { BUILT_IN_ENTRIES } from './data/curriculum';
import { calculateNextReview, createInitialProgress, getTodayKey } from './lib/srs';
import { DEFAULT_SETTINGS, loadPersistedState, saveKey } from './lib/storage';
import {
  AppSettings,
  AppView,
  BackupPayload,
  CardProgress,
  CEFRLevel,
  DailyActivity,
  EntryType,
  ReviewRating,
  StudyDeckMode,
  VocabEntry,
} from './types';
import { EntryModal } from './components/EntryModal';
import { LibraryView } from './components/LibraryView';
import { OfflineIndicator } from './components/OfflineIndicator';
import { ProgressView } from './components/ProgressView';
import { QuizView } from './components/QuizView';
import { SavedViewedView } from './components/SavedViewedView';
import { StudyView } from './components/StudyView';
import { TodayView } from './components/TodayView';

const NAV_ITEMS: { id: AppView; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'today', label: 'Bugün', icon: Home },
  { id: 'study', label: 'Çalış', icon: Layers },
  { id: 'library', label: 'Sözlük', icon: BookOpen },
  { id: 'quiz', label: 'Quiz', icon: HelpCircle },
  { id: 'saved', label: 'Listem', icon: BookmarkCheck },
  { id: 'progress', label: 'İlerleme', icon: BarChart3 },
];

export default function App() {
  const [hydrated, setHydrated] = useState(false);
  const [view, setView] = useState<AppView>('today');

  const [progress, setProgress] = useState<Record<string, CardProgress>>({});
  const [customEntries, setCustomEntries] = useState<VocabEntry[]>([]);
  const [activity, setActivity] = useState<Record<string, DailyActivity>>({});
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);

  // Navigation filter states passed to Study / Library views
  const [studyMode, setStudyMode] = useState<StudyDeckMode>('due');
  const [studyLevel, setStudyLevel] = useState<CEFRLevel | 'all'>('all');
  const [studyType, setStudyType] = useState<EntryType | 'all'>('all');
  const [libraryTypeFilter, setLibraryTypeFilter] = useState<EntryType | 'all'>('all');
  const [savedTab, setSavedTab] = useState<'saved' | 'viewed'>('saved');

  // Custom entry modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<VocabEntry | null>(null);

  // Initial load from IndexedDB / localStorage
  useEffect(() => {
    let active = true;
    loadPersistedState().then((state) => {
      if (!active) return;
      setProgress(state.progress);
      setCustomEntries(state.customEntries);
      setActivity(state.activity);
      setSettings(state.settings);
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

  // Keep <html class="dark">, color-scheme, and theme-color synced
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

  const handleUpdateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveKey('settings', next);
      return next;
    });
  }, []);

  const handleRateCard = useCallback((entryId: string, rating: ReviewRating) => {
    const now = Date.now();
    const todayKey = getTodayKey();
    let wasNew = false;

    setProgress((prev) => {
      const existing = prev[entryId];
      wasNew = !existing || existing.status === 'new';
      const updated = calculateNextReview(existing, entryId, rating, now);
      const next = { ...prev, [entryId]: updated };
      saveKey('progress', next);
      return next;
    });

    setActivity((prev) => {
      const existing = prev[todayKey] || { date: todayKey, reviewed: 0, correct: 0, newLearned: 0 };
      const updated: DailyActivity = {
        date: todayKey,
        reviewed: existing.reviewed + 1,
        correct: existing.correct + (rating >= 2 ? 1 : 0),
        newLearned: existing.newLearned + (wasNew ? 1 : 0),
      };
      const next = { ...prev, [todayKey]: updated };
      saveKey('activity', next);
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

  const handleClearAllViewed = useCallback(() => {
    setProgress((prev) => {
      const next: Record<string, CardProgress> = {};
      for (const [id, p] of Object.entries(prev)) {
        next[id] = p.viewed ? { ...p, viewed: false, viewedAt: null } : p;
      }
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

  const handleSaveEntry = useCallback(
    (data: Omit<VocabEntry, 'id' | 'isCustom' | 'createdAt'>, editId?: string) => {
      setCustomEntries((prev) => {
        let next: VocabEntry[];
        if (editId) {
          next = prev.map((e) => (e.id === editId ? { ...e, ...data } : e));
        } else {
          const newEntry: VocabEntry = {
            ...data,
            id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            isCustom: true,
            createdAt: Date.now(),
          };
          next = [newEntry, ...prev];
        }
        saveKey('customEntries', next);
        return next;
      });
    },
    []
  );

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
  }, []);

  const handleImportBackup = useCallback(
    (payload: BackupPayload, mode: 'merge' | 'replace') => {
      if (mode === 'replace') {
        setProgress(payload.progress);
        setCustomEntries(payload.customEntries);
        setActivity(payload.activity);
        setSettings(payload.settings);
        saveKey('progress', payload.progress);
        saveKey('customEntries', payload.customEntries);
        saveKey('activity', payload.activity);
        saveKey('settings', payload.settings);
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
      }
    },
    []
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

  const handleStartStudy = (opts: {
    mode?: StudyDeckMode;
    level?: CEFRLevel | 'all';
    type?: EntryType | 'all';
  }) => {
    if (opts.mode) setStudyMode(opts.mode);
    if (opts.level) setStudyLevel(opts.level);
    if (opts.type) setStudyType(opts.type);
    navigate('study');
  };

  const handleBrowseType = (type: EntryType) => {
    setLibraryTypeFilter(type);
    navigate('library');
  };

  const handleOpenSavedView = (tab: 'saved' | 'viewed') => {
    setSavedTab(tab);
    navigate('saved');
  };

  const openNewCardModal = () => {
    setEditingEntry(null);
    setModalOpen(true);
  };

  const openEditCardModal = (entry: VocabEntry) => {
    setEditingEntry(entry);
    setModalOpen(true);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F8FA] text-[#14181F] dark:bg-[#0D1117] dark:text-[#EDF1F7]">
      {/* Top Bar — Strict 3-Zone Contract on Desktop, Compact 52px on Mobile */}
      <header className="sticky top-0 z-30 h-[52px] md:h-[64px] bg-[#F7F8FA]/92 dark:bg-[#0D1117]/92 backdrop-blur-md border-b border-[#E4E7EC] dark:border-[#1E2733] pt-safe">
        <div className="max-w-6xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-8">
          {/* Zone 1: Single text element wordmark */}
          <button
            type="button"
            onClick={() => navigate('today')}
            className="font-editorial text-xl font-bold tracking-tight text-[#14181F] dark:text-[#EDF1F7] whitespace-nowrap shrink-0 cursor-pointer"
          >
            Sözce
          </button>

          {/* Zone 2: 5 concise single-line nav links */}
          <nav
            aria-label="Ana gezinme"
            className="hidden md:flex items-center gap-7 text-sm font-medium"
          >
            {NAV_ITEMS.map((item) => {
              const active = view === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (item.id === 'library') setLibraryTypeFilter('all');
                    navigate(item.id);
                  }}
                  className={`relative py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'text-[#3674DE] dark:text-[#85B4FB]'
                      : 'text-[#526071] dark:text-[#94A3B8] hover:text-[#14181F] dark:hover:text-[#EDF1F7]'
                  }`}
                >
                  {item.label}
                  {active && (
                    <span className="absolute left-0 right-0 -bottom-[20px] h-[2px] bg-[#4F8FF7] dark:bg-[#74A8FA]" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Quick theme toggle + primary action */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handleUpdateSettings({ theme: isDarkMode ? 'light' : 'dark' })}
              aria-label={isDarkMode ? 'Açık temaya geç' : 'Koyu temaya geç'}
              title={isDarkMode ? 'Açık temaya geç' : 'Koyu temaya geç'}
              className="inline-flex items-center justify-center w-[36px] h-[36px] md:w-[38px] md:h-[38px] rounded-lg border border-[#DCE2E9] dark:border-[#242F3D] bg-white dark:bg-[#161D26] text-[#526071] dark:text-[#C5D0DC] hover:text-[#14181F] dark:hover:text-[#EDF1F7] hover:border-[#4F8FF7] dark:hover:border-[#74A8FA] transition-colors shrink-0 cursor-pointer"
            >
              {isDarkMode ? (
                <Sun className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Moon className="w-4 h-4" aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              onClick={openNewCardModal}
              className="inline-flex items-center gap-1.5 min-h-[36px] md:min-h-[38px] px-3.5 md:px-4 py-1.5 rounded-lg bg-[#4F8FF7] text-white text-xs font-semibold hover:bg-[#3674DE] dark:bg-[#4F8FF7] dark:hover:bg-[#649FF9] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Kart Ekle</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 pt-6 sm:pt-10 pb-24 md:pb-16">
        {!hydrated ? (
          <div className="py-24 text-center text-sm text-[#64748B] dark:text-[#8E9CAD]">
            Yerel kütüphane hazırlanıyor...
          </div>
        ) : view === 'today' ? (
          <TodayView
            entries={allEntries}
            progress={progress}
            activity={activity}
            settings={settings}
            onStartStudy={handleStartStudy}
            onBrowseType={handleBrowseType}
            onToggleFavorite={handleToggleFavorite}
            onOpenQuiz={() => navigate('quiz')}
            onOpenSavedView={handleOpenSavedView}
          />
        ) : view === 'study' ? (
          <StudyView
            entries={allEntries}
            progress={progress}
            settings={settings}
            deckMode={studyMode}
            levelFilter={studyLevel}
            typeFilter={studyType}
            onChangeDeckMode={setStudyMode}
            onChangeLevel={setStudyLevel}
            onChangeType={setStudyType}
            onRateCard={handleRateCard}
            onToggleFavorite={handleToggleFavorite}
            onToggleViewed={handleToggleViewed}
            onOpenSavedView={handleOpenSavedView}
          />
        ) : view === 'library' ? (
          <LibraryView
            entries={allEntries}
            progress={progress}
            settings={settings}
            initialTypeFilter={libraryTypeFilter}
            onToggleFavorite={handleToggleFavorite}
            onToggleViewed={handleToggleViewed}
            onMarkStatus={handleMarkStatus}
            onOpenNewModal={openNewCardModal}
            onEditEntry={openEditCardModal}
            onDeleteEntry={handleDeleteEntry}
          />
        ) : view === 'quiz' ? (
          <QuizView
            entries={allEntries}
            settings={settings}
            onRateCard={handleRateCard}
          />
        ) : view === 'saved' ? (
          <SavedViewedView
            entries={allEntries}
            progress={progress}
            settings={settings}
            activeTab={savedTab}
            onChangeTab={setSavedTab}
            onToggleFavorite={handleToggleFavorite}
            onToggleViewed={handleToggleViewed}
            onClearAllViewed={handleClearAllViewed}
            onStartRandomStudy={() => handleStartStudy({ mode: 'random', level: 'all', type: 'all' })}
          />
        ) : (
          <ProgressView
            entries={allEntries}
            customEntries={customEntries}
            progress={progress}
            activity={activity}
            settings={settings}
            onUpdateSettings={handleUpdateSettings}
            onImportBackup={handleImportBackup}
            onResetProgress={handleResetProgress}
          />
        )}
      </main>

      {/* Quiet Desktop Footer */}
      <footer className="hidden md:block border-t border-[#E4E7EC] dark:border-[#1E2733] py-6">
        <div className="max-w-6xl mx-auto px-6 flex items-center justify-between text-xs text-[#64748B] dark:text-[#8E9CAD]">
          <span>Sözce — Çevrimdışı öncelikli İngilizce–Türkçe çalışma defteri</span>
          <span>Veriler yalnızca bu cihazda saklanır</span>
        </div>
      </footer>

      {/* Mobile Bottom Tab Bar (56px, combined with 52px header = 108px <= 15% of mobile viewport) */}
      <nav
        aria-label="Mobil gezinme"
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-[#F7F8FA]/95 dark:bg-[#0D1117]/95 backdrop-blur-md border-t border-[#E4E7EC] dark:border-[#1E2733] pb-safe"
      >
        <div className="grid grid-cols-6 h-[56px]">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = view === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (item.id === 'library') setLibraryTypeFilter('all');
                  navigate(item.id);
                }}
                className={`flex flex-col items-center justify-center gap-0.5 min-h-[44px] transition-colors cursor-pointer ${
                  active
                    ? 'text-[#3674DE] dark:text-[#85B4FB]'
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

      {/* Non-intrusive offline indicator */}
      <OfflineIndicator />

      {/* Custom card creation/editing modal */}
      <EntryModal
        open={modalOpen}
        initialEntry={editingEntry}
        onClose={() => setModalOpen(false)}
        onSave={handleSaveEntry}
      />
    </div>
  );
}
