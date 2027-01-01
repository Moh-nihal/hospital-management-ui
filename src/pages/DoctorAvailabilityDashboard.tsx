import React, { useState, useEffect, useCallback, useRef } from 'react';
import MainLayout from '@/components/layout/MainLayout';
import GradientHeader from '@/components/header/GradientHeader';
import { Button } from '@/components/ui/button';
import { postToWorkflow, cleanParsedArray, readLoggedInUserEmail } from '@/lib/api';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import AddAvailabilityDialog from '@/components/doctor-availability/AddAvailabilityDialog';
import DoctorAvailabilityEditDialog from '@/components/doctor-availability/DoctorAvailabilityEditDialog';
import SearchInput from '@/components/table/SearchInput';
import NewAppointmentSheet from '@/components/appointments/NewAppointmentSheet';
import { useGlobalSearch } from '@/context/GlobalSearchContext';
import { extractGlobalSearchRawRows, matchesGlobalSearch } from '@/lib/globalSearchFilter';
import { attachPatientNameSearchPayload } from '@/lib/patientDisplay';
import HighlightText from '@/components/ui/HighlightText';
import {
    GLOBAL_SEARCH_WORKFLOW_ID,
    GLOBAL_SEARCH_DOCTOR_AVAILABILITY_ACTION,
} from '@/config';
import { Plus, ListFilter } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

// Workflow ID provided by user
const WORKFLOW_ID = 'wf-hms-doctoravailability';
const PAGE_SIZES = [10, 20, 50] as const;

type DoctorAvailabilityRecord = {
    id: string;
    rowID: string;
    name: string;
    day: string;
    time: string;
    slotDuration: string;
    capacity: string;
    orgId: string;
    isActive: string;
    createdOn?: string;
    raw?: any;
};

const parseDateTime = (s?: string): Date | null => {
    if (!s) return null;
    const m = s.match(/^(\d{2})-(\d{2})-(\d{4})\s+(\d{2}):(\d{2}):(\d{2})$/);
    if (m) {
        return new Date(+m[3], +m[2] - 1, +m[1], +m[4], +m[5], +m[6]);
    }
    const mDate = s.match(/^(\d{2})-(\d{2})-(\d{4})$/);
    if (mDate) {
        return new Date(+mDate[3], +mDate[2] - 1, +mDate[1]);
    }
    const parsed = new Date(s);
    return isNaN(parsed.getTime()) ? null : parsed;
};

type GroupedAvailabilityData = {
    groupKey: string;
    records: DoctorAvailabilityRecord[];
};

const DoctorAvailabilityDashboard = () => {
    const { toast } = useToast();
    const { query: globalSearchQuery } = useGlobalSearch();
    const [records, setRecords] = useState<DoctorAvailabilityRecord[]>([]);
    const [isLoading, setIsLoading] = useState(false);
    const [groupByField, setGroupByField] = useState<'orgId' | 'name'>('name');

    // Global search workflow state
    const [globalSearchResults, setGlobalSearchResults] = useState<DoctorAvailabilityRecord[] | null>(null);
    const [isGlobalSearching, setIsGlobalSearching] = useState(false);
    const globalSearchAbortRef = useRef<AbortController | null>(null);
    const globalSearchGenerationRef = useRef(0);

    // Search state
    const [searchQuery, setSearchQuery] = useState('');
    const [debouncedSearchQuery, setDebouncedSearchQuery] = useState('');

    useEffect(() => {
        const timer = window.setTimeout(() => {
            setDebouncedSearchQuery(searchQuery.trim());
        }, 500);
        return () => window.clearTimeout(timer);
    }, [searchQuery]);

    // Pagination states
    const [currentUpto, setCurrentUpto] = useState(0);
    const [rowsPerPage, setRowsPerPage] = useState<(typeof PAGE_SIZES)[number]>(50);

    // Dialog state
    const [isAddOpen, setIsAddOpen] = useState(false);
    const [isEditOpen, setIsEditOpen] = useState(false);
    const [isNewAppointmentOpen, setIsNewAppointmentOpen] = useState(false);
    const [editRecord, setEditRecord] = useState<DoctorAvailabilityRecord | null>(null);

    const handleOpenNewAppointment = () => {
        setIsNewAppointmentOpen(true);
    };

    const isMountedRef = useRef(true);
    const abortControllerRef = useRef<AbortController | null>(null);
    const fetchGenerationRef = useRef(0);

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
                    action: GLOBAL_SEARCH_DOCTOR_AVAILABILITY_ACTION,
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
                        console.error('Doctor availability global search workflow error:', error);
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
                const mapped: DoctorAvailabilityRecord[] = parsed.map((item: any, i: number) => {
                    let timeStr = item.Time || '-';
                    if (item.StartTime && item.EndTime) {
                        timeStr = `${item.StartTime} - ${item.EndTime}`;
                    }

                    return {
                        id: item.DoctorID || item.Doctor_GDID || item.GDID || String(i),
                        rowID: item.rowID || `avail_${i}`,
                        name: item.Name || item.DoctorName || item.FullName || item.doctorname || '-',
                        day: item.Day || item.Weekday || '-',
                        time: timeStr,
                        slotDuration: item.SlotDurationMinutes || item.SlotDuration || '-',
                        capacity: item.CapacityPerSlot || item.Capacity || '-',
                        orgId: item.OrganizationID || item.organisationID || item.Organization || item.OrganizationName || 'Unknown',
                        isActive: item.Is_Active || item.Status || 'Active',
                        createdOn: item.CreatedOn || item.Created_On || item.created_on || item.createdOn || '',
                        raw: item,
                    };
                });

                // Deduplicate records by rowID / id
                const seenKeys = new Set<string>();
                const uniqueMapped = mapped.filter((item) => {
                    const key = item.rowID || item.id;
                    if (seenKeys.has(key)) return false;
                    seenKeys.add(key);
                    return true;
                });

                // Filter by search query in case workflow returns broad/unfiltered data
                const filtered = uniqueMapped.filter((r) =>
                    matchesGlobalSearch(query, [
                        r.name,
                        r.day,
                        r.time,
                        r.orgId,
                        r.slotDuration,
                        r.capacity,
                        r.isActive,
                    ]),
                );

                if (generation === globalSearchGenerationRef.current) {
                    setGlobalSearchResults(filtered);
                }
            } catch (err: any) {
                if (err.name === 'AbortError') return;
                console.error('Doctor availability global search error:', err);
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

    const fetchAvailability = useCallback(async () => {
        if (!isMountedRef.current) return;
        if (abortControllerRef.current) {
            abortControllerRef.current.abort();
        }
        const controller = new AbortController();
        abortControllerRef.current = controller;
        const generation = ++fetchGenerationRef.current;

        setIsLoading(true);
        try {
            const payload = {
                action: "getdetails",
                limit: "1000", // Request all data to handle pagination locally
                upto: "0",
                userEmail: readLoggedInUserEmail(),
            };

            const { data, error } = await postToWorkflow<any>(
                WORKFLOW_ID,
                payload,
                controller.signal
            );

            if (!isMountedRef.current || generation !== fetchGenerationRef.current) return;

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
                setRecords([]);
                return;
            }

            // Map API Response Data (Referencing CRM.tsx robust parsing)
            let parsed: any[] = [];
            if (data && typeof data === 'object' && typeof data.data === 'string') {
                try {
                    parsed = JSON.parse(data.data);
                } catch (e) { console.error("Parse error:", e); }
            } else if (Array.isArray(data)) {
                parsed = data;
            } else if (data && typeof data === 'object' && Array.isArray(data.data)) {
                parsed = data.data;
            } else {
                parsed = data ? [data] : [];
            }

            parsed = parsed.filter((item: any) => item && Object.keys(item).length > 0 && item.rowID);

            const mapped: DoctorAvailabilityRecord[] = parsed.map((item: any) => {
                let timeStr = item.Time || '-';
                if (item.StartTime && item.EndTime) {
                    timeStr = `${item.StartTime} - ${item.EndTime}`;
                }

                return {
                    id: item.DoctorID || '-',
                    rowID: item.rowID,
                    name: item.Name || item.DoctorName || item.doctorname || '-',
                    day: item.Day || item.Weekday || '-',
                    time: timeStr,
                    slotDuration: item.SlotDurationMinutes || item.SlotDuration || '-',
                    capacity: item.CapacityPerSlot || item.Capacity || '-',
                    orgId: item.OrganizationID || item.organisationID || 'Unknown',
                    isActive: item.Is_Active || item.Status || 'Inactive',
                    createdOn: item.CreatedOn || item.Created_On || item.created_on || item.createdOn || '',
                    raw: item,
                };
            });

            setRecords(mapped);

        } catch (err: any) {
            if (err.name === "AbortError") return;
            console.error(err);
        } finally {
            if (isMountedRef.current && generation === fetchGenerationRef.current) {
                setIsLoading(false);
            }
        }
    }, [toast]);

    useEffect(() => {
        isMountedRef.current = true;
        fetchAvailability();
        return () => {
            isMountedRef.current = false;
            if (abortControllerRef.current) {
                abortControllerRef.current.abort();
            }
        };
    }, [fetchAvailability]);

    // Local pagination and filtering logic
    useEffect(() => {
        setCurrentUpto(0);
    }, [debouncedSearchQuery, globalSearchQuery]);

    const isGlobalSearchActive = Boolean(globalSearchQuery.trim());

    const searchHighlight = React.useMemo(() => {
        if (isGlobalSearchActive) return globalSearchQuery.trim();
        if (debouncedSearchQuery.trim()) return debouncedSearchQuery.trim();
        return '';
    }, [isGlobalSearchActive, globalSearchQuery, debouncedSearchQuery]);

    const filteredRecords = React.useMemo(() => {
        let result = isGlobalSearchActive ? (globalSearchResults ?? records) : records;

        if (debouncedSearchQuery) {
            const lowerQ = debouncedSearchQuery.toLowerCase();
            result = result.filter(r => r.name.toLowerCase().includes(lowerQ));
        }

        if (globalSearchQuery.trim()) {
            result = result.filter((r) =>
                matchesGlobalSearch(globalSearchQuery, [
                    r.name,
                    r.day,
                    r.time,
                    r.orgId,
                    r.slotDuration,
                    r.capacity,
                    r.isActive,
                ]),
            );
        }

        // Sort records so newly added (higher rowID or CreatedOn) appears on top
        return [...result].sort((a, b) => {
            const timeA = a.createdOn ? parseDateTime(a.createdOn)?.getTime() : 0;
            const timeB = b.createdOn ? parseDateTime(b.createdOn)?.getTime() : 0;
            if (timeA && timeB && timeA !== timeB) {
                return timeB - timeA;
            }
            const getRowIndex = (rowID?: string): number => {
                if (!rowID) return 0;
                const parts = rowID.split('_');
                return parseInt(parts[parts.length - 1], 10) || 0;
            };
            return getRowIndex(b.rowID) - getRowIndex(a.rowID);
        });
    }, [records, globalSearchResults, isGlobalSearchActive, debouncedSearchQuery, globalSearchQuery]);

    const totalFiltered = filteredRecords.length;
    const hasMoreLocal = currentUpto + rowsPerPage < totalFiltered;
    const currentRecords = filteredRecords.slice(currentUpto, currentUpto + rowsPerPage);

    const handlePageChange = (direction: "next" | "prev") => {
        if (direction === "next" && hasMoreLocal) {
            setCurrentUpto(prev => prev + rowsPerPage);
        } else if (direction === "prev") {
            setCurrentUpto(prev => Math.max(0, prev - rowsPerPage));
        }
    };

    const currentPage = Math.floor(currentUpto / rowsPerPage) + 1;

    // Derived Grouping
    const groupedData = React.useMemo(() => {
        // Sort records so newly added (higher rowID or CreatedOn) appears on top
        const sortedRecords = [...currentRecords].sort((a, b) => {
            const timeA = a.createdOn ? parseDateTime(a.createdOn)?.getTime() : 0;
            const timeB = b.createdOn ? parseDateTime(b.createdOn)?.getTime() : 0;
            if (timeA && timeB && timeA !== timeB) {
                return timeB - timeA;
            }
            const getRowIndex = (rowID?: string): number => {
                if (!rowID) return 0;
                const parts = rowID.split('_');
                return parseInt(parts[parts.length - 1], 10) || 0;
            };
            return getRowIndex(b.rowID) - getRowIndex(a.rowID);
        });

        const groupsMap = new Map<string, DoctorAvailabilityRecord[]>();
        sortedRecords.forEach(record => {
            const key = groupByField === 'name' ? record.name : record.orgId;
            const group = groupsMap.get(key) || [];
            group.push(record);
            groupsMap.set(key, group);
        });
        
        return Array.from(groupsMap.entries()).map(([groupKey, recs]) => ({
            groupKey,
            records: recs
        }));
    }, [currentRecords, groupByField]);

    return (
        <MainLayout activeNavItem="doctor-availability" showTopSearch>
            <GradientHeader 
                title="Doctor Availability for" 
                onNewAppointmentClick={handleOpenNewAppointment}
            />
            <NewAppointmentSheet open={isNewAppointmentOpen} onOpenChange={setIsNewAppointmentOpen} />

            <div className="p-6 h-full flex flex-col overflow-hidden">
                <div className="flex flex-1 flex-col overflow-hidden min-h-0">
                    <div className="bg-card rounded-lg border border-border shadow-sm flex flex-col overflow-hidden flex-1 min-h-0">
                        <div className="flex items-center justify-between px-6 py-4 border-b border-border">
                            <div className="flex items-center gap-4">
                                <h2 className="text-base font-semibold text-foreground">Doctor Availability List</h2>
                                <Button
                                    onClick={() => setIsAddOpen(true)}
                                    className="h-9 px-4 text-sm font-semibold bg-blue-600 hover:bg-blue-700 text-white shadow-sm flex items-center gap-1.5"
                                >
                                    <Plus className="h-4 w-4" />
                                    Add
                                </Button>
                            </div>
                            <div className="flex items-center gap-3">
                                <SearchInput
                                    value={searchQuery}
                                    onChange={setSearchQuery}
                                    placeholder="Search by name"
                                    inputTextClassName="text-base"
                                    inputWidthClassName="w-full min-w-[200px] sm:w-[280px]"
                                    className="sm:max-w-[320px]"
                                />
                                <div className="flex items-center gap-2 text-sm text-muted-foreground mr-2">
                                    <span>Group by</span>
                                    <DropdownMenu>
                                        <DropdownMenuTrigger asChild>
                                            <button className="flex items-center gap-1.5 rounded bg-white px-2.5 py-1.5 border border-border shadow-sm hover:bg-slate-50 transition-colors">
                                                <ListFilter className="h-3.5 w-3.5 text-slate-500" />
                                                <span className="font-semibold text-slate-700 text-xs">
                                                    {groupByField === 'orgId' ? 'Organization' : 'Doctor Name'}
                                                </span>
                                            </button>
                                        </DropdownMenuTrigger>
                                        <DropdownMenuContent align="end" className="w-[160px]">
                                            <DropdownMenuItem
                                                className={cn("text-xs font-medium cursor-pointer", groupByField === 'orgId' && "bg-slate-100")}
                                                onClick={() => {
                                                    setGroupByField('orgId');
                                                }}
                                            >
                                                Organization
                                            </DropdownMenuItem>
                                            <DropdownMenuItem
                                                className={cn("text-xs font-medium cursor-pointer", groupByField === 'name' && "bg-slate-100")}
                                                onClick={() => {
                                                    setGroupByField('name');
                                                }}
                                            >
                                                Doctor Name
                                            </DropdownMenuItem>
                                        </DropdownMenuContent>
                                    </DropdownMenu>
                                </div>
                            </div>
                        </div>

                        <div className="flex-1 overflow-y-auto relative">
                            <table className="w-full min-w-[1024px]">
                                <thead className="sticky top-0 bg-table-header z-10">
                                    <tr className="border-y border-border">
                                        <th className="table-header-cell w-[30%] text-left pl-6 pr-4">
                                            Doctor Info
                                        </th>
                                        <th className="table-header-cell w-[35%] text-left px-4">
                                            Slot Details
                                        </th>
                                        <th className="table-header-cell w-[15%] text-left px-4">
                                            Status
                                        </th>
                                        <th className="table-header-cell w-[20%] text-center px-4">
                                            Actions
                                        </th>
                                    </tr>
                                </thead>
                            <tbody>
                                {groupedData.map((group) => (
                                    <React.Fragment key={group.groupKey}>
                                        <tr className="bg-slate-50/80 border-b border-border">
                                            <td colSpan={4} className="px-6 py-2.5 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                                                {groupByField === 'orgId' ? 'Organization: ' : 'Doctor: '}{' '}
                                                <HighlightText text={group.groupKey} highlight={searchHighlight} />
                                            </td>
                                        </tr>
                                        {group.records.map((row) => (
                                            <tr
                                                key={row.rowID}
                                                className="border-b border-border transition-colors hover:bg-muted/40"
                                            >
                                                <td className="px-6 py-5 align-top">
                                                    <div className="flex flex-col gap-1.5">
                                                        <span className="text-sm font-semibold text-foreground leading-tight">
                                                            <HighlightText text={row.name} highlight={searchHighlight} />
                                                        </span>
                                                        <div className="text-xs text-slate-500 flex items-center gap-1.5 mt-1.5">
                                                            <span className="w-[45px] shrink-0 text-slate-400 font-medium">Day:</span>
                                                            <span className="text-slate-700">
                                                                <HighlightText text={row.day} highlight={searchHighlight} />
                                                            </span>
                                                        </div>
                                                        <div className="text-xs text-slate-500 flex items-center gap-1.5">
                                                            <span className="w-[45px] shrink-0 text-slate-400 font-medium">Time:</span>
                                                            <span className="text-slate-700">
                                                                <HighlightText text={row.time} highlight={searchHighlight} />
                                                            </span>
                                                        </div>
                                                    </div>
                                                </td>
                                                <td className="px-4 py-5 align-top">
                                                    <div className="flex flex-col gap-1.5 mt-[22px]">
                                                        <div className="text-xs text-slate-500 flex items-center gap-1.5">
                                                            <span className="w-[90px] shrink-0 text-slate-400 font-medium">SlotDuration :</span>
                                                            <span className="text-slate-700">
                                                                <HighlightText text={row.slotDuration} highlight={searchHighlight} />
                                                            </span>
                                                        </div>
                                                        <div className="text-xs text-slate-500 flex items-center gap-1.5">
                                                            <span className="w-[90px] shrink-0 text-slate-400 font-medium">Capacity :</span>
                                                            <span className="text-slate-700">
                                                                <HighlightText text={row.capacity} highlight={searchHighlight} />
                                                            </span>
                                                        </div>
                                                    </div>
                                                </td>
                                                <td className="px-4 py-5 align-top">
                                                    <div className="flex flex-col gap-1.5 mt-[22px]">
                                                        <div className="text-xs flex items-center">
                                                            <span className={cn(
                                                                "font-medium",
                                                                row.isActive.toLowerCase() === 'active' || row.isActive.toLowerCase() === 'yes'
                                                                    ? "text-green-600" : "text-slate-600"
                                                            )}>
                                                                <HighlightText text={row.isActive} highlight={searchHighlight} />
                                                            </span>
                                                        </div>
                                                    </div>
                                                </td>
                                                <td className="px-4 py-5 align-top text-center">
                                                    <div className="flex flex-col items-center justify-center gap-2.5 mt-[22px]">
                                                        <Button
                                                            type="button"
                                                            variant="outline"
                                                            size="sm"
                                                            className="btn-coral-outline h-8 w-[70px] text-xs font-semibold"
                                                            onClick={() => {
                                                                setEditRecord(row);
                                                                setIsEditOpen(true);
                                                            }}
                                                        >
                                                            Edit
                                                        </Button>
                                                    </div>
                                                </td>
                                            </tr>
                                        ))}
                                    </React.Fragment>
                                ))}
                            </tbody>
                        </table>

                        {(isLoading || isGlobalSearching) && (
                            <div className="flex justify-center items-center py-12 absolute inset-0 bg-background/50 z-20">
                                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
                            </div>
                        )}
                        {groupedData.length === 0 && !isLoading && !isGlobalSearching && (
                            <div className="text-center py-6 text-base text-muted-foreground">
                                {isGlobalSearchActive
                                    ? `No results for “${globalSearchQuery.trim()}”.`
                                    : 'No doctor availability found.'}
                            </div>
                        )}
                    </div>

                    {/* Pagination Footer */}
                    <div className="flex items-center justify-between px-6 py-4 border-t border-border bg-card">
                        <div className="text-sm text-muted-foreground">
                            {isGlobalSearchActive
                                ? `Showing ${totalFiltered} ${totalFiltered === 1 ? 'record' : 'records'}`
                                : `Showing ${totalFiltered === 0 ? 0 : currentUpto + 1} to ${Math.min(currentUpto + rowsPerPage, totalFiltered)} of ${totalFiltered} records`}
                        </div>
                        <div className="flex items-center gap-4">
                          <div className="flex items-center gap-2 text-sm text-muted-foreground hidden sm:flex">
                            <span>Rows / page</span>
                            <Select
                              value={String(rowsPerPage)}
                              disabled={isGlobalSearchActive}
                              onValueChange={(v) => {
                                setRowsPerPage(Number(v) as (typeof PAGE_SIZES)[number]);
                                setCurrentUpto(0);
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
                                Page {currentPage}
                            </Button>
                            <Button
                                variant="outline"
                                size="sm"
                                onClick={() => handlePageChange("next")}
                                disabled={isGlobalSearchActive || !hasMoreLocal || isLoading || isGlobalSearching}
                            >
                                Next
                            </Button>
                          </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>

            <AddAvailabilityDialog
                open={isAddOpen}
                onOpenChange={setIsAddOpen}
                onSuccess={() => {
                    // Refetch data on successful add
                    setCurrentUpto(0);
                    fetchAvailability();
                }}
            />

            {editRecord && (
                <DoctorAvailabilityEditDialog
                    open={isEditOpen}
                    onOpenChange={setIsEditOpen}
                    recordData={editRecord}
                    onSuccess={() => {
                        // Refetch data on successful edit
                        fetchAvailability();
                    }}
                />
            )}
        </MainLayout>
    );
};

export default DoctorAvailabilityDashboard;
