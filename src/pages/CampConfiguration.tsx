import { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate, useLocation, useParams } from 'react-router-dom';
import MainLayout from '@/components/layout/MainLayout';
import GradientHeader from '@/components/header/GradientHeader';
import SearchInput from '@/components/table/SearchInput';
import NewAppointmentSheet from '@/components/appointments/NewAppointmentSheet';
import { AddBillingItemDialog } from '@/components/camp/AddBillingItemDialog';
import { DeleteConfirmationDialog } from '@/components/camp/DeleteConfirmationDialog';
import { ArrowLeft, FileQuestion, Trash2 } from 'lucide-react';
import { postToWorkflow } from '@/lib/api';
import { getCurrentUser } from '@/lib/auth';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';

const ITEMS_PER_PAGE = 20;

const CampConfiguration = () => {
    const navigate = useNavigate();
    const location = useLocation();
    const { campCode } = useParams();
    const [camp, setCamp] = useState(location.state?.camp || {});
    const { toast } = useToast();
    const abortControllerRef = useRef<AbortController | null>(null);

    const [searchQuery, setSearchQuery] = useState('');
    const [debouncedSearch, setDebouncedSearch] = useState('');
    const [isAddBillingItemOpen, setIsAddBillingItemOpen] = useState(false);
    const [isNewAppointmentOpen, setIsNewAppointmentOpen] = useState(false);
    const [isDeleteConfirmOpen, setIsDeleteConfirmOpen] = useState(false);
    const [isDeleting, setIsDeleting] = useState(false);
    const [itemToDelete, setItemToDelete] = useState<any>(null);
    
    const [items, setItems] = useState<any[]>([]);
    const [isLoading, setIsLoading] = useState(false);
    const [upto, setUpto] = useState(0);
    const [hasMore, setHasMore] = useState(true);

    useEffect(() => {
        const timer = setTimeout(() => setDebouncedSearch(searchQuery), 400);
        return () => clearTimeout(timer);
    }, [searchQuery]);

    // Fetch camp metadata if missing (e.g. on page refresh)
    useEffect(() => {
        const fetchCampMetadata = async () => {
            if (!campCode) return;
            try {
                const { data } = await postToWorkflow<any>("wf-campconfigureitems", {
                    action: "getdetails",
                    campcode: campCode,
                    limit: 1
                });
                if (data) {
                    let parsed = data;
                    if (Array.isArray(data)) {
                        parsed = data[0]?.Data?.[0] || data[0]?.data?.[0] || data[0] || {};
                    } else if (data.Data?.[0] || data.data?.[0]) {
                        parsed = data.Data[0] || data.data[0];
                    }
                    if (parsed && Object.keys(parsed).length > 0) {
                        setCamp(parsed);
                    }
                }
            } catch (err) {
                console.error("Failed to fetch camp metadata", err);
            }
        };

        if (!camp.code || Object.keys(camp).length <= 1) {
            fetchCampMetadata();
        }
    }, [campCode, camp.code]);

    const fetchConfiguredItems = useCallback(async (uptoToFetch: number, search: string, reset: boolean = false) => {
        if (!camp.code) return;

        if (abortControllerRef.current) {
            abortControllerRef.current.abort();
        }
        const controller = new AbortController();
        abortControllerRef.current = controller;

        setIsLoading(true);
        try {
            const payload = {
                action: search.trim() ? "search" : "getdetails",
                campcode: camp.code,
                limit: ITEMS_PER_PAGE,
                upto: uptoToFetch,
                searchParams: search
            };

            const { data, error } = await postToWorkflow<any>(
                "wf-campconfigure",
                payload,
                controller.signal
            );

            if (error) {
                if (error !== "Request cancelled") {
                    toast({ title: "Error", description: error, variant: "destructive" });
                }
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
                console.log("RAW ITEM SAMPLE:", newItems[0]); 
                setItems(prev => reset ? newItems : [...prev, ...newItems]);
                setHasMore(newItems.length === ITEMS_PER_PAGE);
                setUpto(uptoToFetch + newItems.length);
            } else {
                if (reset) setItems([]);
                setHasMore(false);
            }
        } catch (err: any) {
            console.error(err);
        } finally {
            setIsLoading(false);
        }
    }, [camp.code, toast]);

    useEffect(() => {
        fetchConfiguredItems(0, debouncedSearch, true);
        return () => {
            if (abortControllerRef.current) {
                abortControllerRef.current.abort();
            }
        };
    }, [debouncedSearch, fetchConfiguredItems]);

    const handleLoadMore = () => {
        if (!isLoading && hasMore) {
            fetchConfiguredItems(upto, debouncedSearch, false);
        }
    };

    const handleDelete = (item: any) => {
        setItemToDelete(item);
        setIsDeleteConfirmOpen(true);
    };

    const confirmDelete = async () => {
        if (!itemToDelete) return;
        
        setIsDeleting(true);
        try {
            const user = getCurrentUser();
            const payload = {
                action: "delete",
                ItemCode: itemToDelete.ItemCode || itemToDelete.itemcode || itemToDelete.item_code || itemToDelete.code || '',
                GroupGDID: itemToDelete.GroupGDID || itemToDelete.group_gdid || itemToDelete.rowid || itemToDelete.rowID || itemToDelete.id || '',
                rowid: itemToDelete.rowid || itemToDelete.rowID || itemToDelete.GroupGDID || itemToDelete.group_gdid || itemToDelete.id || '',
                campcode: camp.code,
                userEmail: user?.email || ''
            };
            const { error } = await postToWorkflow("wf-campconfigureitemsdelete", payload);
            if (error) {
                toast({ title: "Error", description: error, variant: "destructive" });
                return;
            }
            toast({ title: "Success", description: "Item removed successfully" });
            setIsDeleteConfirmOpen(false);
            fetchConfiguredItems(0, debouncedSearch, true);
        } catch (err) {
            console.error(err);
            toast({ title: "Error", description: "Failed to delete item", variant: "destructive" });
        } finally {
            setIsDeleting(false);
            setItemToDelete(null);
        }
    };

    const summaryCards = [
        { label: 'Camp Name', value: camp?.name || '-', bg: 'bg-rose-50' },
        { label: 'Venue', value: camp?.venue || '-', bg: 'bg-amber-100' },
        { label: 'Date From', value: camp?.dateFrom || '-', bg: 'bg-green-100' },
        { label: 'Date To', value: camp?.dateTo || '-', bg: 'bg-yellow-100' },
        { label: 'Responsible Person', value: camp?.inCharge || '-', bg: 'bg-pink-100' },
    ];

    return (
        <MainLayout activeNavItem="camp" showTopSearch={false}>
            <div className="flex flex-col h-full overflow-hidden bg-background">
                <GradientHeader
                    title="Camp Configuration"
                    onNewAppointmentClick={() => setIsNewAppointmentOpen(true)}
                />
                <NewAppointmentSheet open={isNewAppointmentOpen} onOpenChange={setIsNewAppointmentOpen} />
                <AddBillingItemDialog
                    open={isAddBillingItemOpen}
                    onOpenChange={setIsAddBillingItemOpen}
                    campCode={camp.code || ''}
                    onSaveSuccess={() => {
                        fetchConfiguredItems(0, debouncedSearch, true);
                    }}
                />
                <DeleteConfirmationDialog
                    open={isDeleteConfirmOpen}
                    onOpenChange={setIsDeleteConfirmOpen}
                    onConfirm={confirmDelete}
                    isLoading={isDeleting}
                />
                <div className="p-4 md:p-6 flex-1 flex flex-col overflow-hidden gap-4 md:gap-6">

                {/* Back button and Summary */}
                <div className="bg-card rounded-lg border border-border shadow-sm p-4 md:p-6 shrink-0">
                    <button
                        onClick={() => navigate('/camp')}
                        className="flex items-center text-sm font-medium text-muted-foreground hover:text-foreground mb-4 md:mb-6 transition-colors"
                    >
                        <ArrowLeft className="w-4 h-4 mr-2" />
                        Camp List
                    </button>

                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
                        {summaryCards.map((card, idx) => (
                            <div key={idx} className={`${card.bg} p-3 md:p-4 rounded-lg flex flex-col justify-center`}>
                                <span className="text-xs text-muted-foreground mb-1 font-medium">{card.label}</span>
                                <span className="text-sm md:text-base font-semibold text-foreground break-words">{card.value}</span>
                            </div>
                        ))}
                    </div>
                </div>

                {/* Details Section */}
                <div className="bg-card rounded-lg border border-border shadow-sm flex-1 flex flex-col overflow-hidden min-h-0">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between px-4 md:px-6 py-4 border-b border-border shrink-0 gap-4">
                        <div className="flex items-center gap-4 flex-wrap">
                            <span className="text-base font-semibold text-foreground">
                                Billing Items
                            </span>
                            <button
                                onClick={() => setIsAddBillingItemOpen(true)}
                                className="text-blue-600 flex items-center gap-1 text-sm font-medium hover:text-blue-700 transition-colors"
                            >
                                <span className="text-lg leading-none mb-[2px]">+</span> Add Items
                            </button>
                        </div>
                        <div className="w-full sm:w-auto">
                            <SearchInput value={searchQuery} onChange={setSearchQuery} inputTextClassName="text-sm h-8" />
                        </div>
                    </div>

                    <div className="flex-1 overflow-auto relative bg-background">
                        <table className="w-full text-sm text-left whitespace-nowrap min-w-[600px] border-separate border-spacing-0">
                            <thead className="bg-muted sticky top-0 z-10 border-b border-border">
                                <tr>
                                    <th className="px-6 py-4 font-semibold text-foreground">Billing Item</th>
                                    <th className="px-6 py-4 font-semibold text-foreground w-[200px]">Price</th>
                                    <th className="px-6 py-4 font-semibold text-foreground w-[150px] text-center">Action</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-border">
                                {items.map((item, idx) => {
                                    const itemName = item.itemname || item.itemName || item.item_name || item.name || item.GroupName || item.group_name;
                                    const price = item.itemPrice || item.item_price || item.ItemPrice || item.price;
                                    // Consider item empty if it has neither name nor ID
                                    const isItemEmpty = !itemName && !item.ItemCode && !item.itemcode && !item.item_code && !item.GroupGDID && !item.group_gdid;
                                    
                                    if (isItemEmpty) return null;

                                    return (
                                        <tr key={idx} className="hover:bg-muted/30 transition-colors">
                                            <td className="px-6 py-4 text-foreground font-medium">
                                                {itemName}
                                            </td>
                                            <td className="px-6 py-4 text-foreground font-semibold text-blue-600">
                                                {price !== undefined && price !== null ? `₹${price}` : ''}
                                            </td>
                                            <td className="px-6 py-4 text-center">
                                                <button
                                                    onClick={() => handleDelete(item)}
                                                    className="p-2 text-muted-foreground hover:text-destructive transition-colors rounded-lg hover:bg-destructive/10"
                                                >
                                                    <Trash2 className="w-4 h-4" />
                                                </button>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>

                        {isLoading && items.length === 0 && (
                            <div className="flex flex-col items-center justify-center py-20 gap-3">
                                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
                                <span className="text-sm text-muted-foreground">Loading billing items...</span>
                            </div>
                        )}

                        {!isLoading && items.length === 0 && (
                            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none mt-10">
                                <div className="text-muted-foreground/30 mb-4">
                                    <FileQuestion className="w-16 h-16" />
                                </div>
                                <div className="text-base font-semibold text-foreground mb-1">No Data Found</div>
                                <div className="text-sm text-muted-foreground">Sufficient data is required to show the result</div>
                            </div>
                        )}

                        {hasMore && (
                            <div className="p-4 flex justify-center border-t border-border bg-muted/10">
                                <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={handleLoadMore}
                                    disabled={isLoading}
                                    className="text-blue-600 border-blue-600/30 hover:bg-blue-600/10"
                                >
                                    {isLoading ? 'Loading...' : 'Load More Items'}
                                </Button>
                            </div>
                        )}
                    </div>
                </div>
                </div>
            </div>
        </MainLayout>
    );
};

export default CampConfiguration;