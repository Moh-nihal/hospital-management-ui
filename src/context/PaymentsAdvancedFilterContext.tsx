import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import {
  emptyPaymentsAdvancedFilterValues,
  type PaymentsListAdvancedFilterValues,
  type PaymentsListTab,
} from '@/lib/paymentsListWorkflow';

export type PaymentsAdvancedFilterContextValue = {
  advancedFilters: PaymentsListAdvancedFilterValues;
  setAdvancedFilters: (v: PaymentsListAdvancedFilterValues) => void;
  /** Active Receivable / Payable tab — drives name-suggestion workflow action. */
  listTab: PaymentsListTab;
  setListTab: (t: PaymentsListTab) => void;
  /** Synced with list search input → `searchParams` on payment fetch. */
  listSearchQuery: string;
  setListSearchQuery: (v: string) => void;
};

const PaymentsAdvancedFilterContext = createContext<PaymentsAdvancedFilterContextValue | null>(null);

export function PaymentsAdvancedFilterProvider({ children }: { children: ReactNode }) {
  const [advancedFilters, setAdvancedFilters] = useState<PaymentsListAdvancedFilterValues>(
    () => emptyPaymentsAdvancedFilterValues(),
  );
  const [listTab, setListTab] = useState<PaymentsListTab>('receivable');
  const [listSearchQuery, setListSearchQuery] = useState('');
  const value = useMemo(
    () => ({ advancedFilters, setAdvancedFilters, listTab, setListTab, listSearchQuery, setListSearchQuery }),
    [advancedFilters, listTab, listSearchQuery],
  );
  return (
    <PaymentsAdvancedFilterContext.Provider value={value}>{children}</PaymentsAdvancedFilterContext.Provider>
  );
}

export function usePaymentsAdvancedFilter(): PaymentsAdvancedFilterContextValue {
  const ctx = useContext(PaymentsAdvancedFilterContext);
  if (!ctx) {
    throw new Error('usePaymentsAdvancedFilter must be used within PaymentsAdvancedFilterProvider');
  }
  return ctx;
}

export function usePaymentsAdvancedFilterOptional(): PaymentsAdvancedFilterContextValue | null {
  return useContext(PaymentsAdvancedFilterContext);
}
