import { postToWorkflow } from '@/lib/api';
import { stripPatientTitlePrefix, parsePatientNameComponents } from '@/lib/patientDisplay';
import {
  WORK_ORDER_SUMMARY_WORKFLOW_ID,
  patientSummaryNameToGdidCache,
} from '@/lib/workOrderSummaryWorkflow';
import {
  billDateToPayloadFormatDdMmYyyy,
  billDateToPayloadFormatMmDdYyyy,
  parseCommaSeparatedWorkflowNames,
} from '@/lib/pharmacySalesSummaryWorkflow';
import type { WorkOrderDetailsAdvancedFilters } from '@/components/reports/WorkOrderDetailsFilterDialog';

export type WorkOrderDetailsRow = {
  id: string;
  workOrderId: string;
  appointmentId: string;
  appointmentType: 'Outpatient' | 'Inpatient' | 'Emergency' | 'Daycare' | 'Follow-up';
  billNo: string;
  billDate: string;
  patientId: string;
  patientName: string;
  doctor: string;
  quantity: number;
  product: string;
  type: 'Service' | 'Lab Test' | 'Pharmacy' | 'Package';
  category: string;
  serviceDate: string;
  rate: number;
  totalAmount: number;
  discountPct: number;
  discountAmount: number;
  netAmount: number;
  organizationGdid: string;
};

export function aggregateWorkOrderDetails(rows: readonly WorkOrderDetailsRow[]) {
  const totalBillAmount = rows.reduce((s, r) => s + r.totalAmount, 0);
  const totalDiscount = rows.reduce((s, r) => s + r.discountAmount, 0);
  const totalAddDiscount = 0;
  const netBillAmount = rows.reduce((s, r) => s + r.netAmount, 0);
  return { totalBillAmount, totalDiscount, totalAddDiscount, netBillAmount };
}

export type WorkOrderDetailsMetrics = ReturnType<typeof aggregateWorkOrderDetails>;

export const emptyWorkOrderDetailsMetrics = (): WorkOrderDetailsMetrics => ({
  totalBillAmount: 0,
  totalDiscount: 0,
  totalAddDiscount: 0,
  netBillAmount: 0,
});

export const WORK_ORDER_DETAILS_WORKFLOW_ID = WORK_ORDER_SUMMARY_WORKFLOW_ID;

export const WO_DETAILS_ADVANCED_COLUMN_KEYS: Record<
  Exclude<keyof WorkOrderDetailsAdvancedFilters, 'billDateFrom' | 'billDateTo' | 'patientGdid'>,
  string
> = {
  workOrderId: 'WorkOrder_GDID',
  appointmentId: 'Deal_GDID',
  appointmentType: 'AppointmentType',
  patientId: 'Patient_GDID',
  patientName: 'Name',
  category: 'Category',
  product: 'ItemName',
  billNo: 'InvoiceNumber',
  doctor: 'RefferedBy_NetworkName',
  type: 'ItemType',
};

const WO_DETAILS_LIST_SEARCH_WF_KEY = 'searchParams';
const WO_DETAILS_DATE_FROM_WF_KEY = 'invoiceDateFrom';
const WO_DETAILS_DATE_TO_WF_KEY = 'invoiceDateTo';

const WO_DETAILS_FILTER_COL_ALIAS: Record<string, string> = {
  [WO_DETAILS_LIST_SEARCH_WF_KEY]: 'searchparamscol',
  [WO_DETAILS_ADVANCED_COLUMN_KEYS.workOrderId]: 'workordergdidcol',
  [WO_DETAILS_ADVANCED_COLUMN_KEYS.appointmentId]: 'dealgdidcol',
  [WO_DETAILS_ADVANCED_COLUMN_KEYS.appointmentType]: 'appointmenttypecol',
  [WO_DETAILS_ADVANCED_COLUMN_KEYS.patientId]: 'patientgdidcol',
  [WO_DETAILS_ADVANCED_COLUMN_KEYS.patientName]: 'patientcol',
  Title: 'titlecol',
  Firstname: 'firstnamecol',
  Surname: 'surnamecol',
  [WO_DETAILS_ADVANCED_COLUMN_KEYS.category]: 'categorycol',
  [WO_DETAILS_ADVANCED_COLUMN_KEYS.product]: 'productcol',
  [WO_DETAILS_ADVANCED_COLUMN_KEYS.billNo]: 'invoicenumbercol',
  [WO_DETAILS_ADVANCED_COLUMN_KEYS.doctor]: 'networknamecol',
  [WO_DETAILS_ADVANCED_COLUMN_KEYS.type]: 'typecol',
  [WO_DETAILS_DATE_FROM_WF_KEY]: 'invoicedatefromcol',
  [WO_DETAILS_DATE_TO_WF_KEY]: 'invoicedatetocol',
};

function setWoDetailsFilterFieldWithColAlias(
  body: Record<string, unknown>,
  columnKey: string,
  value: string | number | boolean,
): void {
  body[columnKey] = value;
  const alias = WO_DETAILS_FILTER_COL_ALIAS[columnKey];
  if (!alias) return;
  body[alias] =
    columnKey === WO_DETAILS_DATE_FROM_WF_KEY || columnKey === WO_DETAILS_DATE_TO_WF_KEY
      ? 'InvoiceDate'
      : columnKey === WO_DETAILS_ADVANCED_COLUMN_KEYS.patientName
        ? 'Patient_GDID'
        : columnKey;
}

export function hasAnyWorkOrderDetailsFilter(
  listSearch: string,
  advanced: WorkOrderDetailsAdvancedFilters,
): boolean {
  if (listSearch.trim() !== '') return true;
  return Object.entries(advanced).some(([k, v]) => k !== 'patientGdid' && String(v).trim() !== '');
}

export function appendWorkOrderDetailsFiltersToBody(
  body: Record<string, unknown>,
  listSearch: string,
  advanced: WorkOrderDetailsAdvancedFilters,
  detailsDateStyle: 'ddMmYyyy' | 'mmDdYyyy' = 'ddMmYyyy',
): void {
  if (!hasAnyWorkOrderDetailsFilter(listSearch, advanced)) return;

  const q = listSearch.trim();
  if (q) {
    setWoDetailsFilterFieldWithColAlias(body, WO_DETAILS_LIST_SEARCH_WF_KEY, q);
  }

  (Object.keys(WO_DETAILS_ADVANCED_COLUMN_KEYS) as (keyof typeof WO_DETAILS_ADVANCED_COLUMN_KEYS)[]).forEach(
    (k) => {
      const v = String(advanced[k] ?? '').trim();
      if (v === '') return;
      const columnKey = WO_DETAILS_ADVANCED_COLUMN_KEYS[k];

      if (k === 'patientName') {
        const gdid =
          (advanced.patientGdid && String(advanced.patientGdid).trim() !== '0'
            ? String(advanced.patientGdid).trim()
            : '') ||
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
    setWoDetailsFilterFieldWithColAlias(body, WO_DETAILS_DATE_FROM_WF_KEY, fmtDate(fromD));
  }
  if (toD) {
    setWoDetailsFilterFieldWithColAlias(body, WO_DETAILS_DATE_TO_WF_KEY, fmtDate(toD));
  }
}

export function attachWorkOrderDetailsFilterPayload(
  body: Record<string, unknown>,
  listSearch: string,
  advanced: WorkOrderDetailsAdvancedFilters,
  detailsDateStyle: 'ddMmYyyy' | 'mmDdYyyy' = 'ddMmYyyy',
): void {
  body.isFilterApplied = String(hasAnyWorkOrderDetailsFilter(listSearch, advanced));
  appendWorkOrderDetailsFiltersToBody(body, listSearch, advanced, detailsDateStyle);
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

export const patientDetailsNameToGdidCache = new Map<string, string>();

function parseWorkOrderDetailsNames(raw: unknown): Array<{ label: string; value: string; gdid?: string }> {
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
        const cachedGdid = patientDetailsNameToGdidCache.get(lower) || patientSummaryNameToGdidCache.get(lower);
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
        const knownKeys = [
          'Category',
          'Product',
          'ProductName',
          'Doctor',
          'DoctorName',
          'DoctorType',
          'Type',
          'ItemName',
          'RefferedBy_NetworkName',
          'ItemType',
        ];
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
          patientDetailsNameToGdidCache.set(key, validGdid);
          patientDetailsNameToGdidCache.set(key.replace(/\s+/g, ' '), validGdid);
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
      WORK_ORDER_DETAILS_WORKFLOW_ID,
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
      const directNames = parseWorkOrderDetailsNames(data);
      if (directNames.length > 0) return { names: directNames };
    }

    // 2. Candidate keys
    const keysToCheck = [...keyCandidates, 'Values', 'values', 'response', 'Response'];
    for (const key of keysToCheck) {
      if (row[key] != null) {
        const names = parseWorkOrderDetailsNames(row[key]);
        if (names.length > 0) return { names };
      }
    }

    // 3. Fallback: Check other keys and grab the first one that has data, ignoring common metadata keys
    for (const [k, v] of Object.entries(row)) {
      if (!IGNORED_METADATA_KEYS.has(k.toLowerCase()) && v != null) {
        const names = parseWorkOrderDetailsNames(v);
        if (names.length > 0) return { names };
      }
    }
  }

  return { names: [], error: lastError };
}

export async function fetchWorkOrderDetailsPatientNames(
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

export async function fetchWorkOrderDetailsCategoryNames(
  searchQuery: string,
  signal?: AbortSignal,
): Promise<{ names: any[]; error?: string }> {
  return fetchNamesForAction('getCategoryNames', searchQuery, ['CategoryNames', 'categoryNames', 'Categories', 'categories'], signal);
}

export async function fetchWorkOrderDetailsProductNames(
  searchQuery: string,
  signal?: AbortSignal,
): Promise<{ names: any[]; error?: string }> {
  return fetchNamesForAction('getProductNames', searchQuery, ['ProductNames', 'productNames', 'Products', 'products'], signal);
}

export async function fetchWorkOrderDetailsDoctorNames(
  searchQuery: string,
  signal?: AbortSignal,
): Promise<{ names: any[]; error?: string }> {
  return fetchNamesForAction('getDetailsDoctorNames', searchQuery, ['DoctorNames', 'doctorNames', 'Doctors', 'doctors'], signal);
}

export async function fetchWorkOrderDetailsTypeNames(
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

export function mapWorkflowRowToWorkOrderDetails(r: Record<string, unknown>, idx = 0): WorkOrderDetailsRow {
  const patientTitle = pickStr(r, ['Title', 'PatientTitle'], '').trim();
  const patientNameCore = pickStr(r, ['Name', 'PatientName', 'patientName'], '').trim();
  const patientSurname = pickStr(r, ['Surname', 'PatientSurname'], '').trim();
  const explicitFullName = pickStr(r, ['PatientFullName', 'patientFullName', 'FullName', 'fullName'], '').trim();
  const partsName = [patientTitle, patientNameCore, patientSurname].filter(Boolean).join(' ').trim();
  let patientFullName = '—';
  if (patientNameCore || patientSurname) {
    patientFullName = partsName;
  } else if (explicitFullName) {
    patientFullName = explicitFullName;
  } else if (partsName) {
    patientFullName = partsName;
  }
  
  const referredDoctor = [
    pickStr(r, ['RefferedBy_NetworkTitle', 'NetworkTitle'], '').trim(),
    pickStr(r, ['RefferedBy_NetworkName', 'NetworkName'], '').trim(),
    pickStr(r, ['RefferedBy_NetworkSurname', 'NetworkSurname'], '').trim(),
  ]
    .filter(Boolean)
    .join(' ')
    .trim();

  const createdDoctor = [
    pickStr(r, ['CreatedBy_NetworkTitle'], '').trim(),
    pickStr(r, ['CreatedBy_NetworkName'], '').trim(),
    pickStr(r, ['CreatedBy_NetworkSurname'], '').trim(),
  ]
    .filter(Boolean)
    .join(' ')
    .trim();

  const id = pickStr(r, ['rowID', 'RowID', 'LineItem_GDID', 'id']) || `wod-${idx}`;

  return {
    id,
    workOrderId: pickStr(r, ['WorkOrder_GDID', 'WorkOrderID', 'workOrderId'], '—'),
    appointmentId: pickStr(r, ['Deal_GDID', 'AppointmentID', 'appointmentId'], '—'),
    appointmentType: pickStr(r, ['AppointmentType', 'appointmentType'], 'Outpatient') as any,
    billNo: pickStr(r, ['InvoiceNumber', 'BillNo', 'billNo'], '—'),
    billDate: pickStr(r, ['OrderDateTime', 'InvoiceDate', 'BillDate', 'billDate', 'RequestedOn', 'CreatedOn'], '—'),
    patientId: pickStr(r, ['Patient_GDID', 'PatientID', 'patientId'], '—'),
    patientName: patientFullName,
    doctor:
      referredDoctor ||
      createdDoctor ||
      pickStr(r, ['DoctorName', 'Doctor', 'doctor', 'NetworkName', 'CreatedBy_NetworkName'], '—'),
    quantity: pickNum(r, ['Quantity', 'Qty', 'quantity'], 0),
    product: pickStr(r, ['ProductName', 'Product', 'ItemName', 'Name', 'product'], '—'),
    type: pickStr(r, ['ItemType', 'Type', 'type'], 'Service') as any,
    category: pickStr(r, ['Category', 'category'], '—'),
    serviceDate: pickStr(r, ['OrderDateTime', 'ServiceDate', 'serviceDate', 'RequestedOn', 'CreatedOn'], '—'),
    rate: pickNum(r, ['ItemPrice', 'Rate', 'rate', 'Price', 'price'], 0),
    totalAmount: pickNum(r, ['ItemAmount', 'NetAmount', 'Total', 'NetAmt', 'totalAmount'], 0),
    discountPct: pickNum(r, ['Discount', 'DiscountPercent', 'DiscPct', 'discountPct'], 0),
    discountAmount: pickNum(r, ['DiscountAmount', 'DiscAmt', 'discountAmount'], 0),
    netAmount: pickNum(r, ['TotalAmount', 'Amount', 'netAmount'], 0),
    organizationGdid: pickStr(r, ['Organization_GDID', 'OrganizationGDID', 'organizationGdid'], ''),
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

function parseDetailsRows(raw: string): { rows: WorkOrderDetailsRow[]; totalFromResponse?: number } {
  const parsed: unknown = JSON.parse(raw);
  if (Array.isArray(parsed)) {
    const totalFromResponse = pickTotalFromEnvelope(null, parsed);
    return {
      rows: parsed.map((row, idx) => mapWorkflowRowToWorkOrderDetails(row as Record<string, unknown>, idx)),
      totalFromResponse,
    };
  }
  if (isPlainRecord(parsed)) {
    const totalFromResponse = pickTotalFromEnvelope(parsed);
    const list = parsed.data ?? parsed.rows ?? parsed.list ?? parsed.Records ?? parsed.records;
    if (Array.isArray(list)) {
      return {
        rows: (list as Record<string, unknown>[]).map((row, idx) => mapWorkflowRowToWorkOrderDetails(row, idx)),
        totalFromResponse,
      };
    }
  }
  return { rows: [] };
}

function parseMetricsFromRow(r: Record<string, unknown>): WorkOrderDetailsMetrics {
  return {
    totalBillAmount: pickNum(
      r,
      ['Subtotal', 'TotalPrice', 'TotalBillAmount', 'BillAmount', 'TotalAmount', 'totalBillAmount'],
      0,
    ),
    totalDiscount: pickNum(r, ['TotalItemDiscount', 'TotalDiscount', 'DiscountAmount', 'totalDiscount'], 0),
    totalAddDiscount: pickNum(
      r,
      ['AddDiscAmount', 'TotalAddDiscount', 'TotalAdditionalDiscount', 'AdditionalDiscount', 'addDiscountAmount', 'totalAddDiscount'],
      0,
    ),
    netBillAmount: pickNum(r, ['NetBillAmount', 'NetAmount', 'TotalAmount', 'netBillAmount'], 0),
  };
}

function parseMetricsFromUnknown(parsed: unknown): WorkOrderDetailsMetrics | null {
  if (parsed == null) return null;
  if (Array.isArray(parsed) && parsed.length > 0) {
    const first = parsed[0];
    if (isPlainRecord(first)) return parseMetricsFromRow(first);
    return null;
  }
  if (isPlainRecord(parsed)) return parseMetricsFromRow(parsed);
  return null;
}

export type WorkOrderDetailsListParams = {
  page: number;
  pageSize: number;
  search: string;
  advancedFilters: WorkOrderDetailsAdvancedFilters;
};

export async function fetchWorkOrderDetailsInitialRecords(
  params: WorkOrderDetailsListParams,
  signal?: AbortSignal,
): Promise<{ rows: WorkOrderDetailsRow[]; totalCount: number; error?: string }> {
  const { page, pageSize, search, advancedFilters } = params;
  const safePage = Math.max(1, page);
  const limit = Math.max(1, pageSize);
  const upto = (safePage - 1) * limit;
  // NOTE: Given 'action: getWorkOrderDetails' as assumption based on user saying "use same workflow id".
  // If the backend expects 'getInitialRecords' for details, this might need to change or an additional flag sent.
  // Many 'getXXXDetails' use 'action: getSaleDetailsInitialRecords' or similar. Assuming 'getWorkOrderDetails'.
  const body: Record<string, unknown> = { action: 'getWorkOrderDetails', limit, upto };
  attachWorkOrderDetailsFilterPayload(body, search, advancedFilters);

  const { data, error } = await postToWorkflow<any[]>(
    WORK_ORDER_DETAILS_WORKFLOW_ID,
    body,
    signal,
  );

  if (error) return { rows: [], totalCount: 0, error };
  if (!data || !Array.isArray(data) || data.length === 0) return { rows: [], totalCount: 0 };
  if ((data[0] as { status?: string } | undefined)?.status === '304') {
    return { rows: [], totalCount: 0, error: 'Authentication required' };
  }

  const first = data[0];
  const raw = first?.response ?? first?.out ?? first?.Out ?? first?.WorkOrderDetails;
  if (raw == null || raw === '') {
    // try direct array mapping if response is directly in data
    if (first && !first.response && !first.WorkOrderDetails && (first.id || first.WorkOrder_GDID || first.Deal_GDID)) {
      const directRows = data.map((r, i) => mapWorkflowRowToWorkOrderDetails(r, i));
      return { rows: directRows, totalCount: estimateTotal(directRows.length, safePage, limit) };
    }
    return { rows: [], totalCount: 0 };
  }
  
  const totalFromEnvelope = pickTotalFromEnvelope(first);
  try {
    const { rows, totalFromResponse } = parseDetailsRows(String(raw));
    return { rows, totalCount: estimateTotal(rows.length, safePage, limit, totalFromResponse ?? totalFromEnvelope) };
  } catch (e) {
    console.error('Work order details: parse response failed', e);
    return { rows: [], totalCount: 0, error: 'Invalid response' };
  }
}

export async function fetchWorkOrderDetailsSummary(
  params: Pick<WorkOrderDetailsListParams, 'search' | 'advancedFilters'>,
  signal?: AbortSignal,
): Promise<{ metrics: WorkOrderDetailsMetrics; error?: string }> {
  const { search, advancedFilters } = params;
  const body: Record<string, unknown> = { action: 'getWorkOrderDetailsSummary' };
  attachWorkOrderDetailsFilterPayload(body, search, advancedFilters);

  if (typeof body.ItemType === 'string') {
    body.ItemType = body.ItemType.split(',').join('_vizcomma_');
  }
  if (typeof body.RefferedBy_NetworkName === 'string') {
    body.RefferedBy_NetworkName = body.RefferedBy_NetworkName.split(',').join('_vizcomma_');
  }
  if (typeof body.InvoiceNumber === 'string') {
    body.InvoiceNumber = body.InvoiceNumber.split(',').join('_vizcomma_');
  }
  if (typeof body.ItemName === 'string') {
    body.ItemName = body.ItemName.split(',').join('_vizcomma_');
  }
  if (typeof body.Category === 'string') {
    body.Category = body.Category.split(',').join('_vizcomma_');
  }
  if (typeof body.Name === 'string') {
    body.Name = body.Name.split(',').join('_vizcomma_');
  }
  if (typeof body.Patient_GDID === 'string') {
    body.Patient_GDID = body.Patient_GDID.split(',').join('_vizcomma_');
  }
  if (typeof body.Deal_GDID === 'string') {
    body.Deal_GDID = body.Deal_GDID.split(',').join('_vizcomma_');
  }
  if (typeof body.WorkOrder_GDID === 'string') {
    body.WorkOrder_GDID = body.WorkOrder_GDID.split(',').join('_vizcomma_');
  }

  const { data, error } = await postToWorkflow<any[]>(
    WORK_ORDER_DETAILS_WORKFLOW_ID,
    body,
    signal,
  );

  if (error) return { metrics: emptyWorkOrderDetailsMetrics(), error };
  if (!data || !Array.isArray(data) || data.length === 0) return { metrics: emptyWorkOrderDetailsMetrics() };
  if ((data[0] as { status?: string } | undefined)?.status === '304') {
    return { metrics: emptyWorkOrderDetailsMetrics(), error: 'Authentication required' };
  }

  const row0 = data[0] as Record<string, unknown>;
  try {
    const raw = row0.response ?? row0.out ?? row0.Out ?? row0.WorkOrderDetailsSummary;
    if (raw != null && String(raw).trim() !== '') {
      const parsed = parseMetricsFromUnknown(JSON.parse(String(raw)));
      if (parsed) return { metrics: parsed };
    }
    return { metrics: parseMetricsFromRow(row0) };
  } catch (e) {
    console.error('Work order details summary: parse failed', e);
    return { metrics: emptyWorkOrderDetailsMetrics(), error: 'Invalid response' };
  }
}
