import { X } from "lucide-react";
import { Dialog, DialogContent } from "@/components/ui/dialog";

type LinkedInDisabledDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export function LinkedInDisabledDialog({ open, onOpenChange }: LinkedInDisabledDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-w-[520px] gap-0 overflow-hidden border-slate-300 p-0 sm:rounded-md [&>button]:hidden"
        aria-describedby={undefined}
      >
        <div>
          <div className="flex items-center gap-2 border-b border-slate-200 bg-[#f0f0f0] px-3 py-2 text-xs text-slate-600">
            <span className="truncate font-medium">Authorize | LinkedIn - Google Chrome</span>
          </div>
          <div className="min-h-[280px] bg-[#eef3f8] px-6 py-10">
            <div className="mb-10 flex justify-center">
              <span className="text-2xl font-bold tracking-tight text-[#0a66c2]">Linked</span>
              <span className="text-2xl font-bold tracking-tight text-[#0a66c2]">in</span>
            </div>
            <div className="mx-auto max-w-md">
              <div className="flex h-14 items-center gap-4 rounded-sm bg-[#c41e3a] px-5 text-white shadow-sm">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 border-white">
                  <X className="h-5 w-5 stroke-[3]" aria-hidden />
                </span>
                <p className="text-lg font-semibold leading-tight">The application is disabled</p>
              </div>
            </div>
          </div>
        </div>
        <button type="button" onClick={() => onOpenChange(false)} className="sr-only">
          Close
        </button>
      </DialogContent>
    </Dialog>
  );
}
