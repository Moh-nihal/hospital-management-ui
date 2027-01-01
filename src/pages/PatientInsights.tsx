import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useLocation } from 'react-router-dom';
import { ChevronLeft, FileText, Upload, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import MainLayout from '@/components/layout/MainLayout';
import RiskAssessment from '@/components/patient/RiskAssessment';
import { ExpandableClampText } from '@/components/patient/ExpandableClampText';
import { ReferVisitDialog } from '@/components/patient/ReferVisitDialog';
import { formatPatientAge } from '@/lib/patientAge';
import {
    fetchPatient360Details,
    fetchPatient360Files,
    fetchPatient360VisitHistory,
    type Patient360Details,
    type Patient360File,
    type Patient360Visit,
    type Patient360VisitAttachment,
} from '@/lib/patient360Workflow';
import { PatientFilePreviewSheet, type PatientFilePreviewTarget } from '@/components/patient/PatientFilePreviewSheet';
import { submitPatient360VisitWithMultipartFiles } from '@/lib/patient360VisitMultipartWorkflow';
import { formatPatientListName } from '@/lib/patientDisplay';
import { useToast } from '@/hooks/use-toast';
import { useSocket } from '@/contexts/SocketContext';

function formatDobForDisplay(dob?: string): string {
    if (!dob?.trim()) return '—';
    return dob.replace(/\\\//g, '/');
}

function patient360DisplayName(d: Patient360Details): string {
    return formatPatientListName({
        title: d.Title || '',
        name: [d.Name, d.Surname].filter(Boolean).join(' ').trim() || 'Unknown',
    });
}

function ageGenderLine(d: Patient360Details): string {
    const agePart =
        d.Age != null && String(d.Age).trim() !== ''
            ? formatPatientAge(
                  {
                      ageType: d.AgeType,
                      age: d.Age,
                      month: d.Month,
                      days: d.Days,
                  },
                  'short',
              )
            : '—';
    const g = d.Gender?.trim() || '—';
    return `${agePart} | ${g}`;
}

function getInitials(d: Patient360Details): string {
    const first = (d.Name?.trim() || '')[0]?.toUpperCase() || '';
    const last = (d.Surname?.trim() || '')[0]?.toUpperCase() || '';
    return first + last || '?';
}

function fileCardTitle(f: Patient360File): string {
    return f.FileName?.trim() || f.FileDisplayName?.trim() || 'Untitled file';
}

function fileCardModality(f: Patient360File): string {
    const m = f.Modality?.trim();
    if (m && m.toLowerCase() !== 'not provided') return m;
    const t = f.TestName?.trim();
    if (t && t.toLowerCase() !== 'not provided') return t;
    return 'Report';
}

function fileRowKey(f: Patient360File, index: number): string {
    return f.rowID || f.FileID || `${f.FileName ?? 'file'}-${index}`;
}

function visitDisplayDate(v: Patient360Visit): string {
    return v.VisitedOn?.trim() || v.CreatedOn?.trim() || '—';
}

function isMeaningfulClinicalText(s?: string): boolean {
    const t = s?.trim();
    if (!t) return false;
    if (t.toLowerCase() === 'not provided') return false;
    return true;
}

function visitRowKey(v: Patient360Visit, index: number): string {
    return v.rowID || `visit-${index}`;
}

function attachmentRowKey(att: Patient360VisitAttachment, idx: number): string {
    return att.rowID || att.FileID || `${att.FileName ?? 'att'}-${idx}`;
}

function formatFileSizeBytes(bytes: number): string {
    if (!Number.isFinite(bytes) || bytes < 0) return '—';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function visitProviderLine(v: Patient360Visit): string {
    const name = [v.NetworkTitle, v.NetworkName, v.NetworkSurname]
        .filter(Boolean)
        .map((s) => String(s).trim())
        .join(' ')
        .trim();
    if (!name) return '—';
    const org = v.Organisation_Name?.trim();
    return org ? `${name} - ${org}` : name;
}

type PendingUploadFile = { id: string; file: File };

/** Backend returns HTML loader markup in AISummary until the real summary is ready. */
function isAiSummaryLoaderPlaceholder(s?: string | null): boolean {
    const t = s?.trim();
    if (!t) return false;
    const lower = t.toLowerCase();
    return lower.includes('post-loader') || lower.includes('post_loader');
}

const MAX_AI_SUMMARY_POLLS = 15;

function VisitAiSummaryLoader({ exhausted }: { exhausted?: boolean }) {
    if (exhausted) {
        return (
            <div className="flex flex-col gap-2 py-1">
                <p className="text-sm text-foreground/90 leading-relaxed">
                    AI summary is still being generated on the server.
                </p>
                <p className="text-xs text-muted-foreground leading-relaxed">
                    Refresh the page in a moment or check back later.
                </p>
            </div>
        );
    }
    return (
        <div className="flex flex-col gap-3 py-1" aria-busy="true" aria-label="Loading AI summary">
            <p className="text-xs font-medium text-muted-foreground">Generating AI summary…</p>
            <div className="flex flex-col gap-2">
                <Skeleton className="h-3.5 w-full" />
                <Skeleton className="h-3.5 w-[92%]" />
                <Skeleton className="h-3.5 w-[78%]" />
            </div>
            <p className="text-xs text-muted-foreground/90 leading-relaxed">
                This can take a few seconds. We&apos;ll check again automatically.
            </p>
        </div>
    );
}

/** Set on `navigate(..., { state })` when opening 360 from Appointments so the sidebar stays on Appointments. */
type Patient360NavState = { sidebarNav?: 'appointments' };

const PatientInsights = () => {
    const navigate = useNavigate();
    const location = useLocation();
    const { id: patientGdidParam } = useParams();
    const { toast } = useToast();
    const { addListener, removeListener } = useSocket();
    const [patient, setPatient] = useState<Patient360Details | null>(null);
    const [patientFiles, setPatientFiles] = useState<Patient360File[]>([]);
    const [visitHistory, setVisitHistory] = useState<Patient360Visit[]>([]);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState<string | null>(null);

    const [referDialogVisit, setReferDialogVisit] = useState<Patient360Visit | null>(null);
    const [filePreviewTarget, setFilePreviewTarget] = useState<PatientFilePreviewTarget | null>(null);

    // Upload Medical Files state
    const [pendingUploadFiles, setPendingUploadFiles] = useState<PendingUploadFile[]>([]);
    const [uploadLoading, setUploadLoading] = useState(false);
    const [isDragOver, setIsDragOver] = useState(false);
    const uploadFileInputRef = useRef<HTMLInputElement>(null);

    const aiSummaryPollAttemptsRef = useRef(0);
    const [aiSummaryPollExhausted, setAiSummaryPollExhausted] = useState(false);

    useEffect(() => {
        aiSummaryPollAttemptsRef.current = 0;
        setAiSummaryPollExhausted(false);
    }, [patientGdidParam]);

    useEffect(() => {
        const gdid = patientGdidParam?.trim();
        if (!gdid || loading) return;

        const hasLoader = visitHistory.some((v) => isAiSummaryLoaderPlaceholder(v.AISummary));
        if (!hasLoader) {
            aiSummaryPollAttemptsRef.current = 0;
            setAiSummaryPollExhausted(false);
            return;
        }
        if (aiSummaryPollAttemptsRef.current >= MAX_AI_SUMMARY_POLLS) {
            setAiSummaryPollExhausted(true);
            return;
        }

        setAiSummaryPollExhausted(false);

        const delayMs = 2000 + Math.random() * 3000;
        const timeoutId = window.setTimeout(() => {
            aiSummaryPollAttemptsRef.current += 1;
            void (async () => {
                const { visits, error } = await fetchPatient360VisitHistory(gdid);
                if (!error) {
                    setVisitHistory(visits);
                }
            })();
        }, delayMs);

        return () => window.clearTimeout(timeoutId);
    }, [visitHistory, patientGdidParam, loading]);

    /** Same load as initial mount: details + files + visit history, with page loaders. */
    const reloadPatient360 = useCallback(
        async (gdid: string, signal?: AbortSignal) => {
            setLoading(true);
            setLoadError(null);
            setPatientFiles([]);
            setVisitHistory([]);

            const [detailsRes, filesRes, visitsRes] = await Promise.all([
                fetchPatient360Details(gdid, signal),
                fetchPatient360Files(gdid, signal),
                fetchPatient360VisitHistory(gdid, signal),
            ]);
            if (signal?.aborted) return;

            setLoading(false);
            setPatientFiles(filesRes.files);
            setVisitHistory(visitsRes.visits);
            if (filesRes.error) {
                console.warn('Patient files:', filesRes.error);
            }
            if (visitsRes.error) {
                console.warn('Visit history:', visitsRes.error);
            }
            if (detailsRes.error) {
                setPatient(null);
                setLoadError(detailsRes.error);
                toast({
                    title: 'Could not load patient',
                    description: detailsRes.error,
                    variant: 'destructive',
                });
                return;
            }
            setPatient(detailsRes.patient);
            setLoadError(null);
        },
        [toast],
    );

    /** Refresh without clearing the UI or toggling the page loader (post-upload). */
    const refreshPatient360Quietly = useCallback(async (gdid: string) => {
        const [detailsRes, filesRes, visitsRes] = await Promise.all([
            fetchPatient360Details(gdid),
            fetchPatient360Files(gdid),
            fetchPatient360VisitHistory(gdid),
        ]);
        if (!detailsRes.error && detailsRes.patient) {
            setPatient(detailsRes.patient);
            setLoadError(null);
        }
        if (!filesRes.error) {
            setPatientFiles(filesRes.files);
        } else {
            console.warn('Patient files:', filesRes.error);
        }
        if (!visitsRes.error) {
            setVisitHistory(visitsRes.visits);
        } else {
            console.warn('Visit history:', visitsRes.error);
        }
        return { files: filesRes.error ? null : filesRes.files };
    }, []);

    useEffect(() => {
        const gdid = patientGdidParam?.trim();
        if (!gdid) {
            setLoading(false);
            setPatient(null);
            setPatientFiles([]);
            setVisitHistory([]);
            setLoadError('No patient ID in URL');
            return;
        }

        const ac = new AbortController();
        void reloadPatient360(gdid, ac.signal);

        return () => ac.abort();
    }, [patientGdidParam, reloadPatient360]);

    useEffect(() => {
        const gdid = patientGdidParam?.trim();
        if (!gdid) return;

        const handleFileUploadComplete = (data: any) => {
            console.log('[PatientInsights] Received FileUploadComplete event:', data);

            // Verify if this event matches the current patient GDID.
            const eventUserId = data?.USER_ID || data?.userId || data?.patientId || data?.patientGDID || data?.Patient_GDID;
            if (eventUserId && String(eventUserId) !== String(gdid)) {
                console.log('[PatientInsights] FileUploadComplete event is for a different patient:', eventUserId);
                return;
            }

            console.log('[PatientInsights] FileUploadComplete matches current patient. Fetching updated files and visit history...');

            void (async () => {
                const [detailsRes, filesRes, visitsRes] = await Promise.all([
                    fetchPatient360Details(gdid),
                    fetchPatient360Files(gdid),
                    fetchPatient360VisitHistory(gdid),
                ]);

                let updated = false;
                if (!detailsRes.error && detailsRes.patient) {
                    setPatient(detailsRes.patient);
                    updated = true;
                }
                if (!filesRes.error) {
                    setPatientFiles(filesRes.files);
                    updated = true;
                }
                if (!visitsRes.error) {
                    setVisitHistory(visitsRes.visits);
                    updated = true;
                }

                if (updated) {
                    toast({
                        title: 'AI Summary Updated',
                        description: 'The patient AI summary and files list have been updated.',
                    });
                }
            })();
        };

        addListener('FileUploadComplete', handleFileUploadComplete);
        return () => {
            removeListener('FileUploadComplete', handleFileUploadComplete);
        };
    }, [addListener, removeListener, patientGdidParam, toast]);

    const sidebarNav = (location.state as Patient360NavState | null)?.sidebarNav;
    const layoutActiveNav = sidebarNav === 'appointments' ? 'appointments' : 'patients';

    const patientGdIdForApi = patientGdidParam?.trim() ?? '';

    const openPatientFilePreview = (fileId: string | undefined, label: string) => {
        const fid = fileId?.trim();
        if (!fid) {
            toast({
                title: 'Cannot preview file',
                description: 'This file does not have a FileID.',
                variant: 'destructive',
            });
            return;
        }
        setFilePreviewTarget({ fileId: fid, label: label.trim() || 'File' });
    };

    // --- Upload Medical Files handlers ---
    const addFilesToUpload = (files: FileList | File[]) => {
        const newFiles: PendingUploadFile[] = Array.from(files).map((file) => ({
            id:
                typeof crypto !== 'undefined' && 'randomUUID' in crypto
                    ? crypto.randomUUID()
                    : `${file.name}-${file.size}-${file.lastModified}-${Math.random()}`,
            file,
        }));
        setPendingUploadFiles((prev) => [...prev, ...newFiles]);
    };

    const handleDragOver = (e: React.DragEvent) => {
        e.preventDefault();
        e.stopPropagation();
        setIsDragOver(true);
    };

    const handleDragLeave = (e: React.DragEvent) => {
        e.preventDefault();
        e.stopPropagation();
        setIsDragOver(false);
    };

    const handleDrop = (e: React.DragEvent) => {
        e.preventDefault();
        e.stopPropagation();
        setIsDragOver(false);
        if (e.dataTransfer.files?.length) {
            addFilesToUpload(e.dataTransfer.files);
        }
    };

    const handleUploadSubmit = async () => {
        if (!patientGdIdForApi) {
            toast({
                title: 'Missing patient',
                description: 'Cannot upload without a patient ID.',
                variant: 'destructive',
            });
            return;
        }
        if (pendingUploadFiles.length === 0) {
            toast({
                title: 'No files selected',
                description: 'Please select at least one file to upload.',
                variant: 'destructive',
            });
            return;
        }
        setUploadLoading(true);
        try {
            const filesForUpload = pendingUploadFiles.map((x) => x.file);
            const previousFileCount = patientFiles.length;
            const uploadedNames = new Set(
                filesForUpload.map((f) => f.name.trim().toLowerCase()).filter(Boolean),
            );
            const { error } = await submitPatient360VisitWithMultipartFiles({
                findings: '',
                recommendedTests: '',
                medications: '',
                patientGDID: patientGdIdForApi,
                files: filesForUpload,
            });
            if (error) {
                toast({
                    title: 'Upload failed',
                    description: error,
                    variant: 'destructive',
                });
                return;
            }
            toast({
                title: 'Files uploaded',
                description: `${filesForUpload.length} file${filesForUpload.length === 1 ? '' : 's'} uploaded successfully.`,
            });
            setPendingUploadFiles([]);
            setUploadLoading(false);

            // Visit history / AI summary often appear before getFilesDetails is ready.
            // Refresh quietly and poll All Files until new rows show (no page reload flash).
            const filesReady = (files: Patient360File[]) => {
                if (files.length >= previousFileCount + filesForUpload.length) return true;
                return files.some((f) => {
                    const name = String(f.FileName ?? f.FileDisplayName ?? '')
                        .trim()
                        .toLowerCase();
                    return name.length > 0 && uploadedNames.has(name);
                });
            };

            let files = (await refreshPatient360Quietly(patientGdIdForApi)).files;
            for (let attempt = 0; attempt < 6; attempt++) {
                if (files && filesReady(files)) break;
                await new Promise<void>((resolve) => {
                    window.setTimeout(resolve, 2000);
                });
                const filesRes = await fetchPatient360Files(patientGdIdForApi);
                if (!filesRes.error) {
                    files = filesRes.files;
                    setPatientFiles(filesRes.files);
                }
                if (attempt % 2 === 0) {
                    const visitsRes = await fetchPatient360VisitHistory(patientGdIdForApi);
                    if (!visitsRes.error) {
                        setVisitHistory(visitsRes.visits);
                    }
                }
            }
        } finally {
            setUploadLoading(false);
        }
    };

    const displayName = patient ? patient360DisplayName(patient) : loading ? 'Loading…' : 'Patient';
    const initials = patient ? getInitials(patient) : '?';
    const riskScoreNum = patient?.RiskScore != null && patient.RiskScore !== ''
        ? Number(patient.RiskScore)
        : undefined;
    const riskScoreForGauge = Number.isFinite(riskScoreNum) ? riskScoreNum! : 0;

    return (
        <MainLayout
            activeNavItem={layoutActiveNav}
            showTopSearch={false}
            topBarClassName="gradient-header border-b border-white/10"
        >
            <div className="flex flex-col min-h-screen bg-gray-50">
                {/* ===== HEADER ===== */}
                <div className="gradient-header h-[72px] shrink-0 z-20 flex items-center px-6 shadow-md">
                    <div className="flex items-center h-full gap-4">
                        <button
                            type="button"
                            onClick={() => navigate(-1)}
                            className="text-white/80 hover:text-white transition-colors"
                            aria-label="Go back"
                        >
                            <ChevronLeft size={28} />
                        </button>
                        <div
                            className="flex items-center justify-center w-10 h-10 rounded-full text-white text-sm font-bold shrink-0"
                            style={{ background: 'linear-gradient(135deg, #e879a0 0%, #c2528a 100%)' }}
                        >
                            {initials}
                        </div>
                        <div className="flex flex-col text-white">
                            <h2 className="text-base font-semibold leading-tight">{displayName}</h2>
                            <span className="text-xs text-white/70">Patient 360</span>
                        </div>
                    </div>
                </div>

                {/* ===== RISK ASSESSMENT / AI SUMMARY ===== */}
                {loading && (
                    <div className="flex h-[120px] w-full items-center justify-center bg-white mx-4 mt-4 rounded-xl shadow-sm border border-gray-100">
                        <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                    </div>
                )}
                {!loading && patient && (
                    <RiskAssessment
                        riskScore={riskScoreForGauge}
                        riskCategory={patient.RiskCategory || '—'}
                        patientSummary={
                            patient.PatientSummary?.trim() ||
                            'No AI summary is available for this patient yet.'
                        }
                    />
                )}
                {!loading && !patient && loadError && (
                    <div className="mx-4 mt-4 bg-red-50 border border-red-200 rounded-xl px-6 py-6 text-center text-sm text-red-700">
                        {loadError}
                    </div>
                )}

                {/* ===== MAIN 2-COLUMN CONTENT ===== */}
                <div className="flex-1 p-4">
                    <div className="flex gap-4">

                        {/* ===== LEFT SIDEBAR (Patient Info + Files) ===== */}
                        <div className="w-[280px] shrink-0 flex flex-col gap-4">
                            {/* Patient Info Card */}
                            <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-5">
                                {loading && (
                                    <div className="flex justify-center py-10">
                                        <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                                    </div>
                                )}
                                {!loading && patient && (
                                    <>
                                        <div className="mb-4 pb-4 border-b border-gray-100">
                                            <h4 className="text-base font-semibold text-foreground">{patient360DisplayName(patient)}</h4>
                                        </div>

                                        <div className="mb-4">
                                            <span className="text-xs text-muted-foreground block mb-0.5">Age | Gender</span>
                                            <span className="text-sm font-medium">{ageGenderLine(patient)}</span>
                                        </div>

                                        <div className="flex flex-row gap-8 mb-4">
                                            <div className="flex flex-col">
                                                <span className="text-xs text-muted-foreground mb-0.5">Created On</span>
                                                <span className="text-sm font-medium">
                                                    {patient.CreatedOn?.trim() || '—'}
                                                </span>
                                            </div>
                                            <div className="flex flex-col">
                                                <span className="text-xs text-muted-foreground mb-0.5">ID</span>
                                                <span className="text-sm font-medium">
                                                    {patient.Patient_GDID != null ? `#${patient.Patient_GDID}` : '—'}
                                                </span>
                                            </div>
                                        </div>

                                        <div className="flex flex-col mb-4">
                                            <span className="text-xs text-muted-foreground mb-0.5">Phone</span>
                                            <span className="text-sm font-medium">
                                                {patient.ContactPhoneNumber?.trim() || '—'}
                                            </span>
                                        </div>

                                        <div className="flex flex-col mb-4">
                                            <span className="text-xs text-muted-foreground mb-0.5">Email</span>
                                            <span className="text-sm font-medium break-all">
                                                {patient.ContactEmailID?.trim() || '—'}
                                            </span>
                                        </div>

                                        <div className="flex flex-row gap-8 mb-4">
                                            <div className="flex flex-col">
                                                <span className="text-xs text-muted-foreground mb-0.5">DOB</span>
                                                <span className="text-sm font-medium">{formatDobForDisplay(patient.DOB)}</span>
                                            </div>
                                            <div className="flex flex-col">
                                                <span className="text-xs text-muted-foreground mb-0.5">Gender</span>
                                                <span className="text-sm font-medium">
                                                    {patient.Gender?.trim() || '—'}
                                                </span>
                                            </div>
                                        </div>

                                        <div className="flex flex-col mb-4">
                                            <span className="text-xs text-muted-foreground mb-0.5">Last visited</span>
                                            <span className="text-sm font-medium">
                                                {patient.PatientLastVisitedOn?.trim() || '—'}
                                            </span>
                                        </div>

                                        <div className="flex flex-col">
                                            <span className="text-xs text-muted-foreground mb-0.5">Updated</span>
                                            <span className="text-sm font-medium">
                                                {patient.UpdatedOn?.trim() || '—'}
                                            </span>
                                        </div>
                                    </>
                                )}
                                {!loading && !patient && (
                                    <p className="text-sm text-muted-foreground py-4">
                                        {loadError || 'Patient details could not be loaded.'}
                                    </p>
                                )}
                            </div>

                            {/* All Files Card */}
                            <div className="bg-white rounded-xl shadow-sm border border-gray-100 flex flex-col">
                                <div className="px-5 pt-4 pb-3">
                                    <h3 className="text-base font-semibold text-foreground">All Files</h3>
                                </div>
                                <div className="flex-1 overflow-y-auto max-h-[350px]">
                                    {loading && (
                                        <div className="flex justify-center py-10">
                                            <div className="h-7 w-7 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                                        </div>
                                    )}
                                    {!loading && patientFiles.length > 0 ? (
                                        <div className="px-4 pb-4 flex flex-col gap-2">
                                            {patientFiles.map((file, idx) => {
                                                const title = fileCardTitle(file);
                                                const canPreview = Boolean(file.FileID?.trim());
                                                return (
                                                    <button
                                                        key={fileRowKey(file, idx)}
                                                        type="button"
                                                        disabled={!canPreview}
                                                        onClick={() => openPatientFilePreview(file.FileID, title)}
                                                        className="flex items-center gap-3 p-3 rounded-lg bg-orange-50/70 border border-orange-100 text-left transition-colors hover:bg-orange-100/80 disabled:cursor-not-allowed disabled:opacity-60"
                                                    >
                                                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-rose-100 text-red-500">
                                                            <FileText className="h-5 w-5" aria-hidden />
                                                        </span>
                                                        <span className="flex min-w-0 flex-col">
                                                            <span
                                                                className="truncate text-sm font-semibold text-foreground"
                                                                title={title}
                                                            >
                                                                {title}
                                                            </span>
                                                            <span className="text-xs text-muted-foreground mt-0.5">
                                                                {fileCardModality(file)}
                                                                {file.CreatedOn?.trim() ? ` • ${file.CreatedOn.trim()}` : file.StudyDate?.trim() ? ` • ${file.StudyDate.trim()}` : ''}
                                                            </span>
                                                        </span>
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    ) : null}
                                    {!loading && patientFiles.length === 0 ? (
                                        <div className="flex flex-col items-center justify-center py-10 px-4">
                                            <img src={`${import.meta.env.BASE_URL}images/gdplaceholder.svg`} alt="No files" className="w-16 h-16 mb-2 opacity-60" />
                                            <span className="text-sm font-medium text-gray-700">No files found</span>
                                            <span className="text-xs text-muted-foreground mt-0.5">You&apos;re up to date!</span>
                                        </div>
                                    ) : null}
                                </div>
                            </div>
                        </div>

                        {/* ===== RIGHT CONTENT AREA ===== */}
                        <div className="flex-1 flex flex-col gap-4 min-w-0">

                            {/* Upload Medical Files */}
                            <div
                                className={`bg-white rounded-xl shadow-sm border-2 border-dashed transition-colors p-8 ${
                                    isDragOver
                                        ? 'border-primary bg-primary/5'
                                        : 'border-blue-200'
                                }`}
                                onDragOver={handleDragOver}
                                onDragLeave={handleDragLeave}
                                onDrop={handleDrop}
                            >
                                <div className="flex flex-col items-center text-center">
                                    <div className="w-14 h-14 rounded-full bg-teal-50 flex items-center justify-center mb-4">
                                        <Upload className="w-7 h-7 text-teal-500" />
                                    </div>
                                    <h3 className="text-lg font-semibold text-foreground mb-1">Upload Medical Files</h3>
                                    <p className="text-sm text-muted-foreground mb-5">
                                        Drag and drop files here or click to browse
                                    </p>

                                    {/* Pending files list */}
                                    {pendingUploadFiles.length > 0 && (
                                        <div className="w-full max-w-md mb-4 space-y-2">
                                            {pendingUploadFiles.map(({ id, file }) => (
                                                <div
                                                    key={id}
                                                    className="flex items-center gap-3 bg-gray-50 rounded-lg px-3 py-2 text-left"
                                                >
                                                    <FileText className="h-4 w-4 text-red-500 shrink-0" />
                                                    <div className="flex-1 min-w-0">
                                                        <p className="text-sm font-medium truncate">{file.name}</p>
                                                        <p className="text-xs text-muted-foreground">
                                                            {formatFileSizeBytes(file.size)}
                                                        </p>
                                                    </div>
                                                    <button
                                                        type="button"
                                                        className="text-red-400 hover:text-red-600 transition-colors p-1"
                                                        aria-label={`Remove ${file.name}`}
                                                        onClick={() =>
                                                            setPendingUploadFiles((prev) =>
                                                                prev.filter((x) => x.id !== id),
                                                            )
                                                        }
                                                    >
                                                        <Trash2 className="h-4 w-4" />
                                                    </button>
                                                </div>
                                            ))}
                                        </div>
                                    )}

                                    <div className="flex items-center gap-3">
                                        <input
                                            ref={uploadFileInputRef}
                                            type="file"
                                            multiple
                                            className="sr-only"
                                            onChange={(e) => {
                                                if (e.target.files?.length) {
                                                    addFilesToUpload(e.target.files);
                                                }
                                                e.target.value = '';
                                            }}
                                        />
                                        <Button
                                            type="button"
                                            variant="outline"
                                            className="rounded-md px-5 py-2 text-sm font-medium border-gray-300"
                                            onClick={() => uploadFileInputRef.current?.click()}
                                        >
                                            Browse Files
                                        </Button>
                                        <Button
                                            type="button"
                                            className="rounded-md px-6 py-2 text-sm font-medium bg-primary hover:bg-primary/90 text-white"
                                            disabled={uploadLoading || pendingUploadFiles.length === 0 || !patientGdIdForApi}
                                            onClick={() => void handleUploadSubmit()}
                                        >
                                            {uploadLoading ? 'Uploading…' : 'Submit'}
                                        </Button>
                                    </div>
                                </div>
                            </div>

                            {/* ===== MEDICAL HISTORY ===== */}
                            <div>
                                <h3 className="text-base font-semibold text-foreground mb-3">Medical History</h3>

                                <div className="space-y-4">
                                    {loading && (
                                        <div className="flex justify-center py-12 rounded-xl border border-gray-100 bg-white shadow-sm">
                                            <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                                        </div>
                                    )}
                                    {!loading && visitHistory.length === 0 && (
                                        <div className="bg-white rounded-xl border border-gray-100 shadow-sm py-10 text-center">
                                            <p className="text-sm text-muted-foreground">
                                                No visit history found.
                                            </p>
                                        </div>
                                    )}
                                    {!loading &&
                                        visitHistory.map((item, vIdx) => {
                                            const findingsOk = isMeaningfulClinicalText(item.Findings);
                                            const recOk = isMeaningfulClinicalText(item.Recommendations);
                                            const medOk = isMeaningfulClinicalText(item.Medication);
                                            const hasClinical = findingsOk || recOk || medOk;
                                            const aiPending = isAiSummaryLoaderPlaceholder(item.AISummary);
                                            const aiText =
                                                item.AISummary?.trim() ||
                                                'No AI summary for this visit.';
                                            return (
                                                <div
                                                    key={visitRowKey(item, vIdx)}
                                                    className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden"
                                                >
                                                    {/* Visit Header */}
                                                    <div className="flex items-center justify-between px-5 py-4">
                                                        <div className="flex items-center gap-3 min-w-0">
                                                            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                                                                <svg
                                                                    className="w-5 h-5"
                                                                    viewBox="0 0 24 24"
                                                                    fill="none"
                                                                    stroke="currentColor"
                                                                    strokeWidth="2"
                                                                    strokeLinecap="round"
                                                                    strokeLinejoin="round"
                                                                >
                                                                    <circle cx="12" cy="12" r="10" />
                                                                    <path d="M12 8v8M8 12h8" />
                                                                </svg>
                                                            </div>
                                                            <div className="flex flex-col min-w-0">
                                                                <span className="text-sm font-semibold text-foreground truncate">
                                                                    {visitProviderLine(item)}
                                                                </span>
                                                                <span className="text-xs text-muted-foreground mt-0.5">
                                                                    {visitDisplayDate(item)}
                                                                </span>
                                                            </div>
                                                        </div>
                                                        <button
                                                            type="button"
                                                            className="shrink-0 flex items-center px-4 py-1.5 bg-white hover:bg-gray-50 text-gray-700 rounded-md text-xs font-medium transition-colors border border-gray-200"
                                                            onClick={() => {
                                                                const tid =
                                                                    item.TxID != null
                                                                        ? String(item.TxID).trim()
                                                                        : '';
                                                                if (!tid) {
                                                                    toast({
                                                                        title: 'Cannot refer',
                                                                        description:
                                                                            'This visit does not have a transaction ID yet.',
                                                                        variant: 'destructive',
                                                                    });
                                                                    return;
                                                                }
                                                                if (!patientGdIdForApi) {
                                                                    toast({
                                                                        title: 'Cannot refer',
                                                                        description:
                                                                            'Patient ID is missing.',
                                                                        variant: 'destructive',
                                                                    });
                                                                    return;
                                                                }
                                                                setReferDialogVisit(item);
                                                            }}
                                                        >
                                                            Refer
                                                        </button>
                                                    </div>

                                                    {/* Clinical content (if any) */}
                                                    {hasClinical && (
                                                        <div className="px-5 pb-3 border-t border-gray-50 pt-3">
                                                            {findingsOk && (
                                                                <div className="mb-2">
                                                                    <span className="text-xs font-semibold text-primary">Findings:</span>
                                                                    <p className="text-sm text-gray-800 mt-0.5">{item.Findings?.trim()}</p>
                                                                </div>
                                                            )}
                                                            {recOk && (
                                                                <div className="mb-2">
                                                                    <span className="text-xs font-semibold text-primary">Recommendations:</span>
                                                                    <p className="text-sm text-gray-800 mt-0.5">{item.Recommendations?.trim()}</p>
                                                                </div>
                                                            )}
                                                            {medOk && (
                                                                <div>
                                                                    <span className="text-xs font-semibold text-primary">Medication:</span>
                                                                    <p className="whitespace-pre-line text-sm text-gray-800 mt-0.5">{item.Medication?.trim()}</p>
                                                                </div>
                                                            )}
                                                        </div>
                                                    )}

                                                    {/* Attachments */}
                                                    {item.attachments.length > 0 && (
                                                        <div className="px-5 pb-3">
                                                            {item.attachments.map((att, idx) => {
                                                                const name =
                                                                    att.FileName?.trim() || 'Attachment';
                                                                const canPreview = Boolean(att.FileID?.trim());
                                                                return (
                                                                    <button
                                                                        key={attachmentRowKey(att, idx)}
                                                                        type="button"
                                                                        disabled={!canPreview}
                                                                        onClick={() =>
                                                                            openPatientFilePreview(
                                                                                att.FileID,
                                                                                name,
                                                                            )
                                                                        }
                                                                        className="flex items-center gap-3 w-full text-left py-2 px-3 rounded-lg hover:bg-gray-50 transition-colors disabled:cursor-not-allowed disabled:opacity-60"
                                                                    >
                                                                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-rose-50 text-red-500">
                                                                            <FileText className="h-4 w-4" aria-hidden />
                                                                        </span>
                                                                        <span className="flex min-w-0 flex-col">
                                                                            <span className="truncate text-sm font-medium text-foreground">
                                                                                {name}
                                                                            </span>
                                                                            {att.CreatedOn?.trim() && (
                                                                                <span className="text-xs text-muted-foreground mt-0.5">
                                                                                    {att.CreatedOn.trim()}
                                                                                </span>
                                                                            )}
                                                                        </span>
                                                                    </button>
                                                                );
                                                            })}
                                                        </div>
                                                    )}

                                                    {/* AI Summary */}
                                                    <div className="mx-5 mb-4 rounded-lg border border-primary/20 bg-primary/5 p-4">
                                                        <div className="mb-2">
                                                            <span className="inline-block rounded-md bg-primary px-3 py-1 text-xs font-semibold text-white shadow-sm">
                                                                AI Summary
                                                            </span>
                                                        </div>
                                                        {aiPending ? (
                                                            <VisitAiSummaryLoader exhausted={aiSummaryPollExhausted} />
                                                        ) : (
                                                            <ExpandableClampText
                                                                text={aiText}
                                                                lineClampClass="line-clamp-4"
                                                            />
                                                        )}
                                                    </div>
                                                </div>
                                            );
                                        })}
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
            <ReferVisitDialog
                open={referDialogVisit != null}
                onOpenChange={(o) => {
                    if (!o) setReferDialogVisit(null);
                }}
                txId={referDialogVisit?.TxID}
                patientGdid={patientGdIdForApi}
                onReferConfirmed={() => {
                    const g = patientGdIdForApi;
                    if (!g) return;
                    void (async () => {
                        const { visits, error } = await fetchPatient360VisitHistory(g);
                        if (!error) setVisitHistory(visits);
                    })();
                }}
            />
            <PatientFilePreviewSheet
                target={filePreviewTarget}
                onOpenChange={(o) => {
                    if (!o) setFilePreviewTarget(null);
                }}
            />
        </MainLayout>
    );
};

export default PatientInsights;
