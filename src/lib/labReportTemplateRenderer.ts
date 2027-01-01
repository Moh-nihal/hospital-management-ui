/**
 * labReportTemplateRenderer.ts
 *
 * Assembles the final lab report HTML entirely on the frontend from
 * the template + reportData payload returned by the Dispatch API.
 *
 * Response shape:
 *   mainTemplate        – outer HTML shell; {Data.Template} = all departments
 *   Departmentloopdata  – per-dept block; {Group.Data} = groups
 *   groupNameLoopdata   – per-group rows; {SubGroup.Data}, {Notes.Data}, etc.
 *   productnameLoopdata – single parameter <tr>
 *   notesData / groupcommetsData / interpretationData / remarksData – group appendages
 *   reportData          – JSON string (or array) of raw worklist items
 */

import { getJwtToken } from '@/lib/authService';

// ─────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────

export interface LabReportTemplatePayload {
  mainTemplate: string;
  Departmentloopdata: string;
  groupNameLoopdata: string;
  productnameLoopdata: string;
  notesData?: string;
  groupcommetsData?: string;
  interpretationData?: string;
  remarksData?: string;
  reportData: string | RawReportItem[];
  jsCodes?: unknown[];
  Actions?: unknown;
}

export interface RawReportItem {
  WorklistItem_GDID?: string;
  WorkOrder_GDID?: string;
  Patient_GDID?: string;
  Deal_GDID?: string;
  Department?: string;
  Group_GDID?: string;
  GroupCode?: string;
  GroupName?: string;
  SubGroup?: string;
  Product_GDID?: string;
  ProductName?: string;
  Methodology?: string;
  SortOrder?: number | string;
  ReportingUnit?: string;
  ReferenceLowerRange?: string;
  ReferenceUpperRange?: string;
  SpecialReference?: string;
  SpecialReferenceFlag?: string;
  Result?: string;
  ResultType?: string;
  ResultStatus?: string;
  IsFirst?: string;
  IsLast?: string;
  FreeTextFlag?: string;
  FreeText?: string;
  Notes?: string;
  Interpretation?: string;
  GroupComments?: string;
  ReferenceComments?: string;
  ReferenceRemarks?: string;
  Remarks?: string;
  [key: string]: unknown;
}

// Context from the page (already fetched, not re-fetched)
export interface LabReportHeaderContext {
  patientName?: string;
  age?: string;
  gender?: string;
  workorderId?: string;
  referredBy?: string;
  patientGdid?: string;
  contactPhone?: string;
  collectionDateTime?: string; // from specimens[0]
  dealId?: string;             // from reportData[0].Deal_GDID as fallback
}

// ─────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────

function s(v: unknown): string {
  const str = String(v ?? '').trim();
  if (str === 'null' || str === 'undefined') return '';
  return str;
}

/** Replace ALL non-overlapping occurrences of needle in haystack. */
function replaceAll(str: string, needle: string, replacement: string): string {
  return str.split(needle).join(replacement);
}

/** Ordered insertion into a Map (preserves first-seen order). */
function pushToMap<V>(map: Map<string, V[]>, key: string, value: V): void {
  if (!map.has(key)) map.set(key, []);
  map.get(key)!.push(value);
}

/** Format current date/time in dd-MM-yyyy HH:mm:ss style. */
function nowFormatted(): string {
  const d = new Date();
  const pad2 = (n: number) => String(n).padStart(2, '0');
  return `${pad2(d.getDate())}-${pad2(d.getMonth() + 1)}-${d.getFullYear()} ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
}

/**
 * Strip HTML tags for inline display when needed.
 * Kept very lightweight — the SpecialReference HTML is rendered as-is
 * so we only strip tags when a plain-text fallback is needed.
 */
function stripHtml(html: string): string {
  return html.replace(/<\/?[^>]+(>|$)/g, '').trim();
}

// ─────────────────────────────────────────────
// Range renderer
// ─────────────────────────────────────────────

function renderRange(item: RawReportItem): string {
  const isSpecial = s(item.SpecialReferenceFlag).toLowerCase() === 'true';
  const specialRef = s(item.SpecialReference);

  if (isSpecial && specialRef) {
    // The SpecialReference field contains HTML (e.g. <p>3-10%</p>).
    // We render it as-is — the containing <td> already has the right font-size.
    return specialRef;
  }

  const lower = s(item.ReferenceLowerRange);
  const upper = s(item.ReferenceUpperRange);
  if (lower || upper) {
    return `${lower} - ${upper}`;
  }

  return '';
}

// ─────────────────────────────────────────────
// Result value renderer (bold if abnormal)
// ─────────────────────────────────────────────

function renderResultValue(item: RawReportItem): string {
  const result = s(item.Result);
  const status = s(item.ResultStatus).toLowerCase();

  if (!result) return '';
  if (status === 'high' || status === 'low') {
    return `<strong>${result}</strong>`;
  }
  return result;
}

// ─────────────────────────────────────────────
// Product row
// ─────────────────────────────────────────────

function buildProductRow(item: RawReportItem, template: string): string {
  let html = template;
  html = replaceAll(html, '{InputParam.ProductName}', s(item.ProductName));
  html = replaceAll(html, '{Methodology.Out}',        s(item.Methodology));
  html = replaceAll(html, '{Result.Value}',            renderResultValue(item));
  html = replaceAll(html, '{InputParam.ReportingUnit}',s(item.ReportingUnit));
  html = replaceAll(html, '{Range.Out}',               renderRange(item));
  return html;
}

// ─────────────────────────────────────────────
// Group (groupNameLoopdata) builder
// ─────────────────────────────────────────────

function buildGroupHtml(
  groupItems: RawReportItem[],
  templates: Pick<
    LabReportTemplatePayload,
    'groupNameLoopdata' | 'productnameLoopdata' | 'notesData' | 'groupcommetsData' | 'interpretationData' | 'remarksData'
  >
): string {
  // Separate items that have no subgroup from those that do (preserve insertion order)
  const noSubGroup: RawReportItem[] = [];
  const subGroupMap: Map<string, RawReportItem[]> = new Map();

  for (const item of groupItems) {
    const sg = s(item.SubGroup);
    if (!sg) {
      noSubGroup.push(item);
    } else {
      pushToMap(subGroupMap, sg, item);
    }
  }

  // Build {SubGroup.Data}: no-subgroup rows first, then named subgroups
  let subGroupData = '';

  for (const item of noSubGroup) {
    subGroupData += buildProductRow(item, templates.productnameLoopdata);
  }

  for (const [sgName, sgItems] of subGroupMap) {
    // Subgroup header row (styled to match the screenshot)
    subGroupData += `<tr><td colspan="4" style="padding:6px 4px 2px 4px;font-size:12px;font-weight:700;color:#333;">${sgName}</td></tr>`;
    for (const item of sgItems) {
      subGroupData += buildProductRow(item, templates.productnameLoopdata);
    }
  }

  // The IsLast item carries group-level notes/comments/interpretation/remarks.
  // If there are multiple IsLast = "True" items for a group (shouldn't happen
  // in practice), we take the last one in array order.
  const lastItem = [...groupItems].reverse().find(i => s(i.IsLast).toLowerCase() === 'true')
    ?? groupItems[groupItems.length - 1];

  // FreeText (no template supplied by server — we build a minimal row)
  const freeTextVal = s(lastItem?.FreeText);
  const freeTextFlag = s(lastItem?.FreeTextFlag).toLowerCase() === 'true';
  const freeTextData = freeTextVal && freeTextFlag
    ? `<tr><td colspan="4" style="padding:4px;font-size:13px;">${freeTextVal}</td></tr>`
    : '';

  const notesHtml = s(lastItem?.Notes) && templates.notesData
    ? replaceAll(templates.notesData, '{FilterWorklistForNotes.Notes}', s(lastItem?.Notes))
    : '';

  const commentsHtml = s(lastItem?.GroupComments) && templates.groupcommetsData
    ? replaceAll(templates.groupcommetsData, '{FilterWorklistForNotes.GroupComments}', s(lastItem?.GroupComments))
    : '';

  const interpretationHtml = s(lastItem?.Interpretation) && templates.interpretationData
    ? replaceAll(templates.interpretationData, '{FilterWorklistForNotes.Interpretation}', s(lastItem?.Interpretation))
    : '';

  // remarksData uses {FilterWorklistForNotes.ReferenceRemarks}
  const remarksVal = s(lastItem?.ReferenceRemarks) || s(lastItem?.Remarks);
  const remarksHtml = remarksVal && templates.remarksData
    ? replaceAll(templates.remarksData, '{FilterWorklistForNotes.ReferenceRemarks}', remarksVal)
    : '';

  let groupHtml = templates.groupNameLoopdata;
  groupHtml = replaceAll(groupHtml, '{FilterWorklist.GroupName}',  s(groupItems[0]?.GroupName));
  groupHtml = replaceAll(groupHtml, '{SubGroup.Data}',              subGroupData);
  groupHtml = replaceAll(groupHtml, '{FreeText.Data}',              freeTextData);
  groupHtml = replaceAll(groupHtml, '{Notes.Data}',                 notesHtml);
  groupHtml = replaceAll(groupHtml, '{Comments.Data}',              commentsHtml);
  groupHtml = replaceAll(groupHtml, '{Interpretation.Data}',        interpretationHtml);
  groupHtml = replaceAll(groupHtml, '{Remarks.Data}',               remarksHtml);
  groupHtml = replaceAll(groupHtml, '{HistopathologyFile.Data}',    '');

  return groupHtml;
}

// ─────────────────────────────────────────────
// Department (Departmentloopdata) builder
// ─────────────────────────────────────────────

function buildDepartmentHtml(
  deptName: string,
  deptItems: RawReportItem[],
  templates: Parameters<typeof buildGroupHtml>[1] & Pick<LabReportTemplatePayload, 'Departmentloopdata'>
): string {
  // Group items by GroupName (preserve first-seen order)
  const groupMap: Map<string, RawReportItem[]> = new Map();
  for (const item of deptItems) {
    pushToMap(groupMap, s(item.GroupName) || '(ungrouped)', item);
  }

  let groupsHtml = '';
  for (const [, groupItems] of groupMap) {
    groupsHtml += buildGroupHtml(groupItems, templates);
  }

  let deptHtml = templates.Departmentloopdata;
  deptHtml = replaceAll(deptHtml, '{InputParam.Department}', deptName);
  deptHtml = replaceAll(deptHtml, '{Group.Data}',             groupsHtml);
  return deptHtml;
}

// ─────────────────────────────────────────────
// Patient-info placeholder replacer
// ─────────────────────────────────────────────

function fillPatientPlaceholders(
  html: string,
  ctx: LabReportHeaderContext,
  firstItem: RawReportItem | undefined
): string {
  const patientName = s(ctx.patientName);
  // mainTemplate uses three separate placeholders for title/name/surname.
  // Since header.patientName is already the combined string, we put it all
  // in PatientName and clear the others.
  html = replaceAll(html, '{FilterPatientInfo.Title}',              '');
  html = replaceAll(html, '{FilterPatientInfo.PatientName}',        patientName);
  html = replaceAll(html, '{FilterPatientInfo.PatientSurname}',     '');
  html = replaceAll(html, '{FilterPatientInfo.Patient_GDID}',       s(ctx.patientGdid) || s(firstItem?.Patient_GDID));
  html = replaceAll(html, '{FilterPatientInfo.Age}',                s(ctx.age));
  html = replaceAll(html, '{FilterPatientInfo.Gender}',             s(ctx.gender));
  html = replaceAll(html, '{FilterPatientInfo.ContactPhoneNumber}', s(ctx.contactPhone));
  html = replaceAll(html, '{FilterPatientInfo.Deal_ID}',            s(ctx.dealId) || s(firstItem?.Deal_GDID));

  html = replaceAll(html, '{FilterSpecimens.CollectionDateTime}',   s(ctx.collectionDateTime));
  html = replaceAll(html, '{FetchCurrentDate.DateTime}',            nowFormatted());
  html = replaceAll(html, '{Refferedby.Name}',                      s(ctx.referredBy));
  html = replaceAll(html, '{InputParam.WorkOrder_GDID}',            s(ctx.workorderId) || s(firstItem?.WorkOrder_GDID));

  // {Type.Out} — label for the deal/visit ID row (OPID, IPID, Deal ID, …)
  // We don't know the exact label from the frontend context, so default to "Deal ID".
  html = replaceAll(html, '{Type.Out}', 'Deal ID');

  return html;
}

// ─────────────────────────────────────────────
// Footer placeholder replacer
// ─────────────────────────────────────────────

function fillFooterPlaceholders(html: string): string {
  // Signature image — requires user token for auth
  const token = getJwtToken() ?? '';
  html = replaceAll(html, '{user-token}', token);

  // Department info — not available from frontend; clear gracefully
  html = replaceAll(html, '{FileDetails.FileFullPath}',   '');
  html = replaceAll(html, '{FilterDepartment.Name}',      '');
  html = replaceAll(html, '{FilterDepartment.Description}', '');

  return html;
}

// ─────────────────────────────────────────────
// Entry point
// ─────────────────────────────────────────────

/**
 * Returns true when `data` (the raw dispatch API response) is a
 * client-side template payload that must be rendered by this module.
 */
export function isLabReportTemplatePayload(data: unknown): boolean {
  if (!Array.isArray(data) || !data[0]) return false;
  const first = data[0];
  return typeof first.mainTemplate === 'string' && typeof first.reportData !== 'undefined';
}

/**
 * Assembles the final, ready-to-render HTML report from the template payload
 * and the already-loaded page context (patient / header info).
 */
export function renderLabReportTemplate(
  payload: LabReportTemplatePayload,
  ctx: LabReportHeaderContext = {}
): string {
  // 1. Parse reportData
  let items: RawReportItem[] = [];
  try {
    const raw = payload.reportData;
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    items = Array.isArray(parsed) ? parsed : [];
  } catch (e) {
    console.error('[LabReport] Failed to parse reportData:', e);
  }

  // Sort by SortOrder so the order is deterministic
  items = [...items].sort((a, b) => {
    const sa = Number(a.SortOrder ?? 0);
    const sb = Number(b.SortOrder ?? 0);
    return sa - sb;
  });

  // 2. Group by Department (preserve first-seen order)
  const deptMap: Map<string, RawReportItem[]> = new Map();
  for (const item of items) {
    pushToMap(deptMap, s(item.Department) || 'General', item);
  }

  // 3. Build all department HTML blocks
  let assembledBody = '';
  for (const [deptName, deptItems] of deptMap) {
    assembledBody += buildDepartmentHtml(deptName, deptItems, payload);
  }

  // 4. Splice assembled body into mainTemplate.
  //
  // Three response shapes exist:
  //  A. Old: mainTemplate has <tbody>{Data.Template}</tbody>  → replace that block
  //  B. Old fallback: mainTemplate has bare {Data.Template}   → plain replace
  //  C. New: mainTemplate is pre-filled, no placeholder        → inject between </thead> and <tfoot>
  let html = payload.mainTemplate;

  const tbodyPattern = /<tbody[^>]*>\s*\{Data\.Template\}\s*<\/tbody>/i;
  const plainPattern = /\{Data\.Template\}/;

  if (tbodyPattern.test(html)) {
    // Shape A
    html = html.replace(tbodyPattern, assembledBody);
  } else if (plainPattern.test(html)) {
    // Shape B
    html = replaceAll(html, '{Data.Template}', assembledBody);
  } else {
    // Shape C — new pre-filled format: inject between </thead> and <tfoot>
    // This inserts the department <tbody> blocks as siblings of thead/tfoot.
    if (/<tfoot/i.test(html)) {
      html = html.replace(/<tfoot/i, `${assembledBody}\n<tfoot`);
    } else if (/<\/table>/i.test(html)) {
      html = html.replace(/<\/table>/i, `${assembledBody}\n</table>`);
    } else {
      html += assembledBody;
    }
  }

  // 5. Fill patient / header placeholders (no-op for new format where they're pre-filled)
  const firstItem = items[0];
  html = fillPatientPlaceholders(html, ctx, firstItem);

  // 6. Fill footer placeholders (no-op for new format where they're pre-filled)
  html = fillFooterPlaceholders(html);

  return html;
}
