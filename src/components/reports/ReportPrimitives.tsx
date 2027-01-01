import type { ComponentType, ReactNode } from 'react';
import { ArrowUpDown, Loader2 } from 'lucide-react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { TableCell, TableHead, TableRow } from '@/components/ui/table';
import { ReportPagination } from '@/components/table/ReportPagination';
import { cn } from '@/lib/utils';
import { REPORT_PAGE_SIZES, REPORT_TH, type ReportPageSize } from '@/components/reports/reportStyles';

/** The only colour set summary cards may use; one definition per tone for all reports. */
const SUMMARY_TONES = {
  emerald: {
    card: 'border-emerald-200/90 bg-emerald-50/90 dark:border-emerald-900/40 dark:bg-emerald-950/25',
    icon: 'text-emerald-600 dark:text-emerald-400',
  },
  sky: {
    card: 'border-sky-200/90 bg-sky-50/90 dark:border-sky-900/40 dark:bg-sky-950/25',
    icon: 'text-sky-600 dark:text-sky-400',
  },
  blue: {
    card: 'border-blue-200/90 bg-blue-50/90 dark:border-blue-900/40 dark:bg-blue-950/25',
    icon: 'text-blue-600 dark:text-blue-400',
  },
  indigo: {
    card: 'border-indigo-200/90 bg-indigo-50/90 dark:border-indigo-900/40 dark:bg-indigo-950/25',
    icon: 'text-indigo-600 dark:text-indigo-400',
  },
  violet: {
    card: 'border-violet-200/90 bg-violet-50/90 dark:border-violet-900/40 dark:bg-violet-950/25',
    icon: 'text-violet-600 dark:text-violet-400',
  },
  amber: {
    card: 'border-amber-200/90 bg-amber-50/90 dark:border-amber-900/40 dark:bg-amber-950/25',
    icon: 'text-amber-600 dark:text-amber-400',
  },
  orange: {
    card: 'border-orange-200/90 bg-orange-50/90 dark:border-orange-900/40 dark:bg-orange-950/25',
    icon: 'text-orange-600 dark:text-orange-400',
  },
  rose: {
    card: 'border-rose-200/90 bg-rose-50/90 dark:border-rose-900/40 dark:bg-rose-950/25',
    icon: 'text-rose-600 dark:text-rose-400',
  },
  teal: {
    card: 'border-teal-200/90 bg-teal-50/90 dark:border-teal-900/40 dark:bg-teal-950/25',
    icon: 'text-teal-600 dark:text-teal-400',
  },
  slate: {
    card: 'border-slate-200/90 bg-slate-50/90 dark:border-slate-800/60 dark:bg-slate-900/40',
    icon: 'text-slate-600 dark:text-slate-300',
  },
} as const;

export type ReportSummaryTone = keyof typeof SUMMARY_TONES;

const SUMMARY_GRID_COLUMNS = {
  3: 'grid-cols-1 sm:grid-cols-3',
  4: 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4',
  5: 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-5',
  8: 'grid-cols-2 sm:grid-cols-4 2xl:grid-cols-8',
} as const;

/** Row of summary cards. With `loading`, renders one placeholder per column instead of `children`. */
export function ReportSummaryGrid({
  columns,
  loading = false,
  children,
}: {
  columns: keyof typeof SUMMARY_GRID_COLUMNS;
  loading?: boolean;
  children?: ReactNode;
}) {
  return (
    <div className={cn('grid gap-2.5', SUMMARY_GRID_COLUMNS[columns])}>
      {loading
        ? Array.from({ length: columns }, (_, i) => (
            <div key={i} className="h-[50px] animate-pulse rounded-lg bg-muted sm:h-[54px]" />
          ))
        : children}
    </div>
  );
}

export function ReportSummaryCard({
  label,
  value,
  icon: Icon,
  tone,
}: {
  label: string;
  value: string | number;
  icon: ComponentType<{ className?: string; strokeWidth?: string | number }>;
  tone: ReportSummaryTone;
}) {
  const text = String(value);
  return (
    <div
      className={cn(
        'flex min-w-0 items-center justify-between gap-2 rounded-lg border px-3 py-1.5',
        SUMMARY_TONES[tone].card,
      )}
    >
      <div className="min-w-0">
        <p className="truncate text-[11px] font-medium leading-tight text-muted-foreground" title={label}>
          {label}
        </p>
        <p className="mt-0.5 truncate text-sm font-semibold tabular-nums text-foreground sm:text-base" title={text}>
          {text}
        </p>
      </div>
      <Icon className={cn('h-4 w-4 shrink-0 opacity-90', SUMMARY_TONES[tone].icon)} strokeWidth={1.75} />
    </div>
  );
}

/** Column header. Pass `className="text-right"` for numeric columns. */
export function ReportTh({
  children,
  className,
  sortIcon = true,
}: {
  children: ReactNode;
  className?: string;
  sortIcon?: boolean;
}) {
  return (
    <TableHead className={cn(REPORT_TH, className)}>
      {sortIcon ? (
        <span className="inline-flex items-center gap-1">
          {children}
          <ArrowUpDown className="h-3 w-3 shrink-0 opacity-60" aria-hidden />
        </span>
      ) : (
        children
      )}
    </TableHead>
  );
}

/** Table body placeholder while rows load. `compact` is for the small side-by-side summary tables. */
export function ReportTableLoadingRow({
  colSpan,
  label = 'Loading…',
  compact = false,
}: {
  colSpan: number;
  label?: string;
  compact?: boolean;
}) {
  return (
    <TableRow className="hover:bg-transparent">
      <TableCell colSpan={colSpan} className={cn('text-center', compact ? 'py-6' : 'py-12')}>
        <div className="flex flex-col items-center justify-center gap-2">
          <Loader2 className={cn('animate-spin text-primary', compact ? 'h-4 w-4' : 'h-5 w-5')} aria-hidden />
          <p className={cn('text-muted-foreground', compact ? 'text-xs' : 'text-sm')}>{label}</p>
        </div>
      </TableCell>
    </TableRow>
  );
}

/** Table body message when there are no rows. */
export function ReportTableEmptyRow({
  colSpan,
  children,
  compact = false,
}: {
  colSpan: number;
  children: ReactNode;
  compact?: boolean;
}) {
  return (
    <TableRow className="hover:bg-transparent">
      <TableCell
        colSpan={colSpan}
        className={cn('text-center text-muted-foreground', compact ? 'py-6 text-xs' : 'py-12 text-sm')}
      >
        {children}
      </TableCell>
    </TableRow>
  );
}

/** Footer under a report table. Omit the page-size or paging props to hide that control. */
export function ReportPaginationFooter({
  from,
  to,
  currentPage,
  totalPages,
  onPageChange,
  pageSize,
  onPageSizeChange,
}: {
  from: number;
  to: number;
  currentPage?: number;
  totalPages?: number;
  onPageChange?: (page: number) => void;
  pageSize?: ReportPageSize;
  onPageSizeChange?: (size: ReportPageSize) => void;
}) {
  const showPageSize = pageSize != null && onPageSizeChange != null;
  const showPaging = currentPage != null && totalPages != null && onPageChange != null;
  return (
    <div className="flex min-h-[32px] shrink-0 flex-col items-stretch justify-between gap-1.5 border-t border-border bg-card px-3 py-1 sm:min-h-[36px] sm:flex-row sm:items-center">
      <p className="text-xs text-muted-foreground">
        Showing {from} to {to}
      </p>
      {(showPageSize || showPaging) && (
        <div className="flex flex-wrap items-center gap-1.5 sm:justify-end">
          {showPageSize && (
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span>Rows / page</span>
              <Select value={String(pageSize)} onValueChange={(v) => onPageSizeChange(Number(v) as ReportPageSize)}>
                <SelectTrigger className="h-6 w-[64px] px-2 py-0 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {REPORT_PAGE_SIZES.map((n) => (
                    <SelectItem key={n} value={String(n)}>
                      {n}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          {showPaging && (
            <ReportPagination currentPage={currentPage} totalPages={totalPages} onPageChange={onPageChange} size="sm" />
          )}
        </div>
      )}
    </div>
  );
}
