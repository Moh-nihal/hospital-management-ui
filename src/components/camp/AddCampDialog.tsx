import { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';

interface AddCampDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onSave?: (data: any) => void;
    initialData?: any | null;
}

export const AddCampDialog = ({ open, onOpenChange, onSave, initialData }: AddCampDialogProps) => {
    const { toast } = useToast();
    const [formData, setFormData] = useState({
        name: '',
        venue: '',
        dateFrom: '',
        dateTo: '',
        responsiblePerson: '',
        description: '',
        email: ''
    });

    // Convert DD-MM-YYYY (or with slashes) -> YYYY-MM-DD for <input type="date">
    const formatToInputDate = (dateStr: string): string => {
        if (!dateStr) return '';
        const trimmed = dateStr.trim();
        const ddMmYyyyRegex = /^(\d{2})[-/](\d{2})[-/](\d{4})$/;
        const match = ddMmYyyyRegex.exec(trimmed);
        if (match) {
            return `${match[3]}-${match[2]}-${match[1]}`;
        }
        return trimmed;
    };

    // Convert YYYY-MM-DD -> DD-MM-YYYY for workflow payload
    const formatToWorkflowDate = (dateStr: string): string => {
        if (!dateStr) return '';
        const trimmed = dateStr.trim();
        const yyyyMmDdRegex = /^(\d{4})[-/](\d{2})[-/](\d{2})$/;
        const match = yyyyMmDdRegex.exec(trimmed);
        if (match) {
            return `${match[3]}-${match[2]}-${match[1]}`;
        }
        return trimmed;
    };

    useEffect(() => {
        if (open) {
            if (initialData) {
                setFormData({
                    name: initialData.name || '',
                    venue: initialData.venue || '',
                    dateFrom: formatToInputDate(initialData.dateFrom || ''),
                    dateTo: formatToInputDate(initialData.dateTo || ''),
                    responsiblePerson: initialData.inCharge || initialData.responsiblePerson || '',
                    description: initialData.description || '',
                    email: initialData.email || ''
                });
            } else {
                setFormData({
                    name: '',
                    venue: '',
                    dateFrom: '',
                    dateTo: '',
                    responsiblePerson: '',
                    description: '',
                    email: ''
                });
            }
        }
    }, [open, initialData]);

    const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
        const { name, value } = e.target;
        setFormData(prev => ({ ...prev, [name]: value }));
    };

    const handleSave = () => {
        const missingFields: string[] = [];
        if (!formData.name) missingFields.push("Camp Name");
        if (!formData.venue) missingFields.push("Venue");
        if (!formData.dateFrom) missingFields.push("Date From");
        if (!formData.dateTo) missingFields.push("Date To");

        if (missingFields.length > 0) {
            toast({ 
                title: "Validation Error", 
                description: `Please fill in the required field(s): ${missingFields.join(", ")}`, 
                variant: "destructive" 
            });
            return;
        }

        const formattedData = {
            ...formData,
            dateFrom: formatToWorkflowDate(formData.dateFrom),
            dateTo: formatToWorkflowDate(formData.dateTo)
        };

        if (onSave) {
            onSave(initialData ? { ...formattedData, code: initialData.code } : formattedData);
        }
        onOpenChange(false);
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-[600px] max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle className="text-xl font-medium">{initialData ? "Edit Camp" : "Add New Camp"}</DialogTitle>
                </DialogHeader>

                <div className="grid gap-6 py-4 px-2">
                    <div className="space-y-2">
                        <Label htmlFor="name" className="text-sm font-medium">Camp Name<span className="text-blue-600 ml-1">*</span></Label>
                        <Input 
                            id="name" 
                            name="name" 
                            value={formData.name} 
                            onChange={handleChange} 
                            className="w-full"
                        />
                    </div>
                    
                    <div className="space-y-2">
                        <Label htmlFor="venue" className="text-sm font-medium">Venue<span className="text-blue-600 ml-1">*</span></Label>
                        <Input 
                            id="venue" 
                            name="venue" 
                            value={formData.venue} 
                            onChange={handleChange} 
                            className="w-full"
                        />
                    </div>

                    <div className="space-y-2">
                        <Label htmlFor="dateFrom" className="text-sm font-medium">Date From<span className="text-blue-600 ml-1">*</span></Label>
                        <Input 
                            type="date"
                            id="dateFrom" 
                            name="dateFrom" 
                            value={formData.dateFrom} 
                            onChange={handleChange} 
                            className="w-full"
                            placeholder="DD-MM-YYYY"
                        />
                    </div>

                    <div className="space-y-2">
                        <Label htmlFor="dateTo" className="text-sm font-medium">Date To<span className="text-blue-600 ml-1">*</span></Label>
                        <Input 
                            type="date"
                            id="dateTo" 
                            name="dateTo" 
                            value={formData.dateTo} 
                            onChange={handleChange} 
                            className="w-full"
                            placeholder="DD-MM-YYYY"
                        />
                    </div>

                    <div className="space-y-2">
                        <Label htmlFor="responsiblePerson" className="text-sm font-medium">Responsible Person</Label>
                        <Input 
                            id="responsiblePerson" 
                            name="responsiblePerson" 
                            value={formData.responsiblePerson} 
                            onChange={handleChange} 
                            className="w-full"
                        />
                    </div>

                    <div className="space-y-2">
                        <Label htmlFor="description" className="text-sm font-medium">Description</Label>
                        <Textarea 
                            id="description" 
                            name="description" 
                            rows={4}
                            value={formData.description} 
                            onChange={handleChange} 
                            className="w-full resize-none"
                        />
                    </div>

                    <div className="space-y-2">
                        <Label htmlFor="email" className="text-sm font-medium">Email</Label>
                        <Input 
                            id="email" 
                            name="email" 
                            type="email"
                            value={formData.email} 
                            onChange={handleChange} 
                            className="w-full"
                        />
                    </div>
                </div>

                <DialogFooter className="mt-2 sm:justify-end">
                    <Button 
                        onClick={handleSave} 
                        className="bg-blue-600 hover:bg-blue-700 text-white px-8 h-10 rounded-lg font-medium"
                    >
                        Save
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};
