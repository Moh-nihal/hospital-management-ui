import { createContext, useContext, useState, useMemo, type ReactNode } from 'react';
import {
  countPharmacySalesAppliedFilters,
  emptyPharmacySalesAdvancedFilters,
  type PharmacySalesAdvancedFilters,
} from '@/lib/pharmacySalesSummaryWorkflow';
import {
  countPharmacySalesDetailsAppliedFilters,
  emptyPharmacySalesDetailsAdvancedFilters,
  type PharmacySalesDetailsAdvancedFilters,
} from '@/lib/pharmacySalesDetailsWorkflow';
import {
  countPharmacyTaxCollectionAppliedFilters,
  emptyPharmacyTaxCollectionAdvancedFilters,
  type PharmacyTaxCollectionAdvancedFilters,
} from '@/lib/pharmacyTaxCollectionWorkflow';
import {
  emptyWorkOrderSummaryAdvancedFilters,
  type WorkOrderSummaryAdvancedFilters,
} from '@/components/reports/WorkOrderSummaryFilterDialog';
import {
  emptyWorkOrderDetailsAdvancedFilters,
  type WorkOrderDetailsAdvancedFilters,
} from '@/components/reports/WorkOrderDetailsFilterDialog';
import {
  emptyConsolidatedBillSummaryAdvancedFilters,
  type ConsolidatedBillSummaryAdvancedFilters,
} from '@/components/reports/ConsolidatedBillSummaryFilterDialog';

export const REPORT_TABS = [
  'Pharmacy Sales Summary',
  'Pharmacy Sales Details',
  'Pharmacy Tax Collection',
  'Work Order Summary',
  'Work Order Details',
  'Consolidated Bill Summary',
] as const;

export type ReportTab = (typeof REPORT_TABS)[number];

export interface SalesReportFilterContextValue {
  activeTab: ReportTab;
  setActiveTab: (tab: ReportTab) => void;

  currentPage: number;
  setCurrentPage: (page: number | ((prev: number) => number)) => void;

  pharmacySalesAdvancedFilters: PharmacySalesAdvancedFilters;
  setPharmacySalesAdvancedFilters: (f: PharmacySalesAdvancedFilters) => void;

  pharmacySalesDetailsAdvancedFilters: PharmacySalesDetailsAdvancedFilters;
  setPharmacySalesDetailsAdvancedFilters: (f: PharmacySalesDetailsAdvancedFilters) => void;

  pharmacyTaxCollectionAdvancedFilters: PharmacyTaxCollectionAdvancedFilters;
  setPharmacyTaxCollectionAdvancedFilters: (f: PharmacyTaxCollectionAdvancedFilters) => void;

  woSummaryAdvancedFilters: WorkOrderSummaryAdvancedFilters;
  setWoSummaryAdvancedFilters: (f: WorkOrderSummaryAdvancedFilters) => void;

  woDetailsAdvancedFilters: WorkOrderDetailsAdvancedFilters;
  setWoDetailsAdvancedFilters: (f: WorkOrderDetailsAdvancedFilters) => void;

  cbSummaryAdvancedFilters: ConsolidatedBillSummaryAdvancedFilters;
  setCbSummaryAdvancedFilters: (f: ConsolidatedBillSummaryAdvancedFilters) => void;

  /** Count of applied filters for the currently active tab (for the badge dot). */
  activeAppliedFilterCount: number;
  appliedFilterCount: number;
}

const SalesReportFilterContext = createContext<SalesReportFilterContextValue | null>(null);

export function SalesReportFilterProvider({ children }: { children: ReactNode }) {
  const [activeTab, setActiveTab] = useState<ReportTab>(REPORT_TABS[0]);
  const [currentPage, setCurrentPage] = useState(1);

  const [pharmacySalesAdvancedFilters, setPharmacySalesAdvancedFilters] =
    useState<PharmacySalesAdvancedFilters>(() => emptyPharmacySalesAdvancedFilters());

  const [pharmacySalesDetailsAdvancedFilters, setPharmacySalesDetailsAdvancedFilters] =
    useState<PharmacySalesDetailsAdvancedFilters>(() => emptyPharmacySalesDetailsAdvancedFilters());

  const [pharmacyTaxCollectionAdvancedFilters, setPharmacyTaxCollectionAdvancedFilters] =
    useState<PharmacyTaxCollectionAdvancedFilters>(() => emptyPharmacyTaxCollectionAdvancedFilters());

  const [woSummaryAdvancedFilters, setWoSummaryAdvancedFilters] =
    useState<WorkOrderSummaryAdvancedFilters>(() => emptyWorkOrderSummaryAdvancedFilters());

  const [woDetailsAdvancedFilters, setWoDetailsAdvancedFilters] =
    useState<WorkOrderDetailsAdvancedFilters>(() => emptyWorkOrderDetailsAdvancedFilters());

  const [cbSummaryAdvancedFilters, setCbSummaryAdvancedFilters] =
    useState<ConsolidatedBillSummaryAdvancedFilters>(() => emptyConsolidatedBillSummaryAdvancedFilters());

  const activeAppliedFilterCount = useMemo(() => {
    switch (activeTab) {
      case 'Pharmacy Sales Summary':
        return countPharmacySalesAppliedFilters('', pharmacySalesAdvancedFilters);
      case 'Pharmacy Sales Details':
        return countPharmacySalesDetailsAppliedFilters('', pharmacySalesDetailsAdvancedFilters);
      case 'Pharmacy Tax Collection':
        return countPharmacyTaxCollectionAppliedFilters('', pharmacyTaxCollectionAdvancedFilters);
      case 'Work Order Summary':
        return Object.entries(woSummaryAdvancedFilters).filter(
          ([k, v]) => k !== 'patientGdid' && String(v).trim() !== '',
        ).length;
      case 'Work Order Details':
        return Object.entries(woDetailsAdvancedFilters).filter(
          ([k, v]) => k !== 'patientGdid' && String(v).trim() !== '',
        ).length;
      case 'Consolidated Bill Summary':
        return Object.entries(cbSummaryAdvancedFilters).filter(
          ([k, v]) => k !== 'patientGdid' && String(v).trim() !== '',
        ).length;
      default:
        return 0;
    }
  }, [
    activeTab,
    pharmacySalesAdvancedFilters,
    pharmacySalesDetailsAdvancedFilters,
    pharmacyTaxCollectionAdvancedFilters,
    woSummaryAdvancedFilters,
    woDetailsAdvancedFilters,
    cbSummaryAdvancedFilters,
  ]);

  const value = useMemo(
    () => ({
      activeTab,
      setActiveTab,
      currentPage,
      setCurrentPage,
      pharmacySalesAdvancedFilters,
      setPharmacySalesAdvancedFilters,
      pharmacySalesDetailsAdvancedFilters,
      setPharmacySalesDetailsAdvancedFilters,
      pharmacyTaxCollectionAdvancedFilters,
      setPharmacyTaxCollectionAdvancedFilters,
      woSummaryAdvancedFilters,
      setWoSummaryAdvancedFilters,
      woDetailsAdvancedFilters,
      setWoDetailsAdvancedFilters,
      cbSummaryAdvancedFilters,
      setCbSummaryAdvancedFilters,
      activeAppliedFilterCount,
      appliedFilterCount: activeAppliedFilterCount,
    }),
    [
      activeTab,
      currentPage,
      pharmacySalesAdvancedFilters,
      pharmacySalesDetailsAdvancedFilters,
      pharmacyTaxCollectionAdvancedFilters,
      woSummaryAdvancedFilters,
      woDetailsAdvancedFilters,
      cbSummaryAdvancedFilters,
      activeAppliedFilterCount,
    ],
  );

  return (
    <SalesReportFilterContext.Provider value={value}>
      {children}
    </SalesReportFilterContext.Provider>
  );
}

export function useSalesReportFilter(): SalesReportFilterContextValue {
  const ctx = useContext(SalesReportFilterContext);
  if (!ctx) throw new Error('useSalesReportFilter must be used within SalesReportFilterProvider');
  return ctx;
}

/** Returns null when outside the provider (safe for SearchBar). */
export function useSalesReportFilterOptional(): SalesReportFilterContextValue | null {
  return useContext(SalesReportFilterContext);
}
