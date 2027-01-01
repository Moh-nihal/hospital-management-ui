import { useState, useEffect, useRef } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { postToWorkflow } from '@/lib/api';
import { useToast } from '@/hooks/use-toast';
import { Search, ChevronDown, X } from 'lucide-react';
import { getCurrentUser } from '@/lib/auth';

const ITEMS_PER_PAGE = 20;

interface AddBillingItemDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    campCode: string;
    onSaveSuccess?: () => void;
}

export const AddBillingItemDialog = ({ open, onOpenChange, campCode, onSaveSuccess }: AddBillingItemDialogProps) => {
    const [selectedItem, setSelectedItem] = useState<any>(null);
    const [price, setPrice] = useState('0');
    const [items, setItems] = useState<any[]>([]);
    const [isLoading, setIsLoading] = useState(false);
    const [isSaving, setIsSaving] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');
    const [debouncedSearch, setDebouncedSearch] = useState('');
    const [upto, setUpto] = useState(0);
    const [hasMore, setHasMore] = useState(true);
    const [isDropdownOpen, setIsDropdownOpen] = useState(false);
    const [itemsLoaded, setItemsLoaded] = useState(false);
    const { toast } = useToast();
    const dropdownRef = useRef<HTMLDivElement>(null);
    const searchRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        const timer = setTimeout(() => setDebouncedSearch(searchQuery), 400);
        return () => clearTimeout(timer);
    }, [searchQuery]);

    useEffect(() => {
        if (open) {
            setSelectedItem(null);
            setPrice('0');
            setSearchQuery('');
            setDebouncedSearch('');
            setIsDropdownOpen(false);
            setItems([]);
            setUpto(0);
            setHasMore(true);
            setItemsLoaded(false);
            // Removed initial fetchItems here to implement lazy loading
        }
    }, [open]);

    useEffect(() => {
        if (open) {
            fetchItems(0, debouncedSearch, true);
        }
    }, [debouncedSearch, open]);

    useEffect(() => {
        const handleClickOutside = (e: MouseEvent) => {
            if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
                setIsDropdownOpen(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    useEffect(() => {
        if (isDropdownOpen) {
            setTimeout(() => searchRef.current?.focus(), 50);
        }
    }, [isDropdownOpen]);

    const fetchItems = async (uptoToFetch: number, search: string, reset: boolean = false) => {
        console.log("FETCHING ITEMS:", { uptoToFetch, search, reset });
        setIsLoading(true);
        try {
            const payload = {
                action: search.trim() ? "search" : "getitems",
                limit: ITEMS_PER_PAGE,
                upto: uptoToFetch,
                search: search.trim(),
                searchParams: search.trim(),
                campcode: campCode
            };

            const { data, error } = await postToWorkflow<any>("wf-campconfigureitems", payload);

            if (error) {
                toast({ title: "Error", description: error, variant: "destructive" });
                return;
            }

            if (data) {
                let parsed: any[] = [];
                if (typeof data === 'string') {
                    try { parsed = JSON.parse(data); } catch (e) { }
                } else if (Array.isArray(data)) {
                    parsed = data;
                    if (data[0] && Array.isArray(data[0].Items || data[0].items || data[0].Data || data[0].data)) {
                        parsed = data[0].Items || data[0].items || data[0].Data || data[0].data;
                    }
                } else if (data.Items || data.items || data.Data || data.data) {
                    parsed = data.Items || data.items || data.Data || data.data;
                } else {
                    parsed = [data];
                }

                const newItems = Array.isArray(parsed) ? parsed : [];
                console.log("FETCHED ITEMS COUNT:", newItems.length);
                setItems(prev => reset ? newItems : [...prev, ...newItems]);
                setHasMore(newItems.length === ITEMS_PER_PAGE);
                setUpto(uptoToFetch + newItems.length);
                setItemsLoaded(true);
            } else {
                if (reset) setItems([]);
                setHasMore(false);
                setItemsLoaded(true);
            }
        } catch (err: any) {
            console.error(err);
        } finally {
            setIsLoading(false);
        }
    };

    const handleLoadMore = () => {
        if (!isLoading && hasMore) {
            fetchItems(upto, debouncedSearch, false);
        }
    };

    const handleItemSelect = (item: any) => {
        setSelectedItem(item);
        setPrice(String(item.item_price || item.itemPrice || item.ItemPrice || item.price || item.Price || '0'));
        setIsDropdownOpen(false);
        setSearchQuery('');
    };

    const handleClearSelection = (e: React.MouseEvent) => {
        e.stopPropagation();
        setSelectedItem(null);
        setPrice('0');
        setSearchQuery('');
    };

    const getItemName = (item: any) =>
        item?.GroupName || item?.group_name || item?.item_name || item?.ItemName || item?.itemName || item?.name || item?.Name || '';

    const getItemCode = (item: any) =>
        item?.ItemCode || item?.item_code || item?.itemCode || item?.code || item?.Code || '';

    const getItemId = (item: any, idx: number = 0) =>
        String(item?.group_gdid || item?.Group_GDID || item?.id || item?.ID || idx);

    const handleSave = async () => {
        if (!selectedItem) {
            toast({ title: "Error", description: "Please select an item", variant: "destructive" });
            return;
        }

        setIsSaving(true);
        try {
            const user = getCurrentUser();
            const payload = {
                action: "save",
                group_gdid: getItemId(selectedItem),
                itemname: getItemName(selectedItem),
                itemcode: getItemCode(selectedItem),
                itemPrice: price,
                campcode: campCode,
                userEmail: user?.email || ''
            };
            const { error } = await postToWorkflow("wf-campconfigureitemsaftersave", payload);

            if (error) {
                toast({ title: "Error", description: error, variant: "destructive" });
                return;
            }

            toast({ title: "Success", description: "Item added successfully" });
            if (onSaveSuccess) onSaveSuccess();
            onOpenChange(false);
        } catch (err: any) {
            console.error(err);
            toast({ title: "Error", description: "Failed to save item", variant: "destructive" });
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent
                onOpenAutoFocus={(e) => e.preventDefault()}
                className="sm:max-w-[720px] p-0 border-none rounded-2xl shadow-2xl overflow-visible bg-[#faf9f8]"
            >
                {/* Header */}
                <DialogHeader className="px-8 pt-7 pb-5 border-b border-border/50 shrink-0">
                    <DialogTitle className="text-lg font-semibold text-foreground">Add Billing Item</DialogTitle>
                    <p className="text-sm text-muted-foreground mt-0.5">Select an item and set its price for this camp</p>
                </DialogHeader>

                <div className="px-8 py-7 space-y-6 overflow-visible min-h-[417px]">

                    {/* Item Name */}
                    <div className="space-y-2">
                        <Label className="text-xs font-semibold text-muted-foreground uppercase tracking-widest">Item Name</Label>

                        <div className="relative" ref={dropdownRef}>
                            {/* Trigger */}
                            <div
                                onClick={() => setIsDropdownOpen(prev => !prev)}
                                className={`flex items-center justify-between w-full border rounded-xl px-4 py-3 text-sm cursor-pointer bg-white transition-all
                            ${isDropdownOpen
                                        ? 'border-blue-600 shadow-[0_0_0_3px_rgba(37,99,235,0.12)]'
                                        : 'border-border hover:border-blue-600/40'
                                    }`}
                            >
                                {isLoading && !itemsLoaded ? (
                                    <span className="flex items-center gap-2 text-muted-foreground text-sm">
                                        <span className="animate-spin rounded-full h-3.5 w-3.5 border-b-2 border-blue-600"></span>
                                        Loading items...
                                    </span>
                                ) : (
                                    <span className={selectedItem ? 'text-foreground font-medium' : 'text-muted-foreground'}>
                                        {selectedItem ? getItemName(selectedItem) : 'Select an item'}
                                    </span>
                                )}
                                <div className="flex items-center gap-2 ml-2 shrink-0">
                                    {selectedItem && (
                                        <X
                                            className="w-3.5 h-3.5 text-muted-foreground hover:text-foreground transition-colors"
                                            onClick={handleClearSelection}
                                        />
                                    )}
                                    <ChevronDown className={`w-4 h-4 text-muted-foreground transition-transform duration-200 ${isDropdownOpen ? 'rotate-180' : ''}`} />
                                </div>
                            </div>

                            {/* Dropdown — renders outside dialog flow via fixed positioning */}
                            {isDropdownOpen && (
                                <div className="absolute z-[200] w-full mt-2 bg-white border border-border rounded-xl shadow-2xl overflow-hidden">
                                    {/* Search */}
                                    <div className="p-3 border-b border-border/60 bg-muted/20">
                                        <div className="relative">
                                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
                                            <input
                                                ref={searchRef}
                                                type="text"
                                                placeholder="Search items..."
                                                value={searchQuery}
                                                onChange={(e) => setSearchQuery(e.target.value)}
                                                className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-border rounded-lg outline-none focus:border-blue-600 transition-colors placeholder:text-muted-foreground/50"
                                            />
                                        </div>
                                    </div>

                                    {/* List */}
                                    <div className="max-h-[260px] overflow-y-auto scrollbar-thin scrollbar-thumb-gray-200">
                                        {isLoading && items.length === 0 ? (
                                            <div className="flex flex-col items-center justify-center py-10 gap-2">
                                                <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-blue-600"></div>
                                                <span className="text-xs text-muted-foreground">Loading items...</span>
                                            </div>
                                        ) : items.length === 0 ? (
                                            <div className="text-center py-10 text-sm text-muted-foreground">No items found</div>
                                        ) : (
                                            <>
                                                {items.map((item, idx) => {
                                                    const id = getItemId(item, idx);
                                                    const name = getItemName(item);
                                                    const isSelected = selectedItem && getItemId(selectedItem) === id;

                                                    return (
                                                        <div
                                                            key={id}
                                                            onClick={() => handleItemSelect(item)}
                                                            className={`px-4 py-2.5 text-sm cursor-pointer transition-colors border-b border-border/20 last:border-0
                                                        ${isSelected
                                                                    ? 'bg-blue-600/10 text-blue-600 font-medium'
                                                                    : 'hover:bg-blue-50/60 text-foreground'
                                                                }`}
                                                        >
                                                            {name}
                                                        </div>
                                                    );
                                                })}

                                                {hasMore && (
                                                    <div className="sticky bottom-0 bg-white border-t border-border/40 px-4 py-2.5">
                                                        <button
                                                            onClick={handleLoadMore}
                                                            disabled={isLoading}
                                                            className="w-full text-xs text-blue-600 font-semibold hover:underline disabled:opacity-50 flex items-center justify-center gap-1.5 py-0.5"
                                                        >
                                                            {isLoading ? (
                                                                <>
                                                                    <span className="animate-spin rounded-full h-3 w-3 border-b-2 border-blue-600"></span>
                                                                    Loading...
                                                                </>
                                                            ) : 'Load More'}
                                                        </button>
                                                    </div>
                                                )}
                                            </>
                                        )}
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Price */}
                    <div className="space-y-2">
                        <Label className="text-xs font-semibold text-muted-foreground uppercase tracking-widest">Price</Label>
                        <div className="relative">
                            <span className="absolute left-4 top-1/2 -translate-y-1/2 text-sm font-semibold text-muted-foreground select-none">₹</span>
                            <input
                                type="number"
                                value={price}
                                onChange={(e) => setPrice(e.target.value)}
                                className="w-full pl-8 pr-4 py-3 text-sm font-medium bg-white border border-border rounded-xl outline-none
                            focus:border-blue-600 focus:shadow-[0_0_0_3px_rgba(37,99,235,0.12)] transition-all
                            appearance-none [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none [-moz-appearance:textfield]"
                            />
                        </div>
                    </div>

                    {/* Selected Summary */}
                    {selectedItem && (
                        <div className="rounded-xl border border-blue-600/20 bg-gradient-to-r from-blue-600/5 to-blue-50/30 px-5 py-4 flex items-center justify-between">
                            <div>
                                <p className="text-xs text-muted-foreground font-medium mb-0.5">Selected Item</p>
                                <p className="text-sm font-semibold text-foreground">{getItemName(selectedItem)}</p>
                            </div>
                            <div className="text-right">
                                <p className="text-xs text-muted-foreground font-medium mb-0.5">Price</p>
                                <p className="text-base font-bold text-blue-600">₹{price}</p>
                            </div>
                        </div>
                    )}
                </div>

                {/* Footer */}
                <DialogFooter className="px-8 py-5 border-t border-border/50 bg-white/60 flex items-center justify-end gap-3 shrink-0">
                    <Button
                        variant="outline"
                        onClick={() => onOpenChange(false)}
                        disabled={isSaving}
                        className="text-blue-600 border-blue-600/30 hover:bg-blue-600/8 hover:border-blue-600 hover:text-blue-600 h-10 px-6 text-sm font-medium bg-transparent rounded-xl"
                    >
                        Cancel
                    </Button>
                    <Button
                        onClick={handleSave}
                        disabled={isSaving || !selectedItem}
                        className="bg-blue-600 hover:bg-blue-700 text-white px-7 h-10 text-sm font-semibold border-none rounded-xl disabled:opacity-40 transition-all"
                    >
                        {isSaving ? (
                            <span className="flex items-center gap-2">
                                <span className="animate-spin rounded-full h-3.5 w-3.5 border-b-2 border-white"></span>
                                Saving...
                            </span>
                        ) : 'Save Item'}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};