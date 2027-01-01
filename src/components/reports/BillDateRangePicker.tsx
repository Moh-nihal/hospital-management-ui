import { useState, useEffect, useCallback } from 'react';
import { format, parse, startOfDay, endOfDay, subDays, isValid } from 'date-fns';
import { Calendar as CalendarIcon } from 'lucide-react';
import type { DateRange } from 'react-day-picker';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { cn } from '@/lib/utils';

const DATE_STORAGE = 'yyyy-MM-dd';
const DATE_DISPLAY = 'dd-MM-yyyy';

type PresetId = 'today' | 'yesterday' | 'last7' | 'last30' | 'custom';

const PRESET_ROWS: { id: PresetId; label: string }[] = [
  { id: 'today', label: 'Today' },
  { id: 'yesterday', label: 'Yesterday' },
  { id: 'last7', label: 'Last 7 Days' },
  { id: 'last30', label: 'Last 30 Days' },
  { id: 'custom', label: 'Custom Range' },
];

function parseIsoToDate(s: string): Date | undefined {
  const t = s.trim();
  if (!t) return undefined;
  const d = parse(t, DATE_STORAGE, new Date());
  return isValid(d) ? d : undefined;
}

function rangeForPreset(preset: PresetId): DateRange {
  const now = new Date();
  const today = startOfDay(now);
  switch (preset) {
    case 'today':
      return { from: today, to: endOfDay(now) };
    case 'yesterday': {
      const d = startOfDay(subDays(today, 1));
      return { from: d, to: endOfDay(d) };
    }
    case 'last7':
      return { from: subDays(today, 6), to: endOfDay(now) };
    case 'last30':
      return { from: subDays(today, 29), to: endOfDay(now) };
    case 'custom': {
      const t = startOfDay(now);
      return { from: t, to: endOfDay(now) };
    }
    default:
      return { from: subDays(today, 29), to: endOfDay(now) };
  }
}

function rangeToIso(r: DateRange | undefined): { from: string; to: string } {
  if (!r?.from || !r.to) {
    return { from: '', to: '' };
  }
  return {
    from: format(r.from, DATE_STORAGE),
    to: format(r.to, DATE_STORAGE),
  };
}

function displayRange(from: string, to: string): string {
  if (!from.trim() || !to.trim()) {
    return '';
  }
  const a = parseIsoToDate(from);
  const b = parseIsoToDate(to);
  if (!a || !b) {
    return '';
  }
  return `${format(a, DATE_DISPLAY)} - ${format(b, DATE_DISPLAY)}`;
}

type BillDateRangePickerProps = {
  from: string;
  to: string;
  onChange: (value: { from: string; to: string }) => void;
  className?: string;
  /** Left column label (default: Bill Date). */
  fieldLabel?: string;
  /** Placeholder when no range selected (default: Bill Date). */
  emptyPlaceholder?: string;
};

const BillDateRangePicker = ({
  from,
  to,
  onChange,
  className,
  fieldLabel = 'Bill Date',
  emptyPlaceholder,
}: BillDateRangePickerProps) => {
  const placeholder = emptyPlaceholder ?? fieldLabel;
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<DateRange | undefined>(undefined);
  const [inputFrom, setInputFrom] = useState('');
  const [inputTo, setInputTo] = useState('');
  const [activePreset, setActivePreset] = useState<PresetId | null>(null);

  const syncInputsFromRange = useCallback((r: DateRange | undefined) => {
    if (r?.from) {
      setInputFrom(format(r.from, DATE_DISPLAY));
    } else {
      setInputFrom('');
    }
    if (r?.to) {
      setInputTo(format(r.to, DATE_DISPLAY));
    } else {
      setInputTo('');
    }
  }, []);

  useEffect(() => {
    if (!open) {
      return;
    }
    if (from.trim() && to.trim()) {
      const a = parseIsoToDate(from);
      const b = parseIsoToDate(to);
      if (a && b) {
        const r = { from: a, to: b };
        setDraft(r);
        setActivePreset('custom');
        syncInputsFromRange(r);
        return;
      }
    }
    setDraft(undefined);
    setInputFrom('');
    setInputTo('');
    setActivePreset(null);
  }, [open, from, to, syncInputsFromRange]);

  const applyDraft = useCallback(() => {
    onChange(rangeToIso(draft));
    setOpen(false);
  }, [draft, onChange]);

  const resetDraft = useCallback(() => {
    setDraft(undefined);
    setActivePreset(null);
    syncInputsFromRange(undefined);
    onChange({ from: '', to: '' });
  }, [onChange, syncInputsFromRange]);

  const onPreset = (id: PresetId) => {
    if (id === 'custom') {
      setActivePreset('custom');
      if (!draft?.from) {
        const r = rangeForPreset('last30');
        setDraft(r);
        syncInputsFromRange(r);
      } else {
        syncInputsFromRange(draft);
      }
      return;
    }
    setActivePreset(id);
    const r = rangeForPreset(id);
    setDraft(r);
    syncInputsFromRange(r);
  };

  const tryApplyManual = (aStr: string, bStr: string) => {
    if (!aStr.trim() || !bStr.trim()) {
      return;
    }
    const a = parse(aStr.trim(), DATE_DISPLAY, new Date());
    const b = parse(bStr.trim(), DATE_DISPLAY, new Date());
    if (isValid(a) && isValid(b)) {
      const start = startOfDay(a);
      const endD = endOfDay(b);
      if (start <= endD) {
        setDraft({ from: start, to: endD });
        setActivePreset('custom');
      }
    }
  };

  return (
    <div className={cn('grid grid-cols-[minmax(140px,32%)_1fr] items-center gap-3 py-3', className)}>
      <span className="text-sm font-medium text-foreground">{fieldLabel}</span>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            className={cn(
              'flex h-9 w-full min-w-0 items-center border-0 border-b border-border bg-transparent pl-0 pr-1 text-left text-sm',
              'outline-none ring-0 focus-visible:ring-0',
              !displayRange(from, to) && 'text-muted-foreground',
            )}
          >
            <CalendarIcon className="mr-2 h-4 w-4 shrink-0 text-muted-foreground" />
            <span className="min-w-0 flex-1 truncate">
              {displayRange(from, to) || placeholder}
            </span>
          </button>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          className="z-[80] w-auto max-w-[min(96vw,52rem)] border border-border p-0 shadow-lg"
        >
          <div className="flex max-w-[100vw] flex-col sm:flex-row">
            <div className="flex w-full shrink-0 flex-col border-border sm:w-[11.5rem] sm:border-r">
              <div className="p-1">
                {PRESET_ROWS.map(({ id, label }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onPreset(id)}
                    className={cn(
                      'w-full rounded-md px-3 py-2 text-left text-sm transition-colors',
                      activePreset === id
                        ? 'bg-primary text-primary-foreground'
                        : 'text-foreground hover:bg-muted',
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="mt-auto flex flex-col gap-2 border-t border-border p-3">
                <Button type="button" className="w-full" onClick={applyDraft}>
                  Apply
                </Button>
                <Button type="button" variant="outline" className="w-full" onClick={resetDraft}>
                  Reset
                </Button>
              </div>
            </div>

            <div className="min-w-0 border-t border-border p-3 sm:min-w-[28rem] sm:border-t-0">
              <div className="mb-3 flex flex-wrap items-center justify-center gap-2">
                <Input
                  className="h-9 w-[8.2rem] text-center text-sm"
                  placeholder="dd-mm-yyyy"
                  value={inputFrom}
                  onChange={(e) => {
                    const v = e.target.value;
                    setInputFrom(v);
                    tryApplyManual(v, inputTo);
                  }}
                />
                <span className="text-muted-foreground">—</span>
                <Input
                  className="h-9 w-[8.2rem] text-center text-sm"
                  placeholder="dd-mm-yyyy"
                  value={inputTo}
                  onChange={(e) => {
                    const v = e.target.value;
                    setInputTo(v);
                    tryApplyManual(inputFrom, v);
                  }}
                />
              </div>
              <div className="w-full min-w-0">
                <Calendar
                  mode="range"
                  numberOfMonths={2}
                  selected={draft}
                  onSelect={(r) => {
                    setDraft(r);
                    setActivePreset('custom');
                    if (r?.from) {
                      setInputFrom(format(r.from, DATE_DISPLAY));
                    } else {
                      setInputFrom('');
                    }
                    if (r?.to) {
                      setInputTo(format(r.to, DATE_DISPLAY));
                    } else {
                      setInputTo('');
                    }
                  }}
                  defaultMonth={draft?.from ?? new Date()}
                  className="!p-0"
                />
              </div>
            </div>
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
};

export default BillDateRangePicker;
