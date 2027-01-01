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
  emptyDetailFilters,
  fetchPurchaseDetailManufactureNames,
  fetchPurchaseDetailProductNames,
  fetchPurchaseDetailVendorNames,
  type PurchaseDetailFilters,
} from '@/lib/purchaseReportWorkflow';

function UF({ label, className, inputClassName, tooltip, ...p }: { label: string; className?: string; inputClassName?: string; tooltip?: string } & ComponentProps<typeof Input>) {
  return (<div className={cn('grid grid-cols-[minmax(140px,32%)_1fr] items-center gap-3 py-3', className)}>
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
  </div>);
}

const PurchaseDetailFilterDialog = ({ trigger, defaultFilters, onApply }: { trigger: React.ReactNode; defaultFilters: PurchaseDetailFilters; onApply: (f: PurchaseDetailFilters) => void; }) => {
  const [open, setOpen] = useState(false);
  const [vendor, setVendor] = useState(() => defaultFilters.vendor);
  const [product, setProduct] = useState(() => defaultFilters.product);
  const [manufacture, setManufacture] = useState(() => defaultFilters.manufacture);
  const [hsnCode, setHsnCode] = useState(() => defaultFilters.hsnCode);
  const [batch, setBatch] = useState(() => defaultFilters.batch);
  const [billNumber, setBillNumber] = useState(() => defaultFilters.billNumber);
  const [expiryFrom, setExpiryFrom] = useState(() => defaultFilters.expiryFrom);
  const [expiryTo, setExpiryTo] = useState(() => defaultFilters.expiryTo);
  const [grnNo, setGrnNo] = useState(() => defaultFilters.grnNo);

  const sync = (d: PurchaseDetailFilters) => { setVendor(d.vendor); setProduct(d.product); setManufacture(d.manufacture); setHsnCode(d.hsnCode); setBatch(d.batch); setBillNumber(d.billNumber); setExpiryFrom(d.expiryFrom); setExpiryTo(d.expiryTo); setGrnNo(d.grnNo); };
  const build = (): PurchaseDetailFilters => ({ vendor, product, manufacture, hsnCode, batch, billNumber, expiryFrom, expiryTo, grnNo });
  const clearAll = () => { const e = emptyDetailFilters(); sync(e); onApply(e); };
  const apply = () => { onApply(build()); setOpen(false); };

  const fetchVendorSuggestions = useCallback(
    (q: string, signal: AbortSignal) => fetchPurchaseDetailVendorNames(q, signal),
    [],
  );
  const fetchProductSuggestions = useCallback(
    (q: string, signal: AbortSignal) => fetchPurchaseDetailProductNames(q, signal),
    [],
  );
  const fetchManufactureSuggestions = useCallback(
    (q: string, signal: AbortSignal) => fetchPurchaseDetailManufactureNames(q, signal),
    [],
  );

  return (
    <Dialog open={open} onOpenChange={n => { if (n) sync(defaultFilters); setOpen(n); }}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="!gap-0 sm:max-w-2xl !overflow-y-auto max-h-[min(90vh,720px)] !border-border !bg-card !p-0 !pl-4 !pr-16 !pt-4 sm:!pl-6 sm:!pt-4 sm:!pr-16">
        <DialogHeader className="space-y-0 border-b border-border px-0 pb-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <DialogTitle className="text-lg font-semibold">Advanced Search</DialogTitle>
            <div className="flex items-center gap-2"><Button type="button" variant="outline" className="h-9" onClick={clearAll}>Clear all</Button><Button type="button" className="h-9" onClick={apply}>Apply</Button></div>
          </div>
        </DialogHeader>
        <div className="px-0 py-1 sm:pr-2">
          <PharmacySalesMultiSelectField
            label="Vendor"
            value={vendor}
            onChange={setVendor}
            fetchSuggestions={fetchVendorSuggestions}
            placeholder="Type to search vendors…"
            allowFreeTextCommit
          />
          <UF label="Bill Number" placeholder="Bill Number" value={billNumber} onChange={e => setBillNumber(e.target.value)} tooltip="For multiple search, separate with comma. eg: Bill1,Bill2" />
          <PharmacySalesMultiSelectField
            label="Product Name"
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
          <UF label="HSN Code" placeholder="HSN Code" value={hsnCode} onChange={e => setHsnCode(e.target.value)} tooltip="For multiple search, separate with comma. eg: HSN1,HSN2" />
          <UF label="Batch Number" placeholder="Batch Number" value={batch} onChange={e => setBatch(e.target.value)} tooltip="For multiple search, separate with comma. eg: Batch1,Batch2" />
          <BillDateRangePicker from={expiryFrom} to={expiryTo} onChange={({ from, to }) => { setExpiryFrom(from); setExpiryTo(to); }} fieldLabel="Expiry Date" emptyPlaceholder="Expiry Date" />
          <UF label="GRN No" placeholder="GRN No" value={grnNo} onChange={e => setGrnNo(e.target.value)} tooltip="For multiple search, separate with comma. eg: GRN1,GRN2" />
        </div>
      </DialogContent>
    </Dialog>
  );
};
export default PurchaseDetailFilterDialog;
