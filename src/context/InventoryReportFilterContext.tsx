import { createContext, useContext, useState, useMemo, type ReactNode } from 'react';
import {
  emptyInventoryAdvancedFilters,
  type InventoryAdvancedFilters,
} from '@/components/reports/InventoryFilterDialog';

export interface InventoryReportFilterContextValue {
  currentPage: number;
  setCurrentPage: (page: number | ((prev: number) => number)) => void;

  advancedFilters: InventoryAdvancedFilters;
  setAdvancedFilters: (f: InventoryAdvancedFilters) => void;

  /** Count of applied filters (for the badge dot). */
  appliedFilterCount: number;
}

const InventoryReportFilterContext = createContext<InventoryReportFilterContextValue | null>(null);

export function InventoryReportFilterProvider({ children }: { children: ReactNode }) {
  const [currentPage, setCurrentPage] = useState(1);
  const [advancedFilters, setAdvancedFilters] = useState<InventoryAdvancedFilters>(() =>
    emptyInventoryAdvancedFilters(),
  );

  const appliedFilterCount = useMemo(() => {
    let n = 0;
    const textKeys: (keyof InventoryAdvancedFilters)[] = [
      'productName',
      'manufacturer',
      'batch',
      'rack',
      'stockQty',
      'category',
      'dosageForm',
      'medicineType',
    ];
    for (const k of textKeys) {
      if (String(advancedFilters[k] ?? '').trim() !== '') n += 1;
    }
    if ((advancedFilters.expiryDateFrom ?? '').trim() !== '' || (advancedFilters.expiryDateTo ?? '').trim() !== '') {
      n += 1;
    }
    if ((advancedFilters.lastSoldOnFrom ?? '').trim() !== '' || (advancedFilters.lastSoldOnTo ?? '').trim() !== '') {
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
    <InventoryReportFilterContext.Provider value={value}>
      {children}
    </InventoryReportFilterContext.Provider>
  );
}

export function useInventoryReportFilter(): InventoryReportFilterContextValue {
  const ctx = useContext(InventoryReportFilterContext);
  if (!ctx) throw new Error('useInventoryReportFilter must be used within InventoryReportFilterProvider');
  return ctx;
}

/** Returns null when outside the provider (safe for SearchBar). */
export function useInventoryReportFilterOptional(): InventoryReportFilterContextValue | null {
  return useContext(InventoryReportFilterContext);
}
