import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import MainLayout from '@/components/layout/MainLayout';
import GradientHeader from '@/components/header/GradientHeader';
import SearchInput from '@/components/table/SearchInput';
import type { Appointment } from '@/types/appointment';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { MoreVertical, User, FilePenLine } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { postToWorkflow, cleanParsedArray } from '@/lib/api';
import { formatPatientAgeFromRecord } from '@/lib/patientAge';
import { buildPatientNameCoreFromApiItem, formatPatientListName, attachPatientNameSearchPayload } from '@/lib/patientDisplay';
import {
  PATIENTS_LIST_WORKFLOW_ID,
  attachPatientsListPatientFiltersPayload,
} from '@/lib/patientsListWorkflow';
import {
  GLOBAL_SEARCH_WORKFLOW_ID,
  GLOBAL_SEARCH_PATIENT_ACTION,
} from '@/config';
import { extractGlobalSearchRawRows } from '@/lib/globalSearchFilter';
import HighlightText from '@/components/ui/HighlightText';
import NewAppointmentSheet from '@/components/appointments/NewAppointmentSheet';
import ScheduleAppointmentSheet from '@/components/patient/ScheduleAppointmentSheet';
import { useGlobalSearch } from '@/context/GlobalSearchContext';
import { usePatientsPatientFilter } from '@/context/PatientsPatientFilterContext';

const PAGE_SIZES = [10, 20, 50] as const;

const SEARCH_DEBOUNCE_MS = 500;

const Patients = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const { query: globalSearchQuery } = useGlobalSearch();
  const { advancedPatientFilters, listSearchQuery, setListSearchQuery } = usePatientsPatientFilter();
  const [debouncedSearchParams, setDebouncedSearchParams] = useState('');
  const [rowsPerPage, setRowsPerPage] = useState<(typeof PAGE_SIZES)[number]>(50);
  const [isNewAppointmentOpen, setIsNewAppointmentOpen] = useState(false);
  const [editPatientGdid, setEditPatientGdid] = useState<string | null>(null);
  const [isScheduleOpen, setIsScheduleOpen] = useState(false);
  const [selectedAppointment, setSelectedAppointment] = useState<Appointment | null>(null);

  const [patients, setPatients] = useState<Appointment[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [currentUpto, setCurrentUpto] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const isMountedRef = useRef(true);
  const abortControllerRef = useRef<AbortController | null>(null);
  /** Ignore stale responses when search/pagination fires a newer fetch before this one completes. */
  const fetchGenerationRef = useRef(0);

  // -- Global search workflow state --
  const [globalSearchResults, setGlobalSearchResults] = useState<Appointment[] | null>(null);
  const [isGlobalSearching, setIsGlobalSearching] = useState(false);
  const globalSearchAbortRef = useRef<AbortController | null>(null);
  const globalSearchGenerationRef = useRef(0);

  useEffect(() => {
    const t = window.setTimeout(() => {
      setDebouncedSearchParams(listSearchQuery.trim());
    }, SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(t);
  }, [listSearchQuery]);

  // Trigger global search workflow when top search bar query changes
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
        const { data, error } = await postToWorkflow<any>(
          GLOBAL_SEARCH_WORKFLOW_ID,
          { action: GLOBAL_SEARCH_PATIENT_ACTION, searchParams: query },
          controller.signal,
        );

        if (!isMountedRef.current || generation !== globalSearchGenerationRef.current) return;

        if (error) {
          if (error !== 'Request cancelled') {
            console.error('Patient global search workflow error:', error);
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
          if (item.patient && item.patient.name) return item as Appointment;

          let ageStr = formatPatientAgeFromRecord(item as Record<string, unknown>);
          if (ageStr === '-' && item.age) {
            ageStr = String(item.age);
          }

          const title = item.Title || '';
          const nameCore = buildPatientNameCoreFromApiItem(item);
          const rawAdditionalId = item.Patient_ID ?? item.PatientID ?? item.AdditionalPatientID;
          const additionalPatientId =
            rawAdditionalId != null && String(rawAdditionalId).trim() !== ''
              ? String(rawAdditionalId).trim()
              : undefined;

          return {
            id: item.id || String(item.Patient_GDID) || String(item.Deal_ID) || String(i),
            patient: {
              name: nameCore,
              title,
              age: ageStr,
              gender: item.Gender || item.gender || '-',
              gdid: String(item.GDID || item.Patient_GDID || item.gdid || '-'),
              additionalPatientId,
            },
            contact: {
              phone: item.ContactPhoneNumber || item.MobileNo || item.Phone || item.phone || '-',
              email: item.ContactEmailID || item.EmailID || item.email,
            },
            appointment: { type: 'Outpatient', condition: '', number: '', date: '', time: '' },
            scheduledTo: '',
          } as Appointment;
        });

        // Deduplicate records by GDID / id — show API rows as returned
        const seenIds = new Set<string>();
        const uniqueMapped = mapped.filter((item) => {
          const key = item.patient.gdid && item.patient.gdid !== '-' ? `gdid_${item.patient.gdid}` : `id_${item.id}`;
          if (seenIds.has(key)) return false;
          seenIds.add(key);
          return true;
        });

        if (generation === globalSearchGenerationRef.current) {
          setGlobalSearchResults(uniqueMapped);
        }
      } catch (err: any) {
        if (err.name === 'AbortError') return;
        console.error('Patient global search error:', err);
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

  const fetchPatients = useCallback(async (uptoToFetch: number = 0) => {
    if (!isMountedRef.current) return;
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const controller = new AbortController();
    abortControllerRef.current = controller;

    const generation = ++fetchGenerationRef.current;

    setIsLoading(true);
    try {
      const payload: Record<string, unknown> = {
        action: 'fetchAllPatients',
        limit: rowsPerPage,
        upto: uptoToFetch,
      };
      // Split the query into patientName / patientSurname / patientTitle so the
      // backend can filter each DB column correctly. The full raw value is also
      // sent as 'SearchParams' (capital S) to match this backend's expected key.
      attachPatientNameSearchPayload(payload, debouncedSearchParams, 'SearchParams');
      attachPatientsListPatientFiltersPayload(payload, advancedPatientFilters);

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await postToWorkflow<any>(
        PATIENTS_LIST_WORKFLOW_ID,
        payload,
        controller.signal,
      );

      if (!isMountedRef.current) return;
      if (generation !== fetchGenerationRef.current) return;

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
        if (isMountedRef.current && generation === fetchGenerationRef.current) {
          setPatients([]);
          setHasMore(false);
        }
        return;
      }

      if (data) {
        let parsed = [];
        if (Array.isArray(data) && data[0]) {
          const rawPatients = data[0].Patients || data[0].patients;
          if (typeof rawPatients === 'string') {
            try { parsed = JSON.parse(rawPatients); } catch (e) { console.error("Parse error:", e); }
          } else if (Array.isArray(rawPatients)) {
            parsed = rawPatients;
          } else {
            parsed = data;
          }
        } else if (data) {
          parsed = Array.isArray(data) ? data : [data];
        }

        parsed = cleanParsedArray(parsed);

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const mapped = parsed.map((item: any, i: number) => {
          if (item.patient && item.patient.name) return item as Appointment;

          let ageStr = formatPatientAgeFromRecord(item as Record<string, unknown>);
          if (ageStr === '-' && item.age) {
            ageStr = String(item.age);
          }

          const title = item.Title || '';
          const nameCore = buildPatientNameCoreFromApiItem(item);
          const rawAdditionalId = item.Patient_ID ?? item.PatientID ?? item.AdditionalPatientID;
          const additionalPatientId =
            rawAdditionalId != null && String(rawAdditionalId).trim() !== ''
              ? String(rawAdditionalId).trim()
              : undefined;

          return {
            id: item.id || String(item.Patient_GDID) || String(item.Deal_ID) || String(i),
            patient: {
              name: nameCore,
              title,
              age: ageStr,
              gender: item.Gender || item.gender || '-',
              gdid: String(item.GDID || item.Patient_GDID || item.gdid || '-'),
              additionalPatientId,
            },
            contact: {
              phone: item.ContactPhoneNumber || item.MobileNo || item.Phone || item.phone || '-',
              email: item.ContactEmailID || item.EmailID || item.email,
            },
            appointment: { type: 'Outpatient', condition: '', number: '', date: '', time: '' },
            scheduledTo: ''
          } as Appointment;
        });

        if (isMountedRef.current && generation === fetchGenerationRef.current) {
          if (mapped.length > 0) {
            setPatients(mapped);
            setHasMore(mapped.length === rowsPerPage);
            setCurrentUpto(uptoToFetch);
          } else {
            setPatients([]);
            setHasMore(false);
          }
        }
      }
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } catch (err: any) {
      if (err.name === "AbortError") return;
      console.error(err);
      if (isMountedRef.current && generation === fetchGenerationRef.current) {
        setHasMore(false);
      }
    } finally {
      if (isMountedRef.current && generation === fetchGenerationRef.current) {
        setIsLoading(false);
      }
    }
  }, [toast, debouncedSearchParams, advancedPatientFilters, rowsPerPage]);

  useEffect(() => {
    isMountedRef.current = true;
    fetchPatients(0);
    return () => {
      isMountedRef.current = false;
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, [fetchPatients]);

  const handlePageChange = (direction: "next" | "prev") => {
    let newUpto = currentUpto;

    if (direction === "next") {
      newUpto = currentUpto + rowsPerPage;
    } else if (direction === "prev") {
      newUpto = Math.max(0, currentUpto - rowsPerPage);
    }

    if ((direction === "next" && hasMore) || direction === "prev") {
      fetchPatients(newUpto);
    }
  };

  const currentPage = Math.ceil((currentUpto + rowsPerPage) / rowsPerPage);
  const isGlobalSearchActive = Boolean(globalSearchQuery.trim());

  const displayPatients = useMemo(() => {
    if (!globalSearchQuery.trim()) {
      return patients;
    }
    return globalSearchResults ?? [];
  }, [patients, globalSearchQuery, globalSearchResults]);

  const handleOpenNewAppointment = () => {
    setEditPatientGdid(null);
    setIsNewAppointmentOpen(true);
  };

  const resolvePatientGdid = (appt: Appointment): string | null => {
    const gdid = appt.patient.gdid?.trim();
    if (!gdid || gdid === '-') return null;
    return gdid;
  };

  const handleViewPatient360 = (appt: Appointment) => {
    const gdid = resolvePatientGdid(appt);
    if (!gdid) {
      toast({
        title: 'Missing patient ID',
        description: 'This row has no GDID; Patient 360 cannot be opened.',
        variant: 'destructive',
      });
      return;
    }
    navigate(`/patients/${encodeURIComponent(gdid)}`);
  };

  const handleEditPatient = (appt: Appointment) => {
    const gdid = resolvePatientGdid(appt);
    if (!gdid) {
      toast({
        title: 'Missing patient ID',
        description: 'This row has no GDID; the patient cannot be edited.',
        variant: 'destructive',
      });
      return;
    }
    setEditPatientGdid(gdid);
    setIsNewAppointmentOpen(true);
  };

  const searchHighlight = globalSearchQuery.trim() || undefined;

  return (
    <MainLayout activeNavItem="patients">
      <GradientHeader
        title="Patients for"
        onNewAppointmentClick={handleOpenNewAppointment}
      />

      <NewAppointmentSheet
        open={isNewAppointmentOpen}
        onOpenChange={(open) => {
          setIsNewAppointmentOpen(open);
          if (!open) setEditPatientGdid(null);
        }}
        initialPatientGdid={editPatientGdid}
        onPatientSaved={() => {
          void fetchPatients(0);
        }}
        onScheduled={() => {
          void fetchPatients(0);
        }}
      />

      <div className="p-6 h-full flex flex-col overflow-hidden">
        <div className="flex flex-1 flex-col overflow-hidden min-h-0">
          <div className="bg-card rounded-lg border border-border shadow-sm flex flex-col overflow-hidden flex-1 min-h-0">
            <div className="flex items-center justify-between px-6 py-4 border-b border-border">
              <h2 className="text-base font-semibold text-foreground">Patients List</h2>
              <SearchInput
                value={listSearchQuery}
                onChange={setListSearchQuery}
                placeholder="Search by name"
                inputTextClassName="text-base"
                inputWidthClassName="w-full min-w-[200px] sm:w-[280px]"
                className="hidden"
              />
            </div>

            <div className="flex-1 overflow-y-auto">
              <table className="w-full">
                <thead className="sticky top-0 bg-table-header z-10">
                  <tr className="border-y border-border">
                    <th className="table-header-cell w-[260px] text-left">Basic Info</th>
                    <th className="table-header-cell w-[120px] text-left">Patient ID</th>
                    <th className="table-header-cell w-[260px] text-left">Contact Details</th>
                    <th className="table-header-cell w-[140px] text-center">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {displayPatients.map((appt) => (
                    <tr
                      key={appt.id}
                      className="border-b border-border last:border-b-0 hover:bg-muted/50 transition-colors"
                    >
                      <td className="px-6 py-4 align-top">
                        <div className="space-y-0.5">
                          <p
                            className="text-sm font-semibold text-foreground hover:text-coral cursor-pointer hover:underline"
                            onClick={() => handleViewPatient360(appt)}
                          >
                            <HighlightText
                              text={formatPatientListName(appt.patient)}
                              highlight={searchHighlight}
                            />
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {appt.patient.age} | {appt.patient.gender}
                          </p>
                        </div>
                      </td>
                      <td className="px-4 py-4 align-top">
                        <div className="space-y-0.5 text-xs text-muted-foreground">
                          <p>
                            <span className="font-medium text-foreground">GDID&nbsp;</span>
                            <HighlightText text={appt.patient.gdid} highlight={searchHighlight} />
                          </p>
                        </div>
                      </td>
                      <td className="px-4 py-4 align-top">
                        <div className="space-y-1 text-sm text-muted-foreground">
                          <p className="flex items-center gap-2">
                            <span className="font-medium text-foreground">
                              <HighlightText text={appt.contact.phone} highlight={searchHighlight} />
                            </span>
                          </p>
                          {appt.contact.email && (
                            <p className="truncate">
                              <HighlightText text={appt.contact.email} highlight={searchHighlight} />
                            </p>
                          )}
                        </div>
                      </td>
                      <td className="px-6 py-4 align-top text-center">
                        <div
                          className="flex items-center justify-center gap-2"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-8 px-4 text-xs font-semibold border-coral text-coral hover:bg-coral/10"
                            onClick={() => {
                              setSelectedAppointment(appt as Appointment);
                              setIsScheduleOpen(true);
                            }}
                          >
                            Schedule
                          </Button>
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <button
                                type="button"
                                className="flex h-8 w-8 items-center justify-center rounded-full border border-border text-muted-foreground transition-colors hover:bg-muted"
                                aria-label="Patient actions"
                              >
                                <MoreVertical className="h-4 w-4" />
                              </button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-44">
                              <DropdownMenuItem
                                className="cursor-pointer gap-2"
                                onClick={() => handleViewPatient360(appt)}
                              >
                                <User className="h-4 w-4" />
                                View Details
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                className="cursor-pointer gap-2"
                                onClick={() => handleEditPatient(appt)}
                              >
                                <FilePenLine className="h-4 w-4" />
                                Edit
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {(isLoading || isGlobalSearching) && (
                <div className="flex justify-center py-6">
                  <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
                </div>
              )}
              {displayPatients.length === 0 && !isLoading && !isGlobalSearching && (
                <div className="text-center py-6 text-base text-muted-foreground">
                  {globalSearchQuery.trim()
                    ? `No results for “${globalSearchQuery.trim()}”.`
                    : `No patients found${debouncedSearchParams ||
                      advancedPatientFilters.patientName.trim() ||
                      advancedPatientFilters.patientId.trim() ||
                      advancedPatientFilters.phone.trim() ||
                      advancedPatientFilters.email.trim()
                      ? ` for “${[
                        debouncedSearchParams.trim(),
                        advancedPatientFilters.patientName.trim(),
                        advancedPatientFilters.patientId.trim(),
                        advancedPatientFilters.phone.trim(),
                        advancedPatientFilters.email.trim(),
                      ]
                        .filter(Boolean)
                        .join(' · ')}”.`
                      : '.'
                    }`}
                </div>
              )}
            </div>

            <div className="flex items-center justify-between px-6 py-4 border-t border-border bg-card">
              <div className="text-sm text-muted-foreground">
                {displayPatients.length === 1
                  ? 'Showing 1 patient'
                  : `Showing ${displayPatients.length} patients`}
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
                    disabled={isGlobalSearchActive || currentUpto === 0 || isLoading}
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
                    disabled={isGlobalSearchActive || !hasMore || isLoading}
                  >
                    Next
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Schedule Appointment right sheet (from Patients list) */}
        <ScheduleAppointmentSheet
          open={isScheduleOpen}
          appointment={selectedAppointment}
          onOpenChange={(open) => {
            setIsScheduleOpen(open);
            if (!open) {
              setSelectedAppointment(null);
            }
          }}
          onScheduled={() => {
            setIsScheduleOpen(false);
            void fetchPatients(0);
          }}
        />
      </div>
    </MainLayout>
  );
};

export default Patients;

