import { useRef, useState } from 'react';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

interface TruncatedTooltipProps {
  text: string | number | null | undefined;
  children?: React.ReactNode;
  className?: string;
  side?: 'top' | 'right' | 'bottom' | 'left';
  align?: 'start' | 'center' | 'end';
}

export function TruncatedTooltip({
  text,
  children,
  className,
  side = 'top',
  align = 'start',
}: TruncatedTooltipProps) {
  const ref = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);

  if (text == null || text === '') return null;
  const str = String(text);

  const handleOpenChange = (nextOpen: boolean) => {
    if (nextOpen) {
      if (ref.current && ref.current.scrollWidth > ref.current.clientWidth + 1) {
        setOpen(true);
      } else {
        setOpen(false);
      }
    } else {
      setOpen(false);
    }
  };

  return (
    <Tooltip open={open} onOpenChange={handleOpenChange} delayDuration={150}>
      <TooltipTrigger asChild>
        <span
          ref={ref}
          className={cn('block max-w-full truncate cursor-default', className)}
        >
          {children ?? str}
        </span>
      </TooltipTrigger>
      <TooltipContent
        side={side}
        align={align}
        className="max-w-xs break-words text-xs font-normal shadow-md"
      >
        {str}
      </TooltipContent>
    </Tooltip>
  );
}

export default TruncatedTooltip;
