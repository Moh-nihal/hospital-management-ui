import React, { useEffect, useState, useRef } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import MainLayout from '@/components/layout/MainLayout';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { useToast } from '@/hooks/use-toast';
import {
  fetchLabWorklistDetails,
  saveLabWorklistResults,
  updateSpecimenComplete,
  updateSpecimenAccepted,
  uncollectSpecimen,
  saveAndCalculateLabWorklist,
  sendWorklistForApproval,
  validateApproval,
  undispatchParameter,
  dispatchWorklist,
  approveTests,
  rejectTests,
  viewDispatchFile,
  normalizeDispatchRecords,
  fetchHistopathologyImages,
  type LabWorklistDetails,
  type DispatchRecord,
} from '@/lib/labWorklistWorkflow';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { Camera } from 'lucide-react';
import GradientHeader from '@/components/header/GradientHeader';
import { submitLabResultInput } from '@/lib/labResultInputWorkflow';
import { useUserMenuAccess } from '@/contexts/UserMenuAccessContext';

// New Components
import LabWorklistHeaderComp from '@/components/laborder/LabWorklistHeader';
import LabWorklistFilter from '@/components/laborder/LabWorklistFilter';
import SpecimenModal from '@/components/laborder/SpecimenModal';
import DepartmentGroup from '@/components/laborder/DepartmentGroup';
import ApprovalConfirmationModal from '@/components/laborder/ApprovalConfirmationModal';
import ValidationSummaryModal from '@/components/laborder/ValidationSummaryModal';
import DispatchModal from '@/components/laborder/DispatchModal';
import DispatchSuccessModal from '@/components/laborder/DispatchSuccessModal';
import BarcodeManagerModal from '@/components/laborder/BarcodeManagerModal';
import { ImageUploadModal } from '@/components/laborder/ImageUploadModal';
const LabWorklistDetailsPage = () => {
  const { workOrderGdid } = useParams();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [details, setDetails] = useState<LabWorklistDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const isMountedRef = useRef(true);
  const pollingIntervalRef = useRef<any>(null);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (pollingIntervalRef.current) {
        clearInterval(pollingIntervalRef.current);
      }
    };
  }, []);
  const { role } = useUserMenuAccess();
  const isDoctor = role?.trim().toLowerCase().includes('doctor');
  const [activeTab, setActiveTab] = useState(isDoctor ? 'approval-pending' : 'new-tests');
  const [dispatchHtml, setDispatchHtml] = useState<string | null>(null);
  const [isDispatchSuccessOpen, setIsDispatchSuccessOpen] = useState(false);
  const [dispatchRecords, setDispatchRecords] = useState<DispatchRecord[]>([]);
  const [viewReportHtml, setViewReportHtml] = useState<string | null>(null);
  const [isViewReportOpen, setIsViewReportOpen] = useState<boolean>(false);
  const [isBarcodeModalOpen, setIsBarcodeModalOpen] = useState(false);
  const [isImageUploadOpen, setIsImageUploadOpen] = useState(false);
  const [activeUploadGroupId, setActiveUploadGroupId] = useState<string | null>(null);
  const [viewingReportId, setViewingReportId] = useState<string | null>(null);

  useEffect(() => {
    if (isDoctor && activeTab === 'new-tests') {
      setActiveTab('approval-pending');
    }
  }, [isDoctor, activeTab]);
  const [selectedDepartment, setSelectedDepartment] = useState('all');
  const [selectedTest, setSelectedTest] = useState('all');
  const [isSampleModalOpen, setIsSampleModalOpen] = useState(false);
  const [selectedSpecimenIds, setSelectedSpecimenIds] = useState<string[]>([]);
  const [specimenSaving, setSpecimenSaving] = useState(false);
  const [specimenAccepting, setSpecimenAccepting] = useState(false);
  const [uncollectingId, setUncollectingId] = useState<string | null>(null);
  const [isApproving, setIsApproving] = useState(false);
  const [isBulkApproving, setIsBulkApproving] = useState(false);
  const [isBulkRejecting, setIsBulkRejecting] = useState(false);
  const [isApprovalModalOpen, setIsApprovalModalOpen] = useState(false);
  const [isValidationSummaryOpen, setIsValidationSummaryOpen] = useState(false);
  const [validationHtmlError, setValidationHtmlError] = useState<string | null>(null);
  const [isDispatchModalOpen, setIsDispatchModalOpen] = useState(false);
  const [approvedParamsForDispatch, setApprovedParamsForDispatch] = useState<any[]>([]);

  // Reusable helper: fetch histopathology images and attach to details object
  const loadHistoImages = async (det: LabWorklistDetails, wogdid: string) => {
    const histoGroupIndex = det.groups.findIndex(g => g.name.toUpperCase().includes('HISTOPATHOLOGY'));
    if (histoGroupIndex > -1) {
      const histoGroup = det.groups[histoGroupIndex];
      const orgId = det.header.organisationId;

      // Group parameters by subgroup (groupName) to identify unique tests
      const subGroupNames = Array.from(new Set(histoGroup.parameters.map(p => p.groupName || '')));
      const subGroupAttachments: Record<string, any[]> = {};

      for (const name of subGroupNames) {
        const params = histoGroup.parameters.filter(p => (p.groupName || '') === name);
        if (params.length > 0) {
          const subgroupGdid = params.find(p => p.groupGdid)?.groupGdid || params[0]?.groupGdid || params[0]?.id;
          if (subgroupGdid) {
            const { data: images } = await fetchHistopathologyImages(wogdid, subgroupGdid, orgId);
            if (images && images.length > 0) {
              subGroupAttachments[subgroupGdid] = images;
            }
          }
        }
      }

      det.groups[histoGroupIndex].subGroupAttachments = subGroupAttachments;
    }
  };

  const fetchData = async () => {
    if (!workOrderGdid) return;

    setLoading(true);
    const { details: fetched, dispatchRecords: fetchedRecords, error } = await fetchLabWorklistDetails(workOrderGdid);

    if (error) {
      toast({
        title: 'Error fetching details',
        description: error,
        variant: 'destructive',
      });
    } else if (fetched) {
      await loadHistoImages(fetched, workOrderGdid);

      setDetails(fetched);

      // Map status to active tab
      const status = (fetched.header.sampleCollectionStatus || '').toLowerCase();
      if (['pending', 'sample collected', 'specimen collected', 'draft'].includes(status)) {
        if (!isDoctor) setActiveTab('new-tests');
        else setActiveTab('approval-pending');
      } else if (['approval pending', 'pending approval'].includes(status)) {
        setActiveTab('approval-pending');
      } else if (['approved', 'dispatched'].includes(status)) {
        setActiveTab('approved');
      } else if (['rejected'].includes(status)) {
        setActiveTab('rejected');
      }
    }

    setDispatchRecords(fetchedRecords ?? []);
    setLoading(false);
  };

  const handleUploadComplete = (newAttachments?: any[]) => {
    if (newAttachments && newAttachments.length > 0 && activeUploadGroupId) {
      setDetails(prev => {
        if (!prev) return prev;
        const next = { ...prev };
        const groupIndex = next.groups.findIndex(g => g.name.toUpperCase().includes('HISTOPATHOLOGY'));
        if (groupIndex > -1) {
          const newGroups = [...next.groups];
          const group = { ...newGroups[groupIndex] };
          group.subGroupAttachments = {
            ...(group.subGroupAttachments || {}),
            [activeUploadGroupId]: newAttachments
          };
          newGroups[groupIndex] = group;
          next.groups = newGroups;
        }
        return next;
      });
    } else {
      fetchData();
    }
  };

  useEffect(() => {
    fetchData();
  }, [workOrderGdid, toast]);

  const handleSave = async () => {
    if (!details || !workOrderGdid) return;

    setSaving(true);
    toast({
      title: 'Calculating',
      description: 'Calculating results... This may take up to a minute. Please wait.',
    });

    const { error } = await saveAndCalculateLabWorklist(workOrderGdid);

    if (error) {
      toast({
        title: 'Save failed',
        description: error,
        variant: 'destructive',
      });
      setSaving(false);
    } else {
      toast({
        title: 'Processing',
        description: 'Calculation process is being done in background, please wait.',
      });

      if (pollingIntervalRef.current) {
        clearInterval(pollingIntervalRef.current);
      }

      pollingIntervalRef.current = window.setInterval(async () => {
        if (!isMountedRef.current) {
          if (pollingIntervalRef.current) {
            clearInterval(pollingIntervalRef.current);
            pollingIntervalRef.current = null;
          }
          return;
        }

        const checkRes = await saveAndCalculateLabWorklist(workOrderGdid, 'yes');

        if (!isMountedRef.current) {
          if (pollingIntervalRef.current) {
            clearInterval(pollingIntervalRef.current);
            pollingIntervalRef.current = null;
          }
          return;
        }

        if (checkRes.error) {
          console.error('Polling calculation error:', checkRes.error);
          return;
        }

        if (checkRes.completed) {
          if (pollingIntervalRef.current) {
            clearInterval(pollingIntervalRef.current);
            pollingIntervalRef.current = null;
          }

          toast({
            title: 'Calculation Completed',
            description: 'Worklist results calculated successfully.',
          });

          // Refresh details to see calculated results
          const { details: newDetails, dispatchRecords: newRecords } = await fetchLabWorklistDetails(workOrderGdid);
          if (newDetails) await loadHistoImages(newDetails, workOrderGdid);

          if (isMountedRef.current) {
            if (newDetails) setDetails(newDetails);
            if (newRecords) setDispatchRecords(newRecords);
            setSaving(false);
          }
        }
      }, 5000);
    }
  };

  const handleUndispatch = async (dispatchGdid: string) => {
    if (!workOrderGdid) return;

    setIsApproving(true);
    const { error } = await undispatchParameter(workOrderGdid, dispatchGdid);
    setIsApproving(false);

    if (error) {
      toast({
        title: "Undispatch failed",
        description: error,
        variant: "destructive"
      });
    } else {
      toast({
        title: "Success",
        description: "Test moved back to approved list."
      });
      // Refresh
      const { details: newDetails, dispatchRecords: newRecords } = await fetchLabWorklistDetails(workOrderGdid);
      if (newDetails) { await loadHistoImages(newDetails, workOrderGdid); setDetails(newDetails); }
      if (newRecords) setDispatchRecords(newRecords);
    }
  };



  const handleViewDispatchPdf = async (dispatchList: string) => {
    if (!workOrderGdid) return;

    const { data, error } = await viewDispatchFile(workOrderGdid, dispatchList);

    if (error) {
      toast({
        title: "Error fetching PDF",
        description: error,
        variant: "destructive"
      });
    } else if (data instanceof ArrayBuffer) {
      const blob = new Blob([data], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      window.open(url, '_blank');
    } else {
      toast({
        title: "Error",
        description: "Unexpected response from server",
        variant: "destructive"
      });
    }
  };

  const handleDispatch = async () => {
    if (!details || !workOrderGdid) return;

    // Filter 'approved' parameters
    const approvedParams = details.groups.flatMap(g => g.parameters)
      .filter(p => (p.status || '').toLowerCase().includes('approved'));

    if (approvedParams.length === 0) {
      toast({
        title: "No approved tests",
        description: "There are no approved tests to dispatch.",
        variant: "destructive"
      });
      return;
    }

    setApprovedParamsForDispatch(approvedParams);
    setIsDispatchModalOpen(true);
  };

  const handleConfirmDispatch = async (selectedIds: string[]) => {
    if (!workOrderGdid || selectedIds.length === 0) return;

    setIsDispatchModalOpen(false);
    setIsApproving(true);

    // Get unique groupGdids for all selected parameters
    const selectedParams = approvedParamsForDispatch.filter(p => selectedIds.includes(p.id));
    const uniqueGroupGdids = Array.from(new Set(selectedParams.map(p => p.groupGdid || p.id).filter(Boolean)));

    const { error, data } = await dispatchWorklist(
      workOrderGdid,
      uniqueGroupGdids.join(','),
      'Approved'
    );

    setIsApproving(false);

    if (error) {
      toast({
        title: "Dispatch failed",
        description: error,
        variant: "destructive"
      });
    } else {
      toast({
        title: "Success",
        description: `${selectedIds.length} tests dispatched successfully.`
      });

      // Response is: [{ HTML, DispatchList, DispatchList_GDID, DoneBy, DoneOn, ... }]
      const immediateRecords = normalizeDispatchRecords(data);
      if (immediateRecords.length > 0) {
        // Prepend new dispatch records (latest first)
        setDispatchRecords(prev => [
          ...immediateRecords,
          ...prev.filter(r => !immediateRecords.some(n => n.dispatchGdid === r.dispatchGdid))
        ]);
        // Show success modal with the HTML from the first record
        const html = immediateRecords[0].html;
        setDispatchHtml(html);
        setIsDispatchSuccessOpen(true);
      }

      // Refresh worklist details and switch to dispatch tab
      const { details: newDetails, dispatchRecords: refreshedRecords } = await fetchLabWorklistDetails(workOrderGdid);
      if (newDetails) { await loadHistoImages(newDetails, workOrderGdid); setDetails(newDetails); }
      if (refreshedRecords) setDispatchRecords(refreshedRecords);
      setActiveTab('dispatch-list');
    }
  };

  const handleBulkApprove = async () => {
    if (!details || !workOrderGdid) return;

    const selectedParams = details.groups.flatMap(g => g.parameters)
      .filter(p => p.checked && (p.status || '').toLowerCase().includes('approval'));

    if (selectedParams.length === 0) {
      toast({
        title: "No tests selected",
        description: "Please select pending tests to approve.",
        variant: "destructive"
      });
      return;
    }

    setIsBulkApproving(true);
    const { error } = await approveTests(workOrderGdid, selectedParams.map(p => p.id));
    setIsBulkApproving(false);

    if (error) {
      toast({
        title: "Approval failed",
        description: error,
        variant: "destructive"
      });
    } else {
      toast({
        title: "Success",
        description: `${selectedParams.length} tests approved successfully.`
      });
      const { details: newDetails, dispatchRecords: newRecords } = await fetchLabWorklistDetails(workOrderGdid);
      if (newDetails) { await loadHistoImages(newDetails, workOrderGdid); setDetails(newDetails); }
      if (newRecords) setDispatchRecords(newRecords);
    }
  };

  const handleBulkReject = async () => {
    if (!details || !workOrderGdid) return;

    const selectedParams = details.groups.flatMap(g => g.parameters)
      .filter(p => p.checked && (p.status || '').toLowerCase().includes('approval'));

    if (selectedParams.length === 0) {
      toast({
        title: "No tests selected",
        description: "Please select pending tests to reject.",
        variant: "destructive"
      });
      return;
    }

    // Build a set of parameter IDs that belong to histopathology groups
    const histopathologyParamIds = new Set(
      details.groups
        .filter(g => g.name.toUpperCase().includes('HISTOPATHOLOGY'))
        .flatMap(g => g.parameters.map(p => p.id))
    );

    const histopathologyParams = selectedParams.filter(p => histopathologyParamIds.has(p.id));
    const otherParams = selectedParams.filter(p => !histopathologyParamIds.has(p.id));

    const hasEmptyComments = otherParams.some(p => !p.comments || !p.comments.trim());
    if (hasEmptyComments) {
      toast({
        title: "Comment required",
        description: "While rejecting tests, please enter comment for reference",
        variant: "destructive"
      });
      return;
    }

    setIsBulkRejecting(true);

    // Auto-save "Rejected" comment for histopathology parameters that don't have a comment
    const histopathologyParamsToUpdate = histopathologyParams.filter(p => !p.comments || !p.comments.trim());
    if (histopathologyParamsToUpdate.length > 0) {
      await Promise.all(
        histopathologyParamsToUpdate.map(p => 
          submitLabResultInput({
            workorder_GDID: workOrderGdid,
            rowID: p.id,
            result: 'Rejected',
            Type: 'Comments'
          })
        )
      );
    }

    const { error } = await rejectTests(workOrderGdid, selectedParams.map(p => p.id));
    setIsBulkRejecting(false);

    if (error) {
      toast({
        title: "Rejection failed",
        description: error,
        variant: "destructive"
      });
    } else {
      toast({
        title: "Success",
        description: `${selectedParams.length} tests rejected successfully.`
      });
      const { details: newDetails, dispatchRecords: newRecords } = await fetchLabWorklistDetails(workOrderGdid);
      if (newDetails) { await loadHistoImages(newDetails, workOrderGdid); setDetails(newDetails); }
      if (newRecords) setDispatchRecords(newRecords);
    }
  };

  const handleSpecimenAccepted = async () => {
    if (selectedSpecimenIds.length === 0) {
      toast({
        title: "No selection",
        description: "Please select at least one specimen.",
        variant: "destructive",
      });
      return;
    }

    setSpecimenAccepting(true);
    const { error } = await updateSpecimenAccepted(selectedSpecimenIds, workOrderGdid!);
    setSpecimenAccepting(false);

    if (error) {
      toast({
        title: "Error",
        description: error,
        variant: "destructive",
      });
    } else {
      toast({
        title: "Success",
        description: "Specimen accepted updated.",
      });
      // Refresh
      const { details: newDetails } = await fetchLabWorklistDetails(workOrderGdid!);
      if (newDetails) { await loadHistoImages(newDetails, workOrderGdid!); setDetails(newDetails); }
      setSelectedSpecimenIds([]);
    }
  };

  const handleSpecimenComplete = async () => {
    if (selectedSpecimenIds.length === 0) {
      toast({
        title: "No selection",
        description: "Please select at least one specimen.",
        variant: "destructive",
      });
      return;
    }

    setSpecimenSaving(true);
    const { error } = await updateSpecimenComplete(selectedSpecimenIds, workOrderGdid!);
    setSpecimenSaving(false);

    if (error) {
      toast({
        title: "Error",
        description: error,
        variant: "destructive",
      });
    } else {
      toast({
        title: "Success",
        description: "Specimen completion updated.",
      });
      // Refresh
      const { details: newDetails } = await fetchLabWorklistDetails(workOrderGdid!);
      if (newDetails) { await loadHistoImages(newDetails, workOrderGdid!); setDetails(newDetails); }
      setSelectedSpecimenIds([]);
    }
  };

  const handleUncollect = async (specimenId: string, specimenType: string) => {
    setUncollectingId(specimenId);
    const { error } = await uncollectSpecimen(workOrderGdid!, specimenType);
    setUncollectingId(null);

    if (error) {
      toast({
        title: "Error",
        description: error,
        variant: "destructive",
      });
    } else {
      toast({
        title: "Success",
        description: "Specimen uncollected.",
      });
      // Refresh
      const { details: newDetails } = await fetchLabWorklistDetails(workOrderGdid!);
      if (newDetails) { await loadHistoImages(newDetails, workOrderGdid!); setDetails(newDetails); }
    }
  };

  const handleSendForApproval = async () => {
    if (!details || !workOrderGdid) return;

    const checkedIds = details.groups
      .flatMap(g => g.parameters)
      .filter(p => p.checked)
      .map(p => p.id);

    if (checkedIds.length === 0) {
      toast({
        title: "No Test selected",
        description: "Please select at least one Test to send for approval.",
        variant: "destructive"
      });
      return;
    }

    setIsApproving(true);
    const { success, message, error, htmlError } = await validateApproval(workOrderGdid, checkedIds);
    setIsApproving(false);

    if (error) {
      toast({
        title: "Validation error",
        description: error,
        variant: "destructive"
      });
      return;
    }

    if (success) {
      setIsApprovalModalOpen(true);
    } else {
      if (htmlError) {
        setValidationHtmlError(htmlError);
        setIsValidationSummaryOpen(true);
      } else {
        toast({
          title: "Validation failed",
          description: message || "Please check for errors in the report.",
          variant: "destructive"
        });
      }
    }
  };

  const handleConfirmApproval = async (sendWhatsapp: boolean) => {
    if (!details || !workOrderGdid) return;

    const checkedIds = details.groups
      .flatMap(g => g.parameters)
      .filter(p => p.checked)
      .map(p => p.id);

    setIsApprovalModalOpen(false);
    setIsApproving(true);
    const { error } = await sendWorklistForApproval(workOrderGdid, checkedIds, sendWhatsapp);
    setIsApproving(false);

    if (error) {
      toast({
        title: "Submission failed",
        description: error,
        variant: "destructive"
      });
    } else {
      toast({
        title: "Success",
        description: "Parameters sent for approval successfully."
      });
      // Refresh
      const { details: newDetails } = await fetchLabWorklistDetails(workOrderGdid);
      if (newDetails) { await loadHistoImages(newDetails, workOrderGdid); setDetails(newDetails); }
    }
  };

  if (loading) {
    return (
      <MainLayout activeNavItem="laborder" showTopSearch={false}>
        <div className="flex items-center justify-center min-h-[400px]">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
        </div>
      </MainLayout>
    );
  }

  if (!details) {
    return (
      <MainLayout activeNavItem="laborder" showTopSearch={false}>
        <div className="p-8 text-center text-muted-foreground">
          Could not load worklist details.
        </div>
      </MainLayout>
    );
  }

  const { header } = details;

  const allParams = details.groups?.flatMap(g => g.parameters) || [];
  const hasResultStatusValue = allParams.some(p => p.resultStatus && p.resultStatus.trim() !== '');
  const hasAnyResultEntered = allParams.some(p => p.resultValue && p.resultValue.trim() !== '');
  const lowCount = allParams.filter(p => p.resultStatus?.toLowerCase() === 'low').length;
  const normalCount = allParams.filter(p => p.resultStatus?.toLowerCase() === 'normal').length;
  const highCount = allParams.filter(p => p.resultStatus?.toLowerCase() === 'high').length;

  const handleResultInputBlur = async (paramId: string, value: string, type: string) => {
    if (value === undefined || value === null || !workOrderGdid) return;
    const { error } = await submitLabResultInput({
      workorder_GDID: workOrderGdid,
      rowID: paramId,
      result: value,
      Type: type
    });

    if (error) {
      toast({
        title: "Auto-save failed",
        description: error,
        variant: "destructive"
      });
    }
  };

  return (
    <MainLayout activeNavItem="laborder" showTopSearch={false}>
      <div className="flex flex-col min-h-screen bg-[#F8F9FC]">
        <BarcodeManagerModal
          isOpen={isBarcodeModalOpen}
          onOpenChange={setIsBarcodeModalOpen}
          header={details.header}
          specimens={details.specimens}
        />

        <style dangerouslySetInnerHTML={{
          __html: `
          ::-webkit-scrollbar { width: 8px; height: 8px; }
          ::-webkit-scrollbar-track { background: transparent; }
          ::-webkit-scrollbar-thumb { background: #cbd5e1; border-radius: 10px; }
          ::-webkit-scrollbar-thumb:hover { background: #94a3b8; }
        ` }} />
        <GradientHeader title="Worklist" subtitle="Worklist Details" />

        <div className="px-8 py-4 flex items-center gap-2 text-[11px] font-black tracking-widest uppercase">
          <span
            className="text-foreground/60 hover:text-primary cursor-pointer transition-all hover:translate-x-0.5"
            onClick={() => navigate('/lab-order')}
          >
            Worklist
          </span>
          <span className="text-foreground/30 px-1">|</span>
          <span className="text-foreground/90">Worklist Details</span>
        </div>

        <div className="px-8 mb-4">
          <LabWorklistHeaderComp
            header={header}
            saving={saving}
            handleSave={handleSave}
            onOpenSampleModal={() => setIsSampleModalOpen(true)}
            onOpenBarcodeModal={() => setIsBarcodeModalOpen(true)}
            isDoctor={isDoctor}
            lowCount={lowCount}
            normalCount={normalCount}
            highCount={highCount}
            showCounts={hasResultStatusValue}
            hasAnyResultEntered={hasAnyResultEntered}
          />
        </div>

        <div className="px-8 mb-4">
          <LabWorklistFilter
            groups={details.groups}
            selectedDepartment={selectedDepartment}
            setSelectedDepartment={setSelectedDepartment}
            selectedTest={selectedTest}
            setSelectedTest={setSelectedTest}
          />
        </div>

        <div className="px-8">
          <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
            <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
              <div className="px-8 border-b border-slate-100 bg-slate-50/50">
                <TabsList className="h-auto p-0 bg-transparent gap-8">
                  {['New Tests', 'Approval Pending', 'Approved', 'Rejected', 'Dispatch List']
                    .filter(tab => !(isDoctor && tab === 'New Tests'))
                    .map((tab) => {
                      const val = tab.toLowerCase().replace(' ', '-');
                      return (
                        <TabsTrigger
                          key={val}
                          value={val}
                          className={cn(
                            "relative h-14 rounded-none border-b-2 border-transparent px-2 text-xs font-black uppercase tracking-widest transition-all",
                            "data-[state=active]:bg-transparent data-[state=active]:border-primary data-[state=active]:text-primary text-slate-400 hover:text-slate-600"
                          )}
                        >
                          {tab}
                        </TabsTrigger>
                      );
                    })}
                </TabsList>
              </div>

              <div className="p-0">
                {[
                  { value: 'new-tests', match: ['pending', 'sample collected', 'specimen collected', 'draft'] },
                  { value: 'approval-pending', match: ['approval pending', 'pending approval'] },
                  { value: 'approved', match: ['approved', 'dispatched'] },
                  { value: 'rejected', match: ['rejected'] },
                  { value: 'dispatch-list', match: ['dispatch'] },
                ]
                  .filter(tab => !(isDoctor && tab.value === 'new-tests'))
                  .map((tabDef) => {
                    let hasAnyRecords = false;

                    return (
                      <TabsContent key={tabDef.value} value={tabDef.value} className="m-0 border-none outline-none">
                        <div className="p-0 relative max-h-[800px] overflow-auto [&::-webkit-scrollbar]:w-2 [&::-webkit-scrollbar]:h-2 [&::-webkit-scrollbar-track]:bg-slate-50/50 [&::-webkit-scrollbar-thumb]:bg-slate-200/80 [&::-webkit-scrollbar-thumb]:rounded-full hover:[&::-webkit-scrollbar-thumb]:bg-slate-300 transition-colors">
                          {tabDef.value === 'dispatch-list' ? (() => {
                            hasAnyRecords = true;
                            return (
                              <div className="bg-white">
                                <div className="px-8 py-5">
                                  <div className="mb-6">
                                    <Button
                                      className="bg-[#2463eb] hover:bg-[#2463eb]/90 text-white font-bold text-[10px] uppercase tracking-widest px-6 h-8"
                                      onClick={handleDispatch}
                                      disabled={isApproving}
                                    >
                                      {isApproving ? 'Dispatching...' : 'New Dispatch'}
                                    </Button>
                                  </div>

                                  <table className="w-full border-collapse">
                                    <thead>
                                      <tr className="bg-slate-100/80 border-b border-slate-200">
                                        <th className="w-2/5 px-8 py-4 text-left text-[11px] font-black text-[#2463eb] uppercase tracking-widest">Test Details</th>
                                        <th className="w-1/4 px-6 py-4 text-left text-[11px] font-black text-[#2463eb] uppercase tracking-widest">Dispatched On</th>
                                        <th className="px-6 py-4 text-left text-[11px] font-black text-[#2463eb] uppercase tracking-widest">Actions</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                      {dispatchRecords.length > 0 ? dispatchRecords.map((record) => (
                                        <tr key={record.dispatchGdid || record.rowID} className="hover:bg-slate-50/50 transition-colors">
                                          {/* Test Details — from DispatchList (comma-separated names shown as chips) */}
                                          <td className="px-8 py-5">
                                            <div className="flex flex-wrap gap-2">
                                              {record.dispatchList.split(',').map((name, idx) => (
                                                <span
                                                  key={idx}
                                                  className="inline-block bg-blue-50 text-[#2463eb] text-[11px] font-bold px-3 py-1 rounded-full border border-blue-100"
                                                >
                                                  {name.trim()}
                                                </span>
                                              ))}
                                            </div>
                                          </td>

                                          {/* Dispatched On — from DoneOn + DoneBy */}
                                          <td className="px-6 py-5">
                                            <div className="text-[13px] font-semibold text-slate-800">{record.doneOn || '—'}</div>
                                            {record.doneBy && (
                                              <div className="text-[11px] text-slate-400 mt-0.5">by {record.doneBy.trim()}</div>
                                            )}
                                          </td>

                                          {/* Actions */}
                                          <td className="px-6 py-5">
                                            <div className="flex flex-wrap gap-2">
                                              <Button
                                                variant="outline"
                                                size="sm"
                                                className="border-[#2463eb] text-[#2463eb] hover:bg-[#2463eb]/5 font-black text-[10px] uppercase tracking-widest h-8 px-4"
                                                onClick={() => handleViewDispatchPdf(record.dispatchList)}
                                              >
                                                View / Download PDF
                                              </Button>
                                              {record.html && (
                                                <Button
                                                  variant="outline"
                                                  size="sm"
                                                  className="border-[#2463eb] text-[#2463eb] hover:bg-[#2463eb]/5 font-black text-[10px] uppercase tracking-widest h-8 px-4"
                                                  onClick={() => {
                                                    setViewReportHtml(record.html);
                                                    setIsViewReportOpen(true);
                                                  }}
                                                >
                                                  View Report
                                                </Button>
                                              )}
                                              <Button
                                                variant="outline"
                                                size="sm"
                                                className="border-[#2463eb] text-[#2463eb] hover:bg-[#2463eb]/5 font-black text-[10px] uppercase tracking-widest h-8 px-4"
                                                onClick={async () => {
                                                  if (record.dispatchGdid) {
                                                    await handleUndispatch(record.dispatchGdid);
                                                  }
                                                }}
                                              >
                                                Undispatch
                                              </Button>
                                            </div>
                                          </td>
                                        </tr>
                                      )) : (
                                        <tr>
                                          <td colSpan={3} className="px-8 py-12 text-center text-slate-400 font-medium text-sm">
                                            No dispatched records found.
                                          </td>
                                        </tr>
                                      )}
                                    </tbody>
                                  </table>
                                </div>
                              </div>
                            );
                          })() : (() => {
                              const renderedGroups = details.groups
                                .filter(group => selectedDepartment === 'all' || group.name === selectedDepartment)
                                .map((group) => {
                                  const filteredParameters = group.parameters.filter(p => {
                                    if (selectedTest !== 'all' && (p.groupName || '').trim() !== selectedTest) return false;
                                    const pStatus = (p.status || 'pending').toLowerCase();
                                    const isExactMatch = tabDef.match.some(m => pStatus.includes(m.toLowerCase()));

                                    if (tabDef.value === 'new-tests') {
                                      if (pStatus.includes('approval') || pStatus.includes('approved')) return false;
                                    }
                                    return isExactMatch;
                                  });
                                  return { ...group, parameters: filteredParameters };
                                })
                                .filter(group => group.parameters.length > 0);

                              hasAnyRecords = renderedGroups.length > 0;
                              const isOnlyHistopathology = hasAnyRecords && renderedGroups.every(g => g.name.toUpperCase().includes('HISTOPATHOLOGY'));

                              return (
                                <>
                                  {(tabDef.value === 'new-tests' || (tabDef.value === 'rejected' && !isDoctor)) && (
                                    <div className="bg-white px-8 py-3 border-b border-slate-100 flex justify-start sticky top-0 z-20">
                                      <Button
                                        size="sm"
                                        onClick={handleSendForApproval}
                                        disabled={isApproving}
                                        className="bg-primary hover:bg-primary/90 text-white font-bold text-[10px] uppercase tracking-widest px-6 h-8"
                                      >
                                        {isApproving ? 'Sending...' : 'Send to Approval'}
                                      </Button>
                                    </div>
                                  )}
                                  {tabDef.value === 'approval-pending' && isDoctor && (
                                    <div className="bg-white px-8 py-3 border-b border-slate-100 flex justify-start gap-4 sticky top-0 z-20">
                                      <Button
                                        size="sm"
                                        onClick={handleBulkApprove}
                                        disabled={isBulkApproving}
                                        className="bg-[#2463eb] hover:bg-[#10b981]/90 text-white font-bold text-[10px] uppercase tracking-widest px-6 h-8 border-none"
                                      >
                                        {isBulkApproving ? 'Approving...' : 'Approve'}
                                      </Button>
                                      <Button
                                        size="sm"
                                        // variant="destructive"
                                        onClick={handleBulkReject}
                                        disabled={isBulkRejecting}
                                        className="hover:bg-[#FF0000]/90 text-white font-bold text-[10px] uppercase tracking-widest px-6 h-8"
                                      >
                                        {isBulkRejecting ? 'Rejecting...' : 'Reject'}
                                      </Button>
                                    </div>
                                  )}
                                  <table className="w-full border-collapse">
                                    <thead className={cn(
                                      "sticky z-10 bg-slate-50 border-b border-slate-100 shadow-sm",
                                      (tabDef.value === 'new-tests' || (tabDef.value === 'rejected' && !isDoctor) || (tabDef.value === 'approval-pending' && isDoctor)) ? "top-[57px]" : "top-0"
                                    )}>
                                      <tr>
                                        <th className={cn("px-8 py-5 text-left text-[11px] font-black text-primary uppercase tracking-[0.15em] whitespace-nowrap", isOnlyHistopathology ? "w-[30%]" : "w-[25%]")}>Parameter Name</th>
                                        {!isOnlyHistopathology && <th className="px-6 py-5 text-left text-[11px] font-black text-primary uppercase tracking-[0.15em] whitespace-nowrap">Delta Value</th>}
                                        <th className={cn("py-5 text-left text-[11px] font-black text-primary uppercase tracking-[0.15em] whitespace-nowrap", isOnlyHistopathology ? "w-[70%] pl-[72px] pr-8" : "w-[15%] px-6")} colSpan={isOnlyHistopathology ? (tabDef.value === 'new-tests' ? 6 : 5) : 1}>
                                          <div className="flex justify-between items-center w-full">
                                            <span>Result Value</span>
                                          </div>
                                        </th>
                                        {!isOnlyHistopathology && <th className="px-6 py-5 text-left text-[11px] font-black text-primary uppercase tracking-[0.15em] whitespace-nowrap">Unit</th>}
                                        {!isOnlyHistopathology && <th className="px-6 py-5 text-left text-[11px] font-black text-primary uppercase tracking-[0.15em] w-[20%] whitespace-nowrap">Normal range</th>}
                                        {!isOnlyHistopathology && <th className="px-6 py-5 text-left text-[11px] font-black text-primary uppercase tracking-[0.15em] w-[20%] whitespace-nowrap">Comments</th>}
                                        <th className="px-6 py-5 text-left text-[11px] font-black text-primary uppercase tracking-[0.15em] w-[8%] whitespace-nowrap">
                                          {tabDef.value === 'new-tests' ? '' : 'Status'}
                                        </th>
                                      </tr>
                                    </thead>
                                <tbody className="divide-y divide-border">
                                  {renderedGroups.map((group) => (
                                    <DepartmentGroup
                                      key={group.name}
                                      group={group}
                                      filteredParameters={group.parameters}
                                      setDetails={setDetails}
                                      workOrderGdid={workOrderGdid!}
                                      tabValue={tabDef.value}
                                      isDoctor={isDoctor}
                                      handleResultInputBlur={handleResultInputBlur}
                                      onImageUploadClick={(subgroupId) => {
                                        setActiveUploadGroupId(subgroupId);
                                        setIsImageUploadOpen(true);
                                      }}
                                      organisationId={details.header.organisationId}
                                      saving={saving}
                                      orderStatus={details.header.sampleCollectionStatus}
                                    />
                                  ))}
                                </tbody>
                              </table>
                            </>
                              );
                          })()}
                          {!hasAnyRecords && (
                            <div className="p-12 text-center text-slate-400 font-medium text-sm">
                              No records found for this section.
                            </div>
                          )}
                        </div>
                      </TabsContent>
                    );
                  })}
              </div>
            </Tabs>
          </div>
        </div>

        <SpecimenModal
          isOpen={isSampleModalOpen}
          onOpenChange={setIsSampleModalOpen}
          details={details}
          selectedSpecimenIds={selectedSpecimenIds}
          setSelectedSpecimenIds={setSelectedSpecimenIds}
          specimenSaving={specimenSaving}
          specimenAccepting={specimenAccepting}
          uncollectingId={uncollectingId}
          handleSpecimenComplete={handleSpecimenComplete}
          handleSpecimenAccepted={handleSpecimenAccepted}
          handleUncollect={handleUncollect}
        />

        <ApprovalConfirmationModal
          isOpen={isApprovalModalOpen}
          onOpenChange={setIsApprovalModalOpen}
          onConfirm={handleConfirmApproval}
          loading={isApproving}
          impossibleCount={
            (details?.groups?.flatMap(g => g.parameters).filter(p => p.checked) || [])
              .filter(p => p.humanlyPossibleFlag === false).length
          }
        />

        <ValidationSummaryModal
          isOpen={isValidationSummaryOpen}
          onOpenChange={setIsValidationSummaryOpen}
          htmlError={validationHtmlError}
        />

        <DispatchModal
          isOpen={isDispatchModalOpen}
          onOpenChange={setIsDispatchModalOpen}
          approvedParams={approvedParamsForDispatch}
          onDispatch={handleConfirmDispatch}
          isDispatching={isApproving}
        />

        <DispatchSuccessModal
          isOpen={isDispatchSuccessOpen}
          onOpenChange={setIsDispatchSuccessOpen}
          htmlContent={dispatchHtml}
        />

        {/* View Report modal — opened from dispatch list rows */}
        <DispatchSuccessModal
          isOpen={isViewReportOpen}
          onOpenChange={setIsViewReportOpen}
          htmlContent={viewReportHtml}
          message="Dispatch report."
        />

        <ImageUploadModal
          isOpen={isImageUploadOpen}
          onOpenChange={(open) => {
            setIsImageUploadOpen(open);
            if (!open) {
              setActiveUploadGroupId(null);
            }
          }}
          workOrderGdid={workOrderGdid!}
          worderid={details?.header?.workorderId}
          groupId={activeUploadGroupId || undefined}
          organisationId={details?.header?.organisationId}
          onUploadComplete={handleUploadComplete}
        />
      </div>
    </MainLayout>
  );
};

export default LabWorklistDetailsPage;
