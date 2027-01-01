import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useNavigate, useLocation, useParams } from 'react-router-dom';
import MainLayout from '@/components/layout/MainLayout';
import GradientHeader from '@/components/header/GradientHeader';
import SearchInput from '@/components/table/SearchInput';
import NewAppointmentSheet from '@/components/appointments/NewAppointmentSheet';
import { Button } from '@/components/ui/button';
import { ArrowLeft, Phone, Mail } from 'lucide-react';
import { RegisterPatientDialog } from '@/components/camp/RegisterPatientDialog';
import { postToWorkflow, cleanParsedArray } from '@/lib/api';
import { useToast } from '@/hooks/use-toast';
import { PatientDetailsDialog } from '@/components/camp/PatientDetailsDialog';
import { formatPatientAgeFromRecord } from '@/lib/patientAge';
import { useGlobalSearch } from '@/context/GlobalSearchContext';
import { attachPatientNameSearchPayload } from '@/lib/patientDisplay';
import {
    GLOBAL_SEARCH_WORKFLOW_ID,
    GLOBAL_SEARCH_CAMP_ACTION,
    GLOBAL_SEARCH_CAMP_REGISTRATION_ACTION,
} from '@/config';
import { extractGlobalSearchRawRows, matchesGlobalSearch } from '@/lib/globalSearchFilter';
import HighlightText from '@/components/ui/HighlightText';

const SEARCH_DEBOUNCE_MS = 400;

function normalizeCampRegistrationRow(raw: any, index: number) {
    if (!raw || typeof raw !== 'object') return raw;
    const gdid = raw.Patient_GDID ?? raw.patient_gdid ?? raw.GDID ?? raw.gdid ?? '';
    const campPatientIdRaw =
        raw.CampPatientID ??
        raw.campPatientId ??
        raw.patient_id ??
        raw.Patient_ID ??
        raw.camppatientid ??
        raw.PatientID ??
        raw.patientId ??
        '';
    const displayPatientId =
        (campPatientIdRaw && campPatientIdRaw !== 0 && campPatientIdRaw !== '0' ? String(campPatientIdRaw) : '') ||
        (gdid ? String(gdid) : '') ||
        (campPatientIdRaw !== '' && campPatientIdRaw !== 0 ? String(campPatientIdRaw) : '');

    return {
        ...raw,
        rowID: raw.rowID ?? raw.rowid ?? raw.id ?? `camp_row_${index}`,
        displayPatientId,
        CampPatientID: campPatientIdRaw,
        Patient_GDID: gdid,
        patient_gdid: gdid,
        Deal_ID: raw.Deal_ID ?? raw.deal_id ?? '',
        deal_id: raw.deal_id ?? raw.Deal_ID ?? '',
        WorkOrder_GDID: raw.WorkOrder_GDID ?? raw.workOrder_GDID ?? raw.work_order_id ?? '',
        work_order_id: raw.work_order_id ?? raw.WorkOrder_GDID ?? raw.workOrder_GDID ?? '',
        CampCode: raw.CampCode ?? raw.camp_code ?? raw.Camp_Code ?? raw.campcode ?? raw.camp ?? '',
        Title: raw.Title ?? raw.title ?? raw.patientTitle ?? '',
        PatientName:
            raw.PatientName ??
            raw.patientName ??
            raw.first_name ??
            raw.FirstName ??
            raw.name ??
            raw.Name ??
            '',
        Surname:
            raw.Surname ??
            raw.surname ??
            raw.PatientSurname ??
            raw.patientSurname ??
            raw.last_name ??
            raw.LastName ??
            '',
        Gender: raw.Gender ?? raw.gender ?? '',
        DOB: raw.DOB ?? raw.dob ?? raw.DateOfBirth ?? '',
        Age: raw.Age ?? raw.age ?? raw.PatientAge ?? raw.patientAge ?? '',
        Phone:
            raw.Phone ??
            raw.phone ??
            raw.phone_number ??
            raw.MobileNo ??
            raw.mobileNo ??
            raw.ContactPhoneNumber ??
            '',
        PatientEmail:
            raw.PatientEmail ??
            raw.patientEmail ??
            raw.email ??
            raw.Email ??
            raw.ContactEmailID ??
            '',
        Address1: raw.Address1 ?? raw.address1 ?? raw.Address ?? raw.address ?? '',
        Address2: raw.Address2 ?? raw.address2 ?? '',
        Address3: raw.Address3 ?? raw.address3 ?? '',
        Notes: raw.Notes ?? raw.notes ?? '',
        Status: raw.Status ?? raw.status ?? 'Registered',
    };
}

function matchesCampRegistration(reg: any, query: string): boolean {
    if (!reg || !query.trim()) return true;
    const patientFullName = `${reg.Title ? `${reg.Title} ` : ''}${reg.PatientName || reg.first_name || ''}${reg.Surname || reg.surname ? ` ${reg.Surname || reg.surname}` : ''}`.trim();
    const displayPatientId = String(reg.displayPatientId || reg.CampPatientID || reg.Patient_GDID || reg.patient_id || '');

    return matchesGlobalSearch(query, [
        patientFullName,
        reg.Title,
        reg.PatientName,
        reg.Surname,
        reg.first_name,
        reg.last_name,
        displayPatientId,
        reg.CampPatientID,
        reg.Patient_GDID,
        reg.patient_gdid,
        reg.CampCode,
        reg.camp_code,
        reg.Phone,
        reg.phone,
        reg.phone_number,
        reg.MobileNo,
        reg.PatientEmail,
        reg.email,
        reg.Address1,
        reg.Address2,
        reg.Address3,
        reg.Notes,
        reg.Status,
        reg.status,
        reg.Gender,
        reg.gender,
        reg.Age,
        reg.PatientAge,
        reg.DoctorName,
        reg.doctorname,
        reg.Deal_ID,
        reg.WorkOrder_GDID,
        reg.AppReq_GDID,
    ]);
}

const CampRegistration = () => {
    const navigate = useNavigate();
    const location = useLocation();
    const { code } = useParams<{ code?: string }>();
    const camp = location.state?.camp || {};
    const effectiveCampCode = String(
        camp.code ||
        camp.CampCode ||
        camp.camp_code ||
        camp.Camp_GDID ||
        camp.camp ||
        code ||
        ''
    ).trim();
    const { toast } = useToast();
    const { query: globalSearchQuery } = useGlobalSearch();

    const [searchQuery, setSearchQuery] = useState('');
    const [isNewAppointmentOpen, setIsNewAppointmentOpen] = useState(false);
    const [isRegisterPatientOpen, setIsRegisterPatientOpen] = useState(false);
    const [isCheckingConfig, setIsCheckingConfig] = useState(false);
    const [registrations, setRegistrations] = useState<any[]>([]);
    const [totalRegistration, setTotalRegistration] = useState<number>(0);
    const [isLoading, setIsLoading] = useState(false);
    const [isDetailsOpen, setIsDetailsOpen] = useState(false);
    const [selectedRegistration, setSelectedRegistration] = useState<any>(null);
    const [isFetchingDetails, setIsFetchingDetails] = useState(false);

    const [isGlobalSearching, setIsGlobalSearching] = useState(false);
    const [globalSearchResults, setGlobalSearchResults] = useState<any[] | null>(null);
    const globalSearchAbortRef = useRef<AbortController | null>(null);
    const globalSearchGenerationRef = useRef(0);
    const isMountedRef = useRef(true);

    useEffect(() => {
        isMountedRef.current = true;
        return () => {
            isMountedRef.current = false;
            globalSearchAbortRef.current?.abort();
        };
    }, []);

    const summaryCards = [
        { label: 'Camp Name', value: camp?.name || '-', bg: 'bg-rose-50' },
        { label: 'Venue', value: camp?.venue || '-', bg: 'bg-amber-100' },
        { label: 'Date From', value: camp?.dateFrom || '-', bg: 'bg-green-100' },
        { label: 'Date To', value: camp?.dateTo || '-', bg: 'bg-yellow-100' },
        { label: 'Responsible Person', value: camp?.inCharge || '-', bg: 'bg-pink-100' },
        { label: 'Total Registration', value: String(totalRegistration), bg: 'bg-orange-50' },
    ];

    const handleAddClick = async () => {
        setIsCheckingConfig(true);
        try {
            const { data, error } = await postToWorkflow<any>("wf-campregister", {
                action: "FormOpenCheck",
                campcode: effectiveCampCode
            });

            if (error) {
                toast({ title: "Error", description: error, variant: "destructive" });
                return;
            }

            // Handle specific response format: { "response": "True" }
            let isConfigured = false;
            if (data) {
                const response = data.response || data.Response || (Array.isArray(data) ? data[0]?.response || data[0]?.Response : null);
                isConfigured = String(response).toLowerCase() === 'true';
            }

            if (isConfigured) {
                setIsRegisterPatientOpen(true);
            } else {
                toast({ 
                    title: "Configuration Required", 
                    description: "Please set up the camp configuration first.", 
                    variant: "destructive" 
                });
            }
        } catch (err) {
            console.error("Check config error", err);
            toast({ title: "Error", description: "Failed to verify configuration", variant: "destructive" });
        } finally {
            setIsCheckingConfig(false);
        }
    };

    const fetchRegistrations = useCallback(async () => {
        if (!effectiveCampCode) return;
        setIsLoading(true);
        try {
            const { data, error } = await postToWorkflow<any>("wf-campregister", {
                action: "getdetails",
                campcode: effectiveCampCode
            });

            if (error) {
                toast({ title: "Error", description: error, variant: "destructive" });
                return;
            }

            if (data) {
                let parsedData = [];
                let countVal = 0;

                // Identify the main payload object (either data itself or the first element if data is an array)
                const payload = Array.isArray(data) ? (data[0] || {}) : data;

                // Check for different keys representing the list of registrations
                const rawList = payload.Details || payload.details || payload.Registrations || payload.registrations || payload.data || payload.Data;
                
                if (typeof rawList === 'string') {
                    try { 
                        parsedData = JSON.parse(rawList); 
                    } catch (e) { 
                        console.error("Failed to parse registrations list string:", e); 
                    }
                } else if (Array.isArray(rawList)) {
                    parsedData = rawList;
                } else if (Array.isArray(data)) {
                    // Fallback to the whole data array if it doesn't have details properties
                    parsedData = data;
                } else {
                    // Fallback to wrapping the payload in an array
                    parsedData = [payload];
                }

                // Parse the total registration count from the response payload
                const rawCount = payload.Count || payload.count || payload.Total || payload.total;
                if (rawCount !== undefined && rawCount !== null) {
                    countVal = parseInt(String(rawCount), 10);
                }

                // Filter out empty objects or objects without essential fields
                const filteredData = Array.isArray(parsedData) 
                    ? parsedData.filter(item => item && (item.CampPatientID || item.PatientName || item.Phone || item.PatientEmail))
                    : [];

                const normalized = filteredData.map((item, i) => normalizeCampRegistrationRow(item, i));
                setRegistrations(normalized);
                
                // If countVal is valid, use it; otherwise fallback to normalized.length
                setTotalRegistration(!isNaN(countVal) && countVal > 0 ? countVal : normalized.length);
            }
        } catch (err) {
            console.error(err);
        } finally {
            setIsLoading(false);
        }
    }, [effectiveCampCode, toast]);

    useEffect(() => {
        if (effectiveCampCode) {
            fetchRegistrations();
        }
    }, [effectiveCampCode, fetchRegistrations]);

    // Trigger global search workflow when the top search bar has a query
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
                const searchPayload: Record<string, unknown> = {
                    action: GLOBAL_SEARCH_CAMP_REGISTRATION_ACTION,
                    searchParams: query,
                    name: query,
                };
                if (effectiveCampCode) {
                    searchPayload.camp = String(effectiveCampCode);
                    searchPayload.campcode = String(effectiveCampCode);
                    searchPayload.CampCode = String(effectiveCampCode);
                }
                attachPatientNameSearchPayload(searchPayload, query);

                const { data, error } = await postToWorkflow<any>(
                    GLOBAL_SEARCH_WORKFLOW_ID,
                    searchPayload,
                    controller.signal,
                );

                if (!isMountedRef.current || generation !== globalSearchGenerationRef.current) return;

                if (error) {
                    if (error !== 'Request cancelled') {
                        console.error('Camp registration global search workflow error:', error);
                    }
                    if (generation === globalSearchGenerationRef.current) {
                        // Fallback to locally matching registrations if remote search errors
                        setGlobalSearchResults(registrations.filter((r) => matchesCampRegistration(r, query)));
                    }
                    return;
                }

                if (!data) {
                    if (generation === globalSearchGenerationRef.current) {
                        setGlobalSearchResults(registrations.filter((r) => matchesCampRegistration(r, query)));
                    }
                    return;
                }

                const rawRows = extractGlobalSearchRawRows(data);
                const parsed = cleanParsedArray(rawRows);
                const mapped = parsed.map((item: any, i: number) => {
                    let rowObj = item;
                    if (typeof item === 'string') {
                        try {
                            rowObj = JSON.parse(item);
                        } catch {
                            // keep as is
                        }
                    }
                    return normalizeCampRegistrationRow(rowObj, i);
                });

                // Deduplicate records by rowID / displayPatientId / unique patient name + phone
                const seenIds = new Set<string>();
                const uniqueMapped = mapped.filter((item) => {
                    const key =
                        item.rowID ||
                        (item.displayPatientId ? `pid_${item.displayPatientId}` : null) ||
                        (item.PatientName ? `name_${item.PatientName}_${item.Phone}` : null);
                    if (!key) return true;
                    if (seenIds.has(key)) return false;
                    seenIds.add(key);
                    return true;
                });

                // Filter by search query so only matching registrations are shown (like CRM, Lab Order & Appointments)
                const filteredRemote = uniqueMapped.filter((item) => matchesCampRegistration(item, query));

                // Also include matching records from locally loaded registrations
                const filteredLocal = registrations.filter((item) => matchesCampRegistration(item, query));

                const combined = [...filteredRemote];
                const seenCombinedKeys = new Set(filteredRemote.map((r) => r.rowID || r.displayPatientId || `${r.PatientName}_${r.Phone}`));
                for (const loc of filteredLocal) {
                    const key = loc.rowID || loc.displayPatientId || `${loc.PatientName}_${loc.Phone}`;
                    if (!seenCombinedKeys.has(key)) {
                        seenCombinedKeys.add(key);
                        combined.push(loc);
                    }
                }

                if (generation === globalSearchGenerationRef.current) {
                    setGlobalSearchResults(combined);
                }
            } catch (err: any) {
                if (err.name === 'AbortError') return;
                console.error('Camp registration global search error:', err);
                if (generation === globalSearchGenerationRef.current) {
                    setGlobalSearchResults(registrations.filter((r) => matchesCampRegistration(r, query)));
                }
            } finally {
                if (isMountedRef.current && generation === globalSearchGenerationRef.current) {
                    setIsGlobalSearching(false);
                }
            }
        }, SEARCH_DEBOUNCE_MS);

        return () => {
            window.clearTimeout(timer);
            globalSearchAbortRef.current?.abort();
        };
    }, [globalSearchQuery, effectiveCampCode, registrations]);

    const isGlobalSearchActive = Boolean(globalSearchQuery.trim());

    const matchingLocal = useMemo(() => {
        if (!isGlobalSearchActive) return registrations;
        return registrations.filter((r) => matchesCampRegistration(r, globalSearchQuery));
    }, [isGlobalSearchActive, registrations, globalSearchQuery]);

    const baseRegistrations = useMemo(() => {
        if (isGlobalSearchActive) {
            return globalSearchResults !== null ? globalSearchResults : matchingLocal;
        }
        return registrations;
    }, [isGlobalSearchActive, globalSearchResults, matchingLocal, registrations]);

    const filteredRegistrations = useMemo(() => {
        if (!searchQuery.trim()) return baseRegistrations;
        return baseRegistrations.filter((reg) => matchesCampRegistration(reg, searchQuery));
    }, [baseRegistrations, searchQuery]);

    const searchHighlight = useMemo(() => {
        const parts = [globalSearchQuery.trim(), searchQuery.trim()].filter(Boolean);
        return parts.join(' ');
    }, [globalSearchQuery, searchQuery]);

    return (
        <MainLayout activeNavItem="camp">
            <GradientHeader
                title="Camp Registration"
                onNewAppointmentClick={() => setIsNewAppointmentOpen(true)}
            />
            <NewAppointmentSheet open={isNewAppointmentOpen} onOpenChange={setIsNewAppointmentOpen} />
            <RegisterPatientDialog 
                open={isRegisterPatientOpen} 
                onOpenChange={setIsRegisterPatientOpen}
                campCode={effectiveCampCode}
                onSaveSuccess={() => fetchRegistrations()}
            />
            <PatientDetailsDialog 
                open={isDetailsOpen} 
                onOpenChange={setIsDetailsOpen} 
                data={selectedRegistration}
                onViewBill={(data) => console.log("Viewing bill for:", data)}
            />
            <div className="p-4 md:p-6 h-full flex flex-col overflow-hidden bg-background gap-4 md:gap-6">

                {/* Back button and Summary */}
                <div className="bg-card rounded-lg border border-border shadow-sm p-4 md:p-6 shrink-0">
                    <button
                        onClick={() => navigate('/camp')}
                        className="flex items-center text-sm font-medium text-muted-foreground hover:text-foreground mb-4 md:mb-6 transition-colors"
                    >
                        <ArrowLeft className="w-4 h-4 mr-2" />
                        Camp List
                    </button>

                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
                        {summaryCards.map((card, idx) => (
                            <div key={idx} className={`${card.bg} p-3 md:p-4 rounded-lg flex flex-col justify-center`}>
                                <span className="text-xs text-muted-foreground mb-1 font-medium">{card.label}</span>
                                <span className="text-sm md:text-base font-semibold text-foreground break-words">{card.value}</span>
                            </div>
                        ))}
                    </div>
                </div>

                {/* Details Section */}
                <div className="bg-card rounded-lg border border-border shadow-sm flex-1 flex flex-col overflow-hidden min-h-0">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between px-4 md:px-6 py-4 border-b border-border shrink-0 gap-4">
                        <div className="flex items-center gap-4 flex-wrap">
                            <span className="text-base font-semibold text-foreground">
                                Registration Details
                            </span>
                            <Button
                                variant="outline"
                                className="text-blue-600 border-blue-600 rounded-full h-8 px-4 text-xs font-medium hover:bg-blue-50 hover:text-blue-700 transition-colors"
                                onClick={handleAddClick}
                                disabled={isCheckingConfig}
                            >
                                {isCheckingConfig ? "+Add" : "+ Add"}
                            </Button>
                        </div>
                        <div className="w-full sm:w-auto">
                            <SearchInput value={searchQuery} onChange={setSearchQuery} inputTextClassName="text-sm h-8" />
                        </div>
                    </div>

                    <div className="flex-1 overflow-auto relative bg-background">
                        <table className="w-full text-sm text-left whitespace-nowrap min-w-[1000px] border-separate border-spacing-0">
                            <thead className="bg-muted sticky top-0 z-10 border-b border-border">
                                <tr>
                                    <th className="px-4 py-3 font-semibold text-foreground">Patient ID</th>
                                    <th className="px-4 py-3 font-semibold text-foreground">Camp Code</th>
                                    <th className="px-4 py-3 font-semibold text-foreground">Patient Details</th>
                                    <th className="px-4 py-3 font-semibold text-foreground">Contact</th>
                                    <th className="px-4 py-3 font-semibold text-foreground">Address1</th>
                                    <th className="px-4 py-3 font-semibold text-foreground">Address2</th>
                                    <th className="px-4 py-3 font-semibold text-foreground">Address3</th>
                                    <th className="px-4 py-3 font-semibold text-foreground">Notes</th>
                                    <th className="px-4 py-3 font-semibold text-foreground">Status</th>
                                    <th className="px-4 py-3 font-semibold text-foreground">Action</th>
                                </tr>
                            </thead>
                            <tbody>
                                {filteredRegistrations.map((reg, idx) => {
                                    const displayPatientId =
                                        reg.displayPatientId ||
                                        (reg.CampPatientID && reg.CampPatientID !== 0 && reg.CampPatientID !== '0' ? String(reg.CampPatientID) : '') ||
                                        (reg.Patient_GDID ? String(reg.Patient_GDID) : '') ||
                                        (reg.patient_id ? String(reg.patient_id) : '') ||
                                        '-';
                                    const patientFullName =
                                        `${reg.Title ? `${reg.Title} ` : ''}${reg.PatientName || reg.first_name || ''}${reg.Surname || reg.surname ? ` ${reg.Surname || reg.surname}` : ''}`.trim() || '-';
                                    const ageGenderText =
                                        `${reg.Age || formatPatientAgeFromRecord(reg as Record<string, unknown>)} | ${reg.Gender || reg.gender || '-'}`;
                                    const phoneVal = reg.Phone || reg.phone_number || reg.MobileNo;
                                    const emailVal = reg.PatientEmail || reg.email;

                                    return (
                                        <tr key={reg.rowID || idx} className="border-b border-border hover:bg-muted/30 transition-colors">
                                            <td className="px-4 py-3 text-foreground">
                                                <HighlightText text={displayPatientId} highlight={searchHighlight} />
                                            </td>
                                            <td className="px-4 py-3 text-foreground">
                                                <HighlightText text={reg.CampCode || reg.camp_code || '-'} highlight={searchHighlight} />
                                            </td>
                                            <td className="px-4 py-3">
                                                <div className="flex flex-col">
                                                    <span className="font-medium text-foreground">
                                                        <HighlightText text={patientFullName} highlight={searchHighlight} />
                                                    </span>
                                                    <span className="text-xs text-muted-foreground">
                                                        <HighlightText text={ageGenderText} highlight={searchHighlight} />
                                                    </span>
                                                </div>
                                            </td>
                                            <td className="px-4 py-3">
                                                <div className="flex flex-col gap-1">
                                                    {phoneVal && (
                                                        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                                                            <Phone className="w-3 h-3 shrink-0" />
                                                            <HighlightText text={phoneVal} highlight={searchHighlight} />
                                                        </div>
                                                    )}
                                                    {emailVal && (
                                                        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                                                            <Mail className="w-3 h-3 shrink-0" />
                                                            <HighlightText text={emailVal} highlight={searchHighlight} />
                                                        </div>
                                                    )}
                                                    {!phoneVal && !emailVal && (
                                                        <span className="text-muted-foreground">-</span>
                                                    )}
                                                </div>
                                            </td>
                                            <td className="px-4 py-3 text-foreground">
                                                <HighlightText text={reg.Address1 || reg.address1 || '-'} highlight={searchHighlight} />
                                            </td>
                                            <td className="px-4 py-3 text-foreground">
                                                <HighlightText text={reg.Address2 || reg.address2 || '-'} highlight={searchHighlight} />
                                            </td>
                                            <td className="px-4 py-3 text-foreground">
                                                <HighlightText text={reg.Address3 || reg.address3 || '-'} highlight={searchHighlight} />
                                            </td>
                                            <td className="px-4 py-3 text-foreground">
                                                <HighlightText text={reg.Notes || reg.notes || '-'} highlight={searchHighlight} />
                                            </td>
                                            <td className="px-4 py-3">
                                                <span className="px-2 py-1 rounded-full bg-blue-50 text-blue-600 text-[10px] font-bold uppercase">
                                                    <HighlightText text={reg.Status || reg.status || 'Registered'} highlight={searchHighlight} />
                                                </span>
                                            </td>
                                            <td className="px-4 py-3">
                                                <Button 
                                                    variant="outline" 
                                                    className="w-24 h-7 px-0 text-[10px] text-blue-600 border-blue-600 hover:bg-blue-600 hover:text-white transition-colors rounded-md flex items-center justify-center"
                                                    onClick={async () => {
                                                        setIsFetchingDetails(true);
                                                        try {
                                                            const patientIdForApi =
                                                                (reg.CampPatientID && reg.CampPatientID !== 0 && reg.CampPatientID !== '0' ? reg.CampPatientID : null) ??
                                                                reg.Patient_GDID ??
                                                                reg.patient_gdid ??
                                                                reg.patient_id ??
                                                                reg.displayPatientId;
                                                            const campCodeForApi = reg.CampCode || reg.camp_code || effectiveCampCode;
                                                            const { data: detailsData } = await postToWorkflow<any>("wf-campregister", {
                                                                action: "viewdetails",
                                                                CampPatientID: patientIdForApi,
                                                                campcode: campCodeForApi
                                                            });
                                                            if (detailsData) {
                                                                const details = Array.isArray(detailsData) ? detailsData[0] : detailsData;
                                                                setSelectedRegistration({ ...reg, ...details });
                                                                setIsDetailsOpen(true);
                                                            }
                                                        } catch (err) {
                                                            console.error(err);
                                                        } finally {
                                                            setIsFetchingDetails(false);
                                                        }
                                                    }}
                                                    disabled={isFetchingDetails}
                                                >
                                                    {isFetchingDetails ? "..." : "View Details"}
                                                </Button>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>

                        {(filteredRegistrations.length === 0 && !isLoading && !isGlobalSearching) && (
                            <div className="text-center py-6 text-base text-muted-foreground">
                                {isGlobalSearchActive
                                    ? `No results for "${globalSearchQuery.trim()}".`
                                    : searchQuery.trim()
                                    ? `No matches for "${searchQuery.trim()}".`
                                    : 'No registrations found.'}
                            </div>
                        )}
                        
                        {(isLoading || isGlobalSearching) && (
                            <div className="absolute inset-0 bg-background/50 flex items-center justify-center z-20">
                                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </MainLayout>
    );
};

export default CampRegistration;