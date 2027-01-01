import { API_BASE } from "@/config";

const DEFAULT_FORM_F = import.meta.env.VITE_IMPERSONATION_FORM_TOKEN || "";

export type PlatformActionResponse = {
  Result?: boolean;
  Body?: string;
  Actions?: { messages?: unknown[] };
};

function apiRoot(): string {
  const base = API_BASE?.trim() || "";
  return base.replace(/\/+$/, "");
}

function parsePlatformFormFields(html: string): { fVal: string; csrfVal: string } {
  const fMatch = html.match(/name="__f"\s+value=(['"])(.*?)\1/);
  const csrfMatch = html.match(/name="_CSRF"\s+value=(['"])(.*?)\1/);
  let fVal = DEFAULT_FORM_F;
  let csrfVal = "";
  if (fMatch) {
    fVal = fMatch[2].replace(/&quot;/g, '"');
  }
  if (csrfMatch) {
    csrfVal = csrfMatch[2];
  }
  return { fVal, csrfVal };
}

function extractFormFieldsFromResponse(text: string): { fVal: string; csrfVal: string } {
  const trimmed = text.trim();
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    try {
      const json = JSON.parse(trimmed) as PlatformActionResponse;
      if (typeof json.Body === "string" && json.Body.trim()) {
        return parsePlatformFormFields(json.Body);
      }
    } catch {
      /* fall through */
    }
  }
  return parsePlatformFormFields(text);
}

/** Platform surfaces validation/errors via `$app.setMessage("…", "warn"|"error")` in HTML. */
function parseAppSetMessage(html: string): string | null {
  const match = html.match(
    /\$app\.setMessage\s*\(\s*(['"])(.*?)\1\s*,\s*['"](?:warn|error)['"]\s*\)/i,
  );
  const msg = match?.[2]?.trim();
  return msg || null;
}

function parseErrorFromHtml(html: string): string | null {
  const setMessage = parseAppSetMessage(html);
  if (setMessage) return setMessage;

  const liMatch = html.match(
    /<li[^>]*class="[^"]*error[^"]*messages[^"]*"[^>]*>\s*([^<]+?)\s*<\/li>/i,
  );
  const msg = liMatch?.[1]?.trim();
  if (msg) return msg.replace(/^Error,\s*/i, "").trim() || msg;

  if (/no\s+such\s+user/i.test(html)) return "No such user found.";
  return null;
}

function isFullHtmlDocument(text: string): boolean {
  return /<!DOCTYPE\s+HTML/i.test(text) || /<html[\s>]/i.test(text);
}

function htmlStillShowsImpersonateModal(text: string): boolean {
  return (
    /impersonation\.impersonate/i.test(text) &&
    /_fm\[email\]/i.test(text) &&
    /Enter the user's email address/i.test(text) &&
    /modal-3/i.test(text)
  );
}

function parsePlatformActionResponse(text: string, fallbackError: string): { ok: boolean; error?: string } {
  const trimmed = text.trim();
  if (!trimmed) {
    return { ok: false, error: fallbackError };
  }

  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    try {
      const json = JSON.parse(trimmed) as PlatformActionResponse;
      if (json.Result === true) {
        return { ok: true };
      }
      if (json.Result === false) {
        const bodyError = typeof json.Body === "string" ? parseErrorFromHtml(json.Body) : null;
        return { ok: false, error: bodyError ?? fallbackError };
      }
      const bodyError = typeof json.Body === "string" ? parseErrorFromHtml(json.Body) : null;
      if (bodyError) {
        return { ok: false, error: bodyError };
      }
      const messages = json.Actions?.messages;
      if (Array.isArray(messages) && messages.length > 0) {
        const first = messages[0];
        if (typeof first === "string" && first.trim()) {
          return { ok: false, error: first.trim() };
        }
      }
      return { ok: false, error: fallbackError };
    } catch {
      /* fall through to HTML parsing */
    }
  }

  const htmlError = parseErrorFromHtml(trimmed);
  if (htmlError) {
    return { ok: false, error: htmlError };
  }

  // Successful impersonate/unimpersonate often returns the full Platform shell (HTML), not JSON.
  if (isFullHtmlDocument(trimmed)) {
    if (htmlStillShowsImpersonateModal(trimmed)) {
      return { ok: false, error: fallbackError };
    }
    return { ok: true };
  }

  // Small modal fragment without errors — treat as success (e.g. AJAX partial).
  if (!htmlStillShowsImpersonateModal(trimmed)) {
    return { ok: true };
  }

  return { ok: false, error: fallbackError };
}

const PLATFORM_AJAX_HEADERS: HeadersInit = {
  "X-Requested-With": "XMLHttpRequest",
};

async function fetchImpersonationForm(url: string): Promise<{ fVal: string; csrfVal: string }> {
  const response = await fetch(url, {
    method: "GET",
    credentials: "include",
    headers: PLATFORM_AJAX_HEADERS,
  });
  const text = await response.text();
  return extractFormFieldsFromResponse(text);
}

async function postImpersonationForm(
  url: string,
  fields: { fVal: string; csrfVal: string; email?: string; submitLabel: string },
): Promise<{ ok: boolean; error?: string }> {
  const formData = new FormData();
  formData.append("__f", fields.fVal);
  if (fields.csrfVal) {
    formData.append("_CSRF", fields.csrfVal);
  }
  if (fields.email) {
    formData.append("_fm[email]", fields.email.trim());
  }
  formData.append("_fm[__s]", fields.submitLabel);

  const response = await fetch(url, {
    method: "POST",
    body: formData,
    credentials: "include",
    headers: PLATFORM_AJAX_HEADERS,
  });
  const text = await response.text();
  return parsePlatformActionResponse(text, "Request failed. Please try again.");
}

/** Platform impersonation — {@link API_BASE}/user/impersonation.impersonate */
export async function impersonateUser(email: string): Promise<{ ok: boolean; error?: string }> {
  const root = apiRoot();
  if (!root) {
    return { ok: false, error: "API base URL is not configured." };
  }

  const url = `${root}/user/impersonation.impersonate`;
  const { fVal, csrfVal } = await fetchImpersonationForm(url);
  return postImpersonationForm(url, {
    fVal,
    csrfVal,
    email,
    submitLabel: "Submit",
  });
}

/** Platform end impersonation — {@link API_BASE}/user/impersonation.unimpersonate */
export async function unimpersonateUser(): Promise<{ ok: boolean; error?: string }> {
  const root = apiRoot();
  if (!root) {
    return { ok: false, error: "API base URL is not configured." };
  }

  const url = `${root}/user/impersonation.unimpersonate`;
  const { fVal, csrfVal } = await fetchImpersonationForm(url);
  return postImpersonationForm(url, {
    fVal,
    csrfVal,
    submitLabel: "Submit",
  });
}
