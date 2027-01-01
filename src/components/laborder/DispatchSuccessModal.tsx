import React from 'react';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { X } from 'lucide-react';
import { VisuallyHidden } from '@radix-ui/react-visually-hidden';

interface DispatchSuccessModalProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  htmlContent: string | null;
  message?: string;
}

const DispatchSuccessModal: React.FC<DispatchSuccessModalProps> = ({
  isOpen,
  onOpenChange,
  htmlContent,
}) => {
  if (!isOpen) return null;

  const handlePrint = () => {
    if (!htmlContent) return;

    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);

    const doc = iframe.contentWindow?.document || iframe.contentDocument;
    if (doc) {
      doc.open();
      doc.write(`
        <!DOCTYPE html>
        <html>
          <head>
            <title>Print Report</title>
            <style>
              body {
                font-family: 'Inter', system-ui, -apple-system, sans-serif;
                color: #1A1A1A;
                padding: 20px;
                margin: 0;
              }
              table {
                width: 100% !important;
                border-collapse: collapse !important;
              }
              table th, table td {
                text-align: left !important;
                padding: 6px 0 !important;
              }
              .section-title th {
                background-color: transparent !important;
                color: #000 !important;
                border-bottom: 1.5px solid #000 !important;
                padding: 12px 0 !important;
                font-weight: 800 !important;
                font-size: 13px !important;
                text-transform: uppercase !important;
                letter-spacing: 0.025em !important;
              }
              .master-table tr td {
                padding: 6px 0 !important;
              }
              strong {
                font-weight: 800 !important;
              }
              button, .no-print {
                display: none !important;
              }
            </style>
          </head>
          <body>
            <div>${htmlContent}</div>
            <script>
              window.onload = function() {
                window.print();
                setTimeout(function() {
                  window.frameElement.remove();
                }, 100);
              };
            </script>
          </body>
        </html>
      `);
      doc.close();
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[1000px] w-[95vw] p-0 overflow-hidden border-none shadow-2xl rounded-xl bg-white flex flex-col h-[90vh]">
        <VisuallyHidden>
          <DialogTitle>Dispatch Report</DialogTitle>
        </VisuallyHidden>


        {/* Content Area */}
        {htmlContent && (
          <div className="flex-1 overflow-auto custom-scrollbar p-10 pt-4">
            <div 
              className="report-container"
              dangerouslySetInnerHTML={{ __html: htmlContent }}
              onClick={(e) => {
                const target = e.target as HTMLElement;
                const button = target.closest('button');
                if (button) {
                  e.preventDefault();
                  handlePrint();
                }
              }}
            />
          </div>
        )}

        <style dangerouslySetInnerHTML={{
          __html: `
          .custom-scrollbar::-webkit-scrollbar {
            width: 8px;
          }
          .custom-scrollbar::-webkit-scrollbar-track {
            background: #f8fafc;
          }
          .custom-scrollbar::-webkit-scrollbar-thumb {
            background: #cbd5e1;
            border-radius: 10px;
          }
          .custom-scrollbar::-webkit-scrollbar-thumb:hover {
            background: #94a3b8;
          }
          
          /* Style the internal print button from HTML to match screenshot */
          .report-container button {
            background-color: #2463eb !important;
            color: white !important;
            border-radius: 6px !important;
            padding: 8px 18px !important;
            font-weight: 700 !important;
            text-transform: capitalize !important;
            border: none !important;
            display: flex !important;
            align-items: center !important;
            gap: 8px !important;
            margin-bottom: 20px !important;
            font-size: 13px !important;
            cursor: pointer !important;
            transition: all 0.2s ease !important;
          }
          .report-container button:hover {
            background-color: #1d4ed8 !important;
            transform: translateY(-1px) !important;
            box-shadow: 0 4px 12px rgba(36, 99, 235, 0.2) !important;
          }
          
          /* Report specific styles to match white look */
          .report-container {
            font-family: 'Inter', system-ui, -apple-system, sans-serif;
            color: #1A1A1A;
          }
          .report-container table {
            width: 100% !important;
            border-collapse: collapse !important;
          }
          .report-container table th, 
          .report-container table td {
            text-align: left !important;
          }
          
          /* Hide the default print button if it's there and we want a fixed one maybe? 
             No, user wants it inside as per screenshot. */
             
          .report-container .section-title th {
             background-color: transparent !important;
             color: #000 !important;
             border-bottom: 1.5px solid #000 !important;
             padding: 12px 0 !important;
             font-weight: 800 !important;
             font-size: 13px !important;
             text-transform: uppercase !important;
             letter-spacing: 0.025em !important;
          }
          
          .report-container .master-table tr td {
            padding: 6px 0 !important;
          }
          
          .report-container strong {
            font-weight: 800 !important;
          }
        ` }} />
      </DialogContent>
    </Dialog>
  );
};

export default DispatchSuccessModal;

