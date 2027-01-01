import { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

interface SidebarIconProps {
  icon: LucideIcon;
  label: string;
  isActive?: boolean;
  onClick?: () => void;
}

const SidebarIcon = ({ icon: Icon, label, isActive = false, onClick }: SidebarIconProps) => {
  return (
    <button
      onClick={onClick}
      className={cn(
        'flex flex-col items-center justify-center w-full py-3 px-2 rounded-xl transition-all duration-200 gap-1',
        isActive
          ? 'bg-coral-light text-coral'
          : 'text-sidebar-icon hover:bg-muted'
      )}
    >
      <Icon className="w-5 h-5" strokeWidth={1.5} />
      <span className="text-[10px] font-medium leading-tight text-center">{label}</span>
    </button>
  );
};

export default SidebarIcon;
