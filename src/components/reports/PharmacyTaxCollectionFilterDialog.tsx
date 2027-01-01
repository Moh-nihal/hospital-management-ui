import { useState, type ComponentProps } from 'react';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { Info } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import BillDateRangePicker from '@/components/reports/BillDateRangePicker';
import {
  emptyPharmacyTaxCollectionAdvancedFilters,
  type PharmacyTaxCollectionAdvancedFilters,
} from '@/lib/pharmacyTaxCollectionWorkflow';

function UnderlineField({
  label,
  className,
  inputClassName,
  tooltip,
  ...inputProps
}: {
  label: string;
  className?: string;
  inputClassName?: string;
  tooltip?: string;
} & ComponentProps<typeof Input>) {
  return (
    <div
      className={cn('grid grid-cols-[minmax(140px,32%)_1fr] items-center gap-3 py-3', className)}
    >
      <span className="text-sm font-medium text-foreground">{label}</span>
      <div className="flex items-center gap-1.5">
        <Input
          {...inputProps}
          className={cn(
            'h-9 border-0 border-b border-border rounded-none bg-transparent px-0 py-1 shadow-none flex-1',
            'placeholder:text-muted-foreground/80 focus-visible:ring-0 focus-visible:ring-offset-0',
            inputClassName,
          )}
        />
        {tooltip && (
          <TooltipProvider delayDuration={200}>
            <Tooltip>
              <TooltipTrigger asChild>
                <Info className="h-3.5 w-3.5 text-muted-foreground cursor-help flex-shrink-0" />
              </TooltipTrigger>
              <TooltipContent side="left" className="max-w-[220px] text-xs">
                <p>{tooltip}</p>
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>
        )}
      </div>
    </div>
  );
}

type PharmacyTaxCollectionFilterDialogProps = {
  trigger: React.ReactNode;
  defaultFilters: PharmacyTaxCollectionAdvancedFilters;
  onApply: (filters: PharmacyTaxCollectionAdvancedFilters) => void;
};

const PharmacyTaxCollectionFilterDialog = ({
  trigger,
  defaultFilters,
  onApply,
}: PharmacyTaxCollectionFilterDialogProps) => {
  const [open, setOpen] = useState(false);
  const [billNo, setBillNo] = useState(() => defaultFilters.billNo);
  const [billDateFrom, setBillDateFrom] = useState(() => defaultFilters.billDateFrom);
  const [billDateTo, setBillDateTo] = useState(() => defaultFilters.billDateTo);
  const [taxRate, setTaxRate] = useState(() => defaultFilters.taxRate);
  const [hsnCode, setHsnCode] = useState(() => defaultFilters.hsnCode);
  const [productName, setProductName] = useState(() => defaultFilters.productName);

  const copyFromDefault = (d: PharmacyTaxCollectionAdvancedFilters) => {
    setBillNo(d.billNo);
    setBillDateFrom(d.billDateFrom);
    setBillDateTo(d.billDateTo);
    setTaxRate(d.taxRate);
    setHsnCode(d.hsnCode);
    setProductName(d.productName);
  };

  const buildFilters = (): PharmacyTaxCollectionAdvancedFilters => ({
    billNo,
    billDateFrom,
    billDateTo,
    taxRate,
    hsnCode,
    productName,
  });

  const clearAll = () => {
    const e = emptyPharmacyTaxCollectionAdvancedFilters();
    copyFromDefault(e);
    onApply(e);
  };

  const applyAndClose = () => {
    onApply(buildFilters());
    setOpen(false);
  };

  const handleOpenChange = (next: boolean) => {
    if (next) {
      copyFromDefault(defaultFilters);
    }
    setOpen(next);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-h-[min(90vh,640px)] overflow-y-auto border-border bg-card p-0 pr-10 sm:max-w-xl">
        <DialogHeader className="space-y-0 border-b border-border px-6 pb-4 pt-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <DialogTitle className="text-left text-lg font-semibold tracking-tight">Advanced Search</DialogTitle>
            <div className="flex items-center gap-2">
              <Button type="button" variant="outline" className="h-9" onClick={clearAll}>
                Clear all
              </Button>
              <Button type="button" className="h-9" onClick={applyAndClose}>
                Apply
              </Button>
            </div>
          </div>
        </DialogHeader>

        <div className="px-6 py-1">
          <UnderlineField
            label="Bill No"
            placeholder="Bill No"
            value={billNo}
            onChange={(e) => setBillNo(e.target.value)}
            tooltip="For multiple search, separate with comma. eg: Bill1,Bill2"
          />
          <BillDateRangePicker
            from={billDateFrom}
            to={billDateTo}
            onChange={({ from, to }) => {
              setBillDateFrom(from);
              setBillDateTo(to);
            }}
          />
          <UnderlineField
            label="Tax Rate"
            placeholder="Tax Rate"
            value={taxRate}
            onChange={(e) => setTaxRate(e.target.value)}
            tooltip="For multiple search, separate with comma. eg: 5,12,18"
          />
          <UnderlineField
            label="HSN Code"
            placeholder="HSN Code"
            value={hsnCode}
            onChange={(e) => setHsnCode(e.target.value)}
            tooltip="For multiple search, separate with comma. eg: HSN1,HSN2"
          />
          <UnderlineField
            label="Product Name"
            placeholder="Product Name"
            value={productName}
            onChange={(e) => setProductName(e.target.value)}
          />
        </div>

      </DialogContent>
    </Dialog>
  );
};

export default PharmacyTaxCollectionFilterDialog;
