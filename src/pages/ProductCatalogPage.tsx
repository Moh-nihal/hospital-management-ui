import { useCallback, useEffect, useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import MainLayout from '@/components/layout/MainLayout';
import SearchInput from '@/components/table/SearchInput';
import ProductCatalogFormDialog, {
  type ProductCatalogFormMode,
} from '@/components/settings/ProductCatalogFormDialog';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { postToWorkflow, cleanParsedArray } from '@/lib/api';
import { PRODUCT_CATALOG_FETCH_ACTION, PRODUCT_CATALOG_WORKFLOW_ID } from '@/config';
import type { ProductCatalogRow } from '@/types/productCatalog';
import { isLabProductType } from '@/lib/productCatalogFormConstants';
import SettingsListTableColGroup, {
  SETTINGS_LIST_TABLE_CLASS,
} from '@/components/settings/SettingsListTableColGroup';

function stringField(o: Record<string, unknown>, ...keys: string[]): string {
  for (const k of keys) {
    const v = o[k];
    if (v != null && String(v).trim() !== '') return String(v).trim();
  }
  return '';
}

/** True if methodology / equipment / result columns have anything to show (any product type). */
function rowHasCatalogDetailFields(row: ProductCatalogRow): boolean {
  return [
    row.Methodology,
    row.TAT,
    row.Instructions,
    row.Equipment,
    row.IntegrationCode,
    row.SpecimenType,
    row.ResultUnit,
    row.ResultType,
    row.ExpectedResult,
  ].some((v) => v != null && String(v).trim() !== '');
}

function parseProductCatalogList(data: unknown): ProductCatalogRow[] {
  if (!data || !Array.isArray(data) || data.length === 0) return [];
  const first = data[0] as Record<string, unknown>;
  const tryArray = (raw: unknown): unknown[] | null => {
    if (Array.isArray(raw)) return cleanParsedArray(raw);
    if (typeof raw === 'string' && raw.trim()) {
      try {
        const p = JSON.parse(raw) as unknown;
        return Array.isArray(p) ? cleanParsedArray(p) : null;
      } catch {
        return null;
      }
    }
    return null;
  };

  /** API returns `ProductCatalog` as a JSON string (see getExistingProductCatalogue). */
  for (const key of [
    'ProductCatalog',
    'productCatalog',
    'ProductList',
    'productList',
    'Catalog',
    'Products',
  ]) {
    const arr = tryArray(first[key]);
    if (!arr) continue;
    return arr
      .map((item, index) => {
        if (!item || typeof item !== 'object') return null;
        const o = item as Record<string, unknown>;
        const gdid = stringField(o, 'Product_GDID', 'ProductGDID', 'productGDID');
        const code = stringField(o, 'ProductCode', 'productCode', 'code');
        const ptype = stringField(o, 'ProductType', 'productType');
        const name = stringField(o, 'ProductName', 'productName', 'name');
        if (!gdid && !code && !name) return null;
        return {
          Product_GDID: gdid,
          rowID: stringField(o, 'rowID', 'rowId'),
          ProductCode: code,
          ProductType: ptype,
          ProductName: name,
          Description: stringField(o, 'Description', 'description'),
          Methodology: stringField(o, 'Methodology', 'methodology'),
          TAT: stringField(o, 'TAT', 'tat'),
          Instructions: stringField(
            o,
            'Instructions',
            'PreparationInstructions',
            'preparationInstructions',
          ),
          Equipment: stringField(o, 'Equipment', 'equipment'),
          IntegrationCode: stringField(o, 'IntegrationCode', 'integrationCode'),
          SpecimenType: stringField(o, 'SpecimenType', 'specimenType'),
          ResultUnit: stringField(o, 'ResultUnit', 'ReportingUnit', 'reportingUnit', 'resultUnit'),
          ResultType: stringField(o, 'ResultType', 'resultType'),
          ExpectedResult: stringField(o, 'ExpectedResult', 'expectedResult'),
          ActiveStatus: stringField(o, 'ActiveStatus', 'activeStatus'),
          UnitRequired: stringField(o, 'UnitRequired', 'unitRequired'),
          ReportingUnit: stringField(o, 'ReportingUnit', 'reportingUnit'),
          SubGroup: stringField(o, 'SubGroup', 'subGroup'),
          IsDrug: stringField(o, 'IsDrug', 'isDrug'),
          SpecialCondition: stringField(o, 'SpecialCondition', 'specialCondition', 'NormalRange', 'normalRange'),
          NormalRange: stringField(o, 'NormalRange', 'normalRange'),
          normalRange: stringField(o, 'normalRange', 'NormalRange'),
          _rowKey: `${gdid || code || 'row'}::${index}`,
        } as ProductCatalogRow;
      })
      .filter((r): r is ProductCatalogRow => r != null);
  }
  return [];
}

const ProductCatalogPage = () => {
  const { toast } = useToast();
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [rows, setRows] = useState<ProductCatalogRow[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [formMode, setFormMode] = useState<ProductCatalogFormMode>('add');
  const [editRow, setEditRow] = useState<ProductCatalogRow | null>(null);
  const isMountedRef = useRef(true);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchQuery), 500);
    return () => clearTimeout(t);
  }, [searchQuery]);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      abortRef.current?.abort();
    };
  }, []);

  const fetchProducts = useCallback(
    async (search: string) => {
      if (!isMountedRef.current) return;
      abortRef.current?.abort();
      const ac = new AbortController();
      abortRef.current = ac;

      setIsLoading(true);
      try {
        const { data, error } = await postToWorkflow<unknown>(
          PRODUCT_CATALOG_WORKFLOW_ID,
          {
            action: PRODUCT_CATALOG_FETCH_ACTION,
            searchParam: search,
          },
          ac.signal,
        );

        if (!isMountedRef.current) return;

        if (error) {
          if (error !== 'Request cancelled') {
            toast({
              title: 'Could not load product catalog',
              description: typeof error === 'string' ? error : 'Please try again.',
              variant: 'destructive',
            });
          }
          return;
        }

        setRows(parseProductCatalogList(data));
      } finally {
        if (isMountedRef.current) {
          setIsLoading(false);
        }
      }
    },
    [toast],
  );

  useEffect(() => {
    void fetchProducts(debouncedSearch);
  }, [debouncedSearch, fetchProducts]);

  return (
    <MainLayout activeNavItem="settings-product-catalog" showTopSearch={false}>
      <div className="flex h-full flex-col overflow-hidden p-6">
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-border bg-card shadow-sm">
          <div className="flex flex-col gap-4 border-b border-border px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-xl font-semibold tracking-tight text-foreground">Product Catalog</h1>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 rounded-full border-coral px-3 text-xs font-semibold text-coral hover:bg-coral/10"
                onClick={() => {
                  setFormMode('add');
                  setEditRow(null);
                  setFormOpen(true);
                }}
              >
                <Plus className="mr-1 h-3.5 w-3.5" strokeWidth={2} />
                Add
              </Button>
            </div>
            <SearchInput
              value={searchQuery}
              onChange={setSearchQuery}
              placeholder="Find"
              inputTextClassName="text-sm"
              inputWidthClassName="w-full min-w-[200px] sm:w-[280px]"
              className="sm:max-w-[320px]"
            />
          </div>

          <div className="min-h-0 flex-1 overflow-auto">
            <table className={SETTINGS_LIST_TABLE_CLASS}>
              <SettingsListTableColGroup
                widths={['22%', '20%', '22%', '20%', '16%']}
              />
              <thead className="sticky top-0 z-10 bg-table-header">
                <tr className="border-b border-border">
                  <th className="table-header-cell py-3 pl-6 pr-3 text-sm font-semibold">Product Info</th>
                  <th className="table-header-cell px-3 text-sm font-semibold">Methodology Info</th>
                  <th className="table-header-cell px-3 text-sm font-semibold">
                    Equipment &amp; Specimen Info
                  </th>
                  <th className="table-header-cell px-3 text-sm font-semibold">Result</th>
                  <th className="table-header-cell px-3 text-sm font-semibold">Status</th>
                </tr>
              </thead>
              <tbody>
                {isLoading && rows.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-16 text-center">
                      <div className="inline-block h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                    </td>
                  </tr>
                ) : rows.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-6 py-12 text-center text-base text-muted-foreground">
                      No products found
                      {debouncedSearch.trim() ? ` for “${debouncedSearch.trim()}”.` : '.'}
                    </td>
                  </tr>
                ) : (
                  rows.map((row) => {
                    const lab = isLabProductType(row.ProductType);
                    const showDetailColumns = lab || rowHasCatalogDetailFields(row);
                    return (
                      <tr
                        key={row._rowKey}
                        role="button"
                        tabIndex={0}
                        className="cursor-pointer border-b border-border last:border-b-0 hover:bg-muted/40"
                        onClick={() => {
                          setFormMode('edit');
                          setEditRow(row);
                          setFormOpen(true);
                        }}
                        onKeyDown={(e) => {
                          if (e.key !== 'Enter' && e.key !== ' ') return;
                          e.preventDefault();
                          setFormMode('edit');
                          setEditRow(row);
                          setFormOpen(true);
                        }}
                      >
                        <td className="py-4 pl-6 pr-3 align-top">
                          <div className="flex gap-2">
                            {lab && (
                              <span
                                className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-coral"
                                aria-hidden
                              />
                            )}
                            <div className="min-w-0 space-y-0.5">
                              <p className="text-xs tabular-nums text-muted-foreground">
                                {row.ProductCode.trim() || '—'}
                              </p>
                              <p className="text-xs text-muted-foreground">
                                {row.ProductType.trim() || '—'}
                              </p>
                              <p className="text-sm font-semibold text-foreground">
                                {row.ProductName.trim() || '—'}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-4 align-top">
                          {showDetailColumns ? (
                            <div className="min-w-0 space-y-0.5 break-words text-xs text-muted-foreground">
                              <p>
                                <span className="text-muted-foreground">Methodology: </span>
                                {row.Methodology.trim() || '—'}
                              </p>
                              <p>
                                <span className="text-muted-foreground">TAT: </span>
                                {row.TAT.trim() || '—'}
                              </p>
                              <p>
                                <span className="text-muted-foreground">Instructions: </span>
                                {row.Instructions.trim() || '—'}
                              </p>
                            </div>
                          ) : (
                            <span className="text-xs text-muted-foreground">—</span>
                          )}
                        </td>
                        <td className="px-3 py-4 align-top">
                          {showDetailColumns ? (
                            <div className="min-w-0 space-y-0.5 break-words text-xs text-muted-foreground">
                              <p>
                                <span className="text-muted-foreground">Equipment: </span>
                                {row.Equipment.trim() || '—'}
                              </p>
                              <p>
                                <span className="text-muted-foreground">Integration: </span>
                                {row.IntegrationCode.trim() || '—'}
                              </p>
                              <p>
                                <span className="text-muted-foreground">Specimen: </span>
                                {row.SpecimenType.trim() || '—'}
                              </p>
                            </div>
                          ) : (
                            <span className="text-xs text-muted-foreground">—</span>
                          )}
                        </td>
                        <td className="px-3 py-4 align-top">
                          {showDetailColumns ? (
                            <div className="min-w-0 space-y-0.5 break-words text-xs text-muted-foreground">
                              <p>
                                <span className="text-muted-foreground">Result unit: </span>
                                {row.ResultUnit.trim() || '—'}
                              </p>
                              <p>
                                <span className="text-muted-foreground">Result type: </span>
                                {row.ResultType.trim() || '—'}
                              </p>
                              <p>
                                <span className="text-muted-foreground">Expected: </span>
                                {row.ExpectedResult.trim() || '—'}
                              </p>
                            </div>
                          ) : (
                            <span className="text-xs text-muted-foreground">—</span>
                          )}
                        </td>
                        <td className="px-3 py-4 align-top">
                          <span className="text-sm font-semibold text-foreground">
                            {row.ActiveStatus.trim() || '—'}
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <ProductCatalogFormDialog
        open={formOpen}
        onOpenChange={(open) => {
          setFormOpen(open);
          if (!open) setEditRow(null);
        }}
        mode={formMode}
        initialRow={formMode === 'edit' ? editRow : null}
        onSaved={() => void fetchProducts(debouncedSearch)}
      />
    </MainLayout>
  );
};

export default ProductCatalogPage;
