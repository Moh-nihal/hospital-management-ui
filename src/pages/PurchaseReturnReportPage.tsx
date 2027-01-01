import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Package,
  PackageOpen,
  Coins,
  Receipt,
  ReceiptText,
  FileText,
} from 'lucide-react';
import MainLayout from '@/components/layout/MainLayout';
import GradientHeader from '@/components/header/GradientHeader';
import { Table, TableBody, TableCell, TableHeader, TableRow } from '@/components/ui/table';
import SearchInput from '@/components/table/SearchInput';
import { useToast } from '@/hooks/use-toast';
import { ScrollableTabBar } from '@/components/ui/ScrollableTabBar';
import { TruncatedTooltip } from '@/components/table/TruncatedTooltip';
import HighlightText from '@/components/ui/HighlightText';
import { formatInr } from '@/lib/purchaseReturnReportMockData';
import type { 
  PurchaseReturnSummaryRow, PurchaseReturnSummaryKpi,
  PurchaseReturnDetailRow, PurchaseReturnDetailKpi
} from '@/lib/purchaseReturnReportMockData';
import {
  fetchPurchaseReturnSummaryPage,
  fetchPurchaseReturnDetailPage,
  fetchPurchaseReturnInvoicePreview,
  toPurchaseReturnSummaryRow,
  toPurchaseReturnDetailRow,
  aggSummaryKpi,
  aggDetailKpi,
} from '@/lib/purchaseReturnReportWorkflow';
import {
  PatientFilePreviewSheet,
  type PatientFilePreviewTarget,
} from '@/components/patient/PatientFilePreviewSheet';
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
  usePurchaseReturnReportFilter,
  type PurchaseReturnReportTab,
  PURCHASE_RETURN_REPORT_TABS,
} from '@/context/PurchaseReturnReportFilterContext';
import { useGlobalSearch } from '@/context/GlobalSearchContext';
import { extractGlobalSearchRawRows, matchesGlobalSearch } from '@/lib/globalSearchFilter';
import { cleanParsedArray, postToWorkflow } from '@/lib/api';
import {
  GLOBAL_SEARCH_PURCHASE_RETURN_REPORT_WORKFLOW_ID,
  GLOBAL_SEARCH_PURCHASE_RETURN_SUMMARY_ACTION,
  GLOBAL_SEARCH_PURCHASE_RETURN_DETAILS_ACTION,
} from '@/config';

const PurchaseReturnReportPage = () => {
  const { toast } = useToast();
  const {
    activeTab,
    setActiveTab,
    currentPage: page,
    setCurrentPage: setPage,
    summaryFilters: sFilters,
    detailFilters: dFilters,
  } = usePurchaseReturnReportFilter();

  const [purchaseReturnInvoicePreview, setPurchaseReturnInvoicePreview] = useState<PatientFilePreviewTarget | null>(null);
  
  // Summary State
  const [sRows, setSRows] = useState<PurchaseReturnSummaryRow[]>([]);
  const [sTotal, setSTotal] = useState(0);
  const [sKpi, setSKpi] = useState<PurchaseReturnSummaryKpi>({ totalReturnsProcessed: 0, totalItemsReturned: 0, totalAmountRefunded: 0 });
  const [sLoading, setSLoading] = useState(true);
  const [sSearch, setSSearch] = useState('');
  const [sDebounced, setSDebounced] = useState('');

  // Detail State
  const [dRows, setDRows] = useState<PurchaseReturnDetailRow[]>([]);
  const [dTotal, setDTotal] = useState(0);
  const [dKpi, setDKpi] = useState<PurchaseReturnDetailKpi>({ totalItemsReturned: 0, totalSubtotal: 0, totalTax: 0, totalAmountRefunded: 0 });
  const [dLoading, setDLoading] = useState(false);
  const [dSearch, setDSearch] = useState('');
  const [dDebounced, setDDebounced] = useState('');

  const [pageSize, setPageSize] = useState<ReportPageSize>(100);

  // -- Global Search State --
  const { query: globalSearchQuery } = useGlobalSearch();
  const isGlobalSearchActive = Boolean(globalSearchQuery.trim());
  const [sGlobalSearchResults, setSGlobalSearchResults] = useState<PurchaseReturnSummaryRow[] | null>(null);
  const [dGlobalSearchResults, setDGlobalSearchResults] = useState<PurchaseReturnDetailRow[] | null>(null);
  const [isGlobalSearching, setIsGlobalSearching] = useState(false);
  const globalSearchGenerationRef = useRef(0);
  const globalSearchAbortRef = useRef<AbortController | null>(null);

  // Reset page when pageSize changes
  useEffect(() => { setPage(1); }, [pageSize, setPage]);

  // Debounces
  useEffect(() => {
    const t = setTimeout(() => {
      setSDebounced(prev => {
        if (prev !== sSearch) setPage(1);
        return sSearch;
      });
    }, 300);
    return () => clearTimeout(t);
  }, [sSearch, setPage]);

  useEffect(() => {
    const t = setTimeout(() => {
      setDDebounced(prev => {
        if (prev !== dSearch) setPage(1);
        return dSearch;
      });
    }, 300);
    return () => clearTimeout(t);
  }, [dSearch, setPage]);

  // Fetch Summary
  useEffect(() => {
    if (activeTab !== 'Purchase Return Summary') return;
    const ac = new AbortController();
    setSLoading(true);
    void (async () => {
      try {
        const res = await fetchPurchaseReturnSummaryPage({ page, pageSize, search: sDebounced, advancedFilters: sFilters }, ac.signal);
        if (ac.signal.aborted) return;
        setSRows(res.rows); setSTotal(res.totalCount); setSKpi(res.summary);
      } catch (e) {
        if (ac.signal.aborted || (e as Error).name === 'AbortError') return;
        toast({ title: 'Could not load purchase return summary', variant: 'destructive' });
      } finally { if (!ac.signal.aborted) setSLoading(false); }
    })();
    return () => ac.abort();
  }, [activeTab, page, pageSize, sDebounced, sFilters, toast]);

  // Fetch Details
  useEffect(() => {
    if (activeTab !== 'Purchase Return Details') return;
    const ac = new AbortController();
    setDLoading(true);
    void (async () => {
      try {
        const res = await fetchPurchaseReturnDetailPage({ page, pageSize, search: dDebounced, advancedFilters: dFilters }, ac.signal);
        if (ac.signal.aborted) return;
        setDRows(res.rows); setDTotal(res.totalCount); setDKpi(res.summary);
      } catch (e) {
        if (ac.signal.aborted || (e as Error).name === 'AbortError') return;
        toast({ title: 'Could not load purchase return details', variant: 'destructive' });
      } finally { if (!ac.signal.aborted) setDLoading(false); }
    })();
    return () => ac.abort();
  }, [activeTab, page, pageSize, dDebounced, dFilters, toast]);

  // Global search effect
  useEffect(() => {
    const query = globalSearchQuery.trim();
    if (!query) {
      globalSearchAbortRef.current?.abort();
      setIsGlobalSearching(false);
      setSGlobalSearchResults(null);
      setDGlobalSearchResults(null);
      return;
    }
    setPage(1);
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
          activeTab === 'Purchase Return Summary'
            ? GLOBAL_SEARCH_PURCHASE_RETURN_SUMMARY_ACTION
            : GLOBAL_SEARCH_PURCHASE_RETURN_DETAILS_ACTION;

        const searchPayload = {
          action,
          searchParams: query,
        };

        const { data, error } = await postToWorkflow<any>(
          GLOBAL_SEARCH_PURCHASE_RETURN_REPORT_WORKFLOW_ID,
          searchPayload,
          controller.signal,
        );

        if (generation !== globalSearchGenerationRef.current) return;

        if (error) {
          if (error !== 'Request cancelled') {
            console.error('Purchase Return Report global search error:', error);
          }
          if (activeTab === 'Purchase Return Summary') {
            const fallbackRows = sRows.filter((row) =>
              matchesGlobalSearch(query, [
                row.returnId,
                row.returnDate,
                row.billNo,
                row.billDate,
                String(row.billAmount),
                row.vendor,
                String(row.returnItems),
                String(row.returnAmount),
                row.returnedBy,
                row.invoiceFileId,
              ]),
            );
            setSGlobalSearchResults(fallbackRows);
          } else {
            const fallbackRows = dRows.filter((row) =>
              matchesGlobalSearch(query, [
                row.returnId,
                row.returnDate,
                row.billNo,
                row.billDate,
                row.vendor,
                row.productName,
                row.manufacture,
                row.hsnCode,
                row.batchNo,
                row.expiry,
                String(row.billedRetQty),
                String(row.freeRetQty),
                String(row.mrpPerPack),
                String(row.saleRatePerPack),
                String(row.schDisAmt),
                String(row.discPercent),
                String(row.discAmt),
                String(row.taxRate),
                String(row.igstPercent),
                String(row.igstAmt),
                String(row.sgstPercent),
                String(row.sgstAmt),
                String(row.cgstPercent),
                String(row.cgstAmt),
                String(row.subtotal),
                String(row.totalTaxAmt),
                String(row.totalAmt),
                row.stockAdjusted,
                row.returnBy,
              ]),
            );
            setDGlobalSearchResults(fallbackRows);
          }
          return;
        }

        const rawRows = extractGlobalSearchRawRows(data);
        const cleaned = cleanParsedArray(rawRows);

        if (activeTab === 'Purchase Return Summary') {
          let mapped = cleaned.map((r) => toPurchaseReturnSummaryRow(r as Record<string, unknown>));
          if (mapped.length === 0 && sRows.length > 0) {
            mapped = sRows.filter((row) =>
              matchesGlobalSearch(query, [
                row.returnId,
                row.returnDate,
                row.billNo,
                row.billDate,
                String(row.billAmount),
                row.vendor,
                String(row.returnItems),
                String(row.returnAmount),
                row.returnedBy,
                row.invoiceFileId,
              ]),
            );
          } else if (mapped.length > 0) {
            mapped = mapped.filter((row) =>
              matchesGlobalSearch(query, [
                row.returnId,
                row.returnDate,
                row.billNo,
                row.billDate,
                String(row.billAmount),
                row.vendor,
                String(row.returnItems),
                String(row.returnAmount),
                row.returnedBy,
                row.invoiceFileId,
              ]),
            );
          }
          setSGlobalSearchResults(mapped);
        } else {
          let mapped = cleaned.map((r) => toPurchaseReturnDetailRow(r as Record<string, unknown>));
          if (mapped.length === 0 && dRows.length > 0) {
            mapped = dRows.filter((row) =>
              matchesGlobalSearch(query, [
                row.returnId,
                row.returnDate,
                row.billNo,
                row.billDate,
                row.vendor,
                row.productName,
                row.manufacture,
                row.hsnCode,
                row.batchNo,
                row.expiry,
                String(row.billedRetQty),
                String(row.freeRetQty),
                String(row.mrpPerPack),
                String(row.saleRatePerPack),
                String(row.schDisAmt),
                String(row.discPercent),
                String(row.discAmt),
                String(row.taxRate),
                String(row.igstPercent),
                String(row.igstAmt),
                String(row.sgstPercent),
                String(row.sgstAmt),
                String(row.cgstPercent),
                String(row.cgstAmt),
                String(row.subtotal),
                String(row.totalTaxAmt),
                String(row.totalAmt),
                row.stockAdjusted,
                row.returnBy,
              ]),
            );
          } else if (mapped.length > 0) {
            mapped = mapped.filter((row) =>
              matchesGlobalSearch(query, [
                row.returnId,
                row.returnDate,
                row.billNo,
                row.billDate,
                row.vendor,
                row.productName,
                row.manufacture,
                row.hsnCode,
                row.batchNo,
                row.expiry,
                String(row.billedRetQty),
                String(row.freeRetQty),
                String(row.mrpPerPack),
                String(row.saleRatePerPack),
                String(row.schDisAmt),
                String(row.discPercent),
                String(row.discAmt),
                String(row.taxRate),
                String(row.igstPercent),
                String(row.igstAmt),
                String(row.sgstPercent),
                String(row.sgstAmt),
                String(row.cgstPercent),
                String(row.cgstAmt),
                String(row.subtotal),
                String(row.totalTaxAmt),
                String(row.totalAmt),
                row.stockAdjusted,
                row.returnBy,
              ]),
            );
          }
          setDGlobalSearchResults(mapped);
        }
      } catch {
        if (generation === globalSearchGenerationRef.current) {
          if (activeTab === 'Purchase Return Summary') {
            const fallbackRows = sRows.filter((row) =>
              matchesGlobalSearch(query, [
                row.returnId,
                row.returnDate,
                row.billNo,
                row.billDate,
                String(row.billAmount),
                row.vendor,
                String(row.returnItems),
                String(row.returnAmount),
                row.returnedBy,
                row.invoiceFileId,
              ]),
            );
            setSGlobalSearchResults(fallbackRows);
          } else {
            const fallbackRows = dRows.filter((row) =>
              matchesGlobalSearch(query, [
                row.returnId,
                row.returnDate,
                row.billNo,
                row.billDate,
                row.vendor,
                row.productName,
                row.manufacture,
                row.hsnCode,
                row.batchNo,
                row.expiry,
                String(row.billedRetQty),
                String(row.freeRetQty),
                String(row.mrpPerPack),
                String(row.saleRatePerPack),
                String(row.schDisAmt),
                String(row.discPercent),
                String(row.discAmt),
                String(row.taxRate),
                String(row.igstPercent),
                String(row.igstAmt),
                String(row.sgstPercent),
                String(row.sgstAmt),
                String(row.cgstPercent),
                String(row.cgstAmt),
                String(row.subtotal),
                String(row.totalTaxAmt),
                String(row.totalAmt),
                row.stockAdjusted,
                row.returnBy,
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
  }, [globalSearchQuery, activeTab, sRows, dRows, setPage]);

  // Derived display rows and counts
  const sDisplayRows = isGlobalSearchActive && sGlobalSearchResults ? sGlobalSearchResults : sRows;
  const sDisplayTotalCount = isGlobalSearchActive && sGlobalSearchResults ? sGlobalSearchResults.length : sTotal;
  const sPagedRows = isGlobalSearchActive && sGlobalSearchResults
    ? sGlobalSearchResults.slice((page - 1) * pageSize, page * pageSize)
    : sDisplayRows;
  const sDisplayKpi = isGlobalSearchActive && sGlobalSearchResults ? aggSummaryKpi(sGlobalSearchResults) : sKpi;

  const dDisplayRows = isGlobalSearchActive && dGlobalSearchResults ? dGlobalSearchResults : dRows;
  const dDisplayTotalCount = isGlobalSearchActive && dGlobalSearchResults ? dGlobalSearchResults.length : dTotal;
  const dPagedRows = isGlobalSearchActive && dGlobalSearchResults
    ? dGlobalSearchResults.slice((page - 1) * pageSize, page * pageSize)
    : dDisplayRows;
  const dDisplayKpi = isGlobalSearchActive && dGlobalSearchResults ? aggDetailKpi(dGlobalSearchResults) : dKpi;

  const sTotalPages = Math.max(1, Math.ceil(sDisplayTotalCount / pageSize));
  const sFrom = sDisplayTotalCount === 0 ? 0 : (page - 1) * pageSize + 1;
  const sTo = Math.min(page * pageSize, sDisplayTotalCount);

  const dTotalPages = Math.max(1, Math.ceil(dDisplayTotalCount / pageSize));
  const dFrom = dDisplayTotalCount === 0 ? 0 : (page - 1) * pageSize + 1;
  const dTo = Math.min(page * pageSize, dDisplayTotalCount);

  const searchHighlight = globalSearchQuery.trim() || undefined;

  const [exporting, setExporting] = useState(false);

  const exportSummaryCsv = useCallback(async () => {
    setExporting(true);
    try {
      const { rows: exportRows, error } = await fetchAllPaginatedReportRows(
        wrapThrowingPageFetch((p, ps, signal) =>
          fetchPurchaseReturnSummaryPage(
            { page: p, pageSize: ps, search: sDebounced, advancedFilters: sFilters },
            signal,
          ),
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
      const header = [
        'Ret. ID', 'Ret. Date', 'Bill No', 'Bill Date', 'Bill Amount', 'Vendor',
        'Ret. Items', 'Ret. Amount', 'Returned By', 'Invoice ID',
      ];
      downloadCsvFile(
        'purchase-return-summary.csv',
        header,
        exportRows.map((r) => [
          r.returnId, r.returnDate, r.billNo, r.billDate, r.billAmount, r.vendor,
          r.returnItems, r.returnAmount, r.returnedBy, r.invoiceFileId,
        ]),
      );
      toast({ title: 'Export started', description: `${exportRows.length} rows (all filtered results)` });
    } finally {
      setExporting(false);
    }
  }, [sDebounced, sFilters, toast]);

  const exportDetailCsv = useCallback(async () => {
    setExporting(true);
    try {
      const { rows: exportRows, error } = await fetchAllPaginatedReportRows(
        wrapThrowingPageFetch((p, ps, signal) =>
          fetchPurchaseReturnDetailPage(
            { page: p, pageSize: ps, search: dDebounced, advancedFilters: dFilters },
            signal,
          ),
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
      const header = [
        'Ret. ID', 'Ret. Date', 'Bill No', 'Bill Date', 'Vendor', 'Product Name', 'Manufacture',
        'HSN Code', 'Batch No', 'Expiry', 'Billed Ret. Qty', 'Free Ret. Qty', 'MRP/Pack',
        'SaleRate/Pack', 'Sch. Dis. Amt', 'Disc. %', 'Disc. Amt', 'Tax Rate', 'IGST %', 'IGST Amt',
        'SGST %', 'SGST Amt', 'CGST %', 'CGST Amt', 'Subtotal', 'Total Tax Amt', 'Total Amt',
        'Stock Adjusted', 'Return By',
      ];
      downloadCsvFile(
        'purchase-return-details.csv',
        header,
        exportRows.map((r) => [
          r.returnId, r.returnDate, r.billNo, r.billDate, r.vendor, r.productName, r.manufacture,
          r.hsnCode, r.batchNo, r.expiry, r.billedRetQty, r.freeRetQty, r.mrpPerPack,
          r.saleRatePerPack, r.schDisAmt, r.discPercent, r.discAmt, r.taxRate, r.igstPercent,
          r.igstAmt, r.sgstPercent, r.sgstAmt, r.cgstPercent, r.cgstAmt, r.subtotal,
          r.totalTaxAmt, r.totalAmt, r.stockAdjusted, r.returnBy,
        ]),
      );
      toast({ title: 'Export started', description: `${exportRows.length} rows (all filtered results)` });
    } finally {
      setExporting(false);
    }
  }, [dDebounced, dFilters, toast]);

  const handleTabChange = (newTab: string) => {
    setActiveTab(newTab as PurchaseReturnReportTab);
    setPage(1);
  };

  return (
    <MainLayout activeNavItem="reports-purchase-return-report" showTopSearch>
      <div className={REPORT_PAGE}>
        <div className="shrink-0">
          <GradientHeader title="Purchase Return Reports for" />
        </div>

        <ScrollableTabBar
          tabs={PURCHASE_RETURN_REPORT_TABS}
          activeTab={activeTab}
          onTabChange={handleTabChange}
          ariaLabel="Purchase return report type"
        />

        <div className={REPORT_BODY}>
          {/* ─── Summary Tab ─── */}
          {activeTab === 'Purchase Return Summary' && (
            <>
              <section className={REPORT_SUMMARY_SECTION}>
                <h2 className={REPORT_TITLE}>Purchase Return Summary</h2>
                {sLoading && !isGlobalSearchActive ? (
                  <ReportSummaryGrid columns={3} loading />
                ) : (
                  <ReportSummaryGrid columns={3}>
                    <ReportSummaryCard
                      label="Total Returns processed"
                      value={sDisplayKpi.totalReturnsProcessed}
                      icon={Package}
                      tone="indigo"
                    />
                    <ReportSummaryCard
                      label="Total Items Returned"
                      value={sDisplayKpi.totalItemsReturned}
                      icon={PackageOpen}
                      tone="emerald"
                    />
                    <ReportSummaryCard
                      label="Total Amount Refunded"
                      value={formatInr(sDisplayKpi.totalAmountRefunded)}
                      icon={Coins}
                      tone="amber"
                    />
                  </ReportSummaryGrid>
                )}
              </section>
              <section className="flex min-h-0 flex-1 flex-col">
                <div className={REPORT_TABLE_CARD}>
                  <div className={REPORT_TABLE_TOOLBAR}>
                    <h2 className={REPORT_TITLE}>Purchase Return Summary List</h2>
                    <div className={REPORT_TABLE_ACTIONS}>
                      <ReportExportButton onClick={exportSummaryCsv} loading={exporting} size="sm" />
                      <SearchInput value={sSearch} onChange={setSSearch} placeholder="Vendor name" inputWidthClassName="w-full min-w-0 sm:w-[220px]" className="hidden" />
                    </div>
                  </div>
                  <Table containerClassName={REPORT_TABLE_SCROLL}>
                    <TableHeader className={REPORT_THEAD}>
                      <TableRow className={REPORT_THEAD_ROW}>
                        <ReportTh>Ret. ID</ReportTh>
                        <ReportTh className="min-w-[140px]">Ret. Date</ReportTh>
                        <ReportTh>Bill No</ReportTh>
                        <ReportTh className="min-w-[100px]">Bill Date</ReportTh>
                        <ReportTh className="text-right">Bill Amount</ReportTh>
                        <ReportTh className="min-w-[140px]">Vendor</ReportTh>
                        <ReportTh className="text-right">Ret. Items</ReportTh>
                        <ReportTh className="text-right">Ret. Amount</ReportTh>
                        <ReportTh>Returned By</ReportTh>
                        <ReportTh sortIcon={false} className="w-12 text-center">Invoice</ReportTh>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {sLoading || isGlobalSearching ? (
                        <ReportTableLoadingRow colSpan={10} />
                      ) : sPagedRows.length === 0 ? (
                        <ReportTableEmptyRow colSpan={10}>
                          {searchHighlight ? 'No rows match this search. Try a different term.' : sDebounced ? 'No rows match this search.' : 'No data.'}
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
                            <TableCell className={TC}>
                              <HighlightText text={r.billNo} highlight={searchHighlight} />
                            </TableCell>
                            <TableCell className={TCM}>
                              <HighlightText text={r.billDate} highlight={searchHighlight} />
                            </TableCell>
                            <TableCell className={TCR}>{r.billAmount}</TableCell>
                            <TableCell className={`${TC} max-w-[160px] truncate`}>
                              <TruncatedTooltip text={r.vendor} className="font-medium text-foreground">
                                <HighlightText text={r.vendor} highlight={searchHighlight} />
                              </TruncatedTooltip>
                            </TableCell>
                            <TableCell className={TCR}>{r.returnItems}</TableCell>
                            <TableCell className={`${TCR} font-semibold`}>{r.returnAmount}</TableCell>
                            <TableCell className={TC}>
                              <HighlightText text={r.returnedBy} highlight={searchHighlight} />
                            </TableCell>
                            <TableCell className={REPORT_TC_ACTION}>
                              {r.invoiceFileId ? (
                                <button
                                  type="button"
                                  className={REPORT_ROW_ACTION}
                                  title="View invoice"
                                  onClick={() => setPurchaseReturnInvoicePreview({
                                    label: `Invoice ${r.billNo}`,
                                    fileId: r.invoiceFileId,
                                  })}
                                >
                                  <FileText className="h-3.5 w-3.5" />
                                </button>
                              ) : null}
                            </TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                  <ReportPaginationFooter
                    from={sFrom}
                    to={sTo}
                    currentPage={page}
                    totalPages={sTotalPages}
                    pageSize={pageSize}
                    onPageSizeChange={setPageSize}
                    onPageChange={setPage}
                  />
                </div>
              </section>
            </>
          )}

          {/* ─── Details Tab ─── */}
          {activeTab === 'Purchase Return Details' && (
            <>
              <section className={REPORT_SUMMARY_SECTION}>
                <h2 className={REPORT_TITLE}>Purchase Return Details</h2>
                {dLoading && !isGlobalSearchActive ? (
                  <ReportSummaryGrid columns={4} loading />
                ) : (
                  <ReportSummaryGrid columns={4}>
                    <ReportSummaryCard
                      label="Total Items Returned"
                      value={dDisplayKpi.totalItemsReturned}
                      icon={PackageOpen}
                      tone="emerald"
                    />
                    <ReportSummaryCard
                      label="Total Subtotal"
                      value={formatInr(dDisplayKpi.totalSubtotal)}
                      icon={ReceiptText}
                      tone="sky"
                    />
                    <ReportSummaryCard
                      label="Total Tax"
                      value={formatInr(dDisplayKpi.totalTax)}
                      icon={Receipt}
                      tone="rose"
                    />
                    <ReportSummaryCard
                      label="Total Amount Refunded"
                      value={formatInr(dDisplayKpi.totalAmountRefunded)}
                      icon={Coins}
                      tone="amber"
                    />
                  </ReportSummaryGrid>
                )}
              </section>
              <section className="flex min-h-0 flex-1 flex-col">
                <div className={REPORT_TABLE_CARD}>
                  <div className={REPORT_TABLE_TOOLBAR}>
                    <h2 className={REPORT_TITLE}>Purchase Return Details List</h2>
                    <div className={REPORT_TABLE_ACTIONS}>
                      <ReportExportButton onClick={exportDetailCsv} loading={exporting} size="sm" />
                      <SearchInput value={dSearch} onChange={setDSearch} placeholder="Vendor name" inputWidthClassName="w-full min-w-0 sm:w-[220px]" className="hidden" />
                    </div>
                  </div>
                  <Table containerClassName={REPORT_TABLE_SCROLL}>
                    <TableHeader className={REPORT_THEAD}>
                      <TableRow className={REPORT_THEAD_ROW}>
                        <ReportTh>Ret. ID</ReportTh>
                        <ReportTh className="min-w-[140px]">Ret. Date</ReportTh>
                        <ReportTh>Bill No</ReportTh>
                        <ReportTh className="min-w-[100px]">Bill Date</ReportTh>
                        <ReportTh className="min-w-[140px]">Vendor</ReportTh>
                        <ReportTh className="min-w-[140px]">Product Name</ReportTh>
                        <ReportTh>Manufacture</ReportTh>
                        <ReportTh>HSN Code</ReportTh>
                        <ReportTh>Batch No</ReportTh>
                        <ReportTh>Expiry</ReportTh>
                        <ReportTh className="text-right">Billed Ret. Qty</ReportTh>
                        <ReportTh className="text-right">Free Ret. Qty</ReportTh>
                        <ReportTh className="text-right">MRP/Pack</ReportTh>
                        <ReportTh className="text-right">SaleRate/Pack</ReportTh>
                        <ReportTh className="text-right">Sch. Dis. Amt</ReportTh>
                        <ReportTh className="text-right">Disc. %</ReportTh>
                        <ReportTh className="text-right">Disc. Amt</ReportTh>
                        <ReportTh className="text-right">Tax Rate</ReportTh>
                        <ReportTh className="text-right">IGST %</ReportTh>
                        <ReportTh className="text-right">IGST Amt</ReportTh>
                        <ReportTh className="text-right">SGST %</ReportTh>
                        <ReportTh className="text-right">SGST Amt</ReportTh>
                        <ReportTh className="text-right">CGST %</ReportTh>
                        <ReportTh className="text-right">CGST Amt</ReportTh>
                        <ReportTh className="text-right">Subtotal</ReportTh>
                        <ReportTh className="text-right">Total Tax Amt</ReportTh>
                        <ReportTh className="text-right">Total Amt</ReportTh>
                        <ReportTh>Stock Adjusted</ReportTh>
                        <ReportTh>Return By</ReportTh>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {dLoading || isGlobalSearching ? (
                        <ReportTableLoadingRow colSpan={29} />
                      ) : dPagedRows.length === 0 ? (
                        <ReportTableEmptyRow colSpan={29}>
                          {searchHighlight ? 'No rows match this search. Try a different term.' : dDebounced ? 'No rows match this search.' : 'No data.'}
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
                            <TableCell className={TC}>
                              <HighlightText text={r.billNo} highlight={searchHighlight} />
                            </TableCell>
                            <TableCell className={TCM}>
                              <HighlightText text={r.billDate} highlight={searchHighlight} />
                            </TableCell>
                            <TableCell className={`${TC} max-w-[160px] truncate`}>
                              <TruncatedTooltip text={r.vendor}>
                                <HighlightText text={r.vendor} highlight={searchHighlight} />
                              </TruncatedTooltip>
                            </TableCell>
                            <TableCell className={`${TC} max-w-[160px] truncate`}>
                              <TruncatedTooltip text={r.productName} className="font-medium text-foreground">
                                <HighlightText text={r.productName} highlight={searchHighlight} />
                              </TruncatedTooltip>
                            </TableCell>
                            <TableCell className={`${TC} max-w-[140px] truncate`}>
                              <TruncatedTooltip text={r.manufacture}>
                                <HighlightText text={r.manufacture} highlight={searchHighlight} />
                              </TruncatedTooltip>
                            </TableCell>
                            <TableCell className={TC}>
                              <HighlightText text={r.hsnCode} highlight={searchHighlight} />
                            </TableCell>
                            <TableCell className={TC}>
                              <HighlightText text={r.batchNo} highlight={searchHighlight} />
                            </TableCell>
                            <TableCell className={TCM}>
                              {r.expiry}
                            </TableCell>
                            <TableCell className={TCR}>{r.billedRetQty}</TableCell>
                            <TableCell className={TCR}>{r.freeRetQty}</TableCell>
                            <TableCell className={TCR}>{r.mrpPerPack}</TableCell>
                            <TableCell className={TCR}>{r.saleRatePerPack}</TableCell>
                            <TableCell className={TCR}>{r.schDisAmt}</TableCell>
                            <TableCell className={TCR}>{r.discPercent}</TableCell>
                            <TableCell className={TCR}>{r.discAmt}</TableCell>
                            <TableCell className={TCR}>{r.taxRate}</TableCell>
                            <TableCell className={TCR}>{r.igstPercent}</TableCell>
                            <TableCell className={TCR}>{r.igstAmt}</TableCell>
                            <TableCell className={TCR}>{r.sgstPercent}</TableCell>
                            <TableCell className={TCR}>{r.sgstAmt}</TableCell>
                            <TableCell className={TCR}>{r.cgstPercent}</TableCell>
                            <TableCell className={TCR}>{r.cgstAmt}</TableCell>
                            <TableCell className={TCR}>{r.subtotal}</TableCell>
                            <TableCell className={TCR}>{r.totalTaxAmt}</TableCell>
                            <TableCell className={`${TCR} font-semibold`}>{r.totalAmt}</TableCell>
                            <TableCell className={TC}>{r.stockAdjusted}</TableCell>
                            <TableCell className={TC}>
                              <HighlightText text={r.returnBy} highlight={searchHighlight} />
                            </TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                  <ReportPaginationFooter
                    from={dFrom}
                    to={dTo}
                    currentPage={page}
                    totalPages={dTotalPages}
                    pageSize={pageSize}
                    onPageSizeChange={setPageSize}
                    onPageChange={setPage}
                  />
                </div>
              </section>
            </>
          )}
        </div>
      </div>
      <PatientFilePreviewSheet
        target={purchaseReturnInvoicePreview}
        onOpenChange={(open) => {
          if (!open) setPurchaseReturnInvoicePreview(null);
        }}
        fetchPreview={fetchPurchaseReturnInvoicePreview}
      />
    </MainLayout>
  );
};

export default PurchaseReturnReportPage;
