import { useCallback, useEffect, useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import { Link } from 'react-router-dom';
import MainLayout from '@/components/layout/MainLayout';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { postToWorkflow, cleanParsedArray } from '@/lib/api';
import { STOCK_ADJUSTMENT_WORKFLOW_ID } from '@/config';
import StartNewProcessDialog from '@/components/settings/StartNewProcessDialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import SettingsListTableColGroup, {
  SETTINGS_LIST_TABLE_CLASS,
} from '@/components/settings/SettingsListTableColGroup';

export type StockAdjustmentRow = {
  ProcessID: string;
  StartedOn: string;
  ReconciledOn: string;
  CompletedOn: string;
  Racks: string;
  TotalItems: string;
  DiscrepancyLevel: string;
  Status: string;
  AssignedTo: string;
  _rowKey: string;
};

function parseProcessListFromWorkflowData(data: unknown): StockAdjustmentRow[] {
  if (!data || !Array.isArray(data) || data.length === 0) return [];
  const first = data[0] as Record<string, unknown>;
  const raw = first.Out ?? first.out ?? first.ProcessList ?? first.processList;
  if (typeof raw !== 'string' || !raw.trim()) return [];
  try {
    const parsed = cleanParsedArray(JSON.parse(raw));
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((item, index) => {
        if (!item || typeof item !== 'object') return null;
        const o = item as Record<string, unknown>;
        const processId = String(o.ProcessID ?? '').trim();
        return {
          ProcessID: processId,
          StartedOn: String(o.StartedOn ?? '').trim(),
          ReconciledOn: String(o.ReconcilationLastDone ?? o.ReconciledOn ?? '').trim(),
          CompletedOn: String(o.CompletedOn ?? '').trim(),
          Racks: String(o.Racks ?? '').trim(),
          TotalItems: String(o.TotalItems ?? '').trim(),
          DiscrepancyLevel: String(o.DiscrepancyLevel ?? '').trim(),
          Status: String(o.ProcessStatus ?? o.Status ?? '').trim(),
          AssignedTo: String(o.AssignedTo ?? '').trim(),
          _rowKey: `${processId}::${index}`,
        };
      })
      .filter((r): r is StockAdjustmentRow => r != null);
  } catch {
    return [];
  }
}

const StockAdjustmentPage = () => {
  const { toast } = useToast();
  const [rows, setRows] = useState<StockAdjustmentRow[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [deleteProcessId, setDeleteProcessId] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  
  const getDiscrepancyColor = (level: string) => {
    if (level === 'Significant Mismatch') return 'text-red-500';
    if (level === 'Slight Mismatch') return 'text-amber-500';
    return 'text-foreground';
  };

  const getStatusColor = (status: string) => {
    if (status === 'Reconciliation in Progress') return 'text-blue-500';
    if (status === 'Adjusted to Stock') return 'text-emerald-600';
    if (status === 'Stock Taking in Progress') return 'text-slate-600';
    return 'text-foreground';
  };
  
  const isMountedRef = useRef(true);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      abortRef.current?.abort();
    };
  }, []);

  const fetchProcessList = useCallback(async () => {
    if (!isMountedRef.current) return;
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;

    setIsLoading(true);
    try {
      const { data, error } = await postToWorkflow<unknown>(
        STOCK_ADJUSTMENT_WORKFLOW_ID,
        { action: 'GetList' },
        ac.signal,
      );

      if (!isMountedRef.current) return;

      if (error) {
        if (error !== 'Request cancelled') {
          toast({
            title: 'Could not load process list',
            description: typeof error === 'string' ? error : 'Please try again.',
            variant: 'destructive',
          });
        }
        return;
      }

      setRows(parseProcessListFromWorkflowData(data));
    } finally {
      if (isMountedRef.current) {
        setIsLoading(false);
      }
    }
  }, [toast]);

  const handleDeleteConfirm = async () => {
    if (!deleteProcessId) return;
    setIsDeleting(true);
    try {
      const { data, error } = await postToWorkflow<unknown>(
        STOCK_ADJUSTMENT_WORKFLOW_ID,
        { action: 'DeleteStock', ProcessID: deleteProcessId }
      );

      if (error) {
        toast({
          title: 'Error',
          description: typeof error === 'string' ? error : 'Could not delete process.',
          variant: 'destructive',
        });
        return;
      }

      let isSuccess = false;
      let outputMsg = 'The stock taking process has been deleted';

      if (data && Array.isArray(data) && data.length > 0) {
        const first = data[0] as Record<string, unknown>;
        if (first.Actions && typeof first.Actions === 'object') {
          const actions = first.Actions as Record<string, unknown>;
          if (actions.messages && typeof actions.messages === 'object') {
            const messages = actions.messages as Record<string, unknown>;
            if (Array.isArray(messages.success) && messages.success.length > 0) {
              isSuccess = true;
              outputMsg = String(messages.success[0]);
            } else if (Array.isArray(messages.error) && messages.error.length > 0) {
              isSuccess = false;
              outputMsg = String(messages.error[0]);
            }
          }
        } else if (first.type === 'success') {
          // Fallback just in case
          isSuccess = true;
          if (first.output) outputMsg = String(first.output);
        }
      }

      if (isSuccess) {
        toast({
          description: outputMsg,
        });
        setDeleteProcessId(null);
        void fetchProcessList();
      } else {
        toast({
          title: 'Delete Failed',
          description: outputMsg || 'The process could not be deleted.',
          variant: 'destructive',
        });
      }
    } finally {
      setIsDeleting(false);
    }
  };

  useEffect(() => {
    void fetchProcessList();
  }, [fetchProcessList]);

  return (
    <MainLayout activeNavItem="settings-stock-adjustment" showTopSearch={false}>
      <div className="flex h-full flex-col overflow-hidden p-6">
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-border bg-card shadow-sm">
          <div className="flex flex-col gap-4 border-b border-border px-6 py-4 sm:flex-row sm:items-center">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-xl font-semibold tracking-tight text-foreground">Stock Adjustment Process List</h1>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 rounded-full border-coral px-3 text-xs font-semibold text-coral hover:bg-coral/10"
                onClick={() => setDialogOpen(true)}
              >
                <Plus className="mr-1 h-3.5 w-3.5" strokeWidth={2} />
                Start New Process
              </Button>
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto bg-muted/20">
            <table className={SETTINGS_LIST_TABLE_CLASS}>
              <SettingsListTableColGroup
                widths={['30%', '25%', '30%', '15%']}
              />
              <thead className="sticky top-0 z-10 bg-table-header">
                <tr className="border-b border-border">
                  <th className="table-header-cell py-3 pl-6 pr-3 text-sm font-semibold text-foreground/80">Basic Info</th>
                  <th className="table-header-cell px-3 text-sm font-semibold text-foreground/80">Items</th>
                  <th className="table-header-cell px-3 text-sm font-semibold text-foreground/80">Status</th>
                  <th className="table-header-cell py-3 pl-3 pr-6 text-sm font-semibold text-foreground/80">
                    Action
                  </th>
                </tr>
              </thead>
              <tbody>
                {isLoading && rows.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-16 text-center bg-card">
                      <div className="inline-block h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                    </td>
                  </tr>
                ) : rows.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-6 py-12 text-center text-base text-muted-foreground bg-card">
                      No stock adjustment processes found.
                    </td>
                  </tr>
                ) : (
                  rows.map((row) => (
                    <tr
                      key={row._rowKey}
                      className="border-b border-border last:border-b-0 hover:bg-muted/40 bg-card"
                    >
                      <td className="py-4 pl-6 pr-3 align-top">
                        <div className="min-w-0 space-y-2">
                          <div className="grid grid-cols-[120px_1fr] items-start gap-2">
                            <span className="text-sm font-medium text-muted-foreground">Process ID</span>
                            <span className="text-sm font-medium text-foreground">{row.ProcessID || '—'}</span>
                          </div>
                          <div className="grid grid-cols-[120px_1fr] items-start gap-2">
                            <span className="text-sm font-medium text-muted-foreground">Started On</span>
                            <span className="text-sm font-medium text-foreground">{row.StartedOn || '—'}</span>
                          </div>
                          <div className="grid grid-cols-[120px_1fr] items-start gap-2">
                            <span className="text-sm font-medium text-muted-foreground">Reconciled On</span>
                            <span className="text-sm font-medium text-foreground">{row.ReconciledOn || '—'}</span>
                          </div>
                          <div className="grid grid-cols-[120px_1fr] items-start gap-2">
                            <span className="text-sm font-medium text-muted-foreground">Completed On</span>
                            <span className="text-sm font-medium text-foreground">{row.CompletedOn || '—'}</span>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-4 align-top">
                        <div className="min-w-0 space-y-2">
                          <div className="grid grid-cols-[140px_1fr] items-start gap-2">
                            <span className="text-sm font-medium text-muted-foreground">Racks</span>
                            <span className="text-sm font-medium text-foreground">{row.Racks || '—'}</span>
                          </div>
                          <div className="grid grid-cols-[140px_1fr] items-start gap-2">
                            <span className="text-sm font-medium text-muted-foreground">Total Items</span>
                            <span className="text-sm font-medium text-foreground">{row.TotalItems || '—'}</span>
                          </div>
                          <div className="grid grid-cols-[140px_1fr] items-start gap-2">
                            <span className="text-sm font-medium text-muted-foreground">Discrepancy Level</span>
                            <span className={`text-sm font-medium ${getDiscrepancyColor(row.DiscrepancyLevel)}`}>{row.DiscrepancyLevel || '—'}</span>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-4 align-top">
                        <div className="min-w-0 space-y-2">
                          <div className="grid grid-cols-[100px_1fr] items-start gap-2">
                            <span className="text-sm font-medium text-muted-foreground">Status</span>
                            <div className="flex items-center gap-1.5">
                              {row.Status && (
                                <svg
                                  className={`h-2.5 w-2.5 ${getStatusColor(row.Status)}`}
                                  viewBox="0 0 24 24"
                                  fill="currentColor"
                                >
                                  <polygon points="5,3 19,12 5,21" />
                                </svg>
                              )}
                              <span className={`text-sm font-medium ${getStatusColor(row.Status)}`}>{row.Status || '—'}</span>
                            </div>
                          </div>
                          <div className="grid grid-cols-[100px_1fr] items-start gap-2">
                            <span className="text-sm font-medium text-muted-foreground">Assigned To</span>
                            <span className="text-sm font-medium text-foreground">{row.AssignedTo || '—'}</span>
                          </div>
                        </div>
                      </td>
                      <td className="py-4 pl-3 pr-6 align-top">
                        <div className="flex flex-row flex-wrap items-center gap-4">
                          <Link
                            to={`/settings/stock-adjustment/${encodeURIComponent(row.ProcessID)}`}
                            className="text-sm font-semibold text-coral hover:underline w-fit"
                          >
                            View Details
                          </Link>
                          {!row.Status?.toLowerCase().includes('adjusted') && (
                            <button
                              type="button"
                              className="text-sm font-semibold text-coral hover:underline w-fit text-left"
                              onClick={(e) => {
                                e.preventDefault();
                                setDeleteProcessId(row.ProcessID);
                              }}
                            >
                              Delete
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <StartNewProcessDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        onSuccess={() => void fetchProcessList()}
      />

      <AlertDialog open={!!deleteProcessId} onOpenChange={(open) => !open && setDeleteProcessId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirm Deletion</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete process ID {deleteProcessId}?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-coral text-white hover:bg-coral/90"
              disabled={isDeleting}
              onClick={(e) => {
                e.preventDefault();
                void handleDeleteConfirm();
              }}
            >
              {isDeleting ? 'Deleting...' : 'Yes, delete process'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </MainLayout>
  );
};

export default StockAdjustmentPage;
