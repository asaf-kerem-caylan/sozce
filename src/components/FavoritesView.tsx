import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  ChevronDown,
  ChevronUp,
  ListPlus,
  Search,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import { CEFR_LEVELS, ENTRY_TYPE_LABELS, normalizeText } from '../data/curriculum';
import { speakEnglish } from '../lib/speech';
import { AppSettings, CardBucket, CardProgress, CEFRLevel, VocabEntry } from '../types';
import { PageSizeSelect, PaginationBar, usePageSize } from './PaginationBar';

interface FavoritesViewProps {
  entries: VocabEntry[];
  progress: Record<string, CardProgress>;
  settings: AppSettings;
  onToggleFavorite: (entryId: string) => void;
  onSetBucket: (entryId: string, bucket: CardBucket | null) => void;
  onClearFavorites: () => void;
  onGoHome: () => void;
  onGoLibrary: () => void;
  onOpenAddToList: (entryId: string) => void;
}

const BUCKET_LABELS: Record<CardBucket, string> = {
  to_study: 'Çalışılacak',
  to_review: 'Tekrar Edilecek',
  known: 'Biliyorum',
};

const BUCKET_ORDER: CardBucket[] = ['to_study', 'to_review', 'known'];

export const FavoritesView: React.FC<FavoritesViewProps> = ({
  entries,
  progress,
  settings,
  onToggleFavorite,
  onSetBucket,
  onClearFavorites,
  onGoHome,
  onGoLibrary,
  onOpenAddToList,
}) => {
  const [query, setQuery] = useState('');
  const [levelFilter, setLevelFilter] = useState<CEFRLevel | 'all'>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [pageSize, setPageSize] = usePageSize();
  const [page, setPage] = useState(1);
  const listTopRef = useRef<HTMLDivElement | null>(null);

  const favoriteEntries = useMemo(() => {
    return entries
      .filter((e) => Boolean(progress[e.id]?.favorite))
      .sort((a, b) => a.term.localeCompare(b.term, 'en-US'));
  }, [entries, progress]);

  const filtered = useMemo(() => {
    const q = normalizeText(query);
    return favoriteEntries.filter((e) => {
      if (levelFilter !== 'all' && e.level !== levelFilter) return false;
      if (q) {
        const hay = normalizeText(
          `${e.term} ${e.trMeaning} ${(e.altMeanings || []).join(' ')} ${e.enDefinition} ${e.exampleEn}`
        );
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [favoriteEntries, levelFilter, query]);

  useEffect(() => {
    setPage(1);
  }, [query, levelFilter, pageSize]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedEntries = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, safePage, pageSize]);

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold text-[#14181F] dark:text-[#EDF1F7]">
            Favorilerim
            {favoriteEntries.length > 0 && (
              <span className="ml-2.5 font-mono text-base font-normal text-[#64748B] dark:text-[#8E9CAD] tabular-nums">
                {favoriteEntries.length}
              </span>
            )}
          </h1>
          <p className="text-xs text-[#526071] dark:text-[#94A3B8] mt-1">
            Ana sayfadan veya sözlükten favoriye eklediğin kartlar burada toplanır. Listelerinden bağımsızdır.
          </p>
        </div>

        {favoriteEntries.length > 0 &&
          (confirmClear ? (
            <div className="inline-flex items-center gap-2 self-start sm:self-auto">
              <button
                type="button"
                onClick={() => {
                  onClearFavorites();
                  setConfirmClear(false);
                }}
                className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-[#B91C1C] text-white text-xs font-semibold cursor-pointer"
              >
                Evet, Temizle
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="min-h-[38px] px-2.5 text-xs text-[#526071] dark:text-[#94A3B8] cursor-pointer"
              >
                İptal
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-lg border border-[#E5B8B8] dark:border-[#5C2B2B] text-xs font-medium text-[#991B1B] dark:text-[#FCA5A5] hover:bg-[#FEF2F2] dark:hover:bg-[#2A1414] cursor-pointer self-start sm:self-auto whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Favorileri Temizle
            </button>
          ))}
      </div>

      {/* Search & Level Filter */}
      {favoriteEntries.length > 0 && (
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search
              className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#64748B] dark:text-[#8E9CAD]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Kelime veya Türkçe anlam ara..."
              className="w-full min-h-[42px] pl-10 pr-10 py-2 text-sm rounded-xl border border-[#D4DBE3] dark:border-[#2A3644] bg-white dark:bg-[#161D26] text-[#14181F] dark:text-[#EDF1F7] placeholder:text-[#7D8B9B] focus:border-[#4F8FF7]"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[30px] min-w-[30px] flex items-center justify-center rounded-lg text-[#64748B] cursor-pointer"
                aria-label="Aramayı temizle"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <select
              aria-label="Seviye filtresi"
              value={levelFilter}
              onChange={(e) => setLevelFilter(e.target.value as CEFRLevel | 'all')}
              className="flex-1 sm:flex-initial min-h-[42px] px-3 py-2 text-xs font-medium rounded-xl border border-[#D4DBE3] dark:border-[#2A3644] bg-white dark:bg-[#161D26] text-[#14181F] dark:text-[#EDF1F7]"
            >
              <option value="all">Tüm seviyeler</option>
              {CEFR_LEVELS.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>
            <PageSizeSelect value={pageSize} onChange={setPageSize} className="min-h-[42px] rounded-xl px-3" />
          </div>
        </div>
      )}

      {/* List */}
      {favoriteEntries.length === 0 ? (
        <div className="text-center py-16 px-6 rounded-2xl bg-white dark:bg-[#161D26] border border-[#E4E7EC] dark:border-[#242F3D] space-y-3">
          <div className="w-11 h-11 rounded-full bg-[#FEF3C7] dark:bg-[#2E2208] text-[#B45309] dark:text-[#FBBF24] mx-auto flex items-center justify-center">
            <Bookmark className="w-5 h-5" />
          </div>
          <h2 className="text-lg font-semibold text-[#14181F] dark:text-[#EDF1F7]">
            Henüz favori kart yok
          </h2>
          <p className="text-sm text-[#526071] dark:text-[#94A3B8] max-w-sm mx-auto">
            Kartın sağ üst köşesindeki veya sözlükteki yer imi simgesine dokunarak favorilerini burada toplayabilirsin.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
            <button
              type="button"
              onClick={onGoHome}
              className="min-h-[42px] px-5 py-2 rounded-xl bg-[#4F8FF7] text-white text-sm font-semibold hover:bg-[#3674DE] cursor-pointer"
            >
              Rastgele Kartlara Dön
            </button>
            <button
              type="button"
              onClick={onGoLibrary}
              className="min-h-[42px] px-4 py-2 rounded-xl border border-[#D4DBE3] dark:border-[#2C3947] text-sm font-medium text-[#14181F] dark:text-[#EDF1F7] hover:border-[#4F8FF7] cursor-pointer"
            >
              Sözlüğe Git
            </button>
          </div>
        </div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-12 px-6 rounded-2xl bg-white dark:bg-[#161D26] border border-[#E4E7EC] dark:border-[#242F3D] space-y-2">
          <p className="text-sm text-[#526071] dark:text-[#94A3B8]">
            Aramayla eşleşen favori kart bulunamadı.
          </p>
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setLevelFilter('all');
            }}
            className="text-xs font-medium text-[#357ABD] dark:text-[#85B4FB] cursor-pointer"
          >
            Filtreleri temizle
          </button>
        </div>
      ) : (
        <div ref={listTopRef} className="space-y-3 scroll-mt-[62px]">
          <div className="rounded-xl bg-white dark:bg-[#161D26] border border-[#E4E7EC] dark:border-[#242F3D] divide-y divide-[#EBEEF2] dark:divide-[#222C38] overflow-hidden">
          {pagedEntries.map((entry) => {
            const isExpanded = expandedId === entry.id;
            const currentBucket = progress[entry.id]?.bucket ?? null;
            return (
              <div key={entry.id}>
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
                      <span className="text-sm text-[#357ABD] dark:text-[#85B4FB]">
                        {entry.trMeaning}
                      </span>
                    </div>
                    <p className="text-xs text-[#64748B] dark:text-[#8E9CAD]">
                      <span className="font-mono">{entry.level}</span>{' '}
                      <span aria-hidden="true">·</span> {ENTRY_TYPE_LABELS[entry.type]}{' '}
                      <span aria-hidden="true">·</span> {entry.topic}
                      {currentBucket && (
                        <>
                          {' '}
                          <span aria-hidden="true">·</span>{' '}
                          <span className="text-[#357ABD] dark:text-[#85B4FB] font-medium">
                            {BUCKET_LABELS[currentBucket]}
                          </span>
                        </>
                      )}
                    </p>
                  </button>

                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onOpenAddToList(entry.id)}
                      className="min-h-[38px] min-w-[36px] flex items-center justify-center rounded-lg text-[#526071] dark:text-[#94A3B8] hover:text-[#357ABD] dark:hover:text-[#85B4FB] hover:bg-[#EEF2F6] dark:hover:bg-[#253040] cursor-pointer"
                      aria-label={`${entry.term} özel listeye ekle`}
                      title="Özel listeye ekle"
                    >
                      <ListPlus className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleFavorite(entry.id)}
                      className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-[#B45309] dark:text-[#FBBF24] hover:bg-[#FEF3C7]/60 dark:hover:bg-[#2E2208] cursor-pointer"
                      aria-label={`${entry.term} favorilerden çıkar`}
                      title="Favorilerden çıkar"
                    >
                      <Bookmark className="w-4 h-4" fill="currentColor" />
                    </button>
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
                      className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-[#526071] dark:text-[#94A3B8] hover:bg-[#EEF2F6] dark:hover:bg-[#253040] cursor-pointer"
                      aria-label={`${entry.term} telaffuzu`}
                    >
                      <Volume2 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? null : entry.id)}
                      className="min-h-[38px] min-w-[36px] flex items-center justify-center rounded-lg text-[#526071] dark:text-[#94A3B8] hover:bg-[#EEF2F6] dark:hover:bg-[#253040] cursor-pointer"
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
                  <div className="px-4 sm:px-5 pb-5 pt-2.5 bg-[#FAFBFD] dark:bg-[#131A22] space-y-3 border-t border-[#F0F2F5] dark:border-[#1E2733]">
                    {entry.ipa && (
                      <p className="font-mono text-xs text-[#64748B] dark:text-[#8E9CAD]">
                        {entry.ipa} <span aria-hidden="true">·</span> {entry.partOfSpeech}
                      </p>
                    )}

                    <p className="text-sm text-[#394654] dark:text-[#C5D0DC]">
                      {entry.enDefinition}
                    </p>

                    <div className="space-y-1">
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

                    <div className="flex flex-wrap items-center gap-2 pt-2">
                      {BUCKET_ORDER.filter((b) => b !== currentBucket).map((target) => (
                        <button
                          key={target}
                          type="button"
                          onClick={() => onSetBucket(entry.id, target)}
                          className="min-h-[36px] px-3 py-1.5 text-xs font-medium rounded-lg border border-[#D4DBE3] dark:border-[#2C3947] bg-white dark:bg-[#161D26] text-[#14181F] dark:text-[#EDF1F7] hover:border-[#4F8FF7] cursor-pointer"
                        >
                          {BUCKET_LABELS[target]} listesine ekle
                        </button>
                      ))}
                      {currentBucket && (
                        <button
                          type="button"
                          onClick={() => onSetBucket(entry.id, null)}
                          className="min-h-[36px] px-3 py-1.5 text-xs font-medium rounded-lg border border-[#D4DBE3] dark:border-[#2C3947] bg-white dark:bg-[#161D26] text-[#526071] dark:text-[#94A3B8] hover:border-[#4F8FF7] cursor-pointer"
                        >
                          {BUCKET_LABELS[currentBucket]} listesinden çıkar
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onToggleFavorite(entry.id)}
                        className="min-h-[36px] px-3 py-1.5 text-xs font-medium rounded-lg border border-[#E5B8B8] dark:border-[#5C2B2B] text-[#991B1B] dark:text-[#FCA5A5] hover:bg-[#FEF2F2] dark:hover:bg-[#2A1414] cursor-pointer"
                      >
                        Favorilerden Çıkar
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
          </div>
          <PaginationBar
            page={safePage}
            totalItems={filtered.length}
            pageSize={pageSize}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
            scrollTargetRef={listTopRef}
          />
        </div>
      )}
    </div>
  );
};
