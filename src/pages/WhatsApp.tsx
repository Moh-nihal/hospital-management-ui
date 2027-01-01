import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import MainLayout from '@/components/layout/MainLayout';
import GradientHeader from '@/components/header/GradientHeader';
import {
  LayoutTemplate,
  Send,
  Search,
  MessageCircle,
  CheckCheck,
  Check,
  Clock,
  AlertCircle,
  CheckCircle2,
  X,
  Calendar,
  FlaskConical,
  Megaphone,
  Heart,
  Pencil,
  Eye,
  Trash2,
  MessageSquare,
  Image as ImageIcon,
} from 'lucide-react';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { ReportPagination } from '@/components/table/ReportPagination';
import { useToast } from '@/hooks/use-toast';
import {
  WORKFLOW_URL,
  GLOBAL_SEARCH_WORKFLOW_ID,
  GLOBAL_SEARCH_WHATSAPP_ACTION,
  GLOBAL_SEARCH_WHATSAPP_TEMPLATE_ACTION,
} from '@/config';
import { getJwtToken } from '@/lib/authService';
import { readLoggedInUserEmail, postToWorkflow, cleanParsedArray } from '@/lib/api';
import NewAppointmentSheet from '@/components/appointments/NewAppointmentSheet';
import { useGlobalSearch } from '@/context/GlobalSearchContext';
import { extractGlobalSearchRawRows, matchesGlobalSearch } from '@/lib/globalSearchFilter';
import { attachPatientNameSearchPayload } from '@/lib/patientDisplay';
import HighlightText from '@/components/ui/HighlightText';
import { useWhatsAppAdvancedFilterOptional } from '@/context/WhatsAppAdvancedFilterContext';
import {
  attachWhatsAppAdvancedFilterPayload,
  emptyWhatsAppAdvancedFilterValues,
  countWhatsAppAdvancedFiltersApplied,
  WHATSAPP_STATUS_OPTIONS,
  formatDateToDdMmYyyy,
  parseWhatsAppLogsResponse,
  estimateTotal,
  type WhatsAppAdvancedFilterValues,
  type WhatsAppLogRecord,
} from '@/lib/whatsappWorkflow';
import { billDateToPayloadFormatDdMmYyyy } from '@/lib/pharmacySalesSummaryWorkflow';

type Tab = 'log' | 'confirm' | 'templates';
const PAGE_SIZES = [10, 25, 50, 100] as const;

const WhatsApp = () => {
  const { toast } = useToast();
  const { query: globalSearchQuery } = useGlobalSearch();
  const [activeTab, setActiveTab] = useState<Tab>('log');
  const [isNewAppointmentOpen, setIsNewAppointmentOpen] = useState(false);
  
  // Template Management State
  const [templates, setTemplates] = useState<any[]>([]);
  const [isLoadingTemplates, setIsLoadingTemplates] = useState(false);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [templateSearchQuery, setTemplateSearchQuery] = useState('');
  const [previewTemplate, setPreviewTemplate] = useState<any | null>(null);

  // Message Log State
  const [logs, setLogs] = useState<WhatsAppLogRecord[]>([]);
  const [allFetchedLogs, setAllFetchedLogs] = useState<any[]>([]);
  const [logTotalCount, setLogTotalCount] = useState<number | null>(null);
  const [isLoadingLogs, setIsLoadingLogs] = useState(false);
  const [logSearchQuery, setLogSearchQuery] = useState('');
  const [debouncedLogSearchQuery, setDebouncedLogSearchQuery] = useState('');
  const [logCurrentUpto, setLogCurrentUpto] = useState(0);
  const whatsappFilterContext = useWhatsAppAdvancedFilterOptional();
  const [localAdvancedFilters, setLocalAdvancedFilters] = useState<WhatsAppAdvancedFilterValues>(() =>
    emptyWhatsAppAdvancedFilterValues()
  );

  const advancedFilters = whatsappFilterContext ? whatsappFilterContext.advancedFilters : localAdvancedFilters;
  const setAdvancedFilters = whatsappFilterContext ? whatsappFilterContext.setAdvancedFilters : setLocalAdvancedFilters;
  const appliedFilterCount = whatsappFilterContext
    ? whatsappFilterContext.appliedFilterCount
    : countWhatsAppAdvancedFiltersApplied(localAdvancedFilters);

  // Synchronize active tab to the context so SearchBar knows when Message Log tab is active
  useEffect(() => {
    if (whatsappFilterContext) {
      whatsappFilterContext.setActiveTab(activeTab);
    }
  }, [activeTab, whatsappFilterContext]);

  const [logRowsPerPage, setLogRowsPerPage] = useState<(typeof PAGE_SIZES)[number]>(50);
  
  // Global search workflow state
  const [globalSearchResults, setGlobalSearchResults] = useState<any[] | null>(null);
  const [globalSearchTemplateResults, setGlobalSearchTemplateResults] = useState<any[] | null>(null);
  const [isGlobalSearching, setIsGlobalSearching] = useState(false);
  const globalSearchAbortRef = useRef<AbortController | null>(null);
  const globalSearchGenerationRef = useRef(0);

  const isMountedRef = useRef(true);
  const abortControllerRef = useRef<AbortController | null>(null);
  const logFetchGenerationRef = useRef(0);

  // Debounce Log Search Query
  useEffect(() => {
    const t = window.setTimeout(() => {
      setDebouncedLogSearchQuery(logSearchQuery.trim());
    }, 500);
    return () => window.clearTimeout(t);
  }, [logSearchQuery]);

  // Trigger global search workflow when top search bar has a query
  useEffect(() => {
    const query = globalSearchQuery.trim();
    if (!query) {
      globalSearchAbortRef.current?.abort();
      setIsGlobalSearching(false);
      setGlobalSearchResults(null);
      setGlobalSearchTemplateResults(null);
      return;
    }

    setIsGlobalSearching(true);
    const generation = ++globalSearchGenerationRef.current;

    const timer = window.setTimeout(async () => {
      globalSearchAbortRef.current?.abort();
      const controller = new AbortController();
      globalSearchAbortRef.current = controller;

      setIsGlobalSearching(true);
      try {
        if (activeTab === 'templates') {
          const searchPayload: Record<string, unknown> = {
            name: query,
            action: GLOBAL_SEARCH_WHATSAPP_TEMPLATE_ACTION,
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
              console.error('WhatsApp template global search workflow error:', error);
            }
            if (generation === globalSearchGenerationRef.current) {
              setGlobalSearchTemplateResults([]);
            }
            return;
          }

          if (!data) {
            if (generation === globalSearchGenerationRef.current) {
              setGlobalSearchTemplateResults([]);
            }
            return;
          }

          const rawRows = extractGlobalSearchRawRows(data);
          const parsed = cleanParsedArray(rawRows);

          const mapped = parsed.map((item: any, i: number) => ({
            id: String(item.rowID || item.id || item.TemplateID || item.templateid || i),
            rowID: String(item.rowID || item.id || item.TemplateID || item.templateid || i),
            TemplateID: item.TemplateID || item.templateid || item.template_id || '',
            TemplateName: item.TemplateName || item.templatename || item.name || '',
            templatename: item.templatename || item.TemplateName || item.name || '',
            TemplateMessage: item.TemplateMessage || item.templatemessage || item.message || '',
            templatemessage: item.templatemessage || item.TemplateMessage || item.message || '',
            TemplateType: item.TemplateType || item.templatetype || item.type || 'text',
            templatetype: item.templatetype || item.TemplateType || item.type || 'text',
            TemplateFileURL: item.TemplateFileURL || item.templatefileurl || item.fileurl || item.FileUrl || item.upload_file || item.mediaurl || item.MediaUrl || '',
            TemplateFileData: item.TemplateFileData || item.templatefiledata || item.filedata || item.FileData || '',
            raw: item,
          }));

          const seenIds = new Set<string>();
          const uniqueMapped = mapped.filter((item) => {
            const key = item.id || item.TemplateName;
            if (seenIds.has(key)) return false;
            seenIds.add(key);
            return true;
          });

          const filtered = uniqueMapped.filter((item) =>
            matchesGlobalSearch(query, [
              item.templatename,
              item.templatemessage,
              item.templatetype,
            ])
          );

          if (generation === globalSearchGenerationRef.current) {
            setGlobalSearchTemplateResults(filtered);
          }
        } else {
          const searchPayload: Record<string, unknown> = {
            name: query,
            action: GLOBAL_SEARCH_WHATSAPP_ACTION,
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
              console.error('WhatsApp global search workflow error:', error);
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
            const name = item.Name || item.name || item.PatientName || item.patientName || item.PatientFullName || item.FullName || item.fullName || '-';
            const phone = item.PhoneNumber || item.Phone_Number || item.Phone || item.phone || item.MobileNo || item.mobileNo || item.MobileNumber || item.mobileNumber || '-';
            const messageType = item.MessageType || item.messageType || item.TemplateType || item.templateType || item.AppointmentType || item.Type || item.type || 'WhatsApp';
            const messageContent = item.Message || item.message || item.TemplateMessage || item.templateMessage || item.Notes || item.notes || '-';
            const rawDate = item.Date || item.date || item.SentOn || item.sentOn || item.CreatedDate || item.createdDate || item.CreatedOn || item.createdOn || item.LastFollowUp || item.CalledOn || '';
            const rawTime = item.Time || item.time || '';
            const status = item.MessageStatus || item.messageStatus || item.Status || item.status || item.Stage || item.stage || item.CallStatus || 'Delivered';
            const rowId = String(item.rowID || item.id || item.LeadID || item.Patient_GDID || item.GDID || item.Lead_ID || i);

            return {
              id: rowId,
              rowID: rowId,
              Name: name,
              PatientName: name,
              PhoneNumber: phone,
              Phone: phone,
              MessageType: messageType,
              Message: messageContent,
              Date: rawDate,
              SentOn: rawDate,
              Time: rawTime,
              MessageStatus: status,
              Status: status,
              Source: item.Source || item.source || '',
              raw: item,
            };
          });

          // Deduplicate records by id or unique compound key
          const seenIds = new Set<string>();
          const uniqueMapped = mapped.filter((item) => {
            const key = item.id || `${item.Name}_${item.PhoneNumber}`;
            if (seenIds.has(key)) return false;
            seenIds.add(key);
            return true;
          });

          // Filter by search query for high precision
          const filtered = uniqueMapped.filter((item) =>
            matchesGlobalSearch(query, [
              item.Name,
              item.PhoneNumber,
              item.MessageType,
              item.Message,
              item.Date,
              item.Time,
              item.Status,
            ])
          );

          if (generation === globalSearchGenerationRef.current) {
            setGlobalSearchResults(filtered);
          }
        }
      } catch (err: any) {
        if (err.name === 'AbortError') return;
        console.error('WhatsApp global search error:', err);
        if (generation === globalSearchGenerationRef.current) {
          if (activeTab === 'templates') {
            setGlobalSearchTemplateResults([]);
          } else {
            setGlobalSearchResults([]);
          }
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
  }, [globalSearchQuery, activeTab]);
  
  // Form State
  const [templateName, setTemplateName] = useState('');
  const [templateMessage, setTemplateMessage] = useState('');
  const [templateType, setTemplateType] = useState('text');
  const [file, setFile] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [existingFileUrl, setExistingFileUrl] = useState<string | null>(null);
  const [existingFileData, setExistingFileData] = useState<string | null>(null);
  const [editingTemplateId, setEditingTemplateId] = useState<string | null>(null);
  const [editingTemplateInternalId, setEditingTemplateInternalId] = useState<string | null>(null);

  const fetchTemplates = async () => {
    setIsLoadingTemplates(true);
    try {
      const fd = new FormData();
      fd.append("action", "getdetails");
      
      if (selectedCategory && selectedCategory !== 'all') {
        fd.append("SearchParam", selectedCategory);
      }
      
      const token = getJwtToken();
      const response = await fetch(`${WORKFLOW_URL}/wf-crm-leadswhatsapptemplate`, {
        method: "POST",
        body: fd,
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });

      if (!response.ok) throw new Error(`Failed to fetch templates: ${response.status}`);

      const resText = await response.text();
      let data;
      try { data = JSON.parse(resText); } catch { data = resText; }
      
      let parsed: any[] = [];
      if (Array.isArray(data)) parsed = data;
      else if (data && typeof data.data === 'string') {
        try { parsed = JSON.parse(data.data); } catch(e){}
      } else if (data && Array.isArray(data.data)) {
        parsed = data.data;
      } else if (data && data.Out && data.Out.Data) {
        try { parsed = JSON.parse(data.Out.Data); } catch(e){}
      } else if (Array.isArray(data) && data[0] && data[0].Out && typeof data[0].Out.Data === 'string') {
        try { parsed = JSON.parse(data[0].Out.Data); } catch(e){}
      }
      
      if (Array.isArray(parsed)) {
        parsed = parsed.filter((t: any) => t && Object.keys(t).length > 0 && (t.TemplateName || t.rowID || t.TemplateType));
      }

      setTemplates(parsed || []);
    } catch (e: any) {
      console.error(e);
      toast({ title: "Error", description: e.message || "Failed to fetch templates.", variant: "destructive" });
    } finally {
      setIsLoadingTemplates(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'templates' || activeTab === 'log') {
      fetchTemplates();
    }
  }, [activeTab, selectedCategory]);

  const fetchLogs = useCallback(async () => {
    if (!isMountedRef.current) return;
    if (abortControllerRef.current) abortControllerRef.current.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;
    const generation = ++logFetchGenerationRef.current;

    setIsLoadingLogs(true);
    try {
      try {
        const refreshPayload: any = {
          action: "refresh",
          limit: logRowsPerPage.toString(),
          upto: logCurrentUpto.toString(),
          userEmail: readLoggedInUserEmail()
        };
        if (debouncedLogSearchQuery) refreshPayload.searchParams = debouncedLogSearchQuery;
        attachWhatsAppAdvancedFilterPayload(refreshPayload, advancedFilters, { setAction: false });

        await postToWorkflow<any>(
          "wf-crm-whatsappmessagelog",
          refreshPayload,
          controller.signal
        );
      } catch (err: any) {
        if (err === "Request cancelled" || err.name === "AbortError") return;
        console.error("Failed to refresh logs before getdetails", err);
      }

      if (!isMountedRef.current || generation !== logFetchGenerationRef.current) return;

      const hasActiveFilters = Boolean(
        advancedFilters.status.trim() ||
        advancedFilters.dateFrom.trim() ||
        advancedFilters.dateTo.trim()
      );

      const payload: any = {
        action: hasActiveFilters ? "advancesearch" : "getdetails",
        limit: logRowsPerPage.toString(),
        upto: logCurrentUpto.toString(),
        userEmail: readLoggedInUserEmail()
      };
      
      if (debouncedLogSearchQuery) payload.searchParams = debouncedLogSearchQuery;
      attachWhatsAppAdvancedFilterPayload(payload, advancedFilters);

      const { data, error } = await postToWorkflow<any>(
        "wf-crm-whatsappmessagelog",
        payload,
        controller.signal
      );

      if (!isMountedRef.current || generation !== logFetchGenerationRef.current) return;
      if (error && error !== "Request cancelled") {
        throw new Error(error);
      }
      
      const { rows: parsedRows, totalCount: remoteTotalCount } = parseWhatsAppLogsResponse(data);
      setLogs(parsedRows);
      if (remoteTotalCount !== undefined) {
        setLogTotalCount(remoteTotalCount);
      } else {
        setLogTotalCount(null);
      }
      setAllFetchedLogs((prev) => {
        const newMap = new Map(prev.map((l: any) => [l.rowID || l.id, l]));
        parsedRows.forEach((l) => newMap.set(l.rowID || l.id, l));
        return Array.from(newMap.values());
      });
    } catch (e: any) {
      if (e.name === "AbortError") return;
      console.error(e);
      toast({ title: "Error", description: e.message || "Failed to fetch message logs.", variant: "destructive" });
    } finally {
      if (isMountedRef.current && generation === logFetchGenerationRef.current) {
        setIsLoadingLogs(false);
      }
    }
  }, [logCurrentUpto, debouncedLogSearchQuery, advancedFilters, logRowsPerPage, toast]);

  useEffect(() => {
    setLogCurrentUpto(0);
    setAllFetchedLogs([]);
    setLogTotalCount(null);
  }, [debouncedLogSearchQuery, advancedFilters]);

  useEffect(() => {
    if (activeTab === 'log') {
      fetchLogs();
    }
  }, [activeTab, fetchLogs]);

  useEffect(() => {
    return () => {
      isMountedRef.current = false;
      if (abortControllerRef.current) abortControllerRef.current.abort();
    };
  }, []);

  const handleSave = async () => {
    if (!templateName.trim() || !templateMessage.trim() || !templateType) {
      toast({ title: "Missing Fields", description: "Please fill out all required fields.", variant: "destructive" });
      return;
    }

    if (templateType === 'media' && !file && !existingFileUrl) {
      toast({ title: "Missing File", description: "Please upload a media file.", variant: "destructive" });
      return;
    }

    setIsSaving(true);
    try {
      const fd = new FormData();
      const isUpdate = !!editingTemplateId;
      fd.append("action", isUpdate ? "updatetemplate" : "addtemplate");
      if (isUpdate) {
        fd.append("rowID", editingTemplateId);
        if (editingTemplateInternalId) fd.append("TemplateID", editingTemplateInternalId);
      }
      
      fd.append("templatename", templateName);
      fd.append("templatemessage", templateMessage);
      fd.append("templatetype", templateType);

      if (templateType === 'media') {
        if (file) {
          fd.append("upload_file[]", file);
          let ftype = 'image';
          if (file.type === 'application/pdf') ftype = 'pdf';
          fd.append("filetype", ftype);
        } else if (existingFileData && isUpdate) {
          fd.append("filedata", existingFileData);
          let ext = existingFileUrl?.split('.').pop()?.toLowerCase() || '';
          let ftype = 'image';
          if (ext === 'pdf') ftype = 'pdf';
          fd.append("filetype", ftype);
        }
      }

      const token = getJwtToken();
      const response = await fetch(`${WORKFLOW_URL}/wf-crm-leadswhatsapptemplate`, {
        method: "POST",
        body: fd,
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });

      if (!response.ok) throw new Error(`Failed to save template: ${response.status}`);

      const resText = await response.text();
      if (resText.includes("TemplateWithThisNameAlreadyExist")) {
        toast({ title: "Template Name Exists", description: "A template with this name already exists.", variant: "destructive" });
        setIsSaving(false);
        return;
      }

      toast({
        title: editingTemplateId ? "Template Updated" : "Template Saved",
        description: editingTemplateId ? "Template updated successfully." : "Template created successfully.",
      });
      
      setIsFormOpen(false);
      fetchTemplates();
    } catch (e: any) {
      console.error(e);
      toast({ title: "Error", description: e.message || "Failed to save template.", variant: "destructive" });
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Are you sure you want to delete this template?")) return;
    try {
      const fd = new FormData();
      fd.append("action", "deletetemplate");
      fd.append("rowID", id);

      const token = getJwtToken();
      const response = await fetch(`${WORKFLOW_URL}/wf-crm-leadswhatsapptemplate`, {
        method: "POST",
        body: fd,
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });

      if (!response.ok) throw new Error(`Failed to delete: ${response.status}`);
      
      toast({ title: "Template Deleted", description: "The template has been deleted successfully." });
      fetchTemplates();
    } catch (e: any) {
      console.error(e);
      toast({ title: "Error", description: e.message || "Failed to delete template.", variant: "destructive" });
    }
  };

  const openCreateForm = () => {
    setEditingTemplateId(null);
    setEditingTemplateInternalId(null);
    setTemplateName('');
    setTemplateMessage('');
    setTemplateType('text');
    setFile(null);
    setExistingFileUrl(null);
    setExistingFileData(null);
    setIsFormOpen(true);
  };

  const openEditForm = (t: any) => {
    setEditingTemplateId(t.id || t.rowID);
    setEditingTemplateInternalId(t.TemplateID || t.templateid || t.templateID || t.template_id || '');
    setTemplateName(t.templatename || t.TemplateName || t.name || '');
    setTemplateMessage(t.templatemessage || t.TemplateMessage || t.message || '');
    const backendType = t.templatetype || t.TemplateType || t.type || '';
    setTemplateType(backendType.toLowerCase() === 'textonly' ? 'text' : (backendType || 'text'));
    
    const fileUrlStr = t.TemplateFileURL || t.templatefileurl || t.fileurl || t.FileUrl || t.fileUrl || t.file_url || t.upload_file || t.uploadfile || t.UploadFile || t.file || t.File || t.url || t.Url || t.mediaurl || t.MediaUrl || t.media_url || t.templatefile || t.TemplateFile || '';
    const fileDataStr = t.filedata || t.FileData || t.file_data || t.TemplateFileData || t.templatefiledata || '';
    setExistingFileUrl(fileUrlStr);
    setExistingFileData(fileDataStr);
    setFile(null);
    setIsFormOpen(true);
  };

  const isGlobalSearchActive = Boolean(globalSearchQuery.trim());

  const searchHighlight = useMemo(() => {
    if (isGlobalSearchActive) return globalSearchQuery.trim();
    if (activeTab === 'log' && debouncedLogSearchQuery.trim()) return debouncedLogSearchQuery.trim();
    if (activeTab === 'templates' && templateSearchQuery.trim()) return templateSearchQuery.trim();
    return '';
  }, [isGlobalSearchActive, globalSearchQuery, activeTab, debouncedLogSearchQuery, templateSearchQuery]);

  const filteredLogs = logs.filter(log => {
    if (!logSearchQuery) return true;
    const name = (log.Name || log.PatientName || '').toLowerCase();
    const phone = (log.PhoneNumber || log.Phone || '').toLowerCase();
    const msg = (log.Message || '').toLowerCase();
    const q = logSearchQuery.toLowerCase();
    return name.includes(q) || phone.includes(q) || msg.includes(q);
  });

  const displayLogs = useMemo(() => {
    if (isGlobalSearchActive) {
      return globalSearchResults ?? [];
    }
    return filteredLogs;
  }, [isGlobalSearchActive, globalSearchResults, filteredLogs]);

  const filteredTemplates = templates.filter(t => {
    if (selectedCategory && selectedCategory !== 'all') {
      const typeStr = (t.templatetype || t.TemplateType || t.type || '').toLowerCase();
      if (selectedCategory === 'media') {
        if (typeStr !== 'media') return false;
      } else if (selectedCategory === 'text') {
        if (typeStr === 'media') return false;
      }
    }
    if (!templateSearchQuery) return true;
    const nameStr = (t.templatename || t.TemplateName || t.name || '').toLowerCase();
    const msgStr = (t.templatemessage || t.TemplateMessage || t.message || '').toLowerCase();
    const q = templateSearchQuery.toLowerCase();
    return nameStr.includes(q) || msgStr.includes(q);
  });

  const displayTemplates = useMemo(() => {
    if (isGlobalSearchActive) {
      const source = globalSearchTemplateResults ?? [];
      return source.filter(t => {
        if (selectedCategory && selectedCategory !== 'all') {
          const typeStr = (t.templatetype || t.TemplateType || t.type || '').toLowerCase();
          if (selectedCategory === 'media') return typeStr === 'media';
          if (selectedCategory === 'text') return typeStr !== 'media';
        }
        if (templateSearchQuery.trim()) {
          const q = templateSearchQuery.toLowerCase();
          const nameStr = (t.templatename || t.TemplateName || t.name || '').toLowerCase();
          const msgStr = (t.templatemessage || t.TemplateMessage || t.message || '').toLowerCase();
          return nameStr.includes(q) || msgStr.includes(q);
        }
        return true;
      });
    }
    return filteredTemplates;
  }, [isGlobalSearchActive, globalSearchTemplateResults, filteredTemplates, selectedCategory, templateSearchQuery]);

  const getFooterText = () => {
    switch (activeTab) {
      case 'log': {
        if (isGlobalSearchActive) {
          return `Showing ${displayLogs.length} ${displayLogs.length === 1 ? 'record' : 'records'}`;
        }
        const fromRecord = displayLogs.length === 0 ? 0 : logCurrentUpto + 1;
        const toRecord = Math.min(logCurrentUpto + displayLogs.length, estimatedTotalRecords);
        if (logTotalCount != null) {
          return `Showing ${fromRecord} to ${toRecord} of ${logTotalCount} records`;
        }
        return `Showing ${fromRecord} to ${toRecord} records`;
      }
      case 'confirm': return 'Showing 1 to 4 of 4 records';
      case 'templates': return `Showing ${displayTemplates.length} ${displayTemplates.length === 1 ? 'template' : 'templates'}`;
      default: return '';
    }
  };

  const handleLogPageChange = (page: number) => {
    setLogCurrentUpto((page - 1) * logRowsPerPage);
  };
  const logCurrentPage = Math.floor(logCurrentUpto / logRowsPerPage) + 1;
  const logHasMore = logs.length === logRowsPerPage;

  const estimatedTotalRecords = useMemo(() => {
    return estimateTotal(
      logs.length,
      logCurrentPage,
      logRowsPerPage,
      logTotalCount ?? undefined,
    );
  }, [logs.length, logCurrentPage, logRowsPerPage, logTotalCount]);

  const logTotalPages = useMemo(() => {
    return Math.max(1, Math.ceil(estimatedTotalRecords / logRowsPerPage));
  }, [estimatedTotalRecords, logRowsPerPage]);

  return (
    <MainLayout activeNavItem="whatsapp" showTopSearch>
      <div className="flex flex-col min-h-0 h-full bg-[#f8fafc] flex-1">
        
        {/* PAGE HEADER */}
        <GradientHeader 
          title="WhatsApp for" 
          onNewAppointmentClick={() => setIsNewAppointmentOpen(true)}
        />
        <NewAppointmentSheet open={isNewAppointmentOpen} onOpenChange={setIsNewAppointmentOpen} />
        
        <div className="flex items-center justify-between px-6 bg-white border-b border-border shrink-0 shadow-sm">
          <div className="flex gap-2 pt-2">
            <div
              className={`px-4 py-2.5 text-sm cursor-pointer border-b-2 font-medium transition-all whitespace-nowrap ${
                activeTab === 'log' ? 'text-foreground border-blue-600' : 'text-muted-foreground border-transparent hover:text-foreground'
              }`}
              onClick={() => setActiveTab('log')}
            >
              Message Log
            </div>
            <div
              className={`px-4 py-2.5 text-sm cursor-pointer border-b-2 font-medium transition-all whitespace-nowrap ${
                activeTab === 'confirm' ? 'text-foreground border-blue-600' : 'text-muted-foreground border-transparent hover:text-foreground'
              }`}
              onClick={() => setActiveTab('confirm')}
              style={{ display: 'none' }}
            >
              Confirmation
            </div>
            <div
              className={`px-4 py-2.5 text-sm cursor-pointer border-b-2 font-medium transition-all whitespace-nowrap ${
                activeTab === 'templates' ? 'text-foreground border-blue-600' : 'text-muted-foreground border-transparent hover:text-foreground'
              }`}
              onClick={() => setActiveTab('templates')}
            >
              Templates
            </div>
          </div>
        </div>

        {/* PAGE BODY */}
        <div className="p-5 md:px-7 md:py-5 flex flex-col flex-1 min-h-0 overflow-y-auto">
          
          {/* MESSAGE LOG TAB */}
          {activeTab === 'log' && (
            <div className="flex flex-col flex-1">
              <div className="flex items-center gap-2.5 mb-4 flex-wrap">
                <select 
                  className="py-1.5 px-2.5 border border-border/50 rounded-md bg-background text-foreground text-[13px] cursor-pointer outline-none focus:border-primary"
                  value={advancedFilters.status || 'all'}
                  onChange={(e) => {
                    const val = e.target.value === 'all' ? '' : e.target.value;
                    setAdvancedFilters({
                      ...advancedFilters,
                      status: val,
                    });
                  }}
                >
                  <option value="all">All Status</option>
                  {WHATSAPP_STATUS_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>

                {(advancedFilters.dateFrom || advancedFilters.dateTo) && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-0.5 text-xs text-primary font-medium">
                    Date:{' '}
                    {advancedFilters.dateFrom ? formatDateToDdMmYyyy(advancedFilters.dateFrom) : ''}
                    {advancedFilters.dateFrom && advancedFilters.dateTo ? ' to ' : ''}
                    {!advancedFilters.dateFrom && advancedFilters.dateTo ? 'Up to ' : ''}
                    {advancedFilters.dateTo ? formatDateToDdMmYyyy(advancedFilters.dateTo) : ''}
                    <button
                      type="button"
                      className="hover:text-primary/70 ml-0.5"
                      onClick={() => setAdvancedFilters({ ...advancedFilters, dateFrom: '', dateTo: '' })}
                      aria-label="Remove date filter"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                )}

                {appliedFilterCount > 0 && (
                  <button
                    type="button"
                    className="text-xs text-muted-foreground hover:text-foreground underline ml-1"
                    onClick={() => setAdvancedFilters(emptyWhatsAppAdvancedFilterValues())}
                  >
                    Clear
                  </button>
                )}
                <div className="ml-auto relative flex items-center">
                  <Search className="absolute left-2.5 h-[15px] w-[15px] text-muted-foreground" />
                  <input
                    type="text"
                    placeholder="Search by patient name"
                    value={logSearchQuery}
                    onChange={(e) => setLogSearchQuery(e.target.value)}
                    className="py-1.5 pr-3 pl-8 border border-border/50 rounded-md text-[13px] bg-background text-foreground outline-none w-[200px] focus:border-[#2d7dd2] transition-colors"
                  />
                </div>
              </div>
              
              <div className="bg-background border border-border/50 rounded-lg overflow-x-auto shrink-0 shadow-sm">
                <table className="w-full border-collapse text-[13px]">
                  <thead className="bg-background">
                    <tr>
                      <th className="px-3.5 py-2.5 text-left font-medium text-[12px] text-[#2d7dd2] border-b border-border/50">Patient</th>
                      <th className="px-3.5 py-2.5 text-left font-medium text-[12px] text-[#2d7dd2] border-b border-border/50">Phone Number</th>
                      <th className="px-3.5 py-2.5 text-left font-medium text-[12px] text-[#2d7dd2] border-b border-border/50">Type</th>
                      <th className="px-3.5 py-2.5 text-left font-medium text-[12px] text-[#2d7dd2] border-b border-border/50 w-[30%]">Message</th>
                      <th className="px-3.5 py-2.5 text-left font-medium text-[12px] text-[#2d7dd2] border-b border-border/50">Source</th>
                      <th className="px-3.5 py-2.5 text-left font-medium text-[12px] text-[#2d7dd2] border-b border-border/50">Sent On</th>
                      <th className="px-3.5 py-2.5 text-left font-medium text-[12px] text-[#2d7dd2] border-b border-border/50">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {isLoadingLogs || (isGlobalSearchActive && isGlobalSearching) ? (
                      <tr>
                        <td colSpan={7} className="px-3.5 py-8 text-center">
                          <div className="inline-block animate-spin rounded-full h-6 w-6 border-b-2 border-primary"></div>
                        </td>
                      </tr>
                    ) : displayLogs.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-3.5 py-8 text-center text-muted-foreground">
                          {isGlobalSearchActive
                            ? `No results for “${globalSearchQuery.trim()}”.`
                            : logSearchQuery
                            ? `No logs found for "${logSearchQuery}".`
                            : "No message logs found."}
                        </td>
                      </tr>
                    ) : displayLogs.map((log: any, idx: number) => {
                      const name = log.Name || log.PatientName || log.name || log.patientName || '-';
                      const phone = log.PhoneNumber || log.Phone || log.phone || log.phone_number || '-';
                      const messageType = log.MessageType || '-';
                      const messageContent = log.Message || '-';
                      const rawDate = log.Date || log.SentOn || log.sentOn || log.date || '';
                      const rawTime = log.Time || log.time || '';
                      
                      const rawSource = log.Source || log.source || '';
                      const displaySource = rawSource.trim() === '' ? 'N/A' : rawSource;

                      let displayDate = '-';
                      if (rawDate) {
                        if (rawTime) {
                          const formattedDate = formatDateToDdMmYyyy(rawDate.trim());
                          const timeHHMM = rawTime.trim().split(':').slice(0, 2).join(':');
                          displayDate = timeHHMM ? `${formattedDate} ${timeHHMM}` : formattedDate;
                        } else if (rawDate.includes(' ')) {
                          const [datePart, ...restTime] = rawDate.trim().split(' ');
                          const formattedDate = formatDateToDdMmYyyy(datePart);
                          const timePart = restTime.join(' ');
                          const timeHHMM = timePart ? timePart.split(':').slice(0, 2).join(':') : '';
                          displayDate = timeHHMM ? `${formattedDate} ${timeHHMM}` : formattedDate;
                        } else {
                          displayDate = formatDateToDdMmYyyy(rawDate.trim());
                        }
                      }
                      const status = (log.MessageStatus || log.Status || log.status || 'sent').toLowerCase();

                      let StatusIcon = Check;
                      let statusBg = 'bg-[#eaf3de] text-[#3b6d11]';
                      let displayStatus = 'Delivered';

                      if (status === 'failed' || status === 'undelivered') {
                        StatusIcon = AlertCircle;
                        statusBg = 'bg-[#fcebeb] text-[#a32d2d]';
                        displayStatus = status === 'undelivered' ? 'Undelivered' : 'Failed';
                      } else if (status === 'queued' || status === 'pending') {
                        StatusIcon = Clock;
                        statusBg = 'bg-[#faeeda] text-[#854f0b]';
                        displayStatus = 'Queued';
                      } else if (status === 'read') {
                        StatusIcon = CheckCheck;
                        statusBg = 'bg-[#e1f5ee] text-[#0f6e56]';
                        displayStatus = 'Read';
                      } else if (status === 'sent') {
                        StatusIcon = Clock;
                        statusBg = 'bg-[#e6f1fb] text-[#185fa5]';
                        displayStatus = 'Sent';
                      } else if (status === 'delivered') {
                        StatusIcon = Check;
                        statusBg = 'bg-[#eaf3de] text-[#3b6d11]';
                        displayStatus = 'Delivered';
                      } else {
                        // Unknown status — show raw value, don't assume delivered
                        StatusIcon = AlertCircle;
                        statusBg = 'bg-[#f1f0f0] text-[#555]';
                        displayStatus = log.MessageStatus || log.Status || log.status || 'Unknown';
                      }

                      return (
                        <tr key={log.id || log.rowID || idx} className="border-b border-border/50 transition-colors hover:bg-muted/50 last:border-b-0">
                          <td className="px-3.5 py-3 text-foreground align-top">
                            <div className="font-medium">
                              <HighlightText text={name} highlight={searchHighlight} />
                            </div>
                          </td>
                          <td className="px-3.5 py-3 text-foreground align-top">
                            <div className="flex flex-col">
                              <span className="flex items-center gap-1 text-muted-foreground text-[12px] mt-0.5">
                                <MessageCircle className="h-3 w-3 text-[#25d366]" />{' '}
                                <HighlightText text={phone} highlight={searchHighlight} />
                              </span>
                            </div>
                          </td>
                          <td className="px-3.5 py-3 text-foreground align-top">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-[#eeedfe] text-[#534ab7] capitalize">
                              <HighlightText text={messageType} highlight={searchHighlight} />
                            </span>
                          </td>
                          <td className="px-3.5 py-3 text-foreground align-top">
                            <div className="text-muted-foreground line-clamp-2 max-w-[200px]" title={messageContent}>
                              <HighlightText text={messageContent} highlight={searchHighlight} />
                            </div>
                          </td>
                          <td className="px-3.5 py-3 text-foreground align-top capitalize">
                            <HighlightText text={displaySource} highlight={searchHighlight} />
                          </td>
                          <td className="px-3.5 py-3 text-foreground align-top">
                            <div>
                              <HighlightText text={displayDate} highlight={searchHighlight} />
                            </div>
                          </td>
                          <td className="px-3.5 py-3 text-foreground align-top">
                            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium ${statusBg}`}>
                              <StatusIcon className="h-3 w-3" />{' '}
                              <HighlightText text={displayStatus} highlight={searchHighlight} />
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* CONFIRMATIONS TAB */}
          {activeTab === 'confirm' && (
            <div className="flex flex-col flex-1">
              <div className="flex items-center gap-2.5 mb-4 flex-wrap">
                <select className="py-1.5 px-2.5 border border-border/50 rounded-md bg-background text-muted-foreground text-[13px] cursor-pointer outline-none">
                  <option>All Confirmations</option>
                  <option>Confirmed</option>
                  <option>No Response</option>
                  <option>Cancelled</option>
                </select>
                <select className="py-1.5 px-2.5 border border-border/50 rounded-md bg-background text-muted-foreground text-[13px] cursor-pointer outline-none">
                  <option>All Types</option>
                  <option>Appointment</option>
                  <option>Campaign</option>
                </select>
                <select className="py-1.5 px-2.5 border border-border/50 rounded-md bg-background text-muted-foreground text-[13px] cursor-pointer outline-none">
                  <option>Last 7 days</option>
                  <option>Last 30 days</option>
                </select>
                <div className="ml-auto relative flex items-center">
                  <Search className="absolute left-2.5 h-[15px] w-[15px] text-muted-foreground" />
                  <input
                    type="text"
                    placeholder="Search by patient name"
                    className="py-1.5 pr-3 pl-8 border border-border/50 rounded-md text-[13px] bg-background text-foreground outline-none w-[200px] focus:border-[#2d7dd2] transition-colors"
                  />
                </div>
              </div>

              <div className="bg-background border border-border/50 rounded-lg overflow-x-auto shrink-0 shadow-sm">
                <table className="w-full border-collapse text-[13px]">
                  <thead className="bg-background">
                    <tr>
                      <th className="px-3.5 py-2.5 text-left font-medium text-[12px] text-[#2d7dd2] border-b border-border/50 w-10">
                        <Checkbox aria-label="Select all" />
                      </th>
                      <th className="px-3.5 py-2.5 text-left font-medium text-[12px] text-[#2d7dd2] border-b border-border/50">Patient Info</th>
                      <th className="px-3.5 py-2.5 text-left font-medium text-[12px] text-[#2d7dd2] border-b border-border/50">Contact Details</th>
                      <th className="px-3.5 py-2.5 text-left font-medium text-[12px] text-[#2d7dd2] border-b border-border/50">Appointment / Campaign</th>
                      <th className="px-3.5 py-2.5 text-left font-medium text-[12px] text-[#2d7dd2] border-b border-border/50">Message Sent</th>
                      <th className="px-3.5 py-2.5 text-left font-medium text-[12px] text-[#2d7dd2] border-b border-border/50">Confirmation Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="border-b border-border/50 transition-colors hover:bg-muted/50 last:border-b-0">
                      <td className="px-3.5 py-3 align-top"><Checkbox /></td>
                      <td className="px-3.5 py-3 text-foreground align-top">
                        <div className="font-medium">Mr Demo Patient One</div>
                        <div className="text-muted-foreground text-[12px] mt-0.5">30Y | Male · GDID 9001</div>
                      </td>
                      <td className="px-3.5 py-3 text-foreground align-top">
                        <span className="flex items-center gap-1 text-muted-foreground text-[12px]">
                          <MessageCircle className="h-3 w-3 text-[#25d366]" /> 90000 00001
                        </span>
                      </td>
                      <td className="px-3.5 py-3 text-foreground align-top">
                        <div>Outpatient · OP:1001</div>
                        <div className="text-muted-foreground text-[12px] mt-0.5">24-05-2026 09:00</div>
                      </td>
                      <td className="px-3.5 py-3 text-foreground align-top">
                        <div className="text-muted-foreground text-[12px]">24-05-2026 08:00 AM</div>
                      </td>
                      <td className="px-3.5 py-3 text-foreground align-top">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-[#eaf3de] text-[#3b6d11]">
                          <CheckCircle2 className="h-3 w-3" /> Confirmed
                        </span>
                      </td>
                    </tr>
                    
                    <tr className="border-b border-border/50 transition-colors hover:bg-muted/50 last:border-b-0">
                      <td className="px-3.5 py-3 align-top"><Checkbox /></td>
                      <td className="px-3.5 py-3 text-foreground align-top">
                        <div className="font-medium">Ms Demo Patient Two</div>
                        <div className="text-muted-foreground text-[12px] mt-0.5">35Y | Female · GDID 9002</div>
                      </td>
                      <td className="px-3.5 py-3 text-foreground align-top">
                        <span className="flex items-center gap-1 text-muted-foreground text-[12px]">
                          <MessageCircle className="h-3 w-3 text-[#25d366]" /> 90000 00002
                        </span>
                      </td>
                      <td className="px-3.5 py-3 text-foreground align-top">
                        <div>Camp · Scheduled For Camp</div>
                        <div className="text-muted-foreground text-[12px] mt-0.5">22-05-2026 18:22</div>
                      </td>
                      <td className="px-3.5 py-3 text-foreground align-top">
                        <div className="text-muted-foreground text-[12px]">22-05-2026 06:00 PM</div>
                      </td>
                      <td className="px-3.5 py-3 text-foreground align-top">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-[#f1efe8] text-[#5f5e5a]">
                          <Clock className="h-3 w-3" /> No Response
                        </span>
                      </td>
                    </tr>

                    <tr className="border-b border-border/50 transition-colors hover:bg-muted/50 last:border-b-0">
                      <td className="px-3.5 py-3 align-top"><Checkbox /></td>
                      <td className="px-3.5 py-3 text-foreground align-top">
                        <div className="font-medium">Mr Demo Patient Three</div>
                        <div className="text-muted-foreground text-[12px] mt-0.5">56Y | Male · GDID 9003</div>
                      </td>
                      <td className="px-3.5 py-3 text-foreground align-top">
                        <span className="flex items-center gap-1 text-muted-foreground text-[12px]">
                          <MessageCircle className="h-3 w-3 text-[#25d366]" /> 90000 00003
                        </span>
                      </td>
                      <td className="px-3.5 py-3 text-foreground align-top">
                        <div>Inpatient · IP:1002</div>
                        <div className="text-muted-foreground text-[12px] mt-0.5">20-05-2026 19:07</div>
                      </td>
                      <td className="px-3.5 py-3 text-foreground align-top">
                        <div className="text-muted-foreground text-[12px]">20-05-2026 06:00 PM</div>
                      </td>
                      <td className="px-3.5 py-3 text-foreground align-top">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-[#fcebeb] text-[#a32d2d]">
                          <X className="h-3 w-3" /> Cancelled
                        </span>
                      </td>
                    </tr>

                    <tr className="border-b border-border/50 transition-colors hover:bg-muted/50 last:border-b-0">
                      <td className="px-3.5 py-3 align-top"><Checkbox /></td>
                      <td className="px-3.5 py-3 text-foreground align-top">
                        <div className="font-medium">Mr Demo Patient Four</div>
                        <div className="text-muted-foreground text-[12px] mt-0.5">45Y | Male · GDID 9004</div>
                      </td>
                      <td className="px-3.5 py-3 text-foreground align-top">
                        <span className="flex items-center gap-1 text-muted-foreground text-[12px]">
                          <MessageCircle className="h-3 w-3 text-[#25d366]" /> 90000 00004
                        </span>
                      </td>
                      <td className="px-3.5 py-3 text-foreground align-top">
                        <div>Outpatient · OP:1003</div>
                        <div className="text-muted-foreground text-[12px] mt-0.5">20-05-2026 17:00</div>
                      </td>
                      <td className="px-3.5 py-3 text-foreground align-top">
                        <div className="text-muted-foreground text-[12px]">20-05-2026 04:00 PM</div>
                      </td>
                      <td className="px-3.5 py-3 text-foreground align-top">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-[#eaf3de] text-[#3b6d11]">
                          <CheckCircle2 className="h-3 w-3" /> Confirmed
                        </span>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TEMPLATES TAB */}
          {activeTab === 'templates' && (
            <div className="flex flex-col flex-1">
              <div className="flex items-center justify-between gap-2.5 mb-4 flex-wrap">
                <div className="flex items-center gap-2.5">
                  <button
                    className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-[5px] bg-[#2d7dd2] px-3.5 py-1.5 text-[13px] font-medium text-white shadow-sm transition-colors hover:bg-[#215f9e]"
                    onClick={openCreateForm}
                  >
                    <LayoutTemplate className="h-3.5 w-3.5" /> New Template
                  </button>
                  <select 
                    className="py-1.5 px-2.5 border border-border/50 rounded-md bg-background text-muted-foreground text-[13px] cursor-pointer outline-none"
                    value={selectedCategory}
                    onChange={(e) => setSelectedCategory(e.target.value)}
                  >
                    <option value="all">All Categories</option>
                    <option value="text">Text</option>
                    <option value="media">Media</option>
                  </select>
                </div>
                <div className="relative flex items-center">
                  <Search className="absolute left-2.5 h-[15px] w-[15px] text-muted-foreground" />
                  <input
                    type="text"
                    placeholder="Search templates"
                    value={templateSearchQuery}
                    onChange={(e) => setTemplateSearchQuery(e.target.value)}
                    className="py-1.5 pr-3 pl-8 border border-border/50 rounded-md text-[13px] bg-background text-foreground outline-none w-[200px] focus:border-[#2d7dd2] transition-colors"
                  />
                </div>
              </div>
              
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {isLoadingTemplates || (isGlobalSearchActive && isGlobalSearching) ? (
                  <div className="col-span-full py-12 flex justify-center">
                    <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
                  </div>
                ) : displayTemplates.length === 0 ? (
                  <div className="col-span-full py-12 text-center text-muted-foreground">
                    {isGlobalSearchActive || templateSearchQuery ? `No templates found for "${globalSearchQuery || templateSearchQuery}".` : 'No templates found. Click "New Template" to create one.'}
                  </div>
                ) : (
                  displayTemplates.map((t, idx) => {
                    const templateNameStr = t.templatename || t.TemplateName || t.name || 'Unnamed Template';
                    const templateMessageStr = t.templatemessage || t.TemplateMessage || t.message || '';
                    const templateTypeStr = t.templatetype || t.TemplateType || t.type || 'text';
                    // Determine category/icon
                    let Icon = MessageSquare;
                    let catName = 'Text';
                    if (templateTypeStr.toLowerCase() === 'media') {
                      Icon = ImageIcon;
                      catName = 'Media';
                    } else if (templateMessageStr.toLowerCase().includes('appointment') || templateMessageStr.toLowerCase().includes('visit')) {
                      Icon = Calendar;
                      catName = 'Appointment';
                    } else if (templateMessageStr.toLowerCase().includes('lab') || templateMessageStr.toLowerCase().includes('result')) {
                      Icon = FlaskConical;
                      catName = 'Lab';
                    } else if (templateMessageStr.toLowerCase().includes('follow')) {
                      Icon = Heart;
                      catName = 'Follow-up';
                    }

                    return (
                      <div key={t.id || t.rowID || idx} className="bg-background border border-border/50 rounded-lg p-3.5 shadow-sm flex flex-col h-full">
                        <div className="flex justify-between items-start mb-2">
                          <div className="text-[13px] font-medium text-foreground line-clamp-1 pr-2" title={templateNameStr}>
                            <HighlightText text={templateNameStr} highlight={searchHighlight} />
                          </div>
                          <span className="inline-flex items-center shrink-0 gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-[#eaf3de] text-[#3b6d11]">Active</span>
                        </div>
                        <div className="text-[12px] text-muted-foreground leading-relaxed mb-3 flex-1 line-clamp-4">
                          <HighlightText text={templateMessageStr} highlight={searchHighlight} />
                        </div>
                        <div className="flex items-center justify-between mt-auto">
                          <span className="text-[11px] text-muted-foreground/80 flex items-center gap-1">
                            <Icon className="h-3 w-3" /> <HighlightText text={catName} highlight={searchHighlight} />
                          </span>
                          <div className="flex gap-1.5 shrink-0">
                            <button 
                              className="bg-transparent border-none cursor-pointer text-muted-foreground hover:text-[#2d7dd2] transition-colors p-0.5"
                              onClick={() => openEditForm(t)}
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button 
                              className="bg-transparent border-none cursor-pointer text-muted-foreground hover:text-[#2d7dd2] transition-colors p-0.5"
                              onClick={() => setPreviewTemplate(t)}
                            >
                              <Eye className="h-4 w-4" />
                            </button>
                            <button 
                              className="bg-transparent border-none cursor-pointer text-muted-foreground hover:text-destructive transition-colors p-0.5"
                              onClick={() => handleDelete(t.id || t.rowID)}
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}
          
        </div>

        {/* FOOTER */}
        <div className="flex flex-col items-stretch justify-between gap-3 border-t border-border/50 px-6 py-4 bg-background sm:flex-row sm:items-center mt-auto shrink-0">
          <div className="text-sm text-muted-foreground">
            {getFooterText()}
          </div>
          {activeTab === 'log' && !isGlobalSearchActive && (
            <div className="flex flex-wrap items-center gap-2 sm:justify-end">
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <span>Rows / page</span>
                <Select
                  value={String(logRowsPerPage)}
                  onValueChange={(v) => {
                    setLogRowsPerPage(Number(v) as (typeof PAGE_SIZES)[number]);
                    setLogCurrentUpto(0);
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
                currentPage={logCurrentPage}
                totalPages={logTotalPages}
                onPageChange={handleLogPageChange}
                showFirstLast={false}
              />
            </div>
          )}
        </div>
        
      </div>

      {/* TEMPLATE FORM DIALOG */}
      <Dialog open={isFormOpen} onOpenChange={setIsFormOpen}>
        <DialogContent className="max-w-2xl sm:rounded-xl p-0 overflow-hidden flex flex-col gap-0 border-none shadow-xl bg-transparent">
          <DialogHeader className="bg-[#1a2e4a] px-6 py-4 flex-shrink-0">
            <DialogTitle className="text-lg font-semibold text-white">
              {editingTemplateId ? 'Edit Template' : 'Add New Template'}
            </DialogTitle>
          </DialogHeader>
          <div className="p-6 bg-[#f8fafc] max-h-[70vh] overflow-y-auto">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 bg-white p-6 rounded-xl border border-border/60 shadow-sm">
              <div className="space-y-2 md:col-span-2">
                <label className="text-sm font-medium">Template Name<span className="text-destructive">*</span></label>
                <Input 
                  value={templateName}
                  onChange={(e) => setTemplateName(e.target.value)}
                  placeholder="e.g. appointment reminder"
                />
              </div>

              <div className="space-y-2 md:col-span-2">
                <label className="text-sm font-medium">Template Type<span className="text-destructive">*</span></label>
                <Select value={templateType} onValueChange={setTemplateType} disabled={!!editingTemplateId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select type" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="text">Text Only</SelectItem>
                    <SelectItem value="media">Media / File</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {templateType === 'media' && (
                <div className="space-y-2 md:col-span-2">
                  <label className="text-sm font-medium">Upload File<span className="text-destructive">*</span></label>
                  <div className="border-2 border-dashed border-border rounded-md p-6 text-center bg-muted/20">
                    {file ? (
                      <div className="flex items-center justify-center gap-2">
                        <span className="text-sm font-medium text-primary">{file.name}</span>
                        <Button variant="ghost" size="sm" onClick={() => setFile(null)} className="h-6 px-2 text-destructive">Remove New File</Button>
                      </div>
                    ) : existingFileUrl ? (
                      <div className="flex flex-col items-center gap-2">
                        <div className="flex items-center justify-center gap-2">
                          <span className="text-sm font-medium text-primary max-w-[250px] truncate" title={existingFileUrl}>
                            Current File: {existingFileUrl.split('/').pop() || 'Existing Media'}
                          </span>
                          <Button type="button" variant="outline" size="sm" onClick={() => fileInputRef.current?.click()}>
                            Upload New File
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-col items-center gap-2">
                        <span className="text-sm text-muted-foreground">Drop Here!</span>
                        <Button type="button" variant="outline" onClick={() => fileInputRef.current?.click()}>
                          Choose File
                        </Button>
                      </div>
                    )}
                    <input
                      type="file"
                      ref={fileInputRef}
                      className="hidden"
                      accept="application/pdf,image/jpeg,image/png,image/gif,image/webp"
                      onChange={(e) => {
                        if (e.target.files && e.target.files.length > 0) {
                          setFile(e.target.files[0]);
                        }
                      }}
                    />
                    <p className="text-xs text-muted-foreground mt-3">Allowed: PDF or Image (JPG, PNG, GIF, WEBP)</p>
                  </div>
                </div>
              )}

              <div className="space-y-2 md:col-span-2">
                <label className="text-sm font-medium">Message<span className="text-destructive">*</span></label>
                <Textarea
                  className="min-h-[120px]"
                  placeholder="Type the message template here..."
                  value={templateMessage}
                  onChange={(e) => setTemplateMessage(e.target.value)}
                />
              </div>
            </div>
          </div>
          <div className="flex justify-end gap-3 border-t border-border bg-white px-6 py-4 flex-shrink-0 rounded-b-xl">
            <Button variant="outline" className="text-muted-foreground border-border/50 hover:bg-[#f8fafc]" onClick={() => setIsFormOpen(false)} disabled={isSaving}>Cancel</Button>
            <Button className="bg-[#2d7dd2] hover:bg-[#256bb8] text-white" onClick={handleSave} disabled={isSaving}>
              {isSaving ? 'Saving...' : (editingTemplateId ? 'Update Template' : 'Save Template')}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      {/* PREVIEW DIALOG */}
      <Dialog open={!!previewTemplate} onOpenChange={(open) => !open && setPreviewTemplate(null)}>
        <DialogContent className="max-w-md sm:rounded-xl p-0 overflow-hidden flex flex-col gap-0 border-border">
          <DialogHeader className="border-b border-border px-6 py-4 flex-shrink-0">
            <DialogTitle className="text-lg font-semibold">Message Preview</DialogTitle>
          </DialogHeader>
          <div className="p-6 bg-background space-y-4">
            <div className="rounded-md border border-border bg-[#f7f9ff] overflow-hidden">
              <div className="bg-[#eef2fb] px-4 py-3 text-sm text-[#3a4a6b] font-semibold border-b border-dashed border-[#c5d0e8]">
                Hello Name,
              </div>
              <div className="p-4 text-sm whitespace-pre-wrap min-h-[100px] text-foreground">
                {previewTemplate?.templatemessage || previewTemplate?.TemplateMessage || previewTemplate?.message || ''}
              </div>
              <div className="bg-[#eef2fb] px-4 py-3 text-sm text-[#3a4a6b] border-t border-dashed border-[#c5d0e8]">
                <p>Thank you,</p>
                <p>Baines International Healthcare</p>
              </div>
            </div>
            {/* Show link if media template */}
            {previewTemplate && (previewTemplate.TemplateFileURL || previewTemplate.templatefileurl || previewTemplate.fileurl) && (
              <div className="text-sm text-muted-foreground">
                <strong>Media File:</strong> {String(previewTemplate.TemplateFileURL || previewTemplate.templatefileurl || previewTemplate.fileurl).split('/').pop()}
              </div>
            )}
          </div>
          <div className="flex justify-end gap-3 border-t border-border bg-background px-6 py-4 flex-shrink-0">
            <Button variant="outline" onClick={() => setPreviewTemplate(null)}>Close</Button>
          </div>
        </DialogContent>
      </Dialog>
    </MainLayout>
  );
};

export default WhatsApp;
