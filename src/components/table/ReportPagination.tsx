import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export interface ReportPaginationProps {
  currentPage: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  showFirstLast?: boolean;
  size?: 'default' | 'sm';
}

export function ReportPagination({
  currentPage,
  totalPages,
  onPageChange,
  showFirstLast = true,
  size = 'default',
}: ReportPaginationProps) {
  const isSm = size === 'sm';
  const btnClass = isSm ? 'h-6 w-6 sm:h-7 sm:w-7' : 'h-9 w-9';
  const iconClass = isSm ? 'h-3.5 w-3.5' : 'h-4 w-4';

  return (
    <div className="flex items-center gap-0.5">
      {showFirstLast && (
        <Button
          type="button"
          variant="outline"
          size="icon"
          className={btnClass}
          onClick={() => onPageChange(1)}
          disabled={currentPage <= 1}
          aria-label="First page"
        >
          <ChevronsLeft className={iconClass} />
        </Button>
      )}
      <Button
        type="button"
        variant="outline"
        size="icon"
        className={btnClass}
        onClick={() => onPageChange(currentPage - 1)}
        disabled={currentPage <= 1}
        aria-label="Previous page"
      >
        <ChevronLeft className={iconClass} />
      </Button>

      {/* Clickable page numbers removed per user request */}

      <span
        className={cn(
          'mx-1 min-w-[58px] text-center tabular-nums text-foreground',
          isSm ? 'text-xs' : 'min-w-[72px] text-sm',
        )}
      >
        Page {currentPage} / {totalPages}
      </span>

      <Button
        type="button"
        variant="outline"
        size="icon"
        className={btnClass}
        onClick={() => onPageChange(currentPage + 1)}
        disabled={currentPage >= totalPages}
        aria-label="Next page"
      >
        <ChevronRight className={iconClass} />
      </Button>
      {showFirstLast && (
        <Button
          type="button"
          variant="outline"
          size="icon"
          className={btnClass}
          onClick={() => onPageChange(totalPages)}
          disabled={currentPage >= totalPages}
          aria-label="Last page"
        >
          <ChevronsRight className={iconClass} />
        </Button>
      )}
    </div>
  );
}
