import { FileSpreadsheet, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

type ReportExportButtonProps = {
  onClick: () => void | Promise<void>;
  loading?: boolean;
  disabled?: boolean;
  title?: string;
  className?: string;
  size?: 'default' | 'sm';
};

export function ReportExportButton({
  onClick,
  loading = false,
  disabled = false,
  title = 'Export to Excel (CSV)',
  className,
  size = 'default',
}: ReportExportButtonProps) {
  const isSm = size === 'sm';
  return (
    <Button
      type="button"
      variant="outline"
      size="icon"
      className={cn(isSm ? 'h-6 w-6 sm:h-7 sm:w-7' : 'h-9 w-9', 'shrink-0', className)}
      onClick={() => void onClick()}
      disabled={disabled || loading}
      title={title}
    >
      {loading ? (
        <Loader2 className={cn(isSm ? 'h-3 w-3' : 'h-4 w-4', 'animate-spin text-emerald-700')} />
      ) : (
        <FileSpreadsheet className={cn(isSm ? 'h-3.5 w-3.5' : 'h-4 w-4', 'text-emerald-700')} />
      )}
    </Button>
  );
}
