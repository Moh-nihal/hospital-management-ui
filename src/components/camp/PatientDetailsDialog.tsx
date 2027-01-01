import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { X } from 'lucide-react';
import { postToWorkflow } from '@/lib/api';
import { useToast } from '@/hooks/use-toast';
import { useState } from 'react';

interface PatientDetailsDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    data: any;
    onViewBill?: (data: any) => void;
}

export const PatientDetailsDialog = ({ open, onOpenChange, data, onViewBill }: PatientDetailsDialogProps) => {
    const [isGeneratingBill, setIsGeneratingBill] = useState(false);
    const { toast } = useToast();

    if (!data) return null;

    const details = [
        { label: 'Patient Name', value: `${data.Title || ''} ${data.PatientName || ''}`.trim() || '-' },
        { label: 'Age', value: data.Age || '-' },
        { label: 'GDID', value: data.patient_gdid || '-' },
        { label: 'OP Appointment ID', value: data.deal_id || '-' },
        { label: 'Work Order ID', value: data.work_order_id || '-' },
    ];

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-[600px] p-0 border-none rounded-xl shadow-2xl overflow-hidden bg-white">
                <DialogHeader className="px-6 py-4 flex flex-row items-center justify-center relative border-b border-gray-100">
                    <DialogTitle className="text-xl font-bold text-foreground">Patient Details</DialogTitle>
                </DialogHeader>

                <div className="p-8 space-y-6">
                    <div className="space-y-4">
                        {details.map((detail, idx) => (
                            <div key={idx} className="flex justify-between items-center group">
                                <span className="text-[#ff6b4a] text-base font-medium">{detail.label}</span>
                                <span className="text-foreground text-base font-semibold">{detail.value}</span>
                            </div>
                        ))}
                    </div>

                    <div className="pt-6 border-t border-gray-100 flex justify-center">
                        <Button 
                            onClick={async () => {
                                setIsGeneratingBill(true);
                                try {
                                    const { data: billData, error } = await postToWorkflow<any>("wf-campregister", {
                                        action: "generatebill",
                                        work_order_id: data.work_order_id,
                                        camp_id: data.CampCode || data.camp_code || data.camp_id
                                    });

                                    if (error) {
                                        toast({ title: "Error", description: error, variant: "destructive" });
                                        return;
                                    }

                                    // Handle various response types: JSON array, JSON object, or Binary PDF
                                    if (billData) {
                                        console.log("BILL RESPONSE DATA:", billData);
                                        
                                        // Case 1: Binary PDF (ArrayBuffer)
                                        if (billData instanceof ArrayBuffer) {
                                            const blob = new Blob([billData], { type: 'application/pdf' });
                                            const url = URL.createObjectURL(blob);
                                            window.open(url, '_blank');
                                            toast({ title: "Success", description: "Bill generated and opened" });
                                            onOpenChange(false);
                                            return;
                                        }

                                        // Case 2: JSON response
                                        let parsedBillData = billData;
                                        if (typeof billData === 'string') {
                                            try { parsedBillData = JSON.parse(billData); } catch (e) { console.error("JSON Parse Error:", e); }
                                        }

                                        // Navigate through possible nested structures
                                        const list = Array.isArray(parsedBillData) ? parsedBillData : 
                                                     (parsedBillData.Data || parsedBillData.data || parsedBillData.Registrations || [parsedBillData]);
                                        
                                        const fileInfo = list[0];
                                        const fileUrl = fileInfo?.FileFullPath || fileInfo?.file_full_path || fileInfo?.Path || fileInfo?.path;
                                        
                                        if (fileUrl) {
                                            console.log("OPENING BILL URL:", fileUrl);
                                            const win = window.open(fileUrl, '_blank');
                                            if (win) {
                                                win.focus();
                                                toast({ title: "Success", description: "Bill generated and opened" });
                                            } else {
                                                toast({ 
                                                    title: "Pop-up Blocked", 
                                                    description: "Please allow pop-ups to view the bill.",
                                                    variant: "destructive"
                                                });
                                            }
                                        } else {
                                            console.warn("NO FILE URL FOUND IN RESPONSE:", fileInfo);
                                            toast({ title: "Success", description: "Bill generated successfully (No URL found)" });
                                        }
                                        
                                        onOpenChange(false); // Consistent close for JSON case
                                    }

                                    if (onViewBill) onViewBill(data);
                                } catch (err) {
                                    console.error(err);
                                    toast({ title: "Error", description: "Failed to generate bill", variant: "destructive" });
                                } finally {
                                    setIsGeneratingBill(false);
                                }
                            }}
                            disabled={isGeneratingBill}
                            className="bg-blue-600 hover:bg-blue-700 text-white px-10 py-2 h-10 rounded-md font-semibold text-sm transition-all shadow-md active:scale-95"
                        >
                            {isGeneratingBill ? "Generating..." : "View Bill"}
                        </Button>
                    </div>
                </div>
            </DialogContent>
        </Dialog>
    );
};
