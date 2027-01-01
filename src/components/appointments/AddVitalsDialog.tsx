import { useEffect, useRef, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { Appointment } from '@/types/appointment';
import { formatPatientListName } from '@/lib/patientDisplay';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import { postToWorkflow } from '@/lib/api';
import { APPOINTMENT_FETCH_WORKFLOW_ID } from '@/config';

const accentBorder = 'border-[#4f2d4a]';
const accentText = 'text-[#4f2d4a]';
const accentBg = 'bg-[#4f2d4a]';

const emptyVitals = {
  heartRate: '',
  temperature: '',
  bpSystolic: '',
  bpDiastolic: '',
  oxygenSaturation: '',
  respiratoryRate: '',
  painLevel: '',
  bloodGlucose: '',
  gcs: '',
};

export type VitalsFormValues = typeof emptyVitals;

type ExistingVitalKeys = {
  rowID?: string;
  vitalId?: string;
};

type ApiVitalRow = Record<string, unknown>;

function vitalsFieldToString(v: unknown): string {
  if (v === undefined || v === null) return '';
  if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  const s = String(v).trim();
  if (!s || /^[-–—]+$/.test(s)) return '';
  return s;
}

function mapApiRowToForm(row: ApiVitalRow): VitalsFormValues {
  return {
    heartRate: vitalsFieldToString(row.HeartRate),
    temperature: vitalsFieldToString(row.Temperature),
    bpSystolic: vitalsFieldToString(row.BPsystolic ?? row.BPSystolic),
    bpDiastolic: vitalsFieldToString(row.BPdiastolic ?? row.BPDiastolic),
    oxygenSaturation: vitalsFieldToString(row.SPO2 ?? row.SpO2),
    respiratoryRate: vitalsFieldToString(row.RespRate),
    painLevel: vitalsFieldToString(row.PainLevel),
    bloodGlucose: vitalsFieldToString(row.BloodGlucose),
    gcs: vitalsFieldToString(row.GCS),
  };
}

function extractKeysFromRow(row: ApiVitalRow): ExistingVitalKeys {
  const rowID = row.rowID != null ? String(row.rowID).trim() : '';
  const vitalRaw = row.Vital_ID ?? row.vital_id;
  const vitalId = vitalRaw != null ? String(vitalRaw).trim() : '';
  return {
    ...(rowID ? { rowID } : {}),
    ...(vitalId ? { vitalId } : {}),
  };
}

function parseVitalsRowsFromWorkflowData(data: unknown): ApiVitalRow[] {
  if (!data || !Array.isArray(data) || data.length === 0) return [];
  const first = data[0] as Record<string, unknown>;
  const raw = first.Vitals ?? first.vitals;
  if (typeof raw !== 'string' || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as ApiVitalRow[]) : [];
  } catch {
    return [];
  }
}

function formValueToPayloadString(s: string): string {
  const t = s.trim();
  if (t === '') return '';
  const n = Number(t);
  if (Number.isFinite(n)) return String(n);
  return t;
}

type AddVitalsDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  appointment: Appointment | null;
};

function Field({
  id,
  label,
  className,
  disabled,
  ...inputProps
}: React.ComponentProps<typeof Input> & { id: string; label: string; className?: string }) {
  return (
    <div className={cn('space-y-1.5', className)}>
      <Label htmlFor={id} className="text-sm font-medium text-foreground">
        {label}
      </Label>
      <Input id={id} className="rounded-md" disabled={disabled} {...inputProps} />
    </div>
  );
}

/** Fetch uses `fetchVitals`; persist uses `saveVitals` (same workflow). */
const VITALS_FETCH_ACTION = 'fetchVitals';
const VITALS_SAVE_ACTION = 'saveVitals';

const AddVitalsDialog = ({ open, onOpenChange, appointment }: AddVitalsDialogProps) => {
  const { toast } = useToast();
  const [vitals, setVitals] = useState(emptyVitals);
  const [fetchLoading, setFetchLoading] = useState(false);
  const [saveLoading, setSaveLoading] = useState(false);
  const [existingKeys, setExistingKeys] = useState<ExistingVitalKeys | null>(null);
  const openGenRef = useRef(0);

  useEffect(() => {
    if (!open || !appointment?.id?.trim()) {
      return;
    }

    const dealID = appointment.id.trim();
    const gen = ++openGenRef.current;
    const ac = new AbortController();

    setFetchLoading(true);
    setExistingKeys(null);
    setVitals(emptyVitals);

    void (async () => {
      const { data, error } = await postToWorkflow<unknown>(
        APPOINTMENT_FETCH_WORKFLOW_ID,
        {
          action: VITALS_FETCH_ACTION,
          dealID,
        },
        ac.signal,
      );

      if (gen !== openGenRef.current) return;

      setFetchLoading(false);

      if (error) {
        toast({
          title: 'Could not load vitals',
          description: typeof error === 'string' ? error : 'Please try again.',
          variant: 'destructive',
        });
        return;
      }

      const rows = parseVitalsRowsFromWorkflowData(data);
      const first = rows[0];
      if (first && typeof first === 'object') {
        setVitals(mapApiRowToForm(first));
        const keys = extractKeysFromRow(first);
        if (keys.rowID || keys.vitalId) {
          setExistingKeys(keys);
        }
      }
    })();

    return () => {
      ac.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- toast stable; avoid refetch loops
  }, [open, appointment?.id]);

  const update = (key: keyof typeof emptyVitals) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setVitals((prev) => ({ ...prev, [key]: e.target.value }));
  };

  const handleCancel = () => {
    onOpenChange(false);
  };

  const handleSave = async () => {
    if (!appointment?.id?.trim()) return;
    const dealID = appointment.id.trim();

    const mode: 'edited' | 'new' =
      existingKeys && (existingKeys.rowID || existingKeys.vitalId) ? 'edited' : 'new';

    const payload: Record<string, unknown> = {
      action: VITALS_SAVE_ACTION,
      dealID,
      mode,
      HeartRate: formValueToPayloadString(vitals.heartRate),
      Temperature: formValueToPayloadString(vitals.temperature),
      BPsystolic: formValueToPayloadString(vitals.bpSystolic),
      BPdiastolic: formValueToPayloadString(vitals.bpDiastolic),
      RespRate: formValueToPayloadString(vitals.respiratoryRate),
      SPO2: formValueToPayloadString(vitals.oxygenSaturation),
      GCS: formValueToPayloadString(vitals.gcs),
      PainLevel: formValueToPayloadString(vitals.painLevel),
      BloodGlucose: formValueToPayloadString(vitals.bloodGlucose),
    };

    const apptNum = Number(dealID);
    if (Number.isFinite(apptNum)) {
      payload.Appointment_ID = apptNum;
    }

    if (mode === 'edited') {
      if (existingKeys?.rowID) payload.rowID = existingKeys.rowID;
      if (existingKeys?.vitalId) payload.Vital_ID = existingKeys.vitalId;
    }

    setSaveLoading(true);
    try {
      const { error } = await postToWorkflow(APPOINTMENT_FETCH_WORKFLOW_ID, payload);
      if (error) {
        throw new Error(typeof error === 'string' ? error : 'Save failed');
      }
      toast({
        title: 'Vitals saved',
        description: 'Vital signs have been recorded.',
      });
      onOpenChange(false);
    } catch (e) {
      toast({
        title: 'Could not save vitals',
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

  const formDisabled = fetchLoading;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[560px] gap-0 overflow-hidden p-0 sm:max-w-[560px]">
        <DialogHeader className="border-b border-border px-6 py-4 pr-12 text-left">
          <DialogTitle className="text-lg font-semibold text-foreground">Add Vitals</DialogTitle>
          {patientLabel ? (
            <p className="text-sm font-normal text-muted-foreground">{patientLabel}</p>
          ) : null}
        </DialogHeader>

        <div className="relative max-h-[min(70vh,520px)] overflow-y-auto px-6 py-5">
          {fetchLoading ? (
            <div className="absolute inset-0 z-10 flex items-center justify-center bg-background/70">
              <div className="flex flex-col items-center gap-2">
                <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#4f2d4a] border-t-transparent" />
                <p className="text-sm text-muted-foreground">Loading vitals…</p>
              </div>
            </div>
          ) : null}
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <Field
              id="v-heart-rate"
              label="Heart Rate (BPM)"
              type="text"
              inputMode="decimal"
              value={vitals.heartRate}
              onChange={update('heartRate')}
              disabled={formDisabled}
            />
            <Field
              id="v-temperature"
              label="Temperature (°C)"
              type="text"
              inputMode="decimal"
              value={vitals.temperature}
              onChange={update('temperature')}
              disabled={formDisabled}
            />
            <Field
              id="v-bp-sys"
              label="Blood Pressure Systolic"
              type="text"
              inputMode="numeric"
              value={vitals.bpSystolic}
              onChange={update('bpSystolic')}
              disabled={formDisabled}
            />
            <Field
              id="v-bp-dia"
              label="Blood Pressure Diastolic"
              type="text"
              inputMode="numeric"
              value={vitals.bpDiastolic}
              onChange={update('bpDiastolic')}
              disabled={formDisabled}
            />
            <Field
              id="v-spo2"
              label="Oxygen Saturation (%)"
              type="text"
              inputMode="decimal"
              value={vitals.oxygenSaturation}
              onChange={update('oxygenSaturation')}
              disabled={formDisabled}
            />
            <Field
              id="v-rr"
              label="Respiratory Rate"
              type="text"
              inputMode="decimal"
              value={vitals.respiratoryRate}
              onChange={update('respiratoryRate')}
              disabled={formDisabled}
            />
            <Field
              id="v-pain"
              label="Pain Level (0-10)"
              type="text"
              inputMode="numeric"
              value={vitals.painLevel}
              onChange={update('painLevel')}
              disabled={formDisabled}
            />
            <Field
              id="v-glucose"
              label="Blood Glucose (mg/dL)"
              type="text"
              inputMode="numeric"
              value={vitals.bloodGlucose}
              onChange={update('bloodGlucose')}
              disabled={formDisabled}
            />
            <Field
              id="v-gcs"
              label="Glasgow Coma Scale (3-15)"
              type="text"
              inputMode="numeric"
              value={vitals.gcs}
              onChange={update('gcs')}
              className="sm:col-span-2"
              disabled={formDisabled}
            />
          </div>
        </div>

        <DialogFooter className="border-t border-border px-6 py-4 sm:justify-end">
          <Button
            type="button"
            variant="outline"
            className={cn('min-w-[96px] bg-background', accentBorder, accentText, 'hover:bg-muted')}
            onClick={handleCancel}
            disabled={saveLoading}
          >
            Cancel
          </Button>
          <Button
            type="button"
            className={cn('min-w-[96px] text-primary-foreground hover:opacity-90', accentBg)}
            onClick={() => void handleSave()}
            disabled={fetchLoading || saveLoading}
          >
            {saveLoading ? 'Saving…' : 'Save'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default AddVitalsDialog;
