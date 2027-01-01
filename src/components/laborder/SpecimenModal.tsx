import React from 'react';
import {
  Dialog,
  DialogContent,
} from "@/components/ui/dialog";
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { type LabWorklistDetails } from '@/lib/labWorklistWorkflow';

interface SpecimenModalProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  details: LabWorklistDetails | null;
  selectedSpecimenIds: string[];
  setSelectedSpecimenIds: React.Dispatch<React.SetStateAction<string[]>>;
  specimenSaving: boolean;
  specimenAccepting: boolean;
  uncollectingId: string | null;
  handleSpecimenComplete: () => Promise<void>;
  handleSpecimenAccepted: () => Promise<void>;
  handleUncollect: (specimenId: string, specimenType: string) => Promise<void>;
}

const SpecimenModal: React.FC<SpecimenModalProps> = ({
  isOpen,
  onOpenChange,
  details,
  selectedSpecimenIds,
  setSelectedSpecimenIds,
  specimenSaving,
  specimenAccepting,
  uncollectingId,
  handleSpecimenComplete,
  handleSpecimenAccepted,
  handleUncollect,
}) => {
  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[70vw] max-h-[75vh] flex flex-col p-0 overflow-hidden border-none shadow-2xl rounded-xl">
        <div className="bg-white flex flex-col overflow-hidden flex-1">
          {/* Modal Header */}
          <div className="flex justify-between items-center px-8 py-5 border-b border-slate-100 bg-[#F8F9FC]/50 flex-shrink-0">
            <div className="flex items-center gap-6">
              <h2 className="text-lg font-black text-slate-800 tracking-tight">Specimen Sample</h2>
              <div className="flex gap-4">
                <button
                  className="px-3 py-1.5 rounded-lg border border-transparent hover:border-blue-200 hover:bg-blue-50 text-[11px] font-black uppercase tracking-widest text-blue-600 hover:text-blue-700 transition-all disabled:opacity-50"
                  onClick={handleSpecimenComplete}
                  disabled={specimenSaving}
                >
                  {specimenSaving ? 'Processing...' : 'Mark as Completed'}
                </button>
                <button
                  className="px-3 py-1.5 rounded-lg border border-transparent hover:border-blue-200 hover:bg-blue-50 text-[11px] font-black uppercase tracking-widest text-blue-600 hover:text-blue-700 transition-all disabled:opacity-50"
                  onClick={handleSpecimenAccepted}
                  disabled={specimenAccepting}
                >
                  {specimenAccepting ? 'Processing...' : 'Mark as Accepted'}
                </button>
              </div>
            </div>
          </div>

          {/* Modal Table Content */}
          <div className="p-0 overflow-y-auto flex-1 min-h-0">
            <table className="w-full border-collapse">
              <thead>
                <tr className="bg-slate-100 h-10">
                  <th className="px-8 text-left sticky top-0 bg-slate-100 z-20 border-b border-slate-200">
                    <span className="text-[10px] font-black text-slate-500 uppercase tracking-widest">Sample Test</span>
                  </th>
                  <th className="px-6 text-left text-[10px] font-black text-slate-500 uppercase tracking-widest sticky top-0 bg-slate-100 z-20 border-b border-slate-200">Tests</th>
                  <th className="px-6 text-left text-[10px] font-black text-slate-500 uppercase tracking-widest sticky top-0 bg-slate-100 z-20 border-b border-slate-200">Container</th>
                  <th className="px-6 text-left text-[10px] font-black text-slate-500 uppercase tracking-widest sticky top-0 bg-slate-100 z-20 border-b border-slate-200">Collection Details</th>
                  <th className="px-6 text-left text-[10px] font-black text-slate-500 uppercase tracking-widest sticky top-0 bg-slate-100 z-20 border-b border-slate-200">Accession</th>
                  <th className="px-6 text-center text-[10px] font-black text-slate-500 uppercase tracking-widest sticky top-0 bg-slate-100 z-20 border-b border-slate-200">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                <tr>
                  <td colSpan={6} className="px-8 py-3 sticky top-[40px] bg-slate-100 z-10 border-b border-slate-200">
                    <div className="flex items-center gap-3">
                      <div
                        className={cn(
                          "w-4 h-4 rounded border cursor-pointer transition-colors flex items-center justify-center",
                          selectedSpecimenIds.length === (details?.specimens || []).length && (details?.specimens || []).length > 0
                            ? "bg-primary border-primary"
                            : "bg-white border-slate-300 hover:border-primary"
                        )}
                        onClick={() => {
                          if (selectedSpecimenIds.length === (details?.specimens || []).length) {
                            setSelectedSpecimenIds([]);
                          } else {
                            setSelectedSpecimenIds((details?.specimens || []).map(s => s.id));
                          }
                        }}
                      >
                        {selectedSpecimenIds.length === (details?.specimens || []).length && (details?.specimens || []).length > 0 && (
                          <div className="w-2 h-2 bg-white rounded-sm" />
                        )}
                      </div>
                      <span className="text-[11px] font-black text-slate-700 uppercase tracking-widest">Select All</span>
                    </div>
                  </td>
                </tr>
                {(details?.specimens || []).map((spec, idx) => (
                  <tr key={idx} className="hover:bg-slate-50/50 transition-colors">
                    <td className="px-8 py-6">
                      <div className="flex items-center gap-3">
                        <div
                          className={cn(
                            "w-4 h-4 rounded border cursor-pointer transition-colors flex items-center justify-center",
                            selectedSpecimenIds.includes(spec.id)
                              ? "bg-primary border-primary"
                              : "bg-white border-slate-300 hover:border-primary"
                          )}
                          onClick={() => {
                            if (selectedSpecimenIds.includes(spec.id)) {
                              setSelectedSpecimenIds(prev => prev.filter(id => id !== spec.id));
                            } else {
                              setSelectedSpecimenIds(prev => [...prev, spec.id]);
                            }
                          }}
                        >
                          {selectedSpecimenIds.includes(spec.id) && (
                            <div className="w-2 h-2 bg-white rounded-sm" />
                          )}
                        </div>
                        <span className="text-sm font-bold text-slate-800 uppercase">{spec.specimenType}</span>
                      </div>
                    </td>
                    <td className="px-6 py-6 max-w-[300px] break-words">
                      <div className="text-[11px] font-bold text-slate-600 leading-relaxed uppercase tracking-tight break-words">
                        {spec.testNames?.split(',').map(name => name.trim()).join(', ')}
                      </div>
                    </td>
                    <td className="px-6 py-6 font-bold text-slate-600 text-xs uppercase">{(spec.tubeName && spec.tubeName.trim()) ? spec.tubeName : 'Tube(Top)'}</td>
                    <td className="px-6 py-6">
                      {(spec.status?.toLowerCase().includes('collected') || spec.status?.toLowerCase().includes('accepted')) && (spec.collectedBy || spec.collectionDateTime) ? (
                        <div className="flex flex-col gap-1.5">
                          {spec.collectedBy && <span className="text-xs font-bold text-slate-800">{spec.collectedBy}</span>}
                          {spec.collectionDateTime && <span className="text-[10px] font-medium text-slate-500">{spec.collectionDateTime}</span>}
                        </div>
                      ) : (
                        <div className={cn(
                          "text-xs font-black uppercase tracking-widest",
                          (spec.status?.toLowerCase().includes('collected') || spec.status?.toLowerCase().includes('accepted')) ? "text-blue-600" : "text-slate-400"
                        )}>
                          {'Not Yet Collected'}
                        </div>
                      )}
                    </td>
                    <td className="px-6 py-6">
                      {spec.status?.toLowerCase().includes('accepted') && (spec.acceptedBy || spec.acceptedDateTime) ? (
                        <div className="flex flex-col gap-1.5">
                          {spec.acceptedBy && <span className="text-xs font-bold text-slate-800">{spec.acceptedBy}</span>}
                          {spec.acceptedDateTime && <span className="text-[10px] font-medium text-slate-500">{spec.acceptedDateTime}</span>}
                        </div>
                      ) : (
                        <div className={cn(
                          "text-xs font-black uppercase tracking-widest",
                          spec.status?.toLowerCase().includes('accepted') ? "text-blue-600" : "text-slate-400"
                        )}>
                          {spec.status?.toLowerCase().includes('accepted') ? 'Accepted' : 'Not Yet Accepted'}
                        </div>
                      )}
                    </td>
                    <td className="px-6 py-6 text-center">
                      {(spec.status?.toLowerCase().includes('collected') || spec.status?.toLowerCase().includes('accepted')) && (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 border border-blue-500 text-blue-500 hover:text-blue-600 hover:border-blue-600 hover:bg-blue-50 text-[10px] font-black uppercase tracking-widest px-4 transition-all"
                          onClick={() => handleUncollect(spec.id, spec.specimenType)}
                          disabled={uncollectingId === spec.id}
                        >
                          {uncollectingId === spec.id ? 'Wait...' : 'Uncollect'}
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default SpecimenModal;
