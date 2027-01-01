/**
 * Patient 360 visit submit with file attachments: dedicated multipart POSTs to
 * {@link PATIENT_360_MULTIFILE_VISIT_WORKFLOW_ID} on {@link WORKFLOW_TRIGGER_URL} (not {@link postToWorkflow}).
 * Bearer token is read from {@link USER_DETAILS_WORKFLOW_ID} on {@link WORKFLOW_URL} (same as menu / api),
 * then cached in sessionStorage for these uploads only.
 */

import {
    PATIENT_360_MULTIFILE_VISIT_WORKFLOW_ID,
    USER_DETAILS_WORKFLOW_ID,
    WORKFLOW_TRIGGER_URL,
    WORKFLOW_URL,
} from "@/config";
import { getJwtToken, isJwtValid } from "@/lib/authService";

const SESSION_STORAGE_BEARER_KEY = "hms_patient360_multifile_wf_bearer_token";

function workflowUrlFor(base: string, workflowId: string): string {
    return `${base.replace(/\/+$/, "")}/${workflowId}`;
}

/** Multipart visit workflow (Bearer) — uses {@link WORKFLOW_TRIGGER_URL}. */
function multipartUploadWorkflowUrl(workflowId: string): string {
    return workflowUrlFor(WORKFLOW_TRIGGER_URL, workflowId);
}

/**
 * User-details workflow for JWT: same host/path as {@link postToWorkflow} (`WORKFLOW_URL`).
 * `/workflow.trigger` often omits or reshapes `Token`, which caused "did not include a Token".
 */
function userDetailsForTokenUrl(workflowId: string): string {
    return workflowUrlFor(WORKFLOW_URL, workflowId);
}

function readCachedBearerToken(): string | null {
    try {
        const v = sessionStorage.getItem(SESSION_STORAGE_BEARER_KEY);
        return v?.trim() ? v.trim() : null;
    } catch {
        return null;
    }
}

function writeCachedBearerToken(token: string): void {
    try {
        sessionStorage.setItem(SESSION_STORAGE_BEARER_KEY, token.trim());
    } catch {
        /* ignore quota / private mode */
    }
}

export function clearPatient360MultipartWorkflowBearerToken(): void {
    try {
        sessionStorage.removeItem(SESSION_STORAGE_BEARER_KEY);
    } catch {
        /* ignore */
    }
}

function normalizeJwtString(raw: string): string | null {
    let t = raw.trim();
    if (!t) return null;
    if (/^bearer\s+/i.test(t)) {
        t = t.replace(/^bearer\s+/i, "").trim();
    }
    return t || null;
}

function tokenFromObjectRow(row: Record<string, unknown>): string | null {
    const raw = row.Token ?? row.token ?? row.TOKEN;
    if (typeof raw === "string") {
        return normalizeJwtString(raw);
    }
    return null;
}

/** Unwrap `[[{...}]]`, stringified `Value`, etc., then read `Token`. */
export function parseBearerTokenFromUserDetailsPayload(data: unknown, depth = 0): string | null {
    if (depth > 8 || data == null) return null;

    if (typeof data === "string") {
        const s = data.trim();
        if (!s) return null;
        if ((s.startsWith("[") || s.startsWith("{")) && s.length > 2) {
            try {
                return parseBearerTokenFromUserDetailsPayload(JSON.parse(s) as unknown, depth + 1);
            } catch {
                return null;
            }
        }
        return null;
    }

    if (Array.isArray(data)) {
        if (data.length === 0) return null;
        return parseBearerTokenFromUserDetailsPayload(data[0], depth + 1);
    }

    if (typeof data === "object") {
        const row = data as Record<string, unknown>;
        const direct = tokenFromObjectRow(row);
        if (direct) return direct;

        for (const key of ["Value", "value", "Data", "data", "Result", "result", "UserDetails", "userDetails"]) {
            const inner = row[key];
            if (inner === undefined) continue;
            const nested = parseBearerTokenFromUserDetailsPayload(inner, depth + 1);
            if (nested) return nested;
        }
    }

    return null;
}

/**
 * Loads Bearer token for multipart workflow calls: uses sessionStorage if present,
 * otherwise POSTs to {@link USER_DETAILS_WORKFLOW_ID} on {@link WORKFLOW_URL} with empty
 * FormData and caches `Token`.
 */
export async function ensurePatient360MultipartWorkflowBearerToken(
    signal?: AbortSignal,
): Promise<{ token: string } | { error: string }> {
    const jwtFromAuth = getJwtToken();
    if (jwtFromAuth && isJwtValid(jwtFromAuth)) {
        return { token: jwtFromAuth };
    }

    const cached = readCachedBearerToken();
    if (cached) {
        return { token: cached };
    }

    const url = userDetailsForTokenUrl(USER_DETAILS_WORKFLOW_ID);
    let response: Response;
    try {
        response = await fetch(url, {
            method: "POST",
            body: new FormData(),
            credentials: "include",
            signal,
        });
    } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : "Network error";
        return { error: `Could not load user token: ${msg}` };
    }

    const contentType = (response.headers.get("Content-Type") || "").toLowerCase();
    if (!response.ok) {
        const text = await response.text().catch(() => "");
        return {
            error: text?.trim() || `User details request failed (${response.status})`,
        };
    }
    if (!contentType.includes("application/json")) {
        return { error: "User details response was not JSON" };
    }

    let data: unknown;
    try {
        data = await response.json();
    } catch {
        return { error: "Could not parse user details JSON" };
    }

    const token = parseBearerTokenFromUserDetailsPayload(data);
    if (!token) {
        return { error: "User details response did not include a Token" };
    }
    writeCachedBearerToken(token);
    return { token };
}

export interface Patient360MultipartVisitPayload {
    findings: string;
    recommendedTests: string;
    medications: string;
    patientGDID: string;
    /** One workflow hit per file, in order (current_file_index 1..n). */
    files: File[];
    signal?: AbortSignal;
}

async function postOneMultipartVisitFile(
    args: {
        url: string;
        token: string;
        findings: string;
        recommendedTests: string;
        medications: string;
        guid: string;
        totalFileCount: number;
        currentFileIndex: number;
        patientGDID: string;
        file: File;
        signal?: AbortSignal;
    },
): Promise<{ ok: true } | { error: string; status?: number }> {
    const formData = new FormData();
    formData.append("findings", args.findings);
    formData.append("recommendedTests", args.recommendedTests);
    formData.append("medications", args.medications);
    formData.append("guid", args.guid);
    formData.append("total_file_count", String(args.totalFileCount));
    formData.append("current_file_index", String(args.currentFileIndex));
    formData.append("patientGDID", args.patientGDID);
    formData.append("upload_file[]", args.file, args.file.name);

    let response: Response;
    try {
        response = await fetch(args.url, {
            method: "POST",
            body: formData,
            credentials: "include",
            headers: {
                Authorization: `Bearer ${args.token}`,
            },
            signal: args.signal,
        });
    } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : "Network error";
        return { error: msg };
    }

    if (response.ok) {
        return { ok: true };
    }
    const body = await response.text().catch(() => "");
    return {
        error: body?.trim() || `HTTP ${response.status}`,
        status: response.status,
    };
}

/**
 * Sends N sequential POSTs (one per file) to the multipart visit workflow.
 * Shared `guid` and same text fields on every request; `current_file_index` is 1-based.
 */
export async function submitPatient360VisitWithMultipartFiles(
    payload: Patient360MultipartVisitPayload,
): Promise<{ error?: string }> {
    const { findings, recommendedTests, medications, patientGDID, files, signal } = payload;
    if (files.length === 0) {
        return { error: "No files to upload" };
    }

    const url = multipartUploadWorkflowUrl(PATIENT_360_MULTIFILE_VISIT_WORKFLOW_ID);
    const guid =
        typeof crypto !== "undefined" && "randomUUID" in crypto
            ? crypto.randomUUID()
            : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const totalFileCount = files.length;

    const uploadAllWithToken = async (token: string): Promise<{ error?: string; unauthorized?: boolean }> => {
        for (let i = 0; i < files.length; i++) {
            const currentFileIndex = i + 1;
            const result = await postOneMultipartVisitFile({
                url,
                token,
                findings,
                recommendedTests,
                medications,
                guid,
                totalFileCount,
                currentFileIndex,
                patientGDID,
                file: files[i]!,
                signal,
            });
            if ("error" in result) {
                const prefix =
                    files.length > 1
                        ? `Upload failed at file ${currentFileIndex} of ${totalFileCount}: `
                        : "";
                return {
                    error: `${prefix}${result.error}`,
                    unauthorized: result.status === 401,
                };
            }
        }
        return {};
    };

    const runOnce = async (): Promise<{ error?: string; unauthorized?: boolean }> => {
        const tokenResult = await ensurePatient360MultipartWorkflowBearerToken(signal);
        if ("error" in tokenResult) {
            return { error: tokenResult.error };
        }
        return uploadAllWithToken(tokenResult.token);
    };

    let outcome = await runOnce();
    if (!outcome.error) {
        return {};
    }
    if (outcome.unauthorized) {
        clearPatient360MultipartWorkflowBearerToken();
        outcome = await runOnce();
    }
    return outcome.error ? { error: outcome.error } : {};
}
