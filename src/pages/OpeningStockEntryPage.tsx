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
import { downloadCsvFile, fetchAllPaginatedReportRows, wrapThrowingPageFetch } from '@/lib/reportCsvExport';
import MainLayout from '@/components/layout/MainLayout';
import GradientHeader from '@/components/header/GradientHeader';
import { Table, TableBody, TableCell, TableHeader, TableRow } from '@/components/ui/table';
import SearchInput from '@/components/table/SearchInput';
import { useToast } from '@/hooks/use-toast';
import { ScrollableTabBar } from '@/components/ui/ScrollableTabBar';
import { TruncatedTooltip } from '@/components/table/TruncatedTooltip';
import type { OpeningStockEntryRow } from '@/lib/openingStockEntryMockData';
import { fetchOpeningStockEntryPage, toOpeningStockEntryRow } from '@/lib/openingStockEntryWorkflow';
import { useOpeningStockEntryFilter } from '@/context/OpeningStockEntryFilterContext';
import { useGlobalSearch } from '@/context/GlobalSearchContext';
import HighlightText from '@/components/ui/HighlightText';
import { extractGlobalSearchRawRows, matchesGlobalSearch } from '@/lib/globalSearchFilter';
import { cleanParsedArray, postToWorkflow } from '@/lib/api';
import { GLOBAL_SEARCH_INVENTORY_OPEN_STOCK_WORKFLOW_ID } from '@/config';

const OPENING_STOCK_TABS = ['Opening Stock Entry'] as const;

const OpeningStockEntryPage = () => {
  const { toast } = useToast();
  const {
    currentPage: page,
    setCurrentPage: setPage,
    advancedFilters: filters,
  } = useOpeningStockEntryFilter();
  const [rows, setRows] = useState<OpeningStockEntryRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [pageSize, setPageSize] = useState<ReportPageSize>(100);

  // -- Global Search State --
  const { query: globalSearchQuery } = useGlobalSearch();
  const isGlobalSearchActive = Boolean(globalSearchQuery.trim());
  const [globalSearchResults, setGlobalSearchResults] = useState<OpeningStockEntryRow[] | null>(null);
  const [isGlobalSearching, setIsGlobalSearching] = useState(false);
  const globalSearchGenerationRef = useRef(0);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebounced((prev) => {
        if (prev !== search) setPage(1);
        return search;
      });
    }, 300);
    return () => clearTimeout(t);
  }, [search, setPage]);

  useEffect(() => {
    const ac = new AbortController();
    setLoading(true);
    (async () => {
      try {
        const r = await fetchOpeningStockEntryPage(
          { page, pageSize, search: debounced, advancedFilters: filters },
          ac.signal,
        );
        setRows(r.rows);
        setTotal(r.totalCount);
      } catch (e) {
        if ((e as Error).name !== 'AbortError') {
          toast({ title: 'Could not load opening stock entries', variant: 'destructive' });
        }
      } finally {
        setLoading(false);
      }
    })();
    return () => ac.abort();
  }, [page, pageSize, debounced, filters, toast]);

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
    setPage(1);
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
          action: 'openingStockEntryGlobalSearch',
          reportType: 'openingStockEntry',
          report: 'openingStockEntry',
          type: 'openingStockEntry',
          searchParams: query,
          search: query,
          query,
          Name: query,
          namecol: 'Name',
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
            console.error('Opening Stock Entry global search workflow error:', error);
          }
          const fallbackRows = rows.filter((row) =>
            matchesGlobalSearch(query, [
              row.product,
              row.manufacturer,
              row.hsnCode,
              row.batch,
              row.fileId,
              row.fileName,
              row.addedBy,
              row.addedOn,
              row.expiry,
              String(row.quantity),
              String(row.saleRateUnit),
              String(row.mrpUnit),
              String(row.mrpPack),
              String(row.taxPercent),
              String(row.unitPack),
            ]),
          );
          setGlobalSearchResults(fallbackRows);
          return;
        }

        const rawRows = extractGlobalSearchRawRows(data);
        const cleaned = cleanParsedArray(rawRows);
        let mapped = cleaned.map((r) => toOpeningStockEntryRow(r as Record<string, unknown>));

        if (mapped.length === 0 && rows.length > 0) {
          mapped = rows.filter((row) =>
            matchesGlobalSearch(query, [
              row.product,
              row.manufacturer,
              row.hsnCode,
              row.batch,
              row.fileId,
              row.fileName,
              row.addedBy,
              row.addedOn,
              row.expiry,
              String(row.quantity),
              String(row.saleRateUnit),
              String(row.mrpUnit),
              String(row.mrpPack),
              String(row.taxPercent),
              String(row.unitPack),
            ]),
          );
        } else if (mapped.length > 0) {
          mapped = mapped.filter((row) =>
            matchesGlobalSearch(query, [
              row.product,
              row.manufacturer,
              row.hsnCode,
              row.batch,
              row.fileId,
              row.fileName,
              row.addedBy,
              row.addedOn,
              row.expiry,
              String(row.quantity),
              String(row.saleRateUnit),
              String(row.mrpUnit),
              String(row.mrpPack),
              String(row.taxPercent),
              String(row.unitPack),
            ]),
          );
        }

        setGlobalSearchResults(mapped);
      } catch {
        if (generation === globalSearchGenerationRef.current) {
          const fallbackRows = rows.filter((row) =>
            matchesGlobalSearch(query, [
              row.product,
              row.manufacturer,
              row.hsnCode,
              row.batch,
              row.fileId,
              row.fileName,
              row.addedBy,
              row.addedOn,
              row.expiry,
              String(row.quantity),
              String(row.saleRateUnit),
              String(row.mrpUnit),
              String(row.mrpPack),
              String(row.taxPercent),
              String(row.unitPack),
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
  }, [globalSearchQuery, rows, setPage]);

  const displayRows = isGlobalSearchActive && globalSearchResults ? globalSearchResults : rows;
  const displayTotalCount = isGlobalSearchActive && globalSearchResults ? globalSearchResults.length : total;
  const searchHighlight = globalSearchQuery.trim() || undefined;

  const tp = Math.max(1, Math.ceil(displayTotalCount / pageSize));
  const fr = displayTotalCount === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, displayTotalCount);

  // When using global search, paginate client-side
  const pagedRows = isGlobalSearchActive && globalSearchResults
    ? globalSearchResults.slice((page - 1) * pageSize, page * pageSize)
    : displayRows;

  const [exporting, setExporting] = useState(false);

  const exportCsv = useCallback(async () => {
    setExporting(true);
    try {
      const { rows: exportRows, error } = await fetchAllPaginatedReportRows(
        wrapThrowingPageFetch((fetchPage, fetchPageSize, signal) =>
          fetchOpeningStockEntryPage(
            { page: fetchPage, pageSize: fetchPageSize, search: debounced, advancedFilters: filters },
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
      const h = [
        'Product', 'Manufacturer', 'HSN Code', 'Unit/Pack', 'Batch', 'Expiry', 'Quantity',
        'Sale Rate/Unit', 'MRP/Unit', 'MRP/Pack', 'Tax %', 'FileID', 'File Name', 'Added On',
        'Added By', 'Organisation GDID',
      ];
      downloadCsvFile(
        'opening-stock-entry.csv',
        h,
        exportRows.map((r) => [
          r.product, r.manufacturer, r.hsnCode, r.unitPack, r.batch, r.expiry, r.quantity,
          r.saleRateUnit, r.mrpUnit, r.mrpPack, r.taxPercent, r.fileId, r.fileName, r.addedOn,
          r.addedBy, r.organisationGdid,
        ]),
      );
      toast({ title: 'Export started', description: `${exportRows.length} rows (all filtered results)` });
    } finally {
      setExporting(false);
    }
  }, [debounced, filters, toast]);

  return (
    <MainLayout activeNavItem="reports-opening-stock-entry" showTopSearch>
      <div className={REPORT_PAGE}>
        <div className="shrink-0">
          <GradientHeader title="Opening Stock Entry for" />
        </div>

        <ScrollableTabBar
          tabs={OPENING_STOCK_TABS}
          activeTab="Opening Stock Entry"
          onTabChange={() => {}}
          ariaLabel="Opening stock entry report type"
        />

        <div className={REPORT_BODY}>
          <div className={REPORT_TABLE_CARD}>
            <div className={REPORT_TABLE_TOOLBAR}>
              <h2 className={REPORT_TITLE}>Opening Stock Entry List</h2>
              <div className={REPORT_TABLE_ACTIONS}>
                <ReportExportButton onClick={exportCsv} loading={exporting} size="sm" />
                <SearchInput value={search} onChange={setSearch} placeholder="Product name" inputWidthClassName="w-full min-w-0 sm:w-[220px]" className="hidden" />
              </div>
            </div>
            
            <Table containerClassName={REPORT_TABLE_SCROLL}>
              <TableHeader className={REPORT_THEAD}>
                <TableRow className={REPORT_THEAD_ROW}>
                  <ReportTh className="min-w-[140px]">Product</ReportTh>
                  <ReportTh className="min-w-[120px]">Manufacturer</ReportTh>
                  <ReportTh>HSN Code</ReportTh>
                  <ReportTh className="text-right">Unit/Pack</ReportTh>
                  <ReportTh>Batch</ReportTh>
                  <ReportTh>Expiry</ReportTh>
                  <ReportTh className="text-right">Quantity</ReportTh>
                  <ReportTh className="text-right">Sale Rate/Unit</ReportTh>
                  <ReportTh className="text-right">MRP/Unit</ReportTh>
                  <ReportTh className="text-right">MRP/Pack</ReportTh>
                  <ReportTh className="text-right">Tax %</ReportTh>
                  <ReportTh>FileID</ReportTh>
                  <ReportTh className="min-w-[160px]">File Name</ReportTh>
                  <ReportTh className="min-w-[140px]">Added On</ReportTh>
                  <ReportTh>Added By</ReportTh>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading || isGlobalSearching ? (
                  <ReportTableLoadingRow colSpan={15} />
                ) : pagedRows.length === 0 ? (
                  <ReportTableEmptyRow colSpan={15}>
                    {debounced || isGlobalSearchActive ? 'No rows match.' : 'No data.'}
                  </ReportTableEmptyRow>
                ) : (
                  pagedRows.map((r) => (
                    <TableRow key={r.id} className={REPORT_ROW}>
                      <TableCell className={`${TC} max-w-[180px] truncate`}>
                        <TruncatedTooltip text={r.product} className="font-medium text-foreground">
                          <HighlightText text={r.product} highlight={searchHighlight} />
                        </TruncatedTooltip>
                      </TableCell>
                      <TableCell className={`${TC} max-w-[140px] truncate`}>
                        <TruncatedTooltip text={r.manufacturer}>
                          <HighlightText text={r.manufacturer} highlight={searchHighlight} />
                        </TruncatedTooltip>
                      </TableCell>
                      <TableCell className={TC}>
                        <HighlightText text={r.hsnCode} highlight={searchHighlight} />
                      </TableCell>
                      <TableCell className={TCR}>{r.unitPack}</TableCell>
                      <TableCell className={TC}>
                        <HighlightText text={r.batch} highlight={searchHighlight} />
                      </TableCell>
                      <TableCell className={TCM}>
                        <HighlightText text={r.expiry} highlight={searchHighlight} />
                      </TableCell>
                      <TableCell className={TCR}>{r.quantity}</TableCell>
                      <TableCell className={TCR}>{r.saleRateUnit.toFixed(2)}</TableCell>
                      <TableCell className={TCR}>{r.mrpUnit.toFixed(2)}</TableCell>
                      <TableCell className={TCR}>{r.mrpPack.toFixed(2)}</TableCell>
                      <TableCell className={TCR}>{r.taxPercent.toFixed(2)}</TableCell>
                      <TableCell className={TC}>
                        <HighlightText text={r.fileId} highlight={searchHighlight} />
                      </TableCell>
                      <TableCell className={`${TC} max-w-[180px] truncate`}>
                        <TruncatedTooltip text={r.fileName}>
                          <HighlightText text={r.fileName} highlight={searchHighlight} />
                        </TruncatedTooltip>
                      </TableCell>
                      <TableCell className={TCM}>
                        <HighlightText text={r.addedOn} highlight={searchHighlight} />
                      </TableCell>
                      <TableCell className={`${TC} max-w-[120px] truncate`}>
                        <TruncatedTooltip text={r.addedBy}>
                          <HighlightText text={r.addedBy} highlight={searchHighlight} />
                        </TruncatedTooltip>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>

            <ReportPaginationFooter
              from={fr}
              to={to}
              currentPage={page}
              totalPages={tp}
              onPageChange={setPage}
              pageSize={pageSize}
              onPageSizeChange={(n) => {
                setPageSize(n);
                setPage(1);
              }}
            />
          </div>
        </div>
      </div>
    </MainLayout>
  );
};
export default OpeningStockEntryPage;
