import { useNavigate, useParams, useLocation, Link } from 'react-router-dom';
import MainLayout from '@/components/layout/MainLayout';
import { Search, Calendar, FileText, Receipt, Wallet, Building2, Loader2, Info, ChevronDown, Pill } from 'lucide-react';
import { useState, useEffect, useMemo, useCallback, useRef, type ReactNode } from 'react';
import { Filter } from 'lucide-react';
import { postToWorkflow } from '@/lib/api';
import {
  applyPaymentWorkflowBillResponseToWindow,
  postPaymentWorkflow,
  runGenerateBillPreviewInNewTab,
  runConsolidatedBillPreviewInNewTab,
} from '@/lib/paymentWorkflow';
import { cn } from '@/lib/utils';
import {
  billListIncludesWorkOrder,
  clearPaymentSummaryNeedsRefresh,
  markPaymentSummaryNeedsRefresh,
  readPaymentSummaryNeedsRefresh,
} from '@/lib/paymentSummaryRefresh';
import AdvancePaymentDialog from '@/components/billing/AdvancePaymentDialog';
import SpecialDiscountDialog from '@/components/billing/SpecialDiscountDialog';
import PharmacyBillsSelectModal, {
  type BillSelectionModalMode,
  type PharmacyBillRow,
} from '@/components/billing/PharmacyBillsSelectModal';
import { AddBillItemsModal } from '@/components/billing/AddBillItemsModal';
import { PaymentDetailsDialog } from '@/components/payment/PaymentDetailsDialog';
import type { MedicineItem, PaymentData } from '@/components/payment/types';
import type { WorkOrderDetailsParsed } from '@/lib/workOrderWorkflow';

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Popover, PopoverTrigger, PopoverContent } from '@/components/ui/popover';
import { HoverCard, HoverCardContent, HoverCardTrigger } from '@/components/ui/hover-card';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from '@/components/ui/dropdown-menu';
import {
  extractFilePreviewFromWorkflowData,
  isNoConsolidatedBillRows,
  normalizeWorkflowRows,
} from '@/lib/workflowFilePreview';
import IndentDetailsDialog from '@/components/appointments/IndentDetailsDialog';
import {
  fetchIndentsForDeal,
  fetchIndentDetails,
  parseIndentsFromGetIndentsResponse,
  parseGetIndentDetailsResponse,
} from '@/lib/indentWorkflow';
import { toast } from 'sonner';
import { formatPaymentSectionDisplay } from '@/lib/paymentReportWorkflow';
import { formatPatientAge } from '@/lib/patientAge';
import { formatPatientListName } from '@/lib/patientDisplay';
import { formatPaymentOverviewDateTime } from '@/lib/paymentDateTime';

const APPOINTMENT_SUMMARY_WF = 'wf-appointmentsummarydetails';

/** Parse stringified bill arrays from workflow row (pharmacy or consolidate list). */
function parseBillRowsFromWorkflowFirstRow(row: any): PharmacyBillRow[] {
  if (!row || typeof row !== 'object') return [];
  const candidateKeys = ['PharmacyBills', 'ConsolidateBills', 'WorkOrderBills', 'Bills'];
  for (const k of candidateKeys) {
    const raw = row[k];
    if (typeof raw !== 'string' || !raw.trim()) continue;
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed as PharmacyBillRow[];
    } catch {
      /* try next key */
    }
  }
  return [];
}

const formatInr = (n: number | string | undefined) => {
  const v = Number(n);
  if (Number.isNaN(v)) return '₹0.00';
  return `₹${v.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

/**
 * `getAppointmentSummary` may return totals inside a stringified `Values` array on the first row.
 * Merge parsed fields onto the row so `BalanceAmount`, `AdvanceAmount`, etc. are available at top level.
 */
function mergeAppointmentSummaryRow(row: unknown): Record<string, unknown> | null {
  if (!row || typeof row !== 'object') return null;
  const r = row as Record<string, unknown>;
  const valuesRaw = r.Values ?? r.values;
  if (typeof valuesRaw !== 'string' || !valuesRaw.trim()) return r;
  try {
    const parsed = JSON.parse(valuesRaw) as unknown;
    const first = Array.isArray(parsed) && parsed.length > 0 ? (parsed[0] as Record<string, unknown>) : (parsed as Record<string, unknown>);
    if (first && typeof first === 'object') {
      return { ...r, ...first };
    }
  } catch {
    /* keep raw row */
  }
  return r;
}

function isSplitPaymentMode(mode: unknown): boolean {
  return String(mode ?? '')
    .toLowerCase()
    .replace(/\s+/g, '') === 'splitpayment';
}

function splitTenderLinesFromRecord(record: Record<string, unknown>) {
  return [
    { key: 'cash', label: 'By Cash', value: Number(record.CashPaid) || 0 },
    { key: 'advance', label: 'From Advance', value: Number(record.AdjustedFromAdvancePaid) || 0 },
    { key: 'card', label: 'By Card', value: Number(record.CreditPaid) || 0 },
    { key: 'upi', label: 'By UPI', value: Number(record.UPIPaid) || 0 },
    { key: 'bank', label: 'By Bank', value: Number(record.BankPaid) || 0 },
    { key: 'insurance', label: 'By Insurance', value: Number(record.InsurancePaid) || 0 },
  ];
}

function SplitTenderBreakdown({
  lines,
  total,
}: {
  lines: { key: string; label: string; value: number }[];
  total: number;
}) {
  const dotColor: Record<string, string> = {
    cash: 'bg-amber-500',
    card: 'bg-blue-500',
    upi: 'bg-green-500',
    bank: 'bg-purple-500',
    insurance: 'bg-cyan-500',
    advance: 'bg-slate-500'
  };

  return (
    <div className="w-full">
      <div className="flex items-center justify-between mb-3">
        <h4 className="text-sm font-bold text-slate-800">Payment breakdown</h4>
      </div>
      <div className="space-y-2.5">
        {lines.map(({ key, label, value }) =>
          value > 0 ? (
            <div key={key} className="flex items-center justify-between text-sm">
              <div className="flex items-center gap-2">
                <span className={cn('h-2 w-2 rounded-full', dotColor[key] || 'bg-slate-300')} />
                <span className="font-medium text-slate-600">{label.replace(/^(By |From )/, '')}</span>
              </div>
              <span className="font-medium text-slate-800 tabular-nums">{formatInr(value)}</span>
            </div>
          ) : null,
        )}
      </div>
      <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-3 text-sm">
        <span className="font-bold text-slate-800">Total</span>
        <span className="font-bold text-slate-900 tabular-nums">{formatInr(total)}</span>
      </div>
    </div>
  );
}

function DateWithTimeToggle({ dateString }: { dateString: string }) {
  const [showTime, setShowTime] = useState(false);
  if (!dateString || dateString === '—') return <span>—</span>;
  const parts = dateString.split(' ');
  const datePart = parts[0];
  const timePart = parts.slice(1).join(' ');

  if (!timePart) return <span>{dateString}</span>;

  return (
    <div
      className="cursor-pointer hover:text-slate-900 transition-colors inline-flex flex-col items-start min-w-[85px] relative"
      onClick={() => setShowTime(!showTime)}
      title="Click to toggle time"
    >
      <span className="shrink-0 leading-tight">{datePart}</span>
      {showTime && (
        <span className="absolute top-full mt-0.5 left-1/2 -translate-x-1/2 text-slate-400 text-[10px] font-medium bg-slate-100 px-1.5 py-0.5 rounded whitespace-nowrap">
          {timePart}
        </span>
      )}
    </div>
  );
}


/** Advance row: show split tender lines instead of raw `splitPayment` mode string. */
function AdvancePaidAmountColumn({ record }: { record: Record<string, unknown> }) {
  if (isSplitPaymentMode(record.PaymentType)) {
    const lines = splitTenderLinesFromRecord(record);
    const sumParts = lines.reduce((s, l) => s + l.value, 0);
    const totalRaw = Number(record.AdvanceAmount);
    const total = Number.isFinite(totalRaw) ? totalRaw : sumParts;
    return <SplitTenderBreakdown lines={lines} total={total} />;
  }
  return (
    <>
      <p className="text-slate-500">
        Amount: <span className="font-semibold text-slate-800">{formatInr(record.AdvanceAmount as number | string)}</span>
      </p>
      <p className="text-slate-500 mt-1">
        Mode:{' '}
        <span className="font-medium text-slate-800">{String(record.PaymentType ?? '-')}</span>
      </p>
    </>
  );
}

/** Payment history row: `PaymentMode` may be `splitPayment` with per-tender amounts. */
function PaymentHistoryPaymentColumn({ record }: { record: Record<string, unknown> }) {
  const mode = record.PaymentMode ?? record.mode;
  const advanceAdj = Number(record.AdjustedFromAdvancePaid) || 0;
  if (isSplitPaymentMode(mode)) {
    const lines = splitTenderLinesFromRecord(record);
    const sumParts = lines.reduce((s, l) => s + l.value, 0);
    const totalRaw = Number(record.AmountPaid);
    const total = Number.isFinite(totalRaw) ? totalRaw : sumParts;
    return (
      <>
        <SplitTenderBreakdown lines={lines} total={total} />
      </>
    );
  }
  return (
    <>
      {advanceAdj > 0 ? (
        <p className="text-slate-500">
          From Advance:{' '}
          <span className="font-medium text-slate-800 tabular-nums">{formatInr(advanceAdj)}</span>
        </p>
      ) : null}
      <p className="text-slate-500">
        Amount: <span className="font-semibold text-slate-800">{formatInr(record.AmountPaid as number | string)}</span>
      </p>
      <p className="text-slate-500 mt-1">
        Mode: <span className="font-medium text-slate-800">{String(mode ?? '-')}</span>
      </p>
    </>
  );
}

/** Payment history / receipt: show payment id, not IP/OP visit number. */
function formatPaymentHistoryBillNo(p: Record<string, unknown>): string {
  const pg = p.Payment_GDID ?? p.paymentGDID;
  if (pg != null && String(pg).trim() !== '') return String(pg).trim();
  return '-';
}

const isPendingStatus = (status: string) => {
  const s = (status || '').toLowerCase();
  return s.includes('not') || s.includes('pending') || s.includes('partial');
};

/** Per-row payment id for Bill List "Bill No:" — prefer unique {@link Payment_GDID} over shared consolidate number. */
function formatBillListNumberDisplay(b: Record<string, unknown>): string {
  const pg = b.Payment_GDID ?? b.paymentGDID;
  if (pg != null && String(pg).trim() !== '') return String(pg).trim();
  const c = b.ConsolidateBillNumber ?? b.consolidateBillNumber;
  if (c != null && String(c).trim() !== '') return String(c).trim();
  return '-';
}

/** Bill list header: e.g. `SaleID (97)` from ReferenceType + ReferenceID */
function formatBillReferenceLabel(b: { ReferenceType?: string; ReferenceID?: string; referenceID?: string; referenceType?: string; rowID?: string }) {
  const refType = String(b.ReferenceType ?? b.referenceType ?? '').trim();
  const refIdRaw = b.ReferenceID ?? b.referenceID ?? b.rowID;
  const refId = refIdRaw != null && String(refIdRaw).trim() !== '' ? String(refIdRaw).trim() : '';
  const displayType = formatPaymentSectionDisplay(refType) || refType;
  if (refType && refId) return `${displayType} (${refId})`;
  if (refId) return refId;
  return '-';
}

/** Pharmacy / retail sale / sales return rows — no in-app “View Bill” / Edit Bill for these. */
function isSaleIdBill(b: { ReferenceType?: string; referenceType?: string }) {
  const refType = String(b.ReferenceType ?? b.referenceType ?? '').trim().toLowerCase();
  if (refType.startsWith('saleid') || refType.startsWith('sales return') || refType.startsWith('salesreturn')) return true;
  const label = formatBillReferenceLabel(b).trim().toLowerCase();
  return label.startsWith('saleid') || label.startsWith('pharmacy') || label.startsWith('sales return') || label.startsWith('salesreturn');
}

/** Determine if a bill row is a sales return. */
function isSalesReturnBill(b: { ReferenceType?: string; ReferenceID?: string; referenceID?: string; referenceType?: string; rowID?: string }) {
  const refType = String(b.ReferenceType ?? b.referenceType ?? '').trim().toLowerCase();
  if (refType.startsWith('sales return') || refType.startsWith('salesreturn')) return true;
  const label = formatBillReferenceLabel(b).trim().toLowerCase();
  return label.startsWith('sales return') || label.startsWith('salesreturn');
}

const WORKFLOW_BILL_PREVIEW_LOADING_HTML =
  '<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width, initial-scale=1.0"/><title>Loading…</title><style>body{margin:0;display:flex;align-items:center;justify-content:center;height:100vh;font-family:Arial,Helvetica,sans-serif;background:#fff;color:#0f172a}.wrap{text-align:center}.spinner{width:32px;height:32px;border:3px solid #cbd5e1;border-top-color:#0ea5e9;border-radius:50%;animation:spin 1s linear infinite;margin:0 auto 12px}@keyframes spin{to{transform:rotate(360deg)}}.desc{color:#334155;font-size:14px}</style></head><body><div class="wrap"><div class="spinner"></div><div class="desc">Preparing preview…</div></div></body></html>';

type WorkflowBillPreviewOpenResult = 'ok' | 'unsupported' | 'blocked';

/** PDF / HTML / base64-in-row — same pipeline as payment receipts (new tab). */
function openWorkflowBinaryOrBillPreview(data: unknown): WorkflowBillPreviewOpenResult {
  const win = window.open('', '_blank');
  if (!win) return 'blocked';
  win.document.open();
  win.document.write(WORKFLOW_BILL_PREVIEW_LOADING_HTML);
  win.document.close();
  const kind = applyPaymentWorkflowBillResponseToWindow(data, win);
  if (kind === 'empty' || kind === 'unsupported') {
    try {
      if (!win.closed) win.close();
    } catch {
      /* ignore */
    }
    return 'unsupported';
  }
  return 'ok';
}

const GENERATED_BILLS_STORAGE_KEY = 'gdoc_generated_bills';

function markBillAsGenerated(invoiceId: string) {
  if (typeof window === 'undefined' || !invoiceId) return;
  try {
    const raw = localStorage.getItem(GENERATED_BILLS_STORAGE_KEY);
    const ids = raw ? JSON.parse(raw) : [];
    if (Array.isArray(ids) && !ids.includes(invoiceId)) {
      localStorage.setItem(GENERATED_BILLS_STORAGE_KEY, JSON.stringify([...ids, invoiceId]));
    }
  } catch (e) {
    console.error('Error marking bill as generated', e);
  }
}

function isBillAlreadyGenerated(invoiceId: string): boolean {
  if (typeof window === 'undefined' || !invoiceId) return false;
  try {
    const raw = localStorage.getItem(GENERATED_BILLS_STORAGE_KEY);
    const ids = raw ? JSON.parse(raw) : [];
    return Array.isArray(ids) && ids.includes(invoiceId);
  } catch {
    return false;
  }
}

const SILENT_SUMMARY_RETRY_MS = 2500;
const SILENT_SUMMARY_MAX_ATTEMPTS = 6;

type PaymentSummaryLocationState = {
  refreshPaymentSummary?: boolean;
  workOrderGdid?: string;
};

const PaymentSummary = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { appointmentId } = useParams();
  const [patientDetails, setPatientDetails] = useState<any>(null);
  const [summaryData, setSummaryData] = useState<any>(null);

  const [billList, setBillList] = useState<any[]>([]);
  const [billNameList, setBillNameList] = useState<any[]>([]);
  const [paymentHistory, setPaymentHistory] = useState<any[]>([]);
  const [advancePaid, setAdvancePaid] = useState<any[]>([]);

  const [loading, setLoading] = useState(true);
  const [headerLoading, setHeaderLoading] = useState(true);
  const [summaryLoading, setSummaryLoading] = useState(true);
  const [billsLoading, setBillsLoading] = useState(true);
  const [paymentsLoading, setPaymentsLoading] = useState(true);
  /** Controls visibility of "View Pharmacy Bill" and "View Consolidate Bill" buttons.
   * Set to true only when the API returns buttonValue === 'show button'. */
  const [showViewBillButtons, setShowViewBillButtons] = useState(false);

  const [billSearch, setBillSearch] = useState('');
  const [paymentSearch, setPaymentSearch] = useState('');
  const [advanceSearch, setAdvanceSearch] = useState('');
  const [activeTab, setActiveTab] = useState<'bills' | 'payments'>('bills');
  /** Which receipt row is loading preview (key from list). */
  const [viewReceiptLoadingKey, setViewReceiptLoadingKey] = useState<string | null>(null);
  const [advanceModalOpen, setAdvanceModalOpen] = useState(false);
  const [specialDiscountModalOpen, setSpecialDiscountModalOpen] = useState(false);
  const [addServiceBillOpen, setAddServiceBillOpen] = useState(false);
  const [refundDialogOpen, setRefundDialogOpen] = useState(false);
  const [refundLoading, setRefundLoading] = useState(false);
  const [collectPaymentDialogOpen, setCollectPaymentDialogOpen] = useState(false);
  const [collectPaymentData, setCollectPaymentData] = useState<PaymentData | null>(null);
  const [collectPaymentGdid, setCollectPaymentGdid] = useState<string>('');
  const [collectSaleId, setCollectSaleId] = useState<string>('');
  const [collectOrgGdid, setCollectOrgGdid] = useState<string>('');
  const [viewPharmacyBillLoading, setViewPharmacyBillLoading] = useState(false);
  const [viewConsolidateBillLoading, setViewConsolidateBillLoading] = useState(false);
  const [getPharmacyBillsLoading, setGetPharmacyBillsLoading] = useState(false);
  const [getConsolidateBillsLoading, setGetConsolidateBillsLoading] = useState(false);
  const [pharmacyPreview, setPharmacyPreview] = useState<{ url: string; fileid?: string } | null>(
    null,
  );
  const [billsSelectModalOpen, setBillsSelectModalOpen] = useState(false);
  const [billsSelectMode, setBillsSelectMode] = useState<BillSelectionModalMode>('pharmacy');
  const [billsSelectList, setBillsSelectList] = useState<PharmacyBillRow[]>([]);
  const [generateBillsSelectLoading, setGenerateBillsSelectLoading] = useState(false);
  /** Bill list row key while `generateBill` preview is loading. */
  const [generateBillRowLoadingKey, setGenerateBillRowLoadingKey] = useState<string | null>(null);

  // Indent details dialog states
  const [indentDetailsOpen, setIndentDetailsOpen] = useState(false);
  const [indentDetailsLoading, setIndentDetailsLoading] = useState(false);
  const [detailsHeader, setDetailsHeader] = useState<any>(null);
  const [detailsItems, setDetailsItems] = useState<any[]>([]);
  const [viewIndentLoading, setViewIndentLoading] = useState(false);

  const processViewBillWorkflowResponse = useCallback(
    (
      data: unknown,
      noBillMessage: string,
      unexpectedError: string,
      options?: { closeBillsSelectModal?: boolean },
    ) => {
      const closeModal = options?.closeBillsSelectModal === true;
      const onPreviewSuccess = () => {
        if (closeModal) setBillsSelectModalOpen(false);
      };

      if (data instanceof ArrayBuffer || data instanceof Uint8Array) {
        const r = openWorkflowBinaryOrBillPreview(data);
        if (r === 'blocked') toast.error('Popup blocked. Please allow popups for this site.');
        else if (r === 'unsupported') toast.error(unexpectedError);
        else {
          onPreviewSuccess();
          toast.success('Bill opened in a new tab.');
        }
        return;
      }
      const preview = extractFilePreviewFromWorkflowData(data);
      if (preview) {
        onPreviewSuccess();
        setPharmacyPreview(preview);
        return;
      }
      const rows = normalizeWorkflowRows(data);
      if (isNoConsolidatedBillRows(rows)) {
        toast.message(noBillMessage);
        return;
      }
      const r = openWorkflowBinaryOrBillPreview(data);
      if (r === 'blocked') toast.error('Popup blocked. Please allow popups for this site.');
      else if (r === 'unsupported') toast.error(unexpectedError);
      else {
        onPreviewSuccess();
        toast.success('Bill opened in a new tab.');
      }
    },
    [],
  );

  /** View Pharmacy Bill — view consolidated pharmacy bill */
  const callViewPharmacyBill = useCallback(async () => {
    if (!appointmentId?.trim()) {
      toast.error('Missing deal for pharmacy bill');
      return;
    }
    setViewPharmacyBillLoading(true);
    try {
      const { error, data } = await postToWorkflow<any>(APPOINTMENT_SUMMARY_WF, {
        action: 'viewPharmacyBill',
        type: 'Pharmacy',
        case: 'ViewConsolidate',
        dna_filter_val: appointmentId.trim(),
      });
      if (error) {
        toast.error(typeof error === 'string' ? error : 'View pharmacy bill failed');
        return;
      }
      processViewBillWorkflowResponse(
        data,
        'Please generate the Consolidated Bill before viewing the Pharmacy Bill.',
        'Please generate the Consolidated Bill before viewing the Pharmacy Bill.',
      );
    } catch (e) {
      console.error('View pharmacy bill error:', e);
      toast.error(e instanceof Error ? e.message : 'View pharmacy bill failed');
    } finally {
      setViewPharmacyBillLoading(false);
    }
  }, [appointmentId, processViewBillWorkflowResponse]);

  /** View Consolidate Bill — view consolidated work order bill (same WF as pharmacy preview). */
  const callViewConsolidatedWorkOrder = useCallback(async () => {
    if (!appointmentId?.trim()) {
      toast.error('Missing deal for consolidated bill');
      return;
    }
    setViewConsolidateBillLoading(true);
    try {
      const { error, data } = await postToWorkflow<any>(APPOINTMENT_SUMMARY_WF, {
        action: 'viewConsolidatedWorkOrder',
        type: 'WorkOrder',
        case: 'ViewConsolidate',
        follow: true,
        dna_filter_key: 'DealID',
        dna_filter_val: appointmentId.trim(),
      });
      if (error) {
        toast.error(typeof error === 'string' ? error : 'View consolidated bill failed');
        return;
      }
      processViewBillWorkflowResponse(
        data,
        'No consolidated bill found. Please generate the bill to preview.',
        'Could not display consolidated bill preview.',
      );
    } catch (e) {
      console.error('View consolidated work order bill error:', e);
      toast.error(e instanceof Error ? e.message : 'View consolidated bill failed');
    } finally {
      setViewConsolidateBillLoading(false);
    }
  }, [appointmentId, processViewBillWorkflowResponse]);

  /** Pharmacy Bill — list pharmacy bills for deal */
  const callGetPharmacyBills = useCallback(async () => {
    if (!appointmentId?.trim()) {
      toast.error('Missing deal ID');
      return;
    }
    setGetPharmacyBillsLoading(true);
    try {
      const { error, data } = await postToWorkflow<any>(APPOINTMENT_SUMMARY_WF, {
        action: 'getPharmacyBills',
        dealID: appointmentId.trim(),
      });
      if (error) {
        toast.error(typeof error === 'string' ? error : 'Could not load pharmacy bills');
        return;
      }
      const rows = normalizeWorkflowRows(data);
      const list = parseBillRowsFromWorkflowFirstRow(rows[0]);
      if (list.length === 0) {
        toast.message('No pharmacy bills found for this patient.');
        return;
      }
      setBillsSelectMode('pharmacy');
      setBillsSelectList(list);
      setBillsSelectModalOpen(true);
    } catch (e) {
      console.error('getPharmacyBills error:', e);
      toast.error(e instanceof Error ? e.message : 'Could not load pharmacy bills');
    } finally {
      setGetPharmacyBillsLoading(false);
    }
  }, [appointmentId]);

  const generatePharmacyConsolidate = useCallback(
    async (checkedIds: string[]) => {
      if (!appointmentId?.trim() || checkedIds.length === 0) return;
      // Build a map of Payment_GDID -> ReferenceID from the bill list
      const refIds = checkedIds.map((id) => {
        const bill = billsSelectList.find((b) => String(b.Payment_GDID) === id);
        const ref = bill ? (bill.ReferenceID ?? bill.referenceID ?? '') : '';
        return String(ref).trim();
      });
      const refsParam = refIds.some((r) => r) ? `&refs=${refIds.join(',')}` : '';
      navigate(`/payments/${appointmentId}/consolidate-bill?mode=pharmacy&bills=${checkedIds.join(',')}${refsParam}`);
      setBillsSelectModalOpen(false);
    },
    [appointmentId, navigate, billsSelectList],
  );



  const generateConsolidateBill = useCallback(
    async (checkedIds: string[]) => {
      if (!appointmentId?.trim() || checkedIds.length === 0) return;

      const orgGdid = String((billsSelectList[0] as any)?.Organization_GDID || patientDetails?.Organization_GDID || '');

      try {
        await runConsolidatedBillPreviewInNewTab(
          appointmentId,
          orgGdid,
          checkedIds.join(',')
        );
        setBillsSelectModalOpen(false);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Failed to generate consolidated bill');
      }
    },
    [appointmentId, billsSelectList, patientDetails],
  );

  const fetchSummary = useCallback(async (opts?: { silent?: boolean }) => {
    if (!appointmentId) return { bills: [] as any[] };
    const silent = Boolean(opts?.silent);
    if (!silent) {
      setLoading(true);
      setHeaderLoading(true);
      setSummaryLoading(true);
      setBillsLoading(true);
      setPaymentsLoading(true);
    }

    const parseData = (res: any, key: string) => {
      if (res?.data && Array.isArray(res.data) && res.data.length > 0) {
        const rawStr = res.data[0]?.[key];
        if (rawStr) {
          try {
            const parsed = JSON.parse(rawStr);
            if (Array.isArray(parsed)) {
              return parsed.filter(
                (item) => item && typeof item === 'object' && !Array.isArray(item),
              );
            }
            return [];
          } catch (e) {
            console.error(`Error parsing ${key}`, e);
          }
        }
      }
      return [];
    };

    // 1. Patient Header Details (typically fastest, ~150-200ms)
    const headerPromise = postToWorkflow<any>(APPOINTMENT_SUMMARY_WF, {
      action: 'getDealHeader',
      DealID: appointmentId,
    })
      .then((headerResponse) => {
        if (headerResponse.data && Array.isArray(headerResponse.data) && headerResponse.data.length > 0) {
          const rawDetails = headerResponse.data[0]?.PatientDetails;
          if (rawDetails) {
            try {
              const parsed = JSON.parse(rawDetails);
              if (Array.isArray(parsed) && parsed.length > 0) {
                setPatientDetails(parsed[0]);
              }
            } catch (e) {
              console.error('Error parsing PatientDetails', e);
            }
          }
          const bv = String(headerResponse.data[0]?.buttonValue ?? '').trim().toLowerCase();
          setShowViewBillButtons(bv === 'show button');
        }
      })
      .catch((err) => {
        console.error('Error fetching deal header', err);
      })
      .finally(() => {
        if (!silent) setHeaderLoading(false);
      });

    // 2. Appointment Summary (category totals & financial breakdown)
    const summaryPromise = postToWorkflow<any>(APPOINTMENT_SUMMARY_WF, {
      action: 'getAppointmentSummary',
      data: `DealID_viz_${appointmentId}`,
    })
      .then((summaryResponse) => {
        if (summaryResponse.data && Array.isArray(summaryResponse.data) && summaryResponse.data.length > 0) {
          const merged = mergeAppointmentSummaryRow(summaryResponse.data[0]);
          setSummaryData(merged ?? summaryResponse.data[0]);
        }
      })
      .catch((err) => {
        console.error('Error fetching appointment summary', err);
      })
      .finally(() => {
        if (!silent) setSummaryLoading(false);
      });

    // 3. Bill List (bills table rows)
    let resolvedBills: any[] = [];
    const billPromise = postToWorkflow<any>('wf-appointmentsummarybilllist', {
      action: 'getBillList',
      DealID: appointmentId,
    })
      .then((billRes) => {
        const bills = parseData(billRes, 'BillList');
        const billNames = parseData(billRes, 'BillName');

        for (const bill of bills) {
          const pgId = String(bill.Payment_GDID ?? bill.paymentGDID ?? '').trim();
          if (!pgId) continue;
          const matching = billNames.filter(
            (n: any) =>
              String(n.InvoiceNumber ?? n.invoiceNumber ?? n.Payment_GDID ?? n.paymentGDID ?? '').trim() ===
              pgId,
          );
          if (matching.length > 0) {
            bill._billNameEntries = matching;
          }
        }

        resolvedBills = bills;
        setBillList(bills);
        setBillNameList(billNames);
      })
      .catch((err) => {
        console.error('Error fetching bill list', err);
      })
      .finally(() => {
        if (!silent) setBillsLoading(false);
      });

    // 4 & 5. Payment History & Advance Paid (payments tab)
    const historyPromise = postToWorkflow<any>('wf-appointmentsummarypaymenthistory', {
      action: 'getPaymentHistory',
      DealID: appointmentId,
    })
      .then((historyRes) => {
        setPaymentHistory(parseData(historyRes, 'PaymentHistory'));
      })
      .catch((err) => {
        console.error('Error fetching payment history', err);
      });

    const advancePromise = postToWorkflow<any>('wf-appointmentsummaryadvancepaid', {
      action: 'getAdvancePaid',
      DealID: appointmentId,
    })
      .then((advanceRes) => {
        setAdvancePaid(parseData(advanceRes, 'AdvanceAmount'));
      })
      .catch((err) => {
        console.error('Error fetching advance paid', err);
      });

    const paymentsPromise = Promise.allSettled([historyPromise, advancePromise]).finally(() => {
      if (!silent) setPaymentsLoading(false);
    });

    try {
      await Promise.allSettled([headerPromise, summaryPromise, billPromise, paymentsPromise]);
      return { bills: resolvedBills };
    } catch (err) {
      console.error('Error fetching payment summary', err);
      return { bills: [] as any[] };
    } finally {
      if (!silent) setLoading(false);
    }
  }, [appointmentId]);

  const silentRefreshAbortRef = useRef(0);

  useEffect(() => {
    if (!appointmentId) return;

    const runId = ++silentRefreshAbortRef.current;
    const navState = (location.state ?? {}) as PaymentSummaryLocationState;
    const pending = readPaymentSummaryNeedsRefresh(appointmentId);
    const workOrderGdid = String(navState.workOrderGdid ?? pending?.workOrderGdid ?? '').trim();
    const needsSilentRefresh = Boolean(navState.refreshPaymentSummary || pending);

    if (navState.refreshPaymentSummary) {
      navigate(
        { pathname: location.pathname, search: location.search, hash: location.hash },
        { replace: true, state: {} },
      );
    }

    const sleep = (ms: number) =>
      new Promise<void>((resolve) => {
        window.setTimeout(resolve, ms);
      });

    void (async () => {
      const first = await fetchSummary();
      if (silentRefreshAbortRef.current !== runId) return;
      if (!needsSilentRefresh) return;

      const alreadyListed =
        workOrderGdid.length > 0 && billListIncludesWorkOrder(first.bills, workOrderGdid);

      // Bill row already present — charges/totals may still lag; one silent refresh, no spinner.
      if (alreadyListed) {
        await fetchSummary({ silent: true });
        if (silentRefreshAbortRef.current !== runId) return;
        clearPaymentSummaryNeedsRefresh(appointmentId);
        return;
      }

      // New/updated bill not in list yet — poll silently until it appears or attempts run out.
      for (let attempt = 0; attempt < SILENT_SUMMARY_MAX_ATTEMPTS; attempt++) {
        await sleep(SILENT_SUMMARY_RETRY_MS);
        if (silentRefreshAbortRef.current !== runId) return;

        const next = await fetchSummary({ silent: true });
        if (silentRefreshAbortRef.current !== runId) return;

        if (workOrderGdid) {
          if (billListIncludesWorkOrder(next.bills, workOrderGdid)) {
            clearPaymentSummaryNeedsRefresh(appointmentId);
            return;
          }
        } else if (attempt >= 1) {
          clearPaymentSummaryNeedsRefresh(appointmentId);
          return;
        }
      }

      clearPaymentSummaryNeedsRefresh(appointmentId);
    })();

    return () => {
      silentRefreshAbortRef.current += 1;
    };
    // Intentionally only re-run when deal changes / fetchSummary identity changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- location.state read once on mount for refresh handoff
  }, [appointmentId, fetchSummary]);

  /** Resolve the display label for a bill row — checks multiple sources for WorkOrder types. */
  const resolveBillLabel = useCallback(
    (b: Record<string, unknown>): string => {
      const refType = String(b.ReferenceType ?? b.referenceType ?? '').trim().toLowerCase();
      const isWorkOrderType = refType === 'workorder' || refType === 'work order';
      if (!isWorkOrderType) return formatBillReferenceLabel(b as any);
      const baseLabel = (() => {
        if (
          b.IsDiscount === true ||
          b.IsDiscount === 1 ||
          String(b.IsDiscount).trim() === '1' ||
          String(b.IsDiscount).trim().toLowerCase() === 'true' ||
          (typeof b.Items === 'string' && b.Items.includes('DISC-001')) ||
          (typeof b.items === 'string' && b.items.includes('DISC-001'))
        ) {
          return 'Special Discount';
        }
        return null;
      })();

      const labelFromEntries = (entries: any[]): string | null => {
        if (entries.length === 0) return null;

        const isDiscount = entries.some((e: any) =>
          String(e.Category ?? '').trim().toLowerCase() === 'discount' ||
          String(e.ItemType ?? '').trim().toLowerCase() === 'discount' ||
          e.IsDiscount
        );
        if (isDiscount) return 'Special Discount';

        const itemTypes = entries.map((e: any) => String(e.ItemType ?? '').trim().toLowerCase());
        const hasLabTest = itemTypes.some((t) => t === 'lab test');
        const hasOther = itemTypes.some((t) => t !== 'lab test');
        if (hasLabTest && hasOther) return 'Work Order & Lab Order';
        if (hasLabTest) return 'Lab Order';
        return 'Work Order';
      };
      let resolvedLabel: string | null = baseLabel;

      if (!resolvedLabel) {
        // Strategy 1: Use _billNameEntries merged onto the bill row at parse time
        const embedded = b._billNameEntries;
        if (Array.isArray(embedded) && embedded.length > 0) {
          resolvedLabel = labelFromEntries(embedded);
        }
      }

      // Strategy 2: Search billNameList by matching IDs
      if (!resolvedLabel || resolvedLabel === 'WorkOrder') {
        const billIds = [
          b.Payment_GDID, b.paymentGDID,
          b.InvoiceNumber, b.invoiceNumber,
          b.ConsolidateBillNumber, b.consolidateBillNumber,
        ]
          .filter((v) => v != null && String(v).trim() !== '')
          .map((v) => String(v).trim());

        const matchingEntries = billNameList.filter((entry: any) => {
          const entryIds = [
            entry.Payment_GDID, entry.paymentGDID,
            entry.InvoiceNumber, entry.invoiceNumber,
          ]
            .filter((v: unknown) => v != null && String(v).trim() !== '')
            .map((v: unknown) => String(v).trim());
          return entryIds.some((eid: string) => billIds.includes(eid));
        });

        if (matchingEntries.length > 0) {
          resolvedLabel = labelFromEntries(matchingEntries);
        }
      }

      // Strategy 3: Check the bill row's own BillName field (if backend embeds it)
      if (!resolvedLabel || resolvedLabel === 'WorkOrder') {
        const billNameRaw = b.BillName ?? b.billName;
        if (typeof billNameRaw === 'string' && billNameRaw.trim()) {
          try {
            const parsed = JSON.parse(billNameRaw);
            const entries = Array.isArray(parsed) ? parsed : [];
            if (entries.length > 0) {
              resolvedLabel = labelFromEntries(entries);
            }
          } catch { /* ignore parse errors */ }
        }
      }

      const label = resolvedLabel || 'WorkOrder';
      if (label === 'Special Discount') {
        return label;
      }
      const refId = String(b.ReferenceID ?? b.referenceID ?? b.rowID ?? '').trim();
      return refId ? `${label} (${refId})` : label;
    },
    [billNameList],
  );

  const filteredBills = useMemo(() => {
    const q = billSearch.trim().toLowerCase();
    const list = !q
      ? billList
      : billList.filter((b) => {
        const id = String(b.ReferenceID ?? b.rowID ?? '').toLowerCase();
        const consolidateNo = String(b.ConsolidateBillNumber ?? '').toLowerCase();
        const paymentGdid = String(b.Payment_GDID ?? b.paymentGDID ?? '').toLowerCase();
        const refType = String(b.ReferenceType ?? b.referenceType ?? '').toLowerCase();
        const label = formatBillReferenceLabel(b).toLowerCase();
        const resolvedLabel = resolveBillLabel(b as Record<string, unknown>).toLowerCase();
        return (
          id.includes(q) ||
          consolidateNo.includes(q) ||
          paymentGdid.includes(q) ||
          refType.includes(q) ||
          label.includes(q) ||
          resolvedLabel.includes(q)
        );
      });

    return [...list].sort((a, b) => {
      const getPriority = (item: any) => {
        const lbl = resolveBillLabel(item as Record<string, unknown>).toLowerCase();
        if (lbl.startsWith('work order & lab order')) return 2;
        if (lbl.startsWith('work order')) return 1;
        if (lbl.startsWith('lab order')) return 3;
        return 4;
      };

      const priorityA = getPriority(a);
      const priorityB = getPriority(b);

      if (priorityA !== priorityB) {
        return priorityA - priorityB;
      }

      const dateA = String(a.CreatedOn || '');
      const dateB = String(b.CreatedOn || '');

      // Fallback to Bill No if dates are identical or missing
      if (dateA === dateB) {
        const numA = formatBillListNumberDisplay(a as Record<string, unknown>);
        const numB = formatBillListNumberDisplay(b as Record<string, unknown>);
        if (numA !== '-' || numB !== '-') {
          return numB.localeCompare(numA, undefined, { numeric: true, sensitivity: 'base' });
        }
        return 0;
      }

      return dateB.localeCompare(dateA);
    });
  }, [billList, billSearch, resolveBillLabel]);

  const filteredPayments = useMemo(() => {
    const q = paymentSearch.trim().toLowerCase();
    if (!q) return paymentHistory;
    return paymentHistory.filter((p) => {
      const receipt = String(p.Receipt_ID ?? p.ReferenceID ?? '').toLowerCase();
      const bill = String(p.IPNumber ?? p.billNo ?? '').toLowerCase();
      const payGdid = String(p.Payment_GDID ?? p.paymentGDID ?? '').toLowerCase();
      return receipt.includes(q) || bill.includes(q) || payGdid.includes(q);
    });
  }, [paymentHistory, paymentSearch]);

  const filteredAdvances = useMemo(() => {
    const q = advanceSearch.trim().toLowerCase();
    if (!q) return advancePaid;
    return advancePaid.filter((a) => String(a.PID ?? '').toLowerCase().includes(q));
  }, [advancePaid, advanceSearch]);

  /** Same sale/work-order context as generate bill when available (first bill row). */
  const receiptWorkflowSaleId = useMemo(() => {
    const first = billList[0];
    if (!first) return '';
    const wo = first.ReferenceID ?? first.referenceID ?? first.rowID;
    return wo != null && String(wo).trim() !== '' ? String(wo).trim() : '';
  }, [billList]);

  const handleViewReceipt = useCallback(
    async (
      source: 'paymentHistory' | 'advancePaid',
      receiptId: string | number | undefined | null,
      loadingKey: string,
    ) => {
      const RECEIPT_RETRY_MAX = 5;
      const RECEIPT_FIRST_RETRY_MS = 5000;
      const RECEIPT_SUBSEQUENT_RETRY_MS = 3000;

      const id = receiptId != null ? String(receiptId).trim() : '';
      if (!id || id === '-') {
        toast.error('Invalid receipt.');
        return;
      }
      const newWindow = window.open('', '_blank');
      if (!newWindow) {
        toast.error('Popup blocked. Please allow popups for this site.');
        return;
      }
      setViewReceiptLoadingKey(loadingKey);
      const loadingHtml =
        '<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width, initial-scale=1.0"/><title>Loading Receipt…</title><style>body{margin:0;display:flex;align-items:center;justify-content:center;height:100vh;font-family:Arial,Helvetica,sans-serif;background:#fff;color:#0f172a}.wrap{text-align:center}.spinner{width:32px;height:32px;border:3px solid #cbd5e1;border-top-color:#0ea5e9;border-radius:50%;animation:spin 1s linear infinite;margin:0 auto 12px}@keyframes spin{to{transform:rotate(360deg)}}.desc{color:#334155;font-size:14px}</style></head><body><div class="wrap"><div class="spinner"></div><div class="desc">Preparing your receipt…</div></div></body></html>';
      newWindow.document.open();
      newWindow.document.write(loadingHtml);
      newWindow.document.close();

      const escapeHtmlLite = (s: string) =>
        s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

      const saleId = receiptWorkflowSaleId;
      const paymentMode = '';

      try {
        const payload: Record<string, unknown> =
          source === 'paymentHistory'
            ? {
              action: 'viewPaymentHistoryReceipt',
              Receipt_ID: id,
              saleId,
              paymentMode,
            }
            : {
              action: 'viewAdvancePaidReceipt',
              PID: id,
              saleId,
              paymentMode,
            };

        // Retry loop: first attempt fires immediately, then retries with delays
        // (5s for first retry, 3s for each subsequent) while the spinner stays visible.
        let lastError = '';
        let receiptData: any = undefined;
        for (let attempt = 0; attempt <= RECEIPT_RETRY_MAX; attempt++) {
          // If the user closed the receipt tab, stop retrying
          if (newWindow.closed) return;

          if (attempt > 0) {
            const delayMs = attempt === 1 ? RECEIPT_FIRST_RETRY_MS : RECEIPT_SUBSEQUENT_RETRY_MS;
            await new Promise<void>((resolve) => setTimeout(resolve, delayMs));
            if (newWindow.closed) return;
          }

          const res = await postPaymentWorkflow<any>(payload);
          if (!res.error) {
            receiptData = res.data;
            break;
          }

          lastError = typeof res.error === 'string' ? res.error : 'Receipt request failed';
          // Non-retriable errors (auth / session expired) → fail immediately
          if (res.retriable === false) {
            throw new Error(lastError);
          }
          // Otherwise continue retrying…
        }

        if (!receiptData) {
          throw new Error(lastError || 'Receipt not available. Please try again later.');
        }

        const kind = applyPaymentWorkflowBillResponseToWindow(receiptData, newWindow);
        if (kind === 'empty' || kind === 'unsupported') {
          throw new Error('No printable content or URL returned from server');
        }
        toast.success(
          kind === 'pdf' ? 'Receipt PDF opened in a new tab.' : 'Receipt opened in a new tab.',
        );
      } catch (e) {
        console.error('View receipt error:', e);
        const msg = e instanceof Error ? e.message : 'Failed to load receipt.';
        toast.error(msg);
        try {
          if (newWindow && !newWindow.closed) {
            const errorHtml = `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width, initial-scale=1.0"/><title>Receipt Error</title><style>body{margin:0;display:flex;align-items:center;justify-content:center;height:100vh;font-family:Arial,Helvetica,sans-serif;background:#fff;color:#991b1b}.wrap{text-align:center;max-width:560px;padding:16px}.btn{appearance:none;border:1px solid #cbd5e1;background:#fff;color:#0f172a;padding:8px 12px;border-radius:6px;cursor:pointer;font-size:14px;margin-top:12px}.btn:hover{background:#f1f5f9}</style></head><body><div class="wrap"><h2 style="margin:0 0 8px">Failed to load receipt</h2><p>${escapeHtmlLite(msg)}</p><button class="btn" onclick="window.close()">Close</button></div></body></html>`;
            newWindow.document.open();
            newWindow.document.write(errorHtml);
            newWindow.document.close();
          }
        } catch {
          /* ignore */
        }
      } finally {
        setViewReceiptLoadingKey(null);
      }
    },
    [receiptWorkflowSaleId],
  );

  const handleGenerateBillFromSummaryRow = useCallback(
    async (b: Record<string, unknown>, rowKey: string) => {
      const invoiceId = String(b.Payment_GDID ?? b.paymentGDID ?? '').trim();
      const woRaw =
        b.WorkOrder_GDID ??
        b.workOrder_GDID ??
        b.ReferenceID ??
        b.referenceID ??
        b.rowID;
      const saleId = woRaw != null && String(woRaw).trim() !== '' ? String(woRaw).trim() : '';

      if (!invoiceId) {
        toast.error('Missing payment id for this bill.');
        return;
      }

      setGenerateBillRowLoadingKey(rowKey);
      const escapeHtmlLite = (s: string) =>
        s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

      const alreadyGenerated = isBillAlreadyGenerated(invoiceId);

      try {
        const kind = await runGenerateBillPreviewInNewTab(
          invoiceId,
          saleId,
          undefined,
          alreadyGenerated ? { fileexists: 'true' } : {},
        );

        if (!alreadyGenerated) {
          markBillAsGenerated(invoiceId);
        }

        toast.success(
          kind === 'pdf' ? 'PDF invoice opened in a new tab.' : 'Invoice opened in a new tab.',
        );
      } catch (e: unknown) {
        console.error('Generate bill from summary error:', e);
        const msg = e instanceof Error ? e.message : 'Failed to generate bill.';
        toast.error(msg);
        try {
          const win = window.open('', '_blank');
          if (win) {
            const errorHtml = `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width, initial-scale=1.0"/><title>Invoice Error</title><style>body{margin:0;display:flex;align-items:center;justify-content:center;height:100vh;font-family:Arial,Helvetica,sans-serif;background:#fff;color:#991b1b}.wrap{text-align:center;max-width:560px;padding:16px}.btn{appearance:none;border:1px solid #cbd5e1;background:#fff;color:#0f172a;padding:8px 12px;border-radius:6px;cursor:pointer;font-size:14px;margin-top:12px}.btn:hover{background:#f1f5f9}</style></head><body><div class="wrap"><h2 style="margin:0 0 8px">Failed to load invoice</h2><p>${escapeHtmlLite(msg)}</p><button class="btn" onclick="window.close()">Close</button></div></body></html>`;
            win.document.open();
            win.document.write(errorHtml);
            win.document.close();
          }
        } catch {
          /* ignore */
        }
      } finally {
        setGenerateBillRowLoadingKey(null);
      }
    },
    [],
  );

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

  const patientCardFullName = patientDetails
    ? formatPatientListName({
      title: patientDetails.Title != null ? String(patientDetails.Title) : '',
      name:
        [patientDetails.PatientName, patientDetails.PatientSurname].filter(Boolean).join(' ').trim() ||
        (patientDetails.Name != null ? String(patientDetails.Name) : '') ||
        '—',
    })
    : '—';

  const patientCardGender = patientDetails?.Gender
    ? String(patientDetails.Gender).charAt(0).toUpperCase() + String(patientDetails.Gender).slice(1)
    : '—';

  const patientCardAge =
    patientDetails && patientDetails.Age !== undefined && patientDetails.Age !== ''
      ? formatPatientAge(
        {
          ageType: patientDetails.AgeType,
          age: patientDetails.Age,
          month: patientDetails.Month,
          days: patientDetails.Days,
        },
        'long',
      )
      : '—';

  const patientCardIdUhid =
    patientDetails?.Patient_GDID != null && String(patientDetails.Patient_GDID).trim() !== ''
      ? String(patientDetails.Patient_GDID)
      : patientDetails?.UHID != null && String(patientDetails.UHID).trim() !== ''
        ? String(patientDetails.UHID)
        : patientDetails?.ContactPhoneNumber != null && String(patientDetails.ContactPhoneNumber).trim() !== ''
          ? String(patientDetails.ContactPhoneNumber)
          : '—';

  const visitCategory =
    patientDetails?.AppointmentType != null && String(patientDetails.AppointmentType).trim() !== ''
      ? String(patientDetails.AppointmentType)
      : '—';

  const patientCardHeaderSubtitle =
    visitCategory !== '—' ? `${visitCategory} record · active visit` : 'Clinical record · active visit';

  const patientCardAgeShort =
    patientDetails && patientDetails.Age !== undefined && patientDetails.Age !== ''
      ? formatPatientAge(
        {
          ageType: patientDetails.AgeType,
          age: patientDetails.Age,
          month: patientDetails.Month,
          days: patientDetails.Days,
        },
        'short',
      )
      : '—';



  const isInpatient = visitCategory.toLowerCase().includes('inpatient');
  const ipOpLabel = isInpatient ? 'IP Number' : 'OP Number';

  const patientCardDoctor = (() => {
    const raw = String(patientDetails?.RefferedTo_NetworkName ?? '').trim();
    return raw || '—';
  })();

  const patientCardRoomBed = (() => {
    const category = String(patientDetails?.AdmissionCategory ?? '').trim();
    const room = String(patientDetails?.RoomNumber ?? '').trim();
    const bed = String(patientDetails?.BedNumber ?? '').trim();

    const parts: string[] = [];
    if (category) parts.push(category);
    if (room) parts.push(room);
    const base = parts.join('/');

    if (base && bed) return `${base} / Bed ${bed}`;
    if (base) return base;
    if (bed) return `Bed ${bed}`;
    return '—';
  })();

  const patientCardAdmissionDate = (() => {
    const raw = String(patientDetails?.AdmissionDate ?? '').trim();
    if (!raw) return '—';
    const formatted = formatPaymentOverviewDateTime(raw);
    const displayStr = formatted || raw;
    return displayStr.split(' ')[0];
  })();

  const modalPatientId =
    patientDetails?.Patient_GDID != null && patientDetails.Patient_GDID !== ''
      ? String(patientDetails.Patient_GDID)
      : appointmentId ?? '—';
  const modalPatientLabel =
    patientCardFullName !== '—' ? `${patientCardFullName} (${modalPatientId})` : `Patient (${modalPatientId})`;
  const pad2 = (n: number) => String(n).padStart(2, '0');
  const _now = new Date();
  const modalDateTime = `${pad2(_now.getDate())}-${pad2(_now.getMonth() + 1)}-${_now.getFullYear()} ${pad2(_now.getHours())}:${pad2(_now.getMinutes())}:${pad2(_now.getSeconds())}`;

  const discountNum =
    Number(summaryData?.DiscountAmount ?? summaryData?.TotalDiscount ?? summaryData?.totalDiscount) || 0;
  const subtotalVal = formatInr(summaryData?.Subtotal);
  const discountDisplay = discountNum > 0 ? `-${formatInr(discountNum)}` : formatInr(0);
  /** Advance collected — API may send `AdvanceAmountt` (typo). */
  const advanceCollectedRaw =
    summaryData?.AdvanceAmount ?? summaryData?.AdvanceAmountt ?? summaryData?.advanceAmount;

  const totalAdvCollected =
    advancePaid.reduce((sum, a) => sum + (Number(a.AdvanceAmount) || 0), 0) ||
    Number(advanceCollectedRaw) ||
    0;

  const advanceColVal = formatInr(totalAdvCollected);

  // Total advance adjusted / used across payment history or bills
  const totalAdvanceAdjustedFromHistory = paymentHistory.reduce((sum, p) => {
    const adj = Number(p.AdjustedFromAdvancePaid) || Number((p as any).AdvanceUsed) || 0;
    if (adj > 0) return sum + adj;
    const mode = String(p.PaymentMode ?? p.mode ?? '').toLowerCase();
    if (mode === 'advance' || mode === 'adjusted from advance') {
      return sum + (Number(p.AmountPaid) || 0);
    }
    return sum;
  }, 0);

  /**
   * Remaining advance wallet: check summaryData, advancePaid list balances, or deduct advance used.
   */
  const hasAdvanceAmountBalanceKey =
    summaryData != null &&
    typeof summaryData === 'object' &&
    Object.prototype.hasOwnProperty.call(summaryData, 'AdvanceAmountBalance');

  const advanceBalanceFromList = advancePaid.length > 0
    ? advancePaid.reduce((sum, a) => {
      const bal = a.AdvanceAmountBalance ?? a.BalanceAmount ?? a.advanceAmountBalance;
      if (bal != null && !Number.isNaN(Number(bal))) {
        return sum + Number(bal);
      }
      return sum + (Number(a.AdvanceAmount) || 0);
    }, 0)
    : undefined;

  const availableAdvanceNum = (() => {
    if (hasAdvanceAmountBalanceKey && summaryData?.AdvanceAmountBalance != null) {
      return Number(summaryData.AdvanceAmountBalance) || 0;
    }
    if (
      advanceBalanceFromList !== undefined &&
      advancePaid.some((a) => a.AdvanceAmountBalance != null || a.BalanceAmount != null)
    ) {
      const sumBal = advancePaid.reduce(
        (s, a) => s + (Number(a.AdvanceAmountBalance ?? a.BalanceAmount) || 0),
        0,
      );
      if (sumBal < totalAdvCollected) return sumBal;
    }
    return Math.max(0, totalAdvCollected - totalAdvanceAdjustedFromHistory);
  })();

  const balanceAdvanceVal = formatInr(availableAdvanceNum);
  const refundedAmountRaw =
    patientDetails?.RefundedAmount ?? patientDetails?.refundedAmount ?? summaryData?.RefundedAmount;
  const refundedAmountVal = formatInr(refundedAmountRaw as number | string | undefined);
  const totalBillRaw = summaryData?.TotalAmount ?? summaryData?.Amount;
  const totalBillVal = formatInr(totalBillRaw as number | string | undefined);
  const amountNum = Number(totalBillRaw) || 0;
  const paidNum = Number(summaryData?.PaidAmount) || 0;

  // Recalculate paid amount to account for Sales Return refunds
  const allSalesReturnRefundTotal = billList
    .filter(isSalesReturnBill)
    .reduce((sum, b) => sum + (Number(b.AmountPaid) || 0), 0);

  const pendingSalesReturnRefundTotal = billList
    .filter(isSalesReturnBill)
    .reduce((sum, b) => {
      const statusText = b.PaymentStatus || 'Not Paid';
      const pending = isPendingStatus(statusText);
      const paidLike = !pending && String(statusText).toLowerCase().includes('paid');
      if (paidLike) return sum;
      const refAmt = Math.abs(
        Number(b.AmountPaid) ||
        Number((b as any).RefundAmount) ||
        Number(b.TotalAmount) ||
        Number(b.Amount) ||
        Number(b.SubTotal) ||
        0
      );
      return sum + refAmt;
    }, 0);

  let standardUnpaidTotal = 0;
  let standardOverpaymentTotal = 0;

  billList
    .filter((b) => !isSalesReturnBill(b))
    .forEach((b) => {
      const statusText = b.PaymentStatus || 'Not Paid';
      const pending = isPendingStatus(statusText);
      const remBal = Number(b.RemainingBalance) || 0;
      if (pending) {
        if (remBal > 0.005) {
          standardUnpaidTotal += remBal;
        } else if (remBal < -0.005) {
          standardOverpaymentTotal += Math.abs(remBal);
        }
      } else if (remBal < -0.005) {
        // Also count overpayment on paid-full bills (e.g. bill was ₹200 but ₹400 was paid)
        standardOverpaymentTotal += Math.abs(remBal);
      }
    });

  const netStandardBalanceToPay = Math.max(0, standardUnpaidTotal - standardOverpaymentTotal);
  const netStandardOverpayment = Math.max(0, standardOverpaymentTotal - standardUnpaidTotal);

  const grossBalance = netStandardBalanceToPay;
  const grossRefund = netStandardOverpayment + pendingSalesReturnRefundTotal;

  const adjustedPaidNum = Math.max(0, paidNum + allSalesReturnRefundTotal);

  const amountPaidVal = formatInr(adjustedPaidNum);
  const salesReturnNum = Number(summaryData?.SalesReturn ?? summaryData?.salesReturn) || 0;
  const pharmacyNetAmount = Math.max(
    0,
    (Number(summaryData?.PharmacySum ?? summaryData?.pharmacySum) || 0) - Math.abs(salesReturnNum),
  );
  const salesReturnDisplay = salesReturnNum !== 0
    ? `-${formatInr(Math.abs(salesReturnNum))}`
    : formatInr(0);

  const subtotalNum = Number(summaryData?.Subtotal) || 0;
  const taxNum = Number(summaryData?.Tax) || 0;
  const taxVal = taxNum > 0 ? `+${formatInr(taxNum)}` : formatInr(taxNum);
  const netPayableNum = Number(Math.max(0, subtotalNum - discountNum - Math.abs(salesReturnNum) + taxNum).toFixed(2));

  const rawSummaryBalance = Math.max(0, netPayableNum - adjustedPaidNum);
  const rawSummaryRefund = Math.max(0, adjustedPaidNum - netPayableNum);

  const hasBillListData = billList && billList.length > 0;
  const totalGrossBalance = hasBillListData ? grossBalance : rawSummaryBalance;
  const totalGrossRefund = hasBillListData ? grossRefund : rawSummaryRefund;

  const netCalculatedBalance = totalGrossBalance - availableAdvanceNum - totalGrossRefund;
  const balanceToPay = Math.max(0, netCalculatedBalance);
  const totalRefundDueDisplay = Math.max(0, -netCalculatedBalance);
  const refundDue = totalRefundDueDisplay;
  const financialSummaryLoading = summaryLoading || billsLoading || paymentsLoading;

  const refundEligibleBills = billList.filter(
    (bill) => !String(bill.PaymentStatus ?? '').trim().toLowerCase().includes('cancel'),
  );
  const allBillsPaid = refundEligibleBills.length > 0 && refundEligibleBills.every(b => {
    const status = String(b.PaymentStatus || '').trim().toLowerCase();
    return status === 'paid' || status === 'paid full';
  });

  const handleRefundClick = () => {
    if (!allBillsPaid) {
      toast('Please settle all pending bills before processing a refund.');
      return;
    }
    if (refundDue <= 0) {
      toast('No amount available for refund.');
      return;
    }
    setRefundDialogOpen(true);
  };

  const handleProcessRefund = async () => {
    if (!appointmentId) return;
    setRefundLoading(true);
    try {
      const allPaymentGdids = refundEligibleBills.map((b) => String(b.Payment_GDID || '')).filter(Boolean);
      const orgGdid = String((refundEligibleBills[0] as any)?.Organization_GDID || patientDetails?.Organization_GDID || '');

      const { error } = await postToWorkflow<any>('wf-refund', {
        action: 'refund',
        DealID: appointmentId,
        Organization_GDID: orgGdid,
        bills: allPaymentGdids.join(','),
        refundAmount: String(refundDue),
      });

      if (error) throw new Error(typeof error === 'string' ? error : 'Refund failed');

      toast.success(`Refund of ${formatInr(refundDue)} processed successfully!`);
      setRefundDialogOpen(false);
      void fetchSummary();
    } catch (e) {
      console.error('Refund error:', e);
      toast.error(e instanceof Error ? e.message : 'Failed to process refund');
    } finally {
      setRefundLoading(false);
    }
  };
  const balanceToPayExplicit = summaryData?.BalanceToPay ?? summaryData?.RemainingBalance ?? summaryData?.AmountDue;
  const balanceToPayNum = Number(balanceToPayExplicit);
  const balancePayVal = (() => {
    if (
      balanceToPayExplicit != null &&
      String(balanceToPayExplicit).trim() !== '' &&
      Number.isFinite(balanceToPayNum)
    ) {
      return formatInr(balanceToPayNum);
    }
    if (hasAdvanceAmountBalanceKey) {
      const billBalance = Number(summaryData?.BalanceAmount);
      if (Number.isFinite(billBalance)) return formatInr(billBalance);
    }
    return formatInr(Math.max(0, amountNum - adjustedPaidNum));
  })();

  const secondaryActionLabels = [
    'View Pharmacy Bill',
    'Pharmacy Bill',
    'View Consolidate Bill',
    'Consolidate Bill',
  ] as const;

  /** Collect Payment — automatically builds payment data from all bills in billList (work order, pharmacy, sales return) & opens PaymentDetailsDialog directly */
  const callConsolidateWorkOrderBills = useCallback(() => {
    if (!appointmentId?.trim()) {
      toast.error('Missing deal ID');
      return;
    }
    const activeBills = billList.filter(
      (bill) => !String(bill.PaymentStatus ?? '').toLowerCase().includes('cancel'),
    );
    if (activeBills.length === 0) {
      toast.message('No bills found for payment.');
      return;
    }

    const allPaymentGdids = activeBills
      .map((b) => String(b.Payment_GDID ?? b.paymentGDID ?? '').trim())
      .filter(Boolean);
    const allRefIds = activeBills
      .map((b) => String(b.ReferenceID ?? b.referenceID ?? b.BillNumber ?? b.rowID ?? '').trim())
      .filter(Boolean);

    if (allPaymentGdids.length === 0) {
      toast.message('No valid bill records found for payment.');
      return;
    }

    // 1. Build items list from each bill's Items field
    const items: MedicineItem[] = [];
    activeBills.forEach((b, bIdx) => {
      const isReturn = isSalesReturnBill(b);
      const isPharmacy =
        String(b.ReferenceType ?? '').toLowerCase().includes('sale') ||
        String(b.ReferenceType ?? '').toLowerCase().includes('pharmacy') ||
        resolveBillLabel(b as Record<string, unknown>).toLowerCase().includes('pharmacy') ||
        resolveBillLabel(b as Record<string, unknown>).toLowerCase().includes('sale');
      const rawItems = b.Items || (b as any).items;
      let parsedList: any[] = [];
      if (Array.isArray(rawItems)) {
        parsedList = rawItems;
      } else if (typeof rawItems === 'string' && rawItems.trim()) {
        try {
          const p = JSON.parse(rawItems);
          if (Array.isArray(p)) parsedList = p;
        } catch {
          parsedList = [];
        }
      }

      const billLabel = resolveBillLabel(b as Record<string, unknown>);

      if (parsedList.length > 0) {
        parsedList.forEach((item: any, idx: number) => {
          const price = Number(
            item.price ?? item.Price ?? item.ItemPrice ?? item.SalesRate ?? item.TotalAmount ?? 0,
          );
          const medicineType = isReturn
            ? 'Sales Return'
            : item.medicineType || (isPharmacy ? 'Pharmacy Medicine' : 'Workorder Item');
          items.push({
            id: String(
              item.id ||
              item.Product_GDID ||
              item.WorkOrder_GDID ||
              item.InvoiceID ||
              `${b.Payment_GDID || bIdx}-${idx}`,
            ),
            name: String(item.name || item.ProductName || item.ItemName || billLabel || 'Item'),
            quantity: Number(item.quantity ?? item.Quantity ?? item.returnedQty ?? 1),
            price: isReturn ? -Math.abs(price) : price,
            medicineType,
          });
        });
      } else {
        const billTotal = Number(b.Total ?? b.TotalPrice ?? b.SubTotal ?? b.TotalAmount ?? 0);
        items.push({
          id: String(b.Payment_GDID || b.ReferenceID || `${bIdx}`),
          name: billLabel || (isReturn ? 'Sales Return' : isPharmacy ? 'Pharmacy Bill' : 'Work Order'),
          quantity: 1,
          price: isReturn ? -Math.abs(billTotal) : billTotal,
          medicineType: isReturn
            ? 'Sales Return'
            : isPharmacy
              ? 'Pharmacy Medicine'
              : 'Workorder Item',
        });
      }
    });

    // 2. Build ConsolidatedBills array for PaymentDetailsDialog to allocate funds on confirmation
    const consolidatedBills = activeBills.map((b) => {
      const gdid = String(b.Payment_GDID ?? b.paymentGDID ?? '').trim();
      const refId = String(
        b.ReferenceID ?? b.referenceID ?? b.BillNumber ?? b.ConsolidateBillNumber ?? b.rowID ?? '',
      ).trim();
      const isReturn = isSalesReturnBill(b);
      const isPharmacy =
        String(b.ReferenceType ?? '').toLowerCase().includes('sale') ||
        String(b.ReferenceType ?? '').toLowerCase().includes('pharmacy') ||
        resolveBillLabel(b as Record<string, unknown>).toLowerCase().includes('pharmacy') ||
        resolveBillLabel(b as Record<string, unknown>).toLowerCase().includes('sale');
      let refType = 'Workorder';
      if (isReturn) {
        refType = 'Sales Return';
      } else if (isPharmacy) {
        refType = 'Pharmacy';
      } else {
        const raw = String(b.ReferenceType ?? b.referenceType ?? 'Workorder').trim();
        refType =
          raw.toLowerCase() === 'workorder' || raw.toLowerCase() === 'work order'
            ? 'Workorder'
            : raw;
      }
      const isPending = isPendingStatus(String(b.PaymentStatus || ''));

      let billGrandTotal = 0;
      if (isReturn) {
        if (isPending) {
          const srAmt = [
            b.RemainingBalance,
            b.TotalAmount,
            b.Total,
            b.TotalPrice,
            b.SubTotal,
            b.Amount,
            b.AmountPaid,
          ]
            .map((value) => Math.abs(Number(value) || 0))
            .find((value) => value > 0) ?? 0;
          billGrandTotal = -srAmt;
        } else {
          billGrandTotal = 0;
        }
      } else {
        if (isPending) {
          const rem = Number(b.RemainingBalance);
          if (!isNaN(rem)) {
            // Preserve negative balance (e.g. Special Discount) so it offsets other bills during allocation
            billGrandTotal = rem;
          } else {
            const tot = Number(b.Total ?? b.TotalPrice ?? b.SubTotal ?? 0);
            const paid = Number(b.AmountPaid ?? 0);
            billGrandTotal = tot - paid; // Allow negative here too for consistency
          }
        } else {
          billGrandTotal = 0;
        }
      }

      return {
        PaymentGDID: gdid,
        ReferenceID: refId,
        ReferenceType: refType,
        GrandTotal: String(billGrandTotal.toFixed(2)),
        PaymentStatus: b.PaymentStatus || (billGrandTotal === 0 ? 'Paid' : 'Pending'),
      };
    });

    // 3. Fallback sums from billList in case summaryData is not yet fully populated
    let billListSubtotal = 0;
    let billListDiscount = 0;
    let billListTax = 0;
    let billListTotal = 0;
    let billListPaid = 0;
    let billListRemaining = 0;
    let billListSalesReturn = 0;

    activeBills.forEach((b) => {
      if (isSalesReturnBill(b)) {
        const srAmt = Math.abs(
          Number(b.TotalAmount ?? b.Total ?? b.SubTotal ?? b.AmountPaid ?? 0),
        );
        billListSalesReturn += srAmt;
      } else {
        const sub = Number(b.SubTotal ?? b.Total ?? b.TotalPrice ?? 0);
        const disc = Number(b.DiscountAmount ?? b.TotalItemDiscount ?? 0);
        const tax = Number(b.TaxAmount ?? 0);
        const tot = Number(b.Total ?? b.TotalPrice ?? (sub - disc + tax));
        const paid = Number(b.AmountPaid ?? 0);
        const rem = Number(b.RemainingBalance ?? Math.max(0, tot - paid));
        billListSubtotal += sub;
        billListDiscount += disc;
        billListTax += tax;
        billListTotal += tot;
        billListPaid += paid;
        billListRemaining += Math.max(0, rem);
      }
    });

    const hasCancelledBills = activeBills.length !== billList.length;
    const finalSubtotal = hasCancelledBills
      ? billListSubtotal
      : subtotalNum > 0 ? subtotalNum : billListSubtotal;
    const finalDiscount = hasCancelledBills
      ? billListDiscount
      : discountNum > 0 ? discountNum : billListDiscount;
    const finalTax = hasCancelledBills
      ? billListTax
      : taxNum > 0 ? taxNum : billListTax;
    const finalSalesReturn =
      hasCancelledBills
        ? billListSalesReturn
        : Math.abs(salesReturnNum) > 0 ? Math.abs(salesReturnNum) : billListSalesReturn;
    const finalTotal = hasCancelledBills
      ? Math.max(0, billListTotal - billListSalesReturn)
      : netPayableNum > 0 ? netPayableNum : Math.max(0, billListTotal - billListSalesReturn);
    const finalPaid = hasCancelledBills
      ? billListPaid
      : adjustedPaidNum > 0 ? adjustedPaidNum : billListPaid;
    const finalGrossBalance =
      hasCancelledBills
        ? Math.max(0, finalTotal - finalPaid)
        : totalGrossBalance > 0 ? totalGrossBalance : Math.max(0, finalTotal - finalPaid);
    const finalAdvanceAvailable = availableAdvanceNum;
    const finalAdvanceUsed = Math.min(finalGrossBalance, finalAdvanceAvailable);
    const finalAmountLeftToPay = balanceToPay;

    const patientTitle = patientDetails?.Title ? String(patientDetails.Title) : '';
    const patientFirstName =
      patientDetails?.PatientName || patientDetails?.Name
        ? String(patientDetails.PatientName || patientDetails.Name)
        : '';
    const patientSurname =
      patientDetails?.PatientSurname || patientDetails?.Surname
        ? String(patientDetails.PatientSurname || patientDetails.Surname)
        : '';

    const orgGdid = String(
      (activeBills[0] as any)?.Organization_GDID ||
      patientDetails?.Organization_GDID ||
      summaryData?.Organization_GDID ||
      '',
    );

    const mockPaymentData: PaymentData = {
      Payment_GDID: allPaymentGdids.join(','),
      PartyType: 'Patient',
      Title: patientTitle,
      FirstName: patientFirstName,
      Surname: patientSurname,
      PartyOrganizationName: '',
      Party_GDID: patientDetails?.Patient_GDID ? String(patientDetails.Patient_GDID) : '',
      DoctorTitle: '',
      DoctorName: String(patientDetails?.RefferedTo_NetworkName || ''),
      DoctorSurname: '',
      DoctorGDID: '',
      SubTotal: String(finalSubtotal.toFixed(2)),
      Discount: String(finalDiscount.toFixed(2)),
      DiscountAmount: String(finalDiscount.toFixed(2)),
      TaxRate: '0',
      TaxAmount: String(finalTax.toFixed(2)),
      Total: String(finalTotal.toFixed(2)),
      RemainingBalance: String(finalGrossBalance.toFixed(2)),
      AmountPaid: String(finalPaid.toFixed(2)),
      PaymentStatus:
        finalAmountLeftToPay <= 0 &&
          !consolidatedBills.some((cb) => isPendingStatus(String(cb.PaymentStatus)))
          ? 'Paid'
          : 'Pending',
      Items: items,
      SalesReturnAmount: String(finalSalesReturn.toFixed(2)),
      ConsolidatedBills: consolidatedBills,
      AdvanceAvailable: String(finalAdvanceAvailable.toFixed(2)),
      AdvanceUsed: String(finalAdvanceUsed.toFixed(2)),
    };

    setCollectPaymentData(mockPaymentData);
    setCollectPaymentGdid(allPaymentGdids.join(','));
    setCollectSaleId(
      allRefIds.length > 0 ? allRefIds.filter(Boolean).join(',') : allPaymentGdids.join(','),
    );
    setCollectOrgGdid(orgGdid);
    setCollectPaymentDialogOpen(true);
  }, [
    appointmentId,
    billList,
    subtotalNum,
    discountNum,
    taxNum,
    salesReturnNum,
    netPayableNum,
    adjustedPaidNum,
    totalGrossBalance,
    availableAdvanceNum,
    balanceToPay,
    patientDetails,
    summaryData,
    resolveBillLabel,
  ]);

  return (
    <MainLayout activeNavItem="appointments" showTopSearch={false}>
      <Dialog
        open={!!pharmacyPreview}
        onOpenChange={(open) => {
          if (!open) setPharmacyPreview(null);
        }}
      >
        <DialogContent className="flex h-[min(85vh,800px)] w-[min(96vw,56rem)] max-w-5xl flex-col gap-0 overflow-hidden p-0 sm:max-w-5xl">
          <DialogHeader className="shrink-0 space-y-0 border-b px-4 py-3 pr-12 text-left">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <DialogTitle className="text-base font-semibold">
                Bill preview
                {pharmacyPreview?.fileid != null && pharmacyPreview.fileid !== '' && (
                  <span className="ml-2 font-normal text-muted-foreground">
                    (file {pharmacyPreview.fileid})
                  </span>
                )}
              </DialogTitle>
              {pharmacyPreview?.url ? (
                <a
                  href={pharmacyPreview.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm font-medium text-primary hover:underline"
                >
                  Open in new tab
                </a>
              ) : null}
            </div>
          </DialogHeader>
          {pharmacyPreview?.url ? (
            <div className="min-h-0 flex-1 bg-muted">
              <iframe
                title="Bill preview"
                src={pharmacyPreview.url}
                className="h-full min-h-[50vh] w-full border-0 bg-white"
              />
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      <PharmacyBillsSelectModal
        open={billsSelectModalOpen}
        onOpenChange={setBillsSelectModalOpen}
        mode={billsSelectMode}
        bills={billsSelectList}
        generating={generateBillsSelectLoading}
        onGenerate={(ids) => {
          if (billsSelectMode === 'pharmacy') void generatePharmacyConsolidate(ids);
          else void generateConsolidateBill(ids);
        }}
      />

      <AdvancePaymentDialog
        open={advanceModalOpen}
        onOpenChange={setAdvanceModalOpen}
        dealId={appointmentId}
        onSaved={fetchSummary}
      />
      <SpecialDiscountDialog
        open={specialDiscountModalOpen}
        onOpenChange={setSpecialDiscountModalOpen}
        totalAmount={balanceToPay}
        dealId={appointmentId}
        patientDetails={patientDetails}
        onSaved={() => {
          if (appointmentId?.trim()) void fetchSummary();
        }}
      />
      <div className="min-h-full flex flex-col bg-[hsl(210_40%_97%)] text-foreground font-sans text-[15px] px-6 py-5">
        {/* Header: breadcrumb + title + actions */}
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between mb-6">
          <div>
            <nav className="flex flex-wrap items-center gap-1.5 text-sm font-medium text-primary mb-2">
              <button type="button" onClick={() => navigate('/appointments')} className="hover:underline">
                Appointments
              </button>
              <span className="text-muted-foreground/80 font-normal">/</span>
              <span className="text-primary">Payment Summary</span>
            </nav>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">Payment Overview</h1>
          </div>

          <div className="flex flex-wrap gap-2 justify-end">
            {patientDetails?.IndentStatus != null && String(patientDetails.IndentStatus).trim().toLowerCase() === 'true' && (
              <button
                type="button"
                disabled={viewIndentLoading}
                onClick={() => void handleViewIndent()}
                className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:opacity-50 disabled:pointer-events-none active:scale-[0.98]"
              >
                {viewIndentLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin text-slate-500" />
                ) : (
                  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4 text-slate-500">
                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                    <polyline points="14 2 14 8 20 8" />
                    <line x1="16" y1="13" x2="8" y2="13" />
                    <line x1="16" y1="17" x2="8" y2="17" />
                    <polyline points="10 9 9 9 8 9" />
                  </svg>
                )}
                View Indent
              </button>
            )}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50/50 px-4 py-2 text-sm font-semibold text-slate-700 shadow-sm transition hover:bg-slate-100/70"
                >
                  <FileText className="h-4 w-4 text-blue-500" />
                  Download Bill
                  <ChevronDown className="h-4 w-4 text-slate-400" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56 p-1.5 shadow-lg rounded-xl border border-slate-200/60 bg-white/95 backdrop-blur-sm">
                {secondaryActionLabels.map((label) => {
                  const isViewPharmacy = label === 'View Pharmacy Bill';
                  const isPharmacyBill = label === 'Pharmacy Bill';
                  const isViewConsolidate = label === 'View Consolidate Bill';
                  const isConsolidateBill = label === 'Consolidate Bill';

                  if ((isViewPharmacy || isViewConsolidate) && !showViewBillButtons) return null;

                  const isDisabled =
                    (isViewPharmacy && viewPharmacyBillLoading) ||
                    (isPharmacyBill && getPharmacyBillsLoading) ||
                    (isViewConsolidate && viewConsolidateBillLoading);

                  const Icon = (isPharmacyBill || isViewPharmacy) ? Pill : FileText;

                  return (
                    <DropdownMenuItem
                      key={label}
                      disabled={isDisabled}
                      onClick={() => {
                        if (isViewPharmacy) void callViewPharmacyBill();
                        else if (isPharmacyBill) void callGetPharmacyBills();
                        else if (isViewConsolidate) void callViewConsolidatedWorkOrder();
                        else if (isConsolidateBill) {
                          setBillsSelectList(billList);
                          setBillsSelectMode('consolidate');
                          setBillsSelectModalOpen(true);
                        }
                      }}
                      className="gap-2.5 py-2.5 rounded-lg cursor-pointer hover:bg-slate-50 focus:bg-slate-50"
                    >
                      <Icon className={cn("h-4 w-4", (isPharmacyBill || isViewPharmacy) ? "text-amber-500" : "text-slate-400")} />
                      <span className="font-medium text-slate-700">{label}</span>
                    </DropdownMenuItem>
                  );
                })}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        {/* 2-Column Main Content Layout */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3 flex-1 mb-6">
          {/* Left Column (2/3 width) */}
          <div className="lg:col-span-2 flex flex-col gap-4 min-w-0 h-full">
            {/* Patient summary card */}
            <div
              className={cn(
                'overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-sm',
              )}
            >
              {headerLoading ? (
                <div className="p-5 space-y-4 animate-pulse">
                  <div className="flex items-start justify-between">
                    <div className="space-y-2">
                      <div className="h-6 w-44 bg-slate-100 rounded" />
                      <div className="h-4 w-60 bg-slate-100 rounded" />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-3 border-t border-slate-100">
                    <div className="h-8 bg-slate-100 rounded" />
                    <div className="h-8 bg-slate-100 rounded" />
                    <div className="h-8 bg-slate-100 rounded" />
                    <div className="h-8 bg-slate-100 rounded" />
                  </div>
                </div>
              ) : (
                <>
                  {/* Top: Patient name + metadata */}
                  <div className="px-5 pt-4 pb-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <h2 className="text-xl font-bold tracking-tight text-slate-900 truncate">
                          {patientCardFullName}
                        </h2>
                        <p className="mt-1 text-sm text-slate-500">
                          {[
                            patientCardIdUhid !== '—' && `Patient ID: ${patientCardIdUhid}`,
                            patientCardAgeShort !== '—' && `Age: ${patientCardAgeShort}`,
                            patientCardGender !== '—' && `Gender: ${patientCardGender}`,
                          ]
                            .filter(Boolean)
                            .join(' • ')}
                        </p>
                      </div>
                      {patientDetails?.IndentStatus != null && String(patientDetails.IndentStatus).trim().toLowerCase() === 'true' && (
                        <div className="flex items-center gap-1.5 rounded-full bg-emerald-500 px-3 py-1 text-xs font-bold text-white shadow-sm shrink-0">
                          <span className="relative flex h-2 w-2">
                            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-white opacity-75"></span>
                            <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-300"></span>
                          </span>
                          ✓ Indent
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Bottom: Visit detail columns */}
                  <div className="border-t border-slate-100 px-5 py-3">
                    <div className={cn(
                      'grid gap-x-6 gap-y-2',
                      isInpatient ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-2',
                    )}>
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <span className="text-[10px] font-semibold uppercase tracking-widest text-slate-400">
                          {ipOpLabel}
                        </span>
                        <span className="text-sm font-bold text-slate-900">
                          {appointmentId || '—'}
                        </span>
                      </div>
                      {isInpatient && (
                        <>
                          <div className="flex min-w-0 flex-col gap-0.5">
                            <span className="text-[10px] font-semibold uppercase tracking-widest text-slate-400">
                              Ward / Bed
                            </span>
                            <span className="text-sm font-bold text-slate-900">
                              {patientCardRoomBed}
                            </span>
                          </div>
                          <div className="flex min-w-0 flex-col gap-0.5">
                            <span className="text-[10px] font-semibold uppercase tracking-widest text-slate-400">
                              Admission Date
                            </span>
                            <span className="text-sm font-bold text-slate-900">
                              {patientCardAdmissionDate}
                            </span>
                          </div>
                        </>
                      )}
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <span className="text-[10px] font-semibold uppercase tracking-widest text-slate-400">
                          Attending Doctor
                        </span>
                        <span className="text-sm font-bold text-slate-900 truncate">
                          {patientCardDoctor}
                        </span>
                      </div>
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* Bill category summary row */}
            <div className="flex flex-col lg:flex-row gap-3">
              <div className="flex-[2] rounded-xl border border-slate-200/80 bg-white py-1 shadow-sm flex divide-x divide-slate-100">
                {[
                  { label: 'Pharmacy Bills', amount: pharmacyNetAmount },
                  { label: 'Lab Order', amount: summaryData?.LabSum ?? summaryData?.labSum ?? 0 },
                  { label: 'FO Service Bills', amount: summaryData?.FOBill ?? summaryData?.foBill ?? summaryData?.Fobill ?? 0 },
                ].map((cat) => (
                  <div
                    key={cat.label}
                    className="flex-1 px-4 py-2 flex flex-col justify-center"
                  >
                    <p className="text-xs font-medium text-slate-500">{cat.label}</p>
                    {summaryLoading ? (
                      <div className="mt-1 h-7 w-20 animate-pulse rounded bg-slate-100" />
                    ) : (
                      <p className="mt-1 text-lg font-bold text-slate-900 tabular-nums">{formatInr(cat.amount)}</p>
                    )}
                  </div>
                ))}
              </div>

              <div className="flex-1 rounded-xl border border-slate-200/80 bg-white px-4 py-3 shadow-sm flex items-center">
                <div>
                  <p className="text-xs font-medium text-slate-500">Special Discount</p>
                  {summaryLoading ? (
                    <div className="mt-1 h-7 w-20 animate-pulse rounded bg-slate-100" />
                  ) : (
                    <p className="mt-1 text-lg font-bold text-slate-900 tabular-nums">{formatInr(Math.abs(Number(summaryData?.SpecialDiscount ?? summaryData?.specialDiscount ?? 0)))}</p>
                  )}
                </div>
              </div>
            </div>

            {/* Tabbed Bills & Payments */}
            <div className="flex-1 min-h-[400px] max-h-[550px] flex flex-col overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-sm">
              {/* Tab header */}
              <div className="flex items-center justify-between border-b border-slate-100 px-5 py-0">
                <div className="flex items-center gap-6">
                  <button
                    type="button"
                    onClick={() => setActiveTab('bills')}
                    className={cn(
                      'relative py-3 text-sm font-semibold transition-colors',
                      activeTab === 'bills'
                        ? 'text-primary'
                        : 'text-slate-500 hover:text-slate-700',
                    )}
                  >
                    Bills
                    <span className={cn(
                      'ml-1.5 inline-flex items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] font-bold min-w-[20px]',
                      activeTab === 'bills' ? 'bg-primary/10 text-primary' : 'bg-slate-100 text-slate-500',
                    )}>
                      {billsLoading ? '…' : filteredBills.length}
                    </span>
                    {activeTab === 'bills' && (
                      <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-primary rounded-full" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('payments')}
                    className={cn(
                      'relative py-3 text-sm font-semibold transition-colors',
                      activeTab === 'payments'
                        ? 'text-primary'
                        : 'text-slate-500 hover:text-slate-700',
                    )}
                  >
                    Payments
                    <span className={cn(
                      'ml-1.5 inline-flex items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] font-bold min-w-[20px]',
                      activeTab === 'payments' ? 'bg-primary/10 text-primary' : 'bg-slate-100 text-slate-500',
                    )}>
                      {paymentsLoading ? '…' : filteredPayments.length + filteredAdvances.length}
                    </span>
                    {activeTab === 'payments' && (
                      <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-primary rounded-full" />
                    )}
                  </button>
                </div>
                <div className="relative w-44">
                  <input
                    type="search"
                    placeholder="Search..."
                    value={activeTab === 'bills' ? billSearch : paymentSearch}
                    onChange={(e) => activeTab === 'bills' ? setBillSearch(e.target.value) : setPaymentSearch(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-sm outline-none ring-primary/20 focus:ring-2"
                  />
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                </div>
              </div>

              {/* Tab content */}
              <div className="flex-1 overflow-y-auto">
                {activeTab === 'bills' ? (
                  /* ── Bills Tab ── */
                  billsLoading ? (
                    <div className="flex justify-center py-16">
                      <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                    </div>
                  ) : filteredBills.length > 0 ? (
                    <table className="w-full text-left text-sm">
                      <thead className="sticky top-0 z-10 bg-white border-b border-slate-100">
                        <tr>
                          <th className="px-5 py-3 text-xs font-semibold uppercase tracking-wider text-slate-400 w-[48px]">S.No</th>
                          <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wider text-slate-400">Bill Details</th>
                          <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wider text-slate-400">Price</th>
                          <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wider text-slate-400">Date</th>
                          <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wider text-slate-400">Status</th>
                          <th className="px-5 py-3 text-xs font-semibold uppercase tracking-wider text-slate-400">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-50">
                        {filteredBills.map((b: any, i: number) => {
                          const billRowKey = `${b.Payment_GDID ?? b.rowID ?? ''}-${b.ReferenceID ?? ''}-${i}`;
                          const paymentGdidForBill = String(b.Payment_GDID ?? b.paymentGDID ?? '').trim();
                          const statusText = b.PaymentStatus || 'Not Paid';
                          const pending = isPendingStatus(statusText);
                          const paidLike = !pending && String(statusText).toLowerCase().includes('paid');
                          const wo = b.WorkOrder_GDID ?? b.workOrder_GDID ?? b.ReferenceID ?? b.referenceID ?? b.rowID;

                          const getStatusBadgeConfig = () => {
                            const s = String(statusText).toLowerCase();
                            if (pending || s.includes('not paid') || s.includes('unpaid')) {
                              return { label: statusText || 'Not Paid', className: 'bg-red-50 text-red-700 border-red-200' };
                            }
                            if (s.includes('partial')) {
                              return { label: statusText || 'Partially Paid', className: 'bg-amber-50 text-amber-700 border-amber-200' };
                            }
                            if (paidLike || s.includes('paid')) {
                              return { label: statusText || 'Paid', className: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
                            }
                            return { label: statusText || 'Not Paid', className: 'bg-slate-100 text-slate-700 border-slate-200' };
                          };
                          const badgeConfig = getStatusBadgeConfig();

                          return (
                            <tr key={billRowKey} className="hover:bg-slate-50/50 transition-colors">
                              <td className="px-5 py-3.5 text-slate-400 font-medium">{i + 1}</td>
                              <td className="px-4 py-3.5">
                                <p className="font-semibold text-slate-900">
                                  {resolveBillLabel(b as Record<string, unknown>)}
                                </p>
                                <div className="flex items-center gap-1.5 mt-0.5">
                                  <span className="text-xs text-slate-400">
                                    Bill No: {formatBillListNumberDisplay(b as Record<string, unknown>)}
                                  </span>
                                  <HoverCard openDelay={200} closeDelay={100}>
                                    <HoverCardTrigger asChild>
                                      <button
                                        type="button"
                                        className="inline-flex items-center justify-center h-4 w-4 rounded-full bg-blue-50 text-blue-600 hover:bg-blue-100 hover:text-blue-700 transition-colors focus:outline-none shrink-0 border border-blue-100/80"
                                      >
                                        <Info className="h-3 w-3 stroke-[2.25]" />
                                      </button>
                                    </HoverCardTrigger>
                                    <HoverCardContent className="w-64 p-3.5 space-y-3 text-xs shadow-lg border border-slate-200" align="start">
                                      <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                                        <span className="font-bold text-slate-900">Bill Details</span>
                                        <span className={cn('inline-flex items-center rounded-md px-2 py-0.5 text-[10px] font-bold uppercase border', badgeConfig.className)}>
                                          {badgeConfig.label}
                                        </span>
                                      </div>
                                      <div className="space-y-2">
                                        <div className="flex justify-between items-center">
                                          <span className="text-slate-500">Subtotal</span>
                                          <span className="font-semibold text-slate-900 tabular-nums">
                                            {formatInr(isSaleIdBill(b as any) ? (b.Total ?? b.TotalPrice ?? b.SubTotal) : b.SubTotal)}
                                          </span>
                                        </div>
                                        <div className="flex justify-between items-center">
                                          <span className="text-slate-500">Discount</span>
                                          <span className="font-semibold text-slate-900 tabular-nums">
                                            {formatInr(b.DiscountAmount ?? b.DiscountAmt ?? b.Discount ?? b.TotalDiscount ?? 0)}
                                          </span>
                                        </div>
                                        <div className="flex justify-between items-center">
                                          <span className="text-slate-500">{isSalesReturnBill(b) ? 'Refund Amount' : 'Amount Paid'}</span>
                                          <span className="font-semibold text-emerald-600 tabular-nums">
                                            {isSalesReturnBill(b)
                                              ? formatInr(paidLike ? 0 : Math.abs(Number(b.AmountPaid) || 0))
                                              : formatInr(b.AmountPaid)}
                                          </span>
                                        </div>
                                        <div className="flex justify-between items-center">
                                          <span className="text-slate-500">
                                            {Number(b.RemainingBalance) < 0 ? 'Overpayment / Refund' : 'Amount Due'}
                                          </span>
                                          <span className={cn('font-semibold tabular-nums', Number(b.RemainingBalance) > 0 ? 'text-red-600' : 'text-slate-900')}>
                                            {formatInr(Math.abs(Number(b.RemainingBalance) || 0))}
                                          </span>
                                        </div>
                                      </div>
                                    </HoverCardContent>
                                  </HoverCard>
                                </div>
                              </td>
                              <td className="px-4 py-3.5 font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                                {formatInr(b.Total ?? b.TotalPrice ?? b.SubTotal)}
                              </td>
                              <td className="px-4 py-3.5 text-slate-600 whitespace-nowrap">
                                <DateWithTimeToggle dateString={b.CreatedOn ? String(formatPaymentOverviewDateTime(b.CreatedOn) || b.CreatedOn) : '—'} />
                              </td>
                              <td className="px-4 py-3.5 whitespace-nowrap">
                                <span className={cn('inline-flex items-center rounded-md px-2 py-0.5 text-[10px] font-bold uppercase border', badgeConfig.className)}>
                                  {badgeConfig.label}
                                </span>
                              </td>
                              <td className="px-5 py-3.5 whitespace-nowrap">
                                <div className="flex items-center justify-start gap-4">
                                  <div className="w-[105px] shrink-0">
                                    {appointmentId && paymentGdidForBill ? (
                                      <button
                                        type="button"
                                        disabled={generateBillRowLoadingKey === billRowKey}
                                        onClick={() => void handleGenerateBillFromSummaryRow(b as Record<string, unknown>, billRowKey)}
                                        className="text-sm font-semibold text-primary hover:underline disabled:cursor-not-allowed disabled:opacity-60 text-left"
                                      >
                                        {generateBillRowLoadingKey === billRowKey
                                          ? 'Loading…'
                                          : isBillAlreadyGenerated(paymentGdidForBill) ? 'View Bill' : 'Generate Bill'}
                                      </button>
                                    ) : null}
                                  </div>
                                  {!isSaleIdBill(b) && appointmentId && wo != null && String(wo).trim() !== '' ? (
                                    <Link
                                      to={`/payments/${appointmentId}/create-bill?workOrder=${encodeURIComponent(String(wo).trim())}`}
                                      className="text-sm font-semibold text-primary hover:underline"
                                    >
                                      Edit
                                    </Link>
                                  ) : null}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  ) : (
                    <div className="flex flex-col items-center justify-center py-16 text-center">
                      <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-slate-100 text-slate-300">
                        <FileText className="h-7 w-7" />
                      </div>
                      <p className="text-sm font-semibold text-slate-700">No bills found</p>
                      <p className="mt-1 max-w-[240px] text-xs text-slate-400 leading-relaxed">
                        Once bills are generated for this visit, they will appear here.
                      </p>
                    </div>
                  )
                ) : (
                  /* ── Payments Tab (Payment History + Advance Paid merged) ── */
                  paymentsLoading ? (
                    <div className="flex justify-center py-16">
                      <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                    </div>
                  ) : (() => {
                    const paymentRows = filteredPayments.map((p: any, i: number) => ({ type: 'payment' as const, data: p, idx: i }));
                    const advanceRows = filteredAdvances.map((a: any, i: number) => ({ type: 'advance' as const, data: a, idx: i }));
                    const combined = [...paymentRows, ...advanceRows];
                    if (combined.length === 0) {
                      return (
                        <div className="flex flex-col items-center justify-center py-16 text-center">
                          <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-slate-100 text-slate-300">
                            <Receipt className="h-7 w-7" />
                          </div>
                          <p className="text-sm font-semibold text-slate-700">No payments found</p>
                          <p className="mt-1 max-w-[240px] text-xs text-slate-500 leading-relaxed">
                            Once payments are processed, they will appear here.
                          </p>
                        </div>
                      );
                    }
                    return (
                      <table className="w-full text-left text-sm">
                        <thead className="sticky top-0 z-10 bg-white border-b border-slate-100">
                          <tr>
                            <th className="px-5 py-3 text-xs font-semibold uppercase tracking-wider text-slate-400 w-[48px]">S.No</th>
                            <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wider text-slate-400">Payment Details</th>
                            <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wider text-slate-400">Payment Method</th>
                            <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wider text-slate-400">Amount</th>
                            <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wider text-slate-400">Date</th>
                            <th className="px-5 py-3 text-xs font-semibold uppercase tracking-wider text-slate-400">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-50">
                          {combined.map((row, i) => {
                            const isAdv = row.type === 'advance';
                            const r = row.data as Record<string, unknown>;
                            const rawReceipt = r.Receipt_ID ?? r.receiptID;
                            const advReceiptId = rawReceipt != null && Number(rawReceipt) !== 0 ? String(rawReceipt) : String(r.PID ?? '');
                            const receiptId = isAdv ? advReceiptId : String(r.Receipt_ID ?? r.ReferenceID ?? '');
                            const loadingKey = isAdv ? `adv:${advReceiptId || row.idx}` : `pay:${String(r.Receipt_ID ?? r.ReferenceID ?? row.idx)}`;
                            const mode = isAdv ? String(r.PaymentType ?? '') : String(r.PaymentMode ?? r.mode ?? '');
                            const isSplit = isSplitPaymentMode(mode);
                            const amount = isAdv ? Number(r.AdvanceAmount) || 0 : Number(r.AmountPaid) || 0;
                            const dateStr = String(r.CreatedOn ?? r.ReferenceDate ?? '');
                            const paymentGdids = String(r.Payment_GDID ?? r.paymentGDID ?? '')
                              .split(',')
                              .map((id) => id.trim())
                              .filter(Boolean);
                            const relatedBillLabels = [...new Set(
                              billList
                                .filter((bill) => paymentGdids.includes(String(bill.Payment_GDID ?? bill.paymentGDID ?? '').trim()))
                                .map((bill) => {
                                  const label = resolveBillLabel(bill as Record<string, unknown>).replace(/\s+\([^)]*\)$/, '');
                                  return /^(lab order|work order(?: & lab order)?)$/i.test(label)
                                    ? 'Work Order'
                                    : label;
                                }),
                            )];
                            const historyReferenceType = String(r.ReferenceType ?? r.referenceType ?? '').trim();
                            const subtitle = isAdv
                              ? 'Advance payment'
                              : relatedBillLabels.join(' + ') ||
                                (historyReferenceType ? formatPaymentSectionDisplay(historyReferenceType) : 'Bill settlement');
                            const methodColor: Record<string, string> = {
                              cash: 'bg-amber-50 text-amber-700',
                              card: 'bg-blue-50 text-blue-700',
                              upi: 'bg-green-50 text-green-700',
                              bank: 'bg-purple-50 text-purple-700',
                              insurance: 'bg-cyan-50 text-cyan-700',
                            };
                            const modeKey = mode.toLowerCase().replace(/\s+/g, '');
                            const badgeClass = methodColor[modeKey] ?? 'bg-slate-100 text-slate-600';
                            return (
                              <tr key={`${row.type}-${row.idx}`} className="hover:bg-slate-50/50 transition-colors">
                                <td className="px-5 py-3.5 text-slate-400 font-medium">{i + 1}</td>
                                <td className="px-4 py-3.5">
                                  <p className="font-semibold text-slate-900">{subtitle}</p>
                                  <p className="text-xs text-slate-400 mt-0.5">Receipt No: {receiptId || '—'}</p>
                                </td>
                                <td className="px-4 py-3.5">
                                  {isSplit ? (
                                    <HoverCard>
                                      <HoverCardTrigger className="cursor-pointer">
                                        <span className="inline-flex items-center rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
                                          Multiple Payment Methods
                                          <ChevronDown className="ml-1 h-3 w-3 opacity-70" />
                                        </span>
                                      </HoverCardTrigger>
                                      <HoverCardContent align="start" className="w-auto min-w-[200px] p-4 z-[90]">
                                        <SplitTenderBreakdown
                                          lines={splitTenderLinesFromRecord(r)}
                                          total={amount > 0 ? amount : splitTenderLinesFromRecord(r).reduce((s, l) => s + l.value, 0)}
                                        />
                                      </HoverCardContent>
                                    </HoverCard>
                                  ) : mode ? (
                                    <span className={cn('inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold', badgeClass)}>
                                      {mode}
                                    </span>
                                  ) : (
                                    <span className="text-slate-400">—</span>
                                  )}
                                </td>
                                <td className="px-4 py-3.5 font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                                  {formatInr(amount)}
                                </td>
                                <td className="px-4 py-3.5 text-slate-600 whitespace-nowrap">
                                  <DateWithTimeToggle dateString={dateStr ? String(formatPaymentOverviewDateTime(dateStr) || dateStr) : '—'} />
                                </td>
                                <td className="px-5 py-3.5 whitespace-nowrap">
                                  <button
                                    type="button"
                                    disabled={viewReceiptLoadingKey === loadingKey}
                                    onClick={() => void handleViewReceipt(isAdv ? 'advancePaid' : 'paymentHistory', (isAdv ? r.PID : (r.Receipt_ID ?? r.ReferenceID)) as string | number, loadingKey)}
                                    className="text-sm font-semibold text-primary hover:underline disabled:opacity-60 disabled:cursor-not-allowed"
                                  >
                                    {viewReceiptLoadingKey === loadingKey ? 'Loading…' : 'View Receipt'}
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    );
                  })()
                )}
              </div>
            </div>
          </div>

          {/* Right Column (1/3 width) - Financial Summary Sidebar */}
          <div className="lg:col-span-1 flex flex-col gap-4 min-w-0 h-full">
            {/* Top Financial Overview Card */}
            <div className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-sm space-y-4">
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-xs font-medium text-slate-500">Total Bill Amount</p>
                  {financialSummaryLoading ? (
                    <div className="h-8 w-28 bg-slate-100 animate-pulse rounded mt-0.5" />
                  ) : (
                    <p className="text-2xl font-bold text-slate-900 mt-0.5 tabular-nums">
                      {formatInr(netPayableNum)}
                    </p>
                  )}
                </div>
                {/* Circular Percentage Paid Indicator */}
                {financialSummaryLoading ? (
                  <div className="h-12 w-12 rounded-full bg-slate-100 animate-pulse" />
                ) : (() => {
                  const paidPct = netPayableNum > 0
                    ? Math.min(100, Math.round(((adjustedPaidNum + availableAdvanceNum) / netPayableNum) * 100))
                    : 0;

                  // SVG Circle Math
                  const radius = 21;
                  const circumference = 2 * Math.PI * radius;
                  // If offset is 0, it's 100% full. If offset is circumference, it's 0% full.
                  const offset = circumference - (paidPct / 100) * circumference;

                  return (
                    <div className="relative flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50">
                      <svg className="absolute inset-0 h-full w-full -rotate-90 transform" viewBox="0 0 48 48">
                        {/* Background track */}
                        <circle
                          className="text-emerald-500/10"
                          strokeWidth="3"
                          stroke="currentColor"
                          fill="transparent"
                          r={radius}
                          cx="24"
                          cy="24"
                        />
                        {/* Animated Progress track */}
                        <circle
                          className="text-emerald-500 transition-all duration-1000 ease-out"
                          strokeWidth="3"
                          strokeDasharray={circumference}
                          strokeDashoffset={offset}
                          strokeLinecap="round"
                          stroke="currentColor"
                          fill="transparent"
                          r={radius}
                          cx="24"
                          cy="24"
                        />
                      </svg>
                      <span className="relative text-xs font-bold text-emerald-700">{paidPct}%</span>
                    </div>
                  );
                })()}
              </div>

              <div className="space-y-2 pt-1 border-t border-slate-100">
                <div className="flex items-center justify-between text-sm">
                  <span className="text-slate-500">Paid (Inc. Advance)</span>
                  {financialSummaryLoading ? (
                    <div className="h-5 w-20 bg-slate-100 animate-pulse rounded" />
                  ) : (
                    <span className="font-semibold text-slate-900 tabular-nums">
                      {formatInr(adjustedPaidNum + availableAdvanceNum)}
                    </span>
                  )}
                </div>
                {/* Highlighted Refundable / Balance Box */}
                {financialSummaryLoading ? (
                  <div className="h-10 w-full bg-slate-100 animate-pulse rounded-lg" />
                ) : (
                  <>
                    {refundDue > 0 && (
                      <div className="flex items-center justify-between rounded-lg bg-emerald-50/80 border border-emerald-100 px-3.5 py-2.5 text-sm">
                        <span className="font-medium text-emerald-900">Refund Due</span>
                        <span className="font-bold text-emerald-700 tabular-nums">
                          {formatInr(refundDue)}
                        </span>
                      </div>
                    )}
                    {(refundDue <= 0 || balanceToPay > 0) && (
                      <div className="flex items-center justify-between rounded-lg bg-blue-50/80 px-3.5 py-2.5 text-sm">
                        <span className="font-medium text-blue-900">Balance Amount</span>
                        <span className="font-bold text-primary tabular-nums">
                          {formatInr(balanceToPay)}
                        </span>
                      </div>
                    )}
                  </>
                )}
              </div>

              {/* Action Buttons */}
              <div className="grid grid-cols-2 gap-2 pt-2">
                <button
                  type="button"
                  disabled={billsLoading}
                  onClick={() => callConsolidateWorkOrderBills()}
                  className="rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground shadow-sm transition hover:opacity-95 text-center disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {billsLoading ? 'Loading…' : 'Collect Payment'}
                </button>
                <button
                  type="button"
                  onClick={() => setAddServiceBillOpen(true)}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50 text-center"
                >
                  Create Bill
                </button>
              </div>
            </div>

            {/* Bill Breakdown Card */}
            <div className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-sm space-y-4">
              <h3 className="text-sm font-bold text-slate-900">Bill Breakdown</h3>
              {financialSummaryLoading ? (
                <div className="space-y-3 py-1">
                  <div className="flex justify-between items-center"><div className="h-4 w-16 bg-slate-100 animate-pulse rounded" /><div className="h-4 w-14 bg-slate-100 animate-pulse rounded" /></div>
                  <div className="flex justify-between items-center"><div className="h-4 w-28 bg-slate-100 animate-pulse rounded" /><div className="h-4 w-14 bg-slate-100 animate-pulse rounded" /></div>
                  <div className="flex justify-between items-center"><div className="h-4 w-32 bg-slate-100 animate-pulse rounded" /><div className="h-4 w-14 bg-slate-100 animate-pulse rounded" /></div>
                  <div className="flex justify-between items-center"><div className="h-4 w-20 bg-slate-100 animate-pulse rounded" /><div className="h-4 w-14 bg-slate-100 animate-pulse rounded" /></div>
                  <div className="border-t border-slate-100 pt-3 space-y-2">
                    <div className="h-3 w-20 bg-slate-100 animate-pulse rounded" />
                    <div className="flex justify-between items-center"><div className="h-4 w-12 bg-slate-100 animate-pulse rounded" /><div className="h-4 w-12 bg-slate-100 animate-pulse rounded" /></div>
                    <div className="flex justify-between items-center"><div className="h-4 w-12 bg-slate-100 animate-pulse rounded" /><div className="h-4 w-12 bg-slate-100 animate-pulse rounded" /></div>
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5 text-xs sm:text-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Discount</span>
                    <span className="font-semibold text-red-500 tabular-nums">
                      -{formatInr(discountNum)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Refund Processed</span>
                    <span className="font-semibold text-red-500 tabular-nums">
                      -{formatInr(Number(refundedAmountRaw) || 0)}
                    </span>
                  </div>
                  {refundDue > 0 && (
                    <div className="flex items-center justify-between font-semibold text-emerald-600">
                      <span>Refund Due</span>
                      <span className="tabular-nums font-bold">
                        {formatInr(refundDue)}
                      </span>
                    </div>
                  )}
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Collected as Advance</span>
                    <span className="font-semibold text-slate-900 tabular-nums">
                      +{advanceColVal}
                    </span>
                  </div>
                  {availableAdvanceNum > 0 && (totalAdvCollected === 0 || availableAdvanceNum !== totalAdvCollected) && (
                    <div className="flex items-center justify-between text-slate-500">
                      <span>Remaining Advance</span>
                      <span className="font-semibold text-emerald-600 tabular-nums">
                        {formatInr(availableAdvanceNum)}
                      </span>
                    </div>
                  )}
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Bills Paid</span>
                    <span className="font-semibold text-slate-900 tabular-nums">
                      +{amountPaidVal}
                    </span>
                  </div>

                  <div className="border-t border-slate-100 pt-3 space-y-2.5">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">Tax Details</h4>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">SGST</span>
                      <span className="font-medium text-slate-900 tabular-nums">
                        {formatInr(summaryData?.SGSTAmount ?? summaryData?.sgstAmount ?? summaryData?.SGST ?? 0)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">CGST</span>
                      <span className="font-medium text-slate-900 tabular-nums">
                        {formatInr(summaryData?.CGSTAmount ?? summaryData?.cgstAmount ?? summaryData?.CGST ?? 0)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between font-semibold text-slate-900 pt-1">
                      <span>Total Tax amount</span>
                      <span className="tabular-nums">{formatInr(taxNum)}</span>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Actions Card: Add Advance & Refund */}
            <div className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-sm space-y-2">
              {(() => {
                const hasSpecialDiscount = billNameList.some((item: any) =>
                  String(item.ItemCode).trim() === 'DISC-001' ||
                  String(item.ItemName).trim() === 'Special Discount' ||
                  item.IsDiscount
                ) || billList.some((b: any) =>
                  b.IsDiscount === true ||
                  b.IsDiscount === 1 ||
                  String(b.IsDiscount).trim() === '1' ||
                  String(b.IsDiscount).trim().toLowerCase() === 'true' ||
                  (typeof b.Items === 'string' && b.Items.includes('DISC-001')) ||
                  (typeof b.items === 'string' && b.items.includes('DISC-001'))
                );

                const isSpecialDiscountDisabled = hasSpecialDiscount || !hasBillListData;
                return (
                  <button
                    type="button"
                    disabled={isSpecialDiscountDisabled}
                    onClick={() => {
                      if (!hasBillListData) {
                        toast.error('No bills available for discount');
                      } else if (hasSpecialDiscount) {
                        toast.error('Special discount already added');
                      } else {
                        setSpecialDiscountModalOpen(true);
                      }
                    }}
                    className={cn(
                      "w-full rounded-lg border border-slate-200 bg-white py-2.5 px-4 text-xs font-semibold text-slate-700 shadow-sm transition flex items-center justify-center gap-2",
                      isSpecialDiscountDisabled ? "opacity-60 cursor-not-allowed" : "hover:bg-slate-50"
                    )}
                  >
                    Special Discount
                  </button>
                );
              })()}
              <button
                type="button"
                onClick={() => setAdvanceModalOpen(true)}
                className="w-full rounded-lg border border-slate-200 bg-white py-2.5 px-4 text-xs font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50 flex items-center justify-center gap-2"
              >
                Add Advance
              </button>
              <button
                type="button"
                disabled={!hasBillListData}
                onClick={handleRefundClick}
                className={cn(
                  "w-full rounded-lg border border-slate-200 bg-white py-2.5 px-4 text-xs font-semibold text-slate-700 shadow-sm transition flex items-center justify-center gap-2",
                  !hasBillListData ? "opacity-60 cursor-not-allowed" : "hover:bg-slate-50"
                )}
              >
                Refund
              </button>
            </div>
          </div>
        </div>

        <AddBillItemsModal
          open={addServiceBillOpen}
          onOpenChange={setAddServiceBillOpen}
          dealId={appointmentId}
          fallbackPatientLabel={modalPatientLabel}
          fallbackDateTimeLabel={modalDateTime}
          fallbackStatus="Pending"
          onWorkOrderLoaded={(gdid) => {
            if (appointmentId) {
              markPaymentSummaryNeedsRefresh(appointmentId, gdid);
            }
            navigate(`/payments/${appointmentId}/create-bill?workOrder=${encodeURIComponent(gdid)}`);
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

        <PaymentDetailsDialog
          open={collectPaymentDialogOpen}
          onOpenChange={setCollectPaymentDialogOpen}
          paymentGdid={collectPaymentGdid}
          saleId={collectSaleId}
          patientType="Patient"
          overridePaymentData={collectPaymentData}
          overrideAdvanceAmountBalance={availableAdvanceNum}
          confirmAction="ConsolidatebillPayment"
          dealId={appointmentId}
          organizationGdid={collectOrgGdid}
          onPaymentSuccess={() => {
            setCollectPaymentDialogOpen(false);
            toast.success('Payment collected successfully!');
            if (appointmentId) {
              void fetchSummary();
            }
          }}
        />

        <AlertDialog open={refundDialogOpen} onOpenChange={setRefundDialogOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Confirm Refund</AlertDialogTitle>
              <AlertDialogDescription>
                Are you sure you want to process a refund of{' '}
                <span className="font-semibold text-slate-900">{formatInr(refundDue)}</span>?
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={refundLoading}>Cancel</AlertDialogCancel>
              <AlertDialogAction
                onClick={(e) => {
                  e.preventDefault();
                  void handleProcessRefund();
                }}
                disabled={refundLoading}
                className="bg-primary text-primary-foreground hover:bg-primary/90"
              >
                {refundLoading ? 'Processing...' : 'Yes, Refund'}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>



        <IndentDetailsDialog
          open={indentDetailsOpen}
          onOpenChange={(open) => {
            setIndentDetailsOpen(open);
            if (!open) {
              setDetailsHeader(null);
              setDetailsItems([]);
            }
          }}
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
                targetPath = `/payments/${encodeURIComponent(appointmentId || '')}/create-bill${q.toString() ? `?${q.toString()}` : ''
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
              void fetchSummary();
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
                  void fetchSummary();
                } else {
                  toast.success('The item has been deleted successfully.');
                  void loadIndentDetails(detailsHeader.IndentID);
                }
              }
            } catch (e) {
              toast.error(e instanceof Error ? e.message : 'Please try again.');
            }
          }}
        />
      </div>
    </MainLayout>
  );
};

function SummaryLine({
  label,
  value,
  valueClassName,
  compact,
}: {
  label: string;
  value: string;
  valueClassName?: string;
  compact?: boolean;
}) {
  return (
    <div className={cn('flex items-center justify-between gap-3', compact && 'min-h-0 py-0.5')}>
      <span className="text-slate-500">{label}</span>
      <span className={cn('font-semibold text-slate-900 tabular-nums shrink-0', valueClassName)}>{value}</span>
    </div>
  );
}

function PanelHeader({
  icon,
  title,
  placeholder,
  value,
  onChange,
}: {
  icon: ReactNode;
  title: string;
  placeholder: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div className="flex flex-col gap-3 border-b border-slate-100 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-center gap-2">
        {icon}
        <h2 className="text-base font-bold text-slate-900">{title}</h2>
      </div>
      <div className="relative w-full sm:w-44">
        <input
          type="search"
          placeholder={placeholder}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-3 pr-9 text-sm outline-none ring-primary/20 focus:ring-2"
        />
        <Search className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
      </div>
    </div>
  );
}

function SubHeaderRow({ left, right }: { left: string; right: string }) {
  return (
    <div className="grid grid-cols-2 gap-4 border-b border-slate-100 bg-[hsl(var(--table-header-bg))] px-4 py-2.5 text-xs font-bold uppercase tracking-wide text-primary">
      <span>{left}</span>
      <span>{right}</span>
    </div>
  );
}

export default PaymentSummary;
