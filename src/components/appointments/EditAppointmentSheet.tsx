import { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, X, CheckCircle2 } from 'lucide-react';
import type { Appointment } from '@/types/appointment';
import { Sheet, SheetContent } from '@/components/ui/sheet';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Calendar } from '@/components/ui/calendar';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { postToWorkflow } from '@/lib/api';
import { APPOINTMENT_FETCH_WORKFLOW_ID } from '@/config';
import {
  normalizeSchedulingAppointmentType,
  SCHEDULING_APPOINTMENT_TYPE_OPTIONS,
} from '@/lib/appointmentTypes';
import { formatPatientListName } from '@/lib/patientDisplay';
import { useToast } from '@/hooks/use-toast';

interface Network {
  Network_GDID: number;
  Title: string;
  Name: string;
  Surname: string;
  Bio: string;
  Specialization: string;
}

const timeSlots = [
  '9:00 AM', '9:30 AM', '10:00 AM', '10:30 AM', '11:00 AM', '11:30 AM',
  '12:00 PM', '12:30 PM', '1:00 PM', '1:30 PM', '2:00 PM', '2:30 PM',
  '3:00 PM', '3:30 PM', '4:00 PM', '4:30 PM', '5:00 PM', '5:30 PM',
  '6:00 PM', '6:30 PM', '7:00 PM', '7:30 PM', '8:00 PM', '8:30 PM',
];

const formatDate = (date?: Date) => {
  if (!date) return '';
  return date.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
};

const to24h = (t: string): string => {
  const match = t.match(/(\d{1,2}):(\d{2})\s*(AM|PM)/i);
  if (!match) return t;
  let h = parseInt(match[1], 10);
  const m = match[2];
  const period = match[3].toUpperCase();
  if (period === 'PM' && h !== 12) h += 12;
  if (period === 'AM' && h === 12) h = 0;
  return `${String(h).padStart(2, '0')}:${m}`;
};

function parseDdMmYyyy(dateStr: string): Date | undefined {
  const m = dateStr.trim().match(/^(\d{1,2})-(\d{1,2})-(\d{4})/);
  if (!m) return undefined;
  const d = Number(m[1]);
  const mo = Number(m[2]);
  const y = Number(m[3]);
  const dt = new Date(y, mo - 1, d);
  return Number.isNaN(dt.getTime()) ? undefined : dt;
}

/** "12:22:00" → minutes from midnight */
function hhmmssToMinutes(s: string): number | null {
  const p = s.trim().split(':');
  if (p.length < 2) return null;
  const h = parseInt(p[0], 10);
  const min = parseInt(p[1], 10);
  if (!Number.isFinite(h) || !Number.isFinite(min)) return null;
  return h * 60 + min;
}

function slotToMinutes(slot: string): number {
  const t24 = to24h(slot);
  const [h, m] = t24.split(':').map((x) => parseInt(x, 10));
  return h * 60 + m;
}

function closestTimeSlot(timePart: string): string {
  const mins = hhmmssToMinutes(timePart);
  if (mins == null) return '';
  let best = timeSlots[0];
  let bestDiff = Infinity;
  for (const slot of timeSlots) {
    const d = Math.abs(slotToMinutes(slot) - mins);
    if (d < bestDiff) {
      bestDiff = d;
      best = slot;
    }
  }
  return best;
}

/** e.g. `13/04/2026 12:30 AM` for workflow `ScheduledOn_12` */
function formatScheduledOn12(date: Date, time12h: string): string {
  const d = String(date.getDate()).padStart(2, '0');
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const y = date.getFullYear();
  return `${d}/${m}/${y} ${time12h}`;
}

/** e.g. `13-04-2026 00:30` (24h) for workflow `ScheduledOn` */
function formatScheduledOnWorkflow(date: Date, time12h: string): string {
  const d = String(date.getDate()).padStart(2, '0');
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const y = date.getFullYear();
  const t24 = to24h(time12h);
  return `${d}-${m}-${y} ${t24}`;
}

function parsePhoneNumber(phone: string | undefined): number {
  const digits = (phone || '').replace(/\D/g, '');
  if (!digits) return 0;
  const n = Number(digits);
  return Number.isFinite(n) ? n : 0;
}

function formatAgeLine(age: string): string {
  const t = age.trim();
  if (/^\d+Y$/i.test(t)) return `${t.slice(0, -1)} Years`;
  if (/^\d+M$/i.test(t)) return `${t.slice(0, -1)} Months`;
  if (/^\d+D$/i.test(t)) return `${t.slice(0, -1)} Days`;
  return t;
}

function networkDisplayName(n: Network): string {
  return [n.Title, n.Name, n.Surname].filter(Boolean).join(' ').trim();
}

function guessSelectedGdid(scheduledTo: string, myself: Network | null, networks: Network[]): number | null {
  const norm = scheduledTo.trim().toLowerCase();
  if (!norm) {
    return myself?.Network_GDID ?? networks[0]?.Network_GDID ?? null;
  }
  const candidates: Network[] = [];
  if (myself) candidates.push(myself);
  candidates.push(...networks);
  for (const n of candidates) {
    const full = networkDisplayName(n).toLowerCase();
    const nameOnly = (n.Name || '').toLowerCase();
    if (full && (norm.includes(nameOnly) || full.includes(norm) || norm.includes(full))) {
      return n.Network_GDID;
    }
  }
  return myself?.Network_GDID ?? networks[0]?.Network_GDID ?? null;
}

type EditAppointmentSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  appointment: Appointment | null;
  onSaved?: () => void;
};

function FloatingInput({
  id,
  label,
  required,
  className,
  labelClassName,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & {
  id: string;
  label: string;
  required?: boolean;
  labelClassName?: string;
}) {
  return (
    <div className={cn('relative', className)}>
      <label
        htmlFor={id}
        className={cn(
          'absolute -top-2.5 left-3 z-10 bg-card px-1.5 text-[11px] font-semibold text-secondary',
          labelClassName,
        )}
      >
        {label}
        {required ? <span className="text-destructive">*</span> : null}
      </label>
      <input
        id={id}
        className={cn(
          'h-[52px] w-full rounded-xl border-2 border-input bg-card px-3 pt-4 text-sm text-foreground outline-none transition-colors',
          'focus:border-primary focus:ring-2 focus:ring-ring/30',
          props.readOnly && 'cursor-pointer',
        )}
        {...props}
      />
    </div>
  );
}

function FloatingTextarea({
  id,
  label,
  required,
  ...props
}: React.TextareaHTMLAttributes<HTMLTextAreaElement> & { id: string; label: string; required?: boolean }) {
  return (
    <div className="relative">
      <label
        htmlFor={id}
        className="absolute -top-2.5 left-3 z-10 bg-card px-1.5 text-[11px] font-semibold text-secondary"
      >
        {label}
        {required ? <span className="text-destructive">*</span> : null}
      </label>
      <textarea
        id={id}
        className="min-h-[88px] w-full rounded-xl border-2 border-input bg-card px-3 pb-3 pt-5 text-sm text-foreground outline-none transition-colors focus:border-primary focus:ring-2 focus:ring-ring/30"
        {...props}
      />
    </div>
  );
}

const EditAppointmentSheet = ({ open, onOpenChange, appointment, onSaved }: EditAppointmentSheetProps) => {
  const { toast } = useToast();
  const [isDateTimeOpen, setIsDateTimeOpen] = useState(false);
  const [selectedDate, setSelectedDate] = useState<Date | undefined>();
  const [selectedTime, setSelectedTime] = useState('');
  const [clinicalInfo, setClinicalInfo] = useState('');
  const [appointmentType, setAppointmentType] = useState('Outpatient');
  const [whatsappEnabled, setWhatsappEnabled] = useState(false);
  const [networksLoading, setNetworksLoading] = useState(false);
  const [myselfNetwork, setMyselfNetwork] = useState<Network | null>(null);
  const [networks, setNetworks] = useState<Network[]>([]);
  const [specialistSearch, setSpecialistSearch] = useState('');
  const [selectedGdid, setSelectedGdid] = useState<number | null>(null);
  const [saveLoading, setSaveLoading] = useState(false);

  const resetFromAppointment = useCallback(() => {
    if (!appointment) return;
    const d = parseDdMmYyyy(appointment.appointment.date);
    setSelectedDate(d);
    const timePart = appointment.appointment.time?.trim() || '';
    setSelectedTime(timePart ? closestTimeSlot(timePart) : '');
    setClinicalInfo(appointment.appointment.condition || '');
    setAppointmentType(normalizeSchedulingAppointmentType(appointment.appointment.type));
    setWhatsappEnabled(false);
    setSpecialistSearch('');
  }, [appointment]);

  const loadNetworks = useCallback(async () => {
    setNetworksLoading(true);
    try {
      const { data, error } = await postToWorkflow<any>('wf-patientscheduling', {
        action: 'getNetworks',
      });
      if (error) {
        setMyselfNetwork(null);
        setNetworks([]);
        return;
      }
      let myself: Network | null = null;
      let list: Network[] = [];
      if (data && Array.isArray(data) && data.length > 0) {
        const myselfStr = data[0]?.Myself;
        if (typeof myselfStr === 'string' && myselfStr.trim()) {
          try {
            const parsed = JSON.parse(myselfStr);
            if (Array.isArray(parsed) && parsed[0]) myself = parsed[0] as Network;
          } catch {
            /* ignore */
          }
        }
        const networksStr = data[0]?.Networks;
        if (typeof networksStr === 'string' && networksStr.trim()) {
          try {
            const parsed = JSON.parse(networksStr);
            if (Array.isArray(parsed)) list = parsed as Network[];
          } catch {
            /* ignore */
          }
        }
      }
      setMyselfNetwork(myself);
      setNetworks(list);
      if (appointment) {
        setSelectedGdid(guessSelectedGdid(appointment.scheduledTo || '', myself, list));
      }
    } finally {
      setNetworksLoading(false);
    }
  }, [appointment]);

  useEffect(() => {
    if (!open || !appointment) return;
    resetFromAppointment();
    void loadNetworks();
  }, [open, appointment?.id, resetFromAppointment, loadNetworks]);

  const displayDateTime =
    selectedDate && selectedTime
      ? `${formatDate(selectedDate)} ${selectedTime}`
      : appointment
        ? `${appointment.appointment.date} ${appointment.appointment.time}`.trim()
        : '';

  const allSpecialists: Network[] = [
    ...(myselfNetwork ? [myselfNetwork] : []),
    ...networks.filter((n) => !myselfNetwork || n.Network_GDID !== myselfNetwork.Network_GDID),
  ];

  const filteredSpecialists = allSpecialists.filter((n) => {
    if (!specialistSearch.trim()) return true;
    const q = specialistSearch.toLowerCase();
    return (
      networkDisplayName(n).toLowerCase().includes(q) ||
      (n.Specialization || '').toLowerCase().includes(q) ||
      (n.Bio || '').toLowerCase().includes(q)
    );
  });

  const selectedNetwork = allSpecialists.find((n) => n.Network_GDID === selectedGdid) ?? null;

  const avatarSrc =
    appointment?.patient.gender?.toLowerCase() === 'female'
      ? `${import.meta.env.BASE_URL}images/female-user.svg`
      : `${import.meta.env.BASE_URL}images/male-user.svg`;

  const handleClose = () => {
    onOpenChange(false);
    setIsDateTimeOpen(false);
  };

  const handleSave = async () => {
    if (!appointment) return;
    if (!clinicalInfo.trim()) {
      toast({
        title: 'Clinical information required',
        description: 'Please enter clinical information before saving.',
        variant: 'destructive',
      });
      return;
    }
    if (!selectedDate || !selectedTime) {
      toast({
        title: 'Date and time required',
        description: 'Please set date and time.',
        variant: 'destructive',
      });
      return;
    }
    if (selectedGdid == null) {
      toast({
        title: 'Specialist required',
        description: 'Please select a specialist before saving.',
        variant: 'destructive',
      });
      return;
    }

    const patientgdid = Number(appointment.patient.gdid);
    const dealid = Number(appointment.id);
    if (!Number.isFinite(patientgdid) || patientgdid <= 0) {
      toast({
        title: 'Invalid patient',
        description: 'Patient GDID is missing or invalid.',
        variant: 'destructive',
      });
      return;
    }
    if (!Number.isFinite(dealid) || dealid <= 0) {
      toast({
        title: 'Invalid deal',
        description: 'Deal ID is missing or invalid.',
        variant: 'destructive',
      });
      return;
    }

    const phone = parsePhoneNumber(appointment.contact.phone);
    if (!phone) {
      toast({
        title: 'Phone required',
        description: 'A valid phone number is required to save.',
        variant: 'destructive',
      });
      return;
    }

    setSaveLoading(true);
    try {
      const payload = {
        action: 'editDeal',
        phone,
        patientgdid,
        dealid,
        source: 'EditForm',
        ScheduledOn_12: formatScheduledOn12(selectedDate, selectedTime),
        ScheduledOn: formatScheduledOnWorkflow(selectedDate, selectedTime),
        Details: clinicalInfo.trim(),
        AppointmentType: appointmentType,
        WhatsappAlert: whatsappEnabled,
        NetworkGDID: String(selectedGdid),
      };

      const { error } = await postToWorkflow(APPOINTMENT_FETCH_WORKFLOW_ID, payload);
      if (error) {
        toast({
          title: 'Could not save',
          description: typeof error === 'string' ? error : 'Please try again.',
          variant: 'destructive',
        });
        return;
      }

      toast({
        title: 'Appointment updated',
        description: 'Your changes were saved.',
      });
      onSaved?.();
      handleClose();
    } catch (e) {
      toast({
        title: 'Could not save',
        description: e instanceof Error ? e.message : 'Please try again.',
        variant: 'destructive',
      });
    } finally {
      setSaveLoading(false);
    }
  };

  if (!appointment) return null;

  const patientTitleName = formatPatientListName({
    title: appointment.patient.title,
    name: appointment.patient.name,
  });

  return (
    <>
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent
          side="right"
          className={cn(
            'flex h-full w-full max-w-[min(580px,96vw)] flex-col gap-0 border-l border-border bg-card p-0 sm:max-w-[580px]',
            '[&>button.absolute]:hidden',
          )}
        >
          <div className="flex h-full min-h-0 flex-col">
            {/* Top bar: back + close (reference) */}
            <div className="flex shrink-0 items-center justify-end gap-1 px-4 pt-4">
              <button
                type="button"
                onClick={handleClose}
                className="rounded-full p-2 text-secondary transition-colors hover:bg-muted"
                aria-label="Back"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={handleClose}
                className="rounded-full p-2 text-secondary transition-colors hover:bg-muted"
                aria-label="Close"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-6">
              {/* Patient summary card */}
              <div className="mb-6 flex items-center gap-3 rounded-2xl border border-border bg-muted/60 px-4 py-3.5">
                <img src={avatarSrc} alt="" width={48} height={48} className="shrink-0 rounded-full" />
                <div className="min-w-0">
                  <p className="truncate text-base font-semibold text-foreground">{patientTitleName}</p>
                  <p className="text-sm text-muted-foreground">
                    {formatAgeLine(appointment.patient.age)} - {appointment.patient.gender}
                  </p>
                </div>
              </div>

              {/* Schedule Time */}
              <h3 className="mb-4 text-base font-semibold text-secondary">Schedule Time</h3>
              <div className="space-y-5">
                <FloatingInput
                  id="edit-datetime"
                  label="Date and Time"
                  required
                  readOnly
                  value={displayDateTime}
                  onClick={() => setIsDateTimeOpen(true)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') setIsDateTimeOpen(true);
                  }}
                />

                <FloatingTextarea
                  id="edit-clinical"
                  label="Clinical Information"
                  required
                  value={clinicalInfo}
                  onChange={(e) => setClinicalInfo(e.target.value)}
                  placeholder=" "
                />

                <div className="relative">
                  <span className="absolute -top-2.5 left-3 z-10 bg-card px-1.5 text-[11px] font-semibold text-secondary">
                    Appointment Type
                  </span>
                  <Select value={appointmentType} onValueChange={setAppointmentType}>
                    <SelectTrigger className="h-[52px] rounded-xl border-2 border-input bg-card pt-4 text-sm focus:ring-2 focus:ring-ring/30">
                      <SelectValue placeholder="Select type" />
                    </SelectTrigger>
                    <SelectContent>
                      {SCHEDULING_APPOINTMENT_TYPE_OPTIONS.map((type) => (
                        <SelectItem key={type} value={type}>
                          {type}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <label
                  className={cn(
                    'flex cursor-pointer items-center gap-3 py-1 text-sm text-muted-foreground',
                    whatsappEnabled && 'text-foreground',
                  )}
                >
                  <Checkbox
                    checked={whatsappEnabled}
                    onCheckedChange={(c) => setWhatsappEnabled(c === true)}
                    className="border-input data-[state=checked]:border-primary data-[state=checked]:bg-primary"
                  />
                  Enable Whatsapp Notification
                </label>
              </div>

              {/* Specialist */}
              <h3 className="mb-3 mt-8 text-base font-semibold text-secondary">Scheduled to a specialist</h3>

              {networksLoading ? (
                <p className="py-4 text-sm text-muted-foreground">Loading specialists…</p>
              ) : selectedNetwork ? (
                <div className="mb-4 flex items-center gap-3 rounded-2xl border border-border bg-muted/60 px-4 py-3">
                  <CheckCircle2 className="h-6 w-6 shrink-0 text-primary" aria-hidden />
                  <img
                    src={`${import.meta.env.BASE_URL}images/male-user.svg`}
                    alt=""
                    width={40}
                    height={40}
                    className="shrink-0 rounded-full"
                  />
                  <span className="truncate text-sm font-semibold text-foreground">
                    {networkDisplayName(selectedNetwork)}
                  </span>
                </div>
              ) : (
                <p className="mb-4 text-sm text-muted-foreground">Select a specialist below.</p>
              )}

              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Suggested</p>
              <input
                type="search"
                className="mb-3 h-10 w-full rounded-xl border-2 border-input bg-background px-3 text-sm text-foreground outline-none placeholder:text-muted-foreground focus:border-primary focus:ring-2 focus:ring-ring/30"
                placeholder="Find"
                value={specialistSearch}
                onChange={(e) => setSpecialistSearch(e.target.value)}
              />

              <div className="space-y-2 pb-4">
                {filteredSpecialists.length === 0 ? (
                  <p className="py-6 text-center text-sm text-muted-foreground">No specialists found.</p>
                ) : (
                  filteredSpecialists.map((doc) => {
                    const sel = selectedGdid === doc.Network_GDID;
                    return (
                      <button
                        key={doc.Network_GDID}
                        type="button"
                        onClick={() => setSelectedGdid(doc.Network_GDID)}
                        className={cn(
                          'flex w-full items-start gap-3 rounded-xl border-2 p-3 text-left transition-colors',
                          sel ? 'border-primary bg-primary/5' : 'border-input bg-card',
                          'hover:bg-muted/80',
                        )}
                      >
                        <span
                          className={cn(
                            'mt-1.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2',
                            sel ? 'border-primary' : 'border-muted-foreground/40',
                          )}
                        >
                          {sel ? <span className="h-2 w-2 rounded-full bg-primary" /> : null}
                        </span>
                        <img
                          src={`${import.meta.env.BASE_URL}images/male-user.svg`}
                          alt=""
                          width={36}
                          height={36}
                          className="shrink-0 rounded-full"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold text-foreground">{networkDisplayName(doc)}</p>
                          {doc.Specialization ? (
                            <p className="text-xs text-secondary">{doc.Specialization}</p>
                          ) : null}
                          {doc.Bio ? (
                            <p className="mt-1 line-clamp-2 text-[11px] leading-snug text-muted-foreground">
                              {doc.Bio}
                            </p>
                          ) : null}
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            {/* Footer */}
            <div className="flex shrink-0 justify-end gap-3 border-t border-border bg-muted/40 px-5 py-4">
              <Button type="button" variant="outline" className="min-w-[100px] rounded-lg" onClick={handleClose}>
                Cancel
              </Button>
              <Button
                type="button"
                className="min-w-[100px] rounded-lg"
                disabled={saveLoading}
                onClick={() => void handleSave()}
              >
                {saveLoading ? 'Saving…' : 'Save'}
              </Button>
            </div>
          </div>
        </SheetContent>
      </Sheet>

      <Dialog open={isDateTimeOpen} onOpenChange={setIsDateTimeOpen}>
        <DialogContent className="max-w-xl sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Select Date &amp; Time</DialogTitle>
          </DialogHeader>
          <div className="mt-4 grid grid-cols-1 gap-6 md:grid-cols-[1fr,auto]">
            <div className="rounded-lg border p-3">
              <Calendar
                mode="single"
                selected={selectedDate}
                onSelect={setSelectedDate}
                className="w-full"
                disabled={(date) => date < new Date(new Date().setHours(0, 0, 0, 0))}
              />
            </div>
            <div className="min-w-[280px] space-y-4">
              <p className="text-xs font-semibold text-muted-foreground">Select Time</p>
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                {timeSlots.map((time) => (
                  <button
                    key={time}
                    type="button"
                    className={cn(
                      'h-10 rounded-lg border text-xs font-medium transition-colors',
                      selectedTime === time
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-border bg-card hover:bg-muted',
                    )}
                    onClick={() => setSelectedTime(time)}
                  >
                    {time}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <DialogFooter className="mt-6">
            <Button variant="outline" size="sm" onClick={() => setIsDateTimeOpen(false)}>
              Close
            </Button>
            <Button size="sm" disabled={!selectedTime || !selectedDate} className="min-w-24" onClick={() => setIsDateTimeOpen(false)}>
              Select
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
};

export default EditAppointmentSheet;
