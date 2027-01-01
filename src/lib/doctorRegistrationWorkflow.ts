/* eslint-disable @typescript-eslint/no-explicit-any */

import {
    DOCTOR_REGISTRATION_EDIT_MODE_ACTION,
    DOCTOR_REGISTRATION_SAVE_ACTION,
    DOCTOR_REGISTRATION_WORKFLOW_ID,
} from '@/config';
import { postToWorkflow } from '@/lib/api';

export type DoctorRegistrationFormValues = {
    FullName: string;
    Gender: string;
    Phone: string;
    Age: string;
    Email: string;
    DateOfBirth: string;
    UserType: string;
    AddressLine1: string;
    AddressLine2: string;
    City: string;
    State: string;
    PinCode: string;
    Nationality: string;
    MedicalRegNumber: string;
    Specialization: string;
    LicenseValidityTillDate: string;
    SubSpecialties: string;
    Department: string;
    EducationalQualification: string;
    Experinces: string;
    MedicalCouncilRegistration?: string;
    FileUpload1?: string;
    ConsultationFee?: string;
    Rating?: string;
    DoctorImage?: string;
    Bio?: string;
    IsDoctor?: string;
    isImageDeleted?: string;
};

function pickString(obj: Record<string, unknown>, key: string): string {
    const v = obj[key];
    if (v == null) return '';
    return String(v).trim();
}

/** Strip time and JSON-style escaped slashes from date strings. */
function normalizeDatePart(raw: string): string {
    const t = raw.trim();
    if (!t) return '';
    const space = t.indexOf(' ');
    const datePart = space > 0 ? t.slice(0, space) : t;
    return datePart.replace(/\\/g, '');
}

/**
 * Parse workflow JSON for editMode / similar: supports wrapped JSON strings or a flat row.
 */
export function parseDoctorDetailFromWorkflowResponse(data: unknown): Record<string, unknown> | null {
    if (!Array.isArray(data) || !data[0]) return null;
    const first = data[0] as Record<string, unknown>;
    const jsonKeys = ['Doctor', 'Doctors', 'doctor', 'Data', 'data', 'Record', 'record'];
    for (const k of jsonKeys) {
        const raw = first[k];
        if (typeof raw !== 'string' || !raw.trim()) continue;
        try {
            const parsed = JSON.parse(raw) as unknown;
            if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
                return parsed as Record<string, unknown>;
            }
            if (Array.isArray(parsed) && parsed.length > 0 && typeof parsed[0] === 'object' && parsed[0] !== null) {
                return parsed[0] as Record<string, unknown>;
            }
        } catch {
            /* try next key */
        }
    }
    if (pickString(first, 'FullName') || pickString(first, 'rowID') || typeof first.RegistrationID === 'number') {
        return first;
    }
    return null;
}

export function doctorRecordToFormValues(record: Record<string, unknown>): DoctorRegistrationFormValues {
    const dobRaw = normalizeDatePart(pickString(record, 'DateOfBirth'));
    const licenseRaw = normalizeDatePart(pickString(record, 'LicenseValidityTillDate'));
    const fullName = pickString(record, 'FullName') ||
        [pickString(record, 'NetworkName'), pickString(record, 'NetworkSurname')].filter(Boolean).join(' ');
    return {
        FullName: fullName,
        Gender: pickString(record, 'Gender'),
        Phone: pickString(record, 'Phone') || pickString(record, 'NetworkPhoneNumber'),
        Age: pickString(record, 'Age'),
        Email: pickString(record, 'Email') || pickString(record, 'NetworkEmail'),
        DateOfBirth: dobRaw,
        UserType: pickString(record, 'UserType') || pickString(record, 'Role') || 'Doctor',
        AddressLine1: pickString(record, 'AddressLine1'),
        AddressLine2: pickString(record, 'AddressLine2'),
        City: pickString(record, 'City'),
        State: pickString(record, 'State'),
        PinCode: pickString(record, 'PinCode'),
        Nationality: pickString(record, 'Nationality'),
        MedicalRegNumber: pickString(record, 'MedicalRegNumber'),
        Specialization: pickString(record, 'Specialization'),
        LicenseValidityTillDate: licenseRaw,
        SubSpecialties: pickString(record, 'SubSpecialties'),
        Department: pickString(record, 'Department'),
        EducationalQualification: pickString(record, 'EducationalQualification') || pickString(record, 'Qualification'),
        Experinces: pickString(record, 'Experinces') || pickString(record, 'Experience'),
        ConsultationFee: pickString(record, 'ConsultationFee'),
        Rating: pickString(record, 'Rating'),
        DoctorImage: pickString(record, 'DoctorImage') || pickString(record, 'NetworkImageURL'),
        Bio: pickString(record, 'Bio'),
        IsDoctor: pickString(record, 'IsDoctor'),
        isImageDeleted: pickString(record, 'isImageDeleted') || 'no',
    };
}

export async function fetchDoctorRegistrationForEdit(
    rowID: string,
    signal?: AbortSignal,
    docMail?: string,
): Promise<{ record: Record<string, unknown> | null; error?: string }> {
    const payload: Record<string, string> = {
        action: DOCTOR_REGISTRATION_EDIT_MODE_ACTION,
        rowID: rowID.trim(),
    };
    if (docMail?.trim()) {
        payload.docMail = docMail.trim();
    }
    const { data, error } = await postToWorkflow<any>(
        DOCTOR_REGISTRATION_WORKFLOW_ID,
        payload,
        signal,
    );
    if (error) return { record: null, error };
    const record = parseDoctorDetailFromWorkflowResponse(data);
    if (!record) return { record: null, error: 'Could not read doctor details from the server.' };
    return { record };
}

/**
 * Single set of field keys for saveDoctor (no duplicate "Name"/"FullName", "Date Of Birth"/"DateOfBirth", etc.).
 */
export function buildDoctorRegistrationSavePayload(
    form: DoctorRegistrationFormValues,
    editRowId: string | null | undefined,
): Record<string, string> {
    const isEdit = Boolean(editRowId?.trim());
    const payload: Record<string, string> = {
        action: DOCTOR_REGISTRATION_SAVE_ACTION,
        vizmode: isEdit ? 'edit' : 'add',
        FullName: form.FullName,
        Phone: form.Phone,
        Email: form.Email,
        Gender: form.Gender,
        Age: form.Age,
        DateOfBirth: form.DateOfBirth,
        UserType: form.UserType,
        AddressLine1: form.AddressLine1,
        AddressLine2: form.AddressLine2,
        City: form.City,
        State: form.State,
        PinCode: form.PinCode,
        Nationality: form.Nationality,
        MedicalRegNumber: form.MedicalRegNumber,
        LicenseValidityTillDate: form.LicenseValidityTillDate,
        Specialization: form.Specialization,
        SubSpecialties: form.SubSpecialties,
        Department: form.Department,
        EducationalQualification: form.EducationalQualification,
        Experinces: form.Experinces,
        MedicalCouncilRegistration: form.MedicalCouncilRegistration ?? '',
        FileUpload1: form.FileUpload1 ?? '',
        ConsultationFee: form.ConsultationFee ?? '',
        Rating: form.Rating ?? '',
        DoctorImage: form.DoctorImage ?? '',
        Bio: form.Bio ?? '',
        isImageDeleted: form.isImageDeleted || 'no',
    };
    if (isEdit) {
        payload.rowID = editRowId!.trim();
        payload.docMail = form.Email;
    }
    return payload;
}

export async function saveDoctorRegistration(
    form: DoctorRegistrationFormValues,
    editRowId: string | null | undefined,
    signal?: AbortSignal,
): Promise<{ data?: unknown; error?: string }> {
    const payload = buildDoctorRegistrationSavePayload(form, editRowId);
    return postToWorkflow<unknown>(DOCTOR_REGISTRATION_WORKFLOW_ID, payload, signal);
}
