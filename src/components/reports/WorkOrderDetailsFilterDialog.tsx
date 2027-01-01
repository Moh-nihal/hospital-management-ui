import { useCallback, useState, type ComponentProps } from 'react';
import { X, Info } from 'lucide-react';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import BillDateRangePicker from '@/components/reports/BillDateRangePicker';
import PharmacySalesMultiSelectField from '@/components/reports/PharmacySalesMultiSelectField';
import {
  fetchWorkOrderDetailsPatientNames,
  fetchWorkOrderDetailsCategoryNames,
  fetchWorkOrderDetailsProductNames,
  fetchWorkOrderDetailsDoctorNames,
  fetchWorkOrderDetailsTypeNames,
} from '@/lib/workOrderDetailsWorkflow';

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

export type WorkOrderDetailsAdvancedFilters = {
  workOrderId: string;
  appointmentId: string;
  appointmentType: string;
  patientId: string;
  patientName: string;
  patientGdid?: string;
  category: string;
  product: string;
  billNo: string;
  billDateFrom: string;
  billDateTo: string;
  doctor: string;
  type: string;
};

export const emptyWorkOrderDetailsAdvancedFilters = (): WorkOrderDetailsAdvancedFilters => ({
  workOrderId: '',
  appointmentId: '',
  appointmentType: '',
  patientId: '',
  patientName: '',
  patientGdid: '',
  category: '',
  product: '',
  billNo: '',
  billDateFrom: '',
  billDateTo: '',
  doctor: '',
  type: '',
});


type WorkOrderDetailsFilterDialogProps = {
  trigger: React.ReactNode;
  defaultFilters: WorkOrderDetailsAdvancedFilters;
  onApply: (filters: WorkOrderDetailsAdvancedFilters) => void;
};

const WorkOrderDetailsFilterDialog = ({
  trigger,
  defaultFilters,
  onApply,
}: WorkOrderDetailsFilterDialogProps) => {
  const [open, setOpen] = useState(false);
  const [workOrderId, setWorkOrderId] = useState(() => defaultFilters.workOrderId);
  const [appointmentId, setAppointmentId] = useState(() => defaultFilters.appointmentId);
  const [appointmentType, setAppointmentType] = useState(() => defaultFilters.appointmentType);
  const [patientId, setPatientId] = useState(() => defaultFilters.patientId);
  const [patientName, setPatientName] = useState(() => defaultFilters.patientName);
  const [patientGdid, setPatientGdid] = useState(() => defaultFilters.patientGdid ?? '');
  const [category, setCategory] = useState(() => defaultFilters.category);
  const [product, setProduct] = useState(() => defaultFilters.product);
  const [billNo, setBillNo] = useState(() => defaultFilters.billNo);
  const [billDateFrom, setBillDateFrom] = useState(() => defaultFilters.billDateFrom);
  const [billDateTo, setBillDateTo] = useState(() => defaultFilters.billDateTo);
  const [doctor, setDoctor] = useState(() => defaultFilters.doctor);
  const [type, setType] = useState(() => defaultFilters.type);
  const [billNoFocus, setBillNoFocus] = useState(false);

  const copyFromDefault = (d: WorkOrderDetailsAdvancedFilters) => {
    setWorkOrderId(d.workOrderId);
    setAppointmentId(d.appointmentId);
    setAppointmentType(d.appointmentType);
    setPatientId(d.patientId);
    setPatientName(d.patientName);
    setPatientGdid(d.patientGdid ?? '');
    setCategory(d.category);
    setProduct(d.product);
    setBillNo(d.billNo);
    setBillDateFrom(d.billDateFrom);
    setBillDateTo(d.billDateTo);
    setDoctor(d.doctor);
    setType(d.type);
  };

  const buildFilters = (): WorkOrderDetailsAdvancedFilters => ({
    workOrderId,
    appointmentId,
    appointmentType,
    patientId,
    patientName,
    patientGdid,
    category,
    product,
    billNo,
    billDateFrom,
    billDateTo,
    doctor,
    type,
  });

  const clearAll = () => {
    const e = emptyWorkOrderDetailsAdvancedFilters();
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
    (q: string, signal: AbortSignal) => fetchWorkOrderDetailsPatientNames(q, signal),
    [],
  );

  const fetchCategorySuggestions = useCallback(
    (q: string, signal: AbortSignal) => fetchWorkOrderDetailsCategoryNames(q, signal),
    [],
  );

  const fetchProductSuggestions = useCallback(
    (q: string, signal: AbortSignal) => fetchWorkOrderDetailsProductNames(q, signal),
    [],
  );

  const fetchDoctorSuggestions = useCallback(
    (q: string, signal: AbortSignal) => fetchWorkOrderDetailsDoctorNames(q, signal),
    [],
  );

  const fetchTypeSuggestions = useCallback(
    (q: string, signal: AbortSignal) => fetchWorkOrderDetailsTypeNames(q, signal),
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
            label="WorkOrder ID"
            placeholder="WorkOrder ID"
            value={workOrderId}
            onChange={(e) => setWorkOrderId(e.target.value)}
            tooltip="For multiple search, separate with comma. eg: WO1,WO2"
          />
          <UnderlineField
            label="IP/OP Number"
            placeholder="IP/OP Number"
            value={appointmentId}
            onChange={(e) => setAppointmentId(e.target.value)}
            tooltip="For multiple search, separate with comma. eg: IP1,IP2"
          />
          <div className="grid grid-cols-[minmax(140px,32%)_1fr] items-center gap-3 py-3">
            <span className="min-w-0 text-sm font-medium text-foreground">Appointment Type</span>
            <div className="relative flex items-center w-full">
              <Select
                value={appointmentType}
                onValueChange={setAppointmentType}
              >
                <SelectTrigger
                  className={cn(
                    'h-9 w-full rounded-none border-0 border-b border-border bg-transparent px-0 shadow-none',
                    'focus:ring-0 focus:ring-offset-0 data-[placeholder]:text-muted-foreground/80',
                    appointmentType && '[&>span]:pr-12',
                  )}
                >
                  <SelectValue placeholder="Select type" />
                </SelectTrigger>
                <SelectContent className="bg-popover">
                  <SelectItem value="Inpatient">Inpatient</SelectItem>
                  <SelectItem value="Outpatient">Outpatient</SelectItem>
                </SelectContent>
              </Select>
              {appointmentType ? (
                <button
                  type="button"
                  className="absolute right-6 flex h-5 w-5 items-center justify-center rounded-full text-muted-foreground hover:text-foreground hover:bg-muted/70 transition-colors z-10 cursor-pointer"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                  }}
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setAppointmentType('');
                  }}
                  title="Clear appointment type"
                  aria-label="Clear appointment type"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              ) : null}
            </div>
          </div>
          <UnderlineField
            label="Patient ID"
            placeholder="Patient ID"
            value={patientId}
            onChange={(e) => setPatientId(e.target.value)}
            tooltip="For multiple search, separate with comma. eg: P1,P2"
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
          <PharmacySalesMultiSelectField
            label="Category"
            value={category}
            onChange={setCategory}
            fetchSuggestions={fetchCategorySuggestions}
            placeholder="Type to search categories…"
          />
          <PharmacySalesMultiSelectField
            label="Product"
            value={product}
            onChange={setProduct}
            fetchSuggestions={fetchProductSuggestions}
            placeholder="Type to search products…"
          />
          <UnderlineField
            label="Bill No"
            placeholder="Bill No"
            value={billNo}
            onChange={(e) => setBillNo(e.target.value)}
            onFocus={() => setBillNoFocus(true)}
            onBlur={() => setBillNoFocus(false)}
            focusHighlight={billNoFocus}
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
          <PharmacySalesMultiSelectField
            label="Doctor"
            value={doctor}
            onChange={setDoctor}
            fetchSuggestions={fetchDoctorSuggestions}
            placeholder="Type to search doctors…"
            singleSelect
            allowFreeTextCommit
          />
          <PharmacySalesMultiSelectField
            label="Type"
            value={type}
            onChange={setType}
            fetchSuggestions={fetchTypeSuggestions}
            placeholder="Type to search types…"
          />
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default WorkOrderDetailsFilterDialog;
