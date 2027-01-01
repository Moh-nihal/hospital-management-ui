import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import {
  emptyAppointmentsAdvancedFilterValues,
  type AppointmentsAdvancedFilterValues,
} from '@/lib/appointmentsListWorkflow';

export type AppointmentsAdvancedFilterContextValue = {
  advancedFilters: AppointmentsAdvancedFilterValues;
  setAdvancedFilters: (v: AppointmentsAdvancedFilterValues) => void;
  /** Synced with list search input → `searchParams` on appointment fetch. */
  listSearchQuery: string;
  setListSearchQuery: (v: string) => void;
  activeTab: string;
  setActiveTab: (v: string) => void;
};

const AppointmentsAdvancedFilterContext = createContext<AppointmentsAdvancedFilterContextValue | null>(
  null,
);

export function AppointmentsAdvancedFilterProvider({ children }: { children: ReactNode }) {
  const [advancedFilters, setAdvancedFilters] = useState<AppointmentsAdvancedFilterValues>(
    () => emptyAppointmentsAdvancedFilterValues(),
  );
  const [listSearchQuery, setListSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState('scheduled');
  const value = useMemo(
    () => ({ advancedFilters, setAdvancedFilters, listSearchQuery, setListSearchQuery, activeTab, setActiveTab }),
    [advancedFilters, listSearchQuery, activeTab],
  );
  return (
    <AppointmentsAdvancedFilterContext.Provider value={value}>
      {children}
    </AppointmentsAdvancedFilterContext.Provider>
  );
}

export function useAppointmentsAdvancedFilter(): AppointmentsAdvancedFilterContextValue {
  const ctx = useContext(AppointmentsAdvancedFilterContext);
  if (!ctx) {
    throw new Error('useAppointmentsAdvancedFilter must be used within AppointmentsAdvancedFilterProvider');
  }
  return ctx;
}

export function useAppointmentsAdvancedFilterOptional(): AppointmentsAdvancedFilterContextValue | null {
  return useContext(AppointmentsAdvancedFilterContext);
}
