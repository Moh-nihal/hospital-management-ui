/**
 * Placeholder for Work Order Summary. Replace with API data while keeping the row shape.
 */

export type WorkOrderSummaryRow = {
  id: string;
  workOrderId: string;
  billNo: string;
  /** For display as two lines (date + time) in the table */
  billDate: Date;
  appointmentType: string;
  appointmentId: string;
  patientId: string;
  patientName: string;
  doctor: string;
  billAmount: number;
  discountAmount: number;
  addDiscountAmount: number;
  netAmount: number;
  paymentStatus: 'Pending' | 'Partially Paid' | 'Paid full';
  lastPaidOn: Date | null;
  /** Storage file id for invoice preview (`FileID` from API). */
  fileId: string;
  hasInvoice: boolean;
  organizationGdid: string;
};

const apptTypes = ['OP', 'IP', 'Daycare', 'Emergency', 'Follow-up'];
const firstNames = [
  'Asha', 'Rahul', 'Meera', 'Manjula', 'Kiran', 'Suresh', 'Lakshmi', 'Vikram', 'Priya',
];
const lastNames = ['Nair', 'Menon', 'Iyer', 'Reddy', 'Patel', 'Shah', 'Das', 'Kumar'];
const doctors = ['Dr. A. Nair', 'Dr. S. Iyer', 'Dr. M. Desai', 'Dr. P. Kulkarni', 'Dr. R. Singh'];

function randomItem<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)]!;
}

function makeRow(i: number): WorkOrderSummaryRow {
  const bill = 800 + ((i * 97) % 50_000) + Math.round((Math.random() * 200 + 0.1) * 100) / 100;
  const disc = Math.min(bill * 0.08, 2_000) * Math.random() * 0.5;
  const addDisc = Math.min(bill * 0.02, 500) * (i % 3 === 0 ? 1 : 0) * Math.random();
  const net = Math.max(0, Math.round((bill - disc - addDisc) * 100) / 100);
  const fn = randomItem(firstNames);
  const ln = randomItem(lastNames);
  const patient = `${fn} ${ln}`;

  const t = new Date(2026, 3, 1 + (i % 25), 9 + (i % 6), 15 * (i % 4), 30 * (i % 2));
  const paid = i % 4 !== 0;
  const lastPaid = paid
    ? new Date(2026, 3, 1 + (i % 25), 11 + (i % 4), 20, 0)
    : null;

  return {
    id: `wo-row-${i}`,
    workOrderId: `WO-${(2400000 + i).toString()}`,
    billNo: `BL-2026-${(48000 + i).toString()}`,
    billDate: t,
    appointmentType: randomItem(apptTypes),
    appointmentId: `APT-${(8800000 + i * 17).toString()}`,
    patientId: `PT-${(100000 + i * 3).toString()}`,
    patientName: patient,
    doctor: randomItem(doctors),
    billAmount: Math.round(bill * 100) / 100,
    discountAmount: Math.round(disc * 100) / 100,
    addDiscountAmount: Math.round(addDisc * 100) / 100,
    netAmount: net,
    paymentStatus: paid ? 'Paid full' : 'Pending',
    lastPaidOn: lastPaid,
    fileId: i % 2 === 0 ? `mock-wo-file-${i}` : '',
    hasInvoice: i % 2 === 0,
    organizationGdid: `org-gd-${(1000 + (i * 7) % 200).toString(16).padStart(4, '0')}`,
  };
}

export const MOCK_WORK_ORDER_SUMMARY: WorkOrderSummaryRow[] = Array.from(
  { length: 38 },
  (_, j) => makeRow(j + 1),
);

export function formatDmyTime(d: Date) {
  const pad = (n: number) => n.toString().padStart(2, '0');
  const dmy = `${pad(d.getDate())}-${pad(d.getMonth() + 1)}-${d.getFullYear()}`;
  const t = `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  return { dmy, t };
}

export function aggregateWorkOrderSummary(rows: readonly WorkOrderSummaryRow[]) {
  return {
    totalBillAmount: rows.reduce((s, r) => s + r.billAmount, 0),
    totalDiscount: rows.reduce((s, r) => s + r.discountAmount, 0),
    totalAddDiscount: rows.reduce((s, r) => s + r.addDiscountAmount, 0),
    netBillAmount: rows.reduce((s, r) => s + r.netAmount, 0),
  };
}

export function searchWorkOrderRows(
  rows: readonly WorkOrderSummaryRow[],
  query: string,
): WorkOrderSummaryRow[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...rows];
  return rows.filter((r) => {
    const d = r.billDate;
    const dmy = formatDmyTime(d).dmy;
    const values = [
      r.workOrderId,
      r.billNo,
      dmy,
      r.appointmentType,
      r.appointmentId,
      r.patientId,
      r.patientName,
      r.doctor,
      r.paymentStatus,
      r.organizationGdid,
      String(r.billAmount),
      String(r.netAmount),
    ];
    if (r.lastPaidOn) values.push(formatDmyTime(r.lastPaidOn).dmy);
    return values.some((v) => String(v).toLowerCase().includes(q));
  });
}

export const WO_SORT_KEYS = [
  'workOrderId',
  'billNo',
  'billDate',
  'appointmentType',
  'appointmentId',
  'patientId',
  'patientName',
  'doctor',
  'billAmount',
  'discountAmount',
  'addDiscountAmount',
  'netAmount',
  'paymentStatus',
  'lastPaidOn',
  'organizationGdid',
] as const;

export type WorkOrderSortKey = (typeof WO_SORT_KEYS)[number];

function compare(
  a: string | number | Date | null,
  b: string | number | Date | null,
  dir: 'asc' | 'desc',
) {
  const m = dir === 'asc' ? 1 : -1;
  if (a == null && b == null) return 0;
  if (a == null) return 1 * m;
  if (b == null) return -1 * m;
  if (a instanceof Date && b instanceof Date) {
    return (a.getTime() - b.getTime()) * m;
  }
  if (typeof a === 'number' && typeof b === 'number') return (a - b) * m;
  return String(a).localeCompare(String(b), 'en-IN', { numeric: true }) * m;
}

export function sortWorkOrderRows(
  rows: WorkOrderSummaryRow[],
  key: WorkOrderSortKey,
  dir: 'asc' | 'desc',
): WorkOrderSummaryRow[] {
  return [...rows].sort((ra, rb) => {
    const va = ra[key];
    const vb = rb[key];
    if (key === 'lastPaidOn') {
      const ta = va ? (va as Date).getTime() : null;
      const tb = vb ? (vb as Date).getTime() : null;
      if (ta == null && tb == null) return 0;
      if (ta == null) return 1;
      if (tb == null) return -1;
      return (ta - tb) * (dir === 'asc' ? 1 : -1);
    }
    return compare(va as never, vb as never, dir);
  });
}
