import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Folder, ListPlus, Plus, Search, X } from 'lucide-react';
import { normalizeText } from '../data/curriculum';
import { flattenFolderTree, getFolderPathLabel, getListValidCardCount } from '../lib/customLists';
import { CustomList, ListFolder, VocabEntry } from '../types';

interface AddToListModalProps {
  entry: VocabEntry | null;
  folders: ListFolder[];
  lists: CustomList[];
  validEntryIds: Set<string>;
  onClose: () => void;
  onToggleEntryInList: (listId: string, entryId: string) => void;
  onCreateListAndAdd: (name: string, folderId: string | null, entryId: string) => void;
}

export const AddToListModal: React.FC<AddToListModalProps> = ({
  entry,
  folders,
  lists,
  validEntryIds,
  onClose,
  onToggleEntryInList,
  onCreateListAndAdd,
}) => {
  const [query, setQuery] = useState('');
  const [newListName, setNewListName] = useState('');
  const [newListFolderId, setNewListFolderId] = useState<string>('');
  const [showCreateForm, setShowCreateForm] = useState(false);
  const newNameInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!entry) return;
    setQuery('');
    setNewListName('');
    setNewListFolderId('');
    setShowCreateForm(lists.length === 0);
  }, [entry, lists.length]);

  useEffect(() => {
    if (showCreateForm && entry) {
      requestAnimationFrame(() => newNameInputRef.current?.focus());
    }
  }, [showCreateForm, entry]);

  useEffect(() => {
    if (!entry) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [entry, onClose]);

  const folderOptions = useMemo(() => flattenFolderTree(folders), [folders]);

  const filteredLists = useMemo(() => {
    const q = normalizeText(query);
    return [...lists]
      .sort((a, b) => a.name.localeCompare(b.name, 'tr'))
      .filter((l) => {
        if (!q) return true;
        const folderPath = getFolderPathLabel(folders, l.folderId);
        return normalizeText(`${l.name} ${folderPath}`).includes(q);
      });
  }, [folders, lists, query]);

  if (!entry) return null;

  const handleQuickCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newListName.trim();
    if (!trimmed) return;
    onCreateListAndAdd(trimmed, newListFolderId || null, entry.id);
    setNewListName('');
    setShowCreateForm(false);
  };

  const membershipCount = lists.reduce(
    (sum, l) => sum + (l.entryIds.includes(entry.id) ? 1 : 0),
    0
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/45 backdrop-blur-[2px] animate-fade-in"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-to-list-title"
    >
      <div
        className="w-full sm:max-w-md max-h-[85dvh] flex flex-col rounded-t-2xl sm:rounded-2xl bg-white dark:bg-[#161D26] border border-[#E4E7EC] dark:border-[#242F3D] shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-[#EBEEF2] dark:border-[#222C38] shrink-0">
          <div className="min-w-0">
            <h2
              id="add-to-list-title"
              className="text-lg font-semibold text-[#14181F] dark:text-[#EDF1F7] flex items-center gap-2"
            >
              <ListPlus className="w-4 h-4 text-[#4F8FF7] dark:text-[#74A8FA] shrink-0" aria-hidden="true" />
              <span>Özel listeye ekle</span>
            </h2>
            <p className="text-xs text-[#526071] dark:text-[#94A3B8] mt-0.5 truncate">
              <strong className="text-[#14181F] dark:text-[#EDF1F7]">{entry.term}</strong> — {entry.trMeaning}
              {membershipCount > 0 ? ` · ${membershipCount} listede` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-[#526071] dark:text-[#94A3B8] hover:bg-[#EEF2F6] dark:hover:bg-[#253040] cursor-pointer shrink-0"
            aria-label="Kapat"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search (only when there are multiple lists) */}
        {lists.length > 3 && (
          <div className="px-5 pt-3 pb-1 shrink-0">
            <div className="relative">
              <Search
                className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#64748B] dark:text-[#8E9CAD]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Liste veya klasör ara..."
                className="w-full min-h-[38px] pl-9 pr-3 py-1.5 text-sm rounded-xl border border-[#D4DBE3] dark:border-[#2A3644] bg-[#FAFBFD] dark:bg-[#121820] text-[#14181F] dark:text-[#EDF1F7] placeholder:text-[#7D8B9B] focus:border-[#4F8FF7]"
              />
            </div>
          </div>
        )}

        {/* List Checkboxes */}
        <div className="flex-1 overflow-y-auto px-3 py-2.5 space-y-1">
          {filteredLists.length === 0 ? (
            <p className="text-center text-xs text-[#64748B] dark:text-[#8E9CAD] py-6 px-4">
              {lists.length === 0
                ? 'Henüz özel listen yok. Aşağıdan ilk listeni oluşturup bu kartı ekleyebilirsin.'
                : 'Aramayla eşleşen liste bulunamadı.'}
            </p>
          ) : (
            filteredLists.map((list) => {
              const checked = list.entryIds.includes(entry.id);
              const folderLabel = getFolderPathLabel(folders, list.folderId);
              const cardCount = getListValidCardCount(list, validEntryIds);

              return (
                <button
                  key={list.id}
                  type="button"
                  role="checkbox"
                  aria-checked={checked}
                  onClick={() => onToggleEntryInList(list.id, entry.id)}
                  className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                    checked
                      ? 'border-[#4F8FF7] dark:border-[#74A8FA] bg-[#EEF4FE] dark:bg-[#15253E]'
                      : 'border-transparent hover:bg-[#F5F7FA] dark:hover:bg-[#1B2430]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                        checked
                          ? 'bg-[#4F8FF7] border-[#4F8FF7] text-white'
                          : 'border-[#CBD5E1] dark:border-[#3A4759] bg-white dark:bg-[#121820]'
                      }`}
                    >
                      {checked && <Check className="w-3.5 h-3.5 stroke-[2.5]" aria-hidden="true" />}
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#14181F] dark:text-[#EDF1F7] truncate">
                        {list.name}
                      </p>
                      {folderLabel && (
                        <p className="text-[11px] text-[#64748B] dark:text-[#8E9CAD] flex items-center gap-1 truncate mt-0.5">
                          <Folder className="w-3 h-3 shrink-0" aria-hidden="true" />
                          <span className="truncate">{folderLabel}</span>
                        </p>
                      )}
                    </div>
                  </div>
                  <span className="font-mono text-xs tabular-nums text-[#526071] dark:text-[#94A3B8] shrink-0">
                    {cardCount}
                  </span>
                </button>
              );
            })
          )}
        </div>

        {/* Quick Create Footer */}
        <div className="border-t border-[#EBEEF2] dark:border-[#222C38] px-5 py-3.5 bg-[#FAFBFD] dark:bg-[#131A22] shrink-0 pb-safe">
          {showCreateForm ? (
            <form onSubmit={handleQuickCreate} className="space-y-2.5">
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  ref={newNameInputRef}
                  type="text"
                  value={newListName}
                  onChange={(e) => setNewListName(e.target.value)}
                  placeholder="Yeni liste adı..."
                  className="flex-1 min-h-[38px] px-3 py-1.5 text-sm rounded-xl border border-[#D4DBE3] dark:border-[#2A3644] bg-white dark:bg-[#161D26] text-[#14181F] dark:text-[#EDF1F7] placeholder:text-[#7D8B9B] focus:border-[#4F8FF7]"
                />
                {folderOptions.length > 0 && (
                  <select
                    aria-label="Klasör seç"
                    value={newListFolderId}
                    onChange={(e) => setNewListFolderId(e.target.value)}
                    className="sm:max-w-[160px] min-h-[38px] px-2.5 py-1.5 text-xs rounded-xl border border-[#D4DBE3] dark:border-[#2A3644] bg-white dark:bg-[#161D26] text-[#14181F] dark:text-[#EDF1F7]"
                  >
                    <option value="">Ana dizin</option>
                    {folderOptions.map((opt) => (
                      <option key={opt.folder.id} value={opt.folder.id}>
                        {opt.path}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <div className="flex items-center justify-end gap-2">
                {lists.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowCreateForm(false)}
                    className="min-h-[34px] px-3 text-xs text-[#526071] dark:text-[#94A3B8] cursor-pointer"
                  >
                    Vazgeç
                  </button>
                )}
                <button
                  type="submit"
                  disabled={!newListName.trim()}
                  className="min-h-[36px] px-4 rounded-xl bg-[#4F8FF7] text-white text-xs font-semibold hover:bg-[#3674DE] disabled:opacity-45 cursor-pointer"
                >
                  Oluştur ve Ekle
                </button>
              </div>
            </form>
          ) : (
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setShowCreateForm(true)}
                className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-xl text-xs font-semibold text-[#357ABD] dark:text-[#85B4FB] hover:bg-[#EEF4FE] dark:hover:bg-[#15253E] cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Yeni Liste Oluştur
              </button>
              <button
                type="button"
                onClick={onClose}
                className="min-h-[38px] px-4 rounded-xl bg-[#4F8FF7] text-white text-xs font-semibold hover:bg-[#3674DE] cursor-pointer"
              >
                Tamam
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
