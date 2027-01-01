import { useCallback, useEffect, useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import { OrganisationRegistrationFormDialog } from '@/components/organisation/OrganisationRegistrationFormDialog';
import MainLayout from '@/components/layout/MainLayout';
import SearchInput from '@/components/table/SearchInput';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { fetchExistingOrganizations, type OrganisationOnboardingListRow } from '@/lib/organizationOnboardingWorkflow';
import { useSocket } from '@/contexts/SocketContext';
import { getCurrentUser } from '@/lib/authService';
import { STORAGE_KEYS } from '@/lib/storageKeys';

export type OrganisationRegistrationRow = OrganisationOnboardingListRow;

const SEARCH_DEBOUNCE_MS = 500;

function formatTableAddress(row: OrganisationRegistrationRow): string {
    const lines = [row.AddressLine1, row.AddressLine2, row.AddressLine3].map((p) => p.trim()).filter(Boolean);
    if (lines.length > 0) return lines.join('\n');
    const fallback = [row.City, row.State, row.Country].map((p) => p.trim()).filter(Boolean);
    return fallback.join(', ') || '—';
}

const OrganisationRegistrationDetails = () => {
    const { toast } = useToast();
    const { addListener, removeListener } = useSocket();
    const [searchQuery, setSearchQuery] = useState('');
    const [debouncedSearch, setDebouncedSearch] = useState('');
    const [rows, setRows] = useState<OrganisationRegistrationRow[]>([]);
    const [isLoading, setIsLoading] = useState(false);
    const [formOpen, setFormOpen] = useState(false);
    const [editingRow, setEditingRow] = useState<OrganisationRegistrationRow | null>(null);

    const isMountedRef = useRef(true);
    const abortRef = useRef<AbortController | null>(null);

    const fetchOrgs = useCallback(
        async (searchParam: string) => {
            if (!isMountedRef.current) return;
            abortRef.current?.abort();
            const ac = new AbortController();
            abortRef.current = ac;

            setIsLoading(true);
            try {
                const { items, error } = await fetchExistingOrganizations(searchParam, ac.signal);
                if (!isMountedRef.current) return;
                if (error) {
                    if (error !== 'Request cancelled') {
                        toast({
                            title: 'Could not load organisations',
                            description: error,
                            variant: 'destructive',
                        });
                    }
                    return;
                }
                setRows(items);
            } finally {
                if (isMountedRef.current) setIsLoading(false);
            }
        },
        [toast],
    );

    useEffect(() => {
        const t = setTimeout(() => setDebouncedSearch(searchQuery), SEARCH_DEBOUNCE_MS);
        return () => clearTimeout(t);
    }, [searchQuery]);

    useEffect(() => {
        isMountedRef.current = true;
        return () => {
            isMountedRef.current = false;
            abortRef.current?.abort();
        };
    }, []);

    useEffect(() => {
        const handleOnboardingProgress = (data: any) => {
            console.log('[OrganisationRegistrationDetails] Received OnboardingProgress event:', data);
            
            // Validate that the event matches the current logged-in user
            const currentUserId = localStorage.getItem(STORAGE_KEYS.USER_ID) || getCurrentUser()?.id;
            if (data?.USER_ID && currentUserId && String(data.USER_ID) !== String(currentUserId)) {
                return;
            }

            const statusVal = data?.status != null ? Number(data.status) : null;
            if (statusVal === null || isNaN(statusVal)) return;

            if (statusVal === 0) {
                // 1. Close the form
                setFormOpen(false);
                setEditingRow(null);

                // 2. Fetch getExistingOrg when status 0 is received
                void fetchOrgs(debouncedSearch.trim());
            } else if (statusVal === 100) {
                // 3. Finally when 100 is received, fetch getExistingOrg
                void fetchOrgs(debouncedSearch.trim());
            }
        };

        addListener('OnboardingProgress', handleOnboardingProgress);
        return () => {
            removeListener('OnboardingProgress', handleOnboardingProgress);
        };
    }, [addListener, removeListener, fetchOrgs, debouncedSearch]);

    useEffect(() => {
        void fetchOrgs(debouncedSearch.trim());
    }, [debouncedSearch, fetchOrgs]);

    return (
        <MainLayout activeNavItem="settings-organisation-onboarding" showTopSearch={false}>
            <OrganisationRegistrationFormDialog
                open={formOpen}
                onOpenChange={(open) => {
                    setFormOpen(open);
                    if (!open) setEditingRow(null);
                }}
                editRowId={editingRow?.rowKey ?? null}
                organisationRegistrationId={
                    editingRow != null ? String(editingRow.id) : null
                }
                onSaved={() => void fetchOrgs(debouncedSearch.trim())}
            />
            <div className="flex min-h-0 flex-1 flex-col bg-muted/20 p-6">
                <div className="mx-auto flex h-full min-h-0 w-full max-w-6xl flex-col rounded-xl border border-border bg-card shadow-sm">
                    <div className="flex flex-col gap-4 border-b border-border px-6 py-5 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex flex-wrap items-center gap-3">
                            <h1 className="text-xl font-semibold tracking-tight text-foreground">
                                Organisation Registration
                            </h1>
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="h-8 rounded-full border-coral px-3 text-xs font-semibold text-coral hover:bg-coral/10"
                                onClick={() => {
                                    setEditingRow(null);
                                    setFormOpen(true);
                                }}
                            >
                                <Plus className="mr-1 h-3.5 w-3.5" strokeWidth={2} />
                                Add
                            </Button>
                        </div>
                        <SearchInput
                            value={searchQuery}
                            onChange={setSearchQuery}
                            placeholder="Find"
                            inputTextClassName="text-sm"
                            inputWidthClassName="w-full min-w-[200px] sm:w-[280px]"
                            className="sm:max-w-[320px]"
                        />
                    </div>

                    <div className="min-h-0 flex-1 overflow-auto">
                        <table className="w-full table-fixed border-collapse text-left">
                            <thead className="sticky top-0 z-10 bg-table-header">
                                <tr className="border-b border-border">
                                    <th className="table-header-cell w-[24%] py-3 pl-6 pr-3 text-sm font-semibold">
                                        Organisation Info
                                    </th>
                                    <th className="table-header-cell w-[22%] px-3 text-sm font-semibold">
                                        Type {'&'} details
                                    </th>
                                    <th className="table-header-cell w-[24%] px-3 text-sm font-semibold">Contact</th>
                                    <th className="table-header-cell w-[30%] py-3 pl-3 pr-6 text-sm font-semibold">
                                        Address
                                    </th>
                                </tr>
                            </thead>
                            <tbody>
                                {isLoading && rows.length === 0 ? (
                                    <tr>
                                        <td colSpan={4} className="py-16 text-center">
                                            <div className="inline-block h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                                        </td>
                                    </tr>
                                ) : rows.length === 0 ? (
                                    <tr>
                                        <td
                                            colSpan={4}
                                            className="px-6 py-12 text-center text-base text-muted-foreground"
                                        >
                                            No organisations found
                                            {debouncedSearch.trim()
                                                ? ` for “${debouncedSearch.trim()}”.`
                                                : '.'}
                                        </td>
                                    </tr>
                                ) : (
                                    rows.map((row) => (
                                        <tr
                                            key={row.rowKey}
                                            role="button"
                                            tabIndex={0}
                                            className="cursor-pointer border-b border-border last:border-b-0 hover:bg-muted/40"
                                            onClick={() => {
                                                setEditingRow(row);
                                                setFormOpen(true);
                                            }}
                                            onKeyDown={(e) => {
                                                if (e.key !== 'Enter' && e.key !== ' ') return;
                                                e.preventDefault();
                                                setEditingRow(row);
                                                setFormOpen(true);
                                            }}
                                        >
                                            <td className="py-4 pl-6 pr-3 align-top">
                                                <div className="min-w-0 space-y-0.5">
                                                    <p className="text-sm font-semibold text-foreground">
                                                        {row.OrganisationName.trim() || '—'}
                                                    </p>
                                                    <p className="text-xs tabular-nums text-muted-foreground">
                                                        ID {row.id}
                                                    </p>
                                                </div>
                                            </td>
                                            <td className="px-3 py-4 align-top">
                                                <div className="min-w-0 space-y-0.5">
                                                    <p className="text-sm text-foreground">
                                                        {row.Type.trim() || '—'}
                                                    </p>
                                                    <p className="text-xs tabular-nums text-muted-foreground">
                                                        Practice ID {row.PracticeID.trim() || '—'}
                                                    </p>
                                                    <p className="line-clamp-2 text-xs text-muted-foreground">
                                                        {row.OrganisationDescription.trim() || '—'}
                                                    </p>
                                                </div>
                                            </td>
                                            <td className="px-3 py-4 align-top">
                                                <div className="min-w-0 space-y-0.5">
                                                    <p className="truncate text-xs font-semibold text-foreground">
                                                        {row.ContactEmail.trim() || '—'}
                                                    </p>
                                                    <p className="truncate text-xs text-muted-foreground">
                                                        {row.ContactName.trim() || '—'}
                                                    </p>
                                                    <p className="text-xs tabular-nums text-muted-foreground">
                                                        {row.ContactPhone.trim() || '—'}
                                                    </p>
                                                </div>
                                            </td>
                                            <td className="py-4 pl-3 pr-6 align-top">
                                                <p className="whitespace-pre-line text-xs leading-relaxed text-muted-foreground">
                                                    {formatTableAddress(row)}
                                                </p>
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>
            </div>
        </MainLayout>
    );
};

export default OrganisationRegistrationDetails;
