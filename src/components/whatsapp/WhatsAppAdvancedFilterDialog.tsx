import { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import BillDateRangePicker from '@/components/reports/BillDateRangePicker';
import {
  emptyWhatsAppAdvancedFilterValues,
  WHATSAPP_STATUS_OPTIONS,
  type WhatsAppAdvancedFilterValues,
} from '@/lib/whatsappWorkflow';

type WhatsAppAdvancedFilterDialogProps = {
  trigger: React.ReactNode;
  defaultFilters: WhatsAppAdvancedFilterValues;
  onApply: (filters: WhatsAppAdvancedFilterValues) => void;
};

const WhatsAppAdvancedFilterDialog = ({
  trigger,
  defaultFilters,
  onApply,
}: WhatsAppAdvancedFilterDialogProps) => {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<WhatsAppAdvancedFilterValues>(() => ({ ...defaultFilters }));

  const resetFormFromDefault = (f: WhatsAppAdvancedFilterValues) => {
    setForm({ ...f });
  };

  const clearAll = () => {
    const empty = emptyWhatsAppAdvancedFilterValues();
    resetFormFromDefault(empty);
    onApply(empty);
  };

  const applyAndClose = () => {
    onApply({
      status: form.status.trim(),
      dateFrom: form.dateFrom.trim(),
      dateTo: form.dateTo.trim(),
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
          {/* Status filter */}
          <div className="grid grid-cols-[minmax(140px,32%)_1fr] items-center gap-3 py-3 border-b border-border/50">
            <span className="text-sm font-medium text-foreground">Status</span>
            <Select
              value={form.status || 'all'}
              onValueChange={(val) => setForm((prev) => ({ ...prev, status: val === 'all' ? '' : val }))}
            >
              <SelectTrigger className="h-9 border-0 border-b border-border rounded-none bg-transparent px-0 py-1 shadow-none focus:ring-0 focus:ring-offset-0 text-sm text-foreground">
                <SelectValue placeholder="All Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Status</SelectItem>
                {WHATSAPP_STATUS_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Date filter (BillDateRangePicker from Sales Report) */}
          <BillDateRangePicker
            from={form.dateFrom}
            to={form.dateTo}
            onChange={({ from, to }) =>
              setForm((prev) => ({ ...prev, dateFrom: from, dateTo: to }))
            }
            fieldLabel="Date"
            emptyPlaceholder="Date"
          />
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default WhatsAppAdvancedFilterDialog;
