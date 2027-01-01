import { postToWorkflow } from '@/lib/api';
import { stripPatientTitlePrefix } from '@/lib/patientDisplay';
import {
  billDateToPayloadFormatDdMmYyyy,
  billDateToPayloadFormatMmDdYyyy,
  parseCommaSeparatedWorkflowNames,
  type PharmacyBillDatePayloadStyle,
} from '@/lib/pharmacySalesSummaryWorkflow';

export const PHARMACY_TAX_COLLECTION_WORKFLOW_ID = 'wf-taxcollectionsummary';

export type PharmacyTaxCollectionAdvancedFilters = {
  billNo: string;
  billDateFrom: string;
  billDateTo: string;
  taxRate: string;
  hsnCode: string;
  productName: string;
};

export const emptyPharmacyTaxCollectionAdvancedFilters = (): PharmacyTaxCollectionAdvancedFilters => ({
  billNo: '',
  billDateFrom: '',
  billDateTo: '',
  taxRate: '',
  hsnCode: '',
  productName: '',
});

export type TaxCollectionSummaryRow = {
  id: string;
  taxRatePct: number;
  taxRatePctString?: string;
  taxRateList?: string[];
  taxableAmount: number;
  sgst: number;
  cgst: number;
  totalTaxAmount: number;
  netAmount: number;
};

export type TaxCollectionDetailRow = {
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

const TAX_ADVANCED_COLUMN_KEYS: Record<
  Exclude<keyof PharmacyTaxCollectionAdvancedFilters, 'billDateFrom' | 'billDateTo'>,
  string
> = {
  billNo: 'InvoiceNumber',
  // Keep aligned with sales-details pattern (DB-like column names in payload + *col aliases).
  taxRate: 'TaxRate',
  hsnCode: 'HSNCode',
  /** DB column is `Name`. */
  productName: 'Name',
};

const TAX_LIST_SEARCH_WF_KEY = 'searchParams';
const TAX_BILL_DATE_FROM_WF_KEY = 'invoiceDateFrom';
const TAX_BILL_DATE_TO_WF_KEY = 'invoiceDateTo';

const TAX_FILTER_COL_ALIAS: Record<string, string> = {
  [TAX_LIST_SEARCH_WF_KEY]: 'searchparamscol',
  [TAX_ADVANCED_COLUMN_KEYS.billNo]: 'invoicenumbercol',
  [TAX_ADVANCED_COLUMN_KEYS.taxRate]: 'taxratecol',
  [TAX_ADVANCED_COLUMN_KEYS.hsnCode]: 'hsncode',
  [TAX_ADVANCED_COLUMN_KEYS.productName]: 'productcol',
  [TAX_BILL_DATE_FROM_WF_KEY]: 'invoicedatefromcol',
  [TAX_BILL_DATE_TO_WF_KEY]: 'invoicedatetocol',
};

function setTaxFilterFieldWithColAlias(
  body: Record<string, unknown>,
  columnKey: string,
  value: string | number | boolean,
): void {
  body[columnKey] = value;
  const alias = TAX_FILTER_COL_ALIAS[columnKey];
  if (!alias) return;
  body[alias] =
    columnKey === TAX_BILL_DATE_FROM_WF_KEY || columnKey === TAX_BILL_DATE_TO_WF_KEY
      ? 'InvoiceDate'
      : columnKey === TAX_ADVANCED_COLUMN_KEYS.hsnCode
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

function mapPatientTypeLine(raw: string): TaxCollectionDetailRow['patientType'] {
  const v = raw.trim().toLowerCase();
  if (v === 'counter') return 'Counter';
  if (v === 'inpatient' || v === 'ip' || v.includes('in-patient')) return 'Inpatient';
  return 'Outpatient';
}

export function mapWorkflowRowToTaxDetail(r: Record<string, unknown>): TaxCollectionDetailRow {
  const id =
    r.rowID != null
      ? String(r.rowID)
      : r.RowID != null
        ? String(r.RowID)
        : r.LineItem_GDID != null
          ? String(r.LineItem_GDID)
          : `tax-${Math.random().toString(36).slice(2, 11)}`;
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

function mapWorkflowRowToTaxSummary(r: Record<string, unknown>, i: number): TaxCollectionSummaryRow {
  const rate = pickNum(r, ['TaxRate', 'TaxRatePct', 'TaxPercent', 'TaxPercentage', 'TotalTaxPercent', 'TotalTaxPercentage', 'taxRate', 'taxPercent', 'taxRatePct'], 0);
  
  const rawRates = r.TaxRates ?? r.taxRates;
  let taxRatePctString: string | undefined = undefined;
  let taxRateList: string[] | undefined = undefined;
  if (rawRates != null && String(rawRates).trim() !== '') {
    const list = String(rawRates)
      .split(',')
      .map((x) => {
        const trimmed = x.trim();
        return trimmed.endsWith('%') ? trimmed : `${trimmed}%`;
      });
    taxRateList = list;
    taxRatePctString = list.join(', ');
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
    id: `${rate || 'rate'}-${i}`,
    taxRatePct: rate,
    taxRatePctString,
    taxRateList,
    taxableAmount,
    sgst,
    cgst,
    totalTaxAmount,
    netAmount,
  };
}

function hasAnyTaxCollectionFilter(listSearch: string, advanced: PharmacyTaxCollectionAdvancedFilters): boolean {
  if (listSearch.trim() !== '') return true;
  return Object.values(advanced).some((v) => String(v).trim() !== '');
}

export function countPharmacyTaxCollectionAppliedFilters(
  listSearch: string,
  advanced: PharmacyTaxCollectionAdvancedFilters,
): number {
  let n = 0;
  if (listSearch.trim() !== '') n += 1;
  const keys: (keyof typeof TAX_ADVANCED_COLUMN_KEYS)[] = [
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

function appendTaxCollectionFiltersToBody(
  body: Record<string, unknown>,
  listSearch: string,
  advanced: PharmacyTaxCollectionAdvancedFilters,
  billDateStyle: PharmacyBillDatePayloadStyle = 'ddMmYyyy',
): void {
  if (!hasAnyTaxCollectionFilter(listSearch, advanced)) return;
  const fmtDate =
    billDateStyle === 'mmDdYyyy' ? billDateToPayloadFormatMmDdYyyy : billDateToPayloadFormatDdMmYyyy;

  const q = listSearch.trim();
  if (q) {
    setTaxFilterFieldWithColAlias(body, TAX_LIST_SEARCH_WF_KEY, q);
  }

  (Object.keys(TAX_ADVANCED_COLUMN_KEYS) as (keyof typeof TAX_ADVANCED_COLUMN_KEYS)[]).forEach((k) => {
    const v = String(advanced[k] ?? '').trim();
    if (!v) return;
    setTaxFilterFieldWithColAlias(body, TAX_ADVANCED_COLUMN_KEYS[k], v);
  });

  const fromD = (advanced.billDateFrom ?? '').trim();
  const toD = (advanced.billDateTo ?? '').trim();
  if (fromD) {
    setTaxFilterFieldWithColAlias(body, TAX_BILL_DATE_FROM_WF_KEY, fmtDate(fromD));
  }
  if (toD) {
    setTaxFilterFieldWithColAlias(body, TAX_BILL_DATE_TO_WF_KEY, fmtDate(toD));
  }
}

function attachTaxCollectionFilterPayload(
  body: Record<string, unknown>,
  listSearch: string,
  advanced: PharmacyTaxCollectionAdvancedFilters,
  billDateStyle: PharmacyBillDatePayloadStyle = 'ddMmYyyy',
): void {
  body.isFilterApplied = String(hasAnyTaxCollectionFilter(listSearch, advanced));
  appendTaxCollectionFiltersToBody(body, listSearch, advanced, billDateStyle);
}

type WorkflowEnvelope = {
  response?: string;
} & Record<string, unknown>;

function isPlainRecord(x: unknown): x is Record<string, unknown> {
  return x != null && typeof x === 'object' && !Array.isArray(x);
}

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

function estimateTotal(pageLen: number, page: number, pageSize: number, explicit?: number): number {
  if (explicit != null) return Math.max(0, explicit);
  if (pageLen < pageSize) return (page - 1) * pageSize + pageLen;
  if (pageLen > 0) return page * pageSize + 1;
  return 0;
}

/**
 * Consolidate detail rows that share the same Sale_ID **and** TaxRate into a
 * single row by summing their monetary columns.  Non-numeric / metadata fields
 * are taken from the first occurrence in each group.
 */
function consolidateDetailRows(rows: TaxCollectionDetailRow[]): TaxCollectionDetailRow[] {
  if (rows.length <= 1) return rows;

  const map = new Map<string, TaxCollectionDetailRow>();

  for (const row of rows) {
    const key = `${row.saleId}__${row.taxRatePct}`;
    const existing = map.get(key);
    if (existing) {
      // Sum the numeric amount columns
      existing.subtotal = Math.round((existing.subtotal + row.subtotal) * 100) / 100;
      existing.taxableAmount = Math.round((existing.taxableAmount + row.taxableAmount) * 100) / 100;
      existing.discountAmount = Math.round((existing.discountAmount + row.discountAmount) * 100) / 100;
      existing.igstAmt = Math.round((existing.igstAmt + row.igstAmt) * 100) / 100;
      existing.sgstAmt = Math.round((existing.sgstAmt + row.sgstAmt) * 100) / 100;
      existing.cgstAmt = Math.round((existing.cgstAmt + row.cgstAmt) * 100) / 100;
      existing.totalTaxAmt = Math.round((existing.totalTaxAmt + row.totalTaxAmt) * 100) / 100;
      existing.totalAmt = Math.round((existing.totalAmt + row.totalAmt) * 100) / 100;
      if (row.productName && row.productName !== '—' && !existing.productName.includes(row.productName)) {
        existing.productName = existing.productName === '—' || !existing.productName ? row.productName : `${existing.productName}, ${row.productName}`;
      }
      if (row.hsnCode && row.hsnCode !== '—' && !existing.hsnCode.includes(row.hsnCode)) {
        existing.hsnCode = existing.hsnCode === '—' || !existing.hsnCode ? row.hsnCode : `${existing.hsnCode}, ${row.hsnCode}`;
      }
    } else {
      // Clone so we don't mutate the original mapped row
      map.set(key, { ...row });
    }
  }

  return Array.from(map.values());
}

function parseRows(raw: string): { rows: TaxCollectionDetailRow[]; totalFromResponse?: number } {
  const parsed: unknown = JSON.parse(raw);
  if (Array.isArray(parsed)) {
    const totalFromResponse = pickTotalFromEnvelope(null, parsed);
    const mapped = parsed.map((row) => mapWorkflowRowToTaxDetail(row as Record<string, unknown>));
    return { rows: consolidateDetailRows(mapped), totalFromResponse };
  }
  if (isPlainRecord(parsed)) {
    const totalFromResponse = pickTotalFromEnvelope(parsed);
    const list = parsed.data ?? parsed.rows ?? parsed.list ?? parsed.Records ?? parsed.records;
    if (Array.isArray(list)) {
      const mapped = (list as Record<string, unknown>[]).map((row) => mapWorkflowRowToTaxDetail(row));
      return {
        rows: consolidateDetailRows(mapped),
        totalFromResponse,
      };
    }
  }
  return { rows: [] };
}

/**
 * Parse the workflow response into individual detail rows **without** consolidation.
 * Used by the fetch-more-to-fill loop so we can accumulate raw rows across
 * multiple server batches before consolidating once.
 */
function parseRawDetailRows(raw: string): { rows: TaxCollectionDetailRow[]; totalFromResponse?: number; rawCount: number } {
  const parsed: unknown = JSON.parse(raw);
  if (Array.isArray(parsed)) {
    const totalFromResponse = pickTotalFromEnvelope(null, parsed);
    const mapped = parsed.map((row) => mapWorkflowRowToTaxDetail(row as Record<string, unknown>));
    return { rows: mapped, totalFromResponse, rawCount: parsed.length };
  }
  if (isPlainRecord(parsed)) {
    const totalFromResponse = pickTotalFromEnvelope(parsed);
    const list = parsed.data ?? parsed.rows ?? parsed.list ?? parsed.Records ?? parsed.records;
    if (Array.isArray(list)) {
      const mapped = (list as Record<string, unknown>[]).map((row) => mapWorkflowRowToTaxDetail(row));
      return { rows: mapped, totalFromResponse, rawCount: list.length };
    }
  }
  return { rows: [], rawCount: 0 };
}

function parseSummaryRows(raw: string): TaxCollectionSummaryRow[] {
  const parsed: unknown = JSON.parse(raw);
  if (Array.isArray(parsed)) {
    return parsed.map((row, i) => mapWorkflowRowToTaxSummary(row as Record<string, unknown>, i));
  }
  if (isPlainRecord(parsed)) {
    const list = parsed.data ?? parsed.rows ?? parsed.list ?? parsed.Records ?? parsed.records;
    if (Array.isArray(list)) {
      return (list as Record<string, unknown>[]).map((row, i) => mapWorkflowRowToTaxSummary(row, i));
    }
    return [mapWorkflowRowToTaxSummary(parsed, 0)];
  }
  return [];
}

export type PharmacyTaxCollectionListParams = {
  page: number;
  pageSize: number;
  search: string;
  advancedFilters: PharmacyTaxCollectionAdvancedFilters;
};

export type PharmacyTaxCollectionSummaryParams = {
  search: string;
  advancedFilters: PharmacyTaxCollectionAdvancedFilters;
};

export async function fetchPharmacyTaxCollectionInitialRecords(
  params: PharmacyTaxCollectionListParams,
  signal?: AbortSignal,
): Promise<{ rows: TaxCollectionDetailRow[]; totalCount: number; error?: string }> {
  const { page, pageSize, search, advancedFilters } = params;
  const safePage = Math.max(1, page);
  const limit = Math.max(1, pageSize);
  let upto = (safePage - 1) * limit;

  const body: Record<string, unknown> = { action: 'getInitialRecords', limit, upto };
  attachTaxCollectionFilterPayload(body, search, advancedFilters);

  const { data, error } = await postToWorkflow<WorkflowEnvelope[]>(
    PHARMACY_TAX_COLLECTION_WORKFLOW_ID,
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
    console.error('Pharmacy tax collection: parse response failed', e);
    return { rows: [], totalCount: 0, error: 'Invalid response' };
  }
}

export async function fetchPharmacyTaxCollectionSummary(
  params: PharmacyTaxCollectionSummaryParams,
  signal?: AbortSignal,
): Promise<{ rows: TaxCollectionSummaryRow[]; error?: string }> {
  const { search, advancedFilters } = params;
  
  const summaryBody: Record<string, unknown> = { action: 'getTaxSummary' };
  attachTaxCollectionFilterPayload(summaryBody, search, advancedFilters, 'mmDdYyyy');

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
    PHARMACY_TAX_COLLECTION_WORKFLOW_ID,
    summaryBody,
    signal,
  );

  if (summaryResult.error) return { rows: [], error: summaryResult.error };
  const data = summaryResult.data;
  if (!data || !Array.isArray(data) || data.length === 0) return { rows: [] };
  if ((data[0] as { status?: string } | undefined)?.status === '304') {
    return { rows: [], error: 'Authentication required' };
  }
  
  let summaryRows: TaxCollectionSummaryRow[] = [];
  
  if (data[0] && 'TaxabaleAmount' in data[0]) {
    // The server returned the array directly instead of a stringified response payload
    summaryRows = parseSummaryRows(JSON.stringify(data));
  } else {
    const first = data[0];
    const raw = first?.response;
    if (raw == null || raw === '') return { rows: [] };
    summaryRows = parseSummaryRows(String(raw));
  }
  
  try {
    // Filter summaryRows based on taxRate filter if present
    if (advancedFilters?.taxRate) {
      const rawFilter = advancedFilters.taxRate.trim();
      if (rawFilter) {
        const allowedRates = rawFilter
          .split(',')
          .map((r) => r.trim())
          .filter(Boolean);

        if (allowedRates.length > 0) {
          summaryRows = summaryRows.filter((row) => {
            // Drop any pre-existing Grand Total row so it gets recalculated properly
            if (
              row.taxRatePctString === 'Grand Total' ||
              (typeof row.id === 'string' && row.id.includes('grand-total'))
            ) {
              return false;
            }

            return allowedRates.some((allowed) => {
              const parsedAllowed = parseFloat(allowed);
              if (!isNaN(parsedAllowed) && parsedAllowed === row.taxRatePct) {
                return true;
              }
              if (row.taxRatePctString === allowed) return true;
              return false;
            });
          });
        }
      }
    }

    // Compute grand total if there are multiple rows and no grand total exists
    const hasGrandTotal = summaryRows.some((r) => r.taxRatePctString === 'Grand Total');
    if (summaryRows.length > 0 && !hasGrandTotal) {
      const totalTaxable = summaryRows.reduce((sum, d) => sum + d.taxableAmount, 0);
      const totalSgst = summaryRows.reduce((sum, d) => sum + d.sgst, 0);
      const totalCgst = summaryRows.reduce((sum, d) => sum + d.cgst, 0);
      const totalTax = summaryRows.reduce((sum, d) => sum + d.totalTaxAmount, 0);
      const totalNet = summaryRows.reduce((sum, d) => sum + d.netAmount, 0);

      summaryRows.push({
        id: 'summary-rate-grand-total',
        taxRatePct: 0,
        taxRatePctString: 'Grand Total',
        taxableAmount: Math.round(totalTaxable * 100) / 100,
        sgst: Math.round(totalSgst * 100) / 100,
        cgst: Math.round(totalCgst * 100) / 100,
        totalTaxAmount: Math.round(totalTax * 100) / 100,
        netAmount: Math.round(totalNet * 100) / 100,
      });
    }

    return { rows: summaryRows };
  } catch (e) {
    console.error('Pharmacy tax collection summary parse failed', e);
    return { rows: [], error: 'Parse failed' };
  }
}

export async function fetchPharmacyTaxCollectionPatientNames(
  searchQuery: string,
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
      action: 'getPatientNames',
      searchParams: query,
    };

    const { data, error } = await postToWorkflow<Array<Record<string, unknown>>>(
      PHARMACY_TAX_COLLECTION_WORKFLOW_ID,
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

    const extracted = data
      .map((r) => r.PatientName ?? r.patientName ?? r.PatientNames ?? r.patientNames)
      .filter(Boolean);

    if (extracted.length > 0) {
      const allNames = extracted.flatMap((n) => parseCommaSeparatedWorkflowNames(n));
      if (allNames.length > 0) {
        return { names: Array.from(new Set(allNames)) };
      }
    }

    const rawNames = row.PatientNames ?? row.patientNames;
    const names = parseCommaSeparatedWorkflowNames(rawNames);
    if (names.length > 0) {
      return { names };
    }
  }

  return { names: [], error: lastError };
}

