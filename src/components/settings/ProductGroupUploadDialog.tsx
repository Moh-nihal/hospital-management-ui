import { useEffect, useRef, useState } from 'react';
import { Upload } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { uploadProductGroupFile } from '@/lib/productGroupFileUpload';
import { cn } from '@/lib/utils';

type ProductGroupUploadDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onUploaded?: () => void;
};

const ProductGroupUploadDialog = ({
  open,
  onOpenChange,
  onUploaded,
}: ProductGroupUploadDialogProps) => {
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!open) {
      setSelectedFile(null);
      setIsSubmitting(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  }, [open]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    setSelectedFile(file);
  };

  const handleSubmit = async () => {
    if (!selectedFile) {
      toast({
        title: 'No file selected',
        description: 'Choose a file before submitting.',
        variant: 'destructive',
      });
      return;
    }

    setIsSubmitting(true);
    try {
      const { error } = await uploadProductGroupFile(selectedFile);
      if (error) {
        toast({
          title: 'Upload failed',
          description: error,
          variant: 'destructive',
        });
        return;
      }
      toast({
        title: 'Upload complete',
        description: `${selectedFile.name} was uploaded successfully.`,
      });
      onUploaded?.();
      onOpenChange(false);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="gap-0 overflow-hidden p-0 sm:max-w-md">
        <DialogHeader className="border-b border-border px-6 py-4 text-left">
          <DialogTitle className="text-lg font-semibold">Upload product groups</DialogTitle>
        </DialogHeader>

        <div className="space-y-4 px-6 py-5">
          <p className="text-sm text-muted-foreground">
            Select a file to import product groups. The file will be sent when you click Submit.
          </p>

          <label
            htmlFor="pg-bulk-upload-file"
            className={cn(
              'flex min-h-[140px] cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed border-coral/40 bg-muted/30 px-4 py-8 text-center transition-colors hover:bg-muted/50',
              isSubmitting && 'pointer-events-none opacity-60',
            )}
          >
            <Upload className="mb-2 h-8 w-8 text-coral opacity-80" />
            <span className="text-sm font-medium text-coral">
              {selectedFile ? 'Change file' : 'Choose file'}
            </span>
            <input
              ref={fileInputRef}
              id="pg-bulk-upload-file"
              type="file"
              className="sr-only"
              disabled={isSubmitting}
              accept=".xlsx,.xls,.csv"
              onChange={handleFileChange}
            />
          </label>

          {selectedFile ? (
            <p className="text-sm text-foreground">
              <span className="font-medium text-muted-foreground">Selected file: </span>
              <span className="break-all font-medium">{selectedFile.name}</span>
            </p>
          ) : (
            <p className="text-sm text-muted-foreground">No file selected</p>
          )}
        </div>

        <DialogFooter className="gap-2 border-t border-border px-6 py-4 sm:justify-end">
          <Button
            type="button"
            variant="outline"
            className="btn-coral-outline"
            disabled={isSubmitting}
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            className="btn-coral"
            disabled={isSubmitting || !selectedFile}
            onClick={() => void handleSubmit()}
          >
            {isSubmitting ? 'Submitting…' : 'Submit'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default ProductGroupUploadDialog;
