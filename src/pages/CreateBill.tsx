import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ChevronRight,
  ClipboardList,
  CreditCard,
  Eye,
  Loader2,
  PackageSearch,
  Phone,
  Plus,
  Receipt,
  Trash2,
  User,
} from 'lucide-react';
import { toast } from 'sonner';
import { AddBillItemsModal } from '@/components/billing/AddBillItemsModal';
import { PaymentDetailsDialog } from '@/components/payment/PaymentDetailsDialog';
import MainLayout from '@/components/layout/MainLayout';
import { Button } from '@/components/ui/button';
import SearchInput from '@/components/table/SearchInput';
import { formatPatientAgeFromRecord } from '@/lib/patientAge';
import { postToWorkflow } from '@/lib/api';
import { applyPaymentWorkflowBillResponseToWindow, postPaymentWorkflow } from '@/lib/paymentWorkflow';
import {
  deleteWorkOrderItem,
  editDiscount,
  editGlobalDiscount,
  editPrice,
  editQuantity,
  editServiceDate,
  getWorkOrderData,
  type SaveWorkOrderAssignedTest,
  type WorkOrderDetailsParsed,
  type WorkOrderItemApiRow,
} from '@/lib/workOrderWorkflow';
import { cn } from '@/lib/utils';
import { markPaymentSummaryNeedsRefresh } from '@/lib/paymentSummaryRefresh';
import IndentDetailsDialog from '@/components/appointments/IndentDetailsDialog';
import { DeleteConfirmationDialog } from '@/components/camp/DeleteConfirmationDialog';
import {
  fetchIndentsForDeal,
  fetchIndentDetails,
  parseIndentsFromGetIndentsResponse,
  parseGetIndentDetailsResponse,
} from '@/lib/indentWorkflow';


const formatInr = (n: number) =>
  `₹ ${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

type WorkOrderTableRow = {
  rowID: string;
  /** Product / group id (Item_GDID) for save payload `id`. */
  itemGdid: string;
  itemCode: string;
  /** Existing line instance id (WorkOrderItem_GDID from getWorkOrderData); null for lines not yet persisted. */
  workOrderItemGdid: string | null;
  itemName: string;
  requestedOn: string;
  itemDescription: string;
  quantity: string;
  itemPrice: string;
  discount: string;
  discountAmount: string;
  itemAmount: string;
  totalAmount: string;
  /** From getWorkOrderData `Type` (e.g. group). */
  itemKind?: string;
  /** From getWorkOrderData `ItemType` (e.g. Service). */
  itemType?: string;
  /** From getWorkOrderData `Category` (e.g. Consultation). */
  category?: string;
  /** Tracks whether the user last edited the percentage or the amount */
  lastDiscountEditSource?: 'percentage' | 'amount';
};

/** Strict MM/DD/YYYY with real calendar check. */
function isValidRequestedOnMmDdYyyy(s: string): boolean {
  const m = /^(0[1-9]|1[0-2])\/(0[1-9]|[12][0-9]|3[01])\/(\d{4})$/.exec(s.trim());
  if (!m) return false;
  const mm = parseInt(m[1], 10);
  const dd = parseInt(m[2], 10);
  const yyyy = parseInt(m[3], 10);
  const d = new Date(yyyy, mm - 1, dd);
  return d.getFullYear() === yyyy && d.getMonth() === mm - 1 && d.getDate() === dd;
}

/** Strict DD/MM/YYYY with real calendar check. */
function isValidRequestedOnDdMmYyyy(s: string): boolean {
  const m = /^(0[1-9]|[12][0-9]|3[01])\/(0[1-9]|1[0-2])\/(\d{4})$/.exec(s.trim());
  if (!m) return false;
  const dd = parseInt(m[1], 10);
  const mm = parseInt(m[2], 10);
  const yyyy = parseInt(m[3], 10);
  const d = new Date(yyyy, mm - 1, dd);
  return d.getFullYear() === yyyy && d.getMonth() === mm - 1 && d.getDate() === dd;
}

/** Accept either MM/DD/YYYY or DD/MM/YYYY. */
function isValidServiceDate(s: string): boolean {
  return isValidRequestedOnMmDdYyyy(s) || isValidRequestedOnDdMmYyyy(s);
}

/** Check if the date is in the future. */
function isFutureServiceDate(s: string): boolean {
  let dd, mm, yyyy;
  let m = /^(0[1-9]|[12][0-9]|3[01])\/(0[1-9]|1[0-2])\/(\d{4})$/.exec(s.trim());
  if (m) {
    dd = parseInt(m[1], 10);
    mm = parseInt(m[2], 10);
    yyyy = parseInt(m[3], 10);
  } else {
    m = /^(0[1-9]|1[0-2])\/(0[1-9]|[12][0-9]|3[01])\/(\d{4})$/.exec(s.trim());
    if (m) {
      mm = parseInt(m[1], 10);
      dd = parseInt(m[2], 10);
      yyyy = parseInt(m[3], 10);
    } else {
      return false;
    }
  }
  const dateToCheck = new Date(yyyy, mm - 1, dd);
  
  const endOfToday = new Date();
  endOfToday.setHours(23, 59, 59, 999);
  
  return dateToCheck > endOfToday;
}

/** Only digits and `/`, max length for MM/DD/YYYY. */
function sanitizeServiceDateInput(raw: string): string {
  const s = raw.replace(/[^\d/]/g, '');
  return s.length > 10 ? s.slice(0, 10) : s;
}

/** Digits and at most one decimal point; no sign. */
function sanitizeQuantityInput(raw: string): string {
  let s = raw.replace(/[^\d.]/g, '');
  const firstDot = s.indexOf('.');
  if (firstDot !== -1) {
    s = s.slice(0, firstDot + 1) + s.slice(firstDot + 1).replace(/\./g, '');
  }
  return s;
}

/** Positive finite number; normalized string for API (e.g. "2", "1.5"). */
function parseQuantityForApi(raw: string): string | null {
  const t = raw.trim();
  if (t === '' || t === '.') return null;
  const n = parseFloat(t);
  if (!Number.isFinite(n) || n <= 0) return null;
  if (Number.isInteger(n)) return String(n);
  return String(n);
}

function quantitiesUnchanged(a: string, b: string): boolean {
  const pa = parseQuantityForApi(a);
  const pb = parseQuantityForApi(b);
  if (pa != null && pb != null) return pa === pb;
  return a.trim() === b.trim();
}

/** Non-negative finite; normalized string for API (e.g. "100", "99.5"). */
function parsePriceForApi(raw: string): string | null {
  const t = raw.trim();
  if (t === '' || t === '.') return null;
  const n = parseFloat(t);
  if (!Number.isFinite(n) || n < 0) return null;
  if (Number.isInteger(n)) return String(n);
  return String(n);
}

function pricesUnchanged(a: string, b: string): boolean {
  const pa = parsePriceForApi(a);
  const pb = parsePriceForApi(b);
  if (pa != null && pb != null) return pa === pb;
  return a.trim() === b.trim();
}

/** Line discount %: 0–100; normalized string for API (e.g. "10", "5.5"). */
function parseDiscountForApi(raw: string): string | null {
  const t = raw.trim();
  if (t === '' || t === '.') return null;
  const n = parseFloat(t);
  if (!Number.isFinite(n) || n < 0 || n > 100) return null;
  if (Number.isInteger(n)) return String(n);
  return String(n);
}

function discountsUnchanged(a: string, b: string): boolean {
  const pa = parseDiscountForApi(a);
  const pb = parseDiscountForApi(b);
  if (pa != null && pb != null) return pa === pb;
  return a.trim() === b.trim();
}

/** Sync Additional discount % input from getWorkOrderData `globalDiscountPercent`. */
function formatServerGlobalDiscountPct(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '0';
  const clamped = Math.min(100, Math.max(0, n));
  if (Math.abs(clamped - Math.round(clamped)) < 1e-6) return String(Math.round(clamped));
  const s = clamped.toFixed(2).replace(/\.?0+$/, '');
  return s || '0';
}

function normalizeRequestedOnFromApi(raw: string): string {
  const t = String(raw ?? '')
    .trim()
    .replace(/\\/g, '')
    .split(/\s+/)[0] ?? '';
  if (!t) return '';
  if (isValidRequestedOnMmDdYyyy(t)) return t.trim();
  const dash = /^(\d{1,2})-(\d{1,2})-(\d{4})$/.exec(t);
  if (dash) {
    const dd = parseInt(dash[1], 10);
    const mm = parseInt(dash[2], 10);
    const y = parseInt(dash[3], 10);
    const candidate = `${String(mm).padStart(2, '0')}/${String(dd).padStart(2, '0')}/${y}`;
    if (isValidRequestedOnMmDdYyyy(candidate)) return candidate;
  }
  return String(raw ?? '')
    .trim()
    .replace(/\\/g, '');
}

function mapApiItemToTableRow(item: WorkOrderItemApiRow): WorkOrderTableRow {
  const qty = Number(item.Quantity ?? 1);
  const price = Number(item.ItemPrice ?? 0);
  const disc = Number(item.Discount ?? 0);
  let itemAmt = Number(item.ItemAmount ?? NaN);
  let tot = Number(item.TotalAmount ?? NaN);
  if (!Number.isFinite(itemAmt)) itemAmt = qty * price;
  if (!Number.isFinite(tot) || (tot === 0 && itemAmt > 0 && disc < 100)) {
    tot = itemAmt * (1 - Math.min(100, Math.max(0, disc)) / 100);
  }
  const discAmt = item.DiscountAmount != null && String(item.DiscountAmount).trim() !== ''
    ? Number(item.DiscountAmount)
    : itemAmt * (Math.min(100, Math.max(0, disc)) / 100);
  const ro = normalizeRequestedOnFromApi(String(item.RequestedOn ?? ''));
  const itemGdid =
    item.Item_GDID != null && String(item.Item_GDID).trim() !== ''
      ? String(item.Item_GDID)
      : String(item.rowID);
  const woi =
    item.WorkOrderItem_GDID != null && String(item.WorkOrderItem_GDID).trim() !== ''
      ? String(item.WorkOrderItem_GDID).trim()
      : null;
  const itemKind = item.Type != null && String(item.Type).trim() !== '' ? String(item.Type).trim() : undefined;
  const itemType =
    item.ItemType != null && String(item.ItemType).trim() !== '' ? String(item.ItemType).trim() : undefined;
  const category =
    item.Category != null && String(item.Category).trim() !== '' ? String(item.Category).trim() : undefined;
  return {
    rowID: String(item.rowID),
    itemGdid,
    itemCode: String(item.ItemCode ?? '').trim(),
    workOrderItemGdid: woi,
    itemName: String(item.ItemName ?? ''),
    requestedOn: ro,
    itemDescription: String(item.ItemDescription ?? ''),
    quantity: String(Number.isFinite(qty) ? qty : 1),
    itemPrice: Number.isFinite(price) ? Math.abs(price).toFixed(2) : '0.00',
    discount: Number.isFinite(disc) ? disc.toFixed(2) : '0.00',
    discountAmount: Number.isFinite(discAmt) ? discAmt.toFixed(2) : '0.00',
    itemAmount: itemAmt.toFixed(2),
    totalAmount: tot.toFixed(2),
    ...(itemKind ? { itemKind } : {}),
    ...(itemType ? { itemType } : {}),
    ...(category ? { category } : {}),
  };
}

function workOrderRowToAssignedTest(row: WorkOrderTableRow): SaveWorkOrderAssignedTest {
  const qty = parseFloat(row.quantity) || 0;
  const rawPrice = parseFloat(row.itemPrice) || 0;
  // Special Discount rows store the price as positive in the UI but need to send negative to backend
  const price = isSpecialDiscountRow(row) ? -Math.abs(rawPrice) : rawPrice;
  const id = row.itemGdid.trim() || row.rowID;
  const code = row.itemCode.trim();
  const itemId =
    row.workOrderItemGdid != null && row.workOrderItemGdid.trim() !== ''
      ? row.workOrderItemGdid.trim()
      : null;
  return {
    type: row.itemKind?.trim() || 'group',
    id,
    code,
    name: row.itemName,
    quantity: Number.isFinite(qty) && qty > 0 ? qty : 1,
    price,
    itemId,
    ...(row.category?.trim() ? { category: row.category.trim() } : {}),
    ...(row.itemType?.trim() ? { itemType: row.itemType.trim() } : {}),
  };
}

function recalcWorkOrderRow(row: WorkOrderTableRow): WorkOrderTableRow {
  const qty = parseFloat(row.quantity) || 0;
  const price = parseFloat(row.itemPrice) || 0;
  const discPct = Math.min(100, Math.max(0, parseFloat(row.discount) || 0));
  const itemAmt = qty * price;
  const total = itemAmt * (1 - discPct / 100);
  return {
    ...row,
    itemAmount: itemAmt.toFixed(2),
    totalAmount: total.toFixed(2),
  };
}

/** Check if a row is a Special Discount line item. */
function isSpecialDiscountRow(row: WorkOrderTableRow): boolean {
  return (
    row.itemType?.toLowerCase() === 'discount' ||
    row.itemKind?.toLowerCase() === 'discount'
  );
}

const woInputClass =
  'box-border h-9 w-full rounded-lg border border-gray-200 bg-white px-2.5 text-sm font-medium text-foreground shadow-sm transition-colors focus-visible:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/20 dark:border-input dark:bg-background dark:text-foreground';

/** Inputs fill table cells; parent uses table-fixed + min-w-0 to avoid horizontal scroll */
const woInputDate = cn(woInputClass, 'min-w-0 tabular-nums');
const woInputMoney = cn(woInputClass, 'min-w-0 text-right tabular-nums');
const woInputQtyDisc = cn(woInputClass, 'min-w-0 max-w-full text-right tabular-nums');

const billCard =
  'rounded-xl border border-gray-200/90 bg-white shadow-[0_12px_32px_rgba(15,23,42,0.06)] dark:border-border dark:bg-card dark:shadow-none';

const labelCaps = 'text-[10px] font-bold uppercase tracking-widest text-muted-foreground';

const BILL_LIST_WORKFLOW_ID = 'wf-appointmentsummarybilllist';

function parseBillListFromWorkflowData(data: unknown): any[] {
  if (!data || !Array.isArray(data) || data.length === 0) return [];
  const rawStr = (data[0] as Record<string, unknown>)?.BillList;
  if (typeof rawStr !== 'string' || !rawStr.trim()) return [];
  try {
    const parsed = JSON.parse(rawStr) as unknown;
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/** Resolve Payment_GDID for the work order row in getBillList (same shape as payment summary). */
function findPaymentGdidForWorkOrder(bills: any[], workOrderId: string): string | null {
  const wo = workOrderId.trim().toLowerCase();
  if (!wo) return null;
  for (const b of bills) {
    const candidates = [
      b.ReferenceID,
      b.referenceID,
      b.WorkOrder_GDID,
      b.workOrder_GDID,
      b.rowID,
    ]
      .filter((x) => x != null && String(x).trim() !== '')
      .map((x) => String(x).trim().toLowerCase());
    if (!candidates.includes(wo)) continue;
    const pg = b.Payment_GDID ?? b.payment_GDID;
    if (pg != null && String(pg).trim() !== '') {
      return String(pg).trim();
    }
  }
  return null;
}

async function resolvePaymentGdidFromBillList(
  dealId: string,
  workOrderId: string,
): Promise<{ paymentGdid: string | null; error?: string; isFullyPaid?: boolean; matchedBill?: any; specialDiscountTotal?: number }> {
  const { data, error } = await postToWorkflow<any>(BILL_LIST_WORKFLOW_ID, {
    action: 'getBillList',
    DealID: dealId.trim(),
  });
  if (error) {
    return {
      paymentGdid: null,
      error: typeof error === 'string' ? error : 'Could not load bills for this visit.',
    };
  }
  const bills = parseBillListFromWorkflowData(data);
  const wo = workOrderId.trim().toLowerCase();
  let matchedBill: any = null;
  for (const b of bills) {
    const candidates = [
      b.ReferenceID,
      b.referenceID,
      b.WorkOrder_GDID,
      b.workOrder_GDID,
      b.rowID,
    ]
      .filter((x) => x != null && String(x).trim() !== '')
      .map((x) => String(x).trim().toLowerCase());
    if (candidates.includes(wo)) {
      matchedBill = b;
      break;
    }
  }
  const gdid = findPaymentGdidForWorkOrder(bills, workOrderId);
  if (!gdid) {
    return { paymentGdid: null, error: 'NO_PAYMENT_ROW', matchedBill };
  }
  // Determine if payment is fully done
  let isFullyPaid = false;
  if (matchedBill) {
    const status = String(matchedBill.PaymentStatus || '').toLowerCase();
    const remaining = Number(matchedBill.RemainingBalance ?? NaN);
    isFullyPaid =
      status === 'paid full' ||
      status === 'paid' ||
      status === 'completed' ||
      (Number.isFinite(remaining) && Math.abs(remaining) < 0.005);
  }
  
  // Compute special discount total across all bills
  let specialDiscountTotal = 0;
  for (const b of bills) {
    const statusText = String(b.PaymentStatus || 'Not Paid').trim().toLowerCase();
    const isPending = !['paid full', 'paid', 'completed'].some(s => statusText === s);
    const remBal = Number(b.RemainingBalance) || 0;
    
    // Negative remaining balance on a pending bill is an overpayment / special discount
    if (isPending && remBal < -0.005) {
      specialDiscountTotal += Math.abs(remBal);
    }
  }

  return { paymentGdid: gdid, isFullyPaid, matchedBill, specialDiscountTotal };
}

const CreateBill = () => {
  const navigate = useNavigate();
  const { appointmentId } = useParams();
  const [searchParams] = useSearchParams();
  const workOrderQuery = searchParams.get('workOrder')?.trim() ?? '';

  const [patientDetails, setPatientDetails] = useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(true);
  const [itemSearch, setItemSearch] = useState('');
  const [additionalDiscountPct, setAdditionalDiscountPct] = useState('0');
  const [workOrderHeader, setWorkOrderHeader] = useState<any>(null);
  const [addItemsOpen, setAddItemsOpen] = useState(false);
  const [workOrderGdid, setWorkOrderGdid] = useState<string | null>(null);
  const [workOrderRows, setWorkOrderRows] = useState<WorkOrderTableRow[]>([]);
  const [urlWorkOrderLoading, setUrlWorkOrderLoading] = useState(false);
  const [savingServiceDateRowId, setSavingServiceDateRowId] = useState<string | null>(null);
  const [savingQuantityRowId, setSavingQuantityRowId] = useState<string | null>(null);
  const [savingPriceRowId, setSavingPriceRowId] = useState<string | null>(null);
  const [savingDiscountRowId, setSavingDiscountRowId] = useState<string | null>(null);
  const [savingGlobalDiscount, setSavingGlobalDiscount] = useState(false);
  const [deleteInProgress, setDeleteInProgress] = useState(false);
  const [paymentDialogOpen, setPaymentDialogOpen] = useState(false);
  const [paymentDialogGdid, setPaymentDialogGdid] = useState<string | null>(null);
  const [paymentDialogLoading, setPaymentDialogLoading] = useState(false);
  const [downloadBillLoading, setDownloadBillLoading] = useState(false);
  const [isPaymentFullyDone, setIsPaymentFullyDone] = useState(false);
  const [matchedBillRecord, setMatchedBillRecord] = useState<any | null>(null);
  const [dealSpecialDiscountTotal, setDealSpecialDiscountTotal] = useState(0);
  const [rowToDelete, setRowToDelete] = useState<{ rowID: string; itemName: string } | null>(null);

  // Indent details dialog states
  const [indentDetailsOpen, setIndentDetailsOpen] = useState(false);
  const [indentDetailsLoading, setIndentDetailsLoading] = useState(false);
  const [detailsHeader, setDetailsHeader] = useState<any>(null);
  const [detailsItems, setDetailsItems] = useState<any[]>([]);
  const [viewIndentLoading, setViewIndentLoading] = useState(false);
  /** Last-known service dates from server (for blur: skip API if unchanged, revert on error). */
  const requestedOnBaselineRef = useRef<Record<string, string>>({});
  const quantityBaselineRef = useRef<Record<string, string>>({});
  const priceBaselineRef = useRef<Record<string, string>>({});
  const discountBaselineRef = useRef<Record<string, string>>({});
  /** Last saved additional (global) discount % for blur compare. */
  const globalDiscountBaselineRef = useRef<string>('0');

  const additionalDiscountPctRef = useRef(additionalDiscountPct);
  additionalDiscountPctRef.current = additionalDiscountPct;

  const serviceDateTimeoutRef = useRef<Record<string, number>>({});
  const quantityTimeoutRef = useRef<Record<string, number>>({});
  const priceTimeoutRef = useRef<Record<string, number>>({});
  const discountTimeoutRef = useRef<Record<string, number>>({});
  /** Payload currently being saved per row, so the blur fired by disabling the input is ignored. */
  const discountInFlightRef = useRef<Record<string, string>>({});
  const globalDiscountTimeoutRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      Object.values(serviceDateTimeoutRef.current).forEach(window.clearTimeout);
      Object.values(quantityTimeoutRef.current).forEach(window.clearTimeout);
      Object.values(priceTimeoutRef.current).forEach(window.clearTimeout);
      Object.values(discountTimeoutRef.current).forEach(window.clearTimeout);
      if (globalDiscountTimeoutRef.current) {
        window.clearTimeout(globalDiscountTimeoutRef.current);
      }
    };
  }, []);

  const applyWorkOrderItemsToState = useCallback(
    (items: WorkOrderItemApiRow[], gdid: string, serverGlobalDiscountPct?: number, header?: any) => {
      const rows = items.map(mapApiItemToTableRow);

      // Preserve service dates: if the server returned an empty requestedOn but the
      // current in-memory row for the same rowID has a non-empty date, carry it forward.
      const prevRows = workOrderRowsRef.current;
      if (prevRows.length > 0) {
        const prevDatesByRowId = new Map(
          prevRows.filter((r) => r.requestedOn.trim() !== '').map((r) => [r.rowID, r.requestedOn]),
        );
        for (const row of rows) {
          if (row.requestedOn.trim() === '' && prevDatesByRowId.has(row.rowID)) {
            row.requestedOn = prevDatesByRowId.get(row.rowID)!;
          }
        }

        // Preserve previous row order to prevent edited items from jumping to the top
        const prevOrder = new Map(prevRows.map((r, i) => [r.rowID, i]));
        rows.sort((a, b) => {
          const idxA = prevOrder.get(a.rowID) ?? Infinity;
          const idxB = prevOrder.get(b.rowID) ?? Infinity;
          return idxA - idxB;
        });
      }

      requestedOnBaselineRef.current = Object.fromEntries(rows.map((r) => [r.rowID, r.requestedOn.trim()]));
      quantityBaselineRef.current = Object.fromEntries(rows.map((r) => [r.rowID, r.quantity.trim()]));
      priceBaselineRef.current = Object.fromEntries(rows.map((r) => [r.rowID, r.itemPrice.trim()]));
      discountBaselineRef.current = Object.fromEntries(rows.map((r) => [r.rowID, r.discount.trim()]));
      setWorkOrderGdid(gdid);
      setWorkOrderRows(rows);
      setWorkOrderHeader(header || null);
      if (serverGlobalDiscountPct !== undefined) {
        const s = formatServerGlobalDiscountPct(serverGlobalDiscountPct);
        setAdditionalDiscountPct(s);
        globalDiscountBaselineRef.current = s;
      }
    },
    [],
  );

  const workOrderRowsRef = useRef<WorkOrderTableRow[]>([]);
  workOrderRowsRef.current = workOrderRows;

  const fetchHeader = useCallback(async () => {
    if (!appointmentId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const headerResponse = await postToWorkflow<unknown>(
        'wf-appointmentsummarydetails',
        { action: 'getDealHeader', DealID: appointmentId },
      );
      if (headerResponse.data && Array.isArray(headerResponse.data) && headerResponse.data.length > 0) {
        const rawDetails = headerResponse.data[0]?.PatientDetails;
        if (rawDetails && typeof rawDetails === 'string') {
          try {
            const parsed = JSON.parse(rawDetails);
            if (Array.isArray(parsed) && parsed.length > 0) {
              setPatientDetails(parsed[0] as Record<string, unknown>);
            }
          } catch (e) {
            console.error('Error parsing PatientDetails', e);
          }
        }
      }
    } catch (err) {
      console.error('Error loading create bill header', err);
    } finally {
      setLoading(false);
    }
  }, [appointmentId]);

  useEffect(() => {
    void fetchHeader();
  }, [fetchHeader]);

  const loadIndentDetails = useCallback(async (indentId: number) => {
    setDetailsHeader(null);
    setDetailsItems([]);
    setIndentDetailsLoading(true);
    setIndentDetailsOpen(true);
    try {
      const { data, error } = await fetchIndentDetails(indentId);
      if (error) {
        toast.error(typeof error === 'string' ? error : 'Could not load indent details');
        setIndentDetailsOpen(false);
        return;
      }
      const { header: parsedHeader, items: parsedItems } = parseGetIndentDetailsResponse(data);
      if (!parsedHeader) {
        toast.error('No indent header was returned.');
        setIndentDetailsOpen(false);
        return;
      }
      setDetailsHeader(parsedHeader);
      setDetailsItems(parsedItems);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Please try again.');
      setIndentDetailsOpen(false);
    } finally {
      setIndentDetailsLoading(false);
    }
  }, []);

  const handleViewIndent = useCallback(async () => {
    if (!appointmentId) return;
    setViewIndentLoading(true);
    try {
      const { data, error } = await fetchIndentsForDeal(appointmentId);
      if (error) {
        toast.error(typeof error === 'string' ? error : 'Could not load indents');
        return;
      }
      const indents = parseIndentsFromGetIndentsResponse(data);
      if (indents.length === 0) {
        toast.error('No indents were returned for this appointment.');
        return;
      }
      await loadIndentDetails(indents[0].IndentID);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Please try again.');
    } finally {
      setViewIndentLoading(false);
    }
  }, [appointmentId, loadIndentDetails]);

  useEffect(() => {
    if (!workOrderQuery || !appointmentId) return;
    const ac = new AbortController();
    setUrlWorkOrderLoading(true);
    void getWorkOrderData(workOrderQuery, ac.signal, {
      dealId: appointmentId?.trim() || undefined,
      skipBillListDiscountFallback: true,
    })
      .then(({ items, error, globalDiscountPercent, header }) => {
        if (ac.signal.aborted) return;
        if (error) {
          toast.error(error);
          return;
        }
        if (items.length === 0) {
          toast.message('No line items found for this work order.');
        }
        applyWorkOrderItemsToState(items, workOrderQuery, globalDiscountPercent, header);
      })
      .catch(() => {
        if (!ac.signal.aborted) toast.error('Failed to load work order');
      })
      .finally(() => {
        if (!ac.signal.aborted) setUrlWorkOrderLoading(false);
      });
    return () => ac.abort();
  }, [appointmentId, workOrderQuery, applyWorkOrderItemsToState]);

  const patientName = patientDetails
    ? `${patientDetails.Title || ''} ${patientDetails.PatientName || patientDetails.Name || ''} ${patientDetails.PatientSurname || patientDetails.Surname || ''}`
        .replace(/\s+/g, ' ')
        .trim() || '—'
    : '—';

  const genderAge =
    patientDetails && (patientDetails.Gender || patientDetails.Age != null)
      ? `${patientDetails.Gender ? String(patientDetails.Gender).charAt(0).toUpperCase() + String(patientDetails.Gender).slice(1) : '—'} | ${formatPatientAgeFromRecord(
          patientDetails,
          'short',
        )}`
      : '— | —';

  const phone = patientDetails?.ContactPhoneNumber
    ? String(patientDetails.ContactPhoneNumber)
    : '—';
  const apptType = patientDetails?.AppointmentType ? String(patientDetails.AppointmentType) : '—';
  /** Visit / deal ref — same as Payment Summary “IP/OP ref” (`appointmentId`). Never use patient GDID here. */
  const consolidateBill =
    patientDetails?.ConsolidateBillNumber != null
      ? String(patientDetails.ConsolidateBillNumber).trim()
      : '';
  const ipOp =
    consolidateBill !== ''
      ? consolidateBill
      : appointmentId?.trim() || '—';

  const filteredWorkOrderRows = useMemo(() => {
    const q = itemSearch.trim().toLowerCase();
    if (!q) return workOrderRows;
    return workOrderRows.filter(
      (r) =>
        r.itemName.toLowerCase().includes(q) ||
        r.itemDescription.toLowerCase().includes(q) ||
        r.requestedOn.toLowerCase().includes(q),
    );
  }, [workOrderRows, itemSearch]);

  /** Current table rows as save payload entries (existing lines keep WorkOrderItem_GDID as itemId). */
  const existingAssignedTestsForSave = useMemo(
    () => workOrderRows.map(workOrderRowToAssignedTest),
    [workOrderRows],
  );

  const subtotal = workOrderRows.reduce((s, r) => s + (parseFloat(r.itemAmount) || 0), 0);

  const totalItemDiscount = workOrderRows.reduce((s, r) => s + (parseFloat(r.discountAmount) || 0), 0);

  const totalAmount = workOrderRows.reduce((s, r) => s + (parseFloat(r.totalAmount) || 0), 0);

  const additionalDiscountAmt = workOrderHeader
    ? Number(workOrderHeader.AddDiscAmount ?? workOrderHeader.DiscountAmount ?? 0)
    : (totalAmount * Math.min(100, Math.max(0, parseFloat(additionalDiscountPct) || 0))) / 100;

  const netAmount = Math.max(0, totalAmount - additionalDiscountAmt);

  const patchWorkOrderRow = (rowID: string, patch: Partial<WorkOrderTableRow>) => {
    setWorkOrderRows((rows) =>
      rows.map((r) => {
        if (r.rowID !== rowID) return r;
        const next = { ...r, ...patch };
        const needsRecalc =
          'quantity' in patch || 'itemPrice' in patch || 'discount' in patch;
        return needsRecalc ? recalcWorkOrderRow(next) : next;
      }),
    );
  };

  const effectiveWorkOrderId = (workOrderGdid ?? workOrderQuery).trim();

  useEffect(() => {
    const dealId = appointmentId?.trim();
    const woId = effectiveWorkOrderId;
    if (!dealId || !woId) return;

    let isMounted = true;
    void resolvePaymentGdidFromBillList(dealId, woId).then((res) => {
      if (!isMounted) return;
      if (res.matchedBill) {
        setMatchedBillRecord(res.matchedBill);
      }
      setIsPaymentFullyDone(!!res.isFullyPaid);
      setDealSpecialDiscountTotal(res.specialDiscountTotal || 0);
    }).catch(console.error);

    return () => {
      isMounted = false;
    };
  }, [appointmentId, effectiveWorkOrderId]);
  const refundDue = useMemo(() => {
    if (!matchedBillRecord) return 0;

    const rawRem = matchedBillRecord.RemainingBalance != null ? Number(matchedBillRecord.RemainingBalance) : NaN;
    const rawPaid = Number(matchedBillRecord.AmountPaid ?? matchedBillRecord.PaidAmount ?? NaN);
    const rawTotal = Number(matchedBillRecord.TotalAmount ?? matchedBillRecord.Total ?? matchedBillRecord.NetTotal ?? NaN);

    let calcPaid = NaN;
    if (!isNaN(rawPaid)) {
      calcPaid = rawPaid;
    } else if (!isNaN(rawTotal) && !isNaN(rawRem)) {
      calcPaid = rawTotal - rawRem;
    }

    let rem = NaN;
    if (!isNaN(calcPaid)) {
      // Reduce the net amount by the deal's special discount total before checking for refund
      const effectiveNetAmount = Math.max(0, netAmount - dealSpecialDiscountTotal);
      rem = effectiveNetAmount - calcPaid;
    } else if (!isNaN(rawRem)) {
      rem = rawRem + dealSpecialDiscountTotal; // rawRem is already negative for refunds, offset it
    }

    if (!isNaN(rem) && rem < -0.005) {
      return Math.abs(rem);
    }
    return 0;
  }, [matchedBillRecord, netAmount, dealSpecialDiscountTotal]);

  const handleMakePayment = useCallback(async () => {
    const PAYMENT_RETRY_MAX = 3;
    const PAYMENT_RETRY_DELAY_MS = 2000;

    const dealId = appointmentId?.trim();
    const woId = effectiveWorkOrderId;
    if (!dealId) {
      toast.error('Missing appointment.');
      return;
    }
    if (!woId) {
      toast.error('Load or save the work order before taking payment.');
      return;
    }
    setPaymentDialogLoading(true);
    try {
      let res: Awaited<ReturnType<typeof resolvePaymentGdidFromBillList>> | null = null;
      for (let attempt = 0; attempt <= PAYMENT_RETRY_MAX; attempt++) {
        if (attempt > 0) {
          await new Promise<void>((resolve) => setTimeout(resolve, PAYMENT_RETRY_DELAY_MS));
        }
        res = await resolvePaymentGdidFromBillList(dealId, woId);
        if (res.paymentGdid) break;
        if (res.error && res.error !== 'NO_PAYMENT_ROW') break;
      }

      if (res?.matchedBill) setMatchedBillRecord(res.matchedBill);
      if (!res?.paymentGdid) {
        if (res?.error === 'NO_PAYMENT_ROW') {
          toast.error(
            'No payment record found for this work order. Open View Bill and generate or consolidate the bill first, then try again.',
          );
        } else {
          toast.error(res?.error || 'Could not load bills for this visit.');
        }
        return;
      }
      setIsPaymentFullyDone(!!res.isFullyPaid);
      setPaymentDialogGdid(res.paymentGdid);
      setPaymentDialogOpen(true);
    } catch (e) {
      console.error('Make payment — bill list error:', e);
      toast.error(e instanceof Error ? e.message : 'Could not open payment.');
    } finally {
      setPaymentDialogLoading(false);
    }
  }, [appointmentId, effectiveWorkOrderId]);

  const handleDownloadBill = useCallback(async () => {
    const dealId = appointmentId?.trim();
    const woId = effectiveWorkOrderId;
    if (!dealId) {
      toast.error('Missing appointment.');
      return;
    }
    if (!woId) {
      toast.error('Load or save the work order before downloading the bill.');
      return;
    }
    setDownloadBillLoading(true);
    try {
      const { paymentGdid, error } = await resolvePaymentGdidFromBillList(dealId, woId);
      if (!paymentGdid) {
        if (error === 'NO_PAYMENT_ROW') {
          toast.error(
            'No bill is available to download yet. Generate or consolidate the bill from View Bill first.',
          );
        } else {
          toast.error(error || 'Could not resolve payment for this work order.');
        }
        return;
      }

      const newWindow = window.open('', '_blank');
      if (!newWindow) {
        toast.error('Popup blocked. Please allow popups for this site.');
        return;
      }
      const loadingHtml =
        '<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"/><title>Loading…</title><style>body{margin:0;display:flex;align-items:center;justify-content:center;height:100vh;font-family:system-ui,sans-serif;color:#334155}.spinner{width:32px;height:32px;border:3px solid #e5e7eb;border-top-color:#2563eb;border-radius:50%;animation:s 1s linear infinite;margin:0 auto 12px}@keyframes s{to{transform:rotate(360deg)}}</style></head><body><div style="text-align:center"><div class="spinner"></div><div>Preparing your bill…</div></div></body></html>';
      newWindow.document.open();
      newWindow.document.write(loadingHtml);
      newWindow.document.close();

      const saleId =
        effectiveWorkOrderId != null && String(effectiveWorkOrderId).trim() !== ''
          ? String(effectiveWorkOrderId).trim()
          : '';

      const { data, error: wfError } = await postPaymentWorkflow<any>({
        action: 'downloadBill',
        invoiceId: String(paymentGdid),
        saleId,
        paymentMode: '',
      });
      if (wfError) {
        throw new Error(typeof wfError === 'string' ? wfError : 'Preview failed');
      }
      const kind = applyPaymentWorkflowBillResponseToWindow(data, newWindow);
      if (kind === 'empty' || kind === 'unsupported') {
        try {
          if (!newWindow.closed) newWindow.close();
        } catch {
          /* ignore */
        }
        throw new Error('No printable bill was returned from the server.');
      }
      toast.success('Bill opened in a new tab.');
    } catch (e) {
      console.error('Download bill error:', e);
      toast.error(e instanceof Error ? e.message : 'Failed to preview bill.');
    } finally {
      setDownloadBillLoading(false);
    }
  }, [appointmentId, effectiveWorkOrderId]);

  const handleServiceDateSave = useCallback(
    async (rowID: string, isBlur: boolean) => {
      if (serviceDateTimeoutRef.current[rowID]) {
        window.clearTimeout(serviceDateTimeoutRef.current[rowID]);
        delete serviceDateTimeoutRef.current[rowID];
      }

      const row = workOrderRowsRef.current.find((r) => r.rowID === rowID);
      if (!row) return;

      const woId = effectiveWorkOrderId;
      if (!woId) return;

      const value = row.requestedOn.trim();
      const baseline = requestedOnBaselineRef.current[rowID] ?? '';
      if (value === baseline) return;

      if (!isValidServiceDate(value)) {
        if (isBlur) {
          toast.error('Service date must be a valid date as DD/MM/YYYY.');
          patchWorkOrderRow(rowID, { requestedOn: baseline });
        }
        return;
      }

      if (isFutureServiceDate(value)) {
        if (isBlur) {
          toast.error('Future date cannot be entered.');
          patchWorkOrderRow(rowID, { requestedOn: baseline });
        }
        return;
      }

      setSavingServiceDateRowId(rowID);
      try {
        const res = await editServiceDate({
          id: woId,
          type: 'RequestedOn',
          rowid: rowID,
          RequestedOn: value,
        });
        if (res.error) {
          if (isBlur) {
            toast.error(res.error);
            patchWorkOrderRow(rowID, { requestedOn: baseline });
          }
          return;
        }
        toast.success('Service date updated');
        const { items, error: loadErr, globalDiscountPercent, header } = await getWorkOrderData(woId, undefined, {
          dealId: appointmentId?.trim() || undefined,
          skipBillListDiscountFallback: true,
        });
        if (loadErr) {
          if (isBlur) toast.error(loadErr);
          return;
        }
        applyWorkOrderItemsToState(items, woId, globalDiscountPercent, header);
      } finally {
        setSavingServiceDateRowId(null);
      }
    },
    [applyWorkOrderItemsToState, effectiveWorkOrderId, appointmentId],
  );

  const triggerDebouncedServiceDate = useCallback(
    (rowID: string) => {
      if (serviceDateTimeoutRef.current[rowID]) {
        window.clearTimeout(serviceDateTimeoutRef.current[rowID]);
      }
      serviceDateTimeoutRef.current[rowID] = window.setTimeout(() => {
        void handleServiceDateSave(rowID, false);
      }, 1000);
    },
    [handleServiceDateSave],
  );

  const handleQuantitySave = useCallback(
    async (rowID: string, isBlur: boolean) => {
      if (quantityTimeoutRef.current[rowID]) {
        window.clearTimeout(quantityTimeoutRef.current[rowID]);
        delete quantityTimeoutRef.current[rowID];
      }

      const row = workOrderRowsRef.current.find((r) => r.rowID === rowID);
      if (!row) return;

      const woId = effectiveWorkOrderId;
      if (!woId) return;

      const raw = row.quantity.trim();
      const baseline = quantityBaselineRef.current[rowID] ?? '';
      if (quantitiesUnchanged(raw, baseline)) return;

      const qtyStr = parseQuantityForApi(raw);
      if (qtyStr == null) {
        if (isBlur) {
          toast.error('Quantity must be a positive number.');
          patchWorkOrderRow(rowID, { quantity: baseline });
        }
        return;
      }

      setSavingQuantityRowId(rowID);
      try {
        const res = await editQuantity({
          id: woId,
          type: 'Quantity',
          rowid: rowID,
          Quantity: qtyStr,
        });
        if (res.error) {
          if (isBlur) {
            toast.error(res.error);
            patchWorkOrderRow(rowID, { quantity: baseline });
          }
          return;
        }
        toast.success('Quantity updated');
        const { items, error: loadErr, globalDiscountPercent, header } = await getWorkOrderData(woId, undefined, {
          dealId: appointmentId?.trim() || undefined,
          skipBillListDiscountFallback: true,
        });
        if (loadErr) {
          if (isBlur) toast.error(loadErr);
          return;
        }
        applyWorkOrderItemsToState(items, woId, globalDiscountPercent, header);
      } finally {
        setSavingQuantityRowId(null);
      }
    },
    [applyWorkOrderItemsToState, effectiveWorkOrderId, appointmentId],
  );

  const triggerDebouncedQuantity = useCallback(
    (rowID: string) => {
      if (quantityTimeoutRef.current[rowID]) {
        window.clearTimeout(quantityTimeoutRef.current[rowID]);
      }
      quantityTimeoutRef.current[rowID] = window.setTimeout(() => {
        void handleQuantitySave(rowID, false);
      }, 800);
    },
    [handleQuantitySave],
  );

  const handlePriceSave = useCallback(
    async (rowID: string, isBlur: boolean) => {
      if (priceTimeoutRef.current[rowID]) {
        window.clearTimeout(priceTimeoutRef.current[rowID]);
        delete priceTimeoutRef.current[rowID];
      }

      const row = workOrderRowsRef.current.find((r) => r.rowID === rowID);
      if (!row) return;

      const woId = effectiveWorkOrderId;
      if (!woId) return;

      const raw = row.itemPrice.trim();
      const baseline = priceBaselineRef.current[rowID] ?? '';
      if (pricesUnchanged(raw, baseline)) return;

      const priceStr = parsePriceForApi(raw);
      if (priceStr == null) {
        if (isBlur) {
          toast.error('Price must be a non-negative number.');
          patchWorkOrderRow(rowID, { itemPrice: baseline });
        }
        return;
      }

      // Special Discount: send the price as a negative value to the backend
      const isDiscountRow = isSpecialDiscountRow(row);
      const apiPrice = isDiscountRow ? String(-Math.abs(parseFloat(priceStr))) : priceStr;

      setSavingPriceRowId(rowID);
      try {
        const res = await editPrice({
          id: woId,
          type: 'Price',
          rowid: rowID,
          Price: apiPrice,
        });
        if (res.error) {
          if (isBlur) {
            toast.error(res.error);
            patchWorkOrderRow(rowID, { itemPrice: baseline });
          }
          return;
        }
        toast.success('Price updated');
        const { items, error: loadErr, globalDiscountPercent, header } = await getWorkOrderData(woId, undefined, {
          dealId: appointmentId?.trim() || undefined,
          skipBillListDiscountFallback: true,
        });
        if (loadErr) {
          if (isBlur) toast.error(loadErr);
          return;
        }
        applyWorkOrderItemsToState(items, woId, globalDiscountPercent, header);
      } finally {
        setSavingPriceRowId(null);
      }
    },
    [applyWorkOrderItemsToState, effectiveWorkOrderId, appointmentId],
  );

  const triggerDebouncedPrice = useCallback(
    (rowID: string) => {
      if (priceTimeoutRef.current[rowID]) {
        window.clearTimeout(priceTimeoutRef.current[rowID]);
      }
      priceTimeoutRef.current[rowID] = window.setTimeout(() => {
        void handlePriceSave(rowID, false);
      }, 800);
    },
    [handlePriceSave],
  );

  const handleDiscountSave = useCallback(
    async (rowID: string, isBlur: boolean) => {
      if (discountTimeoutRef.current[rowID]) {
        window.clearTimeout(discountTimeoutRef.current[rowID]);
        delete discountTimeoutRef.current[rowID];
      }

      const row = workOrderRowsRef.current.find((r) => r.rowID === rowID);
      if (!row) return;

      const woId = effectiveWorkOrderId;
      if (!woId) return;

      const qty = parseFloat(row.quantity) || 1;
      const price = parseFloat(row.itemPrice) || 0;
      const itemTotal = qty * price;
      const isAmountEdit = row.lastDiscountEditSource === 'amount';

      let effectiveDiscStr = row.discount.trim();
      let effectiveAmtStr = row.discountAmount.trim();
      let wasClamped = false;
      let clampMessage = '';

      const numDisc = parseFloat(effectiveDiscStr);
      const numAmt = parseFloat(effectiveAmtStr);

      if (isAmountEdit) {
        if (Number.isFinite(numAmt) && (numAmt > itemTotal || (Number.isFinite(numDisc) && numDisc > 100))) {
          wasClamped = true;
          effectiveDiscStr = '100';
          effectiveAmtStr = itemTotal.toFixed(2);
          clampMessage =
            itemTotal > 0
              ? `Discount amount cannot exceed item price (${formatInr(itemTotal)}).`
              : 'Discount amount cannot exceed item price.';
        }
      } else {
        if (Number.isFinite(numDisc) && numDisc > 100) {
          wasClamped = true;
          effectiveDiscStr = '100';
          effectiveAmtStr = itemTotal.toFixed(2);
          clampMessage = 'Discount percentage cannot exceed 100%.';
        }
      }

      if (wasClamped) {
        toast.warning(clampMessage, {
          className: '!w-max max-w-[95vw] whitespace-nowrap',
        });
        patchWorkOrderRow(rowID, {
          discount: effectiveDiscStr,
          discountAmount: effectiveAmtStr,
        });
      }

      const baseline = discountBaselineRef.current[rowID] ?? '';
      if (discountsUnchanged(effectiveDiscStr, baseline)) return;

      const discStr = parseDiscountForApi(effectiveDiscStr);
      if (discStr == null) {
        if (isBlur) {
          toast.error('Discount must be a valid percentage between 0 and 100.');
          const revertAmt = (itemTotal * (parseFloat(baseline || '0') / 100)).toFixed(2);
          patchWorkOrderRow(rowID, { discount: baseline, discountAmount: revertAmt });
        }
        return;
      }

      // Starting a save flips `rowPatchInFlight`, which disables this input; the browser then
      // blurs the focused field and onBlur re-enters with the same payload. Ignore that echo.
      const inFlightKey = `${discStr}|${isAmountEdit ? effectiveAmtStr.trim() : ''}`;
      if (discountInFlightRef.current[rowID] === inFlightKey) return;
      discountInFlightRef.current[rowID] = inFlightKey;

      setSavingDiscountRowId(rowID);
      try {
        const res = await editDiscount({
          id: woId,
          type: 'Discount',
          rowid: rowID,
          Discount: discStr,
          ...(isAmountEdit ? { DiscountAmount: effectiveAmtStr } : {}),
        });
        if (res.error) {
          if (isBlur) {
            toast.error(res.error);
            const revertAmt = (itemTotal * (parseFloat(baseline || '0') / 100)).toFixed(2);
            patchWorkOrderRow(rowID, { discount: baseline, discountAmount: revertAmt });
          }
          return;
        }
        toast.success('Discount updated');
        const { items, error: loadErr, globalDiscountPercent, header } = await getWorkOrderData(woId, undefined, {
          dealId: appointmentId?.trim() || undefined,
          skipBillListDiscountFallback: true,
        });
        if (loadErr) {
          if (isBlur) toast.error(loadErr);
          return;
        }
        applyWorkOrderItemsToState(items, woId, globalDiscountPercent, header);
      } finally {
        delete discountInFlightRef.current[rowID];
        setSavingDiscountRowId(null);
      }
    },
    [applyWorkOrderItemsToState, effectiveWorkOrderId, appointmentId],
  );

  const triggerDebouncedDiscount = useCallback(
    (rowID: string) => {
      if (discountTimeoutRef.current[rowID]) {
        window.clearTimeout(discountTimeoutRef.current[rowID]);
      }
      discountTimeoutRef.current[rowID] = window.setTimeout(() => {
        void handleDiscountSave(rowID, false);
      }, 800);
    },
    [handleDiscountSave],
  );

  const handleGlobalDiscountSave = useCallback(
    async (isBlur: boolean) => {
      if (globalDiscountTimeoutRef.current) {
        window.clearTimeout(globalDiscountTimeoutRef.current);
        globalDiscountTimeoutRef.current = null;
      }

      const woId = effectiveWorkOrderId;
      if (!woId) return;

      const raw = additionalDiscountPctRef.current.trim();
      let effectiveDiscStr = raw;
      const numDisc = parseFloat(raw);
      if (Number.isFinite(numDisc) && numDisc > 100) {
        effectiveDiscStr = '100';
        setAdditionalDiscountPct('100');
        toast.warning('Additional discount cannot exceed 100%.', {
          className: '!w-max max-w-[95vw] whitespace-nowrap',
        });
      }

      const baseline = globalDiscountBaselineRef.current;
      if (discountsUnchanged(effectiveDiscStr, baseline)) return;

      const discStr = parseDiscountForApi(effectiveDiscStr);
      if (discStr == null) {
        if (isBlur) {
          toast.error('Additional discount must be a valid percentage between 0 and 100.');
          setAdditionalDiscountPct(baseline);
        }
        return;
      }

      setSavingGlobalDiscount(true);
      try {
        const res = await editGlobalDiscount({
          id: woId,
          type: 'GlobalDiscount',
          Discount: discStr,
        });
        if (res.error) {
          if (isBlur) {
            toast.error(res.error);
            setAdditionalDiscountPct(baseline);
          }
          return;
        }
        toast.success('Additional discount updated');
        globalDiscountBaselineRef.current = discStr;
        setAdditionalDiscountPct(discStr);
        const { items, error: loadErr, globalDiscountPercent, header } = await getWorkOrderData(woId, undefined, {
          dealId: appointmentId?.trim() || undefined,
          skipBillListDiscountFallback: true,
        });
        if (loadErr) {
          if (isBlur) toast.error(loadErr);
          return;
        }
        applyWorkOrderItemsToState(items, woId, globalDiscountPercent, header);
      } finally {
        setSavingGlobalDiscount(false);
      }
    },
    [applyWorkOrderItemsToState, effectiveWorkOrderId, appointmentId],
  );

  const triggerDebouncedGlobalDiscount = useCallback(
    () => {
      if (globalDiscountTimeoutRef.current) {
        window.clearTimeout(globalDiscountTimeoutRef.current);
      }
      globalDiscountTimeoutRef.current = window.setTimeout(() => {
        void handleGlobalDiscountSave(false);
      }, 800);
    },
    [handleGlobalDiscountSave],
  );

  const rowPatchInFlight =
    !!savingServiceDateRowId ||
    !!savingQuantityRowId ||
    !!savingPriceRowId ||
    !!savingDiscountRowId ||
    savingGlobalDiscount ||
    deleteInProgress ||
    downloadBillLoading;

  const handleDeleteWorkOrderRow = useCallback(
    async (rowID: string) => {
      const woId = effectiveWorkOrderId;
      if (!woId) {
        toast.error('Save or open a work order before deleting lines.');
        return;
      }
      if (workOrderRowsRef.current.length <= 1) {
        toast.message('The last line item cannot be deleted.');
        return;
      }
      setDeleteInProgress(true);
      try {
        const res = await deleteWorkOrderItem({
          rows: [{ rowID }],
          dna_filter_val: woId,
        });
        if (res.error) {
          toast.error(res.error);
          return;
        }
        toast.success('Line removed');
        const { items, error: loadErr, globalDiscountPercent, header } = await getWorkOrderData(woId, undefined, {
          dealId: appointmentId?.trim() || undefined,
          skipBillListDiscountFallback: true,
        });
        if (loadErr) {
          toast.error(loadErr);
          return;
        }
        applyWorkOrderItemsToState(items, woId, globalDiscountPercent, header);
      } finally {
        setDeleteInProgress(false);
      }
    },
    [applyWorkOrderItemsToState, effectiveWorkOrderId, appointmentId],
  );

  const modalPatientId =
    patientDetails?.Patient_GDID != null && patientDetails.Patient_GDID !== ''
      ? String(patientDetails.Patient_GDID)
      : appointmentId ?? '—';
  const modalPatientLabel =
    patientName !== '—' ? `${patientName} (${modalPatientId})` : `Patient (${modalPatientId})`;
  const pad2 = (n: number) => String(n).padStart(2, '0');
  const _now = new Date();
  const modalDateTime = `${pad2(_now.getDate())}-${pad2(_now.getMonth() + 1)}-${_now.getFullYear()} ${pad2(_now.getHours())}:${pad2(_now.getMinutes())}:${pad2(_now.getSeconds())}`;

  return (
    <MainLayout activeNavItem="appointments" showTopSearch={false}>
      <div className="flex min-h-0 flex-1 flex-col bg-[#f3f4f6] text-foreground dark:bg-background">
        <div className="shrink-0 border-b border-gray-200/80 bg-white/90 px-4 py-4 backdrop-blur-md dark:border-border dark:bg-card/90 md:px-4">
          <nav
            className="mx-auto flex max-w-[1800px] flex-wrap items-center gap-1 text-sm text-muted-foreground"
            aria-label="Breadcrumb"
          >
            <button
              type="button"
              onClick={() => navigate('/appointments')}
              className="font-medium text-primary hover:underline"
            >
              Appointments
            </button>
            <ChevronRight className="mx-0.5 h-4 w-4 shrink-0 opacity-50" aria-hidden />
            <button
              type="button"
              onClick={() => {
                const wo = (workOrderGdid ?? workOrderQuery).trim();
                if (appointmentId) {
                  markPaymentSummaryNeedsRefresh(appointmentId, wo || undefined);
                }
                navigate(`/payments/${appointmentId}`, {
                  state: {
                    refreshPaymentSummary: true,
                    workOrderGdid: wo || undefined,
                  },
                });
              }}
              className="font-medium text-primary hover:underline"
            >
              View Bill
            </button>
            <ChevronRight className="mx-0.5 h-4 w-4 shrink-0 opacity-50" aria-hidden />
            <span className="font-semibold text-foreground">Create bill</span>
          </nav>
        </div>

        <div className="mx-auto flex w-full max-w-[1800px] min-h-0 flex-1 flex-col px-4 py-6 md:px-4 md:py-8">
          <div className="flex min-h-0 flex-1 flex-col gap-5 lg:flex-row lg:items-stretch lg:gap-6">
            {/* Main column — patient + work order table (table fills remaining height) */}
            <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-5 lg:min-h-[calc(100dvh-11.5rem)]">
              {/* Patient Info — horizontal SaaS card, all original fields */}
              <section
                className={cn(
                  billCard,
                  'shrink-0 p-5 md:p-6',
                  loading && 'flex min-h-[160px] items-center justify-center',
                )}
              >
                {loading ? (
                  <div className="h-9 w-9 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                ) : (
                  <div className="flex flex-col gap-6 divide-y divide-gray-100 md:flex-row md:items-center md:divide-x md:divide-y-0 dark:divide-border">
                    <div className="flex items-center gap-4 pb-6 md:pb-0 md:pr-8">
                      <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-primary/15 to-indigo-500/10 ring-1 ring-primary/10">
                        <User className="h-7 w-7 text-primary" strokeWidth={1.5} aria-hidden />
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-lg font-bold tracking-tight text-foreground">{patientName}</p>
                          {!loading && patientDetails?.IndentStatus != null && String(patientDetails.IndentStatus).trim().toLowerCase() === 'true' && (
                            <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 border border-amber-200 px-3.5 py-1 text-xs font-bold text-amber-700 shadow-sm animate-pulse transition-all">
                              <span className="relative flex h-2 w-2">
                                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>
                                <span className="relative inline-flex rounded-full h-2 w-2 bg-amber-500"></span>
                              </span>
                              <span>Service Indent Found</span>
                            </div>
                          )}
                        </div>
                        <p className="mt-0.5 text-sm font-medium text-muted-foreground">{genderAge}</p>
                      </div>
                    </div>
                    <div className="grid flex-1 grid-cols-1 gap-6 pt-6 sm:grid-cols-3 md:pt-0 md:pl-8">
                      <div>
                        <p className={labelCaps}>Patient ID</p>
                        <p className="mt-1 font-mono text-sm font-semibold text-primary">#{modalPatientId}</p>
                      </div>
                      <div>
                        <p className={cn(labelCaps, 'flex items-center gap-1.5')}>
                          <Phone className="h-3 w-3 opacity-70" aria-hidden />
                          Patient Details:
                        </p>
                        <p className="mt-1 text-sm font-semibold text-foreground">{phone}</p>
                      </div>
                      <div>
                        <p className={cn(labelCaps, 'flex items-center gap-1.5')}>
                          <ClipboardList className="h-3 w-3 opacity-70" aria-hidden />
                          Appointment Type:
                        </p>
                        <p className="mt-1 text-sm font-semibold text-foreground">{apptType}</p>
                        <p className="mt-1 text-xs font-medium text-muted-foreground">
                          IP/OP:{' '}
                          <span className="font-semibold text-foreground">{ipOp}</span>
                        </p>
                      </div>
                    </div>
                  </div>
                )}
              </section>

              {/* Work Order Items — billing table card (grows to fill column) */}
              <section className={cn(billCard, 'flex min-h-0 flex-1 flex-col overflow-hidden')}>
                <div className="flex shrink-0 flex-col gap-4 border-b border-gray-100 bg-gray-50/80 px-5 py-5 dark:border-border dark:bg-muted/30 sm:flex-row sm:items-center sm:justify-between md:px-6">
                  <div>
                    <h2 className="text-lg font-bold tracking-tight text-foreground">Work Order Items</h2>
                    <p className="mt-0.5 text-sm text-muted-foreground">
                      Line items
                      {workOrderGdid ? ` · ${workOrderGdid}` : ''}
                      {workOrderQuery ? <span className="font-medium text-primary"> · Editing</span> : null}
                    </p>
                  </div>
                  <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:items-center">
                    <div className="min-w-0 sm:w-[220px]">
                      <SearchInput value={itemSearch} onChange={setItemSearch} placeholder="Find" />
                    </div>
                    {!loading && patientDetails?.IndentStatus != null && String(patientDetails.IndentStatus).trim().toLowerCase() === 'true' && (
                      <Button
                        type="button"
                        variant="outline"
                        disabled={viewIndentLoading}
                        onClick={() => void handleViewIndent()}
                        className="h-10 shrink-0 gap-2 rounded-xl border border-gray-200 bg-white px-5 font-semibold text-slate-700 shadow-sm hover:bg-gray-50 hover:text-slate-900 disabled:opacity-50 disabled:pointer-events-none active:scale-[0.98] dark:border-border dark:bg-transparent dark:text-foreground dark:hover:bg-muted/50"
                      >
                        {viewIndentLoading ? (
                          <Loader2 className="h-4 w-4 animate-spin text-slate-500" />
                        ) : (
                          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4 text-slate-500">
                            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
                            <polyline points="14 2 14 8 20 8"/>
                            <line x1="16" y1="13" x2="8" y2="13"/>
                            <line x1="16" y1="17" x2="8" y2="17"/>
                            <polyline points="10 9 9 9 8 9"/>
                          </svg>
                        )}
                        View Indent
                      </Button>
                    )}
                    <Button
                      type="button"
                      onClick={() => setAddItemsOpen(true)}
                      disabled={workOrderRows.some(isSpecialDiscountRow)}
                      className="h-10 shrink-0 gap-2 rounded-xl bg-primary px-5 font-semibold shadow-md shadow-primary/20 hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <Plus className="h-4 w-4" strokeWidth={2.5} aria-hidden />
                      Add Items
                    </Button>
                  </div>
                </div>

                <div className="min-h-0 flex-1 overflow-y-auto overflow-x-auto">
                  <table className="w-full min-w-[850px] table-fixed border-collapse text-left">
                    <thead className="sticky top-0 z-10">
                      <tr className="border-b border-gray-200 bg-white/95 shadow-sm backdrop-blur-sm dark:border-border dark:bg-card/95">
                        <th className="w-[14%] min-w-[9rem] px-2 py-2 text-[10px] font-bold uppercase tracking-widest text-muted-foreground md:px-3 md:py-3">
                          Product
                        </th>
                        <th className="w-[13%] min-w-[9rem] px-2 py-2 text-[10px] font-bold uppercase tracking-widest text-muted-foreground md:px-3 md:py-3">
                          Service Date
                        </th>
                        <th className="w-[15%] px-2 py-2 text-[10px] font-bold uppercase tracking-widest text-muted-foreground md:px-3 md:py-3">
                          Description
                        </th>
                        <th className="w-[6%] px-2 py-2 text-right text-[10px] font-bold uppercase tracking-widest text-muted-foreground md:px-3 md:py-3">
                          Quantity
                        </th>
                        <th className="w-[12%] px-2 py-2 text-right text-[10px] font-bold uppercase tracking-widest text-muted-foreground md:px-3 md:py-3">
                          Price
                        </th>
                        <th className="w-[10%] px-2 py-2 text-right text-[10px] font-bold uppercase tracking-widest text-muted-foreground md:px-3 md:py-3">
                          Item Amount
                        </th>
                        <th className="w-[18%] px-2 py-2 text-center text-[10px] font-bold uppercase tracking-widest text-muted-foreground md:px-3 md:py-3">
                          Discount
                        </th>
                        <th className="w-[10%] px-2 py-2 text-right text-[10px] font-bold uppercase tracking-widest text-muted-foreground md:px-3 md:py-3">
                          Total Amount
                        </th>
                        <th className="w-10 px-1 py-2 md:w-12 md:px-2 md:py-3" aria-label="Actions" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100 dark:divide-border">
                      {urlWorkOrderLoading ? (
                        <tr>
                          <td colSpan={9} className="p-0">
                            <div className="flex flex-col items-center justify-center gap-2 py-16 text-muted-foreground">
                              <Loader2 className="h-8 w-8 animate-spin text-primary" aria-hidden />
                              <p className="text-sm font-medium">Loading work order…</p>
                            </div>
                          </td>
                        </tr>
                      ) : workOrderRows.length === 0 ? (
                        <tr>
                          <td colSpan={9} className="p-0">
                            <div className="flex flex-col items-center justify-center px-6 py-20">
                              <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl border border-gray-200 bg-gray-50 dark:border-border dark:bg-muted/40">
                                <PackageSearch className="h-8 w-8 text-primary/70" strokeWidth={1.25} aria-hidden />
                              </div>
                              <p className="text-base font-bold text-foreground">No Data Found</p>
                              <p className="mt-2 max-w-sm text-center text-sm text-muted-foreground">
                                Sufficient data is required to show the result
                              </p>
                            </div>
                          </td>
                        </tr>
                      ) : filteredWorkOrderRows.length === 0 ? (
                        <tr>
                          <td colSpan={9} className="px-6 py-12 text-center text-sm text-muted-foreground">
                            No items match your search.
                          </td>
                        </tr>
                      ) : (
                        filteredWorkOrderRows.map((row) => (
                          <tr
                            key={row.rowID}
                            className="transition-colors hover:bg-gray-50/80 dark:hover:bg-muted/30"
                          >
                            <td className="min-w-0 px-2 py-2 align-top md:px-3 md:py-3">
                              <span
                                className="inline-block max-w-full rounded-md bg-gray-100 px-2 py-1 text-xs font-semibold leading-snug text-gray-800 break-words whitespace-normal dark:bg-muted dark:text-foreground"
                                title={row.itemName}
                              >
                                {row.itemName}
                              </span>
                            </td>
                            <td className="min-w-0 px-2 py-2 align-middle md:px-3 md:py-3">
                              <input
                                type="text"
                                inputMode="numeric"
                                autoComplete="off"
                                placeholder="DD/MM/YYYY"
                                maxLength={10}
                                value={row.requestedOn}
                                onChange={(e) => {
                                  const newVal = sanitizeServiceDateInput(e.target.value);
                                  patchWorkOrderRow(row.rowID, {
                                    requestedOn: newVal,
                                  });
                                  triggerDebouncedServiceDate(row.rowID);
                                }}
                                onBlur={() => void handleServiceDateSave(row.rowID, true)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    e.currentTarget.blur();
                                  }
                                }}
                                disabled={rowPatchInFlight || urlWorkOrderLoading}
                                className={woInputDate}
                                aria-label="Service date"
                              />
                            </td>
                            <td className="min-w-0 px-2 py-2 align-middle md:px-3 md:py-3">
                              <input
                                type="text"
                                value={row.itemDescription}
                                onChange={(e) =>
                                  patchWorkOrderRow(row.rowID, { itemDescription: e.target.value })
                                }
                                className={cn(woInputClass, 'min-w-0')}
                                aria-label="Description"
                              />
                            </td>
                            <td className="min-w-0 px-2 py-2 align-middle md:px-3 md:py-3">
                              <input
                                type="text"
                                inputMode="decimal"
                                autoComplete="off"
                                value={row.quantity}
                                onChange={(e) => {
                                  const newVal = sanitizeQuantityInput(e.target.value);
                                  patchWorkOrderRow(row.rowID, {
                                    quantity: newVal,
                                  });
                                  triggerDebouncedQuantity(row.rowID);
                                }}
                                onBlur={() => void handleQuantitySave(row.rowID, true)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    e.currentTarget.blur();
                                  }
                                }}
                                disabled={rowPatchInFlight || urlWorkOrderLoading || isSpecialDiscountRow(row)}
                                className={woInputQtyDisc}
                                aria-label="Quantity"
                              />
                            </td>
                            <td className="min-w-0 px-2 py-2 align-middle md:px-3 md:py-3">
                              <input
                                type="text"
                                inputMode="decimal"
                                autoComplete="off"
                                value={row.itemPrice}
                                onChange={(e) => {
                                  const newVal = sanitizeQuantityInput(e.target.value);
                                  patchWorkOrderRow(row.rowID, {
                                    itemPrice: newVal,
                                  });
                                  triggerDebouncedPrice(row.rowID);
                                }}
                                onBlur={() => void handlePriceSave(row.rowID, true)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    e.currentTarget.blur();
                                  }
                                }}
                                disabled={rowPatchInFlight || urlWorkOrderLoading}
                                className={woInputMoney}
                                aria-label="Price"
                              />
                            </td>
                            <td className="min-w-0 break-all px-2 py-2 text-right align-middle text-xs font-semibold tabular-nums text-foreground sm:text-sm md:px-3 md:py-3">
                              {row.itemAmount}
                            </td>
                            <td className="min-w-0 px-2 py-2 align-middle md:px-3 md:py-3">
                              <div className="flex items-center">
                                <div className="relative flex-1">
                                  <span className="absolute left-1.5 top-1/2 -translate-y-1/2 text-foreground text-sm font-bold pointer-events-none">₹</span>
                                  <input
                                    type="text"
                                    inputMode="decimal"
                                    autoComplete="off"
                                    value={row.discountAmount}
                                    onChange={(e) => {
                                      const newVal = sanitizeQuantityInput(e.target.value);
                                      const discAmt = parseFloat(newVal) || 0;
                                      const qty = parseFloat(row.quantity) || 1;
                                      const price = parseFloat(row.itemPrice) || 0;
                                      const total = qty * price;
                                      const newPct = total > 0 ? (discAmt / total) * 100 : 0;
                                      
                                      patchWorkOrderRow(row.rowID, {
                                        discountAmount: newVal,
                                        discount: newPct.toFixed(2),
                                        lastDiscountEditSource: 'amount',
                                      });
                                      triggerDebouncedDiscount(row.rowID);
                                    }}
                                    onBlur={() => void handleDiscountSave(row.rowID, true)}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') {
                                        e.preventDefault();
                                        e.currentTarget.blur();
                                      }
                                    }}
                                    disabled={rowPatchInFlight || urlWorkOrderLoading || isSpecialDiscountRow(row)}
                                    className={cn(woInputQtyDisc, "pl-7 pr-1 rounded-r-none focus:z-10")}
                                    aria-label="Discount amount"
                                  />
                                </div>
                                <div className="relative flex-1">
                                  <span className="absolute right-1.5 top-1/2 -translate-y-1/2 text-foreground text-sm font-bold pointer-events-none">%</span>
                                  <input
                                    type="text"
                                    inputMode="decimal"
                                    autoComplete="off"
                                    value={row.discount}
                                    onChange={(e) => {
                                      const newVal = sanitizeQuantityInput(e.target.value);
                                      const discPct = parseFloat(newVal) || 0;
                                      const qty = parseFloat(row.quantity) || 1;
                                      const price = parseFloat(row.itemPrice) || 0;
                                      const newAmt = (qty * price * (discPct / 100));
                                      patchWorkOrderRow(row.rowID, {
                                        discount: newVal,
                                        discountAmount: newAmt.toFixed(2),
                                        lastDiscountEditSource: 'percentage',
                                      });
                                      triggerDebouncedDiscount(row.rowID);
                                    }}
                                    onBlur={() => void handleDiscountSave(row.rowID, true)}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') {
                                        e.preventDefault();
                                        e.currentTarget.blur();
                                      }
                                    }}
                                    disabled={rowPatchInFlight || urlWorkOrderLoading || isSpecialDiscountRow(row)}
                                    className={cn(woInputQtyDisc, "pl-1 pr-7 rounded-l-none border-l-0 focus:z-10")}
                                    aria-label="Discount percent"
                                  />
                                </div>
                              </div>
                            </td>
                            <td className="min-w-0 break-all px-2 py-2 text-right align-middle text-xs font-bold tabular-nums text-foreground sm:text-sm md:px-3 md:py-3">
                              {row.totalAmount}
                            </td>
                            <td className="px-1 py-2 text-right align-middle md:px-2 md:py-3">
                              {isSpecialDiscountRow(row) ? null : (
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="h-9 w-9 text-muted-foreground hover:text-destructive"
                                onClick={() => setRowToDelete({ rowID: row.rowID, itemName: row.itemName })}
                                disabled={urlWorkOrderLoading || rowPatchInFlight}
                                aria-label="Delete line"
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
                <footer className="shrink-0 border-t border-gray-100 px-4 py-2.5 text-sm text-primary dark:border-border md:px-6">
                  {urlWorkOrderLoading
                    ? 'Loading records…'
                    : `Showing ${filteredWorkOrderRows.length > 0 ? 1 : 0} to ${filteredWorkOrderRows.length} of ${workOrderRows.length} records.`}
                </footer>
              </section>
            </div>

            {/* Sidebar — Billing Summary (sticky) */}
            <aside className="w-full shrink-0 lg:w-[min(100%,18rem)] xl:w-72">
              <div className="space-y-5 lg:sticky lg:top-4">
                <div className={cn(billCard, 'p-6 md:p-8')}>
                  <div className="mb-6 flex items-center gap-2">
                    <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                      <Receipt className="h-4 w-4" strokeWidth={2} aria-hidden />
                    </div>
                    <h2 className="text-lg font-bold tracking-tight text-foreground">Billing Summary</h2>
                  </div>
                  <p className="mb-4 text-xs text-muted-foreground">Totals and adjustments</p>

                  <div className="space-y-3 text-sm">
                    <div className="flex justify-between gap-3">
                      <span className="text-muted-foreground">Subtotal</span>
                      <span className="font-semibold tabular-nums text-foreground">{formatInr(subtotal)}</span>
                    </div>
                    <div className="flex justify-between gap-3">
                      <span className="text-muted-foreground">Total Item Discount</span>
                      <span className="font-semibold tabular-nums text-foreground">
                        {formatInr(totalItemDiscount)}
                      </span>
                    </div>
                    <div className="flex justify-between gap-3">
                      <span className="text-muted-foreground">Total Amount</span>
                      <span className="font-semibold tabular-nums text-foreground">{formatInr(totalAmount)}</span>
                    </div>

                  </div>

                  <div className="mt-6 border-t border-gray-100 pt-5 dark:border-border">
                    <div className="flex flex-wrap items-end justify-between gap-2">
                      <div>
                        <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">
                          Net Amount
                        </p>
                        <p className="mt-1 text-2xl font-extrabold tracking-tight text-foreground md:text-3xl">
                          {formatInr(netAmount)}
                        </p>
                      </div>
                    </div>
                    {refundDue > 0.005 && (
                      <div className="mt-4 border-t border-gray-100 pt-4 dark:border-border">
                        <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">
                          Refund Due
                        </p>
                        <p className="mt-1 text-2xl font-extrabold tracking-tight text-foreground md:text-3xl">
                          {formatInr(refundDue)}
                        </p>
                      </div>
                    )}
                  </div>

                  <div className="mt-6 space-y-3">
                    <Button
                      type="button"
                      className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-br from-primary to-indigo-600 text-base font-bold shadow-lg shadow-primary/15 hover:from-primary/90 hover:to-indigo-600/90 disabled:opacity-60"
                      disabled={
                        paymentDialogLoading ||
                        urlWorkOrderLoading ||
                        !effectiveWorkOrderId ||
                        rowPatchInFlight
                      }
                      onClick={() => void handleMakePayment()}
                    >
                      {paymentDialogLoading ? (
                        <Loader2 className="h-5 w-5 shrink-0 animate-spin" aria-hidden />
                      ) : (
                        <CreditCard className="h-5 w-5 shrink-0" aria-hidden />
                      )}
                      {isPaymentFullyDone || refundDue > 0.005 ? 'Payment Details' : 'Make Payment'}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      className="flex h-12 w-full items-center justify-center gap-2 rounded-xl border-2 border-gray-200 bg-white text-base font-bold text-primary hover:bg-gray-50 disabled:opacity-60 dark:border-border dark:bg-transparent dark:hover:bg-muted/50"
                      disabled={
                        urlWorkOrderLoading ||
                        !effectiveWorkOrderId ||
                        rowPatchInFlight
                      }
                      onClick={() => void handleDownloadBill()}
                    >
                      {downloadBillLoading ? (
                        <Loader2 className="h-5 w-5 shrink-0 animate-spin" aria-hidden />
                      ) : (
                        <Eye className="h-5 w-5 shrink-0" aria-hidden />
                      )}
                      Preview Bill
                    </Button>
                  </div>
                </div>
              </div>
            </aside>
          </div>
        </div>
      </div>

      <PaymentDetailsDialog
        open={paymentDialogOpen}
        onOpenChange={(open) => {
          setPaymentDialogOpen(open);
          if (!open) setPaymentDialogGdid(null);
        }}
        paymentGdid={paymentDialogGdid}
        saleId={effectiveWorkOrderId || null}
        patientType="Patient"
        userId=""
        userEmail=""
        onPaymentSuccess={() => {
          const wo = effectiveWorkOrderId;
          const dealId = appointmentId?.trim();
          if (!wo) return;

          if (dealId) {
            void resolvePaymentGdidFromBillList(dealId, wo).then((res) => {
              if (res.matchedBill) setMatchedBillRecord(res.matchedBill);
              setIsPaymentFullyDone(!!res.isFullyPaid);
              setDealSpecialDiscountTotal(res.specialDiscountTotal || 0);
            }).catch(console.error);
          }

          void getWorkOrderData(wo, undefined, {
            dealId: dealId || undefined,
            skipBillListDiscountFallback: true,
          }).then(
            ({ items, error: loadErr, globalDiscountPercent, header }) => {
            if (loadErr) {
              toast.error(loadErr);
              return;
            }
            applyWorkOrderItemsToState(items, wo, globalDiscountPercent, header);
          });
        }}
      />

      <DeleteConfirmationDialog
        open={rowToDelete !== null}
        onOpenChange={(open) => {
          if (!open) setRowToDelete(null);
        }}
        onConfirm={() => {
          if (rowToDelete) {
            void handleDeleteWorkOrderRow(rowToDelete.rowID);
            setRowToDelete(null);
          }
        }}
        title="Delete Item"
        description={`Are you sure you want to delete "${rowToDelete?.itemName || 'this item'}"? This action cannot be undone.`}
      />

      <AddBillItemsModal
        open={addItemsOpen}
        onOpenChange={setAddItemsOpen}
        dealId={appointmentId}
        workOrderId={(workOrderGdid ?? workOrderQuery).trim() || undefined}
        existingAssignedTests={existingAssignedTestsForSave}
        fallbackPatientLabel={modalPatientLabel}
        fallbackDateTimeLabel={modalDateTime}
        fallbackStatus="Pending"
        onWorkOrderLoaded={(gdid, items, globalDiscountPercent, header) => {
          applyWorkOrderItemsToState(items, gdid, globalDiscountPercent, header);
          if (appointmentId) {
            markPaymentSummaryNeedsRefresh(appointmentId, gdid);
          }
        }}
        workOrderHeaderFallback={{
          patientId:
            patientDetails?.Patient_GDID != null && patientDetails.Patient_GDID !== ''
              ? String(patientDetails.Patient_GDID)
              : undefined,
          dealId: appointmentId ?? undefined,
          title: patientDetails?.Title != null ? String(patientDetails.Title) : undefined,
          patientName:
            patientDetails?.PatientName != null
              ? String(patientDetails.PatientName)
              : patientDetails?.Name != null
                ? String(patientDetails.Name)
                : undefined,
          patientSurname:
            patientDetails?.PatientSurname != null
              ? String(patientDetails.PatientSurname)
              : patientDetails?.Surname != null
                ? String(patientDetails.Surname)
                : undefined,
          age: patientDetails?.Age != null ? String(patientDetails.Age) : undefined,
          gender: patientDetails?.Gender != null ? String(patientDetails.Gender) : undefined,
          appointmentSummary: (() => {
            const s = patientDetails?.AppointmentSummary ?? patientDetails?.PatientSummary;
            return s != null ? String(s) : undefined;
          })(),
          orderDatetime: modalDateTime,
          status: 'Pending',
        } satisfies Partial<WorkOrderDetailsParsed>}
      />

      <IndentDetailsDialog
        open={indentDetailsOpen}
        onOpenChange={setIndentDetailsOpen}
        loading={indentDetailsLoading}
        header={detailsHeader}
        items={detailsItems}
        onCreateBill={async () => {
          if (!detailsHeader) return;
          const ipVal = detailsHeader.IPNumber ? Number(detailsHeader.IPNumber) : 0;
          try {
            const { data, error } = await postToWorkflow<any>('wf-processserviceindent', {
              action: 'createbill',
              dna_filter_val: ipVal,
            });

            if (error) {
              toast.error(typeof error === 'string' ? error : 'Process failed');
              return;
            }

            toast.success('The service indent has been processed successfully.');

            let targetPath = '';
            let possibleUrl = '';

            if (typeof data === 'string') {
              possibleUrl = data;
            } else if (Array.isArray(data) && data[0]) {
              const first = data[0];
              if (typeof first === 'string') {
                possibleUrl = first;
              } else if (first && typeof first === 'object') {
                possibleUrl = String(first.redirectUrl || first.url || first.redirect || '');
              }
            } else if (data && typeof data === 'object') {
              possibleUrl = String((data as any).redirectUrl || (data as any).url || (data as any).redirect || '');
            }

            possibleUrl = possibleUrl.trim();

            if (possibleUrl.startsWith('#') || possibleUrl.startsWith('/')) {
              targetPath = possibleUrl.replace(/^#/, '');
            } else {
              const q = new URLSearchParams();
              if (detailsHeader.IndentID != null) {
                q.set('indentId', String(detailsHeader.IndentID));
              }
              targetPath = `/payments/${encodeURIComponent(appointmentId || '')}/create-bill${
                q.toString() ? `?${q.toString()}` : ''
              }`;
            }

            navigate(targetPath);
            setIndentDetailsOpen(false);
            setDetailsHeader(null);
            setDetailsItems([]);
          } catch (e) {
            toast.error(e instanceof Error ? e.message : 'Failed to create bill');
          }
        }}
        onDeleteIndent={async () => {
          if (!detailsHeader) return;
          try {
            const { error } = await postToWorkflow<any>('wf-deleteindentitem', {
              action: 'deleteBill',
              indentid: Number(detailsHeader.IndentID),
              dna_filter_val: Number(detailsHeader.IndentID),
            });

            if (error) {
              toast.error(typeof error === 'string' ? error : 'Delete failed');
              return;
            }

            toast.success('The indent has been deleted successfully.');
            setIndentDetailsOpen(false);
            setDetailsHeader(null);
            setDetailsItems([]);
            void fetchHeader();
          } catch (e) {
            toast.error(e instanceof Error ? e.message : 'Please try again.');
          }
        }}
        onDeleteItem={async (item: any) => {
          const itemId = item.IndentItemID;
          const productId = item.ProductID;
          if (itemId == null || productId == null) {
            toast.error('Line item does not have a valid IndentItemID or ProductID.');
            return;
          }

          try {
            const { error } = await postToWorkflow<any>('wf-deleteindentitem', {
              action: 'ItemDelete',
              itemid: String(productId),
              indentitemid: Number(itemId),
            });

            if (error) {
              toast.error(typeof error === 'string' ? error : 'Delete failed');
              return;
            }

            if (detailsHeader) {
              if (detailsItems.length <= 1) {
                toast.success('The last item was deleted, and the indent has been successfully removed.');
                setIndentDetailsOpen(false);
                setDetailsHeader(null);
                setDetailsItems([]);
                void fetchHeader();
              } else {
                toast.success('The item has been deleted successfully.');
                void loadIndentDetails(detailsHeader.IndentID);
              }
            }
          } catch (e) {
            toast.error(e instanceof Error ? e.message : 'Please try again.');
          }
        }}
        onAddToBill={async (item: any) => {
          const indentId = item.IndentID;
          const indentItemId = item.IndentItemID;
          const productId = item.ProductID;

          if (indentId == null || indentItemId == null || productId == null) {
            toast.error('Missing required indent details.');
            return;
          }

          try {
            const { error } = await postToWorkflow<any>('wf-itemwiseindentinsertion', {
              itemid: String(productId),
              indentitemid: Number(indentItemId),
              indentid: Number(indentId),
              dna_filter_val: String(effectiveWorkOrderId),
            });

            if (error) {
              toast.error(typeof error === 'string' ? error : 'Failed to add item to bill.');
              return;
            }

            toast.success('Item added to bill successfully.');

            // Refresh the work order items on the Create Bill page
            const wo = effectiveWorkOrderId;
            if (wo) {
              const { items, error: loadErr, globalDiscountPercent, header } = await getWorkOrderData(wo, undefined, {
                dealId: appointmentId?.trim() || undefined,
                skipBillListDiscountFallback: true,
              });
              if (loadErr) {
                toast.error(loadErr);
              } else {
                applyWorkOrderItemsToState(items, wo, globalDiscountPercent, header);
              }
            }

            // Refresh indent details to show updated Status (like "Issued" tick mark)
            if (detailsHeader) {
              void loadIndentDetails(detailsHeader.IndentID);
            }
          } catch (e) {
            toast.error(e instanceof Error ? e.message : 'Please try again.');
          }
        }}
      />
    </MainLayout>
  );
};

export default CreateBill;
