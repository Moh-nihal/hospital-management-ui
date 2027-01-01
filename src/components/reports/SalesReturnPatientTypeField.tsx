import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { SALES_RETURN_PATIENT_TYPE_OPTIONS } from '@/lib/salesReturnReportWorkflow';

const ANY_VALUE = '__sales_return_patient_type_any__';

type SalesReturnPatientTypeFieldProps = {
  value: string;
  onChange: (next: string) => void;
};

export function SalesReturnPatientTypeField({ value, onChange }: SalesReturnPatientTypeFieldProps) {
  const trimmed = value.trim();
  const selectValue = trimmed === '' ? ANY_VALUE : trimmed;

  return (
    <div className={cn('grid grid-cols-[minmax(140px,32%)_1fr] items-center gap-3 py-3')}>
      <span className="text-sm font-medium text-foreground">Patient Type</span>
      <Select
        value={selectValue}
        onValueChange={(v) => onChange(v === ANY_VALUE ? '' : v)}
      >
        <SelectTrigger
          className={cn(
            'h-9 w-full rounded-none border-0 border-b border-border bg-transparent px-0 shadow-none',
            'focus:ring-0 focus:ring-offset-0 data-[placeholder]:text-muted-foreground/80',
          )}
        >
          <SelectValue placeholder="All types" />
        </SelectTrigger>
        <SelectContent className="bg-popover">
          <SelectItem value={ANY_VALUE}>All types</SelectItem>
          {SALES_RETURN_PATIENT_TYPE_OPTIONS.map((opt) => (
            <SelectItem key={opt} value={opt}>
              {opt}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
