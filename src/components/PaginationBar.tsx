import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export const PAGE_SIZE_OPTIONS = [10, 25, 50, 100] as const;
export type PageSizeOption = (typeof PAGE_SIZE_OPTIONS)[number];

const DEFAULT_STORAGE_KEY = 'sozce:listPageSize';
const DEFAULT_PAGE_SIZE: PageSizeOption = 25;

function readStoredPageSize(storageKey: string, fallback: PageSizeOption): PageSizeOption {
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return fallback;
    const parsed = Number(raw);
    if ((PAGE_SIZE_OPTIONS as readonly number[]).includes(parsed)) {
      return parsed as PageSizeOption;
    }
  } catch {
    // Ignore storage access errors in restricted browsers.
  }
  return fallback;
}

export function usePageSize(
  storageKey: string = DEFAULT_STORAGE_KEY,
  defaultSize: PageSizeOption = DEFAULT_PAGE_SIZE
): [PageSizeOption, (next: PageSizeOption) => void] {
  const [pageSize, setPageSizeState] = useState<PageSizeOption>(() => {
    if (typeof window === 'undefined') return defaultSize;
    return readStoredPageSize(storageKey, defaultSize);
  });

  useEffect(() => {
    const handleSync = (event: Event) => {
      const custom = event as CustomEvent<{ key: string; value: PageSizeOption }>;
      if (custom.detail?.key === storageKey && custom.detail.value) {
        setPageSizeState(custom.detail.value);
      }
    };
    window.addEventListener('sozce:pageSizeChange', handleSync);
    return () => window.removeEventListener('sozce:pageSizeChange', handleSync);
  }, [storageKey]);

  const setPageSize = useCallback(
    (next: PageSizeOption) => {
      const valid = (PAGE_SIZE_OPTIONS as readonly number[]).includes(next)
        ? next
        : defaultSize;
      setPageSizeState(valid);
      try {
        window.localStorage.setItem(storageKey, String(valid));
      } catch {
        // Ignore storage write errors.
      }
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('sozce:pageSizeChange', {
            detail: { key: storageKey, value: valid },
          })
        );
      }
    },
    [storageKey, defaultSize]
  );

  return [pageSize, setPageSize];
}

interface PageSizeSelectProps {
  value: PageSizeOption;
  onChange: (size: PageSizeOption) => void;
  className?: string;
}

export const PageSizeSelect: React.FC<PageSizeSelectProps> = ({
  value,
  onChange,
  className = '',
}) => (
  <select
    aria-label="Sayfa başına gösterilen öğe sayısı"
    value={value}
    onChange={(e) => onChange(Number(e.target.value) as PageSizeOption)}
    className={`h-9 px-2.5 rounded-lg text-[12px] font-medium bg-white dark:bg-[#161D26] border border-[#D4DBE3] dark:border-[#2A3644] text-[#14181F] dark:text-[#EDF1F7] focus:outline-none focus:border-[#4F8FF7] cursor-pointer tabular-nums ${className}`}
  >
    {PAGE_SIZE_OPTIONS.map((opt) => (
      <option key={opt} value={opt}>
        {opt} / sayfa
      </option>
    ))}
  </select>
);

function buildPageTokens(current: number, totalPages: number): (number | 'ellipsis-left' | 'ellipsis-right')[] {
  if (totalPages <= 5) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  const tokens: (number | 'ellipsis-left' | 'ellipsis-right')[] = [1];
  const start = Math.max(2, current - 1);
  const end = Math.min(totalPages - 1, current + 1);

  if (start > 2) tokens.push('ellipsis-left');
  for (let p = start; p <= end; p++) tokens.push(p);
  if (end < totalPages - 1) tokens.push('ellipsis-right');
  tokens.push(totalPages);
  return tokens;
}

export interface PaginationBarProps {
  page: number;
  totalItems: number;
  pageSize: PageSizeOption;
  onPageChange: (page: number) => void;
  onPageSizeChange?: (size: PageSizeOption) => void;
  compact?: boolean;
  showSizeSelect?: boolean;
  scrollTargetRef?: React.RefObject<HTMLElement | null>;
  className?: string;
}

export const PaginationBar: React.FC<PaginationBarProps> = ({
  page,
  totalItems,
  pageSize,
  onPageChange,
  onPageSizeChange,
  compact = false,
  showSizeSelect = true,
  scrollTargetRef,
  className = '',
}) => {
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const startIdx = totalItems === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const endIdx = Math.min(totalItems, safePage * pageSize);

  const tokens = useMemo(
    () => buildPageTokens(safePage, totalPages),
    [safePage, totalPages]
  );

  if (totalItems === 0) return null;

  const goTo = (nextPage: number) => {
    const clamped = Math.min(Math.max(1, nextPage), totalPages);
    if (clamped === safePage) return;
    onPageChange(clamped);
    if (scrollTargetRef?.current) {
      scrollTargetRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <nav
      aria-label="Sayfalama"
      className={`flex flex-wrap items-center justify-between gap-2.5 ${
        compact
          ? 'px-3 py-2 bg-[#F8FAFC] dark:bg-[#131922] border-t border-[#E4E7EC] dark:border-[#242F3D]'
          : 'rounded-xl border border-[#D4DBE3] dark:border-[#2A3644] bg-white dark:bg-[#161D26] px-3 py-2.5'
      } ${className}`}
    >
      <div className="flex items-center gap-2 text-[12px] text-[#526071] dark:text-[#94A3B8]">
        <span className="font-mono tabular-nums">
          {startIdx}–{endIdx} / {totalItems}
        </span>
        {showSizeSelect && onPageSizeChange && (
          <PageSizeSelect value={pageSize} onChange={onPageSizeChange} className="h-8 text-[11.5px] px-2" />
        )}
      </div>

      {totalPages > 1 && (
        <div className="flex items-center gap-1 ml-auto">
          <button
            type="button"
            onClick={() => goTo(safePage - 1)}
            disabled={safePage <= 1}
            aria-label="Önceki sayfa"
            className="h-8 w-8 sm:w-auto sm:px-2.5 rounded-lg inline-flex items-center justify-center gap-1 text-[12px] font-medium border border-[#D4DBE3] dark:border-[#2A3644] bg-white dark:bg-[#161D26] text-[#14181F] dark:text-[#EDF1F7] hover:bg-[#F3F5F8] dark:hover:bg-[#1E2733] disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            <ChevronLeft className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden sm:inline">Önceki</span>
          </button>

          <div className="flex items-center gap-1">
            {tokens.map((token) =>
              typeof token === 'string' ? (
                <span
                  key={token}
                  className="px-1 text-[12px] text-[#6E7C8F] dark:text-[#64748B] select-none"
                >
                  …
                </span>
              ) : (
                <button
                  key={token}
                  type="button"
                  onClick={() => goTo(token)}
                  aria-current={token === safePage ? 'page' : undefined}
                  aria-label={`${token}. sayfa`}
                  className={`min-w-[32px] h-8 px-2 rounded-lg text-[12px] font-mono tabular-nums font-medium transition-colors cursor-pointer ${
                    token === safePage
                      ? 'bg-[#3674DE] text-white border border-[#3674DE]'
                      : 'border border-transparent text-[#526071] dark:text-[#94A3B8] hover:bg-[#F3F5F8] dark:hover:bg-[#1E2733] hover:text-[#14181F] dark:hover:text-[#EDF1F7]'
                  }`}
                >
                  {token}
                </button>
              )
            )}
          </div>

          <button
            type="button"
            onClick={() => goTo(safePage + 1)}
            disabled={safePage >= totalPages}
            aria-label="Sonraki sayfa"
            className="h-8 w-8 sm:w-auto sm:px-2.5 rounded-lg inline-flex items-center justify-center gap-1 text-[12px] font-medium border border-[#D4DBE3] dark:border-[#2A3644] bg-white dark:bg-[#161D26] text-[#14181F] dark:text-[#EDF1F7] hover:bg-[#F3F5F8] dark:hover:bg-[#1E2733] disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            <span className="hidden sm:inline">Sonraki</span>
            <ChevronRight className="w-3.5 h-3.5 shrink-0" />
          </button>
        </div>
      )}
    </nav>
  );
};
