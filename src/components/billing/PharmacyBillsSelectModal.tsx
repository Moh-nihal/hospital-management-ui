import { useEffect, useMemo, useState } from 'react';
import { Calendar, ArrowRight, ChevronDown, ChevronUp } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Checkbox } from '@/components/ui/checkbox';
import { cn } from '@/lib/utils';

export type PharmacyBillRow = {
  Payment_GDID: number;
  ReferenceID?: string;
  ReferenceType?: string;
  referenceID?: string;
  referenceType?: string;
  CreatedOn?: string;
  PaymentStatus?: string;
  SubTotal?: number | string;
  RemainingBalance?: number | string;
  AmountPaid?: number | string;
};

function readBillField(b: PharmacyBillRow, keys: string[]): string {
  const raw = b as Record<string, unknown>;
  for (const k of keys) {
    const v = raw[k];
    if (v != null && String(v).trim() !== '') return String(v).trim();
  }
  return '';
}

function getReferenceType(b: PharmacyBillRow): string {
  return readBillField(b, ['ReferenceType', 'referenceType', 'Reference_Type']);
}

function getReferenceId(b: PharmacyBillRow): string {
  return readBillField(b, ['ReferenceID', 'referenceID', 'Reference_Id']);
}

function resolveBillLabel(b: PharmacyBillRow): string {
  const refType = getReferenceType(b).trim();
  const lowerRef = refType.toLowerCase();
  const isWorkOrderType =
    lowerRef === 'workorder' ||
    lowerRef === 'work order' ||
    lowerRef === 'laboratory' ||
    lowerRef === 'lab';
  if (!isWorkOrderType) return refType;

  const labelFromEntries = (entries: any[]): string | null => {
    if (entries.length === 0) return null;
    const itemTypes = entries.map((e: any) => String(e.ItemType ?? '').trim().toLowerCase());
    const hasLabTest = itemTypes.some((t) => t === 'lab test');
    const hasOther = itemTypes.some((t) => t !== 'lab test');
    if (hasLabTest && hasOther) return 'Work Order & Lab Order';
    if (hasLabTest) return 'Lab Order';
    return 'Work Order';
  };

  let resolvedLabel: string | null = null;

  // Strategy 1: Use _billNameEntries merged onto the bill row
  const embedded = (b as any)._billNameEntries;
  if (Array.isArray(embedded) && embedded.length > 0) {
    resolvedLabel = labelFromEntries(embedded);
  }

  // Strategy 2: Check the bill row's own BillName field
  if (!resolvedLabel) {
    const billNameRaw = (b as any).BillName ?? (b as any).billName;
    if (typeof billNameRaw === 'string' && billNameRaw.trim()) {
      try {
        const parsed = JSON.parse(billNameRaw);
        const entries = Array.isArray(parsed) ? parsed : [];
        if (entries.length > 0) {
          resolvedLabel = labelFromEntries(entries);
        }
      } catch { /* ignore */ }
    }
  }

  return resolvedLabel || 'Work Order';
}

function BillReferenceCell({ bill }: { bill: PharmacyBillRow }) {
  const refType = getReferenceType(bill);
  const refId = getReferenceId(bill);
  const resolvedLabel = resolveBillLabel(bill) || refType;

  return (
    <div className="min-w-0 text-sm whitespace-nowrap">
      <div className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground sm:hidden">
        Reference
      </div>
      <div>
        <span className="font-bold text-foreground">{resolvedLabel || '—'}</span>
        {refId ? (
          <span className="text-slate-500 ml-1">
            ({refId})
          </span>
        ) : null}
      </div>
    </div>
  );
}

function isPaidLikeStatus(status: string): boolean {
  const s = (status || '').toLowerCase();
  return s.includes('paid') && !s.includes('not') && !s.includes('unpaid') && !s.includes('partial');
}

const formatAmount = (n: number | string | undefined) => {
  const v = Number(n);
  if (Number.isNaN(v) || v === 0) return '—';
  return v.toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
};

function getHeaderLabel(type: string): string {
  const t = type.toLowerCase();
  if (
    t === 'lab order' ||
    t === 'work order & lab order' ||
    t === 'work order' ||
    t.includes('laboratory') ||
    t.includes('workorder') ||
    t.includes('work order') ||
    t.includes('lab')
  ) {
    return 'Work Order';
  }
  // Check "Sales Return" BEFORE "Pharmacy" — "sales return" contains "sale" which would match pharmacy otherwise
  if (t.includes('sales return') || t.includes('salesreturn') || t.includes('return')) {
    return 'Sales Return';
  }
  if (t.includes('pharmacy') || t.includes('retail') || t.includes('saleid') || t.includes('sale')) {
    return 'Pharmacy';
  }
  return type; // fallback
}

const CATEGORY_ORDER = ['Work Order', 'Pharmacy', 'Sales Return'];

const BillRow = ({ bill, selected, toggleId, mode }: { bill: PharmacyBillRow, selected: Set<string>, toggleId: (id: string) => void, mode: BillSelectionModalMode }) => {
  const id = String(bill.Payment_GDID);
  const paid = isPaidLikeStatus(bill.PaymentStatus);
  const gridClass = mode === 'consolidate'
    ? "grid-cols-[auto_minmax(0,0.8fr)_minmax(260px,1.8fr)_minmax(0,1.2fr)_minmax(0,1fr)]"
    : "grid-cols-[auto_minmax(0,1fr)_minmax(0,1.4fr)_minmax(0,1.4fr)_minmax(0,1fr)]";

  return (
    <div className={cn("grid items-center gap-4 rounded-xl border border-slate-200/90 bg-white px-5 py-3 shadow-sm", gridClass)}>
      {/* Checkbox */}
      <div className="flex">
        <Checkbox
          checked={selected.has(id)}
          onCheckedChange={() => toggleId(id)}
          aria-label={`Select bill ${id}`}
        />
      </div>
      {/* Bill No */}
      <div className="min-w-0 text-sm">
        <span className="font-bold text-foreground">Bill No: </span>
        <span className="font-semibold text-slate-800">{bill.Payment_GDID}</span>
      </div>
      {/* Reference */}
      <BillReferenceCell bill={bill} />
      {/* Date */}
      <div className="flex min-w-0 items-center gap-1.5 text-sm text-slate-600">
        <Calendar className="h-3.5 w-3.5 shrink-0 text-slate-400" />
        <span className="truncate">{bill.CreatedOn || '—'}</span>
      </div>
      {/* Status */}
      <div
        className={cn(
          'flex items-center gap-1.5 text-sm font-medium',
          paid ? 'text-emerald-600' : 'text-amber-700',
        )}
      >
        <ArrowRight className="h-3.5 w-3.5 shrink-0" />
        <span className="truncate">{bill.PaymentStatus || '—'}</span>
      </div>
    </div>
  );
};

const DropdownSection = ({
  title,
  bills,
  selected,
  toggleId,
  mode,
  allTypeSelected,
  someTypeSelected,
  toggleType,
  typeBillIds
}: {
  title: string;
  bills: PharmacyBillRow[];
  selected: Set<string>;
  toggleId: (id: string) => void;
  mode: BillSelectionModalMode;
  allTypeSelected: boolean;
  someTypeSelected: boolean;
  toggleType: (checked: boolean) => void;
  typeBillIds: string[];
}) => {
  const [isOpen, setIsOpen] = useState(true);

  const selectedCount = typeBillIds.filter((id) => selected.has(id)).length;
  const totalCount = bills.length;

  return (
    <div className="border border-slate-200 rounded-xl overflow-hidden bg-white shadow-sm">
      <div 
        className="flex items-center justify-between px-5 py-4 bg-slate-50/60 hover:bg-slate-100/40 cursor-pointer select-none transition-colors"
        onClick={() => setIsOpen(!isOpen)}
      >
        <div className="flex items-center gap-4" onClick={(e) => e.stopPropagation()}>
          <Checkbox
            checked={allTypeSelected ? true : someTypeSelected ? 'indeterminate' : false}
            onCheckedChange={(c) => toggleType(c === true)}
          />
          <span className="font-bold text-slate-900 text-base">{title}</span>
        </div>
        <div className="flex items-center gap-4">
          <span className="text-sm font-semibold text-slate-500">
            {selectedCount > 0 ? `${selectedCount} bills selected` : `${totalCount} bills`}
          </span>
          {isOpen ? (
            <ChevronUp className="h-4 w-4 text-slate-400" />
          ) : (
            <ChevronDown className="h-4 w-4 text-slate-400" />
          )}
        </div>
      </div>

      {isOpen && (
        <div className="divide-y divide-slate-100 border-t border-slate-100">
          {bills.map((bill) => (
            <BillRow key={bill.Payment_GDID} bill={bill} selected={selected} toggleId={toggleId} mode={mode} />
          ))}
        </div>
      )}
    </div>
  );
};

export type BillSelectionModalMode = 'pharmacy' | 'consolidate';

type PharmacyBillsSelectModalProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: BillSelectionModalMode;
  bills: PharmacyBillRow[];
  generating: boolean;
  onGenerate: (checkedPaymentGdidStrings: string[]) => void;
};

const MODE_COPY: Record<
  BillSelectionModalMode,
  { title: string; subtitle: string; empty: string }
> = {
  pharmacy: {
    title: 'Pharmacy bills',
    subtitle: 'Select bills to include in the consolidated pharmacy bill.',
    empty: 'No pharmacy bills found.',
  },
  consolidate: {
    title: 'Consolidate bills',
    subtitle: 'Select bills to include in the consolidated work order bill.',
    empty: 'No bills found for consolidation.',
  },
};

const PharmacyBillsSelectModal = ({
  open,
  onOpenChange,
  mode,
  bills,
  generating,
  onGenerate,
}: PharmacyBillsSelectModalProps) => {
  const copy = MODE_COPY[mode];
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const allIds = useMemo(
    () => bills.map((b) => String(b.Payment_GDID)),
    [bills],
  );

  const groupedBills = useMemo(() => {
    const groups: Record<string, PharmacyBillRow[]> = {};
    for (const b of bills) {
      const resolvedLabel = resolveBillLabel(b);
      const type = getHeaderLabel(resolvedLabel);
      if (!groups[type]) groups[type] = [];
      groups[type].push(b);
    }
    return groups;
  }, [bills]);

  const referenceTypes = useMemo(() => {
    if (mode !== 'consolidate') return [];
    return Object.keys(groupedBills).sort((a, b) => {
      const idxA = CATEGORY_ORDER.indexOf(a);
      const idxB = CATEGORY_ORDER.indexOf(b);
      if (idxA !== -1 && idxB !== -1) return idxA - idxB;
      if (idxA !== -1) return -1;
      if (idxB !== -1) return 1;
      return a.localeCompare(b);
    });
  }, [groupedBills, mode]);

  useEffect(() => {
    if (!open) {
      setSelected(new Set());
      return;
    }
    setSelected(new Set());
  }, [open, bills]);

  const allSelected = allIds.length > 0 && allIds.every((id) => selected.has(id));
  const someSelected = allIds.some((id) => selected.has(id));

  const toggleId = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const setSelectAll = (checked: boolean) => {
    if (checked) setSelected(new Set(allIds));
    else setSelected(new Set());
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[min(90vh,800px)] w-[min(96vw,64rem)] max-w-[64rem] gap-0 overflow-hidden p-0">
        <DialogHeader className="border-b border-border px-5 py-4 pr-12 text-left">
          <DialogTitle className="text-lg font-bold text-slate-900">{copy.title}</DialogTitle>
          <p className="text-sm font-normal text-muted-foreground pt-1">{copy.subtitle}</p>
        </DialogHeader>

        <div className="relative max-h-[min(60vh,520px)] overflow-y-auto px-4 py-4">
          {generating && (
            <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-4 rounded-md bg-background/95 px-6">
              <p className="text-center text-base font-semibold text-foreground">
                Bill generation in progress
              </p>
              <div className="h-2 w-52 max-w-full overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full w-1/3 rounded-full bg-primary motion-safe:animate-[pharmacy-progress_1.2s_ease-in-out_infinite]"
                  style={{
                    animationName: 'pharmacy-progress',
                  }}
                />
              </div>
              <style>{`
                @keyframes pharmacy-progress {
                  0% { transform: translateX(-100%); }
                  100% { transform: translateX(400%); }
                }
              `}</style>
              <p className="text-sm text-muted-foreground">Please wait.</p>
            </div>
          )}

          {bills.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">{copy.empty}</p>
          ) : (
            <div className="space-y-6">
              {mode === 'consolidate' && (
                <div className="flex items-center gap-4 px-5 pb-2 border-b border-slate-200">
                  <Checkbox
                    checked={allSelected ? true : someSelected ? 'indeterminate' : false}
                    onCheckedChange={(c) => setSelectAll(c === true)}
                    aria-label="Select all bills"
                  />
                  <span className="font-bold text-slate-900">Select All Bills</span>
                </div>
              )}

              {mode === 'consolidate' ? (
                <div className="space-y-4">
                  {referenceTypes.map((type) => {
                    const typeBills = groupedBills[type];
                    const typeBillIds = typeBills.map((b) => String(b.Payment_GDID));
                    const allTypeSelected = typeBillIds.every((id) => selected.has(id));
                    const someTypeSelected = typeBillIds.some((id) => selected.has(id));

                    const toggleType = (checked: boolean) => {
                      setSelected((prev) => {
                        const next = new Set(prev);
                        if (checked) {
                          typeBillIds.forEach((id) => next.add(id));
                        } else {
                          typeBillIds.forEach((id) => next.delete(id));
                        }
                        return next;
                      });
                    };

                    return (
                      <DropdownSection
                        key={type}
                        title={type}
                        bills={typeBills}
                        selected={selected}
                        toggleId={toggleId}
                        mode={mode}
                        allTypeSelected={allTypeSelected}
                        someTypeSelected={someTypeSelected}
                        toggleType={toggleType}
                        typeBillIds={typeBillIds}
                      />
                    );
                  })}
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="hidden grid-cols-[auto_minmax(0,1fr)_minmax(0,1.4fr)_minmax(0,1.4fr)_minmax(0,1fr)] gap-4 rounded-lg bg-muted/50 px-5 py-2 text-[11px] font-bold uppercase tracking-wide text-slate-600 sm:grid">
                    <div className="flex items-center">
                      <Checkbox
                        checked={allSelected ? true : someSelected ? 'indeterminate' : false}
                        onCheckedChange={(c) => setSelectAll(c === true)}
                        aria-label="Select all bills"
                      />
                    </div>
                    <span>Bill No</span>
                    <span>Reference</span>
                    <span>Date</span>
                    <span>Status</span>
                  </div>

                  {bills.map((bill) => (
                    <BillRow key={bill.Payment_GDID} bill={bill} selected={selected} toggleId={toggleId} mode={mode} />
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="border-t border-border px-5 py-4">
          <button
            type="button"
            disabled={!someSelected || generating || bills.length === 0}
            onClick={() => onGenerate(Array.from(selected))}
            className="btn-coral mx-auto flex w-full max-w-xl items-center justify-center disabled:pointer-events-none disabled:opacity-50"
          >
            Generate Consolidate Bill
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default PharmacyBillsSelectModal;
