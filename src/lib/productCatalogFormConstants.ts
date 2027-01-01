/** Shared dropdown sources for Product Catalog (aligned with product group lab options). */

export const PRODUCT_CATALOG_TYPES = ['Lab Test', 'Scan', 'Material', 'Service'] as const;

export const PRODUCT_CATALOG_ACTIVE = ['Active', 'Inactive'] as const;

export const PRODUCT_CATALOG_YES_NO = ['Yes', 'No'] as const;

/** Result type for lab products (Product Catalog form — matches workflow / UI). */
export const PRODUCT_CATALOG_RESULT_TYPES = ['String', 'Dropdown'] as const;

/** Sub-group examples from lab catalog reference; extend as your workflow returns. */
export const PRODUCT_CATALOG_SUB_GROUPS = [
  'PLATELET COUNT',
  'DIFFERENTIAL COUNT',
] as const;

export const PRODUCT_CATALOG_SPECIMEN_TYPES = [
  'ASCITIC FLUID',
  'BLOOD',
  'Bone Marrow Smear',
  'CITRATE ESR',
  'EDTA WHOLE BLOOD',
  'PLASMA',
  'PLEURAL FLUID',
  'PUS',
  'SEMEN',
  'SERUM / FLOURIDE PLASMA',
  'SPUTUM',
  'STOOL',
  'SWAB',
  'TISSUE',
  'URINE',
] as const;

export function isLabProductType(value: string): boolean {
  return value.trim().toLowerCase() === 'lab test';
}
