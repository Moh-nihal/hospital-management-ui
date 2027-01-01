import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import {
  emptyWhatsAppAdvancedFilterValues,
  countWhatsAppAdvancedFiltersApplied,
  type WhatsAppAdvancedFilterValues,
} from '@/lib/whatsappWorkflow';

export type WhatsAppAdvancedFilterContextValue = {
  advancedFilters: WhatsAppAdvancedFilterValues;
  setAdvancedFilters: (filters: WhatsAppAdvancedFilterValues) => void;
  activeTab: 'log' | 'confirm' | 'templates';
  setActiveTab: (tab: 'log' | 'confirm' | 'templates') => void;
  appliedFilterCount: number;
};

const WhatsAppAdvancedFilterContext = createContext<WhatsAppAdvancedFilterContextValue | null>(null);

export function WhatsAppAdvancedFilterProvider({ children }: { children: ReactNode }) {
  const [advancedFilters, setAdvancedFilters] = useState<WhatsAppAdvancedFilterValues>(() =>
    emptyWhatsAppAdvancedFilterValues(),
  );
  const [activeTab, setActiveTab] = useState<'log' | 'confirm' | 'templates'>('log');

  const appliedFilterCount = useMemo(
    () => countWhatsAppAdvancedFiltersApplied(advancedFilters),
    [advancedFilters],
  );

  const value = useMemo(
    () => ({
      advancedFilters,
      setAdvancedFilters,
      activeTab,
      setActiveTab,
      appliedFilterCount,
    }),
    [advancedFilters, activeTab, appliedFilterCount],
  );

  return (
    <WhatsAppAdvancedFilterContext.Provider value={value}>
      {children}
    </WhatsAppAdvancedFilterContext.Provider>
  );
}

export function useWhatsAppAdvancedFilter(): WhatsAppAdvancedFilterContextValue {
  const ctx = useContext(WhatsAppAdvancedFilterContext);
  if (!ctx) {
    throw new Error('useWhatsAppAdvancedFilter must be used within WhatsAppAdvancedFilterProvider');
  }
  return ctx;
}

export function useWhatsAppAdvancedFilterOptional(): WhatsAppAdvancedFilterContextValue | null {
  return useContext(WhatsAppAdvancedFilterContext);
}
