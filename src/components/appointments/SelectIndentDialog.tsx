import { useEffect, useState } from 'react';
import { Dialog, DialogContent, DialogFooter, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { ScrollArea } from '@/components/ui/scroll-area';
import { cn } from '@/lib/utils';
import { formatPatientListName } from '@/lib/patientDisplay';
import type { Appointment } from '@/types/appointment';
import type { ServiceIndent } from '@/types/indent';
import { Label } from '@/components/ui/label';

const headerGradient = 'bg-gradient-to-br from-[hsl(var(--gradient-header-start))] to-[hsl(var(--gradient-header-end))]';

type SelectIndentDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  appointment: Appointment | null;
  indents: ServiceIndent[];
  onConfirm: (indent: ServiceIndent) => void;
};

function priorityPill(priority: string | undefined) {
  const p = (priority || '').trim();
  if (!p) return '—';
  const low = p.toLowerCase();
  return (
    <span
      className={cn(
        'inline-flex rounded-md px-2 py-0.5 text-xs font-medium',
        low === 'emergency' && 'bg-destructive/12 text-destructive',
        low === 'normal' && 'bg-muted text-muted-foreground',
        !['emergency', 'normal'].includes(low) && 'bg-primary/10 text-primary',
      )}
    >
      {p}
    </span>
  );
}

const SelectIndentDialog = ({
  open,
  onOpenChange,
  appointment,
  indents,
  onConfirm,
}: SelectIndentDialogProps) => {
  const [value, setValue] = useState<string>('');

  useEffect(() => {
    if (open && indents.length > 0) {
      setValue(indents[0].rowID);
    } else {
      setValue('');
    }
  }, [open, indents]);

  const patientLine =
    appointment != null
      ? formatPatientListName({
          title: appointment.patient.title,
          name: appointment.patient.name,
        })
      : '—';
  const gdid = appointment?.patient.gdid?.trim() && appointment.patient.gdid !== '-'
    ? appointment.patient.gdid
    : '';
  const apptNo = appointment?.appointment.number?.trim() || '—';
  const doctor = appointment?.scheduledTo?.trim() || '—';
  const selected = indents.find((i) => i.rowID === value);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[min(90vh,720px)] max-w-[min(100vw-1rem,640px)] gap-0 overflow-hidden p-0 sm:max-w-[640px]">
        <DialogTitle className="sr-only">Multiple indents — select one to continue</DialogTitle>

        <div className={cn(headerGradient, 'px-5 pb-1 pt-5 text-primary-foreground')}>
          <div className="mb-3 grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-8">
            <div>
              <p className="text-xs font-medium text-primary-foreground/80">Patient</p>
              <p className="text-base font-semibold leading-snug">{patientLine}</p>
              <p className="mt-0.5 text-xs text-primary-foreground/80">
                {gdid ? `GDID: ${gdid}` : ''}
                {gdid && apptNo !== '—' ? ' • ' : ''}
                {apptNo !== '—' ? apptNo : gdid ? '' : '—'}
              </p>
            </div>
            <div className="text-left sm:text-right">
              <p className="text-xs font-medium text-primary-foreground/80">Doctor</p>
              <p className="text-base font-semibold leading-snug">{doctor}</p>
            </div>
          </div>

          <div className="mb-2 rounded-md bg-white/10 px-3 py-2.5 text-sm text-primary-foreground/95">
            Multiple indents found for this patient. Please select one to continue.
          </div>
        </div>

        <div className="bg-card text-card-foreground">
          <div className="border-b border-border px-1 py-3 sm:px-4">
            <ScrollArea className="h-[min(50vh,320px)] pr-2">
              <RadioGroup value={value} onValueChange={setValue} className="grid gap-2">
                {indents.map((row) => (
                  <div key={row.rowID} className="[&:has([data-state=checked])]:bg-primary/5">
                    <Label
                      htmlFor={`indent-${row.rowID}`}
                      className="flex cursor-pointer items-start gap-3 rounded-md border border-border p-3 transition-colors hover:bg-muted/50"
                    >
                      <RadioGroupItem id={`indent-${row.rowID}`} value={row.rowID} className="mt-0.5" />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-foreground">
                          <span>Indent #{row.IndentID}</span>
                          <span className="text-muted-foreground">·</span>
                          <span className="font-medium">{row.IndentType || '—'}</span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                          <span>{row.IndentDate || '—'}</span>
                          <span className="text-border">|</span>
                          <span>{row.Department || '—'}</span>
                          <span className="text-border">|</span>
                          {priorityPill(row.Priority)}
                        </div>
                        {row.IPNumber ? (
                          <p className="mt-1 text-xs text-muted-foreground">IP: {row.IPNumber}</p>
                        ) : null}
                      </div>
                    </Label>
                  </div>
                ))}
              </RadioGroup>
            </ScrollArea>
          </div>
        </div>

        <DialogFooter className="border-t border-border bg-muted/30 px-4 py-3 sm:px-5">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            type="button"
            onClick={() => {
              if (selected) onConfirm(selected);
            }}
            disabled={!selected}
            className="min-w-[120px] bg-primary text-primary-foreground hover:bg-primary/90"
          >
            Continue
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default SelectIndentDialog;
