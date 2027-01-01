import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import {
  emptyNetworksAdvancedFilterValues,
  type NetworksAdvancedFilterValues,
} from '@/lib/networksListWorkflow';

export type NetworksAdvancedFilterContextValue = {
  advancedFilters: NetworksAdvancedFilterValues;
  setAdvancedFilters: (v: NetworksAdvancedFilterValues) => void;
  /** Synced with list search input → `searchParams` on network fetch. */
  listSearchQuery: string;
  setListSearchQuery: (v: string) => void;
};

const NetworksAdvancedFilterContext = createContext<NetworksAdvancedFilterContextValue | null>(null);

export function NetworksAdvancedFilterProvider({ children }: { children: ReactNode }) {
  const [advancedFilters, setAdvancedFilters] = useState<NetworksAdvancedFilterValues>(
    () => emptyNetworksAdvancedFilterValues(),
  );
  const [listSearchQuery, setListSearchQuery] = useState('');
  const value = useMemo(
    () => ({ advancedFilters, setAdvancedFilters, listSearchQuery, setListSearchQuery }),
    [advancedFilters, listSearchQuery],
  );
  return (
    <NetworksAdvancedFilterContext.Provider value={value}>
      {children}
    </NetworksAdvancedFilterContext.Provider>
  );
}

export function useNetworksAdvancedFilter(): NetworksAdvancedFilterContextValue {
  const ctx = useContext(NetworksAdvancedFilterContext);
  if (!ctx) {
    throw new Error('useNetworksAdvancedFilter must be used within NetworksAdvancedFilterProvider');
  }
  return ctx;
}

export function useNetworksAdvancedFilterOptional(): NetworksAdvancedFilterContextValue | null {
  return useContext(NetworksAdvancedFilterContext);
}
