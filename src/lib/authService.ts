import { API_BASE } from "@/config";
import type { AuthUser, LoginResponse, LoginResponseBody } from "@/types/auth";
import { getJwtExpiryMs, parseJWT } from "@/lib/authUtils";
import { STORAGE_KEYS } from "@/lib/storageKeys";

const JWT_KEY = STORAGE_KEYS.JWT;
const REFRESH_KEY = STORAGE_KEYS.REFRESH;
const AUTH_USER_KEY = STORAGE_KEYS.AUTH_USER;

export const AUTH_STATE_CHANGED_EVENT = "hms:auth-changed";

function emitAuthChanged(): void {
  if (typeof window === "undefined") return;
  try {
    window.dispatchEvent(new Event(AUTH_STATE_CHANGED_EVENT));
  } catch {
    /* ignore */
  }
}

function apiRoot(): string {
  const base = API_BASE?.trim() || "";
  return base.replace(/\/+$/, "");
}

function normalizeStatus(code: unknown): number | null {
  if (typeof code === "number" && Number.isFinite(code)) return code;
  if (Array.isArray(code) && typeof code[0] === "number") return code[0];
  return null;
}

function extractErrorsArray(raw: unknown): string[] {
  if (raw == null || typeof raw !== "object") return [];
  let obj = raw as { Errors?: unknown };
  if (Array.isArray(raw) && raw.length > 0 && typeof raw[0] === "object") {
    obj = raw[0] as { Errors?: unknown };
  }
  const errors = obj?.Errors;
  if (!Array.isArray(errors)) return [];
  return errors
    .map((e) => (typeof e === "string" ? e.trim() : ""))
    .filter((e): e is string => Boolean(e));
}

const INVALID_CREDS_RE = /invalid\s+(api\s+)?(authentication\s+credentials|credentials|user.*password|password.*user)/i;

function friendlyAuthMessage(raw: string): string {
  const msg = raw.trim();
  if (!msg) return msg;
  if (INVALID_CREDS_RE.test(msg)) return "Invalid email or password.";
  return msg.replace(/\.+$/, "") + ".";
}

function pickErrorMessage(json: unknown, fallbackHttpStatus: number): string {
  const errs = extractErrorsArray(json);
  if (errs.length > 0) return friendlyAuthMessage(errs[0]);

  const obj =
    Array.isArray(json) && json.length > 0 && typeof json[0] === "object"
      ? (json[0] as Record<string, unknown>)
      : (json as Record<string, unknown> | null);

  const message = typeof obj?.message === "string" ? obj.message.trim() : "";
  if (message) return friendlyAuthMessage(message);

  const statusField = obj?.Status;
  if (Array.isArray(statusField)) {
    const code = typeof statusField[0] === "number" ? statusField[0] : null;
    const text = typeof statusField[1] === "string" ? statusField[1].trim() : "";
    if (code === 401) return "Invalid email or password.";
    if (text) return friendlyAuthMessage(text);
  }

  if (fallbackHttpStatus === 401) return "Invalid email or password.";
  return `Sign in failed (${fallbackHttpStatus}).`;
}

function unwrapEnvelope(raw: unknown): { status: number | null; body: LoginResponseBody | null } {
  if (raw == null) return { status: null, body: null };
  let obj: LoginResponse | LoginResponseBody = raw as LoginResponse;
  if (Array.isArray(raw) && raw.length > 0 && typeof raw[0] === "object") {
    obj = raw[0] as LoginResponse;
  }
  const o = obj as LoginResponse;
  const status = normalizeStatus(o.Status);
  const body =
    (o.Body as LoginResponseBody | undefined) ??
    (typeof o === "object" && o !== null && ("JWTtoken" in o || "jwtToken" in o)
      ? (o as LoginResponseBody)
      : null);
  const flatBody: LoginResponseBody | null =
    body ??
    (typeof o === "object" && o !== null
      ? {
          Id: (o as LoginResponseBody).Id,
          FirstName: (o as LoginResponseBody).FirstName,
          LastName: (o as LoginResponseBody).LastName,
          Email: (o as LoginResponseBody).Email,
          JWTtoken: o.JWTtoken ?? (o as LoginResponseBody).jwtToken,
          refresh_token: o.refresh_token ?? (o as LoginResponseBody).refreshToken,
        }
      : null);
  return { status: status ?? (flatBody ? 200 : null), body: flatBody };
}

export function getJwtToken(): string | null {
  try {
    const v = localStorage.getItem(JWT_KEY);
    return v?.trim() ? v.trim() : null;
  } catch {
    return null;
  }
}

export function getRefreshToken(): string | null {
  try {
    const v = localStorage.getItem(REFRESH_KEY);
    return v?.trim() ? v.trim() : null;
  } catch {
    return null;
  }
}

export function setTokens(jwt: string, refresh: string): void {
  try {
    localStorage.setItem(JWT_KEY, jwt.trim());
    localStorage.setItem(REFRESH_KEY, refresh.trim());
  } catch {
    /* ignore */
  }
  emitAuthChanged();
}

export function clearTokens(): void {
  try {
    localStorage.removeItem(JWT_KEY);
    localStorage.removeItem(REFRESH_KEY);
    localStorage.removeItem(AUTH_USER_KEY);
  } catch {
    /* ignore */
  }
  emitAuthChanged();
}

export function isJwtValid(token: string | null): boolean {
  if (!token) return false;
  const expMs = getJwtExpiryMs(token);
  if (expMs == null) return true;
  return expMs > Date.now() + 5_000;
}

export function hasStoredAuthUser(): boolean {
  try {
    return localStorage.getItem(AUTH_USER_KEY) !== null;
  } catch {
    return false;
  }
}

/** @deprecated Prefer {@link isAuthenticated} from `@/lib/auth` (also checks `hms_session`). */
export function isAuthenticated(): boolean {
  if (isJwtValid(getJwtToken())) return true;
  return hasStoredAuthUser();
}

export function getCurrentUserFromJwt(): AuthUser | null {
  const token = getJwtToken();
  if (!token || !isJwtValid(token)) return null;
  const p = parseJWT(token);
  if (!p) return null;
  const uid = p.uid ?? p.sub ?? p.userId;
  const fname = p.fname ?? p.given_name ?? p.firstName;
  const email = p.email;
  if (typeof email !== "string" || !email) return null;
  return {
    id: typeof uid === "string" || typeof uid === "number" ? String(uid) : email,
    firstName: typeof fname === "string" ? fname : "",
    lastName: typeof p.lname === "string" ? p.lname : typeof p.family_name === "string" ? p.family_name : "",
    email,
  };
}

export function getCurrentUser(): AuthUser | null {
  const jwtUser = getCurrentUserFromJwt();
  if (jwtUser) return jwtUser;
  try {
    const stored = localStorage.getItem(AUTH_USER_KEY);
    if (stored) return JSON.parse(stored) as AuthUser;
  } catch {
    // ignore
  }
  return null;
}

const DEFAULT_PLATFORM_FORM_F = import.meta.env.VITE_PLATFORM_FORM_TOKEN || "";

function parsePlatformFormFields(html: string): { fVal: string; csrfVal: string } {
  const fMatch = html.match(/name="__f"\s+value=(['"])(.*?)\1/);
  const csrfMatch = html.match(/name="_CSRF"\s+value=(['"])(.*?)\1/);
  let fVal = DEFAULT_PLATFORM_FORM_F;
  let csrfVal = "";
  if (fMatch) {
    fVal = fMatch[2].replace(/&quot;/g, '"');
  }
  if (csrfMatch) {
    csrfVal = csrfMatch[2];
  }
  return { fVal, csrfVal };
}

function parseTenantIdFromHtml(html: string): string {
  const tidMatch = html.match(/name="_fm\[tid\]"[^>]*value=(['"])(.*?)\1/i);
  if (tidMatch?.[2]) return tidMatch[2].trim();
  const scriptMatch = html.match(/\$app\.tid\s*=\s*(\d+)/);
  if (scriptMatch?.[1]) return scriptMatch[1].trim();
  return "";
}

const CHANGE_PASSWORD_PATH = "/user/myprofile/password.change";

const PLATFORM_AJAX_HEADERS: HeadersInit = {
  Accept: "application/json, text/javascript, */*; q=0.01",
  "X-Requested-With": "XMLHttpRequest",
};

type PlatformAjaxResponse = {
  Result?: boolean;
  Body?: string;
  Actions?: {
    messages?: PlatformAjaxMessages | unknown[];
  };
};

type PlatformAjaxMessages = {
  Error?: string;
  Success?: string;
  error?: string[];
  success?: string[];
};

function firstMessage(value: string | string[] | undefined): string | undefined {
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed || undefined;
  }
  if (Array.isArray(value) && value.length > 0) {
    const first = value.find((item) => typeof item === "string" && item.trim());
    return first?.trim();
  }
  return undefined;
}

function parseAjaxMessages(payload: PlatformAjaxResponse | string): {
  error?: string;
  success?: string;
} {
  if (typeof payload === "string") {
    const liMatch = payload.match(
      /<li[^>]*class="[^"]*error[^"]*messages[^"]*"[^>]*>\s*([^<]+?)\s*<\/li>/i,
    );
    const msg = liMatch?.[1]?.trim();
    return msg ? { error: msg.replace(/^Error,\s*/i, "").trim() || msg } : {};
  }

  const messages = payload.Actions?.messages;
  if (!messages || typeof messages !== "object" || Array.isArray(messages)) {
    return {};
  }

  const typed = messages as PlatformAjaxMessages;
  const error = firstMessage(typed.error) ?? firstMessage(typed.Error);
  const success = firstMessage(typed.success) ?? firstMessage(typed.Success);
  return { error, success };
}

function parsePlatformAjaxJson(text: string): PlatformAjaxResponse | null {
  try {
    return JSON.parse(text) as PlatformAjaxResponse;
  } catch {
    return null;
  }
}

async function fetchChangePasswordFormHtml(url: string): Promise<string> {
  const getRes = await fetch(url, {
    method: "GET",
    credentials: "include",
    headers: PLATFORM_AJAX_HEADERS,
  });
  const text = await getRes.text();
  if (!getRes.ok) {
    throw new Error("Could not load change password form.");
  }

  const json = parsePlatformAjaxJson(text);
  if (typeof json?.Body === "string" && json.Body.trim()) {
    return json.Body;
  }
  return text;
}

export type ChangePasswordInput = {
  oldPassword: string;
  newPassword: string;
  confirmPassword: string;
};

/** Submits change-password at `{@link API_BASE}/user/myprofile/password.change`. */
export async function changePassword(input: ChangePasswordInput): Promise<string> {
  const root = apiRoot();
  if (!root) {
    throw new Error("API base URL is not configured (set VITE_API_BASE or workflow host).");
  }

  const url = `${root}${CHANGE_PASSWORD_PATH}`;
  const bodyHtml = await fetchChangePasswordFormHtml(url);
  const { fVal, csrfVal } = parsePlatformFormFields(bodyHtml);

  const formData = new FormData();
  formData.append("__f", fVal);
  if (csrfVal) {
    formData.append("_CSRF", csrfVal);
  }
  formData.append("_fm[oldpassword]", input.oldPassword);
  formData.append("_fm[newpassword]", input.newPassword);
  formData.append("_fm[confirmpassword]", input.confirmPassword);
  formData.append("_fm[__s]", "Change Password");

  const response = await fetch(url, {
    method: "POST",
    body: formData,
    credentials: "include",
    redirect: "follow",
    headers: PLATFORM_AJAX_HEADERS,
  });
  const text = await response.text();
  const json = parsePlatformAjaxJson(text);
  const { error, success } = parseAjaxMessages(json ?? text);

  if (error) {
    throw new Error(error);
  }
  if (success) {
    return success;
  }
  if (json?.Result === false) {
    throw new Error("Could not change password.");
  }
  if (!response.ok) {
    throw new Error("Could not change password.");
  }

  return "Password changed successfully.";
}

function parseForgotPasswordError(html: string): string | null {
  if (/email\s*id\s*not\s*exists/i.test(html)) {
    return "Email Id not exists.";
  }
  const liMatch = html.match(
    /<li[^>]*class="[^"]*error[^"]*messages[^"]*"[^>]*>\s*([^<]+?)\s*<\/li>/i,
  );
  const msg = liMatch?.[1]?.trim();
  return msg ? msg.replace(/^Error,\s*/i, "").trim() || msg : null;
}

/** Submits forgot-password form at `{@link API_BASE}/user.forgotpassword`. */
export async function requestPasswordReset(email: string): Promise<void> {
  const root = apiRoot();
  if (!root) {
    throw new Error("API base URL is not configured (set VITE_API_BASE or workflow host).");
  }

  const url = `${root}/user.forgotpassword`;
  const getRes = await fetch(url, { method: "GET", credentials: "include" });
  const getHtml = await getRes.text();
  const { fVal, csrfVal } = parsePlatformFormFields(getHtml);
  const tid = parseTenantIdFromHtml(getHtml);

  const formData = new FormData();
  formData.append("__f", fVal);
  if (csrfVal) {
    formData.append("_CSRF", csrfVal);
  }
  formData.append("_fm[email]", email.trim());
  if (tid) {
    formData.append("_fm[tid]", tid);
  }
  formData.append("_fm[__s]", "Submit");

  const response = await fetch(url, {
    method: "POST",
    body: formData,
    credentials: "include",
  });
  const text = await response.text();
  const error = parseForgotPasswordError(text);
  if (error) {
    throw new Error(error);
  }
}

/** Ends the platform session at `{@link API_BASE}/user.signout` (Platform sign-out form). */
export async function signOut(): Promise<void> {
  const root = apiRoot();
  if (!root) return;

  const url = `${root}/user.signout`;
  try {
    const getRes = await fetch(url, { method: "GET", credentials: "include" });
    const getHtml = await getRes.text();
    const { fVal, csrfVal } = parsePlatformFormFields(getHtml);

    const formData = new FormData();
    formData.append("__f", fVal);
    if (csrfVal) {
      formData.append("_CSRF", csrfVal);
    }
    formData.append("_fm[__s]", "Sign Out");

    await fetch(url, {
      method: "POST",
      body: formData,
      credentials: "include",
    });
  } catch {
    /* non-fatal — local session is still cleared by logout() */
  }
}

export async function login(email: string, password: string): Promise<AuthUser> {
  const root = apiRoot();
  if (!root) {
    throw new Error("API base URL is not configured (set VITE_API_BASE or workflow host).");
  }

  const url = `${root}/user.signin`;

  // 1. Fetch the login page to extract CSRF and form metadata
  const getRes = await fetch(url, { method: "GET" });
  const getHtml = await getRes.text();
  const { fVal, csrfVal } = parsePlatformFormFields(getHtml);

  const formData = new FormData();
  formData.append("__f", fVal);
  if (csrfVal) {
    formData.append("_CSRF", csrfVal);
  }
  formData.append("_fm[email]", email);
  formData.append("_fm[pass]", password);
  formData.append("_fm[__s]", "Sign In");

  const response = await fetch(url, {
    method: "POST",
    body: formData,
    credentials: "include",
  });

  const text = await response.text();

  // If wrong, response contains the HTML with error message
  if (text.includes("Invalid Email or Password") || text.includes("error messages")) {
    throw new Error("Invalid email or password.");
  }

  const user: AuthUser = {
    id: email,
    email: email,
    firstName: email.split("@")[0],
    lastName: "",
  };

  let jwtTokenReceived = "";
  let refreshTokenReceived = "";

  // 2. Perform the hit to sys/api.v1 with op: user.jwt.externalauth
  try {
    const authApiUrl = `${root}/sys/api.v1`;
    const authApiData = new FormData();
    authApiData.append("op", "user.jwt.externalauth");

    const authApiResponse = await fetch(authApiUrl, {
      method: "POST",
      headers: {
        Authorization: `Basic ${btoa(`${email}:${password}`)}`,
      },
      body: authApiData,
      credentials: "include",
    });

    if (authApiResponse.ok) {
      const authApiText = await authApiResponse.text();
      try {
        const json = JSON.parse(authApiText);
        const body = json?.Body;
        if (body) {
          jwtTokenReceived = body.JWTtoken || "";
          refreshTokenReceived = body.refresh_token || "";
          if (body.TenantId) {
            localStorage.setItem("tenantId", String(body.TenantId));
          }
          if (body.ExternalSocketServer) {
            localStorage.setItem("externalSocketServer", body.ExternalSocketServer);
          }
          if (body.JWTtoken) {
            localStorage.setItem("externalToken", body.JWTtoken);
          }
          if (body.FirstName) {
            user.firstName = body.FirstName;
          }
          if (body.LastName) {
            user.lastName = body.LastName;
          }
          if (body.Id) {
            user.id = String(body.Id);
          }
        }
      } catch (e) {
        console.error("Failed to parse user.jwt.externalauth response:", e);
      }
    } else {
      console.warn("user.jwt.externalauth response status:", authApiResponse.status);
    }
  } catch (authApiErr) {
    console.error("Failed to hit user.jwt.externalauth:", authApiErr);
  }

  // On success, the response is empty (or we're successfully redirected).
  try {
    localStorage.setItem(AUTH_USER_KEY, JSON.stringify(user));
  } catch {
    /* ignore */
  }

  try {
    if (jwtTokenReceived) {
      setTokens(jwtTokenReceived, refreshTokenReceived);
    } else {
      localStorage.removeItem(JWT_KEY);
      localStorage.removeItem(REFRESH_KEY);
    }
  } catch {
    /* ignore */
  }

  emitAuthChanged();
  return user;
}

export async function refreshAccessToken(): Promise<boolean> {
  const jwt = getJwtToken();
  const refresh = getRefreshToken();
  if (!jwt || !refresh) return false;

  const root = apiRoot();
  if (!root) return false;

  const url = `${root}/sys/api.v1`;
  const formData = new FormData();
  formData.append("op", "user.jwt.regentoken");
  formData.append("args[refresh_token]", refresh);

  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${jwt}`,
      },
      body: formData,
    });
    const text = await response.text();
    let json: unknown;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      return false;
    }
    const { status, body } = unwrapEnvelope(json);
    if (status !== 200 && status !== null) return false;
    const newJwt = (body?.JWTtoken ?? body?.jwtToken ?? "").trim();
    if (!newJwt) return false;
    setTokens(newJwt, refresh);
    return true;
  } catch {
    return false;
  }
}

/**
 * Authenticate a raw JWT token against the platform via `user.ssoauth`.
 *
 * Posts to `{API_BASE}/user.ssoauth` with the JWT in the `jwttoken` header.
 * If the platform accepts it (HTTP 2xx), the server sets session cookies and
 * the user is considered authenticated. We then follow up with
 * `user.jwt.externalauth` to obtain a proper JWT + refresh-token pair and
 * user details — mirroring the normal email/password login flow.
 *
 * Returns the {@link AuthUser} on success, or `null` if the token is rejected.
 */
async function authenticateWithSsoAuth(jwtToken: string, originalRefreshToken?: string): Promise<AuthUser | null> {
  const root = apiRoot();
  if (!root) return null;

  // ── Step 1: POST to user.ssoauth with the JWT ──────────────────────
  try {
    const ssoUrl = `${root}/user.ssoauth`;

    // First GET to fetch CSRF / form metadata (same pattern as user.signin)
    const getRes = await fetch(ssoUrl, { method: "GET", credentials: "include" });
    const getHtml = await getRes.text();
    const { fVal, csrfVal } = parsePlatformFormFields(getHtml);

    const formData = new FormData();
    formData.append("__f", fVal);
    if (csrfVal) {
      formData.append("_CSRF", csrfVal);
    }

    const response = await fetch(ssoUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${jwtToken}`,
      },
      body: formData,
      credentials: "include",
    });

    if (!response.ok) {
      console.warn("user.ssoauth response status:", response.status);
      return null;
    }

    const text = await response.text();
    // Check if the response indicates an authentication error
    if (text.includes("Invalid") || text.includes("error messages") || text.includes("Unauthorized")) {
      console.warn("user.ssoauth authentication failed:", text.slice(0, 200));
      return null;
    }

    console.log("user.ssoauth succeeded");
  } catch (err) {
    console.error("Failed to authenticate via user.ssoauth:", err);
    return null;
  }

  // ── Step 2: Hit user.jwt.externalauth to get JWT + refresh tokens ───
  // Decode the URL JWT to extract user info for the initial AuthUser
  const payload = parseJWT(jwtToken);
  const email = typeof payload?.email === "string" ? payload.email : "";
  const user: AuthUser = {
    id: typeof payload?.uid === "string" || typeof payload?.uid === "number"
      ? String(payload.uid) : email,
    email,
    firstName: typeof payload?.fname === "string" ? payload.fname : email.split("@")[0] || "",
    lastName: typeof payload?.lname === "string" ? payload.lname : "",
  };

  let jwtTokenReceived = "";
  let refreshTokenReceived = "";

  try {
    const authApiUrl = `${root}/sys/api.v1`;
    const authApiData = new FormData();
    authApiData.append("op", "user.jwt.externalauth");

    const authApiResponse = await fetch(authApiUrl, {
      method: "POST",
      body: authApiData,
      credentials: "include",
    });

    if (authApiResponse.ok) {
      const authApiText = await authApiResponse.text();
      try {
        const json = JSON.parse(authApiText);
        const body = json?.Body;
        if (body) {
          jwtTokenReceived = body.JWTtoken || "";
          refreshTokenReceived = body.refresh_token || "";
          if (body.TenantId) {
            localStorage.setItem("tenantId", String(body.TenantId));
          }
          if (body.ExternalSocketServer) {
            localStorage.setItem("externalSocketServer", body.ExternalSocketServer);
          }
          if (body.JWTtoken) {
            localStorage.setItem("externalToken", body.JWTtoken);
          }
          if (body.FirstName) user.firstName = body.FirstName;
          if (body.LastName) user.lastName = body.LastName;
          if (body.Id) user.id = String(body.Id);
        }
      } catch (e) {
        console.error("Failed to parse user.jwt.externalauth response:", e);
      }
    } else {
      console.warn("user.jwt.externalauth response status:", authApiResponse.status);
    }
  } catch (authApiErr) {
    console.error("Failed to hit user.jwt.externalauth:", authApiErr);
  }

  // Store user info + tokens
  try {
    localStorage.setItem(AUTH_USER_KEY, JSON.stringify(user));
  } catch { /* ignore */ }

  try {
    if (jwtTokenReceived) {
      setTokens(jwtTokenReceived, refreshTokenReceived || originalRefreshToken || "");
    } else {
      // Fall back to the original URL JWT if externalauth didn't return tokens
      setTokens(jwtToken, originalRefreshToken || "");
    }
  } catch { /* ignore */ }

  emitAuthChanged();
  return user;
}

/**
 * Authenticate using a token received via URL from another application.
 *
 * Supports two formats:
 * 1. **Raw JWT** — the token itself is a valid JWT (`header.payload.signature`).
 *    Authenticates via `user.ssoauth` POST (with the JWT in the header),
 *    then obtains proper tokens via `user.jwt.externalauth`.
 * 2. **Base64-wrapped JSON** — `btoa(JSON.stringify({ jwtToken, refresh_token }))`.
 *    Both tokens are extracted, authenticated via `user.ssoauth` POST, and stored.
 *
 * Returns the decoded {@link AuthUser} on success, or `null` if the token is
 * invalid / expired.
 */
export async function loginWithUrlToken(urlToken: string): Promise<AuthUser | null> {
  // Clean up: trim whitespace and any trailing slashes the URL may have added
  const token = urlToken.trim().replace(/\/+$/, "");
  if (!token) return null;

  // ── Case 1: Raw JWT (three dot-separated base64url segments) ────────
  const dotParts = token.split(".");
  if (dotParts.length === 3 && dotParts.every((p) => p.length > 0)) {
    // For raw JWT, strip trailing '=' padding from the signature part
    const cleanToken = token.replace(/=+$/, "");
    if (!isJwtValid(cleanToken)) return null;
    // Authenticate with the platform via user.ssoauth
    const user = await authenticateWithSsoAuth(cleanToken);
    if (user) return user;
    // Fallback: store the token directly if ssoauth fails
    setTokens(cleanToken, "");
    return getCurrentUser();
  }

  // ── Case 2: Base64-wrapped JSON { jwtToken / JWTtoken, refresh_token } ─
  try {
    // Ensure base64 string has correct padding for atob() in all browsers
    const b64 = token.replace(/-/g, "+").replace(/_/g, "/");
    const padLen = (4 - (b64.length % 4)) % 4;
    const paddedToken = b64 + "=".repeat(padLen);

    const json = atob(paddedToken);
    const data = JSON.parse(json) as {
      jwtToken?: string;
      JWTtoken?: string;
      refresh_token?: string;
      refreshToken?: string;
    };

    const jwt = (data.JWTtoken ?? data.jwtToken ?? "").trim();
    const refresh = (data.refresh_token ?? data.refreshToken ?? "").trim();

    if (!jwt) return null;
    if (!isJwtValid(jwt)) return null;

    // Authenticate with the platform via user.ssoauth
    const user = await authenticateWithSsoAuth(jwt, refresh);
    if (user) return user;

    // Fallback: store the tokens directly if ssoauth fails
    setTokens(jwt, refresh);
    return getCurrentUser();
  } catch (err) {
    console.error("Failed to parse base64 url token:", err);
    return null;
  }
}

/**
 * Generate a base64-encoded login token from the current session.
 * Another app can pass this token to {@link loginWithUrlToken} to create
 * a seamless cross-app login experience.
 */
export function generateLoginToken(): string | null {
  const jwt = getJwtToken();
  const refresh = getRefreshToken();
  if (!jwt || !refresh) return null;
  if (!isJwtValid(jwt)) return null;

  try {
    return btoa(JSON.stringify({ jwtToken: jwt, refresh_token: refresh }));
  } catch {
    return null;
  }
}
