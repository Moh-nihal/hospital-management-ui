import { formatInr } from '@/lib/salesReportMockData';
export { formatInr };

export type PurchaseSummaryRow = {
  id: string;
  grnNo: string;
  grnDate: string;
  vendor: string;
  billNo: string;
  billDate: string;
  totalItems: number;
  billRoundAmount: number;
  billAmount: number;
  createdBy: string;
  invoiceFileId: string;
  organizationGdid: string;
  organizationName?: string;
};

export type PurchaseDetailRow = {
  id: string;
  grnId: string;
  vendor: string;
  billNumber: string;
  product: string;
  manufacture: string;
  hsnCode: string;
  batch: string;
  expiry: string;
  unitsPack: number;
  mrpPack: number;
  mrpUnit: number;
  billedQty: number;
  freeQty: number;
  totalPackQty: number;
  schDisc: number;
  totalAmt: number;
  discPercent: number;
  discAmt: number;
  taxableValue: number;
  igstPercent: number;
  igstAmt: number;
  sgstPercent: number;
  sgstAmt: number;
  cgstPercent: number;
  cgstAmt: number;
  totalTaxPercent: number;
  totalTaxAmt: number;
  netAmt: number;
  refOrdNum: string;
  totalUnitQtyRecvd: number;
  costPack: number;
  costUnit: number;
  expiryFullDate: string;
  organizationGdid: string;
};

export type PurchaseSummaryKpi = {
  totalPurchase: number;
  totalItems: number;
  totalRoundAmount: number;
  totalBillAmount: number;
};

export type PurchaseDetailKpi = {
  placeholder?: boolean;
};
