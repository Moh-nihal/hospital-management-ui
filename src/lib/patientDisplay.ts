/**
 * Known patient / network title prefixes (lowercase, without trailing dot).
 * Used when splitting a free-text search query into name columns.
 */
const NAME_TITLE_PREFIXES = new Set([
  'mr', 'mrs', 'ms', 'miss', 'dr', 'prof', 'rev', 'sr', 'jr', 'master', 'mx',
  'shri', 'smt', 'kumari', 'baby',
]);

/**
 * Parses a free-text name query (e.g. "Mr John Smith") into three parts so
 * callers can send separate payload fields matching the DB columns
 * (Title / FirstName / Surname).
 *
 * Rules:
 *  - If the first word matches a known title prefix → it is the `title`
 *  - The next word → `patientName` (first name)
 *  - Everything after that → `patientSurname`
 *  - If no title is detected, words are split as firstName + surname only
 *
 * Examples:
 *   "Mr John Smith"  → { title: "Mr", patientName: "John", patientSurname: "Smith" }
 *   "john smith"     → { title: "",   patientName: "john", patientSurname: "smith" }
 *   "Riya"           → { title: "",   patientName: "Riya", patientSurname: "" }
 *   "Dr"             → { title: "Dr", patientName: "",     patientSurname: "" }
 */
export function parsePatientSearchQuery(raw: string): {
  title: string;
  patientName: string;
  patientSurname: string;
} {
  const words = raw.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) {
    return { title: '', patientName: '', patientSurname: '' };
  }

  let idx = 0;
  let title = '';

  const firstNorm = words[0]!.toLowerCase().replace(/\.$/, '');
  if (NAME_TITLE_PREFIXES.has(firstNorm)) {
    title = words[0]!;
    idx = 1;
  }

  const patientName = words[idx] ?? '';
  const patientSurname = words.slice(idx + 1).join(' ');

  return { title, patientName, patientSurname };
}

/**
 * Attaches parsed name search fields to a fetch payload object.
 * Only non-empty parts are added so the backend ignores absent fields.
 *
 * The caller passes the raw search string; this function splits and spreads
 * it into `patientName`, `patientSurname`, and optionally `patientTitle`.
 * The full raw value is also attached under `searchParamsKey` (defaults to
 * `"searchParams"`) so the backend can use it as a catch-all fallback.
 */
export function attachPatientNameSearchPayload(
  payload: Record<string, unknown>,
  rawQuery: string,
  searchParamsKey: string = 'searchParams',
): void {
  const trimmed = rawQuery.trim();
  if (!trimmed) return;

  // Full raw value — backend catch-all fallback
  payload[searchParamsKey] = trimmed;

  // Structured fields — backend can filter each DB column individually
  const { title, patientName, patientSurname } = parsePatientSearchQuery(trimmed);
  if (patientName) payload.patientName = patientName;
  if (patientSurname) payload.patientSurname = patientSurname;
  if (title) payload.patientTitle = title;
}

/**
 * Build the patient "name" core (no title) from API / list payload fields.
 * Prefers PatientFullName; otherwise joins given name with surname.
 */
export function buildPatientNameCoreFromApiItem(item: Record<string, unknown>): string {
  const str = (v: unknown) => (v != null && String(v).trim() ? String(v).trim() : '');
  const full = str(item.PatientFullName);
  if (full) return full;

  const surname = str(
    item.PatientSurname ?? item.Surname ?? item.PatientLastName ?? item.LastName
  );
  const given = str(
    item.PatientFirstName ?? item.FirstName ?? item.PatientName ?? item.Name ?? item.name
  );
  return [given || 'Unknown', surname].filter(Boolean).join(' ');
}

/**
 * Patient list / badge label: title + name, without duplicating when name already includes the title.
 */
export function formatPatientListName(p: { title?: string; name: string }): string {
  const title = (p.title || '').trim();
  const name = (p.name || '').trim();
  if (!name) return title || 'Unknown';
  if (!title) return name;
  const tLower = title.toLowerCase();
  const nLower = name.toLowerCase();
  if (nLower === tLower || nLower.startsWith(`${tLower} `)) return name;
  return `${title} ${name}`.trim();
}

/**
 * Strips common salutations / patient title prefixes (e.g. "Miss", "Mr", "Mrs", "Dr", "Prof", "Ms")
 * from a search query so backend searches on PatientName/PatientFirstName succeed even if title is included.
 */
export function stripPatientTitlePrefix(query: string): string {
  const trimmed = query.trim();
  return trimmed
    .replace(/^(mr|mrs|miss|ms|dr|prof|master|shri|smt|baby|b\/o|c\/o|mx)\.?\s+/i, '')
    .trim();
}

const KNOWN_PATIENT_TITLES = [
  'mr',
  'mrs',
  'miss',
  'ms',
  'dr',
  'prof',
  'master',
  'shri',
  'smt',
  'baby',
  'mx',
];

export function parsePatientNameComponents(fullName: string): {
  title: string;
  firstname: string;
  surname: string;
} {
  const trimmed = fullName.trim();
  if (!trimmed) {
    return { title: '', firstname: '', surname: '' };
  }

  const parts = trimmed.split(/\s+/);
  let title = '';
  let nameParts = parts;

  const firstLower = parts[0].replace(/\.$/, '').toLowerCase();
  if (KNOWN_PATIENT_TITLES.includes(firstLower)) {
    title = parts[0];
    nameParts = parts.slice(1);
  }

  if (nameParts.length === 0) {
    return { title, firstname: '', surname: '' };
  }

  const firstname = nameParts[0];
  const surname = nameParts.slice(1).join(' ');

  return { title, firstname, surname };
}

