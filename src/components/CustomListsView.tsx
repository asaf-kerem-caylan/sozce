import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Download,
  Folder,
  FolderInput,
  FolderOpen,
  FolderPlus,
  GraduationCap,
  GripVertical,
  List,
  ListOrdered,
  ListPlus,
  MoreVertical,
  Pencil,
  Play,
  Plus,
  Search,
  Trash2,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import { CEFR_LEVELS, ENTRY_TYPES, ENTRY_TYPE_LABELS, normalizeText } from '../data/curriculum';
import {
  computeFolderStats,
  flattenFolderTree,
  getFolderBreadcrumb,
  getListValidCardCount,
  getSubtreeFolderIds,
} from '../lib/customLists';
import { speakEnglish } from '../lib/speech';
import {
  buildSingleListExportPayload,
  exportEntriesToCsv,
  slugifyFilename,
  triggerFileDownload,
  validateSingleListImport,
} from '../lib/storage';
import {
  AppSettings,
  CardProgress,
  CEFRLevel,
  CustomList,
  EntryType,
  ListFolder,
  ReviewRating,
  SingleListExportPayload,
  VocabEntry,
} from '../types';
import { ListSlideshow } from './ListSlideshow';
import { PageSizeSelect, PaginationBar, usePageSize } from './PaginationBar';
import { QuizView } from './QuizView';

interface CustomListsViewProps {
  entries: VocabEntry[];
  progress: Record<string, CardProgress>;
  settings: AppSettings;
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

type ModalState =
  | null
  | { kind: 'create-folder'; parentId: string | null }
  | { kind: 'rename-folder'; folder: ListFolder }
  | { kind: 'move-folder'; folder: ListFolder }
  | { kind: 'delete-folder'; folder: ListFolder }
  | { kind: 'create-list'; folderId: string | null }
  | { kind: 'rename-list'; list: CustomList }
  | { kind: 'move-list'; list: CustomList }
  | { kind: 'delete-list'; list: CustomList }
  | { kind: 'add-cards'; listId: string };

export const CustomListsView: React.FC<CustomListsViewProps> = ({
  entries,
  progress,
  settings,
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
  const [expandedFolders, setExpandedFolders] = useState<Set<string>>(() => new Set());
  const [selectedListId, setSelectedListId] = useState<string | null>(null);
  const [openMenuKey, setOpenMenuKey] = useState<string | null>(null);
  const [modal, setModal] = useState<ModalState>(null);
  const [nameInput, setNameInput] = useState('');
  const [moveTargetId, setMoveTargetId] = useState<string>('');
  const [slideshowState, setSlideshowState] = useState<{
    listId: string;
    mode: 'silent' | 'voiced';
    onlyFiltered: boolean;
  } | null>(null);
  const [quizState, setQuizState] = useState<{
    listId: string;
    onlyFiltered: boolean;
  } | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [reorderMode, setReorderMode] = useState(false);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const [importTargetFolderId, setImportTargetFolderId] = useState<string | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  // List detail filter/pagination
  const [detailQuery, setDetailQuery] = useState('');
  const [detailLevel, setDetailLevel] = useState<CEFRLevel | 'all'>('all');
  const [expandedCardId, setExpandedCardId] = useState<string | null>(null);
  const [pageSize, setPageSize] = usePageSize();
  const [page, setPage] = useState(1);
  const listTopRef = useRef<HTMLDivElement | null>(null);

  // Add-cards picker state
  const [pickerQuery, setPickerQuery] = useState('');
  const [pickerLevel, setPickerLevel] = useState<CEFRLevel | 'all'>('all');
  const [pickerType, setPickerType] = useState<EntryType | 'all'>('all');
  const [pickerLimit, setPickerLimit] = useState(60);

  const nameInputRef = useRef<HTMLInputElement | null>(null);

  const entryById = useMemo(() => {
    const map = new Map<string, VocabEntry>();
    for (const e of entries) map.set(e.id, e);
    return map;
  }, [entries]);

  const validEntryIds = useMemo(() => new Set(entryById.keys()), [entryById]);

  const folderStats = useMemo(
    () => computeFolderStats(folders, lists, validEntryIds),
    [folders, lists, validEntryIds]
  );

  // Group folders & lists by parentId/folderId
  const treeMaps = useMemo(() => {
    const validFolderIds = new Set(folders.map((f) => f.id));
    const foldersByParent = new Map<string | null, ListFolder[]>();
    const listsByFolder = new Map<string | null, CustomList[]>();

    for (const f of folders) {
      const key = f.parentId && validFolderIds.has(f.parentId) ? f.parentId : null;
      const arr = foldersByParent.get(key);
      if (arr) arr.push(f);
      else foldersByParent.set(key, [f]);
    }
    for (const l of lists) {
      const key = l.folderId && validFolderIds.has(l.folderId) ? l.folderId : null;
      const arr = listsByFolder.get(key);
      if (arr) arr.push(l);
      else listsByFolder.set(key, [l]);
    }

    for (const arr of foldersByParent.values()) {
      arr.sort((a, b) => a.name.localeCompare(b.name, 'tr'));
    }
    for (const arr of listsByFolder.values()) {
      arr.sort((a, b) => a.name.localeCompare(b.name, 'tr'));
    }

    return { foldersByParent, listsByFolder };
  }, [folders, lists]);

  const selectedList = useMemo(
    () => (selectedListId ? lists.find((l) => l.id === selectedListId) || null : null),
    [lists, selectedListId]
  );

  // Keep selection valid if list was deleted
  useEffect(() => {
    if (selectedListId && !lists.some((l) => l.id === selectedListId)) {
      setSelectedListId(null);
    }
  }, [lists, selectedListId]);

  // Close action menus on outside click
  useEffect(() => {
    if (!openMenuKey) return;
    const close = () => setOpenMenuKey(null);
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, [openMenuKey]);

  // Focus text input when opening create/rename modal
  useEffect(() => {
    if (
      modal &&
      (modal.kind === 'create-folder' ||
        modal.kind === 'rename-folder' ||
        modal.kind === 'create-list' ||
        modal.kind === 'rename-list')
    ) {
      requestAnimationFrame(() => {
        nameInputRef.current?.focus();
        nameInputRef.current?.select();
      });
    }
  }, [modal]);

  // Close modal or quiz with Escape key
  useEffect(() => {
    if (!modal && !quizState) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (modal) setModal(null);
        else if (quizState) setQuizState(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modal, quizState]);

  // Auto-dismiss feedback toast after 5 seconds
  useEffect(() => {
    if (!feedback) return;
    const t = window.setTimeout(() => setFeedback(null), 5000);
    return () => window.clearTimeout(t);
  }, [feedback]);

  const selectedListEntries = useMemo(() => {
    if (!selectedList) return [];
    const out: VocabEntry[] = [];
    for (const id of selectedList.entryIds) {
      const e = entryById.get(id);
      if (e) out.push(e);
    }
    return out;
  }, [entryById, selectedList]);

  const filteredDetailEntries = useMemo(() => {
    const q = normalizeText(detailQuery);
    return selectedListEntries.filter((e) => {
      if (detailLevel !== 'all' && e.level !== detailLevel) return false;
      if (q) {
        const hay = normalizeText(
          `${e.term} ${e.trMeaning} ${(e.altMeanings || []).join(' ')} ${e.enDefinition} ${e.exampleEn}`
        );
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [detailLevel, detailQuery, selectedListEntries]);

  useEffect(() => {
    setPage(1);
    setExpandedCardId(null);
    setDraggingId(null);
    setDragOverId(null);
  }, [selectedListId, detailQuery, detailLevel, pageSize]);

  const totalPages = Math.max(1, Math.ceil(filteredDetailEntries.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedDetailEntries = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredDetailEntries.slice(start, start + pageSize);
  }, [filteredDetailEntries, pageSize, safePage]);

  const totalCardsAcrossLists = useMemo(() => {
    const uniqueIds = new Set<string>();
    for (const l of lists) {
      for (const id of l.entryIds) {
        if (validEntryIds.has(id)) uniqueIds.add(id);
      }
    }
    return uniqueIds.size;
  }, [lists, validEntryIds]);

  const pickerResults = useMemo(() => {
    if (modal?.kind !== 'add-cards') return [];
    const q = normalizeText(pickerQuery);
    const matches: VocabEntry[] = [];
    for (const e of entries) {
      if (pickerLevel !== 'all' && e.level !== pickerLevel) continue;
      if (pickerType !== 'all' && e.type !== pickerType) continue;
      if (q) {
        const hay = normalizeText(
          `${e.term} ${e.trMeaning} ${(e.altMeanings || []).join(' ')} ${e.topic}`
        );
        if (!hay.includes(q)) continue;
      }
      matches.push(e);
    }
    return matches;
  }, [entries, modal, pickerLevel, pickerQuery, pickerType]);

  const toggleFolder = (folderId: string) => {
    setExpandedFolders((prev) => {
      const next = new Set(prev);
      if (next.has(folderId)) next.delete(folderId);
      else next.add(folderId);
      return next;
    });
  };

  const expandFolder = (folderId: string | null) => {
    if (!folderId) return;
    setExpandedFolders((prev) => {
      if (prev.has(folderId)) return prev;
      const next = new Set(prev);
      next.add(folderId);
      return next;
    });
  };

  const openModal = (next: ModalState) => {
    setOpenMenuKey(null);
    if (!next) {
      setModal(null);
      return;
    }
    if (next.kind === 'create-folder' || next.kind === 'create-list') {
      setNameInput('');
    } else if (next.kind === 'rename-folder') {
      setNameInput(next.folder.name);
    } else if (next.kind === 'rename-list') {
      setNameInput(next.list.name);
    } else if (next.kind === 'move-folder') {
      setMoveTargetId(next.folder.parentId || '');
    } else if (next.kind === 'move-list') {
      setMoveTargetId(next.list.folderId || '');
    } else if (next.kind === 'add-cards') {
      setPickerQuery('');
      setPickerLevel('all');
      setPickerType('all');
      setPickerLimit(60);
    }
    setModal(next);
  };

  const handleSubmitNameModal = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = nameInput.trim();
    if (!trimmed || !modal) return;
    if (modal.kind === 'create-folder') {
      const newId = onCreateFolder(trimmed, modal.parentId);
      expandFolder(modal.parentId);
      expandFolder(newId);
    } else if (modal.kind === 'rename-folder') {
      onRenameFolder(modal.folder.id, trimmed);
    } else if (modal.kind === 'create-list') {
      const newId = onCreateList(trimmed, modal.folderId);
      expandFolder(modal.folderId);
      setSelectedListId(newId);
    } else if (modal.kind === 'rename-list') {
      onRenameList(modal.list.id, trimmed);
    }
    setModal(null);
  };

  const handleSubmitMoveModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!modal) return;
    const target = moveTargetId || null;
    if (modal.kind === 'move-folder') {
      onMoveFolder(modal.folder.id, target);
      expandFolder(target);
    } else if (modal.kind === 'move-list') {
      onMoveList(modal.list.id, target);
      expandFolder(target);
    }
    setModal(null);
  };

  const handleExportListJson = (list: CustomList) => {
    const payload = buildSingleListExportPayload(list, entries);
    const slug = slugifyFilename(list.name);
    triggerFileDownload(
      `sozce-liste-${slug}.json`,
      JSON.stringify(payload, null, 2),
      'application/json'
    );
    setOpenMenuKey(null);
    setFeedback({ kind: 'ok', text: `“${list.name}” listesi JSON olarak indirildi.` });
  };

  const handleExportListCsv = (list: CustomList) => {
    const listEntries: VocabEntry[] = [];
    for (const id of list.entryIds) {
      const e = entryById.get(id);
      if (e) listEntries.push(e);
    }
    const csv = exportEntriesToCsv(listEntries, progress);
    const slug = slugifyFilename(list.name);
    triggerFileDownload(`sozce-liste-${slug}.csv`, csv, 'text/csv;charset=utf-8');
    setOpenMenuKey(null);
    setFeedback({ kind: 'ok', text: `“${list.name}” listesi CSV (Anki/Excel uyumlu) olarak indirildi.` });
  };

  const triggerImportList = (folderId: string | null) => {
    setOpenMenuKey(null);
    setImportTargetFolderId(folderId);
    requestAnimationFrame(() => importInputRef.current?.click());
  };

  const handleImportFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = validateSingleListImport(JSON.parse(text));
      if (!parsed) {
        setFeedback({
          kind: 'err',
          text: 'Geçersiz liste dosyası. Lütfen bir Sözce tekil liste JSON dosyası seç.',
        });
      } else {
        const res = onImportSingleList(parsed, importTargetFolderId);
        expandFolder(importTargetFolderId);
        setSelectedListId(res.listId);
        setDetailQuery('');
        setDetailLevel('all');
        setFeedback({
          kind: 'ok',
          text:
            res.addedCustomCount > 0
              ? `“${parsed.name}” içe aktarıldı (${res.cardCount} kart, ${res.addedCustomCount} yeni kişisel kart).`
              : `“${parsed.name}” içe aktarıldı (${res.cardCount} kart).`,
        });
      }
    } catch {
      setFeedback({ kind: 'err', text: 'Dosya okunamadı. Geçerli bir JSON dosyası seç.' });
    } finally {
      if (importInputRef.current) importInputRef.current.value = '';
    }
  };

  const reorderByIds = (list: CustomList, fromId: string, toId: string) => {
    if (fromId === toId) return;
    const ids = [...list.entryIds];
    const fromIdx = ids.indexOf(fromId);
    const toIdx = ids.indexOf(toId);
    if (fromIdx === -1 || toIdx === -1) return;
    const [moved] = ids.splice(fromIdx, 1);
    ids.splice(toIdx, 0, moved);
    onReorderListEntries(list.id, ids);
  };

  const moveEntryByStep = (list: CustomList, entryId: string, direction: -1 | 1) => {
    const validOrder = selectedListEntries.map((e) => e.id);
    const idx = validOrder.indexOf(entryId);
    const targetIdx = idx + direction;
    if (idx === -1 || targetIdx < 0 || targetIdx >= validOrder.length) return;
    const [moved] = validOrder.splice(idx, 1);
    validOrder.splice(targetIdx, 0, moved);
    // Keep any unknown IDs at the end safely
    const validSet = new Set(validOrder);
    const extras = list.entryIds.filter((id) => !validSet.has(id));
    onReorderListEntries(list.id, [...validOrder, ...extras]);
  };

  const renderFolderNode = (folder: ListFolder, depth: number, visited: Set<string>): React.ReactNode => {
    if (visited.has(folder.id)) return null;
    const nextVisited = new Set(visited);
    nextVisited.add(folder.id);

    const isOpen = expandedFolders.has(folder.id);
    const childFolders = treeMaps.foldersByParent.get(folder.id) || [];
    const childLists = treeMaps.listsByFolder.get(folder.id) || [];
    const stats = folderStats.get(folder.id) || { cardCount: 0, listCount: 0 };
    const menuKey = `fld:${folder.id}`;
    const menuOpen = openMenuKey === menuKey;

    return (
      <div key={folder.id} className="select-none">
        <div
          className="relative group flex items-center justify-between gap-1.5 py-2 pr-2 rounded-lg hover:bg-[#F3F6FA] dark:hover:bg-[#1B2430] transition-colors"
          style={{ paddingLeft: `${8 + depth * 14}px` }}
        >
          <button
            type="button"
            onClick={() => toggleFolder(folder.id)}
            aria-expanded={isOpen}
            className="flex-1 min-w-0 flex items-center gap-1.5 text-left cursor-pointer"
          >
            {isOpen ? (
              <ChevronDown className="w-3.5 h-3.5 text-[#64748B] shrink-0" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5 text-[#64748B] shrink-0" />
            )}
            {isOpen ? (
              <FolderOpen className="w-4 h-4 text-[#4F8FF7] dark:text-[#74A8FA] shrink-0" />
            ) : (
              <Folder className="w-4 h-4 text-[#4F8FF7] dark:text-[#74A8FA] shrink-0" />
            )}
            <span className="text-sm font-medium text-[#14181F] dark:text-[#EDF1F7] truncate">
              {folder.name}
            </span>
          </button>

          <div className="flex items-center gap-1 shrink-0">
            <span
              className="font-mono text-[11px] tabular-nums text-[#526071] dark:text-[#94A3B8] px-1.5 py-0.5 rounded bg-[#EBEEF2] dark:bg-[#222C38]"
              title={`${stats.listCount} liste · toplam ${stats.cardCount} kart`}
            >
              {stats.cardCount}
            </span>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setOpenMenuKey(menuOpen ? null : menuKey);
              }}
              aria-label={`${folder.name} klasör işlemleri`}
              className="min-h-[30px] min-w-[28px] flex items-center justify-center rounded-md text-[#64748B] dark:text-[#8E9CAD] hover:bg-[#E4E9F0] dark:hover:bg-[#283342] cursor-pointer"
            >
              <MoreVertical className="w-3.5 h-3.5" />
            </button>
          </div>

          {menuOpen && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="absolute right-2 top-9 z-30 w-48 py-1 rounded-xl bg-white dark:bg-[#1A222E] border border-[#DCE2E9] dark:border-[#2C3947] shadow-lg text-xs"
            >
              <button
                type="button"
                onClick={() => openModal({ kind: 'create-list', folderId: folder.id })}
                className="w-full flex items-center gap-2 px-3 py-2 text-left text-[#14181F] dark:text-[#EDF1F7] hover:bg-[#F3F6FA] dark:hover:bg-[#232F3E] cursor-pointer"
              >
                <ListPlus className="w-3.5 h-3.5 text-[#4F8FF7]" />
                İçine liste ekle
              </button>
              <button
                type="button"
                onClick={() => openModal({ kind: 'create-folder', parentId: folder.id })}
                className="w-full flex items-center gap-2 px-3 py-2 text-left text-[#14181F] dark:text-[#EDF1F7] hover:bg-[#F3F6FA] dark:hover:bg-[#232F3E] cursor-pointer"
              >
                <FolderPlus className="w-3.5 h-3.5 text-[#4F8FF7]" />
                Alt klasör ekle
              </button>
              <button
                type="button"
                onClick={() => triggerImportList(folder.id)}
                className="w-full flex items-center gap-2 px-3 py-2 text-left text-[#14181F] dark:text-[#EDF1F7] hover:bg-[#F3F6FA] dark:hover:bg-[#232F3E] cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5 text-[#4F8FF7]" />
                JSON liste içe aktar
              </button>
              <div className="my-1 border-t border-[#EBEEF2] dark:border-[#242F3D]" />
              <button
                type="button"
                onClick={() => openModal({ kind: 'rename-folder', folder })}
                className="w-full flex items-center gap-2 px-3 py-2 text-left text-[#14181F] dark:text-[#EDF1F7] hover:bg-[#F3F6FA] dark:hover:bg-[#232F3E] cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5 text-[#64748B]" />
                Yeniden adlandır
              </button>
              <button
                type="button"
                onClick={() => openModal({ kind: 'move-folder', folder })}
                className="w-full flex items-center gap-2 px-3 py-2 text-left text-[#14181F] dark:text-[#EDF1F7] hover:bg-[#F3F6FA] dark:hover:bg-[#232F3E] cursor-pointer"
              >
                <FolderInput className="w-3.5 h-3.5 text-[#64748B]" />
                Klasörü taşı
              </button>
              <button
                type="button"
                onClick={() => openModal({ kind: 'delete-folder', folder })}
                className="w-full flex items-center gap-2 px-3 py-2 text-left text-[#991B1B] dark:text-[#FCA5A5] hover:bg-[#FEF2F2] dark:hover:bg-[#2A1414] cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Klasörü sil
              </button>
            </div>
          )}
        </div>

        {isOpen && (
          <div className="space-y-0.5">
            {childFolders.map((cf) => renderFolderNode(cf, depth + 1, nextVisited))}
            {childLists.map((cl) => renderListNode(cl, depth + 1))}
            {childFolders.length === 0 && childLists.length === 0 && (
              <p
                className="text-[11px] text-[#7D8B9B] dark:text-[#64748B] py-1.5 italic"
                style={{ paddingLeft: `${30 + depth * 14}px` }}
              >
                Boş klasör
              </p>
            )}
          </div>
        )}
      </div>
    );
  };

  const renderListNode = (list: CustomList, depth: number) => {
    const active = selectedListId === list.id;
    const count = getListValidCardCount(list, validEntryIds);
    const menuKey = `lst:${list.id}`;
    const menuOpen = openMenuKey === menuKey;

    return (
      <div
        key={list.id}
        className={`relative flex items-center justify-between gap-1.5 py-2 pr-2 rounded-lg transition-colors ${
          active
            ? 'bg-[#EEF4FE] dark:bg-[#15253E] text-[#14181F] dark:text-[#EDF1F7]'
            : 'hover:bg-[#F3F6FA] dark:hover:bg-[#1B2430]'
        }`}
        style={{ paddingLeft: `${10 + depth * 14}px` }}
      >
        <button
          type="button"
          onClick={() => {
            setSelectedListId(list.id);
            setDetailQuery('');
            setDetailLevel('all');
          }}
          className="flex-1 min-w-0 flex items-center gap-2 text-left cursor-pointer"
        >
          <List
            className={`w-4 h-4 shrink-0 ${
              active ? 'text-[#357ABD] dark:text-[#85B4FB]' : 'text-[#6366F1] dark:text-[#818CF8]'
            }`}
          />
          <span
            className={`text-sm truncate ${
              active
                ? 'font-semibold text-[#1D4ED8] dark:text-[#93C5FD]'
                : 'font-medium text-[#14181F] dark:text-[#EDF1F7]'
            }`}
          >
            {list.name}
          </span>
        </button>

        <div className="flex items-center gap-1 shrink-0">
          {count > 0 && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setSlideshowState({ listId: list.id, mode: 'silent', onlyFiltered: false });
              }}
              title="Slayt gösterisi başlat"
              aria-label={`${list.name} slayt gösterisini başlat`}
              className="min-h-[28px] min-w-[28px] flex items-center justify-center rounded-md text-[#357ABD] dark:text-[#85B4FB] hover:bg-[#DCE9FD] dark:hover:bg-[#1E3458] cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" fill="currentColor" />
            </button>
          )}
          <span className="font-mono text-[11px] tabular-nums text-[#526071] dark:text-[#94A3B8] min-w-[1.5rem] text-right">
            {count}
          </span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setOpenMenuKey(menuOpen ? null : menuKey);
            }}
            aria-label={`${list.name} liste işlemleri`}
            className="min-h-[30px] min-w-[28px] flex items-center justify-center rounded-md text-[#64748B] dark:text-[#8E9CAD] hover:bg-[#E4E9F0] dark:hover:bg-[#283342] cursor-pointer"
          >
            <MoreVertical className="w-3.5 h-3.5" />
          </button>
        </div>

        {menuOpen && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute right-2 top-9 z-30 w-44 py-1 rounded-xl bg-white dark:bg-[#1A222E] border border-[#DCE2E9] dark:border-[#2C3947] shadow-lg text-xs"
          >
            {count > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenuKey(null);
                    setSlideshowState({ listId: list.id, mode: 'voiced', onlyFiltered: false });
                  }}
                  className="w-full flex items-center gap-2 px-3 py-2 text-left text-[#14181F] dark:text-[#EDF1F7] hover:bg-[#F3F6FA] dark:hover:bg-[#232F3E] cursor-pointer"
                >
                  <Volume2 className="w-3.5 h-3.5 text-[#4F8FF7]" />
                  Sesli slayt başlat
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenuKey(null);
                    setQuizState({ listId: list.id, onlyFiltered: false });
                  }}
                  className="w-full flex items-center gap-2 px-3 py-2 text-left text-[#14181F] dark:text-[#EDF1F7] hover:bg-[#F3F6FA] dark:hover:bg-[#232F3E] cursor-pointer"
                >
                  <GraduationCap className="w-3.5 h-3.5 text-[#6366F1]" />
                  Quiz başlat
                </button>
                <button
                  type="button"
                  onClick={() => handleExportListJson(list)}
                  className="w-full flex items-center gap-2 px-3 py-2 text-left text-[#14181F] dark:text-[#EDF1F7] hover:bg-[#F3F6FA] dark:hover:bg-[#232F3E] cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-[#64748B]" />
                  JSON indir
                </button>
                <button
                  type="button"
                  onClick={() => handleExportListCsv(list)}
                  className="w-full flex items-center gap-2 px-3 py-2 text-left text-[#14181F] dark:text-[#EDF1F7] hover:bg-[#F3F6FA] dark:hover:bg-[#232F3E] cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-[#64748B]" />
                  CSV indir
                </button>
                <div className="my-1 border-t border-[#EBEEF2] dark:border-[#242F3D]" />
              </>
            )}
            <button
              type="button"
              onClick={() => openModal({ kind: 'rename-list', list })}
              className="w-full flex items-center gap-2 px-3 py-2 text-left text-[#14181F] dark:text-[#EDF1F7] hover:bg-[#F3F6FA] dark:hover:bg-[#232F3E] cursor-pointer"
            >
              <Pencil className="w-3.5 h-3.5 text-[#64748B]" />
              Yeniden adlandır
            </button>
            <button
              type="button"
              onClick={() => openModal({ kind: 'move-list', list })}
              className="w-full flex items-center gap-2 px-3 py-2 text-left text-[#14181F] dark:text-[#EDF1F7] hover:bg-[#F3F6FA] dark:hover:bg-[#232F3E] cursor-pointer"
            >
              <FolderInput className="w-3.5 h-3.5 text-[#64748B]" />
              Listeyi taşı
            </button>
            <button
              type="button"
              onClick={() => openModal({ kind: 'delete-list', list })}
              className="w-full flex items-center gap-2 px-3 py-2 text-left text-[#991B1B] dark:text-[#FCA5A5] hover:bg-[#FEF2F2] dark:hover:bg-[#2A1414] cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Listeyi sil
            </button>
          </div>
        )}
      </div>
    );
  };

  const rootFolders = treeMaps.foldersByParent.get(null) || [];
  const rootLists = treeMaps.listsByFolder.get(null) || [];
  const selectedBreadcrumb = selectedList ? getFolderBreadcrumb(folders, selectedList.folderId) : [];

  const moveOptions = useMemo(() => {
    if (modal?.kind === 'move-folder') {
      const excluded = getSubtreeFolderIds(folders, modal.folder.id);
      return flattenFolderTree(folders, excluded);
    }
    return flattenFolderTree(folders);
  }, [folders, modal]);

  const activeSlideshowEntries = useMemo(() => {
    if (!slideshowState) return [];
    const targetList = lists.find((l) => l.id === slideshowState.listId);
    if (!targetList) return [];
    if (slideshowState.onlyFiltered && selectedList?.id === targetList.id) {
      return filteredDetailEntries;
    }
    const out: VocabEntry[] = [];
    for (const id of targetList.entryIds) {
      const e = entryById.get(id);
      if (e) out.push(e);
    }
    return out;
  }, [entryById, filteredDetailEntries, lists, selectedList, slideshowState]);

  const activeSlideshowTitle = useMemo(() => {
    if (!slideshowState) return '';
    return lists.find((l) => l.id === slideshowState.listId)?.name || 'Liste';
  }, [lists, slideshowState]);

  const activeQuizEntries = useMemo(() => {
    if (!quizState) return [];
    const targetList = lists.find((l) => l.id === quizState.listId);
    if (!targetList) return [];
    if (quizState.onlyFiltered && selectedList?.id === targetList.id) {
      return filteredDetailEntries;
    }
    const out: VocabEntry[] = [];
    for (const id of targetList.entryIds) {
      const e = entryById.get(id);
      if (e) out.push(e);
    }
    return out;
  }, [entryById, filteredDetailEntries, lists, quizState, selectedList]);

  const activeQuizTitle = useMemo(() => {
    if (!quizState) return '';
    return lists.find((l) => l.id === quizState.listId)?.name || 'Liste';
  }, [lists, quizState]);

  const isFilteredDetail = Boolean(detailQuery.trim() || detailLevel !== 'all');
  const canReorder = !isFilteredDetail && selectedListEntries.length > 1;

  return (
    <div className="space-y-4">
      <input
        ref={importInputRef}
        type="file"
        accept="application/json,.json"
        onChange={handleImportFileChange}
        className="hidden"
      />

      {feedback && (
        <div
          role="status"
          className={`flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl border text-xs font-medium animate-fade-in ${
            feedback.kind === 'ok'
              ? 'border-[#B5DAC6] dark:border-[#1E4A35] bg-[#ECFDF5] dark:bg-[#0F291E] text-[#065F46] dark:text-[#6EE7B7]'
              : 'border-[#E5B8B8] dark:border-[#5C2B2B] bg-[#FEF2F2] dark:bg-[#2A1414] text-[#991B1B] dark:text-[#FCA5A5]'
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="opacity-70 hover:opacity-100 cursor-pointer shrink-0"
            aria-label="Bildirimi kapat"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main Split Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Folder Tree & Lists Sidebar */}
        <section
          className={`lg:col-span-5 xl:col-span-4 rounded-2xl bg-white dark:bg-[#161D26] border border-[#E4E7EC] dark:border-[#242F3D] overflow-visible ${
            selectedList ? 'hidden lg:block' : 'block'
          }`}
        >
          <div className="p-3.5 sm:p-4 border-b border-[#EBEEF2] dark:border-[#222C38] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-[#14181F] dark:text-[#EDF1F7]">
                  Klasörler ve listeler
                </h2>
                <p className="text-[11px] text-[#64748B] dark:text-[#8E9CAD] font-mono tabular-nums mt-0.5">
                  {folders.length} klasör · {lists.length} liste · {totalCardsAcrossLists} benzersiz kart
                </p>
              </div>
              {folders.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    if (expandedFolders.size === folders.length) {
                      setExpandedFolders(new Set());
                    } else {
                      setExpandedFolders(new Set(folders.map((f) => f.id)));
                    }
                  }}
                  className="text-[11px] font-medium text-[#357ABD] dark:text-[#85B4FB] hover:underline shrink-0 cursor-pointer"
                >
                  {expandedFolders.size === folders.length ? 'Daralt' : 'Tümünü aç'}
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => openModal({ kind: 'create-folder', parentId: null })}
                className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-2.5 rounded-xl border border-[#D4DBE3] dark:border-[#2C3947] bg-[#FAFBFD] dark:bg-[#121820] text-xs font-medium text-[#14181F] dark:text-[#EDF1F7] hover:border-[#4F8FF7] cursor-pointer"
              >
                <FolderPlus className="w-3.5 h-3.5 text-[#4F8FF7]" />
                Yeni Klasör
              </button>
              <button
                type="button"
                onClick={() => openModal({ kind: 'create-list', folderId: null })}
                className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-2.5 rounded-xl bg-[#4F8FF7] text-white text-xs font-semibold hover:bg-[#3674DE] cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Yeni Liste
              </button>
            </div>
            <button
              type="button"
              onClick={() => triggerImportList(null)}
              className="w-full inline-flex items-center justify-center gap-1.5 min-h-[36px] px-2.5 rounded-xl border border-dashed border-[#CBD5E1] dark:border-[#324052] text-xs font-medium text-[#526071] dark:text-[#94A3B8] hover:border-[#4F8FF7] hover:text-[#357ABD] dark:hover:text-[#85B4FB] cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              JSON Liste İçe Aktar
            </button>
          </div>

          <div className="p-2.5 space-y-0.5 min-h-[160px]">
            {rootFolders.length === 0 && rootLists.length === 0 ? (
              <div className="text-center py-10 px-4 space-y-2">
                <Folder className="w-8 h-8 text-[#94A3B8] dark:text-[#4B5B70] mx-auto" />
                <p className="text-sm font-medium text-[#14181F] dark:text-[#EDF1F7]">
                  Henüz özel listen yok
                </p>
                <p className="text-xs text-[#64748B] dark:text-[#8E9CAD]">
                  Kendi konu klasörlerini ve kelime listelerini oluşturup kartlarını düzenli grupla.
                </p>
              </div>
            ) : (
              <>
                {rootFolders.map((f) => renderFolderNode(f, 0, new Set()))}
                {rootLists.map((l) => renderListNode(l, 0))}
              </>
            )}
          </div>
        </section>

        {/* List Detail Panel */}
        <section
          className={`lg:col-span-7 xl:col-span-8 space-y-4 ${
            selectedList ? 'block' : 'hidden lg:block'
          }`}
        >
          {!selectedList ? (
            <div className="rounded-2xl bg-white dark:bg-[#161D26] border border-[#E4E7EC] dark:border-[#242F3D] py-20 px-6 text-center space-y-3">
              <div className="w-11 h-11 rounded-full bg-[#EEF4FE] dark:bg-[#15253E] text-[#4F8FF7] dark:text-[#74A8FA] mx-auto flex items-center justify-center">
                <List className="w-5 h-5" />
              </div>
              <h2 className="text-lg font-semibold text-[#14181F] dark:text-[#EDF1F7]">
                Bir liste seç
              </h2>
              <p className="text-sm text-[#526071] dark:text-[#94A3B8] max-w-sm mx-auto">
                Soldaki klasör ağacından bir listeyi seçerek kartları düzenleyebilir veya slayt gösterisi başlatabilirsin.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Back button on mobile */}
              <button
                type="button"
                onClick={() => setSelectedListId(null)}
                className="lg:hidden inline-flex items-center gap-1.5 text-xs font-medium text-[#357ABD] dark:text-[#85B4FB] cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                Klasör ve listelere dön
              </button>

              {/* Detail Header Card */}
              <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#161D26] border border-[#E4E7EC] dark:border-[#242F3D] space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    {selectedBreadcrumb.length > 0 && (
                      <p className="text-[11px] text-[#64748B] dark:text-[#8E9CAD] flex items-center flex-wrap gap-1">
                        <Folder className="w-3 h-3 shrink-0" />
                        {selectedBreadcrumb.map((f, idx) => (
                          <span key={f.id} className="inline-flex items-center gap-1">
                            {idx > 0 && <span aria-hidden="true">/</span>}
                            <span>{f.name}</span>
                          </span>
                        ))}
                      </p>
                    )}
                    <div className="flex items-baseline gap-2.5 flex-wrap">
                      <h2 className="text-xl sm:text-2xl font-semibold text-[#14181F] dark:text-[#EDF1F7] break-words">
                        {selectedList.name}
                      </h2>
                      <span className="font-mono text-xs tabular-nums px-2 py-0.5 rounded-md bg-[#EEF4FE] dark:bg-[#15253E] text-[#357ABD] dark:text-[#85B4FB]">
                        {selectedListEntries.length} kart
                      </span>
                    </div>
                  </div>

                  {/* Quick List Management */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => openModal({ kind: 'rename-list', list: selectedList })}
                      title="Yeniden adlandır"
                      aria-label="Listeyi yeniden adlandır"
                      className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg border border-[#D4DBE3] dark:border-[#2C3947] text-[#526071] dark:text-[#94A3B8] hover:border-[#4F8FF7] cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => openModal({ kind: 'move-list', list: selectedList })}
                      title="Başka klasöre taşı"
                      aria-label="Listeyi taşı"
                      className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg border border-[#D4DBE3] dark:border-[#2C3947] text-[#526071] dark:text-[#94A3B8] hover:border-[#4F8FF7] cursor-pointer"
                    >
                      <FolderInput className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => openModal({ kind: 'delete-list', list: selectedList })}
                      title="Listeyi sil"
                      aria-label="Listeyi sil"
                      className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg border border-[#E5B8B8] dark:border-[#5C2B2B] text-[#991B1B] dark:text-[#FCA5A5] hover:bg-[#FEF2F2] dark:hover:bg-[#2A1414] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Primary Actions: Slideshow, Quiz, Add Cards, Reorder & Export */}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={filteredDetailEntries.length === 0}
                    onClick={() =>
                      setSlideshowState({
                        listId: selectedList.id,
                        mode: 'silent',
                        onlyFiltered: isFilteredDetail,
                      })
                    }
                    className="inline-flex items-center gap-1.5 min-h-[40px] px-4 rounded-xl bg-[#4F8FF7] text-white text-xs font-semibold hover:bg-[#3674DE] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5" fill="currentColor" />
                    Slayt Başlat
                  </button>

                  <button
                    type="button"
                    disabled={filteredDetailEntries.length === 0}
                    onClick={() =>
                      setSlideshowState({
                        listId: selectedList.id,
                        mode: 'voiced',
                        onlyFiltered: isFilteredDetail,
                      })
                    }
                    className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-xl border border-[#BED6FC] dark:border-[#264575] bg-[#EEF4FE] dark:bg-[#15253E] text-[#357ABD] dark:text-[#85B4FB] text-xs font-semibold hover:border-[#4F8FF7] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                  >
                    <Volume2 className="w-3.5 h-3.5" />
                    Sesli Slayt
                  </button>

                  <button
                    type="button"
                    disabled={filteredDetailEntries.length === 0}
                    onClick={() =>
                      setQuizState({
                        listId: selectedList.id,
                        onlyFiltered: isFilteredDetail,
                      })
                    }
                    className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-xl border border-[#C7D2FE] dark:border-[#373E6E] bg-[#F0F1FE] dark:bg-[#1C213B] text-[#4338CA] dark:text-[#A5B4FC] text-xs font-semibold hover:border-[#6366F1] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                  >
                    <GraduationCap className="w-3.5 h-3.5" />
                    Quiz
                  </button>

                  <button
                    type="button"
                    onClick={() => openModal({ kind: 'add-cards', listId: selectedList.id })}
                    className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-xl border border-[#D4DBE3] dark:border-[#2C3947] bg-white dark:bg-[#121820] text-[#14181F] dark:text-[#EDF1F7] text-xs font-medium hover:border-[#4F8FF7] cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Kart Ekle
                  </button>

                  {selectedListEntries.length > 1 && (
                    <button
                      type="button"
                      disabled={isFilteredDetail}
                      onClick={() => setReorderMode((v) => !v)}
                      title={
                        isFilteredDetail
                          ? 'Sıralamak için arama ve seviye filtresini temizle'
                          : 'Kartların sırasını sürükleyerek veya oklarla değiştir'
                      }
                      className={`inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-xl border text-xs font-medium disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer ${
                        reorderMode && !isFilteredDetail
                          ? 'border-[#4F8FF7] bg-[#EEF4FE] dark:bg-[#15253E] text-[#357ABD] dark:text-[#85B4FB]'
                          : 'border-[#D4DBE3] dark:border-[#2C3947] bg-white dark:bg-[#121820] text-[#526071] dark:text-[#94A3B8] hover:border-[#4F8FF7]'
                      }`}
                    >
                      <ListOrdered className="w-3.5 h-3.5" />
                      {reorderMode && !isFilteredDetail ? 'Sıralama Açık' : 'Sırala'}
                    </button>
                  )}

                  {selectedListEntries.length > 0 && (
                    <div className="inline-flex items-center gap-1.5 sm:ml-auto">
                      <button
                        type="button"
                        onClick={() => handleExportListJson(selectedList)}
                        title="Bu listeyi JSON olarak dışa aktar (paylaşmak veya yedeklemek için)"
                        className="inline-flex items-center gap-1 min-h-[36px] px-2.5 rounded-lg border border-[#D4DBE3] dark:border-[#2C3947] text-[11px] font-medium text-[#526071] dark:text-[#94A3B8] hover:border-[#4F8FF7] hover:text-[#14181F] dark:hover:text-[#EDF1F7] cursor-pointer"
                      >
                        <Download className="w-3 h-3" />
                        JSON
                      </button>
                      <button
                        type="button"
                        onClick={() => handleExportListCsv(selectedList)}
                        title="Bu listeyi Anki/Excel uyumlu CSV olarak indir"
                        className="inline-flex items-center gap-1 min-h-[36px] px-2.5 rounded-lg border border-[#D4DBE3] dark:border-[#2C3947] text-[11px] font-medium text-[#526071] dark:text-[#94A3B8] hover:border-[#4F8FF7] hover:text-[#14181F] dark:hover:text-[#EDF1F7] cursor-pointer"
                      >
                        <Download className="w-3 h-3" />
                        CSV
                      </button>
                    </div>
                  )}
                </div>

                {reorderMode && !isFilteredDetail && (
                  <p className="text-[11px] text-[#357ABD] dark:text-[#85B4FB] bg-[#EEF4FE] dark:bg-[#15253E] px-3 py-2 rounded-lg">
                    Kartları tutamaktan sürükleyip bırakabilir veya sağdaki ↑ / ↓ oklarıyla sırasını değiştirebilirsin. Slayt gösterisi bu sırayı kullanır.
                  </p>
                )}
              </div>

              {/* Search & Level Filter */}
              {selectedListEntries.length > 0 && (
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <div className="relative flex-1">
                    <Search
                      className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#64748B] dark:text-[#8E9CAD]"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={detailQuery}
                      onChange={(e) => setDetailQuery(e.target.value)}
                      placeholder="Bu listede ara..."
                      className="w-full min-h-[40px] pl-10 pr-9 py-2 text-sm rounded-xl border border-[#D4DBE3] dark:border-[#2A3644] bg-white dark:bg-[#161D26] text-[#14181F] dark:text-[#EDF1F7] placeholder:text-[#7D8B9B] focus:border-[#4F8FF7]"
                    />
                    {detailQuery && (
                      <button
                        type="button"
                        onClick={() => setDetailQuery('')}
                        className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[28px] min-w-[28px] flex items-center justify-center rounded-lg text-[#64748B] cursor-pointer"
                        aria-label="Aramayı temizle"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <select
                      aria-label="Seviye filtresi"
                      value={detailLevel}
                      onChange={(e) => setDetailLevel(e.target.value as CEFRLevel | 'all')}
                      className="flex-1 sm:flex-initial min-h-[40px] px-3 py-1.5 text-xs font-medium rounded-xl border border-[#D4DBE3] dark:border-[#2A3644] bg-white dark:bg-[#161D26] text-[#14181F] dark:text-[#EDF1F7]"
                    >
                      <option value="all">Tüm seviyeler</option>
                      {CEFR_LEVELS.map((l) => (
                        <option key={l} value={l}>
                          {l}
                        </option>
                      ))}
                    </select>
                    <PageSizeSelect value={pageSize} onChange={setPageSize} className="min-h-[40px] rounded-xl px-3" />
                  </div>
                </div>
              )}

              {/* Card Rows */}
              {selectedListEntries.length === 0 ? (
                <div className="text-center py-14 px-6 rounded-2xl bg-white dark:bg-[#161D26] border border-[#E4E7EC] dark:border-[#242F3D] space-y-3">
                  <p className="text-sm text-[#526071] dark:text-[#94A3B8]">
                    Bu liste henüz boş. 10.000 kartlık havuzdan istediğin kartları ekleyebilirsin.
                  </p>
                  <button
                    type="button"
                    onClick={() => openModal({ kind: 'add-cards', listId: selectedList.id })}
                    className="min-h-[40px] px-5 rounded-xl bg-[#4F8FF7] text-white text-xs font-semibold hover:bg-[#3674DE] cursor-pointer"
                  >
                    + İlk Kartı Ekle
                  </button>
                </div>
              ) : filteredDetailEntries.length === 0 ? (
                <div className="text-center py-10 px-6 rounded-2xl bg-white dark:bg-[#161D26] border border-[#E4E7EC] dark:border-[#242F3D] space-y-2">
                  <p className="text-sm text-[#526071] dark:text-[#94A3B8]">
                    Aramayla eşleşen kart bulunamadı.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setDetailQuery('');
                      setDetailLevel('all');
                    }}
                    className="text-xs font-medium text-[#357ABD] dark:text-[#85B4FB] cursor-pointer"
                  >
                    Filtreleri temizle
                  </button>
                </div>
              ) : (
                <div ref={listTopRef} className="space-y-3 scroll-mt-[62px]">
                  <div className="rounded-xl bg-white dark:bg-[#161D26] border border-[#E4E7EC] dark:border-[#242F3D] divide-y divide-[#EBEEF2] dark:divide-[#222C38] overflow-hidden">
                    {pagedDetailEntries.map((entry, rowIdx) => {
                      const isExpanded = expandedCardId === entry.id;
                      const globalIdx = (safePage - 1) * pageSize + rowIdx;
                      const isDragging = draggingId === entry.id;
                      const isDragOver = dragOverId === entry.id && draggingId !== entry.id;
                      return (
                        <div
                          key={entry.id}
                          draggable={canReorder}
                          onDragStart={(e) => {
                            if (!canReorder) return;
                            setDraggingId(entry.id);
                            e.dataTransfer.effectAllowed = 'move';
                            e.dataTransfer.setData('text/plain', entry.id);
                          }}
                          onDragOver={(e) => {
                            if (!canReorder || !draggingId || draggingId === entry.id) return;
                            e.preventDefault();
                            e.dataTransfer.dropEffect = 'move';
                            setDragOverId(entry.id);
                          }}
                          onDragLeave={() => {
                            if (dragOverId === entry.id) setDragOverId(null);
                          }}
                          onDrop={(e) => {
                            if (!canReorder) return;
                            e.preventDefault();
                            const sourceId = draggingId || e.dataTransfer.getData('text/plain');
                            if (sourceId && sourceId !== entry.id) {
                              reorderByIds(selectedList, sourceId, entry.id);
                            }
                            setDraggingId(null);
                            setDragOverId(null);
                          }}
                          onDragEnd={() => {
                            setDraggingId(null);
                            setDragOverId(null);
                          }}
                          className={`transition-colors ${isDragging ? 'opacity-45' : ''} ${
                            isDragOver ? 'border-t-2 border-t-[#4F8FF7] bg-[#EEF4FE]/40 dark:bg-[#15253E]/40' : ''
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 px-3 sm:px-4 py-3 hover:bg-[#FAFBFD] dark:hover:bg-[#1B2430]">
                            {canReorder && (
                              <span
                                className="flex items-center justify-center text-[#94A3B8] dark:text-[#5B6B80] hover:text-[#357ABD] cursor-grab active:cursor-grabbing shrink-0"
                                title="Sıralamak için sürükle"
                                aria-hidden="true"
                              >
                                <GripVertical className="w-4 h-4" />
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => setExpandedCardId(isExpanded ? null : entry.id)}
                              className="flex-1 min-w-0 text-left space-y-0.5 cursor-pointer"
                            >
                              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                                {reorderMode && canReorder && (
                                  <span className="font-mono text-[11px] tabular-nums text-[#7D8B9B] dark:text-[#64748B]">
                                    {globalIdx + 1}.
                                  </span>
                                )}
                                <span className="font-editorial text-base sm:text-lg font-semibold text-[#14181F] dark:text-[#EDF1F7]">
                                  {entry.term}
                                </span>
                                <span className="text-xs sm:text-sm text-[#357ABD] dark:text-[#85B4FB]">
                                  {entry.trMeaning}
                                </span>
                              </div>
                              <p className="text-[11px] sm:text-xs text-[#64748B] dark:text-[#8E9CAD]">
                                <span className="font-mono">{entry.level}</span> · {ENTRY_TYPE_LABELS[entry.type]} · {entry.topic}
                              </p>
                            </button>

                            <div className="flex items-center gap-0.5 shrink-0">
                              {reorderMode && canReorder ? (
                                <>
                                  <button
                                    type="button"
                                    disabled={globalIdx === 0}
                                    onClick={() => moveEntryByStep(selectedList, entry.id, -1)}
                                    className="min-h-[34px] min-w-[32px] flex items-center justify-center rounded-lg text-[#526071] dark:text-[#94A3B8] hover:bg-[#EEF2F6] dark:hover:bg-[#253040] disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                                    aria-label={`${entry.term} yukarı taşı`}
                                    title="Yukarı taşı"
                                  >
                                    <ArrowUp className="w-4 h-4" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={globalIdx >= selectedListEntries.length - 1}
                                    onClick={() => moveEntryByStep(selectedList, entry.id, 1)}
                                    className="min-h-[34px] min-w-[32px] flex items-center justify-center rounded-lg text-[#526071] dark:text-[#94A3B8] hover:bg-[#EEF2F6] dark:hover:bg-[#253040] disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                                    aria-label={`${entry.term} aşağı taşı`}
                                    title="Aşağı taşı"
                                  >
                                    <ArrowDown className="w-4 h-4" />
                                  </button>
                                </>
                              ) : (
                                <>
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
                                    className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-[#526071] dark:text-[#94A3B8] hover:bg-[#EEF2F6] dark:hover:bg-[#253040] cursor-pointer"
                                    aria-label={`${entry.term} telaffuzu`}
                                  >
                                    <Volume2 className="w-4 h-4" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => onRemoveEntryFromList(selectedList.id, entry.id)}
                                    title="Bu listeden çıkar"
                                    aria-label={`${entry.term} listeden çıkar`}
                                    className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-[#64748B] hover:text-[#991B1B] dark:hover:text-[#FCA5A5] hover:bg-[#FEF2F2] dark:hover:bg-[#2A1414] cursor-pointer"
                                  >
                                    <X className="w-4 h-4" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setExpandedCardId(isExpanded ? null : entry.id)}
                                    className="min-h-[34px] min-w-[32px] flex items-center justify-center rounded-lg text-[#526071] dark:text-[#94A3B8] hover:bg-[#EEF2F6] dark:hover:bg-[#253040] cursor-pointer"
                                    aria-label={isExpanded ? 'Detayı gizle' : 'Detayı aç'}
                                  >
                                    {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                                  </button>
                                </>
                              )}
                            </div>
                          </div>

                          {isExpanded && (
                            <div className="px-4 pb-4 pt-2.5 bg-[#FAFBFD] dark:bg-[#131A22] space-y-2.5 border-t border-[#F0F2F5] dark:border-[#1E2733]">
                              {entry.ipa && (
                                <p className="font-mono text-xs text-[#64748B] dark:text-[#8E9CAD]">
                                  {entry.ipa} · {entry.partOfSpeech}
                                </p>
                              )}
                              <p className="text-sm text-[#394654] dark:text-[#C5D0DC]">{entry.enDefinition}</p>
                              <div className="space-y-1">
                                <div className="flex items-start gap-2">
                                  <p className="text-sm text-[#14181F] dark:text-[#EDF1F7]">“{entry.exampleEn}”</p>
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
                                    className="min-h-[26px] min-w-[26px] flex items-center justify-center rounded text-[#64748B] hover:bg-[#E8EDF2] dark:hover:bg-[#222C38] shrink-0 cursor-pointer"
                                    aria-label="Örnek cümleyi dinle"
                                  >
                                    <Volume2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                                <p className="text-xs text-[#526071] dark:text-[#94A3B8]">{entry.exampleTr}</p>
                              </div>
                              <div className="flex flex-wrap items-center gap-2 pt-1.5">
                                <button
                                  type="button"
                                  onClick={() => onOpenAddToList(entry.id)}
                                  className="inline-flex items-center gap-1.5 min-h-[34px] px-3 text-xs font-medium rounded-lg border border-[#D4DBE3] dark:border-[#2C3947] bg-white dark:bg-[#161D26] text-[#14181F] dark:text-[#EDF1F7] hover:border-[#4F8FF7] cursor-pointer"
                                >
                                  <ListPlus className="w-3.5 h-3.5" />
                                  Başka listelere ekle
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onRemoveEntryFromList(selectedList.id, entry.id)}
                                  className="min-h-[34px] px-3 text-xs font-medium rounded-lg border border-[#E5B8B8] dark:border-[#5C2B2B] text-[#991B1B] dark:text-[#FCA5A5] hover:bg-[#FEF2F2] dark:hover:bg-[#2A1414] cursor-pointer"
                                >
                                  Bu listeden çıkar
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
                    totalItems={filteredDetailEntries.length}
                    pageSize={pageSize}
                    onPageChange={setPage}
                    onPageSizeChange={setPageSize}
                    scrollTargetRef={listTopRef}
                  />
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      {/* Create / Rename Modal */}
      {modal &&
        (modal.kind === 'create-folder' ||
          modal.kind === 'rename-folder' ||
          modal.kind === 'create-list' ||
          modal.kind === 'rename-list') && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-[2px] animate-fade-in"
            onClick={() => setModal(null)}
            role="dialog"
            aria-modal="true"
          >
            <form
              onSubmit={handleSubmitNameModal}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#161D26] border border-[#E4E7EC] dark:border-[#242F3D] shadow-xl p-5 space-y-4"
            >
              <h3 className="text-base font-semibold text-[#14181F] dark:text-[#EDF1F7]">
                {modal.kind === 'create-folder'
                  ? 'Yeni klasör oluştur'
                  : modal.kind === 'rename-folder'
                  ? 'Klasörü yeniden adlandır'
                  : modal.kind === 'create-list'
                  ? 'Yeni liste oluştur'
                  : 'Listeyi yeniden adlandır'}
              </h3>
              <input
                ref={nameInputRef}
                type="text"
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                placeholder={
                  modal.kind.includes('folder') ? 'Örn: İş İngilizcesi' : 'Örn: Toplantı Kalıpları'
                }
                className="w-full min-h-[42px] px-3.5 py-2 text-sm rounded-xl border border-[#D4DBE3] dark:border-[#2A3644] bg-[#FAFBFD] dark:bg-[#121820] text-[#14181F] dark:text-[#EDF1F7] focus:border-[#4F8FF7]"
              />
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModal(null)}
                  className="min-h-[38px] px-3.5 text-xs font-medium text-[#526071] dark:text-[#94A3B8] cursor-pointer"
                >
                  İptal
                </button>
                <button
                  type="submit"
                  disabled={!nameInput.trim()}
                  className="min-h-[38px] px-4 rounded-xl bg-[#4F8FF7] text-white text-xs font-semibold hover:bg-[#3674DE] disabled:opacity-45 cursor-pointer"
                >
                  {modal.kind.startsWith('create') ? 'Oluştur' : 'Kaydet'}
                </button>
              </div>
            </form>
          </div>
        )}

      {/* Move Folder / List Modal */}
      {modal && (modal.kind === 'move-folder' || modal.kind === 'move-list') && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-[2px] animate-fade-in"
          onClick={() => setModal(null)}
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSubmitMoveModal}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#161D26] border border-[#E4E7EC] dark:border-[#242F3D] shadow-xl p-5 space-y-4"
          >
            <div>
              <h3 className="text-base font-semibold text-[#14181F] dark:text-[#EDF1F7]">
                {modal.kind === 'move-folder' ? 'Klasörü taşı' : 'Listeyi taşı'}
              </h3>
              <p className="text-xs text-[#64748B] dark:text-[#8E9CAD] mt-0.5">
                <strong>{modal.kind === 'move-folder' ? modal.folder.name : modal.list.name}</strong> için hedef klasörü seç.
              </p>
            </div>
            <div className="max-h-60 overflow-y-auto space-y-1 border border-[#EBEEF2] dark:border-[#222C38] rounded-xl p-1.5">
              <button
                type="button"
                onClick={() => setMoveTargetId('')}
                className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg text-left text-xs font-medium cursor-pointer ${
                  moveTargetId === ''
                    ? 'bg-[#EEF4FE] dark:bg-[#15253E] text-[#357ABD] dark:text-[#85B4FB]'
                    : 'text-[#14181F] dark:text-[#EDF1F7] hover:bg-[#F3F6FA] dark:hover:bg-[#1B2430]'
                }`}
              >
                <Folder className="w-3.5 h-3.5 shrink-0" />
                <span>Ana dizin (en üst)</span>
              </button>
              {moveOptions.map((opt) => (
                <button
                  key={opt.folder.id}
                  type="button"
                  onClick={() => setMoveTargetId(opt.folder.id)}
                  className={`w-full flex items-center gap-2 py-2 pr-3 rounded-lg text-left text-xs font-medium cursor-pointer ${
                    moveTargetId === opt.folder.id
                      ? 'bg-[#EEF4FE] dark:bg-[#15253E] text-[#357ABD] dark:text-[#85B4FB]'
                      : 'text-[#14181F] dark:text-[#EDF1F7] hover:bg-[#F3F6FA] dark:hover:bg-[#1B2430]'
                  }`}
                  style={{ paddingLeft: `${12 + opt.depth * 14}px` }}
                >
                  <Folder className="w-3.5 h-3.5 shrink-0 text-[#4F8FF7]" />
                  <span className="truncate">{opt.folder.name}</span>
                </button>
              ))}
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setModal(null)}
                className="min-h-[38px] px-3.5 text-xs font-medium text-[#526071] dark:text-[#94A3B8] cursor-pointer"
              >
                İptal
              </button>
              <button
                type="submit"
                className="min-h-[38px] px-4 rounded-xl bg-[#4F8FF7] text-white text-xs font-semibold hover:bg-[#3674DE] cursor-pointer"
              >
                Taşı
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Folder Modal */}
      {modal?.kind === 'delete-folder' && (() => {
        const subtreeIds = getSubtreeFolderIds(folders, modal.folder.id);
        const childFolderCount = subtreeIds.size - 1;
        const childListCount = lists.filter((l) => l.folderId && subtreeIds.has(l.folderId)).length;
        const isEmpty = childFolderCount === 0 && childListCount === 0;

        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-[2px] animate-fade-in"
            onClick={() => setModal(null)}
            role="dialog"
            aria-modal="true"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#161D26] border border-[#E4E7EC] dark:border-[#242F3D] shadow-xl p-5 space-y-4"
            >
              <h3 className="text-base font-semibold text-[#14181F] dark:text-[#EDF1F7]">
                “{modal.folder.name}” klasörünü sil
              </h3>
              <p className="text-xs text-[#526071] dark:text-[#94A3B8] leading-relaxed">
                {isEmpty
                  ? 'Bu klasör boş. Silmek istediğine emin misin?'
                  : `Bu klasörün içinde ${childFolderCount} alt klasör ve ${childListCount} liste bulunuyor. Ne yapmak istersin?`}
              </p>
              <div className="flex flex-col gap-2">
                {!isEmpty && (
                  <button
                    type="button"
                    onClick={() => {
                      onDeleteFolder(modal.folder.id, 'move_to_root');
                      setModal(null);
                    }}
                    className="min-h-[40px] px-4 rounded-xl bg-[#4F8FF7] text-white text-xs font-semibold hover:bg-[#3674DE] cursor-pointer"
                  >
                    İçindekileri ana dizine taşı ve sil
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    onDeleteFolder(modal.folder.id, 'delete_all');
                    setModal(null);
                  }}
                  className="min-h-[40px] px-4 rounded-xl bg-[#B91C1C] text-white text-xs font-semibold hover:bg-[#991B1B] cursor-pointer"
                >
                  {isEmpty ? 'Evet, Sil' : 'Klasör ve içindekileri sil'}
                </button>
                <button
                  type="button"
                  onClick={() => setModal(null)}
                  className="min-h-[36px] text-xs font-medium text-[#526071] dark:text-[#94A3B8] cursor-pointer"
                >
                  Vazgeç
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Delete List Modal */}
      {modal?.kind === 'delete-list' && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-[2px] animate-fade-in"
          onClick={() => setModal(null)}
          role="dialog"
          aria-modal="true"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#161D26] border border-[#E4E7EC] dark:border-[#242F3D] shadow-xl p-5 space-y-4"
          >
            <h3 className="text-base font-semibold text-[#14181F] dark:text-[#EDF1F7]">
              “{modal.list.name}” listesini sil
            </h3>
            <p className="text-xs text-[#526071] dark:text-[#94A3B8] leading-relaxed">
              Yalnızca bu özel liste silinir; kartların kendisi ve ilerleme kayıtların sözlükte kalır.
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setModal(null)}
                className="min-h-[38px] px-3.5 text-xs font-medium text-[#526071] dark:text-[#94A3B8] cursor-pointer"
              >
                Vazgeç
              </button>
              <button
                type="button"
                onClick={() => {
                  onDeleteList(modal.list.id);
                  setModal(null);
                }}
                className="min-h-[38px] px-4 rounded-xl bg-[#B91C1C] text-white text-xs font-semibold hover:bg-[#991B1B] cursor-pointer"
              >
                Evet, Sil
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add Cards Picker Modal */}
      {modal?.kind === 'add-cards' && (() => {
        const targetList = lists.find((l) => l.id === modal.listId);
        if (!targetList) return null;
        const memberSet = new Set(targetList.entryIds);
        const visible = pickerResults.slice(0, pickerLimit);

        return (
          <div
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/45 backdrop-blur-[2px] animate-fade-in"
            onClick={() => setModal(null)}
            role="dialog"
            aria-modal="true"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full sm:max-w-lg max-h-[88dvh] flex flex-col rounded-t-2xl sm:rounded-2xl bg-white dark:bg-[#161D26] border border-[#E4E7EC] dark:border-[#242F3D] shadow-xl overflow-hidden"
            >
              <div className="px-5 py-4 border-b border-[#EBEEF2] dark:border-[#222C38] flex items-center justify-between gap-3 shrink-0">
                <div className="min-w-0">
                  <h3 className="text-base font-semibold text-[#14181F] dark:text-[#EDF1F7] truncate">
                    “{targetList.name}” listesine kart ekle
                  </h3>
                  <p className="text-[11px] font-mono tabular-nums text-[#526071] dark:text-[#94A3B8] mt-0.5">
                    Listede {getListValidCardCount(targetList, validEntryIds)} kart · Eşleşen: {pickerResults.length}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setModal(null)}
                  className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-[#526071] hover:bg-[#EEF2F6] dark:hover:bg-[#253040] cursor-pointer"
                  aria-label="Kapat"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="px-4 py-3 border-b border-[#EBEEF2] dark:border-[#222C38] space-y-2 shrink-0 bg-[#FAFBFD] dark:bg-[#131A22]">
                <div className="relative">
                  <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#64748B]" />
                  <input
                    type="search"
                    value={pickerQuery}
                    onChange={(e) => {
                      setPickerQuery(e.target.value);
                      setPickerLimit(60);
                    }}
                    placeholder="İngilizce veya Türkçe ara..."
                    className="w-full min-h-[38px] pl-9 pr-3 text-sm rounded-xl border border-[#D4DBE3] dark:border-[#2A3644] bg-white dark:bg-[#161D26] text-[#14181F] dark:text-[#EDF1F7] focus:border-[#4F8FF7]"
                    autoFocus
                  />
                </div>
                <div className="flex items-center gap-2">
                  <select
                    aria-label="Seviye filtresi"
                    value={pickerLevel}
                    onChange={(e) => {
                      setPickerLevel(e.target.value as CEFRLevel | 'all');
                      setPickerLimit(60);
                    }}
                    className="flex-1 min-h-[34px] px-2.5 text-xs rounded-lg border border-[#D4DBE3] dark:border-[#2A3644] bg-white dark:bg-[#161D26] text-[#14181F] dark:text-[#EDF1F7]"
                  >
                    <option value="all">Tüm seviyeler</option>
                    {CEFR_LEVELS.map((l) => (
                      <option key={l} value={l}>
                        {l}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Tür filtresi"
                    value={pickerType}
                    onChange={(e) => {
                      setPickerType(e.target.value as EntryType | 'all');
                      setPickerLimit(60);
                    }}
                    className="flex-1 min-h-[34px] px-2.5 text-xs rounded-lg border border-[#D4DBE3] dark:border-[#2A3644] bg-white dark:bg-[#161D26] text-[#14181F] dark:text-[#EDF1F7]"
                  >
                    <option value="all">Tüm türler</option>
                    {ENTRY_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {ENTRY_TYPE_LABELS[t]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto divide-y divide-[#F0F2F5] dark:divide-[#1E2733]">
                {visible.length === 0 ? (
                  <p className="text-center text-xs text-[#64748B] py-10">
                    Aramayla eşleşen kart bulunamadı.
                  </p>
                ) : (
                  visible.map((e) => {
                    const added = memberSet.has(e.id);
                    return (
                      <button
                        key={e.id}
                        type="button"
                        onClick={() => onToggleEntryInList(targetList.id, e.id)}
                        className={`w-full flex items-center justify-between gap-3 px-4 py-2.5 text-left transition-colors cursor-pointer ${
                          added ? 'bg-[#EEF4FE]/70 dark:bg-[#15253E]/60' : 'hover:bg-[#FAFBFD] dark:hover:bg-[#1B2430]'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-[#14181F] dark:text-[#EDF1F7] truncate">
                            {e.term}{' '}
                            <span className="font-normal text-[#357ABD] dark:text-[#85B4FB]">
                              — {e.trMeaning}
                            </span>
                          </p>
                          <p className="text-[11px] text-[#64748B] dark:text-[#8E9CAD]">
                            <span className="font-mono">{e.level}</span> · {ENTRY_TYPE_LABELS[e.type]} · {e.topic}
                          </p>
                        </div>
                        <span
                          className={`w-6 h-6 rounded-md border flex items-center justify-center shrink-0 ${
                            added
                              ? 'bg-[#4F8FF7] border-[#4F8FF7] text-white'
                              : 'border-[#CBD5E1] dark:border-[#3A4759]'
                          }`}
                        >
                          {added && <Check className="w-3.5 h-3.5 stroke-[2.5]" />}
                        </span>
                      </button>
                    );
                  })
                )}
                {pickerResults.length > visible.length && (
                  <div className="p-3 text-center">
                    <button
                      type="button"
                      onClick={() => setPickerLimit((n) => n + 80)}
                      className="min-h-[36px] px-4 rounded-xl border border-[#D4DBE3] dark:border-[#2C3947] text-xs font-medium text-[#357ABD] dark:text-[#85B4FB] cursor-pointer"
                    >
                      Daha fazla göster ({pickerResults.length - visible.length} kaldı)
                    </button>
                  </div>
                )}
              </div>

              <div className="px-5 py-3 border-t border-[#EBEEF2] dark:border-[#222C38] flex justify-end shrink-0 pb-safe bg-[#FAFBFD] dark:bg-[#131A22]">
                <button
                  type="button"
                  onClick={() => setModal(null)}
                  className="min-h-[38px] px-5 rounded-xl bg-[#4F8FF7] text-white text-xs font-semibold hover:bg-[#3674DE] cursor-pointer"
                >
                  Tamam
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Fullscreen Slideshow */}
      {slideshowState && (
        <ListSlideshow
          title={activeSlideshowTitle}
          entries={activeSlideshowEntries}
          progress={progress}
          settings={settings}
          initialMode={slideshowState.mode}
          onUpdateSettings={onUpdateSettings}
          onToggleFavorite={onToggleFavorite}
          onRemoveFromList={(entryId) => onRemoveEntryFromList(slideshowState.listId, entryId)}
          onClose={() => setSlideshowState(null)}
        />
      )}

      {/* Fullscreen Quiz */}
      {quizState && (
        <div
          className="fixed inset-0 z-50 overflow-y-auto bg-[#F7F8FA] dark:bg-[#0D1117] text-[#14181F] dark:text-[#EDF1F7] pt-safe pb-safe animate-fade-in"
          role="dialog"
          aria-modal="true"
          aria-label={`${activeQuizTitle} quiz`}
        >
          <div className="max-w-3xl mx-auto px-4 sm:px-6 py-5 sm:py-8">
            <QuizView
              entries={activeQuizEntries}
              distractorPool={entries}
              hideFilters
              title={`${activeQuizTitle} — Quiz`}
              subtitle={`Bu listedeki ${activeQuizEntries.length} kart üzerinden kendini çevrimdışı test et.`}
              settings={settings}
              onRateCard={onRateCard}
              onClose={() => setQuizState(null)}
            />
          </div>
        </div>
      )}
    </div>
  );
};
