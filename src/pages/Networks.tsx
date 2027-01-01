import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useToast } from '@/hooks/use-toast';
import { postToWorkflow, cleanParsedArray } from '@/lib/api';
import MainLayout from '@/components/layout/MainLayout';
import GradientHeader from '@/components/header/GradientHeader';
import SearchInput from '@/components/table/SearchInput';
import NewAppointmentSheet from '@/components/appointments/NewAppointmentSheet';
import { useGlobalSearch } from '@/context/GlobalSearchContext';
import { useNetworksAdvancedFilter } from '@/context/NetworksAdvancedFilterContext';
import { extractGlobalSearchRawRows, matchesGlobalSearch } from '@/lib/globalSearchFilter';
import {
    attachNetworksAdvancedFilterPayload,
    NETWORKS_LIST_WORKFLOW_ID,
} from '@/lib/networksListWorkflow';
import { attachPatientNameSearchPayload } from '@/lib/patientDisplay';
import HighlightText from '@/components/ui/HighlightText';
import {
    GLOBAL_SEARCH_WORKFLOW_ID,
    GLOBAL_SEARCH_NETWORK_ACTION,
} from '@/config';
import { Phone, Mail } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

const PAGE_SIZES = [10, 20, 50] as const;
const SEARCH_DEBOUNCE_MS = 500;

const Networks = () => {
    const navigate = useNavigate();
    const { query: globalSearchQuery } = useGlobalSearch();
    const { advancedFilters, listSearchQuery, setListSearchQuery } = useNetworksAdvancedFilter();
    const [isNewAppointmentOpen, setIsNewAppointmentOpen] = useState(false);

    const { toast } = useToast();
    const [networks, setNetworks] = useState<any[]>([]);
    const [allFetchedNetworks, setAllFetchedNetworks] = useState<any[]>([]);
    const [isLoading, setIsLoading] = useState(false);
    const [currentUpto, setCurrentUpto] = useState(0);
    const [rowsPerPage, setRowsPerPage] = useState<(typeof PAGE_SIZES)[number]>(50);
    const [hasMore, setHasMore] = useState(true);

    // Global search workflow state
    const [globalSearchResults, setGlobalSearchResults] = useState<any[] | null>(null);
    const [isGlobalSearching, setIsGlobalSearching] = useState(false);
    const globalSearchAbortRef = useRef<AbortController | null>(null);
    const globalSearchGenerationRef = useRef(0);

    const isMountedRef = useRef(true);
    const abortControllerRef = useRef<AbortController | null>(null);

    const [debouncedListSearch, setDebouncedListSearch] = useState('');

    useEffect(() => {
        const timer = window.setTimeout(() => {
            setDebouncedListSearch(listSearchQuery.trim());
        }, SEARCH_DEBOUNCE_MS);
        return () => window.clearTimeout(timer);
    }, [listSearchQuery]);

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
                    action: GLOBAL_SEARCH_NETWORK_ACTION,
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
                        console.error('Network global search workflow error:', error);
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

                const mapped = parsed.map((item: any, i: number) => {
                    const fallbackName = [item.Title, item.FirstName, item.Surname, item.NetworkName, item.NetworkSurname]
                        .map((v) => (typeof v === 'string' ? v.trim() : ''))
                        .filter(Boolean)
                        .join(' ');
                    return {
                        id: item.rowID || String(item.Network_GDID || item.NetworkRegistrationID || item.RegistrationID || i),
                        basicInfo: {
                            name: item.Name || item.FullName || item.DoctorName || fallbackName || 'Unknown',
                            specialty: item.Specialization || item.Department || '',
                        },
                        organization: item.Organization || item.OrganizationName || item.CreatedBy_OrganizationName || 'N/A',
                        role: item.Type || item.Role || item.UserType || 'Doctor',
                        contact: {
                            phone: item.ContactPhoneNumber || item.MobileNo || item.Phone || item.NetworkPhoneNumber || '-',
                            email: item.ContactEmailID || item.EmailID || item.Email || item.NetworkEmail || '',
                        },
                    };
                });

                // Deduplicate records by id
                const seenIds = new Set<string>();
                const uniqueMapped = mapped.filter((item) => {
                    const key = item.id;
                    if (seenIds.has(key)) return false;
                    seenIds.add(key);
                    return true;
                });

                // Filter by search query in case workflow returns broad/unfiltered data
                const filtered = uniqueMapped.filter((item) =>
                    matchesGlobalSearch(query, [
                        item.organization,
                        item.role,
                        item.basicInfo.name,
                        item.basicInfo.specialty,
                        item.contact.phone,
                        item.contact.email,
                    ]),
                );

                if (generation === globalSearchGenerationRef.current) {
                    setGlobalSearchResults(filtered);
                }
            } catch (err: any) {
                if (err.name === 'AbortError') return;
                console.error('Network global search error:', err);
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

    const fetchNetworks = useCallback(async (uptoToFetch: number = 0, search: string = '') => {
        if (!isMountedRef.current) return;
        if (abortControllerRef.current) {
            abortControllerRef.current.abort();
        }
        const controller = new AbortController();
        abortControllerRef.current = controller;

        setIsLoading(true);
        try {
            const payload: Record<string, unknown> = {
                action: "getNetworks",
                limit: rowsPerPage,
                upto: uptoToFetch,
                searchParams: search,
            };
            // Also split the query into patientName / patientSurname / patientTitle
            // (networks store staff names in the same Title+FirstName+Surname columns).
            attachPatientNameSearchPayload(payload, search);
            attachNetworksAdvancedFilterPayload(payload, advancedFilters);

            const { data, error } = await postToWorkflow<any>(
                NETWORKS_LIST_WORKFLOW_ID,
                payload,
                controller.signal
            );

            if (!isMountedRef.current) return;

            if (error) {
                if (error !== "Request cancelled") {
                    toast({
                        title: "Error",
                        description: error,
                        variant: "destructive"
                    });
                }
                return;
            }

            if (!data) {
                if (isMountedRef.current) {
                    setNetworks([]);
                    setHasMore(false);
                }
                return;
            }

            if (data) {
                let parsed = [];
                if (Array.isArray(data) && data[0]) {
                    const rawNetworks = data[0].Networks || data[0].networks;
                    if (typeof rawNetworks === 'string') {
                        try { parsed = JSON.parse(rawNetworks); } catch (e) { console.error("Parse error:", e); }
                    } else if (Array.isArray(rawNetworks)) {
                        parsed = rawNetworks;
                    } else {
                        parsed = data;
                    }
                } else if (data) {
                    parsed = Array.isArray(data) ? data : [data];
                }

                parsed = cleanParsedArray(parsed);

                const mapped = parsed.map((item: any, i: number) => {
                    return {
                        id: item.rowID || String(item.Network_GDID) || String(i),
                        basicInfo: {
                            name: item.Name || 'Unknown',
                            specialty: item.Specialization || '',
                        },
                        organization: item.Organization || 'N/A',
                        role: item.Type || 'Doctor',
                        contact: {
                            phone: item.ContactPhoneNumber || '-',
                            email: item.ContactEmailID || '',
                        },
                    };
                });

                if (isMountedRef.current) {
                    if (mapped.length > 0) {
                        setNetworks(mapped);
                        setAllFetchedNetworks((prev) => {
                            const newMap = new Map(prev.map((n: any) => [n.id, n]));
                            mapped.forEach((n: any) => newMap.set(n.id, n));
                            return Array.from(newMap.values());
                        });
                        setHasMore(mapped.length === rowsPerPage);
                        setCurrentUpto(uptoToFetch);
                    } else {
                        setNetworks([]);
                        setHasMore(false);
                    }
                }
            }
        } catch (err: any) {
            if (err.name === "AbortError") return;
            console.error(err);
            if (isMountedRef.current) {
                setHasMore(false);
            }
        } finally {
            if (isMountedRef.current) {
                setIsLoading(false);
            }
        }
    }, [toast, advancedFilters, rowsPerPage]);

    useEffect(() => {
        isMountedRef.current = true;
        setCurrentUpto(0);
        setAllFetchedNetworks([]);
        fetchNetworks(0, debouncedListSearch);
        return () => {
            isMountedRef.current = false;
            if (abortControllerRef.current) {
                abortControllerRef.current.abort();
            }
        };
    }, [debouncedListSearch, fetchNetworks]);

    const handlePageChange = (direction: "next" | "prev") => {
        let newUpto = currentUpto;

        if (direction === "next") {
            newUpto = currentUpto + rowsPerPage;
        } else if (direction === "prev") {
            newUpto = Math.max(0, currentUpto - rowsPerPage);
        }

        if ((direction === "next" && hasMore) || direction === "prev") {
            fetchNetworks(newUpto, debouncedListSearch);
        }
    };

    const currentDisplayPage = Math.ceil((currentUpto + rowsPerPage) / rowsPerPage);
    const showingRecords = networks.length > 0 ? currentUpto + networks.length : 0;

    const isGlobalSearchActive = Boolean(globalSearchQuery.trim());

    const searchHighlight = useMemo(() => {
        if (isGlobalSearchActive) return globalSearchQuery.trim();
        if (debouncedListSearch.trim()) return debouncedListSearch.trim();
        return '';
    }, [isGlobalSearchActive, globalSearchQuery, debouncedListSearch]);

    const displayNetworks = useMemo(() => {
        if (isGlobalSearchActive) {
            return globalSearchResults ?? [];
        }
        return networks;
    }, [isGlobalSearchActive, globalSearchResults, networks]);

    const handleOpenNewAppointment = () => {
        setIsNewAppointmentOpen(true);
    };

    return (
        <MainLayout activeNavItem="networks" showTopSearch>
            <GradientHeader
                title="Networks for"
                onNewAppointmentClick={handleOpenNewAppointment}
            />

            <NewAppointmentSheet open={isNewAppointmentOpen} onOpenChange={setIsNewAppointmentOpen} />

            <div className="p-6 h-full flex flex-col overflow-hidden">
                <div className="flex flex-1 flex-col overflow-hidden min-h-0">
                    {/* Networks list */}
                    <div className="bg-card rounded-lg border border-border shadow-sm flex flex-col overflow-hidden">
                        {/* Tabs and Search */}
                        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-b border-border">
                            <div className="flex items-center gap-6">
                                <span className="border-b-2 border-coral pb-1 text-base font-semibold text-foreground">
                                    Networks List
                                </span>
                                <button
                                    type="button"
                                    onClick={() => navigate('/networks/doctor-registration')}
                                    className="pb-1 text-base font-semibold text-muted-foreground transition-colors hover:text-foreground"
                                >
                                    Doctor Registration
                                </button>
                            </div>
                            <SearchInput
                                value={listSearchQuery}
                                onChange={setListSearchQuery}
                                placeholder="Search by name"
                                inputTextClassName="text-base"
                                inputWidthClassName="w-full min-w-[200px] sm:w-[280px]"
                                className="sm:max-w-[320px]"
                            />
                        </div>

                        {/* Table */}
                        <div className="flex-1 overflow-y-auto">
                            <table className="w-full">
                                <thead className="sticky top-0 bg-table-header z-10">
                                    <tr className="border-y border-border">
                                        <th className="table-header-cell w-[200px] text-left">Basic Info</th>
                                        <th className="table-header-cell w-[180px] text-left">Name</th>
                                        <th className="table-header-cell w-[240px] text-left">Contact Details</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {displayNetworks.map((network) => (
                                        <tr
                                            key={network.id}
                                            className="border-b border-border last:border-b-0 hover:bg-muted/50 transition-colors"
                                        >
                                            <td className="px-6 py-4 align-top">
                                                <div className="space-y-0.5">
                                                    <p className="text-sm font-semibold text-foreground">
                                                        <HighlightText text={network.organization} highlight={searchHighlight} />
                                                    </p>
                                                    <p className="text-xs text-muted-foreground">
                                                        <HighlightText text={network.role} highlight={searchHighlight} />
                                                    </p>
                                                </div>
                                            </td>
                                            <td className="px-4 py-4 align-top">
                                                <div className="space-y-0.5">
                                                    <p className="text-sm font-semibold text-coral ">
                                                        <HighlightText text={network.basicInfo.name} highlight={searchHighlight} />
                                                    </p>
                                                    {network.basicInfo.specialty && (
                                                        <p className="text-xs text-muted-foreground">
                                                            <HighlightText text={network.basicInfo.specialty} highlight={searchHighlight} />
                                                        </p>
                                                    )}
                                                </div>
                                            </td>
                                            <td className="px-4 py-4 align-top">
                                                <div className="space-y-1 text-sm text-muted-foreground">
                                                    <p className="flex items-center gap-2">
                                                        <Phone className="w-3.5 h-3.5 shrink-0" />
                                                        <span className="font-medium text-foreground">
                                                            <HighlightText text={network.contact.phone} highlight={searchHighlight} />
                                                        </span>
                                                    </p>
                                                    {network.contact.email && (
                                                        <p className="flex items-center gap-2 truncate">
                                                            <Mail className="w-3.5 h-3.5 shrink-0" />
                                                            <span>
                                                                <HighlightText text={network.contact.email} highlight={searchHighlight} />
                                                            </span>
                                                        </p>
                                                    )}
                                                </div>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                            {(isLoading || isGlobalSearching) && (
                                <div className="flex justify-center py-8">
                                    <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[#ff6b62]"></div>
                                </div>
                            )}
                            {displayNetworks.length === 0 && !isLoading && !isGlobalSearching && (
                                <div className="text-center py-6 text-base text-muted-foreground">
                                    {isGlobalSearchActive
                                        ? `No results for “${globalSearchQuery.trim()}”.`
                                        : `No networks found${debouncedListSearch.trim()
                                            ? ` for “${debouncedListSearch.trim()}”.`
                                            : '.'
                                        }`}
                                </div>
                            )}
                        </div>

                        {/* Pagination */}
                        <div className="flex items-center justify-between px-6 py-4 border-t border-border bg-card">
                            <div className="text-sm text-muted-foreground">
                                {isGlobalSearchActive
                                    ? `Showing ${displayNetworks.length} ${displayNetworks.length === 1 ? 'network record' : 'network records'}`
                                    : `Showing up to ${showingRecords} records`}
                            </div>
                            <div className="flex items-center gap-4">
                                <div className="flex items-center gap-2 text-sm text-muted-foreground hidden sm:flex">
                                    <span>Rows / page</span>
                                    <Select
                                        value={String(rowsPerPage)}
                                        disabled={isGlobalSearchActive}
                                        onValueChange={(v) => {
                                            setRowsPerPage(Number(v) as (typeof PAGE_SIZES)[number]);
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
                                        onClick={() => handlePageChange("prev")}
                                        disabled={isGlobalSearchActive || currentUpto === 0 || isLoading || isGlobalSearching}
                                    >
                                        Previous
                                    </Button>
                                    <Button variant="default" size="sm" disabled>
                                        Page {currentDisplayPage}
                                    </Button>
                                    <Button
                                        variant="outline"
                                        size="sm"
                                        onClick={() => handlePageChange("next")}
                                        disabled={isGlobalSearchActive || !hasMore || isLoading || isGlobalSearching}
                                    >
                                        Next
                                    </Button>
                                </div>
                            </div>
                        </div>

                    </div>
                </div>
            </div>
        </MainLayout>
    );
};

export default Networks;
