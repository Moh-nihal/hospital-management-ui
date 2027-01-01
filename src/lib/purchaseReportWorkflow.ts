import { postToWorkflow } from '@/lib/api';
import {
  billDateToPayloadFormatDdMmYyyy,
  parseCommaSeparatedWorkflowNames,
} from '@/lib/pharmacySalesSummaryWorkflow';
import { countNonEmptyStringRecord } from '@/lib/utils';
import type { PurchaseSummaryRow, PurchaseDetailRow, PurchaseSummaryKpi } from '@/lib/purchaseReportMockData';

export const PURCHASE_REPORT_WORKFLOW_ID = 'wf-purchasereports';

const SUM_LIST = ['getPurchaseSummary', 'getInitialRecords'] as const;
const SUM_KPI = ['getPurchaseSummaryKPI', 'getSummary'] as const;
const DET_LIST = ['getPurchaseDetails', 'getInitialRecordsDetails'] as const;

/** Workflow `action` for purchase summary vendor typeahead (same WF as reports). */
export const PURCHASE_ACTION_SUMMARY_VENDOR = 'getPurchaseSummaryVendor';
/** Workflow `action` for purchase details vendor typeahead. */
export const PURCHASE_ACTION_DETAIL_VENDOR = 'getPurchaseDetailVendor';
/** Workflow `action` for purchase details product typeahead. */
export const PURCHASE_ACTION_DETAIL_PRODUCT = 'getPurchaseDetailProduct';
/** Workflow `action` for purchase details manufacture typeahead. */
export const PURCHASE_ACTION_DETAIL_MANUFACTURE = 'getPurchaseDetailManufacture';

// ── Filter types ──
export type PurchaseSummaryFilters = { grnNo: string; grnDateFrom: string; grnDateTo: string; vendor: string; billNo: string; billDateFrom: string; billDateTo: string; };
export type PurchaseDetailFilters = { vendor: string; product: string; manufacture: string; hsnCode: string; batch: string; billNumber: string; expiryFrom: string; expiryTo: string; grnNo: string; };

export const emptySummaryFilters = (): PurchaseSummaryFilters => ({ grnNo:'', grnDateFrom:'', grnDateTo:'', vendor:'', billNo:'', billDateFrom:'', billDateTo:'' });
export const emptyDetailFilters = (): PurchaseDetailFilters => ({ vendor:'', product:'', manufacture:'', hsnCode:'', batch:'', billNumber:'', expiryFrom:'', expiryTo:'', grnNo:'' });
export const countSummaryFilters = (f: PurchaseSummaryFilters) => countNonEmptyStringRecord(f as Record<string,string>);
export const countDetailFilters = (f: PurchaseDetailFilters) => countNonEmptyStringRecord(f as Record<string,string>);

// ── Helpers ──
type Env = Record<string, unknown>;
function isRec(x: unknown): x is Env { return x != null && typeof x === 'object' && !Array.isArray(x); }
function fNum(o: Env, ks: string[]): number { for (const k of ks) { if (!(k in o)) continue; const v = o[k]; if (typeof v === 'number' && Number.isFinite(v)) return v; const n = parseFloat(String(v ?? '')); if (Number.isFinite(n)) return n; } return 0; }
function tryJ(r: unknown): unknown { if (typeof r !== 'string') return r; try { return JSON.parse(r.trim()); } catch { return null; } }
function parsePayload(env: Env, ks: readonly string[]): unknown { for (const k of ks) { const p = tryJ(env[k]); if (p != null) return p; } return tryJ(env.response); }
function parseKpiEnv(env: Env | undefined, ks: readonly string[]): unknown { if (!env) return null; return parsePayload(env, ks) ?? env; }
function exRows(p: unknown): Env[] { if (Array.isArray(p)) return p.filter(isRec); if (!isRec(p)) return []; const l = p.data ?? p.rows ?? p.list ?? p.records ?? p.result; return Array.isArray(l) ? l.filter(isRec) : []; }
function exTotal(p: unknown, envelope?: Env): number | undefined {
  const keys = [
    'Count', 'TotalRecords', 'totalCount', 'TotalCount', 'recordCount', 'RecordCount',
    'TotalRowCount', 'RowCount', 'Total', 'count', 'total', 'total_records', 'total_count'
  ];
  const candidates: unknown[] = [envelope, p];
  if (Array.isArray(p) && p.length > 0) {
    candidates.push(p[0]);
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
function estT(len: number, pg: number, ps: number, ex?: number): number { if (ex != null) return Math.max(0,ex); if (len < ps) return (pg-1)*ps+len; if (len > 0) return pg*ps+1; return 0; }
function setF(b: Env, k: string, v: string, c?: string) { const s = String(v??'').trim(); if (!s) return; b[k]=s; if (c) b[c]=k; }

// ── Filter payloads ──
function attachSumFilter(b: Env, search: string, f: PurchaseSummaryFilters) {
  const has = search.trim()||f.grnNo.trim()||f.vendor.trim()||f.billNo.trim()||f.grnDateFrom.trim()||f.grnDateTo.trim()||f.billDateFrom.trim()||f.billDateTo.trim();
  b.isFilterApplied = String(!!has); if (!has) return;
  if (search.trim()) setF(b,'searchParams',search,'searchparamscol');
  setF(b,'GRNID',f.grnNo,'grnnocol'); setF(b,'VendorName',f.vendor,'vendorcol'); setF(b,'BillNumber',f.billNo,'billnocol');
  if (f.grnDateFrom.trim()) { b.GRNDateFrom = billDateToPayloadFormatDdMmYyyy(f.grnDateFrom).replace(/-/g, '/'); b.grndatefromcol='GRNDate'; }
  if (f.grnDateTo.trim()) { b.GRNDateTo = billDateToPayloadFormatDdMmYyyy(f.grnDateTo).replace(/-/g, '/'); b.grndatetocol='GRNDate'; }
  if (f.billDateFrom.trim()) { b.BillDateFrom = billDateToPayloadFormatDdMmYyyy(f.billDateFrom).replace(/-/g, '/'); b.billdatefromcol='BillDate'; }
  if (f.billDateTo.trim()) { b.BillDateTo = billDateToPayloadFormatDdMmYyyy(f.billDateTo).replace(/-/g, '/'); b.billdatetocol='BillDate'; }
}
function attachDetFilter(b: Env, search: string, f: PurchaseDetailFilters) {
  const has = search.trim()||f.vendor.trim()||f.product.trim()||f.manufacture.trim()||f.hsnCode.trim()||f.batch.trim()||f.billNumber.trim()||f.grnNo.trim()||f.expiryFrom.trim()||f.expiryTo.trim();
  b.isFilterApplied = String(!!has); if (!has) return;
  if (search.trim()) setF(b,'searchParams',search,'searchparamscol');
  setF(b,'VendorName',f.vendor,'vendorcol');
  setF(b,'ProductName',f.product,'productcol');
  setF(b,'ManufactureName',f.manufacture,'manufacturecol');
  setF(b,'HSNCode',f.hsnCode,'hsncodecol'); setF(b,'BatchNumber',f.batch,'batchnumbercol'); setF(b,'BillNumber',f.billNumber,'billnumbercol');
  setF(b,'GRNID',f.grnNo,'grnnocol');
  if (f.expiryFrom.trim()) { b.ExpiryDateFrom = billDateToPayloadFormatDdMmYyyy(f.expiryFrom); b.expirydatefromcol='ExpiryFullDate'; }
  if (f.expiryTo.trim()) { b.ExpiryDateTo = billDateToPayloadFormatDdMmYyyy(f.expiryTo); b.expirydatetocol='ExpiryFullDate'; }
}

// ── Typeahead (debounced `searchParams` on same workflow) ──

function parseVendorNamesFromWorkflowFirstRow(first: Env): string[] {
  for (const raw of [
    first.Vendor,
    first.vendor,
    first.VendorNames,
    first.vendorNames,
    first.Vendors,
    first.vendors,
    first.SupplierNames,
    first.supplierNames,
    first.Names,
    first.names,
  ]) {
    if (typeof raw === 'string' && raw.trim() !== '') {
      return parseCommaSeparatedWorkflowNames(raw);
    }
  }
  const arrRaw = first.VendorNames ?? first.vendorNames;
  if (Array.isArray(arrRaw)) {
    return arrRaw.map((x) => String(x).trim()).filter(Boolean);
  }

  const rawStr = first.response;
  if (typeof rawStr !== 'string' || rawStr.trim() === '') {
    return [];
  }
  try {
    const parsed = JSON.parse(rawStr);
    if (Array.isArray(parsed)) {
      return parsed
        .map((item: unknown) =>
          String(
            (item as Env).VendorName ??
              (item as Env).Vendor ??
              (item as Env).Name ??
              (item as Env).SupplierName ??
              item,
          ),
        )
        .filter(Boolean);
    }
    if (parsed != null && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const pr = parsed as Env;
      const list = pr.data ?? pr.rows ?? pr.list ?? pr.records ?? pr.Records;
      if (Array.isArray(list)) {
        return list
          .map((item: unknown) =>
            String(
              (item as Env).VendorName ??
                (item as Env).Vendor ??
                (item as Env).Name ??
                item,
            ),
          )
          .filter(Boolean);
      }
      const names = pr.VendorNames ?? pr.vendorNames;
      if (typeof names === 'string') {
        return parseCommaSeparatedWorkflowNames(names);
      }
    }
  } catch {
    return rawStr.split(',').map((s: string) => s.trim()).filter(Boolean);
  }
  return [];
}

function commaKeysFromRecord(first: Env, keys: readonly string[]): string[] {
  for (const key of keys) {
    const raw = first[key];
    if (typeof raw === 'string' && raw.trim() !== '') {
      return parseCommaSeparatedWorkflowNames(raw);
    }
  }
  return [];
}

function parseProductNamesFromWorkflowFirstRow(first: Env): string[] {
  const fromKeys = commaKeysFromRecord(first, [
    'ProductNames',
    'productNames',
    'Products',
    'products',
    'Names',
    'names',
  ]);
  if (fromKeys.length > 0) {
    return fromKeys;
  }

  const rawStr = first.response;
  if (typeof rawStr !== 'string' || rawStr.trim() === '') {
    return [];
  }
  try {
    const parsed = JSON.parse(rawStr);
    if (Array.isArray(parsed)) {
      return parsed
        .map((item: unknown) =>
          String(
            (item as Env).Name ??
              (item as Env).ProductName ??
              (item as Env).productName ??
              item,
          ),
        )
        .filter(Boolean);
    }
    if (parsed != null && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const pr = parsed as Env;
      const list = pr.data ?? pr.rows ?? pr.list ?? pr.records ?? pr.Records;
      if (Array.isArray(list)) {
        return list
          .map((item: unknown) =>
            String(
              (item as Env).Name ??
                (item as Env).ProductName ??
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
  return [];
}

function parseManufactureNamesFromWorkflowFirstRow(first: Env): string[] {
  const fromKeys = commaKeysFromRecord(first, [
    'ManufacturerNames',
    'manufacturerNames',
    'ManufactureNames',
    'manufactureNames',
    'Manufacturers',
    'manufacturers',
    'Manufacturer',
  ]);
  if (fromKeys.length > 0) {
    return fromKeys;
  }
  const arrRaw = first.ManufacturerNames ?? first.manufacturerNames ?? first.Manufacturers;
  if (Array.isArray(arrRaw)) {
    return arrRaw.map((x) => String(x).trim()).filter(Boolean);
  }

  const rawStr = first.response;
  if (typeof rawStr !== 'string' || rawStr.trim() === '') {
    return [];
  }
  try {
    const parsed = JSON.parse(rawStr);
    if (Array.isArray(parsed)) {
      return parsed
        .map((item: unknown) =>
          String(
            (item as Env).Manufacturer ??
              (item as Env).manufacturer ??
              (item as Env).Manufacture ??
              (item as Env).ManufactureName ??
              item,
          ),
        )
        .filter(Boolean);
    }
    if (parsed != null && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const pr = parsed as Env;
      const list = pr.data ?? pr.rows ?? pr.list ?? pr.records ?? pr.Records;
      if (Array.isArray(list)) {
        return list
          .map((item: unknown) =>
            String(
              (item as Env).Manufacturer ??
                (item as Env).Manufacture ??
                (item as Env).ManufactureName ??
                item,
            ),
          )
          .filter(Boolean);
      }
      const names = pr.ManufacturerNames ?? pr.manufacturerNames ?? pr.ManufactureNames;
      if (typeof names === 'string') {
        return parseCommaSeparatedWorkflowNames(names);
      }
    }
  } catch {
    return rawStr.split(',').map((s: string) => s.trim()).filter(Boolean);
  }
  return [];
}

async function postPurchaseReportLookup(
  action: string,
  searchParams: string,
  signal?: AbortSignal,
): Promise<{ data?: Array<Env>; error?: string }> {
  return postToWorkflow<Array<Env>>(PURCHASE_REPORT_WORKFLOW_ID, { action, searchParams }, signal);
}

async function fetchPurchaseReportTypeahead(
  action: string,
  searchQuery: string,
  parseRow: (first: Env) => string[],
  signal?: AbortSignal,
): Promise<{ names: string[]; error?: string }> {
  const q = searchQuery.trim();
  if (!q) {
    return { names: [] };
  }
  const { data, error } = await postPurchaseReportLookup(action, q, signal);
  if (error) {
    return { names: [], error };
  }
  if (!data?.length) {
    return { names: [] };
  }
  const first = data[0] as Env & { status?: string };
  if (first.status === '304') {
    return { names: [], error: 'Authentication required' };
  }
  return { names: parseRow(first) };
}

/** Summary vendor typeahead — `action`: {@link PURCHASE_ACTION_SUMMARY_VENDOR}. */
export async function fetchPurchaseSummaryVendorNames(
  searchQuery: string,
  signal?: AbortSignal,
): Promise<{ names: string[]; error?: string }> {
  return fetchPurchaseReportTypeahead(
    PURCHASE_ACTION_SUMMARY_VENDOR,
    searchQuery,
    parseVendorNamesFromWorkflowFirstRow,
    signal,
  );
}

/** Details vendor typeahead — `action`: {@link PURCHASE_ACTION_DETAIL_VENDOR}. */
export async function fetchPurchaseDetailVendorNames(
  searchQuery: string,
  signal?: AbortSignal,
): Promise<{ names: string[]; error?: string }> {
  return fetchPurchaseReportTypeahead(
    PURCHASE_ACTION_DETAIL_VENDOR,
    searchQuery,
    parseVendorNamesFromWorkflowFirstRow,
    signal,
  );
}

/** Details product typeahead — `action`: {@link PURCHASE_ACTION_DETAIL_PRODUCT}. */
export async function fetchPurchaseDetailProductNames(
  searchQuery: string,
  signal?: AbortSignal,
): Promise<{ names: string[]; error?: string }> {
  return fetchPurchaseReportTypeahead(
    PURCHASE_ACTION_DETAIL_PRODUCT,
    searchQuery,
    parseProductNamesFromWorkflowFirstRow,
    signal,
  );
}

/** Details manufacture typeahead — `action`: {@link PURCHASE_ACTION_DETAIL_MANUFACTURE}. */
export async function fetchPurchaseDetailManufactureNames(
  searchQuery: string,
  signal?: AbortSignal,
): Promise<{ names: string[]; error?: string }> {
  return fetchPurchaseReportTypeahead(
    PURCHASE_ACTION_DETAIL_MANUFACTURE,
    searchQuery,
    parseManufactureNamesFromWorkflowFirstRow,
    signal,
  );
}

// ── Post ──
async function postCand(actions: readonly string[], body: Env, sig?: AbortSignal) {
  let err: string|undefined;
  for (const a of actions) {
    const cb: Env = { ...body, action: a };
    if (a === 'getPurchaseSummaryKPI') {
      if (typeof cb.GRNID === 'string') {
        cb.GRNID = cb.GRNID.split(',').join('_vizcomma_');
      }
      if (typeof cb.BillNumber === 'string') {
        cb.BillNumber = cb.BillNumber.split(',').join('_vizcomma_');
      }
      if (typeof cb.VendorName === 'string') {
        cb.VendorName = cb.VendorName.split(',').join('_vizcomma_');
      }
    }
    const r = await postToWorkflow<Env[]>(PURCHASE_REPORT_WORKFLOW_ID, cb, sig);
    if (!r.error && Array.isArray(r.data)) return r; err = r.error ?? err;
  }
  return { error: err ?? 'Request failed' } as { data?: Env[]; error: string };
}

function extractFileId(r: Env): string {
  const direct = r.ImportFileID ?? r.InvoiceFileID ?? r.ReturnBillFileID ?? r.FileID ?? r.fileId;
  if (direct != null && String(direct).trim() !== '') return String(direct).trim();
  const preview = typeof r.FilePreview === 'string' ? r.FilePreview : '';
  const match = preview.match(/data-fileid=["']?([^"'\s>]+)["']?/);
  return match ? match[1] : '';
}

// ── Mappers ──
export function toPurchaseSummaryRow(r: Env): PurchaseSummaryRow {
  return {
    id: String(r.rowID ?? r.id ?? r.GRNID ?? r.GRN_ID ?? crypto.randomUUID()),
    grnNo: String(r.GRNID ?? r.GRN_ID ?? r.GRNNo ?? r.grnNo ?? '—'),
    grnDate: String(r.GRNDate ?? r.grnDate ?? r.CreatedOn ?? '—'),
    vendor: String(r.VendorName ?? r.Vendor ?? r.vendor ?? '—'),
    billNo: String(r.BillNumber ?? r.BillNo ?? r.billNo ?? '—'),
    billDate: String(r.BillDate ?? r.billDate ?? '—'),
    totalItems: fNum(r, ['TotalItems','totalItems','ItemCount','ReturnedItemCount']),
    billRoundAmount: fNum(r, ['BillRoundAmount','RoundOff','billRoundAmount','RoundAmount']),
    billAmount: fNum(r, ['TotalBillAmount','BillAmount','billAmount','TotalAmount','totalAmount']),
    createdBy: String(r.CreatedBy ?? r.createdBy ?? '—'),
    invoiceFileId: extractFileId(r),
    organizationGdid: String(r.Organization_GDID ?? r.organizationGdid ?? r.OrganizationGDID ?? r.OrganizationID ?? r.organizationId ?? ''),
    organizationName: String(r.OrganizationName ?? r.organizationName ?? ''),
  };
}
export const toSumRow = toPurchaseSummaryRow;

export function toPurchaseDetailRow(r: Env): PurchaseDetailRow {
  return {
    id: String(r.rowID ?? r.id ?? crypto.randomUUID()),
    grnId: String(r.GRNID ?? r.GRN_ID ?? r.grnId ?? '—'),
    vendor: String(r.VendorName ?? r.Vendor ?? r.vendor ?? '—'),
    billNumber: String(r.BillNumber ?? r.BillNo ?? '—'),
    product: String(r.ProductName ?? r.Product ?? r.product ?? '—'),
    manufacture: String(r.ManufactureName ?? r.Manufacture ?? r.Manufacturer ?? r.manufacture ?? '—'),
    hsnCode: String(r.HsnCode ?? r.HSNCode ?? r.HSN ?? r.hsnCode ?? r.hsn ?? '—'),
    batch: String(r.BatchNumber ?? r.Batch ?? r.BatchNo ?? '—'),
    expiry: String(r.ExpiryDate ?? r.Expiry ?? '—'),
    unitsPack: fNum(r, ['UnitsPerPack','unitsPack']),
    mrpPack: fNum(r, ['PackMRP','MRPPerPack','MRP']),
    mrpUnit: fNum(r, ['UnitMRP','MRPPerUnit','mrpUnit']),
    billedQty: fNum(r, ['BilledQuantity','BilledQty','billedQty']),
    freeQty: fNum(r, ['FreeQuantity','FreeQty','freeQty']),
    totalPackQty: fNum(r, ['TotalPackQtyReceived','TotalPackQuantity','TotalPackQty','totalPackQty']),
    schDisc: fNum(r, ['SchemeDiscountAmount','TotalSchDisAmt','SchDisAmtPerPack','SchDisc','schDisc']),
    totalAmt: fNum(r, ['TotalAmount','totalAmount','Total']),
    discPercent: fNum(r, ['DiscountPercentage','DiscPercent','discPercent']),
    discAmt: fNum(r, ['TotalDiscountAmount','DiscountAmount','DiscAmt','discAmt']),
    taxableValue: fNum(r, ['TotalTaxableValue','TaxableValue','taxableValue','Subtotal','SubTotal']),
    igstPercent: fNum(r, ['IGSTPercentage','IGSTPercent']),
    igstAmt: fNum(r, ['TotalIGSTAmount','IGSTAmount','IGSTAmt']),
    sgstPercent: fNum(r, ['SGSTPercentage','SGSTPercent']),
    sgstAmt: fNum(r, ['TotalSGSTAmount','SGSTAmount','SGSTAmt']),
    cgstPercent: fNum(r, ['CGSTPercentage','CGSTPercent']),
    cgstAmt: fNum(r, ['TotalCGSTAmount','CGSTAmount','CGSTAmt']),
    totalTaxPercent: fNum(r, ['TotalTaxPercentage','TaxRate','TotalTaxPercent','TaxPercent']),
    totalTaxAmt: fNum(r, ['TotalTaxAmount','TotalTaxAmt','TaxAmount']),
    netAmt: fNum(r, ['NetAmount','netAmt','NetAmt']),
    refOrdNum: String(r.ReferenceOrderNumber ?? r.RefOrdNum ?? r.PONumber ?? ''),
    totalUnitQtyRecvd: fNum(r, ['TotalUnitQuantityReceived','TotalUnitQtyRecvd','TotalLooseQuantity']),
    costPack: fNum(r, ['CostPerPack','CostPack','costPack']),
    costUnit: fNum(r, ['CostPerUnit','CostUnit','costUnit']),
    expiryFullDate: String(r.ExpiryFullDate ?? r.ExpiryDate ?? ''),
    organizationGdid: String(r.Organization_GDID ?? r.OrganizationID ?? ''),
  };
}
export const toDetRow = toPurchaseDetailRow;

// ── KPI ──
function parseSumKpi(p: unknown): PurchaseSummaryKpi {
  const r = Array.isArray(p) ? (p.find(isRec)??null) : isRec(p) ? p : null;
  if (!r) return { totalPurchase:0, totalItems:0, totalRoundAmount:0, totalBillAmount:0 };
  return {
    totalPurchase: fNum(r, ['TotalPurchase','totalPurchase','TotalReturn','TotalCount']),
    totalItems: fNum(r, ['TotalItemsPurchased','TotalItems','totalItems','TotalItemsReturned']),
    totalRoundAmount: Math.round(fNum(r, ['TotalRoundAmount','totalRoundAmount','TotalRoundOff','RoundOff']) * 100) / 100,
    totalBillAmount: fNum(r, ['TotalBillAmount','totalBillAmount','TotalAmount']),
  };
}
export function aggSumKpi(rows: readonly PurchaseSummaryRow[]): PurchaseSummaryKpi {
  return { totalPurchase: rows.length, totalItems: rows.reduce((s,r)=>s+r.totalItems,0), totalRoundAmount: rows.reduce((s,r)=>s+r.billRoundAmount,0), totalBillAmount: rows.reduce((s,r)=>s+r.billAmount,0) };
}


// ── Fetch ──
export async function fetchPurchaseSummaryPage(args: { page:number; pageSize:number; search:string; advancedFilters: PurchaseSummaryFilters }, sig?: AbortSignal) {
  const p = Math.max(1,args.page), ps = Math.max(1,args.pageSize);
  const body: Env = { limit: ps, upto: (p-1)*ps };
  attachSumFilter(body, args.search, args.advancedFilters);
  const [listR, kpiR] = await Promise.all([postCand(SUM_LIST,body,sig), postCand(SUM_KPI,body,sig)]);
  if (listR.error) throw new Error(listR.error);
  if (!listR.data || listR.data.length === 0) return { rows: [], totalCount: 0, summary: { totalPurchase:0, totalItems:0, totalRoundAmount:0, totalBillAmount:0 } };
  const parsed = parsePayload(listR.data[0], ['PurchaseHeader','PurchaseSummary','purchaseSummary']);
  const rows = exRows(parsed).map(toSumRow);
  const totalCount = estT(rows.length, p, ps, exTotal(parsed, listR.data[0]));
  const kpiP = kpiR.data?.length ? parseKpiEnv(kpiR.data[0], ['PurchaseSummaryKPI','PurchaseKPI']) : null;
  const summary = kpiP ? parseSumKpi(kpiP) : aggSumKpi(rows);
  return { rows, totalCount, summary };
}

export async function fetchPurchaseDetailPage(args: { page:number; pageSize:number; search:string; advancedFilters: PurchaseDetailFilters }, sig?: AbortSignal) {
  const p = Math.max(1,args.page), ps = Math.max(1,args.pageSize);
  const body: Env = { limit: ps, upto: (p-1)*ps };
  attachDetFilter(body, args.search, args.advancedFilters);
  const listR = await postCand(DET_LIST, body, sig);
  if (listR.error) throw new Error(listR.error);
  if (!listR.data || listR.data.length === 0) return { rows: [], totalCount: 0 };
  const parsed = parsePayload(listR.data[0], ['PurchaseDetails','PurchaseDetailItems','purchaseDetails']);
  const rows = exRows(parsed).map(toDetRow);
  const totalCount = estT(rows.length, p, ps, exTotal(parsed, listR.data[0]));
  return { rows, totalCount };
}

function mimeTypeFromFileNameHint(name: string): string | undefined {
  const n = name.toLowerCase();
  if (n.endsWith('.pdf')) return 'application/pdf';
  if (n.endsWith('.csv')) return 'text/csv';
  if (n.endsWith('.txt')) return 'text/plain';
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

/** Loads purchase invoice binary for in-app preview (`showFilePreview` on purchase report workflow). */
export async function fetchPurchaseInvoicePreview(
  fileId: string,
  signal?: AbortSignal,
  fileNameHint?: string,
): Promise<{ blob: Blob; mimeType: string } | { error: string }> {
  const id = fileId?.trim();
  if (!id) {
    return { error: 'Missing FileID' };
  }

  const { data, error } = await postToWorkflow<ArrayBuffer>(
    PURCHASE_REPORT_WORKFLOW_ID,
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
  let mime =
    hinted ??
    (isPdf ? 'application/pdf' : isZip ? 'application/zip' : undefined);
  if (!mime) {
    const text = new TextDecoder('utf-8', { fatal: false }).decode(u8);
    if (text.includes(',') || text.includes('\n') || text.includes('"')) {
      mime = 'text/csv';
    } else {
      mime = 'text/plain';
    }
  }
  return { blob: new Blob([data], { type: mime }), mimeType: mime };
}
