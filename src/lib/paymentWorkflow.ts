/* eslint-disable @typescript-eslint/no-explicit-any */

import { WORKFLOW_PAYMENT_ID } from "@/config";
import { postToWorkflow } from "@/lib/api";
import {
    buildBillHtmlFromTemplates,
    extractFilledMainTemplateHtml,
    isBillTemplatePayload,
    openBillHtmlInWindow,
} from "@/lib/billTemplateRenderer";

/** Payment workflow — uses {@link postToWorkflow} (per-field FormData encoding). */
export async function postPaymentWorkflow<T = unknown>(
    payload: Record<string, unknown>,
    signal?: AbortSignal,
): Promise<{ data?: T; error?: string; retriable?: boolean; rawResponse?: string }> {
    return postToWorkflow<T>(WORKFLOW_PAYMENT_ID, payload, signal);
}

function tryOpenRawPdfBufferInWindow(source: ArrayBuffer | Uint8Array, win: Window): boolean {
    const u8 = source instanceof Uint8Array ? source : new Uint8Array(source);
    if (u8.length < 4) return false;
    if (u8[0] !== 0x25 || u8[1] !== 0x50 || u8[2] !== 0x44 || u8[3] !== 0x46) return false;
    // Copy into a fresh ArrayBuffer-backed view — satisfies BlobPart (TS strict buffer typing).
    const blob = new Blob([new Uint8Array(u8)], { type: "application/pdf" });
    win.location.assign(URL.createObjectURL(blob));
    return true;
}

function tryOpenBase64PdfInWindow(b64: string, win: Window): boolean {
    const cleaned = b64.replace(/\s/g, "");
    if (cleaned.length < 20) return false;
    try {
        const binary = atob(cleaned);
        if (binary.length < 5 || binary.slice(0, 4) !== "%PDF") return false;
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
        const blob = new Blob([bytes], { type: "application/pdf" });
        const objectUrl = URL.createObjectURL(blob);
        win.location.assign(objectUrl);
        return true;
    } catch {
        return false;
    }
}

const PDF_BASE64_FIELD_KEYS = [
    "PDF",
    "pdf",
    "Pdf",
    "Base64",
    "base64",
    "FileContent",
    "fileContent",
    "File",
    "file",
    "Document",
    "document",
];

function tryPdfFieldsFromRow(row: Record<string, unknown>, win: Window): boolean {
    for (const k of PDF_BASE64_FIELD_KEYS) {
        const v = row[k];
        if (typeof v !== "string" || !v.trim()) continue;
        if (tryOpenBase64PdfInWindow(v, win)) return true;
    }
    const out = row.Out;
    if (typeof out === "string" && out.trim() && tryOpenBase64PdfInWindow(out, win)) {
        return true;
    }
    return false;
}

/**
 * Renders payment-workflow bill payload into a window: client template assembly,
 * HTML, PDF URL, or base64-encoded PDF (generateBill / downloadBill / Bill List).
 */
export function applyPaymentWorkflowBillResponseToWindow(
    data: unknown,
    win: Window,
): "html" | "url" | "pdf" | "empty" | "unsupported" {
    if (data == null || (Array.isArray(data) && data.length === 0)) {
        return "empty";
    }

    if (data instanceof ArrayBuffer) {
        if (tryOpenRawPdfBufferInWindow(data, win)) return "pdf";
        return "unsupported";
    }
    if (data instanceof Uint8Array) {
        if (tryOpenRawPdfBufferInWindow(data, win)) return "pdf";
        return "unsupported";
    }

    if (typeof data === "string") {
        if (tryOpenBase64PdfInWindow(data, win)) return "pdf";
        return "unsupported";
    }

    // Client-side template payload (IP/OP/pharmacy): assemble HTML locally, then preview.
    if (isBillTemplatePayload(data)) {
        try {
            const html = buildBillHtmlFromTemplates(data);
            openBillHtmlInWindow(html, win);
            return "html";
        } catch (err) {
            console.error("Bill template assembly failed:", err);
            return "unsupported";
        }
    }

    // Receipts / pre-filled docs: mainTemplate only (already value-filled HTML).
    const filledMain = extractFilledMainTemplateHtml(data);
    if (filledMain) {
        openBillHtmlInWindow(filledMain, win);
        return "html";
    }

    const firstItem = Array.isArray(data) ? data[0] : data;

    if (typeof firstItem === "string") {
        if (tryOpenBase64PdfInWindow(firstItem, win)) return "pdf";
        return "unsupported";
    }

    if (!firstItem || typeof firstItem !== "object") {
        return "unsupported";
    }

    const row = firstItem as Record<string, unknown>;

    // Stored file metadata from generateBill — open FileFullPath in the preview tab.
    const fileFullPath =
        row.FileFullPath ?? row.fileFullPath ?? row.FilefullPath ?? row.FILE_FULL_PATH;
    if (typeof fileFullPath === "string" && fileFullPath.trim().length > 0) {
        win.location.assign(fileFullPath.trim());
        return "url";
    }

    const html = row.HTML ?? row.Template ?? row.Html ?? row.html ?? row.template;
    if (typeof html === "string" && html.length > 0) {
        const htmlWrapper = `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width, initial-scale=1.0"/><title>Invoice</title><style>body{margin:0;background:#fff;color:#000;font-family:Arial,Helvetica,sans-serif}.toolbar{position:sticky;top:0;z-index:20;display:flex;gap:8px;padding:12px;border-bottom:1px solid #e5e7eb;background:#f8fafc}.btn{appearance:none;border:1px solid #cbd5e1;background:#fff;color:#0f172a;padding:8px 12px;border-radius:6px;cursor:pointer;font-size:14px}.btn:hover{background:#f1f5f9}.content{padding:16px}@media print{.toolbar{display:none}.content{padding:0}}</style></head><body><div class="toolbar no-print"><button class="btn" onclick="window.print()">Print</button><button class="btn" onclick="window.close()">Close</button></div><div class="content">${html}</div></body></html>`;
        win.document.open();
        win.document.write(htmlWrapper);
        win.document.close();
        return "html";
    }
    const url = row.url ?? row.Url ?? row.URL;
    if (typeof url === "string" && url.length > 0) {
        win.location.assign(url);
        return "url";
    }
    if (tryPdfFieldsFromRow(row, win)) {
        return "pdf";
    }
    return "unsupported";
}

/** Shown in a new tab while `generateBill` is in flight (same as payment details dialog). */
export const GENERATE_BILL_PREVIEW_LOADING_HTML = `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width, initial-scale=1.0"/><title>Loading Invoice…</title><style>body{margin:0;display:flex;align-items:center;justify-content:center;height:100vh;font-family:Arial,Helvetica,sans-serif;background:#fff;color:#0f172a}.wrap{text-align:center}.spinner{width:32px;height:32px;border:3px solid #cbd5e1;border-top-color:#0ea5e9;border-radius:50%;animation:spin 1s linear infinite;margin:0 auto 12px}@keyframes spin{to{transform:rotate(360deg)}}.desc{color:#334155;font-size:14px}</style></head><body><div class="wrap"><div class="spinner"></div><div class="desc">Preparing your invoice…</div></div></body></html>`;

/**
 * Calls payment workflow `generateBill` and renders the result in a new tab (PDF / HTML / URL).
 * Same payload and preview pipeline as the payment details “Generate Bill” action.
 */
export async function runGenerateBillPreviewInNewTab(
    invoiceId: string,
    saleId: string,
    signal?: AbortSignal,
    extraParams?: Record<string, string>,
): Promise<'html' | 'url' | 'pdf'> {
    const newWindow = window.open("", "_blank");
    if (!newWindow) {
        throw new Error("Popup blocked. Please allow popups for this site.");
    }
    newWindow.document.open();
    newWindow.document.write(GENERATE_BILL_PREVIEW_LOADING_HTML);
    newWindow.document.close();

    const payload: Record<string, unknown> = {
        action: 'generateBill',
        invoiceId: String(invoiceId),
        saleId: saleId != null && String(saleId).trim() !== '' ? String(saleId) : '',
        paymentMode: '',
        ...extraParams,
    };

    const { data: billData, error } = await postPaymentWorkflow<any>(payload, signal);
    if (error) {
        try {
            if (!newWindow.closed) newWindow.close();
        } catch {
            /* ignore */
        }
        throw new Error(error);
    }

    const kind = applyPaymentWorkflowBillResponseToWindow(billData, newWindow);
    if (kind === "empty" || kind === "unsupported") {
        try {
            if (!newWindow.closed) newWindow.close();
        } catch {
            /* ignore */
        }
        throw new Error("No printable content or URL returned from server");
    }
    return kind;
}

/**
 * Calls the consolidated bill print workflow and renders the result in a new tab.
 */
export async function runConsolidatedBillPreviewInNewTab(
    dealId: string,
    organizationGdid: string,
    checkedIds: string,
    signal?: AbortSignal,
): Promise<'html' | 'url' | 'pdf'> {
    const newWindow = window.open("", "_blank");
    if (!newWindow) {
        throw new Error("Popup blocked. Please allow popups for this site.");
    }
    newWindow.document.open();
    newWindow.document.write(GENERATE_BILL_PREVIEW_LOADING_HTML);
    newWindow.document.close();

    const payload: Record<string, unknown> = {
        action: 'printBill',
        DealID: dealId,
        Organization_GDID: organizationGdid,
        CheckedIds: checkedIds,
    };

    const { data: billData, error } = await postToWorkflow<any>("wf-consolidatedfullbills", payload, signal);
    if (error) {
        try {
            if (!newWindow.closed) newWindow.close();
        } catch { /* ignore */ }
        throw new Error(error);
    }

    const kind = applyPaymentWorkflowBillResponseToWindow(billData, newWindow);
    if (kind === "empty" || kind === "unsupported") {
        try {
            if (!newWindow.closed) newWindow.close();
        } catch { /* ignore */ }
        throw new Error("No printable content or URL returned from server");
    }
    return kind;
}
