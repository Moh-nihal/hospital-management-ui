import { postToWorkflow } from '@/lib/api';
import { stripPatientTitlePrefix } from '@/lib/patientDisplay';
import {
  billDateToPayloadFormatDdMmYyyy,
  parseCommaSeparatedWorkflowNames,
} from '@/lib/pharmacySalesSummaryWorkflow';
import { countNonEmptyStringRecord } from '@/lib/utils';
import type {
  SalesReturnSummaryRow,
  SalesReturnDetailRow,
  SalesReturnSummary,
  SalesReturnDetailSummary,
} from '@/lib/salesReturnReportTypes';

export const SALES_RETURN_WORKFLOW_ID = 'wf-salesreturnreports';

export const SALES_RETURN_ACTION_GET_SUMMARY_LIST = 'getSalesReturnSummary';
export const SALES_RETURN_ACTION_GET_SUMMARY_KPI = 'getSalesReturnSummaryKPI';
export const SALES_RETURN_ACTION_GET_DETAIL_LIST = 'getSalesReturnDetails';
export const SALES_RETURN_ACTION_GET_DETAIL_KPI = 'getSalesReturnDetailsKPI';

/** Distinct from details so workflow / network traces identify the summary patient typeahead. */
export const SALES_RETURN_ACTION_SUMMARY_PATIENT_NAMES = 'getSalesReturnSummaryPatientNames';
/** Distinct from summary so workflow / network traces identify the details patient typeahead. */
export const SALES_RETURN_ACTION_DETAIL_PATIENT_NAMES = 'getSalesReturnDetailPatientNames';

const SUMMARY_LIST_ACTION_CANDIDATES = [
  SALES_RETURN_ACTION_GET_SUMMARY_LIST,
  'getInitialRecords',
] as const;
const SUMMARY_KPI_ACTION_CANDIDATES = [
  SALES_RETURN_ACTION_GET_SUMMARY_KPI,
  'getSummary',
  'getSalesReturnKPI',
] as const;
const DETAIL_LIST_ACTION_CANDIDATES = [
  SALES_RETURN_ACTION_GET_DETAIL_LIST,
  'getInitialRecordsDetails',
] as const;
const DETAIL_KPI_ACTION_CANDIDATES = [
  SALES_RETURN_ACTION_GET_DETAIL_KPI,
  'getDetailsKPI',
  'getSalesReturnDetailsKPI',
] as const;

const SALES_RETURN_SUMMARY_PATIENT_NAME_ACTION_CANDIDATES = [
  SALES_RETURN_ACTION_SUMMARY_PATIENT_NAMES,
  'getPatientNames',
  'getSalesReturnPatientNames',
] as const;
const SALES_RETURN_DETAIL_PATIENT_NAME_ACTION_CANDIDATES = [
  SALES_RETURN_ACTION_DETAIL_PATIENT_NAMES,
  'getPatientNames',
  'getSalesReturnPatientNames',
] as const;
const SALES_RETURN_PRODUCT_NAME_ACTION_CANDIDATES = ['getProductName', 'getProductNames'] as const;

/** PatientType values returned by the sales return workflow (matches list rows). */
export const SALES_RETURN_PATIENT_TYPE_OPTIONS = ['Inpatient', 'Outpatient', 'Counter'] as const;

// ──── Advanced filter types ────

export type SalesReturnSummaryAdvancedFilters = {
  returnDateFrom: string;
  returnDateTo: string;
  returnId: string;
  patient: string;
  patientType: string;
  ipOpNumber: string;
  billNo: string;
};

export type SalesReturnDetailAdvancedFilters = {
  returnDateFrom: string;
  returnDateTo: string;
  returnId: string;
  patient: string;
  patientType: string;
  ipOpNumber: string;
  product: string;
  batch: string;
  taxRate: string;
};

export function emptySalesReturnSummaryAdvancedFilters(): SalesReturnSummaryAdvancedFilters {
  return {
    returnDateFrom: '',
    returnDateTo: '',
    returnId: '',
    patient: '',
    patientType: '',
    ipOpNumber: '',
    billNo: '',
  };
}

export function emptySalesReturnDetailAdvancedFilters(): SalesReturnDetailAdvancedFilters {
  return {
    returnDateFrom: '',
    returnDateTo: '',
    returnId: '',
    patient: '',
    patientType: '',
    ipOpNumber: '',
    product: '',
    batch: '',
    taxRate: '',
  };
}

export function countSalesReturnSummaryAppliedFilters(f: SalesReturnSummaryAdvancedFilters): number {
  return countNonEmptyStringRecord(f as Record<string, string>);
}

export function countSalesReturnDetailAppliedFilters(f: SalesReturnDetailAdvancedFilters): number {
  return countNonEmptyStringRecord(f as Record<string, string>);
}

function parseProductNamesFromWorkflowFirstRow(first: Record<string, unknown>): string[] {
  const productNamesStr = first.ProductNames ?? first.productNames;
  if (typeof productNamesStr === 'string' && productNamesStr.trim() !== '') {
    return parseCommaSeparatedWorkflowNames(productNamesStr);
  }

  const rawStr = first.response;
  if (typeof rawStr === 'string' && rawStr.trim() !== '') {
    try {
      const parsed = JSON.parse(rawStr);
      if (Array.isArray(parsed)) {
        return parsed.map((item: unknown) =>
          String(
            (item as Record<string, unknown>).Name ??
              (item as Record<string, unknown>).ProductName ??
              (item as Record<string, unknown>).productName ??
              item,
          ),
        ).filter(Boolean);
      }
      if (parsed != null && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const pr = parsed as Record<string, unknown>;
        const list = pr.data ?? pr.rows ?? pr.list ?? pr.records ?? pr.Records;
        if (Array.isArray(list)) {
          return list
            .map((item: unknown) =>
              String(
                (item as Record<string, unknown>).Name ??
                  (item as Record<string, unknown>).ProductName ??
                  (item as Record<string, unknown>).productName ??
                  item,
              ),
            )
            .filter(Boolean);
        }
        const names = pr.ProductNames ?? pr.productNames;
        if (typeof names === 'string') {
          return parseCommaSeparatedWorkflowNames(names);
        }
      }
    } catch {
      return rawStr.split(',').map((s: string) => s.trim()).filter(Boolean);
    }
  }

  return [];
}

async function postSalesReturnLookup(
  action: string,
  searchParams: string,
  signal?: AbortSignal,
): Promise<{ data?: Array<Record<string, unknown>>; error?: string }> {
  return postToWorkflow<Array<Record<string, unknown>>>(SALES_RETURN_WORKFLOW_ID, { action, searchParams }, signal);
}

async function fetchSalesReturnPatientNamesForContext(
  searchQuery: string,
  actions: readonly string[],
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
    for (const action of actions) {
      const { data, error } = await postSalesReturnLookup(action, query, signal);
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
      const rawNames =
        row.PatientNames ??
        row.patientNames ??
        row.Names ??
        row.names ??
        row.PatientFullName ??
        row.PatientName;
      let names: any[] = [];
      if (Array.isArray(rawNames)) {
        names = rawNames.map((x) => String(x).trim()).filter(Boolean);
      } else {
        names = parseCommaSeparatedWorkflowNames(rawNames);
      }
      if (names.length > 0) {
        return { names };
      }
    }
  }

  return { names: [], error: lastError };
}

/** Patient typeahead for **Sales Return Summary** advanced filters (`PatientFullName`). */
export function fetchSalesReturnSummaryPatientNames(
  searchQuery: string,
  signal?: AbortSignal,
): Promise<{ names: string[]; error?: string }> {
  return fetchSalesReturnPatientNamesForContext(searchQuery, SALES_RETURN_SUMMARY_PATIENT_NAME_ACTION_CANDIDATES, signal);
}

/** Patient typeahead for **Sales Return Details** advanced filters (`PatientName`). */
export function fetchSalesReturnDetailPatientNames(
  searchQuery: string,
  signal?: AbortSignal,
): Promise<{ names: string[]; error?: string }> {
  return fetchSalesReturnPatientNamesForContext(searchQuery, SALES_RETURN_DETAIL_PATIENT_NAME_ACTION_CANDIDATES, signal);
}

/**
 * Typeahead for product name on sales return details (`ProductName` column).
 */
export async function fetchSalesReturnProductNames(
  searchQuery: string,
  signal?: AbortSignal,
): Promise<{ names: string[]; error?: string }> {
  const q = searchQuery.trim();
  if (!q) {
    return { names: [] };
  }

  let lastError: string | undefined;
  for (const action of SALES_RETURN_PRODUCT_NAME_ACTION_CANDIDATES) {
    const { data, error } = await postSalesReturnLookup(action, q, signal);
    if (error) {
      lastError = error;
      continue;
    }
    if (!data?.length) {
      continue;
    }
    const first = data[0] as Record<string, unknown> & { status?: string };
    if (first.status === '304') {
      return { names: [], error: 'Authentication required' };
    }
    const names = parseProductNamesFromWorkflowFirstRow(first);
    if (names.length > 0) {
      return { names };
    }
  }

  return { names: [], error: lastError };
}

// ──── Workflow helpers ────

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

// ──── Filter payload builders ────

function attachSalesReturnSummaryFilterPayload(
  body: Record<string, unknown>,
  search: string,
  f: SalesReturnSummaryAdvancedFilters,
): void {
  const has =
    search.trim() !== '' ||
    f.returnId.trim() !== '' ||
    f.patient.trim() !== '' ||
    f.patientType.trim() !== '' ||
    f.ipOpNumber.trim() !== '' ||
    f.billNo.trim() !== '' ||
    f.returnDateFrom.trim() !== '' ||
    f.returnDateTo.trim() !== '';
  body.isFilterApplied = String(has);
  if (!has) return;

  if (search.trim()) {
    setFilterFieldWithColAlias(body, 'searchParams', search, 'searchparamscol');
  }
  setFilterFieldWithColAlias(body, 'ReturnID', f.returnId, 'returnidcol');
  if (f.patient.trim()) {
    const { title, firstname, surname } = parsePatientNameComponents(f.patient);
    setFilterFieldWithColAlias(body, 'Title', title, 'titlecol');
    setFilterFieldWithColAlias(body, 'Firstname', firstname, 'firstnamecol');
    setFilterFieldWithColAlias(body, 'Surname', surname, 'surnamecol');
  }
  setFilterFieldWithColAlias(body, 'PatientFullName', f.patient, 'patientfullnamecol');
  setFilterFieldWithColAlias(body, 'PatientType', f.patientType, 'patienttypecol');
  setFilterFieldWithColAlias(body, 'IPNumber', f.ipOpNumber, 'ipnumbercol');
  setFilterFieldWithColAlias(body, 'InvoiceID', f.billNo, 'invoiceidcol');

  const from = f.returnDateFrom.trim();
  const to = f.returnDateTo.trim();
  if (from) {
    body.ReturnDateFrom = billDateToPayloadFormatDdMmYyyy(from);
    body.returndatefromcol = 'ReturnDate';
  }
  if (to) {
    body.ReturnDateTo = billDateToPayloadFormatDdMmYyyy(to);
    body.returndatetocol = 'ReturnDate';
  }
}

function attachSalesReturnDetailFilterPayload(
  body: Record<string, unknown>,
  search: string,
  f: SalesReturnDetailAdvancedFilters,
): void {
  const has =
    search.trim() !== '' ||
    f.returnId.trim() !== '' ||
    f.patient.trim() !== '' ||
    f.patientType.trim() !== '' ||
    f.ipOpNumber.trim() !== '' ||
    f.product.trim() !== '' ||
    f.batch.trim() !== '' ||
    f.taxRate.trim() !== '' ||
    f.returnDateFrom.trim() !== '' ||
    f.returnDateTo.trim() !== '';
  body.isFilterApplied = String(has);
  if (!has) return;

  if (search.trim()) {
    setFilterFieldWithColAlias(body, 'searchParams', search, 'searchparamscol');
  }
  setFilterFieldWithColAlias(body, 'ReturnID', f.returnId, 'returnidcol');
  if (f.patient.trim()) {
    const { title, firstname, surname } = parsePatientNameComponents(f.patient);
    setFilterFieldWithColAlias(body, 'Title', title, 'titlecol');
    setFilterFieldWithColAlias(body, 'Firstname', firstname, 'firstnamecol');
    setFilterFieldWithColAlias(body, 'Surname', surname, 'surnamecol');
  }
  setFilterFieldWithColAlias(body, 'PatientName', f.patient, 'patientnamecol');
  setFilterFieldWithColAlias(body, 'PatientType', f.patientType, 'patienttypecol');
  setFilterFieldWithColAlias(body, 'IPNumber', f.ipOpNumber, 'ipnumbercol');
  setFilterFieldWithColAlias(body, 'ProductName', f.product, 'productnamecol');
  setFilterFieldWithColAlias(body, 'BatchNumber', f.batch, 'batchnumbercol');
  setFilterFieldWithColAlias(body, 'TaxRate', f.taxRate, 'taxratecol');

  const from = f.returnDateFrom.trim();
  const to = f.returnDateTo.trim();
  if (from) {
    body.ReturnDateFrom = billDateToPayloadFormatDdMmYyyy(from);
    body.returndatefromcol = 'ReturnDate';
  }
  if (to) {
    body.ReturnDateTo = billDateToPayloadFormatDdMmYyyy(to);
    body.returndatetocol = 'ReturnDate';
  }
}

// ──── Workflow post helper ────

async function postToSalesReturnWorkflowWithActionCandidates(
  actions: readonly string[],
  baseBody: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<{ data?: WorkflowEnvelope[]; error?: string }> {
  let lastError: string | undefined;
  for (const action of actions) {
    const payload: Record<string, any> = { ...baseBody, action };

    if (action === 'getSalesReturnSummaryKPI') {
      if (typeof payload.ReturnID === 'string') {
        payload.ReturnID = payload.ReturnID.split(',').join('_vizcomma_');
      }
      if (typeof payload.IPNumber === 'string') {
        payload.IPNumber = payload.IPNumber.split(',').join('_vizcomma_');
      }
      if (typeof payload.InvoiceID === 'string') {
        payload.InvoiceID = payload.InvoiceID.split(',').join('_vizcomma_');
      }
      if (typeof payload.PatientFullName === 'string') {
        payload.PatientFullName = payload.PatientFullName.split(',').join('_vizcomma_');
      }
      if (typeof payload.Title === 'string') {
        payload.Title = payload.Title.split(',').join('_vizcomma_');
      }
      if (typeof payload.Firstname === 'string') {
        payload.Firstname = payload.Firstname.split(',').join('_vizcomma_');
      }
      if (typeof payload.Surname === 'string') {
        payload.Surname = payload.Surname.split(',').join('_vizcomma_');
      }
    } else if (action === 'getSalesReturnDetailsKPI') {
      if (typeof payload.ReturnID === 'string') {
        payload.ReturnID = payload.ReturnID.split(',').join('_vizcomma_');
      }
      if (typeof payload.IPNumber === 'string') {
        payload.IPNumber = payload.IPNumber.split(',').join('_vizcomma_');
      }
      if (typeof payload.BatchNumber === 'string') {
        payload.BatchNumber = payload.BatchNumber.split(',').join('_vizcomma_');
      }
      if (typeof payload.TaxRate === 'string') {
        payload.TaxRate = payload.TaxRate.split(',').join('_vizcomma_');
      }
      if (typeof payload.ProductName === 'string') {
        payload.ProductName = payload.ProductName.split(',').join('_vizcomma_');
      }
      if (typeof payload.PatientName === 'string') {
        payload.PatientName = payload.PatientName.split(',').join('_vizcomma_');
      }
      if (typeof payload.Title === 'string') {
        payload.Title = payload.Title.split(',').join('_vizcomma_');
      }
      if (typeof payload.Firstname === 'string') {
        payload.Firstname = payload.Firstname.split(',').join('_vizcomma_');
      }
      if (typeof payload.Surname === 'string') {
        payload.Surname = payload.Surname.split(',').join('_vizcomma_');
      }
    }

    const { data, error } = await postToWorkflow<WorkflowEnvelope[]>(
      SALES_RETURN_WORKFLOW_ID,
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

// ──── Row mappers ────

export function toSalesReturnSummaryRow(r: Record<string, unknown>): SalesReturnSummaryRow {
  const fullName = String(r.PatientFullName ?? r.PatientName ?? r.patientName ?? '').trim();

  return {
    id: String(r.rowID ?? r.id ?? r.ReturnID ?? crypto.randomUUID()),
    returnId: String(r.ReturnID ?? r.returnId ?? r.Return_ID ?? r.ReturnId ?? '—'),
    returnDate: String(r.ReturnDate ?? r.returnDate ?? r.CreatedOn ?? '—'),
    patient: fullName || '—',
    patientType: String(r.PatientType ?? r.patientType ?? r.AppointmentType ?? '—'),
    ipOpNumber: String(r.IPNumber ?? r.ipOpNumber ?? r.IP_OP_Number ?? '—'),
    billNo: String(r.InvoiceID ?? r.BillNo ?? r.billNo ?? r.ReferenceID ?? '—'),
    billDate: String(r.InvoiceDate ?? r.BillDate ?? r.billDate ?? '—'),
    billAmount: firstFiniteNumber(r, ['InvoiceAmount', 'BillAmount', 'billAmount', 'BillAmt']),
    returnItemCount: firstFiniteNumber(r, ['ReturnedItemCount', 'ReturnItemCount', 'returnItemCount', 'ItemCount']),
    subtotal: firstFiniteNumber(r, ['Subtotal', 'subtotal', 'SubTotal', 'subTotal']),
    discountAmount: firstFiniteNumber(r, ['DiscountAmount', 'discountAmount', 'DiscAmt']),
    taxAmount: firstFiniteNumber(r, ['TaxAmount', 'taxAmount', 'TaxAmt']),
    totalAmount: firstFiniteNumber(r, ['TotalAmount', 'totalAmount', 'Total']),
    refundMode: String(r.RefundMode ?? r.refundMode ?? r.PaymentMode ?? '—'),
    refundStatus: String(r.RefundStatus ?? r.refundStatus ?? r.PaymentStatus ?? '—'),
    returnReason: String(r.ReturnReason ?? r.returnReason ?? r.Reason ?? '—'),
    invoiceRef: String(r.ReturnBillFIleID ?? r.InvoiceRef ?? r.invoiceRef ?? r.InvoiceNumber ?? ''),
    organizationGdid: String(r.OrganizationID ?? r.Organization_GDID ?? r.organizationGdid ?? ''),
    returnBillFileId: String(r.ReturnBillFIleID ?? r.returnBillFileId ?? ''),
  };
}

export function toSalesReturnDetailRow(r: Record<string, unknown>): SalesReturnDetailRow {
  const fullName = String(r.PatientFullName ?? r.PatientName ?? r.patientName ?? '').trim();

  return {
    id: String(r.rowID ?? r.id ?? crypto.randomUUID()),
    returnId: String(r.ReturnID ?? r.returnId ?? r.Return_ID ?? '—'),
    returnDate: String(r.ReturnDate ?? r.returnDate ?? r.CreatedOn ?? '—'),
    patient: fullName || '—',
    patientType: String(r.PatientType ?? r.patientType ?? r.AppointmentType ?? '—'),
    ipOpNumber: String(r.IPNumber ?? r.ipOpNumber ?? r.IP_OP_Number ?? '—'),
    billNo: String(r.InvoiceID ?? r.BillNo ?? r.billNo ?? '—'),
    billDate: String(r.InvoiceDate ?? r.BillDate ?? r.billDate ?? '—'),
    product: String(r.Product ?? r.ProductName ?? r.product ?? r.ItemName ?? '—'),
    manufacture: String(r.Manufacture ?? r.manufacture ?? r.Manufacturer ?? r.manufacturer ?? '—'),
    expiryDate: String(r.Expiry ?? r.ExpiryDate ?? r.expiryDate ?? '—'),
    returnQty: firstFiniteNumber(r, ['ReturnedQuantity', 'ReturnQty', 'returnQty', 'Quantity', 'quantity', 'Qty']),
    mrpPerUnit: firstFiniteNumber(r, ['MRPPerUnit', 'MRP', 'mrp', 'Mrp', 'MrpPerUnit']),
    sRatePerUnit: firstFiniteNumber(r, ['SaleRatePerUnit', 'SRatePerUnit', 'SRate', 'sRate', 'Rate', 'rate', 'UnitPrice']),
    subtotal: firstFiniteNumber(r, ['Subtotal', 'subtotal', 'SubTotal', 'subTotal']),
    taxRate: firstFiniteNumber(r, ['TaxRate', 'taxRate', 'TaxPercent', 'TaxPercentage']),
    totalTaxAmt: firstFiniteNumber(r, ['TotalTaxAmt', 'TotalTaxAmount', 'TaxAmount', 'taxAmount']),
    totalAmt: firstFiniteNumber(r, ['TotalAmt', 'TotalAmount', 'totalAmount', 'Total']),
    refundStatus: String(r.RefundStatus ?? r.refundStatus ?? r.PaymentStatus ?? '—'),
    status: String(r.Status ?? r.status ?? r.ReturnStatus ?? '—'),
    remarks: String(r.Remarks ?? r.remarks ?? r.ReturnReason ?? r.Reason ?? '—'),
    organizationId: String(r.OrganizationID ?? r.Organization_GDID ?? r.organizationGdid ?? ''),
  };
}

// ──── KPI parsers ────

function parseSalesReturnKpi(parsed: unknown): SalesReturnSummary {
  const row = Array.isArray(parsed)
    ? (parsed.find(isPlainRecord) ?? null)
    : isPlainRecord(parsed)
      ? parsed
      : null;
  if (!row) return { totalReturn: 0, totalItemsReturned: 0, totalSubtotal: 0, totalTax: 0, totalAmountRefunded: 0 };
  return {
    totalReturn: firstFiniteNumber(row, ['TotalReturn', 'totalReturn', 'TotalReturns', 'TotalCount', 'totalCount']),
    totalItemsReturned: firstFiniteNumber(row, ['TotalItemsReturned', 'totalItemsReturned', 'TotalItems', 'totalItems', 'TotalItemCount']),
    totalSubtotal: firstFiniteNumber(row, ['TotalSubtotal', 'totalSubtotal', 'SubTotal', 'Subtotal', 'subtotal']),
    totalTax: firstFiniteNumber(row, ['TotalTax', 'totalTax', 'TaxAmount', 'taxAmount']),
    totalAmountRefunded: firstFiniteNumber(row, ['TotalAmountRefunded', 'totalAmountRefunded', 'TotalRefunded', 'TotalAmount', 'totalAmount']),
  };
}

export function aggregateSummaryKpiFromRows(rows: readonly SalesReturnSummaryRow[]): SalesReturnSummary {
  return {
    totalReturn: rows.length,
    totalItemsReturned: rows.reduce((s, r) => s + r.returnItemCount, 0),
    totalSubtotal: rows.reduce((s, r) => s + r.subtotal, 0),
    totalTax: rows.reduce((s, r) => s + r.taxAmount, 0),
    totalAmountRefunded: rows.reduce((s, r) => s + r.totalAmount, 0),
  };
}

// ──── Public fetch functions ────

export async function fetchSalesReturnSummaryPage(
  args: {
    page: number;
    pageSize: number;
    search: string;
    advancedFilters: SalesReturnSummaryAdvancedFilters;
  },
  signal?: AbortSignal,
): Promise<{ rows: SalesReturnSummaryRow[]; totalCount: number; summary: SalesReturnSummary }> {
  const safePage = Math.max(1, args.page);
  const safePageSize = Math.max(1, args.pageSize);
  const body: Record<string, unknown> = {
    limit: safePageSize,
    upto: (safePage - 1) * safePageSize,
  };
  attachSalesReturnSummaryFilterPayload(body, args.search, args.advancedFilters);

  const [listRes, kpiRes] = await Promise.all([
    postToSalesReturnWorkflowWithActionCandidates(SUMMARY_LIST_ACTION_CANDIDATES, body, signal),
    postToSalesReturnWorkflowWithActionCandidates(SUMMARY_KPI_ACTION_CANDIDATES, body, signal),
  ]);

  if (listRes.error) {
    throw new Error(listRes.error);
  }
  if (!listRes.data || listRes.data.length === 0) {
    return { rows: [], totalCount: 0, summary: { totalReturn: 0, totalItemsReturned: 0, totalSubtotal: 0, totalTax: 0, totalAmountRefunded: 0 } };
  }
  if (listRes.data[0]?.status === '304') {
    throw new Error('Authentication required');
  }
  const parsed = parseEnvelopePayload(listRes.data[0], ['SalesReturnHeader', 'SalesReturnSummary', 'salesReturnSummary', 'SalesReturn']);
  const rows = extractRowsFromUnknown(parsed).map(toSalesReturnSummaryRow);
  const explicitTotal = extractTotalFromUnknown(parsed, listRes.data[0]);
  const totalCount = estimateTotal(rows.length, safePage, safePageSize, explicitTotal);
  const kpiParsed = kpiRes.data?.length
    ? parseSummaryFromEnvelopeRow(kpiRes.data[0], [
      'SalesReturnSummaryKPI',
      'salesReturnSummaryKPI',
      'SalesReturnKPI',
      'SalesReturnSummary',
    ])
    : null;
  const summary = kpiParsed ? parseSalesReturnKpi(kpiParsed) : aggregateSummaryKpiFromRows(rows);
  return { rows, totalCount, summary };
}

function parseDetailKpi(parsed: unknown): SalesReturnDetailSummary {
  const row = Array.isArray(parsed)
    ? (parsed.find(isPlainRecord) ?? null)
    : isPlainRecord(parsed)
      ? parsed
      : null;
  if (!row) return { totalItemsReturned: 0, totalSubtotal: 0, totalTax: 0, totalAmountRefunded: 0 };
  return {
    totalItemsReturned: firstFiniteNumber(row, ['TotalItemsReturned', 'totalItemsReturned', 'TotalItems', 'totalItems', 'TotalItemCount']),
    totalSubtotal: firstFiniteNumber(row, ['TotalSubtotal', 'totalSubtotal', 'SubTotal', 'Subtotal', 'subtotal']),
    totalTax: firstFiniteNumber(row, ['TotalTax', 'totalTax', 'TaxAmount', 'taxAmount']),
    totalAmountRefunded: firstFiniteNumber(row, ['TotalAmountRefunded', 'totalAmountRefunded', 'TotalRefunded', 'TotalAmount', 'totalAmount']),
  };
}

export function aggregateDetailKpiFromRows(rows: readonly SalesReturnDetailRow[]): SalesReturnDetailSummary {
  return {
    totalItemsReturned: rows.length,
    totalSubtotal: rows.reduce((s, r) => s + r.subtotal, 0),
    totalTax: rows.reduce((s, r) => s + r.totalTaxAmt, 0),
    totalAmountRefunded: rows.reduce((s, r) => s + r.totalAmt, 0),
  };
}

export async function fetchSalesReturnDetailPage(
  args: {
    page: number;
    pageSize: number;
    search: string;
    advancedFilters: SalesReturnDetailAdvancedFilters;
  },
  signal?: AbortSignal,
): Promise<{ rows: SalesReturnDetailRow[]; totalCount: number; summary: SalesReturnDetailSummary }> {
  const safePage = Math.max(1, args.page);
  const safePageSize = Math.max(1, args.pageSize);
  const body: Record<string, unknown> = {
    limit: safePageSize,
    upto: (safePage - 1) * safePageSize,
  };
  attachSalesReturnDetailFilterPayload(body, args.search, args.advancedFilters);

  const [listRes, kpiRes] = await Promise.all([
    postToSalesReturnWorkflowWithActionCandidates(DETAIL_LIST_ACTION_CANDIDATES, body, signal),
    postToSalesReturnWorkflowWithActionCandidates(DETAIL_KPI_ACTION_CANDIDATES, body, signal),
  ]);

  if (listRes.error) {
    throw new Error(listRes.error);
  }
  if (!listRes.data || listRes.data.length === 0) {
    return { rows: [], totalCount: 0, summary: { totalItemsReturned: 0, totalSubtotal: 0, totalTax: 0, totalAmountRefunded: 0 } };
  }
  if (listRes.data[0]?.status === '304') {
    throw new Error('Authentication required');
  }
  const parsed = parseEnvelopePayload(listRes.data[0], ['SalesReturnDetailItems', 'SalesReturnDetails', 'salesReturnDetails', 'SalesReturnDetail']);
  const rows = extractRowsFromUnknown(parsed).map(toSalesReturnDetailRow);
  const explicitTotal = extractTotalFromUnknown(parsed, listRes.data[0]);
  const totalCount = estimateTotal(rows.length, safePage, safePageSize, explicitTotal);
  const kpiParsed = kpiRes.data?.length
    ? parseSummaryFromEnvelopeRow(kpiRes.data[0], [
      'SalesReturnDetailsKPI',
      'salesReturnDetailsKPI',
      'SalesReturnKPI',
      'SalesReturnSummary',
    ])
    : null;
  const summary = kpiParsed ? parseDetailKpi(kpiParsed) : aggregateDetailKpiFromRows(rows);
  return { rows, totalCount, summary };
}

function mimeTypeFromFileNameHint(name: string): string | undefined {
  const n = name.toLowerCase();
  if (n.endsWith('.pdf')) return 'application/pdf';
  if (/\.(png|jpe?g|gif|webp|bmp|svg)$/.test(n)) return 'image/*';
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

/** Loads sales return invoice binary for in-app preview (`showFilePreview` on sales return report workflow). */
export async function fetchSalesReturnInvoicePreview(
  fileId: string,
  signal?: AbortSignal,
  fileNameHint?: string,
): Promise<{ blob: Blob; mimeType: string } | { error: string }> {
  const id = fileId?.trim();
  if (!id) {
    return { error: 'Missing FileID' };
  }

  const { data, error } = await postToWorkflow<ArrayBuffer>(
    SALES_RETURN_WORKFLOW_ID,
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

