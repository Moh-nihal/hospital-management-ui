import { useCallback, useRef, useState } from 'react';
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
import { SCHEDULING_APPOINTMENT_TYPE_OPTIONS } from '@/lib/appointmentTypes';
import {
  emptyAppointmentsAdvancedFilterValues,
  fetchAppointmentPatientNames,
  fetchAppointmentDoctorNames,
  APPOINTMENT_ACTION_GET_PATIENT_NAMES,
  APPOINTMENT_ACTION_GET_PATIENT_NAMES_VISITED,
  type AppointmentsAdvancedFilterValues,
} from '@/lib/appointmentsListWorkflow';
import { useAppointmentsAdvancedFilterOptional } from '@/context/AppointmentsAdvancedFilterContext';

type AppointmentsAdvancedFilterDialogProps = {
  trigger: React.ReactNode;
  defaultFilters: AppointmentsAdvancedFilterValues;
  onApply: (filters: AppointmentsAdvancedFilterValues) => void;
  hideDateFilter?: boolean;
  activeTab?: string;
};

const AppointmentsAdvancedFilterDialog = ({
  trigger,
  defaultFilters,
  onApply,
  hideDateFilter = false,
  activeTab: activeTabProp,
}: AppointmentsAdvancedFilterDialogProps) => {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<AppointmentsAdvancedFilterValues>(() => ({ ...defaultFilters }));
  const nameToIdMapRef = useRef<Record<string, string>>({});
  const appointmentsContext = useAppointmentsAdvancedFilterOptional();
  const currentTab = activeTabProp ?? appointmentsContext?.activeTab ?? 'scheduled';

  const resetFormFromDefault = (f: AppointmentsAdvancedFilterValues) => {
    setForm({ ...f });
  };

  const clearAll = () => {
    const e = emptyAppointmentsAdvancedFilterValues();
    resetFormFromDefault(e);
    onApply(e);
  };

  const applyAndClose = () => {
    onApply({
      patientName: form.patientName.trim(),
      patientId: (form.patientId ?? '').trim(),
      createdDateFrom: form.createdDateFrom.trim(),
      createdDateTo: form.createdDateTo.trim(),
      appointmentType: form.appointmentType.trim(),
      doctorName: form.doctorName.trim(),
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
    async (q: string, signal: AbortSignal) => {
      const isVisited = currentTab === 'visited';
      const action = isVisited
        ? APPOINTMENT_ACTION_GET_PATIENT_NAMES_VISITED
        : APPOINTMENT_ACTION_GET_PATIENT_NAMES;
      const res = await fetchAppointmentPatientNames(q, signal, { action, tab: currentTab });
      if (res.nameToIdMap) {
        Object.assign(nameToIdMapRef.current, res.nameToIdMap);
      }
      return { names: res.names, error: res.error };
    },
    [currentTab],
  );

  const handlePatientNameChange = (nameCommaJoined: string) => {
    const names = nameCommaJoined
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const ids: string[] = [];

    for (const n of names) {
      const matchedId = nameToIdMapRef.current[n.toLowerCase()];
      if (matchedId !== undefined && matchedId !== null) {
        ids.push(matchedId);
      }
    }

    setForm((p) => ({
      ...p,
      patientName: nameCommaJoined,
      patientId: ids.join(','),
    }));
  };

  const fetchTypeSuggestions = useCallback(
    async (query: string, signal: AbortSignal): Promise<{ names: string[]; error?: string }> => {
      if (signal.aborted) return { names: [] };
      const q = query.trim().toLowerCase();
      if (!q) return { names: [...SCHEDULING_APPOINTMENT_TYPE_OPTIONS] };
      return {
        names: SCHEDULING_APPOINTMENT_TYPE_OPTIONS.filter((name) => name.toLowerCase().includes(q)),
      };
    },
    [],
  );

  const fetchDoctorSuggestions = useCallback(
    async (q: string, signal: AbortSignal): Promise<{ names: string[]; error?: string }> => {
      const res = await fetchAppointmentDoctorNames(q, signal, { tab: currentTab });
      return { names: res.names, error: res.error };
    },
    [currentTab],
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
          <PharmacySalesMultiSelectField
            label="Patient Name"
            value={form.patientName}
            onChange={handlePatientNameChange}
            fetchSuggestions={fetchPatientSuggestions}
            placeholder="Type to search patients…"
            singleSelect
            allowFreeTextCommit
          />
          <PharmacySalesMultiSelectField
            label="Doctor Name"
            value={form.doctorName}
            onChange={(v) => setForm((p) => ({ ...p, doctorName: v }))}
            fetchSuggestions={fetchDoctorSuggestions}
            placeholder="Type to search doctors…"
            singleSelect
            allowFreeTextCommit
          />
          {!hideDateFilter && (
            <BillDateRangePicker
              from={form.createdDateFrom}
              to={form.createdDateTo}
              onChange={({ from, to }) => setForm((p) => ({ ...p, createdDateFrom: from, createdDateTo: to }))}
              fieldLabel="Scheduled On"
              emptyPlaceholder="Scheduled On"
            />
          )}
          <PharmacySalesMultiSelectField
            label="Type"
            value={form.appointmentType}
            onChange={(v) => setForm((p) => ({ ...p, appointmentType: v }))}
            fetchSuggestions={fetchTypeSuggestions}
            placeholder="Type"
            allowFreeTextCommit
            showSuggestionsOnFocus
          />
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default AppointmentsAdvancedFilterDialog;

