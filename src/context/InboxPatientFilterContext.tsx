import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import {
  emptyPatientAdvancedFilterValues,
  type PatientAdvancedFilterValues,
} from '@/lib/inboxWorkflow';

export type InboxPatientFilterValue = {
  advancedPatientFilters: PatientAdvancedFilterValues;
  setAdvancedPatientFilters: (v: PatientAdvancedFilterValues) => void;
};

const InboxPatientFilterContext = createContext<InboxPatientFilterValue | null>(null);

export function InboxPatientFilterProvider({ children }: { children: ReactNode }) {
  const [advancedPatientFilters, setAdvancedPatientFilters] = useState<PatientAdvancedFilterValues>(
    () => emptyPatientAdvancedFilterValues(),
  );
  const value = useMemo(
    () => ({ advancedPatientFilters, setAdvancedPatientFilters }),
    [advancedPatientFilters],
  );
  return (
    <InboxPatientFilterContext.Provider value={value}>{children}</InboxPatientFilterContext.Provider>
  );
}

export function useInboxPatientFilter(): InboxPatientFilterValue {
  const ctx = useContext(InboxPatientFilterContext);
  if (!ctx) {
    throw new Error('useInboxPatientFilter must be used within InboxPatientFilterProvider');
  }
  return ctx;
}

export function useInboxPatientFilterOptional(): InboxPatientFilterValue | null {
  return useContext(InboxPatientFilterContext);
}
