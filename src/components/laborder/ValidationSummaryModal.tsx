import React from 'react';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { X, AlertCircle } from 'lucide-react';

interface ValidationSummaryModalProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  htmlError: string | null;
}

const ValidationSummaryModal: React.FC<ValidationSummaryModalProps> = ({
  isOpen,
  onOpenChange,
  htmlError,
}) => {
  if (!htmlError) return null;

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[850px] p-0 overflow-hidden border-none shadow-2xl rounded-2xl bg-white">
        <div className="p-8 pt-10 pb-8 relative">
          {/* Close Button handled by DialogContent default, but we can customize if needed */}
          
          <div className="flex flex-col gap-6">
            <h2 className="text-[24px] font-bold text-[#1A1A1A]">Validation Summary</h2>
            
            {/* Blue Alert Box */}
            <div className="bg-[#EFF6FF] border border-[#DBEAFE] rounded-xl p-5 flex gap-4">
              <div className="shrink-0 mt-0.5">
                <AlertCircle className="h-5 w-5 text-[#1E40AF]" />
              </div>
              <p className="text-[14px] text-[#1E40AF] leading-relaxed font-medium">
                The 'Send for Approval' action failed. Please ensure all test results are entered, then 'Save and Calculate' the test results before sending them for approval.
              </p>
            </div>

            <div className="mt-2">
              <h3 className="text-[16px] font-bold text-[#1A1A1A] mb-4">Tests with Issue:</h3>
              
              <div className="space-y-4 max-h-[400px] overflow-auto pr-2 custom-scrollbar">
                <ul 
                  className="list-none p-0 m-0 space-y-4 validation-error-list"
                  dangerouslySetInnerHTML={{ __html: htmlError }}
                />
              </div>
            </div>

            <div className="flex justify-end mt-4">
              <Button
                onClick={() => onOpenChange(false)}
                className="bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold h-[44px] px-8 rounded-xl text-[14px] transition-colors"
              >
                Close
              </Button>
            </div>
          </div>
        </div>

        <style dangerouslySetInnerHTML={{
          __html: `
          .validation-error-list li {
            display: flex;
            align-items: flex-start;
            gap: 12px;
            font-size: 14px;
            color: #4B5563;
          }
          .validation-error-list .ds-tag {
            display: inline-flex;
            align-items: center;
            padding: 2px 12px;
            border-radius: 9999px;
            font-size: 11px;
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: 0.05em;
            white-space: nowrap;
          }
          .validation-error-list .ds-tag-warning.ds-tag-outline {
            border: 1px solid #F59E0B;
            color: #F59E0B;
            background: #FFFBEB;
          }
          .validation-error-list .problem-text {
            flex: 1;
            line-height: 1.5;
          }
          .validation-error-list .weight-bold {
            font-weight: 700;
            color: #1A1A1A;
          }
          .custom-scrollbar::-webkit-scrollbar {
            width: 6px;
          }
          .custom-scrollbar::-webkit-scrollbar-track {
            background: transparent;
          }
          .custom-scrollbar::-webkit-scrollbar-thumb {
            background: #E5E7EB;
            border-radius: 10px;
          }
          .custom-scrollbar::-webkit-scrollbar-thumb:hover {
            background: #D1D5DB;
          }
        ` }} />
      </DialogContent>
    </Dialog>
  );
};

export default ValidationSummaryModal;
