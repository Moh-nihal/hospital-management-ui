import { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import BillDateRangePicker from '@/components/reports/BillDateRangePicker';
import {
  type LabOrderAdvancedFilterValues,
  emptyLabOrderAdvancedFilterValues,
} from '@/lib/labOrderWorkflow';
import { cn } from '@/lib/utils';

const ANY_STATUS = '__order_status_any__';
const ORDER_STATUS_OPTIONS = [
  'Pending',
  'Approved',
  'Completed',
  'In Process',
  'Order Confirmed',
  'Pending Approval',
  'Partially Approved',
];

type LabOrderAdvancedFilterDialogProps = {
  trigger: React.ReactNode;
  defaultFilters: LabOrderAdvancedFilterValues;
  onApply: (filters: LabOrderAdvancedFilterValues) => void;
};

const LabOrderAdvancedFilterDialog = ({
  trigger,
  defaultFilters,
  onApply,
}: LabOrderAdvancedFilterDialogProps) => {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<LabOrderAdvancedFilterValues>(() => ({ ...defaultFilters }));

  const resetFormFromDefault = (f: LabOrderAdvancedFilterValues) => {
    setForm({ ...f });
  };

  const clearAll = () => {
    const e = emptyLabOrderAdvancedFilterValues();
    resetFormFromDefault(e);
    onApply(e);
  };

  const applyAndClose = () => {
    onApply({
      orderStatus: form.orderStatus.trim(),
      orderDateFrom: form.orderDateFrom.trim(),
      orderDateTo: form.orderDateTo.trim(),
    });
    setOpen(false);
  };

  const handleOpenChange = (next: boolean) => {
    if (next) {
      resetFormFromDefault(defaultFilters);
    }
    setOpen(next);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="!gap-0 sm:max-w-lg max-h-none !overflow-visible !border-border !bg-card !p-0 !pl-4 !pr-16 !pt-4 pb-6 sm:!pl-6 sm:!pt-4 sm:!pr-16">
        <DialogHeader className="space-y-0 border-b border-border px-0 py-3 shrink-0">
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

        <div className="overflow-visible px-0 py-1 sm:pl-0 sm:pr-2">
          <div className="grid grid-cols-[minmax(140px,32%)_1fr] items-center gap-3 py-3">
            <span className="text-sm font-medium text-foreground">Order Status</span>
            <Select
              value={form.orderStatus || ANY_STATUS}
              onValueChange={(v) => setForm((p) => ({ ...p, orderStatus: v === ANY_STATUS ? '' : v }))}
            >
              <SelectTrigger
                className="h-9 w-full rounded-none border-0 border-b border-border bg-transparent px-0 shadow-none focus:ring-0 focus:ring-offset-0 data-[placeholder]:text-muted-foreground/80 text-left text-sm"
              >
                <SelectValue placeholder="All Statuses" />
              </SelectTrigger>
              <SelectContent className="bg-popover z-[90]">
                <SelectItem value={ANY_STATUS}>All Statuses</SelectItem>
                {ORDER_STATUS_OPTIONS.map((status) => (
                  <SelectItem key={status} value={status}>
                    {status}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <BillDateRangePicker
            from={form.orderDateFrom}
            to={form.orderDateTo}
            onChange={({ from, to }) => setForm((p) => ({ ...p, orderDateFrom: from, orderDateTo: to }))}
            fieldLabel="Order Date"
            emptyPlaceholder="Order Date"
          />
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default LabOrderAdvancedFilterDialog;
