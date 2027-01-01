/* eslint-disable @typescript-eslint/no-explicit-any */

import { WORKFLOW_URL } from "@/config";
import { getCurrentUser } from "@/lib/auth";
import { getImpersonatedEmail } from "@/lib/impersonation";
import { STORAGE_KEYS } from "@/lib/storageKeys";


/** Email from JWT/session or hms's namespaced user-email key (set on login). */
export function readLoggedInUserEmail(): string {
    if (typeof window === "undefined") return "";
    const impersonated = getImpersonatedEmail();
    if (impersonated) return impersonated;
    try {
        const u = getCurrentUser();
        if (u?.email?.trim()) return u.email.trim();
    } catch {
        /* ignore */
    }
    try {
        const stored = localStorage.getItem(STORAGE_KEYS.USER_EMAIL);
        if (stored?.trim()) return stored.trim();
    } catch {
        /* ignore */
    }
    return "";
}

/** Ensures every plain-object workflow payload includes `userEmail` for the logged-in user. */
function withWorkflowUserEmail(payload: any): any {
    if (payload == null || typeof payload !== "object" || Array.isArray(payload)) {
        return payload;
    }
    return { ...payload, userEmail: readLoggedInUserEmail() };
}

function bufferLooksLikePdf(buf: ArrayBuffer): boolean {
    const u8 = new Uint8Array(buf);
    return u8.length >= 4 && u8[0] === 0x25 && u8[1] === 0x50 && u8[2] === 0x44 && u8[3] === 0x46;
}

/** OOXML (.docx/.xlsx/.pptx) and other ZIP packages start with a PK local header (or EOCD). */
function bufferLooksLikeZip(buf: ArrayBuffer): boolean {
    const u8 = new Uint8Array(buf);
    if (u8.length < 4 || u8[0] !== 0x50 || u8[1] !== 0x4b) return false;
    const a = u8[2];
    const b = u8[3];
    return (
        (a === 0x03 && b === 0x04) ||
        (a === 0x05 && (b === 0x06 || b === 0x05)) ||
        (a === 0x07 && b === 0x08)
    );
}

/** PNG / JPEG / GIF / WEBP / BMP magic headers (workflow file preview often omits image Content-Type). */
function bufferLooksLikeImage(buf: ArrayBuffer): boolean {
    const u8 = new Uint8Array(buf);
    if (u8.length >= 8 &&
        u8[0] === 0x89 && u8[1] === 0x50 && u8[2] === 0x4e && u8[3] === 0x47 &&
        u8[4] === 0x0d && u8[5] === 0x0a && u8[6] === 0x1a && u8[7] === 0x0a) {
        return true; // PNG
    }
    if (u8.length >= 3 && u8[0] === 0xff && u8[1] === 0xd8 && u8[2] === 0xff) {
        return true; // JPEG
    }
    if (u8.length >= 6 &&
        u8[0] === 0x47 && u8[1] === 0x49 && u8[2] === 0x46 && u8[3] === 0x38 &&
        (u8[4] === 0x37 || u8[4] === 0x39) && u8[5] === 0x61) {
        return true; // GIF87a / GIF89a
    }
    if (u8.length >= 12 &&
        u8[0] === 0x52 && u8[1] === 0x49 && u8[2] === 0x46 && u8[3] === 0x46 &&
        u8[8] === 0x57 && u8[9] === 0x45 && u8[10] === 0x42 && u8[11] === 0x50) {
        return true; // WEBP (RIFF….WEBP)
    }
    if (u8.length >= 2 && u8[0] === 0x42 && u8[1] === 0x4d) {
        return true; // BMP
    }
    return false;
}

export interface ApiResponse<T> {
    data?: T;
    error?: string;
    retriable?: boolean;
    rawResponse?: string;
}

export async function postToWorkflow<T>(
    endpoint: string,
    payload: any,
    signal?: AbortSignal,
): Promise<ApiResponse<T>> {
    try {
        const payloadData = withWorkflowUserEmail(payload);
        const formData = new FormData();
        formData.append("data", JSON.stringify([payloadData]));
        
        const response = await fetch(`${WORKFLOW_URL}/${endpoint}`, {
            method: "POST",
            body: formData,
            signal,
        });

        // Handle transparent redirects to the sign-in page indicating session expiry
        if (response.redirected && response.url.toLowerCase().includes("user.signin")) {
            console.warn(`Session expired (redirected to ${response.url}).`);
            const { handleSessionExpired } = await import("@/lib/auth");
            handleSessionExpired();
            return { error: "Session expired", retriable: false };
        }

        if ([304, 401, 403].includes(response.status)) {
            const { handleSessionExpired } = await import("@/lib/auth");
            handleSessionExpired();
            return {
                error: `Authentication error: ${response.status}`,
                retriable: false,
            };
        }

        const contentType = (response.headers.get("Content-Type") || "").toLowerCase();

        if (contentType.includes("application/json")) {
            if (!response.ok) {
                const errorBody = await response.text();
                console.error("status", response.status, "body", errorBody.slice(0, 200));
                console.trace(`Trace for HTTP error (${endpoint})`);
                return {
                    error: errorBody || `HTTP error ${response.status}`,
                    retriable: true,
                    rawResponse: errorBody,
                };
            }

            const data: T = await response.json();

            if (Array.isArray(data) && data[0]?.status === "304") {
                const { handleSessionExpired } = await import("@/lib/auth");
                handleSessionExpired();
                return {
                    error: "Authentication required",
                    retriable: false,
                };
            }

            return { data };
        }

        if (!response.ok) {
            const errorBody = await response.text();
            console.error("status", response.status, "body", errorBody.slice(0, 200));
            console.trace(`Trace for HTTP error (${endpoint})`);
            return {
                error: errorBody || `HTTP error ${response.status}`,
                retriable: true,
                rawResponse: errorBody,
            };
        }

        const buf = await response.arrayBuffer();

        const looksBinaryZipOrOfficeLocal =
            bufferLooksLikeZip(buf) ||
            contentType.includes("application/zip") ||
            contentType.includes("application/vnd.openxmlformats");

        const looksBinaryImage =
            bufferLooksLikeImage(buf) || contentType.startsWith("image/");

        if (
            bufferLooksLikePdf(buf) ||
            contentType.includes("application/pdf") ||
            looksBinaryZipOrOfficeLocal ||
            looksBinaryImage
        ) {
            return { data: buf as unknown as T };
        }

        const text = new TextDecoder("utf-8", { fatal: false }).decode(buf);
        const trimmed = text.trimStart();

        if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
            try {
                const parsed = JSON.parse(text);
                if (Array.isArray(parsed) && parsed[0]?.status === "304") {
                    const { handleSessionExpired } = await import("@/lib/auth");
                    handleSessionExpired();
                    return {
                        error: "Authentication required",
                        retriable: false,
                    };
                }
                return { data: parsed };
            } catch {
                /* Not JSON, continue to file/text handling */
            }
        }

        if (
            contentType.includes("text/html") ||
            trimmed.startsWith("<!") ||
            trimmed.toLowerCase().startsWith("<html")
        ) {
            return { data: [{ HTML: text }] as unknown as T };
        }

        if (buf.byteLength > 0) {
            return { data: buf as unknown as T };
        }

        return {
            error: "Empty server response",
            retriable: true,
            rawResponse: text,
        };
    } catch (error: any) {
        if (error.name === "AbortError") {
            console.warn("Request was aborted");
            console.trace(`Trace for AbortError (${endpoint})`);
            return { error: "Request cancelled" };
        }

        console.error(`Error in postToWorkflow (${endpoint}):`, error);
        console.trace(`Trace for unexpected error (${endpoint})`);

        return {
            error: error.message || "Failed to fetch data",
            retriable: true,
        };
    }
}

/** Filters out empty array/object items from a parsed JSON array (e.g. `[[]]` or `[{}]`) */
export function cleanParsedArray<T = any>(arr: T[] | any): T[] {
  if (!Array.isArray(arr)) return [];
  return arr.filter(
    (item) =>
      item !== null &&
      item !== undefined &&
      !(Array.isArray(item) && item.length === 0) &&
      !(typeof item === "object" && Object.keys(item).length === 0)
  );
}

