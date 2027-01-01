import React, { useState, useEffect } from 'react';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Check, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { type LabWorklistParameter } from '@/lib/labWorklistWorkflow';

interface DispatchModalProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  approvedParams: LabWorklistParameter[];
  onDispatch: (selectedIds: string[]) => void;
  isDispatching: boolean;
}

const DispatchModal: React.FC<DispatchModalProps> = ({
  isOpen,
  onOpenChange,
  approvedParams,
  onDispatch,
  isDispatching,
}) => {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  // Group parameters by group name
  const groupedParamsData = React.useMemo(() => {
    const groups: Record<string, LabWorklistParameter[]> = {};
    approvedParams.forEach(p => {
      const gname = p.groupName || p.parameterName;
      if (!groups[gname]) groups[gname] = [];
      groups[gname].push(p);
    });
    return Object.entries(groups).map(([name, params]) => ({ name, params }));
  }, [approvedParams]);

  useEffect(() => {
    if (isOpen) {
      // Default to all checked
      setSelectedIds(approvedParams.map(p => p.id));
    }
  }, [isOpen, approvedParams]);

  const toggleGroupSelection = (paramIds: string[]) => {
    const isAllGroupSelected = paramIds.every(id => selectedIds.includes(id));
    if (isAllGroupSelected) {
      // Unselect all in group
      setSelectedIds(prev => prev.filter(id => !paramIds.includes(id)));
    } else {
      // Select all in group
      setSelectedIds(prev => {
        const newIds = [...prev];
        paramIds.forEach(id => {
          if (!newIds.includes(id)) newIds.push(id);
        });
        return newIds;
      });
    }
  };

  const handleDispatch = () => {
    onDispatch(selectedIds);
  };

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[750px] p-0 overflow-hidden border-none shadow-2xl rounded-xl">
        <div className="bg-white flex flex-col min-h-[300px]">
          {/* Header */}
          <div className="flex items-center justify-center px-8 py-4 border-b border-slate-100 relative">
            <div className="text-slate-400 font-medium text-sm">Ready to Dispatch</div>
          </div>

          {/* List */}
          <div className="flex-1 overflow-auto max-h-[400px]">
            <div className="divide-y divide-slate-100">
              {groupedParamsData.map((group) => {
                const groupParamIds = group.params.map(p => p.id);
                const isGroupSelected = groupParamIds.some(id => selectedIds.includes(id));
                const isAllGroupSelected = groupParamIds.every(id => selectedIds.includes(id));

                return (
                  <div 
                    key={group.name} 
                    className="flex items-center gap-4 px-8 py-5 hover:bg-slate-50/50 transition-colors cursor-pointer group"
                    onClick={() => toggleGroupSelection(groupParamIds)}
                  >
                    <div className={cn(
                      "w-5 h-5 rounded-[4px] border flex items-center justify-center transition-all",
                      isAllGroupSelected
                        ? "bg-primary border-primary" 
                        : isGroupSelected
                        ? "bg-primary/20 border-primary"
                        : "border-slate-300 bg-white group-hover:border-primary/50"
                    )}>
                      {isAllGroupSelected && <Check className="w-3.5 h-3.5 text-white" strokeWidth={3} />}
                      {!isAllGroupSelected && isGroupSelected && <div className="w-2.5 h-0.5 bg-primary rounded-full" />}
                    </div>
                    <div className="text-[15px] font-bold text-slate-800">
                      {group.name}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Footer */}
          <div className="px-8 py-8 flex justify-center">
            <Button
              onClick={handleDispatch}
              disabled={isDispatching || selectedIds.length === 0}
              className="bg-[#2463eb] hover:bg-[#2463eb]/90 text-white font-bold h-9 px-8 rounded-lg text-[12px] shadow-lg shadow-[#2463eb]/20 transition-all uppercase tracking-widest"
            >
              {isDispatching ? 'Dispatching...' : 'Dispatch'}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default DispatchModal;
