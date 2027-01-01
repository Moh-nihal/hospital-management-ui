import { useMemo } from 'react';
import { ChevronDown, X } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Checkbox } from '@/components/ui/checkbox';
import { cn } from '@/lib/utils';

import {
  SCHEDULING_APPOINTMENT_TYPE_OPTIONS,
  type SchedulingAppointmentType,
} from '@/lib/appointmentTypes';

/** Canonical labels sent as comma-separated `AppointmentType` on filter apply. */
export const APPOINTMENT_TYPE_OPTIONS = SCHEDULING_APPOINTMENT_TYPE_OPTIONS;

export type AppointmentTypeOption = SchedulingAppointmentType;

/** Parses saved filter string into canonical ordered selections. */
export function parseAppointmentTypeFilterValue(raw: string): AppointmentTypeOption[] {
  const parts = raw.split(',').map((s) => s.trim()).filter(Boolean);
  const chosen = new Set<string>();
  for (const p of parts) {
    const match = APPOINTMENT_TYPE_OPTIONS.find((o) => o.toLowerCase() === p.toLowerCase());
    if (match) chosen.add(match);
  }
  return APPOINTMENT_TYPE_OPTIONS.filter((o) => chosen.has(o));
}

type AppointmentTypeMultiSelectFieldProps = {
  value: string;
  onChange: (commaJoined: string) => void;
};

export function AppointmentTypeMultiSelectField({ value, onChange }: AppointmentTypeMultiSelectFieldProps) {
  const selected = useMemo(() => parseAppointmentTypeFilterValue(value), [value]);

  const commitSelection = (opts: AppointmentTypeOption[]) => {
    onChange(opts.join(','));
  };

  const toggle = (opt: AppointmentTypeOption, checked: boolean) => {
    const set = new Set(selected);
    if (checked) set.add(opt);
    else set.delete(opt);
    commitSelection(APPOINTMENT_TYPE_OPTIONS.filter((o) => set.has(o)));
  };

  const removeChip = (opt: AppointmentTypeOption) => {
    toggle(opt, false);
  };

  return (
    <div className={cn('grid grid-cols-[minmax(140px,32%)_1fr] items-start gap-3 py-3')}>
      <span className="min-w-0 pt-2 text-sm font-medium text-foreground">Appointment Type</span>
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
              <span className="flex-1 py-0.5 text-muted-foreground">Select appointment types…</span>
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
            {APPOINTMENT_TYPE_OPTIONS.map((opt) => (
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

export default AppointmentTypeMultiSelectField;
