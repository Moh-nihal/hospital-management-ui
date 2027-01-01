import { postToWorkflow } from '@/lib/api';
import { parsePatientNameComponents, stripPatientTitlePrefix } from '@/lib/patientDisplay';
import { billDateToPayloadFormatDdMmYyyy } from '@/lib/pharmacySalesSummaryWorkflow';
import { countNonEmptyStringRecord } from '@/lib/utils';
import type {
  PaymentCollectionRow,
  PaymentCollectionSummary,
  PaymentRequestRow,
  PaymentRequestSummary,
} from '@/lib/paymentReportTypes';
import { parseCommaSeparatedWorkflowNames } from '@/lib/pharmacySalesSummaryWorkflow';

export const PAYMENT_REPORT_WORKFLOW_ID = 'wf-paymentsummary';

export const PAYMENT_REPORT_ACTION_GET_REQUEST_LIST = 'getPaymentRequest';
export const PAYMENT_REPORT_ACTION_GET_REQUEST_SUMMARY = 'getPaymentRequestSummary';
export const PAYMENT_REPORT_ACTION_GET_COLLECTION_LIST = 'getPaymentCollection';
export const PAYMENT_REPORT_ACTION_GET_COLLECTION_SUMMARY = 'getPaymentCollectionSummary';
export const PAYMENT_REQUEST_EXPORT_PAGE_SIZE = 999;
export const PAYMENT_COLLECTION_EXPORT_PAGE_SIZE = 999;

const PAYMENT_REQUEST_LIST_ACTION_CANDIDATES = [
  PAYMENT_REPORT_ACTION_GET_REQUEST_LIST,
  'getInitialRecords',
] as const;
const PAYMENT_REQUEST_SUMMARY_ACTION_CANDIDATES = [
  PAYMENT_REPORT_ACTION_GET_REQUEST_SUMMARY,
  'getSummary',
] as const;
const PAYMENT_COLLECTION_LIST_ACTION_CANDIDATES = [
  PAYMENT_REPORT_ACTION_GET_COLLECTION_LIST,
  'getInitialRecordsCollection',
] as const;
const PAYMENT_COLLECTION_SUMMARY_ACTION_CANDIDATES = [
  PAYMENT_REPORT_ACTION_GET_COLLECTION_SUMMARY,
  'getSummaryCollection',
] as const;
export const PAYMENT_REPORT_ACTION_GET_PATIENT_NAMES_SUMMARY = 'getPatientNamesSummary';
const PAYMENT_PATIENT_NAMES_ACTION_CANDIDATES = [
  PAYMENT_REPORT_ACTION_GET_PATIENT_NAMES_SUMMARY,
  'getPatientNames',
  'getPaymentRequest',
] as const;

export type PaymentRequestAdvancedFilters = {
  billNo: string;
  section: string;
  referenceId: string;
  patientName: string;
  billDateFrom: string;
  billDateTo: string;
  appointmentType: string;
  paymentStatus: string;
  ipOpNumber: string;
};

export type PaymentCollectionAdvancedFilters = {
  patientName: string;
  section: string;
  ipOpNumber: string;
  appointmentType: string;
  billNo: string;
  receiptDateFrom: string;
  receiptDateTo: string;
};

export function emptyPaymentRequestAdvancedFilters(): PaymentRequestAdvancedFilters {
  return {
    billNo: '',
    section: '',
    referenceId: '',
    patientName: '',
    billDateFrom: '',
    billDateTo: '',
    appointmentType: '',
    paymentStatus: '',
    ipOpNumber: '',
  };
}

export function emptyPaymentCollectionAdvancedFilters(): PaymentCollectionAdvancedFilters {
  return {
    patientName: '',
    section: '',
    ipOpNumber: '',
    appointmentType: '',
    billNo: '',
    receiptDateFrom: '',
    receiptDateTo: '',
  };
}

/** ReferenceType / Section filter options (legacy reference list). */
export const PAYMENT_REPORT_SECTION_SUGGESTIONS = [
  'SaleID',
  'AdvancePayment',
  'WorkOrder',
  'Sales Return',
  'Purchase Return',
  'Consolidate',
] as const;

export type PaymentSectionOption = { label: string; value: string };

/** Section filter options with user-friendly display labels while preserving API payload values. */
export const PAYMENT_REPORT_SECTION_OPTIONS: readonly PaymentSectionOption[] = [
  { label: 'Pharmacy', value: 'SaleID' },
  { label: 'AdvancePayment', value: 'AdvancePayment' },
  { label: 'WorkOrder', value: 'WorkOrder' },
  { label: 'Sales Return', value: 'Sales Return' },
  { label: 'Purchase Return', value: 'Purchase Return' },
  { label: 'Consolidated Bill', value: 'Consolidate' },
] as const;

export function formatPaymentSectionDisplay(val: string): string {
  if (!val) return '';
  const trimmed = val.trim();
  if (trimmed.includes(',')) {
    return trimmed
      .split(',')
      .map((item) => {
        const itemTrimmed = item.trim();
        const match = PAYMENT_REPORT_SECTION_OPTIONS.find(
          (opt) =>
            opt.value.toLowerCase() === itemTrimmed.toLowerCase() ||
            opt.label.toLowerCase() === itemTrimmed.toLowerCase(),
        );
        return match ? match.label : itemTrimmed;
      })
      .filter(Boolean)
      .join(', ');
  }
  const match = PAYMENT_REPORT_SECTION_OPTIONS.find(
    (opt) =>
      opt.value.toLowerCase() === trimmed.toLowerCase() ||
      opt.label.toLowerCase() === trimmed.toLowerCase(),
  );
  return match ? match.label : val;
}

export function mapPaymentSectionInputToValue(input: string): string {
  if (!input) return '';
  const trimmed = input.trim();
  if (trimmed.includes(',')) {
    return trimmed
      .split(',')
      .map((item) => {
        const itemTrimmed = item.trim();
        const match = PAYMENT_REPORT_SECTION_OPTIONS.find(
          (opt) =>
            opt.label.toLowerCase() === itemTrimmed.toLowerCase() ||
            opt.value.toLowerCase() === itemTrimmed.toLowerCase(),
        );
        return match ? match.value : itemTrimmed;
      })
      .filter(Boolean)
      .join(',');
  }
  const match = PAYMENT_REPORT_SECTION_OPTIONS.find(
    (opt) =>
      opt.label.toLowerCase() === trimmed.toLowerCase() ||
      opt.value.toLowerCase() === trimmed.toLowerCase(),
  );
  return match ? match.value : trimmed;
}

export function countPaymentRequestAppliedFilters(f: PaymentRequestAdvancedFilters): number {
  return countNonEmptyStringRecord(f as Record<string, string>);
}

export function countPaymentCollectionAppliedFilters(f: PaymentCollectionAdvancedFilters): number {
  return countNonEmptyStringRecord(f as Record<string, string>);
}

type WorkflowEnvelope = {
  response?: string;
  status?: string;
} & Record<string, unknown>;

function isPlainRecord(x: unknown): x is Record<string, unknown> {
  return x != null && typeof x === 'object' && !Array.isArray(x);
}

function firstFiniteNumber(obj: Record<string, unknown>, keys: string[]): number {
  for (const key of keys) {
    if (!(key in obj)) continue;
    const raw = obj[key];
    if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
    const parsed = parseFloat(String(raw ?? ''));
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
}

function firstNonEmptyString(obj: Record<string, unknown>, keys: readonly string[]): string | undefined {
  for (const key of keys) {
    if (!(key in obj)) continue;
    const raw = obj[key];
    if (raw == null) continue;
    const str = String(raw).trim();
    if (str !== '' && str !== '—' && str !== '-') return str;
  }
  return undefined;
}

function parseUnknownJson(raw: unknown): unknown {
  if (typeof raw !== 'string') return raw;
  const t = raw.trim();
  if (!t) return null;
  try {
    return JSON.parse(t);
  } catch {
    return null;
  }
}

function parseEnvelopePayload(envelope: Record<string, unknown>, keys: readonly string[]): unknown {
  for (const key of keys) {
    const parsed = parseUnknownJson(envelope[key]);
    if (parsed != null) return parsed;
  }
  return parseUnknownJson(envelope.response);
}

function parseSummaryFromEnvelopeRow(
  envelope: Record<string, unknown> | undefined,
  payloadKeys: readonly string[],
): unknown {
  if (!envelope) return null;
  const nested = parseEnvelopePayload(envelope, payloadKeys);
  if (nested != null) return nested;
  // Some workflows return summary directly on the first row object.
  return envelope;
}

function extractRowsFromUnknown(parsed: unknown): Record<string, unknown>[] {
  if (Array.isArray(parsed)) {
    return parsed.filter(isPlainRecord);
  }
  if (!isPlainRecord(parsed)) {
    return [];
  }
  const list = parsed.data ?? parsed.rows ?? parsed.list ?? parsed.records ?? parsed.Records ?? parsed.result;
  if (Array.isArray(list)) {
    return list.filter(isPlainRecord);
  }
  return [];
}

function extractTotalFromUnknown(parsed: unknown, envelope?: Record<string, unknown>): number | undefined {
  const keys = [
    'Count', 'count', 'TotalRecords', 'totalCount', 'TotalCount', 'recordCount', 'RecordCount',
    'TotalRowCount', 'RowCount', 'total_records', 'total_count', 'Total', 'total'
  ];
  const candidates: unknown[] = [envelope, parsed];
  if (Array.isArray(parsed) && parsed.length > 0) {
    candidates.push(parsed[0]);
  }
  if (envelope != null && typeof envelope === 'object') {
    for (const val of Object.values(envelope)) {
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

function estimateTotal(pageLen: number, page: number, pageSize: number, explicit?: number): number {
  if (explicit != null) return Math.max(0, explicit);
  if (pageLen < pageSize) return (page - 1) * pageSize + pageLen;
  if (pageLen > 0) return page * pageSize + 1;
  return 0;
}

function setFilterFieldWithColAlias(
  body: Record<string, unknown>,
  wfKey: string,
  value: string,
  colAlias?: string,
): void {
  const v = String(value ?? '').trim();
  if (!v) return;
  body[wfKey] = v;
  if (colAlias) body[colAlias] = wfKey;
}

function attachPaymentRequestFilterPayload(
  body: Record<string, unknown>,
  search: string,
  f: PaymentRequestAdvancedFilters,
): void {
  const has =
    search.trim() !== '' ||
    f.billNo.trim() !== '' ||
    f.section.trim() !== '' ||
    f.referenceId.trim() !== '' ||
    f.patientName.trim() !== '' ||
    f.billDateFrom.trim() !== '' ||
    f.billDateTo.trim() !== '' ||
    f.appointmentType.trim() !== '' ||
    f.paymentStatus.trim() !== '' ||
    f.ipOpNumber.trim() !== '';
  body.isFilterApplied = String(has);
  if (!has) return;

  if (search.trim()) {
    setFilterFieldWithColAlias(body, 'searchParams', search, 'searchparamscol');
  }
  setFilterFieldWithColAlias(body, 'Payment_GDID', f.billNo, 'payment_gdidcol');
  setFilterFieldWithColAlias(body, 'ReferenceType', f.section, 'referencetypecol');
  setFilterFieldWithColAlias(body, 'ReferenceID', f.referenceId, 'referenceidcol');
  if (f.patientName.trim()) {
    const { title, firstname, surname } = parsePatientNameComponents(f.patientName);
    if (title) setFilterFieldWithColAlias(body, 'Title', title, 'titlecol');
    if (firstname) setFilterFieldWithColAlias(body, 'FirstName', firstname);
    if (surname) setFilterFieldWithColAlias(body, 'Surname', surname, 'surnamecol');
    setFilterFieldWithColAlias(body, 'FirstName', f.patientName);
    body.firstnamecol = 'PatientFullName';
  }
  setFilterFieldWithColAlias(body, 'AppointmentType', f.appointmentType, 'appointmenttypecol');
  setFilterFieldWithColAlias(body, 'PaymentStatus', f.paymentStatus, 'paymentstatuscol');
  setFilterFieldWithColAlias(body, 'IPNumber', f.ipOpNumber, 'ipnumbercol');

  const from = f.billDateFrom.trim();
  const to = f.billDateTo.trim();
  if (from) {
    body.CreatedOnFrom = `${billDateToPayloadFormatDdMmYyyy(from)} 00:00:00`;
    body.createdonfromcol = 'CreatedOn';
  }
  if (to) {
    body.CreatedOnTo = `${billDateToPayloadFormatDdMmYyyy(to)} 23:59:59`;
    body.createdontocol = 'CreatedOn';
  }
}

function attachPaymentCollectionFilterPayload(
  body: Record<string, unknown>,
  search: string,
  f: PaymentCollectionAdvancedFilters,
): void {
  const has =
    search.trim() !== '' ||
    (f.patientName ?? '').trim() !== '' ||
    f.section.trim() !== '' ||
    f.ipOpNumber.trim() !== '' ||
    f.appointmentType.trim() !== '' ||
    f.billNo.trim() !== '' ||
    f.receiptDateFrom.trim() !== '' ||
    f.receiptDateTo.trim() !== '';
  body.isFilterApplied = String(has);
  if (!has) return;

  if (search.trim()) {
    setFilterFieldWithColAlias(body, 'searchParams', search, 'searchparamscol');
  }
  if (f.patientName?.trim()) {
    body.PatientName = f.patientName.trim();
    body.patientname = 'PatientName';
  }
  setFilterFieldWithColAlias(body, 'ReferenceType', f.section, 'referencetypecol');
  setFilterFieldWithColAlias(body, 'IPNumber', f.ipOpNumber, 'ipnumbercol');
  setFilterFieldWithColAlias(body, 'AppointmentType', f.appointmentType, 'appointmenttypecol');
  setFilterFieldWithColAlias(body, 'Payment_GDID', f.billNo, 'payment_gdidcol');

  const from = f.receiptDateFrom.trim();
  const to = f.receiptDateTo.trim();
  if (from) {
    body.CreatedOnFrom = `${billDateToPayloadFormatDdMmYyyy(from)} 00:00:00`;
    body.createdonfromcol = 'CreatedOn';
  }
  if (to) {
    body.CreatedOnTo = `${billDateToPayloadFormatDdMmYyyy(to)} 23:59:59`;
    body.createdontocol = 'CreatedOn';
  }
}

function parsePaymentReportNames(raw: unknown): any[] {
  if (raw == null) return [];

  let parsedArray: any[] | null = null;
  if (Array.isArray(raw)) {
    parsedArray = raw;
  } else {
    const s = String(raw).trim();
    if (!s) return [];

    if (s.startsWith('[') && s.endsWith(']')) {
      try {
        const parsed = JSON.parse(s);
        if (Array.isArray(parsed)) {
          parsedArray = parsed;
        }
      } catch {
        // Fallback to split
      }
    }
    if (!parsedArray) {
      const splitNames = s.split(',').map((x) => x.trim()).filter(Boolean);
      return Array.from(new Set(splitNames)).map((val) => ({ label: val, value: val }));
    }
  }

  const names = parsedArray
    .map((item: any) => {
      if (typeof item === 'object' && item !== null) {
        const fullFromItem = String(item.PatientFullName || item.FullName || item.PatientName || '').trim();
        if ('Title' in item || 'FirstName' in item || 'Surname' in item || fullFromItem) {
          const title = item.Title || '';
          const name = item.FirstName || '';
          const surname = item.Surname || '';
          const builtName = `${title} ${name} ${surname}`.replace(/\s+/g, ' ').trim();
          const fullName = fullFromItem || builtName;
          return { label: fullName, value: fullName };
        }
        const knownKeys = ['PatientFullName', 'PatientName', 'FullName'];
        for (const k of knownKeys) {
          if (k in item) {
            const val = String(item[k]).trim();
            return { label: val, value: val };
          }
        }
        const stringVals = Object.values(item).filter((v) => typeof v === 'string' && v.trim() !== '');
        if (stringVals.length > 0) {
          const val = String(stringVals[0]).trim();
          return { label: val, value: val };
        }
      }
      const val = String(item?.PatientFullName || item?.FullName || item?.PatientName || item?.FirstName || item || '').trim();
      return { label: val, value: val };
    })
    .filter((opt: any) => opt.value);

  const unique = new Map<string, any>();
  names.forEach((opt: any) => {
    if (!unique.has(opt.label)) {
      unique.set(opt.label, opt);
    }
  });
  return Array.from(unique.values());
}

const IGNORED_NAME_PAYLOAD_KEYS = new Set([
  'status',
  'message',
  'action',
  'rowid',
  'id',
  'count',
  'total',
  'totalcount',
  'totalrecords',
]);

function extractNamesFromResponse(data: Array<Record<string, unknown>>): any[] {
  if (!data.length) return [];
  const row = data[0];

  // 1. If data itself has multiple items or row has direct patient fields
  if (
    data.length > 1 ||
    (data.length === 1 && (row.PatientName || row.PatientFullName || (row.FullName && !row.PatientNames && !row.PatientNamesSummary)))
  ) {
    const direct = parsePaymentReportNames(data);
    if (direct.length > 0) return direct;
  }

  // 2. Candidate keys on row
  const candidateKeys = [
    'PatientNamesSummary',
    'patientNamesSummary',
    'PatientNames',
    'patientNames',
    'Names',
    'names',
    'PaymentCollection',
    'paymentCollection',
    'PaymentRequest',
    'paymentRequest',
    'response',
    'Response',
    'data',
    'result',
  ];

  for (const k of candidateKeys) {
    if (row[k] != null) {
      const parsed = parsePaymentReportNames(row[k]);
      if (parsed.length > 0) return parsed;
    }
  }

  // 3. Fallback: check all keys that aren't metadata
  for (const [k, v] of Object.entries(row)) {
    if (!IGNORED_NAME_PAYLOAD_KEYS.has(k.toLowerCase()) && v != null) {
      const parsed = parsePaymentReportNames(v);
      if (parsed.length > 0) return parsed;
    }
  }

  return [];
}

export async function fetchPaymentPatientNames(
  searchQuery: string,
  signal?: AbortSignal,
  preferredAction?: string,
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

  const actions = preferredAction
    ? [preferredAction, ...PAYMENT_PATIENT_NAMES_ACTION_CANDIDATES.filter((a) => a !== preferredAction)]
    : PAYMENT_PATIENT_NAMES_ACTION_CANDIDATES;

  let lastError: string | undefined;
  for (const action of actions) {
    for (const query of queriesToTry) {
      const body: Record<string, unknown> = {
        action,
        searchParams: query,
        limit: 50,
        upto: 0,
      };

      const { data, error } = await postToWorkflow<Array<Record<string, unknown>>>(
        PAYMENT_REPORT_WORKFLOW_ID,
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

      const names = extractNamesFromResponse(data);
      if (names.length > 0) {
        return { names };
      }
    }
  }

  return { names: [], error: lastError };
}

async function postToPaymentWorkflowWithActionCandidates(
  actions: readonly string[],
  baseBody: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<{ data?: WorkflowEnvelope[]; error?: string }> {
  let lastError: string | undefined;
  for (const action of actions) {
    const payload: Record<string, any> = { ...baseBody, action };

    if (action === 'getPaymentRequestSummary') {
      if (typeof payload.Payment_GDID === 'string') {
        payload.Payment_GDID = payload.Payment_GDID.split(',').join('_vizcomma_');
      }
      if (typeof payload.ReferenceID === 'string') {
        payload.ReferenceID = payload.ReferenceID.split(',').join('_vizcomma_');
      }
      if (typeof payload.IPNumber === 'string') {
        payload.IPNumber = payload.IPNumber.split(',').join('_vizcomma_');
      }
      if (typeof payload.PaymentStatus === 'string') {
        payload.PaymentStatus = payload.PaymentStatus.split(',').join('_vizcomma_');
      }
      if (typeof payload.AppointmentType === 'string') {
        payload.AppointmentType = payload.AppointmentType.split(',').join('_vizcomma_');
      }
      if (typeof payload.FirstName === 'string') {
        payload.FirstName = payload.FirstName.split(',').join('_vizcomma_');
      }
      if (typeof payload.ReferenceType === 'string') {
        payload.ReferenceType = payload.ReferenceType.split(',').join('_vizcomma_');
      }
    } else if (action === 'getPaymentCollectionSummary') {
      if (typeof payload.Payment_GDID === 'string') {
        payload.Payment_GDID = payload.Payment_GDID.split(',').join('_vizcomma_');
      }
      if (typeof payload.IPNumber === 'string') {
        payload.IPNumber = payload.IPNumber.split(',').join('_vizcomma_');
      }
      if (typeof payload.AppointmentType === 'string') {
        payload.AppointmentType = payload.AppointmentType.split(',').join('_vizcomma_');
      }
      if (typeof payload.ReferenceType === 'string') {
        payload.ReferenceType = payload.ReferenceType.split(',').join('_vizcomma_');
      }
      if (typeof payload.PatientName === 'string') {
        payload.PatientName = payload.PatientName.split(',').join('_vizcomma_');
        if (payload.PatientName.trim()) {
          payload.PatientFullName = payload.PatientName;
          payload.patientfullnamecol = 'PatientFullName';
        }
      }
    }

    const { data, error } = await postToWorkflow<WorkflowEnvelope[]>(
      PAYMENT_REPORT_WORKFLOW_ID,
      payload,
      signal,
    );
    if (!error && Array.isArray(data)) {
      return { data };
    }
    lastError = error ?? lastError;
  }
  return { error: lastError ?? 'Request failed' };
}

export function toPaymentRequestRow(r: Record<string, unknown>): PaymentRequestRow {
  const title = String(r.Title ?? r.title ?? '').trim();
  const first = String(r.FirstName ?? r.firstName ?? '').trim();
  const sur = String(r.Surname ?? r.surname ?? '').trim();
  const fullName = [title, first, sur].filter(Boolean).join(' ').trim();

  // Payment_GDID is the Bill Number for HMS Portal Payment Reports.
  const billNoVal =
    firstNonEmptyString(r, [
      'Payment_GDID',
      'payment_gdid',
      'PaymentGdid',
      'paymentGdid',
      'PaymentGDID',
      'paymentGDID',
      'BillNo',
      'billNo',
      'ConsolidateBillNumber',
      'consolidateBillNumber',
      'InvoiceNumber',
      'invoiceNumber',
      'ReferenceID',
      'referenceId',
    ]) ?? '—';

  const paymentGdidVal =
    firstNonEmptyString(r, [
      'Payment_GDID',
      'payment_gdid',
      'PaymentGdid',
      'paymentGdid',
      'PaymentGDID',
      'paymentGDID',
    ]) ?? '';

  const consolidateBillNumberVal =
    firstNonEmptyString(r, [
      'ConsolidateBillNumber',
      'consolidateBillNumber',
      'ConsolidateBillNo',
      'consolidateBillNo',
    ]) ?? '';

  return {
    id: String(r.rowID ?? r.id ?? paymentGdidVal ?? crypto.randomUUID()),
    billNo: String(billNoVal),
    section: String(r.Section ?? r.section ?? r.ReferenceType ?? r.Organization ?? '—'),
    referenceId: String(r.ReferenceID ?? r.referenceId ?? r.ReferenceId ?? '—'),
    appointmentType: String(r.AppointmentType ?? r.appointmentType ?? '—'),
    ipOpNumber: String(r.IPNumber ?? r.ipOpNumber ?? r.IP_OP_Number ?? '—'),
    patientName: String((r.PatientName ?? r.patientName ?? r.PatientFullName ?? fullName) || '—'),
    billDate: String(r.BillDate ?? r.billDate ?? r.InvoiceDate ?? r.CreatedOn ?? r.CreatedDate ?? '—'),
    subTotal: firstFiniteNumber(r, ['SubTotal', 'subTotal']),
    totalItem: firstFiniteNumber(r, ['TotalItem', 'totalItem']),
    totalQty: firstFiniteNumber(r, ['TotalQty', 'totalQty', 'TotalQuantity', 'totalQuantity']),
    discountAmount: firstFiniteNumber(r, ['DiscountAmount', 'discountAmount']),
    itemDiscount: firstFiniteNumber(r, ['ItemDiscount', 'itemDiscount', 'TotalItemDiscount']),
    addDiscountAmount: firstFiniteNumber(r, ['AddDiscountAmount', 'addDiscountAmount', 'AddDiscAmount']),
    taxAmount: firstFiniteNumber(r, ['TaxAmount', 'taxAmount']),
    totalAmount: firstFiniteNumber(r, ['TotalAmount', 'totalAmount', 'Total', 'TotalPrice']),
    amountReceived: firstFiniteNumber(r, ['AmountReceived', 'amountReceived', 'AmountPaid']),
    remainingBalance: firstFiniteNumber(r, ['RemainingBalance', 'remainingBalance']),
    paymentStatus: String(r.PaymentStatus ?? r.paymentStatus ?? '—'),
    organizationGdid: String(r.Organization_GDID ?? r.organizationGdid ?? ''),
    consolidateBillNumber: consolidateBillNumberVal,
    paymentGdid: paymentGdidVal,
  };
}

export function toPaymentCollectionRow(r: Record<string, unknown>): PaymentCollectionRow {
  // Payment_GDID is the Bill Number for HMS Portal Payment Reports.
  const billNoVal =
    firstNonEmptyString(r, [
      'Payment_GDID',
      'payment_gdid',
      'PaymentGdid',
      'paymentGdid',
      'PaymentGDID',
      'paymentGDID',
      'BillNo',
      'billNo',
      'ConsolidateBillNumber',
      'consolidateBillNumber',
      'InvoiceNumber',
      'invoiceNumber',
      'ReferenceID',
      'referenceId',
    ]) ?? '—';

  const paymentGdidVal =
    firstNonEmptyString(r, [
      'Payment_GDID',
      'payment_gdid',
      'PaymentGdid',
      'paymentGdid',
      'PaymentGDID',
      'paymentGDID',
    ]) ?? '';

  const consolidateBillNumberVal =
    firstNonEmptyString(r, [
      'ConsolidateBillNumber',
      'consolidateBillNumber',
      'ConsolidateBillNo',
      'consolidateBillNo',
    ]) ?? '';

  return {
    id: String(r.rowID ?? r.id ?? r.ReceiptNo ?? r.Receipt_ID ?? crypto.randomUUID()),
    receiptNo: String(r.ReceiptNo ?? r.receiptNo ?? r.Receipt_ID ?? '—'),
    patientName: String(r.PatientName ?? r.patientName ?? r.PatientFullName ?? r.FullName ?? '').trim() || '—',
    receiptDate: String(r.ReceiptDate ?? r.receiptDate ?? r.CreatedOn ?? r.ReferenceDate ?? '—'),
    section: String(r.Section ?? r.section ?? r.BillSource ?? '—'),
    appointmentType: String(r.AppointmentType ?? r.appointmentType ?? '—'),
    ipOpNumber: String(r.IPNumber ?? r.ipOpNumber ?? '—'),
    billNo: String(billNoVal),
    byCash: firstFiniteNumber(r, ['ByCash', 'byCash', 'CashPaid']),
    byCard: firstFiniteNumber(r, ['ByCard', 'byCard', 'CreditPaid']),
    byUpi: firstFiniteNumber(r, ['ByUPI', 'byUpi', 'ByUpi', 'UPIPaid']),
    byBank: firstFiniteNumber(r, ['ByBank', 'byBank', 'ByBankNeft', 'BankPaid']),
    byInsurance: firstFiniteNumber(r, ['ByInsurance', 'byInsurance', 'InsurancePaid']),
    fromAdvance: firstFiniteNumber(r, ['FromAdvance', 'fromAdvance', 'ByAdjustedFromAdvance', 'AdjustedFromAdvance', 'AdjustedFromAdvancePaid']),
    totalAmount: firstFiniteNumber(r, ['TotalAmount', 'totalAmount', 'Total', 'AmountPaid']),
    receivedBy: String(r.ReceivedBy ?? r.receivedBy ?? r.CreatedBy ?? '—'),
    organizationGdid: String(r.Organization_GDID ?? r.organizationGdid ?? ''),
    consolidateBillNumber: consolidateBillNumberVal,
    paymentGdid: paymentGdidVal,
  };
}

function parseRequestSummary(parsed: unknown): PaymentRequestSummary {
  const row = Array.isArray(parsed)
    ? (parsed.find(isPlainRecord) ?? null)
    : isPlainRecord(parsed)
      ? parsed
      : null;
  if (!row) return { totalAmount: 0, amountReceived: 0, remainingBalance: 0 };
  return {
    totalAmount: firstFiniteNumber(row, ['TotalAmount', 'totalAmount', 'Total', 'TotalPrice']),
    amountReceived: firstFiniteNumber(row, ['AmountReceived', 'amountReceived', 'AmountPaid']),
    remainingBalance: firstFiniteNumber(row, ['RemainingBalance', 'remainingBalance']),
  };
}

function parseCollectionSummary(parsed: unknown): PaymentCollectionSummary {
  const row = Array.isArray(parsed)
    ? (parsed.find(isPlainRecord) ?? null)
    : isPlainRecord(parsed)
      ? parsed
      : null;
  if (!row) {
    return {
      totalAmount: 0,
      byCash: 0,
      byCard: 0,
      byUpi: 0,
      byInsurance: 0,
      byBankNeft: 0,
      byAdjustedFromAdvance: 0,
      byAdvance: 0,
    };
  }
  return {
    totalAmount: firstFiniteNumber(row, ['TotalAmount', 'totalAmount', 'Total', 'AmountPaid']),
    byCash: firstFiniteNumber(row, ['ByCash', 'byCash', 'CashPaid']),
    byCard: firstFiniteNumber(row, ['ByCard', 'byCard', 'CreditPaid']),
    byUpi: firstFiniteNumber(row, ['ByUPI', 'byUpi', 'ByUpi', 'UPIPaid']),
    byInsurance: firstFiniteNumber(row, ['ByInsurance', 'byInsurance', 'InsurancePaid']),
    byBankNeft: firstFiniteNumber(row, ['ByBankNeft', 'ByBank', 'byBank', 'BankPaid']),
    byAdjustedFromAdvance: firstFiniteNumber(row, ['ByAdjustedFromAdvance', 'FromAdvance', 'fromAdvance', 'AdjustedFromAdvance', 'AdjustedFromAdvancePaid']),
    byAdvance: firstFiniteNumber(row, ['ByAdvance', 'byAdvance', 'AdvancePaid']),
  };
}

export function aggregateRequestFromRows(rows: readonly PaymentRequestRow[]): PaymentRequestSummary {
  return {
    totalAmount: rows.reduce((s, r) => s + r.totalAmount, 0),
    amountReceived: rows.reduce((s, r) => s + r.amountReceived, 0),
    remainingBalance: rows.reduce((s, r) => s + r.remainingBalance, 0),
  };
}

export function aggregateCollectionFromRows(rows: readonly PaymentCollectionRow[]): PaymentCollectionSummary {
  return {
    totalAmount: rows.reduce((s, r) => s + r.totalAmount, 0),
    byCash: rows.reduce((s, r) => s + r.byCash, 0),
    byCard: rows.reduce((s, r) => s + r.byCard, 0),
    byUpi: rows.reduce((s, r) => s + r.byUpi, 0),
    byInsurance: rows.reduce((s, r) => s + r.byInsurance, 0),
    byBankNeft: rows.reduce((s, r) => s + r.byBank, 0),
    byAdjustedFromAdvance: rows.reduce((s, r) => s + r.fromAdvance, 0),
    byAdvance: 0,
  };
}

export async function fetchPaymentRequestFiltered(
  args: {
    search: string;
    advancedFilters: PaymentRequestAdvancedFilters;
  },
  signal?: AbortSignal,
): Promise<{ rows: PaymentRequestRow[]; summary: PaymentRequestSummary }> {
  const body: Record<string, unknown> = {};
  attachPaymentRequestFilterPayload(body, args.search, args.advancedFilters);
  const [listRes, summaryRes] = await Promise.all([
    postToPaymentWorkflowWithActionCandidates(PAYMENT_REQUEST_LIST_ACTION_CANDIDATES, body, signal),
    postToPaymentWorkflowWithActionCandidates(PAYMENT_REQUEST_SUMMARY_ACTION_CANDIDATES, body, signal),
  ]);

  if (listRes.error || !listRes.data?.length || listRes.data[0]?.status === '304') {
    throw new Error(listRes.error ?? 'Payment request API failed');
  }
  const parsed = parseEnvelopePayload(listRes.data[0], ['PaymentRequest', 'paymentRequest']);
  const rows = extractRowsFromUnknown(parsed).map(toPaymentRequestRow);
  const summaryParsed = summaryRes.data?.length
    ? parseSummaryFromEnvelopeRow(summaryRes.data[0], [
        'PaymentRequestSummary',
        'paymentRequestSummary',
        'PaymentSummary',
      ])
    : null;
  const summary = summaryParsed ? parseRequestSummary(summaryParsed) : aggregateRequestFromRows(rows);
  return { rows, summary };
}

export async function fetchPaymentRequestPage(
  args: {
    page: number;
    pageSize: number;
    search: string;
    advancedFilters: PaymentRequestAdvancedFilters;
    includeSummary?: boolean;
  },
  signal?: AbortSignal,
): Promise<{ rows: PaymentRequestRow[]; totalCount: number; summary: PaymentRequestSummary }> {
  const safePage = Math.max(1, args.page);
  const safePageSize = Math.max(1, args.pageSize);
  const body: Record<string, unknown> = {
    limit: safePageSize,
    upto: (safePage - 1) * safePageSize,
  };
  attachPaymentRequestFilterPayload(body, args.search, args.advancedFilters);

  const shouldFetchSummary = args.includeSummary !== false;

  const [listRes, summaryRes] = await Promise.all([
    postToPaymentWorkflowWithActionCandidates(PAYMENT_REQUEST_LIST_ACTION_CANDIDATES, body, signal),
    shouldFetchSummary
      ? postToPaymentWorkflowWithActionCandidates(PAYMENT_REQUEST_SUMMARY_ACTION_CANDIDATES, body, signal)
      : Promise.resolve({ data: undefined }),
  ]);

  if (listRes.error || !listRes.data?.length || listRes.data[0]?.status === '304') {
    throw new Error(listRes.error ?? 'Payment request API failed');
  }
  const parsed = parseEnvelopePayload(listRes.data[0], ['PaymentRequest', 'paymentRequest']);
  const rows = extractRowsFromUnknown(parsed).map(toPaymentRequestRow);
  const explicitTotal = extractTotalFromUnknown(parsed, listRes.data[0]);
  const totalCount = estimateTotal(rows.length, safePage, safePageSize, explicitTotal);
  const summaryParsed = summaryRes.data?.length
    ? parseSummaryFromEnvelopeRow(summaryRes.data[0], [
        'PaymentRequestSummary',
        'paymentRequestSummary',
        'PaymentSummary',
      ])
    : null;
  const summary = summaryParsed ? parseRequestSummary(summaryParsed) : aggregateRequestFromRows(rows);
  return { rows, totalCount, summary };
}

export async function fetchPaymentCollectionFiltered(
  args: {
    search: string;
    advancedFilters: PaymentCollectionAdvancedFilters;
  },
  signal?: AbortSignal,
): Promise<{ rows: PaymentCollectionRow[]; summary: PaymentCollectionSummary }> {
  const body: Record<string, unknown> = {};
  attachPaymentCollectionFilterPayload(body, args.search, args.advancedFilters);
  const [listRes, summaryRes] = await Promise.all([
    postToPaymentWorkflowWithActionCandidates(PAYMENT_COLLECTION_LIST_ACTION_CANDIDATES, body, signal),
    postToPaymentWorkflowWithActionCandidates(PAYMENT_COLLECTION_SUMMARY_ACTION_CANDIDATES, body, signal),
  ]);

  if (listRes.error || !listRes.data?.length || listRes.data[0]?.status === '304') {
    throw new Error(listRes.error ?? 'Payment collection API failed');
  }
  const parsed = parseEnvelopePayload(listRes.data[0], ['PaymentCollection', 'paymentCollection']);
  const rows = extractRowsFromUnknown(parsed).map(toPaymentCollectionRow);
  const summaryParsed = summaryRes.data?.length
    ? parseSummaryFromEnvelopeRow(summaryRes.data[0], [
        'PaymentCollectionSummary',
        'paymentCollectionSummary',
        'PaymentSummary',
      ])
    : null;
  const summary = summaryParsed ? parseCollectionSummary(summaryParsed) : aggregateCollectionFromRows(rows);
  return { rows, summary };
}

export async function fetchPaymentCollectionPage(
  args: {
    page: number;
    pageSize: number;
    search: string;
    advancedFilters: PaymentCollectionAdvancedFilters;
    includeSummary?: boolean;
  },
  signal?: AbortSignal,
): Promise<{ rows: PaymentCollectionRow[]; totalCount: number; summary: PaymentCollectionSummary }> {
  const safePage = Math.max(1, args.page);
  const safePageSize = Math.max(1, args.pageSize);
  const body: Record<string, unknown> = {
    limit: safePageSize,
    upto: (safePage - 1) * safePageSize,
  };
  attachPaymentCollectionFilterPayload(body, args.search, args.advancedFilters);

  const shouldFetchSummary = args.includeSummary !== false;

  const [listRes, summaryRes] = await Promise.all([
    postToPaymentWorkflowWithActionCandidates(PAYMENT_COLLECTION_LIST_ACTION_CANDIDATES, body, signal),
    shouldFetchSummary
      ? postToPaymentWorkflowWithActionCandidates(PAYMENT_COLLECTION_SUMMARY_ACTION_CANDIDATES, body, signal)
      : Promise.resolve({ data: undefined }),
  ]);

  if (listRes.error || !listRes.data?.length || listRes.data[0]?.status === '304') {
    throw new Error(listRes.error ?? 'Payment collection API failed');
  }
  const parsed = parseEnvelopePayload(listRes.data[0], ['PaymentCollection', 'paymentCollection']);
  const rows = extractRowsFromUnknown(parsed).map(toPaymentCollectionRow);
  const explicitTotal = extractTotalFromUnknown(parsed, listRes.data[0]);
  const totalCount = estimateTotal(rows.length, safePage, safePageSize, explicitTotal);
  const summaryParsed = summaryRes.data?.length
    ? parseSummaryFromEnvelopeRow(summaryRes.data[0], [
        'PaymentCollectionSummary',
        'paymentCollectionSummary',
        'PaymentSummary',
      ])
    : null;
  const summary = summaryParsed ? parseCollectionSummary(summaryParsed) : aggregateCollectionFromRows(rows);
  return { rows, totalCount, summary };
}
