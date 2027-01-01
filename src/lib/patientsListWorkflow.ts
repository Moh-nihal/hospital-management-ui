import { postToWorkflow } from '@/lib/api';
import { parseCommaSeparatedWorkflowNames } from '@/lib/pharmacySalesSummaryWorkflow';

export const PATIENTS_LIST_WORKFLOW_ID = 'wf-patientfetching';

export { attachInboxPatientFiltersPayload as attachPatientsListPatientFiltersPayload } from '@/lib/inboxWorkflow';
export type { PatientAdvancedFilterValues } from '@/lib/inboxWorkflow';

export async function fetchPatientsListPatientNames(
  searchQuery: string,
  signal?: AbortSignal,
): Promise<{ names: string[]; error?: string }> {
  const q = searchQuery.trim();
  if (!q) {
    return { names: [] };
  }

  const body: Record<string, unknown> = {
    action: 'getPatientNames',
    searchParams: q,
  };

  const { data, error } = await postToWorkflow<Array<Record<string, unknown>>>(
    PATIENTS_LIST_WORKFLOW_ID,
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

  const rawNames = row.PatientNames ?? row.patientNames;
  return { names: parseCommaSeparatedWorkflowNames(rawNames) };
}
