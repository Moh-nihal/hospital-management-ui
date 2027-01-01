/**
 * Payment Overview date/time display — consistent `DD-MM-YYYY HH:mm:ss` (24-hour).
 */

function parseDateLoose(raw: string): Date | null {
  const s = raw.trim();
  if (!s) return null;

  const ampm = s.match(
    /^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)$/i,
  );
  if (ampm) {
    const day = Number(ampm[1]);
    const month = Number(ampm[2]);
    let year = Number(ampm[3]);
    if (year < 100) year += 2000;
    let hour = Number(ampm[4]);
    const minute = Number(ampm[5]);
    const second = Number(ampm[6] ?? 0);
    const period = ampm[7].toUpperCase();
    if (period === 'PM' && hour !== 12) hour += 12;
    if (period === 'AM' && hour === 12) hour = 0;
    const d = new Date(year, month - 1, day, hour, minute, second);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  const direct = new Date(s);
  if (!Number.isNaN(direct.getTime())) return direct;

  const m = s.match(
    /^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/,
  );
  if (!m) return null;

  const day = Number(m[1]);
  const month = Number(m[2]);
  let year = Number(m[3]);
  if (year < 100) year += 2000;
  let hour = Number(m[4] ?? 0);
  const minute = Number(m[5] ?? 0);
  const second = Number(m[6] ?? 0);
  const d = new Date(year, month - 1, day, hour, minute, second);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * Some advance-paid rows use 12-hour clock in `CreatedOn` without AM/PM (`hh:mm:ss`).
 * Map 1–7 → PM, keep 8–11 as AM, 12 as noon, 13+ already 24-hour.
 */
function applyLegacy12HourWithoutAmPm(date: Date): Date {
  const hour = date.getHours();
  if (hour >= 13 || hour === 0 || hour === 12 || (hour >= 8 && hour <= 11)) {
    return date;
  }
  if (hour >= 1 && hour <= 7) {
    const adjusted = new Date(date);
    adjusted.setHours(hour + 12);
    return adjusted;
  }
  return date;
}

function formatDateParts(date: Date): string {
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const yyyy = date.getFullYear();
  const hh = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  const ss = String(date.getSeconds()).padStart(2, '0');
  return `${dd}-${mm}-${yyyy} ${hh}:${min}:${ss}`;
}

export type FormatPaymentDateTimeOptions = {
  /** Advance-paid API may send `hh:mm:ss` without AM/PM. */
  legacy12HourWithoutAmPm?: boolean;
  fallback?: string;
};

/** Format workflow timestamps for Payment Overview (24-hour). */
export function formatPaymentOverviewDateTime(
  raw: unknown,
  options: FormatPaymentDateTimeOptions = {},
): string {
  const { legacy12HourWithoutAmPm = false, fallback = '-' } = options;
  if (raw == null) return fallback;
  const s = String(raw).trim();
  if (!s) return fallback;

  const parsed = parseDateLoose(s);
  if (!parsed) return s;

  const normalized = legacy12HourWithoutAmPm ? applyLegacy12HourWithoutAmPm(parsed) : parsed;
  return formatDateParts(normalized);
}
