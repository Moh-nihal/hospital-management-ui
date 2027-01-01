import React, { useState, useEffect, useCallback, useRef } from 'react';
import MainLayout from '@/components/layout/MainLayout';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { postToWorkflow, readLoggedInUserEmail } from '@/lib/api';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import DoctorRegistrationEditDialog from '@/components/doctor/DoctorRegistrationEditDialog';
import GradientHeader from '@/components/header/GradientHeader';
import NewAppointmentSheet from '@/components/appointments/NewAppointmentSheet';
import { useGlobalSearch } from '@/context/GlobalSearchContext';
import { matchesGlobalSearch } from '@/lib/globalSearchFilter';

const WORKFLOW_ID = 'wf-hms-doctorregistration';
const PAGE_SIZES = [10, 20, 50] as const;

type DoctorRecord = {
    id: string;
    rowID: string;
    name: string;
    medDep: string;
    spec: string;
    consultType: string;
    qual: string;
    phone: string;
    email: string;
    desc: string;
    orgId: string;
    isActive: string;
    raw?: any;
};

type GroupedDoctorData = {
    orgId: string;
    records: DoctorRecord[];
};

// Helper functions supporting both old and new workflow response schemas
const getId = (item: any): string => {
    if (item.DoctorID !== undefined && item.DoctorID !== null && String(item.DoctorID).trim() !== '' && String(item.DoctorID).trim() !== '0') {
        return String(item.DoctorID).trim();
    }
    if (item.doctorid !== undefined && item.doctorid !== null && String(item.doctorid).trim() !== '' && String(item.doctorid).trim() !== '0') {
        return String(item.doctorid).trim();
    }
    if (item.NetworkRegistrationID !== undefined && item.NetworkRegistrationID !== null && String(item.NetworkRegistrationID).trim() !== '' && String(item.NetworkRegistrationID).trim() !== '0') {
        return String(item.NetworkRegistrationID).trim();
    }
    if (item.RegistrationID !== undefined && item.RegistrationID !== null && String(item.RegistrationID).trim() !== '') {
        return String(item.RegistrationID).trim();
    }
    if (item.NetworkReferenceID !== undefined && item.NetworkReferenceID !== null && String(item.NetworkReferenceID).trim() !== '') {
        return String(item.NetworkReferenceID).trim();
    }
    if (item.rowID || item.RowID || item.rowId) {
        return String(item.rowID || item.RowID || item.rowId);
    }
    return '-';
};

const getName = (item: any): string => {
    if (item.Name && String(item.Name).trim()) return String(item.Name).trim();
    if (item.DoctorName && String(item.DoctorName).trim()) return String(item.DoctorName).trim();
    if (item.doctorname && String(item.doctorname).trim()) return String(item.doctorname).trim();
    if (item.FullName && String(item.FullName).trim()) return String(item.FullName).trim();
    if (item.NetworkName && String(item.NetworkName).trim()) {
        const parts = [item.Title, item.NetworkName, item.NetworkSurname].filter(p => p && String(p).trim());
        return parts.join(' ').trim();
    }
    return '-';
};

const getMedDep = (item: any): string => {
    const val = item.Department || item.department || item.MedDep || item.medDep || item.Region;
    return (val && String(val).trim()) ? String(val).trim() : '-';
};

const getSpec = (item: any): string => {
    const val = item.Specialization || item.specialization || item.Spec || item.spec;
    return (val && String(val).trim()) ? String(val).trim() : '-';
};

const getConsultType = (item: any): string => {
    if (item.ConsultationType && String(item.ConsultationType).trim()) {
        return String(item.ConsultationType).trim();
    }
    if (item.consultationType && String(item.consultationType).trim()) {
        return String(item.consultationType).trim();
    }
    if (item.Type && String(item.Type).trim()) {
        return String(item.Type).trim();
    }
    if (item.Role && String(item.Role).trim()) {
        return String(item.Role).trim();
    }
    return '-';
};

const getQual = (item: any): string => {
    const val = item.Qualifications || item.Qualification || item.qualifications || item.qualification;
    return (val && String(val).trim()) ? String(val).trim() : '-';
};

const getPhone = (item: any): string => {
    const val = item.PhoneNumber || item.NetworkPhoneNumber || item.phone || item.phonenumber;
    return (val && String(val).trim()) ? String(val).trim() : '-';
};

const getEmail = (item: any): string => {
    const val = item.Email || item.NetworkEmail || item.email;
    return (val && String(val).trim()) ? String(val).trim() : '-';
};

const getDesc = (item: any): string => {
    const val = item.Description || item.description || item.Bio || item.bio || item.desc;
    return (val && String(val).trim()) ? String(val).trim() : '-';
};

const getOrgId = (item: any): string => {
    const val = item.OrganizationID || item.Organisation || item.Organization || item.OrganisationGDID;
    return (val && String(val).trim()) ? String(val).trim() : 'Unknown';
};

const getStatus = (item: any): string => {
    const rawStatus = item.Is_Active ?? item.is_active ?? item.Status ?? item.status;
    if (rawStatus !== undefined && rawStatus !== null && String(rawStatus).trim() !== '') {
        const s = String(rawStatus).trim();
        if (s.toLowerCase() === 'yes' || s.toLowerCase() === 'true' || s === '1') return 'Active';
        if (s.toLowerCase() === 'no' || s.toLowerCase() === 'false' || s === '0') return 'Inactive';
        return s;
    }
    if (item.IsDoctor !== undefined && item.IsDoctor !== null && String(item.IsDoctor).trim() !== '') {
        const isDoc = String(item.IsDoctor).trim().toLowerCase();
        if (isDoc === 'yes' || isDoc === 'true' || isDoc === '1') return 'Active';
        return 'Inactive';
    }
    return 'Inactive';
};

const parseWorkflowResponse = (data: any): any[] => {
    if (!data) return [];
    let parsed: any = null;

    if (typeof data === 'string') {
        try {
            parsed = JSON.parse(data);
        } catch (e) {
            console.error("Parse error:", e);
            return [];
        }
    } else if (typeof data === 'object') {
        const rawString = typeof data.data === 'string' ? data.data : (typeof data.Data === 'string' ? data.Data : null);
        if (rawString) {
            try {
                parsed = JSON.parse(rawString);
            } catch (e) {
                console.error("Parse error:", e);
                return [];
            }
        } else if (Array.isArray(data.data)) {
            parsed = data.data;
        } else if (Array.isArray(data.Data)) {
            parsed = data.Data;
        } else if (Array.isArray(data)) {
            parsed = data;
        } else {
            parsed = [data];
        }
    }

    if (Array.isArray(parsed)) {
        if (parsed.length === 1 && parsed[0]) {
            const innerStr = typeof parsed[0].Data === 'string' ? parsed[0].Data : (typeof parsed[0].data === 'string' ? parsed[0].data : null);
            if (innerStr && !parsed[0].Name && !parsed[0].NetworkName && !parsed[0].DoctorID) {
                try {
                    const inner = JSON.parse(innerStr);
                    if (Array.isArray(inner)) return inner;
                    if (inner && typeof inner === 'object') return [inner];
                } catch {
                    // ignore
                }
            }
        }
        return parsed;
    }

    if (parsed && typeof parsed === 'object') {
        return [parsed];
    }

    return [];
};

const DoctorRegistrationDashboard = () => {
    const { toast } = useToast();
    const { query: globalSearchQuery } = useGlobalSearch();
    const [allRecords, setAllRecords] = useState<DoctorRecord[]>([]);
    const [allFetchedRecords, setAllFetchedRecords] = useState<DoctorRecord[]>([]);
    const [groupedData, setGroupedData] = useState<GroupedDoctorData[]>([]);
    const [isLoading, setIsLoading] = useState(false);
    
    // Pagination states
    const [currentUpto, setCurrentUpto] = useState(0);
    const [rowsPerPage, setRowsPerPage] = useState<(typeof PAGE_SIZES)[number]>(50);
    const [hasMore, setHasMore] = useState(false);
    const [totalRecordsInCurrentPage, setTotalRecordsInCurrentPage] = useState(0);

    // Dialog state
    const [isEditOpen, setIsEditOpen] = useState(false);
    const [isNewAppointmentOpen, setIsNewAppointmentOpen] = useState(false);
    const [editRecord, setEditRecord] = useState<DoctorRecord | null>(null);

    const handleOpenNewAppointment = () => {
        setIsNewAppointmentOpen(true);
    };

    const isMountedRef = useRef(true);
    const abortControllerRef = useRef<AbortController | null>(null);
    const fetchGenerationRef = useRef(0);

    const fetchDoctors = useCallback(async () => {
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
                limit: rowsPerPage.toString(),
                upto: currentUpto.toString(),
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
                setAllRecords([]);
                setHasMore(false);
                setTotalRecordsInCurrentPage(0);
                return;
            }

            // Map API Response Data (supporting both old and new response formats)
            const parsed = parseWorkflowResponse(data).filter(
                (item: any) => item && Object.keys(item).length > 0 && (item.rowID || item.RowID || item.rowId || item.DoctorID || item.doctorid || item.NetworkRegistrationID || item.Name || item.NetworkName)
            );

            const mapped: DoctorRecord[] = parsed.map((item: any) => {
                const id = getId(item);
                const rowId = item.rowID || item.RowID || item.rowId || (id !== '-' ? id : '');
                return {
                    id,
                    rowID: rowId,
                    name: getName(item),
                    medDep: getMedDep(item),
                    spec: getSpec(item),
                    consultType: getConsultType(item),
                    qual: getQual(item),
                    phone: getPhone(item),
                    email: getEmail(item),
                    desc: getDesc(item),
                    orgId: getOrgId(item),
                    isActive: getStatus(item),
                    raw: item,
                };
            });

            setAllRecords(mapped);
            setAllFetchedRecords((prev) => {
                const newMap = new Map(prev.map(r => [r.rowID || r.id, r]));
                mapped.forEach(r => newMap.set(r.rowID || r.id, r));
                return Array.from(newMap.values());
            });
            setTotalRecordsInCurrentPage(mapped.length);
            // If we got exactly ROWS_PER_PAGE, assume there might be more
            setHasMore(mapped.length === rowsPerPage);

        } catch (err: any) {
            if (err.name === "AbortError") return;
            console.error(err);
        } finally {
            if (isMountedRef.current && generation === fetchGenerationRef.current) {
                setIsLoading(false);
            }
        }
    }, [currentUpto, toast, rowsPerPage]);

    useEffect(() => {
        isMountedRef.current = true;
        fetchDoctors();
        return () => {
            isMountedRef.current = false;
            if (abortControllerRef.current) {
                abortControllerRef.current.abort();
            }
        };
    }, [fetchDoctors]);

    // Clear accumulated state on mount
    useEffect(() => {
        setAllFetchedRecords([]);
    }, []);

    useEffect(() => {
        let filteredMapped = allRecords;
        if (globalSearchQuery.trim()) {
            filteredMapped = allFetchedRecords.filter((r) =>
                matchesGlobalSearch(globalSearchQuery, [
                    r.name,
                    r.medDep,
                    r.spec,
                    r.phone,
                    r.email,
                    r.orgId
                ])
            );
        }

        // Sort records so newly registered doctors appear on top (by DoctorID / NetworkRegistrationID or rowID index)
        const sortedRecords = [...filteredMapped].sort((a, b) => {
            const rawIdA = a.raw?.DoctorID ?? a.raw?.doctorid ?? a.raw?.NetworkRegistrationID ?? (a.id !== '-' ? a.id : NaN);
            const rawIdB = b.raw?.DoctorID ?? b.raw?.doctorid ?? b.raw?.NetworkRegistrationID ?? (b.id !== '-' ? b.id : NaN);
            const numA = Number(rawIdA);
            const numB = Number(rawIdB);
            if (!isNaN(numA) && !isNaN(numB) && (numA > 0 || numB > 0)) {
                return numB - numA;
            }
            const getRowIndex = (rowID?: string): number => {
                if (!rowID) return 0;
                const parts = rowID.split('_');
                return parseInt(parts[parts.length - 1], 10) || 0;
            };
            return getRowIndex(b.rowID) - getRowIndex(a.rowID);
        });

        const groupsMap = new Map<string, DoctorRecord[]>();
        sortedRecords.forEach(record => {
            const group = groupsMap.get(record.orgId) || [];
            group.push(record);
            groupsMap.set(record.orgId, group);
        });

        const finalGrouped: GroupedDoctorData[] = Array.from(groupsMap.entries()).map(([orgId, records]) => ({
            orgId,
            records
        }));

        setGroupedData(finalGrouped);
    }, [allRecords, allFetchedRecords, globalSearchQuery]);

    const handlePageChange = (direction: "next" | "prev") => {
        if (direction === "next") {
            setCurrentUpto(prev => prev + rowsPerPage);
        } else if (direction === "prev") {
            setCurrentUpto(prev => Math.max(0, prev - rowsPerPage));
        }
    };

    const currentPage = Math.floor(currentUpto / rowsPerPage) + 1;

    const handleEditClick = async (row: DoctorRecord) => {
        setIsLoading(true);
        try {
            const payload = {
                action: "indidetail",
                rowID: row.rowID,
                userEmail: readLoggedInUserEmail(),
            };

            const { data, error } = await postToWorkflow<any>(
                WORKFLOW_ID,
                payload
            );

            if (error) {
                toast({
                    title: "Error fetching details",
                    description: error,
                    variant: "destructive"
                });
                return;
            }

            const parsed = parseWorkflowResponse(data);
            const detailedRecordRaw = Array.isArray(parsed) ? parsed[0] : parsed;
            
            const enrichedRow: DoctorRecord = {
                ...row,
                raw: detailedRecordRaw ? { ...row.raw, ...detailedRecordRaw } : row.raw
            };
            
            if (detailedRecordRaw) {
                const name = getName(detailedRecordRaw);
                if (name !== '-') enrichedRow.name = name;

                const phone = getPhone(detailedRecordRaw);
                if (phone !== '-') enrichedRow.phone = phone;

                const email = getEmail(detailedRecordRaw);
                if (email !== '-') enrichedRow.email = email;

                const medDep = getMedDep(detailedRecordRaw);
                if (medDep !== '-') enrichedRow.medDep = medDep;

                const consultType = getConsultType(detailedRecordRaw);
                if (consultType !== '-') enrichedRow.consultType = consultType;

                const spec = getSpec(detailedRecordRaw);
                if (spec !== '-') enrichedRow.spec = spec;

                const qual = getQual(detailedRecordRaw);
                if (qual !== '-') enrichedRow.qual = qual;

                const desc = getDesc(detailedRecordRaw);
                if (desc !== '-') enrichedRow.desc = desc;

                const org = getOrgId(detailedRecordRaw);
                if (org !== 'Unknown') enrichedRow.orgId = org;

                const status = getStatus(detailedRecordRaw);
                if (status) enrichedRow.isActive = status;

                const id = getId(detailedRecordRaw);
                if (id !== '-' && (enrichedRow.id === '-' || !enrichedRow.id)) {
                    enrichedRow.id = id;
                }
            }

            if (enrichedRow.raw) {
                // Ensure DoctorRegistrationEditDialog fields are accessible regardless of old or new format
                if (!enrichedRow.raw.ConsultationFee) {
                    enrichedRow.raw.ConsultationFee = enrichedRow.raw['Consultation Fee'] || enrichedRow.raw.Fee || '';
                }
                if (!enrichedRow.raw.DoctorID && (enrichedRow.id !== '-' && enrichedRow.id)) {
                    enrichedRow.raw.DoctorID = enrichedRow.id;
                }
                if (!enrichedRow.raw.Qualifications) {
                    enrichedRow.raw.Qualifications = enrichedRow.raw.Qualification || (enrichedRow.qual !== '-' ? enrichedRow.qual : '');
                }
                if (!enrichedRow.raw.Description) {
                    enrichedRow.raw.Description = enrichedRow.raw.Bio || (enrichedRow.desc !== '-' ? enrichedRow.desc : '');
                }
            }

            setEditRecord(enrichedRow);
            setIsEditOpen(true);
        } catch (err: any) {
            toast({
                title: "Error",
                description: err.message,
                variant: "destructive"
            });
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <MainLayout activeNavItem="doctor-registration" showTopSearch>
            <GradientHeader 
                title="Doctor Registration for" 
                onNewAppointmentClick={handleOpenNewAppointment}
            />
            <NewAppointmentSheet open={isNewAppointmentOpen} onOpenChange={setIsNewAppointmentOpen} />

            <div className="p-6 h-full flex flex-col overflow-hidden">
                <div className="flex flex-1 flex-col overflow-hidden min-h-0">
                    <div className="bg-card rounded-lg border border-border shadow-sm flex flex-col overflow-hidden flex-1 min-h-0">
                        <div className="flex items-center justify-between px-6 py-4 border-b border-border">
                            <h2 className="text-base font-semibold text-foreground">Doctor Registration List</h2>
                            <div className="flex items-center gap-3">
                                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                                    <span>Group by</span>
                                    <div className="flex items-center gap-1 rounded bg-white px-2 py-1 border border-border shadow-sm">
                                        <span className="font-medium text-slate-700 text-xs">Organization</span>
                                        <button type="button" className="text-slate-400 hover:text-slate-700 font-bold ml-1 text-xs px-1">×</button>
                                    </div>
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
                                        <th className="table-header-cell w-[50%] text-left px-4">
                                            Professional Credentials
                                        </th>
                                        <th className="table-header-cell w-[20%] text-center px-4">
                                            Actions
                                        </th>
                                    </tr>
                                </thead>
                            <tbody>
                                {groupedData.map((group) => (
                                    <React.Fragment key={group.orgId}>
                                        <tr className="bg-slate-50/80 border-b border-border">
                                            <td colSpan={3} className="px-6 py-2.5 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                                                Organization: {group.orgId}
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
                                                            {row.name}
                                                        </span>
                                                        <div className="text-xs text-slate-500 flex items-center gap-1.5 mt-1.5">
                                                            <span className="w-[130px] shrink-0 text-slate-400 font-medium">Med.Dep :</span>
                                                            <span className="text-slate-700">{row.medDep}</span>
                                                        </div>
                                                        <div className="text-xs text-slate-500 flex items-center gap-1.5">
                                                            <span className="w-[130px] shrink-0 text-slate-400 font-medium">Spec :</span>
                                                            <span className="text-slate-700">{row.spec}</span>
                                                        </div>
                                                        <div className="text-xs text-slate-500 flex items-center gap-1.5">
                                                            <span className="w-[130px] shrink-0 text-slate-400 font-medium">Consultationtype :</span>
                                                            <span className="text-slate-700">{row.consultType}</span>
                                                        </div>
                                                        <div className="text-xs text-slate-500 flex items-center gap-1.5">
                                                            <span className="w-[130px] shrink-0 text-slate-400 font-medium">Status :</span>
                                                            <span className={cn(
                                                                "font-medium",
                                                                row.isActive.toLowerCase() === 'active' || row.isActive.toLowerCase() === 'yes' 
                                                                    ? "text-green-600" : "text-slate-600"
                                                            )}>
                                                                {row.isActive}
                                                            </span>
                                                        </div>
                                                    </div>
                                                </td>
                                                <td className="px-4 py-5 align-top">
                                                    <div className="flex flex-col gap-1.5">
                                                        <div className="h-5"></div>
                                                        <div className="text-xs text-slate-500 flex items-center gap-1.5 mt-1.5">
                                                            <span className="w-[130px] shrink-0 text-slate-400 font-medium">Qualification :</span>
                                                            <span className="text-slate-700">{row.qual}</span>
                                                        </div>
                                                        <div className="text-xs text-slate-500 flex items-center gap-1.5">
                                                            <span className="w-[130px] shrink-0 text-slate-400 font-medium">Phone Number :</span>
                                                            <span className="text-slate-700">{row.phone}</span>
                                                        </div>
                                                        <div className="text-xs text-slate-500 flex items-center gap-1.5">
                                                            <span className="w-[130px] shrink-0 text-slate-400 font-medium">Email :</span>
                                                            <span className="text-slate-900 font-medium break-all">{row.email}</span>
                                                        </div>
                                                        <div className="text-xs text-slate-500 flex items-center gap-1.5">
                                                            <span className="w-[130px] shrink-0 text-slate-400 font-medium">Desc :</span>
                                                            <span className="text-slate-700">{row.desc}</span>
                                                        </div>
                                                    </div>
                                                </td>
                                                <td className="px-4 py-5 align-top text-center">
                                                     <div className="flex flex-col items-center justify-center gap-2.5 mt-[28px]">
                                                         <Button
                                                             type="button"
                                                             variant="outline"
                                                             size="sm"
                                                             className="btn-coral-outline h-8 w-[70px] text-xs font-semibold"
                                                             onClick={() => handleEditClick(row)}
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
                        
                        {isLoading && (
                            <div className="flex justify-center items-center py-12 absolute inset-0 bg-background/50 z-20">
                                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
                            </div>
                        )}
                        {groupedData.length === 0 && !isLoading && (
                            <div className="text-center py-6 text-base text-muted-foreground">
                                No doctors found.
                            </div>
                        )}
                    </div>

                    {/* Pagination Footer */}
                    <div className="flex items-center justify-between px-6 py-4 border-t border-border bg-card">
                        <div className="text-sm text-muted-foreground">
                            Showing {totalRecordsInCurrentPage === 0 ? 0 : currentUpto + 1} to {currentUpto + totalRecordsInCurrentPage} records
                        </div>
                        <div className="flex items-center gap-4">
                          <div className="flex items-center gap-2 text-sm text-muted-foreground hidden sm:flex">
                            <span>Rows / page</span>
                            <Select
                              value={String(rowsPerPage)}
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
                                disabled={currentUpto === 0 || isLoading}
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
                                disabled={!hasMore || isLoading}
                            >
                                Next
                            </Button>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    </div>

    {editRecord && (
                <DoctorRegistrationEditDialog
                    open={isEditOpen}
                    onOpenChange={setIsEditOpen}
                    recordData={editRecord}
                    onSuccess={() => {
                        fetchDoctors();
                    }}
                />
            )}
        </MainLayout>
    );
};

export default DoctorRegistrationDashboard;
