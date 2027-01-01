import { useEffect, useRef, useState } from 'react';
import { Calendar as CalendarIcon } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Calendar } from '@/components/ui/calendar';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import type { Appointment } from '@/types/appointment';
import { formatPatientListName } from '@/lib/patientDisplay';
import { cn } from '@/lib/utils';
import { postToWorkflow } from '@/lib/api';
import {
  APPOINTMENT_FETCH_WORKFLOW_ID,
  IP_ADMISSION_DROPDOWN_ACTION,
  IP_ADMISSION_GET_DETAILS_ACTION,
  IP_ADMISSION_SAVE_ACTION,
} from '@/config';
import { useToast } from '@/hooks/use-toast';

interface IPAdmissionDialogProps {
  appointment: Appointment | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved?: () => void;
}

type TabType = 'admission' | 'diagnosis';

type IpDropdownLists = {
  admissionTypes: string[];
  admittedFrom: string[];
  healthStatus: string[];
  wardTypes: string[];
  dischargedTo: string[];
};

const emptyDropdowns: IpDropdownLists = {
  admissionTypes: [],
  admittedFrom: [],
  healthStatus: [],
  wardTypes: [],
  dischargedTo: [],
};

const VENTILATOR_OPTIONS = ['Yes', 'No'] as const;

const ADMISSION_TIME_SLOTS = [
  '12:00 AM', '12:30 AM', '1:00 AM', '1:30 AM', '2:00 AM', '2:30 AM',
  '3:00 AM', '3:30 AM', '4:00 AM', '4:30 AM', '5:00 AM', '5:30 AM',
  '6:00 AM', '6:30 AM', '7:00 AM', '7:30 AM', '8:00 AM', '8:30 AM',
  '9:00 AM', '9:30 AM', '10:00 AM', '10:30 AM', '11:00 AM', '11:30 AM',
  '12:00 PM', '12:30 PM', '1:00 PM', '1:30 PM', '2:00 PM', '2:30 PM',
  '3:00 PM', '3:30 PM', '4:00 PM', '4:30 PM', '5:00 PM', '5:30 PM',
  '6:00 PM', '6:30 PM', '7:00 PM', '7:30 PM', '8:00 PM', '8:30 PM',
  '9:00 PM', '9:30 PM', '10:00 PM', '10:30 PM', '11:00 PM', '11:30 PM',
] as const;

type AdmissionTimeSlot = (typeof ADMISSION_TIME_SLOTS)[number];

function to24h(time12h: string): string {
  const match = time12h.match(/(\d{1,2}):(\d{2})\s*(AM|PM)/i);
  if (!match) return time12h;
  let h = parseInt(match[1], 10);
  const m = match[2];
  const period = match[3].toUpperCase();
  if (period === 'PM' && h !== 12) h += 12;
  if (period === 'AM' && h === 12) h = 0;
  return `${String(h).padStart(2, '0')}:${m}`;
}

function slotToMinutes(slot: string): number {
  const t24 = to24h(slot);
  const [h, m] = t24.split(':').map((x) => parseInt(x, 10));
  return h * 60 + m;
}

function closestAdmissionTimeSlot(date: Date): AdmissionTimeSlot {
  const mins = date.getHours() * 60 + date.getMinutes();
  let best: AdmissionTimeSlot = ADMISSION_TIME_SLOTS[0];
  let bestDiff = Infinity;
  for (const slot of ADMISSION_TIME_SLOTS) {
    const d = Math.abs(slotToMinutes(slot) - mins);
    if (d < bestDiff) {
      bestDiff = d;
      best = slot;
    }
  }
  return best;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function dateTimeFromParts(date: Date, time12h: string): Date {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const t24 = to24h(time12h);
  const [h, m, s = '0'] = t24.split(':');
  d.setHours(parseInt(h, 10), parseInt(m, 10), parseInt(s, 10), 0);
  return d;
}

/** Display in the admission date field, e.g. `20-05-2026 19:28:59` */
function formatIpAdmissionDateTime(date: Date, time12h: string): string {
  return formatAdmissionDateTimeForPayload(date, time12h);
}

/** Save payload: `DD-MM-YYYY HH:mm:ss` */
function formatAdmissionDateTimeForPayload(date: Date, time12h: string): string {
  const d = dateTimeFromParts(date, time12h);
  return `${pad2(d.getDate())}-${pad2(d.getMonth() + 1)}-${d.getFullYear()} ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
}

/** Save payload: `MM/DD/YYYY` */
function formatAdmissionDateForPayload(date: Date): string {
  return `${pad2(date.getMonth() + 1)}/${pad2(date.getDate())}/${pad2(date.getFullYear())}`;
}

function admissionDateFieldsForPayload(admissionDateRaw: string): {
  AdmissionDateTime: string;
  AdmissionDate: string;
} {
  const { date, time } = parseIpAdmissionDateTime(admissionDateRaw);
  return {
    AdmissionDateTime: formatAdmissionDateTimeForPayload(date, time),
    AdmissionDate: formatAdmissionDateForPayload(date),
  };
}

function parseIpAdmissionDateTime(raw: string): { date: Date; time: string } {
  const now = new Date();
  const s = raw.trim();
  if (!s) {
    return { date: now, time: closestAdmissionTimeSlot(now) };
  }

  const dashMatch = s.match(/^(\d{1,2})-(\d{1,2})-(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  if (dashMatch) {
    const d = new Date(
      +dashMatch[3],
      +dashMatch[2] - 1,
      +dashMatch[1],
      +(dashMatch[4] ?? now.getHours()),
      +(dashMatch[5] ?? now.getMinutes()),
      +(dashMatch[6] || 0),
    );
    if (!Number.isNaN(d.getTime())) {
      return { date: d, time: closestAdmissionTimeSlot(d) };
    }
  }

  const usDateOnly = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (usDateOnly) {
    const d = new Date(+usDateOnly[3], +usDateOnly[1] - 1, +usDateOnly[2]);
    if (!Number.isNaN(d.getTime())) {
      return { date: d, time: closestAdmissionTimeSlot(d) };
    }
  }

  const commaMatch = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4}),?\s*(\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (commaMatch) {
    const d = new Date(
      +commaMatch[3],
      +commaMatch[2] - 1,
      +commaMatch[1],
      +commaMatch[4],
      +commaMatch[5],
      +(commaMatch[6] || 0),
    );
    if (!Number.isNaN(d.getTime())) {
      return { date: d, time: closestAdmissionTimeSlot(d) };
    }
  }

  const parsed = Date.parse(s);
  if (!Number.isNaN(parsed)) {
    const d = new Date(parsed);
    return { date: d, time: closestAdmissionTimeSlot(d) };
  }

  return { date: now, time: closestAdmissionTimeSlot(now) };
}

function defaultAdmissionDateTime(): string {
  const now = new Date();
  return formatIpAdmissionDateTime(now, closestAdmissionTimeSlot(now));
}

function dedupePreserveOrder(items: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const s of items) {
    if (!seen.has(s)) {
      seen.add(s);
      out.push(s);
    }
  }
  return out;
}

/** Radix Select only renders a value that exists as a SelectItem — keep saved values visible. */
function ensureOptionInList(options: string[], value: string): string[] {
  const t = value.trim();
  if (!t) return options;
  const exists = options.some((o) => o === t || o.trim().toLowerCase() === t.toLowerCase());
  return exists ? options : [t, ...options];
}

/** Match saved text to workflow option labels (case-insensitive). */
function resolveSelectValue(saved: string, options: string[]): string {
  const t = saved.trim();
  if (!t) return '';
  const exact = options.find((o) => o === t);
  if (exact) return exact;
  const ci = options.find((o) => o.trim().toLowerCase() === t.toLowerCase());
  return ci ?? t;
}

function normalizeIpFormSelects(
  form: typeof emptyForm,
  lists: IpDropdownLists,
): typeof emptyForm {
  return {
    ...form,
    type: resolveSelectValue(form.type, lists.admissionTypes),
    from: resolveSelectValue(form.from, lists.admittedFrom),
    wardType: resolveSelectValue(form.wardType, lists.wardTypes),
    healthStatus: resolveSelectValue(form.healthStatus, lists.healthStatus),
    dischargedTo: resolveSelectValue(form.dischargedTo, lists.dischargedTo),
  };
}

function formatLoadedAdmissionDate(rec: Record<string, unknown>): string {
  const dt = strField(rec.AdmissionDateTime);
  const d = strField(rec.AdmissionDate);
  const raw = dt || d;
  if (!raw) return '';
  const { date, time } = parseIpAdmissionDateTime(raw);
  return formatIpAdmissionDateTime(date, time);
}

function formatLoadedDischargeDate(rec: Record<string, unknown>): string {
  const raw = strField(rec.DischargeDateTime);
  if (!raw) return '';
  const { date, time } = parseIpAdmissionDateTime(raw);
  return formatIpAdmissionDateTime(date, time);
}

function ipDateTimeForPayload(raw: string): string {
  if (!raw.trim()) return '';
  return admissionDateFieldsForPayload(raw).AdmissionDateTime;
}

/** Parse `[{"AdmissionType":"Ward"},…]` style JSON strings from workflow. */
function parseJsonDropdownColumn(raw: unknown, valueKey: string): string[] {
  if (typeof raw !== 'string' || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const labels: string[] = [];
    for (const row of parsed) {
      if (row && typeof row === 'object' && valueKey in row) {
        const v = (row as Record<string, unknown>)[valueKey];
        if (v != null) {
          const t = String(v).trim();
          if (t) labels.push(t);
        }
      }
    }
    return dedupePreserveOrder(labels);
  } catch {
    return [];
  }
}

function firstWorkflowRow(data: unknown): Record<string, unknown> | null {
  if (data == null) return null;
  if (Array.isArray(data) && data.length > 0 && typeof data[0] === 'object' && data[0] !== null) {
    return data[0] as Record<string, unknown>;
  }
  if (typeof data === 'object' && !Array.isArray(data)) {
    const d = data as Record<string, unknown>;
    for (const key of ['rows', 'data', 'result', 'Records'] as const) {
      const inner = d[key];
      if (Array.isArray(inner) && inner[0] && typeof inner[0] === 'object') {
        return inner[0] as Record<string, unknown>;
      }
    }
  }
  return null;
}

/** `ExistingIP` may be a JSON string, an array, or on the root / first workflow row. */
function parseExistingIpPayload(data: unknown): Record<string, unknown> | null {
  const direct =
    data && typeof data === 'object' && !Array.isArray(data)
      ? (data as Record<string, unknown>).ExistingIP
      : undefined;
  const fromRow = firstWorkflowRow(data)?.ExistingIP;
  const raw = direct !== undefined ? direct : fromRow;
  if (raw == null) return null;
  if (Array.isArray(raw)) {
    const first = raw[0];
    return first && typeof first === 'object' ? (first as Record<string, unknown>) : null;
  }
  if (typeof raw !== 'string' || !raw.trim()) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed) || parsed.length === 0) return null;
    const first = parsed[0];
    if (first && typeof first === 'object') return first as Record<string, unknown>;
    return null;
  } catch {
    return null;
  }
}

function strField(v: unknown): string {
  if (v == null) return '';
  return String(v).trim();
}

/** Omit zero for optional numeric vitals so the inputs stay empty when unknown. */
function numFieldToForm(v: unknown): string {
  if (v == null || v === '') return '';
  const n = typeof v === 'number' ? v : Number(String(v).trim());
  if (!Number.isFinite(n) || n === 0) return '';
  return String(n);
}

function existingIpToForm(rec: Record<string, unknown>): typeof emptyForm {
  return {
    type: strField(rec.AdmissionType),
    reason: strField(rec.AdmissionReason),
    from: strField(rec.AdmittedFrom),
    admissionDate: formatLoadedAdmissionDate(rec),
    wardType: strField(rec.WardType),
    bedNumber: strField(rec.BedNo),
    roomNumber: strField(rec.RoomNo),
    ventilator: strField(rec.Ventilator),
    healthStatus: strField(rec.Health_Status),
    dischargedTo: strField(rec.DischargedTo),
    dischargeDate: formatLoadedDischargeDate(rec),
    heartRate: numFieldToForm(rec.HeartRate),
    bpSystolic: numFieldToForm(rec.BPsystolic),
    bpDiastolic: numFieldToForm(rec.BPdiastolic),
    respRate: numFieldToForm(rec.RespRate),
    spo2: numFieldToForm(rec.SPO2),
    temperature: numFieldToForm(rec.Temperature),
    gcs: numFieldToForm(rec.GCS),
    bloodGlucose: numFieldToForm(rec.BloodGlucose),
    painLevel: numFieldToForm(rec.PainLevel),
    consciousnessLevel: strField(rec.ConsciousnessLevel),
    allergies: strField(rec.Allergies),
    primaryDiagnosis: strField(rec.PrimaryDiagnosis),
    comorbidities: strField(rec.Comorbidities),
  };
}

function rowToIpDropdowns(row: Record<string, unknown>): IpDropdownLists {
  return {
    admissionTypes: parseJsonDropdownColumn(row.AdmissionType, 'AdmissionType'),
    admittedFrom: parseJsonDropdownColumn(row.AdmittedFrom, 'AdmittedFrom'),
    healthStatus: parseJsonDropdownColumn(row.Health_Status, 'Health_Status'),
    wardTypes: parseJsonDropdownColumn(row.WardType, 'WardType'),
    dischargedTo: parseJsonDropdownColumn(row['Discharged To'], 'AdmittedFrom'),
  };
}

/** General ward / ICU → bed number field. */
function wardUsesBedNumber(ward: string): boolean {
  const n = ward.trim().toLowerCase();
  if (!n) return false;
  if (n.includes('icu')) return true;
  if (n.includes('general')) return true;
  return false;
}

/** Special / private / suit room → room number field. */
function wardUsesRoomNumber(ward: string): boolean {
  const n = ward.trim().toLowerCase();
  if (!n) return false;
  if (n.includes('private') || n.includes('special')) return true;
  if (n.includes('suit')) return true;
  return false;
}

function buildIpAdmissionSavePayload(
  form: {
    type: string;
    reason: string;
    from: string;
    admissionDate: string;
    wardType: string;
    roomNumber: string;
    bedNumber: string;
    ventilator: string;
    healthStatus: string;
    dischargedTo: string;
    dischargeDate: string;
    heartRate: string;
    respRate: string;
    gcs: string;
    bpSystolic: string;
    spo2: string;
    bloodGlucose: string;
    bpDiastolic: string;
    temperature: string;
    painLevel: string;
    consciousnessLevel: string;
    allergies: string;
    primaryDiagnosis: string;
    comorbidities: string;
  },
  dealId: string,
  rowID: string | null,
): Record<string, string> {
  const hasDischarge = Boolean(form.dischargedTo.trim());
  const dischargeDate = hasDischarge ? ipDateTimeForPayload(form.dischargeDate) : '';
  const { AdmissionDateTime, AdmissionDate } = admissionDateFieldsForPayload(form.admissionDate);

  const payload: Record<string, string> = {
    action: IP_ADMISSION_SAVE_ACTION,
    AdmissionType: form.type,
    AdmissionReason: form.reason,
    AdmittedFrom: form.from,
    AdmissionDateTime,
    AdmissionDate,
    WardType: form.wardType,
    RoomNo: form.roomNumber,
    BedNo: form.bedNumber,
    Ventilator: form.ventilator,
    Health_Status: form.healthStatus,
    Deal_ID: dealId,
    DischargedTo: form.dischargedTo,
    DischargeDateTime: dischargeDate,
    HeartRate: form.heartRate,
    RespRate: form.respRate,
    GCS: form.gcs,
    BPsystolic: form.bpSystolic,
    SPO2: form.spo2,
    BloodGlucose: form.bloodGlucose,
    BPdiastolic: form.bpDiastolic,
    Temperature: form.temperature,
    PainLevel: form.painLevel,
    ConsciousnessLevel: form.consciousnessLevel,
    Allergies: form.allergies,
    PrimaryDiagnosis: form.primaryDiagnosis,
    Comorbidities: form.comorbidities,
  };

  if (rowID) {
    payload.mode = 'edit';
    payload.rowID = rowID;
  } else {
    payload.mode = 'null';
  }

  return payload;
}

const emptyForm = {
  type: '',
  reason: '',
  from: '',
  admissionDate: '',
  wardType: '',
  bedNumber: '',
  roomNumber: '',
  ventilator: '',
  healthStatus: '',
  dischargedTo: '',
  dischargeDate: '',
  heartRate: '',
  bpSystolic: '',
  bpDiastolic: '',
  respRate: '',
  spo2: '',
  temperature: '',
  gcs: '',
  bloodGlucose: '',
  painLevel: '',
  consciousnessLevel: '',
  allergies: '',
  primaryDiagnosis: '',
  comorbidities: '',
};

function FormField({
  id,
  label,
  required,
  className,
  children,
}: {
  id: string;
  label: string;
  required?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn('space-y-1.5', className)}>
      <Label htmlFor={id} className="text-sm font-medium leading-none text-foreground">
        {label}
        {required ? <span className="ml-0.5 text-destructive">*</span> : null}
      </Label>
      {children}
    </div>
  );
}

function SectionCard({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-xl border border-border bg-muted/15 p-4 shadow-sm sm:p-5">
      <div className="mb-4">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{title}</h3>
        {description ? <p className="mt-1 text-sm text-muted-foreground">{description}</p> : null}
      </div>
      {children}
    </section>
  );
}

const triggerClass =
  'h-10 w-full bg-background transition-colors hover:bg-muted/40 focus:ring-2 focus:ring-coral/20';

function WorkflowSelect({
  id,
  label,
  required,
  className,
  value,
  onValueChange,
  options,
  placeholder,
  loadingPlaceholder,
  disabled,
}: {
  id: string;
  label: string;
  required?: boolean;
  className?: string;
  value: string;
  onValueChange: (v: string) => void;
  options: string[];
  placeholder: string;
  loadingPlaceholder: string;
  disabled?: boolean;
}) {
  const busy = Boolean(disabled);
  const selectOptions = ensureOptionInList(options, value);
  const showLoadingPlaceholder = busy && !value.trim();
  return (
    <FormField id={id} label={label} required={required} className={className}>
      <Select value={value || undefined} onValueChange={onValueChange} disabled={busy}>
        <SelectTrigger id={id} className={cn(triggerClass, busy && 'cursor-not-allowed opacity-70')}>
          <SelectValue
            placeholder={showLoadingPlaceholder ? loadingPlaceholder : placeholder}
          />
        </SelectTrigger>
        <SelectContent className="bg-popover max-h-[min(280px,40vh)]">
          {selectOptions.map((opt) => (
            <SelectItem key={opt} value={opt}>
              {opt}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </FormField>
  );
}

const IPAdmissionDialog = ({
  appointment,
  open,
  onOpenChange,
  onSaved,
}: IPAdmissionDialogProps) => {
  const { toast } = useToast();
  const openGenRef = useRef(0);
  const [activeTab, setActiveTab] = useState<TabType>('admission');
  const [formData, setFormData] = useState(emptyForm);
  const [dropdowns, setDropdowns] = useState(emptyDropdowns);
  const [dropdownLoading, setDropdownLoading] = useState(false);
  const [ipDetailsLoading, setIpDetailsLoading] = useState(false);
  const [existingRowId, setExistingRowId] = useState<string | null>(null);
  const [saveLoading, setSaveLoading] = useState(false);
  const [isReadOnly, setIsReadOnly] = useState(false);
  type DatePickerTarget = 'admission' | 'discharge';
  const [datePickerTarget, setDatePickerTarget] = useState<DatePickerTarget | null>(null);
  const [pickerDate, setPickerDate] = useState<Date | undefined>();
  const [pickerTime, setPickerTime] = useState('');

  const showDischargeDate = Boolean(formData.dischargedTo.trim());

  useEffect(() => {
    if (!open) {
      setDatePickerTarget(null);
      return;
    }

    setActiveTab('admission');
    setExistingRowId(null);
    setIsReadOnly(false);
    setFormData({
      ...emptyForm,
      admissionDate: defaultAdmissionDateTime(),
    });

    const gen = ++openGenRef.current;
    const ac = new AbortController();

    setDropdownLoading(true);
    setIpDetailsLoading(true);
    setDropdowns(emptyDropdowns);

    const dealId = appointment?.id?.trim();
    const dropdownPayload: Record<string, string> = {
      action: IP_ADMISSION_DROPDOWN_ACTION,
    };
    const detailsPayload: Record<string, string> = {
      action: IP_ADMISSION_GET_DETAILS_ACTION,
    };
    if (dealId) {
      dropdownPayload.dealID = dealId;
      detailsPayload.dealID = dealId;
    }

    void (async () => {
      const [dropdownRes, detailsRes] = await Promise.all([
        postToWorkflow<unknown>(APPOINTMENT_FETCH_WORKFLOW_ID, dropdownPayload, ac.signal),
        postToWorkflow<unknown>(APPOINTMENT_FETCH_WORKFLOW_ID, detailsPayload, ac.signal),
      ]);

      if (gen !== openGenRef.current) return;

      setDropdownLoading(false);
      setIpDetailsLoading(false);

      let loadedDropdowns = emptyDropdowns;
      if (dropdownRes.error) {
        if (dropdownRes.error !== 'Request cancelled') {
          toast({
            title: 'Could not load dropdowns',
            description: typeof dropdownRes.error === 'string' ? dropdownRes.error : 'Please try again.',
            variant: 'destructive',
          });
        }
      } else {
        const row = firstWorkflowRow(dropdownRes.data);
        if (row) {
          loadedDropdowns = rowToIpDropdowns(row);
          setDropdowns(loadedDropdowns);
        }
      }

      if (detailsRes.error) {
        if (detailsRes.error !== 'Request cancelled') {
          toast({
            title: 'Could not load admission details',
            description: typeof detailsRes.error === 'string' ? detailsRes.error : 'Please try again.',
            variant: 'destructive',
          });
        }
      } else {
        const existing = parseExistingIpPayload(detailsRes.data);
        if (existing) {
          const rid = strField(existing.rowID);
          if (rid) setExistingRowId(rid);
          const hasDischarge = Boolean(strField(existing.DischargeDateTime) || strField(existing.DischargeDate));
          setIsReadOnly(hasDischarge);
          setFormData((prev) => {
            const mapped = normalizeIpFormSelects(existingIpToForm(existing), loadedDropdowns);
            return {
              ...mapped,
              bedNumber: wardUsesBedNumber(mapped.wardType) ? mapped.bedNumber : '',
              roomNumber: wardUsesRoomNumber(mapped.wardType) ? mapped.roomNumber : '',
              admissionDate: mapped.admissionDate || prev.admissionDate,
            };
          });
        }
      }
    })();

    return () => {
      ac.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- toast stable; avoid refetch loops
  }, [open, appointment?.id]);

  const handleInputChange = (field: keyof typeof emptyForm, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  const openDatePicker = (target: DatePickerTarget) => {
    const raw = target === 'admission' ? formData.admissionDate : formData.dischargeDate;
    const { date, time } = parseIpAdmissionDateTime(raw);
    setPickerDate(date);
    setPickerTime(time);
    setDatePickerTarget(target);
  };

  const confirmDatePicker = () => {
    if (!pickerDate || !pickerTime) return;
    const formatted = formatIpAdmissionDateTime(pickerDate, pickerTime);
    if (datePickerTarget === 'admission') {
      handleInputChange('admissionDate', formatted);
    } else if (datePickerTarget === 'discharge') {
      handleInputChange('dischargeDate', formatted);
    }
    setDatePickerTarget(null);
  };

  const handleSave = async () => {
    const dealId = appointment?.id?.trim();
    if (!dealId) {
      toast({
        title: 'Missing appointment',
        description: 'Deal ID is required to save IP admission.',
        variant: 'destructive',
      });
      return;
    }
    if (!formData.type.trim()) {
      toast({
        title: 'Admission type required',
        description: 'Please select an admission type.',
        variant: 'destructive',
      });
      return;
    }
    if (!formData.wardType.trim()) {
      toast({
        title: 'Ward type required',
        description: 'Please select a ward type.',
        variant: 'destructive',
      });
      return;
    }
    if (showBedNo && !formData.bedNumber.trim()) {
      toast({
        title: 'Bed number required',
        description: 'Please enter a bed number.',
        variant: 'destructive',
      });
      return;
    }
    if (showRoomNo && !formData.roomNumber.trim()) {
      toast({
        title: 'Room number required',
        description: 'Please enter a room number.',
        variant: 'destructive',
      });
      return;
    }
    if (!formData.reason.trim()) {
      toast({
        title: 'Reason required',
        description: 'Please enter a reason for admission.',
        variant: 'destructive',
      });
      return;
    }
    if (formData.dischargedTo.trim() && !formData.dischargeDate.trim()) {
      toast({
        title: 'Discharge date required',
        description: 'Please select a discharge date and time.',
        variant: 'destructive',
      });
      return;
    }

    const payload = buildIpAdmissionSavePayload(formData, dealId, existingRowId);
    const isEdit = Boolean(existingRowId);

    setSaveLoading(true);
    try {
      const { error } = await postToWorkflow(APPOINTMENT_FETCH_WORKFLOW_ID, payload);
      if (error) {
        throw new Error(typeof error === 'string' ? error : 'Save failed');
      }
      toast({
        title: 'IP admission saved',
        description: isEdit ? 'Changes have been saved.' : 'Admission has been recorded.',
      });
      onSaved?.();
      onOpenChange(false);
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

  const patientLabel =
    appointment != null
      ? formatPatientListName({
          title: appointment.patient.title,
          name: appointment.patient.name,
        })
      : '';

  const metaLine =
    appointment != null
      ? [appointment.appointment?.type, appointment.contact?.phone].filter(Boolean).join(' · ')
      : '';

  const showBedNo = wardUsesBedNumber(formData.wardType);
  const showRoomNo = wardUsesRoomNumber(formData.wardType);

  return (
    <>
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={cn(
          'flex max-h-[min(92vh,880px)] flex-col gap-0 overflow-hidden p-0',
          'sm:max-w-[820px]',
        )}
      >
        <DialogHeader className="shrink-0 space-y-1 border-b border-border bg-card px-6 py-4 pr-14 text-left">
          <DialogTitle className="text-lg font-semibold tracking-tight text-foreground">IP Admission</DialogTitle>
          {patientLabel ? (
            <p className="text-sm font-medium text-foreground">{patientLabel}</p>
          ) : (
            <p className="text-sm text-muted-foreground">Select an appointment from the list</p>
          )}
          {metaLine ? <p className="text-xs text-muted-foreground">{metaLine}</p> : null}
        </DialogHeader>

        <Tabs
          value={activeTab}
          onValueChange={(v) => setActiveTab(v as TabType)}
          className="flex min-h-0 flex-1 flex-col"
        >
          <div className="shrink-0 border-b border-border bg-card px-6 pt-1">
            <TabsList className="h-auto w-full justify-start gap-1 rounded-none bg-transparent p-0">
              <TabsTrigger
                value="admission"
                className={cn(
                  'relative rounded-none border-b-2 border-transparent bg-transparent px-4 py-3 text-sm font-medium text-muted-foreground shadow-none',
                  'ring-offset-background transition-colors',
                  'hover:text-foreground',
                  'data-[state=active]:border-coral data-[state=active]:bg-transparent data-[state=active]:text-coral data-[state=active]:shadow-none',
                )}
              >
                Admission info
              </TabsTrigger>
              <TabsTrigger
                value="diagnosis"
                className={cn(
                  'relative rounded-none border-b-2 border-transparent bg-transparent px-4 py-3 text-sm font-medium text-muted-foreground shadow-none',
                  'ring-offset-background transition-colors',
                  'hover:text-foreground',
                  'data-[state=active]:border-coral data-[state=active]:bg-transparent data-[state=active]:text-coral data-[state=active]:shadow-none',
                )}
              >
                Diagnosis & vitals
              </TabsTrigger>
            </TabsList>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto bg-background/50 px-6 py-5">
            <TabsContent value="admission" className="m-0 outline-none focus-visible:outline-none">
              <SectionCard title="Admission details" description="Inpatient admission and placement.">
                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                  <WorkflowSelect
                    id="ip-type"
                    label="Admission type"
                    required
                    value={formData.type}
                    onValueChange={(v) => handleInputChange('type', v)}
                    options={dropdowns.admissionTypes}
                    placeholder="Select admission type"
                    loadingPlaceholder="Loading options…"
                    disabled={dropdownLoading || isReadOnly}
                  />

                  <WorkflowSelect
                    id="ip-from"
                    label="Admitted from"
                    value={formData.from}
                    onValueChange={(v) => handleInputChange('from', v)}
                    options={dropdowns.admittedFrom}
                    placeholder="Select source"
                    loadingPlaceholder="Loading options…"
                    disabled={dropdownLoading || isReadOnly}
                  />

                  <FormField id="ip-admission-date" label="Admission date" className="sm:col-span-1">
                    <div className="relative">
                      <Input
                        id="ip-admission-date"
                        readOnly
                        value={formData.admissionDate}
                        placeholder="Select date and time"
                        autoComplete="off"
                        onClick={() => !isReadOnly && openDatePicker('admission')}
                        onKeyDown={(e) => {
                          if (!isReadOnly && (e.key === 'Enter' || e.key === ' ')) openDatePicker('admission');
                        }}
                        className={cn("h-10 bg-background pr-10", !isReadOnly && "cursor-pointer")}
                      />
                      {!isReadOnly && (
                        <button
                          type="button"
                          tabIndex={-1}
                          className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                          onClick={() => openDatePicker('admission')}
                          aria-label="Open admission date and time picker"
                        >
                          <CalendarIcon className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </FormField>

                  <WorkflowSelect
                    id="ip-ward"
                    label="Ward type"
                    required
                    value={formData.wardType}
                    onValueChange={(v) => {
                      setFormData((prev) => ({
                        ...prev,
                        wardType: v,
                        bedNumber: wardUsesBedNumber(v) ? prev.bedNumber : '',
                        roomNumber: wardUsesRoomNumber(v) ? prev.roomNumber : '',
                      }));
                    }}
                    options={dropdowns.wardTypes}
                    placeholder="Select ward type"
                    loadingPlaceholder="Loading options…"
                    disabled={dropdownLoading || isReadOnly}
                  />

                  {showBedNo ? (
                    <FormField id="ip-bed-no" label="Bed no." required>
                      <Input
                        id="ip-bed-no"
                        value={formData.bedNumber}
                        onChange={(e) => handleInputChange('bedNumber', e.target.value)}
                        placeholder="e.g. 12A"
                        className={cn("h-10 bg-background", isReadOnly && "cursor-not-allowed bg-muted/30")}
                        autoComplete="off"
                        readOnly={isReadOnly}
                      />
                    </FormField>
                  ) : null}

                  {showRoomNo ? (
                    <FormField id="ip-room-no" label="Room no." required>
                      <Input
                        id="ip-room-no"
                        value={formData.roomNumber}
                        onChange={(e) => handleInputChange('roomNumber', e.target.value)}
                        placeholder="e.g. 301"
                        className={cn("h-10 bg-background", isReadOnly && "cursor-not-allowed bg-muted/30")}
                        autoComplete="off"
                        readOnly={isReadOnly}
                      />
                    </FormField>
                  ) : null}

                  <FormField id="ip-ventilator" label="Ventilator">
                    <Select
                      value={formData.ventilator || undefined}
                      onValueChange={(v) => handleInputChange('ventilator', v)}
                      disabled={isReadOnly}
                    >
                      <SelectTrigger id="ip-ventilator" className={cn(triggerClass, isReadOnly && 'cursor-not-allowed opacity-70')}>
                        <SelectValue placeholder="Yes or no" />
                      </SelectTrigger>
                      <SelectContent className="bg-popover">
                        {VENTILATOR_OPTIONS.map((opt) => (
                          <SelectItem key={opt} value={opt}>
                            {opt}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </FormField>

                  <WorkflowSelect
                    id="ip-health"
                    label="Health status"
                    value={formData.healthStatus}
                    onValueChange={(v) => handleInputChange('healthStatus', v)}
                    options={dropdowns.healthStatus}
                    placeholder="Select health status"
                    loadingPlaceholder="Loading options…"
                    disabled={dropdownLoading || isReadOnly}
                  />

                  <WorkflowSelect
                    id="ip-discharged"
                    label="Discharged to"
                    value={formData.dischargedTo}
                    onValueChange={(v) => {
                      setFormData((prev) => ({
                        ...prev,
                        dischargedTo: v,
                        dischargeDate: v.trim()
                          ? prev.dischargeDate.trim() || defaultAdmissionDateTime()
                          : '',
                      }));
                    }}
                    options={dropdowns.dischargedTo}
                    placeholder="If applicable"
                    loadingPlaceholder="Loading options…"
                    disabled={dropdownLoading || isReadOnly}
                  />

                  {showDischargeDate ? (
                    <FormField id="ip-discharge-date" label="Discharge date" className="sm:col-span-1">
                      <div className="relative">
                        <Input
                          id="ip-discharge-date"
                          readOnly
                          value={formData.dischargeDate}
                          placeholder="Select date and time"
                          autoComplete="off"
                          onClick={() => !isReadOnly && openDatePicker('discharge')}
                          onKeyDown={(e) => {
                            if (!isReadOnly && (e.key === 'Enter' || e.key === ' ')) openDatePicker('discharge');
                          }}
                          className={cn("h-10 bg-background pr-10", !isReadOnly && "cursor-pointer")}
                        />
                        {!isReadOnly && (
                          <button
                            type="button"
                            tabIndex={-1}
                            className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                            onClick={() => openDatePicker('discharge')}
                            aria-label="Open discharge date and time picker"
                          >
                            <CalendarIcon className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </FormField>
                  ) : null}

                  <FormField id="ip-reason" label="Reason for admission" required className="sm:col-span-2">
                    <Textarea
                      id="ip-reason"
                      value={formData.reason}
                      onChange={(e) => handleInputChange('reason', e.target.value)}
                      placeholder="Clinical indication, presenting complaint, or referral notes…"
                      className={cn("min-h-[108px] resize-y bg-background text-sm leading-relaxed", isReadOnly && "cursor-not-allowed bg-muted/30")}
                      readOnly={isReadOnly}
                    />
                  </FormField>
                </div>
              </SectionCard>
            </TabsContent>

            <TabsContent value="diagnosis" className="m-0 mt-0 outline-none focus-visible:outline-none">
              <div className="space-y-5">
                <SectionCard title="Vitals" description="Current measurements at admission.">
                  <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                    <FormField id="ip-hr" label="Heart rate">
                      <Input
                        id="ip-hr"
                        value={formData.heartRate}
                        onChange={(e) => handleInputChange('heartRate', e.target.value)}
                        placeholder="bpm"
                        className={cn("h-10 bg-background", isReadOnly && "cursor-not-allowed bg-muted/30")}
                        readOnly={isReadOnly}
                      />
                    </FormField>
                    <FormField id="ip-bps" label="BP systolic">
                      <Input
                        id="ip-bps"
                        value={formData.bpSystolic}
                        onChange={(e) => handleInputChange('bpSystolic', e.target.value)}
                        placeholder="mmHg"
                        className={cn("h-10 bg-background", isReadOnly && "cursor-not-allowed bg-muted/30")}
                        readOnly={isReadOnly}
                      />
                    </FormField>
                    <FormField id="ip-bpd" label="BP diastolic">
                      <Input
                        id="ip-bpd"
                        value={formData.bpDiastolic}
                        onChange={(e) => handleInputChange('bpDiastolic', e.target.value)}
                        placeholder="mmHg"
                        className={cn("h-10 bg-background", isReadOnly && "cursor-not-allowed bg-muted/30")}
                        readOnly={isReadOnly}
                      />
                    </FormField>
                    <FormField id="ip-rr" label="Respiratory rate">
                      <Input
                        id="ip-rr"
                        value={formData.respRate}
                        onChange={(e) => handleInputChange('respRate', e.target.value)}
                        placeholder="/min"
                        className={cn("h-10 bg-background", isReadOnly && "cursor-not-allowed bg-muted/30")}
                        readOnly={isReadOnly}
                      />
                    </FormField>
                    <FormField id="ip-spo2" label="SpO₂">
                      <Input
                        id="ip-spo2"
                        value={formData.spo2}
                        onChange={(e) => handleInputChange('spo2', e.target.value)}
                        placeholder="%"
                        className={cn("h-10 bg-background", isReadOnly && "cursor-not-allowed bg-muted/30")}
                        readOnly={isReadOnly}
                      />
                    </FormField>
                    <FormField id="ip-temp" label="Temperature">
                      <Input
                        id="ip-temp"
                        value={formData.temperature}
                        onChange={(e) => handleInputChange('temperature', e.target.value)}
                        placeholder="°C"
                        className={cn("h-10 bg-background", isReadOnly && "cursor-not-allowed bg-muted/30")}
                        readOnly={isReadOnly}
                      />
                    </FormField>
                    <FormField id="ip-gcs" label="GCS">
                      <Input
                        id="ip-gcs"
                        value={formData.gcs}
                        onChange={(e) => handleInputChange('gcs', e.target.value)}
                        className={cn("h-10 bg-background", isReadOnly && "cursor-not-allowed bg-muted/30")}
                        readOnly={isReadOnly}
                      />
                    </FormField>
                    <FormField id="ip-bg" label="Blood glucose">
                      <Input
                        id="ip-bg"
                        value={formData.bloodGlucose}
                        onChange={(e) => handleInputChange('bloodGlucose', e.target.value)}
                        placeholder="mg/dL"
                        className={cn("h-10 bg-background", isReadOnly && "cursor-not-allowed bg-muted/30")}
                        readOnly={isReadOnly}
                      />
                    </FormField>
                    <FormField id="ip-pain" label="Pain level">
                      <Input
                        id="ip-pain"
                        value={formData.painLevel}
                        onChange={(e) => handleInputChange('painLevel', e.target.value)}
                        placeholder="0–10"
                        className={cn("h-10 bg-background", isReadOnly && "cursor-not-allowed bg-muted/30")}
                        readOnly={isReadOnly}
                      />
                    </FormField>
                  </div>
                  <div className="mt-5 border-t border-border/80 pt-5">
                    <FormField id="ip-consciousness" label="Consciousness level">
                      <Input
                        id="ip-consciousness"
                        value={formData.consciousnessLevel}
                        onChange={(e) => handleInputChange('consciousnessLevel', e.target.value)}
                        className={cn("h-10 max-w-md bg-background", isReadOnly && "cursor-not-allowed bg-muted/30")}
                        readOnly={isReadOnly}
                      />
                    </FormField>
                  </div>
                </SectionCard>

                <SectionCard title="Clinical assessment" description="Diagnosis and safety-relevant history.">
                  <div className="space-y-5">
                    <FormField id="ip-allergies" label="Allergies">
                      <Textarea
                        id="ip-allergies"
                        value={formData.allergies}
                        onChange={(e) => handleInputChange('allergies', e.target.value)}
                        placeholder="Drug or other allergies; NKDA if none"
                        className={cn("min-h-[88px] resize-y bg-background text-sm leading-relaxed", isReadOnly && "cursor-not-allowed bg-muted/30")}
                        readOnly={isReadOnly}
                      />
                    </FormField>
                    <FormField id="ip-primary" label="Primary diagnosis">
                      <Textarea
                        id="ip-primary"
                        value={formData.primaryDiagnosis}
                        onChange={(e) => handleInputChange('primaryDiagnosis', e.target.value)}
                        className={cn("min-h-[88px] resize-y bg-background text-sm leading-relaxed", isReadOnly && "cursor-not-allowed bg-muted/30")}
                        readOnly={isReadOnly}
                      />
                    </FormField>
                    <FormField id="ip-comorbid" label="Comorbidities">
                      <Textarea
                        id="ip-comorbid"
                        value={formData.comorbidities}
                        onChange={(e) => handleInputChange('comorbidities', e.target.value)}
                        placeholder="Relevant chronic conditions"
                        className={cn("min-h-[80px] resize-y bg-background text-sm leading-relaxed", isReadOnly && "cursor-not-allowed bg-muted/30")}
                        readOnly={isReadOnly}
                      />
                    </FormField>
                  </div>
                </SectionCard>
              </div>
            </TabsContent>
          </div>
        </Tabs>

        <DialogFooter className="shrink-0 gap-3 border-t border-border bg-muted/25 px-6 py-4 sm:justify-end">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={saveLoading}
            className="min-w-[96px] border-border bg-background hover:bg-muted/60"
          >
            {isReadOnly ? 'Close' : 'Cancel'}
          </Button>
          {!isReadOnly && (
            <Button
              type="button"
              className="min-w-[96px] bg-coral text-white hover:bg-coral/90"
              disabled={saveLoading || dropdownLoading || ipDetailsLoading}
              onClick={() => void handleSave()}
            >
              {saveLoading ? 'Saving…' : existingRowId ? 'Update' : 'Save'}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>

    <Dialog
      open={datePickerTarget !== null}
      onOpenChange={(next) => {
        if (!next) setDatePickerTarget(null);
      }}
    >
      <DialogContent className="max-w-xl sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {datePickerTarget === 'discharge'
              ? 'Select discharge date & time'
              : 'Select admission date & time'}
          </DialogTitle>
        </DialogHeader>
        <div className="mt-4 grid grid-cols-1 gap-6 md:grid-cols-[1fr,auto]">
          <div className="rounded-lg border p-3">
            <Calendar
              mode="single"
              selected={pickerDate}
              onSelect={setPickerDate}
              className="w-full"
            />
          </div>
          <div className="min-w-[280px] space-y-4">
            <p className="text-xs font-semibold text-muted-foreground">Select time</p>
            <div className="grid max-h-[min(320px,40vh)] grid-cols-3 gap-2 overflow-y-auto sm:grid-cols-4">
              {ADMISSION_TIME_SLOTS.map((time) => (
                <button
                  key={time}
                  type="button"
                  className={cn(
                    'h-10 rounded-lg border text-xs font-medium transition-colors',
                    pickerTime === time
                      ? 'border-coral bg-coral text-white'
                      : 'border-border bg-card hover:bg-muted',
                  )}
                  onClick={() => setPickerTime(time)}
                >
                  {time}
                </button>
              ))}
            </div>
          </div>
        </div>
        <DialogFooter className="mt-6">
          <Button variant="outline" size="sm" onClick={() => setDatePickerTarget(null)}>
            Cancel
          </Button>
          <Button
            size="sm"
            disabled={!pickerDate || !pickerTime}
            className="min-w-24 bg-coral text-white hover:bg-coral/90"
            onClick={confirmDatePicker}
          >
            Select
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    </>
  );
};

export default IPAdmissionDialog;
