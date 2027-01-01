import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import {
  emptyPatientAdvancedFilterValues,
  type PatientAdvancedFilterValues,
} from '@/lib/inboxWorkflow';

export type PatientsPatientFilterValue = {
  advancedPatientFilters: PatientAdvancedFilterValues;
  setAdvancedPatientFilters: (v: PatientAdvancedFilterValues) => void;
  /** Synced with list “Search by name” → `SearchParams` on fetch. */
  listSearchQuery: string;
  setListSearchQuery: (v: string) => void;
};

const PatientsPatientFilterContext = createContext<PatientsPatientFilterValue | null>(null);

export function PatientsPatientFilterProvider({ children }: { children: ReactNode }) {
  const [advancedPatientFilters, setAdvancedPatientFilters] = useState<PatientAdvancedFilterValues>(
    () => emptyPatientAdvancedFilterValues(),
  );
  const [listSearchQuery, setListSearchQuery] = useState('');
  const value = useMemo(
    () => ({
      advancedPatientFilters,
      setAdvancedPatientFilters,
      listSearchQuery,
      setListSearchQuery,
    }),
    [advancedPatientFilters, listSearchQuery],
  );
  return (
    <PatientsPatientFilterContext.Provider value={value}>
      {children}
    </PatientsPatientFilterContext.Provider>
  );
}

export function usePatientsPatientFilter(): PatientsPatientFilterValue {
  const ctx = useContext(PatientsPatientFilterContext);
  if (!ctx) {
    throw new Error('usePatientsPatientFilter must be used within PatientsPatientFilterProvider');
  }
  return ctx;
}

export function usePatientsPatientFilterOptional(): PatientsPatientFilterValue | null {
  return useContext(PatientsPatientFilterContext);
}
