import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import {
    Accordion,
    AccordionContent,
    AccordionItem,
    AccordionTrigger,
} from '@/components/ui/accordion';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import {
    getEmailValidationError,
    getPhoneValidationError,
    sanitizePhoneInput,
} from '@/lib/formValidation';
import {
    fetchOrganizationDetailsForEdit,
    interpretOrganizationSaveResponse,
    saveOrganizationRegistration,
} from '@/lib/organizationOnboardingWorkflow';
import { cn } from '@/lib/utils';

export type OrganisationRegistrationFormValues = {
    OrganisationName: string;
    OrganisationPhone: string;
    Website: string;
    OrganisationEmail: string;
    OrganisationTagline: string;
    GSTNo: string;
    OrganisationDescription: string;
    Type: string;
    DLNo: string;
    HasPharmacy: string;
    Title: string;
    ContactName: string;
    ContactEmail: string;
    ContactPhone: string;
    UserType: string;
    IsDoctor: string;
    PracticeID: string;
    AddressLine1: string;
    AddressLine2: string;
    AddressLine3: string;
    Pincode: string;
    Country: string;
    State: string;
    City: string;
    LogoURL: string;
    OpenAIKey: string;
    GeminiAPIKey: string;
    OpenAIKeyID: string;
    RazorpayAPIKey: string;
    OpenAIKeyProjectID: string;
    RazorpayAPISecret: string;
    Initials: string;
    InitialClinicSymptoms: string;
    IntakeSystemPrompt: string;
    InitialClinicInstruction: string;
    hasDoctorSuggestion: string;
    IsHmsPortalActive: string;
    hasPayAtCounter: string;
    hasAiVoiceConsultation: string;
    hasAiTextConsultation: string;
    googlemeetcoordinator: string[];
};

const emptyForm = (): OrganisationRegistrationFormValues => ({
    OrganisationName: '',
    OrganisationPhone: '',
    Website: '',
    OrganisationEmail: '',
    OrganisationTagline: '',
    GSTNo: '',
    OrganisationDescription: '',
    Type: '',
    DLNo: '',
    HasPharmacy: 'No',
    Title: '',
    ContactName: '',
    ContactEmail: '',
    ContactPhone: '',
    UserType: '',
    IsDoctor: '',
    PracticeID: '',
    AddressLine1: '',
    AddressLine2: '',
    AddressLine3: '',
    Pincode: '',
    Country: '',
    State: '',
    City: '',
    LogoURL: '',
    OpenAIKey: '',
    GeminiAPIKey: '',
    OpenAIKeyID: '',
    RazorpayAPIKey: '',
    OpenAIKeyProjectID: '',
    RazorpayAPISecret: '',
    Initials: '',
    InitialClinicSymptoms: '',
    IntakeSystemPrompt: '',
    InitialClinicInstruction: '',
    hasDoctorSuggestion: 'No',
    IsHmsPortalActive: 'No',
    hasPayAtCounter: 'No',
    hasAiVoiceConsultation: 'No',
    hasAiTextConsultation: 'No',
    googlemeetcoordinator: [''],
});

const USER_TYPES = [
    'Admin',
    'Front Office',
    'Cashier',
    'Doctor',
    'Nurse',
    'Pharmacist',
    'Lab Technician',
    'Auditor',
] as const;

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

const inputClass = 'registration-form-input';
const identityReadOnlyInputClass = cn(inputClass, 'cursor-not-allowed bg-slate-100');

export type OrganisationRegistrationFormDialogProps = {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onSaved?: () => void;
    /** When set, loads fields via `getOrgDetails` + `rowID` on the organisation onboarding workflow. */
    editRowId?: string | null;
    /** Display registration id from list (`OrganisationRegistrationID` on save when editing). */
    organisationRegistrationId?: string | null;
};

export function OrganisationRegistrationFormDialog({
    open,
    onOpenChange,
    onSaved,
    editRowId = null,
    organisationRegistrationId = null,
}: OrganisationRegistrationFormDialogProps) {
    const { toast } = useToast();
    const [form, setForm] = useState<OrganisationRegistrationFormValues>(emptyForm);
    const [isLoadingDetail, setIsLoadingDetail] = useState(false);
    const [isSaving, setIsSaving] = useState(false);
    const isEditMode = Boolean(editRowId?.trim());

    useEffect(() => {
        if (!open) {
            setIsLoadingDetail(false);
            setIsSaving(false);
            return;
        }

        const ac = new AbortController();

        const run = async () => {
            const id = editRowId?.trim();
            if (!id) {
                setForm(emptyForm());
                setIsLoadingDetail(false);
                return;
            }

            setIsLoadingDetail(true);
            setForm(emptyForm());

            const { values, error } = await fetchOrganizationDetailsForEdit(id, ac.signal);
            if (ac.signal.aborted) return;

            setIsLoadingDetail(false);

            if (error) {
                toast({
                    title: 'Could not load organisation',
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
        // onOpenChange intentionally omitted (parent may not be stable).
    }, [open, editRowId, toast]);

    const setField = useCallback(
        <K extends keyof OrganisationRegistrationFormValues>(key: K, value: OrganisationRegistrationFormValues[K]) => {
            setForm((prev) => ({ ...prev, [key]: value }));
        },
        [],
    );

    const handleAddCoordinatorEmail = () => {
        setForm((prev) => ({
            ...prev,
            googlemeetcoordinator: [...prev.googlemeetcoordinator, ''],
        }));
    };

    const handleUpdateCoordinatorEmail = (index: number, val: string) => {
        setForm((prev) => {
            const updated = [...(prev.googlemeetcoordinator || [])];
            updated[index] = val;
            return { ...prev, googlemeetcoordinator: updated };
        });
    };

    const handleRemoveCoordinatorEmail = (index: number) => {
        setForm((prev) => {
            const updated = (prev.googlemeetcoordinator || []).filter((_, i) => i !== index);
            return {
                ...prev,
                googlemeetcoordinator: updated.length > 0 ? updated : [''],
            };
        });
    };

    const handleSave = async () => {
        if (isLoadingDetail || isSaving) return;
        if (!form.OrganisationName.trim()) {
            toast({
                title: 'Organisation name required',
                description: 'Please enter the organisation name.',
                variant: 'destructive',
            });
            return;
        }
        if (!form.OrganisationPhone.trim()) {
            toast({
                title: 'Organisation phone number required',
                description: 'Please enter the organisation phone number.',
                variant: 'destructive',
            });
            return;
        }
        if (!form.OrganisationEmail.trim()) {
            toast({
                title: 'Organisation email required',
                description: 'Please enter the organisation email.',
                variant: 'destructive',
            });
            return;
        }
        const orgEmailError = getEmailValidationError(form.OrganisationEmail);
        if (orgEmailError) {
            toast({
                title: 'Invalid organisation email',
                description: orgEmailError,
                variant: 'destructive',
            });
            return;
        }
        const orgPhoneError = getPhoneValidationError(form.OrganisationPhone);
        if (orgPhoneError) {
            toast({
                title: 'Invalid organisation phone number',
                description: orgPhoneError,
                variant: 'destructive',
            });
            return;
        }
        if (!form.GSTNo.trim()) {
            toast({
                title: 'GST number required',
                description: 'Please enter the GST number.',
                variant: 'destructive',
            });
            return;
        }
        if (!form.DLNo.trim()) {
            toast({
                title: 'DL number required',
                description: 'Please enter the DL number.',
                variant: 'destructive',
            });
            return;
        }
        if (form.HasPharmacy !== 'yes' && form.HasPharmacy !== 'no') {
            toast({
                title: 'Pharmacy selection required',
                description: 'Please indicate whether the clinic or hospital has a pharmacy.',
                variant: 'destructive',
            });
            return;
        }
        if (!form.ContactName.trim()) {
            toast({
                title: 'User name required',
                description: 'Please enter the user name.',
                variant: 'destructive',
            });
            return;
        }
        if (!form.ContactEmail.trim()) {
            toast({
                title: 'User email ID required',
                description: 'Please enter the user email ID.',
                variant: 'destructive',
            });
            return;
        }
        const userEmailError = getEmailValidationError(form.ContactEmail);
        if (userEmailError) {
            toast({
                title: 'Invalid user email',
                description: userEmailError,
                variant: 'destructive',
            });
            return;
        }
        if (!form.ContactPhone.trim()) {
            toast({
                title: 'User phone number required',
                description: 'Please enter the user phone number.',
                variant: 'destructive',
            });
            return;
        }
        const userPhoneError = getPhoneValidationError(form.ContactPhone);
        if (userPhoneError) {
            toast({
                title: 'Invalid user phone number',
                description: userPhoneError,
                variant: 'destructive',
            });
            return;
        }
        if (!form.UserType.trim()) {
            toast({
                title: 'User type required',
                description: 'Please select a user type.',
                variant: 'destructive',
            });
            return;
        }
        if (form.UserType === 'Admin' && form.IsDoctor !== 'Yes' && form.IsDoctor !== 'No') {
            toast({
                title: 'Doctor selection required',
                description: 'Please indicate whether the admin user is a doctor.',
                variant: 'destructive',
            });
            return;
        }
        if (!form.AddressLine1.trim()) {
            toast({
                title: 'Address Line 1 required',
                description: 'Please enter Address Line 1.',
                variant: 'destructive',
            });
            return;
        }
        if (!form.AddressLine2.trim()) {
            toast({
                title: 'Address Line 2 required',
                description: 'Please enter Address Line 2.',
                variant: 'destructive',
            });
            return;
        }
        if (!form.OpenAIKey.trim()) {
            toast({
                title: 'OpenAI Key required',
                description: 'Please enter the OpenAI Key.',
                variant: 'destructive',
            });
            return;
        }
        if (!form.GeminiAPIKey.trim()) {
            toast({
                title: 'Gemini API Key required',
                description: 'Please enter the Gemini API Key.',
                variant: 'destructive',
            });
            return;
        }
        if (!form.OpenAIKeyID.trim()) {
            toast({
                title: 'OpenAI Key ID required',
                description: 'Please enter the OpenAI Key ID.',
                variant: 'destructive',
            });
            return;
        }
        if (!form.RazorpayAPIKey.trim()) {
            toast({
                title: 'Razorpay API Key required',
                description: 'Please enter the Razorpay API Key.',
                variant: 'destructive',
            });
            return;
        }
        if (!form.OpenAIKeyProjectID.trim()) {
            toast({
                title: 'OpenAI Key Project ID required',
                description: 'Please enter the OpenAI Key Project ID.',
                variant: 'destructive',
            });
            return;
        }
        if (!form.RazorpayAPISecret.trim()) {
            toast({
                title: 'Razorpay API Secret required',
                description: 'Please enter the Razorpay API Secret.',
                variant: 'destructive',
            });
            return;
        }
        if (form.hasDoctorSuggestion !== 'Yes' && form.hasDoctorSuggestion !== 'No') {
            toast({
                title: 'Doctor suggestion selection required',
                description: 'Please indicate whether the clinic has doctor suggestion.',
                variant: 'destructive',
            });
            return;
        }
        if (form.IsHmsPortalActive !== 'Yes' && form.IsHmsPortalActive !== 'No') {
            toast({
                title: 'HMS Portal active selection required',
                description: 'Please indicate whether HMS Portal is active.',
                variant: 'destructive',
            });
            return;
        }
        if (form.hasPayAtCounter !== 'Yes' && form.hasPayAtCounter !== 'No') {
            toast({
                title: 'Pay at counter selection required',
                description: 'Please indicate whether the clinic has pay at counter.',
                variant: 'destructive',
            });
            return;
        }
        if (form.hasAiVoiceConsultation !== 'Yes' && form.hasAiVoiceConsultation !== 'No') {
            toast({
                title: 'AI voice consultation selection required',
                description: 'Please indicate whether the clinic has AI voice consultation.',
                variant: 'destructive',
            });
            return;
        }
        if (form.hasAiTextConsultation !== 'Yes' && form.hasAiTextConsultation !== 'No') {
            toast({
                title: 'AI text consultation selection required',
                description: 'Please indicate whether the clinic has AI text consultation.',
                variant: 'destructive',
            });
            return;
        }

        const coordinatorEmails = form.googlemeetcoordinator || [];
        for (let i = 0; i < coordinatorEmails.length; i++) {
            const email = coordinatorEmails[i].trim();
            if (email) {
                const error = getEmailValidationError(email);
                if (error) {
                    toast({
                        title: 'Invalid Google Meet Coordinator email',
                        description: `Email ${coordinatorEmails.length > 1 ? `#${i + 1} ` : ''}(${email}): ${error}`,
                        variant: 'destructive',
                    });
                    return;
                }
            }
        }

        setIsSaving(true);
        try {
            const { data, error } = await saveOrganizationRegistration(
                form,
                editRowId,
                organisationRegistrationId,
            );
            if (error) {
                toast({
                    title: 'Could not save organisation',
                    description: error,
                    variant: 'destructive',
                });
                return;
            }

            const outcome = interpretOrganizationSaveResponse(data);
            if (!outcome.success) {
                toast({
                    title: 'Could not save organisation',
                    description: outcome.messages.join('\n'),
                    variant: 'destructive',
                });
                return;
            }

            if (editRowId?.trim()) {
                toast({
                    title: 'Organisation updated',
                    description: 'The organisation was saved successfully.',
                });
                onSaved?.();
                onOpenChange(false);
            } else {
                toast({
                    title: 'Initiating onboarding...',
                    description: 'Please wait while the onboarding workflow starts.',
                    duration: 3000,
                });
            }
        } finally {
            setIsSaving(false);
        }
    };

    const scrollClass = 'max-h-[min(650px,calc(90vh-160px))] overflow-y-auto custom-scrollbar pr-1';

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
                            {editRowId?.trim() ? 'Edit Organisation' : 'Organisation Registration'}
                        </DialogTitle>

                    </div>
                </DialogHeader>

                <div className={cn(scrollClass, 'relative px-6 py-5')}>
                    {isLoadingDetail ? (
                        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-background/80 backdrop-blur-[1px]">
                            <div className="h-8 w-8 animate-spin rounded-full border-2 border-coral border-t-transparent" />
                            <p className="text-sm text-muted-foreground">Loading organisation…</p>
                        </div>
                    ) : null}

                    <Accordion type="multiple" defaultValue={['org-details']} className="w-full space-y-6">
                        {/* Organisation Details */}
                        <AccordionItem value="org-details" className="border-none">
                            <AccordionTrigger className="rounded-md bg-slate-100 px-4 py-3 hover:no-underline data-[state=open]:rounded-b-none text-sm font-medium">
                                Organisation Details
                            </AccordionTrigger>
                            <AccordionContent className="pt-6">
                                <div className="grid grid-cols-1 gap-x-6 gap-y-4 md:grid-cols-3">
                                    <div className="space-y-2">
                                        <FieldLabel htmlFor="org-name" required>Organisation Name</FieldLabel>
                                        <Input
                                            id="org-name"
                                            value={form.OrganisationName}
                                            onChange={(e) => setField('OrganisationName', e.target.value)}
                                            className={isEditMode ? identityReadOnlyInputClass : inputClass}
                                            readOnly={isEditMode}
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <FieldLabel htmlFor="org-phone" required>Organisation Phone Number</FieldLabel>
                                        <Input
                                            id="org-phone"
                                            type="tel"
                                            inputMode="numeric"
                                            autoComplete="tel"
                                            maxLength={10}
                                            value={form.OrganisationPhone}
                                            onChange={(e) => setField('OrganisationPhone', sanitizePhoneInput(e.target.value))}
                                            className={isEditMode ? identityReadOnlyInputClass : inputClass}
                                            readOnly={isEditMode}
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <FieldLabel htmlFor="org-web">Website</FieldLabel>
                                        <Input id="org-web" value={form.Website} onChange={(e) => setField('Website', e.target.value)} className={inputClass} />
                                    </div>
                                    <div className="space-y-2">
                                        <FieldLabel htmlFor="org-email" required>Organisation Email</FieldLabel>
                                        <Input
                                            id="org-email"
                                            type="email"
                                            autoComplete="email"
                                            value={form.OrganisationEmail}
                                            onChange={(e) => setField('OrganisationEmail', e.target.value)}
                                            className={isEditMode ? identityReadOnlyInputClass : inputClass}
                                            readOnly={isEditMode}
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <FieldLabel htmlFor="org-tagline">Organisation Tagline</FieldLabel>
                                        <Input id="org-tagline" value={form.OrganisationTagline} onChange={(e) => setField('OrganisationTagline', e.target.value)} className={inputClass} />
                                    </div>
                                    <div className="space-y-2">
                                        <FieldLabel htmlFor="org-gst" required>GST Number</FieldLabel>
                                        <Input id="org-gst" value={form.GSTNo} onChange={(e) => setField('GSTNo', e.target.value)} className={inputClass} />
                                    </div>
                                    <div className="space-y-2">
                                        <FieldLabel htmlFor="org-desc">Organisation Description</FieldLabel>
                                        <Textarea id="org-desc" value={form.OrganisationDescription} onChange={(e) => setField('OrganisationDescription', e.target.value)} className={cn(inputClass, 'min-h-[80px] resize-none')} />
                                    </div>
                                    <div className="space-y-2">
                                        <FieldLabel htmlFor="org-type">Type</FieldLabel>
                                        <Select value={form.Type || undefined} onValueChange={(val) => setField('Type', val)}>
                                            <SelectTrigger id="org-type" className={inputClass}>
                                                <SelectValue placeholder="Select" />
                                            </SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value="Hospital">Hospital</SelectItem>
                                                <SelectItem value="Clinic">Clinic</SelectItem>
                                                <SelectItem value="Lab">Lab</SelectItem>
                                            </SelectContent>
                                        </Select>
                                    </div>
                                    <div className="space-y-2">
                                        <FieldLabel htmlFor="org-dl" required>DL Number</FieldLabel>
                                        <Input id="org-dl" value={form.DLNo} onChange={(e) => setField('DLNo', e.target.value)} className={inputClass} />
                                    </div>
                                    <div className="space-y-2 md:col-span-3">
                                        <FieldLabel required>Does the clinic or hospital have a pharmacy?</FieldLabel>
                                        <div className="flex gap-6 items-center h-10">
                                            <label className="flex items-center gap-2 cursor-pointer text-sm font-medium text-foreground hover:text-coral transition-colors">
                                                <input
                                                    type="radio"
                                                    name="hasPharmacy"
                                                    value="yes"
                                                    checked={form.HasPharmacy === 'yes'}
                                                    onChange={() => setField('HasPharmacy', 'yes')}
                                                    className="h-4 w-4 border-input text-coral focus:ring-coral accent-coral cursor-pointer"
                                                />
                                                Yes
                                            </label>
                                            <label className="flex items-center gap-2 cursor-pointer text-sm font-medium text-foreground hover:text-coral transition-colors">
                                                <input
                                                    type="radio"
                                                    name="hasPharmacy"
                                                    value="no"
                                                    checked={form.HasPharmacy === 'no'}
                                                    onChange={() => setField('HasPharmacy', 'no')}
                                                    className="h-4 w-4 border-input text-coral focus:ring-coral accent-coral cursor-pointer"
                                                />
                                                No
                                            </label>
                                        </div>
                                    </div>
                                </div>
                            </AccordionContent>
                        </AccordionItem>

                        {/* User Details */}
                        <AccordionItem value="user-details" className="border-none">
                            <AccordionTrigger className="rounded-md bg-slate-100 px-4 py-3 hover:no-underline data-[state=open]:rounded-b-none text-sm font-medium">
                                User Details
                            </AccordionTrigger>
                            <AccordionContent className="pt-6">
                                <div className="grid grid-cols-1 gap-x-6 gap-y-4 md:grid-cols-2">
                                    <div className="space-y-2">
                                        <FieldLabel htmlFor="user-title">Title</FieldLabel>
                                        <Select value={form.Title || undefined} onValueChange={(val) => setField('Title', val)}>
                                            <SelectTrigger id="user-title" className={inputClass}>
                                                <SelectValue placeholder="Select" />
                                            </SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value="Dr.">Dr.</SelectItem>
                                                <SelectItem value="Mr.">Mr.</SelectItem>
                                                <SelectItem value="Ms.">Ms.</SelectItem>
                                                <SelectItem value="Mrs.">Mrs.</SelectItem>
                                            </SelectContent>
                                        </Select>
                                    </div>
                                    <div className="space-y-2">
                                        <FieldLabel htmlFor="user-name" required>User Name</FieldLabel>
                                        <Input id="user-name" value={form.ContactName} onChange={(e) => setField('ContactName', e.target.value)} className={inputClass} />
                                    </div>
                                    <div className="space-y-2">
                                        <FieldLabel htmlFor="user-email" required>User Email ID</FieldLabel>
                                        <Input
                                            id="user-email"
                                            type="email"
                                            autoComplete="email"
                                            value={form.ContactEmail}
                                            onChange={(e) => setField('ContactEmail', e.target.value)}
                                            className={isEditMode ? identityReadOnlyInputClass : inputClass}
                                            readOnly={isEditMode}
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <FieldLabel htmlFor="user-phone" required>User Phone Number</FieldLabel>
                                        <Input
                                            id="user-phone"
                                            type="tel"
                                            inputMode="numeric"
                                            autoComplete="tel"
                                            maxLength={10}
                                            value={form.ContactPhone}
                                            onChange={(e) => setField('ContactPhone', sanitizePhoneInput(e.target.value))}
                                            className={isEditMode ? identityReadOnlyInputClass : inputClass}
                                            readOnly={isEditMode}
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <FieldLabel htmlFor="user-type" required>User Type</FieldLabel>
                                        <Select
                                            value={form.UserType || undefined}
                                            onValueChange={(val) => {
                                                setForm((prev) => ({
                                                    ...prev,
                                                    UserType: val,
                                                    IsDoctor: val === 'Admin' ? (prev.IsDoctor || 'Yes') : '',
                                                }));
                                            }}
                                        >
                                            <SelectTrigger id="user-type" className={inputClass}>
                                                <SelectValue placeholder="Select" />
                                            </SelectTrigger>
                                            <SelectContent>
                                                {USER_TYPES.map((type) => (
                                                    <SelectItem key={type} value={type}>
                                                        {type}
                                                    </SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                    </div>
                                    <div className="space-y-2">
                                        <FieldLabel htmlFor="practice-id">Practice ID</FieldLabel>
                                        <Input id="practice-id" value={form.PracticeID} onChange={(e) => setField('PracticeID', e.target.value)} className={inputClass} />
                                    </div>
                                    {form.UserType === 'Admin' ? (
                                        <div className="space-y-2 md:col-span-2">
                                            <FieldLabel required>Is the user a doctor?</FieldLabel>
                                            <div className="flex gap-6 items-center h-10">
                                                <label className="flex items-center gap-2 cursor-pointer text-sm font-medium text-foreground hover:text-coral transition-colors">
                                                    <input
                                                        type="radio"
                                                        name="isDoctor"
                                                        value="Yes"
                                                        checked={form.IsDoctor === 'Yes'}
                                                        onChange={() => setField('IsDoctor', 'Yes')}
                                                        className="h-4 w-4 border-input text-coral focus:ring-coral accent-coral cursor-pointer"
                                                    />
                                                    Yes
                                                </label>
                                                <label className="flex items-center gap-2 cursor-pointer text-sm font-medium text-foreground hover:text-coral transition-colors">
                                                    <input
                                                        type="radio"
                                                        name="isDoctor"
                                                        value="No"
                                                        checked={form.IsDoctor === 'No'}
                                                        onChange={() => setField('IsDoctor', 'No')}
                                                        className="h-4 w-4 border-input text-coral focus:ring-coral accent-coral cursor-pointer"
                                                    />
                                                    No
                                                </label>
                                            </div>
                                        </div>
                                    ) : null}
                                </div>
                            </AccordionContent>
                        </AccordionItem>

                        {/* Address Details */}
                        <AccordionItem value="address-details" className="border-none">
                            <AccordionTrigger className="rounded-md bg-slate-100 px-4 py-3 hover:no-underline data-[state=open]:rounded-b-none text-sm font-medium">
                                Address Details
                            </AccordionTrigger>
                            <AccordionContent className="pt-6">
                                <div className="space-y-4">
                                    <div className="space-y-2">
                                        <FieldLabel htmlFor="addr-1" required>Address Line 1</FieldLabel>
                                        <Input id="addr-1" value={form.AddressLine1} onChange={(e) => setField('AddressLine1', e.target.value)} className={inputClass} />
                                    </div>
                                    <div className="space-y-2">
                                        <FieldLabel htmlFor="addr-2" required>Address Line 2</FieldLabel>
                                        <Input id="addr-2" value={form.AddressLine2} onChange={(e) => setField('AddressLine2', e.target.value)} className={inputClass} />
                                    </div>
                                    <div className="space-y-2">
                                        <FieldLabel htmlFor="addr-3">Address Line 3</FieldLabel>
                                        <Input id="addr-3" value={form.AddressLine3} onChange={(e) => setField('AddressLine3', e.target.value)} className={inputClass} />
                                    </div>
                                    <div className="grid grid-cols-1 gap-x-6 gap-y-4 md:grid-cols-2">
                                        <div className="space-y-2">
                                            <FieldLabel htmlFor="pincode">Pincode</FieldLabel>
                                            <Input id="pincode" value={form.Pincode} onChange={(e) => setField('Pincode', e.target.value)} className={inputClass} />
                                        </div>
                                        <div className="space-y-2">
                                            <FieldLabel htmlFor="country">Country</FieldLabel>
                                            <Input id="country" value={form.Country} onChange={(e) => setField('Country', e.target.value)} className={inputClass} />
                                        </div>
                                    </div>
                                    <div className="grid grid-cols-1 gap-x-6 gap-y-4 md:grid-cols-2">
                                        <div className="space-y-2">
                                            <FieldLabel htmlFor="state">State</FieldLabel>
                                            <Input id="state" value={form.State} onChange={(e) => setField('State', e.target.value)} className={inputClass} />
                                        </div>
                                        <div className="space-y-2">
                                            <FieldLabel htmlFor="city">City</FieldLabel>
                                            <Input id="city" value={form.City} onChange={(e) => setField('City', e.target.value)} className={inputClass} />
                                        </div>
                                    </div>
                                    <div className="space-y-2">
                                        <FieldLabel htmlFor="logo-url">Logo URL</FieldLabel>
                                        <Input id="logo-url" value={form.LogoURL} onChange={(e) => setField('LogoURL', e.target.value)} className={inputClass} />
                                    </div>
                                </div>
                            </AccordionContent>
                        </AccordionItem>

                        {/* API Keys */}
                        <AccordionItem value="api-keys" className="border-none">
                            <AccordionTrigger className="rounded-md bg-slate-100 px-4 py-3 hover:no-underline data-[state=open]:rounded-b-none text-sm font-medium">
                                API Keys
                            </AccordionTrigger>
                            <AccordionContent className="pt-6">
                                <div className="grid grid-cols-1 gap-x-6 gap-y-4 md:grid-cols-2">
                                    <div className="space-y-2">
                                        <FieldLabel htmlFor="openai-key" required>OpenAI Key</FieldLabel>
                                        <Input id="openai-key" value={form.OpenAIKey} onChange={(e) => setField('OpenAIKey', e.target.value)} className={inputClass} />
                                    </div>
                                    <div className="space-y-2">
                                        <FieldLabel htmlFor="gemini-key" required>Gemini API Key</FieldLabel>
                                        <Input id="gemini-key" value={form.GeminiAPIKey} onChange={(e) => setField('GeminiAPIKey', e.target.value)} className={inputClass} />
                                    </div>
                                    <div className="space-y-2">
                                        <FieldLabel htmlFor="openai-id" required>OpenAI Key ID</FieldLabel>
                                        <Input id="openai-id" value={form.OpenAIKeyID} onChange={(e) => setField('OpenAIKeyID', e.target.value)} className={inputClass} />
                                    </div>
                                    <div className="space-y-2">
                                        <FieldLabel htmlFor="razorpay-key" required>Razorpay API Key</FieldLabel>
                                        <Input id="razorpay-key" value={form.RazorpayAPIKey} onChange={(e) => setField('RazorpayAPIKey', e.target.value)} className={inputClass} />
                                    </div>
                                    <div className="space-y-2">
                                        <FieldLabel htmlFor="openai-proj" required>OpenAI Key Project ID</FieldLabel>
                                        <Input id="openai-proj" value={form.OpenAIKeyProjectID} onChange={(e) => setField('OpenAIKeyProjectID', e.target.value)} className={inputClass} />
                                    </div>
                                    <div className="space-y-2">
                                        <FieldLabel htmlFor="razorpay-sec" required>Razorpay API Secret</FieldLabel>
                                        <Input id="razorpay-sec" value={form.RazorpayAPISecret} onChange={(e) => setField('RazorpayAPISecret', e.target.value)} className={inputClass} />
                                    </div>
                                </div>
                            </AccordionContent>
                        </AccordionItem>
                        <AccordionItem value="additional-info" className="border-none">
                            <AccordionTrigger className="rounded-md bg-slate-100 px-4 py-3 hover:no-underline data-[state=open]:rounded-b-none text-sm font-medium">
                                Clinical Intake Configuration
                            </AccordionTrigger>
                            <AccordionContent className="pt-6">
                                <div className="grid grid-cols-1 gap-x-6 gap-y-4">
                                    <div className="space-y-2">
                                        <FieldLabel htmlFor="clinic-symptoms">Initial Clinic Symptoms</FieldLabel>
                                        <Textarea id="clinic-symptoms" value={form.InitialClinicSymptoms} onChange={(e) => setField('InitialClinicSymptoms', e.target.value)} className={cn(inputClass, 'min-h-[100px]')} />
                                    </div>
                                    <div className="space-y-2">
                                        <FieldLabel htmlFor="system-prompt">Intake System Prompt</FieldLabel>
                                        <Textarea id="system-prompt" value={form.IntakeSystemPrompt} onChange={(e) => setField('IntakeSystemPrompt', e.target.value)} className={cn(inputClass, 'min-h-[150px]')} />
                                    </div>
                                    <div className="space-y-2">
                                        <FieldLabel htmlFor="clinic-instruction">Initial Clinic Instruction</FieldLabel>
                                        <Textarea id="clinic-instruction" value={form.InitialClinicInstruction} onChange={(e) => setField('InitialClinicInstruction', e.target.value)} className={cn(inputClass, 'min-h-[100px]')} />
                                    </div>
                                </div>
                            </AccordionContent>
                        </AccordionItem>
                        {/* Other Settings */}
                        <AccordionItem value="other-settings" className="border-none">
                            <AccordionTrigger className="rounded-md bg-slate-100 px-4 py-3 hover:no-underline data-[state=open]:rounded-b-none text-sm font-medium">
                                Other Settings
                            </AccordionTrigger>
                            <AccordionContent className="pt-6">
                                <div className="grid grid-cols-1 gap-x-6 gap-y-4 md:grid-cols-2">
                                    <div className="space-y-2">
                                        <FieldLabel required>Has Doctor Suggestion?</FieldLabel>
                                        <div className="flex gap-6 items-center h-10">
                                            <label className="flex items-center gap-2 cursor-pointer text-sm font-medium text-foreground hover:text-coral transition-colors">
                                                <input type="radio" name="hasDoctorSuggestion" value="Yes" checked={form.hasDoctorSuggestion === 'Yes'} onChange={() => setField('hasDoctorSuggestion', 'Yes')} className="h-4 w-4 border-input text-coral focus:ring-coral accent-coral cursor-pointer" />
                                                Yes
                                            </label>
                                            <label className="flex items-center gap-2 cursor-pointer text-sm font-medium text-foreground hover:text-coral transition-colors">
                                                <input type="radio" name="hasDoctorSuggestion" value="No" checked={form.hasDoctorSuggestion === 'No'} onChange={() => setField('hasDoctorSuggestion', 'No')} className="h-4 w-4 border-input text-coral focus:ring-coral accent-coral cursor-pointer" />
                                                No
                                            </label>
                                        </div>
                                    </div>
                                    <div className="space-y-2">
                                        <FieldLabel required>Is HMS Portal Active?</FieldLabel>
                                        <div className="flex gap-6 items-center h-10">
                                            <label className="flex items-center gap-2 cursor-pointer text-sm font-medium text-foreground hover:text-coral transition-colors">
                                                <input type="radio" name="IsHmsPortalActive" value="Yes" checked={form.IsHmsPortalActive === 'Yes'} onChange={() => setField('IsHmsPortalActive', 'Yes')} className="h-4 w-4 border-input text-coral focus:ring-coral accent-coral cursor-pointer" />
                                                Yes
                                            </label>
                                            <label className="flex items-center gap-2 cursor-pointer text-sm font-medium text-foreground hover:text-coral transition-colors">
                                                <input type="radio" name="IsHmsPortalActive" value="No" checked={form.IsHmsPortalActive === 'No'} onChange={() => setField('IsHmsPortalActive', 'No')} className="h-4 w-4 border-input text-coral focus:ring-coral accent-coral cursor-pointer" />
                                                No
                                            </label>
                                        </div>
                                    </div>
                                    <div className="space-y-2">
                                        <FieldLabel required>Has Pay at Counter?</FieldLabel>
                                        <div className="flex gap-6 items-center h-10">
                                            <label className="flex items-center gap-2 cursor-pointer text-sm font-medium text-foreground hover:text-coral transition-colors">
                                                <input type="radio" name="hasPayAtCounter" value="Yes" checked={form.hasPayAtCounter === 'Yes'} onChange={() => setField('hasPayAtCounter', 'Yes')} className="h-4 w-4 border-input text-coral focus:ring-coral accent-coral cursor-pointer" />
                                                Yes
                                            </label>
                                            <label className="flex items-center gap-2 cursor-pointer text-sm font-medium text-foreground hover:text-coral transition-colors">
                                                <input type="radio" name="hasPayAtCounter" value="No" checked={form.hasPayAtCounter === 'No'} onChange={() => setField('hasPayAtCounter', 'No')} className="h-4 w-4 border-input text-coral focus:ring-coral accent-coral cursor-pointer" />
                                                No
                                            </label>
                                        </div>
                                    </div>
                                    <div className="space-y-2">
                                        <FieldLabel required>Has AI Voice Consultation?</FieldLabel>
                                        <div className="flex gap-6 items-center h-10">
                                            <label className="flex items-center gap-2 cursor-pointer text-sm font-medium text-foreground hover:text-coral transition-colors">
                                                <input type="radio" name="hasAiVoiceConsultation" value="Yes" checked={form.hasAiVoiceConsultation === 'Yes'} onChange={() => setField('hasAiVoiceConsultation', 'Yes')} className="h-4 w-4 border-input text-coral focus:ring-coral accent-coral cursor-pointer" />
                                                Yes
                                            </label>
                                            <label className="flex items-center gap-2 cursor-pointer text-sm font-medium text-foreground hover:text-coral transition-colors">
                                                <input type="radio" name="hasAiVoiceConsultation" value="No" checked={form.hasAiVoiceConsultation === 'No'} onChange={() => setField('hasAiVoiceConsultation', 'No')} className="h-4 w-4 border-input text-coral focus:ring-coral accent-coral cursor-pointer" />
                                                No
                                            </label>
                                        </div>
                                    </div>
                                    <div className="space-y-2">
                                        <FieldLabel required>Has AI Text Consultation?</FieldLabel>
                                        <div className="flex gap-6 items-center h-10">
                                            <label className="flex items-center gap-2 cursor-pointer text-sm font-medium text-foreground hover:text-coral transition-colors">
                                                <input type="radio" name="hasAiTextConsultation" value="Yes" checked={form.hasAiTextConsultation === 'Yes'} onChange={() => setField('hasAiTextConsultation', 'Yes')} className="h-4 w-4 border-input text-coral focus:ring-coral accent-coral cursor-pointer" />
                                                Yes
                                            </label>
                                            <label className="flex items-center gap-2 cursor-pointer text-sm font-medium text-foreground hover:text-coral transition-colors">
                                                <input type="radio" name="hasAiTextConsultation" value="No" checked={form.hasAiTextConsultation === 'No'} onChange={() => setField('hasAiTextConsultation', 'No')} className="h-4 w-4 border-input text-coral focus:ring-coral accent-coral cursor-pointer" />
                                                No
                                            </label>
                                        </div>
                                    </div>
                                    <div className="space-y-3 md:col-span-2 pt-2 border-t border-border/60">
                                        <FieldLabel htmlFor="googlemeetcoordinator">Google Meet Coordinator Email(s)</FieldLabel>
                                        <div className="space-y-2">
                                            {(form.googlemeetcoordinator || ['']).map((email, idx) => (
                                                <div key={idx} className="flex items-center gap-2">
                                                    <Input
                                                        type="email"
                                                        placeholder="e.g. coordinator@example.com"
                                                        value={email}
                                                        onChange={(e) => handleUpdateCoordinatorEmail(idx, e.target.value)}
                                                        className={inputClass}
                                                    />
                                                    {(form.googlemeetcoordinator || []).length > 1 && (
                                                        <Button
                                                            type="button"
                                                            variant="ghost"
                                                            size="icon"
                                                            className="h-10 w-10 text-muted-foreground hover:text-destructive flex-shrink-0"
                                                            onClick={() => handleRemoveCoordinatorEmail(idx)}
                                                            title="Remove email"
                                                        >
                                                            <Trash2 className="h-4 w-4" />
                                                        </Button>
                                                    )}
                                                </div>
                                            ))}
                                        </div>
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            onClick={handleAddCoordinatorEmail}
                                            className="mt-1 gap-1 text-xs text-coral border-coral/30 hover:bg-coral/10 hover:text-coral"
                                        >
                                            <Plus className="h-3.5 w-3.5" /> Add Email
                                        </Button>
                                    </div>
                                </div>
                            </AccordionContent>
                        </AccordionItem>
                    </Accordion>
                </div>

                <div className="flex flex-shrink-0 justify-end gap-3 border-t border-border bg-background px-6 py-4">
                    <Button
                        type="button"
                        variant="outline"
                        className="btn-coral-outline min-w-[100px] text-sm"
                        onClick={() => onOpenChange(false)}
                        disabled={isLoadingDetail || isSaving}
                    >
                        Cancel
                    </Button>
                    <Button
                        type="button"
                        className="btn-coral min-w-[100px] text-sm"
                        onClick={() => void handleSave()}
                        disabled={isLoadingDetail || isSaving}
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
        </Dialog>
    );
}
