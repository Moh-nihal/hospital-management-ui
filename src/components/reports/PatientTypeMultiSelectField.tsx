import { useMemo } from 'react';
import { ChevronDown, X } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Checkbox } from '@/components/ui/checkbox';
import { cn } from '@/lib/utils';

/** Canonical labels sent as comma-separated `PatientType` on filter apply. */
export const PATIENT_TYPE_OPTIONS = ['Counter', 'Inpatient', 'Outpatient'] as const;

export type PatientTypeOption = (typeof PATIENT_TYPE_OPTIONS)[number];

/** Parses saved filter string into canonical ordered selections. */
export function parsePatientTypeFilterValue(raw: string): PatientTypeOption[] {
  const parts = raw.split(',').map((s) => s.trim()).filter(Boolean);
  const chosen = new Set<string>();
  for (const p of parts) {
    const match = PATIENT_TYPE_OPTIONS.find((o) => o.toLowerCase() === p.toLowerCase());
    if (match) chosen.add(match);
  }
  return PATIENT_TYPE_OPTIONS.filter((o) => chosen.has(o));
}

type PatientTypeMultiSelectFieldProps = {
  value: string;
  onChange: (commaJoined: string) => void;
};

export function PatientTypeMultiSelectField({ value, onChange }: PatientTypeMultiSelectFieldProps) {
  const selected = useMemo(() => parsePatientTypeFilterValue(value), [value]);

  const commitSelection = (opts: PatientTypeOption[]) => {
    onChange(opts.join(','));
  };

  const toggle = (opt: PatientTypeOption, checked: boolean) => {
    const set = new Set(selected);
    if (checked) set.add(opt);
    else set.delete(opt);
    commitSelection(PATIENT_TYPE_OPTIONS.filter((o) => set.has(o)));
  };

  const removeChip = (opt: PatientTypeOption) => {
    toggle(opt, false);
  };

  return (
    <div className={cn('grid grid-cols-[minmax(140px,32%)_1fr] items-start gap-3 py-3')}>
      <span className="min-w-0 pt-2 text-sm font-medium text-foreground">Patient Type</span>
      <Popover modal={false}>
        <PopoverTrigger asChild>
          <button
            type="button"
            className={cn(
              'flex min-h-[2.25rem] w-full flex-wrap items-center gap-1.5 rounded-md border border-border bg-[hsl(var(--ip-admission-bg))]/35 px-2 py-1.5 text-left text-sm',
              'outline-none focus-visible:ring-1 focus-visible:ring-ring',
            )}
          >
            {selected.length === 0 ? (
              <span className="flex-1 py-0.5 text-muted-foreground">Select patient types…</span>
            ) : (
              selected.map((opt) => (
                <span
                  key={opt}
                  className="inline-flex items-center gap-1 rounded border border-primary/35 bg-background px-2 py-0.5 text-xs text-foreground"
                  onClick={(e) => e.stopPropagation()}
                  onPointerDown={(e) => e.stopPropagation()}
                >
                  {opt}
                  <button
                    type="button"
                    className="rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                    aria-label={`Remove ${opt}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      removeChip(opt);
                    }}
                  >
                    <X className="h-3 w-3 shrink-0" />
                  </button>
                </span>
              ))
            )}
            <ChevronDown className="ml-auto h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
          </button>
        </PopoverTrigger>
        <PopoverContent
          className="z-[100] w-[var(--radix-popover-trigger-width)] min-w-[240px] max-w-[280px] p-0"
          align="start"
          side="bottom"
        >
          <div className="flex flex-col gap-0 p-2">
            {PATIENT_TYPE_OPTIONS.map((opt) => (
              <label
                key={opt}
                className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-2.5 hover:bg-muted"
              >
                <Checkbox
                  checked={selected.includes(opt)}
                  onCheckedChange={(c) => toggle(opt, c === true)}
                />
                <span className="text-sm leading-none">{opt}</span>
              </label>
            ))}
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
}

export default PatientTypeMultiSelectField;
