import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import MainLayout from '@/components/layout/MainLayout';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { postToWorkflow, cleanParsedArray } from '@/lib/api';
import { STOCK_ADJUSTMENT_WORKFLOW_ID } from '@/config';
import { ChevronRight, Loader2 } from 'lucide-react';
import SettingsListTableColGroup, {
  SETTINGS_LIST_TABLE_CLASS,
} from '@/components/settings/SettingsListTableColGroup';
import { PatientFilePreviewSheet, PatientFilePreviewTarget } from '@/components/patient/PatientFilePreviewSheet';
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

export type StockAdjustmentItem = {
  SLNo: string;
  rowID: string;
  SKUID: string;
  Product: string;
  Manufacture: string;
  Batch: string;
  Expiry: string;
  MRPUnit: string;
  CostUnit: string;
  Stock: string;
  Rack: string;
  PhysicalStock: string; // Used for input, but we might just receive a default
  Difference: string;
  DiscrepancyLevel: string;
  Status: string;
  Notes: string;
  _rowKey: string;
};

type ProcessDetails = {
  ProcessID: string;
  StartedOn: string;
  ReconciledOn: string;
  CompletedOn: string;
  Racks: string;
  TotalItems: string;
  DiscrepancyLevel: string;
  Status: string;
  AssignedTo: string;
};

const getDiscrepancyColor = (level: string) => {
  const l = level.toLowerCase();
  if (l.includes('significant')) return 'text-red-500';
  if (l.includes('slight')) return 'text-amber-500';
  if (l.includes('matched')) return 'text-emerald-500';
  return 'text-foreground';
};

const getStatusColor = (status: string) => {
  const s = status.toLowerCase();
  if (s.includes('reconciliation')) return 'text-blue-500';
  if (s.includes('adjusted')) return 'text-emerald-500';
  if (s.includes('stock taking')) return 'text-slate-500';
  return 'text-foreground';
};

const PhysicalStockInput = ({ 
  item, 
  processId,
  isAdjusted,
  onUpdate 
}: { 
  item: StockAdjustmentItem, 
  processId: string,
  isAdjusted: boolean,
  onUpdate: () => void 
}) => {
  const [value, setValue] = useState(item.PhysicalStock);
  const [isSaving, setIsSaving] = useState(false);
  const isFocusedRef = useRef(false);
  const { toast } = useToast();

  // Sync value if backend updates it externally (e.g. after refresh)
  // Only trigger when item.PhysicalStock changes, not when focus changes
  useEffect(() => {
    if (!isFocusedRef.current) {
      setValue(item.PhysicalStock);
    }
  }, [item.PhysicalStock]);

  useEffect(() => {
    // skip if value is same as what we have in props
    if (value === item.PhysicalStock) return;
    // skip if empty to avoid sending raw empty values while typing
    if (value === '') return;

    const timer = setTimeout(async () => {
      setIsSaving(true);
      const { error } = await postToWorkflow(
        STOCK_ADJUSTMENT_WORKFLOW_ID,
        {
          action: 'PhysicalStock',
          ProcessID: processId,
          rowID: item.rowID,
          PhysicalStock: value
        }
      );
      setIsSaving(false);
      
      if (error) {
        toast({ title: 'Failed to update', description: typeof error === 'string' ? error : 'Unknown error', variant: 'destructive' });
      } else {
        // Trigger a refresh of the table
        onUpdate();
      }
    }, 600); // 600ms debounce

    return () => clearTimeout(timer);
  }, [value, item.PhysicalStock, item.rowID, processId, toast, onUpdate]);

  return (
    <div className="relative w-24">
      <input
        type="text"
        className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 pr-8"
        value={value}
        onChange={(e) => {
          let val = e.target.value.replace(/\D/g, ''); // keep only digits
          if (val !== '') {
            val = String(parseInt(val, 10)); // normalize, e.g. "04" -> "4"
          }
          setValue(val);
        }}
        onFocus={() => { isFocusedRef.current = true; }}
        onBlur={() => { 
          isFocusedRef.current = false;
          // default back to "0" if blurred while empty
          if (value === '') {
            setValue('0');
          }
        }}
        placeholder="0"
        disabled={isSaving || isAdjusted}
      />
      {isSaving && (
        <Loader2 className="absolute right-2 top-2.5 h-4 w-4 animate-spin text-muted-foreground" />
      )}
    </div>
  );
};

const StockAdjustmentDetailsPage = () => {
  const { processId } = useParams<{ processId: string }>();
  const { toast } = useToast();
  
  const [details, setDetails] = useState<ProcessDetails | null>(null);
  const [items, setItems] = useState<StockAdjustmentItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  
  const [previewTarget, setPreviewTarget] = useState<PatientFilePreviewTarget | null>(null);
  const [isPrintingReport, setIsPrintingReport] = useState(false);
  const [reconcileDialogOpen, setReconcileDialogOpen] = useState(false);
  const [isReconciling, setIsReconciling] = useState(false);
  const [adjustDialogOpen, setAdjustDialogOpen] = useState(false);
  const [isAdjusting, setIsAdjusting] = useState(false);

  const isMountedRef = useRef(true);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      abortRef.current?.abort();
    };
  }, []);

  const parseAndSetDetails = useCallback((data: unknown, id: string) => {
    if (data && Array.isArray(data) && data.length > 0) {
      const first = data[0] as Record<string, unknown>;
      
      // Parse details (Header)
      const rawHeader = first.Header ?? first.header;
      if (typeof rawHeader === 'string' && rawHeader.trim()) {
        try {
          const parsedHeader = cleanParsedArray(JSON.parse(rawHeader));
          if (Array.isArray(parsedHeader) && parsedHeader.length > 0) {
            const o = parsedHeader[0] as Record<string, unknown>;
            setDetails({
              ProcessID: String(o.ProcessID ?? id),
              StartedOn: String(o.StartedOn ?? ''),
              ReconciledOn: String(o.ReconcilationLastDone ?? o.ReconciledOn ?? ''),
              CompletedOn: String(o.CompletedOn ?? ''),
              Racks: String(o.Racks ?? ''),
              TotalItems: String(o.TotalItems ?? ''),
              DiscrepancyLevel: String(o.DiscrepancyLevel ?? ''),
              Status: String(o.ProcessStatus ?? o.Status ?? ''),
              AssignedTo: String(o.AssignedTo ?? ''),
            });
          }
        } catch {
          // Ignore parse errors
        }
      }

      // Parse items (Details)
      const rawItems = first.Details ?? first.details ?? first.Items ?? first.items;
      if (typeof rawItems === 'string' && rawItems.trim()) {
        try {
          const parsedItems = cleanParsedArray(JSON.parse(rawItems));
          if (Array.isArray(parsedItems)) {
            setItems(
              parsedItems
                .map((item, index) => {
                  if (!item || typeof item !== 'object') return null;
                  const o = item as Record<string, unknown>;
                  const rowID = String(o.rowID ?? o.rowId ?? o.RowID ?? '');
                  return {
                    SLNo: String(o.SLNo ?? (index + 1)),
                    rowID,
                    SKUID: String(o.SKU_ID ?? o.SKUID ?? ''),
                    Product: String(o.ProductName ?? o.Product ?? ''),
                    Manufacture: String(o.Manufacture ?? ''),
                    Batch: String(o.BatchNo ?? o.Batch ?? ''),
                    Expiry: String(o.ExpiryDate ?? o.Expiry ?? ''),
                    MRPUnit: String(o.MRPPerUnit ?? o.MRPUnit ?? ''),
                    CostUnit: String(o.CostPerUnit ?? o.CostUnit ?? ''),
                    Stock: String(o.SystemStock ?? o.Stock ?? ''),
                    Rack: String(o.Rack ?? ''),
                    PhysicalStock: String(o.PhysicalStock ?? ''),
                    Difference: String(o.Difference ?? ''),
                    DiscrepancyLevel: String(o.DiscrepancyLevel ?? ''),
                    Status: String(o.ItemProcessStatus ?? o.Status ?? ''),
                    Notes: String(o.Notes ?? ''),
                    _rowKey: rowID ? `item::${rowID}` : `item::${index}`,
                  };
                })
                .filter((r): r is StockAdjustmentItem => r != null)
                .sort((a, b) => parseInt(a.SLNo || '0', 10) - parseInt(b.SLNo || '0', 10))
            );
          }
        } catch {
          // Ignore parse errors
        }
      }
    }
  }, []);

  const fetchProcessDetails = useCallback(async (id: string) => {
    if (!isMountedRef.current) return;
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;

    setIsLoading(true);
    try {
      const { data, error } = await postToWorkflow<unknown>(
        STOCK_ADJUSTMENT_WORKFLOW_ID,
        { action: 'GetDetails', ProcessID: id },
        ac.signal,
      );

      if (!isMountedRef.current) return;

      if (error) {
        if (error !== 'Request cancelled') {
          toast({
            title: 'Could not load process details',
            description: typeof error === 'string' ? error : 'Please try again.',
            variant: 'destructive',
          });
        }
        return;
      }

      parseAndSetDetails(data, id);
    } finally {
      if (isMountedRef.current) {
        setIsLoading(false);
      }
    }
  }, [toast, parseAndSetDetails]);

  useEffect(() => {
    if (processId) {
      void fetchProcessDetails(processId);
    }
  }, [processId, fetchProcessDetails]);

  // Poll the backend if a background task is running
  useEffect(() => {
    let interval: NodeJS.Timeout;
    const s = details?.Status?.toLowerCase() || '';
    if (s.includes('adjusting in progress')) {
      interval = setInterval(() => {
        if (processId) void fetchProcessDetails(processId);
      }, 3000); // poll every 3 seconds
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [details?.Status, processId, fetchProcessDetails]);

  const fetchStockPreview = useCallback(async (
    id: string,
    signal?: AbortSignal,
    fileNameHint?: string
  ) => {
    const workflowId = fileNameHint?.includes('Report') 
      ? 'wf-pharmacystockadjustmentpreviewreportpdf'
      : 'wf-pharmacystockadjustmentpreviewitemlistpdf';

    const maxRetries = 10;
    const retryDelayMs = 3000;

    for (let attempt = 0; attempt < maxRetries; attempt++) {
      if (signal?.aborted) return { error: 'Cancelled' };

      // 1. Fetch JSON with URL from the workflow
      const { data, error } = await postToWorkflow<unknown>(
        workflowId,
        { processid: id },
        signal,
      );

      if (error) return { error: typeof error === 'string' ? error : 'Failed to fetch preview' };
      
      // 2. Extract target URL from JSON response
      let targetUrl = '';
      if (data) {
        if (Array.isArray(data) && data.length > 0) {
          const first = data[0] as Record<string, unknown>;
          if (first.url && typeof first.url === 'string') targetUrl = first.url;
        } else if (typeof data === 'object' && !Array.isArray(data)) {
          const obj = data as Record<string, unknown>;
          if (obj.url && typeof obj.url === 'string') targetUrl = obj.url;
        }
      }

      if (targetUrl) {
        // 3. Download the actual PDF Blob from the URL
        try {
          const fileRes = await fetch(targetUrl, { signal });
          if (!fileRes.ok) throw new Error('Failed to download file from URL');
          const blob = await fileRes.blob();
          
          const isPdf = blob.type.includes('pdf') || fileNameHint?.toLowerCase().includes('pdf');
          const mime = isPdf ? 'application/pdf' : (blob.type || 'application/octet-stream');
          
          return { blob: new Blob([blob], { type: mime }), mimeType: mime };
        } catch (e) {
          return { error: 'Failed to download the file from the provided URL.' };
        }
      }
      
      // If no URL found yet, wait and try again
      if (attempt < maxRetries - 1) {
        await new Promise(resolve => setTimeout(resolve, retryDelayMs));
      }
    }

    return { error: 'The PDF is still generating. Please close this and try again in a few moments.' };
  }, []);

  const handlePrintReport = useCallback(async () => {
    if (!processId) return;
    
    // Open a blank tab synchronously to bypass popup blocker
    const newTab = window.open('', '_blank');
    if (newTab) {
      newTab.document.title = `Process-${processId}-Report.pdf`;
      newTab.document.write('<div style="display:flex;justify-content:center;align-items:center;height:100vh;font-family:sans-serif;">Loading Report...</div>');
    }

    setIsPrintingReport(true);
    try {
      const maxRetries = 10;
      const retryDelayMs = 3000;
      let finalUrl = '';
      
      for (let attempt = 0; attempt < maxRetries; attempt++) {
        if (!isMountedRef.current) break;
        
        const { data, error } = await postToWorkflow<unknown>(
          'wf-pharmacystockadjustmentdownload',
          { processid: processId }
        );
        
        if (error) {
          if (newTab) newTab.close();
          toast({ title: 'Could not load report', description: typeof error === 'string' ? error : 'Failed to fetch report', variant: 'destructive' });
          return;
        }
        
        let targetUrl = '';
        if (data) {
          if (Array.isArray(data) && data.length > 0) {
            const first = data[0] as Record<string, unknown>;
            if (first.url && typeof first.url === 'string') targetUrl = first.url;
          } else if (typeof data === 'object' && !Array.isArray(data)) {
            const obj = data as Record<string, unknown>;
            if (obj.url && typeof obj.url === 'string') targetUrl = obj.url;
          }
        }

        if (targetUrl) {
          finalUrl = targetUrl;
          break;
        }
        
        // Wait and retry if not found
        if (attempt < maxRetries - 1) {
          await new Promise(resolve => setTimeout(resolve, retryDelayMs));
        }
      }

      if (finalUrl && newTab) {
        newTab.location.href = finalUrl;
      } else {
        if (newTab) newTab.close();
        toast({ title: 'Still Generating', description: 'The report is still being generated. Please try again in a few moments.', variant: 'destructive' });
      }
    } catch (e) {
      if (newTab) newTab.close();
      toast({ title: 'Error', description: 'An unexpected error occurred.', variant: 'destructive' });
    } finally {
      if (isMountedRef.current) setIsPrintingReport(false);
    }
  }, [processId, toast]);

  const handleStartReconciliation = useCallback(async () => {
    if (!processId) return;
    setIsReconciling(true);
    try {
      const { data, error } = await postToWorkflow<unknown>(
        STOCK_ADJUSTMENT_WORKFLOW_ID,
        { action: 'StartReconciliation', ProcessID: processId }
      );

      if (error) {
        toast({
          title: 'Error',
          description: typeof error === 'string' ? error : 'Could not start reconciliation.',
          variant: 'destructive',
        });
        return;
      }

      let isSuccess = false;
      let outputMsg = 'Reconciliation started successfully.';

      if (data) {
        // Handle array response
        if (Array.isArray(data) && data.length > 0) {
          const first = data[0] as Record<string, unknown>;
          if (first.action === 'reload-object') {
            isSuccess = true;
          } else if (first.Actions && typeof first.Actions === 'object') {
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
            isSuccess = true;
            if (first.output) outputMsg = String(first.output);
          }
        } 
        // Handle direct object response
        else if (typeof data === 'object' && !Array.isArray(data)) {
          const obj = data as Record<string, unknown>;
          if (obj.action === 'reload-object') {
            isSuccess = true;
          }
        }
      }

      // Safeguard against backend returning these specific errors inside a "success" payload
      const dataStr = JSON.stringify(data || {});
      if (
        dataStr.includes("Sorry, no items with physical stock") || 
        outputMsg.includes("Sorry, no items with physical stock")
      ) {
        isSuccess = false;
        outputMsg = "Sorry, no items with physical stock added are available to start the reconciliation";
      } else if (
        dataStr.includes("Invalid physical count found") || 
        outputMsg.includes("Invalid physical count found")
      ) {
        isSuccess = false;
        outputMsg = "Invalid physical count found, please correct it and reconcile again";
      }

      if (isSuccess) {
        const maxAttempts = 5;
        const pollInterval = 3000;
        let finalData: any = null;

        for (let attempt = 0; attempt < maxAttempts; attempt++) {
          if (!isMountedRef.current) break;

          const detailsResult = await postToWorkflow<unknown>(
            STOCK_ADJUSTMENT_WORKFLOW_ID,
            { action: 'GetDetails', ProcessID: processId }
          );

          if (!detailsResult.error && detailsResult.data && Array.isArray(detailsResult.data) && detailsResult.data.length > 0) {
            const firstItem = detailsResult.data[0] as Record<string, unknown>;
            const rawHeader = firstItem.Header ?? firstItem.header;
            const rawItems = firstItem.Details ?? firstItem.details ?? firstItem.Items ?? firstItem.items;

            let headerStatus = '';
            if (typeof rawHeader === 'string' && rawHeader.trim()) {
              try {
                const parsedHeader = cleanParsedArray(JSON.parse(rawHeader));
                if (Array.isArray(parsedHeader) && parsedHeader.length > 0) {
                  headerStatus = String(parsedHeader[0].ProcessStatus ?? parsedHeader[0].Status ?? '');
                }
              } catch {}
            }

            let allPopulated = true;
            let hasPhysicalItems = false;
            if (typeof rawItems === 'string' && rawItems.trim()) {
              try {
                const parsedItems = cleanParsedArray(JSON.parse(rawItems));
                if (Array.isArray(parsedItems)) {
                  for (const it of parsedItems) {
                    if (!it || typeof it !== 'object') continue;
                    const o = it as Record<string, unknown>;
                    const phys = String(o.PhysicalStock ?? '').trim();
                    const disc = String(o.DiscrepancyLevel ?? '').trim();
                    
                    if (phys !== '') {
                      hasPhysicalItems = true;
                      if (disc === '') {
                        allPopulated = false;
                        break;
                      }
                    }
                  }
                }
              } catch {}
            }

            finalData = detailsResult.data;

            // We are done if process status is Reconciliation in Progress
            // AND all physical stock items have discrepancy level calculated
            if (headerStatus === 'Reconciliation in Progress' && hasPhysicalItems && allPopulated) {
              break;
            }
          }

          if (attempt < maxAttempts - 1) {
            await new Promise(resolve => setTimeout(resolve, pollInterval));
          }
        }

        if (finalData) {
          parseAndSetDetails(finalData, processId);
        } else {
          void fetchProcessDetails(processId);
        }

        toast({ description: outputMsg });
        setReconcileDialogOpen(false);
      } else {
        toast({
          title: 'Failed',
          description: outputMsg,
          variant: 'destructive',
        });
      }
    } catch (e) {
      toast({ title: 'Error', description: 'An unexpected error occurred.', variant: 'destructive' });
    } finally {
      if (isMountedRef.current) setIsReconciling(false);
    }
  }, [processId, toast, fetchProcessDetails, parseAndSetDetails]);

  const handleConfirmAdjust = useCallback(async () => {
    if (!processId) return;
    setIsAdjusting(true);
    try {
      const { data, error } = await postToWorkflow<unknown>(
        STOCK_ADJUSTMENT_WORKFLOW_ID,
        { action: 'AdjusttoStock', ProcessID: processId }
      );

      if (error) {
        toast({
          title: 'Error',
          description: typeof error === 'string' ? error : 'Could not confirm adjustment.',
          variant: 'destructive',
        });
        return;
      }

      let isSuccess = true;
      let outputMsg = 'Stock adjusted successfully.';

      // Extract a custom output message if the backend provided one
      if (data) {
        if (Array.isArray(data) && data.length > 0) {
          const first = data[0] as Record<string, unknown>;
          if (first && typeof first === 'object' && first.output && typeof first.output === 'string') {
            outputMsg = first.output;
          } else if (typeof data[0] === 'string') {
            outputMsg = data[0];
          } else if (first.Actions && typeof first.Actions === 'object') {
            const actions = first.Actions as Record<string, unknown>;
            if (actions.messages && typeof actions.messages === 'object') {
              const messages = actions.messages as Record<string, unknown>;
              if (Array.isArray(messages.success) && messages.success.length > 0) {
                outputMsg = String(messages.success[0]);
              } else if (Array.isArray(messages.error) && messages.error.length > 0) {
                outputMsg = String(messages.error[0]);
              }
            }
          }
        }
      }

      // Safeguard against specific known backend errors
      const dataStrAll = JSON.stringify(data || {}).toLowerCase();
      if (dataStrAll.includes("please complete the reconciliation for all items")) {
        isSuccess = false;
        outputMsg = "Please complete the reconciliation for all items.";
      } else if (dataStrAll.includes("please complete the reconciliation process before proceeding")) {
        isSuccess = false;
        outputMsg = "Sorry, please complete the reconciliation process before proceeding.";
      } else if (dataStrAll.includes("sorry, no items with physical stock")) {
        isSuccess = false;
        outputMsg = "Sorry, no items with physical stock added are available to start the reconciliation";
      } else if (dataStrAll.includes("invalid physical count found")) {
        isSuccess = false;
        outputMsg = "Invalid physical count found, please correct it and reconcile again";
      }

      if (isSuccess) {
        toast({ description: outputMsg });
        setAdjustDialogOpen(false);
        void fetchProcessDetails(processId);
      } else {
        toast({
          title: 'Failed',
          description: outputMsg,
          variant: 'destructive',
        });
      }
    } catch (e) {
      toast({ title: 'Error', description: 'An unexpected error occurred.', variant: 'destructive' });
    } finally {
      if (isMountedRef.current) setIsAdjusting(false);
    }
  }, [processId, toast, fetchProcessDetails]);

  const isAdjusted = details?.Status?.toLowerCase()?.includes('adjusted') && !details?.Status?.toLowerCase()?.includes('adjusting in progress');
  const isProcessing = details?.Status?.toLowerCase()?.includes('adjusting in progress');

  return (
    <MainLayout activeNavItem="settings-stock-adjustment" showTopSearch={false}>
      <div className="flex h-full flex-col overflow-hidden bg-muted/20">
        
        {/* Breadcrumb Header */}
        <div className="flex items-center gap-2 px-6 py-4 bg-card border-b border-border shadow-sm shrink-0">
          <Link
            to="/settings/stock-adjustment"
            className="text-sm font-semibold text-coral hover:underline"
          >
            Stock Adjustment Process List
          </Link>
          <ChevronRight className="h-4 w-4 text-muted-foreground" />
          <span className="text-sm font-medium text-foreground">
            Process - #{processId}
          </span>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          
          {/* Top Summary Card */}
          <div className="rounded-lg border border-border bg-card shadow-sm overflow-hidden flex flex-col min-h-0">
            <div className="border-b border-border px-6 py-4">
              <h2 className="text-xl font-semibold tracking-tight text-foreground">
                Stock Adjustments Process Details
              </h2>
            </div>
            
            <div className="p-6">
              {isLoading && !details ? (
                <div className="py-8 flex justify-center">
                  <div className="inline-block h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
                  <div className="space-y-4">
                    <div className="grid grid-cols-[200px_1fr] items-start gap-2">
                      <span className="text-sm font-medium text-muted-foreground">Process ID</span>
                      <span className="text-sm font-medium text-foreground">{details?.ProcessID || '—'}</span>
                    </div>
                    <div className="grid grid-cols-[200px_1fr] items-start gap-2">
                      <span className="text-sm font-medium text-muted-foreground">Process Started On</span>
                      <span className="text-sm font-medium text-foreground">{details?.StartedOn || '—'}</span>
                    </div>
                    <div className="grid grid-cols-[200px_1fr] items-start gap-2">
                      <span className="text-sm font-medium text-muted-foreground">Reconciliation Completed On</span>
                      <span className="text-sm font-medium text-foreground">{details?.ReconciledOn || '—'}</span>
                    </div>
                    <div className="grid grid-cols-[200px_1fr] items-start gap-2">
                      <span className="text-sm font-medium text-muted-foreground">Process Completed On</span>
                      <span className="text-sm font-medium text-foreground">{details?.CompletedOn || '—'}</span>
                    </div>
                  </div>

                  <div className="space-y-4">
                    <div className="grid grid-cols-[120px_1fr] items-start gap-2">
                      <span className="text-sm font-medium text-muted-foreground">Racks</span>
                      <span className="text-sm font-medium text-foreground">{details?.Racks || '—'}</span>
                    </div>
                    <div className="grid grid-cols-[120px_1fr] items-start gap-2">
                      <span className="text-sm font-medium text-muted-foreground">Total Items</span>
                      <span className="text-sm font-medium text-foreground">{details?.TotalItems || '—'}</span>
                    </div>
                  </div>

                  <div className="space-y-4">
                    <div className="grid grid-cols-[140px_1fr] items-start gap-2">
                      <span className="text-sm font-medium text-muted-foreground">Assigned To</span>
                      <span className="text-sm font-medium text-foreground">{details?.AssignedTo || '—'}</span>
                    </div>
                    <div className="grid grid-cols-[140px_1fr] items-start gap-2">
                      <span className="text-sm font-medium text-muted-foreground">Discrepancy Level</span>
                      <span className={`text-sm font-medium ${getDiscrepancyColor(details?.DiscrepancyLevel || '')}`}>{details?.DiscrepancyLevel || '—'}</span>
                    </div>
                    <div className="grid grid-cols-[140px_1fr] items-start gap-2">
                      <span className="text-sm font-medium text-muted-foreground">Status</span>
                      <div className="flex items-center gap-1.5">
                        {details?.Status && (
                          <svg
                            className={`h-2.5 w-2.5 ${getStatusColor(details?.Status || '')} ${isProcessing ? 'animate-pulse' : ''}`}
                            viewBox="0 0 24 24"
                            fill="currentColor"
                          >
                            <polygon points="5,3 19,12 5,21" />
                          </svg>
                        )}
                        <span className={`text-sm font-medium ${getStatusColor(details?.Status || '')}`}>{details?.Status || '—'}</span>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Bottom Table Card */}
          <div className="rounded-lg border border-border bg-card shadow-sm overflow-hidden flex flex-col">
            <div className="border-b border-border px-6 py-4">
              <h3 className="text-base font-semibold tracking-tight text-foreground">
                Stock Taking Items List
              </h3>
            </div>
            
            <div className="overflow-x-auto">
              <table className={SETTINGS_LIST_TABLE_CLASS}>
                <SettingsListTableColGroup
                  widths={['5%', '25%', '20%', '15%', '10%', '10%', '15%']}
                />
                <thead className="bg-table-header">
                  <tr className="border-b border-border">
                    <th className="table-header-cell py-3 pl-6 pr-3 text-sm font-semibold text-foreground/80">SLNo</th>
                    <th className="table-header-cell px-3 text-sm font-semibold text-foreground/80">Product</th>
                    <th className="table-header-cell px-3 text-sm font-semibold text-foreground/80">Batch & Price</th>
                    <th className="table-header-cell px-3 text-sm font-semibold text-foreground/80">System Stock</th>
                    <th className="table-header-cell px-3 text-sm font-semibold text-foreground/80">Physical Stock</th>
                    <th className="table-header-cell px-3 text-sm font-semibold text-foreground/80">Difference</th>
                    <th className="table-header-cell py-3 pl-3 pr-6 text-sm font-semibold text-foreground/80">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {isLoading && items.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-16 text-center">
                        <div className="inline-block h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                      </td>
                    </tr>
                  ) : items.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-6 py-12 text-center text-base text-muted-foreground">
                        No items found for this process.
                      </td>
                    </tr>
                  ) : (
                    items.map((item) => (
                      <tr
                        key={item._rowKey}
                        className="border-b border-border last:border-b-0 hover:bg-muted/40"
                      >
                        <td className="py-4 pl-6 pr-3 align-top text-sm font-medium text-foreground">
                          {item.SLNo}
                        </td>
                        <td className="px-3 py-4 align-top">
                          <div className="min-w-0 space-y-2">
                            <div className="grid grid-cols-[100px_1fr] items-start gap-2">
                              <span className="text-sm font-medium text-muted-foreground">SKUID</span>
                              <span className="text-sm font-medium text-foreground">{item.SKUID || '—'}</span>
                            </div>
                            <div className="grid grid-cols-[100px_1fr] items-start gap-2">
                              <span className="text-sm font-medium text-muted-foreground">Product</span>
                              <span className="text-sm font-medium text-foreground">{item.Product || '—'}</span>
                            </div>
                            <div className="grid grid-cols-[100px_1fr] items-start gap-2">
                              <span className="text-sm font-medium text-muted-foreground">Manufacture</span>
                              <span className="text-sm font-medium text-foreground">{item.Manufacture || '—'}</span>
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-4 align-top">
                          <div className="min-w-0 space-y-2">
                            <div className="grid grid-cols-[80px_1fr] items-start gap-2">
                              <span className="text-sm font-medium text-muted-foreground">Batch</span>
                              <span className="text-sm font-medium text-foreground">{item.Batch || '—'}</span>
                            </div>
                            <div className="grid grid-cols-[80px_1fr] items-start gap-2">
                              <span className="text-sm font-medium text-muted-foreground">Expiry</span>
                              <span className="text-sm font-medium text-foreground">{item.Expiry || '—'}</span>
                            </div>
                            <div className="grid grid-cols-[80px_1fr] items-start gap-2">
                              <span className="text-sm font-medium text-muted-foreground">MRP/Unit</span>
                              <span className="text-sm font-medium text-foreground">{item.MRPUnit || '—'}</span>
                            </div>
                            <div className="grid grid-cols-[80px_1fr] items-start gap-2">
                              <span className="text-sm font-medium text-muted-foreground">Cost/Unit</span>
                              <span className="text-sm font-medium text-foreground">{item.CostUnit || '—'}</span>
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-4 align-top">
                          <div className="min-w-0 space-y-2">
                            <div className="grid grid-cols-[50px_1fr] items-start gap-2">
                              <span className="text-sm font-medium text-muted-foreground">Stock</span>
                              <span className="text-sm font-medium text-foreground">{item.Stock || '—'}</span>
                            </div>
                            <div className="grid grid-cols-[50px_1fr] items-start gap-2">
                              <span className="text-sm font-medium text-muted-foreground">Rack</span>
                              <span className="text-sm font-medium text-foreground">{item.Rack || '—'}</span>
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-4 align-top">
                          <PhysicalStockInput 
                            item={item} 
                            processId={processId!} 
                            isAdjusted={isAdjusted ?? false}
                            onUpdate={() => { if (processId) fetchProcessDetails(processId) }} 
                          />
                        </td>
                        <td className="px-3 py-4 align-top">
                          <div className="min-w-0 space-y-2">
                            <div className="grid grid-cols-[80px_1fr] items-start gap-2">
                              <span className="text-sm font-medium text-muted-foreground">Difference</span>
                              <span className="text-sm font-medium text-foreground">{item.Difference || '0'}</span>
                            </div>
                            {item.DiscrepancyLevel && (
                              <div className={`text-sm font-medium ${getDiscrepancyColor(item.DiscrepancyLevel)}`}>
                                {item.DiscrepancyLevel}
                              </div>
                            )}
                          </div>
                        </td>
                        <td className="py-4 pl-3 pr-6 align-top">
                          <div className="min-w-0 space-y-2">
                            <div className="grid grid-cols-[50px_1fr] items-start gap-2">
                              <span className="text-sm font-medium text-muted-foreground">Status</span>
                              <span className="text-sm font-medium text-foreground">{item.Status || '—'}</span>
                            </div>
                            <div className="grid grid-cols-[50px_1fr] items-start gap-2">
                              <span className="text-sm font-medium text-muted-foreground">Notes</span>
                              <span className="text-sm font-medium text-muted-foreground italic">{item.Notes || 'Notes'}</span>
                            </div>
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
        
        {/* Fixed Action Footer */}
        <div className="shrink-0 border-t border-border bg-card p-4 flex flex-wrap items-center justify-end gap-3 shadow-[0_-4px_6px_-1px_rgb(0,0,0,0.05)]">
          {!isAdjusted && !isProcessing && (
            <Button
              type="button"
              className="h-10 px-6 text-sm font-semibold bg-coral text-white hover:bg-coral/90"
              onClick={() => {
                if (processId) {
                  setPreviewTarget({ fileId: processId, label: `Process-${processId}-ItemList.pdf` });
                }
              }}
            >
              Print Item List
            </Button>
          )}
          <Button
            type="button"
            className="h-10 px-6 text-sm font-semibold bg-coral text-white hover:bg-coral/90"
            onClick={handlePrintReport}
            disabled={isPrintingReport}
          >
            {isPrintingReport ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Loading...
              </>
            ) : (
              'Print Report'
            )}
          </Button>
          {!isAdjusted && !isProcessing && (
            <>
              <Button
                type="button"
                className="h-10 px-6 text-sm font-semibold bg-coral text-white hover:bg-coral/90"
                onClick={() => setReconcileDialogOpen(true)}
              >
                Start Reconciliation
              </Button>
              <Button
                type="button"
                className="h-10 px-6 text-sm font-semibold bg-coral text-white hover:bg-coral/90"
                onClick={() => setAdjustDialogOpen(true)}
              >
                Confirm & Adjust to Stock
              </Button>
            </>
          )}
        </div>
      </div>
      
      <PatientFilePreviewSheet
        target={previewTarget}
        onOpenChange={(open) => !open && setPreviewTarget(null)}
        fetchPreview={fetchStockPreview}
      />

      <AlertDialog open={reconcileDialogOpen} onOpenChange={(open) => !open && setReconcileDialogOpen(false)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Start Reconciliation</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to start the reconciliation process?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isReconciling}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-coral text-white hover:bg-coral/90"
              disabled={isReconciling}
              onClick={(e) => {
                e.preventDefault();
                void handleStartReconciliation();
              }}
            >
              {isReconciling ? 'Reconciling...' : 'Confirm'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={adjustDialogOpen} onOpenChange={(open) => !open && setAdjustDialogOpen(false)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirm & Adjust to Stock</AlertDialogTitle>
            <AlertDialogDescription>
              This process may take some time. Are you sure you want to proceed with adjusting the stock?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isAdjusting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-coral text-white hover:bg-coral/90"
              disabled={isAdjusting}
              onClick={(e) => {
                e.preventDefault();
                void handleConfirmAdjust();
              }}
            >
              {isAdjusting ? 'Adjusting...' : 'Yes, Confirm'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={isProcessing}>
        <AlertDialogContent className="flex flex-col items-center justify-center py-10">
          <AlertDialogHeader className="items-center">
            <AlertDialogTitle className="text-center font-semibold text-lg text-foreground">
              Stock Adjustment Process #{processId}
            </AlertDialogTitle>
            <AlertDialogDescription className="text-center pt-2 text-sm text-muted-foreground animate-pulse">
              Adjusting stock in progress. Please wait...
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="flex flex-col items-center justify-center mt-6">
            <Loader2 className="h-10 w-10 animate-spin text-coral" />
          </div>
        </AlertDialogContent>
      </AlertDialog>
    </MainLayout>
  );
};

export default StockAdjustmentDetailsPage;
