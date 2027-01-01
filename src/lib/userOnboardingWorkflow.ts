import type { UserRegistrationFormValues } from '@/components/user/UserRegistrationFormDialog';
import {
    USER_ONBOARDING_GET_USER_DETAILS_ACTION,
    USER_ONBOARDING_SAVE_USER_ACTION,
    USER_ONBOARDING_WORKFLOW_ID,
} from '@/config';
import { postToWorkflow } from '@/lib/api';

type UserDetailsApiItem = {
    rowID?: string;
    NetworkRegistrationID?: number;
    NetworkName?: string;
    NetworkEmail?: string;
    NetworkPhoneNumber?: string;
    Role?: string;
    UserType?: string;
    Title?: string;
    AddressLine1?: string;
    AddressLine2?: string;
    AddressLine3?: string;
    Country?: string;
    Region?: string;
    Bio?: string;
    Specialization?: string;
    PracticeID?: string;
    State?: string;
    Initials?: string;
    Qualification?: string;
    Languages?: string;
    Experience?: string;
    IsDoctor?: string;
    ConsultationFee?: string;
    Rating?: string;
    Department?: string;
    NetworkImageURL?: string;
};

function parseFirstUserFromDetails(data: unknown): UserDetailsApiItem | null {
    if (!Array.isArray(data) || !data[0]) return null;
    const raw = (data[0] as { UserDetails?: string }).UserDetails;
    if (typeof raw !== 'string' || !raw.trim()) return null;
    try {
        const parsed = JSON.parse(raw) as unknown;
        if (!Array.isArray(parsed) || parsed.length === 0) return null;
        return parsed[0] as UserDetailsApiItem;
    } catch {
        return null;
    }
}

export function apiUserItemToFormValues(item: UserDetailsApiItem): UserRegistrationFormValues {
    return {
        Title: item.Title?.trim() ?? '',
        NetworkName: item.NetworkName?.trim() ?? '',
        NetworkPhone: item.NetworkPhoneNumber?.trim() ?? '',
        NetworkEmail: item.NetworkEmail?.trim() ?? '',
        Role: item.Role?.trim() || item.UserType?.trim() || '',
        AddressLine1: item.AddressLine1?.trim() ?? '',
        AddressLine2: item.AddressLine2?.trim() ?? '',
        AddressLine3: item.AddressLine3?.trim() ?? '',
        Country: item.Country?.trim() ?? '',
        Region: item.Region?.trim() ?? '',
        Bio: item.Bio?.trim() ?? '',
        Specialization: item.Specialization?.trim() ?? '',
        PracticeID: item.PracticeID?.trim() ?? '',
        State: item.State?.trim() ?? '',
        Initials: item.Initials?.trim() ?? '',
        Qualification: item.Qualification?.trim() ?? '',
        Languages: item.Languages?.trim() ?? '',
        Experience: item.Experience?.trim() ?? '',
        IsDoctor: item.IsDoctor?.trim() || 'no',
        ConsultationFee: item.ConsultationFee?.trim() ?? '',
        Rating: item.Rating?.trim() ?? '',
        Department: item.Department?.trim() ?? '',
        NetworkImageURL: item.NetworkImageURL?.trim() ?? '',
    };
}

export async function fetchUserDetailsForEdit(
    rowID: string,
    signal?: AbortSignal,
): Promise<{ values: UserRegistrationFormValues | null; error: string | null }> {
    const { data, error } = await postToWorkflow<unknown[]>(
        USER_ONBOARDING_WORKFLOW_ID,
        {
            action: USER_ONBOARDING_GET_USER_DETAILS_ACTION,
            rowID: rowID.trim(),
        },
        signal,
    );

    if (error) {
        return { values: null, error: error === 'Request cancelled' ? null : error };
    }

    const item = parseFirstUserFromDetails(data);
    if (!item) {
        return { values: null, error: 'No user details returned.' };
    }

    const outerRole = Array.isArray(data) && data[0] && typeof data[0] === 'object'
        ? (data[0] as Record<string, any>).Role
        : undefined;

    const values = apiUserItemToFormValues(item);
    if (outerRole && typeof outerRole === 'string' && outerRole.trim()) {
        values.Role = outerRole.trim();
    }

    return { values, error: null };
}

/**
 * Single set of field keys for saveUser (camelCase only — no duplicate spaced labels).
 */
export function buildUserOnboardingSavePayload(
    form: UserRegistrationFormValues,
    editRowId: string | null | undefined,
): Record<string, string> {
    const isEdit = Boolean(editRowId?.trim());
    const payload: Record<string, string> = {
        action: USER_ONBOARDING_SAVE_USER_ACTION,
        vizmode: isEdit ? 'edit' : 'add',
        Title: form.Title,
        NetworkName: form.NetworkName,
        NetworkPhoneNumber: form.NetworkPhone,
        NetworkEmail: form.NetworkEmail,
        Role: form.Role,
        AddressLine1: form.AddressLine1,
        AddressLine2: form.AddressLine2,
        AddressLine3: form.AddressLine3,
        Country: form.Country,
        Region: form.Region,
        Bio: form.Bio,
        PracticeID: form.PracticeID,
        Initials: form.Initials,
        Languages: form.Languages,
        Specialization: form.Specialization,
        State: form.State,
        Qualification: form.Qualification,
        Experience: form.Experience,
        IsDoctor: form.Role === 'Admin' ? (form.IsDoctor || 'no') : (form.Role === 'Doctor' ? 'yes' : 'no'),
        ConsultationFee: (form.Role === 'Doctor' || (form.Role === 'Admin' && form.IsDoctor === 'yes')) ? form.ConsultationFee : '',
        Rating: (form.Role === 'Doctor' || (form.Role === 'Admin' && form.IsDoctor === 'yes')) ? form.Rating : '',
        Department: (form.Role === 'Admin' && form.IsDoctor === 'yes') ? (form.Department || '') : '',
        isImageDeleted: form.isImageDeleted || 'no',
        NetworkImageURL: form.NetworkImageURL || '',
    };
    if (isEdit) {
        payload.rowID = editRowId!.trim();
    }
    return payload;
}

export async function saveUserRegistration(
    form: UserRegistrationFormValues,
    editRowId: string | null | undefined,
    signal?: AbortSignal,
): Promise<{ data?: unknown; error?: string }> {
    const payload = buildUserOnboardingSavePayload(form, editRowId);
    return postToWorkflow<unknown>(USER_ONBOARDING_WORKFLOW_ID, payload, signal);
}

const USER_SAVE_VALIDATION_MESSAGE_KEYS = ['UserPhoneMessage', 'UserEmailMessage'] as const;

function strField(v: unknown): string {
    if (v == null) return '';
    return String(v).trim();
}

function collectWarningMessagesFromActions(actions: unknown): string[] {
    if (!actions || typeof actions !== 'object' || Array.isArray(actions)) return [];
    const messages = (actions as Record<string, unknown>).messages;
    if (!messages || typeof messages !== 'object' || Array.isArray(messages)) return [];
    const warning = (messages as Record<string, unknown>).warning ?? (messages as Record<string, unknown>).Warning;
    if (!Array.isArray(warning)) return [];
    return warning.map((w) => strField(w)).filter(Boolean);
}

/**
 * `saveUser` may return validation messages without HTTP error
 * (e.g. `UserPhoneMessage`, `UserEmailMessage`, legacy `Val`, `Actions.messages.warning`).
 */
export function interpretUserSaveResponse(data: unknown): {
    success: boolean;
    duplicate?: boolean;
    message?: string;
    messages: string[];
} {
    if (!Array.isArray(data) || data.length === 0) return { success: true, messages: [] };

    const row = data[0] as Record<string, unknown>;
    const collected: string[] = [];

    for (const key of USER_SAVE_VALIDATION_MESSAGE_KEYS) {
        const msg = strField(row[key]);
        if (msg) collected.push(msg);
    }

    collected.push(...collectWarningMessagesFromActions(row.Actions ?? row.actions));

    const val = strField(row.Val);
    if (val) collected.push(val);

    const messages = [...new Set(collected)];
    if (messages.length === 0) return { success: true, messages: [] };

    const joined = messages.join('\n');
    const duplicate = messages.some((m) => /already\s+(registered|exist)/i.test(m));
    return { success: false, duplicate, message: joined, messages };
}
