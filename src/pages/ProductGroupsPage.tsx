import { useCallback, useEffect, useRef, useState } from 'react';
import { List, Plus } from 'lucide-react';
import MainLayout from '@/components/layout/MainLayout';
import SearchInput from '@/components/table/SearchInput';
import ProductGroupFormDialog, {
  type ProductGroupFormMode,
} from '@/components/settings/ProductGroupFormDialog';
import ProductGroupAddProductsDialog from '@/components/settings/ProductGroupAddProductsDialog';
import ProductGroupUploadDialog from '@/components/settings/ProductGroupUploadDialog';
import SettingsListTableColGroup, {
  SETTINGS_LIST_TABLE_CLASS,
} from '@/components/settings/SettingsListTableColGroup';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { postToWorkflow, cleanParsedArray } from '@/lib/api';
import {
  PRODUCT_GROUP_GET_PRODUCT_ACTION,
  PRODUCT_GROUP_WORKFLOW_ID,
} from '@/config';

export type ProductGroupRow = {
  Group_GDID: string;
  GroupCode: string;
  GroupName: string;
  Description: string;
  Price: number;
  ActiveStatus: string;
  OrganizationName: string;
  Organization_GDID: string;
  _rowKey: string;
};

function parseGroupListFromWorkflowData(data: unknown): ProductGroupRow[] {
  if (!data || !Array.isArray(data) || data.length === 0) return [];
  const first = data[0] as Record<string, unknown>;
  const raw = first.GroupList ?? first.groupList;
  if (typeof raw !== 'string' || !raw.trim()) return [];
  try {
    const parsed = cleanParsedArray(JSON.parse(raw));
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((item, index) => {
        if (!item || typeof item !== 'object') return null;
        const o = item as Record<string, unknown>;
        const gdid = String(o.Group_GDID ?? '').trim();
        const code = String(o.GroupCode ?? '').trim();
        const name = String(o.GroupName ?? '').trim();
        const desc = String(o.Description ?? '').trim();
        const price = Number(o.Price);
        const status = String(o.ActiveStatus ?? '').trim();
        const orgName = String(o.OrganizationName ?? '').trim();
        const orgGdid = String(o.Organization_GDID ?? '').trim();
        return {
          Group_GDID: gdid,
          GroupCode: code,
          GroupName: name,
          Description: desc,
          Price: Number.isFinite(price) ? price : 0,
          ActiveStatus: status,
          OrganizationName: orgName,
          Organization_GDID: orgGdid,
          _rowKey: `${gdid}::${code}::${index}`,
        };
      })
      .filter((r): r is ProductGroupRow => r != null);
  } catch {
    return [];
  }
}

const ProductGroupsPage = () => {
  const { toast } = useToast();
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [rows, setRows] = useState<ProductGroupRow[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [formMode, setFormMode] = useState<ProductGroupFormMode>('add');
  const [editGroupGdid, setEditGroupGdid] = useState<string | null>(null);
  const [addProductsOpen, setAddProductsOpen] = useState(false);
  const [addProductsGroupGdid, setAddProductsGroupGdid] = useState<string | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);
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

  const fetchGroups = useCallback(
    async (search: string) => {
      if (!isMountedRef.current) return;
      abortRef.current?.abort();
      const ac = new AbortController();
      abortRef.current = ac;

      setIsLoading(true);
      try {
        const { data, error } = await postToWorkflow<unknown>(
          PRODUCT_GROUP_WORKFLOW_ID,
          {
            action: PRODUCT_GROUP_GET_PRODUCT_ACTION,
            searchParam: search,
          },
          ac.signal,
        );

        if (!isMountedRef.current) return;

        if (error) {
          if (error !== 'Request cancelled') {
            toast({
              title: 'Could not load product groups',
              description: typeof error === 'string' ? error : 'Please try again.',
              variant: 'destructive',
            });
          }
          return;
        }

        setRows(parseGroupListFromWorkflowData(data));
      } finally {
        if (isMountedRef.current) {
          setIsLoading(false);
        }
      }
    },
    [toast],
  );

  useEffect(() => {
    void fetchGroups(debouncedSearch);
  }, [debouncedSearch, fetchGroups]);

  const openAddProducts = (gdid: string) => {
    const id = gdid.trim();
    if (!id) return;
    setAddProductsGroupGdid(id);
    setAddProductsOpen(true);
  };

  return (
    <MainLayout activeNavItem="settings-product-groups" showTopSearch={false}>
      <div className="flex h-full flex-col overflow-hidden p-6">
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-border bg-card shadow-sm">
          <div className="flex flex-col gap-4 border-b border-border px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-xl font-semibold tracking-tight text-foreground">Product Group</h1>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 rounded-full border-coral px-3 text-xs font-semibold text-coral hover:bg-coral/10"
                onClick={() => {
                  setFormMode('add');
                  setEditGroupGdid(null);
                  setFormOpen(true);
                }}
              >
                <Plus className="mr-1 h-3.5 w-3.5" strokeWidth={2} />
                Add
              </Button>
              <button
                type="button"
                className="text-xs font-semibold text-coral underline-offset-4 hover:underline"
                onClick={() => setUploadOpen(true)}
              >
                Upload
              </button>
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

          <div className="min-h-0 flex-1 overflow-y-auto">
            <table className={SETTINGS_LIST_TABLE_CLASS}>
              <SettingsListTableColGroup
                widths={['23%', '23%', '23%', '11%', '20%']}
              />
              <thead className="sticky top-0 z-10 bg-table-header">
                <tr className="border-b border-border">
                  <th className="table-header-cell py-3 pl-6 pr-3 text-sm font-semibold">Product Info</th>
                  <th className="table-header-cell px-3 text-sm font-semibold">Product Details</th>
                  <th className="table-header-cell px-3 text-sm font-semibold">Organisation Info</th>
                  <th className="table-header-cell px-3 text-sm font-semibold">Status</th>
                  <th className="table-header-cell py-3 pl-3 pr-6 text-center text-sm font-semibold">
                    Action
                  </th>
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
                      No product groups found
                      {debouncedSearch.trim() ? ` for “${debouncedSearch.trim()}”.` : '.'}
                    </td>
                  </tr>
                ) : (
                  rows.map((row) => (
                    <tr
                      key={row._rowKey}
                      role="button"
                      tabIndex={0}
                      className="cursor-pointer border-b border-border last:border-b-0 hover:bg-muted/40"
                      onClick={() => {
                        if (!row.Group_GDID.trim()) return;
                        setFormMode('edit');
                        setEditGroupGdid(row.Group_GDID.trim());
                        setFormOpen(true);
                      }}
                      onKeyDown={(e) => {
                        if (e.key !== 'Enter' && e.key !== ' ') return;
                        e.preventDefault();
                        if (!row.Group_GDID.trim()) return;
                        setFormMode('edit');
                        setEditGroupGdid(row.Group_GDID.trim());
                        setFormOpen(true);
                      }}
                    >
                      <td className="py-4 pl-6 pr-3 align-top">
                        <div className="min-w-0 space-y-0.5">
                          <p className="text-sm font-semibold text-foreground">
                            {row.GroupCode.trim() || '—'}
                          </p>
                          <p className="text-xs text-muted-foreground">{row.GroupName.trim() || '—'}</p>
                        </div>
                      </td>
                      <td className="px-3 py-4 align-top">
                        <div className="min-w-0 space-y-0.5">
                          <p className="text-sm text-foreground">{row.Description.trim() || '—'}</p>
                          <p className="text-xs tabular-nums text-muted-foreground">
                            {row.Price.toLocaleString(undefined, {
                              minimumFractionDigits: 0,
                              maximumFractionDigits: 2,
                            })}
                          </p>
                        </div>
                      </td>
                      <td className="px-3 py-4 align-top">
                        <div className="min-w-0 space-y-0.5">
                          <p className="break-words text-xs text-muted-foreground">
                            {row.OrganizationName.trim() || '—'}
                          </p>
                          <p className="text-xs text-muted-foreground">{row.Organization_GDID.trim() || '—'}</p>
                        </div>
                      </td>
                      <td className="px-3 py-4 align-top">
                        <span className="text-sm font-semibold text-foreground">{row.ActiveStatus || '—'}</span>
                      </td>
                      <td className="py-4 pl-3 pr-6 align-top text-center">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-8 border-coral px-3 text-xs font-semibold text-coral hover:bg-coral/10"
                          onClick={(e) => {
                            e.stopPropagation();
                            openAddProducts(row.Group_GDID);
                          }}
                        >
                          <List className="mr-1.5 h-3.5 w-3.5" strokeWidth={2} />
                          Add Products
                        </Button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <ProductGroupFormDialog
        open={formOpen}
        onOpenChange={(open) => {
          setFormOpen(open);
          if (!open) setEditGroupGdid(null);
        }}
        mode={formMode}
        groupGdid={editGroupGdid}
        onSaved={() => void fetchGroups(debouncedSearch)}
      />

      <ProductGroupAddProductsDialog
        open={addProductsOpen}
        onOpenChange={(open) => {
          setAddProductsOpen(open);
          if (!open) setAddProductsGroupGdid(null);
        }}
        groupGdid={addProductsGroupGdid}
        onSaved={() => void fetchGroups(debouncedSearch)}
      />

      <ProductGroupUploadDialog
        open={uploadOpen}
        onOpenChange={setUploadOpen}
        onUploaded={() => void fetchGroups(debouncedSearch)}
      />
    </MainLayout>
  );
};

export default ProductGroupsPage;
