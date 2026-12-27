import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  BookOpen,
  CheckCircle2,
  Repeat2,
  RotateCcw,
  RotateCw,
  Shuffle,
  Volume2,
} from 'lucide-react';
import { CEFR_LEVELS, ENTRY_TYPES, ENTRY_TYPE_LABELS } from '../data/curriculum';
import { speakEnglish } from '../lib/speech';
import {
  AppSettings,
  CardBucket,
  CardProgress,
  CEFRLevel,
  EntryType,
  VocabEntry,
} from '../types';

interface HomeRandomViewProps {
  entries: VocabEntry[];
  progress: Record<string, CardProgress>;
  settings: AppSettings;
  onChangeRandomLevels: (levels: CEFRLevel[]) => void;
  onChangeRandomTypes: (types: EntryType[]) => void;
  onSetBucket: (entryId: string, bucket: CardBucket | null) => void;
  onToggleFavorite: (entryId: string) => void;
  onOpenLists: (tab: CardBucket) => void;
}

const BUCKET_META: Record<
  CardBucket,
  { label: string; shortLabel: string }
> = {
  to_study: { label: 'Çalışılacak', shortLabel: 'Çalışılacak' },
  to_review: { label: 'Tekrar Edilecek', shortLabel: 'Tekrar' },
  known: { label: 'Biliyorum', shortLabel: 'Biliyorum' },
};

export const HomeRandomView: React.FC<HomeRandomViewProps> = ({
  entries,
  progress,
  settings,
  onChangeRandomLevels,
  onChangeRandomTypes,
  onSetBucket,
  onToggleFavorite,
  onOpenLists,
}) => {
  const selectedLevels = useMemo<CEFRLevel[]>(() => {
    const lvls = settings.randomLevels;
    return Array.isArray(lvls) ? lvls : [...CEFR_LEVELS];
  }, [settings.randomLevels]);

  const selectedTypes = useMemo<EntryType[]>(() => {
    const ts = settings.randomTypes;
    return Array.isArray(ts) ? ts : [...ENTRY_TYPES];
  }, [settings.randomTypes]);

  const [history, setHistory] = useState<string[]>([]);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [flipped, setFlipped] = useState(false);
  const [lastAction, setLastAction] = useState<{
    entryId: string;
    term: string;
    bucket: CardBucket;
    previousBucket: CardBucket | null;
  } | null>(null);

  const entryMap = useMemo(() => {
    const map = new Map<string, VocabEntry>();
    entries.forEach((e) => map.set(e.id, e));
    return map;
  }, [entries]);

  // All unmarked cards within selected levels and types
  const eligibleEntries = useMemo(() => {
    if (selectedLevels.length === 0 || selectedTypes.length === 0) return [];
    const levelSet = new Set<CEFRLevel>(selectedLevels);
    const typeSet = new Set<EntryType>(selectedTypes);
    return entries.filter(
      (e) => levelSet.has(e.level) && typeSet.has(e.type) && !progress[e.id]?.bucket
    );
  }, [entries, progress, selectedLevels, selectedTypes]);

  // Bucket counts across entire library
  const counts = useMemo(() => {
    let to_study = 0;
    let to_review = 0;
    let known = 0;
    for (const e of entries) {
      const b = progress[e.id]?.bucket;
      if (b === 'to_study') to_study += 1;
      else if (b === 'to_review') to_review += 1;
      else if (b === 'known') known += 1;
    }
    return { to_study, to_review, known };
  }, [entries, progress]);

  const pickRandomFrom = useCallback(
    (pool: VocabEntry[], excludeId?: string | null): VocabEntry | null => {
      if (pool.length === 0) return null;
      const filtered = excludeId && pool.length > 1 ? pool.filter((e) => e.id !== excludeId) : pool;
      return filtered[Math.floor(Math.random() * filtered.length)] || null;
    },
    []
  );

  // Ensure a valid unmarked card from selected levels & types is always displayed when available
  useEffect(() => {
    if (selectedLevels.length === 0 || selectedTypes.length === 0) {
      setCurrentId(null);
      setFlipped(false);
      return;
    }
    const levelSet = new Set<CEFRLevel>(selectedLevels);
    const typeSet = new Set<EntryType>(selectedTypes);
    const current = currentId ? entryMap.get(currentId) : undefined;
    const isStillValid =
      current &&
      levelSet.has(current.level) &&
      typeSet.has(current.type) &&
      !progress[current.id]?.bucket;

    if (!isStillValid) {
      const next = pickRandomFrom(eligibleEntries, currentId);
      setCurrentId(next ? next.id : null);
      setFlipped(false);
    }
  }, [currentId, eligibleEntries, entryMap, pickRandomFrom, progress, selectedLevels, selectedTypes]);

  const activeEntry = currentId ? entryMap.get(currentId) : undefined;

  useEffect(() => {
    if (activeEntry && settings.autoPronounce && !flipped) {
      speakEnglish(activeEntry.term, {
        accent: settings.accent,
        rate: settings.speechRate,
        gender: settings.voiceGender,
        voiceURI: settings.voiceURI,
      });
    }
  }, [
    activeEntry,
    flipped,
    settings.accent,
    settings.autoPronounce,
    settings.speechRate,
    settings.voiceGender,
    settings.voiceURI,
  ]);

  const handleToggleLevel = (lvl: CEFRLevel) => {
    const exists = selectedLevels.includes(lvl);
    const next = exists
      ? selectedLevels.filter((l) => l !== lvl)
      : [...selectedLevels, lvl].sort(
          (a, b) => CEFR_LEVELS.indexOf(a) - CEFR_LEVELS.indexOf(b)
        );
    onChangeRandomLevels(next);
  };

  const handleToggleType = (t: EntryType) => {
    const exists = selectedTypes.includes(t);
    const next = exists
      ? selectedTypes.filter((item) => item !== t)
      : [...selectedTypes, t].sort(
          (a, b) => ENTRY_TYPES.indexOf(a) - ENTRY_TYPES.indexOf(b)
        );
    onChangeRandomTypes(next);
  };

  const handleRefreshRandom = useCallback(() => {
    if (eligibleEntries.length === 0) return;
    const next = pickRandomFrom(eligibleEntries, currentId);
    if (!next) return;
    if (currentId) {
      setHistory((prev) => [...prev.slice(-19), currentId]);
    }
    setCurrentId(next.id);
    setFlipped(false);
  }, [currentId, eligibleEntries, pickRandomFrom]);

  const handleGoBack = useCallback(() => {
    // Walk back to the most recent history card that is still in selected levels & types & unmarked
    const levelSet = new Set<CEFRLevel>(selectedLevels);
    const typeSet = new Set<EntryType>(selectedTypes);
    for (let i = history.length - 1; i >= 0; i--) {
      const id = history[i];
      const entry = entryMap.get(id);
      if (entry && levelSet.has(entry.level) && typeSet.has(entry.type) && !progress[id]?.bucket) {
        setHistory(history.slice(0, i));
        setCurrentId(id);
        setFlipped(false);
        return;
      }
    }
    setHistory([]);
  }, [entryMap, history, progress, selectedLevels, selectedTypes]);

  const canGoBack = useMemo(() => {
    const levelSet = new Set<CEFRLevel>(selectedLevels);
    const typeSet = new Set<EntryType>(selectedTypes);
    return history.some((id) => {
      const entry = entryMap.get(id);
      return !!entry && levelSet.has(entry.level) && typeSet.has(entry.type) && !progress[id]?.bucket;
    });
  }, [entryMap, history, progress, selectedLevels, selectedTypes]);

  const handleClassify = useCallback(
    (bucket: CardBucket) => {
      if (!activeEntry) return;
      const prevBucket = progress[activeEntry.id]?.bucket ?? null;
      const remaining = eligibleEntries.filter((e) => e.id !== activeEntry.id);
      const next = pickRandomFrom(remaining, activeEntry.id);

      setLastAction({
        entryId: activeEntry.id,
        term: activeEntry.term,
        bucket,
        previousBucket: prevBucket,
      });

      onSetBucket(activeEntry.id, bucket);
      setCurrentId(next ? next.id : null);
      setFlipped(false);
    },
    [activeEntry, eligibleEntries, onSetBucket, pickRandomFrom, progress]
  );

  const handleUndo = useCallback(() => {
    if (!lastAction) return;
    onSetBucket(lastAction.entryId, lastAction.previousBucket);
    const entry = entryMap.get(lastAction.entryId);
    if (
      entry &&
      selectedLevels.includes(entry.level) &&
      selectedTypes.includes(entry.type) &&
      lastAction.previousBucket === null
    ) {
      setCurrentId(entry.id);
      setFlipped(false);
    }
    setLastAction(null);
  }, [entryMap, lastAction, onSetBucket, selectedLevels, selectedTypes]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (!activeEntry) return;

      if (e.code === 'Space' || e.key === 'Enter') {
        e.preventDefault();
        setFlipped((f) => !f);
      } else if (e.key === '1') {
        e.preventDefault();
        handleClassify('to_study');
      } else if (e.key === '2') {
        e.preventDefault();
        handleClassify('to_review');
      } else if (e.key === '3') {
        e.preventDefault();
        handleClassify('known');
      } else if (e.key.toLowerCase() === 'r' || e.key === 'ArrowRight') {
        e.preventDefault();
        handleRefreshRandom();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handleGoBack();
      } else if (e.key.toLowerCase() === 'a') {
        e.preventDefault();
        speakEnglish(flipped ? activeEntry.exampleEn : activeEntry.term, {
          accent: settings.accent,
          rate: settings.speechRate,
          gender: settings.voiceGender,
          voiceURI: settings.voiceURI,
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeEntry,
    flipped,
    handleClassify,
    handleGoBack,
    handleRefreshRandom,
    settings.accent,
    settings.speechRate,
    settings.voiceGender,
    settings.voiceURI,
  ]);

  const allLevelsChecked = selectedLevels.length === CEFR_LEVELS.length;
  const allTypesChecked = selectedTypes.length === ENTRY_TYPES.length;
  const selectedLevelSet = useMemo(() => new Set<CEFRLevel>(selectedLevels), [selectedLevels]);
  const selectedTypeSet = useMemo(() => new Set<EntryType>(selectedTypes), [selectedTypes]);

  return (
    <div className="w-full max-w-2xl mx-auto space-y-1.5 animate-fade-in">
      {/* Compact Level & Type Checkboxes (Flush with Card Width) */}
      <section className="w-full space-y-1.5">
        {/* Levels */}
        <div className="grid w-full grid-cols-6 gap-1">
          {CEFR_LEVELS.map((lvl) => {
            const checked = selectedLevels.includes(lvl);
            const leftInLevel = entries.filter(
              (e) => e.level === lvl && selectedTypeSet.has(e.type) && !progress[e.id]?.bucket
            ).length;
            return (
              <label
                key={lvl}
                className={`flex flex-col items-center justify-center gap-0.5 w-full min-w-0 overflow-hidden px-0.5 sm:px-2 py-0.5 rounded-lg border text-center cursor-pointer transition-colors select-none ${
                  checked
                    ? 'border-[#4F8FF7] dark:border-[#74A8FA] bg-[#EEF4FE] dark:bg-[#15253E] text-[#14181F] dark:text-[#EDF1F7]'
                    : 'border-[#DCE2E9] dark:border-[#242F3D] bg-[#FAFBFD] dark:bg-[#121820] text-[#526071] dark:text-[#94A3B8] hover:border-[#9FBFF5]'
                }`}
              >
                <span className="inline-flex items-center justify-center gap-0.5 sm:gap-1.5 max-w-full">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => handleToggleLevel(lvl)}
                    className="w-3.5 h-3.5 sm:w-4 sm:h-4 accent-[#4F8FF7] rounded cursor-pointer shrink-0"
                  />
                  <span className="font-mono text-[11px] sm:text-xs font-semibold leading-none">{lvl}</span>
                </span>
                <span className="font-mono text-[10px] sm:text-[11px] tabular-nums opacity-75 leading-none min-w-[3ch] text-center">
                  {leftInLevel}
                </span>
              </label>
            );
          })}
        </div>

        {/* Types */}
        <div className="grid w-full grid-cols-5 gap-1">
          {ENTRY_TYPES.map((t) => {
            const checked = selectedTypes.includes(t);
            const leftInType = entries.filter(
              (e) => e.type === t && selectedLevelSet.has(e.level) && !progress[e.id]?.bucket
            ).length;
            const shortLabel = t === 'phrasal' ? 'Phrasal' : ENTRY_TYPE_LABELS[t];
            return (
              <label
                key={t}
                className={`flex flex-col items-center justify-center gap-0.5 w-full min-w-0 overflow-hidden px-0.5 sm:px-2 py-0.5 rounded-lg border text-center cursor-pointer transition-colors select-none ${
                  checked
                    ? 'border-[#6366F1]/70 dark:border-[#818CF8]/70 bg-[#F0F1FE] dark:bg-[#1C213B] text-[#1E2144] dark:text-[#EEF0FF]'
                    : 'border-[#DCE2E9] dark:border-[#242F3D] bg-[#FAFBFD] dark:bg-[#121820] text-[#526071] dark:text-[#94A3B8] hover:border-[#C7D2FE]'
                }`}
              >
                <span className="text-[10.5px] sm:text-xs font-medium leading-none whitespace-nowrap max-w-full truncate">
                  <span className="sm:hidden">{shortLabel}</span>
                  <span className="hidden sm:inline">{ENTRY_TYPE_LABELS[t]}</span>
                </span>
                <span className="inline-flex items-center justify-center gap-1 max-w-full">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => handleToggleType(t)}
                    className="w-3.5 h-3.5 sm:w-4 sm:h-4 accent-[#6366F1] rounded cursor-pointer shrink-0"
                  />
                  <span className="font-mono text-[10px] sm:text-[11px] tabular-nums opacity-75 leading-none min-w-[3ch] text-left">
                    {leftInType}
                  </span>
                </span>
              </label>
            );
          })}
        </div>
      </section>

      {/* Main Random Card Stage */}
      {selectedLevels.length === 0 || selectedTypes.length === 0 ? (
        <div className="flex flex-col items-center justify-center text-center min-h-[224px] sm:min-h-[280px] py-6 px-4 rounded-xl bg-white dark:bg-[#161D26] border border-[#E4E7EC] dark:border-[#242F3D] space-y-3">
          <h2 className="text-lg font-semibold text-[#14181F] dark:text-[#EDF1F7]">
            {selectedLevels.length === 0 ? 'En az bir seviye seçin' : 'En az bir tür seçin'}
          </h2>
          <p className="text-xs sm:text-sm text-[#526071] dark:text-[#94A3B8] max-w-sm mx-auto">
            Yukarıdaki kutucuklardan rastgele kart görmek istediğiniz seviye ve türleri işaretleyin.
          </p>
          <button
            type="button"
            onClick={() => {
              if (selectedLevels.length === 0) onChangeRandomLevels([...CEFR_LEVELS]);
              if (selectedTypes.length === 0) onChangeRandomTypes([...ENTRY_TYPES]);
            }}
            className="min-h-[40px] px-5 py-2 rounded-xl bg-[#4F8FF7] text-white text-sm font-semibold hover:bg-[#3674DE] transition-colors cursor-pointer"
          >
            {selectedLevels.length === 0 ? 'Tüm Seviyeleri Seç' : 'Tüm Türleri Seç'}
          </button>
        </div>
      ) : !activeEntry ? (
        <div className="flex flex-col items-center justify-center text-center min-h-[224px] sm:min-h-[280px] py-6 px-4 rounded-xl bg-white dark:bg-[#161D26] border border-[#E4E7EC] dark:border-[#242F3D] space-y-3">
          <div className="w-11 h-11 rounded-full bg-[#ECFDF5] dark:bg-[#0F291E] text-[#059669] dark:text-[#6EE7B7] mx-auto flex items-center justify-center">
            <CheckCircle2 className="w-6 h-6" />
          </div>
          <h2 className="text-lg font-semibold text-[#14181F] dark:text-[#EDF1F7]">
            Seçili filtrelerde kart kalmadı
          </h2>
          <p className="text-xs sm:text-sm text-[#526071] dark:text-[#94A3B8] max-w-sm mx-auto">
            Bu seviye ve türlerdeki tüm kartları listelere ayırdınız. Diğer seçenekleri açabilir veya listelerinizi gözden geçirebilirsiniz.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
            {(!allLevelsChecked || !allTypesChecked) && (
              <button
                type="button"
                onClick={() => {
                  onChangeRandomLevels([...CEFR_LEVELS]);
                  onChangeRandomTypes([...ENTRY_TYPES]);
                }}
                className="min-h-[40px] px-5 py-2 rounded-xl bg-[#4F8FF7] text-white text-sm font-semibold hover:bg-[#3674DE] transition-colors cursor-pointer"
              >
                Tüm Seviye ve Türleri Aç
              </button>
            )}
            <button
              type="button"
              onClick={() => onOpenLists('to_study')}
              className="min-h-[40px] px-4 py-2 rounded-xl border border-[#D4DBE3] dark:border-[#2C3947] text-sm font-medium text-[#14181F] dark:text-[#EDF1F7] hover:border-[#4F8FF7] cursor-pointer"
            >
              Listelerime Git
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-1.5">
          {/* Flip Flashcard */}
          <div className="flashcard-scene">
            <div
              className={`flashcard-inner relative w-full min-h-[224px] sm:min-h-[280px] ${
                flipped ? 'is-flipped' : ''
              }`}
            >
              {/* Front Face */}
              <div
                role="button"
                tabIndex={0}
                onClick={() => setFlipped(true)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setFlipped(true);
                  }
                }}
                aria-label="Cevabı görmek için karta dokun"
                className="flashcard-face absolute inset-0 flex flex-col justify-between px-3.5 sm:px-5 pt-1 pb-2.5 sm:pt-1.5 sm:pb-3 rounded-xl bg-white dark:bg-[#161D26] border border-[#E4E7EC] dark:border-[#242F3D] cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2 min-h-[22px] leading-none">
                  <span className="text-xs text-[#526071] dark:text-[#94A3B8] truncate">
                    {activeEntry.level} <span aria-hidden="true">·</span>{' '}
                    {ENTRY_TYPE_LABELS[activeEntry.type]} <span aria-hidden="true">·</span>{' '}
                    {activeEntry.topic}
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleFavorite(activeEntry.id);
                    }}
                    aria-pressed={Boolean(progress[activeEntry.id]?.favorite)}
                    aria-label={
                      progress[activeEntry.id]?.favorite
                        ? `${activeEntry.term} favorilerden çıkar`
                        : `${activeEntry.term} favorilere ekle`
                    }
                    title={
                      progress[activeEntry.id]?.favorite ? 'Favorilerden çıkar' : 'Favorilere ekle'
                    }
                    className={`min-h-[26px] min-w-[26px] -mr-1 flex items-center justify-center rounded-md transition-colors shrink-0 cursor-pointer ${
                      progress[activeEntry.id]?.favorite
                        ? 'text-[#B45309] dark:text-[#FBBF24] hover:bg-[#FEF3C7]/70 dark:hover:bg-[#2E2208]'
                        : 'text-[#64748B] dark:text-[#8E9CAD] hover:bg-[#F1F4F7] dark:hover:bg-[#222C38]'
                    }`}
                  >
                    <Bookmark
                      className="w-4 h-4"
                      fill={progress[activeEntry.id]?.favorite ? 'currentColor' : 'none'}
                    />
                  </button>
                </div>

                <div className="text-center space-y-2 my-auto py-3 sm:py-5">
                  <h2 className="text-[clamp(1.75rem,5vw,2.75rem)] leading-tight font-semibold text-[#14181F] dark:text-[#EDF1F7]">
                    {activeEntry.term}
                  </h2>
                  {activeEntry.ipa && (
                    <p className="font-mono text-sm text-[#64748B] dark:text-[#8E9CAD]">
                      {activeEntry.ipa}
                    </p>
                  )}
                  <p className="text-xs text-[#64748B] dark:text-[#8392A5]">
                    {activeEntry.partOfSpeech}
                  </p>
                </div>

                <div className="h-1" aria-hidden="true" />
              </div>

              {/* Back Face */}
              <div
                role="button"
                tabIndex={0}
                onClick={() => setFlipped(false)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setFlipped(false);
                  }
                }}
                aria-label="Ön yüze dönmek için karta dokun"
                className="flashcard-face flashcard-back absolute inset-0 flex flex-col justify-between px-3.5 sm:px-5 pt-1 pb-2.5 sm:pt-1.5 sm:pb-3 rounded-xl bg-white dark:bg-[#161D26] border border-[#4F8FF7]/40 dark:border-[#74A8FA]/40 overflow-y-auto cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2 min-h-[22px] leading-none">
                  <span className="text-xs text-[#526071] dark:text-[#94A3B8] truncate">
                    {activeEntry.level} <span aria-hidden="true">·</span>{' '}
                    {ENTRY_TYPE_LABELS[activeEntry.type]} <span aria-hidden="true">·</span>{' '}
                    {activeEntry.partOfSpeech}
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleFavorite(activeEntry.id);
                    }}
                    aria-pressed={Boolean(progress[activeEntry.id]?.favorite)}
                    aria-label={
                      progress[activeEntry.id]?.favorite
                        ? `${activeEntry.term} favorilerden çıkar`
                        : `${activeEntry.term} favorilere ekle`
                    }
                    title={
                      progress[activeEntry.id]?.favorite ? 'Favorilerden çıkar' : 'Favorilere ekle'
                    }
                    className={`min-h-[26px] min-w-[26px] -mr-1 flex items-center justify-center rounded-md transition-colors shrink-0 cursor-pointer ${
                      progress[activeEntry.id]?.favorite
                        ? 'text-[#B45309] dark:text-[#FBBF24] hover:bg-[#FEF3C7]/70 dark:hover:bg-[#2E2208]'
                        : 'text-[#64748B] dark:text-[#8E9CAD] hover:bg-[#F1F4F7] dark:hover:bg-[#222C38]'
                    }`}
                  >
                    <Bookmark
                      className="w-4 h-4"
                      fill={progress[activeEntry.id]?.favorite ? 'currentColor' : 'none'}
                    />
                  </button>
                </div>

                <div className="space-y-3 py-2">
                  <div>
                    <p className="text-xs text-[#64748B] dark:text-[#8E9CAD]">{activeEntry.term}</p>
                    <h2 className="text-2xl sm:text-3xl font-semibold text-[#357ABD] dark:text-[#85B4FB] mt-0.5">
                      {activeEntry.trMeaning}
                    </h2>
                    {activeEntry.altMeanings && activeEntry.altMeanings.length > 0 && (
                      <p className="text-xs text-[#526071] dark:text-[#94A3B8] mt-1">
                        Diğer anlamlar: {activeEntry.altMeanings.join(', ')}
                      </p>
                    )}
                  </div>

                  <p className="text-sm text-[#394654] dark:text-[#C5D0DC] leading-relaxed">
                    {activeEntry.enDefinition}
                  </p>

                  <div className="pt-3 border-t border-[#E8ECF0] dark:border-[#242F3D] space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-medium text-[#14181F] dark:text-[#EDF1F7]">
                        “{activeEntry.exampleEn}”
                      </p>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          speakEnglish(activeEntry.exampleEn, {
                            accent: settings.accent,
                            rate: settings.speechRate,
                            gender: settings.voiceGender,
                            voiceURI: settings.voiceURI,
                          });
                        }}
                        className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-md text-[#64748B] dark:text-[#8E9CAD] hover:bg-[#F1F4F7] dark:hover:bg-[#222C38] shrink-0 cursor-pointer"
                        aria-label="Örnek cümleyi dinle"
                      >
                        <Volume2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <p className="text-xs text-[#526071] dark:text-[#94A3B8]">
                      {activeEntry.exampleTr}
                    </p>
                  </div>

                  {activeEntry.usageNote && (
                    <p className="text-xs leading-relaxed text-[#7C4A03] dark:text-[#FCD34D] bg-[#FFFBEB] dark:bg-[#2A1E0A] px-3.5 py-2.5 rounded-lg">
                      <strong>Not:</strong> {activeEntry.usageNote}
                    </p>
                  )}

                  {activeEntry.related && activeEntry.related.length > 0 && (
                    <p className="text-xs text-[#526071] dark:text-[#94A3B8]">
                      <span className="font-medium text-[#394654] dark:text-[#C5D0DC]">İlişkili:</span>{' '}
                      {activeEntry.related.join(' · ')}
                    </p>
                  )}
                </div>

                <div className="h-1" aria-hidden="true" />
              </div>
            </div>
          </div>

          {/* 3 Main Classification Buttons */}
          <div className="grid grid-cols-3 gap-1.5 sm:gap-2.5">
            <button
              type="button"
              onClick={() => handleClassify('to_study')}
              className="flex flex-col items-center justify-center gap-1 min-h-[54px] px-1.5 py-2 rounded-xl border border-[#E8D0A9] dark:border-[#594017] bg-[#FFFBEB] dark:bg-[#271C0B] text-[#92400E] dark:text-[#FCD34D] hover:opacity-90 transition-opacity cursor-pointer"
            >
              <BookOpen className="w-5 h-5" aria-hidden="true" />
              <span className="text-xs sm:text-sm font-semibold leading-tight text-center">
                Çalışılacak
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleClassify('to_review')}
              className="flex flex-col items-center justify-center gap-1 min-h-[54px] px-1.5 py-2 rounded-xl border border-[#BED6FC] dark:border-[#264575] bg-[#EEF4FE] dark:bg-[#15253E] text-[#3674DE] dark:text-[#9AC2FC] hover:opacity-90 transition-opacity cursor-pointer"
            >
              <RotateCw className="w-5 h-5" aria-hidden="true" />
              <span className="text-xs sm:text-sm font-semibold leading-tight text-center">
                Tekrar Edilecek
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleClassify('known')}
              className="flex flex-col items-center justify-center gap-1 min-h-[54px] px-1.5 py-2 rounded-xl border border-[#B5DAC6] dark:border-[#1E4A35] bg-[#ECFDF5] dark:bg-[#0F291E] text-[#065F46] dark:text-[#6EE7B7] hover:opacity-90 transition-opacity cursor-pointer"
            >
              <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
              <span className="text-xs sm:text-sm font-semibold leading-tight text-center">
                Biliyorum
              </span>
            </button>
          </div>

          {/* Refresh Random, Back, Flip & Listen Strip */}
          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={handleGoBack}
              disabled={!canGoBack}
              className="inline-flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 min-h-[54px] min-w-[48px] sm:min-w-[52px] px-1.5 sm:px-3.5 rounded-xl border border-[#D4DBE3] dark:border-[#2C3947] bg-white dark:bg-[#161D26] text-[10px] sm:text-sm font-medium text-[#14181F] dark:text-[#EDF1F7] hover:border-[#4F8FF7] disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer shrink-0"
              aria-label="Önceki kart (Sol ok)"
              title="Önceki (Sol ok)"
            >
              <ArrowLeft className="w-4 h-4 sm:w-5 sm:h-5" aria-hidden="true" />
              <span className="leading-none">Önceki</span>
            </button>

            <button
              type="button"
              onClick={handleRefreshRandom}
              disabled={eligibleEntries.length <= 1}
              className="flex-1 min-w-0 inline-flex items-center justify-center gap-1.5 sm:gap-2 min-h-[54px] px-2.5 sm:px-4 rounded-xl bg-[#4F8FF7] text-white text-xs sm:text-base font-semibold hover:bg-[#3674DE] dark:hover:bg-[#649FF9] disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <Shuffle className="w-4 h-4 sm:w-5 sm:h-5 shrink-0" aria-hidden="true" />
              <span className="leading-tight text-center">Rastgele Kartı Yenile</span>
            </button>

            <button
              type="button"
              onClick={() => setFlipped((f) => !f)}
              aria-pressed={flipped}
              className={`inline-flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 min-h-[54px] min-w-[48px] sm:min-w-[52px] px-1.5 sm:px-3.5 rounded-xl border text-[10px] sm:text-sm font-medium transition-colors cursor-pointer shrink-0 ${
                flipped
                  ? 'border-[#4F8FF7] dark:border-[#74A8FA] bg-[#EEF4FE] dark:bg-[#15253E] text-[#357ABD] dark:text-[#85B4FB]'
                  : 'border-[#D4DBE3] dark:border-[#2C3947] bg-white dark:bg-[#161D26] text-[#14181F] dark:text-[#EDF1F7] hover:border-[#4F8FF7] hover:text-[#357ABD] dark:hover:text-[#85B4FB]'
              }`}
              aria-label={flipped ? 'Kartın ön yüzünü göster' : 'Kartı çevir ve anlamını göster'}
              title="Çevir (Boşluk)"
            >
              <Repeat2 className="w-4 h-4 sm:w-5 sm:h-5" aria-hidden="true" />
              <span className="leading-none">Çevir</span>
            </button>

            <button
              type="button"
              onClick={() =>
                speakEnglish(flipped ? activeEntry.exampleEn : activeEntry.term, {
                  accent: settings.accent,
                  rate: settings.speechRate,
                  gender: settings.voiceGender,
                  voiceURI: settings.voiceURI,
                })
              }
              className="inline-flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 min-h-[54px] min-w-[48px] sm:min-w-[52px] px-1.5 sm:px-3.5 rounded-xl border border-[#D4DBE3] dark:border-[#2C3947] bg-white dark:bg-[#161D26] text-[10px] sm:text-sm font-medium text-[#14181F] dark:text-[#EDF1F7] hover:border-[#4F8FF7] hover:text-[#357ABD] dark:hover:text-[#85B4FB] transition-colors cursor-pointer shrink-0"
              aria-label={flipped ? 'Örnek cümleyi dinle (A)' : 'Telaffuzu dinle (A)'}
              title={flipped ? 'Örnek cümleyi dinle (A)' : 'Dinle (A)'}
            >
              <Volume2 className="w-4 h-4 sm:w-5 sm:h-5" aria-hidden="true" />
              <span className="leading-none">Dinle</span>
            </button>
          </div>

          {/* Undo Bar */}
          {lastAction && (
            <div
              role="status"
              className="flex items-center justify-between gap-3 px-3 py-2 rounded-xl bg-white dark:bg-[#161D26] border border-[#E4E7EC] dark:border-[#242F3D] text-xs"
            >
              <span className="text-[#526071] dark:text-[#94A3B8] truncate">
                <strong className="text-[#14181F] dark:text-[#EDF1F7]">{lastAction.term}</strong> →{' '}
                {BUCKET_META[lastAction.bucket].label} listesine eklendi
              </span>
              <button
                type="button"
                onClick={handleUndo}
                className="inline-flex items-center gap-1 font-semibold text-[#357ABD] dark:text-[#85B4FB] hover:underline shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                Geri al
              </button>
            </div>
          )}
        </div>
      )}

      {/* Quick 3-Bucket Summary Links */}
      <section className="grid grid-cols-3 gap-1.5 sm:gap-2.5 pt-0.5">
        {(
          [
            { id: 'to_study' as const, label: 'Çalışılacak', count: counts.to_study, accent: 'text-[#92400E] dark:text-[#FCD34D]' },
            { id: 'to_review' as const, label: 'Tekrar Edilecek', count: counts.to_review, accent: 'text-[#3674DE] dark:text-[#85B4FB]' },
            { id: 'known' as const, label: 'Biliyorum', count: counts.known, accent: 'text-[#065F46] dark:text-[#6EE7B7]' },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => onOpenLists(item.id)}
            className="text-left p-2.5 sm:p-3.5 rounded-xl bg-white dark:bg-[#161D26] border border-[#E4E7EC] dark:border-[#242F3D] hover:border-[#4F8FF7] dark:hover:border-[#74A8FA] transition-colors cursor-pointer"
          >
            <p className={`font-mono text-lg sm:text-2xl font-semibold tabular-nums leading-tight ${item.accent}`}>
              {item.count}
            </p>
            <p className="mt-0.5 text-[11px] sm:text-xs text-[#526071] dark:text-[#94A3B8] leading-tight">
              {item.label}
            </p>
          </button>
        ))}
      </section>
    </div>
  );
};
