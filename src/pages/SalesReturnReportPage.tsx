import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  PackageOpen,
  Receipt,
  Coins,
  Banknote,
  FileText,
} from 'lucide-react';
import MainLayout from '@/components/layout/MainLayout';
import GradientHeader from '@/components/header/GradientHeader';
import { Table, TableBody, TableCell, TableHeader, TableRow } from '@/components/ui/table';
import { useToast } from '@/hooks/use-toast';
import { ScrollableTabBar } from '@/components/ui/ScrollableTabBar';
import { TruncatedTooltip } from '@/components/table/TruncatedTooltip';
import HighlightText from '@/components/ui/HighlightText';
import { formatInr } from '@/lib/salesReturnReportTypes';
import type {
  SalesReturnSummaryRow,
  SalesReturnSummary,
  SalesReturnDetailRow,
  SalesReturnDetailSummary,
} from '@/lib/salesReturnReportTypes';
import {
  fetchSalesReturnSummaryPage,
  fetchSalesReturnDetailPage,
  fetchSalesReturnInvoicePreview,
  toSalesReturnSummaryRow,
  toSalesReturnDetailRow,
  aggregateSummaryKpiFromRows,
  aggregateDetailKpiFromRows,
} from '@/lib/salesReturnReportWorkflow';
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
  REPORT_THEAD,
  REPORT_THEAD_ROW,
  REPORT_TITLE,
  type ReportPageSize,
} from '@/components/reports/reportStyles';
import { downloadCsvFile, fetchAllPaginatedReportRows, wrapThrowingPageFetch } from '@/lib/reportCsvExport';
import {
  PatientFilePreviewSheet,
  type PatientFilePreviewTarget,
} from '@/components/patient/PatientFilePreviewSheet';
import {
  useSalesReturnReportFilter,
  SALES_RETURN_REPORT_TABS,
  type SalesReturnReportTab,
} from '@/context/SalesReturnReportFilterContext';
import { useGlobalSearch } from '@/context/GlobalSearchContext';
import { extractGlobalSearchRawRows, matchesGlobalSearch } from '@/lib/globalSearchFilter';
import { cleanParsedArray, postToWorkflow } from '@/lib/api';
import {
  GLOBAL_SEARCH_SALES_RETURN_REPORT_WORKFLOW_ID,
  GLOBAL_SEARCH_SALES_RETURN_SUMMARY_ACTION,
  GLOBAL_SEARCH_SALES_RETURN_DETAILS_ACTION,
} from '@/config';

const SalesReturnReportPage = () => {
  const { toast } = useToast();
  const {
    activeTab,
    setActiveTab,
    currentPage,
    setCurrentPage,
    summaryFilters,
    detailFilters,
  } = useSalesReturnReportFilter();

  // ── Summary state ──
  const [summaryRows, setSummaryRows] = useState<SalesReturnSummaryRow[]>([]);
  const [summaryTotal, setSummaryTotal] = useState(0);
  const [summaryKpi, setSummaryKpi] = useState<SalesReturnSummary>({ totalItemsReturned: 0, totalSubtotal: 0, totalTax: 0, totalAmountRefunded: 0 });
  const [summaryLoading, setSummaryLoading] = useState(true);

  // ── Detail state ──
  const [detailRows, setDetailRows] = useState<SalesReturnDetailRow[]>([]);
  const [detailTotal, setDetailTotal] = useState(0);
  const [detailKpi, setDetailKpi] = useState<SalesReturnDetailSummary>({ totalItemsReturned: 0, totalSubtotal: 0, totalTax: 0, totalAmountRefunded: 0 });
  const [detailLoading, setDetailLoading] = useState(true);

  // ── Shared state ──
  const [debouncedListSearch] = useState('');
  const [salesReturnInvoicePreview, setSalesReturnInvoicePreview] = useState<PatientFilePreviewTarget | null>(null);
  const [pageSize, setPageSize] = useState<ReportPageSize>(100);

  // ── Global Search State ──
  const { query: globalSearchQuery } = useGlobalSearch();
  const isGlobalSearchActive = Boolean(globalSearchQuery.trim());
  const [sGlobalSearchResults, setSGlobalSearchResults] = useState<SalesReturnSummaryRow[] | null>(null);
  const [dGlobalSearchResults, setDGlobalSearchResults] = useState<SalesReturnDetailRow[] | null>(null);
  const [isGlobalSearching, setIsGlobalSearching] = useState(false);
  const globalSearchGenerationRef = useRef(0);
  const globalSearchAbortRef = useRef<AbortController | null>(null);

  useEffect(() => { setCurrentPage(1); }, [pageSize, setCurrentPage]);

  // ── Summary fetch ──
  useEffect(() => {
    if (activeTab !== 'Sales Return Summary') return;
    const ac = new AbortController();
    setSummaryLoading(true);
    void (async () => {
      try {
        const res = await fetchSalesReturnSummaryPage({ page: currentPage, pageSize, search: debouncedListSearch, advancedFilters: summaryFilters }, ac.signal);
        if (ac.signal.aborted) return;
        setSummaryRows(res.rows); setSummaryTotal(res.totalCount); setSummaryKpi(res.summary);
      } catch (e) {
        if (ac.signal.aborted || (e as Error).name === 'AbortError') return;
        toast({ title: 'Could not load sales return summary', variant: 'destructive' });
      } finally { if (!ac.signal.aborted) setSummaryLoading(false); }
    })();
    return () => ac.abort();
  }, [activeTab, currentPage, pageSize, debouncedListSearch, summaryFilters, toast]);

  // ── Detail fetch ──
  useEffect(() => {
    if (activeTab !== 'Sales Return Details') return;
    const ac = new AbortController();
    setDetailLoading(true);
    void (async () => {
      try {
        const res = await fetchSalesReturnDetailPage({ page: currentPage, pageSize, search: debouncedListSearch, advancedFilters: detailFilters }, ac.signal);
        if (ac.signal.aborted) return;
        setDetailRows(res.rows); setDetailTotal(res.totalCount); setDetailKpi(res.summary);
      } catch (e) {
        if (ac.signal.aborted || (e as Error).name === 'AbortError') return;
        toast({ title: 'Could not load sales return details', variant: 'destructive' });
      } finally { if (!ac.signal.aborted) setDetailLoading(false); }
    })();
    return () => ac.abort();
  }, [activeTab, currentPage, pageSize, debouncedListSearch, detailFilters, toast]);

  // ── Global search effect ──
  useEffect(() => {
    const query = globalSearchQuery.trim();
    if (!query) {
      globalSearchAbortRef.current?.abort();
      setIsGlobalSearching(false);
      setSGlobalSearchResults(null);
      setDGlobalSearchResults(null);
      return;
    }
    setCurrentPage(1);
    setIsGlobalSearching(true);
    setSGlobalSearchResults(null);
    setDGlobalSearchResults(null);
    const generation = ++globalSearchGenerationRef.current;

    const timer = window.setTimeout(async () => {
      globalSearchAbortRef.current?.abort();
      const controller = new AbortController();
      globalSearchAbortRef.current = controller;

      setIsGlobalSearching(true);
      try {
        const action =
          activeTab === 'Sales Return Summary'
            ? GLOBAL_SEARCH_SALES_RETURN_SUMMARY_ACTION
            : GLOBAL_SEARCH_SALES_RETURN_DETAILS_ACTION;

        // Pass payload to WF: wf-gssalesreturnreport
        const searchPayload = {
          action,
          searchParams: query,
        };

        const { data, error } = await postToWorkflow<any>(
          GLOBAL_SEARCH_SALES_RETURN_REPORT_WORKFLOW_ID,
          searchPayload,
          controller.signal,
        );

        if (generation !== globalSearchGenerationRef.current) return;

        if (error) {
          if (error !== 'Request cancelled') {
            console.error('Sales Return Report global search error:', error);
          }
          if (activeTab === 'Sales Return Summary') {
            const fallbackRows = summaryRows.filter((row) =>
              matchesGlobalSearch(query, [
                row.returnId,
                row.returnDate,
                row.patient,
                row.patientType,
                row.ipOpNumber,
                row.billNo,
                row.billDate,
                String(row.billAmount),
                String(row.returnItemCount),
                String(row.subtotal),
                String(row.discountAmount),
                String(row.taxAmount),
                String(row.totalAmount),
                row.refundMode,
                row.refundStatus,
                row.returnReason,
                row.invoiceRef,
                row.organizationGdid,
                row.returnBillFileId,
              ]),
            );
            setSGlobalSearchResults(fallbackRows);
          } else {
            const fallbackRows = detailRows.filter((row) =>
              matchesGlobalSearch(query, [
                row.returnId,
                row.returnDate,
                row.patient,
                row.patientType,
                row.ipOpNumber,
                row.billNo,
                row.billDate,
                row.product,
                row.manufacture,
                row.expiryDate,
                String(row.returnQty),
                String(row.mrpPerUnit),
                String(row.sRatePerUnit),
                String(row.subtotal),
                String(row.taxRate),
                String(row.totalTaxAmt),
                String(row.totalAmt),
                row.refundStatus,
                row.status,
                row.remarks,
                row.organizationId,
              ]),
            );
            setDGlobalSearchResults(fallbackRows);
          }
          return;
        }

        const rawRows = extractGlobalSearchRawRows(data);
        const cleaned = cleanParsedArray(rawRows);

        if (activeTab === 'Sales Return Summary') {
          let mapped = cleaned.map((r) => toSalesReturnSummaryRow(r as Record<string, unknown>));
          if (mapped.length === 0 && summaryRows.length > 0) {
            mapped = summaryRows.filter((row) =>
              matchesGlobalSearch(query, [
                row.returnId,
                row.returnDate,
                row.patient,
                row.patientType,
                row.ipOpNumber,
                row.billNo,
                row.billDate,
                String(row.billAmount),
                String(row.returnItemCount),
                String(row.subtotal),
                String(row.discountAmount),
                String(row.taxAmount),
                String(row.totalAmount),
                row.refundMode,
                row.refundStatus,
                row.returnReason,
                row.invoiceRef,
                row.organizationGdid,
                row.returnBillFileId,
              ]),
            );
          } else if (mapped.length > 0) {
            mapped = mapped.filter((row) =>
              matchesGlobalSearch(query, [
                row.returnId,
                row.returnDate,
                row.patient,
                row.patientType,
                row.ipOpNumber,
                row.billNo,
                row.billDate,
                String(row.billAmount),
                String(row.returnItemCount),
                String(row.subtotal),
                String(row.discountAmount),
                String(row.taxAmount),
                String(row.totalAmount),
                row.refundMode,
                row.refundStatus,
                row.returnReason,
                row.invoiceRef,
                row.organizationGdid,
                row.returnBillFileId,
              ]),
            );
          }
          setSGlobalSearchResults(mapped);
        } else {
          let mapped = cleaned.map((r) => toSalesReturnDetailRow(r as Record<string, unknown>));
          if (mapped.length === 0 && detailRows.length > 0) {
            mapped = detailRows.filter((row) =>
              matchesGlobalSearch(query, [
                row.returnId,
                row.returnDate,
                row.patient,
                row.patientType,
                row.ipOpNumber,
                row.billNo,
                row.billDate,
                row.product,
                row.manufacture,
                row.expiryDate,
                String(row.returnQty),
                String(row.mrpPerUnit),
                String(row.sRatePerUnit),
                String(row.subtotal),
                String(row.taxRate),
                String(row.totalTaxAmt),
                String(row.totalAmt),
                row.refundStatus,
                row.status,
                row.remarks,
                row.organizationId,
              ]),
            );
          } else if (mapped.length > 0) {
            mapped = mapped.filter((row) =>
              matchesGlobalSearch(query, [
                row.returnId,
                row.returnDate,
                row.patient,
                row.patientType,
                row.ipOpNumber,
                row.billNo,
                row.billDate,
                row.product,
                row.manufacture,
                row.expiryDate,
                String(row.returnQty),
                String(row.mrpPerUnit),
                String(row.sRatePerUnit),
                String(row.subtotal),
                String(row.taxRate),
                String(row.totalTaxAmt),
                String(row.totalAmt),
                row.refundStatus,
                row.status,
                row.remarks,
                row.organizationId,
              ]),
            );
          }
          setDGlobalSearchResults(mapped);
        }
      } catch {
        if (generation === globalSearchGenerationRef.current) {
          if (activeTab === 'Sales Return Summary') {
            const fallbackRows = summaryRows.filter((row) =>
              matchesGlobalSearch(query, [
                row.returnId,
                row.returnDate,
                row.patient,
                row.patientType,
                row.ipOpNumber,
                row.billNo,
                row.billDate,
                String(row.billAmount),
                String(row.returnItemCount),
                String(row.subtotal),
                String(row.discountAmount),
                String(row.taxAmount),
                String(row.totalAmount),
                row.refundMode,
                row.refundStatus,
                row.returnReason,
                row.invoiceRef,
                row.organizationGdid,
                row.returnBillFileId,
              ]),
            );
            setSGlobalSearchResults(fallbackRows);
          } else {
            const fallbackRows = detailRows.filter((row) =>
              matchesGlobalSearch(query, [
                row.returnId,
                row.returnDate,
                row.patient,
                row.patientType,
                row.ipOpNumber,
                row.billNo,
                row.billDate,
                row.product,
                row.manufacture,
                row.expiryDate,
                String(row.returnQty),
                String(row.mrpPerUnit),
                String(row.sRatePerUnit),
                String(row.subtotal),
                String(row.taxRate),
                String(row.totalTaxAmt),
                String(row.totalAmt),
                row.refundStatus,
                row.status,
                row.remarks,
                row.organizationId,
              ]),
            );
            setDGlobalSearchResults(fallbackRows);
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
  }, [globalSearchQuery, activeTab, summaryRows, detailRows, setCurrentPage]);

  // ── Derived display rows, totals, and KPIs ──
  const sDisplayRows = isGlobalSearchActive && sGlobalSearchResults ? sGlobalSearchResults : summaryRows;
  const sDisplayTotalCount = isGlobalSearchActive && sGlobalSearchResults ? sGlobalSearchResults.length : summaryTotal;
  const sPagedRows = isGlobalSearchActive && sGlobalSearchResults
    ? sGlobalSearchResults.slice((currentPage - 1) * pageSize, currentPage * pageSize)
    : sDisplayRows;
  const sDisplayKpi = isGlobalSearchActive && sGlobalSearchResults ? aggregateSummaryKpiFromRows(sGlobalSearchResults) : summaryKpi;

  const dDisplayRows = isGlobalSearchActive && dGlobalSearchResults ? dGlobalSearchResults : detailRows;
  const dDisplayTotalCount = isGlobalSearchActive && dGlobalSearchResults ? dGlobalSearchResults.length : detailTotal;
  const dPagedRows = isGlobalSearchActive && dGlobalSearchResults
    ? dGlobalSearchResults.slice((currentPage - 1) * pageSize, currentPage * pageSize)
    : dDisplayRows;
  const dDisplayKpi = isGlobalSearchActive && dGlobalSearchResults ? aggregateDetailKpiFromRows(dGlobalSearchResults) : detailKpi;

  const isSummary = activeTab === 'Sales Return Summary';
  const activeTotal = isSummary ? sDisplayTotalCount : dDisplayTotalCount;
  const activeLoading = isSummary ? (summaryLoading || (isGlobalSearchActive && isGlobalSearching)) : (detailLoading || (isGlobalSearchActive && isGlobalSearching));
  const totalPages = Math.max(1, Math.ceil(activeTotal / pageSize));
  const fromRecord = activeTotal === 0 ? 0 : (currentPage - 1) * pageSize + 1;
  const toRecord = Math.min(currentPage * pageSize, activeTotal);
  const goToPage = (p: number) => setCurrentPage(p);

  const searchHighlight = globalSearchQuery.trim() || undefined;

  const [exporting, setExporting] = useState(false);

  const exportSummaryCsv = useCallback(async () => {
    setExporting(true);
    try {
      if (isGlobalSearchActive && sGlobalSearchResults) {
        if (sGlobalSearchResults.length === 0) {
          toast({ title: 'Nothing to export', description: 'Adjust search or add data.' });
          return;
        }
        const h = ['Ret. ID','Ret. Date','Patient','Patient Type','IP/OP Number','Bill No.','Bill Date','Bill Amt.','Ret. Item Count','Subtotal','Dis. Amt.','Tax Amt.','Total Amt.','Refund Mode','Refund Status','Return Reason','Invoice','Organization GDID'];
        downloadCsvFile(
          'sales-return-summary.csv',
          h,
          sGlobalSearchResults.map((r) => [r.returnId,r.returnDate,r.patient,r.patientType,r.ipOpNumber,r.billNo,r.billDate,r.billAmount,r.returnItemCount,r.subtotal,r.discountAmount,r.taxAmount,r.totalAmount,r.refundMode,r.refundStatus,r.returnReason,r.invoiceRef,r.organizationGdid]),
        );
        toast({ title: 'Export started', description: `${sGlobalSearchResults.length} rows (search results)` });
        return;
      }
      const { rows: exportRows, error } = await fetchAllPaginatedReportRows(
        wrapThrowingPageFetch((page, pageSize, signal) =>
          fetchSalesReturnSummaryPage({ page, pageSize, search: debouncedListSearch, advancedFilters: summaryFilters }, signal).then((r) => ({
            rows: r.rows,
            totalCount: r.totalCount,
          })),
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
      const h = ['Ret. ID','Ret. Date','Patient','Patient Type','IP/OP Number','Bill No.','Bill Date','Bill Amt.','Ret. Item Count','Subtotal','Dis. Amt.','Tax Amt.','Total Amt.','Refund Mode','Refund Status','Return Reason','Invoice','Organization GDID'];
      downloadCsvFile(
        'sales-return-summary.csv',
        h,
        exportRows.map((r) => [r.returnId,r.returnDate,r.patient,r.patientType,r.ipOpNumber,r.billNo,r.billDate,r.billAmount,r.returnItemCount,r.subtotal,r.discountAmount,r.taxAmount,r.totalAmount,r.refundMode,r.refundStatus,r.returnReason,r.invoiceRef,r.organizationGdid]),
      );
      toast({ title: 'Export started', description: `${exportRows.length} rows (all filtered results)` });
    } finally {
      setExporting(false);
    }
  }, [isGlobalSearchActive, sGlobalSearchResults, debouncedListSearch, summaryFilters, toast]);

  const exportDetailCsv = useCallback(async () => {
    setExporting(true);
    try {
      if (isGlobalSearchActive && dGlobalSearchResults) {
        if (dGlobalSearchResults.length === 0) {
          toast({ title: 'Nothing to export', description: 'Adjust search or add data.' });
          return;
        }
        const h = ['Ret. ID','Ret. Date','Patient','Patient Type','IP/OP Num.','Bill No.','Bill Date','Product','Manufacture','Expiry','Ret. Qty.','MRP/Unit','S.Rate/Unit','Subtotal','Tax Rate','Total Tax Amt.','Total Amt.','Refund Status','Status','Remarks','OrganizationID'];
        downloadCsvFile(
          'sales-return-details.csv',
          h,
          dGlobalSearchResults.map((r) => [r.returnId,r.returnDate,r.patient,r.patientType,r.ipOpNumber,r.billNo,r.billDate,r.product,r.manufacture,r.expiryDate,r.returnQty,r.mrpPerUnit,r.sRatePerUnit,r.subtotal,r.taxRate,r.totalTaxAmt,r.totalAmt,r.refundStatus,r.status,r.remarks,r.organizationId]),
        );
        toast({ title: 'Export started', description: `${dGlobalSearchResults.length} rows (search results)` });
        return;
      }
      const { rows: exportRows, error } = await fetchAllPaginatedReportRows(
        wrapThrowingPageFetch((page, pageSize, signal) =>
          fetchSalesReturnDetailPage({ page, pageSize, search: debouncedListSearch, advancedFilters: detailFilters }, signal).then((r) => ({
            rows: r.rows,
            totalCount: r.totalCount,
          })),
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
      const h = ['Ret. ID','Ret. Date','Patient','Patient Type','IP/OP Num.','Bill No.','Bill Date','Product','Manufacture','Expiry','Ret. Qty.','MRP/Unit','S.Rate/Unit','Subtotal','Tax Rate','Total Tax Amt.','Total Amt.','Refund Status','Status','Remarks','OrganizationID'];
      downloadCsvFile(
        'sales-return-details.csv',
        h,
        exportRows.map((r) => [r.returnId,r.returnDate,r.patient,r.patientType,r.ipOpNumber,r.billNo,r.billDate,r.product,r.manufacture,r.expiryDate,r.returnQty,r.mrpPerUnit,r.sRatePerUnit,r.subtotal,r.taxRate,r.totalTaxAmt,r.totalAmt,r.refundStatus,r.status,r.remarks,r.organizationId]),
      );
      toast({ title: 'Export started', description: `${exportRows.length} rows (all filtered results)` });
    } finally {
      setExporting(false);
    }
  }, [isGlobalSearchActive, dGlobalSearchResults, debouncedListSearch, detailFilters, toast]);

  const handleTabChange = (newTab: string) => {
    setActiveTab(newTab as SalesReturnReportTab);
    setCurrentPage(1);
  };

  return (
    <MainLayout activeNavItem="reports-sales-return-report" showTopSearch>
      <div className={REPORT_PAGE}>
        <div className="shrink-0">
          <GradientHeader title="Sales Return Reports for" />
        </div>

        <ScrollableTabBar
          tabs={SALES_RETURN_REPORT_TABS}
          activeTab={activeTab}
          onTabChange={handleTabChange}
          ariaLabel="Sales return report type"
        />

        <div className={REPORT_BODY}>
          {/* ═══ SUMMARY TAB ═══ */}
          {isSummary && (<>
            <section className={REPORT_SUMMARY_SECTION}>
              <h2 className={REPORT_TITLE}>Sales Return Summary</h2>
              {activeLoading && !isGlobalSearchActive ? (
                <ReportSummaryGrid columns={4} loading />
              ) : (
                <ReportSummaryGrid columns={4}>
                  <ReportSummaryCard label="Total Items Returned" value={sDisplayKpi.totalItemsReturned} icon={PackageOpen} tone="emerald" />
                  <ReportSummaryCard label="Total Subtotal" value={formatInr(sDisplayKpi.totalSubtotal)} icon={Banknote} tone="sky" />
                  <ReportSummaryCard label="Total Tax" value={formatInr(sDisplayKpi.totalTax)} icon={Receipt} tone="rose" />
                  <ReportSummaryCard label="Total Amount Refunded" value={formatInr(sDisplayKpi.totalAmountRefunded)} icon={Coins} tone="amber" />
                </ReportSummaryGrid>
              )}
            </section>
            <section className="flex min-h-0 flex-1 flex-col">
              <div className={REPORT_TABLE_CARD}>
                <div className={REPORT_TABLE_TOOLBAR}>
                  <h2 className={REPORT_TITLE}>Sales Return Summary</h2>
                  <div className={REPORT_TABLE_ACTIONS}>
                    <ReportExportButton onClick={exportSummaryCsv} loading={exporting} size="sm" />
                  </div>
                </div>
                <Table containerClassName={REPORT_TABLE_SCROLL}><TableHeader className={REPORT_THEAD}><TableRow className={REPORT_THEAD_ROW}>
                  <ReportTh>Ret. ID</ReportTh><ReportTh className="min-w-[140px]">Ret. Date</ReportTh><ReportTh className="min-w-[120px]">Patient</ReportTh>
                  <ReportTh>Patient Type</ReportTh><ReportTh>IP/OP Number</ReportTh><ReportTh>Bill No.</ReportTh><ReportTh className="min-w-[140px]">Bill Date</ReportTh>
                  <ReportTh className="text-right">Bill Amt.</ReportTh><ReportTh className="text-right">Ret. Item Count</ReportTh><ReportTh className="text-right">Subtotal</ReportTh>
                  <ReportTh className="text-right">Dis. Amt.</ReportTh><ReportTh className="text-right">Tax Amt.</ReportTh><ReportTh className="text-right">Total Amt.</ReportTh>
                  <ReportTh>Refund Mode</ReportTh><ReportTh>Refund Status</ReportTh><ReportTh>Return Reason</ReportTh><ReportTh sortIcon={false} className="w-12 text-center">Invoice</ReportTh>
                </TableRow></TableHeader>
                <TableBody>
                  {activeLoading && !isGlobalSearchActive ? (
                    <ReportTableLoadingRow colSpan={17} />
                  ) : isGlobalSearching ? (
                    <ReportTableLoadingRow colSpan={17} label="Searching…" />
                  ) : sPagedRows.length === 0 ? (
                    <ReportTableEmptyRow colSpan={17}>
                      {isGlobalSearchActive ? 'No rows match this global search.' : debouncedListSearch ? 'No rows match this search.' : 'No data.'}
                    </ReportTableEmptyRow>
                  ) : (
                    sPagedRows.map((r) => (
                      <TableRow key={r.id} className={REPORT_ROW}>
                        <TableCell className={TC}>
                          <HighlightText text={r.returnId} highlight={searchHighlight} />
                        </TableCell>
                        <TableCell className={TCM}>
                          <HighlightText text={r.returnDate} highlight={searchHighlight} />
                        </TableCell>
                        <TableCell className={`${TC} max-w-[140px] truncate`}>
                          <TruncatedTooltip text={r.patient} className="font-medium text-foreground">
                            <HighlightText text={r.patient} highlight={searchHighlight} />
                          </TruncatedTooltip>
                        </TableCell>
                        <TableCell className={TC}>
                          <HighlightText text={r.patientType} highlight={searchHighlight} />
                        </TableCell>
                        <TableCell className={TC}>
                          <HighlightText text={r.ipOpNumber} highlight={searchHighlight} />
                        </TableCell>
                        <TableCell className={TC}>
                          <HighlightText text={r.billNo} highlight={searchHighlight} />
                        </TableCell>
                        <TableCell className={TCM}>
                          <HighlightText text={r.billDate} highlight={searchHighlight} />
                        </TableCell>
                        <TableCell className={TCR}>{r.billAmount}</TableCell>
                        <TableCell className={TCR}>{r.returnItemCount}</TableCell>
                        <TableCell className={TCR}>{r.subtotal}</TableCell>
                        <TableCell className={TCR}>{r.discountAmount}</TableCell>
                        <TableCell className={TCR}>{r.taxAmount}</TableCell>
                        <TableCell className={`${TCR} font-semibold`}>{r.totalAmount}</TableCell>
                        <TableCell className={TC}>
                          <HighlightText text={r.refundMode} highlight={searchHighlight} />
                        </TableCell>
                        <TableCell className={TC}>
                          <HighlightText text={r.refundStatus} highlight={searchHighlight} />
                        </TableCell>
                        <TableCell className={`${TC} max-w-[140px] truncate`}>
                          <TruncatedTooltip text={r.returnReason}>
                            <HighlightText text={r.returnReason} highlight={searchHighlight} />
                          </TruncatedTooltip>
                        </TableCell>
                        <TableCell className={REPORT_TC_ACTION}>
                          {r.returnBillFileId?.trim() ? (
                            <button
                              type="button"
                              className={REPORT_ROW_ACTION}
                              title="View invoice"
                              onClick={() =>
                                setSalesReturnInvoicePreview({
                                  fileId: r.returnBillFileId!.trim(),
                                  label: `Return Bill ${r.returnId}`,
                                })
                              }
                            >
                              <FileText className="h-3.5 w-3.5" />
                            </button>
                          ) : null}
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody></Table>
                <ReportPaginationFooter from={fromRecord} to={toRecord} currentPage={currentPage} totalPages={totalPages} pageSize={pageSize} onPageSizeChange={setPageSize} onPageChange={goToPage} />
              </div>
            </section>
          </>)}

          {/* ═══ DETAILS TAB ═══ */}
          {!isSummary && (<>
            <section className={REPORT_SUMMARY_SECTION}>
              <h2 className={REPORT_TITLE}>Sales Return Details</h2>
              {activeLoading && !isGlobalSearchActive ? (
                <ReportSummaryGrid columns={4} loading />
              ) : (
                <ReportSummaryGrid columns={4}>
                  <ReportSummaryCard label="Total Items Returned" value={dDisplayKpi.totalItemsReturned} icon={PackageOpen} tone="emerald" />
                  <ReportSummaryCard label="Total Subtotal" value={formatInr(dDisplayKpi.totalSubtotal)} icon={Banknote} tone="sky" />
                  <ReportSummaryCard label="Total Tax" value={formatInr(dDisplayKpi.totalTax)} icon={Receipt} tone="rose" />
                  <ReportSummaryCard label="Total Amount Refunded" value={formatInr(dDisplayKpi.totalAmountRefunded)} icon={Coins} tone="amber" />
                </ReportSummaryGrid>
              )}
            </section>
            <section className="flex min-h-0 flex-1 flex-col">
              <div className={REPORT_TABLE_CARD}>
                <div className={REPORT_TABLE_TOOLBAR}>
                  <h2 className={REPORT_TITLE}>Sales Return Details</h2>
                  <div className={REPORT_TABLE_ACTIONS}>
                    <ReportExportButton onClick={exportDetailCsv} loading={exporting} size="sm" />
                  </div>
                </div>
                <Table containerClassName={REPORT_TABLE_SCROLL}><TableHeader className={REPORT_THEAD}><TableRow className={REPORT_THEAD_ROW}>
                  <ReportTh>Ret. ID</ReportTh><ReportTh className="min-w-[140px]">Ret. Date</ReportTh><ReportTh className="min-w-[120px]">Patient</ReportTh>
                  <ReportTh>Patient Type</ReportTh><ReportTh>IP/OP Num.</ReportTh><ReportTh>Bill No.</ReportTh><ReportTh className="min-w-[140px]">Bill Date</ReportTh>
                  <ReportTh>Product</ReportTh><ReportTh>Manufacture</ReportTh><ReportTh>Expiry</ReportTh>
                  <ReportTh className="text-right">Ret. Qty.</ReportTh><ReportTh className="text-right">MRP/Unit</ReportTh><ReportTh className="text-right">S.Rate/Unit</ReportTh>
                  <ReportTh className="text-right">Subtotal</ReportTh><ReportTh className="text-right">Tax Rate</ReportTh><ReportTh className="text-right">Total Tax Amt.</ReportTh>
                  <ReportTh className="text-right">Total Amt.</ReportTh><ReportTh>Refund Status</ReportTh><ReportTh>Status</ReportTh><ReportTh>Remarks</ReportTh>
                </TableRow></TableHeader>
                <TableBody>
                  {activeLoading && !isGlobalSearchActive ? (
                    <ReportTableLoadingRow colSpan={20} />
                  ) : isGlobalSearching ? (
                    <ReportTableLoadingRow colSpan={20} label="Searching…" />
                  ) : dPagedRows.length === 0 ? (
                    <ReportTableEmptyRow colSpan={20}>
                      {isGlobalSearchActive ? 'No rows match this global search.' : debouncedListSearch ? 'No rows match this search.' : 'No data.'}
                    </ReportTableEmptyRow>
                  ) : (
                    dPagedRows.map((r) => (
                      <TableRow key={r.id} className={REPORT_ROW}>
                        <TableCell className={TC}>
                          <HighlightText text={r.returnId} highlight={searchHighlight} />
                        </TableCell>
                        <TableCell className={TCM}>
                          <HighlightText text={r.returnDate} highlight={searchHighlight} />
                        </TableCell>
                        <TableCell className={`${TC} max-w-[140px] truncate`}>
                          <TruncatedTooltip text={r.patient} className="font-medium text-foreground">
                            <HighlightText text={r.patient} highlight={searchHighlight} />
                          </TruncatedTooltip>
                        </TableCell>
                        <TableCell className={TC}>
                          <HighlightText text={r.patientType} highlight={searchHighlight} />
                        </TableCell>
                        <TableCell className={TC}>
                          <HighlightText text={r.ipOpNumber} highlight={searchHighlight} />
                        </TableCell>
                        <TableCell className={TC}>
                          <HighlightText text={r.billNo} highlight={searchHighlight} />
                        </TableCell>
                        <TableCell className={TCM}>
                          <HighlightText text={r.billDate} highlight={searchHighlight} />
                        </TableCell>
                        <TableCell className={`${TC} max-w-[160px] truncate`}>
                          <TruncatedTooltip text={r.product} className="font-medium text-foreground">
                            <HighlightText text={r.product} highlight={searchHighlight} />
                          </TruncatedTooltip>
                        </TableCell>
                        <TableCell className={`${TC} max-w-[140px] truncate`}>
                          <TruncatedTooltip text={r.manufacture}>
                            <HighlightText text={r.manufacture} highlight={searchHighlight} />
                          </TruncatedTooltip>
                        </TableCell>
                        <TableCell className={TCM}>
                          <HighlightText text={r.expiryDate} highlight={searchHighlight} />
                        </TableCell>
                        <TableCell className={TCR}>{r.returnQty}</TableCell>
                        <TableCell className={TCR}>{r.mrpPerUnit}</TableCell>
                        <TableCell className={TCR}>{r.sRatePerUnit}</TableCell>
                        <TableCell className={TCR}>{r.subtotal}</TableCell>
                        <TableCell className={TCR}>{r.taxRate}</TableCell>
                        <TableCell className={TCR}>{r.totalTaxAmt}</TableCell>
                        <TableCell className={`${TCR} font-semibold`}>{r.totalAmt}</TableCell>
                        <TableCell className={TC}>
                          <HighlightText text={r.refundStatus} highlight={searchHighlight} />
                        </TableCell>
                        <TableCell className={TC}>
                          <HighlightText text={r.status} highlight={searchHighlight} />
                        </TableCell>
                        <TableCell className={`${TC} max-w-[140px] truncate`}>
                          <TruncatedTooltip text={r.remarks}>
                            <HighlightText text={r.remarks} highlight={searchHighlight} />
                          </TruncatedTooltip>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody></Table>
                <ReportPaginationFooter from={fromRecord} to={toRecord} currentPage={currentPage} totalPages={totalPages} pageSize={pageSize} onPageSizeChange={setPageSize} onPageChange={goToPage} />
              </div>
            </section>
          </>)}
        </div>
      </div>
      <PatientFilePreviewSheet
        target={salesReturnInvoicePreview}
        onOpenChange={(open) => {
          if (!open) setSalesReturnInvoicePreview(null);
        }}
        fetchPreview={fetchSalesReturnInvoicePreview}
      />
    </MainLayout>
  );
};

export default SalesReturnReportPage;
