import { useParams, Navigate } from 'react-router-dom';
import MainLayout from '@/components/layout/MainLayout';

const SECTION_TITLES: Record<string, string> = {
  'product-groups': 'Product Groups',
  'stock-adjustment': 'Stock Adjustment',
  'user-onboarding': 'User Onboarding',
};

const VALID_SECTIONS = new Set(Object.keys(SECTION_TITLES));

const SettingsPage = () => {
  const { section } = useParams<{ section: string }>();
  if (!section || !VALID_SECTIONS.has(section)) {
    return <Navigate to="/settings/product-groups" replace />;
  }

  const title = SECTION_TITLES[section];
  const activeNavItem = `settings-${section}`;

  return (
    <MainLayout activeNavItem={activeNavItem} showTopSearch={false}>
      <div className="flex flex-1 flex-col bg-muted/20 p-6">
        <div className="mx-auto w-full max-w-3xl rounded-xl border border-border bg-card p-8 shadow-sm">
          <h1 className="text-xl font-semibold tracking-tight text-foreground">{title}</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            This section is ready for your workflow. Connect forms and lists here when the backend is available.
          </p>
        </div>
      </div>
    </MainLayout>
  );
};

export default SettingsPage;
