import { postToWorkflow } from '@/lib/api';
import { stripPatientTitlePrefix, parsePatientNameComponents } from '@/lib/patientDisplay';
import { patientSummaryNameToGdidCache } from '@/lib/workOrderSummaryWorkflow';
import { patientDetailsNameToGdidCache } from '@/lib/workOrderDetailsWorkflow';

import {
  billDateToPayloadFormatDdMmYyyy,
  billDateToPayloadFormatMmDdYyyy,
  parseCommaSeparatedWorkflowNames,
} from '@/lib/pharmacySalesSummaryWorkflow';
import type { ConsolidatedBillSummaryAdvancedFilters } from '@/components/reports/ConsolidatedBillSummaryFilterDialog';
export type ConsolidatedBillSummaryRow = {
  id: string;
  consolidateBillNumber: string;
  appointmentId: string;
  type: string;
  billDate: string;
  appointmentType: 'Outpatient' | 'Inpatient' | 'Emergency' | 'Daycare' | 'Follow-up';
  patientId: string;
  patientName: string;
  doctor: string;
  billAmount: number;
  discountAmount: number;
  netAmount: number;
  organizationGdid: string;
  paymentStatus: string;
  invoiceId: string;
  totalAmount: number;
};

export function aggregateConsolidatedBillSummary(rows: readonly ConsolidatedBillSummaryRow[]) {
  const totalBillAmount = rows.reduce((s, r) => s + (r.billAmount || 0), 0);
  const totalGrossAmount = rows.reduce((s, r) => s + (r.totalAmount || r.billAmount || 0), 0);
  const totalDiscount = rows.reduce((s, r) => s + (r.discountAmount || 0), 0);
  const totalAddDiscount = 0;
  const netBillAmount = rows.reduce((s, r) => s + (r.netAmount || 0), 0);
  return { totalBillAmount, totalGrossAmount, totalDiscount, totalAddDiscount, netBillAmount };
}

export type ConsolidatedBillSummaryMetrics = ReturnType<typeof aggregateConsolidatedBillSummary>;

export const emptyConsolidatedBillSummaryMetrics = (): ConsolidatedBillSummaryMetrics => ({
  totalBillAmount: 0,
  totalGrossAmount: 0,
  totalDiscount: 0,
  totalAddDiscount: 0,
  netBillAmount: 0,
});

export const CONSOLIDATED_BILL_SUMMARY_WORKFLOW_ID = 'wf-consolidatesummaryreport';

export const CB_SUMMARY_ADVANCED_COLUMN_KEYS: Record<
  Exclude<keyof ConsolidatedBillSummaryAdvancedFilters, 'billDateFrom' | 'billDateTo' | 'patientGdid'>,
  string
> = {
  consolidateBillNo: 'ConsolidateBillNumber',
  appointmentId: 'Deal_GDID',
  patientName: 'Name',
  invoiceId: 'InvoiceID',
};

const CB_SUMMARY_LIST_SEARCH_WF_KEY = 'searchParams';
const CB_SUMMARY_DATE_FROM_WF_KEY = 'invoiceDateFrom';
const CB_SUMMARY_DATE_TO_WF_KEY = 'invoiceDateTo';

const CB_SUMMARY_FILTER_COL_ALIAS: Record<string, string> = {
  [CB_SUMMARY_LIST_SEARCH_WF_KEY]: 'searchparamscol',
  [CB_SUMMARY_ADVANCED_COLUMN_KEYS.consolidateBillNo]: 'consolidatebillnumbercol',
  [CB_SUMMARY_ADVANCED_COLUMN_KEYS.appointmentId]: 'dealgdidcol',
  [CB_SUMMARY_ADVANCED_COLUMN_KEYS.patientName]: 'patientcol',
  [CB_SUMMARY_ADVANCED_COLUMN_KEYS.invoiceId]: 'invoiceidcol',
  [CB_SUMMARY_DATE_FROM_WF_KEY]: 'invoicedatefromcol',
  [CB_SUMMARY_DATE_TO_WF_KEY]: 'invoicedatetocol',
};

function setWoDetailsFilterFieldWithColAlias(
  body: Record<string, unknown>,
  columnKey: string,
  value: string | number | boolean,
): void {
  body[columnKey] = value;
  const alias = CB_SUMMARY_FILTER_COL_ALIAS[columnKey];
  if (!alias) return;
  body[alias] =
    columnKey === CB_SUMMARY_DATE_FROM_WF_KEY || columnKey === CB_SUMMARY_DATE_TO_WF_KEY
      ? 'Date'
      : columnKey === CB_SUMMARY_ADVANCED_COLUMN_KEYS.patientName
        ? 'Patient_GDID'
        : columnKey;
}

export function hasAnyConsolidatedBillSummaryFilter(
  listSearch: string,
  advanced: ConsolidatedBillSummaryAdvancedFilters,
): boolean {
  if (listSearch.trim() !== '') return true;
  return Object.entries(advanced).some(([k, v]) => k !== 'patientGdid' && String(v).trim() !== '');
}

export const patientCbSummaryNameToGdidCache = new Map<string, string>();

export function appendConsolidatedBillSummaryFiltersToBody(
  body: Record<string, unknown>,
  listSearch: string,
  advanced: ConsolidatedBillSummaryAdvancedFilters,
  detailsDateStyle: 'ddMmYyyy' | 'mmDdYyyy' = 'ddMmYyyy',
): void {
  if (!hasAnyConsolidatedBillSummaryFilter(listSearch, advanced)) return;

  const q = listSearch.trim();
  if (q) {
    setWoDetailsFilterFieldWithColAlias(body, CB_SUMMARY_LIST_SEARCH_WF_KEY, q);
  }

  (Object.keys(CB_SUMMARY_ADVANCED_COLUMN_KEYS) as (keyof typeof CB_SUMMARY_ADVANCED_COLUMN_KEYS)[]).forEach(
    (k) => {
      const v = String(advanced[k] ?? '').trim();
      if (v === '') return;
      const columnKey = CB_SUMMARY_ADVANCED_COLUMN_KEYS[k];

      if (k === 'patientName') {
        const gdid =
          (advanced.patientGdid && String(advanced.patientGdid).trim() !== '0'
            ? String(advanced.patientGdid).trim()
            : '') ||
          patientCbSummaryNameToGdidCache.get(v.toLowerCase().trim()) ||
          patientCbSummaryNameToGdidCache.get(v.toLowerCase().replace(/\s+/g, ' ').trim()) ||
          patientDetailsNameToGdidCache.get(v.toLowerCase().trim()) ||
          patientDetailsNameToGdidCache.get(v.toLowerCase().replace(/\s+/g, ' ').trim()) ||
          patientSummaryNameToGdidCache.get(v.toLowerCase().trim()) ||
          patientSummaryNameToGdidCache.get(v.toLowerCase().replace(/\s+/g, ' ').trim()) ||
          '';
        if (gdid) {
          setWoDetailsFilterFieldWithColAlias(body, columnKey, gdid);
        } else {
          setWoDetailsFilterFieldWithColAlias(body, columnKey, v);
          const { title, firstname, surname } = parsePatientNameComponents(v);
          if (title) setWoDetailsFilterFieldWithColAlias(body, 'Title', title);
          if (firstname) setWoDetailsFilterFieldWithColAlias(body, 'Firstname', firstname);
          if (surname) setWoDetailsFilterFieldWithColAlias(body, 'Surname', surname);
        }
        return;
      }

      setWoDetailsFilterFieldWithColAlias(body, columnKey, v);
    },
  );

  const fromD = (advanced.billDateFrom ?? '').trim();
  const toD = (advanced.billDateTo ?? '').trim();
  const fmtDate =
    detailsDateStyle === 'mmDdYyyy' ? billDateToPayloadFormatMmDdYyyy : billDateToPayloadFormatDdMmYyyy;
  if (fromD) {
    setWoDetailsFilterFieldWithColAlias(body, CB_SUMMARY_DATE_FROM_WF_KEY, fmtDate(fromD));
  }
  if (toD) {
    setWoDetailsFilterFieldWithColAlias(body, CB_SUMMARY_DATE_TO_WF_KEY, fmtDate(toD));
  }
}

export function attachConsolidatedBillSummaryFilterPayload(
  body: Record<string, unknown>,
  listSearch: string,
  advanced: ConsolidatedBillSummaryAdvancedFilters,
  detailsDateStyle: 'ddMmYyyy' | 'mmDdYyyy' = 'ddMmYyyy',
): void {
  body.isFilterApplied = String(hasAnyConsolidatedBillSummaryFilter(listSearch, advanced));
  appendConsolidatedBillSummaryFiltersToBody(body, listSearch, advanced, detailsDateStyle);
}

// Auto-suggest API wrappers

function isInvalidNameValue(val: unknown): boolean {
  if (val == null) return true;
  if (typeof val === 'object') return true;
  const s = String(val).trim();
  if (!s) return true;
  const lower = s.toLowerCase();
  return (
    lower === '[object object]' ||
    lower.includes('[object object]') ||
    lower === '[]' ||
    lower === '{}' ||
    lower === 'null' ||
    lower === 'undefined' ||
    lower === 'no data found' ||
    lower === 'no records found' ||
    lower === 'no records' ||
    lower === 'not found' ||
    lower === 'none' ||
    lower === '—' ||
    lower === '-'
  );
}

function parseConsolidatedBillSummaryNames(raw: unknown): Array<{ label: string; value: string; gdid?: string }> {
  if (raw == null) return [];

  let itemsToProcess: any[] = [];

  if (Array.isArray(raw)) {
    itemsToProcess = raw;
  } else if (typeof raw === 'string') {
    const s = raw.trim();
    if (isInvalidNameValue(s)) return [];

    if (s.startsWith('[') && s.endsWith(']')) {
      try {
        const parsed = JSON.parse(s);
        if (Array.isArray(parsed)) {
          itemsToProcess = parsed;
        }
      } catch {
        return [];
      }
    } else {
      const splits = s.split(',').map((x) => x.trim()).filter((x) => !isInvalidNameValue(x));
      for (const str of splits) {
        itemsToProcess.push(str);
      }
    }
  } else if (typeof raw === 'object') {
    itemsToProcess = [raw];
  } else {
    const str = String(raw).trim();
    if (!isInvalidNameValue(str)) {
      itemsToProcess.push(str);
    }
  }

  const results: Array<{ label: string; value: string; gdid?: string }> = [];
  const seen = new Set<string>();

  for (const item of itemsToProcess) {
    if (!item) continue;

    if (typeof item === 'string' || typeof item === 'number') {
      let str = String(item).trim();
      str = str.replace(/\s*\((?:OP|IP|op|ip)\s*:[^)]*\)/gi, '').trim();
      if (!isInvalidNameValue(str) && !seen.has(str.toLowerCase())) {
        const lower = str.toLowerCase();
        seen.add(lower);
        const cachedGdid =
          patientCbSummaryNameToGdidCache.get(lower) ||
          patientDetailsNameToGdidCache.get(lower) ||
          patientSummaryNameToGdidCache.get(lower);
        results.push({ label: str, value: str, gdid: cachedGdid ?? '' });
      }
      continue;
    }

    if (typeof item === 'object') {
      const fullFromItem = String(item.PatientFullName || item.FullName || '').trim();
      const title = String(item.Title || item.PatientTitle || '').trim();
      const name = String(item.Name || item.PatientName || item.FirstName || item.PatientFirstName || '').trim();
      const surname = String(item.Surname || item.PatientSurname || item.LastName || item.PatientLastName || '').trim();

      let label = '';
      if (fullFromItem && !isInvalidNameValue(fullFromItem)) {
        label = fullFromItem;
      } else if (name || surname || title) {
        label = [title, name, surname].filter(Boolean).join(' ').trim();
      } else {
        const knownKeys = ['Doctor', 'DoctorName', 'Category', 'Product', 'ProductName', 'DoctorType', 'Type'];
        for (const k of knownKeys) {
          if (k in item) {
            const val = String(item[k] ?? '').trim();
            if (!isInvalidNameValue(val)) {
              label = val;
              break;
            }
          }
        }
      }

      if (!label) {
        const IGNORED_PROP_KEYS = new Set([
          'id',
          'rowid',
          'status',
          'code',
          'action',
          'message',
          'msg',
          'dealid',
          'error',
          'errors',
          'searchparams',
          'query',
          'date',
          'createdat',
          'updatedat',
        ]);
        for (const [k, v] of Object.entries(item)) {
          if (IGNORED_PROP_KEYS.has(k.toLowerCase())) continue;
          if (typeof v === 'string') {
            const vTrim = v.trim();
            if (!isInvalidNameValue(vTrim)) {
              label = vTrim;
              break;
            }
          }
        }
      }

      const gdid = String(
        item.Patient_GDID ??
        item.PatientGDID ??
        item.patient_gdid ??
        item.patientgdid ??
        item.PatientId ??
        item.PatientID ??
        item.patientId ??
        item.patientid ??
        ''
      ).trim();

      label = label.replace(/\s*\((?:OP|IP|op|ip)\s*:[^)]*\)/gi, '').trim();
      if (!isInvalidNameValue(label)) {
        const key = label.toLowerCase();
        const validGdid = gdid && gdid !== '0' ? gdid : '';
        if (validGdid) {
          patientCbSummaryNameToGdidCache.set(key, validGdid);
          patientCbSummaryNameToGdidCache.set(key.replace(/\s+/g, ' '), validGdid);
        }
        if (!seen.has(key)) {
          seen.add(key);
          results.push({ label, value: label, gdid: validGdid });
        } else if (validGdid) {
          const idx = results.findIndex((r) => r.label.toLowerCase().trim() === key);
          if (idx !== -1 && !results[idx].gdid) {
            results[idx].gdid = validGdid;
          }
        }
      }
    }
  }

  return results;
}

const IGNORED_METADATA_KEYS = new Set([
  'status',
  'message',
  'msg',
  'action',
  'searchparams',
  'searchparam',
  'search_params',
  'query',
  'error',
  'errors',
  'code',
  'limit',
  'upto',
  'total',
  'count',
  'rowid',
  'id',
  'isfilterapplied',
  'user',
  'email',
  'dealid',
  'date',
  'params',
  'body',
  'data',
]);

async function fetchNamesForAction(
  action: string,
  searchQuery: string,
  keyCandidates: string[],
  signal?: AbortSignal,
): Promise<{ names: any[]; error?: string }> {
  const q = searchQuery.trim();
  if (!q) return { names: [] };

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
    };

    const { data, error } = await postToWorkflow<Array<Record<string, unknown>>>(
      CONSOLIDATED_BILL_SUMMARY_WORKFLOW_ID,
      body,
      signal,
    );

    if (error) {
      lastError = error;
      continue;
    }
    if (!data?.length) continue;

    const row = data[0] as Record<string, unknown> & { status?: string };
    if (row.status === '304') return { names: [], error: 'Authentication required' };

    // 1. Direct array if data itself has multiple rows or patient rows
    if (
      data.length > 1 ||
      (data.length === 1 && (row.PatientName || row.PatientFullName || (row.Name && !row.PatientNames)))
    ) {
      const directNames = parseConsolidatedBillSummaryNames(data);
      if (directNames.length > 0) return { names: directNames };
    }

    // 2. Candidate keys
    const keysToCheck = [...keyCandidates, 'Values', 'values', 'response', 'Response'];
    for (const key of keysToCheck) {
      if (row[key] != null) {
        const names = parseConsolidatedBillSummaryNames(row[key]);
        if (names.length > 0) return { names };
      }
    }

    // 3. Fallback: Check other keys and grab the first one that has data, ignoring common metadata keys
    for (const [k, v] of Object.entries(row)) {
      if (!IGNORED_METADATA_KEYS.has(k.toLowerCase()) && v != null) {
        const names = parseConsolidatedBillSummaryNames(v);
        if (names.length > 0) return { names };
      }
    }
  }

  return { names: [], error: lastError };
}

export async function fetchConsolidatedBillSummaryPatientNames(
  searchQuery: string,
  signal?: AbortSignal,
): Promise<{ names: any[]; error?: string }> {
  const res = await fetchNamesForAction(
    'getDetailsPatientNames',
    searchQuery,
    ['PatientNames', 'patientNames', 'Names', 'names'],
    signal,
  );
  if (res.names && res.names.length > 0) return res;
  const fallbackRes = await fetchNamesForAction(
    'getPatientNames',
    searchQuery,
    ['PatientNames', 'patientNames', 'Names', 'names'],
    signal,
  );
  if (fallbackRes.names && fallbackRes.names.length > 0) return fallbackRes;
  return res.error ? res : fallbackRes;
}

export async function fetchConsolidatedBillSummaryCategoryNames(
  searchQuery: string,
  signal?: AbortSignal,
): Promise<{ names: any[]; error?: string }> {
  return fetchNamesForAction('getCategoryNames', searchQuery, ['CategoryNames', 'categoryNames', 'Categories', 'categories'], signal);
}

export async function fetchConsolidatedBillSummaryProductNames(
  searchQuery: string,
  signal?: AbortSignal,
): Promise<{ names: any[]; error?: string }> {
  return fetchNamesForAction('getProductNames', searchQuery, ['ProductNames', 'productNames', 'Products', 'products'], signal);
}

export async function fetchConsolidatedBillSummaryDoctorNames(
  searchQuery: string,
  signal?: AbortSignal,
): Promise<{ names: any[]; error?: string }> {
  return fetchNamesForAction('getDetailsDoctorNames', searchQuery, ['DoctorNames', 'doctorNames', 'Doctors', 'doctors'], signal);
}

export async function fetchConsolidatedBillSummaryTypeNames(
  searchQuery: string,
  signal?: AbortSignal,
): Promise<{ names: any[]; error?: string }> {
  return fetchNamesForAction('getTypeNames', searchQuery, ['TypeNames', 'typeNames', 'Types', 'types'], signal);
}

// Result parsing

function pickNum(r: Record<string, unknown>, keys: string[], fallback = 0): number {
  for (const k of keys) {
    if (!(k in r)) continue;
    const v = r[k];
    const n = typeof v === 'number' && Number.isFinite(v) ? v : parseFloat(String(v));
    if (Number.isFinite(n)) return n;
  }
  return fallback;
}

function pickStr(r: Record<string, unknown>, keys: string[], fallback = '—'): string {
  for (const k of keys) {
    if (!(k in r)) continue;
    const v = r[k];
    if (v == null) continue;
    const s = String(v).trim();
    if (s !== '') return s;
  }
  return fallback;
}

export function mapWorkflowRowToConsolidatedBillSummary(r: Record<string, unknown>, idx = 0): ConsolidatedBillSummaryRow {
  const id = pickStr(r, ['rowID', 'RowID']) || `cb-${idx}`;
  const patientTitle = pickStr(r, ['Title', 'PatientTitle'], '').trim();
  const patientNameCore = pickStr(r, ['Name', 'patientName', 'PatientName'], '').trim();
  const patientSurname = pickStr(r, ['Surname', 'PatientSurname'], '').trim();
  const patientFullName =
    [patientTitle, patientNameCore, patientSurname].filter(Boolean).join(' ').trim() ||
    patientNameCore ||
    '—';

  const totalAmount = pickNum(r, ['TotalAmount', 'totalAmount'], pickNum(r, ['BillAmount', 'billAmount'], 0));
  const discountAmount = pickNum(
    r,
    ['DiscountAmount', 'Discount', 'discountAmount', 'discount', 'TotalDiscount', 'totalDiscount'],
    0,
  );
  const netAmount = pickNum(
    r,
    ['NetAmount', 'netAmount', 'NetBillAmount', 'netBillAmount'],
    0,
  );

  return {
    id,
    consolidateBillNumber: pickStr(r, ['ConsolidateBillNumber'], '—'),
    appointmentId: pickStr(r, ['Deal_GDID', 'AppointmentID', 'appointmentId'], '—'),
    type: pickStr(r, ['Type', 'type'], 'Consolidate'),
    billDate: pickStr(r, ['Date', 'DateVal', 'date'], '—'),
    appointmentType: pickStr(r, ['AppointmentType', 'appointmentType'], 'Outpatient') as any,
    patientId: pickStr(r, ['Patient_GDID', 'PatientID', 'patientId'], '—'),
    patientName: patientFullName,
    doctor: pickStr(r, ['Doctor', 'doctorName', 'DoctorName', 'RefferedBy_NetworkName', 'NetworkName', 'CreatedBy_NetworkName', 'doctor'], '—'),
    billAmount: pickNum(r, ['BillAmount', 'billAmount'], 0),
    discountAmount,
    netAmount,
    totalAmount,
    organizationGdid: pickStr(r, ['Organization_GDID', 'OrganizationGDID', 'organizationGdid'], ''),
    paymentStatus: pickStr(r, ['PaymentStatus', 'paymentStatus'], '—'),
    invoiceId: pickStr(r, ['InvoiceID', 'InvoiceId', 'invoiceId'], '—'),
  };
}

function isPlainRecord(x: unknown): x is Record<string, unknown> {
  return x != null && typeof x === 'object' && !Array.isArray(x);
}

function pickTotalFromEnvelope(first: unknown, parsed?: unknown): number | undefined {
  const keys = [
    'TotalRecords', 'totalCount', 'TotalCount', 'recordCount', 'RecordCount',
    'TotalRowCount', 'RowCount', 'Total', 'count', 'total', 'total_records', 'total_count', 'Count'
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
  for (const c of candidates) {
    if (c == null || typeof c !== 'object') continue;
    const rec = c as Record<string, unknown>;
    for (const k of keys) {
      const v = rec[k];
      if (v == null) continue;
      if (typeof v === 'number' && Number.isFinite(v)) return v;
      const n = parseInt(String(v), 10);
      if (Number.isFinite(n)) return n;
    }
  }
  return undefined;
}

function estimateTotal(pageLen: number, page: number, pageSize: number, explicit?: number): number {
  if (explicit != null) return Math.max(0, explicit);
  if (pageLen < pageSize) return (page - 1) * pageSize + pageLen;
  if (pageLen > 0) return page * pageSize + 1;
  return 0;
}

function parseDetailsRows(raw: string): { rows: ConsolidatedBillSummaryRow[]; totalFromResponse?: number } {
  const parsed: unknown = JSON.parse(raw);
  if (Array.isArray(parsed)) {
    const totalFromResponse = pickTotalFromEnvelope(null, parsed);
    return {
      rows: parsed.map((row, idx) => mapWorkflowRowToConsolidatedBillSummary(row as Record<string, unknown>, idx)),
      totalFromResponse,
    };
  }
  if (isPlainRecord(parsed)) {
    const totalFromResponse = pickTotalFromEnvelope(parsed);
    const list = parsed.data ?? parsed.rows ?? parsed.list ?? parsed.Records ?? parsed.records;
    if (Array.isArray(list)) {
      return {
        rows: (list as Record<string, unknown>[]).map((row, idx) => mapWorkflowRowToConsolidatedBillSummary(row, idx)),
        totalFromResponse,
      };
    }
  }
  return { rows: [] };
}

function parseMetricsFromRow(r: Record<string, unknown>): ConsolidatedBillSummaryMetrics {
  const totalGrossAmount = pickNum(
    r,
    ['TotalGrossAmount', 'totalGrossAmount', 'GrossAmount', 'TotalAmount'],
    0,
  );
  const totalDiscount = pickNum(
    r,
    ['TotalItemDiscount', 'TotalDiscount', 'DiscountAmount', 'Discount', 'totalDiscount', 'discount'],
    0,
  );
  const totalBillAmount = pickNum(
    r,
    [
      'TotalAmountPaid',
      'totalAmountPaid',
      'TotalPaid',
      'PaidAmount',
      'Subtotal',
      'TotalPrice',
      'TotalBillAmount',
      'BillAmount',
      'totalBillAmount',
    ],
    0,
  );
  const netBillAmount = pickNum(
    r,
    ['NetBillAmount', 'NetAmount', 'TotalNetAmount', 'netBillAmount', 'netAmount'],
    0,
  );

  return {
    totalBillAmount,
    totalGrossAmount,
    totalDiscount,
    totalAddDiscount: pickNum(
      r,
      ['AddDiscAmount', 'TotalAddDiscount', 'TotalAdditionalDiscount', 'AdditionalDiscount', 'addDiscountAmount', 'totalAddDiscount'],
      0,
    ),
    netBillAmount,
  };
}

function parseMetricsFromUnknown(parsed: unknown): ConsolidatedBillSummaryMetrics | null {
  if (parsed == null) return null;
  if (Array.isArray(parsed) && parsed.length > 0) {
    const first = parsed[0];
    if (isPlainRecord(first)) return parseMetricsFromRow(first);
    return null;
  }
  if (isPlainRecord(parsed)) return parseMetricsFromRow(parsed);
  return null;
}

export type ConsolidatedBillSummaryListParams = {
  page: number;
  pageSize: number;
  search: string;
  advancedFilters: ConsolidatedBillSummaryAdvancedFilters;
};

export async function fetchConsolidatedBillSummaryInitialRecords(
  params: ConsolidatedBillSummaryListParams,
  signal?: AbortSignal,
): Promise<{ rows: ConsolidatedBillSummaryRow[]; totalCount: number; error?: string }> {
  const { page, pageSize, search, advancedFilters } = params;
  const safePage = Math.max(1, page);
  const limit = Math.max(1, pageSize);
  const upto = (safePage - 1) * limit;
  // NOTE: Backend expects 'getInitialRecords' for details/list fetching.
  const body: Record<string, unknown> = { action: 'getInitialRecords', limit, upto };
  attachConsolidatedBillSummaryFilterPayload(body, search, advancedFilters);

  const { data, error } = await postToWorkflow<any[]>(
    CONSOLIDATED_BILL_SUMMARY_WORKFLOW_ID,
    body,
    signal,
  );

  if (error) return { rows: [], totalCount: 0, error };
  if (!data || !Array.isArray(data) || data.length === 0) return { rows: [], totalCount: 0 };
  if ((data[0] as { status?: string } | undefined)?.status === '304') {
    return { rows: [], totalCount: 0, error: 'Authentication required' };
  }

  const first = data[0];
  const raw = first?.response ?? first?.out ?? first?.Out ?? first?.ConsolidatedBillSummary;
  if (raw == null || raw === '') {
    // try direct array mapping if response is directly in data
    if (first && !first.response && !first.ConsolidatedBillSummary && (first.id || first.WorkOrder_GDID || first.Deal_GDID)) {
      const directRows = data.map((r, i) => mapWorkflowRowToConsolidatedBillSummary(r, i));
      return { rows: directRows, totalCount: estimateTotal(directRows.length, safePage, limit) };
    }
    return { rows: [], totalCount: 0 };
  }
  
  const totalFromEnvelope = pickTotalFromEnvelope(first);
  try {
    const { rows, totalFromResponse } = parseDetailsRows(String(raw));
    return { rows, totalCount: estimateTotal(rows.length, safePage, limit, totalFromResponse ?? totalFromEnvelope) };
  } catch (e) {
    console.error('Consolidated bill summary: parse response failed', e);
    return { rows: [], totalCount: 0, error: 'Invalid response' };
  }
}

export async function fetchConsolidatedBillSummarySummary(
  params: Pick<ConsolidatedBillSummaryListParams, 'search' | 'advancedFilters'>,
  signal?: AbortSignal,
): Promise<{ metrics: ConsolidatedBillSummaryMetrics; error?: string }> {
  const { search, advancedFilters } = params;
  const body: Record<string, unknown> = { action: 'getConsolidatedBillSummarySummary' };
  attachConsolidatedBillSummaryFilterPayload(body, search, advancedFilters);

  if (typeof body.InvoiceID === 'string') {
    body.InvoiceID = body.InvoiceID.split(',').join('_vizcomma_');
  }
  if (typeof body.Name === 'string') {
    body.Name = body.Name.split(',').join('_vizcomma_');
  }
  if (typeof body.Deal_GDID === 'string') {
    body.Deal_GDID = body.Deal_GDID.split(',').join('_vizcomma_');
  }
  if (typeof body.ConsolidateBillNumber === 'string') {
    body.ConsolidateBillNumber = body.ConsolidateBillNumber.split(',').join('_vizcomma_');
  }

  const { data, error } = await postToWorkflow<any[]>(
    CONSOLIDATED_BILL_SUMMARY_WORKFLOW_ID,
    body,
    signal,
  );

  if (error) return { metrics: emptyConsolidatedBillSummaryMetrics(), error };
  if (!data || !Array.isArray(data) || data.length === 0) return { metrics: emptyConsolidatedBillSummaryMetrics() };
  if ((data[0] as { status?: string } | undefined)?.status === '304') {
    return { metrics: emptyConsolidatedBillSummaryMetrics(), error: 'Authentication required' };
  }

  const row0 = data[0] as Record<string, unknown>;
  try {
    const raw = row0.response ?? row0.out ?? row0.Out ?? row0.ConsolidatedBillSummarySummary;
    if (raw != null) {
      const parsedObj = typeof raw === 'string' ? (raw.trim() ? JSON.parse(raw) : null) : raw;
      const parsed = parseMetricsFromUnknown(parsedObj);
      if (parsed) return { metrics: parsed };
    }
    return { metrics: parseMetricsFromRow(row0) };
  } catch (e) {
    console.error('Consolidated bill summary: parse failed', e);
    return { metrics: emptyConsolidatedBillSummaryMetrics(), error: 'Invalid response' };
  }
}
