import React, { useMemo, useState } from 'react';
import { ArrowRight, Check, RotateCcw, Volume2, X } from 'lucide-react';
import { buildClozeSentence, CEFR_LEVELS, ENTRY_TYPES, ENTRY_TYPE_LABELS } from '../data/curriculum';
import { speakEnglish } from '../lib/speech';
import { AppSettings, CEFRLevel, EntryType, QuizMode, ReviewRating, VocabEntry } from '../types';

interface QuizViewProps {
  entries: VocabEntry[];
  settings: AppSettings;
  onRateCard: (entryId: string, rating: ReviewRating) => void;
  distractorPool?: VocabEntry[];
  hideFilters?: boolean;
  title?: string;
  subtitle?: string;
  onClose?: () => void;
}

interface Question {
  entry: VocabEntry;
  options: VocabEntry[];
  cloze?: { before: string; blank: string; after: string };
}

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

const QUIZ_MODES: { id: QuizMode; label: string; desc: string }[] = [
  { id: 'mcq-en-tr', label: 'İngilizce → Türkçe', desc: 'Doğru Türkçe karşılığı seç' },
  { id: 'mcq-tr-en', label: 'Türkçe → İngilizce', desc: 'Doğru İngilizce ifadeyi bul' },
  { id: 'cloze', label: 'Boşluk Doldurma', desc: 'Gerçek örnek cümlede tamamla' },
  { id: 'match', label: 'Eşleştirme', desc: '6 İngilizce–Türkçe çifti eşleştir' },
];

export const QuizView: React.FC<QuizViewProps> = ({
  entries,
  settings,
  onRateCard,
  distractorPool,
  hideFilters = false,
  title,
  subtitle,
  onClose,
}) => {
  const [mode, setMode] = useState<QuizMode>('mcq-en-tr');
  const [levelFilter, setLevelFilter] = useState<CEFRLevel | 'all'>('all');
  const [typeFilter, setTypeFilter] = useState<EntryType | 'all'>('all');
  const [questionLimit, setQuestionLimit] = useState<number | 'all'>(hideFilters ? 'all' : 8);
  const [roundSeed, setRoundSeed] = useState(0);
  const [started, setStarted] = useState(false);

  // MCQ / Cloze state
  const [qIndex, setQIndex] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [score, setScore] = useState(0);
  const [missed, setMissed] = useState<VocabEntry[]>([]);

  // Matching game state
  const [matchSelectedEn, setMatchSelectedEn] = useState<string | null>(null);
  const [matchSelectedTr, setMatchSelectedTr] = useState<string | null>(null);
  const [matchedIds, setMatchedIds] = useState<string[]>([]);
  const [matchWrongPair, setMatchWrongPair] = useState<[string, string] | null>(null);
  const [matchMoves, setMatchMoves] = useState(0);

  const pool = useMemo(() => {
    if (hideFilters) return entries;
    const base = entries.filter((e) => {
      if (levelFilter !== 'all' && e.level !== levelFilter) return false;
      if (typeFilter !== 'all' && e.type !== typeFilter) return false;
      return true;
    });
    return base.length >= 4 ? base : entries;
  }, [entries, hideFilters, levelFilter, typeFilter]);

  const optionSource = useMemo(
    () => (distractorPool && distractorPool.length >= 4 ? distractorPool : entries),
    [distractorPool, entries]
  );

  const clozeEligibleCount = useMemo(
    () => pool.filter((e) => buildClozeSentence(e) !== null).length,
    [pool]
  );

  const questions: Question[] = useMemo(() => {
    if (mode === 'match') return [];
    const candidatePool =
      mode === 'cloze'
        ? pool.filter((e) => buildClozeSentence(e) !== null)
        : pool;
    const activePool = hideFilters
      ? candidatePool
      : candidatePool.length >= 4
      ? candidatePool
      : entries.filter((e) => buildClozeSentence(e) !== null);
    if (activePool.length === 0) return [];
    const limit = questionLimit === 'all' ? activePool.length : Math.min(questionLimit, activePool.length);
    const chosen = shuffle(activePool).slice(0, limit);

    return chosen.map((entry) => {
      // Prefer distractors from the list first when list has enough items, then fall back to full corpus
      const fromList = hideFilters ? shuffle(entries.filter((o) => o.id !== entry.id)) : [];
      const distractors: VocabEntry[] = [];
      for (const candidate of fromList) {
        if (distractors.length >= 3) break;
        distractors.push(candidate);
      }
      if (distractors.length < 3) {
        const sameType = shuffle(
          optionSource.filter(
            (other) =>
              other.id !== entry.id &&
              other.type === entry.type &&
              !distractors.some((d) => d.id === other.id)
          )
        );
        for (const candidate of sameType) {
          if (distractors.length >= 3) break;
          distractors.push(candidate);
        }
      }
      if (distractors.length < 3) {
        const extra = shuffle(
          optionSource.filter(
            (o) => o.id !== entry.id && !distractors.some((d) => d.id === o.id)
          )
        );
        for (const candidate of extra) {
          if (distractors.length >= 3) break;
          distractors.push(candidate);
        }
      }
      return {
        entry,
        options: shuffle([entry, ...distractors]),
        cloze: mode === 'cloze' ? buildClozeSentence(entry) || undefined : undefined,
      };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pool, mode, roundSeed, entries, optionSource, hideFilters, questionLimit]);

  const matchSet = useMemo(() => {
    if (mode !== 'match') return { en: [] as VocabEntry[], tr: [] as VocabEntry[] };
    const picked = shuffle(pool).slice(0, Math.min(6, pool.length));
    return { en: shuffle(picked), tr: shuffle(picked) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pool, mode, roundSeed]);

  const resetRun = (nextMode?: QuizMode) => {
    if (nextMode) setMode(nextMode);
    setQIndex(0);
    setSelectedId(null);
    setScore(0);
    setMissed([]);
    setMatchSelectedEn(null);
    setMatchSelectedTr(null);
    setMatchedIds([]);
    setMatchWrongPair(null);
    setMatchMoves(0);
    setRoundSeed((s) => s + 1);
    setStarted(true);
  };

  const handleMcqChoice = (optionId: string) => {
    if (selectedId !== null) return;
    const current = questions[qIndex];
    if (!current) return;
    setSelectedId(optionId);
    const isCorrect = optionId === current.entry.id;
    if (isCorrect) {
      setScore((s) => s + 1);
      if (settings.quizUpdatesSrs) onRateCard(current.entry.id, 3);
    } else {
      setMissed((m) => [...m, current.entry]);
      if (settings.quizUpdatesSrs) onRateCard(current.entry.id, 1);
    }
    speakEnglish(current.entry.term, {
      accent: settings.accent,
      rate: settings.speechRate,
      gender: settings.voiceGender,
      voiceURI: settings.voiceURI,
    });
  };

  const checkMatch = (enId: string, trId: string) => {
    setMatchMoves((m) => m + 1);
    if (enId === trId) {
      setMatchedIds((prev) => [...prev, enId]);
      setMatchSelectedEn(null);
      setMatchSelectedTr(null);
      setMatchWrongPair(null);
      const entry = matchSet.en.find((e) => e.id === enId);
      if (entry) {
        speakEnglish(entry.term, {
          accent: settings.accent,
          rate: settings.speechRate,
          gender: settings.voiceGender,
          voiceURI: settings.voiceURI,
        });
      }
      if (settings.quizUpdatesSrs) onRateCard(enId, 3);
    } else {
      setMatchWrongPair([enId, trId]);
      if (settings.quizUpdatesSrs) onRateCard(enId, 1);
      window.setTimeout(() => {
        setMatchWrongPair(null);
        setMatchSelectedEn(null);
        setMatchSelectedTr(null);
      }, 450);
    }
  };

  const handleSelectEn = (id: string) => {
    if (matchedIds.includes(id) || matchWrongPair) return;
    setMatchSelectedEn(id);
    if (matchSelectedTr) checkMatch(id, matchSelectedTr);
  };

  const handleSelectTr = (id: string) => {
    if (matchedIds.includes(id) || matchWrongPair) return;
    setMatchSelectedTr(id);
    if (matchSelectedEn) checkMatch(matchSelectedEn, id);
  };

  // Setup screen
  if (!started) {
    const canStartMode =
      mode === 'cloze'
        ? clozeEligibleCount > 0
        : mode === 'match'
        ? pool.length >= 2
        : pool.length >= 1;

    return (
      <div className="space-y-6 animate-fade-in">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl sm:text-3xl font-semibold text-[#14181F] dark:text-[#EDF1F7]">
              {title || 'Alıştırma ve quiz'}
            </h1>
            <p className="text-sm text-[#526071] dark:text-[#94A3B8] mt-1">
              {subtitle || 'Farklı alıştırma türleriyle kelime, deyim ve eşdizim bilgini çevrimdışı test et.'}
            </p>
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[#526071] dark:text-[#94A3B8] hover:bg-[#EEF2F6] dark:hover:bg-[#1E2733] cursor-pointer shrink-0"
              aria-label="Quizi kapat"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          {QUIZ_MODES.map((qm) => {
            const disabled =
              (qm.id === 'cloze' && hideFilters && clozeEligibleCount === 0) ||
              (qm.id === 'match' && pool.length < 2);
            return (
              <button
                key={qm.id}
                type="button"
                disabled={disabled}
                onClick={() => setMode(qm.id)}
                className={`text-left p-5 rounded-xl border transition-colors ${
                  disabled
                    ? 'opacity-45 cursor-not-allowed border-[#E4E7EC] dark:border-[#242F3D] bg-white dark:bg-[#161D26]'
                    : mode === qm.id
                    ? 'border-[#4F8FF7] dark:border-[#74A8FA] bg-[#F1F6FE] dark:bg-[#14233B] cursor-pointer'
                    : 'border-[#E4E7EC] dark:border-[#242F3D] bg-white dark:bg-[#161D26] hover:border-[#B9C5D1] dark:hover:border-[#364454] cursor-pointer'
                }`}
              >
                <p className="text-base font-semibold text-[#14181F] dark:text-[#EDF1F7]">{qm.label}</p>
                <p className="text-xs text-[#526071] dark:text-[#94A3B8] mt-1">
                  {qm.id === 'cloze' && hideFilters
                    ? clozeEligibleCount > 0
                      ? `${clozeEligibleCount} uygun örnek cümle`
                      : 'Bu listede uygun örnek cümle yok'
                    : qm.id === 'match' && pool.length < 2
                    ? 'En az 2 kart gerekli'
                    : qm.desc}
                </p>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          {!hideFilters ? (
            <>
              <div className="flex items-center gap-1 p-1 rounded-lg bg-[#EBEEF2] dark:bg-[#19212C] overflow-x-auto no-scrollbar max-w-full">
                <button
                  type="button"
                  onClick={() => setLevelFilter('all')}
                  className={`min-h-[34px] px-3 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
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
                    className={`min-h-[34px] px-3 font-mono text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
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
                aria-label="Quiz içerik türü"
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value as EntryType | 'all')}
                className="min-h-[42px] px-3 py-1.5 text-xs font-medium rounded-lg border border-[#D4DBE3] dark:border-[#2A3644] bg-white dark:bg-[#161D26] text-[#14181F] dark:text-[#EDF1F7]"
              >
                <option value="all">Tüm türler</option>
                {ENTRY_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {ENTRY_TYPE_LABELS[t]}
                  </option>
                ))}
              </select>
            </>
          ) : (
            mode !== 'match' && (
              <div className="flex items-center gap-1 p-1 rounded-lg bg-[#EBEEF2] dark:bg-[#19212C]">
                {(
                  [
                    { id: 8 as const, label: '8 soru' },
                    { id: 15 as const, label: '15 soru' },
                    { id: 'all' as const, label: `Tümü (${mode === 'cloze' ? clozeEligibleCount : pool.length})` },
                  ] as const
                ).map((opt) => (
                  <button
                    key={String(opt.id)}
                    type="button"
                    onClick={() => setQuestionLimit(opt.id)}
                    className={`min-h-[34px] px-3 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                      questionLimit === opt.id
                        ? 'bg-white dark:bg-[#273241] text-[#14181F] dark:text-[#EDF1F7] shadow-sm'
                        : 'text-[#526071] dark:text-[#94A3B8]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )
          )}

          <button
            type="button"
            disabled={!canStartMode}
            onClick={() => resetRun()}
            className="inline-flex items-center gap-2 min-h-[44px] px-6 py-2.5 rounded-lg bg-[#4F8FF7] text-white text-sm font-semibold hover:bg-[#3674DE] disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer sm:ml-auto"
          >
            Başla
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  }

  // Matching mode active
  if (mode === 'match') {
    const finishedMatch = matchSet.en.length > 0 && matchedIds.length === matchSet.en.length;
    return (
      <div className="space-y-6 animate-fade-in max-w-3xl mx-auto">
        <div className="flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => setStarted(false)}
            className="text-xs font-medium text-[#526071] dark:text-[#94A3B8] hover:text-[#14181F] dark:hover:text-[#EDF1F7] cursor-pointer"
          >
            ← Quiz seçimine dön
          </button>
          <span className="font-mono text-xs tabular-nums text-[#526071] dark:text-[#94A3B8]">
            {matchedIds.length}/{matchSet.en.length} eşleşti · {matchMoves} hamle
          </span>
        </div>

        {finishedMatch ? (
          <div className="text-center py-14 px-6 rounded-2xl bg-white dark:bg-[#161D26] border border-[#E4E7EC] dark:border-[#242F3D] space-y-4">
            <h2 className="text-2xl font-semibold text-[#14181F] dark:text-[#EDF1F7]">
              Tüm çiftler eşleştirildi
            </h2>
            <p className="text-sm text-[#526071] dark:text-[#94A3B8]">
              <strong className="font-mono tabular-nums text-[#14181F] dark:text-[#EDF1F7]">{matchSet.en.length}</strong> çifti toplam{' '}
              <strong className="font-mono tabular-nums text-[#14181F] dark:text-[#EDF1F7]">{matchMoves}</strong> hamlede tamamladın.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => resetRun('match')}
                className="inline-flex items-center gap-2 min-h-[42px] px-5 py-2 rounded-lg bg-[#4F8FF7] text-white text-sm font-semibold hover:bg-[#3674DE] cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                Yeni Tur
              </button>
              <button
                type="button"
                onClick={() => setStarted(false)}
                className="min-h-[42px] px-4 py-2 rounded-lg border border-[#D4DBE3] dark:border-[#2C3947] text-sm font-medium text-[#14181F] dark:text-[#EDF1F7] cursor-pointer"
              >
                Mod Değiştir
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:gap-4">
            <div className="space-y-2.5">
              <p className="text-xs font-medium text-[#64748B] dark:text-[#8E9CAD] pb-1">İngilizce</p>
              {matchSet.en.map((e) => {
                const isMatched = matchedIds.includes(e.id);
                const isSelected = matchSelectedEn === e.id;
                const isWrong = matchWrongPair?.[0] === e.id;
                return (
                  <button
                    key={e.id}
                    type="button"
                    disabled={isMatched}
                    onClick={() => handleSelectEn(e.id)}
                    className={`w-full min-h-[56px] px-3.5 py-2.5 text-left rounded-xl border text-sm font-medium transition-colors ${
                      isMatched
                        ? 'opacity-40 border-[#B5DAC6] dark:border-[#1E4A35] bg-[#ECFDF5] dark:bg-[#0F291E] text-[#065F46] dark:text-[#6EE7B7] cursor-default'
                        : isWrong
                          ? 'border-[#B91C1C] bg-[#FEF2F2] dark:bg-[#2A1414] text-[#991B1B] dark:text-[#FCA5A5]'
                          : isSelected
                            ? 'border-[#4F8FF7] dark:border-[#74A8FA] bg-[#EEF4FE] dark:bg-[#15253E] text-[#3674DE] dark:text-[#9AC2FC] cursor-pointer'
                            : 'border-[#E4E7EC] dark:border-[#242F3D] bg-white dark:bg-[#161D26] text-[#14181F] dark:text-[#EDF1F7] hover:border-[#9FBFF5] cursor-pointer'
                    }`}
                  >
                    <span className="font-editorial">{e.term}</span>
                  </button>
                );
              })}
            </div>

            <div className="space-y-2.5">
              <p className="text-xs font-medium text-[#64748B] dark:text-[#8E9CAD] pb-1">Türkçe</p>
              {matchSet.tr.map((e) => {
                const isMatched = matchedIds.includes(e.id);
                const isSelected = matchSelectedTr === e.id;
                const isWrong = matchWrongPair?.[1] === e.id;
                return (
                  <button
                    key={e.id}
                    type="button"
                    disabled={isMatched}
                    onClick={() => handleSelectTr(e.id)}
                    className={`w-full min-h-[56px] px-3.5 py-2.5 text-left rounded-xl border text-sm transition-colors ${
                      isMatched
                        ? 'opacity-40 border-[#B5DAC6] dark:border-[#1E4A35] bg-[#ECFDF5] dark:bg-[#0F291E] text-[#065F46] dark:text-[#6EE7B7] cursor-default'
                        : isWrong
                          ? 'border-[#B91C1C] bg-[#FEF2F2] dark:bg-[#2A1414] text-[#991B1B] dark:text-[#FCA5A5]'
                          : isSelected
                            ? 'border-[#4F8FF7] dark:border-[#74A8FA] bg-[#EEF4FE] dark:bg-[#15253E] text-[#3674DE] dark:text-[#9AC2FC] cursor-pointer'
                            : 'border-[#E4E7EC] dark:border-[#242F3D] bg-white dark:bg-[#161D26] text-[#394654] dark:text-[#C5D0DC] hover:border-[#9FBFF5] cursor-pointer'
                    }`}
                  >
                    {e.trMeaning}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    );
  }

  // MCQ / Cloze completed
  if (qIndex >= questions.length) {
    const pct = questions.length > 0 ? Math.round((score / questions.length) * 100) : 0;
    return (
      <div className="max-w-2xl mx-auto space-y-6 animate-fade-in">
        <div className="text-center py-10 px-6 rounded-2xl bg-white dark:bg-[#161D26] border border-[#E4E7EC] dark:border-[#242F3D] space-y-3">
          <p className="text-xs font-medium text-[#526071] dark:text-[#94A3B8]">Sonuç</p>
          <h2 className="text-4xl font-mono font-semibold tabular-nums text-[#14181F] dark:text-[#EDF1F7]">
            {score} / {questions.length}
          </h2>
          <p className="text-sm text-[#526071] dark:text-[#94A3B8]">
            Doğruluk oranı: <strong className="font-mono tabular-nums text-[#14181F] dark:text-[#EDF1F7]">%{pct}</strong>
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-3">
            <button
              type="button"
              onClick={() => resetRun()}
              className="inline-flex items-center gap-2 min-h-[42px] px-5 py-2 rounded-lg bg-[#4F8FF7] text-white text-sm font-semibold hover:bg-[#3674DE] cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              Yeni Tur
            </button>
            <button
              type="button"
              onClick={() => setStarted(false)}
              className="min-h-[42px] px-4 py-2 rounded-lg border border-[#D4DBE3] dark:border-[#2C3947] text-sm font-medium text-[#14181F] dark:text-[#EDF1F7] cursor-pointer"
            >
              Quiz Seçimine Dön
            </button>
          </div>
        </div>

        {missed.length > 0 && (
          <div className="space-y-3">
            <h3 className="text-base font-semibold text-[#14181F] dark:text-[#EDF1F7]">
              Gözden geçirilecekler
            </h3>
            <div className="rounded-xl bg-white dark:bg-[#161D26] border border-[#E4E7EC] dark:border-[#242F3D] divide-y divide-[#EBEEF2] dark:divide-[#222C38]">
              {missed.map((e) => (
                <div key={e.id} className="px-4 py-3 flex items-baseline justify-between gap-4">
                  <div>
                    <span className="font-editorial font-semibold text-[#14181F] dark:text-[#EDF1F7]">
                      {e.term}
                    </span>
                    <span className="text-sm text-[#3674DE] dark:text-[#85B4FB] ml-2">
                      {e.trMeaning}
                    </span>
                  </div>
                  <span className="font-mono text-xs text-[#64748B] dark:text-[#8E9CAD]">{e.level}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  // Active MCQ / Cloze question
  const current = questions[qIndex];
  const answered = selectedId !== null;
  const isRight = selectedId === current.entry.id;

  return (
    <div className="max-w-2xl mx-auto space-y-6 animate-fade-in">
      <div className="flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={() => setStarted(false)}
          className="text-xs font-medium text-[#526071] dark:text-[#94A3B8] hover:text-[#14181F] dark:hover:text-[#EDF1F7] cursor-pointer"
        >
          ← Quiz seçimine dön
        </button>
        <span className="font-mono text-xs tabular-nums text-[#526071] dark:text-[#94A3B8]">
          Soru {qIndex + 1}/{questions.length} · Doğru: {score}
        </span>
      </div>

      <div className="p-6 sm:p-8 rounded-2xl bg-white dark:bg-[#161D26] border border-[#E4E7EC] dark:border-[#242F3D] space-y-6">
        <div className="flex items-center justify-between gap-3">
          <span className="text-xs text-[#526071] dark:text-[#94A3B8]">
            {current.entry.level} <span aria-hidden="true">·</span> {ENTRY_TYPE_LABELS[current.entry.type]}{' '}
            <span aria-hidden="true">·</span> {current.entry.topic}
          </span>
          {mode === 'mcq-en-tr' && (
            <button
              type="button"
              onClick={() =>
                speakEnglish(current.entry.term, {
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
          )}
        </div>

        {mode === 'cloze' && current.cloze ? (
          <div className="space-y-3">
            <p className="text-xl sm:text-2xl leading-relaxed font-editorial text-[#14181F] dark:text-[#EDF1F7]">
              {current.cloze.before}
              <span className="inline-block px-2 mx-0.5 rounded border-b-2 border-[#4F8FF7] dark:border-[#74A8FA] text-[#3674DE] dark:text-[#85B4FB]">
                {answered ? current.cloze.blank : '_______'}
              </span>
              {current.cloze.after}
            </p>
            <p className="text-xs text-[#526071] dark:text-[#94A3B8]">
              Türkçe anlam: {current.entry.exampleTr}
            </p>
          </div>
        ) : (
          <div className="space-y-2 py-2">
            <h2 className="text-3xl font-semibold text-[#14181F] dark:text-[#EDF1F7]">
              {mode === 'mcq-tr-en' ? current.entry.trMeaning : current.entry.term}
            </h2>
            {mode === 'mcq-en-tr' && current.entry.ipa && (
              <p className="font-mono text-xs text-[#64748B] dark:text-[#8E9CAD]">{current.entry.ipa}</p>
            )}
          </div>
        )}

        <div className="space-y-2.5">
          {current.options.map((opt) => {
            const isCorrectOpt = opt.id === current.entry.id;
            const isPicked = selectedId === opt.id;
            let btnClass =
              'border-[#E4E7EC] dark:border-[#242F3D] bg-white dark:bg-[#121820] text-[#14181F] dark:text-[#EDF1F7] hover:border-[#4F8FF7] dark:hover:border-[#74A8FA]';

            if (answered) {
              if (isCorrectOpt) {
                btnClass =
                  'border-[#059669] bg-[#ECFDF5] dark:bg-[#0F291E] text-[#065F46] dark:text-[#6EE7B7]';
              } else if (isPicked && !isCorrectOpt) {
                btnClass =
                  'border-[#B91C1C] bg-[#FEF2F2] dark:bg-[#2A1414] text-[#991B1B] dark:text-[#FCA5A5]';
              } else {
                btnClass = 'border-[#E4E7EC] dark:border-[#242F3D] opacity-50 text-[#526071] dark:text-[#8E9CAD]';
              }
            }

            return (
              <button
                key={opt.id}
                type="button"
                disabled={answered}
                onClick={() => handleMcqChoice(opt.id)}
                className={`w-full min-h-[50px] px-4 py-3 rounded-xl border text-left text-sm font-medium flex items-center justify-between gap-3 transition-colors ${
                  answered ? 'cursor-default' : 'cursor-pointer'
                } ${btnClass}`}
              >
                <span className={mode === 'mcq-en-tr' ? '' : 'font-editorial text-base'}>
                  {mode === 'mcq-en-tr' ? opt.trMeaning : opt.term}
                </span>
                {answered && isCorrectOpt && (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold shrink-0">
                    <Check className="w-4 h-4" /> Doğru
                  </span>
                )}
                {answered && isPicked && !isCorrectOpt && (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold shrink-0">
                    <X className="w-4 h-4" /> Yanlış
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {answered && (
          <div className="pt-4 border-t border-[#EBEEF2] dark:border-[#222C38] space-y-3">
            <p className="text-xs leading-relaxed text-[#4A5968] dark:text-[#9AA8B8]">
              <strong className={isRight ? 'text-[#065F46] dark:text-[#6EE7B7]' : 'text-[#991B1B] dark:text-[#FCA5A5]'}>
                {isRight ? 'Doğru yanıt.' : 'Yanlış yanıt.'}
              </strong>{' '}
              “{current.entry.exampleEn}” — {current.entry.exampleTr}
            </p>
            <button
              type="button"
              onClick={() => {
                setSelectedId(null);
                setQIndex((i) => i + 1);
              }}
              className="inline-flex items-center justify-center gap-2 w-full sm:w-auto min-h-[44px] px-6 py-2 rounded-lg bg-[#4F8FF7] text-white text-sm font-semibold hover:bg-[#3674DE] cursor-pointer"
            >
              {qIndex + 1 === questions.length ? 'Sonucu Gör' : 'Sonraki Soru'}
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
