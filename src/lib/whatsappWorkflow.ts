import { billDateToPayloadFormatDdMmYyyy } from '@/lib/pharmacySalesSummaryWorkflow';

export type WhatsAppAdvancedFilterValues = {
  status: string; // 'read' | 'undelivered' | 'failed' | 'sent' | ''
  dateFrom: string; // ISO yyyy-MM-dd
  dateTo: string; // ISO yyyy-MM-dd
};

export const emptyWhatsAppAdvancedFilterValues = (): WhatsAppAdvancedFilterValues => ({
  status: '',
  dateFrom: '',
  dateTo: '',
});

export const WHATSAPP_STATUS_OPTIONS: { label: string; value: string }[] = [
  { label: 'Read', value: 'read' },
  { label: 'Delivered', value: 'delivered' },
  { label: 'Undelivered', value: 'undelivered' },
  { label: 'Failed', value: 'failed' },
  { label: 'Sent', value: 'sent' },
];

export function countWhatsAppAdvancedFiltersApplied(
  filters: WhatsAppAdvancedFilterValues,
): number {
  let count = 0;
  if (filters.status.trim()) count++;
  if (filters.dateFrom.trim() || filters.dateTo.trim()) count++;
  return count;
}

/**
 * Converts any ISO or date string to strict DD-MM-YYYY format (e.g., '11-09-2026').
 */
export function formatDateToDdMmYyyy(dateStr: string): string {
  const t = String(dateStr ?? '').trim();
  if (!t) return '';

  // Match YYYY-MM-DD (e.g., 2026-09-11 or 2026-09-11T...)
  const isoMatch = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(t);
  if (isoMatch) {
    const y = isoMatch[1];
    const m = isoMatch[2].padStart(2, '0');
    const d = isoMatch[3].padStart(2, '0');
    return `${d}-${m}-${y}`;
  }

  // Match DD-MM-YYYY or DD/MM/YYYY or DD.MM.YYYY
  const dmyMatch = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/.exec(t);
  if (dmyMatch) {
    const d = dmyMatch[1].padStart(2, '0');
    const m = dmyMatch[2].padStart(2, '0');
    const y = dmyMatch[3];
    return `${d}-${m}-${y}`;
  }

  // Match DD-MM-YY or DD/MM/YY (2-digit year)
  const dmyShortMatch = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2})$/.exec(t);
  if (dmyShortMatch) {
    const d = dmyShortMatch[1].padStart(2, '0');
    const m = dmyShortMatch[2].padStart(2, '0');
    const yy = parseInt(dmyShortMatch[3], 10);
    const y = yy >= 70 ? `19${dmyShortMatch[3]}` : `20${dmyShortMatch[3]}`;
    return `${d}-${m}-${y}`;
  }

  return t;
}

export function attachWhatsAppAdvancedFilterPayload(
  body: Record<string, unknown>,
  filters: WhatsAppAdvancedFilterValues,
  options?: { setAction?: boolean },
): void {
  const status = filters.status.trim();
  const dateFrom = filters.dateFrom.trim();
  const dateTo = filters.dateTo.trim();

  const hasFilter = Boolean(status || dateFrom || dateTo);
  if (hasFilter && options?.setAction !== false) {
    body.action = 'advancesearch';
  }

  if (status) {
    body.Status = status;
    body.statuscol = 'MessageStatus';
  }

  if (dateFrom) {
    body.DateFrom = formatDateToDdMmYyyy(dateFrom);
    body.datefromcol = 'Date';
  }

  if (dateTo) {
    body.DateTo = formatDateToDdMmYyyy(dateTo);
    body.datetocol = 'Date';
  }
}

export type WhatsAppLogRecord = {
  id: string;
  rowID: string;
  LogID?: number;
  LeadID?: number;
  Name: string;
  PatientName: string;
  Email: string;
  PhoneNumber: string;
  Phone: string;
  Date: string;
  SentOn: string;
  Time: string;
  MessageType: string;
  Message: string;
  File: string;
  MessageStatus: string;
  Status: string;
  Source: string;
  Organisation_GDID?: string;
  SID?: string;
  raw: any;
};

export function normalizeWhatsAppLogRow(raw: any, index: number): WhatsAppLogRecord {
  const name = raw.Name || raw.PatientName || raw.name || raw.patientName || raw.PatientFullName || '-';
  const phone = raw.PhoneNumber || raw.Phone || raw.phone || raw.mobileNo || raw.MobileNumber || raw.mobileNumber || '-';
  const messageType = raw.MessageType || raw.messageType || raw.TemplateType || raw.type || '-';
  const message = raw.Message || raw.message || raw.TemplateMessage || raw.notes || '-';
  const date = raw.Date || raw.date || raw.SentOn || raw.sentOn || raw.CreatedDate || '';
  const time = raw.Time || raw.time || '';
  const status = raw.MessageStatus || raw.messageStatus || raw.Status || raw.status || 'Delivered';
  const source = raw.Source || raw.source || '';
  const rowId = String(raw.rowID || raw.id || raw.LogID || index);

  return {
    id: rowId,
    rowID: rowId,
    LogID: raw.LogID,
    LeadID: raw.LeadID,
    Name: name,
    PatientName: name,
    Email: raw.Email || raw.email || '',
    PhoneNumber: phone,
    Phone: phone,
    Date: date,
    SentOn: date,
    Time: time,
    MessageType: messageType,
    Message: message,
    File: raw.File || raw.file || '',
    MessageStatus: status,
    Status: status,
    Source: source,
    Organisation_GDID: raw.Organisation_GDID,
    SID: raw.SID,
    raw,
  };
}

/**
 * Robust parser for WhatsApp Message Log workflow responses.
 * Handles:
 * - `[{ AdvanceFilterCount: "33", data: "[{...}]", count: "33" }]` (advance filter response)
 * - `[{ data: "[{...}]" }]`
 * - `[{ rowID: "...", Name: "..." }, ...]` (direct getdetails list)
 * - `{ Out: { Data: "[{...}]" } }`
 * - Nested stringified JSON strings
 */
export function parseWhatsAppLogsResponse(data: any): { rows: WhatsAppLogRecord[]; totalCount?: number } {
  if (!data) return { rows: [], totalCount: 0 };

  let rawList: any[] = [];
  let totalCount: number | undefined = undefined;

  const extractCount = (obj: any): number | undefined => {
    if (!obj || typeof obj !== 'object') return undefined;
    const candidates = [
      obj.AdvanceFilterCount,
      obj.advanceFilterCount,
      obj.Count,
      obj.count,
      obj.TotalRecords,
      obj.totalRecords,
      obj.totalCount,
      obj.TotalCount,
      obj.TotalRowCount,
      obj.totalRowCount,
      obj.RowCount,
      obj.rowCount,
      obj.total_records,
      obj.total_count,
      obj.Total,
      obj.total,
    ];
    for (const c of candidates) {
      if (c != null && String(c).trim() !== '') {
        const parsedNum = parseInt(String(c), 10);
        if (Number.isFinite(parsedNum) && !isNaN(parsedNum)) {
          return parsedNum;
        }
      }
    }
    return undefined;
  };

  const checkCount = (obj: any) => {
    if (totalCount === undefined && obj && typeof obj === 'object') {
      const c = extractCount(obj);
      if (c !== undefined) {
        totalCount = c;
      }
    }
  };

  const tryJsonParse = (str: unknown): any => {
    if (typeof str !== 'string') return str;
    const trimmed = str.trim();
    if (!trimmed.startsWith('[') && !trimmed.startsWith('{')) return str;
    try {
      return JSON.parse(trimmed);
    } catch {
      return str;
    }
  };

  let current: any = data;
  if (typeof current === 'string') {
    current = tryJsonParse(current);
  }

  if (Array.isArray(current)) {
    if (current.length > 0 && current[0] && typeof current[0] === 'object') {
      const first = current[0];
      checkCount(first);
      checkCount(first.Out);

      if (first.data != null) {
        const inner = tryJsonParse(first.data);
        if (Array.isArray(inner)) {
          rawList = inner;
        } else if (inner && typeof inner === 'object') {
          checkCount(inner);
          rawList = [inner];
        }
      } else if (first.Out?.Data != null) {
        const inner = tryJsonParse(first.Out.Data);
        if (Array.isArray(inner)) {
          rawList = inner;
        } else if (inner && typeof inner === 'object') {
          checkCount(inner);
          rawList = [inner];
        }
      } else if (first.response != null) {
        const inner = tryJsonParse(first.response);
        if (Array.isArray(inner)) {
          rawList = inner;
        } else if (inner && typeof inner === 'object') {
          checkCount(inner);
          rawList = [inner];
        }
      } else {
        // Direct list of log objects
        rawList = current;
      }
    } else {
      rawList = current;
    }
  } else if (current && typeof current === 'object') {
    checkCount(current);
    checkCount(current.Out);

    if (current.data != null) {
      const inner = tryJsonParse(current.data);
      if (Array.isArray(inner)) rawList = inner;
      else if (inner && typeof inner === 'object') {
        checkCount(inner);
        rawList = [inner];
      }
    } else if (current.Out?.Data != null) {
      const inner = tryJsonParse(current.Out.Data);
      if (Array.isArray(inner)) rawList = inner;
      else if (inner && typeof inner === 'object') {
        checkCount(inner);
        rawList = [inner];
      }
    } else if (current.response != null) {
      const inner = tryJsonParse(current.response);
      if (Array.isArray(inner)) rawList = inner;
      else if (inner && typeof inner === 'object') {
        checkCount(inner);
        rawList = [inner];
      }
    }
  }

  const validObjects = rawList.filter(
    (item) => item != null && typeof item === 'object' && !Array.isArray(item) && Object.keys(item).length > 0,
  );

  const mappedRows = validObjects.map((row, idx) => normalizeWhatsAppLogRow(row, idx));

  return {
    rows: mappedRows,
    totalCount: totalCount !== undefined ? totalCount : undefined,
  };
}

/**
 * Estimates total count for pagination when backend does or doesn't provide explicit total.
 */
export function estimateTotal(
  pageLen: number,
  page: number,
  pageSize: number,
  explicit?: number,
): number {
  if (explicit != null) return Math.max(0, explicit);
  if (pageLen < pageSize) return (page - 1) * pageSize + pageLen;
  if (pageLen > 0) return page * pageSize + 1;
  return 0;
}


