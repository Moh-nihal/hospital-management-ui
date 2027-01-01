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
  emptyPharmacySalesAdvancedFilters,
  fetchPharmacySalesDoctorNames,
  fetchPharmacySalesPatientNames,
  type PharmacySalesAdvancedFilters,
} from '@/lib/pharmacySalesSummaryWorkflow';
import BillDateRangePicker from '@/components/reports/BillDateRangePicker';
import PharmacySalesMultiSelectField from '@/components/reports/PharmacySalesMultiSelectField';
import { PatientTypeMultiSelectField } from '@/components/reports/PatientTypeMultiSelectField';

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

type SalesReportFilterDialogProps = {
  trigger: React.ReactNode;
  defaultFilters: PharmacySalesAdvancedFilters;
  onApply: (filters: PharmacySalesAdvancedFilters) => void;
};

const SalesReportFilterDialog = ({ trigger, defaultFilters, onApply }: SalesReportFilterDialogProps) => {
  const [open, setOpen] = useState(false);
  const [patientName, setPatientName] = useState(() => defaultFilters.patientName);
  const [saleId, setSaleId] = useState(() => defaultFilters.saleId);
  const [doctor, setDoctor] = useState(() => defaultFilters.doctor);
  const [patientType, setPatientType] = useState(() => defaultFilters.patientType);
  const [ipOpNumber, setIpOpNumber] = useState(() => defaultFilters.ipOpNumber);
  const [billNo, setBillNo] = useState(() => defaultFilters.billNo);
  const [billDateFrom, setBillDateFrom] = useState(() => defaultFilters.billDateFrom);
  const [billDateTo, setBillDateTo] = useState(() => defaultFilters.billDateTo);

  const copyFromDefault = (d: PharmacySalesAdvancedFilters) => {
    setPatientName(d.patientName);
    setSaleId(d.saleId);
    setDoctor(d.doctor);
    setPatientType(d.patientType);
    setIpOpNumber(d.ipOpNumber);
    setBillNo(d.billNo);
    setBillDateFrom(d.billDateFrom);
    setBillDateTo(d.billDateTo);
  };

  const buildFilters = (): PharmacySalesAdvancedFilters => ({
    patientName,
    saleId,
    doctor,
    patientType,
    ipOpNumber,
    billNo,
    billDateFrom,
    billDateTo,
  });

  const clearAll = () => {
    const e = emptyPharmacySalesAdvancedFilters();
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
    (q: string, signal: AbortSignal) => fetchPharmacySalesPatientNames(q, signal),
    [],
  );

  const fetchDoctorSuggestions = useCallback(
    (q: string, signal: AbortSignal) => fetchPharmacySalesDoctorNames(q, signal),
    [],
  );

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
            label="Patient Name"
            value={patientName}
            onChange={setPatientName}
            fetchSuggestions={fetchPatientSuggestions}
            placeholder="Type to search patients…"
            singleSelect
            allowFreeTextCommit
          />
          <UnderlineField
            label="Sale ID"
            placeholder="Sale ID"
            value={saleId}
            onChange={(e) => setSaleId(e.target.value)}
            tooltip="For multiple search, separate with comma. eg: Sale1,Sale2"
          />
          <PharmacySalesMultiSelectField
            label="Doctor"
            value={doctor}
            onChange={setDoctor}
            fetchSuggestions={fetchDoctorSuggestions}
            placeholder="Type to search doctors…"
          />
          <PatientTypeMultiSelectField value={patientType} onChange={setPatientType} />
          <UnderlineField
            label="IP/OP Number"
            placeholder="IP/OP Number"
            value={ipOpNumber}
            onChange={(e) => setIpOpNumber(e.target.value)}
            tooltip="For multiple search, separate with comma. eg: IP1,IP2"
          />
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
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default SalesReportFilterDialog;
