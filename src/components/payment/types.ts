export interface MedicineItem {
    id: string;
    name: string;
    strength?: string;
    quantity: number;
    price: number;
    medicineType?: string;
}

export interface PaymentHistoryItem {
    Payment_GDID: string;
    AmountPaid: string;
    PaymentMode: string;
    RemainingBalance: string;
    Receipt_ID: number;
}

export interface PaymentData {
    Payment_GDID: string;
    PartyType: string;
    Title: string;
    FirstName: string;
    Surname: string;
    PartyOrganizationName: string;
    Party_GDID: string;
    DoctorName?: string;
    DoctorTitle?: string;
    DoctorSurname?: string;
    DoctorGDID?: string;
    SubTotal: string;
    Discount: string;
    DiscountAmount: string;
    TaxRate: string;
    TaxAmount: string;
    Total: string;
    Items: MedicineItem[];
    PaymentStatus: string;
    AmountPaid: string;
    RemainingBalance: string;
    SalesReturnAmount?: string;
    ConsolidatedBills?: any[];
    AdvanceAvailable?: string;
    AdvanceUsed?: string;
}

export interface SplitPaymentRow {
    id: string;
    mode: string;
    amount: string;
}
