import { createContext, useContext, useState, useMemo, type ReactNode } from 'react';
import {
  emptyFilters,
  type OpeningStockEntryFilters,
} from '@/lib/openingStockEntryWorkflow';

export interface OpeningStockEntryFilterContextValue {
  currentPage: number;
  setCurrentPage: (page: number | ((prev: number) => number)) => void;

  advancedFilters: OpeningStockEntryFilters;
  setAdvancedFilters: (f: OpeningStockEntryFilters) => void;

  /** Count of applied filters (for the badge dot). */
  appliedFilterCount: number;
}

const OpeningStockEntryFilterContext = createContext<OpeningStockEntryFilterContextValue | null>(null);

export function OpeningStockEntryFilterProvider({ children }: { children: ReactNode }) {
  const [currentPage, setCurrentPage] = useState(1);
  const [advancedFilters, setAdvancedFilters] = useState<OpeningStockEntryFilters>(() =>
    emptyFilters(),
  );

  const appliedFilterCount = useMemo(() => {
    let n = 0;
    const textKeys: (keyof OpeningStockEntryFilters)[] = [
      'product',
      'manufacturer',
      'hsnCode',
      'batch',
      'fileId',
    ];
    for (const k of textKeys) {
      if (String(advancedFilters[k] ?? '').trim() !== '') n += 1;
    }
    if ((advancedFilters.addedOnFrom ?? '').trim() !== '' || (advancedFilters.addedOnTo ?? '').trim() !== '') {
      n += 1;
    }
    return n;
  }, [advancedFilters]);

  const value = useMemo(
    () => ({
      currentPage,
      setCurrentPage,
      advancedFilters,
      setAdvancedFilters,
      appliedFilterCount,
    }),
    [currentPage, advancedFilters, appliedFilterCount],
  );

  return (
    <OpeningStockEntryFilterContext.Provider value={value}>
      {children}
    </OpeningStockEntryFilterContext.Provider>
  );
}

export function useOpeningStockEntryFilter(): OpeningStockEntryFilterContextValue {
  const ctx = useContext(OpeningStockEntryFilterContext);
  if (!ctx) throw new Error('useOpeningStockEntryFilter must be used within OpeningStockEntryFilterProvider');
  return ctx;
}

/** Returns null when outside the provider (safe for SearchBar). */
export function useOpeningStockEntryFilterOptional(): OpeningStockEntryFilterContextValue | null {
  return useContext(OpeningStockEntryFilterContext);
}
