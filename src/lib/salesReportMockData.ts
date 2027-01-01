/**
 * Placeholder data for the pharmacy sales / bill summary screen.
 * Replace the export with an API call while keeping the same `SalesBillRow` shape.
 */

export type SalesBillRow = {
  id: string;
  saleId: string;
  billNo: string;
  billDate: string;
  patientType: 'Counter' | 'Inpatient' | 'Outpatient';
  ipOpNumber: string;
  patient: string;
  patientPhone: string;
  doctor: string;
  totalItems: number;
  totalQty: number;
  subTotal: number;
  discountAmt: number;
  taxableAmount?: number;
  taxAmt: number;
  billTotal: number;
  invoiceRef: string;
  /** Non-empty when an invoice file exists in storage (`FileID` from API). */
  fileId: string;
  organizationGdid: string;
  byCash?: number;
  byCard?: number;
  byUpi?: number;
  byInsurance?: number;
  byBankNeft?: number;
  byAdjustedFromAdvance?: number;
  bySplitPayment?: number;
};

const firstNames = ['Asha', 'Rahul', 'Meera', 'Kiran', 'Suresh', 'Lakshmi', 'Vikram', 'Priya', 'Nikhil', 'Sunita'];
const lastNames = ['Nair', 'Menon', 'Iyer', 'Reddy', 'Patel', 'Shah', 'Das', 'Rao', 'Jose', 'Kumar'];
const doctors = ['Dr. A. Nair', 'Dr. S. Iyer', 'Dr. M. Desai', 'Dr. P. Kulkarni', 'Dr. R. Singh'];

function randomItem<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)]!;
}

function makeRow(i: number): SalesBillRow {
  const sub = 400 + Math.round((Math.random() * 4 + 0.1) * 1000) / 100;
  const disc = Math.min(sub * 0.02, 50) * Math.random() * 0.3;
  const subAfter = sub - disc;
  const tax = Math.round(subAfter * 0.1 * 100) / 100;
  const total = Math.round((subAfter + tax) * 100) / 100;

  const fn = randomItem(firstNames);
  const ln = randomItem(lastNames);
  const patient = `${fn} ${ln}`;

  const typeRoll = Math.random();
  const patientType: SalesBillRow['patientType'] =
    typeRoll < 0.55 ? 'Counter' : typeRoll < 0.8 ? 'Outpatient' : 'Inpatient';
  const ipOp =
    patientType === 'Counter' ? '—' : `IP/${2025}${String(1000 + (i % 500)).padStart(4, '0')}`;

  return {
    id: `row-${i}`,
    saleId: `SAL-${2025000 + i}`,
    billNo: `BL-${(240000 + i).toString()}`,
    billDate: new Date(2025, 3, 1 + (i % 28), 9 + (i % 6), 15 * (i % 4)).toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }),
    patientType,
    ipOpNumber: ipOp,
    patient,
    patientPhone: `+91 98765 ${String(10000 + (i * 97) % 60000).padStart(5, '0')}`,
    doctor: randomItem(doctors),
    totalItems: 1 + (i % 5),
    totalQty: 1 + (i % 8) + 0.5 * (i % 2),
    subTotal: sub,
    discountAmt: Math.round(disc * 100) / 100,
    taxAmt: tax,
    billTotal: total,
    invoiceRef: `INV/${2025 + (i % 2)}/${(1200 + i).toString()}`,
    fileId: i % 3 === 0 ? `mock-file-${i}` : '',
    organizationGdid: `org-gd-${(1000 + (i * 7) % 200).toString(16).padStart(4, '0')}`,
    byCash: i % 4 === 0 ? total : 0,
    byCard: i % 4 === 1 ? total : 0,
    byUpi: i % 4 === 2 ? total : 0,
    byInsurance: i % 4 === 3 ? total : 0,
    byBankNeft: 0,
    byAdjustedFromAdvance: 0,
    bySplitPayment: 0,
  };
}

/** All mock rows; swap for API `fetch` later. */
export const MOCK_SALES_BILL_ROWS: SalesBillRow[] = Array.from({ length: 47 }, (_, i) => makeRow(i + 1));

export function formatInr(n?: number | null): string {
  const val = typeof n === 'number' && Number.isFinite(n) ? n : (parseFloat(String(n)) || 0);
  return (Number.isFinite(val) ? val : 0).toLocaleString('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function aggregateSummary(rows: readonly SalesBillRow[]) {
  const subtotal = rows.reduce((s, r) => s + r.subTotal, 0);
  const totalDiscount = rows.reduce((s, r) => s + r.discountAmt, 0);
  const totalTaxable = rows.reduce(
    (s, r) => s + (r.taxableAmount ?? (r.subTotal - r.discountAmt)),
    0,
  );
  const totalTax = rows.reduce((s, r) => s + r.taxAmt, 0);
  const totalBill = rows.reduce((s, r) => s + r.billTotal, 0);
  const byCash = rows.reduce((s, r) => s + (r.byCash ?? 0), 0);
  const byCard = rows.reduce((s, r) => s + (r.byCard ?? 0), 0);
  const byUpi = rows.reduce((s, r) => s + (r.byUpi ?? 0), 0);
  const byInsurance = rows.reduce((s, r) => s + (r.byInsurance ?? 0), 0);
  const byBankNeft = rows.reduce((s, r) => s + (r.byBankNeft ?? 0), 0);
  const byAdjustedFromAdvance = rows.reduce((s, r) => s + (r.byAdjustedFromAdvance ?? 0), 0);
  const bySplitPayment = rows.reduce((s, r) => s + (r.bySplitPayment ?? 0), 0);
  return {
    subtotal,
    totalDiscount,
    totalTaxable,
    totalTax,
    totalBill,
    byCash,
    byCard,
    byUpi,
    byInsurance,
    byBankNeft,
    byAdjustedFromAdvance,
    bySplitPayment,
  };
}

export function searchBillRows(
  rows: readonly SalesBillRow[],
  query: string,
): SalesBillRow[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...rows];
  return rows.filter((r) => {
    const values = [
      r.saleId,
      r.billNo,
      r.billDate,
      r.patientType,
      r.ipOpNumber,
      r.patient,
      r.patientPhone,
      r.doctor,
      String(r.totalItems),
      String(r.totalQty),
      r.invoiceRef,
      r.organizationGdid,
      String(r.subTotal),
      String(r.discountAmt),
      String(r.taxAmt),
      String(r.billTotal),
    ];
    return values.some((v) => String(v).toLowerCase().includes(q));
  });
}
