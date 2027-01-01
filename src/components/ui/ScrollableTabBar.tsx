import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Menu, Check } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

export interface ScrollableTabBarProps<T extends string> {
  tabs: readonly T[] | T[];
  activeTab: T;
  onTabChange: (tab: T) => void;
  className?: string;
  ariaLabel?: string;
}

export function ScrollableTabBar<T extends string>({
  tabs,
  activeTab,
  onTabChange,
  className,
  ariaLabel = 'Report type',
}: ScrollableTabBarProps<T>) {
  const containerRef = useRef<HTMLDivElement>(null);
  const activeTabRef = useRef<HTMLButtonElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const checkScroll = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    const { scrollLeft, scrollWidth, clientWidth } = el;
    setCanScrollLeft(scrollLeft > 2);
    setCanScrollRight(scrollLeft < scrollWidth - clientWidth - 2);
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    checkScroll();

    el.addEventListener('scroll', checkScroll, { passive: true });
    const ro = new ResizeObserver(checkScroll);
    ro.observe(el);

    return () => {
      el.removeEventListener('scroll', checkScroll);
      ro.disconnect();
    };
  }, [checkScroll, tabs]);

  // Smoothly scroll active tab into view when changed
  useEffect(() => {
    if (activeTabRef.current) {
      activeTabRef.current.scrollIntoView({
        behavior: 'smooth',
        inline: 'nearest',
        block: 'nearest',
      });
    }
  }, [activeTab]);

  const scroll = (direction: 'left' | 'right') => {
    const el = containerRef.current;
    if (!el) return;
    const distance = Math.max(el.clientWidth * 0.45, 180);
    el.scrollBy({
      left: direction === 'left' ? -distance : distance,
      behavior: 'smooth',
    });
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    const el = containerRef.current;
    if (!el) return;
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && el.scrollWidth > el.clientWidth) {
      el.scrollLeft += e.deltaY;
    }
  };

  return (
    <div
      className={cn(
        'flex h-11 shrink-0 items-center border-b border-slate-200/90 bg-[#f0f4f9] px-2.5 gap-1',
        className,
      )}
    >
      {/* Scroll Left Button */}
      <button
        type="button"
        onClick={() => scroll('left')}
        disabled={!canScrollLeft}
        aria-label="Scroll tabs left"
        className={cn(
          'flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-500 transition-colors',
          canScrollLeft
            ? 'hover:bg-slate-200/70 hover:text-slate-800 cursor-pointer active:scale-95'
            : 'opacity-30 cursor-not-allowed pointer-events-none',
        )}
      >
        <ChevronLeft className="h-4 w-4" />
      </button>

      {/* Tabs Viewport (Scrollable with hidden native scrollbar) */}
      <div
        ref={containerRef}
        onWheel={handleWheel}
        role="tablist"
        aria-label={ariaLabel}
        className="flex h-full flex-1 items-center gap-1 sm:gap-2 overflow-x-auto [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
      >
        {tabs.map((label) => {
          const isActive = activeTab === label;
          return (
            <button
              key={label}
              ref={isActive ? activeTabRef : null}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => onTabChange(label)}
              className={cn(
                'relative flex h-full items-center shrink-0 whitespace-nowrap px-3 text-sm font-medium transition-all cursor-pointer select-none',
                isActive
                  ? 'text-[#1e3a8a] font-semibold after:absolute after:bottom-0 after:left-2 after:right-2 after:h-[2.5px] after:bg-[#1e3a8a] after:rounded-t-sm'
                  : 'text-slate-600 hover:text-slate-900',
              )}
            >
              {label}
            </button>
          );
        })}
      </div>

      {/* Scroll Right Button */}
      <button
        type="button"
        onClick={() => scroll('right')}
        disabled={!canScrollRight}
        aria-label="Scroll tabs right"
        className={cn(
          'flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-500 transition-colors',
          canScrollRight
            ? 'hover:bg-slate-200/70 hover:text-slate-800 cursor-pointer active:scale-95'
            : 'opacity-30 cursor-not-allowed pointer-events-none',
        )}
      >
        <ChevronRight className="h-4 w-4" />
      </button>

      {/* Dropdown Menu Button for Quick Tab Selection */}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label="All report tabs"
            title="View all tabs"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white shadow-xs text-slate-600 transition-all hover:bg-slate-50 hover:border-slate-300 hover:text-slate-900 focus:outline-none focus:ring-2 focus:ring-primary/20 cursor-pointer ml-1"
          >
            <Menu className="h-4 w-4" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56 p-1">
          {tabs.map((label) => {
            const isSelected = activeTab === label;
            return (
              <DropdownMenuItem
                key={label}
                onClick={() => onTabChange(label)}
                className={cn(
                  'flex items-center justify-between gap-2 px-2.5 py-2 text-sm cursor-pointer rounded-md transition-colors',
                  isSelected
                    ? 'bg-primary/10 font-semibold text-[#1e3a8a]'
                    : 'text-slate-700 hover:bg-slate-100',
                )}
              >
                <span className="truncate">{label}</span>
                {isSelected && <Check className="h-4 w-4 shrink-0 text-[#1e3a8a]" />}
              </DropdownMenuItem>
            );
          })}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

export default ScrollableTabBar;
