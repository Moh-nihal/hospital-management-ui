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
  emptyNetworksAdvancedFilterValues,
  fetchNetworksDoctorNames,
  type NetworksAdvancedFilterValues,
} from '@/lib/networksListWorkflow';

type NetworksAdvancedFilterDialogProps = {
  trigger: React.ReactNode;
  defaultFilters: NetworksAdvancedFilterValues;
  onApply: (filters: NetworksAdvancedFilterValues) => void;
};

const NetworksAdvancedFilterDialog = ({
  trigger,
  defaultFilters,
  onApply,
}: NetworksAdvancedFilterDialogProps) => {
  const ROLE_OPTIONS = [
    'Admin',
    'Front Office',
    'Cashier',
    'Doctor',
    'Nurse',
    'Pharmacist',
    'Lab Technician',
    'Auditor',
  ] as const;
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<NetworksAdvancedFilterValues>(() => ({ ...defaultFilters }));

  const resetFormFromDefault = (f: NetworksAdvancedFilterValues) => {
    setForm({ ...f });
  };

  const clearAll = () => {
    const e = emptyNetworksAdvancedFilterValues();
    resetFormFromDefault(e);
    onApply(e);
  };

  const applyAndClose = () => {
    onApply({
      name: form.name.trim(),
      roleType: form.roleType.trim(),
      phone: form.phone.trim(),
    });
    setOpen(false);
  };

  const handleOpenChange = (next: boolean) => {
    if (next) {
      resetFormFromDefault(defaultFilters);
    }
    setOpen(next);
  };

  const fetchDoctorSuggestions = useCallback(
    (q: string, signal: AbortSignal) => fetchNetworksDoctorNames(q, signal),
    [],
  );

  const fetchRoleSuggestions = useCallback(
    async (q: string): Promise<{ names: string[] }> => {
      const query = q.trim().toLowerCase();
      const names =
        query.length === 0
          ? [...ROLE_OPTIONS]
          : ROLE_OPTIONS.filter((role) => role.toLowerCase().includes(query));
      return { names };
    },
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
          <PharmacySalesMultiSelectField
            label="Name"
            value={form.name}
            onChange={(v) => setForm((p) => ({ ...p, name: v }))}
            fetchSuggestions={fetchDoctorSuggestions}
            placeholder="Enter name"
            allowFreeTextCommit
          />
          <PharmacySalesMultiSelectField
            label="Type"
            value={form.roleType}
            onChange={(v) => setForm((p) => ({ ...p, roleType: v }))}
            fetchSuggestions={(q, _signal) => fetchRoleSuggestions(q)}
            placeholder="Select one or more roles…"
            showSuggestionsOnFocus
          />
          <ReportUnderlineField
            label="Phone number"
            placeholder="Phone number"
            value={form.phone}
            onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
          />
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default NetworksAdvancedFilterDialog;
