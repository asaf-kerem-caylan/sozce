import React, { useEffect, useMemo, useState, useCallback } from 'react';
import {
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  Eye,
  RotateCcw,
  Shuffle,
  Volume2,
} from 'lucide-react';
import { CEFR_LEVELS, ENTRY_TYPES, ENTRY_TYPE_LABELS } from '../data/curriculum';
import { speakEnglish } from '../lib/speech';
import { isDue, previewIntervals } from '../lib/srs';
import {
  AppSettings,
  CardProgress,
  CEFRLevel,
  EntryType,
  ReviewRating,
  StudyDeckMode,
  VocabEntry,
} from '../types';

interface StudyViewProps {
  entries: VocabEntry[];
  progress: Record<string, CardProgress>;
  settings: AppSettings;
  deckMode: StudyDeckMode;
  levelFilter: CEFRLevel | 'all';
  typeFilter: EntryType | 'all';
  onChangeDeckMode: (m: StudyDeckMode) => void;
  onChangeLevel: (l: CEFRLevel | 'all') => void;
  onChangeType: (t: EntryType | 'all') => void;
  onRateCard: (entryId: string, rating: ReviewRating) => void;
  onToggleFavorite: (entryId: string) => void;
  onToggleViewed: (entryId: string) => void;
  onOpenSavedView: (tab: 'saved' | 'viewed') => void;
}

const DECK_MODES: { id: StudyDeckMode; label: string }[] = [
  { id: 'due', label: 'Tekrar' },
  { id: 'new', label: 'Yeni' },
  { id: 'random', label: 'Rastgele' },
  { id: 'favorites', label: 'Kaydedilenler' },
  { id: 'difficult', label: 'Zorlanılanlar' },
  { id: 'all', label: 'Tümü' },
];

function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export const StudyView: React.FC<StudyViewProps> = ({
  entries,
  progress,
  settings,
  deckMode,
  levelFilter,
  typeFilter,
  onChangeDeckMode,
  onChangeLevel,
  onChangeType,
  onRateCard,
  onToggleFavorite,
  onToggleViewed,
  onOpenSavedView,
}) => {
  const [sessionQueue, setSessionQueue] = useState<string[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [sessionReviewed, setSessionReviewed] = useState(0);
  const [sessionCorrect, setSessionCorrect] = useState(0);
  const [sessionSeed, setSessionSeed] = useState(0);
  const [randomNotice, setRandomNotice] = useState<string | null>(null);

  const entryMap = useMemo(() => {
    const map = new Map<string, VocabEntry>();
    entries.forEach((e) => map.set(e.id, e));
    return map;
  }, [entries]);

  // Build queue when filter or deck mode changes
  useEffect(() => {
    const now = Date.now();
    const filtered = entries.filter((e) => {
      if (levelFilter !== 'all' && e.level !== levelFilter) return false;
      if (typeFilter !== 'all' && e.type !== typeFilter) return false;
      const p = progress[e.id];
      if (deckMode === 'due') return isDue(p, now);
      if (deckMode === 'new') return !p || p.status === 'new';
      if (deckMode === 'random') return !p?.viewed && !p?.favorite;
      if (deckMode === 'favorites') return !!p?.favorite;
      if (deckMode === 'difficult') return !!p && (p.lapses > 0 || p.wrongCount > p.correctCount);
      return true;
    });

    let ordered = [...filtered];
    if (deckMode === 'due') {
      ordered.sort((a, b) => (progress[a.id]?.nextReview || 0) - (progress[b.id]?.nextReview || 0));
    } else if (deckMode === 'random') {
      ordered = shuffleArray(ordered);
    } else if (deckMode === 'all') {
      ordered.sort((a, b) => {
        const aDue = isDue(progress[a.id], now) ? 0 : 1;
        const bDue = isDue(progress[b.id], now) ? 0 : 1;
        return aDue - bDue;
      });
    }

    setSessionQueue(ordered.slice(0, 40).map((e) => e.id));
    setCurrentIndex(0);
    setFlipped(false);
    setSessionReviewed(0);
    setSessionCorrect(0);
    setRandomNotice(null);
    // Intentionally exclude progress from deps so marking viewed/saved/rating doesn't wipe the active session queue
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deckMode, levelFilter, typeFilter, entries.length, sessionSeed]);

  const activeEntry = sessionQueue[currentIndex] ? entryMap.get(sessionQueue[currentIndex]) : undefined;
  const activeProgress = activeEntry ? progress[activeEntry.id] : undefined;
  const intervals = activeEntry ? previewIntervals(activeProgress, activeEntry.id) : null;

  useEffect(() => {
    if (activeEntry && settings.autoPronounce && !flipped) {
      speakEnglish(activeEntry.term, {
        accent: settings.accent,
        rate: settings.speechRate,
        gender: settings.voiceGender,
        voiceURI: settings.voiceURI,
      });
    }
  }, [activeEntry, settings.autoPronounce, settings.accent, settings.speechRate, settings.voiceGender, settings.voiceURI, flipped]);

  const handleGoPrev = useCallback(() => {
    if (currentIndex <= 0) return;
    setFlipped(false);
    setRandomNotice(null);
    setCurrentIndex((idx) => Math.max(0, idx - 1));
  }, [currentIndex]);

  const handleGoNext = useCallback(() => {
    if (currentIndex >= sessionQueue.length - 1) return;
    setFlipped(false);
    setRandomNotice(null);
    setCurrentIndex((idx) => Math.min(sessionQueue.length - 1, idx + 1));
  }, [currentIndex, sessionQueue.length]);

  const handleRandomRefresh = useCallback(() => {
    const eligible = entries.filter((e) => {
      if (levelFilter !== 'all' && e.level !== levelFilter) return false;
      if (typeFilter !== 'all' && e.type !== typeFilter) return false;
      const p = progress[e.id];
      return !p?.viewed && !p?.favorite;
    });

    if (eligible.length === 0) {
      setRandomNotice('Bu filtrede görülmemiş ve kaydedilmemiş kart kalmadı.');
      return;
    }

    const withoutCurrent = activeEntry
      ? eligible.filter((e) => e.id !== activeEntry.id)
      : eligible;

    if (withoutCurrent.length === 0) {
      setRandomNotice('Bu filtrede gösterecek başka görülmemiş kart kalmadı.');
      return;
    }

    const picked = withoutCurrent[Math.floor(Math.random() * withoutCurrent.length)];
    setRandomNotice(null);
    setFlipped(false);
    setSessionQueue((q) => {
      if (q.length === 0) return [picked.id];
      const next = [...q];
      const insertAt = Math.min(next.length, currentIndex + 1);
      next.splice(insertAt, 0, picked.id);
      return next;
    });
    setCurrentIndex((idx) => (sessionQueue.length === 0 ? 0 : idx + 1));
  }, [activeEntry, currentIndex, entries, levelFilter, progress, sessionQueue.length, typeFilter]);

  const handleRate = useCallback(
    (rating: ReviewRating) => {
      if (!activeEntry) return;
      onRateCard(activeEntry.id, rating);
      setSessionReviewed((r) => r + 1);
      if (rating >= 2) {
        setSessionCorrect((c) => c + 1);
      }

      if (rating === 1) {
        // Re-queue card shortly in the same session so user reinforces it immediately
        setSessionQueue((q) => {
          const next = [...q];
          const insertAt = Math.min(next.length, currentIndex + 3);
          next.splice(insertAt, 0, activeEntry.id);
          return next;
        });
      }

      setRandomNotice(null);
      setFlipped(false);
      setCurrentIndex((idx) => idx + 1);
    },
    [activeEntry, currentIndex, onRateCard]
  );

  // Keyboard shortcuts for desktop study flow
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (!activeEntry) return;

      if (e.code === 'Space' || e.key === 'Enter') {
        e.preventDefault();
        setFlipped((f) => !f);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handleGoPrev();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleGoNext();
      } else if (flipped && ['1', '2', '3', '4'].includes(e.key)) {
        e.preventDefault();
        handleRate(Number(e.key) as ReviewRating);
      } else if (e.key.toLowerCase() === 'a') {
        e.preventDefault();
        speakEnglish(activeEntry.term, {
          accent: settings.accent,
          rate: settings.speechRate,
          gender: settings.voiceGender,
          voiceURI: settings.voiceURI,
        });
      } else if (e.key.toLowerCase() === 's') {
        e.preventDefault();
        onToggleFavorite(activeEntry.id);
      } else if (e.key.toLowerCase() === 'v') {
        e.preventDefault();
        onToggleViewed(activeEntry.id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeEntry,
    flipped,
    handleGoNext,
    handleGoPrev,
    handleRate,
    onToggleFavorite,
    onToggleViewed,
    settings.accent,
    settings.speechRate,
    settings.voiceGender,
    settings.voiceURI,
  ]);

  const progressPct = sessionQueue.length > 0 ? Math.min(100, Math.round((currentIndex / sessionQueue.length) * 100)) : 0;
  const isFinished = sessionQueue.length > 0 && currentIndex >= sessionQueue.length;
  const isEmpty = sessionQueue.length === 0;

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header & Filter Controls */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl sm:text-3xl font-semibold text-[#14181F] dark:text-[#EDF1F7]">
              Kart çalışması
            </h1>
            <p className="text-xs text-[#526071] dark:text-[#94A3B8] mt-1">
              İleri/geri gezinebilir, kartları görüldü veya kaydedildi olarak ayırabilirsin.
            </p>
          </div>
          {sessionQueue.length > 0 && !isFinished && (
            <p className="font-mono text-xs tabular-nums text-[#526071] dark:text-[#94A3B8]">
              {Math.min(currentIndex + 1, sessionQueue.length)} / {sessionQueue.length} kart
            </p>
          )}
        </div>

        {/* Deck Mode Segmented Bar */}
        <div className="flex items-center gap-1 p-1 rounded-lg bg-[#EBEEF2] dark:bg-[#19212C] overflow-x-auto no-scrollbar">
          {DECK_MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => onChangeDeckMode(m.id)}
              className={`min-h-[38px] px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                deckMode === m.id
                  ? 'bg-white dark:bg-[#273241] text-[#14181F] dark:text-[#EDF1F7] shadow-sm'
                  : 'text-[#526071] dark:text-[#94A3B8] hover:text-[#14181F] dark:hover:text-[#EDF1F7]'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        {/* Level + Type Filter Row */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar max-w-full">
            <button
              type="button"
              onClick={() => onChangeLevel('all')}
              className={`min-h-[36px] px-2.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                levelFilter === 'all'
                  ? 'bg-[#0F5C6E] text-white dark:bg-[#2F8FA4]'
                  : 'text-[#526071] dark:text-[#94A3B8] hover:bg-[#EBEEF2] dark:hover:bg-[#1D2632]'
              }`}
            >
              Tüm Seviyeler
            </button>
            {CEFR_LEVELS.map((l) => (
              <button
                key={l}
                type="button"
                onClick={() => onChangeLevel(l)}
                className={`min-h-[36px] px-2.5 font-mono text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  levelFilter === l
                    ? 'bg-[#0F5C6E] text-white dark:bg-[#2F8FA4]'
                    : 'text-[#526071] dark:text-[#94A3B8] hover:bg-[#EBEEF2] dark:hover:bg-[#1D2632]'
                }`}
              >
                {l}
              </button>
            ))}
          </div>

          <select
            aria-label="İçerik türü filtresi"
            value={typeFilter}
            onChange={(e) => onChangeType(e.target.value as EntryType | 'all')}
            className="min-h-[36px] px-3 py-1 text-xs font-medium rounded-md border border-[#D4DBE3] dark:border-[#2A3644] bg-white dark:bg-[#161D26] text-[#14181F] dark:text-[#EDF1F7]"
          >
            <option value="all">Tüm türler</option>
            {ENTRY_TYPES.map((t) => (
              <option key={t} value={t}>
                {ENTRY_TYPE_LABELS[t]}
              </option>
            ))}
          </select>
        </div>

        {/* Thin Session Progress Bar */}
        {sessionQueue.length > 0 && (
          <div className="h-1 w-full rounded-full bg-[#E5E9EE] dark:bg-[#202935] overflow-hidden">
            <div
              className="h-full bg-[#0F5C6E] dark:bg-[#4BB2C7] transition-[width] duration-200"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        )}
      </div>

      {/* Main Stage */}
      <div className="max-w-2xl mx-auto">
        {isEmpty ? (
          <div className="text-center py-16 px-6 rounded-2xl bg-white dark:bg-[#161D26] border border-[#E4E7EC] dark:border-[#242F3D] space-y-4">
            <h2 className="text-xl font-semibold text-[#14181F] dark:text-[#EDF1F7]">
              Bu seçenekte kart kalmadı
            </h2>
            <p className="text-sm text-[#526071] dark:text-[#94A3B8] max-w-sm mx-auto">
              {deckMode === 'due'
                ? 'Seçili filtrede tekrar zamanı gelen kart yok. Rastgele veya yeni kartlarla devam edebilirsin.'
                : deckMode === 'random'
                  ? 'Bu filtredeki tüm kartlar görüldü veya kaydedildi olarak işaretlenmiş. Listem sayfasından inceleyebilirsin.'
                  : deckMode === 'favorites'
                    ? 'Henüz bu filtrede kaydedilmiş bir kart yok.'
                    : deckMode === 'difficult'
                      ? 'Şu anda zorlandığın işaretli bir kart görünmüyor. Harika gidiyorsun!'
                      : 'Farklı bir seviye veya tür seçerek çalışmaya devam edebilirsin.'}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              {deckMode === 'random' && (
                <button
                  type="button"
                  onClick={() => onOpenSavedView('viewed')}
                  className="min-h-[42px] px-5 py-2 rounded-lg bg-[#0F5C6E] text-white text-sm font-semibold hover:bg-[#0B4654] transition-colors cursor-pointer"
                >
                  Görülen Kartlara Git
                </button>
              )}
              {deckMode !== 'new' && deckMode !== 'random' && (
                <button
                  type="button"
                  onClick={() => onChangeDeckMode('random')}
                  className="min-h-[42px] px-5 py-2 rounded-lg bg-[#0F5C6E] text-white text-sm font-semibold hover:bg-[#0B4654] transition-colors cursor-pointer"
                >
                  Rastgele Kart Getir
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  onChangeLevel('all');
                  onChangeType('all');
                  onChangeDeckMode('all');
                }}
                className="min-h-[42px] px-4 py-2 rounded-lg border border-[#D4DBE3] dark:border-[#2C3947] text-sm font-medium text-[#14181F] dark:text-[#EDF1F7] hover:bg-[#F5F7FA] dark:hover:bg-[#1E2733] transition-colors cursor-pointer"
              >
                Tüm Kartları Göster
              </button>
            </div>
          </div>
        ) : isFinished ? (
          <div className="text-center py-14 px-6 rounded-2xl bg-white dark:bg-[#161D26] border border-[#E4E7EC] dark:border-[#242F3D] space-y-5">
            <div className="w-12 h-12 rounded-full bg-[#E8F2F4] dark:bg-[#17313A] text-[#0F5C6E] dark:text-[#66C2D6] mx-auto flex items-center justify-center">
              <Check className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-2xl font-semibold text-[#14181F] dark:text-[#EDF1F7]">
                Oturum tamamlandı
              </h2>
              <p className="text-sm text-[#526071] dark:text-[#94A3B8]">
                Bu oturumda{' '}
                <strong className="font-mono tabular-nums text-[#14181F] dark:text-[#EDF1F7]">
                  {sessionReviewed}
                </strong>{' '}
                değerlendirme yaptın · Doğruluk oranı:{' '}
                <strong className="font-mono tabular-nums text-[#14181F] dark:text-[#EDF1F7]">
                  %{sessionReviewed > 0 ? Math.round((sessionCorrect / sessionReviewed) * 100) : 0}
                </strong>
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => setSessionSeed((s) => s + 1)}
                className="inline-flex items-center gap-2 min-h-[42px] px-5 py-2 rounded-lg bg-[#0F5C6E] text-white text-sm font-semibold hover:bg-[#0B4654] transition-colors cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                Yeniden Başlat
              </button>
              <button
                type="button"
                onClick={() => onChangeDeckMode('random')}
                className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 rounded-lg border border-[#D4DBE3] dark:border-[#2C3947] text-sm font-medium text-[#14181F] dark:text-[#EDF1F7] hover:bg-[#F5F7FA] dark:hover:bg-[#1E2733] transition-colors cursor-pointer"
              >
                <Shuffle className="w-4 h-4" />
                Rastgele Desteye Geç
              </button>
            </div>
          </div>
        ) : activeEntry ? (
          <div className="space-y-4">
            {/* Flip Flashcard */}
            <div className="flashcard-scene">
              <div
                className={`flashcard-inner relative w-full min-h-[360px] sm:min-h-[400px] ${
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
                  aria-label="Kartın arkasını çevirmek için tıkla"
                  className="flashcard-face absolute inset-0 flex flex-col justify-between p-6 sm:p-8 rounded-2xl bg-white dark:bg-[#161D26] border border-[#E4E7EC] dark:border-[#242F3D] cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-[#526071] dark:text-[#94A3B8] truncate">
                      {activeEntry.level} <span aria-hidden="true">·</span>{' '}
                      {ENTRY_TYPE_LABELS[activeEntry.type]} <span aria-hidden="true">·</span>{' '}
                      {activeEntry.topic}
                    </span>
                    <div
                      className="flex items-center gap-1 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          speakEnglish(activeEntry.term, {
                            accent: settings.accent,
                            rate: settings.speechRate,
                            gender: settings.voiceGender,
                            voiceURI: settings.voiceURI,
                          })
                        }
                        className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-[#526071] dark:text-[#94A3B8] hover:bg-[#F1F4F7] dark:hover:bg-[#222C38] hover:text-[#0F5C6E] dark:hover:text-[#66C2D6] transition-colors cursor-pointer"
                        aria-label="Telaffuzu dinle (A)"
                        title="Dinle (A)"
                      >
                        <Volume2 className="w-[18px] h-[18px]" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleViewed(activeEntry.id)}
                        className={`inline-flex items-center justify-center gap-1.5 min-h-[38px] px-2 sm:px-2.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                          activeProgress?.viewed
                            ? 'text-[#0F5C6E] dark:text-[#66C2D6] bg-[#E8F2F4] dark:bg-[#142A32]'
                            : 'text-[#526071] dark:text-[#94A3B8] hover:bg-[#F1F4F7] dark:hover:bg-[#222C38]'
                        }`}
                        aria-label={activeProgress?.viewed ? 'Görüldü işaretini kaldır (V)' : 'Görüldü olarak işaretle (V)'}
                        aria-pressed={!!activeProgress?.viewed}
                        title="Görüldü / Viewed (V)"
                      >
                        <Eye className="w-[18px] h-[18px]" />
                        <span className="hidden sm:inline">Görüldü</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleFavorite(activeEntry.id)}
                        className={`inline-flex items-center justify-center gap-1.5 min-h-[38px] px-2 sm:px-2.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                          activeProgress?.favorite
                            ? 'text-[#B45309] dark:text-[#FBBF24] bg-[#FEF3C7]/60 dark:bg-[#B45309]/20'
                            : 'text-[#526071] dark:text-[#94A3B8] hover:bg-[#F1F4F7] dark:hover:bg-[#222C38]'
                        }`}
                        aria-label={activeProgress?.favorite ? 'Kaydedilenlerden çıkar (S)' : 'Kaydet (S)'}
                        aria-pressed={!!activeProgress?.favorite}
                        title="Kaydet (S)"
                      >
                        <Bookmark className="w-[18px] h-[18px]" fill={activeProgress?.favorite ? 'currentColor' : 'none'} />
                        <span className="hidden sm:inline">{activeProgress?.favorite ? 'Kaydedildi' : 'Kaydet'}</span>
                      </button>
                    </div>
                  </div>

                  <div className="text-center space-y-3 my-auto py-6">
                    <h2 className="text-[clamp(1.75rem,4.5vw,2.75rem)] leading-tight font-semibold text-[#14181F] dark:text-[#EDF1F7]">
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

                  <div className="text-center text-xs text-[#64748B] dark:text-[#8E9CAD]">
                    Cevabı görmek için dokun veya <kbd className="font-mono px-1.5 py-0.5 rounded border border-[#D4DBE3] dark:border-[#2C3947]">Boşluk</kbd> tuşuna bas
                  </div>
                </div>

                {/* Back Face */}
                <div className="flashcard-face flashcard-back absolute inset-0 flex flex-col justify-between p-6 sm:p-8 rounded-2xl bg-white dark:bg-[#161D26] border border-[#0F5C6E]/35 dark:border-[#4BB2C7]/35 overflow-y-auto">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-[#526071] dark:text-[#94A3B8] truncate">
                      {activeEntry.level} <span aria-hidden="true">·</span>{' '}
                      {ENTRY_TYPE_LABELS[activeEntry.type]} <span aria-hidden="true">·</span>{' '}
                      {activeEntry.partOfSpeech}
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          speakEnglish(activeEntry.term, {
                            accent: settings.accent,
                            rate: settings.speechRate,
                            gender: settings.voiceGender,
                            voiceURI: settings.voiceURI,
                          })
                        }
                        className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[#526071] dark:text-[#94A3B8] hover:bg-[#F1F4F7] dark:hover:bg-[#222C38] cursor-pointer"
                        aria-label="Telaffuzu dinle"
                      >
                        <Volume2 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleViewed(activeEntry.id)}
                        className={`min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg transition-colors cursor-pointer ${
                          activeProgress?.viewed
                            ? 'text-[#0F5C6E] dark:text-[#66C2D6] bg-[#E8F2F4] dark:bg-[#142A32]'
                            : 'text-[#526071] dark:text-[#94A3B8] hover:bg-[#F1F4F7] dark:hover:bg-[#222C38]'
                        }`}
                        aria-label={activeProgress?.viewed ? 'Görüldü işaretini kaldır' : 'Görüldü olarak işaretle'}
                        aria-pressed={!!activeProgress?.viewed}
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleFavorite(activeEntry.id)}
                        className={`min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg transition-colors cursor-pointer ${
                          activeProgress?.favorite
                            ? 'text-[#B45309] dark:text-[#FBBF24] bg-[#FEF3C7]/60 dark:bg-[#B45309]/20'
                            : 'text-[#526071] dark:text-[#94A3B8] hover:bg-[#F1F4F7] dark:hover:bg-[#222C38]'
                        }`}
                        aria-label={activeProgress?.favorite ? 'Kaydedilenlerden çıkar' : 'Kaydet'}
                        aria-pressed={!!activeProgress?.favorite}
                      >
                        <Bookmark className="w-4 h-4" fill={activeProgress?.favorite ? 'currentColor' : 'none'} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setFlipped(false)}
                        className="min-h-[36px] px-2.5 text-xs font-medium rounded-lg text-[#526071] dark:text-[#94A3B8] hover:bg-[#F1F4F7] dark:hover:bg-[#222C38] cursor-pointer"
                      >
                        Ön yüz
                      </button>
                    </div>
                  </div>

                  <div className="space-y-4 py-4">
                    <div>
                      <p className="text-xs text-[#64748B] dark:text-[#8E9CAD]">{activeEntry.term}</p>
                      <h2 className="text-2xl sm:text-3xl font-semibold text-[#0F5C6E] dark:text-[#66C2D6] mt-0.5">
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
                          onClick={() =>
                            speakEnglish(activeEntry.exampleEn, {
                              accent: settings.accent,
                              rate: settings.speechRate,
                              gender: settings.voiceGender,
                              voiceURI: settings.voiceURI,
                            })
                          }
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

                  <div className="text-[11px] text-[#64748B] dark:text-[#8392A5] text-center">
                    Ne kadar kolay hatırladığını seç (kısayol: 1–4)
                  </div>
                </div>
              </div>
            </div>

            {/* Action / Rating Controls */}
            {!flipped ? (
              <button
                type="button"
                onClick={() => setFlipped(true)}
                className="w-full min-h-[48px] rounded-xl bg-[#0F5C6E] text-white text-sm font-semibold hover:bg-[#0B4654] dark:bg-[#2F8FA4] dark:hover:bg-[#3FA3B8] transition-colors cursor-pointer"
              >
                Cevabı Göster
              </button>
            ) : intervals ? (
              <div className="grid grid-cols-4 gap-2 sm:gap-3">
                <button
                  type="button"
                  onClick={() => handleRate(1)}
                  className="flex flex-col items-center justify-center min-h-[60px] px-2 py-2.5 rounded-xl border border-[#E5B8B8] dark:border-[#5C2B2B] bg-[#FEF2F2] dark:bg-[#2A1414] text-[#991B1B] dark:text-[#FCA5A5] hover:opacity-90 transition-opacity cursor-pointer"
                >
                  <span className="text-xs font-semibold">1. Tekrar</span>
                  <span className="font-mono text-[11px] tabular-nums opacity-85 mt-0.5">{intervals[1]}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleRate(2)}
                  className="flex flex-col items-center justify-center min-h-[60px] px-2 py-2.5 rounded-xl border border-[#E8D0A9] dark:border-[#594017] bg-[#FFFBEB] dark:bg-[#271C0B] text-[#92400E] dark:text-[#FCD34D] hover:opacity-90 transition-opacity cursor-pointer"
                >
                  <span className="text-xs font-semibold">2. Zor</span>
                  <span className="font-mono text-[11px] tabular-nums opacity-85 mt-0.5">{intervals[2]}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleRate(3)}
                  className="flex flex-col items-center justify-center min-h-[60px] px-2 py-2.5 rounded-xl border border-[#B2D3DB] dark:border-[#244E5A] bg-[#EAF3F5] dark:bg-[#132930] text-[#0F5C6E] dark:text-[#7AD0E2] hover:opacity-90 transition-opacity cursor-pointer"
                >
                  <span className="text-xs font-semibold">3. İyi</span>
                  <span className="font-mono text-[11px] tabular-nums opacity-85 mt-0.5">{intervals[3]}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleRate(4)}
                  className="flex flex-col items-center justify-center min-h-[60px] px-2 py-2.5 rounded-xl border border-[#B5DAC6] dark:border-[#1E4A35] bg-[#ECFDF5] dark:bg-[#0F291E] text-[#065F46] dark:text-[#6EE7B7] hover:opacity-90 transition-opacity cursor-pointer"
                >
                  <span className="text-xs font-semibold">4. Kolay</span>
                  <span className="font-mono text-[11px] tabular-nums opacity-85 mt-0.5">{intervals[4]}</span>
                </button>
              </div>
            ) : null}

            {/* Prev / Random Refresh / Next Navigation Strip */}
            <div className="grid grid-cols-3 gap-2 sm:gap-3">
              <button
                type="button"
                onClick={handleGoPrev}
                disabled={currentIndex <= 0}
                className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 py-2 rounded-xl border border-[#D4DBE3] dark:border-[#2C3947] bg-white dark:bg-[#161D26] text-xs font-medium text-[#14181F] dark:text-[#EDF1F7] hover:border-[#0F5C6E] dark:hover:border-[#4BB2C7] disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                aria-label="Önceki kart (Sol ok)"
              >
                <ChevronLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Önceki</span>
              </button>

              <button
                type="button"
                onClick={handleRandomRefresh}
                className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 py-2 rounded-xl border border-[#D4DBE3] dark:border-[#2C3947] bg-white dark:bg-[#161D26] text-xs font-medium text-[#0F5C6E] dark:text-[#66C2D6] hover:border-[#0F5C6E] dark:hover:border-[#4BB2C7] hover:bg-[#F3F8F9] dark:hover:bg-[#142A32] transition-colors cursor-pointer whitespace-nowrap"
                title="Görüldü ve kaydedildi olmayan rastgele yeni bir kart getir"
              >
                <Shuffle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">Rastgele Yenile</span>
                <span className="sm:hidden">Rastgele</span>
              </button>

              <button
                type="button"
                onClick={handleGoNext}
                disabled={currentIndex >= sessionQueue.length - 1}
                className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 py-2 rounded-xl border border-[#D4DBE3] dark:border-[#2C3947] bg-white dark:bg-[#161D26] text-xs font-medium text-[#14181F] dark:text-[#EDF1F7] hover:border-[#0F5C6E] dark:hover:border-[#4BB2C7] disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                aria-label="Sonraki kart (Sağ ok)"
              >
                <span>Sonraki</span>
                <ChevronRight className="w-4 h-4 shrink-0" aria-hidden="true" />
              </button>
            </div>

            {randomNotice && (
              <p
                role="status"
                className="text-center text-xs text-[#92400E] dark:text-[#FCD34D] bg-[#FFFBEB] dark:bg-[#271C0B] border border-[#E8D0A9] dark:border-[#594017] px-3.5 py-2 rounded-lg"
              >
                {randomNotice}
              </p>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
};
