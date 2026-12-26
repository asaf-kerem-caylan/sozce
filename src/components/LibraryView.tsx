import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Eye,
  Folder,
  FolderOpen,
  Search,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import {
  CEFR_LEVELS,
  ENTRY_TYPES,
  ENTRY_TYPE_LABELS,
  normalizeText,
  TOPICS,
} from '../data/curriculum';
import { speakEnglish } from '../lib/speech';
import {
  AppSettings,
  CardBucket,
  CardProgress,
  CEFRLevel,
  EntryType,
  VocabEntry,
} from '../types';

interface LibraryViewProps {
  entries: VocabEntry[];
  progress: Record<string, CardProgress>;
  settings: AppSettings;
  initialTypeFilter?: EntryType | 'all';
  onToggleFavorite: (id: string) => void;
  onToggleViewed: (id: string) => void;
  onSetBucket?: (id: string, bucket: CardBucket | null) => void;
  onMarkStatus: (id: string, status: 'mastered' | 'new') => void;
  onDeleteEntry: (id: string) => void;
}

const STATUS_LABELS: Record<string, string> = {
  new: 'Yeni',
  learning: 'Öğreniliyor',
  review: 'Tekrarda',
  mastered: 'Ustalaşıldı',
};

interface TypeGroup {
  type: EntryType;
  entries: VocabEntry[];
}

interface LetterGroup {
  letter: string;
  total: number;
  types: TypeGroup[];
}

function getLetterKey(term: string): string {
  const cleaned = term.trim().replace(/^[^a-zA-Z]+/, '');
  if (!cleaned) return '#';
  return cleaned.charAt(0).toUpperCase();
}

export const LibraryView: React.FC<LibraryViewProps> = ({
  entries,
  progress,
  settings,
  initialTypeFilter = 'all',
  onToggleFavorite,
  onToggleViewed,
  onSetBucket,
  onMarkStatus: _onMarkStatus,
  onDeleteEntry,
}) => {
  const [query, setQuery] = useState('');
  const [levelFilter, setLevelFilter] = useState<CEFRLevel | 'all'>('all');
  const [typeFilter, setTypeFilter] = useState<EntryType | 'all'>(initialTypeFilter);
  const [topicFilter, setTopicFilter] = useState<string>('all');
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [onlyCustom, setOnlyCustom] = useState(false);

  const [expandedLetters, setExpandedLetters] = useState<Set<string>>(() => new Set());
  const [expandedTypes, setExpandedTypes] = useState<Set<string>>(() => new Set());
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const letterRefs = useRef<Record<string, HTMLDivElement | null>>({});

  // Sync external navigation filter changes
  useEffect(() => {
    setTypeFilter(initialTypeFilter);
  }, [initialTypeFilter]);

  const filtered = useMemo(() => {
    const q = normalizeText(query);
    return entries.filter((e) => {
      if (levelFilter !== 'all' && e.level !== levelFilter) return false;
      if (typeFilter !== 'all' && e.type !== typeFilter) return false;
      if (topicFilter !== 'all' && e.topic !== topicFilter) return false;
      if (onlyFavorites && !progress[e.id]?.favorite) return false;
      if (onlyCustom && !e.isCustom) return false;
      if (q) {
        const hay = normalizeText(
          `${e.term} ${e.trMeaning} ${(e.altMeanings || []).join(' ')} ${e.enDefinition} ${e.exampleEn} ${e.exampleTr} ${(e.related || []).join(' ')}`
        );
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [entries, progress, query, levelFilter, typeFilter, topicFilter, onlyFavorites, onlyCustom]);

  // Build alphabetical Letter -> Type -> Entries directory tree
  const tree = useMemo<LetterGroup[]>(() => {
    const letterMap = new Map<string, Map<EntryType, VocabEntry[]>>();

    for (const entry of filtered) {
      const letter = getLetterKey(entry.term);
      let typeMap = letterMap.get(letter);
      if (!typeMap) {
        typeMap = new Map<EntryType, VocabEntry[]>();
        letterMap.set(letter, typeMap);
      }
      let list = typeMap.get(entry.type);
      if (!list) {
        list = [];
        typeMap.set(entry.type, list);
      }
      list.push(entry);
    }

    const letters = Array.from(letterMap.keys()).sort((a, b) => {
      if (a === '#') return 1;
      if (b === '#') return -1;
      return a.localeCompare(b, 'en');
    });

    return letters.map((letter) => {
      const typeMap = letterMap.get(letter)!;
      const types: TypeGroup[] = [];
      let total = 0;

      for (const t of ENTRY_TYPES) {
        const list = typeMap.get(t);
        if (!list || list.length === 0) continue;
        const sorted = [...list].sort((a, b) =>
          a.term.localeCompare(b.term, 'en', { sensitivity: 'base' })
        );
        total += sorted.length;
        types.push({ type: t, entries: sorted });
      }

      return { letter, total, types };
    });
  }, [filtered]);

  const isSearching = query.trim().length > 0;

  const isLetterOpen = (letter: string) => isSearching || expandedLetters.has(letter);
  const isTypeOpen = (letter: string, type: EntryType) =>
    isSearching || expandedTypes.has(`${letter}:${type}`);

  const toggleLetter = (letter: string, typeCount: number, onlyType?: EntryType) => {
    if (isSearching) return;
    setExpandedLetters((prev) => {
      const next = new Set(prev);
      if (next.has(letter)) {
        next.delete(letter);
      } else {
        next.add(letter);
        // Auto-open the single subfolder for one-tap access when only one type exists
        if (typeCount === 1 && onlyType) {
          setExpandedTypes((tPrev) => {
            const tNext = new Set(tPrev);
            tNext.add(`${letter}:${onlyType}`);
            return tNext;
          });
        }
      }
      return next;
    });
  };

  const toggleType = (letter: string, type: EntryType) => {
    if (isSearching) return;
    const key = `${letter}:${type}`;
    setExpandedTypes((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const jumpToLetter = (letter: string, group: LetterGroup) => {
    if (!isSearching) {
      setExpandedLetters((prev) => {
        const next = new Set(prev);
        next.add(letter);
        return next;
      });
      if (group.types.length === 1) {
        setExpandedTypes((prev) => {
          const next = new Set(prev);
          next.add(`${letter}:${group.types[0].type}`);
          return next;
        });
      }
    }
    requestAnimationFrame(() => {
      letterRefs.current[letter]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  const hasOpenFolders = !isSearching && (expandedLetters.size > 0 || expandedTypes.size > 0);
  const allLettersOpen = tree.length > 0 && tree.every((g) => expandedLetters.has(g.letter));

  const handleExpandAllLetters = () => {
    setExpandedLetters(new Set(tree.map((g) => g.letter)));
  };

  const handleCollapseAll = () => {
    setExpandedLetters(new Set());
    setExpandedTypes(new Set());
    setExpandedId(null);
  };

  return (
    <div className="space-y-4 sm:space-y-5 animate-fade-in">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold text-[#14181F] dark:text-[#EDF1F7]">
            Sözlük ve arşiv
          </h1>
          <p className="text-xs text-[#526071] dark:text-[#94A3B8] mt-1">
            <span className="font-mono tabular-nums">{filtered.length}</span> /{' '}
            <span className="font-mono tabular-nums">{entries.length}</span> kayıt ·{' '}
            <span className="font-mono tabular-nums">{tree.length}</span> harf klasörü
          </p>
        </div>
      </div>

      {/* Search & Filters */}
      <div className="space-y-2.5">
        <div className="relative">
          <Search
            className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#64748B] dark:text-[#8E9CAD]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Kelime, deyim, eşdizim veya Türkçe anlam ara..."
            className="w-full min-h-[44px] pl-10 pr-10 py-2 text-sm rounded-xl border border-[#D4DBE3] dark:border-[#2A3644] bg-white dark:bg-[#161D26] text-[#14181F] dark:text-[#EDF1F7] placeholder:text-[#7D8B9B] focus:border-[#4F8FF7] dark:focus:border-[#74A8FA] transition-colors"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-[#64748B] hover:bg-[#F1F4F7] dark:hover:bg-[#222C38] cursor-pointer"
              aria-label="Aramayı temizle"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Level Segmented Buttons */}
          <div className="flex items-center gap-0.5 p-1 rounded-lg bg-[#EBEEF2] dark:bg-[#19212C] overflow-x-auto no-scrollbar max-w-full">
            <button
              type="button"
              onClick={() => setLevelFilter('all')}
              className={`min-h-[32px] px-2.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                levelFilter === 'all'
                  ? 'bg-white dark:bg-[#273241] text-[#14181F] dark:text-[#EDF1F7] shadow-sm'
                  : 'text-[#526071] dark:text-[#94A3B8]'
              }`}
            >
              Tümü
            </button>
            {CEFR_LEVELS.map((l) => (
              <button
                key={l}
                type="button"
                onClick={() => setLevelFilter(l)}
                className={`min-h-[32px] px-2.5 font-mono text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  levelFilter === l
                    ? 'bg-white dark:bg-[#273241] text-[#14181F] dark:text-[#EDF1F7] shadow-sm'
                    : 'text-[#526071] dark:text-[#94A3B8]'
                }`}
              >
                {l}
              </button>
            ))}
          </div>

          <select
            aria-label="Tür filtresi"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as EntryType | 'all')}
            className="min-h-[38px] px-3 py-1.5 text-xs font-medium rounded-lg border border-[#D4DBE3] dark:border-[#2A3644] bg-white dark:bg-[#161D26] text-[#14181F] dark:text-[#EDF1F7]"
          >
            <option value="all">Tüm türler</option>
            {ENTRY_TYPES.map((t) => (
              <option key={t} value={t}>
                {ENTRY_TYPE_LABELS[t]}
              </option>
            ))}
          </select>

          <select
            aria-label="Konu filtresi"
            value={topicFilter}
            onChange={(e) => setTopicFilter(e.target.value)}
            className="min-h-[38px] px-3 py-1.5 text-xs font-medium rounded-lg border border-[#D4DBE3] dark:border-[#2A3644] bg-white dark:bg-[#161D26] text-[#14181F] dark:text-[#EDF1F7]"
          >
            <option value="all">Tüm konular</option>
            {TOPICS.map((tp) => (
              <option key={tp} value={tp}>
                {tp}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setOnlyFavorites((v) => !v)}
            className={`min-h-[38px] px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
              onlyFavorites
                ? 'border-[#B45309] bg-[#FFFBEB] text-[#92400E] dark:bg-[#2A1E0A] dark:text-[#FCD34D]'
                : 'border-[#D4DBE3] dark:border-[#2A3644] bg-white dark:bg-[#161D26] text-[#394654] dark:text-[#C5D0DC]'
            }`}
          >
            Favoriler
          </button>

          <button
            type="button"
            onClick={() => setOnlyCustom((v) => !v)}
            className={`min-h-[38px] px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
              onlyCustom
                ? 'border-[#4F8FF7] bg-[#EEF4FE] text-[#3674DE] dark:bg-[#15253E] dark:text-[#85B4FB]'
                : 'border-[#D4DBE3] dark:border-[#2A3644] bg-white dark:bg-[#161D26] text-[#394654] dark:text-[#C5D0DC]'
            }`}
          >
            Eklediklerim
          </button>
        </div>
      </div>

      {/* Directory Tree Quick A-Z Jump Rail & Folder Actions */}
      {tree.length > 0 && (
        <div className="flex items-center justify-between gap-2">
          <div
            aria-label="Harf dizini"
            className="flex items-center gap-1 overflow-x-auto no-scrollbar py-0.5 min-w-0 flex-1"
          >
            {tree.map((group) => {
              const active = isLetterOpen(group.letter);
              return (
                <button
                  key={group.letter}
                  type="button"
                  onClick={() => jumpToLetter(group.letter, group)}
                  className={`min-w-[28px] h-[28px] px-1.5 rounded-md font-mono text-xs font-semibold transition-colors shrink-0 cursor-pointer ${
                    active
                      ? 'bg-[#4F8FF7] text-white'
                      : 'bg-white dark:bg-[#161D26] border border-[#DCE2E9] dark:border-[#242F3D] text-[#394654] dark:text-[#C5D0DC] hover:border-[#4F8FF7] dark:hover:border-[#74A8FA]'
                  }`}
                >
                  {group.letter}
                </button>
              );
            })}
          </div>

          {!isSearching && (
            <div className="flex items-center gap-2 shrink-0">
              {hasOpenFolders && (
                <button
                  type="button"
                  onClick={handleCollapseAll}
                  className="text-[11px] sm:text-xs font-medium text-[#526071] dark:text-[#94A3B8] hover:text-[#14181F] dark:hover:text-[#EDF1F7] whitespace-nowrap cursor-pointer"
                >
                  Tümünü kapat
                </button>
              )}
              {!allLettersOpen && (
                <button
                  type="button"
                  onClick={handleExpandAllLetters}
                  className="text-[11px] sm:text-xs font-medium text-[#3674DE] dark:text-[#85B4FB] hover:underline whitespace-nowrap cursor-pointer"
                >
                  Harfleri aç
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Alphabetical Letter -> Type -> Entry Directory Tree */}
      {tree.length === 0 ? (
        <div className="text-center py-16 px-6 rounded-2xl bg-white dark:bg-[#161D26] border border-[#E4E7EC] dark:border-[#242F3D] space-y-3">
          <h2 className="text-lg font-semibold text-[#14181F] dark:text-[#EDF1F7]">
            Eşleşen kayıt bulunamadı
          </h2>
          <p className="text-sm text-[#526071] dark:text-[#94A3B8]">
            Arama terimini veya filtreleri değiştirerek tekrar deneyebilirsin.
          </p>
        </div>
      ) : (
        <div className="rounded-xl bg-white dark:bg-[#161D26] border border-[#E4E7EC] dark:border-[#242F3D] divide-y divide-[#EBEEF2] dark:divide-[#222C38] overflow-hidden">
          {tree.map((group) => {
            const letterOpen = isLetterOpen(group.letter);

            return (
              <div
                key={group.letter}
                ref={(el) => {
                  letterRefs.current[group.letter] = el;
                }}
                className="scroll-mt-[62px]"
              >
                {/* Level 1: Letter Folder */}
                <button
                  type="button"
                  onClick={() => toggleLetter(group.letter, group.types.length, group.types[0]?.type)}
                  aria-expanded={letterOpen}
                  className={`w-full flex items-center justify-between gap-3 px-3 sm:px-4 py-2.5 text-left transition-colors cursor-pointer ${
                    letterOpen
                      ? 'bg-[#F4F8FF] dark:bg-[#131E30]'
                      : 'hover:bg-[#FAFBFD] dark:hover:bg-[#1B2430]'
                  }`}
                >
                  <span className="inline-flex items-center gap-2 min-w-0">
                    {letterOpen ? (
                      <ChevronDown className="w-4 h-4 text-[#64748B] dark:text-[#8E9CAD] shrink-0" aria-hidden="true" />
                    ) : (
                      <ChevronRight className="w-4 h-4 text-[#64748B] dark:text-[#8E9CAD] shrink-0" aria-hidden="true" />
                    )}
                    {letterOpen ? (
                      <FolderOpen className="w-4 h-4 text-[#4F8FF7] dark:text-[#74A8FA] shrink-0" aria-hidden="true" />
                    ) : (
                      <Folder className="w-4 h-4 text-[#4F8FF7] dark:text-[#74A8FA] shrink-0" aria-hidden="true" />
                    )}
                    <span className="font-mono text-sm sm:text-base font-bold text-[#14181F] dark:text-[#EDF1F7]">
                      {group.letter}
                    </span>
                    <span className="text-[11px] text-[#64748B] dark:text-[#8E9CAD] truncate">
                      {group.types.length} tür
                    </span>
                  </span>

                  <span className="font-mono text-xs tabular-nums font-medium text-[#526071] dark:text-[#94A3B8] shrink-0">
                    {group.total}
                  </span>
                </button>

                {/* Level 2: Type Subfolders */}
                {letterOpen && (
                  <div className="ml-2.5 sm:ml-6 border-l border-[#DCE2E9] dark:border-[#2A3644]">
                    {group.types.map((typeGroup) => {
                      const typeOpen = isTypeOpen(group.letter, typeGroup.type);

                      return (
                        <div key={typeGroup.type} className="border-t border-[#F0F2F5] dark:border-[#1E2733] first:border-t-0">
                          <button
                            type="button"
                            onClick={() => toggleType(group.letter, typeGroup.type)}
                            aria-expanded={typeOpen}
                            className={`w-full flex items-center justify-between gap-2 pl-2 sm:pl-3 pr-3 sm:pr-4 py-2 text-left transition-colors cursor-pointer ${
                              typeOpen
                                ? 'bg-[#F5F5FE] dark:bg-[#191E34]'
                                : 'hover:bg-[#FAFBFD] dark:hover:bg-[#1A222E]'
                            }`}
                          >
                            <span className="inline-flex items-center gap-1.5 sm:gap-2 min-w-0">
                              {typeOpen ? (
                                <ChevronDown className="w-3.5 h-3.5 text-[#64748B] dark:text-[#8E9CAD] shrink-0" aria-hidden="true" />
                              ) : (
                                <ChevronRight className="w-3.5 h-3.5 text-[#64748B] dark:text-[#8E9CAD] shrink-0" aria-hidden="true" />
                              )}
                              {typeOpen ? (
                                <FolderOpen className="w-3.5 h-3.5 text-[#6366F1] dark:text-[#818CF8] shrink-0" aria-hidden="true" />
                              ) : (
                                <Folder className="w-3.5 h-3.5 text-[#6366F1] dark:text-[#818CF8] shrink-0" aria-hidden="true" />
                              )}
                              <span className="text-xs sm:text-sm font-semibold text-[#1E2144] dark:text-[#E5E8FF] truncate">
                                {ENTRY_TYPE_LABELS[typeGroup.type]}
                              </span>
                            </span>

                            <span className="font-mono text-[11px] sm:text-xs tabular-nums text-[#5458C8] dark:text-[#A5B4FC] shrink-0">
                              {typeGroup.entries.length}
                            </span>
                          </button>

                          {/* Level 3: Entries inside Type Subfolder */}
                          {typeOpen && (
                            <div className="ml-2.5 sm:ml-6 border-l border-[#E4E7EC] dark:border-[#242F3D] divide-y divide-[#F0F2F5] dark:divide-[#1E2733]">
                              {typeGroup.entries.map((entry) => {
                                const p = progress[entry.id];
                                const isExpanded = expandedId === entry.id;
                                const statusText = STATUS_LABELS[p?.status || 'new'];

                                return (
                                  <div key={entry.id} className="transition-colors">
                                    <div className="flex items-center justify-between gap-1.5 sm:gap-2 pl-2 sm:pl-3 pr-1.5 sm:pr-4 py-2.5 hover:bg-[#FAFBFD] dark:hover:bg-[#1B2430]">
                                      <button
                                        type="button"
                                        onClick={() => setExpandedId(isExpanded ? null : entry.id)}
                                        className="flex-1 min-w-0 text-left space-y-0.5 cursor-pointer"
                                      >
                                        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                                          <span className="font-editorial text-base sm:text-lg font-semibold text-[#14181F] dark:text-[#EDF1F7]">
                                            {entry.term}
                                          </span>
                                          <span className="text-xs sm:text-sm text-[#3674DE] dark:text-[#85B4FB]">
                                            {entry.trMeaning}
                                          </span>
                                        </div>
                                        <p className="text-[11px] sm:text-xs text-[#64748B] dark:text-[#8E9CAD]">
                                          <span className="font-mono">{entry.level}</span>{' '}
                                          <span aria-hidden="true">·</span> {entry.topic}{' '}
                                          <span aria-hidden="true">·</span> {statusText}
                                          {entry.isCustom ? (
                                            <>
                                              {' '}
                                              <span aria-hidden="true">·</span> Kişisel
                                            </>
                                          ) : null}
                                        </p>
                                      </button>

                                      <div className="flex items-center gap-0.5 shrink-0">
                                        <button
                                          type="button"
                                          onClick={() =>
                                            speakEnglish(entry.term, {
                                              accent: settings.accent,
                                              rate: settings.speechRate,
                                              gender: settings.voiceGender,
                                              voiceURI: settings.voiceURI,
                                            })
                                          }
                                          className="min-h-[34px] min-w-[30px] sm:min-w-[34px] flex items-center justify-center rounded-lg text-[#526071] dark:text-[#94A3B8] hover:bg-[#EEF2F6] dark:hover:bg-[#253040] cursor-pointer"
                                          aria-label={`${entry.term} telaffuzu`}
                                        >
                                          <Volume2 className="w-4 h-4" />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => onToggleViewed(entry.id)}
                                          className={`min-h-[34px] min-w-[30px] sm:min-w-[34px] flex items-center justify-center rounded-lg transition-colors cursor-pointer ${
                                            p?.viewed
                                              ? 'text-[#3674DE] dark:text-[#85B4FB]'
                                              : 'text-[#526071] dark:text-[#94A3B8] hover:bg-[#EEF2F6] dark:hover:bg-[#253040]'
                                          }`}
                                          aria-label={
                                            p?.viewed
                                              ? 'Görüldü işaretini kaldır'
                                              : 'Görüldü olarak işaretle'
                                          }
                                          title={
                                            p?.viewed
                                              ? 'Görüldü işaretini kaldır'
                                              : 'Görüldü olarak işaretle'
                                          }
                                        >
                                          <Eye className="w-4 h-4" />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => onToggleFavorite(entry.id)}
                                          className={`min-h-[34px] min-w-[30px] sm:min-w-[34px] flex items-center justify-center rounded-lg transition-colors cursor-pointer ${
                                            p?.favorite
                                              ? 'text-[#B45309] dark:text-[#FBBF24]'
                                              : 'text-[#526071] dark:text-[#94A3B8] hover:bg-[#EEF2F6] dark:hover:bg-[#253040]'
                                          }`}
                                          aria-label={
                                            p?.favorite ? 'Kaydedilenlerden çıkar' : 'Kaydet'
                                          }
                                          title={p?.favorite ? 'Kaydedilenlerden çıkar' : 'Kaydet'}
                                        >
                                          <Bookmark
                                            className="w-4 h-4"
                                            fill={p?.favorite ? 'currentColor' : 'none'}
                                          />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setExpandedId(isExpanded ? null : entry.id)}
                                          className="min-h-[34px] min-w-[26px] sm:min-w-[30px] flex items-center justify-center rounded-lg text-[#526071] dark:text-[#94A3B8] hover:bg-[#EEF2F6] dark:hover:bg-[#253040] cursor-pointer"
                                          aria-label={isExpanded ? 'Detayı gizle' : 'Detayı aç'}
                                        >
                                          {isExpanded ? (
                                            <ChevronUp className="w-4 h-4" />
                                          ) : (
                                            <ChevronDown className="w-4 h-4" />
                                          )}
                                        </button>
                                      </div>
                                    </div>

                                    {isExpanded && (
                                      <div className="pl-3 pr-3 sm:pr-4 pb-4 pt-2 bg-[#FAFBFD] dark:bg-[#131A22] space-y-3 border-t border-[#F0F2F5] dark:border-[#1E2733]">
                                        {entry.ipa && (
                                          <p className="font-mono text-xs text-[#64748B] dark:text-[#8E9CAD]">
                                            {entry.ipa} <span aria-hidden="true">·</span>{' '}
                                            {entry.partOfSpeech}
                                          </p>
                                        )}

                                        <p className="text-sm text-[#394654] dark:text-[#C5D0DC]">
                                          {entry.enDefinition}
                                        </p>

                                        {entry.altMeanings && entry.altMeanings.length > 0 && (
                                          <p className="text-xs text-[#526071] dark:text-[#94A3B8]">
                                            <span className="font-medium text-[#394654] dark:text-[#C5D0DC]">
                                              Diğer anlamlar:
                                            </span>{' '}
                                            {entry.altMeanings.join(', ')}
                                          </p>
                                        )}

                                        <div className="pt-1 space-y-1">
                                          <div className="flex items-start gap-2">
                                            <p className="text-sm text-[#14181F] dark:text-[#EDF1F7]">
                                              “{entry.exampleEn}”
                                            </p>
                                            <button
                                              type="button"
                                              onClick={() =>
                                                speakEnglish(entry.exampleEn, {
                                                  accent: settings.accent,
                                                  rate: settings.speechRate,
                                                  gender: settings.voiceGender,
                                                  voiceURI: settings.voiceURI,
                                                })
                                              }
                                              className="min-h-[28px] min-w-[28px] flex items-center justify-center rounded text-[#64748B] hover:bg-[#E8EDF2] dark:hover:bg-[#222C38] shrink-0 cursor-pointer"
                                              aria-label="Örnek cümleyi dinle"
                                            >
                                              <Volume2 className="w-3.5 h-3.5" />
                                            </button>
                                          </div>
                                          <p className="text-xs text-[#526071] dark:text-[#94A3B8]">
                                            {entry.exampleTr}
                                          </p>
                                        </div>

                                        {entry.usageNote && (
                                          <p className="text-xs text-[#7C4A03] dark:text-[#FCD34D] bg-[#FFFBEB] dark:bg-[#2A1E0A] px-3 py-2 rounded-lg">
                                            <strong>Not:</strong> {entry.usageNote}
                                          </p>
                                        )}

                                        {entry.related && entry.related.length > 0 && (
                                          <p className="text-xs text-[#526071] dark:text-[#94A3B8]">
                                            <span className="font-medium text-[#394654] dark:text-[#C5D0DC]">
                                              İlişkili:
                                            </span>{' '}
                                            {entry.related.join(' · ')}
                                          </p>
                                        )}

                                        <div className="flex flex-wrap items-center gap-2 pt-1">
                                          {onSetBucket &&
                                            (
                                              [
                                                { id: 'to_study' as const, label: 'Çalışılacak' },
                                                {
                                                  id: 'to_review' as const,
                                                  label: 'Tekrar Edilecek',
                                                },
                                                { id: 'known' as const, label: 'Biliyorum' },
                                              ] as const
                                            ).map((opt) => {
                                              const active = p?.bucket === opt.id;
                                              return (
                                                <button
                                                  key={opt.id}
                                                  type="button"
                                                  onClick={() =>
                                                    onSetBucket(entry.id, active ? null : opt.id)
                                                  }
                                                  className={`min-h-[36px] px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                                                    active
                                                      ? 'border-[#4F8FF7] dark:border-[#74A8FA] bg-[#EEF4FE] dark:bg-[#15253E] text-[#3674DE] dark:text-[#9AC2FC]'
                                                      : 'border-[#D4DBE3] dark:border-[#2C3947] bg-white dark:bg-[#161D26] text-[#14181F] dark:text-[#EDF1F7] hover:border-[#4F8FF7]'
                                                  }`}
                                                >
                                                  {opt.label}
                                                </button>
                                              );
                                            })}

                                          {entry.isCustom && (
                                            <>
                                              {confirmDeleteId === entry.id ? (
                                                <div className="inline-flex items-center gap-2">
                                                  <button
                                                    type="button"
                                                    onClick={() => {
                                                      onDeleteEntry(entry.id);
                                                      setConfirmDeleteId(null);
                                                    }}
                                                    className="min-h-[36px] px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#B91C1C] text-white hover:bg-[#991B1B] cursor-pointer"
                                                  >
                                                    Silmeyi Onayla
                                                  </button>
                                                  <button
                                                    type="button"
                                                    onClick={() => setConfirmDeleteId(null)}
                                                    className="min-h-[36px] px-2.5 text-xs text-[#526071] dark:text-[#94A3B8] cursor-pointer"
                                                  >
                                                    İptal
                                                  </button>
                                                </div>
                                              ) : (
                                                <button
                                                  type="button"
                                                  onClick={() => setConfirmDeleteId(entry.id)}
                                                  className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 text-xs font-medium rounded-lg border border-[#E5B8B8] dark:border-[#5C2B2B] text-[#991B1B] dark:text-[#FCA5A5] hover:bg-[#FEF2F2] dark:hover:bg-[#2A1414] cursor-pointer"
                                                >
                                                  <Trash2 className="w-3.5 h-3.5" />
                                                  Sil
                                                </button>
                                              )}
                                            </>
                                          )}
                                        </div>
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
