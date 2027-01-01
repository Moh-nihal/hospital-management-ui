import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { postToWorkflow } from '@/lib/api';
import {
  PRODUCT_GROUP_GET_HEADER_DETAILS_ACTION,
  PRODUCT_GROUP_ADD_PRODUCT_CATALOG_ACTION,
  PRODUCT_GROUP_SAVE_PRODUCTS_ACTION,
  PRODUCT_GROUP_WORKFLOW_ID,
} from '@/config';
import { cn } from '@/lib/utils';

const MANDATORY_OPTIONS = ['', 'Mandatory', 'Optional'] as const;

export type ProductGroupCatalogRow = {
  rowKey: string;
  productGdid: string;
  displayLabel: string;
  specimenType: string;
  sortOrder: number;
  activeStatus: string;
  mandatoryFlag: (typeof MANDATORY_OPTIONS)[number];
  selected: boolean;
};

function stringField(o: Record<string, unknown>, ...keys: string[]): string {
  for (const k of keys) {
    const v = o[k];
    if (v != null && String(v).trim() !== '') return String(v).trim();
  }
  return '';
}

function buildGroupHeaderLabel(name: string, code: string, gdid: string): string {
  const n = name.trim();
  const c = code.trim();
  const g = gdid.trim();
  if (n && c) return `${n} (${c})`;
  if (n && g) return `${n} (${g})`;
  if (n) return n;
  if (c) return `Group (${c})`;
  if (g) return `Group (${g})`;
  return '—';
}

function parseGroupHeaderFromWorkflow(data: unknown): { groupLabel: string; activeStatus: string } {
  const fallback = { groupLabel: '—', activeStatus: '—' };
  if (!data || !Array.isArray(data) || data.length === 0) return fallback;
  const row = data[0] as Record<string, unknown>;

  const tryJson = (raw: unknown): Record<string, unknown> | null => {
    if (typeof raw !== 'string' || !raw.trim()) return null;
    try {
      const p = JSON.parse(raw) as unknown;
      if (Array.isArray(p) && p[0] && typeof p[0] === 'object') return p[0] as Record<string, unknown>;
      if (p && typeof p === 'object') return p as Record<string, unknown>;
    } catch {
      return null;
    }
    return null;
  };

  /** `getHeaderDetails` returns `Header` as a JSON stringified array. */
  for (const key of ['Header', 'HeaderDetails', 'headerDetails', 'GroupHeader', 'Details']) {
    const nested = tryJson(row[key]);
    if (nested) {
      const name = stringField(nested, 'GroupName', 'groupName');
      const code = stringField(nested, 'GroupCode', 'groupCode');
      const gdid = stringField(nested, 'Group_GDID', 'GroupGDID', 'groupGDID');
      const status = stringField(nested, 'ActiveStatus', 'activeStatus');
      return {
        groupLabel: buildGroupHeaderLabel(name, code, gdid),
        activeStatus: status || '—',
      };
    }
  }

  const name = stringField(row, 'GroupName', 'groupName');
  const code = stringField(row, 'GroupCode', 'groupCode');
  const gdid = stringField(row, 'Group_GDID', 'GroupGDID', 'groupGDID');
  const status = stringField(row, 'ActiveStatus', 'activeStatus');
  return {
    groupLabel: buildGroupHeaderLabel(name, code, gdid),
    activeStatus: status || '—',
  };
}

function normalizeMandatory(raw: unknown): (typeof MANDATORY_OPTIONS)[number] {
  if (raw == null) return '';
  const s = String(raw).trim();
  if (!s) return '';
  const lower = s.toLowerCase();
  if (lower === 'mandatory' || s === 'Yes' || s === 'Y') return 'Mandatory';
  if (lower === 'optional' || s === 'No' || s === 'N') return 'Optional';
  if (s === 'Mandatory' || s === 'Optional') return s as 'Mandatory' | 'Optional';
  return '';
}

function mapCatalogItem(o: Record<string, unknown>, index: number): ProductGroupCatalogRow | null {
  const id = stringField(o, 'Product_GDID', 'ProductGDID', 'ProductID', 'productGDID');
  const name = stringField(o, 'ProductName', 'productName');
  const code = stringField(o, 'ProductCode', 'productCode', 'code');
  if (!id && !name && !code) return null;

  let displayLabel: string;
  if (name && code) displayLabel = `${name} (${code})`;
  else if (name && id) displayLabel = `${name} (${id})`;
  else if (name) displayLabel = name;
  else if (code) displayLabel = `Product (${code})`;
  else displayLabel = id ? `Product (${id})` : `Row ${index + 1}`;

  const specimen = stringField(o, 'SpecimenType', 'specimenType');
  const sortRaw = o.SortOrder ?? o.sortOrder;
  const sort = Number(sortRaw);
  const active = stringField(o, 'ActiveStatus', 'activeStatus') || '—';
  const mand = normalizeMandatory(
    o.MandatoryStatus ?? o.MandatoryFlag ?? o.Mandatory ?? o.IsMandatory,
  );

  const hasExplicitSelect =
    o.IsInGroup !== undefined ||
    o.InGroup !== undefined ||
    o.IsSelected !== undefined ||
    o.AlreadyInGroup !== undefined ||
    o.Checked !== undefined;
  /** Per-row flags only (not the top-level `Selected` array — that is merged separately). */
  const selected = hasExplicitSelect
    ? Boolean(o.IsInGroup ?? o.InGroup ?? o.IsSelected ?? o.AlreadyInGroup ?? o.Checked)
    : false;

  return {
    rowKey: `${id || code || 'row'}::${index}`,
    productGdid: id,
    displayLabel,
    specimenType: specimen,
    sortOrder: Number.isFinite(sort) ? sort : 0,
    activeStatus: active,
    mandatoryFlag: mand,
    selected,
  };
}

type SelectedRowOverride = {
  sortOrder: number;
  mandatoryFlag: (typeof MANDATORY_OPTIONS)[number];
};

function normProductKey(gdid: string): string {
  return gdid.trim().toLowerCase();
}

/**
 * `addProductCatalog` may return `Selected` as a JSON stringified array of rows already in the group.
 * Keyed by Product_GDID for merging into catalog rows.
 */
function parseSelectedOverridesFromWorkflow(data: unknown): Map<string, SelectedRowOverride> {
  const map = new Map<string, SelectedRowOverride>();
  if (!data || !Array.isArray(data) || data.length === 0) return map;
  const first = data[0] as Record<string, unknown>;
  const tryArray = (raw: unknown): unknown[] | null => {
    if (Array.isArray(raw)) return raw;
    if (typeof raw === 'string' && raw.trim()) {
      try {
        const p = JSON.parse(raw) as unknown;
        return Array.isArray(p) ? p : null;
      } catch {
        return null;
      }
    }
    return null;
  };

  for (const key of ['Selected', 'selected', 'ExistingSelection', 'GroupProducts', 'AssignedProducts']) {
    const arr = tryArray(first[key]);
    if (!arr) continue;
    for (const item of arr) {
      if (!item || typeof item !== 'object') continue;
      const o = item as Record<string, unknown>;
      const pid = stringField(o, 'Product_GDID', 'ProductGDID', 'productGDID');
      if (!pid) continue;
      const sortRaw = o.SortOrder ?? o.sortOrder;
      const sort = Number(sortRaw);
      const mand = normalizeMandatory(
        o.MandatoryStatus ?? o.MandatoryFlag ?? o.Mandatory ?? o.IsMandatory,
      );
      map.set(normProductKey(pid), {
        sortOrder: Number.isFinite(sort) ? sort : 0,
        mandatoryFlag: mand,
      });
    }
    break;
  }
  return map;
}

function applySelectedOverridesToCatalogRows(
  rows: ProductGroupCatalogRow[],
  selectedMap: Map<string, SelectedRowOverride>,
): ProductGroupCatalogRow[] {
  return rows.map((r) => {
    const key = normProductKey(r.productGdid);
    const ov = selectedMap.get(key);
    if (!ov) {
      return {
        ...r,
        selected: false,
        mandatoryFlag: r.mandatoryFlag || '',
        sortOrder: r.sortOrder,
      };
    }
    return {
      ...r,
      selected: true,
      sortOrder: ov.sortOrder,
      mandatoryFlag: ov.mandatoryFlag || r.mandatoryFlag || '',
    };
  });
}

function parseProductCatalogFromWorkflow(data: unknown): ProductGroupCatalogRow[] {
  if (!data || !Array.isArray(data) || data.length === 0) return [];
  const first = data[0] as Record<string, unknown>;
  const tryArray = (raw: unknown): unknown[] | null => {
    if (Array.isArray(raw)) return raw;
    if (typeof raw === 'string' && raw.trim()) {
      try {
        const p = JSON.parse(raw) as unknown;
        return Array.isArray(p) ? p : null;
      } catch {
        return null;
      }
    }
    return null;
  };

  const selectedMap = parseSelectedOverridesFromWorkflow(data);

  /** `addProductCatalog` returns `Catalog` as a JSON stringified array. */
  for (const key of ['Catalog', 'ProductCatalog', 'productCatalog', 'Products', 'ProductList']) {
    const arr = tryArray(first[key]);
    if (!arr) continue;
    const catalogRows = arr
      .map((item, i) =>
        item && typeof item === 'object' ? mapCatalogItem(item as Record<string, unknown>, i) : null,
      )
      .filter((r): r is ProductGroupCatalogRow => r != null);
    return applySelectedOverridesToCatalogRows(catalogRows, selectedMap);
  }
  return [];
}

type ProductGroupAddProductsDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Group id from the list row (`Group_GDID`). */
  groupGdid: string | null;
  onSaved?: () => void;
};

const ProductGroupAddProductsDialog = ({
  open,
  onOpenChange,
  groupGdid,
  onSaved,
}: ProductGroupAddProductsDialogProps) => {
  const { toast } = useToast();
  const [loading, setLoading] = useState(false);
  const [saveLoading, setSaveLoading] = useState(false);
  const [headerSummary, setHeaderSummary] = useState({ groupLabel: '—', activeStatus: '—' });
  const [rows, setRows] = useState<ProductGroupCatalogRow[]>([]);
  const [search, setSearch] = useState('');
  const isMounted = useRef(true);
  const fetchGenRef = useRef(0);

  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);

  const resetLocal = useCallback(() => {
    setHeaderSummary({ groupLabel: '—', activeStatus: '—' });
    setRows([]);
    setSearch('');
  }, []);

  useEffect(() => {
    if (!open) {
      resetLocal();
      return;
    }

    const gdid = groupGdid?.trim();
    if (!gdid) {
      resetLocal();
      return;
    }

    const gen = ++fetchGenRef.current;
    const ac = new AbortController();

    setLoading(true);
    setHeaderSummary({ groupLabel: '—', activeStatus: '—' });
    setRows([]);
    setSearch('');

    void (async () => {
      try {
        const [headerRes, catalogRes] = await Promise.all([
          postToWorkflow<unknown>(
            PRODUCT_GROUP_WORKFLOW_ID,
            {
              action: PRODUCT_GROUP_GET_HEADER_DETAILS_ACTION,
              group_GDID: gdid,
            },
            ac.signal,
          ),
          postToWorkflow<unknown>(
            PRODUCT_GROUP_WORKFLOW_ID,
            {
              action: PRODUCT_GROUP_ADD_PRODUCT_CATALOG_ACTION,
              group_GDID: gdid,
            },
            ac.signal,
          ),
        ]);

        if (!isMounted.current || gen !== fetchGenRef.current) return;

        if (headerRes.error && headerRes.error !== 'Request cancelled') {
          toast({
            title: 'Could not load group header',
            description: typeof headerRes.error === 'string' ? headerRes.error : 'Please try again.',
            variant: 'destructive',
          });
        }
        if (catalogRes.error && catalogRes.error !== 'Request cancelled') {
          toast({
            title: 'Could not load product catalog',
            description: typeof catalogRes.error === 'string' ? catalogRes.error : 'Please try again.',
            variant: 'destructive',
          });
        }

        if (!headerRes.error) {
          setHeaderSummary(parseGroupHeaderFromWorkflow(headerRes.data));
        }
        if (!catalogRes.error) {
          setRows(parseProductCatalogFromWorkflow(catalogRes.data));
        }
      } finally {
        if (isMounted.current && gen === fetchGenRef.current) {
          setLoading(false);
        }
      }
    })();

    return () => ac.abort();
  }, [open, groupGdid, resetLocal, toast]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const matches = !q
      ? rows
      : rows.filter(
          (r) =>
            r.displayLabel.toLowerCase().includes(q) ||
            r.productGdid.toLowerCase().includes(q) ||
            r.specimenType.toLowerCase().includes(q),
        );

    // Sort matches so that checked/selected items are at the top, preserving original order otherwise
    return [...matches].sort((a, b) => {
      if (a.selected && !b.selected) return -1;
      if (!a.selected && b.selected) return 1;
      return 0;
    });
  }, [rows, search]);

  const updateRow = useCallback(
    (rowKey: string, patch: Partial<Pick<ProductGroupCatalogRow, 'sortOrder' | 'mandatoryFlag' | 'selected'>>) => {
      setRows((prev) => prev.map((r) => (r.rowKey === rowKey ? { ...r, ...patch } : r)));
    },
    [],
  );

  const handleSave = async () => {
    const gdid = groupGdid?.trim();
    if (!gdid) {
      toast({
        title: 'Missing group',
        description: 'Close this dialog and open Add products again from a product group row.',
        variant: 'destructive',
      });
      return;
    }

    const selectedWithoutMandatory = rows.some((r) => r.selected && r.mandatoryFlag === '');
    if (selectedWithoutMandatory) {
      toast({
        title: 'Mandatory flag is required for the selected product.',
        variant: 'destructive',
      });
      return;
    }

    const selectedRows = rows.filter((r) => r.selected && r.productGdid.trim() !== '');
    const checkedIds = selectedRows.map((r) => r.productGdid.trim());
    const checkedOrder = selectedRows.map((r) => ({
      Id: r.productGdid.trim(),
      order: String(r.sortOrder),
      mandatory: r.mandatoryFlag as 'Mandatory' | 'Optional',
    }));

    setSaveLoading(true);
    try {
      const { error } = await postToWorkflow<unknown>(PRODUCT_GROUP_WORKFLOW_ID, {
        action: PRODUCT_GROUP_SAVE_PRODUCTS_ACTION,
        checkedIds,
        checkedOrder,
        Group_GDID: gdid,
      });

      if (!isMounted.current) return;

      if (error) {
        toast({
          title: 'Could not save products',
          description: typeof error === 'string' ? error : 'Please try again.',
          variant: 'destructive',
        });
        return;
      }

      toast({
        title: 'Products saved',
        description: 'Your product group selection was saved successfully.',
      });
      onSaved?.();
      onOpenChange(false);
    } finally {
      if (isMounted.current) {
        setSaveLoading(false);
      }
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={cn(
          'flex max-h-[min(90vh,880px)] w-[calc(100vw-1.5rem)] max-w-5xl flex-col gap-0 overflow-hidden p-0 sm:rounded-xl',
        )}
      >
        <DialogHeader className="space-y-0 border-b border-border px-6 py-4 pr-14 text-left">
          <DialogTitle className="sr-only">Add products to group</DialogTitle>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Group Name</p>
              <p className="mt-0.5 text-sm font-bold text-foreground">
                {loading ? '…' : headerSummary.groupLabel}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-muted-foreground">Active Status</p>
              <p className="mt-0.5 text-sm font-bold text-foreground">
                {loading ? '…' : headerSummary.activeStatus}
              </p>
            </div>
          </div>
        </DialogHeader>

        <div className="border-b border-border px-6 py-3">
          <Input
            placeholder="Search product names..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full"
            disabled={loading}
          />
        </div>

        <div className="min-h-0 flex-1 overflow-auto px-6 py-3">
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full table-auto border-collapse text-left text-sm">
              <thead className="sticky top-0 z-[1] bg-muted/80">
                <tr className="border-b border-border">
                  <th className="min-w-[14rem] px-3 py-2.5 font-semibold text-foreground">
                    Product Name
                  </th>
                  <th className="w-28 shrink-0 px-3 py-2.5 font-semibold text-foreground">Specimen Type</th>
                  <th className="w-24 shrink-0 px-3 py-2.5 font-semibold text-foreground">SortOrder</th>
                  <th className="w-28 shrink-0 px-3 py-2.5 font-semibold text-foreground">Active Status</th>
                  <th className="w-36 shrink-0 px-3 py-2.5 font-semibold text-foreground">Mandatory Flag</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={5} className="py-16 text-center">
                      <div className="inline-block h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                    </td>
                  </tr>
                ) : filteredRows.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-3 py-10 text-center text-muted-foreground">
                      No products found
                      {search.trim() ? ` for “${search.trim()}”.` : '.'}
                    </td>
                  </tr>
                ) : (
                  filteredRows.map((r) => (
                    <tr key={r.rowKey} className="border-b border-border last:border-b-0">
                      <td className="px-3 py-2 align-top">
                        <div className="flex w-full items-start gap-2">
                          <Checkbox
                            className="mt-0.5 shrink-0"
                            checked={r.selected}
                            onCheckedChange={(v) =>
                              updateRow(r.rowKey, { selected: v === true })
                            }
                            aria-label={`Select ${r.displayLabel}`}
                          />
                          <span className="min-w-0 flex-1 whitespace-normal break-words font-medium leading-snug">
                            {r.displayLabel}
                          </span>
                        </div>
                      </td>
                      <td className="px-3 py-2 align-middle text-muted-foreground">
                        {r.specimenType || '—'}
                      </td>
                      <td className="px-3 py-2 align-middle">
                        <Input
                          type="number"
                          className="h-8"
                          value={r.sortOrder}
                          onChange={(e) => {
                            const n = Number(e.target.value);
                            updateRow(r.rowKey, { sortOrder: Number.isFinite(n) ? n : 0 });
                          }}
                        />
                      </td>
                      <td className="px-3 py-2 align-middle">{r.activeStatus}</td>
                      <td className="px-3 py-2 align-middle">
                        <Select
                          value={r.mandatoryFlag || '__select__'}
                          onValueChange={(v) =>
                            updateRow(r.rowKey, {
                              mandatoryFlag: (v === '__select__' ? '' : v) as ProductGroupCatalogRow['mandatoryFlag'],
                            })
                          }
                        >
                          <SelectTrigger className="h-8">
                            <SelectValue placeholder="Select" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="__select__">Select</SelectItem>
                            <SelectItem value="Mandatory">Mandatory</SelectItem>
                            <SelectItem value="Optional">Optional</SelectItem>
                          </SelectContent>
                        </Select>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <DialogFooter className="gap-2 border-t border-border px-6 py-4 sm:justify-end">
          <Button
            type="button"
            variant="outline"
            className="border-coral text-coral hover:bg-coral/10"
            onClick={() => onOpenChange(false)}
            disabled={saveLoading}
          >
            Cancel
          </Button>
          <Button
            type="button"
            className="bg-coral text-white hover:bg-coral/90"
            onClick={() => void handleSave()}
            disabled={loading || saveLoading}
          >
            {saveLoading ? 'Saving…' : 'Save'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default ProductGroupAddProductsDialog;
