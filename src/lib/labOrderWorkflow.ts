/* eslint-disable @typescript-eslint/no-explicit-any */

import { postToWorkflow, cleanParsedArray } from '@/lib/api';
import { formatPatientAge } from '@/lib/patientAge';
import { LAB_ORDER_LIST_ACTION, LAB_ORDER_UPDATE_REFERRED_BY_ACTION, LAB_ORDER_WORKFLOW_ID } from '@/config';
import { billDateToPayloadFormatDdMmYyyy } from '@/lib/pharmacySalesSummaryWorkflow';
import { attachPatientNameSearchPayload, formatPatientListName } from '@/lib/patientDisplay';

export type LabOrderListRow = {
  id: string;
  patientLine: string;
  ageGenderLine: string;
  workorderId: string;
  orderDate: string;
  status: string;
  waitingApproval: string;
  approvedBy: string;
  referredBy: string;
  referredByTitle: string;
  referredByName: string;
  referredBySurname: string;
  referredByDepartment: string;
  tests: string;
  priceDisplay: string;
  dealId: string;
  patientGdid: string;
  workOrderGdid: string;
};

export type LabOrderAdvancedFilterValues = {
  orderStatus: string;
  orderDateFrom: string;
  orderDateTo: string;
};

export function emptyLabOrderAdvancedFilterValues(): LabOrderAdvancedFilterValues {
  return {
    orderStatus: '',
    orderDateFrom: '',
    orderDateTo: '',
  };
}

export type FetchLabOrdersParams = {
  /** Raw search string typed by the user (e.g. "Mr John Smith"). */
  searchParams?: string;
  limit: number;
  upto: number;
  advancedFilters?: LabOrderAdvancedFilterValues;
};

function firstDataRow(data: unknown): Record<string, unknown> | null {
  if (!data || !Array.isArray(data) || data.length === 0) return null;
  const row = data[0];
  if (row && typeof row === 'object' && !Array.isArray(row)) return row as Record<string, unknown>;
  return null;
}

function parseMaybeJsonArray(val: unknown): any[] {
  if (Array.isArray(val)) return cleanParsedArray(val);
  if (typeof val === 'string' && val.trim()) {
    try {
      const p = JSON.parse(val.trim()) as unknown;
      return Array.isArray(p) ? cleanParsedArray(p) : [];
    } catch {
      return [];
    }
  }
  return [];
}

/** Backend typo `LabOders` is intentional; keep first. */
const LIST_JSON_KEYS = [
  'LabOders',
  'LabOrders',
  'labOrders',
  'LabOrderList',
  'labOrderList',
  'Orders',
  'orders',
  'WorkList',
  'workList',
  'Rows',
  'rows',
  'Records',
  'records',
];

function extractRawOrderRows(data: unknown): any[] {
  const row = firstDataRow(data);
  if (!row) {
    if (Array.isArray(data)) {
      for (const el of data) {
        if (el && typeof el === 'object' && !Array.isArray(el)) {
          for (const k of LIST_JSON_KEYS) {
            const parsed = parseMaybeJsonArray((el as Record<string, unknown>)[k]);
            if (parsed.length) return parsed;
          }
        }
      }
    }
    return [];
  }
  for (const k of LIST_JSON_KEYS) {
    const parsed = parseMaybeJsonArray(row[k]);
    if (parsed.length) return parsed;
  }
  const out = row.Out ?? row.out;
  if (typeof out === 'string') {
    const slice = out.trim();
    if (slice.startsWith('[')) return parseMaybeJsonArray(slice);
  }
  return [];
}

function str(...vals: unknown[]): string {
  for (const v of vals) {
    if (v == null) continue;
    const s = String(v).trim();
    if (s) return s;
  }
  return '';
}

function formatAgeGenderLine(
  age: unknown,
  month: unknown,
  days: unknown,
  gender: unknown,
  ageType?: unknown,
): string {
  const agePart = formatPatientAge(
    {
      ageType: ageType as string | null | undefined,
      age: age as number | string | null | undefined,
      month: month as number | string | null | undefined,
      days: days as number | string | null | undefined,
    },
    'short',
  );
  const g = str(gender);
  return g ? `${agePart} | ${g}` : agePart;
}

function formatInr(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

function coalescePrice(r: Record<string, unknown>): number {
  const keys = [
    'LabPrice',
    'labPrice',
    'TotalAmount',
    'totalAmount',
    'TotalPrice',
    'totalPrice',
    'Subtotal',
    'subtotal',
    'Price',
    'price',
    'Amount',
    'amount',
    'Total',
    'total',
    'GrandTotal',
    'grandTotal',
    'BillAmount',
    'billAmount',
  ];
  for (const k of keys) {
    const v = r[k];
    if (v == null || v === '') continue;
    const n = typeof v === 'number' ? v : parseFloat(String(v).replace(/[,₹]/g, '').trim());
    if (Number.isFinite(n)) return n;
  }
  return 0;
}

export function normalizeLabOrderRow(raw: any, index: number): LabOrderListRow {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const title = str(r.Title, r.title);
  const fullName = str(r.PatientFullName, r.patientFullName, r.FullName, r.fullName);
  let patientLine = '';
  if (fullName) {
    patientLine = formatPatientListName({ title, name: fullName });
  } else {
    const first = str(r.FirstName, r.firstName, r.PatientName, r.patientName, r.Name, r.name);
    const sur = str(r.SurName, r.Surname, r.surname, r.PatientSurname, r.patientSurname);
    const combined = [first, sur].filter(Boolean).join(' ').trim();
    patientLine = formatPatientListName({ title, name: combined || '—' });
  }
  const ageGenderLine = formatAgeGenderLine(
    r.Age ?? r.age,
    r.Month ?? r.month,
    r.Days ?? r.days,
    r.Gender ?? r.gender,
    r.AgeType ?? r.ageType,
  );
  const workorderId = str(
    r.WorkOrderID,
    r.workOrderID,
    r.WorkorderID,
    r.workorderID,
    r.Workorder_Id,
    r.workorder_Id,
    r.Workorder_ID,
    r.ReferenceID,
    r.referenceID,
    r.WorkOrder_GDID,
    r.workOrder_GDID,
    r.WorkOrderGDID,
    r.workOrderGDID,
  );
  const orderDate = str(
    r.OrderDateTime,
    r.orderDateTime,
    r.OrderDatetime,
    r.orderDatetime,
    r.OrderDate,
    r.orderDate,
    r.OrderedOn,
    r.orderedOn,
    r.CreatedOn,
    r.createdOn,
    r.Createdon,
    r.createdon,
    r.Order_Time,
    r.order_Time,
  );
  const status = str(r.OrderStatus, r.orderStatus, r.Status, r.status);
  const waitingApproval = str(
    r.ApprovalList,
    r.approvalList,
    r.WaitingForApproval,
    r.waitingForApproval,
    r.PendingApproval,
    r.pendingApproval,
    r.ApprovalStatus,
    r.approvalStatus,
  );
  const approvedBy = str(
    r.ApprovedList,
    r.approvedList,
    r.ApprovedBy,
    r.approvedBy,
    r.Approved_By,
    r.approved_By,
  );
  const referredByTitle = str(r.RefferedBy_NetworkTitle, r.ReferredBy_NetworkTitle, r.DoctorTitle);
  const referredByName = str(
    r.RefferedBy_NetworkName,
    r.ReferredBy_NetworkName,
    r.DoctorName,
    r.doctorName,
    r.DoctorFirstName,
  );
  const referredBySurname = str(
    r.RefferedBy_NetworkSurname,
    r.ReferredBy_NetworkSurname,
    r.DoctorSurname,
    r.doctorSurname,
  );
  const referredByDepartment = str(
    r.DepartmentOfDoctor,
    r.Department,
    r.department,
    r.RefferedBy_NetworkDepartment,
    r.ReferredBy_NetworkDepartment,
    r.RefferedBy_Department,
  );

  const referredLine = [referredByTitle, referredByName, referredBySurname]
    .filter(Boolean)
    .join(' ')
    .trim();

  const referredBy = str(
    referredLine,
    r.ReferredBy,
    r.referredBy,
    r.ReferralDoctor,
    r.referralDoctor,
    r.RefferedBy,
    r.refferedBy,
    r.DoctorFullName,
    r.doctorFullName,
    r.DoctorName,
    r.doctorName,
    r.SelfReferral,
  );
  let tests = str(
    r.SelectedTests,
    r.selectedTests,
    r.Tests,
    r.tests,
    r.TestNames,
    r.testNames,
    r.TestName,
    r.testName,
    r.LabTests,
    r.labTests,
    r.TestList,
    r.testList,
    r.ItemsDescription,
    r.itemsDescription,
    r.ItemName,
    r.itemName,
  );
  if (!tests && Array.isArray(r.LineItems)) {
    tests = r.LineItems.map((x: any) => str(x?.ItemName, x?.itemName, x?.Name, x?.name)).filter(Boolean).join(', ');
  }
  const price = coalescePrice(r);
  const dealId = str(r.Deal_GDID, r.Deal_ID, r.DealID, r.dealID, r.deal_id, r.AppointmentID, r.appointmentId);
  const patientGdid = str(r.Patient_GDID, r.PatientGDID, r.patientGDID, r.patient_gdid, r.GDID, r.gdid);
  const workOrderGdid = str(
    r.WorkOrder_GDID,
    r.workOrder_GDID,
    r.WorkOrderGDID,
    r.workOrderGDID,
    workorderId,
  );
  const id = str(r.rowID, r.RowID, workOrderGdid, dealId, `lab-${index}`);
  return {
    id,
    patientLine,
    ageGenderLine,
    workorderId: workorderId || workOrderGdid || '—',
    orderDate: orderDate || '—',
    status: status || '—',
    waitingApproval,
    approvedBy,
    referredBy: referredBy || '—',
    referredByTitle,
    referredByName,
    referredBySurname,
    referredByDepartment,
    tests: tests || '—',
    priceDisplay: formatInr(price),
    dealId,
    patientGdid,
    workOrderGdid,
  };
}

export async function fetchLabOrderList(
  params: FetchLabOrdersParams,
  signal?: AbortSignal,
): Promise<{ rows: LabOrderListRow[]; error?: string }> {
  const payload: Record<string, string | number> = {
    action: LAB_ORDER_LIST_ACTION,
    limit: params.limit,
    upto: params.upto,
  };
  // Explicitly set searchParams with the full value (as before), plus also
  // split into patientName / patientSurname / patientTitle for column-level filtering.
  if (params.searchParams?.trim()) {
    payload.searchParams = params.searchParams.trim();
    attachPatientNameSearchPayload(payload as Record<string, unknown>, params.searchParams);
  }

  if (params.advancedFilters) {
    const af = params.advancedFilters;
    const hasStatus = af.orderStatus.trim() !== '';
    const hasDates = af.orderDateFrom.trim() !== '' && af.orderDateTo.trim() !== '';
    if (hasStatus || hasDates) {
      payload.isFilterApplied = 'true';
      if (hasStatus) {
        payload.OrderStatus = af.orderStatus.trim();
        payload.orderstatuscol = 'OrderStatus';
      }
      if (hasDates) {
        const fromD = billDateToPayloadFormatDdMmYyyy(af.orderDateFrom);
        const toD = billDateToPayloadFormatDdMmYyyy(af.orderDateTo);
        if (fromD && toD) {
          payload.CreatedOnFrom = `${fromD} 00:00:00`;
          payload.CreatedOnTo = `${toD} 23:59:59`;
          payload.createdonfromcol = 'OrderDateTime';
          payload.createdontocol = 'OrderDateTime';
        }
      }
    }
  }

  const { data, error } = await postToWorkflow<any>(LAB_ORDER_WORKFLOW_ID, payload, signal);
  if (error) return { rows: [], error: typeof error === 'string' ? error : 'Failed to load lab orders' };
  const raw = extractRawOrderRows(data);
  return { rows: raw.map((r, i) => normalizeLabOrderRow(r, i)) };
}

export type UpdateReferredByParams = {
  /** The deal identifier to update. */
  dealId: string;
  /** The work-order GDID. */
  workOrderGdid: string;
  referredByTitle: string;
  referredByName: string;
  referredBySurname: string;
  department: string;
};

/**
 * Calls the lab-order workflow with `action = updateReferredBy`.
 * Returns `{ error }` on failure, or `{}` on success.
 */
export async function updateLabOrderReferredBy(
  params: UpdateReferredByParams,
  signal?: AbortSignal,
): Promise<{ error?: string }> {
  const payload: Record<string, string> = {
    action: LAB_ORDER_UPDATE_REFERRED_BY_ACTION,
    dealId: params.dealId,
    workOrder_GDID: params.workOrderGdid,
    referredByTitle: params.referredByTitle,
    referredByName: params.referredByName,
    referredBySurname: params.referredBySurname,
    department: params.department,
  };
  const { error } = await postToWorkflow<any>(LAB_ORDER_WORKFLOW_ID, payload, signal);
  if (error) return { error: typeof error === 'string' ? error : 'Failed to update referral details' };
  return {};
}
