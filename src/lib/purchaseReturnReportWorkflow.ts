import { postToWorkflow } from '@/lib/api';
import {
  billDateToPayloadFormatDdMmYyyy,
  parseCommaSeparatedWorkflowNames,
} from '@/lib/pharmacySalesSummaryWorkflow';
import { countNonEmptyStringRecord } from '@/lib/utils';
import type {
  PurchaseReturnSummaryRow,
  PurchaseReturnDetailRow,
  PurchaseReturnSummaryKpi,
  PurchaseReturnDetailKpi,
} from '@/lib/purchaseReturnReportMockData';

export const PURCHASE_RETURN_WORKFLOW_ID = 'wf-purchasereturnreports';

const SUMMARY_LIST_ACTIONS = ['getPurchaseReturnSummary', 'getInitialRecords'] as const;
const SUMMARY_KPI_ACTIONS = ['getPurchaseReturnSummaryKPI', 'getSummary', 'getPurchaseReturnKPI'] as const;
const DETAIL_LIST_ACTIONS = ['getPurchaseReturnDetails', 'getInitialRecordsDetails'] as const;
const DETAIL_KPI_ACTIONS = ['getPurchaseReturnDetailsKPI', 'getDetailsKPI'] as const;

/** Single lookup action per filter (workflow `action`). */
export const PURCHASE_RETURN_ACTION_SUMMARY_VENDOR = 'getPurchaseReturnSummaryVendor';
export const PURCHASE_RETURN_ACTION_SUMMARY_RETURNED_BY = 'getPurchaseReturnSummaryReturnedBy';
export const PURCHASE_RETURN_ACTION_DETAIL_VENDOR = 'getPurchaseReturnDetailVendor';
export const PURCHASE_RETURN_ACTION_DETAIL_PRODUCT = 'getPurchaseReturnDetailProduct';
export const PURCHASE_RETURN_ACTION_DETAIL_MANUFACTURE = 'getPurchaseReturnDetailManufacture';
export const PURCHASE_RETURN_ACTION_DETAIL_RETURNED_BY = 'getPurchaseReturnDetailReturnedBy';

// ──── Filter types ────

export type PurchaseReturnSummaryAdvancedFilters = {
  returnId: string;
  returnDateFrom: string;
  returnDateTo: string;
  vendor: string;
  billNo: string;
  billDateFrom: string;
  billDateTo: string;
  returnedBy: string;
};

export type PurchaseReturnDetailAdvancedFilters = {
  returnId: string;
  returnDateFrom: string;
  returnDateTo: string;
  vendor: string;
  billNo: string;
  billDateFrom: string;
  billDateTo: string;
  product: string;
  manufacture: string;
  batch: string;
  returnedBy: string;
};

export function emptyPurchaseReturnSummaryFilters(): PurchaseReturnSummaryAdvancedFilters {
  return { returnId: '', returnDateFrom: '', returnDateTo: '', vendor: '', billNo: '', billDateFrom: '', billDateTo: '', returnedBy: '' };
}

export function emptyPurchaseReturnDetailFilters(): PurchaseReturnDetailAdvancedFilters {
  return { returnId: '', returnDateFrom: '', returnDateTo: '', vendor: '', billNo: '', billDateFrom: '', billDateTo: '', product: '', manufacture: '', batch: '', returnedBy: '' };
}

export function countPurchaseReturnSummaryFilters(f: PurchaseReturnSummaryAdvancedFilters): number {
  return countNonEmptyStringRecord(f as Record<string, string>);
}

export function countPurchaseReturnDetailFilters(f: PurchaseReturnDetailAdvancedFilters): number {
  return countNonEmptyStringRecord(f as Record<string, string>);
}

// ──── Helpers ────

type WfEnvelope = { response?: string; status?: string } & Record<string, unknown>;

function isRec(x: unknown): x is Record<string, unknown> {
  return x != null && typeof x === 'object' && !Array.isArray(x);
}

function firstNum(obj: Record<string, unknown>, keys: string[]): number {
  for (const k of keys) {
    if (!(k in obj)) continue;
    const raw = obj[k];
    if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
    const n = parseFloat(String(raw ?? ''));
    if (Number.isFinite(n)) return n;
  }
  return 0;
}

function tryJson(raw: unknown): unknown {
  if (typeof raw !== 'string') return raw;
  const t = raw.trim();
  if (!t) return null;
  try { return JSON.parse(t); } catch { return null; }
}

function parsePayload(env: Record<string, unknown>, keys: readonly string[]): unknown {
  for (const k of keys) { const p = tryJson(env[k]); if (p != null) return p; }
  return tryJson(env.response);
}

function parseKpiEnvelope(env: Record<string, unknown> | undefined, keys: readonly string[]): unknown {
  if (!env) return null;
  const nested = parsePayload(env, keys);
  return nested ?? env;
}

function extractRows(parsed: unknown): Record<string, unknown>[] {
  if (Array.isArray(parsed)) return parsed.filter(isRec);
  if (!isRec(parsed)) return [];
  const list = parsed.data ?? parsed.rows ?? parsed.list ?? parsed.records ?? parsed.Records ?? parsed.result;
  return Array.isArray(list) ? list.filter(isRec) : [];
}

function extractTotal(parsed: unknown, envelope?: Record<string, unknown>): number | undefined {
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

function estTotal(pageLen: number, page: number, ps: number, explicit?: number): number {
  if (explicit != null) return Math.max(0, explicit);
  if (pageLen < ps) return (page - 1) * ps + pageLen;
  if (pageLen > 0) return page * ps + 1;
  return 0;
}

function setF(body: Record<string, unknown>, wfKey: string, value: string, col?: string) {
  const v = String(value ?? '').trim(); if (!v) return;
  body[wfKey] = v; if (col) body[col] = wfKey;
}

function parseVendorNamesFromWorkflowFirstRow(first: Record<string, unknown>): string[] {
  // Common single-field cases: comma-separated string on first row.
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
            (item as Record<string, unknown>).VendorName ??
              (item as Record<string, unknown>).Vendor ??
              (item as Record<string, unknown>).Name ??
              (item as Record<string, unknown>).SupplierName ??
              item,
          ),
        )
        .filter(Boolean);
    }
    if (parsed != null && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const pr = parsed as Record<string, unknown>;
      const list = pr.data ?? pr.rows ?? pr.list ?? pr.records ?? pr.Records;
      if (Array.isArray(list)) {
        return list
          .map((item: unknown) =>
            String(
              (item as Record<string, unknown>).VendorName ??
                (item as Record<string, unknown>).Vendor ??
                (item as Record<string, unknown>).Name ??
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

async function postPurchaseReturnLookup(
  action: string,
  searchParams: string,
  signal?: AbortSignal,
): Promise<{ data?: Array<Record<string, unknown>>; error?: string }> {
  return postToWorkflow<Array<Record<string, unknown>>>(
    PURCHASE_RETURN_WORKFLOW_ID,
    { action, searchParams },
    signal,
  );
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

/** Loads invoice binary for in-app preview (`showFilePreview` on purchase return workflow). */
export async function fetchPurchaseReturnInvoicePreview(
  fileId: string,
  signal?: AbortSignal,
  fileNameHint?: string,
): Promise<{ blob: Blob; mimeType: string } | { error: string }> {
  const id = fileId?.trim();
  if (!id) {
    return { error: 'Missing FileID' };
  }

  const { data, error } = await postToWorkflow<ArrayBuffer>(
    PURCHASE_RETURN_WORKFLOW_ID,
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

async function fetchPurchaseReturnTypeahead(
  action: string,
  searchQuery: string,
  parseRow: (first: Record<string, unknown>) => string[],
  signal?: AbortSignal,
): Promise<{ names: string[]; error?: string }> {
  const q = searchQuery.trim();
  if (!q) {
    return { names: [] };
  }
  const { data, error } = await postPurchaseReturnLookup(action, q, signal);
  if (error) {
    return { names: [], error };
  }
  if (!data?.length) {
    return { names: [] };
  }
  const first = data[0] as Record<string, unknown> & { status?: string };
  if (first.status === '304') {
    return { names: [], error: 'Authentication required' };
  }
  return { names: parseRow(first) };
}

function commaKeysFromRecord(first: Record<string, unknown>, keys: readonly string[]): string[] {
  for (const key of keys) {
    const raw = first[key];
    if (typeof raw === 'string' && raw.trim() !== '') {
      return parseCommaSeparatedWorkflowNames(raw);
    }
  }
  return [];
}

function parseProductNamesFromWorkflowFirstRow(first: Record<string, unknown>): string[] {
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
            (item as Record<string, unknown>).Name ??
              (item as Record<string, unknown>).ProductName ??
              (item as Record<string, unknown>).productName ??
              item,
          ),
        )
        .filter(Boolean);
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

function parseManufactureNamesFromWorkflowFirstRow(first: Record<string, unknown>): string[] {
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
            (item as Record<string, unknown>).Manufacturer ??
              (item as Record<string, unknown>).manufacturer ??
              (item as Record<string, unknown>).Manufacture ??
              item,
          ),
        )
        .filter(Boolean);
    }
    if (parsed != null && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const pr = parsed as Record<string, unknown>;
      const list = pr.data ?? pr.rows ?? pr.list ?? pr.records ?? pr.Records;
      if (Array.isArray(list)) {
        return list
          .map((item: unknown) =>
            String(
              (item as Record<string, unknown>).Manufacturer ??
                (item as Record<string, unknown>).Manufacture ??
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

function parseReturnedByFromWorkflowFirstRow(first: Record<string, unknown>): string[] {
  // Backend often returns comma-separated emails in CreatedBy / ReturnedBy on the first row.
  for (const raw of [
    first.ReturnedBy,
    first.returnedBy,
    first.CreatedBy,
    first.Email,
    first.UserEmail,
  ]) {
    if (typeof raw === 'string' && raw.trim() !== '') {
      return parseCommaSeparatedWorkflowNames(raw);
    }
  }

  const fromKeys = commaKeysFromRecord(first, [
    'ReturnedBy',
    'returnedBy',
    'ReturnedByNames',
    'returnedByNames',
    'CreatedByNames',
    'createdByNames',
    'UserEmails',
    'userEmails',
    'UserNames',
    'userNames',
    'Emails',
    'emails',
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
      return parsed.flatMap((item: unknown) =>
        parseCommaSeparatedWorkflowNames(
          (item as Record<string, unknown>).CreatedBy ??
            (item as Record<string, unknown>).Email ??
            (item as Record<string, unknown>).UserEmail ??
            (item as Record<string, unknown>).FullName ??
            item,
        ),
      );
    }
    if (parsed != null && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const pr = parsed as Record<string, unknown>;
      const list = pr.data ?? pr.rows ?? pr.list ?? pr.records ?? pr.Records;
      if (Array.isArray(list)) {
        return list.flatMap((item: unknown) =>
          parseCommaSeparatedWorkflowNames(
            (item as Record<string, unknown>).CreatedBy ??
              (item as Record<string, unknown>).Email ??
              item,
          ),
        );
      }
      const names =
        pr.CreatedByNames ??
        pr.createdByNames ??
        pr.ReturnedByNames ??
        pr.UserEmails ??
        pr.Names ??
        pr.names;
      if (typeof names === 'string') {
        return parseCommaSeparatedWorkflowNames(names);
      }
    }
  } catch {
    return rawStr.split(',').map((s: string) => s.trim()).filter(Boolean);
  }
  return [];
}

/** Summary vendor typeahead (`action`: {@link PURCHASE_RETURN_ACTION_SUMMARY_VENDOR}). */
export async function fetchPurchaseReturnSummaryVendorNames(
  searchQuery: string,
  signal?: AbortSignal,
): Promise<{ names: string[]; error?: string }> {
  return fetchPurchaseReturnTypeahead(
    PURCHASE_RETURN_ACTION_SUMMARY_VENDOR,
    searchQuery,
    parseVendorNamesFromWorkflowFirstRow,
    signal,
  );
}

/** Summary “Returned By” typeahead (`action`: {@link PURCHASE_RETURN_ACTION_SUMMARY_RETURNED_BY}). */
export async function fetchPurchaseReturnSummaryReturnedByNames(
  searchQuery: string,
  signal?: AbortSignal,
): Promise<{ names: string[]; error?: string }> {
  return fetchPurchaseReturnTypeahead(
    PURCHASE_RETURN_ACTION_SUMMARY_RETURNED_BY,
    searchQuery,
    parseReturnedByFromWorkflowFirstRow,
    signal,
  );
}

/** Details vendor typeahead (`action`: {@link PURCHASE_RETURN_ACTION_DETAIL_VENDOR}). */
export async function fetchPurchaseReturnDetailVendorNames(
  searchQuery: string,
  signal?: AbortSignal,
): Promise<{ names: string[]; error?: string }> {
  return fetchPurchaseReturnTypeahead(
    PURCHASE_RETURN_ACTION_DETAIL_VENDOR,
    searchQuery,
    parseVendorNamesFromWorkflowFirstRow,
    signal,
  );
}

/** Details product typeahead (`action`: {@link PURCHASE_RETURN_ACTION_DETAIL_PRODUCT}). */
export async function fetchPurchaseReturnDetailProductNames(
  searchQuery: string,
  signal?: AbortSignal,
): Promise<{ names: string[]; error?: string }> {
  return fetchPurchaseReturnTypeahead(
    PURCHASE_RETURN_ACTION_DETAIL_PRODUCT,
    searchQuery,
    parseProductNamesFromWorkflowFirstRow,
    signal,
  );
}

/** Details manufacture typeahead (`action`: {@link PURCHASE_RETURN_ACTION_DETAIL_MANUFACTURE}). */
export async function fetchPurchaseReturnDetailManufactureNames(
  searchQuery: string,
  signal?: AbortSignal,
): Promise<{ names: string[]; error?: string }> {
  return fetchPurchaseReturnTypeahead(
    PURCHASE_RETURN_ACTION_DETAIL_MANUFACTURE,
    searchQuery,
    parseManufactureNamesFromWorkflowFirstRow,
    signal,
  );
}

/** Details “Returned By” typeahead (`action`: {@link PURCHASE_RETURN_ACTION_DETAIL_RETURNED_BY}). */
export async function fetchPurchaseReturnDetailReturnedByNames(
  searchQuery: string,
  signal?: AbortSignal,
): Promise<{ names: string[]; error?: string }> {
  return fetchPurchaseReturnTypeahead(
    PURCHASE_RETURN_ACTION_DETAIL_RETURNED_BY,
    searchQuery,
    parseReturnedByFromWorkflowFirstRow,
    signal,
  );
}

// ──── Filter payloads ────

function attachSummaryFilter(body: Record<string, unknown>, search: string, f: PurchaseReturnSummaryAdvancedFilters) {
  const has = search.trim() || f.returnId.trim() || f.vendor.trim() || f.billNo.trim() || f.returnedBy.trim() || f.returnDateFrom.trim() || f.returnDateTo.trim() || f.billDateFrom.trim() || f.billDateTo.trim();
  body.isFilterApplied = String(!!has); if (!has) return;
  if (search.trim()) setF(body, 'searchParams', search, 'searchparamscol');
  // Summary tab: column names from header payload
  // ReturnID, BillNumber, BillDate, VendorName, ReturnDate, CreatedBy
  setF(body, 'ReturnID', f.returnId, 'returnidcol');
  setF(body, 'VendorName', f.vendor, 'vendorcol');
  setF(body, 'BillNumber', f.billNo, 'billnumbercol');
  setF(body, 'CreatedBy', f.returnedBy, 'createdbycol');
  if (f.returnDateFrom.trim()) { body.ReturnDateFrom = billDateToPayloadFormatDdMmYyyy(f.returnDateFrom); body.returndatefromcol = 'ReturnDate'; }
  if (f.returnDateTo.trim()) { body.ReturnDateTo = billDateToPayloadFormatDdMmYyyy(f.returnDateTo); body.returndatetocol = 'ReturnDate'; }
  if (f.billDateFrom.trim()) { body.BillDateFrom = billDateToPayloadFormatDdMmYyyy(f.billDateFrom); body.billdatefromcol = 'BillDate'; }
  if (f.billDateTo.trim()) { body.BillDateTo = billDateToPayloadFormatDdMmYyyy(f.billDateTo); body.billdatetocol = 'BillDate'; }
}

function attachDetailFilter(body: Record<string, unknown>, search: string, f: PurchaseReturnDetailAdvancedFilters) {
  const has = search.trim() || f.returnId.trim() || f.vendor.trim() || f.billNo.trim() || f.product.trim() || f.manufacture.trim() || f.batch.trim() || f.returnedBy.trim() || f.returnDateFrom.trim() || f.returnDateTo.trim() || f.billDateFrom.trim() || f.billDateTo.trim();
  body.isFilterApplied = String(!!has); if (!has) return;
  if (search.trim()) setF(body, 'searchParams', search, 'searchparamscol');
  // Details tab: column names from detail payload
  // ReturnID, BillNumber, BillDate, Vendor, ProductName, Manufacture, BatchNumber, CreatedBy, ReturnDate
  setF(body, 'ReturnID', f.returnId, 'returnidcol');
  setF(body, 'Vendor', f.vendor, 'vendorcol');
  setF(body, 'BillNumber', f.billNo, 'billnumbercol');
  setF(body, 'ProductName', f.product, 'productnamecol');
  setF(body, 'Manufacture', f.manufacture, 'manufacturecol');
  setF(body, 'BatchNumber', f.batch, 'batchnumbercol');
  setF(body, 'CreatedBy', f.returnedBy, 'createdbycol');
  if (f.returnDateFrom.trim()) { body.ReturnDateFrom = billDateToPayloadFormatDdMmYyyy(f.returnDateFrom); body.returndatefromcol = 'ReturnDate'; }
  if (f.returnDateTo.trim()) { body.ReturnDateTo = billDateToPayloadFormatDdMmYyyy(f.returnDateTo); body.returndatetocol = 'ReturnDate'; }
  if (f.billDateFrom.trim()) { body.BillDateFrom = billDateToPayloadFormatDdMmYyyy(f.billDateFrom); body.billdatefromcol = 'BillDate'; }
  if (f.billDateTo.trim()) { body.BillDateTo = billDateToPayloadFormatDdMmYyyy(f.billDateTo); body.billdatetocol = 'BillDate'; }
}

// ──── Post helper ────

async function postWithCandidates(actions: readonly string[], baseBody: Record<string, unknown>, signal?: AbortSignal): Promise<{ data?: WfEnvelope[]; error?: string }> {
  let lastErr: string | undefined;
  for (const action of actions) {
    const payload: Record<string, any> = { ...baseBody, action };
    if (action === 'getPurchaseReturnSummaryKPI') {
      if (typeof payload.ReturnID === 'string') {
        payload.ReturnID = payload.ReturnID.split(',').join('_vizcomma_');
      }
      if (typeof payload.BillNumber === 'string') {
        payload.BillNumber = payload.BillNumber.split(',').join('_vizcomma_');
      }
      if (typeof payload.CreatedBy === 'string') {
        payload.CreatedBy = payload.CreatedBy.split(',').join('_vizcomma_');
      }
      if (typeof payload.VendorName === 'string') {
        payload.VendorName = payload.VendorName.split(',').join('_vizcomma_');
      }
    } else if (action === 'getPurchaseReturnDetailsKPI') {
      if (typeof payload.ReturnID === 'string') {
        payload.ReturnID = payload.ReturnID.split(',').join('_vizcomma_');
      }
      if (typeof payload.BillNumber === 'string') {
        payload.BillNumber = payload.BillNumber.split(',').join('_vizcomma_');
      }
      if (typeof payload.BatchNumber === 'string') {
        payload.BatchNumber = payload.BatchNumber.split(',').join('_vizcomma_');
      }
      if (typeof payload.CreatedBy === 'string') {
        payload.CreatedBy = payload.CreatedBy.split(',').join('_vizcomma_');
      }
      if (typeof payload.Manufacture === 'string') {
        payload.Manufacture = payload.Manufacture.split(',').join('_vizcomma_');
      }
      if (typeof payload.ProductName === 'string') {
        payload.ProductName = payload.ProductName.split(',').join('_vizcomma_');
      }
      if (typeof payload.Vendor === 'string') {
        payload.Vendor = payload.Vendor.split(',').join('_vizcomma_');
      }
    }
    const { data, error } = await postToWorkflow<WfEnvelope[]>(PURCHASE_RETURN_WORKFLOW_ID, payload, signal);
    if (!error && Array.isArray(data)) return { data };
    lastErr = error ?? lastErr;
  }
  return { error: lastErr ?? 'Request failed' };
}

// ──── Row mappers ────

export function toPurchaseReturnSummaryRow(r: Record<string, unknown>): PurchaseReturnSummaryRow {
  return {
    id: String(r.rowID ?? r.id ?? r.ReturnID ?? crypto.randomUUID()),
    returnId: String(r.ReturnID ?? r.returnId ?? '—'),
    returnDate: String(r.ReturnDate ?? r.returnDate ?? r.CreatedOn ?? '—'),
    billNo: String(r.BillNumber ?? r.BillNo ?? r.billNo ?? r.InvoiceID ?? '—'),
    billDate: String(r.BillDate ?? r.billDate ?? r.InvoiceDate ?? '—'),
    billAmount: firstNum(r, ['BillAmount', 'billAmount', 'InvoiceAmount', 'BillAmt']),
    vendor: String(r.Vendor ?? r.vendor ?? r.VendorName ?? r.SupplierName ?? '—'),
    returnItems: firstNum(r, ['ReturnItems', 'ReturnedItemCount', 'ReturnedItems', 'RetItemCount', 'ItemCount']),
    returnAmount: firstNum(r, ['ReturnAmount', 'RetAmount', 'TotalAmount', 'totalAmount']),
    returnedBy: String(r.ReturnedBy ?? r.returnedBy ?? r.CreatedBy ?? '—'),
    invoiceFileId: String(r.ReturnBillFIleID ?? r.ReturnBillFileID ?? r.InvoiceRef ?? ''),
    organizationId: String(r.OrganizationID ?? r.Organization_GDID ?? ''),
  };
}
export const toSummaryRow = toPurchaseReturnSummaryRow;

export function toPurchaseReturnDetailRow(r: Record<string, unknown>): PurchaseReturnDetailRow {
  return {
    id: String(r.rowID ?? r.id ?? crypto.randomUUID()),
    returnId: String(r.ReturnID ?? r.returnId ?? '—'),
    returnDate: String(r.ReturnDate ?? r.returnDate ?? r.CreatedOn ?? '—'),
    billNo: String(r.BillNumber ?? r.BillNo ?? r.billNo ?? r.InvoiceID ?? '—'),
    billDate: String(r.BillDate ?? r.billDate ?? r.InvoiceDate ?? '—'),
    vendor: String(r.Vendor ?? r.vendor ?? r.VendorName ?? r.SupplierName ?? '—'),
    productName: String(r.ProductName ?? r.Product ?? r.product ?? r.ItemName ?? '—'),
    manufacture: String(r.Manufacture ?? r.manufacture ?? r.Manufacturer ?? '—'),
    hsnCode: String(r.HsnCode ?? r.HSNCode ?? r.HSN ?? r.hsnCode ?? r.hsn ?? '—'),
    batchNo: String(r.BatchNumber ?? r.BatchNo ?? r.batchNo ?? '—'),
    expiry: String(r.ExpiryDate ?? r.Expiry ?? r.expiryDate ?? '—'),
    billedRetQty: firstNum(r, ['ReturnedBilledPackQuantity', 'ReturnedBilledQuantity', 'BilledRetQty', 'BilledQuantity']),
    freeRetQty: firstNum(r, ['ReturnedFreePackQuantity', 'ReturnedFreeQuantity', 'FreeRetQty', 'FreeQuantity']),
    mrpPerPack: firstNum(r, ['PackMRP', 'MRPPerUnit', 'MRPPerPack', 'MRP', 'mrp']),
    saleRatePerPack: firstNum(r, ['RatePerPack', 'SaleRatePerUnit', 'PurchaseRatePerUnit', 'SRatePerUnit', 'Rate', 'UnitPrice']),
    schDisAmt: firstNum(r, ['TotalSchDisAmt', 'SchDisAmtPerPack', 'SchDisAmt', 'ScheduleDiscountAmount']),
    discPercent: firstNum(r, ['DiscountPercentage', 'DiscPercent', 'DiscPer']),
    discAmt: firstNum(r, ['DiscountAmount', 'DiscAmt', 'discountAmount']),
    taxRate: firstNum(r, ['TaxRate', 'taxRate', 'TaxPercent']),
    igstPercent: firstNum(r, ['IGSTPercentage', 'IGSTPercent', 'igstPercent']),
    igstAmt: firstNum(r, ['IGSTAmount', 'IGSTAmt', 'igstAmount']),
    sgstPercent: firstNum(r, ['SGSTPercentage', 'SGSTPercent', 'sgstPercent']),
    sgstAmt: firstNum(r, ['SGSTAmount', 'SGSTAmt', 'sgstAmount']),
    cgstPercent: firstNum(r, ['CGSTPercentage', 'CGSTPercent', 'cgstPercent']),
    cgstAmt: firstNum(r, ['CGSTAmount', 'CGSTAmt', 'cgstAmount']),
    subtotal: firstNum(r, ['Subtotal', 'subtotal', 'SubTotal']),
    totalTaxAmt: firstNum(r, ['TotalTaxAmount', 'TotalTaxAmt', 'TaxAmount']),
    totalAmt: firstNum(r, ['TotalAmount', 'totalAmount', 'Total']),
    stockAdjusted: String(r.ReturnStatus ?? r.StockAdjusted ?? r.stockAdjusted ?? r.StockStatus ?? 'Updated'),
    returnBy: String(r.ReturnedBy ?? r.returnedBy ?? r.CreatedBy ?? '—'),
    organizationId: String(r.OrganizationID ?? r.Organization_GDID ?? ''),
  };
}
export const toDetailRow = toPurchaseReturnDetailRow;

// ──── KPI parsers ────

function parseSummaryKpi(parsed: unknown): PurchaseReturnSummaryKpi {
  const row = Array.isArray(parsed) ? (parsed.find(isRec) ?? null) : isRec(parsed) ? parsed : null;
  if (!row) return { totalReturnsProcessed: 0, totalItemsReturned: 0, totalAmountRefunded: 0 };
  return {
    totalReturnsProcessed: firstNum(row, ['TotalReturnsProcessed', 'totalReturnsProcessed', 'TotalReturn', 'TotalReturns', 'TotalCount']),
    totalItemsReturned: firstNum(row, ['TotalItemsReturned', 'totalItemsReturned', 'TotalItems']),
    totalAmountRefunded: firstNum(row, ['TotalAmountRefunded', 'totalAmountRefunded', 'TotalRefunded', 'TotalAmount']),
  };
}

export function aggSummaryKpi(rows: readonly PurchaseReturnSummaryRow[]): PurchaseReturnSummaryKpi {
  return {
    totalReturnsProcessed: rows.length,
    totalItemsReturned: rows.reduce((s, r) => s + r.returnItems, 0),
    totalAmountRefunded: rows.reduce((s, r) => s + r.returnAmount, 0),
  };
}

function parseDetailKpi(parsed: unknown): PurchaseReturnDetailKpi {
  const row = Array.isArray(parsed) ? (parsed.find(isRec) ?? null) : isRec(parsed) ? parsed : null;
  if (!row) return { totalItemsReturned: 0, totalSubtotal: 0, totalTax: 0, totalAmountRefunded: 0 };
  return {
    totalItemsReturned: firstNum(row, ['TotalItemsReturned', 'totalItemsReturned', 'TotalItems']),
    totalSubtotal: firstNum(row, ['TotalSubtotal', 'SubTotal', 'Subtotal', 'subtotal']),
    totalTax: firstNum(row, ['TotalTax', 'totalTax', 'TaxAmount']),
    totalAmountRefunded: firstNum(row, ['TotalAmountRefunded', 'totalAmountRefunded', 'TotalAmount']),
  };
}

export function aggDetailKpi(rows: readonly PurchaseReturnDetailRow[]): PurchaseReturnDetailKpi {
  return {
    totalItemsReturned: rows.reduce((s, r) => s + r.billedRetQty + r.freeRetQty, 0),
    totalSubtotal: rows.reduce((s, r) => s + r.subtotal, 0),
    totalTax: rows.reduce((s, r) => s + r.totalTaxAmt, 0),
    totalAmountRefunded: rows.reduce((s, r) => s + r.totalAmt, 0),
  };
}


// ──── Public fetch functions ────

export async function fetchPurchaseReturnSummaryPage(
  args: { page: number; pageSize: number; search: string; advancedFilters: PurchaseReturnSummaryAdvancedFilters },
  signal?: AbortSignal,
): Promise<{ rows: PurchaseReturnSummaryRow[]; totalCount: number; summary: PurchaseReturnSummaryKpi }> {
  const p = Math.max(1, args.page), ps = Math.max(1, args.pageSize);
  const body: Record<string, unknown> = { limit: ps, upto: (p - 1) * ps };
  attachSummaryFilter(body, args.search, args.advancedFilters);
  const [listRes, kpiRes] = await Promise.all([
    postWithCandidates(SUMMARY_LIST_ACTIONS, body, signal),
    postWithCandidates(SUMMARY_KPI_ACTIONS, body, signal),
  ]);
  if (listRes.error || !listRes.data?.length || listRes.data[0]?.status === '304')
    throw new Error(listRes.error ?? 'Purchase return summary API failed');
  const parsed = parsePayload(listRes.data[0], ['PurchaseReturnHeader', 'PurchaseReturnSummary', 'purchaseReturnSummary']);
  const allRows = extractRows(parsed).map(toSummaryRow);
  // Backend may ignore the `limit`/`upto` params (especially with filters like ReturnID)
  // and return ALL matching rows at once. When that happens, we client-side paginate.
  let rows: PurchaseReturnSummaryRow[];
  let totalCount: number;
  if (allRows.length > ps) {
    // Backend dumped everything — use actual count and slice the correct page window
    totalCount = allRows.length;
    const start = (p - 1) * ps;
    rows = allRows.slice(start, start + ps);
  } else {
    totalCount = estTotal(allRows.length, p, ps, extractTotal(parsed, listRes.data[0]));
    rows = allRows;
  }
  const kpiParsed = kpiRes.data?.length ? parseKpiEnvelope(kpiRes.data[0], ['PurchaseReturnSummaryKPI', 'PurchaseReturnKPI']) : null;
  const summary = kpiParsed ? parseSummaryKpi(kpiParsed) : aggSummaryKpi(rows);
  return { rows, totalCount, summary };
}

export async function fetchPurchaseReturnDetailPage(
  args: { page: number; pageSize: number; search: string; advancedFilters: PurchaseReturnDetailAdvancedFilters },
  signal?: AbortSignal,
): Promise<{ rows: PurchaseReturnDetailRow[]; totalCount: number; summary: PurchaseReturnDetailKpi }> {
  const p = Math.max(1, args.page), ps = Math.max(1, args.pageSize);
  const body: Record<string, unknown> = { limit: ps, upto: (p - 1) * ps };
  attachDetailFilter(body, args.search, args.advancedFilters);
  const [listRes, kpiRes] = await Promise.all([
    postWithCandidates(DETAIL_LIST_ACTIONS, body, signal),
    postWithCandidates(DETAIL_KPI_ACTIONS, body, signal),
  ]);
  if (listRes.error || !listRes.data?.length || listRes.data[0]?.status === '304')
    throw new Error(listRes.error ?? 'Purchase return details API failed');
  const parsed = parsePayload(listRes.data[0], ['PurchaseReturnDetailItems', 'PurchaseReturnDetails', 'purchaseReturnDetails']);
  const allRows = extractRows(parsed).map(toDetailRow);
  // Backend may ignore the `limit`/`upto` params (especially with filters like ReturnID)
  // and return ALL matching rows at once. When that happens, we client-side paginate.
  let rows: PurchaseReturnDetailRow[];
  let totalCount: number;
  if (allRows.length > ps) {
    // Backend dumped everything — use actual count and slice the correct page window
    totalCount = allRows.length;
    const start = (p - 1) * ps;
    rows = allRows.slice(start, start + ps);
  } else {
    totalCount = estTotal(allRows.length, p, ps, extractTotal(parsed, listRes.data[0]));
    rows = allRows;
  }
  const kpiParsed = kpiRes.data?.length ? parseKpiEnvelope(kpiRes.data[0], ['PurchaseReturnDetailsKPI', 'PurchaseReturnKPI']) : null;
  const summary = kpiParsed ? parseDetailKpi(kpiParsed) : aggDetailKpi(rows);
  return { rows, totalCount, summary };
}
