/** Patient age fields from workflow / list APIs. */
export type PatientAgeParts = {
  ageType?: string | null;
  age?: number | string | null;
  month?: number | string | null;
  days?: number | string | null;
};

export type PatientAgeDisplayStyle = 'short' | 'long';

function toNonNegativeInt(value: unknown): number {
  if (value == null || value === '') return 0;
  const n = typeof value === 'number' ? value : parseInt(String(value).trim(), 10);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

function normalizeAgeType(raw: string | null | undefined): 'Year' | 'Month' | 'Days' {
  const t = String(raw ?? 'Year')
    .trim()
    .toLowerCase();
  if (t === 'month' || t === 'months' || t === 'm') return 'Month';
  if (t === 'days' || t === 'day' || t === 'd') return 'Days';
  return 'Year';
}

function unitLabel(unit: 'year' | 'month' | 'day', value: number, style: PatientAgeDisplayStyle): string {
  if (style === 'short') {
    if (unit === 'year') return `${value}Y`;
    if (unit === 'month') return `${value}M`;
    return `${value}D`;
  }
  const word = unit === 'year' ? 'year' : unit === 'month' ? 'month' : 'day';
  return `${value} ${word}${value === 1 ? '' : 's'}`;
}

function emptyAge(style: PatientAgeDisplayStyle): string {
  return style === 'long' ? '—' : '-';
}

/**
 * Formats patient age from `AgeType`, `Age`, `Month`, and `Days`.
 * - `AgeType` **Year** with `Month`/`Days` zero → years only.
 * - `AgeType` **Month** → `Age` (or `Month`) as months.
 * - `AgeType` **Days** → `Age` (or `Days`) as days.
 * - `AgeType` **Year** with non-zero `Month`/`Days` → composite (exact DOB breakdown).
 */
export function formatPatientAge(
  parts: PatientAgeParts,
  style: PatientAgeDisplayStyle = 'short',
): string {
  const ageType = normalizeAgeType(parts.ageType);
  const age = toNonNegativeInt(parts.age);
  const month = toNonNegativeInt(parts.month);
  const days = toNonNegativeInt(parts.days);

  if (ageType === 'Month') {
    const v = age > 0 ? age : month;
    return v > 0 ? unitLabel('month', v, style) : emptyAge(style);
  }

  if (ageType === 'Days') {
    const v = age > 0 ? age : days;
    return v > 0 ? unitLabel('day', v, style) : emptyAge(style);
  }

  // Years (default)
  if (age > 0 && month === 0 && days === 0) {
    return unitLabel('year', age, style);
  }

  const pieces: string[] = [];
  if (age > 0) pieces.push(unitLabel('year', age, style));
  if (month > 0) pieces.push(unitLabel('month', month, style));
  if (days > 0) pieces.push(unitLabel('day', days, style));
  return pieces.length > 0 ? pieces.join(' ') : emptyAge(style);
}

/** Read age fields from a workflow row / API item. */
export function formatPatientAgeFromRecord(
  record: Record<string, unknown>,
  style: PatientAgeDisplayStyle = 'short',
): string {
  return formatPatientAge(
    {
      ageType: (record.AgeType ?? record.ageType) as string | undefined,
      age: (record.Age ?? record.age) as number | string | undefined,
      month: (record.Month ?? record.month) as number | string | undefined,
      days: (record.Days ?? record.days) as number | string | undefined,
    },
    style,
  );
}
