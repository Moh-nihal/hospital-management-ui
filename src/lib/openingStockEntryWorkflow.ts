import { postToWorkflow } from '@/lib/api';
import { billDateToPayloadFormatDdMmYyyy } from '@/lib/pharmacySalesSummaryWorkflow';
import { countNonEmptyStringRecord } from '@/lib/utils';
import type { OpeningStockEntryRow, OpeningStockEntryFilters } from '@/lib/openingStockEntryMockData';

export const OPENING_STOCK_WF_ID = 'wf-openingstockentry';
const LIST_ACTIONS = ['getOpeningStockEntryList', 'getInitialRecords'] as const;

export type { OpeningStockEntryFilters };

export const emptyFilters = (): OpeningStockEntryFilters => ({ product:'', manufacturer:'', hsnCode:'', batch:'', fileId:'', addedOnFrom:'', addedOnTo:'' });
export const countFilters = (f: OpeningStockEntryFilters) => countNonEmptyStringRecord(f as Record<string,string>);

type Env = Record<string, unknown>;
function isRec(x: unknown): x is Env { return x!=null && typeof x==='object' && !Array.isArray(x); }
function fNum(o: Env, ks: string[]): number { for (const k of ks) { if (!(k in o)) continue; const v=o[k]; if (typeof v==='number'&&Number.isFinite(v)) return v; const n=parseFloat(String(v??'')); if (Number.isFinite(n)) return n; } return 0; }
function tryJ(r: unknown): unknown { if (typeof r!=='string') return r; try { return JSON.parse(r.trim()); } catch { return null; } }
function parsePayload(env: Env, ks: readonly string[]): unknown { for (const k of ks) { const p=tryJ(env[k]); if (p!=null) return p; } return tryJ(env.response); }
function exRows(p: unknown): Env[] { if (Array.isArray(p)) return p.filter(isRec); if (!isRec(p)) return []; const l=p.data??p.rows??p.list??p.records??p.result; return Array.isArray(l)?l.filter(isRec):[]; }
function exTotal(p: unknown, envelope?: Env): number | undefined {
  const keys = [
    'TotalRecords', 'totalCount', 'TotalCount', 'recordCount', 'RecordCount',
    'TotalRowCount', 'RowCount', 'Total', 'count', 'total', 'total_records', 'total_count'
  ];
  const candidates = [envelope, p];
  if (Array.isArray(p) && p.length > 0) {
    candidates.push(p[0]);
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
function estT(len:number,pg:number,ps:number,ex?:number):number { if (ex!=null) return Math.max(0,ex); if (len<ps) return (pg-1)*ps+len; if (len>0) return pg*ps+1; return 0; }
function setF(b:Env,k:string,v:string,c?:string) { const s=String(v??'').trim(); if(!s) return; b[k]=s; if(c) b[c]=k; }

function attachFilter(b: Env, search: string, f: OpeningStockEntryFilters) {
  const has = search.trim()||f.product.trim()||f.manufacturer.trim()||f.hsnCode.trim()||f.batch.trim()||f.fileId.trim()||f.addedOnFrom.trim()||f.addedOnTo.trim();
  b.isFilterApplied = String(!!has); if (!has) return;
  if (search.trim()) setF(b,'searchParams',search,'searchparamscol');
  setF(b,'Name',f.product,'namecol');
  setF(b,'ManufacturerName',f.manufacturer,'manufacturernamecol');
  setF(b,'HsnCode',f.hsnCode,'hsncodecol');
  setF(b,'BatchNumber',f.batch,'batchnumbercol');
  setF(b,'FileID',f.fileId,'fileidcol');
  if (f.addedOnFrom.trim()) { b.UpdatedOnFrom = billDateToPayloadFormatDdMmYyyy(f.addedOnFrom); b.updatedonfromcol='UpdatedOn'; }
  if (f.addedOnTo.trim()) { b.UpdatedOnTo = billDateToPayloadFormatDdMmYyyy(f.addedOnTo); b.updatedontocol='UpdatedOn'; }
}

export function toOpeningStockEntryRow(r: Env): OpeningStockEntryRow {
  return {
    id: String(r.rowID ?? r.id ?? crypto.randomUUID()),
    product: String(r.Name ?? r.ProductName ?? r.Product ?? r.product ?? '—'),
    manufacturer: String(r.ManufacturerName ?? r.Manufacture ?? r.Manufacturer ?? r.manufacturer ?? '—'),
    hsnCode: String(r.HsnCode ?? r.HSNCode ?? r.HSN ?? r.hsnCode ?? '—'),
    unitPack: fNum(r, ['UnitPerPack','UnitsPerPack','UnitPack','unitPack']),
    batch: String(r.BatchNumber ?? r.Batch ?? r.batch ?? '—'),
    expiry: String(r.ExpiryDate ?? r.Expiry ?? r.expiry ?? '—'),
    quantity: fNum(r, ['Stock','Quantity','quantity','Qty']),
    saleRateUnit: fNum(r, ['PurchaseRatePerUnit','SaleRatePerUnit','SaleRate','saleRateUnit','RatePerUnit']),
    mrpUnit: fNum(r, ['MRPPerUnit','UnitMRP','mrpUnit']),
    mrpPack: fNum(r, ['MRPPerPack','PackMRP','mrpPack']),
    taxPercent: fNum(r, ['SalesTaxPercentage','TaxPercentage','TaxRate','TaxPercent','taxPercent']),
    fileId: String(r.FileID ?? r.fileId ?? ''),
    fileName: String(r.FileName ?? r.fileName ?? r.File_Name ?? ''),
    addedOn: String(r.CreatedOn ?? r.AddedOn ?? r.addedOn ?? '—'),
    addedBy: String(r.CreatedBy ?? r.AddedBy ?? r.addedBy ?? '—'),
    organisationGdid: String(r.Organisation_GDID ?? r.OrganizationID ?? r.OrganisationGDID ?? ''),
  };
}

export const toRow = toOpeningStockEntryRow;


async function postCand(actions: readonly string[], body: Env, sig?: AbortSignal) {
  let err: string|undefined;
  for (const a of actions) { const r = await postToWorkflow<Env[]>(OPENING_STOCK_WF_ID,{...body,action:a},sig); if (!r.error&&Array.isArray(r.data)) return r; err=r.error??err; }
  return { error: err ?? 'Request failed' } as { data?: Env[]; error: string };
}

function parseTypeaheadNames(first: Env, keys: string[], itemKeys: string[]): string[] {
  for (const k of keys) {
    if (typeof first[k] === 'string' && (first[k] as string).trim()) {
      return (first[k] as string).split(',').map(s => s.trim()).filter(Boolean);
    }
  }
  const rawStr = first.response;
  if (typeof rawStr === 'string' && rawStr.trim()) {
    try {
      const parsed = JSON.parse(rawStr);
      let list = Array.isArray(parsed) ? parsed : [];
      if (!list.length && parsed && typeof parsed === 'object') {
        const pr = parsed as Env;
        const sub = pr.data ?? pr.rows ?? pr.list ?? pr.records;
        if (Array.isArray(sub)) list = sub;
      }
      if (list.length) {
        return list.map((x: any) => {
          for (const ik of itemKeys) if (x[ik]) return String(x[ik]);
          return String(x);
        }).filter(Boolean);
      }
    } catch {
      return rawStr.split(',').map(s => s.trim()).filter(Boolean);
    }
  }
  return [];
}

export async function fetchOpeningStockProductNames(q: string, sig?: AbortSignal) {
  if (!q.trim()) return { names: [] };
  const r = await postToWorkflow<Env[]>(OPENING_STOCK_WF_ID, { action: 'getOpeningStockName', searchParams: q }, sig);
  if (r.error || !r.data?.length) return { names: [], error: r.error };
  return { names: parseTypeaheadNames(r.data[0], ['Product', 'ProductNames', 'Names'], ['Name', 'ProductName', 'Product']) };
}

export async function fetchOpeningStockManufactureNames(q: string, sig?: AbortSignal) {
  if (!q.trim()) return { names: [] };
  const r = await postToWorkflow<Env[]>(OPENING_STOCK_WF_ID, { action: 'getOpeningStockManufacture', searchParams: q }, sig);
  if (r.error || !r.data?.length) return { names: [], error: r.error };
  return { names: parseTypeaheadNames(r.data[0], ['Manufacturer', 'ManufacturerNames', 'ManufactureNames'], ['ManufacturerName', 'Manufacturer', 'Manufacture']) };
}

export async function fetchOpeningStockEntryPage(args: { page:number; pageSize:number; search:string; advancedFilters:OpeningStockEntryFilters }, sig?: AbortSignal) {
  const p=Math.max(1,args.page), ps=Math.max(1,args.pageSize);
  const body: Env = { limit:ps, upto:(p-1)*ps };
  attachFilter(body, args.search, args.advancedFilters);
  const listR = await postCand(LIST_ACTIONS, body, sig);
  if (listR.error||!listR.data?.length) throw new Error(listR.error ?? 'Opening stock entry API failed');
  const parsed = parsePayload(listR.data[0], ['OpeningStockLIst','OpeningStockList','OpeningStockEntryList','OpeningStockEntry','openingStockEntryList']);
  const rows = exRows(parsed).map(toOpeningStockEntryRow);
  const totalCount = estT(rows.length, p, ps, exTotal(parsed, listR.data[0]));
  return { rows, totalCount };
}
