import React, { useState, useEffect, useRef } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogClose } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { postToWorkflow, readLoggedInUserEmail } from '@/lib/api';
import { useToast } from '@/hooks/use-toast';
import { Loader2, User, Award } from "lucide-react";
import { cn } from '@/lib/utils';

interface DoctorRegistrationEditDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onSuccess?: () => void;
    recordData: any; // The record to edit
}

const DoctorRegistrationEditDialog: React.FC<DoctorRegistrationEditDialogProps> = ({ open, onOpenChange, onSuccess, recordData }) => {
    const { toast } = useToast();
    const [isSaving, setIsSaving] = useState(false);
    const [activeTab, setActiveTab] = useState("personal");

    // Form state
    const [formData, setFormData] = useState({
        rowID: '',
        DoctorID: '',
        Name: '',
        PhoneNumber: '',
        Email: '',
        Department: '',
        ConsultationType: '',
        ConsultationFee: '',
        RefID: '',
        NFC_UID: '',
        Specialization: '',
        Qualifications: '',
        Description: '',
        Rating: '',
        Experience: ''
    });

    const isMountedRef = useRef(true);

    useEffect(() => {
        isMountedRef.current = true;
        return () => {
            isMountedRef.current = false;
        };
    }, []);

    useEffect(() => {
        if (open && recordData) {
            setFormData({
                rowID: recordData.rowID || '',
                DoctorID: recordData.id !== '-' ? recordData.id : '',
                Name: recordData.name !== '-' ? recordData.name : '',
                PhoneNumber: recordData.phone !== '-' ? recordData.phone : '',
                Email: recordData.email !== '-' ? recordData.email : '',
                Department: recordData.medDep !== '-' ? recordData.medDep : '',
                ConsultationType: recordData.consultType !== '-' ? recordData.consultType : '',
                ConsultationFee: recordData.raw?.ConsultationFee || '',
                RefID: recordData.raw?.RefID || '',
                NFC_UID: recordData.raw?.NFC_UID || '',
                Specialization: recordData.spec !== '-' ? recordData.spec : '',
                Qualifications: recordData.qual !== '-' ? recordData.qual : '',
                Description: recordData.desc !== '-' ? recordData.desc : '',
                Rating: recordData.raw?.Rating || '',
                Experience: recordData.raw?.Experience || ''
            });
            setActiveTab("personal");
        }
    }, [open, recordData]);

    const handleSave = async () => {
        if (!formData.Name || !formData.PhoneNumber) {
            toast({
                title: "Missing fields",
                description: "Name and Phone Number are required fields.",
                variant: "destructive"
            });
            // Switch to personal tab if they missed something there
            setActiveTab("personal");
            return;
        }

        setIsSaving(true);
        try {
            const SUBMIT_WORKFLOW_ID = 'wf-hmscore-doctorregistration';
            
            const payload: any = {
                vizkey: "",
                vizfield: "viz",
                vizmode: "edit",
                vizcol: "viz",
                submitBtn: "Primary_update",
                rowID: formData.rowID,
                app_filter: recordData.orgId ? `OrganizationID::${recordData.orgId}` : "",
                app_search: ""
            };

            const dataFields = {
                Name: formData.Name,
                Email: formData.Email,
                "Consultation Type": formData.ConsultationType,
                "Phone Number": formData.PhoneNumber,
                Department: formData.Department,
                "Consultation Fee": formData.ConsultationFee,
                "Doctor Image": "",
                Specialization: formData.Specialization,
                Qualifications: formData.Qualifications,
                Description: formData.Description,
                Rating: formData.Rating,
                Experience: formData.Experience,
                ConsultationType: formData.ConsultationType,
                PhoneNumber: formData.PhoneNumber,
                ConsultationFee: formData.ConsultationFee,
                FileUpload: ""
            };

            Object.entries(dataFields).forEach(([key, value]) => {
                if (value !== "" && value !== null && value !== undefined) {
                    payload[key] = value;
                }
            });

            const { error } = await postToWorkflow<any>(
                SUBMIT_WORKFLOW_ID,
                payload
            );

            if (error) {
                toast({
                    title: "Failed to update",
                    description: error,
                    variant: "destructive"
                });
                return;
            }

            toast({
                title: "Success",
                description: "Doctor registration updated successfully.",
            });
            
            if (onSuccess) onSuccess();
            onOpenChange(false);
            
        } catch (err: any) {
            console.error("Save error:", err);
            toast({
                title: "Error",
                description: err.message || "An unexpected error occurred",
                variant: "destructive"
            });
        } finally {
            if (isMountedRef.current) {
                setIsSaving(false);
            }
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-[700px] p-0 overflow-hidden bg-white">
                <DialogHeader className="px-6 py-4 border-b border-border bg-slate-50/50">
                    <DialogTitle className="text-lg font-semibold text-slate-800">
                        Doctor Registration
                    </DialogTitle>
                </DialogHeader>

                <div className="p-0">
                    <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
                        <div className="px-6 pt-4 border-b border-border flex justify-center">
                            <TabsList className="bg-transparent h-12 p-0 w-auto">
                                <TabsTrigger 
                                    value="personal" 
                                    className="data-[state=active]:border-b-2 data-[state=active]:border-coral data-[state=active]:text-coral data-[state=active]:shadow-none rounded-none bg-transparent px-6 font-semibold text-slate-500 h-12"
                                >
                                    <User className="w-4 h-4 mr-2" />
                                    Personal
                                </TabsTrigger>
                                <TabsTrigger 
                                    value="professional" 
                                    className="data-[state=active]:border-b-2 data-[state=active]:border-coral data-[state=active]:text-coral data-[state=active]:shadow-none rounded-none bg-transparent px-6 font-semibold text-slate-500 h-12"
                                >
                                    <Award className="w-4 h-4 mr-2" />
                                    Professional Credentials
                                </TabsTrigger>
                            </TabsList>
                        </div>
                        
                        <div className="p-6 h-[400px] overflow-y-auto">
                            <TabsContent value="personal" className="m-0 mt-2">
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-6">
                                    <div className="space-y-2">
                                        <Label htmlFor="name" className="text-[13px] font-semibold text-slate-700">Name</Label>
                                        <Input 
                                            id="name"
                                            className="h-10 border-slate-200"
                                            value={formData.Name}
                                            onChange={(e) => setFormData({...formData, Name: e.target.value})}
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <Label htmlFor="phone" className="text-[13px] font-semibold text-slate-700">Phone Number <span className="text-red-500">*</span></Label>
                                        <Input 
                                            id="phone"
                                            className="h-10 border-slate-200 bg-slate-50 text-slate-500 cursor-not-allowed"
                                            value={formData.PhoneNumber}
                                            onChange={(e) => setFormData({...formData, PhoneNumber: e.target.value})}
                                            disabled
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <Label htmlFor="email" className="text-[13px] font-semibold text-slate-700">Email</Label>
                                        <Input 
                                            id="email"
                                            className="h-10 border-slate-200 bg-slate-50 text-slate-500 cursor-not-allowed"
                                            value={formData.Email}
                                            onChange={(e) => setFormData({...formData, Email: e.target.value})}
                                            disabled
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <Label htmlFor="department" className="text-[13px] font-semibold text-slate-700">Department</Label>
                                        <Input 
                                            id="department"
                                            className="h-10 border-slate-200"
                                            value={formData.Department}
                                            onChange={(e) => setFormData({...formData, Department: e.target.value})}
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <Label htmlFor="consultationType" className="text-[13px] font-semibold text-slate-700">Consultation Type</Label>
                                        <Input 
                                            id="consultationType"
                                            className="h-10 border-slate-200"
                                            value={formData.ConsultationType}
                                            onChange={(e) => setFormData({...formData, ConsultationType: e.target.value})}
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <Label htmlFor="consultationFee" className="text-[13px] font-semibold text-slate-700">Consultation Fee</Label>
                                        <Input 
                                            id="consultationFee"
                                            className="h-10 border-slate-200"
                                            value={formData.ConsultationFee}
                                            onChange={(e) => setFormData({...formData, ConsultationFee: e.target.value})}
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <Label htmlFor="refId" className="text-[13px] font-semibold text-slate-700">RefID</Label>
                                        <Input 
                                            id="refId"
                                            className="h-10 border-slate-200"
                                            value={formData.RefID}
                                            onChange={(e) => setFormData({...formData, RefID: e.target.value})}
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <Label htmlFor="nfcUid" className="text-[13px] font-semibold text-slate-700">NFC_UID</Label>
                                        <Input 
                                            id="nfcUid"
                                            className="h-10 border-slate-200"
                                            value={formData.NFC_UID}
                                            onChange={(e) => setFormData({...formData, NFC_UID: e.target.value})}
                                        />
                                    </div>
                                    <div className="col-span-1 sm:col-span-2 space-y-2">
                                        <Label className="text-[13px] font-semibold text-slate-700">Upload Doctor Image</Label>
                                        <div className="border-2 border-dashed border-border hover:bg-muted/50 rounded-md p-8 text-center text-sm text-slate-500 cursor-pointer transition-colors">
                                            Drag it or Click here
                                        </div>
                                    </div>
                                </div>
                            </TabsContent>
                            <TabsContent value="professional" className="m-0 mt-2">
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-6">
                                    <div className="space-y-2">
                                        <Label htmlFor="specialization" className="text-[13px] font-semibold text-slate-700">Specialization</Label>
                                        <Input 
                                            id="specialization"
                                            className="h-10 border-slate-200"
                                            value={formData.Specialization}
                                            onChange={(e) => setFormData({...formData, Specialization: e.target.value})}
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <Label htmlFor="qualifications" className="text-[13px] font-semibold text-slate-700">Qualifications</Label>
                                        <Input 
                                            id="qualifications"
                                            className="h-10 border-slate-200"
                                            value={formData.Qualifications}
                                            onChange={(e) => setFormData({...formData, Qualifications: e.target.value})}
                                        />
                                    </div>
                                    <div className="col-span-1 sm:col-span-2 space-y-2">
                                        <Label htmlFor="description" className="text-[13px] font-semibold text-slate-700">Description</Label>
                                        <Textarea 
                                            id="description"
                                            className="min-h-[100px] border-slate-200"
                                            value={formData.Description}
                                            onChange={(e) => setFormData({...formData, Description: e.target.value})}
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <Label htmlFor="rating" className="text-[13px] font-semibold text-slate-700">Rating</Label>
                                        <Input 
                                            id="rating"
                                            className="h-10 border-slate-200"
                                            value={formData.Rating}
                                            onChange={(e) => setFormData({...formData, Rating: e.target.value})}
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <Label htmlFor="experience" className="text-[13px] font-semibold text-slate-700">Experience</Label>
                                        <Input 
                                            id="experience"
                                            className="h-10 border-slate-200"
                                            value={formData.Experience}
                                            onChange={(e) => setFormData({...formData, Experience: e.target.value})}
                                        />
                                    </div>
                                </div>
                            </TabsContent>
                        </div>
                    </Tabs>
                </div>

                <DialogFooter className="px-6 py-4 border-t border-border bg-slate-50/50 flex sm:justify-end gap-2">
                    <DialogClose asChild>
                        <Button 
                            type="button" 
                            variant="outline" 
                            className="btn-coral-outline min-w-[100px] text-sm h-9"
                        >
                            Cancel
                        </Button>
                    </DialogClose>
                    <Button 
                        type="button" 
                        onClick={handleSave}
                        disabled={isSaving}
                        className="btn-coral min-w-[100px] text-sm h-9 flex items-center justify-center gap-2"
                    >
                        {isSaving && <Loader2 className="h-4 w-4 animate-spin" />}
                        Update
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};

export default DoctorRegistrationEditDialog;
