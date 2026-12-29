import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FolderTree,
  ListChecks,
  ListPlus,
  RotateCw,
  Search,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import { CEFR_LEVELS, ENTRY_TYPE_LABELS, normalizeText } from '../data/curriculum';
import { speakEnglish } from '../lib/speech';
import {
  AppSettings,
  CardBucket,
  CardProgress,
  CEFRLevel,
  CustomList,
  ListFolder,
  ReviewRating,
  SingleListExportPayload,
  VocabEntry,
} from '../types';
import { CustomListsView } from './CustomListsView';
import { PageSizeSelect, PaginationBar, usePageSize } from './PaginationBar';

interface BucketsViewProps {
  entries: VocabEntry[];
  progress: Record<string, CardProgress>;
  settings: AppSettings;
  activeTab: CardBucket;
  activeSection: 'buckets' | 'custom';
  onChangeSection: (section: 'buckets' | 'custom') => void;
  onChangeTab: (tab: CardBucket) => void;
  onSetBucket: (entryId: string, bucket: CardBucket | null) => void;
  onClearBucket: (bucket: CardBucket) => void;
  onGoHome: () => void;
  folders: ListFolder[];
  lists: CustomList[];
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onToggleFavorite: (entryId: string) => void;
  onCreateFolder: (name: string, parentId: string | null) => string;
  onRenameFolder: (folderId: string, name: string) => void;
  onMoveFolder: (folderId: string, targetParentId: string | null) => void;
  onDeleteFolder: (folderId: string, mode: 'move_to_root' | 'delete_all') => void;
  onCreateList: (name: string, folderId: string | null) => string;
  onRenameList: (listId: string, name: string) => void;
  onMoveList: (listId: string, targetFolderId: string | null) => void;
  onDeleteList: (listId: string) => void;
  onToggleEntryInList: (listId: string, entryId: string) => void;
  onRemoveEntryFromList: (listId: string, entryId: string) => void;
  onReorderListEntries: (listId: string, nextEntryIds: string[]) => void;
  onImportSingleList: (
    payload: SingleListExportPayload,
    folderId: string | null
  ) => { listId: string; cardCount: number; addedCustomCount: number };
  onRateCard: (entryId: string, rating: ReviewRating) => void;
  onOpenAddToList: (entryId: string) => void;
}

const TABS: {
  id: CardBucket;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
  emptyText: string;
}[] = [
  {
    id: 'to_study',
    label: 'Çalışılacak',
    Icon: BookOpen,
    emptyText: 'Ana sayfada “Çalışılacak” butonuna bastığın kartlar burada toplanır.',
  },
  {
    id: 'to_review',
    label: 'Tekrar Edilecek',
    Icon: RotateCw,
    emptyText: 'Ana sayfada “Tekrar Edilecek” butonuna bastığın kartlar burada toplanır.',
  },
  {
    id: 'known',
    label: 'Biliyorum',
    Icon: CheckCircle2,
    emptyText: 'Ana sayfada “Biliyorum” butonuna bastığın kartlar burada toplanır.',
  },
];

export const BucketsView: React.FC<BucketsViewProps> = ({
  entries,
  progress,
  settings,
  activeTab,
  activeSection,
  onChangeSection,
  onChangeTab,
  onSetBucket,
  onClearBucket,
  onGoHome,
  folders,
  lists,
  onUpdateSettings,
  onToggleFavorite,
  onCreateFolder,
  onRenameFolder,
  onMoveFolder,
  onDeleteFolder,
  onCreateList,
  onRenameList,
  onMoveList,
  onDeleteList,
  onToggleEntryInList,
  onRemoveEntryFromList,
  onReorderListEntries,
  onImportSingleList,
  onRateCard,
  onOpenAddToList,
}) => {
  const [query, setQuery] = useState('');
  const [levelFilter, setLevelFilter] = useState<CEFRLevel | 'all'>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [pageSize, setPageSize] = usePageSize();
  const [page, setPage] = useState(1);
  const listTopRef = useRef<HTMLDivElement | null>(null);

  const counts = useMemo(() => {
    const c: Record<CardBucket, number> = { to_study: 0, to_review: 0, known: 0 };
    for (const e of entries) {
      const b = progress[e.id]?.bucket;
      if (b) c[b] += 1;
    }
    return c;
  }, [entries, progress]);

  const tabEntries = useMemo(() => {
    return entries
      .filter((e) => progress[e.id]?.bucket === activeTab)
      .sort((a, b) => (progress[b.id]?.bucketAt || 0) - (progress[a.id]?.bucketAt || 0));
  }, [activeTab, entries, progress]);

  const filtered = useMemo(() => {
    const q = normalizeText(query);
    return tabEntries.filter((e) => {
      if (levelFilter !== 'all' && e.level !== levelFilter) return false;
      if (q) {
        const hay = normalizeText(
          `${e.term} ${e.trMeaning} ${(e.altMeanings || []).join(' ')} ${e.enDefinition} ${e.exampleEn}`
        );
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [levelFilter, query, tabEntries]);

  useEffect(() => {
    setPage(1);
  }, [activeTab, query, levelFilter, pageSize]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedEntries = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, safePage, pageSize]);

  const activeMeta = TABS.find((t) => t.id === activeTab) || TABS[0];

  return (
    <div className="space-y-5 animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold text-[#14181F] dark:text-[#EDF1F7]">
            Listelerim
          </h1>
          <p className="text-xs text-[#526071] dark:text-[#94A3B8] mt-1">
            {activeSection === 'buckets'
              ? 'Bu listelerdeki kartlar rastgele akışta tekrar görünmez. Listeden çıkarırsan rastgeleye geri döner.'
              : 'Kendi klasör ağacını ve kelime listelerini oluştur, düzenle ve slayt gösterisi ile çalış.'}
          </p>
        </div>

        {activeSection === 'buckets' && tabEntries.length > 0 && (
          confirmClear ? (
            <div className="inline-flex items-center gap-2 self-start sm:self-auto">
              <button
                type="button"
                onClick={() => {
                  onClearBucket(activeTab);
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
              Bu Listeyi Temizle
            </button>
          )
        )}
      </div>

      {/* Top Section Switcher */}
      <div className="inline-grid grid-cols-2 w-full sm:w-auto gap-1 p-1 rounded-xl bg-[#EBEEF2] dark:bg-[#19212C]">
        <button
          type="button"
          onClick={() => onChangeSection('buckets')}
          className={`inline-flex items-center justify-center gap-2 min-h-[40px] px-4 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
            activeSection === 'buckets'
              ? 'bg-white dark:bg-[#273241] text-[#14181F] dark:text-[#EDF1F7] shadow-sm'
              : 'text-[#526071] dark:text-[#94A3B8] hover:text-[#14181F] dark:hover:text-[#EDF1F7]'
          }`}
        >
          <ListChecks className="w-3.5 h-3.5 shrink-0" />
          <span>Durum Listeleri</span>
          <span className="font-mono text-[11px] tabular-nums opacity-75">
            {counts.to_study + counts.to_review + counts.known}
          </span>
        </button>
        <button
          type="button"
          onClick={() => onChangeSection('custom')}
          className={`inline-flex items-center justify-center gap-2 min-h-[40px] px-4 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
            activeSection === 'custom'
              ? 'bg-white dark:bg-[#273241] text-[#14181F] dark:text-[#EDF1F7] shadow-sm'
              : 'text-[#526071] dark:text-[#94A3B8] hover:text-[#14181F] dark:hover:text-[#EDF1F7]'
          }`}
        >
          <FolderTree className="w-3.5 h-3.5 shrink-0" />
          <span>Özel Listelerim</span>
          <span className="font-mono text-[11px] tabular-nums opacity-75">{lists.length}</span>
        </button>
      </div>

      {activeSection === 'custom' ? (
        <CustomListsView
          entries={entries}
          progress={progress}
          settings={settings}
          folders={folders}
          lists={lists}
          onUpdateSettings={onUpdateSettings}
          onToggleFavorite={onToggleFavorite}
          onCreateFolder={onCreateFolder}
          onRenameFolder={onRenameFolder}
          onMoveFolder={onMoveFolder}
          onDeleteFolder={onDeleteFolder}
          onCreateList={onCreateList}
          onRenameList={onRenameList}
          onMoveList={onMoveList}
          onDeleteList={onDeleteList}
          onToggleEntryInList={onToggleEntryInList}
          onRemoveEntryFromList={onRemoveEntryFromList}
          onReorderListEntries={onReorderListEntries}
          onImportSingleList={onImportSingleList}
          onRateCard={onRateCard}
          onOpenAddToList={onOpenAddToList}
        />
      ) : (
        <>
      {/* 3 Bucket Tabs */}
      <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#EBEEF2] dark:bg-[#19212C]">
        {TABS.map(({ id, label, Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => {
                onChangeTab(id);
                setConfirmClear(false);
                setExpandedId(null);
              }}
              className={`inline-flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 min-h-[48px] sm:min-h-[42px] px-2 sm:px-3 py-1.5 text-[11px] sm:text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                active
                  ? 'bg-white dark:bg-[#273241] text-[#14181F] dark:text-[#EDF1F7] shadow-sm'
                  : 'text-[#526071] dark:text-[#94A3B8] hover:text-[#14181F] dark:hover:text-[#EDF1F7]'
              }`}
            >
              <Icon className="w-3.5 h-3.5 hidden sm:block shrink-0" />
              <span className="truncate">{label}</span>
              <span className="font-mono text-[11px] tabular-nums opacity-75">
                {counts[id]}
              </span>
            </button>
          );
        })}
      </div>

      {/* Search & Level Filter */}
      {tabEntries.length > 0 && (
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
      {tabEntries.length === 0 ? (
        <div className="text-center py-16 px-6 rounded-2xl bg-white dark:bg-[#161D26] border border-[#E4E7EC] dark:border-[#242F3D] space-y-3">
          <h2 className="text-lg font-semibold text-[#14181F] dark:text-[#EDF1F7]">
            {activeMeta.label} listesi boş
          </h2>
          <p className="text-sm text-[#526071] dark:text-[#94A3B8] max-w-sm mx-auto">
            {activeMeta.emptyText}
          </p>
          <button
            type="button"
            onClick={onGoHome}
            className="mt-2 min-h-[42px] px-5 py-2 rounded-xl bg-[#4F8FF7] text-white text-sm font-semibold hover:bg-[#3674DE] cursor-pointer"
          >
            Rastgele Kartlara Dön
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-12 px-6 rounded-2xl bg-white dark:bg-[#161D26] border border-[#E4E7EC] dark:border-[#242F3D] space-y-2">
          <p className="text-sm text-[#526071] dark:text-[#94A3B8]">
            Aramayla eşleşen kart bulunamadı.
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
                      {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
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
                      {TABS.filter((t) => t.id !== activeTab).map((target) => (
                        <button
                          key={target.id}
                          type="button"
                          onClick={() => onSetBucket(entry.id, target.id)}
                          className="min-h-[36px] px-3 py-1.5 text-xs font-medium rounded-lg border border-[#D4DBE3] dark:border-[#2C3947] bg-white dark:bg-[#161D26] text-[#14181F] dark:text-[#EDF1F7] hover:border-[#4F8FF7] cursor-pointer"
                        >
                          {target.label} listesine taşı
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => onOpenAddToList(entry.id)}
                        className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 text-xs font-medium rounded-lg border border-[#D4DBE3] dark:border-[#2C3947] bg-white dark:bg-[#161D26] text-[#14181F] dark:text-[#EDF1F7] hover:border-[#4F8FF7] cursor-pointer"
                      >
                        <ListPlus className="w-3.5 h-3.5" />
                        Özel listeye ekle
                      </button>
                      <button
                        type="button"
                        onClick={() => onSetBucket(entry.id, null)}
                        className="min-h-[36px] px-3 py-1.5 text-xs font-medium rounded-lg border border-[#E5B8B8] dark:border-[#5C2B2B] text-[#991B1B] dark:text-[#FCA5A5] hover:bg-[#FEF2F2] dark:hover:bg-[#2A1414] cursor-pointer"
                      >
                        Listeden Çıkar (Rastgeleye Dön)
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
        </>
      )}
    </div>
  );
};
