import { useCallback, useEffect, useRef, useState } from 'react';
import {
    UserRegistrationFormDialog,
    type UserRegistrationFormValues,
} from '@/components/user/UserRegistrationFormDialog';
import { DoctorRegistrationFormDialog } from '@/components/doctor/DoctorRegistrationFormDialog';
import { DoctorRegistrationViewDialog } from '@/components/doctor/DoctorRegistrationViewDialog';
import MainLayout from '@/components/layout/MainLayout';
import SearchInput from '@/components/table/SearchInput';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import {
    USER_ONBOARDING_GET_EXISTING_USERS_ACTION,
    USER_ONBOARDING_WORKFLOW_ID,
} from '@/config';
import { postToWorkflow, cleanParsedArray } from '@/lib/api';
import { cn } from '@/lib/utils';

type DoctorRegistrationMapping = {
    RegistrationID?: number;
    rowID?: string;
    Email?: string;
    Phone?: string;
};

export type UserRegistrationRow = {
    rowKey: string;
    id: number;
    doctorRegistrationId?: number | null;
    doctorRowId?: string | null;
} & UserRegistrationFormValues;

type UserApiItem = {
    rowID?: string;
    NetworkRegistrationID?: number;
    NetworkName?: string;
    NetworkEmail?: string;
    NetworkPhoneNumber?: string;
    Role?: string;
    Title?: string;
    AddressLine1?: string;
    AddressLine2?: string;
    AddressLine3?: string;
    Country?: string;
    Region?: string;
    Bio?: string;
    Specialization?: string;
    PracticeID?: string;
    State?: string;
    Initials?: string;
    Qualification?: string;
    Languages?: string;
    Experience?: string;
    IsDoctor?: string;
    ConsultationFee?: string;
    Rating?: string;
    Department?: string;
};

function parseUsersAndMappingsFromWorkflowResponse(data: unknown): {
    users: UserApiItem[];
    mappings: DoctorRegistrationMapping[];
} {
    if (!Array.isArray(data) || !data[0]) return { users: [], mappings: [] };
    const first = data[0] as { Users?: string; registrationID?: string };

    let users: UserApiItem[] = [];
    if (typeof first.Users === 'string' && first.Users.trim()) {
        try {
            const parsed = cleanParsedArray(JSON.parse(first.Users));
            if (Array.isArray(parsed)) {
                users = parsed as UserApiItem[];
            }
        } catch { }
    }

    let mappings: DoctorRegistrationMapping[] = [];
    if (typeof first.registrationID === 'string' && first.registrationID.trim()) {
        try {
            const parsed = cleanParsedArray(JSON.parse(first.registrationID));
            if (Array.isArray(parsed)) {
                mappings = parsed as DoctorRegistrationMapping[];
            }
        } catch { }
    }

    return { users, mappings };
}

function mapApiItemToRow(
    item: UserApiItem,
    index: number,
    mappings?: DoctorRegistrationMapping[]
): UserRegistrationRow {
    const id =
        typeof item.NetworkRegistrationID === 'number' ? item.NetworkRegistrationID : index;
    const rowKey = item.rowID?.trim() || `user-${id}-${index}`;

    const emailLower = item.NetworkEmail?.trim().toLowerCase();
    const phoneTrimmed = item.NetworkPhoneNumber?.trim();

    let doctorRegistrationId: number | null = null;
    let doctorRowId: string | null = null;

    if (mappings && mappings.length > 0) {
        const match = mappings.find((m) => {
            const mEmail = m.Email?.trim().toLowerCase();
            const mPhone = m.Phone?.trim();
            if (emailLower && mEmail && emailLower === mEmail) return true;
            if (phoneTrimmed && mPhone && phoneTrimmed === mPhone) return true;
            return false;
        });

        if (match) {
            doctorRegistrationId = typeof match.RegistrationID === 'number' ? match.RegistrationID : null;
            doctorRowId = match.rowID?.trim() || null;
        }
    }

    return {
        rowKey,
        id,
        doctorRegistrationId,
        doctorRowId,
        Title: item.Title?.trim() ?? '',
        NetworkName: item.NetworkName?.trim() ?? '',
        NetworkPhone: item.NetworkPhoneNumber?.trim() ?? '',
        NetworkEmail: item.NetworkEmail?.trim() ?? '',
        Role: item.Role?.trim() ?? '',
        AddressLine1: item.AddressLine1?.trim() ?? '',
        AddressLine2: item.AddressLine2?.trim() ?? '',
        AddressLine3: item.AddressLine3?.trim() ?? '',
        Country: item.Country?.trim() ?? '',
        Region: item.Region?.trim() ?? '',
        Bio: item.Bio?.trim() ?? '',
        Specialization: item.Specialization?.trim() ?? '',
        PracticeID: item.PracticeID?.trim() ?? '',
        State: item.State?.trim() ?? '',
        Initials: item.Initials?.trim() ?? '',
        Qualification: item.Qualification?.trim() ?? '',
        Languages: item.Languages?.trim() ?? '',
        Experience: item.Experience?.trim() ?? '',
        IsDoctor: item.IsDoctor?.trim() || 'no',
        ConsultationFee: item.ConsultationFee?.trim() ?? '',
        Rating: item.Rating?.trim() ?? '',
        Department: item.Department?.trim() ?? '',
    };
}

function formatAddress(row: UserRegistrationRow): string {
    const parts = [row.AddressLine1, row.AddressLine2, row.AddressLine3, row.State, row.Country]
        .map((p) => p.trim())
        .filter(Boolean);
    return parts.join('\n') || '—';
}

const SEARCH_DEBOUNCE_MS = 500;

const UserRegistrationDetails = () => {
    const { toast } = useToast();
    const [searchQuery, setSearchQuery] = useState('');
    const [debouncedSearch, setDebouncedSearch] = useState('');
    const [rows, setRows] = useState<UserRegistrationRow[]>([]);
    const [isLoading, setIsLoading] = useState(false);
    const [formOpen, setFormOpen] = useState(false);
    const [editingRow, setEditingRow] = useState<UserRegistrationRow | null>(null);
    const [doctorFormOpen, setDoctorFormOpen] = useState(false);
    const [viewOpen, setViewOpen] = useState(false);
    const [viewRowId, setViewRowId] = useState<string | null>(null);
    const [viewRegistrationId, setViewRegistrationId] = useState<number | null>(null);
    const [viewPhone, setViewPhone] = useState<string | null>(null);
    const [viewEmail, setViewEmail] = useState<string | null>(null);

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
        };
    }, []);

    const fetchUsers = useCallback(
        async (searchParam: string) => {
            if (!isMountedRef.current) return;
            if (abortControllerRef.current) {
                abortControllerRef.current.abort();
            }
            const controller = new AbortController();
            abortControllerRef.current = controller;

            setIsLoading(true);
            try {
                const payload = {
                    action: USER_ONBOARDING_GET_EXISTING_USERS_ACTION,
                    searchParam,
                };

                const { data, error } = await postToWorkflow<unknown[]>(
                    USER_ONBOARDING_WORKFLOW_ID,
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

                const { users, mappings } = parseUsersAndMappingsFromWorkflowResponse(data);
                const mapped = users.map((item, idx) => mapApiItemToRow(item, idx, mappings));
                setRows(mapped);
            } finally {
                if (isMountedRef.current) {
                    setIsLoading(false);
                }
            }
        },
        [toast],
    );

    useEffect(() => {
        void fetchUsers(debouncedSearch.trim());
    }, [debouncedSearch, fetchUsers]);

    return (
        <MainLayout activeNavItem="settings-user-onboarding" showTopSearch={false}>
            <UserRegistrationFormDialog
                open={formOpen}
                onOpenChange={(open) => {
                    setFormOpen(open);
                    if (!open) setEditingRow(null);
                }}
                editRowId={editingRow?.rowKey ?? null}
                onSaved={() => void fetchUsers(debouncedSearch.trim())}
                onRoleChange={(role) => {
                    if (role === 'Doctor') {
                        setFormOpen(false);
                        setDoctorFormOpen(true);
                    }
                }}
            />
            <DoctorRegistrationFormDialog
                open={doctorFormOpen}
                onOpenChange={(open) => {
                    setDoctorFormOpen(open);
                    if (!open) setEditingRow(null);
                }}
                editRowId={editingRow?.doctorRowId ?? editingRow?.rowKey ?? null}
                docMail={editingRow?.NetworkEmail ?? null}
                onSaved={() => void fetchUsers(debouncedSearch.trim())}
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
            <div className="flex h-full min-h-0 flex-col bg-muted/40 p-6">
                <div className="mb-4 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex min-w-0 flex-wrap items-center gap-3">
                        <h1 className="registration-page-title">User Registration Details</h1>
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="btn-coral-outline h-9 rounded-full px-4 text-sm font-semibold"
                            onClick={() => {
                                setEditingRow(null);
                                setFormOpen(true);
                            }}
                        >
                            + Add
                        </Button>
                    </div>
                    <SearchInput
                        value={searchQuery}
                        onChange={setSearchQuery}
                        placeholder="Search by name"
                        inputWidthClassName="w-full min-w-[200px] sm:w-[280px]"
                        inputTextClassName="text-sm"
                    />
                </div>

                <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-border bg-card shadow-sm">
                    <div className="min-h-0 flex-1 overflow-auto">
                        <table className="w-full min-w-[760px]">
                            <thead className="sticky top-0 z-10 bg-table-header">
                                <tr className="border-b border-border">
                                    <th className="table-header-cell w-[80px] pl-6 pr-4 text-left">ID</th>
                                    <th className="table-header-cell min-w-[240px] px-4 text-left">
                                        User Info
                                    </th>
                                    <th className="table-header-cell min-w-[220px] px-4 text-left">
                                        Address
                                    </th>
                                    <th className="table-header-cell min-w-[260px] px-4 text-left">
                                        Details
                                    </th>
                                    <th className="table-header-cell min-w-[160px] px-4 text-center">
                                        Actions
                                    </th>
                                </tr>
                            </thead>
                            <tbody>
                                {rows.map((row, idx) => (
                                    <tr
                                        key={row.rowKey}
                                        className={cn(
                                            'border-b border-border transition-colors hover:bg-muted/50',
                                            idx % 2 === 1 && 'bg-coral-light/25',
                                        )}
                                    >
                                        <td className="px-6 py-4 align-top text-sm font-medium text-foreground">
                                            {row.id}
                                        </td>
                                        <td className="px-4 py-4 align-top">
                                            <div className="flex max-w-md flex-col gap-1.5">
                                                <span className="text-sm font-semibold leading-snug text-coral">
                                                    {row.NetworkName || '—'}
                                                </span>
                                                <p className="text-sm leading-normal text-muted-foreground">
                                                    <span className="font-semibold text-foreground">Role </span>
                                                    <span>{row.Role || '—'}</span>
                                                </p>
                                                <p className="text-sm leading-normal text-muted-foreground">
                                                    <span className="font-semibold text-foreground">Email </span>
                                                    <span>{row.NetworkEmail || '—'}</span>
                                                </p>
                                                <p className="text-sm leading-normal text-muted-foreground">
                                                    <span className="font-semibold text-foreground">Phone </span>
                                                    <span>{row.NetworkPhone || '—'}</span>
                                                </p>
                                            </div>
                                        </td>
                                        <td className="px-4 py-4 align-top whitespace-pre-line text-sm leading-relaxed text-muted-foreground">
                                            {formatAddress(row)}
                                        </td>
                                        <td className="px-4 py-4 align-top">
                                            <div className="flex max-w-md flex-col gap-1.5 text-sm leading-normal text-muted-foreground break-words">
                                                {/* <p>
                                                    <span className="font-semibold text-foreground">
                                                        Practice ID{' '}
                                                    </span>
                                                    <span>{row.PracticeID || '—'}</span>
                                                </p> */}
                                                <p>
                                                    <span className="font-semibold text-foreground">
                                                        Specialization{' '}
                                                    </span>
                                                    <span>{row.Specialization || '—'}</span>
                                                </p>
                                                <p>
                                                    <span className="font-semibold text-foreground">
                                                        Qualification{' '}
                                                    </span>
                                                    <span>{row.Qualification || '—'}</span>
                                                </p>
                                                <p>
                                                    <span className="font-semibold text-foreground">
                                                        Experience{' '}
                                                    </span>
                                                    <span>{row.Experience || '—'}</span>
                                                </p>
                                            </div>
                                        </td>
                                        <td className="px-4 py-4 align-top text-center">
                                            <div className="flex items-center justify-center gap-3">
                                                <div className="w-[70px] shrink-0">
                                                    <Button
                                                        type="button"
                                                        variant="outline"
                                                        size="sm"
                                                        className="btn-coral-outline h-8 w-full text-xs font-semibold"
                                                        onClick={() => {
                                                            setViewRowId(row.doctorRowId ?? row.rowKey);
                                                            setViewRegistrationId(row.doctorRegistrationId ?? row.id);
                                                            setViewPhone(row.NetworkPhone);
                                                            setViewEmail(row.NetworkEmail);
                                                            setViewOpen(true);
                                                        }}
                                                    >
                                                        View
                                                    </Button>
                                                </div>
                                                <div className="w-[70px] shrink-0">
                                                    <Button
                                                        type="button"
                                                        variant="outline"
                                                        size="sm"
                                                        className="btn-coral-outline h-8 w-full text-xs font-semibold"
                                                        onClick={() => {
                                                            setEditingRow(row);
                                                            if (row.Role === 'Doctor') {
                                                                setDoctorFormOpen(true);
                                                            } else {
                                                                setFormOpen(true);
                                                            }
                                                        }}
                                                    >
                                                        Edit
                                                    </Button>
                                                </div>
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                        {isLoading && (
                            <div className="flex justify-center py-8">
                                <div className="h-8 w-8 animate-spin rounded-full border-b-2 border-[#ff6b62]" />
                            </div>
                        )}
                        {rows.length === 0 && !isLoading && (
                            <p className="py-12 text-center text-sm text-muted-foreground">
                                No users match your search.
                            </p>
                        )}
                    </div>
                </div>
            </div>
        </MainLayout>
    );
};

export default UserRegistrationDetails;
