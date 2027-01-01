import { useEffect, useState } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { X, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export type ReferredByFormData = {
  title: string;
  name: string;
  surname: string;
  department: string;
};

export type EditReferredByDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Pre-filled values (from the row). */
  initialData?: Partial<ReferredByFormData>;
  /** Called with the filled-in form values when the user clicks Update. */
  onUpdate: (data: ReferredByFormData) => Promise<void> | void;
};

const TITLE_OPTIONS = [
  'Dr.',
  'Prof.',
  'Mr.',
  'Mrs.',
  'Ms.',
  'Self',
];

const FIELD_INPUT_CLASS = cn(
  'w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground',
  'placeholder:text-muted-foreground/60',
  'focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary',
  'transition-colors',
);

export function EditReferredByDialog({
  open,
  onOpenChange,
  initialData,
  onUpdate,
}: EditReferredByDialogProps) {
  const [title, setTitle] = useState(initialData?.title ?? '');
  const [name, setName] = useState(initialData?.name ?? '');
  const [surname, setSurname] = useState(initialData?.surname ?? '');
  const [department, setDepartment] = useState(initialData?.department ?? '');
  const [saving, setSaving] = useState(false);

  /* Sync with initialData when the dialog opens */
  useEffect(() => {
    if (open) {
      setTitle(initialData?.title ?? '');
      setName(initialData?.name ?? '');
      setSurname(initialData?.surname ?? '');
      setDepartment(initialData?.department ?? '');
      setSaving(false);
    }
  }, [open, initialData?.title, initialData?.name, initialData?.surname, initialData?.department]);

  const handleUpdate = async () => {
    setSaving(true);
    try {
      await onUpdate({ title, name, surname, department });
      onOpenChange(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        {/* Backdrop */}
        <DialogPrimitive.Overlay
          className={cn(
            'fixed inset-0 z-[100] bg-black/50 backdrop-blur-[2px]',
            'data-[state=open]:animate-in data-[state=closed]:animate-out',
            'data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0',
          )}
        />

        {/* Panel */}
        <DialogPrimitive.Content
          onOpenAutoFocus={(e) => e.preventDefault()}
          className={cn(
            'fixed left-1/2 top-1/2 z-[101] -translate-x-1/2 -translate-y-1/2',
            'w-[calc(100vw-2rem)] max-w-[540px]',
            'rounded-2xl border border-border/60 bg-card shadow-[0_24px_80px_-12px_rgba(0,0,0,0.45)]',
            'overflow-hidden',
            'data-[state=open]:animate-in data-[state=closed]:animate-out',
            'data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0',
            'data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95',
            'duration-200',
          )}
        >
          {/* Header */}
          <div className="flex items-center justify-between border-b border-border/60 px-6 py-4">
            <DialogPrimitive.Title className="text-base font-semibold text-foreground">
              Edit Referred By Details
            </DialogPrimitive.Title>
            <DialogPrimitive.Close
              type="button"
              aria-label="Close"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
            >
              <X className="h-4 w-4" strokeWidth={2} />
            </DialogPrimitive.Close>
          </div>

          {/* Body */}
          <div className="flex flex-col gap-5 px-6 py-6">
            {/* Referred By Title */}
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="referral-title"
                className="text-sm font-medium text-foreground"
              >
                Referred By Title
              </label>
              <select
                id="referral-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className={cn(
                  FIELD_INPUT_CLASS,
                  'appearance-none cursor-pointer pr-8',
                  // custom caret via bg image
                  "bg-[url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12'%3E%3Cpath fill='%236b7280' d='M6 8L1 3h10z'/%3E%3C/svg%3E\")] bg-no-repeat bg-[right_0.75rem_center]",
                )}
              >
                <option value="">Select</option>
                {TITLE_OPTIONS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            {/* Referred By Name */}
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="referral-name"
                className="text-sm font-medium text-foreground"
              >
                Referred By Name
              </label>
              <input
                id="referral-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Enter name"
                className={FIELD_INPUT_CLASS}
              />
            </div>

            {/* Referred By Surname */}
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="referral-surname"
                className="text-sm font-medium text-foreground"
              >
                Referred By Surname
              </label>
              <input
                id="referral-surname"
                type="text"
                value={surname}
                onChange={(e) => setSurname(e.target.value)}
                placeholder="Enter surname"
                className={FIELD_INPUT_CLASS}
              />
            </div>

            {/* Department */}
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="referral-department"
                className="text-sm font-medium text-foreground"
              >
                Department
              </label>
              <input
                id="referral-department"
                type="text"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                placeholder="Enter department"
                className={FIELD_INPUT_CLASS}
              />
            </div>
          </div>

          {/* Footer */}
          <div className="flex items-center justify-end gap-3 border-t border-border/60 bg-muted/20 px-6 py-4">
            <DialogPrimitive.Close asChild>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="min-w-[80px]"
                disabled={saving}
              >
                Cancel
              </Button>
            </DialogPrimitive.Close>
            <Button
              type="button"
              size="sm"
              className="min-w-[80px] bg-primary font-semibold hover:bg-primary/90"
              disabled={saving}
              onClick={() => void handleUpdate()}
            >
              {saving ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                  Saving…
                </>
              ) : (
                'Update'
              )}
            </Button>
          </div>

          <DialogPrimitive.Description className="sr-only">
            Edit the referral details for this lab order including title, name, surname, and department.
          </DialogPrimitive.Description>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
