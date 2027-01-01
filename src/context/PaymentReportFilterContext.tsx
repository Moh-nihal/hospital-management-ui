import { createContext, useContext, useState, useMemo, type ReactNode } from 'react';
import {
  emptyPaymentRequestAdvancedFilters,
  emptyPaymentCollectionAdvancedFilters,
  countPaymentRequestAppliedFilters,
  countPaymentCollectionAppliedFilters,
  type PaymentRequestAdvancedFilters,
  type PaymentCollectionAdvancedFilters,
} from '@/lib/paymentReportWorkflow';

export const PAYMENT_REPORT_TABS = [
  'Payment Request',
  'Payment Collection',
] as const;

export type PaymentReportTab = (typeof PAYMENT_REPORT_TABS)[number];

export interface PaymentReportFilterContextValue {
  activeTab: PaymentReportTab;
  setActiveTab: (tab: PaymentReportTab) => void;

  currentPage: number;
  setCurrentPage: (page: number | ((prev: number) => number)) => void;

  requestFilters: PaymentRequestAdvancedFilters;
  setRequestFilters: (f: PaymentRequestAdvancedFilters) => void;

  collectionFilters: PaymentCollectionAdvancedFilters;
  setCollectionFilters: (f: PaymentCollectionAdvancedFilters) => void;

  /** Count of applied filters for the currently active tab (for the badge dot). */
  appliedFilterCount: number;
}

const PaymentReportFilterContext = createContext<PaymentReportFilterContextValue | null>(null);

export function PaymentReportFilterProvider({ children }: { children: ReactNode }) {
  const [activeTab, setActiveTab] = useState<PaymentReportTab>(PAYMENT_REPORT_TABS[0]);
  const [currentPage, setCurrentPage] = useState(1);

  const [requestFilters, setRequestFilters] = useState<PaymentRequestAdvancedFilters>(() =>
    emptyPaymentRequestAdvancedFilters(),
  );

  const [collectionFilters, setCollectionFilters] = useState<PaymentCollectionAdvancedFilters>(() =>
    emptyPaymentCollectionAdvancedFilters(),
  );

  const appliedFilterCount = useMemo(() => {
    return activeTab === 'Payment Request'
      ? countPaymentRequestAppliedFilters(requestFilters)
      : countPaymentCollectionAppliedFilters(collectionFilters);
  }, [activeTab, requestFilters, collectionFilters]);

  const value = useMemo(
    () => ({
      activeTab,
      setActiveTab,
      currentPage,
      setCurrentPage,
      requestFilters,
      setRequestFilters,
      collectionFilters,
      setCollectionFilters,
      appliedFilterCount,
    }),
    [activeTab, currentPage, requestFilters, collectionFilters, appliedFilterCount],
  );

  return (
    <PaymentReportFilterContext.Provider value={value}>
      {children}
    </PaymentReportFilterContext.Provider>
  );
}

export function usePaymentReportFilter(): PaymentReportFilterContextValue {
  const ctx = useContext(PaymentReportFilterContext);
  if (!ctx) throw new Error('usePaymentReportFilter must be used within PaymentReportFilterProvider');
  return ctx;
}

/** Returns null when outside the provider (safe for SearchBar). */
export function usePaymentReportFilterOptional(): PaymentReportFilterContextValue | null {
  return useContext(PaymentReportFilterContext);
}
