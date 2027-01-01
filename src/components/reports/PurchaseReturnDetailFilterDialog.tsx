import { useCallback, useState, type ComponentProps } from 'react';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { Info } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import BillDateRangePicker from '@/components/reports/BillDateRangePicker';
import PharmacySalesMultiSelectField from '@/components/reports/PharmacySalesMultiSelectField';
import {
  emptyPurchaseReturnDetailFilters,
  fetchPurchaseReturnDetailManufactureNames,
  fetchPurchaseReturnDetailProductNames,
  fetchPurchaseReturnDetailReturnedByNames,
  fetchPurchaseReturnDetailVendorNames,
  type PurchaseReturnDetailAdvancedFilters,
} from '@/lib/purchaseReturnReportWorkflow';

function UField({ label, className, inputClassName, tooltip, ...p }: { label: string; className?: string; inputClassName?: string; tooltip?: string } & ComponentProps<typeof Input>) {
  return (
    <div className={cn('grid grid-cols-[minmax(140px,32%)_1fr] items-center gap-3 py-3', className)}>
      <span className="text-sm font-medium text-foreground">{label}</span>
      <div className="flex items-center gap-1.5">
        <Input {...p} className={cn('h-9 border-0 border-b border-border rounded-none bg-transparent px-0 py-1 shadow-none placeholder:text-muted-foreground/80 focus-visible:ring-0 focus-visible:ring-offset-0 flex-1', inputClassName)} />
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

const PurchaseReturnDetailFilterDialog = ({ trigger, defaultFilters, onApply }: {
  trigger: React.ReactNode; defaultFilters: PurchaseReturnDetailAdvancedFilters; onApply: (f: PurchaseReturnDetailAdvancedFilters) => void;
}) => {
  const [open, setOpen] = useState(false);
  const [billNo, setBillNo] = useState(() => defaultFilters.billNo);
  const [billDateFrom, setBillDateFrom] = useState(() => defaultFilters.billDateFrom);
  const [billDateTo, setBillDateTo] = useState(() => defaultFilters.billDateTo);
  const [vendor, setVendor] = useState(() => defaultFilters.vendor);
  const [product, setProduct] = useState(() => defaultFilters.product);
  const [manufacture, setManufacture] = useState(() => defaultFilters.manufacture);
  const [batch, setBatch] = useState(() => defaultFilters.batch);
  const [returnedBy, setReturnedBy] = useState(() => defaultFilters.returnedBy);
  const [returnId, setReturnId] = useState(() => defaultFilters.returnId);
  const [returnDateFrom, setReturnDateFrom] = useState(() => defaultFilters.returnDateFrom);
  const [returnDateTo, setReturnDateTo] = useState(() => defaultFilters.returnDateTo);

  const sync = (d: PurchaseReturnDetailAdvancedFilters) => {
    setBillNo(d.billNo); setBillDateFrom(d.billDateFrom); setBillDateTo(d.billDateTo);
    setVendor(d.vendor); setProduct(d.product); setManufacture(d.manufacture);
    setBatch(d.batch); setReturnedBy(d.returnedBy); setReturnId(d.returnId);
    setReturnDateFrom(d.returnDateFrom); setReturnDateTo(d.returnDateTo);
  };
  const build = (): PurchaseReturnDetailAdvancedFilters => ({
    returnId, returnDateFrom, returnDateTo, vendor, billNo, billDateFrom, billDateTo, product, manufacture, batch, returnedBy,
  });
  const clearAll = () => { const e = emptyPurchaseReturnDetailFilters(); sync(e); onApply(e); };
  const apply = () => { onApply(build()); setOpen(false); };

  const fetchVendorSuggestions = useCallback(
    (q: string, signal: AbortSignal) => fetchPurchaseReturnDetailVendorNames(q, signal),
    [],
  );
  const fetchProductSuggestions = useCallback(
    (q: string, signal: AbortSignal) => fetchPurchaseReturnDetailProductNames(q, signal),
    [],
  );
  const fetchManufactureSuggestions = useCallback(
    (q: string, signal: AbortSignal) => fetchPurchaseReturnDetailManufactureNames(q, signal),
    [],
  );
  const fetchReturnedBySuggestions = useCallback(
    (q: string, signal: AbortSignal) => fetchPurchaseReturnDetailReturnedByNames(q, signal),
    [],
  );

  return (
    <Dialog open={open} onOpenChange={n => { if (n) sync(defaultFilters); setOpen(n); }}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="!gap-0 sm:max-w-2xl !overflow-y-auto max-h-[min(90vh,720px)] !border-border !bg-card !p-0 !pl-4 !pr-16 !pt-4 sm:!pl-6 sm:!pt-4 sm:!pr-16">
        <DialogHeader className="space-y-0 border-b border-border px-0 pb-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <DialogTitle className="pr-1 text-left text-lg font-semibold leading-snug tracking-tight">Advanced Search</DialogTitle>
            <div className="flex items-center gap-2">
              <Button type="button" variant="outline" className="h-9" onClick={clearAll}>Clear all</Button>
              <Button type="button" className="h-9" onClick={apply}>Apply</Button>
            </div>
          </div>
        </DialogHeader>
        <div className="px-0 py-1 sm:pr-2">
          <UField label="Bill No" placeholder="Bill No" value={billNo} onChange={e => setBillNo(e.target.value)} tooltip="For multiple search, separate with comma. eg: Bill1,Bill2" />
          <BillDateRangePicker from={billDateFrom} to={billDateTo} onChange={({ from, to }) => { setBillDateFrom(from); setBillDateTo(to); }} fieldLabel="Bill Date" emptyPlaceholder="Bill Date" />
          <PharmacySalesMultiSelectField
            label="Vendor"
            value={vendor}
            onChange={setVendor}
            fetchSuggestions={fetchVendorSuggestions}
            placeholder="Type to search vendors…"
            allowFreeTextCommit
          />
          <PharmacySalesMultiSelectField
            label="Product"
            value={product}
            onChange={setProduct}
            fetchSuggestions={fetchProductSuggestions}
            placeholder="Type to search products…"
            allowFreeTextCommit
          />
          <PharmacySalesMultiSelectField
            label="Manufacture"
            value={manufacture}
            onChange={setManufacture}
            fetchSuggestions={fetchManufactureSuggestions}
            placeholder="Type to search manufacturers…"
            allowFreeTextCommit
          />
          <UField label="Batch No" placeholder="Batch No" value={batch} onChange={e => setBatch(e.target.value)} tooltip="For multiple search, separate with comma. eg: Batch1,Batch2" />
          <PharmacySalesMultiSelectField
            label="Returned By"
            value={returnedBy}
            onChange={setReturnedBy}
            fetchSuggestions={fetchReturnedBySuggestions}
            placeholder="Type to search returned by…"
            allowFreeTextCommit
          />
          <UField label="Return ID" placeholder="Return ID" value={returnId} onChange={e => setReturnId(e.target.value)} tooltip="For multiple search, separate with comma. eg: R1,R2" />
          <BillDateRangePicker from={returnDateFrom} to={returnDateTo} onChange={({ from, to }) => { setReturnDateFrom(from); setReturnDateTo(to); }} fieldLabel="Return Date" emptyPlaceholder="Return Date" />
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default PurchaseReturnDetailFilterDialog;
