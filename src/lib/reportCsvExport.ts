export const REPORT_EXPORT_PAGE_SIZE = 200;

export function escapeCsvCell(value: unknown): string {
  return `"${String(value ?? '').replace(/"/g, '""')}"`;
}

export function downloadCsvFile(filename: string, header: string[], rowValues: unknown[][]): void {
  const lines = rowValues.map((row) => row.map(escapeCsvCell).join(','));
  const blob = new Blob([`\uFEFF${[header.join(','), ...lines].join('\n')}`], {
    type: 'text/csv;charset=utf-8',
  });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

export type PaginatedPageResult<T> = {
  rows: T[];
  totalCount: number;
  error?: string;
};

/** Wraps page fetchers that throw on failure so pagination can stop with an error message. */
export function wrapThrowingPageFetch<T>(
  fetchPage: (
    page: number,
    pageSize: number,
    signal?: AbortSignal,
  ) => Promise<{ rows: T[]; totalCount: number }>,
): (
  page: number,
  pageSize: number,
  signal?: AbortSignal,
) => Promise<PaginatedPageResult<T>> {
  return async (page, pageSize, signal) => {
    try {
      const result = await fetchPage(page, pageSize, signal);
      return result;
    } catch (e) {
      if ((e as Error).name === 'AbortError') throw e;
      return {
        rows: [],
        totalCount: 0,
        error: e instanceof Error ? e.message : 'Export failed',
      };
    }
  };
}

/**
 * Loads all rows for export by paginating through the report list API.
 */
export async function fetchAllPaginatedReportRows<T>(
  fetchPage: (
    page: number,
    pageSize: number,
    signal?: AbortSignal,
  ) => Promise<PaginatedPageResult<T>>,
  signal?: AbortSignal,
  pageSize = REPORT_EXPORT_PAGE_SIZE,
): Promise<{ rows: T[]; error?: string }> {
  const allRows: T[] = [];
  let page = 1;
  let totalCount = 0;

  while (true) {
    if (signal?.aborted) {
      return { rows: allRows, error: 'Request cancelled' };
    }

    const batch = await fetchPage(page, pageSize, signal);

    if (batch.error) {
      return { rows: allRows, error: batch.error };
    }

    if (page === 1) {
      totalCount = batch.totalCount;
    }

    if (batch.rows.length === 0) {
      break;
    }

    allRows.push(...batch.rows);

    if (allRows.length >= totalCount || batch.rows.length < pageSize) {
      break;
    }

    page += 1;
  }

  return { rows: allRows };
}
