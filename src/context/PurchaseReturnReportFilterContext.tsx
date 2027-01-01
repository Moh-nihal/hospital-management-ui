import { createContext, useContext, useState, useMemo, type ReactNode } from 'react';
import {
  emptyPurchaseReturnSummaryFilters,
  emptyPurchaseReturnDetailFilters,
  countPurchaseReturnSummaryFilters,
  countPurchaseReturnDetailFilters,
  type PurchaseReturnSummaryAdvancedFilters,
  type PurchaseReturnDetailAdvancedFilters,
} from '@/lib/purchaseReturnReportWorkflow';

export const PURCHASE_RETURN_REPORT_TABS = [
  'Purchase Return Summary',
  'Purchase Return Details',
] as const;

export type PurchaseReturnReportTab = (typeof PURCHASE_RETURN_REPORT_TABS)[number];

export interface PurchaseReturnReportFilterContextValue {
  activeTab: PurchaseReturnReportTab;
  setActiveTab: (tab: PurchaseReturnReportTab) => void;

  currentPage: number;
  setCurrentPage: (page: number | ((prev: number) => number)) => void;

  summaryFilters: PurchaseReturnSummaryAdvancedFilters;
  setSummaryFilters: (f: PurchaseReturnSummaryAdvancedFilters) => void;

  detailFilters: PurchaseReturnDetailAdvancedFilters;
  setDetailFilters: (f: PurchaseReturnDetailAdvancedFilters) => void;

  /** Count of applied filters for the currently active tab (for the badge dot). */
  appliedFilterCount: number;
}

const PurchaseReturnReportFilterContext = createContext<PurchaseReturnReportFilterContextValue | null>(null);

export function PurchaseReturnReportFilterProvider({ children }: { children: ReactNode }) {
  const [activeTab, setActiveTab] = useState<PurchaseReturnReportTab>(PURCHASE_RETURN_REPORT_TABS[0]);
  const [currentPage, setCurrentPage] = useState(1);

  const [summaryFilters, setSummaryFilters] = useState<PurchaseReturnSummaryAdvancedFilters>(() =>
    emptyPurchaseReturnSummaryFilters(),
  );

  const [detailFilters, setDetailFilters] = useState<PurchaseReturnDetailAdvancedFilters>(() =>
    emptyPurchaseReturnDetailFilters(),
  );

  const appliedFilterCount = useMemo(() => {
    return activeTab === 'Purchase Return Summary'
      ? countPurchaseReturnSummaryFilters(summaryFilters)
      : countPurchaseReturnDetailFilters(detailFilters);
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
    <PurchaseReturnReportFilterContext.Provider value={value}>
      {children}
    </PurchaseReturnReportFilterContext.Provider>
  );
}

export function usePurchaseReturnReportFilter(): PurchaseReturnReportFilterContextValue {
  const ctx = useContext(PurchaseReturnReportFilterContext);
  if (!ctx) throw new Error('usePurchaseReturnReportFilter must be used within PurchaseReturnReportFilterProvider');
  return ctx;
}

/** Returns null when outside the provider (safe for SearchBar). */
export function usePurchaseReturnReportFilterOptional(): PurchaseReturnReportFilterContextValue | null {
  return useContext(PurchaseReturnReportFilterContext);
}
