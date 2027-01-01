import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { type LabWorklistHeader } from '@/lib/labWorklistWorkflow';

interface LabWorklistHeaderCompProps {
  header: LabWorklistHeader;
  saving: boolean;
  handleSave: () => Promise<void>;
  onOpenSampleModal: () => void;
  onOpenBarcodeModal: () => void;
  isDoctor?: boolean;
  lowCount?: number;
  normalCount?: number;
  highCount?: number;
  showCounts?: boolean;
  hasAnyResultEntered?: boolean;
}

const LabWorklistHeaderComp: React.FC<LabWorklistHeaderCompProps> = ({
  header,
  saving,
  handleSave,
  onOpenSampleModal,
  onOpenBarcodeModal,
  isDoctor = false,
  lowCount = 0,
  normalCount = 0,
  highCount = 0,
  showCounts = false,
  hasAnyResultEntered = false,
}) => {
  const navigate = useNavigate();
  return (
    <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-10">
      {/* Top Row: Patient Identification + Action Buttons */}
      <div className="flex justify-between items-start mb-12">
        <div className="flex flex-col">
          <h2
            className={`text-2xl font-bold text-patient-name mb-3 ${header.patientGdid ? 'hover:underline cursor-pointer transition-colors' : ''}`}
            onClick={() => {
              if (header.patientGdid) {
                navigate(`/patients/${encodeURIComponent(header.patientGdid)}`);
              }
            }}
          >
            {header.patientName}
          </h2>
          <div className="text-foreground/80 font-medium text-md mb-1">
            {header.age} - {header.gender}
          </div>
          <div className="text-muted-foreground font-medium text-md">
            Workorder ID - {header.workorderId}
          </div>
        </div>

        <div className="flex gap-4">
          {!isDoctor && (
            <>
              <Button
                variant="outline"
                className="h-auto rounded-md border-coral-border bg-white px-5 py-1.5 text-sm font-bold text-patient-name hover:bg-coral-light hover:text-patient-name shadow-sm active:scale-95 transition-transform disabled:opacity-50 disabled:cursor-not-allowed"
                onClick={handleSave}
                disabled={saving || !hasAnyResultEntered}
                title={!hasAnyResultEntered ? 'Enter at least one result value before saving' : undefined}
              >
                {saving ? 'Saving...' : 'Save and Calculate'}
              </Button>
              <Button
                variant="outline"
                className="h-auto rounded-md border-coral-border bg-white px-5 py-1.5 text-sm font-bold text-patient-name hover:bg-coral-light hover:text-patient-name shadow-sm active:scale-95 transition-transform"
                onClick={onOpenSampleModal}
              >
                Sample Collection
              </Button>
              <Button
                variant="outline"
                className="h-auto rounded-md border-coral-border bg-white px-5 py-1.5 text-sm font-bold text-patient-name hover:bg-coral-light hover:text-patient-name shadow-sm active:scale-95 transition-transform"
                onClick={onOpenBarcodeModal}
              >
                Barcode
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Bottom Row: Detailed Info + Result Status Legend */}
      <div className="flex justify-between items-start border-t border-slate-100 pt-8 mt-4">
        <div className="flex gap-12">
          <div className="flex flex-col gap-1.5 min-w-[120px]">
            <div className="text-slate-600 text-[11px] uppercase tracking-[0.12em] font-black opacity-90">Referred by</div>
            <div className="text-slate-950 font-black text-[16px] tracking-tight">{header.referredBy || 'Self'}</div>
          </div>
          <div className="flex flex-col gap-1.5 min-w-[140px]">
            <div className="text-slate-600 text-[11px] uppercase tracking-[0.12em] font-black opacity-90">Added on</div>
            <div className="text-slate-950 font-black text-[16px] tracking-tight leading-tight">{header.addedOn || '—'}</div>
          </div>
          <div className="flex flex-col gap-1.5 min-w-[120px]">
            <div className="text-slate-600 text-[11px] uppercase tracking-[0.12em] font-black opacity-90">Payment Status</div>
            <div className="text-[16px] font-black text-slate-950 tracking-tight">{header.paymentStatus || 'Pending'}</div>
          </div>
          <div className="flex flex-col gap-1.5 min-w-[140px]">
            <div className="text-slate-600 text-[11px] uppercase tracking-[0.12em] font-black opacity-90">Sample Collection</div>
            <div className="text-slate-950 font-black text-[16px] tracking-tight">{header.sampleCollectionStatus || 'Pending'}</div>
          </div>
        </div>

        <div className="flex flex-col items-end gap-2.5 pr-2">
          <div className="text-slate-600 text-[10px] uppercase tracking-widest font-black pr-1 opacity-80">Result Status Legend</div>
          <div className="flex gap-5">
            <div className="flex flex-col items-center gap-1.5 group cursor-help">
              <div className="flex items-center gap-2">
                <div className="w-3 h-3 rounded-[4px] bg-blue-200 border border-blue-400 group-hover:scale-110 transition-transform" title="Below normal range" />
                <span className="text-[11px] font-black text-slate-700 group-hover:text-primary transition-colors uppercase tracking-wider">Low</span>
              </div>
              {showCounts && (
                <span className="text-[10px] font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded-full border border-blue-100 min-w-[20px] text-center leading-none">
                  {lowCount}
                </span>
              )}
            </div>
            <div className="flex flex-col items-center gap-1.5 group cursor-help">
              <div className="flex items-center gap-2">
                <div className="w-3 h-3 rounded-[4px] bg-white border border-slate-300 group-hover:scale-110 transition-transform" title="Normal range" />
                <span className="text-[11px] font-black text-slate-700 group-hover:text-primary transition-colors uppercase tracking-wider">Normal</span>
              </div>
              {showCounts && (
                <span className="text-[10px] font-bold text-slate-700 bg-slate-50 px-2 py-0.5 rounded-full border border-slate-200 min-w-[20px] text-center leading-none">
                  {normalCount}
                </span>
              )}
            </div>
            <div className="flex flex-col items-center gap-1.5 group cursor-help">
              <div className="flex items-center gap-2">
                <div className="w-3 h-3 rounded-[4px] bg-amber-200 border border-amber-400 group-hover:scale-110 transition-transform" title="Above normal range" />
                <span className="text-[11px] font-black text-slate-700 group-hover:text-primary transition-colors uppercase tracking-wider">High</span>
              </div>
              {showCounts && (
                <span className="text-[10px] font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-full border border-amber-200 min-w-[20px] text-center leading-none">
                  {highCount}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default LabWorklistHeaderComp;
