import { useEffect, useState } from 'react';
import { Award, Shield, Stethoscope, User } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useToast } from '@/hooks/use-toast';
import {
  doctorRecordToFormValues,
  fetchDoctorRegistrationForEdit,
  type DoctorRegistrationFormValues,
} from '@/lib/doctorRegistrationWorkflow';
import { cn } from '@/lib/utils';
import { postToWorkflow } from '@/lib/api';
import { DOCTOR_REGISTRATION_WORKFLOW_ID } from '@/config';

type DoctorRegistrationViewDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Workflow `rowID` for `editMode` fetch. */
  rowId: string | null;
  /** Shown as Reg No (e.g. RegistrationID from list). */
  registrationId: number | null;
  docPhone?: string | null;
  docEmail?: string | null;
};

function DetailItem({
  label,
  value,
  multiline,
}: {
  label: string;
  value: string;
  /** Preserve line breaks (e.g. address). */
  multiline?: boolean;
}) {
  const v = value?.trim();
  return (
    <div className="rounded-lg border border-border/70 bg-card px-4 py-3 shadow-sm">
      <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-muted-foreground">
        {label}
      </p>
      <p
        className={cn(
          'mt-2 text-sm font-medium leading-snug text-foreground break-words',
          multiline && 'whitespace-pre-line',
        )}
      >
        {v ? v : <span className="text-muted-foreground font-normal">—</span>}
      </p>
    </div>
  );
}

function formatAddress(f: DoctorRegistrationFormValues): string {
  const parts = [
    f.AddressLine1,
    f.AddressLine2,
    [f.City, f.State].filter(Boolean).join(', '),
    f.PinCode,
  ]
    .map((p) => (typeof p === 'string' ? p.trim() : ''))
    .filter(Boolean);
  return parts.join('\n');
}

const tabTriggerClass = cn(
  'inline-flex items-center gap-2 rounded-none border-b-2 border-transparent bg-transparent px-3 py-3 text-sm font-medium text-muted-foreground shadow-none',
  'data-[state=active]:border-coral data-[state=active]:text-coral data-[state=active]:shadow-none',
);

const scrollClass = 'max-h-[min(520px,calc(90vh-220px))] overflow-y-auto';

export function DoctorRegistrationViewDialog({
  open,
  onOpenChange,
  rowId,
  registrationId,
  docPhone,
  docEmail,
}: DoctorRegistrationViewDialogProps) {
  const { toast } = useToast();
  const [tab, setTab] = useState('personal');
  const [loading, setLoading] = useState(false);
  const [detail, setDetail] = useState<DoctorRegistrationFormValues | null>(null);
  const [documents, setDocuments] = useState<any[]>([]);

  const isDoctor = !detail ? true : (detail.UserType === 'Doctor' || detail.IsDoctor === 'yes' || !!detail.MedicalRegNumber);

  useEffect(() => {
    if (!open) {
      setDetail(null);
      setDocuments([]);
      setTab('personal');
      return;
    }

    const id = rowId?.trim();
    if (!id && registrationId == null && !docPhone?.trim() && !docEmail?.trim()) {
      setDetail(null);
      setDocuments([]);
      return;
    }

    const ac = new AbortController();
    setLoading(true);
    setDetail(null);
    setDocuments([]);

    void (async () => {
      if (registrationId != null || docPhone?.trim() || docEmail?.trim()) {
        try {
          const { data, error } = await postToWorkflow<any>(
            DOCTOR_REGISTRATION_WORKFLOW_ID,
            {
              action: 'viewDoctorDetails',
              regID: registrationId != null ? registrationId : undefined,
              phonenumber: docPhone || undefined,
              email: docEmail || undefined,
            },
            ac.signal
          );

          if (ac.signal.aborted) return;
          setLoading(false);

          if (error) {
            toast({
              title: 'Could not load doctor',
              description: error,
              variant: 'destructive',
            });
            onOpenChange(false);
            return;
          }

          if (data && Array.isArray(data) && data[0]) {
            const first = data[0];
            let doctorRecord: Record<string, unknown> | null = null;
            let documentsList: any[] = [];

            if (first.DoctorDetails) {
              try {
                const parsed = JSON.parse(first.DoctorDetails);
                if (Array.isArray(parsed) && parsed[0]) {
                  doctorRecord = parsed[0];
                }
              } catch (e) {
                console.error('Error parsing DoctorDetails', e);
              }
            } else if (first.UserDetails) {
              try {
                const parsed = JSON.parse(first.UserDetails);
                if (Array.isArray(parsed) && parsed[0]) {
                  doctorRecord = parsed[0];
                }
              } catch (e) {
                console.error('Error parsing UserDetails', e);
              }
            }

            if (first.Documents) {
              try {
                let parsed = typeof first.Documents === 'string'
                  ? JSON.parse(first.Documents.trim())
                  : first.Documents;

                if (typeof parsed === 'string') {
                  parsed = JSON.parse(parsed.trim());
                }

                if (Array.isArray(parsed)) {
                  documentsList = parsed.flat(Infinity).filter(
                    (doc: any) =>
                      doc &&
                      typeof doc === 'object' &&
                      !Array.isArray(doc) &&
                      doc.rowID &&
                      (doc.FileName || doc.URL),
                  );
                }
              } catch (e) {
                console.error('Error parsing Documents', e);
              }
            }

            if (doctorRecord && doctorRecord.Document) {
              const docUrl = String(doctorRecord.Document).trim();
              if (docUrl && docUrl !== 'null') {
                const alreadyExists = documentsList.some((d) => d.URL === docUrl);
                if (!alreadyExists) {
                  const urlParts = docUrl.split('/');
                  const fileName = urlParts[urlParts.length - 1] || 'Regulatory Document';
                  documentsList.push({
                    rowID: `doc-details-${doctorRecord.rowID || 'default'}`,
                    FileName: fileName,
                    URL: docUrl,
                    DocumentType: 'Regulatory Document',
                  });
                }
              }
            }

            if (doctorRecord) {
              setDetail(doctorRecordToFormValues(doctorRecord));
            } else {
              toast({
                title: 'Error',
                description: 'User details not found in response.',
                variant: 'destructive',
              });
              onOpenChange(false);
              return;
            }
            setDocuments(documentsList);
          } else {
            toast({
              title: 'Error',
              description: 'Invalid response from server.',
              variant: 'destructive',
            });
            onOpenChange(false);
            return;
          }
          setTab('personal');
        } catch (err: any) {
          if (ac.signal.aborted) return;
          setLoading(false);
          toast({
            title: 'Error',
            description: err.message || 'Failed to load details.',
            variant: 'destructive',
          });
          onOpenChange(false);
        }
      } else if (id) {
        const { record, error } = await fetchDoctorRegistrationForEdit(id, ac.signal);
        if (ac.signal.aborted) return;
        setLoading(false);

        if (error || !record) {
          toast({
            title: 'Could not load doctor',
            description: error ?? 'Doctor not found.',
            variant: 'destructive',
          });
          onOpenChange(false);
          return;
        }

        setDetail(doctorRecordToFormValues(record));
        setDocuments([]);
        setTab('personal');
      }
    })();

    return () => ac.abort();
  }, [open, rowId, registrationId, docPhone, docEmail, onOpenChange, toast]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={cn(
          'flex max-h-[92vh] w-[calc(100vw-1.5rem)] max-w-3xl flex-col gap-0 overflow-hidden p-0 sm:rounded-xl',
        )}
      >
        <DialogHeader className="flex-shrink-0 space-y-0 border-b border-border bg-muted/30 px-6 py-4 pr-14 text-left">
          <DialogTitle className="text-lg font-semibold tracking-tight text-foreground">
            {loading ? 'Profile details' : (detail?.UserType && detail.UserType !== 'Doctor' ? `${detail.UserType} profile` : 'Doctor profile')}
          </DialogTitle>
          <p className="mt-1 text-sm text-muted-foreground">View registration details (read-only)</p>
        </DialogHeader>

        <Tabs value={tab} onValueChange={setTab} className="relative flex min-h-0 flex-1 flex-col">
          {loading ? (
            <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-background/85 backdrop-blur-[1px]">
              <div className="h-9 w-9 animate-spin rounded-full border-2 border-coral border-t-transparent" />
              <p className="text-sm text-muted-foreground">Loading details…</p>
            </div>
          ) : null}

          {isDoctor && (
            <TabsList className="h-auto w-full flex-shrink-0 justify-start gap-1 overflow-x-auto rounded-none border-b border-border bg-transparent p-0 px-4">
              <TabsTrigger value="personal" className={tabTriggerClass}>
                <User className="h-4 w-4 shrink-0 opacity-80" />
                Personal
              </TabsTrigger>
              <TabsTrigger value="professional" className={tabTriggerClass}>
                <Award className="h-4 w-4 shrink-0 opacity-80" />
                Professional credentials
              </TabsTrigger>
              <TabsTrigger value="experience" className={tabTriggerClass}>
                <Stethoscope className="h-4 w-4 shrink-0 opacity-80" />
                Practice Details
              </TabsTrigger>
              <TabsTrigger value="regulatory" className={tabTriggerClass}>
                <Shield className="h-4 w-4 shrink-0 opacity-80" />
                Regulatory &amp; compliance
              </TabsTrigger>
            </TabsList>
          )}

          <TabsContent value="personal" className="m-0 flex-1 focus-visible:outline-none">
            <div className={cn(scrollClass, 'px-6 py-5')}>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <DetailItem
                  label="Reg No"
                  value={registrationId != null ? String(registrationId) : ''}
                />
                <DetailItem label="Name" value={detail?.FullName ?? ''} />
                <DetailItem label="Phone" value={detail?.Phone ?? ''} />
                <DetailItem label="Email" value={detail?.Email ?? ''} />
                <DetailItem label="Gender" value={detail?.Gender ?? ''} />
                <DetailItem label="Age" value={detail?.Age ?? ''} />
                <DetailItem label="Date of birth" value={detail?.DateOfBirth ?? ''} />
                <DetailItem label="User type" value={detail?.UserType ?? ''} />
                <div className="sm:col-span-2">
                  <DetailItem
                    label="Bio"
                    value={detail?.Bio ?? ''}
                    multiline
                  />
                </div>
                <div className="sm:col-span-2">
                  <DetailItem
                    label="Address"
                    value={detail ? formatAddress(detail) : ''}
                    multiline
                  />
                </div>
                <DetailItem label="Nationality" value={detail?.Nationality ?? ''} />
              </div>
            </div>
          </TabsContent>

          {isDoctor && (
            <>
              <TabsContent value="professional" className="m-0 flex-1 focus-visible:outline-none">
                <div className={cn(scrollClass, 'px-6 py-5')}>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <DetailItem label="Medical registration number" value={detail?.MedicalRegNumber ?? ''} />
                    <DetailItem label="License validity date" value={detail?.LicenseValidityTillDate ?? ''} />
                    <DetailItem label="Specialization" value={detail?.Specialization ?? ''} />
                    <DetailItem label="Sub-specialties" value={detail?.SubSpecialties ?? ''} />
                    <DetailItem label="Department" value={detail?.Department ?? ''} />
                    <div className="sm:col-span-2">
                      <DetailItem
                        label="Educational qualification"
                        value={detail?.EducationalQualification ?? ''}
                      />
                    </div>
                  </div>
                </div>
              </TabsContent>

              <TabsContent value="experience" className="m-0 flex-1 focus-visible:outline-none">
                <div className={cn(scrollClass, 'px-6 py-5 space-y-4')}>
                  {detail?.DoctorImage && detail.DoctorImage !== 'null' && (
                    <div className="flex justify-center sm:justify-start">
                      <div className="relative h-24 w-24 overflow-hidden rounded-full border border-border shadow-sm">
                        <img
                          src={detail.DoctorImage}
                          alt="Doctor Profile"
                          className="h-full w-full object-cover"
                        />
                      </div>
                    </div>
                  )}
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <DetailItem label="Consultation Fee" value={detail?.ConsultationFee ?? ''} />
                    <DetailItem label="Rating" value={detail?.Rating ?? ''} />
                  </div>
                  <div className="rounded-lg border border-border/70 bg-card p-4 shadow-sm">
                    <h3 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-muted-foreground">Experience</h3>
                    <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-foreground">
                      {detail?.Experinces?.trim() ? (
                        detail.Experinces.trim()
                      ) : (
                        <span className="text-muted-foreground">No experience details on file.</span>
                      )}
                    </p>
                  </div>
                </div>
              </TabsContent>

              <TabsContent value="regulatory" className="m-0 flex-1 focus-visible:outline-none">
                <div className={cn(scrollClass, 'px-6 py-5')}>
                  {documents.length > 0 ? (
                    <div className="space-y-4">
                      <p className="text-sm font-semibold text-foreground">
                        Regulatory Documents
                      </p>
                      <div className="border border-border rounded-lg divide-y divide-border bg-card">
                        {documents.map((doc) => (
                          <div key={doc.rowID} className="flex items-center justify-between p-4 text-sm hover:bg-muted/10 transition-colors">
                            <div className="min-w-0 flex-1 pr-4">
                              <p className="font-semibold text-foreground truncate">{doc.FileName}</p>
                              <p className="text-xs text-muted-foreground mt-0.5">
                                Type: <span className="font-medium text-coral">{doc.DocumentType || 'Unknown'}</span>
                              </p>
                            </div>
                            <div className="flex gap-2">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="h-8 text-xs btn-coral-outline"
                                onClick={() => window.open(doc.URL, '_blank')}
                              >
                                View
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                className="h-8 text-xs bg-coral hover:bg-coral/90 text-white"
                                onClick={() => {
                                  const link = document.createElement('a');
                                  link.href = doc.URL;
                                  link.setAttribute('download', doc.FileName);
                                  document.body.appendChild(link);
                                  link.click();
                                  document.body.removeChild(link);
                                }}
                              >
                                Download
                              </Button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-border bg-muted/25 px-6 py-14 text-center">
                      <Shield className="h-12 w-12 text-muted-foreground/50" />
                      <p className="max-w-sm text-sm text-muted-foreground">
                        No regulatory documents uploaded for this doctor.
                      </p>
                    </div>
                  )}
                </div>
              </TabsContent>
            </>
          )}
        </Tabs>

        <div className="flex flex-shrink-0 justify-end border-t border-border bg-muted/20 px-6 py-4">
          <Button
            type="button"
            variant="outline"
            className="btn-coral-outline min-w-[100px]"
            onClick={() => onOpenChange(false)}
          >
            Close
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
