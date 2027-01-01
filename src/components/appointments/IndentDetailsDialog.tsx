import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Loader2, Plus, Trash2, Search } from 'lucide-react';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { formatPatientListName } from '@/lib/patientDisplay';
import type { IndentHeader, IndentItem } from '@/types/indent';
import { DeleteConfirmationDialog } from '@/components/camp/DeleteConfirmationDialog';

function formatInrAmount(raw: string | undefined): string {
  const t = String(raw ?? '').replace(/,/g, '').trim();
  if (t === '') return '—';
  const n = parseFloat(t);
  if (!Number.isFinite(n)) return t;
  return `₹${n.toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
}

function priorityPill(priority: string | undefined) {
  const p = (priority || '').trim();
  if (!p) return <span className="text-slate-400">—</span>;
  return (
    <span className="inline-flex items-center px-3 py-1 rounded-full bg-white/10 text-white border border-white/20 text-xs font-semibold">
      {p}
    </span>
  );
}

function headerPatientLabel(h: IndentHeader): string {
  return formatPatientListName({
    title: String(h.PatientTitle ?? '').trim(),
    name: [h.PatientName, h.PatientSurname].filter(Boolean).map(String).join(' ').trim() || '—',
  });
}

type IndentDetailsDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  loading: boolean;
  header: IndentHeader | null;
  items: IndentItem[];
  onCreateBill: () => void | Promise<void>;
  onDeleteIndent: () => void;
  onDeleteItem: (item: IndentItem) => void;
  onAddToBill?: (item: IndentItem) => void;
};

const IndentDetailsDialog = ({
  open,
  onOpenChange,
  loading,
  header,
  items,
  onCreateBill,
  onDeleteIndent,
  onDeleteItem,
  onAddToBill,
}: IndentDetailsDialogProps) => {
  const [find, setFind] = useState('');
  const [itemToDelete, setItemToDelete] = useState<IndentItem | null>(null);
  const [isConfirmingDeleteIndent, setIsConfirmingDeleteIndent] = useState(false);
  const [creatingBill, setCreatingBill] = useState(false);
  // Ref as well as state: a second click can land before the disabled state has rendered.
  const creatingBillRef = useRef(false);

  const handleCreateBill = async () => {
    if (creatingBillRef.current) return;
    creatingBillRef.current = true;
    setCreatingBill(true);
    try {
      await onCreateBill();
    } finally {
      creatingBillRef.current = false;
      setCreatingBill(false);
    }
  };

  useEffect(() => {
    if (!open) {
      setFind('');
      setItemToDelete(null);
      setIsConfirmingDeleteIndent(false);
    }
  }, [open]);

  const filtered = useMemo(() => {
    const q = find.trim().toLowerCase();
    if (!q) return items;
    return items.filter((row) => {
      const parts = [
        row.ProductName,
        row.ServiceDate,
        String(row.RequestedQty ?? ''),
        row.Price,
        row.TotalAmount,
        row.Status,
      ]
        .map((s) => String(s ?? '').toLowerCase())
        .join(' ');
      return parts.includes(q);
    });
  }, [items, find]);

  const n = filtered.length;
  const total = items.length;
  const countLine =
    total === 0
      ? 'No line items'
      : n === 0
        ? `No matches (0 of ${total} records)`
        : `Showing 1 to ${n} of ${total} records${find.trim() && n < total ? ' (filtered)' : ''}`;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        // Closing mid-request would let the user reopen the indent and bill it again.
        if (!next && creatingBill) return;
        onOpenChange(next);
      }}
    >
      <DialogContent className="flex w-[min(100vw-1rem,800px)] max-w-[min(100vw-1rem,800px)] flex-col gap-0 overflow-hidden p-0 sm:max-w-[min(100vw-1rem,800px)] border border-slate-200 shadow-2xl">
        <DialogTitle className="sr-only">Indent details</DialogTitle>

        {/* Patient Context Header (Theme Blue Gradient) */}
        <div
          className={cn(
            'shrink-0 bg-gradient-to-br from-[hsl(var(--gradient-header-start))] to-[hsl(var(--gradient-header-end))] px-6 py-4 text-white',
            !header && !loading && 'min-h-[80px]',
          )}
        >
          {header ? (
            <div className="space-y-3">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-4">
                <div className="flex flex-col gap-1">
                  <span className="text-[11px] text-slate-300 font-semibold uppercase tracking-wider">Patient</span>
                  <h1 className="text-xl font-bold leading-tight mt-0.5">{headerPatientLabel(header)}</h1>
                  <p className="text-sm text-slate-300">
                    {header.Patient_GDID != null ? `GDID: ${header.Patient_GDID}` : '—'}
                    {header.IPNumber ? ` • IP/OP: ${header.IPNumber}` : ''}
                  </p>
                </div>
                <div className="flex flex-col gap-1">
                  <span className="text-[11px] text-slate-300 font-semibold uppercase tracking-wider">Doctor</span>
                  <h2 className="text-base font-semibold mt-0.5">
                    {String(header['Assigned Doctor'] ?? '—').trim() || '—'}
                  </h2>
                </div>
                <div className="flex flex-col gap-1">
                  <span className="text-[11px] text-slate-300 font-semibold uppercase tracking-wider">Indent type</span>
                  <h2 className="text-base font-semibold mt-0.5">{header.IndentType || '—'}</h2>
                </div>
                <div className="flex flex-col gap-1">
                  <span className="text-[11px] text-slate-300 font-semibold uppercase tracking-wider">Priority</span>
                  <div className="mt-1">{priorityPill(header.Priority)}</div>
                </div>
              </div>
              <div className="col-span-full pt-3 mt-3 border-t border-white/10 flex justify-between items-center">
                <div className="flex items-center gap-2">
                  <span className="text-xs text-white/60">Requested by:</span>
                  <span className="text-sm font-semibold text-white">{header.RequestedByEmail?.trim() || '—'}</span>
                </div>
                {header.Organization_Name ? (
                  <div className="text-xs text-white/40 italic tracking-wider">
                    {String(header.Organization_Name)}
                  </div>
                ) : null}
              </div>
            </div>
          ) : (
            <div className="h-8" aria-hidden />
          )}
        </div>

        {/* Dialog Body */}
        <div className="relative shrink-0 bg-white px-6 py-4">
          {loading ? (
            <div
              className="flex min-h-[140px] flex-col items-center justify-center gap-2 bg-white py-6"
              aria-busy
              aria-label="Loading indent details"
            >
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
              <p className="text-sm text-muted-foreground">Loading indent details…</p>
            </div>
          ) : (
            <div className="flex flex-col">
              {/* Header Title + Search Bar */}
              <div className="flex flex-col justify-between gap-3 pb-4 sm:flex-row sm:items-center">
                <h3 className="text-base font-bold text-slate-800">Indent items</h3>
                <div className="relative w-full sm:w-64 group">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 group-focus-within:text-primary transition-colors" />
                  <input
                    type="text"
                    value={find}
                    onChange={(e) => setFind(e.target.value)}
                    placeholder="Find..."
                    className="w-full pl-10 pr-4 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent transition-all text-slate-700 placeholder-slate-400"
                  />
                </div>
              </div>

              {/* Table Card Wrapper */}
              <div className="overflow-x-auto border border-slate-200 rounded-lg max-h-[220px] overflow-y-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200">
                      <th className="px-4 py-2 font-semibold text-xs text-slate-500 uppercase tracking-wider">Service Name</th>
                      <th className="px-4 py-2 font-semibold text-xs text-slate-500 uppercase tracking-wider">Service Date</th>
                      <th className="px-4 py-2 font-semibold text-xs text-slate-500 uppercase tracking-wider text-center">Qty</th>
                      <th className="px-4 py-2 font-semibold text-xs text-slate-500 uppercase tracking-wider text-right">Price</th>
                      <th className="px-4 py-2 font-semibold text-xs text-slate-500 uppercase tracking-wider text-right">Total</th>
                      <th className="px-4 py-2 font-semibold text-xs text-slate-500 uppercase tracking-wider text-center">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 bg-white">
                    {filtered.length === 0 ? (
                      <tr>
                        <td
                          colSpan={6}
                          className="px-6 py-8 text-center text-sm text-slate-400 italic bg-white"
                        >
                          {items.length === 0 ? 'No line items in this indent.' : 'No items match your search.'}
                        </td>
                      </tr>
                    ) : (
                      <>
                         {filtered.map((row) => (
                          <tr
                            key={row.rowID}
                            className="hover:bg-slate-50 transition-colors"
                          >
                            <td className="px-4 py-2 text-sm font-semibold text-slate-800">
                              {row.ProductName?.trim() || '—'}
                            </td>
                            <td className="px-4 py-2 text-slate-500">
                              {row.ServiceDate || '—'}
                            </td>
                            <td className="px-4 py-2 text-center text-slate-500">
                              {row.RequestedQty != null ? String(row.RequestedQty) : '—'}
                            </td>
                            <td className="px-4 py-2 text-right text-slate-600 font-semibold">
                              {formatInrAmount(row.Price)}
                            </td>
                            <td className="px-4 py-2 text-right font-bold text-[#004ac6]">
                              {formatInrAmount(row.TotalAmount)}
                            </td>
                            <td className="px-4 py-2 text-center">
                              {onAddToBill ? (
                                <div className="flex items-center justify-center gap-2">
                                  <button
                                    type="button"
                                    className="inline-flex items-center px-4 py-1.5 border border-[#ff8c00] text-[#ff8c00] hover:bg-orange-50/50 active:bg-orange-100/50 rounded-lg transition-colors text-xs font-semibold cursor-pointer"
                                    onClick={() => onAddToBill(row)}
                                  >
                                    Add to Bill
                                  </button>
                                  {row.Status?.trim().toLowerCase() === 'issued' && (
                                    <span className="text-emerald-500 font-bold text-base select-none" title="Issued">
                                      ✓
                                    </span>
                                  )}
                                </div>
                              ) : (
                                row.Status?.trim().toLowerCase() !== 'issued' && (
                                  <button
                                    type="button"
                                    className="inline-flex items-center px-2.5 py-1 border border-red-200 hover:border-red-300 text-red-500 rounded-lg hover:bg-red-50/50 active:bg-red-100/50 transition-colors text-xs font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                                    onClick={() => setItemToDelete(row)}
                                    disabled={creatingBill}
                                  >
                                    <Trash2 className="w-3.5 h-3.5 mr-1" />
                                    Delete item
                                  </button>
                                )
                              )}
                            </td>
                          </tr>
                        ))}
                        <tr>
                          <td colSpan={6} className="px-4 py-3 text-center text-xs italic text-slate-400 opacity-60 bg-white border-none">
                            No other records found for this indent.
                          </td>
                        </tr>
                      </>
                    )}
                  </tbody>
                </table>
              </div>

              {/* Record Count Badge */}
              <div className="mt-2.5 flex justify-start items-center">
                <p className="text-xs text-slate-500 bg-slate-100 px-3 py-1 rounded-full font-semibold border border-slate-200/20">
                  {countLine}
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Bottom Action Bar */}
        <div className="bg-slate-50 border-t border-slate-200 px-6 py-3.5 flex flex-col sm:flex-row justify-between items-center gap-4">
          <div className="flex items-center gap-3 w-full sm:w-auto">
            <button
              type="button"
              className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-5 py-2 border border-slate-300 text-slate-700 font-semibold rounded-lg hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              onClick={() => onOpenChange(false)}
              disabled={creatingBill}
            >
              <ArrowLeft className="w-4 h-4" />
              Return
            </button>
            {!onAddToBill && header?.Status?.trim().toLowerCase().replace(/\s+/g, '') !== 'partiallyissued' && (
              <button
                type="button"
                className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-5 py-2 border border-red-200 bg-red-50/30 text-red-600 font-semibold rounded-lg hover:bg-red-100/50 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                onClick={() => setIsConfirmingDeleteIndent(true)}
                disabled={creatingBill}
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4 text-red-500">
                  <rect width="18" height="18" x="3" y="3" rx="2" ry="2"/>
                  <path d="m15 9-6 6"/>
                  <path d="m9 9 6 6"/>
                </svg>
                Delete
              </button>
            )}
          </div>
          {!onAddToBill && (
            <button
              type="button"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-2.5 bg-[#004ac6] hover:bg-[#003da8] text-white text-sm font-bold rounded-lg hover:shadow-lg transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              onClick={() => void handleCreateBill()}
              disabled={!header || creatingBill}
              aria-busy={creatingBill}
            >
              {creatingBill ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
              {creatingBill ? 'Creating bill…' : 'Create bill'}
            </button>
          )}
        </div>
      </DialogContent>

      {/* Delete Item Confirmation Dialog */}
      <DeleteConfirmationDialog
        open={itemToDelete !== null}
        onOpenChange={(open) => {
          if (!open) setItemToDelete(null);
        }}
        onConfirm={() => {
          if (itemToDelete) {
            onDeleteItem(itemToDelete);
            setItemToDelete(null);
          }
        }}
        title="Delete Item"
        description={`Are you sure you want to delete "${itemToDelete?.ProductName || 'this item'}"? This action cannot be undone.`}
      />

      {/* Delete Indent Confirmation Dialog */}
      <DeleteConfirmationDialog
        open={isConfirmingDeleteIndent}
        onOpenChange={setIsConfirmingDeleteIndent}
        onConfirm={() => {
          onDeleteIndent();
          setIsConfirmingDeleteIndent(false);
        }}
        title="Delete Indent"
        description="Are you sure you want to delete this indent? This action cannot be undone."
      />
    </Dialog>
  );
};

export default IndentDetailsDialog;
