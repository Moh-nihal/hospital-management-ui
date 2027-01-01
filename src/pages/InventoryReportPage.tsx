import { useCallback, useEffect, useRef, useState } from 'react';
import { ReportExportButton } from '@/components/reports/ReportExportButton';
import {
  ReportPaginationFooter,
  ReportTableEmptyRow,
  ReportTableLoadingRow,
  ReportTh,
} from '@/components/reports/ReportPrimitives';
import {
  REPORT_BODY,
  REPORT_PAGE,
  REPORT_ROW,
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
  type ReportPageSize,
} from '@/components/reports/reportStyles';
import { downloadCsvFile, fetchAllPaginatedReportRows } from '@/lib/reportCsvExport';
import MainLayout from '@/components/layout/MainLayout';
import GradientHeader from '@/components/header/GradientHeader';
import {
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import SearchInput from '@/components/table/SearchInput';
import { useToast } from '@/hooks/use-toast';
import { fetchInventoryReportInitialRecords, toInventoryReportRow, type InventoryReportRow } from '@/lib/inventoryReportWorkflow';
import { ScrollableTabBar } from '@/components/ui/ScrollableTabBar';
import { TruncatedTooltip } from '@/components/table/TruncatedTooltip';
import { useInventoryReportFilter } from '@/context/InventoryReportFilterContext';
import { useGlobalSearch } from '@/context/GlobalSearchContext';
import HighlightText from '@/components/ui/HighlightText';
import { extractGlobalSearchRawRows, matchesGlobalSearch } from '@/lib/globalSearchFilter';
import { cleanParsedArray, postToWorkflow } from '@/lib/api';
import { GLOBAL_SEARCH_INVENTORY_OPEN_STOCK_WORKFLOW_ID } from '@/config';

const INVENTORY_TABS = ['Inventory Details'] as const;

/** Ensure expiry date is displayed as DD-MM-YYYY */
function formatExpiryDate(raw: string): string {
  if (!raw) return '';
  // Normalize separators: replace / or . with -
  const normalized = raw.replace(/[/.]/g, '-');
  const parts = normalized.split('-');
  if (parts.length !== 3) return raw;

  // Handle YYYY-MM-DD ISO format → DD-MM-YYYY
  if (parts[0].length === 4 && parts[1].length === 2 && parts[2].length === 2) {
    return `${parts[2]}-${parts[1]}-${parts[0]}`;
  }
  // Already DD-MM-YYYY from the API – return as-is
  return normalized;
}

const InventoryReportPage = () => {
  const { toast } = useToast();
  const {
    currentPage,
    setCurrentPage,
    advancedFilters,
  } = useInventoryReportFilter();
  const [rows, setRows] = useState<InventoryReportRow[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [listSearch, setListSearch] = useState('');
  const [debouncedListSearch, setDebouncedListSearch] = useState('');
  const [pageSize, setPageSize] = useState<ReportPageSize>(100);

  // -- Global Search State --
  const { query: globalSearchQuery } = useGlobalSearch();
  const isGlobalSearchActive = Boolean(globalSearchQuery.trim());
  const [globalSearchResults, setGlobalSearchResults] = useState<InventoryReportRow[] | null>(null);
  const [isGlobalSearching, setIsGlobalSearching] = useState(false);
  const globalSearchGenerationRef = useRef(0);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedListSearch((prev) => {
        if (prev !== listSearch) setCurrentPage(1);
        return listSearch;
      });
    }, 300);
    return () => clearTimeout(t);
  }, [listSearch, setCurrentPage]);

  useEffect(() => {
    const ac = new AbortController();
    setLoading(true);
    void (async () => {
      const result = await fetchInventoryReportInitialRecords(
        { page: currentPage, pageSize, search: debouncedListSearch, advancedFilters },
        ac.signal,
      );
      if (ac.signal.aborted) return;
      setLoading(false);
      if (result.error && result.error !== 'Request cancelled') {
        toast({ title: 'Could not load inventory report', description: result.error, variant: 'destructive' });
        setRows([]);
        setTotalCount(0);
      } else if (!result.error) {
        setRows(result.rows);
        setTotalCount(result.totalCount);
      }
    })();
    return () => ac.abort();
  }, [currentPage, pageSize, debouncedListSearch, advancedFilters, toast]);

  const globalSearchAbortRef = useRef<AbortController | null>(null);

  // Global search effect: only triggers workflow call when global search is entered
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
        const searchPayload: Record<string, unknown> = {
          action: 'inventoryReportGlobalSearch',
          reportType: 'inventory',
          report: 'inventory',
          type: 'inventory',
          searchParams: query,
          search: query,
          query,
          Name: query,
          productcol: 'Name',
          isFilterApplied: 'true',
        };

        const { data, error } = await postToWorkflow<any>(
          GLOBAL_SEARCH_INVENTORY_OPEN_STOCK_WORKFLOW_ID,
          searchPayload,
          controller.signal,
        );

        if (generation !== globalSearchGenerationRef.current) return;

        if (error) {
          if (error !== 'Request cancelled') {
            console.error('Inventory global search workflow error:', error);
          }
          const fallbackRows = rows.filter((row) =>
            matchesGlobalSearch(query, [
              row.productName,
              row.manufacturer,
              row.batch,
              row.expiry,
              row.hsnCode,
              row.rack,
              row.vendor,
              row.category,
              row.dosageForm,
              row.medicineType,
              row.lastGrn ?? '',
              row.lastGrnDate ?? '',
              String(row.stockQty),
              String(row.mrpPerUnit),
              String(row.costPerUnit),
            ]),
          );
          setGlobalSearchResults(fallbackRows);
          return;
        }

        const rawRows = extractGlobalSearchRawRows(data);
        const cleaned = cleanParsedArray(rawRows);
        let mapped = cleaned.map((r) => toInventoryReportRow(r as Record<string, unknown>));

        if (mapped.length === 0 && rows.length > 0) {
          mapped = rows.filter((row) =>
            matchesGlobalSearch(query, [
              row.productName,
              row.manufacturer,
              row.batch,
              row.expiry,
              row.hsnCode,
              row.rack,
              row.vendor,
              row.category,
              row.dosageForm,
              row.medicineType,
              row.lastGrn ?? '',
              row.lastGrnDate ?? '',
              String(row.stockQty),
              String(row.mrpPerUnit),
              String(row.costPerUnit),
            ]),
          );
        } else if (mapped.length > 0) {
          mapped = mapped.filter((row) =>
            matchesGlobalSearch(query, [
              row.productName,
              row.manufacturer,
              row.batch,
              row.expiry,
              row.hsnCode,
              row.rack,
              row.vendor,
              row.category,
              row.dosageForm,
              row.medicineType,
              row.lastGrn ?? '',
              row.lastGrnDate ?? '',
              String(row.stockQty),
              String(row.mrpPerUnit),
              String(row.costPerUnit),
            ]),
          );
        }

        setGlobalSearchResults(mapped);
      } catch {
        if (generation === globalSearchGenerationRef.current) {
          const fallbackRows = rows.filter((row) =>
            matchesGlobalSearch(query, [
              row.productName,
              row.manufacturer,
              row.batch,
              row.expiry,
              row.hsnCode,
              row.rack,
              row.vendor,
              row.category,
              row.dosageForm,
              row.medicineType,
              row.lastGrn ?? '',
              row.lastGrnDate ?? '',
              String(row.stockQty),
              String(row.mrpPerUnit),
              String(row.costPerUnit),
            ]),
          );
          setGlobalSearchResults(fallbackRows);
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
  }, [globalSearchQuery, rows, setCurrentPage]);

  const displayRows = isGlobalSearchActive && globalSearchResults ? globalSearchResults : rows;
  const displayTotalCount = isGlobalSearchActive && globalSearchResults ? globalSearchResults.length : totalCount;
  const searchHighlight = globalSearchQuery.trim() || undefined;

  const totalPages = Math.max(1, Math.ceil(displayTotalCount / pageSize));
  const fromRecord = displayTotalCount === 0 ? 0 : (currentPage - 1) * pageSize + 1;
  const toRecord = Math.min(currentPage * pageSize, displayTotalCount);

  // When using global search, paginate client-side
  const pagedRows = isGlobalSearchActive && globalSearchResults
    ? globalSearchResults.slice((currentPage - 1) * pageSize, currentPage * pageSize)
    : displayRows;

  const [exporting, setExporting] = useState(false);

  const exportCsv = useCallback(async () => {
    setExporting(true);
    try {
      const { rows: exportRows, error } = await fetchAllPaginatedReportRows((page, pageSize, signal) =>
        fetchInventoryReportInitialRecords(
          { page, pageSize, search: debouncedListSearch, advancedFilters },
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
      const header = [
        'Product Name', 'Manufacture', 'Batch', 'Expiry', 'Units/Pack',
        'MRP/Unit', 'Stock Qty.', 'HSN Code', 'Rack', 'Tax %',
        'Cost/Unit', 'Vendor', 'Category', 'Dosage Form', 'Medicine Type', 'Organization GDID',
        'Last GRN', 'Last GRN On',
      ];
      downloadCsvFile(
        'inventory-report.csv',
        header,
        exportRows.map((r) => [
          r.productName, r.manufacturer, r.batch, r.expiry, r.unitsPerPack,
          r.mrpPerUnit, r.stockQty, r.hsnCode, r.rack, r.taxPct,
          r.costPerUnit, r.vendor, r.category, r.dosageForm, r.medicineType, r.organizationGdid,
          r.lastGrn ?? '', r.lastGrnDate ?? '',
        ]),
      );
      toast({ title: 'Export started', description: `${exportRows.length} rows (all filtered results)` });
    } finally {
      setExporting(false);
    }
  }, [debouncedListSearch, advancedFilters, toast]);

  return (
    <MainLayout activeNavItem="reports-inventory-reports" showTopSearch>
      <div className={REPORT_PAGE}>
        <div className="shrink-0">
          <GradientHeader title="Inventory Reports for" />
        </div>

        <ScrollableTabBar
          tabs={INVENTORY_TABS}
          activeTab="Inventory Details"
          onTabChange={() => {}}
          ariaLabel="Inventory report type"
        />

        <div className={REPORT_BODY}>
          <section className="flex min-h-0 flex-1 flex-col">
            <div className={REPORT_TABLE_CARD}>
              <div className={REPORT_TABLE_TOOLBAR}>
                <h2 className={REPORT_TITLE}>Inventory Details</h2>
                <div className={REPORT_TABLE_ACTIONS}>
                  <ReportExportButton onClick={exportCsv} loading={exporting} size="sm" />
                  <SearchInput
                    value={listSearch}
                    onChange={setListSearch}
                    placeholder="Product name"
                    inputWidthClassName="w-full min-w-0 sm:w-[220px]"
                    className="hidden"
                  />
                </div>
              </div>

              <Table containerClassName={REPORT_TABLE_SCROLL}>
                <TableHeader className={REPORT_THEAD}>
                    <TableRow className={REPORT_THEAD_ROW}>
                      <ReportTh className="min-w-[150px]">Product Name</ReportTh>
                      <ReportTh className="min-w-[130px]">Manufacture</ReportTh>
                      <ReportTh className="min-w-[85px]">Batch</ReportTh>
                      <ReportTh className="min-w-[90px]">Expiry</ReportTh>
                      <ReportTh className="min-w-[80px] text-right">Units/Pack</ReportTh>
                      <ReportTh className="min-w-[85px] text-right">MRP/Unit</ReportTh>
                      <ReportTh className="min-w-[85px] text-right">Stock Qty.</ReportTh>
                      <ReportTh className="min-w-[85px]">HSN Code</ReportTh>
                      <ReportTh className="min-w-[70px]">Rack</ReportTh>
                      <ReportTh className="min-w-[75px] text-right">Tax %</ReportTh>
                      <ReportTh className="min-w-[85px] text-right">Cost/Unit</ReportTh>
                      <ReportTh className="min-w-[140px]">Vendor</ReportTh>
                      <ReportTh className="min-w-[110px]">Category</ReportTh>
                      <ReportTh className="min-w-[95px]">Dosage Form</ReportTh>
                      <ReportTh className="min-w-[105px]">Medicine Type</ReportTh>
                      <ReportTh className="min-w-[85px]">Last GRN</ReportTh>
                      <ReportTh className="min-w-[95px]">Last GRN On</ReportTh>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(loading || isGlobalSearching) ? (
                      <ReportTableLoadingRow colSpan={17} />
                    ) : pagedRows.length === 0 ? (
                      <ReportTableEmptyRow colSpan={17}>
                        {searchHighlight ? 'No rows match this search. Try a different term.' : 'No inventory records found.'}
                      </ReportTableEmptyRow>
                    ) : (
                      pagedRows.map((r, i) => (
                        <TableRow key={i} className={REPORT_ROW}>
                          <TableCell className={`${TC} max-w-[180px] truncate`}>
                            <TruncatedTooltip text={r.productName} className="font-medium text-foreground">
                              <HighlightText text={r.productName} highlight={searchHighlight} />
                            </TruncatedTooltip>
                          </TableCell>
                          <TableCell className={`${TC} max-w-[140px] truncate`}>
                            <TruncatedTooltip text={r.manufacturer}>
                              <HighlightText text={r.manufacturer} highlight={searchHighlight} />
                            </TruncatedTooltip>
                          </TableCell>
                          <TableCell className={TC}>
                            <HighlightText text={r.batch} highlight={searchHighlight} />
                          </TableCell>
                          <TableCell className={TCM}>
                            <HighlightText text={formatExpiryDate(r.expiry)} highlight={searchHighlight} />
                          </TableCell>
                          <TableCell className={TCR}>
                            {r.unitsPerPack}
                          </TableCell>
                          <TableCell className={TCR}>
                            {r.mrpPerUnit.toLocaleString('en-IN', {
                              minimumFractionDigits: 2,
                              maximumFractionDigits: 2,
                            })}
                          </TableCell>
                          <TableCell className={TCR}>
                            <span
                              className={
                                r.stockQty === 0
                                  ? 'font-semibold text-destructive'
                                  : r.stockQty < 10
                                    ? 'font-semibold text-amber-600'
                                    : ''
                              }
                            >
                              {r.stockQty}
                            </span>
                          </TableCell>
                          <TableCell className={TC}>
                            <HighlightText text={r.hsnCode} highlight={searchHighlight} />
                          </TableCell>
                          <TableCell className={TC}>
                            <HighlightText text={r.rack || ''} highlight={searchHighlight} />
                          </TableCell>
                          <TableCell className={TCR}>
                            {r.taxPct.toFixed(2)}
                          </TableCell>
                          <TableCell className={TCR}>
                            {r.costPerUnit.toLocaleString('en-IN', {
                              minimumFractionDigits: 2,
                              maximumFractionDigits: 2,
                            })}
                          </TableCell>
                          <TableCell className={`${TC} max-w-[160px] truncate`}>
                            <TruncatedTooltip text={r.vendor}>
                              <HighlightText text={r.vendor} highlight={searchHighlight} />
                            </TruncatedTooltip>
                          </TableCell>
                          <TableCell className={`${TC} max-w-[130px] truncate`}>
                            <TruncatedTooltip text={r.category}>
                              <HighlightText text={r.category} highlight={searchHighlight} />
                            </TruncatedTooltip>
                          </TableCell>
                          <TableCell className={TC}>
                            <HighlightText text={r.dosageForm || ''} highlight={searchHighlight} />
                          </TableCell>
                          <TableCell className={TC}>
                            <HighlightText text={r.medicineType || ''} highlight={searchHighlight} />
                          </TableCell>
                          <TableCell className={TC}>
                            <HighlightText text={r.lastGrn || ''} highlight={searchHighlight} />
                          </TableCell>
                          <TableCell className={TCM}>
                            <HighlightText text={r.lastGrnDate || ''} highlight={searchHighlight} />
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
                onPageChange={setCurrentPage}
                pageSize={pageSize}
                onPageSizeChange={(n) => {
                  setPageSize(n);
                  setCurrentPage(1);
                }}
              />
            </div>
          </section>
        </div>
      </div>
    </MainLayout>
  );
};

export default InventoryReportPage;
