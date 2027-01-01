import { PRODUCT_GROUP_FILE_UPLOAD_WORKFLOW_ID, WORKFLOW_URL } from '@/config';
import { readLoggedInUserEmail } from '@/lib/api';
import { getJwtToken } from '@/lib/authService';

export type ProductGroupFileUploadResult = {
  data?: unknown;
  error?: string;
};

function uploadErrorFromJson(data: unknown): string | null {
  if (!Array.isArray(data) || data.length === 0) return null;
  const row = data[0] as Record<string, unknown>;
  const msg = row?.error ?? row?.Error ?? row?.message ?? row?.Message;
  if (typeof msg === 'string' && msg.trim()) return msg.trim();
  if (row?.success === false || row?.status === 'error') {
    return 'Upload failed';
  }
  return null;
}

/** POSTs one file to {@link PRODUCT_GROUP_FILE_UPLOAD_WORKFLOW_ID} as multipart form data. */
export async function uploadProductGroupFile(
  file: File,
  signal?: AbortSignal,
): Promise<ProductGroupFileUploadResult> {
  const formData = new FormData();
  const email = readLoggedInUserEmail();
  if (email) {
    formData.append('userEmail', email);
  }
  formData.append('upload_file[]', file, file.name);

  const token = getJwtToken();
  let response: Response;
  try {
    response = await fetch(`${WORKFLOW_URL}/${PRODUCT_GROUP_FILE_UPLOAD_WORKFLOW_ID}`, {
      method: 'POST',
      body: formData,
      credentials: 'include',
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      signal,
    });
  } catch (e: unknown) {
    if (e instanceof Error && e.name === 'AbortError') {
      return { error: 'Request cancelled' };
    }
    return { error: e instanceof Error ? e.message : 'Network error' };
  }

  if (response.redirected && response.url.toLowerCase().includes('user.signin')) {
    const { handleSessionExpired } = await import('@/lib/auth');
    handleSessionExpired();
    return { error: 'Session expired' };
  }

  if ([401, 403].includes(response.status)) {
    const { handleSessionExpired } = await import('@/lib/auth');
    handleSessionExpired();
    return { error: `Authentication error: ${response.status}` };
  }

  const contentType = (response.headers.get('Content-Type') || '').toLowerCase();
  if (contentType.includes('application/json')) {
    const data: unknown = await response.json();
    if (!response.ok) {
      const fromBody = uploadErrorFromJson(data);
      return { error: fromBody || `Upload failed (${response.status})` };
    }
    const fromBody = uploadErrorFromJson(data);
    if (fromBody) return { error: fromBody };
    return { data };
  }

  const text = await response.text();
  if (!response.ok) {
    return { error: text.trim() || `Upload failed (${response.status})` };
  }

  if (text.trim()) {
    try {
      const data = JSON.parse(text) as unknown;
      const fromBody = uploadErrorFromJson(data);
      if (fromBody) return { error: fromBody };
      return { data };
    } catch {
      return { data: text };
    }
  }

  return { data: null };
}
