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
  PRODUCT_CATALOG_SAVE_ACTION,
  PRODUCT_CATALOG_WORKFLOW_ID,
} from '@/config';
import type { ProductCatalogRow } from '@/types/productCatalog';
import {
  isLabProductType,
  PRODUCT_CATALOG_ACTIVE,
  PRODUCT_CATALOG_RESULT_TYPES,
  PRODUCT_CATALOG_SPECIMEN_TYPES,
  PRODUCT_CATALOG_SUB_GROUPS,
  PRODUCT_CATALOG_TYPES,
  PRODUCT_CATALOG_YES_NO,
} from '@/lib/productCatalogFormConstants';
import { cn } from '@/lib/utils';

function Req({ children }: { children: React.ReactNode }) {
  return (
    <>
      {children} <span className="text-destructive">*</span>
    </>
  );
}

const emptyForm = {
  productType: '',
  productName: '',
  description: '',
  methodology: '',
  tat: '',
  preparationInstructions: '',
  equipment: '',
  unitRequired: '',
  reportingUnit: '',
  subGroup: '',
  integrationCode: '',
  activeStatus: '',
  resultType: '',
  specimenType: '',
  isDrug: '',
  specialCondition: '',
  expectedResult: '',
};

type FormState = typeof emptyForm;

export type ProductCatalogFormMode = 'add' | 'edit';

function rowToForm(row: ProductCatalogRow): FormState {
  return {
    productType: row.ProductType?.trim() ?? '',
    productName: row.ProductName?.trim() ?? '',
    description: row.Description?.trim() ?? '',
    methodology: row.Methodology?.trim() ?? '',
    tat: row.TAT?.trim() ?? '',
    preparationInstructions: row.Instructions?.trim() ?? '',
    equipment: row.Equipment?.trim() ?? '',
    unitRequired: row.UnitRequired?.trim() ?? '',
    reportingUnit: row.ReportingUnit?.trim() ?? row.ResultUnit?.trim() ?? '',
    subGroup: row.SubGroup?.trim() ?? '',
    integrationCode: row.IntegrationCode?.trim() ?? '',
    activeStatus: row.ActiveStatus?.trim() ?? '',
    resultType: row.ResultType?.trim() ?? '',
    specimenType: row.SpecimenType?.trim() ?? '',
    isDrug: row.IsDrug?.trim() ?? '',
    specialCondition: normalizeRichTextHtml(
      row.SpecialCondition?.trim() ?? row.NormalRange?.trim() ?? row.normalRange?.trim() ?? '',
    ),
    expectedResult: row.ExpectedResult?.trim() ?? '',
  };
}

/** Build save payload with PascalCase / workflow field names only. */
function buildProductCatalogSavePayload(
  form: FormState,
  vizmode: 'add' | 'edit',
  editProductGdid: string,
  editRowId: string,
): Record<string, string> {
  const v = {
    productType: form.productType.trim(),
    productName: form.productName.trim(),
    description: form.description.trim(),
    methodology: form.methodology.trim(),
    tat: form.tat.trim(),
    preparationInstructions: form.preparationInstructions.trim(),
    equipment: form.equipment.trim(),
    unitRequired: form.unitRequired.trim(),
    reportingUnit: form.reportingUnit.trim(),
    subGroup: form.subGroup.trim(),
    integrationCode: form.integrationCode.trim(),
    activeStatus: form.activeStatus.trim(),
    resultType: form.resultType.trim(),
    specimenType: form.specimenType.trim(),
    isDrug: form.isDrug.trim(),
    specialCondition: form.specialCondition.trim(),
    expectedResult: form.expectedResult.trim(),
    normalRange: '',
  };

  const payload: Record<string, string> = {
    action: PRODUCT_CATALOG_SAVE_ACTION,
    vizmode,
    ProductType: v.productType,
    ProductName: v.productName,
    Description: v.description,
    Methodology: v.methodology,
    Equipment: v.equipment,
    SubGroup: v.subGroup,
    ResultType: v.resultType,
    IsDrug: v.isDrug,
    TAT: v.tat,
    UnitRequired: v.unitRequired,
    IntegrationCode: v.integrationCode,
    SpecimenType: v.specimenType,
    PreparationInstructions: v.preparationInstructions,
    ReportingUnit: v.reportingUnit,
    ActiveStatus: v.activeStatus,
    SpecialCondition: v.specialCondition,
    NormalRange: v.normalRange,
    ExpectedResult: v.expectedResult,
    ResultUnit: v.reportingUnit,
  };

  if (vizmode === 'edit') {
    const rid = editRowId.trim();
    const gdid = editProductGdid.trim();
    if (rid) payload.rowID = rid;
    if (gdid) payload.Product_GDID = gdid;
  }

  return payload;
}

type ProductCatalogFormDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: ProductCatalogFormMode;
  /** When editing, seed the form from the table row. */
  initialRow?: ProductCatalogRow | null;
  onSaved?: () => void;
};

const ProductCatalogFormDialog = ({
  open,
  onOpenChange,
  mode,
  initialRow,
  onSaved,
}: ProductCatalogFormDialogProps) => {
  const { toast } = useToast();
  const [form, setForm] = useState<FormState>({ ...emptyForm });
  const [saveLoading, setSaveLoading] = useState(false);
  const [editProductGdid, setEditProductGdid] = useState('');
  const [editRowId, setEditRowId] = useState('');
  const openGen = useRef(0);
  const isMounted = useRef(true);

  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);

  const resetAdd = useCallback(() => {
    setForm({ ...emptyForm });
    setEditProductGdid('');
    setEditRowId('');
  }, []);

  useEffect(() => {
    if (!open) return;
    const gen = ++openGen.current;

    if (mode === 'add') {
      resetAdd();
      return;
    }

    const row = initialRow;
    if (!row || gen !== openGen.current) {
      if (gen === openGen.current) resetAdd();
      return;
    }

    setForm(rowToForm(row));
    setEditProductGdid(row.Product_GDID?.trim() ?? '');
    setEditRowId(row.rowID?.trim() ?? '');
  }, [open, mode, initialRow, resetAdd]);

  const isLab = useMemo(() => isLabProductType(form.productType), [form.productType]);

  /** Lab + "Unit Required?" = No → reporting unit is optional. */
  const isReportingUnitRequired = useMemo(
    () => isLab && form.unitRequired.trim().toLowerCase() !== 'no',
    [isLab, form.unitRequired],
  );

  /** Lab + Result type Dropdown → expected result (comma-separated options) is required. */
  const isExpectedResultRequired = useMemo(
    () => isLab && form.resultType.trim().toLowerCase() === 'dropdown',
    [isLab, form.resultType],
  );

  const update = (key: keyof FormState) => (value: string) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const setProductType = (value: string) => {
    setForm((prev) => ({
      ...prev,
      productType: value,
      ...(isLabProductType(value)
        ? {}
        : {
          methodology: '',
          tat: '',
          preparationInstructions: '',
          equipment: '',
          unitRequired: '',
          reportingUnit: '',
          subGroup: '',
          integrationCode: '',
          resultType: '',
          specimenType: '',
          isDrug: '',
          specialCondition: '',
          expectedResult: '',
        }),
    }));
  };

  const subGroupOptions = useMemo(() => {
    const base = [...PRODUCT_CATALOG_SUB_GROUPS];
    const s = form.subGroup.trim();
    if (s && !base.includes(s as (typeof base)[number])) base.push(s);
    return base;
  }, [form.subGroup]);

  const specimenOptions = useMemo(() => {
    const base = [...PRODUCT_CATALOG_SPECIMEN_TYPES];
    const s = form.specimenType.trim();
    if (s && !base.includes(s as (typeof base)[number])) base.push(s);
    return base;
  }, [form.specimenType]);

  const resultTypeOptions = useMemo(() => {
    const base = [...PRODUCT_CATALOG_RESULT_TYPES];
    const r = form.resultType.trim();
    if (r && !base.includes(r as (typeof base)[number])) base.push(r);
    return base;
  }, [form.resultType]);

  const handleSave = async () => {
    if (!form.productType.trim()) {
      toast({ title: 'Product type is required.', variant: 'destructive' });
      return;
    }
    if (!form.productName.trim()) {
      toast({ title: 'Product name is required.', variant: 'destructive' });
      return;
    }
    if (!form.activeStatus.trim()) {
      toast({ title: 'Active status is required.', variant: 'destructive' });
      return;
    }
    if (isLab) {
      if (!form.specimenType.trim()) {
        toast({ title: 'Specimen type is required for lab tests.', variant: 'destructive' });
        return;
      }
      if (!form.unitRequired.trim()) {
        toast({ title: 'Unit required is required for lab tests.', variant: 'destructive' });
        return;
      }
      if (isReportingUnitRequired && !form.reportingUnit.trim()) {
        toast({ title: 'Reporting unit is required for lab tests.', variant: 'destructive' });
        return;
      }
      if (!form.resultType.trim()) {
        toast({ title: 'Result type is required for lab tests.', variant: 'destructive' });
        return;
      }
      if (isExpectedResultRequired && !form.expectedResult.trim()) {
        toast({
          title: 'Expected result is required when result type is Dropdown.',
          variant: 'destructive',
        });
        return;
      }
    }

    const vizmode = mode === 'edit' ? 'edit' : 'add';
    const payload = buildProductCatalogSavePayload(form, vizmode, editProductGdid, editRowId);

    setSaveLoading(true);
    try {
      const { error } = await postToWorkflow<unknown>(PRODUCT_CATALOG_WORKFLOW_ID, payload);
      if (!isMounted.current) return;
      if (error) {
        toast({
          title: 'Could not save product',
          description: typeof error === 'string' ? error : 'Please try again.',
          variant: 'destructive',
        });
        return;
      }
      toast({
        title: vizmode === 'edit' ? 'Product updated' : 'Product saved',
        description: 'The product catalog was updated successfully.',
      });
      onSaved?.();
      onOpenChange(false);
    } finally {
      if (isMounted.current) setSaveLoading(false);
    }
  };

  const fieldGrid = 'grid grid-cols-1 gap-x-4 gap-y-5 md:grid-cols-3';
  const cell = 'space-y-2 min-w-0';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={cn(
          'flex max-h-[min(92vh,920px)] w-[calc(100vw-1rem)] max-w-5xl flex-col gap-0 overflow-hidden p-0 sm:rounded-xl',
        )}
      >
        <DialogHeader className="border-b border-border px-6 py-4 pr-14 text-left">
          <DialogTitle className="text-lg font-semibold">Product Catalog</DialogTitle>
        </DialogHeader>

        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
          <div className={fieldGrid}>
            <div className={cell}>
              <Label>
                <Req>Product Type</Req>
              </Label>
              <Select
                value={form.productType || '__pt__'}
                onValueChange={(v) => setProductType(v === '__pt__' ? '' : v)}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__pt__">Select</SelectItem>
                  {PRODUCT_CATALOG_TYPES.map((t) => (
                    <SelectItem key={t} value={t}>
                      {t}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className={cell}>
              <Label>
                <Req>Product Name</Req>
              </Label>
              <Input value={form.productName} onChange={(e) => update('productName')(e.target.value)} />
            </div>
            <div className={cell}>
              <Label>
                <Req>Active Status</Req>
              </Label>
              <Select
                value={form.activeStatus || '__as__'}
                onValueChange={(v) => update('activeStatus')(v === '__as__' ? '' : v)}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__as__">Select</SelectItem>
                  {PRODUCT_CATALOG_ACTIVE.map((s) => (
                    <SelectItem key={s} value={s}>
                      {s}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className={cn(cell, 'md:col-span-3')}>
              <Label>Description</Label>
              <Input value={form.description} onChange={(e) => update('description')(e.target.value)} />
            </div>
          </div>

          {isLab && (
            <div className={cn(fieldGrid, 'mt-1 border-t border-border pt-5')}>
              <div className={cell}>
                <Label>Methodology</Label>
                <Input
                  value={form.methodology}
                  onChange={(e) => update('methodology')(e.target.value)}
                />
              </div>
              <div className={cell}>
                <Label>TAT (Turnaround Time)</Label>
                <Input value={form.tat} onChange={(e) => update('tat')(e.target.value)} />
              </div>
              <div className={cell}>
                <Label>Preparation Instructions</Label>
                <Input
                  value={form.preparationInstructions}
                  onChange={(e) => update('preparationInstructions')(e.target.value)}
                />
              </div>

              <div className={cell}>
                <Label>Equipment</Label>
                <Input value={form.equipment} onChange={(e) => update('equipment')(e.target.value)} />
              </div>
              <div className={cell}>
                <Label>
                  <Req>Unit Required?</Req>
                </Label>
                <Select
                  value={form.unitRequired || '__ur__'}
                  onValueChange={(v) => update('unitRequired')(v === '__ur__' ? '' : v)}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__ur__">Select</SelectItem>
                    {PRODUCT_CATALOG_YES_NO.map((o) => (
                      <SelectItem key={o} value={o}>
                        {o}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className={cell}>
                <Label>
                  {isReportingUnitRequired ? <Req>Reporting Unit</Req> : 'Reporting Unit'}
                </Label>
                <Input
                  value={form.reportingUnit}
                  onChange={(e) => update('reportingUnit')(e.target.value)}
                />
              </div>

              <div className={cell}>
                <Label>
                  <Req>Result Type</Req>
                </Label>
                <Select
                  value={form.resultType || '__rt__'}
                  onValueChange={(v) => update('resultType')(v === '__rt__' ? '' : v)}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__rt__">Select</SelectItem>
                    {resultTypeOptions.map((r) => (
                      <SelectItem key={r} value={r}>
                        {r}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className={cell}>
                <Label>
                  <Req>Specimen Type</Req>
                </Label>
                <Select
                  value={form.specimenType || '__none__'}
                  onValueChange={(v) => update('specimenType')(v === '__none__' ? '' : v)}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">Select</SelectItem>
                    {specimenOptions.map((s) => (
                      <SelectItem key={s} value={s}>
                        {s}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className={cell}>
                <Label>Is Drug</Label>
                <Select
                  value={form.isDrug || '__none__'}
                  onValueChange={(v) => update('isDrug')(v === '__none__' ? '' : v)}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">Select</SelectItem>
                    {PRODUCT_CATALOG_YES_NO.map((o) => (
                      <SelectItem key={o} value={o}>
                        {o}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className={cell}>
                <Label>Sub Group</Label>
                <Select
                  value={form.subGroup || '__none__'}
                  onValueChange={(v) => update('subGroup')(v === '__none__' ? '' : v)}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">Select</SelectItem>
                    {subGroupOptions.map((s) => (
                      <SelectItem key={s} value={s}>
                        {s}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className={cn(cell, 'md:col-span-2')}>
                <Label>Integration Code</Label>
                <Input
                  value={form.integrationCode}
                  onChange={(e) => update('integrationCode')(e.target.value)}
                />
              </div>

              <div className={cn(cell, 'md:col-span-3')}>
                <Label>Special Condition</Label>
                <RichTextEditor
                  value={form.specialCondition}
                  onChange={update('specialCondition')}
                  minHeight={180}
                />
              </div>

              {isExpectedResultRequired && (
                <div className={cn(cell, 'md:col-span-3')}>
                  <Label>
                    <Req>Expected Result</Req>
                  </Label>
                  <Textarea
                    value={form.expectedResult}
                    onChange={(e) => update('expectedResult')(e.target.value)}
                    placeholder="Please enter the results in comma-separated format (e.g., Positive, Negative)."
                    rows={3}
                    className="min-h-[88px] resize-y"
                  />
                </div>
              )}
            </div>
          )}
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
            disabled={saveLoading}
          >
            {saveLoading ? (mode === 'edit' ? 'Updating…' : 'Saving…') : mode === 'edit' ? 'Update' : 'Save'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default ProductCatalogFormDialog;
