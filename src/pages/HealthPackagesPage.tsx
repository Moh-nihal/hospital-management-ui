import { useCallback, useEffect, useRef, useState } from 'react';
import { List, Plus } from 'lucide-react';
import MainLayout from '@/components/layout/MainLayout';
import SearchInput from '@/components/table/SearchInput';
import HealthPackageFormDialog, {
  type HealthPackageFormMode,
} from '@/components/settings/HealthPackageFormDialog';
import HealthPackageAddGroupsDialog from '@/components/settings/HealthPackageAddGroupsDialog';
import SettingsListTableColGroup, {
  SETTINGS_LIST_TABLE_CLASS,
} from '@/components/settings/SettingsListTableColGroup';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { postToWorkflow, cleanParsedArray } from '@/lib/api';
import {
  HEALTH_PACKAGES_FETCH_ACTION,
  HEALTH_PACKAGES_WORKFLOW_ID,
} from '@/config';

export interface HealthPackageRow {
  Package_GDID: string;
  Type: string;
  PackageCode: string;
  PackageName: string;
  Description?: string;
  Price: number;
  ActiveStatus: string;
  OrganizationName: string;
  Organization_GDID: string;
}

function parseHealthPackagesFromWorkflowData(data: unknown): HealthPackageRow[] {
  if (!data || !Array.isArray(data) || data.length === 0) return [];
  const first = data[0] as Record<string, unknown>;
  const raw = first.Packages ?? first.packages;
  if (typeof raw !== 'string' || !raw.trim()) return [];
  try {
    const parsed = cleanParsedArray(JSON.parse(raw));
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((p): p is HealthPackageRow => p != null && typeof p === 'object');
  } catch {
    return [];
  }
}

const HealthPackagesPage = () => {
  const { toast } = useToast();
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [packages, setPackages] = useState<HealthPackageRow[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [formMode, setFormMode] = useState<HealthPackageFormMode>('add');
  const [editPackageGdid, setEditPackageGdid] = useState<string | null>(null);
  const [groupsDialogOpen, setGroupsDialogOpen] = useState(false);
  const [groupsPackage, setGroupsPackage] = useState<HealthPackageRow | null>(null);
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

  const fetchPackages = useCallback(
    async (search: string) => {
      if (!isMountedRef.current) return;
      abortRef.current?.abort();
      const ac = new AbortController();
      abortRef.current = ac;

      setIsLoading(true);
      try {
        const { data, error } = await postToWorkflow<unknown>(
          HEALTH_PACKAGES_WORKFLOW_ID,
          {
            action: HEALTH_PACKAGES_FETCH_ACTION,
            searchParam: search,
          },
          ac.signal,
        );

        if (!isMountedRef.current) return;

        if (error) {
          if (error !== 'Request cancelled') {
            toast({
              title: 'Could not load packages',
              description: typeof error === 'string' ? error : 'Please try again.',
              variant: 'destructive',
            });
          }
          return;
        }

        setPackages(parseHealthPackagesFromWorkflowData(data));
      } finally {
        if (isMountedRef.current) {
          setIsLoading(false);
        }
      }
    },
    [toast],
  );

  useEffect(() => {
    void fetchPackages(debouncedSearch);
  }, [debouncedSearch, fetchPackages]);

  const openAddForm = () => {
    setFormMode('add');
    setEditPackageGdid(null);
    setFormOpen(true);
  };

  const openEditForm = (pkg: HealthPackageRow) => {
    setFormMode('edit');
    setEditPackageGdid(pkg.Package_GDID);
    setFormOpen(true);
  };

  const openGroupsDialog = (pkg: HealthPackageRow) => {
    setGroupsPackage(pkg);
    setGroupsDialogOpen(true);
  };

  return (
    <MainLayout activeNavItem="settings-health-packages" showTopSearch={false}>
      <div className="flex h-full flex-col overflow-hidden p-6">
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-border bg-card shadow-sm">
          <div className="flex flex-col gap-4 border-b border-border px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-xl font-semibold tracking-tight text-foreground">HealthPackages</h1>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 rounded-full border-coral px-3 text-xs font-semibold text-coral hover:bg-coral/10"
                onClick={openAddForm}
              >
                <Plus className="mr-1 h-3.5 w-3.5" strokeWidth={2} />
                Add
              </Button>
            </div>
            <SearchInput
              value={searchQuery}
              onChange={setSearchQuery}
              placeholder="search by package name"
              inputTextClassName="text-sm"
              inputWidthClassName="w-full min-w-[200px] sm:w-[280px]"
              className="sm:max-w-[320px]"
            />
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto">
            <table className={SETTINGS_LIST_TABLE_CLASS}>
              <SettingsListTableColGroup widths={['30%', '14%', '28%', '28%']} />
              <thead className="sticky top-0 z-10 bg-table-header">
                <tr className="border-b border-border">
                  <th className="table-header-cell py-3 pl-6 pr-3 text-sm font-semibold">Package</th>
                  <th className="table-header-cell px-3 text-sm font-semibold">Price</th>
                  <th className="table-header-cell px-3 text-sm font-semibold">Status &amp; organization</th>
                  <th className="table-header-cell py-3 pl-3 pr-6 text-center text-sm font-semibold">
                    Action
                  </th>
                </tr>
              </thead>
              <tbody>
                {isLoading && packages.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-16 text-center">
                      <div className="inline-block h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                    </td>
                  </tr>
                ) : packages.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-6 py-12 text-center text-base text-muted-foreground">
                      No health packages found
                      {debouncedSearch.trim() ? ` for “${debouncedSearch.trim()}”.` : '.'}
                    </td>
                  </tr>
                ) : (
                  packages.map((pkg) => (
                    <tr
                      key={pkg.Package_GDID}
                      role="button"
                      tabIndex={0}
                      className="border-b border-border last:border-b-0 cursor-pointer hover:bg-muted/40"
                      onClick={() => openEditForm(pkg)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          openEditForm(pkg);
                        }
                      }}
                    >
                      <td className="py-4 pl-6 pr-3 align-top">
                        <div className="min-w-0 space-y-1">
                          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                            {pkg.Type || 'package'}
                          </p>
                          <p className="text-sm font-semibold text-foreground">{pkg.PackageCode}</p>
                          <p className="break-words text-sm text-foreground">{pkg.PackageName}</p>
                        </div>
                      </td>
                      <td className="px-3 py-4 align-top">
                        <span className="text-sm tabular-nums text-foreground">
                          {Number(pkg.Price).toLocaleString(undefined, {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}
                        </span>
                      </td>
                      <td className="px-3 py-4 align-top">
                        <div className="min-w-0 space-y-1">
                          <p className="text-sm font-semibold text-foreground">{pkg.ActiveStatus}</p>
                          <p className="break-words text-xs text-muted-foreground">{pkg.OrganizationName}</p>
                          <p className="text-xs text-muted-foreground">ID {pkg.Organization_GDID}</p>
                        </div>
                      </td>
                      <td className="py-4 pl-3 pr-6 align-top text-center">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-8 border-coral px-3 text-xs font-semibold text-coral hover:bg-coral/10"
                          onClick={(e) => {
                            e.stopPropagation();
                            openGroupsDialog(pkg);
                          }}
                        >
                          <List className="mr-1.5 h-3.5 w-3.5" strokeWidth={2} />
                          Add Groups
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

      <HealthPackageFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        mode={formMode}
        packageGdid={editPackageGdid}
        onSaved={() => void fetchPackages(debouncedSearch)}
      />

      <HealthPackageAddGroupsDialog
        open={groupsDialogOpen}
        onOpenChange={(open) => {
          setGroupsDialogOpen(open);
          if (!open) setGroupsPackage(null);
        }}
        packageRow={groupsPackage}
        onSaved={() => void fetchPackages(debouncedSearch)}
      />
    </MainLayout>
  );
};

export default HealthPackagesPage;
