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
import BillDateRangePicker from '@/components/reports/BillDateRangePicker';
import PharmacySalesMultiSelectField, { type SuggestionOption } from '@/components/reports/PharmacySalesMultiSelectField';
import { AppointmentTypeMultiSelectField } from '@/components/reports/AppointmentTypeMultiSelectField';
import {
  emptyPaymentRequestAdvancedFilters,
  fetchPaymentPatientNames,
  PAYMENT_REPORT_SECTION_OPTIONS,
  formatPaymentSectionDisplay,
  mapPaymentSectionInputToValue,
  type PaymentRequestAdvancedFilters,
} from '@/lib/paymentReportWorkflow';
const PAYMENT_STATUS_OPTIONS = ['Paid full', 'Partially paid', 'Cancelled', 'Pending', 'Paid', 'Not Paid'] as const;

function staticSuggestions(options: readonly (string | SuggestionOption)[]) {
  return async (query: string, signal: AbortSignal): Promise<{ names: (string | SuggestionOption)[] }> => {
    if (signal.aborted) return { names: [] };
    const q = query.trim().toLowerCase();
    if (!q) return { names: [...options] };
    return {
      names: options.filter((item) => {
        if (typeof item === 'string') return item.toLowerCase().includes(q);
        return item.label.toLowerCase().includes(q) || item.value.toLowerCase().includes(q);
      }),
    };
  };
}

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
    <div className={cn('grid grid-cols-[minmax(140px,32%)_1fr] items-center gap-3 py-3', className)}>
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

type PaymentRequestFilterDialogProps = {
  trigger: React.ReactNode;
  defaultFilters: PaymentRequestAdvancedFilters;
  onApply: (filters: PaymentRequestAdvancedFilters) => void;
};

const PaymentRequestFilterDialog = ({ trigger, defaultFilters, onApply }: PaymentRequestFilterDialogProps) => {
  const [open, setOpen] = useState(false);
  const [billNo, setBillNo] = useState(() => defaultFilters.billNo);
  const [section, setSection] = useState(() => defaultFilters.section);
  const [referenceId, setReferenceId] = useState(() => defaultFilters.referenceId);
  const [patientName, setPatientName] = useState(() => defaultFilters.patientName);
  const [billDateFrom, setBillDateFrom] = useState(() => defaultFilters.billDateFrom);
  const [billDateTo, setBillDateTo] = useState(() => defaultFilters.billDateTo);
  const [appointmentType, setAppointmentType] = useState(() => defaultFilters.appointmentType);
  const [paymentStatus, setPaymentStatus] = useState(() => defaultFilters.paymentStatus);
  const [ipOpNumber, setIpOpNumber] = useState(() => defaultFilters.ipOpNumber);

  const copyFromDefault = (d: PaymentRequestAdvancedFilters) => {
    setBillNo(d.billNo);
    setSection(d.section);
    setReferenceId(d.referenceId);
    setPatientName(d.patientName);
    setBillDateFrom(d.billDateFrom);
    setBillDateTo(d.billDateTo);
    setAppointmentType(d.appointmentType);
    setPaymentStatus(d.paymentStatus);
    setIpOpNumber(d.ipOpNumber);
  };

  const buildFilters = (): PaymentRequestAdvancedFilters => ({
    billNo,
    section,
    referenceId,
    patientName,
    billDateFrom,
    billDateTo,
    appointmentType,
    paymentStatus,
    ipOpNumber,
  });

  const clearAll = () => {
    const e = emptyPaymentRequestAdvancedFilters();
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

  const fetchPatientSuggestions = useCallback(
    (q: string, signal: AbortSignal) => fetchPaymentPatientNames(q, signal),
    [],
  );
  const fetchSectionSuggestions = useCallback(staticSuggestions(PAYMENT_REPORT_SECTION_OPTIONS), []);
  const fetchPaymentStatusSuggestions = useCallback(staticSuggestions(PAYMENT_STATUS_OPTIONS), []);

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
          <UnderlineField
            label="Bill No"
            placeholder="Bill No"
            value={billNo}
            onChange={(e) => setBillNo(e.target.value)}
            tooltip="For multiple search, separate with comma. eg: Bill1,Bill2"
          />
          <PharmacySalesMultiSelectField
            label="Section"
            value={section}
            onChange={setSection}
            fetchSuggestions={fetchSectionSuggestions}
            placeholder="Pharmacy, WorkOrder..."
            formatSelectedLabel={formatPaymentSectionDisplay}
            mapFreeTextToValue={mapPaymentSectionInputToValue}
            allowFreeTextCommit
            showSuggestionsOnFocus
          />
          <UnderlineField
            label="Reference ID"
            placeholder="Reference ID"
            value={referenceId}
            onChange={(e) => setReferenceId(e.target.value)}
            tooltip="For multiple search, separate with comma. eg: Ref1,Ref2"
          />
          <PharmacySalesMultiSelectField
            label="Patient Name"
            value={patientName}
            onChange={setPatientName}
            fetchSuggestions={fetchPatientSuggestions}
            placeholder="Type to search patients..."
            singleSelect
            allowFreeTextCommit
          />
          <BillDateRangePicker
            from={billDateFrom}
            to={billDateTo}
            onChange={({ from, to }) => {
              setBillDateFrom(from);
              setBillDateTo(to);
            }}
          />
          <AppointmentTypeMultiSelectField
            value={appointmentType}
            onChange={setAppointmentType}
          />
          <PharmacySalesMultiSelectField
            label="Payment Status"
            value={paymentStatus}
            onChange={setPaymentStatus}
            fetchSuggestions={fetchPaymentStatusSuggestions}
            placeholder="Pending, Paid..."
            allowFreeTextCommit
            showSuggestionsOnFocus
          />
          <UnderlineField
            label="IP/OP Number"
            placeholder="IP/OP Number"
            value={ipOpNumber}
            onChange={(e) => setIpOpNumber(e.target.value)}
            tooltip="For multiple search, separate with comma. eg: IP1,IP2"
          />
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default PaymentRequestFilterDialog;
