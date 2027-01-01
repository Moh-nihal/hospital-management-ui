import { postToWorkflow } from '@/lib/api';
import { stripPatientTitlePrefix, parsePatientNameComponents } from '@/lib/patientDisplay';
import {
  billDateToPayloadFormatDdMmYyyy,
  billDateToPayloadFormatMmDdYyyy,
  parseCommaSeparatedWorkflowNames,
} from '@/lib/pharmacySalesSummaryWorkflow';
import {
  applyPaymentWorkflowBillResponseToWindow,
  GENERATE_BILL_PREVIEW_LOADING_HTML,
} from '@/lib/paymentWorkflow';
import type { WorkOrderSummaryAdvancedFilters } from '@/components/reports/WorkOrderSummaryFilterDialog';
import type { WorkOrderSummaryRow } from '@/lib/workOrderSummaryMockData';

export const WORK_ORDER_SUMMARY_WORKFLOW_ID = 'wf-workordersummary';

export type PharmacyBillDatePayloadStyle = 'ddMmYyyy' | 'mmDdYyyy';

export type WorkOrderSummaryMetrics = {
  totalBillAmount: number;
  totalDiscount: number;
  totalAddDiscount: number;
  netBillAmount: number;
};

export const emptyWorkOrderSummaryMetrics = (): WorkOrderSummaryMetrics => ({
  totalBillAmount: 0,
  totalDiscount: 0,
  totalAddDiscount: 0,
  netBillAmount: 0,
});

const WO_ADVANCED_COLUMN_KEYS: Record<
  Exclude<keyof WorkOrderSummaryAdvancedFilters, 'billDateFrom' | 'billDateTo' | 'patientGdid'>,
  string
> = {
  workOrderId: 'WorkOrder_GDID',
  appointmentId: 'Deal_GDID',
  appointmentType: 'AppointmentType',
  patientId: 'Patient_GDID',
  patientName: 'Name',
  billNo: 'InvoiceNumber',
  paymentStatus: 'PaymentSatus',
};

const WO_LIST_SEARCH_WF_KEY = 'searchParams';
const WO_DATE_FROM_WF_KEY = 'invoiceDateFrom';
const WO_DATE_TO_WF_KEY = 'invoiceDateTo';

const WO_FILTER_COL_ALIAS: Record<string, string> = {
  [WO_LIST_SEARCH_WF_KEY]: 'searchparamscol',
  [WO_ADVANCED_COLUMN_KEYS.workOrderId]: 'workordergdidcol',
  [WO_ADVANCED_COLUMN_KEYS.appointmentId]: 'dealgdidcol',
  [WO_ADVANCED_COLUMN_KEYS.appointmentType]: 'appointmenttypecol',
  [WO_ADVANCED_COLUMN_KEYS.patientId]: 'patientgdidcol',
  [WO_ADVANCED_COLUMN_KEYS.patientName]: 'patientcol',
  Title: 'titlecol',
  Firstname: 'firstnamecol',
  Surname: 'surnamecol',
  [WO_ADVANCED_COLUMN_KEYS.billNo]: 'invoicenumbercol',
  [WO_DATE_FROM_WF_KEY]: 'invoicedatefromcol',
  [WO_DATE_TO_WF_KEY]: 'invoicedatetocol',
  [WO_ADVANCED_COLUMN_KEYS.paymentStatus]: 'paymentstatuscol',
};

type WorkflowEnvelope = {
  response?: string;
} & Record<string, unknown>;

export type WorkOrderSummaryListParams = {
  page: number;
  pageSize: number;
  search: string;
  advancedFilters: WorkOrderSummaryAdvancedFilters;
};

export type WorkOrderSummaryRequest = {
  search: string;
  advancedFilters: WorkOrderSummaryAdvancedFilters;
};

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

export const patientSummaryNameToGdidCache = new Map<string, string>();

function parseWorkOrderSummaryNames(raw: unknown): Array<{ label: string; value: string; gdid?: string }> {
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
        const cachedGdid = patientSummaryNameToGdidCache.get(lower);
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
          'patient_gdid',
          'patientgdid',
          'deal_gdid',
          'dealgdid',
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
          patientSummaryNameToGdidCache.set(key, validGdid);
          patientSummaryNameToGdidCache.set(key.replace(/\s+/g, ' '), validGdid);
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

export async function fetchWorkOrderSummaryPatientNames(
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
      WORK_ORDER_SUMMARY_WORKFLOW_ID,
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
      const directNames = parseWorkOrderSummaryNames(data);
      if (directNames.length > 0) return { names: directNames };
    }

    // 2. Candidate keys
    const keysToCheck = ['PatientNames', 'patientNames', 'Names', 'names', 'Values', 'values', 'response', 'Response'];
    for (const key of keysToCheck) {
      if (row[key] != null) {
        const names = parseWorkOrderSummaryNames(row[key]);
        if (names.length > 0) return { names };
      }
    }
  }

  return { names: [], error: lastError };
}

function isPlainRecord(x: unknown): x is Record<string, unknown> {
  return x != null && typeof x === 'object' && !Array.isArray(x);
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

function pickStr(r: Record<string, unknown>, keys: string[], fallback = ''): string {
  for (const k of keys) {
    if (!(k in r)) continue;
    const v = r[k];
    if (v == null) continue;
    const s = String(v).trim();
    if (s !== '') return s;
  }
  return fallback;
}

function parseDateLoose(raw: unknown): Date | null {
  if (raw == null) return null;
  const s = String(raw).trim();
  if (!s) return null;

  const m = s.match(
    /^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})(?:[ T](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?$/,
  );
  if (m) {
    const day = Number(m[1]);
    const month = Number(m[2]);
    let year = Number(m[3]);
    if (year < 100) year += 2000;
    const hour = Number(m[4] ?? 0);
    const minute = Number(m[5] ?? 0);
    const second = Number(m[6] ?? 0);
    const d = new Date(year, month - 1, day, hour, minute, second);
    if (!Number.isNaN(d.getTime())) return d;
  }

  const direct = new Date(s);
  if (!Number.isNaN(direct.getTime())) return direct;
  
  return null;
}

function parsePaymentStatus(raw: string): WorkOrderSummaryRow['paymentStatus'] {
  const v = raw.trim().toLowerCase();
  if (v.includes('pending') || v === '0') return 'Pending';
  if (v.includes('partial')) return 'Partially Paid';
  return 'Paid full';
}

export function mapWorkflowRowToWorkOrderSummary(
  r: Record<string, unknown>,
  idx = 0,
): WorkOrderSummaryRow {
  const dateStr = pickStr(r, [
    'OrderDateTime',
    'BillDate',
    'InvoiceDate',
    'CreatedOn',
    'billDate',
    'bill_date',
    'orderDateTime',
    'createdOn',
  ]);
  const billDate = parseDateLoose(dateStr) ?? new Date();
  const lastPaidOn = parseDateLoose(r.LastPaidOn ?? r.LastPaymentDate ?? r.lastPaidOn ?? r.lastPaidDate);
  const workOrderId = pickStr(r, ['WorkOrder_GDID', 'WorkOrderID', 'WorkOrderId', 'workOrderId']);
  const billNo = pickStr(r, ['InvoiceNumber', 'BillNo', 'billNo']);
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

  const fileId = pickStr(r, ['FileID', 'fileId'], '').trim();

  return {
    id:
      pickStr(r, ['rowID', 'RowID', 'ID', 'id']) ||
      `${workOrderId || 'wo'}-${billNo || 'bill'}-${idx}`,
    workOrderId,
    billNo,
    billDate,
    appointmentType: pickStr(r, ['AppointmentType', 'appointmentType'], '—'),
    appointmentId: pickStr(r, ['Deal_GDID', 'AppointmentID', 'AppointmentId', 'appointmentId'], '—'),
    patientId: pickStr(r, ['Patient_GDID', 'PatientID', 'patientId'], '—'),
    patientName: patientFullName,
    doctor:
      referredDoctor ||
      createdDoctor ||
      pickStr(r, ['DoctorName', 'Doctor', 'doctor', 'NetworkName', 'CreatedBy_NetworkName'], '—'),
    billAmount: pickNum(r, ['Subtotal', 'BillAmount', 'TotalPrice', 'TotalAmount', 'billAmount', 'BillAmt'], 0),
    discountAmount: pickNum(r, ['TotalItemDiscount', 'ItemDiscount', 'itemDiscount', 'DiscountAmount', 'discountAmount', 'Discount'], 0),
    addDiscountAmount: pickNum(r, ['AddDiscAmount', 'AdditionalDiscount', 'AddDiscountAmount', 'addDiscountAmount'], 0),
    netAmount: pickNum(r, ['TotalAmount', 'NetAmount', 'netAmount'], 0),
    paymentStatus: parsePaymentStatus(pickStr(r, ['PaymentSatus', 'PaymentStatus', 'paymentStatus', 'IsPaid'], 'paid')),
    lastPaidOn: parseDateLoose(r.PaymentDateTime ?? r.paymentDateTime ?? r.LastPaidOn ?? r.LastPaymentDate ?? r.lastPaidOn) ?? lastPaidOn,
    fileId,
    hasInvoice: fileId !== '',
    organizationGdid: pickStr(r, ['CreatedBy_OrganizationGDID', 'Organization_GDID', 'OrganizationGDID', 'organizationGdid']),
  };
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

/** Loads invoice binary for in-app preview (`showFilePreview` on work order summary workflow). */
export async function fetchWorkOrderSummaryFilePreview(
  fileId: string,
  signal?: AbortSignal,
  fileNameHint?: string,
): Promise<{ blob: Blob; mimeType: string } | { error: string }> {
  const id = fileId?.trim();
  if (!id) {
    return { error: 'Missing FileID' };
  }

  const { data, error } = await postToWorkflow<ArrayBuffer>(
    WORK_ORDER_SUMMARY_WORKFLOW_ID,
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

/**
 * Work Order Summary invoice click — same WF + `showFilePreview` action,
 * with SaleID (work order id) + InvoiceNumber (bill number) on the payload.
 * Response may be client bill templates or legacy binary/HTML/PDF.
 */
export async function openWorkOrderSummaryInvoicePreviewInNewTab(
  params: { workOrderId: string; billNo: string; fileId?: string },
  signal?: AbortSignal,
): Promise<'html' | 'url' | 'pdf'> {
  const workOrderId = String(params.workOrderId ?? '').trim();
  const billNo = String(params.billNo ?? '').trim();
  if (!workOrderId || workOrderId === '—' || !billNo || billNo === '—') {
    throw new Error('Missing work order id or bill number for this invoice.');
  }

  const newWindow = window.open('', '_blank');
  if (!newWindow) {
    throw new Error('Popup blocked. Please allow popups for this site.');
  }
  newWindow.document.open();
  newWindow.document.write(GENERATE_BILL_PREVIEW_LOADING_HTML);
  newWindow.document.close();

  const payload: Record<string, unknown> = {
    action: 'showFilePreview',
    SaleID: workOrderId,
    InvoiceNumber: billNo,
  };
  const fileId = params.fileId?.trim();
  if (fileId) {
    payload.FileID = fileId;
  }

  const { data, error } = await postToWorkflow<unknown>(
    WORK_ORDER_SUMMARY_WORKFLOW_ID,
    payload,
    signal,
  );

  if (error) {
    try {
      if (!newWindow.closed) newWindow.close();
    } catch {
      /* ignore */
    }
    throw new Error(typeof error === 'string' ? error : 'Invoice preview failed');
  }

  const kind = applyPaymentWorkflowBillResponseToWindow(data, newWindow);
  if (kind === 'empty' || kind === 'unsupported') {
    try {
      if (!newWindow.closed) newWindow.close();
    } catch {
      /* ignore */
    }
    throw new Error('No printable content or URL returned from server');
  }
  return kind;
}

function parseMetricsFromRow(r: Record<string, unknown>): WorkOrderSummaryMetrics {
  return {
    totalBillAmount: pickNum(r, ['Subtotal', 'TotalPrice', 'TotalBillAmount', 'BillAmount', 'TotalAmount', 'totalBillAmount'], 0),
    totalDiscount: pickNum(r, ['TotalItemDiscount', 'ItemDiscount', 'itemDiscount', 'TotalDiscount', 'DiscountAmount', 'totalDiscount'], 0),
    totalAddDiscount: pickNum(r, ['AddDiscAmount', 'TotalAddDiscount', 'TotalAdditionalDiscount', 'AdditionalDiscount', 'totalAddDiscount'], 0),
    netBillAmount: pickNum(r, ['TotalAmount', 'NetBillAmount', 'NetAmount', 'netBillAmount'], 0),
  };
}

function hasAnyWorkOrderSummaryFilter(listSearch: string, advanced: WorkOrderSummaryAdvancedFilters): boolean {
  if (listSearch.trim() !== '') return true;
  return Object.entries(advanced).some(([k, v]) => k !== 'patientGdid' && String(v).trim() !== '');
}

function setWoFilterFieldWithColAlias(
  body: Record<string, unknown>,
  columnKey: string,
  value: string | number | boolean,
): void {
  body[columnKey] = value;
  const alias = WO_FILTER_COL_ALIAS[columnKey];
  if (!alias) return;
  body[alias] =
    columnKey === WO_DATE_FROM_WF_KEY || columnKey === WO_DATE_TO_WF_KEY
      ? 'InvoiceDate'
      : columnKey === WO_ADVANCED_COLUMN_KEYS.patientName
        ? 'Patient_GDID'
        : columnKey;
}

function appendWorkOrderSummaryFiltersToBody(
  body: Record<string, unknown>,
  listSearch: string,
  advanced: WorkOrderSummaryAdvancedFilters,
  summaryDateStyle: 'ddMmYyyy' | 'mmDdYyyy' = 'ddMmYyyy',
): void {
  if (!hasAnyWorkOrderSummaryFilter(listSearch, advanced)) return;

  const q = listSearch.trim();
  if (q) {
    setWoFilterFieldWithColAlias(body, WO_LIST_SEARCH_WF_KEY, q);
  }

  const keys: (keyof WorkOrderSummaryAdvancedFilters)[] = [
    'workOrderId',
    'appointmentId',
    'appointmentType',
    'patientId',
    'patientName',
    'billNo',
    'paymentStatus',
  ];
  for (const k of keys) {
    let v = String(advanced[k] ?? '').trim();
    if (!v) continue;
    if (k === 'paymentStatus' && v.toLowerCase() === 'partially paid') {
      v = 'Partially paid';
    }
    if (k === 'patientName') {
      const gdid =
        (advanced.patientGdid && String(advanced.patientGdid).trim() !== '0'
          ? String(advanced.patientGdid).trim()
          : '') ||
        patientSummaryNameToGdidCache.get(v.toLowerCase().trim()) ||
        patientSummaryNameToGdidCache.get(v.toLowerCase().replace(/\s+/g, ' ').trim()) ||
        '';
      if (gdid) {
        setWoFilterFieldWithColAlias(body, WO_ADVANCED_COLUMN_KEYS.patientName, gdid);
      } else {
        setWoFilterFieldWithColAlias(body, WO_ADVANCED_COLUMN_KEYS.patientName, v);
        const { title, firstname, surname } = parsePatientNameComponents(v);
        if (title) setWoFilterFieldWithColAlias(body, 'Title', title);
        if (firstname) setWoFilterFieldWithColAlias(body, 'Firstname', firstname);
        if (surname) setWoFilterFieldWithColAlias(body, 'Surname', surname);
      }
      continue;
    }
    setWoFilterFieldWithColAlias(body, WO_ADVANCED_COLUMN_KEYS[k], v);
  }

  const fromD = (advanced.billDateFrom ?? '').trim();
  const toD = (advanced.billDateTo ?? '').trim();
  const fmtDate =
    summaryDateStyle === 'mmDdYyyy' ? billDateToPayloadFormatMmDdYyyy : billDateToPayloadFormatDdMmYyyy;
  if (fromD) {
    setWoFilterFieldWithColAlias(body, WO_DATE_FROM_WF_KEY, fmtDate(fromD));
  }
  if (toD) {
    setWoFilterFieldWithColAlias(body, WO_DATE_TO_WF_KEY, fmtDate(toD));
  }
}

function attachWorkOrderSummaryFilterPayload(
  body: Record<string, unknown>,
  listSearch: string,
  advanced: WorkOrderSummaryAdvancedFilters,
  summaryDateStyle: 'ddMmYyyy' | 'mmDdYyyy' = 'ddMmYyyy',
): void {
  body.isFilterApplied = String(hasAnyWorkOrderSummaryFilter(listSearch, advanced));
  appendWorkOrderSummaryFiltersToBody(body, listSearch, advanced, summaryDateStyle);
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

function parseRows(raw: string): { rows: WorkOrderSummaryRow[]; totalFromResponse?: number } {
  const parsed: unknown = JSON.parse(raw);
  if (Array.isArray(parsed)) {
    const totalFromResponse = pickTotalFromEnvelope(null, parsed);
    return {
      rows: parsed.map((row, idx) => mapWorkflowRowToWorkOrderSummary(row as Record<string, unknown>, idx)),
      totalFromResponse,
    };
  }
  if (isPlainRecord(parsed)) {
    const totalFromResponse = pickTotalFromEnvelope(parsed);
    const list = parsed.data ?? parsed.rows ?? parsed.list ?? parsed.Records ?? parsed.records;
    if (Array.isArray(list)) {
      return {
        rows: (list as Record<string, unknown>[]).map((row, idx) => mapWorkflowRowToWorkOrderSummary(row, idx)),
        totalFromResponse,
      };
    }
  }
  return { rows: [] };
}

function parseMetricsFromUnknown(parsed: unknown): WorkOrderSummaryMetrics | null {
  if (parsed == null) return null;
  if (Array.isArray(parsed) && parsed.length > 0) {
    const first = parsed[0];
    if (isPlainRecord(first)) return parseMetricsFromRow(first);
    return null;
  }
  if (isPlainRecord(parsed)) return parseMetricsFromRow(parsed);
  return null;
}

export async function fetchWorkOrderSummaryInitialRecords(
  params: WorkOrderSummaryListParams,
  signal?: AbortSignal,
): Promise<{ rows: WorkOrderSummaryRow[]; totalCount: number; error?: string }> {
  const { page, pageSize, search, advancedFilters } = params;
  const safePage = Math.max(1, page);
  const limit = Math.max(1, pageSize);
  const upto = (safePage - 1) * limit;
  const body: Record<string, unknown> = { action: 'getInitialRecords', limit, upto };
  attachWorkOrderSummaryFilterPayload(body, search, advancedFilters);

  const { data, error } = await postToWorkflow<WorkflowEnvelope[]>(
    WORK_ORDER_SUMMARY_WORKFLOW_ID,
    body,
    signal,
  );

  if (error) return { rows: [], totalCount: 0, error };
  if (!data || !Array.isArray(data) || data.length === 0) return { rows: [], totalCount: 0 };
  if ((data[0] as { status?: string } | undefined)?.status === '304') {
    return { rows: [], totalCount: 0, error: 'Authentication required' };
  }

  const first = data[0];
  const raw = first?.response;
  if (raw == null || raw === '') return { rows: [], totalCount: 0 };
  const totalFromEnvelope = pickTotalFromEnvelope(first);
  try {
    const { rows, totalFromResponse } = parseRows(String(raw));
    return { rows, totalCount: estimateTotal(rows.length, safePage, limit, totalFromEnvelope ?? totalFromResponse) };
  } catch (e) {
    console.error('Work order summary: parse response failed', e);
    return { rows: [], totalCount: 0, error: 'Invalid response' };
  }
}

export async function fetchWorkOrderSummaryMetrics(
  params: WorkOrderSummaryRequest,
  signal?: AbortSignal,
): Promise<{ metrics: WorkOrderSummaryMetrics; error?: string }> {
  const { search, advancedFilters } = params;
  const body: Record<string, unknown> = { action: 'getWorkOrderSummary' };
  attachWorkOrderSummaryFilterPayload(body, search, advancedFilters, 'ddMmYyyy');

  if (typeof body.InvoiceNumber === 'string') {
    body.InvoiceNumber = body.InvoiceNumber.split(',').join('_vizcomma_');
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

  const { data, error } = await postToWorkflow<WorkflowEnvelope[]>(
    WORK_ORDER_SUMMARY_WORKFLOW_ID,
    body,
    signal,
  );

  if (error) return { metrics: emptyWorkOrderSummaryMetrics(), error };
  if (!data || !Array.isArray(data) || data.length === 0) return { metrics: emptyWorkOrderSummaryMetrics() };
  if ((data[0] as { status?: string } | undefined)?.status === '304') {
    return { metrics: emptyWorkOrderSummaryMetrics(), error: 'Authentication required' };
  }
  const row0 = data[0] as Record<string, unknown>;
  try {
    const raw = row0.response;
    if (raw != null && String(raw).trim() !== '') {
      const parsed = parseMetricsFromUnknown(JSON.parse(String(raw)));
      if (parsed) return { metrics: parsed };
    }
    return { metrics: parseMetricsFromRow(row0) };
  } catch (e) {
    console.error('Work order summary metrics: parse failed', e);
    return { metrics: emptyWorkOrderSummaryMetrics(), error: 'Invalid response' };
  }
}
