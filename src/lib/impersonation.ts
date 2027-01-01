const IMPERSONATE_EMAIL_KEY = "hms_impersonate_email";
const IMPERSONATE_SOURCE_ROLE_KEY = "hms_impersonate_source_role";

/** Tenant-admin impersonation UI and local session override for workflow `userEmail`. */
export const IMPERSONATION_ENABLED = false;

function normalizeEmail(value: string): string {
  return value.trim();
}

function clearStoredImpersonation(): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(IMPERSONATE_EMAIL_KEY);
    localStorage.removeItem(IMPERSONATE_SOURCE_ROLE_KEY);
  } catch {
    /* ignore */
  }
}

if (!IMPERSONATION_ENABLED) {
  clearStoredImpersonation();
}

export function getImpersonatedEmail(): string | null {
  if (!IMPERSONATION_ENABLED) return null;
  if (typeof window === "undefined") return null;
  try {
    const stored = localStorage.getItem(IMPERSONATE_EMAIL_KEY);
    if (!stored) return null;
    const normalized = normalizeEmail(stored);
    return normalized ? normalized : null;
  } catch {
    return null;
  }
}

export function setImpersonatedEmail(email: string): void {
  if (!IMPERSONATION_ENABLED) return;
  if (typeof window === "undefined") return;
  const normalized = normalizeEmail(email);
  if (!normalized) return;
  try {
    localStorage.setItem(IMPERSONATE_EMAIL_KEY, normalized);
  } catch {
    /* ignore */
  }
}

export function clearImpersonatedEmail(): void {
  clearStoredImpersonation();
}

export function getImpersonatorRole(): string | null {
  if (!IMPERSONATION_ENABLED) return null;
  if (typeof window === "undefined") return null;
  try {
    const stored = localStorage.getItem(IMPERSONATE_SOURCE_ROLE_KEY);
    if (!stored) return null;
    const normalized = stored.trim();
    return normalized ? normalized : null;
  } catch {
    return null;
  }
}

export function setImpersonatorRole(role: string): void {
  if (!IMPERSONATION_ENABLED) return;
  if (typeof window === "undefined") return;
  const normalized = role.trim();
  if (!normalized) return;
  try {
    localStorage.setItem(IMPERSONATE_SOURCE_ROLE_KEY, normalized);
  } catch {
    /* ignore */
  }
}
