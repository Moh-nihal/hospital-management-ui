import SearchBar from './SearchBar';
import { UserProfileMenu } from '@/components/header/UserProfileMenu';
import { cn } from '@/lib/utils';

interface TopBarProps {
  /** Match main sidebar width so the centered search stays visually balanced */
  sidebarOffset?: number;
  showSearch?: boolean;
  /** When set (e.g. `gradient-header border-b border-white/10`), replaces default top bar chrome */
  className?: string;
}

const TopBar = ({ sidebarOffset = 248, showSearch = true, className }: TopBarProps) => {
  return (
    <div
      className={cn(
        'h-12 shrink-0 flex items-center gap-2 px-4 sm:px-6',
        className ?? 'border-b border-border bg-card/80 backdrop-blur-sm',
      )}
    >
      <div className="shrink-0" style={{ width: Math.max(0, sidebarOffset - 24) }} aria-hidden />

      {showSearch ? (
        <div className="flex min-w-0 flex-1 items-center justify-center">
          <SearchBar />
        </div>
      ) : (
        <div className="min-w-0 flex-1" aria-hidden />
      )}

      <div className="shrink-0 flex items-center">
        <UserProfileMenu />
      </div>
    </div>
  );
};

export default TopBar;
