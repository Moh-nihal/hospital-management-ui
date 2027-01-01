import React, { useEffect, useState, useRef } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { useToast } from '@/hooks/use-toast';
import { fetchCultureItems, saveCultureItems } from '@/lib/labWorklistWorkflow';
import { Loader2 } from 'lucide-react';
import { PRODUCT_CATALOG_WORKFLOW_ID, PRODUCT_CATALOG_FETCH_ACTION } from '@/config';
import { postToWorkflow } from '@/lib/api';

export interface CultureItem {
  id: string;
  name: string;
  code: string;
  type: string;
  selected: boolean;
  productGdid: string;
}

interface CultureAddModalProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  workOrderGdid: string;
  groupGdid: string;
  onSaved?: () => void;
}

// Module-level cache for snappy performance on subsequent opens
let cachedCatalogMap: Map<string, { name: string; code: string; type: string }> | null = null;

function extractCatalogArray(data: unknown): any[] {
  if (!data || !Array.isArray(data) || data.length === 0) return [];
  const first = data[0] as Record<string, unknown>;

  const tryArray = (raw: unknown): any[] | null => {
    if (Array.isArray(raw)) return raw;
    if (typeof raw === 'string' && raw.trim()) {
      try {
        const p = JSON.parse(raw.trim());
        return Array.isArray(p) ? p : null;
      } catch {
        return null;
      }
    }
    return null;
  };

  for (const key of ['ProductCatalog', 'productCatalog', 'ProductList', 'Catalog', 'Products']) {
    const arr = tryArray(first[key]);
    if (arr) return arr;
  }
  return [];
}

function parseCultureItem(
  raw: any,
  idx: number,
  catalogMap: Map<string, { name: string; code: string; type: string }> | null
): CultureItem | null {
  if (!raw) return null;
  const productGdid = String(raw.Product_GDID || raw.ProductGDID || '').trim();
  // The rowID is preferred for save payload; fallback to Product_GDID
  const id = String(raw.rowID || raw.RowID || productGdid || `row-${idx}`).trim();

  // Enrich using data from product catalog lookup
  const cat = catalogMap?.get(productGdid);

  const name = cat?.name || String(raw.ProductName || raw.ItemName || raw.Name || `Product ${productGdid ? productGdid.substring(0, 8) : idx}`).trim();
  const code = cat?.code || String(raw.ProductCode || raw.code || '').trim();

  const isActuallyDrug =
    cat?.type?.toLowerCase().includes('drug') ||
    String(raw.IsDrug || '').toLowerCase() === 'yes' ||
    String(raw.isDrug || '').toLowerCase() === 'yes' ||
    raw.isDrug === true;

  const type = isActuallyDrug ? 'Drug' : '';

  const selected = true;

  return { id, name, code, type, selected, productGdid };
}

const CultureAddModal: React.FC<CultureAddModalProps> = ({
  isOpen,
  onOpenChange,
  workOrderGdid,
  groupGdid,
  onSaved,
}) => {
  const { toast } = useToast();
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [items, setItems] = useState<CultureItem[]>([]);
  const isMounted = useRef(true);

  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (!isOpen || !workOrderGdid || !groupGdid) {
      setItems([]);
      return;
    }

    setLoading(true);
    void (async () => {
      try {
        // 1. Fetch product catalog if not cached
        if (!cachedCatalogMap) {
          const catalogRes = await postToWorkflow<unknown>(
            PRODUCT_CATALOG_WORKFLOW_ID,
            { action: PRODUCT_CATALOG_FETCH_ACTION }
          );

          if (catalogRes.data) {
            const map = new Map<string, { name: string; code: string; type: string }>();
            const rows = extractCatalogArray(catalogRes.data);
            rows.forEach((item: any) => {
              const gdid = String(item.Product_GDID || item.ProductGDID || '').trim();
              if (gdid) {
                map.set(gdid, {
                  name: String(item.ProductName || item.productName || item.name || '').trim(),
                  code: String(item.ProductCode || item.productCode || item.code || '').trim(),
                  type: (String(item.IsDrug || '').toLowerCase() === 'yes' || String(item.ProductType || '').toLowerCase().includes('drug')) ? 'Drug' : String(item.ProductType || item.productType || '').trim(),
                });
              }
            });
            cachedCatalogMap = map;
          }
        }

        // 2. Fetch CultureAdd items
        const { data, error } = await fetchCultureItems(workOrderGdid, groupGdid);

        if (!isMounted.current) return;

        if (error) {
          toast({
            title: 'Error fetching items',
            description: error,
            variant: 'destructive',
          });
        } else if (data) {
          const parsed = data
            .map((item, index) => parseCultureItem(item, index, cachedCatalogMap))
            .filter((item): item is CultureItem => item !== null);
          setItems(parsed);
        }
      } catch (err: any) {
        if (isMounted.current) {
          toast({
            title: 'Fetch Error',
            description: err.message || 'An error occurred while fetching data.',
            variant: 'destructive',
          });
        }
      } finally {
        if (isMounted.current) {
          setLoading(false);
        }
      }
    })();
  }, [isOpen, workOrderGdid, groupGdid, toast]);

  const toggleSelect = (id: string) => {
    setItems((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, selected: !item.selected } : item
      )
    );
  };

  const handleSave = async () => {
    const selectedItems = items.filter((item) => item.selected);
    const selectedIds = selectedItems.map((item) => item.id);
    const selectedProductGdids = selectedItems.map((item) => item.productGdid);

    if (selectedIds.length === 0) {
      toast({
        title: 'No items selected',
        description: 'Please select at least one item to add.',
        variant: 'destructive',
      });
      return;
    }

    setSaving(true);
    const { success, error } = await saveCultureItems(
      workOrderGdid,
      groupGdid,
      selectedIds,
      selectedProductGdids
    );

    if (!isMounted.current) return;
    setSaving(false);

    if (error) {
      toast({
        title: 'Failed to add items',
        description: error,
        variant: 'destructive',
      });
    } else if (success) {
      toast({
        title: 'Success',
        description: 'Culture items added successfully.',
      });
      onSaved?.();
      onOpenChange(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[850px] p-0 overflow-hidden border-none shadow-2xl rounded-2xl bg-white">
        <div className="p-8 flex flex-col gap-6">
          <DialogHeader className="p-0 m-0">
            <DialogTitle className="text-xl font-bold text-[#1A1A1A] text-left">Product Name</DialogTitle>
          </DialogHeader>

          {/* Scrollable Item Box */}
          <div className="border border-[#E5E7EB] rounded-lg p-6 min-h-[250px] max-h-[400px] overflow-y-auto bg-white">
            {loading ? (
              <div className="flex items-center justify-center min-h-[200px]">
                <Loader2 className="h-8 w-8 animate-spin text-[#2463eb]" />
              </div>
            ) : items.length === 0 ? (
              <div className="flex items-center justify-center min-h-[200px] text-slate-500 text-sm font-medium">
                No available products to add.
              </div>
            ) : (
              <div className="flex flex-col gap-4">
                {items.map((item) => (
                  <div key={item.id} className="flex items-start gap-3 group cursor-pointer select-none" onClick={() => toggleSelect(item.id)}>
                    <Checkbox
                      id={`culture-item-${item.id}`}
                      checked={item.selected}
                      onCheckedChange={() => toggleSelect(item.id)}
                      className="w-[18px] h-[18px] mt-0.5 border-2 border-slate-300 data-[state=checked]:bg-[#2463eb] data-[state=checked]:border-[#2463eb] rounded-md transition-colors"
                      onClick={(e) => e.stopPropagation()}
                    />
                    <label
                      htmlFor={`culture-item-${item.id}`}
                      className="text-[15px] font-medium text-[#1A1A1A] cursor-pointer flex-1 leading-tight flex items-baseline gap-1.5"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <span className="font-bold text-slate-900">{item.name}</span>
                      {item.code && <span className="text-slate-700 text-[13px]">({item.code})</span>}
                      {item.type && <span className="text-slate-500 text-[13px] italic">({item.type})</span>}
                    </label>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Buttons */}
          <div className="flex justify-end gap-3 mt-2">
            <Button
              variant="outline"
              onClick={() => onOpenChange(false)}
              className="border-2 border-[#2463eb] text-[#2463eb] hover:bg-[#2463eb]/5 hover:text-[#2463eb] font-semibold h-10 px-6 rounded-lg text-sm shadow-none transition-colors min-w-[100px]"
              disabled={saving}
            >
              Cancel
            </Button>
            <Button
              onClick={handleSave}
              disabled={loading || saving}
              className="bg-[#2463eb] hover:bg-[#2463eb]/90 text-white font-semibold h-10 px-6 rounded-lg text-sm min-w-[100px] shadow-none transition-colors"
            >
              {saving ? (
                <div className="flex items-center gap-1.5 justify-center">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Adding...</span>
                </div>
              ) : (
                'Add'
              )}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default CultureAddModal;
