import { postToWorkflow, readLoggedInUserEmail } from '@/lib/api';
import { countInboxPatientNameFilterTokens } from '@/lib/inboxWorkflow';
import { billDateToPayloadFormatDdMmYyyy, parseCommaSeparatedWorkflowNames } from '@/lib/pharmacySalesSummaryWorkflow';

/** Workflow id for `getReceivablePayments` / `getPayablePayments`. */
export const PAYMENTS_LIST_WORKFLOW_ID = 'wf-paymentfetching';

export type PaymentsListAdvancedFilterValues = {
  ipNumber: string;
  /** Comma-separated first names from suggestions API + free text */
  firstName: string;
  /** Comma-separated reference types */
  referenceType: string;
  /** Comma-separated payment statuses, e.g. Partially paid */
  paymentStatus: string;
  /** ISO `yyyy-MM-dd` from {@link BillDateRangePicker} */
  createdDateFrom: string;
  createdDateTo: string;
};

export type PaymentsListTab = 'receivable' | 'payable';

export type AttachPaymentsAdvancedFilterOptions = {
  listTab?: PaymentsListTab;
};

export function emptyPaymentsAdvancedFilterValues(): PaymentsListAdvancedFilterValues {
  return {
    ipNumber: '',
    firstName: '',
    referenceType: '',
    paymentStatus: '',
    createdDateFrom: '',
    createdDateTo: '',
  };
}

/**
 * Workflow column keys + `*col` aliases (same pattern as appointments / inbox).
 */
const PAYMENTS_COL_ALIAS = {
  IPNumber: 'ipnumbercol',
  FirstName: 'firstnamecol',
  ReferenceType: 'referencetypecol',
  PaymentStatus: 'paymentstatuscol',
} as const;

type PaymentsFilterColumnKey = keyof typeof PAYMENTS_COL_ALIAS;

function setPaymentsFilterField(
  body: Record<string, unknown>,
  wfKey: PaymentsFilterColumnKey,
  value: string,
): void {
  const v = String(value ?? '').trim();
  if (!v) return;
  body[wfKey] = v;
  
  if (wfKey === 'IPNumber') {
    body[PAYMENTS_COL_ALIAS[wfKey]] = 'Party_GDID';
  } else {
    body[PAYMENTS_COL_ALIAS[wfKey]] = wfKey;
  }
}

const CREATED_ON_FROM_KEY = 'CreatedOnFrom';
const CREATED_ON_TO_KEY = 'CreatedOnTo';

function appendPaymentCreatedOnRange(body: Record<string, unknown>, fromIso: string, toIso: string): void {
  const fromD = billDateToPayloadFormatDdMmYyyy(fromIso.trim());
  const toD = billDateToPayloadFormatDdMmYyyy(toIso.trim());
  if (!fromD || !toD) return;
  body[CREATED_ON_FROM_KEY] = `${fromD} 00:00:00`;
  body[CREATED_ON_TO_KEY] = `${toD} 23:59:59`;
  body.createdonfromcol = 'CreatedOn';
  body.createdontocol = 'CreatedOn';
}

/**
 * Maps user-facing payment status labels to the expanded backend-expected values.
 * Case-sensitive: "Pending" → "Pending,Not Paid" (both tabs),
 * "Paid full" → "Paid Full,Paid,Paid full" (payable tab only).
 */
function mapPaymentStatusForBackend(
  rawStatus: string,
  listTab?: PaymentsListTab,
): string {
  const tokens = rawStatus.split(',').map((t) => t.trim()).filter(Boolean);
  const mapped: string[] = [];
  for (const token of tokens) {
    if (token === 'Pending') {
      mapped.push('Pending', 'Not Paid');
    } else if (token === 'Paid full' && listTab === 'payable') {
      mapped.push('Paid Full', 'Paid', 'Paid full');
    } else {
      mapped.push(token);
    }
  }
  // Deduplicate while preserving order
  return [...new Set(mapped)].join(',');
}

/**
 * Advanced filters for payment list actions on {@link PAYMENTS_LIST_WORKFLOW_ID}.
 */
export function attachPaymentsAdvancedFilterPayload(
  body: Record<string, unknown>,
  filters: PaymentsListAdvancedFilterValues,
  options?: AttachPaymentsAdvancedFilterOptions,
): void {
  const f = filters;
  const hasDates = f.createdDateFrom.trim() !== '' && f.createdDateTo.trim() !== '';
  const patientName = f.firstName.trim();
  const has =
    f.ipNumber.trim() !== '' ||
    patientName !== '' ||
    f.referenceType.trim() !== '' ||
    f.paymentStatus.trim() !== '' ||
    hasDates;
  body.isFilterApplied = String(has);
  if (!has) return;

  if (f.ipNumber.trim()) setPaymentsFilterField(body, 'IPNumber', f.ipNumber);
  if (patientName) {
    body.PatientFullName = patientName;
    body.patientfullname = 'PatientFullName';
  }
  if (f.referenceType.trim()) setPaymentsFilterField(body, 'ReferenceType', f.referenceType);
  if (f.paymentStatus.trim()) {
    const mappedStatus = mapPaymentStatusForBackend(f.paymentStatus, options?.listTab);
    setPaymentsFilterField(body, 'PaymentStatus', mappedStatus);
  }
  if (hasDates) appendPaymentCreatedOnRange(body, f.createdDateFrom, f.createdDateTo);

  if (options?.listTab) {
    body.filterSourceTab = options.listTab;
  }

  const userEmail = readLoggedInUserEmail();
  if (userEmail && !body.userEmail) {
    body.userEmail = userEmail;
  }
}

export function countPaymentsAdvancedFiltersApplied(f: PaymentsListAdvancedFilterValues): number {
  let n = 0;
  if (f.ipNumber.trim()) n += 1;
  n += countInboxPatientNameFilterTokens(f.firstName);
  n += countInboxPatientNameFilterTokens(f.referenceType);
  n += countInboxPatientNameFilterTokens(f.paymentStatus);
  if (f.createdDateFrom.trim() && f.createdDateTo.trim()) n += 1;
  return n;
}

const PATIENT_NAMES_ACTION_BY_TAB: Record<PaymentsListTab, string> = {
  receivable: 'getPatientNamesRecivables',
  payable: 'getPatientNamesPayable',
};

/**
 * First-name suggestions for the payments list filter (tab-specific action on {@link PAYMENTS_LIST_WORKFLOW_ID}).
 */
export async function fetchPaymentsPartyNames(
  searchQuery: string,
  signal: AbortSignal | undefined,
  listTab: PaymentsListTab,
): Promise<{ names: string[]; error?: string }> {
  const q = searchQuery.trim();
  if (!q) return { names: [] };

  const userEmail = readLoggedInUserEmail();
  const body: Record<string, unknown> = {
    action: PATIENT_NAMES_ACTION_BY_TAB[listTab],
    searchParams: q,
    ...(userEmail ? { userEmail } : {}),
  };

  const { data, error } = await postToWorkflow<Array<Record<string, unknown>>>(
    PAYMENTS_LIST_WORKFLOW_ID,
    body,
    signal,
  );

  if (error) return { names: [], error };
  if (!data?.length) return { names: [] };

  const row = data[0] as Record<string, unknown> & { status?: string };
  if (row.status === '304') return { names: [], error: 'Authentication required' };

  const rawNames =
    row.PatientNames ?? row.patientNames ?? row.PartyNames ?? row.partyNames ?? row.Names ?? row.names;
  return { names: parseCommaSeparatedWorkflowNames(rawNames) };
}
