import { useEffect, useMemo, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import { postToWorkflow } from '@/lib/api';
import { toast } from 'sonner';

const ADVANCE_PAYMENT_WORKFLOW = 'wf-appointmentsummarydetails';

function moneyString(n: number): string {
  const v = Number.isFinite(n) ? n : 0;
  return v.toFixed(2);
}

function parseAmount(s: string): number {
  const n = parseFloat(String(s).replace(/,/g, ''));
  return Number.isFinite(n) ? n : 0;
}

function sanitizeDecimalInput(raw: string): string {
  const cleaned = raw.replace(/[^0-9.]/g, '');
  const parts = cleaned.split('.');
  if (parts.length <= 1) return cleaned;
  return `${parts[0]}.${parts.slice(1).join('').slice(0, 2)}`;
}

type AdvancePaymentDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  dealId: string | undefined;
  onSaved?: () => void;
};

const AdvancePaymentDialog = ({ open, onOpenChange, dealId, onSaved }: AdvancePaymentDialogProps) => {
  const [byCash, setByCash] = useState('0');
  const [byCard, setByCard] = useState('0');
  const [byUpi, setByUpi] = useState('0');
  const [byBankNeft, setByBankNeft] = useState('0');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setByCash('0');
    setByCard('0');
    setByUpi('0');
    setByBankNeft('0');
    setNotes('');
    setSaving(false);
  }, [open]);

  const totalAdvance = useMemo(() => {
    const sum =
      parseAmount(byCash) +
      parseAmount(byCard) +
      parseAmount(byUpi) +
      parseAmount(byBankNeft);
    return sum.toFixed(2);
  }, [byCash, byCard, byUpi, byBankNeft]);

  const handleSave = async () => {
    if (!dealId?.trim()) return;
    setSaving(true);
    try {
      const cash = parseAmount(byCash);
      const credit = parseAmount(byCard);
      const upi = parseAmount(byUpi);
      const bank = parseAmount(byBankNeft);
      const advance = parseFloat(totalAdvance);

      const { error } = await postToWorkflow(ADVANCE_PAYMENT_WORKFLOW, {
        action: 'addAdvancePayment',
        vizmode: 'add',
        dna_filter_val: dealId.trim(),
        Notes: notes.trim(),
        CashPaid: moneyString(cash),
        UPIPaid: moneyString(upi),
        CreditPaid: moneyString(credit),
        BankPaid: moneyString(bank),
        AdvanceAmount: moneyString(advance),
      });
      if (error) {
        console.error('Advance payment save failed:', error);
        toast.error(typeof error === 'string' ? error : 'Failed to save advance payment');
        return;
      }
      toast.success('Advance payment saved');
      onOpenChange(false);
      onSaved?.();
    } catch (e) {
      console.error('Advance payment save error:', e);
      toast.error(e instanceof Error ? e.message : 'Failed to save advance payment');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md gap-0 p-0 sm:rounded-xl overflow-hidden">
        <DialogHeader className="border-b border-border px-6 py-4 pr-12 text-left space-y-0">
          <DialogTitle className="text-lg font-bold text-slate-900">Advance Payment</DialogTitle>
        </DialogHeader>

        <div className="px-6 py-5 space-y-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="adv-cash" className="text-sm font-medium text-slate-800">
                By Cash
              </Label>
              <input
                id="adv-cash"
                type="text"
                inputMode="decimal"
                autoComplete="off"
                value={byCash}
                onChange={(e) => setByCash(sanitizeDecimalInput(e.target.value))}
                className="flex h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm outline-none ring-offset-background focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="adv-card" className="text-sm font-medium text-slate-800">
                By Card
              </Label>
              <input
                id="adv-card"
                type="text"
                inputMode="decimal"
                autoComplete="off"
                value={byCard}
                onChange={(e) => setByCard(sanitizeDecimalInput(e.target.value))}
                className="flex h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm outline-none ring-offset-background focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="adv-upi" className="text-sm font-medium text-slate-800">
                By UPI
              </Label>
              <input
                id="adv-upi"
                type="text"
                inputMode="decimal"
                autoComplete="off"
                value={byUpi}
                onChange={(e) => setByUpi(sanitizeDecimalInput(e.target.value))}
                className="flex h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm outline-none ring-offset-background focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="adv-neft" className="text-sm font-medium text-slate-800">
                By Bank NEFT
              </Label>
              <input
                id="adv-neft"
                type="text"
                inputMode="decimal"
                autoComplete="off"
                value={byBankNeft}
                onChange={(e) => setByBankNeft(sanitizeDecimalInput(e.target.value))}
                className="flex h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm outline-none ring-offset-background focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="adv-total" className="text-sm font-medium text-slate-800">
              Total Advance Amount
            </Label>
            <input
              id="adv-total"
              readOnly
              tabIndex={-1}
              value={totalAdvance}
              className="flex h-10 w-full rounded-md border border-slate-200 bg-slate-100 px-3 text-sm text-slate-900"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="adv-notes" className="text-sm font-medium text-slate-800">
              Notes
            </Label>
            <input
              id="adv-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder=""
              className="flex h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm outline-none ring-offset-background focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>
        </div>

        <DialogFooter className="border-t border-border px-6 py-4 gap-2 sm:gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={() => onOpenChange(false)}
            className={cn(
              'inline-flex h-10 items-center justify-center rounded-lg border border-primary bg-background px-5 text-sm font-semibold text-primary shadow-sm',
              'transition-colors hover:bg-primary/5 disabled:opacity-50',
            )}
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={saving || !dealId?.trim()}
            onClick={handleSave}
            className={cn(
              'inline-flex h-10 items-center justify-center rounded-lg border border-primary bg-primary px-5 text-sm font-semibold text-primary-foreground shadow-sm',
              'transition-opacity hover:opacity-95 disabled:opacity-50',
            )}
          >
            {saving ? 'Saving…' : 'Save'}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default AdvancePaymentDialog;
