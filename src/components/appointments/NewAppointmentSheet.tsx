import { useState, useEffect, useCallback, useRef } from 'react';
import { useToast } from '@/hooks/use-toast';
import {
    Sheet,
    SheetContent,
} from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import PatientInfoForm from '@/components/patient/PatientInfoForm';
import EditPatientForm from '@/components/patient/EditPatientForm';
import SelectSpecialistSheet from '@/components/patient/SelectSpecialistSheet';
import type { Network, SchedulePayload } from '@/components/patient/SelectSpecialistSheet';
import { postToWorkflow } from '@/lib/api';
import { cn } from '@/lib/utils';
import { PhoneInput } from '@/components/ui/phone-input';
import { formatPatientAgeFromRecord } from '@/lib/patientAge';
import {
    formatPhoneForStorage,
    validateNationalPhoneNumber,
} from '@/lib/phoneCountries';
import { patientDisplayNameParts, parsePatientGdidFromSchedulingRow, parsePatientsFromGetAllPatientsResponse } from '@/lib/patientSchedulingDetails';

type SpecialistHandoff = {
    myself: Network | null;
    networks: Network[];
    payload: SchedulePayload;
};

interface Patient {
    Patient_GDID?: number;
    Title?: string;
    Name?: string;
    Surname?: string;
    PatientName?: string;
    PatientSurname?: string;
    DOB?: string;
    Age?: number;
    Month?: number;
    Days?: number;
    AgeType?: string;
    Gender?: string;
    [key: string]: unknown;
}

interface NewAppointmentSheetProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    /** Fired after patient create/update succeeds (e.g. refetch patients list). */
    onPatientSaved?: () => void;
    /** Fired after confirmSchedule succeeds (e.g. refetch appointments list). */
    onScheduled?: () => void;
    /** When set, opens Patient Info in edit mode for this GDID (skips phone search). */
    initialPatientGdid?: string | null;
}

const SCHEDULING_WORKFLOW_ID = 'wf-patientscheduling';

function parsePatientDetailsRow(data: unknown): Record<string, unknown> | null {
    if (!data || !Array.isArray(data) || data.length === 0) return null;
    const rawStr = (data[0] as Record<string, unknown>)?.PatientDetails;
    if (rawStr && typeof rawStr === 'string') {
        try {
            const parsed = JSON.parse(rawStr);
            if (Array.isArray(parsed) && parsed.length > 0) {
                return parsed[0] as Record<string, unknown>;
            }
        } catch {
            return null;
        }
    }
    return null;
}

const NewAppointmentSheet = ({
    open,
    onOpenChange,
    onPatientSaved,
    onScheduled,
    initialPatientGdid = null,
}: NewAppointmentSheetProps) => {
    const { toast } = useToast();
    const [isAddingNewPatient, setIsAddingNewPatient] = useState(false);
    const [phoneCountryIso, setPhoneCountryIso] = useState('IN');
    const [phoneSearch, setPhoneSearch] = useState('');
    const [hasSearchedPhone, setHasSearchedPhone] = useState(false);
    const [phoneSearchResults, setPhoneSearchResults] = useState<Patient[]>([]);
    const [searching, setSearching] = useState(false);
    const [phoneError, setPhoneError] = useState('');

    // Edit mode state
    const [editData, setEditData] = useState<Record<string, any> | null>(null);
    const [loadingPatientDetails, setLoadingPatientDetails] = useState(false);

    /** Specialist picker opened after schedule Continue — rendered outside the Patient Info sheet so that sheet can close. */
    const [specialistHandoff, setSpecialistHandoff] = useState<SpecialistHandoff | null>(null);

    const directEditGdid = initialPatientGdid?.trim() || '';

    const fetchPatientForEdit = useCallback(
        async (gdid: string) => {
            setLoadingPatientDetails(true);
            try {
                const { data, error } = await postToWorkflow<unknown>(SCHEDULING_WORKFLOW_ID, {
                    action: 'getPatientDetailsForm',
                    PatientGDID: gdid,
                });

                if (error) {
                    toast({
                        title: 'Could not load patient',
                        description: typeof error === 'string' ? error : 'Please try again.',
                        variant: 'destructive',
                    });
                    onOpenChange(false);
                    return;
                }

                const details = parsePatientDetailsRow(data);
                if (!details) {
                    toast({
                        title: 'Could not load patient',
                        description: 'Patient details were missing from the response.',
                        variant: 'destructive',
                    });
                    onOpenChange(false);
                    return;
                }

                setEditData(details);
                setIsAddingNewPatient(true);
            } catch (err) {
                console.error('Error fetching patient details', err);
                toast({
                    title: 'Could not load patient',
                    description: 'Please try again.',
                    variant: 'destructive',
                });
                onOpenChange(false);
            } finally {
                setLoadingPatientDetails(false);
            }
        },
        [onOpenChange, toast],
    );

    /** Avoid re-initializing while the sheet stays open (e.g. parent refetch after save). */
    const initSessionRef = useRef<string | null>(null);

    // Reset state when the sheet opens or when edit target changes — not on unrelated parent re-renders.
    useEffect(() => {
        if (!open) {
            initSessionRef.current = null;
            return;
        }

        const sessionKey = directEditGdid || '__new__';
        if (initSessionRef.current === sessionKey) return;
        initSessionRef.current = sessionKey;

        setPhoneError('');
        setSpecialistHandoff(null);

        if (directEditGdid) {
            setPhoneCountryIso('IN');
            setPhoneSearch('');
            setHasSearchedPhone(false);
            setPhoneSearchResults([]);
            setEditData(null);
            setIsAddingNewPatient(false);
            void fetchPatientForEdit(directEditGdid);
            return;
        }

        setPhoneCountryIso('IN');
        setPhoneSearch('');
        setHasSearchedPhone(false);
        setPhoneSearchResults([]);
        setIsAddingNewPatient(false);
        setEditData(null);
        setLoadingPatientDetails(false);
    }, [open, directEditGdid, fetchPatientForEdit]);

    const performPhoneSearch = async () => {
        const validation = validateNationalPhoneNumber(phoneCountryIso, phoneSearch);
        if (!validation.valid) {
            setPhoneError(validation.message ?? 'Please enter a valid phone number');
            return;
        }

        const query = formatPhoneForStorage(phoneCountryIso, phoneSearch);
        setPhoneError('');
        setSearching(true);
        setHasSearchedPhone(true);

        try {
            const { data, error } = await postToWorkflow<unknown>(SCHEDULING_WORKFLOW_ID, {
                action: 'getAllPatients',
                phone: query,
            });

            if (error) {
                console.error('Error searching patients:', error);
                setPhoneSearchResults([]);
                return;
            }

            const parsedPatients = parsePatientsFromGetAllPatientsResponse(data);
            setPhoneSearchResults(parsedPatients as Patient[]);
        } catch (err) {
            console.error('Error in patient search', err);
            setPhoneSearchResults([]);
        } finally {
            setSearching(false);
        }
    };

    // Handle patient selection — fetch full details then open edit form
    const handlePatientSelect = async (patient: Patient) => {
        setLoadingPatientDetails(true);
        try {
            const { data, error } = await postToWorkflow<unknown>(SCHEDULING_WORKFLOW_ID, {
                action: 'getPatientDetails',
                PatientGDID: patient.Patient_GDID,
                phone: formatPhoneForStorage(phoneCountryIso, phoneSearch),
            });

            if (error) {
                console.error('Error fetching patient details:', error);
                return;
            }

            const details = parsePatientDetailsRow(data);
            if (details) {
                setEditData(details);
                setIsAddingNewPatient(true);
            }
        } catch (err) {
            console.error('Error fetching patient details', err);
        } finally {
            setLoadingPatientDetails(false);
        }
    };

    return (
        <>
        <Sheet open={open} onOpenChange={onOpenChange}>
            <SheetContent
                side="right"
                className={cn(
                    'w-full p-0 transition-[max-width] duration-300 ease-in-out',
                    isAddingNewPatient ? 'sm:max-w-[45vw]' : 'sm:max-w-lg',
                )}
            >
                <div className="relative flex h-full flex-col bg-card">
                    <div className="flex h-12 shrink-0 items-center border-b border-border bg-card px-6">
                        <h2 className="text-sm font-semibold text-foreground">
                            {isAddingNewPatient ? 'Patient Info' : 'New Patient'}
                        </h2>
                    </div>

                    {/* Loading overlay for patient details fetch */}
                    {loadingPatientDetails && (
                        <div className="absolute inset-0 z-50 flex items-center justify-center bg-background/70 backdrop-blur-[1px]">
                            <div className="flex flex-col items-center gap-2">
                                <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                                <span className="text-sm text-muted-foreground">Loading patient details…</span>
                            </div>
                        </div>
                    )}

                    {/* Body */}
                    <div className="min-h-0 flex-1 overflow-y-auto">
                        {!isAddingNewPatient ? (
                            <div className="space-y-6 px-6 py-5">
                                <div>
                                    <h3 className="text-sm font-semibold text-foreground">Search Profile</h3>
                                </div>

                                <div className="space-y-4">
                                    <div
                                        onKeyDown={(e) => {
                                            if (e.key === 'Enter') void performPhoneSearch();
                                        }}
                                    >
                                        <PhoneInput
                                            id="new-appointment-phone"
                                            label="Phone"
                                            required
                                            value={phoneSearch}
                                            countryIso={phoneCountryIso}
                                            onValueChange={(val) => {
                                                setPhoneSearch(val);
                                                if (phoneError) setPhoneError('');
                                            }}
                                            onCountryIsoChange={(iso) => {
                                                setPhoneCountryIso(iso);
                                                if (phoneError) setPhoneError('');
                                            }}
                                            errorMessage={phoneError || undefined}
                                            validateOnBlur={false}
                                        />
                                    </div>

                                    <Button
                                        type="button"
                                        className="h-10 w-full text-sm font-medium"
                                        variant="default"
                                        onClick={() => void performPhoneSearch()}
                                        disabled={searching}
                                    >
                                        {searching ? (
                                            <span className="flex items-center gap-2">
                                                <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-primary-foreground/30 border-t-primary-foreground" />
                                                Searching…
                                            </span>
                                        ) : (
                                            'Search'
                                        )}
                                    </Button>
                                </div>

                                {hasSearchedPhone && (
                                    <div className="space-y-3 border-t border-border pt-4">
                                        <h3 className="text-sm font-semibold text-foreground">Results</h3>
                                        <div className="space-y-3">
                                            {phoneSearchResults.length > 0 ? (
                                                phoneSearchResults.map((patient) => (
                                                    <button
                                                        key={
                                                            parsePatientGdidFromSchedulingRow(
                                                                patient as Record<string, unknown>,
                                                            ) ?? patient.Patient_GDID
                                                        }
                                                        type="button"
                                                        className="flex w-full cursor-pointer items-center justify-between rounded-lg border border-border bg-muted/40 px-4 py-3 text-left transition-colors hover:bg-muted"
                                                        onClick={() => void handlePatientSelect(patient)}
                                                    >
                                                        <div className="flex items-center gap-3">
                                                            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10">
                                                                <img
                                                                    src={`${import.meta.env.BASE_URL}images/${patient.Gender === 'Female' ? 'female-user' : 'male-user'}.svg`}
                                                                    alt=""
                                                                    className="h-10 w-10"
                                                                />
                                                            </div>
                                                            <div>
                                                                <p className="text-sm font-semibold text-foreground">
                                                                    {(() => {
                                                                        const n = patientDisplayNameParts(
                                                                            patient as Record<string, unknown>,
                                                                        );
                                                                        return [n.title, n.firstName, n.surname]
                                                                            .filter(Boolean)
                                                                            .join(' ');
                                                                    })()}
                                                                </p>
                                                                <p className="text-xs font-medium text-muted-foreground">
                                                                    {formatPatientAgeFromRecord(patient as Record<string, unknown>)} — {patient.Gender}
                                                                </p>
                                                            </div>
                                                        </div>
                                                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-primary text-primary">
                                                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                                                                <path d="M5 12h14m-7-7 7 7-7 7" />
                                                            </svg>
                                                        </div>
                                                    </button>
                                                ))
                                            ) : (
                                                <p className="text-sm text-muted-foreground">
                                                    No patients found for this phone number.
                                                </p>
                                            )}
                                        </div>

                                        <div className="space-y-4 pt-2">
                                            <div className="flex items-center justify-center">
                                                <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                                                    Or
                                                </span>
                                            </div>
                                            <Button
                                                type="button"
                                                variant="outline"
                                                className="h-10 w-full border-primary text-primary hover:bg-primary/10"
                                                onClick={() => {
                                                    setEditData(null);
                                                    setIsAddingNewPatient(true);
                                                }}
                                            >
                                                Add new patient
                                            </Button>
                                        </div>
                                    </div>
                                )}
                            </div>
                        ) : (
                            <div className="h-full px-6 py-5">
                                {editData && directEditGdid ? (
                                    <EditPatientForm
                                        initialPhone={formatPhoneForStorage(phoneCountryIso, phoneSearch)}
                                        editData={editData}
                                        hideBackToSearch={Boolean(directEditGdid)}
                                        onBackToSearch={() => {
                                            if (directEditGdid) {
                                                onOpenChange(false);
                                                return;
                                            }
                                            setIsAddingNewPatient(false);
                                            setEditData(null);
                                        }}
                                        onClose={() => onOpenChange(false)}
                                        onPatientSaved={onPatientSaved}
                                        onHandoffToSpecialistSelection={(data) => {
                                            setSpecialistHandoff(data);
                                            onOpenChange(false);
                                        }}
                                    />
                                ) : (
                                    <PatientInfoForm
                                        initialPhone={formatPhoneForStorage(phoneCountryIso, phoneSearch)}
                                        editData={editData}
                                        hideBackToSearch={Boolean(directEditGdid)}
                                        onBackToSearch={() => {
                                            if (directEditGdid) {
                                                onOpenChange(false);
                                                return;
                                            }
                                            setIsAddingNewPatient(false);
                                            setEditData(null);
                                        }}
                                        onClose={() => onOpenChange(false)}
                                        onPatientSaved={onPatientSaved}
                                        onHandoffToSpecialistSelection={(data) => {
                                            setSpecialistHandoff(data);
                                            onOpenChange(false);
                                        }}
                                    />
                                )}
                            </div>
                        )}
                    </div>
                </div>
            </SheetContent>
        </Sheet>

        <SelectSpecialistSheet
            open={specialistHandoff !== null}
            onOpenChange={(next) => {
                if (!next) setSpecialistHandoff(null);
            }}
            myself={specialistHandoff?.myself ?? null}
            networks={specialistHandoff?.networks ?? []}
            schedulePayload={specialistHandoff?.payload}
            onConfirmed={() => {
                setSpecialistHandoff(null);
                onScheduled?.();
            }}
        />
        </>
    );
};

export default NewAppointmentSheet;
