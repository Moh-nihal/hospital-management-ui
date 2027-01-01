import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import MainLayout from '@/components/layout/MainLayout';
import GradientHeader from '@/components/header/GradientHeader';
import SearchInput from '@/components/table/SearchInput';
import { Button } from '@/components/ui/button';
import NewAppointmentSheet from '@/components/appointments/NewAppointmentSheet';
import { AddCampDialog } from '@/components/camp/AddCampDialog';
import { useToast } from '@/hooks/use-toast';
import { postToWorkflow, cleanParsedArray } from '@/lib/api';
import { parseCampListFromWorkflowData } from '@/lib/campListParse';
import { WhatsAppDialog } from '@/components/camp/WhatsAppDialog';
import { useGlobalSearch } from '@/context/GlobalSearchContext';
import { extractGlobalSearchRawRows, matchesGlobalSearch } from '@/lib/globalSearchFilter';
import { attachPatientNameSearchPayload } from '@/lib/patientDisplay';
import {
    GLOBAL_SEARCH_WORKFLOW_ID,
    GLOBAL_SEARCH_CAMP_ACTION,
} from '@/config';
import HighlightText from '@/components/ui/HighlightText';
import { MoreVertical, Settings, MessageCircle } from 'lucide-react';
import {
    DropdownMenu,
    DropdownMenuTrigger,
    DropdownMenuContent,
    DropdownMenuItem,
} from '@/components/ui/dropdown-menu';

const ROWS_PER_PAGE = 10;

interface CampData {
    rowid?: string | number;
    code: string;
    name: string;
    dateFrom: string;
    dateTo: string;
    venue: string;
    inCharge: string;
    description: string;
    email?: string;
}

const Camp = () => {
    const navigate = useNavigate();
    const [searchQuery, setSearchQuery] = useState('');
    const [debouncedSearch, setDebouncedSearch] = useState(searchQuery);
    const [isNewAppointmentOpen, setIsNewAppointmentOpen] = useState(false);
    const [isAddCampOpen, setIsAddCampOpen] = useState(false);
    const [selectedCamp, setSelectedCamp] = useState<CampData | null>(null);
    const [isWhatsAppOpen, setIsWhatsAppOpen] = useState(false);
    const [whatsAppCamp, setWhatsAppCamp] = useState<CampData | null>(null);

    const { toast } = useToast();
    const { query: globalSearchQuery } = useGlobalSearch();
    const [camps, setCamps] = useState<CampData[]>([]);
    const [allFetchedCamps, setAllFetchedCamps] = useState<CampData[]>([]);
    const [isLoading, setIsLoading] = useState(false);
    const [currentUpto, setCurrentUpto] = useState(0);
    const [hasMore, setHasMore] = useState(true);
    const [userRole, setUserRole] = useState<string | null>(null);

    // Global search workflow state
    const [globalSearchResults, setGlobalSearchResults] = useState<CampData[] | null>(null);
    const [isGlobalSearching, setIsGlobalSearching] = useState(false);
    const globalSearchAbortRef = useRef<AbortController | null>(null);
    const globalSearchGenerationRef = useRef(0);

    const isMountedRef = useRef(true);
    const abortControllerRef = useRef<AbortController | null>(null);

    useEffect(() => {
        const timer = setTimeout(() => setDebouncedSearch(searchQuery), 500);
        return () => clearTimeout(timer);
    }, [searchQuery]);

    const fetchRoles = useCallback(async () => {
        try {
            const { data } = await postToWorkflow("wf-getuserdetails", { action: "getrole" });
            if (data && Array.isArray(data) && data[0]) {
                const role = data[0].Role || data[0].role || data[0].userRole;
                setUserRole(role?.toLowerCase() || null);
            } else if (data && typeof data === 'object') {
                const role = (data as any).Role || (data as any).role || (data as any).userRole;
                setUserRole(role?.toLowerCase() || null);
            }
        } catch (err) {
            console.error("Failed to fetch roles:", err);
        }
    }, []);

    useEffect(() => {
        fetchRoles();
    }, [fetchRoles]);

    const fetchCamps = useCallback(async (uptoToFetch: number = 0, search: string = '') => {
        if (!isMountedRef.current) return;
        if (abortControllerRef.current) {
            abortControllerRef.current.abort();
        }
        const controller = new AbortController();
        abortControllerRef.current = controller;

        setIsLoading(true);
        try {
            const payload = {
                action: search.trim() ? "search" : "getdetails",
                limit: ROWS_PER_PAGE,
                upto: uptoToFetch,
                searchParams: search
            };

            const { data, error } = await postToWorkflow<any>(
                "wf-camp",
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
                    setCamps([]);
                    setHasMore(false);
                }
                return;
            }

            const parsed = parseCampListFromWorkflowData(data);

            const mapped: CampData[] = parsed
                .map((item: Record<string, unknown>) => ({
                    rowid: String(item.rowID ?? item.rowid ?? item.id ?? ''),
                    code: String(item.code ?? item.CampCode ?? item.Camp_GDID ?? item.camp_gdid ?? ''),
                    name: String(item.name ?? item.CampName ?? item.Name ?? ''),
                    dateFrom: String(item.dateFrom ?? item.DateFrom ?? item.StartDate ?? ''),
                    dateTo: String(item.dateTo ?? item.DateTo ?? item.EndDate ?? ''),
                    venue: String(item.venue ?? item.Venue ?? item.Location ?? ''),
                    inCharge: String(item.inCharge ?? item.InCharge ?? item.Doctor ?? item.ResponsiblePerson ?? ''),
                    description: String(item.description ?? item.Description ?? ''),
                    email: String(item.email ?? item.Email ?? ''),
                }))
                .filter((row) => row.code.trim() !== '' || row.name.trim() !== '');

            let filtered = mapped;
            if (search.trim()) {
                const q = search.toLowerCase();
                filtered = mapped.filter(item =>
                    item.name.toLowerCase().includes(q) ||
                    item.code.toLowerCase().includes(q) ||
                    item.venue.toLowerCase().includes(q) ||
                    item.inCharge.toLowerCase().includes(q)
                );
            }

            if (isMountedRef.current) {
                if (filtered.length > 0) {
                    setAllFetchedCamps(prev => {
                        const newMap = new Map(prev.map(c => [c.code, c]));
                        filtered.forEach(c => newMap.set(c.code, c));
                        return Array.from(newMap.values());
                    });
                    if (filtered.length > ROWS_PER_PAGE) {
                        const startIndex = uptoToFetch;
                        const sliced = filtered.slice(startIndex, startIndex + ROWS_PER_PAGE);
                        setCamps(sliced);
                        setHasMore(startIndex + ROWS_PER_PAGE < filtered.length);
                        setCurrentUpto(uptoToFetch);
                    } else {
                        setCamps(filtered);
                        setHasMore(filtered.length === ROWS_PER_PAGE);
                        setCurrentUpto(uptoToFetch);
                    }
                } else {
                    setCamps([]);
                    setHasMore(false);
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
    }, [toast]);

    useEffect(() => {
        isMountedRef.current = true;
        setAllFetchedCamps([]);
        fetchCamps(0, debouncedSearch);
        return () => {
            isMountedRef.current = false;
            if (abortControllerRef.current) {
                abortControllerRef.current.abort();
            }
        };
    }, [debouncedSearch, fetchCamps]);

    const handlePageChange = (direction: "next" | "prev") => {
        let newUpto = currentUpto;
        if (direction === "next") {
            newUpto = currentUpto + ROWS_PER_PAGE;
        } else if (direction === "prev") {
            newUpto = Math.max(0, currentUpto - ROWS_PER_PAGE);
        }
        if ((direction === "next" && hasMore) || direction === "prev") {
            fetchCamps(newUpto, debouncedSearch);
        }
    };

    const handleOpenNewAppointment = () => {
        setIsNewAppointmentOpen(true);
    };

    const handleEditCamp = (camp: CampData) => {
        setSelectedCamp(camp);
        setIsAddCampOpen(true);
    };

    const handleAddCampSave = async (formData: any) => {
        try {
            const payload = selectedCamp ? {
                ...formData,
                action: "edit",
                rowid: selectedCamp.rowid
            } : formData;
            const { error } = await postToWorkflow(
                "wf-campforaftersave",
                payload
            );
            if (error) {
                toast({
                    title: "Error",
                    description: error,
                    variant: "destructive"
                });
                return;
            }
            toast({
                title: "Success",
                description: selectedCamp ? "Camp updated successfully" : "Camp added successfully"
            });
            fetchCamps(0, debouncedSearch);
        } catch (err: any) {
            console.error(err);
            toast({
                title: "Error",
                description: selectedCamp ? "Failed to update camp" : "Failed to add camp",
                variant: "destructive"
            });
        }
    };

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
                    action: GLOBAL_SEARCH_CAMP_ACTION,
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
                        console.error('Camp global search workflow error:', error);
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

                const mapped: CampData[] = parsed
                    .map((item: any, i: number) => ({
                        rowid: String(item.rowID ?? item.rowid ?? item.id ?? i),
                        code: String(item.code ?? item.CampCode ?? item.campcode ?? item.Camp_GDID ?? item.camp_gdid ?? item.Code ?? ''),
                        name: String(item.name ?? item.CampName ?? item.campname ?? item.Name ?? item.Camp_Name ?? ''),
                        dateFrom: String(item.dateFrom ?? item.DateFrom ?? item.datefrom ?? item.StartDate ?? item.startdate ?? ''),
                        dateTo: String(item.dateTo ?? item.DateTo ?? item.dateto ?? item.EndDate ?? item.enddate ?? ''),
                        venue: String(item.venue ?? item.Venue ?? item.venueName ?? item.VenueName ?? item.Location ?? item.location ?? ''),
                        inCharge: String(item.inCharge ?? item.InCharge ?? item.incharge ?? item.Doctor ?? item.doctor ?? item.ResponsiblePerson ?? item.Incharge ?? ''),
                        description: String(item.description ?? item.Description ?? ''),
                        email: String(item.email ?? item.Email ?? ''),
                    }))
                    .filter((row) => row.code.trim() !== '' || row.name.trim() !== '');

                // Deduplicate by code or rowid
                const seen = new Set<string>();
                const uniqueMapped = mapped.filter((item) => {
                    const key = item.code || String(item.rowid);
                    if (seen.has(key)) return false;
                    seen.add(key);
                    return true;
                });

                // Match query for high precision
                const filtered = uniqueMapped.filter((item) =>
                    matchesGlobalSearch(query, [
                        item.code,
                        item.name,
                        item.venue,
                        item.inCharge,
                        item.description,
                        item.email,
                        item.dateFrom,
                        item.dateTo,
                    ])
                );

                if (generation === globalSearchGenerationRef.current) {
                    setGlobalSearchResults(filtered);
                }
            } catch (err: any) {
                if (err.name === 'AbortError') return;
                console.error('Camp global search error:', err);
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
    }, [globalSearchQuery]);

    const isGlobalSearchActive = Boolean(globalSearchQuery.trim());

    const searchHighlight = useMemo(() => {
        if (isGlobalSearchActive) return globalSearchQuery.trim();
        if (debouncedSearch.trim()) return debouncedSearch.trim();
        return '';
    }, [isGlobalSearchActive, globalSearchQuery, debouncedSearch]);

    const currentDisplayPage = Math.ceil((currentUpto + ROWS_PER_PAGE) / ROWS_PER_PAGE) || 1;
    
    const displayCamps = useMemo(() => {
        if (isGlobalSearchActive) {
            return globalSearchResults ?? [];
        }
        return camps;
    }, [isGlobalSearchActive, globalSearchResults, camps]);

    const showingRecords = displayCamps.length > 0 ? currentUpto + displayCamps.length : 0;

    return (
        <MainLayout activeNavItem="camp" showTopSearch>
            <GradientHeader
                title="Camp for"
                onNewAppointmentClick={handleOpenNewAppointment}
            />
            <NewAppointmentSheet open={isNewAppointmentOpen} onOpenChange={setIsNewAppointmentOpen} />
            <AddCampDialog open={isAddCampOpen} onOpenChange={setIsAddCampOpen} onSave={handleAddCampSave} initialData={selectedCamp} />
            <WhatsAppDialog
                open={isWhatsAppOpen}
                onOpenChange={setIsWhatsAppOpen}
                patientName={whatsAppCamp?.name}
                campCode={whatsAppCamp?.code}
                onSend={(data) => {
                    console.log("Sending WhatsApp for camp:", whatsAppCamp?.name, data);
                    toast({ title: "Success", description: "WhatsApp message sent successfully" });
                }}
            />
            <div className="p-6 h-full flex flex-col overflow-hidden bg-background">
                <div className="bg-card rounded-lg border border-border shadow-sm flex-1 flex flex-col overflow-hidden min-h-0">
                    {/* Tabs and Search */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between px-4 md:px-6 py-4 border-b border-border shrink-0 gap-4">
                        <div className="flex items-center gap-4 flex-wrap">
                            <span className="border-b-2 border-blue-600 pb-1 text-base font-semibold text-foreground">
                                Camps List
                            </span>
                            {(userRole === 'admin' || userRole === 'super admin') && (
                                <Button
                                    variant="outline"
                                    className="text-blue-600 border-blue-600 rounded-full h-8 px-4 text-xs font-medium hover:bg-blue-50 hover:text-blue-700 transition-colors"
                                    onClick={() => {
                                        setSelectedCamp(null);
                                        setIsAddCampOpen(true);
                                    }}
                                >
                                    + Add
                                </Button>
                            )}
                        </div>
                        <div className="w-full sm:w-auto">
                            <SearchInput value={searchQuery} onChange={setSearchQuery} inputTextClassName="text-base w-full" />
                        </div>
                    </div>

                    {/* Table Section */}
                    <div className="flex-1 overflow-auto relative">
                        <table className="w-full text-sm text-left table-fixed">
                            <colgroup>
                                <col className="w-[120px]" />
                                <col className="w-[180px]" />
                                <col className="w-[140px]" />
                                <col className="w-[140px]" />
                                <col className="w-[200px]" />
                                <col className="w-[190px]" />
                                <col />  {/* Description — takes remaining space */}
                                <col className="w-[140px]" />
                            </colgroup>
                            <thead className="bg-table-header sticky top-0 z-10">
                                <tr>
                                    <th className="table-header-cell px-4 py-3 font-semibold truncate">Camp Code</th>
                                    <th className="table-header-cell px-4 py-3 font-semibold truncate">Camp Name</th>
                                    <th className="table-header-cell px-4 py-3 font-semibold truncate">Date From</th>
                                    <th className="table-header-cell px-4 py-3 font-semibold truncate">Date To</th>
                                    <th className="table-header-cell px-4 py-3 font-semibold truncate">Venue</th>
                                    <th className="table-header-cell px-4 py-3 font-semibold truncate">In Charge</th>
                                    <th className="table-header-cell px-4 py-3 font-semibold truncate">Description</th>
                                    <th className="table-header-cell px-4 py-3 font-semibold truncate">Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                {displayCamps.map((row, idx) => (
                                    <tr
                                        key={row.code || row.rowid || idx}
                                        className={`border-b border-border hover:bg-table-hover transition-colors ${(userRole === 'admin' || userRole === 'super admin') ? 'cursor-pointer' : 'cursor-default'} ${idx % 2 !== 0 ? 'bg-orange-50/30' : ''}`}
                                        onClick={() => (userRole === 'admin' || userRole === 'super admin') && handleEditCamp(row)}
                                    >
                                        <td className="px-4 py-3 text-foreground truncate"><HighlightText text={row.code} highlight={searchHighlight} /></td>
                                        <td className="px-4 py-3 text-foreground truncate"><HighlightText text={row.name} highlight={searchHighlight} /></td>
                                        <td className="px-4 py-3 text-foreground truncate"><HighlightText text={row.dateFrom} highlight={searchHighlight} /></td>
                                        <td className="px-4 py-3 text-foreground truncate"><HighlightText text={row.dateTo} highlight={searchHighlight} /></td>
                                        <td className="px-4 py-3 text-foreground truncate"><HighlightText text={row.venue} highlight={searchHighlight} /></td>
                                        <td className="px-4 py-3 text-foreground truncate"><HighlightText text={row.inCharge} highlight={searchHighlight} /></td>
                                        <td className="px-4 py-3 text-foreground truncate"><HighlightText text={row.description} highlight={searchHighlight} /></td>
                                        <td className="px-4 py-3 text-foreground">
                                            <div className="flex items-center justify-center gap-2" onClick={(e) => e.stopPropagation()}>
                                                <button
                                                    className="h-[30px] px-3 text-xs font-medium text-blue-600 border border-blue-600/80 rounded hover:bg-blue-600 hover:text-white transition-colors whitespace-nowrap"
                                                    onClick={() => navigate(`/camp/${encodeURIComponent(String(row.code))}/register`, { state: { camp: row } })}
                                                >
                                                    Register
                                                </button>
                                                <DropdownMenu>
                                                    <DropdownMenuTrigger asChild>
                                                        <button className="h-[30px] w-[30px] flex items-center justify-center rounded hover:bg-muted transition-colors">
                                                            <MoreVertical className="w-4 h-4 text-muted-foreground" />
                                                        </button>
                                                    </DropdownMenuTrigger>
                                                    <DropdownMenuContent align="end" className="w-40">
                                                        {(userRole === 'admin' || userRole === 'super admin') && (
                                                            <DropdownMenuItem
                                                                className="cursor-pointer gap-2"
                                                                onClick={() => navigate(`/camp/${encodeURIComponent(String(row.code))}/configure`, { state: { camp: row } })}
                                                            >
                                                                <Settings className="w-4 h-4" />
                                                                Configure
                              </DropdownMenuItem>
                                                        )}
                                                        <DropdownMenuItem
                                                            className="cursor-pointer gap-2"
                                                            onClick={() => {
                                                                setWhatsAppCamp(row);
                                                                setIsWhatsAppOpen(true);
                                                            }}
                                                        >
                                                            <MessageCircle className="w-4 h-4" />
                                                            WhatsApp
                                                        </DropdownMenuItem>
                                                    </DropdownMenuContent>
                                                </DropdownMenu>
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                        {(isLoading || (isGlobalSearchActive && isGlobalSearching)) && (
                            <div className="flex justify-center py-8">
                                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
                            </div>
                        )}
                        {displayCamps.length === 0 && !isLoading && (!isGlobalSearchActive || !isGlobalSearching) && (
                            <div className="text-center py-6 text-base text-muted-foreground">
                                {isGlobalSearchActive || debouncedSearch ? `No camps found for "${globalSearchQuery || debouncedSearch}".` : 'No camps found.'}
                            </div>
                        )}
                    </div>

                    {/* Pagination Footer */}
                    <div className="px-6 py-3 border-t border-border bg-muted/40 text-sm text-muted-foreground flex justify-between items-center shrink-0">
                        <div>
                            {isGlobalSearchActive
                                ? `Showing ${displayCamps.length} ${displayCamps.length === 1 ? 'record' : 'records'}`
                                : `Showing up to ${showingRecords} records`}
                        </div>
                        {!isGlobalSearchActive && (
                            <div className="flex gap-2">
                                <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => handlePageChange("prev")}
                                    disabled={currentUpto === 0 || isLoading}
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
                                    disabled={!hasMore || isLoading}
                                >
                                    Next
                                </Button>
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </MainLayout>
    );
};

export default Camp;
