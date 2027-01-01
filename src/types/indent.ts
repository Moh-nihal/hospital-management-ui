/** One row from `getIndents` / `Indents` JSON (field names from API). */
export interface ServiceIndent {
  rowID: string;
  IndentID: number;
  IndentDate: string;
  IndentType: string;
  Department?: string;
  IPNumber?: string;
  Priority?: string;
  Status?: string;
  Notes?: string;
  Organization_Name?: string;
  /** API uses a space in the key */
  'Assigned Doctor'?: string;
}

/** First element of `IndentHeader` from `getIndentDetails`. */
export interface IndentHeader {
  rowID: string;
  IndentID: number;
  IndentDate?: string;
  IndentType?: string;
  Department?: string;
  IPNumber?: string;
  Patient_GDID?: number;
  PatientTitle?: string;
  PatientName?: string;
  PatientSurname?: string;
  Priority?: string;
  RequestedByEmail?: string;
  'Assigned Doctor'?: string;
  Notes?: string;
  Status?: string;
  Organization_Name?: string;
  [key: string]: unknown;
}

/** One row in `IndentItems` from `getIndentDetails`. */
export interface IndentItem {
  rowID: string;
  IndentID: number;
  IndentItemID?: number;
  Department?: string;
  IPNumber?: string;
  ProductName?: string;
  ServiceDate?: string;
  Price?: string;
  TotalAmount?: string;
  RequestedQty?: number;
  Status?: string;
  ProductID?: string;
  Organization_Name?: string;
  [key: string]: unknown;
}
