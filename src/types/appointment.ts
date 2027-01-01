export interface Appointment {
  id: string;
  patient: {
    name: string;
    title: string;
    age: string;
    gender: string;
    /** HMS Portal internal id — used for scheduling payloads. */
    gdid: string;
    /** External / EMR id (e.g. Patient_ID), not GDID. */
    additionalPatientId?: string;
  };
  contact: {
    phone: string;
    email?: string;
  };
  appointment: {
    type: string;
    condition: string;
    number: string;
    date: string;
    time: string;
  };
  scheduledTo: string;
  isHighlighted?: boolean;
  /** Raw `IndentStatus` from API — View Indent when truthy (non-empty, not explicit false). */
  indentStatus?: string;
}

/** Whether to show View Indent for a row (API may send true, "true", or a non-empty status string). */
export function isIndentStatusTruthy(value: unknown): boolean {
  if (value === true) return true;
  if (value === false || value == null) return false;
  const s = String(value).trim();
  if (s === '') return false;
  const lower = s.toLowerCase();
  if (lower === 'false' || lower === 'no' || lower === '0' || lower === 'n/a') return false;
  return true;
}
