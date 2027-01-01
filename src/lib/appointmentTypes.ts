/** Appointment types for scheduling forms and `AppointmentType` workflow fields. */
export const SCHEDULING_APPOINTMENT_TYPE_OPTIONS = [
  'Inpatient',
  'Outpatient',
  'Counter',
  'Laborder',
  'Virtualconsultation',
] as const;

export type SchedulingAppointmentType = (typeof SCHEDULING_APPOINTMENT_TYPE_OPTIONS)[number];

export function normalizeSchedulingAppointmentType(
  raw: string | null | undefined,
  fallback: SchedulingAppointmentType = 'Outpatient',
): string {
  const t = String(raw ?? '').trim();
  if (!t) return fallback;
  const compact = t.toLowerCase().replace(/[\s_-]+/g, '');
  const match = SCHEDULING_APPOINTMENT_TYPE_OPTIONS.find((o) => {
    const oCompact = o.toLowerCase().replace(/[\s_-]+/g, '');
    return o.toLowerCase() === t.toLowerCase() || oCompact === compact;
  });
  return match ?? t;
}
