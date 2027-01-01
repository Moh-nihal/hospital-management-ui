/* eslint-disable @typescript-eslint/no-explicit-any */
import { useCallback, useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import {
    ChevronDown,
    User,
    UserCheck,
    ShoppingCart,
    CreditCard,
    Banknote,
    Smartphone,
    Shield,
    Building,
    Wallet,
} from 'lucide-react';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { postPaymentWorkflow, runGenerateBillPreviewInNewTab, runConsolidatedBillPreviewInNewTab } from '@/lib/paymentWorkflow';
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogDescription,
    DialogFooter,
} from '@/components/ui/dialog';
import type {
    MedicineItem,
    PaymentData,
    PaymentHistoryItem,
    SplitPaymentRow,
} from '@/components/payment/types';

function newSplitId(): string {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return crypto.randomUUID();
    }
    return `sp-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

/** API may send Items as JSON string, empty string "", or a parsed array — always return MedicineItem[]. */
function normalizePaymentItems(raw: unknown): MedicineItem[] {
    let list: any[] = [];

    if (raw == null) {
        return [];
    }
    if (Array.isArray(raw)) {
        list = raw;
    } else if (typeof raw === 'string') {
        const t = raw.trim();
        if (!t || t === 'null' || t === '[]') {
            return [];
        }
        try {
            const parsed = JSON.parse(t);
            if (!Array.isArray(parsed)) {
                return [];
            }
            list = parsed;
        } catch {
            return [];
        }
    } else {
        return [];
    }

    // Keep every line as returned (same product id can appear multiple times with qty 1 each).
    return list.map((item: any, index: number) => {
        const productId = String(item.id || item.productId || item.skuId || '');
        const lineId = String(item.itemId ?? item.ItemId ?? item.rowID ?? '').trim();
        return {
            id: lineId || (productId ? `${productId}-${index}` : `line-${index}`),
            name: item.name || item.productName || '',
            strength: item.strength || item.batch,
            quantity: Number(item.quantity || item.returnedQty || 0),
            price: Number(item.price || item.unitPrice || item.mrp || 0),
            medicineType: item.medicineType,
        };
    });
}

export interface PaymentDetailsDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    paymentGdid: string | null;
    indentId?: number | null;
    saleId?: string | null;
    userId?: string;
    userEmail?: string;
    patientType?: string | null;
    onPaymentSuccess?: () => void;
    overridePaymentData?: PaymentData | null;
    overrideAdvanceAmountBalance?: number | null;
    confirmAction?: string;
    dealId?: string;
    organizationGdid?: string | number;
}

export function PaymentDetailsDialog({
    open,
    onOpenChange,
    paymentGdid,
    indentId = null,
    saleId = null,
    userId = '',
    userEmail = '',
    patientType = null,
    onPaymentSuccess,
    overridePaymentData = null,
    overrideAdvanceAmountBalance = null,
    confirmAction = 'confirmPayment',
    dealId = '',
    organizationGdid = '',
}: PaymentDetailsDialogProps) {
    const [isGenerating, setIsGenerating] = useState(false);
    const [paymentData, setPaymentData] = useState<PaymentData | null>(null);
    const [paymentHistory, setPaymentHistory] = useState<PaymentHistoryItem[]>([]);
    const [advanceAmountBalance, setAdvanceAmountBalance] = useState<number | null>(null);
    const [loading, setLoading] = useState(false);
    const [isConfirming, setIsConfirming] = useState(false);
    const [isCancelling, setIsCancelling] = useState(false);

    const [splitPayments, setSplitPayments] = useState<SplitPaymentRow[]>([
        { id: newSplitId(), mode: '', amount: '' },
    ]);
    const [openDropdownId, setOpenDropdownId] = useState<string | null>(null);

    const [remarks, setRemarks] = useState('');
    const [cancelRemarks, setCancelRemarks] = useState('');
    const [isCancelDialogOpen, setIsCancelDialogOpen] = useState(false);
    const [isRefundMenuOpen, setIsRefundMenuOpen] = useState(false);
    const { toast } = useToast();
    const dropdownRef = useRef<HTMLDivElement>(null);
    const refundDropdownRef = useRef<HTMLDivElement>(null);

    const totalSplitAmount = splitPayments.reduce(
        (sum, sp) => sum + (Number(sp.amount) || 0),
        0
    );

    const totalAmount = paymentData ? Number(paymentData.Total).toFixed(2) : '0.00';
    const hasValidPaymentHistory =
        paymentHistory.length > 0 &&
        paymentHistory.some(
            (history) => history.Payment_GDID && !isNaN(Number(history.AmountPaid))
        );
    const remainingBalance = paymentData
        ? Number(paymentData.RemainingBalance).toFixed(2)
        : '0.00';
    const advanceCovering = Number(paymentData?.AdvanceUsed || 0);
    const netRemainingBalance = Math.max(0, Number(remainingBalance) - advanceCovering);
    const trueRemainingBalance = Number(remainingBalance) - advanceCovering;
    const excessAmountRaw = totalSplitAmount - trueRemainingBalance;
    const changeToReturn = excessAmountRaw > 0 ? excessAmountRaw.toFixed(2) : '0.00';
    const remainingAfterSplits = Math.max(
        0,
        netRemainingBalance - totalSplitAmount
    ).toFixed(2);

    const isCreateBillFlow = confirmAction !== 'ConsolidatebillPayment';

    const statusLower = paymentData?.PaymentStatus?.toLowerCase() || '';
    const isStatusPaid = statusLower === 'paid full' || statusLower === 'paid' || statusLower === 'completed';
    const isStatusPending = statusLower === 'pending' || statusLower === 'unpaid';

    /** Treat as settled when status says so or remaining balance is effectively zero (provided it isn't pending/unpaid). */
    const isPaidFull = Boolean(
        paymentData &&
            (((isStatusPaid ||
                (!isStatusPending && Number.isFinite(Number(paymentData.RemainingBalance)) &&
                    Math.abs(Number(paymentData.RemainingBalance)) < 0.005)) &&
                trueRemainingBalance >= -0.005) ||
                (isCreateBillFlow && trueRemainingBalance < -0.005))
    );

    /** Any non-trivial collection (partial or full) — bill cancel must stay off. */
    const hasAnyRecordedPayment = Boolean(
        paymentData &&
            ((Number.isFinite(Number(paymentData.AmountPaid)) &&
                Math.abs(Number(paymentData.AmountPaid)) >= 0.005) ||
                paymentHistory.some(
                    (h) =>
                        h.Payment_GDID &&
                        Number.isFinite(Number(h.AmountPaid)) &&
                        Math.abs(Number(h.AmountPaid)) >= 0.005,
                )),
    );

    const isCancelBillDisabled = isPaidFull || hasAnyRecordedPayment;

    useEffect(() => {
        if (!open) {
            setIsCancelDialogOpen(false);
            setCancelRemarks('');
            setIsRefundMenuOpen(false);
        }
    }, [open]);

    useEffect(() => {
        if (paymentData && !hasValidPaymentHistory) {
            const advCover = Number(paymentData.AdvanceUsed || 0);
            if (Number(paymentData.RemainingBalance) > 0 && advCover >= Number(paymentData.RemainingBalance)) {
                setSplitPayments([]);
            } else {
                setSplitPayments([
                    {
                        id: newSplitId(),
                        mode: '',
                        amount: Math.max(0, Number(paymentData.RemainingBalance) - advCover).toFixed(2),
                    },
                ]);
            }
        } else {
            setSplitPayments([{ id: newSplitId(), mode: '', amount: '' }]);
        }
    }, [paymentData, hasValidPaymentHistory]);

    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (
                dropdownRef.current &&
                !dropdownRef.current.contains(event.target as Node)
            ) {
                setOpenDropdownId(null);
            }
            if (
                refundDropdownRef.current &&
                !refundDropdownRef.current.contains(event.target as Node)
            ) {
                setIsRefundMenuOpen(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    const loadPaymentDetails = useCallback(async (signal?: AbortSignal) => {
        if (!paymentGdid) return;

        setLoading(true);
        try {
            const { data, error } = await postPaymentWorkflow<any>(
                {
                    action: 'getPaymentDetails',
                    Payment_GDID: paymentGdid,
                },
                signal,
            );

            if (signal?.aborted) return;
            if (error) {
                if (error === 'Request cancelled') return;
                throw new Error(error);
            }

            const row = Array.isArray(data) ? data[0] : data;
            const paymentDetailsStr = row?.PaymentDetails;
            const doctorDetailsStr = row?.DoctorDetails;
            const paymentHistoryStr = row?.PaymentHistory;
            const advancePaymentStr = row?.AdvancePaymentAmount;

            if (!paymentDetailsStr) {
                setPaymentData(null);
                setPaymentHistory([]);
                setAdvanceAmountBalance(null);
                return;
            }

            try {
                const paymentDetailsArr = JSON.parse(paymentDetailsStr);
                if (!paymentDetailsArr?.length) {
                    setPaymentData(null);
                    setPaymentHistory([]);
                    setAdvanceAmountBalance(null);
                    return;
                }

                const payment = paymentDetailsArr[0];

                payment.Items = normalizePaymentItems(payment.Items);

                if (doctorDetailsStr) {
                    try {
                        const doctorDetailsArr = JSON.parse(doctorDetailsStr);
                        if (doctorDetailsArr?.length > 0) {
                            const doctorDetails = doctorDetailsArr[0];
                            payment.DoctorGDID = doctorDetails.DoctorGDID || '';
                            payment.DoctorTitle = doctorDetails.DoctorTitle || '';
                            payment.DoctorName = doctorDetails.DoctorName || '';
                            payment.DoctorSurname = doctorDetails.DoctorSurname || '';
                        }
                    } catch {
                        payment.DoctorGDID = '';
                        payment.DoctorTitle = '';
                        payment.DoctorName = '';
                        payment.DoctorSurname = '';
                    }
                } else {
                    payment.DoctorGDID = '';
                    payment.DoctorTitle = '';
                    payment.DoctorName = '';
                    payment.DoctorSurname = '';
                }

                if (
                    paymentHistoryStr &&
                    paymentHistoryStr !== 'null' &&
                    paymentHistoryStr !== '[[]]'
                ) {
                    try {
                        const historyArr = JSON.parse(paymentHistoryStr);
                        if (
                            Array.isArray(historyArr) &&
                            historyArr.length > 0 &&
                            !(
                                historyArr.length === 1 &&
                                Array.isArray(historyArr[0]) &&
                                historyArr[0].length === 0
                            )
                        ) {
                            const sortedHistory = historyArr.sort(
                                (a: PaymentHistoryItem, b: PaymentHistoryItem) =>
                                    (b.Receipt_ID || 0) - (a.Receipt_ID || 0)
                            );
                            setPaymentHistory(sortedHistory);
                        } else {
                            setPaymentHistory([]);
                        }
                    } catch {
                        setPaymentHistory([]);
                    }
                } else {
                    setPaymentHistory([]);
                }

                if (
                    advancePaymentStr &&
                    advancePaymentStr !== 'null' &&
                    advancePaymentStr !== '[[]]'
                ) {
                    try {
                        const advanceArr = JSON.parse(advancePaymentStr);
                        if (
                            Array.isArray(advanceArr) &&
                            advanceArr.length > 0 &&
                            advanceArr[0]?.AdvanceAmountBalance
                        ) {
                            setAdvanceAmountBalance(
                                Number(advanceArr[0].AdvanceAmountBalance)
                            );
                        } else {
                            setAdvanceAmountBalance(null);
                        }
                    } catch {
                        setAdvanceAmountBalance(null);
                    }
                } else {
                    setAdvanceAmountBalance(null);
                }

                payment.PartyType = payment.PartyType || '';
                payment.Title = payment.Title || '';
                payment.FirstName = payment.FirstName || '';
                payment.Surname = payment.Surname || '';
                payment.PartyOrganizationName = payment.PartyOrganizationName || '';
                payment.Party_GDID = payment.Party_GDID || '';
                payment.PaymentStatus = payment.PaymentStatus || '';
                payment.AmountPaid = payment.AmountPaid || '0';
                payment.RemainingBalance =
                    payment.RemainingBalance !== undefined
                        ? String(payment.RemainingBalance)
                        : '0';

                setPaymentData(payment);
            } catch (error) {
                console.error('Error parsing payment data:', error);
                setPaymentData(null);
                setPaymentHistory([]);
                setAdvanceAmountBalance(null);
            }
        } catch (error) {
            console.error('Error fetching payment details:', error);
            setPaymentData(null);
            setPaymentHistory([]);
            setAdvanceAmountBalance(null);
            toast({
                title: 'Error',
                description: 'Failed to fetch payment details.',
                variant: 'destructive',
            });
        } finally {
            setLoading(false);
        }
    }, [paymentGdid, toast]);

    useEffect(() => {
        if (!open) return;
        if (overridePaymentData) {
            setPaymentData(overridePaymentData);
            setPaymentHistory([]);
            setAdvanceAmountBalance(overrideAdvanceAmountBalance);
            return;
        }
        if (!paymentGdid) return;
        const ac = new AbortController();
        void loadPaymentDetails(ac.signal);
        return () => ac.abort();
    }, [open, paymentGdid, overridePaymentData, loadPaymentDetails, overrideAdvanceAmountBalance]);

    const handleCancel = () => {
        if (overridePaymentData) {
            toast({ title: 'Preview Mode', description: 'Action not supported in preview mode.', variant: 'destructive' });
            return;
        }
        if (!paymentGdid || isCancelling || isCancelBillDisabled) return;
        setIsCancelDialogOpen(true);
    };

    const handleConfirmCancel = async () => {
        setIsCancelling(true);
        try {
            const payload = {
                action: 'cancelPayment',
                Payment_GDID: paymentGdid,
                indentId,
                patientType,
                email: userEmail,
                userId,
                cancelRemarks,
            };
            const { error } = await postPaymentWorkflow<any>(
                payload as Record<string, unknown>,
            );

            if (error) {
                throw new Error(error);
            }

            toast({
                title: 'Payment Cancelled',
                description: 'The Bill process has been cancelled.',
            });

            setIsCancelDialogOpen(false);
            setCancelRemarks('');
            onOpenChange(false);
            onPaymentSuccess?.();
        } catch (error) {
            console.error('Cancellation error:', error);
            toast({
                title: 'Cancellation Error',
                description:
                    error instanceof Error ? error.message : 'An unknown error occurred',
                variant: 'destructive',
            });
        } finally {
            setIsCancelling(false);
        }
    };

    const handleConfirmPayment = async (overrideRefund?: boolean) => {
        if (!paymentData || isConfirming || isPaidFull) return;

        const validSplits = splitPayments.filter(
            (sp) => sp.mode && Number(sp.amount) > 0
        );

        const advanceCovering = Number(paymentData.AdvanceUsed || 0);
        if (validSplits.length === 0 && Number(remainingBalance) > advanceCovering) {
            toast({
                title: 'Payment Mode Required',
                description: 'Please add at least one payment mode with an amount.',
                variant: 'destructive',
            });
            return;
        }
        const missingMode = splitPayments.find(
            (sp) => Number(sp.amount) > 0 && !sp.mode
        );
        if (missingMode) {
            toast({
                title: 'Payment Mode Required',
                description: 'Please select a payment mode for every split entry.',
                variant: 'destructive',
            });
            return;
        }

        setIsConfirming(true);
        try {
            let runningRemaining = Number(remainingBalance);

            const getModeAmount = (mode: string): string => {
                const split = validSplits.find((sp) => sp.mode === mode);
                if (!split) return '0.00';
                let splitAmount = Number(split.amount);
                if (splitAmount <= 0) return '0.00';
                // Only cap 'Adjusted from Advance' at the actual advance balance available
                if (mode === 'Adjusted from Advance' && advanceAmountBalance !== null) {
                    splitAmount = Math.min(splitAmount, advanceAmountBalance);
                }
                return splitAmount.toFixed(2);
            };

            const cashAmt = getModeAmount('cash');
            const cardAmt = getModeAmount('card');
            const upiAmt = getModeAmount('upi');
            const insuranceAmt = getModeAmount('insurance');
            const neftAmt = getModeAmount('bank-neft');
            const advanceAmt = getModeAmount('Adjusted from Advance');
            
            runningRemaining = Math.max(0, netRemainingBalance - totalSplitAmount);

            const totalModesUsed = validSplits.length + (advanceCovering > 0 ? 1 : 0);
            const finalPaymentMode = totalModesUsed > 1 
                ? 'splitPayment' 
                : validSplits.length === 1 ? validSplits[0].mode : 'Advance';
            
            let remainingFunds = totalSplitAmount + advanceCovering;

            const sortedBills = [...(paymentData.ConsolidatedBills || [])].sort((a, b) => {
                const aTotal = Number(a.GrandTotal || 0);
                const bTotal = Number(b.GrandTotal || 0);
                return aTotal - bTotal;
            });

            let availableBuckets = {
                AdjustedfromAdvance: Number(paymentData.AdvanceUsed || 0) + Number(advanceAmt || 0),
                cash: Number(cashAmt || 0),
                card: Number(cardAmt || 0),
                upi: Number(upiAmt || 0),
                'bank-neft': Number(neftAmt || 0),
                insurance: Number(insuranceAmt || 0),
            };

            const formattedBills = sortedBills.map((bill: any) => {
                const isSalesReturn = String(bill.ReferenceType || '').trim().toLowerCase().startsWith('sales return');
                const amountNeeded = Number(bill.GrandTotal || 0);
                const allocated = isSalesReturn
                    ? Math.abs(amountNeeded)
                    : Math.min(amountNeeded, remainingFunds);

                if (!isSalesReturn) {
                    remainingFunds = Math.max(0, remainingFunds - allocated);
                }
                const billRemaining = isSalesReturn ? 0 : amountNeeded - allocated;
                
                let status = "Pending";
                if (isSalesReturn || allocated >= amountNeeded) {
                    status = "Paid Full";
                } else if (allocated > 0) {
                    status = "Partially Paid";
                }

                const allocatedModes = {
                    AdjustedfromAdvance: 0,
                    cash: 0,
                    card: 0,
                    upi: 0,
                    'bank-neft': 0,
                    insurance: 0
                };

                let amountToDistribute = isSalesReturn ? 0 : allocated;
                const modesToProcess = ['AdjustedfromAdvance', 'cash', 'card', 'upi', 'bank-neft', 'insurance'] as const;

                for (const mode of modesToProcess) {
                    if (amountToDistribute <= 0) break;

                    const availableInBucket = availableBuckets[mode];
                    if (availableInBucket > 0) {
                        const takeAmount = Math.min(amountToDistribute, availableInBucket);
                        allocatedModes[mode] = takeAmount;
                        availableBuckets[mode] -= takeAmount;
                        amountToDistribute -= takeAmount;
                    }
                }

                return {
                    PaymentMode: finalPaymentMode,
                    RemainingBalance: String(billRemaining.toFixed(2)),
                    AmountGiven: String(allocated.toFixed(2)),
                    DateTIme: (() => { const d = new Date(); const pad = (n: number) => String(n).padStart(2, '0'); return `${pad(d.getDate())}-${pad(d.getMonth() + 1)}-${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`; })(),
                    UserEmail: userEmail || "",
                    PaymentGDID: bill.PaymentGDID || "",
                    ReferenceID: bill.ReferenceID || "",
                    PaymentStatus: status,
                    ReferenceType: bill.ReferenceType || "",
                    Organization_GDID: String(organizationGdid) || "",
                    cash: String(allocatedModes.cash.toFixed(2)),
                    card: String(allocatedModes.card.toFixed(2)),
                    upi: String(allocatedModes.upi.toFixed(2)),
                    insurance: String(allocatedModes.insurance.toFixed(2)),
                    'bank-neft': String(allocatedModes['bank-neft'].toFixed(2)),
                    AdjustedfromAdvance: String(allocatedModes.AdjustedfromAdvance.toFixed(2))
                };
            });

            const totalAdvanceUsed = Number(paymentData.AdvanceUsed || 0) + Number(advanceAmt);
            const advanceAvailable = Number(paymentData.AdvanceAvailable || 0);

            const trueRemainingBalance = Number(remainingBalance) - advanceCovering;
            const excessAmount = Math.max(0, totalSplitAmount - trueRemainingBalance);

            const basePayload = {
                action: confirmAction,
                Payment_GDID: paymentGdid,
                userId,
                email: userEmail,
                saleId,
                cash: cashAmt,
                card: cardAmt,
                upi: upiAmt,
                insurance: insuranceAmt,
                'bank-neft': neftAmt,
                remainingBalance: runningRemaining.toFixed(2),
                remarks,
            };

            const payload = isCreateBillFlow
                ? {
                      ...basePayload,
                      paymentMode: validSplits.length === 1 ? validSplits[0].mode : 'splitPayment',
                      amountGiven: totalSplitAmount.toFixed(2),
                      adjustedFromAdvance: advanceAmt,
                      advanceAvailable: advanceAvailable.toFixed(2),
                      advanceUsed: totalAdvanceUsed.toFixed(2),
                      advanceSaved: excessAmount.toFixed(2),
                  }
                : {
                      ...basePayload,
                      paymentMode: finalPaymentMode,
                      amountGiven: (totalSplitAmount + advanceCovering).toFixed(2),
                      advanceAvailable: advanceAvailable.toFixed(2),
                      advanceUsed: totalAdvanceUsed.toFixed(2),
                      advanceSaved: excessAmount.toFixed(2),
                      items: formattedBills ? JSON.stringify(formattedBills) : undefined,
                      ...(overrideRefund ? { refund: 'Yes' } : {}),
                  };

            const { data: confirmData, error } = await postPaymentWorkflow<any>(
                payload as Record<string, unknown>,
            );

            if (error) {
                throw new Error(error);
            }

            const result = confirmData;
            const paymentResult = Array.isArray(result) ? result[0] : result;
            if (paymentResult?.status?.toLowerCase() !== 'completed') {
                throw new Error(
                    paymentResult?.status
                        ? `Unexpected status: ${paymentResult.status}`
                        : 'No status received from server'
                );
            }

            toast({
                title: 'Payment Successful',
                description: 'All payment splits processed successfully.',
            });
            setSplitPayments([{ id: newSplitId(), mode: '', amount: '' }]);
            await loadPaymentDetails();
            onPaymentSuccess?.();
        } catch (error) {
            console.error('Payment confirmation error:', error);
            toast({
                title: 'Payment Error',
                description:
                    error instanceof Error ? error.message : 'An unknown error occurred',
                variant: 'destructive',
            });
        } finally {
            setIsConfirming(false);
        }
    };

    const handleGenerateBill = async () => {
        if (!paymentGdid || isGenerating) return;

        if (overridePaymentData && confirmAction !== 'ConsolidatebillPayment') {
            toast({ title: 'Preview Mode', description: 'Action not supported in preview mode.', variant: 'destructive' });
            return;
        }

        const printablePaymentGdid = confirmAction === 'ConsolidatebillPayment'
            ? overridePaymentData?.ConsolidatedBills
                ?.filter((bill) => !String(bill.PaymentStatus ?? '').toLowerCase().includes('cancel'))
                .map((bill) => String(bill.PaymentGDID ?? bill.Payment_GDID ?? '').trim())
                .filter(Boolean)
                .join(',') ?? paymentGdid
            : paymentGdid;
        if (!printablePaymentGdid) {
            toast({ title: 'No Bills to Print', description: 'Cancelled bills cannot be printed.', variant: 'destructive' });
            return;
        }

        setIsGenerating(true);

        try {
            let kind;
            if (confirmAction === 'ConsolidatebillPayment') {
                kind = await runConsolidatedBillPreviewInNewTab(
                    dealId,
                    String(organizationGdid),
                    printablePaymentGdid
                );
            } else {
                kind = await runGenerateBillPreviewInNewTab(
                    String(paymentGdid),
                    saleId != null && String(saleId).trim() !== '' ? String(saleId) : '',
                );
            }

            toast({
                title: 'Bill Opened',
                description:
                    kind === 'pdf'
                        ? 'PDF invoice opened in a new tab.'
                        : 'Invoice opened in a new tab.',
            });
        } catch (error: any) {
            console.error('Generate Bill Error:', error);

            toast({
                title: 'Failed to Generate Bill',
                description:
                    error?.message ||
                    'Unable to generate the bill. Please try again or contact support.',
                variant: 'destructive',
            });
            try {
                const errorHtml = `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width, initial-scale=1.0"/><title>Invoice Error</title><style>body{margin:0;display:flex;align-items:center;justify-content:center;height:100vh;font-family:Arial,Helvetica,sans-serif;background:#fff;color:#991b1b}.wrap{text-align:center;max-width:560px;padding:16px}.btn{appearance:none;border:1px solid #cbd5e1;background:#fff;color:#0f172a;padding:8px 12px;border-radius:6px;cursor:pointer;font-size:14px;margin-top:12px}.btn:hover{background:#f1f5f9}</style></head><body><div class="wrap"><h2 style="margin:0 0 8px">Failed to load invoice</h2><p>${String(error?.message || 'Unknown error')}</p><button class="btn" onclick="window.close()">Close</button></div></body></html>`;
                const win = window.open('', '_blank');
                if (win) {
                    win.document.open();
                    win.document.write(errorHtml);
                    win.document.close();
                }
            } catch {
                /* ignore */
            }
        } finally {
            setIsGenerating(false);
        }
    };

    const paymentOptions = [
        { value: 'cash', label: 'Cash', icon: <Banknote className="h-4 w-4" /> },
        { value: 'card', label: 'Card', icon: <CreditCard className="h-4 w-4" /> },
        { value: 'upi', label: 'UPI', icon: <Smartphone className="h-4 w-4" /> },
        {
            value: 'insurance',
            label: 'Insurance',
            icon: <Shield className="h-4 w-4" />,
        },
        {
            value: 'bank-neft',
            label: 'Bank NEFT',
            icon: <Building className="h-4 w-4" />,
        },
        ...(advanceAmountBalance !== null && advanceAmountBalance > 0 && confirmAction !== 'ConsolidatebillPayment'
            ? [
                  {
                      value: 'Adjusted from Advance',
                      label: 'Adjust from Advance',
                      icon: <Wallet className="h-4 w-4" />,
                  },
              ]
            : []),
    ];

    const addSplitRow = () => {
        setSplitPayments((prev) => [
            ...prev,
            { id: newSplitId(), mode: '', amount: '' },
        ]);
    };

    const removeSplitRow = (id: string) => {
        setSplitPayments((prev) => prev.filter((sp) => sp.id !== id));
    };

    const updateSplitMode = (id: string, mode: string) => {
        setSplitPayments((prev) => {
            const otherTotal = prev
                .filter((sp) => sp.id !== id)
                .reduce((sum, sp) => sum + Number(sp.amount || 0), 0);

            return prev.map((sp) => {
                if (sp.id !== id) return sp;

                let amount = sp.amount;
                if (mode === 'Adjusted from Advance' && advanceAmountBalance !== null) {
                    const actualRemaining = Math.max(
                        0,
                        Number(remainingBalance) - otherTotal
                    );
                    amount = Math.min(actualRemaining, advanceAmountBalance).toFixed(2);
                }
                return { ...sp, mode, amount };
            });
        });
        setOpenDropdownId(null);
    };
    const updateSplitAmount = (id: string, value: string) => {
        if (value !== '' && (isNaN(Number(value)) || Number(value) < 0)) return;
        setSplitPayments((prev) => {
            let numValue = Number(value);

            // In create-bill flow, cap so totalSplit never exceeds netRemainingBalance
            if (isCreateBillFlow && value !== '') {
                const otherTotal = prev
                    .filter((sp) => sp.id !== id)
                    .reduce((sum, sp) => sum + (Number(sp.amount) || 0), 0);
                const maxForThis = Math.max(0, netRemainingBalance - otherTotal);
                if (numValue > maxForThis) {
                    numValue = maxForThis;
                }
            }

            return prev.map((sp) =>
                sp.id === id
                    ? {
                          ...sp,
                          amount:
                              value === ''
                                  ? ''
                                  : String(parseFloat(numValue.toFixed(2))).replace(
                                        /^0+(?=\d)/,
                                        ''
                                    ),
                      }
                    : sp
            );
        });
    };

    const hasDoctorDetails =
        paymentData &&
        (paymentData.DoctorName ||
            paymentData.DoctorTitle ||
            paymentData.DoctorSurname);

    const bodyContent = (!paymentGdid && !overridePaymentData) ? (
        <div className="py-8 text-center text-destructive">No payment data provided.</div>
    ) : loading ? (
        <div className="py-8 text-center text-muted-foreground">Loading payment details…</div>
    ) : paymentData ? (
        <div className="space-y-6">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="rounded-lg border bg-muted/30 p-4">
                    <h4 className="mb-2 flex items-center gap-2 text-sm font-medium">
                        <User className="h-4 w-4" />
                        {paymentData.PartyType || 'Party'} Details
                    </h4>
                    <p className="text-sm font-medium">
                        {paymentData.PartyType === 'Patient'
                            ? `${paymentData.Title} ${paymentData.FirstName} ${paymentData.Surname}`.trim()
                            : paymentData.PartyOrganizationName ||
                              `${paymentData.Title} ${paymentData.FirstName} ${paymentData.Surname}`.trim()}
                    </p>
                    <p className="text-xs text-muted-foreground">{paymentData.Party_GDID}</p>
                </div>

                {hasDoctorDetails && (
                    <div className="rounded-lg border bg-muted/30 p-4">
                        <h4 className="mb-2 flex items-center gap-2 text-sm font-medium">
                            <UserCheck className="h-4 w-4" />
                            Doctor Details
                        </h4>
                        <p className="text-sm font-medium">
                            {paymentData.DoctorTitle && `${paymentData.DoctorTitle} `}
                            {paymentData.DoctorName}
                            {paymentData.DoctorSurname && ` ${paymentData.DoctorSurname}`}
                        </p>
                        <p className="text-xs text-muted-foreground">{paymentData.DoctorGDID}</p>
                    </div>
                )}
            </div>

            <div className="rounded-lg bg-muted/30 p-4">
                <h4 className="mb-3 flex items-center gap-2 text-sm font-medium">
                    <ShoppingCart className="h-4 w-4" />
                    Selected (
                    {Array.isArray(paymentData.Items) ? paymentData.Items.length : 0} items)
                </h4>
                <div className="max-h-40 space-y-2 overflow-y-auto">
                    {(Array.isArray(paymentData.Items) ? paymentData.Items : []).map(
                        (item: MedicineItem) => (
                        <Card key={item.id} className="p-2">
                            <div className="flex items-center justify-between">
                                <div>
                                    <p className="text-xs font-medium">
                                        {item.name}{' '}
                                        {item.strength && `(${item.strength})`}{' '}
                                        {item.quantity ? `- Qty: ${item.quantity}` : ''} —{' '}
                                        {Math.abs(item.price ?? 0).toFixed(2)}
                                    </p>
                                    {item.medicineType && (
                                        <Badge variant="secondary" className="mt-1 text-xs">
                                            {item.medicineType}
                                        </Badge>
                                    )}
                                </div>
                                <p className="text-sm font-bold text-green-600">
                                    {item.quantity
                                        ? Math.abs((item.price ?? 0) * item.quantity).toFixed(2)
                                        : Math.abs(item.price ?? 0).toFixed(2)}
                                </p>
                            </div>
                        </Card>
                    ))}
                </div>
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <div className="rounded-lg border bg-card p-4">
                    <h4 className="mb-3 text-sm font-medium">Bill Summary</h4>
                    <div className="space-y-2 text-sm">
                        {confirmAction !== "ConsolidatebillPayment" && (
                            <>
                                <div className="flex justify-between">
                                    <span>Subtotal:</span>
                                    <span>{Number(paymentData.SubTotal ?? 0).toFixed(2)}</span>
                                </div>
                                {Number(paymentData.DiscountAmount ?? 0) > 0 && (
                                    <div className="flex justify-between text-red-500">
                                        <span>Discount:</span>
                                        <span>
                                            -{Number(paymentData.DiscountAmount ?? 0).toFixed(2)}
                                        </span>
                                    </div>
                                )}
                                <div className="flex justify-between">
                                    <span>Tax:</span>
                                    <span>{Number(paymentData.TaxAmount ?? 0).toFixed(2)}</span>
                                </div>
                                {Number(paymentData.SalesReturnAmount ?? 0) > 0 && (
                                    <div className="flex justify-between text-red-500">
                                        <span>Sales Return:</span>
                                        <span>
                                            -{Number(paymentData.SalesReturnAmount).toFixed(2)}
                                        </span>
                                    </div>
                                )}
                                <hr className="my-2" />
                            </>
                        )}
                        <div className="flex items-center justify-between text-sm font-bold">
                            <span>Total Amount:</span>
                            <span className="text-green-600">{totalAmount}</span>
                        </div>
                        <div className="flex items-center justify-between text-sm">
                            <span>Amount Paid:</span>
                            <span className="text-green-600">
                                {Number(paymentData.AmountPaid).toFixed(2)}
                            </span>
                        </div>
                        {confirmAction === "ConsolidatebillPayment" && (advanceCovering > 0 || Number(paymentData?.AdvanceAvailable || advanceAmountBalance || overrideAdvanceAmountBalance || 0) > 0) ? (
                            (() => {
                                const totalAdvAvailable = Number(paymentData?.AdvanceAvailable || advanceAmountBalance || overrideAdvanceAmountBalance || 0);
                                const effectiveAdvUsed = advanceCovering > 0
                                    ? advanceCovering
                                    : Math.min(Number(remainingBalance), totalAdvAvailable);
                                const displayAdvAmount = totalAdvAvailable > 0 ? totalAdvAvailable : effectiveAdvUsed;
                                const netBal = Math.max(0, Number(remainingBalance) - effectiveAdvUsed);
                                return (
                                    <>
                                        <div className="flex items-center justify-between text-sm">
                                            <span>Bill Balance:</span>
                                            <span>{remainingBalance}</span>
                                        </div>
                                        <div className="flex items-center justify-between text-sm text-blue-600">
                                            <span>Advance Amount:</span>
                                            <span>{Math.abs(displayAdvAmount).toFixed(2)}</span>
                                        </div>
                                        <div className="flex items-center justify-between text-sm">
                                            <span>Remaining Balance:</span>
                                            <span className="text-red-500">{netBal.toFixed(2)}</span>
                                        </div>
                                    </>
                                );
                            })()
                        ) : (
                            <div className="flex items-center justify-between text-sm">
                                <span>Remaining Balance:</span>
                                <span className="text-red-500">{remainingBalance}</span>
                            </div>
                        )}
                    </div>
                    {hasValidPaymentHistory && (
                        <div className="mt-4">
                            <h4 className="mb-2 text-sm font-medium">Payment History</h4>
                            <div className="max-h-40 space-y-2 overflow-y-auto">
                                {paymentHistory.map((history, index) => (
                                    <Card key={index} className="p-2">
                                        <div className="flex items-center justify-between text-xs">
                                            <div>
                                                <p className="font-medium">
                                                    Payment #{paymentHistory.length - index}
                                                </p>
                                                <p>
                                                    Amount: {Number(history.AmountPaid).toFixed(2)}
                                                </p>
                                            </div>
                                            <p className="text-red-500">
                                                Balance:{' '}
                                                {(() => {
                                                    const histBal = Number(history.RemainingBalance);
                                                    const actualBal = Number(paymentData?.RemainingBalance ?? 0);
                                                    // For the most recent payment, if the actual remaining balance
                                                    // is negative (overpayment) but the history shows 0, use the actual value
                                                    if (index === 0 && !isNaN(actualBal) && actualBal < 0 && (isNaN(histBal) || Math.abs(histBal) < 0.005)) {
                                                        return actualBal.toFixed(2);
                                                    }
                                                    return isNaN(histBal) ? '0.00' : histBal.toFixed(2);
                                                })()}
                                            </p>
                                        </div>
                                    </Card>
                                ))}
                            </div>
                        </div>
                    )}
                </div>

                <div className="rounded-lg border bg-card p-4">
                    <h4 className="mb-3 text-sm font-medium">Payment Information</h4>
                    <div className="space-y-3">
                        {advanceAmountBalance !== null && (
                            <div className="flex justify-between text-sm text-blue-600">
                                <span>Balance in Advance:</span>
                                <span>{advanceAmountBalance.toFixed(2)}</span>
                            </div>
                        )}

                        {Number(paymentData?.AdvanceUsed || 0) >= Number(remainingBalance) && Number(remainingBalance) > 0 ? (
                            <div className="rounded-md bg-emerald-50 px-4 py-3 text-sm text-emerald-800 font-medium border border-emerald-200 flex flex-col gap-1 shadow-sm">
                                <div className="flex items-center justify-between">
                                    <span>Fully Covered by Advance</span>
                                    <span className="font-bold text-emerald-900">₹ {Number(remainingBalance).toFixed(2)}</span>
                                </div>
                                <span className="text-xs text-emerald-600 font-normal">No additional payment method is required.</span>
                            </div>
                        ) : (
                            <>
                                <div ref={dropdownRef} className="space-y-2">
                            {splitPayments.map((split, idx) => (
                                <div key={split.id} className="flex items-start gap-2">
                                    <div className="relative flex-1">
                                        {idx === 0 && (
                                            <label className="mb-1 block text-xs font-medium">
                                                Payment Mode
                                            </label>
                                        )}
                                        <Button
                                            type="button"
                                            variant="outline"
                                            className="h-9 w-full justify-between px-2 py-1 text-left text-xs"
                                            onClick={() =>
                                                !isPaidFull &&
                                                setOpenDropdownId(
                                                    openDropdownId === split.id ? null : split.id
                                                )
                                            }
                                            disabled={isPaidFull}
                                        >
                                            <div className="flex min-w-0 items-center gap-1.5 truncate">
                                                {split.mode ? (
                                                    paymentOptions.find((opt) => opt.value === split.mode)
                                                        ?.icon
                                                ) : (
                                                    <Banknote className="h-3.5 w-3.5 shrink-0" />
                                                )}
                                                <span className="truncate">
                                                    {split.mode
                                                        ? paymentOptions.find(
                                                              (opt) => opt.value === split.mode
                                                          )?.label
                                                        : 'Select mode'}
                                                </span>
                                            </div>
                                            <svg
                                                className={`h-3.5 w-3.5 shrink-0 transition-transform ${
                                                    openDropdownId === split.id ? 'rotate-180' : ''
                                                }`}
                                                fill="none"
                                                stroke="currentColor"
                                                viewBox="0 0 24 24"
                                            >
                                                <path
                                                    strokeLinecap="round"
                                                    strokeLinejoin="round"
                                                    strokeWidth="2"
                                                    d="M6 9l6 6 6-6"
                                                />
                                            </svg>
                                        </Button>
                                        {openDropdownId === split.id &&
                                            (() => {
                                                const usedModes = splitPayments
                                                    .filter((sp) => sp.id !== split.id && sp.mode)
                                                    .map((sp) => sp.mode);
                                                const availableOptions = paymentOptions.filter(
                                                    (opt) => !usedModes.includes(opt.value)
                                                );
                                                return (
                                                    <div className="absolute z-[60] mt-1 max-h-52 w-full overflow-auto rounded-md border bg-popover shadow-md">
                                                        {availableOptions.length > 0 ? (
                                                            availableOptions.map((option) => (
                                                                <div
                                                                    key={option.value}
                                                                    role="button"
                                                                    tabIndex={0}
                                                                    className="flex cursor-pointer items-center gap-2 px-3 py-2 text-xs hover:bg-accent"
                                                                    onClick={() =>
                                                                        updateSplitMode(
                                                                            split.id,
                                                                            option.value
                                                                        )
                                                                    }
                                                                    onKeyDown={(e) => {
                                                                        if (
                                                                            e.key === 'Enter' ||
                                                                            e.key === ' '
                                                                        ) {
                                                                            e.preventDefault();
                                                                            updateSplitMode(
                                                                                split.id,
                                                                                option.value
                                                                            );
                                                                        }
                                                                    }}
                                                                >
                                                                    {option.icon}
                                                                    {option.label}
                                                                </div>
                                                            ))
                                                        ) : (
                                                            <div className="px-3 py-2 text-xs text-muted-foreground">
                                                                All modes are in use
                                                            </div>
                                                        )}
                                                    </div>
                                                );
                                            })()}
                                    </div>

                                    <div className="w-28 shrink-0">
                                        {idx === 0 && (
                                            <label className="mb-1 block text-xs font-medium">
                                                Amount
                                            </label>
                                        )}
                                        <Input
                                            type="number"
                                            value={split.amount}
                                            onChange={(e) =>
                                                updateSplitAmount(split.id, e.target.value)
                                            }
                                            onBlur={() => {
                                                if (split.amount !== '') {
                                                    setSplitPayments((prev) =>
                                                        prev.map((sp) => {
                                                            if (sp.id !== split.id) return sp;
                                                            let amt = Number(sp.amount);
                                                            // In create-bill flow, cap so total doesn't exceed netRemainingBalance
                                                            if (isCreateBillFlow) {
                                                                const otherTotal = prev
                                                                    .filter((s) => s.id !== split.id)
                                                                    .reduce((sum, s) => sum + (Number(s.amount) || 0), 0);
                                                                const maxForThis = Math.max(0, netRemainingBalance - otherTotal);
                                                                amt = Math.min(amt, maxForThis);
                                                            }
                                                            return { ...sp, amount: amt.toFixed(2) };
                                                        })
                                                    );
                                                }
                                            }}
                                            placeholder="0.00"
                                            className="h-9 px-2 text-xs"
                                            min={0}
                                            step={0.01}
                                            disabled={isPaidFull}
                                        />
                                    </div>

                                    <div className={idx === 0 ? 'mt-5' : 'mt-0'}>
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="icon"
                                            className="h-9 w-9 text-red-400 hover:bg-red-50 hover:text-red-600"
                                            onClick={() => removeSplitRow(split.id)}
                                            disabled={splitPayments.length === 1 || isPaidFull}
                                            title="Remove"
                                        >
                                            ✕
                                        </Button>
                                    </div>
                                </div>
                            ))}
                        </div>

                        {!isPaidFull &&
                            (() => {
                                const usedModesCount = splitPayments.filter((sp) => sp.mode)
                                    .length;
                                const allModesUsed = usedModesCount >= paymentOptions.length;
                                return (
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        className="w-full border-dashed text-xs"
                                        onClick={addSplitRow}
                                        disabled={allModesUsed}
                                    >
                                        + Add Payment Mode
                                    </Button>
                                );
                            })()}
                            </>
                        )}

                        <div>
                            <label className="mb-1 block text-xs font-medium">
                                Additional Remarks
                            </label>
                            <Input
                                type="text"
                                value={remarks}
                                onChange={(e) => setRemarks(e.target.value)}
                                placeholder="Enter any remarks"
                                className="w-full"
                                maxLength={200}
                                disabled={isPaidFull}
                            />
                        </div>

                        <div className="space-y-1 border-t pt-1 text-sm min-h-[3.5rem]">
                            {Number(paymentData?.AdvanceUsed || 0) >= Number(remainingBalance) && Number(remainingBalance) > 0 ? null : (
                                <>
                                    <div className="flex justify-between font-medium">
                                    <span>Total Entered:</span>
                                    <span>{totalSplitAmount.toFixed(2)}</span>
                                </div>
                                {totalSplitAmount < netRemainingBalance ? (
                                    <div className="flex justify-between text-red-500">
                                        <span>Remaining Balance:</span>
                                        <span>{remainingAfterSplits}</span>
                                    </div>
                                ) : !isCreateBillFlow && excessAmountRaw > 0 ? (
                                    <div className="flex justify-between text-blue-600">
                                        <span>Excess Saved as Advance:</span>
                                        <span>{changeToReturn}</span>
                                    </div>
                                ) : null}
                                {advanceAmountBalance !== null &&
                                    splitPayments.some(
                                        (sp) => sp.mode === 'Adjusted from Advance'
                                    ) &&
                                    (() => {
                                        const advanceUsed = splitPayments
                                            .filter((sp) => sp.mode === 'Adjusted from Advance')
                                            .reduce((sum, sp) => sum + Number(sp.amount || 0), 0);
                                        const advanceRemaining = Math.max(
                                            0,
                                            advanceAmountBalance - advanceUsed
                                        );
                                        return (
                                            <div className="flex justify-between border-t pt-1 font-medium text-blue-600">
                                                <span>Balance in Advance After Payment:</span>
                                                <span>{advanceRemaining.toFixed(2)}</span>
                                            </div>
                                        );
                                    })()}
                                </>
                            )}
                        </div>
                    </div>
                </div>
            </div>
        </div>
    ) : (
        <div className="py-8 text-center text-destructive">No payment data found.</div>
    );

    return (
        <>
            <Dialog open={open} onOpenChange={onOpenChange}>
                <DialogContent
                    className="flex max-h-[90vh] max-w-5xl flex-col gap-0 overflow-hidden p-0 sm:max-w-5xl"
                    onPointerDownOutside={(e) => {
                        if (openDropdownId) {
                            e.preventDefault();
                            setOpenDropdownId(null);
                        }
                    }}
                >
                    <div className="border-b px-6 pb-4 pt-6 pr-14">
                        <DialogHeader>
                            <DialogTitle>Payment details</DialogTitle>
                            <DialogDescription>
                                Review the bill, split payment modes, print the invoice, or
                                confirm collection.
                            </DialogDescription>
                        </DialogHeader>
                    </div>

                    <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">{bodyContent}</div>

                    <div className="flex flex-wrap justify-end gap-2 border-t bg-muted/20 px-6 py-4">
                        <Button
                            type="button"
                            variant="secondary"
                            onClick={handleGenerateBill}
                            disabled={isGenerating || isConfirming || isCancelling}
                        >
                            {isGenerating ? (
                                <span className="flex items-center gap-2">
                                    <Spinner />
                                    Generating…
                                </span>
                            ) : (
                                'Print bill'
                            )}
                        </Button>

                        {(() => {
                            const totalAdvAvailable = Number(paymentData?.AdvanceAvailable || advanceAmountBalance || overrideAdvanceAmountBalance || 0);
                            const hasRefundableExcess =
                                (totalAdvAvailable > Number(remainingBalance) && Number(remainingBalance) > 0) ||
                                (advanceCovering > Number(remainingBalance)) ||
                                Number(paymentData?.SalesReturnAmount ?? 0) > 0 ||
                                Number(remainingBalance) < 0 ||
                                excessAmountRaw > 0 ||
                                Number(changeToReturn) > 0;

                            const isConfirmDisabled =
                                isPaidFull ||
                                isConfirming ||
                                isCancelling ||
                                (advanceCovering < Number(remainingBalance) && Number(remainingBalance) > 0 && splitPayments.some(
                                    (sp) => !sp.mode || Number(sp.amount) <= 0
                                ));
                            const confirmText = isPaidFull
                                ? 'Payment completed'
                                : (Number(remainingBalance) === 0 && advanceCovering === 0)
                                ? 'Confirm payment'
                                : (advanceCovering > 0 && advanceCovering >= Number(remainingBalance))
                                ? 'Confirm payment using advance'
                                : totalSplitAmount >= netRemainingBalance
                                ? `Confirm ${totalSplitAmount.toFixed(2)} received (change: ${changeToReturn})`
                                : totalSplitAmount > 0
                                ? `Confirm partial: ${totalSplitAmount.toFixed(2)} (balance: ${remainingAfterSplits})`
                                : `Confirm ${netRemainingBalance.toFixed(2)} received (change: ${changeToReturn})`;

                            if (confirmAction === "ConsolidatebillPayment" && !isPaidFull && hasRefundableExcess) {
                                return (
                                    <div ref={refundDropdownRef} className="relative inline-block text-left">
                                        <Button
                                            type="button"
                                            disabled={isConfirmDisabled}
                                            onClick={() => {
                                                if (!isRefundMenuOpen) {
                                                    setIsRefundMenuOpen(true);
                                                } else {
                                                    setIsRefundMenuOpen(false);
                                                    handleConfirmPayment(false);
                                                }
                                            }}
                                            className="inline-flex items-center justify-between gap-2 px-4 shadow-sm min-w-[280px]"
                                        >
                                            {isConfirming ? (
                                                <span className="flex items-center gap-2">
                                                    <Spinner />
                                                    Processing…
                                                </span>
                                            ) : (
                                                <>
                                                    <span>{confirmText}</span>
                                                    <ChevronDown className={cn("h-4 w-4 opacity-80 transition-transform duration-200", isRefundMenuOpen && "rotate-180")} />
                                                </>
                                            )}
                                        </Button>

                                        {isRefundMenuOpen && (
                                            <div className="absolute right-0 bottom-full mb-1.5 w-full z-[120]">
                                                <Button
                                                    type="button"
                                                    disabled={isConfirmDisabled}
                                                    onClick={() => {
                                                        setIsRefundMenuOpen(false);
                                                        handleConfirmPayment(true);
                                                    }}
                                                    className="w-full h-10 px-4 justify-center whitespace-nowrap shadow-xl cursor-pointer text-sm font-semibold animate-in fade-in-0 zoom-in-95 duration-150"
                                                >
                                                    Confirm &amp; Refund
                                                </Button>
                                            </div>
                                        )}
                                    </div>
                                );
                            }

                            return (
                                <Button
                                    type="button"
                                    onClick={() => handleConfirmPayment(false)}
                                    disabled={isConfirmDisabled}
                                >
                                    {isConfirming ? (
                                        <span className="flex items-center gap-2">
                                            <Spinner />
                                            Processing…
                                        </span>
                                    ) : (
                                        confirmText
                                    )}
                                </Button>
                            );
                        })()}
                    </div>
                </DialogContent>
            </Dialog>

            <Dialog open={isCancelDialogOpen} onOpenChange={setIsCancelDialogOpen}>
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>Confirm cancellation</DialogTitle>
                        <DialogDescription>
                            Are you sure you want to cancel this payment? This action cannot be
                            undone.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="py-4">
                        <label className="mb-2 block text-sm font-medium">
                            Cancellation remarks (optional)
                        </label>
                        <Input
                            type="text"
                            value={cancelRemarks}
                            onChange={(e) => setCancelRemarks(e.target.value)}
                            placeholder="Enter reason for cancellation"
                            className="w-full"
                            maxLength={200}
                        />
                    </div>
                    <DialogFooter>
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => {
                                setIsCancelDialogOpen(false);
                                setCancelRemarks('');
                            }}
                            disabled={isCancelling}
                        >
                            Close
                        </Button>
                        <Button
                            type="button"
                            variant="destructive"
                            onClick={handleConfirmCancel}
                            disabled={isCancelling}
                        >
                            {isCancelling ? (
                                <span className="flex items-center gap-2">
                                    <Spinner />
                                    Cancelling…
                                </span>
                            ) : (
                                'Confirm cancel'
                            )}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
}

function Spinner() {
    return (
        <svg className="h-4 w-4 animate-spin" viewBox="0 0 24 24" aria-hidden>
            <circle
                className="opacity-25"
                cx="12"
                cy="12"
                r="10"
                stroke="currentColor"
                strokeWidth="4"
                fill="none"
            />
            <path
                className="opacity-75"
                fill="currentColor"
                d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
            />
        </svg>
    );
}
