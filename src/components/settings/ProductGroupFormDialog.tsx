import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SquareArrowOutUpRight } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { normalizeRichTextHtml, RichTextEditor } from '@/components/editor/RichTextEditor';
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
  PRODUCT_GROUP_GET_EDIT_DETAILS_ACTION,
  PRODUCT_GROUP_SAVE_ACTION,
  PRODUCT_GROUP_WORKFLOW_ID,
} from '@/config';
import { HEALTH_PACKAGE_CATEGORIES } from '@/components/settings/HealthPackageFormDialog';
import { cn } from '@/lib/utils';

const ACTIVE_STATUSES = ['Active', 'Inactive'] as const;

/** Fixed options from product workflow. */
const PRODUCT_TYPES = ['Lab Test', 'Scan', 'Material', 'Service'] as const;

const IS_CULTURE_OPTIONS = ['Yes', 'No'] as const;

const DEPARTMENTS = [
  'Pathology',
  'Histopathology',
  'Microbiology',
  'Biochemistry',
  'Hematology',
  'Immunology',
  'Molecular',
  'General Laboratory',
  'Radiology',
  'Other',
] as const;

/** Specimen type options (deduped; order preserved from product config). */
const SPECIMEN_TYPES = [
  'ASCITIC FLUID',
  'BLOOD',
  'Bone Marrow Smear',
  'CITRATE ESR',
  'EDTA WHOLE BLOOD',
  'HISTOPATHOLOGY ( DOUBLE EXTRA LARGE SPECIMEN )',
  'pharyngeal & Orophare',
  'PLASMA',
  'PLEURAL FLUID',
  'PUS',
  'SEMEN',
  'SERUM / FLOURIDE PLASMA',
  'sodium citrate',
  'SPUTUM',
  'STOOL',
  'SWAB',
  'TISSUE',
  'URINE',
] as const;

const emptyForm = {
  category: '',
  specialty: '',
  productType: '',
  department: '',
  groupName: '',
  shortName: '',
  description: '',
  price: '',
  specimenType: '',
  methodology: '',
  tat: '',
  activeStatus: '',
  categorySortOrder: '',
  isCulture: '',
  freeText: '',
  comments: '',
  notes: '',
  interpretation: '',
};

type FormState = typeof emptyForm;

export type ProductGroupFormMode = 'add' | 'edit';

function stringField(row: Record<string, unknown>, key: string): string {
  return String(row[key] ?? '').trim();
}

function priceToFormString(value: unknown): string {
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  if (typeof value === 'string') return value.trim();
  return '';
}

/** Parses workflow array response: first row's `Details` is a JSON string of detail objects. */
function parseProductGroupEditDetail(data: unknown): {
  form: FormState;
  groupGdid: string;
  rowId: string;
} | null {
  if (!data || !Array.isArray(data) || data.length === 0) return null;
  const first = data[0] as Record<string, unknown>;
  const detailsRaw = first.Details ?? first.details;
  if (typeof detailsRaw !== 'string' || !detailsRaw.trim()) return null;
  try {
    const arr = JSON.parse(detailsRaw) as unknown;
    if (!Array.isArray(arr) || arr.length === 0 || !arr[0] || typeof arr[0] !== 'object') return null;
    const row = arr[0] as Record<string, unknown>;
    const form: FormState = {
      category: stringField(row, 'Category'),
      specialty: stringField(row, 'Specialty'),
      productType: stringField(row, 'ProductType'),
      department: stringField(row, 'Department'),
      groupName: stringField(row, 'GroupName'),
      shortName: stringField(row, 'ShortName'),
      description: stringField(row, 'Description'),
      price: priceToFormString(row.Price),
      specimenType: stringField(row, 'SpecimenType'),
      methodology: stringField(row, 'Methodology'),
      tat: stringField(row, 'TAT'),
      activeStatus: stringField(row, 'ActiveStatus'),
      categorySortOrder: stringField(row, 'CategorySortOrder'),
      isCulture: stringField(row, 'IsCulture'),
      freeText: normalizeRichTextHtml(stringField(row, 'FreeText')),
      comments: normalizeRichTextHtml(stringField(row, 'Comments')),
      notes: normalizeRichTextHtml(stringField(row, 'Notes')),
      interpretation: normalizeRichTextHtml(stringField(row, 'Interpretation')),
    };
    return {
      form,
      groupGdid: stringField(row, 'Group_GDID'),
      rowId: stringField(row, 'rowID'),
    };
  } catch {
    return null;
  }
}

function buildSavePayload(
  form: FormState,
  isLabTest: boolean,
  vizmode: 'add' | 'edit',
  identifiers?: { groupGdid: string; rowId: string },
): Record<string, string> {
  const payload: Record<string, string> = {
    action: PRODUCT_GROUP_SAVE_ACTION,
    vizmode,
    Category: form.category.trim(),
    Specialty: form.specialty.trim(),
    ProductType: form.productType.trim(),
    Department: isLabTest ? form.department.trim() : '',
    GroupName: form.groupName.trim(),
    ShortName: isLabTest ? form.shortName.trim() : '',
    Description: form.description.trim(),
    Price: form.price.trim(),
    SpecimenType: isLabTest ? form.specimenType.trim() : '',
    ActiveStatus: form.activeStatus.trim(),
    CategorySortOrder: form.categorySortOrder.trim(),
    ...(isLabTest
      ? {
          Methodology: form.methodology.trim(),
          TAT: form.tat.trim(),
          IsCulture: form.isCulture.trim(),
          FreeText: form.freeText.trim(),
          Comments: form.comments.trim(),
          Notes: form.notes.trim(),
          Interpretation: form.interpretation.trim(),
        }
      : {
          Methodology: '',
          TAT: '',
          IsCulture: '',
          FreeText: '',
          Comments: '',
          Notes: '',
          Interpretation: '',
        }),
  };
  if (vizmode === 'edit' && identifiers) {
    if (identifiers.groupGdid) payload.Group_GDID = identifiers.groupGdid;
    if (identifiers.rowId) payload.rowID = identifiers.rowId;
  }
  return payload;
}

type ProductGroupFormDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** When `edit`, {@link groupGdid} is required to load details. */
  mode: ProductGroupFormMode;
  /** Product group id from the list row; sent as `groupgdid` to {@link PRODUCT_GROUP_GET_EDIT_DETAILS_ACTION}. */
  groupGdid?: string | null;
  onSaved?: () => void;
};

const ProductGroupFormDialog = ({
  open,
  onOpenChange,
  mode,
  groupGdid,
  onSaved,
}: ProductGroupFormDialogProps) => {
  const { toast } = useToast();
  const [form, setForm] = useState<FormState>({ ...emptyForm });
  const [saveLoading, setSaveLoading] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [editGroupGdid, setEditGroupGdid] = useState('');
  const [editRowId, setEditRowId] = useState('');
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
    setEditGroupGdid('');
    setEditRowId('');
  }, []);

  useEffect(() => {
    if (!open) return;

    if (mode === 'add') {
      resetForAdd();
      return;
    }

    const gdid = groupGdid?.trim();
    if (!gdid) {
      resetForAdd();
      return;
    }

    const gen = ++openGen.current;
    const ac = new AbortController();

    setDetailLoading(true);
    setForm({ ...emptyForm });
    setEditGroupGdid('');
    setEditRowId('');

    void (async () => {
      const { data, error } = await postToWorkflow<unknown>(
        PRODUCT_GROUP_WORKFLOW_ID,
        {
          action: PRODUCT_GROUP_GET_EDIT_DETAILS_ACTION,
          groupgdid: gdid,
        },
        ac.signal,
      );

      if (gen !== openGen.current || !isMounted.current) return;

      setDetailLoading(false);

      if (error) {
        if (error !== 'Request cancelled') {
          toast({
            title: 'Could not load product group',
            description: typeof error === 'string' ? error : 'Please try again.',
            variant: 'destructive',
          });
        }
        return;
      }

      const parsed = parseProductGroupEditDetail(data);
      if (parsed) {
        setForm(parsed.form);
        setEditGroupGdid(parsed.groupGdid || gdid);
        setEditRowId(parsed.rowId);
      } else {
        toast({
          title: 'Unexpected response',
          description: 'Product group details could not be read.',
          variant: 'destructive',
        });
      }
    })();

    return () => {
      ac.abort();
    };
  }, [open, mode, groupGdid, resetForAdd, toast]);

  const update = (key: keyof FormState) => (value: string) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const isLabTest = form.productType.trim() === 'Lab Test';

  const setProductType = (value: string) => {
    setForm((prev) => ({
      ...prev,
      productType: value,
      ...(value !== 'Lab Test'
        ? {
            department: '',
            shortName: '',
            specimenType: '',
            methodology: '',
            tat: '',
            isCulture: '',
            freeText: '',
            comments: '',
            notes: '',
            interpretation: '',
          }
        : {}),
    }));
  };

  const categoryOptions = useMemo((): string[] => {
    const base: string[] = [...HEALTH_PACKAGE_CATEGORIES];
    const c = form.category.trim();
    if (c && !base.includes(c)) base.push(c);
    return base;
  }, [form.category]);

  const departmentOptions = useMemo((): string[] => {
    const base: string[] = [...DEPARTMENTS];
    const d = form.department.trim();
    if (d && !base.includes(d)) base.push(d);
    return base;
  }, [form.department]);

  const specimenOptions = useMemo((): string[] => {
    const base: string[] = [...SPECIMEN_TYPES];
    const s = form.specimenType.trim();
    if (s && !base.includes(s)) base.push(s);
    return base;
  }, [form.specimenType]);

  const handleSave = async () => {
    if (!form.category.trim()) {
      toast({ title: 'Category required', variant: 'destructive' });
      return;
    }
    if (!form.productType.trim()) {
      toast({ title: 'Product type required', variant: 'destructive' });
      return;
    }
    if (isLabTest) {
      if (!form.department.trim()) {
        toast({ title: 'Department required', variant: 'destructive' });
        return;
      }
      if (!form.shortName.trim()) {
        toast({ title: 'Short name required', variant: 'destructive' });
        return;
      }
      if (!form.specimenType.trim()) {
        toast({ title: 'Specimen type required', variant: 'destructive' });
        return;
      }
    }
    if (!form.groupName.trim()) {
      toast({ title: 'Group name required', variant: 'destructive' });
      return;
    }
    if (!form.price.trim()) {
      toast({ title: 'Price required', variant: 'destructive' });
      return;
    }
    if (!form.activeStatus.trim()) {
      toast({ title: 'Active status required', variant: 'destructive' });
      return;
    }

    const vizmode = mode === 'edit' ? 'edit' : 'add';
    const idGroup = editGroupGdid.trim() || groupGdid?.trim() || '';
    const idRow = editRowId.trim();
    if (vizmode === 'edit' && !idGroup) {
      toast({
        title: 'Missing group id',
        description: 'Cannot save without a group identifier.',
        variant: 'destructive',
      });
      return;
    }

    setSaveLoading(true);
    try {
      const { error } = await postToWorkflow(
        PRODUCT_GROUP_WORKFLOW_ID,
        buildSavePayload(
          form,
          isLabTest,
          vizmode,
          vizmode === 'edit' ? { groupGdid: idGroup, rowId: idRow } : undefined,
        ),
      );
      if (error) {
        throw new Error(typeof error === 'string' ? error : 'Save failed');
      }
      toast({
        title: vizmode === 'edit' ? 'Product group updated' : 'Product group saved',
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

  const fieldClass = 'bg-background';
  const busy = detailLoading || saveLoading;

  const cell = 'space-y-1.5 min-w-0';
  const row3 = 'grid grid-cols-1 gap-x-4 gap-y-5 sm:grid-cols-2 lg:grid-cols-3';
  const row2 = 'grid grid-cols-1 gap-x-4 gap-y-5 sm:grid-cols-2';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={cn(
          'max-h-[min(92vh,880px)] gap-0 overflow-hidden p-0 sm:max-w-[960px]',
        )}
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        <DialogHeader className="relative space-y-0 border-b border-border px-6 py-4 pr-14 text-left">
          <DialogTitle className="text-lg font-semibold text-foreground pr-8">
            {mode === 'edit' ? 'Edit product group' : 'Product Group'}
          </DialogTitle>
          <button
            type="button"
            className="absolute right-11 top-4 rounded-sm p-1 text-muted-foreground opacity-80 transition-opacity hover:bg-accent hover:opacity-100 focus:outline-none focus:ring-2 focus:ring-ring"
            aria-label="Open in full view"
            onClick={() =>
              toast({
                title: 'Full view',
                description: 'Full-page editor is not available in this build.',
              })
            }
          >
            <SquareArrowOutUpRight className="h-4 w-4" />
          </button>
        </DialogHeader>

        <div className="max-h-[min(68vh,640px)] overflow-y-auto px-6 py-5">
          {detailLoading ? (
            <div className="flex justify-center py-16">
              <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
            </div>
          ) : (
            <>
          <div className="space-y-5">
            {/* Classification */}
            <div className={row3}>
            <div className={cell}>
              <Label htmlFor="pg-category" className="text-sm font-medium">
                Category<span className="text-coral">*</span>
              </Label>
              <Select
                value={form.category || undefined}
                onValueChange={update('category')}
                disabled={busy}
              >
                <SelectTrigger id="pg-category" className={fieldClass}>
                  <SelectValue placeholder="Select" />
                </SelectTrigger>
                <SelectContent className="max-h-[280px] bg-popover">
                  {categoryOptions.map((c) => (
                    <SelectItem key={c} value={c}>
                      {c}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className={cell}>
              <Label htmlFor="pg-specialty" className="text-sm font-medium">
                Specialty
              </Label>
              <Input
                id="pg-specialty"
                value={form.specialty}
                onChange={(e) => update('specialty')(e.target.value)}
                className={fieldClass}
                disabled={busy}
              />
            </div>
            <div className={cell}>
              <Label htmlFor="pg-product-type" className="text-sm font-medium">
                Product Type<span className="text-coral">*</span>
              </Label>
              <Select
                value={form.productType || undefined}
                onValueChange={setProductType}
                disabled={busy}
              >
                <SelectTrigger id="pg-product-type" className={fieldClass}>
                  <SelectValue placeholder="Select" />
                </SelectTrigger>
                <SelectContent className="bg-popover">
                  {PRODUCT_TYPES.map((t) => (
                    <SelectItem key={t} value={t}>
                      {t}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            </div>

            {/* Identity */}
            {isLabTest ? (
              <div className={row3}>
                <div className={cell}>
                  <Label htmlFor="pg-department" className="text-sm font-medium">
                    Department<span className="text-coral">*</span>
                  </Label>
                  <Select
                    value={form.department || undefined}
                    onValueChange={update('department')}
                    disabled={busy}
                  >
                    <SelectTrigger id="pg-department" className={fieldClass}>
                      <SelectValue placeholder="Select" />
                    </SelectTrigger>
                    <SelectContent className="max-h-[280px] bg-popover">
                      {departmentOptions.map((d) => (
                        <SelectItem key={d} value={d}>
                          {d}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className={cell}>
                  <Label htmlFor="pg-group-name" className="text-sm font-medium">
                    Group Name<span className="text-coral">*</span>
                  </Label>
                  <Input
                    id="pg-group-name"
                    value={form.groupName}
                    onChange={(e) => update('groupName')(e.target.value)}
                    className={fieldClass}
                    disabled={busy}
                  />
                </div>
                <div className={cell}>
                  <Label htmlFor="pg-short-name" className="text-sm font-medium">
                    Short Name<span className="text-coral">*</span>
                  </Label>
                  <Input
                    id="pg-short-name"
                    value={form.shortName}
                    onChange={(e) => update('shortName')(e.target.value)}
                    className={fieldClass}
                    disabled={busy}
                  />
                </div>
              </div>
            ) : (
              <div className={cell}>
                <Label htmlFor="pg-group-name" className="text-sm font-medium">
                  Group Name<span className="text-coral">*</span>
                </Label>
                <Input
                  id="pg-group-name"
                  value={form.groupName}
                  onChange={(e) => update('groupName')(e.target.value)}
                  className={fieldClass}
                  disabled={busy}
                />
              </div>
            )}

            {/* Description & price */}
            <div className="grid grid-cols-1 gap-x-4 gap-y-5 lg:grid-cols-12">
              <div className={cn(cell, 'lg:col-span-8')}>
                <Label htmlFor="pg-description" className="text-sm font-medium">
                  Description
                </Label>
                <Input
                  id="pg-description"
                  value={form.description}
                  onChange={(e) => update('description')(e.target.value)}
                  className={fieldClass}
                  disabled={busy}
                />
              </div>
              <div className={cn(cell, 'lg:col-span-4')}>
                <Label htmlFor="pg-price" className="text-sm font-medium">
                  Price<span className="text-coral">*</span>
                </Label>
                <Input
                  id="pg-price"
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step="0.01"
                  value={form.price}
                  onChange={(e) => update('price')(e.target.value)}
                  placeholder="0.00"
                  className={cn(fieldClass, 'max-w-[200px] lg:max-w-none')}
                  disabled={busy}
                />
              </div>
            </div>

            {/* Lab test details */}
            {isLabTest && (
              <div className={row3}>
                <div className={cell}>
                  <Label htmlFor="pg-specimen" className="text-sm font-medium">
                    Specimen Type<span className="text-coral">*</span>
                  </Label>
                  <Select
                    value={form.specimenType || undefined}
                    onValueChange={update('specimenType')}
                    disabled={busy}
                  >
                    <SelectTrigger id="pg-specimen" className={fieldClass}>
                      <SelectValue placeholder="Select" />
                    </SelectTrigger>
                    <SelectContent className="max-h-[280px] bg-popover">
                      {specimenOptions.map((s) => (
                        <SelectItem key={s} value={s}>
                          {s}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className={cell}>
                  <Label htmlFor="pg-methodology" className="text-sm font-medium">
                    Methodology
                  </Label>
                  <Input
                    id="pg-methodology"
                    value={form.methodology}
                    onChange={(e) => update('methodology')(e.target.value)}
                    className={fieldClass}
                    disabled={busy}
                  />
                </div>
                <div className={cell}>
                  <Label htmlFor="pg-tat" className="text-sm font-medium">
                    TAT
                  </Label>
                  <Input
                    id="pg-tat"
                    value={form.tat}
                    onChange={(e) => update('tat')(e.target.value)}
                    className={fieldClass}
                    disabled={busy}
                    placeholder="Turnaround time"
                  />
                </div>
              </div>
            )}

            {/* Status & ordering */}
            <div className={isLabTest ? row3 : row2}>
              <div className={cell}>
                <Label htmlFor="pg-status" className="text-sm font-medium">
                  Active Status<span className="text-coral">*</span>
                </Label>
                <Select
                  value={form.activeStatus || undefined}
                  onValueChange={update('activeStatus')}
                  disabled={busy}
                >
                  <SelectTrigger id="pg-status" className={fieldClass}>
                    <SelectValue placeholder="Select" />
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
              <div className={cell}>
                <Label htmlFor="pg-sort-order" className="text-sm font-medium">
                  Category Sort Order
                </Label>
                <Input
                  id="pg-sort-order"
                  type="number"
                  min={0}
                  step={1}
                  value={form.categorySortOrder}
                  onChange={(e) => {
                    const v = e.target.value;
                    if (v === '') {
                      update('categorySortOrder')('');
                      return;
                    }
                    const n = Number(v);
                    if (Number.isFinite(n) && n >= 0) {
                      update('categorySortOrder')(String(Math.trunc(n)));
                    }
                  }}
                  className={cn(fieldClass, 'max-w-[200px] lg:max-w-none')}
                  disabled={busy}
                />
              </div>
              {isLabTest ? (
                <div className={cell}>
                  <Label htmlFor="pg-is-culture" className="text-sm font-medium">
                    Is Culture
                  </Label>
                  <Select
                    value={form.isCulture || undefined}
                    onValueChange={update('isCulture')}
                    disabled={busy}
                  >
                    <SelectTrigger id="pg-is-culture" className={fieldClass}>
                      <SelectValue placeholder="Select" />
                    </SelectTrigger>
                    <SelectContent className="bg-popover">
                      {IS_CULTURE_OPTIONS.map((s) => (
                        <SelectItem key={s} value={s}>
                          {s}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              ) : null}
            </div>
          </div>

          {isLabTest && (
          <div className="mt-6 space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="pg-freetext" className="text-sm font-medium">
                FreeText
              </Label>
              <RichTextEditor
                id="pg-freetext"
                value={form.freeText}
                onChange={update('freeText')}
                disabled={busy}
                minHeight={160}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pg-comments" className="text-sm font-medium">
                Comments
              </Label>
              <RichTextEditor
                id="pg-comments"
                value={form.comments}
                onChange={update('comments')}
                disabled={busy}
                minHeight={160}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pg-notes" className="text-sm font-medium">
                Notes
              </Label>
              <RichTextEditor
                id="pg-notes"
                value={form.notes}
                onChange={update('notes')}
                disabled={busy}
                minHeight={160}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pg-interpretation" className="text-sm font-medium">
                Interpretation
              </Label>
              <RichTextEditor
                id="pg-interpretation"
                value={form.interpretation}
                onChange={update('interpretation')}
                disabled={busy}
                minHeight={160}
              />
            </div>
          </div>
          )}
            </>
          )}
        </div>

        <DialogFooter className="gap-3 border-t border-border bg-muted/25 px-6 py-4 sm:justify-end">
          <Button
            type="button"
            variant="outline"
            className="border-coral text-coral hover:bg-coral/10"
            disabled={busy}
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

export default ProductGroupFormDialog;
