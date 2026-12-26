import React, { useMemo, useState } from 'react';
import { Bookmark, ChevronDown, ChevronUp, Eye, Pencil, Plus, Search, Trash2, Volume2, X } from 'lucide-react';
import {
  CEFR_LEVELS,
  ENTRY_TYPES,
  ENTRY_TYPE_LABELS,
  normalizeText,
  TOPICS,
} from '../data/curriculum';
import { speakEnglish } from '../lib/speech';
import { AppSettings, CardBucket, CardProgress, CEFRLevel, EntryType, VocabEntry } from '../types';

interface LibraryViewProps {
  entries: VocabEntry[];
  progress: Record<string, CardProgress>;
  settings: AppSettings;
  initialTypeFilter?: EntryType | 'all';
  onToggleFavorite: (id: string) => void;
  onToggleViewed: (id: string) => void;
  onSetBucket?: (id: string, bucket: CardBucket | null) => void;
  onMarkStatus: (id: string, status: 'mastered' | 'new') => void;
  onOpenNewModal: () => void;
  onEditEntry: (entry: VocabEntry) => void;
  onDeleteEntry: (id: string) => void;
}

const STATUS_LABELS: Record<string, string> = {
  new: 'Yeni',
  learning: 'Öğreniliyor',
  review: 'Tekrarda',
  mastered: 'Ustalaşıldı',
};

export const LibraryView: React.FC<LibraryViewProps> = ({
  entries,
  progress,
  settings,
  initialTypeFilter = 'all',
  onToggleFavorite,
  onToggleViewed,
  onSetBucket,
  onMarkStatus,
  onOpenNewModal,
  onEditEntry,
  onDeleteEntry,
}) => {
  const [query, setQuery] = useState('');
  const [levelFilter, setLevelFilter] = useState<CEFRLevel | 'all'>('all');
  const [typeFilter, setTypeFilter] = useState<EntryType | 'all'>(initialTypeFilter);
  const [topicFilter, setTopicFilter] = useState<string>('all');
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [onlyCustom, setOnlyCustom] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [visibleLimit, setVisibleLimit] = useState(60);

  // Sync external navigation filter changes
  React.useEffect(() => {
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

  const shown = filtered.slice(0, visibleLimit);

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold text-[#14181F] dark:text-[#EDF1F7]">
            Sözlük ve arşiv
          </h1>
          <p className="text-xs text-[#526071] dark:text-[#94A3B8] mt-1">
            <span className="font-mono tabular-nums">{filtered.length}</span> /{' '}
            <span className="font-mono tabular-nums">{entries.length}</span> kayıt listeleniyor · Türkçe ve İngilizce anında arama.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenNewModal}
          className="inline-flex items-center justify-center gap-2 min-h-[42px] px-4 py-2 rounded-lg bg-[#4F8FF7] text-white text-sm font-semibold hover:bg-[#3674DE] dark:bg-[#4F8FF7] dark:hover:bg-[#649FF9] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Yeni Kart Ekle
        </button>
      </div>

      {/* Search & Filters */}
      <div className="space-y-3">
        <div className="relative">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#64748B] dark:text-[#8E9CAD]" aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setVisibleLimit(60);
            }}
            placeholder="Kelime, deyim, eşdizim veya Türkçe anlam ara..."
            className="w-full min-h-[46px] pl-10 pr-10 py-2.5 text-sm rounded-xl border border-[#D4DBE3] dark:border-[#2A3644] bg-white dark:bg-[#161D26] text-[#14181F] dark:text-[#EDF1F7] placeholder:text-[#7D8B9B] focus:border-[#4F8FF7] dark:focus:border-[#74A8FA] transition-colors"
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
            className="min-h-[40px] px-3 py-1.5 text-xs font-medium rounded-lg border border-[#D4DBE3] dark:border-[#2A3644] bg-white dark:bg-[#161D26] text-[#14181F] dark:text-[#EDF1F7]"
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
            className="min-h-[40px] px-3 py-1.5 text-xs font-medium rounded-lg border border-[#D4DBE3] dark:border-[#2A3644] bg-white dark:bg-[#161D26] text-[#14181F] dark:text-[#EDF1F7]"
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
            className={`min-h-[40px] px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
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
            className={`min-h-[40px] px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
              onlyCustom
                ? 'border-[#4F8FF7] bg-[#EEF4FE] text-[#3674DE] dark:bg-[#15253E] dark:text-[#85B4FB]'
                : 'border-[#D4DBE3] dark:border-[#2A3644] bg-white dark:bg-[#161D26] text-[#394654] dark:text-[#C5D0DC]'
            }`}
          >
            Eklediklerim
          </button>
        </div>
      </div>

      {/* Results List */}
      {filtered.length === 0 ? (
        <div className="text-center py-16 px-6 rounded-2xl bg-white dark:bg-[#161D26] border border-[#E4E7EC] dark:border-[#242F3D] space-y-3">
          <h2 className="text-lg font-semibold text-[#14181F] dark:text-[#EDF1F7]">
            Eşleşen kayıt bulunamadı
          </h2>
          <p className="text-sm text-[#526071] dark:text-[#94A3B8]">
            Arama terimini değiştirebilir veya kendi özel kartını kütüphaneye ekleyebilirsin.
          </p>
          <button
            type="button"
            onClick={onOpenNewModal}
            className="mt-2 min-h-[42px] px-5 py-2 rounded-lg bg-[#4F8FF7] text-white text-sm font-semibold hover:bg-[#3674DE] transition-colors cursor-pointer"
          >
            Yeni Kart Ekle
          </button>
        </div>
      ) : (
        <div className="rounded-xl bg-white dark:bg-[#161D26] border border-[#E4E7EC] dark:border-[#242F3D] divide-y divide-[#EBEEF2] dark:divide-[#222C38] overflow-hidden">
          {shown.map((entry) => {
            const p = progress[entry.id];
            const isExpanded = expandedId === entry.id;
            const statusText = STATUS_LABELS[p?.status || 'new'];

            return (
              <div key={entry.id} className="transition-colors">
                <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 hover:bg-[#FAFBFD] dark:hover:bg-[#1B2430]">
                  <button
                    type="button"
                    onClick={() => setExpandedId(isExpanded ? null : entry.id)}
                    className="flex-1 min-w-0 text-left space-y-0.5 cursor-pointer"
                  >
                    <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                      <span className="font-editorial text-lg font-semibold text-[#14181F] dark:text-[#EDF1F7]">
                        {entry.term}
                      </span>
                      <span className="text-sm text-[#3674DE] dark:text-[#85B4FB]">
                        {entry.trMeaning}
                      </span>
                    </div>
                    <p className="text-xs text-[#64748B] dark:text-[#8E9CAD]">
                      <span className="font-mono">{entry.level}</span>{' '}
                      <span aria-hidden="true">·</span> {ENTRY_TYPE_LABELS[entry.type]}{' '}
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

                  <div className="flex items-center gap-1 shrink-0">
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
                      className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[#526071] dark:text-[#94A3B8] hover:bg-[#EEF2F6] dark:hover:bg-[#253040] cursor-pointer"
                      aria-label={`${entry.term} telaffuzu`}
                    >
                      <Volume2 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleViewed(entry.id)}
                      className={`min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg transition-colors cursor-pointer ${
                        p?.viewed
                          ? 'text-[#3674DE] dark:text-[#85B4FB]'
                          : 'text-[#526071] dark:text-[#94A3B8] hover:bg-[#EEF2F6] dark:hover:bg-[#253040]'
                      }`}
                      aria-label={p?.viewed ? 'Görüldü işaretini kaldır' : 'Görüldü olarak işaretle'}
                      title={p?.viewed ? 'Görüldü işaretini kaldır' : 'Görüldü olarak işaretle'}
                    >
                      <Eye className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleFavorite(entry.id)}
                      className={`min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg transition-colors cursor-pointer ${
                        p?.favorite
                          ? 'text-[#B45309] dark:text-[#FBBF24]'
                          : 'text-[#526071] dark:text-[#94A3B8] hover:bg-[#EEF2F6] dark:hover:bg-[#253040]'
                      }`}
                      aria-label={p?.favorite ? 'Kaydedilenlerden çıkar' : 'Kaydet'}
                      title={p?.favorite ? 'Kaydedilenlerden çıkar' : 'Kaydet'}
                    >
                      <Bookmark className="w-4 h-4" fill={p?.favorite ? 'currentColor' : 'none'} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? null : entry.id)}
                      className="min-h-[40px] min-w-[36px] flex items-center justify-center rounded-lg text-[#526071] dark:text-[#94A3B8] hover:bg-[#EEF2F6] dark:hover:bg-[#253040] cursor-pointer"
                      aria-label={isExpanded ? 'Detayı gizle' : 'Detayı aç'}
                    >
                      {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {isExpanded && (
                  <div className="px-4 sm:px-5 pb-5 pt-2 bg-[#FAFBFD] dark:bg-[#131A22] space-y-3 border-t border-[#F0F2F5] dark:border-[#1E2733]">
                    {entry.ipa && (
                      <p className="font-mono text-xs text-[#64748B] dark:text-[#8E9CAD]">
                        {entry.ipa} <span aria-hidden="true">·</span> {entry.partOfSpeech}
                      </p>
                    )}

                    <p className="text-sm text-[#394654] dark:text-[#C5D0DC]">
                      {entry.enDefinition}
                    </p>

                    {entry.altMeanings && entry.altMeanings.length > 0 && (
                      <p className="text-xs text-[#526071] dark:text-[#94A3B8]">
                        <span className="font-medium text-[#394654] dark:text-[#C5D0DC]">Diğer anlamlar:</span>{' '}
                        {entry.altMeanings.join(', ')}
                      </p>
                    )}

                    <div className="pt-2 space-y-1">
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
                      <p className="text-xs text-[#526071] dark:text-[#94A3B8]">{entry.exampleTr}</p>
                    </div>

                    {entry.usageNote && (
                      <p className="text-xs text-[#7C4A03] dark:text-[#FCD34D] bg-[#FFFBEB] dark:bg-[#2A1E0A] px-3 py-2 rounded-lg">
                        <strong>Not:</strong> {entry.usageNote}
                      </p>
                    )}

                    {entry.related && entry.related.length > 0 && (
                      <p className="text-xs text-[#526071] dark:text-[#94A3B8]">
                        <span className="font-medium text-[#394654] dark:text-[#C5D0DC]">İlişkili:</span>{' '}
                        {entry.related.join(' · ')}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-2 pt-2">
                      {onSetBucket &&
                        (
                          [
                            { id: 'to_study' as const, label: 'Çalışılacak' },
                            { id: 'to_review' as const, label: 'Tekrar Edilecek' },
                            { id: 'known' as const, label: 'Biliyorum' },
                          ] as const
                        ).map((opt) => {
                          const active = p?.bucket === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => onSetBucket(entry.id, active ? null : opt.id)}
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
                          <button
                            type="button"
                            onClick={() => onEditEntry(entry)}
                            className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 text-xs font-medium rounded-lg border border-[#D4DBE3] dark:border-[#2C3947] bg-white dark:bg-[#161D26] text-[#14181F] dark:text-[#EDF1F7] hover:border-[#4F8FF7] cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            Düzenle
                          </button>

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

      {filtered.length > visibleLimit && (
        <div className="text-center">
          <button
            type="button"
            onClick={() => setVisibleLimit((n) => n + 60)}
            className="min-h-[42px] px-5 py-2 text-sm font-medium rounded-lg border border-[#D4DBE3] dark:border-[#2C3947] bg-white dark:bg-[#161D26] text-[#14181F] dark:text-[#EDF1F7] hover:border-[#4F8FF7] cursor-pointer"
          >
            Daha fazla göster ({filtered.length - visibleLimit} kaldı)
          </button>
        </div>
      )}
    </div>
  );
};
