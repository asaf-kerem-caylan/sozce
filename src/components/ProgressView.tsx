import React, { useEffect, useRef, useState } from 'react';
import { Download, Monitor, Moon, Sun, Trash2, Upload, Volume2 } from 'lucide-react';
import { CEFR_LEVELS, CEFR_META, ENTRY_TYPES, ENTRY_TYPE_LABELS } from '../data/curriculum';
import { getEnglishVoices, isSpeechSupported, pickBestVoice, speakEnglish } from '../lib/speech';
import { calculateStreak, getLastNDays } from '../lib/srs';
import {
  buildBackupPayload,
  exportEntriesToCsv,
  triggerFileDownload,
  validateBackup,
} from '../lib/storage';
import {
  AppSettings,
  BackupPayload,
  CardProgress,
  CustomList,
  DailyActivity,
  ListFolder,
  VocabEntry,
} from '../types';
import { PWAInstallButton } from './PWAInstallButton';

interface ProgressViewProps {
  entries: VocabEntry[];
  customEntries: VocabEntry[];
  progress: Record<string, CardProgress>;
  activity: Record<string, DailyActivity>;
  settings: AppSettings;
  listFolders: ListFolder[];
  customLists: CustomList[];
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onImportBackup: (payload: BackupPayload, mode: 'merge' | 'replace') => void;
  onResetProgress: () => void;
}

export const ProgressView: React.FC<ProgressViewProps> = ({
  entries,
  customEntries,
  progress,
  activity,
  settings,
  listFolders,
  customLists,
  onUpdateSettings,
  onImportBackup,
  onResetProgress,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [pendingBackup, setPendingBackup] = useState<BackupPayload | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [availableVoices, setAvailableVoices] = useState<SpeechSynthesisVoice[]>([]);

  useEffect(() => {
    if (!isSpeechSupported()) return;
    const refresh = () => setAvailableVoices(getEnglishVoices());
    refresh();
    window.speechSynthesis.addEventListener('voiceschanged', refresh);
    return () => {
      window.speechSynthesis.removeEventListener('voiceschanged', refresh);
    };
  }, []);

  const activeVoiceInfo = pickBestVoice(settings.accent, settings.voiceGender, settings.voiceURI);

  const last14 = getLastNDays(14);
  const maxDaily = Math.max(settings.dailyGoal, ...last14.map((d) => activity[d.key]?.reviewed || 0), 10);
  const totalReviewed = Object.values(activity).reduce((sum, d) => sum + d.reviewed, 0);
  const totalCorrect = Object.values(activity).reduce((sum, d) => sum + d.correct, 0);
  const overallAccuracy = totalReviewed > 0 ? Math.round((totalCorrect / totalReviewed) * 100) : 0;
  const streak = calculateStreak(activity);
  const masteredTotal = entries.filter((e) => progress[e.id]?.status === 'mastered').length;

  const handleExportJson = () => {
    const payload = buildBackupPayload({
      progress,
      customEntries,
      activity,
      settings,
      listFolders,
      customLists,
    });
    const dateStr = new Date().toISOString().slice(0, 10);
    triggerFileDownload(
      `sozce-yedek-${dateStr}.json`,
      JSON.stringify(payload, null, 2),
      'application/json'
    );
    setFeedback({
      kind: 'ok',
      text: 'İlerlemen, kişisel kartların, klasörlerin ve özel listelerin JSON olarak indirildi.',
    });
  };

  const handleExportCsv = () => {
    const csv = exportEntriesToCsv(entries, progress);
    const dateStr = new Date().toISOString().slice(0, 10);
    triggerFileDownload(`sozce-kartlar-${dateStr}.csv`, csv, 'text/csv;charset=utf-8');
    setFeedback({ kind: 'ok', text: 'Tüm kartlar Anki / Excel uyumlu CSV dosyası olarak indirildi.' });
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = validateBackup(JSON.parse(text));
      if (!parsed) {
        setFeedback({ kind: 'err', text: 'Geçersiz yedek dosyası. Lütfen bir Sözce JSON yedeği seç.' });
      } else {
        setPendingBackup(parsed);
        setFeedback(null);
      }
    } catch {
      setFeedback({ kind: 'err', text: 'Dosya okunamadı. Lütfen geçerli bir JSON dosyası seç.' });
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  return (
    <div className="space-y-10 animate-fade-in">
      <div>
        <h1 className="text-2xl sm:text-3xl font-semibold text-[#14181F] dark:text-[#EDF1F7]">
          İlerleme ve yerel ayarlar
        </h1>
        <p className="text-sm text-[#526071] dark:text-[#94A3B8] mt-1">
          Tüm verilerin tarayıcındaki yerel veritabanında (IndexedDB) saklanır; sunucuya gönderilmez.
        </p>
      </div>

      {/* Summary Metrics Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 rounded-xl bg-white dark:bg-[#161D26] border border-[#E4E7EC] dark:border-[#242F3D]">
          <p className="text-xs text-[#526071] dark:text-[#94A3B8]">Toplam tekrar</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#14181F] dark:text-[#EDF1F7]">
            {totalReviewed}
          </p>
        </div>
        <div className="p-5 rounded-xl bg-white dark:bg-[#161D26] border border-[#E4E7EC] dark:border-[#242F3D]">
          <p className="text-xs text-[#526071] dark:text-[#94A3B8]">Doğruluk</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#14181F] dark:text-[#EDF1F7]">
            %{overallAccuracy}
          </p>
        </div>
        <div className="p-5 rounded-xl bg-white dark:bg-[#161D26] border border-[#E4E7EC] dark:border-[#242F3D]">
          <p className="text-xs text-[#526071] dark:text-[#94A3B8]">Seri</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#14181F] dark:text-[#EDF1F7]">
            {streak} gün
          </p>
        </div>
        <div className="p-5 rounded-xl bg-white dark:bg-[#161D26] border border-[#E4E7EC] dark:border-[#242F3D]">
          <p className="text-xs text-[#526071] dark:text-[#94A3B8]">Ustalaşılan</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#14181F] dark:text-[#EDF1F7]">
            {masteredTotal}/{entries.length}
          </p>
        </div>
      </div>

      {/* 14-Day Activity Chart */}
      <section className="p-6 rounded-xl bg-white dark:bg-[#161D26] border border-[#E4E7EC] dark:border-[#242F3D] space-y-5">
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="text-lg font-semibold text-[#14181F] dark:text-[#EDF1F7]">
            Son 14 gün çalışma grafiği
          </h2>
          <span className="font-mono text-xs tabular-nums text-[#526071] dark:text-[#94A3B8]">
            Günlük hedef: {settings.dailyGoal}
          </span>
        </div>

        <div className="grid grid-cols-14 gap-1.5 items-end h-36 pt-4">
          {last14.map((d) => {
            const val = activity[d.key]?.reviewed || 0;
            const heightPct = val > 0 ? Math.max(8, Math.round((val / maxDaily) * 100)) : 3;
            const hitGoal = val >= settings.dailyGoal;
            return (
              <div key={d.key} className="flex flex-col items-center gap-1.5 h-full justify-end">
                <div className="w-full flex-1 flex items-end justify-center">
                  <div
                    title={`${d.label}: ${val} kart`}
                    className={`w-full max-w-[26px] rounded-t-md transition-[height] duration-300 ${
                      val === 0
                        ? 'bg-[#E9EEF2] dark:bg-[#232D3B]'
                        : hitGoal
                          ? 'bg-[#4F8FF7] dark:bg-[#74A8FA]'
                          : 'bg-[#93BBF9] dark:bg-[#2F5A9E]'
                    }`}
                    style={{ height: `${heightPct}%` }}
                  />
                </div>
                <span className="text-[10px] font-mono tabular-nums text-[#64748B] dark:text-[#8E9CAD] whitespace-nowrap">
                  {d.label.split(' ')[0]}
                </span>
              </div>
            );
          })}
        </div>
      </section>

      {/* A1-C2 Mastery Table & Type Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 p-6 rounded-xl bg-white dark:bg-[#161D26] border border-[#E4E7EC] dark:border-[#242F3D] space-y-4">
          <h2 className="text-lg font-semibold text-[#14181F] dark:text-[#EDF1F7]">
            Seviye bazlı ilerleme
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-[#64748B] dark:text-[#8E9CAD] border-b border-[#EBEEF2] dark:border-[#222C38]">
                  <th className="py-2 font-medium">Seviye</th>
                  <th className="py-2 font-medium text-right">Yeni</th>
                  <th className="py-2 font-medium text-right">Tekrar</th>
                  <th className="py-2 font-medium text-right">Usta</th>
                  <th className="py-2 font-medium text-right">Toplam</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F4F7] dark:divide-[#1F2835]">
                {CEFR_LEVELS.map((lvl) => {
                  const group = entries.filter((e) => e.level === lvl);
                  const nNew = group.filter((e) => !progress[e.id] || progress[e.id].status === 'new').length;
                  const nRev = group.filter((e) => progress[e.id]?.status === 'learning' || progress[e.id]?.status === 'review').length;
                  const nMas = group.filter((e) => progress[e.id]?.status === 'mastered').length;
                  return (
                    <tr key={lvl}>
                      <td className="py-2.5 text-[#14181F] dark:text-[#EDF1F7]">
                        <span className="font-mono font-medium mr-2">{lvl}</span>
                        <span className="text-xs text-[#64748B] dark:text-[#8E9CAD]">{CEFR_META[lvl].title}</span>
                      </td>
                      <td className="py-2.5 text-right font-mono text-xs tabular-nums text-[#64748B] dark:text-[#8E9CAD]">
                        {nNew}
                      </td>
                      <td className="py-2.5 text-right font-mono text-xs tabular-nums text-[#3674DE] dark:text-[#85B4FB]">
                        {nRev}
                      </td>
                      <td className="py-2.5 text-right font-mono text-xs tabular-nums text-[#065F46] dark:text-[#6EE7B7]">
                        {nMas}
                      </td>
                      <td className="py-2.5 text-right font-mono text-xs tabular-nums font-medium text-[#14181F] dark:text-[#EDF1F7]">
                        {group.length}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        <section className="lg:col-span-5 p-6 rounded-xl bg-white dark:bg-[#161D26] border border-[#E4E7EC] dark:border-[#242F3D] space-y-4">
          <h2 className="text-lg font-semibold text-[#14181F] dark:text-[#EDF1F7]">
            Tür dağılımı
          </h2>
          <div className="space-y-3.5">
            {ENTRY_TYPES.map((t) => {
              const group = entries.filter((e) => e.type === t);
              const started = group.filter((e) => progress[e.id] && progress[e.id].status !== 'new').length;
              const pct = group.length > 0 ? Math.round((started / group.length) * 100) : 0;
              return (
                <div key={t} className="space-y-1.5">
                  <div className="flex items-baseline justify-between text-xs">
                    <span className="font-medium text-[#14181F] dark:text-[#EDF1F7]">
                      {ENTRY_TYPE_LABELS[t]}
                    </span>
                    <span className="font-mono tabular-nums text-[#526071] dark:text-[#94A3B8]">
                      {started} / {group.length}
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-[#EBF0F4] dark:bg-[#24303E] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#4F8FF7] dark:bg-[#74A8FA]"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Preferences */}
      <section className="p-6 rounded-xl bg-white dark:bg-[#161D26] border border-[#E4E7EC] dark:border-[#242F3D] space-y-6">
        <h2 className="text-lg font-semibold text-[#14181F] dark:text-[#EDF1F7]">Tercihler</h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-sm font-medium text-[#14181F] dark:text-[#EDF1F7]">Görünüm teması</p>
              <p className="text-xs text-[#64748B] dark:text-[#8E9CAD]">Açık, koyu veya cihaz teması</p>
            </div>
            <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#EBEEF2] dark:bg-[#19212C] self-start sm:self-auto">
              {[
                { id: 'light' as const, label: 'Açık', Icon: Sun },
                { id: 'dark' as const, label: 'Koyu', Icon: Moon },
                { id: 'system' as const, label: 'Sistem', Icon: Monitor },
              ].map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => onUpdateSettings({ theme: id })}
                  className={`inline-flex items-center gap-1.5 min-h-[34px] px-2.5 text-xs font-medium rounded-md cursor-pointer transition-colors ${
                    settings.theme === id
                      ? 'bg-white dark:bg-[#273241] text-[#14181F] dark:text-[#EDF1F7] shadow-sm'
                      : 'text-[#526071] dark:text-[#94A3B8] hover:text-[#14181F] dark:hover:text-[#EDF1F7]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-sm">
              <label htmlFor="daily-goal" className="font-medium text-[#14181F] dark:text-[#EDF1F7]">
                Günlük kart hedefi
              </label>
              <span className="font-mono text-xs tabular-nums text-[#3674DE] dark:text-[#85B4FB]">
                {settings.dailyGoal} kart / gün
              </span>
            </div>
            <input
              id="daily-goal"
              type="range"
              min={5}
              max={60}
              step={5}
              value={settings.dailyGoal}
              onChange={(e) => onUpdateSettings({ dailyGoal: Number(e.target.value) })}
              className="w-full accent-[#4F8FF7]"
            />
          </div>

          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-[#14181F] dark:text-[#EDF1F7]">Telaffuz aksanı</p>
              <p className="text-xs text-[#64748B] dark:text-[#8E9CAD]">Tarayıcının yerel ses sentezini kullanır</p>
            </div>
            <div className="flex items-center gap-1 p-1 rounded-lg bg-[#EBEEF2] dark:bg-[#19212C]">
              <button
                type="button"
                onClick={() => onUpdateSettings({ accent: 'en-GB', voiceURI: '' })}
                className={`min-h-[34px] px-3 text-xs font-medium rounded-md cursor-pointer ${
                  settings.accent === 'en-GB'
                    ? 'bg-white dark:bg-[#273241] text-[#14181F] dark:text-[#EDF1F7] shadow-sm'
                    : 'text-[#526071] dark:text-[#94A3B8]'
                }`}
              >
                İngiliz
              </button>
              <button
                type="button"
                onClick={() => onUpdateSettings({ accent: 'en-US', voiceURI: '' })}
                className={`min-h-[34px] px-3 text-xs font-medium rounded-md cursor-pointer ${
                  settings.accent === 'en-US'
                    ? 'bg-white dark:bg-[#273241] text-[#14181F] dark:text-[#EDF1F7] shadow-sm'
                    : 'text-[#526071] dark:text-[#94A3B8]'
                }`}
              >
                Amerikan
              </button>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-sm font-medium text-[#14181F] dark:text-[#EDF1F7]">Seslendirmen tercihi</p>
              <p className="text-xs text-[#64748B] dark:text-[#8E9CAD]">
                {activeVoiceInfo.voice
                  ? `Seçili ses: ${activeVoiceInfo.voice.name}`
                  : 'Cihazdaki en uygun İngilizce ses kullanılır'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1 p-1 rounded-lg bg-[#EBEEF2] dark:bg-[#19212C]">
                {[
                  { id: 'male' as const, label: 'Erkek' },
                  { id: 'female' as const, label: 'Kadın' },
                  { id: 'auto' as const, label: 'Otomatik' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onUpdateSettings({ voiceGender: opt.id, voiceURI: '' })}
                    className={`min-h-[34px] px-2.5 text-xs font-medium rounded-md cursor-pointer ${
                      settings.voiceGender === opt.id
                        ? 'bg-white dark:bg-[#273241] text-[#14181F] dark:text-[#EDF1F7] shadow-sm'
                        : 'text-[#526071] dark:text-[#94A3B8]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() =>
                  speakEnglish('Good morning! Let us practise English idioms together.', {
                    accent: settings.accent,
                    rate: settings.speechRate,
                    gender: settings.voiceGender,
                    voiceURI: settings.voiceURI,
                  })
                }
                className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-lg border border-[#D4DBE3] dark:border-[#2C3947] bg-white dark:bg-[#0F141B] text-xs font-medium text-[#14181F] dark:text-[#EDF1F7] hover:border-[#4F8FF7] cursor-pointer whitespace-nowrap shrink-0"
              >
                <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Dene</span>
              </button>
            </div>
          </div>

          {availableVoices.length > 1 && (
            <div className="md:col-span-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
              <div>
                <label htmlFor="voice-select" className="text-sm font-medium text-[#14181F] dark:text-[#EDF1F7]">
                  Özel ses seçimi (isteğe bağlı)
                </label>
                <p className="text-xs text-[#64748B] dark:text-[#8E9CAD]">
                  Cihazında yüklü İngilizce seslerden belirli birini sabitleyebilirsin
                </p>
              </div>
              <select
                id="voice-select"
                value={settings.voiceURI || ''}
                onChange={(e) => onUpdateSettings({ voiceURI: e.target.value })}
                className="min-h-[40px] max-w-full sm:max-w-[280px] px-3 py-1.5 text-xs font-medium rounded-lg border border-[#D4DBE3] dark:border-[#2A3644] bg-white dark:bg-[#0F141B] text-[#14181F] dark:text-[#EDF1F7]"
              >
                <option value="">Otomatik ({settings.voiceGender === 'male' ? 'Erkek öncelikli' : settings.voiceGender === 'female' ? 'Kadın öncelikli' : 'Varsayılan'})</option>
                {availableVoices.map((v) => (
                  <option key={v.voiceURI} value={v.voiceURI}>
                    {v.name} ({v.lang})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-[#14181F] dark:text-[#EDF1F7]">Okuma hızı</p>
              <p className="text-xs text-[#64748B] dark:text-[#8E9CAD]">Kelime ve örnek cümle hızı</p>
            </div>
            <div className="flex items-center gap-1 p-1 rounded-lg bg-[#EBEEF2] dark:bg-[#19212C]">
              {[
                { val: 0.75, label: 'Yavaş' },
                { val: 0.95, label: 'Normal' },
                { val: 1.15, label: 'Hızlı' },
              ].map((opt) => (
                <button
                  key={opt.val}
                  type="button"
                  onClick={() => onUpdateSettings({ speechRate: opt.val })}
                  className={`min-h-[34px] px-2.5 text-xs font-medium rounded-md cursor-pointer ${
                    Math.abs(settings.speechRate - opt.val) < 0.05
                      ? 'bg-white dark:bg-[#273241] text-[#14181F] dark:text-[#EDF1F7] shadow-sm'
                      : 'text-[#526071] dark:text-[#94A3B8]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <label className="flex items-center justify-between gap-4 cursor-pointer">
            <div>
              <p className="text-sm font-medium text-[#14181F] dark:text-[#EDF1F7]">Otomatik seslendir</p>
              <p className="text-xs text-[#64748B] dark:text-[#8E9CAD]">Kart çalışırken yeni kelimeyi otomatik oku</p>
            </div>
            <input
              type="checkbox"
              checked={settings.autoPronounce}
              onChange={(e) => onUpdateSettings({ autoPronounce: e.target.checked })}
              className="w-5 h-5 accent-[#4F8FF7]"
            />
          </label>

          <label className="flex items-center justify-between gap-4 cursor-pointer">
            <div>
              <p className="text-sm font-medium text-[#14181F] dark:text-[#EDF1F7]">Quiz sonuçlarını SM-2’ye işle</p>
              <p className="text-xs text-[#64748B] dark:text-[#8E9CAD]">Doğru ve yanlış cevaplar tekrar zamanını güncellesin</p>
            </div>
            <input
              type="checkbox"
              checked={settings.quizUpdatesSrs}
              onChange={(e) => onUpdateSettings({ quizUpdatesSrs: e.target.checked })}
              className="w-5 h-5 accent-[#4F8FF7]"
            />
          </label>

          <div className="md:col-span-2 pt-4 border-t border-[#EBEEF2] dark:border-[#222C38] space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#EBEEF2] dark:border-[#222C38]">
              <div>
                <p className="text-sm font-medium text-[#14181F] dark:text-[#EDF1F7]">Kart görünümü</p>
                <p className="text-xs text-[#64748B] dark:text-[#8E9CAD]">
                  Çevirmeli tek yüz, ön–arka alt alta veya sade (yalnızca kelime → anlam)
                </p>
              </div>
              <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#EBEEF2] dark:bg-[#19212C] self-start sm:self-auto">
                {(
                  [
                    {
                      id: 'flip',
                      label: 'Çevirmeli',
                      patch: { cardViewMode: 'flip' as const, meaningOnlyMode: false },
                    },
                    {
                      id: 'combined',
                      label: 'Alt alta',
                      patch: { cardViewMode: 'combined' as const, meaningOnlyMode: false },
                    },
                    {
                      id: 'simple',
                      label: 'Sade',
                      patch: { cardViewMode: 'combined' as const, meaningOnlyMode: true },
                    },
                  ] as const
                ).map((opt) => {
                  const activeMode = settings.meaningOnlyMode
                    ? 'simple'
                    : settings.cardViewMode === 'combined'
                      ? 'combined'
                      : 'flip';
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onUpdateSettings(opt.patch)}
                      className={`min-h-[34px] px-3 text-xs font-medium rounded-md cursor-pointer transition-colors ${
                        activeMode === opt.id
                          ? 'bg-white dark:bg-[#273241] text-[#14181F] dark:text-[#EDF1F7] shadow-sm'
                          : 'text-[#526071] dark:text-[#94A3B8] hover:text-[#14181F] dark:hover:text-[#EDF1F7]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <h3 className="text-sm font-semibold text-[#14181F] dark:text-[#EDF1F7]">
                Slideshow (otomatik geçiş)
              </h3>
              <p className="text-xs text-[#64748B] dark:text-[#8E9CAD] mt-0.5">
                Sesli oynatmada okuma bittikten sonra, sessiz oynatmada doğrudan bu süreler kadar bekleyip geçer. 1 sn altında milisaniye (ms) seçebilirsiniz.
              </p>
            </div>

            {(() => {
              const FLIP_DELAY_STEPS = [0, 0.1, 0.2, 0.3, 0.5, 0.7, 1, 1.5, 2, 3, 4, 5, 6, 7, 8, 9, 10];
              const NEXT_DELAY_STEPS = [0, 0.1, 0.2, 0.3, 0.5, 0.7, 1, 1.5, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15];
              const nearestStepIndex = (steps: number[], value: number) => {
                let bestIdx = 0;
                let bestDiff = Infinity;
                for (let i = 0; i < steps.length; i += 1) {
                  const diff = Math.abs(steps[i] - value);
                  if (diff < bestDiff) {
                    bestDiff = diff;
                    bestIdx = i;
                  }
                }
                return bestIdx;
              };
              const formatDelay = (sec: number) => {
                if (sec <= 0) return '0 ms (hemen)';
                if (sec < 1) return `${Math.round(sec * 1000)} ms`;
                return Number.isInteger(sec) ? `${sec} sn` : `${String(sec).replace('.', ',')} sn`;
              };
              const flipVal = settings.slideshowFlipDelaySec ?? 3;
              const nextVal = settings.slideshowNextDelaySec ?? 4;
              const flipIdx = nearestStepIndex(FLIP_DELAY_STEPS, flipVal);
              const nextIdx = nearestStepIndex(NEXT_DELAY_STEPS, nextVal);

              return (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-sm">
                      <label htmlFor="slideshow-flip-delay" className="font-medium text-[#14181F] dark:text-[#EDF1F7]">
                        Çeviriye geçiş süresi
                      </label>
                      <span className="font-mono text-xs tabular-nums text-[#3674DE] dark:text-[#85B4FB]">
                        {formatDelay(FLIP_DELAY_STEPS[flipIdx])}
                      </span>
                    </div>
                    <input
                      id="slideshow-flip-delay"
                      type="range"
                      min={0}
                      max={FLIP_DELAY_STEPS.length - 1}
                      step={1}
                      value={flipIdx}
                      onChange={(e) =>
                        onUpdateSettings({ slideshowFlipDelaySec: FLIP_DELAY_STEPS[Number(e.target.value)] })
                      }
                      className="w-full accent-[#4F8FF7]"
                    />
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-sm">
                      <label htmlFor="slideshow-next-delay" className="font-medium text-[#14181F] dark:text-[#EDF1F7]">
                        Sonraki karta geçiş süresi
                      </label>
                      <span className="font-mono text-xs tabular-nums text-[#3674DE] dark:text-[#85B4FB]">
                        {formatDelay(NEXT_DELAY_STEPS[nextIdx])}
                      </span>
                    </div>
                    <input
                      id="slideshow-next-delay"
                      type="range"
                      min={0}
                      max={NEXT_DELAY_STEPS.length - 1}
                      step={1}
                      value={nextIdx}
                      onChange={(e) =>
                        onUpdateSettings({ slideshowNextDelaySec: NEXT_DELAY_STEPS[Number(e.target.value)] })
                      }
                      className="w-full accent-[#4F8FF7]"
                    />
                  </div>

                  <label className="md:col-span-2 flex items-center justify-between gap-4 cursor-pointer">
                    <div>
                      <p className="text-sm font-medium text-[#14181F] dark:text-[#EDF1F7]">
                        Sesli slideshow’da örnek cümleyi oku
                      </p>
                  <p className="text-xs text-[#64748B] dark:text-[#8E9CAD]">
                    Sesli oynat modunda çeviri yüzünde İngilizce örnek cümleyi de okur
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={settings.slideshowSpeakExample ?? true}
                  onChange={(e) => onUpdateSettings({ slideshowSpeakExample: e.target.checked })}
                  className="w-5 h-5 accent-[#4F8FF7]"
                />
                  </label>
                </div>
              );
            })()}
          </div>
        </div>
      </section>

      {/* Local-First Data Backup & PWA */}
      <section className="p-6 rounded-xl bg-white dark:bg-[#161D26] border border-[#E4E7EC] dark:border-[#242F3D] space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#EBEEF2] dark:border-[#222C38]">
          <div>
            <h2 className="text-lg font-semibold text-[#14181F] dark:text-[#EDF1F7]">
              Cihaza yükle (PWA)
            </h2>
            <p className="text-xs text-[#64748B] dark:text-[#8E9CAD] mt-0.5">
              Çevrimdışı erişim için ana ekrana veya masaüstüne ekleyebilirsin.
            </p>
          </div>
          <PWAInstallButton variant="settings" />
        </div>

        <div className="space-y-3">
          <h3 className="text-base font-semibold text-[#14181F] dark:text-[#EDF1F7]">
            Yedekleme ve dışa aktarma
          </h3>
          <p className="text-xs text-[#526071] dark:text-[#94A3B8]">
            Kişisel kart: <strong className="font-mono tabular-nums">{customEntries.length}</strong> ·{' '}
            Klasör: <strong className="font-mono tabular-nums">{listFolders.length}</strong> ·{' '}
            Özel liste: <strong className="font-mono tabular-nums">{customLists.length}</strong> ·{' '}
            Farklı bir cihaza taşımak için JSON yedeğini dışa aktarabilir veya Anki/Excel için CSV indirebilirsin.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={handleExportJson}
              className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 rounded-lg bg-[#4F8FF7] text-white text-xs font-semibold hover:bg-[#3674DE] transition-colors cursor-pointer"
            >
              <Download className="w-4 h-4" />
              JSON Yedek İndir
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 rounded-lg border border-[#D4DBE3] dark:border-[#2C3947] bg-white dark:bg-[#0F141B] text-xs font-medium text-[#14181F] dark:text-[#EDF1F7] hover:border-[#4F8FF7] cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              Yedekten Yükle
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={handleFileChange}
              className="hidden"
            />

            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 rounded-lg border border-[#D4DBE3] dark:border-[#2C3947] bg-white dark:bg-[#0F141B] text-xs font-medium text-[#14181F] dark:text-[#EDF1F7] hover:border-[#4F8FF7] cursor-pointer"
            >
              <Download className="w-4 h-4" />
              CSV Dışa Aktar
            </button>
          </div>

          {pendingBackup && (
            <div className="p-4 rounded-xl bg-[#F1F6FE] dark:bg-[#131F33] border border-[#C5DAFC] dark:border-[#243E69] space-y-3">
              <p className="text-xs text-[#14181F] dark:text-[#EDF1F7]">
                Yedek doğrulandı: <strong className="font-mono">{pendingBackup.customEntries.length}</strong> kişisel kart,{' '}
                <strong className="font-mono">{Object.keys(pendingBackup.progress).length}</strong> kart ilerlemesi,{' '}
                <strong className="font-mono">{pendingBackup.listFolders?.length || 0}</strong> klasör ve{' '}
                <strong className="font-mono">{pendingBackup.customLists?.length || 0}</strong> özel liste bulundu. Nasıl içe aktarılsın?
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onImportBackup(pendingBackup, 'merge');
                    setPendingBackup(null);
                    setFeedback({ kind: 'ok', text: 'Yedek mevcut verilerinle birleştirildi.' });
                  }}
                  className="min-h-[38px] px-4 py-1.5 text-xs font-semibold rounded-lg bg-[#4F8FF7] text-white cursor-pointer"
                >
                  Birleştir
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onImportBackup(pendingBackup, 'replace');
                    setPendingBackup(null);
                    setFeedback({ kind: 'ok', text: 'Mevcut veriler yedek ile değiştirildi.' });
                  }}
                  className="min-h-[38px] px-4 py-1.5 text-xs font-medium rounded-lg border border-[#D4DBE3] dark:border-[#2C3947] bg-white dark:bg-[#161D26] text-[#14181F] dark:text-[#EDF1F7] cursor-pointer"
                >
                  Üzerine Yaz
                </button>
                <button
                  type="button"
                  onClick={() => setPendingBackup(null)}
                  className="min-h-[38px] px-3 text-xs text-[#526071] dark:text-[#94A3B8] cursor-pointer"
                >
                  Vazgeç
                </button>
              </div>
            </div>
          )}

          {feedback && (
            <p
              role="status"
              className={`text-xs font-medium ${
                feedback.kind === 'ok'
                  ? 'text-[#065F46] dark:text-[#6EE7B7]'
                  : 'text-[#991B1B] dark:text-[#FCA5A5]'
              }`}
            >
              {feedback.text}
            </p>
          )}
        </div>

        <div className="pt-4 border-t border-[#EBEEF2] dark:border-[#222C38] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-xs text-[#64748B] dark:text-[#8E9CAD]">
            Tekrar geçmişini ve günlük istatistikleri sıfırlar (eklediğin kartlar korunur).
          </p>
          {confirmReset ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onResetProgress();
                  setConfirmReset(false);
                  setFeedback({ kind: 'ok', text: 'İlerleme sıfırlandı.' });
                }}
                className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-[#B91C1C] text-white text-xs font-semibold cursor-pointer"
              >
                Evet, Sıfırla
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="min-h-[38px] px-3 text-xs text-[#526071] dark:text-[#94A3B8] cursor-pointer"
              >
                İptal
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-lg border border-[#E5B8B8] dark:border-[#5C2B2B] text-xs font-medium text-[#991B1B] dark:text-[#FCA5A5] hover:bg-[#FEF2F2] dark:hover:bg-[#2A1414] cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              İlerlemeyi Sıfırla
            </button>
          )}
        </div>
      </section>
    </div>
  );
};
