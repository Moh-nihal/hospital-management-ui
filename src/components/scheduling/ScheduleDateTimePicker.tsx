import { useEffect, useMemo, useState } from 'react';
import { Calendar as CalendarIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';

export const SCHEDULE_TIME_SLOTS = [
  '9:00 AM',
  '9:30 AM',
  '10:00 AM',
  '10:30 AM',
  '11:00 AM',
  '11:30 AM',
  '12:00 PM',
  '12:30 PM',
  '1:00 PM',
  '1:30 PM',
  '2:00 PM',
  '2:30 PM',
  '3:00 PM',
  '3:30 PM',
  '4:00 PM',
  '4:30 PM',
  '5:00 PM',
  '5:30 PM',
  '6:00 PM',
  '6:30 PM',
  '7:00 PM',
  '7:30 PM',
  '8:00 PM',
  '8:30 PM',
] as const;

/** Parse datetime from various formats (yyyy-MM-ddTHH:mm, DD/MM/YYYY, DD-MM-YYYY, DD Mon YYYY, etc.) into date + nearest time slot. */
export function parseScheduleDatetimeLocal(value: string | undefined | null): {
  date: Date | undefined;
  timeSlot: string;
} {
  if (!value || typeof value !== 'string') return { date: undefined, timeSlot: '' };
  const trimmed = value.trim();
  if (!trimmed) return { date: undefined, timeSlot: '' };

  // Case 1: yyyy-MM-ddTHH:mm(:ss)
  if (trimmed.includes('T')) {
    const [datePart, timePart] = trimmed.split('T');
    const [y, mo, d] = datePart.split('-').map((x) => parseInt(x, 10));
    const [hh, mm] = (timePart || '00:00').split(':').map((x) => parseInt(x, 10));
    if (![y, mo, d].some((n) => Number.isNaN(n))) {
      const date = new Date(y, mo - 1, d);
      const timeSlot = !Number.isNaN(hh) && !Number.isNaN(mm) ? hourMinuteToTimeSlot(hh, mm) : SCHEDULE_TIME_SLOTS[0];
      return { date, timeSlot };
    }
  }

  // Case 2: DD Mon YYYY (e.g. 24 Oct 2026 10:00 AM, 30 Sept 2026 3:30 PM)
  const monthNames: Record<string, number> = {
    jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5,
    jul: 6, aug: 7, sep: 8, sept: 8, oct: 9, nov: 10, dec: 11
  };
  const textMonthMatch = trimmed.match(/^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)?)?/i);
  if (textMonthMatch) {
    const d = parseInt(textMonthMatch[1], 10);
    const mStr = textMonthMatch[2].toLowerCase().slice(0, 4);
    const mo = monthNames[mStr] ?? monthNames[mStr.slice(0, 3)];
    const y = parseInt(textMonthMatch[3], 10);
    if (mo !== undefined && !Number.isNaN(d) && !Number.isNaN(y)) {
      const date = new Date(y, mo, d);
      let timeSlot = '';
      if (textMonthMatch[4]) {
        let hh = parseInt(textMonthMatch[4], 10);
        const mm = parseInt(textMonthMatch[5] || '0', 10);
        const ampm = textMonthMatch[6]?.toUpperCase();
        if (ampm === 'PM' && hh < 12) hh += 12;
        if (ampm === 'AM' && hh === 12) hh = 0;
        timeSlot = hourMinuteToTimeSlot(hh, mm);
      }
      return { date, timeSlot: timeSlot || SCHEDULE_TIME_SLOTS[0] };
    }
  }

  // Case 3: DD/MM/YYYY or DD-MM-YYYY or YYYY-MM-DD or YYYY/MM/DD
  const parts = trimmed.split(/[\s]+/);
  const datePart = parts[0];
  const timePart = parts.slice(1).join(' ');
  const sep = datePart.includes('/') ? '/' : datePart.includes('-') ? '-' : null;
  if (sep) {
    const dp = datePart.split(sep);
    if (dp.length === 3) {
      let y: number, mo: number, d: number;
      if (dp[0].length === 4) {
        // YYYY-MM-DD
        y = parseInt(dp[0], 10);
        mo = parseInt(dp[1], 10) - 1;
        d = parseInt(dp[2], 10);
      } else {
        // DD-MM-YYYY
        d = parseInt(dp[0], 10);
        mo = parseInt(dp[1], 10) - 1;
        y = parseInt(dp[2], 10);
      }
      if (!Number.isNaN(y) && !Number.isNaN(mo) && !Number.isNaN(d) && mo >= 0 && mo <= 11) {
        const date = new Date(y, mo, d);
        let timeSlot = '';
        if (timePart) {
          const ampmMatch = timePart.match(/(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)?/i);
          if (ampmMatch) {
            let hh = parseInt(ampmMatch[1], 10);
            const mm = parseInt(ampmMatch[2], 10);
            const ampm = ampmMatch[3]?.toUpperCase();
            if (ampm === 'PM' && hh < 12) hh += 12;
            if (ampm === 'AM' && hh === 12) hh = 0;
            timeSlot = hourMinuteToTimeSlot(hh, mm);
          } else {
            const hms = timePart.split(':');
            if (hms.length >= 2) {
              const hh = parseInt(hms[0], 10);
              const mm = parseInt(hms[1], 10);
              if (!Number.isNaN(hh) && !Number.isNaN(mm)) {
                timeSlot = hourMinuteToTimeSlot(hh, mm);
              }
            }
          }
        }
        return { date, timeSlot: timeSlot || SCHEDULE_TIME_SLOTS[0] };
      }
    }
  }

  // Fallback: standard new Date(trimmed)
  const fallback = new Date(trimmed);
  if (!Number.isNaN(fallback.getTime())) {
    return {
      date: fallback,
      timeSlot: hourMinuteToTimeSlot(fallback.getHours(), fallback.getMinutes()),
    };
  }

  return { date: undefined, timeSlot: '' };
}

function hourMinuteToTimeSlot(h24: number, mm: number): string {
  const roundedMm = mm >= 30 ? 30 : 0;
  const ampm = h24 >= 12 ? 'PM' : 'AM';
  let h12 = h24 % 12;
  if (h12 === 0) h12 = 12;
  const candidate = `${h12}:${String(roundedMm).padStart(2, '0')} ${ampm}`;
  if (SCHEDULE_TIME_SLOTS.includes(candidate as (typeof SCHEDULE_TIME_SLOTS)[number])) {
    return candidate;
  }
  return SCHEDULE_TIME_SLOTS[0];
}

/** Nearest schedule slot for the given moment (defaults to now). */
export function getDefaultScheduleTimeSlot(now = new Date()): string {
  return hourMinuteToTimeSlot(now.getHours(), now.getMinutes());
}

function timeSlotToHourMinute(timeSlot: string): { hh: number; mm: number } {
  const match = timeSlot.trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!match) return { hh: 9, mm: 0 };
  let h = parseInt(match[1], 10);
  const m = parseInt(match[2], 10);
  const period = match[3].toUpperCase();
  if (period === 'PM' && h !== 12) h += 12;
  if (period === 'AM' && h === 12) h = 0;
  return { hh: h, mm: m };
}

/** Build `yyyy-MM-ddTHH:mm` from a date and time slot label. */
export function buildScheduleDatetimeLocal(date: Date, timeSlot: string): string {
  const { hh, mm } = timeSlotToHourMinute(timeSlot);
  const yyyy = date.getFullYear();
  const mo = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  const h = String(hh).padStart(2, '0');
  const min = String(mm).padStart(2, '0');
  return `${yyyy}-${mo}-${dd}T${h}:${min}`;
}

export function formatScheduleDatetimeLocalDisplay(value: string): string {
  const { date, timeSlot } = parseScheduleDatetimeLocal(value);
  if (!date) return '';
  const day = date.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  return timeSlot ? `${day} ${timeSlot}` : day;
}

export type ScheduleDateTimePickerProps = {
  value: string;
  onChange: (value: string) => void;
  className?: string;
  disabled?: boolean;
  placeholder?: string;
  id?: string;
};

export function ScheduleDateTimePicker({
  value,
  onChange,
  className,
  disabled = false,
  placeholder = 'Select date and time',
  id,
}: ScheduleDateTimePickerProps) {
  const [open, setOpen] = useState(false);
  const parsed = useMemo(() => parseScheduleDatetimeLocal(value), [value]);
  const [draftDate, setDraftDate] = useState<Date | undefined>(parsed.date);
  const [draftTime, setDraftTime] = useState(parsed.timeSlot);
  const [calendarMonth, setCalendarMonth] = useState<Date>(() => parsed.date ?? new Date());

  useEffect(() => {
    if (!open) return;
    const next = parseScheduleDatetimeLocal(value);
    const dateToUse = next.date ?? new Date();
    setDraftDate(next.date ?? new Date());
    setDraftTime(next.timeSlot || getDefaultScheduleTimeSlot(dateToUse) || SCHEDULE_TIME_SLOTS[0]);
    // Ensure the calendar view displays the exact month of the selected date
    setCalendarMonth(dateToUse);
  }, [open, value]);

  const displayValue = formatScheduleDatetimeLocalDisplay(value);

  const handleConfirm = () => {
    if (!draftDate || !draftTime) return;
    onChange(buildScheduleDatetimeLocal(draftDate, draftTime));
    setOpen(false);
  };

  return (
    <>
      <div className="relative w-full">
        <input
          id={id}
          type="text"
          readOnly
          disabled={disabled}
          value={displayValue}
          placeholder={placeholder}
          onClick={() => !disabled && setOpen(true)}
          onKeyDown={(e) => {
            if (disabled) return;
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setOpen(true);
            }
          }}
          className={cn(
            'w-full cursor-pointer pr-10',
            disabled && 'cursor-not-allowed opacity-60',
            className,
          )}
          aria-haspopup="dialog"
        />
        <CalendarIcon
          className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden
        />
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-[min(100vw-2rem,42rem)] gap-0 p-0 overflow-hidden sm:max-w-2xl">
          <DialogHeader className="border-b border-border px-6 py-4 text-left">
            <DialogTitle>Select date & time</DialogTitle>
          </DialogHeader>

          <div className="flex max-h-[min(70vh,520px)] flex-col overflow-hidden md:max-h-none md:flex-row">
            <div className="shrink-0 border-b border-border p-4 md:border-b-0 md:border-r md:w-[min(100%,320px)]">
              <Calendar
                mode="single"
                month={calendarMonth}
                onMonthChange={setCalendarMonth}
                selected={draftDate}
                onSelect={(d) => {
                  if (d) {
                    setDraftDate(d);
                    setCalendarMonth(d);
                  }
                }}
                className="mx-auto w-full p-0"
                classNames={{
                  day_selected:
                    '!bg-primary !text-primary-foreground hover:!bg-primary hover:!text-primary-foreground focus:!bg-primary focus:!text-primary-foreground font-semibold',
                }}
                disabled={(date) => {
                  const today = new Date();
                  today.setHours(0, 0, 0, 0);
                  if (draftDate && date.toDateString() === draftDate.toDateString()) {
                    return false;
                  }
                  return date < today;
                }}
              />
            </div>

            <div className="flex min-h-0 flex-1 flex-col p-4">
              <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Select time
              </p>
              <div className="min-h-0 flex-1 overflow-y-auto pr-1">
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                  {SCHEDULE_TIME_SLOTS.map((time) => (
                    <button
                      key={time}
                      type="button"
                      className={cn(
                        'h-10 rounded-md border text-sm font-medium transition-colors',
                        draftTime === time
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-input bg-background hover:bg-muted',
                      )}
                      onClick={() => setDraftTime(time)}
                    >
                      {time}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <DialogFooter className="border-t border-border px-6 py-4 sm:justify-end">
            <Button type="button" variant="outline" size="sm" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              className="min-w-24"
              disabled={!draftDate || !draftTime}
              onClick={handleConfirm}
            >
              Select
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
