import { useEffect, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import {
  saveWorkOrder,
  mapAssignedTestsToSelectedTests,
  type SaveWorkOrderAssignedTest,
  type SaveWorkOrderBody
} from '@/lib/workOrderWorkflow';

function sanitizeDecimalInput(raw: string): string {
  const cleaned = raw.replace(/[^0-9.]/g, '');
  const parts = cleaned.split('.');
  if (parts.length <= 1) return cleaned;
  return `${parts[0]}.${parts.slice(1).join('').slice(0, 2)}`;
}

type SpecialDiscountDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  totalAmount: number;
  dealId?: string | null;
  patientDetails?: any;
  onSaved?: () => void;
};

const SpecialDiscountDialog = ({ open, onOpenChange, totalAmount, dealId, patientDetails, onSaved }: SpecialDiscountDialogProps) => {
  const [discountAmount, setDiscountAmount] = useState('0');
  const [discountPercent, setDiscountPercent] = useState('0');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setDiscountAmount('0');
    setDiscountPercent('0');
    setSaving(false);
  }, [open]);

  const handleAmountChange = (val: string) => {
    let sanitized = sanitizeDecimalInput(val);
    let amt = parseFloat(sanitized) || 0;
    
    if (amt > totalAmount) {
      amt = totalAmount;
      sanitized = totalAmount.toFixed(2);
    }
    
    setDiscountAmount(sanitized);
    
    if (totalAmount > 0) {
      const pct = (amt / totalAmount) * 100;
      setDiscountPercent(pct.toFixed(2));
    } else {
      setDiscountPercent('0');
    }
  };

  const handlePercentChange = (val: string) => {
    let sanitized = sanitizeDecimalInput(val);
    let pct = parseFloat(sanitized) || 0;
    
    if (pct > 100) {
      pct = 100;
      sanitized = '100';
    }
    
    setDiscountPercent(sanitized);
    
    const amt = (totalAmount * (pct / 100)).toFixed(2);
    setDiscountAmount(amt);
  };

  const handleSave = async () => {
    const amt = parseFloat(discountAmount) || 0;
    if (amt <= 0) {
      toast.error('Please enter a valid discount amount');
      return;
    }
    const did = dealId?.trim();
    if (!did) {
      toast.error('Missing deal ID');
      return;
    }
    
    setSaving(true);
    try {
      const discountItem: SaveWorkOrderAssignedTest = {
        type: 'discount',
        id: 'DISC-001',
        code: 'DISC-001',
        name: 'Special Discount',
        quantity: 1,
        price: -amt,
        itemId: null,
        category: 'Discount',
        itemType: 'Discount',
        IsDiscount: 'true',
      };
      
      const header = {
        patientId: String(patientDetails?.Patient_GDID || patientDetails?.UHID || ''),
        dealId: did,
        title: String(patientDetails?.Title || ''),
        patientName: String(patientDetails?.PatientName || patientDetails?.Name || ''),
        patientSurname: String(patientDetails?.PatientSurname || patientDetails?.Surname || ''),
        age: String(patientDetails?.Age || ''),
        gender: String(patientDetails?.Gender || ''),
        appointmentSummary: String(patientDetails?.AppointmentSummary || patientDetails?.PatientSummary || ''),
        orderDatetime: '', 
        status: 'Pending',
      };
      
      const selectedTests = mapAssignedTestsToSelectedTests([discountItem], header);
      
      const body: SaveWorkOrderBody = {
        ...header,
        price: String(-amt),
        assignedTests: [discountItem],
        selectedTests,
        IsDiscount: 'true',
      };

      const res = await saveWorkOrder(did, body);
      if (res.error) {
        toast.error(res.error);
        return;
      }
      
      toast.success('Special discount applied');
      onOpenChange(false);
      onSaved?.();
    } catch (e) {
      console.error('Special discount save error:', e);
      toast.error(e instanceof Error ? e.message : 'Failed to apply special discount');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[500px] gap-0 p-0 sm:rounded-xl overflow-hidden">
        <DialogHeader className="border-b border-border px-6 py-4 pr-12 text-left space-y-0 bg-slate-50/50">
          <DialogTitle className="text-lg font-bold text-slate-900">Special Discount</DialogTitle>
        </DialogHeader>

        <div className="px-6 py-6 space-y-5">
          <div className="grid grid-cols-2 gap-4 items-end">
            <div className="space-y-1.5">
              <Label htmlFor="disc-amt" className="text-sm font-medium text-slate-800">
                Discount Amount (₹)
              </Label>
              <input
                id="disc-amt"
                type="text"
                inputMode="decimal"
                autoComplete="off"
                value={discountAmount}
                onChange={(e) => handleAmountChange(e.target.value)}
                className="flex h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm outline-none ring-offset-background focus-visible:ring-2 focus-visible:ring-primary/20"
                placeholder="0.00"
              />
            </div>
            
            <div className="space-y-1.5">
              <Label htmlFor="disc-pct" className="text-sm font-medium text-slate-800">
                Discount Percentage (%)
              </Label>
              <input
                id="disc-pct"
                type="text"
                inputMode="decimal"
                autoComplete="off"
                value={discountPercent}
                onChange={(e) => handlePercentChange(e.target.value)}
                className="flex h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm outline-none ring-offset-background focus-visible:ring-2 focus-visible:ring-primary/20"
                placeholder="0.00"
              />
            </div>
          </div>
          
          <div className="rounded-lg bg-slate-50 p-3 flex justify-between items-center text-sm border border-slate-100">
            <span className="font-medium text-slate-500">Applies to Unpaid Amount:</span>
            <span className="font-semibold text-slate-900 tabular-nums">₹ {totalAmount.toFixed(2)}</span>
          </div>
        </div>

        <DialogFooter className="border-t border-border px-6 py-4 gap-2 sm:gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={() => onOpenChange(false)}
            className={cn(
              'inline-flex h-10 items-center justify-center rounded-lg border border-slate-200 bg-white px-5 text-sm font-semibold text-slate-700 shadow-sm',
              'transition-colors hover:bg-slate-50 disabled:opacity-50',
            )}
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={saving || (parseFloat(discountAmount) === 0 && parseFloat(discountPercent) === 0)}
            onClick={handleSave}
            className={cn(
              'inline-flex h-10 items-center justify-center rounded-lg border border-primary bg-primary px-5 text-sm font-semibold text-primary-foreground shadow-sm',
              'transition-opacity hover:opacity-95 disabled:opacity-50',
            )}
          >
            {saving ? 'Applying...' : 'Apply Discount'}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default SpecialDiscountDialog;
