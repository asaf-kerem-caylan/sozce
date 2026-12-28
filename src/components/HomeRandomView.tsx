import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  BookOpen,
  CheckCircle2,
  Layers2,
  Pause,
  Play,
  Repeat2,
  RotateCcw,
  RotateCw,
  Rows2,
  Shuffle,
  Square,
  Volume2,
} from 'lucide-react';
import { CEFR_LEVELS, ENTRY_TYPES, ENTRY_TYPE_LABELS } from '../data/curriculum';
import { speakEnglish, stopSpeaking } from '../lib/speech';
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
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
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
  onUpdateSettings,
  onChangeRandomLevels,
  onChangeRandomTypes,
  onSetBucket,
  onToggleFavorite,
  onOpenLists,
}) => {
  const activeViewMode: 'flip' | 'combined' | 'simple' = settings.meaningOnlyMode
    ? 'simple'
    : settings.cardViewMode === 'combined'
    ? 'combined'
    : 'flip';
  const isCombinedView = activeViewMode !== 'flip';
  const isMeaningOnly = activeViewMode === 'simple';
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
  const [slideshowMode, setSlideshowMode] = useState<'off' | 'silent' | 'voiced'>('off');
  const slideshowPlaying = slideshowMode !== 'off';
  const [speakingTarget, setSpeakingTarget] = useState<'term' | 'example' | null>(null);
  const [activeWordRange, setActiveWordRange] = useState<{ start: number; end: number } | null>(null);
  const speakTokenRef = useRef(0);
  const speakSafetyRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const chainTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [slideProgress, setSlideProgress] = useState<{
    mode: 'idle' | 'speaking' | 'timer';
    durationMs: number;
    runKey: number;
  }>({ mode: 'idle', durationMs: 0, runKey: 0 });
  const slideRunRef = useRef(0);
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

  const haltSpeech = useCallback(() => {
    speakTokenRef.current += 1;
    if (speakSafetyRef.current !== null) {
      clearTimeout(speakSafetyRef.current);
      speakSafetyRef.current = null;
    }
    if (chainTimerRef.current !== null) {
      clearTimeout(chainTimerRef.current);
      chainTimerRef.current = null;
    }
    stopSpeaking();
    setSpeakingTarget(null);
    setActiveWordRange(null);
  }, []);

  const getWordRange = useCallback(
    (text: string, charIndex: number, charLength?: number) => {
      if (charIndex < 0 || charIndex >= text.length) return null;
      let start = charIndex;
      while (start < text.length && /[\s"“‘'(]/.test(text[start])) {
        start += 1;
      }
      if (start >= text.length) return null;
      let end = start;
      if (typeof charLength === 'number' && charLength > 0 && start === charIndex) {
        end = Math.min(text.length, start + charLength);
      } else {
        while (end < text.length && !/[\s,;:.!?"”’'()[\]]/.test(text[end])) {
          end += 1;
        }
      }
      if (end <= start) return null;
      return { start, end };
    },
    []
  );

  const playSpeech = useCallback(
    (target: 'term' | 'example', text: string, onEnd?: () => void): boolean => {
      const token = ++speakTokenRef.current;
      if (speakSafetyRef.current !== null) {
        clearTimeout(speakSafetyRef.current);
        speakSafetyRef.current = null;
      }

      const clean = text.trim();
      const words = clean ? clean.split(/\s+/).length : 1;
      const chars = clean.length;
      const rate = Math.min(1.4, Math.max(0.6, settings.speechRate || 0.95));

      // Tight visual vibration cap so trailing TTS silence never keeps the icon wobbling
      const vibeDurationMs =
        words <= 1
          ? Math.max(600, Math.min(2000, Math.round((240 + chars * 68) / rate)))
          : Math.max(950, Math.min(9000, Math.round((words * 340 + 180) / rate)));

      const clearVibe = () => {
        if (speakTokenRef.current !== token) return;
        if (speakSafetyRef.current !== null) {
          clearTimeout(speakSafetyRef.current);
          speakSafetyRef.current = null;
        }
        setSpeakingTarget(null);
        setActiveWordRange(null);
      };

      // Clear any previous vibration until this utterance actually starts emitting audio
      setSpeakingTarget(null);
      setActiveWordRange(null);

      const started = speakEnglish(clean, {
        accent: settings.accent,
        rate: settings.speechRate,
        gender: settings.voiceGender,
        voiceURI: settings.voiceURI,
        onStart: () => {
          if (speakTokenRef.current !== token) return;
          setSpeakingTarget(target);
          speakSafetyRef.current = setTimeout(clearVibe, vibeDurationMs);
        },
        onBoundary:
          target === 'example'
            ? (charIndex, charLength) => {
                if (speakTokenRef.current !== token) return;
                const range = getWordRange(clean, charIndex, charLength);
                if (range) setActiveWordRange(range);
              }
            : undefined,
        onEnd: () => {
          clearVibe();
          onEnd?.();
        },
      });
      if (!started) {
        clearVibe();
        return false;
      }
      return true;
    },
    [getWordRange, settings.accent, settings.speechRate, settings.voiceGender, settings.voiceURI]
  );

  const renderExampleText = useCallback(
    (rawText: string) => {
      const text = rawText.trim();
      const isExampleSpeaking = speakingTarget === 'example';
      if (!isExampleSpeaking) {
        return (
          <p className="text-sm font-medium text-[#14181F] dark:text-[#EDF1F7] rounded-md px-1.5 -mx-1.5 py-0.5 -my-0.5 transition-colors">
            “{text}”
          </p>
        );
      }
      if (!activeWordRange) {
        return (
          <p className="text-sm font-medium text-[#1E3A8A] dark:text-[#DCEBFF] bg-[#EEF4FE] dark:bg-[#15253E] rounded-md px-1.5 -mx-1.5 py-0.5 -my-0.5 transition-colors">
            “{text}”
          </p>
        );
      }
      const before = text.slice(0, activeWordRange.start);
      const word = text.slice(activeWordRange.start, activeWordRange.end);
      const after = text.slice(activeWordRange.end);
      return (
        <p className="text-sm font-medium text-[#14181F] dark:text-[#EDF1F7] bg-[#EEF4FE]/70 dark:bg-[#15253E]/70 rounded-md px-1.5 -mx-1.5 py-0.5 -my-0.5 transition-colors">
          “{before}
          <mark className="bg-[#BFDBFE] dark:bg-[#2563EB]/55 text-[#1E3A8A] dark:text-[#EFF6FF] rounded px-0.5 -mx-0.5 transition-colors">
            {word}
          </mark>
          {after}”
        </p>
      );
    },
    [activeWordRange, speakingTarget]
  );

  const playCombinedListen = useCallback(
    (entry: VocabEntry) => {
      if (chainTimerRef.current !== null) {
        clearTimeout(chainTimerRef.current);
        chainTimerRef.current = null;
      }
      if (isMeaningOnly) {
        playSpeech('term', entry.term);
        return;
      }
      const tokenSnapshot = speakTokenRef.current + 1;
      const hasExample = Boolean(entry.exampleEn.trim());
      playSpeech('term', entry.term, () => {
        if (!hasExample || speakTokenRef.current !== tokenSnapshot) return;
        chainTimerRef.current = setTimeout(() => {
          chainTimerRef.current = null;
          if (speakTokenRef.current !== tokenSnapshot) return;
          playSpeech('example', entry.exampleEn);
        }, 450);
      });
    },
    [isMeaningOnly, playSpeech]
  );

  const handleToggleViewMode = useCallback(() => {
    setSlideshowMode('off');
    haltSpeech();
    setFlipped(false);
    if (activeViewMode === 'flip') {
      onUpdateSettings({ cardViewMode: 'combined', meaningOnlyMode: false });
    } else if (activeViewMode === 'combined') {
      onUpdateSettings({ cardViewMode: 'combined', meaningOnlyMode: true });
    } else {
      onUpdateSettings({ cardViewMode: 'flip', meaningOnlyMode: false });
    }
  }, [activeViewMode, haltSpeech, onUpdateSettings]);

  const viewToggleMeta = useMemo(() => {
    if (activeViewMode === 'combined') {
      return {
        label: 'Alt alta görünüm aktif — sade görünüme geçmek için tıkla',
        title: 'Alt alta görünüm (tıkla: Sade görünüm)',
        Icon: Rows2,
        className:
          'text-[#357ABD] dark:text-[#85B4FB] bg-[#EEF4FE] dark:bg-[#15253E]',
        pressed: true,
      };
    }
    if (activeViewMode === 'simple') {
      return {
        label: 'Sade görünüm aktif — çevirmeli görünüme geçmek için tıkla',
        title: 'Sade görünüm (tıkla: Çevirmeli görünüm)',
        Icon: Square,
        className:
          'text-[#4F46E5] dark:text-[#A5B4FC] bg-[#EEF2FF] dark:bg-[#1E2040]',
        pressed: true,
      };
    }
    return {
      label: 'Çevirmeli görünüm aktif — alt alta görünüme geçmek için tıkla',
      title: 'Çevirmeli görünüm (tıkla: Alt alta görünüm)',
      Icon: Layers2,
      className:
        'text-[#64748B] dark:text-[#8E9CAD] hover:bg-[#F1F4F7] dark:hover:bg-[#222C38]',
      pressed: false,
    };
  }, [activeViewMode]);

  useEffect(() => {
    if (activeEntry && settings.autoPronounce && !flipped && !slideshowPlaying) {
      playSpeech('term', activeEntry.term);
    }
  }, [activeEntry, flipped, playSpeech, settings.autoPronounce, slideshowPlaying]);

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

  const advanceToNextRandom = useCallback(() => {
    if (eligibleEntries.length === 0) return;
    if (eligibleEntries.length === 1) {
      setFlipped(false);
      return;
    }
    const next = pickRandomFrom(eligibleEntries, currentId);
    if (!next) return;
    if (currentId) {
      setHistory((prev) => [...prev.slice(-19), currentId]);
    }
    setCurrentId(next.id);
    setFlipped(false);
  }, [currentId, eligibleEntries, pickRandomFrom]);

  const handleToggleSlideshow = useCallback(
    (mode: 'silent' | 'voiced') => {
      setSlideshowMode((prev) => {
        if (prev === mode) {
          haltSpeech();
          return 'off';
        }
        if (prev === 'voiced' && mode === 'silent') {
          haltSpeech();
        }
        if (!activeEntry) return 'off';
        return mode;
      });
    },
    [activeEntry, haltSpeech]
  );

  // Stop slideshow automatically when no active card remains
  useEffect(() => {
    if (!activeEntry && slideshowMode !== 'off') {
      setSlideshowMode('off');
      haltSpeech();
    }
  }, [activeEntry, haltSpeech, slideshowMode]);

  // Screen Wake Lock while slideshow is active (best effort)
  useEffect(() => {
    if (!slideshowPlaying) return;
    let sentinel: { release: () => Promise<void> } | null = null;
    let cancelled = false;

    const acquire = async () => {
      try {
        const nav = navigator as Navigator & {
          wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
        };
        if (nav.wakeLock && document.visibilityState === 'visible') {
          const lock = await nav.wakeLock.request('screen');
          if (cancelled) {
            await lock.release();
          } else {
            sentinel = lock;
          }
        }
      } catch {
        // Ignore if unsupported or blocked
      }
    };

    void acquire();
    const onVisChange = () => {
      if (document.visibilityState === 'visible' && !cancelled) {
        void acquire();
      }
    };
    document.addEventListener('visibilitychange', onVisChange);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisChange);
      if (sentinel) {
        void sentinel.release();
      }
    };
  }, [slideshowPlaying]);

  // Cleanup speech on unmount
  useEffect(() => {
    return () => {
      haltSpeech();
    };
  }, [haltSpeech]);

  // Slideshow progression engine:
  // - Voiced mode: wait until speech finishes (+ brief natural breath), then advance
  // - Silent mode: wait configured flip/next delay, then advance
  useEffect(() => {
    if (slideshowMode === 'off' || !activeEntry) {
      setSlideProgress((prev) =>
        prev.mode === 'idle' ? prev : { mode: 'idle', durationMs: 0, runKey: prev.runKey + 1 }
      );
      return;
    }

    const useVoice = slideshowMode === 'voiced';
    const runId = ++slideRunRef.current;
    let stepTimer: ReturnType<typeof setTimeout> | null = null;
    let safetyTimer: ReturnType<typeof setTimeout> | null = null;

    const clearTimers = () => {
      if (stepTimer !== null) {
        clearTimeout(stepTimer);
        stepTimer = null;
      }
      if (safetyTimer !== null) {
        clearTimeout(safetyTimer);
        safetyTimer = null;
      }
    };

    const flipDelayMs = Math.max(0, Math.round((settings.slideshowFlipDelaySec ?? 3) * 1000));
    const nextDelayMs = Math.max(0, Math.round((settings.slideshowNextDelaySec ?? 4) * 1000));
    const silentFlipDelayMs = Math.max(250, flipDelayMs);
    const silentNextDelayMs = Math.max(250, nextDelayMs);
    const exampleBreathMs = Math.min(400, Math.max(120, nextDelayMs));
    const speakExampleOnBack = settings.slideshowSpeakExample ?? true;

    const scheduleAction = (delayMs: number, action: () => void) => {
      clearTimers();
      if (delayMs <= 0) {
        setSlideProgress({ mode: 'idle', durationMs: 0, runKey: runId * 10 + 3 });
        action();
        return;
      }
      setSlideProgress({ mode: 'timer', durationMs: delayMs, runKey: runId * 10 + 1 });
      stepTimer = setTimeout(() => {
        if (slideRunRef.current !== runId) return;
        action();
      }, delayMs);
    };

    if (isCombinedView) {
      if (useVoice) {
        setSlideProgress({ mode: 'speaking', durationMs: 0, runKey: runId * 10 });
        const hasExample =
          !isMeaningOnly && speakExampleOnBack && Boolean(activeEntry.exampleEn.trim());
        const started = playSpeech('term', activeEntry.term, () => {
          if (slideRunRef.current !== runId) return;
          if (hasExample) {
            scheduleAction(exampleBreathMs, () => {
              if (slideRunRef.current !== runId) return;
              setSlideProgress({ mode: 'speaking', durationMs: 0, runKey: runId * 10 + 2 });
              const exStarted = playSpeech('example', activeEntry.exampleEn, () => {
                if (slideRunRef.current !== runId) return;
                scheduleAction(nextDelayMs, advanceToNextRandom);
              });
              if (exStarted) {
                safetyTimer = setTimeout(() => {
                  if (slideRunRef.current !== runId) return;
                  advanceToNextRandom();
                }, 22000);
              } else {
                scheduleAction(nextDelayMs, advanceToNextRandom);
              }
            });
          } else {
            scheduleAction(nextDelayMs, advanceToNextRandom);
          }
        });
        if (started) {
          safetyTimer = setTimeout(() => {
            if (slideRunRef.current !== runId) return;
            advanceToNextRandom();
          }, 26000);
        } else {
          scheduleAction(nextDelayMs, advanceToNextRandom);
        }
      } else {
        scheduleAction(silentNextDelayMs, advanceToNextRandom);
      }
    } else if (!flipped) {
      if (useVoice) {
        setSlideProgress({ mode: 'speaking', durationMs: 0, runKey: runId * 10 });
        const started = playSpeech('term', activeEntry.term, () => {
          if (slideRunRef.current !== runId) return;
          scheduleAction(flipDelayMs, () => setFlipped(true));
        });
        if (started) {
          safetyTimer = setTimeout(() => {
            if (slideRunRef.current !== runId) return;
            setFlipped(true);
          }, 10000);
        } else {
          scheduleAction(flipDelayMs, () => setFlipped(true));
        }
      } else {
        scheduleAction(silentFlipDelayMs, () => setFlipped(true));
      }
    } else if (!isMeaningOnly && useVoice && speakExampleOnBack && activeEntry.exampleEn.trim()) {
      setSlideProgress({ mode: 'speaking', durationMs: 0, runKey: runId * 10 });
      const started = playSpeech('example', activeEntry.exampleEn, () => {
        if (slideRunRef.current !== runId) return;
        scheduleAction(nextDelayMs, advanceToNextRandom);
      });
      if (started) {
        safetyTimer = setTimeout(() => {
          if (slideRunRef.current !== runId) return;
          advanceToNextRandom();
        }, 22000);
      } else {
        scheduleAction(nextDelayMs, advanceToNextRandom);
      }
    } else {
      scheduleAction(useVoice ? nextDelayMs : silentNextDelayMs, advanceToNextRandom);
    }

    return () => {
      clearTimers();
    };
  }, [
    activeEntry,
    advanceToNextRandom,
    flipped,
    isCombinedView,
    isMeaningOnly,
    playSpeech,
    settings.slideshowFlipDelaySec,
    settings.slideshowNextDelaySec,
    settings.slideshowSpeakExample,
    slideshowMode,
  ]);

  const handleRefreshRandom = useCallback(() => {
    setSlideshowMode('off');
    haltSpeech();
    advanceToNextRandom();
  }, [advanceToNextRandom, haltSpeech]);

  const handleGoBack = useCallback(() => {
    setSlideshowMode('off');
    haltSpeech();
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
      setSlideshowMode('off');
      haltSpeech();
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
    [activeEntry, eligibleEntries, haltSpeech, onSetBucket, pickRandomFrom, progress]
  );

  const handleUndo = useCallback(() => {
    if (!lastAction) return;
    setSlideshowMode('off');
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
        if (isCombinedView) return;
        e.preventDefault();
        setSlideshowMode('off');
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
      } else if (e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleToggleSlideshow('silent');
      } else if (e.key.toLowerCase() === 'v') {
        e.preventDefault();
        handleToggleSlideshow('voiced');
      } else if (e.key.toLowerCase() === 'a') {
        e.preventDefault();
        if (isMeaningOnly) {
          playSpeech('term', activeEntry.term);
        } else if (isCombinedView) {
          playCombinedListen(activeEntry);
        } else if (flipped) {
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
    handleClassify,
    handleGoBack,
    handleRefreshRandom,
    handleToggleSlideshow,
    isCombinedView,
    isMeaningOnly,
    playCombinedListen,
    playSpeech,
  ]);

  const allLevelsChecked = selectedLevels.length === CEFR_LEVELS.length;
  const allTypesChecked = selectedTypes.length === ENTRY_TYPES.length;
  const selectedLevelSet = useMemo(() => new Set<CEFRLevel>(selectedLevels), [selectedLevels]);
  const selectedTypeSet = useMemo(() => new Set<EntryType>(selectedTypes), [selectedTypes]);

  return (
    <div className="w-full max-w-2xl mx-auto flex-1 min-h-0 flex flex-col gap-1.5 animate-fade-in">
      {/* Compact Level & Type Checkboxes (Flush with Card Width) */}
      <section className="w-full space-y-1.5 shrink-0">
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
        <div className="flex-1 min-h-[160px] flex flex-col items-center justify-center text-center py-6 px-4 rounded-xl bg-white dark:bg-[#161D26] border border-[#E4E7EC] dark:border-[#242F3D] space-y-3 overflow-y-auto">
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
        <div className="flex-1 min-h-[160px] flex flex-col items-center justify-center text-center py-6 px-4 rounded-xl bg-white dark:bg-[#161D26] border border-[#E4E7EC] dark:border-[#242F3D] space-y-3 overflow-y-auto">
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
        <div className="flex-1 min-h-0 flex flex-col gap-1.5">
          {/* Flip Flashcard — Flexible Height */}
          <div className="flashcard-scene relative flex-1 min-h-[160px] w-full">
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
              /* Combined Stacked View (Front + Back together) */
              <div className="absolute inset-0 flex flex-col px-3.5 sm:px-5 pt-1 pb-2.5 sm:pt-1.5 sm:pb-3 rounded-xl bg-white dark:bg-[#161D26] border border-[#E4E7EC] dark:border-[#242F3D] overflow-y-auto">
                <div className="flex items-center justify-between gap-2 min-h-[22px] leading-none shrink-0">
                  <span className="text-xs text-[#526071] dark:text-[#94A3B8] truncate">
                    {activeEntry.level} <span aria-hidden="true">·</span>{' '}
                    {ENTRY_TYPE_LABELS[activeEntry.type]} <span aria-hidden="true">·</span>{' '}
                    {activeEntry.partOfSpeech}
                  </span>
                  <div className="flex items-center gap-0.5 shrink-0 -mr-1">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleToggleViewMode();
                      }}
                      aria-pressed={viewToggleMeta.pressed}
                      aria-label={viewToggleMeta.label}
                      title={viewToggleMeta.title}
                      className={`min-h-[26px] min-w-[26px] flex items-center justify-center rounded-md transition-colors shrink-0 cursor-pointer ${viewToggleMeta.className}`}
                    >
                      <viewToggleMeta.Icon className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleToggleSlideshow('silent');
                      }}
                      aria-pressed={slideshowMode === 'silent'}
                      aria-label={
                        slideshowMode === 'silent'
                          ? 'Sessiz slideshow duraklat (S)'
                          : 'Sessiz slideshow başlat (S)'
                      }
                      title={
                        slideshowMode === 'silent'
                          ? 'Sessiz slideshow duraklat (S)'
                          : 'Sessiz slideshow başlat (S)'
                      }
                      className={`min-h-[26px] min-w-[26px] flex items-center justify-center rounded-md transition-colors shrink-0 cursor-pointer ${
                        slideshowMode === 'silent'
                          ? 'text-[#357ABD] dark:text-[#85B4FB] bg-[#EEF4FE] dark:bg-[#15253E]'
                          : 'text-[#64748B] dark:text-[#8E9CAD] hover:bg-[#F1F4F7] dark:hover:bg-[#222C38]'
                      }`}
                    >
                      {slideshowMode === 'silent' ? (
                        <Pause className="w-3.5 h-3.5" fill="currentColor" aria-hidden="true" />
                      ) : (
                        <Play className="w-3.5 h-3.5" fill="currentColor" aria-hidden="true" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleToggleSlideshow('voiced');
                      }}
                      aria-pressed={slideshowMode === 'voiced'}
                      aria-label={
                        slideshowMode === 'voiced'
                          ? 'Sesli slideshow duraklat (V)'
                          : 'Sesli slideshow başlat (V)'
                      }
                      title={
                        slideshowMode === 'voiced'
                          ? 'Sesli slideshow duraklat (V)'
                          : 'Sesli slideshow başlat (V)'
                      }
                      className={`inline-flex items-center justify-center gap-0.5 min-h-[26px] px-1.5 rounded-md transition-colors shrink-0 cursor-pointer ${
                        slideshowMode === 'voiced'
                          ? 'text-[#357ABD] dark:text-[#85B4FB] bg-[#EEF4FE] dark:bg-[#15253E]'
                          : 'text-[#64748B] dark:text-[#8E9CAD] hover:bg-[#F1F4F7] dark:hover:bg-[#222C38]'
                      }`}
                    >
                      {slideshowMode === 'voiced' ? (
                        <Pause className="w-3 h-3" fill="currentColor" aria-hidden="true" />
                      ) : (
                        <Play className="w-3 h-3" fill="currentColor" aria-hidden="true" />
                      )}
                      <Volume2 className="w-3 h-3" aria-hidden="true" />
                    </button>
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
                      className={`min-h-[26px] min-w-[26px] flex items-center justify-center rounded-md transition-colors shrink-0 cursor-pointer ${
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
                </div>

                {/* Top Section: Front Content */}
                <div
                  className={`text-center shrink-0 ${
                    isMeaningOnly ? 'space-y-1.5 mt-auto pb-3 sm:pb-4' : 'space-y-1 py-2.5 sm:py-3.5'
                  }`}
                >
                  <div className="inline-flex items-center justify-center gap-1.5 max-w-full px-1">
                    <h2
                      className={`leading-tight font-semibold text-[#14181F] dark:text-[#EDF1F7] break-words ${
                        isMeaningOnly
                          ? 'text-[clamp(1.75rem,5vw,2.65rem)]'
                          : 'text-[clamp(1.6rem,4.6vw,2.35rem)]'
                      }`}
                    >
                      {activeEntry.term}
                    </h2>
                    <button
                      type="button"
                      onClick={() => playSpeech('term', activeEntry.term)}
                      className={`min-h-[30px] min-w-[30px] flex items-center justify-center rounded-md transition-colors shrink-0 cursor-pointer ${
                        speakingTarget === 'term'
                          ? 'text-[#357ABD] dark:text-[#85B4FB] bg-[#EEF4FE] dark:bg-[#15253E]'
                          : 'text-[#64748B] dark:text-[#8E9CAD] hover:bg-[#F1F4F7] dark:hover:bg-[#222C38]'
                      }`}
                      aria-label="Kelimeyi dinle"
                      title="Kelimeyi dinle"
                    >
                      <Volume2
                        className={`w-4 h-4 ${speakingTarget === 'term' ? 'animate-speaker-vibe' : ''}`}
                        aria-hidden="true"
                      />
                    </button>
                  </div>
                  <p className="text-xs text-[#64748B] dark:text-[#8E9CAD]">
                    {activeEntry.ipa ? (
                      <span className="font-mono">{activeEntry.ipa}</span>
                    ) : null}
                    {activeEntry.ipa && activeEntry.topic ? <span aria-hidden="true"> · </span> : null}
                    <span>{activeEntry.topic}</span>
                  </p>
                </div>

                {/* Divider & Back Content */}
                {isMeaningOnly ? (
                  <div className="border-t border-[#E8ECF0] dark:border-[#242F3D] pt-3 sm:pt-4 pb-2 mb-auto text-center space-y-1.5">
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
                <div className="border-t border-[#E8ECF0] dark:border-[#242F3D] pt-2.5 sm:pt-3 space-y-2.5 my-auto">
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

                  <div className="pt-2.5 border-t border-[#F1F4F7] dark:border-[#1E2733] space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      {renderExampleText(activeEntry.exampleEn)}
                      <button
                        type="button"
                        onClick={() => playSpeech('example', activeEntry.exampleEn)}
                        className={`min-h-[30px] min-w-[30px] flex items-center justify-center rounded-md transition-colors shrink-0 cursor-pointer ${
                          speakingTarget === 'example'
                            ? 'text-[#357ABD] dark:text-[#85B4FB] bg-[#EEF4FE] dark:bg-[#15253E]'
                            : 'text-[#64748B] dark:text-[#8E9CAD] hover:bg-[#F1F4F7] dark:hover:bg-[#222C38]'
                        }`}
                        aria-label="Örnek cümleyi dinle"
                        title="Örnek cümleyi dinle"
                      >
                        <Volume2
                          className={`w-3.5 h-3.5 ${speakingTarget === 'example' ? 'animate-speaker-vibe' : ''}`}
                          aria-hidden="true"
                        />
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

                  {activeEntry.related && activeEntry.related.length > 0 && (
                    <p className="text-xs text-[#526071] dark:text-[#94A3B8]">
                      <span className="font-medium text-[#394654] dark:text-[#C5D0DC]">İlişkili:</span>{' '}
                      {activeEntry.related.join(' · ')}
                    </p>
                  )}
                </div>
                )}
              </div>
            ) : (
            <div
              className={`flashcard-inner absolute inset-0 w-full h-full ${
                flipped ? 'is-flipped' : ''
              }`}
            >
              {/* Front Face */}
              <div
                role="button"
                tabIndex={0}
                onClick={() => {
                  setSlideshowMode('off');
                  setFlipped(true);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSlideshowMode('off');
                    setFlipped(true);
                  }
                }}
                aria-label="Cevabı görmek için karta dokun"
                className="flashcard-face absolute inset-0 flex flex-col justify-between px-3.5 sm:px-5 pt-1 pb-2.5 sm:pt-1.5 sm:pb-3 rounded-xl bg-white dark:bg-[#161D26] border border-[#E4E7EC] dark:border-[#242F3D] overflow-hidden cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2 min-h-[22px] leading-none">
                  <span className="text-xs text-[#526071] dark:text-[#94A3B8] truncate">
                    {activeEntry.level} <span aria-hidden="true">·</span>{' '}
                    {ENTRY_TYPE_LABELS[activeEntry.type]} <span aria-hidden="true">·</span>{' '}
                    {activeEntry.topic}
                  </span>
                  <div className="flex items-center gap-0.5 shrink-0 -mr-1">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleToggleViewMode();
                      }}
                      aria-pressed={viewToggleMeta.pressed}
                      aria-label={viewToggleMeta.label}
                      title={viewToggleMeta.title}
                      className={`min-h-[26px] min-w-[26px] flex items-center justify-center rounded-md transition-colors shrink-0 cursor-pointer ${viewToggleMeta.className}`}
                    >
                      <viewToggleMeta.Icon className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleToggleSlideshow('silent');
                      }}
                      aria-pressed={slideshowMode === 'silent'}
                      aria-label={
                        slideshowMode === 'silent'
                          ? 'Sessiz slideshow duraklat (S)'
                          : 'Sessiz slideshow başlat (S)'
                      }
                      title={
                        slideshowMode === 'silent'
                          ? 'Sessiz slideshow duraklat (S)'
                          : 'Sessiz slideshow başlat (S)'
                      }
                      className={`min-h-[26px] min-w-[26px] flex items-center justify-center rounded-md transition-colors shrink-0 cursor-pointer ${
                        slideshowMode === 'silent'
                          ? 'text-[#357ABD] dark:text-[#85B4FB] bg-[#EEF4FE] dark:bg-[#15253E]'
                          : 'text-[#64748B] dark:text-[#8E9CAD] hover:bg-[#F1F4F7] dark:hover:bg-[#222C38]'
                      }`}
                    >
                      {slideshowMode === 'silent' ? (
                        <Pause className="w-3.5 h-3.5" fill="currentColor" aria-hidden="true" />
                      ) : (
                        <Play className="w-3.5 h-3.5" fill="currentColor" aria-hidden="true" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleToggleSlideshow('voiced');
                      }}
                      aria-pressed={slideshowMode === 'voiced'}
                      aria-label={
                        slideshowMode === 'voiced'
                          ? 'Sesli slideshow duraklat (V)'
                          : 'Sesli slideshow başlat (V)'
                      }
                      title={
                        slideshowMode === 'voiced'
                          ? 'Sesli slideshow duraklat (V)'
                          : 'Sesli slideshow başlat (V)'
                      }
                      className={`inline-flex items-center justify-center gap-0.5 min-h-[26px] px-1.5 rounded-md transition-colors shrink-0 cursor-pointer ${
                        slideshowMode === 'voiced'
                          ? 'text-[#357ABD] dark:text-[#85B4FB] bg-[#EEF4FE] dark:bg-[#15253E]'
                          : 'text-[#64748B] dark:text-[#8E9CAD] hover:bg-[#F1F4F7] dark:hover:bg-[#222C38]'
                      }`}
                    >
                      {slideshowMode === 'voiced' ? (
                        <Pause className="w-3 h-3" fill="currentColor" aria-hidden="true" />
                      ) : (
                        <Play className="w-3 h-3" fill="currentColor" aria-hidden="true" />
                      )}
                      <Volume2 className="w-3 h-3" aria-hidden="true" />
                    </button>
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
                      className={`min-h-[26px] min-w-[26px] flex items-center justify-center rounded-md transition-colors shrink-0 cursor-pointer ${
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
                </div>

                <div className="text-center space-y-2 my-auto py-3 sm:py-5">
                  <div className="inline-flex items-center justify-center gap-1.5 max-w-full px-1">
                    <h2 className="text-[clamp(1.75rem,5vw,2.75rem)] leading-tight font-semibold text-[#14181F] dark:text-[#EDF1F7] break-words">
                      {activeEntry.term}
                    </h2>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        playSpeech('term', activeEntry.term);
                      }}
                      className={`min-h-[32px] min-w-[32px] flex items-center justify-center rounded-md transition-colors shrink-0 cursor-pointer ${
                        speakingTarget === 'term'
                          ? 'text-[#357ABD] dark:text-[#85B4FB] bg-[#EEF4FE] dark:bg-[#15253E]'
                          : 'text-[#64748B] dark:text-[#8E9CAD] hover:bg-[#F1F4F7] dark:hover:bg-[#222C38]'
                      }`}
                      aria-label="Kelimeyi dinle"
                      title="Kelimeyi dinle"
                    >
                      <Volume2
                        className={`w-4 h-4 ${speakingTarget === 'term' ? 'animate-speaker-vibe' : ''}`}
                        aria-hidden="true"
                      />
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

                <div className="h-1" aria-hidden="true" />
              </div>

              {/* Back Face */}
              <div
                role="button"
                tabIndex={0}
                onClick={() => {
                  setSlideshowMode('off');
                  setFlipped(false);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSlideshowMode('off');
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
                  <div className="flex items-center gap-0.5 shrink-0 -mr-1">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleToggleViewMode();
                      }}
                      aria-pressed={viewToggleMeta.pressed}
                      aria-label={viewToggleMeta.label}
                      title={viewToggleMeta.title}
                      className={`min-h-[26px] min-w-[26px] flex items-center justify-center rounded-md transition-colors shrink-0 cursor-pointer ${viewToggleMeta.className}`}
                    >
                      <viewToggleMeta.Icon className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleToggleSlideshow('silent');
                      }}
                      aria-pressed={slideshowMode === 'silent'}
                      aria-label={
                        slideshowMode === 'silent'
                          ? 'Sessiz slideshow duraklat (S)'
                          : 'Sessiz slideshow başlat (S)'
                      }
                      title={
                        slideshowMode === 'silent'
                          ? 'Sessiz slideshow duraklat (S)'
                          : 'Sessiz slideshow başlat (S)'
                      }
                      className={`min-h-[26px] min-w-[26px] flex items-center justify-center rounded-md transition-colors shrink-0 cursor-pointer ${
                        slideshowMode === 'silent'
                          ? 'text-[#357ABD] dark:text-[#85B4FB] bg-[#EEF4FE] dark:bg-[#15253E]'
                          : 'text-[#64748B] dark:text-[#8E9CAD] hover:bg-[#F1F4F7] dark:hover:bg-[#222C38]'
                      }`}
                    >
                      {slideshowMode === 'silent' ? (
                        <Pause className="w-3.5 h-3.5" fill="currentColor" aria-hidden="true" />
                      ) : (
                        <Play className="w-3.5 h-3.5" fill="currentColor" aria-hidden="true" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleToggleSlideshow('voiced');
                      }}
                      aria-pressed={slideshowMode === 'voiced'}
                      aria-label={
                        slideshowMode === 'voiced'
                          ? 'Sesli slideshow duraklat (V)'
                          : 'Sesli slideshow başlat (V)'
                      }
                      title={
                        slideshowMode === 'voiced'
                          ? 'Sesli slideshow duraklat (V)'
                          : 'Sesli slideshow başlat (V)'
                      }
                      className={`inline-flex items-center justify-center gap-0.5 min-h-[26px] px-1.5 rounded-md transition-colors shrink-0 cursor-pointer ${
                        slideshowMode === 'voiced'
                          ? 'text-[#357ABD] dark:text-[#85B4FB] bg-[#EEF4FE] dark:bg-[#15253E]'
                          : 'text-[#64748B] dark:text-[#8E9CAD] hover:bg-[#F1F4F7] dark:hover:bg-[#222C38]'
                      }`}
                    >
                      {slideshowMode === 'voiced' ? (
                        <Pause className="w-3 h-3" fill="currentColor" aria-hidden="true" />
                      ) : (
                        <Play className="w-3 h-3" fill="currentColor" aria-hidden="true" />
                      )}
                      <Volume2 className="w-3 h-3" aria-hidden="true" />
                    </button>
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
                      className={`min-h-[26px] min-w-[26px] flex items-center justify-center rounded-md transition-colors shrink-0 cursor-pointer ${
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
                </div>

                {isMeaningOnly ? (
                  <div className="text-center space-y-2 my-auto py-3 sm:py-5">
                    <p className="text-xs sm:text-sm text-[#64748B] dark:text-[#8E9CAD]">
                      {activeEntry.term}
                    </p>
                    <h2 className="text-[clamp(1.7rem,5vw,2.5rem)] leading-tight font-semibold text-[#357ABD] dark:text-[#85B4FB] break-words">
                      {activeEntry.trMeaning}
                    </h2>
                    {activeEntry.altMeanings && activeEntry.altMeanings.length > 0 && (
                      <p className="text-xs sm:text-sm text-[#526071] dark:text-[#94A3B8]">
                        {activeEntry.altMeanings.join(' · ')}
                      </p>
                    )}
                  </div>
                ) : (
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
                      {renderExampleText(activeEntry.exampleEn)}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          playSpeech('example', activeEntry.exampleEn);
                        }}
                        className={`min-h-[32px] min-w-[32px] flex items-center justify-center rounded-md transition-colors shrink-0 cursor-pointer ${
                          speakingTarget === 'example'
                            ? 'text-[#357ABD] dark:text-[#85B4FB] bg-[#EEF4FE] dark:bg-[#15253E]'
                            : 'text-[#64748B] dark:text-[#8E9CAD] hover:bg-[#F1F4F7] dark:hover:bg-[#222C38]'
                        }`}
                        aria-label="Örnek cümleyi dinle"
                        title="Örnek cümleyi dinle"
                      >
                        <Volume2
                          className={`w-3.5 h-3.5 ${speakingTarget === 'example' ? 'animate-speaker-vibe' : ''}`}
                          aria-hidden="true"
                        />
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
                )}

                <div className="h-1" aria-hidden="true" />
              </div>
            </div>
            )}
          </div>

          {/* 3 Main Classification Buttons */}
          <div className="grid grid-cols-3 gap-1.5 sm:gap-2.5 shrink-0">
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
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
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
              onClick={() => {
                setSlideshowMode('off');
                setFlipped((f) => !f);
              }}
              disabled={isCombinedView}
              aria-pressed={!isCombinedView && flipped}
              className={`inline-flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 min-h-[54px] min-w-[48px] sm:min-w-[52px] px-1.5 sm:px-3.5 rounded-xl border text-[10px] sm:text-sm font-medium transition-colors shrink-0 ${
                isCombinedView
                  ? 'border-[#D4DBE3] dark:border-[#2C3947] bg-white dark:bg-[#161D26] text-[#14181F] dark:text-[#EDF1F7] opacity-40 cursor-not-allowed'
                  : flipped
                  ? 'border-[#4F8FF7] dark:border-[#74A8FA] bg-[#EEF4FE] dark:bg-[#15253E] text-[#357ABD] dark:text-[#85B4FB] cursor-pointer'
                  : 'border-[#D4DBE3] dark:border-[#2C3947] bg-white dark:bg-[#161D26] text-[#14181F] dark:text-[#EDF1F7] hover:border-[#4F8FF7] hover:text-[#357ABD] dark:hover:text-[#85B4FB] cursor-pointer'
              }`}
              aria-label={
                isMeaningOnly
                  ? 'Sade görünümde kelime ve anlam birlikte açık'
                  : isCombinedView
                  ? 'Alt alta görünümde tüm bilgiler açık'
                  : flipped
                  ? 'Kartın ön yüzünü göster'
                  : 'Kartı çevir ve anlamını göster'
              }
              title={
                isMeaningOnly
                  ? 'Sade görünümde kelime ve anlam birlikte açık'
                  : isCombinedView
                  ? 'Alt alta görünümde tüm bilgiler açık'
                  : 'Çevir (Boşluk)'
              }
            >
              <Repeat2 className="w-4 h-4 sm:w-5 sm:h-5" aria-hidden="true" />
              <span className="leading-none">Çevir</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (isMeaningOnly) {
                  playSpeech('term', activeEntry.term);
                } else if (isCombinedView) {
                  playCombinedListen(activeEntry);
                } else if (flipped) {
                  playSpeech('example', activeEntry.exampleEn);
                } else {
                  playSpeech('term', activeEntry.term);
                }
              }}
              className={`inline-flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 min-h-[54px] min-w-[48px] sm:min-w-[52px] px-1.5 sm:px-3.5 rounded-xl border text-[10px] sm:text-sm font-medium transition-colors cursor-pointer shrink-0 ${
                speakingTarget !== null
                  ? 'border-[#4F8FF7] dark:border-[#74A8FA] bg-[#EEF4FE] dark:bg-[#15253E] text-[#357ABD] dark:text-[#85B4FB]'
                  : 'border-[#D4DBE3] dark:border-[#2C3947] bg-white dark:bg-[#161D26] text-[#14181F] dark:text-[#EDF1F7] hover:border-[#4F8FF7] hover:text-[#357ABD] dark:hover:text-[#85B4FB]'
              }`}
              aria-label={
                isMeaningOnly
                  ? 'Telaffuzu dinle (A)'
                  : isCombinedView
                  ? 'Kelimeyi ve örnek cümleyi dinle (A)'
                  : flipped
                  ? 'Örnek cümleyi dinle (A)'
                  : 'Telaffuzu dinle (A)'
              }
              title={
                isMeaningOnly
                  ? 'Dinle (A)'
                  : isCombinedView
                  ? 'Kelimeyi ve örnek cümleyi dinle (A)'
                  : flipped
                  ? 'Örnek cümleyi dinle (A)'
                  : 'Dinle (A)'
              }
            >
              <Volume2
                className={`w-4 h-4 sm:w-5 sm:h-5 ${speakingTarget !== null ? 'animate-speaker-vibe' : ''}`}
                aria-hidden="true"
              />
              <span className="leading-none">Dinle</span>
            </button>
          </div>

          {/* Undo Bar */}
          {lastAction && (
            <div
              role="status"
              className="flex items-center justify-between gap-3 px-3 py-2 rounded-xl bg-white dark:bg-[#161D26] border border-[#E4E7EC] dark:border-[#242F3D] text-xs shrink-0"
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
      <section className="grid grid-cols-3 gap-1.5 sm:gap-2.5 shrink-0">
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
