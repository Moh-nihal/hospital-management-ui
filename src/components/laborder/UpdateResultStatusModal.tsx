import React, { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Label } from "@/components/ui/label";
import { X } from "lucide-react";

interface UpdateResultStatusModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentStatus: string;
  onUpdate: (newStatus: string) => void;
  isLoading?: boolean;
}

const UpdateResultStatusModal: React.FC<UpdateResultStatusModalProps> = ({
  isOpen,
  onClose,
  currentStatus,
  onUpdate,
  isLoading,
}) => {
  const [selectedStatus, setSelectedStatus] = useState(currentStatus || 'Normal');

  const handleSubmit = () => {
    onUpdate(selectedStatus);
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-[400px] p-0 overflow-hidden border-none shadow-2xl rounded-xl bg-white">
        <DialogHeader className="px-6 py-4 border-b border-transparent bg-white items-center">
          <DialogTitle className="text-[18px] font-semibold text-[#4F4F4F]">Update Result Status</DialogTitle>
        </DialogHeader>

        <div className="px-8 py-8 bg-white flex flex-col items-center">
          <div className="flex flex-col gap-5 items-center">
            {/* <Label className="text-[13px] font-bold text-[#4F4F4F] mb-0.5">Result Status</Label> */}
            <RadioGroup
              value={selectedStatus}
              onValueChange={setSelectedStatus}
              className="flex items-center gap-8 justify-center"
            >
              <div className="flex items-center space-x-2.5">
                <RadioGroupItem value="Normal" id="status-normal" className="w-5 h-5 border-[#4F39F4] text-[#4F39F4]" />
                <Label htmlFor="status-normal" className="text-[15px] font-medium text-[#4F4F4F] cursor-pointer">Normal</Label>
              </div>
              <div className="flex items-center space-x-2.5">
                <RadioGroupItem value="Low" id="status-low" className="w-5 h-5 border-[#4F39F4] text-[#4F39F4]" />
                <Label htmlFor="status-low" className="text-[15px] font-medium text-[#4F4F4F] cursor-pointer">Low</Label>
              </div>
              <div className="flex items-center space-x-2.5">
                <RadioGroupItem value="High" id="status-high" className="w-5 h-5 border-[#4F39F4] text-[#4F39F4]" />
                <Label htmlFor="status-high" className="text-[15px] font-medium text-[#4F4F4F] cursor-pointer">High</Label>
              </div>
            </RadioGroup>
          </div>
        </div>

        <div className="px-6 py-4 bg-white border-t border-transparent flex items-center justify-center gap-3">
          <Button
            variant="outline"
            onClick={onClose}
            className="px-5 py-2 h-8 text-[#4F39F4] border-[#4F39F4] hover:bg-[#4F39F4]/5 font-bold rounded-lg transition-all text-[11px] border-[1.5px]"
          >
            Cancel
          </Button>
          <Button
            onClick={handleSubmit}
            disabled={isLoading}
            className="px-5 py-2 h-8 bg-primary font-semibold hover:bg-primary/90 text-white font-bold rounded-lg shadow-lg shadow-maroon/20 transition-all disabled:opacity-50 text-[11px]"
          >
            {isLoading ? 'Updating...' : 'Update'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default UpdateResultStatusModal;
