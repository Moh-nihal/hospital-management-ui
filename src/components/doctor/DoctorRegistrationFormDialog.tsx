import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { format, isValid, parse } from 'date-fns';
import { Award, Calendar as CalendarIcon, ChevronRight, Stethoscope, Trash2, Upload, User, Sparkles, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import {
    doctorRecordToFormValues,
    fetchDoctorRegistrationForEdit,
    saveDoctorRegistration,
    type DoctorRegistrationFormValues,
} from '@/lib/doctorRegistrationWorkflow';
import { cn } from '@/lib/utils';
import { WORKFLOW_TRIGGER_URL } from '@/config';
import { ensurePatient360MultipartWorkflowBearerToken } from '@/lib/patient360VisitMultipartWorkflow';

export type { DoctorRegistrationFormValues };

const emptyForm = (): DoctorRegistrationFormValues => ({
    FullName: '',
    Gender: '',
    Phone: '',
    Age: '',
    Email: '',
    DateOfBirth: '',
    UserType: 'Doctor',
    AddressLine1: '',
    AddressLine2: '',
    City: '',
    State: '',
    PinCode: '',
    Nationality: '',
    MedicalRegNumber: '',
    Specialization: '',
    LicenseValidityTillDate: '',
    SubSpecialties: '',
    Department: '',
    EducationalQualification: '',
    Experinces: '',
    ConsultationFee: '',
    Rating: '',
    DoctorImage: '',
    Bio: '',
    isImageDeleted: 'no',
});

export const DEPARTMENTS = [
    'General Medicine',
    'General Surgery',
    'Pediatrics',
    'Gynecology & Obstetrics',
    'Orthopedics',
    'Cardiology',
    'Neurology',
    'Dermatology',
    'Ophthalmology',
    'ENT (Ear, Nose, Throat)',
    'Dentistry',
    'Psychiatry',
    'Radiology',
    'Anesthesiology',
    'Emergency Medicine',
    'Oncology',
    'Urology',
    'Nephrology',
    'Gastroenterology',
];

type DoctorRegistrationFormDialogProps = {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onSaved?: () => void;
    /** When set, form opens in edit mode and loads details via `editMode` + `rowID` on the doctor registration workflow. */
    editRowId?: string | null;
    docMail?: string | null;
};

function FieldLabel({
    htmlFor,
    children,
    required,
}: {
    htmlFor?: string;
    children: ReactNode;
    required?: boolean;
}) {
    return (
        <Label htmlFor={htmlFor} className="registration-form-label">
            {children}
            {required ? <span className="text-destructive"> *</span> : null}
        </Label>
    );
}

type DateFieldKind = 'dob' | 'license';

function parseStoredDate(value: string, kind: DateFieldKind): Date | undefined {
    const trimmed = value.trim();
    if (!trimmed) return undefined;
    const primary = kind === 'dob' ? 'dd-MM-yyyy' : 'dd/MM/yyyy';
    const alternate = kind === 'dob' ? 'dd/MM/yyyy' : 'dd-MM-yyyy';
    for (const pattern of [primary, alternate]) {
        try {
            const d = parse(trimmed, pattern, new Date());
            if (isValid(d)) return d;
        } catch {
            /* ignore */
        }
    }
    return undefined;
}

function FormDatePicker({
    id,
    label,
    value,
    onChange,
    kind,
}: {
    id: string;
    label: ReactNode;
    value: string;
    onChange: (v: string) => void;
    kind: DateFieldKind;
}) {
    const [open, setOpen] = useState(false);
    const pattern = kind === 'dob' ? 'dd-MM-yyyy' : 'dd/MM/yyyy';
    const placeholder = kind === 'dob' ? 'DD-MM-YYYY' : 'DD/MM/YYYY';

    const selected = useMemo(() => parseStoredDate(value, kind), [value, kind]);

    const displayText =
        selected != null ? format(selected, pattern) : value.trim() ? value.trim() : placeholder;

    const handleSelect = (d: Date | undefined) => {
        if (!d) return;
        onChange(format(d, pattern));
        setOpen(false);
    };

    return (
        <div className="space-y-2">
            {label}
            <Popover open={open} onOpenChange={setOpen}>
                <PopoverTrigger asChild>
                    <Button
                        id={id}
                        type="button"
                        variant="outline"
                        onKeyDown={(e) => {
                            if (e.key === 'Backspace' || e.key === 'Delete') {
                                e.preventDefault();
                                onChange('');
                            }
                        }}
                        className={cn(
                            'h-10 w-full justify-start text-left rounded-md border-input font-normal relative pr-8',
                            !selected && !value.trim() && 'text-muted-foreground',
                        )}
                    >
                        <CalendarIcon className="mr-2 h-4 w-4 shrink-0 opacity-70" />
                        <span className="flex-1 truncate">{displayText}</span>
                        {value.trim() && (
                            <div 
                                role="button"
                                tabIndex={0}
                                title="Clear date"
                                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 hover:bg-muted rounded-full"
                                onClick={(e) => {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    onChange('');
                                }}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter' || e.key === ' ') {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        onChange('');
                                    }
                                }}
                            >
                                <X className="h-3.5 w-3.5 opacity-50 hover:opacity-100" />
                            </div>
                        )}
                    </Button>
                </PopoverTrigger>
                <PopoverContent className="z-[200] w-auto p-0" align="start">
                    <Calendar
                        mode="single"
                        selected={selected}
                        onSelect={handleSelect}
                        initialFocus
                        captionLayout="dropdown"
                        fromYear={1920}
                        toYear={new Date().getFullYear() + 30}
                        classNames={{
                            caption: 'mb-1 flex justify-center px-1',
                            caption_dropdowns: 'flex flex-wrap items-center justify-center gap-2',
                            /* Native <select> is a full-size invisible overlay; visible label matches rdp-style dropdowns */
                            dropdown_month: cn(
                                'relative inline-flex h-9 min-w-[7.5rem] items-center rounded-md border border-input bg-background px-2 text-sm capitalize',
                                'has-[select:focus-visible]:ring-2 has-[select:focus-visible]:ring-ring has-[select:focus-visible]:ring-offset-2',
                            ),
                            dropdown_year: cn(
                                'relative inline-flex h-9 min-w-[5.5rem] items-center rounded-md border border-input bg-background px-2 text-sm capitalize',
                                'has-[select:focus-visible]:ring-2 has-[select:focus-visible]:ring-ring has-[select:focus-visible]:ring-offset-2',
                            ),
                            dropdown:
                                'absolute inset-0 z-[2] m-0 h-full w-full cursor-pointer appearance-none border-0 bg-transparent p-0 opacity-0',
                            caption_label: cn(
                                'pointer-events-none relative z-[1] inline-flex items-center gap-1 whitespace-nowrap text-sm font-medium text-foreground',
                            ),
                            dropdown_icon: 'ml-0.5 h-4 w-4 shrink-0 opacity-60',
                        }}
                    />
                </PopoverContent>
            </Popover>
        </div>
    );
}

interface UploadedFile {
    id: string;
    name: string;
    category: string;
    tag: string;
    base64: string;
    file: File;
}

function readFileAsDataURL(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
            if (typeof reader.result === 'string') {
                resolve(reader.result);
            } else {
                reject(new Error('Failed to read file.'));
            }
        };
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
    });
}

export function DoctorRegistrationFormDialog({
    open,
    onOpenChange,
    onSaved,
    editRowId = null,
    docMail = null,
}: DoctorRegistrationFormDialogProps) {
    const { toast } = useToast();
    const toastRef = useRef(toast);
    const onOpenChangeRef = useRef(onOpenChange);
    toastRef.current = toast;
    onOpenChangeRef.current = onOpenChange;

    const [tab, setTab] = useState('personal');
    const [form, setForm] = useState<DoctorRegistrationFormValues>(emptyForm);

    /** Auto-generate email from phone number as phonenumber@example.com */
    const [isAutoGenEmail, setIsAutoGenEmail] = useState(false);

    const handleAutoGenEmail = () => {
        const trimmedPhone = form.Phone.trim();
        if (!trimmedPhone || !/^\d{5,}$/.test(trimmedPhone)) {
            toast({
                title: 'Phone number required',
                description: 'Please enter a valid phone number in the Phone field before auto-generating an email.',
                variant: 'destructive',
            });
            return;
        }
        setField('Email', `${trimmedPhone}@example.com`);
        setIsAutoGenEmail(true);
    };

    const handleCancelAutoGenEmail = () => {
        setField('Email', '');
        setIsAutoGenEmail(false);
    };
    const [isLoadingDetail, setIsLoadingDetail] = useState(false);
    const [isSaving, setIsSaving] = useState(false);
    /** Avoid re-initializing (and clearing) the form while the dialog stays open. */
    const formInitKeyRef = useRef<string | null>(null);

    const [uploadedFiles, setUploadedFiles] = useState<UploadedFile[]>([]);
    const [imageFile, setImageFile] = useState<File | null>(null);
    const [tempFiles, setTempFiles] = useState<UploadedFile[]>([]);
    const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);
    const [isDragging, setIsDragging] = useState(false);

    const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const fileList = e.target.files;
        if (!fileList || fileList.length === 0) return;

        const newTempFiles: UploadedFile[] = [];
        for (let i = 0; i < fileList.length; i++) {
            const file = fileList[i];
            try {
                const base64 = await readFileAsDataURL(file);
                newTempFiles.push({
                    id: `${Date.now()}-${Math.random().toString(36).substring(2, 11)}`,
                    name: file.name,
                    category: 'Medical Council Registration',
                    tag: '',
                    base64,
                    file,
                });
            } catch (err) {
                console.error('Failed to read file', err);
            }
        }
        setTempFiles(newTempFiles);
        setIsUploadModalOpen(true);
        e.target.value = '';
    };

    const handleDragOver = (e: React.DragEvent) => {
        e.preventDefault();
        setIsDragging(true);
    };

    const handleDragLeave = () => {
        setIsDragging(false);
    };

    const handleDrop = async (e: React.DragEvent) => {
        e.preventDefault();
        setIsDragging(false);

        const files = e.dataTransfer.files;
        if (!files || files.length === 0) return;

        const newTempFiles: UploadedFile[] = [];
        for (let i = 0; i < files.length; i++) {
            const file = files[i];
            try {
                const base64 = await readFileAsDataURL(file);
                newTempFiles.push({
                    id: `${Date.now()}-${Math.random().toString(36).substring(2, 11)}`,
                    name: file.name,
                    category: 'Medical Council Registration',
                    tag: '',
                    base64,
                    file,
                });
            } catch (err) {
                console.error('Failed to read file', err);
            }
        }
        setTempFiles(newTempFiles);
        setIsUploadModalOpen(true);
    };

    useEffect(() => {
        if (!open) {
            formInitKeyRef.current = null;
            setIsLoadingDetail(false);
            setIsAutoGenEmail(false);
            return;
        }

        const sessionKey = editRowId?.trim() || '__add__';
        if (formInitKeyRef.current === sessionKey) {
            return;
        }
        formInitKeyRef.current = sessionKey;

        const ac = new AbortController();

        const run = async () => {
            if (!editRowId?.trim()) {
                setForm(emptyForm());
                setUploadedFiles([]);
                setImageFile(null);
                setTab('personal');
                setIsLoadingDetail(false);
                setIsAutoGenEmail(false);
                return;
            }

            setIsLoadingDetail(true);
            setForm(emptyForm());
            setUploadedFiles([]);
            setImageFile(null);

            const { record, error } = await fetchDoctorRegistrationForEdit(
                editRowId.trim(),
                ac.signal,
                docMail || undefined,
            );
            if (ac.signal.aborted) return;

            setIsLoadingDetail(false);

            if (error || !record) {
                toastRef.current({
                    title: 'Could not load doctor',
                    description: error ?? 'Doctor not found.',
                    variant: 'destructive',
                });
                onOpenChangeRef.current(false);
                return;
            }

            setForm(doctorRecordToFormValues(record));
            setTab('personal');
        };

        void run();

        return () => {
            ac.abort();
        };
    }, [open, editRowId]);

    const setField = useCallback(<K extends keyof DoctorRegistrationFormValues>(key: K, value: DoctorRegistrationFormValues[K]) => {
        setForm((prev) => {
            const next = { ...prev, [key]: value };
            if (key === 'DateOfBirth') {
                const dobVal = value as string;
                if (dobVal && dobVal.trim()) {
                    const birthDate = parseStoredDate(dobVal, 'dob');
                    if (birthDate && isValid(birthDate)) {
                        const today = new Date();
                        let age = today.getFullYear() - birthDate.getFullYear();
                        const m = today.getMonth() - birthDate.getMonth();
                        if (m < 0 || (m === 0 && today.getDate() < birthDate.getDate())) {
                            age--;
                        }
                        if (age >= 0) {
                            next.Age = String(age);
                        }
                    }
                }
            }

            return next;
        });
    }, []);

    const handleSave = async () => {
        if (!form.FullName.trim()) {
            toast({ title: 'Name required', description: 'Please enter the doctor name.', variant: 'destructive' });
            setTab('personal');
            return;
        }
        if (!form.Phone.trim()) {
            toast({ title: 'Phone required', description: 'Please enter a phone number.', variant: 'destructive' });
            setTab('personal');
            return;
        }

        if (!form.Email.trim()) {
            toast({ title: 'Email required', description: 'Please enter an email address.', variant: 'destructive' });
            setTab('personal');
            return;
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.Email.trim())) {
            toast({ title: 'Invalid email', description: 'Please enter a valid email address.', variant: 'destructive' });
            setTab('personal');
            return;
        }
        if (!form.UserType.trim()) {
            toast({ title: 'User type required', description: 'Please select a user type.', variant: 'destructive' });
            setTab('personal');
            return;
        }
        if (!form.EducationalQualification.trim()) {
            toast({ title: 'Qualification required', description: 'Please enter educational qualification.', variant: 'destructive' });
            setTab('professional');
            return;
        }
        if (!form.Department?.trim()) {
            toast({ title: 'Department required', description: 'Please select a department.', variant: 'destructive' });
            setTab('professional');
            return;
        }
        if (form.Experinces.trim()) {
            const expNum = parseFloat(form.Experinces);
            if (isNaN(expNum) || expNum < 0) {
                toast({
                    title: 'Invalid experience',
                    description: 'Experience must be a positive number.',
                    variant: 'destructive',
                });
                setTab('experience');
                return;
            }
        }

        let finalFee = form.ConsultationFee?.trim() || '';
        if (!finalFee) {
            toast({
                title: 'Consultation fee required',
                description: 'Please enter a consultation fee.',
                variant: 'destructive',
            });
            setTab('experience');
            return;
        }

        const feeNum = parseFloat(finalFee);
        const parts = finalFee.split('.');
        if (isNaN(feeNum) || feeNum <= 0 || parts.length > 2) {
            toast({
                title: 'Invalid consultation fee',
                description: 'Consultation fee must be greater than ₹0.',
                variant: 'destructive',
            });
            setTab('experience');
            return;
        }

        if (parts.length === 2 && parts[1].length > 2) {
            finalFee = `${parts[0]}.${parts[1].substring(0, 2)}`;
            setField('ConsultationFee', finalFee);
        }

        let finalRating = form.Rating?.trim() || '';
        if (finalRating) {
            const ratingNum = parseFloat(finalRating);
            const ratingParts = finalRating.split('.');
            if (isNaN(ratingNum) || ratingNum < 0 || ratingNum > 5 || ratingParts.length > 2) {
                toast({
                    title: 'Invalid rating',
                    description: 'Rating must be between 0 and 5.',
                    variant: 'destructive',
                });
                setTab('experience');
                return;
            }

            if (ratingParts.length === 2 && ratingParts[1].length > 1) {
                finalRating = `${ratingParts[0]}.${ratingParts[1].substring(0, 1)}`;
                setField('Rating', finalRating);
            }
        }

        if (isLoadingDetail || isSaving) return;

        setIsSaving(true);
        try {
            const medRegFile = uploadedFiles.find((f) => f.category === 'Medical Council Registration');
            const otherFile = uploadedFiles.find((f) => f.category === 'Degree certificates' || f.category === 'Identity proof');
            const formWithFiles = {
                ...form,
                ConsultationFee: finalFee,
                Rating: finalRating,
                MedicalCouncilRegistration: medRegFile ? medRegFile.base64 : '',
                FileUpload1: otherFile ? otherFile.base64 : '',
            };
            const { data, error } = await saveDoctorRegistration(formWithFiles, editRowId ?? null);
            if (error) {
                toast({
                    title: 'Save failed',
                    description: error,
                    variant: 'destructive',
                });
                return;
            }

            if (Array.isArray(data) && data[0]) {
                const firstItem = data[0] as Record<string, any>;
                const phoneError = firstItem.UserPhoneMessage;
                const emailError = firstItem.UserEmailMessage;

                if (phoneError || emailError) {
                    const messages = [phoneError, emailError].filter(Boolean).join(' ');
                    toast({
                        title: 'Registration failed',
                        description: messages,
                        variant: 'destructive',
                    });
                    return;
                }
            }

            if (imageFile || uploadedFiles.length > 0) {
                const tokenResult = await ensurePatient360MultipartWorkflowBearerToken();
                if ('error' in tokenResult) {
                    toast({
                        title: 'Upload warning',
                        description: `Saved doctor, but files could not be uploaded because: ${tokenResult.error}`,
                        variant: 'destructive',
                    });
                } else {
                    const token = tokenResult.token;

                    // 1. Upload Doctor Image if new image file is selected
                    if (imageFile) {
                        const imgUrl = `${WORKFLOW_TRIGGER_URL.replace(/\/+$/, '')}/wf-doctorregimagereciever`;
                        const imgFormData = new FormData();
                        imgFormData.append("name", form.FullName);
                        imgFormData.append("phone", form.Phone);
                        imgFormData.append("email", form.Email);
                        imgFormData.append("category", "Doctor Image");
                        imgFormData.append("tag", "Doctor Image");
                        imgFormData.append("upload_file[]", imageFile, imageFile.name);

                        try {
                            const res = await fetch(imgUrl, {
                                method: 'POST',
                                body: imgFormData,
                                credentials: 'include',
                                headers: {
                                    Authorization: `Bearer ${token}`,
                                },
                            });
                            if (!res.ok) {
                                const errText = await res.text().catch(() => '');
                                console.error('Failed to upload doctor image', errText);
                            }
                        } catch (err) {
                            console.error('Error uploading doctor image', err);
                        }
                    }

                    // 2. Upload Regulatory Documents
                    if (uploadedFiles.length > 0) {
                        const url = `${WORKFLOW_TRIGGER_URL.replace(/\/+$/, '')}/wf-doctordocumentreciever`;
                        const guid = typeof crypto !== 'undefined' && 'randomUUID' in crypto
                            ? crypto.randomUUID()
                            : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
                        const totalFileCount = uploadedFiles.length;

                        for (let i = 0; i < uploadedFiles.length; i++) {
                            const uf = uploadedFiles[i];
                            const currentFileIndex = i + 1;
                            const formData = new FormData();
                            formData.append("name", form.FullName);
                            formData.append("phone", form.Phone);
                            formData.append("email", form.Email);
                            formData.append("category", uf.category);
                            formData.append("tag", uf.tag);
                            formData.append("guid", guid);
                            formData.append("total_file_count", String(totalFileCount));
                            formData.append("current_file_index", String(currentFileIndex));
                            formData.append("upload_file[]", uf.file, uf.file.name);

                            try {
                                const res = await fetch(url, {
                                    method: 'POST',
                                    body: formData,
                                    credentials: 'include',
                                    headers: {
                                        Authorization: `Bearer ${token}`,
                                    },
                                });
                                if (!res.ok) {
                                    const errText = await res.text().catch(() => '');
                                    console.error(`Failed to upload file ${uf.name}`, errText);
                                }
                            } catch (err) {
                                    console.error(`Error uploading file ${uf.name}`, err);
                            }
                        }
                    }
                }
            }
            toast({
                title: 'Doctor saved',
                description: editRowId?.trim()
                    ? 'Registration was updated successfully.'
                    : 'Registration was added successfully.',
            });
            onSaved?.();
            onOpenChange(false);
        } finally {
            setIsSaving(false);
        }
    };

    const tabTriggerClass = cn(
        'inline-flex items-center gap-2 rounded-none border-b-2 border-transparent bg-transparent px-3 py-3 text-sm font-medium text-muted-foreground shadow-none',
        'data-[state=active]:border-coral data-[state=active]:text-coral data-[state=active]:shadow-none',
    );

    const scrollClass = 'max-h-[min(480px,calc(90vh-260px))] overflow-y-auto';

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent
                className={cn(
                    'flex max-h-[92vh] w-[calc(100vw-1.5rem)] max-w-4xl flex-col gap-0 overflow-hidden p-0 sm:rounded-xl',
                )}
                onPointerDownOutside={(e) => e.preventDefault()}
                onEscapeKeyDown={(e) => e.preventDefault()}
            >
                <DialogHeader className="flex-shrink-0 space-y-0 border-b border-border px-6 py-4 pr-14 text-left">
                    <div className="flex items-center justify-between gap-4">
                        <DialogTitle className="registration-form-title">
                            {editRowId?.trim() ? 'Edit doctor details' : 'Doctor details'}
                        </DialogTitle>

                    </div>
                </DialogHeader>

                <Tabs
                    value={tab}
                    onValueChange={setTab}
                    className="relative flex min-h-0 flex-1 flex-col"
                >
                    {isLoadingDetail ? (
                        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-background/80 backdrop-blur-[1px]">
                            <div className="h-8 w-8 animate-spin rounded-full border-2 border-coral border-t-transparent" />
                            <p className="text-sm text-muted-foreground">Loading doctor…</p>
                        </div>
                    ) : null}
                    <TabsList
                        className="h-auto w-full flex-shrink-0 justify-start gap-1 overflow-x-auto rounded-none border-b border-border bg-transparent p-0 px-4"
                    >
                        <TabsTrigger value="personal" className={tabTriggerClass}>
                            <User className="h-4 w-4 shrink-0" />
                            Personal
                        </TabsTrigger>
                        <TabsTrigger value="professional" className={tabTriggerClass}>
                            <Award className="h-4 w-4 shrink-0" />
                            Professional Credentials
                        </TabsTrigger>
                        <TabsTrigger value="experience" className={tabTriggerClass}>
                            <Stethoscope className="h-4 w-4 shrink-0" />
                            Practice Details
                        </TabsTrigger>
                        <TabsTrigger value="regulatory" className={tabTriggerClass}>
                            <Upload className="h-4 w-4 shrink-0" />
                            Regulatory &amp; Compliance
                        </TabsTrigger>
                    </TabsList>

                    <TabsContent value="personal" className="m-0 flex-1 focus-visible:outline-none">
                        <div className={cn(scrollClass, 'space-y-4 px-6 py-5')}>
                            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                                <div className="space-y-2">
                                    <FieldLabel htmlFor="dr-name" required>
                                        Full Name
                                    </FieldLabel>
                                    <Input
                                        id="dr-name"
                                        value={form.FullName}
                                        onChange={(e) => setField('FullName', e.target.value)}
                                        className="registration-form-input"
                                        disabled={Boolean(editRowId?.trim())}
                                        readOnly={Boolean(editRowId?.trim())}
                                    />
                                </div>
                                <div className="space-y-2">
                                    <FieldLabel htmlFor="dr-gender">Gender</FieldLabel>
                                    <Select
                                        value={form.Gender || undefined}
                                        onValueChange={(v) => setField('Gender', v)}
                                    >
                                        <SelectTrigger id="dr-gender" className="registration-form-input">
                                            <SelectValue placeholder="Select" />
                                        </SelectTrigger>
                                        <SelectContent className="z-[200]">
                                            <SelectItem value="Male">Male</SelectItem>
                                            <SelectItem value="Female">Female</SelectItem>
                                            <SelectItem value="Other">Other</SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>
                                <div className="space-y-2">
                                    <FieldLabel htmlFor="dr-phone" required>
                                        Phone
                                    </FieldLabel>
                                    <Input
                                        id="dr-phone"
                                        value={form.Phone}
                                        onChange={(e) => setField('Phone', e.target.value)}
                                        className="registration-form-input"
                                        disabled={Boolean(editRowId?.trim())}
                                        readOnly={Boolean(editRowId?.trim())}
                                    />
                                </div>
                                <div className="space-y-2">
                                    <FieldLabel htmlFor="dr-age">Age</FieldLabel>
                                    <Input
                                        id="dr-age"
                                        value={form.Age}
                                        onChange={(e) => setField('Age', e.target.value)}
                                        className="registration-form-input"
                                    />
                                </div>
                                <div className="space-y-2">
                                    <FieldLabel htmlFor="dr-email" required>
                                        Email
                                    </FieldLabel>
                                    <div className="relative flex items-center">
                                        <Input
                                            id="dr-email"
                                            type="email"
                                            value={form.Email}
                                            onChange={(e) => {
                                                setField('Email', e.target.value);
                                                setIsAutoGenEmail(false);
                                            }}
                                            className="registration-form-input pr-36"
                                            disabled={Boolean(editRowId?.trim())}
                                            readOnly={Boolean(editRowId?.trim())}
                                        />
                                        {!editRowId?.trim() && (
                                            isAutoGenEmail ? (
                                                <button
                                                    type="button"
                                                    onClick={handleCancelAutoGenEmail}
                                                    className="absolute right-1.5 text-xs font-medium text-rose-600 hover:text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 px-2 py-1 rounded transition-colors cursor-pointer"
                                                >
                                                    Clear Auto-Email
                                                </button>
                                            ) : form.Phone.trim().replace(/\D/g, '').length >= 10 ? (
                                                <button
                                                    type="button"
                                                    onClick={handleAutoGenEmail}
                                                    className="absolute right-1.5 text-xs font-medium text-primary hover:text-primary-dark bg-primary/10 hover:bg-primary/20 border border-primary/20 px-2 py-1 rounded transition-colors cursor-pointer"
                                                >
                                                    Auto Generate Email
                                                </button>
                                            ) : null
                                        )}
                                    </div>
                                </div>
                                <FormDatePicker
                                    id="dr-dob"
                                    label={<FieldLabel htmlFor="dr-dob">Date Of Birth</FieldLabel>}
                                    value={form.DateOfBirth}
                                    onChange={(v) => setField('DateOfBirth', v)}
                                    kind="dob"
                                />
                            </div>

                            <div className="space-y-2">
                                <FieldLabel htmlFor="dr-bio">Bio</FieldLabel>
                                <Input
                                    id="dr-bio"

                                    // placeholder="Enter short bio"
                                    value={form.Bio || ''}
                                    onChange={(e) => setField('Bio', e.target.value)}

                                />
                            </div>

                            <div className="space-y-2 md:col-span-2">
                                <FieldLabel htmlFor="dr-addr1">Address Line 1</FieldLabel>
                                <Textarea
                                    id="dr-addr1"
                                    rows={3}
                                    value={form.AddressLine1}
                                    onChange={(e) => setField('AddressLine1', e.target.value)}
                                    className="registration-form-textarea"
                                />
                            </div>
                            <div className="space-y-2 md:col-span-2">
                                <FieldLabel htmlFor="dr-addr2">Address Line 2</FieldLabel>
                                <Textarea
                                    id="dr-addr2"
                                    rows={3}
                                    value={form.AddressLine2}
                                    onChange={(e) => setField('AddressLine2', e.target.value)}
                                    className="registration-form-textarea"
                                />
                            </div>
                            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                                <div className="space-y-2">
                                    <FieldLabel htmlFor="dr-city">City</FieldLabel>
                                    <Input
                                        id="dr-city"
                                        value={form.City}
                                        onChange={(e) => setField('City', e.target.value)}
                                        className="registration-form-input"
                                    />
                                </div>
                                <div className="space-y-2">
                                    <FieldLabel htmlFor="dr-state">State</FieldLabel>
                                    <Input
                                        id="dr-state"
                                        value={form.State}
                                        onChange={(e) => setField('State', e.target.value)}
                                        className="registration-form-input"
                                    />
                                </div>
                                <div className="space-y-2">
                                    <FieldLabel htmlFor="dr-pin">Pin Code</FieldLabel>
                                    <Input
                                        id="dr-pin"
                                        value={form.PinCode}
                                        onChange={(e) => setField('PinCode', e.target.value)}
                                        className="registration-form-input"
                                    />
                                </div>
                                <div className="space-y-2">
                                    <FieldLabel htmlFor="dr-nationality">Nationality</FieldLabel>
                                    <Input
                                        id="dr-nationality"
                                        value={form.Nationality}
                                        onChange={(e) => setField('Nationality', e.target.value)}
                                        className="registration-form-input"
                                    />
                                </div>
                            </div>
                        </div>
                    </TabsContent>

                    <TabsContent value="professional" className="m-0 flex-1 focus-visible:outline-none">
                        <div className={cn(scrollClass, 'space-y-4 px-6 py-5')}>
                            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                                <div className="space-y-2">
                                    <FieldLabel htmlFor="dr-med-reg">Med. Reg. No.</FieldLabel>
                                    <Input
                                        id="dr-med-reg"
                                        value={form.MedicalRegNumber}
                                        onChange={(e) => setField('MedicalRegNumber', e.target.value)}
                                        className="registration-form-input"
                                    />
                                </div>
                                <div className="space-y-2">
                                    <FieldLabel htmlFor="dr-spec">Specialization</FieldLabel>
                                    <Input
                                        id="dr-spec"
                                        value={form.Specialization}
                                        onChange={(e) => setField('Specialization', e.target.value)}
                                        className="registration-form-input"
                                    />
                                </div>
                                <FormDatePicker
                                    id="dr-license"
                                    label={<FieldLabel htmlFor="dr-license">License Validity</FieldLabel>}
                                    value={form.LicenseValidityTillDate}
                                    onChange={(v) => setField('LicenseValidityTillDate', v)}
                                    kind="license"
                                />
                                <div className="space-y-2">
                                    <FieldLabel htmlFor="dr-subspecialty">Sub Specialties</FieldLabel>
                                    <Input
                                        id="dr-subspecialty"
                                        value={form.SubSpecialties}
                                        onChange={(e) => setField('SubSpecialties', e.target.value)}
                                        className="registration-form-input"
                                    />
                                </div>
                                <div className="space-y-2">
                                    <FieldLabel htmlFor="dr-dept" required>Department</FieldLabel>
                                    <Select
                                        value={form.Department || undefined}
                                        onValueChange={(v) => setField('Department', v)}
                                    >
                                        <SelectTrigger id="dr-dept" className="registration-form-input">
                                            <SelectValue placeholder="Select" />
                                        </SelectTrigger>
                                        <SelectContent className="z-[200]">
                                            {form.Department && !DEPARTMENTS.includes(form.Department) ? (
                                                <SelectItem value={form.Department}>{form.Department}</SelectItem>
                                            ) : null}
                                            {DEPARTMENTS.map((d) => (
                                                <SelectItem key={d} value={d}>
                                                    {d}
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                </div>
                                <div className="space-y-2">
                                    <FieldLabel htmlFor="dr-edu" required>Educational Qualification</FieldLabel>
                                    <Input
                                        id="dr-edu"
                                        value={form.EducationalQualification}
                                        onChange={(e) => setField('EducationalQualification', e.target.value)}
                                        className="registration-form-input"
                                    />
                                </div>
                            </div>
                        </div>
                    </TabsContent>

                    <TabsContent value="experience" className="m-0 flex-1 focus-visible:outline-none">
                        <div className={cn(scrollClass, 'space-y-4 px-6 py-5')}>
                            <div className="space-y-2">
                                <FieldLabel htmlFor="dr-exp">Experience</FieldLabel>
                                <Input
                                    id="dr-exp"
                                    type="text"
                                    placeholder="Enter years of experience"
                                    value={form.Experinces || ''}
                                    onChange={(e) => {
                                        const val = e.target.value;
                                        if (val === '' || /^\d*\.?\d*$/.test(val)) {
                                            setField('Experinces', val);
                                        }
                                    }}
                                    className="registration-form-input"
                                />
                            </div>

                            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                                <div className="space-y-2">
                                    <FieldLabel htmlFor="dr-fee" required>Consultation Fee</FieldLabel>
                                    <Input
                                        id="dr-fee"
                                        type="text"
                                        placeholder="Enter consultation fee"
                                        value={form.ConsultationFee || ''}
                                        onChange={(e) => {
                                            const val = e.target.value;
                                            if (val === '' || /^\d*\.?\d{0,2}$/.test(val)) {
                                                setField('ConsultationFee', val);
                                            }
                                        }}
                                        className="registration-form-input"
                                    />
                                </div>
                                <div className="space-y-2">
                                    <FieldLabel htmlFor="dr-rating">Rating</FieldLabel>
                                    <Input
                                        id="dr-rating"
                                        type="text"
                                        placeholder="Enter rating (between 0-5)"
                                        value={form.Rating || ''}
                                        onChange={(e) => {
                                            const val = e.target.value;
                                            if (val === '' || /^\d?(\.\d?)?$/.test(val)) {
                                                setField('Rating', val);
                                            }
                                        }}
                                        className="registration-form-input"
                                    />
                                </div>
                            </div>

                            <div className="space-y-2">
                                <FieldLabel htmlFor="dr-image-upload">Doctor Image</FieldLabel>
                                <div className="flex items-center gap-4 border border-border rounded-lg p-3 bg-muted/20">
                                    {imageFile ? (
                                        <div className="flex items-center justify-between w-full">
                                            <div className="flex items-center gap-2 min-w-0 pr-4">
                                                <div className="h-10 w-10 shrink-0 bg-coral/10 rounded flex items-center justify-center text-coral font-bold text-xs uppercase overflow-hidden">
                                                    {imageFile.type.startsWith('image/') ? (
                                                        <img
                                                            src={URL.createObjectURL(imageFile)}
                                                            alt="preview"
                                                            className="h-full w-full object-cover"
                                                        />
                                                    ) : (
                                                        'DOC'
                                                    )}
                                                </div>
                                                <div className="min-w-0">
                                                    <p className="text-xs font-medium text-foreground truncate">{imageFile.name}</p>
                                                    <p className="text-[10px] text-muted-foreground">{(imageFile.size / 1024).toFixed(1)} KB</p>
                                                </div>
                                            </div>
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                className="text-xs text-destructive hover:bg-destructive/10 h-8 px-2.5"
                                                onClick={() => {
                                                    setImageFile(null);
                                                    setField('isImageDeleted', 'yes');
                                                }}
                                            >
                                                Remove
                                            </Button>
                                        </div>
                                    ) : (form.DoctorImage && form.DoctorImage !== 'null') ? (
                                        <div className="flex items-center justify-between w-full">
                                            <div className="flex items-center gap-2 min-w-0 pr-4">
                                                <div className="h-10 w-10 shrink-0 bg-coral/10 rounded flex items-center justify-center text-coral overflow-hidden">
                                                    <img
                                                        src={form.DoctorImage}
                                                        alt="Doctor Photo"
                                                        className="h-full w-full object-cover"
                                                    />
                                                </div>
                                                <div className="min-w-0">
                                                    <p className="text-xs font-medium text-foreground truncate">Current Profile Photo</p>
                                                    <p className="text-[10px] text-muted-foreground">Already uploaded</p>
                                                </div>
                                            </div>
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                className="text-xs text-destructive hover:bg-destructive/10 h-8 px-2.5"
                                                onClick={() => {
                                                    setField('DoctorImage', '');
                                                    setField('isImageDeleted', 'yes');
                                                }}
                                            >
                                                Remove
                                            </Button>
                                        </div>
                                    ) : (
                                        <div className="flex items-center justify-between w-full">
                                            <p className="text-xs text-muted-foreground">No file chosen</p>
                                            <label
                                                htmlFor="dr-image-upload"
                                                className="inline-flex h-9 cursor-pointer items-center justify-center rounded-md border border-input bg-background px-3 text-xs font-semibold text-coral hover:bg-muted/30 transition-colors shadow-sm"
                                            >
                                                Choose File
                                            </label>
                                            <input
                                                id="dr-image-upload"
                                                type="file"
                                                accept=".png,.jpg,.jpeg"
                                                className="sr-only"
                                                onChange={(e) => {
                                                    const file = e.target.files?.[0];
                                                    if (file) {
                                                        const isImage = file.type.startsWith('image/') || /\.(png|jpe?g)$/i.test(file.name);
                                                        if (!isImage) {
                                                            toast({
                                                                title: 'Invalid file type',
                                                                description: 'Please select an image file (.png, .jpg, .jpeg).',
                                                                variant: 'destructive',
                                                            });
                                                            e.target.value = '';
                                                            return;
                                                        }
                                                        setImageFile(file);
                                                        setField('isImageDeleted', 'no');
                                                    }
                                                }}
                                            />
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>
                    </TabsContent>

                    <TabsContent value="regulatory" className="m-0 flex-1 focus-visible:outline-none">
                        <div className={cn(scrollClass, 'space-y-4 px-6 py-5')}>
                            <p className="text-sm text-muted-foreground">
                                Upload Medical Council Registration, Degree certificates, Identity proof
                            </p>
                            <label
                                htmlFor="dr-upload"
                                onDragOver={handleDragOver}
                                onDragLeave={handleDragLeave}
                                onDrop={handleDrop}
                                className={cn(
                                    "flex min-h-[200px] cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed px-6 py-12 text-center transition-colors",
                                    isDragging
                                        ? "border-coral bg-coral/10"
                                        : "border-coral/40 bg-muted/30 hover:bg-muted/50"
                                )}
                            >
                                <Upload className="mb-2 h-10 w-10 text-coral opacity-80" />
                                <span className="text-sm font-medium text-coral">Drag it or Click here</span>
                                <input
                                    id="dr-upload"
                                    type="file"
                                    className="sr-only"
                                    multiple
                                    accept=".pdf,.png,.jpg,.jpeg"
                                    onChange={handleFileChange}
                                />
                            </label>

                            {uploadedFiles.length > 0 && (
                                <div className="mt-4 space-y-2">
                                    <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                                        Selected Files
                                    </p>
                                    <div className="border border-border rounded-lg divide-y divide-border bg-card">
                                        {uploadedFiles.map((file, idx) => (
                                            <div key={file.id} className="flex items-center justify-between p-3 text-sm">
                                                <div className="min-w-0 flex-1 pr-4">
                                                    <p className="font-medium text-foreground truncate">{file.name}</p>
                                                    <p className="text-xs text-muted-foreground mt-0.5">
                                                        <span className="font-semibold text-coral">{file.category}</span>
                                                        {file.tag && ` • Tag: ${file.tag}`}
                                                    </p>
                                                </div>
                                                <Button
                                                    type="button"
                                                    variant="ghost"
                                                    size="icon"
                                                    onClick={() => {
                                                        setUploadedFiles((prev) => prev.filter((_, i) => i !== idx));
                                                    }}
                                                    className="h-8 w-8 text-muted-foreground hover:text-destructive hover:bg-destructive/10 shrink-0"
                                                >
                                                    <Trash2 className="h-4 w-4" />
                                                </Button>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </div>
                    </TabsContent>
                </Tabs>

                <div className="flex flex-shrink-0 justify-end gap-3 border-t border-border bg-background px-6 py-4">
                    <Button
                        type="button"
                        variant="outline"
                        className="btn-coral-outline min-w-[100px] text-sm"
                        onClick={() => onOpenChange(false)}
                    >
                        Cancel
                    </Button>
                    <Button
                        type="button"
                        className="btn-coral min-w-[100px] text-sm"
                        onClick={() => void handleSave()}
                        disabled={isLoadingDetail || isSaving}
                    >
                        {isSaving ? 'Saving…' : editRowId?.trim() ? 'Update' : 'Save'}
                    </Button>
                </div>
            </DialogContent>

            <Dialog open={isUploadModalOpen} onOpenChange={setIsUploadModalOpen}>
                <DialogContent className="max-w-3xl p-6 sm:rounded-xl z-[250]">
                    <DialogHeader className="border-b border-border pb-4">
                        <DialogTitle className="text-lg font-semibold text-foreground">
                            Upload Files
                        </DialogTitle>
                    </DialogHeader>
                    <div className="my-4 max-h-[350px] overflow-y-auto">
                        <table className="w-full text-left border-collapse">
                            <thead>
                                <tr className="border-b border-border text-xs font-semibold text-muted-foreground uppercase">
                                    <th className="py-2.5 px-3">Name</th>
                                    <th className="py-2.5 px-3 w-[240px]">Category</th>
                                    <th className="py-2.5 px-3 w-[200px]">Tag</th>
                                    <th className="py-2.5 px-3 w-[50px] text-center"></th>
                                </tr>
                            </thead>
                            <tbody>
                                {tempFiles.map((file, idx) => (
                                    <tr key={file.id} className="border-b border-border hover:bg-muted/30">
                                        <td className="py-3 px-3 text-sm font-medium text-foreground truncate max-w-[250px]" title={file.name}>
                                            {file.name}
                                        </td>
                                        <td className="py-3 px-3">
                                            <Select
                                                value={file.category}
                                                onValueChange={(val) => {
                                                    setTempFiles((prev) =>
                                                        prev.map((f, i) => (i === idx ? { ...f, category: val } : f))
                                                    );
                                                }}
                                            >
                                                <SelectTrigger className="h-9 w-full bg-transparent border-0 border-b border-muted-foreground/30 rounded-none shadow-none focus:ring-0 focus:border-coral px-0 text-sm font-medium">
                                                    <SelectValue />
                                                </SelectTrigger>
                                                <SelectContent className="z-[300]">
                                                    <SelectItem value="Medical Council Registration">
                                                        Medical Council Registration
                                                    </SelectItem>
                                                    <SelectItem value="Degree certificates">
                                                        Degree certificates
                                                    </SelectItem>
                                                    <SelectItem value="Identity proof">
                                                        Identity proof
                                                    </SelectItem>
                                                </SelectContent>
                                            </Select>
                                        </td>
                                        <td className="py-3 px-3">
                                            <Input
                                                value={file.tag}
                                                onChange={(e) => {
                                                    const val = e.target.value;
                                                    setTempFiles((prev) =>
                                                        prev.map((f, i) => (i === idx ? { ...f, tag: val } : f))
                                                    );
                                                }}
                                                className="h-9 w-full bg-transparent border-0 border-b border-muted-foreground/30 rounded-none shadow-none focus-visible:ring-0 focus-visible:border-coral px-0 text-sm font-medium"
                                                placeholder="Enter tag"
                                            />
                                        </td>
                                        <td className="py-3 px-3 text-center">
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="icon"
                                                onClick={() => {
                                                    setTempFiles((prev) => prev.filter((_, i) => i !== idx));
                                                }}
                                                className="h-8 w-8 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                                            >
                                                <Trash2 className="h-4 w-4" />
                                            </Button>
                                        </td>
                                    </tr>
                                ))}
                                {tempFiles.length === 0 && (
                                    <tr>
                                        <td colSpan={4} className="py-6 text-center text-sm text-muted-foreground">
                                            No files selected.
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                    <div className="flex justify-end gap-3 border-t border-border pt-4">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => setIsUploadModalOpen(false)}
                            className="min-w-[80px]"
                        >
                            Cancel
                        </Button>
                        <Button
                            type="button"
                            onClick={() => {
                                setUploadedFiles((prev) => [...prev, ...tempFiles]);
                                setIsUploadModalOpen(false);
                            }}
                            disabled={tempFiles.length === 0}
                            className="min-w-[80px] bg-coral hover:bg-coral/90 text-white"
                        >
                            Done
                        </Button>
                    </div>
                </DialogContent>
            </Dialog>
        </Dialog>
    );
}
