import { postToWorkflow } from '@/lib/api';
import { APPOINTMENT_FETCH_WORKFLOW_ID } from '@/config';
import {
  billDateToPayloadFormatDdMmYyyy,
} from '@/lib/pharmacySalesSummaryWorkflow';
import { countInboxPatientNameFilterTokens } from '@/lib/inboxWorkflow';
import {
  attachPatientNameSearchPayload,
  parsePatientSearchQuery,
  stripPatientTitlePrefix,
} from '@/lib/patientDisplay';

export type AppointmentsAdvancedFilterValues = {
  patientName: string;
  patientId?: string;
  /** ISO `yyyy-MM-dd` from {@link BillDateRangePicker}, or empty */
  createdDateFrom: string;
  createdDateTo: string;
  /** Comma-separated type values (multi-select), empty = no type filter */
  appointmentType: string;
  /** Doctor name selected from the autocomplete dropdown */
  doctorName: string;
};

/** Which Appointments page tab the list fetch applies to (for workflow payloads). */
export type AppointmentsListTab = 'scheduled' | 'visited' | 'today';

export type AttachAppointmentsAdvancedFilterOptions = {
  /** Present when this request is tied to a tab so workflows can branch (e.g. visited filters). */
  listTab?: AppointmentsListTab;
};

export function emptyAppointmentsAdvancedFilterValues(): AppointmentsAdvancedFilterValues {
  return {
    patientName: '',
    patientId: '',
    createdDateFrom: '',
    createdDateTo: '',
    appointmentType: '',
    doctorName: '',
  };
}

const PATIENT_COL_ALIAS: Record<string, string> = {
  PatientFullName: 'patientcol',
  PatientID: 'patientidcol',
  AppointmentType: 'appointmenttypecol',
};

/** The actual DB column name sent as the value for each alias key. */
const PATIENT_COL_VALUE: Record<string, string> = {
  PatientFullName: 'PatientFullName',
  PatientID: 'Patient_GDID',
  AppointmentType: 'AppointmentType',
};

const CREATED_ON_FROM_KEY = 'CreatedOnFrom';
const CREATED_ON_TO_KEY = 'CreatedOnTo';
const OP_IP_SUFFIX_RE = /\s*\((?:OP|IP|op|ip)\s*:[^)]*\)/gi;

function setPatientStyleField(body: Record<string, unknown>, wfKey: keyof typeof PATIENT_COL_ALIAS, value: string): void {
  const v = String(value ?? '').trim();
  if (!v) return;
  body[wfKey] = v;
  body[PATIENT_COL_ALIAS[wfKey]] = PATIENT_COL_VALUE[wfKey] ?? wfKey;
}

function appendCreatedOnRange(body: Record<string, unknown>, fromIso: string, toIso: string): void {
  const fromD = billDateToPayloadFormatDdMmYyyy(fromIso.trim());
  const toD = billDateToPayloadFormatDdMmYyyy(toIso.trim());
  if (!fromD || !toD) return;
  body[CREATED_ON_FROM_KEY] = `${fromD} 00:00:00`;
  body[CREATED_ON_TO_KEY] = `${toD} 23:59:59`;
  body.createdonfromcol = 'ScheduledOn';
  body.createdontocol = 'ScheduledOn';
}

/**
 * Advanced filters for `getScheduledAppointments` / `getVisitedAppointments` on {@link APPOINTMENT_FETCH_WORKFLOW_ID}.
 */
export function attachAppointmentsAdvancedFilterPayload(
  body: Record<string, unknown>,
  filters: AppointmentsAdvancedFilterValues,
  options?: AttachAppointmentsAdvancedFilterOptions,
): void {
  const f = filters;
  const hasPatientBlock = f.patientName.trim() !== '' || Boolean(f.patientId?.trim());
  const hasDates = f.createdDateFrom.trim() !== '' && f.createdDateTo.trim() !== '';
  const hasType = f.appointmentType.trim() !== '';
  const hasDoctor = f.doctorName.trim() !== '';
  const has = hasPatientBlock || hasDates || hasType || hasDoctor;
  body.isFilterApplied = String(has);
  if (!has) return;

  if (f.patientName.trim()) {
    const rawPatient = f.patientName.trim();

    // 1. Pass fallback searchParams if not already provided
    if (!body.searchParams || String(body.searchParams).trim() === '') {
      body.searchParams = rawPatient;
    }

    // 2. Structured split fields (patientTitle, patientName, patientSurname)
    attachPatientNameSearchPayload(body, rawPatient);

    // 3. Set aliases and column fields to match any backend SQL filtering pattern
    // Only pass PatientFullName (PatientName is completely removed and replaced with PatientFullName)
    delete body.PatientName;
    delete body.patientnamecol;
    body.PatientFullName = rawPatient;
    body.patientcol = 'PatientFullName';
    body.patientfullnamecol = 'PatientFullName';

    const { title, patientName: pFirst, patientSurname: pLast } = parsePatientSearchQuery(rawPatient);
    if (title) {
      body.Title = title;
      body.titlecol = 'Title';
    }
    if (pFirst) {
      body.FirstName = pFirst;
      body.firstnamecol = 'FirstName';
      body.Firstname = pFirst;
    }
    if (pLast) {
      body.Surname = pLast;
      body.surnamecol = 'Surname';
      body.PatientSurname = pLast;
    }
  }
  if (f.patientId?.trim()) setPatientStyleField(body, 'PatientID', f.patientId);
  if (f.appointmentType.trim()) setPatientStyleField(body, 'AppointmentType', f.appointmentType);
  if (hasDoctor) {
    body.DoctorName = f.doctorName.trim();
    body.doctoridcol = 'RefferedTo_NetworkName';
    body.doctorcol = 'RefferedTo_NetworkName';
  }
  if (hasDates) appendCreatedOnRange(body, f.createdDateFrom, f.createdDateTo);

  /** Lets workflows distinguish advanced-filter requests from Visited vs Scheduled lists. */
  if (options?.listTab) {
    body.filterSourceTab = options.listTab;
  }
}

export function countAppointmentsAdvancedFiltersApplied(f: AppointmentsAdvancedFilterValues): number {
  let n = countInboxPatientNameFilterTokens(f.patientName);
  n += countInboxPatientNameFilterTokens(f.appointmentType);
  if (f.doctorName.trim()) n += 1;
  if (f.createdDateFrom.trim() && f.createdDateTo.trim()) n += 1;
  return n;
}

export type AppointmentPatientNameFetchResult = {
  names: Array<{ label: string; value: string }>;
  nameToIdMap?: Record<string, string>;
  error?: string;
};

function stripOpIpSuffix(value: string): string {
  return value.replace(OP_IP_SUFFIX_RE, '').trim();
}

function extractAppointmentPatientNameToIdMap(data: any): Record<string, string> {
  const map: Record<string, string> = {};
  if (!data) return map;

  const put = (name: string, id: string) => {
    const raw = String(name ?? '').trim();
    const cleaned = stripOpIpSuffix(raw);
    const patientId = String(id ?? '').trim();
    if (!patientId) return;
    if (cleaned) map[cleaned.toLowerCase()] = patientId;
    if (raw) map[raw.toLowerCase()] = patientId;
  };

  const rows = Array.isArray(data) ? data : [data];
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;

    const rawNames = row.PatientNames ?? row.patientNames;
    const rawIds = row.PatientID ?? row.patientID ?? row.Patient_ID ?? row.PatientIds ?? row.patientIds;

    if (typeof rawNames === 'string' && typeof rawIds === 'string' && !rawNames.trim().startsWith('[')) {
      const namesSplit = rawNames.split(',').map((s) => s.trim());
      const idsSplit = rawIds.split(',').map((s) => s.trim());
      const minLen = Math.min(namesSplit.length, idsSplit.length);
      for (let i = 0; i < minLen; i++) {
        put(namesSplit[i], idsSplit[i]);
      }
    }

    const items: any[] = [];
    if (typeof rawNames === 'string' && rawNames.trim().startsWith('[')) {
      try {
        const parsed = JSON.parse(rawNames.trim());
        if (Array.isArray(parsed)) items.push(...parsed);
      } catch {
        /* ignore */
      }
    } else if (Array.isArray(rawNames)) {
      items.push(...rawNames);
    }

    for (const item of items) {
      if (!item || typeof item !== 'object') continue;
      const id = String(item.PatientID ?? item.patientID ?? item.Patient_ID ?? item.id ?? '').trim();
      const name = String(item.PatientFullName || item.FullName || item.PatientName || item.Name || '').trim();
      put(name, id);
    }

    const rowId = String(row.PatientID ?? row.patientID ?? row.Patient_ID ?? '').trim();
    const rowName = String(row.PatientFullName || row.PatientName || row.Name || row.FullName || '').trim();
    if (rowName && rowId && typeof rawIds !== 'string') {
      put(rowName, rowId);
    }
  }

  return map;
}

/**
 * Extracts patient suggestion items displaying only the patient name (without OP/IP numbers).
 */
export function parseAppointmentPatientNames(data: any): Array<{ label: string; value: string }> {
  if (!data) return [];
  const rows = Array.isArray(data) ? data : [data];
  if (rows.length === 0) return [];

  const itemsToProcess: any[] = [];

  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;

    const rawNames = row.PatientNames ?? row.patientNames;
    if (rawNames != null) {
      if (typeof rawNames === 'string') {
        const s = rawNames.trim();
        if (s.startsWith('[') && s.endsWith(']')) {
          try {
            const parsed = JSON.parse(s);
            if (Array.isArray(parsed)) itemsToProcess.push(...parsed);
          } catch { /* ignore */ }
        } else {
          const splits = s.split(',').map((x) => x.trim()).filter(Boolean);
          for (const str of splits) {
            itemsToProcess.push({ PatientFullName: str });
          }
        }
      } else if (Array.isArray(rawNames)) {
        itemsToProcess.push(...rawNames);
      }
    }

    if (row.PatientFullName || row.PatientName || row.Name) {
      itemsToProcess.push(row);
    }
  }

  const options: Array<{ label: string; value: string }> = [];
  const seen = new Set<string>();

  for (const item of itemsToProcess) {
    if (!item || typeof item !== 'object') {
      let val = String(item ?? '').trim();
      val = stripOpIpSuffix(val);
      if (val && !seen.has(val.toLowerCase())) {
        seen.add(val.toLowerCase());
        options.push({ label: val, value: val });
      }
      continue;
    }

    const title = String(item.PatientTitle || item.Title || '').trim();
    const name = String(item.PatientName || item.FirstName || item.PatientFirstName || item.Name || '').trim();
    const surname = String(item.PatientSurname || item.Surname || item.PatientLastName || '').trim();
    let rawFull = String(item.PatientFullName || item.FullName || '').trim();
    rawFull = stripOpIpSuffix(rawFull);

    let displayName = rawFull;
    if (!displayName) {
      displayName = [title, name, surname].filter(Boolean).join(' ').trim();
    }
    displayName = stripOpIpSuffix(displayName);
    if (!displayName) continue;

    const key = displayName.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      options.push({ label: displayName, value: displayName });
    }
  }

  return options;
}

export const APPOINTMENT_ACTION_GET_PATIENT_NAMES = 'getPatientNames';
export const APPOINTMENT_ACTION_GET_PATIENT_NAMES_VISITED = 'getPatientNamesvisited';
export const APPOINTMENT_ACTION_GET_DOCTOR_NAMES = 'getDoctorNames';
export const APPOINTMENT_ACTION_GET_DOCTOR_NAMES_VISITED = 'getDoctorNamesvisited';

export type FetchAppointmentPatientNamesOptions = {
  action?: string;
  tab?: string;
};

export async function fetchAppointmentPatientNames(
  searchQuery: string,
  signal?: AbortSignal,
  optionsOrAction?: FetchAppointmentPatientNamesOptions | string,
): Promise<AppointmentPatientNameFetchResult> {
  const q = searchQuery.trim();
  if (!q) return { names: [], nameToIdMap: {} };

  let action = APPOINTMENT_ACTION_GET_PATIENT_NAMES;
  if (typeof optionsOrAction === 'string') {
    if (optionsOrAction === 'visited') {
      action = APPOINTMENT_ACTION_GET_PATIENT_NAMES_VISITED;
    } else {
      action = optionsOrAction;
    }
  } else if (optionsOrAction && typeof optionsOrAction === 'object') {
    if (optionsOrAction.action) {
      action = optionsOrAction.action;
    } else if (optionsOrAction.tab === 'visited') {
      action = APPOINTMENT_ACTION_GET_PATIENT_NAMES_VISITED;
    }
  }

  const queriesToTry = [q];
  const stripped = stripPatientTitlePrefix(q);
  if (stripped && stripped !== q) {
    queriesToTry.push(stripped);
  }

  let lastError: string | undefined;
  for (const query of queriesToTry) {
    const body: Record<string, unknown> = {
      action,
      searchParams: query,
      searchparam: query,
      searchParam: query,
    };

    const { data, error } = await postToWorkflow<Array<Record<string, unknown>>>(
      APPOINTMENT_FETCH_WORKFLOW_ID,
      body,
      signal,
    );

    if (error) {
      lastError = error;
      continue;
    }
    if (!data?.length) continue;

    const row = data[0] as Record<string, unknown> & { status?: string };
    if (row.status === '304') return { names: [], nameToIdMap: {}, error: 'Authentication required' };

    const suggestions = parseAppointmentPatientNames(data);
    if (suggestions.length > 0) {
      return { names: suggestions, nameToIdMap: extractAppointmentPatientNameToIdMap(data) };
    }
  }

  return { names: [], nameToIdMap: {}, error: lastError };
}

export type AppointmentDoctorNameFetchResult = {
  names: string[];
  error?: string;
};

/**
 * Parses doctor name suggestions from the workflow response.
 * Expects the response to contain a `DoctorNames` key with a comma-separated string or JSON array.
 */
export function parseAppointmentDoctorNames(data: any): string[] {
  if (!data) return [];
  const rows = Array.isArray(data) ? data : [data];
  const names: string[] = [];
  const seen = new Set<string>();

  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const rawNames = row.DoctorNames ?? row.doctorNames ?? row.doctornames;
    if (rawNames == null) continue;

    let items: string[] = [];
    if (typeof rawNames === 'string') {
      const s = rawNames.trim();
      if (s.startsWith('[') && s.endsWith(']')) {
        try {
          const parsed = JSON.parse(s);
          if (Array.isArray(parsed)) {
            items = parsed.map((x: any) => (typeof x === 'string' ? x : String(x?.DoctorName || x?.Name || x?.name || '')));
          }
        } catch { /* ignore */ }
      } else {
        items = s.split(',').map((x) => x.trim()).filter(Boolean);
      }
    } else if (Array.isArray(rawNames)) {
      items = rawNames.map((x: any) => (typeof x === 'string' ? x : String(x?.DoctorName || x?.Name || x?.name || '')));
    }

    for (const name of items) {
      const n = name.trim();
      if (n && !seen.has(n.toLowerCase())) {
        seen.add(n.toLowerCase());
        names.push(n);
      }
    }
  }

  return names;
}

/**
 * Fetches doctor name suggestions from the appointment workflow.
 * Uses `getDoctorNames` for scheduled tab and `getDoctorNamesvisited` for visited tab.
 */
export async function fetchAppointmentDoctorNames(
  searchQuery: string,
  signal?: AbortSignal,
  options?: { tab?: string },
): Promise<AppointmentDoctorNameFetchResult> {
  const q = searchQuery.trim();
  if (!q) return { names: [] };

  const action = options?.tab === 'visited'
    ? APPOINTMENT_ACTION_GET_DOCTOR_NAMES_VISITED
    : APPOINTMENT_ACTION_GET_DOCTOR_NAMES;

  const body: Record<string, unknown> = {
    action,
    searchParams: q,
    searchparam: q,
    searchParam: q,
  };

  const { data, error } = await postToWorkflow<Array<Record<string, unknown>>>(
    APPOINTMENT_FETCH_WORKFLOW_ID,
    body,
    signal,
  );

  if (error) {
    return { names: [], error };
  }
  if (!data?.length) return { names: [] };

  const row = data[0] as Record<string, unknown> & { status?: string };
  if (row.status === '304') return { names: [], error: 'Authentication required' };

  const suggestions = parseAppointmentDoctorNames(data);
  return { names: suggestions };
}
