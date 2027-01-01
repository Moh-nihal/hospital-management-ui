import { postToWorkflow } from '@/lib/api';

export async function submitLabResultInput(payload: {
  workorder_GDID: string;
  rowID: string;
  result: string;
  Type: string;
}): Promise<{ error?: string }> {
  try {
    const workflowPayload: any = {
      action: 'inputField',
      workorder_GDID: payload.workorder_GDID,
      rowID: payload.rowID,
      Type: payload.Type,
      [payload.Type.trim()]: payload.result,
    };

    const res = await postToWorkflow('wf-laborder', workflowPayload);

    if (res && (res as any).error) {
      return { error: (res as any).error };
    }

    return {};
  } catch (err: any) {
    return { error: err.message || 'Unknown error submitting lab result' };
  }
}
