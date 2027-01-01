import { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import MainLayout from '@/components/layout/MainLayout';
import GradientHeader from '@/components/header/GradientHeader';
import SearchInput from '@/components/table/SearchInput';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { MessageCircle, Trash2, Plus } from 'lucide-react';
import { Lead } from '@/types/crm';
import { postToWorkflow, cleanParsedArray, readLoggedInUserEmail } from '@/lib/api';
import { CRM_LEADS_WORKFLOW_ID } from '@/lib/crmWorkflow';
import { useToast } from '@/hooks/use-toast';
import { CreateLeadDialog } from '@/components/crm/CreateLeadDialog';
import { WhatsAppDialog } from '@/components/crm/WhatsAppDialog';
import { ReportPagination } from '@/components/table/ReportPagination';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import NewAppointmentSheet from '@/components/appointments/NewAppointmentSheet';
import { useGlobalSearch } from '@/context/GlobalSearchContext';
import {
  extractGlobalSearchRawRows,
  matchesGlobalSearch,
  parseJsonArrayField,
} from '@/lib/globalSearchFilter';
import { attachPatientNameSearchPayload, buildPatientNameCoreFromApiItem, formatPatientListName } from '@/lib/patientDisplay';
import HighlightText from '@/components/ui/HighlightText';
import {
  GLOBAL_SEARCH_WORKFLOW_ID,
  GLOBAL_SEARCH_CRM_ACTION,
  GLOBAL_SEARCH_CRM_PATIENT_ACTION,
} from '@/config';
import { PATIENTS_LIST_WORKFLOW_ID } from '@/lib/patientsListWorkflow';
import { formatPatientAgeFromRecord } from '@/lib/patientAge';
import { useNavigate } from 'react-router-dom';

const SEARCH_DEBOUNCE_MS = 500;
const PAGE_SIZES = [10, 25, 50, 100] as const;

type CrmTab = 'leads' | 'patients';

interface CrmPatientRow {
  id: string;
  gdid: string;
  name: string;
  title: string;
  age: string;
  gender: string;
  phone: string;
  email: string;
  additionalId: string;
  raw?: any;
}

function normalizeCrmPatientRow(rawItem: any, i: number): CrmPatientRow {
  let item = rawItem;
  if (typeof item === 'string') {
    try {
      item = JSON.parse(item);
    } catch {
      // ignore parse error
    }
  }
  if (!item || typeof item !== 'object') {
    item = {};
  }
  const gdid = String(
    item.GDID ||
    item.Patient_GDID ||
    item.patient_gdid ||
    item.gdid ||
    item.GD_ID ||
    item.gd_id ||
    '-'
  );
  const additionalId = String(
    item.Patient_ID ||
    item.PatientID ||
    item.AdditionalPatientID ||
    item.patient_id ||
    item.additionalId ||
    item.additionalPatientID ||
    ''
  );
  return {
    id: String(
      item.rowID ||
      item.RowID ||
      item.rowid ||
      item.RowId ||
      item.row_id ||
      item._id ||
      item.id ||
      item.GDID ||
      item.Patient_GDID ||
      i
    ),
    gdid,
    name: buildPatientNameCoreFromApiItem(item),
    title: item.Title || item.title || '',
    age: formatPatientAgeFromRecord(item as Record<string, unknown>),
    gender: item.Gender || item.gender || '-',
    phone: String(
      item.ContactPhoneNumber ||
      item.MobileNo ||
      item.MobileNumber ||
      item.mobileNo ||
      item.Phone ||
      item.phone ||
      item.PhoneNumber ||
      item.phoneNumber ||
      '-'
    ),
    email: String(item.ContactEmailID || item.EmailID || item.email || item.Email || ''),
    additionalId,
    raw: item,
  };
}

function matchesCrmPatient(patient: CrmPatientRow, query: string): boolean {
  if (!query.trim()) return true;
  return matchesGlobalSearch(query, [
    patient.name,
    patient.title,
    patient.gdid,
    patient.additionalId,
    patient.phone,
    patient.email,
    patient.age,
    patient.gender,
  ]);
}

const CRM = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const { query: globalSearchQuery } = useGlobalSearch();
  const [activeTab, setActiveTab] = useState<CrmTab>('leads');
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearchParams, setDebouncedSearchParams] = useState('');
  const [pageSize, setPageSize] = useState<(typeof PAGE_SIZES)[number]>(50);

  const [allLeads, setAllLeads] = useState<Lead[]>([]);
  const [allFetchedLeads, setAllFetchedLeads] = useState<Lead[]>([]);
  const [selectedLeadIds, setSelectedLeadIds] = useState<Set<string>>(new Set());
  const [isGlobalSelectAll, setIsGlobalSelectAll] = useState(false);
  const [isSelectMode, setIsSelectMode] = useState(false);
  const [isCreateLeadOpen, setIsCreateLeadOpen] = useState(false);
  const [isWhatsAppOpen, setIsWhatsAppOpen] = useState(false);
  const [editingLead, setEditingLead] = useState<Lead | null>(null);
  const [isNewAppointmentOpen, setIsNewAppointmentOpen] = useState(false);
  const [leadToDelete, setLeadToDelete] = useState<string | null>(null);

  // Global search workflow state
  const [globalSearchResults, setGlobalSearchResults] = useState<Lead[] | null>(null);
  const [globalPatientSearchResults, setGlobalPatientSearchResults] = useState<CrmPatientRow[] | null>(null);
  const [isGlobalSearching, setIsGlobalSearching] = useState(false);
  const globalSearchAbortRef = useRef<AbortController | null>(null);
  const globalSearchGenerationRef = useRef(0);

  const [isLoading, setIsLoading] = useState(false);
  const [currentUpto, setCurrentUpto] = useState(0);

  const isMountedRef = useRef(true);
  const abortControllerRef = useRef<AbortController | null>(null);
  const fetchGenerationRef = useRef(0);

  // ─── Patient sub-tab state ────────────────────────────────────────────────
  const [crmPatients, setCrmPatients] = useState<CrmPatientRow[]>([]);
  const [patientIsLoading, setPatientIsLoading] = useState(false);
  const [patientCurrentUpto, setPatientCurrentUpto] = useState(0);
  const [patientHasMore, setPatientHasMore] = useState(true);
  const [patientSearchQuery, setPatientSearchQuery] = useState('');
  const [patientDebouncedSearch, setPatientDebouncedSearch] = useState('');
  const [patientPageSize, setPatientPageSize] = useState<(typeof PAGE_SIZES)[number]>(50);
  const patientAbortRef = useRef<AbortController | null>(null);
  const patientFetchGenRef = useRef(0);

  const [isPatientSelectMode, setIsPatientSelectMode] = useState(false);
  const [selectedPatientIds, setSelectedPatientIds] = useState<Set<string>>(new Set());
  const [isPatientGlobalSelectAll, setIsPatientGlobalSelectAll] = useState(false);
  const [isPatientWhatsAppOpen, setIsPatientWhatsAppOpen] = useState(false);
  // Reset selection + select-mode when switching tabs
  useEffect(() => {
    setIsSelectMode(false);
    setSelectedLeadIds(new Set());
    setIsGlobalSelectAll(false);
    setIsPatientSelectMode(false);
    setSelectedPatientIds(new Set());
    setIsPatientGlobalSelectAll(false);
  }, [activeTab]);

  // Debounce patient search query
  useEffect(() => {
    const t = window.setTimeout(() => setPatientDebouncedSearch(patientSearchQuery.trim()), SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(t);
  }, [patientSearchQuery]);

  // Debounce leads search query
  useEffect(() => {
    const t = window.setTimeout(() => {
      setDebouncedSearchParams(searchQuery.trim());
    }, SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(t);
  }, [searchQuery]);

  // Trigger global search workflow when top search bar has a query
  useEffect(() => {
    const query = globalSearchQuery.trim();
    if (!query) {
      globalSearchAbortRef.current?.abort();
      setIsGlobalSearching(false);
      setGlobalSearchResults(null);
      setGlobalPatientSearchResults(null);
      return;
    }

    setIsGlobalSearching(true);
    if (activeTab === 'leads') {
      setGlobalSearchResults(null);
    } else {
      setGlobalPatientSearchResults(null);
    }
    const generation = ++globalSearchGenerationRef.current;

    const timer = window.setTimeout(async () => {
      globalSearchAbortRef.current?.abort();
      const controller = new AbortController();
      globalSearchAbortRef.current = controller;

      setIsGlobalSearching(true);
      try {
        if (activeTab === 'leads') {
          const searchPayload: Record<string, unknown> = {
            action: GLOBAL_SEARCH_CRM_ACTION,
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
              console.error('CRM global search workflow error:', error);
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

          const mapped: Lead[] = parsed.map((item: any, i: number) => {
            const statuses = [item.Stage, item.Status, item.CallStatus].filter(Boolean).map(String);
            return {
              id: String(item.rowID || item.id || item.LeadID || item.Lead_ID || i),
              name: String(item.Name || item.name || item.FullName || item.PatientFullName || '-'),
              type: String(item.AppointmentType || item.Type || item.type || '-'),
              leadId: String(item.LeadID || item.Lead_ID || item.leadId || '-'),
              calledOn: String(item.CalledOn || item.Called_On || item.calledOn || '-'),
              status: statuses.length > 0 ? statuses : [],
              address: String(item.Address || item.address || '-'),
              phone: String(item.PhoneNumber || item.Phone_Number || item.phone || item.MobileNo || '-'),
              email: String(item.Email || item.email || '-'),
              salesRep: String(item.Owner || item.Sales_Representative || item.salesRep || '-'),
              repEmail: String(item.OwnerEmail || item.Rep_Email || item.repEmail || '-'),
              lastUpdated: String(item.LastFollowUp || item.Last_Updated || item.lastUpdated || '-'),
              nextUpdate: String(item.NextFollowUp || item.Next_Update || item.nextUpdate || '-'),
              notes: String(item.Notes || item.notes || '-'),
              raw: item,
            };
          });

          // Deduplicate records by id
          const seenIds = new Set<string>();
          const uniqueMapped = mapped.filter((lead) => {
            const key = lead.id || lead.leadId;
            if (seenIds.has(key)) return false;
            seenIds.add(key);
            return true;
          });

          // Filter by search query in case workflow returns broad/unfiltered data
          const filtered = uniqueMapped.filter((lead) =>
            matchesGlobalSearch(query, [
              lead.name,
              lead.type,
              lead.leadId,
              lead.calledOn,
              ...lead.status,
              lead.address,
              lead.phone,
              lead.email,
              lead.salesRep,
              lead.repEmail,
              lead.lastUpdated,
              lead.nextUpdate,
              lead.notes,
            ])
          );

          if (generation === globalSearchGenerationRef.current) {
            setGlobalSearchResults(filtered.length > 0 ? filtered : uniqueMapped);
          }
        } else {
          // activeTab === 'patients'
          const searchPayload: Record<string, unknown> = {
            action: GLOBAL_SEARCH_CRM_PATIENT_ACTION,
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
              console.error('CRM Patient global search workflow error:', error);
            }
            if (generation === globalSearchGenerationRef.current) {
              setGlobalPatientSearchResults([]);
            }
            return;
          }

          if (!data) {
            if (generation === globalSearchGenerationRef.current) {
              setGlobalPatientSearchResults([]);
            }
            return;
          }

          let rawRows = extractGlobalSearchRawRows(data);
          if (rawRows.length === 0 && data) {
            const first = Array.isArray(data) ? data[0] : data;
            if (first && typeof first === 'object') {
              const directVal =
                (first as any).CRMPatientSearchData ??
                (first as any).crmPatientSearchData ??
                (first as any).crmpatientsearchdata ??
                (first as any).PatientSearchData ??
                (first as any).patientSearchData ??
                (first as any).CRMPatientData ??
                (first as any).crmPatients;
              if (directVal) {
                rawRows = parseJsonArrayField(directVal);
              }
            }
          }

          const parsed = cleanParsedArray(rawRows);

          const mapped: CrmPatientRow[] = parsed.map((item: any, i: number) =>
            normalizeCrmPatientRow(item, i)
          );

          // Deduplicate records
          const seenIds = new Set<string>();
          const uniqueMapped = mapped.filter((p) => {
            const key = p.gdid !== '-' ? p.gdid : p.id || `${p.name}_${p.phone}`;
            if (seenIds.has(key)) return false;
            seenIds.add(key);
            return true;
          });

          // Filter by search query in case workflow returns broad/unfiltered data
          const filtered = uniqueMapped.filter((p) => matchesCrmPatient(p, query));

          if (generation === globalSearchGenerationRef.current) {
            setGlobalPatientSearchResults(filtered.length > 0 ? filtered : uniqueMapped);
          }
        }
      } catch (err: any) {
        if (err.name === 'AbortError') return;
        console.error('CRM global search error:', err);
        if (generation === globalSearchGenerationRef.current) {
          if (activeTab === 'leads') {
            setGlobalSearchResults([]);
          } else {
            setGlobalPatientSearchResults([]);
          }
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
  }, [globalSearchQuery, activeTab]);

  const fetchLeads = useCallback(async () => {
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
        limit: pageSize.toString(),
        upto: currentUpto.toString(),
        searchParams: debouncedSearchParams,
        userEmail: readLoggedInUserEmail(),
      };

      const { data, error } = await postToWorkflow<any>(
        CRM_LEADS_WORKFLOW_ID,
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
        setAllLeads([]);
        return;
      }

      // Map API Response Data
      let parsed: any[] = [];
      if (data && typeof data === 'object' && typeof data.data === 'string') {
        try {
          parsed = JSON.parse(data.data);
        } catch (e) { console.error("Parse error:", e); }
      } else if (Array.isArray(data)) {
        if (data[0] && (data[0].Leads || data[0].leads)) {
          const rawLeads = data[0].Leads || data[0].leads;
          if (typeof rawLeads === 'string') {
            try { parsed = JSON.parse(rawLeads); } catch (e) { console.error("Parse error:", e); }
          } else if (Array.isArray(rawLeads)) {
            parsed = rawLeads;
          }
        } else {
          parsed = data;
        }
      } else if (data && typeof data === 'object' && Array.isArray(data.data)) {
        parsed = data.data;
      } else {
        parsed = data ? [data] : [];
      }

      // Filter out completely empty placeholder objects that the backend might send when there's no data
      parsed = parsed.filter((item: any) => item && Object.keys(item).length > 0 && (item.rowID || item.LeadID || item.Name || item.name || item.PhoneNumber));

      let mapped: Lead[] = parsed.map((item: any, i: number) => {
        // Fallback mapping in case exact backend fields differ from our expectations
        const statuses = [item.Stage, item.Status, item.CallStatus].filter(Boolean).map(String);

        return {
          id: String(item.rowID || item.id || item.LeadID || i),
          name: String(item.Name || item.name || '-'),
          type: String(item.AppointmentType || item.Type || item.type || '-'),
          leadId: String(item.LeadID || item.Lead_ID || item.leadId || '-'),
          calledOn: String(item.CalledOn || item.Called_On || item.calledOn || '-'),
          status: statuses.length > 0 ? statuses : [],
          address: String(item.Address || item.address || '-'),
          phone: String(item.PhoneNumber || item.Phone_Number || item.phone || '-'),
          email: String(item.Email || item.email || '-'),
          salesRep: String(item.Owner || item.Sales_Representative || item.salesRep || '-'),
          repEmail: String(item.OwnerEmail || item.Rep_Email || item.repEmail || '-'),
          lastUpdated: String(item.LastFollowUp || item.Last_Updated || item.lastUpdated || '-'),
          nextUpdate: String(item.NextFollowUp || item.Next_Update || item.nextUpdate || '-'),
          notes: String(item.Notes || item.notes || '-'),
          raw: item,
        };
      });

      setAllLeads(mapped);
      setAllFetchedLeads(prev => {
        const newMap = new Map(prev.map(l => [l.id, l]));
        mapped.forEach(l => newMap.set(l.id, l));
        return Array.from(newMap.values());
      });

    } catch (err: any) {
      if (err.name === "AbortError") return;
      console.error(err);
    } finally {
      if (isMountedRef.current && generation === fetchGenerationRef.current) {
        setIsLoading(false);
      }
    }
  }, [debouncedSearchParams, currentUpto, pageSize, toast]);

  useEffect(() => {
    // Reset to first page when search changes
    setCurrentUpto(0);
    setAllFetchedLeads([]);
    setIsGlobalSelectAll(false);
    setSelectedLeadIds(new Set());
  }, [debouncedSearchParams]);

  useEffect(() => {
    isMountedRef.current = true;
    fetchLeads();
    return () => {
      isMountedRef.current = false;
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, [fetchLeads]);

  const isGlobalSearchActive = Boolean(globalSearchQuery.trim());

  const searchHighlight = useMemo(() => {
    if (isGlobalSearchActive) return globalSearchQuery.trim();
    if (debouncedSearchParams.trim()) return debouncedSearchParams.trim();
    return '';
  }, [isGlobalSearchActive, globalSearchQuery, debouncedSearchParams]);

  // Derived state for current page
  const leads = useMemo(() => {
    if (isGlobalSearchActive) {
      return globalSearchResults ?? [];
    }
    return allLeads;
  }, [isGlobalSearchActive, globalSearchResults, allLeads]);

  // If we fetched pageSize, assume there might be more. If less, we're at the end.
  const hasMore = allLeads.length === pageSize;

  const handlePageChange = (page: number) => {
    setCurrentUpto((page - 1) * pageSize);
  };

  const currentPage = Math.floor(currentUpto / pageSize) + 1;
  const totalPages = hasMore ? currentPage + 1 : currentPage;

  const handleSelectAll = (checked: boolean) => {
    setIsGlobalSelectAll(checked);
    if (!checked) {
      setSelectedLeadIds(new Set());
    }
  };

  const handleSelectLead = (id: string, checked: boolean) => {
    if (isGlobalSelectAll) {
      setIsGlobalSelectAll(false);
      const newSet = new Set(leads.map(l => l.id));
      newSet.delete(id);
      setSelectedLeadIds(newSet);
    } else {
      const newSet = new Set(selectedLeadIds);
      if (checked) {
        newSet.add(id);
      } else {
        newSet.delete(id);
      }
      setSelectedLeadIds(newSet);
    }
  };

  const isCurrentPageAllSelected = leads.length > 0 && leads.every(l => selectedLeadIds.has(l.id));

  // ─── Patient fetch ────────────────────────────────────────────────────────

  const fetchCrmPatients = useCallback(async (upto = 0) => {
    if (!isMountedRef.current) return;
    patientAbortRef.current?.abort();
    const controller = new AbortController();
    patientAbortRef.current = controller;
    const gen = ++patientFetchGenRef.current;

    setPatientIsLoading(true);
    try {
      const payload: Record<string, unknown> = {
        action: 'fetchAllPatients',
        limit: patientPageSize,
        upto,
      };
      attachPatientNameSearchPayload(payload, patientDebouncedSearch, 'SearchParams');

      const { data, error } = await postToWorkflow<any>(
        PATIENTS_LIST_WORKFLOW_ID,
        payload,
        controller.signal,
      );

      if (!isMountedRef.current || gen !== patientFetchGenRef.current) return;
      if (error && error !== 'Request cancelled') {
        toast({ title: 'Error', description: error, variant: 'destructive' });
        return;
      }
      if (!data) { setCrmPatients([]); setPatientHasMore(false); return; }

      let parsed: any[] = [];
      if (Array.isArray(data) && data[0]) {
        const raw = data[0].Patients || data[0].patients;
        if (typeof raw === 'string') { try { parsed = JSON.parse(raw); } catch { /* ignore */ } }
        else if (Array.isArray(raw)) parsed = raw;
        else parsed = data;
      } else {
        parsed = Array.isArray(data) ? data : [data];
      }
      parsed = cleanParsedArray(parsed);

      const mapped: CrmPatientRow[] = parsed.map((item: any, i: number) =>
        normalizeCrmPatientRow(item, i)
      );

      if (isMountedRef.current && gen === patientFetchGenRef.current) {
        setCrmPatients(mapped);
        setPatientHasMore(mapped.length === patientPageSize);
        setPatientCurrentUpto(upto);
      }
    } catch (err: any) {
      if (err.name === 'AbortError') return;
      console.error(err);
    } finally {
      if (isMountedRef.current && gen === patientFetchGenRef.current) setPatientIsLoading(false);
    }
  }, [patientDebouncedSearch, patientPageSize, toast]);

  // Fetch patients when tab becomes active or search/page changes
  useEffect(() => {
    if (activeTab === 'patients' && !globalSearchQuery.trim()) {
      fetchCrmPatients(0);
    }
  }, [activeTab, fetchCrmPatients, globalSearchQuery]);

  const patientsToDisplay = useMemo(() => {
    if (isGlobalSearchActive) {
      return globalPatientSearchResults ?? [];
    }
    return crmPatients;
  }, [isGlobalSearchActive, globalPatientSearchResults, crmPatients]);

  const filteredPatients = useMemo(() => {
    if (!patientDebouncedSearch) return patientsToDisplay;
    return patientsToDisplay.filter((p) => matchesCrmPatient(p, patientDebouncedSearch));
  }, [patientsToDisplay, patientDebouncedSearch]);

  const displayedPatients = useMemo(() => {
    if (isGlobalSearchActive) {
      const start = patientCurrentUpto;
      const end = start + patientPageSize;
      return filteredPatients.slice(start, end);
    }
    return filteredPatients;
  }, [isGlobalSearchActive, filteredPatients, patientCurrentUpto, patientPageSize]);

  // Patient derived helpers
  const patientCurrentPage = Math.ceil((patientCurrentUpto + patientPageSize) / patientPageSize);
  const isPatientCurrentPageAllSelected =
    displayedPatients.length > 0 && displayedPatients.every((p) => selectedPatientIds.has(p.id));

  const patientSearchHighlight = useMemo(() => {
    const parts = [globalSearchQuery.trim(), patientSearchQuery.trim()].filter(Boolean);
    return parts.join(' ');
  }, [globalSearchQuery, patientSearchQuery]);

  const handleDelete = async (id: string) => {
    try {
      const payload = {
        action: "delete",
        rowID: id,
        userEmail: readLoggedInUserEmail(),
      };

      const { error } = await postToWorkflow<any>(
        CRM_LEADS_WORKFLOW_ID,
        payload
      );

      if (error) {
        toast({
          title: "Delete Failed",
          description: error,
          variant: "destructive"
        });
        return;
      }

      toast({
        title: "Lead Deleted",
        description: "The lead has been removed successfully.",
      });

      // Update UI state after successful delete
      setAllLeads(prev => prev.filter(l => l.id !== id));
      setAllFetchedLeads(prev => prev.filter(l => l.id !== id));
      if (selectedLeadIds.has(id)) {
        const newSet = new Set(selectedLeadIds);
        newSet.delete(id);
        setSelectedLeadIds(newSet);
      }
      setLeadToDelete(null);
    } catch (err) {
      console.error(err);
      toast({
        title: "Error",
        description: "An unexpected error occurred while deleting.",
        variant: "destructive"
      });
    }
  };

  return (
    <MainLayout activeNavItem="crm" showTopSearch>
      <GradientHeader
        title="CRM"
        onNewAppointmentClick={() => setIsNewAppointmentOpen(true)}
      />

      {/* Sub-tab navigation */}
      <div className="flex items-center px-6 bg-white border-b border-border shrink-0 shadow-sm">
        <div className="flex gap-2 pt-2">
          {(['leads', 'patients'] as CrmTab[]).map((tab) => (
            <div
              key={tab}
              className={`px-4 py-2.5 text-sm cursor-pointer border-b-2 font-medium transition-all whitespace-nowrap ${
                activeTab === tab
                  ? 'text-foreground border-blue-600'
                  : 'text-muted-foreground border-transparent hover:text-foreground'
              }`}
              onClick={() => setActiveTab(tab)}
            >
              {tab === 'leads' ? 'Leads' : 'Patients'}
            </div>
          ))}
        </div>
      </div>

      <div className="p-6 h-full flex flex-col overflow-hidden">
        <div className="flex flex-1 flex-col overflow-hidden min-h-0">
          <div className="bg-card rounded-lg border border-border shadow-sm flex flex-col overflow-hidden flex-1 min-h-0">

            {/* ── LEADS TAB ──────────────────────────────────────────────── */}
            {activeTab === 'leads' && (
              <>
                {/* Leads Toolbar */}
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between px-6 py-4 border-b border-border gap-4">
                  <div className="flex items-center gap-3">
                    <Button
                      variant="default"
                      size="sm"
                      className="h-9 gap-2"
                      onClick={() => setIsCreateLeadOpen(true)}
                    >
                      <Plus className="h-4 w-4" />
                      Add Lead
                    </Button>
                    {/* Select / Cancel toggle */}
                    <Button
                      variant={isSelectMode ? 'default' : 'outline'}
                      size="sm"
                      className="h-9"
                      onClick={() => {
                        setIsSelectMode(prev => {
                          if (prev) {
                            setSelectedLeadIds(new Set());
                            setIsGlobalSelectAll(false);
                          }
                          return !prev;
                        });
                      }}
                    >
                      {isSelectMode ? 'Cancel' : 'Select'}
                    </Button>
                    {/* WhatsApp — only when ≥1 lead selected */}
                    {(isGlobalSelectAll || selectedLeadIds.size > 0) && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-9 gap-2"
                        onClick={() => setIsWhatsAppOpen(true)}
                      >
                        <MessageCircle className="h-4 w-4" />
                        WhatsApp
                      </Button>
                    )}
                  </div>
                  <SearchInput
                    value={searchQuery}
                    onChange={setSearchQuery}
                    placeholder="Find"
                    inputTextClassName="text-base"
                    inputWidthClassName="w-full min-w-[200px] sm:w-[280px]"
                    className="sm:max-w-[320px]"
                  />
                </div>

                {/* Leads Table */}
                <div className="flex-1 overflow-y-auto relative">
                  <table className="w-full">
                    <thead className="sticky top-0 bg-table-header z-10">
                      <tr className="border-y border-border">
                        <th className={`table-header-cell px-6 ${isSelectMode ? 'w-[116px]' : 'w-10'}`}>
                          {isSelectMode && (
                            <div className="flex items-center gap-2">
                              <Checkbox
                                id="crm-leads-select-all"
                                checked={isGlobalSelectAll || isCurrentPageAllSelected}
                                onCheckedChange={handleSelectAll}
                              />
                              <label htmlFor="crm-leads-select-all" className="cursor-pointer whitespace-nowrap">
                                Select All
                              </label>
                            </div>
                          )}
                        </th>
                        <th className="table-header-cell w-[20%] text-left">Lead Info</th>
                        <th className="table-header-cell w-[15%] text-left">Status</th>
                        <th className="table-header-cell w-[20%] text-left">Contact Details</th>
                        <th className="table-header-cell w-[20%] text-left">Assigned To</th>
                        <th className="table-header-cell w-[15%] text-left">Notes</th>
                        <th className="table-header-cell w-[10%] text-center">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {leads.map((lead) => (
                        <tr
                          key={lead.id}
                          className="border-b border-border last:border-b-0 hover:bg-muted/50 transition-colors cursor-pointer"
                          onClick={() => {
                            setEditingLead(lead);
                            setIsCreateLeadOpen(true);
                          }}
                        >
                          <td className="px-6 py-4 align-top" onClick={(e) => e.stopPropagation()}>
                            {isSelectMode && (
                              <div className="flex h-5 items-center">
                                <Checkbox
                                  checked={isGlobalSelectAll || selectedLeadIds.has(lead.id)}
                                  onCheckedChange={(c) => handleSelectLead(lead.id, !!c)}
                                  aria-label={`Select lead ${lead.name}`}
                                />
                              </div>
                            )}
                          </td>
                      <td className="px-4 py-4 align-top">
                        <div className="space-y-1.5 text-xs text-muted-foreground">
                          <p className="text-sm font-semibold text-foreground">
                            <span className="font-semibold text-muted-foreground">Name : </span>{' '}
                            <HighlightText text={lead.name || '-'} highlight={searchHighlight} />
                          </p>
                          <p>
                            <span className="font-semibold text-muted-foreground">Type : </span>{' '}
                            <span className="font-medium text-foreground">
                              <HighlightText text={lead.type || '-'} highlight={searchHighlight} />
                            </span>
                          </p>
                          <p>
                            <span className="font-semibold text-muted-foreground">Lead ID : </span>{' '}
                            <span className="font-medium text-foreground">
                              <HighlightText text={lead.leadId || '-'} highlight={searchHighlight} />
                            </span>
                          </p>
                          <p>
                            <span className="font-semibold text-muted-foreground">Called On : </span>{' '}
                            <span className="font-medium text-foreground">
                              <HighlightText text={lead.calledOn || '-'} highlight={searchHighlight} />
                            </span>
                          </p>
                        </div>
                      </td>
                      <td className="px-4 py-4 align-top">
                        <div className="flex flex-col gap-2 items-start">
                          {lead.status.length > 0 ? (
                            lead.status.map((s, idx) => (
                              <Badge key={idx} variant="secondary" className="bg-success/10 text-success hover:bg-success/20 font-medium">
                                <HighlightText text={s} highlight={searchHighlight} />
                              </Badge>
                            ))
                          ) : (
                            <span className="text-xs text-muted-foreground">-</span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-4 align-top">
                        <div className="space-y-1.5 text-xs text-muted-foreground">
                          <p>
                            <span className="font-semibold text-muted-foreground">Address : </span>{' '}
                            <span className="font-medium text-foreground break-words">
                              <HighlightText text={lead.address || '-'} highlight={searchHighlight} />
                            </span>
                          </p>
                          <p>
                            <span className="font-semibold text-muted-foreground">Phone Number : </span>{' '}
                            <span className="font-medium text-foreground">
                              <HighlightText text={lead.phone || '-'} highlight={searchHighlight} />
                            </span>
                          </p>
                          <p>
                            <span className="font-semibold text-muted-foreground">Email: </span>{' '}
                            <span className="font-medium text-foreground break-words">
                              <HighlightText text={lead.email || '-'} highlight={searchHighlight} />
                            </span>
                          </p>
                        </div>
                      </td>
                      <td className="px-4 py-4 align-top">
                        <div className="space-y-1.5 text-xs text-muted-foreground">
                          <p>
                            <span className="font-semibold text-muted-foreground">Sales Representative : </span>{' '}
                            <span className="font-medium text-foreground break-words">
                              <HighlightText text={lead.salesRep || '-'} highlight={searchHighlight} />
                            </span>
                          </p>
                          <p>
                            <span className="font-semibold text-muted-foreground">Email : </span>{' '}
                            <span className="font-medium text-foreground break-words">
                              <HighlightText text={lead.repEmail || '-'} highlight={searchHighlight} />
                            </span>
                          </p>
                          <p>
                            <span className="font-semibold text-muted-foreground">Last Updated : </span>{' '}
                            <span className="font-medium text-foreground">
                              <HighlightText text={lead.lastUpdated || '-'} highlight={searchHighlight} />
                            </span>
                          </p>
                          <p>
                            <span className="font-semibold text-muted-foreground">Next Update : </span>{' '}
                            <span className="font-medium text-foreground">
                              <HighlightText text={lead.nextUpdate || '-'} highlight={searchHighlight} />
                            </span>
                          </p>
                        </div>
                      </td>
                      <td className="px-4 py-4 align-top">
                        <div className="space-y-1 text-xs text-muted-foreground">
                          <p>
                            <span className="font-semibold text-muted-foreground">Notes : </span>{' '}
                            <span className="font-medium text-foreground break-words">
                              <HighlightText text={lead.notes || '-'} highlight={searchHighlight} />
                            </span>
                          </p>
                        </div>
                      </td>
                      <td className="px-6 py-4 align-top text-center" onClick={(e) => e.stopPropagation()}>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => setLeadToDelete(lead.id)}
                          aria-label="Delete Lead"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </td>
                    </tr>
                  ))}
                    </tbody>
                  </table>

                  {(isLoading || isGlobalSearching) && (
                    <div className="flex justify-center items-center py-12 absolute inset-0 bg-background/50 z-20">
                      <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
                    </div>
                  )}
                  {leads.length === 0 && !isLoading && !isGlobalSearching && (
                    <div className="text-center py-6 text-base text-muted-foreground">
                      {isGlobalSearchActive
                        ? `No results for "${globalSearchQuery.trim()}".`
                        : debouncedSearchParams.trim()
                        ? `No matches for "${debouncedSearchParams.trim()}".`
                        : 'No leads found.'}
                    </div>
                  )}
                </div>

                {/* Leads Pagination Footer */}
                <div className="flex flex-col items-stretch justify-between gap-3 border-t border-border/60 px-6 py-4 bg-card sm:flex-row sm:items-center mt-auto shrink-0">
                  <div className="text-sm text-muted-foreground">
                    {isGlobalSearchActive
                      ? `Showing ${leads.length} ${leads.length === 1 ? 'lead' : 'leads'}.`
                      : `Showing ${allLeads.length === 0 ? 0 : currentUpto + 1} to ${currentUpto + allLeads.length} records.`}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                      <span>Rows / page</span>
                      <Select
                        value={String(pageSize)}
                        disabled={isGlobalSearchActive}
                        onValueChange={(v) => {
                          setPageSize(Number(v) as (typeof PAGE_SIZES)[number]);
                          setCurrentUpto(0);
                        }}
                      >
                        <SelectTrigger className="h-9 w-[80px]">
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
                    <ReportPagination
                      currentPage={currentPage}
                      totalPages={isGlobalSearchActive ? 1 : totalPages}
                      onPageChange={handlePageChange}
                      showFirstLast={false}
                    />
                  </div>
                </div>
              </>
            )}

            {/* ── PATIENTS TAB ───────────────────────────────────────────── */}
            {activeTab === 'patients' && (
              <>
                {/* Patients Toolbar */}
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between px-6 py-4 border-b border-border gap-4">
                  <div className="flex items-center gap-3">
                    <Button
                      variant={isPatientSelectMode ? 'default' : 'outline'}
                      size="sm"
                      className="h-9"
                      onClick={() => {
                        setIsPatientSelectMode(prev => {
                          if (prev) {
                            setSelectedPatientIds(new Set());
                            setIsPatientGlobalSelectAll(false);
                          }
                          return !prev;
                        });
                      }}
                    >
                      {isPatientSelectMode ? 'Cancel' : 'Select'}
                    </Button>
                    {(isPatientGlobalSelectAll || selectedPatientIds.size > 0) && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-9 gap-2"
                        onClick={() => setIsPatientWhatsAppOpen(true)}
                      >
                        <MessageCircle className="h-4 w-4" />
                        WhatsApp
                      </Button>
                    )}
                  </div>
                  <SearchInput
                    value={patientSearchQuery}
                    onChange={setPatientSearchQuery}
                    placeholder="Search by name"
                    inputTextClassName="text-base"
                    inputWidthClassName="w-full min-w-[200px] sm:w-[280px]"
                    className="sm:max-w-[320px]"
                  />
                </div>

                {/* Patients Table */}
                <div className="flex-1 overflow-y-auto relative">
                  <table className="w-full">
                    <thead className="sticky top-0 bg-table-header z-10">
                      <tr className="border-y border-border">
                        <th className={`table-header-cell px-6 ${isPatientSelectMode ? 'w-[116px]' : 'w-10'}`}>
                          {isPatientSelectMode && (
                            <div className="flex items-center gap-2">
                              <Checkbox
                                id="crm-patients-select-all"
                                checked={isPatientGlobalSelectAll || isPatientCurrentPageAllSelected}
                                onCheckedChange={(c) => {
                                  setIsPatientGlobalSelectAll(!!c);
                                  if (!c) setSelectedPatientIds(new Set());
                                }}
                              />
                              <label htmlFor="crm-patients-select-all" className="cursor-pointer whitespace-nowrap">
                                Select All
                              </label>
                            </div>
                          )}
                        </th>
                        <th className="table-header-cell w-[35%] text-left">Basic Info</th>
                        <th className="table-header-cell w-[30%] text-left">Patient ID</th>
                        <th className="table-header-cell w-[35%] text-left">Contact</th>
                      </tr>
                    </thead>
                    <tbody>
                      {displayedPatients.map((p) => (
                        <tr
                          key={p.id}
                          className="border-b border-border last:border-b-0 hover:bg-muted/50 transition-colors"
                        >
                          <td className="px-6 py-4 align-top" onClick={(e) => e.stopPropagation()}>
                            {isPatientSelectMode && (
                              <div className="flex h-5 items-center">
                                <Checkbox
                                  checked={isPatientGlobalSelectAll || selectedPatientIds.has(p.id)}
                                  onCheckedChange={(c) => {
                                    const next = new Set(selectedPatientIds);
                                    if (c) next.add(p.id); else next.delete(p.id);
                                    setSelectedPatientIds(next);
                                    if (isPatientGlobalSelectAll) setIsPatientGlobalSelectAll(false);
                                  }}
                                  aria-label={`Select patient ${p.name}`}
                                />
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-4 align-top">
                            <p className="text-sm font-semibold text-foreground">
                              <HighlightText text={formatPatientListName(p)} highlight={patientSearchHighlight} />
                            </p>
                            <p className="text-xs text-muted-foreground">
                              <HighlightText text={p.age} highlight={patientSearchHighlight} /> | <HighlightText text={p.gender} highlight={patientSearchHighlight} />
                            </p>
                          </td>
                          <td className="px-4 py-4 align-top text-xs text-muted-foreground">
                            <p>
                              <span className="font-medium text-foreground">GDID&nbsp;</span>
                              <HighlightText text={p.gdid} highlight={patientSearchHighlight} />
                            </p>
                            {p.additionalId && (
                              <p>
                                <span className="font-medium text-foreground">ID&nbsp;</span>
                                <HighlightText text={p.additionalId} highlight={patientSearchHighlight} />
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-4 align-top text-sm text-muted-foreground">
                            <p className="font-medium text-foreground">
                              <HighlightText text={p.phone} highlight={patientSearchHighlight} />
                            </p>
                            {p.email && (
                              <p className="truncate text-xs">
                                <HighlightText text={p.email} highlight={patientSearchHighlight} />
                              </p>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>

                  {(patientIsLoading || (isGlobalSearchActive && isGlobalSearching)) && (
                    <div className="flex justify-center items-center py-12 absolute inset-0 bg-background/50 z-20">
                      <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
                    </div>
                  )}
                  {displayedPatients.length === 0 && !patientIsLoading && (!isGlobalSearchActive || !isGlobalSearching) && (
                    <div className="text-center py-6 text-base text-muted-foreground">
                      {isGlobalSearchActive
                        ? `No patients found matching "${globalSearchQuery.trim()}".`
                        : patientDebouncedSearch
                        ? `No patients found for "${patientDebouncedSearch}".`
                        : 'No patients found.'}
                    </div>
                  )}
                </div>

                {/* Patients Pagination Footer */}
                <div className="flex flex-col items-stretch justify-between gap-3 border-t border-border/60 px-6 py-4 bg-card sm:flex-row sm:items-center mt-auto shrink-0">
                  <div className="text-sm text-muted-foreground">
                    {isGlobalSearchActive
                      ? `Showing ${displayedPatients.length} of ${filteredPatients.length} patient${filteredPatients.length !== 1 ? 's' : ''}`
                      : `Showing ${displayedPatients.length} patient${displayedPatients.length !== 1 ? 's' : ''}`}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                      <span>Rows / page</span>
                      <Select
                        value={String(patientPageSize)}
                        onValueChange={(v) => {
                          setPatientPageSize(Number(v) as (typeof PAGE_SIZES)[number]);
                          setPatientCurrentUpto(0);
                        }}
                      >
                        <SelectTrigger className="h-9 w-[80px]">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {PAGE_SIZES.map((n) => (
                            <SelectItem key={n} value={String(n)}>{n}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="flex gap-1">
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={patientCurrentUpto === 0 || patientIsLoading || (isGlobalSearchActive && isGlobalSearching)}
                        onClick={() => {
                          const nextUpto = Math.max(0, patientCurrentUpto - patientPageSize);
                          setPatientCurrentUpto(nextUpto);
                          if (!isGlobalSearchActive) fetchCrmPatients(nextUpto);
                        }}
                      >
                        Previous
                      </Button>
                      <Button variant="default" size="sm" disabled>
                        Page {patientCurrentPage}
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={
                          (isGlobalSearchActive ? patientCurrentUpto + patientPageSize >= filteredPatients.length : !patientHasMore) ||
                          patientIsLoading ||
                          (isGlobalSearchActive && isGlobalSearching)
                        }
                        onClick={() => {
                          const nextUpto = patientCurrentUpto + patientPageSize;
                          setPatientCurrentUpto(nextUpto);
                          if (!isGlobalSearchActive) fetchCrmPatients(nextUpto);
                        }}
                      >
                        Next
                      </Button>
                    </div>
                  </div>
                </div>
              </>
            )}

          </div>
        </div>
      </div>

      <CreateLeadDialog
        open={isCreateLeadOpen}
        onOpenChange={(open) => {
          setIsCreateLeadOpen(open);
          if (!open) setEditingLead(null);
        }}
        onSaved={() => fetchLeads()}
        lead={editingLead}
      />
      <WhatsAppDialog
        open={isWhatsAppOpen}
        onOpenChange={setIsWhatsAppOpen}
        selectedLeadIds={Array.from(selectedLeadIds)}
        isAllSelected={isGlobalSelectAll}
        source="leads"
      />
      <WhatsAppDialog
        open={isPatientWhatsAppOpen}
        onOpenChange={setIsPatientWhatsAppOpen}
        selectedLeadIds={Array.from(selectedPatientIds)}
        isAllSelected={isPatientGlobalSelectAll}
        source="patients"
      />
      <NewAppointmentSheet open={isNewAppointmentOpen} onOpenChange={setIsNewAppointmentOpen} />

      <AlertDialog open={!!leadToDelete} onOpenChange={(open) => !open && setLeadToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Are you sure?</AlertDialogTitle>
            <AlertDialogDescription>
              This action cannot be undone. This will permanently delete this lead.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction 
              onClick={() => leadToDelete && handleDelete(leadToDelete)}
              className="bg-coral hover:bg-coral/90 text-white"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </MainLayout>
  );
};

export default CRM;
