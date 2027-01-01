/** Row and summary shapes for payment report tables (workflow maps API fields into these). */

export type PaymentRequestRow = {
  id: string;
  billNo: string;
  section: string;
  referenceId: string;
  appointmentType: string;
  ipOpNumber: string;
  patientName: string;
  billDate: string;
  subTotal: number;
  totalItem: number;
  totalQty: number;
  discountAmount: number;
  itemDiscount: number;
  addDiscountAmount: number;
  taxAmount: number;
  totalAmount: number;
  amountReceived: number;
  remainingBalance: number;
  paymentStatus: string;
  organizationGdid: string;
  consolidateBillNumber?: string;
  paymentGdid?: string;
};

export type PaymentCollectionRow = {
  id: string;
  receiptNo: string;
  patientName: string;
  receiptDate: string;
  section: string;
  appointmentType: string;
  ipOpNumber: string;
  billNo: string;
  byCash: number;
  byCard: number;
  byUpi: number;
  byBank: number;
  byInsurance: number;
  fromAdvance: number;
  totalAmount: number;
  receivedBy: string;
  organizationGdid: string;
  consolidateBillNumber?: string;
  paymentGdid?: string;
};

export type PaymentCollectionSummary = {
  totalAmount: number;
  byCash: number;
  byCard: number;
  byUpi: number;
  byInsurance: number;
  byBankNeft: number;
  byAdjustedFromAdvance: number;
  byAdvance: number;
};

export type PaymentRequestSummary = {
  totalAmount: number;
  amountReceived: number;
  remainingBalance: number;
};
