import { postToWorkflow } from '@/lib/api';
import { INDENT_ACTIONS_WORKFLOW_ID } from '@/config';
import type { ServiceIndent, IndentHeader, IndentItem } from '@/types/indent';

const GET_INDENTS_ACTION = 'getIndents';
const GET_INDENT_DETAILS_ACTION = 'getIndentDetails';

export function parseIndentsFromGetIndentsResponse(data: unknown): ServiceIndent[] {
  if (!Array.isArray(data) || data.length === 0) return [];
  const first = data[0] as Record<string, unknown>;
  const indents = first.Indents ?? first.indents;
  if (typeof indents === 'string' && indents.trim()) {
    try {
      const parsed = JSON.parse(indents) as unknown;
      if (!Array.isArray(parsed)) return [];
      return (parsed as ServiceIndent[]).map((r, i) => ({
        ...r,
        rowID: r?.rowID || `indent-${r?.IndentID ?? i}-${i}`,
      })).filter((r) => r.IndentID != null);
    } catch {
      return [];
    }
  }
  if (Array.isArray(indents)) {
    return (indents as ServiceIndent[]).map((r, i) => ({
      ...r,
      rowID: r?.rowID || `indent-${r?.IndentID ?? i}-${i}`,
    })).filter((r) => r.IndentID != null);
  }
  return [];
}

export function fetchIndentsForDeal(
  dealID: string,
  signal?: AbortSignal,
) {
  return postToWorkflow<unknown[]>(INDENT_ACTIONS_WORKFLOW_ID, {
    action: GET_INDENTS_ACTION,
    dealID,
  }, signal);
}

function normalizeItemDates(item: IndentItem): IndentItem {
  const s = String(item.ServiceDate ?? '')
    .replace(/\\/g, '/')
    .trim();
  return { ...item, ServiceDate: s || undefined };
}

/**
 * Parse `getIndentDetails` array response: `IndentHeader` and `IndentItems` are JSON strings.
 */
export function parseGetIndentDetailsResponse(data: unknown): {
  header: IndentHeader | null;
  items: IndentItem[];
} {
  if (!Array.isArray(data) || !data[0]) {
    return { header: null, items: [] };
  }
  const first = data[0] as Record<string, unknown>;
  let header: IndentHeader | null = null;
  const rawH = first.IndentHeader ?? first.indentHeader;
  if (typeof rawH === 'string' && rawH.trim()) {
    try {
      const arr = JSON.parse(rawH) as unknown;
      if (Array.isArray(arr) && arr[0] && typeof arr[0] === 'object' && arr[0] !== null) {
        header = arr[0] as IndentHeader;
      }
    } catch {
      return { header: null, items: [] };
    }
  }

  const items: IndentItem[] = [];
  const rawI = first.IndentItems ?? first.indentItems;
  if (typeof rawI === 'string' && rawI.trim()) {
    try {
      const arr = JSON.parse(rawI) as unknown;
      if (Array.isArray(arr)) {
        for (const row of arr) {
          if (row && typeof row === 'object') {
            items.push(normalizeItemDates({ ...(row as IndentItem) }));
          }
        }
      }
    } catch {
      /* */
    }
  } else if (Array.isArray(rawI)) {
    for (const row of rawI) {
      if (row && typeof row === 'object') {
        items.push(normalizeItemDates({ ...(row as IndentItem) }));
      }
    }
  }

  return { header, items };
}

export function fetchIndentDetails(indentID: number, signal?: AbortSignal) {
  return postToWorkflow<unknown[]>(
    INDENT_ACTIONS_WORKFLOW_ID,
    {
      action: GET_INDENT_DETAILS_ACTION,
      IndentID: indentID,
    },
    signal
  );
}

