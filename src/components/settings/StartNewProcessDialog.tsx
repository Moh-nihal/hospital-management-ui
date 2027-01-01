import { useEffect, useState, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import { Badge } from '@/components/ui/badge';
import { Check, ChevronsUpDown, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useToast } from '@/hooks/use-toast';
import { postToWorkflow, cleanParsedArray } from '@/lib/api';
import { STOCK_ADJUSTMENT_WORKFLOW_ID } from '@/config';

interface StartNewProcessDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess?: () => void;
}

const StartNewProcessDialog = ({
  open,
  onOpenChange,
  onSuccess,
}: StartNewProcessDialogProps) => {
  const [racks, setRacks] = useState<string[]>([]);
  const [selectedRacks, setSelectedRacks] = useState<string[]>([]);
  const [assignedTo, setAssignedTo] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [popoverOpen, setPopoverOpen] = useState(false);
  const [pollingProcessId, setPollingProcessId] = useState<string | null>(null);
  const { toast } = useToast();
  const navigate = useNavigate();
  
  const isMountedRef = useRef(true);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      abortRef.current?.abort();
    };
  }, []);

  const fetchRacks = useCallback(async () => {
    if (!isMountedRef.current) return;
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;

    setIsLoading(true);
    try {
      const { data, error } = await postToWorkflow<unknown>(
        STOCK_ADJUSTMENT_WORKFLOW_ID,
        { action: 'OpenForm' },
        ac.signal,
      );

      if (!isMountedRef.current) return;

      if (error) {
        if (error !== 'Request cancelled') {
          toast({
            title: 'Could not load racks',
            description: typeof error === 'string' ? error : 'Please try again.',
            variant: 'destructive',
          });
        }
        return;
      }

      if (data && Array.isArray(data) && data.length > 0) {
        const first = data[0] as Record<string, unknown>;
        const raw = first.Out ?? first.out;
        if (typeof raw === 'string' && raw.trim()) {
          try {
            const parsed = cleanParsedArray(JSON.parse(raw));
            if (Array.isArray(parsed)) {
              const allRacks = parsed
                .map((item) => {
                  if (!item || typeof item !== 'object') return null;
                  const o = item as Record<string, unknown>;
                  return String(o.Racks ?? o.Rack ?? o.racks ?? '').trim();
                })
                .filter((r) => r.length > 0);
              
              const uniqueRacks = Array.from(new Set(allRacks));
              setRacks(uniqueRacks);
            }
          } catch {
            // Ignore parse errors
          }
        }
      }
    } finally {
      if (isMountedRef.current) {
        setIsLoading(false);
      }
    }
  }, [toast]);

  useEffect(() => {
    if (open) {
      void fetchRacks();
    } else {
      // Clear racks and states on close so it fetches fresh next time
      setRacks([]);
      setSelectedRacks([]);
      setAssignedTo('');
      setPollingProcessId(null);
      setIsSubmitting(false);
    }
  }, [open, fetchRacks]);

  // Polling logic for when a process is created
  useEffect(() => {
    let interval: NodeJS.Timeout;

    if (pollingProcessId) {
      const checkDetails = async () => {
        try {
          const { data, error } = await postToWorkflow<unknown>(
            STOCK_ADJUSTMENT_WORKFLOW_ID,
            { action: 'GetDetails', ProcessID: pollingProcessId }
          );

          if (error) return; // Ignore errors and keep polling

          if (data && Array.isArray(data) && data.length > 0) {
            const first = data[0] as Record<string, unknown>;
            
            // Parse details (Header)
            const rawHeader = first.Header ?? first.header;
            let totalItems = 0;
            if (typeof rawHeader === 'string' && rawHeader.trim()) {
              try {
                const parsedHeader = cleanParsedArray(JSON.parse(rawHeader));
                if (Array.isArray(parsedHeader) && parsedHeader.length > 0) {
                  const o = parsedHeader[0] as Record<string, unknown>;
                  totalItems = parseInt(String(o.TotalItems ?? '0'), 10);
                }
              } catch {}
            }

            // Parse items (Details)
            const rawItems = first.Details ?? first.details ?? first.Items ?? first.items;
            let itemsCount = 0;
            if (typeof rawItems === 'string' && rawItems.trim()) {
              try {
                const parsedItems = cleanParsedArray(JSON.parse(rawItems));
                if (Array.isArray(parsedItems)) {
                  itemsCount = parsedItems.filter((item) => {
                    if (!item || typeof item !== 'object') return false;
                    return true;
                  }).length;
                }
              } catch {}
            }

            // If the items match the total count, we're done
            if (totalItems > 0 && itemsCount >= totalItems) {
              setPollingProcessId(null);
              setIsSubmitting(false);
              onOpenChange(false);
              navigate(`/settings/stock-adjustment/${encodeURIComponent(pollingProcessId)}`);
            }
          }
        } catch {}
      };

      // Check immediately once, then poll every 3 seconds
      void checkDetails();
      interval = setInterval(checkDetails, 3000);
    }

    return () => {
      if (interval) clearInterval(interval);
    };
  }, [pollingProcessId, navigate, onOpenChange]);

  const handleStartProcess = async () => {
    if (selectedRacks.length === 0) {
      toast({ title: 'Error', description: 'Please select at least one rack.', variant: 'destructive' });
      return;
    }
    if (!assignedTo.trim()) {
      toast({ title: 'Error', description: 'Please enter who this process is assigned to.', variant: 'destructive' });
      return;
    }

    setIsSubmitting(true);
    try {
      const { data, error } = await postToWorkflow<unknown>(
        'wf-stockadjustmentstartprocess',
        {
          action: 'StartProcess',
          AssignedTo: assignedTo.trim(),
          Racks: selectedRacks.join(','),
        }
      );

      if (error) {
        toast({ title: 'Error', description: typeof error === 'string' ? error : 'Failed to start process.', variant: 'destructive' });
        setIsSubmitting(false);
        return;
      }

      let isError = false;
      let errorMsg = 'Failed to start process.';
      let newProcessId: string | null = null;

      if (data && Array.isArray(data) && data.length > 0) {
        const first = data[0] as Record<string, unknown>;
        if (first.Actions && typeof first.Actions === 'object') {
          const actions = first.Actions as Record<string, unknown>;
          if (actions.messages && typeof actions.messages === 'object') {
            const messages = actions.messages as Record<string, unknown>;
            if (Array.isArray(messages.error) && messages.error.length > 0) {
              isError = true;
              errorMsg = String(messages.error[0]);
            }
          }
        } else if (first.type === 'error') {
          isError = true;
          if (first.output) errorMsg = String(first.output);
        }
        
        if (!isError) {
          // Check for clean JSON object property
          if (first.ProcessID || first.processid || first.processId) {
            newProcessId = String(first.ProcessID || first.processid || first.processId);
          } else {
            // Fallback to searching the raw string for a URL-like pattern
            const rawData = JSON.stringify(data);
            const match = rawData.match(/ProcessID\/([0-9a-zA-Z-]+)/i);
            if (match && match[1]) {
              newProcessId = match[1];
            }
          }
        }
      }

      if (isError) {
        toast({ title: 'Failed to start process', description: errorMsg, variant: 'destructive' });
        setIsSubmitting(false);
      } else {
        if (newProcessId) {
          // Instead of navigating immediately, start polling to wait for backend to finish inserting items
          setPollingProcessId(newProcessId);
        } else {
          onOpenChange(false);
          onSuccess?.();
          setIsSubmitting(false);
        }
      }
    } catch (e) {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl p-0 overflow-hidden">
        <DialogHeader className="border-b border-border px-6 py-4">
          <DialogTitle className="text-base font-semibold">
            Start New Process
          </DialogTitle>
        </DialogHeader>

        <div className="flex flex-col gap-6 p-6">
          <div className="flex flex-col gap-2">
            <Label htmlFor="racks" className="text-sm font-semibold">
              Racks<span className="text-destructive">*</span>
            </Label>
            <Popover open={popoverOpen} onOpenChange={setPopoverOpen}>
              <PopoverTrigger asChild>
                <Button
                  variant="outline"
                  role="combobox"
                  aria-expanded={popoverOpen}
                  className="w-full justify-between h-auto min-h-10 px-3 py-2 font-normal hover:bg-transparent"
                  disabled={isLoading || racks.length === 0}
                >
                  <div className="flex flex-wrap gap-2 items-center">
                    {selectedRacks.length > 0 ? (
                      selectedRacks.map((rack) => (
                        <Badge
                          key={rack}
                          variant="secondary"
                          className="bg-muted text-muted-foreground hover:bg-muted rounded-full px-3 py-1 font-medium flex items-center"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedRacks((prev) => prev.filter((r) => r !== rack));
                          }}
                        >
                          {rack}
                          <div className="ml-2 flex h-3 w-3 items-center justify-center rounded-full bg-muted-foreground/30 hover:bg-muted-foreground/50">
                            <X className="h-2 w-2 text-foreground" />
                          </div>
                        </Badge>
                      ))
                    ) : (
                      <span className="text-muted-foreground">{isLoading ? 'Loading racks...' : 'Select Racks...'}</span>
                    )}
                  </div>
                  <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-[--radix-popover-trigger-width] p-0" align="start">
                <Command>
                  <CommandInput placeholder="Search racks..." />
                  <CommandList>
                    <CommandEmpty>No rack found.</CommandEmpty>
                    <CommandGroup>
                      {racks.map((rack) => (
                        <CommandItem
                          key={rack}
                          value={rack}
                          onSelect={() => {
                            setSelectedRacks((prev) =>
                              prev.includes(rack)
                                ? prev.filter((r) => r !== rack)
                                : [...prev, rack]
                            );
                          }}
                        >
                          <Check
                            className={cn(
                              "mr-2 h-4 w-4",
                              selectedRacks.includes(rack) ? "opacity-100" : "opacity-0"
                            )}
                          />
                          {rack}
                        </CommandItem>
                      ))}
                    </CommandGroup>
                  </CommandList>
                </Command>
              </PopoverContent>
            </Popover>
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="assignedTo" className="text-sm font-semibold">
              Assigned To<span className="text-destructive">*</span>
            </Label>
            <Input
              id="assignedTo"
              placeholder=""
              value={assignedTo}
              onChange={(e) => setAssignedTo(e.target.value)}
              disabled={isSubmitting}
            />
          </div>
        </div>

        <div className="flex items-center justify-end gap-3 border-t border-border px-6 py-4 bg-muted/20">
          <Button
            type="button"
            variant="outline"
            className="h-9 px-6 text-sm font-semibold text-coral border-coral hover:bg-coral/10"
            onClick={() => onOpenChange(false)}
            disabled={isSubmitting}
          >
            Cancel
          </Button>
          <Button
            type="button"
            className="h-9 px-6 text-sm font-semibold bg-coral text-white hover:bg-coral/90"
            onClick={handleStartProcess}
            disabled={isSubmitting}
          >
            {isSubmitting ? 'Starting...' : 'Start Process'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default StartNewProcessDialog;
