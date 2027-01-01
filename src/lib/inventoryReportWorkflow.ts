import { type InventoryAdvancedFilters } from '@/components/reports/InventoryFilterDialog';
import { postToWorkflow } from '@/lib/api';
import { billDateToPayloadFormatDdMmYyyy } from '@/lib/pharmacySalesSummaryWorkflow';
export interface InventoryReportRow {
  productName: string;
  manufacturer: string;
  batch: string;
  expiry: string;
  unitsPerPack: number;
  mrpPerUnit: number;
  stockQty: number;
  hsnCode: string;
  rack: string;
  taxPct: number;
  costPerUnit: number;
  vendor: string;
  category: string;
  dosageForm: string;
  medicineType: string;
  organizationGdid: string;
  lastGrn?: string | number;
  lastGrnDate?: string;
}

export interface InventoryReportFilters {
  search: string;
  page: number;
  pageSize: number;
  advancedFilters?: InventoryAdvancedFilters;
}

export function toInventoryReportRow(r: Record<string, unknown>): InventoryReportRow {
  return {
    productName: String(r.Name ?? r.ProductName ?? r.productName ?? r.Product ?? r.product ?? ''),
    manufacturer: String(r.Manufacturer ?? r.manufacturer ?? r.Manufacture ?? r.manufacture ?? ''),
    batch: String(r.BatchNumber ?? r.Batch ?? r.batch ?? r.BatchNo ?? r.batchNo ?? ''),
    expiry: String(r.ExpiryDate ?? r.Expiry ?? r.expiry ?? r.expiryDate ?? ''),
    unitsPerPack: Number(r.UnitPerPack ?? r.UnitsPerPack ?? r.unitsPerPack ?? r.Units ?? r.units ?? 1),
    mrpPerUnit: Number(r.MRPAfterTax ?? r.MRPPerUnit ?? r.MrpPerUnit ?? r.mrpPerUnit ?? r.MRP ?? r.mrp ?? 0),
    stockQty: Number(r.Stock ?? r.StockQty ?? r.stockQty ?? r.StockQuantity ?? r.stockQuantity ?? r.Qty ?? r.qty ?? 0),
    hsnCode: String(r.HsnCode ?? r.hsnCode ?? r.HSN ?? r.hsn ?? ''),
    rack: String(r.Rack ?? r.rack ?? ''),
    taxPct: Number(r.SalesTaxPercentage ?? r.TaxPct ?? r.taxPct ?? r.Tax ?? r.tax ?? 0),
    costPerUnit: Number(r.CostPerUnit ?? r.costPerUnit ?? r.Cost ?? r.cost ?? 0),
    vendor: String(r.VendorName ?? r.Vendor ?? r.vendor ?? ''),
    category: String(r.Category ?? r.category ?? ''),
    dosageForm: String(r.DosageForm ?? r.dosageForm ?? ''),
    medicineType: String(r.MedicineType ?? r.medicineType ?? ''),
    organizationGdid: String(r.Organization_GDID ?? r.organizationGdid ?? r.OrganizationGDID ?? r.organization_gdid ?? ''),
    lastGrn: r.LastGRN != null ? String(r.LastGRN) : '',
    lastGrnDate: r.LastGRNDate != null ? String(r.LastGRNDate) : '',
  };
}

export async function fetchInventoryReportInitialRecords(
  filters: InventoryReportFilters,
  signal?: AbortSignal,
): Promise<{ rows: InventoryReportRow[]; totalCount: number; error?: string }> {
  const limit = filters.pageSize;
  const upto = (filters.page - 1) * filters.pageSize;

  const isFilterApplied = !!(
    filters.search?.trim() ||
    filters.advancedFilters?.productName?.trim() ||
    filters.advancedFilters?.manufacturer?.trim() ||
    filters.advancedFilters?.batch?.trim() ||
    filters.advancedFilters?.rack?.trim() ||
    filters.advancedFilters?.stockQty?.trim() ||
    filters.advancedFilters?.category?.trim() ||
    filters.advancedFilters?.dosageForm?.trim() ||
    filters.advancedFilters?.medicineType?.trim() ||
    filters.advancedFilters?.expiryDateFrom?.trim() ||
    filters.advancedFilters?.expiryDateTo?.trim() ||
    filters.advancedFilters?.lastSoldOnFrom?.trim() ||
    filters.advancedFilters?.lastSoldOnTo?.trim()
  );

  const body: Record<string, unknown> = {
    action: 'getInitialReports',
    limit,
    upto,
    isFilterApplied: String(isFilterApplied),
  };

  if (filters.search?.trim()) {
    body.searchParams = filters.search.trim();
  }
  if (filters.advancedFilters) {
    const af = filters.advancedFilters;
    if (af.productName?.trim()) {
      body.Name = af.productName.trim().replace(/\s*,\s*/g, ',');
      body.productcol = 'Name';
    }
    if (af.manufacturer?.trim()) {
      body.Manufacturer = af.manufacturer.trim().replace(/\s*,\s*/g, ',');
      body.manufacturercol = 'Manufacturer';
    }
    if (af.batch?.trim()) {
      body.BatchNumber = af.batch.trim();
      body.batchnumbercol = 'BatchNumber';
    }
    if (af.rack?.trim()) {
      body.Rack = af.rack.trim();
      body.rackcol = 'Rack';
    }
    if (af.stockQty?.trim()) {
      body.Stock = af.stockQty.trim();
      body.stockqtycol = 'Stock';
    }
    if (af.category?.trim()) {
      body.Category = af.category.trim().replace(/\s*,\s*/g, ',');
      body.categorycol = 'Category';
    }
    if (af.dosageForm?.trim()) {
      body.DosageForm = af.dosageForm.trim().replace(/\s*,\s*/g, ',');
      body.dosageformcol = 'DosageForm';
    }
    if (af.medicineType?.trim()) {
      body.MedicineType = af.medicineType.trim().replace(/\s*,\s*/g, ',');
      body.medicinetypecol = 'MedicineType';
    }
    if (af.expiryDateFrom?.trim()) {
      body.ExpiryDateFrom = billDateToPayloadFormatDdMmYyyy(af.expiryDateFrom.trim());
      body.expirydatefromcol = 'ExpiryDate';
    }
    if (af.expiryDateTo?.trim()) {
      body.ExpiryDateTo = billDateToPayloadFormatDdMmYyyy(af.expiryDateTo.trim());
      body.expirydatetocol = 'ExpiryDate';
    }
    if (af.lastSoldOnFrom?.trim()) {
      body.LastGRNDateFrom = billDateToPayloadFormatDdMmYyyy(af.lastSoldOnFrom.trim());
      body.lastgrndatefromcol = 'LastGRNDate';
    }
    if (af.lastSoldOnTo?.trim()) {
      body.LastGRNDateTo = billDateToPayloadFormatDdMmYyyy(af.lastSoldOnTo.trim());
      body.lastgrndatetocol = 'LastGRNDate';
    }
  }

  const { data, error } = await postToWorkflow<any[]>(
    'wf-inventoryreports',
    body,
    signal,
  );

  if (error) {
    return { rows: [], totalCount: 0, error };
  }

  if (!data || !Array.isArray(data) || data.length === 0) {
    return { rows: [], totalCount: 0 };
  }

  const first = data[0];
  if (first?.status === '304') {
    return { rows: [], totalCount: 0, error: 'Authentication required' };
  }

  const rawStr = first?.response;
  if (!rawStr) {
    if (Array.isArray(first)) {
      const rows = first.map(toInventoryReportRow);
      return { rows, totalCount: rows.length };
    }
    return { rows: [], totalCount: 0 };
  }

  try {
    const parsed = JSON.parse(rawStr);
    let rows: InventoryReportRow[] = [];

    if (Array.isArray(parsed)) {
      rows = parsed.map(toInventoryReportRow);
    } else if (parsed && typeof parsed === 'object') {
      const list = parsed.data ?? parsed.rows ?? parsed.list ?? parsed.records ?? parsed.Records;
      if (Array.isArray(list)) {
        rows = list.map(toInventoryReportRow);
      }
    }

    const pickTotal = (): number | undefined => {
      const keys = [
        'Count', 'TotalRecords', 'totalCount', 'TotalCount', 'recordCount', 'RecordCount',
        'TotalRowCount', 'RowCount', 'Total', 'count', 'total', 'total_records', 'total_count'
      ];
      const candidates: unknown[] = [first, parsed];
      if (Array.isArray(parsed) && parsed.length > 0) {
        candidates.push(parsed[0]);
      }
      if (first != null && typeof first === 'object') {
        for (const val of Object.values(first as Record<string, unknown>)) {
          if (Array.isArray(val) && val.length > 0 && typeof val[0] === 'object') {
            candidates.push(val[0]);
          }
        }
      }
      for (const k of keys) {
        for (const c of candidates) {
          if (c == null || typeof c !== 'object') continue;
          const rec = c as Record<string, unknown>;
          const v = rec[k];
          if (v == null || String(v).trim() === '') continue;
          if (typeof v === 'number' && Number.isFinite(v)) return v;
          const n = parseInt(String(v), 10);
          if (Number.isFinite(n) && !isNaN(n)) return n;
        }
      }
      return undefined;
    };

    const explicitTotal = pickTotal();
    let totalCount = 0;
    if (explicitTotal != null && explicitTotal > 0) {
      totalCount = explicitTotal;
    } else if (rows.length === limit) {
      totalCount = filters.page * limit + 1;
    } else {
      totalCount = (filters.page - 1) * limit + rows.length;
    }

    return { rows, totalCount };
  } catch (e) {
    console.error('Inventory report: parse response failed', e);
    return { rows: [], totalCount: 0, error: 'Invalid response format' };
  }
}

export async function fetchProductNameSuggestions(
  searchParams: string,
  signal?: AbortSignal,
): Promise<string[]> {
  try {
    const { data, error } = await postToWorkflow<any>(
      'wf-inventoryreports',
      {
        action: 'getProductName',
        searchParams: searchParams.trim(),
      },
      signal,
    );

    if (error || !data || !Array.isArray(data) || data.length === 0) {
      return [];
    }

    const first = data[0];
    if (first && typeof first === 'object') {
      const productNamesStr = first.ProductNames ?? first.productNames;
      if (typeof productNamesStr === 'string' && productNamesStr.trim() !== '') {
        return productNamesStr
          .split(',')
          .map((s: string) => s.trim())
          .filter(Boolean);
      }

      const rawStr = first.response;
      if (typeof rawStr === 'string' && rawStr.trim() !== '') {
        try {
          const parsed = JSON.parse(rawStr);
          if (Array.isArray(parsed)) {
            return parsed.map((item: any) => String(item.Name ?? item.ProductName ?? item.productName ?? item));
          } else if (parsed && typeof parsed === 'object') {
            const list = parsed.data ?? parsed.rows ?? parsed.list ?? parsed.records ?? parsed.Records;
            if (Array.isArray(list)) {
              return list.map((item: any) => String(item.Name ?? item.ProductName ?? item.productName ?? item));
            }
            const names = parsed.ProductNames ?? parsed.productNames;
            if (typeof names === 'string') {
              return names.split(',').map((s: string) => s.trim()).filter(Boolean);
            }
          }
        } catch {
          return rawStr.split(',').map((s: string) => s.trim()).filter(Boolean);
        }
      }
    }

    return [];
  } catch (e) {
    console.error('getProductName failed:', e);
    return [];
  }
}

export async function fetchManufacturerSuggestions(
  searchParams: string,
  signal?: AbortSignal,
): Promise<string[]> {
  try {
    const { data, error } = await postToWorkflow<any>(
      'wf-inventoryreports',
      {
        action: 'getManufacturer',
        searchParams: searchParams.trim(),
      },
      signal,
    );

    if (error || !data || !Array.isArray(data) || data.length === 0) {
      return [];
    }

    const first = data[0];
    if (first && typeof first === 'object') {
      const productNamesStr = first.ManufacturerNames ?? first.manufacturerNames ?? first.ProductNames ?? first.productNames ?? first.Manufacturers ?? first.manufacturers;
      if (typeof productNamesStr === 'string' && productNamesStr.trim() !== '') {
        return productNamesStr
          .split(',')
          .map((s: string) => s.trim())
          .filter(Boolean);
      }

      const rawStr = first.response;
      if (typeof rawStr === 'string' && rawStr.trim() !== '') {
        try {
          const parsed = JSON.parse(rawStr);
          if (Array.isArray(parsed)) {
            return parsed.map((item: any) => String(item.Manufacturer ?? item.manufacturer ?? item));
          } else if (parsed && typeof parsed === 'object') {
            const list = parsed.data ?? parsed.rows ?? parsed.list ?? parsed.records ?? parsed.Records;
            if (Array.isArray(list)) {
              return list.map((item: any) => String(item.Manufacturer ?? item.manufacturer ?? item));
            }
            const names = parsed.ManufacturerNames ?? parsed.manufacturerNames ?? parsed.ProductNames ?? parsed.productNames ?? parsed.Manufacturers ?? parsed.manufacturers;
            if (typeof names === 'string') {
              return names.split(',').map((s: string) => s.trim()).filter(Boolean);
            }
          }
        } catch {
          return rawStr.split(',').map((s: string) => s.trim()).filter(Boolean);
        }
      }
    }

    return [];
  } catch (e) {
    console.error('getManufacture failed:', e);
    return [];
  }
}

export async function fetchCategorySuggestions(
  searchParams: string,
  signal?: AbortSignal,
): Promise<string[]> {
  try {
    const { data, error } = await postToWorkflow<any>(
      'wf-inventoryreports',
      {
        action: 'getCategory',
        searchParams: searchParams.trim(),
      },
      signal,
    );

    if (error || !data || !Array.isArray(data) || data.length === 0) {
      return [];
    }

    const first = data[0];
    if (first && typeof first === 'object') {
      const namesStr = first.Categories ?? first.categories ?? first.CategoryNames ?? first.categoryNames ?? first.Category ?? first.category;
      if (typeof namesStr === 'string' && namesStr.trim() !== '') {
        return namesStr.split(',').map((s: string) => s.trim()).filter(Boolean);
      }

      const rawStr = first.response;
      if (typeof rawStr === 'string' && rawStr.trim() !== '') {
        try {
          const parsed = JSON.parse(rawStr);
          if (Array.isArray(parsed)) {
            return parsed.map((item: any) => String(item.Category ?? item.category ?? item));
          } else if (parsed && typeof parsed === 'object') {
            const list = parsed.data ?? parsed.rows ?? parsed.list ?? parsed.records ?? parsed.Records;
            if (Array.isArray(list)) {
              return list.map((item: any) => String(item.Category ?? item.category ?? item));
            }
            const names = parsed.Categories ?? parsed.categories ?? parsed.CategoryNames ?? parsed.categoryNames ?? parsed.Category ?? parsed.category;
            if (typeof names === 'string') {
              return names.split(',').map((s: string) => s.trim()).filter(Boolean);
            }
          }
        } catch {
          return rawStr.split(',').map((s: string) => s.trim()).filter(Boolean);
        }
      }
    }

    return [];
  } catch (e) {
    console.error('getCategory failed:', e);
    return [];
  }
}

export async function fetchDosageFormSuggestions(
  searchParams: string,
  signal?: AbortSignal,
): Promise<string[]> {
  try {
    const { data, error } = await postToWorkflow<any>(
      'wf-inventoryreports',
      {
        action: 'getDosageForm',
        searchParams: searchParams.trim(),
      },
      signal,
    );

    if (error || !data || !Array.isArray(data) || data.length === 0) {
      return [];
    }

    const first = data[0];
    if (first && typeof first === 'object') {
      const namesStr = first.DosageForms ?? first.dosageForms ?? first.DosageFormNames ?? first.dosageFormNames ?? first.DosageForm ?? first.dosageForm;
      if (typeof namesStr === 'string' && namesStr.trim() !== '') {
        return namesStr.split(',').map((s: string) => s.trim()).filter(Boolean);
      }

      const rawStr = first.response;
      if (typeof rawStr === 'string' && rawStr.trim() !== '') {
        try {
          const parsed = JSON.parse(rawStr);
          if (Array.isArray(parsed)) {
            return parsed.map((item: any) => String(item.DosageForm ?? item.dosageForm ?? item));
          } else if (parsed && typeof parsed === 'object') {
            const list = parsed.data ?? parsed.rows ?? parsed.list ?? parsed.records ?? parsed.Records;
            if (Array.isArray(list)) {
              return list.map((item: any) => String(item.DosageForm ?? item.dosageForm ?? item));
            }
            const names = parsed.DosageForms ?? parsed.dosageForms ?? parsed.DosageFormNames ?? parsed.dosageFormNames ?? parsed.DosageForm ?? parsed.dosageForm;
            if (typeof names === 'string') {
              return names.split(',').map((s: string) => s.trim()).filter(Boolean);
            }
          }
        } catch {
          return rawStr.split(',').map((s: string) => s.trim()).filter(Boolean);
        }
      }
    }

    return [];
  } catch (e) {
    console.error('getDosageForm failed:', e);
    return [];
  }
}

export async function fetchMedicineTypeSuggestions(
  searchParams: string,
  signal?: AbortSignal,
): Promise<string[]> {
  try {
    const { data, error } = await postToWorkflow<any>(
      'wf-inventoryreports',
      {
        action: 'getMedicineType',
        searchParams: searchParams.trim(),
      },
      signal,
    );

    if (error || !data || !Array.isArray(data) || data.length === 0) {
      return [];
    }

    const first = data[0];
    if (first && typeof first === 'object') {
      const namesStr = first.MedicineTypes ?? first.medicineTypes ?? first.MedicineTypeNames ?? first.medicineTypeNames ?? first.MedicineType ?? first.medicineType;
      if (typeof namesStr === 'string' && namesStr.trim() !== '') {
        return namesStr.split(',').map((s: string) => s.trim()).filter(Boolean);
      }

      const rawStr = first.response;
      if (typeof rawStr === 'string' && rawStr.trim() !== '') {
        try {
          const parsed = JSON.parse(rawStr);
          if (Array.isArray(parsed)) {
            return parsed.map((item: any) => String(item.MedicineType ?? item.medicineType ?? item));
          } else if (parsed && typeof parsed === 'object') {
            const list = parsed.data ?? parsed.rows ?? parsed.list ?? parsed.records ?? parsed.Records;
            if (Array.isArray(list)) {
              return list.map((item: any) => String(item.MedicineType ?? item.medicineType ?? item));
            }
            const names = parsed.MedicineTypes ?? parsed.medicineTypes ?? parsed.MedicineTypeNames ?? parsed.medicineTypeNames ?? parsed.MedicineType ?? parsed.medicineType;
            if (typeof names === 'string') {
              return names.split(',').map((s: string) => s.trim()).filter(Boolean);
            }
          }
        } catch {
          return rawStr.split(',').map((s: string) => s.trim()).filter(Boolean);
        }
      }
    }

    return [];
  } catch (e) {
    console.error('getMedicineType failed:', e);
    return [];
  }
}
