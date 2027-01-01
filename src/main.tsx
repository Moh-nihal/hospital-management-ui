import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import { normalizeHashRouterUrl } from "./normalizeHashUrl.ts";
import { extractTokenFromUrl, clearTokenFromUrl } from "./lib/authUtils.ts";
import { clearSession, createSession } from "./lib/auth.ts";
import * as authService from "./lib/authService.ts";
import {
  completeGoogleOAuthSession,
  GOOGLE_OAUTH_RELOAD_KEY,
  hydrateAuthFromPlatform,
} from "./lib/socialAuth.ts";
import { STORAGE_KEYS } from "./lib/storageKeys.ts";
import "./index.css";

const SESSION_COOKIE_NAME = "hms_browser_session";
if (typeof document !== "undefined") {
  if (!document.cookie.includes(`${SESSION_COOKIE_NAME}=1`)) {
    // New browser session: clear hms's own localStorage auth data only.
    localStorage.removeItem(STORAGE_KEYS.JWT);
    localStorage.removeItem(STORAGE_KEYS.REFRESH);
    localStorage.removeItem(STORAGE_KEYS.AUTH_USER);
    localStorage.removeItem(STORAGE_KEYS.SESSION);
    localStorage.removeItem(STORAGE_KEYS.USER_ID);
    localStorage.removeItem(STORAGE_KEYS.USER_EMAIL);
    localStorage.removeItem("hms_impersonate_email");
    localStorage.removeItem("hms_impersonate_source_role");
    
    // Set the session cookie (expires when browser is closed)
    document.cookie = `${SESSION_COOKIE_NAME}=1; path=/`;
  }
}

/** Refresh an expired access token if possible; otherwise clear stale session + tokens so the SPA does not treat the user as signed in without a usable JWT. */
async function prepareAuthForApp(): Promise<void> {
  try {
    if (sessionStorage.getItem(GOOGLE_OAUTH_RELOAD_KEY) === "1") {
      sessionStorage.removeItem(GOOGLE_OAUTH_RELOAD_KEY);
      const user = await completeGoogleOAuthSession();
      if (user) {
        const fullName =
          [user.firstName, user.lastName].filter(Boolean).join(" ").trim() || user.email;
        createSession({
          username: user.email,
          email: user.email,
          fullName,
          id: user.id,
        });
        try {
          localStorage.setItem(STORAGE_KEYS.USER_ID, user.id || "");
          localStorage.setItem(STORAGE_KEYS.USER_EMAIL, user.email || "");
        } catch {
          /* ignore */
        }
        return;
      }
    }
  } catch {
    /* ignore */
  }

  const jwt = authService.getJwtToken();
  if (jwt && !authService.isJwtValid(jwt)) {
    const refresh = authService.getRefreshToken();
    if (refresh) await authService.refreshAccessToken();
  }

  if (authService.isJwtValid(authService.getJwtToken())) return;

  if (authService.hasStoredAuthUser()) {
    const user = await hydrateAuthFromPlatform();
    if (!user) clearSession();
    return;
  }

  clearSession();
}

// ── URL-token SSO ──────────────────────────────────────────────────────
// If the URL contains a `token` query-parameter (e.g. ?token=BASE64 or
// #/?token=BASE64), decode it and authenticate via `user.ssoauth` POST
// *before* React mounts. This ensures ProtectedRoute sees the user as
// authenticated on the very first render.
const urlToken = extractTokenFromUrl();

async function bootWithUrlToken(): Promise<boolean> {
  if (!urlToken) return false;
  const user = await authService.loginWithUrlToken(urlToken);
  if (user) {
    const fullName =
      [user.firstName, user.lastName].filter(Boolean).join(" ").trim() ||
      user.email;
    createSession({
      username: user.email,
      email: user.email,
      fullName,
      id: user.id,
    });
    try {
      localStorage.setItem(STORAGE_KEYS.USER_ID, user.id || "");
      localStorage.setItem(STORAGE_KEYS.USER_EMAIL, user.email || "");
    } catch {
      /* ignore */
    }
    return true;
  }
  return false;
}

normalizeHashRouterUrl();

// Demo mode: answer every backend call in the browser with synthetic data.
const demoReady =
  import.meta.env.VITE_DEMO_MODE === "true"
    ? import("./demo/installDemoBackend.ts").then((m) => m.installDemoBackend())
    : Promise.resolve();

// Boot: try URL-token SSO first, then fall back to normal auth preparation.
// Always strip the token from the URL – even if it was invalid/expired.
const boot = demoReady.then(bootWithUrlToken).then((succeeded) => {
  if (urlToken) clearTokenFromUrl();
  if (succeeded) return;
  return prepareAuthForApp();
});

void boot.then(() => {
  createRoot(document.getElementById("root")!).render(<App />);
});

