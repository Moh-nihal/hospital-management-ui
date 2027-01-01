import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import MainLayout from '@/components/layout/MainLayout';
import GradientHeader from '@/components/header/GradientHeader';
import NewAppointmentSheet from '@/components/appointments/NewAppointmentSheet';
import SearchInput from '@/components/table/SearchInput';
import { Search } from 'lucide-react';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { postToWorkflow, cleanParsedArray, readLoggedInUserEmail } from '@/lib/api';
import { PaymentDetailsDialog } from '@/components/payment/PaymentDetailsDialog';
import { useGlobalSearch } from '@/context/GlobalSearchContext';
import { usePaymentsAdvancedFilter } from '@/context/PaymentsAdvancedFilterContext';
import { extractGlobalSearchRawRows, matchesGlobalSearch } from '@/lib/globalSearchFilter';
import {
    attachPaymentsAdvancedFilterPayload,
    emptyPaymentsAdvancedFilterValues,
    PAYMENTS_LIST_WORKFLOW_ID,
} from '@/lib/paymentsListWorkflow';
import { attachPatientNameSearchPayload } from '@/lib/patientDisplay';
import { formatPaymentSectionDisplay } from '@/lib/paymentReportWorkflow';
import {
    GLOBAL_SEARCH_WORKFLOW_ID,
    GLOBAL_SEARCH_PAYMENT_RECEIVABLE_ACTION,
    GLOBAL_SEARCH_PAYMENT_PAYABLE_ACTION,
} from '@/config';
import HighlightText from '@/components/ui/HighlightText';

const PAGE_SIZES = [10, 20, 50] as const;
const SEARCH_DEBOUNCE_MS = 500;

export interface PaymentTransaction {
    rowID: string;
    Payment_GDID: number;
    PaymentType: string;
    PartyType: string;
    Party_GDID: string;
    AppointmentType?: string;
    IPNumber?: string;
    ConsolidateBillNumber?: string;
    Title: string;
    FirstName: string;
    Surname: string;
    PartyOrganizationName?: string;
    SubTotal: number;
    TotalPrice: number;
    TotalItem: string;
    TotalQuantity: string;
    TaxAmount: number;
    Total: number;
    PaymentMode: string;
    AmountPaid: number;
    CashPaid?: number;
    CreditPaid?: number;
    UPIPaid?: number;
    BankPaid?: number;
    PaymentStatus: string;
    RemainingBalance?: number;
    ReferenceID: string;
    ReferenceType: string;
    CreatedOn: string;
}

const Payments = () => {
    const { query: globalSearchQuery } = useGlobalSearch();
    const { advancedFilters, setAdvancedFilters, setListTab, listSearchQuery, setListSearchQuery } =
        usePaymentsAdvancedFilter();
    const [activeTab, setActiveTab] = useState<'receivable' | 'payable'>('receivable');
    const [payments, setPayments] = useState<PaymentTransaction[]>([]);
    const [allFetchedPayments, setAllFetchedPayments] = useState<PaymentTransaction[]>([]);
    const [loading, setLoading] = useState(false);

    // Global search workflow state
    const [globalSearchResults, setGlobalSearchResults] = useState<PaymentTransaction[] | null>(null);
    const [isGlobalSearching, setIsGlobalSearching] = useState(false);
    const globalSearchAbortRef = useRef<AbortController | null>(null);
    const globalSearchGenerationRef = useRef(0);

    // Pagination
    const [page, setPage] = useState(1);
    const [rowsPerPage, setRowsPerPage] = useState<(typeof PAGE_SIZES)[number]>(50);
    const [totalRecords, setTotalRecords] = useState(0);

    const [debouncedListSearch, setDebouncedListSearch] = useState('');

    const [detailsOpen, setDetailsOpen] = useState(false);
    const [detailsPayment, setDetailsPayment] = useState<PaymentTransaction | null>(null);
    const [isNewAppointmentOpen, setIsNewAppointmentOpen] = useState(false);

    const abortControllerRef = useRef<AbortController | null>(null);
    const isMountedRef = useRef(true);

    useEffect(() => {
        isMountedRef.current = true;
        return () => {
            isMountedRef.current = false;
            // eslint-disable-next-line react-hooks/exhaustive-deps
            if (abortControllerRef.current) abortControllerRef.current.abort();
        };
    }, []);

    useEffect(() => {
        const timer = window.setTimeout(() => {
            setDebouncedListSearch(listSearchQuery.trim());
            setAllFetchedPayments([]);
            setPage(1);
        }, SEARCH_DEBOUNCE_MS);
        return () => window.clearTimeout(timer);
    }, [listSearchQuery]);

    useEffect(() => {
        setAllFetchedPayments([]);
        setPage(1);
    }, [advancedFilters]);

    useEffect(() => {
        setListTab(activeTab);
    }, [activeTab, setListTab]);

    const fetchPayments = useCallback(async () => {
        if (!isMountedRef.current) return;
        setLoading(true);

        if (abortControllerRef.current) {
            abortControllerRef.current.abort();
        }
        const abortController = new AbortController();
        abortControllerRef.current = abortController;

        const upto = (page - 1) * rowsPerPage;
        const action = activeTab === 'receivable' ? 'getReceivablePayments' : 'getPayablePayments';

        try {
            const userEmail = readLoggedInUserEmail();
            const payload: Record<string, unknown> = {
                action,
                limit: rowsPerPage,
                upto,
                ...(userEmail ? { userEmail } : {}),
            };

            if (debouncedListSearch.trim()) {
                payload.searchParams = debouncedListSearch.trim();
                // Also split into patientName / patientSurname / patientTitle
                // so the backend can filter each DB column individually.
                attachPatientNameSearchPayload(payload, debouncedListSearch);
            }

            attachPaymentsAdvancedFilterPayload(payload, advancedFilters, { listTab: activeTab });

            const { data, error } = await postToWorkflow<any>(
                PAYMENTS_LIST_WORKFLOW_ID,
                payload,
                abortController.signal,
            );

            if (!isMountedRef.current || abortController.signal.aborted) return;

            if (error) {
                console.error("fetchPayments error:", error);
                setPayments([]);
                setTotalRecords(0);
                return;
            }

            if (data && Array.isArray(data) && data.length > 0) {
                const dataObj = data[0];
                const key = activeTab === 'receivable' ? 'ReceivablePayments' : 'PayablePayments';
                const paymentsString = dataObj[key];

                if (paymentsString && paymentsString.trim() !== '[]') {
                    try {
                        const parsedPayments = cleanParsedArray(JSON.parse(paymentsString));
                        setPayments(parsedPayments);
                        setAllFetchedPayments((prev) => {
                            const newMap = new Map(prev.map(p => [p.rowID, p]));
                            parsedPayments.forEach((p: PaymentTransaction) => newMap.set(p.rowID, p));
                            return Array.from(newMap.values());
                        });
                        // Approximate total records
                        if (parsedPayments.length === rowsPerPage) {
                            setTotalRecords(page * rowsPerPage + 1);
                        } else {
                            setTotalRecords((page - 1) * rowsPerPage + parsedPayments.length);
                        }
                    } catch (e) {
                        console.error(`Error parsing ${key} JSON:`, e);
                        setPayments([]);
                        setTotalRecords(0);
                    }
                } else {
                    setPayments([]);
                    setTotalRecords(0);
                }
            } else {
                setPayments([]);
                setTotalRecords(0);
            }
        } catch (error: any) {
            if (error.name === 'AbortError') return;
            console.error('Error fetching payments:', error);
            if (isMountedRef.current) {
                setPayments([]);
                setTotalRecords(0);
            }
        } finally {
            if (isMountedRef.current && abortControllerRef.current === abortController) {
                setLoading(false);
            }
        }
    }, [activeTab, page, debouncedListSearch, advancedFilters, rowsPerPage]);

    const handlePaymentTabChange = (val: string) => {
        setAdvancedFilters(emptyPaymentsAdvancedFilterValues());
        setListSearchQuery('');
        setActiveTab(val as 'receivable' | 'payable');
        setAllFetchedPayments([]);
        setPage(1);
    };

    useEffect(() => {
        fetchPayments();
    }, [fetchPayments]);

    // Trigger global search workflow when top search bar has a query
    useEffect(() => {
        const query = globalSearchQuery.trim();
        if (!query) {
            globalSearchAbortRef.current?.abort();
            setIsGlobalSearching(false);
            setGlobalSearchResults(null);
            return;
        }

        setIsGlobalSearching(true);
        setGlobalSearchResults(null);
        const generation = ++globalSearchGenerationRef.current;

        const timer = window.setTimeout(async () => {
            globalSearchAbortRef.current?.abort();
            const controller = new AbortController();
            globalSearchAbortRef.current = controller;

            setIsGlobalSearching(true);
            try {
                const action = activeTab === 'receivable'
                    ? GLOBAL_SEARCH_PAYMENT_RECEIVABLE_ACTION
                    : GLOBAL_SEARCH_PAYMENT_PAYABLE_ACTION;

                const searchPayload: Record<string, unknown> = {
                    action,
                    searchParams: query,
                    name: query,
                };
                attachPatientNameSearchPayload(searchPayload, query);

                const { data, error } = await postToWorkflow<any>(
                    GLOBAL_SEARCH_WORKFLOW_ID,
                    searchPayload,
                    controller.signal,
                );

                if (!isMountedRef.current || generation !== globalSearchGenerationRef.current) return;

                if (error) {
                    if (error !== 'Request cancelled') {
                        console.error('Payment global search workflow error:', error);
                    }
                    if (generation === globalSearchGenerationRef.current) {
                        setGlobalSearchResults([]);
                    }
                    return;
                }

                if (!data) {
                    if (generation === globalSearchGenerationRef.current) {
                        setGlobalSearchResults([]);
                    }
                    return;
                }

                const rawRows = extractGlobalSearchRawRows(data);
                const parsed = cleanParsedArray(rawRows);

                const mapped: PaymentTransaction[] = parsed.map((item: any, i: number) => {
                    const rowId = String(item.rowID ?? item.rowid ?? item.id ?? item.Payment_GDID ?? item.payment_gdid ?? i);
                    const paymentGdid = Number(item.Payment_GDID ?? item.payment_gdid ?? item.PaymentGdid ?? item.paymentGdid ?? 0);
                    const title = String(item.Title ?? item.title ?? item.PatientTitle ?? item.patientTitle ?? '');
                    const firstName = String(item.FirstName ?? item.firstName ?? item.PatientFirstName ?? item.patientFirstName ?? item.Name ?? item.name ?? item.PatientName ?? item.patientName ?? '');
                    const surname = String(item.Surname ?? item.surname ?? item.PatientSurname ?? item.patientSurname ?? '');
                    const partyOrg = String(item.PartyOrganizationName ?? item.partyOrganizationName ?? item.OrganizationName ?? item.organizationName ?? item.Organization ?? item.organization ?? '');
                    const partyGdid = String(item.Party_GDID ?? item.party_gdid ?? item.PartyGDID ?? item.partyGdid ?? item.Patient_GDID ?? item.patient_gdid ?? item.GDID ?? item.gdid ?? '');
                    const partyType = String(item.PartyType ?? item.partyType ?? item.partytype ?? item.PatientType ?? item.patientType ?? '');
                    const paymentType = String(item.PaymentType ?? item.paymentType ?? item.paymenttype ?? '');
                    const appointmentType = String(item.AppointmentType ?? item.appointmentType ?? item.appointmenttype ?? '');
                    const ipNumber = String(item.IPNumber ?? item.ipNumber ?? item.ipnumber ?? item.IP_Number ?? item.ip_number ?? '');
                    const consolidateBillNumber = String(item.ConsolidateBillNumber ?? item.consolidateBillNumber ?? item.consolidatebillnumber ?? item.Consolidate_Bill_Number ?? '');
                    const subTotal = Number(item.SubTotal ?? item.subTotal ?? item.subtotal ?? 0) || 0;
                    const totalPrice = Number(item.TotalPrice ?? item.totalPrice ?? item.totalprice ?? 0) || 0;
                    const total = Number(item.Total ?? item.total ?? item.TotalPrice ?? item.totalPrice ?? item.BillAmount ?? item.billAmount ?? item.Amount ?? item.amount ?? 0) || 0;
                    const amountPaid = Number(item.AmountPaid ?? item.amountPaid ?? item.amountpaid ?? item.PaidAmount ?? item.paidAmount ?? 0) || 0;
                    const taxAmount = Number(item.TaxAmount ?? item.taxAmount ?? item.taxamount ?? 0) || 0;
                    const paymentMode = String(item.PaymentMode ?? item.paymentMode ?? item.paymentmode ?? item.Mode ?? item.mode ?? '');
                    const paymentStatus = String(item.PaymentStatus ?? item.paymentStatus ?? item.paymentstatus ?? item.Status ?? item.status ?? 'Pending');
                    const referenceId = String(item.ReferenceID ?? item.referenceID ?? item.referenceId ?? item.Reference_ID ?? item.reference_id ?? item.RefID ?? item.refID ?? item.ref_id ?? item.Ref_ID ?? item.Reference ?? item.reference ?? item.Ref ?? item.ref ?? item.Sale_ID ?? item.SaleID ?? item.InvoiceNumber ?? '');
                    const referenceType = String(item.ReferenceType ?? item.referenceType ?? item.referencetype ?? item.Reference_Type ?? item.RefType ?? item.refType ?? item.ref_type ?? item.Ref_Type ?? '');
                    const createdOn = String(item.CreatedOn ?? item.createdOn ?? item.CreatedDate ?? item.createdDate ?? item.Date ?? item.date ?? '');
                    const totalItem = String(item.TotalItem ?? item.totalItem ?? item.totalitem ?? '1');
                    const totalQuantity = String(item.TotalQuantity ?? item.totalQuantity ?? item.totalquantity ?? '1');
                    const remainingBalance = Number(item.RemainingBalance ?? item.remainingBalance ?? item.remainingbalance ?? (total - amountPaid)) || 0;

                    return {
                        rowID: rowId,
                        Payment_GDID: paymentGdid,
                        PaymentType: paymentType,
                        PartyType: partyType,
                        Party_GDID: partyGdid,
                        AppointmentType: appointmentType,
                        IPNumber: ipNumber,
                        ConsolidateBillNumber: consolidateBillNumber,
                        Title: title,
                        FirstName: firstName,
                        Surname: surname,
                        PartyOrganizationName: partyOrg,
                        SubTotal: subTotal,
                        TotalPrice: totalPrice,
                        TotalItem: totalItem,
                        TotalQuantity: totalQuantity,
                        TaxAmount: taxAmount,
                        Total: total,
                        PaymentMode: paymentMode,
                        AmountPaid: amountPaid,
                        CashPaid: Number(item.CashPaid ?? item.cashPaid ?? 0) || 0,
                        CreditPaid: Number(item.CreditPaid ?? item.creditPaid ?? 0) || 0,
                        UPIPaid: Number(item.UPIPaid ?? item.upiPaid ?? 0) || 0,
                        BankPaid: Number(item.BankPaid ?? item.bankPaid ?? 0) || 0,
                        PaymentStatus: paymentStatus,
                        RemainingBalance: remainingBalance,
                        ReferenceID: referenceId,
                        ReferenceType: referenceType,
                        CreatedOn: createdOn,
                    };
                });

                // Deduplicate by rowID or compound key
                const seenKeys = new Set<string>();
                const uniqueMapped = mapped.filter((t) => {
                    const key = t.rowID && t.rowID !== '0' ? t.rowID : `${t.Payment_GDID}_${t.ReferenceID}_${t.Party_GDID}`;
                    if (seenKeys.has(key)) return false;
                    seenKeys.add(key);
                    return true;
                });

                // Filter with matchesGlobalSearch for precision
                const filtered = uniqueMapped.filter((t) => {
                    const names: string[] = [];
                    if (t.Title) names.push(t.Title);
                    if (t.FirstName) names.push(t.FirstName);
                    if (t.Surname) names.push(t.Surname);
                    let payeeName = names.length > 0 ? names.join(' ').trim() : '';
                    if (!payeeName) payeeName = t.PartyOrganizationName || '';

                    return matchesGlobalSearch(query, [
                        payeeName,
                        t.Title,
                        t.FirstName,
                        t.Surname,
                        t.PartyOrganizationName,
                        t.Party_GDID,
                        t.ReferenceID,
                        t.ReferenceType,
                        t.PaymentMode,
                        t.PaymentStatus,
                        t.IPNumber,
                        t.ConsolidateBillNumber,
                        t.CreatedOn,
                        String(t.Total),
                        String(t.AmountPaid),
                    ]);
                });

                if (generation === globalSearchGenerationRef.current) {
                    setGlobalSearchResults(filtered);
                }
            } catch (err: any) {
                if (err.name === 'AbortError') return;
                console.error('Payment global search error:', err);
                if (generation === globalSearchGenerationRef.current) {
                    setGlobalSearchResults([]);
                }
            } finally {
                if (isMountedRef.current && generation === globalSearchGenerationRef.current) {
                    setIsGlobalSearching(false);
                }
            }
        }, 500);

        return () => {
            window.clearTimeout(timer);
            globalSearchAbortRef.current?.abort();
        };
    }, [globalSearchQuery, activeTab]);

    const isGlobalSearchActive = Boolean(globalSearchQuery.trim());

    const searchHighlight = useMemo(() => {
        if (isGlobalSearchActive) return globalSearchQuery.trim();
        if (debouncedListSearch.trim()) return debouncedListSearch.trim();
        return '';
    }, [isGlobalSearchActive, globalSearchQuery, debouncedListSearch]);

    // Format date string (e.g. from "01-04-2026 16:17:25" to just date)
    const formatDate = (dateString: string) => {
        if (!dateString) return 'N/A';
        const parts = dateString.split(' ');
        return parts[0] ? parts[0] : 'N/A';
    };

    const formatTime = (dateString: string) => {
        if (!dateString) return '';
        const parts = dateString.split(' ');
        return parts[1] ? parts[1] : '';
    };

    const handleNewAppointment = () => {
        setIsNewAppointmentOpen(true);
    };

    const displayPayments = useMemo(() => {
        if (isGlobalSearchActive) {
            return globalSearchResults ?? [];
        }
        return payments;
    }, [isGlobalSearchActive, globalSearchResults, payments]);

    return (
        <MainLayout activeNavItem="payment" showTopSearch>
            <GradientHeader
                title="Payments for"
                onNewAppointmentClick={handleNewAppointment}
            />

            <NewAppointmentSheet
                open={isNewAppointmentOpen}
                onOpenChange={setIsNewAppointmentOpen}
            />

            <div className="flex h-full min-h-0 flex-col overflow-hidden bg-background p-6 animate-in fade-in duration-500">
                <Tabs
                    value={activeTab}
                    onValueChange={handlePaymentTabChange}
                    className="flex h-full min-h-0 w-full flex-col"
                >
                    <div className="flex items-center justify-between mb-4">
                        <TabsList className="bg-transparent border-b border-border w-full justify-start h-auto p-0 rounded-none">
                            <TabsTrigger
                                value="receivable"
                                className="rounded-none border-b-2 border-transparent px-4 py-2 data-[state=active]:border-pink-500 data-[state=active]:text-foreground data-[state=active]:bg-transparent text-muted-foreground font-medium transition-all"
                            >
                                Receivable
                            </TabsTrigger>
                            <TabsTrigger
                                value="payable"
                                className="rounded-none border-b-2 border-transparent px-4 py-2 data-[state=active]:border-pink-500 data-[state=active]:text-foreground data-[state=active]:bg-transparent text-muted-foreground font-medium transition-all"
                            >
                                Payable
                            </TabsTrigger>
                        </TabsList>
                    </div>

                    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                        <h2 className="text-base font-semibold text-foreground">
                            {activeTab === 'receivable' ? 'Receivables' : 'Payables'}
                        </h2>
                        <SearchInput
                            value={listSearchQuery}
                            onChange={setListSearchQuery}
                            placeholder="Search with patient name"
                            inputTextClassName="text-sm"
                            inputWidthClassName="w-full min-w-[200px] sm:w-[280px]"
                            className="sm:max-w-[320px]"
                        />
                    </div>

                    {/* Table Container — rounded-lg border border-border shadow-sm flex flex-col overflow-hidden flex-1 min-h-0 bg-card */}
                    <div className="bg-card rounded-lg border border-border shadow-sm flex flex-col overflow-hidden flex-1 min-h-0 relative">

                        {/* Table Scroll Area */}
                        <div className="relative isolate flex-1 min-h-0 overflow-auto bg-white">
                            {(loading || (isGlobalSearchActive && isGlobalSearching)) && (
                                <div className="absolute inset-0 z-30 flex items-center justify-center bg-white/60 backdrop-blur-[1px]">
                                    <div className="flex items-center gap-2 px-4 py-2 bg-white rounded-lg shadow border border-border">
                                        <div className="w-4 h-4 border-2 border-primary border-t-transparent rounded-full animate-spin"></div>
                                        <span className="text-sm font-medium text-muted-foreground">Loading...</span>
                                    </div>
                                </div>
                            )}

                            {/* Table Header */}
                            <div className="sticky top-0 z-20 grid min-w-[800px] grid-cols-12 border-b border-border bg-white px-4 py-3 text-sm font-semibold text-secondary shadow-sm">
                                <div className="col-span-3">Transaction Info</div>
                                <div className="col-span-2">Transaction Reference</div>
                                <div className="col-span-2">Payee Details</div>
                                <div className="col-span-3 text-center">Amount (Billed & Paid)</div>
                                <div className="col-span-1 text-center">Status</div>
                                <div className="col-span-1 text-right">Action</div>
                            </div>

                            {/* Table Body */}
                            <div className="relative z-0 min-w-[800px] bg-white text-sm">
                                {displayPayments.length === 0 && !loading && (!isGlobalSearchActive || !isGlobalSearching) ? (
                                    <div className="flex flex-col items-center justify-center h-48 text-muted-foreground">
                                        <div className="w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center mb-3">
                                            <Search className="w-6 h-6 text-slate-300" />
                                        </div>
                                        <p className="font-medium text-slate-500">
                                            {isGlobalSearchActive || debouncedListSearch.trim()
                                                ? `No ${activeTab} records found for "${globalSearchQuery || debouncedListSearch}".`
                                                : `No ${activeTab} records found.`}
                                        </p>
                                    </div>
                                ) : (
                                    displayPayments.map((t, idx) => {
                                        const date = formatDate(t.CreatedOn);
                                        const time = formatTime(t.CreatedOn);

                                        // Construct Name based on priority
                                        const names = [];
                                        if (t.Title) names.push(t.Title);
                                        if (t.FirstName) names.push(t.FirstName);
                                        if (t.Surname) names.push(t.Surname);

                                        let payeeName = names.length > 0 ? names.join(' ').trim() : '';
                                        if (!payeeName) {
                                            payeeName = t.PartyOrganizationName || 'Unknown Name';
                                        }

                                        const amountBilled = Math.abs(t.Total || 0);
                                        const amountPaid = Math.abs(t.AmountPaid || 0);

                                        return (
                                            <div key={t.rowID || `${t.Payment_GDID}_${idx}`} className="grid grid-cols-12 py-3 px-4 border-b border-border hover:bg-muted/5 items-center transition-colors">
                                                {/* Transaction Info */}
                                                <div className="col-span-3">
                                                    <div className="text-xs text-muted-foreground mb-1">{date} <span className="ml-1 text-[10px]">{time}</span></div>
                                                    <div className="font-semibold text-foreground truncate">
                                                        <HighlightText text={payeeName} highlight={searchHighlight} />
                                                    </div>
                                                </div>

                                                {/* Transaction Reference */}
                                                <div className="col-span-2">
                                                    <div className="font-medium text-foreground truncate">
                                                        <HighlightText text={formatPaymentSectionDisplay(t.ReferenceType) || '-'} highlight={searchHighlight} />
                                                    </div>
                                                    <div className="text-xs font-mono text-muted-foreground mt-0.5">
                                                        <HighlightText text={t.ReferenceID || '-'} highlight={searchHighlight} />
                                                    </div>
                                                </div>

                                                {/* Payee Details */}
                                                <div className="col-span-2">
                                                    <div className="text-xs text-muted-foreground truncate">
                                                        <HighlightText text={`ID: ${t.Party_GDID || '-'}`} highlight={searchHighlight} />
                                                    </div>
                                                    {t.AppointmentType && (
                                                        <div className="text-[10px] font-medium text-slate-400 mt-0.5 uppercase tracking-wide">
                                                            <HighlightText text={t.AppointmentType} highlight={searchHighlight} />
                                                        </div>
                                                    )}
                                                    {t.IPNumber && (
                                                        <div className="text-[10px] text-muted-foreground mt-0.5">
                                                            IP: <HighlightText text={t.IPNumber} highlight={searchHighlight} />
                                                        </div>
                                                    )}
                                                </div>

                                                {/* Amount */}
                                                <div className="col-span-3 grid grid-cols-2 gap-4 text-center">
                                                    <div>
                                                        <div className="font-bold text-foreground">₹{amountBilled.toFixed(2)}</div>
                                                        <div className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Total</div>
                                                    </div>
                                                    <div>
                                                        <div className={`font-bold ${amountPaid > 0 ? 'text-green-600' : 'text-slate-500'}`}>₹{amountPaid.toFixed(2)}</div>
                                                        <div className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Paid</div>
                                                    </div>
                                                </div>

                                                {/* Status */}
                                                <div className="col-span-1 flex justify-center">
                                                    <span className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wide
                                                        ${(t.PaymentStatus || '').toLowerCase().includes('pending') || (t.PaymentStatus || '').toLowerCase() === 'not paid' ? 'bg-red-50 text-red-600 border justify-center border-red-200' :
                                                            (t.PaymentStatus || '').toLowerCase().includes('paid') ? 'bg-green-50 text-green-600 border justify-center border-green-200' :
                                                                'bg-yellow-50 text-yellow-600 border justify-center border-yellow-200'}
                                                    `}>
                                                        <HighlightText text={t.PaymentStatus || 'Unknown'} highlight={searchHighlight} />
                                                    </span>
                                                </div>

                                                {/* Action */}
                                                <div className="col-span-1 text-right">
                                                    <button
                                                        type="button"
                                                        className="cursor-pointer border-none bg-transparent text-xs font-semibold text-coral hover:underline"
                                                        onClick={() => {
                                                            setDetailsPayment(t);
                                                            setDetailsOpen(true);
                                                        }}
                                                    >
                                                        Details
                                                    </button>
                                                </div>
                                            </div>
                                        );
                                    })
                                )}
                            </div>
                        </div>

                        {/* Pagination Footer */}
                        <div className="flex items-center justify-between px-6 py-4 border-t border-border bg-card">
                            <div className="text-sm text-muted-foreground">
                                {isGlobalSearchActive
                                    ? (displayPayments.length === 1 ? 'Showing 1 payment' : `Showing ${displayPayments.length} payments`)
                                    : (displayPayments.length === 1 ? 'Showing 1 payment' : `Showing ${displayPayments.length} payments`)}
                            </div>
                            {!isGlobalSearchActive && (
                                <div className="flex items-center gap-4">
                                    <div className="flex items-center gap-2 text-sm text-muted-foreground hidden sm:flex">
                                        <span>Rows / page</span>
                                        <Select
                                            value={String(rowsPerPage)}
                                            onValueChange={(v) => {
                                                setRowsPerPage(Number(v) as (typeof PAGE_SIZES)[number]);
                                                setPage(1);
                                            }}
                                        >
                                            <SelectTrigger className="h-8 w-[70px]">
                                                <SelectValue />
                                            </SelectTrigger>
                                            <SelectContent>
                                                {PAGE_SIZES.map((n) => (
                                                    <SelectItem key={n} value={String(n)}>
                                                        {n}
                                                    </SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                    </div>
                                    <div className="flex gap-1">
                                        <Button
                                            variant="outline"
                                            size="sm"
                                            onClick={() => {
                                                if (page > 1) setPage(page - 1);
                                            }}
                                            disabled={page <= 1 || loading}
                                        >
                                            Previous
                                        </Button>
                                        <Button variant="default" size="sm" disabled>
                                            Page {page}
                                        </Button>
                                        <Button
                                            variant="outline"
                                            size="sm"
                                            onClick={() => {
                                                const totalPages = Math.max(1, Math.ceil(totalRecords / rowsPerPage));
                                                if (page < totalPages) setPage(page + 1);
                                            }}
                                            disabled={page >= Math.max(1, Math.ceil(totalRecords / rowsPerPage)) || loading}
                                        >
                                            Next
                                        </Button>
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>
                </Tabs>
            </div>

            <PaymentDetailsDialog
                open={detailsOpen}
                onOpenChange={(next) => {
                    setDetailsOpen(next);
                    if (!next) setDetailsPayment(null);
                }}
                paymentGdid={
                    detailsPayment ? String(detailsPayment.Payment_GDID) : null
                }
                saleId={detailsPayment?.ReferenceID ?? null}
                patientType={detailsPayment?.PartyType ?? null}
                userId=""
                userEmail=""
                onPaymentSuccess={() => void fetchPayments()}
            />
        </MainLayout>
    );
};

export default Payments;
