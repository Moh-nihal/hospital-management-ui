import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Users,
  Calendar,
  Pill,
  Network,
  MessageSquare,
  CreditCard,
  FlaskConical,
  LayoutDashboard,
  ChevronLeft,
  ChevronRight,
  Settings,
  BarChart2,
  BarChart3,
  ClipboardList,
  UserPlus,
  UserRound,
  UsersRound,
  LogOut,
  MessageCircle,
  CalendarCheck,
  CalendarClock,
  Stethoscope,
} from 'lucide-react';
import { HmsPortalLogoMark } from '@/components/brand/HmsPortalLogoMark';
import { cn } from '@/lib/utils';
import { useUserMenuAccess } from '@/contexts/UserMenuAccessContext';
import {
  canShowDoctorLiveAppMenus,
  canShowOrganisationOnboardingMenu,
  hasReportsWildcard,
  hasSettingsWildcard,
  navIdAllowed,
} from '@/lib/menuAccess';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import type { LucideIcon } from 'lucide-react';

const SIDEBAR_EXPANDED = 248;
const SIDEBAR_COLLAPSED = 72;

export const SIDEBAR_WIDTH_EXPANDED = SIDEBAR_EXPANDED;
export const SIDEBAR_WIDTH_COLLAPSED = SIDEBAR_COLLAPSED;

interface NavItem {
  id: string;
  icon: LucideIcon;
  label: string;
  /** When set, clicking opens a flyout instead of navigating immediately. */
  subItems?: NavItem[];
  /** Heading text at the top of the flyout panel (e.g. Settings, Reports). */
  flyoutTitle?: string;
}

interface NavSection {
  label: string;
  items: NavItem[];
}

const settingsSubmenuItems: NavItem[] = [
  { id: 'settings-health-packages', icon: BarChart3, label: 'Health Packages' },
  { id: 'settings-product-groups', icon: BarChart3, label: 'Product Groups' },
  { id: 'settings-product-catalog', icon: BarChart3, label: 'Product Catalog' },
  { id: 'settings-stock-adjustment', icon: ClipboardList, label: 'Stock Adjustment' },
  { id: 'settings-user-onboarding', icon: UserPlus, label: 'User Onboarding' },
  { id: 'settings-organisation-onboarding', icon: UsersRound, label: 'Organisation Onboarding' },
];

const reportsSubmenuItems: NavItem[] = [
  { id: 'reports-inventory-reports', icon: BarChart3, label: 'Inventory Reports' },
  { id: 'reports-opening-stock-entry', icon: BarChart3, label: 'Opening Stock Entry' },
  { id: 'reports-purchase-report', icon: BarChart3, label: 'Purchase Report' },
  { id: 'reports-purchase-return-report', icon: BarChart3, label: 'Purchase Return Report' },
  { id: 'reports-sales-reports', icon: BarChart3, label: 'Sales Report' },
  { id: 'reports-sales-return-report', icon: BarChart3, label: 'Sales Return Report' },
  { id: 'reports-payment-reports', icon: BarChart3, label: 'Payment Report' },
];

const sections: NavSection[] = [
  {
    label: 'Overview',
    items: [
      { id: 'hms', icon: LayoutDashboard, label: 'Dashboard' },
      { id: 'inbox', icon: MessageSquare, label: 'Inbox' },
    ],
  },
  {
    label: 'Patient care',
    items: [
      { id: 'patients', icon: Users, label: 'Patients' },
      { id: 'today-appointments', icon: CalendarClock, label: "Today's Appointments" },
      { id: 'appointments', icon: Calendar, label: 'Appointments' },
      { id: 'laborder', icon: FlaskConical, label: 'Lab Order' },
    ],
  },
  {
    label: 'Pharmacy',
    items: [{ id: 'pharmacy', icon: Pill, label: 'Pharmacy' }],
  },
  {
    label: 'Network',
    items: [
      { id: 'networks', icon: Network, label: 'Networks' },
      // { id: 'doctor-registration', icon: Stethoscope, label: 'Doctor Registration' },
      { id: 'doctor-availability', icon: CalendarCheck, label: 'Doctor Availability' },
      { id: 'crm', icon: UserRound, label: 'CRM' },
      { id: 'whatsapp', icon: MessageCircle, label: 'WhatsApp' },
      { id: 'camp', icon: UsersRound, label: 'Camp' },
    ],
  },
  {
    label: 'Billing',
    items: [{ id: 'payment', icon: CreditCard, label: 'Payment' }],
  },
  {
    label: 'Reporting',
    items: [
      {
        id: 'reports',
        icon: BarChart2,
        label: 'Reports',
        flyoutTitle: 'Reports',
        subItems: reportsSubmenuItems,
      },
    ],
  },
  {
    label: 'System',
    items: [
      {
        id: 'settings',
        icon: Settings,
        label: 'Settings',
        flyoutTitle: 'Settings',
        subItems: settingsSubmenuItems,
      },
    ],
  },
];

interface SidebarProps {
  activeItem?: string;
  onItemClick?: (item: string) => void;
  collapsed: boolean;
  onCollapsedChange: (collapsed: boolean) => void;
}

function NavButton({
  item,
  isActive,
  collapsed,
  onClick,
}: {
  item: NavItem;
  isActive: boolean;
  collapsed: boolean;
  onClick: () => void;
}) {
  const Icon = item.icon;
  const button = (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors',
        collapsed && 'justify-center px-0',
        isActive
          ? 'bg-[hsl(var(--sidebar-item-active))] text-white shadow-sm'
          : 'text-sidebar-icon hover:bg-[hsl(var(--sidebar-item-hover))] hover:text-white',
      )}
    >
      <Icon className="h-[18px] w-[18px] shrink-0 opacity-90" strokeWidth={1.75} />
      {!collapsed && <span className="truncate">{item.label}</span>}
    </button>
  );

  if (collapsed) {
    return (
      <Tooltip delayDuration={0}>
        <TooltipTrigger asChild>{button}</TooltipTrigger>
        <TooltipContent side="right" className="font-medium">
          {item.label}
        </TooltipContent>
      </Tooltip>
    );
  }

  return button;
}

const FLYOUT_ESTIMATED_WIDTH = 260;
const FLYOUT_ESTIMATED_HEIGHT = 320;

function computeFlyoutCoords(
  anchorRect: DOMRect,
  panelW: number,
  panelH: number,
): { top: number; left: number } {
  const gap = 8;
  const margin = 12;
  const vw = window.innerWidth;
  const vh = window.innerHeight;

  let left = anchorRect.right + gap;
  if (left + panelW > vw - margin) {
    const leftAlt = anchorRect.left - gap - panelW;
    left = leftAlt >= margin ? leftAlt : Math.max(margin, vw - margin - panelW);
  }

  let top = anchorRect.top;
  if (top + panelH > vh - margin) {
    top = Math.max(margin, vh - margin - panelH);
  }
  if (top < margin) {
    top = margin;
  }

  return { top, left };
}

function NavSubmenuFlyout({
  open,
  anchorRef,
  activeItem,
  subItems,
  title,
  onSelect,
  onClose,
}: {
  open: boolean;
  anchorRef: React.RefObject<HTMLElement | null>;
  activeItem?: string;
  subItems: NavItem[];
  title: string;
  onSelect: (id: string) => void;
  onClose: () => void;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<{ top: number; left: number } | null>(null);

  const updatePosition = useCallback(() => {
    const el = anchorRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 12;

    const panel = panelRef.current;
    const panelW = panel?.offsetWidth ?? Math.min(FLYOUT_ESTIMATED_WIDTH, vw - 96);
    const panelH =
      panel?.offsetHeight ?? Math.min(FLYOUT_ESTIMATED_HEIGHT, vh - 2 * margin);

    const next = computeFlyoutCoords(r, panelW, panelH);
    setCoords((prev) =>
      prev && prev.top === next.top && prev.left === next.left ? prev : next,
    );
  }, [anchorRef]);

  useLayoutEffect(() => {
    if (!open) {
      setCoords(null);
      return;
    }
    updatePosition();
  }, [open, subItems.length, updatePosition]);

  /** Re-measure with real panel dimensions once mounted (estimates are used for the first layout pass). */
  useLayoutEffect(() => {
    if (!open || coords === null || !panelRef.current) return;
    updatePosition();
  }, [open, coords, updatePosition]);

  useEffect(() => {
    if (!open) return;
    const onScroll = () => updatePosition();
    const onResize = () => updatePosition();
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onResize);
    };
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;
    const panel = panelRef.current;
    if (!panel || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => updatePosition());
    ro.observe(panel);
    return () => ro.disconnect();
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (panelRef.current?.contains(t)) return;
      if (anchorRef.current?.contains(t)) return;
      onClose();
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [open, onClose, anchorRef]);

  if (!open || coords === null) return null;

  return (
    <div
      ref={panelRef}
      role="menu"
      className={cn(
        'fixed z-[60] w-[min(260px,calc(100vw-96px))] rounded-xl border border-border bg-card py-2 shadow-lg',
        'animate-in fade-in-0 duration-150',
      )}
      style={{
        top: coords.top,
        left: coords.left,
        maxHeight: 'min(420px, calc(100vh - 24px))',
      }}
    >
      <p className="px-3 pb-1.5 pt-0.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
        {title}
      </p>
      <div className="max-h-[min(380px,calc(100vh-80px))] overflow-y-auto px-1">
        {subItems.map((sub) => {
          const SubIcon = sub.icon;
          const subActive = activeItem === sub.id;
          return (
            <button
              key={sub.id}
              type="button"
              role="menuitem"
              onClick={() => onSelect(sub.id)}
              className={cn(
                'flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-medium transition-colors',
                subActive
                  ? 'bg-coral/15 text-coral'
                  : 'text-foreground hover:bg-muted',
              )}
            >
              <SubIcon className="h-[18px] w-[18px] shrink-0 opacity-90" strokeWidth={1.75} />
              <span className="truncate">{sub.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function SubmenuNavRow({
  item,
  activeItem,
  collapsed,
  onItemClick,
}: {
  item: NavItem;
  activeItem?: string;
  collapsed: boolean;
  onItemClick?: (id: string) => void;
}) {
  const [flyoutOpen, setFlyoutOpen] = useState(false);
  const anchorRef = useRef<HTMLButtonElement>(null);
  const subItems = item.subItems ?? [];
  const childActive = subItems.some((s) => s.id === activeItem);
  const parentActive = childActive || activeItem === item.id;

  const Icon = item.icon;

  const toggleFlyout = () => {
    setFlyoutOpen((o) => !o);
  };

  const handleParentClick = () => {
    toggleFlyout();
  };

  const handleSelectChild = (id: string) => {
    onItemClick?.(id);
    setFlyoutOpen(false);
  };

  const button = (
    <button
      ref={anchorRef}
      type="button"
      onClick={handleParentClick}
      className={cn(
        'flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors',
        collapsed && 'justify-center px-0',
        parentActive
          ? 'bg-[hsl(var(--sidebar-item-active))] text-white shadow-sm'
          : 'text-sidebar-icon hover:bg-[hsl(var(--sidebar-item-hover))] hover:text-white',
      )}
    >
      <Icon className="h-[18px] w-[18px] shrink-0 opacity-90" strokeWidth={1.75} />
      {!collapsed && (
        <>
          <span className="min-w-0 flex-1 truncate text-left">{item.label}</span>
          <ChevronRight className="h-4 w-4 shrink-0 opacity-80" />
        </>
      )}
    </button>
  );

  return (
    <div className="relative">
      {collapsed ? (
        <Tooltip delayDuration={0}>
          <TooltipTrigger asChild>{button}</TooltipTrigger>
          <TooltipContent side="right" className="font-medium">
            {item.label}
          </TooltipContent>
        </Tooltip>
      ) : (
        button
      )}
      <NavSubmenuFlyout
        open={flyoutOpen}
        anchorRef={anchorRef}
        activeItem={activeItem}
        subItems={subItems}
        title={item.flyoutTitle ?? item.label}
        onSelect={handleSelectChild}
        onClose={() => setFlyoutOpen(false)}
      />
    </div>
  );
}

function SidebarNavEntry({
  item,
  activeItem,
  collapsed,
  onItemClick,
}: {
  item: NavItem;
  activeItem?: string;
  collapsed: boolean;
  onItemClick?: (item: string) => void;
}) {
  if (item.subItems?.length) {
    return (
      <SubmenuNavRow
        item={item}
        activeItem={activeItem}
        collapsed={collapsed}
        onItemClick={onItemClick}
      />
    );
  }
  return (
    <NavButton
      item={item}
      isActive={activeItem === item.id}
      collapsed={collapsed}
      onClick={() => onItemClick?.(item.id)}
    />
  );
}

const Sidebar = ({ activeItem = 'inbox', onItemClick, collapsed, onCollapsedChange }: SidebarProps) => {
  const width = collapsed ? SIDEBAR_COLLAPSED : SIDEBAR_EXPANDED;
  const { menuTokens, role } = useUserMenuAccess();

  const visibleSections = useMemo(() => {
    if (!menuTokens) {
      return sections
        .map((section) => ({
          ...section,
          items: section.items.filter((item) => {
            if (item.id === 'doctor-registration' || item.id === 'doctor-availability') {
              return canShowDoctorLiveAppMenus(role);
            }
            return true;
          }),
        }))
        .filter((section) => section.items.length > 0);
    }
    const settingsWildcard = hasSettingsWildcard(menuTokens);
    const reportsWildcard = hasReportsWildcard(menuTokens);
    return sections
      .map((section) => ({
        ...section,
        items: section.items.flatMap((item) => {
          if (item.id === 'settings' && item.subItems?.length) {
            const subs = item.subItems.filter((sub) => {
              if (sub.id === 'settings-organisation-onboarding') {
                return canShowOrganisationOnboardingMenu(role, menuTokens);
              }
              return settingsWildcard || navIdAllowed(sub.id, menuTokens);
            });
            if (subs.length === 0) return [];
            return [{ ...item, subItems: subs }];
          }
          if (item.id === 'reports' && item.subItems?.length) {
            const subs = reportsWildcard
              ? item.subItems
              : item.subItems.filter((sub) => navIdAllowed(sub.id, menuTokens));
            if (subs.length === 0) return [];
            return [{ ...item, subItems: subs }];
          }
          if (item.id === 'doctor-registration' || item.id === 'doctor-availability') {
            return canShowDoctorLiveAppMenus(role) ? [item] : [];
          }
          if (navIdAllowed(item.id, menuTokens)) return [item];
          return [];
        }),
      }))
      .filter((section) => section.items.length > 0);
  }, [menuTokens, role]);

  return (
    <TooltipProvider delayDuration={300}>
      <aside
        className="flex flex-col h-screen fixed left-0 top-0 z-50 border-r border-sidebar-border bg-sidebar text-sidebar-foreground shadow-sm transition-[width] duration-200 ease-out"
        style={{ width }}
      >
        {/* Brand + collapse */}
        <div
          className={cn(
            'flex items-center gap-2.5 border-b border-sidebar-border px-3 py-3',
            collapsed && 'flex-col gap-1.5 px-2 py-2.5',
          )}
        >
          <HmsPortalLogoMark
            className={cn('shrink-0 object-contain', collapsed ? 'h-6 w-6' : 'h-7 w-7')}
          />
          {!collapsed && (
            <div className="min-w-0 flex-1 leading-tight">
              <p className="truncate text-[13px] font-semibold tracking-tight text-white">HMS Portal</p>
              <p className="truncate text-[10px] text-sidebar-icon">Clinical workspace</p>
            </div>
          )}
          <button
            type="button"
            onClick={() => onCollapsedChange(!collapsed)}
            className={cn(
              'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-sidebar-icon transition-colors hover:bg-[hsl(var(--sidebar-item-hover))] hover:text-white',
              collapsed && 'order-first',
            )}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        </div>

        <nav className="sidebar-scroll flex-1 overflow-x-hidden px-2 py-3 space-y-5">
          {visibleSections.map((section) => (
            <div key={section.label}>
              {!collapsed && (
                <p className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-wider text-sidebar-icon/80">
                  {section.label}
                </p>
              )}
              <div className="space-y-0.5">
                {section.items.map((item) => (
                  <SidebarNavEntry
                    key={item.id}
                    item={item}
                    activeItem={activeItem}
                    collapsed={collapsed}
                    onItemClick={onItemClick}
                  />
                ))}
              </div>
            </div>
          ))}
        </nav>

        <div className="border-t border-sidebar-border px-2 py-3 shrink-0">
          <NavButton
            item={{ id: 'logout', icon: LogOut, label: 'Log out' }}
            isActive={false}
            collapsed={collapsed}
            onClick={() => onItemClick?.('logout')}
          />
        </div>
      </aside>
    </TooltipProvider>
  );
};

export default Sidebar;
