import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { ClipboardList, Trash2, Upload, Sparkles, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import {
    fetchUserDetailsForEdit,
    interpretUserSaveResponse,
    saveUserRegistration,
} from '@/lib/userOnboardingWorkflow';
import { cn } from '@/lib/utils';
import { DEPARTMENTS } from '../doctor/DoctorRegistrationFormDialog';
import { ensurePatient360MultipartWorkflowBearerToken } from '@/lib/patient360VisitMultipartWorkflow';
import { WORKFLOW_TRIGGER_URL } from '@/config';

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

export type UserRegistrationFormValues = {
    Title: string;
    NetworkName: string;
    NetworkPhone: string;
    NetworkEmail: string;
    Role: string;
    AddressLine1: string;
    AddressLine2: string;
    AddressLine3: string;
    Country: string;
    Region: string;
    Bio: string;
    Specialization: string;
    PracticeID: string;
    State: string;
    Initials: string;
    Qualification: string;
    Languages: string;
    Experience: string;
    IsDoctor: string;
    ConsultationFee: string;
    Rating: string;
    Department: string;
    NetworkImageURL?: string;
    isImageDeleted?: string;
};

const emptyForm = (): UserRegistrationFormValues => ({
    Title: '',
    NetworkName: '',
    NetworkPhone: '',
    NetworkEmail: '',
    Role: '',
    AddressLine1: '',
    AddressLine2: '',
    AddressLine3: '',
    Country: '',
    Region: '',
    Bio: '',
    Specialization: '',
    PracticeID: '',
    State: '',
    Initials: '',
    Qualification: '',
    Languages: '',
    Experience: '',
    IsDoctor: '',
    ConsultationFee: '',
    Rating: '',
    Department: '',
    NetworkImageURL: '',
    isImageDeleted: 'no',
});

const TITLES = ['Dr', 'Mr', 'Mrs', 'Ms', 'Prof', 'Mx'];

const ROLES = [
    'Admin',
    'Front Office',
    'Cashier',
    'Doctor',
    'Nurse',
    'Pharmacist',
    'Lab Technician',
    'Auditor',
];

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

export type UserRegistrationFormDialogProps = {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onSaved?: () => void;
    /** When set, form loads details via `getUserDetails` + `rowID` on the user onboarding workflow. */
    editRowId?: string | null;
    onRoleChange?: (role: string) => void;
};

export function UserRegistrationFormDialog({
    open,
    onOpenChange,
    onSaved,
    editRowId = null,
    onRoleChange,
}: UserRegistrationFormDialogProps) {
    const { toast } = useToast();
    const [form, setForm] = useState<UserRegistrationFormValues>(emptyForm);
    const [isLoadingDetail, setIsLoadingDetail] = useState(false);
    const [isSaving, setIsSaving] = useState(false);
    const [imageFile, setImageFile] = useState<File | null>(null);
    const [uploadedFiles, setUploadedFiles] = useState<UploadedFile[]>([]);
    const [tempFiles, setTempFiles] = useState<UploadedFile[]>([]);
    const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);
    const [isDragging, setIsDragging] = useState(false);

    const isDoctorMode = form.Role === 'Doctor' || (form.Role === 'Admin' && form.IsDoctor === 'yes');

    /** Auto-generate email from phone number as phonenumber@example.com */
    const [isAutoGenEmail, setIsAutoGenEmail] = useState(false);

    const handleAutoGenEmail = () => {
        const trimmedPhone = form.NetworkPhone.trim();
        if (!trimmedPhone || !/^\d{5,}$/.test(trimmedPhone)) {
            toast({
                title: 'Phone number required',
                description: 'Please enter a valid phone number in the Network Phone Number field before auto-generating an email.',
                variant: 'destructive',
            });
            return;
        }
        setField('NetworkEmail', `${trimmedPhone}@example.com`);
        setIsAutoGenEmail(true);
    };

    const handleCancelAutoGenEmail = () => {
        setField('NetworkEmail', '');
        setIsAutoGenEmail(false);
    };

    useEffect(() => {
        if (!open) {
            setIsLoadingDetail(false);
            setIsSaving(false);
            setImageFile(null);
            setUploadedFiles([]);
            setTempFiles([]);
            setIsAutoGenEmail(false);
            return;
        }

        const ac = new AbortController();

        const run = async () => {
            const id = editRowId?.trim();
            if (!id) {
                setForm(emptyForm());
                setIsLoadingDetail(false);
                setImageFile(null);
                setUploadedFiles([]);
                setTempFiles([]);
                setIsAutoGenEmail(false);
                return;
            }

            setIsLoadingDetail(true);
            setForm(emptyForm());

            const { values, error } = await fetchUserDetailsForEdit(id, ac.signal);
            if (ac.signal.aborted) return;

            setIsLoadingDetail(false);

            if (error) {
                toast({
                    title: 'Could not load user',
                    description: error,
                    variant: 'destructive',
                });
                onOpenChange(false);
                return;
            }

            if (values) {
                setForm(values);
            }
        };

        void run();
        return () => ac.abort();
    }, [open, editRowId, toast]);

    const setField = useCallback(<K extends keyof UserRegistrationFormValues>(key: K, value: UserRegistrationFormValues[K]) => {
        setForm((prev) => ({ ...prev, [key]: value }));
    }, []);

    const handleRoleChange = useCallback((role: string) => {
        setField('Role', role);
        onRoleChange?.(role);
    }, [setField, onRoleChange]);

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

    const handleSave = async () => {
        if (!form.Title.trim()) {
            toast({ title: 'Title required', description: 'Please select a title.', variant: 'destructive' });
            return;
        }
        if (!form.NetworkName.trim()) {
            toast({ title: 'Network name required', description: 'Please enter the network name.', variant: 'destructive' });
            return;
        }
        const phone = form.NetworkPhone.trim();
        if (!phone) {
            toast({ title: 'Phone required', description: 'Please enter the network phone number.', variant: 'destructive' });
            return;
        }
        if (!/^\d{10}$/.test(phone)) {
            toast({ title: 'Invalid phone', description: 'Phone number must be exactly 10 digits.', variant: 'destructive' });
            return;
        }
        if (!form.NetworkEmail.trim()) {
            toast({ title: 'Email required', description: 'Please enter the network email.', variant: 'destructive' });
            return;
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.NetworkEmail.trim())) {
            toast({ title: 'Invalid email', description: 'Please enter a valid email address.', variant: 'destructive' });
            return;
        }
        if (!form.Role.trim()) {
            toast({ title: 'Role required', description: 'Please select a role.', variant: 'destructive' });
            return;
        }

        if (form.Role === 'Admin') {
            if (!form.IsDoctor || (form.IsDoctor !== 'yes' && form.IsDoctor !== 'no')) {
                toast({
                    title: 'Selection required',
                    description: 'Please specify if this is for a consulting doctor.',
                    variant: 'destructive',
                });
                return;
            }
        }

        if (form.Role === 'Admin' && form.IsDoctor === 'yes') {
            if (!form.Specialization?.trim()) {
                toast({
                    title: 'Specialization required',
                    description: 'Please enter specialization.',
                    variant: 'destructive',
                });
                return;
            }
            if (!form.Qualification?.trim()) {
                toast({
                    title: 'Qualification required',
                    description: 'Please enter qualification.',
                    variant: 'destructive',
                });
                return;
            }
            if (!form.Department?.trim()) {
                toast({
                    title: 'Department required',
                    description: 'Please select a department.',
                    variant: 'destructive',
                });
                return;
            }
        }

        const isDoctorMode = form.Role === 'Doctor' || (form.Role === 'Admin' && form.IsDoctor === 'yes');
        if (isDoctorMode) {
            const feeStr = form.ConsultationFee?.trim();
            if (!feeStr) {
                toast({
                    title: 'Consultation fee required',
                    description: 'Please enter a consultation fee.',
                    variant: 'destructive',
                });
                return;
            }
            const feeNum = parseFloat(feeStr);
            if (isNaN(feeNum) || feeNum <= 0) {
                toast({
                    title: 'Invalid consultation fee',
                    description: 'Consultation fee must be greater than ₹0.',
                    variant: 'destructive',
                });
                return;
            }

            const ratingStr = form.Rating?.trim();
            if (ratingStr) {
                const ratingNum = parseFloat(ratingStr);
                if (isNaN(ratingNum) || ratingNum < 0 || ratingNum > 5) {
                    toast({
                        title: 'Invalid rating',
                        description: 'Rating must be between 0 and 5.',
                        variant: 'destructive',
                    });
                    return;
                }
            }
        }

        if (isLoadingDetail || isSaving) return;

        setIsSaving(true);
        try {
            const { data, error } = await saveUserRegistration(form, editRowId ?? null);
            if (error) {
                toast({
                    title: 'Save failed',
                    description: error,
                    variant: 'destructive',
                });
                return;
            }

            const outcome = interpretUserSaveResponse(data);
            if (!outcome.success) {
                toast({
                    title: outcome.duplicate ? 'User already exists' : 'Could not save user',
                    description: outcome.messages.join('\n') || outcome.message || 'Could not save user.',
                    variant: 'destructive',
                });
                return;
            }

            if (isDoctorMode && (imageFile || uploadedFiles.length > 0)) {
                const tokenResult = await ensurePatient360MultipartWorkflowBearerToken();
                if ('error' in tokenResult) {
                    toast({
                        title: 'Upload warning',
                        description: `Saved user, but files could not be uploaded because: ${tokenResult.error}`,
                        variant: 'destructive',
                    });
                } else {
                    const token = tokenResult.token;

                    // 1. Upload Doctor Image if selected
                    if (imageFile) {
                        const url = `${WORKFLOW_TRIGGER_URL.replace(/\/+$/, '')}/wf-doctorregimagereciever`;
                        const formData = new FormData();
                        formData.append("name", form.NetworkName);
                        formData.append("phone", form.NetworkPhone);
                        formData.append("email", form.NetworkEmail);
                        formData.append("category", "Doctor Image");
                        formData.append("tag", "Doctor Image");
                        formData.append("upload_file[]", imageFile, imageFile.name);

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
                            formData.append("name", form.NetworkName);
                            formData.append("phone", form.NetworkPhone);
                            formData.append("email", form.NetworkEmail);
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
                title: 'User saved',
                description: editRowId?.trim()
                    ? 'User was updated successfully.'
                    : 'User was added successfully.',
            });
            onSaved?.();
            onOpenChange(false);
        } finally {
            setIsSaving(false);
        }
    };

    const scrollClass = 'custom-scrollbar max-h-[min(520px,calc(90vh-200px))] overflow-y-auto';

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent
                className={cn(
                    'flex max-h-[92vh] w-[calc(100vw-1.5rem)] max-w-2xl flex-col gap-0 overflow-hidden p-0 sm:rounded-xl',
                )}
                onPointerDownOutside={(e) => e.preventDefault()}
                onEscapeKeyDown={(e) => e.preventDefault()}
            >
                <DialogHeader className="flex-shrink-0 space-y-0 border-b border-border px-6 py-4 pr-14 text-left">
                    <div className="flex items-center justify-between gap-4">
                        <DialogTitle className="registration-form-title">
                            {editRowId?.trim() ? 'Edit User Registration' : 'User Registration'}
                        </DialogTitle>

                    </div>
                </DialogHeader>

                <div className={cn(scrollClass, 'relative space-y-4 px-6 py-5')}>
                    {isLoadingDetail ? (
                        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-background/80 backdrop-blur-[1px]">
                            <div className="h-8 w-8 animate-spin rounded-full border-2 border-coral border-t-transparent" />
                            <p className="text-sm text-muted-foreground">Loading user…</p>
                        </div>
                    ) : null}

                    <div className="space-y-2">
                        <FieldLabel htmlFor="ur-role" required>
                            Role
                        </FieldLabel>
                        <Select value={form.Role || undefined} onValueChange={handleRoleChange}>
                            <SelectTrigger id="ur-role" className="registration-form-input">
                                <SelectValue placeholder="Select Role" />
                            </SelectTrigger>
                            <SelectContent className="z-[200]">
                                {ROLES.map((r) => (
                                    <SelectItem key={r} value={r}>
                                        {r}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>

                    {!form.Role ? (
                        <div className="flex flex-col items-center justify-center border-2 border-dashed border-slate-200 rounded-lg p-10 bg-slate-50/50 my-4 min-h-[220px]">
                            <ClipboardList className="h-12 w-12 text-slate-300 mb-3" />
                            <h3 className="font-semibold text-slate-800 text-base">Awaiting Role Selection</h3>
                            <p className="text-sm text-slate-500 text-center mt-2 max-w-sm leading-normal">
                                Please select a role from the dropdown above to view the registration form. Different roles require specific medical and administrative documentation.
                            </p>
                        </div>
                    ) : (
                        <div className="space-y-4">
                            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                                <div className="space-y-2">
                                    <FieldLabel htmlFor="ur-title" required>
                                        Title
                                    </FieldLabel>
                                    <Select value={form.Title || undefined} onValueChange={(v) => setField('Title', v)}>
                                        <SelectTrigger id="ur-title" className="registration-form-input">
                                            <SelectValue placeholder="Select" />
                                        </SelectTrigger>
                                        <SelectContent className="z-[200]">
                                            {TITLES.map((t) => (
                                                <SelectItem key={t} value={t}>
                                                    {t}
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                </div>
                                <div className="space-y-2">
                                    <FieldLabel htmlFor="ur-net-name" required>
                                        Network Name
                                    </FieldLabel>
                                    <Input
                                        id="ur-net-name"
                                        value={form.NetworkName}
                                        onChange={(e) => setField('NetworkName', e.target.value)}
                                        className="registration-form-input"
                                    />
                                </div>
                                <div className="space-y-2">
                                    <FieldLabel htmlFor="ur-net-phone" required>
                                        Network Phone Number
                                    </FieldLabel>
                                    <Input
                                        id="ur-net-phone"
                                        value={form.NetworkPhone}
                                        onChange={(e) => setField('NetworkPhone', e.target.value)}
                                        className="registration-form-input disabled:bg-slate-100 disabled:text-gray-500 disabled:opacity-100"
                                        disabled={!!editRowId?.trim()}
                                    />
                                </div>
                                <div className="space-y-2">
                                    <FieldLabel htmlFor="ur-net-email" required>
                                        Network Email
                                    </FieldLabel>
                                    <div className="relative flex items-center">
                                        <Input
                                            id="ur-net-email"
                                            type="email"
                                            value={form.NetworkEmail}
                                            onChange={(e) => {
                                                setField('NetworkEmail', e.target.value);
                                                setIsAutoGenEmail(false);
                                            }}
                                            className="registration-form-input pr-36 disabled:bg-slate-100 disabled:text-gray-500 disabled:opacity-100"
                                            disabled={!!editRowId?.trim()}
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
                                            ) : form.NetworkPhone.trim().replace(/\D/g, '').length >= 10 ? (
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
                            </div>

                            <div className="space-y-2">
                                <FieldLabel htmlFor="ur-addr1">Address Line 1</FieldLabel>
                                <Input
                                    id="ur-addr1"
                                    value={form.AddressLine1}
                                    onChange={(e) => setField('AddressLine1', e.target.value)}
                                    className="registration-form-input"
                                />
                            </div>
                            <div className="space-y-2">
                                <FieldLabel htmlFor="ur-addr2">Address Line 2</FieldLabel>
                                <Input
                                    id="ur-addr2"
                                    value={form.AddressLine2}
                                    onChange={(e) => setField('AddressLine2', e.target.value)}
                                    className="registration-form-input"
                                />
                            </div>
                            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">

                                <div className="space-y-2">
                                    <FieldLabel htmlFor="ur-addr3">Address Line 3</FieldLabel>
                                    <Input
                                        id="ur-addr3"
                                        value={form.AddressLine3}
                                        onChange={(e) => setField('AddressLine3', e.target.value)}
                                        className="registration-form-input"
                                    />
                                </div>


                                <div className="space-y-2">
                                    <FieldLabel htmlFor="ur-country">Country</FieldLabel>
                                    <Input
                                        id="ur-country"
                                        value={form.Country}
                                        onChange={(e) => setField('Country', e.target.value)}
                                        className="registration-form-input"
                                    />
                                </div>
                                <div className="space-y-2">
                                    <FieldLabel htmlFor="ur-region">Region</FieldLabel>
                                    <Input
                                        id="ur-region"
                                        value={form.Region}
                                        onChange={(e) => setField('Region', e.target.value)}
                                        className="registration-form-input"
                                    />
                                </div>
                                <div className="space-y-2">
                                    <FieldLabel htmlFor="ur-bio">Bio</FieldLabel>
                                    <Input
                                        id="ur-bio"
                                        value={form.Bio}
                                        onChange={(e) => setField('Bio', e.target.value)}
                                        className="registration-form-input"
                                    />
                                </div>
                                {form.Role !== 'Admin' && (
                                    <div className="space-y-2">
                                        <FieldLabel htmlFor="ur-spec">Specialization</FieldLabel>
                                        <Input
                                            id="ur-spec"
                                            value={form.Specialization}
                                            onChange={(e) => setField('Specialization', e.target.value)}
                                            className="registration-form-input"
                                        />
                                    </div>
                                )}

                                <div className="space-y-2">
                                    <FieldLabel htmlFor="ur-state">State</FieldLabel>
                                    <Input
                                        id="ur-state"
                                        value={form.State}
                                        onChange={(e) => setField('State', e.target.value)}
                                        className="registration-form-input"
                                    />
                                </div>
                                <div className="space-y-2">
                                    <FieldLabel htmlFor="ur-initials">Initials</FieldLabel>
                                    <Input
                                        id="ur-initials"
                                        value={form.Initials}
                                        onChange={(e) => setField('Initials', e.target.value)}
                                        className="registration-form-input"
                                    />
                                </div>
                                {form.Role !== 'Admin' && (
                                    <div className="space-y-2">
                                        <FieldLabel htmlFor="ur-qual">Qualification</FieldLabel>
                                        <Input
                                            id="ur-qual"
                                            value={form.Qualification}
                                            onChange={(e) => setField('Qualification', e.target.value)}
                                            className="registration-form-input"
                                        />
                                    </div>
                                )}
                                <div className="space-y-2">
                                    <FieldLabel htmlFor="ur-lang">Languages</FieldLabel>
                                    <Input
                                        id="ur-lang"
                                        value={form.Languages}
                                        onChange={(e) => setField('Languages', e.target.value)}
                                        className="registration-form-input"
                                    />
                                </div>
                                {!(form.Role === 'Admin' && form.IsDoctor === 'yes') && (
                                    <div className="space-y-2">
                                        <FieldLabel htmlFor="ur-exp">Experience</FieldLabel>
                                        <Input
                                            id="ur-exp"
                                            value={form.Experience}
                                            onChange={(e) => setField('Experience', e.target.value)}
                                            className="registration-form-input"
                                        />
                                    </div>
                                )}
                                {form.Role === 'Admin' && (
                                    <div className="space-y-2 md:col-span-2">
                                        <FieldLabel required>Is this for a Consulting Doctor?</FieldLabel>
                                        <div className="flex gap-6 items-center h-10">
                                            <label className="flex items-center gap-2 cursor-pointer text-sm font-medium text-foreground hover:text-coral transition-colors">
                                                <input
                                                    type="radio"
                                                    name="isDoctor"
                                                    value="yes"
                                                    checked={form.IsDoctor === 'yes'}
                                                    onChange={() => setField('IsDoctor', 'yes')}
                                                    className="h-4 w-4 border-input text-coral focus:ring-coral accent-coral cursor-pointer"
                                                />
                                                Yes
                                            </label>
                                            <label className="flex items-center gap-2 cursor-pointer text-sm font-medium text-foreground hover:text-coral transition-colors">
                                                <input
                                                    type="radio"
                                                    name="isDoctor"
                                                    value="no"
                                                    checked={form.IsDoctor === 'no'}
                                                    onChange={() => setField('IsDoctor', 'no')}
                                                    className="h-4 w-4 border-input text-coral focus:ring-coral accent-coral cursor-pointer"
                                                />
                                                No
                                            </label>
                                        </div>
                                    </div>
                                )}
                                {form.Role === 'Admin' && form.IsDoctor === 'yes' && (
                                    <>
                                        <div className="space-y-2">
                                            <FieldLabel htmlFor="ur-spec" required>Specialization</FieldLabel>
                                            <Input
                                                id="ur-spec"
                                                value={form.Specialization}
                                                onChange={(e) => setField('Specialization', e.target.value)}
                                                className="registration-form-input"
                                            />
                                        </div>
                                        <div className="space-y-2">
                                            <FieldLabel htmlFor="ur-qual" required>Qualification</FieldLabel>
                                            <Input
                                                id="ur-qual"
                                                value={form.Qualification}
                                                onChange={(e) => setField('Qualification', e.target.value)}
                                                className="registration-form-input"
                                            />
                                        </div>
                                        <div className="space-y-2">
                                            <FieldLabel htmlFor="ur-dept" required>Department</FieldLabel>
                                            <Select
                                                value={form.Department || undefined}
                                                onValueChange={(v) => setField('Department', v)}
                                            >
                                                <SelectTrigger id="ur-dept" className="registration-form-input">
                                                    <SelectValue placeholder="Select Department" />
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
                                            <FieldLabel htmlFor="ur-fee" required>Consultation Fee</FieldLabel>
                                            <Input
                                                id="ur-fee"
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
                                            <FieldLabel htmlFor="ur-rating">Rating</FieldLabel>
                                            <Input
                                                id="ur-rating"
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
                                        <div className="space-y-2">
                                            <FieldLabel htmlFor="ur-exp">Experience</FieldLabel>
                                            <Input
                                                id="ur-exp"
                                                value={form.Experience}
                                                onChange={(e) => setField('Experience', e.target.value)}
                                                className="registration-form-input"
                                            />
                                        </div>
                                        <div className="space-y-2 md:col-span-2">
                                            <FieldLabel htmlFor="ur-doctor-image">Doctor Image</FieldLabel>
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
                                                            onClick={() => setImageFile(null)}
                                                        >
                                                            Remove
                                                        </Button>
                                                    </div>
                                                ) : (form.NetworkImageURL && form.NetworkImageURL !== 'null') ? (
                                                    <div className="flex items-center justify-between w-full">
                                                        <div className="flex items-center gap-2 min-w-0 pr-4">
                                                            <div className="h-10 w-10 shrink-0 bg-coral/10 rounded flex items-center justify-center text-coral overflow-hidden">
                                                                <img
                                                                    src={form.NetworkImageURL}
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
                                                                setField('NetworkImageURL', '');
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
                                                            htmlFor="ur-doctor-image"
                                                            className="inline-flex h-9 cursor-pointer items-center justify-center rounded-md border border-input bg-background px-3 text-xs font-semibold text-coral hover:bg-muted/30 transition-colors shadow-sm"
                                                        >
                                                            Choose File
                                                        </label>
                                                        <input
                                                            id="ur-doctor-image"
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
                                    </>
                                )}
                                {form.Role === 'Doctor' && (
                                    <>
                                        <div className="space-y-2">
                                            <FieldLabel htmlFor="ur-fee" required>Consultation Fee</FieldLabel>
                                            <Input
                                                id="ur-fee"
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
                                            <FieldLabel htmlFor="ur-rating" required>Rating</FieldLabel>
                                            <Input
                                                id="ur-rating"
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
                                    </>
                                )}

                                {isDoctorMode && (
                                    <div className="space-y-2 md:col-span-2 border-t border-border pt-4 mt-2">
                                        <FieldLabel>Regulatory Documents</FieldLabel>
                                        <p className="text-xs text-muted-foreground mb-2">
                                            Upload Medical Council Registration, Degree certificates, Identity proof
                                        </p>
                                        <label
                                            htmlFor="ur-doc-upload"
                                            onDragOver={handleDragOver}
                                            onDragLeave={handleDragLeave}
                                            onDrop={handleDrop}
                                            className={cn(
                                                "flex min-h-[120px] cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed px-4 py-6 text-center transition-colors",
                                                isDragging
                                                    ? "border-coral bg-coral/10"
                                                     : "border-coral/40 bg-muted/30 hover:bg-muted/50"
                                            )}
                                        >
                                            <Upload className="mb-2 h-8 w-8 text-coral opacity-80" />
                                            <span className="text-sm font-medium text-coral">Drag files here or Click to select</span>
                                            <input
                                                id="ur-doc-upload"
                                                type="file"
                                                className="sr-only"
                                                multiple
                                                accept=".pdf,.png,.jpg,.jpeg"
                                                onChange={handleFileChange}
                                            />
                                        </label>

                                        {uploadedFiles.length > 0 && (
                                            <div className="mt-3 space-y-1.5">
                                                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                                                    Selected Files
                                                </p>
                                                <div className="border border-border rounded-lg divide-y divide-border bg-card">
                                                     {uploadedFiles.map((file, idx) => (
                                                         <div key={file.id} className="flex items-center justify-between p-2.5 text-xs">
                                                             <div className="min-w-0 flex-1 pr-4">
                                                                 <p className="font-medium text-foreground truncate">{file.name}</p>
                                                                 <p className="text-[10px] text-muted-foreground mt-0.5">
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
                                                                 className="h-7 w-7 text-muted-foreground hover:text-destructive hover:bg-destructive/10 shrink-0"
                                                             >
                                                                 <Trash2 className="h-3.5 w-3.5" />
                                                             </Button>
                                                         </div>
                                                     ))}
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>
                        </div>
                    )}
                </div>

                <div className="flex flex-shrink-0 justify-end gap-3 border-t border-border bg-background px-6 py-4">
                    <Button
                        type="button"
                        variant="outline"
                        className="btn-coral-outline min-w-[100px] text-sm"
                        disabled={isLoadingDetail || isSaving}
                        onClick={() => onOpenChange(false)}
                    >
                        Cancel
                    </Button>
                    <Button
                        type="button"
                        className="btn-coral min-w-[100px] text-sm"
                        disabled={!form.Role || isLoadingDetail || isSaving}
                        onClick={() => void handleSave()}
                    >
                        {isSaving
                            ? editRowId?.trim()
                                ? 'Updating…'
                                : 'Saving…'
                            : editRowId?.trim()
                                ? 'Update'
                                : 'Save'}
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
