import type { OrganisationRegistrationFormValues } from '@/components/organisation/OrganisationRegistrationFormDialog';
import {
  ORGANIZATION_ONBOARDING_GET_EXISTING_ORG_ACTION,
  ORGANIZATION_ONBOARDING_GET_ORG_DETAILS_ACTION,
  ORGANIZATION_ONBOARDING_SAVE_ORG_ACTION,
  ORGANIZATION_ONBOARDING_WORKFLOW_ID,
} from '@/config';
import { postToWorkflow } from '@/lib/api';

/** Raw row inside workflow `Org` JSON string. */
export type OrganizationOnboardingApiRow = Record<string, unknown>;

export type OrganisationOnboardingListRow = {
  rowKey: string;
  id: number;
} & OrganisationRegistrationFormValues;

function str(v: unknown): string {
  if (v == null) return '';
  return String(v).trim();
}

/**
 * First response row's `Org` (or fallbacks) is a JSON array string — same pattern as user onboarding `Users`.
 */
export function parseOrganizationsFromWorkflowResponse(data: unknown): OrganizationOnboardingApiRow[] {
  if (!Array.isArray(data) || data.length === 0) return [];
  const first = data[0] as Record<string, unknown>;
  for (const key of ['Org', 'org', 'Organisations', 'Organizations', 'OrganisationList']) {
    const raw = first[key];
    if (typeof raw !== 'string' || !raw.trim()) continue;
    try {
      const parsed = JSON.parse(raw.trim()) as unknown;
      if (Array.isArray(parsed)) return parsed as OrganizationOnboardingApiRow[];
    } catch {
      return [];
    }
  }
  return [];
}

function registrationIdAsNumber(item: OrganizationOnboardingApiRow, index: number): number {
  const v = item.OrganisationRegistrationID ?? item.organisationRegistrationID;
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim()) {
    const n = parseInt(v.trim(), 10);
    if (!Number.isNaN(n)) return n;
  }
  return index;
}

/** Map API row to form field shape (list + detail responses). */
export function apiOrgItemToFormValues(item: OrganizationOnboardingApiRow): OrganisationRegistrationFormValues {
  return {
    OrganisationName: str(item.OrganisationName ?? item.organisationName),
    OrganisationPhone: str(
      item.OrganisationPhoneNumber ??
        item.organisationPhoneNumber ??
        item.OrganisationPhone ??
        item.organisationPhone,
    ),
    PracticeID: str(item.PracticeID ?? item.practiceID),
    OrganisationDescription: str(item.TitleDescription ?? item.titleDescription),
    Type: str(item.Type ?? item.type),
    Initials: str(item.Initials ?? item.initials),
    AddressLine1: str(item.AddressLine1 ?? item.addressLine1),
    AddressLine2: str(item.AddressLine2 ?? item.addressLine2),
    AddressLine3: str(item.AddressLine3 ?? item.addressLine3),
    ContactEmail: str(item.ContactEmailID ?? item.contactEmailID ?? item.ContactEmail),
    ContactName: str(item.ContactName ?? item.contactName),
    ContactPhone: str(item.ContactPhoneNumber ?? item.contactPhoneNumber),
    City: str(item.City ?? item.city),
    State: str(item.State ?? item.state),
    Country: str(item.Country ?? item.country),
    Website: str(item.Website ?? item.website).replace(/\\\//g, '/'),
    Pincode: str(item.Pincode ?? item.pincode),
    GSTNo: str(item.GSTNo ?? item.gstNo),
    DLNo: str(item.DLNo ?? item.dlNo),
    HasPharmacy: (() => {
      const raw = str(item.HasPharmacy ?? item.hasPharmacy).toLowerCase();
      if (raw === 'yes' || raw === 'true' || raw === '1') return 'yes';
      if (raw === 'no' || raw === 'false' || raw === '0') return 'no';
      return '';
    })(),
    OrganisationEmail: str(item.OrganisationEmail ?? item.organisationEmail),
    OrganisationTagline: str(
      item.OrgTagLine ?? item.orgTagLine ?? item.OrganisationTagline ?? item.organisationTagline,
    ),
    Title: str(item.ContactTitle ?? item.contactTitle),
    UserType: str(item.UserType ?? item.userType),
    IsDoctor: (() => {
      const raw = str(
        item.IsDoctor ?? item.isDoctor ?? item.IsUserDoctor ?? item.isUserDoctor,
      ).toLowerCase();
      if (raw === 'yes' || raw === 'true' || raw === '1') return 'Yes';
      if (raw === 'no' || raw === 'false' || raw === '0') return 'No';
      return '';
    })(),
    LogoURL: str(item.LogoURL ?? item.logoURL),
    OpenAIKey: str(item.OpenAIKey ?? item.openAIKey),
    GeminiAPIKey: str(item.GeminiKey ?? item.GeminiAPIKey ?? item.geminiAPIKey),
    OpenAIKeyID: str(item.OpenAIKeyID ?? item.openAIKeyID),
    RazorpayAPIKey: str(item.RAZORPAY_API_KEY ?? item.RazorpayAPIKey ?? item.razorpayAPIKey),
    OpenAIKeyProjectID: str(item.OpenAIKeyProjectID ?? item.openAIKeyProjectID),
    RazorpayAPISecret: str(item.RAZORPAY_API_SECRET ?? item.RazorpayAPISecret ?? item.razorpayAPISecret),
    InitialClinicSymptoms: str(
      item.INITIAL_CLINIC_SYMPTOMS ??
        item.InitialClinicSymptoms ??
        item.initialClinicSymptoms,
    ),
    IntakeSystemPrompt: str(
      item.INTAKE_SYSTEM_PROMPT ??
        item.IntakeSystemPrompt ??
        item.intakeSystemPrompt,
    ),
    InitialClinicInstruction: str(
      item.INITIAL_CLINIC_Instruction ??
        item.InitialClinicInstruction ??
        item.initialClinicInstruction,
    ),
    hasDoctorSuggestion: (() => {
      const raw = str(item.hasDoctorSuggestion ?? item.HasDoctorSuggestion).toLowerCase();
      if (raw === 'yes' || raw === 'true' || raw === '1') return 'Yes';
      return 'No';
    })(),
    IsHmsPortalActive: (() => {
      const raw = str(item.IsHmsPortalActive ?? item.isHmsPortalActive).toLowerCase();
      if (raw === 'yes' || raw === 'true' || raw === '1') return 'Yes';
      return 'No';
    })(),
    hasPayAtCounter: (() => {
      const raw = str(item.hasPayAtCounter ?? item.HasPayAtCounter).toLowerCase();
      if (raw === 'yes' || raw === 'true' || raw === '1') return 'Yes';
      return 'No';
    })(),
    hasAiVoiceConsultation: (() => {
      const raw = str(item.hasAiVoiceConsultation ?? item.HasAiVoiceConsultation ?? item.HasAIVoiceConsultation).toLowerCase();
      if (raw === 'yes' || raw === 'true' || raw === '1') return 'Yes';
      return 'No';
    })(),
    hasAiTextConsultation: (() => {
      const raw = str(item.hasAiTextConsultation ?? item.HasAiTextConsultation ?? item.HasAITextConsultation).toLowerCase();
      if (raw === 'yes' || raw === 'true' || raw === '1') return 'Yes';
      return 'No';
    })(),
    googlemeetcoordinator: (() => {
      const raw = str(
        item.googlemeetcoordinator ??
          item.GoogleMeetCoordinator ??
          item.googleMeetCoordinator,
      );
      if (!raw.trim()) return [''];
      const parts = raw
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      return parts.length > 0 ? parts : [''];
    })(),
  };
}

export function mapOrganizationApiItemToListRow(
  item: OrganizationOnboardingApiRow,
  index: number,
): OrganisationOnboardingListRow | null {
  const rowKey = str(item.rowID ?? item.rowId);
  const formVals = apiOrgItemToFormValues(item);
  if (!rowKey && !formVals.OrganisationName) return null;
  const id = registrationIdAsNumber(item, index);
  return {
    rowKey: rowKey || `org-${id}-${index}`,
    id,
    ...formVals,
  };
}

/**
 * First element of `OrgDetails` JSON array from `getOrgDetails` response.
 */
export function parseFirstOrgDetailsFromWorkflowResponse(data: unknown): OrganizationOnboardingApiRow | null {
  if (!Array.isArray(data) || data.length === 0) return null;
  const first = data[0] as Record<string, unknown>;
  for (const key of ['OrgDetails', 'orgDetails', 'OrgDetail', 'orgDetail']) {
    const raw = first[key];
    if (typeof raw !== 'string' || !raw.trim()) continue;
    try {
      const parsed = JSON.parse(raw.trim()) as unknown;
      if (!Array.isArray(parsed) || parsed.length === 0) return null;
      const row = parsed[0];
      if (row && typeof row === 'object' && !Array.isArray(row)) {
        return row as OrganizationOnboardingApiRow;
      }
    } catch {
      return null;
    }
  }
  return null;
}

export async function fetchOrganizationDetailsForEdit(
  rowID: string,
  signal?: AbortSignal,
): Promise<{ values: OrganisationRegistrationFormValues | null; error: string | null }> {
  const { data, error } = await postToWorkflow<unknown>(
    ORGANIZATION_ONBOARDING_WORKFLOW_ID,
    {
      action: ORGANIZATION_ONBOARDING_GET_ORG_DETAILS_ACTION,
      rowID: rowID.trim(),
    },
    signal,
  );

  if (error) {
    return { values: null, error: error === 'Request cancelled' ? null : error };
  }

  const item = parseFirstOrgDetailsFromWorkflowResponse(data);
  if (!item) {
    return { values: null, error: 'No organisation details returned.' };
  }

  return { values: apiOrgItemToFormValues(item), error: null };
}

export async function fetchExistingOrganizations(
  searchParam: string,
  signal?: AbortSignal,
): Promise<{ items: OrganisationOnboardingListRow[]; error?: string }> {
  const res = await postToWorkflow<unknown>(
    ORGANIZATION_ONBOARDING_WORKFLOW_ID,
    {
      action: ORGANIZATION_ONBOARDING_GET_EXISTING_ORG_ACTION,
      searchParam: searchParam.trim(),
    },
    signal,
  );
  if (res.error) return { items: [], error: res.error };
  const raw = parseOrganizationsFromWorkflowResponse(res.data);
  const items = raw
    .map((row, i) => mapOrganizationApiItemToListRow(row, i))
    .filter((r): r is OrganisationOnboardingListRow => r != null);
  return { items };
}

/**
 * Save payload: PascalCase keys aligned with `Org` / `OrgDetails` rows (`saveOrg` action).
 */
export function buildOrganizationSavePayload(
  form: OrganisationRegistrationFormValues,
  editRowId: string | null | undefined,
  organisationRegistrationId: string | null | undefined,
): Record<string, string> {
  const isEdit = Boolean(editRowId?.trim());
  const payload: Record<string, string> = {
    action: ORGANIZATION_ONBOARDING_SAVE_ORG_ACTION,
    vizmode: isEdit ? 'edit' : 'add',
    OrganisationName: form.OrganisationName.trim(),
    OrganisationPhoneNumber: form.OrganisationPhone.trim(),
    PracticeID: form.PracticeID.trim(),
    Type: form.Type.trim(),
    Initials: form.Initials.trim(),
    Website: form.Website.trim(),
    TitleDescription: form.OrganisationDescription.trim(),
    AddressLine1: form.AddressLine1.trim(),
    AddressLine2: form.AddressLine2.trim(),
    AddressLine3: form.AddressLine3.trim(),
    Pincode: form.Pincode.trim(),
    ContactEmailID: form.ContactEmail.trim(),
    ContactName: form.ContactName.trim(),
    ContactPhoneNumber: form.ContactPhone.trim(),
    ContactTitle: form.Title.trim(),
    ContactSurname: '',
    City: form.City.trim(),
    State: form.State.trim(),
    Country: form.Country.trim(),
    GSTNo: form.GSTNo.trim(),
    DLNo: form.DLNo.trim(),
    HasPharmacy: form.HasPharmacy.trim(),
    Status: '',
    MemberStatus: '',
    OrganisationEmail: form.OrganisationEmail.trim(),
    OrgTagLine: form.OrganisationTagline.trim(),
    UserType: form.UserType.trim(),
    IsDoctor: form.UserType === 'Admin' ? form.IsDoctor.trim() : '',
    LogoURL: form.LogoURL.trim(),
    OpenAIKey: form.OpenAIKey.trim(),
    GeminiKey: form.GeminiAPIKey.trim(),
    OpenAIKeyID: form.OpenAIKeyID.trim(),
    RazorpayAPIKey: form.RazorpayAPIKey.trim(),
    OpenAIKeyProjectID: form.OpenAIKeyProjectID.trim(),
    RazorpayAPISecret: form.RazorpayAPISecret.trim(),
    InitialClinicSymptoms: form.InitialClinicSymptoms.trim(),
    IntakeSystemPrompt: form.IntakeSystemPrompt.trim(),
    InitialClinicInstruction: form.InitialClinicInstruction.trim(),
    hasDoctorSuggestion: form.hasDoctorSuggestion === 'Yes' ? '1' : '0',
    IsHmsPortalActive: form.IsHmsPortalActive === 'Yes' ? '1' : '0',
    hasPayAtCounter: form.hasPayAtCounter === 'Yes' ? '1' : '0',
    hasAiVoiceConsultation: form.hasAiVoiceConsultation === 'Yes' ? '1' : '0',
    hasAiTextConsultation: form.hasAiTextConsultation === 'Yes' ? '1' : '0',
    googlemeetcoordinator: (form.googlemeetcoordinator || [])
      .map((email) => email.trim())
      .filter(Boolean)
      .join(', '),
  };
  if (isEdit) {
    payload.rowID = editRowId!.trim();
    const regId = organisationRegistrationId?.trim();
    if (regId) payload.OrganisationRegistrationID = regId;
  }
  return payload;
}

const ORG_SAVE_DUPLICATE_MESSAGE_KEYS = [
  'OrgPhoneMessage',
  'OrgEmailMessage',
  'UserPhoneMessage',
  'UserEmailMessage',
] as const;

function collectWarningMessagesFromActions(actions: unknown): string[] {
  if (!actions || typeof actions !== 'object' || Array.isArray(actions)) return [];
  const messages = (actions as Record<string, unknown>).messages;
  if (!messages || typeof messages !== 'object' || Array.isArray(messages)) return [];
  const warning = (messages as Record<string, unknown>).warning ?? (messages as Record<string, unknown>).Warning;
  if (!Array.isArray(warning)) return [];
  return warning.map((w) => str(w)).filter(Boolean);
}

/**
 * `saveOrg` may return duplicate-field messages without HTTP error (e.g. OrgPhoneMessage, Actions.messages.warning).
 */
export function interpretOrganizationSaveResponse(data: unknown): {
  success: boolean;
  messages: string[];
} {
  if (!Array.isArray(data) || data.length === 0) return { success: true, messages: [] };

  const row = data[0] as Record<string, unknown>;
  const collected: string[] = [];

  for (const key of ORG_SAVE_DUPLICATE_MESSAGE_KEYS) {
    const msg = str(row[key]);
    if (msg) collected.push(msg);
  }

  collected.push(...collectWarningMessagesFromActions(row.Actions ?? row.actions));

  const messages = [...new Set(collected)];
  return { success: messages.length === 0, messages };
}

export async function saveOrganizationRegistration(
  form: OrganisationRegistrationFormValues,
  editRowId: string | null | undefined,
  organisationRegistrationId: string | null | undefined,
  signal?: AbortSignal,
): Promise<{ data?: unknown; error?: string }> {
  const payload = buildOrganizationSavePayload(form, editRowId, organisationRegistrationId);
  return postToWorkflow<unknown>(ORGANIZATION_ONBOARDING_WORKFLOW_ID, payload, signal);
}
