/**
 * Mock data for Pharmacy Tax Collection. Replace with API; keep types stable.
 */

export type TaxCollectionSummaryRow = {
  id: string;
  taxRatePct: number;
  taxableAmount: number;
  sgst: number;
  cgst: number;
  totalTaxAmount: number;
  netAmount: number;
};

/** Aggregated by tax rate (reference UI). */
export const MOCK_TAX_COLLECTION_SUMMARY: TaxCollectionSummaryRow[] = [
  {
    id: 'ts-1',
    taxRatePct: 3,
    taxableAmount: 9.71,
    sgst: 0,
    cgst: 0,
    totalTaxAmount: 0.29,
    netAmount: 10.0,
  },
  {
    id: 'ts-2',
    taxRatePct: 4,
    taxableAmount: 177.86,
    sgst: 3.57,
    cgst: 3.57,
    totalTaxAmount: 7.14,
    netAmount: 185.0,
  },
  {
    id: 'ts-3',
    taxRatePct: 5,
    taxableAmount: 1834.88,
    sgst: 43.04,
    cgst: 43.04,
    totalTaxAmount: 91.59,
    netAmount: 1925.43,
  },
  {
    id: 'ts-4',
    taxRatePct: 6,
    taxableAmount: 3705.68,
    sgst: 111.31,
    cgst: 111.31,
    totalTaxAmount: 222.24,
    netAmount: 3927.92,
  },
  {
    id: 'ts-5',
    taxRatePct: 12,
    taxableAmount: 6131.71,
    sgst: 339.78,
    cgst: 339.78,
    totalTaxAmount: 735.73,
    netAmount: 6867.44,
  },
  {
    id: 'ts-6',
    taxRatePct: 18,
    taxableAmount: 3201.35,
    sgst: 216.53,
    cgst: 216.53,
    totalTaxAmount: 576.07,
    netAmount: 3776.68,
  },
];

export type TaxCollectionDetailRow = {
  id: string;
  saleId: string;
  billNo: string;
  billDate: string;
  hsnCode: string;
  productName: string;
  patientName: string;
  patientType: 'Counter' | 'Inpatient' | 'Outpatient';
  ipOpNumber: string;
  taxRatePct: number;
  subtotal: number;
  discountPct: number;
  discountAmount: number;
  igstAmt: number;
  sgstAmt: number;
  cgstAmt: number;
  totalTaxAmt: number;
  totalAmt: number;
  createdOn?: string;
  organizationGdid?: string;
};

const names = ['Demo', 'Raakesh', 'Asha Nair', 'Kiran M', 'Meera Iyer', 'Suresh P'];
const products = [
  'Paracetamol 500mg',
  'Amoxicillin 250mg',
  'Pantoprazole 40mg',
  'Azithromycin 500mg',
  'Cetirizine 10mg',
  'Metformin 500mg',
];
const types: TaxCollectionDetailRow['patientType'][] = ['Counter', 'Inpatient', 'Outpatient'];

function fmtBillDate(d: Date): string {
  return d
    .toLocaleString('en-GB', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    })
    .replace(/,/g, '');
}

function makeDetail(i: number): TaxCollectionDetailRow {
  const saleId = String(1400 + (i % 200));
  const billNo = String(2600 + (i % 300));
  const d = new Date(2026, 1, 1 + (i % 25), 10 + (i % 8), (i * 3) % 60, (i * 7) % 60);
  const tr = [3, 4, 5, 6, 12, 18][i % 6]!;
  const sub = 50 + (i * 17) % 2000 + (i % 3) * 0.5;
  const igst = tr === 12 || tr === 18 ? Math.round(sub * 0.04 * 100) / 100 : 0;
  const sgst = Math.round(sub * (tr / 2 / 100) * 100) / 100;
  const cgst = Math.round(sub * (tr / 2 / 100) * 100) / 100;
  const tTax = Math.round((igst + sgst + cgst) * 100) / 100;
  const tot = Math.round((sub + tTax) * 100) / 100;
  const t = types[i % types.length]!;
  return {
    id: `txd-${i}`,
    saleId,
    billNo,
    billDate: fmtBillDate(d),
    hsnCode: `3004${(i % 90) + 10}`,
    productName: products[i % products.length]!,
    patientName: names[i % names.length]!,
    patientType: t,
    ipOpNumber: t === 'Counter' ? '—' : String(7000 + (i % 50)),
    taxRatePct: tr,
    subtotal: Math.round(sub * 100) / 100,
    discountPct: i % 5 === 0 ? 5 : 0,
    discountAmount: i % 5 === 0 ? Math.round(sub * 0.05 * 100) / 100 : 0,
    igstAmt: igst,
    sgstAmt: sgst,
    cgstAmt: cgst,
    totalTaxAmt: tTax,
    totalAmt: tot,
    createdOn: fmtBillDate(d),
    organizationGdid: String(3000 + (i * 11) % 2000),
  };
}

export const MOCK_TAX_COLLECTION_DETAILS: TaxCollectionDetailRow[] = Array.from({ length: 64 }, (_, i) =>
  makeDetail(i + 1),
);

export function fmtPct(n: number): string {
  return `${n.toFixed(2)}%`;
}

export function searchTaxCollectionDetails(
  rows: readonly TaxCollectionDetailRow[],
  query: string,
): TaxCollectionDetailRow[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...rows];
  return rows.filter((r) => {
    const values = [
      r.saleId,
      r.billNo,
      r.billDate,
      r.hsnCode,
      r.productName,
      r.patientName,
      r.patientType,
      r.ipOpNumber,
      String(r.taxRatePct),
      r.createdOn ?? '',
      r.organizationGdid ?? '',
    ];
    return values.some((v) => v.toLowerCase().includes(q));
  });
}
