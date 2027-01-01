import { useState, useRef, useEffect, FC } from 'react';
import { Check, Info, CheckCircle2, XCircle, SendHorizontal, Trash2, AlertCircle } from 'lucide-react';
import { cn } from '@/lib/utils';
import { type LabWorklistParameter, updateResultStatus, deleteCulture } from '@/lib/labWorklistWorkflow';
import UpdateResultStatusModal from './UpdateResultStatusModal';
import DeleteConfirmationModal from './DeleteConfirmationModal';
import { toast } from 'sonner';
import { useQueryClient } from '@tanstack/react-query';
import { Tooltip, TooltipTrigger, TooltipContent } from '@/components/ui/tooltip';
import { RichTextEditor } from '@/components/editor/RichTextEditor';

interface HistopathologyParameterRowProps {
  param: LabWorklistParameter;
  isDisabled: boolean;
  isInteractive: boolean;
  updateParam: (id: string, field: string, value: string) => void;
  handleResultInputBlur: (paramId: string, value: string, type: string) => void;
  workOrderGdid: string;
  isDoctor?: boolean;
  tabValue?: string;
  onRefresh?: () => void;
}

const HistopathologyParameterRow: FC<HistopathologyParameterRowProps> = ({
  param,
  isDisabled,
  isInteractive,
  updateParam,
  handleResultInputBlur,
  workOrderGdid,
  isDoctor,
  tabValue,
  onRefresh,
}) => {
  const queryClient = useQueryClient();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const debounceTimerRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, []);

  const handleDeleteConfirm = async () => {
    setIsDeleting(true);
    try {
      const targetGdid = param.worklistitem_GDID || param.id;
      const { error } = await deleteCulture(targetGdid);

      if (error) {
        toast.error(error);
      } else {
        toast.success('Item deleted successfully');
        onRefresh?.();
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
        queryClient.invalidateQueries({ queryKey: ['labWorklistDetails', workOrderGdid] });
        setIsModalOpen(false);
      }
    } catch (err: any) {
      toast.error(err.message || "Failed to update status");
    } finally {
      setIsUpdating(false);
    }
  };

  return (
    <>
      <tr key={param.id} className="hover:bg-slate-50/80 transition-colors border-b border-slate-100">
        <td colSpan={7} className="px-8 py-5 align-top">
          <div className="flex flex-col xl:flex-row gap-6 w-full">
            {/* Left side: Checkbox + Parameter Name (approx 30% width on large screens) */}
            <div className="flex items-start gap-4 xl:w-[30%] shrink-0 ml-8">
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
                <div className="flex items-start gap-2">
                  <span className="font-bold text-[13px] text-slate-900 leading-tight hover:text-primary transition-colors">
                    {param.parameterName}
                  </span>
                  {param.humanlyPossibleFlag === false && (
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <div className="text-red-500 hover:text-red-600 transition-colors cursor-pointer shrink-0 mt-[-2px]">
                          <AlertCircle className="w-4 h-4" />
                        </div>
                      </TooltipTrigger>
                      <TooltipContent side="top" className="bg-red-600 text-white border-none shadow-md px-3 py-1.5 text-[11px] font-semibold tracking-wide rounded-md">
                        This result is not humanly possible
                      </TooltipContent>
                    </Tooltip>
                  )}
                </div>
                {param.methodology && (
                  <span className="text-[10px] text-muted-foreground font-black tracking-widest uppercase mt-0.5">
                    {param.methodology}
                  </span>
                )}
                
                {/* Status Badges for non-new-tests tabs */}
                {tabValue !== 'new-tests' && (
                  <div className="mt-2">
                    {(() => {
                      const s = (param.status || 'pending').toLowerCase();
                      if (s.includes('approval pending') || s.includes('pending approval')) {
                        return (
                          <div className="flex items-center gap-1.5 text-slate-500 font-medium text-xs">
                            <span>Waiting for approval</span>
                          </div>
                        );
                      }
                      if (s.includes('approved')) {
                        return (
                          <div className="flex items-center gap-1.5 text-[#2463eb] font-bold text-xs">
                            <CheckCircle2 className="w-3.5 h-3.5 fill-[#2463eb] text-white" />
                            <span>Approved</span>
                          </div>
                        );
                      }
                      if (s.includes('dispatched')) {
                        return (
                          <div className="flex items-center gap-1.5 text-[#2463eb] font-bold text-xs">
                            <SendHorizontal className="w-3.5 h-3.5" />
                            <span>Dispatched</span>
                          </div>
                        );
                      }
                      if (s.includes('rejected')) {
                        return (
                          <div className="flex items-center gap-1.5 text-red-600 font-bold text-xs">
                            <XCircle className="w-3.5 h-3.5" />
                            <span>Rejected</span>
                          </div>
                        );
                      }
                      return <span className="text-slate-400 text-[10px] font-bold uppercase">{s}</span>;
                    })()}
                  </div>
                )}
                
                {/* Delete button for culture (unlikely for histopath, but kept for completeness) */}
                {tabValue === 'new-tests' && param.isCulture && (
                  <button
                    type="button"
                    className="inline-flex items-center justify-center w-8 h-8 rounded-full text-slate-400 hover:text-red-500 hover:bg-red-50 border border-transparent hover:border-red-100 transition-all active:scale-90 cursor-pointer mt-2"
                    onClick={(e) => {
                      e.stopPropagation();
                      setIsDeleteModalOpen(true);
                    }}
                  >
                    <Trash2 className="w-4 h-4" strokeWidth={2} />
                  </button>
                )}
              </div>
            </div>

            {/* Right side: Result Text Editor (approx 70% width) */}
            <div className="flex-1 min-w-0 flex flex-col gap-2">

              <div className="rounded-md border border-slate-200/60 shadow-sm bg-white overflow-hidden">
                <RichTextEditor
                  placeholder={isDisabled ? "" : "Enter result..."}
                  value={param.resultValue || ''}
                  onChange={(val) => updateParam(param.id, 'resultValue', val)}
                  onBlur={(val) => handleResultInputBlur(param.id, val, 'Result')}
                  className="border-0 shadow-none text-[13px]"
                  minHeight={80}
                  disabled={isDisabled}
                />
              </div>
              
              {/* Change Flag Button */}
              {isInteractive && param.resultValue && (
                <button
                  className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest text-slate-500 hover:text-primary transition-colors w-fit group disabled:opacity-50 disabled:cursor-not-allowed mt-1"
                  disabled={isDisabled}
                  onClick={() => setIsModalOpen(true)}
                >
                  <Info className="w-3 h-3 group-hover:scale-110 transition-transform" />
                  Change Flag
                </button>
              )}
            </div>
          </div>

          <UpdateResultStatusModal
            isOpen={isModalOpen}
            onClose={() => setIsModalOpen(false)}
            currentStatus={param.resultStatus}
            onUpdate={handleUpdateStatus}
            isLoading={isUpdating}
          />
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

export default HistopathologyParameterRow;
