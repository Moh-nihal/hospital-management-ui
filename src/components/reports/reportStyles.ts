/**
 * Shared look for every page under the Reports menu (Inventory, Opening Stock Entry, Purchase,
 * Purchase Return, Sales, Sales Return, Payment). Font sizes, colours, borders and spacing for
 * those pages live here so they cannot drift apart per page.
 */

export const REPORT_PAGE_SIZES = [10, 20, 50, 100] as const;
export type ReportPageSize = (typeof REPORT_PAGE_SIZES)[number];

/** Page shell directly under MainLayout. */
export const REPORT_PAGE = 'flex h-full min-h-0 w-full flex-1 flex-col bg-background';
/** Content area below the tab bar. */
export const REPORT_BODY = 'flex min-h-0 flex-1 flex-col space-y-2 overflow-hidden bg-background p-3 sm:p-4';

/** Section / table titles. */
export const REPORT_TITLE = 'text-xs font-semibold text-foreground';
/** Secondary line next to a title (e.g. "Last refreshed on …"). */
export const REPORT_CAPTION = 'text-[11px] text-muted-foreground';
/** Wrapper for a title + summary cards block above the table. */
export const REPORT_SUMMARY_SECTION = 'shrink-0 space-y-2';

/** Bordered card that holds toolbar + table + pagination footer. */
export const REPORT_TABLE_CARD = 'flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-border bg-card';
export const REPORT_TABLE_TOOLBAR =
  'flex shrink-0 items-center justify-between gap-3 border-b border-border bg-card px-3 py-1';
export const REPORT_TABLE_ACTIONS = 'flex shrink-0 items-center gap-2';
/** `containerClassName` for the scrolling <Table>. */
export const REPORT_TABLE_SCROLL = 'min-h-0 flex-1 overflow-auto';

export const REPORT_THEAD =
  'sticky top-0 z-10 bg-table-header shadow-[0_1px_0_hsl(var(--border))] [&_th]:bg-table-header';
export const REPORT_THEAD_ROW = 'bg-table-header hover:bg-table-header';
export const REPORT_TH = 'table-header-cell whitespace-nowrap px-2 py-1.5 text-left text-xs font-semibold sm:px-2.5';

export const REPORT_ROW = 'hover:bg-muted/40';
/** Highlighted total row inside a table body (e.g. "Grand Total"). */
export const REPORT_TOTAL_ROW = 'bg-muted/50 font-medium hover:bg-muted/50';
/** Text cell. */
export const REPORT_TC = 'whitespace-nowrap px-2 py-1 text-xs sm:px-2.5';
/** Numeric cell. */
export const REPORT_TCR = `${REPORT_TC} text-right tabular-nums`;
/** Date / time cell. */
export const REPORT_TC_MUTED = 'whitespace-nowrap px-2 py-1 text-[11px] text-muted-foreground sm:px-2.5';
/** Cell holding a single row action icon (e.g. invoice). */
export const REPORT_TC_ACTION = 'w-12 px-1 py-1 text-center sm:px-1.5';
export const REPORT_ROW_ACTION =
  'inline-flex h-6 w-6 items-center justify-center rounded text-destructive transition-colors hover:bg-muted disabled:cursor-wait disabled:opacity-60';

/** Colour for a payment-status cell: settled is green, anything still outstanding is amber. */
export function reportPaymentStatusClass(status: string | null | undefined): string {
  const s = status?.trim().toLowerCase() ?? '';
  if (!s) return '';
  return ['paid', 'paid fully', 'paid full'].includes(s)
    ? 'font-semibold text-emerald-600 dark:text-emerald-400'
    : 'font-semibold text-amber-600 dark:text-amber-400';
}

/** Inline note chips shown beside a section title. */
const REPORT_NOTE = 'inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium [&_svg]:h-3 [&_svg]:w-3 [&_svg]:shrink-0';
export const REPORT_NOTE_WARNING = `${REPORT_NOTE} border-amber-300/80 bg-amber-50 text-amber-800 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200 [&_svg]:text-amber-600 dark:[&_svg]:text-amber-400`;
export const REPORT_NOTE_INFO = `${REPORT_NOTE} border-sky-300/80 bg-sky-50 text-sky-800 dark:border-sky-700/60 dark:bg-sky-950/40 dark:text-sky-200 [&_svg]:text-sky-600 dark:[&_svg]:text-sky-400`;
