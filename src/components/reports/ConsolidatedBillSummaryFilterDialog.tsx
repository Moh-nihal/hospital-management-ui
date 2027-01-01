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
  fetchConsolidatedBillSummaryPatientNames,
} from '@/lib/consolidatedBillSummaryWorkflow';

function UnderlineField({
  label,
  className,
  inputClassName,
  focusHighlight,
  tooltip,
  ...inputProps
}: {
  focusHighlight?: boolean;
  tooltip?: string;
} & {
  label: string;
  className?: string;
  inputClassName?: string;
} & ComponentProps<typeof Input>) {
  return (
    <div className={cn('grid grid-cols-[minmax(140px,32%)_1fr] items-center gap-3 py-3', className)}>
      <span className="min-w-0 text-sm font-medium text-foreground">{label}</span>
      <div className="flex items-center gap-1.5">
        <Input
          {...inputProps}
          className={cn(
            'h-9 border-0 border-b border-border rounded-none bg-transparent px-0 py-1 shadow-none flex-1',
            'placeholder:text-muted-foreground/80 focus-visible:ring-0 focus-visible:ring-offset-0',
            focusHighlight &&
              'rounded-md border-b-0 bg-[hsl(var(--ip-admission-bg))] px-3 focus-visible:ring-1 focus-visible:ring-border',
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

export type ConsolidatedBillSummaryAdvancedFilters = {
  consolidateBillNo: string;
  appointmentId: string;
  patientName: string;
  patientGdid?: string;
  billDateFrom: string;
  billDateTo: string;
  invoiceId: string;
};

export const emptyConsolidatedBillSummaryAdvancedFilters = (): ConsolidatedBillSummaryAdvancedFilters => ({
  consolidateBillNo: '',
  appointmentId: '',
  patientName: '',
  patientGdid: '',
  billDateFrom: '',
  billDateTo: '',
  invoiceId: '',
});

type ConsolidatedBillSummaryFilterDialogProps = {
  trigger: React.ReactNode;
  defaultFilters: ConsolidatedBillSummaryAdvancedFilters;
  onApply: (filters: ConsolidatedBillSummaryAdvancedFilters) => void;
};

const ConsolidatedBillSummaryFilterDialog = ({
  trigger,
  defaultFilters,
  onApply,
}: ConsolidatedBillSummaryFilterDialogProps) => {
  const [open, setOpen] = useState(false);
  const [consolidateBillNo, setConsolidateBillNo] = useState(() => defaultFilters.consolidateBillNo);
  const [appointmentId, setAppointmentId] = useState(() => defaultFilters.appointmentId);
  const [patientName, setPatientName] = useState(() => defaultFilters.patientName);
  const [patientGdid, setPatientGdid] = useState(() => defaultFilters.patientGdid ?? '');
  const [billDateFrom, setBillDateFrom] = useState(() => defaultFilters.billDateFrom);
  const [billDateTo, setBillDateTo] = useState(() => defaultFilters.billDateTo);
  const [invoiceId, setInvoiceId] = useState(() => defaultFilters.invoiceId);
  const [billNoFocus, setBillNoFocus] = useState(false);
  const [invoiceIdFocus, setInvoiceIdFocus] = useState(false);

  const copyFromDefault = (d: ConsolidatedBillSummaryAdvancedFilters) => {
    setConsolidateBillNo(d.consolidateBillNo);
    setAppointmentId(d.appointmentId);
    setPatientName(d.patientName);
    setPatientGdid(d.patientGdid ?? '');
    setBillDateFrom(d.billDateFrom);
    setBillDateTo(d.billDateTo);
    setInvoiceId(d.invoiceId);
  };

  const buildFilters = (): ConsolidatedBillSummaryAdvancedFilters => ({
    consolidateBillNo,
    appointmentId,
    patientName,
    patientGdid,
    billDateFrom,
    billDateTo,
    invoiceId,
  });

  const clearAll = () => {
    const e = emptyConsolidatedBillSummaryAdvancedFilters();
    copyFromDefault(e);
    onApply(e);
  };

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (next) {
      copyFromDefault(defaultFilters);
    }
  };

  const applyAndClose = () => {
    onApply(buildFilters());
    setOpen(false);
  };

  const fetchPatientSuggestions = useCallback(
    (q: string, signal: AbortSignal) => fetchConsolidatedBillSummaryPatientNames(q, signal),
    [],
  );

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-h-[min(90vh,680px)] overflow-y-auto border-border bg-card p-0 pr-10 sm:max-w-xl">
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
            label="Consolidate Bill No"
            placeholder="Consolidate Bill No"
            value={consolidateBillNo}
            onChange={(e) => setConsolidateBillNo(e.target.value)}
            onFocus={() => setBillNoFocus(true)}
            onBlur={() => setBillNoFocus(false)}
            focusHighlight={billNoFocus}
            tooltip="For multiple search, separate with comma. eg: CB1,CB2"
          />
          <UnderlineField
            label="IP/OP Number"
            placeholder="IP/OP Number"
            value={appointmentId}
            onChange={(e) => setAppointmentId(e.target.value)}
            tooltip="For multiple search, separate with comma. eg: IP1,IP2"
          />
          <PharmacySalesMultiSelectField
            label="Patient Name"
            value={patientName}
            onChange={(val) => {
              setPatientName(val);
              if (!val.trim()) {
                setPatientGdid('');
              } else if (patientGdid && val.trim().toLowerCase() !== patientName.trim().toLowerCase()) {
                setPatientGdid('');
              }
            }}
            onSelectOption={(opt) => {
              const g = opt.gdid ?? opt.patientGdid ?? '';
              setPatientGdid(g);
            }}
            fetchSuggestions={fetchPatientSuggestions}
            placeholder="Type to search patients…"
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
          <UnderlineField
            label="Invoice ID"
            placeholder="Invoice ID"
            value={invoiceId}
            onChange={(e) => setInvoiceId(e.target.value)}
            onFocus={() => setInvoiceIdFocus(true)}
            onBlur={() => setInvoiceIdFocus(false)}
            focusHighlight={invoiceIdFocus}
            tooltip="For multiple search, separate with comma. eg: INV1,INV2"
          />
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default ConsolidatedBillSummaryFilterDialog;
