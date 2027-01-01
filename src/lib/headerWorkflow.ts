/* eslint-disable @typescript-eslint/no-explicit-any */

import { WORKFLOW_HEADER_ID, WORKFLOW_URL } from "@/config";
import { postToWorkflow } from "@/lib/api";

export interface HeaderDetailsRow {
    Network_GDID: number;
    Title?: string;
    Name?: string;
    Surname?: string;
    Organization?: string;
    Organization_GDID?: number;
}

export function formatHeaderDisplayName(row: HeaderDetailsRow): string {
    return [row.Title, row.Name, row.Surname]
        .filter(Boolean)
        .map((s) => String(s).trim())
        .join(" ")
        .replace(/\s+/g, " ")
        .trim();
}

/**
 * Origin used to resolve root-relative workflow URLs (e.g. `/workflow.exec/...` in QR HTML).
 * When {@link WORKFLOW_URL} is root-relative, this must be the **current app host** (QA, prod, dev),
 * not a hardcoded backend — otherwise `<img src="/workflow.exec/...">` breaks on other domains.
 */
export function getWorkflowOrigin(): string {
    const wu = typeof WORKFLOW_URL === "string" ? WORKFLOW_URL.trim() : "";
    if (typeof window !== "undefined" && wu.startsWith("/")) {
        return window.location.origin;
    }
    try {
        const base =
            typeof window !== "undefined" ? window.location.origin : "https://api.example.com";
        return new URL(wu, base).origin;
    } catch {
        return typeof window !== "undefined" ? window.location.origin : "https://api.example.com";
    }
}

/**
 * Base URL for assets that must load in the browser (img, href in {@link absolutizeWorkflowHtml}).
 * Same as {@link getWorkflowOrigin} for typical configs (`WORKFLOW_URL` relative or absolute).
 */
export function getWorkflowAssetBaseUrl(): string {
    return getWorkflowOrigin();
}

/**
 * Rewrite root-relative src/href in workflow HTML so images and links resolve.
 */
export function absolutizeWorkflowHtml(html: string): string {
    const base = getWorkflowAssetBaseUrl().replace(/\/$/, "");
    if (!html) return html;

    let out = html;

    out = out.replace(/src\s*=\s*"\/([^"]*)"/gi, `src="${base}/$1"`);
    out = out.replace(/href\s*=\s*"\/([^"]*)"/gi, `href="${base}/$1"`);
    out = out.replace(/src\s*=\s*'\/([^']*)'/gi, `src='${base}/$1'`);
    out = out.replace(/href\s*=\s*'\/([^']*)'/gi, `href='${base}/$1'`);

    out = out.replace(/src\s*=\s*"\\\/([^"]*)"/gi, (_, path: string) => {
        const normalized = String(path).replace(/\\\//g, "/");
        return `src="${base}/${normalized}"`;
    });
    out = out.replace(/href\s*=\s*"\\\/([^"]*)"/gi, (_, path: string) => {
        const normalized = String(path).replace(/\\\//g, "/");
        return `href="${base}/${normalized}"`;
    });

    return out;
}

export interface QrCodeOverlayRow {
    Id?: number;
    DownloadUrl?: string;
    content?: string;
    windowsize?: string;
    width?: string;
    action?: string;
    Name?: string;
    MimeType?: string;
    FileFullPath?: string;
}

export async function fetchQrCodeOverlay(
    networkGdid: number,
    signal?: AbortSignal,
): Promise<QrCodeOverlayRow | null> {
    const { data, error } = await postToWorkflow<any[]>(
        WORKFLOW_HEADER_ID,
        {
            action: ".QRCODE",
            networkgdid: networkGdid,
            type: "booking",
            follow: true,
        },
        signal,
    );
    if (error || !data?.length) {
        return null;
    }
    const row = data[0];
    if (!row || typeof row !== "object") {
        return null;
    }
    return row as QrCodeOverlayRow;
}

let cachedHeaderRow: HeaderDetailsRow | null = null;
let cachedHeaderPromise: Promise<HeaderDetailsRow | null> | null = null;

export function getCachedHeaderDetails(): HeaderDetailsRow | null {
    return cachedHeaderRow;
}

export async function fetchHeaderDetails(signal?: AbortSignal): Promise<HeaderDetailsRow | null> {
    if (cachedHeaderRow) {
        return cachedHeaderRow;
    }
    if (cachedHeaderPromise) {
        return cachedHeaderPromise;
    }
    cachedHeaderPromise = (async () => {
        try {
            const { data, error } = await postToWorkflow<any[]>(
                WORKFLOW_HEADER_ID,
                { action: "getHeaderDetails" },
                signal,
            );
            if (error || !data?.length) {
                return null;
            }
            const raw = data[0]?.HeaderDetails;
            if (!raw || typeof raw !== "string") {
                return null;
            }
            const parsed = JSON.parse(raw);
            const row = Array.isArray(parsed) ? parsed[0] : null;
            if (row && typeof row === "object") {
                cachedHeaderRow = row as HeaderDetailsRow;
                if (row.Organization_GDID != null) {
                    try {
                        localStorage.setItem("user_details_Organization_GDID", String(row.Organization_GDID));
                        localStorage.setItem("Organization_GDID", String(row.Organization_GDID));
                    } catch {
                        /* ignore storage access issues */
                    }
                }
                if (row.Organization) {
                    try {
                        localStorage.setItem("user_details_Organization", String(row.Organization));
                        localStorage.setItem("Organization", String(row.Organization));
                    } catch {
                        /* ignore storage access issues */
                    }
                }
                if (row.Network_GDID != null) {
                    try {
                        localStorage.setItem("user_details_Network_GDID", String(row.Network_GDID));
                        localStorage.setItem("Network_GDID", String(row.Network_GDID));
                    } catch {
                        /* ignore storage access issues */
                    }
                }
                return cachedHeaderRow;
            }
            return null;
        } catch {
            return null;
        } finally {
            cachedHeaderPromise = null;
        }
    })();
    return cachedHeaderPromise;
}

/**
 * Returns Organization_GDID from cached header details, localStorage, or by awaiting {@link fetchHeaderDetails}.
 */
export async function getHeaderOrganizationGdid(signal?: AbortSignal): Promise<number | string | null> {
    const cached = getCachedHeaderDetails();
    if (cached?.Organization_GDID != null) {
        return cached.Organization_GDID;
    }
    const fromStorage =
        localStorage.getItem("user_details_Organization_GDID") ||
        localStorage.getItem("Organization_GDID");
    if (fromStorage) {
        return fromStorage;
    }
    const fetched = await fetchHeaderDetails(signal);
    if (fetched?.Organization_GDID != null) {
        return fetched.Organization_GDID;
    }
    return null;
}

