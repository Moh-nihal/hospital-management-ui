import React from 'react';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';

interface DeleteConfirmationModalProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
  isLoading?: boolean;
  title?: string;
}

const DeleteConfirmationModal: React.FC<DeleteConfirmationModalProps> = ({
  isOpen,
  onOpenChange,
  onConfirm,
  isLoading = false,
  title = "Are you sure you would like to delete this Item?",
}) => {
  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[550px] p-0 overflow-hidden border-none shadow-xl rounded-xl bg-white">
        <div className="px-10 py-10 flex flex-col gap-10">
          {/* Content Area */}
          <div className="flex flex-col gap-2 mt-3 w-full">
            <h2 
              className="text-[16px] font-medium text-slate-800 leading-relaxed tracking-wide break-all"
              title={title}
            >
              {title}
            </h2>
          </div>

          {/* Footer Buttons */}
          <div className="flex justify-end items-center gap-3.5 mt-1">
            <Button
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={isLoading}
              className="h-7 px-4 font-medium rounded-[6px] border border-[#2463eb] text-[#2463eb] bg-white hover:bg-[#2463eb]/5 transition-all min-w-[72px] text-[13px] shadow-none shadow-transparent"
            >
              No
            </Button>
            <Button
              onClick={() => {
                onConfirm();
              }}
              disabled={isLoading}
              className="h-7 px-4  font-medium rounded-[6px] bg-[#2463eb] hover:bg-[#2463eb]/95 text-white transition-all min-w-[72px] text-[13px] shadow-none shadow-transparent"
            >
              {isLoading ? 'Deleting...' : 'Yes'}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default DeleteConfirmationModal;
