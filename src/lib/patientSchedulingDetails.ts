/** Read first non-empty string from workflow row (supports legacy + current key names). */
export function patientDetailString(row: Record<string, unknown>, ...keys: string[]): string {
  for (const key of keys) {
    const v = row[key];
    if (v != null && String(v).trim() !== '') return String(v).trim();
  }
  return '';
}

/** Map Yes / No / empty workflow flags to form Yes|No. */
export function patientDetailYesNo(row: Record<string, unknown>, ...keys: string[]): 'Yes' | 'No' {
  for (const key of keys) {
    const raw = String(row[key] ?? '').trim().toLowerCase();
    if (raw === 'yes' || raw === 'y' || raw === 'true') return 'Yes';
    if (raw === 'no' || raw === 'n' || raw === 'false') return 'No';
  }
  return 'No';
}

export function parsePatientGdidFromSchedulingRow(
  row: Record<string, unknown> | null | undefined,
): number | null {
  if (!row) return null;
  const raw = row.Patient_GDID ?? row.PatientGDID ?? row.patientgdid ?? row.GDID;
  if (raw == null || String(raw).trim() === '') return null;
  const n = typeof raw === 'number' ? raw : parseInt(String(raw).trim(), 10);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Infer exact-DOB radio from workflow row (`KnowExactDOB`, `YesNoHandler`, `AgeType`, `DOB`). */
export function parseKnowExactDobFromSchedulingRow(
  data: Record<string, unknown>,
): 'yes' | 'no' | null {
  for (const key of ['KnowExactDOB', 'KnowExactDob', 'DOBKnown', 'ExactDOBKnown', 'YesNoHandler']) {
    const raw = String(data[key] ?? '').trim().toLowerCase();
    if (raw === 'yes' || raw === 'y' || raw === 'true') return 'yes';
    if (raw === 'no' || raw === 'n' || raw === 'false') return 'no';
  }
  const ageType = patientDetailString(data, 'AgeType');
  if (ageType === 'Month' || ageType === 'Days') return 'no';
  const approx = patientDetailString(data, 'ApproximateAge');
  const dob = patientDetailString(data, 'DOB');
  if (approx && !dob) return 'no';
  if (dob) return 'yes';
  return null;
}

/** Display name parts for search results / headers. */
export function patientDisplayNameParts(row: Record<string, unknown>): {
  title: string;
  firstName: string;
  surname: string;
} {
  return {
    title: patientDetailString(row, 'Title'),
    firstName: patientDetailString(row, 'PatientName', 'Name'),
    surname: patientDetailString(row, 'PatientSurname', 'Surname'),
  };
}

const PATIENT_GDID_IN_SCRIPT =
  /(?:Patient[_\s]?GDID|patientgdid|PatientGDID)['"\s:=\]]*['"]?\s*[,:=]\s*['"]?(\d+)/i;

/** Some workflows return new patient id only inside `jsCodes` strings. */
export function parsePatientGdidFromJsCodes(jsCodes: unknown): number | null {
  if (!Array.isArray(jsCodes)) return null;
  for (const item of jsCodes) {
    if (typeof item !== 'string' || !item.trim()) continue;
    const m = item.match(PATIENT_GDID_IN_SCRIPT);
    if (m?.[1]) {
      const n = parseInt(m[1], 10);
      if (Number.isFinite(n) && n > 0) return n;
    }
  }
  return null;
}

/** Phone variants to try with `getAllPatients` after create. */
export function buildSchedulingPhoneSearchQueries(
  phone: string,
  countryCode: string,
  initialPhone?: string,
): string[] {
  const out = new Set<string>();
  const national = phone.replace(/\D/g, '');
  const cc = countryCode.replace(/\D/g, '');
  if (national) out.add(national);
  if (cc && national) {
    out.add(`${cc}${national}`);
    out.add(`+${cc}${national}`);
  }
  const init = (initialPhone ?? '').trim();
  if (init) {
    out.add(init);
    const initDigits = init.replace(/\D/g, '');
    if (initDigits) out.add(initDigits);
  }
  return [...out];
}

export function parsePatientsFromGetAllPatientsResponse(data: unknown): Array<Record<string, unknown>> {
  if (!Array.isArray(data) || data.length === 0) return [];
  const rawStr = (data[0] as Record<string, unknown>)?.Patient;
  if (!rawStr || typeof rawStr !== 'string') return [];
  try {
    const parsed = JSON.parse(rawStr) as unknown;
    if (Array.isArray(parsed)) {
      return parsed.filter(
        (item) => item && typeof item === 'object' && !Array.isArray(item)
      ) as Array<Record<string, unknown>>;
    }
    return [];
  } catch {
    return [];
  }
}

/** Best match from `getAllPatients` JSON (name match, else newest/first row). */
export function pickPatientFromSearchList(
  patients: Array<Record<string, unknown>>,
  firstName: string,
  surname: string,
): { patientGdid: number | null; rowId: string } {
  if (patients.length === 0) return { patientGdid: null, rowId: '' };

  const fn = firstName.trim().toLowerCase();
  const sn = surname.trim().toLowerCase();
  const match =
    patients.find((p) => {
      return (
        patientDetailString(p, 'PatientName', 'Name').toLowerCase() === fn &&
        patientDetailString(p, 'PatientSurname', 'Surname').toLowerCase() === sn
      );
    }) ?? patients[0];

  const gdid = parsePatientGdidFromSchedulingRow(match);
  const rid = match.rowID ?? match.RowID ?? match.rowId;
  return {
    patientGdid: gdid,
    rowId: rid != null ? String(rid).trim() : '',
  };
}

/** Walk save-workflow JSON for `Patient_GDID` / `rowID` (incl. `jsCodes`). */
export function extractSavedPatientFromWorkflowResponse(data: unknown): {
  patientGdid: number | null;
  rowId: string;
} {
  const result = { patientGdid: null as number | null, rowId: '' };

  if (Array.isArray(data) && data.length > 0) {
    const row0 = data[0] as Record<string, unknown>;
    const fromJs = parsePatientGdidFromJsCodes(row0.jsCodes);
    if (fromJs) result.patientGdid = fromJs;
  }

  const applyFromObject = (o: Record<string, unknown>) => {
    if (result.patientGdid == null) {
      const gdid = parsePatientGdidFromSchedulingRow(o);
      if (gdid != null) result.patientGdid = gdid;
    }
    if (!result.rowId) {
      const rid = o.rowID ?? o.RowID ?? o.rowId;
      if (rid != null && String(rid).trim()) result.rowId = String(rid).trim();
    }
  };

  const walk = (node: unknown): void => {
    if (node == null) return;
    if (typeof node === 'string') {
      const t = node.trim();
      if (t.startsWith('{') || t.startsWith('[')) {
        try {
          walk(JSON.parse(t));
        } catch {
          /* ignore */
        }
      }
      return;
    }
    if (Array.isArray(node)) {
      node.forEach(walk);
      return;
    }
    if (typeof node === 'object') {
      applyFromObject(node as Record<string, unknown>);
      Object.values(node as Record<string, unknown>).forEach(walk);
    }
  };

  walk(data);
  return result;
}
