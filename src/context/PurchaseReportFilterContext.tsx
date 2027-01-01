import { createContext, useContext, useState, useMemo, type ReactNode } from 'react';
import {
  emptySummaryFilters,
  emptyDetailFilters,
  countSummaryFilters,
  countDetailFilters,
  type PurchaseSummaryFilters,
  type PurchaseDetailFilters,
} from '@/lib/purchaseReportWorkflow';

export const PURCHASE_REPORT_TABS = [
  'Purchase Summary Report',
  'Purchase Details Report',
] as const;

export type PurchaseReportTab = (typeof PURCHASE_REPORT_TABS)[number];

export interface PurchaseReportFilterContextValue {
  activeTab: PurchaseReportTab;
  setActiveTab: (tab: PurchaseReportTab) => void;

  currentPage: number;
  setCurrentPage: (page: number | ((prev: number) => number)) => void;

  summaryFilters: PurchaseSummaryFilters;
  setSummaryFilters: (f: PurchaseSummaryFilters) => void;

  detailFilters: PurchaseDetailFilters;
  setDetailFilters: (f: PurchaseDetailFilters) => void;

  /** Count of applied filters for the currently active tab (for the badge dot). */
  appliedFilterCount: number;
}

const PurchaseReportFilterContext = createContext<PurchaseReportFilterContextValue | null>(null);

export function PurchaseReportFilterProvider({ children }: { children: ReactNode }) {
  const [activeTab, setActiveTab] = useState<PurchaseReportTab>(PURCHASE_REPORT_TABS[0]);
  const [currentPage, setCurrentPage] = useState(1);

  const [summaryFilters, setSummaryFilters] = useState<PurchaseSummaryFilters>(() =>
    emptySummaryFilters(),
  );

  const [detailFilters, setDetailFilters] = useState<PurchaseDetailFilters>(() =>
    emptyDetailFilters(),
  );

  const appliedFilterCount = useMemo(() => {
    return activeTab === 'Purchase Summary Report'
      ? countSummaryFilters(summaryFilters)
      : countDetailFilters(detailFilters);
  }, [activeTab, summaryFilters, detailFilters]);

  const value = useMemo(
    () => ({
      activeTab,
      setActiveTab,
      currentPage,
      setCurrentPage,
      summaryFilters,
      setSummaryFilters,
      detailFilters,
      setDetailFilters,
      appliedFilterCount,
    }),
    [activeTab, currentPage, summaryFilters, detailFilters, appliedFilterCount],
  );

  return (
    <PurchaseReportFilterContext.Provider value={value}>
      {children}
    </PurchaseReportFilterContext.Provider>
  );
}

export function usePurchaseReportFilter(): PurchaseReportFilterContextValue {
  const ctx = useContext(PurchaseReportFilterContext);
  if (!ctx) throw new Error('usePurchaseReportFilter must be used within PurchaseReportFilterProvider');
  return ctx;
}

/** Returns null when outside the provider (safe for SearchBar). */
export function usePurchaseReportFilterOptional(): PurchaseReportFilterContextValue | null {
  return useContext(PurchaseReportFilterContext);
}
