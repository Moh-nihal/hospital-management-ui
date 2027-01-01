/* eslint-disable @typescript-eslint/no-explicit-any */

export function normalizeWorkflowRows(data: unknown): any[] {
  if (data == null) return [];
  if (Array.isArray(data)) return data;
  return [data];
}

export function isFilePreviewRow(row: any): row is { action: string; url: string; fileid?: string } {
  return (
    row &&
    typeof row === 'object' &&
    String(row.action || '').toLowerCase() === 'file-preview' &&
    typeof row.url === 'string' &&
    row.url.trim().length > 0
  );
}

/** e.g. [{ jsCodes: [], workflow_log_id: … }] — no consolidated bill */
export function isNoConsolidatedBillRows(rows: any[]): boolean {
  if (rows.length !== 1) return false;
  const row = rows[0];
  if (!row || typeof row !== 'object') return false;
  if (isFilePreviewRow(row)) return false;
  const keys = Object.keys(row);
  if (keys.length === 0) return true;
  return keys.every((k) => ['jsCodes', 'workflow_log_id', 'Actions'].includes(k));
}

export type WorkflowFilePreview = { url: string; fileid?: string };

export function extractFilePreviewFromWorkflowData(data: unknown): WorkflowFilePreview | null {
  const rows = normalizeWorkflowRows(data);
  const previewRow = rows.find(isFilePreviewRow);
  if (!previewRow) return null;
  return { url: previewRow.url.trim(), fileid: previewRow.fileid };
}
