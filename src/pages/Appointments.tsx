import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useToast } from '@/hooks/use-toast';
import { postToWorkflow, cleanParsedArray } from '@/lib/api';
import {
  APPOINTMENT_FETCH_WORKFLOW_ID,
  GLOBAL_SEARCH_WORKFLOW_ID,
  GLOBAL_SEARCH_TODAYS_APPOINTMENT_ACTION,
  GLOBAL_SEARCH_APPOINTMENT_ACTION,
  GLOBAL_SEARCH_VISITED_APPOINTMENT_ACTION,
  KIOSK_REDIRECT_WORKFLOW_ID,
} from '@/config';
import { getJwtToken, getRefreshToken, getCurrentUser } from '@/lib/authService';
import {
  attachPatientNameSearchPayload,
  buildPatientNameCoreFromApiItem,
  formatPatientListName,
  stripPatientTitlePrefix,
} from '@/lib/patientDisplay';
import {
  attachAppointmentsAdvancedFilterPayload,
  emptyAppointmentsAdvancedFilterValues,
} from '@/lib/appointmentsListWorkflow';
import { useAppointmentsAdvancedFilter } from '@/context/AppointmentsAdvancedFilterContext';
import { useGlobalSearch } from '@/context/GlobalSearchContext';
import { extractGlobalSearchRawRows, matchesGlobalSearch } from '@/lib/globalSearchFilter';
import {
  fetchIndentsForDeal,
  parseIndentsFromGetIndentsResponse,
  fetchIndentDetails,
  parseGetIndentDetailsResponse,
} from '@/lib/indentWorkflow';
import { normalizeSchedulingAppointmentType } from '@/lib/appointmentTypes';
import type { ServiceIndent, IndentHeader, IndentItem } from '@/types/indent';
import SelectIndentDialog from '@/components/appointments/SelectIndentDialog';
import IndentDetailsDialog from '@/components/appointments/IndentDetailsDialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { formatPatientAgeFromRecord } from '@/lib/patientAge';
import MainLayout from '@/components/layout/MainLayout';
import GradientHeader from '@/components/header/GradientHeader';
import {
  fetchHeaderDetails,
  getCachedHeaderDetails,
  getHeaderOrganizationGdid,
} from '@/lib/headerWorkflow';
import Tabs from '@/components/table/Tabs';
import SearchInput from '@/components/table/SearchInput';
import AppointmentTable from '@/components/table/AppointmentTable';
import NewAppointmentSheet from '@/components/appointments/NewAppointmentSheet';
import AddVitalsDialog from '@/components/appointments/AddVitalsDialog';
import IPAdmissionDialog from '@/components/dialogs/IPAdmissionDialog';
import type { Appointment } from '@/types/appointment';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

const tabs = [
  { id: 'scheduled', label: 'Scheduled' },
  { id: 'visited', label: 'Visited' },
];

const PAGE_SIZES = [10, 20, 50] as const;
const SEARCH_DEBOUNCE_MS = 500;

/**
 * The workflow returns the kiosk link without a scheme (e.g. `host/app/kiosk/pod1/?token=`).
 * Use its path exactly as returned and only make the link absolute.
 */
function normalizeKioskUrl(urlStr: string): string {
  const url = urlStr.trim();
  if (/^https?:\/\//i.test(url)) {
    return url;
  }
  if (url.startsWith('//')) {
    return `${window.location.protocol}${url}`;
  }
  if (url.startsWith('/')) {
    return `${window.location.origin}${url}`;
  }
  return `https://${url}`;
}

function extractKioskRedirectUrl(data: unknown): string | null {
  if (!data) return null;

  let candidate: unknown = data;

  if (typeof candidate === 'string') {
    const trimmed = candidate.trim();
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      try {
        candidate = JSON.parse(trimmed);
      } catch {
        candidate = trimmed;
      }
    } else {
      candidate = trimmed;
    }
  }

  if (Array.isArray(candidate)) {
    for (const item of candidate) {
      const u = extractKioskRedirectUrl(item);
      if (u) return u;
    }
    return null;
  }

  if (typeof candidate === 'object' && candidate !== null) {
    const obj = candidate as Record<string, unknown>;
    const val = obj.url ?? obj.URL ?? obj.Url ?? obj.redirectUrl ?? obj.kioskUrl;
    if (typeof val === 'string' && val.trim()) {
      return normalizeKioskUrl(val.trim());
    }
  }

  if (typeof candidate === 'string' && candidate.trim()) {
    if (candidate.includes('.') || candidate.includes('/')) {
      return normalizeKioskUrl(candidate.trim());
    }
  }

  return null;
}

export interface AppointmentsProps {
  forceTab?: string;
}

const Appointments = ({ forceTab }: AppointmentsProps = {}) => {
  const { advancedFilters, setAdvancedFilters, listSearchQuery, setListSearchQuery, activeTab: contextTab, setActiveTab } =
    useAppointmentsAdvancedFilter();
  const activeTab = forceTab ?? (contextTab === 'today' ? 'scheduled' : contextTab);
  const { query: globalSearchQuery } = useGlobalSearch();
  const [isIpAdmissionOpen, setIsIpAdmissionOpen] = useState(false);
  const [ipAdmissionAppointment, setIpAdmissionAppointment] = useState<Appointment | null>(null);
  const [isAddVitalsOpen, setIsAddVitalsOpen] = useState(false);
  const [vitalsAppointment, setVitalsAppointment] = useState<Appointment | null>(null);
  const [isNewAppointmentOpen, setIsNewAppointmentOpen] = useState(false);
  const [viewIndentLoadingDealId, setViewIndentLoadingDealId] = useState<string | null>(null);
  const [kioskLoadingDealId, setKioskLoadingDealId] = useState<string | null>(null);
  const [indentSelectOpen, setIndentSelectOpen] = useState(false);
  const [indentDialogAppt, setIndentDialogAppt] = useState<Appointment | null>(null);
  const [indentDialogList, setIndentDialogList] = useState<ServiceIndent[]>([]);
  const [indentDetailsOpen, setIndentDetailsOpen] = useState(false);
  const [indentDetailsLoading, setIndentDetailsLoading] = useState(false);
  const [detailsHeader, setDetailsHeader] = useState<IndentHeader | null>(null);
  const [detailsItems, setDetailsItems] = useState<IndentItem[]>([]);
  const [detailsAppt, setDetailsAppt] = useState<Appointment | null>(null);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [appointmentToDelete, setAppointmentToDelete] = useState<Appointment | null>(null);

  const navigate = useNavigate();
  const location = useLocation();
  const { toast } = useToast();

  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [allFetchedAppointments, setAllFetchedAppointments] = useState<Appointment[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [currentUpto, setCurrentUpto] = useState(0);
  const [hasMore, setHasMore] = useState(true);

  const isMountedRef = useRef(true);
  const abortControllerRef = useRef<AbortController | null>(null);
  const viewIndentAbortRef = useRef<AbortController | null>(null);
  const detailsAbortRef = useRef<AbortController | null>(null);
  /** Offset where a fetch returned no rows — disables Next after a full last page. */
  const noMoreAtUptoRef = useRef<number | null>(null);

  const [debouncedListSearch, setDebouncedListSearch] = useState('');
  const [rowsPerPage, setRowsPerPage] = useState<(typeof PAGE_SIZES)[number]>(50);

  // -- Global search workflow state (Today's Appointments & Appointments) --
  const [globalSearchResults, setGlobalSearchResults] = useState<Appointment[] | null>(null);
  const [isGlobalSearching, setIsGlobalSearching] = useState(false);
  const globalSearchAbortRef = useRef<AbortController | null>(null);
  const globalSearchGenerationRef = useRef(0);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedListSearch(listSearchQuery.trim());
    }, SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [listSearchQuery]);

  // Trigger global search workflow when the top search bar has a query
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
      // Abort any in-flight global search
      globalSearchAbortRef.current?.abort();
      const controller = new AbortController();
      globalSearchAbortRef.current = controller;

      setIsGlobalSearching(true);
      try {
        const isTodaySearch = forceTab === 'today';
        const isVisitedSearch = !isTodaySearch && activeTab === 'visited';
        const searchPayload: Record<string, unknown> = {
          action: isTodaySearch
            ? GLOBAL_SEARCH_TODAYS_APPOINTMENT_ACTION
            : isVisitedSearch
            ? GLOBAL_SEARCH_VISITED_APPOINTMENT_ACTION
            : GLOBAL_SEARCH_APPOINTMENT_ACTION,
          searchParams: query,
        };

        if (isTodaySearch) {
          const d = new Date();
          const day = String(d.getDate()).padStart(2, '0');
          const month = String(d.getMonth() + 1).padStart(2, '0');
          const year = d.getFullYear();
          const dateStr = `${day}-${month}-${year}`;
          searchPayload.CreatedOnFrom = `${dateStr} 00:00:00`;
          searchPayload.CreatedOnTo = `${dateStr} 23:59:59`;
          searchPayload.createdonfromcol = 'ScheduledOn';
          searchPayload.createdontocol = 'ScheduledOn';
        }

        const { data, error } = await postToWorkflow<any>(
          GLOBAL_SEARCH_WORKFLOW_ID,
          searchPayload,
          controller.signal,
        );

        if (!isMountedRef.current || generation !== globalSearchGenerationRef.current) return;

        if (error) {
          if (error !== 'Request cancelled') {
            console.error('Global search workflow error:', error);
          }
          setGlobalSearchResults([]);
          return;
        }

        if (!data) {
          setGlobalSearchResults([]);
          return;
        }

        const rawRows = extractGlobalSearchRawRows(data);
        const parsed = cleanParsedArray(rawRows);

        const mapped = parsed.map((item: any, i: number) => {
          const ageStr = formatPatientAgeFromRecord(item as Record<string, unknown>);

          let date = '-';
          let time = '-';
          const scheduledOrVisitedDate = item.ScheduledOn || item.VisitedOn || item.AppointmentDate;
          if (scheduledOrVisitedDate) {
            const parts = String(scheduledOrVisitedDate).split(' ');
            if (parts.length >= 2) {
              date = parts[0];
              time = parts[1];
            } else {
              date = String(scheduledOrVisitedDate);
            }
          }

          const rawApptType = String(item.AppointmentType ?? 'Outpatient').trim();
          const normalizedApptType = normalizeSchedulingAppointmentType(rawApptType);
          const prefix = normalizedApptType.toLowerCase() === 'inpatient' ? 'IP' : 'OP';
          const dealIdStr =
            item.Deal_ID != null && String(item.Deal_ID).trim() !== ''
              ? String(item.Deal_ID).trim()
              : '';
          const ipNo = item.IPNumber ?? item.ipNumber ?? item.IP_Number;
          const ipStr = ipNo != null && String(ipNo).trim() !== '' ? String(ipNo).trim() : '';
          const opNo = item.OPNumber ?? item.opNumber ?? item.OP_Number;
          const opStr = opNo != null && String(opNo).trim() !== '' ? String(opNo).trim() : '';
          const rawNum =
            item.ipOpNumber ??
            item.IP_OP_Number ??
            item.IPOPNumber ??
            item.Number ??
            item.number ??
            item.AppointmentNumber;
          const rawNumStr =
            rawNum != null && String(rawNum).trim() !== '' && String(rawNum).trim() !== '-'
              ? String(rawNum).trim()
              : '';

          let numberStr = '';
          if (rawNumStr) {
            numberStr = rawNumStr;
          } else if (normalizedApptType.toLowerCase() === 'inpatient' && ipStr) {
            numberStr = `IP:${ipStr}`;
          } else if (normalizedApptType.toLowerCase() !== 'inpatient' && opStr) {
            numberStr = `OP:${opStr}`;
          } else if (dealIdStr) {
            numberStr = `${prefix}:${dealIdStr}`;
          } else if (item.ConsolidateBillNumber) {
            numberStr = `${prefix}:${item.ConsolidateBillNumber}`;
          } else if (ipStr) {
            numberStr = `IP:${ipStr}`;
          } else if (opStr) {
            numberStr = `OP:${opStr}`;
          }

          const titleRaw = item.Title != null && String(item.Title).trim() !== '' ? String(item.Title).trim() : '';
          const rawAdditionalId = item.Patient_ID ?? item.PatientID ?? item.AdditionalPatientID;
          const additionalPatientId =
            rawAdditionalId != null && String(rawAdditionalId).trim() !== ''
              ? String(rawAdditionalId).trim()
              : undefined;
          return {
            id: item.Deal_ID ? String(item.Deal_ID) : (item.rowID || String(i)),
            patient: {
              name: buildPatientNameCoreFromApiItem(item as Record<string, unknown>),
              title: titleRaw,
              age: ageStr,
              gender: item.Gender || '-',
              gdid: String(item.Patient_GDID || '-'),
              additionalPatientId,
            },
            contact: {
              phone: item.ContactPhoneNumber || item.MobileNo || item.Phone || item.phone || '-',
              email: item.ContactEmailID || item.EmailID || item.email,
            },
            appointment: {
              type: normalizedApptType,
              condition: item.AppointmentSummary || item.Details || item.details || item.ClinicalInfo || item.ReasonForVisit || '',
              number: numberStr,
              date,
              time,
            },
            scheduledTo: item.RefferedTo_NetworkName || item.RefferedToFullName || '',
            indentStatus:
              item.IndentStatus !== undefined &&
                item.IndentStatus !== null &&
                item.IndentStatus !== ''
                ? String(item.IndentStatus)
                : undefined,
          } as Appointment;
        });

        // Deduplicate records by Deal ID / id — show API rows as returned
        const seenIds = new Set<string>();
        const uniqueMapped = mapped.filter((item) => {
          const key = `appt_${item.id}`;
          if (seenIds.has(key)) return false;
          seenIds.add(key);
          return true;
        });

        // Filter by search query so only matching appointments are shown (like CRM)
        const filtered = uniqueMapped.filter((item) => {
          const patientFullName = `${item.patient?.title ? `${item.patient.title} ` : ''}${item.patient?.name || ''}`.trim();
          return matchesGlobalSearch(query, [
            patientFullName,
            item.patient?.name,
            item.patient?.title,
            item.patient?.gdid,
            item.patient?.additionalPatientId,
            item.contact?.phone,
            item.contact?.email,
            item.appointment?.number,
            item.appointment?.condition,
            item.appointment?.type,
            item.scheduledTo,
            item.id,
            item.indentStatus,
          ]);
        });

        if (generation === globalSearchGenerationRef.current) {
          setGlobalSearchResults(filtered);
        }
      } catch (err: any) {
        if (err.name === 'AbortError') return;
        console.error('Global search error:', err);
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
  }, [forceTab, activeTab, globalSearchQuery]);

  const fetchAppointments = useCallback(async (tab: string, uptoToFetch: number = 0, search: string = '', silent: boolean = false) => {
    if (!isMountedRef.current) return;
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const controller = new AbortController();
    abortControllerRef.current = controller;

    if (!silent) {
      setIsLoading(true);
    }
    try {
      let actionParam = 'getScheduledAppointments';
      if (tab === 'today') {
        actionParam = 'getTodayAppointments';
      } else if (tab === 'visited') {
        actionParam = 'getVisitedAppointments';
      }

      const cleanPatientFilter = advancedFilters.patientName
        .replace(/\s*\((?:OP|IP|op|ip)\s*:[^)]*\)/gi, '')
        .trim();
      const effectiveSearch = search.trim() || cleanPatientFilter;

      const payload: Record<string, unknown> = {
        action: actionParam,
        limit: rowsPerPage,
        upto: uptoToFetch,
        searchParams: effectiveSearch,
      };
      // Also split the query into patientName / patientSurname / patientTitle
      // so the backend can filter each DB column individually.
      if (effectiveSearch) {
        attachPatientNameSearchPayload(payload, effectiveSearch);
      }

      // For the "today" tab, always restrict to today's date.
      // For the "scheduled" tab, only default to today's date when NO advanced
      // filter is active.  When an advanced filter is applied (e.g. Type only),
      // the date range should come from the filter itself — omitting it when the
      // user didn't select a date so that ALL matching records are returned.
      const hasActiveAdvancedFilter =
        advancedFilters.patientName.trim() !== '' ||
        advancedFilters.appointmentType.trim() !== '' ||
        advancedFilters.doctorName.trim() !== '' ||
        (advancedFilters.createdDateFrom.trim() !== '' && advancedFilters.createdDateTo.trim() !== '');

      if (tab === 'today' || (actionParam === 'getScheduledAppointments' && !hasActiveAdvancedFilter)) {
        const d = new Date();
        const day = String(d.getDate()).padStart(2, '0');
        const month = String(d.getMonth() + 1).padStart(2, '0');
        const year = d.getFullYear();
        const dateStr = `${day}-${month}-${year}`;
        payload.CreatedOnFrom = `${dateStr} 00:00:00`;
        payload.CreatedOnTo = `${dateStr} 23:59:59`;
        payload.createdonfromcol = 'ScheduledOn';
        payload.createdontocol = 'ScheduledOn';
      }

      attachAppointmentsAdvancedFilterPayload(payload, advancedFilters, {
        listTab: tab === 'visited' ? 'visited' : tab === 'today' ? 'today' : 'scheduled',
      });

      const { data, error } = await postToWorkflow<any>(
        APPOINTMENT_FETCH_WORKFLOW_ID,
        payload,
        controller.signal,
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
          setAppointments([]);
          if (uptoToFetch === 0) setAllFetchedAppointments([]);
          setHasMore(false);
        }
        return;
      }

      if (data) {
        let parsed = [];
        if (Array.isArray(data) && data[0]) {
          const hasResponseNoData =
            String(data[0].response || data[0].Response || '').toLowerCase().includes('no data found') ||
            String(data[0].status || data[0].Status || '').toLowerCase() === 'no data found';

          if (hasResponseNoData) {
            parsed = [];
          } else {
            const rawAppointments = tab === 'visited'
              ? (data[0].VisitedAppointments || data[0].visitedAppointments)
              : (data[0].Appointments || data[0].appointments || data[0].TodayAppointments || data[0].todayAppointments);

            if (rawAppointments !== undefined && rawAppointments !== null) {
              if (typeof rawAppointments === 'string') {
                try { parsed = JSON.parse(rawAppointments); } catch (e) { console.error("Parse error:", e); }
              } else if (Array.isArray(rawAppointments)) {
                parsed = rawAppointments;
              } else {
                parsed = [];
              }
            } else {
              // If rawAppointments is absent, check if data represents the list of appointments itself
              if (data[0].PatientName || data[0].Patient_GDID || data[0].Deal_ID) {
                parsed = data;
              } else {
                parsed = [];
              }
            }
          }

          // Today's appointments are no longer hidden from the Scheduled tab
        } else if (data) {
          parsed = Array.isArray(data) ? data : [data];
        }

        parsed = cleanParsedArray(parsed);

        const mapped = parsed.map((item: any, i: number) => {
          const ageStr = formatPatientAgeFromRecord(item as Record<string, unknown>);

          let date = '-';
          let time = '-';
          const scheduledOrVisitedDate = item.ScheduledOn || item.VisitedOn || item.AppointmentDate;
          if (scheduledOrVisitedDate) {
            const parts = String(scheduledOrVisitedDate).split(' ');
            if (parts.length >= 2) {
              date = parts[0];
              time = parts[1];
            } else {
              date = String(scheduledOrVisitedDate);
            }
          }

          const rawApptType = String(item.AppointmentType ?? 'Outpatient').trim();
          const normalizedApptType = normalizeSchedulingAppointmentType(rawApptType);
          const prefix = normalizedApptType.toLowerCase() === 'inpatient' ? 'IP' : 'OP';
          const dealIdStr =
            item.Deal_ID != null && String(item.Deal_ID).trim() !== ''
              ? String(item.Deal_ID).trim()
              : '';
          const ipNo = item.IPNumber ?? item.ipNumber ?? item.IP_Number;
          const ipStr = ipNo != null && String(ipNo).trim() !== '' ? String(ipNo).trim() : '';
          const opNo = item.OPNumber ?? item.opNumber ?? item.OP_Number;
          const opStr = opNo != null && String(opNo).trim() !== '' ? String(opNo).trim() : '';
          const rawNum =
            item.ipOpNumber ??
            item.IP_OP_Number ??
            item.IPOPNumber ??
            item.Number ??
            item.number ??
            item.AppointmentNumber;
          const rawNumStr =
            rawNum != null && String(rawNum).trim() !== '' && String(rawNum).trim() !== '-'
              ? String(rawNum).trim()
              : '';

          let numberStr = '';
          if (rawNumStr) {
            numberStr = rawNumStr;
          } else if (normalizedApptType.toLowerCase() === 'inpatient' && ipStr) {
            numberStr = `IP:${ipStr}`;
          } else if (normalizedApptType.toLowerCase() !== 'inpatient' && opStr) {
            numberStr = `OP:${opStr}`;
          } else if (dealIdStr) {
            numberStr = `${prefix}:${dealIdStr}`;
          } else if (item.ConsolidateBillNumber) {
            numberStr = `${prefix}:${item.ConsolidateBillNumber}`;
          } else if (ipStr) {
            numberStr = `IP:${ipStr}`;
          } else if (opStr) {
            numberStr = `OP:${opStr}`;
          }

          const titleRaw = item.Title != null && String(item.Title).trim() !== '' ? String(item.Title).trim() : '';
          const rawAdditionalId = item.Patient_ID ?? item.PatientID ?? item.AdditionalPatientID;
          const additionalPatientId =
            rawAdditionalId != null && String(rawAdditionalId).trim() !== ''
              ? String(rawAdditionalId).trim()
              : undefined;
          return {
            id: item.Deal_ID ? String(item.Deal_ID) : (item.rowID || String(i)),
            patient: {
              name: buildPatientNameCoreFromApiItem(item as Record<string, unknown>),
              title: titleRaw,
              age: ageStr,
              gender: item.Gender || '-',
              gdid: String(item.Patient_GDID || '-'),
              additionalPatientId,
            },
            contact: {
              phone: item.ContactPhoneNumber || item.MobileNo || item.Phone || item.phone || '-',
              email: item.ContactEmailID || item.EmailID || item.email,
            },
            appointment: {
              type: normalizedApptType,
              condition: item.AppointmentSummary || item.Details || item.details || item.ClinicalInfo || item.ReasonForVisit || '',
              number: numberStr,
              date: date,
              time: time,
            },
            scheduledTo: item.RefferedTo_NetworkName || item.RefferedToFullName || '',
            indentStatus:
              item.IndentStatus !== undefined &&
                item.IndentStatus !== null &&
                item.IndentStatus !== ''
                ? String(item.IndentStatus)
                : undefined,
          } as Appointment;
        });

        if (isMountedRef.current) {
          if (mapped.length > 0) {
            setAppointments(mapped);
            setAllFetchedAppointments((prev) => {
              const newMap = new Map(prev.map(a => [a.id, a]));
              mapped.forEach((a: Appointment) => {
                newMap.set(a.id, a);
              });
              return Array.from(newMap.values());
            });
            setCurrentUpto(uptoToFetch);
            const nextOffset = uptoToFetch + rowsPerPage;
            const pageIsFull = mapped.length === rowsPerPage;
            const knownEnd =
              noMoreAtUptoRef.current !== null && nextOffset >= noMoreAtUptoRef.current;
            setHasMore(pageIsFull && !knownEnd);
          } else if (uptoToFetch > 0) {
            noMoreAtUptoRef.current = uptoToFetch;
            setHasMore(false);
            const prevUpto = Math.max(0, uptoToFetch - rowsPerPage);
            void fetchAppointments(tab, prevUpto, search);
          } else {
            setAppointments([]);
            setAllFetchedAppointments([]);
            setHasMore(false);
            setCurrentUpto(0);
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
      if (isMountedRef.current && !silent) {
        setIsLoading(false);
      }
    }
  }, [toast, advancedFilters, rowsPerPage]);

  // Sync the context tab: if forceTab is set, force the context tab to it.
  // If forceTab is not set, ensure contextTab is one of the valid tabs (not 'today').
  useEffect(() => {
    if (forceTab) {
      setActiveTab(forceTab);
    } else if (contextTab === 'today') {
      setActiveTab('scheduled');
    }
  }, [forceTab, contextTab, setActiveTab]);

  useEffect(() => {
    isMountedRef.current = true;
    noMoreAtUptoRef.current = null;
    setCurrentUpto(0);
    setAppointments([]);
    setAllFetchedAppointments([]);
    fetchAppointments(activeTab, 0, debouncedListSearch);
    return () => {
      isMountedRef.current = false;
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      viewIndentAbortRef.current?.abort();
      detailsAbortRef.current?.abort();
    };
  }, [activeTab, debouncedListSearch, fetchAppointments]);

  const handlePageChange = (direction: "next" | "prev") => {
    let newUpto = currentUpto;

    if (direction === "next") {
      newUpto = currentUpto + rowsPerPage;
    } else if (direction === "prev") {
      newUpto = Math.max(0, currentUpto - rowsPerPage);
    }

    if ((direction === "next" && hasMore) || (direction === "prev" && currentUpto > 0)) {
      fetchAppointments(activeTab, newUpto, debouncedListSearch);
    }
  };

  const currentDisplayPage = Math.ceil((currentUpto + rowsPerPage) / rowsPerPage);
  const isGlobalSearchActive = Boolean(globalSearchQuery.trim());
  const isPatientFilterActive = Boolean(advancedFilters.patientName.trim());

  const displayAppointments = useMemo(() => {
    let list = appointments;
    if (globalSearchQuery.trim()) {
      list = globalSearchResults ?? [];
    }
    if (advancedFilters.patientName.trim()) {
      const tokens = advancedFilters.patientName
        .split(',')
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean);
      if (tokens.length > 0) {
        list = list.filter((appt) => {
          const full = formatPatientListName(appt.patient).toLowerCase();
          const core = (appt.patient?.name || '').toLowerCase();
          const gdid = (appt.patient?.gdid || '').toLowerCase();

          return tokens.some((tok) => {
            const cleanTok = tok.replace(/\s*\((?:OP|IP|op|ip)\s*:[^)]*\)/gi, '').trim().toLowerCase();
            const stripped = stripPatientTitlePrefix(cleanTok).toLowerCase();
            const nameParts = stripped.split(/\s+/).filter(Boolean);

            return (
              full.includes(cleanTok) ||
              full.includes(stripped) ||
              core.includes(cleanTok) ||
              core.includes(stripped) ||
              (gdid && gdid === cleanTok) ||
              (nameParts.length > 0 && nameParts.every((part) => full.includes(part) || core.includes(part)))
            );
          });
        });
      }
    }
    return list;
  }, [appointments, globalSearchQuery, globalSearchResults, advancedFilters.patientName]);

  const showingRecords =
    displayAppointments.length > 0
      ? isGlobalSearchActive || isPatientFilterActive
        ? displayAppointments.length
        : currentUpto + displayAppointments.length
      : 0;

  useEffect(() => {
    if (location.state?.openNewAppointment) {
      handleOpenNewAppointment();
      // Clear state to prevent reopening on refresh (optional but good practice)
      window.history.replaceState({}, document.title);
    }
  }, [location]);
  useEffect(() => {
    void fetchHeaderDetails();
  }, []);

  const handleKioskRedirect = useCallback(async (appointment: Appointment) => {
    const dealId = appointment.id;
    const patientType = String(appointment.appointment.type ?? 'Outpatient').trim();

    if (!dealId) {
      toast({ title: 'Error', description: 'Deal ID is missing.', variant: 'destructive' });
      return;
    }

    setKioskLoadingDealId(dealId);

    try {
      const orgId =
        (await getHeaderOrganizationGdid()) ||
        getCachedHeaderDetails()?.Organization_GDID ||
        localStorage.getItem('user_details_Organization_GDID') ||
        localStorage.getItem('Organization_GDID') ||
        '';

      if (!orgId) {
        toast({
          title: 'Error',
          description: 'Organization ID is missing. Please refresh the page.',
          variant: 'destructive',
        });
        setKioskLoadingDealId(null);
        return;
      }

      const { data, error } = await postToWorkflow<any>(KIOSK_REDIRECT_WORKFLOW_ID, {
        Organization_GDID: orgId,
        DealID: dealId,
        PatientType: patientType,
      });

      if (error) {
        toast({ title: 'Error', description: typeof error === 'string' ? error : 'Kiosk redirection failed.', variant: 'destructive' });
        setKioskLoadingDealId(null);
        return;
      }

      const redirectUrl = extractKioskRedirectUrl(data);
      if (redirectUrl) {
        toast({ title: 'Redirecting', description: 'Redirecting to kiosk...' });

        // Extract Landingpage from backend response
        const respObj = Array.isArray(data) ? data[0] : data;
        const landingPage = typeof respObj === 'object' && respObj !== null 
          ? (respObj as any).Landingpage || (respObj as any).landingPage || '' 
          : '';

        // Construct JSON payload matching the expected format
        const user = getCurrentUser() || {} as any;
        
        const rawId = user.id || localStorage.getItem('user_details_Id') || localStorage.getItem('user_details_id') || '0';
        const rawTenantId = localStorage.getItem('tenantId') || localStorage.getItem('user_details_TenantId') || '0';

        const payload = {
          Id: Number(rawId) || 0,
          FirstName: user.firstName || localStorage.getItem('user_details_FirstName') || localStorage.getItem('user_details_firstName') || '',
          LastName: user.lastName || localStorage.getItem('user_details_LastName') || localStorage.getItem('user_details_lastName') || '',
          Email: user.email || localStorage.getItem('user_details_Email') || localStorage.getItem('user_details_email') || '',
          CreatedAt: localStorage.getItem('user_details_CreatedAt') || localStorage.getItem('user_details_CreatedOn') || new Date().toISOString(),
          JWTtoken: getJwtToken() || localStorage.getItem('externalToken') || '',
          refresh_token: getRefreshToken() || '',
          TenantId: Number(rawTenantId) || 0,
          ChatWorkflow: localStorage.getItem('user_details_ChatWorkflow') || '',
          ExternalSocketServer: localStorage.getItem('externalSocketServer') || localStorage.getItem('user_details_ExternalSocketServer') || '',
          Landingpage: landingPage,
        };

        console.log('[Kiosk Redirect] Payload Object:', payload);
        console.log('[Kiosk Redirect] Payload JSON:', JSON.stringify(payload));

        // Use encodeURIComponent to make the base64 string URL-safe (handles + and / characters)
        const base64Token = encodeURIComponent(btoa(JSON.stringify(payload)));
        
        // Ensure token parameter format is correct based on the URL ending
        const finalUrl = redirectUrl.endsWith('?token=') 
          ? `${redirectUrl}${base64Token}`
          : redirectUrl.includes('?') 
            ? `${redirectUrl}&token=${base64Token}` 
            : `${redirectUrl}?token=${base64Token}`;
            
        console.log('[Kiosk Redirect] Base64 Token:', base64Token);
        console.log('[Kiosk Redirect] Final URL:', finalUrl);

        window.open(finalUrl, '_blank');
        return;
      }

      toast({ title: 'Success', description: 'Kiosk redirection sent successfully.' });
    } catch (e) {
      toast({ title: 'Error', description: e instanceof Error ? e.message : 'Please try again.', variant: 'destructive' });
    } finally {
      setKioskLoadingDealId(null);
    }
  }, [toast]);

  const handleDelete = (appointment: Appointment) => {
    const dealId = Number(appointment.id);
    const patientgdid = Number(appointment.patient.gdid);
    if (!Number.isFinite(dealId) || dealId <= 0) {
      toast({
        title: 'Error',
        description: 'Deal ID is missing or invalid.',
        variant: 'destructive',
      });
      return;
    }
    if (!Number.isFinite(patientgdid) || patientgdid <= 0) {
      toast({
        title: 'Error',
        description: 'Patient GDID is missing or invalid.',
        variant: 'destructive',
      });
      return;
    }

    setAppointmentToDelete(appointment);
    setIsDeleteOpen(true);
  };

  const handleConfirmDelete = async () => {
    if (!appointmentToDelete) return;
    const appointment = appointmentToDelete;
    const dealId = Number(appointment.id);
    const patientgdid = Number(appointment.patient.gdid);
    const rawPhone = appointment.contact.phone?.trim() ?? '';
    const phoneVal = rawPhone === '-' ? '' : rawPhone;

    try {
      const { data, error } = await postToWorkflow<any>('wf-patientscheduling', {
        action: 'delete_appointment',
        DealID: dealId,
        PatientGDID: patientgdid,
        phone: phoneVal,
      });

      let deleteFailed = false;
      let errorMessage = 'Cant Delete the Appointment, Bill is present';

      if (error) {
        deleteFailed = true;
        if (typeof error === 'string') {
          errorMessage = error;
        }
      } else if (data) {
        const responseObj = Array.isArray(data) ? data[0] : data;
        if (responseObj && typeof responseObj === 'object') {
          const resp = String(responseObj.response || responseObj.Response || '').trim();
          const status = String(responseObj.Status || responseObj.status || '').toLowerCase();
          const message = String(responseObj.Message || responseObj.message || responseObj.Error || responseObj.error || '').toLowerCase();

          if (
            status === 'error' ||
            status === 'failed' ||
            resp.toLowerCase().includes('cant') ||
            resp.toLowerCase().includes('present') ||
            resp.toLowerCase().includes('bill') ||
            message.includes('bill') ||
            message.includes('present') ||
            message.includes('cant') ||
            message.includes("can't")
          ) {
            deleteFailed = true;
            if (resp) {
              errorMessage = resp;
            } else if (responseObj.Message || responseObj.message) {
              errorMessage = responseObj.Message || responseObj.message;
            }
          }
        }
      }

      if (deleteFailed) {
        toast({
          title: 'Delete failed',
          description: errorMessage,
          variant: 'destructive',
        });
        return;
      }

      toast({
        title: 'Success',
        description: 'Appointment deleted successfully.',
      });

      setAllFetchedAppointments((prev) => prev.filter(a => a.id !== appointment.id));

      void fetchAppointments(activeTab, currentUpto, debouncedListSearch, true);
    } catch (e) {
      toast({
        title: 'Error',
        description: e instanceof Error ? e.message : 'Please try again.',
        variant: 'destructive',
      });
    } finally {
      setIsDeleteOpen(false);
      setAppointmentToDelete(null);
    }
  };

  const handleIpAdmission = (appointment: Appointment) => {
    setIpAdmissionAppointment(appointment);
    setIsIpAdmissionOpen(true);
  };

  const handleAddVitals = (appointment: Appointment) => {
    const gdid = appointment.patient.gdid?.trim();
    if (!gdid || gdid === '-') {
      toast({
        title: 'Missing patient',
        description: 'Patient GDID is not available for this appointment.',
        variant: 'destructive',
      });
      return;
    }
    setVitalsAppointment(appointment);
    setIsAddVitalsOpen(true);
  };

  const loadIndentDetails = useCallback(
    async (appt: Appointment, indent: ServiceIndent) => {
      detailsAbortRef.current?.abort();
      const ac = new AbortController();
      detailsAbortRef.current = ac;
      setDetailsAppt(appt);
      setDetailsHeader(null);
      setDetailsItems([]);
      setIndentDetailsLoading(true);
      setIndentDetailsOpen(true);
      try {
        const { data, error } = await fetchIndentDetails(indent.IndentID, ac.signal);
        if (ac.signal.aborted) return;
        if (error) {
          toast({
            title: 'Could not load indent',
            description: error,
            variant: 'destructive',
          });
          setIndentDetailsOpen(false);
          setDetailsAppt(null);
          return;
        }
        const { header, items } = parseGetIndentDetailsResponse(data);
        if (!header) {
          toast({
            title: 'Invalid response',
            description: 'No indent header was returned for this id.',
            variant: 'destructive',
          });
          setIndentDetailsOpen(false);
          setDetailsAppt(null);
          return;
        }
        setDetailsHeader(header);
        setDetailsItems(items);
      } catch (e) {
        if (e && typeof e === 'object' && (e as Error).name === 'AbortError') return;
        toast({
          title: 'Could not load indent',
          description: e instanceof Error ? e.message : 'Please try again.',
          variant: 'destructive',
        });
        setIndentDetailsOpen(false);
        setDetailsAppt(null);
      } finally {
        if (!ac.signal.aborted) {
          setIndentDetailsLoading(false);
        }
      }
    },
    [toast]
  );

  const handleViewIndent = useCallback(
    async (appointment: Appointment) => {
      const gdid = appointment.patient.gdid?.trim();
      if (!gdid || gdid === '-') {
        toast({
          title: 'Missing patient',
          description: 'Patient GDID is not available for this appointment.',
          variant: 'destructive',
        });
        return;
      }
      const dealId = String(appointment.id || '').trim();
      if (!dealId) {
        toast({
          title: 'Missing appointment',
          description: 'Deal id is not available for this row.',
          variant: 'destructive',
        });
        return;
      }

      viewIndentAbortRef.current?.abort();
      const ac = new AbortController();
      viewIndentAbortRef.current = ac;
      setViewIndentLoadingDealId(appointment.id);

      try {
        const { data, error } = await fetchIndentsForDeal(dealId, ac.signal);
        if (ac.signal.aborted) return;

        if (error) {
          toast({
            title: 'Could not load indents',
            description: error,
            variant: 'destructive',
          });
          return;
        }

        const indents = parseIndentsFromGetIndentsResponse(data);
        if (indents.length === 0) {
          toast({
            title: 'No indents',
            description: 'No indents were returned for this appointment.',
            variant: 'destructive',
          });
          return;
        }

        if (indents.length === 1) {
          void loadIndentDetails(appointment, indents[0]);
          return;
        }

        setIndentDialogAppt(appointment);
        setIndentDialogList(indents);
        setIndentSelectOpen(true);
      } catch (e) {
        if (e && typeof e === 'object' && (e as Error).name === 'AbortError') return;
        toast({
          title: 'Could not load indents',
          description: e instanceof Error ? e.message : 'Please try again.',
          variant: 'destructive',
        });
      } finally {
        if (!ac.signal.aborted) {
          setViewIndentLoadingDealId(null);
        }
      }
    },
    [loadIndentDetails, toast]
  );

  const handleDeleteItem = useCallback(
    async (item: IndentItem) => {
      const itemId = item.IndentItemID;
      const productId = item.ProductID;
      if (itemId == null || productId == null) {
        toast({
          title: 'Error',
          description: 'Line item does not have a valid IndentItemID or ProductID.',
          variant: 'destructive',
        });
        return;
      }

      try {
        const { error } = await postToWorkflow<any>('wf-deleteindentitem', {
          action: 'ItemDelete',
          itemid: String(productId),
          indentitemid: Number(itemId),
        });

        if (error) {
          toast({
            title: 'Delete failed',
            description: error,
            variant: 'destructive',
          });
          return;
        }

        if (detailsAppt && detailsHeader) {
          if (detailsItems.length <= 1) {
            toast({
              title: 'Indent deleted',
              description: 'The last item was deleted, and the indent has been successfully removed.',
            });
            setIndentDetailsOpen(false);
            setDetailsHeader(null);
            setDetailsItems([]);
            setDetailsAppt(null);
            void fetchAppointments(activeTab, currentUpto, debouncedListSearch);
          } else {
            toast({
              title: 'Item deleted',
              description: 'The item has been deleted successfully.',
            });
            void loadIndentDetails(detailsAppt, { IndentID: detailsHeader.IndentID } as ServiceIndent);
          }
        }
      } catch (e) {
        toast({
          title: 'Error',
          description: e instanceof Error ? e.message : 'Please try again.',
          variant: 'destructive',
        });
      }
    },
    [toast, detailsAppt, detailsHeader, loadIndentDetails, detailsItems, activeTab, currentUpto, debouncedListSearch, fetchAppointments]
  );

  const handleDeleteIndent = useCallback(async () => {
    if (!detailsHeader) return;
    try {
      const { error } = await postToWorkflow<any>('wf-deleteindentitem', {
        action: 'deleteBill',
        indentid: Number(detailsHeader.IndentID),
        dna_filter_val: Number(detailsHeader.IndentID),
      });

      if (error) {
        toast({
          title: 'Delete failed',
          description: error,
          variant: 'destructive',
        });
        return;
      }

      toast({
        title: 'Indent deleted',
        description: 'The indent has been deleted successfully.',
      });

      setIndentDetailsOpen(false);
      setDetailsHeader(null);
      setDetailsItems([]);
      setDetailsAppt(null);

      void fetchAppointments(activeTab, currentUpto, debouncedListSearch);
    } catch (e) {
      toast({
        title: 'Error',
        description: e instanceof Error ? e.message : 'Please try again.',
        variant: 'destructive',
      });
    }
  }, [toast, detailsHeader, activeTab, currentUpto, debouncedListSearch, fetchAppointments]);

  const handleViewBills = (appointment: Appointment) => {
    navigate(`/payments/${appointment.id}`);
  };

  const handleOpenNewAppointment = () => {
    setIsNewAppointmentOpen(true);
  };



  const handleTabChange = useCallback(
    (tabId: string) => {
      setAdvancedFilters(emptyAppointmentsAdvancedFilterValues());
      setListSearchQuery('');
      setActiveTab(tabId);
    },
    [setAdvancedFilters, setListSearchQuery, setActiveTab],
  );

  return (
    <MainLayout activeNavItem={forceTab === 'today' ? 'today-appointments' : 'appointments'} showTopSearch>
      {/* Gradient Header */}
      <GradientHeader
        title={forceTab === 'today' ? "Today's Appointments for" : "Appointments for"}
        onNewAppointmentClick={handleOpenNewAppointment}
      />

      {/* Content Area */}
      <div className="p-6 h-full flex flex-col overflow-hidden">
        {/* Tabs and Search Row — hidden when forceTab is active */}
        {!forceTab && (
          <div className="flex items-end justify-between mb-6">
            <div>
              <Tabs tabs={tabs} activeTab={activeTab} onTabChange={handleTabChange} />
            </div>
          </div>
        )}

        {/* Section Title and Search */}
        <div className="flex items-center justify-between mb-4 gap-3">
          <h2 className="text-base font-semibold text-foreground">
            {activeTab === 'today'
              ? "Today's Appointments"
              : activeTab === 'scheduled'
                ? 'Scheduled Appointments'
                : 'Visited Appointments'}
          </h2>
          <SearchInput
            value={listSearchQuery}
            onChange={setListSearchQuery}
            placeholder="Search with patient name"
            inputTextClassName="text-base"
            inputWidthClassName="w-full min-w-[200px] sm:w-[280px]"
            className="hidden"
          />
        </div>

        {/* Table */}
        <div className="bg-card rounded-lg border border-border shadow-sm overflow-hidden flex-1 flex flex-col">
          <div className="relative flex-1 overflow-hidden flex flex-col">
            <AppointmentTable
              appointments={displayAppointments}
              variant={activeTab === 'visited' ? 'visited' : 'scheduled'}
              onDelete={handleDelete}
              onIpAdmission={handleIpAdmission}
              onAddVitals={handleAddVitals}
              onViewIndent={handleViewIndent}
              onViewBills={handleViewBills}
              onKioskRedirect={handleKioskRedirect}
              viewIndentLoadingDealId={viewIndentLoadingDealId}
              kioskLoadingDealId={kioskLoadingDealId}
              searchHighlight={globalSearchQuery.trim() ? globalSearchQuery.trim() : undefined}
            />
            {isLoading || isGlobalSearching ? (
              <div className="flex justify-center py-6">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[#ff6b62]"></div>
              </div>
            ) : null}
            {displayAppointments.length === 0 && !isLoading && !isGlobalSearching && (
              <div className="text-center py-6 text-base text-muted-foreground">
                {isGlobalSearchActive
                  ? `No results for "${globalSearchQuery.trim()}".`
                  : isPatientFilterActive
                  ? `No appointments found for patient "${advancedFilters.patientName.trim()}".`
                  : advancedFilters.doctorName.trim()
                  ? `No appointments found for doctor "${advancedFilters.doctorName.trim()}".`
                  : activeTab === 'today'
                  ? `No today's appointments found${debouncedListSearch.trim() ? ` for "${debouncedListSearch.trim()}".` : '.'}`
                  : activeTab === 'scheduled'
                  ? `No scheduled appointments found${debouncedListSearch.trim() ? ` for "${debouncedListSearch.trim()}".` : '.'}`
                  : `No visited appointments found${debouncedListSearch.trim() ? ` for "${debouncedListSearch.trim()}".` : '.'}`}
              </div>
            )}
          </div>

          <div className="flex items-center justify-between px-6 py-4 border-t border-border bg-card overflow-x-auto min-h-[60px]">
            <div className="text-sm text-muted-foreground whitespace-nowrap">
              {isGlobalSearchActive || isPatientFilterActive
                ? `Showing ${displayAppointments.length} ${displayAppointments.length === 1 ? 'record' : 'records'}`
                : `Showing up to ${showingRecords} records`}
            </div>
            <div className="flex items-center gap-4 ml-4">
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
                  Page {currentDisplayPage}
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

        <IPAdmissionDialog
          appointment={ipAdmissionAppointment}
          open={isIpAdmissionOpen}
          onOpenChange={(open) => {
            setIsIpAdmissionOpen(open);
            if (!open) setIpAdmissionAppointment(null);
          }}
          onSaved={() => {
            if (activeTab === 'scheduled' || activeTab === 'today') {
              void fetchAppointments(activeTab, currentUpto, debouncedListSearch);
            }
          }}
        />

        {/* New Appointment / New Patient right sheet */}
        <NewAppointmentSheet
          open={isNewAppointmentOpen}
          onOpenChange={setIsNewAppointmentOpen}
          onScheduled={() => {
            if (activeTab === 'scheduled' || activeTab === 'today') {
              void fetchAppointments(activeTab, currentUpto, debouncedListSearch);
            }
          }}
        />

        <AddVitalsDialog
          open={isAddVitalsOpen}
          onOpenChange={(open) => {
            setIsAddVitalsOpen(open);
            if (!open) setVitalsAppointment(null);
          }}
          appointment={vitalsAppointment}
        />

        <SelectIndentDialog
          open={indentSelectOpen}
          onOpenChange={(open) => {
            setIndentSelectOpen(open);
            if (!open) {
              setIndentDialogAppt(null);
              setIndentDialogList([]);
            }
          }}
          appointment={indentDialogAppt}
          indents={indentDialogList}
          onConfirm={(indent) => {
            const appt = indentDialogAppt;
            if (!appt) return;
            setIndentSelectOpen(false);
            setIndentDialogAppt(null);
            setIndentDialogList([]);
            void loadIndentDetails(appt, indent);
          }}
        />

        <IndentDetailsDialog
          open={indentDetailsOpen}
          onOpenChange={(open) => {
            setIndentDetailsOpen(open);
            if (!open) {
              detailsAbortRef.current?.abort();
              setDetailsHeader(null);
              setDetailsItems([]);
              setDetailsAppt(null);
            }
          }}
          loading={indentDetailsLoading}
          header={detailsHeader}
          items={detailsItems}
          onCreateBill={async () => {
            if (!detailsAppt || !detailsHeader) return;
            const ipVal = detailsHeader.IPNumber ? Number(detailsHeader.IPNumber) : 0;
            try {
              const { data, error } = await postToWorkflow<any>('wf-processserviceindent', {
                action: 'createbill',
                dna_filter_val: ipVal,
              });

              if (error) {
                toast({
                  title: 'Process failed',
                  description: error,
                  variant: 'destructive',
                });
                return;
              }

              toast({
                title: 'Bill created',
                description: 'The service indent has been processed successfully.',
              });

              let targetPath = '';
              let possibleUrl = '';

              if (typeof data === 'string') {
                possibleUrl = data;
              } else if (Array.isArray(data) && data[0]) {
                const first = data[0];
                if (typeof first === 'string') {
                  possibleUrl = first;
                } else if (first && typeof first === 'object') {
                  possibleUrl = String(first.redirectUrl || first.url || first.redirect || '');
                }
              } else if (data && typeof data === 'object') {
                possibleUrl = String((data as any).redirectUrl || (data as any).url || (data as any).redirect || '');
              }

              possibleUrl = possibleUrl.trim();

              if (possibleUrl.startsWith('#') || possibleUrl.startsWith('/')) {
                targetPath = possibleUrl.replace(/^#/, '');
              } else {
                const q = new URLSearchParams();
                if (detailsHeader.IndentID != null) {
                  q.set('indentId', String(detailsHeader.IndentID));
                }
                targetPath = `/payments/${encodeURIComponent(detailsAppt.id)}/create-bill${q.toString() ? `?${q.toString()}` : ''
                  }`;
              }

              navigate(targetPath);
              setIndentDetailsOpen(false);
              setDetailsHeader(null);
              setDetailsItems([]);
              setDetailsAppt(null);
            } catch (e) {
              toast({
                title: 'Error',
                description: e instanceof Error ? e.message : 'Please try again.',
                variant: 'destructive',
              });
            }
          }}
          onDeleteIndent={handleDeleteIndent}
          onDeleteItem={handleDeleteItem}
        />

        <AlertDialog open={isDeleteOpen} onOpenChange={setIsDeleteOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Are you sure?</AlertDialogTitle>
              <AlertDialogDescription>
                This action cannot be undone. This will permanently delete this appointment.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel onClick={() => setAppointmentToDelete(null)}>Cancel</AlertDialogCancel>
              <AlertDialogAction onClick={handleConfirmDelete} className="bg-primary hover:bg-primary/90 text-primary-foreground">
                Delete
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </MainLayout>
  );
};

export default Appointments;

