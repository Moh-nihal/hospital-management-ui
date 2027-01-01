/** Base64url-decode JWT payload segment; returns null if invalid. */
export function parseJWT(token: string): Record<string, unknown> | null {
  try {
    const parts = token.split(".");
    if (parts.length < 2) return null;
    const payload = parts[1];
    const padded = payload.replace(/-/g, "+").replace(/_/g, "/");
    const padLen = (4 - (padded.length % 4)) % 4;
    const b64 = padded + "=".repeat(padLen);
    const json = atob(b64);
    const parsed = JSON.parse(json) as unknown;
    return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

export function getJwtExpiryMs(token: string): number | null {
  const p = parseJWT(token);
  if (!p || typeof p.exp !== "number") return null;
  return p.exp * 1000;
}

/**
 * Extract a base64-encoded login token from the current URL.
 * Checks both the regular query string (`?token=xxx`) and the hash query
 * string (`#/path?token=xxx`) since the app uses HashRouter.
 */
export function extractTokenFromUrl(): string | null {
  try {
    // Check regular query string: ?token=xxx
    const params = new URLSearchParams(window.location.search);
    const token = params.get("token");
    if (token) return token;

    // Check hash query string: #/path?token=xxx
    const hash = window.location.hash;
    const qIndex = hash.indexOf("?");
    if (qIndex !== -1) {
      const hashParams = new URLSearchParams(hash.substring(qIndex));
      const hashToken = hashParams.get("token");
      if (hashToken) return hashToken;
    }

    return null;
  } catch {
    return null;
  }
}

/** Remove the `token` query parameter from the URL without reloading. */
export function clearTokenFromUrl(): void {
  try {
    const url = new URL(window.location.href);

    // Remove from regular query string
    url.searchParams.delete("token");

    // Remove from hash query string
    const hash = url.hash;
    const qIndex = hash.indexOf("?");
    if (qIndex !== -1) {
      const hashPath = hash.substring(0, qIndex);
      const hashParams = new URLSearchParams(hash.substring(qIndex));
      hashParams.delete("token");
      const remaining = hashParams.toString();
      url.hash = remaining ? `${hashPath}?${remaining}` : hashPath;
    }

    window.history.replaceState({}, document.title, url.toString());
  } catch {
    /* ignore */
  }
}
