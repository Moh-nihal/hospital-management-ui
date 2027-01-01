import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { useToast } from '@/hooks/use-toast';
import { postToWorkflow } from '@/lib/api';
import {
  HEALTH_PACKAGES_GET_ALL_GROUPS_ACTION,
  HEALTH_PACKAGES_SAVE_GROUPS_ACTION,
  HEALTH_PACKAGES_WORKFLOW_ID,
} from '@/config';
import { cn } from '@/lib/utils';

/** Minimal package fields needed for this dialog (avoids circular imports). */
export type HealthPackageContextForGroups = {
  Package_GDID: string;
  PackageCode: string;
  PackageName: string;
  Price: number;
  ActiveStatus: string;
};

export type HealthPackageGroupRow = {
  Group_GDID: string;
  GroupCode: string;
  GroupName: string;
  Price: number;
  ActiveStatus: string;
  /** Stable id for selection (handles duplicate GDIDs in API). */
  _rowKey: string;
};

function parseGroupsFromWorkflowData(data: unknown): HealthPackageGroupRow[] {
  if (!data || !Array.isArray(data) || data.length === 0) return [];
  const first = data[0] as Record<string, unknown>;
  const raw = first.groups ?? first.Groups;
  if (typeof raw !== 'string' || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.map((item, index) => {
      if (!item || typeof item !== 'object') {
        return null;
      }
      const o = item as Record<string, unknown>;
      const gdid = String(o.Group_GDID ?? '').trim();
      const code = String(o.GroupCode ?? '').trim();
      const name = String(o.GroupName ?? '').trim();
      const price = Number(o.Price);
      const status = String(o.ActiveStatus ?? '').trim();
      const rowKey = `${gdid}::${code}::${index}`;
      return {
        Group_GDID: gdid,
        GroupCode: code,
        GroupName: name,
        Price: Number.isFinite(price) ? price : 0,
        ActiveStatus: status,
        _rowKey: rowKey,
      };
    }).filter((r): r is HealthPackageGroupRow => r != null);
  } catch {
    return [];
  }
}

/** IDs of groups already on the package (from getAllGroups `PackageDetails` → `ProductGroupList`). */
function parseLinkedGroupIdsFromWorkflowResponse(data: unknown): Set<string> {
  const ids = new Set<string>();
  if (!data || !Array.isArray(data) || data.length === 0) return ids;
  const first = data[0] as Record<string, unknown>;
  const raw =
    first.PackageDetails ??
    first.packageDetails ??
    first.Package_Details;
  if (typeof raw !== 'string' || !raw.trim()) return ids;
  try {
    const outer = JSON.parse(raw) as unknown;
    if (!Array.isArray(outer)) return ids;
    for (const entry of outer) {
      if (!entry || typeof entry !== 'object') continue;
      const o = entry as Record<string, unknown>;
      const pgl = o.ProductGroupList ?? o.productGroupList;
      if (typeof pgl !== 'string' || !pgl.trim()) continue;
      try {
        const products = JSON.parse(pgl) as unknown;
        if (!Array.isArray(products)) continue;
        for (const p of products) {
          if (!p || typeof p !== 'object') continue;
          const po = p as Record<string, unknown>;
          const id = String(po.id ?? po.Id ?? po.Group_GDID ?? '').trim();
          if (id) ids.add(id);
        }
      } catch {
        /* skip bad inner JSON */
      }
    }
  } catch {
    return ids;
  }
  return ids;
}

function orderGroupsWithLinkedFirst(
  rows: HealthPackageGroupRow[],
  linkedIds: Set<string>,
): HealthPackageGroupRow[] {
  const linked: HealthPackageGroupRow[] = [];
  const rest: HealthPackageGroupRow[] = [];
  for (const r of rows) {
    const id = r.Group_GDID.trim();
    if (id && linkedIds.has(id)) linked.push(r);
    else rest.push(r);
  }
  return [...linked, ...rest];
}

function formatGroupTitle(row: HealthPackageGroupRow): string {
  const name = row.GroupName.trim() || '—';
  if (row.GroupCode.trim()) {
    return `${name} (${row.GroupCode})`;
  }
  return name;
}

type HealthPackageAddGroupsDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  packageRow: HealthPackageContextForGroups | null;
  /** Called after groups are saved successfully (e.g. refetch list). */
  onSaved?: () => void;
};

const HealthPackageAddGroupsDialog = ({
  open,
  onOpenChange,
  packageRow,
  onSaved,
}: HealthPackageAddGroupsDialogProps) => {
  const { toast } = useToast();
  const [groups, setGroups] = useState<HealthPackageGroupRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [groupSearch, setGroupSearch] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const [saveLoading, setSaveLoading] = useState(false);
  const openGen = useRef(0);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(groupSearch), 300);
    return () => clearTimeout(t);
  }, [groupSearch]);

  const fetchGroups = useCallback(
    async (pkg: HealthPackageContextForGroups, signal: AbortSignal) => {
      const { data, error } = await postToWorkflow<unknown>(
        HEALTH_PACKAGES_WORKFLOW_ID,
        {
          action: HEALTH_PACKAGES_GET_ALL_GROUPS_ACTION,
          package_GDID: pkg.Package_GDID,
        },
        signal,
      );

      if (!mounted.current) return;

      if (error) {
        if (error !== 'Request cancelled') {
          toast({
            title: 'Could not load groups',
            description: typeof error === 'string' ? error : 'Please try again.',
            variant: 'destructive',
          });
        }
        setGroups([]);
        setSelectedKeys(new Set());
        return;
      }

      const rows = parseGroupsFromWorkflowData(data);
      const linkedIds = parseLinkedGroupIdsFromWorkflowResponse(data);
      const ordered = orderGroupsWithLinkedFirst(rows, linkedIds);
      setGroups(ordered);
      const preselected = new Set(
        rows
          .filter((r) => {
            const id = r.Group_GDID.trim();
            return id && linkedIds.has(id);
          })
          .map((r) => r._rowKey),
      );
      setSelectedKeys(preselected);
    },
    [toast],
  );

  useEffect(() => {
    if (!open || !packageRow) {
      return;
    }

    const gen = ++openGen.current;
    const ac = new AbortController();

    setLoading(true);
    setGroups([]);
    setGroupSearch('');
    setDebouncedQuery('');
    setSelectedKeys(new Set());

    void fetchGroups(packageRow, ac.signal).finally(() => {
      if (gen === openGen.current && mounted.current) {
        setLoading(false);
      }
    });

    return () => {
      ac.abort();
    };
  }, [open, packageRow, fetchGroups]);

  const filteredGroups = useMemo(() => {
    const q = debouncedQuery.trim().toLowerCase();
    if (!q) return groups;
    return groups.filter((g) => {
      const name = g.GroupName.toLowerCase();
      const code = g.GroupCode.toLowerCase();
      return name.includes(q) || code.includes(q);
    });
  }, [groups, debouncedQuery]);

  const toggleKey = (key: string) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleAllVisible = (checked: boolean) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (checked) {
        filteredGroups.forEach((g) => next.add(g._rowKey));
      } else {
        filteredGroups.forEach((g) => next.delete(g._rowKey));
      }
      return next;
    });
  };

  const allVisibleSelected =
    filteredGroups.length > 0 && filteredGroups.every((g) => selectedKeys.has(g._rowKey));
  const someVisibleSelected = filteredGroups.some((g) => selectedKeys.has(g._rowKey));

  const handleSave = async () => {
    if (!packageRow) return;
    const selected = groups.filter((g) => selectedKeys.has(g._rowKey));
    if (selected.length === 0) {
      toast({
        title: 'No groups selected',
        description: 'Select at least one group to continue.',
        variant: 'destructive',
      });
      return;
    }

    const checkedIds = [
      ...new Set(
        selected
          .map((g) => g.Group_GDID.trim())
          .filter(Boolean),
      ),
    ];

    const packageGdid = packageRow.Package_GDID.trim();
    if (!packageGdid) {
      toast({
        title: 'Missing package',
        description: 'Package ID is required to save groups.',
        variant: 'destructive',
      });
      return;
    }

    setSaveLoading(true);
    try {
      const { error } = await postToWorkflow(HEALTH_PACKAGES_WORKFLOW_ID, {
        action: HEALTH_PACKAGES_SAVE_GROUPS_ACTION,
        checkedIds,
        PackageGDID: packageGdid,
      });
      if (error) {
        throw new Error(typeof error === 'string' ? error : 'Save failed');
      }
      toast({
        title: 'Groups saved',
        description: `${checkedIds.length} group(s) linked to this package.`,
      });
      onSaved?.();
      onOpenChange(false);
    } catch (e) {
      toast({
        title: 'Could not save groups',
        description: e instanceof Error ? e.message : 'Please try again.',
        variant: 'destructive',
      });
    } finally {
      setSaveLoading(false);
    }
  };

  const pkg = packageRow;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={cn(
          'max-h-[min(92vh,760px)] gap-0 overflow-hidden p-0 sm:max-w-[720px]',
        )}
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        <DialogHeader className="border-b border-border bg-muted/20 px-6 py-4 text-left sm:text-left">
          <DialogTitle className="sr-only">Add groups to package</DialogTitle>
          {pkg ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:items-center sm:gap-4">
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                  Package
                </p>
                <p className="truncate text-base font-semibold text-foreground">
                  {pkg.PackageName}
                  <span className="font-medium text-muted-foreground">
                    {' '}
                    ({pkg.PackageCode})
                  </span>
                </p>
              </div>
              <div className="text-left sm:text-center">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                  Price
                </p>
                <p className="text-base font-semibold tabular-nums text-foreground">
                  {Number(pkg.Price).toLocaleString(undefined, {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}
                </p>
              </div>
              <div className="text-left sm:text-right">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                  Status
                </p>
                <p className="text-base font-medium text-foreground">{pkg.ActiveStatus}</p>
              </div>
            </div>
          ) : null}
        </DialogHeader>

        <div className="space-y-3 px-6 pt-4">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              type="search"
              value={groupSearch}
              onChange={(e) => setGroupSearch(e.target.value)}
              placeholder="Search group names..."
              className="h-10 w-full rounded-md border border-border bg-background pl-10 pr-3 text-sm text-foreground shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral/25 focus-visible:border-coral"
              autoComplete="off"
            />
          </div>
        </div>

        <div className="px-6 pb-2 pt-3">
          <div className="flex items-center gap-2 border-b border-border bg-table-header px-3 py-2 text-xs font-semibold uppercase tracking-wide text-secondary">
            <Checkbox
              checked={allVisibleSelected ? true : someVisibleSelected ? 'indeterminate' : false}
              onCheckedChange={(v) => toggleAllVisible(v === true)}
              disabled={loading || filteredGroups.length === 0}
              className="border-muted-foreground/60 data-[state=checked]:border-primary data-[state=checked]:bg-primary"
            />
            <span className="flex-1">Group</span>
            <span className="w-20 text-right">Price</span>
            <span className="w-24 text-right">Status</span>
          </div>

          <div
            className={cn(
              'max-h-[min(360px,42vh)] overflow-y-auto rounded-b-lg border border-t-0 border-border bg-card',
            )}
          >
            {loading ? (
              <div className="flex justify-center py-16">
                <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
              </div>
            ) : filteredGroups.length === 0 ? (
              <div className="px-4 py-12 text-center text-sm text-muted-foreground">
                {groups.length === 0 ? 'No groups returned from the server.' : 'No groups match your search.'}
              </div>
            ) : (
              <ul className="divide-y divide-border">
                {filteredGroups.map((row) => {
                  const checked = selectedKeys.has(row._rowKey);
                  return (
                    <li key={row._rowKey}>
                      <label
                        className={cn(
                          'flex cursor-pointer items-center gap-3 px-3 py-3 transition-colors hover:bg-muted/50',
                          checked && 'bg-coral/5',
                        )}
                      >
                        <Checkbox
                          checked={checked}
                          onCheckedChange={() => toggleKey(row._rowKey)}
                          className="border-muted-foreground/60 data-[state=checked]:border-primary data-[state=checked]:bg-primary"
                        />
                        <span className="min-w-0 flex-1 text-sm font-semibold text-foreground">
                          {formatGroupTitle(row)}
                        </span>
                        <span className="w-20 shrink-0 text-right text-sm tabular-nums text-foreground">
                          {row.Price.toLocaleString(undefined, {
                            maximumFractionDigits: 2,
                          })}
                        </span>
                        <span className="w-24 shrink-0 text-right text-sm text-muted-foreground">
                          {row.ActiveStatus || '—'}
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>

        <DialogFooter className="gap-3 border-t border-border bg-muted/25 px-6 py-4 sm:justify-center">
          <Button
            type="button"
            variant="outline"
            className="min-w-[100px] border-coral text-coral hover:bg-coral/10"
            disabled={saveLoading}
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            className="min-w-[100px] bg-coral text-white hover:bg-coral/90"
            disabled={loading || saveLoading}
            onClick={() => void handleSave()}
          >
            {saveLoading ? 'Saving…' : 'Save'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default HealthPackageAddGroupsDialog;
