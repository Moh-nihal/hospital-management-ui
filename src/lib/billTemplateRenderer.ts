/**
 * Client-side bill assembly from backend templates.
 * Reusable across bill UIs; wire callers one by one as each API moves to this shape.
 */

export type BillTemplatePayload = {
  mainTemplate: string;
  tableTemplate: string;
  items: string;
  taxbreakdownTemplate?: string;
  /** Present for IP/OP categorized bills; absent for pharmacy GST invoices. */
  categories?: string;
  categoryTemplate?: string;
};

type BillCategory = {
  Category: string;
  CategorySortOrder?: string | number;
};

type BillItem = {
  Particulars?: string;
  Description?: string;
  Qty?: string | number;
  ServiceDate?: string;
  Rate?: string | number;
  Discount?: string | number;
  Amount?: string | number;
  Category?: string;
  // Pharmacy / GST invoice fields
  ProductName?: string;
  Quantity?: string | number;
  SalesRate?: string | number;
  Strength?: string;
  MedicineType?: string;
  BatchNo?: string;
  HSNCode?: string;
  ExpiryDate?: string;
  SGSTPercentage?: string | number;
  SGSTAmount?: string | number;
  CGSTPercentage?: string | number;
  CGSTAmount?: string | number;
  IGSTPercentage?: string | number;
  IGSTAmount?: string | number;
  Tax?: string | number;
  TaxPercentage?: string | number;
  TaxableValue?: string | number;
  TotalAmount?: string | number;
  MRP?: string | number;
  // Sales return
  InvoiceID?: string | number;
  BatchNumber?: string;
  ReturnedQuantity?: string | number;
  ReturnedQTY?: string | number;
  SaleRatePerUnit?: string | number;
  UnitPrice?: string | number;
  Payment_GDID?: string | number;
  TaxRate?: string | number;
  [key: string]: unknown;
};

const ITEM_ROW_WITH_SERVICE_DATE = `<tr>
  <td style="border: 1px solid #ccc; padding: 4px;width:60%;">{InputParam.Particulars}{InputParam.DescriptionBlock}</td>
  <td style="border: 1px solid #ccc; padding: 4px; text-align: right;">{InputParam.ServiceDate}</td>
  <td style="border: 1px solid #ccc; padding: 4px; text-align: right;">{InputParam.Rate}</td>
  <td style="border: 1px solid #ccc; padding: 4px; text-align: right;">{InputParam.Discount}</td>
  <td style="border: 1px solid #ccc; padding: 4px; text-align: right;">{InputParam.Qty}</td>
  <td style="border: 1px solid #ccc; padding: 4px; text-align: right;">{InputParam.Amount}</td>
</tr>`;

/** Outpatient tables often omit Service Date (Particulars, Rate, Discount, Qty, Amount). */
const ITEM_ROW_WITHOUT_SERVICE_DATE = `<tr>
  <td style="border: 1px solid #ccc; padding: 4px;width:60%;">{InputParam.Particulars}{InputParam.DescriptionBlock}</td>
  <td style="border: 1px solid #ccc; padding: 4px; text-align: right;">{InputParam.Rate}</td>
  <td style="border: 1px solid #ccc; padding: 4px; text-align: right;">{InputParam.Discount}</td>
  <td style="border: 1px solid #ccc; padding: 4px; text-align: right;">{InputParam.Qty}</td>
  <td style="border: 1px solid #ccc; padding: 4px; text-align: right;">{InputParam.Amount}</td>
</tr>`;

function resolveItemRowTemplate(
  tableTemplate: string,
  categoryTemplate?: string,
): string {
  if (categoryTemplate?.trim()) return categoryTemplate.trim();
  const hasServiceDateCol =
    /Service\s*Date/i.test(tableTemplate) ||
    tableTemplate.includes("{InputParam.ServiceDate}");
  return hasServiceDateCol ? ITEM_ROW_WITH_SERVICE_DATE : ITEM_ROW_WITHOUT_SERVICE_DATE;
}

const BILL_HTML_WRAPPER = (html: string) =>
  `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width, initial-scale=1.0"/><title>Invoice</title><style>
html, body { margin: 0; padding: 0; }
body {
  background: #e8eef3;
  color: #000;
  font-family: Arial, Helvetica, sans-serif;
  min-height: 100vh;
}
.toolbar {
  position: sticky;
  top: 0;
  z-index: 20;
  display: flex;
  gap: 8px;
  justify-content: center;
  padding: 12px 16px;
  border-bottom: 1px solid #e5e7eb;
  background: #f8fafc;
}
.btn {
  appearance: none;
  border: 1px solid #cbd5e1;
  background: #fff;
  color: #0f172a;
  padding: 8px 14px;
  border-radius: 6px;
  cursor: pointer;
  font-size: 14px;
}
.btn:hover { background: #f1f5f9; }
.btn-primary {
  background: #2563eb;
  border-color: #2563eb;
  color: #fff;
}
.btn-primary:hover { background: #1d4ed8; }
.stage {
  display: flex;
  justify-content: center;
  padding: 24px 16px 40px;
  box-sizing: border-box;
}
.sheet {
  width: 210mm;
  max-width: 100%;
  box-sizing: border-box;
  background: #fff;
  color: #000;
  padding: 12mm 10mm;
  box-shadow: 0 8px 28px rgba(15, 23, 42, 0.12);
  border: 1px solid #dbe3ec;
}
/* IP patient / bill info lives in nested tables inside the repeating thead.
   Keep item amount columns (tbody) unchanged — they use inline text-align. */
.sheet thead table table th,
.sheet thead table table td {
  text-align: left !important;
}
/* When Address is omitted, left column has fewer rows than bill info —
   stretch both nested tables so bottom borders stay aligned. */
.sheet thead td[width="50%"],
.sheet thead td[width='50%'] {
  vertical-align: top;
  height: 1px;
}
.sheet thead td[width="50%"] > table,
.sheet thead td[width='50%'] > table {
  height: 100%;
  border-collapse: collapse;
}
.sheet thead td[width="50%"] > table tr:last-child > th,
.sheet thead td[width="50%"] > table tr:last-child > td,
.sheet thead td[width='50%'] > table tr:last-child > th,
.sheet thead td[width='50%'] > table tr:last-child > td {
  height: 100%;
}
@media print {
  body { background: #fff; }
  .toolbar { display: none !important; }
  .stage { padding: 0; display: block; }
  .sheet {
    width: auto;
    max-width: none;
    margin: 0;
    padding: 0;
    box-shadow: none;
    border: none;
  }
}
</style></head><body>
  <div class="toolbar no-print">
    <button class="btn btn-primary" type="button" onclick="window.print()">Print</button>
    <button class="btn" type="button" onclick="window.close()">Close</button>
  </div>
  <div class="stage"><div class="sheet">${html}</div></div>
</body></html>`;

function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function parseJsonField<T>(raw: unknown, label: string): T {
  if (raw == null) {
    throw new Error(`Missing ${label} in bill template payload`);
  }
  if (typeof raw !== "string") {
    return raw as T;
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new Error(`Empty ${label} in bill template payload`);
  }
  try {
    return JSON.parse(trimmed) as T;
  } catch {
    throw new Error(`Invalid JSON for ${label}`);
  }
}

function replaceAll(haystack: string, needle: string, replacement: string): string {
  return haystack.split(needle).join(replacement);
}

function fillPlaceholders(template: string, map: Record<string, string>): string {
  let out = template;
  for (const [key, value] of Object.entries(map)) {
    out = replaceAll(out, `{${key}}`, value);
  }
  return out;
}

function extractMainHtml(mainTemplateRaw: unknown): string {
  const parsed = parseJsonField<unknown>(mainTemplateRaw, "mainTemplate");

  if (typeof parsed === "string" && parsed.trim()) {
    return parsed;
  }

  if (Array.isArray(parsed) && parsed.length > 0) {
    const first = parsed[0];
    if (typeof first === "string" && first.trim()) return first;
    if (first && typeof first === "object") {
      const row = first as Record<string, unknown>;
      const value = row.Value ?? row.value ?? row.HTML ?? row.Html ?? row.html;
      if (typeof value === "string" && value.trim()) return value;
    }
  }

  if (parsed && typeof parsed === "object") {
    const row = parsed as Record<string, unknown>;
    const value = row.Value ?? row.value ?? row.HTML ?? row.Html ?? row.html;
    if (typeof value === "string" && value.trim()) return value;
  }

  throw new Error("mainTemplate is missing a Value HTML string");
}

function normalizePayload(data: unknown): BillTemplatePayload | null {
  if (data == null) return null;
  const row = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | null;
  if (!row || typeof row !== "object") return null;

  const mainTemplate = row.mainTemplate;
  const tableTemplate = row.tableTemplate;
  const categories = row.categories;
  const items = row.items;

  // Pharmacy: mainTemplate + tableTemplate (row) + items (no categories)
  // IP/OP: same fields plus categories
  if (
    typeof mainTemplate !== "string" ||
    typeof tableTemplate !== "string" ||
    (typeof items !== "string" && !Array.isArray(items))
  ) {
    return null;
  }

  const categoryTemplate =
    typeof row.categoryTemplate === "string" && row.categoryTemplate.trim()
      ? row.categoryTemplate
      : undefined;

  const taxbreakdownTemplate =
    typeof row.taxbreakdownTemplate === "string" && row.taxbreakdownTemplate.trim()
      ? row.taxbreakdownTemplate
      : undefined;

  const hasCategories =
    typeof categories === "string" || Array.isArray(categories);

  return {
    mainTemplate,
    tableTemplate,
    items: typeof items === "string" ? items : JSON.stringify(items),
    taxbreakdownTemplate,
    categories: hasCategories
      ? typeof categories === "string"
        ? categories
        : JSON.stringify(categories)
      : undefined,
    categoryTemplate,
  };
}

/** True when the workflow response is the client-side bill template shape. */
export function isBillTemplatePayload(data: unknown): boolean {
  return normalizePayload(data) != null;
}

/**
 * Receipts / fully server-filled documents: only `mainTemplate` with HTML in Value.
 * No tableTemplate / items to assemble.
 */
export function extractFilledMainTemplateHtml(data: unknown): string | null {
  if (data == null) return null;
  const row = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | null;
  if (!row || typeof row !== "object") return null;
  if (typeof row.mainTemplate !== "string" || !row.mainTemplate.trim()) return null;

  // Prefer full assembly path when line-item templates are present.
  if (isBillTemplatePayload(data)) return null;

  try {
    return extractMainHtml(row.mainTemplate);
  } catch {
    return null;
  }
}

/** Pharmacy GST invoices / sales-return slips use tableTemplate as a single <tr> row. */
function isPharmacyRowTableTemplate(tableTemplate: string): boolean {
  const trimmed = tableTemplate.trim();
  return (
    /^<tr[\s>]/i.test(trimmed) ||
    /\{InputParam\.(name|BatchNo|HSNCode|ExpiryDate|quantity|MRP|price)\}/i.test(
      tableTemplate,
    ) ||
    /\{Input\.(ProductName|BatchNumber|ReturnedQTY|UnitPrice|TotalAmount)\}/i.test(
      tableTemplate,
    )
  );
}

function buildItemRow(item: BillItem, rowTemplate: string): string {
  const description = String(item.Description ?? "").trim();
  const descriptionBlock = description ? ` <br> ${escapeHtml(description)}` : "";

  // Prefer DescriptionBlock when using the default template; also support legacy Description placeholder.
  return fillPlaceholders(rowTemplate, {
    "InputParam.Particulars": escapeHtml(item.Particulars ?? ""),
    "InputParam.Description": description ? `<br> ${escapeHtml(description)}` : "",
    "InputParam.DescriptionBlock": descriptionBlock,
    "InputParam.ServiceDate": escapeHtml(item.ServiceDate ?? ""),
    "InputParam.Rate": escapeHtml(item.Rate ?? ""),
    "InputParam.Discount": escapeHtml(item.Discount ?? ""),
    "InputParam.Qty": escapeHtml(item.Qty ?? ""),
    "InputParam.Amount": escapeHtml(item.Amount ?? ""),
  });
}

/**
 * Resolve a template field name against an item row (pharmacy + sales return aliases).
 */
function resolveItemFieldValue(
  item: BillItem,
  field: string,
  serialNo: number,
): unknown {
  const direct = item[field];
  if (direct !== undefined && direct !== null && String(direct) !== "") {
    return direct;
  }

  const aliases: Record<string, unknown> = {
    // Pharmacy GST (InputParam.*)
    id: serialNo,
    name: item.ProductName ?? item.name,
    strength: item.Strength ?? item.strength,
    BatchNo: item.BatchNo ?? item.BatchNumber,
    ExpiryDate: item.ExpiryDate,
    HSNCode: item.HSNCode,
    quantity: item.Quantity ?? item.quantity ?? item.ReturnedQuantity ?? item.ReturnedQTY,
    MRP: item.MRP ?? item.Rate,
    price: item.price ?? item.SalesRate ?? item.SaleRatePerUnit ?? item.Rate,
    SGSTPercentage: item.SGSTPercentage,
    SGSTAmount: item.SGSTAmount,
    CGSTPercentage: item.CGSTPercentage,
    CGSTAmount: item.CGSTAmount,
    IGSTPercentage: item.IGSTPercentage,
    IGSTAmount: item.IGSTAmount,
    TotalAmount: item.TotalAmount,
    Tax: item.Tax,
    TaxPercentage: item.TaxPercentage,
    TaxRate: item.TaxRate ?? item.TaxPercentage ?? item.Tax,
    Discount: item.Discount,
    MedicineType: item.MedicineType,

    // Sales return (Input.* / BIlledQtyFilter.*)
    ProductName: item.ProductName,
    BatchNumber: item.BatchNumber ?? item.BatchNo,
    Payment_GDID: item.Payment_GDID ?? item.InvoiceID,
    InvoiceID: item.InvoiceID ?? item.Payment_GDID,
    ReturnedQTY: item.ReturnedQTY ?? item.ReturnedQuantity ?? item.Quantity,
    ReturnedQuantity: item.ReturnedQuantity ?? item.ReturnedQTY ?? item.Quantity,
    UnitPrice: item.UnitPrice ?? item.SaleRatePerUnit ?? item.SalesRate ?? item.Rate,
    SaleRatePerUnit: item.SaleRatePerUnit ?? item.UnitPrice ?? item.SalesRate,
  };

  if (aliases[field] !== undefined && aliases[field] !== null) {
    return aliases[field];
  }
  return "";
}

/**
 * Fill a line-item <tr> template for pharmacy GST or sales-return bills.
 * Supports {InputParam.X}, {Input.X}, {BIlledQtyFilter.X}, and similar tokens.
 */
function buildPharmacyItemRow(
  item: BillItem,
  rowTemplate: string,
  serialNo: number,
): string {
  const map: Record<string, string> = {};
  const placeholders = rowTemplate.match(/\{[A-Za-z_][A-Za-z0-9_]*\.[A-Za-z0-9_]+\}/g) ?? [];

  for (const token of placeholders) {
    const key = token.slice(1, -1); // e.g. Input.ProductName
    const dot = key.indexOf(".");
    const field = dot >= 0 ? key.slice(dot + 1) : key;
    map[key] = escapeHtml(resolveItemFieldValue(item, field, serialNo));
  }

  return fillPlaceholders(rowTemplate, map);
}

const DEFAULT_TAX_BREAKDOWN_ROW_TEMPLATE = `<tr style="font-size: 10px;">
  <td style="border: 1px solid #ccc; padding: 4px; text-align: center;">{TaxSlab.TaxableValue}</td>
  <td style="border: 1px solid #ccc; padding: 4px; text-align: center;">{TaxSlab.SGSTRate}</td>
  <td style="border: 1px solid #ccc; padding: 4px; text-align: center;">{TaxSlab.SGSTAmount}</td>
  <td style="border: 1px solid #ccc; padding: 4px; text-align: center;">{TaxSlab.CGSTRate}</td>
  <td style="border: 1px solid #ccc; padding: 4px; text-align: center;">{TaxSlab.CGSTAmount}</td>
  <td style="border: 1px solid #ccc; padding: 4px; text-align: center;">{TaxSlab.TotalTax}</td>
</tr>`;

type TaxSlab = {
  taxPercentage: number;
  sgstRate: number;
  cgstRate: number;
  igstRate: number;
  taxableValue: number;
  sgstAmount: number;
  cgstAmount: number;
  igstAmount: number;
  totalTax: number;
};

function formatTaxRate(rate: number): string {
  if (!Number.isFinite(rate)) return "0%";
  return `${rate}%`;
}

function calculateTaxSlabs(items: BillItem[]): TaxSlab[] {
  const slabMap = new Map<number, TaxSlab>();

  for (const item of items) {
    let sgstRate = Number(item.SGSTPercentage ?? 0);
    let cgstRate = Number(item.CGSTPercentage ?? 0);
    let igstRate = Number(item.IGSTPercentage ?? 0);
    let totalTaxPct = Number(item.TaxPercentage ?? item.TaxRate ?? 0);

    if (!Number.isFinite(sgstRate)) sgstRate = 0;
    if (!Number.isFinite(cgstRate)) cgstRate = 0;
    if (!Number.isFinite(igstRate)) igstRate = 0;
    if (!Number.isFinite(totalTaxPct)) totalTaxPct = 0;

    if (totalTaxPct === 0) {
      if (igstRate > 0) {
        totalTaxPct = igstRate;
      } else if (sgstRate > 0 || cgstRate > 0) {
        totalTaxPct = sgstRate + cgstRate;
      }
    } else {
      if (sgstRate === 0 && cgstRate === 0 && igstRate === 0) {
        sgstRate = totalTaxPct / 2;
        cgstRate = totalTaxPct / 2;
      }
    }

    let taxableValue = 0;
    if (item.TaxableValue !== undefined && item.TaxableValue !== null && item.TaxableValue !== "") {
      taxableValue = Number(item.TaxableValue) || 0;
    } else {
      const salesRate = item.SalesRate ?? item.SaleRatePerUnit ?? item.UnitPrice;
      const qty = Number(item.Quantity ?? item.quantity ?? item.ReturnedQTY ?? item.ReturnedQuantity ?? item.Qty ?? 1) || 1;
      if (salesRate !== undefined && salesRate !== null && salesRate !== "") {
        taxableValue = (Number(salesRate) || 0) * qty;
      } else {
        const totalAmt = Number(item.TotalAmount ?? item.Amount ?? 0);
        const itemTax = Number(item.Tax ?? (Number(item.SGSTAmount ?? 0) + Number(item.CGSTAmount ?? 0)));
        if (totalAmt > 0 && itemTax > 0) {
          taxableValue = totalAmt - itemTax;
        } else {
          taxableValue = (Number(item.Rate ?? item.price ?? 0) || 0) * qty;
        }
      }
    }

    const itemSgstAmt = item.SGSTAmount !== undefined && item.SGSTAmount !== null && item.SGSTAmount !== ""
      ? Number(item.SGSTAmount) || 0
      : taxableValue * (sgstRate / 100);

    const itemCgstAmt = item.CGSTAmount !== undefined && item.CGSTAmount !== null && item.CGSTAmount !== ""
      ? Number(item.CGSTAmount) || 0
      : taxableValue * (cgstRate / 100);

    const itemIgstAmt = item.IGSTAmount !== undefined && item.IGSTAmount !== null && item.IGSTAmount !== ""
      ? Number(item.IGSTAmount) || 0
      : taxableValue * (igstRate / 100);

    const itemTotalTax = item.Tax !== undefined && item.Tax !== null && item.Tax !== ""
      ? Number(item.Tax) || 0
      : (itemSgstAmt + itemCgstAmt + itemIgstAmt);

    const slabKey = Number(totalTaxPct.toFixed(2));
    const existing = slabMap.get(slabKey);
    if (existing) {
      existing.taxableValue += taxableValue;
      existing.sgstAmount += itemSgstAmt;
      existing.cgstAmount += itemCgstAmt;
      existing.igstAmount += itemIgstAmt;
      existing.totalTax += itemTotalTax;
    } else {
      slabMap.set(slabKey, {
        taxPercentage: totalTaxPct,
        sgstRate,
        cgstRate,
        igstRate,
        taxableValue,
        sgstAmount: itemSgstAmt,
        cgstAmount: itemCgstAmt,
        igstAmount: itemIgstAmt,
        totalTax: itemTotalTax,
      });
    }
  }

  return Array.from(slabMap.values()).sort((a, b) => a.taxPercentage - b.taxPercentage);
}

function buildTaxBreakdownRows(items: BillItem[], taxbreakdownTemplate?: string): string {
  if (!items || items.length === 0) return "";
  const template = taxbreakdownTemplate?.trim() || DEFAULT_TAX_BREAKDOWN_ROW_TEMPLATE;
  const slabs = calculateTaxSlabs(items);

  return slabs
    .map((slab) => {
      const map: Record<string, string> = {
        "TaxSlab.TaxableValue": slab.taxableValue.toFixed(2),
        "TaxSlab.SGSTRate": formatTaxRate(slab.sgstRate),
        "TaxSlab.SGSTPercentage": String(slab.sgstRate),
        "TaxSlab.SGSTAmount": slab.sgstAmount.toFixed(2),
        "TaxSlab.CGSTRate": formatTaxRate(slab.cgstRate),
        "TaxSlab.CGSTPercentage": String(slab.cgstRate),
        "TaxSlab.CGSTAmount": slab.cgstAmount.toFixed(2),
        "TaxSlab.IGSTRate": formatTaxRate(slab.igstRate),
        "TaxSlab.IGSTPercentage": String(slab.igstRate),
        "TaxSlab.IGSTAmount": slab.igstAmount.toFixed(2),
        "TaxSlab.TotalTax": slab.totalTax.toFixed(2),
        "TaxSlab.TaxRate": formatTaxRate(slab.taxPercentage),
        "TaxSlab.TaxPercentage": String(slab.taxPercentage),
      };
      return fillPlaceholders(template, map);
    })
    .join("\n");
}

function injectTaxBreakdownRows(
  mainHtml: string,
  items: BillItem[],
  taxbreakdownTemplate?: string,
): string {
  const rowsHtml = buildTaxBreakdownRows(items, taxbreakdownTemplate);
  if (!rowsHtml.trim()) return mainHtml;

  // 1. Explicit comment placeholder
  const commentRegex = /<!--\s*(dynamic tax slab rows|Tax Breakdown Rows|TaxBreakdownRows)\s*-->/i;
  if (commentRegex.test(mainHtml)) {
    return mainHtml.replace(commentRegex, rowsHtml);
  }

  // 2. Iterate over individual <table>...</table> blocks in mainHtml
  const tableBlockRegex = /<table\b[^>]*>[\s\S]*?<\/table>/gi;
  let match: RegExpExecArray | null;

  while ((match = tableBlockRegex.exec(mainHtml)) !== null) {
    const fullTableHtml = match[0];
    const tableIndex = match.index;

    // Reject Item Table (contains Item Name, Sl. No, Batch No, HSNCode, etc.)
    const isItemTable = /Item\s*Name|Batch\s*No|Sl\.\s*No|HSNCode/i.test(fullTableHtml);
    if (isItemTable) continue;

    // Check if this table is the Tax Breakdown table
    const hasTaxableValueHeader = /<th\b[^>]*>[\s\S]*?Taxable\s*Value[\s\S]*?<\/th>/i.test(fullTableHtml);
    const hasGstHeaders = /SGST[\s\S]*?CGST/i.test(fullTableHtml) && /Rate[\s\S]*?Amount/i.test(fullTableHtml);
    const isTaxBreakdownTable = hasTaxableValueHeader || hasGstHeaders;

    if (isTaxBreakdownTable) {
      let updatedTableHtml = fullTableHtml;
      if (/<tbody\b[^>]*>/i.test(fullTableHtml)) {
        const tbodyRegex = /(<tbody\b[^>]*>)([\s\S]*?)(<\/tbody>)/i;
        updatedTableHtml = fullTableHtml.replace(tbodyRegex, `$1\n${rowsHtml}\n$3`);
      } else {
        // Insert right before closing </table>
        updatedTableHtml = fullTableHtml.replace(/<\/table>/i, `${rowsHtml}\n</table>`);
      }

      return (
        mainHtml.slice(0, tableIndex) +
        updatedTableHtml +
        mainHtml.slice(tableIndex + fullTableHtml.length)
      );
    }
  }

  return mainHtml;
}

function formatSubTotal(value: number): string {
  if (Number.isInteger(value)) return String(value);
  return value.toFixed(2);
}

function injectChargesHtml(mainHtml: string, chargesHtml: string): string {
  // OP: <!-- Tabular content from dynamic placeholder --> + empty div
  const tabularPlaceholder =
    /(<!--\s*Tabular content from dynamic placeholder\s*-->\s*)(<div\b[^>]*>)\s*(<\/div>)/i;
  if (tabularPlaceholder.test(mainHtml)) {
    return mainHtml.replace(
      tabularPlaceholder,
      `$1$2\n${chargesHtml}\n$3`,
    );
  }

  // IP / OP summary markers
  const summaryMarkers = [
    "<!-- Final Summary -->",
    "<!-- Final Billing Summary -->",
  ];

  for (const marker of summaryMarkers) {
    const markerIndex = mainHtml.indexOf(marker);
    if (markerIndex === -1) continue;

    const before = mainHtml.slice(0, markerIndex);
    const after = mainHtml.slice(markerIndex);

    // Empty charges host immediately before the marker (margin-top: 10px / 16px / etc.)
    const emptyHost =
      /(<div\s+style="[^"]*margin-top:\s*\d+px;?"[^>]*>)\s*(<\/div>)\s*$/i;
    if (emptyHost.test(before)) {
      return before.replace(emptyHost, `$1\n${chargesHtml}\n$2\n\n`) + after;
    }

    return `${before}\n${chargesHtml}\n${after}`;
  }

  // Fallback: insert before the Final Billing Summary heading block
  const summaryHeading = /(<div\b[^>]*>\s*<div\b[^>]*>\s*Final Billing Summary)/i;
  if (summaryHeading.test(mainHtml)) {
    return mainHtml.replace(summaryHeading, `${chargesHtml}\n$1`);
  }

  // Last resort — should be rare
  return `${mainHtml}\n${chargesHtml}`;
}

/** Inject pharmacy line rows into the empty invoice <tbody>. */
function injectPharmacyRowsIntoTbody(mainHtml: string, rowsHtml: string): string {
  const emptyTbody = /(<tbody\b[^>]*>)\s*(<\/tbody>)/i;
  if (emptyTbody.test(mainHtml)) {
    return mainHtml.replace(emptyTbody, `$1\n${rowsHtml}\n$2`);
  }
  // tbody that already has only whitespace / comments
  const sparseTbody = /(<tbody\b[^>]*>)([\s\S]*?)(<\/tbody>)/i;
  const match = sparseTbody.exec(mainHtml);
  if (match && !/<tr\b/i.test(match[2])) {
    return (
      mainHtml.slice(0, match.index) +
      `${match[1]}\n${rowsHtml}\n${match[3]}` +
      mainHtml.slice(match.index + match[0].length)
    );
  }
  throw new Error("Pharmacy bill mainTemplate is missing an empty <tbody> for line items");
}

function buildCategorizedBillHtml(payload: BillTemplatePayload): string {
  const mainHtml = extractMainHtml(payload.mainTemplate);
  const categories = parseJsonField<BillCategory[]>(
    payload.categories ?? "[]",
    "categories",
  );
  const items = parseJsonField<BillItem[]>(payload.items, "items");
  const tableTemplate = payload.tableTemplate;
  const rowTemplate = resolveItemRowTemplate(
    tableTemplate,
    payload.categoryTemplate,
  );

  if (!Array.isArray(categories) || !Array.isArray(items)) {
    throw new Error("categories and items must be arrays");
  }

  const sorted = [...categories].sort((a, b) => {
    const ao = Number(a.CategorySortOrder ?? 0);
    const bo = Number(b.CategorySortOrder ?? 0);
    return (Number.isFinite(ao) ? ao : 0) - (Number.isFinite(bo) ? bo : 0);
  });

  const sections: string[] = [];

  for (const cat of sorted) {
    const categoryName = String(cat.Category ?? "").trim();
    if (!categoryName) continue;

    const catItems = items.filter(
      (item) => String(item.Category ?? "").trim() === categoryName,
    );
    if (catItems.length === 0) continue;

    const rowsHtml = catItems.map((item) => buildItemRow(item, rowTemplate)).join("\n");
    const subTotal = catItems.reduce((sum, item) => {
      const n = Number(item.Amount);
      return sum + (Number.isFinite(n) ? n : 0);
    }, 0);

    sections.push(
      fillPlaceholders(tableTemplate, {
        "InputParam.Category": escapeHtml(categoryName),
        "TabularContent.WorkOrderItems": rowsHtml,
        "TabularContent.SubTotal": escapeHtml(formatSubTotal(subTotal)),
      }),
    );
  }

  const filledMain = leftAlignPatientInfoValues(injectChargesHtml(mainHtml, sections.join("\n")));
  return injectTaxBreakdownRows(filledMain, items, payload.taxbreakdownTemplate);
}

/**
 * Backend hides Address with display:none when empty; remove that row entirely
 * so it does not affect layout/print. Equal-height CSS covers the remaining
 * row-count mismatch vs the bill-info column.
 */
function stripHiddenAddressRows(html: string): string {
  return html.replace(
    /<tr[^>]*>\s*<th[^>]*display:\s*none[^>]*>\s*Address\s*<\/th>\s*<td[^>]*display:\s*none[^>]*>[\s\S]*?<\/td>\s*<\/tr>/gi,
    "",
  );
}

/** Force patient / bill info value cells left-aligned (IP repeating-header nested tables). */
function leftAlignPatientInfoValues(html: string): string {
  const cleaned = stripHiddenAddressRows(html);
  const alignRule = `
thead table table th,
thead table table td {
  text-align: left !important;
}
thead td[width="50%"],
thead td[width='50%'] {
  vertical-align: top;
  height: 1px;
}
thead td[width="50%"] > table,
thead td[width='50%'] > table {
  height: 100%;
  border-collapse: collapse;
}
thead td[width="50%"] > table tr:last-child > th,
thead td[width="50%"] > table tr:last-child > td,
thead td[width='50%'] > table tr:last-child > th,
thead td[width='50%'] > table tr:last-child > td {
  height: 100%;
}
`;
  if (/<\/style>/i.test(cleaned)) {
    return cleaned.replace(/<\/style>/i, `${alignRule}</style>`);
  }
  return `<style>${alignRule}</style>\n${cleaned}`;
}

function buildPharmacyBillHtml(payload: BillTemplatePayload): string {
  const mainHtml = extractMainHtml(payload.mainTemplate);
  const items = parseJsonField<BillItem[]>(payload.items, "items");
  if (!Array.isArray(items)) {
    throw new Error("items must be an array");
  }

  const rowsHtml = items
    .map((item, index) => buildPharmacyItemRow(item, payload.tableTemplate, index + 1))
    .join("\n");

  const filledMain = injectPharmacyRowsIntoTbody(mainHtml, rowsHtml);
  return injectTaxBreakdownRows(filledMain, items, payload.taxbreakdownTemplate);
}

/**
 * Parse templates + items (and categories when present), compose HTML for preview/print.
 * Supports IP/OP categorized bills and pharmacy GST invoices.
 */
export function buildBillHtmlFromTemplates(data: unknown): string {
  const payload = normalizePayload(data);
  if (!payload) {
    throw new Error("Not a bill template payload");
  }

  // Pharmacy: tableTemplate is a <tr> row; inject into empty <tbody>
  if (isPharmacyRowTableTemplate(payload.tableTemplate)) {
    return buildPharmacyBillHtml(payload);
  }

  // IP / OP: categories + category table blocks
  return buildCategorizedBillHtml(payload);
}

/** Write composed bill HTML into a window with Print / Close and a centered A4 sheet. */
export function openBillHtmlInWindow(html: string, win: Window): void {
  win.document.open();
  win.document.write(BILL_HTML_WRAPPER(stripHiddenAddressRows(html)));
  win.document.close();
}
