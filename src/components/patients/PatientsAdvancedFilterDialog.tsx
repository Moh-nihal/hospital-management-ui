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
import { ReportUnderlineField } from '@/components/reports/ReportUnderlineField';
import {
  emptyPatientAdvancedFilterValues,
  type PatientAdvancedFilterValues,
} from '@/lib/inboxWorkflow';
import { fetchPatientsListPatientNames } from '@/lib/patientsListWorkflow';

type PatientsAdvancedFilterDialogProps = {
  trigger: React.ReactNode;
  defaultFilters: PatientAdvancedFilterValues;
  onApply: (filters: PatientAdvancedFilterValues) => void;
};

const PatientsAdvancedFilterDialog = ({
  trigger,
  defaultFilters,
  onApply,
}: PatientsAdvancedFilterDialogProps) => {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<PatientAdvancedFilterValues>(() => ({ ...defaultFilters }));

  const resetFormFromDefault = (f: PatientAdvancedFilterValues) => {
    setForm({ ...f });
  };

  const clearAll = () => {
    const e = emptyPatientAdvancedFilterValues();
    resetFormFromDefault(e);
    onApply(e);
  };

  const applyAndClose = () => {
    onApply({
      patientName: form.patientName.trim(),
      patientId: form.patientId.trim(),
      phone: form.phone.trim(),
      email: form.email.trim(),
    });
    setOpen(false);
  };

  const handleOpenChange = (next: boolean) => {
    if (next) {
      resetFormFromDefault(defaultFilters);
    }
    setOpen(next);
  };

  const fetchPatientSuggestions = useCallback(
    (q: string, signal: AbortSignal) => fetchPatientsListPatientNames(q, signal),
    [],
  );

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
            label="ID"
            placeholder="ID"
            value={form.patientId}
            onChange={(e) => setForm((p) => ({ ...p, patientId: e.target.value }))}
          />
          <ReportUnderlineField
            label="Email"
            placeholder="Email"
            type="email"
            autoComplete="email"
            value={form.email}
            onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
          />
          <ReportUnderlineField
            label="Phone Num…"
            labelClassName="truncate"
            labelTitle="Phone Number"
            placeholder="Phone Number"
            type="tel"
            autoComplete="tel"
            value={form.phone}
            onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
          />
          <PharmacySalesMultiSelectField
            label="Patient Name"
            value={form.patientName}
            onChange={(v) => setForm((p) => ({ ...p, patientName: v }))}
            fetchSuggestions={fetchPatientSuggestions}
            placeholder="Type to search patients…"
            singleSelect
            allowFreeTextCommit
          />
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default PatientsAdvancedFilterDialog;
