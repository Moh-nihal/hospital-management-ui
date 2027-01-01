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
import type { SuggestionOption } from '@/components/reports/PharmacySalesMultiSelectField';
import {
  emptyPatientAdvancedFilterValues,
  fetchInboxPatientNames,
  fetchInboxDoctorNames,
  type PatientAdvancedFilterValues,
} from '@/lib/inboxWorkflow';

type InboxPatientNameFilterDialogProps = {
  trigger: React.ReactNode;
  defaultFilters: PatientAdvancedFilterValues;
  onApply: (filters: PatientAdvancedFilterValues) => void;
};

const InboxPatientNameFilterDialog = ({
  trigger,
  defaultFilters,
  onApply,
}: InboxPatientNameFilterDialogProps) => {
  const [open, setOpen] = useState(false);
  const [patientName, setPatientName] = useState(defaultFilters.patientName);
  // doctorGdid holds the Network_GDID (the value passed in the payload)
  const [doctorGdid, setDoctorGdid] = useState(defaultFilters.doctorGdid ?? '');
  // doctorDisplayName holds the display name (for showing in the chip)
  const [doctorDisplayName, setDoctorDisplayName] = useState(defaultFilters.doctorName ?? '');
  // Status filter
  const [status, setStatus] = useState(defaultFilters.status ?? '');

  // Map of GDID → display name for label formatting
  const gdidToNameMapRef = useRef<Record<string, string>>({});

  const syncFromDefault = (d: PatientAdvancedFilterValues) => {
    setPatientName(d.patientName);
    setDoctorGdid(d.doctorGdid ?? '');
    setDoctorDisplayName(d.doctorName ?? '');
    setStatus(d.status ?? '');
    // Rebuild map from existing defaults
    if (d.doctorGdid && d.doctorName) {
      const gList = d.doctorGdid.split(',').map((s) => s.trim());
      const nList = d.doctorName.split(',').map((s) => s.trim());
      gList.forEach((gid, i) => {
        if (gid && nList[i]) {
          gdidToNameMapRef.current[gid] = nList[i];
        }
      });
    }
  };

  const clearAll = () => {
    const e = emptyPatientAdvancedFilterValues();
    setPatientName('');
    setDoctorGdid('');
    setDoctorDisplayName('');
    setStatus('');
    onApply(e);
  };

  const applyAndClose = () => {
    const gdids = doctorGdid
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const names = gdids.map((id) => gdidToNameMapRef.current[id] || id).join(', ');
    onApply({
      ...emptyPatientAdvancedFilterValues(),
      patientName: patientName.trim(),
      doctorGdid: doctorGdid.trim(),
      doctorName: names || doctorDisplayName.trim(),
      status: status,
    });
    setOpen(false);
  };

  const handleOpenChange = (next: boolean) => {
    if (next) {
      syncFromDefault(defaultFilters);
    }
    setOpen(next);
  };

  const fetchPatientSuggestions = useCallback(
    (q: string, signal: AbortSignal) => fetchInboxPatientNames(q, signal),
    [],
  );

  const fetchDoctorSuggestions = useCallback(
    async (q: string, signal: AbortSignal) => {
      const res = await fetchInboxDoctorNames(q, signal);
      if (res.names) {
        for (const item of res.names) {
          if (typeof item === 'object') {
            gdidToNameMapRef.current[item.value] = item.label;
          }
        }
      }
      return res;
    },
    [],
  );

  /** When a doctor suggestion is selected, store the GDID→name mapping */
  const handleDoctorSelect = useCallback((option: SuggestionOption) => {
    gdidToNameMapRef.current[option.value] = option.label;
    setDoctorDisplayName(option.label);
  }, []);

  /** Format GDID back to display name for chips */
  const formatDoctorLabel = useCallback((gdid: string): string => {
    return gdidToNameMapRef.current[gdid] || gdid;
  }, []);

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="!gap-0 sm:max-w-lg max-h-none !overflow-visible !border-border !bg-card !p-0 !pl-4 !pr-16 !pt-4 pb-6 sm:!pl-6 sm:!pt-4 sm:!pr-16">
        <DialogHeader className="space-y-0 border-b border-border px-0 pb-4 shrink-0">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <DialogTitle className="pr-1 text-left text-lg font-semibold leading-snug tracking-tight">
              Advanced search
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

        <div className="overflow-visible px-0 py-1 sm:pl-0 sm:pr-2 flex flex-col gap-3">
          <PharmacySalesMultiSelectField
            label="Patient Name"
            value={patientName}
            onChange={setPatientName}
            fetchSuggestions={fetchPatientSuggestions}
            placeholder="Type a name and press Enter or pick a suggestion…"
            allowFreeTextCommit
          />
          <PharmacySalesMultiSelectField
            label="Doctor Name"
            value={doctorGdid}
            onChange={setDoctorGdid}
            onSelectOption={handleDoctorSelect}
            fetchSuggestions={fetchDoctorSuggestions}
            placeholder="Type a doctor name and press Enter or pick…"
            showSuggestionsOnFocus
            formatSelectedLabel={formatDoctorLabel}
          />
          <div className="grid grid-cols-[minmax(140px,32%)_1fr] items-start gap-3 py-3">
            <span className="min-w-0 pt-2 text-sm font-medium text-foreground">Status</span>
            <select
              id="inbox-status-filter"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="flex min-h-[2.25rem] w-full items-center rounded-md border border-border bg-[hsl(var(--ip-admission-bg))]/35 px-2.5 py-1.5 text-sm outline-none focus:ring-1 focus:ring-ring"
            >
              <option value="">All</option>
              <option value="Awaiting confirmation">Awaiting confirmation</option>
              <option value="Reschedule requested">Reschedule requested</option>
            </select>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default InboxPatientNameFilterDialog;
