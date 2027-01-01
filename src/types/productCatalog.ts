/** One row from the product catalog list workflow. */
export type ProductCatalogRow = {
  Product_GDID: string;
  rowID?: string;
  ProductCode: string;
  ProductType: string;
  ProductName: string;
  Description?: string;
  Methodology: string;
  TAT: string;
  Instructions: string;
  Equipment: string;
  IntegrationCode: string;
  SpecimenType: string;
  ResultUnit: string;
  ResultType: string;
  ExpectedResult: string;
  ActiveStatus: string;
  UnitRequired?: string;
  ReportingUnit?: string;
  SubGroup?: string;
  IsDrug?: string;
  SpecialCondition?: string;
  NormalRange?: string;
  normalRange?: string;
  _rowKey: string;
};
