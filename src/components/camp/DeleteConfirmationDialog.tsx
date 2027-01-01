import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { AlertCircle } from 'lucide-react';

interface DeleteConfirmationDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onConfirm: () => void;
    title?: string;
    description?: string;
    isLoading?: boolean;
}

export const DeleteConfirmationDialog = ({
    open,
    onOpenChange,
    onConfirm,
    title = "Delete Item",
    description = "Are you sure you want to delete this item? This action cannot be undone.",
    isLoading = false
}: DeleteConfirmationDialogProps) => {
    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-[400px] p-0 border-none rounded-2xl shadow-2xl bg-white overflow-hidden">
                <div className="p-8 space-y-6">
                    <div className="flex flex-col items-center text-center space-y-4">
                        <div className="w-14 h-14 rounded-full bg-rose-50 flex items-center justify-center">
                            <AlertCircle className="w-7 h-7 text-[#c2215c]" />
                        </div>
                        <div className="space-y-2">
                            <DialogHeader>
                                <DialogTitle className="text-xl font-semibold text-center text-foreground">{title}</DialogTitle>
                            </DialogHeader>
                            <p className="text-sm text-muted-foreground max-w-[280px] leading-relaxed">
                                {description}
                            </p>
                        </div>
                    </div>
                </div>
                <DialogFooter className="px-6 py-5 border-t border-border/50 bg-muted/20 flex flex-row items-center justify-center gap-3 sm:justify-center">
                    <Button
                        variant="outline"
                        onClick={() => onOpenChange(false)}
                        disabled={isLoading}
                        className="flex-1 text-[#c2215c] border-[#c2215c]/30 hover:bg-[#c2215c]/8 hover:border-[#c2215c] h-11 text-sm font-semibold rounded-xl bg-white transition-all"
                    >
                        No, Keep it
                    </Button>
                    <Button
                        onClick={onConfirm}
                        disabled={isLoading}
                        className="flex-1 bg-[#c2215c] hover:bg-[#a61c4f] text-white h-11 text-sm font-semibold border-none rounded-xl shadow-lg shadow-rose-900/10 transition-all active:scale-[0.98]"
                    >
                        {isLoading ? (
                            <span className="flex items-center gap-2 justify-center">
                                <span className="animate-spin rounded-full h-3.5 w-3.5 border-b-2 border-white"></span>
                                Deleting...
                            </span>
                        ) : 'Yes, Delete'}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};
