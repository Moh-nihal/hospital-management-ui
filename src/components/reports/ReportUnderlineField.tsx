import { type ComponentProps } from 'react';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

export function ReportUnderlineField({
  label,
  className,
  inputClassName,
  labelClassName,
  labelTitle,
  ...inputProps
}: {
  label: string;
  className?: string;
  inputClassName?: string;
  labelClassName?: string;
  /** e.g. full label for truncated “Phone Num…” */
  labelTitle?: string;
} & ComponentProps<typeof Input>) {
  return (
    <div
      className={cn(
        'grid grid-cols-[minmax(140px,32%)_1fr] items-center gap-3 py-3',
        className,
      )}
    >
      <span
        className={cn('min-w-0 text-sm font-medium text-foreground', labelClassName)}
        title={labelTitle}
      >
        {label}
      </span>
      <Input
        {...inputProps}
        className={cn(
          'h-9 border-0 border-b border-border rounded-none bg-transparent px-0 py-1 shadow-none',
          'placeholder:text-muted-foreground/80 focus-visible:ring-0 focus-visible:ring-offset-0',
          inputClassName,
        )}
      />
    </div>
  );
}
