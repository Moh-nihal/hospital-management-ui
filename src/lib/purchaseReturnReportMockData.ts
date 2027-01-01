/**
 * Type definitions for Purchase Return Reports.
 */

import { formatInr } from '@/lib/salesReportMockData';

export { formatInr };

export type PurchaseReturnSummaryRow = {
  id: string;
  returnId: string;
  returnDate: string;
  billNo: string;
  billDate: string;
  billAmount: number;
  vendor: string;
  returnItems: number;
  returnAmount: number;
  returnedBy: string;
  invoiceFileId: string;
  organizationId: string;
};

export type PurchaseReturnDetailRow = {
  id: string;
  returnId: string;
  returnDate: string;
  billNo: string;
  billDate: string;
  vendor: string;
  productName: string;
  manufacture: string;
  hsnCode: string;
  batchNo: string;
  expiry: string;
  billedRetQty: number;
  freeRetQty: number;
  mrpPerPack: number;
  saleRatePerPack: number;
  schDisAmt: number;
  discPercent: number;
  discAmt: number;
  taxRate: number;
  igstPercent: number;
  igstAmt: number;
  sgstPercent: number;
  sgstAmt: number;
  cgstPercent: number;
  cgstAmt: number;
  subtotal: number;
  totalTaxAmt: number;
  totalAmt: number;
  stockAdjusted: string;
  returnBy: string;
  organizationId: string;
};

export type PurchaseReturnSummaryKpi = {
  totalReturnsProcessed: number;
  totalItemsReturned: number;
  totalAmountRefunded: number;
};

export type PurchaseReturnDetailKpi = {
  totalItemsReturned: number;
  totalSubtotal: number;
  totalTax: number;
  totalAmountRefunded: number;
};
