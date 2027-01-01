import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import {
  emptyLabOrderAdvancedFilterValues,
  type LabOrderAdvancedFilterValues,
} from '@/lib/labOrderWorkflow';

export type LabOrderAdvancedFilterContextValue = {
  advancedFilters: LabOrderAdvancedFilterValues;
  setAdvancedFilters: (v: LabOrderAdvancedFilterValues) => void;
  listSearchQuery: string;
  setListSearchQuery: (v: string) => void;
};

const LabOrderAdvancedFilterContext = createContext<LabOrderAdvancedFilterContextValue | null>(
  null,
);

export function LabOrderAdvancedFilterProvider({ children }: { children: ReactNode }) {
  const [advancedFilters, setAdvancedFilters] = useState<LabOrderAdvancedFilterValues>(
    () => emptyLabOrderAdvancedFilterValues(),
  );
  const [listSearchQuery, setListSearchQuery] = useState('');

  const value = useMemo(
    () => ({ advancedFilters, setAdvancedFilters, listSearchQuery, setListSearchQuery }),
    [advancedFilters, listSearchQuery],
  );

  return (
    <LabOrderAdvancedFilterContext.Provider value={value}>
      {children}
    </LabOrderAdvancedFilterContext.Provider>
  );
}

export function useLabOrderAdvancedFilter(): LabOrderAdvancedFilterContextValue {
  const ctx = useContext(LabOrderAdvancedFilterContext);
  if (!ctx) {
    throw new Error('useLabOrderAdvancedFilter must be used within LabOrderAdvancedFilterProvider');
  }
  return ctx;
}

export function useLabOrderAdvancedFilterOptional(): LabOrderAdvancedFilterContextValue | null {
  return useContext(LabOrderAdvancedFilterContext);
}
