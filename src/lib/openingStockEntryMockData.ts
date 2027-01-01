export type OpeningStockEntryRow = {
  id: string;
  product: string;
  manufacturer: string;
  hsnCode: string;
  unitPack: number;
  batch: string;
  expiry: string;
  quantity: number;
  saleRateUnit: number;
  mrpUnit: number;
  mrpPack: number;
  taxPercent: number;
  fileId: string;
  fileName: string;
  addedOn: string;
  addedBy: string;
  organisationGdid: string;
};

export type OpeningStockEntryFilters = {
  product: string;
  manufacturer: string;
  hsnCode: string;
  batch: string;
  fileId: string;
  addedOnFrom: string;
  addedOnTo: string;
};
