import { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ChevronRight, CreditCard, Loader2, PackageSearch, User, Receipt, Phone } from 'lucide-react';
import { toast } from 'sonner';

import MainLayout from '@/components/layout/MainLayout';
import { Button } from '@/components/ui/button';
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
import { PaymentDetailsDialog } from '@/components/payment/PaymentDetailsDialog';

import { postToWorkflow } from '@/lib/api';
import {
  getConsolidateWorkOrderDataByPaymentGDIDs,
  type ConsolidateWorkorderItem,
  type ConsolidatePharmacyItem,
  type ConsolidateSalesReturnItem,
  type ConsolidateBillStatusItem,
  type ConsolidateSRBillNumItem,
} from '@/lib/workOrderWorkflow';
import { formatPatientAgeFromRecord } from '@/lib/patientAge';
import { cn } from '@/lib/utils';
import type { PaymentData } from '@/components/payment/types';

const formatInr = (n: number) =>
  `₹ ${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const APPOINTMENT_SUMMARY_WF = 'wf-appointmentsummarydetails';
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

async function resolvePaymentGdidFromBillList(
  dealId: string,
  workOrderId: string,
): Promise<{ paymentGdid: string | null; error?: string }> {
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
  let gdid: string | null = null;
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
      gdid = String(pg).trim();
      break;
    }
  }
  if (!gdid) return { paymentGdid: null, error: 'NO_PAYMENT_ROW' };
  return { paymentGdid: gdid };
}

const billCard =
  'rounded-xl border border-gray-200/90 bg-white shadow-[0_12px_32px_rgba(15,23,42,0.06)] dark:border-border dark:bg-card dark:shadow-none';
const labelCaps = 'text-[10px] font-bold uppercase tracking-widest text-muted-foreground';

export default function ConsolidateBill() {
  const navigate = useNavigate();
  const { appointmentId } = useParams();
  const [searchParams] = useSearchParams();
  const mode = searchParams.get('mode') as 'pharmacy' | 'consolidate' | null;
  const billsQuery = searchParams.get('bills')?.trim() ?? '';
  const checkedIds = billsQuery ? billsQuery.split(',').map((s) => s.trim()) : [];
  const refsQuery = searchParams.get('refs')?.trim() ?? '';
  const refIds = refsQuery ? refsQuery.split(',').map((s) => s.trim()) : [];

  const [patientDetails, setPatientDetails] = useState<Record<string, unknown> | null>(null);
  const [loadingHeader, setLoadingHeader] = useState(true);

  const [woItems, setWoItems] = useState<ConsolidateWorkorderItem[]>([]);
  const [pharmaItems, setPharmaItems] = useState<ConsolidatePharmacyItem[]>([]);
  const [salesReturnItems, setSalesReturnItems] = useState<ConsolidateSalesReturnItem[]>([]);
  const [workorderBills, setWorkorderBills] = useState<ConsolidateBillStatusItem[]>([]);
  const [pharmacyBills, setPharmacyBills] = useState<ConsolidateBillStatusItem[]>([]);
  const [salesReturnBills, setSalesReturnBills] = useState<ConsolidateBillStatusItem[]>([]);
  const [srBillNums, setSrBillNums] = useState<ConsolidateSRBillNumItem[]>([]);
  const [remainingBalances, setRemainingBalances] = useState<any[]>([]);
  const [loadingItems, setLoadingItems] = useState(true);
  const [advanceAmount, setAdvanceAmount] = useState<number | undefined>(undefined);

  const [paymentDialogOpen, setPaymentDialogOpen] = useState(false);
  const [paymentDialogGdid, setPaymentDialogGdid] = useState<string | null>(null);
  const [paymentDialogLoading, setPaymentDialogLoading] = useState(false);
  const [overridePaymentData, setOverridePaymentData] = useState<PaymentData | null>(null);

  const [refundDialogOpen, setRefundDialogOpen] = useState(false);
  const [refundLoading, setRefundLoading] = useState(false);

  useEffect(() => {
    async function fetchHeader() {
      if (!appointmentId) return;
      setLoadingHeader(true);
      try {
        const headerResponse = await postToWorkflow<unknown>(APPOINTMENT_SUMMARY_WF, {
          action: 'getDealHeader',
          DealID: appointmentId,
        });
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
        console.error('Error loading header', err);
      } finally {
        setLoadingHeader(false);
      }
    }
    void fetchHeader();
  }, [appointmentId]);

  useEffect(() => {
    async function fetchItems() {
      if (checkedIds.length === 0) {
        setLoadingItems(false);
        return;
      }
      setLoadingItems(true);
      try {
        const result = await getConsolidateWorkOrderDataByPaymentGDIDs(checkedIds, refIds, appointmentId);
        if (result.error) {
          console.error('Error fetching consolidate items', result.error);
          toast.error('Failed to load items.');
        }
        setWoItems(result.workorderItems);
        setPharmaItems(result.pharmacyItems);
        setSalesReturnItems(result.salesReturnItems);
        setWorkorderBills(result.workorderBills);
        setPharmacyBills(result.pharmacyBills);
        setSalesReturnBills(result.salesReturnBills);
        setSrBillNums(result.srBillNums);
        setRemainingBalances(result.remainingBalances || []);
        setAdvanceAmount(result.advanceAmount);
      } catch (err) {
        console.error('Error fetching items', err);
        toast.error('Failed to load items.');
      } finally {
        setLoadingItems(false);
      }
    }
    void fetchItems();
  }, [billsQuery, appointmentId]);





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

  const ipOp =
    patientDetails?.ConsolidateBillNumber != null
      ? String(patientDetails.ConsolidateBillNumber).trim()
      : appointmentId?.trim() || '—';

  /** Returns true when a status string represents a non-fully-paid state. */
  const isStatusPending = (statusLower: string) => {
    // "Not paid" contains the word "paid" so must be checked first.
    if (statusLower.includes('not paid')) return true;
    if (statusLower.includes('partially')) return true; // Partially paid is still pending
    return !statusLower.includes('paid');
  };

  /** Check if a bill is pending (not paid). */
  const isBillPending = (
    billId: number | string | undefined,
    bills: ConsolidateBillStatusItem[],
    isSalesReturn = false,
    itemReturnStatus?: string,
  ) => {
    if (billId == null) return true; // treat unknown as pending
    let match;
    if (isSalesReturn) {
      match = bills.find((b) => String(b.ReferenceID) === String(billId));
    } else {
      match = bills.find((b) => Number(b.Payment_GDID) === Number(billId));
    }

    if (match) {
      return isStatusPending(match.PaymentStatus.toLowerCase());
    }

    // Fallback for sales returns using the item's ReturnStatus
    if (isSalesReturn && itemReturnStatus) {
      return itemReturnStatus.toLowerCase() !== 'completed';
    }

    return true; // no status info = treat as pending
  };

  // Filter to only pending items for totals
  const pendingWoItems = woItems.filter((item) => isBillPending(item.Payment_GDID || item.InvoiceNumber || item.ConsolidateBillNumber || item.WorkOrder_GDID, workorderBills));
  const pendingPhItems = pharmaItems.filter((item) => isBillPending(item.Payment_GDID || item.InvoiceNumber || item.InvoiceID || item.Sale_ID, pharmacyBills));
  const pendingSrItems = salesReturnItems.filter((item) => {
    const returnId = item.ReturnID ?? (item as any).returnID ?? '';
    return isBillPending(returnId, salesReturnBills, true, item.ReturnStatus);
  });

  // Workorder summary (pending only)
  const subtotalWo = pendingWoItems.reduce((acc, row) => acc + Number(row.SalesRate || row.ItemPrice || 0) * Number(row.Quantity || 1), 0);
  const taxWo = pendingWoItems.reduce((acc, row) => acc + Number(row.Tax || 0), 0);
  const totalWo = pendingWoItems.reduce((acc, row) => acc + Number(row.TotalAmount || 0), 0);

  // Pharmacy summary (pending only)
  const subtotalPh = pendingPhItems.reduce((acc, row) => acc + Number(row.SalesRate || row.Price || 0) * Number(row.Quantity || 1), 0);
  const taxPh = pendingPhItems.reduce((acc, row) => acc + Number(row.Tax || row.TaxAmount || 0), 0);
  const totalPh = pendingPhItems.reduce((acc, row) => acc + Number(row.TotalAmount || row.Total || 0), 0);

  // SalesReturn summary (pending only — these reduce total)
  const totalSr = pendingSrItems.reduce((acc, row) => acc + Number(row.TotalAmount || 0), 0);

  // All items summary (paid + pending)
  const allTotalWo = woItems.reduce((acc, row) => acc + Number(row.TotalAmount || 0), 0);
  const allTotalPh = pharmaItems.reduce((acc, row) => acc + Number(row.TotalAmount || row.Total || 0), 0);
  const allTotalSr = salesReturnItems.reduce((acc, row) => acc + Number(row.TotalAmount || 0), 0);
  const overallTotalAmount = allTotalWo + allTotalPh - allTotalSr;

  // Tax for all items (paid + pending)
  const allTaxWo = woItems.reduce((acc, row) => acc + Number(row.Tax || 0), 0);
  const allTaxPh = pharmaItems.reduce((acc, row) => acc + Number(row.Tax || row.TaxAmount || 0), 0);
  const allTaxSr = salesReturnItems.reduce((acc, row) => acc + Number(row.SGSTAmount || 0) + Number(row.CGSTAmount || 0), 0);
  const overallTax = allTaxWo + allTaxPh - allTaxSr;
  const displayedSubtotal = overallTotalAmount - overallTax;

  const subtotal = totalWo + totalPh;
  const tax = taxWo + taxPh;
  const grandTotal = subtotal - totalSr;

  // Paid items summary
  // We no longer strictly need paidTotalWo etc. for the final math, because we will calculate amountLeftToPay
  // from the true RemainingBalances. But we can still calculate them for reference or fallback.
  const paidWoItems = woItems.filter((item) => !isBillPending(item.Payment_GDID || item.InvoiceNumber || item.ConsolidateBillNumber || item.WorkOrder_GDID, workorderBills));
  const paidPhItems = pharmaItems.filter((item) => !isBillPending(item.Payment_GDID || item.InvoiceNumber || item.InvoiceID || item.Sale_ID, pharmacyBills));
  const paidSrItems = salesReturnItems.filter((item) => {
    const returnId = item.ReturnID ?? (item as any).returnID ?? '';
    return !isBillPending(returnId, salesReturnBills, true, item.ReturnStatus);
  });

  const paidTotalWo = paidWoItems.reduce((acc, row) => acc + Number(row.TotalAmount || 0), 0);
  const paidTotalPh = paidPhItems.reduce((acc, row) => acc + Number(row.TotalAmount || row.Total || 0), 0);
  const paidTotalSr = paidSrItems.reduce((acc, row) => acc + Number(row.TotalAmount || 0), 0);
  // Calculate consolidatedBills so we can use it for both the UI summary and the payload
  const consolidatedBills: any[] = [];
  workorderBills.forEach(bill => {
    const gdid = String(bill.Payment_GDID || '');
    const refId = String(bill.ReferenceID || '');
    const billNum = String(bill.BillNumber || '');
    if (checkedIds.includes(gdid) || checkedIds.includes(refId)) {
      const billItems = pendingWoItems.filter(item => {
        const itemId = String(item.Payment_GDID || item.InvoiceNumber || item.ConsolidateBillNumber || item.WorkOrder_GDID || '');
        return (itemId === gdid && gdid !== '') || (itemId === refId && refId !== '') || (itemId === billNum && billNum !== '');
      });

      const balanceRecord = remainingBalances.find(rb => String(rb.Payment_GDID) === gdid || (refId !== '' && String(rb.ReferenceID) === refId));
      const itemSum = billItems.reduce((acc, row) => acc + Number(row.TotalAmount || 0), 0);
      const billTotal = billItems.length === 0 ? 0 : (balanceRecord && balanceRecord.RemainingBalance != null) ? Number(balanceRecord.RemainingBalance) : itemSum;

      const derivedRefId = billItems.length > 0 ? (billItems[0].WorkOrder_GDID || billItems[0].InvoiceNumber || billItems[0].ConsolidateBillNumber) : '';
      consolidatedBills.push({
        PaymentGDID: gdid,
        ReferenceID: refId || derivedRefId || billNum,
        ReferenceType: 'Workorder',
        GrandTotal: billTotal
      });
    }
  });
  pharmacyBills.forEach(bill => {
    const gdid = String(bill.Payment_GDID || '');
    const refId = String(bill.ReferenceID || '');
    const billNum = String(bill.BillNumber || '');
    if (checkedIds.includes(gdid) || checkedIds.includes(refId)) {
      const billItems = pendingPhItems.filter(item => {
        const itemId = String(item.Payment_GDID || item.InvoiceNumber || item.InvoiceID || item.Sale_ID || '');
        return (itemId === gdid && gdid !== '') || (itemId === refId && refId !== '') || (itemId === billNum && billNum !== '');
      });

      const balanceRecord = remainingBalances.find(rb => String(rb.Payment_GDID) === gdid || (refId !== '' && String(rb.ReferenceID) === refId));
      const itemSum = billItems.reduce((acc, row) => acc + Number(row.TotalAmount || row.Total || 0), 0);
      const billTotal = billItems.length === 0 ? 0 : (balanceRecord && balanceRecord.RemainingBalance != null) ? Number(balanceRecord.RemainingBalance) : itemSum;

      const derivedRefId = billItems.length > 0 ? (billItems[0].InvoiceNumber || billItems[0].InvoiceID || billItems[0].Sale_ID) : '';
      consolidatedBills.push({
        PaymentGDID: gdid,
        ReferenceID: refId || derivedRefId || billNum,
        ReferenceType: 'Pharmacy',
        GrandTotal: billTotal
      });
    }
  });
  // Group pendingSrItems to ensure they are captured even if salesReturnBills array is empty from backend
  const srGroups = new Map<string, any[]>();
  pendingSrItems.forEach(item => {
    const returnId = String(item.ReturnID ?? (item as any).returnID ?? item.InvoiceID ?? '');
    const matchSrBill = srBillNums.find((b) => String(b.ReferenceID) === returnId);
    const gdid = String(matchSrBill?.Payment_GDID || '');
    
    const effectiveId = gdid || returnId;
    if (!srGroups.has(effectiveId)) {
      srGroups.set(effectiveId, []);
    }
    srGroups.get(effectiveId)!.push({ item, gdid, returnId });
  });

  srGroups.forEach((groupData, effectiveId) => {
    const gdid = groupData[0].gdid;
    const refId = groupData[0].returnId;
    
    if (checkedIds.includes(effectiveId) || checkedIds.includes(refId) || checkedIds.includes(gdid)) {
      const billItems = groupData.map(g => g.item);
      
      const balanceRecord = remainingBalances.find(rb => gdid !== '' && String(rb.Payment_GDID) === gdid);
      const itemSum = billItems.reduce((acc, row) => acc + Number(row.TotalAmount || 0), 0);
      // Force positive absolute value so the explicit negative below handles the logic perfectly
      const rawTotal = (balanceRecord && balanceRecord.RemainingBalance != null && Number(balanceRecord.RemainingBalance) !== 0) ? Number(balanceRecord.RemainingBalance) : itemSum;
      const billTotal = Math.abs(rawTotal);

      const derivedRefId = billItems.length > 0 ? (billItems[0].ReturnID ?? (billItems[0] as any).returnID ?? billItems[0].InvoiceID) : '';
      consolidatedBills.push({
        PaymentGDID: gdid,
        ReferenceID: refId || derivedRefId || effectiveId,
        ReferenceType: 'Sales Return',
        GrandTotal: -billTotal
      });
    }
  });

  // Calculate actual amountLeftToPay from the consolidated bills which now correctly factor in RemainingBalances
  const amountLeftToPay = consolidatedBills.reduce((sum, bill) => sum + Number(bill.GrandTotal || 0), 0);

  // Overall amount paid is the original total cost minus what's currently left to pay
  const overallTotalPaid = overallTotalAmount - amountLeftToPay;

  // The backend's `RemainingBalance.DiscountAmount` is the sum of (Item Discounts + Additional Bill Discounts).
  // Because `item.TotalAmount` already subtracts Item Discounts, `overallTotalAmount` only misses the Additional Bill Discounts.
  // We extract the Additional Bill Discount and subtract it so it doesn't appear as "Already Paid".
  // We only want to consider backend discounts for Workorders and Pharmacy. Sales Returns might have 
  // mirrored DiscountAmount values which would artificially inflate the totalBackendDiscount.
  const validDiscountGDIDs = new Set([
    ...workorderBills.map(b => String(b.Payment_GDID)),
    ...pharmacyBills.map(b => String(b.Payment_GDID))
  ]);

  const totalBackendDiscount = remainingBalances
    .filter(rb => validDiscountGDIDs.has(String(rb.Payment_GDID)))
    .reduce((acc, rb) => acc + Number(rb.DiscountAmount || 0), 0);

  const totalItemDiscount = woItems.reduce((acc, item) => acc + Number(item.DiscountAmount || item.Discount || 0), 0) + 
                            pharmaItems.reduce((acc, item) => acc + Number(item.DiscountAmount || item.Discount || 0), 0);
  
  const additionalDiscount = Math.max(0, totalBackendDiscount - totalItemDiscount);
  const correctedTotalAmount = Math.round((overallTotalAmount - additionalDiscount) * 100) / 100;
  const correctedTotalPaid = Math.round((overallTotalPaid - additionalDiscount) * 100) / 100;

  const advanceToApply = advanceAmount || 0;
  const netAmountDue = amountLeftToPay - advanceToApply;
  const isRefund = netAmountDue < 0;
  const displayAmountDue = Math.abs(netAmountDue);

  const handleMakePayment = async () => {
    if (!appointmentId || checkedIds.length === 0 || !mode) return;

    const items: any[] = [];
    woItems.forEach(item => {
      items.push({
        id: item.ProductName || item.ItemName || `wo-${Math.random()}`,
        name: item.ProductName || item.ItemName || '',
        quantity: Number(item.Quantity || 1),
        price: Number(item.SalesRate || item.ItemPrice || item.TotalAmount || 0),
        medicineType: 'Workorder'
      });
    });
    pharmaItems.forEach(item => {
      items.push({
        id: item.ProductName || item.Name || `ph-${Math.random()}`,
        name: item.ProductName || item.Name || '',
        quantity: Number(item.Quantity || 1),
        price: Number(item.SalesRate || item.Price || item.TotalAmount || item.Total || 0),
        medicineType: 'Pharmacy'
      });
    });
    salesReturnItems.forEach(item => {
      items.push({
        id: item.ProductName || `sr-${Math.random()}`,
        name: item.ProductName || '',
        quantity: 1,
        price: -Number(item.TotalAmount || 0),
        medicineType: 'Sales Return'
      });
    });
    const patientTitle = patientDetails?.Title ? String(patientDetails.Title) : '';
    const patientFirstName = patientDetails?.PatientName || patientDetails?.Name ? String(patientDetails.PatientName || patientDetails.Name) : '';
    const patientSurname = patientDetails?.PatientSurname || patientDetails?.Surname ? String(patientDetails.PatientSurname || patientDetails.Surname) : '';

    const mockPaymentData: PaymentData = {
      Payment_GDID: checkedIds.join(','),
      PartyType: 'Patient',
      Title: patientTitle,
      FirstName: patientFirstName,
      Surname: patientSurname,
      PartyOrganizationName: '',
      Party_GDID: patientDetails?.Patient_GDID ? String(patientDetails.Patient_GDID) : '',
      SubTotal: String(Math.max(0, (allTotalWo + allTotalPh) - (allTaxWo + allTaxPh))),
      Discount: '0',
      DiscountAmount: String(additionalDiscount),
      TaxRate: '0',
      TaxAmount: String(Math.max(0, allTaxWo + allTaxPh)),
      Total: String(correctedTotalAmount),
      RemainingBalance: String(amountLeftToPay),
      AmountPaid: String(Math.max(0, correctedTotalPaid)),
      PaymentStatus: amountLeftToPay <= 0 ? 'Paid' : 'Pending',
      Items: items,
      SalesReturnAmount: String(allTotalSr),
      ConsolidatedBills: consolidatedBills,
      AdvanceAvailable: String(advanceAmount || 0),
      AdvanceUsed: String(Math.max(0, Math.min(amountLeftToPay, advanceToApply))),
    };

    setOverridePaymentData(mockPaymentData);
    setPaymentDialogGdid(checkedIds.join(','));
    setPaymentDialogOpen(true);
  };

  const handleProcessRefund = async () => {
    if (!appointmentId || checkedIds.length === 0) return;
    setRefundLoading(true);
    try {
      const { error } = await postToWorkflow<any>('wf-refund', {
        action: 'refund',
        DealID: appointmentId,
        Organization_GDID: String(orgGdid),
        bills: checkedIds.join(','),
        refundAmount: String(displayAmountDue),
      });
      if (error) throw new Error(typeof error === 'string' ? error : 'Refund failed');
      toast.success('Refund processed successfully');
      setRefundDialogOpen(false);
      window.location.reload();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Refund failed');
    } finally {
      setRefundLoading(false);
    }
  };

  /** Reload the page after a successful payment so the backend's confirmed status is fetched. */
  const handlePaymentSuccess = () => {
    window.location.reload();
  };

  /** Lookup payment status from the bill status array. */
  const getStatusForBill = (
    billId: number | string | undefined,
    bills: ConsolidateBillStatusItem[],
    isSalesReturn = false,
    itemReturnStatus?: string
  ) => {
    if (billId == null) return '';
    let match;
    if (isSalesReturn) {
      match = bills.find((b) => String(b.ReferenceID) === String(billId));
    } else {
      match = bills.find((b) => Number(b.Payment_GDID) === Number(billId));
    }

    if (match?.PaymentStatus) {
      return match.PaymentStatus;
    }

    if (isSalesReturn && itemReturnStatus) {
      if (itemReturnStatus.toLowerCase() === 'completed') return 'Paid';
      if (itemReturnStatus.toLowerCase() === 'draft') return 'Pending';
      return itemReturnStatus;
    }

    return '';
  };

  /** Render a colored status badge. */
  const renderStatusBadge = (status: string) => {
    if (!status) return <span className="text-xs text-slate-400">—</span>;
    const lower = status.toLowerCase();
    const isNotPaid = lower.includes('not paid');
    const isPartiallyPaid = !isNotPaid && lower.includes('partially');
    // "Not paid" contains "paid" so exclude it explicitly before checking isPaid.
    const isPaid = !isNotPaid && lower.includes('paid') && !isPartiallyPaid;
    const isPending = isNotPaid || lower.includes('pending');
    return (
      <span
        className={cn(
          'inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold',
          isPaid && 'bg-emerald-50 text-emerald-700',
          isPartiallyPaid && 'bg-blue-50 text-blue-700',
          isPending && 'bg-amber-50 text-amber-700',
          !isPaid && !isPending && !isPartiallyPaid && 'bg-slate-100 text-slate-600',
        )}
      >
        {status}
      </span>
    );
  };

  const orgGdid = woItems[0]?.Organization_GDID || pharmaItems[0]?.Organization_GDID || salesReturnItems[0]?.Organization_GDID || '';

  return (
    <MainLayout showTopSearch={false}>
      <div className="flex h-[calc(100vh-4rem)] flex-col bg-slate-50/50">
        {/* Header Section */}
        <div className="border-b border-border bg-white px-6 py-4 shadow-sm z-10">
          <div className="mx-auto max-w-screen-2xl">
            <div className="mb-4 flex items-center text-[13px] font-medium text-slate-500">
              <button
                type="button"
                onClick={() => navigate('/payments')}
                className="text-primary hover:underline"
              >
                Payments
              </button>
              <ChevronRight className="mx-1.5 h-3.5 w-3.5 opacity-50" />
              <button
                type="button"
                onClick={() => navigate(`/payments/${appointmentId}`)}
                className="text-primary hover:underline truncate max-w-[120px]"
              >
                {patientName !== '—' ? patientName : appointmentId}
              </button>
              <ChevronRight className="mx-1.5 h-3.5 w-3.5 opacity-50" />
              <span className="text-slate-900 font-semibold truncate max-w-[150px]">
                Consolidate Bill
              </span>
            </div>

            <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
              {/* Patient Info */}
              <div className="flex flex-1 items-start gap-4">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary ring-4 ring-primary/5">
                  <User className="h-6 w-6" />
                </div>
                {loadingHeader ? (
                  <div className="space-y-2">
                    <div className="h-6 w-48 animate-pulse rounded-md bg-slate-200" />
                    <div className="h-4 w-32 animate-pulse rounded-md bg-slate-100" />
                  </div>
                ) : (
                  <div className="min-w-0 flex-1">
                    <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl truncate">
                      {patientName}
                    </h1>
                    <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm font-medium text-slate-500">
                      <span className="flex items-center gap-1.5">
                        <User className="h-3.5 w-3.5 opacity-70" />
                        {genderAge}
                      </span>
                      <span className="flex items-center gap-1.5 text-slate-600">
                        <Phone className="h-3.5 w-3.5 opacity-70" />
                        {phone}
                      </span>
                      <span className="flex items-center gap-1.5">
                        ID: {ipOp}
                      </span>
                    </div>
                  </div>
                )}
              </div>


            </div>
          </div>
        </div>

        {/* Content Section */}
        <div className="mx-auto w-full max-w-screen-2xl flex-1 overflow-y-auto xl:overflow-hidden p-4 sm:p-6 lg:p-8 flex flex-col">
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_360px] xl:gap-8 flex-1 min-h-0">
            {/* List of Items */}
            <div className={cn(billCard, 'min-w-0 overflow-x-auto xl:overflow-auto')}>
              {loadingItems ? (
                <div className="flex items-center justify-center p-12">
                  <Loader2 className="h-6 w-6 animate-spin text-primary" />
                  <span className="ml-2 text-sm text-slate-500">Loading items...</span>
                </div>
              ) : woItems.length === 0 && pharmaItems.length === 0 && salesReturnItems.length === 0 ? (
                <div className="flex flex-col items-center justify-center p-12 text-center">
                  <PackageSearch className="mb-3 h-10 w-10 text-slate-300" />
                  <h3 className="text-sm font-semibold text-slate-900">No items found</h3>
                  <p className="text-sm text-slate-500">No bills or items were selected for consolidation.</p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {/* Workorder Section */}
                  {woItems.length > 0 && (
                    <div className="py-4 first:pt-0 last:pb-0">
                      <div className="px-4 py-3 sm:px-6">
                        <h2 className="text-base font-bold text-slate-900">Workorder</h2>
                      </div>
                      <div className="w-full">
                        <table className="w-full text-left text-sm table-fixed min-w-[900px]">
                          <thead>
                            <tr className="border-b border-slate-200 bg-slate-50/50">
                              <th className="px-4 py-3 font-semibold text-slate-700 w-[80px]">Bill No</th>
                              <th className="px-4 py-3 font-semibold text-slate-700 w-full">Item</th>
                              <th className="px-4 py-3 font-semibold text-slate-700 text-right w-[70px]">Qty</th>
                              <th className="px-4 py-3 font-semibold text-slate-700 text-right w-[100px]">Rate</th>
                              <th className="px-4 py-3 font-semibold text-slate-700 text-right w-[90px]">Discount</th>
                              <th className="px-4 py-3 font-semibold text-slate-700 text-right w-[90px]">Tax</th>
                              <th className="px-4 py-3 font-semibold text-slate-700 text-right w-[120px]">Total</th>
                              <th className="px-4 py-3 font-semibold text-slate-700 text-center w-[110px]">Status</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {woItems.map((item, i) => (
                              <tr key={i} className="hover:bg-slate-50/50 transition-colors align-middle">
                                <td className="px-4 py-3 text-slate-600 font-medium whitespace-nowrap">{item.Payment_GDID || item.InvoiceNumber || item.ConsolidateBillNumber || item.WorkOrder_GDID || '—'}</td>
                                <td className="px-4 py-3">
                                  <div className="font-medium text-slate-900 whitespace-normal break-words">{item.ProductName || item.ItemName || '—'}</div>
                                </td>
                                <td className="px-4 py-3 text-right text-slate-600 font-medium whitespace-nowrap">{item.Quantity || 1}</td>
                                <td className="px-4 py-3 text-right text-slate-600 font-medium whitespace-nowrap">{formatInr(Number(item.SalesRate || item.ItemPrice || 0))}</td>
                                <td className="px-4 py-3 text-right text-slate-600 font-medium whitespace-nowrap">{formatInr(Number(item.DiscountAmount || item.Discount || 0))}</td>
                                <td className="px-4 py-3 text-right text-slate-600 font-medium whitespace-nowrap">{formatInr(Number(item.Tax || 0))}</td>
                                <td className="px-4 py-3 text-right text-slate-900 font-semibold whitespace-nowrap">{formatInr(Number(item.TotalAmount || 0))}</td>
                                <td className="px-4 py-3 text-center whitespace-nowrap">{renderStatusBadge(getStatusForBill(item.Payment_GDID || item.InvoiceNumber || item.ConsolidateBillNumber || item.WorkOrder_GDID, workorderBills))}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {/* Pharmacy Section */}
                  {pharmaItems.length > 0 && (
                    <div className="py-4 first:pt-0 last:pb-0">
                      <div className="px-4 py-3 sm:px-6">
                        <h2 className="text-base font-bold text-slate-900">Pharmacy</h2>
                      </div>
                      <div className="w-full">
                        <table className="w-full text-left text-sm table-fixed min-w-[900px]">
                          <thead>
                            <tr className="border-b border-slate-200 bg-slate-50/50">
                              <th className="px-4 py-3 font-semibold text-slate-700 w-[80px]">Bill No</th>
                              <th className="px-4 py-3 font-semibold text-slate-700 w-full">Product</th>
                              <th className="px-4 py-3 font-semibold text-slate-700 text-right w-[70px]">Qty</th>
                              <th className="px-4 py-3 font-semibold text-slate-700 text-right w-[100px]">Rate</th>
                              <th className="px-4 py-3 font-semibold text-slate-700 text-right w-[90px]">Discount</th>
                              <th className="px-4 py-3 font-semibold text-slate-700 text-right w-[90px]">Tax</th>
                              <th className="px-4 py-3 font-semibold text-slate-700 text-right w-[120px]">Total</th>
                              <th className="px-4 py-3 font-semibold text-slate-700 text-center w-[110px]">Status</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {pharmaItems.map((item, i) => (
                              <tr key={i} className="hover:bg-slate-50/50 transition-colors align-middle">
                                <td className="px-4 py-3 text-slate-600 font-medium whitespace-nowrap">{item.Payment_GDID || item.InvoiceNumber || item.InvoiceID || item.Sale_ID || '—'}</td>
                                <td className="px-4 py-3">
                                  <div className="font-medium text-slate-900 whitespace-normal break-words">{item.ProductName || item.Name || '—'}</div>
                                  {item.ExpiryDate && (
                                    <div className="text-xs text-slate-400 mt-0.5 whitespace-nowrap">Exp: {item.ExpiryDate}</div>
                                  )}
                                </td>
                                <td className="px-4 py-3 text-right text-slate-600 font-medium whitespace-nowrap">{item.Quantity || 1}</td>
                                <td className="px-4 py-3 text-right text-slate-600 font-medium whitespace-nowrap">{formatInr(Number(item.SalesRate || item.Price || 0))}</td>
                                <td className="px-4 py-3 text-right text-slate-600 font-medium whitespace-nowrap">{formatInr(Number(item.DiscountAmount || item.Discount || 0))}</td>
                                <td className="px-4 py-3 text-right text-slate-600 font-medium whitespace-nowrap">{formatInr(Number(item.Tax || item.TaxAmount || 0))}</td>
                                <td className="px-4 py-3 text-right text-slate-900 font-semibold whitespace-nowrap">{formatInr(Number(item.TotalAmount || item.Total || 0))}</td>
                                <td className="px-4 py-3 text-center whitespace-nowrap">{renderStatusBadge(getStatusForBill(item.Payment_GDID || item.InvoiceNumber || item.InvoiceID || item.Sale_ID, pharmacyBills))}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {/* Sales Return Section */}
                  {salesReturnItems.length > 0 && (
                    <div className="py-4 first:pt-0 last:pb-0">
                      <div className="px-4 py-3 sm:px-6">
                        <h2 className="text-base font-bold text-slate-900">Sales Return</h2>
                      </div>
                      <div className="w-full">
                        <table className="w-full text-left text-sm table-fixed min-w-[900px]">
                          <thead>
                            <tr className="border-b border-slate-200 bg-slate-50/50">
                              <th className="px-4 py-3 font-semibold text-slate-700 w-[80px]">Bill No</th>
                              <th className="px-4 py-3 font-semibold text-slate-700 w-full">Product</th>
                              <th className="px-4 py-3 font-semibold text-slate-700 text-right w-[175px]">SGST</th>
                              <th className="px-4 py-3 font-semibold text-slate-700 text-right w-[175px]">CGST</th>
                              <th className="px-4 py-3 font-semibold text-slate-700 text-right w-[120px]">Total</th>
                              <th className="px-4 py-3 font-semibold text-slate-700 text-center w-[110px]">Status</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {salesReturnItems.map((item, i) => {
                              const returnId = item.ReturnID ?? (item as any).returnID ?? '';
                              const mappedStatus = getStatusForBill(returnId, salesReturnBills, true, item.ReturnStatus);
                              const matchSrBill = srBillNums.find((b) => String(b.ReferenceID) === String(returnId));
                              const displayBillNo = matchSrBill?.Payment_GDID || returnId || '—';
                              return (
                                <tr key={i} className="hover:bg-slate-50/50 transition-colors align-middle">
                                  <td className="px-4 py-3 text-slate-600 font-medium whitespace-nowrap">{displayBillNo}</td>
                                  <td className="px-4 py-3">
                                    <div className="font-medium text-slate-900 whitespace-normal break-words">{item.ProductName}</div>
                                    {item.ExpiryDate && (
                                      <div className="text-xs text-slate-400 mt-0.5 whitespace-nowrap">Exp: {item.ExpiryDate}</div>
                                    )}
                                  </td>
                                  <td className="px-4 py-3 text-right text-slate-600 font-medium whitespace-nowrap">{formatInr(Number(item.SGSTAmount || 0))}</td>
                                  <td className="px-4 py-3 text-right text-slate-600 font-medium whitespace-nowrap">{formatInr(Number(item.CGSTAmount || 0))}</td>
                                  <td className="px-4 py-3 text-right text-slate-900 font-semibold whitespace-nowrap">{formatInr(Number(item.TotalAmount || 0))}</td>
                                  <td className="px-4 py-3 text-center whitespace-nowrap">{renderStatusBadge(mappedStatus)}</td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}


                </div>
              )}
            </div>

            {/* Payment Summary Sidebar */}
            <div className="flex flex-col gap-6 xl:max-h-full xl:overflow-y-auto">
              <div className={cn(billCard, 'overflow-hidden')}>
                <div className="bg-slate-50/80 px-5 py-4 border-b border-border">
                  <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                    <Receipt className="h-4 w-4 text-primary" />
                    Payment Summary
                  </h2>
                </div>
                <div className="p-5 space-y-4">
                  <div className="flex flex-col gap-3 pt-1">
                    <div className="flex justify-between items-center">
                      <span className="text-base font-bold text-slate-900">Total Amount</span>
                      <span className="text-xl font-black text-slate-900 tabular-nums tracking-tight">
                        {formatInr(correctedTotalAmount)}
                      </span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-base font-bold text-slate-900">Total Amount Paid</span>
                      <span className="text-xl font-black text-slate-900 tabular-nums tracking-tight">
                        {formatInr(Math.max(0, correctedTotalPaid))}
                      </span>
                    </div>
                    {advanceAmount !== undefined && (
                      <div className="flex justify-between items-center">
                        <span className="text-base font-bold text-slate-900">Advance Available</span>
                        <span className="text-xl font-black text-slate-900 tabular-nums tracking-tight">
                          {formatInr(advanceAmount)}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between items-center">
                      <span className="text-base font-bold text-slate-900">
                        {isRefund ? 'Remaining Advance' : 'Amount Due'}
                      </span>
                      <span className="text-xl font-black text-slate-900 tabular-nums tracking-tight">
                        {formatInr(displayAmountDue)}
                      </span>
                    </div>
                  </div>

                  <div className="pt-4">
                    <Button
                      onClick={handleMakePayment}
                      disabled={paymentDialogLoading || (woItems.length === 0 && pharmaItems.length === 0 && salesReturnItems.length === 0)}
                      className="w-full h-12 text-base font-bold shadow-sm"
                    >
                      {paymentDialogLoading ? (
                        <Loader2 className="mr-2 h-5 w-5 animate-spin" />
                      ) : (
                        <CreditCard className="mr-2 h-5 w-5" />
                      )}
                      {pendingWoItems.length === 0 && pendingPhItems.length === 0 && pendingSrItems.length === 0 ? 'Payment Details' : 'Make Payment'}
                    </Button>
                  </div>
                </div>
              </div>
              
              {(isRefund && amountLeftToPay <= 0 && pendingSrItems.length === 0 && pendingWoItems.length === 0 && pendingPhItems.length === 0) && (
                <div>
                  <Button
                    onClick={() => setRefundDialogOpen(true)}
                    disabled={paymentDialogLoading || refundLoading}
                    className="w-full h-12 text-base font-bold shadow-sm mt-4"
                  >
                    <Receipt className="mr-2 h-5 w-5" />
                    Process Refund
                  </Button>
                </div>
              )}
            </div>

          </div>
        </div>
      </div>

      <PaymentDetailsDialog
        open={paymentDialogOpen}
        onOpenChange={setPaymentDialogOpen}
        paymentGdid={paymentDialogGdid || ''}
        saleId={refIds.length > 0 ? refIds.filter(Boolean).join(',') : checkedIds.join(',')}
        patientType="Patient"
        overridePaymentData={overridePaymentData}
        confirmAction="ConsolidatebillPayment"
        dealId={appointmentId}
        organizationGdid={String(orgGdid)}
        onPaymentSuccess={handlePaymentSuccess}
      />

      <AlertDialog open={refundDialogOpen} onOpenChange={setRefundDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Process Refund</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to process a refund of {formatInr(displayAmountDue)} for this transaction?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={refundLoading}>Cancel</AlertDialogCancel>
            <AlertDialogAction 
              onClick={(e) => { e.preventDefault(); void handleProcessRefund(); }}
              disabled={refundLoading}
              className="bg-primary text-primary-foreground hover:bg-primary/90"
            >
              {refundLoading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Confirm Refund
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </MainLayout>
  );
}
