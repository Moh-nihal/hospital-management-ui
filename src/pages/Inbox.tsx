import { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { toast } from 'sonner';
import { postToWorkflow, cleanParsedArray } from '@/lib/api';
import { useGlobalSearch } from '@/context/GlobalSearchContext';
import { matchesGlobalSearch } from '@/lib/globalSearchFilter';
import { formatPatientAgeFromRecord } from '@/lib/patientAge';
import { INBOX_WORKFLOW_ID, attachInboxPatientFiltersPayload, type PatientAdvancedFilterValues } from '@/lib/inboxWorkflow';
import { useInboxPatientFilter } from '@/context/InboxPatientFilterContext';
import NewAppointmentSheet from '@/components/appointments/NewAppointmentSheet';
import MainLayout from '@/components/layout/MainLayout';
import GradientHeader from '@/components/header/GradientHeader';
import { ChevronDown, Calendar as CalendarIcon, X } from 'lucide-react';
import {
    ScheduleDateTimePicker,
    formatScheduleDatetimeLocalDisplay,
    parseScheduleDatetimeLocal,
    buildScheduleDatetimeLocal,
} from '@/components/scheduling/ScheduleDateTimePicker';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

// Helper to parse DD-MM-YYYY HH:mm:ss to Date
const parseScheduleDate = (dateStr: string): Date => {
    const parts = dateStr.split(' ');
    const dateParts = parts[0].split('-');
    const timeParts = parts[1] ? parts[1].split(':') : ['0', '0', '0'];
    return new Date(
        parseInt(dateParts[2]),
        parseInt(dateParts[1]) - 1,
        parseInt(dateParts[0]),
        parseInt(timeParts[0]),
        parseInt(timeParts[1]),
        parseInt(timeParts[2] || '0')
    );
};

// Helper to format dates from DD-MM-YYYY hh:mm:ss (or DD/MM/YYYY or YYYY-MM-DD) to readable format
const formatDate = (dateStr: unknown): string => {
    if (!dateStr) return '';
    const raw = String(dateStr);
    // Normalise any kind of whitespace (incl. non-breaking spaces) to a regular space
    const trimmed = raw.replace(/[\s\u00A0\u200B]+/g, ' ').trim();
    if (!trimmed) return '';
    const [datePart, ...timeParts] = trimmed.split(/[\sT]+/);
    const timeStr = timeParts.join(' ');
    const dp = datePart.includes('/') ? datePart.split('/') : datePart.split('-');
    if (dp.length !== 3) return raw;
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    let day: number, monthIdx: number, year: string;
    if (dp[0].length === 4) {
        year = dp[0];
        monthIdx = parseInt(dp[1], 10) - 1;
        day = parseInt(dp[2], 10);
    } else {
        day = parseInt(dp[0], 10);
        monthIdx = parseInt(dp[1], 10) - 1;
        year = dp[2];
    }
    if (isNaN(day) || isNaN(monthIdx) || monthIdx < 0 || monthIdx > 11) return raw;
    let formattedTime = '';
    if (timeStr) {
        const tp = timeStr.split(':');
        let hours = parseInt(tp[0], 10);
        const mins = tp[1] || '00';
        // Skip displaying time when it is exactly midnight (00:00) – typically means no time was provided
        if (!isNaN(hours) && !(hours === 0 && mins === '00')) {
            const ampm = hours >= 12 ? 'PM' : 'AM';
            hours = hours % 12 || 12;
            formattedTime = ` ${hours}:${mins} ${ampm}`;
        }
    }
    return `${day} ${months[monthIdx] || ''} ${year}${formattedTime}`.trim();
};

// Format time from DD-MM-YYYY HH:mm:ss to h:mm AM/PM
const formatTimeAmPm = (dateStr: string): string => {
    if (!dateStr) return '';
    const parts = dateStr.split(' ');
    if (!parts[1]) return '';
    const timeParts = parts[1].split(':');
    let hours = parseInt(timeParts[0]);
    const mins = timeParts[1];
    const ampm = hours >= 12 ? 'PM' : 'AM';
    hours = hours % 12 || 12;
    return `${hours}:${mins} ${ampm}`;
};

/** Network row from getNetworks workflow response */
interface InboxNetworkDoctor {
    Network_GDID: number;
    Title?: string;
    Name?: string;
    Surname?: string;
    Bio?: string;
    Specialization?: string;
}

/** DD-MM-YYYY HH:mm(:ss) or DD/MM/YYYY or YYYY-MM-DD or DD Mon YYYY → yyyy-MM-ddTHH:mm for datetime-local */
const apiDateToDatetimeLocal = (apiStr: string): string => {
    if (!apiStr) return '';
    const trimmed = apiStr.trim();
    if (trimmed.includes('T')) return trimmed.slice(0, 16);
    const { date, timeSlot } = parseScheduleDatetimeLocal(trimmed);
    if (!date) return '';
    return buildScheduleDatetimeLocal(date, timeSlot || '9:00 AM');
};

/** Format scheduled date for card display matching the Schedule field */
const formatScheduledDateDisplay = (dateVal?: string): string => {
    if (!dateVal) return '';
    let val = dateVal.trim();
    if (!val.includes('T')) {
        val = apiDateToDatetimeLocal(val) || val;
    }
    const formatted = formatScheduleDatetimeLocalDisplay(val);
    if (formatted) return formatted;
    return formatDate(val);
};

/** datetime-local value → workflow date strings */
const formatConfirmScheduleDates = (dtLocal: string): { date: string; date1: string } | null => {
    if (!dtLocal || !dtLocal.includes('T')) return null;
    const [datePart, timePart] = dtLocal.split('T');
    const [y, mo, d] = datePart.split('-').map((x) => parseInt(x, 10));
    const [hhStr, mmStr = '0'] = timePart.split(':');
    const hh = parseInt(hhStr, 10);
    const mm = parseInt(mmStr, 10);
    if (
        Number.isNaN(y) ||
        Number.isNaN(mo) ||
        Number.isNaN(d) ||
        Number.isNaN(hh) ||
        Number.isNaN(mm)
    ) {
        return null;
    }
    const dateObj = new Date(y, mo - 1, d, hh, mm, 0, 0);
    const day = String(dateObj.getDate()).padStart(2, '0');
    const month = String(dateObj.getMonth() + 1).padStart(2, '0');
    const year = dateObj.getFullYear();
    const h24 = dateObj.getHours();
    const minPadded = String(dateObj.getMinutes()).padStart(2, '0');
    const date = `${day}-${month}-${year} ${String(h24).padStart(2, '0')}:${minPadded}`;
    const ampm = h24 >= 12 ? 'PM' : 'AM';
    let h12 = h24 % 12;
    if (h12 === 0) h12 = 12;
    const date1 = `${day}/${month}/${year} ${h12}:${minPadded} ${ampm}`;
    return { date, date1 };
};

const stripHtmlToText = (html: string): string => {
    if (!html) return '';
    if (typeof document === 'undefined') {
        return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    }
    const tmp = document.createElement('div');
    tmp.innerHTML = html;
    return (tmp.textContent || tmp.innerText || '').replace(/\s+/g, ' ').trim();
};

const getCleanSummary = (summary?: string | null): string => {
    if (!summary) return '';
    const lower = summary.toLowerCase();
    if (lower.includes('post-loader') || lower.includes('post_loader')) return '';
    return stripHtmlToText(summary).trim();
};

const parseWorkflowArray = (val: any): any[] => {
    if (!val) return [];
    if (Array.isArray(val)) return cleanParsedArray(val);
    if (typeof val === 'string') {
        const trimmed = val.trim();
        if (!trimmed || trimmed === '[]') return [];
        try {
            const parsed = JSON.parse(trimmed);
            if (Array.isArray(parsed)) return cleanParsedArray(parsed);
        } catch (e) {
            console.error('Error parsing workflow array', e);
        }
    }
    return [];
};

const getReqId = (item: any, index?: number): string => {
    if (item?.AppReq_GDID != null && item?.AppReq_GDID !== '' && Number(item.AppReq_GDID) !== 0) {
        return String(item.AppReq_GDID);
    }
    if (item?.rowID != null && item?.rowID !== '') {
        return String(item.rowID);
    }
    return index !== undefined ? `req-${index}` : '';
};

const formatNetworkDoctorLabel = (n: InboxNetworkDoctor): string => {
    const name = [n.Title, n.Name, n.Surname]
        .filter(Boolean)
        .map((s) => String(s).trim())
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();
    const spec = n.Specialization?.trim();
    if (name && spec) return `${name} (${spec})`;
    return name || `Network ${n.Network_GDID}`;
};

/* Small helper that shows "more..." only when text actually overflows */
const ExpandableText = ({ label, children, html }: { label: string; children?: string; html?: string }) => {
    const textRef = useRef<HTMLSpanElement>(null);
    const [isOverflowing, setIsOverflowing] = useState(false);
    const [isExpanded, setIsExpanded] = useState(false);

    useEffect(() => {
        const checkOverflow = () => {
            const el = textRef.current;
            if (el) {
                setIsOverflowing(el.scrollWidth > el.clientWidth);
            }
        };
        checkOverflow();

        const el = textRef.current;
        if (!el || typeof ResizeObserver === 'undefined') return;

        const ro = new ResizeObserver(() => {
            checkOverflow();
        });
        ro.observe(el);

        return () => {
            ro.disconnect();
        };
    }, [children, html, isExpanded]);

    return (
        <div className="inbox-compact-info-row">
            <div className="inbox-compact-label">{label}</div>
            {isExpanded ? (
                <div className="inbox-compact-summary inbox-compact-summary-expanded">
                    {html ? (
                        <span className="inbox-compact-summary-content" dangerouslySetInnerHTML={{ __html: html }} />
                    ) : (
                        <span className="inbox-compact-summary-content">{children}</span>
                    )}{' '}
                    <button
                        type="button"
                        className="inbox-more-btn inbox-less-btn"
                        onClick={() => setIsExpanded(false)}
                    >
                        less
                    </button>
                </div>
            ) : (
                <div className="inbox-compact-summary-wrapper">
                    <span ref={textRef} className="inbox-compact-summary-text">
                        {html ? <span dangerouslySetInnerHTML={{ __html: html }} /> : children}
                    </span>
                    {isOverflowing && (
                        <button
                            type="button"
                            className="inbox-more-btn"
                            onClick={() => setIsExpanded(true)}
                        >
                            more...
                        </button>
                    )}
                </div>
            )}
        </div>
    );
};

type InboxTab = 'requested' | 'scheduled' | 'declined';

const Inbox = () => {
    const { query: globalSearchQuery } = useGlobalSearch();
    const { advancedPatientFilters: inboxPatientFilters } = useInboxPatientFilter();
    const [isNewAppointmentOpen, setIsNewAppointmentOpen] = useState(false);
    const [activeTab, setActiveTab] = useState<InboxTab>('requested');

    const [appointmentRequests, setAppointmentRequests] = useState<any[]>([]);
    const [appointmentDeclined, setAppointmentDeclined] = useState<any[]>([]);
    const [appointmentScheduled, setAppointmentScheduled] = useState<any[]>([]);
    const [loadingRequests, setLoadingRequests] = useState(true);
    const [selectedDate, setSelectedDate] = useState<Date | null>(null);
    const [datePickerOpen, setDatePickerOpen] = useState(false);
    const [topDatePickerMonth, setTopDatePickerMonth] = useState<Date>(() => new Date());

    useEffect(() => {
        if (datePickerOpen) {
            setTopDatePickerMonth(selectedDate || new Date());
        }
    }, [datePickerOpen, selectedDate]);

    const [expandedId, setExpandedId] = useState<string | null>(null);
    const scheduleExpandRowRef = useRef<string | null>(null);
    const [networks, setNetworks] = useState<InboxNetworkDoctor[]>([]);
    const [networksLoading, setNetworksLoading] = useState(false);
    const [selectedNetworkByRow, setSelectedNetworkByRow] = useState<Record<string, string>>({});
    const [confirmScheduleSubmittingRowId, setConfirmScheduleSubmittingRowId] = useState<string | null>(
        null,
    );
    const [askConfirmationSubmittingRowId, setAskConfirmationSubmittingRowId] = useState<string | null>(
        null,
    );
    const [declineSubmittingRowId, setDeclineSubmittingRowId] = useState<string | null>(null);
    const [formData, setFormData] = useState<Record<string, { date: string; clinicalInfo: string }>>({});

    const handleNewAppointment = () => {
        setIsNewAppointmentOpen(true);
    };

    const refreshAppointmentRequests = useCallback(async () => {
        setLoadingRequests(true);
        try {
            const body: Record<string, unknown> = { action: 'getAppointmentRequest' };
            const formattedDate = selectedDate
                ? `${String(selectedDate.getDate()).padStart(2, '0')}-${String(selectedDate.getMonth() + 1).padStart(2, '0')}-${selectedDate.getFullYear()}`
                : undefined;
            attachInboxPatientFiltersPayload(body, inboxPatientFilters, formattedDate);
            const { data, error } = await postToWorkflow<any>(INBOX_WORKFLOW_ID, body);
            if (error) {
                console.error('getAppointmentRequest error', error);
                toast.error('Failed to load appointment requests');
                return;
            }
            if (Array.isArray(data) && data[0]?.status === '304') {
                toast.error('Authentication required');
                return;
            }
            if (data && Array.isArray(data) && data.length > 0) {
                const first = data[0];
                // AppointmentRequests is for Requested Tab
                setAppointmentRequests(parseWorkflowArray(first?.AppointmentRequests));
                // AppointmentScheduled is for Scheduled Tab
                setAppointmentScheduled(parseWorkflowArray(first?.AppointmentScheduled));
                // AppointmentDeclined is for Declined Tab
                setAppointmentDeclined(parseWorkflowArray(first?.AppointmentDeclined));
            }
        } catch (err) {
            console.error('Error fetching appointment requests', err);
            toast.error('Failed to load appointment requests');
        } finally {
            setLoadingRequests(false);
        }
    }, [inboxPatientFilters, selectedDate]);

    useEffect(() => {
        void refreshAppointmentRequests();
    }, [refreshAppointmentRequests]);

    const getSelectedDoctorForReq = (
        req: any,
        index?: number,
        networkList?: InboxNetworkDoctor[],
        selectedMap?: Record<string, string>,
    ): string => {
        const list = networkList || networks;
        const map = selectedMap || selectedNetworkByRow;

        // 1. Check user manual selection by AppReq_GDID, rowID, or index
        const appReqId = req?.AppReq_GDID != null && req?.AppReq_GDID !== '' ? String(req.AppReq_GDID) : '';
        const rowId = req?.rowID != null && req?.rowID !== '' ? String(req.rowID) : '';
        const indexKey = index !== undefined ? `req-${index}` : '';

        const chosen = (appReqId && map[appReqId]) ||
                       (rowId && map[rowId]) ||
                       (indexKey && map[indexKey]);
        if (chosen && list.some((n) => String(n.Network_GDID) === chosen)) {
            return chosen;
        }

        // 2. Default to Preferred Doctor by RefferedTo_NetworkGDID
        const refGdid =
            req?.RefferedTo_NetworkGDID != null && req.RefferedTo_NetworkGDID !== '' && Number(req.RefferedTo_NetworkGDID) !== 0
                ? String(req.RefferedTo_NetworkGDID)
                : '';
        if (refGdid && list.some((n) => String(n.Network_GDID) === refGdid)) {
            return refGdid;
        }

        // 3. Fallback: match by referred doctor name
        const refName = (req?.RefferedTo_NetworkName || req?.DoctorName || req?.PreferredDoctor || '').trim().toLowerCase();
        if (refName) {
            const nameMatch = list.find((n) => {
                const fullName = [n.Title, n.Name, n.Surname]
                    .filter(Boolean)
                    .map((s) => String(s).trim())
                    .join(' ')
                    .replace(/\s+/g, ' ')
                    .trim()
                    .toLowerCase();
                return fullName === refName || fullName.includes(refName) || refName.includes(fullName);
            });
            if (nameMatch) {
                return String(nameMatch.Network_GDID);
            }
        }

        // 4. Last resort: first entry in list
        return list.length > 0 ? String(list[0].Network_GDID) : '';
    };

    const updateSelectedDoctor = (req: any, index: number | undefined, doctorGdid: string) => {
        setSelectedNetworkByRow((prev) => {
            const next = { ...prev };
            const rowId = getReqId(req, index);
            if (rowId) next[rowId] = doctorGdid;
            if (req?.rowID) next[String(req.rowID)] = doctorGdid;
            if (req?.AppReq_GDID) next[String(req.AppReq_GDID)] = doctorGdid;
            if (index !== undefined) next[`req-${index}`] = doctorGdid;
            return next;
        });
    };

    const loadAllNetworks = useCallback(async () => {
        setNetworksLoading(true);
        try {
            const { data, error } = await postToWorkflow<any[]>(INBOX_WORKFLOW_ID, {
                action: 'getNetworks',
            });
            if (error) {
                console.error('getNetworks error', error);
                return;
            }
            if (data && Array.isArray(data) && data.length > 0) {
                const combined: InboxNetworkDoctor[] = [];

                // 1. Parse Myself (logged in doctor/specialist)
                const myselfStr = data[0]?.Myself;
                if (myselfStr) {
                    try {
                        const parsed = typeof myselfStr === 'string' ? JSON.parse(myselfStr) : myselfStr;
                        if (Array.isArray(parsed)) {
                            combined.push(...cleanParsedArray(parsed));
                        } else if (parsed && typeof parsed === 'object') {
                            combined.push(parsed);
                        }
                    } catch (e) {
                        console.error('Error parsing Myself', e);
                    }
                }

                // 2. Parse Networks (other network doctors)
                const rawStr = data[0]?.Networks;
                if (rawStr) {
                    try {
                        const parsed = typeof rawStr === 'string' ? JSON.parse(rawStr) : rawStr;
                        if (Array.isArray(parsed)) {
                            combined.push(...cleanParsedArray(parsed));
                        } else if (parsed && typeof parsed === 'object') {
                            combined.push(parsed);
                        }
                    } catch (e) {
                        console.error('Error parsing Networks', e);
                    }
                }

                // 3. Deduplicate by Network_GDID
                const seen = new Set<string>();
                const uniqueDoctors: InboxNetworkDoctor[] = [];
                for (const doc of combined) {
                    const gdid = String(doc.Network_GDID ?? '');
                    if (gdid && !seen.has(gdid)) {
                        seen.add(gdid);
                        uniqueDoctors.push(doc);
                    }
                }

                setNetworks(uniqueDoctors);
            }
        } catch (err) {
            console.error('Error fetching networks', err);
        } finally {
            setNetworksLoading(false);
        }
    }, []);

    useEffect(() => {
        void loadAllNetworks();
    }, [loadAllNetworks]);

    useEffect(() => {
        if (!appointmentRequests.length) return;

        setNetworks((prevNetworks) => {
            const networkMap = new Map<string, InboxNetworkDoctor>();
            prevNetworks.forEach((n) => {
                if (n?.Network_GDID != null) {
                    networkMap.set(String(n.Network_GDID), { ...n });
                }
            });

            let changed = false;

            appointmentRequests.forEach((req: any) => {
                const refGdid =
                    req?.RefferedTo_NetworkGDID != null &&
                    req.RefferedTo_NetworkGDID !== '' &&
                    Number(req.RefferedTo_NetworkGDID) !== 0
                        ? String(req.RefferedTo_NetworkGDID)
                        : '';
                const refName = (
                    req?.RefferedTo_NetworkName ||
                    req?.DoctorName ||
                    req?.PreferredDoctor ||
                    ''
                ).trim();

                if (refGdid) {
                    const existing = networkMap.get(refGdid);
                    if (!existing) {
                        networkMap.set(refGdid, {
                            Network_GDID: Number(refGdid),
                            Title: req?.RefferedTo_NetworkTitle || '',
                            Name: refName || `Doctor ${refGdid}`,
                            Surname: req?.RefferedTo_NetworkSurname || '',
                            Specialization: req?.RefferedTo_Specialization || req?.Specialization || '',
                        });
                        changed = true;
                    } else if (
                        refName &&
                        (!existing.Name ||
                            existing.Name.toLowerCase() === 'abcd' ||
                            !existing.Name.trim() ||
                            existing.Name.toLowerCase().includes('abcd'))
                    ) {
                        existing.Title = req?.RefferedTo_NetworkTitle || existing.Title || '';
                        existing.Name = refName;
                        existing.Surname = req?.RefferedTo_NetworkSurname || existing.Surname || '';
                        if (req?.RefferedTo_Specialization || req?.Specialization) {
                            existing.Specialization = req.RefferedTo_Specialization || req.Specialization;
                        }
                        changed = true;
                    }
                }
            });

            return changed ? Array.from(networkMap.values()) : prevNetworks;
        });
    }, [appointmentRequests]);

    const getPreferredDoctorForReq = (req: any, index?: number): string => {
        // Prioritise the name directly from the appointment-request data
        const directName = [
            req?.RefferedTo_NetworkTitle || req?.DoctorTitle,
            req?.RefferedTo_NetworkName || req?.DoctorName || req?.PreferredDoctor || req?.RefferedToFullName,
            req?.RefferedTo_NetworkSurname,
        ]
            .filter(Boolean)
            .map((s) => String(s).trim())
            .join(' ')
            .replace(/\s+/g, ' ')
            .trim();
        if (directName) {
            const spec = (req?.RefferedTo_Specialization || req?.Specialization || '').trim();
            return spec ? `${directName} (${spec})` : directName;
        }

        // Fallback: look up doctor matching RefferedTo_NetworkGDID
        const refGdid =
            req?.RefferedTo_NetworkGDID != null && req?.RefferedTo_NetworkGDID !== ''
                ? String(req?.RefferedTo_NetworkGDID)
                : '';
        if (refGdid && networks.length > 0) {
            const found = networks.find((n) => String(n.Network_GDID) === refGdid);
            if (found) return formatNetworkDoctorLabel(found);
        }

        // Fallback: look up doctor currently selected for this row
        if (index !== undefined && networks.length > 0) {
            const selectedGdid = getSelectedDoctorForReq(req, index, networks, selectedNetworkByRow);
            if (selectedGdid) {
                const found = networks.find((n) => String(n.Network_GDID) === String(selectedGdid));
                if (found) return formatNetworkDoctorLabel(found);
            }
        }

        return '';
    };

    const fetchNetworksForSchedule = async (rowId: string) => {
        if (networks.length === 0) {
            await loadAllNetworks();
        }
    };

    const toggleContent = (appId: string) => {
        if (expandedId === appId) {
            setExpandedId(null);
            scheduleExpandRowRef.current = null;
        } else {
            setExpandedId(appId);
            scheduleExpandRowRef.current = appId;
            void fetchNetworksForSchedule(appId);
        }
    };

    const getFormData = (appId: string, req: any) => {
        const raw = formData[appId];
        if (raw) {
            let dateVal = raw.date;
            if (dateVal && !dateVal.includes('T')) {
                dateVal = apiDateToDatetimeLocal(dateVal) || dateVal;
            }
            return { ...raw, date: dateVal };
        }
        const isReschedule =
            req.ConfirmationStatus === 'Reschedule requested' ||
            req.RescheduleFLag === 'True' ||
            req.RescheduleFlag === 'True';
        const fromReq = isReschedule
            ? (req.ReAppointmentDate || req.ConfirmationScheduledOn || req.ScheduledOn || '')
            : (req.ConfirmationScheduledOn || req.ScheduledOn || req.ReAppointmentDate || '');
        return {
            date: fromReq.includes('T') ? fromReq : apiDateToDatetimeLocal(fromReq),
            clinicalInfo: req.ConfirmationDetails || '',
        };
    };

    const handleConfirmSchedule = async (req: any, index?: number) => {
        const rowId = getReqId(req, index);
        const current = getFormData(rowId, req);
        const networkId = getSelectedDoctorForReq(req, index, networks, selectedNetworkByRow);

        if (!networkId) {
            toast.error('Please select a doctor');
            return;
        }
        if (!current.date?.trim()) {
            toast.error('Please select schedule date and time');
            return;
        }
        if (!current.clinicalInfo?.trim()) {
            toast.error('Please enter remarks');
            return;
        }

        let dtLocal = current.date.trim();
        if (!dtLocal.includes('T')) {
            dtLocal = apiDateToDatetimeLocal(dtLocal);
        }
        const formats = formatConfirmScheduleDates(dtLocal);
        if (!formats) {
            toast.error('Invalid schedule date and time');
            return;
        }

        if (req.AppReq_GDID == null || req.Patient_GDID == null) {
            toast.error('Missing appointment or patient reference');
            return;
        }

        const summaryFromReq = stripHtmlToText(req.AppointmentSummary || '');
        const appointmentSummary =
            current.clinicalInfo.trim() || summaryFromReq;

        setConfirmScheduleSubmittingRowId(rowId);
        try {
            const payload = {
                action: 'confirmSchedule',
                actionstatus: '',
                source: 'AppointmentRequest',
                appreqid: req.AppReq_GDID,
                patientgdid: req.Patient_GDID,
                follow: true,
                NetworkGDID: String(networkId),
                date1: formats.date1,
                date: formats.date,
                AppointmentSummary: appointmentSummary,
            };

            const { data, error } = await postToWorkflow<any>(INBOX_WORKFLOW_ID, payload);

            if (error) {
                toast.error(typeof error === 'string' ? error : 'Failed to schedule appointment');
                return;
            }
            if (Array.isArray(data) && data[0]?.status === '304') {
                toast.error('Authentication required');
                return;
            }

            toast.success('Appointment scheduled');
            setExpandedId(null);
            scheduleExpandRowRef.current = null;
            await refreshAppointmentRequests();
        } catch (err) {
            console.error('confirmSchedule error', err);
            toast.error('Failed to schedule appointment');
        } finally {
            setConfirmScheduleSubmittingRowId(null);
        }
    };

    const handleAskForConfirmation = async (req: any, index?: number) => {
        const rowId = getReqId(req, index);
        const current = getFormData(rowId, req);
        const networkId = getSelectedDoctorForReq(req, index, networks, selectedNetworkByRow);

        if (!networkId) {
            toast.error('Please select a doctor');
            return;
        }
        if (!current.date?.trim()) {
            toast.error('Please select schedule date and time');
            return;
        }
        let dtLocal = current.date.trim();
        if (!dtLocal.includes('T')) {
            dtLocal = apiDateToDatetimeLocal(dtLocal) || dtLocal;
        }
        const formats = formatConfirmScheduleDates(dtLocal);
        if (!formats) {
            toast.error('Invalid schedule date and time');
            return;
        }

        if (req.AppReq_GDID == null || req.Patient_GDID == null) {
            toast.error('Missing appointment or patient reference');
            return;
        }

        const summaryFromReq = stripHtmlToText(req.AppointmentSummary || '');
        const appointmentSummary = current.clinicalInfo?.trim()
            ? current.clinicalInfo.trim()
            : summaryFromReq;

        setAskConfirmationSubmittingRowId(rowId);
        try {
            const payload = {
                action: 'askForConfirmation',
                appreqid: req.AppReq_GDID,
                patientgdid: req.Patient_GDID,
                NetworkGDID: String(networkId),
                date1: formats.date1,
                date: formats.date,
                AppointmentSummary: appointmentSummary,
            };

            const { data, error } = await postToWorkflow<any>(INBOX_WORKFLOW_ID, payload);

            if (error) {
                toast.error(typeof error === 'string' ? error : 'Failed to ask for confirmation');
                return;
            }
            if (Array.isArray(data) && data[0]?.status === '304') {
                toast.error('Authentication required');
                return;
            }

            toast.success('Confirmation request sent');
            await refreshAppointmentRequests();
        } catch (err) {
            console.error('askForConfirmation error', err);
            toast.error('Failed to ask for confirmation');
        } finally {
            setAskConfirmationSubmittingRowId(null);
        }
    };

    const handleDecline = async (req: any, index?: number) => {
        const rowId = getReqId(req, index);

        if (req.AppReq_GDID == null || req.Patient_GDID == null) {
            toast.error('Missing appointment or patient reference');
            return;
        }

        setDeclineSubmittingRowId(rowId);
        try {
            const payload = {
                action: 'declineappointment',
                appreqid: req.AppReq_GDID,
                patientgdid: req.Patient_GDID,
            };

            const { data, error } = await postToWorkflow<any>(INBOX_WORKFLOW_ID, payload);

            if (error) {
                toast.error(typeof error === 'string' ? error : 'Failed to decline appointment');
                return;
            }
            if (Array.isArray(data) && data[0]?.status === '304') {
                toast.error('Authentication required');
                return;
            }

            toast.success('Appointment declined');
            setExpandedId(null);
            scheduleExpandRowRef.current = null;
            await refreshAppointmentRequests();
        } catch (err) {
            console.error('declineappointment error', err);
            toast.error('Failed to decline appointment');
        } finally {
            setDeclineSubmittingRowId(null);
        }
    };

    const updateFormData = (appId: string, field: 'date' | 'clinicalInfo', value: string) => {
        setFormData((prev) => {
            const req = appointmentRequests.find((r: any, i: number) => getReqId(r, i) === appId);
            const current = prev[appId] ?? getFormData(appId, req);
            return {
                ...prev,
                [appId]: {
                    ...current,
                    [field]: value,
                },
            };
        });
    };

    // Format selected date for display
    const displayDateSelected = (() => {
        if (!selectedDate) return 'All Dates';
        const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
        const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
        return `${days[selectedDate.getDay()]} ${months[selectedDate.getMonth()]} ${String(selectedDate.getDate()).padStart(2, '0')} ${selectedDate.getFullYear()}`;
    })();

    const matchesInboxAdvancedFilters = (
        item: any,
        filters: PatientAdvancedFilterValues,
        doctorLabel?: string,
    ): boolean => {
        if (filters.patientName && filters.patientName.trim()) {
            const patTokens = filters.patientName
                .toLowerCase()
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean);
            const patFull = [item.Title, item.PatientName, item.PatientSurname]
                .filter(Boolean)
                .join(' ')
                .toLowerCase();
            if (patTokens.length > 0 && !patTokens.some((t) => patFull.includes(t))) {
                return false;
            }
        }

        const hasDoctorGdid = Boolean(filters.doctorGdid && filters.doctorGdid.trim());
        const hasDoctorName = Boolean(filters.doctorName && filters.doctorName.trim());

        if (hasDoctorGdid || hasDoctorName) {
            const gdidTokens = hasDoctorGdid
                ? filters.doctorGdid!
                    .split(',')
                    .map((s) => s.trim())
                    .filter(Boolean)
                : [];
            const docTokens = hasDoctorName
                ? filters.doctorName!
                    .toLowerCase()
                    .split(',')
                    .map((s) => s.trim())
                    .filter(Boolean)
                : [];

            const itemGdid = String(item.RefferedTo_NetworkGDID ?? item.NetworkGDID ?? '').trim();
            const matchesGdid = gdidTokens.length > 0 && itemGdid && gdidTokens.includes(itemGdid);

            const docFields = [
                doctorLabel,
                item.RefferedTo_NetworkTitle,
                item.RefferedTo_NetworkName,
                item.RefferedTo_NetworkSurname,
                item.DoctorName,
                item.PreferredDoctor,
                item.DoctorFullName,
                item.Doctor,
                item.DoctorTitle,
            ]
                .filter(Boolean)
                .join(' ')
                .toLowerCase();
            const matchesName = docTokens.length > 0 && docTokens.some((t) => docFields.includes(t));

            if (!matchesGdid && !matchesName) {
                return false;
            }
        }

        // Status filter (client-side matching)
        const statusFilter = filters.status?.trim() ?? '';
        if (statusFilter) {
            if (statusFilter === 'Awaiting confirmation') {
                if (String(item.ConfirmationStatus ?? '') !== 'True') return false;
            } else if (statusFilter === 'Reschedule requested') {
                if (String(item.RescheduleFLag ?? '') !== 'True') return false;
            }
        }

        return true;
    };

    // Global search and advanced filter filtering
    const filteredRequestedAppointments = useMemo(() => {
        let list = appointmentRequests.filter((req) =>
            matchesInboxAdvancedFilters(req, inboxPatientFilters, getPreferredDoctorForReq(req))
        );
        if (!globalSearchQuery.trim()) return list;
        return list.filter((req) =>
            matchesGlobalSearch(globalSearchQuery, [
                req.Title,
                req.PatientName,
                req.PatientSurname,
                req.Gender,
                req.Patient_GDID,
                req.AppReq_GDID,
                getCleanSummary(req.AppointmentSummary),
                req.RefferedBy_NetworkTitle,
                req.RefferedBy_NetworkName,
                req.RefferedBy_NetworkSurname,
                req.ConfirmationStatus,
                req.ContactPhoneNumber,
                req.MobileNumber,
                getPreferredDoctorForReq(req),
            ]),
        );
    }, [appointmentRequests, globalSearchQuery, inboxPatientFilters, networks, selectedNetworkByRow]);

    // Scheduled tab uses AppointmentScheduled
    const filteredScheduledAppointments = useMemo(() => {
        let list = appointmentScheduled.filter((item) =>
            matchesInboxAdvancedFilters(item, inboxPatientFilters)
        );
        if (!globalSearchQuery.trim()) return list;
        return list.filter((item) =>
            matchesGlobalSearch(globalSearchQuery, [
                item.Title,
                item.PatientName,
                item.PatientSurname,
                item.Gender,
                item.Patient_GDID,
                item.AppReq_GDID,
                getCleanSummary(item.AppointmentSummary),
                item.ContactPhoneNumber,
                item.MobileNumber,
                item.ConfirmationScheduledOn,
                item.ScheduledOn,
                item.DoctorName,
                item.RefferedTo_NetworkName,
            ]),
        );
    }, [appointmentScheduled, globalSearchQuery, inboxPatientFilters]);

    // Declined tab uses AppointmentDeclined
    const filteredDeclinedAppointments = useMemo(() => {
        let list = appointmentDeclined.filter((item) =>
            matchesInboxAdvancedFilters(item, inboxPatientFilters)
        );
        if (!globalSearchQuery.trim()) return list;
        return list.filter((item) =>
            matchesGlobalSearch(globalSearchQuery, [
                item.Title,
                item.PatientName,
                item.PatientSurname,
                item.Gender,
                item.Patient_GDID,
                item.AppReq_GDID,
                getCleanSummary(item.AppointmentSummary),
                item.ConfirmationDetails,
                item.CancellationReason,
                item.ContactPhoneNumber,
                item.MobileNumber,
                item.DoctorName,
                item.RefferedTo_NetworkName,
            ]),
        );
    }, [appointmentDeclined, globalSearchQuery, inboxPatientFilters]);

    // Dynamic title based on active tab
    const tabTitle = activeTab === 'requested'
        ? 'Appointment Request'
        : activeTab === 'scheduled'
            ? 'Appointment Scheduled'
            : 'Appointment Declined';

    // Count for the badge
    const tabCount = activeTab === 'requested'
        ? filteredRequestedAppointments.length
        : activeTab === 'scheduled'
            ? filteredScheduledAppointments.length
            : filteredDeclinedAppointments.length;

    // Loading state for current tab
    const isLoading = loadingRequests;

    return (
        <MainLayout activeNavItem="inbox">
            <GradientHeader title="Inbox for" onNewAppointmentClick={handleNewAppointment} />

            <NewAppointmentSheet
                open={isNewAppointmentOpen}
                onOpenChange={setIsNewAppointmentOpen}
            />

            <div className="inbox-page-container">
                {/* Sub-header with title, tabs, date picker */}
                <div className="inbox-subheader">
                    <div className="inbox-subheader-left">
                        <span className="inbox-subheader-title">{tabTitle}</span>
                        <span className="inbox-count-badge">{tabCount}</span>
                    </div>

                    <div className="inbox-tab-pills">
                        <button
                            className={`inbox-tab-pill ${activeTab === 'requested' ? 'active' : ''}`}
                            onClick={() => setActiveTab('requested')}
                        >
                            Requested
                        </button>
                        <button
                            className={`inbox-tab-pill ${activeTab === 'scheduled' ? 'active' : ''}`}
                            onClick={() => setActiveTab('scheduled')}
                        >
                            Scheduled
                        </button>
                        <button
                            className={`inbox-tab-pill ${activeTab === 'declined' ? 'active' : ''}`}
                            onClick={() => setActiveTab('declined')}
                        >
                            Declined
                        </button>
                    </div>

                    <Popover open={datePickerOpen} onOpenChange={setDatePickerOpen}>
                        <PopoverTrigger asChild>
                            <button className="inbox-date-picker-btn">
                                <CalendarIcon />
                                <span>{displayDateSelected}</span>
                                {selectedDate ? (
                                    <span
                                        role="button"
                                        aria-label="Clear date"
                                        className="p-0.5 rounded hover:bg-muted text-muted-foreground hover:text-foreground inline-flex items-center justify-center"
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            setSelectedDate(null);
                                        }}
                                    >
                                        <X style={{ width: 13, height: 13 }} />
                                    </span>
                                ) : null}
                                <ChevronDown style={{ width: 14, height: 14, color: '#94a3b8' }} />
                            </button>
                        </PopoverTrigger>
                        <PopoverContent align="end" className="w-auto p-0" sideOffset={8}>
                            <Calendar
                                mode="single"
                                month={topDatePickerMonth}
                                onMonthChange={setTopDatePickerMonth}
                                selected={selectedDate || undefined}
                                onSelect={(date) => {
                                    if (date) {
                                        setSelectedDate(date);
                                        setTopDatePickerMonth(date);
                                        setDatePickerOpen(false);
                                    }
                                }}
                                className="rounded-md"
                                classNames={{
                                    day_selected:
                                        '!bg-primary !text-primary-foreground hover:!bg-primary hover:!text-primary-foreground focus:!bg-primary focus:!text-primary-foreground font-semibold',
                                }}
                            />
                            <div className="flex items-center justify-between border-t border-border px-3 py-2 bg-muted/20">
                                <button
                                    type="button"
                                    className="text-xs font-semibold text-rose-500 hover:text-rose-600 cursor-pointer transition-colors px-2 py-1 rounded hover:bg-rose-50"
                                    onClick={() => {
                                        setSelectedDate(null);
                                        setDatePickerOpen(false);
                                    }}
                                >
                                    Clear
                                </button>
                                <button
                                    type="button"
                                    className="text-xs font-medium text-primary hover:underline cursor-pointer px-2 py-1 rounded hover:bg-primary/10 transition-colors"
                                    onClick={() => {
                                        const today = new Date();
                                        setSelectedDate(today);
                                        setTopDatePickerMonth(today);
                                        setDatePickerOpen(false);
                                    }}
                                >
                                    Today
                                </button>
                            </div>
                        </PopoverContent>
                    </Popover>
                </div>

                {/* Date subheader */}
                {selectedDate && (
                    <div className="inbox-date-subheader">
                        <span className="inbox-date-subheader-text">
                            {displayDateSelected}
                        </span>
                    </div>
                )}

                {/* Tab content */}
                <div className="inbox-tab-content">
                    {isLoading ? (
                        <div className="w-full flex justify-center py-12">
                            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[#3b6df0]"></div>
                        </div>
                    ) : activeTab === 'requested' ? (
                        /* ========== REQUESTED TAB ========== */
                        filteredRequestedAppointments.length > 0 ? (
                            filteredRequestedAppointments.map((req, index) => {
                                const rowId = getReqId(req, index);
                                const isExpanded = expandedId === rowId;
                                const currentForm = getFormData(rowId, req);
                                const mobileNumber = req.ContactPhoneNumber || req.MobileNumber || '';
                                const requestedOn = req.RequestedOn || req.CreatedDate || '';
                                const cleanSummary = getCleanSummary(req.AppointmentSummary);
                                const preferredDoctor = getPreferredDoctorForReq(req, index);
                                const isRescheduleRequested = req.ConfirmationStatus === 'Reschedule requested';
                                const isReschedule =
                                    isRescheduleRequested ||
                                    req.RescheduleFLag === 'True' ||
                                    req.RescheduleFlag === 'True';
                                const fallbackDate = isReschedule
                                    ? (req.ReAppointmentDate || req.ConfirmationScheduledOn || req.ScheduledOn)
                                    : (req.ConfirmationScheduledOn || req.ScheduledOn || req.ReAppointmentDate);
                                const scheduledDate = formatScheduledDateDisplay(
                                    isRescheduleRequested
                                        ? (req.ReAppointmentDate || currentForm.date || fallbackDate)
                                        : (currentForm.date || fallbackDate),
                                );

                                return (
                                    <div key={rowId} className={`inbox-card ${isExpanded ? 'expanded' : ''}`}>
                                        <div className="inbox-card-inner">
                                            {/* Header with patient name + chevron */}
                                            <div
                                                className="inbox-card-header"
                                                onClick={() => toggleContent(rowId)}
                                            >
                                                <div className="inbox-card-header-left">
                                                    <span className="inbox-patient-name">
                                                        {req.Title} {req.PatientName} {req.PatientSurname}
                                                    </span>
                                                    <div className="inbox-patient-meta">
                                                        {formatPatientAgeFromRecord(req)} | {req.Gender}
                                                    </div>
                                                </div>
                                            </div>

                                            {/* Collapsed preview */}
                                            {!isExpanded && (
                                                <div className="inbox-card-preview">
                                                    <div className="inbox-card-info-row">
                                                        {mobileNumber && (
                                                            <div className="inbox-card-info-item">
                                                                <span className="inbox-card-info-label">Mobile Number</span>
                                                                <span className="inbox-card-info-value">{mobileNumber}</span>
                                                            </div>
                                                        )}
                                                        {requestedOn && (
                                                            <div className="inbox-card-info-item">
                                                                <span className="inbox-card-info-label">Appointment Date</span>
                                                                <span className="inbox-card-info-value">{formatDate(requestedOn)}</span>
                                                            </div>
                                                        )}
                                                        {scheduledDate && (
                                                            <div className="inbox-card-info-item">
                                                                <span className="inbox-card-info-label">
                                                                    {isRescheduleRequested ? 'Rescheduled Date' : 'Scheduled Date'}
                                                                </span>
                                                                <span className="inbox-card-info-value">{scheduledDate}</span>
                                                            </div>
                                                        )}
                                                        {preferredDoctor && (
                                                            <div className="inbox-card-info-item">
                                                                <span className="inbox-card-info-label">Preferred Doctor</span>
                                                                <span className="inbox-card-info-value">{preferredDoctor}</span>
                                                            </div>
                                                        )}
                                                        {(req.ConfirmationStatus === 'True' || req.ConfirmationStatus === 'Reschedule requested') && (
                                                            <div className="inbox-card-info-item">
                                                                <span className="inbox-card-info-label">Status</span>
                                                                <div className="inbox-status-tag inbox-status-warning">
                                                                    <i className="inbox-status-dot inbox-status-dot-warning"></i>
                                                                    <span>
                                                                        {req.ConfirmationStatus === 'True'
                                                                            ? 'Awaiting confirmation'
                                                                            : 'Reschedule requested'}
                                                                    </span>
                                                                </div>
                                                            </div>
                                                        )}
                                                    </div>
                                                    {cleanSummary ? (
                                                        <div className="inbox-card-preview-summary">
                                                            <span className="inbox-card-info-label">Appointment Summary</span>
                                                            <span className="inbox-card-preview-summary-text">
                                                                {cleanSummary}
                                                            </span>
                                                        </div>
                                                    ) : null}
                                                </div>
                                            )}

                                            {/* Info row + expanded body */}
                                            {isExpanded && (
                                                <>
                                                    <div className="inbox-card-info-row inbox-card-info-panel">
                                                        {mobileNumber && (
                                                            <div className="inbox-card-info-item">
                                                                <span className="inbox-card-info-label">Mobile Number</span>
                                                                <span className="inbox-card-info-value">{mobileNumber}</span>
                                                            </div>
                                                        )}
                                                        {requestedOn && (
                                                            <div className="inbox-card-info-item">
                                                                <span className="inbox-card-info-label">Appointment Date</span>
                                                                <span className="inbox-card-info-value">{formatDate(requestedOn)}</span>
                                                            </div>
                                                        )}
                                                        {scheduledDate && (
                                                            <div className="inbox-card-info-item">
                                                                <span className="inbox-card-info-label">
                                                                    {isRescheduleRequested ? 'Rescheduled Date' : 'Scheduled Date'}
                                                                </span>
                                                                <span className="inbox-card-info-value">{scheduledDate}</span>
                                                            </div>
                                                        )}
                                                        {preferredDoctor && (
                                                            <div className="inbox-card-info-item">
                                                                <span className="inbox-card-info-label">Preferred Doctor</span>
                                                                <span className="inbox-card-info-value">{preferredDoctor}</span>
                                                            </div>
                                                        )}
                                                        {req.ConfirmationStatus === 'True' && (
                                                            <div className="inbox-card-info-item">
                                                                <span className="inbox-card-info-label">Status</span>
                                                                <div className="inbox-status-tag inbox-status-warning">
                                                                    <i className="inbox-status-dot inbox-status-dot-warning"></i>
                                                                    <span>Awaiting confirmation</span>
                                                                </div>
                                                            </div>
                                                        )}
                                                        {req.ConfirmationStatus === 'Reschedule requested' && (
                                                            <div className="inbox-card-info-item">
                                                                <span className="inbox-card-info-label">Status</span>
                                                                <div className="inbox-status-tag inbox-status-warning">
                                                                    <i className="inbox-status-dot inbox-status-dot-warning"></i>
                                                                    <span>Reschedule requested</span>
                                                                </div>
                                                            </div>
                                                        )}
                                                    </div>

                                                    {/* Expanded body */}
                                                    <div className="inbox-card-body">
                                                        {cleanSummary ? (
                                                            <div className="inbox-card-summary">
                                                                <span className="inbox-label">Appointment Summary</span>
                                                                <span className="inbox-value" dangerouslySetInnerHTML={{ __html: req.AppointmentSummary || '' }}></span>
                                                            </div>
                                                        ) : null}

                                                        {/* Schedule Appointment form */}
                                                        <div className="inbox-schedule-section">
                                                            <div className="inbox-schedule-title">Schedule Appointment</div>

                                                            <div className="inbox-form-group">
                                                                <label className="inbox-form-label">Select Doctor <span className="inbox-required">*</span></label>
                                                                <select
                                                                    className="inbox-form-control"
                                                                    value={getSelectedDoctorForReq(req, index, networks, selectedNetworkByRow)}
                                                                    onChange={(e) => updateSelectedDoctor(req, index, e.target.value)}
                                                                    disabled={networksLoading}
                                                                >
                                                                    {networksLoading && (
                                                                        <option value="">Loading doctors...</option>
                                                                    )}
                                                                    {!networksLoading && networks.length === 0 && (
                                                                        <option value="">No doctors found</option>
                                                                    )}
                                                                    {!networksLoading &&
                                                                        networks.map((n, i) => (
                                                                            <option
                                                                                key={`${n.Network_GDID}-${i}`}
                                                                                value={String(n.Network_GDID)}
                                                                            >
                                                                                {formatNetworkDoctorLabel(n)}
                                                                            </option>
                                                                        ))}
                                                                </select>
                                                            </div>

                                                            <div className="inbox-form-group">
                                                                <label className="inbox-form-label">
                                                                    Schedule <span className="inbox-required">*</span>
                                                                </label>
                                                                <ScheduleDateTimePicker
                                                                    className="inbox-form-control"
                                                                    value={currentForm.date ?? ''}
                                                                    onChange={(v) => updateFormData(rowId, 'date', v)}
                                                                    placeholder="e.g. 18 Sept 2026 10:00 AM"
                                                                />
                                                            </div>

                                                            <div className="inbox-form-group">
                                                                <label className="inbox-form-label">
                                                                    Remarks <span className="inbox-required">*</span>
                                                                </label>
                                                                <textarea
                                                                    className="inbox-form-control inbox-textarea"
                                                                    rows={3}
                                                                    value={currentForm.clinicalInfo}
                                                                    onChange={(e) => updateFormData(rowId, 'clinicalInfo', e.target.value)}
                                                                    placeholder="Enter clinical notes..."
                                                                ></textarea>
                                                            </div>

                                                            <div className="inbox-actions">
                                                                <div className="inbox-actions-left">
                                                                    <button
                                                                        type="button"
                                                                        className="inbox-btn inbox-btn-primary"
                                                                        disabled={
                                                                            networksLoading ||
                                                                            confirmScheduleSubmittingRowId === rowId ||
                                                                            askConfirmationSubmittingRowId === rowId
                                                                        }
                                                                        onClick={() => void handleConfirmSchedule(req, index)}
                                                                    >
                                                                        {confirmScheduleSubmittingRowId === rowId ? 'Scheduling…' : 'Schedule'}
                                                                    </button>
                                                                    {req.ConfirmationStatus !== 'True' && (
                                                                        <button
                                                                            type="button"
                                                                            className="inbox-btn inbox-btn-whatsapp"
                                                                            disabled={
                                                                                networksLoading ||
                                                                                confirmScheduleSubmittingRowId === rowId ||
                                                                                askConfirmationSubmittingRowId === rowId
                                                                            }
                                                                            onClick={() => void handleAskForConfirmation(req, index)}
                                                                        >
                                                                            <img src={`${import.meta.env.BASE_URL}images/whatsapp-green.svg`} width="20" alt="WhatsApp" />
                                                                            {askConfirmationSubmittingRowId === rowId ? 'Sending…' : 'Ask Confirmation'}
                                                                        </button>
                                                                    )}
                                                                </div>
                                                                <button
                                                                    type="button"
                                                                    className="inbox-btn-declined"
                                                                    disabled={declineSubmittingRowId === rowId}
                                                                    onClick={() => void handleDecline(req, index)}
                                                                >
                                                                    {declineSubmittingRowId === rowId ? 'Declining…' : 'Declined'}
                                                                </button>
                                                            </div>

                                                            {/* Confirmation Status */}
                                                            {req.ConfirmationStatus === 'True' && (
                                                                <div className="inbox-status-panel">
                                                                    <div className="inbox-status-panel-header">
                                                                        <svg className="inbox-status-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                                                            <path d="M20 6L9 17l-5-5" strokeLinecap="round" strokeLinejoin="round" />
                                                                        </svg>
                                                                        <span className="inbox-status-panel-title">Requested Confirmation</span>
                                                                    </div>
                                                                    <div className="inbox-status-panel-body">
                                                                        A WhatsApp message to confirm the date and time, which is
                                                                        <span className="inbox-status-highlight"> {formatDate(req.ConfirmationScheduledOn)}</span>,
                                                                        was sent to {req.Title} {req.PatientName} {req.PatientSurname}
                                                                        {req.ConfirmationSentOn && (
                                                                            <> on <span className="inbox-status-highlight">{formatDate(req.ConfirmationSentOn)}</span></>
                                                                        )}
                                                                    </div>
                                                                    <button
                                                                        type="button"
                                                                        className="inbox-notify-again-btn"
                                                                        disabled={
                                                                            networksLoading ||
                                                                            confirmScheduleSubmittingRowId === rowId ||
                                                                            askConfirmationSubmittingRowId === rowId
                                                                        }
                                                                        onClick={() => void handleAskForConfirmation(req, index)}
                                                                    >
                                                                        <svg className="inbox-bell-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                                                            <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" strokeLinecap="round" strokeLinejoin="round" />
                                                                            <path d="M13.73 21a2 2 0 0 1-3.46 0" strokeLinecap="round" strokeLinejoin="round" />
                                                                        </svg>
                                                                        {askConfirmationSubmittingRowId === rowId ? 'Sending…' : 'Notify Again'}
                                                                    </button>
                                                                </div>
                                                            )}

                                                            {/* Reschedule Status */}
                                                            {req.RescheduleFLag === 'True' && (
                                                                <div className="inbox-status-panel">
                                                                    <div className="inbox-status-panel-header">
                                                                        <svg className="inbox-status-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                                                            <circle cx="12" cy="12" r="10" />
                                                                            <polyline points="12 6 12 12 16 14" />
                                                                        </svg>
                                                                        <span className="inbox-status-panel-title">Date change requested:</span>
                                                                    </div>
                                                                    <div className="inbox-status-panel-body">
                                                                        Patient has requested to reschedule from
                                                                        <span className="inbox-status-highlight"> {formatDate(req.ConfirmationScheduledOn)}</span> to
                                                                        <span className="inbox-status-highlight"> {formatDate(req.ReAppointmentDate)}</span>
                                                                    </div>
                                                                </div>
                                                            )}
                                                        </div>
                                                    </div>
                                                </>
                                            )}
                                            {/* Bottom expand/collapse toggle */}
                                            <div
                                                className="inbox-card-bottom-toggle"
                                                onClick={() => toggleContent(rowId)}
                                                title={isExpanded ? 'Collapse' : 'Expand'}
                                            >
                                                <div className={`inbox-card-chevron ${isExpanded ? 'expanded' : ''}`}>
                                                    <ChevronDown style={{ width: 18, height: 18 }} />
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                );
                            })
                        ) : appointmentRequests.length > 0 ? (
                            <div className="inbox-empty-card">
                                <div className="inbox-empty-inner">
                                    <span className="inbox-empty-title">No matches</span>
                                    <span className="inbox-empty-subtitle">
                                        Nothing in appointment requests matches &ldquo;{globalSearchQuery.trim()}&rdquo;.
                                    </span>
                                </div>
                            </div>
                        ) : (
                            <div className="inbox-empty-card">
                                <div className="inbox-empty-inner">
                                    <span className="inbox-empty-title">You&rsquo;re up to date!</span>
                                    <span className="inbox-empty-subtitle">No referral appointments at this time.</span>
                                </div>
                            </div>
                        )
                    ) : activeTab === 'scheduled' ? (
                        /* ========== SCHEDULED TAB (AppointmentDeclined) ========== */
                        filteredScheduledAppointments.length > 0 ? (
                            <div className="inbox-compact-cards-wrapper">
                                {filteredScheduledAppointments.map((patient, index) => {
                                    const timeVal = patient.ConfirmationScheduledOn || patient.ScheduledOn || patient.RefferedOn || patient.CreatedDate || '';
                                    const dateTime = timeVal ? formatDate(timeVal) : '';
                                    const ageDisplay = formatPatientAgeFromRecord(patient);
                                    const phone = patient.ContactPhoneNumber || patient.MobileNumber || '';
                                    const cleanSummary = getCleanSummary(patient.AppointmentSummary);
                                    const scheduledDoctor = (patient.RefferedTo_NetworkName || '').trim();
                                    const scheduledRemark = (patient.ConfirmationDetails || '').trim();

                                    return (
                                        <div key={getReqId(patient, index)} className="inbox-compact-card">
                                            <div className="inbox-compact-card-header">
                                                <div className="inbox-compact-card-main">
                                                    <div className="inbox-compact-card-left">
                                                        <span className="inbox-compact-name">
                                                            {patient.Title} {patient.PatientName} {patient.PatientSurname}
                                                        </span>
                                                        <span className="inbox-compact-meta">
                                                            {ageDisplay} | {patient.Gender}{phone ? ` \u00B7 ${phone}` : ''}
                                                        </span>
                                                    </div>
                                                    {scheduledDoctor ? (
                                                        <div className="inbox-compact-scheduled-doctor">
                                                            <span className="inbox-compact-name">{scheduledDoctor}</span>
                                                            <span className="inbox-compact-meta">Scheduled Doctor</span>
                                                        </div>
                                                    ) : null}
                                                </div>
                                                <div className="inbox-compact-card-right">
                                                    {dateTime && <span className="inbox-compact-time">{dateTime}</span>}
                                                    <span className="inbox-badge-scheduled">Scheduled</span>
                                                </div>
                                            </div>
                                            {scheduledRemark ? (
                                                <ExpandableText label="Remark">{scheduledRemark}</ExpandableText>
                                            ) : null}
                                            {cleanSummary ? (
                                                <ExpandableText label="Appointment Summary" html={patient.AppointmentSummary || ''} />
                                            ) : null}
                                        </div>
                                    );
                                })}
                            </div>
                        ) : appointmentScheduled.length > 0 ? (
                            <div className="inbox-empty-card">
                                <div className="inbox-empty-inner">
                                    <span className="inbox-empty-title">No matches</span>
                                    <span className="inbox-empty-subtitle">
                                        Nothing scheduled matches &ldquo;{globalSearchQuery.trim()}&rdquo;.
                                    </span>
                                </div>
                            </div>
                        ) : (
                            <div className="inbox-empty-card">
                                <div className="inbox-empty-inner">
                                    <span className="inbox-empty-title">No scheduled appointments</span>
                                    <span className="inbox-empty-subtitle">
                                        No appointments have been scheduled.
                                    </span>
                                </div>
                            </div>
                        )
                    ) : (
                        /* ========== DECLINED TAB (AppointmentDeclined) ========== */
                        filteredDeclinedAppointments.length > 0 ? (
                            <div className="inbox-compact-cards-wrapper">
                                {filteredDeclinedAppointments.map((req, index) => {
                                    const timeVal = req.ConfirmationScheduledOn || req.ReAppointmentDate || req.ScheduledOn || req.RefferedOn || req.CreatedDate || '';
                                    const dateTime = timeVal ? formatDate(timeVal) : '';
                                    const declinedOnVal = req.ConfirmationSentOn || '';
                                    const declinedOnDateTime = declinedOnVal ? formatDate(declinedOnVal) : '';
                                    const ageDisplay = formatPatientAgeFromRecord(req);
                                    const phone = req.ContactPhoneNumber || req.MobileNumber || '';
                                    const cleanSummary = getCleanSummary(req.AppointmentSummary);
                                    const remarks = req.ConfirmationDetails || req.CancellationReason || cleanSummary || '';

                                    return (
                                        <div key={getReqId(req, index)} className="inbox-compact-card">
                                            <div className="inbox-compact-card-header">
                                                <div className="inbox-compact-card-left">
                                                    <span className="inbox-compact-name">
                                                        {req.Title} {req.PatientName} {req.PatientSurname}
                                                    </span>
                                                    <span className="inbox-compact-meta">
                                                        {ageDisplay} | {req.Gender}{phone ? ` \u00B7 ${phone}` : ''}
                                                    </span>
                                                </div>
                                                <div className="inbox-compact-card-right">
                                                    {dateTime && <span className="inbox-compact-time"><span style={{ fontSize: '11px', color: '#94a3b8', marginRight: '4px', fontWeight: 600 }}>Scheduled Date:</span>{dateTime}</span>}
                                                    {declinedOnDateTime && <span className="inbox-compact-time"><span style={{ fontSize: '11px', color: '#94a3b8', marginRight: '4px', fontWeight: 600 }}>Declined on:</span>{declinedOnDateTime}</span>}
                                                    <span className="inbox-badge-declined">Declined</span>
                                                </div>
                                            </div>
                                            {remarks ? (
                                                <ExpandableText label="Remarks">{remarks}</ExpandableText>
                                            ) : null}
                                        </div>
                                    );
                                })}
                            </div>
                        ) : appointmentDeclined.length > 0 ? (
                            <div className="inbox-empty-card">
                                <div className="inbox-empty-inner">
                                    <span className="inbox-empty-title">No matches</span>
                                    <span className="inbox-empty-subtitle">
                                        Nothing in declined appointments matches &ldquo;{globalSearchQuery.trim()}&rdquo;.
                                    </span>
                                </div>
                            </div>
                        ) : (
                            <div className="inbox-empty-card">
                                <div className="inbox-empty-inner">
                                    <span className="inbox-empty-title">No declined appointments</span>
                                    <span className="inbox-empty-subtitle">
                                        No appointments have been declined.
                                    </span>
                                </div>
                            </div>
                        )
                    )}
                </div>
            </div>
        </MainLayout>
    );
};

export default Inbox;
