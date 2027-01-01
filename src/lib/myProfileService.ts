import { API_BASE } from "@/config";

const MY_PROFILE_VIEW_PATH = "/user/myprofile.view";
const CONNECTED_DEVICE_REVOKE_PATH = "/user/myprofile.connecteddevices";

const PLATFORM_AJAX_HEADERS: HeadersInit = {
  Accept: "application/json, text/javascript, */*; q=0.01",
  "X-Requested-With": "XMLHttpRequest",
};

type PlatformAjaxResponse = {
  Result?: boolean;
  Body?: string;
  Actions?: {
    messages?: { error?: string[]; success?: string[] } | unknown[];
  };
};

export type MyProfileDevice = {
  index: number;
  name: string;
  lastUsed: string;
  sid: string;
};

export type MyProfile = {
  name: string;
  email: string;
  createdOn: string;
  googleSyncUrl: string | null;
  devices: MyProfileDevice[];
  deviceCount: number;
};

function apiRoot(): string {
  return (API_BASE?.trim() || "").replace(/\/+$/, "");
}

function parsePlatformAjaxJson(text: string): PlatformAjaxResponse | null {
  try {
    return JSON.parse(text) as PlatformAjaxResponse;
  } catch {
    return null;
  }
}

function firstAjaxMessage(messages: PlatformAjaxResponse["Actions"]): string | undefined {
  const raw = messages?.messages;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const err = (raw as { error?: string[] }).error;
  if (Array.isArray(err) && err[0]?.trim()) return err[0].trim();
  const ok = (raw as { success?: string[] }).success;
  if (Array.isArray(ok) && ok[0]?.trim()) return ok[0].trim();
  return undefined;
}

function textContent(el: Element | null | undefined): string {
  return el?.textContent?.replace(/\s+/g, " ").trim() ?? "";
}

function parseMyProfileHtml(html: string): MyProfile {
  const doc = new DOMParser().parseFromString(html, "text/html");

  const name = textContent(doc.querySelector(".appUsername"));
  const profileItems = doc.querySelectorAll(".profileContent > li");

  let email = "";
  let createdOn = "";
  for (const li of profileItems) {
    const label = textContent(li.querySelector("label"));
    const value = textContent(li.querySelector(".controls"));
    if (/email/i.test(label)) email = value;
    if (/created\s*on/i.test(label)) createdOn = value;
  }

  const googleAnchor = doc.querySelector("a.googletest");
  let googleSyncUrl: string | null = null;
  const googleOnClick = googleAnchor?.getAttribute("onclick") ?? googleAnchor?.getAttribute("onClick") ?? "";
  const googleUrlMatch = googleOnClick.match(/window\.open\(\s*['"]([^'"]+)['"]/i);
  if (googleUrlMatch?.[1]) {
    googleSyncUrl = googleUrlMatch[1].replace(/\\\//g, "/");
  }

  const devices: MyProfileDevice[] = [];
  const rows = doc.querySelectorAll(".deviceListTable table tbody tr");
  for (const row of rows) {
    const cells = row.querySelectorAll("td");
    if (cells.length < 2) continue;
    const indexText = textContent(cells[0]);
    const index = Number.parseInt(indexText, 10);
    const nameEl = cells[1].querySelector("div[style*='font-weight']");
    const lastUsedEl = cells[1].querySelector(".fontNormalLight, .text-muted");
    const revokeBtn = row.querySelector(".btn-revoke");
    const sid = revokeBtn?.getAttribute("data-sid")?.trim() ?? "";
    const deviceName =
      textContent(nameEl) || revokeBtn?.getAttribute("data-text")?.trim().replace(/\s+/g, " ") || "";
    const lastUsedRaw = textContent(lastUsedEl);
    const lastUsed = lastUsedRaw.replace(/^Last used on\s*:\s*/i, "").trim();

    if (!indexText && !deviceName && !lastUsed) continue;
    if (/no external devices found/i.test(textContent(row))) continue;

    devices.push({
      index: Number.isFinite(index) ? index : devices.length + 1,
      name: deviceName || "( )",
      lastUsed,
      sid,
    });
  }

  const deviceHeader = doc.querySelector(".deviceListTable table thead th");
  const headerText = textContent(deviceHeader);
  const countMatch = headerText.match(/Devices\s+(\d+)/i);
  const deviceCount = countMatch ? Number.parseInt(countMatch[1], 10) : devices.length;

  return {
    name,
    email,
    createdOn,
    googleSyncUrl,
    devices,
    deviceCount: Number.isFinite(deviceCount) ? deviceCount : devices.length,
  };
}

/** Loads my profile from `{@link API_BASE}/user/myprofile.view`. */
export async function fetchMyProfile(): Promise<MyProfile> {
  const root = apiRoot();
  if (!root) {
    throw new Error("API base URL is not configured (set VITE_API_BASE or workflow host).");
  }

  const response = await fetch(`${root}${MY_PROFILE_VIEW_PATH}`, {
    method: "GET",
    credentials: "include",
    headers: PLATFORM_AJAX_HEADERS,
  });
  const text = await response.text();
  const json = parsePlatformAjaxJson(text);
  const ajaxError = json ? firstAjaxMessage(json.Actions) : undefined;

  if (!response.ok) {
    throw new Error(ajaxError ?? "Could not load profile.");
  }

  const bodyHtml = typeof json?.Body === "string" && json.Body.trim() ? json.Body : text;
  if (json?.Result === false) {
    throw new Error(ajaxError ?? "Could not load profile.");
  }

  return parseMyProfileHtml(bodyHtml);
}

/** Signs out a connected device session. */
export async function revokeConnectedDevice(sid: string): Promise<void> {
  const root = apiRoot();
  if (!root) {
    throw new Error("API base URL is not configured.");
  }
  const id = sid.trim();
  if (!id) {
    throw new Error("Invalid device session.");
  }

  const response = await fetch(`${root}${CONNECTED_DEVICE_REVOKE_PATH}/${encodeURIComponent(id)}`, {
    method: "POST",
    credentials: "include",
    headers: PLATFORM_AJAX_HEADERS,
  });
  const text = await response.text();
  const json = parsePlatformAjaxJson(text);
  const ajaxError = json ? firstAjaxMessage(json.Actions) : undefined;

  if (!response.ok || json?.Result === false) {
    throw new Error(ajaxError ?? "Could not sign out from device.");
  }
}
