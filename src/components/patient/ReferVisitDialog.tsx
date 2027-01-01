import { useEffect, useMemo, useState } from 'react';
import { User } from 'lucide-react';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import {
    confirmPatient360Refer,
    fetchPatient360ReferredWith,
    fetchPatient360Suggested,
    type Patient360ReferralNetwork,
} from '@/lib/patient360Workflow';
import { useToast } from '@/hooks/use-toast';

function formatReferralDisplayName(n: Patient360ReferralNetwork): string {
    return [n.Title, n.Name, n.Surname]
        .map((s) => (s != null ? String(s).trim() : ''))
        .filter(Boolean)
        .join(' ')
        .trim() || '—';
}

function referralRowKey(n: Patient360ReferralNetwork, index: number): string {
    return String(n.Network_GDID ?? index);
}

const sectionTitleClass = 'text-sm font-semibold text-[hsl(var(--coral-accent))] mb-2';

function AvatarCircle({ className }: { className?: string }) {
    return (
        <div
            className={cn(
                'flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[hsl(var(--coral-accent))]/15 text-[hsl(var(--coral-accent))]',
                className,
            )}
        >
            <User className="h-5 w-5" strokeWidth={1.75} />
        </div>
    );
}

interface ReferVisitDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    txId: string | null | undefined;
    patientGdid: string;
    /** Called after confirmReffer succeeds (e.g. refetch visit history). */
    onReferConfirmed?: () => void;
}

export function ReferVisitDialog({ open, onOpenChange, txId, patientGdid, onReferConfirmed }: ReferVisitDialogProps) {
    const { toast } = useToast();
    const [search, setSearch] = useState('');
    const [loading, setLoading] = useState(false);
    const [suggested, setSuggested] = useState<Patient360ReferralNetwork[]>([]);
    const [referred, setReferred] = useState<Patient360ReferralNetwork[]>([]);
    const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
    const [doneSubmitting, setDoneSubmitting] = useState(false);

    useEffect(() => {
        if (!open) {
            setSearch('');
            setSuggested([]);
            setReferred([]);
            setSelectedIds(new Set());
            setLoading(false);
            setDoneSubmitting(false);
            return;
        }

        const tid = txId != null ? String(txId).trim() : '';
        const gdid = patientGdid.trim();
        if (!tid || !gdid) {
            toast({
                title: 'Cannot load referrals',
                description: 'Missing visit transaction ID or patient.',
                variant: 'destructive',
            });
            return;
        }

        const ac = new AbortController();
        setLoading(true);
        setSuggested([]);
        setReferred([]);
        setSelectedIds(new Set());

        void (async () => {
            const [sRes, rRes] = await Promise.all([
                fetchPatient360Suggested(tid, gdid, ac.signal),
                fetchPatient360ReferredWith(tid, gdid, ac.signal),
            ]);
            if (ac.signal.aborted) return;
            setLoading(false);
            const err = sRes.error || rRes.error;
            if (err) {
                toast({
                    title: 'Could not load referrals',
                    description: err,
                    variant: 'destructive',
                });
            }
            setSuggested(sRes.rows);
            setReferred(rRes.rows);
        })();

        return () => ac.abort();
    }, [open, txId, patientGdid, toast]);

    const filteredSuggested = useMemo(() => {
        const q = search.trim().toLowerCase();
        if (!q) return suggested;
        return suggested.filter((n) => {
            const name = formatReferralDisplayName(n).toLowerCase();
            const org = (n.Organization ?? '').toLowerCase();
            return name.includes(q) || org.includes(q);
        });
    }, [suggested, search]);

    const toggleSelected = (id: number) => {
        setSelectedIds((prev) => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
        });
    };

    const handleDone = async () => {
        const tid = txId != null ? String(txId).trim() : '';
        const gdid = patientGdid.trim();
        if (!tid || !gdid) {
            onOpenChange(false);
            return;
        }

        setDoneSubmitting(true);
        try {
            const checkedIds = Array.from(selectedIds).map((id) => String(id));
            const { error } = await confirmPatient360Refer({
                checkedIds,
                TxID: tid,
                dna_filter_key: 'PatientGDID',
                dna_filter_val: gdid,
            });
            if (error) {
                toast({
                    title: 'Could not confirm referral',
                    description: error,
                    variant: 'destructive',
                });
                return;
            }
            toast({
                title: 'Referred successfully',
            });
            onReferConfirmed?.();
            onOpenChange(false);
        } finally {
            setDoneSubmitting(false);
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent
                className={cn(
                    'flex max-h-[min(640px,90vh)] w-full max-w-[420px] flex-col gap-0 overflow-hidden p-0 sm:rounded-xl',
                )}
            >
                <DialogHeader className="space-y-1 border-b border-border px-5 pb-4 pt-5 text-left">
                    <DialogTitle>Refer</DialogTitle>
                    <DialogDescription>Refer this findings to specialist</DialogDescription>
                </DialogHeader>

                <div className="border-b border-border px-5 py-3">
                    <Input
                        type="search"
                        placeholder="Find"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        className="h-10"
                        autoComplete="off"
                    />
                </div>

                <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4">
                    <section>
                        <h3 className={sectionTitleClass}>Referred with</h3>
                        <div
                            className={cn(
                                'max-h-[min(220px,28vh)] overflow-y-auto rounded-lg border border-border',
                                referred.length === 0 && !loading && 'min-h-[80px]',
                            )}
                        >
                            {loading ? (
                                <div className="space-y-0 divide-y divide-border p-2">
                                    {[1, 2, 3].map((i) => (
                                        <div key={i} className="flex items-center gap-3 py-3">
                                            <Skeleton className="h-10 w-10 shrink-0 rounded-full" />
                                            <div className="min-w-0 flex-1 space-y-2">
                                                <Skeleton className="h-4 w-32" />
                                                <Skeleton className="h-3 w-24" />
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            ) : referred.length === 0 ? (
                                <p className="px-4 py-8 text-center text-sm text-muted-foreground">
                                    No referred specialists yet.
                                </p>
                            ) : (
                                <ul className="divide-y divide-border">
                                    {referred.map((n, idx) => (
                                        <li
                                            key={referralRowKey(n, idx)}
                                            className="flex items-center gap-3 px-3 py-3"
                                        >
                                            <AvatarCircle />
                                            <div className="min-w-0 flex-1">
                                                <p className="truncate text-sm font-semibold text-foreground">
                                                    {formatReferralDisplayName(n)}
                                                </p>
                                                <p className="truncate text-xs text-muted-foreground">
                                                    {n.Organization?.trim() || '—'}
                                                </p>
                                            </div>
                                            <span
                                                className={cn(
                                                    'shrink-0 rounded-md px-2.5 py-1 text-xs font-semibold',
                                                    'bg-orange-50 text-[hsl(var(--coral-accent))]',
                                                )}
                                            >
                                                Referred
                                            </span>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </div>
                    </section>

                    <section>
                        <h3 className={sectionTitleClass}>Suggested</h3>
                        <div
                            className={cn(
                                'max-h-[min(280px,38vh)] overflow-y-auto rounded-lg border border-border',
                                suggested.length === 0 && !loading && 'min-h-[80px]',
                            )}
                        >
                            {loading ? (
                                <div className="space-y-0 divide-y divide-border p-2">
                                    {[1, 2, 3, 4].map((i) => (
                                        <div key={i} className="flex items-center gap-3 py-3">
                                            <Skeleton className="h-4 w-4 shrink-0" />
                                            <Skeleton className="h-10 w-10 shrink-0 rounded-full" />
                                            <div className="min-w-0 flex-1 space-y-2">
                                                <Skeleton className="h-4 w-36" />
                                                <Skeleton className="h-3 w-28" />
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            ) : filteredSuggested.length === 0 ? (
                                <p className="px-4 py-8 text-center text-sm text-muted-foreground">
                                    {suggested.length === 0
                                        ? 'No suggestions available.'
                                        : 'No matches for your search.'}
                                </p>
                            ) : (
                                <ul className="divide-y divide-border">
                                    {filteredSuggested.map((n, idx) => {
                                        const id = n.Network_GDID;
                                        const cid = `refer-suggested-${id}-${idx}`;
                                        return (
                                            <li
                                                key={referralRowKey(n, idx)}
                                                className="flex items-center gap-3 px-3 py-3"
                                            >
                                                <Checkbox
                                                    id={cid}
                                                    checked={selectedIds.has(id)}
                                                    onCheckedChange={() => toggleSelected(id)}
                                                    aria-label={`Select ${formatReferralDisplayName(n)}`}
                                                />
                                                <label htmlFor={cid} className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
                                                    <AvatarCircle />
                                                    <div className="min-w-0 flex-1">
                                                        <p className="truncate text-sm font-semibold text-foreground">
                                                            {formatReferralDisplayName(n)}
                                                        </p>
                                                        <p className="truncate text-xs text-muted-foreground">
                                                            {n.Organization?.trim() || '—'}
                                                        </p>
                                                    </div>
                                                </label>
                                            </li>
                                        );
                                    })}
                                </ul>
                            )}
                        </div>
                    </section>
                </div>

                <div className="flex justify-end border-t border-border px-5 py-4">
                    <Button
                        type="button"
                        variant="outline"
                        className="btn-coral-outline"
                        disabled={doneSubmitting || loading}
                        onClick={() => void handleDone()}
                    >
                        {doneSubmitting ? 'Saving…' : 'Done'}
                    </Button>
                </div>
            </DialogContent>
        </Dialog>
    );
}
