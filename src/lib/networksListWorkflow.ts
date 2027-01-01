import { countInboxPatientNameFilterTokens } from '@/lib/inboxWorkflow';
import { postToWorkflow } from '@/lib/api';
import { parseCommaSeparatedWorkflowNames } from '@/lib/pharmacySalesSummaryWorkflow';

export const NETWORKS_LIST_WORKFLOW_ID = 'wf-networkfetching';

export type NetworksAdvancedFilterValues = {
  name: string;
  roleType: string;
  phone: string;
};

export function emptyNetworksAdvancedFilterValues(): NetworksAdvancedFilterValues {
  return {
    name: '',
    roleType: '',
    phone: '',
  };
}

const NETWORKS_COL_ALIAS = {
  Name: 'namecol',
  Type: 'typecol',
  ContactPhoneNumber: 'contactphonenumbercol',
} as const;

type NetworksColumnKey = keyof typeof NETWORKS_COL_ALIAS;

function setNetworksFilterField(
  body: Record<string, unknown>,
  wfKey: NetworksColumnKey,
  value: string,
): void {
  const v = String(value ?? '').trim();
  if (!v) return;
  body[wfKey] = v;
  body[NETWORKS_COL_ALIAS[wfKey]] = wfKey;
}

export function attachNetworksAdvancedFilterPayload(
  body: Record<string, unknown>,
  filters: NetworksAdvancedFilterValues,
): void {
  const f = filters;
  const has =
    f.name.trim() !== '' ||
    f.roleType.trim() !== '' ||
    f.phone.trim() !== '';
  body.isFilterApplied = String(has);
  if (!has) return;

  if (f.name.trim()) setNetworksFilterField(body, 'Name', f.name);
  if (f.roleType.trim()) setNetworksFilterField(body, 'Type', f.roleType);
  if (f.phone.trim()) setNetworksFilterField(body, 'ContactPhoneNumber', f.phone);
}

export function countNetworksAdvancedFiltersApplied(f: NetworksAdvancedFilterValues): number {
  let n = countInboxPatientNameFilterTokens(f.name);
  if (f.roleType.trim()) n += 1;
  if (f.phone.trim()) n += 1;
  return n;
}

export async function fetchNetworksDoctorNames(
  searchQuery: string,
  signal?: AbortSignal,
): Promise<{ names: string[]; error?: string }> {
  const q = searchQuery.trim();
  if (!q) {
    return { names: [] };
  }

  const body: Record<string, unknown> = {
    action: 'getDoctorNames',
    searchParams: q,
  };

  const { data, error } = await postToWorkflow<Array<Record<string, unknown>>>(
    NETWORKS_LIST_WORKFLOW_ID,
    body,
    signal,
  );

  if (error) {
    return { names: [], error };
  }
  if (!data?.length) {
    return { names: [] };
  }

  const row = data[0] as Record<string, unknown> & { status?: string };
  if (row.status === '304') {
    return { names: [], error: 'Authentication required' };
  }

  const rawNames = row.DoctorNames ?? row.doctorNames;
  return { names: parseCommaSeparatedWorkflowNames(rawNames) };
}
