import { API_BASE, USER_DETAILS_WORKFLOW_ID, WORKFLOW_URL } from "@/config";
import type { AuthUser } from "@/types/auth";
import {
  AUTH_STATE_CHANGED_EVENT,
  getCurrentUser,
  getCurrentUserFromJwt,
  loginWithUrlToken,
  setTokens,
} from "@/lib/authService";
import { parseBearerTokenFromUserDetailsPayload } from "@/lib/patient360VisitMultipartWorkflow";
import { STORAGE_KEYS } from "@/lib/storageKeys";

/** Set before `location.reload()` after Google popup (legacy platform sign-in behaviour). */
export const GOOGLE_OAUTH_RELOAD_KEY = "hms_google_oauth_reload";

/** Same popup name / size as legacy `user.signin` page. */
export const GOOGLE_POPUP_NAME = "GoogleApi";
export const GOOGLE_POPUP_FEATURES = "width=450,height=650";

const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID || "";

/** Legacy scope query segment (`+` between scopes, not `%20`). */
const LEGACY_GOOGLE_SCOPE =
  "https%3A%2F%2Fwww.googleapis.com%2Fauth%2Fplus.me+https%3A%2F%2Fwww.googleapis.com%2Fauth%2Fuserinfo.email";

function apiRoot(): string {
  const base = API_BASE?.trim() || "";
  return base.replace(/\/+$/, "");
}

function apiOrigin(): string | null {
  const root = apiRoot();
  if (!root) return null;
  try {
    return new URL(root).origin;
  } catch {
    return null;
  }
}

function apiHost(): string {
  const origin = apiOrigin();
  if (!origin) return "api.example.com";
  try {
    return new URL(origin).host;
  } catch {
    return "api.example.com";
  }
}

function isAppSameOriginAsApi(): boolean {
  const origin = apiOrigin();
  return Boolean(origin && typeof window !== "undefined" && window.location.origin === origin);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function parseGoogleOAuthUrlFromHtml(html: string): string | null {
  const match = html.match(
    /window\.open\('(https:\/\/accounts\.google\.com\/o\/oauth2\/auth[^']+)'/i,
  );
  return match?.[1]?.replace(/\\'/g, "'").replace(/&amp;/g, "&") ?? null;
}

/** Builds the same Google OAuth URL as legacy `user.signin` (onclick handler). */
export function buildGoogleOAuthUrl(): string {
  const root = apiRoot() || "https://api.example.com";
  const redirectUri = encodeURIComponent(`${root}/general.googleapidatauser`);
  const state = apiHost();
  return (
    `https://accounts.google.com/o/oauth2/auth?client_id=${GOOGLE_CLIENT_ID}` +
    `&response_type=code&redirect_uri=${redirectUri}&access_type=offline` +
    `&approval_prompt=force&scope=${LEGACY_GOOGLE_SCOPE}&state=${state}`
  );
}

/** Prefer URL parsed from live `user.signin` HTML (always matches platform). */
export async function resolveGoogleOAuthUrl(): Promise<string> {
  const root = apiRoot();
  if (!root) return buildGoogleOAuthUrl();
  try {
    const res = await fetch(`${root}/user.signin`, { credentials: "include" });
    const html = await res.text();
    return parseGoogleOAuthUrlFromHtml(html) ?? buildGoogleOAuthUrl();
  } catch {
    return buildGoogleOAuthUrl();
  }
}

/** Legacy: `window.open(url, 'GoogleApi', 'width=450,height=650')`. */
export function openLegacyGoogleSignInPopup(url: string): Window | null {
  return window.open(url, GOOGLE_POPUP_NAME, GOOGLE_POPUP_FEATURES);
}

function parseUserFromDetailsPayload(data: unknown): AuthUser | null {
  if (!Array.isArray(data) || data.length === 0) return null;

  const visit = (row: unknown, depth: number): AuthUser | null => {
    if (depth > 6 || row == null) return null;
    if (typeof row === "string") {
      try {
        return visit(JSON.parse(row) as unknown, depth + 1);
      } catch {
        return null;
      }
    }
    if (Array.isArray(row)) {
      for (const item of row) {
        const u = visit(item, depth + 1);
        if (u) return u;
      }
      return null;
    }
    if (typeof row !== "object") return null;

    const r = row as Record<string, unknown>;
    const email =
      (typeof r.Email === "string" && r.Email.trim()) ||
      (typeof r.email === "string" && r.email.trim()) ||
      (typeof r.UserEmail === "string" && r.UserEmail.trim()) ||
      "";
    if (email) {
      const firstName =
        (typeof r.FirstName === "string" && r.FirstName) ||
        (typeof r.firstName === "string" && r.firstName) ||
        "";
      const lastName =
        (typeof r.LastName === "string" && r.LastName) ||
        (typeof r.lastName === "string" && r.lastName) ||
        "";
      const id =
        r.Id != null ? String(r.Id) : r.id != null ? String(r.id) : email;
      return { id, email, firstName, lastName };
    }

    for (const key of ["Value", "value", "Data", "data", "Result", "result", "Body", "body"]) {
      const inner = r[key];
      if (inner !== undefined) {
        const nested = visit(inner, depth + 1);
        if (nested) return nested;
      }
    }
    return null;
  };

  return visit(data[0], 0);
}

function tryParseTokenFromText(text: string): string | null {
  const trimmed = text.trim();
  if (!trimmed) return null;

  const jwtMatch = trimmed.match(/\b(eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)\b/);
  if (jwtMatch?.[1]) return jwtMatch[1];

  const patterns = [
    /["']?(?:JWTtoken|jwtToken|jwt_token|Token|token)["']?\s*[:=]\s*["']([^"']+)["']/i,
    /[?&]token=([^&"'\\s]+)/i,
  ];
  for (const re of patterns) {
    const m = trimmed.match(re);
    const candidate = m?.[1]?.trim();
    if (candidate && candidate.split(".").length === 3) return candidate;
  }

  return null;
}

function extractAllKeysToLocalStorage(obj: any): void {
  if (obj == null) return;
  if (Array.isArray(obj)) {
    if (obj.length > 0) {
      extractAllKeysToLocalStorage(obj[0]);
    }
    return;
  }
  if (typeof obj === "object") {
    for (const key of Object.keys(obj)) {
      const val = obj[key];
      if (val != null) {
        if (typeof val === "string" || typeof val === "number" || typeof val === "boolean") {
          localStorage.setItem(`user_details_${key}`, String(val));
        } else if (typeof val === "object") {
          extractAllKeysToLocalStorage(val);
        }
      }
    }
  }
}

export function establishAuthFromUserDetailsData(data: unknown): AuthUser | null {
  try {
    extractAllKeysToLocalStorage(data);
  } catch (e) {
    console.error("Failed to store user details keys in localStorage:", e);
  }

  const jwt = parseBearerTokenFromUserDetailsPayload(data);
  if (jwt) {
    setTokens(jwt, "");
  }

  const fromPayload = parseUserFromDetailsPayload(data);
  if (fromPayload) return fromPayload;

  const fromJwt = getCurrentUserFromJwt();
  if (fromJwt) return fromJwt;

  return getCurrentUser();
}

export async function postUserDetailsWorkflow(): Promise<unknown | null> {
  const workflowBase = WORKFLOW_URL?.trim().replace(/\/+$/, "");
  if (!workflowBase) return null;

  const url = `${workflowBase}/${USER_DETAILS_WORKFLOW_ID}`;
  const attempts: FormData[] = [
    (() => {
      const fd = new FormData();
      fd.append("data", JSON.stringify([{}]));
      return fd;
    })(),
    new FormData(),
  ];

  for (const body of attempts) {
    try {
      const res = await fetch(url, {
        method: "POST",
        body,
        credentials: "include",
      });
      if (res.redirected && res.url.toLowerCase().includes("user.signin")) {
        continue;
      }
      const contentType = (res.headers.get("Content-Type") || "").toLowerCase();
      if (!res.ok || !contentType.includes("json")) continue;
      return (await res.json()) as unknown;
    } catch {
      /* try next body shape */
    }
  }
  return null;
}

async function trySyncFromGoogleCallbackPage(): Promise<AuthUser | null> {
  const root = apiRoot();
  if (!root) return null;
  try {
    const res = await fetch(`${root}/general.googleapidatauser`, {
      credentials: "include",
    });
    const text = await res.text();
    const jwt = tryParseTokenFromText(text);
    if (jwt) {
      const user = loginWithUrlToken(jwt);
      if (user) return user;
    }
    if (text.trim().startsWith("{") || text.trim().startsWith("[")) {
      return establishAuthFromUserDetailsData(JSON.parse(text) as unknown);
    }
  } catch {
    /* ignore */
  }
  return null;
}

/** Load JWT + user profile after platform Google session exists (cookies on API host). */
export async function establishGoogleSessionFromPlatform(): Promise<AuthUser | null> {
  for (let attempt = 0; attempt < 8; attempt++) {
    const fromCallback = await trySyncFromGoogleCallbackPage();
    if (fromCallback?.email) return fromCallback;

    const data = await postUserDetailsWorkflow();
    if (data) {
      const user = establishAuthFromUserDetailsData(data);
      if (user?.email) return user;
    }

    const existing = getCurrentUserFromJwt() ?? getCurrentUser();
    if (existing?.email) return existing;

    if (attempt < 7) await sleep(400);
  }
  return null;
}

export async function fetchUserAfterSocialLogin(): Promise<AuthUser | null> {
  return establishGoogleSessionFromPlatform();
}

/** After email/password sign-in, load JWT + profile from the platform user-details workflow. */
export async function hydrateAuthFromPlatform(): Promise<AuthUser | null> {
  const data = await postUserDetailsWorkflow();
  if (!data) return null;
  const user = establishAuthFromUserDetailsData(data);
  if (user?.email) persistSocialLoginUser(user);
  return user;
}

export function persistSocialLoginUser(user: AuthUser): void {
  try {
    localStorage.setItem(STORAGE_KEYS.AUTH_USER, JSON.stringify(user));
    localStorage.setItem(STORAGE_KEYS.USER_ID, user.id || "");
    localStorage.setItem(STORAGE_KEYS.USER_EMAIL, user.email || "");
  } catch {
    /* ignore */
  }
  if (typeof window !== "undefined") {
    try {
      window.dispatchEvent(new Event(AUTH_STATE_CHANGED_EVENT));
    } catch {
      /* ignore */
    }
  }
}

/** Called from `main.tsx` after full-page reload following Google popup (legacy flow). */
export async function completeGoogleOAuthSession(): Promise<AuthUser | null> {
  const user = await establishGoogleSessionFromPlatform();
  if (!user?.email) return null;
  persistSocialLoginUser(user);
  return user;
}

function tryExtractAuthFromPopup(popup: Window): AuthUser | null {
  const origin = apiOrigin();
  if (!origin) return null;
  try {
    if (popup.closed || popup.location.origin !== origin) return null;
    const href = popup.location.href;
    const fromUrl = tryParseTokenFromText(href);
    if (fromUrl) {
      const user = loginWithUrlToken(fromUrl);
      if (user) return user;
    }
    const html = popup.document?.documentElement?.innerHTML ?? "";
    const fromHtml = tryParseTokenFromText(html);
    if (fromHtml) {
      const user = loginWithUrlToken(fromHtml);
      if (user) return user;
    }
  } catch {
    /* cross-origin while on Google */
  }
  return null;
}

async function waitForGooglePopupClosed(popup: Window): Promise<void> {
  const deadline = Date.now() + 120_000;
  while (!popup.closed && Date.now() < deadline) {
    const user = tryExtractAuthFromPopup(popup);
    if (user?.email) {
      persistSocialLoginUser(user);
      return;
    }
    await sleep(350);
  }
}

/**
 * Google sign-in — same popup as legacy `user.signin`.
 * On the API host, reloads the page after OAuth (legacy behaviour) then hydrates JWT on boot.
 */
export async function signInWithGoogle(): Promise<AuthUser> {
  const url = await resolveGoogleOAuthUrl();
  const popup = openLegacyGoogleSignInPopup(url);
  if (!popup) {
    throw new Error("Allow pop-ups to sign in with Google.");
  }

  await waitForGooglePopupClosed(popup);
  if (!popup.closed) {
    try {
      popup.close();
    } catch {
      /* ignore */
    }
  }

  let user = getCurrentUserFromJwt() ?? getCurrentUser() ?? (await establishGoogleSessionFromPlatform());

  if (user?.email) {
    persistSocialLoginUser(user);
    return user;
  }

  if (isAppSameOriginAsApi()) {
    sessionStorage.setItem(GOOGLE_OAUTH_RELOAD_KEY, "1");
    window.location.reload();
    return new Promise(() => {
      /* page reloads — legacy platform sign-in flow */
    });
  }

  throw new Error(
    "Google sign-in did not complete. Open HMS Portal on the same host as the API (api.example.com) or use email and password.",
  );
}
