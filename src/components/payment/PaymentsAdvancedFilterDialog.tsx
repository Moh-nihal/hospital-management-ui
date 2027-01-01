import { useCallback, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import PharmacySalesMultiSelectField from '@/components/reports/PharmacySalesMultiSelectField';
import BillDateRangePicker from '@/components/reports/BillDateRangePicker';
import { ReportUnderlineField } from '@/components/reports/ReportUnderlineField';
import { usePaymentsAdvancedFilter } from '@/context/PaymentsAdvancedFilterContext';
import {
  emptyPaymentsAdvancedFilterValues,
  fetchPaymentsPartyNames,
  type PaymentsListAdvancedFilterValues,
} from '@/lib/paymentsListWorkflow';
import { formatPaymentSectionDisplay, mapPaymentSectionInputToValue } from '@/lib/paymentReportWorkflow';

const RECEIVABLE_REFERENCE_TYPE_OPTIONS = ['Pharmacy', 'WorkOrder', 'AdvancePayment'];
const PAYABLE_REFERENCE_TYPE_OPTIONS = ['Sales Return'];

const PAYMENT_STATUS_OPTIONS = ['Pending', 'Partially paid', 'Paid full'];

function staticSuggestions(options: readonly string[]) {
  return async (query: string, signal: AbortSignal): Promise<{ names: string[] }> => {
    if (signal.aborted) return { names: [] };
    const q = query.trim().toLowerCase();
    if (!q) return { names: [...options] };
    return {
      names: options.filter((name) => name.toLowerCase().includes(q)),
    };
  };
}

type PaymentsAdvancedFilterDialogProps = {
  trigger: React.ReactNode;
  defaultFilters: PaymentsListAdvancedFilterValues;
  onApply: (filters: PaymentsListAdvancedFilterValues) => void;
};

const PaymentsAdvancedFilterDialog = ({
  trigger,
  defaultFilters,
  onApply,
}: PaymentsAdvancedFilterDialogProps) => {
  const { listTab } = usePaymentsAdvancedFilter();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<PaymentsListAdvancedFilterValues>(() => ({ ...defaultFilters }));

  const resetFormFromDefault = (f: PaymentsListAdvancedFilterValues) => {
    setForm({
      ...f,
      referenceType: formatPaymentSectionDisplay(f.referenceType),
    });
  };

  const clearAll = () => {
    const e = emptyPaymentsAdvancedFilterValues();
    resetFormFromDefault(e);
    onApply(e);
  };

  const applyAndClose = () => {
    onApply({
      ipNumber: form.ipNumber.trim(),
      firstName: form.firstName.trim(),
      referenceType: mapPaymentSectionInputToValue(form.referenceType.trim()),
      paymentStatus: form.paymentStatus.trim(),
      createdDateFrom: form.createdDateFrom.trim(),
      createdDateTo: form.createdDateTo.trim(),
    });
    setOpen(false);
  };

  const handleOpenChange = (next: boolean) => {
    if (next) {
      resetFormFromDefault(defaultFilters);
    }
    setOpen(next);
  };

  const fetchFirstNameSuggestions = useCallback(
    (q: string, signal: AbortSignal) => fetchPaymentsPartyNames(q, signal, listTab),
    [listTab],
  );
  const referenceTypeOptions =
    listTab === 'payable' ? PAYABLE_REFERENCE_TYPE_OPTIONS : RECEIVABLE_REFERENCE_TYPE_OPTIONS;
  const fetchReferenceTypeSuggestions = useCallback(
    staticSuggestions(referenceTypeOptions),
    [referenceTypeOptions],
  );
  const fetchPaymentStatusSuggestions = useCallback(staticSuggestions(PAYMENT_STATUS_OPTIONS), []);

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
          <ReportUnderlineField
            label="Patient ID"
            placeholder="Patient ID"
            value={form.ipNumber}
            onChange={(e) => setForm((p) => ({ ...p, ipNumber: e.target.value }))}
          />
          <PharmacySalesMultiSelectField
            label="Patient Name"
            value={form.firstName}
            onChange={(v) => setForm((p) => ({ ...p, firstName: v }))}
            fetchSuggestions={fetchFirstNameSuggestions}
            placeholder="Search patient name..."
            singleSelect
            allowFreeTextCommit
          />
          <PharmacySalesMultiSelectField
            label="Reference type"
            value={form.referenceType}
            onChange={(v) => setForm((p) => ({ ...p, referenceType: v }))}
            fetchSuggestions={fetchReferenceTypeSuggestions}
            placeholder={listTab === 'payable' ? 'Sales Return' : 'Pharmacy, WorkOrder, AdvancePayment…'}
            formatSelectedLabel={formatPaymentSectionDisplay}
            allowFreeTextCommit
            showSuggestionsOnFocus
          />
          <PharmacySalesMultiSelectField
            label="Payment status"
            value={form.paymentStatus}
            onChange={(v) => setForm((p) => ({ ...p, paymentStatus: v }))}
            fetchSuggestions={fetchPaymentStatusSuggestions}
            placeholder="Pending, Partially paid…"
            allowFreeTextCommit
            showSuggestionsOnFocus
          />
          <BillDateRangePicker
            from={form.createdDateFrom}
            to={form.createdDateTo}
            onChange={({ from, to }) => setForm((p) => ({ ...p, createdDateFrom: from, createdDateTo: to }))}
            fieldLabel="Created On"
            emptyPlaceholder="Created On"
          />
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default PaymentsAdvancedFilterDialog;
