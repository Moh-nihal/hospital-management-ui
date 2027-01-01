import React, { useState } from 'react';
import { Check, Info, Clock, CheckCircle2, XCircle, SendHorizontal, Trash2, AlertCircle, Pencil } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { RichTextEditor } from '@/components/editor/RichTextEditor';
import DeleteConfirmationModal from './DeleteConfirmationModal';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from '@/lib/utils';
import { type LabWorklistParameter, updateResultStatus, deleteCulture } from '@/lib/labWorklistWorkflow';
import UpdateResultStatusModal from './UpdateResultStatusModal';
import { toast } from 'sonner';
import { useQueryClient } from '@tanstack/react-query';
import { Tooltip, TooltipTrigger, TooltipContent } from '@/components/ui/tooltip';

interface ParameterRowProps {
  param: LabWorklistParameter;
  isDisabled: boolean;
  isInteractive: boolean;
  updateParam: (id: string, field: string, value: string) => void;
  handleResultInputBlur: (paramId: string, value: string, type: string) => void;
  sgName: string;
  workOrderGdid: string;
  isDoctor?: boolean;
  tabValue?: string;
  isLastCulture?: boolean;
  onRefresh?: () => void;
}

const ParameterRow: React.FC<ParameterRowProps> = ({
  param,
  isDisabled,
  isInteractive,
  updateParam,
  handleResultInputBlur,
  sgName,
  workOrderGdid,
  isDoctor,
  tabValue,
  isLastCulture,
  onRefresh,
}) => {
  const queryClient = useQueryClient();
  const [isModalOpen, setIsModalOpen] = React.useState(false);
  const [isUpdating, setIsUpdating] = React.useState(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isEditingNormalRange, setIsEditingNormalRange] = useState(false);
  const normalRangeEditRef = React.useRef<string>('');
  const debounceTimerRef = React.useRef<NodeJS.Timeout | null>(null);
  const lastSubmittedCommentRef = React.useRef<string | null>(null);

  React.useEffect(() => {
    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, []);

  const handleCommentsChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    updateParam(param.id, 'comments', val);

    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }

    debounceTimerRef.current = setTimeout(() => {
      debounceTimerRef.current = null;
      if (lastSubmittedCommentRef.current === val) return;
      lastSubmittedCommentRef.current = val;
      handleResultInputBlur(param.id, val, 'Comments');
    }, 500);
  };

  const handleCommentsBlur = (e: React.FocusEvent<HTMLInputElement>) => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    const val = e.target.value;
    if (lastSubmittedCommentRef.current === val) return;
    lastSubmittedCommentRef.current = val;
    handleResultInputBlur(param.id, val, 'Comments');
  };

  const handleDeleteConfirm = async () => {
    setIsDeleting(true);
    try {
      const targetGdid = param.worklistitem_GDID || param.id;
      const { error } = await deleteCulture(targetGdid);

      if (error) {
        toast.error(error);
      } else {
        toast.success('Item deleted successfully');
        // Trigger manual onRefresh callback to fetchResult from parent
        onRefresh?.();
        // Keep React Query invalidated in case of other system updates
        queryClient.invalidateQueries({ queryKey: ['labWorklistDetails', workOrderGdid] });
        setIsDeleteModalOpen(false);
      }
    } catch (err: any) {
      toast.error(err.message || 'Failed to delete item');
    } finally {
      setIsDeleting(false);
    }
  };

  const handleUpdateStatus = async (newStatus: string) => {
    setIsUpdating(true);
    try {
      const { error } = await updateResultStatus({
        workOrderGdid,
        rowID: param.id,
        resultStatus: newStatus,
      });

      if (error) {
        toast.error(error);
      } else {
        toast.success(`Status updated to ${newStatus}`);
        updateParam(param.id, 'resultStatus', newStatus);
        // Refresh data to reflect status change in UI (colors etc)
        queryClient.invalidateQueries({ queryKey: ['labWorklistDetails', workOrderGdid] });
        setIsModalOpen(false);
      }
    } catch (err: any) {
      toast.error(err.message || "Failed to update status");
    } finally {
      setIsUpdating(false);
    }
  };

  const getStatusClasses = () => {
    const rStatus = (param.resultStatus || '').toLowerCase();
    if (rStatus === 'high') return "bg-amber-200 border-amber-400 text-amber-950 focus:bg-amber-50 focus:border-amber-500 focus:ring-1 focus:ring-amber-500/20";
    if (rStatus === 'low') return "bg-blue-200 border-blue-400 text-blue-950 focus:bg-blue-50 focus:border-blue-500 focus:ring-1 focus:ring-blue-500/20";
    if (isDisabled) return "bg-slate-200 border-transparent text-slate-800 font-medium";
    return "bg-white border-slate-200 hover:border-slate-300 focus:border-primary focus:ring-1 focus:ring-primary/20";
  };

  const inputContent = param.resultType?.toLowerCase() === 'dropdown' ? (
    <Select
      value={param.resultValue}
      onValueChange={(val) => {
        updateParam(param.id, 'resultValue', val);
        handleResultInputBlur(param.id, val, 'Result');
      }}
      disabled={isDisabled}
    >
      <SelectTrigger className={cn(
        "h-9 text-sm shadow-none rounded-md disabled:opacity-100",
        getStatusClasses(),
        isDisabled && "cursor-not-allowed"
      )}>
        <SelectValue placeholder={isDisabled ? "" : "Select Result"} />
      </SelectTrigger>
      <SelectContent>
        {param.expectedResult.split(',').map(val => val.trim()).filter(Boolean).map(val => (
          <SelectItem key={val} value={val}>{val}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  ) : (
    <Input
      value={param.resultValue}
      onChange={(e) => updateParam(param.id, 'resultValue', e.target.value)}
      onBlur={(e) => handleResultInputBlur(param.id, e.target.value, 'Result')}
      readOnly={isDisabled}
      disabled={isDisabled}
      placeholder={isDisabled ? "" : "Enter result"}
      className={cn(
        "h-9 text-sm text-center transition-all shadow-none rounded-md disabled:opacity-100",
        getStatusClasses(),
        isDisabled && "cursor-not-allowed"
      )}
    />
  );

  return (
    <>
      <tr key={param.id} className="hover:bg-slate-50/80 transition-colors">
        <td className={cn("px-8 py-5 align-top", sgName ? "pl-[5.5rem]" : "pl-14")}>
          <div className="flex items-start gap-4">
            <div
              className={cn(
                "w-4 h-4 mt-0.5 rounded-[4px] border flex items-center justify-center shrink-0 shadow-sm cursor-pointer transition-colors",
                param.checked
                  ? "bg-primary border-primary"
                  : "border-slate-300 bg-white hover:border-primary"
              )}
              onClick={() => updateParam(param.id, 'checked', String(!param.checked))}
            >
              {param.checked && <Check className="w-2.5 h-2.5 text-white" strokeWidth={3} />}
            </div>
            <div
              className="flex flex-col gap-1 mt-0.5 cursor-pointer selection:bg-transparent"
              onClick={() => updateParam(param.id, 'checked', String(!param.checked))}
            >
              <span className="font-bold text-[13px] text-slate-900 leading-tight hover:text-primary transition-colors">
                {param.parameterName}
              </span>
              {param.methodology && (
                <span className="text-[10px] text-muted-foreground font-black tracking-widest uppercase">
                  {param.methodology}
                </span>
              )}
            </div>
          </div>
        </td>
        <td className="px-6 py-5 align-top text-muted-foreground font-medium text-[13px]">
          {param.deltaValue || '—'}
        </td>
        <td className="px-6 py-5 align-top">
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-1.5">
              <div className="ds-form-input-wraper flex-1">
                {inputContent}
              </div>
              {param.humanlyPossibleFlag === false && (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <div className="text-red-500 hover:text-red-600 transition-colors cursor-pointer shrink-0">
                      <AlertCircle className="w-5 h-5" />
                    </div>
                  </TooltipTrigger>
                  <TooltipContent side="top" className="bg-red-600 text-white border-none shadow-md px-3 py-1.5 text-[11px] font-semibold tracking-wide rounded-md">
                    This result is not humanly possible
                  </TooltipContent>
                </Tooltip>
              )}
            </div>
            {isInteractive && param.resultValue && (
              <button
                className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest text-slate-500 hover:text-primary transition-colors ml-1 w-fit group disabled:opacity-50 disabled:cursor-not-allowed"
                disabled={isDisabled}
                onClick={() => setIsModalOpen(true)}
              >
                <Info className="w-3 h-3 group-hover:scale-110 transition-transform" />
                Change Flag
              </button>
            )}
          </div>
          <UpdateResultStatusModal
            isOpen={isModalOpen}
            onClose={() => setIsModalOpen(false)}
            currentStatus={param.resultStatus}
            onUpdate={handleUpdateStatus}
            isLoading={isUpdating}
          />
        </td>
        <td className="px-6 py-5 align-top text-slate-700 font-bold text-[13px]">
          {param.unit}
        </td>
        <td className="px-6 py-5 align-top">
          {(() => {
            if (param.isCulture && param.isDrug) {
              return (
                <Input
                  value={param.zoneSize}
                  onChange={(e) => updateParam(param.id, 'zoneSize', e.target.value)}
                  onBlur={(e) => handleResultInputBlur(param.id, e.target.value, 'ZoneSize')}
                  placeholder={isDisabled ? "" : "Enter zone size"}
                  disabled={isDisabled}
                  className={cn(
                    "h-9 text-sm text-center transition-all shadow-none rounded-md bg-white border-slate-200 hover:border-slate-300 focus:border-primary focus:ring-1 focus:ring-primary/20 disabled:opacity-100",
                    isDisabled && "bg-slate-200 border-transparent text-slate-800 cursor-not-allowed"
                  )}
                />
              );
            }

            if (isEditingNormalRange) {
              return (
                <div className="flex flex-col gap-2 min-w-[240px]">
                  <div className="rounded-md border border-slate-200 shadow-sm bg-white overflow-hidden">
                    <RichTextEditor
                      placeholder="Enter normal range..."
                      value={normalRangeEditRef.current}
                      onChange={(val) => {
                        normalRangeEditRef.current = val;
                      }}
                      onBlur={(val) => {
                        normalRangeEditRef.current = val;
                        updateParam(param.id, 'specialReference', val);
                        updateParam(param.id, 'normalRange', val);
                        handleResultInputBlur(param.id, val, 'SpecialReference');
                      }}
                      minHeight={70}
                      disabled={isDisabled}
                      autoActivate
                    />
                  </div>
                  <div className="flex items-center justify-end gap-1.5">
                    <button
                      type="button"
                      className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider bg-primary text-white rounded hover:bg-primary/90 transition-colors shadow-sm cursor-pointer"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        const finalVal = normalRangeEditRef.current;
                        updateParam(param.id, 'specialReference', finalVal);
                        updateParam(param.id, 'normalRange', finalVal);
                        handleResultInputBlur(param.id, finalVal, 'SpecialReference');
                        setIsEditingNormalRange(false);
                      }}
                    >
                      Done
                    </button>
                  </div>
                </div>
              );
            }

            return (
              <div className="flex items-start justify-between gap-2 group/range">
                <div className="flex-1 min-w-0">
                  {(() => {
                    if (!param.isDrug && param.specialReferenceFlag) {
                      return (
                        <div className={cn("text-slate-600 font-medium text-[13px] rich-text-html-fallback", isDisabled && "text-slate-800")} dangerouslySetInnerHTML={{ __html: param.specialReference || param.normalRange || '—' }} />
                      );
                    }

                    if (!param.isDrug && !param.isCulture && param.referenceLowerRange !== undefined && param.referenceUpperRange !== undefined && !param.specialReference && !param.normalRange) {
                      return (
                        <div className="flex items-center gap-2 flex-nowrap">
                          <Input
                            value={param.referenceLowerRange}
                            onChange={(e) => updateParam(param.id, 'referenceLowerRange', e.target.value)}
                            onBlur={(e) => handleResultInputBlur(param.id, e.target.value, 'Referencelower')}
                            disabled={isDisabled && tabValue !== 'new-tests'}
                            className={cn(
                              "h-9 text-sm text-center transition-all shadow-none rounded-md bg-white border-slate-200 hover:border-slate-300 focus:border-primary focus:ring-1 focus:ring-primary/20 flex-1 disabled:opacity-100",
                              (isDisabled && tabValue !== 'new-tests') && "bg-slate-200 border-transparent text-slate-800 cursor-not-allowed"
                            )}
                          />
                          <span className="text-slate-400 font-bold text-xs">-</span>
                          <Input
                            value={param.referenceUpperRange}
                            onChange={(e) => updateParam(param.id, 'referenceUpperRange', e.target.value)}
                            onBlur={(e) => handleResultInputBlur(param.id, e.target.value, 'ReferenceUpper')}
                            disabled={isDisabled && tabValue !== 'new-tests'}
                            className={cn(
                              "h-9 text-sm text-center transition-all shadow-none rounded-md bg-white border-slate-200 hover:border-slate-300 focus:border-primary focus:ring-1 focus:ring-primary/20 flex-1 disabled:opacity-100",
                              (isDisabled && tabValue !== 'new-tests') && "bg-slate-200 border-transparent text-slate-800 cursor-not-allowed"
                            )}
                          />
                        </div>
                      );
                    }

                    return (
                      <div
                        className={cn("text-slate-600 font-medium text-[13px] rich-text-html-fallback", isDisabled && "text-slate-800")}
                        dangerouslySetInnerHTML={{ __html: param.specialReference || param.normalRange || (param.referenceLowerRange && param.referenceUpperRange ? `${param.referenceLowerRange} - ${param.referenceUpperRange}` : '—') }}
                      />
                    );
                  })()}
                </div>
                {!isDisabled && (
                  <button
                    type="button"
                    onClick={() => {
                      normalRangeEditRef.current = param.specialReference || param.normalRange || (param.referenceLowerRange && param.referenceUpperRange ? `${param.referenceLowerRange} - ${param.referenceUpperRange}` : '');
                      setIsEditingNormalRange(true);
                    }}
                    title="Edit Normal Range"
                    className="p-1.5 rounded border border-slate-200 bg-white text-slate-500 hover:text-primary hover:border-primary transition-colors shadow-sm shrink-0 mt-0.5 cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            );
          })()}
        </td>
        <td className="px-6 py-5 align-top">
          <Input
            value={param.comments || ''}
            onChange={handleCommentsChange}
            onBlur={handleCommentsBlur}
            placeholder={(isDisabled && !(isDoctor && tabValue === 'approval-pending')) ? "" : "Add comment..."}
            readOnly={isDisabled && !(isDoctor && tabValue === 'approval-pending')}
            disabled={isDisabled && !(isDoctor && tabValue === 'approval-pending')}
            className={cn(
              "h-9 text-xs shadow-sm rounded-md transition-all disabled:opacity-100",
              (isDisabled && !(isDoctor && tabValue === 'approval-pending'))
                ? "bg-slate-100 border-transparent text-slate-800 cursor-not-allowed"
                : "bg-slate-50/50 border-slate-200 hover:border-slate-300 focus:border-primary focus:ring-1 focus:ring-primary/20 focus:bg-white"
            )}
          />
        </td>
        <td className="px-6 py-5 align-middle">
          {tabValue === 'new-tests' ? (
            param.isCulture && (
              <div className="flex justify-center">
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      className="inline-flex items-center justify-center w-8 h-8 rounded-full text-slate-400 hover:text-red-500 hover:bg-red-50 border border-transparent hover:border-red-100 transition-all active:scale-90 cursor-pointer"
                      onClick={() => {
                        if (isLastCulture) {
                          toast.error("Can't delete, at least a culture test is required");
                        } else {
                          setIsDeleteModalOpen(true);
                        }
                      }}
                    >
                      <Trash2 className="w-4 h-4" strokeWidth={2} />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent side="top" className="bg-slate-900 text-white border-none shadow-md px-3 py-1.5 text-[11px] font-semibold tracking-wide rounded-md">
                    Delete
                  </TooltipContent>
                </Tooltip>
              </div>
            )
          ) : (
            (() => {
              const s = (param.status || 'pending').toLowerCase();
              if (s.includes('approval pending') || s.includes('pending approval')) {
                return (
                  <div className="flex items-center gap-2 text-slate-500 font-medium text-[13px] py-1.5">
                    <span>Waiting for approval</span>
                  </div>
                );
              }
              if (s.includes('approved')) {
                return (
                  <div className="flex items-center gap-2 text-[#2463eb] font-bold text-[13px] py-1.5">
                    <CheckCircle2 className="w-4 h-4 fill-[#2463eb] text-white" />
                    <span>Approved</span>
                  </div>
                );
              }
              if (s.includes('dispatched')) {
                return (
                  <div className="flex items-center gap-2 text-[#2463eb] font-bold text-[13px] py-1.5">
                    <SendHorizontal className="w-4 h-4" />
                    <span>Dispatched</span>
                  </div>
                );
              }
              if (s.includes('rejected')) {
                return (
                  <div className="flex items-center gap-2 text-red-600 font-bold text-[13px] py-1.5">
                    <XCircle className="w-4 h-4" />
                    <span>Rejected</span>
                  </div>
                );
              }
              return <span className="text-slate-400 text-[11px] font-bold uppercase py-1.5 block">{s}</span>;
            })()
          )}
        </td>
      </tr>

      {param.isCulture && (
        <DeleteConfirmationModal
          isOpen={isDeleteModalOpen}
          onOpenChange={setIsDeleteModalOpen}
          onConfirm={handleDeleteConfirm}
          isLoading={isDeleting}
        />
      )}
    </>
  );
};

export default ParameterRow;
