import { postToWorkflow } from '@/lib/api';
import type { SalesBillRow } from '@/lib/salesReportMockData';
import { stripPatientTitlePrefix, parsePatientNameComponents } from '@/lib/patientDisplay';
import {
  applyPaymentWorkflowBillResponseToWindow,
  GENERATE_BILL_PREVIEW_LOADING_HTML,
} from '@/lib/paymentWorkflow';

export const PHARMACY_SALES_SUMMARY_WORKFLOW_ID = 'wf-salessummary';

/** Advanced filter form fields (Advanced Search dialog). */
export type PharmacySalesAdvancedFilters = {
  patientName: string;
  saleId: string;
  doctor: string;
  patientType: string;
  ipOpNumber: string;
  billNo: string;
  /** ISO `yyyy-MM-dd` or empty */
  billDateFrom: string;
  /** ISO `yyyy-MM-dd` or empty */
  billDateTo: string;
};

export const emptyPharmacySalesAdvancedFilters = (): PharmacySalesAdvancedFilters => ({
  patientName: '',
  saleId: '',
  doctor: '',
  patientType: '',
  ipOpNumber: '',
  billNo: '',
  billDateFrom: '',
  billDateTo: '',
});

/**
 * Server / DB column names for each advanced field (only non-empty applied values are added).
 * Bill date range `invoiceDateFrom` / `invoiceDateTo`: **DD-MM-YYYY** for `getInitialRecords`,
 * **MM/DD/YYYY** for `getSummary` (see {@link PharmacyBillDatePayloadStyle}).
 */
export const PHARMACY_ADVANCED_FILTER_COLUMN_KEYS: Record<
  Exclude<keyof PharmacySalesAdvancedFilters, 'billDateFrom' | 'billDateTo'>,
  string
> = {
  patientName: 'PatientName',
  saleId: 'Sale_ID',
  doctor: 'NetworkName',
  patientType: 'PatientType',
  ipOpNumber: 'IPNumber',
  billNo: 'InvoiceNumber',
};

/** Workflow keys for advanced bill / invoice date range (format depends on action). */
export const PHARMACY_BILL_DATE_FROM_WF_KEY = 'invoiceDateFrom';
export const PHARMACY_BILL_DATE_TO_WF_KEY = 'invoiceDateTo';

/** FormData key for the main table "Find" search (unchanged; no separate column name provided). */
export const PHARMACY_LIST_SEARCH_WF_KEY = 'searchParams';

/** UI ISO `yyyy-MM-dd` → `getInitialRecords` payload **DD-MM-YYYY**. */
export function billDateToPayloadFormatDdMmYyyy(isoYmd: string): string {
  const t = String(isoYmd ?? '').trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t);
  if (!m) {
    return t;
  }
  return `${m[3]}-${m[2]}-${m[1]}`;
}

/** UI ISO `yyyy-MM-dd` → `getSummary` payload **MM/DD/YYYY**. */
export function billDateToPayloadFormatMmDdYyyy(isoYmd: string): string {
  const t = String(isoYmd ?? '').trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t);
  if (!m) {
    return t;
  }
  return `${m[2]}/${m[3]}/${m[1]}`;
}

/** Which date string format to send for `invoiceDateFrom` / `invoiceDateTo`. */
export type PharmacyBillDatePayloadStyle = 'ddMmYyyy' | 'mmDdYyyy';

/**
 * For each **applied** filter, the server expects a **pair** of fields:
 * - the DB column key with the search value, e.g. `PatientName`: `demo`
 * - a short `*col` alias whose value is the column name string, e.g. `patientcol`: `PatientName`
 */
export const PHARMACY_FILTER_COL_ALIAS: Record<string, string> = {
  [PHARMACY_LIST_SEARCH_WF_KEY]: 'searchparamscol',
  [PHARMACY_ADVANCED_FILTER_COLUMN_KEYS.patientName]: 'patientcol',
  Title: 'titlecol',
  Firstname: 'firstnamecol',
  Surname: 'surnamecol',
  [PHARMACY_ADVANCED_FILTER_COLUMN_KEYS.saleId]: 'saleidcol',
  [PHARMACY_ADVANCED_FILTER_COLUMN_KEYS.doctor]: 'networknamecol',
  [PHARMACY_ADVANCED_FILTER_COLUMN_KEYS.patientType]: 'patienttypecol',
  [PHARMACY_ADVANCED_FILTER_COLUMN_KEYS.ipOpNumber]: 'ipnumbercol',
  [PHARMACY_ADVANCED_FILTER_COLUMN_KEYS.billNo]: 'invoicenumbercol',
  [PHARMACY_BILL_DATE_FROM_WF_KEY]: 'invoicedatefromcol',
  [PHARMACY_BILL_DATE_TO_WF_KEY]: 'invoicedatetocol',
} as const satisfies Record<string, string>;

function setFilterFieldWithColAlias(
  body: Record<string, unknown>,
  columnKey: string,
  value: string | number,
): void {
  body[columnKey] = value;
  const alias = PHARMACY_FILTER_COL_ALIAS[columnKey];
  if (alias) {
    // Date from/to both filter on the same `InvoiceDate` column on the server.
    const colName =
      columnKey === PHARMACY_BILL_DATE_FROM_WF_KEY || columnKey === PHARMACY_BILL_DATE_TO_WF_KEY
        ? 'InvoiceDate'
        : columnKey === PHARMACY_ADVANCED_FILTER_COLUMN_KEYS.patientName
          ? 'PatientFullName'
          : columnKey;
    body[alias] = colName;
  }
}

export type PharmacySalesSummaryMetrics = {
  subtotal: number;
  totalDiscount: number;
  totalTaxable: number;
  totalTax: number;
  totalBill: number;
  byCash: number;
  byCard: number;
  byUpi: number;
  byInsurance: number;
  byBankNeft: number;
  byAdjustedFromAdvance: number;
  bySplitPayment: number;
};

export const emptyPharmacySalesSummaryMetrics = (): PharmacySalesSummaryMetrics => ({
  subtotal: 0,
  totalDiscount: 0,
  totalTaxable: 0,
  totalTax: 0,
  totalBill: 0,
  byCash: 0,
  byCard: 0,
  byUpi: 0,
  byInsurance: 0,
  byBankNeft: 0,
  byAdjustedFromAdvance: 0,
  bySplitPayment: 0,
});

export function hasAnyPharmacySalesFilter(
  listSearch: string,
  advanced: PharmacySalesAdvancedFilters,
): boolean {
  if (listSearch.trim() !== '') return true;
  return Object.values(advanced).some((v) => String(v).trim() !== '');
}

/**
 * Number of **UI-level** applied filters for badges: table search + each advanced text field + **one** bill-date line
 * (from/to together count as a single “Bill Date” filter).
 */
export function countPharmacySalesAppliedFilters(
  listSearch: string,
  advanced: PharmacySalesAdvancedFilters,
): number {
  let n = 0;
  if (listSearch.trim() !== '') {
    n += 1;
  }
  const keys: (keyof typeof PHARMACY_ADVANCED_FILTER_COLUMN_KEYS)[] = [
    'patientName',
    'saleId',
    'doctor',
    'patientType',
    'ipOpNumber',
    'billNo',
  ];
  for (const k of keys) {
    if (String(advanced[k] ?? '').trim() !== '') {
      n += 1;
    }
  }
  const hasBillDateRange =
    (advanced.billDateFrom ?? '').trim() !== '' || (advanced.billDateTo ?? '').trim() !== '';
  if (hasBillDateRange) {
    n += 1;
  }
  return n;
}

/**
 * When a filter is active, sets only **applied** (non-empty) fields, using **workflow column names**
 * (see {@link PHARMACY_ADVANCED_FILTER_COLUMN_KEYS}).
 * Table list search is sent as {@link PHARMACY_LIST_SEARCH_WF_KEY} when non-empty.
 * Each set field is also paired with {@link PHARMACY_FILTER_COL_ALIAS} (e.g. `patientcol` = `PatientName`).
 */
export function appendPharmacySalesFiltersToBody(
  body: Record<string, unknown>,
  listSearch: string,
  advanced: PharmacySalesAdvancedFilters,
  billDateStyle: PharmacyBillDatePayloadStyle = 'ddMmYyyy',
): void {
  if (!hasAnyPharmacySalesFilter(listSearch, advanced)) {
    return;
  }

  const fmtBillDate =
    billDateStyle === 'mmDdYyyy' ? billDateToPayloadFormatMmDdYyyy : billDateToPayloadFormatDdMmYyyy;

  const q = listSearch.trim();
  if (q) {
    setFilterFieldWithColAlias(body, PHARMACY_LIST_SEARCH_WF_KEY, q);
  }
  (Object.keys(PHARMACY_ADVANCED_FILTER_COLUMN_KEYS) as (keyof typeof PHARMACY_ADVANCED_FILTER_COLUMN_KEYS)[]).forEach(
    (k) => {
      const v = String(advanced[k] ?? '').trim();
      if (v === '') {
        return;
      }
      const columnKey = PHARMACY_ADVANCED_FILTER_COLUMN_KEYS[k];
      setFilterFieldWithColAlias(body, columnKey, v);

      if (k === 'patientName') {
        const { title, firstname, surname } = parsePatientNameComponents(v);
        if (title) setFilterFieldWithColAlias(body, 'Title', title);
        if (firstname) setFilterFieldWithColAlias(body, 'Firstname', firstname);
        if (surname) setFilterFieldWithColAlias(body, 'Surname', surname);
      }
    },
  );
  const fromD = (advanced.billDateFrom ?? '').trim();
  const toD = (advanced.billDateTo ?? '').trim();
  if (fromD) {
    setFilterFieldWithColAlias(body, PHARMACY_BILL_DATE_FROM_WF_KEY, fmtBillDate(fromD));
  }
  if (toD) {
    setFilterFieldWithColAlias(body, PHARMACY_BILL_DATE_TO_WF_KEY, fmtBillDate(toD));
  }
}

/**
 * Sets `isFilterApplied` on the workflow body and appends filter fields when any search/advanced filter is active.
 * Call this for `getInitialRecords` and `getSummary` so both payloads include the same flag.
 * @param billDateStyle `ddMmYyyy` for list (`getInitialRecords`); `mmDdYyyy` for `getSummary`.
 */
export function attachPharmacySalesFilterPayload(
  body: Record<string, unknown>,
  listSearch: string,
  advanced: PharmacySalesAdvancedFilters,
  billDateStyle: PharmacyBillDatePayloadStyle = 'ddMmYyyy',
): void {
  body.isFilterApplied = String(hasAnyPharmacySalesFilter(listSearch, advanced));
  appendPharmacySalesFiltersToBody(body, listSearch, advanced, billDateStyle);
}

/** Parses comma-separated name lists returned by `getPatientNames` / `getDoctorNames`. */
export function parseCommaSeparatedWorkflowNames(raw: unknown): any[] {
  if (raw == null) {
    return [];
  }
  const s = String(raw).trim();
  if (!s) {
    return [];
  }

  if (s.startsWith('[') && s.endsWith(']')) {
    try {
      const parsed = JSON.parse(s);
      if (Array.isArray(parsed)) {
        const names = parsed
          .map((item: any) => {
            if (typeof item === 'object' && item !== null) {
              if (
                'PatientFullName' in item ||
                'FullName' in item ||
                'PatientName' in item ||
                'PatientTitle' in item ||
                'PatientSurname' in item
              ) {
                const full = String(item.PatientFullName || item.FullName || '').trim();
                const title = item.PatientTitle || '';
                const name = item.PatientName || '';
                const surname = item.PatientSurname || '';
                const parts = `${title} ${name} ${surname}`.replace(/\s+/g, ' ').trim();
                const label = full || parts;
                const value = full || parts || label;
                if (label && value) return { label, value };
              }
              if ('DoctorName' in item || 'DoctorTitle' in item || 'DoctorSurname' in item) {
                const title = item.DoctorTitle || '';
                const name = item.DoctorName || '';
                const surname = item.DoctorSurname || '';
                const label = `${title} ${name} ${surname}`.replace(/\s+/g, ' ').trim();
                const value = (item.DoctorName || label).trim();
                return { label, value };
              }
              if ('NetworkName' in item || 'NetworkTitle' in item || 'NetworkSurname' in item) {
                const title = item.NetworkTitle || '';
                const name = item.NetworkName || '';
                const surname = item.NetworkSurname || '';
                const label = `${title} ${name} ${surname}`.replace(/\s+/g, ' ').trim();
                const value = (item.NetworkName || label).trim();
                return { label, value };
              }
              if ('Name' in item || 'Title' in item || 'Surname' in item) {
                const title = item.Title || '';
                const name = item.Name || '';
                const surname = item.Surname || '';
                const label = `${title} ${name} ${surname}`.replace(/\s+/g, ' ').trim();
                const value = (item.Name || label).trim();
                return { label, value };
              }

              for (const [k, v] of Object.entries(item)) {
                if (k.toLowerCase().includes('id')) continue;
                if (typeof v === 'string' && v.trim() && v.trim() !== '[object Object]') {
                  const val = v.trim();
                  return { label: val, value: val };
                }
              }
              return null;
            }
            if (typeof item === 'string' || typeof item === 'number') {
              const val = String(item).trim();
              if (val && val !== '[object Object]') return { label: val, value: val };
            }
            return null;
          })
          .filter((opt: any) => opt && opt.value && opt.value !== '[object Object]');
        
        const unique = new Map<string, any>();
        names.forEach((opt: any) => {
          if (!unique.has(opt.label)) {
            unique.set(opt.label, opt);
          }
        });
        return Array.from(unique.values());
      }
    } catch (e) {
      // Fallback to split if JSON parse fails
    }
  }

  const splitNames = s.split(',').map((x) => x.trim()).filter(Boolean);
  return Array.from(new Set(splitNames)).map((val) => ({ label: val, value: val }));
}

/**
 * Debounced lookup (call from UI after debouncing `searchQuery`). Same workflow as list/summary filters.
 * Payload: `action`, `searchParams` = typed query.
 */
export async function fetchPharmacySalesPatientNames(
  searchQuery: string,
  signal?: AbortSignal,
): Promise<{ names: any[]; error?: string }> {
  const q = searchQuery.trim();
  if (!q) {
    return { names: [] };
  }

  const queriesToTry = [q];
  const stripped = stripPatientTitlePrefix(q);
  if (stripped && stripped !== q) {
    queriesToTry.push(stripped);
  }

  let lastError: string | undefined;
  for (const query of queriesToTry) {
    const body: Record<string, unknown> = {
      action: 'getPatientNames',
      searchParams: query,
    };

    const { data, error } = await postToWorkflow<Array<Record<string, unknown>>>(
      PHARMACY_SALES_SUMMARY_WORKFLOW_ID,
      body,
      signal,
    );

    if (error) {
      lastError = error;
      continue;
    }
    if (!data?.length) {
      continue;
    }

    const row = data[0] as Record<string, unknown> & { status?: string };
    if (row.status === '304') {
      return { names: [], error: 'Authentication required' };
    }

    const rawNames = row.PatientNames ?? row.patientNames;
    const names = parseCommaSeparatedWorkflowNames(rawNames);
    if (names.length > 0) {
      return { names };
    }
  }

  return { names: [], error: lastError };
}

export async function fetchPharmacySalesDoctorNames(
  searchQuery: string,
  signal?: AbortSignal,
): Promise<{ names: any[]; error?: string }> {
  const q = searchQuery.trim();
  if (!q) {
    return { names: [] };
  }

  const body: Record<string, unknown> = {
    action: 'getDoctorNames',
    searchParams: q,
  };

  const { data, error } = await postToWorkflow<Array<Record<string, unknown>>>(
    PHARMACY_SALES_SUMMARY_WORKFLOW_ID,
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

  const rawNames = row.DoctorNames ?? row.doctorNames;
  return { names: parseCommaSeparatedWorkflowNames(rawNames) };
}

function mapPatientType(raw: string): SalesBillRow['patientType'] {
  const u = raw.trim().toLowerCase();
  if (u === 'counter') return 'Counter';
  if (u === 'inpatient' || u.includes('in-patient') || u === 'ip') return 'Inpatient';
  return 'Outpatient';
}

/** Raw row from getInitialRecords `response` JSON. */
export function toSalesBillRow(r: Record<string, unknown>): SalesBillRow {
  const title = r.PatientTitle ? `${String(r.PatientTitle).trim()} ` : '';
  const name = [r.PatientName, r.PatientSurname]
    .map((s) => (s != null ? String(s).trim() : ''))
    .filter(Boolean)
    .join(' ');
  const patient = `${title}${name}`.trim() || '—';
  const networkTitle = r.NetworkTitle != null && String(r.NetworkTitle).trim() !== ''
    ? `${String(r.NetworkTitle).trim()} `
    : '';
  const networkParts = [r.NetworkName, r.NetworkSurname]
    .map((s) => (s != null ? String(s).trim() : ''))
    .filter(Boolean)
    .join(' ');
  const doctor = `${networkTitle}${networkParts}`.trim() || '—';
  const ip = r.IPNumber != null && String(r.IPNumber).trim() !== '' ? String(r.IPNumber) : '—';
  const saleId = r.Sale_ID != null ? String(r.Sale_ID) : '';
  const billNo =
    r.InvoiceNumber != null
      ? String(r.InvoiceNumber)
      : r.InvoiceNo != null
        ? String(r.InvoiceNo)
        : '—';
  return {
    id: r.rowID != null ? String(r.rowID) : `sale-${saleId || Math.random()}`,
    saleId,
    billNo,
    billDate: r.InvoiceDate != null ? String(r.InvoiceDate) : '—',
    patientType: mapPatientType(r.PatientType != null ? String(r.PatientType) : 'Outpatient'),
    ipOpNumber: ip,
    patient,
    patientPhone: r.PatientPhone != null ? String(r.PatientPhone) : '—',
    doctor,
    totalItems: Number(r.TotalItem) || 0,
    totalQty: Number(r.TotalQuantity) || 0,
    subTotal: Number(r.SubTotal) || 0,
    discountAmt: Number(r.DiscountAmount) || 0,
    taxableAmount: firstFiniteNumber(r, ['TaxabaleAmount', 'TaxableAmount', 'taxabaleAmount', 'taxableAmount', 'TaxableAmt']),
    taxAmt: Number(r.TaxAmount) || 0,
    billTotal: Number(r.Total) || 0,
    invoiceRef: billNo,
    fileId: parseSaleFileId(r),
    organizationGdid: r.Organization_GDID != null ? String(r.Organization_GDID) : '',
    byCash: firstFiniteNumber(r, ['Bycash', 'bycash', 'ByCash', 'byCash', 'CashPaid', 'Cash', 'cash', 'By_Cash', 'CashAmount']),
    byCard: firstFiniteNumber(r, ['Bycard', 'bycard', 'ByCard', 'byCard', 'CreditPaid', 'CardPaid', 'Card', 'card', 'Credit', 'credit', 'By_Card', 'CardAmount']),
    byUpi: firstFiniteNumber(r, ['Byupi', 'byupi', 'ByUPI', 'byUpi', 'ByUpi', 'UPIPaid', 'UPI', 'upi', 'Upi', 'By_UPI', 'UPIAmount']),
    byInsurance: firstFiniteNumber(r, ['Byinsurance', 'byinsurance', 'ByInsurance', 'byInsurance', 'InsurancePaid', 'Insurance', 'insurance', 'By_Insurance', 'InsuranceAmount']),
    byBankNeft: firstFiniteNumber(r, ['Bybank', 'bybank', 'ByBank', 'byBank', 'ByBankNeft', 'BankPaid', 'Bank', 'bank', 'NEFT', 'neft', 'By_Bank_NEFT', 'By_Bank', 'BankNeft', 'BankNEFT']),
    byAdjustedFromAdvance: firstFiniteNumber(r, ['Byadvance', 'byadvance', 'ByAdvance', 'byAdvance', 'ByAdjustedFromAdvance', 'FromAdvance', 'fromAdvance', 'AdjustedFromAdvance', 'AdjustedFromAdvancePaid', 'AdvancePaid', 'Advance', 'advance', 'By_Adjusted_From_Advance', 'AdjustedAdvance']),
    bySplitPayment: firstFiniteNumber(r, ['Bysplit', 'bysplit', 'BySplit', 'bySplit', 'BySplitPayment', 'bySplitPayment', 'SplitPayment', 'splitPayment', 'SplitPaid', 'splitPaid', 'SplitPaymentPaid', 'By_Split_Payment']),
  };
}

function parseSaleFileId(r: Record<string, unknown>): string {
  const raw = r.FileID ?? r.fileId;
  if (raw == null) return '';
  const id = String(raw).trim();
  return id;
}

function mimeTypeFromFileNameHint(name: string): string | undefined {
  const n = name.trim().toLowerCase();
  if (n.endsWith('.pdf')) return 'application/pdf';
  if (n.endsWith('.docx')) {
    return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  }
  if (n.endsWith('.xlsx')) {
    return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  }
  if (n.endsWith('.pptx')) {
    return 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
  }
  if (n.endsWith('.doc')) return 'application/msword';
  return undefined;
}

/** Loads invoice binary for in-app preview (`showFilePreview` on sales summary workflow). */
export async function fetchPharmacySalesInvoicePreview(
  fileId: string,
  signal?: AbortSignal,
  fileNameHint?: string,
): Promise<{ blob: Blob; mimeType: string } | { error: string }> {
  const id = fileId?.trim();
  if (!id) {
    return { error: 'Missing FileID' };
  }

  const { data, error } = await postToWorkflow<ArrayBuffer>(
    PHARMACY_SALES_SUMMARY_WORKFLOW_ID,
    { action: 'showFilePreview', FileID: id },
    signal,
  );

  if (error) {
    return { error };
  }
  if (data == null) {
    return { error: 'Empty response' };
  }
  if (!(data instanceof ArrayBuffer)) {
    return { error: 'Preview is not available for this file' };
  }
  if (data.byteLength === 0) {
    return { error: 'Empty file' };
  }

  const u8 = new Uint8Array(data);
  const isPdf =
    u8.length >= 4 && u8[0] === 0x25 && u8[1] === 0x50 && u8[2] === 0x44 && u8[3] === 0x46;
  const hinted = fileNameHint?.trim() ? mimeTypeFromFileNameHint(fileNameHint) : undefined;
  const isZip =
    u8.length >= 4 &&
    u8[0] === 0x50 &&
    u8[1] === 0x4b &&
    ((u8[2] === 0x03 && u8[3] === 0x04) ||
      (u8[2] === 0x05 && (u8[3] === 0x06 || u8[3] === 0x05)) ||
      (u8[2] === 0x07 && u8[3] === 0x08));
  const mime =
    hinted ??
    (isPdf ? 'application/pdf' : isZip ? 'application/zip' : 'application/octet-stream');
  return { blob: new Blob([data], { type: mime }), mimeType: mime };
}

/**
 * Pharmacy Sales Summary invoice click — same WF + `showFilePreview` action,
 * with SaleID + InvoiceNumber (bill number) on the payload. Response may be
 * client bill templates (assembled locally) or legacy binary/HTML/PDF.
 */
export async function openPharmacySalesInvoicePreviewInNewTab(
  params: { saleId: string; billNo: string; fileId?: string },
  signal?: AbortSignal,
): Promise<'html' | 'url' | 'pdf'> {
  const saleId = String(params.saleId ?? '').trim();
  const billNo = String(params.billNo ?? '').trim();
  if (!saleId || !billNo || billNo === '—') {
    throw new Error('Missing sale id or bill number for this invoice.');
  }

  const newWindow = window.open('', '_blank');
  if (!newWindow) {
    throw new Error('Popup blocked. Please allow popups for this site.');
  }
  newWindow.document.open();
  newWindow.document.write(GENERATE_BILL_PREVIEW_LOADING_HTML);
  newWindow.document.close();

  const payload: Record<string, unknown> = {
    action: 'showFilePreview',
    SaleID: saleId,
    InvoiceNumber: billNo,
  };
  const fileId = params.fileId?.trim();
  if (fileId) {
    payload.FileID = fileId;
  }

  const { data, error } = await postToWorkflow<unknown>(
    PHARMACY_SALES_SUMMARY_WORKFLOW_ID,
    payload,
    signal,
  );

  if (error) {
    try {
      if (!newWindow.closed) newWindow.close();
    } catch {
      /* ignore */
    }
    throw new Error(typeof error === 'string' ? error : 'Invoice preview failed');
  }

  const kind = applyPaymentWorkflowBillResponseToWindow(data, newWindow);
  if (kind === 'empty' || kind === 'unsupported') {
    try {
      if (!newWindow.closed) newWindow.close();
    } catch {
      /* ignore */
    }
    throw new Error('No printable content or URL returned from server');
  }
  return kind;
}

export type PharmacySalesListParams = {
  page: number;
  pageSize: number;
  search: string;
  advancedFilters: PharmacySalesAdvancedFilters;
};

export type PharmacySalesSummaryRequest = {
  search: string;
  advancedFilters: PharmacySalesAdvancedFilters;
};

function firstFiniteNumber(obj: Record<string, unknown>, keys: string[]): number {
  if (!obj || typeof obj !== 'object') return 0;

  // 1. Direct key match
  for (const k of keys) {
    if (k in obj) {
      const v = obj[k];
      if (typeof v === 'number' && Number.isFinite(v)) return v;
      const n = parseFloat(String(v));
      if (Number.isFinite(n)) return n;
    }
  }

  // 2. Case-insensitive and normalized key match fallback (handles Bycash vs ByCash vs by_cash, etc.)
  const entries = Object.entries(obj);
  for (const k of keys) {
    const target = k.toLowerCase().replace(/[^a-z0-9]/g, '');
    for (const [entryKey, v] of entries) {
      if (entryKey.toLowerCase().replace(/[^a-z0-9]/g, '') === target) {
        if (typeof v === 'number' && Number.isFinite(v)) return v;
        const n = parseFloat(String(v));
        if (Number.isFinite(n)) return n;
      }
    }
  }

  return 0;
}

/**
 * Maps a single workflow row to card metrics. Supports e.g. getSummary:
 * `{"SubTotal":"15061.19","Discount":"1.79","Tax":"1633.25","TotalAmount":"16692.64",...}`.
 */
function parseMetricsFromRow(o: Record<string, unknown>): PharmacySalesSummaryMetrics {
  return {
    subtotal: firstFiniteNumber(o, [
      'SubTotal',
      'subTotal',
      'subtotal',
      'Sub_Total',
      'Subtotal',
    ]),
    totalDiscount: firstFiniteNumber(o, [
      'Discount',
      'TotalDiscount',
      'totalDiscount',
      'TotalDiscountAmount',
      'total_discount',
      'DiscountAmount',
    ]),
    totalTaxable: firstFiniteNumber(o, [
      'TaxabaleAmount',
      'TaxableAmount',
      'taxabaleAmount',
      'taxableAmount',
      'TaxableAmt',
      'totalTaxable',
      'TotalTaxable',
    ]),
    totalTax: firstFiniteNumber(o, [
      'Tax',
      'TaxAmount',
      'TotalTax',
      'totalTax',
      'TotalTaxAmount',
      'taxAmount',
    ]),
    totalBill: firstFiniteNumber(o, [
      'TotalAmount',
      'Total',
      'totalBill',
      'NetTotal',
      'BillTotal',
      'total_bill',
      'NetAmount',
    ]),
    byCash: firstFiniteNumber(o, [
      'Bycash',
      'bycash',
      'ByCash',
      'byCash',
      'CashPaid',
      'Cash',
      'cash',
      'By_Cash',
      'CashAmount',
    ]),
    byCard: firstFiniteNumber(o, [
      'Bycard',
      'bycard',
      'ByCard',
      'byCard',
      'CreditPaid',
      'CardPaid',
      'Card',
      'card',
      'Credit',
      'credit',
      'By_Card',
      'CardAmount',
    ]),
    byUpi: firstFiniteNumber(o, [
      'Byupi',
      'byupi',
      'ByUPI',
      'byUpi',
      'ByUpi',
      'UPIPaid',
      'UPI',
      'upi',
      'Upi',
      'By_UPI',
      'UPIAmount',
    ]),
    byInsurance: firstFiniteNumber(o, [
      'Byinsurance',
      'byinsurance',
      'ByInsurance',
      'byInsurance',
      'InsurancePaid',
      'Insurance',
      'insurance',
      'By_Insurance',
      'InsuranceAmount',
    ]),
    byBankNeft: firstFiniteNumber(o, [
      'Bybank',
      'bybank',
      'ByBank',
      'byBank',
      'ByBankNeft',
      'BankPaid',
      'Bank',
      'bank',
      'NEFT',
      'neft',
      'By_Bank_NEFT',
      'By_Bank',
      'BankNeft',
      'BankNEFT',
    ]),
    byAdjustedFromAdvance: firstFiniteNumber(o, [
      'Byadvance',
      'byadvance',
      'ByAdvance',
      'byAdvance',
      'ByAdjustedFromAdvance',
      'FromAdvance',
      'fromAdvance',
      'AdjustedFromAdvance',
      'AdjustedFromAdvancePaid',
      'AdvancePaid',
      'Advance',
      'advance',
      'By_Adjusted_From_Advance',
      'AdjustedAdvance',
    ]),
    bySplitPayment: firstFiniteNumber(o, [
      'Bysplit',
      'bysplit',
      'BySplit',
      'bySplit',
      'BySplitPayment',
      'bySplitPayment',
      'SplitPayment',
      'splitPayment',
      'SplitPaid',
      'splitPaid',
      'SplitPaymentPaid',
      'By_Split_Payment',
    ]),
  };
}

/**
 * Accepts: JSON string of an array `[{...}]`, a plain object, or a parsed array / object.
 */
function parseSummaryMetricsFromUnknown(parsed: unknown): PharmacySalesSummaryMetrics | null {
  if (parsed == null) {
    return null;
  }
  if (Array.isArray(parsed) && parsed.length > 0) {
    const first = parsed[0];
    if (isPlainRecord(first)) {
      return parseMetricsFromRow(first);
    }
    return null;
  }
  if (isPlainRecord(parsed)) {
    return parseMetricsFromRow(parsed);
  }
  return null;
}

function parseSummaryMetricsJson(raw: string | undefined | null): PharmacySalesSummaryMetrics | null {
  if (raw == null || raw === '') {
    return null;
  }
  try {
    return parseSummaryMetricsFromUnknown(JSON.parse(raw));
  } catch {
    return null;
  }
}

type WorkflowEnvelope = {
  response?: string;
  jsCodes?: unknown[];
  workflow_log_id?: number;
} & Record<string, unknown>;

function isPlainRecord(x: unknown): x is Record<string, unknown> {
  return x != null && typeof x === 'object' && !Array.isArray(x);
}

/**
 * Picks a total row count from the workflow root object when the backend provides it.
 */
function pickTotalFromEnvelope(first: unknown, parsed?: unknown): number | undefined {
  const keys = [
    'Count', 'TotalRecords', 'totalCount', 'TotalCount', 'recordCount', 'RecordCount',
    'TotalRowCount', 'RowCount', 'Total', 'count', 'total', 'total_records', 'total_count'
  ];
  const candidates: unknown[] = [first];
  if (parsed != null) {
    candidates.push(parsed);
    if (Array.isArray(parsed) && parsed.length > 0) {
      candidates.push(parsed[0]);
    }
  }
  if (first != null && typeof first === 'object') {
    for (const val of Object.values(first as Record<string, unknown>)) {
      if (Array.isArray(val) && val.length > 0 && typeof val[0] === 'object') {
        candidates.push(val[0]);
      }
    }
  }
  for (const k of keys) {
    for (const c of candidates) {
      if (c == null || typeof c !== 'object') continue;
      const rec = c as Record<string, unknown>;
      const v = rec[k];
      if (v == null || String(v).trim() === '') continue;
      if (typeof v === 'number' && Number.isFinite(v)) return v;
      const n = parseInt(String(v), 10);
      if (Number.isFinite(n) && !isNaN(n)) return n;
    }
  }
  return undefined;
}

/**
 * Estimates total when the API does not return a count (same idea as `Payments` list).
 */
function estimateTotal(
  pageLen: number,
  page: number,
  pageSize: number,
  explicit: number | undefined,
): number {
  if (explicit != null) return Math.max(0, explicit);
  if (pageLen < pageSize) {
    return (page - 1) * pageSize + pageLen;
  }
  if (pageLen > 0) {
    return page * pageSize + 1;
  }
  return 0;
}

function mapRowsArray(arr: readonly Record<string, unknown>[]) {
  return arr.map((row) => toSalesBillRow(row));
}

function parseResponseRows(
  rawStr: string,
): { rows: SalesBillRow[]; totalFromResponse?: number } {
  const parsed: unknown = JSON.parse(rawStr);
  if (Array.isArray(parsed)) {
    const totalFromResponse = pickTotalFromEnvelope(null, parsed);
    return { rows: mapRowsArray(parsed), totalFromResponse };
  }
  if (isPlainRecord(parsed)) {
    const totalFromResponse = pickTotalFromEnvelope(parsed);
    const list =
      parsed.data ??
      parsed.rows ??
      parsed.list ??
      parsed.Records ??
      parsed.records;
    if (Array.isArray(list)) {
      return {
        rows: mapRowsArray(list as Record<string, unknown>[]),
        totalFromResponse,
      };
    }
  }
  return { rows: [] };
}

/**
 * Fetches one page of bill rows for Pharmacy Sales Summary (`data[0].response` = JSON string or list wrapper).
 */
export async function fetchPharmacySalesInitialRecords(
  params: PharmacySalesListParams,
  signal?: AbortSignal,
): Promise<{ rows: SalesBillRow[]; totalCount: number; error?: string }> {
  const { page, pageSize, search, advancedFilters } = params;
  const safePage = Math.max(1, page);
  const limit = Math.max(1, pageSize);
  const upto = (safePage - 1) * limit;

  const body: Record<string, unknown> = {
    action: 'getInitialRecords',
    limit,
    upto,
  };
  attachPharmacySalesFilterPayload(body, search, advancedFilters);

  const { data, error } = await postToWorkflow<WorkflowEnvelope[]>(
    PHARMACY_SALES_SUMMARY_WORKFLOW_ID,
    body,
    signal,
  );

  if (error) {
    return { rows: [], totalCount: 0, error };
  }

  if (!data || !Array.isArray(data) || data.length === 0) {
    return { rows: [], totalCount: 0 };
  }

  if (Array.isArray(data) && (data[0] as { status?: string } | undefined)?.status === '304') {
    return { rows: [], totalCount: 0, error: 'Authentication required' };
  }

  const first = data[0];
  const rawStr = first?.response;
  if (rawStr == null || rawStr === '') {
    return { rows: [], totalCount: 0 };
  }

  const totalFromEnvelope = pickTotalFromEnvelope(first);

  try {
    const { rows, totalFromResponse } = parseResponseRows(String(rawStr));
    const totalCount = estimateTotal(
      rows.length,
      safePage,
      limit,
      totalFromEnvelope ?? totalFromResponse,
    );
    return { rows, totalCount };
  } catch (e) {
    console.error('Pharmacy sales summary: parse response failed', e);
    return { rows: [], totalCount: 0, error: 'Invalid response' };
  }
}

export const PHARMACY_SALES_EXPORT_PAGE_SIZE = 999;

export type PharmacySalesExportParams = {
  search: string;
  advancedFilters: PharmacySalesAdvancedFilters;
};

/**
 * Loads all bill rows matching the active filters (paginates through `getInitialRecords`).
 * Used for CSV export when filters/search are applied.
 */
export async function fetchPharmacySalesExportRecords(
  params: PharmacySalesExportParams,
  signal?: AbortSignal,
): Promise<{ rows: SalesBillRow[]; error?: string }> {
  const allRows: SalesBillRow[] = [];
  let page = 1;
  let totalCount = 0;

  while (true) {
    if (signal?.aborted) {
      return { rows: allRows, error: 'Request cancelled' };
    }

    const batch = await fetchPharmacySalesInitialRecords(
      {
        page,
        pageSize: PHARMACY_SALES_EXPORT_PAGE_SIZE,
        search: params.search,
        advancedFilters: params.advancedFilters,
      },
      signal,
    );

    if (batch.error) {
      return { rows: allRows, error: batch.error };
    }

    if (page === 1) {
      totalCount = batch.totalCount;
    }

    if (batch.rows.length === 0) {
      break;
    }

    allRows.push(...batch.rows);

    if (allRows.length >= totalCount || batch.rows.length < PHARMACY_SALES_EXPORT_PAGE_SIZE) {
      break;
    }

    page += 1;
  }

  return { rows: allRows };
}

/**
 * Fetches aggregate totals for the sales summary cards (`action: getSummary`).
 * Uses the same filter shape as {@link appendPharmacySalesFiltersToBody} when any filter is active;
 * invoice dates use {@link billDateToPayloadFormatMmDdYyyy}.
 */
export async function fetchPharmacySalesGetSummary(
  params: PharmacySalesSummaryRequest,
  signal?: AbortSignal,
): Promise<{ metrics: PharmacySalesSummaryMetrics; error?: string }> {
  const { search, advancedFilters } = params;
  const body: Record<string, unknown> = {
    action: 'getSummary',
  };
  attachPharmacySalesFilterPayload(body, search, advancedFilters, 'mmDdYyyy');

  if (typeof body.Sale_ID === 'string') {
    body.Sale_ID = body.Sale_ID.split(',').join('_vizcomma_');
  }
  if (typeof body.IPNumber === 'string') {
    body.IPNumber = body.IPNumber.split(',').join('_vizcomma_');
  }
  if (typeof body.InvoiceNumber === 'string') {
    body.InvoiceNumber = body.InvoiceNumber.split(',').join('_vizcomma_');
  }
  if (typeof body.PatientName === 'string') {
    body.PatientName = body.PatientName.split(',').join('_vizcomma_');
  }
  if (typeof body.Title === 'string') {
    body.Title = body.Title.split(',').join('_vizcomma_');
  }
  if (typeof body.Firstname === 'string') {
    body.Firstname = body.Firstname.split(',').join('_vizcomma_');
  }
  if (typeof body.Surname === 'string') {
    body.Surname = body.Surname.split(',').join('_vizcomma_');
  }
  if (typeof body.NetworkName === 'string') {
    body.NetworkName = body.NetworkName.split(',').join('_vizcomma_');
  }
  if (typeof body.PatientType === 'string') {
    body.PatientType = body.PatientType.split(',').join('_vizcomma_');
  }

  const { data, error } = await postToWorkflow<WorkflowEnvelope[]>(
    PHARMACY_SALES_SUMMARY_WORKFLOW_ID,
    body,
    signal,
  );

  if (error) {
    return { metrics: emptyPharmacySalesSummaryMetrics(), error };
  }

  if (!data || !Array.isArray(data) || data.length === 0) {
    return { metrics: emptyPharmacySalesSummaryMetrics() };
  }

  if (Array.isArray(data) && (data[0] as { status?: string } | undefined)?.status === '304') {
    return { metrics: emptyPharmacySalesSummaryMetrics(), error: 'Authentication required' };
  }

  const row0 = data[0] as Record<string, unknown> | undefined;
  if (!row0) {
    return { metrics: emptyPharmacySalesSummaryMetrics() };
  }

  try {
    // Same pattern as getInitialRecords: `response` is a stringified JSON payload.
    const rawStr = row0.response;
    if (rawStr != null && String(rawStr).trim() !== '') {
      const fromResponse = parseSummaryMetricsJson(String(rawStr));
      if (fromResponse) {
        return { metrics: fromResponse };
      }
    }
    // Direct getSummary array row: [{ "SubTotal":"...", "Discount":"...", "Tax":"...", "TotalAmount":"...", "Bycash":"...", ...}]
    return { metrics: parseMetricsFromRow(row0) };
  } catch (e) {
    console.error('Pharmacy sales getSummary: parse response failed', e);
    return { metrics: emptyPharmacySalesSummaryMetrics(), error: 'Invalid response' };
  }
}
