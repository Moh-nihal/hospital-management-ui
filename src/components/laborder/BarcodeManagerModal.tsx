import React, { useRef, useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { X, Plus, Minus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { VisuallyHidden } from '@radix-ui/react-visually-hidden';
import { useReactToPrint } from 'react-to-print';
import Barcode from 'react-barcode';
import { type LabWorklistHeader, type SpecimenDetail } from '@/lib/labWorklistWorkflow';

interface BarcodeManagerModalProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  header: LabWorklistHeader | null;
  specimens: SpecimenDetail[];
}

const BarcodeManagerModal: React.FC<BarcodeManagerModalProps> = ({
  isOpen,
  onOpenChange,
  header,
  specimens,
}) => {
  const contentRef = useRef<HTMLDivElement>(null);
  const [localBarcodes, setLocalBarcodes] = useState<SpecimenDetail[]>([]);

  useEffect(() => {
    if (isOpen) {
      setLocalBarcodes([...specimens]);
    }
  }, [isOpen, specimens]);

  const handlePrint = useReactToPrint({
    contentRef,
    documentTitle: `Barcodes_${header?.workorderId || 'Download'}`,
  });

  if (!isOpen || !header) return null;

  const handlePlus = (index: number) => {
    const itemToDuplicate = localBarcodes[index];
    const newList = [...localBarcodes];
    newList.splice(index + 1, 0, { ...itemToDuplicate });
    setLocalBarcodes(newList);
  };

  const handleRemove = (index: number) => {
    if (localBarcodes.length <= 1) return;
    const newList = [...localBarcodes];
    newList.splice(index, 1);
    setLocalBarcodes(newList);
  };

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[700px] w-[95vw] p-0 overflow-hidden border-none shadow-2xl rounded-xl bg-[#F8F9FC] flex flex-col max-h-[90vh]">
        <VisuallyHidden>
          <DialogTitle>Barcode Manager</DialogTitle>
        </VisuallyHidden>

        {/* Modal Header */}
        <div className="flex justify-between items-center px-8 py-5 bg-white border-b border-slate-100 no-print">
          <h2 className="text-xl font-bold text-slate-800">Barcode Manager</h2>

        </div>

        {/* Barcode List Area (UI View) */}
        <div className="flex-1 overflow-auto p-6 space-y-4 custom-scrollbar no-print">
          {localBarcodes.map((spec, index) => (
            <div key={`${index}-${spec.id}`} className="bg-white rounded-xl p-6 border border-slate-200 shadow-sm flex items-center justify-between group hover:border-blue-200 transition-all relative">
              <button
                onClick={() => handleRemove(index)}
                className="absolute top-2 right-2 p-1.5 hover:bg-red-50 rounded-full group/close transition-colors"
                title="Remove barcode"
              >
                <X className="w-3.5 h-3.5 text-slate-300 group-hover/close:text-red-500" />
              </button>

              <div className="flex-1 flex flex-col items-center pt-2">
                <div className="text-[14px] font-bold text-slate-900 mb-2">{header.patientName}</div>

                {/* Visual representation in Modal UI */}
                <div className="flex flex-col items-center">
                  <Barcode
                    value={header.workorderId}
                    height={50}
                    width={1.5}
                    fontSize={14}
                    margin={10}
                  />
                </div>

                <div className="mt-2 flex flex-col items-center text-center gap-1">
                  <div className="text-[12px] font-medium text-slate-600">
                    {header.age} / {header.gender} / {spec.collectionDateTime}
                  </div>
                  <div className="text-[12px] font-bold text-slate-800 uppercase">
                    ({spec.specimenType}) - {spec.groupName}
                  </div>
                </div>
              </div>

              {/* Quantity Controls */}
              <div className="flex flex-col gap-2 ml-6">
                <button
                  onClick={() => handlePlus(index)}
                  className="w-10 h-8 flex items-center justify-center border border-slate-200 rounded-md hover:bg-blue-50 text-blue-600 transition-colors"
                >
                  <Plus className="w-4 h-4" />
                </button>
                <button
                  onClick={() => handleRemove(index)}
                  className="w-10 h-8 flex items-center justify-center border border-slate-200 rounded-md hover:bg-blue-50 text-blue-600 transition-colors"
                >
                  <Minus className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>

        {/* Hidden Print Container */}
        <div style={{ display: 'none' }}>
          <div ref={contentRef} className="print-container">
            {localBarcodes.map((spec, index) => (
              <div key={index} className="print-card">
                <div className="print-patient-name">{header.patientName}</div>
                <div className="print-barcode-wrapper">
                  <Barcode
                    value={header.workorderId}
                    height={60}
                    width={2}
                    fontSize={16}
                    background="#ffffff"
                  />
                </div>
                <div className="print-details">
                  <div>{header.age} / {header.gender} / {spec.collectionDateTime}</div>
                  <div style={{ fontWeight: 'bold' }}>({spec.specimenType})</div>
                  <div>{spec.groupName}</div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Modal Footer Actions */}
        <div className="p-6 bg-white border-t border-slate-100 flex justify-start no-print">
          <Button
            variant="outline"
            onClick={() => handlePrint()}
            className="border-coral-border text-patient-name font-bold text-[13px] hover:bg-coral-light h-10 px-6 rounded-md"
          >
            Print All Barcodes
          </Button>
        </div>

        <style dangerouslySetInnerHTML={{
          __html: `
          @media print {
            .print-container { 
              display: block !important; 
              width: 100%;
            }
            .print-card { 
              page-break-after: always; 
              text-align: center; 
              padding: 40px 20px;
              border-bottom: 1px dashed #ccc;
              display: flex;
              flex-direction: column;
              align-items: center;
              justify-content: center;
            }
            .print-patient-name { 
              font-weight: bold; 
              font-size: 20px; 
              margin-bottom: 10px;
            }
            .print-barcode-wrapper {
              margin: 10px 0;
            }
            .print-details {
              font-size: 14px;
              line-height: 1.4;
              margin-top: 10px;
            }
          }
          .custom-scrollbar::-webkit-scrollbar {
            width: 6px;
          }
          .custom-scrollbar::-webkit-scrollbar-track {
            background: transparent;
          }
          .custom-scrollbar::-webkit-scrollbar-thumb {
            background: #e2e8f0;
            border-radius: 10px;
          }
          .custom-scrollbar::-webkit-scrollbar-thumb:hover {
            background: #cbd5e1;
          }
        ` }} />
      </DialogContent>
    </Dialog>
  );
};

export default BarcodeManagerModal;
