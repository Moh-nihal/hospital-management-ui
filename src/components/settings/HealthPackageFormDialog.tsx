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
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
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
  HEALTH_PACKAGES_DETAIL_ACTION,
  HEALTH_PACKAGES_SAVE_ACTION,
  HEALTH_PACKAGES_WORKFLOW_ID,
} from '@/config';
import { cn } from '@/lib/utils';

export const HEALTH_PACKAGE_CATEGORIES = [
  'Procedure',
  'Admission',
  'Bed and nursing charges',
  'Consultation',
  'Service',
  'Investigation',
  'Radiology service',
  'Administration',
  'Blood Test',
  'Particular',
] as const;

const ACTIVE_STATUSES = ['Active', 'Inactive'] as const;

const emptyForm = {
  packageName: '',
  description: '',
  price: '',
  category: '',
  activeStatus: 'Active',
};

type FormState = typeof emptyForm;

function formatPriceForInput(v: unknown): string {
  if (v === undefined || v === null || v === '') return '';
  const n = Number(v);
  if (Number.isFinite(n)) {
    return n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  return String(v).trim();
}

/** Normalize workflow row (flat or JSON-in-a-field) into form fields + rowID for save. */
function mapDetailRowToForm(row: Record<string, unknown>): FormState & { rowID: string } {
  const rowID =
    String(row.rowID ?? row.RowID ?? row.RowId ?? row.package_GDID ?? row.Package_GDID ?? '').trim();
  return {
    packageName: String(row.PackageName ?? row['Package Name'] ?? '').trim(),
    description: String(row.Description ?? '').trim(),
    price: formatPriceForInput(row.Price),
    category: String(row.Category ?? '').trim(),
    activeStatus: String(row.ActiveStatus ?? row['Active Status'] ?? 'Active').trim() || 'Active',
    rowID,
  };
}

function firstWorkflowObject(data: unknown): Record<string, unknown> | null {
  if (!data || !Array.isArray(data) || data.length === 0) return null;
  const first = data[0];
  if (!first || typeof first !== 'object') return null;
  return first as Record<string, unknown>;
}

function parsePackageDetail(data: unknown): (FormState & { rowID: string }) | null {
  const row = firstWorkflowObject(data);
  if (!row) return null;

  const nestedKeys = ['Package', 'package', 'Detail', 'detail', 'Packages', 'Record'];
  for (const key of nestedKeys) {
    const raw = row[key];
    if (typeof raw === 'string' && raw.trim().startsWith('[')) {
      try {
        const arr = JSON.parse(raw) as unknown;
        if (Array.isArray(arr) && arr[0] && typeof arr[0] === 'object') {
          return mapDetailRowToForm(arr[0] as Record<string, unknown>);
        }
      } catch {
        /* continue */
      }
    }
    if (typeof raw === 'string' && raw.trim().startsWith('{')) {
      try {
        const obj = JSON.parse(raw) as unknown;
        if (obj && typeof obj === 'object') {
          return mapDetailRowToForm(obj as Record<string, unknown>);
        }
      } catch {
        /* continue */
      }
    }
  }

  return mapDetailRowToForm(row);
}

function buildSavePackagePayload(
  vizmode: 'add' | 'edit',
  form: FormState,
  rowID?: string,
): Record<string, string> {
  const payload: Record<string, string> = {
    action: HEALTH_PACKAGES_SAVE_ACTION,
    vizmode,
    'Package Name': form.packageName.trim(),
    Category: form.category.trim(),
    Description: form.description.trim(),
    'Active Status': form.activeStatus.trim(),
    Price: form.price.trim(),
    PackageName: form.packageName.trim(),
    ActiveStatus: form.activeStatus.trim(),
  };
  if (vizmode === 'edit' && rowID?.trim()) {
    payload.rowID = rowID.trim();
  }
  return payload;
}

export type HealthPackageFormMode = 'add' | 'edit';

type HealthPackageFormDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: HealthPackageFormMode;
  /** Required when mode is `edit` — sent as `package_GDID` to getPackageDetail. */
  packageGdid?: string | null;
  onSaved?: () => void;
};

const HealthPackageFormDialog = ({
  open,
  onOpenChange,
  mode,
  packageGdid,
  onSaved,
}: HealthPackageFormDialogProps) => {
  const { toast } = useToast();
  const [form, setForm] = useState<FormState>(emptyForm);
  const [editRowId, setEditRowId] = useState('');
  const [detailLoading, setDetailLoading] = useState(false);
  const [saveLoading, setSaveLoading] = useState(false);
  const openGen = useRef(0);
  const isMounted = useRef(true);

  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);

  const resetForAdd = useCallback(() => {
    setForm({ ...emptyForm });
    setEditRowId('');
  }, []);

  useEffect(() => {
    if (!open) return;

    if (mode === 'add') {
      resetForAdd();
      return;
    }

    const gdid = packageGdid?.trim();
    if (!gdid) {
      resetForAdd();
      return;
    }

    const gen = ++openGen.current;
    const ac = new AbortController();

    setDetailLoading(true);
    setForm(emptyForm);
    setEditRowId('');

    void (async () => {
      const { data, error } = await postToWorkflow<unknown>(
        HEALTH_PACKAGES_WORKFLOW_ID,
        {
          action: HEALTH_PACKAGES_DETAIL_ACTION,
          package_GDID: gdid,
        },
        ac.signal,
      );

      if (gen !== openGen.current || !isMounted.current) return;

      setDetailLoading(false);

      if (error) {
        if (error !== 'Request cancelled') {
          toast({
            title: 'Could not load package',
            description: typeof error === 'string' ? error : 'Please try again.',
            variant: 'destructive',
          });
        }
        return;
      }

      const parsed = parsePackageDetail(data);
      if (parsed) {
        const { rowID, ...rest } = parsed;
        setForm(rest);
        setEditRowId(rowID || gdid);
      } else {
        toast({
          title: 'Unexpected response',
          description: 'Package detail could not be read.',
          variant: 'destructive',
        });
      }
    })();

    return () => {
      ac.abort();
    };
  }, [open, mode, packageGdid, resetForAdd, toast]);

  const update = (key: keyof FormState) => (value: string) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const handleSave = async () => {
    const name = form.packageName.trim();
    const category = form.category.trim();
    const price = form.price.trim();
    const status = form.activeStatus.trim();

    if (!name) {
      toast({ title: 'Package name required', variant: 'destructive' });
      return;
    }
    if (!category) {
      toast({ title: 'Category required', variant: 'destructive' });
      return;
    }
    if (!price) {
      toast({ title: 'Price required', variant: 'destructive' });
      return;
    }
    if (!status) {
      toast({ title: 'Active status required', variant: 'destructive' });
      return;
    }

    const vizmode = mode === 'edit' ? 'edit' : 'add';
    const rowID = vizmode === 'edit' ? editRowId || packageGdid?.trim() || '' : undefined;

    if (vizmode === 'edit' && !rowID) {
      toast({ title: 'Missing row', description: 'Cannot save without a package id.', variant: 'destructive' });
      return;
    }

    const payload = buildSavePackagePayload(vizmode, form, rowID);

    setSaveLoading(true);
    try {
      const { error } = await postToWorkflow(HEALTH_PACKAGES_WORKFLOW_ID, payload);
      if (error) {
        throw new Error(typeof error === 'string' ? error : 'Save failed');
      }
      toast({
        title: vizmode === 'edit' ? 'Package updated' : 'Package saved',
        description: 'Your changes have been submitted.',
      });
      onSaved?.();
      onOpenChange(false);
    } catch (e) {
      toast({
        title: 'Could not save',
        description: e instanceof Error ? e.message : 'Please try again.',
        variant: 'destructive',
      });
    } finally {
      setSaveLoading(false);
    }
  };

  const busy = detailLoading || saveLoading;
  const fieldClass = 'bg-background';

  const categorySelectOptions = useMemo((): string[] => {
    const base: string[] = [...HEALTH_PACKAGE_CATEGORIES];
    const c = form.category.trim();
    if (c && !base.includes(c)) {
      base.push(c);
    }
    return base;
  }, [form.category]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={cn(
          'max-h-[min(90vh,720px)] gap-0 overflow-hidden p-0 sm:max-w-[640px]',
        )}
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        <DialogHeader className="space-y-0 border-b border-border px-6 py-4 pr-12 text-left">
          <DialogTitle className="text-lg font-semibold text-foreground">Health Package</DialogTitle>
        </DialogHeader>

        <div className="max-h-[min(60vh,520px)] overflow-y-auto px-6 py-5">
          {detailLoading ? (
            <div className="flex justify-center py-16">
              <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
            </div>
          ) : (
            <div className="space-y-5">
              <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
                <div className="space-y-1.5 md:col-span-1">
                  <Label htmlFor="hp-name" className="text-sm font-medium">
                    Package Name<span className="text-coral">*</span>
                  </Label>
                  <Input
                    id="hp-name"
                    value={form.packageName}
                    onChange={(e) => update('packageName')(e.target.value)}
                    placeholder="Package Name"
                    className={fieldClass}
                    disabled={busy}
                  />
                </div>
                <div className="space-y-1.5 md:col-span-1">
                  <Label htmlFor="hp-desc" className="text-sm font-medium">
                    Description
                  </Label>
                  <Textarea
                    id="hp-desc"
                    value={form.description}
                    onChange={(e) => update('description')(e.target.value)}
                    placeholder="Description"
                    className={cn('min-h-[80px] resize-y', fieldClass)}
                    disabled={busy}
                  />
                </div>
                <div className="space-y-1.5 md:col-span-1">
                  <Label htmlFor="hp-price" className="text-sm font-medium">
                    Price<span className="text-coral">*</span>
                  </Label>
                  <Input
                    id="hp-price"
                    value={form.price}
                    onChange={(e) => update('price')(e.target.value)}
                    placeholder="0.00"
                    className={fieldClass}
                    disabled={busy}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="hp-category" className="text-sm font-medium">
                    Category<span className="text-coral">*</span>
                  </Label>
                  <Select
                    value={form.category || undefined}
                    onValueChange={update('category')}
                    disabled={busy}
                  >
                    <SelectTrigger id="hp-category" className={fieldClass}>
                      <SelectValue placeholder="Select category" />
                    </SelectTrigger>
                    <SelectContent className="bg-popover max-h-[280px]">
                      {categorySelectOptions.map((c) => (
                        <SelectItem key={c} value={c}>
                          {c}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="hp-status" className="text-sm font-medium">
                    Active Status<span className="text-coral">*</span>
                  </Label>
                  <Select
                    value={form.activeStatus || undefined}
                    onValueChange={update('activeStatus')}
                    disabled={busy}
                  >
                    <SelectTrigger id="hp-status" className={fieldClass}>
                      <SelectValue placeholder="Select status" />
                    </SelectTrigger>
                    <SelectContent className="bg-popover">
                      {ACTIVE_STATUSES.map((s) => (
                        <SelectItem key={s} value={s}>
                          {s}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>
          )}
        </div>

        <DialogFooter className="gap-3 border-t border-border bg-muted/25 px-6 py-4 sm:justify-end">
          <Button
            type="button"
            variant="outline"
            className="border-coral text-coral hover:bg-coral/10"
            disabled={saveLoading}
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            className="bg-coral text-white hover:bg-coral/90"
            disabled={busy}
            onClick={() => void handleSave()}
          >
            {saveLoading ? (mode === 'edit' ? 'Updating…' : 'Saving…') : mode === 'edit' ? 'Update' : 'Save'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default HealthPackageFormDialog;
