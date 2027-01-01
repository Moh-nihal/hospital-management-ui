/** Session flag so Payment Overview can silently re-fetch after Create Bill saves. */

export function paymentSummaryRefreshStorageKey(dealId: string): string {
  return `paymentSummaryNeedsRefresh:${dealId.trim()}`;
}

export function markPaymentSummaryNeedsRefresh(
  dealId: string,
  workOrderGdid?: string | null,
): void {
  const id = dealId?.trim();
  if (!id) return;
  try {
    sessionStorage.setItem(
      paymentSummaryRefreshStorageKey(id),
      JSON.stringify({
        workOrderGdid: (workOrderGdid ?? '').trim(),
        at: Date.now(),
      }),
    );
  } catch {
    /* ignore quota / private mode */
  }
}

export function readPaymentSummaryNeedsRefresh(
  dealId: string,
): { workOrderGdid: string } | null {
  const id = dealId?.trim();
  if (!id) return null;
  try {
    const raw = sessionStorage.getItem(paymentSummaryRefreshStorageKey(id));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { workOrderGdid?: string; at?: number };
    if (parsed?.at != null && Date.now() - parsed.at > 10 * 60 * 1000) {
      sessionStorage.removeItem(paymentSummaryRefreshStorageKey(id));
      return null;
    }
    return { workOrderGdid: String(parsed?.workOrderGdid ?? '').trim() };
  } catch {
    return null;
  }
}

export function clearPaymentSummaryNeedsRefresh(dealId: string): void {
  const id = dealId?.trim();
  if (!id) return;
  try {
    sessionStorage.removeItem(paymentSummaryRefreshStorageKey(id));
  } catch {
    /* ignore */
  }
}

/** True if any bill row references the work order id. */
export function billListIncludesWorkOrder(bills: unknown[], workOrderId: string): boolean {
  const wo = workOrderId?.trim().toLowerCase();
  if (!wo || !Array.isArray(bills)) return false;
  for (const row of bills) {
    if (!row || typeof row !== 'object') continue;
    const b = row as Record<string, unknown>;
    const candidates = [
      b.ReferenceID,
      b.referenceID,
      b.WorkOrder_GDID,
      b.workOrder_GDID,
      b.WorkOrderGDID,
      b.workOrderGDID,
      b.rowID,
      b.RowID,
    ]
      .filter((x) => x != null && String(x).trim() !== '')
      .map((x) => String(x).trim().toLowerCase());
    if (candidates.includes(wo)) return true;
  }
  return false;
}
