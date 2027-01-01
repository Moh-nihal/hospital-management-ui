import { useEffect, useMemo, useRef, useState } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { Check, ChevronDown, ChevronUp, Loader2, Plus, Search, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  extractWorkOrderGdidFromSaveResponse,
  getWorkOrderData,
  getWorkOrderDetailsRow,
  getWorkOrderGroups,
  getWorkOrderPackages,
  mapAssignedTestsToSelectedTests,
  saveWorkOrder,
  type SaveWorkOrderAssignedTest,
  type SaveWorkOrderBody,
  type WorkOrderDetailsParsed,
  type WorkOrderCatalogChildRow,
  type WorkOrderGroupApiRow,
  type WorkOrderItemApiRow,
  type WorkOrderPackageApiRow,
} from '@/lib/workOrderWorkflow';
import { cn } from '@/lib/utils';

const formatInr = (n: number) =>
  `₹${n.toLocaleString('en-IN', { minimumFractionDigits: n % 1 === 0 ? 0 : 2, maximumFractionDigits: 2 })}`;

/** Height (px) for collapsed chip container – approx 2 rows of compact chips. */
const COLLAPSED_CHIPS_MAX_H = 64;

function newInstanceKey(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
}

export type CatalogItem = {
  id: string;
  name: string;
  subtext: string;
  price: number;
  kind: 'group' | 'package';
  apiId: string;
  code: string;
  /** Group category from catalog (e.g. Investigation). */
  category?: string;
  /** getGroups.ProductType / getPackages.ItemType → selectedTests.ItemType. */
  itemType?: string;
  /** Product sub-lines (`products`) or package included groups (`groups`). */
  subItems?: WorkOrderCatalogChildRow[];
};

function mapPackagesToCatalog(rows: WorkOrderPackageApiRow[]): CatalogItem[] {
  return rows.map((p, i) => {
    const itemType = String(p.itemType ?? '').trim();
    return {
      id: `pkg-${p.id}-${i}`,
      name: String(p.name ?? '').trim() || 'Unnamed package',
      subtext: String(p.description ?? '').trim() || 'Health package',
      price: Number(p.price) || 0,
      kind: 'package' as const,
      apiId: String(p.id),
      code: String(p.code ?? ''),
      category: 'Investigation',
      ...(itemType ? { itemType } : {}),
      ...(p.includedGroups && p.includedGroups.length > 0 ? { subItems: p.includedGroups } : {}),
    };
  });
}

function mapGroupsToCatalog(rows: WorkOrderGroupApiRow[]): CatalogItem[] {
  return rows.map((g, i) => {
    const cat = String(g.category ?? '').trim();
    const spec = String(g.specialty ?? '').trim();
    const subFromFields = [cat, spec].filter(Boolean).join(' · ');
    const desc = String(g.description ?? '').trim();
    const subtext = subFromFields || desc || '—';
    const itemType = String(g.itemType ?? '').trim();
    return {
      id: `prd-${i}-${String(g.id)}-${String(g.code)}`,
      name: String(g.name ?? '').trim() || 'Unnamed',
      subtext,
      price: Number(g.price) || 0,
      kind: 'group' as const,
      apiId: String(g.id),
      code: String(g.code ?? ''),
      category: cat || 'Investigation',
      ...(itemType ? { itemType } : {}),
      ...(g.subProducts && g.subProducts.length > 0 ? { subItems: g.subProducts } : {}),
    };
  });
}

function mergeWorkOrderHeader(
  details: WorkOrderDetailsParsed | null,
  fallback: Partial<WorkOrderDetailsParsed> | undefined,
  routeDealId: string,
): Omit<SaveWorkOrderBody, 'price' | 'assignedTests' | 'selectedTests'> {
  const d = details ?? {};
  const f = fallback ?? {};
  const deal =
    String(d.dealId ?? '').trim() ||
    String(f.dealId ?? '').trim() ||
    String(routeDealId ?? '').trim();
  return {
    patientId: String(d.patientId ?? f.patientId ?? '').trim(),
    dealId: deal,
    title: String(d.title ?? f.title ?? '').trim(),
    patientName: String(d.patientName ?? f.patientName ?? '').trim(),
    patientSurname: String(d.patientSurname ?? f.patientSurname ?? '').trim(),
    age: String(d.age ?? f.age ?? '').trim(),
    gender: String(d.gender ?? f.gender ?? '').trim(),
    appointmentSummary: String(d.appointmentSummary ?? f.appointmentSummary ?? '').trim(),
    orderDatetime: String(d.orderDatetime ?? f.orderDatetime ?? '').trim(),
    status: String(d.status ?? f.status ?? 'Pending').trim(),
  };
}

function patientLabelFromDetails(d: WorkOrderDetailsParsed): string {
  const parts = [d.title, d.patientName, d.patientSurname]
    .filter((x) => x != null && String(x).trim() !== '')
    .map((x) => String(x).trim());
  const name = parts.join(' ').replace(/\s+/g, ' ').trim();
  const pid = d.patientId != null && String(d.patientId).trim() !== '' ? String(d.patientId).trim() : '';
  if (name && pid) return `${name} (${pid})`;
  if (name) return name;
  if (pid) return `Patient (${pid})`;
  return '—';
}

type TabId = 'products' | 'packages';

type SelectedEntry = {
  key: string;
  catalogId: string;
};

export type AddBillItemsModalProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Deal ID for workflow (e.g. appointment id). */
  dealId?: string | null;
  /** Shown until getWorkOrderDetails returns (or if it fails). */
  fallbackPatientLabel: string;
  fallbackDateTimeLabel: string;
  fallbackStatus?: string;
  /** Merged with getWorkOrderDetails for saveWorkOrder when API header is missing fields. */
  workOrderHeaderFallback?: Partial<WorkOrderDetailsParsed>;
  /**
   * When set (edit / existing work order), sent as `workorderid` on getWorkOrderDetails
   * together with dealID.
   */
  workOrderId?: string | null;
  /**
   * Lines already on the bill (edit mode). Prepended before newly selected catalog items;
   * persisted rows include `itemId` (WorkOrderItem_GDID), new picks use `itemId: null`.
   */
  existingAssignedTests?: SaveWorkOrderAssignedTest[];
  /** After a successful save, when a work order id is returned, loads line items into the parent. */
  onWorkOrderLoaded?: (
    workOrderGdid: string,
    items: WorkOrderItemApiRow[],
    globalDiscountPercent?: number,
    header?: any,
  ) => void;
};

export function AddBillItemsModal({
  open,
  onOpenChange,
  dealId,
  fallbackPatientLabel,
  fallbackDateTimeLabel,
  fallbackStatus = 'Pending',
  workOrderHeaderFallback,
  workOrderId,
  existingAssignedTests = [],
  onWorkOrderLoaded,
}: AddBillItemsModalProps) {
  const [tab, setTab] = useState<TabId>('products');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<SelectedEntry[]>([]);
  const [selectedExpanded, setSelectedExpanded] = useState(false);
  const chipsRef = useRef<HTMLDivElement>(null);
  const [isChipsOverflowing, setIsChipsOverflowing] = useState(false);
  const [hiddenChipCount, setHiddenChipCount] = useState(0);

  const [products, setProducts] = useState<CatalogItem[]>([]);
  const [packages, setPackages] = useState<CatalogItem[]>([]);
  const [details, setDetails] = useState<WorkOrderDetailsParsed | null>(null);
  const [fetchLoading, setFetchLoading] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [saveLoading, setSaveLoading] = useState(false);
  /** Catalog row ids with expanded sub-item table. */
  const [expandedSubItemIds, setExpandedSubItemIds] = useState<Set<string>>(() => new Set());

  const source = tab === 'products' ? products : packages;

  const catalogById = useMemo(() => {
    const m = new Map<string, CatalogItem>();
    for (const p of products) m.set(p.id, p);
    for (const p of packages) m.set(p.id, p);
    return m;
  }, [products, packages]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return source;
    return source.filter(
      (item) =>
        item.name.toLowerCase().includes(q) || item.subtext.toLowerCase().includes(q),
    );
  }, [query, source]);

  const total = useMemo(() => {
    const existingSum = existingAssignedTests.reduce((s, t) => s + t.price * t.quantity, 0);
    const selSum = selected.reduce((sum, entry) => {
      const item = catalogById.get(entry.catalogId);
      return sum + (item?.price ?? 0);
    }, 0);
    return existingSum + selSum;
  }, [existingAssignedTests, selected, catalogById]);

  const catalogIdsInSelection = useMemo(() => {
    return new Set(selected.map((s) => s.catalogId));
  }, [selected]);

  const displayPatient =
    details != null ? patientLabelFromDetails(details) : fallbackPatientLabel;
  const displayDateTime = details?.orderDatetime?.trim() || fallbackDateTimeLabel;
  const displayStatus = details?.status?.trim() || fallbackStatus;

  const addOne = (catalogId: string) => {
    setSelected((prev) => [...prev, { key: newInstanceKey(), catalogId }]);
  };

  const removeInstance = (key: string) => {
    setSelected((prev) => prev.filter((e) => e.key !== key));
  };



  const toggleSubItemsExpanded = (catalogId: string) => {
    setExpandedSubItemIds((prev) => {
      const next = new Set(prev);
      if (next.has(catalogId)) next.delete(catalogId);
      else next.add(catalogId);
      return next;
    });
  };



  useEffect(() => {
    if (open) {
      setQuery('');
    } else {
      setSelected([]);
      setSelectedExpanded(false);
      setProducts([]);
      setPackages([]);
      setDetails(null);
      setFetchError(null);
      setFetchLoading(false);
      setSaveLoading(false);
      setExpandedSubItemIds(new Set());
    }
  }, [open]);

  // Detect when chips overflow the 2-line height limit
  useEffect(() => {
    if (selectedExpanded) {
      setIsChipsOverflowing(false);
      return;
    }
    const el = chipsRef.current;
    if (!el) {
      setIsChipsOverflowing(false);
      setHiddenChipCount(0);
      return;
    }
    const raf = requestAnimationFrame(() => {
      const overflow = el.scrollHeight > el.clientHeight + 2;
      setIsChipsOverflowing(overflow);
      if (overflow) {
        const maxH = el.clientHeight;
        const chips = el.children;
        let count = 0;
        for (let i = 0; i < chips.length; i++) {
          const chip = chips[i] as HTMLElement;
          if (chip.offsetTop + chip.offsetHeight > maxH + 2) count++;
        }
        setHiddenChipCount(count);
      } else {
        setHiddenChipCount(0);
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [selected, selectedExpanded]);

  // Auto-collapse when all items removed
  useEffect(() => {
    if (selected.length === 0) setSelectedExpanded(false);
  }, [selected.length]);

  useEffect(() => {
    if (!open) return;
    const id = dealId?.trim();
    if (!id) {
      setFetchLoading(false);
      setFetchError('Missing deal ID');
      setProducts([]);
      setPackages([]);
      setDetails(null);
      return;
    }

    const ac = new AbortController();
    let cancelled = false;

    const run = async () => {
      setFetchLoading(true);
      setFetchError(null);

      try {
        const [pkgRes, grpRes, detRes] = await Promise.all([
          getWorkOrderPackages(id, ac.signal),
          getWorkOrderGroups(id, ac.signal),
          getWorkOrderDetailsRow(id, ac.signal, workOrderId),
        ]);

        if (cancelled) return;

        const errs = [pkgRes.error, grpRes.error, detRes.error].filter(Boolean) as string[];
        if (errs.length > 0) {
          setFetchError(errs.join(' · '));
        }

        setPackages(mapPackagesToCatalog(pkgRes.items));
        setProducts(mapGroupsToCatalog(grpRes.items));
        setExpandedSubItemIds(new Set());
        setDetails(detRes.details);
      } catch (e) {
        if (cancelled || ac.signal.aborted) return;
        setFetchError(e instanceof Error ? e.message : 'Failed to load work order');
      } finally {
        if (!cancelled) setFetchLoading(false);
      }
    };

    void run();

    return () => {
      cancelled = true;
      ac.abort();
    };
  }, [open, dealId, workOrderId]);

  /** New lines from the catalog only (`itemId: null`). Parent merges with existing rows. */
  const buildNewAssignedTestsFromSelection = (): SaveWorkOrderAssignedTest[] => {
    const out: SaveWorkOrderAssignedTest[] = [];
    for (const s of selected) {
      const item = catalogById.get(s.catalogId);
      if (!item) continue;
      const itemType = item.itemType?.trim() || '';
      out.push({
        type: item.kind,
        id: item.apiId,
        code: item.code,
        name: item.name,
        quantity: 1,
        price: item.price,
        itemId: null,
        category: item.category?.trim() || 'Investigation',
        ...(itemType ? { itemType } : {}),
      });
    }
    return out;
  };

  const catalogExtrasForSelectedTests = () => {
    const categoryByItemId: Record<string, string> = {};
    const itemTypeByItemId: Record<string, string> = {};
    for (const item of catalogById.values()) {
      const apiId = String(item.apiId ?? '').trim();
      if (!apiId) continue;
      if (item.category?.trim()) categoryByItemId[apiId] = item.category.trim();
      if (item.itemType?.trim()) itemTypeByItemId[apiId] = item.itemType.trim();
    }
    return { categoryByItemId, itemTypeByItemId };
  };

  const handleGenerateBill = async () => {
    const id = dealId?.trim();
    if (!id) {
      toast.error('Missing deal ID');
      return;
    }
    const headerBase = mergeWorkOrderHeader(details, workOrderHeaderFallback, id);
    const newTests = buildNewAssignedTestsFromSelection();
    if (newTests.length === 0) {
      toast.error('Select at least one item to add');
      return;
    }
    const assignedTests = [...existingAssignedTests, ...newTests];
    const selectedTests = mapAssignedTestsToSelectedTests(
      newTests,
      headerBase,
      catalogExtrasForSelectedTests(),
    );
    const priceSum = assignedTests.reduce((s, t) => s + t.price * t.quantity, 0);
    const wo = workOrderId?.trim() ?? '';
    const body: SaveWorkOrderBody = {
      ...headerBase,
      price: String(priceSum),
      assignedTests,
      selectedTests,
      ...(wo ? { workOrderId: wo, workorderid: wo } : {}),
    };

    setSaveLoading(true);
    try {
      const res = await saveWorkOrder(id, body);
      if (res.error) {
        toast.error(res.error);
        return;
      }
      const gdidFromResponse = extractWorkOrderGdidFromSaveResponse(res.data)?.trim() ?? '';
      const woKnown = workOrderId?.trim() ?? '';
      /** Prefer id we are already editing so refresh always hits getWorkOrderData(workOrderGDID). */
      const gdid = (woKnown || gdidFromResponse) || null;

      if (gdid && onWorkOrderLoaded) {
        const { items, error: loadErr, globalDiscountPercent, header } = await getWorkOrderData(gdid, undefined, {
          dealId: id,
          skipBillListDiscountFallback: true,
        });
        if (loadErr) {
          toast.error(loadErr);
        } else {
          onWorkOrderLoaded(gdid, items, globalDiscountPercent, header);
          if (items.length === 0) {
            toast.message('Bill saved. No line items returned yet — try View bill from the list.');
          } else {
            toast.success('Work order saved');
          }
        }
      } else {
        toast.success('Work order saved');
        if (!gdid && onWorkOrderLoaded) {
          toast.message('Could not read work order id from the response. Use View bill when it appears in the list.');
        }
      }
      onOpenChange(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Failed to save work order');
    } finally {
      setSaveLoading(false);
    }
  };

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay
          className={cn(
            'fixed inset-0 z-[100] bg-slate-900/55 backdrop-blur-sm',
            'data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0',
          )}
        />
        <DialogPrimitive.Content
          className={cn(
            'fixed left-1/2 top-1/2 z-[101] flex min-h-0 max-h-[min(90vh,820px)] w-[calc(100vw-1.5rem)] max-w-2xl -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl border border-border/60 bg-card p-0 shadow-[0_24px_80px_-12px_rgba(15,23,42,0.35)] duration-200',
            'data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95',
            'sm:w-[calc(100vw-2rem)] md:max-w-3xl',
          )}
          onOpenAutoFocus={(e) => e.preventDefault()}
        >
          {/* Header */}
          <div className="relative shrink-0 border-b border-border/70 bg-gradient-to-b from-muted/40 to-card px-4 pb-4 pt-5 sm:px-6 sm:pb-5 sm:pt-6">
            <DialogPrimitive.Close
              type="button"
              className="absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-xl text-muted-foreground transition-all hover:bg-muted hover:text-foreground active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 sm:right-4 sm:top-4"
              aria-label="Close"
            >
              <X className="h-5 w-5" strokeWidth={2} />
            </DialogPrimitive.Close>

            <div className="grid grid-cols-1 gap-4 pr-10 sm:grid-cols-3 sm:items-center sm:gap-3 sm:pr-12">
              <div className="min-w-0 sm:col-span-1">
                <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">Patient</p>
                <p className="mt-0.5 truncate text-base font-bold tracking-tight text-foreground sm:text-lg">
                  {displayPatient}
                </p>
              </div>
              <div className="min-w-0 text-left sm:col-span-1 sm:text-center">
                <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">Date</p>
                <p className="mt-0.5 text-sm font-semibold text-foreground sm:text-base">{displayDateTime}</p>
              </div>
              <div className="flex min-w-0 flex-col items-start sm:col-span-1 sm:items-end">
                <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">Status</p>
                <span
                  className={cn(
                    'mt-1.5 inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold',
                    'bg-amber-100 text-amber-900 ring-1 ring-amber-200/80',
                    'dark:bg-amber-950/50 dark:text-amber-100 dark:ring-amber-800/60',
                  )}
                >
                  {displayStatus}
                </span>
              </div>
            </div>
          </div>

          {/* Selected items */}
          <div className="shrink-0 border-b border-border/50 bg-muted/20 px-4 py-2.5 sm:px-6">
            <h3 className="text-sm font-bold text-foreground">Selected Items</h3>
            {selected.length > 0 && (
              <div className="mt-2">
                <div
                  ref={chipsRef}
                  className={cn(
                    'flex flex-wrap gap-1.5',
                    selectedExpanded
                      ? 'overflow-y-auto pr-1 [scrollbar-width:thin] [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-track]:rounded-full [&::-webkit-scrollbar-track]:bg-muted/50 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-border'
                      : 'overflow-hidden',
                  )}
                  style={{ maxHeight: selectedExpanded ? 176 : COLLAPSED_CHIPS_MAX_H }}
                >
                  {selected.map((entry) => {
                    const item = catalogById.get(entry.catalogId);
                    const label = item?.name ?? entry.catalogId;
                    return (
                      <span
                        key={entry.key}
                        className="inline-flex max-w-[260px] items-center gap-1 rounded-md bg-rose-50 px-2 py-1 text-xs font-medium text-rose-950 ring-1 ring-rose-200/90 sm:max-w-[340px] dark:bg-rose-950/40 dark:text-rose-50 dark:ring-rose-800/60"
                      >
                        <span className="truncate">{label}</span>
                        <button
                          type="button"
                          onClick={() => removeInstance(entry.key)}
                          className="flex shrink-0 rounded p-0.5 text-rose-800 transition-colors hover:bg-rose-200/80 hover:text-rose-950 dark:text-rose-200 dark:hover:bg-rose-900/60 dark:hover:text-white"
                          aria-label={`Remove ${label}`}
                        >
                          <X className="h-3 w-3" strokeWidth={2.5} />
                        </button>
                      </span>
                    );
                  })}
                </div>
                {(isChipsOverflowing || selectedExpanded) && (
                  <button
                    type="button"
                    onClick={() => setSelectedExpanded((e) => !e)}
                    className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-teal-600 transition-colors hover:text-teal-700 dark:text-teal-400 dark:hover:text-teal-300"
                  >
                    {selectedExpanded ? (
                      <>
                        Show less
                        <ChevronUp className="h-3.5 w-3.5" aria-hidden />
                      </>
                    ) : (
                      <>
                        +{hiddenChipCount} more
                        <ChevronDown className="h-3.5 w-3.5" aria-hidden />
                      </>
                    )}
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Search */}
          <div className="shrink-0 border-b border-border/50 px-4 py-4 sm:px-6">
            <label htmlFor="add-items-search" className="sr-only">
              Search tests, packages or categories
            </label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden
              />
              <input
                id="add-items-search"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search tests, packages or categories..."
                disabled={fetchLoading}
                className={cn(
                  'h-11 w-full rounded-xl border border-input bg-background pl-10 pr-4 text-sm shadow-sm transition-all',
                  'placeholder:text-muted-foreground/70',
                  'focus-visible:border-primary focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/15',
                  fetchLoading && 'cursor-not-allowed opacity-60',
                )}
              />
            </div>
          </div>

          {/* Tabs */}
          <div className="shrink-0 border-b border-border/50 px-4 sm:px-6">
            <div className="flex bg-muted/50" role="tablist" aria-label="Catalog type">
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'products'}
                disabled={fetchLoading}
                className={cn(
                  'relative flex-1 border-b-2 px-4 py-3 text-sm font-semibold transition-colors',
                  tab === 'products'
                    ? '-mb-px border-primary bg-card text-primary'
                    : 'border-transparent text-muted-foreground hover:text-foreground',
                  fetchLoading && 'pointer-events-none opacity-70',
                )}
                onClick={() => setTab('products')}
              >
                Products
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'packages'}
                disabled={fetchLoading}
                className={cn(
                  'relative flex-1 border-b-2 px-4 py-3 text-sm font-semibold transition-colors',
                  tab === 'packages'
                    ? '-mb-px border-primary bg-card text-primary'
                    : 'border-transparent text-muted-foreground hover:text-foreground',
                  fetchLoading && 'pointer-events-none opacity-70',
                )}
                onClick={() => setTab('packages')}
              >
                Health Package
              </button>
            </div>
          </div>

          {fetchError ? (
            <div className="shrink-0 border-b border-destructive/30 bg-destructive/10 px-4 py-2 text-sm text-destructive sm:px-6">
              {fetchError}
            </div>
          ) : null}

          {/* Scrollable list */}
          <div
            className={cn(
              'min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6',
              '[&::-webkit-scrollbar]:w-2 [&::-webkit-scrollbar-track]:rounded-full [&::-webkit-scrollbar-track]:bg-muted/40',
              '[&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-border [&::-webkit-scrollbar-thumb]:hover:bg-muted-foreground/35',
            )}
          >
            {fetchLoading ? (
              <div className="flex flex-col items-center justify-center gap-3 py-20 text-muted-foreground">
                <Loader2 className="h-10 w-10 animate-spin text-primary" aria-hidden />
                <p className="text-sm font-medium">Loading catalog…</p>
              </div>
            ) : filtered.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 text-center">
                <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-muted/60 ring-1 ring-border/60">
                  <Search className="h-7 w-7 text-muted-foreground" strokeWidth={1.5} />
                </div>
                <p className="text-base font-semibold text-foreground">No items found</p>
                <p className="mt-1 max-w-xs text-sm text-muted-foreground">
                  Try another search term or switch tabs to browse packages.
                </p>
              </div>
            ) : (
              <ul className="flex flex-col gap-3">
                {filtered.map((item) => {
                  const isSelected = catalogIdsInSelection.has(item.id);
                  const subs = item.subItems;
                  const hasSubs = subs != null && subs.length > 0;
                  const subOpen = expandedSubItemIds.has(item.id);
                  const showTatCol = hasSubs && subs.some((s) => s.tat);
                  const subToggleLabel =
                    tab === 'packages' ? 'View Included Items' : 'View Sub Items';
                  const addLabel = tab === 'packages' ? 'Add Package' : 'Add';
                  return (
                    <li key={item.id}>
                      <article
                        className={cn(
                          'relative flex flex-col gap-3 rounded-xl border border-border/60 bg-card p-4 pt-5 shadow-sm transition-all duration-200',
                          'hover:-translate-y-0.5 hover:border-primary/20 hover:shadow-md',
                        )}
                      >
                        {isSelected ? (
                          <div
                            className="absolute right-3 top-3 flex h-6 w-6 items-center justify-center rounded-full bg-emerald-500 text-white shadow-sm ring-2 ring-card"
                            aria-hidden
                          >
                            <Check className="h-3.5 w-3.5" strokeWidth={3} />
                          </div>
                        ) : null}
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
                          <div className="min-w-0 flex-1 pr-8 sm:pr-2">
                            <h3 className="font-semibold leading-snug text-foreground">{item.name}</h3>
                            <p className="mt-1 text-sm text-muted-foreground">{item.subtext}</p>
                          </div>
                          <div className="flex flex-wrap items-center gap-3 sm:shrink-0">
                            <span className="text-sm font-bold tabular-nums text-rose-700 dark:text-rose-400">
                              {formatInr(item.price)}
                            </span>
                            <Button
                              type="button"
                              size="sm"
                              className="h-9 rounded-lg px-3 font-semibold shadow-sm transition-transform active:scale-[0.98]"
                              onClick={() => addOne(item.id)}
                            >
                              <Plus className="h-4 w-4" strokeWidth={2.5} aria-hidden />
                              {addLabel}
                            </Button>
                          </div>
                        </div>
                        {hasSubs ? (
                          <div className="border-t border-border/50 pt-3">
                            <button
                              type="button"
                              onClick={() => toggleSubItemsExpanded(item.id)}
                              className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary transition-colors hover:text-primary/80"
                              aria-expanded={subOpen}
                            >
                              {subToggleLabel}
                              {subOpen ? (
                                <ChevronUp className="h-4 w-4 shrink-0" aria-hidden />
                              ) : (
                                <ChevronDown className="h-4 w-4 shrink-0" aria-hidden />
                              )}
                            </button>
                            {subOpen ? (
                              <div className="mt-3 overflow-hidden rounded-lg border border-border/60 bg-muted/20">
                                <div className="overflow-x-auto">
                                  <table className="w-full min-w-[280px] text-left text-sm">
                                    <thead>
                                      <tr className="border-b border-border/60 bg-muted/50">
                                        <th className="px-3 py-2 font-semibold text-foreground">
                                          Item Name
                                        </th>
                                        <th className="px-3 py-2 font-semibold text-foreground">CODE</th>
                                        {showTatCol ? (
                                          <th className="px-3 py-2 font-semibold text-foreground">TAT</th>
                                        ) : null}
                                        <th className="px-3 py-2 text-right font-semibold text-foreground">
                                          Price
                                        </th>
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {subs.map((row, idx) => (
                                        <tr
                                          key={`${row.id}-${idx}`}
                                          className="border-b border-border/40 last:border-b-0"
                                        >
                                          <td className="max-w-[200px] px-3 py-2 font-medium text-foreground">
                                            <span className="line-clamp-2">{row.name}</span>
                                          </td>
                                          <td className="whitespace-nowrap px-3 py-2 text-muted-foreground">
                                            {row.code || '—'}
                                          </td>
                                          {showTatCol ? (
                                            <td className="max-w-[120px] px-3 py-2 text-muted-foreground">
                                              {row.tat ?? '—'}
                                            </td>
                                          ) : null}
                                          <td className="whitespace-nowrap px-3 py-2 text-right font-medium tabular-nums text-rose-700 dark:text-rose-400">
                                            {formatInr(row.price)}
                                          </td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              </div>
                            ) : null}
                          </div>
                        ) : null}
                      </article>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {/* Sticky footer */}
          <div className="shrink-0 border-t border-border/70 bg-card/95 px-4 py-4 shadow-[0_-8px_24px_-8px_rgba(15,23,42,0.08)] backdrop-blur-sm supports-[backdrop-filter]:bg-card/85 sm:px-6">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-base font-bold tabular-nums text-foreground">
                  Total Price <span className="text-foreground">{formatInr(total)}</span>
                </p>
              </div>
              <Button
                type="button"
                size="lg"
                disabled={saveLoading || fetchLoading || !dealId?.trim()}
                className="h-11 w-full rounded-xl bg-primary font-semibold shadow-lg shadow-primary/25 transition-all hover:bg-primary/90 hover:shadow-primary/35 sm:w-auto sm:min-w-[160px] disabled:opacity-60"
                onClick={() => void handleGenerateBill()}
              >
                {saveLoading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                    Saving…
                  </>
                ) : (
                  'Generate Bill'
                )}
              </Button>
            </div>
          </div>

          <DialogPrimitive.Title className="sr-only">Add tests and products to bill</DialogPrimitive.Title>
          <DialogPrimitive.Description className="sr-only">
            Search catalog, add items, then generate bill.
          </DialogPrimitive.Description>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
