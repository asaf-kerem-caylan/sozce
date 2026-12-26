import React from 'react';
import { ArrowRight, Bookmark, Volume2 } from 'lucide-react';
import {
  CEFR_LEVELS,
  CEFR_META,
  ENTRY_TYPES,
  ENTRY_TYPE_LABELS,
  getDailySpotlight,
} from '../data/curriculum';
import { speakEnglish } from '../lib/speech';
import { calculateStreak, getTodayKey, isDue } from '../lib/srs';
import {
  AppSettings,
  CardProgress,
  CEFRLevel,
  DailyActivity,
  EntryType,
  StudyDeckMode,
  VocabEntry,
} from '../types';
import { PWAInstallButton } from './PWAInstallButton';

interface TodayViewProps {
  entries: VocabEntry[];
  progress: Record<string, CardProgress>;
  activity: Record<string, DailyActivity>;
  settings: AppSettings;
  onStartStudy: (opts: { mode?: StudyDeckMode; level?: CEFRLevel | 'all'; type?: EntryType | 'all' }) => void;
  onBrowseType: (type: EntryType) => void;
  onToggleFavorite: (id: string) => void;
  onOpenQuiz: () => void;
  onOpenSavedView: (tab: 'saved' | 'viewed') => void;
}

export const TodayView: React.FC<TodayViewProps> = ({
  entries,
  progress,
  activity,
  settings,
  onStartStudy,
  onBrowseType,
  onToggleFavorite,
  onOpenQuiz,
  onOpenSavedView,
}) => {
  const now = Date.now();
  const todayKey = getTodayKey();
  const todayStats = activity[todayKey] || { date: todayKey, reviewed: 0, correct: 0, newLearned: 0 };
  const streak = calculateStreak(activity);

  const dueCount = entries.filter((e) => isDue(progress[e.id], now)).length;
  const newCount = entries.filter((e) => !progress[e.id] || progress[e.id].status === 'new').length;
  const masteredCount = entries.filter((e) => progress[e.id]?.status === 'mastered').length;
  const favoriteCount = entries.filter((e) => progress[e.id]?.favorite).length;
  const viewedCount = entries.filter((e) => progress[e.id]?.viewed).length;

  const goalPct = Math.min(100, Math.round((todayStats.reviewed / Math.max(1, settings.dailyGoal)) * 100));
  const ringRadius = 38;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - goalPct / 100);

  const spotlight = getDailySpotlight(entries);
  const spotlightFav = !!progress[spotlight.id]?.favorite;

  return (
    <div className="space-y-10 animate-fade-in">
      {/* Hero Section */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch pt-2">
        <div className="lg:col-span-7 flex flex-col justify-between gap-6 py-2">
          <div className="space-y-3">
            <p className="text-xs font-medium text-[#526071] dark:text-[#94A3B8]">
              A1’den C2’ye yerel öncelikli çalışma defteri
            </p>
            <h1 className="text-[clamp(2rem,4vw,3.25rem)] leading-[1.08] font-semibold tracking-tight text-[#14181F] dark:text-[#EDF1F7]">
              Her gün birkaç dakika, kalıcı İngilizce.
            </h1>
            <p className="text-[15px] leading-relaxed text-[#4A5968] dark:text-[#9AA8B8] max-w-xl">
              {dueCount > 0 ? (
                <>
                  Bugün tekrar zamanı gelmiş <strong className="font-semibold text-[#14181F] dark:text-[#EDF1F7] tabular-nums">{dueCount}</strong> kartın ve keşfetmeye hazır{' '}
                  <strong className="font-semibold text-[#14181F] dark:text-[#EDF1F7] tabular-nums">{newCount}</strong> yeni kaydın var.
                </>
              ) : (
                <>
                  Tekrar bekleyen kartın yok. Kütüphanedeki{' '}
                  <strong className="font-semibold text-[#14181F] dark:text-[#EDF1F7] tabular-nums">{newCount}</strong> yeni kelime, deyim veya eşdizimden birkaçıyla devam edebilirsin.
                </>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onStartStudy({ mode: dueCount > 0 ? 'due' : 'new', level: 'all', type: 'all' })}
              className="inline-flex items-center justify-center gap-2 min-h-[46px] px-6 py-2.5 rounded-lg bg-[#0F5C6E] text-white text-sm font-semibold hover:bg-[#0B4654] dark:bg-[#2F8FA4] dark:hover:bg-[#3FA3B8] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>{dueCount > 0 ? `Tekrarlara Başla (${dueCount})` : 'Yeni Kart Çalış'}</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={onOpenQuiz}
              className="inline-flex items-center justify-center gap-2 min-h-[46px] px-5 py-2.5 rounded-lg border border-[#D4DBE3] dark:border-[#2C3947] bg-white dark:bg-[#161D26] text-sm font-medium text-[#14181F] dark:text-[#EDF1F7] hover:border-[#0F5C6E] dark:hover:border-[#56B4C8] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Hızlı Quiz
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-4 border-t border-[#E4E7EC] dark:border-[#232D3B] text-sm">
            <div className="flex items-baseline gap-1.5">
              <span className="font-mono font-medium tabular-nums text-[#14181F] dark:text-[#EDF1F7]">
                {entries.length}
              </span>
              <span className="text-xs text-[#526071] dark:text-[#94A3B8]">toplam kayıt</span>
            </div>
            <div className="flex items-baseline gap-1.5">
              <span className="font-mono font-medium tabular-nums text-[#14181F] dark:text-[#EDF1F7]">
                {masteredCount}
              </span>
              <span className="text-xs text-[#526071] dark:text-[#94A3B8]">ustalaşıldı</span>
            </div>
            <div className="flex items-baseline gap-1.5">
              <span className="font-mono font-medium tabular-nums text-[#14181F] dark:text-[#EDF1F7]">
                {streak} gün
              </span>
              <span className="text-xs text-[#526071] dark:text-[#94A3B8]">seri</span>
            </div>
            <button
              type="button"
              onClick={() => onOpenSavedView('saved')}
              className="flex items-baseline gap-1.5 hover:text-[#0F5C6E] dark:hover:text-[#66C2D6] transition-colors cursor-pointer"
            >
              <span className="font-mono font-medium tabular-nums text-[#14181F] dark:text-[#EDF1F7]">
                {favoriteCount}
              </span>
              <span className="text-xs text-[#526071] dark:text-[#94A3B8] underline decoration-[#CBD5E1] dark:decoration-[#334155] underline-offset-4">
                kaydedilen
              </span>
            </button>
            <button
              type="button"
              onClick={() => onOpenSavedView('viewed')}
              className="flex items-baseline gap-1.5 hover:text-[#0F5C6E] dark:hover:text-[#66C2D6] transition-colors cursor-pointer"
            >
              <span className="font-mono font-medium tabular-nums text-[#14181F] dark:text-[#EDF1F7]">
                {viewedCount}
              </span>
              <span className="text-xs text-[#526071] dark:text-[#94A3B8] underline decoration-[#CBD5E1] dark:decoration-[#334155] underline-offset-4">
                görülen
              </span>
            </button>
          </div>
        </div>

        {/* Daily Goal & Spotlight Column */}
        <div className="lg:col-span-5 flex flex-col gap-5">
          {/* Goal Progress Surface */}
          <div className="flex items-center gap-5 p-5 rounded-xl bg-white dark:bg-[#161D26] border border-[#E4E7EC] dark:border-[#242F3D]">
            <div className="relative w-24 h-24 shrink-0">
              <svg viewBox="0 0 96 96" className="w-24 h-24 -rotate-90" aria-hidden="true">
                <circle
                  cx="48"
                  cy="48"
                  r={ringRadius}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="6"
                  className="text-[#E8EDF2] dark:text-[#24303E]"
                />
                <circle
                  cx="48"
                  cy="48"
                  r={ringRadius}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="6"
                  strokeLinecap="round"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={ringOffset}
                  className="text-[#0F5C6E] dark:text-[#4BB2C7] transition-[stroke-dashoffset] duration-300"
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="font-mono text-lg font-medium tabular-nums text-[#14181F] dark:text-[#EDF1F7]">
                  {goalPct}%
                </span>
              </div>
            </div>

            <div className="space-y-1 min-w-0">
              <p className="text-xs font-medium text-[#526071] dark:text-[#94A3B8]">Günlük hedef</p>
              <p className="text-2xl font-semibold tabular-nums font-mono text-[#14181F] dark:text-[#EDF1F7]">
                {todayStats.reviewed} / {settings.dailyGoal}
              </p>
              <p className="text-xs text-[#526071] dark:text-[#94A3B8]">
                {todayStats.reviewed >= settings.dailyGoal
                  ? 'Bugünkü hedef tamamlandı.'
                  : `${settings.dailyGoal - todayStats.reviewed} kart daha çalışarak günü tamamla.`}
              </p>
            </div>
          </div>

          {/* Daily Editorial Spotlight */}
          <div className="flex-1 flex flex-col justify-between p-5 rounded-xl bg-white dark:bg-[#161D26] border border-[#E4E7EC] dark:border-[#242F3D]">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-[#526071] dark:text-[#94A3B8]">
                  Günün seçkisi <span aria-hidden="true">·</span> {spotlight.level}{' '}
                  <span aria-hidden="true">·</span> {ENTRY_TYPE_LABELS[spotlight.type]}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() =>
                      speakEnglish(spotlight.term, {
                        accent: settings.accent,
                        rate: settings.speechRate,
                        gender: settings.voiceGender,
                        voiceURI: settings.voiceURI,
                      })
                    }
                    className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[#526071] dark:text-[#94A3B8] hover:bg-[#F1F4F7] dark:hover:bg-[#222C38] hover:text-[#0F5C6E] dark:hover:text-[#56B4C8] transition-colors cursor-pointer"
                    aria-label="Telaffuzu dinle"
                  >
                    <Volume2 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleFavorite(spotlight.id)}
                    className={`min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg transition-colors cursor-pointer ${
                      spotlightFav
                        ? 'text-[#B45309] dark:text-[#FBBF24] bg-[#FEF3C7]/60 dark:bg-[#B45309]/20'
                        : 'text-[#526071] dark:text-[#94A3B8] hover:bg-[#F1F4F7] dark:hover:bg-[#222C38]'
                    }`}
                    aria-label={spotlightFav ? 'Favorilerden çıkar' : 'Favorilere ekle'}
                  >
                    <Bookmark className="w-4 h-4" fill={spotlightFav ? 'currentColor' : 'none'} />
                  </button>
                </div>
              </div>

              <div>
                <h2 className="text-2xl font-semibold text-[#14181F] dark:text-[#EDF1F7]">
                  {spotlight.term}
                </h2>
                {spotlight.ipa && (
                  <p className="mt-0.5 font-mono text-xs text-[#64748B] dark:text-[#8E9CAD]">
                    {spotlight.ipa}
                  </p>
                )}
              </div>

              <p className="text-sm font-medium text-[#0F5C6E] dark:text-[#66C2D6]">
                {spotlight.trMeaning}
              </p>

              <p className="text-xs leading-relaxed text-[#4A5968] dark:text-[#9AA8B8]">
                “{spotlight.exampleEn}”
                <span className="block mt-1 text-[#64748B] dark:text-[#8392A5]">
                  {spotlight.exampleTr}
                </span>
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* PWA Install Prompt Banner (only shown when installable or iOS, and not standalone) */}
      <PWAInstallButton variant="banner" />

      {/* CEFR A1-C2 Map */}
      <section className="space-y-4">
        <div className="flex items-end justify-between gap-4 border-b border-[#E4E7EC] dark:border-[#232D3B] pb-3">
          <div>
            <h2 className="text-xl font-semibold text-[#14181F] dark:text-[#EDF1F7]">
              Seviye haritası (A1–C2)
            </h2>
            <p className="text-xs text-[#526071] dark:text-[#94A3B8] mt-0.5">
              İstediğin seviyeye tıklayarak doğrudan o seviyeden çalışmaya başla.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {CEFR_LEVELS.map((lvl) => {
            const levelEntries = entries.filter((e) => e.level === lvl);
            const total = levelEntries.length;
            const started = levelEntries.filter((e) => progress[e.id] && progress[e.id].status !== 'new').length;
            const levelDue = levelEntries.filter((e) => isDue(progress[e.id], now)).length;
            const pct = total > 0 ? Math.round((started / total) * 100) : 0;

            return (
              <button
                key={lvl}
                type="button"
                onClick={() => onStartStudy({ mode: levelDue > 0 ? 'due' : 'new', level: lvl, type: 'all' })}
                className="group text-left p-5 rounded-xl bg-white dark:bg-[#161D26] border border-[#E4E7EC] dark:border-[#242F3D] hover:border-[#0F5C6E] dark:hover:border-[#56B4C8] transition-colors cursor-pointer"
              >
                <div className="flex items-baseline justify-between gap-2">
                  <div className="flex items-baseline gap-2.5">
                    <span className="font-editorial text-2xl font-semibold text-[#14181F] dark:text-[#EDF1F7]">
                      {lvl}
                    </span>
                    <span className="text-xs font-medium text-[#526071] dark:text-[#94A3B8]">
                      {CEFR_META[lvl].title}
                    </span>
                  </div>
                  <span className="font-mono text-xs tabular-nums text-[#526071] dark:text-[#94A3B8]">
                    {started}/{total}
                  </span>
                </div>

                <p className="mt-1.5 text-xs text-[#64748B] dark:text-[#8E9CAD]">
                  {CEFR_META[lvl].subtitle}
                </p>

                <div className="mt-4 h-1.5 w-full rounded-full bg-[#EBF0F4] dark:bg-[#24303E] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#0F5C6E] dark:bg-[#4BB2C7] transition-[width] duration-300"
                    style={{ width: `${pct}%` }}
                  />
                </div>

                <div className="mt-2.5 flex items-center justify-between text-xs text-[#526071] dark:text-[#94A3B8]">
                  <span>
                    {levelDue > 0 ? `${levelDue} tekrar bekliyor` : started === total && total > 0 ? 'Tümü başlandı' : `${total - started} yeni kart`}
                  </span>
                  <span className="text-[#0F5C6E] dark:text-[#66C2D6] group-hover:translate-x-0.5 transition-transform">
                    Çalış →
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Content Categories */}
      <section className="space-y-4">
        <h2 className="text-xl font-semibold text-[#14181F] dark:text-[#EDF1F7] border-b border-[#E4E7EC] dark:border-[#232D3B] pb-3">
          İçerik türlerine göre keşfet
        </h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {ENTRY_TYPES.map((t) => {
            const count = entries.filter((e) => e.type === t).length;
            return (
              <button
                key={t}
                type="button"
                onClick={() => onBrowseType(t)}
                className="text-left p-4 rounded-xl bg-white dark:bg-[#161D26] border border-[#E4E7EC] dark:border-[#242F3D] hover:border-[#0F5C6E] dark:hover:border-[#56B4C8] transition-colors cursor-pointer"
              >
                <p className="text-sm font-semibold text-[#14181F] dark:text-[#EDF1F7]">
                  {ENTRY_TYPE_LABELS[t]}
                </p>
                <p className="mt-1 font-mono text-xs tabular-nums text-[#526071] dark:text-[#94A3B8]">
                  {count} kayıt
                </p>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
};
