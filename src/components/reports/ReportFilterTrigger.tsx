import { Filter } from 'lucide-react';
import { cn } from '@/lib/utils';

type ReportFilterTriggerProps = {
  /** Applied filters currently in effect (badges when &gt; 0). */
  appliedFilterCount: number;
  className?: string;
};

/**
 * Label + filter icon with optional numeric badge (top-right of icon), for report advanced-filter triggers.
 */
export function ReportFilterTrigger({ appliedFilterCount, className }: ReportFilterTriggerProps) {
  const raw = Math.max(0, appliedFilterCount);
  const show = raw > 0;
  const label = raw > 99 ? '99+' : String(raw);

  return (
    <span className={cn('inline-flex items-center gap-2', className)}>
      <span className="relative inline-flex shrink-0">
        <Filter className="h-4 w-4 opacity-90" aria-hidden />
        {show ? (
          <span
            className="absolute -right-2 -top-2 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-fuchsia-600 px-1 text-[10px] font-semibold leading-none text-white shadow-sm ring-2 ring-[hsl(222_47%_16%)]"
            aria-label={`${raw} filter${raw === 1 ? '' : 's'} applied`}
          >
            {label}
          </span>
        ) : null}
      </span>
      <span className="text-sm font-medium">Filter</span>
    </span>
  );
}

export default ReportFilterTrigger;
