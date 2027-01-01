import * as React from 'react';
import { FlaskConical, Check, Plus, Sparkles, Undo2, Loader2, Camera } from 'lucide-react';
import { RichTextEditor } from '@/components/editor/RichTextEditor';
import { cn } from '@/lib/utils';
import { type LabWorklistParameter, type LabWorklistGroup, fetchLabWorklistDetails, deleteHistopathologyImage } from '@/lib/labWorklistWorkflow';
import { postToWorkflow } from '@/lib/api';
import ParameterRow from './ParameterRow';
import HistopathologyParameterRow from './HistopathologyParameterRow';
import CultureAddModal from './CultureAddModal';
import DeleteConfirmationModal from './DeleteConfirmationModal';
import { Textarea } from '../ui/textarea';
import { toast } from 'sonner';

interface DepartmentGroupProps {
  group: LabWorklistGroup;
  filteredParameters: LabWorklistParameter[];
  setDetails: React.Dispatch<React.SetStateAction<any>>;
  workOrderGdid: string;
  tabValue: string;
  isDoctor?: boolean;
  handleResultInputBlur: (paramId: string, value: string, type: string) => void;
  onImageUploadClick?: (subgroupGdid: string) => void;
  organisationId?: string;
  saving?: boolean;
  orderStatus?: string;
}

const DepartmentGroup: React.FC<DepartmentGroupProps> = ({
  group,
  filteredParameters,
  setDetails,
  workOrderGdid,
  tabValue,
  isDoctor,
  handleResultInputBlur: propHandleResultInputBlur,
  onImageUploadClick,
  organisationId,
  saving,
  orderStatus,
}) => {
  const isHistopathology = (group?.name || '').toUpperCase().includes('HISTOPATHOLOGY');

  const [isCultureModalOpen, setIsCultureModalOpen] = React.useState(false);
  const [activeCultureGroupGdid, setActiveCultureGroupGdid] = React.useState<string | null>(null);
  const [aiNoteLoading, setAiNoteLoading] = React.useState<string | null>(null);
  const [revertLoading, setRevertLoading] = React.useState<string | null>(null);
  const [originalNotesMap, setOriginalNotesMap] = React.useState<Record<string, string>>({});
  const [deleteTarget, setDeleteTarget] = React.useState<{ attachment: any; subgroupGdid: string } | null>(null);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = React.useState(false);
  const [isDeletingImage, setIsDeletingImage] = React.useState(false);

  const handleDeleteImageConfirm = async () => {
    if (!deleteTarget) return;
    setIsDeletingImage(true);
    const { attachment, subgroupGdid } = deleteTarget;
    if (subgroupGdid) {
      const { error } = await deleteHistopathologyImage(
        attachment.Id || attachment.FileIdentification?.split('/')[1] || attachment.id,
        workOrderGdid,
        subgroupGdid,
        organisationId || ''
      );
      if (error) {
        toast.error(`Failed to delete: ${error}`);
      } else {
        toast.success('Image deleted successfully');
        setDetails((prev: any) => {
          if (!prev) return prev;
          const next = { ...prev };
          const gIdx = next.groups.findIndex((g: any) => g.name === group.name);
          if (gIdx > -1) {
            const newGroups = [...next.groups];
            const g = { ...newGroups[gIdx] };
            if (g.subGroupAttachments && g.subGroupAttachments[subgroupGdid]) {
              g.subGroupAttachments[subgroupGdid] = g.subGroupAttachments[subgroupGdid].filter(
                (a: any) => a.Id !== attachment.Id
              );
            }
            newGroups[gIdx] = g;
            next.groups = newGroups;
          }
          return next;
        });
      }
    } else {
      toast.error('Missing group ID.');
    }
    setIsDeletingImage(false);
    setIsDeleteModalOpen(false);
    setDeleteTarget(null);
  };

  const AI_NOTE_WORKFLOW_ID = 'wf-laborder';

  const handleGenerateAiNote = async (sgName: string, subgroupGdid: string | undefined, currentNotes: string) => {
    if (aiNoteLoading) return;
    setAiNoteLoading(sgName);
    // Save original notes for revert
    setOriginalNotesMap(prev => ({ ...prev, [sgName]: currentNotes }));
    try {
      const { data, error } = await postToWorkflow<any>(AI_NOTE_WORKFLOW_ID, {
        action: 'generateainote',
        workOrder_GDID: workOrderGdid,
        Group_GDID: subgroupGdid || '',
      });
      if (error) {
        console.error('AI Note generation failed:', error);
      } else {
        // Extract the generated note from response
        let generatedNote = '';
        let hasNote = false;
        let parsedData = data;
        if (typeof data === 'string') {
          try {
            const trimmed = data.trim();
            if ((trimmed.startsWith('{') && trimmed.endsWith('}')) || (trimmed.startsWith('[') && trimmed.endsWith(']'))) {
              parsedData = JSON.parse(trimmed);
            }
          } catch (e) {
            // ignore parsing error, treat as plain string
          }
        }

        if (typeof parsedData === 'string') {
          generatedNote = parsedData;
          hasNote = true;
        } else if (Array.isArray(parsedData) && parsedData.length > 0) {
          const first = parsedData[0];
          const keys = ['response', 'Response', 'notes', 'Notes', 'note', 'Note', 'result', 'Result', 'text', 'Text'];
          const foundKey = keys.find(k => k in first);
          if (foundKey) {
            generatedNote = first[foundKey] !== null && first[foundKey] !== undefined ? String(first[foundKey]) : '';
            hasNote = true;
          } else {
            generatedNote = JSON.stringify(first);
          }
        } else if (parsedData && typeof parsedData === 'object') {
          const keys = ['response', 'Response', 'notes', 'Notes', 'note', 'Note', 'result', 'Result', 'text', 'Text'];
          const foundKey = keys.find(k => k in parsedData);
          if (foundKey) {
            generatedNote = (parsedData as any)[foundKey] !== null && (parsedData as any)[foundKey] !== undefined ? String((parsedData as any)[foundKey]) : '';
            hasNote = true;
          } else {
            generatedNote = JSON.stringify(parsedData);
          }
        }
        if (hasNote || generatedNote) {
          updateSubGroupField(sgName, 'groupNotes', generatedNote);
        }
      }
    } catch (err) {
      console.error('AI Note generation error:', err);
    } finally {
      setAiNoteLoading(null);
    }
  };

  const handleRevertNote = async (sgName: string, subgroupGdid: string | undefined) => {
    if (revertLoading) return;
    setRevertLoading(sgName);
    try {
      const { data, error } = await postToWorkflow<any>(AI_NOTE_WORKFLOW_ID, {
        action: 'revertainote',
        workOrder_GDID: workOrderGdid,
        Group_GDID: subgroupGdid || '',
      });
      if (error) {
        console.error('Revert note failed:', error);
      } else {
        // Extract the reverted note from response
        let revertedNote = '';
        let hasNote = false;
        let parsedData = data;
        if (typeof data === 'string') {
          try {
            const trimmed = data.trim();
            if ((trimmed.startsWith('{') && trimmed.endsWith('}')) || (trimmed.startsWith('[') && trimmed.endsWith(']'))) {
              parsedData = JSON.parse(trimmed);
            }
          } catch (e) {
            // ignore parsing error, treat as plain string
          }
        }

        if (typeof parsedData === 'string') {
          revertedNote = parsedData;
          hasNote = true;
        } else if (Array.isArray(parsedData) && parsedData.length > 0) {
          const first = parsedData[0];
          const keys = ['response', 'Response', 'notes', 'Notes', 'note', 'Note', 'result', 'Result', 'text', 'Text'];
          const foundKey = keys.find(k => k in first);
          if (foundKey) {
            revertedNote = first[foundKey] !== null && first[foundKey] !== undefined ? String(first[foundKey]) : '';
            hasNote = true;
          } else {
            revertedNote = JSON.stringify(first);
          }
        } else if (parsedData && typeof parsedData === 'object') {
          const keys = ['response', 'Response', 'notes', 'Notes', 'note', 'Note', 'result', 'Result', 'text', 'Text'];
          const foundKey = keys.find(k => k in parsedData);
          if (foundKey) {
            revertedNote = (parsedData as any)[foundKey] !== null && (parsedData as any)[foundKey] !== undefined ? String((parsedData as any)[foundKey]) : '';
            hasNote = true;
          } else {
            revertedNote = JSON.stringify(parsedData);
          }
        }

        if (hasNote || revertedNote) {
          updateSubGroupField(sgName, 'groupNotes', revertedNote);
        } else {
          // Restore original notes from map as fallback
          const original = originalNotesMap[sgName] ?? '';
          updateSubGroupField(sgName, 'groupNotes', original);
        }
        setOriginalNotesMap(prev => {
          const next = { ...prev };
          delete next[sgName];
          return next;
        });
      }
    } catch (err) {
      console.error('Revert note error:', err);
    } finally {
      setRevertLoading(null);
    }
  };

  const isReadOnlyTab = [
    'approval-pending',
    'approved',
    isDoctor ? 'rejected' : '',
    'dispatch-list'
  ].filter(Boolean).includes(tabValue);

  // Group parameters by groupName
  const subGroups: { name: string; params: LabWorklistParameter[] }[] = [];
  filteredParameters.forEach(p => {
    const gn = p.groupName || '';
    let sg = gn ? subGroups.find(g => g.name === gn) : undefined;
    if (!sg) {
      sg = { name: gn, params: [] };
      subGroups.push(sg);
    }
    sg.params.push(p);
  });

  // 1. Sort parameters inside each subGroup by sortOrder
  subGroups.forEach(sg => {
    sg.params.sort((a, b) => {
      const sa = a.sortOrder != null ? a.sortOrder : Infinity;
      const sb = b.sortOrder != null ? b.sortOrder : Infinity;
      if (sa !== Infinity || sb !== Infinity) {
        if (sa !== sb) return sa - sb;
      }
      return 0;
    });
  });

  // 2. Sort the subGroups based on the minimum sortOrder of their parameters
  subGroups.sort((a, b) => {
    const minA = a.params.reduce((min, p) => p.sortOrder != null && p.sortOrder < min ? p.sortOrder : min, Infinity);
    const minB = b.params.reduce((min, p) => p.sortOrder != null && p.sortOrder < min ? p.sortOrder : min, Infinity);
    if (minA !== Infinity || minB !== Infinity) {
      if (minA !== minB) return minA - minB;
    }
    return 0;
  });

  // Fields the user can type into — these must survive a background refresh so
  // in-progress text is never wiped by stale server data.
  const USER_EDITABLE_FIELDS = [
    'resultValue',
    'result',
    'comments',
    'zoneSize',
    'referenceLowerRange',
    'referenceUpperRange',
    'normalRange',
    'specialReference',
    'checked',
    'groupComments',
    'groupCommentsForReference',
    'groupRemarksForPrint',
    'groupInterpretation',
    'groupNotes',
    'ReferenceComments',
    'ReferenceRemarks',
    'interpretation',
  ] as const;

  const refreshData = async () => {
    const { details: newDetails } = await fetchLabWorklistDetails(workOrderGdid);
    if (!newDetails) return;

    // Merge: update server values while preserving existing department and parameter order from prev
    setDetails((prev: any) => {
      if (!prev) return newDetails;

      const newParamMap: Record<string, any> = {};
      const newGroupsMap: Record<string, any> = {};
      for (const ng of newDetails.groups ?? []) {
        newGroupsMap[ng.name] = ng;
        for (const np of ng.parameters ?? []) {
          if (np.id) newParamMap[np.id] = np;
        }
      }

      const localParamMap: Record<string, any> = {};
      for (const g of prev.groups ?? []) {
        for (const p of g.parameters ?? []) {
          if (p.id) localParamMap[p.id] = p;
        }
      }

      const mergedGroups = prev.groups.map((prevGroup: any) => {
        const ng = newGroupsMap[prevGroup.name] || prevGroup;
        const processedParamIds = new Set<string>();

        const updatedParameters = prevGroup.parameters.map((prevParam: any) => {
          processedParamIds.add(prevParam.id);
          const serverParam = newParamMap[prevParam.id] || prevParam;
          const localParam = localParamMap[prevParam.id];

          const mergedParam = { ...serverParam };
          if (localParam) {
            for (const f of USER_EDITABLE_FIELDS) {
              if (localParam[f] !== undefined && localParam[f] !== null) {
                mergedParam[f] = localParam[f];
              }
            }
          }
          return mergedParam;
        });

        for (const np of ng.parameters ?? []) {
          if (np.id && !processedParamIds.has(np.id)) {
            updatedParameters.push(np);
          }
        }

        return {
          ...ng,
          parameters: updatedParameters,
        };
      });

      const prevGroupNames = new Set(prev.groups.map((g: any) => g.name));
      for (const ng of newDetails.groups ?? []) {
        if (!prevGroupNames.has(ng.name)) {
          mergedGroups.push(ng);
        }
      }

      return {
        ...newDetails,
        groups: mergedGroups,
      };
    });
  };

  const handleResultInputBlur = async (paramId: string, value: string, type: string) => {
    await propHandleResultInputBlur(paramId, value, type);
    await refreshData();
  };

  const updateParam = (paramId: string, field: string, value: string) => {
    setDetails((prev: any) => {
      if (!prev) return null;
      return {
        ...prev,
        groups: prev.groups.map((g: any) => ({
          ...g,
          parameters: g.parameters.map((p: any) => {
            if (p.id === paramId) {
              // Handle boolean fields like 'checked'
              if (field === 'checked') {
                return { ...p, [field]: value === 'true' };
              }
              return { ...p, [field]: value };
            }
            return p;
          })
        }))
      };
    });
  };

  const updateSubGroupField = (subGroupName: string, field: string, value: string) => {
    setDetails((prev: any) => {
      if (!prev) return null;
      return {
        ...prev,
        groups: prev.groups.map((g: any) => ({
          ...g,
          parameters: g.parameters.map((p: any) =>
            (p.groupName || '') === subGroupName ? { ...p, [field]: value } : p
          )
        }))
      };
    });
  };

  const toggleDepartmentSelection = (checked: boolean) => {
    setDetails((prev: any) => {
      if (!prev) return null;
      return {
        ...prev,
        groups: prev.groups.map((g: any) =>
          g.name === group.name
            ? {
              ...g,
              parameters: g.parameters.map((p: any) => ({ ...p, checked }))
            }
            : g
        )
      };
    });
  };

  const toggleSubGroupSelection = (subGroupName: string, checked: boolean) => {
    setDetails((prev: any) => {
      if (!prev) return null;
      return {
        ...prev,
        groups: prev.groups.map((g: any) => ({
          ...g,
          parameters: g.parameters.map((p: any) =>
            (p.groupName || '') === subGroupName ? { ...p, checked } : p
          )
        }))
      };
    });
  };

  const isAllDeptChecked = filteredParameters.every(p => p.checked);
  const isAnyDeptChecked = filteredParameters.some(p => p.checked);

  const getSubGroupCheckedState = (subGroupName: string) => {
    const params = filteredParameters.filter(p => (p.groupName || '') === subGroupName);
    return {
      all: params.every(p => p.checked),
      any: params.some(p => p.checked)
    };
  };

  return (
    <React.Fragment>
      {/* Department Row */}
      <tr className="bg-slate-50/80">
        <td colSpan={7} className="px-8 py-4 align-middle border-b border-slate-100">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div
                  className={cn(
                    "w-4 h-4 rounded-[4px] border flex items-center justify-center shrink-0 shadow-sm cursor-pointer transition-colors",
                    isAllDeptChecked
                      ? "bg-primary border-primary"
                      : isAnyDeptChecked
                        ? "bg-primary/20 border-primary"
                        : "bg-white border-slate-300 hover:border-primary"
                  )}
                  onClick={() => toggleDepartmentSelection(!isAllDeptChecked)}
                >
                  {isAllDeptChecked && <Check className="w-2.5 h-2.5 text-white" strokeWidth={3} />}
                  {!isAllDeptChecked && isAnyDeptChecked && <div className="w-2 h-0.5 bg-primary rounded-full" />}
                </div>
                <FlaskConical className="w-4 h-4 text-primary" />
                <h3 className="text-xs font-black uppercase tracking-[0.15em] text-slate-800">{group.name}</h3>
              </div>
            </div>
        </td>
      </tr>

      {/* Parameters */}
      {subGroups.map((sg, sgIdx) => {
        const groupNotesValue = sg.params.find(p => p.groupNotes)?.groupNotes || '';
        const groupCommentsValue = sg.params.find(p => p.groupComments)?.groupComments || '';
        const groupInterpretationValue = sg.params.find(p => p.groupInterpretation)?.groupInterpretation || '';
        const groupCommentsForReferenceValue = sg.params.find(p => p.groupCommentsForReference || p.ReferenceComments)?.groupCommentsForReference || sg.params.find(p => p.ReferenceComments)?.ReferenceComments || '';
        const groupRemarksForPrintValue = sg.params.find(p => p.groupRemarksForPrint || p.ReferenceRemarks)?.groupRemarksForPrint || sg.params.find(p => p.ReferenceRemarks)?.ReferenceRemarks || '';
        const subgroupGdid = sg.params.find(p => p.groupGdid)?.groupGdid || sg.params[0]?.groupGdid;
        const lastParam = sg.params.length > 0 ? sg.params[sg.params.length - 1] : null;
        const lastParamId = lastParam ? lastParam.id : subgroupGdid;

        const isPendingOrSpecimenCollectedSubgroup = 
          orderStatus?.toLowerCase() === 'pending' || 
          orderStatus?.toLowerCase() === 'specimen collected' || 
          orderStatus?.toLowerCase() === 'sample collected' ||
          (sg.params.length > 0 && sg.params.every(p => {
            const s = (p.status || '').toLowerCase();
            return s === 'pending' || s.includes('specimen collected') || s.includes('sample collected');
          }));
        const showAiNoteButton = !isPendingOrSpecimenCollectedSubgroup;

        return (
          <React.Fragment key={sgIdx}>
            {sg.name && (
              <tr className="bg-slate-50/20">
                <td colSpan={7} className="px-8 py-2.5 align-middle border-b border-slate-100">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3 ml-6">
                      {(() => {
                        const { all, any } = getSubGroupCheckedState(sg.name);
                        return (
                          <div
                            className={cn(
                              "w-4 h-4 rounded-[4px] border flex items-center justify-center shrink-0 shadow-sm cursor-pointer transition-colors",
                              all
                                ? "bg-primary border-primary"
                                : any
                                  ? "bg-primary/20 border-primary"
                                  : "bg-white border-slate-300 hover:border-primary"
                            )}
                            onClick={() => toggleSubGroupSelection(sg.name, !all)}
                          >
                            {all && <Check className="w-2.5 h-2.5 text-white" strokeWidth={3} />}
                            {!all && any && <div className="w-2 h-0.5 bg-primary rounded-full" />}
                          </div>
                        );
                      })()}
                      <span className="text-xs font-bold text-slate-700">{sg.name}</span>
                      {tabValue === 'new-tests' && sg.params.some(p => p.isCulture) && (
                        <button
                          type="button"
                          className="ml-2 inline-flex items-center justify-center w-[18px] h-[18px] rounded-full bg-primary/10 hover:bg-primary text-primary hover:text-white border border-primary/20 hover:border-primary transition-all active:scale-90 shadow-sm cursor-pointer"
                          title="Add item"
                          onClick={() => {
                            const gdid = sg.params[0]?.groupGdid;
                            if (gdid) {
                              setActiveCultureGroupGdid(gdid);
                              setIsCultureModalOpen(true);
                            }
                          }}
                        >
                          <Plus className="w-3 h-3" strokeWidth={3} />
                        </button>
                      )}
                    </div>
                    {isHistopathology && subgroupGdid && (
                      <div className="flex items-center gap-2">
                        {(() => {
                          const sgAttachments = (group as any).subGroupAttachments?.[subgroupGdid] || [];
                          return (
                            sgAttachments.length > 0 && (
                              <div className="flex items-center gap-2 mr-2">
                                {sgAttachments.map((attachment: any) => {
                                  const isImage = attachment.MimeType?.startsWith('image/');
                                  return (
                                    <div
                                      key={attachment.Id}
                                      title={attachment.Name}
                                      className="w-8 h-8 rounded-md border border-slate-200 shadow-sm overflow-visible flex items-center justify-center bg-white hover:scale-105 transition-transform shrink-0 cursor-pointer relative group"
                                    >
                                      {isImage ? (
                                        <img
                                          src={attachment.FileFullPath}
                                          alt={attachment.Name}
                                          className="w-full h-full object-cover"
                                        />
                                      ) : (
                                        <div className="text-[8px] font-bold text-slate-400 truncate max-w-[28px] px-1 text-center">
                                          {attachment.Name?.slice(0, 4)}..
                                        </div>
                                      )}
                                      {!(isReadOnlyTab || sg.params.every(p => p.status?.toLowerCase() === 'pending') || saving) && (
                                        <div
                                          className="absolute -top-1 -right-1 w-4 h-4 bg-slate-800 text-white rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer shadow-sm z-10 hover:bg-red-500"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            setDeleteTarget({ attachment, subgroupGdid });
                                            setIsDeleteModalOpen(true);
                                          }}
                                        >
                                          <svg xmlns="http://www.w3.org/2000/svg" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                                            <path d="M18 6 6 18"/><path d="m6 6 12 12"/>
                                          </svg>
                                        </div>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            )
                          );
                        })()}

                        {onImageUploadClick && (
                          <button
                            type="button"
                            disabled={isReadOnlyTab || sg.params.every(p => p.status?.toLowerCase() === 'pending') || saving}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-widest text-slate-600 bg-white border border-slate-200 hover:border-slate-300 hover:bg-slate-50 transition-colors shadow-sm shrink-0 disabled:opacity-50 disabled:cursor-not-allowed disabled:pointer-events-none"
                            onClick={(e) => {
                              e.stopPropagation();
                              onImageUploadClick(subgroupGdid);
                            }}
                          >
                            <Camera className="w-3.5 h-3.5" />
                            Upload Images
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </td>
              </tr>
            )}
            {(() => {
              const cultureCount = sg.params.filter(p => p.isCulture).length;
              return sg.params.map(param => {
                const isInteractive = param.status?.toLowerCase().includes('specimen collected') ||
                  param.status?.toLowerCase().includes('draft');
                const isPending = param.status?.toLowerCase() === 'pending';
                const isDisabled = isPending || isReadOnlyTab;

                return isHistopathology ? (
                  <HistopathologyParameterRow
                    key={param.id}
                    param={param}
                    isDisabled={isDisabled}
                    isInteractive={isInteractive}
                    updateParam={updateParam}
                    handleResultInputBlur={handleResultInputBlur}
                    workOrderGdid={workOrderGdid}
                    isDoctor={isDoctor}
                    tabValue={tabValue}
                    onRefresh={refreshData}
                  />
                ) : (
                  <ParameterRow
                    key={param.id}
                    param={param}
                    isDisabled={isDisabled}
                    isInteractive={isInteractive}
                    updateParam={updateParam}
                    handleResultInputBlur={handleResultInputBlur}
                    sgName={sg.name}
                    workOrderGdid={workOrderGdid}
                    isDoctor={isDoctor}
                    tabValue={tabValue}
                    isLastCulture={param.isCulture && cultureCount <= 1}
                    onRefresh={refreshData}
                  />
                );
              });
            })()}

            {/* SubGroup Textareas */}
            <tr>
              <td colSpan={7} className="px-8 pb-6 pt-4 border-b-[8px] border-slate-50 bg-white">
                <div className="bg-[#ffffff] rounded-xl border border-slate-200/60 p-6 shadow-sm">
                  <div className="grid grid-cols-1 gap-6">
                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <h3 className="text-slate-500 font-bold text-[10px] uppercase tracking-[0.15em] ml-1 flex items-center gap-2">
                          <div className="w-1.5 h-1.5 rounded-full bg-slate-300" /> Notes
                        </h3>
                        <div className="flex items-center gap-2">
                          {showAiNoteButton && (
                            <button
                              type="button"
                              className={cn(
                                "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-all",
                                "bg-gradient-to-r from-violet-500 to-indigo-500 text-white hover:from-violet-600 hover:to-indigo-600 shadow-sm hover:shadow-md active:scale-95",
                                aiNoteLoading === sg.name && "opacity-70 cursor-not-allowed"
                              )}
                              onClick={() => handleGenerateAiNote(sg.name, subgroupGdid, groupNotesValue)}
                              disabled={aiNoteLoading === sg.name}
                            >
                              {aiNoteLoading === sg.name ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <Sparkles className="w-3 h-3" />
                              )}
                              {aiNoteLoading === sg.name ? 'Generating...' : 'Generate AI Note'}
                            </button>
                          )}
                          {showAiNoteButton && originalNotesMap[sg.name] !== undefined && (
                            <button
                              type="button"
                              className={cn(
                                "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-all",
                                "border border-slate-300 text-slate-600 hover:bg-slate-100 hover:border-slate-400 shadow-sm active:scale-95",
                                revertLoading === sg.name && "opacity-70 cursor-not-allowed"
                              )}
                              onClick={() => handleRevertNote(sg.name, subgroupGdid)}
                              disabled={revertLoading === sg.name}
                            >
                              {revertLoading === sg.name ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <Undo2 className="w-3 h-3" />
                              )}
                              {revertLoading === sg.name ? 'Reverting...' : 'Revert'}
                            </button>
                          )}
                        </div>
                      </div>
                      <RichTextEditor
                        placeholder="Enter notes..."
                        value={groupNotesValue}
                        onChange={(val) => updateSubGroupField(sg.name, 'groupNotes', val)}
                        onBlur={(val) => {
                          if (lastParamId) {
                            handleResultInputBlur(lastParamId, val, 'Notes');
                          }
                        }}
                        minHeight={80}
                        disabled={isReadOnlyTab}
                      />
                    </div>
                    <div>
                      <h3 className="text-slate-500 font-bold text-[10px] uppercase tracking-[0.15em] mb-2 ml-1 flex items-center gap-2">
                        <div className="w-1.5 h-1.5 rounded-full bg-slate-300" /> Comments
                      </h3>
                      <RichTextEditor
                        placeholder="Enter comments..."
                        value={groupCommentsValue}
                        onChange={(val) => updateSubGroupField(sg.name, 'groupComments', val)}
                        onBlur={(val) => {
                          if (lastParamId) {
                            handleResultInputBlur(lastParamId, val, 'GroupComments');
                          }
                        }}
                        minHeight={80}
                        disabled={isReadOnlyTab}
                      />
                    </div>
                    <div>
                      <h3 className="text-slate-500 font-bold text-[10px] uppercase tracking-[0.15em] mb-2 ml-1 flex items-center gap-2">
                        <div className="w-1.5 h-1.5 rounded-full bg-primary/40" /> Interpretation
                      </h3>
                      <RichTextEditor
                        placeholder="Enter interpretation..."
                        value={groupInterpretationValue}
                        onChange={(val) => updateSubGroupField(sg.name, 'groupInterpretation', val)}
                        onBlur={(val) => {
                          if (lastParamId) {
                            handleResultInputBlur(lastParamId, val, 'Interpretation');
                          }
                        }}
                        minHeight={90}
                        disabled={isReadOnlyTab}
                      />
                    </div>
                    <div className="pt-6 border-t border-slate-200/50 grid grid-cols-2 gap-4">
                      <div>
                        <h3 className="text-slate-500 font-bold text-[10px] uppercase tracking-[0.15em] mb-2 ml-1 flex items-center gap-2">
                          <div className="w-1.5 h-1.5 rounded-full bg-slate-300" /> Comments <span className="opacity-60">(For Reference)</span>
                        </h3>
                        <RichTextEditor
                          placeholder="Enter reference comments..."
                          value={groupCommentsForReferenceValue}
                          onChange={(val) => updateSubGroupField(sg.name, 'groupCommentsForReference', val)}
                          onBlur={(val) => {
                            if (lastParamId) {
                              handleResultInputBlur(lastParamId, val, 'ReferenceComments');
                            }
                          }}
                          minHeight={80}
                          disabled={isReadOnlyTab}
                        />
                      </div>
                      <div>
                        <h3 className="text-slate-500 font-bold text-[10px] uppercase tracking-[0.15em] mb-2 ml-1 flex items-center gap-2">
                          <div className="w-1.5 h-1.5 rounded-full bg-slate-300" /> Remarks <span className="opacity-60">(For Print)</span>
                        </h3>
                        <RichTextEditor
                          placeholder="Enter remarks..."
                          value={groupRemarksForPrintValue}
                          onChange={(val) => updateSubGroupField(sg.name, 'groupRemarksForPrint', val)}
                          onBlur={(val) => {
                            if (lastParamId) {
                              handleResultInputBlur(lastParamId, val, 'ReferenceRemarks');
                            }
                          }}
                          minHeight={80}
                          disabled={isReadOnlyTab}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </td>
            </tr>
          </React.Fragment>
        );
      })}
      {activeCultureGroupGdid && (
        <CultureAddModal
          isOpen={isCultureModalOpen}
          onOpenChange={setIsCultureModalOpen}
          workOrderGdid={workOrderGdid}
          groupGdid={activeCultureGroupGdid}
          onSaved={refreshData}
        />
      )}
      <DeleteConfirmationModal
        isOpen={isDeleteModalOpen}
        onOpenChange={setIsDeleteModalOpen}
        onConfirm={handleDeleteImageConfirm}
        isLoading={isDeletingImage}
        title={deleteTarget ? `Are you sure you would like to delete the file "${deleteTarget.attachment.Name}"?` : "Are you sure you would like to delete this file?"}
      />
    </React.Fragment>
  );
};

export default DepartmentGroup;
