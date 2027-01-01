/**
 * Type definitions for Sales Return Reports.
 */

import { formatInr } from '@/lib/salesReportMockData';

export { formatInr };

export type SalesReturnSummaryRow = {
  id: string;
  returnId: string;
  returnDate: string;
  patient: string;
  patientType: string;
  ipOpNumber: string;
  billNo: string;
  billDate: string;
  billAmount: number;
  returnItemCount: number;
  subtotal: number;
  discountAmount: number;
  taxAmount: number;
  totalAmount: number;
  refundMode: string;
  refundStatus: string;
  returnReason: string;
  invoiceRef: string;
  organizationGdid: string;
  returnBillFileId?: string;
};

export type SalesReturnDetailRow = {
  id: string;
  returnId: string;
  returnDate: string;
  patient: string;
  patientType: string;
  ipOpNumber: string;
  billNo: string;
  billDate: string;
  product: string;
  manufacture: string;
  expiryDate: string;
  returnQty: number;
  mrpPerUnit: number;
  sRatePerUnit: number;
  subtotal: number;
  taxRate: number;
  totalTaxAmt: number;
  totalAmt: number;
  refundStatus: string;
  status: string;
  remarks: string;
  organizationId: string;
};

export type SalesReturnSummary = {
  totalReturn?: number;
  totalItemsReturned: number;
  totalSubtotal: number;
  totalTax: number;
  totalAmountRefunded: number;
};

export type SalesReturnDetailSummary = {
  totalItemsReturned: number;
  totalSubtotal: number;
  totalTax: number;
  totalAmountRefunded: number;
};
