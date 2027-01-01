/* eslint-disable @typescript-eslint/no-explicit-any */

import { postToWorkflow } from "@/lib/api";

export const WORKFLOW_PATIENT_360 = "wf-patient360";

function workflowRowLooksLikePatientDemographics(o: Record<string, unknown>): boolean {
    if (o.Patient_GDID != null || o.GDID != null) return true;
    if (typeof o.UHID === "string" && o.UHID.trim()) return true;
    if (typeof o.Name === "string" && o.Name.trim()) return true;
    if (typeof o.PatientName === "string" && o.PatientName.trim()) return true;
    if (typeof o.Surname === "string" && o.Surname.trim() && (o.Name != null || o.PatientName != null || o.Title != null))
        return true;
    if (o.Title != null && (o.Surname != null || o.Name != null || o.PatientName != null)) return true;
    return false;
}

/** Unwrap nested [[{...}]], string-encoded JSON, and common wrapper keys from workflow payloads. */
function unwrapPatientDetailsPayload(parsed: unknown): Record<string, unknown> | null {
    let cur: unknown = parsed;
    for (let depth = 0; depth < 10 && cur != null; depth++) {
        if (typeof cur === "string") {
            const t = cur.trim();
            if (!t) return null;
            try {
                cur = JSON.parse(t);
                continue;
            } catch {
                return null;
            }
        }
        if (Array.isArray(cur)) {
            if (cur.length === 0) return null;
            cur = cur[0];
            continue;
        }
        if (typeof cur === "object") {
            const rec = cur as Record<string, unknown>;
            const inner = rec.Details ?? rec.details ?? rec.Data ?? rec.data ?? rec.Result ?? rec.result;
            if (inner != null && inner !== cur && (typeof inner === "object" || typeof inner === "string")) {
                cur = inner;
                continue;
            }
            break;
        }
        return null;
    }
    if (!cur || typeof cur !== "object" || Array.isArray(cur)) return null;
    return cur as Record<string, unknown>;
}

function parsePatientDetailsFromWorkflowRow(row: Record<string, unknown>): Patient360Details | null {
    const stringKeys = [
        "PatientDetailsq",
        "PatientDetailsQ",
        "patientDetailsq",
        "PatientDetails",
        "patientDetails",
    ] as const;
    for (const k of stringKeys) {
        const v = row[k];
        if (typeof v !== "string" || !v.trim()) continue;
        try {
            let parsed: unknown = JSON.parse(v);
            const patient = unwrapPatientDetailsPayload(parsed);
            if (patient && workflowRowLooksLikePatientDemographics(patient)) {
                return patient as Patient360Details;
            }
        } catch {
            /* try next */
        }
    }

    for (const k of ["PatientDetails", "patientDetails"] as const) {
        const o = row[k];
        if (o && typeof o === "object" && !Array.isArray(o)) {
            const patient = unwrapPatientDetailsPayload(o);
            if (patient && workflowRowLooksLikePatientDemographics(patient)) {
                return patient as Patient360Details;
            }
        }
    }

    const fromRow = unwrapPatientDetailsPayload(row);
    if (fromRow && workflowRowLooksLikePatientDemographics(fromRow)) {
        return fromRow as Patient360Details;
    }
    return null;
}

export interface Patient360Details {
    rowID?: string;
    Patient_GDID?: number;
    Title?: string;
    Name?: string;
    Surname?: string;
    DOB?: string;
    Age?: number;
    AgeType?: string;
    Month?: number;
    Days?: number;
    Gender?: string;
    ContactEmailID?: string;
    ContactPhoneNumber?: string;
    PatientSummary?: string;
    RiskScore?: string;
    RiskCategory?: string;
    CreatedOn?: string;
    UpdatedOn?: string;
    PatientLastVisitedOn?: string;
}

export async function fetchPatient360Details(
    patientGdid: string,
    signal?: AbortSignal,
): Promise<{ patient: Patient360Details | null; error?: string }> {
    const { data, error } = await postToWorkflow<any[]>(
        WORKFLOW_PATIENT_360,
        { action: "getPatientDetails", Patient_GDID: patientGdid },
        signal,
    );
    if (error) {
        return { patient: null, error };
    }
    if (!data?.[0]) {
        return { patient: null, error: "No patient data returned" };
    }
    const row = data[0] as Record<string, unknown>;
    const patient = parsePatientDetailsFromWorkflowRow(row);
    if (!patient) {
        return { patient: null, error: "Missing or invalid patient details in response" };
    }
    return { patient };
}

export interface Patient360File {
    rowID?: string;
    FileName?: string;
    FileDisplayName?: string;
    Modality?: string;
    StudyDate?: string;
    TestName?: string;
    FileID?: string;
    Summary?: string;
    CreatedOn?: string;
}

export async function fetchPatient360Files(
    patientGdid: string,
    signal?: AbortSignal,
): Promise<{ files: Patient360File[]; error?: string }> {
    const { data, error } = await postToWorkflow<any[]>(
        WORKFLOW_PATIENT_360,
        { action: "getFilesDetails", Patient_GDID: patientGdid },
        signal,
    );
    if (error) {
        return { files: [], error };
    }
    if (!data?.[0]) {
        return { files: [] };
    }
    const row = data[0] as Record<string, unknown>;
    const raw =
        (typeof row.PatientFiles === "string" && row.PatientFiles) ||
        (typeof row.patientFiles === "string" && row.patientFiles) ||
        "";
    if (!raw.trim()) {
        return { files: [] };
    }
    try {
        const parsed = JSON.parse(raw) as unknown;
        if (!Array.isArray(parsed)) {
            return { files: [], error: "Invalid files payload" };
        }
        return { files: parsed as Patient360File[] };
    } catch {
        return { files: [], error: "Failed to parse files list" };
    }
}

export interface Patient360VisitAttachment {
    FileName?: string;
    Modality?: string;
    FileID?: string;
    CreatedOn?: string;
    rowID?: string;
    Observations?: string;
    Summary?: string;
    Medication?: string;
    Followups?: string;
}

export interface Patient360Visit {
    rowID?: string;
    TxID?: string;
    Patient_GDID?: number;
    NetworkTitle?: string;
    NetworkName?: string;
    NetworkSurname?: string;
    NetworkRole?: string;
    Organisation_Name?: string;
    Organisation_Type?: string;
    Findings?: string;
    Recommendations?: string;
    Medication?: string;
    AISummary?: string;
    VisitedOn?: string;
    CreatedOn?: string;
    UpdatedOn?: string;
    AttachmentFlag?: string;
    AttachmentsJson?: string;
    attachments: Patient360VisitAttachment[];
}

function parseVisitAttachmentsJson(str?: string): Patient360VisitAttachment[] {
    if (!str?.trim()) return [];
    try {
        const data = JSON.parse(str) as unknown;
        if (!Array.isArray(data)) return [];
        return data as Patient360VisitAttachment[];
    } catch {
        return [];
    }
}

export async function fetchPatient360VisitHistory(
    patientGdid: string,
    signal?: AbortSignal,
): Promise<{ visits: Patient360Visit[]; error?: string }> {
    const { data, error } = await postToWorkflow<any[]>(
        WORKFLOW_PATIENT_360,
        { action: "getVisitHistory", Patient_GDID: patientGdid },
        signal,
    );
    if (error) {
        return { visits: [], error };
    }
    if (!data?.[0]) {
        return { visits: [] };
    }
    const row = data[0] as Record<string, unknown>;
    const raw =
        (typeof row.VisitHistory === "string" && row.VisitHistory) ||
        (typeof row.visitHistory === "string" && row.visitHistory) ||
        "";
    if (!raw.trim()) {
        return { visits: [] };
    }
    try {
        const parsed = JSON.parse(raw) as unknown;
        if (!Array.isArray(parsed)) {
            return { visits: [], error: "Invalid visit history payload" };
        }
        const visits: Patient360Visit[] = parsed.map((item) => {
            const v = item as Record<string, unknown> & { AttachmentsJson?: string };
            const base = v as unknown as Omit<Patient360Visit, "attachments">;
            return {
                ...base,
                attachments: parseVisitAttachmentsJson(
                    typeof v.AttachmentsJson === "string" ? v.AttachmentsJson : undefined,
                ),
            };
        });
        return { visits };
    } catch {
        return { visits: [], error: "Failed to parse visit history" };
    }
}

export interface Patient360AddVisitPayload {
    Findings: string;
    RecommendedTests: string;
    Medications: string;
    PatientGDID: string;
}

/** Specialist row from getSuggested / getRefferedWith responses. */
export interface Patient360ReferralNetwork {
    Network_GDID: number;
    Title?: string;
    Name?: string;
    Surname?: string;
    Organization?: string;
    Organization_GDID?: number;
}

function parseReferralNetworkJsonFromRow(row: Record<string, unknown>, fieldKeys: string[]): Patient360ReferralNetwork[] {
    for (const k of fieldKeys) {
        const v = row[k];
        if (typeof v !== "string" || !v.trim()) continue;
        try {
            const parsed = JSON.parse(v) as unknown;
            if (Array.isArray(parsed)) {
                return parsed as Patient360ReferralNetwork[];
            }
        } catch {
            /* try next key */
        }
    }
    return [];
}

export async function fetchPatient360Suggested(
    txId: string,
    patientGdid: string,
    signal?: AbortSignal,
): Promise<{ rows: Patient360ReferralNetwork[]; error?: string }> {
    const { data, error } = await postToWorkflow<any[]>(
        WORKFLOW_PATIENT_360,
        { action: "getSuggested", TxID: txId, Patient_GDID: patientGdid },
        signal,
    );
    if (error) {
        return { rows: [], error };
    }
    if (!data?.[0]) {
        return { rows: [] };
    }
    const rows = parseReferralNetworkJsonFromRow(data[0] as Record<string, unknown>, ["Suggested", "suggested"]);
    return { rows };
}

export async function fetchPatient360ReferredWith(
    txId: string,
    patientGdid: string,
    signal?: AbortSignal,
): Promise<{ rows: Patient360ReferralNetwork[]; error?: string }> {
    const { data, error } = await postToWorkflow<any[]>(
        WORKFLOW_PATIENT_360,
        { action: "getRefferedWith", TxID: txId, Patient_GDID: patientGdid },
        signal,
    );
    if (error) {
        return { rows: [], error };
    }
    if (!data?.[0]) {
        return { rows: [] };
    }
    const row = data[0] as Record<string, unknown>;
    const rows = parseReferralNetworkJsonFromRow(row, [
        "RefferedWith",
        "ReferredWith",
        "referredWith",
        "Referredwith",
    ]);
    return { rows };
}

export interface Patient360ConfirmReferPayload {
    checkedIds: string[];
    TxID: string;
    dna_filter_key: string;
    dna_filter_val: string;
}

/** Confirm selected specialists for a visit referral (same workflow as getSuggested / getRefferedWith). */
export async function confirmPatient360Refer(
    payload: Patient360ConfirmReferPayload,
    signal?: AbortSignal,
): Promise<{ error?: string }> {
    const { error } = await postToWorkflow<unknown>(
        WORKFLOW_PATIENT_360,
        {
            action: "confirmReffer",
            checkedIds: payload.checkedIds,
            TxID: payload.TxID,
            dna_filter_key: payload.dna_filter_key,
            dna_filter_val: payload.dna_filter_val,
        },
        signal,
    );
    return { error };
}

/** Persist clinical notes from Patient 360 (same workflow as details/files/history). */
export async function submitPatient360Visit(
    payload: Patient360AddVisitPayload,
    signal?: AbortSignal,
): Promise<{ error?: string }> {
    const { error } = await postToWorkflow<unknown>(
        WORKFLOW_PATIENT_360,
        {
            action: "addVisit",
            Findings: payload.Findings,
            RecommendedTests: payload.RecommendedTests,
            Medications: payload.Medications,
            PatientGDID: payload.PatientGDID,
        },
        signal,
    );
    return { error };
}

function mimeTypeFromFileNameHint(name: string): string | undefined {
    const n = name.trim().toLowerCase();
    if (n.endsWith(".pdf")) return "application/pdf";
    if (n.endsWith(".png")) return "image/png";
    if (n.endsWith(".jpg") || n.endsWith(".jpeg")) return "image/jpeg";
    if (n.endsWith(".gif")) return "image/gif";
    if (n.endsWith(".webp")) return "image/webp";
    if (n.endsWith(".bmp")) return "image/bmp";
    if (n.endsWith(".svg")) return "image/svg+xml";
    if (n.endsWith(".docx")) {
        return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    }
    if (n.endsWith(".xlsx")) {
        return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    }
    if (n.endsWith(".pptx")) {
        return "application/vnd.openxmlformats-officedocument.presentationml.presentation";
    }
    if (n.endsWith(".doc")) return "application/msword";
    return undefined;
}

function mimeTypeFromMagicBytes(u8: Uint8Array): string | undefined {
    if (u8.length >= 8 &&
        u8[0] === 0x89 && u8[1] === 0x50 && u8[2] === 0x4e && u8[3] === 0x47 &&
        u8[4] === 0x0d && u8[5] === 0x0a && u8[6] === 0x1a && u8[7] === 0x0a) {
        return "image/png";
    }
    if (u8.length >= 3 && u8[0] === 0xff && u8[1] === 0xd8 && u8[2] === 0xff) {
        return "image/jpeg";
    }
    if (u8.length >= 6 &&
        u8[0] === 0x47 && u8[1] === 0x49 && u8[2] === 0x46 && u8[3] === 0x38 &&
        (u8[4] === 0x37 || u8[4] === 0x39) && u8[5] === 0x61) {
        return "image/gif";
    }
    if (u8.length >= 12 &&
        u8[0] === 0x52 && u8[1] === 0x49 && u8[2] === 0x46 && u8[3] === 0x46 &&
        u8[8] === 0x57 && u8[9] === 0x45 && u8[10] === 0x42 && u8[11] === 0x50) {
        return "image/webp";
    }
    if (u8.length >= 2 && u8[0] === 0x42 && u8[1] === 0x4d) {
        return "image/bmp";
    }
    if (u8.length >= 4 && u8[0] === 0x25 && u8[1] === 0x50 && u8[2] === 0x44 && u8[3] === 0x46) {
        return "application/pdf";
    }
    return undefined;
}

/**
 * Loads binary file bytes for in-app preview (`showFilePreview`).
 * Same {@link postToWorkflow} contract as `getPatientDetails` / `getFilesDetails`.
 * Pass `fileNameHint` (e.g. list label) so OOXML types get a correct Blob MIME for iframe preview.
 */
export async function fetchPatient360FilePreview(
    fileId: string,
    signal?: AbortSignal,
    fileNameHint?: string,
): Promise<{ blob: Blob; mimeType: string } | { error: string }> {
    const id = fileId?.trim();
    if (!id) {
        return { error: "Missing FileID" };
    }

    const { data, error } = await postToWorkflow<ArrayBuffer>(
        WORKFLOW_PATIENT_360,
        { action: "showFilePreview", FileID: id },
        signal,
    );

    if (error) {
        return { error };
    }
    if (data == null) {
        return { error: "Empty response" };
    }
    if (!(data instanceof ArrayBuffer)) {
        return { error: "Preview is not available for this file" };
    }
    if (data.byteLength === 0) {
        return { error: "Empty file" };
    }

    const u8 = new Uint8Array(data);
    const hinted = fileNameHint?.trim() ? mimeTypeFromFileNameHint(fileNameHint) : undefined;
    const sniffed = mimeTypeFromMagicBytes(u8);
    const isZip =
        u8.length >= 4 &&
        u8[0] === 0x50 &&
        u8[1] === 0x4b &&
        ((u8[2] === 0x03 && u8[3] === 0x04) ||
            (u8[2] === 0x05 && (u8[3] === 0x06 || u8[3] === 0x05)) ||
            (u8[2] === 0x07 && u8[3] === 0x08));
    const mime =
        hinted ??
        sniffed ??
        (isZip ? "application/zip" : "application/octet-stream");
    return { blob: new Blob([data], { type: mime }), mimeType: mime };
}
