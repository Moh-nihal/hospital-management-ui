import { useCallback, useState, type ComponentProps } from 'react';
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
import {
  fetchProductNameSuggestions,
  fetchManufacturerSuggestions,
  fetchCategorySuggestions,
  fetchDosageFormSuggestions,
  fetchMedicineTypeSuggestions,
} from '@/lib/inventoryReportWorkflow';
import PharmacySalesMultiSelectField from '@/components/reports/PharmacySalesMultiSelectField';
import BillDateRangePicker from '@/components/reports/BillDateRangePicker';

function UnderlineField({
  label,
  className,
  inputClassName,
  icon: Icon,
  tooltip,
  ...inputProps
}: {
  label: string;
  className?: string;
  inputClassName?: string;
  icon?: any;
  tooltip?: string;
} & ComponentProps<typeof Input>) {
  return (
    <div className={cn('grid grid-cols-[minmax(140px,32%)_1fr] items-center gap-3 py-3', className)}>
      <span className="text-sm font-medium text-foreground">{label}</span>
      <div className="relative flex items-center w-full gap-1.5">
        {Icon && (
          <Icon className="pointer-events-none absolute left-0 h-4 w-4 text-muted-foreground" />
        )}
        <Input
          {...inputProps}
          className={cn(
            'h-9 w-full border-0 border-b border-border rounded-none bg-transparent py-1 shadow-none text-sm flex-1',
            'placeholder:text-muted-foreground/80 focus-visible:ring-0 focus-visible:ring-offset-0',
            Icon ? 'pl-7' : 'px-0',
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


export type InventoryAdvancedFilters = {
  productName: string;
  manufacturer: string;
  batch: string;
  expiryDateFrom: string;
  expiryDateTo: string;
  rack: string;
  stockQty: string;
  lastSoldOnFrom: string;
  lastSoldOnTo: string;
  category: string;
  dosageForm: string;
  medicineType: string;
};

export const emptyInventoryAdvancedFilters = (): InventoryAdvancedFilters => ({
  productName: '',
  manufacturer: '',
  batch: '',
  expiryDateFrom: '',
  expiryDateTo: '',
  rack: '',
  stockQty: '',
  lastSoldOnFrom: '',
  lastSoldOnTo: '',
  category: '',
  dosageForm: '',
  medicineType: '',
});


type InventoryFilterDialogProps = {
  trigger: React.ReactNode;
  defaultFilters: InventoryAdvancedFilters;
  onApply: (filters: InventoryAdvancedFilters) => void;
};

const InventoryFilterDialog = ({ trigger, defaultFilters, onApply }: InventoryFilterDialogProps) => {
  const [open, setOpen] = useState(false);
  const [filters, setFilters] = useState<InventoryAdvancedFilters>(() => defaultFilters);

  const handleOpenChange = (next: boolean) => {
    if (next) {
      setFilters(defaultFilters);
    }
    setOpen(next);
  };

  const updateFilter = (key: keyof InventoryAdvancedFilters, value: any) => {
    setFilters(prev => ({ ...prev, [key]: value }));
  };

  const clearAll = () => {
    const empty = emptyInventoryAdvancedFilters();
    setFilters(empty);
    onApply(empty);
  };

  const applyAndClose = () => {
    onApply(filters);
    setOpen(false);
  };

  const fetchProductSuggestionsWrapper = useCallback(async (query: string, signal: AbortSignal) => {
    try {
      const res = await fetchProductNameSuggestions(query, signal);
      return { names: res };
    } catch (e: any) {
      return { names: [], error: e.message };
    }
  }, []);

  const fetchMfrSuggestionsWrapper = useCallback(async (query: string, signal: AbortSignal) => {
    try {
      const res = await fetchManufacturerSuggestions(query, signal);
      return { names: res };
    } catch (e: any) {
      return { names: [], error: e.message };
    }
  }, []);

  const fetchCategorySuggestionsWrapper = useCallback(async (query: string, signal: AbortSignal) => {
    try {
      const res = await fetchCategorySuggestions(query, signal);
      return { names: res };
    } catch (e: any) {
      return { names: [], error: e.message };
    }
  }, []);

  const fetchDosageFormSuggestionsWrapper = useCallback(async (query: string, signal: AbortSignal) => {
    try {
      const res = await fetchDosageFormSuggestions(query, signal);
      return { names: res };
    } catch (e: any) {
      return { names: [], error: e.message };
    }
  }, []);

  const fetchMedicineTypeSuggestionsWrapper = useCallback(async (query: string, signal: AbortSignal) => {
    try {
      const res = await fetchMedicineTypeSuggestions(query, signal);
      return { names: res };
    } catch (e: any) {
      return { names: [], error: e.message };
    }
  }, []);

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="!gap-0 sm:max-w-2xl !overflow-y-auto max-h-[min(90vh,720px)] !border-border !bg-card !p-0 !pl-4 !pr-16 !pt-4 sm:!pl-6 sm:!pt-4 sm:!pr-16">
        <DialogHeader className="space-y-0 border-b border-border px-0 pb-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <DialogTitle className="pr-1 text-left text-lg font-semibold leading-snug tracking-tight">
              Advanced Search
            </DialogTitle>
            <div className="mr-0 flex w-full max-w-full shrink-0 flex-wrap items-center justify-end gap-2 sm:w-auto sm:pl-2">
              <Button type="button" variant="outline" className="h-9" onClick={clearAll}>
                Clear all
              </Button>
              <Button type="button" className="h-9" onClick={applyAndClose}>
                Apply
              </Button>
            </div>
          </div>
        </DialogHeader>

        <div className="px-0 py-1 sm:pl-0 sm:pr-2">
          <PharmacySalesMultiSelectField
            label="Product"
            value={filters.productName}
            onChange={(val) => updateFilter('productName', val)}
            fetchSuggestions={fetchProductSuggestionsWrapper}
            placeholder="search by product name"
            allowFreeTextCommit
          />
          <PharmacySalesMultiSelectField
            label="Manufacture"
            value={filters.manufacturer}
            onChange={(val) => updateFilter('manufacturer', val)}
            fetchSuggestions={fetchMfrSuggestionsWrapper}
            placeholder="search by manufacturer name"
            allowFreeTextCommit
          />
          <UnderlineField
            label="Batch"
            placeholder="Batch"
            value={filters.batch}
            onChange={(e) => updateFilter('batch', e.target.value)}
            tooltip="For multiple search, separate with comma. eg: Batch1,Batch2"
          />
          <BillDateRangePicker
            fieldLabel="Expiry Date"
            emptyPlaceholder="Expiry Date"
            from={filters.expiryDateFrom}
            to={filters.expiryDateTo}
            onChange={({ from, to }) => {
              updateFilter('expiryDateFrom', from);
              updateFilter('expiryDateTo', to);
            }}
          />
          <UnderlineField
            label="Rack"
            placeholder="Rack"
            value={filters.rack}
            onChange={(e) => updateFilter('rack', e.target.value)}
            tooltip="For multiple search, separate with comma. eg: Rack1,Rack2"
          />
          <UnderlineField
            label="Stock Quantity"
            placeholder="Stock Quantity"
            value={filters.stockQty}
            onChange={(e) => updateFilter('stockQty', e.target.value)}
            tooltip="For multiple search, separate with comma. eg: 10,20,30"
          />
          <BillDateRangePicker
            fieldLabel="Last Sold On"
            emptyPlaceholder="Last Sold On"
            from={filters.lastSoldOnFrom}
            to={filters.lastSoldOnTo}
            onChange={({ from, to }) => {
              updateFilter('lastSoldOnFrom', from);
              updateFilter('lastSoldOnTo', to);
            }}
          />
          <PharmacySalesMultiSelectField
            label="Category"
            value={filters.category}
            onChange={(val) => updateFilter('category', val)}
            fetchSuggestions={fetchCategorySuggestionsWrapper}
            placeholder="Category"
            showSuggestionsOnFocus
            allowFreeTextCommit
          />
          <PharmacySalesMultiSelectField
            label="Dosage Form"
            value={filters.dosageForm}
            onChange={(val) => updateFilter('dosageForm', val)}
            fetchSuggestions={fetchDosageFormSuggestionsWrapper}
            placeholder="Dosage Form"
            showSuggestionsOnFocus
            allowFreeTextCommit
          />
          <PharmacySalesMultiSelectField
            label="Medicine Type"
            value={filters.medicineType}
            onChange={(val) => updateFilter('medicineType', val)}
            fetchSuggestions={fetchMedicineTypeSuggestionsWrapper}
            placeholder="Medicine Type"
            showSuggestionsOnFocus
            allowFreeTextCommit
          />
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default InventoryFilterDialog;

