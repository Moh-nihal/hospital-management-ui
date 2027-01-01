/**
 * Line-item level mock for Pharmacy Sales Details. Replace with API and keep the same `SalesItemDetailRow` shape.
 */

export type SalesItemDetailRow = {
  id: string;
  saleId: string;
  billNo: string;
  billDate: string;
  productName: string;
  manufacturer: string;
  batch: string;
  expiryDate: string;
  hsnCode: string;
  mrp: number;
  qty: number;
  rate: number;
  discPct: number;
  discAmt: number;
  taxableAmt?: number;
  igstPct: number;
  igstAmt: number;
  sgstPct: number;
  sgstAmt: number;
  cgstPct: number;
  cgstAmt: number;
  subtotal: number;
  totalTaxPct: number;
  totalTaxAmt: number;
  netAmt: number;
  patientType: 'Counter' | 'Inpatient' | 'Outpatient';
  patientName: string;
  ipOpNumber: string;
  docName: string;
  organizationGdid: string;
};

const products = [
  { n: 'UDISTRON G', m: 'Sun Pharma' },
  { n: 'Biotinx', m: 'Cipla Ltd' },
  { n: 'health care', m: 'Generic Meds' },
  { n: 'testing return', m: 'Mankind' },
  { n: 'Amlodipine 5mg', m: 'Dr. Reddys' },
] as const;

const patients = [
  { name: 'Erling Nair', t: 'Inpatient' as const, ip: '7000' },
  { name: 'Asha Kiran', t: 'Outpatient' as const, ip: '—' },
  { name: 'Rahul Menon', t: 'Counter' as const, ip: '—' },
  { name: 'Meera Iyer', t: 'Inpatient' as const, ip: '7001' },
] as const;

const doctors = ['Dr. A. Nair', 'Dr. S. Iyer', 'Dr. M. Desai', ''];

function pick<T>(arr: readonly T[], i: number): T {
  return arr[i % arr.length]!;
}

function makeLineRow(i: number): SalesItemDetailRow {
  const p = pick(products, i);
  const pat = pick(patients, i + 3);
  const rate = 2 + (i * 0.13) % 50;
  const qty = 1 + (i % 3) * 0.5;
  const mrp = 15 + (i % 20) * 2.5;
  const discPct = (i * 1.1) % 2;
  const line = rate * qty;
  const discAmt = Math.round(((line * discPct) / 100) * 100) / 100;
  const sub = Math.round((line - discAmt) * 100) / 100;
  const igstP = 2.5;
  const sgstP = 2;
  const cgstP = 2;
  const igstA = Math.round((sub * (igstP / 100)) * 100) / 100;
  const sgstA = Math.round((sub * (sgstP / 100)) * 100) / 100;
  const cgstA = Math.round((sub * (cgstP / 100)) * 100) / 100;
  const taxA = Math.round((igstA + sgstA + cgstA) * 100) / 100;
  const totalTPct = igstP + sgstP + cgstP;
  const net = Math.round((sub + taxA) * 100) / 100;
  const billD = 1 + (i % 25);
  const bDate = new Date(2025, 3, billD, 10 + (i % 6), 15 * (i % 4), i % 59);
  return {
    id: `sli-${i}`,
    saleId: `SAL-${2025000 + i}`,
    billNo: `BL-${(240000 + (i % 200)).toString()}`,
    billDate: bDate
      .toLocaleString('en-GB', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
      })
      .replace(/,/g, ''),
    productName: p.n,
    manufacturer: p.m,
    batch: `BTH${(1000 + (i * 3) % 5000).toString()}`,
    expiryDate: `${(i % 12) + 1}`.padStart(2, '0') + `/${2026 + (i % 2)}`,
    hsnCode: `3004${(i % 90) + 10}`,
    mrp: Math.round(mrp * 100) / 100,
    qty: Math.round(qty * 2) / 2,
    rate: Math.round(rate * 100) / 100,
    discPct: Math.round(discPct * 100) / 100,
    discAmt: discAmt,
    igstPct: igstP,
    igstAmt: igstA,
    sgstPct: sgstP,
    sgstAmt: sgstA,
    cgstPct: cgstP,
    cgstAmt: cgstA,
    subtotal: sub,
    totalTaxPct: totalTPct,
    totalTaxAmt: taxA,
    netAmt: net,
    patientType: pat.t,
    patientName: pat.name,
    ipOpNumber: pat.t === 'Counter' ? '—' : pat.ip,
    docName: doctors[i % doctors.length] ?? '—',
    organizationGdid: String(3000 + (i * 7) % 2000),
  };
}

export const MOCK_SALES_ITEM_DETAILS: SalesItemDetailRow[] = Array.from({ length: 80 }, (_, i) =>
  makeLineRow(i + 1),
);

export function fmtNum(n: number, decimals: number = 2): string {
  return n.toLocaleString('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function aggregateItemSummary(rows: readonly SalesItemDetailRow[]) {
  const subtotal = rows.reduce((s, r) => s + r.subtotal, 0);
  const totalDiscount = rows.reduce((s, r) => s + r.discAmt, 0);
  const totalTaxable = rows.reduce(
    (s, r) => s + (r.taxableAmt ?? (r.subtotal - r.discAmt)),
    0,
  );
  const totalTax = rows.reduce((s, r) => s + r.totalTaxAmt, 0);
  const totalBill = rows.reduce((s, r) => s + r.netAmt, 0);
  return { subtotal, totalDiscount, totalTaxable, totalTax, totalBill };
}

export function searchSalesItemRows(
  rows: readonly SalesItemDetailRow[],
  query: string,
): SalesItemDetailRow[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...rows];
  return rows.filter((r) => {
    const values: string[] = [
      r.saleId,
      r.billNo,
      r.billDate,
      r.productName,
      r.manufacturer,
      r.batch,
      r.expiryDate,
      r.hsnCode,
      String(r.mrp),
      String(r.qty),
      String(r.rate),
      r.patientType,
      r.patientName,
      r.ipOpNumber,
      r.docName,
      r.organizationGdid,
    ];
    return values.some((v) => v.toLowerCase().includes(q));
  });
}
