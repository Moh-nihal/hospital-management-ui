import React, { useState, useEffect, useRef } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogClose } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { postToWorkflow, readLoggedInUserEmail } from '@/lib/api';
import { useToast } from '@/hooks/use-toast';
import { Loader2 } from "lucide-react";

interface AddAvailabilityDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onSuccess?: () => void;
}

type DoctorRecord = {
    id: string;
    name: string;
};

const TIME_OPTIONS = Array.from({ length: 24 * 4 }).map((_, idx) => {
    const totalMinutes = idx * 15;
    const hours24 = Math.floor(totalMinutes / 60);
    const mins = totalMinutes % 60;
    
    const valueHour = hours24.toString().padStart(2, '0');
    const valueMin = mins.toString().padStart(2, '0');
    const value = `${valueHour}:${valueMin}`;

    const ampm = hours24 >= 12 ? 'PM' : 'AM';
    const hours12 = hours24 % 12 || 12;
    const displayHour = hours12.toString().padStart(2, '0');
    const displayTime = `${displayHour}:${valueMin} ${ampm}`;

    return { value, label: displayTime };
});

const AddAvailabilityDialog: React.FC<AddAvailabilityDialogProps> = ({ open, onOpenChange, onSuccess }) => {
    const { toast } = useToast();
    const [doctors, setDoctors] = useState<DoctorRecord[]>([]);
    const [isLoadingDoctors, setIsLoadingDoctors] = useState(false);
    const [isSaving, setIsSaving] = useState(false);

    // Form state
    const [formData, setFormData] = useState({
        doctorId: '',
        weekday: '',
        startTime: '',
        endTime: '',
        slotDuration: '',
        capacity: '',
        allowWalkins: '',
        status: ''
    });

    const isMountedRef = useRef(true);

    useEffect(() => {
        isMountedRef.current = true;
        return () => {
            isMountedRef.current = false;
        };
    }, []);

    useEffect(() => {
        if (open && doctors.length === 0) {
            fetchDoctors();
        }
    }, [open]);

    const fetchDoctors = async () => {
        setIsLoadingDoctors(true);
        try {
            const payload = {
                action: "getfulldetails",
                userEmail: readLoggedInUserEmail(),
            };

            const { data, error } = await postToWorkflow<any>(
                'wf-hms-doctorregistration',
                payload
            );

            if (!isMountedRef.current) return;

            if (error) {
                toast({
                    title: "Error fetching doctors",
                    description: error,
                    variant: "destructive"
                });
                return;
            }

            let parsed: any[] = [];
            if (!data) {
                parsed = [];
            } else if (typeof data === 'string') {
                try {
                    const res = JSON.parse(data);
                    parsed = Array.isArray(res) ? res : [res];
                } catch (e) {
                    console.error("Parse error:", e);
                }
            } else if (Array.isArray(data)) {
                if (data.length === 1 && typeof data[0]?.Data === 'string' && !data[0]?.NetworkName && !data[0]?.Name) {
                    try {
                        const inner = JSON.parse(data[0].Data);
                        if (Array.isArray(inner)) parsed = inner;
                        else parsed = data;
                    } catch {
                        parsed = data;
                    }
                } else {
                    parsed = data;
                }
            } else if (typeof data === 'object') {
                const rawString = typeof data.data === 'string' ? data.data : (typeof data.Data === 'string' ? data.Data : null);
                if (rawString) {
                    try {
                        const res = JSON.parse(rawString);
                        parsed = Array.isArray(res) ? res : [res];
                    } catch (e) {
                        console.error("Parse error:", e);
                    }
                } else if (Array.isArray(data.data)) {
                    parsed = data.data;
                } else if (Array.isArray(data.Data)) {
                    parsed = data.Data;
                } else {
                    parsed = [data];
                }
            }

            const mappedDoctors = parsed
                .filter((item: any) => {
                    if (!item || typeof item !== 'object') return false;
                    const hasId = Boolean(
                        item.NetworkRegistrationID !== undefined ||
                        item.NetworkReferenceID !== undefined ||
                        item.DoctorID ||
                        item.doctorid ||
                        item.RegistrationID ||
                        item.rowID
                    );
                    const hasName = Boolean(
                        (item.NetworkName || item.Name || item.DoctorName || item.doctorname || item.FullName || item.NetworkSurname)?.trim()
                    );
                    return hasId && hasName;
                })
                .map((item: any) => {
                    const rawId = (item.NetworkRegistrationID !== undefined && item.NetworkRegistrationID !== null && item.NetworkRegistrationID !== 0 && item.NetworkRegistrationID !== '0')
                        ? item.NetworkRegistrationID
                        : (item.DoctorID || item.doctorid || item.RegistrationID || item.NetworkRegistrationID || item.rowID);
                    const id = String(rawId ?? item.rowID ?? '');
                    const name = (item.NetworkName || item.Name || item.DoctorName || item.doctorname || item.FullName || item.NetworkSurname || '').trim();
                    return { id, name };
                });

            // Deduplicate by id
            const seenIds = new Set<string>();
            const uniqueDoctors: DoctorRecord[] = [];
            for (const doc of mappedDoctors) {
                if (doc.id && !seenIds.has(doc.id)) {
                    seenIds.add(doc.id);
                    uniqueDoctors.push(doc);
                }
            }
            
            setDoctors(uniqueDoctors);

        } catch (err: any) {
            console.error("Failed to fetch doctors:", err);
            toast({
                title: "Error fetching doctors",
                description: err.message,
                variant: "destructive"
            });
        } finally {
            if (isMountedRef.current) {
                setIsLoadingDoctors(false);
            }
        }
    };

    const handleSave = async () => {
        const missingFields = [];
        if (!formData.doctorId) missingFields.push("Doctor Name");
        if (!formData.weekday) missingFields.push("Weekday");
        if (!formData.startTime) missingFields.push("Start Time");
        if (!formData.endTime) missingFields.push("End Time");
        if (!formData.status) missingFields.push("Status");

        if (missingFields.length > 0) {
            toast({
                title: "Missing required fields",
                description: `Please fill in: ${missingFields.join(", ")}.`,
                variant: "destructive"
            });
            return;
        }

        setIsSaving(true);
        try {
            // Main Doctor Availability workflow handles adding records too
            const SUBMIT_WORKFLOW_ID = 'wf-hms-doctoravailability';
            
            const formatTime12Hr = (time24: string) => {
                if (!time24) return "";
                const [hours, minutes] = time24.split(":");
                if (!hours || !minutes) return time24;
                let h = parseInt(hours, 10);
                const ampm = h >= 12 ? 'PM' : 'AM';
                h = h % 12;
                h = h ? h : 12; 
                const hStr = h < 10 ? `0${h}` : `${h}`;
                return `${hStr}:${minutes} ${ampm}`;
            };

            const selectedDoctor = doctors.find(doc => doc.id === formData.doctorId);
            const doctorName = selectedDoctor ? selectedDoctor.name : '';

            const payload = {
                action: "save",
                userEmail: readLoggedInUserEmail(),
                DoctorID: formData.doctorId,
                DoctorName: doctorName,
                Weekday: formData.weekday,
                StartTime: formatTime12Hr(formData.startTime),
                EndTime: formatTime12Hr(formData.endTime),
                SlotDurationMinutes: formData.slotDuration,
                CapacityPerSlot: formData.capacity,
                AllowWalkins: formData.allowWalkins,
                Status: formData.status
            };

            const { error } = await postToWorkflow<any>(
                SUBMIT_WORKFLOW_ID,
                payload
            );

            if (error) {
                toast({
                    title: "Failed to save",
                    description: error,
                    variant: "destructive"
                });
                return;
            }

            toast({
                title: "Success",
                description: "Doctor availability added successfully.",
            });
            
            if (onSuccess) onSuccess();
            onOpenChange(false);
            
            // Reset form
            setFormData({
                doctorId: '',
                weekday: '',
                startTime: '',
                endTime: '',
                slotDuration: '',
                capacity: '',
                allowWalkins: '',
                status: ''
            });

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

    const weekdays = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-[700px] p-0 overflow-hidden bg-white">
                <DialogHeader className="px-6 py-4 border-b border-border bg-slate-50/50">
                    <DialogTitle className="text-lg font-semibold text-slate-800">
                        Doctor availability
                    </DialogTitle>
                </DialogHeader>

                <div className="p-6 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-6">
                    {/* Doctor Name */}
                    <div className="space-y-2">
                        <Label htmlFor="doctorName" className="text-[13px] font-semibold text-slate-700">Doctor Name<span className="text-red-500 ml-1">*</span></Label>
                        <Select 
                            value={formData.doctorId} 
                            onValueChange={(val) => setFormData({...formData, doctorId: val})}
                            disabled={isLoadingDoctors}
                        >
                            <SelectTrigger className="h-10 border-slate-200">
                                <SelectValue placeholder={isLoadingDoctors ? "Loading doctors..." : "Select"} />
                            </SelectTrigger>
                            <SelectContent>
                                {doctors.map((doc) => (
                                    <SelectItem key={doc.id} value={doc.id}>
                                        {doc.name}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>

                    {/* Weekday */}
                    <div className="space-y-2">
                        <Label htmlFor="weekday" className="text-[13px] font-semibold text-slate-700">Weekday<span className="text-red-500 ml-1">*</span></Label>
                        <Select 
                            value={formData.weekday} 
                            onValueChange={(val) => setFormData({...formData, weekday: val})}
                        >
                            <SelectTrigger className="h-10 border-slate-200">
                                <SelectValue placeholder="Select" />
                            </SelectTrigger>
                            <SelectContent>
                                {weekdays.map(day => (
                                    <SelectItem key={day} value={day}>{day}</SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>

                    {/* Start Time */}
                    <div className="space-y-2">
                        <Label htmlFor="startTime" className="text-[13px] font-semibold text-slate-700">Start Time<span className="text-red-500 ml-1">*</span></Label>
                        <Select 
                            value={formData.startTime} 
                            onValueChange={(val) => setFormData({...formData, startTime: val})}
                        >
                            <SelectTrigger className="h-10 border-slate-200">
                                <SelectValue placeholder="Select time" />
                            </SelectTrigger>
                            <SelectContent className="max-h-[240px]">
                                {TIME_OPTIONS.map((time) => (
                                    <SelectItem key={time.value} value={time.value}>
                                        {time.label}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>

                    {/* End Time */}
                    <div className="space-y-2">
                        <Label htmlFor="endTime" className="text-[13px] font-semibold text-slate-700">End Time<span className="text-red-500 ml-1">*</span></Label>
                        <Select 
                            value={formData.endTime} 
                            onValueChange={(val) => setFormData({...formData, endTime: val})}
                        >
                            <SelectTrigger className="h-10 border-slate-200">
                                <SelectValue placeholder="Select time" />
                            </SelectTrigger>
                            <SelectContent className="max-h-[240px]">
                                {TIME_OPTIONS.map((time) => (
                                    <SelectItem key={time.value} value={time.value}>
                                        {time.label}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>

                    {/* Slot Duration */}
                    <div className="space-y-2">
                        <Label htmlFor="slotDuration" className="text-[13px] font-semibold text-slate-700">Slot Duration Minutes</Label>
                        <Input 
                            id="slotDuration"
                            type="number" 
                            className="h-10 border-slate-200"
                            value={formData.slotDuration}
                            onChange={(e) => setFormData({...formData, slotDuration: e.target.value})}
                        />
                    </div>

                    {/* Capacity Per Slot */}
                    <div className="space-y-2">
                        <Label htmlFor="capacity" className="text-[13px] font-semibold text-slate-700">Capacity Per Slot</Label>
                        <Input 
                            id="capacity"
                            type="number" 
                            className="h-10 border-slate-200"
                            value={formData.capacity}
                            onChange={(e) => setFormData({...formData, capacity: e.target.value})}
                        />
                    </div>

                    {/* Allow Walkins */}
                    <div className="space-y-2">
                        <Label htmlFor="allowWalkins" className="text-[13px] font-semibold text-slate-700">AllowWalkins</Label>
                        <Select 
                            value={formData.allowWalkins} 
                            onValueChange={(val) => setFormData({...formData, allowWalkins: val})}
                        >
                            <SelectTrigger className="h-10 border-slate-200">
                                <SelectValue placeholder="Select" />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="Yes">Yes</SelectItem>
                                <SelectItem value="No">No</SelectItem>
                            </SelectContent>
                        </Select>
                    </div>

                    {/* Status */}
                    <div className="space-y-2">
                        <Label htmlFor="status" className="text-[13px] font-semibold text-slate-700">Status<span className="text-red-500 ml-1">*</span></Label>
                        <Select 
                            value={formData.status} 
                            onValueChange={(val) => setFormData({...formData, status: val})}
                        >
                            <SelectTrigger className="h-10 border-slate-200">
                                <SelectValue placeholder="Select" />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="Active">Active</SelectItem>
                                <SelectItem value="In-Active">In-Active</SelectItem>
                            </SelectContent>
                        </Select>
                    </div>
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
                        Save
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};

export default AddAvailabilityDialog;
