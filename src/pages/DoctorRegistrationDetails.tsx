import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { DoctorRegistrationFormDialog } from '@/components/doctor/DoctorRegistrationFormDialog';
import { DoctorRegistrationViewDialog } from '@/components/doctor/DoctorRegistrationViewDialog';
import MainLayout from '@/components/layout/MainLayout';
import SearchInput from '@/components/table/SearchInput';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import {
    DOCTOR_REGISTRATION_FETCH_ACTION,
    DOCTOR_REGISTRATION_GENERATE_MOU_ACTION,
    DOCTOR_REGISTRATION_WORKFLOW_ID,
    GLOBAL_SEARCH_WORKFLOW_ID,
    GLOBAL_SEARCH_DOCTOR_ACTION,
} from '@/config';
import GradientHeader from '@/components/header/GradientHeader';
import NewAppointmentSheet from '@/components/appointments/NewAppointmentSheet';
import { postToWorkflow, cleanParsedArray } from '@/lib/api';
import { applyPaymentWorkflowBillResponseToWindow } from '@/lib/paymentWorkflow';
import { useGlobalSearch } from '@/context/GlobalSearchContext';
import { extractGlobalSearchRawRows, matchesGlobalSearch } from '@/lib/globalSearchFilter';
import { attachPatientNameSearchPayload } from '@/lib/patientDisplay';
import HighlightText from '@/components/ui/HighlightText';
import { cn } from '@/lib/utils';

export type DoctorRegistrationRow = {
    rowKey: string;
    id: number;
    name: string;
    medRegNo: string;
    specialization: string;
    userType: string;
    address: string;
    status: string;
    email?: string;
};

type DoctorsApiItem = {
    rowID?: string;
    RegistrationID?: number;
    FullName?: string;
    DoctorName?: string;
    Name?: string;
    MedicalRegNumber?: string;
    MedRegNo?: string;
    MedicalRegistrationNumber?: string;
    Department?: string;
    Specialization?: string;
    UserType?: string;
    Role?: string;
    AddressLine1?: string;
    AddressLine2?: string;
    City?: string;
    State?: string;
    Country?: string;
    PinCode?: string;
    Address?: string;
    Status?: string;
    MOUStatus?: string;
    Email?: string;
    // Alternate fields:
    NetworkRegistrationID?: number;
    NetworkName?: string;
    NetworkSurname?: string;
    NetworkEmail?: string;
    NetworkPhoneNumber?: string;
    [key: string]: any;
};

function parseDoctorsFromWorkflowResponse(data: unknown): DoctorsApiItem[] {
    if (!Array.isArray(data) || !data[0]) return [];
    const first = data[0] as { Doctors?: string };
    const raw = first.Doctors;
    if (typeof raw !== 'string' || !raw.trim()) return [];
    try {
        const parsed = cleanParsedArray(JSON.parse(raw));
        return Array.isArray(parsed) ? (parsed as DoctorsApiItem[]) : [];
    } catch {
        return [];
    }
}

function mapApiItemToRow(item: DoctorsApiItem, index: number): DoctorRegistrationRow {
    const rawId = item.RegistrationID ?? item.NetworkRegistrationID ?? item.Doctor_GDID ?? item.GDID;
    const numId = typeof rawId === 'number' ? rawId : (typeof rawId === 'string' && !isNaN(Number(rawId)) ? Number(rawId) : index);
    const rowKey = item.rowID?.trim() || (item.RegistrationID ? `reg-${item.RegistrationID}` : (item.NetworkRegistrationID ? `net-${item.NetworkRegistrationID}` : `reg-${index}`));
    const spec = item.Specialization?.trim() || item.Department?.trim() || item.specialization?.trim() || '';
    const addressParts = [
        item.AddressLine1,
        item.AddressLine2,
        item.City,
        item.State,
        item.Country,
        item.PinCode,
    ]
        .map((p) => (typeof p === 'string' ? p.trim() : ''))
        .filter(Boolean);
    const combinedAddress = addressParts.length > 0 ? addressParts.join(', ') : (item.Address?.trim() || item.address?.trim() || '');
    const fallbackName = [item.Title, item.FirstName, item.Surname, item.NetworkName, item.NetworkSurname]
        .map((v) => (typeof v === 'string' ? v.trim() : ''))
        .filter(Boolean)
        .join(' ');
    return {
        rowKey,
        id: Number.isFinite(numId) ? numId : index,
        name: item.FullName?.trim() || item.DoctorName?.trim() || item.Name?.trim() || fallbackName || '—',
        medRegNo: item.MedicalRegNumber?.trim() || item.MedRegNo?.trim() || item.MedicalRegistrationNumber?.trim() || item.medicalRegNumber?.trim() || '',
        specialization: spec || '',
        userType: item.UserType?.trim() || item.Role?.trim() || item.userType?.trim() || '—',
        address: combinedAddress || '—',
        status: item.Status?.trim() || item.MOUStatus?.trim() || item.status?.trim() || '—',
        email: item.Email?.trim() || item.NetworkEmail?.trim() || item.ContactEmailID?.trim() || item.email?.trim() || '',
    };
}

const SEARCH_DEBOUNCE_MS = 500;

const MOU_PREVIEW_LOADING_HTML = `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width, initial-scale=1.0"/><title>Loading MOU…</title><style>body{margin:0;display:flex;align-items:center;justify-content:center;height:100vh;font-family:Arial,Helvetica,sans-serif;background:#fff;color:#0f172a}.wrap{text-align:center}.spinner{width:32px;height:32px;border:3px solid #cbd5e1;border-top-color:#0ea5e9;border-radius:50%;animation:spin 1s linear infinite;margin:0 auto 12px}@keyframes spin{to{transform:rotate(360deg)}}.desc{color:#334155;font-size:14px}</style></head><body><div class="wrap"><div class="spinner"></div><div class="desc">Preparing MOU…</div></div></body></html>`;

const DoctorRegistrationDetails = () => {
    const navigate = useNavigate();
    const { query: globalSearchQuery } = useGlobalSearch();
    const { toast } = useToast();
    const [searchQuery, setSearchQuery] = useState('');
    const [debouncedSearch, setDebouncedSearch] = useState('');
    const [rows, setRows] = useState<DoctorRegistrationRow[]>([]);
    const [isLoading, setIsLoading] = useState(false);
    const [registrationFormOpen, setRegistrationFormOpen] = useState(false);
    const [editDoctorRowId, setEditDoctorRowId] = useState<string | null>(null);
    const [mouLoadingRowKey, setMouLoadingRowKey] = useState<string | null>(null);
    const [viewOpen, setViewOpen] = useState(false);
    const [viewRowId, setViewRowId] = useState<string | null>(null);
    const [viewRegistrationId, setViewRegistrationId] = useState<number | null>(null);
    const [viewPhone, setViewPhone] = useState<string | null>(null);
    const [viewEmail, setViewEmail] = useState<string | null>(null);
    const [isNewAppointmentOpen, setIsNewAppointmentOpen] = useState(false);

    // Global search workflow state
    const [globalSearchResults, setGlobalSearchResults] = useState<DoctorRegistrationRow[] | null>(null);
    const [isGlobalSearching, setIsGlobalSearching] = useState(false);
    const globalSearchAbortRef = useRef<AbortController | null>(null);
    const globalSearchGenerationRef = useRef(0);

    const handleOpenNewAppointment = () => {
        setIsNewAppointmentOpen(true);
    };

    const isMountedRef = useRef(true);
    const abortControllerRef = useRef<AbortController | null>(null);

    useEffect(() => {
        const t = setTimeout(() => setDebouncedSearch(searchQuery), SEARCH_DEBOUNCE_MS);
        return () => clearTimeout(t);
    }, [searchQuery]);

    useEffect(() => {
        isMountedRef.current = true;
        return () => {
            isMountedRef.current = false;
            if (abortControllerRef.current) {
                abortControllerRef.current.abort();
            }
        };
    }, []);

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
                const searchPayload: Record<string, unknown> = {
                    action: GLOBAL_SEARCH_DOCTOR_ACTION,
                    searchParams: query,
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
                        console.error('Doctor global search workflow error:', error);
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
                const mapped = parsed.map((item: any, i: number) => mapApiItemToRow(item, i));

                // Deduplicate records by rowKey / id
                const seenKeys = new Set<string>();
                const uniqueMapped = mapped.filter((item) => {
                    const key = item.rowKey || String(item.id);
                    if (seenKeys.has(key)) return false;
                    seenKeys.add(key);
                    return true;
                });

                // Filter by search query in case workflow returns broad/unfiltered data
                const filtered = uniqueMapped.filter((item) =>
                    matchesGlobalSearch(query, [
                        item.name,
                        String(item.id),
                        item.medRegNo,
                        item.specialization,
                        item.userType,
                        item.address,
                        item.status,
                        item.email || '',
                    ]),
                );

                if (generation === globalSearchGenerationRef.current) {
                    setGlobalSearchResults(filtered);
                }
            } catch (err: any) {
                if (err.name === 'AbortError') return;
                console.error('Doctor global search error:', err);
                if (generation === globalSearchGenerationRef.current) {
                    setGlobalSearchResults([]);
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
    }, [globalSearchQuery]);

    const fetchDoctors = useCallback(async (searchParam: string) => {
        if (!isMountedRef.current) return;
        if (abortControllerRef.current) {
            abortControllerRef.current.abort();
        }
        const controller = new AbortController();
        abortControllerRef.current = controller;

        setIsLoading(true);
        try {
            const payload = {
                action: DOCTOR_REGISTRATION_FETCH_ACTION,
                searchParam,
            };

            const { data, error } = await postToWorkflow<unknown[]>(
                DOCTOR_REGISTRATION_WORKFLOW_ID,
                payload,
                controller.signal,
            );

            if (!isMountedRef.current) return;

            if (error) {
                if (error !== 'Request cancelled') {
                    toast({
                        title: 'Error',
                        description: error,
                        variant: 'destructive',
                    });
                }
                return;
            }

            const parsed = parseDoctorsFromWorkflowResponse(data);
            const mapped = parsed.map(mapApiItemToRow);
            setRows(mapped);
        } finally {
            if (isMountedRef.current) {
                setIsLoading(false);
            }
        }
    }, [toast]);

    useEffect(() => {
        void fetchDoctors(debouncedSearch.trim());
    }, [debouncedSearch, fetchDoctors]);

    const handleGenerateMou = useCallback(
        async (row: DoctorRegistrationRow) => {
            const rowID = row.rowKey.trim();
            if (!rowID) {
                toast({
                    title: 'Cannot generate MOU',
                    description: 'This row has no row ID. Try refreshing the list.',
                    variant: 'destructive',
                });
                return;
            }

            const previewWindow = window.open('', '_blank');
            if (!previewWindow) {
                toast({
                    title: 'Popup blocked',
                    description: 'Allow popups for this site to preview the MOU.',
                    variant: 'destructive',
                });
                return;
            }
            previewWindow.document.open();
            previewWindow.document.write(MOU_PREVIEW_LOADING_HTML);
            previewWindow.document.close();

            setMouLoadingRowKey(row.rowKey);
            const escapeHtmlLite = (s: string) =>
                s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

            try {
                const { data, error } = await postToWorkflow<unknown>(
                    DOCTOR_REGISTRATION_WORKFLOW_ID,
                    {
                        action: DOCTOR_REGISTRATION_GENERATE_MOU_ACTION,
                        rowID,
                    },
                );

                if (!isMountedRef.current) return;

                if (error) {
                    throw new Error(typeof error === 'string' ? error : 'MOU request failed');
                }

                const kind = applyPaymentWorkflowBillResponseToWindow(data, previewWindow);
                if (kind === 'empty' || kind === 'unsupported') {
                    try {
                        if (!previewWindow.closed) previewWindow.close();
                    } catch {
                        /* ignore */
                    }
                    throw new Error('No printable MOU content returned from server');
                }

                toast({
                    title: 'MOU opened',
                    description:
                        kind === 'pdf' ? 'PDF opened in a new tab.' : 'Document opened in a new tab.',
                });
            } catch (e: unknown) {
                console.error('generateMOU error:', e);
                const msg = e instanceof Error ? e.message : 'Failed to generate MOU.';
                toast({
                    title: 'MOU failed',
                    description: msg,
                    variant: 'destructive',
                });
                try {
                    if (previewWindow && !previewWindow.closed) {
                        const errorHtml = `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width, initial-scale=1.0"/><title>MOU Error</title><style>body{margin:0;display:flex;align-items:center;justify-content:center;height:100vh;font-family:Arial,Helvetica,sans-serif;background:#fff;color:#991b1b}.wrap{text-align:center;max-width:560px;padding:16px}.btn{appearance:none;border:1px solid #cbd5e1;background:#fff;color:#0f172a;padding:8px 12px;border-radius:6px;cursor:pointer;font-size:14px;margin-top:12px}.btn:hover{background:#f1f5f9}</style></head><body><div class="wrap"><h2 style="margin:0 0 8px">Failed to load MOU</h2><p>${escapeHtmlLite(msg)}</p><button class="btn" onclick="window.close()">Close</button></div></body></html>`;
                        previewWindow.document.open();
                        previewWindow.document.write(errorHtml);
                        previewWindow.document.close();
                    }
                } catch {
                    /* ignore */
                }
            } finally {
                if (isMountedRef.current) {
                    setMouLoadingRowKey(null);
                }
            }
        },
        [toast],
    );

    const isGlobalSearchActive = Boolean(globalSearchQuery.trim());

    const searchHighlight = useMemo(() => {
        if (isGlobalSearchActive) return globalSearchQuery.trim();
        if (debouncedSearch.trim()) return debouncedSearch.trim();
        return '';
    }, [isGlobalSearchActive, globalSearchQuery, debouncedSearch]);

    const displayRows = useMemo(() => {
        if (isGlobalSearchActive) {
            return globalSearchResults ?? [];
        }
        return rows;
    }, [isGlobalSearchActive, globalSearchResults, rows]);

    return (
        <MainLayout activeNavItem="networks" showTopSearch>
            <GradientHeader
                title="Networks for"
                onNewAppointmentClick={handleOpenNewAppointment}
            />
            <NewAppointmentSheet open={isNewAppointmentOpen} onOpenChange={setIsNewAppointmentOpen} />

            <DoctorRegistrationFormDialog
                open={registrationFormOpen}
                onOpenChange={(open) => {
                    setRegistrationFormOpen(open);
                    if (!open) setEditDoctorRowId(null);
                }}
                editRowId={editDoctorRowId}
                docMail={
                    editDoctorRowId
                        ? displayRows.find((r) => r.rowKey === editDoctorRowId)?.email ?? null
                        : null
                }
                onSaved={() => void fetchDoctors(debouncedSearch.trim())}
            />
            <DoctorRegistrationViewDialog
                open={viewOpen}
                onOpenChange={(open) => {
                    setViewOpen(open);
                    if (!open) {
                        setViewRowId(null);
                        setViewRegistrationId(null);
                        setViewPhone(null);
                        setViewEmail(null);
                    }
                }}
                rowId={viewRowId}
                registrationId={viewRegistrationId}
                docPhone={viewPhone}
                docEmail={viewEmail}
            />
            <div className="p-6 h-full flex flex-col overflow-hidden bg-muted/40">
                <div className="flex flex-1 flex-col overflow-hidden min-h-0">
                    <div className="bg-card rounded-lg border border-border shadow-sm flex flex-col overflow-hidden">
                        {/* Tabs and Search */}
                        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-b border-border">
                            <div className="flex items-center gap-6">
                                <button
                                    type="button"
                                    onClick={() => navigate('/networks')}
                                    className="pb-1 text-base font-semibold text-muted-foreground transition-colors hover:text-foreground"
                                >
                                    Networks List
                                </button>
                                <span className="border-b-2 border-coral pb-1 text-base font-semibold text-foreground">
                                    Doctor Registration
                                </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-3">
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    className="btn-coral-outline h-9 rounded-full px-4 text-sm font-semibold"
                                    onClick={() => {
                                        setEditDoctorRowId(null);
                                        setRegistrationFormOpen(true);
                                    }}
                                >
                                    + Add
                                </Button>
                                <SearchInput
                                    value={searchQuery}
                                    onChange={setSearchQuery}
                                    placeholder="Search by name"
                                    inputWidthClassName="w-full min-w-[200px] sm:w-[220px]"
                                    inputTextClassName="text-sm"
                                />
                            </div>
                        </div>

                        {/* Table */}
                        <div className="flex-1 overflow-y-auto">
                            <table className="w-full min-w-[720px]">
                                <thead className="sticky top-0 z-10 bg-table-header">
                                    <tr className="border-b border-border">
                                        <th className="table-header-cell w-[80px] pl-6 pr-4 text-left">
                                             ID
                                        </th>
                                        <th className="table-header-cell min-w-[240px] px-4 text-left">
                                            Doctor Info
                                        </th>
                                        <th className="table-header-cell min-w-[200px] px-4 text-left">
                                            Address
                                        </th>
                                        <th className="table-header-cell w-[160px] px-4 text-left">
                                            Status
                                        </th>
                                        <th className="table-header-cell min-w-[300px] px-4 pr-36 text-right">
                                            Actions
                                        </th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {displayRows.map((row, idx) => (
                                        <tr
                                            key={row.rowKey}
                                            className={cn(
                                                'border-b border-border transition-colors hover:bg-muted/50',
                                                idx % 2 === 1 && 'bg-coral-light/25',
                                            )}
                                        >
                                            <td className="px-6 py-4 align-top text-sm font-medium text-foreground">
                                                <HighlightText text={String(row.id)} highlight={searchHighlight} />
                                            </td>
                                            <td className="px-4 py-4 align-top">
                                                <div className="flex max-w-md flex-col gap-1.5">
                                                    <span className="text-sm font-semibold leading-snug text-coral">
                                                        <HighlightText text={row.name} highlight={searchHighlight} />
                                                    </span>
                                                    <p className="text-sm leading-normal text-muted-foreground">
                                                        <span className="font-semibold text-foreground">
                                                            Med. Reg. No.{' '}
                                                        </span>
                                                        <span>
                                                            <HighlightText text={row.medRegNo || '\u2014'} highlight={searchHighlight} />
                                                        </span>
                                                    </p>
                                                    <p className="text-sm leading-normal text-muted-foreground">
                                                        <span className="font-semibold text-foreground">Spec </span>
                                                        <span>
                                                            <HighlightText text={row.specialization || '\u2014'} highlight={searchHighlight} />
                                                        </span>
                                                    </p>
                                                </div>
                                            </td>
                                            <td className="px-4 py-4 align-top text-sm leading-relaxed text-muted-foreground">
                                                <HighlightText text={row.address?.trim() || '—'} highlight={searchHighlight} />
                                            </td>
                                            <td className="px-4 py-4 align-top text-sm font-medium text-foreground">
                                                <HighlightText text={row.status} highlight={searchHighlight} />
                                            </td>
                                            <td className="px-4 py-4 pr-6 align-top text-right">
                                                <div className="flex flex-wrap items-center justify-end gap-3">
                                                    <button
                                                        type="button"
                                                        className="text-sm font-semibold text-coral hover:underline"
                                                        onClick={() => {
                                                            setViewRowId(row.rowKey);
                                                            setViewRegistrationId(row.id);
                                                            setViewEmail(row.email ?? null);
                                                            setViewOpen(true);
                                                        }}
                                                    >
                                                        View
                                                    </button>
                                                    <button
                                                        type="button"
                                                        className="text-sm font-semibold text-coral hover:underline"
                                                        onClick={() => {
                                                            setEditDoctorRowId(row.rowKey);
                                                            setRegistrationFormOpen(true);
                                                        }}
                                                    >
                                                        Edit
                                                    </button>
                                                    <Button
                                                        type="button"
                                                        variant="outline"
                                                        size="sm"
                                                        className="btn-coral-outline h-9 shrink-0 px-4 text-sm font-semibold"
                                                        disabled={mouLoadingRowKey === row.rowKey}
                                                        onClick={() => void handleGenerateMou(row)}
                                                    >
                                                        {mouLoadingRowKey === row.rowKey
                                                            ? 'Generating…'
                                                            : 'Generate MOU'}
                                                    </Button>
                                                </div>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                            {(isLoading || isGlobalSearching) && (
                                <div className="flex justify-center py-8">
                                    <div className="h-8 w-8 animate-spin rounded-full border-b-2 border-[#ff6b62]" />
                                </div>
                            )}
                            {displayRows.length === 0 && !isLoading && !isGlobalSearching && (
                                <p className="py-12 text-center text-sm text-muted-foreground">
                                    {isGlobalSearchActive
                                        ? `No results for “${globalSearchQuery.trim()}”.`
                                        : 'No doctor registrations match your search.'}
                                </p>
                            )}
                        </div>

                        {/* Footer */}
                        <div className="flex items-center justify-between px-6 py-4 border-t border-border bg-card">
                            <div className="text-sm text-muted-foreground">
                                {isGlobalSearchActive
                                    ? `Showing ${displayRows.length} ${displayRows.length === 1 ? 'doctor record' : 'doctor records'}`
                                    : `Showing ${rows.length} ${rows.length === 1 ? 'doctor record' : 'doctor records'}`}
                            </div>
                        </div>

                    </div>
                </div>
            </div>
        </MainLayout>
    );
};

export default DoctorRegistrationDetails;
