import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  Layers2,
  Pause,
  Play,
  Repeat,
  Repeat2,
  Rows2,
  Shuffle,
  Square,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import { ENTRY_TYPE_LABELS } from '../data/curriculum';
import { speakEnglish, stopSpeaking } from '../lib/speech';
import { AppSettings, CardProgress, VocabEntry } from '../types';

interface ListSlideshowProps {
  title: string;
  entries: VocabEntry[];
  progress: Record<string, CardProgress>;
  settings: AppSettings;
  initialMode?: 'off' | 'silent' | 'voiced';
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onToggleFavorite: (entryId: string) => void;
  onRemoveFromList?: (entryId: string) => void;
  onClose: () => void;
}

function shuffledCopy<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export const ListSlideshow: React.FC<ListSlideshowProps> = ({
  title,
  entries,
  progress,
  settings,
  initialMode = 'silent',
  onUpdateSettings,
  onToggleFavorite,
  onRemoveFromList,
  onClose,
}) => {
  const [shuffled, setShuffled] = useState(false);
  const [loopEnabled, setLoopEnabled] = useState(true);
  const [orderedIds, setOrderedIds] = useState<string[]>(() => entries.map((e) => e.id));
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [slideshowMode, setSlideshowMode] = useState<'off' | 'silent' | 'voiced'>(initialMode);
  const [speakingTarget, setSpeakingTarget] = useState<'term' | 'example' | null>(null);
  const [activeWordRange, setActiveWordRange] = useState<{ start: number; end: number } | null>(null);
  const [slideProgress, setSlideProgress] = useState<{
    mode: 'idle' | 'speaking' | 'timer';
    durationMs: number;
    runKey: number;
  }>({ mode: 'idle', durationMs: 0, runKey: 0 });

  const speakTokenRef = useRef(0);
  const speakSafetyRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const chainTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const slideRunRef = useRef(0);
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);

  const entryMap = useMemo(() => {
    const map = new Map<string, VocabEntry>();
    for (const e of entries) map.set(e.id, e);
    return map;
  }, [entries]);

  // Keep orderedIds in sync if an item is removed from the list during slideshow
  useEffect(() => {
    setOrderedIds((prev) => {
      const validSet = new Set(entries.map((e) => e.id));
      const kept = prev.filter((id) => validSet.has(id));
      if (kept.length === 0) return entries.map((e) => e.id);
      const keptSet = new Set(kept);
      for (const e of entries) {
        if (!keptSet.has(e.id)) kept.push(e.id);
      }
      return kept;
    });
  }, [entries]);

  const deck = useMemo(() => {
    const list: VocabEntry[] = [];
    for (const id of orderedIds) {
      const e = entryMap.get(id);
      if (e) list.push(e);
    }
    return list;
  }, [entryMap, orderedIds]);

  const safeIndex = deck.length > 0 ? Math.min(index, deck.length - 1) : 0;
  const activeEntry = deck[safeIndex] || null;
  const slideshowPlaying = slideshowMode !== 'off';

  const activeViewMode: 'flip' | 'combined' | 'simple' = settings.meaningOnlyMode
    ? 'simple'
    : settings.cardViewMode === 'combined'
    ? 'combined'
    : 'flip';
  const isCombinedView = activeViewMode !== 'flip';
  const isMeaningOnly = activeViewMode === 'simple';

  const handleToggleViewMode = useCallback(() => {
    if (activeViewMode === 'flip') {
      onUpdateSettings({ cardViewMode: 'combined', meaningOnlyMode: false });
    } else if (activeViewMode === 'combined') {
      onUpdateSettings({ cardViewMode: 'combined', meaningOnlyMode: true });
    } else {
      onUpdateSettings({ cardViewMode: 'flip', meaningOnlyMode: false });
    }
  }, [activeViewMode, onUpdateSettings]);

  const viewToggleMeta = useMemo(() => {
    if (activeViewMode === 'flip') {
      return {
        pressed: false,
        label: 'Alt alta görünümüne geç',
        title: 'Görünüm: Çevirmeli',
        Icon: Rows2,
        className: 'text-[#64748B] dark:text-[#8E9CAD] hover:bg-[#F1F4F7] dark:hover:bg-[#222C38]',
      };
    }
    if (activeViewMode === 'combined') {
      return {
        pressed: true,
        label: 'Sade görünüme geç',
        title: 'Görünüm: Alt alta',
        Icon: Layers2,
        className: 'text-[#357ABD] dark:text-[#85B4FB] bg-[#EEF4FE] dark:bg-[#15253E]',
      };
    }
    return {
      pressed: true,
      label: 'Çevirmeli görünüme geç',
      title: 'Görünüm: Sade',
      Icon: Square,
      className: 'text-[#357ABD] dark:text-[#85B4FB] bg-[#EEF4FE] dark:bg-[#15253E]',
    };
  }, [activeViewMode]);

  const clearSpeakTimers = useCallback(() => {
    if (speakSafetyRef.current) {
      clearTimeout(speakSafetyRef.current);
      speakSafetyRef.current = null;
    }
    if (chainTimerRef.current) {
      clearTimeout(chainTimerRef.current);
      chainTimerRef.current = null;
    }
  }, []);

  const stopAllAudio = useCallback(() => {
    speakTokenRef.current += 1;
    clearSpeakTimers();
    stopSpeaking();
    setSpeakingTarget(null);
    setActiveWordRange(null);
  }, [clearSpeakTimers]);

  // Clean up audio & wake lock on unmount
  useEffect(() => {
    return () => {
      speakTokenRef.current += 1;
      clearSpeakTimers();
      stopSpeaking();
      if (wakeLockRef.current) {
        wakeLockRef.current.release().catch(() => {});
        wakeLockRef.current = null;
      }
    };
  }, [clearSpeakTimers]);

  // Request Screen Wake Lock while slideshow is playing
  useEffect(() => {
    if (!slideshowPlaying) {
      if (wakeLockRef.current) {
        wakeLockRef.current.release().catch(() => {});
        wakeLockRef.current = null;
      }
      return;
    }
    const nav = navigator as Navigator & {
      wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
    };
    let cancelled = false;
    if (nav.wakeLock?.request) {
      nav.wakeLock
        .request('screen')
        .then((sentinel) => {
          if (cancelled) {
            sentinel.release().catch(() => {});
          } else {
            wakeLockRef.current = sentinel;
          }
        })
        .catch(() => {});
    }
    return () => {
      cancelled = true;
    };
  }, [slideshowPlaying]);

  const playSpeech = useCallback(
    (target: 'term' | 'example', text: string, onDone?: () => void) => {
      const token = ++speakTokenRef.current;
      clearSpeakTimers();
      setSpeakingTarget(target);
      setActiveWordRange(null);

      const started = speakEnglish(text, {
        accent: settings.accent,
        rate: settings.speechRate,
        gender: settings.voiceGender,
        voiceURI: settings.voiceURI,
        onBoundary: (charIndex, charLength) => {
          if (token !== speakTokenRef.current || target !== 'example') return;
          if (charLength && charLength > 0) {
            setActiveWordRange({ start: charIndex, end: charIndex + charLength });
          } else {
            const rest = text.slice(charIndex);
            const m = rest.match(/^\S+/);
            setActiveWordRange({ start: charIndex, end: charIndex + (m ? m[0].length : 1) });
          }
        },
        onEnd: () => {
          if (token !== speakTokenRef.current) return;
          clearSpeakTimers();
          setSpeakingTarget(null);
          setActiveWordRange(null);
          onDone?.();
        },
      });

      const estimatedMs = Math.max(2500, Math.min(18000, text.length * 105 + 2000));
      if (!started) {
        setSpeakingTarget(null);
        setActiveWordRange(null);
        onDone?.();
        return;
      }

      speakSafetyRef.current = setTimeout(() => {
        if (token !== speakTokenRef.current) return;
        setSpeakingTarget(null);
        setActiveWordRange(null);
        onDone?.();
      }, estimatedMs);
    },
    [clearSpeakTimers, settings.accent, settings.speechRate, settings.voiceGender, settings.voiceURI]
  );

  const goNext = useCallback(
    (fromSlideshow = false) => {
      if (deck.length === 0) return false;
      if (safeIndex + 1 < deck.length) {
        setFlipped(false);
        setIndex(safeIndex + 1);
        return true;
      }
      if (loopEnabled && deck.length > 1) {
        setFlipped(false);
        setIndex(0);
        return true;
      }
      if (fromSlideshow) {
        setSlideshowMode('off');
      }
      return false;
    },
    [deck.length, loopEnabled, safeIndex]
  );

  const goPrev = useCallback(() => {
    if (deck.length === 0) return;
    setFlipped(false);
    if (safeIndex > 0) {
      setIndex(safeIndex - 1);
    } else if (loopEnabled) {
      setIndex(deck.length - 1);
    }
  }, [deck.length, loopEnabled, safeIndex]);

  const handleToggleShuffle = useCallback(() => {
    const currentId = activeEntry?.id;
    setShuffled((prev) => {
      const nextShuffled = !prev;
      if (nextShuffled) {
        const nextIds = shuffledCopy(entries.map((e) => e.id));
        if (currentId) {
          const pos = nextIds.indexOf(currentId);
          if (pos > 0) {
            nextIds.splice(pos, 1);
            nextIds.unshift(currentId);
          }
        }
        setOrderedIds(nextIds);
        setIndex(0);
      } else {
        const rawIds = entries.map((e) => e.id);
        setOrderedIds(rawIds);
        setIndex(currentId ? Math.max(0, rawIds.indexOf(currentId)) : 0);
      }
      setFlipped(false);
      return nextShuffled;
    });
  }, [activeEntry?.id, entries]);

  const handleToggleSlideshow = useCallback(
    (targetMode: 'silent' | 'voiced') => {
      if (slideshowMode === targetMode) {
        stopAllAudio();
        setSlideshowMode('off');
        setSlideProgress((p) => ({ ...p, mode: 'idle', durationMs: 0 }));
      } else {
        stopAllAudio();
        setSlideshowMode(targetMode);
      }
    },
    [slideshowMode, stopAllAudio]
  );

  // Main slideshow automation engine
  useEffect(() => {
    if (!slideshowPlaying || !activeEntry) {
      setSlideProgress((p) => (p.mode === 'idle' ? p : { ...p, mode: 'idle', durationMs: 0 }));
      return;
    }

    const runId = ++slideRunRef.current;
    const isStale = () => runId !== slideRunRef.current;
    const flipDelayMs = Math.max(0, Math.round((settings.slideshowFlipDelaySec ?? 3) * 1000));
    const nextDelayMs = Math.max(0, Math.round((settings.slideshowNextDelaySec ?? 4) * 1000));
    const speakEx = (settings.slideshowSpeakExample ?? true) && !isMeaningOnly;

    const scheduleAdvance = (delayMs: number) => {
      if (isStale()) return;
      if (delayMs <= 0) {
        goNext(true);
        return;
      }
      setSlideProgress({ mode: 'timer', durationMs: delayMs, runKey: Date.now() + Math.random() });
      chainTimerRef.current = setTimeout(() => {
        if (isStale()) return;
        goNext(true);
      }, delayMs);
    };

    const runAfterShown = () => {
      if (isStale()) return;
      if (slideshowMode === 'voiced' && speakEx && activeEntry.exampleEn) {
        setSlideProgress({ mode: 'speaking', durationMs: 0, runKey: Date.now() + Math.random() });
        playSpeech('example', activeEntry.exampleEn, () => {
          if (isStale()) return;
          scheduleAdvance(nextDelayMs);
        });
      } else {
        scheduleAdvance(nextDelayMs);
      }
    };

    if (isCombinedView) {
      if (slideshowMode === 'voiced') {
        setSlideProgress({ mode: 'speaking', durationMs: 0, runKey: Date.now() + Math.random() });
        playSpeech('term', activeEntry.term, () => {
          if (isStale()) return;
          if (speakEx && activeEntry.exampleEn) {
            chainTimerRef.current = setTimeout(() => {
              if (isStale()) return;
              runAfterShown();
            }, 350);
          } else {
            scheduleAdvance(nextDelayMs);
          }
        });
      } else {
        scheduleAdvance(flipDelayMs + nextDelayMs);
      }
    } else if (!flipped) {
      if (slideshowMode === 'voiced') {
        setSlideProgress({ mode: 'speaking', durationMs: 0, runKey: Date.now() + Math.random() });
        playSpeech('term', activeEntry.term, () => {
          if (isStale()) return;
          if (flipDelayMs <= 0) {
            setFlipped(true);
          } else {
            setSlideProgress({ mode: 'timer', durationMs: flipDelayMs, runKey: Date.now() + Math.random() });
            chainTimerRef.current = setTimeout(() => {
              if (isStale()) return;
              setFlipped(true);
            }, flipDelayMs);
          }
        });
      } else {
        const ms = Math.max(200, flipDelayMs);
        setSlideProgress({ mode: 'timer', durationMs: ms, runKey: Date.now() + Math.random() });
        chainTimerRef.current = setTimeout(() => {
          if (isStale()) return;
          setFlipped(true);
        }, ms);
      }
    } else {
      runAfterShown();
    }

    return () => {
      clearSpeakTimers();
    };
  }, [
    activeEntry,
    clearSpeakTimers,
    flipped,
    goNext,
    isCombinedView,
    isMeaningOnly,
    playSpeech,
    settings.slideshowFlipDelaySec,
    settings.slideshowNextDelaySec,
    settings.slideshowSpeakExample,
    slideshowMode,
    slideshowPlaying,
  ]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        stopAllAudio();
        onClose();
        return;
      }
      if (!activeEntry) return;
      if (e.key === ' ' || e.key === 'Enter') {
        if (isCombinedView) return;
        e.preventDefault();
        stopAllAudio();
        setSlideshowMode('off');
        setFlipped((f) => !f);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        stopAllAudio();
        setSlideshowMode('off');
        goNext(false);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        stopAllAudio();
        setSlideshowMode('off');
        goPrev();
      } else if (e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleToggleSlideshow('silent');
      } else if (e.key.toLowerCase() === 'v') {
        e.preventDefault();
        handleToggleSlideshow('voiced');
      } else if (e.key.toLowerCase() === 'a') {
        e.preventDefault();
        if (flipped && !isMeaningOnly) {
          playSpeech('example', activeEntry.exampleEn);
        } else {
          playSpeech('term', activeEntry.term);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeEntry,
    flipped,
    goNext,
    goPrev,
    handleToggleSlideshow,
    isCombinedView,
    isMeaningOnly,
    onClose,
    playSpeech,
    stopAllAudio,
  ]);

  const renderExampleText = (text: string) => {
    if (speakingTarget !== 'example' || !activeWordRange) {
      return <p className="text-sm sm:text-base text-[#14181F] dark:text-[#EDF1F7]">“{text}”</p>;
    }
    const { start, end } = activeWordRange;
    return (
      <p className="text-sm sm:text-base text-[#14181F] dark:text-[#EDF1F7]">
        “{text.slice(0, start)}
        <mark className="bg-[#DBEAFE] dark:bg-[#1E3A5F] text-inherit rounded px-0.5">
          {text.slice(start, end)}
        </mark>
        {text.slice(end)}”
      </p>
    );
  };

  const progressPct = deck.length > 0 ? Math.round(((safeIndex + 1) / deck.length) * 100) : 0;

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-[#F7F8FA] dark:bg-[#0D1117] text-[#14181F] dark:text-[#EDF1F7] animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-label={`${title} slayt gösterisi`}
    >
      {/* Top Bar */}
      <header className="shrink-0 border-b border-[#E4E7EC] dark:border-[#1E2733] bg-[#F7F8FA]/95 dark:bg-[#0D1117]/95 backdrop-blur-md pt-safe">
        <div className="max-w-3xl mx-auto px-3 sm:px-5 h-[52px] flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-semibold truncate">{title}</h2>
            <p className="font-mono text-[11px] tabular-nums text-[#526071] dark:text-[#94A3B8]">
              {deck.length > 0 ? `${safeIndex + 1} / ${deck.length}` : '0 / 0'}
              {slideshowMode === 'voiced' ? ' · Sesli slayt' : slideshowMode === 'silent' ? ' · Sessiz slayt' : ''}
            </p>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={handleToggleShuffle}
              aria-pressed={shuffled}
              title={shuffled ? 'Karıştırma açık' : 'Listeyi karıştır'}
              className={`min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg border transition-colors cursor-pointer ${
                shuffled
                  ? 'border-[#4F8FF7] dark:border-[#74A8FA] bg-[#EEF4FE] dark:bg-[#15253E] text-[#357ABD] dark:text-[#85B4FB]'
                  : 'border-transparent text-[#526071] dark:text-[#94A3B8] hover:bg-[#EEF2F6] dark:hover:bg-[#1E2733]'
              }`}
              aria-label="Listeyi karıştır"
            >
              <Shuffle className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setLoopEnabled((v) => !v)}
              aria-pressed={loopEnabled}
              title={loopEnabled ? 'Döngü açık' : 'Sonda dur'}
              className={`min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg border transition-colors cursor-pointer ${
                loopEnabled
                  ? 'border-[#4F8FF7] dark:border-[#74A8FA] bg-[#EEF4FE] dark:bg-[#15253E] text-[#357ABD] dark:text-[#85B4FB]'
                  : 'border-transparent text-[#526071] dark:text-[#94A3B8] hover:bg-[#EEF2F6] dark:hover:bg-[#1E2733]'
              }`}
              aria-label="Döngü modu"
            >
              <Repeat className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                stopAllAudio();
                onClose();
              }}
              className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[#526071] dark:text-[#94A3B8] hover:bg-[#EEF2F6] dark:hover:bg-[#1E2733] cursor-pointer"
              aria-label="Slayt gösterisini kapat"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>
        {/* Deck progress bar */}
        <div className="h-[2px] w-full bg-[#E4E7EC] dark:bg-[#1E2733]">
          <div
            className="h-full bg-[#4F8FF7] dark:bg-[#74A8FA] transition-[width] duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </header>

      {/* Main Stage */}
      <main className="flex-1 min-h-0 flex flex-col w-full max-w-2xl mx-auto px-2.5 sm:px-5 py-3 sm:py-5 gap-3 pb-safe">
        {!activeEntry ? (
          <div className="flex-1 flex flex-col items-center justify-center text-center gap-3 p-6 rounded-2xl bg-white dark:bg-[#161D26] border border-[#E4E7EC] dark:border-[#242F3D]">
            <p className="text-sm text-[#526071] dark:text-[#94A3B8]">
              Bu listede gösterilecek kart kalmadı.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] px-5 rounded-xl bg-[#4F8FF7] text-white text-sm font-semibold cursor-pointer"
            >
              Listeye Dön
            </button>
          </div>
        ) : (
          <>
            <div className="flashcard-scene relative flex-1 min-h-[200px] w-full">
              {slideshowPlaying && slideProgress.mode !== 'idle' && (
                <div
                  aria-hidden="true"
                  className="absolute top-0 left-0 right-0 z-20 h-[2px] bg-[#E4E7EC]/60 dark:bg-[#242F3D]/60 overflow-hidden rounded-t-xl pointer-events-none"
                >
                  <div
                    key={slideProgress.runKey}
                    className={`h-full w-full bg-[#4F8FF7] dark:bg-[#74A8FA] ${
                      slideProgress.mode === 'timer'
                        ? 'animate-slide-progress'
                        : 'animate-pulse opacity-70'
                    }`}
                    style={
                      slideProgress.mode === 'timer'
                        ? { animationDuration: `${slideProgress.durationMs}ms` }
                        : undefined
                    }
                  />
                </div>
              )}

              {isCombinedView ? (
                <div className="absolute inset-0 flex flex-col px-4 sm:px-6 pt-2 pb-4 rounded-2xl bg-white dark:bg-[#161D26] border border-[#E4E7EC] dark:border-[#242F3D] overflow-y-auto">
                  <div className="flex items-center justify-between gap-2 min-h-[28px] shrink-0">
                    <span className="text-xs text-[#526071] dark:text-[#94A3B8] truncate">
                      {activeEntry.level} · {ENTRY_TYPE_LABELS[activeEntry.type]} · {activeEntry.partOfSpeech}
                    </span>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={handleToggleViewMode}
                        title={viewToggleMeta.title}
                        aria-label={viewToggleMeta.label}
                        className={`min-h-[30px] min-w-[30px] flex items-center justify-center rounded-md cursor-pointer ${viewToggleMeta.className}`}
                      >
                        <viewToggleMeta.Icon className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleFavorite(activeEntry.id)}
                        className={`min-h-[30px] min-w-[30px] flex items-center justify-center rounded-md cursor-pointer ${
                          progress[activeEntry.id]?.favorite
                            ? 'text-[#B45309] dark:text-[#FBBF24]'
                            : 'text-[#64748B] dark:text-[#8E9CAD] hover:bg-[#F1F4F7] dark:hover:bg-[#222C38]'
                        }`}
                        aria-label="Favori"
                      >
                        <Bookmark
                          className="w-4 h-4"
                          fill={progress[activeEntry.id]?.favorite ? 'currentColor' : 'none'}
                        />
                      </button>
                      {onRemoveFromList && (
                        <button
                          type="button"
                          onClick={() => onRemoveFromList(activeEntry.id)}
                          className="min-h-[30px] min-w-[30px] flex items-center justify-center rounded-md text-[#64748B] hover:text-[#B91C1C] hover:bg-[#FEF2F2] dark:hover:bg-[#2A1414] cursor-pointer"
                          title="Bu listeden çıkar"
                          aria-label="Bu listeden çıkar"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className={`text-center shrink-0 ${isMeaningOnly ? 'mt-auto pb-4' : 'py-4'}`}>
                    <div className="inline-flex items-center justify-center gap-2 max-w-full">
                      <h2 className="text-[clamp(1.75rem,5vw,2.65rem)] font-semibold leading-tight break-words">
                        {activeEntry.term}
                      </h2>
                      <button
                        type="button"
                        onClick={() => playSpeech('term', activeEntry.term)}
                        className={`min-h-[32px] min-w-[32px] flex items-center justify-center rounded-md cursor-pointer ${
                          speakingTarget === 'term'
                            ? 'text-[#357ABD] dark:text-[#85B4FB] bg-[#EEF4FE] dark:bg-[#15253E]'
                            : 'text-[#64748B] hover:bg-[#F1F4F7] dark:hover:bg-[#222C38]'
                        }`}
                        aria-label="Kelimeyi dinle"
                      >
                        <Volume2 className={`w-4 h-4 ${speakingTarget === 'term' ? 'animate-speaker-vibe' : ''}`} />
                      </button>
                    </div>
                    {activeEntry.ipa && (
                      <p className="font-mono text-xs text-[#64748B] dark:text-[#8E9CAD] mt-1">
                        {activeEntry.ipa} · {activeEntry.topic}
                      </p>
                    )}
                  </div>

                  {isMeaningOnly ? (
                    <div className="border-t border-[#E8ECF0] dark:border-[#242F3D] pt-4 mb-auto text-center space-y-1.5">
                      <h3 className="text-2xl sm:text-3xl font-semibold text-[#357ABD] dark:text-[#85B4FB] break-words">
                        {activeEntry.trMeaning}
                      </h3>
                      {activeEntry.altMeanings && activeEntry.altMeanings.length > 0 && (
                        <p className="text-xs sm:text-sm text-[#526071] dark:text-[#94A3B8]">
                          {activeEntry.altMeanings.join(' · ')}
                        </p>
                      )}
                    </div>
                  ) : (
                    <div className="border-t border-[#E8ECF0] dark:border-[#242F3D] pt-4 space-y-3 my-auto">
                      <div>
                        <h3 className="text-xl sm:text-2xl font-semibold text-[#357ABD] dark:text-[#85B4FB]">
                          {activeEntry.trMeaning}
                        </h3>
                        {activeEntry.altMeanings && activeEntry.altMeanings.length > 0 && (
                          <p className="text-xs text-[#526071] dark:text-[#94A3B8] mt-0.5">
                            Diğer anlamlar: {activeEntry.altMeanings.join(', ')}
                          </p>
                        )}
                      </div>
                      <p className="text-sm text-[#394654] dark:text-[#C5D0DC] leading-relaxed">
                        {activeEntry.enDefinition}
                      </p>
                      <div className="pt-3 border-t border-[#F1F4F7] dark:border-[#1E2733] space-y-1">
                        <div className="flex items-start justify-between gap-2">
                          {renderExampleText(activeEntry.exampleEn)}
                          <button
                            type="button"
                            onClick={() => playSpeech('example', activeEntry.exampleEn)}
                            className="min-h-[30px] min-w-[30px] flex items-center justify-center rounded-md text-[#64748B] hover:bg-[#F1F4F7] dark:hover:bg-[#222C38] shrink-0 cursor-pointer"
                            aria-label="Örnek cümleyi dinle"
                          >
                            <Volume2 className={`w-3.5 h-3.5 ${speakingTarget === 'example' ? 'animate-speaker-vibe' : ''}`} />
                          </button>
                        </div>
                        <p className="text-xs text-[#526071] dark:text-[#94A3B8]">
                          {activeEntry.exampleTr}
                        </p>
                      </div>
                      {activeEntry.usageNote && (
                        <p className="text-xs leading-relaxed text-[#7C4A03] dark:text-[#FCD34D] bg-[#FFFBEB] dark:bg-[#2A1E0A] px-3 py-2 rounded-lg">
                          <strong>Not:</strong> {activeEntry.usageNote}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <div className={`flashcard-inner absolute inset-0 w-full h-full ${flipped ? 'is-flipped' : ''}`}>
                  {/* Front */}
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => {
                      stopAllAudio();
                      setSlideshowMode('off');
                      setFlipped(true);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        stopAllAudio();
                        setSlideshowMode('off');
                        setFlipped(true);
                      }
                    }}
                    className="flashcard-face absolute inset-0 flex flex-col justify-between px-4 sm:px-6 pt-2 pb-4 rounded-2xl bg-white dark:bg-[#161D26] border border-[#E4E7EC] dark:border-[#242F3D] overflow-hidden cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2 min-h-[28px]">
                      <span className="text-xs text-[#526071] dark:text-[#94A3B8] truncate">
                        {activeEntry.level} · {ENTRY_TYPE_LABELS[activeEntry.type]} · {activeEntry.topic}
                      </span>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleToggleViewMode();
                          }}
                          title={viewToggleMeta.title}
                          aria-label={viewToggleMeta.label}
                          className={`min-h-[30px] min-w-[30px] flex items-center justify-center rounded-md cursor-pointer ${viewToggleMeta.className}`}
                        >
                          <viewToggleMeta.Icon className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleFavorite(activeEntry.id);
                          }}
                          className={`min-h-[30px] min-w-[30px] flex items-center justify-center rounded-md cursor-pointer ${
                            progress[activeEntry.id]?.favorite
                              ? 'text-[#B45309] dark:text-[#FBBF24]'
                              : 'text-[#64748B] dark:text-[#8E9CAD] hover:bg-[#F1F4F7] dark:hover:bg-[#222C38]'
                          }`}
                          aria-label="Favori"
                        >
                          <Bookmark
                            className="w-4 h-4"
                            fill={progress[activeEntry.id]?.favorite ? 'currentColor' : 'none'}
                          />
                        </button>
                        {onRemoveFromList && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onRemoveFromList(activeEntry.id);
                            }}
                            className="min-h-[30px] min-w-[30px] flex items-center justify-center rounded-md text-[#64748B] hover:text-[#B91C1C] hover:bg-[#FEF2F2] dark:hover:bg-[#2A1414] cursor-pointer"
                            title="Bu listeden çıkar"
                            aria-label="Bu listeden çıkar"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="text-center space-y-2 my-auto py-4">
                      <div className="inline-flex items-center justify-center gap-2 max-w-full">
                        <h2 className="text-[clamp(1.75rem,5vw,2.75rem)] leading-tight font-semibold break-words">
                          {activeEntry.term}
                        </h2>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            playSpeech('term', activeEntry.term);
                          }}
                          className={`min-h-[32px] min-w-[32px] flex items-center justify-center rounded-md cursor-pointer ${
                            speakingTarget === 'term'
                              ? 'text-[#357ABD] dark:text-[#85B4FB] bg-[#EEF4FE] dark:bg-[#15253E]'
                              : 'text-[#64748B] hover:bg-[#F1F4F7] dark:hover:bg-[#222C38]'
                          }`}
                          aria-label="Kelimeyi dinle"
                        >
                          <Volume2 className={`w-4 h-4 ${speakingTarget === 'term' ? 'animate-speaker-vibe' : ''}`} />
                        </button>
                      </div>
                      {activeEntry.ipa && (
                        <p className="font-mono text-sm text-[#64748B] dark:text-[#8E9CAD]">
                          {activeEntry.ipa}
                        </p>
                      )}
                      <p className="text-xs text-[#64748B] dark:text-[#8392A5]">
                        {activeEntry.partOfSpeech}
                      </p>
                    </div>

                    <p className="text-center text-[11px] text-[#7D8B9B] dark:text-[#64748B]">
                      Anlamı görmek için karta dokun
                    </p>
                  </div>

                  {/* Back */}
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => {
                      stopAllAudio();
                      setSlideshowMode('off');
                      setFlipped(false);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        stopAllAudio();
                        setSlideshowMode('off');
                        setFlipped(false);
                      }
                    }}
                    className="flashcard-face flashcard-back absolute inset-0 flex flex-col justify-between px-4 sm:px-6 pt-2 pb-4 rounded-2xl bg-white dark:bg-[#161D26] border border-[#4F8FF7]/40 dark:border-[#74A8FA]/40 overflow-y-auto cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2 min-h-[28px]">
                      <span className="text-xs text-[#526071] dark:text-[#94A3B8] truncate">
                        {activeEntry.level} · {ENTRY_TYPE_LABELS[activeEntry.type]} · {activeEntry.partOfSpeech}
                      </span>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleFavorite(activeEntry.id);
                          }}
                          className={`min-h-[30px] min-w-[30px] flex items-center justify-center rounded-md cursor-pointer ${
                            progress[activeEntry.id]?.favorite
                              ? 'text-[#B45309] dark:text-[#FBBF24]'
                              : 'text-[#64748B] dark:text-[#8E9CAD] hover:bg-[#F1F4F7] dark:hover:bg-[#222C38]'
                          }`}
                          aria-label="Favori"
                        >
                          <Bookmark
                            className="w-4 h-4"
                            fill={progress[activeEntry.id]?.favorite ? 'currentColor' : 'none'}
                          />
                        </button>
                      </div>
                    </div>

                    <div className="space-y-3 my-auto py-3">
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
                          {renderExampleText(activeEntry.exampleEn)}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              playSpeech('example', activeEntry.exampleEn);
                            }}
                            className="min-h-[30px] min-w-[30px] flex items-center justify-center rounded-md text-[#64748B] hover:bg-[#F1F4F7] dark:hover:bg-[#222C38] shrink-0 cursor-pointer"
                            aria-label="Örnek cümleyi dinle"
                          >
                            <Volume2 className={`w-3.5 h-3.5 ${speakingTarget === 'example' ? 'animate-speaker-vibe' : ''}`} />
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
                    </div>

                    <div className="h-1" aria-hidden="true" />
                  </div>
                </div>
              )}
            </div>

            {/* Bottom Controls */}
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  stopAllAudio();
                  setSlideshowMode('off');
                  goPrev();
                }}
                disabled={deck.length <= 1 || (!loopEnabled && safeIndex === 0)}
                className="inline-flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1 min-h-[52px] min-w-[50px] px-2.5 rounded-xl border border-[#D4DBE3] dark:border-[#2C3947] bg-white dark:bg-[#161D26] text-[10px] sm:text-sm font-medium hover:border-[#4F8FF7] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                aria-label="Önceki kart"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Önceki</span>
              </button>

              {!isCombinedView && (
                <button
                  type="button"
                  onClick={() => {
                    stopAllAudio();
                    setSlideshowMode('off');
                    setFlipped((f) => !f);
                  }}
                  className={`inline-flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1 min-h-[52px] min-w-[48px] px-2.5 rounded-xl border text-[10px] sm:text-sm font-medium cursor-pointer ${
                    flipped
                      ? 'border-[#4F8FF7] dark:border-[#74A8FA] bg-[#EEF4FE] dark:bg-[#15253E] text-[#357ABD] dark:text-[#85B4FB]'
                      : 'border-[#D4DBE3] dark:border-[#2C3947] bg-white dark:bg-[#161D26] hover:border-[#4F8FF7]'
                  }`}
                >
                  <Repeat2 className="w-4 h-4" />
                  <span>Çevir</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => handleToggleSlideshow('silent')}
                className={`flex-1 inline-flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 min-h-[52px] px-3 rounded-xl border text-[10.5px] sm:text-sm font-semibold cursor-pointer ${
                  slideshowMode === 'silent'
                    ? 'border-[#4F8FF7] bg-[#4F8FF7] text-white'
                    : 'border-[#D4DBE3] dark:border-[#2C3947] bg-white dark:bg-[#161D26] hover:border-[#4F8FF7]'
                }`}
              >
                {slideshowMode === 'silent' ? (
                  <Pause className="w-4 h-4" fill="currentColor" />
                ) : (
                  <Play className="w-4 h-4" fill="currentColor" />
                )}
                <span>Slayt</span>
              </button>

              <button
                type="button"
                onClick={() => handleToggleSlideshow('voiced')}
                className={`flex-1 inline-flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 min-h-[52px] px-3 rounded-xl border text-[10.5px] sm:text-sm font-semibold cursor-pointer ${
                  slideshowMode === 'voiced'
                    ? 'border-[#4F8FF7] bg-[#4F8FF7] text-white'
                    : 'border-[#D4DBE3] dark:border-[#2C3947] bg-white dark:bg-[#161D26] hover:border-[#4F8FF7]'
                }`}
              >
                <span className="inline-flex items-center gap-0.5">
                  {slideshowMode === 'voiced' ? (
                    <Pause className="w-3.5 h-3.5" fill="currentColor" />
                  ) : (
                    <Play className="w-3.5 h-3.5" fill="currentColor" />
                  )}
                  <Volume2 className="w-3.5 h-3.5" />
                </span>
                <span>Sesli</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  stopAllAudio();
                  setSlideshowMode('off');
                  goNext(false);
                }}
                disabled={deck.length <= 1 || (!loopEnabled && safeIndex >= deck.length - 1)}
                className="inline-flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1 min-h-[52px] min-w-[50px] px-2.5 rounded-xl border border-[#D4DBE3] dark:border-[#2C3947] bg-white dark:bg-[#161D26] text-[10px] sm:text-sm font-medium hover:border-[#4F8FF7] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                aria-label="Sonraki kart"
              >
                <ArrowRight className="w-4 h-4" />
                <span>Sonraki</span>
              </button>
            </div>
          </>
        )}
      </main>
    </div>
  );
};
