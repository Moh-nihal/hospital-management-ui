import { ReactNode, useCallback, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Sidebar, {
  SIDEBAR_WIDTH_COLLAPSED,
  SIDEBAR_WIDTH_EXPANDED,
} from '@/components/sidebar/Sidebar';
import { openSidebarExternalLink } from '@/lib/sidebarExternalLinks';
import { logout as authLogout } from '@/lib/auth';

const SIDEBAR_COLLAPSED_STORAGE_KEY = 'hms-sidebar-collapsed';

function readSidebarCollapsedFromStorage(): boolean {
  try {
    return localStorage.getItem(SIDEBAR_COLLAPSED_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

interface MainLayoutProps {
  children: ReactNode;
  activeNavItem?: string;
  /** When false, hides the centered search in the top bar (e.g. Patient 360). */
  showTopSearch?: boolean;
  /** Optional root class for TopBar (e.g. Patient 360 gradient strip). */
  topBarClassName?: string;
}

const MainLayout = ({
  children,
  activeNavItem = 'inbox',
  showTopSearch = true,
  topBarClassName,
}: MainLayoutProps) => {
  const navigate = useNavigate();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(readSidebarCollapsedFromStorage);

  const persistSidebarCollapsed = useCallback((collapsed: boolean) => {
    setSidebarCollapsed(collapsed);
    try {
      localStorage.setItem(SIDEBAR_COLLAPSED_STORAGE_KEY, collapsed ? 'true' : 'false');
    } catch {
      /* ignore quota / private mode */
    }
  }, []);

  const sidebarWidth = sidebarCollapsed ? SIDEBAR_WIDTH_COLLAPSED : SIDEBAR_WIDTH_EXPANDED;

  const handleNavItemClick = async (itemId: string) => {
    if (itemId.startsWith('settings-') && itemId !== 'settings') {
      const slug = itemId.replace(/^settings-/, '');
      navigate(`/settings/${slug}`);
      return;
    }
    if (itemId === 'reports-inventory-reports') {
      navigate('/reports/inventory');
      return;
    }
    if (openSidebarExternalLink(itemId)) {
      return;
    }
    switch (itemId) {
      case 'hms':
        navigate('/appointments');
        break;
      case 'inbox':
        navigate('/inbox');
        break;
      case 'appointments':
        navigate('/appointments');
        break;
      case 'today-appointments':
        navigate('/todays-appointments');
        break;
      case 'patients':
        navigate('/patients');
        break;
      case 'networks':
        navigate('/networks');
        break;
      case 'camp':
        navigate('/camp');
        break;
      case 'pharmacy': {
        const url = `${window.location.origin}/app/pharmacy`;
        window.open(url, '_blank', 'noopener,noreferrer');
        break;
      }
      case 'doctor-registration':
        navigate('/doctor-registration');
        break;
      case 'doctor-availability':
        navigate('/doctor-availability');
        break;
      case 'crm':
        navigate('/crm');
        break;
      case 'whatsapp':
        navigate('/whatsapp');
        break;
      case 'payment':
        navigate('/payments');
        break;
      case 'laborder':
        navigate('/lab-order');
        break;
      case 'reports-sales-reports':
        navigate('/reports/sales');
        break;
      case 'reports-payment-reports':
        navigate('/reports/payments');
        break;
      case 'reports-sales-return-report':
        navigate('/reports/sales-return');
        break;
      case 'reports-purchase-return-report':
        navigate('/reports/purchase-return');
        break;
      case 'reports-purchase-report':
        navigate('/reports/purchase');
        break;
      case 'reports-opening-stock-entry':
        navigate('/reports/opening-stock-entry');
        break;
      case 'logout':
        await authLogout();
        navigate('/auth', { replace: true });
        break;
      default:
        break;
    }
  };

  return (
    <div className="h-screen bg-background flex overflow-hidden">
      <Sidebar
        activeItem={activeNavItem}
        onItemClick={handleNavItemClick}
        collapsed={sidebarCollapsed}
        onCollapsedChange={persistSidebarCollapsed}
      />
      <div
        className="flex-1 flex flex-col h-screen overflow-hidden transition-[margin] duration-200 ease-out"
        style={{ marginLeft: sidebarWidth }}
      >
        <main className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-background">{children}</main>
      </div>
    </div>
  );
};

export default MainLayout;
