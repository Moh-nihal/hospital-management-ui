import * as authService from "@/lib/authService";
import type { AuthUser } from "@/types/auth";
import { clearPatient360MultipartWorkflowBearerToken } from "@/lib/patient360VisitMultipartWorkflow";
import { clearImpersonatedEmail } from "@/lib/impersonation";
import { STORAGE_KEYS } from "@/lib/storageKeys";

const SESSION_KEY = STORAGE_KEYS.SESSION;
const SESSION_MS = 7 * 24 * 60 * 60 * 1000;

export type SessionPayload = {
  user: {
    username: string;
    email: string;
    fullName: string;
    id: string;
  };
  expiresAt: number;
};

function readSession(): SessionPayload | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SessionPayload;
    if (!parsed?.user || typeof parsed.expiresAt !== "number") return null;
    return parsed;
  } catch {
    return null;
  }
}

/** Legacy / demo-style session blob (parallel to JWT). */
export function createSession(input: {
  username: string;
  email: string;
  fullName: string;
  id?: string;
}): void {
  const user = {
    username: input.username,
    email: input.email,
    fullName: input.fullName,
    id: input.id ?? "",
  };
  const payload: SessionPayload = {
    user,
    expiresAt: Date.now() + SESSION_MS,
  };
  try {
    localStorage.setItem(SESSION_KEY, JSON.stringify(payload));
  } catch {
    /* ignore */
  }
}

export function getSession(): SessionPayload | null {
  const s = readSession();
  if (!s || s.expiresAt <= Date.now()) {
    if (s) {
      try {
        localStorage.removeItem(SESSION_KEY);
      } catch {
        /* ignore */
      }
    }
    return null;
  }
  return s;
}

/** Clears client-side auth state only (no server sign-out). */
export function clearSession(): void {
  authService.clearTokens();
  clearImpersonatedEmail();
  try {
    localStorage.removeItem(SESSION_KEY);
    localStorage.removeItem(STORAGE_KEYS.USER_ID);
    localStorage.removeItem(STORAGE_KEYS.USER_EMAIL);
  } catch {
    /* ignore */
  }
  clearPatient360MultipartWorkflowBearerToken();
}

/** Calls platform `user.signout`, then clears local session. */
export async function logout(): Promise<void> {
  await authService.signOut();
  clearSession();
}

/** True when a valid JWT exists, or platform sign-in left `authUser` with a non-expired `hms_session`. */
export function isAuthenticated(): boolean {
  if (authService.isJwtValid(authService.getJwtToken())) return true;
  if (!authService.hasStoredAuthUser()) return false;
  return getSession() !== null;
}

let sessionExpiryRedirect = false;

/** Clears local auth and sends the user to sign-in (HashRouter `#/auth`). */
export function handleSessionExpired(): void {
  if (typeof window === "undefined") return;
  const hash = window.location.hash || "";
  if (hash.startsWith("#/auth")) return;
  if (sessionExpiryRedirect) return;
  sessionExpiryRedirect = true;
  clearSession();
  const base = `${window.location.pathname}${window.location.search}`;
  window.location.replace(`${base}#/auth`);
}

export function getCurrentUser(): AuthUser | null {
  const fromJwt = authService.getCurrentUser();
  if (fromJwt) return fromJwt;
  const s = getSession();
  if (!s) return null;
  const { user } = s;
  const parts = user.fullName.trim().split(/\s+/);
  const firstName = parts[0] ?? "";
  const lastName = parts.slice(1).join(" ");
  return {
    id: user.id || user.email,
    firstName,
    lastName,
    email: user.email,
  };
}
