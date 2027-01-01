import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Banknote,
  Building2,
  Coins,
  CreditCard,
  HandCoins,
  Info,
  PiggyBank,
  Shield,
  Smartphone,
  Wallet,
} from 'lucide-react';
import MainLayout from '@/components/layout/MainLayout';
import GradientHeader from '@/components/header/GradientHeader';
import { Table, TableBody, TableCell, TableHeader, TableRow } from '@/components/ui/table';
import { useToast } from '@/hooks/use-toast';
import { ScrollableTabBar } from '@/components/ui/ScrollableTabBar';
import { TruncatedTooltip } from '@/components/table/TruncatedTooltip';
import HighlightText from '@/components/ui/HighlightText';
import { formatInr } from '@/lib/salesReportMockData';
import {
  fetchPaymentCollectionPage,
  fetchPaymentRequestPage,
  formatPaymentSectionDisplay,
  PAYMENT_COLLECTION_EXPORT_PAGE_SIZE,
  PAYMENT_REQUEST_EXPORT_PAGE_SIZE,
  toPaymentRequestRow,
  toPaymentCollectionRow,
  aggregateRequestFromRows,
  aggregateCollectionFromRows,
} from '@/lib/paymentReportWorkflow';
import type {
  PaymentCollectionRow,
  PaymentRequestRow,
  PaymentRequestSummary,
  PaymentCollectionSummary,
} from '@/lib/paymentReportTypes';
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
  REPORT_NOTE_INFO,
  REPORT_NOTE_WARNING,
  REPORT_PAGE,
  REPORT_ROW,
  REPORT_SUMMARY_SECTION,
  REPORT_TABLE_ACTIONS,
  REPORT_TABLE_CARD,
  REPORT_TABLE_SCROLL,
  REPORT_TABLE_TOOLBAR,
  REPORT_TC as TC,
  REPORT_TC_MUTED as TCM,
  REPORT_TCR as TCR,
  REPORT_THEAD,
  REPORT_THEAD_ROW,
  REPORT_TITLE,
  reportPaymentStatusClass,
  type ReportPageSize,
} from '@/components/reports/reportStyles';
import { downloadCsvFile, fetchAllPaginatedReportRows, wrapThrowingPageFetch } from '@/lib/reportCsvExport';
import {
  usePaymentReportFilter,
  PAYMENT_REPORT_TABS,
  type PaymentReportTab,
} from '@/context/PaymentReportFilterContext';
import { useGlobalSearch } from '@/context/GlobalSearchContext';
import { extractGlobalSearchRawRows, matchesGlobalSearch } from '@/lib/globalSearchFilter';
import { cleanParsedArray, postToWorkflow } from '@/lib/api';
import {
  GLOBAL_SEARCH_PAYMENT_REPORT_WORKFLOW_ID,
  GLOBAL_SEARCH_PAYMENT_REQUEST_ACTION,
  GLOBAL_SEARCH_PAYMENT_COLLECTION_ACTION,
} from '@/config';

function fmtQty(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

const PaymentReportPage = () => {
  const { toast } = useToast();
  const {
    activeTab,
    setActiveTab,
    currentPage,
    setCurrentPage,
    requestFilters,
    collectionFilters,
  } = usePaymentReportFilter();

  const [requestRows, setRequestRows] = useState<PaymentRequestRow[]>([]);
  const [requestTotal, setRequestTotal] = useState(0);
  const [requestSummary, setRequestSummary] = useState<PaymentRequestSummary>({
    totalAmount: 0,
    amountReceived: 0,
    remainingBalance: 0,
  });
  const [collectionRows, setCollectionRows] = useState<PaymentCollectionRow[]>([]);
  const [collectionTotal, setCollectionTotal] = useState(0);
  const [collectionSummary, setCollectionSummary] = useState<PaymentCollectionSummary>({
    totalAmount: 0,
    byCash: 0,
    byCard: 0,
    byUpi: 0,
    byInsurance: 0,
    byBankNeft: 0,
    byAdjustedFromAdvance: 0,
    byAdvance: 0,
  });
  const [requestLoading, setRequestLoading] = useState(true);
  const [collectionLoading, setCollectionLoading] = useState(false);
  const [debouncedListSearch] = useState('');
  const [pageSize, setPageSize] = useState<ReportPageSize>(100);

  // ── Global Search State ──
  const { query: globalSearchQuery } = useGlobalSearch();
  const isGlobalSearchActive = Boolean(globalSearchQuery.trim());
  const [reqGlobalSearchResults, setReqGlobalSearchResults] = useState<PaymentRequestRow[] | null>(null);
  const [colGlobalSearchResults, setColGlobalSearchResults] = useState<PaymentCollectionRow[] | null>(null);
  const [isGlobalSearching, setIsGlobalSearching] = useState(false);
  const globalSearchGenerationRef = useRef(0);
  const globalSearchAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    setCurrentPage(1);
  }, [pageSize, setCurrentPage]);

  // ── Fetch Payment Request ──
  useEffect(() => {
    if (activeTab !== 'Payment Request') return;
    const ac = new AbortController();
    setRequestLoading(true);
    void (async () => {
      try {
        const res = await fetchPaymentRequestPage(
          {
            page: currentPage,
            pageSize,
            search: debouncedListSearch,
            advancedFilters: requestFilters,
          },
          ac.signal,
        );
        if (ac.signal.aborted) return;
        setRequestRows(res.rows);
        setRequestTotal(res.totalCount);
        setRequestSummary(res.summary);
      } catch (e) {
        if (ac.signal.aborted || (e as Error).name === 'AbortError') return;
        toast({ title: 'Could not load payment requests', variant: 'destructive' });
      } finally {
        if (!ac.signal.aborted) setRequestLoading(false);
      }
    })();
    return () => ac.abort();
  }, [activeTab, currentPage, pageSize, debouncedListSearch, requestFilters, toast]);

  // ── Fetch Payment Collection ──
  useEffect(() => {
    if (activeTab !== 'Payment Collection') return;
    const ac = new AbortController();
    setCollectionLoading(true);
    void (async () => {
      try {
        const res = await fetchPaymentCollectionPage(
          {
            page: currentPage,
            pageSize,
            search: debouncedListSearch,
            advancedFilters: collectionFilters,
          },
          ac.signal,
        );
        if (ac.signal.aborted) return;
        setCollectionRows(res.rows);
        setCollectionTotal(res.totalCount);
        setCollectionSummary(res.summary);
      } catch (e) {
        if (ac.signal.aborted || (e as Error).name === 'AbortError') return;
        toast({ title: 'Could not load payment collection', variant: 'destructive' });
      } finally {
        if (!ac.signal.aborted) setCollectionLoading(false);
      }
    })();
    return () => ac.abort();
  }, [activeTab, currentPage, pageSize, debouncedListSearch, collectionFilters, toast]);

  // ── Global Search Effect ──
  useEffect(() => {
    const query = globalSearchQuery.trim();
    if (!query) {
      globalSearchAbortRef.current?.abort();
      setIsGlobalSearching(false);
      setReqGlobalSearchResults(null);
      setColGlobalSearchResults(null);
      return;
    }
    setCurrentPage(1);
    setIsGlobalSearching(true);
    setReqGlobalSearchResults(null);
    setColGlobalSearchResults(null);
    const generation = ++globalSearchGenerationRef.current;

    const timer = window.setTimeout(async () => {
      globalSearchAbortRef.current?.abort();
      const controller = new AbortController();
      globalSearchAbortRef.current = controller;

      setIsGlobalSearching(true);
      try {
        const action =
          activeTab === 'Payment Request'
            ? GLOBAL_SEARCH_PAYMENT_REQUEST_ACTION
            : GLOBAL_SEARCH_PAYMENT_COLLECTION_ACTION;

        // Workflow payload: wf-gspaymentreport
        const searchPayload = {
          action,
          searchParams: query,
        };

        const { data, error } = await postToWorkflow<any>(
          GLOBAL_SEARCH_PAYMENT_REPORT_WORKFLOW_ID,
          searchPayload,
          controller.signal,
        );

        if (generation !== globalSearchGenerationRef.current) return;

        if (error) {
          if (error !== 'Request cancelled') {
            console.error('Payment Report global search error:', error);
          }
          if (activeTab === 'Payment Request') {
            const fallbackRows = requestRows.filter((row) =>
              matchesGlobalSearch(query, [
                row.billNo,
                row.consolidateBillNumber,
                row.paymentGdid,
                row.section,
                formatPaymentSectionDisplay(row.section),
                row.referenceId,
                row.appointmentType,
                row.ipOpNumber,
                row.patientName,
                row.billDate,
                String(row.subTotal),
                String(row.totalItem),
                String(row.totalQty),
                String(row.discountAmount),
                String(row.itemDiscount),
                String(row.addDiscountAmount),
                String(row.taxAmount),
                String(row.totalAmount),
                String(row.amountReceived),
                String(row.remainingBalance),
                row.paymentStatus,
                row.organizationGdid,
              ]),
            );
            setReqGlobalSearchResults(fallbackRows);
          } else {
            const fallbackRows = collectionRows.filter((row) =>
              matchesGlobalSearch(query, [
                row.receiptNo,
                row.patientName,
                row.receiptDate,
                row.section,
                formatPaymentSectionDisplay(row.section),
                row.appointmentType,
                row.ipOpNumber,
                row.billNo,
                row.consolidateBillNumber,
                row.paymentGdid,
                String(row.byCash),
                String(row.byCard),
                String(row.byUpi),
                String(row.byBank),
                String(row.byInsurance),
                String(row.fromAdvance),
                String(row.totalAmount),
                row.receivedBy,
                row.organizationGdid,
              ]),
            );
            setColGlobalSearchResults(fallbackRows);
          }
          return;
        }

        const rawRows = extractGlobalSearchRawRows(data);
        const cleaned = cleanParsedArray(rawRows);

        if (activeTab === 'Payment Request') {
          let mapped = cleaned.map((r) => toPaymentRequestRow(r as Record<string, unknown>));
          if (mapped.length === 0 && requestRows.length > 0) {
            mapped = requestRows.filter((row) =>
              matchesGlobalSearch(query, [
                row.billNo,
                row.consolidateBillNumber,
                row.paymentGdid,
                row.section,
                formatPaymentSectionDisplay(row.section),
                row.referenceId,
                row.appointmentType,
                row.ipOpNumber,
                row.patientName,
                row.billDate,
                String(row.subTotal),
                String(row.totalItem),
                String(row.totalQty),
                String(row.discountAmount),
                String(row.itemDiscount),
                String(row.addDiscountAmount),
                String(row.taxAmount),
                String(row.totalAmount),
                String(row.amountReceived),
                String(row.remainingBalance),
                row.paymentStatus,
                row.organizationGdid,
              ]),
            );
          } else if (mapped.length > 0) {
            const filtered = mapped.filter((row) =>
              matchesGlobalSearch(query, [
                row.billNo,
                row.consolidateBillNumber,
                row.paymentGdid,
                row.section,
                formatPaymentSectionDisplay(row.section),
                row.referenceId,
                row.appointmentType,
                row.ipOpNumber,
                row.patientName,
                row.billDate,
                String(row.subTotal),
                String(row.totalItem),
                String(row.totalQty),
                String(row.discountAmount),
                String(row.itemDiscount),
                String(row.addDiscountAmount),
                String(row.taxAmount),
                String(row.totalAmount),
                String(row.amountReceived),
                String(row.remainingBalance),
                row.paymentStatus,
                row.organizationGdid,
              ]),
            );
            if (filtered.length > 0) {
              mapped = filtered;
            }
          }
          setReqGlobalSearchResults(mapped);
        } else {
          let mapped = cleaned.map((r) => toPaymentCollectionRow(r as Record<string, unknown>));
          if (mapped.length === 0 && collectionRows.length > 0) {
            mapped = collectionRows.filter((row) =>
              matchesGlobalSearch(query, [
                row.receiptNo,
                row.patientName,
                row.receiptDate,
                row.section,
                formatPaymentSectionDisplay(row.section),
                row.appointmentType,
                row.ipOpNumber,
                row.billNo,
                row.consolidateBillNumber,
                row.paymentGdid,
                String(row.byCash),
                String(row.byCard),
                String(row.byUpi),
                String(row.byBank),
                String(row.byInsurance),
                String(row.fromAdvance),
                String(row.totalAmount),
                row.receivedBy,
                row.organizationGdid,
              ]),
            );
          } else if (mapped.length > 0) {
            const filtered = mapped.filter((row) =>
              matchesGlobalSearch(query, [
                row.receiptNo,
                row.patientName,
                row.receiptDate,
                row.section,
                formatPaymentSectionDisplay(row.section),
                row.appointmentType,
                row.ipOpNumber,
                row.billNo,
                row.consolidateBillNumber,
                row.paymentGdid,
                String(row.byCash),
                String(row.byCard),
                String(row.byUpi),
                String(row.byBank),
                String(row.byInsurance),
                String(row.fromAdvance),
                String(row.totalAmount),
                row.receivedBy,
                row.organizationGdid,
              ]),
            );
            if (filtered.length > 0) {
              mapped = filtered;
            }
          }
          setColGlobalSearchResults(mapped);
        }
      } catch {
        if (generation === globalSearchGenerationRef.current) {
          if (activeTab === 'Payment Request') {
            const fallbackRows = requestRows.filter((row) =>
              matchesGlobalSearch(query, [
                row.billNo,
                row.consolidateBillNumber,
                row.paymentGdid,
                row.section,
                formatPaymentSectionDisplay(row.section),
                row.referenceId,
                row.appointmentType,
                row.ipOpNumber,
                row.patientName,
                row.billDate,
                String(row.subTotal),
                String(row.totalItem),
                String(row.totalQty),
                String(row.discountAmount),
                String(row.itemDiscount),
                String(row.addDiscountAmount),
                String(row.taxAmount),
                String(row.totalAmount),
                String(row.amountReceived),
                String(row.remainingBalance),
                row.paymentStatus,
                row.organizationGdid,
              ]),
            );
            setReqGlobalSearchResults(fallbackRows);
          } else {
            const fallbackRows = collectionRows.filter((row) =>
              matchesGlobalSearch(query, [
                row.receiptNo,
                row.patientName,
                row.receiptDate,
                row.section,
                formatPaymentSectionDisplay(row.section),
                row.appointmentType,
                row.ipOpNumber,
                row.billNo,
                row.consolidateBillNumber,
                row.paymentGdid,
                String(row.byCash),
                String(row.byCard),
                String(row.byUpi),
                String(row.byBank),
                String(row.byInsurance),
                String(row.fromAdvance),
                String(row.totalAmount),
                row.receivedBy,
                row.organizationGdid,
              ]),
            );
            setColGlobalSearchResults(fallbackRows);
          }
        }
      } finally {
        if (generation === globalSearchGenerationRef.current) {
          setIsGlobalSearching(false);
        }
      }
    }, 300);

    return () => {
      window.clearTimeout(timer);
      globalSearchAbortRef.current?.abort();
    };
  }, [globalSearchQuery, activeTab, requestRows, collectionRows, setCurrentPage]);

  // ── Derived display rows, totals, and KPIs ──
  const reqDisplayRows = isGlobalSearchActive && reqGlobalSearchResults ? reqGlobalSearchResults : requestRows;
  const reqDisplayTotalCount = isGlobalSearchActive && reqGlobalSearchResults ? reqGlobalSearchResults.length : requestTotal;
  const reqPagedRows = isGlobalSearchActive && reqGlobalSearchResults
    ? reqGlobalSearchResults.slice((currentPage - 1) * pageSize, currentPage * pageSize)
    : reqDisplayRows;
  const reqDisplaySummary = isGlobalSearchActive && reqGlobalSearchResults ? aggregateRequestFromRows(reqGlobalSearchResults) : requestSummary;

  const colDisplayRows = isGlobalSearchActive && colGlobalSearchResults ? colGlobalSearchResults : collectionRows;
  const colDisplayTotalCount = isGlobalSearchActive && colGlobalSearchResults ? colGlobalSearchResults.length : collectionTotal;
  const colPagedRows = isGlobalSearchActive && colGlobalSearchResults
    ? colGlobalSearchResults.slice((currentPage - 1) * pageSize, currentPage * pageSize)
    : colDisplayRows;
  const colDisplaySummary = isGlobalSearchActive && colGlobalSearchResults ? aggregateCollectionFromRows(colGlobalSearchResults) : collectionSummary;

  const isRequest = activeTab === 'Payment Request';
  const activeTotal = isRequest ? reqDisplayTotalCount : colDisplayTotalCount;
  const activeLoading = isRequest
    ? (requestLoading || (isGlobalSearchActive && isGlobalSearching))
    : (collectionLoading || (isGlobalSearchActive && isGlobalSearching));

  const totalPages = Math.max(1, Math.ceil(activeTotal / pageSize));
  const fromRecord = activeTotal === 0 ? 0 : (currentPage - 1) * pageSize + 1;
  const safeToRecord = Math.min(currentPage * pageSize, activeTotal);
  const goToPage = (p: number) => setCurrentPage(p);

  const searchHighlight = globalSearchQuery.trim() || undefined;

  const [exporting, setExporting] = useState(false);

  const exportRequestCsv = useCallback(async () => {
    setExporting(true);
    try {
      if (isGlobalSearchActive && reqGlobalSearchResults) {
        if (reqGlobalSearchResults.length === 0) {
          toast({ title: 'Nothing to export', description: 'Adjust search or add data.' });
          return;
        }
        const header = [
          'Bill No', 'Section', 'Reference ID', 'Appointment Type', 'IP/OP Number', 'Patient Name',
          'Bill Date', 'Sub Total', 'Total Item', 'Total Quantity', 'Discount Amount', 'Item Discount',
          'Add. Discount Amount', 'Tax Amount', 'Total Amount', 'Amount Received', 'Remaining Balance',
          'Payment Status', 'Organization GDID',
        ];
        downloadCsvFile(
          'payment-request.csv',
          header,
          reqGlobalSearchResults.map((r) => [
            r.billNo, formatPaymentSectionDisplay(r.section), r.referenceId, r.appointmentType, r.ipOpNumber, r.patientName,
            r.billDate, r.subTotal, r.totalItem, r.totalQty, r.discountAmount, r.itemDiscount,
            r.addDiscountAmount, r.taxAmount, r.totalAmount, r.amountReceived, r.remainingBalance,
            r.paymentStatus, r.organizationGdid,
          ]),
        );
        toast({ title: 'Export started', description: `${reqGlobalSearchResults.length} rows (search results)` });
        return;
      }
      const { rows: exportRows, error } = await fetchAllPaginatedReportRows(
        wrapThrowingPageFetch((page, pageSize, signal) =>
          fetchPaymentRequestPage(
            { page, pageSize, search: debouncedListSearch, advancedFilters: requestFilters, includeSummary: false },
            signal,
          ).then((r) => ({
            rows: r.rows,
            totalCount: r.totalCount,
          })),
        ),
        undefined,
        PAYMENT_REQUEST_EXPORT_PAGE_SIZE,
      );
      if (error) {
        toast({ title: 'Export failed', description: error, variant: 'destructive' });
        return;
      }
      if (exportRows.length === 0) {
        toast({ title: 'Nothing to export', description: 'Adjust search or add data.' });
        return;
      }
      const header = [
        'Bill No', 'Section', 'Reference ID', 'Appointment Type', 'IP/OP Number', 'Patient Name',
        'Bill Date', 'Sub Total', 'Total Item', 'Total Quantity', 'Discount Amount', 'Item Discount',
        'Add. Discount Amount', 'Tax Amount', 'Total Amount', 'Amount Received', 'Remaining Balance',
        'Payment Status', 'Organization GDID',
      ];
      downloadCsvFile(
        'payment-request.csv',
        header,
        exportRows.map((r) => [
          r.billNo, formatPaymentSectionDisplay(r.section), r.referenceId, r.appointmentType, r.ipOpNumber, r.patientName,
          r.billDate, r.subTotal, r.totalItem, r.totalQty, r.discountAmount, r.itemDiscount,
          r.addDiscountAmount, r.taxAmount, r.totalAmount, r.amountReceived, r.remainingBalance,
          r.paymentStatus, r.organizationGdid,
        ]),
      );
      toast({ title: 'Export started', description: `${exportRows.length} rows (all filtered results)` });
    } finally {
      setExporting(false);
    }
  }, [isGlobalSearchActive, reqGlobalSearchResults, debouncedListSearch, requestFilters, toast]);

  const exportCollectionCsv = useCallback(async () => {
    setExporting(true);
    try {
      if (isGlobalSearchActive && colGlobalSearchResults) {
        if (colGlobalSearchResults.length === 0) {
          toast({ title: 'Nothing to export', description: 'Adjust search or add data.' });
          return;
        }
        const header = [
          'Receipt No', 'Patient Name', 'Receipt Date', 'Section', 'Appointment Type', 'IP/OP Number', 'Bill No',
          'By Cash', 'By Card', 'By UPI', 'By Bank', 'By Insurance', 'From Advance',
          'Total Amount', 'Received By', 'Organization GDID',
        ];
        downloadCsvFile(
          'payment-collection.csv',
          header,
          colGlobalSearchResults.map((r) => [
            r.receiptNo, r.patientName, r.receiptDate, formatPaymentSectionDisplay(r.section), r.appointmentType, r.ipOpNumber, r.billNo,
            r.byCash, r.byCard, r.byUpi, r.byBank, r.byInsurance, r.fromAdvance,
            r.totalAmount, r.receivedBy, r.organizationGdid,
          ]),
        );
        toast({ title: 'Export started', description: `${colGlobalSearchResults.length} rows (search results)` });
        return;
      }
      const { rows: exportRows, error } = await fetchAllPaginatedReportRows(
        wrapThrowingPageFetch((page, pageSize, signal) =>
          fetchPaymentCollectionPage(
            { page, pageSize, search: debouncedListSearch, advancedFilters: collectionFilters, includeSummary: false },
            signal,
          ).then((r) => ({
            rows: r.rows,
            totalCount: r.totalCount,
          })),
        ),
        undefined,
        PAYMENT_COLLECTION_EXPORT_PAGE_SIZE,
      );
      if (error) {
        toast({ title: 'Export failed', description: error, variant: 'destructive' });
        return;
      }
      if (exportRows.length === 0) {
        toast({ title: 'Nothing to export', description: 'Adjust search or add data.' });
        return;
      }
      const header = [
        'Receipt No', 'Patient Name', 'Receipt Date', 'Section', 'Appointment Type', 'IP/OP Number', 'Bill No',
        'By Cash', 'By Card', 'By UPI', 'By Bank', 'By Insurance', 'From Advance',
        'Total Amount', 'Received By', 'Organization GDID',
      ];
      downloadCsvFile(
        'payment-collection.csv',
        header,
        exportRows.map((r) => [
          r.receiptNo, r.patientName, r.receiptDate, formatPaymentSectionDisplay(r.section), r.appointmentType, r.ipOpNumber, r.billNo,
          r.byCash, r.byCard, r.byUpi, r.byBank, r.byInsurance, r.fromAdvance,
          r.totalAmount, r.receivedBy, r.organizationGdid,
        ]),
      );
      toast({ title: 'Export started', description: `${exportRows.length} rows (all filtered results)` });
    } finally {
      setExporting(false);
    }
  }, [isGlobalSearchActive, colGlobalSearchResults, debouncedListSearch, collectionFilters, toast]);

  const handleTabChange = (newTab: string) => {
    setActiveTab(newTab as PaymentReportTab);
    setCurrentPage(1);
  };

  return (
    <MainLayout activeNavItem="reports-payment-reports" showTopSearch>
      <div className={REPORT_PAGE}>
        <div className="shrink-0">
          <GradientHeader title="Payment Reports for" />
        </div>

        <ScrollableTabBar
          tabs={PAYMENT_REPORT_TABS}
          activeTab={activeTab}
          onTabChange={handleTabChange}
          ariaLabel="Payment report type"
        />

        <div className={REPORT_BODY}>
          {activeTab === 'Payment Request' && (
            <>
              <section className={REPORT_SUMMARY_SECTION}>
                <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
                  <h2 className={REPORT_TITLE}>Payment Summary</h2>
                  <p className={REPORT_NOTE_WARNING}>
                    <AlertTriangle aria-hidden />
                    <span>Note: Advance payment not included</span>
                  </p>
                </div>
                {activeLoading && !isGlobalSearchActive ? (
                  <ReportSummaryGrid columns={3} loading />
                ) : (
                  <ReportSummaryGrid columns={3}>
                    <ReportSummaryCard
                      label="Total Amount"
                      value={formatInr(reqDisplaySummary.totalAmount)}
                      icon={Coins}
                      tone="orange"
                    />
                    <ReportSummaryCard
                      label="Amount Received"
                      value={formatInr(reqDisplaySummary.amountReceived)}
                      icon={Banknote}
                      tone="emerald"
                    />
                    <ReportSummaryCard
                      label="Remaining Balance"
                      value={formatInr(reqDisplaySummary.remainingBalance)}
                      icon={CreditCard}
                      tone="violet"
                    />
                  </ReportSummaryGrid>
                )}
              </section>

              <section className={REPORT_TABLE_CARD}>
                <div className={REPORT_TABLE_TOOLBAR}>
                  <h2 className={REPORT_TITLE}>Payment Request</h2>
                  <div className={REPORT_TABLE_ACTIONS}>
                    <ReportExportButton size="sm" onClick={exportRequestCsv} loading={exporting} />
                  </div>
                </div>
                <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
                  <Table containerClassName={REPORT_TABLE_SCROLL}>
                    <TableHeader className={REPORT_THEAD}>
                        <TableRow className={REPORT_THEAD_ROW}>
                          <ReportTh>Bill No</ReportTh>
                          <ReportTh>Section</ReportTh>
                          <ReportTh>Reference ID</ReportTh>
                          <ReportTh>Appointment Type</ReportTh>
                          <ReportTh>IP/OP Number</ReportTh>
                          <ReportTh className="min-w-[100px]">Patient Name</ReportTh>
                          <ReportTh>Bill Date</ReportTh>
                          <ReportTh className="text-right">Sub Total</ReportTh>
                          <ReportTh className="text-right">Total Item</ReportTh>
                          <ReportTh className="text-right">Total Quantity</ReportTh>
                          <ReportTh className="text-right">Discount Amount</ReportTh>
                          <ReportTh className="text-right">Item Discount</ReportTh>
                          <ReportTh className="text-right">Add. Discount Amount</ReportTh>
                          <ReportTh className="text-right">Tax Amount</ReportTh>
                          <ReportTh className="text-right">Total Amount</ReportTh>
                          <ReportTh className="text-right">Amount Received</ReportTh>
                          <ReportTh className="text-right">Remaining Balance</ReportTh>
                          <ReportTh>Payment Status</ReportTh>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {activeLoading && !isGlobalSearchActive ? (
                          <ReportTableLoadingRow colSpan={18} />
                        ) : isGlobalSearching ? (
                          <ReportTableLoadingRow colSpan={18} label="Searching…" />
                        ) : reqPagedRows.length === 0 ? (
                          <ReportTableEmptyRow colSpan={18}>
                            {isGlobalSearchActive
                              ? 'No rows match this global search.'
                              : debouncedListSearch
                              ? 'No rows match this search. Try a different term.'
                              : 'No data.'}
                          </ReportTableEmptyRow>
                        ) : (
                          reqPagedRows.map((r) => (
                            <TableRow key={r.id} className={REPORT_ROW}>
                              <TableCell className={TC}>
                                <HighlightText text={r.billNo} highlight={searchHighlight} />
                              </TableCell>
                              <TableCell className={TC}>
                                <HighlightText text={formatPaymentSectionDisplay(r.section)} highlight={searchHighlight} />
                              </TableCell>
                              <TableCell className={TC}>
                                <HighlightText text={r.referenceId} highlight={searchHighlight} />
                              </TableCell>
                              <TableCell className={TC}>
                                <HighlightText text={r.appointmentType} highlight={searchHighlight} />
                              </TableCell>
                              <TableCell className={TC}>
                                <HighlightText text={r.ipOpNumber} highlight={searchHighlight} />
                              </TableCell>
                              <TableCell className={`${TC} max-w-[140px] truncate`}>
                                <TruncatedTooltip text={r.patientName} className="font-medium text-foreground">
                                  <HighlightText text={r.patientName} highlight={searchHighlight} />
                                </TruncatedTooltip>
                              </TableCell>
                              <TableCell className={TCM}>
                                <HighlightText text={r.billDate} highlight={searchHighlight} />
                              </TableCell>
                              <TableCell className={TCR}>
                                {formatInr(r.subTotal)}
                              </TableCell>
                              <TableCell className={TCR}>
                                {r.totalItem}
                              </TableCell>
                              <TableCell className={TCR}>
                                {fmtQty(r.totalQty)}
                              </TableCell>
                              <TableCell className={TCR}>
                                {formatInr(r.discountAmount)}
                              </TableCell>
                              <TableCell className={TCR}>
                                {formatInr(r.itemDiscount)}
                              </TableCell>
                              <TableCell className={TCR}>
                                {formatInr(r.addDiscountAmount)}
                              </TableCell>
                              <TableCell className={TCR}>
                                {formatInr(r.taxAmount)}
                              </TableCell>
                              <TableCell className={`${TCR} font-semibold`}>
                                {formatInr(r.totalAmount)}
                              </TableCell>
                              <TableCell className={TCR}>
                                {formatInr(r.amountReceived)}
                              </TableCell>
                              <TableCell className={TCR}>
                                {formatInr(r.remainingBalance)}
                              </TableCell>
                              <TableCell className={`${TC} ${reportPaymentStatusClass(r.paymentStatus)}`}>
                                <HighlightText text={r.paymentStatus} highlight={searchHighlight} />
                              </TableCell>
                            </TableRow>
                          ))
                        )}
                      </TableBody>
                    </Table>
                </div>
                <ReportPaginationFooter
                  from={fromRecord}
                  to={safeToRecord}
                  currentPage={currentPage}
                  totalPages={totalPages}
                  pageSize={pageSize}
                  onPageSizeChange={setPageSize}
                  onPageChange={goToPage}
                />
              </section>
            </>
          )}

          {activeTab === 'Payment Collection' && (
            <>
              <section className={REPORT_SUMMARY_SECTION}>
                <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
                  <h2 className={REPORT_TITLE}>Payment Summary</h2>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className={REPORT_NOTE_WARNING}>
                      <AlertTriangle aria-hidden />
                      <span>Total Amount excludes Advance Payments Received</span>
                    </p>
                    <p className={REPORT_NOTE_INFO}>
                      <Info aria-hidden />
                      <span>Payment method amounts include advance payments received.</span>
                    </p>
                  </div>
                </div>
                {activeLoading && !isGlobalSearchActive ? (
                  <ReportSummaryGrid columns={8} loading />
                ) : (
                  <ReportSummaryGrid columns={8}>
                    <ReportSummaryCard
                      label="Total Amount"
                      value={formatInr(colDisplaySummary.totalAmount)}
                      icon={Wallet}
                      tone="orange"
                    />
                    <ReportSummaryCard
                      label="By Cash"
                      value={formatInr(colDisplaySummary.byCash)}
                      icon={Banknote}
                      tone="emerald"
                    />
                    <ReportSummaryCard
                      label="By Card"
                      value={formatInr(colDisplaySummary.byCard)}
                      icon={CreditCard}
                      tone="sky"
                    />
                    <ReportSummaryCard
                      label="By UPI"
                      value={formatInr(colDisplaySummary.byUpi)}
                      icon={Smartphone}
                      tone="violet"
                    />
                    <ReportSummaryCard
                      label="By Insurance"
                      value={formatInr(colDisplaySummary.byInsurance)}
                      icon={Shield}
                      tone="amber"
                    />
                    <ReportSummaryCard
                      label="By Bank NEFT"
                      value={formatInr(colDisplaySummary.byBankNeft)}
                      icon={Building2}
                      tone="slate"
                    />
                    <ReportSummaryCard
                      label="By Advance"
                      value={formatInr(colDisplaySummary.byAdvance)}
                      icon={HandCoins}
                      tone="rose"
                    />
                    <ReportSummaryCard
                      label="Adj. from Advance"
                      value={formatInr(colDisplaySummary.byAdjustedFromAdvance)}
                      icon={PiggyBank}
                      tone="teal"
                    />
                  </ReportSummaryGrid>
                )}
              </section>

              <section className={REPORT_TABLE_CARD}>
                <div className={REPORT_TABLE_TOOLBAR}>
                  <h2 className={REPORT_TITLE}>Payment Collection</h2>
                  <div className={REPORT_TABLE_ACTIONS}>
                    <ReportExportButton size="sm" onClick={exportCollectionCsv} loading={exporting} />
                  </div>
                </div>
                <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
                  <Table containerClassName={REPORT_TABLE_SCROLL}>
                    <TableHeader className={REPORT_THEAD}>
                        <TableRow className={REPORT_THEAD_ROW}>
                          <ReportTh>Receipt No</ReportTh>
                          <ReportTh className="min-w-[140px]">Patient Name</ReportTh>
                          <ReportTh className="min-w-[140px]">Receipt Date</ReportTh>
                          <ReportTh>Section</ReportTh>
                          <ReportTh>Appointment Type</ReportTh>
                          <ReportTh>IP/OP Number</ReportTh>
                          <ReportTh>Bill No</ReportTh>
                          <ReportTh className="text-right">By Cash</ReportTh>
                          <ReportTh className="text-right">By Card</ReportTh>
                          <ReportTh className="text-right">By UPI</ReportTh>
                          <ReportTh className="text-right">By Bank</ReportTh>
                          <ReportTh className="text-right">By Insurance</ReportTh>
                          <ReportTh className="text-right">From Advance</ReportTh>
                          <ReportTh className="text-right">Total Amount</ReportTh>
                          <ReportTh className="min-w-[140px]">Received By</ReportTh>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {activeLoading && !isGlobalSearchActive ? (
                          <ReportTableLoadingRow colSpan={15} />
                        ) : isGlobalSearching ? (
                          <ReportTableLoadingRow colSpan={15} label="Searching…" />
                        ) : colPagedRows.length === 0 ? (
                          <ReportTableEmptyRow colSpan={15}>
                            {isGlobalSearchActive
                              ? 'No rows match this global search.'
                              : debouncedListSearch
                              ? 'No rows match this search. Try a different term.'
                              : 'No data.'}
                          </ReportTableEmptyRow>
                        ) : (
                          colPagedRows.map((r) => (
                            <TableRow key={r.id} className={REPORT_ROW}>
                              <TableCell className={TC}>
                                <HighlightText text={r.receiptNo} highlight={searchHighlight} />
                              </TableCell>
                              <TableCell className={`${TC} max-w-[140px] truncate`}>
                                <TruncatedTooltip text={r.patientName} className="font-medium text-foreground">
                                  <HighlightText text={r.patientName} highlight={searchHighlight} />
                                </TruncatedTooltip>
                              </TableCell>
                              <TableCell className={TCM}>
                                <HighlightText text={r.receiptDate} highlight={searchHighlight} />
                              </TableCell>
                              <TableCell className={TC}>
                                <HighlightText text={formatPaymentSectionDisplay(r.section)} highlight={searchHighlight} />
                              </TableCell>
                              <TableCell className={TC}>
                                <HighlightText text={r.appointmentType} highlight={searchHighlight} />
                              </TableCell>
                              <TableCell className={TC}>
                                <HighlightText text={r.ipOpNumber} highlight={searchHighlight} />
                              </TableCell>
                              <TableCell className={TC}>
                                <HighlightText text={r.billNo} highlight={searchHighlight} />
                              </TableCell>
                              <TableCell className={TCR}>
                                {formatInr(r.byCash)}
                              </TableCell>
                              <TableCell className={TCR}>
                                {formatInr(r.byCard)}
                              </TableCell>
                              <TableCell className={TCR}>
                                {formatInr(r.byUpi)}
                              </TableCell>
                              <TableCell className={TCR}>
                                {formatInr(r.byBank)}
                              </TableCell>
                              <TableCell className={TCR}>
                                {formatInr(r.byInsurance)}
                              </TableCell>
                              <TableCell className={TCR}>
                                {formatInr(r.fromAdvance)}
                              </TableCell>
                              <TableCell className={`${TCR} font-semibold`}>
                                {formatInr(r.totalAmount)}
                              </TableCell>
                              <TableCell className={`${TC} max-w-[180px] truncate`}>
                                <TruncatedTooltip text={r.receivedBy}>
                                  <HighlightText text={r.receivedBy} highlight={searchHighlight} />
                                </TruncatedTooltip>
                              </TableCell>
                            </TableRow>
                          ))
                        )}
                      </TableBody>
                    </Table>
                </div>
                <ReportPaginationFooter
                  from={fromRecord}
                  to={safeToRecord}
                  currentPage={currentPage}
                  totalPages={totalPages}
                  pageSize={pageSize}
                  onPageSizeChange={setPageSize}
                  onPageChange={goToPage}
                />
              </section>
            </>
          )}
        </div>
      </div>
    </MainLayout>
  );
};

export default PaymentReportPage;
