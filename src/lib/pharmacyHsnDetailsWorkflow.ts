import { postToWorkflow } from '@/lib/api';
import {
  billDateToPayloadFormatDdMmYyyy,
  billDateToPayloadFormatMmDdYyyy,
  type PharmacyBillDatePayloadStyle,
} from '@/lib/pharmacySalesSummaryWorkflow';

export const PHARMACY_HSN_DETAILS_WORKFLOW_ID = 'wf-hsndetailsreport';

export type PharmacyHsnDetailsAdvancedFilters = {
  billNo: string;
  billDateFrom: string;
  billDateTo: string;
  taxRate: string;
  hsnCode: string;
  productName: string;
};

export const emptyPharmacyHsnDetailsAdvancedFilters = (): PharmacyHsnDetailsAdvancedFilters => ({
  billNo: '',
  billDateFrom: '',
  billDateTo: '',
  taxRate: '',
  hsnCode: '',
  productName: '',
});

export type HsnDetailsSummaryRow = {
  id: string;
  hsnCode: string;
  hsnCodeList?: string[];
  taxRatePct: number;
  taxRatePctString?: string;
  taxableAmount: number;
  sgst: number;
  cgst: number;
  totalTaxAmount: number;
  netAmount: number;
};

export type HsnDetailsDetailRow = {
  id: string;
  saleId: string;
  billNo: string;
  billDate: string;
  hsnCode: string;
  productName: string;
  patientName: string;
  patientType: 'Counter' | 'Inpatient' | 'Outpatient';
  ipOpNumber: string;
  taxRatePct: number;
  subtotal: number;
  taxableAmount: number;
  discountPct: number;
  discountAmount: number;
  igstAmt: number;
  sgstAmt: number;
  cgstAmt: number;
  totalTaxAmt: number;
  totalAmt: number;
  createdOn?: string;
  organizationGdid?: string;
};

const HSN_ADVANCED_COLUMN_KEYS: Record<
  Exclude<keyof PharmacyHsnDetailsAdvancedFilters, 'billDateFrom' | 'billDateTo'>,
  string
> = {
  billNo: 'InvoiceNumber',
  taxRate: 'TaxRate',
  hsnCode: 'HSNCode',
  productName: 'Name',
};

const HSN_LIST_SEARCH_WF_KEY = 'searchParams';
const HSN_BILL_DATE_FROM_WF_KEY = 'invoiceDateFrom';
const HSN_BILL_DATE_TO_WF_KEY = 'invoiceDateTo';

const HSN_FILTER_COL_ALIAS: Record<string, string> = {
  [HSN_LIST_SEARCH_WF_KEY]: 'searchparamscol',
  [HSN_ADVANCED_COLUMN_KEYS.billNo]: 'invoicenumbercol',
  [HSN_ADVANCED_COLUMN_KEYS.taxRate]: 'taxratecol',
  [HSN_ADVANCED_COLUMN_KEYS.hsnCode]: 'hsncode',
  [HSN_ADVANCED_COLUMN_KEYS.productName]: 'productcol',
  [HSN_BILL_DATE_FROM_WF_KEY]: 'invoicedatefromcol',
  [HSN_BILL_DATE_TO_WF_KEY]: 'invoicedatetocol',
};

function setHsnFilterFieldWithColAlias(
  body: Record<string, unknown>,
  columnKey: string,
  value: string | number | boolean,
): void {
  body[columnKey] = value;
  const alias = HSN_FILTER_COL_ALIAS[columnKey];
  if (!alias) return;
  body[alias] =
    columnKey === HSN_BILL_DATE_FROM_WF_KEY || columnKey === HSN_BILL_DATE_TO_WF_KEY
      ? 'InvoiceDate'
      : columnKey === HSN_ADVANCED_COLUMN_KEYS.hsnCode
        ? 'HsnCode'
        : columnKey;
}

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
    if (s) return s;
  }
  return fallback;
}

function mapPatientTypeLine(raw: string): HsnDetailsDetailRow['patientType'] {
  const v = raw.trim().toLowerCase();
  if (v === 'counter') return 'Counter';
  if (v === 'inpatient' || v === 'ip' || v.includes('in-patient')) return 'Inpatient';
  return 'Outpatient';
}

export function mapWorkflowRowToHsnDetail(r: Record<string, unknown>): HsnDetailsDetailRow {
  const id =
    r.rowID != null
      ? String(r.rowID)
      : r.RowID != null
        ? String(r.RowID)
        : r.LineItem_GDID != null
          ? String(r.LineItem_GDID)
          : `hsn-${Math.random().toString(36).slice(2, 11)}`;
  return {
    id,
    saleId: pickStr(r, ['Sale_ID', 'SaleID', 'saleId'], ''),
    billNo: pickStr(r, ['InvoiceNumber', 'BillNo', 'billNo'], '—'),
    billDate: pickStr(r, ['InvoiceDate', 'BillDate', 'billDate'], '—'),
    hsnCode: pickStr(r, ['HsnCode', 'HSNCode', 'HSN_Code', 'HSN', 'hsnCode', 'hsn'], '—'),
    productName: pickStr(r, ['Name', 'ProductName', 'ItemName', 'Product_Name', 'name', 'productName', 'Product', 'product', 'item_name'], '—'),
    patientName: pickStr(r, ['PatientFullName', 'PatientName', 'patientFullName', 'patientName'], '—'),
    patientType: mapPatientTypeLine(pickStr(r, ['PatientType', 'patientType'], 'Outpatient')),
    ipOpNumber: pickStr(r, ['IPNumber', 'IP_OP_Number', 'ipOpNumber', 'IPOPNumber'], '—'),
    taxRatePct: pickNum(r, ['TaxRate', 'TaxRatePct', 'TaxPercent', 'taxRate'], 0),
    subtotal: pickNum(r, ['TaxabaleAmount', 'TaxableAmount', 'TaxableAmt', 'SubtotalAfterDiscount'], 0),
    taxableAmount: pickNum(r, ['TaxabaleAmount', 'TaxableAmount', 'TaxableAmt', 'Subtotal', 'SubTotal', 'subtotal'], 0),
    discountPct: pickNum(r, ['Discount', 'DiscountPercent', 'DiscountPercentage', 'DiscountPct', 'DiscPct'], 0),
    discountAmount: pickNum(r, ['DiscountAmount', 'DiscAmt', 'DiscountAmt', 'discAmt'], 0),
    igstAmt: pickNum(r, ['IGSTAmount', 'IGSTAmt', 'igstAmt', 'IGST'], 0),
    sgstAmt: pickNum(r, ['SGSTAmount', 'SGSTAmt', 'sgstAmt', 'SGST'], 0),
    cgstAmt: pickNum(r, ['CGSTAmount', 'CGSTAmt', 'cgstAmt', 'CGST'], 0),
    totalTaxAmt: pickNum(r, ['TaxAmount', 'TotalTaxAmount', 'TotalTaxAmt', 'totalTaxAmt'], 0),
    totalAmt: pickNum(r, ['Total', 'NetAmount', 'TotalAmount', 'totalAmt', 'netAmount', 'total', 'NetAmt', 'netAmt', 'TotalAmt'], 0),
    createdOn: pickStr(r, ['CreatedOn', 'createdOn', 'InvoiceDate'], '—'),
    organizationGdid: pickStr(r, ['Organization_GDID', 'OrganizationGDID', 'organizationGdid'], ''),
  };
}

function mapWorkflowRowToHsnSummary(r: Record<string, unknown>, i: number): HsnDetailsSummaryRow {
  const hsnCode = pickStr(r, ['HsnCode', 'HSNCode', 'HSN_Code', 'HSN', 'hsnCode', 'hsn'], '—');

  const rawHsn = r.HsnCodes ?? r.HSNCodes ?? r.hsnCodes ?? r.HsnCode ?? r.HSNCode;
  let hsnCodeList: string[] | undefined;
  let resolvedHsn = hsnCode;
  if (rawHsn != null && String(rawHsn).trim() !== '' && String(rawHsn).includes(',')) {
    hsnCodeList = String(rawHsn)
      .split(',')
      .map((x) => x.trim())
      .filter(Boolean);
    if (hsnCodeList.length > 0) {
      resolvedHsn = hsnCodeList.join(', ');
    }
  }

  const rate = pickNum(r, ['TaxRate', 'TaxRatePct', 'TaxPercent', 'TaxPercentage', 'TotalTaxPercent', 'TotalTaxPercentage', 'taxRate', 'taxPercent', 'taxRatePct'], 0);
  const rawRates = r.TaxRates ?? r.taxRates;
  let taxRatePctString: string | undefined;
  if (rawRates != null && String(rawRates).trim() !== '') {
    taxRatePctString = String(rawRates)
      .split(',')
      .map((x) => {
        const trimmed = x.trim();
        return trimmed.endsWith('%') ? trimmed : `${trimmed}%`;
      })
      .join(', ');
  }

  const sgst = pickNum(r, ['SGSTAmount', 'SGSTAmt', 'SGST', 'sgst', 'sgstAmt'], 0);
  const cgst = pickNum(r, ['CGSTAmount', 'CGSTAmt', 'CGST', 'cgst', 'cgstAmt'], 0);
  const igst = pickNum(r, ['IGSTAmount', 'IGSTAmt', 'IGST', 'igst', 'igstAmt'], 0);

  const parsedTax = pickNum(r, ['TotalTaxAmount', 'TotalTaxAmt', 'TaxAmount', 'TaxAmt', 'Total', 'totalTaxAmount', 'totalTaxAmt', 'taxAmount', 'taxAmt', 'TotalTax', 'totalTax'], 0);
  const totalTaxAmount = parsedTax || (sgst + cgst + igst);

  const netAmount = pickNum(r, ['NetAmount', 'TotalAmount', 'netAmount', 'Total', 'totalAmt', 'total', 'NetAmt', 'netAmt', 'TotalAmt'], 0);

  const parsedTaxable = pickNum(r, ['TaxabaleAmount', 'TaxableAmount', 'TaxableAmt', 'taxableAmount', 'taxableAmt', 'SubTotal', 'Subtotal', 'subtotal', 'TotalTaxableValue', 'TaxableValue', 'taxableValue', 'SubTotalAmt', 'SubtotalAmt', 'subTotal'], 0);
  const taxableAmount = parsedTaxable || (netAmount - totalTaxAmount);

  return {
    id: `${resolvedHsn || 'hsn'}-${i}`,
    hsnCode: resolvedHsn,
    hsnCodeList,
    taxRatePct: rate,
    taxRatePctString,
    taxableAmount,
    sgst,
    cgst,
    totalTaxAmount,
    netAmount,
  };
}

function hasAnyHsnDetailsFilter(listSearch: string, advanced: PharmacyHsnDetailsAdvancedFilters): boolean {
  if (listSearch.trim() !== '') return true;
  return Object.values(advanced).some((v) => String(v).trim() !== '');
}

export function countPharmacyHsnDetailsAppliedFilters(
  listSearch: string,
  advanced: PharmacyHsnDetailsAdvancedFilters,
): number {
  let n = 0;
  if (listSearch.trim() !== '') n += 1;
  const keys: (keyof typeof HSN_ADVANCED_COLUMN_KEYS)[] = [
    'billNo',
    'taxRate',
    'hsnCode',
    'productName',
  ];
  for (const k of keys) {
    if (String(advanced[k] ?? '').trim() !== '') n += 1;
  }
  const hasBillDateRange =
    (advanced.billDateFrom ?? '').trim() !== '' || (advanced.billDateTo ?? '').trim() !== '';
  if (hasBillDateRange) n += 1;
  return n;
}

function appendHsnDetailsFiltersToBody(
  body: Record<string, unknown>,
  listSearch: string,
  advanced: PharmacyHsnDetailsAdvancedFilters,
  billDateStyle: PharmacyBillDatePayloadStyle = 'ddMmYyyy',
): void {
  if (!hasAnyHsnDetailsFilter(listSearch, advanced)) return;
  const fmtDate =
    billDateStyle === 'mmDdYyyy' ? billDateToPayloadFormatMmDdYyyy : billDateToPayloadFormatDdMmYyyy;

  const q = listSearch.trim();
  if (q) {
    setHsnFilterFieldWithColAlias(body, HSN_LIST_SEARCH_WF_KEY, q);
  }

  (Object.keys(HSN_ADVANCED_COLUMN_KEYS) as (keyof typeof HSN_ADVANCED_COLUMN_KEYS)[]).forEach((k) => {
    const v = String(advanced[k] ?? '').trim();
    if (!v) return;
    setHsnFilterFieldWithColAlias(body, HSN_ADVANCED_COLUMN_KEYS[k], v);
  });

  const fromD = (advanced.billDateFrom ?? '').trim();
  const toD = (advanced.billDateTo ?? '').trim();
  if (fromD) {
    setHsnFilterFieldWithColAlias(body, HSN_BILL_DATE_FROM_WF_KEY, fmtDate(fromD));
  }
  if (toD) {
    setHsnFilterFieldWithColAlias(body, HSN_BILL_DATE_TO_WF_KEY, fmtDate(toD));
  }
}

function attachHsnDetailsFilterPayload(
  body: Record<string, unknown>,
  listSearch: string,
  advanced: PharmacyHsnDetailsAdvancedFilters,
  billDateStyle: PharmacyBillDatePayloadStyle = 'ddMmYyyy',
): void {
  body.isFilterApplied = String(hasAnyHsnDetailsFilter(listSearch, advanced));
  appendHsnDetailsFiltersToBody(body, listSearch, advanced, billDateStyle);
}

type WorkflowEnvelope = {
  response?: string;
} & Record<string, unknown>;

function isPlainRecord(x: unknown): x is Record<string, unknown> {
  return x != null && typeof x === 'object' && !Array.isArray(x);
}

function pickFiniteInt(value: unknown): number | undefined {
  if (value == null || String(value).trim() === '') return undefined;
  if (typeof value === 'number' && Number.isFinite(value)) return Math.trunc(value);
  const n = parseInt(String(value), 10);
  if (Number.isFinite(n) && !isNaN(n)) return n;
  return undefined;
}

function collectTotalCandidates(first: unknown, parsed?: unknown): unknown[] {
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
  return candidates;
}

function pickTotalFromEnvelope(first: unknown, parsed?: unknown): number | undefined {
  const keys = [
    'Count', 'TotalRecords', 'totalCount', 'TotalCount', 'recordCount', 'RecordCount',
    'TotalRowCount', 'RowCount', 'total_records', 'total_count',
  ];
  for (const k of keys) {
    for (const c of collectTotalCandidates(first, parsed)) {
      if (c == null || typeof c !== 'object' || Array.isArray(c)) continue;
      const n = pickFiniteInt((c as Record<string, unknown>)[k]);
      if (n != null) return n;
    }
  }
  return undefined;
}

/** HSN summary rows include a monetary `Total`; never use that as the page count. */
const HSN_SUMMARY_RECORD_COUNT_KEYS = [
  'TotalHSNRecords',
  'TotalHsnRecords',
  'totalHSNRecords',
  'totalHsnRecords',
];

function pickHsnSummaryRecordCount(first: unknown, parsed?: unknown): number | undefined {
  for (const k of HSN_SUMMARY_RECORD_COUNT_KEYS) {
    for (const c of collectTotalCandidates(first, parsed)) {
      if (c == null || typeof c !== 'object' || Array.isArray(c)) continue;
      const n = pickFiniteInt((c as Record<string, unknown>)[k]);
      if (n != null && n >= 0) return n;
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

function parseRawDetailRows(raw: string): { rows: HsnDetailsDetailRow[]; totalFromResponse?: number; rawCount: number } {
  const parsed: unknown = JSON.parse(raw);
  if (Array.isArray(parsed)) {
    const totalFromResponse = pickTotalFromEnvelope(null, parsed);
    const mapped = parsed.map((row) => mapWorkflowRowToHsnDetail(row as Record<string, unknown>));
    return { rows: mapped, totalFromResponse, rawCount: parsed.length };
  }
  if (isPlainRecord(parsed)) {
    const totalFromResponse = pickTotalFromEnvelope(parsed);
    const list = parsed.data ?? parsed.rows ?? parsed.list ?? parsed.Records ?? parsed.records;
    if (Array.isArray(list)) {
      const mapped = (list as Record<string, unknown>[]).map((row) => mapWorkflowRowToHsnDetail(row));
      return { rows: mapped, totalFromResponse, rawCount: list.length };
    }
  }
  return { rows: [], rawCount: 0 };
}

function parseSummaryRows(raw: string): HsnDetailsSummaryRow[] {
  const parsed: unknown = JSON.parse(raw);
  if (Array.isArray(parsed)) {
    return parsed.map((row, i) => mapWorkflowRowToHsnSummary(row as Record<string, unknown>, i));
  }
  if (isPlainRecord(parsed)) {
    const list = parsed.data ?? parsed.rows ?? parsed.list ?? parsed.Records ?? parsed.records;
    if (Array.isArray(list)) {
      return (list as Record<string, unknown>[]).map((row, i) => mapWorkflowRowToHsnSummary(row, i));
    }
    return [mapWorkflowRowToHsnSummary(parsed, 0)];
  }
  return [];
}

export type PharmacyHsnDetailsListParams = {
  page: number;
  pageSize: number;
  search: string;
  advancedFilters: PharmacyHsnDetailsAdvancedFilters;
};

export type PharmacyHsnDetailsSummaryParams = {
  page: number;
  pageSize: number;
  search: string;
  advancedFilters: PharmacyHsnDetailsAdvancedFilters;
};

export async function fetchPharmacyHsnDetailsInitialRecords(
  params: PharmacyHsnDetailsListParams,
  signal?: AbortSignal,
): Promise<{ rows: HsnDetailsDetailRow[]; totalCount: number; error?: string }> {
  const { page, pageSize, search, advancedFilters } = params;
  const safePage = Math.max(1, page);
  const limit = Math.max(1, pageSize);
  const upto = (safePage - 1) * limit;

  const body: Record<string, unknown> = { action: 'getInitialRecords', limit, upto };
  attachHsnDetailsFilterPayload(body, search, advancedFilters);

  const { data, error } = await postToWorkflow<WorkflowEnvelope[]>(
    PHARMACY_HSN_DETAILS_WORKFLOW_ID,
    body,
    signal,
  );
  if (error) return { rows: [], totalCount: 0, error };
  if (!data || !Array.isArray(data) || data.length === 0) {
    return { rows: [], totalCount: 0 };
  }
  if ((data[0] as { status?: string } | undefined)?.status === '304') {
    return { rows: [], totalCount: 0, error: 'Authentication required' };
  }

  const first = data[0];
  const raw = first?.response;
  if (raw == null || raw === '') {
    return { rows: [], totalCount: 0 };
  }

  const totalFromEnvelope = pickTotalFromEnvelope(first);

  try {
    const { rows: batchRows, totalFromResponse } = parseRawDetailRows(String(raw));

    return {
      rows: batchRows,
      totalCount: estimateTotal(
        batchRows.length, safePage, limit,
        totalFromEnvelope ?? totalFromResponse,
      ),
    };
  } catch (e) {
    console.error('Pharmacy HSN details: parse response failed', e);
    return { rows: [], totalCount: 0, error: 'Invalid response' };
  }
}

function isGrandTotalHsnRow(row: HsnDetailsSummaryRow): boolean {
  return row.hsnCode === 'Grand Total' || (typeof row.id === 'string' && row.id.includes('grand-total'));
}

export async function fetchPharmacyHsnDetailsSummary(
  params: PharmacyHsnDetailsSummaryParams,
  signal?: AbortSignal,
): Promise<{ rows: HsnDetailsSummaryRow[]; totalCount: number; totalIsExact: boolean; error?: string }> {
  const { page, pageSize, search, advancedFilters } = params;
  const safePage = Math.max(1, page);
  const limit = Math.max(1, pageSize);
  const upto = (safePage - 1) * limit;

  const summaryBody: Record<string, unknown> = { action: 'getHsnSummary', limit, upto };
  attachHsnDetailsFilterPayload(summaryBody, search, advancedFilters, 'mmDdYyyy');

  const fromIso = (advancedFilters.billDateFrom ?? '').trim();
  const toIso = (advancedFilters.billDateTo ?? '').trim();
  if (fromIso) {
    summaryBody.NfInvoiceDateFrom = billDateToPayloadFormatDdMmYyyy(fromIso);
  }
  if (toIso) {
    summaryBody.NfInvoiceDateTo = billDateToPayloadFormatDdMmYyyy(toIso);
  }

  if (typeof summaryBody.InvoiceNumber === 'string') {
    summaryBody.InvoiceNumber = summaryBody.InvoiceNumber.split(',').join('_vizcomma_');
  }
  if (typeof summaryBody.TaxRate === 'string') {
    summaryBody.TaxRate = summaryBody.TaxRate.split(',').join('_vizcomma_');
  }
  if (typeof summaryBody.HSNCode === 'string') {
    summaryBody.HSNCode = summaryBody.HSNCode.split(',').map((s) => s.trim()).join('_vizcomma_');
  }
  if (typeof summaryBody.Name === 'string') {
    summaryBody.Name = summaryBody.Name.split(',').join('_vizcomma_');
  }

  const summaryResult = await postToWorkflow<WorkflowEnvelope[]>(
    PHARMACY_HSN_DETAILS_WORKFLOW_ID,
    summaryBody,
    signal,
  );

  const empty = { rows: [] as HsnDetailsSummaryRow[], totalCount: 0, totalIsExact: true };
  if (summaryResult.error) return { ...empty, error: summaryResult.error };
  const data = summaryResult.data;
  if (!data || !Array.isArray(data) || data.length === 0) return empty;
  if ((data[0] as { status?: string } | undefined)?.status === '304') {
    return { ...empty, error: 'Authentication required' };
  }

  const first = data[0];

  let summaryRows: HsnDetailsSummaryRow[] = [];
  let explicitTotal: number | undefined;
  if (
    first &&
    ('TaxabaleAmount' in first || 'HsnCode' in first || 'HSNCode' in first || 'TaxableAmount' in first)
  ) {
    summaryRows = parseSummaryRows(JSON.stringify(data));
    explicitTotal = pickHsnSummaryRecordCount(first, data);
  } else {
    const raw = first?.response;
    if (raw == null || raw === '') return empty;
    try {
      const parsed: unknown = JSON.parse(String(raw));
      summaryRows = parseSummaryRows(String(raw));
      explicitTotal = pickHsnSummaryRecordCount(first, parsed);
    } catch (e) {
      console.error('Pharmacy HSN details summary parse failed', e);
      return { ...empty, error: 'Parse failed' };
    }
  }

  const dataRows = summaryRows.filter((row) => !isGrandTotalHsnRow(row));
  const hasExactTotal = explicitTotal != null && explicitTotal > 0;
  const isShortPage = dataRows.length < limit;
  return {
    rows: summaryRows,
    totalCount: hasExactTotal
      ? explicitTotal
      : estimateTotal(dataRows.length, safePage, limit, undefined),
    totalIsExact: hasExactTotal || isShortPage,
  };
}
