import { postToWorkflow } from '@/lib/api';
import { stripPatientTitlePrefix } from '@/lib/patientDisplay';
import type { SalesItemDetailRow } from '@/lib/pharmacySalesDetailsMockData';
import {
  billDateToPayloadFormatDdMmYyyy,
  billDateToPayloadFormatMmDdYyyy,
  emptyPharmacySalesSummaryMetrics,
  parseCommaSeparatedWorkflowNames,
  type PharmacyBillDatePayloadStyle,
  type PharmacySalesSummaryMetrics,
} from '@/lib/pharmacySalesSummaryWorkflow';

export const PHARMACY_SALES_DETAILS_WORKFLOW_ID = 'wf-salesdetailssummary';

/** Advanced filters for Pharmacy Sales Details (Advanced Search dialog + table Find). */
export type PharmacySalesDetailsAdvancedFilters = {
  saleId: string;
  patientName: string;
  doctor: string;
  patientType: string;
  ipOpNumber: string;
  billNo: string;
  billDateFrom: string;
  billDateTo: string;
  product: string;
};

export const emptyPharmacySalesDetailsAdvancedFilters = (): PharmacySalesDetailsAdvancedFilters => ({
  saleId: '',
  patientName: '',
  doctor: '',
  patientType: '',
  ipOpNumber: '',
  billNo: '',
  billDateFrom: '',
  billDateTo: '',
  product: '',
});

/** Workflow / DB column names for each advanced field (non-empty values only). */
export const PHARMACY_DETAILS_ADVANCED_COLUMN_KEYS: Record<
  Exclude<keyof PharmacySalesDetailsAdvancedFilters, 'billDateFrom' | 'billDateTo'>,
  string
> = {
  saleId: 'Sale_ID',
  patientName: 'PatientName',
  doctor: 'NetworkName',
  patientType: 'PatientType',
  ipOpNumber: 'IPNumber',
  billNo: 'InvoiceNumber',
  /** DB column is `Name` (workflow sends `Name` + `productcol` → `Name`). */
  product: 'Name',
};

const PHARMACY_DETAILS_LIST_SEARCH_WF_KEY = 'searchParams';
const PHARMACY_DETAILS_DATE_FROM_WF_KEY = 'invoiceDateFrom';
const PHARMACY_DETAILS_DATE_TO_WF_KEY = 'invoiceDateTo';

const PHARMACY_DETAILS_FILTER_COL_ALIAS: Record<string, string> = {
  [PHARMACY_DETAILS_LIST_SEARCH_WF_KEY]: 'searchparamscol',
  [PHARMACY_DETAILS_ADVANCED_COLUMN_KEYS.patientName]: 'patientcol',
  [PHARMACY_DETAILS_ADVANCED_COLUMN_KEYS.saleId]: 'saleidcol',
  [PHARMACY_DETAILS_ADVANCED_COLUMN_KEYS.doctor]: 'networknamecol',
  [PHARMACY_DETAILS_ADVANCED_COLUMN_KEYS.patientType]: 'patienttypecol',
  [PHARMACY_DETAILS_ADVANCED_COLUMN_KEYS.ipOpNumber]: 'ipnumbercol',
  [PHARMACY_DETAILS_ADVANCED_COLUMN_KEYS.billNo]: 'invoicenumbercol',
  [PHARMACY_DETAILS_ADVANCED_COLUMN_KEYS.product]: 'productcol',
  [PHARMACY_DETAILS_DATE_FROM_WF_KEY]: 'invoicedatefromcol',
  [PHARMACY_DETAILS_DATE_TO_WF_KEY]: 'invoicedatetocol',
};

function setDetailsFilterFieldWithColAlias(
  body: Record<string, unknown>,
  columnKey: string,
  value: string | number,
): void {
  body[columnKey] = value;
  const alias = PHARMACY_DETAILS_FILTER_COL_ALIAS[columnKey];
  if (alias) {
    const colName =
      columnKey === PHARMACY_DETAILS_DATE_FROM_WF_KEY || columnKey === PHARMACY_DETAILS_DATE_TO_WF_KEY
        ? 'InvoiceDate'
        : columnKey === PHARMACY_DETAILS_ADVANCED_COLUMN_KEYS.patientName
          ? 'PatientFullName'
          : columnKey;
    body[alias] = colName;
  }
}

export function hasAnyPharmacySalesDetailsFilter(
  listSearch: string,
  advanced: PharmacySalesDetailsAdvancedFilters,
): boolean {
  if (listSearch.trim() !== '') return true;
  return Object.values(advanced).some((v) => String(v).trim() !== '');
}

export function countPharmacySalesDetailsAppliedFilters(
  listSearch: string,
  advanced: PharmacySalesDetailsAdvancedFilters,
): number {
  let n = 0;
  if (listSearch.trim() !== '') n += 1;
  const keys: (keyof typeof PHARMACY_DETAILS_ADVANCED_COLUMN_KEYS)[] = [
    'saleId',
    'patientName',
    'doctor',
    'patientType',
    'ipOpNumber',
    'billNo',
    'product',
  ];
  for (const k of keys) {
    if (String(advanced[k] ?? '').trim() !== '') n += 1;
  }
  const hasBillDate =
    (advanced.billDateFrom ?? '').trim() !== '' || (advanced.billDateTo ?? '').trim() !== '';
  if (hasBillDate) n += 1;
  return n;
}

export function appendPharmacySalesDetailsFiltersToBody(
  body: Record<string, unknown>,
  listSearch: string,
  advanced: PharmacySalesDetailsAdvancedFilters,
  billDateStyle: PharmacyBillDatePayloadStyle = 'ddMmYyyy',
): void {
  if (!hasAnyPharmacySalesDetailsFilter(listSearch, advanced)) return;

  const fmtBillDate =
    billDateStyle === 'mmDdYyyy' ? billDateToPayloadFormatMmDdYyyy : billDateToPayloadFormatDdMmYyyy;

  const q = listSearch.trim();
  if (q) {
    setDetailsFilterFieldWithColAlias(body, PHARMACY_DETAILS_LIST_SEARCH_WF_KEY, q);
  }

  (Object.keys(PHARMACY_DETAILS_ADVANCED_COLUMN_KEYS) as (keyof typeof PHARMACY_DETAILS_ADVANCED_COLUMN_KEYS)[]).forEach(
    (k) => {
      const v = String(advanced[k] ?? '').trim();
      if (v === '') return;
      const columnKey = PHARMACY_DETAILS_ADVANCED_COLUMN_KEYS[k];
      setDetailsFilterFieldWithColAlias(body, columnKey, v);
    },
  );

  const fromD = (advanced.billDateFrom ?? '').trim();
  const toD = (advanced.billDateTo ?? '').trim();
  if (fromD) {
    setDetailsFilterFieldWithColAlias(body, PHARMACY_DETAILS_DATE_FROM_WF_KEY, fmtBillDate(fromD));
  }
  if (toD) {
    setDetailsFilterFieldWithColAlias(body, PHARMACY_DETAILS_DATE_TO_WF_KEY, fmtBillDate(toD));
  }
}

export function attachPharmacySalesDetailsFilterPayload(
  body: Record<string, unknown>,
  listSearch: string,
  advanced: PharmacySalesDetailsAdvancedFilters,
  billDateStyle: PharmacyBillDatePayloadStyle = 'ddMmYyyy',
): void {
  body.isFilterApplied = String(hasAnyPharmacySalesDetailsFilter(listSearch, advanced));
  appendPharmacySalesDetailsFiltersToBody(body, listSearch, advanced, billDateStyle);
}

export async function fetchPharmacySalesDetailsPatientNames(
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
      PHARMACY_SALES_DETAILS_WORKFLOW_ID,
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

export async function fetchPharmacySalesDetailsDoctorNames(
  searchQuery: string,
  signal?: AbortSignal,
): Promise<{ names: any[]; error?: string }> {
  const q = searchQuery.trim();
  if (!q) return { names: [] };

  const body: Record<string, unknown> = {
    action: 'getDoctorNames',
    searchParams: q,
  };

  const { data, error } = await postToWorkflow<Array<Record<string, unknown>>>(
    PHARMACY_SALES_DETAILS_WORKFLOW_ID,
    body,
    signal,
  );

  if (error) return { names: [], error };
  if (!data?.length) return { names: [] };

  const row = data[0] as Record<string, unknown> & { status?: string };
  if (row.status === '304') return { names: [], error: 'Authentication required' };

  const extracted = data
    .map((r) => r.DoctorName ?? r.doctorName ?? r.DoctorNames ?? r.doctorNames ?? r.NetworkName ?? r.networkName)
    .filter(Boolean);

  if (extracted.length > 0) {
    const allNames = extracted.flatMap((n) => parseCommaSeparatedWorkflowNames(n));
    if (allNames.length > 0) {
      return { names: Array.from(new Set(allNames)) };
    }
  }

  const rawNames = row.DoctorNames ?? row.doctorNames;
  return { names: parseCommaSeparatedWorkflowNames(rawNames) };
}

export async function fetchPharmacySalesDetailsProductNames(
  searchQuery: string,
  signal?: AbortSignal,
): Promise<{ names: any[]; error?: string }> {
  const q = searchQuery.trim();
  if (!q) return { names: [] };

  const body: Record<string, unknown> = {
    action: 'getProductNames',
    searchParams: q,
  };

  const { data, error } = await postToWorkflow<Array<Record<string, unknown>>>(
    PHARMACY_SALES_DETAILS_WORKFLOW_ID,
    body,
    signal,
  );

  if (error) return { names: [], error };
  if (!data?.length) return { names: [] };

  const row = data[0] as Record<string, unknown> & { status?: string };
  if (row.status === '304') return { names: [], error: 'Authentication required' };

  const extracted = data
    .map((r) => r.ProductName ?? r.productName ?? r.ProductNames ?? r.productNames ?? r.Products ?? r.products)
    .filter(Boolean);

  if (extracted.length > 0) {
    const allNames = extracted.flatMap((n) => parseCommaSeparatedWorkflowNames(n));
    if (allNames.length > 0) {
      return { names: Array.from(new Set(allNames)) };
    }
  }

  const rawNames = row.ProductNames ?? row.productNames ?? row.Products ?? row.products;
  return { names: parseCommaSeparatedWorkflowNames(rawNames) };
}


function mapPatientTypeLine(raw: string): SalesItemDetailRow['patientType'] {
  const u = raw.trim().toLowerCase();
  if (u === 'counter') return 'Counter';
  if (u === 'inpatient' || u.includes('in-patient') || u === 'ip') return 'Inpatient';
  return 'Outpatient';
}

function pickNum(r: Record<string, unknown>, keys: string[], defaultVal = 0): number {
  for (const k of keys) {
    if (!(k in r)) continue;
    const v = r[k];
    const n = typeof v === 'number' && Number.isFinite(v) ? v : parseFloat(String(v));
    if (Number.isFinite(n)) return n;
  }
  return defaultVal;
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

/** Maps one workflow line-item row to `SalesItemDetailRow`. Field names follow API variants. */
export function mapWorkflowRowToSalesItemDetail(r: Record<string, unknown>): SalesItemDetailRow {
  const netTitle = r.NetworkTitle != null && String(r.NetworkTitle).trim() !== ''
    ? `${String(r.NetworkTitle).trim()} `
    : '';
  const netParts = [r.NetworkName, r.NetworkSurname]
    .map((s) => (s != null ? String(s).trim() : ''))
    .filter(Boolean)
    .join(' ');
  const docName = `${netTitle}${netParts}`.trim() || '—';

  const id =
    r.rowID != null
      ? String(r.rowID)
      : r.LineItem_GDID != null
        ? String(r.LineItem_GDID)
        : r.RowID != null
          ? String(r.RowID)
          : `line-${Math.random().toString(36).slice(2, 11)}`;

  const patientTitle = r.PatientTitle != null && String(r.PatientTitle).trim() !== ''
    ? `${String(r.PatientTitle).trim()} `
    : '';
  const patientParts = [r.PatientName, r.PatientSurname]
    .map((s) => (s != null ? String(s).trim() : ''))
    .filter(Boolean)
    .join(' ');
  const patientName =
    `${patientTitle}${patientParts}`.trim() ||
    pickStr(r, ['PatientName', 'patientName'], '—');

  return {
    id,
    saleId: pickStr(r, ['Sale_ID', 'SaleID', 'saleId'], ''),
    billNo: pickStr(r, ['InvoiceNumber', 'InvoiceNo', 'BillNo', 'billNo'], '—'),
    billDate: pickStr(r, ['InvoiceDate', 'BillDate', 'invoiceDate'], '—'),
    productName: pickStr(r, ['ProductName', 'Product', 'ItemName', 'Name', 'productName'], '—'),
    manufacturer: pickStr(r, ['Manufacturer', 'manufacturer', 'MfgName'], '—'),
    batch: pickStr(r, ['BatchNumber', 'Batch', 'batch'], '—'),
    expiryDate: pickStr(r, ['ExpiryDate', 'Expiry', 'expiryDate'], '—'),
    hsnCode: pickStr(r, ['HsnCode', 'HSNCode', 'HSN', 'hsnCode', 'hsn', 'Hsn'], '—'),
    mrp: pickNum(r, ['MRP', 'mrp', 'Mrp'], 0),
    qty: pickNum(r, ['Quantity', 'Qty', 'quantity', 'qty'], 0),
    rate: pickNum(r, ['Rate', 'rate', 'Price', 'price'], 0),
    discPct: pickNum(r, ['DiscountPercent', 'DiscountPercentage', 'DiscountPct', 'DiscPct', 'discPct', 'Discount'], 0),
    discAmt: pickNum(r, ['DiscountAmount', 'DiscAmt', 'discAmt', 'DiscountAmt'], 0),
    taxableAmt: pickNum(r, ['TaxabaleAmount', 'TaxableAmount', 'taxabaleAmount', 'taxableAmount', 'TaxableAmt'], 0),
    igstPct: pickNum(r, ['IGSTPercentage', 'IGSTPercent', 'IGSTPct', 'igstPct', 'igstPercentage', 'IGST'], 0),
    igstAmt: pickNum(r, ['IGSTAmount', 'IGSTAmt', 'igstAmt'], 0),
    sgstPct: pickNum(r, ['SGSTPercentage', 'SGSTPercent', 'SGSTPct', 'sgstPct', 'sgstPercentage', 'SGST'], 0),
    sgstAmt: pickNum(r, ['SGSTAmount', 'SGSTAmt', 'sgstAmt'], 0),
    cgstPct: pickNum(r, ['CGSTPercentage', 'CGSTPercent', 'CGSTPct', 'cgstPct', 'cgstPercentage', 'CGST'], 0),
    cgstAmt: pickNum(r, ['CGSTAmount', 'CGSTAmt', 'cgstAmt'], 0),
    subtotal: pickNum(r, ['SubTotal', 'Subtotal', 'LineSubTotal', 'subtotal'], 0),
    totalTaxPct: pickNum(r, ['TaxRate', 'TotalTaxPercent', 'TaxPercent', 'totalTaxPct', 'TotalTaxPercentage'], 0),
    totalTaxAmt: pickNum(r, ['TaxAmount', 'TotalTaxAmount', 'TaxAmt', 'totalTaxAmt'], 0),
    netAmt: pickNum(r, ['NetAmount', 'Total', 'LineTotal', 'netAmt', 'Amount'], 0),
    patientType: mapPatientTypeLine(pickStr(r, ['PatientType', 'patientType'], 'Outpatient')),
    patientName,
    ipOpNumber: pickStr(r, ['IPNumber', 'IP_OP_Number', 'ipOpNumber'], '—'),
    docName,
    organizationGdid: pickStr(r, ['Organization_GDID', 'OrganizationGDID', 'organizationGdid'], ''),
  };
}

type WorkflowEnvelope = {
  response?: string;
  jsCodes?: unknown[];
  workflow_log_id?: number;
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

export function expandWorkflowRowToSalesItemDetails(r: Record<string, unknown>): SalesItemDetailRow[] {
  let itemsRaw: unknown = r.Items ?? r.items ?? r.LineItems ?? r.lineItems;
  if (typeof itemsRaw === 'string') {
    const trimmed = itemsRaw.trim();
    if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
      try {
        itemsRaw = JSON.parse(trimmed);
      } catch {
        itemsRaw = null;
      }
    }
  }

  if (Array.isArray(itemsRaw) && itemsRaw.length > 0) {
    return itemsRaw.map((item, idx) => {
      const it = (typeof item === 'object' && item !== null ? item : {}) as Record<string, unknown>;

      const totalTaxPct = pickNum(it, ['tax', 'TaxRate', 'TotalTaxPercent', 'TaxPercent', 'totalTaxPct', 'taxRate'], 0);
      const totalTaxAmt = pickNum(it, ['taxAmount', 'TotalTaxAmount', 'TaxAmt', 'totalTaxAmt'], 0);
      const sgstAmt = pickNum(it, ['SGSTAmount', 'sgstAmt', 'SGSTAmt'], 0);
      const cgstAmt = pickNum(it, ['CGSTAmount', 'cgstAmt', 'CGSTAmt'], 0);
      const igstAmt = pickNum(it, ['IGSTAmount', 'igstAmt', 'IGSTAmt'], 0);

      const sgstPct = pickNum(
        it,
        ['SGSTPercentage', 'SGSTPercent', 'SGSTPct', 'sgstPct'],
        totalTaxPct > 0 ? totalTaxPct / 2 : 0,
      );
      const cgstPct = pickNum(
        it,
        ['CGSTPercentage', 'CGSTPercent', 'CGSTPct', 'cgstPct'],
        totalTaxPct > 0 ? totalTaxPct / 2 : 0,
      );
      const igstPct = pickNum(it, ['IGSTPercentage', 'IGSTPercent', 'IGSTPct', 'igstPct'], 0);

      const merged: Record<string, unknown> = {
        ...r,
        ...it,
        rowID: `${r.rowID ?? r.Sale_ID ?? 'sale'}-item-${it.id ?? idx}`,
        Sale_ID: r.Sale_ID ?? r.SaleID ?? r.saleId,
        InvoiceNumber: r.InvoiceNumber ?? r.InvoiceNo ?? r.billNo,
        InvoiceDate: r.InvoiceDate ?? r.billDate,
        PatientType: r.PatientType ?? r.patientType,
        PatientTitle: r.PatientTitle,
        PatientName: r.PatientName,
        PatientSurname: r.PatientSurname,
        PatientFullName: r.PatientFullName,
        IPNumber: r.IPNumber ?? r.ipOpNumber,
        NetworkTitle: r.NetworkTitle,
        NetworkName: r.NetworkName,
        NetworkSurname: r.NetworkSurname,
        Organization_GDID: r.Organization_GDID ?? r.organizationGdid,

        ProductName: it.name ?? it.ProductName ?? it.productName,
        HsnCode: it.hsnCode ?? it.HSNCode,
        Quantity: it.quantity ?? it.qty ?? it.Quantity,
        Price: it.price ?? it.rate ?? it.Price,
        MRP: it.price ?? it.mrp ?? it.MRP,
        DiscountPercent: it.discount ?? it.discPct ?? it.DiscountPercent,
        DiscountAmount: it.discountAmount ?? it.discAmt ?? it.DiscountAmount,
        TaxableAmount: it.taxableAmount ?? it.subtotalAfterDiscount ?? it.itemsubtotal ?? it.TaxabaleAmount,
        TaxRate: totalTaxPct,
        TaxAmount: totalTaxAmt,
        SGSTPercentage: sgstPct,
        SGSTAmount: sgstAmt,
        CGSTPercentage: cgstPct,
        CGSTAmount: cgstAmt,
        IGSTPercentage: igstPct,
        IGSTAmount: igstAmt,
        SubTotal: it.itemsubtotal ?? it.subtotalAfterDiscount ?? it.taxableAmount ?? it.SubTotal,
        Total: it.totalAmount ?? it.netAmt ?? it.Total,
        BatchNumber: it.batchNumber ?? it.batch ?? it.BatchNumber,
        ExpiryDate: it.expiryDate ?? it.ExpiryDate,
        Manufacturer: it.manufacturer ?? it.Manufacturer,
      };
      return mapWorkflowRowToSalesItemDetail(merged);
    });
  }

  return [mapWorkflowRowToSalesItemDetail(r)];
}

function parseDetailsRowsFromResponseString(rawStr: string): {
  rows: SalesItemDetailRow[];
  totalFromResponse?: number;
} {
  const parsed: unknown = JSON.parse(rawStr);
  if (Array.isArray(parsed)) {
    const totalFromResponse = pickTotalFromEnvelope(null, parsed);
    const rows = parsed.flatMap((row) => expandWorkflowRowToSalesItemDetails(row as Record<string, unknown>));
    return {
      rows,
      totalFromResponse,
    };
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
      const rows = (list as Record<string, unknown>[]).flatMap((row) => expandWorkflowRowToSalesItemDetails(row));
      return {
        rows,
        totalFromResponse,
      };
    }
  }
  return { rows: [] };
}

function firstFiniteNumber(obj: Record<string, unknown>, keys: string[]): number {
  for (const k of keys) {
    if (!(k in obj)) continue;
    const v = obj[k];
    if (typeof v === 'number' && Number.isFinite(v)) return v;
    const n = parseFloat(String(v));
    if (Number.isFinite(n)) return n;
  }
  return 0;
}

function parseMetricsFromRow(o: Record<string, unknown>): PharmacySalesSummaryMetrics {
  return {
    subtotal: firstFiniteNumber(o, ['SubTotal', 'subTotal', 'subtotal', 'Sub_Total', 'Subtotal']),
    totalDiscount: firstFiniteNumber(o, [
      'Discount',
      'TotalDiscount',
      'totalDiscount',
      'DiscountAmount',
      'TotalDiscountAmount',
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
    totalTax: firstFiniteNumber(o, ['Tax', 'TaxAmount', 'TotalTax', 'totalTax', 'TotalTaxAmount']),
    totalBill: firstFiniteNumber(o, ['TotalAmount', 'Total', 'totalBill', 'NetTotal', 'BillTotal', 'NetAmount']),
    byCash: firstFiniteNumber(o, [
      'ByCash',
      'byCash',
      'CashPaid',
      'Cash',
      'cash',
      'By_Cash',
      'CashAmount',
    ]),
    byCard: firstFiniteNumber(o, [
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
      'ByInsurance',
      'byInsurance',
      'InsurancePaid',
      'Insurance',
      'insurance',
      'By_Insurance',
      'InsuranceAmount',
    ]),
    byBankNeft: firstFiniteNumber(o, [
      'ByBankNeft',
      'ByBank',
      'byBank',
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
      'BySplitPayment',
      'bySplitPayment',
      'BySplit',
      'bySplit',
      'SplitPayment',
      'splitPayment',
      'SplitPaid',
      'splitPaid',
      'SplitPaymentPaid',
      'By_Split_Payment',
    ]),
  };
}

function parseSummaryMetricsFromUnknown(parsed: unknown): PharmacySalesSummaryMetrics | null {
  if (parsed == null) return null;
  if (Array.isArray(parsed) && parsed.length > 0) {
    const first = parsed[0];
    if (isPlainRecord(first)) return parseMetricsFromRow(first);
    return null;
  }
  if (isPlainRecord(parsed)) return parseMetricsFromRow(parsed);
  return null;
}

function parseSummaryMetricsJson(raw: string | undefined | null): PharmacySalesSummaryMetrics | null {
  if (raw == null || raw === '') return null;
  try {
    return parseSummaryMetricsFromUnknown(JSON.parse(raw));
  } catch {
    return null;
  }
}

export type PharmacySalesDetailsListParams = {
  page: number;
  pageSize: number;
  search: string;
  advancedFilters: PharmacySalesDetailsAdvancedFilters;
};

export type PharmacySalesDetailsSummaryRequest = {
  search: string;
  advancedFilters: PharmacySalesDetailsAdvancedFilters;
};

export async function fetchPharmacySalesDetailsInitialRecords(
  params: PharmacySalesDetailsListParams,
  signal?: AbortSignal,
): Promise<{ rows: SalesItemDetailRow[]; totalCount: number; error?: string }> {
  const { page, pageSize, search, advancedFilters } = params;
  const safePage = Math.max(1, page);
  const limit = Math.max(1, pageSize);
  const upto = (safePage - 1) * limit;

  const body: Record<string, unknown> = {
    action: 'getInitialRecords',
    limit,
    upto,
  };
  attachPharmacySalesDetailsFilterPayload(body, search, advancedFilters);

  const { data, error } = await postToWorkflow<WorkflowEnvelope[]>(
    PHARMACY_SALES_DETAILS_WORKFLOW_ID,
    body,
    signal,
  );

  if (error) return { rows: [], totalCount: 0, error };
  if (!data || !Array.isArray(data) || data.length === 0) return { rows: [], totalCount: 0 };

  if ((data[0] as { status?: string } | undefined)?.status === '304') {
    return { rows: [], totalCount: 0, error: 'Authentication required' };
  }

  const first = data[0];
  const rawStr = first?.response;
  if (rawStr == null || rawStr === '') return { rows: [], totalCount: 0 };

  const totalFromEnvelope = pickTotalFromEnvelope(first);

  try {
    const { rows, totalFromResponse } = parseDetailsRowsFromResponseString(String(rawStr));
    const totalCount = estimateTotal(rows.length, safePage, limit, totalFromEnvelope ?? totalFromResponse);
    return { rows, totalCount };
  } catch (e) {
    console.error('Pharmacy sales details: parse response failed', e);
    return { rows: [], totalCount: 0, error: 'Invalid response' };
  }
}

export async function fetchPharmacySalesDetailsGetSummary(
  params: PharmacySalesDetailsSummaryRequest,
  signal?: AbortSignal,
): Promise<{ metrics: PharmacySalesSummaryMetrics; error?: string }> {
  const { search, advancedFilters } = params;
  const body: Record<string, unknown> = {
    action: 'getSummary',
  };
  attachPharmacySalesDetailsFilterPayload(body, search, advancedFilters, 'mmDdYyyy');

  if (typeof body.Sale_ID === 'string') {
    body.Sale_ID = body.Sale_ID.split(',').join('_vizcomma_');
  }
  if (typeof body.IPNumber === 'string') {
    body.IPNumber = body.IPNumber.split(',').join('_vizcomma_');
  }
  if (typeof body.InvoiceNumber === 'string') {
    body.InvoiceNumber = body.InvoiceNumber.split(',').join('_vizcomma_');
  }
  if (typeof body.Name === 'string') {
    body.Name = body.Name.split(',').join('_vizcomma_');
  }
  if (typeof body.NetworkName === 'string') {
    body.NetworkName = body.NetworkName.split(',').join('_vizcomma_');
  }
  if (typeof body.PatientName === 'string') {
    body.PatientName = body.PatientName.split(',').join('_vizcomma_');
  }
  if (typeof body.PatientType === 'string') {
    body.PatientType = body.PatientType.split(',').join('_vizcomma_');
  }

  const { data, error } = await postToWorkflow<WorkflowEnvelope[]>(
    PHARMACY_SALES_DETAILS_WORKFLOW_ID,
    body,
    signal,
  );

  if (error) return { metrics: emptyPharmacySalesSummaryMetrics(), error };
  if (!data || !Array.isArray(data) || data.length === 0) return { metrics: emptyPharmacySalesSummaryMetrics() };

  const row0 = data[0] as Record<string, unknown> | undefined;
  if (!row0) return { metrics: emptyPharmacySalesSummaryMetrics() };

  if ((row0 as { status?: string }).status === '304') {
    return { metrics: emptyPharmacySalesSummaryMetrics(), error: 'Authentication required' };
  }

  try {
    const rawStr = row0.response;
    if (rawStr != null && String(rawStr).trim() !== '') {
      const fromResponse = parseSummaryMetricsJson(String(rawStr));
      if (fromResponse) return { metrics: fromResponse };
    }
    if (
      row0.SubTotal != null ||
      row0.TotalAmount != null ||
      row0.Discount != null ||
      row0.Tax != null
    ) {
      return { metrics: parseMetricsFromRow(row0) };
    }
    return { metrics: emptyPharmacySalesSummaryMetrics() };
  } catch (e) {
    console.error('Pharmacy sales details getSummary: parse failed', e);
    return { metrics: emptyPharmacySalesSummaryMetrics(), error: 'Invalid response' };
  }
}
