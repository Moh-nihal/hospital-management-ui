import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FileText, Package, PackageOpen, Coins, Landmark } from 'lucide-react';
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
import MainLayout from '@/components/layout/MainLayout';
import GradientHeader from '@/components/header/GradientHeader';
import { Table, TableBody, TableCell, TableHeader, TableRow } from '@/components/ui/table';
import SearchInput from '@/components/table/SearchInput';
import { useToast } from '@/hooks/use-toast';
import { ScrollableTabBar } from '@/components/ui/ScrollableTabBar';
import { TruncatedTooltip } from '@/components/table/TruncatedTooltip';
import HighlightText from '@/components/ui/HighlightText';
import { formatInr } from '@/lib/purchaseReportMockData';
import type { PurchaseSummaryRow, PurchaseSummaryKpi, PurchaseDetailRow } from '@/lib/purchaseReportMockData';
import {
  fetchPurchaseSummaryPage,
  fetchPurchaseInvoicePreview,
  fetchPurchaseDetailPage,
  toPurchaseSummaryRow,
  toPurchaseDetailRow,
  aggSumKpi,
} from '@/lib/purchaseReportWorkflow';
import {
  PatientFilePreviewSheet,
  type PatientFilePreviewTarget,
} from '@/components/patient/PatientFilePreviewSheet';

import {
  usePurchaseReportFilter,
  type PurchaseReportTab,
  PURCHASE_REPORT_TABS,
} from '@/context/PurchaseReportFilterContext';
import { useGlobalSearch } from '@/context/GlobalSearchContext';
import { extractGlobalSearchRawRows, matchesGlobalSearch } from '@/lib/globalSearchFilter';
import { cleanParsedArray, postToWorkflow } from '@/lib/api';
import {
  GLOBAL_SEARCH_PURCHASE_REPORT_WORKFLOW_ID,
  GLOBAL_SEARCH_PURCHASE_SUMMARY_REPORT_ACTION,
  GLOBAL_SEARCH_PURCHASE_DETAILS_REPORT_ACTION,
} from '@/config';

const PurchaseReportPage = () => {
  const { toast } = useToast();
  const {
    activeTab: tab,
    setActiveTab: setTab,
    currentPage: page,
    setCurrentPage: setPage,
    summaryFilters: sFilters,
    detailFilters: dFilters,
  } = usePurchaseReportFilter();

  // Summary state
  const [sRows, setSRows] = useState<PurchaseSummaryRow[]>([]);
  const [sTotal, setSTotal] = useState(0);
  const [sKpi, setSKpi] = useState<PurchaseSummaryKpi>({ totalPurchase: 0, totalItems: 0, totalRoundAmount: 0, totalBillAmount: 0 });
  const [sLoad, setSLoad] = useState(true);
  const [sSrch, setSSrch] = useState('');
  const [sDb, setSDb] = useState('');
  const [purchaseInvoicePreview, setPurchaseInvoicePreview] = useState<PatientFilePreviewTarget | null>(null);

  // Detail state
  const [dRows, setDRows] = useState<PurchaseDetailRow[]>([]);
  const [dTotal, setDTotal] = useState(0);
  const [dLoad, setDLoad] = useState(false);
  const [dSrch, setDSrch] = useState('');
  const [dDb, setDDb] = useState('');
  const [pageSize, setPageSize] = useState<ReportPageSize>(100);

  // -- Global Search State --
  const { query: globalSearchQuery } = useGlobalSearch();
  const isGlobalSearchActive = Boolean(globalSearchQuery.trim());
  const [sGlobalSearchResults, setSGlobalSearchResults] = useState<PurchaseSummaryRow[] | null>(null);
  const [dGlobalSearchResults, setDGlobalSearchResults] = useState<PurchaseDetailRow[] | null>(null);
  const [isGlobalSearching, setIsGlobalSearching] = useState(false);
  const globalSearchGenerationRef = useRef(0);
  const globalSearchAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const t = setTimeout(() => {
      setSDb((prev) => {
        if (prev !== sSrch) setPage(1);
        return sSrch;
      });
    }, 300);
    return () => clearTimeout(t);
  }, [sSrch, setPage]);

  useEffect(() => {
    const t = setTimeout(() => {
      setDDb((prev) => {
        if (prev !== dSrch) setPage(1);
        return dSrch;
      });
    }, 300);
    return () => clearTimeout(t);
  }, [dSrch, setPage]);

  // Fetch summary
  useEffect(() => {
    if (tab !== 'Purchase Summary Report') return;
    const ac = new AbortController();
    setSLoad(true);
    (async () => {
      try {
        const r = await fetchPurchaseSummaryPage(
          { page, pageSize, search: sDb, advancedFilters: sFilters },
          ac.signal,
        );
        if (ac.signal.aborted) return;
        setSRows(r.rows);
        setSTotal(r.totalCount);
        setSKpi(r.summary);
      } catch (e) {
        if (ac.signal.aborted || (e as Error).name === 'AbortError') return;
        toast({ title: 'Could not load purchase summary', variant: 'destructive' });
      } finally {
        if (!ac.signal.aborted) setSLoad(false);
      }
    })();
    return () => ac.abort();
  }, [tab, page, pageSize, sDb, sFilters, toast]);

  // Fetch detail
  useEffect(() => {
    if (tab !== 'Purchase Details Report') return;
    const ac = new AbortController();
    setDLoad(true);
    (async () => {
      try {
        const r = await fetchPurchaseDetailPage(
          { page, pageSize, search: dDb, advancedFilters: dFilters },
          ac.signal,
        );
        if (ac.signal.aborted) return;
        setDRows(r.rows);
        setDTotal(r.totalCount);
      } catch (e) {
        if (ac.signal.aborted || (e as Error).name === 'AbortError') return;
        toast({ title: 'Could not load purchase details', variant: 'destructive' });
      } finally {
        if (!ac.signal.aborted) setDLoad(false);
      }
    })();
    return () => ac.abort();
  }, [tab, page, pageSize, dDb, dFilters, toast]);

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
          tab === 'Purchase Summary Report'
            ? GLOBAL_SEARCH_PURCHASE_SUMMARY_REPORT_ACTION
            : GLOBAL_SEARCH_PURCHASE_DETAILS_REPORT_ACTION;

        // Pass payload to WF: wf-gspurchasereport
        // Only pass payload: action and searchParams
        const searchPayload = {
          action,
          searchParams: query,
        };

        const { data, error } = await postToWorkflow<any>(
          GLOBAL_SEARCH_PURCHASE_REPORT_WORKFLOW_ID,
          searchPayload,
          controller.signal,
        );

        if (generation !== globalSearchGenerationRef.current) return;

        if (error) {
          if (error !== 'Request cancelled') {
            console.error('Purchase Report global search error:', error);
          }
          if (tab === 'Purchase Summary Report') {
            const fallbackRows = sRows.filter((row) =>
              matchesGlobalSearch(query, [
                row.grnNo,
                row.grnDate,
                row.vendor,
                row.billNo,
                row.billDate,
                String(row.totalItems),
                String(row.billRoundAmount),
                String(row.billAmount),
                row.createdBy,
                row.invoiceFileId,
              ]),
            );
            setSGlobalSearchResults(fallbackRows);
          } else {
            const fallbackRows = dRows.filter((row) =>
              matchesGlobalSearch(query, [
                row.grnId,
                row.vendor,
                row.billNumber,
                row.product,
                row.manufacture,
                row.hsnCode,
                row.batch,
                row.expiry,
                String(row.unitsPack),
                String(row.mrpPack),
                String(row.mrpUnit),
                String(row.billedQty),
                String(row.freeQty),
                String(row.totalPackQty),
                String(row.schDisc),
                String(row.totalAmt),
                String(row.discPercent),
                String(row.discAmt),
                String(row.taxableValue),
                String(row.igstPercent),
                String(row.igstAmt),
                String(row.sgstPercent),
                String(row.sgstAmt),
                String(row.cgstPercent),
                String(row.cgstAmt),
                String(row.totalTaxPercent),
                String(row.totalTaxAmt),
                String(row.netAmt),
                row.refOrdNum,
                String(row.totalUnitQtyRecvd),
                String(row.costPack),
                String(row.costUnit),
                row.expiryFullDate,
              ]),
            );
            setDGlobalSearchResults(fallbackRows);
          }
          return;
        }

        const rawRows = extractGlobalSearchRawRows(data);
        const cleaned = cleanParsedArray(rawRows);

        if (tab === 'Purchase Summary Report') {
          let mapped = cleaned.map((r) => toPurchaseSummaryRow(r as Record<string, unknown>));
          if (mapped.length === 0 && sRows.length > 0) {
            mapped = sRows.filter((row) =>
              matchesGlobalSearch(query, [
                row.grnNo,
                row.grnDate,
                row.vendor,
                row.billNo,
                row.billDate,
                String(row.totalItems),
                String(row.billRoundAmount),
                String(row.billAmount),
                row.createdBy,
                row.invoiceFileId,
              ]),
            );
          } else if (mapped.length > 0) {
            mapped = mapped.filter((row) =>
              matchesGlobalSearch(query, [
                row.grnNo,
                row.grnDate,
                row.vendor,
                row.billNo,
                row.billDate,
                String(row.totalItems),
                String(row.billRoundAmount),
                String(row.billAmount),
                row.createdBy,
                row.invoiceFileId,
              ]),
            );
          }
          setSGlobalSearchResults(mapped);
        } else {
          let mapped = cleaned.map((r) => toPurchaseDetailRow(r as Record<string, unknown>));
          if (mapped.length === 0 && dRows.length > 0) {
            mapped = dRows.filter((row) =>
              matchesGlobalSearch(query, [
                row.grnId,
                row.vendor,
                row.billNumber,
                row.product,
                row.manufacture,
                row.hsnCode,
                row.batch,
                row.expiry,
                String(row.unitsPack),
                String(row.mrpPack),
                String(row.mrpUnit),
                String(row.billedQty),
                String(row.freeQty),
                String(row.totalPackQty),
                String(row.schDisc),
                String(row.totalAmt),
                String(row.discPercent),
                String(row.discAmt),
                String(row.taxableValue),
                String(row.igstPercent),
                String(row.igstAmt),
                String(row.sgstPercent),
                String(row.sgstAmt),
                String(row.cgstPercent),
                String(row.cgstAmt),
                String(row.totalTaxPercent),
                String(row.totalTaxAmt),
                String(row.netAmt),
                row.refOrdNum,
                String(row.totalUnitQtyRecvd),
                String(row.costPack),
                String(row.costUnit),
                row.expiryFullDate,
              ]),
            );
          } else if (mapped.length > 0) {
            mapped = mapped.filter((row) =>
              matchesGlobalSearch(query, [
                row.grnId,
                row.vendor,
                row.billNumber,
                row.product,
                row.manufacture,
                row.hsnCode,
                row.batch,
                row.expiry,
                String(row.unitsPack),
                String(row.mrpPack),
                String(row.mrpUnit),
                String(row.billedQty),
                String(row.freeQty),
                String(row.totalPackQty),
                String(row.schDisc),
                String(row.totalAmt),
                String(row.discPercent),
                String(row.discAmt),
                String(row.taxableValue),
                String(row.igstPercent),
                String(row.igstAmt),
                String(row.sgstPercent),
                String(row.sgstAmt),
                String(row.cgstPercent),
                String(row.cgstAmt),
                String(row.totalTaxPercent),
                String(row.totalTaxAmt),
                String(row.netAmt),
                row.refOrdNum,
                String(row.totalUnitQtyRecvd),
                String(row.costPack),
                String(row.costUnit),
                row.expiryFullDate,
              ]),
            );
          }
          setDGlobalSearchResults(mapped);
        }
      } catch {
        if (generation === globalSearchGenerationRef.current) {
          if (tab === 'Purchase Summary Report') {
            const fallbackRows = sRows.filter((row) =>
              matchesGlobalSearch(query, [
                row.grnNo,
                row.grnDate,
                row.vendor,
                row.billNo,
                row.billDate,
                String(row.totalItems),
                String(row.billRoundAmount),
                String(row.billAmount),
                row.createdBy,
                row.invoiceFileId,
              ]),
            );
            setSGlobalSearchResults(fallbackRows);
          } else {
            const fallbackRows = dRows.filter((row) =>
              matchesGlobalSearch(query, [
                row.grnId,
                row.vendor,
                row.billNumber,
                row.product,
                row.manufacture,
                row.hsnCode,
                row.batch,
                row.expiry,
                String(row.unitsPack),
                String(row.mrpPack),
                String(row.mrpUnit),
                String(row.billedQty),
                String(row.freeQty),
                String(row.totalPackQty),
                String(row.schDisc),
                String(row.totalAmt),
                String(row.discPercent),
                String(row.discAmt),
                String(row.taxableValue),
                String(row.igstPercent),
                String(row.igstAmt),
                String(row.sgstPercent),
                String(row.sgstAmt),
                String(row.cgstPercent),
                String(row.cgstAmt),
                String(row.totalTaxPercent),
                String(row.totalTaxAmt),
                String(row.netAmt),
                row.refOrdNum,
                String(row.totalUnitQtyRecvd),
                String(row.costPack),
                String(row.costUnit),
                row.expiryFullDate,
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
  }, [globalSearchQuery, tab, sRows, dRows, setPage]);

  // Derived display rows and counts
  const sDisplayRows = isGlobalSearchActive && sGlobalSearchResults ? sGlobalSearchResults : sRows;
  const sDisplayTotalCount = isGlobalSearchActive && sGlobalSearchResults ? sGlobalSearchResults.length : sTotal;
  const sPagedRows = isGlobalSearchActive && sGlobalSearchResults
    ? sGlobalSearchResults.slice((page - 1) * pageSize, page * pageSize)
    : sDisplayRows;
  const sDisplayKpi = isGlobalSearchActive && sGlobalSearchResults ? aggSumKpi(sGlobalSearchResults) : sKpi;

  const dDisplayRows = isGlobalSearchActive && dGlobalSearchResults ? dGlobalSearchResults : dRows;
  const dDisplayTotalCount = isGlobalSearchActive && dGlobalSearchResults ? dGlobalSearchResults.length : dTotal;
  const dPagedRows = isGlobalSearchActive && dGlobalSearchResults
    ? dGlobalSearchResults.slice((page - 1) * pageSize, page * pageSize)
    : dDisplayRows;

  const sTp = Math.max(1, Math.ceil(sDisplayTotalCount / pageSize));
  const sFr = sDisplayTotalCount === 0 ? 0 : (page - 1) * pageSize + 1;
  const sTo = Math.min(page * pageSize, sDisplayTotalCount);

  const dTp = Math.max(1, Math.ceil(dDisplayTotalCount / pageSize));
  const dFr = dDisplayTotalCount === 0 ? 0 : (page - 1) * pageSize + 1;
  const dTo = Math.min(page * pageSize, dDisplayTotalCount);

  const searchHighlight = globalSearchQuery.trim() || undefined;

  const [exporting, setExporting] = useState(false);

  const exportSumCsv = useCallback(async () => {
    setExporting(true);
    try {
      const { rows: exportRows, error } = await fetchAllPaginatedReportRows(
        wrapThrowingPageFetch((p, ps, signal) =>
          fetchPurchaseSummaryPage({ page: p, pageSize: ps, search: sDb, advancedFilters: sFilters }, signal),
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
      const h = ['GRN No', 'GRN Date', 'Vendor', 'Bill No', 'Bill Date', 'Total Items', 'Bill Round Amount', 'Bill Amount', 'Created By', 'Invoice ID'];
      downloadCsvFile(
        'purchase-summary.csv',
        h,
        exportRows.map((r) => [r.grnNo, r.grnDate, r.vendor, r.billNo, r.billDate, r.totalItems, r.billRoundAmount, r.billAmount, r.createdBy, r.invoiceFileId]),
      );
      toast({ title: 'Export started', description: `${exportRows.length} rows (all filtered results)` });
    } finally {
      setExporting(false);
    }
  }, [sDb, sFilters, toast]);

  const exportDetCsv = useCallback(async () => {
    setExporting(true);
    try {
      const { rows: exportRows, error } = await fetchAllPaginatedReportRows(
        wrapThrowingPageFetch((p, ps, signal) =>
          fetchPurchaseDetailPage({ page: p, pageSize: ps, search: dDb, advancedFilters: dFilters }, signal),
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
      const h = [
        'GRNID', 'Vendor', 'Bill Number', 'Product', 'Manufacture', 'HSN Code', 'Batch', 'Expiry',
        'Units/Pack', 'MRP/Pack', 'MRP/Unit', 'Billed Qty.', 'Free Qty.', 'Total Pack Qty.', 'Sch. Disc.',
        'Total Amt.', 'Disc.%', 'Disc. Amt.', 'Taxable Value', 'IGST %', 'IGST Amt', 'SGST %', 'SGST Amt',
        'CGST %', 'CGST Amt', 'Total Tax %', 'Total Tax Amt', 'Net Amt', 'Ref. Ord. Num.', 'Total Unit Qty Recvd.',
        'Cost/Pack', 'Cost/Unit', 'ExpiryFullDate'
      ];
      downloadCsvFile(
        'purchase-details.csv',
        h,
        exportRows.map((r) => [
          r.grnId, r.vendor, r.billNumber, r.product, r.manufacture, r.hsnCode, r.batch, r.expiry,
          r.unitsPack, r.mrpPack, r.mrpUnit, r.billedQty, r.freeQty, r.totalPackQty, r.schDisc,
          r.totalAmt, r.discPercent, r.discAmt, r.taxableValue, r.igstPercent, r.igstAmt, r.sgstPercent, r.sgstAmt,
          r.cgstPercent, r.cgstAmt, r.totalTaxPercent, r.totalTaxAmt, r.netAmt, r.refOrdNum, r.totalUnitQtyRecvd,
          r.costPack, r.costUnit, r.expiryFullDate
        ]),
      );
      toast({ title: 'Export started', description: `${exportRows.length} rows (all filtered results)` });
    } finally {
      setExporting(false);
    }
  }, [dDb, dFilters, toast]);

  const handleTabChange = (newTab: string) => {
    setTab(newTab as PurchaseReportTab);
    setPage(1);
  };

  return (
    <MainLayout activeNavItem="reports-purchase-report" showTopSearch>
      <div className={REPORT_PAGE}>
        <div className="shrink-0">
          <GradientHeader title="Purchase Reports for" />
        </div>
        <ScrollableTabBar
          tabs={PURCHASE_REPORT_TABS}
          activeTab={tab}
          onTabChange={handleTabChange}
          ariaLabel="Purchase report type"
        />

        <div className={REPORT_BODY}>
          {/* ─── Summary Tab ─── */}
          {tab === 'Purchase Summary Report' && (
            <>
              <section className={REPORT_SUMMARY_SECTION}>
                <h2 className={REPORT_TITLE}>Purchase Summary</h2>
                {sLoad && !isGlobalSearchActive ? (
                  <ReportSummaryGrid columns={4} loading />
                ) : (
                  <ReportSummaryGrid columns={4}>
                    <ReportSummaryCard
                      label="Total Purchase"
                      value={sDisplayKpi.totalPurchase}
                      icon={Package}
                      tone="emerald"
                    />
                    <ReportSummaryCard
                      label="Total Items"
                      value={sDisplayKpi.totalItems}
                      icon={PackageOpen}
                      tone="sky"
                    />
                    <ReportSummaryCard
                      label="Total Round Amount"
                      value={formatInr(sDisplayKpi.totalRoundAmount)}
                      icon={Landmark}
                      tone="orange"
                    />
                    <ReportSummaryCard
                      label="Total Bill Amount"
                      value={formatInr(sDisplayKpi.totalBillAmount)}
                      icon={Coins}
                      tone="amber"
                    />
                  </ReportSummaryGrid>
                )}
              </section>
              <section className="flex min-h-0 flex-1 flex-col">
                <div className={REPORT_TABLE_CARD}>
                  <div className={REPORT_TABLE_TOOLBAR}>
                    <h2 className={REPORT_TITLE}>Purchase List</h2>
                    <div className={REPORT_TABLE_ACTIONS}>
                      <ReportExportButton onClick={exportSumCsv} loading={exporting} size="sm" />
                      <SearchInput value={sSrch} onChange={setSSrch} placeholder="Vendor name" inputWidthClassName="w-full min-w-0 sm:w-[220px]" className="hidden" />
                    </div>
                  </div>
                  <Table containerClassName={REPORT_TABLE_SCROLL}>
                    <TableHeader className={REPORT_THEAD}>
                      <TableRow className={REPORT_THEAD_ROW}>
                        <ReportTh>GRN No</ReportTh>
                        <ReportTh className="min-w-[140px]">GRN Date</ReportTh>
                        <ReportTh className="min-w-[160px]">Vendor</ReportTh>
                        <ReportTh>Bill No</ReportTh>
                        <ReportTh className="min-w-[100px]">Bill Date</ReportTh>
                        <ReportTh className="text-right">Total Items</ReportTh>
                        <ReportTh className="text-right">Bill Round Amount</ReportTh>
                        <ReportTh className="text-right">Bill Amount</ReportTh>
                        <ReportTh>Created By</ReportTh>
                        <ReportTh sortIcon={false} className="w-12 text-center">Invoice</ReportTh>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {sLoad || isGlobalSearching ? (
                        <ReportTableLoadingRow colSpan={10} />
                      ) : sPagedRows.length === 0 ? (
                        <ReportTableEmptyRow colSpan={10}>
                          {searchHighlight ? 'No rows match this search. Try a different term.' : sDb ? 'No rows match.' : 'No data.'}
                        </ReportTableEmptyRow>
                      ) : (
                        sPagedRows.map((r) => (
                          <TableRow key={r.id} className={REPORT_ROW}>
                            <TableCell className={TC}>
                              <HighlightText text={r.grnNo} highlight={searchHighlight} />
                            </TableCell>
                            <TableCell className={TCM}>
                              <HighlightText text={r.grnDate} highlight={searchHighlight} />
                            </TableCell>
                            <TableCell className={`${TC} max-w-[180px] truncate`}>
                              <TruncatedTooltip text={r.vendor} className="font-medium text-foreground">
                                <HighlightText text={r.vendor} highlight={searchHighlight} />
                              </TruncatedTooltip>
                            </TableCell>
                            <TableCell className={TC}>
                              <HighlightText text={r.billNo} highlight={searchHighlight} />
                            </TableCell>
                            <TableCell className={TCM}>
                              <HighlightText text={r.billDate} highlight={searchHighlight} />
                            </TableCell>
                            <TableCell className={TCR}>{r.totalItems}</TableCell>
                            <TableCell className={TCR}>{r.billRoundAmount}</TableCell>
                            <TableCell className={`${TCR} font-semibold`}>{r.billAmount}</TableCell>
                            <TableCell className={`${TC} max-w-[130px] truncate`}>
                              <TruncatedTooltip text={r.createdBy}>
                                <HighlightText text={r.createdBy} highlight={searchHighlight} />
                              </TruncatedTooltip>
                            </TableCell>
                            <TableCell className={REPORT_TC_ACTION}>
                              {r.invoiceFileId.trim() ? (
                                <button
                                  type="button"
                                  className={REPORT_ROW_ACTION}
                                  title="View invoice"
                                  onClick={() =>
                                    setPurchaseInvoicePreview({
                                      fileId: r.invoiceFileId.trim(),
                                      label: `Invoice ${r.billNo}`,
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
                    </TableBody>
                  </Table>
                  <ReportPaginationFooter
                    from={sFr}
                    to={sTo}
                    currentPage={page}
                    totalPages={sTp}
                    pageSize={pageSize}
                    onPageSizeChange={setPageSize}
                    onPageChange={setPage}
                  />
                </div>
              </section>
            </>
          )}

          {/* ─── Details Tab ─── */}
          {tab === 'Purchase Details Report' && (
            <>
              <section className="flex min-h-0 flex-1 flex-col">
                <div className={REPORT_TABLE_CARD}>
                  <div className={REPORT_TABLE_TOOLBAR}>
                    <h2 className={REPORT_TITLE}>Purchase Details</h2>
                    <div className={REPORT_TABLE_ACTIONS}>
                      <ReportExportButton onClick={exportDetCsv} loading={exporting} size="sm" />
                      <SearchInput value={dSrch} onChange={setDSrch} placeholder="Product name" inputWidthClassName="w-full min-w-0 sm:w-[220px]" className="hidden" />
                    </div>
                  </div>
                  <Table containerClassName={REPORT_TABLE_SCROLL}>
                    <TableHeader className={REPORT_THEAD}>
                      <TableRow className={REPORT_THEAD_ROW}>
                        <ReportTh>GRNID</ReportTh>
                        <ReportTh className="min-w-[140px]">Vendor</ReportTh>
                        <ReportTh>Bill Number</ReportTh>
                        <ReportTh className="min-w-[120px]">Product</ReportTh>
                        <ReportTh>Manufacture</ReportTh>
                        <ReportTh>HSN Code</ReportTh>
                        <ReportTh>Batch</ReportTh>
                        <ReportTh>Expiry</ReportTh>
                        <ReportTh className="text-right">Units/Pack</ReportTh>
                        <ReportTh className="text-right">MRP/Pack</ReportTh>
                        <ReportTh className="text-right">MRP/Unit</ReportTh>
                        <ReportTh className="text-right">Billed Qty.</ReportTh>
                        <ReportTh className="text-right">Free Qty.</ReportTh>
                        <ReportTh className="text-right">Total Pack Qty.</ReportTh>
                        <ReportTh className="text-right">Sch. Disc.</ReportTh>
                        <ReportTh className="text-right">Total Amt.</ReportTh>
                        <ReportTh className="text-right">Disc.%</ReportTh>
                        <ReportTh className="text-right">Disc. Amt.</ReportTh>
                        <ReportTh className="text-right">Taxable Value</ReportTh>
                        <ReportTh className="text-right">IGST %</ReportTh>
                        <ReportTh className="text-right">IGST Amt</ReportTh>
                        <ReportTh className="text-right">SGST %</ReportTh>
                        <ReportTh className="text-right">SGST Amt</ReportTh>
                        <ReportTh className="text-right">CGST %</ReportTh>
                        <ReportTh className="text-right">CGST Amt</ReportTh>
                        <ReportTh className="text-right">Total Tax %</ReportTh>
                        <ReportTh className="text-right">Total Tax Amt</ReportTh>
                        <ReportTh className="text-right">Net Amt</ReportTh>
                        <ReportTh>Ref. Ord. Num.</ReportTh>
                        <ReportTh className="text-right">Total Unit Qty Recvd.</ReportTh>
                        <ReportTh className="text-right">Cost/Pack</ReportTh>
                        <ReportTh className="text-right">Cost/Unit</ReportTh>
                        <ReportTh>ExpiryFullDate</ReportTh>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {dLoad || isGlobalSearching ? (
                        <ReportTableLoadingRow colSpan={33} />
                      ) : dPagedRows.length === 0 ? (
                        <ReportTableEmptyRow colSpan={33}>
                          {searchHighlight ? 'No rows match this search. Try a different term.' : dDb ? 'No rows match.' : 'No data.'}
                        </ReportTableEmptyRow>
                      ) : (
                        dPagedRows.map((r) => (
                          <TableRow key={r.id} className={REPORT_ROW}>
                            <TableCell className={TC}>
                              <HighlightText text={r.grnId} highlight={searchHighlight} />
                            </TableCell>
                            <TableCell className={`${TC} max-w-[160px] truncate`}>
                              <TruncatedTooltip text={r.vendor}>
                                <HighlightText text={r.vendor} highlight={searchHighlight} />
                              </TruncatedTooltip>
                            </TableCell>
                            <TableCell className={TC}>
                              <HighlightText text={r.billNumber} highlight={searchHighlight} />
                            </TableCell>
                            <TableCell className={`${TC} max-w-[140px] truncate`}>
                              <TruncatedTooltip text={r.product} className="font-medium text-foreground">
                                <HighlightText text={r.product} highlight={searchHighlight} />
                              </TruncatedTooltip>
                            </TableCell>
                            <TableCell className={`${TC} max-w-[120px] truncate`}>
                              <TruncatedTooltip text={r.manufacture}>
                                <HighlightText text={r.manufacture} highlight={searchHighlight} />
                              </TruncatedTooltip>
                            </TableCell>
                            <TableCell className={TC}>
                              <HighlightText text={r.hsnCode} highlight={searchHighlight} />
                            </TableCell>
                            <TableCell className={TC}>
                              <HighlightText text={r.batch} highlight={searchHighlight} />
                            </TableCell>
                            <TableCell className={TCM}>
                              {r.expiry}
                            </TableCell>
                            <TableCell className={TCR}>{r.unitsPack}</TableCell>
                            <TableCell className={TCR}>{r.mrpPack}</TableCell>
                            <TableCell className={TCR}>{r.mrpUnit}</TableCell>
                            <TableCell className={TCR}>{r.billedQty}</TableCell>
                            <TableCell className={TCR}>{r.freeQty}</TableCell>
                            <TableCell className={TCR}>{r.totalPackQty}</TableCell>
                            <TableCell className={TCR}>{r.schDisc}</TableCell>
                            <TableCell className={TCR}>{r.totalAmt}</TableCell>
                            <TableCell className={TCR}>{r.discPercent}</TableCell>
                            <TableCell className={TCR}>{r.discAmt.toFixed(2)}</TableCell>
                            <TableCell className={TCR}>{r.taxableValue.toFixed(2)}</TableCell>
                            <TableCell className={TCR}>{r.igstPercent.toFixed(2)}</TableCell>
                            <TableCell className={TCR}>{r.igstAmt.toFixed(2)}</TableCell>
                            <TableCell className={TCR}>{r.sgstPercent.toFixed(2)}</TableCell>
                            <TableCell className={TCR}>{r.sgstAmt.toFixed(2)}</TableCell>
                            <TableCell className={TCR}>{r.cgstPercent.toFixed(2)}</TableCell>
                            <TableCell className={TCR}>{r.cgstAmt.toFixed(2)}</TableCell>
                            <TableCell className={TCR}>{r.totalTaxPercent}</TableCell>
                            <TableCell className={TCR}>{r.totalTaxAmt.toFixed(2)}</TableCell>
                            <TableCell className={`${TCR} font-semibold`}>{r.netAmt.toFixed(2)}</TableCell>
                            <TableCell className={`${TC} max-w-[120px] truncate`}>
                              <TruncatedTooltip text={r.refOrdNum}>
                                <HighlightText text={r.refOrdNum} highlight={searchHighlight} />
                              </TruncatedTooltip>
                            </TableCell>
                            <TableCell className={TCR}>{r.totalUnitQtyRecvd}</TableCell>
                            <TableCell className={TCR}>{r.costPack.toFixed(2)}</TableCell>
                            <TableCell className={TCR}>{r.costUnit.toFixed(2)}</TableCell>
                            <TableCell className={TCM}>
                              {r.expiryFullDate}
                            </TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                  <ReportPaginationFooter
                    from={dFr}
                    to={dTo}
                    currentPage={page}
                    totalPages={dTp}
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
        target={purchaseInvoicePreview}
        onOpenChange={(open) => {
          if (!open) setPurchaseInvoicePreview(null);
        }}
        fetchPreview={fetchPurchaseInvoicePreview}
      />
    </MainLayout>
  );
};

export default PurchaseReportPage;
