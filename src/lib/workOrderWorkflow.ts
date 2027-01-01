/* eslint-disable @typescript-eslint/no-explicit-any */

import { postToWorkflow } from "@/lib/api";

export const WORK_ORDER_CREATE_WF = "wf-workordercreate";

const APPOINTMENT_BILL_LIST_WF = "wf-appointmentsummarybilllist";

/** First element's `Out` string → JSON.parse → expect array (packages / groups). */
function parseWorkflowFirstOutJsonArray(data: unknown): any[] {
  if (!data || !Array.isArray(data) || data.length === 0) return [];
  const out = (data[0] as Record<string, unknown>)?.Out;
  if (typeof out !== "string" || !out.trim()) return [];
  try {
    const parsed = JSON.parse(out.trim()) as unknown;
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function sliceJsonObject(raw: string): string | null {
  const s = raw.trim();
  const start = s.indexOf("{");
  const end = s.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) return null;
  return s.slice(start, end + 1);
}

/**
 * Accepts: array of JSON strings, `{ Out: string }`, or a plain object.
 * Finds first `{` through last `}` and JSON.parse.
 */
export function parseWorkOrderDetailsResponse(raw: unknown): Record<string, unknown> | null {
  if (raw == null) return null;
  if (typeof raw === "object" && !Array.isArray(raw)) {
    const o = raw as Record<string, unknown>;
    if (typeof o.Out === "string") {
      const slice = sliceJsonObject(o.Out);
      if (slice) {
        try {
          return JSON.parse(slice) as Record<string, unknown>;
        } catch {
          return null;
        }
      }
    }
    return o;
  }
  if (Array.isArray(raw)) {
    for (const el of raw) {
      if (typeof el === "string") {
        const slice = sliceJsonObject(el);
        if (slice) {
          try {
            return JSON.parse(slice) as Record<string, unknown>;
          } catch {
            /* continue */
          }
        }
      } else if (el && typeof el === "object") {
        const parsed = parseWorkOrderDetailsResponse(el);
        if (parsed) return parsed;
      }
    }
    return null;
  }
  if (typeof raw === "string") {
    const slice = sliceJsonObject(raw);
    if (!slice) return null;
    try {
      return JSON.parse(slice) as Record<string, unknown>;
    } catch {
      return null;
    }
  }
  return null;
}

function firstDataRow(data: unknown): Record<string, unknown> | null {
  if (!data || !Array.isArray(data) || data.length === 0) return null;
  const row = data[0];
  if (row && typeof row === "object" && !Array.isArray(row)) return row as Record<string, unknown>;
  return null;
}

function parseMaybeJsonArray(val: unknown): any[] {
  if (Array.isArray(val)) return val;
  if (typeof val === "string" && val.trim()) {
    try {
      const p = JSON.parse(val.trim()) as unknown;
      return Array.isArray(p) ? p : [];
    } catch {
      return [];
    }
  }
  return [];
}

/** Line inside a product group (`products` JSON) or package (`groups` JSON). */
export type WorkOrderCatalogChildRow = {
  id: string;
  code: string;
  name: string;
  price: number;
  tat?: string;
};

function parseNestedFromProductsField(raw: unknown): WorkOrderCatalogChildRow[] {
  const arr = parseMaybeJsonArray(raw);
  const out: WorkOrderCatalogChildRow[] = [];
  for (const el of arr) {
    if (!el || typeof el !== "object" || Array.isArray(el)) continue;
    const r = el as Record<string, unknown>;
    const name = String(r.name ?? r.Name ?? "").trim();
    const code = String(r.code ?? r.Code ?? "").trim();
    const id = String(r.id ?? r.ID ?? "").trim();
    const price =
      Number(r.productprice ?? r.ProductPrice ?? r.price ?? r.Price ?? 0) || 0;
    if (!name && !code && !id) continue;
    const tatRaw = r.tat ?? r.TAT;
    const tat =
      tatRaw != null && String(tatRaw).trim() !== "" ? String(tatRaw).trim() : undefined;
    out.push({
      id: id || `${code || "row"}-${name || out.length}`,
      code,
      name: name || "—",
      price,
      tat,
    });
  }
  return out;
}

function parseNestedFromPackageGroupsField(raw: unknown): WorkOrderCatalogChildRow[] {
  const arr = parseMaybeJsonArray(raw);
  const out: WorkOrderCatalogChildRow[] = [];
  for (const el of arr) {
    if (!el || typeof el !== "object" || Array.isArray(el)) continue;
    const r = el as Record<string, unknown>;
    const name = String(r.name ?? r.Name ?? "").trim();
    const code = String(r.code ?? r.Code ?? "").trim();
    const id = String(r.id ?? r.ID ?? "").trim();
    const price = Number(r.price ?? r.Price ?? 0) || 0;
    if (!name && !code && !id) continue;
    out.push({
      id: id || `${code || "row"}-${name || out.length}`,
      code,
      name: name || "—",
      price,
    });
  }
  return out;
}

export type WorkOrderPackageApiRow = {
  id: string;
  name?: string;
  description?: string;
  price?: number | string;
  code?: string;
  /** From getPackages `ItemType`. */
  itemType?: string;
  /** Parsed from `groups` string on package rows. */
  includedGroups?: WorkOrderCatalogChildRow[];
};

export type WorkOrderGroupApiRow = {
  id: string;
  name?: string;
  category?: string;
  specialty?: string;
  description?: string;
  price?: number | string;
  code?: string;
  /** From getGroups `ProductType` (maps to selectedTests.ItemType). */
  itemType?: string;
  /** Parsed from `products` string on group rows. */
  subProducts?: WorkOrderCatalogChildRow[];
};

function normalizePackageRow(r: any, i: number): WorkOrderPackageApiRow {
  const includedGroups = parseNestedFromPackageGroupsField(r?.groups ?? r?.Groups);
  const itemTypeRaw = r?.ItemType ?? r?.itemType ?? r?.ProductType ?? r?.productType;
  const itemType =
    itemTypeRaw != null && String(itemTypeRaw).trim() !== "" ? String(itemTypeRaw).trim() : undefined;
  return {
    id: String(r?.id ?? r?.ID ?? r?.Item_GDID ?? r?.Package_GDID ?? r?.rowID ?? `pkg-${i}`),
    name: r?.name ?? r?.Name ?? r?.PackageName ?? r?.Title,
    description: r?.description ?? r?.Description ?? r?.Summary,
    price: r?.price ?? r?.Price ?? r?.Amount,
    code: r?.code ?? r?.Code ?? r?.ItemCode ?? "",
    ...(itemType ? { itemType } : {}),
    ...(includedGroups.length > 0 ? { includedGroups } : {}),
  };
}

function normalizeGroupRow(r: any, i: number): WorkOrderGroupApiRow {
  const subProducts = parseNestedFromProductsField(r?.products ?? r?.Products);
  const itemTypeRaw = r?.ProductType ?? r?.productType ?? r?.ItemType ?? r?.itemType;
  const itemType =
    itemTypeRaw != null && String(itemTypeRaw).trim() !== "" ? String(itemTypeRaw).trim() : undefined;
  return {
    id: String(r?.id ?? r?.ID ?? r?.Item_GDID ?? r?.Group_GDID ?? r?.Product_GDID ?? r?.rowID ?? `grp-${i}`),
    name: r?.name ?? r?.Name ?? r?.ProductName ?? r?.Title,
    category: r?.category ?? r?.Category ?? r?.Dept,
    specialty: r?.specialty ?? r?.Specialty ?? r?.Speciality,
    description: r?.description ?? r?.Description,
    price: r?.price ?? r?.Price ?? r?.Amount,
    code: r?.code ?? r?.Code ?? r?.ItemCode ?? "",
    ...(itemType ? { itemType } : {}),
    ...(subProducts.length > 0 ? { subProducts } : {}),
  };
}

export async function getWorkOrderPackages(
  dealID: string,
  signal?: AbortSignal,
): Promise<{ items?: WorkOrderPackageApiRow[]; error?: string }> {
  const id = dealID?.trim() ?? "";
  if (!id) return { error: "Missing deal ID" };
  const res = await postToWorkflow<any>(WORK_ORDER_CREATE_WF, { action: "getPackages", dealID: id }, signal);
  if (res.error) return { error: res.error };
  const fromOut = parseWorkflowFirstOutJsonArray(res.data);
  const rows = fromOut.length ? fromOut : parseMaybeJsonArray(firstDataRow(res.data)?.Packages ?? firstDataRow(res.data)?.packages);
  return { items: rows.map(normalizePackageRow) };
}

export async function getWorkOrderGroups(
  dealID: string,
  signal?: AbortSignal,
): Promise<{ items?: WorkOrderGroupApiRow[]; error?: string }> {
  const id = dealID?.trim() ?? "";
  if (!id) return { error: "Missing deal ID" };
  const res = await postToWorkflow<any>(WORK_ORDER_CREATE_WF, { action: "getGroups", dealID: id }, signal);
  if (res.error) return { error: res.error };
  const fromOut = parseWorkflowFirstOutJsonArray(res.data);
  const rows = fromOut.length
    ? fromOut
    : parseMaybeJsonArray(firstDataRow(res.data)?.Groups ?? firstDataRow(res.data)?.groups ?? firstDataRow(res.data)?.Products);
  return { items: rows.map(normalizeGroupRow) };
}

export type WorkOrderDetailsParsed = {
  patientId?: string;
  dealId?: string;
  title?: string;
  patientName?: string;
  patientSurname?: string;
  age?: string;
  gender?: string;
  appointmentSummary?: string;
  orderDatetime?: string;
  status?: string;
};

function mapDetailsRecord(rec: Record<string, unknown> | null): WorkOrderDetailsParsed | null {
  if (!rec) return null;
  const g = (k: string) => {
    const v = rec[k] ?? rec[k.charAt(0).toUpperCase() + k.slice(1)];
    return v != null && String(v).trim() !== "" ? String(v).trim() : undefined;
  };
  return {
    patientId: g("patientId") ?? g("Patient_GDID") ?? g("PatientGDID"),
    dealId: g("dealId") ?? g("DealID") ?? g("Deal_Id"),
    title: g("title") ?? g("Title"),
    patientName: g("patientName") ?? g("PatientName") ?? g("Name"),
    patientSurname: g("patientSurname") ?? g("PatientSurname") ?? g("Surname"),
    age: g("age") ?? g("Age"),
    gender: g("gender") ?? g("Gender"),
    appointmentSummary: g("appointmentSummary") ?? g("AppointmentSummary") ?? g("PatientSummary"),
    orderDatetime: g("orderDatetime") ?? g("OrderDatetime") ?? g("OrderDateTime") ?? g("CreatedOn"),
    status: g("status") ?? g("Status"),
  };
}

export async function getWorkOrderDetailsRow(
  dealID: string,
  signal?: AbortSignal,
  workorderid?: string | null,
): Promise<{ details?: WorkOrderDetailsParsed | null; error?: string; patient?: Record<string, unknown> }> {
  const id = dealID?.trim() ?? "";
  if (!id) return { error: "Missing deal ID", details: null };
  const wo = workorderid?.trim() ?? "";
  const payload: Record<string, unknown> = { action: "getWorkOrderDetails", dealID: id };
  if (wo) {
    payload.workorderid = wo;
    payload.workOrderId = wo;
  }
  const res = await postToWorkflow<any>(WORK_ORDER_CREATE_WF, payload, signal);
  if (res.error) return { error: res.error, details: null };
  const row = firstDataRow(res.data);
  const outStr = row?.Out ?? row?.out;
  const detailsRaw =
    typeof outStr === "string"
      ? parseWorkOrderDetailsResponse(outStr)
      : parseWorkOrderDetailsResponse(res.data) ?? (row as Record<string, unknown> | null);
  const details = mapDetailsRecord(detailsRaw);
  let patient: Record<string, unknown> | undefined;
  const pd = row?.PatientDetails ?? row?.patientDetails;
  if (typeof pd === "string") {
    try {
      const p = JSON.parse(pd) as unknown;
      if (Array.isArray(p) && p[0] && typeof p[0] === "object") patient = p[0] as Record<string, unknown>;
      else if (p && typeof p === "object" && !Array.isArray(p)) patient = p as Record<string, unknown>;
    } catch {
      /* ignore */
    }
  }
  return { details, patient };
}

export type SaveWorkOrderAssignedTest = {
  type: string;
  id: string;
  code: string;
  name: string;
  quantity: number;
  price: number;
  /** Existing WorkOrderItem_GDID from getWorkOrderData; null for new catalog picks. */
  itemId: string | null;
  /** From getWorkOrderData / catalog when available. */
  category?: string;
  itemType?: string;
  IsDiscount?: string | boolean;
};

/** Bulk / workflow shape for saveWorkOrder (kept alongside assignedTests during migration). */
export type SaveWorkOrderSelectedTest = {
  WorkOrderItem_GDID: string;
  Type: string;
  Item_GDID: string;
  ItemCode: string;
  ItemName: string;
  Quantity: string;
  ItemPrice: string;
  TotalAmount: string;
  ItemType: string;
  Category: string;
  ItemAmount: string;
  Deal_GDID: string;
  Patient_GDID: string;
  Title: string;
  Name: string;
  Surname: string;
  /** Same UUID for every line in one saveWorkOrder call; new UUID each save. */
  BulkInsertID?: string;
  IsDiscount?: string | boolean;
};

export type SaveWorkOrderBody = {
  patientId: string;
  dealId: string;
  title: string;
  patientName: string;
  patientSurname: string;
  age: string;
  gender: string;
  appointmentSummary: string;
  orderDatetime: string;
  status: string;
  price: string;
  assignedTests: SaveWorkOrderAssignedTest[];
  /** Same lines as assignedTests in bulk workflow shape; preferred going forward. */
  selectedTests?: SaveWorkOrderSelectedTest[];
  workOrderId?: string;
  workorderid?: string;
  IsDiscount?: boolean | string;
};

function newWorkOrderItemGdid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
}

/** Maps assignedTests (+ patient/deal header) into selectedTests for saveWorkOrder. */
export function mapAssignedTestsToSelectedTests(
  assignedTests: SaveWorkOrderAssignedTest[],
  header: Pick<
    SaveWorkOrderBody,
    "patientId" | "dealId" | "title" | "patientName" | "patientSurname"
  >,
  extras?: { categoryByItemId?: Record<string, string>; itemTypeByItemId?: Record<string, string> },
): SaveWorkOrderSelectedTest[] {
  const dealGdid = String(header.dealId ?? "").trim();
  const patientGdid = String(header.patientId ?? "").trim();
  const title = String(header.title ?? "").trim();
  const name = String(header.patientName ?? "").trim();
  const surname = String(header.patientSurname ?? "").trim();
  const categoryByItemId = extras?.categoryByItemId ?? {};
  const itemTypeByItemId = extras?.itemTypeByItemId ?? {};

  return assignedTests.map((t) => {
    const qty = Number.isFinite(t.quantity) && t.quantity > 0 ? t.quantity : 1;
    const unit = Number.isFinite(t.price) ? t.price : 0;
    const lineTotal = unit * qty;
    const type = String(t.type ?? "group").trim() || "group";
    const itemGdid = String(t.id ?? "").trim();
    // Existing lines: WorkOrderItem_GDID from getWorkOrderData (via itemId). New lines: fresh UUID.
    const workOrderItemGdid =
      t.itemId != null && String(t.itemId).trim() !== ""
        ? String(t.itemId).trim()
        : newWorkOrderItemGdid();
    const category =
      String(t.category ?? "").trim() ||
      (itemGdid && categoryByItemId[itemGdid]?.trim()) ||
      "Investigation";
    const itemType =
      String(t.itemType ?? "").trim() ||
      (itemGdid && itemTypeByItemId[itemGdid]?.trim()) ||
      "";

    return {
      WorkOrderItem_GDID: workOrderItemGdid,
      Type: type,
      Item_GDID: itemGdid,
      ItemCode: String(t.code ?? "").trim(),
      ItemName: String(t.name ?? "").trim(),
      Quantity: String(qty),
      ItemPrice: String(unit),
      TotalAmount: String(lineTotal),
      ItemType: itemType,
      Category: category,
      ItemAmount: String(lineTotal),
      Deal_GDID: dealGdid,
      Patient_GDID: patientGdid,
      Title: title,
      Name: name,
      Surname: surname,
      ...(t.IsDiscount !== undefined ? { IsDiscount: t.IsDiscount } : {}),
    };
  });
}

function isLabTestItemType(value: unknown): boolean {
  return String(value ?? "").trim().toLowerCase() === "lab test";
}

function isPackageType(value: unknown): boolean {
  return String(value ?? "").trim().toLowerCase() === "package";
}

export async function saveWorkOrder(
  dealID: string,
  body: SaveWorkOrderBody,
  signal?: AbortSignal,
): Promise<Awaited<ReturnType<typeof postToWorkflow>>> {
  const id = dealID?.trim() ?? "";
  const assignedTests = Array.isArray(body.assignedTests) ? body.assignedTests : [];
  const selectedTests = Array.isArray(body.selectedTests)
    ? body.selectedTests
    : mapAssignedTestsToSelectedTests(assignedTests, body);
  const bulkInsertId = newWorkOrderItemGdid();
  const selectedTestsWithBulk = selectedTests.map((t) => ({
    ...t,
    BulkInsertID: bulkInsertId,
  }));
  const selectedByItemGdid = new Map(
    selectedTestsWithBulk.map((t) => [String(t.Item_GDID ?? "").trim(), t] as const),
  );
  const newlySelectedIds = new Set(
    selectedTestsWithBulk
      .map((t) => String(t.Item_GDID ?? "").trim())
      .filter(Boolean),
  );
  const labItems = assignedTests.filter((t) => {
    const itemId = String(t.id ?? "").trim();
    if (!newlySelectedIds.has(itemId)) return false;
    const selectedRow = selectedByItemGdid.get(itemId);
    return (
      isLabTestItemType(t.itemType) ||
      isPackageType(t.type) ||
      isLabTestItemType(selectedRow?.ItemType) ||
      isPackageType(selectedRow?.Type)
    );
  });
  const isLabSelected = labItems.length > 0 ? "true" : "false";
  const workOrderItemGDIDs = assignedTests
    .map((t) => {
      const existing = String(t.itemId ?? "").trim().replace(/,+$/g, "");
      if (existing) return existing;
      const fromSelected = selectedByItemGdid.get(String(t.id ?? "").trim());
      return String(fromSelected?.WorkOrderItem_GDID ?? "").trim().replace(/,+$/g, "");
    })
    .filter(Boolean)
    .join(",");
  const itemsCount = assignedTests.length;
  const idName = assignedTests
    .map((t) => String(t.name ?? "").trim())
    .filter(Boolean)
    .join(",");
  const quantityJoined = assignedTests
    .map((t) => {
      const q = Number(t.quantity);
      return Number.isFinite(q) && q > 0 ? String(q) : "1";
    })
    .join("+");
  const priceTotal = assignedTests.reduce((sum, t) => {
    const qty = Number.isFinite(t.quantity) && t.quantity > 0 ? t.quantity : 1;
    const unit = Number.isFinite(t.price) ? t.price : 0;
    return sum + unit * qty;
  }, 0);
  return postToWorkflow<any>(
    WORK_ORDER_CREATE_WF,
    {
      action: "saveWorkOrder",
      dealID: id,
      ...body,
      assignedTests,
      selectedTests: selectedTestsWithBulk,
      BulkInsertID: bulkInsertId,
      isLabSelected,
      labItems,
      WorkOrderItemGDIDs: workOrderItemGDIDs,
      Price: priceTotal,
      Items: itemsCount,
      IDName: idName,
      Quantity: quantityJoined,
    },
    signal,
  );
}

export type EditServiceDateBody = {
  id: string;
  type: string;
  rowid: string;
  RequestedOn: string;
};

export type EditQuantityBody = {
  id: string;
  type: string;
  rowid: string;
  Quantity: string;
};

export type EditPriceBody = {
  id: string;
  type: string;
  rowid: string;
  Price: string;
};

export type EditDiscountBody = {
  id: string;
  type: string;
  rowid: string;
  Discount: string;
  DiscountAmount?: string;
};

export type EditGlobalDiscountBody = {
  id: string;
  type: string;
  Discount: string;
};

async function postEditAction(
  action: string,
  body: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<{ data?: unknown; error?: string }> {
  const res = await postToWorkflow<any>(WORK_ORDER_CREATE_WF, { action, ...body }, signal);
  return { data: res.data, error: res.error };
}

export function editServiceDate(
  body: EditServiceDateBody,
  signal?: AbortSignal,
): Promise<{ data?: unknown; error?: string }> {
  return postEditAction("editServiceDate", body as unknown as Record<string, unknown>, signal);
}

export function editQuantity(
  body: EditQuantityBody,
  signal?: AbortSignal,
): Promise<{ data?: unknown; error?: string }> {
  return postEditAction("editQuantity", body as unknown as Record<string, unknown>, signal);
}

export function editPrice(
  body: EditPriceBody,
  signal?: AbortSignal,
): Promise<{ data?: unknown; error?: string }> {
  return postEditAction("editPrice", body as unknown as Record<string, unknown>, signal);
}

export function editDiscount(
  body: EditDiscountBody,
  signal?: AbortSignal,
): Promise<{ data?: unknown; error?: string }> {
  return postEditAction("editDiscount", body as unknown as Record<string, unknown>, signal);
}

export function editGlobalDiscount(
  body: EditGlobalDiscountBody,
  signal?: AbortSignal,
): Promise<{ data?: unknown; error?: string }> {
  return postEditAction("editGlobalDiscount", body as unknown as Record<string, unknown>, signal);
}

export type DeleteWorkOrderItemRowRef = { rowID: string };

export type DeleteWorkOrderItemBody = {
  rows: DeleteWorkOrderItemRowRef[];
  dna_filter_val: string;
};

export async function deleteWorkOrderItem(
  body: DeleteWorkOrderItemBody,
  signal?: AbortSignal,
): Promise<{ data?: unknown; error?: string }> {
  const res = await postToWorkflow<any>(
    WORK_ORDER_CREATE_WF,
    { action: "deleteItem", rows: body.rows, dna_filter_val: body.dna_filter_val },
    signal,
  );
  return { data: res.data, error: res.error };
}

export type WorkOrderItemApiRow = {
  rowID: string;
  Item_GDID?: string;
  WorkOrderItem_GDID?: string | null;
  ItemCode?: string;
  ItemName?: string;
  RequestedOn?: string;
  ItemDescription?: string;
  Quantity?: number | string;
  ItemPrice?: number | string;
  Discount?: number | string;
  ItemAmount?: number | string;
  TotalAmount?: number | string;
  Type?: string;
  ItemType?: string;
  Category?: string;
  DiscountAmount?: number | string;
};

function normalizeWorkOrderItem(obj: any, index: number): WorkOrderItemApiRow {
  const rowID = String(
    obj?.rowID ?? obj?.RowID ?? obj?.row_id ?? obj?.WorkOrderItem_GDID ?? obj?.workOrderItem_GDID ?? `row-${index}`,
  );
  const workOrderItemGdidRaw =
    obj?.WorkOrderItem_GDID ?? obj?.workOrderItem_GDID ?? obj?.ItemId ?? null;
  const workOrderItemGdid =
    workOrderItemGdidRaw != null && String(workOrderItemGdidRaw).trim() !== ""
      ? String(workOrderItemGdidRaw).trim()
      : null;
  return {
    rowID,
    Item_GDID: obj?.Item_GDID ?? obj?.item_GDID ?? obj?.ItemGDID ?? obj?.Product_GDID,
    WorkOrderItem_GDID: workOrderItemGdid,
    ItemCode: obj?.ItemCode ?? obj?.itemCode ?? obj?.Code,
    ItemName: obj?.ItemName ?? obj?.itemName ?? obj?.Name ?? obj?.ProductName,
    RequestedOn: obj?.RequestedOn ?? obj?.requestedOn ?? obj?.ServiceDate,
    ItemDescription: obj?.ItemDescription ?? obj?.itemDescription ?? obj?.Description,
    Quantity: obj?.Quantity ?? obj?.quantity ?? obj?.Qty,
    ItemPrice: obj?.ItemPrice ?? obj?.itemPrice ?? obj?.Price ?? obj?.UnitPrice,
    Discount: obj?.Discount ?? obj?.discount ?? obj?.LineDiscount ?? obj?.DiscPercentage,
    ItemAmount: obj?.ItemAmount ?? obj?.itemAmount ?? obj?.SubTotal,
    TotalAmount: obj?.TotalAmount ?? obj?.totalAmount ?? obj?.LineTotal ?? obj?.Amount,
    Type: obj?.Type ?? obj?.type,
    ItemType: obj?.ItemType ?? obj?.itemType,
    Category: obj?.Category ?? obj?.category,
    DiscountAmount: obj?.DiscountAmount ?? obj?.discountAmount ?? obj?.AddDiscAmount,
  };
}

function collectWorkOrderItemRowsDeep(node: unknown, out: any[], depth = 0): void {
  if (depth > 14 || node == null) return;
  if (Array.isArray(node)) {
    for (const el of node) collectWorkOrderItemRowsDeep(el, out, depth + 1);
    return;
  }
  if (typeof node === "object") {
    const o = node as Record<string, unknown>;
    const keys = Object.keys(o);
    const looksLikeLine =
      (o.rowID != null || o.RowID != null || o.WorkOrderItem_GDID != null) &&
      (o.ItemName != null || o.ItemCode != null || o.Quantity != null || o.ItemPrice != null);
    if (looksLikeLine) {
      out.push(o);
      return;
    }
    for (const k of keys) {
      const v = o[k];
      if (
        k === "WorkOrderItems" ||
        k === "workOrderItems" ||
        k === "rows" ||
        k === "Rows" ||
        k === "Items" ||
        k === "LineItems" ||
        k === "AssignedTests" ||
        k === "Out" ||
        k === "out"
      ) {
        collectWorkOrderItemRowsDeep(v, out, depth + 1);
      }
    }
  }
}

function extractItemsArrayFromGetWorkOrderData(data: unknown): any[] {
  const row = firstDataRow(data);
  if (!row) {
    const arr = parseWorkflowFirstOutJsonArray(data);
    if (arr.length && typeof arr[0] === "object") return arr;
    return [];
  }

  const tryKeys = ["WorkOrderItems", "workOrderItems", "rows", "Rows", "Items", "LineItems", "AssignedTests"];
  for (const k of tryKeys) {
    const v = row[k];
    const parsed = parseMaybeJsonArray(v);
    if (parsed.length) return parsed;
  }

  const out = row.Out ?? row.out;
  if (typeof out === "string") {
    const arr = parseWorkflowFirstOutJsonArray([{ Out: out }]);
    if (arr.length) return arr;
    const details = parseWorkOrderDetailsResponse(out);
    if (details && Array.isArray((details as any).items)) return (details as any).items;
  }

  const bag: any[] = [];
  collectWorkOrderItemRowsDeep(row, bag);
  if (bag.length) return bag;

  const fallbackArr = parseWorkflowFirstOutJsonArray(data);
  return fallbackArr;
}

/** Numeric percent 0–100 from workflow row / nested object. */
function coalesceNumberish(...vals: unknown[]): number | undefined {
  for (const v of vals) {
    if (v == null || v === "") continue;
    const n = typeof v === "number" ? v : parseFloat(String(v).replace(/%/g, "").trim());
    if (Number.isFinite(n)) return n;
  }
  return undefined;
}

/**
 * Reads global / additional discount percent from a getWorkOrderData-style response body.
 */
export function extractGlobalDiscountPercentFromWorkOrderResponse(data: unknown): number | undefined {
  const row = firstDataRow(data);
  if (!row) {
    const arr = parseWorkflowFirstOutJsonArray(data);
    if (arr.length && typeof arr[0] === "object") {
      return extractGlobalDiscountPercentFromWorkOrderResponse([arr[0]]);
    }
    return undefined;
  }

  const direct = coalesceNumberish(
    row.AddDiscPercentage,
    row.addDiscPercentage,
    row.GlobalDiscountPercent,
    row.globalDiscountPercent,
    row.GlobalDiscount,
    row.globalDiscount,
    row.AdditionalDiscount,
    row.additionalDiscount,
    row.AdditionalDiscountPercent,
    row.HeaderDiscount,
    row.headerDiscount,
    row.DiscountPercent,
    row.BillDiscountPercent,
  );
  if (direct !== undefined && direct >= 0 && direct <= 100) return direct;
  if (direct !== undefined && direct > 0 && direct <= 1) return direct * 100;

  const out = row.Out ?? row.out;
  if (typeof out === "string") {
    const slice = sliceJsonObject(out);
    if (slice) {
      try {
        const inner = JSON.parse(slice) as Record<string, unknown>;
        const nested = extractGlobalDiscountPercentFromWorkOrderResponse([inner]);
        if (nested !== undefined) return nested;
      } catch {
        /* ignore */
      }
    }
  }

  return undefined;
}

function parseBillListFromWorkflowData(data: unknown): any[] {
  if (!data || !Array.isArray(data) || data.length === 0) return [];
  const rawStr = (data[0] as Record<string, unknown>)?.BillList;
  if (typeof rawStr !== "string" || !rawStr.trim()) return [];
  try {
    const parsed = JSON.parse(rawStr) as unknown;
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function billRowMatchesWorkOrder(b: any, workOrderId: string): boolean {
  const wo = workOrderId.trim().toLowerCase();
  if (!wo) return false;
  const candidates = [
    b?.ReferenceID,
    b?.referenceID,
    b?.WorkOrder_GDID,
    b?.workOrder_GDID,
    b?.WorkOrderGDID,
    b?.workOrderGDID,
    b?.rowID,
    b?.RowID,
    b?.Sale_GDID,
    b?.sale_GDID,
  ]
    .filter((x) => x != null && String(x).trim() !== "")
    .map((x) => String(x).trim().toLowerCase());
  return candidates.includes(wo);
}

function extractGlobalDiscountFromBillRow(b: any): number | undefined {
  const pct = coalesceNumberish(
    b?.AddDiscPercentage,
    b?.addDiscPercentage,
    b?.Add_Disc_Percentage,
    b?.GlobalDiscountPercent,
    b?.globalDiscountPercent,
    b?.BillDiscountPercent,
    b?.billDiscountPercent,
    b?.AdditionalDiscount,
    b?.additionalDiscount,
    b?.HeaderDiscountPercent,
    b?.ConsolidatedDiscountPercent,
  );
  if (pct === undefined) return undefined;
  if (pct > 0 && pct < 1) return pct * 100;
  if (pct >= 0 && pct <= 100) return pct;
  return undefined;
}

function inferGlobalDiscountFromLineItems(b: any): number | undefined {
  const lines = b?.LineItems ?? b?.lineItems ?? b?.Items ?? b?.BillLines;
  const arr = parseMaybeJsonArray(lines);
  if (!arr.length) return undefined;
  const pcts: number[] = [];
  for (const line of arr) {
    const isGlobal =
      String(line?.Type ?? line?.type ?? "").toLowerCase().includes("global") ||
      String(line?.Description ?? line?.description ?? "")
        .toLowerCase()
        .includes("global discount");
    if (!isGlobal) continue;
    const p = coalesceNumberish(line?.DiscountPercent, line?.discountPercent, line?.AddDiscPercentage, line?.Rate);
    if (p !== undefined) pcts.push(p > 0 && p <= 1 ? p * 100 : p);
  }
  if (!pcts.length) return undefined;
  return pcts[0];
}

async function fetchGlobalDiscountFromBillList(
  dealID: string,
  workOrderGDID: string,
  signal?: AbortSignal,
): Promise<number | undefined> {
  const deal = dealID?.trim() ?? "";
  const wo = workOrderGDID?.trim() ?? "";
  if (!deal || !wo) return undefined;
  const { data, error } = await postToWorkflow<any>(
    APPOINTMENT_BILL_LIST_WF,
    { action: "getBillList", DealID: deal },
    signal,
  );
  if (error || !data) return undefined;
  const bills = parseBillListFromWorkflowData(data);
  for (const b of bills) {
    if (!billRowMatchesWorkOrder(b, wo)) continue;
    const fromFields = extractGlobalDiscountFromBillRow(b);
    if (fromFields !== undefined) return fromFields;
    const inferred = inferGlobalDiscountFromLineItems(b);
    if (inferred !== undefined) return inferred;
  }
  return undefined;
}

function extractDealIdFromWorkOrderData(data: unknown): string | undefined {
  const row = firstDataRow(data);
  if (!row) return undefined;
  const v =
    row.DealID ?? row.dealID ?? row.Deal_Id ?? row.AppointmentID ?? row.appointmentId ?? row.VisitID ?? row.visitID;
  return v != null && String(v).trim() !== "" ? String(v).trim() : undefined;
}

export type GetWorkOrderDataResult = {
  items: WorkOrderItemApiRow[];
  error?: string;
  globalDiscountPercent?: number;
  details?: WorkOrderDetailsParsed | null;
  header?: any;
};

export async function getWorkOrderData(
  workOrderGDID: string,
  signal?: AbortSignal,
  options?: {
    dealId?: string | null;
    /** Skip the getBillList fallback for the additional-discount percent (callers that do not need it). */
    skipBillListDiscountFallback?: boolean;
  },
): Promise<GetWorkOrderDataResult> {
  const id = workOrderGDID?.trim() ?? "";
  if (!id) return { items: [], error: "Missing work order id" };

  const res = await postToWorkflow<any>(
    WORK_ORDER_CREATE_WF,
    { action: "getWorkOrderData", workOrderGDID: id },
    signal,
  );
  if (res.error) return { items: [], error: res.error };

  const rawRows = extractItemsArrayFromGetWorkOrderData(res.data);
  const items = rawRows.map((r, i) => normalizeWorkOrderItem(r, i));

  let details: WorkOrderDetailsParsed | null = null;
  let headerData: any = null;
  const row = firstDataRow(res.data);
  const out = row?.Out ?? row?.out;
  if (typeof out === "string") {
    details = mapDetailsRecord(parseWorkOrderDetailsResponse(out));
  }

  if (row) {
    const headerStr = row.WorkOderHeader ?? row.WorkOrderHeader ?? row.workOrderHeader;
    if (typeof headerStr === "string" && headerStr.trim()) {
      try {
        const parsed = JSON.parse(headerStr.trim());
        if (Array.isArray(parsed) && parsed[0]) {
          headerData = parsed[0];
        }
      } catch {
        /* ignore */
      }
    }
  }

  let globalDiscountPercent = extractGlobalDiscountPercentFromWorkOrderResponse(res.data);
  // The work order header carries AddDiscPercentage in most responses — read it before
  // considering the (extra round trip) getBillList fallback.
  if (globalDiscountPercent === undefined && headerData) {
    globalDiscountPercent = extractGlobalDiscountPercentFromWorkOrderResponse([headerData]);
  }
  if (globalDiscountPercent === undefined && !options?.skipBillListDiscountFallback) {
    const dealFromResponse = extractDealIdFromWorkOrderData(res.data);
    const deal = (options?.dealId?.trim() || dealFromResponse || "").trim();
    if (deal) {
      globalDiscountPercent = await fetchGlobalDiscountFromBillList(deal, id, signal);
    }
  }

  return { items, globalDiscountPercent, details, header: headerData };
}

const WO_GDID_KEY_REGEX = /WorkOrder[_\s]?GDID/i;

function pickWorkOrderGdidFromObject(o: Record<string, unknown>): string | null {
  for (const [k, v] of Object.entries(o)) {
    if (!WO_GDID_KEY_REGEX.test(k)) continue;
    if (v != null && String(v).trim() !== "") return String(v).trim();
  }
  for (const k of [
    "WorkOrder_GDID",
    "workOrder_GDID",
    "WorkOrderGDID",
    "workOrderGDID",
    "workorderid",
    "WorkOrderId",
    "workOrderId",
  ]) {
    const v = o[k];
    if (v != null && String(v).trim() !== "") return String(v).trim();
  }
  return null;
}

function extractWorkOrderGdidFromUrlString(s: string): string | null {
  const patterns = [
    /\/WorkOrderGDID\/([^/?#\s]+)/i,
    /\/work-order\/([^/?#\s]+)/i,
    /[?&]workOrderGDID=([^&]+)/i,
    /[?&]workorderid=([^&]+)/i,
    /[?&]workOrder=([^&]+)/i,
    /[?&]WorkOrder_GDID=([^&]+)/i,
  ];
  for (const re of patterns) {
    const m = re.exec(s);
    if (m?.[1]) {
      try {
        return decodeURIComponent(m[1].trim());
      } catch {
        return m[1].trim();
      }
    }
  }
  return null;
}

function walkForWorkOrderGdid(node: unknown, depth = 0): string | null {
  if (depth > 18 || node == null) return null;
  if (typeof node === "string") {
    const fromUrl = extractWorkOrderGdidFromUrlString(node);
    if (fromUrl) return fromUrl;
    const slice = sliceJsonObject(node);
    if (slice) {
      try {
        const p = JSON.parse(slice) as unknown;
        const inner = walkForWorkOrderGdid(p, depth + 1);
        if (inner) return inner;
      } catch {
        /* ignore */
      }
    }
    return null;
  }
  if (Array.isArray(node)) {
    for (const el of node) {
      const g = walkForWorkOrderGdid(el, depth + 1);
      if (g) return g;
    }
    return null;
  }
  if (typeof node === "object") {
    const o = node as Record<string, unknown>;
    const direct = pickWorkOrderGdidFromObject(o);
    if (direct) return direct;
    for (const v of Object.values(o)) {
      const g = walkForWorkOrderGdid(v, depth + 1);
      if (g) return g;
    }
  }
  return null;
}

export type ConsolidateWorkorderItem = {
  Payment_GDID?: number;
  Product_GDID?: string;
  ProductName?: string;
  ItemName?: string;
  Quantity?: string | number;
  Rate?: number;
  SalesRate?: number;
  ItemPrice?: number;
  Discount?: string | number;
  DiscountAmount?: string | number;
  ExpiryDate?: string;
  TaxPercentage?: string;
  SGSTPercentage?: string;
  SGSTAmount?: string;
  CGSTPercentage?: string;
  CGSTAmount?: string;
  IGSTPercentage?: string;
  IGSTAmount?: string;
  Tax?: number;
  TotalAmount?: number;
  ConsolidateBillNumber?: string | number;
  InvoiceNumber?: string | number;
  WorkOrder_GDID?: string;
  Organization_GDID?: string | number;
};

/** A single Pharmacy line-item from the consolidate response. */
export type ConsolidatePharmacyItem = {
  Payment_GDID?: number;
  Product_GDID?: string;
  ProductName?: string;
  Name?: string;
  Quantity?: string | number;
  Rate?: number;
  SalesRate?: number;
  Price?: number;
  Discount?: string | number;
  DiscountAmount?: string | number;
  ExpiryDate?: string;
  TaxPercentage?: string | number;
  SGSTPercentage?: string | number;
  SGSTAmount?: string | number;
  CGSTPercentage?: string | number;
  CGSTAmount?: string | number;
  IGSTPercentage?: string | number;
  IGSTAmount?: string | number;
  Tax?: number;
  TaxAmount?: number;
  TotalAmount?: number;
  Total?: number;
  InvoiceNumber?: string | number;
  InvoiceID?: string | number;
  Sale_ID?: string | number;
  Organization_GDID?: string | number;
};

/** A single SalesReturn line-item from the consolidate response. */
export type ConsolidateSalesReturnItem = {
  Tax: number | string;
  ProductName: string;
  ExpiryDate: string;
  SGSTPercentage: number;
  SGSTAmount: number;
  CGSTPercentage: number;
  CGSTAmount: number;
  IGSTPercentage: number;
  IGSTAmount: number;
  TotalAmount: number;
  InvoiceID?: string | number;
  ReturnID?: string | number;
  ReturnStatus?: string;
  Organization_GDID?: string | number;
};

export type ConsolidateBillStatusItem = {
  Payment_GDID?: number;
  ReferenceID?: string | number;
  BillNumber?: string | number;
  PaymentStatus: string;
  ReferenceType?: string;
};

export type ConsolidateSRBillNumItem = {
  Payment_GDID: number;
  ReferenceID: string | number;
};

export type ConsolidateRemainingBalanceItem = {
  Payment_GDID: number;
  ReferenceID?: string | number;
  RemainingBalance: number;
  DiscountAmount?: number;
};

export type ConsolidateBillResult = {
  workorderItems: ConsolidateWorkorderItem[];
  pharmacyItems: ConsolidatePharmacyItem[];
  salesReturnItems: ConsolidateSalesReturnItem[];
  workorderBills: ConsolidateBillStatusItem[];
  pharmacyBills: ConsolidateBillStatusItem[];
  salesReturnBills: ConsolidateBillStatusItem[];
  srBillNums: ConsolidateSRBillNumItem[];
  remainingBalances: ConsolidateRemainingBalanceItem[];
  advanceAmount?: number;
  error?: string;
};

/**
 * Fetch consolidated work-order items for multiple Payment GDIDs in a **single** workflow call.
 * The response contains three JSON-stringified arrays: Workorder, Pharmacy, SalesReturn.
 * Used by the Consolidate Bill page to display all selected bill items at once.
 */
export async function getConsolidateWorkOrderDataByPaymentGDIDs(
  paymentGDIDs: string[],
  referenceIDs: string[] = [],
  dealID?: string,
  signal?: AbortSignal,
): Promise<ConsolidateBillResult> {
  if (!paymentGDIDs.length)
    return {
      workorderItems: [],
      pharmacyItems: [],
      salesReturnItems: [],
      workorderBills: [],
      pharmacyBills: [],
      salesReturnBills: [],
      srBillNums: [],
      remainingBalances: [],
      error: "No Payment GDIDs provided",
    };

  const res = await postToWorkflow<any>(
    WORK_ORDER_CREATE_WF,
    { action: "getConsolidateData", PaymentGDIDs: paymentGDIDs, ReferenceIDs: referenceIDs, dealID },
    signal,
  );
  if (res.error)
    return {
      workorderItems: [],
      pharmacyItems: [],
      salesReturnItems: [],
      workorderBills: [],
      pharmacyBills: [],
      salesReturnBills: [],
      srBillNums: [],
      remainingBalances: [],
      error: res.error,
    };

  const row = firstDataRow(res.data);

  const workorderItems: ConsolidateWorkorderItem[] = parseMaybeJsonArray(
    row?.Workorder ?? row?.workorder ?? row?.WorkOrder,
  );
  const pharmacyItems: ConsolidatePharmacyItem[] = parseMaybeJsonArray(
    row?.Pharmacy ?? row?.pharmacy,
  );
  const salesReturnItems: ConsolidateSalesReturnItem[] = parseMaybeJsonArray(
    row?.SalesReturn ?? row?.salesReturn ?? row?.SalesReturns,
  );

  const workorderBills: ConsolidateBillStatusItem[] = parseMaybeJsonArray(
    row?.WorkorderBill ?? row?.workorderBill,
  );
  const pharmacyBills: ConsolidateBillStatusItem[] = parseMaybeJsonArray(
    row?.PharmacyBill ?? row?.pharmacyBill,
  );
  const salesReturnBills: ConsolidateBillStatusItem[] = parseMaybeJsonArray(
    row?.SalesReturnBill ?? row?.salesReturnBill,
  );
  
  const srBillNums: ConsolidateSRBillNumItem[] = parseMaybeJsonArray(
    row?.SRBillNum ?? row?.srBillNum,
  );

  const remainingBalances: ConsolidateRemainingBalanceItem[] = parseMaybeJsonArray(
    row?.RemainingBalance ?? row?.remainingBalance,
  );

  const advanceAmountStr = row?.AdvanceAmount ?? row?.advanceAmount;
  const advanceAmount = advanceAmountStr != null ? Number(advanceAmountStr) : undefined;

  return {
    workorderItems,
    pharmacyItems,
    salesReturnItems,
    workorderBills,
    pharmacyBills,
    salesReturnBills,
    srBillNums,
    remainingBalances,
    advanceAmount: Number.isNaN(advanceAmount) ? undefined : advanceAmount,
  };
}

/** Resolves work order GDID from saveWorkOrder workflow JSON (rows, Out, redirect URLs, etc.). */
export function extractWorkOrderGdidFromSaveResponse(data: unknown): string | null {
  if (data == null) return null;
  if (Array.isArray(data) && data.length > 0) {
    const first = data[0];
    if (first && typeof first === "object") {
      const row = first as Record<string, unknown>;
      const fromRow = pickWorkOrderGdidFromObject(row);
      if (fromRow) return fromRow;
      const out = row.Out ?? row.out;
      if (typeof out === "string") {
        const fromOut = walkForWorkOrderGdid(out);
        if (fromOut) return fromOut;
      }
    }
    const w = walkForWorkOrderGdid(data);
    if (w) return w;
  } else {
    const w = walkForWorkOrderGdid(data);
    if (w) return w;
  }
  return null;
}
