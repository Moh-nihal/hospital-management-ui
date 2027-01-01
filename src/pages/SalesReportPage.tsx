import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Banknote,
  Calculator,
  ChartNoAxesColumnIncreasing,
  CreditCard,
  FileText,
  Loader2,
  RefreshCw,
  Receipt,
  Smartphone,
  Tags,
  Wallet,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
} from 'lucide-react';
import MainLayout from '@/components/layout/MainLayout';
import GradientHeader from '@/components/header/GradientHeader';
import { ScrollableTabBar } from '@/components/ui/ScrollableTabBar';
import { TruncatedTooltip } from '@/components/table/TruncatedTooltip';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import SearchInput from '@/components/table/SearchInput';
import type { WorkOrderSummaryAdvancedFilters } from '@/components/reports/WorkOrderSummaryFilterDialog';
import type { WorkOrderDetailsAdvancedFilters } from '@/components/reports/WorkOrderDetailsFilterDialog';
import { ReportExportButton } from '@/components/reports/ReportExportButton';
import {
  ReportPaginationFooter,
  ReportSummaryCard,
  ReportSummaryGrid,
  ReportTableEmptyRow,
  ReportTableLoadingRow,
  ReportTh,
} from '@/components/reports/ReportPrimitives';
import {
  REPORT_BODY,
  REPORT_CAPTION,
  REPORT_PAGE,
  REPORT_ROW,
  REPORT_ROW_ACTION,
  REPORT_SUMMARY_SECTION,
  REPORT_TABLE_ACTIONS,
  REPORT_TABLE_CARD,
  REPORT_TABLE_SCROLL,
  REPORT_TABLE_TOOLBAR,
  REPORT_TC as TC,
  REPORT_TC_ACTION,
  REPORT_TC_MUTED as TCM,
  REPORT_TCR as TCR,
  REPORT_TH,
  REPORT_THEAD,
  REPORT_THEAD_ROW,
  REPORT_TITLE,
  REPORT_TOTAL_ROW,
  reportPaymentStatusClass,
  type ReportPageSize,
} from '@/components/reports/reportStyles';
import { downloadCsvFile, fetchAllPaginatedReportRows } from '@/lib/reportCsvExport';
import { useToast } from '@/hooks/use-toast';
import {
  PatientFilePreviewSheet,
  type PatientFilePreviewTarget,
} from '@/components/patient/PatientFilePreviewSheet';
import {
  countPharmacySalesAppliedFilters,
  emptyPharmacySalesAdvancedFilters,
  emptyPharmacySalesSummaryMetrics,
  fetchPharmacySalesGetSummary,
  fetchPharmacySalesInitialRecords,
  fetchPharmacySalesInvoicePreview,
  openPharmacySalesInvoicePreviewInNewTab,
  PHARMACY_SALES_EXPORT_PAGE_SIZE,
  toSalesBillRow,
  type PharmacySalesAdvancedFilters,
  type PharmacySalesSummaryMetrics,
} from '@/lib/pharmacySalesSummaryWorkflow';
import {
  countPharmacySalesDetailsAppliedFilters,
  emptyPharmacySalesDetailsAdvancedFilters,
  fetchPharmacySalesDetailsGetSummary,
  fetchPharmacySalesDetailsInitialRecords,
  mapWorkflowRowToSalesItemDetail,
  type PharmacySalesDetailsAdvancedFilters,
} from '@/lib/pharmacySalesDetailsWorkflow';
import { cn, countNonEmptyStringRecord } from '@/lib/utils';
import { aggregateSummary, formatInr, type SalesBillRow } from '@/lib/salesReportMockData';
import { aggregateItemSummary, fmtNum, type SalesItemDetailRow } from '@/lib/pharmacySalesDetailsMockData';
import {
  fmtPct,
} from '@/lib/pharmacyTaxCollectionMockData';
import {
  fetchPharmacyTaxCollectionInitialRecords,
  fetchPharmacyTaxCollectionSummary,
  mapWorkflowRowToTaxDetail,
  type TaxCollectionDetailRow,
  type TaxCollectionSummaryRow,
} from '@/lib/pharmacyTaxCollectionWorkflow';
import {
  fetchPharmacyHsnDetailsSummary,
  type HsnDetailsSummaryRow,
} from '@/lib/pharmacyHsnDetailsWorkflow';
import {
  aggregateWorkOrderSummary,
  formatDmyTime,
  sortWorkOrderRows,
  type WorkOrderSortKey,
  type WorkOrderSummaryRow,
} from '@/lib/workOrderSummaryMockData';
import {
  emptyWorkOrderSummaryMetrics,
  fetchWorkOrderSummaryFilePreview,
  fetchWorkOrderSummaryInitialRecords,
  fetchWorkOrderSummaryMetrics,
  mapWorkflowRowToWorkOrderSummary,
  openWorkOrderSummaryInvoicePreviewInNewTab,
  type WorkOrderSummaryMetrics,
} from '@/lib/workOrderSummaryWorkflow';
import {
  aggregateWorkOrderDetails,
  emptyWorkOrderDetailsMetrics,
  fetchWorkOrderDetailsInitialRecords,
  fetchWorkOrderDetailsSummary,
  mapWorkflowRowToWorkOrderDetails,
  type WorkOrderDetailsMetrics,
  type WorkOrderDetailsRow,
} from '@/lib/workOrderDetailsWorkflow';
import type { ConsolidatedBillSummaryAdvancedFilters } from '@/components/reports/ConsolidatedBillSummaryFilterDialog';
import { useSalesReportFilter, REPORT_TABS } from '@/context/SalesReportFilterContext';
import {
  aggregateConsolidatedBillSummary,
  emptyConsolidatedBillSummaryMetrics,
  fetchConsolidatedBillSummaryInitialRecords,
  fetchConsolidatedBillSummarySummary,
  mapWorkflowRowToConsolidatedBillSummary,
  type ConsolidatedBillSummaryMetrics,
  type ConsolidatedBillSummaryRow,
} from '@/lib/consolidatedBillSummaryWorkflow';
import { useGlobalSearch } from '@/context/GlobalSearchContext';
import HighlightText from '@/components/ui/HighlightText';
import {
  GLOBAL_SEARCH_REPORTS_WORKFLOW_ID,
  GLOBAL_SEARCH_PHARMACY_SALES_SUMMARY_ACTION,
  GLOBAL_SEARCH_PHARMACY_SALES_DETAILS_ACTION,
  GLOBAL_SEARCH_PHARMACY_TAX_COLLECTION_ACTION,
  GLOBAL_SEARCH_WORK_ORDER_SUMMARY_ACTION,
  GLOBAL_SEARCH_WORK_ORDER_DETAILS_ACTION,
  GLOBAL_SEARCH_CONSOLIDATED_BILL_SUMMARY_ACTION,
} from '@/config';
import { extractGlobalSearchRawRows, matchesGlobalSearch } from '@/lib/globalSearchFilter';
import { cleanParsedArray, postToWorkflow } from '@/lib/api';

const HSN_SUMMARY_PAGE_SIZE = 10;

/** List search box hint — server filters by patient name (`searchParams`). */
const REPORT_LIST_SEARCH_PLACEHOLDER = 'Search by patient name';

const SalesReportPage = () => {
  const { toast } = useToast();
  const {
    activeTab,
    setActiveTab,
    currentPage,
    setCurrentPage,
    pharmacySalesAdvancedFilters,
    setPharmacySalesAdvancedFilters,
    pharmacySalesDetailsAdvancedFilters,
    setPharmacySalesDetailsAdvancedFilters,
    pharmacyTaxCollectionAdvancedFilters,
    woSummaryAdvancedFilters,
    setWoSummaryAdvancedFilters,
    woDetailsAdvancedFilters,
    setWoDetailsAdvancedFilters,
    cbSummaryAdvancedFilters,
    setCbSummaryAdvancedFilters,
  } = useSalesReportFilter();
  const [pharmacySalesSummaryRows, setPharmacySalesSummaryRows] = useState<SalesBillRow[]>([]);
  const [pharmacySalesTotalCount, setPharmacySalesTotalCount] = useState(0);
  const [pharmacySummaryMetrics, setPharmacySummaryMetrics] = useState<PharmacySalesSummaryMetrics | null>(null);
  const [pharmacySalesSummaryLoading, setPharmacySalesSummaryLoading] = useState(
    () => activeTab === 'Pharmacy Sales Summary',
  );
  const [exportLoading, setExportLoading] = useState(false);
  const [pharmacyInvoicePreview, setPharmacyInvoicePreview] = useState<PatientFilePreviewTarget | null>(
    null,
  );
  const [pharmacyInvoiceRowLoadingId, setPharmacyInvoiceRowLoadingId] = useState<string | null>(null);
  const [workOrderInvoicePreview, setWorkOrderInvoicePreview] = useState<PatientFilePreviewTarget | null>(
    null,
  );
  const [workOrderInvoiceRowLoadingId, setWorkOrderInvoiceRowLoadingId] = useState<string | null>(null);
  const [pharmacySalesDetailsRows, setPharmacySalesDetailsRows] = useState<SalesItemDetailRow[]>([]);
  const [pharmacySalesDetailsTotalCount, setPharmacySalesDetailsTotalCount] = useState(0);
  const [pharmacySalesDetailsMetrics, setPharmacySalesDetailsMetrics] = useState<PharmacySalesSummaryMetrics | null>(
    null,
  );
  const [pharmacySalesDetailsLoading, setPharmacySalesDetailsLoading] = useState(
    () => activeTab === 'Pharmacy Sales Details',
  );
  const [pharmacyTaxCollectionRows, setPharmacyTaxCollectionRows] = useState<TaxCollectionDetailRow[]>([]);
  const [pharmacyTaxCollectionTotalCount, setPharmacyTaxCollectionTotalCount] = useState(0);
  const [pharmacyTaxCollectionSummaryRows, setPharmacyTaxCollectionSummaryRows] = useState<TaxCollectionSummaryRow[]>(
    [],
  );
  const [pharmacyTaxCollectionLoading, setPharmacyTaxCollectionLoading] = useState(
    () => activeTab === 'Pharmacy Tax Collection',
  );
  const [pharmacyTaxCollectionSummaryLoading, setPharmacyTaxCollectionSummaryLoading] = useState(false);
  const [taxSummaryLastRefreshedAt, setTaxSummaryLastRefreshedAt] = useState<Date | null>(null);
  const taxSummaryAbortRef = useRef<AbortController | null>(null);
  const loadTaxSummaryRef = useRef<() => Promise<void>>(async () => {});
  const [pharmacyHsnDetailsSummaryRows, setPharmacyHsnDetailsSummaryRows] = useState<HsnDetailsSummaryRow[]>(
    [],
  );
  const [pharmacyHsnDetailsSummaryTotalCount, setPharmacyHsnDetailsSummaryTotalCount] = useState(0);
  const [pharmacyHsnDetailsSummaryLoading, setPharmacyHsnDetailsSummaryLoading] = useState(false);
  const [hsnSummaryLastRefreshedAt, setHsnSummaryLastRefreshedAt] = useState<Date | null>(null);
  const hsnSummaryAbortRef = useRef<AbortController | null>(null);
  const loadHsnSummaryRef = useRef<(page?: number) => Promise<void>>(async () => {});
  const taxCollectionSummariesReadyRef = useRef(false);
  const [hsnSummaryPage, setHsnSummaryPage] = useState(1);
  const hsnSummaryPageRef = useRef(hsnSummaryPage);
  hsnSummaryPageRef.current = hsnSummaryPage;
  const [listSearch, setListSearch] = useState('');
  const [debouncedListSearch, setDebouncedListSearch] = useState('');
  const [pageSize, setPageSize] = useState<ReportPageSize>(100);
  const [woSort, setWoSort] = useState<{ key: WorkOrderSortKey; dir: 'asc' | 'desc' }>({
    key: 'billDate',
    dir: 'desc',
  });
  const [woSummaryRows, setWoSummaryRows] = useState<WorkOrderSummaryRow[]>([]);
  const [woSummaryTotalCount, setWoSummaryTotalCount] = useState(0);
  const [woSummaryMetrics, setWoSummaryMetrics] = useState<WorkOrderSummaryMetrics | null>(null);
  const [woSummaryLoading, setWoSummaryLoading] = useState(
    () => activeTab === 'Work Order Summary',
  );
  const [woDetailsRows, setWoDetailsRows] = useState<WorkOrderDetailsRow[]>([]);
  const [woDetailsTotalCount, setWoDetailsTotalCount] = useState(0);
  const [woDetailsMetrics, setWoDetailsMetrics] = useState<WorkOrderDetailsMetrics | null>(null);
  const [woDetailsLoading, setWoDetailsLoading] = useState(
    () => activeTab === 'Work Order Details',
  );
  const [cbSummaryRows, setCbSummaryRows] = useState<ConsolidatedBillSummaryRow[]>([]);
  const [cbSummaryTotalCount, setCbSummaryTotalCount] = useState(0);
  const [cbSummaryMetrics, setCbSummaryMetrics] = useState<ConsolidatedBillSummaryMetrics | null>(null);
  const [cbSummaryLoading, setCbSummaryLoading] = useState(
    () => activeTab === 'Consolidated Bill Summary',
  );

  // -- Global Search State (Unique action trigger per report tab) --
  const { query: globalSearchQuery } = useGlobalSearch();
  const isGlobalSearchActive = Boolean(globalSearchQuery.trim());
  const [globalSearchResults, setGlobalSearchResults] = useState<
    | SalesBillRow[]
    | SalesItemDetailRow[]
    | TaxCollectionDetailRow[]
    | WorkOrderSummaryRow[]
    | WorkOrderDetailsRow[]
    | ConsolidatedBillSummaryRow[]
    | null
  >(null);
  const [isGlobalSearching, setIsGlobalSearching] = useState(false);
  const globalSearchAbortRef = useRef<AbortController | null>(null);
  const globalSearchGenerationRef = useRef(0);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedListSearch((prev) => {
        if (prev !== listSearch) {
          setCurrentPage(1);
        }
        return listSearch;
      });
    }, 300);

    return () => clearTimeout(t);
  }, [listSearch, setCurrentPage]);

  useEffect(() => {
    setListSearch('');
    setCurrentPage(1);
  }, [activeTab, setCurrentPage]);

  // Global search effect across all report tabs
  useEffect(() => {
    const query = globalSearchQuery.trim();
    if (!query) {
      globalSearchAbortRef.current?.abort();
      setIsGlobalSearching(false);
      setGlobalSearchResults(null);
      return;
    }

    setCurrentPage(1);
    setIsGlobalSearching(true);
    setGlobalSearchResults(null);
    const generation = ++globalSearchGenerationRef.current;

    const timer = window.setTimeout(async () => {
      globalSearchAbortRef.current?.abort();
      const controller = new AbortController();
      globalSearchAbortRef.current = controller;

      setIsGlobalSearching(true);
      try {
        let action = GLOBAL_SEARCH_PHARMACY_SALES_SUMMARY_ACTION;
        if (activeTab === 'Pharmacy Sales Details') {
          action = GLOBAL_SEARCH_PHARMACY_SALES_DETAILS_ACTION;
        } else if (activeTab === 'Pharmacy Tax Collection') {
          action = GLOBAL_SEARCH_PHARMACY_TAX_COLLECTION_ACTION;
        } else if (activeTab === 'Work Order Summary') {
          action = GLOBAL_SEARCH_WORK_ORDER_SUMMARY_ACTION;
        } else if (activeTab === 'Work Order Details') {
          action = GLOBAL_SEARCH_WORK_ORDER_DETAILS_ACTION;
        } else if (activeTab === 'Consolidated Bill Summary') {
          action = GLOBAL_SEARCH_CONSOLIDATED_BILL_SUMMARY_ACTION;
        }

        const { data, error } = await postToWorkflow<any>(
          GLOBAL_SEARCH_REPORTS_WORKFLOW_ID,
          { action, searchParams: query },
          controller.signal,
        );

        if (generation !== globalSearchGenerationRef.current) return;

        if (error) {
          if (error !== 'Request cancelled') {
            console.error(`Global search error for ${activeTab}:`, error);
          }
          let fallbackRows: any[] = [];
          if (activeTab === 'Work Order Summary') {
            fallbackRows = woSummaryRows.filter((row) =>
              matchesGlobalSearch(query, [
                row.workOrderId,
                row.billNo,
                row.patientId,
                row.patientName,
                row.doctor,
                row.appointmentId,
                row.appointmentType,
                row.paymentStatus,
                row.fileId,
              ]),
            );
          } else if (activeTab === 'Work Order Details') {
            fallbackRows = woDetailsRows.filter((row) =>
              matchesGlobalSearch(query, [
                row.workOrderId,
                row.billNo,
                row.patientId,
                row.patientName,
                row.doctor,
                row.appointmentId,
                row.appointmentType,
                row.product,
                row.type,
                row.category,
              ]),
            );
          } else if (activeTab === 'Consolidated Bill Summary') {
            fallbackRows = cbSummaryRows.filter((row) =>
              matchesGlobalSearch(query, [
                row.consolidateBillNumber,
                row.appointmentId,
                row.patientId,
                row.patientName,
                row.doctor,
                row.appointmentType,
                row.type,
              ]),
            );
          } else if (activeTab === 'Pharmacy Sales Summary') {
            fallbackRows = pharmacySalesSummaryRows.filter((row) =>
              matchesGlobalSearch(query, [
                row.saleId,
                row.billNo,
                row.patient,
                row.doctor,
                row.patientType,
                row.ipOpNumber,
                row.patientPhone,
              ]),
            );
          } else if (activeTab === 'Pharmacy Sales Details') {
            fallbackRows = pharmacySalesDetailsRows.filter((row) =>
              matchesGlobalSearch(query, [
                row.saleId,
                row.billNo,
                row.patientName,
                row.docName,
                row.productName,
                row.manufacturer,
                row.batch,
                row.patientType,
                row.ipOpNumber,
              ]),
            );
          } else if (activeTab === 'Pharmacy Tax Collection') {
            fallbackRows = pharmacyTaxCollectionRows.filter((row) =>
              matchesGlobalSearch(query, [
                row.billNo,
                row.productName,
                row.hsnCode,
              ]),
            );
          }
          setGlobalSearchResults(fallbackRows);
          return;
        }

        const rawRows = extractGlobalSearchRawRows(data);
        const cleaned = cleanParsedArray(rawRows);

        let mapped: any[] = [];
        if (activeTab === 'Pharmacy Sales Summary') {
          mapped = cleaned.map((r) => toSalesBillRow(r as Record<string, unknown>));
        } else if (activeTab === 'Pharmacy Sales Details') {
          mapped = cleaned.map((r) => mapWorkflowRowToSalesItemDetail(r as Record<string, unknown>));
        } else if (activeTab === 'Pharmacy Tax Collection') {
          mapped = cleaned.map((r) => mapWorkflowRowToTaxDetail(r as Record<string, unknown>));
        } else if (activeTab === 'Work Order Summary') {
          mapped = cleaned.map((r, idx) => mapWorkflowRowToWorkOrderSummary(r as Record<string, unknown>, idx));
        } else if (activeTab === 'Work Order Details') {
          mapped = cleaned.map((r, idx) => mapWorkflowRowToWorkOrderDetails(r as Record<string, unknown>, idx));
        } else if (activeTab === 'Consolidated Bill Summary') {
          mapped = cleaned.map((r, idx) => mapWorkflowRowToConsolidatedBillSummary(r as Record<string, unknown>, idx));
        }

        // Deduplicate rows by ID
        const seen = new Set<string>();
        const unique = mapped.filter((item) => {
          const id = item.id != null && item.id !== '' ? item.id : JSON.stringify(item);
          if (seen.has(id)) return false;
          seen.add(id);
          return true;
        });

        // Filter by global search query in case workflow returns broad or unfiltered data
        let filtered: any[] = unique;
        if (activeTab === 'Work Order Summary') {
          filtered = (unique as WorkOrderSummaryRow[]).filter((row) =>
            matchesGlobalSearch(query, [
              row.workOrderId,
              row.billNo,
              row.patientId,
              row.patientName,
              row.doctor,
              row.appointmentId,
              row.appointmentType,
              row.paymentStatus,
              row.fileId,
              row.organizationGdid,
              formatDmyTime(row.billDate).dmy,
              formatDmyTime(row.billDate).t,
              String(row.billAmount),
              String(row.discountAmount),
              String(row.addDiscountAmount),
              String(row.netAmount),
            ]),
          );
          if (filtered.length === 0 && woSummaryRows.length > 0) {
            const fallback = woSummaryRows.filter((row) =>
              matchesGlobalSearch(query, [
                row.workOrderId,
                row.billNo,
                row.patientId,
                row.patientName,
                row.doctor,
                row.appointmentId,
                row.appointmentType,
                row.paymentStatus,
                row.fileId,
                row.organizationGdid,
                formatDmyTime(row.billDate).dmy,
                formatDmyTime(row.billDate).t,
                String(row.billAmount),
                String(row.discountAmount),
                String(row.addDiscountAmount),
                String(row.netAmount),
              ]),
            );
            if (fallback.length > 0) {
              filtered = fallback;
            }
          }
        } else if (activeTab === 'Work Order Details') {
          filtered = (unique as WorkOrderDetailsRow[]).filter((row) =>
            matchesGlobalSearch(query, [
              row.workOrderId,
              row.billNo,
              row.patientId,
              row.patientName,
              row.doctor,
              row.appointmentId,
              row.appointmentType,
              row.product,
              row.type,
              row.category,
              row.organizationGdid,
              row.serviceDate,
              row.billDate,
              String(row.rate),
              String(row.totalAmount),
              String(row.discountAmount),
              String(row.netAmount),
            ]),
          );
          if (filtered.length === 0 && woDetailsRows.length > 0) {
            const fallback = woDetailsRows.filter((row) =>
              matchesGlobalSearch(query, [
                row.workOrderId,
                row.billNo,
                row.patientId,
                row.patientName,
                row.doctor,
                row.appointmentId,
                row.appointmentType,
                row.product,
                row.type,
                row.category,
                row.organizationGdid,
                row.serviceDate,
                row.billDate,
                String(row.rate),
                String(row.totalAmount),
                String(row.discountAmount),
                String(row.netAmount),
              ]),
            );
            if (fallback.length > 0) {
              filtered = fallback;
            }
          }
        } else if (activeTab === 'Consolidated Bill Summary') {
          filtered = (unique as ConsolidatedBillSummaryRow[]).filter((row) =>
            matchesGlobalSearch(query, [
              row.consolidateBillNumber,
              row.appointmentId,
              row.patientId,
              row.patientName,
              row.doctor,
              row.appointmentType,
              row.type,
              row.paymentStatus,
              row.invoiceId,
              row.organizationGdid,
              row.billDate,
              String(row.totalAmount),
              String(row.discountAmount),
              String(row.netAmount),
              String(row.billAmount),
            ]),
          );
          if (filtered.length === 0 && cbSummaryRows.length > 0) {
            const fallback = cbSummaryRows.filter((row) =>
              matchesGlobalSearch(query, [
                row.consolidateBillNumber,
                row.appointmentId,
                row.patientId,
                row.patientName,
                row.doctor,
                row.appointmentType,
                row.type,
                row.paymentStatus,
                row.invoiceId,
                row.organizationGdid,
                row.billDate,
                String(row.totalAmount),
                String(row.discountAmount),
                String(row.netAmount),
                String(row.billAmount),
              ]),
            );
            if (fallback.length > 0) {
              filtered = fallback;
            }
          }
        } else if (activeTab === 'Pharmacy Sales Summary') {
          filtered = (unique as SalesBillRow[]).filter((row) =>
            matchesGlobalSearch(query, [
              row.saleId,
              row.billNo,
              row.patient,
              row.doctor,
              row.patientType,
              row.ipOpNumber,
              row.patientPhone,
              row.billDate,
            ]),
          );
          if (filtered.length === 0 && pharmacySalesSummaryRows.length > 0) {
            const fallback = pharmacySalesSummaryRows.filter((row) =>
              matchesGlobalSearch(query, [
                row.saleId,
                row.billNo,
                row.patient,
                row.doctor,
                row.patientType,
                row.ipOpNumber,
                row.patientPhone,
                row.billDate,
              ]),
            );
            if (fallback.length > 0) {
              filtered = fallback;
            }
          }
        } else if (activeTab === 'Pharmacy Sales Details') {
          filtered = (unique as SalesItemDetailRow[]).filter((row) =>
            matchesGlobalSearch(query, [
              row.saleId,
              row.billNo,
              row.patientName,
              row.docName,
              row.productName,
              row.manufacturer,
              row.batch,
              row.patientType,
              row.ipOpNumber,
              row.hsnCode,
              row.billDate,
              String(row.netAmt),
            ]),
          );
          if (filtered.length === 0 && pharmacySalesDetailsRows.length > 0) {
            const fallback = pharmacySalesDetailsRows.filter((row) =>
              matchesGlobalSearch(query, [
                row.saleId,
                row.billNo,
                row.patientName,
                row.docName,
                row.productName,
                row.manufacturer,
                row.batch,
                row.patientType,
                row.ipOpNumber,
                row.hsnCode,
                row.billDate,
                String(row.netAmt),
              ]),
            );
            if (fallback.length > 0) {
              filtered = fallback;
            }
          }
        } else if (activeTab === 'Pharmacy Tax Collection') {
          filtered = (unique as TaxCollectionDetailRow[]).filter((row) =>
            matchesGlobalSearch(query, [
              row.billNo,
              row.productName,
              row.hsnCode,
              row.billDate,
              String(row.totalAmt),
            ]),
          );
          if (filtered.length === 0 && pharmacyTaxCollectionRows.length > 0) {
            const fallback = pharmacyTaxCollectionRows.filter((row) =>
              matchesGlobalSearch(query, [
                row.billNo,
                row.productName,
                row.hsnCode,
                row.billDate,
                String(row.totalAmt),
              ]),
            );
            if (fallback.length > 0) {
              filtered = fallback;
            }
          }
        }

        if (generation === globalSearchGenerationRef.current) {
          setGlobalSearchResults(filtered);
        }
      } catch (err: any) {
        if (err.name === 'AbortError') return;
        console.error(`Global search error for ${activeTab}:`, err);
        if (generation === globalSearchGenerationRef.current) {
          setGlobalSearchResults([]);
        }
      } finally {
        if (generation === globalSearchGenerationRef.current) {
          setIsGlobalSearching(false);
        }
      }
    }, 500);

    return () => {
      window.clearTimeout(timer);
      globalSearchAbortRef.current?.abort();
    };
  }, [activeTab, globalSearchQuery]);

  useEffect(() => {
    if (activeTab !== 'Pharmacy Sales Summary') {
      return;
    }
    const ac = new AbortController();
    setPharmacySalesSummaryLoading(true);
    void (async () => {
      const listP = fetchPharmacySalesInitialRecords(
        {
          page: currentPage,
          pageSize,
          search: debouncedListSearch,
          advancedFilters: pharmacySalesAdvancedFilters,
        },
        ac.signal,
      );
      const summaryP = fetchPharmacySalesGetSummary(
        {
          search: debouncedListSearch,
          advancedFilters: pharmacySalesAdvancedFilters,
        },
        ac.signal,
      );
      const [listResult, sumResult] = await Promise.allSettled([listP, summaryP]);
      if (ac.signal.aborted) {
        return;
      }
      setPharmacySalesSummaryLoading(false);

      if (listResult.status === 'fulfilled') {
        const { rows, totalCount, error: listErr } = listResult.value;
        if (listErr) {
          if (listErr !== 'Request cancelled') {
            toast({
              title: 'Could not load pharmacy sales',
              description: listErr,
              variant: 'destructive',
            });
          }
          setPharmacySalesSummaryRows([]);
          setPharmacySalesTotalCount(0);
        } else {
          setPharmacySalesSummaryRows(rows);
          setPharmacySalesTotalCount(totalCount);
        }
      } else {
        if (listResult.reason?.name !== 'AbortError') {
          toast({
            title: 'Could not load pharmacy sales',
            description: 'Request failed',
            variant: 'destructive',
          });
        }
        setPharmacySalesSummaryRows([]);
        setPharmacySalesTotalCount(0);
      }

      if (sumResult.status === 'fulfilled') {
        const { metrics, error: sumErr } = sumResult.value;
        if (sumErr) {
          if (sumErr !== 'Request cancelled') {
            toast({
              title: 'Could not load sales summary',
              description: sumErr,
              variant: 'destructive',
            });
          }
          setPharmacySummaryMetrics(emptyPharmacySalesSummaryMetrics());
        } else {
          setPharmacySummaryMetrics(metrics);
        }
      } else {
        if (sumResult.reason?.name !== 'AbortError') {
          toast({ title: 'Could not load sales summary', description: 'Request failed', variant: 'destructive' });
        }
        setPharmacySummaryMetrics(emptyPharmacySalesSummaryMetrics());
      }
    })();
    return () => {
      ac.abort();
    };
  }, [activeTab, currentPage, pageSize, debouncedListSearch, pharmacySalesAdvancedFilters, toast]);

  useEffect(() => {
    if (activeTab !== 'Pharmacy Sales Details') {
      return;
    }
    const ac = new AbortController();
    setPharmacySalesDetailsLoading(true);
    void (async () => {
      const listP = fetchPharmacySalesDetailsInitialRecords(
        {
          page: currentPage,
          pageSize,
          search: debouncedListSearch,
          advancedFilters: pharmacySalesDetailsAdvancedFilters,
        },
        ac.signal,
      );
      const summaryP = fetchPharmacySalesDetailsGetSummary(
        {
          search: debouncedListSearch,
          advancedFilters: pharmacySalesDetailsAdvancedFilters,
        },
        ac.signal,
      );
      const [listResult, sumResult] = await Promise.allSettled([listP, summaryP]);
      if (ac.signal.aborted) {
        return;
      }
      setPharmacySalesDetailsLoading(false);

      if (listResult.status === 'fulfilled') {
        const { rows, totalCount, error: listErr } = listResult.value;
        if (listErr) {
          if (listErr !== 'Request cancelled') {
            toast({
              title: 'Could not load pharmacy sales details',
              description: listErr,
              variant: 'destructive',
            });
          }
          setPharmacySalesDetailsRows([]);
          setPharmacySalesDetailsTotalCount(0);
        } else {
          setPharmacySalesDetailsRows(rows);
          setPharmacySalesDetailsTotalCount(totalCount);
        }
      } else {
        if (listResult.reason?.name !== 'AbortError') {
          toast({
            title: 'Could not load pharmacy sales details',
            description: 'Request failed',
            variant: 'destructive',
          });
        }
        setPharmacySalesDetailsRows([]);
        setPharmacySalesDetailsTotalCount(0);
      }

      if (sumResult.status === 'fulfilled') {
        const { metrics, error: sumErr } = sumResult.value;
        if (sumErr) {
          if (sumErr !== 'Request cancelled') {
            toast({
              title: 'Could not load sales details summary',
              description: sumErr,
              variant: 'destructive',
            });
          }
          setPharmacySalesDetailsMetrics(emptyPharmacySalesSummaryMetrics());
        } else {
          setPharmacySalesDetailsMetrics(metrics);
        }
      } else {
        if (sumResult.reason?.name !== 'AbortError') {
          toast({
            title: 'Could not load sales details summary',
            description: 'Request failed',
            variant: 'destructive',
          });
        }
        setPharmacySalesDetailsMetrics(emptyPharmacySalesSummaryMetrics());
      }
    })();
    return () => {
      ac.abort();
    };
  }, [activeTab, currentPage, pageSize, debouncedListSearch, pharmacySalesDetailsAdvancedFilters, toast]);

  useEffect(() => {
    if (activeTab !== 'Pharmacy Tax Collection') {
      return;
    }
    const ac = new AbortController();
    setPharmacyTaxCollectionLoading(true);
    void (async () => {
      const listResult = await fetchPharmacyTaxCollectionInitialRecords(
        {
          page: currentPage,
          pageSize,
          search: debouncedListSearch,
          advancedFilters: pharmacyTaxCollectionAdvancedFilters,
        },
        ac.signal,
      ).then(
        (value) => ({ status: 'fulfilled' as const, value }),
        (reason) => ({ status: 'rejected' as const, reason }),
      );
      if (ac.signal.aborted) {
        return;
      }
      setPharmacyTaxCollectionLoading(false);

      if (listResult.status === 'fulfilled') {
        const { rows, totalCount, error: listErr } = listResult.value;
        if (listErr) {
          if (listErr !== 'Request cancelled') {
            toast({
              title: 'Could not load tax collection details',
              description: listErr,
              variant: 'destructive',
            });
          }
          setPharmacyTaxCollectionRows([]);
          setPharmacyTaxCollectionTotalCount(0);
        } else {
          setPharmacyTaxCollectionRows(rows);
          setPharmacyTaxCollectionTotalCount(totalCount);
        }
      } else {
        if (listResult.reason?.name !== 'AbortError') {
          toast({
            title: 'Could not load tax collection details',
            description: 'Request failed',
            variant: 'destructive',
          });
        }
        setPharmacyTaxCollectionRows([]);
        setPharmacyTaxCollectionTotalCount(0);
      }
    })();
    return () => {
      ac.abort();
    };
  }, [activeTab, currentPage, pageSize, debouncedListSearch, pharmacyTaxCollectionAdvancedFilters, toast]);

  const loadTaxSummary = useCallback(async () => {
    taxSummaryAbortRef.current?.abort();
    const ac = new AbortController();
    taxSummaryAbortRef.current = ac;
    setPharmacyTaxCollectionSummaryLoading(true);
    try {
      const { rows, error } = await fetchPharmacyTaxCollectionSummary(
        {
          search: debouncedListSearch,
          advancedFilters: pharmacyTaxCollectionAdvancedFilters,
        },
        ac.signal,
      );
      if (ac.signal.aborted) {
        return;
      }
      if (error) {
        if (error !== 'Request cancelled') {
          toast({
            title: 'Could not load tax collection summary',
            description: error,
            variant: 'destructive',
          });
        }
        setPharmacyTaxCollectionSummaryRows([]);
        return;
      }
      setPharmacyTaxCollectionSummaryRows(rows);
      setTaxSummaryLastRefreshedAt(new Date());
    } catch (e) {
      if (ac.signal.aborted || (e as { name?: string })?.name === 'AbortError') {
        return;
      }
      toast({
        title: 'Could not load tax collection summary',
        description: 'Request failed',
        variant: 'destructive',
      });
      setPharmacyTaxCollectionSummaryRows([]);
    } finally {
      if (!ac.signal.aborted) {
        setPharmacyTaxCollectionSummaryLoading(false);
      }
    }
  }, [debouncedListSearch, pharmacyTaxCollectionAdvancedFilters, toast]);

  loadTaxSummaryRef.current = loadTaxSummary;

  useEffect(() => {
    return () => {
      taxSummaryAbortRef.current?.abort();
    };
  }, []);

  const loadHsnSummary = useCallback(async (pageOverride?: number) => {
    const page = pageOverride ?? hsnSummaryPageRef.current;
    const pageSize = HSN_SUMMARY_PAGE_SIZE;
    hsnSummaryAbortRef.current?.abort();
    const ac = new AbortController();
    hsnSummaryAbortRef.current = ac;
    setPharmacyHsnDetailsSummaryLoading(true);
    try {
      const { rows, totalCount, totalIsExact, error } = await fetchPharmacyHsnDetailsSummary(
        {
          page,
          pageSize,
          search: debouncedListSearch,
          advancedFilters: pharmacyTaxCollectionAdvancedFilters,
        },
        ac.signal,
      );
      if (ac.signal.aborted) {
        return;
      }
      if (error) {
        if (error !== 'Request cancelled') {
          toast({
            title: 'Could not load HSN summary',
            description: error,
            variant: 'destructive',
          });
        }
        setPharmacyHsnDetailsSummaryRows([]);
        setPharmacyHsnDetailsSummaryTotalCount(0);
        return;
      }
      const dataRowCount = rows.filter((row) => row.hsnCode !== 'Grand Total').length;
      setPharmacyHsnDetailsSummaryRows(rows);
      setPharmacyHsnDetailsSummaryTotalCount((prev) => {
        if (dataRowCount < pageSize) {
          return (page - 1) * pageSize + dataRowCount;
        }
        if (totalIsExact && totalCount > 0) {
          return totalCount;
        }
        if (prev > 0) {
          return Math.max(prev, (page - 1) * pageSize + dataRowCount);
        }
        return totalCount;
      });
      setHsnSummaryLastRefreshedAt(new Date());
    } catch (e) {
      if (ac.signal.aborted || (e as { name?: string })?.name === 'AbortError') {
        return;
      }
      toast({
        title: 'Could not load HSN summary',
        description: 'Request failed',
        variant: 'destructive',
      });
      setPharmacyHsnDetailsSummaryRows([]);
      setPharmacyHsnDetailsSummaryTotalCount(0);
    } finally {
      if (!ac.signal.aborted) {
        setPharmacyHsnDetailsSummaryLoading(false);
      }
    }
  }, [debouncedListSearch, pharmacyTaxCollectionAdvancedFilters, toast]);

  loadHsnSummaryRef.current = loadHsnSummary;

  useEffect(() => {
    return () => {
      hsnSummaryAbortRef.current?.abort();
    };
  }, []);

  // Auto-fetch both summaries on filter/search Apply. Skip only the first open of this tab.
  useEffect(() => {
    if (activeTab !== 'Pharmacy Tax Collection') {
      taxCollectionSummariesReadyRef.current = false;
      return;
    }
    if (!taxCollectionSummariesReadyRef.current) {
      taxCollectionSummariesReadyRef.current = true;
      return;
    }
    void loadTaxSummaryRef.current();
    setHsnSummaryPage(1);
    void loadHsnSummaryRef.current(1);
  }, [activeTab, debouncedListSearch, pharmacyTaxCollectionAdvancedFilters]);

  useEffect(() => {
    if (activeTab !== 'Work Order Summary') {
      return;
    }
    const ac = new AbortController();
    setWoSummaryLoading(true);
    void (async () => {
      const listP = fetchWorkOrderSummaryInitialRecords(
        {
          page: currentPage,
          pageSize,
          search: debouncedListSearch,
          advancedFilters: woSummaryAdvancedFilters,
        },
        ac.signal,
      );
      const summaryP = fetchWorkOrderSummaryMetrics(
        {
          search: debouncedListSearch,
          advancedFilters: woSummaryAdvancedFilters,
        },
        ac.signal,
      );
      const [listResult, sumResult] = await Promise.allSettled([listP, summaryP]);
      if (ac.signal.aborted) {
        return;
      }
      setWoSummaryLoading(false);

      if (listResult.status === 'fulfilled') {
        const { rows, totalCount, error: listErr } = listResult.value;
        if (listErr) {
          if (listErr !== 'Request cancelled') {
            toast({
              title: 'Could not load work order summary',
              description: listErr,
              variant: 'destructive',
            });
          }
          setWoSummaryRows([]);
          setWoSummaryTotalCount(0);
        } else {
          setWoSummaryRows(rows);
          setWoSummaryTotalCount(totalCount);
        }
      } else {
        if (listResult.reason?.name !== 'AbortError') {
          toast({
            title: 'Could not load work order summary',
            description: 'Request failed',
            variant: 'destructive',
          });
        }
        setWoSummaryRows([]);
        setWoSummaryTotalCount(0);
      }

      if (sumResult.status === 'fulfilled') {
        const { metrics, error: sumErr } = sumResult.value;
        if (sumErr) {
          if (sumErr !== 'Request cancelled') {
            toast({
              title: 'Could not load work order summary totals',
              description: sumErr,
              variant: 'destructive',
            });
          }
          setWoSummaryMetrics(emptyWorkOrderSummaryMetrics());
        } else {
          setWoSummaryMetrics(metrics);
        }
      } else {
        if (sumResult.reason?.name !== 'AbortError') {
          toast({
            title: 'Could not load work order summary totals',
            description: 'Request failed',
            variant: 'destructive',
          });
        }
        setWoSummaryMetrics(emptyWorkOrderSummaryMetrics());
      }
    })();
    return () => {
      ac.abort();
    };
  }, [activeTab, currentPage, pageSize, debouncedListSearch, woSummaryAdvancedFilters, toast]);

  useEffect(() => {
    if (activeTab !== 'Work Order Details') {
      return;
    }
    const ac = new AbortController();
    setWoDetailsLoading(true);
    void (async () => {
      const listP = fetchWorkOrderDetailsInitialRecords(
        {
          page: currentPage,
          pageSize,
          search: debouncedListSearch,
          advancedFilters: woDetailsAdvancedFilters,
        },
        ac.signal,
      );
      const summaryP = fetchWorkOrderDetailsSummary(
        {
          search: debouncedListSearch,
          advancedFilters: woDetailsAdvancedFilters,
        },
        ac.signal,
      );
      const [listResult, sumResult] = await Promise.allSettled([listP, summaryP]);
      if (ac.signal.aborted) {
        return;
      }
      setWoDetailsLoading(false);

      if (listResult.status === 'fulfilled') {
        const { rows, totalCount, error: listErr } = listResult.value;
        if (listErr) {
          if (listErr !== 'Request cancelled') {
            toast({
              title: 'Could not load work order details',
              description: listErr,
              variant: 'destructive',
            });
          }
          setWoDetailsRows([]);
          setWoDetailsTotalCount(0);
        } else {
          setWoDetailsRows(rows);
          setWoDetailsTotalCount(totalCount);
        }
      } else {
        if (listResult.reason?.name !== 'AbortError') {
          toast({
            title: 'Could not load work order details',
            description: 'Request failed',
            variant: 'destructive',
          });
        }
        setWoDetailsRows([]);
        setWoDetailsTotalCount(0);
      }

      if (sumResult.status === 'fulfilled') {
        const { metrics, error: sumErr } = sumResult.value;
        if (sumErr) {
          if (sumErr !== 'Request cancelled') {
            toast({
              title: 'Could not load work order details totals',
              description: sumErr,
              variant: 'destructive',
            });
          }
          setWoDetailsMetrics(emptyWorkOrderDetailsMetrics());
        } else {
          setWoDetailsMetrics(metrics);
        }
      } else {
        if (sumResult.reason?.name !== 'AbortError') {
          toast({
            title: 'Could not load work order details totals',
            description: 'Request failed',
            variant: 'destructive',
          });
        }
        setWoDetailsMetrics(emptyWorkOrderDetailsMetrics());
      }
    })();
    return () => {
      ac.abort();
    };
  }, [activeTab, currentPage, pageSize, debouncedListSearch, woDetailsAdvancedFilters, toast]);


  useEffect(() => {
    if (activeTab !== 'Consolidated Bill Summary') {
      return;
    }
    const ac = new AbortController();
    setCbSummaryLoading(true);
    void (async () => {
      const listP = fetchConsolidatedBillSummaryInitialRecords(
        {
          page: currentPage,
          pageSize,
          search: debouncedListSearch,
          advancedFilters: cbSummaryAdvancedFilters,
        },
        ac.signal,
      );
      const summaryP = fetchConsolidatedBillSummarySummary(
        {
          search: debouncedListSearch,
          advancedFilters: cbSummaryAdvancedFilters,
        },
        ac.signal,
      );
      const [listResult, sumResult] = await Promise.allSettled([listP, summaryP]);
      if (ac.signal.aborted) {
        return;
      }
      setCbSummaryLoading(false);

      if (listResult.status === 'fulfilled') {
        const { rows, totalCount, error: listErr } = listResult.value;
        if (listErr) {
          if (listErr !== 'Request cancelled') {
            toast({
              title: 'Could not load consolidated bill summary',
              description: listErr,
              variant: 'destructive',
            });
          }
          setCbSummaryRows([]);
          setCbSummaryTotalCount(0);
        } else {
          setCbSummaryRows(rows);
          setCbSummaryTotalCount(totalCount);
        }
      } else {
        if (listResult.reason?.name !== 'AbortError') {
          toast({
            title: 'Could not load consolidated bill summary',
            description: 'Request failed',
            variant: 'destructive',
          });
        }
        setCbSummaryRows([]);
        setCbSummaryTotalCount(0);
      }

      if (sumResult.status === 'fulfilled') {
        const { metrics, error: sumErr } = sumResult.value;
        if (sumErr) {
          if (sumErr !== 'Request cancelled') {
            toast({
              title: 'Could not load consolidated bill summary totals',
              description: sumErr,
              variant: 'destructive',
            });
          }
          setCbSummaryMetrics(emptyConsolidatedBillSummaryMetrics());
        } else {
          setCbSummaryMetrics(metrics);
        }
      } else {
        if (sumResult.reason?.name !== 'AbortError') {
          toast({
            title: 'Could not load consolidated bill summary totals',
            description: 'Request failed',
            variant: 'destructive',
          });
        }
        setCbSummaryMetrics(emptyConsolidatedBillSummaryMetrics());
      }
    })();
    return () => {
      ac.abort();
    };
  }, [activeTab, currentPage, pageSize, debouncedListSearch, cbSummaryAdvancedFilters, toast]);

  const isDetails = activeTab === 'Pharmacy Sales Details';
  const isSummary = activeTab === 'Pharmacy Sales Summary';
  const isTax = activeTab === 'Pharmacy Tax Collection';
  const isWorkOrderSummary = activeTab === 'Work Order Summary';
  const isWorkOrderDetails = activeTab === 'Work Order Details';
  const isCbSummary = activeTab === 'Consolidated Bill Summary';

  const hsnSummaryDataRows = useMemo(
    () => pharmacyHsnDetailsSummaryRows.filter((row) => row.hsnCode !== 'Grand Total'),
    [pharmacyHsnDetailsSummaryRows],
  );
  const hsnSummaryGrandTotalRow = useMemo(
    () => pharmacyHsnDetailsSummaryRows.find((row) => row.hsnCode === 'Grand Total') ?? null,
    [pharmacyHsnDetailsSummaryRows],
  );
  const hsnSummaryTotalCount = pharmacyHsnDetailsSummaryTotalCount;
  const hsnSummaryTotalPages = Math.max(1, Math.ceil((hsnSummaryTotalCount || 0) / HSN_SUMMARY_PAGE_SIZE) || 1);
  const hsnSummaryFromRecord = hsnSummaryTotalCount === 0 ? 0 : (hsnSummaryPage - 1) * HSN_SUMMARY_PAGE_SIZE + 1;
  const hsnSummaryToRecord = Math.min(hsnSummaryPage * HSN_SUMMARY_PAGE_SIZE, hsnSummaryTotalCount);

  useEffect(() => {
    if (pharmacyHsnDetailsSummaryTotalCount <= 0) return;
    if (hsnSummaryPage > hsnSummaryTotalPages) {
      setHsnSummaryPage(hsnSummaryTotalPages);
    }
  }, [hsnSummaryPage, hsnSummaryTotalPages, pharmacyHsnDetailsSummaryTotalCount]);

  /** Full-tab skeleton only on first load — keeps list search mounted during refetch. */
  const showPharmacySalesSummarySkeleton =
    pharmacySalesSummaryLoading &&
    pharmacySalesSummaryRows.length === 0 &&
    pharmacySummaryMetrics === null;
  const showPharmacySalesDetailsSkeleton =
    pharmacySalesDetailsLoading &&
    pharmacySalesDetailsRows.length === 0 &&
    pharmacySalesDetailsMetrics === null;
  const showPharmacyTaxCollectionSkeleton =
    pharmacyTaxCollectionLoading &&
    pharmacyTaxCollectionRows.length === 0 &&
    pharmacyTaxCollectionSummaryRows.length === 0;
  const showWoSummarySkeleton =
    woSummaryLoading && woSummaryRows.length === 0 && woSummaryMetrics === null;



  const filteredRows = useMemo(() => {
    if (isGlobalSearchActive) {
      return (globalSearchResults as any[]) ?? [];
    }
    if (isDetails) return pharmacySalesDetailsRows;
    if (isSummary) return pharmacySalesSummaryRows;
    if (isTax) return pharmacyTaxCollectionRows;
    if (isWorkOrderSummary) return woSummaryRows;
    if (isWorkOrderDetails) return woDetailsRows;
    if (isCbSummary) return cbSummaryRows;
    return [];
  }, [
    isGlobalSearchActive,
    globalSearchResults,
    isDetails,
    isSummary,
    isTax,
    isWorkOrderSummary,
    isWorkOrderDetails,
    isCbSummary,
    pharmacySalesSummaryRows,
    pharmacySalesDetailsRows,
    pharmacyTaxCollectionRows,
    woSummaryRows,
    woDetailsRows,
    cbSummaryRows,
  ]);

  const rowsForPagination = useMemo(() => {
    if (isWorkOrderDetails) return filteredRows;
    if (isCbSummary) return filteredRows;
    if (!isWorkOrderSummary) return filteredRows;
    return sortWorkOrderRows(
      filteredRows as WorkOrderSummaryRow[],
      woSort.key,
      woSort.dir,
    );
  }, [filteredRows, isWorkOrderDetails, isCbSummary, isWorkOrderSummary, woSort]);

  const toggleWoSort = useCallback((key: WorkOrderSortKey) => {
    setWoSort((s) => {
      if (s.key === key) {
        return { key, dir: s.dir === 'asc' ? 'desc' : 'asc' };
      }
      return { key, dir: 'asc' };
    });
  }, []);

  const summary = useMemo(() => {
    if (isDetails) {
      const agg = aggregateItemSummary(pharmacySalesDetailsRows);
      return {
        ...(pharmacySalesDetailsMetrics ?? agg),
        byCash: 0,
        byCard: 0,
        byUpi: 0,
        byInsurance: 0,
        byBankNeft: 0,
        byAdjustedFromAdvance: 0,
        bySplitPayment: 0,
      };
    }
    if (isSummary) {
      if (isGlobalSearchActive && globalSearchResults) {
        return aggregateSummary(globalSearchResults as SalesBillRow[]);
      }
      return pharmacySummaryMetrics ?? aggregateSummary(pharmacySalesSummaryRows);
    }
    return emptyPharmacySalesSummaryMetrics();
  }, [
    isDetails,
    isSummary,
    isGlobalSearchActive,
    globalSearchResults,
    pharmacySummaryMetrics,
    pharmacySalesDetailsMetrics,
    pharmacySalesDetailsRows,
    pharmacySalesSummaryRows,
  ]);

  const workOrderSum = useMemo(() => {
    if (!isWorkOrderSummary) {
      return {
        totalBillAmount: 0,
        totalDiscount: 0,
        totalAddDiscount: 0,
        netBillAmount: 0,
      };
    }
    if (isGlobalSearchActive && globalSearchResults) {
      return aggregateWorkOrderSummary(globalSearchResults as WorkOrderSummaryRow[]);
    }
    return woSummaryMetrics ?? aggregateWorkOrderSummary(woSummaryRows);
  }, [isWorkOrderSummary, isGlobalSearchActive, globalSearchResults, woSummaryMetrics, woSummaryRows]);

  const workOrderDetailsSum = useMemo(() => {
    if (!isWorkOrderDetails) {
      return {
        totalBillAmount: 0,
        totalDiscount: 0,
        totalAddDiscount: 0,
        netBillAmount: 0,
      };
    }
    if (isGlobalSearchActive && globalSearchResults) {
      return aggregateWorkOrderDetails(globalSearchResults as WorkOrderDetailsRow[]);
    }
    return woDetailsMetrics ?? aggregateWorkOrderDetails(woDetailsRows);
  }, [isWorkOrderDetails, isGlobalSearchActive, globalSearchResults, woDetailsMetrics, woDetailsRows]);

  const cbSummarySum = useMemo(() => {
    if (!isCbSummary) {
      return {
        totalBillAmount: 0,
        totalGrossAmount: 0,
        totalDiscount: 0,
        totalAddDiscount: 0,
        netBillAmount: 0,
      };
    }
    if (isGlobalSearchActive && globalSearchResults) {
      return aggregateConsolidatedBillSummary(globalSearchResults as ConsolidatedBillSummaryRow[]);
    }
    return cbSummaryMetrics ?? aggregateConsolidatedBillSummary(cbSummaryRows);
  }, [isCbSummary, isGlobalSearchActive, globalSearchResults, cbSummaryMetrics, cbSummaryRows]);

  const totalRecords = isGlobalSearchActive
    ? filteredRows.length
    : isSummary
      ? pharmacySalesTotalCount
      : isDetails
        ? pharmacySalesDetailsTotalCount
        : isTax
          ? pharmacyTaxCollectionTotalCount
          : isWorkOrderSummary
            ? woSummaryTotalCount
            : isWorkOrderDetails
              ? woDetailsTotalCount
              : isCbSummary
                ? cbSummaryTotalCount
                : rowsForPagination.length;

  const totalPages = isGlobalSearchActive
    ? Math.max(1, Math.ceil(filteredRows.length / pageSize) || 1)
    : isSummary
      ? Math.max(1, Math.ceil((pharmacySalesTotalCount || 0) / pageSize) || 1)
      : isDetails
        ? Math.max(1, Math.ceil((pharmacySalesDetailsTotalCount || 0) / pageSize) || 1)
        : isTax
          ? Math.max(1, Math.ceil((pharmacyTaxCollectionTotalCount || 0) / pageSize) || 1)
          : isWorkOrderSummary
            ? Math.max(1, Math.ceil((woSummaryTotalCount || 0) / pageSize) || 1)
            : isWorkOrderDetails
              ? Math.max(1, Math.ceil((woDetailsTotalCount || 0) / pageSize) || 1)
              : isCbSummary
                ? Math.max(1, Math.ceil((cbSummaryTotalCount || 0) / pageSize) || 1)
                : Math.max(1, Math.ceil((rowsForPagination.length || 0) / pageSize) || 1);

  useEffect(() => {
    setCurrentPage(1);
  }, [pageSize, setCurrentPage]);

  useEffect(() => {
    if (currentPage > totalPages) setCurrentPage(totalPages);
  }, [currentPage, totalPages, setCurrentPage]);

  const pagedRows = useMemo(() => {
    if (isGlobalSearchActive) {
      const start = (currentPage - 1) * pageSize;
      return rowsForPagination.slice(start, start + pageSize);
    }
    if (isSummary) {
      return pharmacySalesSummaryRows;
    }
    if (isDetails) {
      return pharmacySalesDetailsRows;
    }
    if (isTax) {
      return pharmacyTaxCollectionRows.slice(0, pageSize);
    }
    if (isWorkOrderSummary) {
      return woSummaryRows;
    }
    if (isWorkOrderDetails) {
      return woDetailsRows;
    }
    if (isCbSummary) {
      return cbSummaryRows;
    }
    const start = (currentPage - 1) * pageSize;
    return rowsForPagination.slice(start, start + pageSize);
  }, [
    isGlobalSearchActive,
    currentPage,
    pageSize,
    rowsForPagination,
    isSummary,
    isDetails,
    isTax,
    isWorkOrderSummary,
    isWorkOrderDetails,
    isCbSummary,
    pharmacySalesSummaryRows,
    pharmacySalesDetailsRows,
    pharmacyTaxCollectionRows,
    woSummaryRows,
    woDetailsRows,
    cbSummaryRows,
  ]);

  const fromRecord = totalRecords === 0 ? 0 : (currentPage - 1) * pageSize + 1;
  const toRecord = Math.min(currentPage * pageSize, totalRecords);

  const goFirst = useCallback(() => setCurrentPage(1), [setCurrentPage]);
  const goLast = useCallback(
    () => setCurrentPage(totalPages),
    [totalPages, setCurrentPage],
  );
  const goPrev = useCallback(() => setCurrentPage((p) => Math.max(1, p - 1)), [setCurrentPage]);
  const goNext = useCallback(
    () => setCurrentPage((p) => Math.min(totalPages, p + 1)),
    [totalPages, setCurrentPage],
  );

  const exportPharmacySalesSummaryCsv = useCallback(async () => {
    if (!isSummary) return;
    setExportLoading(true);
    try {
      const { rows: exportRows, error } = await fetchAllPaginatedReportRows(
        (page, pageSize, signal) =>
          fetchPharmacySalesInitialRecords(
            { page, pageSize, search: debouncedListSearch, advancedFilters: pharmacySalesAdvancedFilters },
            signal,
          ),
        undefined,
        PHARMACY_SALES_EXPORT_PAGE_SIZE,
      );
      if (error) {
        toast({ title: 'Export failed', description: error, variant: 'destructive' });
        return;
      }
      if (exportRows.length === 0) {
        toast({ title: 'Nothing to export', description: 'Adjust search or add data.' });
        return;
      }
      downloadCsvFile(
        'pharmacy-sales-summary.csv',
        [
          'Sale ID', 'Bill No', 'Bill Date', 'Patient Type', 'IP/OP Number', 'Patient', 'Patient Phone',
          'Doctor', 'Total Items', 'Sub Total', 'Discount Amount', 'Taxable Amount', 'Tax Amount', 'Bill Total',
          'Invoice File ID', 'Organization GDID',
        ],
        exportRows.map((r) => [
          r.saleId, r.billNo, r.billDate, r.patientType, r.ipOpNumber, r.patient, r.patientPhone, r.doctor,
          r.totalItems, r.subTotal, r.discountAmt, r.taxableAmount ?? (r.subTotal - r.discountAmt), r.taxAmt, r.billTotal, r.fileId, r.organizationGdid,
        ]),
      );
      toast({ title: 'Export started', description: `${exportRows.length} rows (all filtered results)` });
    } finally {
      setExportLoading(false);
    }
  }, [isSummary, debouncedListSearch, pharmacySalesAdvancedFilters, toast]);

  const exportItemsCsv = useCallback(async () => {
    if (!isDetails) return;
    setExportLoading(true);
    try {
      const { rows: exportRows, error } = await fetchAllPaginatedReportRows((page, pageSize, signal) =>
        fetchPharmacySalesDetailsInitialRecords(
          { page, pageSize, search: debouncedListSearch, advancedFilters: pharmacySalesDetailsAdvancedFilters },
          signal,
        ),
      );
      if (error) {
        toast({ title: 'Export failed', description: error, variant: 'destructive' });
        return;
      }
      if (exportRows.length === 0) {
        toast({ title: 'Nothing to export', description: 'Adjust search or add data.' });
        return;
      }
      downloadCsvFile(
        'pharmacy-sales-details.csv',
        [
          'Sale ID',
          'Bill No',
          'Bill Date',
          'Product Name',
          'Manufacture',
          'Batch',
          'Expiry Date',
          'HSN Code',
          'MRP',
          'Qty.',
          'Rate',
          'Disc. %',
          'Disc. Amt.',
          'SGST %',
          'SGST Amt.',
          'CGST %',
          'CGST Amt.',
          'Subtotal',
          'Taxable Amount',
          'Total Tax %',
          'Total Tax Amt.',
          'Net Amt.',
          'Patient Type',
          'Patient Name',
          'IP/OP Number',
          'Doc Name',
        ],
        exportRows.map((r) => [
          r.saleId,
          r.billNo,
          r.billDate,
          r.productName,
          r.manufacturer,
          r.batch,
          r.expiryDate,
          r.hsnCode,
          r.mrp,
          r.qty,
          r.rate,
          r.discPct,
          r.discAmt,
          r.sgstPct,
          r.sgstAmt,
          r.cgstPct,
          r.cgstAmt,
          r.subtotal,
          r.taxableAmt ?? (r.subtotal - r.discAmt),
          r.totalTaxPct,
          r.totalTaxAmt,
          r.netAmt,
          r.patientType,
          r.patientName,
          r.ipOpNumber,
          r.docName,
        ]),
      );
      toast({ title: 'Export started', description: `${exportRows.length} rows (all filtered results)` });
    } finally {
      setExportLoading(false);
    }
  }, [isDetails, debouncedListSearch, pharmacySalesDetailsAdvancedFilters, toast]);

  const exportTaxCsv = useCallback(async () => {
    if (!isTax) return;
    setExportLoading(true);
    try {
      const { rows: exportRows, error } = await fetchAllPaginatedReportRows((page, pageSize, signal) =>
        fetchPharmacyTaxCollectionInitialRecords(
          { page, pageSize, search: debouncedListSearch, advancedFilters: pharmacyTaxCollectionAdvancedFilters },
          signal,
        ),
      );
      if (error) {
        toast({ title: 'Export failed', description: error, variant: 'destructive' });
        return;
      }
      if (exportRows.length === 0) {
        toast({ title: 'Nothing to export', description: 'Adjust search or add data.' });
        return;
      }
      downloadCsvFile(
        'pharmacy-tax-collection.csv',
        [
          'Bill No', 'Bill Date', 'HSN Code', 'Product Name', 'Tax Rate %',
          'Subtotal', 'Discount %', 'DiscountAmount', 'SGST Amt', 'CGST Amt', 'Total Tax Amt', 'Total Amt',
        ],
        exportRows.map((r) => [
          r.billNo, r.billDate, r.hsnCode, r.productName, r.taxRatePct,
          r.taxableAmount, r.discountPct, r.discountAmount, r.sgstAmt, r.cgstAmt, r.totalTaxAmt, r.totalAmt,
        ]),
      );
      toast({ title: 'Export started', description: `${exportRows.length} rows (all filtered results)` });
    } finally {
      setExportLoading(false);
    }
  }, [isTax, debouncedListSearch, pharmacyTaxCollectionAdvancedFilters, toast]);

  const [exportTaxSummaryLoading, setExportTaxSummaryLoading] = useState(false);
  const exportTaxSummaryCsv = useCallback(async () => {
    if (!isTax) return;
    setExportTaxSummaryLoading(true);
    try {
      const { rows: summaryRows, error } = await fetchPharmacyTaxCollectionSummary({
        search: debouncedListSearch,
        advancedFilters: pharmacyTaxCollectionAdvancedFilters,
      });
      if (error) {
        toast({ title: 'Export failed', description: error, variant: 'destructive' });
        return;
      }
      if (summaryRows.length === 0) {
        toast({ title: 'Nothing to export', description: 'No summary data available.' });
        return;
      }
      downloadCsvFile(
        'pharmacy-tax-collection-summary.csv',
        ['Tax Rate', 'Taxable Amount', 'SGST', 'CGST', 'Total Tax Amount', 'Net Amount'],
        summaryRows.map((r) => [
          r.taxRatePctString ?? `${r.taxRatePct}%`,
          r.taxableAmount,
          r.sgst,
          r.cgst,
          r.totalTaxAmount,
          r.netAmount,
        ]),
      );
      toast({ title: 'File Downloaded', description: 'File downloaded successfully' });
    } finally {
      setExportTaxSummaryLoading(false);
    }
  }, [isTax, debouncedListSearch, pharmacyTaxCollectionAdvancedFilters, toast]);

  const [exportHsnSummaryLoading, setExportHsnSummaryLoading] = useState(false);
  const exportHsnSummaryCsv = useCallback(async () => {
    if (!isTax) return;
    setExportHsnSummaryLoading(true);
    try {
      const { rows: summaryRows, error } = await fetchAllPaginatedReportRows((page, pageSize, signal) =>
        fetchPharmacyHsnDetailsSummary({
          page,
          pageSize,
          search: debouncedListSearch,
          advancedFilters: pharmacyTaxCollectionAdvancedFilters,
        }, signal),
      );
      if (error) {
        toast({ title: 'Export failed', description: error, variant: 'destructive' });
        return;
      }
      if (summaryRows.length === 0) {
        toast({ title: 'Nothing to export', description: 'No summary data available.' });
        return;
      }
      const exportRows = summaryRows.filter((r) => r.hsnCode !== 'Grand Total');
      downloadCsvFile(
        'pharmacy-hsn-wise-summary.csv',
                    ['HSN Code', 'Tax Rate', 'Taxable Amount', 'SGST', 'CGST', 'Total Tax Amount', 'Net Amount'],
        exportRows.map((r) => [
          r.hsnCode,
          r.taxRatePctString ?? `${r.taxRatePct}%`,
          r.taxableAmount,
          r.sgst,
          r.cgst,
          r.totalTaxAmount,
          r.netAmount,
        ]),
      );
      toast({ title: 'File Downloaded', description: 'File downloaded successfully' });
    } finally {
      setExportHsnSummaryLoading(false);
    }
  }, [isTax, debouncedListSearch, pharmacyTaxCollectionAdvancedFilters, toast]);

  const exportWorkOrderCsv = useCallback(async () => {
    if (!isWorkOrderSummary) return;
    setExportLoading(true);
    try {
      const { rows: exportRows, error } = await fetchAllPaginatedReportRows((page, pageSize, signal) =>
        fetchWorkOrderSummaryInitialRecords(
          { page, pageSize, search: debouncedListSearch, advancedFilters: woSummaryAdvancedFilters },
          signal,
        ),
      );
      if (error) {
        toast({ title: 'Export failed', description: error, variant: 'destructive' });
        return;
      }
      if (exportRows.length === 0) {
        toast({ title: 'Nothing to export', description: 'Adjust search or add data.' });
        return;
      }
      downloadCsvFile(
        'work-order-summary.csv',
        [
          'Work Order ID', 'Bill No', 'Bill Date', 'Appointment Type', 'IP/OP Number', 'Patient ID', 'Name',
          'Doctor', 'Bill Amount', 'Item Discount', 'Add. Discount Amount', 'Net Amount', 'Payment Status',
          'Last Paid On', 'Organization GDID',
        ],
        exportRows.map((r) => {
          const b = formatDmyTime(r.billDate);
          const lp = r.lastPaidOn
            ? `${formatDmyTime(r.lastPaidOn).dmy} ${formatDmyTime(r.lastPaidOn).t}`
            : '';
          return [
            r.workOrderId, r.billNo, `${b.dmy} ${b.t}`, r.appointmentType, r.appointmentId, r.patientId,
            r.patientName, r.doctor, r.billAmount, r.discountAmount, r.addDiscountAmount, r.netAmount,
            r.paymentStatus, lp, r.organizationGdid,
          ];
        }),
      );
      toast({ title: 'Export started', description: `${exportRows.length} rows (all filtered results)` });
    } finally {
      setExportLoading(false);
    }
  }, [isWorkOrderSummary, debouncedListSearch, woSummaryAdvancedFilters, toast]);

  const exportWorkOrderDetailsCsv = useCallback(async () => {
    if (!isWorkOrderDetails) return;
    setExportLoading(true);
    try {
      const { rows: exportRows, error } = await fetchAllPaginatedReportRows((page, pageSize, signal) =>
        fetchWorkOrderDetailsInitialRecords(
          { page, pageSize, search: debouncedListSearch, advancedFilters: woDetailsAdvancedFilters },
          signal,
        ),
      );
      if (error) {
        toast({ title: 'Export failed', description: error, variant: 'destructive' });
        return;
      }
      if (exportRows.length === 0) {
        toast({ title: 'Nothing to export', description: 'Adjust search or add data.' });
        return;
      }
      downloadCsvFile(
        'work-order-details.csv',
        [
          'Work Order ID', 'IP/OP Number', 'Appointment Type', 'Bill No', 'Bill Date', 'Patient ID', 'Name',
          'Doctor', 'Quantity', 'Product', 'Type', 'Category', 'Service Date', 'Rate', 'Total Amount',
          'Item Discount', 'Discount Amount', 'Net Amount', 'Organization GDID',
        ],
        exportRows.map((r) => [
          r.workOrderId, r.appointmentId, r.appointmentType, r.billNo, r.billDate, r.patientId, r.patientName,
          r.doctor, r.quantity, r.product, r.type, r.category, r.serviceDate, r.rate, r.totalAmount,
          r.discountPct, r.discountAmount, r.netAmount, r.organizationGdid,
        ]),
      );
      toast({ title: 'Export started', description: `${exportRows.length} rows (all filtered results)` });
    } finally {
      setExportLoading(false);
    }
  }, [isWorkOrderDetails, debouncedListSearch, woDetailsAdvancedFilters, toast]);

  const exportCbSummaryCsv = useCallback(async () => {
    if (!isCbSummary) return;
    setExportLoading(true);
    try {
      const { rows: exportRows, error } = await fetchAllPaginatedReportRows((page, pageSize, signal) =>
        fetchConsolidatedBillSummaryInitialRecords(
          { page, pageSize, search: debouncedListSearch, advancedFilters: cbSummaryAdvancedFilters },
          signal,
        ),
      );
      if (error) {
        toast({ title: 'Export failed', description: error, variant: 'destructive' });
        return;
      }
      if (exportRows.length === 0) {
        toast({ title: 'Nothing to export', description: 'Adjust search or add data.' });
        return;
      }
      downloadCsvFile(
        'consolidated-bill-summary.csv',
        [
          'Consolidate Bill No',
          'IP/OP Number',
          'Appointment Type',
          'Bill Date',
          'Patient ID',
          'Patient Name',
          'Doctor',
          'Type',
          'Gross Amount',
          'Discount',
          'Net Amount',
          'Amount Paid',
          'Payment Status',
          'Invoice ID',
          'Organization GDID',
        ],
        exportRows.map((r) => [
          r.consolidateBillNumber,
          r.appointmentId,
          r.appointmentType,
          r.billDate,
          r.patientId,
          r.patientName,
          r.doctor,
          r.type,
          r.totalAmount,
          r.discountAmount,
          r.netAmount,
          r.billAmount,
          r.paymentStatus,
          r.invoiceId,
          r.organizationGdid,
        ]),
      );
      toast({ title: 'Export started', description: `${exportRows.length} rows (all filtered results)` });
    } finally {
      setExportLoading(false);
    }
  }, [isCbSummary, debouncedListSearch, cbSummaryAdvancedFilters, toast]);

  const searchHighlight = globalSearchQuery.trim() || debouncedListSearch || undefined;

  return (
    <MainLayout activeNavItem="reports-sales-reports" showTopSearch>
      <div className={REPORT_PAGE}>
        <div className="shrink-0">
          <GradientHeader title="Sales Reports for" />
        </div>

        <ScrollableTabBar
          tabs={REPORT_TABS}
          activeTab={activeTab}
          onTabChange={setActiveTab}
        />

        <div className={REPORT_BODY}>

          {isCbSummary && (
            <>
              <section className={REPORT_SUMMARY_SECTION}>
                <h2 className={REPORT_TITLE}>Summary</h2>

                <ReportSummaryGrid columns={4}>
                  <ReportSummaryCard
                    label="Total Gross Amount"
                    value={formatInr(cbSummarySum.totalGrossAmount)}
                    icon={Wallet}
                    tone="emerald"
                  />
                  <ReportSummaryCard
                    label="Total Discount"
                    value={formatInr(cbSummarySum.totalDiscount)}
                    icon={Banknote}
                    tone="amber"
                  />
                  <ReportSummaryCard
                    label="Total Net Amount"
                    value={formatInr(cbSummarySum.netBillAmount)}
                    icon={Smartphone}
                    tone="sky"
                  />
                  <ReportSummaryCard
                    label="Total Amount Paid"
                    value={formatInr(cbSummarySum.totalBillAmount)}
                    icon={ChartNoAxesColumnIncreasing}
                    tone="indigo"
                  />
                </ReportSummaryGrid>
              </section>
              <BillSummarySection
                pagedRows={pagedRows as ConsolidatedBillSummaryRow[]}
                fromRecord={fromRecord}
                toRecord={toRecord}
                totalRecords={totalRecords}
                listSearch={listSearch}
                setListSearch={setListSearch}
                currentPage={currentPage}
                totalPages={totalPages}
                pageSize={pageSize}
                setPageSize={setPageSize}
                goToPage={setCurrentPage}
                debouncedListSearch={debouncedListSearch}
                searchHighlight={searchHighlight}
                isDetails={false}
                isTax={false}
                isWorkOrderDetails={false}
                isCbSummary={true}
                isLoading={isGlobalSearching || cbSummaryLoading}
                exportButton={
                  <ReportExportButton onClick={exportCbSummaryCsv} loading={exportLoading} size="sm" />
                }
              />
            </>
          )}

          {isWorkOrderDetails && (
            <>
              <section className={REPORT_SUMMARY_SECTION}>
                <h2 className={REPORT_TITLE}>Summary</h2>

                <ReportSummaryGrid columns={4}>
                  <ReportSummaryCard
                    label="Total Bill Amount"
                    value={formatInr(workOrderDetailsSum.totalBillAmount)}
                    icon={ChartNoAxesColumnIncreasing}
                    tone="emerald"
                  />
                  <ReportSummaryCard
                    label="Item Wise Discount"
                    value={formatInr(workOrderDetailsSum.totalDiscount)}
                    icon={Banknote}
                    tone="amber"
                  />
                  <ReportSummaryCard
                    label="Total Add. Discount"
                    value={formatInr(workOrderDetailsSum.totalAddDiscount)}
                    icon={CreditCard}
                    tone="orange"
                  />
                  <ReportSummaryCard
                    label="Net Bill Amount"
                    value={formatInr(workOrderDetailsSum.netBillAmount)}
                    icon={Smartphone}
                    tone="sky"
                  />
                </ReportSummaryGrid>
              </section>
              <BillSummarySection
                pagedRows={pagedRows as WorkOrderDetailsRow[]}
                fromRecord={fromRecord}
                toRecord={toRecord}
                totalRecords={totalRecords}
                listSearch={listSearch}
                setListSearch={setListSearch}
                currentPage={currentPage}
                totalPages={totalPages}
                pageSize={pageSize}
                setPageSize={setPageSize}
                goToPage={setCurrentPage}
                debouncedListSearch={debouncedListSearch}
                searchHighlight={searchHighlight}
                isDetails={false}
                isTax={false}
                isWorkOrderDetails
                isLoading={isGlobalSearching || woDetailsLoading}
                exportButton={
                  <ReportExportButton onClick={exportWorkOrderDetailsCsv} loading={exportLoading} size="sm" />
                }
              />
            </>
          )}

          {isSummary &&
            (showPharmacySalesSummarySkeleton ? (
              <PharmacySalesSummaryTabSkeleton />
            ) : (
              <>
                <section className={REPORT_SUMMARY_SECTION}>
                  <h2 className={REPORT_TITLE}>Sales Summary</h2>
                  <ReportSummaryGrid columns={5}>
                    <ReportSummaryCard
                      label="Subtotal"
                      value={formatInr(summary.subtotal)}
                      icon={Wallet}
                      tone="emerald"
                    />
                    <ReportSummaryCard
                      label="Total Discount"
                      value={formatInr(summary.totalDiscount)}
                      icon={Tags}
                      tone="amber"
                    />
                    <ReportSummaryCard
                      label="Total Taxable Amount"
                      value={formatInr(summary.totalTaxable)}
                      icon={Calculator}
                      tone="blue"
                    />
                    <ReportSummaryCard
                      label="Total Tax Amount"
                      value={formatInr(summary.totalTax)}
                      icon={CreditCard}
                      tone="rose"
                    />
                    <ReportSummaryCard
                      label="Total Bill Amount"
                      value={formatInr(summary.totalBill)}
                      icon={Smartphone}
                      tone="sky"
                    />
                  </ReportSummaryGrid>
                </section>
                <BillSummarySection
                  pagedRows={pagedRows as SalesBillRow[]}
                  fromRecord={fromRecord}
                  toRecord={toRecord}
                  totalRecords={totalRecords}
                  listSearch={listSearch}
                  setListSearch={setListSearch}
                  currentPage={currentPage}
                  totalPages={totalPages}
                  pageSize={pageSize}
                  setPageSize={setPageSize}
                  goToPage={setCurrentPage}
                  debouncedListSearch={debouncedListSearch}
                  searchHighlight={searchHighlight}
                  isLoading={isGlobalSearching || pharmacySalesSummaryLoading}
                  exportButton={
                    <ReportExportButton onClick={exportPharmacySalesSummaryCsv} loading={exportLoading} size="sm" />
                  }
                  onInvoicePreview={(row) => {
                    void (async () => {
                      setPharmacyInvoiceRowLoadingId(row.id);
                      try {
                        const kind = await openPharmacySalesInvoicePreviewInNewTab({
                          saleId: row.saleId,
                          billNo: row.billNo,
                          fileId: row.fileId,
                        });
                        toast({
                          title: 'Invoice opened',
                          description:
                            kind === 'pdf'
                              ? 'PDF invoice opened in a new tab.'
                              : 'Invoice opened in a new tab.',
                        });
                      } catch (e) {
                        console.error('Pharmacy sales invoice preview error:', e);
                        toast({
                          title: 'Could not open invoice',
                          description: e instanceof Error ? e.message : 'Invoice preview failed',
                          variant: 'destructive',
                        });
                      } finally {
                        setPharmacyInvoiceRowLoadingId(null);
                      }
                    })();
                  }}
                  invoicePreviewLoadingId={pharmacyInvoiceRowLoadingId}
                />
              </>
            ))}

          {isDetails &&
            (showPharmacySalesDetailsSkeleton ? (
              <PharmacySalesSummaryTabSkeleton />
            ) : (
              <>
                <section className={REPORT_SUMMARY_SECTION}>
                  <h2 className={REPORT_TITLE}>Sales Items Summary</h2>
                  <ReportSummaryGrid columns={5}>
                    <ReportSummaryCard
                      label="Subtotal"
                      value={formatInr(summary.subtotal)}
                      icon={Wallet}
                      tone="emerald"
                    />
                    <ReportSummaryCard
                      label="Total Discount Amount"
                      value={formatInr(summary.totalDiscount)}
                      icon={Tags}
                      tone="amber"
                    />
                    <ReportSummaryCard
                      label="Total Taxable Amount"
                      value={formatInr(summary.totalTaxable)}
                      icon={Calculator}
                      tone="blue"
                    />
                    <ReportSummaryCard
                      label="Total Tax Amount"
                      value={formatInr(summary.totalTax)}
                      icon={CreditCard}
                      tone="rose"
                    />
                    <ReportSummaryCard
                      label="Total Bill Amount"
                      value={formatInr(summary.totalBill)}
                      icon={Smartphone}
                      tone="sky"
                    />
                  </ReportSummaryGrid>
                </section>
                <BillSummarySection
                  pagedRows={pagedRows as SalesItemDetailRow[]}
                  fromRecord={fromRecord}
                  toRecord={toRecord}
                  totalRecords={totalRecords}
                  listSearch={listSearch}
                  setListSearch={setListSearch}
                  currentPage={currentPage}
                  totalPages={totalPages}
                  pageSize={pageSize}
                  setPageSize={setPageSize}
                  goToPage={setCurrentPage}
                  debouncedListSearch={debouncedListSearch}
                  searchHighlight={searchHighlight}
                  isDetails
                  isLoading={isGlobalSearching || pharmacySalesDetailsLoading}
                  exportButton={
                    <ReportExportButton onClick={exportItemsCsv} loading={exportLoading} size="sm" />
                  }
                />
              </>
            ))}

          {isTax &&
            (showPharmacyTaxCollectionSkeleton ? (
              <PharmacySalesSummaryTabSkeleton />
            ) : (
              <>
                <div className="grid shrink-0 grid-cols-1 gap-2.5 lg:grid-cols-2">
                  <section className={cn(REPORT_TABLE_CARD, 'min-w-0')}>
                    <div className={REPORT_TABLE_TOOLBAR}>
                      <div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
                        <h2 className={REPORT_TITLE}>Tax Percentage Wise Summary</h2>
                        {taxSummaryLastRefreshedAt ? (
                          <p className={REPORT_CAPTION}>
                            Last refreshed on {formatDmyTime(taxSummaryLastRefreshedAt).dmy}{' '}
                            {formatDmyTime(taxSummaryLastRefreshedAt).t}
                          </p>
                        ) : null}
                      </div>
                      <div className={REPORT_TABLE_ACTIONS}>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-6 gap-1 px-2 text-xs sm:h-7"
                          onClick={() => void loadTaxSummary()}
                          disabled={pharmacyTaxCollectionSummaryLoading}
                          title="Refresh tax summary"
                        >
                          {pharmacyTaxCollectionSummaryLoading ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <RefreshCw className="h-3 w-3" />
                          )}
                          Refresh
                        </Button>
                        <ReportExportButton
                          onClick={exportTaxSummaryCsv}
                          loading={exportTaxSummaryLoading}
                          size="sm"
                          title="Download Tax Percentage Wise Summary"
                        />
                      </div>
                    </div>
                    <TaxCollectionSummaryTable
                      rows={pharmacyTaxCollectionSummaryRows}
                      isLoading={pharmacyTaxCollectionSummaryLoading}
                      emptyMessage={
                        taxSummaryLastRefreshedAt
                          ? 'No summary data.'
                          : 'Click Refresh to load tax summary.'
                      }
                    />
                  </section>
                  <section className={cn(REPORT_TABLE_CARD, 'min-w-0')}>
                      <div className={REPORT_TABLE_TOOLBAR}>
                        <div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
                          <h2 className={REPORT_TITLE}>HSN Wise Summary</h2>
                          {hsnSummaryLastRefreshedAt ? (
                            <p className={REPORT_CAPTION}>
                              Last refreshed on {formatDmyTime(hsnSummaryLastRefreshedAt).dmy}{' '}
                              {formatDmyTime(hsnSummaryLastRefreshedAt).t}
                            </p>
                          ) : null}
                        </div>
                        <div className={REPORT_TABLE_ACTIONS}>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-6 gap-1 px-2 text-xs sm:h-7"
                            onClick={() => void loadHsnSummary()}
                            disabled={pharmacyHsnDetailsSummaryLoading}
                            title="Refresh HSN summary"
                          >
                            {pharmacyHsnDetailsSummaryLoading ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <RefreshCw className="h-3 w-3" />
                            )}
                            Refresh
                          </Button>
                          <ReportExportButton
                            onClick={exportHsnSummaryCsv}
                            loading={exportHsnSummaryLoading}
                            size="sm"
                            title="Download HSN Wise Summary"
                          />
                        </div>
                      </div>
                      <HsnWiseSummaryTable
                        rows={hsnSummaryDataRows}
                        grandTotalRow={hsnSummaryGrandTotalRow}
                        isLoading={pharmacyHsnDetailsSummaryLoading}
                        emptyMessage={
                          hsnSummaryLastRefreshedAt
                            ? 'No summary data.'
                            : 'Click Refresh to load HSN summary.'
                        }
                        fromRecord={hsnSummaryFromRecord}
                        toRecord={hsnSummaryToRecord}
                        currentPage={hsnSummaryPage}
                        totalPages={hsnSummaryTotalPages}
                        goToPage={(page) => {
                          setHsnSummaryPage(page);
                          void loadHsnSummary(page);
                        }}
                      />
                    </section>
                </div>
                <BillSummarySection
                  pagedRows={pagedRows as TaxCollectionDetailRow[]}
                  fromRecord={fromRecord}
                  toRecord={toRecord}
                  totalRecords={totalRecords}
                  listSearch={listSearch}
                  setListSearch={setListSearch}
                  currentPage={currentPage}
                  totalPages={totalPages}
                  pageSize={pageSize}
                  setPageSize={setPageSize}
                  goToPage={setCurrentPage}
                  debouncedListSearch={debouncedListSearch}
                  searchHighlight={searchHighlight}
                  isDetails={false}
                  isTax
                  isLoading={isGlobalSearching || pharmacyTaxCollectionLoading}
                  exportButton={
                    <ReportExportButton onClick={exportTaxCsv} loading={exportLoading} size="sm" />
                  }
                />
              </>
            ))}

          {isWorkOrderSummary &&
            (showWoSummarySkeleton ? (
              <PharmacySalesSummaryTabSkeleton />
            ) : (
              <>
                <section className={REPORT_SUMMARY_SECTION}>
                  <h2 className={REPORT_TITLE}>Work Order Summary</h2>
                  <ReportSummaryGrid columns={4}>
                    <ReportSummaryCard
                      label="Total Bill Amount"
                      value={formatInr(workOrderSum.totalBillAmount)}
                      icon={ChartNoAxesColumnIncreasing}
                      tone="emerald"
                    />
                    <ReportSummaryCard
                      label="Item Wise Discount"
                      value={formatInr(workOrderSum.totalDiscount)}
                      icon={Banknote}
                      tone="amber"
                    />
                    <ReportSummaryCard
                      label="Total Add. Discount"
                      value={formatInr(workOrderSum.totalAddDiscount)}
                      icon={CreditCard}
                      tone="orange"
                    />
                    <ReportSummaryCard
                      label="Net Bill Amount"
                      value={formatInr(workOrderSum.netBillAmount)}
                      icon={Smartphone}
                      tone="sky"
                    />
                  </ReportSummaryGrid>
                </section>
                <WorkOrderSummaryListSection
                  pagedRows={pagedRows as WorkOrderSummaryRow[]}
                  fromRecord={fromRecord}
                  toRecord={toRecord}
                  totalRecords={totalRecords}
                  listSearch={listSearch}
                  setListSearch={setListSearch}
                  currentPage={currentPage}
                  totalPages={totalPages}
                  pageSize={pageSize}
                  setPageSize={setPageSize}
                  goToPage={setCurrentPage}
                  debouncedListSearch={debouncedListSearch}
                  searchHighlight={searchHighlight}
                  isLoading={isGlobalSearching || woSummaryLoading}
                  woSort={woSort}
                  onToggleSort={toggleWoSort}
                  exportButton={
                    <ReportExportButton onClick={exportWorkOrderCsv} loading={exportLoading} size="sm" />
                  }
                  onInvoicePreview={(row) => {
                    void (async () => {
                      setWorkOrderInvoiceRowLoadingId(row.id);
                      try {
                        const kind = await openWorkOrderSummaryInvoicePreviewInNewTab({
                          workOrderId: row.workOrderId,
                          billNo: row.billNo,
                          fileId: row.fileId,
                        });
                        toast({
                          title: 'Invoice opened',
                          description:
                            kind === 'pdf'
                              ? 'PDF invoice opened in a new tab.'
                              : 'Invoice opened in a new tab.',
                        });
                      } catch (e) {
                        console.error('Work order invoice preview error:', e);
                        toast({
                          title: 'Could not open invoice',
                          description: e instanceof Error ? e.message : 'Invoice preview failed',
                          variant: 'destructive',
                        });
                      } finally {
                        setWorkOrderInvoiceRowLoadingId(null);
                      }
                    })();
                  }}
                  invoicePreviewLoadingId={workOrderInvoiceRowLoadingId}
                />
              </>
            ))}
        </div>
      </div>
      <PatientFilePreviewSheet
        target={pharmacyInvoicePreview}
        onOpenChange={(open) => {
          if (!open) setPharmacyInvoicePreview(null);
        }}
        fetchPreview={fetchPharmacySalesInvoicePreview}
      />
      <PatientFilePreviewSheet
        target={workOrderInvoicePreview}
        onOpenChange={(open) => {
          if (!open) setWorkOrderInvoicePreview(null);
        }}
        fetchPreview={fetchWorkOrderSummaryFilePreview}
      />
    </MainLayout>
  );
};

const WO_TABLE_HEADERS: { label: string; k: WorkOrderSortKey | null; align?: 'left' | 'right' | 'center' }[] = [
  { label: 'Work Order ID', k: 'workOrderId' },
  { label: 'Bill No', k: 'billNo' },
  { label: 'Bill Date', k: 'billDate' },
  { label: 'Appointment Type', k: 'appointmentType' },
  { label: 'IP/OP Number', k: 'appointmentId' },
  { label: 'Patient ID', k: 'patientId' },
  { label: 'Name', k: 'patientName' },
  { label: 'Doctor', k: 'doctor' },
  { label: 'Bill Amount', k: 'billAmount', align: 'right' },
  { label: 'Item Discount', k: 'discountAmount', align: 'right' },
  { label: 'Add. Discount Amount', k: 'addDiscountAmount', align: 'right' },
  { label: 'Net Amount', k: 'netAmount', align: 'right' },
  { label: 'Payment Status', k: 'paymentStatus' },
  { label: 'Last Paid On', k: 'lastPaidOn' },
  { label: 'Invoice', k: null, align: 'center' },
];

function WorkOrderSortableTh({
  label,
  sortKey,
  woSort,
  onToggle,
  align = 'left',
  className,
}: {
  label: string;
  sortKey: WorkOrderSortKey;
  woSort: { key: WorkOrderSortKey; dir: 'asc' | 'desc' };
  onToggle: (key: WorkOrderSortKey) => void;
  align?: 'left' | 'right' | 'center';
  className?: string;
}) {
  const active = woSort.key === sortKey;
  return (
    <TableHead
      className={cn(REPORT_TH, align === 'right' && 'text-right', align === 'center' && 'text-center', className)}
    >
      <button
        type="button"
        onClick={() => onToggle(sortKey)}
        className={cn(
          'inline-flex max-w-full items-center gap-1 font-semibold transition-colors',
          active ? 'text-foreground' : 'text-muted-foreground hover:text-foreground',
          align === 'right' && 'w-full justify-end',
          align === 'center' && 'w-full justify-center',
        )}
      >
        <span className="truncate">{label}</span>
        {!active ? (
          <ArrowUpDown className="h-3 w-3 shrink-0 opacity-60" aria-hidden />
        ) : woSort.dir === 'asc' ? (
          <ArrowUp className="h-3 w-3 shrink-0" aria-hidden />
        ) : (
          <ArrowDown className="h-3 w-3 shrink-0" aria-hidden />
        )}
      </button>
    </TableHead>
  );
}

function WorkOrderSummaryListSection({
  pagedRows,
  fromRecord,
  toRecord,
  totalRecords,
  listSearch,
  setListSearch,
  currentPage,
  totalPages,
  pageSize,
  setPageSize,
  goToPage,
  debouncedListSearch,
  searchHighlight,
  isLoading = false,
  woSort,
  onToggleSort,
  exportButton,
  onInvoicePreview,
  invoicePreviewLoadingId,
}: {
  pagedRows: WorkOrderSummaryRow[];
  fromRecord: number;
  toRecord: number;
  totalRecords: number;
  listSearch: string;
  setListSearch: (s: string) => void;
  currentPage: number;
  totalPages: number;
  pageSize: ReportPageSize;
  setPageSize: (n: ReportPageSize) => void;
  goToPage: (page: number) => void;
  debouncedListSearch: string;
  searchHighlight?: string;
  isLoading?: boolean;
  woSort: { key: WorkOrderSortKey; dir: 'asc' | 'desc' };
  onToggleSort: (key: WorkOrderSortKey) => void;
  exportButton?: ReactNode;
  onInvoicePreview?: (row: WorkOrderSummaryRow) => void;
  invoicePreviewLoadingId?: string | null;
}) {
  return (
    <section className="flex min-h-0 flex-1 flex-col">
      <div className={REPORT_TABLE_CARD}>
        <div className={REPORT_TABLE_TOOLBAR}>
          <h2 className={REPORT_TITLE}>Work Order Summary</h2>
          <div className={REPORT_TABLE_ACTIONS}>
            {exportButton}
            <SearchInput
              value={listSearch}
              onChange={setListSearch}
              placeholder={REPORT_LIST_SEARCH_PLACEHOLDER}
              inputWidthClassName="w-full min-w-0 sm:w-[260px]"
              className="hidden"
            />
          </div>
        </div>
        <Table containerClassName={REPORT_TABLE_SCROLL}>
          <TableHeader className={REPORT_THEAD}>
            <TableRow className={REPORT_THEAD_ROW}>
              {WO_TABLE_HEADERS.map((col) => {
                if (col.k == null) {
                  return (
                    <ReportTh key={col.label} sortIcon={false} className="w-12 text-center">
                      {col.label}
                    </ReportTh>
                  );
                }
                return (
                  <WorkOrderSortableTh
                    key={col.k}
                    label={col.label}
                    sortKey={col.k}
                    woSort={woSort}
                    onToggle={onToggleSort}
                    align={col.align ?? 'left'}
                  />
                );
              })}
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <ReportTableLoadingRow colSpan={WO_TABLE_HEADERS.length} />
            ) : pagedRows.length === 0 ? (
              <ReportTableEmptyRow colSpan={WO_TABLE_HEADERS.length}>
                {debouncedListSearch || searchHighlight
                  ? 'No rows match this search. Try a different term.'
                  : 'No data.'}
              </ReportTableEmptyRow>
            ) : (
              pagedRows.map((row) => (
                <TableRow
                  key={row.id}
                  className={REPORT_ROW}
                >
                  <TableCell className={TC}>
                    <HighlightText text={row.workOrderId} highlight={searchHighlight} />
                  </TableCell>
                  <TableCell className={TC}>
                    <HighlightText text={row.billNo} highlight={searchHighlight} />
                  </TableCell>
                  <TableCell className={TCM}>
                    {formatDmyTime(row.billDate).dmy} {formatDmyTime(row.billDate).t}
                  </TableCell>
                  <TableCell className={TC}>
                    <HighlightText text={row.appointmentType} highlight={searchHighlight} />
                  </TableCell>
                  <TableCell className={TC}>
                    <HighlightText text={row.appointmentId} highlight={searchHighlight} />
                  </TableCell>
                  <TableCell className={TC}>
                    <HighlightText text={row.patientId} highlight={searchHighlight} />
                  </TableCell>
                  <TableCell className={`${TC} max-w-[140px] truncate font-medium text-foreground`}>
                    <TruncatedTooltip text={row.patientName}>
                      <HighlightText text={row.patientName} highlight={searchHighlight} />
                    </TruncatedTooltip>
                  </TableCell>
                  <TableCell className={`${TC} max-w-[130px] truncate`}>
                    <TruncatedTooltip text={row.doctor}>
                      <HighlightText text={row.doctor} highlight={searchHighlight} />
                    </TruncatedTooltip>
                  </TableCell>
                  <TableCell className={TCR}>
                    {formatInr(row.billAmount)}
                  </TableCell>
                  <TableCell className={TCR}>
                    {formatInr(row.discountAmount)}
                  </TableCell>
                  <TableCell className={TCR}>
                    {formatInr(row.addDiscountAmount)}
                  </TableCell>
                  <TableCell className={`${TCR} font-semibold`}>
                    {formatInr(row.netAmount)}
                  </TableCell>
                  <TableCell className={cn(TC, reportPaymentStatusClass(row.paymentStatus))}>
                    {row.paymentStatus}
                  </TableCell>
                  <TableCell className={TCM}>
                    {row.lastPaidOn ? (
                      `${formatDmyTime(row.lastPaidOn).dmy} ${formatDmyTime(row.lastPaidOn).t}`
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </TableCell>
                  <TableCell className={REPORT_TC_ACTION}>
                    <button
                      type="button"
                      className={REPORT_ROW_ACTION}
                      title="View invoice"
                      disabled={invoicePreviewLoadingId === row.id}
                      onClick={() => onInvoicePreview?.(row)}
                    >
                      <FileText className="h-3.5 w-3.5" />
                    </button>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
        <ReportPaginationFooter
          from={fromRecord}
          to={toRecord}
          currentPage={currentPage}
          totalPages={totalPages}
          onPageChange={goToPage}
          pageSize={pageSize}
          onPageSizeChange={setPageSize}
        />
      </div>
    </section>
  );
}

function ScrollableTableWrapper({ children }: { children: React.ReactNode }) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const checkScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 1);
    setCanScrollRight(el.scrollLeft < el.scrollWidth - el.clientWidth - 1);
  }, []);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    checkScroll();
    el.addEventListener('scroll', checkScroll, { passive: true });
    const ro = new ResizeObserver(checkScroll);
    ro.observe(el);
    return () => { el.removeEventListener('scroll', checkScroll); ro.disconnect(); };
  }, [checkScroll]);

  const scroll = useCallback((dir: 'left' | 'right') => {
    const el = scrollRef.current;
    if (!el) return;
    const amount = el.clientWidth * 0.6;
    el.scrollBy({ left: dir === 'left' ? -amount : amount, behavior: 'smooth' });
  }, []);

  return (
    <div className="group/scroll relative">
      {canScrollLeft && (
        <button
          type="button"
          onClick={() => scroll('left')}
          className="absolute left-0 top-1/2 z-20 -translate-y-1/2 flex h-8 w-8 items-center justify-center rounded-full bg-background/90 border border-border shadow-md text-foreground backdrop-blur-sm transition-opacity hover:bg-muted"
          aria-label="Scroll left"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
      )}
      {canScrollRight && (
        <button
          type="button"
          onClick={() => scroll('right')}
          className="absolute right-0 top-1/2 z-20 -translate-y-1/2 flex h-8 w-8 items-center justify-center rounded-full bg-background/90 border border-border shadow-md text-foreground backdrop-blur-sm transition-opacity hover:bg-muted"
          aria-label="Scroll right"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      )}
      <div ref={scrollRef} className="max-w-full overflow-x-auto">
        {children}
      </div>
    </div>
  );
}

function TaxCollectionSummaryTable({
  rows,
  isLoading = false,
  emptyMessage = 'No summary data.',
}: {
  rows: TaxCollectionSummaryRow[];
  isLoading?: boolean;
  emptyMessage?: string;
}) {
  const dataRowCount = rows.filter((row) => row.taxRatePctString !== 'Grand Total').length;
  const fromRecord = dataRowCount === 0 ? 0 : 1;
  const toRecord = dataRowCount;
  return (
    <>
      <div className="max-h-[140px] overflow-y-auto">
        <ScrollableTableWrapper>
          <Table>
            <TableHeader className={REPORT_THEAD}>
              <TableRow className={REPORT_THEAD_ROW}>
                <ReportTh sortIcon={false}>Tax Rate</ReportTh>
                <ReportTh sortIcon={false} className="text-right">Taxable Amount</ReportTh>
                <ReportTh sortIcon={false} className="text-right">SGST</ReportTh>
                <ReportTh sortIcon={false} className="text-right">CGST</ReportTh>
                <ReportTh sortIcon={false} className="text-right">Total Tax Amount</ReportTh>
                <ReportTh sortIcon={false} className="text-right">Net Amount</ReportTh>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <ReportTableLoadingRow colSpan={6} compact />
              ) : rows.length === 0 ? (
                <ReportTableEmptyRow colSpan={6} compact>{emptyMessage}</ReportTableEmptyRow>
              ) : (
                rows.map((row) => (
                  <TableRow
                    key={row.id}
                    className={cn(REPORT_ROW, row.taxRatePctString === 'Grand Total' && REPORT_TOTAL_ROW)}
                  >
                    <TableCell className={`${TC} font-medium text-foreground`}>
                      {row.taxRateList && row.taxRateList.length > 0 ? (
                        <div className="flex flex-col gap-0.5">
                          {row.taxRateList.map((rate, idx) => (
                            <div key={idx}>{rate}</div>
                          ))}
                        </div>
                      ) : row.taxRatePctString ? (
                        row.taxRatePctString
                      ) : (
                        fmtPct(row.taxRatePct)
                      )}
                    </TableCell>
                    <TableCell className={TCR}>{formatInr(row.taxableAmount)}</TableCell>
                    <TableCell className={TCR}>{formatInr(row.sgst)}</TableCell>
                    <TableCell className={TCR}>{formatInr(row.cgst)}</TableCell>
                    <TableCell className={TCR}>{formatInr(row.totalTaxAmount)}</TableCell>
                    <TableCell className={`${TCR} font-semibold`}>{formatInr(row.netAmount)}</TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </ScrollableTableWrapper>
      </div>
      <ReportPaginationFooter from={fromRecord} to={toRecord} />
    </>
  );
}

function HsnWiseSummaryTable({
  rows,
  grandTotalRow,
  isLoading = false,
  emptyMessage = 'No summary data.',
  fromRecord,
  toRecord,
  currentPage,
  totalPages,
  goToPage,
}: {
  rows: HsnDetailsSummaryRow[];
  grandTotalRow: HsnDetailsSummaryRow | null;
  isLoading?: boolean;
  emptyMessage?: string;
  fromRecord: number;
  toRecord: number;
  currentPage: number;
  totalPages: number;
  goToPage: (page: number) => void;
}) {
  const visibleRows = grandTotalRow ? [...rows, grandTotalRow] : rows;
  return (
    <>
      <div className="max-h-[140px] overflow-y-auto">
        <ScrollableTableWrapper>
          <Table>
            <TableHeader className={REPORT_THEAD}>
              <TableRow className={REPORT_THEAD_ROW}>
                <ReportTh sortIcon={false}>HSN Code</ReportTh>
                <ReportTh sortIcon={false} className="text-right">Tax Rate</ReportTh>
                <ReportTh sortIcon={false} className="text-right">Taxable Amount</ReportTh>
                <ReportTh sortIcon={false} className="text-right">SGST</ReportTh>
                <ReportTh sortIcon={false} className="text-right">CGST</ReportTh>
                <ReportTh sortIcon={false} className="text-right">Total Tax Amount</ReportTh>
                <ReportTh sortIcon={false} className="text-right">Net Amount</ReportTh>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <ReportTableLoadingRow colSpan={7} compact />
              ) : rows.length === 0 ? (
                <ReportTableEmptyRow colSpan={7} compact>{emptyMessage}</ReportTableEmptyRow>
              ) : (
                visibleRows.map((row) => (
                  <TableRow
                    key={row.id}
                    className={cn(REPORT_ROW, row.hsnCode === 'Grand Total' && REPORT_TOTAL_ROW)}
                  >
                    <TableCell className={`${TC} font-medium text-foreground`}>
                      {row.hsnCodeList && row.hsnCodeList.length > 0 ? (
                        <div className="flex flex-col gap-0.5">
                          {row.hsnCodeList.map((code, idx) => (
                            <div key={idx}>{code}</div>
                          ))}
                        </div>
                      ) : (
                        row.hsnCode
                      )}
                    </TableCell>
                    <TableCell className={TCR}>
                      {row.hsnCode === 'Grand Total'
                        ? ''
                        : row.taxRatePctString
                          ? row.taxRatePctString
                          : fmtPct(row.taxRatePct)}
                    </TableCell>
                    <TableCell className={TCR}>{formatInr(row.taxableAmount)}</TableCell>
                    <TableCell className={TCR}>{formatInr(row.sgst)}</TableCell>
                    <TableCell className={TCR}>{formatInr(row.cgst)}</TableCell>
                    <TableCell className={TCR}>{formatInr(row.totalTaxAmount)}</TableCell>
                    <TableCell className={`${TCR} font-semibold`}>{formatInr(row.netAmount)}</TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </ScrollableTableWrapper>
      </div>
      <ReportPaginationFooter
        from={fromRecord}
        to={toRecord}
        currentPage={currentPage}
        totalPages={totalPages}
        onPageChange={goToPage}
      />
    </>
  );
}

function PharmacySalesSummaryTabSkeleton() {
  return (
    <>
      <section className={REPORT_SUMMARY_SECTION}>
        <Skeleton className="h-4 w-28" />
        <ReportSummaryGrid columns={5} loading />
      </section>
      <section className={REPORT_TABLE_CARD}>
        <div className={REPORT_TABLE_TOOLBAR}>
          <Skeleton className="h-4 w-28" />
          <Skeleton className="h-6 w-6 sm:h-7 sm:w-7" />
        </div>
        <div className="min-h-0 flex-1 overflow-hidden p-3">
          <Skeleton className="mb-3 h-4 w-full" />
          {Array.from({ length: 8 }, (_, r) => (
            <div key={r} className="flex items-center gap-2 border-b border-border/40 py-2 last:border-0">
              <Skeleton className="h-4 w-16 shrink-0" />
              <Skeleton className="h-4 w-14 shrink-0" />
              <Skeleton className="h-4 w-32 shrink-0" />
              <Skeleton className="h-4 w-20 flex-1" />
              <Skeleton className="h-4 w-24 shrink-0" />
              <Skeleton className="h-4 w-16 shrink-0" />
            </div>
          ))}
        </div>
      </section>
    </>
  );
}

function BillSummarySection({
  pagedRows,
  fromRecord,
  toRecord,
  totalRecords,
  listSearch,
  setListSearch,
  currentPage,
  totalPages,
  pageSize,
  setPageSize,
  goToPage,
  debouncedListSearch,
  searchHighlight,
  isDetails = false,
  isTax = false,
  isWorkOrderDetails = false,
  isCbSummary = false,
  isLoading = false,
  exportButton,
  onInvoicePreview,
  invoicePreviewLoadingId,
}: {
  pagedRows: SalesBillRow[] | SalesItemDetailRow[] | TaxCollectionDetailRow[] | WorkOrderDetailsRow[] | ConsolidatedBillSummaryRow[];
  fromRecord: number;
  toRecord: number;
  totalRecords: number;
  listSearch: string;
  setListSearch: (s: string) => void;
  currentPage: number;
  totalPages: number;
  pageSize: ReportPageSize;
  setPageSize: (n: ReportPageSize) => void;
  goToPage: (page: number) => void;
  debouncedListSearch: string;
  searchHighlight?: string;
  isDetails?: boolean;
  isTax?: boolean;
  isWorkOrderDetails?: boolean;
  isCbSummary?: boolean;
  isLoading?: boolean;
  exportButton: ReactNode;
  onInvoicePreview?: (row: SalesBillRow) => void;
  invoicePreviewLoadingId?: string | null;
}) {
  return (
    <section className="flex min-h-0 flex-1 flex-col">
      <div className={REPORT_TABLE_CARD}>
        <div className={REPORT_TABLE_TOOLBAR}>
          <h2 className={REPORT_TITLE}>
            {isWorkOrderDetails
              ? 'Work Order Details'
              : isTax
                ? 'Item Wise Tax Collection Details'
                : isDetails
                  ? 'Sales Items Details'
                  : isCbSummary
                    ? 'Consolidated Bill Summary'
                    : 'Bill Summary'}
          </h2>
          <div className={REPORT_TABLE_ACTIONS}>
            {exportButton}
            <SearchInput
              value={listSearch}
              onChange={setListSearch}
              placeholder={REPORT_LIST_SEARCH_PLACEHOLDER}
              inputWidthClassName="w-full min-w-0 sm:w-[260px]"
              className="hidden"
            />
          </div>
        </div>
        {isDetails ? (
          <ItemDetailsTable
            pagedRows={pagedRows as SalesItemDetailRow[]}
            debouncedListSearch={debouncedListSearch}
            searchHighlight={searchHighlight}
          />
        ) : isTax ? (
          <TaxCollectionDetailsTable
            pagedRows={pagedRows as TaxCollectionDetailRow[]}
            debouncedListSearch={debouncedListSearch}
            searchHighlight={searchHighlight}
            isLoading={isLoading}
          />
        ) : isWorkOrderDetails ? (
          <WorkOrderDetailsTable
            pagedRows={pagedRows as WorkOrderDetailsRow[]}
            isLoading={isLoading}
            searchHighlight={searchHighlight}
          />
        ) : isCbSummary ? (
          <ConsolidatedBillSummaryTable
            pagedRows={pagedRows as ConsolidatedBillSummaryRow[]}
            isLoading={isLoading}
            searchHighlight={searchHighlight}
          />
        ) : (
          <Table containerClassName={REPORT_TABLE_SCROLL}>
            <TableHeader className={REPORT_THEAD}>
              <TableRow className={REPORT_THEAD_ROW}>
                <ReportTh>Sale ID</ReportTh>
                <ReportTh>Bill No</ReportTh>
                <ReportTh>Bill Date</ReportTh>
                <ReportTh>Patient Type</ReportTh>
                <ReportTh>IP/OP Number</ReportTh>
                <ReportTh className="min-w-[120px]">Patient</ReportTh>
                <ReportTh>Patient Phone</ReportTh>
                <ReportTh className="min-w-[100px]">Doctor</ReportTh>
                <ReportTh className="text-right">Total Items</ReportTh>
                <ReportTh className="text-right">Sub Total</ReportTh>
                <ReportTh className="text-right">Dis. Amt.</ReportTh>
                <ReportTh className="text-right">Taxable Amt.</ReportTh>
                <ReportTh className="text-right">Tax Amt</ReportTh>
                <ReportTh className="text-right">Bill Total</ReportTh>
                <ReportTh sortIcon={false} className="w-12 text-center">Invoice</ReportTh>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <ReportTableLoadingRow colSpan={15} />
              ) : pagedRows.length === 0 ? (
                <ReportTableEmptyRow colSpan={15}>
                  {debouncedListSearch || searchHighlight
                    ? 'No rows match this search. Try a different term.'
                    : 'No data.'}
                </ReportTableEmptyRow>
              ) : (
                (pagedRows as SalesBillRow[]).map((row) => (
                  <BillTableRow
                    key={row.id}
                    row={row}
                    onInvoicePreview={onInvoicePreview}
                    invoicePreviewLoading={invoicePreviewLoadingId === row.id}
                    searchHighlight={searchHighlight}
                  />
                ))
              )}
            </TableBody>
          </Table>
        )}
        <ReportPaginationFooter
          from={fromRecord}
          to={toRecord}
          currentPage={currentPage}
          totalPages={totalPages}
          onPageChange={goToPage}
          pageSize={pageSize}
          onPageSizeChange={setPageSize}
        />
      </div>
    </section>
  );
}

function WorkOrderDetailsTable({
  pagedRows,
  isLoading,
  searchHighlight,
}: {
  pagedRows: WorkOrderDetailsRow[];
  isLoading?: boolean;
  searchHighlight?: string;
}) {
  return (
    <Table containerClassName={REPORT_TABLE_SCROLL}>
      <TableHeader className={REPORT_THEAD}>
        <TableRow className={REPORT_THEAD_ROW}>
          {[
            'Work Order ID',
            'IP/OP Number',
            'Appointment Type',
            'Bill No',
            'Bill Date',
            'Patient ID',
            'Name',
            'Doctor',
            'Quantity',
            'Product',
            'Type',
            'Category',
            'Service Date',
            'Rate',
            'Total Amount',
            'Item Discount',
            'Discount Amount',
            'Net Amount',
          ].map((h) => (
            <ReportTh
              key={h}
              className={
                ['Rate', 'Total Amount', 'Item Discount', 'Discount Amount', 'Net Amount', 'Quantity'].includes(h)
                  ? 'text-right'
                  : undefined
              }
            >
              {h}
            </ReportTh>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {isLoading ? (
          <ReportTableLoadingRow colSpan={18} />
        ) : pagedRows.length === 0 ? (
          <ReportTableEmptyRow colSpan={18}>
            {searchHighlight ? 'No rows match this search. Try a different term.' : 'No data.'}
          </ReportTableEmptyRow>
        ) : (
          pagedRows.map((row) => (
            <TableRow key={row.id} className={REPORT_ROW}>
              <TableCell className={TC}>
                <HighlightText text={row.workOrderId} highlight={searchHighlight} />
              </TableCell>
              <TableCell className={TC}>
                <HighlightText text={row.appointmentId} highlight={searchHighlight} />
              </TableCell>
              <TableCell className={TC}>
                <HighlightText text={row.appointmentType} highlight={searchHighlight} />
              </TableCell>
              <TableCell className={TC}>
                <HighlightText text={row.billNo} highlight={searchHighlight} />
              </TableCell>
              <TableCell className={TCM}>
                {row.billDate}
              </TableCell>
              <TableCell className={TC}>
                <HighlightText text={row.patientId} highlight={searchHighlight} />
              </TableCell>
              <TableCell className={`${TC} max-w-[140px] truncate font-medium text-foreground`}>
                <TruncatedTooltip text={row.patientName}>
                  <HighlightText text={row.patientName} highlight={searchHighlight} />
                </TruncatedTooltip>
              </TableCell>
              <TableCell className={`${TC} max-w-[130px] truncate`}>
                <TruncatedTooltip text={row.doctor}>
                  <HighlightText text={row.doctor} highlight={searchHighlight} />
                </TruncatedTooltip>
              </TableCell>
              <TableCell className={TCR}>
                {row.quantity}
              </TableCell>
              <TableCell className={`${TC} max-w-[150px] truncate`}>
                <TruncatedTooltip text={row.product}>
                  <HighlightText text={row.product} highlight={searchHighlight} />
                </TruncatedTooltip>
              </TableCell>
              <TableCell className={TC}>
                <HighlightText text={row.type} highlight={searchHighlight} />
              </TableCell>
              <TableCell className={`${TC} max-w-[120px] truncate`}>
                <TruncatedTooltip text={row.category}>
                  <HighlightText text={row.category} highlight={searchHighlight} />
                </TruncatedTooltip>
              </TableCell>
              <TableCell className={TCM}>{row.serviceDate}</TableCell>
              <TableCell className={TCR}>
                {fmtNum(row.rate)}
              </TableCell>
              <TableCell className={TCR}>
                {formatInr(row.totalAmount)}
              </TableCell>
              <TableCell className={TCR}>
                {fmtNum(row.discountPct)}
              </TableCell>
              <TableCell className={TCR}>
                {formatInr(row.discountAmount)}
              </TableCell>
              <TableCell className={`${TCR} font-semibold`}>
                {formatInr(row.netAmount)}
              </TableCell>
            </TableRow>
          ))
        )}
      </TableBody>
    </Table>
  );
}

const TAX_COLLECTION_DETAILS_HEADERS: {
  label: string;
  align?: 'left' | 'right';
  minWidth?: string;
}[] = [
  { label: 'Bill No', align: 'left' },
  { label: 'Bill Date', align: 'left', minWidth: 'min-w-[120px]' },
  { label: 'HSN Code', align: 'left', minWidth: 'min-w-[90px]' },
  { label: 'Product Name', align: 'left', minWidth: 'min-w-[120px]' },
  { label: 'Tax Rate %', align: 'right' },
  { label: 'Subtotal', align: 'right' },
  { label: 'Discount %', align: 'right' },
  { label: 'DiscountAmount', align: 'right' },
  { label: 'SGST Amt.', align: 'right' },
  { label: 'CGST Amt.', align: 'right' },
  { label: 'Total Tax Amt.', align: 'right' },
  { label: 'Total Amt.', align: 'right' },
];

function TaxCollectionDetailsTable({
  pagedRows,
  debouncedListSearch,
  searchHighlight,
  isLoading = false,
  loadingLabel = 'Loading tax collection details...',
}: {
  pagedRows: TaxCollectionDetailRow[];
  debouncedListSearch: string;
  searchHighlight?: string;
  isLoading?: boolean;
  loadingLabel?: string;
}) {
  return (
    <Table containerClassName={REPORT_TABLE_SCROLL}>
      <TableHeader className={REPORT_THEAD}>
        <TableRow className={REPORT_THEAD_ROW}>
          {TAX_COLLECTION_DETAILS_HEADERS.map((col) => (
            <ReportTh key={col.label} className={cn(col.align === 'right' && 'text-right', col.minWidth)}>
              {col.label}
            </ReportTh>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {isLoading ? (
          <ReportTableLoadingRow colSpan={TAX_COLLECTION_DETAILS_HEADERS.length} />
        ) : pagedRows.length === 0 ? (
          <ReportTableEmptyRow colSpan={TAX_COLLECTION_DETAILS_HEADERS.length}>
            {debouncedListSearch || searchHighlight
              ? 'No rows match this search. Try a different term.'
              : 'No data.'}
          </ReportTableEmptyRow>
        ) : (
          pagedRows.map((row) => (
          <TableRow key={row.id} className={REPORT_ROW}>
            <TableCell className={TC}>
              <HighlightText text={row.billNo} highlight={searchHighlight} />
            </TableCell>
            <TableCell className={TCM}>
              {row.billDate}
            </TableCell>
            <TableCell className={TC}>
              <HighlightText text={row.hsnCode} highlight={searchHighlight} />
            </TableCell>
            <TableCell className={`${TC} max-w-[180px] truncate font-medium text-foreground`}>
              <TruncatedTooltip text={row.productName}>
                <HighlightText text={row.productName} highlight={searchHighlight} />
              </TruncatedTooltip>
            </TableCell>
            <TableCell className={TCR}>
              {fmtPct(row.taxRatePct)}
            </TableCell>
            <TableCell className={TCR}>
              {formatInr(row.taxableAmount)}
            </TableCell>
            <TableCell className={TCR}>
              {fmtPct(row.discountPct)}
            </TableCell>
            <TableCell className={TCR}>
              {formatInr(row.discountAmount)}
            </TableCell>
            <TableCell className={TCR}>
              {formatInr(row.sgstAmt)}
            </TableCell>
            <TableCell className={TCR}>
              {formatInr(row.cgstAmt)}
            </TableCell>
            <TableCell className={TCR}>
              {formatInr(row.totalTaxAmt)}
            </TableCell>
            <TableCell className={`${TCR} font-semibold`}>
              {formatInr(row.totalAmt)}
            </TableCell>
          </TableRow>
          ))
        )}
      </TableBody>
    </Table>
  );
}

const ITEM_DETAILS_NUMERIC_HEADERS = new Set([
  'MRP',
  'Qty.',
  'Rate',
  'Disc. %',
  'Disc. Amt.',
  'SGST %',
  'SGST Amt.',
  'CGST %',
  'CGST Amt.',
  'Subtotal',
  'Taxable Amt.',
  'Total Tax %',
  'Total Tax Amt.',
  'Net Amt.',
]);

function ItemDetailsTable({
  pagedRows,
  debouncedListSearch,
  searchHighlight,
}: {
  pagedRows: SalesItemDetailRow[];
  debouncedListSearch: string;
  searchHighlight?: string;
}) {
  const col = (content: React.ReactNode, className?: string) => (
    <TableCell className={cn(TC, 'tabular-nums', className)}>{content}</TableCell>
  );
  if (pagedRows.length === 0) {
    return (
      <Table containerClassName={REPORT_TABLE_SCROLL}>
        <TableBody>
          <ReportTableEmptyRow colSpan={27}>
            {debouncedListSearch || searchHighlight
              ? 'No items match this search. Try a different term.'
              : 'No data.'}
          </ReportTableEmptyRow>
        </TableBody>
      </Table>
    );
  }
  return (
    <Table containerClassName={REPORT_TABLE_SCROLL}>
      <TableHeader className={REPORT_THEAD}>
        <TableRow className={REPORT_THEAD_ROW}>
          {[
            'Sale ID',
            'Bill No',
            'Bill Date',
            'Product Name',
            'Manufacture',
            'Batch',
            'Expiry Date',
            'HSN Code',
            'MRP',
            'Qty.',
            'Rate',
            'Disc. %',
            'Disc. Amt.',
            'SGST %',
            'SGST Amt.',
            'CGST %',
            'CGST Amt.',
            'Subtotal',
            'Taxable Amt.',
            'Total Tax %',
            'Total Tax Amt.',
            'Net Amt.',
            'Patient Type',
            'Patient Name',
            'IP/OP Number',
            'Doc Name',
          ].map((h) => (
            <ReportTh key={h} className={ITEM_DETAILS_NUMERIC_HEADERS.has(h) ? 'text-right' : undefined}>
              {h}
            </ReportTh>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {pagedRows.map((row) => (
          <TableRow key={row.id} className={REPORT_ROW}>
            {col(
              <span className="text-foreground">
                <HighlightText text={row.saleId} highlight={searchHighlight} />
              </span>,
              'min-w-[88px] text-left whitespace-nowrap',
            )}
            {col(
              <HighlightText text={row.billNo} highlight={searchHighlight} />,
              'min-w-[72px] text-left whitespace-nowrap',
            )}
            {col(
              row.billDate,
              'min-w-[120px] text-left text-[11px] text-muted-foreground whitespace-nowrap',
            )}
            {col(
              <TruncatedTooltip text={row.productName} className="max-w-[140px] font-medium text-foreground">
                <HighlightText text={row.productName} highlight={searchHighlight} />
              </TruncatedTooltip>,
              'text-left whitespace-nowrap',
            )}
            {col(
              <TruncatedTooltip text={row.manufacturer} className="max-w-[120px]">
                <HighlightText text={row.manufacturer} highlight={searchHighlight} />
              </TruncatedTooltip>,
              'text-left whitespace-nowrap',
            )}
            {col(
              <HighlightText text={row.batch} highlight={searchHighlight} />,
              'text-left whitespace-nowrap',
            )}
            {col(row.expiryDate, 'whitespace-nowrap text-left text-[11px] text-muted-foreground')}
            {col(row.hsnCode, 'text-left whitespace-nowrap')}
            {col(fmtNum(row.mrp), 'text-right whitespace-nowrap')}
            {col(fmtNum(row.qty, row.qty % 1 === 0 ? 0 : 1), 'text-right whitespace-nowrap')}
            {col(fmtNum(row.rate), 'text-right whitespace-nowrap')}
            {col(fmtNum(row.discPct), 'text-right whitespace-nowrap')}
            {col(formatInr(row.discAmt), 'text-right whitespace-nowrap')}
            {col(fmtNum(row.sgstPct), 'text-right whitespace-nowrap')}
            {col(formatInr(row.sgstAmt), 'text-right whitespace-nowrap')}
            {col(fmtNum(row.cgstPct), 'text-right whitespace-nowrap')}
            {col(formatInr(row.cgstAmt), 'text-right whitespace-nowrap')}
            {col(formatInr(row.subtotal), 'text-right whitespace-nowrap')}
            {col(formatInr(row.taxableAmt ?? (row.subtotal - row.discAmt)), 'text-right whitespace-nowrap')}
            {col(fmtNum(row.totalTaxPct), 'text-right whitespace-nowrap')}
            {col(formatInr(row.totalTaxAmt), 'text-right font-medium whitespace-nowrap')}
            {col(formatInr(row.netAmt), 'text-right font-semibold whitespace-nowrap')}
            {col(
              <HighlightText text={row.patientType} highlight={searchHighlight} />,
              'text-left whitespace-nowrap',
            )}
            {col(
              <TruncatedTooltip text={row.patientName} className="max-w-[130px] font-medium text-foreground">
                <HighlightText text={row.patientName} highlight={searchHighlight} />
              </TruncatedTooltip>,
              'text-left whitespace-nowrap',
            )}
            {col(
              <HighlightText text={row.ipOpNumber} highlight={searchHighlight} />,
              'text-left whitespace-nowrap',
            )}
            {col(
              <TruncatedTooltip text={row.docName || '—'} className="max-w-[120px]">
                <HighlightText text={row.docName || '—'} highlight={searchHighlight} />
              </TruncatedTooltip>,
              'text-left whitespace-nowrap',
            )}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function BillTableRow({
  row,
  onInvoicePreview,
  invoicePreviewLoading,
  searchHighlight,
}: {
  row: SalesBillRow;
  onInvoicePreview?: (row: SalesBillRow) => void;
  invoicePreviewLoading?: boolean;
  searchHighlight?: string;
}) {
  return (
    <TableRow className={REPORT_ROW}>
      <TableCell className={TC}>
        <HighlightText text={row.saleId} highlight={searchHighlight} />
      </TableCell>
      <TableCell className={TC}>
        <HighlightText text={row.billNo} highlight={searchHighlight} />
      </TableCell>
      <TableCell className={TCM}>
        {row.billDate}
      </TableCell>
      <TableCell className={TC}>
        <HighlightText text={row.patientType} highlight={searchHighlight} />
      </TableCell>
      <TableCell className={TC}>
        <HighlightText text={row.ipOpNumber} highlight={searchHighlight} />
      </TableCell>
      <TableCell className={`${TC} max-w-[150px] truncate font-medium text-foreground`}>
        <TruncatedTooltip text={row.patient}>
          <HighlightText text={row.patient} highlight={searchHighlight} />
        </TruncatedTooltip>
      </TableCell>
      <TableCell className={TC}>
        <HighlightText text={row.patientPhone} highlight={searchHighlight} />
      </TableCell>
      <TableCell className={`${TC} max-w-[140px] truncate`}>
        <TruncatedTooltip text={row.doctor}>
          <HighlightText text={row.doctor} highlight={searchHighlight} />
        </TruncatedTooltip>
      </TableCell>
      <TableCell className={TCR}>{row.totalItems}</TableCell>
      <TableCell className={TCR}>
        {formatInr(row.subTotal)}
      </TableCell>
      <TableCell className={TCR}>
        {formatInr(row.discountAmt)}
      </TableCell>
      <TableCell className={TCR}>
        {formatInr(row.taxableAmount ?? (row.subTotal - row.discountAmt))}
      </TableCell>
      <TableCell className={TCR}>
        {formatInr(row.taxAmt)}
      </TableCell>
      <TableCell className={`${TCR} font-semibold`}>
        {formatInr(row.billTotal)}
      </TableCell>
      <TableCell className={REPORT_TC_ACTION}>
        <button
          type="button"
          className={REPORT_ROW_ACTION}
          title="View invoice"
          disabled={invoicePreviewLoading}
          onClick={() => onInvoicePreview?.(row)}
        >
          <FileText className="h-3.5 w-3.5" />
        </button>
      </TableCell>
    </TableRow>
  );
}

function ConsolidatedBillSummaryTable({
  pagedRows,
  isLoading,
  searchHighlight,
}: {
  pagedRows: ConsolidatedBillSummaryRow[];
  isLoading?: boolean;
  searchHighlight?: string;
}) {
  return (
    <Table containerClassName={REPORT_TABLE_SCROLL}>
      <TableHeader className={REPORT_THEAD}>
        <TableRow className={REPORT_THEAD_ROW}>
          {[
            'Consolidate Bill No',
            'IP/OP Number',
            'Appointment Type',
            'Bill Date',
            'Patient ID',
            'Patient Name',
            'Doctor',
            'Type',
            'Gross Amount',
            'Discount',
            'Net Amount',
            'Amount Paid',
            'Payment Status',
          ].map((h) => (
            <ReportTh
              key={h}
              className={
                ['Gross Amount', 'Discount', 'Net Amount', 'Amount Paid'].includes(h) ? 'text-right' : undefined
              }
            >
              {h}
            </ReportTh>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {isLoading ? (
          <ReportTableLoadingRow colSpan={13} />
        ) : pagedRows.length === 0 ? (
          <ReportTableEmptyRow colSpan={13}>
            {searchHighlight ? 'No rows match this search. Try a different term.' : 'No data.'}
          </ReportTableEmptyRow>
        ) : (
          pagedRows.map((row) => (
            <TableRow key={row.id} className={REPORT_ROW}>
              <TableCell className={`${TC} font-medium text-foreground`}>
                <HighlightText text={row.consolidateBillNumber} highlight={searchHighlight} />
              </TableCell>
              <TableCell className={TC}>
                <HighlightText text={row.appointmentId} highlight={searchHighlight} />
              </TableCell>
              <TableCell className={TC}>
                <HighlightText text={row.appointmentType} highlight={searchHighlight} />
              </TableCell>
              <TableCell className={TCM}>
                {row.billDate}
              </TableCell>
              <TableCell className={TC}>
                <HighlightText text={row.patientId} highlight={searchHighlight} />
              </TableCell>
              <TableCell className={`${TC} max-w-[140px] truncate font-medium text-foreground`}>
                <TruncatedTooltip text={row.patientName}>
                  <HighlightText text={row.patientName} highlight={searchHighlight} />
                </TruncatedTooltip>
              </TableCell>
              <TableCell className={`${TC} max-w-[130px] truncate`}>
                <TruncatedTooltip text={row.doctor || '—'}>
                  <HighlightText text={row.doctor || '—'} highlight={searchHighlight} />
                </TruncatedTooltip>
              </TableCell>
              <TableCell className={TC}>
                <HighlightText text={row.type} highlight={searchHighlight} />
              </TableCell>
              <TableCell className={TCR}>
                {formatInr(row.totalAmount)}
              </TableCell>
              <TableCell className={TCR}>
                {formatInr(row.discountAmount)}
              </TableCell>
              <TableCell className={TCR}>
                {formatInr(row.netAmount)}
              </TableCell>
              <TableCell className={`${TCR} font-semibold`}>
                {formatInr(row.billAmount)}
              </TableCell>
              <TableCell className={cn(TC, reportPaymentStatusClass(row.paymentStatus))}>
                {row.paymentStatus}
              </TableCell>
            </TableRow>
          )))}
      </TableBody>
    </Table>
  );
}

export default SalesReportPage;
