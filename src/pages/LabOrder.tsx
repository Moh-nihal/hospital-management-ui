import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useGlobalSearch } from '@/context/GlobalSearchContext';
import { extractGlobalSearchRawRows, matchesGlobalSearch } from '@/lib/globalSearchFilter';
import { postToWorkflow, cleanParsedArray } from '@/lib/api';
import { attachPatientNameSearchPayload } from '@/lib/patientDisplay';
import HighlightText from '@/components/ui/HighlightText';
import {
  GLOBAL_SEARCH_WORKFLOW_ID,
  GLOBAL_SEARCH_LAB_ORDER_ACTION,
} from '@/config';
import NewAppointmentSheet from '@/components/appointments/NewAppointmentSheet';
import { FileText } from 'lucide-react';
import MainLayout from '@/components/layout/MainLayout';
import GradientHeader from '@/components/header/GradientHeader';
import SearchInput from '@/components/table/SearchInput';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useToast } from '@/hooks/use-toast';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  fetchLabOrderList,
  updateLabOrderReferredBy,
  normalizeLabOrderRow,
  type LabOrderListRow,
  type LabOrderAdvancedFilterValues,
  emptyLabOrderAdvancedFilterValues,
} from '@/lib/labOrderWorkflow';
import { cn } from '@/lib/utils';
import { EditReferredByDialog, type ReferredByFormData } from '@/components/laborder/EditReferredByDialog';
import { useLabOrderAdvancedFilter } from '@/context/LabOrderAdvancedFilterContext';

const TestsCell = ({ tests, highlight }: { tests: string; highlight?: string }) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const [isTruncated, setIsTruncated] = useState(false);
  const textRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = textRef.current;
    if (el) {
      setIsTruncated(el.scrollHeight > el.clientHeight);
    }
  }, [tests]);

  if (!tests || tests === '—') return <span>{tests}</span>;

  return (
    <div className="leading-snug">
      <div
        ref={textRef}
        className={isExpanded ? 'break-words' : 'line-clamp-3 break-words'}
      >
        <HighlightText text={tests} highlight={highlight} />
      </div>
      {(isTruncated || isExpanded) && (
        <button
          type="button"
          onClick={() => setIsExpanded(!isExpanded)}
          className="mt-1 text-xs font-medium text-patient-name hover:underline"
        >
          {isExpanded ? 'Show less' : 'Show more'}
        </button>
      )}
    </div>
  );
};

const PAGE_SIZES = [10, 20, 50] as const;
const SEARCH_DEBOUNCE_MS = 500;

const getStatusTextColor = (status: string): string => {
  const s = (status || '').trim().toLowerCase();
  if (s.includes('approved')) return 'text-emerald-700 font-semibold';
  if (s.includes('completed')) return 'text-emerald-500 font-semibold';
  if (s.includes('in process') || s.includes('in progress') || s.includes('in-process') || s.includes('in-progress')) {
    return 'text-amber-500 font-semibold';
  }
  if (s.includes('order confirmed') || s.includes('confirmed')) return 'text-orange-500 font-semibold';
  if (s.includes('pending')) return 'text-red-600 font-semibold';
  return 'text-foreground font-semibold';
};

const LabOrder = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [rows, setRows] = useState<LabOrderListRow[]>([]);
  const [allFetchedRows, setAllFetchedRows] = useState<LabOrderListRow[]>([]);
  const { query: globalSearchQuery } = useGlobalSearch();
  const [loading, setLoading] = useState(true);
  const {
    advancedFilters,
    setAdvancedFilters,
    listSearchQuery: searchQuery,
    setListSearchQuery: setSearchQuery,
  } = useLabOrderAdvancedFilter();
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [currentUpto, setCurrentUpto] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState<(typeof PAGE_SIZES)[number]>(50);
  const [hasMore, setHasMore] = useState(false);
  const isMountedRef = useRef(true);
  const abortRef = useRef<AbortController | null>(null);

  // Global search workflow state
  const [globalSearchResults, setGlobalSearchResults] = useState<LabOrderListRow[] | null>(null);
  const [isGlobalSearching, setIsGlobalSearching] = useState(false);
  const globalSearchAbortRef = useRef<AbortController | null>(null);
  const globalSearchGenerationRef = useRef(0);

  // Edit Referred By dialog state
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [editingRow, setEditingRow] = useState<LabOrderListRow | null>(null);

  const [isNewAppointmentOpen, setIsNewAppointmentOpen] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchQuery), 400);
    return () => clearTimeout(t);
  }, [searchQuery]);

  // Trigger global search workflow when the top search bar has a query
  useEffect(() => {
    const query = globalSearchQuery.trim();
    if (!query) {
      globalSearchAbortRef.current?.abort();
      setIsGlobalSearching(false);
      setGlobalSearchResults(null);
      return;
    }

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
          action: GLOBAL_SEARCH_LAB_ORDER_ACTION,
          searchParams: query,
        };
        attachPatientNameSearchPayload(searchPayload, query);

        const { data, error } = await postToWorkflow<any>(
          GLOBAL_SEARCH_WORKFLOW_ID,
          searchPayload,
          controller.signal,
        );

        if (!isMountedRef.current || generation !== globalSearchGenerationRef.current) return;

        if (error) {
          if (error !== 'Request cancelled') {
            console.error('Lab order global search workflow error:', error);
          }
          if (generation === globalSearchGenerationRef.current) {
            setGlobalSearchResults([]);
          }
          return;
        }

        if (!data) {
          if (generation === globalSearchGenerationRef.current) {
            setGlobalSearchResults([]);
          }
          return;
        }

        const rawRows = extractGlobalSearchRawRows(data);
        const parsed = cleanParsedArray(rawRows);
        const mapped = parsed.map((item: any, i: number) => normalizeLabOrderRow(item, i));

        // Deduplicate records by unique workOrderGdid / workorderId / dealId / id
        const seenIds = new Set<string>();
        const uniqueMapped = mapped.filter((item) => {
          const key =
            item.workOrderGdid && item.workOrderGdid !== '—'
              ? `wo_${item.workOrderGdid}`
              : item.workorderId && item.workorderId !== '—'
              ? `wo_${item.workorderId}`
              : item.dealId
              ? `deal_${item.dealId}`
              : `id_${item.id}`;
          if (seenIds.has(key)) return false;
          seenIds.add(key);
          return true;
        });

        // Filter by search query in case workflow returns broad/unfiltered data
        const filtered = uniqueMapped.filter((item) =>
          matchesGlobalSearch(query, [
            item.patientLine,
            item.workorderId,
            item.workOrderGdid,
            item.dealId,
            item.patientGdid,
            item.referredBy,
            item.tests,
            item.status,
            item.ageGenderLine,
          ]),
        );

        if (generation === globalSearchGenerationRef.current) {
          setGlobalSearchResults(filtered);
        }
      } catch (err: any) {
        if (err.name === 'AbortError') return;
        console.error('Lab order global search error:', err);
        if (generation === globalSearchGenerationRef.current) {
          setGlobalSearchResults([]);
        }
      } finally {
        if (isMountedRef.current && generation === globalSearchGenerationRef.current) {
          setIsGlobalSearching(false);
        }
      }
    }, SEARCH_DEBOUNCE_MS);

    return () => {
      window.clearTimeout(timer);
      globalSearchAbortRef.current?.abort();
    };
  }, [globalSearchQuery]);

  const fetchPage = useCallback(
    async (uptoToFetch: number, search: string) => {
      if (abortRef.current) abortRef.current.abort();
      const ac = new AbortController();
      abortRef.current = ac;

      setLoading(true);
      const { rows: next, error } = await fetchLabOrderList(
        {
          limit: rowsPerPage,
          upto: uptoToFetch,
          searchParams: search.trim(),
          advancedFilters,
        },
        ac.signal,
      );

      if (!isMountedRef.current || ac.signal.aborted) return;

      setLoading(false);
      if (error) {
        toast({
          title: 'Could not load lab orders',
          description: error,
          variant: 'destructive',
        });
        setRows([]);
        setHasMore(false);
        return;
      }
      setRows(next);
      setAllFetchedRows((prev) => {
        const newMap = new Map(prev.map((r) => [r.id, r]));
        next.forEach((r) => newMap.set(r.id, r));
        return Array.from(newMap.values());
      });
      setHasMore(next.length === rowsPerPage);
      setCurrentUpto(uptoToFetch);
    },
    [toast, advancedFilters, rowsPerPage],
  );

  useEffect(() => {
    isMountedRef.current = true;
    setCurrentUpto(0);
    setRows([]);
    setAllFetchedRows([]);
    void fetchPage(0, debouncedSearch);
    return () => {
      isMountedRef.current = false;
      abortRef.current?.abort();
    };
  }, [debouncedSearch, advancedFilters, fetchPage]);

  const handlePageChange = (direction: 'next' | 'prev') => {
    let newUpto = currentUpto;
    if (direction === 'next') {
      newUpto = currentUpto + rowsPerPage;
    } else {
      newUpto = Math.max(0, currentUpto - rowsPerPage);
    }
    if ((direction === 'next' && hasMore) || direction === 'prev') {
      void fetchPage(newUpto, debouncedSearch);
    }
  };

  const currentDisplayPage = useMemo(
    () => Math.ceil((currentUpto + rowsPerPage) / rowsPerPage),
    [currentUpto, rowsPerPage],
  );

  const isGlobalSearchActive = Boolean(globalSearchQuery.trim());

  const searchHighlight = useMemo(() => {
    if (isGlobalSearchActive) return globalSearchQuery.trim();
    if (debouncedSearch.trim()) return debouncedSearch.trim();
    return '';
  }, [isGlobalSearchActive, globalSearchQuery, debouncedSearch]);

  const displayRows = useMemo(() => {
    if (isGlobalSearchActive) {
      return globalSearchResults ?? [];
    }
    return rows;
  }, [isGlobalSearchActive, globalSearchResults, rows]);

  const hasActiveFilters = useMemo(() => {
    return (
      advancedFilters.orderStatus.trim() !== '' ||
      (advancedFilters.orderDateFrom.trim() !== '' && advancedFilters.orderDateTo.trim() !== '') ||
      globalSearchQuery.trim() !== ''
    );
  }, [advancedFilters, globalSearchQuery]);

  const rangeLabel = useMemo(() => {
    if (loading && rows.length === 0) return '…';
    if (rows.length === 0) return '0 records';
    const from = currentUpto + 1;
    const to = currentUpto + rows.length;
    return `${from}–${to}`;
  }, [loading, rows.length, currentUpto]);

  const handleEditReferral = (r: LabOrderListRow) => {
    setEditingRow(r);
    setEditDialogOpen(true);
  };

  const handleReferralUpdate = async (data: ReferredByFormData) => {
    if (!editingRow?.dealId) {
      toast({
        title: 'Cannot update',
        description: 'No deal ID found for this row.',
        variant: 'destructive',
      });
      return;
    }
    const { error } = await updateLabOrderReferredBy({
      dealId: editingRow.dealId || editingRow.workOrderGdid,
      workOrderGdid: editingRow.workOrderGdid,
      referredByTitle: data.title,
      referredByName: data.name,
      referredBySurname: data.surname,
      department: data.department,
    });
    if (error) {
      toast({ title: 'Update failed', description: error, variant: 'destructive' });
      return;
    }
    toast({ title: 'Referral updated', description: 'Referred by details saved successfully.' });
    // Refresh the current page so the table reflects the update
    void fetchPage(currentUpto, debouncedSearch);
  };

  const handleResult = (r: LabOrderListRow) => {
    if (r.workOrderGdid) {
      navigate(`/lab-order/${encodeURIComponent(r.workOrderGdid)}/result`);
      return;
    }
    toast({
      title: 'Result',
      description: 'Workorder ID is missing for this record.',
      variant: 'destructive',
    });
  };

  /* Use individual fields from the selected row for pre-populating the dialog */
  const editInitialData: Partial<ReferredByFormData> = {
    title: editingRow?.referredByTitle || '',
    name: editingRow?.referredByName || '',
    surname: editingRow?.referredBySurname || '',
    department: editingRow?.referredByDepartment || '',
  };

  return (
    <MainLayout activeNavItem="laborder" showTopSearch={true}>
      <GradientHeader title="Lab Order for" onNewAppointmentClick={() => setIsNewAppointmentOpen(true)} />

      <EditReferredByDialog
        open={editDialogOpen}
        onOpenChange={setEditDialogOpen}
        initialData={editInitialData}
        onUpdate={handleReferralUpdate}
      />

      <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden p-6">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-base font-semibold text-foreground">Lab Order</h2>
          <div className="flex items-center gap-2.5">
            <SearchInput
              value={searchQuery}
              onChange={setSearchQuery}
              placeholder="Find by patient name"
              inputWidthClassName="w-full sm:w-[240px]"
            />
          </div>
        </div>

        <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-border bg-card shadow-sm">
          <div className="min-h-0 flex-1 overflow-auto">
            <Table className="[&_td]:px-2 [&_th]:px-2 [&_td]:py-3 [&_th]:py-3 [&_td]:text-sm">
              <TableHeader>
                <TableRow className="border-b border-border hover:bg-table-header bg-table-header">
                  <TableHead className="table-header-cell text-sm font-semibold text-secondary whitespace-nowrap">
                    Patient Info
                  </TableHead>
                  <TableHead className="table-header-cell text-sm font-semibold text-secondary whitespace-nowrap">
                    Workorder ID
                  </TableHead>
                  <TableHead className="table-header-cell text-sm font-semibold text-secondary whitespace-nowrap">
                    Order Date
                  </TableHead>
                  <TableHead className="table-header-cell text-sm font-semibold text-secondary whitespace-nowrap">
                    Status
                  </TableHead>
                  <TableHead className="table-header-cell text-sm font-semibold text-secondary whitespace-nowrap">
                    Waiting for Approval
                  </TableHead>
                  <TableHead className="table-header-cell text-sm font-semibold text-secondary whitespace-nowrap">
                    Approved By
                  </TableHead>
                  <TableHead className="table-header-cell text-sm font-semibold text-secondary whitespace-nowrap">
                    Referred By
                  </TableHead>
                  <TableHead className="table-header-cell text-sm font-semibold text-secondary min-w-[140px] whitespace-nowrap">
                    Tests
                  </TableHead>
                  <TableHead className="table-header-cell text-sm font-semibold text-secondary whitespace-nowrap">
                    Price
                  </TableHead>
                  <TableHead className="table-header-cell text-sm font-semibold text-secondary text-right whitespace-nowrap">
                    Actions
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading || isGlobalSearching ? (
                  <TableRow>
                    <TableCell colSpan={10} className="py-10 text-center text-muted-foreground">
                      <div className="flex justify-center">
                        <div className="h-8 w-8 animate-spin rounded-full border-b-2 border-primary" />
                      </div>
                    </TableCell>
                  </TableRow>
                ) : displayRows.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={10} className="py-10 text-center text-sm text-muted-foreground">
                      {isGlobalSearchActive
                        ? `No results for “${globalSearchQuery.trim()}”`
                        : debouncedSearch.trim()
                          ? `No lab orders found for “${debouncedSearch.trim()}”`
                          : 'No lab orders found'}
                    </TableCell>
                  </TableRow>
                ) : (
                  displayRows.map((r) => (
                    <TableRow key={r.id} className="hover:bg-table-hover">
                      <TableCell className="max-w-[200px] align-top">
                        <div className="patient-name text-sm font-semibold leading-snug">
                          <HighlightText text={r.patientLine} highlight={searchHighlight} />
                        </div>
                        <div className="mt-0.5 text-xs text-muted-foreground">{r.ageGenderLine}</div>
                      </TableCell>
                      <TableCell className="align-top text-sm text-foreground">
                        <HighlightText text={r.workorderId} highlight={searchHighlight} />
                      </TableCell>
                      <TableCell className="align-top text-sm text-foreground whitespace-nowrap">
                        <HighlightText text={r.orderDate} highlight={searchHighlight} />
                      </TableCell>
                      <TableCell className={cn('align-top text-sm', getStatusTextColor(r.status))}>
                        <HighlightText text={r.status} highlight={searchHighlight} />
                      </TableCell>
                      <TableCell className="align-top text-sm text-muted-foreground">{r.waitingApproval || '—'}</TableCell>
                      <TableCell className="align-top text-sm text-muted-foreground">{r.approvedBy || '—'}</TableCell>
                      <TableCell className="max-w-[160px] align-top text-sm text-foreground">
                        <div className="leading-snug">
                          <HighlightText text={r.referredBy} highlight={searchHighlight} />
                        </div>
                        {r.dealId || (r.patientGdid && r.patientGdid !== '0') ? (
                          <button
                            type="button"
                            className="mt-1 text-xs font-medium text-patient-name hover:underline"
                            onClick={() => handleEditReferral(r)}
                          >
                            Edit
                          </button>
                        ) : null}
                      </TableCell>
                      <TableCell className="max-w-[220px] align-top text-sm text-foreground">
                        <TestsCell tests={r.tests} highlight={searchHighlight} />
                      </TableCell>
                      <TableCell className="align-top text-sm font-medium tabular-nums text-foreground">{r.priceDisplay}</TableCell>
                      <TableCell className="align-top text-right">
                        <Button
                          type="button"
                          variant="outline"
                          className={cn(
                            'h-7 px-2.5 text-xs gap-1.5 border-coral-border text-coral hover:bg-coral-light hover:text-coral',
                            'font-semibold',
                          )}
                          onClick={() => handleResult(r)}
                        >
                          <FileText className="h-3 w-3" strokeWidth={2} />
                          Result
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>

          <div className="flex shrink-0 flex-col gap-3 border-t border-border bg-card px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <p className="text-sm text-muted-foreground">
              {isGlobalSearchActive
                ? `Showing ${displayRows.length} ${displayRows.length === 1 ? 'lab order' : 'lab orders'}`
                : `Showing records ${rangeLabel}${debouncedSearch.trim() ? ` · filtered by “${debouncedSearch.trim()}”` : ''}${hasActiveFilters ? ' · advanced search active' : ''}`}
            </p>
            <div className="flex flex-wrap items-center gap-4">
              <div className="flex items-center gap-2 text-sm text-muted-foreground hidden sm:flex">
                <span>Rows / page</span>
                <Select
                  value={String(rowsPerPage)}
                  disabled={isGlobalSearchActive}
                  onValueChange={(v) => {
                    setRowsPerPage(Number(v) as (typeof PAGE_SIZES)[number]);
                  }}
                >
                  <SelectTrigger className="h-8 w-[70px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {PAGE_SIZES.map((n) => (
                      <SelectItem key={n} value={String(n)}>
                        {n}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void fetchPage(currentUpto, debouncedSearch)}
                  disabled={loading || isGlobalSearching || isGlobalSearchActive}
                >
                  Refresh
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => handlePageChange('prev')}
                  disabled={isGlobalSearchActive || currentUpto === 0 || loading || isGlobalSearching}
                >
                  Previous
                </Button>
                <Button type="button" variant="default" size="sm" disabled className="min-w-[88px]">
                  Page {currentDisplayPage}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => handlePageChange('next')}
                  disabled={isGlobalSearchActive || !hasMore || loading || isGlobalSearching}
                >
                  Next
                </Button>
              </div>
            </div>
          </div>
        </div>
      </div>
      <NewAppointmentSheet open={isNewAppointmentOpen} onOpenChange={setIsNewAppointmentOpen} />
    </MainLayout>
  );
};

export default LabOrder;
