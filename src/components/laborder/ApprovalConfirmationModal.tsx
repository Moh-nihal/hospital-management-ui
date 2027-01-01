import React, { useState } from 'react';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';

interface ApprovalConfirmationModalProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: (sendWhatsapp: boolean) => void;
  loading: boolean;
  impossibleCount?: number;
}

const ApprovalConfirmationModal: React.FC<ApprovalConfirmationModalProps> = ({
  isOpen,
  onOpenChange,
  onConfirm,
  loading,
  impossibleCount = 0,
}) => {
  const [sendWhatsapp, setSendWhatsapp] = useState(false);

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[800px] p-0 overflow-hidden border-none shadow-2xl rounded-2xl">
        <div className="bg-white p-8 pt-10 pb-12 relative">
          <div className="flex flex-col gap-6">
            <h2 className="text-[28px] font-bold text-[#1A1A1A]">Confirmation</h2>

            <p className="text-[19px] text-[#4F4F4F] leading-snug max-w-[700px]">
              You are about to finalize the patient's report. Please ensure all values and comments are accurate. Do you wish to proceed?
            </p>

            {impossibleCount > 0 && (
              <p className="text-[19px] text-red-500 font-bold leading-snug max-w-[700px]">
                There is {impossibleCount} humanly impossible value{impossibleCount > 1 ? 's' : ''}
              </p>
            )}

            <div className="flex items-center gap-3 mt-2">
              <Checkbox
                id="whatsapp-approval"
                checked={sendWhatsapp}
                onCheckedChange={(checked) => setSendWhatsapp(checked === true)}
                className="w-5 h-5 border-2 border-slate-300 data-[state=checked]:bg-primary data-[state=checked]:border-primary rounded-md"
              />
              <label
                htmlFor="whatsapp-approval"
                className="text-[17px] font-medium text-[#4F4F4F] cursor-pointer"
              >
                Send Whatsapp Approval
              </label>
            </div>

            <div className="flex gap-3 mt-6">
              <Button
                onClick={() => onConfirm(sendWhatsapp)}
                disabled={loading}
                className="bg-[#007AFF] hover:bg-[#007AFF]/90 text-white font-bold h-9 px-6 rounded-xl text-sm shadow-lg shadow-[#007AFF]/20 min-w-[140px]"
              >
                {loading ? 'Processing...' : 'Confirm Report'}
              </Button>
              <Button
                variant="outline"
                onClick={() => onOpenChange(false)}
                className="border-2 border-[#007AFF] text-[#007AFF] hover:bg-[#007AFF]/5 font-bold h-9 px-6 rounded-xl text-sm min-w-[120px]"
              >
                Review Again
              </Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default ApprovalConfirmationModal;
