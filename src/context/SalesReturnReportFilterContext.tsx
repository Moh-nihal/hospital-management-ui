import { createContext, useContext, useState, useMemo, type ReactNode } from 'react';
import {
  emptySalesReturnSummaryAdvancedFilters,
  emptySalesReturnDetailAdvancedFilters,
  countSalesReturnSummaryAppliedFilters,
  countSalesReturnDetailAppliedFilters,
  type SalesReturnSummaryAdvancedFilters,
  type SalesReturnDetailAdvancedFilters,
} from '@/lib/salesReturnReportWorkflow';

export const SALES_RETURN_REPORT_TABS = [
  'Sales Return Summary',
  'Sales Return Details',
] as const;

export type SalesReturnReportTab = (typeof SALES_RETURN_REPORT_TABS)[number];

export interface SalesReturnReportFilterContextValue {
  activeTab: SalesReturnReportTab;
  setActiveTab: (tab: SalesReturnReportTab) => void;

  currentPage: number;
  setCurrentPage: (page: number | ((prev: number) => number)) => void;

  summaryFilters: SalesReturnSummaryAdvancedFilters;
  setSummaryFilters: (f: SalesReturnSummaryAdvancedFilters) => void;

  detailFilters: SalesReturnDetailAdvancedFilters;
  setDetailFilters: (f: SalesReturnDetailAdvancedFilters) => void;

  /** Count of applied filters for the currently active tab (for the badge dot). */
  appliedFilterCount: number;
}

const SalesReturnReportFilterContext = createContext<SalesReturnReportFilterContextValue | null>(null);

export function SalesReturnReportFilterProvider({ children }: { children: ReactNode }) {
  const [activeTab, setActiveTab] = useState<SalesReturnReportTab>(SALES_RETURN_REPORT_TABS[0]);
  const [currentPage, setCurrentPage] = useState(1);

  const [summaryFilters, setSummaryFilters] = useState<SalesReturnSummaryAdvancedFilters>(() =>
    emptySalesReturnSummaryAdvancedFilters(),
  );

  const [detailFilters, setDetailFilters] = useState<SalesReturnDetailAdvancedFilters>(() =>
    emptySalesReturnDetailAdvancedFilters(),
  );

  const appliedFilterCount = useMemo(() => {
    return activeTab === 'Sales Return Summary'
      ? countSalesReturnSummaryAppliedFilters(summaryFilters)
      : countSalesReturnDetailAppliedFilters(detailFilters);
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
    <SalesReturnReportFilterContext.Provider value={value}>
      {children}
    </SalesReturnReportFilterContext.Provider>
  );
}

export function useSalesReturnReportFilter(): SalesReturnReportFilterContextValue {
  const ctx = useContext(SalesReturnReportFilterContext);
  if (!ctx) throw new Error('useSalesReturnReportFilter must be used within SalesReturnReportFilterProvider');
  return ctx;
}

/** Returns null when outside the provider (safe for SearchBar). */
export function useSalesReturnReportFilterOptional(): SalesReturnReportFilterContextValue | null {
  return useContext(SalesReturnReportFilterContext);
}
