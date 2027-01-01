import { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { postToWorkflow } from '@/lib/api';
import { useToast } from '@/hooks/use-toast';
import { X } from 'lucide-react';

interface RegisterPatientDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    campCode: string;
    onSaveSuccess?: () => void;
}

const GENDER_OPTIONS = ['Male', 'Female', 'Other'];
const TITLE_OPTIONS = [
    'Mr', 'Mrs', 'Miss', 'Master', 'Shri', 'Dr', 'Baby of', 'Smt', 'Kumari', 'Sister'
];

export const RegisterPatientDialog = ({ open, onOpenChange, campCode, onSaveSuccess }: RegisterPatientDialogProps) => {
    const [formData, setFormData] = useState({
        title: '',
        firstName: '',
        surname: '',
        age: '',
        email: '',
        gender: '',
        phoneNumber: '',
        address1: '',
        address2: '',
        address3: '',
        doctor: '',
        notes: ''
    });
    const [isSaving, setIsSaving] = useState(false);
    const [doctors, setDoctors] = useState<any[]>([]);
    const [isLoadingDetails, setIsLoadingDetails] = useState(false);
    const { toast } = useToast();

    useEffect(() => {
        if (open) {
            setFormData({
                title: '',
                firstName: '',
                surname: '',
                age: '',
                email: '',
                gender: '',
                phoneNumber: '',
                address1: '',
                address2: '',
                address3: '',
                doctor: '',
                notes: ''
            });
            fetchFormDetails();
        }
    }, [open]);

    const fetchFormDetails = async () => {
        setIsLoadingDetails(true);
        try {
            const { data } = await postToWorkflow<any>("wf-campregister", {
                action: "getformdetails",
                campcode: campCode
            });
            
            if (data) {
                console.log("FETCHED FORM DETAILS:", data);
                let doctorsData = [];
                
                if (Array.isArray(data)) {
                    const first = data[0] || {};
                    doctorsData = first.doctors || first.Doctors || first.Data || first.data || data;
                } else if (data.doctors || data.Doctors || data.Data || data.data) {
                    doctorsData = data.doctors || data.Doctors || data.Data || data.data;
                }
                
                // If it's a string, try parsing it
                if (typeof doctorsData === 'string') {
                    try {
                        doctorsData = JSON.parse(doctorsData);
                    } catch (e) {
                        console.error("Failed to parse doctors string", e);
                        doctorsData = [];
                    }
                }
                
                setDoctors(Array.isArray(doctorsData) ? doctorsData : []);
            }
        } catch (err) {
            console.error("Failed to fetch form details", err);
        } finally {
            setIsLoadingDetails(false);
        }
    };

    const handleChange = (name: string, value: string) => {
        setFormData(prev => ({ ...prev, [name]: value }));
    };

    const handleSave = async () => {
        const missingFields: string[] = [];
        if (!formData.title) missingFields.push("Title");
        if (!formData.firstName) missingFields.push("First Name");
        if (!formData.age) missingFields.push("Age");
        if (!formData.gender) missingFields.push("Gender");
        if (!formData.phoneNumber) missingFields.push("Phone Number");
        if (!formData.address1) missingFields.push("Address 1");
        if (!formData.doctor) missingFields.push("Doctor");

        if (missingFields.length > 0) {
            toast({ 
                title: "Validation Error", 
                description: `Please fill in the required field(s): ${missingFields.join(", ")}`, 
                variant: "destructive" 
            });
            return;
        }

        setIsSaving(true);
        try {
            // Find selected doctor details
            const selectedDoctor = doctors.find(doc => {
                const id = doc.id || doc.ID || doc.doctor_id || doc.DoctorID;
                return String(id) === String(formData.doctor);
            });

            const doctorName = selectedDoctor ? (selectedDoctor.name || selectedDoctor.Name || selectedDoctor.doctor_name || selectedDoctor.DoctorName) : '';
            const networkId = selectedDoctor ? (selectedDoctor.id || selectedDoctor.ID || selectedDoctor.doctor_id || selectedDoctor.DoctorID || selectedDoctor.network_id || selectedDoctor.NetworkID) : '';

            const payload = {
                action: "save",
                ...formData,
                doctorName,
                networkid: networkId,
                campcode: campCode
            };
            
            const { error } = await postToWorkflow("wf-campregistercamppatientaftersave", payload);

            if (error) {
                toast({ title: "Error", description: error, variant: "destructive" });
                return;
            }

            toast({ title: "Success", description: "Patient registered successfully" });
            if (onSaveSuccess) onSaveSuccess();
            onOpenChange(false);
        } catch (err: any) {
            console.error(err);
            toast({ title: "Error", description: "Failed to register patient", variant: "destructive" });
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-[800px] p-0 border-none rounded-2xl shadow-2xl overflow-hidden bg-white h-[90vh] flex flex-col">
                {/* Header */}
                <DialogHeader className="px-8 py-5 border-b border-border/50 flex flex-row items-center justify-between shrink-0">
                    <DialogTitle className="text-lg font-semibold text-foreground">Register Camp Patient</DialogTitle>
                </DialogHeader>

                {/* Form Content */}
                <div className="flex-1 overflow-y-auto px-8 py-6 space-y-6 scrollbar-thin">
                    <div className="grid grid-cols-1 gap-y-6">
                        {/* Title */}
                        <div className="space-y-2">
                            <Label className="text-sm font-medium">Title<span className="text-destructive ml-1">*</span></Label>
                            <Select value={formData.title} onValueChange={(val) => handleChange('title', val)}>
                                <SelectTrigger className="w-full h-11">
                                    <SelectValue placeholder="Select" />
                                </SelectTrigger>
                                <SelectContent>
                                    {TITLE_OPTIONS.map(opt => (
                                        <SelectItem key={opt} value={opt}>{opt}</SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>

                        {/* First Name */}
                        <div className="space-y-2">
                            <Label className="text-sm font-medium">First Name<span className="text-destructive ml-1">*</span></Label>
                            <Input 
                                value={formData.firstName}
                                onChange={(e) => handleChange('firstName', e.target.value)}
                                className="h-11"
                            />
                        </div>

                        {/* Surname */}
                        <div className="space-y-2">
                            <Label className="text-sm font-medium">Surname</Label>
                            <Input 
                                value={formData.surname}
                                onChange={(e) => handleChange('surname', e.target.value)}
                                className="h-11"
                            />
                        </div>

                        {/* Age */}
                        <div className="space-y-2">
                            <Label className="text-sm font-medium">Age<span className="text-destructive ml-1">*</span></Label>
                            <Input 
                                type="number"
                                value={formData.age}
                                onChange={(e) => handleChange('age', e.target.value)}
                                className="h-11"
                            />
                        </div>

                        {/* Email */}
                        <div className="space-y-2">
                            <Label className="text-sm font-medium">Email</Label>
                            <Input 
                                type="email"
                                value={formData.email}
                                onChange={(e) => handleChange('email', e.target.value)}
                                className="h-11"
                            />
                        </div>

                        {/* Gender */}
                        <div className="space-y-2">
                            <Label className="text-sm font-medium">Gender<span className="text-destructive ml-1">*</span></Label>
                            <Select value={formData.gender} onValueChange={(val) => handleChange('gender', val)}>
                                <SelectTrigger className="w-full h-11">
                                    <SelectValue placeholder="Select" />
                                </SelectTrigger>
                                <SelectContent>
                                    {GENDER_OPTIONS.map(opt => (
                                        <SelectItem key={opt} value={opt}>{opt}</SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>

                        {/* Phone Number */}
                        <div className="space-y-2">
                            <Label className="text-sm font-medium">Phone Number<span className="text-destructive ml-1">*</span></Label>
                            <Input 
                                type="tel"
                                value={formData.phoneNumber}
                                onChange={(e) => handleChange('phoneNumber', e.target.value)}
                                className="h-11"
                            />
                        </div>

                        {/* Address Line 1 */}
                        <div className="space-y-2">
                            <Label className="text-sm font-medium">Address Line 1<span className="text-destructive ml-1">*</span></Label>
                            <Input 
                                value={formData.address1}
                                onChange={(e) => handleChange('address1', e.target.value)}
                                className="h-11"
                            />
                        </div>

                        {/* Address Line 2 */}
                        <div className="space-y-2">
                            <Label className="text-sm font-medium">Address Line 2</Label>
                            <Input 
                                value={formData.address2}
                                onChange={(e) => handleChange('address2', e.target.value)}
                                className="h-11"
                            />
                        </div>

                        {/* Address Line 3 */}
                        <div className="space-y-2">
                            <Label className="text-sm font-medium">Address Line 3</Label>
                            <Input 
                                value={formData.address3}
                                onChange={(e) => handleChange('address3', e.target.value)}
                                className="h-11"
                            />
                        </div>

                        {/* Doctor */}
                        <div className="space-y-2">
                            <Label className="text-sm font-medium">Doctor<span className="text-destructive ml-1">*</span></Label>
                            <Select value={formData.doctor} onValueChange={(val) => handleChange('doctor', val)}>
                                <SelectTrigger className="w-full h-11">
                                    <SelectValue placeholder={isLoadingDetails ? "Loading..." : "Select"} />
                                </SelectTrigger>
                                <SelectContent>
                                    {doctors.map((doc, idx) => {
                                        const name = doc.name || doc.Name || doc.doctor_name || doc.DoctorName || String(doc);
                                        const id = doc.id || doc.ID || doc.doctor_id || doc.DoctorID || name;
                                        return (
                                            <SelectItem key={id + idx} value={id}>{name}</SelectItem>
                                        );
                                    })}
                                </SelectContent>
                            </Select>
                        </div>

                        {/* Notes */}
                        <div className="space-y-2 pb-6">
                            <Label className="text-sm font-medium">Notes</Label>
                            <Textarea 
                                value={formData.notes}
                                onChange={(e) => handleChange('notes', e.target.value)}
                                className="min-h-[100px] resize-none"
                                placeholder="Add any additional notes here..."
                            />
                        </div>
                    </div>
                </div>

                {/* Footer */}
                <DialogFooter className="px-8 py-5 border-t border-border/50 bg-gray-50/50 flex items-center justify-end gap-3 shrink-0">
                    <Button
                        variant="outline"
                        onClick={() => onOpenChange(false)}
                        disabled={isSaving}
                        className="text-blue-600 border-blue-600/30 hover:bg-blue-600/8 hover:border-blue-600 hover:text-blue-600 h-11 px-6 text-sm font-medium bg-transparent rounded-lg"
                    >
                        Cancel
                    </Button>
                    <Button
                        onClick={handleSave}
                        disabled={isSaving}
                        className="bg-blue-600 hover:bg-blue-700 text-white px-8 h-11 text-sm font-semibold border-none rounded-lg"
                    >
                        {isSaving ? "Saving..." : "Save"}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};
