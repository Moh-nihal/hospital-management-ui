import { postToWorkflow } from '@/lib/api';
import { parseCommaSeparatedWorkflowNames } from '@/lib/pharmacySalesSummaryWorkflow';

export const INBOX_WORKFLOW_ID = 'wf-inbox';

/** Advanced filter form values (inbox + patients list share the same workflow column contract). */
export type PatientAdvancedFilterValues = {
  /** Comma-separated patient display names */
  patientName: string;
  /** Patient / GDID */
  patientId: string;
  phone: string;
  email: string;
  /** Comma-separated or selected doctor display names (for display only) */
  doctorName?: string;
  /** Comma-separated Network_GDID(s) selected for the doctor filter */
  doctorGdid?: string;
  /** Referral / appointment date (e.g. DD-MM-YYYY) */
  refferedOn?: string;
  /** Status filter – 'Awaiting confirmation' | 'Reschedule requested' | '' */
  status?: string;
};

export function emptyPatientAdvancedFilterValues(): PatientAdvancedFilterValues {
  return { patientName: '', patientId: '', phone: '', email: '', doctorName: '', doctorGdid: '', refferedOn: '', status: '' };
}

/**
 * Workflow keys match list/API field names (`Patient_GDID`, `ContactPhoneNumber`, `ContactEmailID`).
 * Each set field is paired with a `*col` alias (same pattern as pharmacy sales).
 */
const PATIENT_ADVANCED_COL_ALIAS: Record<string, string> = {
  PatientName: 'patientcol',
  Patient_GDID: 'patientgdidcol',
  ContactPhoneNumber: 'contactphonenumbercol',
  ContactEmailID: 'contactemailidcol',
  DoctorName: 'doctornamecol',
  RefferedOn: 'refferedoncol',
};

const PATIENT_ADVANCED_COL_VALUE: Record<string, string> = {
  PatientName: 'PatientName',
  DoctorName: 'RefferedTo_NetworkGDID',
  RefferedOn: 'RefferedOn',
};

function setPatientAdvancedFilterPair(
  body: Record<string, unknown>,
  columnKey: keyof typeof PATIENT_ADVANCED_COL_ALIAS,
  rawValue: string,
): void {
  const v = String(rawValue ?? '').trim();
  if (!v) return;
  body[columnKey] = v;
  body[PATIENT_ADVANCED_COL_ALIAS[columnKey]] = PATIENT_ADVANCED_COL_VALUE[columnKey] ?? columnKey;
}

/**
 * Sets `isFilterApplied` and any non-empty advanced fields for inbox / patient-list workflows.
 */
export function attachInboxPatientFiltersPayload(
  body: Record<string, unknown>,
  filters: PatientAdvancedFilterValues,
  dateStr?: string,
): void {
  const f = filters;
  const doc = f.doctorName?.trim() ?? '';
  const gdid = f.doctorGdid?.trim() ?? '';
  const hasDoc = gdid !== '' || doc !== '';
  const date = (dateStr ?? f.refferedOn)?.trim() ?? '';
  const statusVal = f.status?.trim() ?? '';
  const has =
    f.patientName.trim() !== '' ||
    f.patientId.trim() !== '' ||
    f.phone.trim() !== '' ||
    f.email.trim() !== '' ||
    hasDoc ||
    date !== '' ||
    statusVal !== '';
  body.isFilterApplied = String(has);
  if (!has) return;
  if (f.patientName.trim()) {
    setPatientAdvancedFilterPair(body, 'PatientName', f.patientName);
  }
  if (f.patientId.trim()) {
    setPatientAdvancedFilterPair(body, 'Patient_GDID', f.patientId);
  }
  if (f.phone.trim()) {
    setPatientAdvancedFilterPair(body, 'ContactPhoneNumber', f.phone);
  }
  if (f.email.trim()) {
    setPatientAdvancedFilterPair(body, 'ContactEmailID', f.email);
  }
  if (hasDoc) {
    // When doctorGdid is available, use the GDID as the filter value (e.g. "2124")
    const filterValue = gdid || doc;
    setPatientAdvancedFilterPair(body, 'DoctorName', filterValue);
    body.DoctorName = filterValue;
  }
  if (date) {
    body.RefferedOnFrom = date;
    body.RefferedOnTo = date;
    body.refferedoncol = 'RefferedOn';
    body.ConfirmationScheduledOnFrom = date;
    body.ConfirmationScheduledOnTo = date;
    body.confirmschedulecol = 'ConfirmationScheduledOn';
  }
  if (statusVal) {
    // Map display label → workflow Status value
    const mappedStatus = statusVal === 'Awaiting confirmation' ? 'True' : statusVal;
    body.Status = mappedStatus;
    body.statuscol = 'ConfirmationStatus';
  }
}

/** @deprecated Prefer {@link attachInboxPatientFiltersPayload} with full filters. */
export function attachInboxPatientNameFilterPayload(
  body: Record<string, unknown>,
  patientNameCommaJoined: string,
): void {
  attachInboxPatientFiltersPayload(body, {
    ...emptyPatientAdvancedFilterValues(),
    patientName: patientNameCommaJoined,
  });
}

export function countInboxPatientNameFilterTokens(patientNameCommaJoined: string): number {
  return patientNameCommaJoined
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean).length;
}

export function countPatientAdvancedFiltersApplied(f: PatientAdvancedFilterValues): number {
  let n = countInboxPatientNameFilterTokens(f.patientName);
  if (f.patientId.trim()) n += 1;
  if (f.phone.trim()) n += 1;
  if (f.email.trim()) n += 1;
  if (f.doctorGdid?.trim()) {
    n += countInboxPatientNameFilterTokens(f.doctorGdid);
  } else if (f.doctorName?.trim()) {
    n += countInboxPatientNameFilterTokens(f.doctorName);
  }
  if (f.status?.trim()) n += 1;
  return n;
}

export async function fetchInboxPatientNames(
  searchQuery: string,
  signal?: AbortSignal,
): Promise<{ names: string[]; error?: string }> {
  const q = searchQuery.trim();
  if (!q) {
    return { names: [] };
  }

  const body: Record<string, unknown> = {
    action: 'getPatientNames',
    searchParams: q,
  };

  const { data, error } = await postToWorkflow<Array<Record<string, unknown>>>(
    INBOX_WORKFLOW_ID,
    body,
    signal,
  );

  if (error) {
    return { names: [], error };
  }
  if (!data?.length) {
    return { names: [] };
  }

  const row = data[0] as Record<string, unknown> & { status?: string };
  if (row.status === '304') {
    return { names: [], error: 'Authentication required' };
  }

  const rawNames = row.PatientNames ?? row.patientNames;
  return { names: parseCommaSeparatedWorkflowNames(rawNames) };
}

export async function fetchInboxDoctorNames(
  searchQuery: string,
  signal?: AbortSignal,
): Promise<{ names: ({ label: string; value: string } | string)[]; error?: string }> {
  const q = searchQuery.trim().toLowerCase();

  // Use getNetworks action (with searchParams when searching)
  try {
    const payload: Record<string, unknown> = { action: 'getNetworks' };
    if (q) {
      payload.searchParams = q;
    }
    const { data, error } = await postToWorkflow<any[]>(
      INBOX_WORKFLOW_ID,
      payload,
      signal,
    );
    if (error) return { names: [], error };
    if (data && Array.isArray(data) && data.length > 0) {
      const rawStr = data[0]?.Networks;
      if (rawStr && typeof rawStr === 'string') {
        const parsed = JSON.parse(rawStr);
        if (Array.isArray(parsed)) {
          const results: { label: string; value: string }[] = [];
          const seenGdids = new Set<string>();
          for (const item of parsed) {
            const fullName = [item.Title, item.Name, item.Surname]
              .filter(Boolean)
              .map((s: string) => String(s).trim())
              .join(' ')
              .replace(/\s+/g, ' ')
              .trim();
            const gdid = String(item.Network_GDID ?? '');
            if (fullName && gdid && (!q || fullName.toLowerCase().includes(q))) {
              if (!seenGdids.has(gdid)) {
                seenGdids.add(gdid);
                results.push({ label: fullName, value: gdid });
              }
            }
          }
          return { names: results };
        }
      }
    }
  } catch (err: any) {
    return { names: [], error: err?.message || 'Failed to fetch doctor names' };
  }

  return { names: [] };
}
