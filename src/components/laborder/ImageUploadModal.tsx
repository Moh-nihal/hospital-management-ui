import React, { useState, useRef } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogClose } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Upload, Loader2, Image as ImageIcon, Trash2 } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { ensurePatient360MultipartWorkflowBearerToken } from '@/lib/patient360VisitMultipartWorkflow';
import { WORKFLOW_TRIGGER_URL } from '@/config';

interface ImageUploadModalProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  workOrderGdid: string;
  worderid?: string;
  groupId?: string;
  organisationId?: string;
  onUploadComplete?: (attachments?: any[]) => void;
}

const HISTOPATHOLOGY_UPLOAD_WORKFLOW_ID = 'wf-histopatholgyfile';

export const ImageUploadModal: React.FC<ImageUploadModalProps> = ({ isOpen, onOpenChange, workOrderGdid, worderid, groupId, organisationId, onUploadComplete }) => {
  const { toast } = useToast();
  const [selectedImages, setSelectedImages] = useState<File[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      const filesArray = Array.from(e.target.files);
      setSelectedImages((prev) => [...prev, ...filesArray]);
    }
  };

  const removeImage = (index: number) => {
    setSelectedImages((prev) => prev.filter((_, i) => i !== index));
  };

  const handleUpload = async () => {
    if (selectedImages.length === 0) return;

    setIsUploading(true);
    try {
      const tokenResult = await ensurePatient360MultipartWorkflowBearerToken();
      if ('error' in tokenResult) {
        toast({
          title: 'Upload Failed',
          description: `Could not authenticate for upload: ${tokenResult.error}`,
          variant: 'destructive',
        });
        setIsUploading(false);
        return;
      }

      const token = tokenResult.token;
      const url = `${WORKFLOW_TRIGGER_URL.replace(/\/+$/, '')}/${HISTOPATHOLOGY_UPLOAD_WORKFLOW_ID}`;
      const guid = typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      
      const totalFileCount = selectedImages.length;
      let finalAttachments: any[] | undefined = undefined;
      
      for (let i = 0; i < totalFileCount; i++) {
        const file = selectedImages[i];
        const currentFileIndex = i + 1;

        const formData = new FormData();
        formData.append("workOrderGdid", workOrderGdid);
        if (worderid) formData.append("worderid", worderid);
        if (groupId) formData.append("group_id", groupId);
        if (organisationId) formData.append("organisation_id", organisationId);
        
        formData.append("guid", guid);
        formData.append("total_file_count", String(totalFileCount));
        formData.append("current_file_index", String(currentFileIndex));
        formData.append("action", "insert");
        
        formData.append("upload_file[]", file, file.name);

        const res = await fetch(url, {
          method: 'POST',
          body: formData,
          credentials: 'include',
          headers: {
            Authorization: `Bearer ${token}`,
          },
        });

        if (!res.ok) {
          const errText = await res.text().catch(() => '');
          throw new Error(`Failed to upload file ${file.name}: ${errText}`);
        }

        if (currentFileIndex === totalFileCount) {
          try {
            const data = await res.json();
            finalAttachments = Array.isArray(data) ? data : undefined;
            if (finalAttachments && finalAttachments.length > 0 && finalAttachments[0].Out && typeof finalAttachments[0].Out === 'string') {
               try {
                  const outParsed = JSON.parse(finalAttachments[0].Out);
                  if (Array.isArray(outParsed)) finalAttachments = outParsed;
               } catch (e) {}
            }
          } catch (e) {
            console.error("Could not parse final upload response", e);
          }
        }
      }

      toast({
        title: 'Success',
        description: 'Images uploaded successfully.',
      });
      setSelectedImages([]);
      onOpenChange(false);
      if (onUploadComplete) {
        onUploadComplete(finalAttachments);
      }
    } catch (err: any) {
      console.error('Error uploading images', err);
      toast({
        title: 'Upload Error',
        description: err.message || 'An error occurred during upload',
        variant: 'destructive',
      });
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle>Upload Histopathology Images</DialogTitle>
        </DialogHeader>

        <div className="py-4 space-y-4 overflow-hidden">
          <div 
            className="border-2 border-dashed border-slate-200 rounded-xl p-8 flex flex-col items-center justify-center cursor-pointer hover:bg-slate-50 transition-colors"
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload className="h-10 w-10 text-primary mb-2 opacity-80" />
            <p className="text-sm font-semibold text-slate-700">Click to select images</p>
            <p className="text-xs text-slate-500 mt-1">Supports JPG, PNG, etc.</p>
            <input
              type="file"
              ref={fileInputRef}
              className="hidden"
              multiple
              accept="image/*"
              onChange={handleFileChange}
            />
          </div>

          {selectedImages.length > 0 && (
            <div className="max-h-[200px] overflow-auto space-y-2 pr-2">
              <p className="text-sm font-semibold text-slate-700 mb-2">Selected Files ({selectedImages.length})</p>
              {selectedImages.map((file, idx) => (
                <div key={idx} className="flex items-center bg-slate-50 p-2 rounded-lg border border-slate-100 gap-2">
                  <ImageIcon className="h-4 w-4 text-slate-400 shrink-0" />
                  <span className="text-xs text-slate-600 truncate" style={{ maxWidth: '370px' }}>{file.name}</span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      removeImage(idx);
                    }}
                    className="ml-auto text-slate-400 hover:text-red-500 transition-colors shrink-0 p-1"
                    disabled={isUploading}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline" disabled={isUploading}>Cancel</Button>
          </DialogClose>
          <Button onClick={handleUpload} disabled={isUploading || selectedImages.length === 0}>
            {isUploading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {isUploading ? 'Uploading...' : 'Upload'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
