import { Suspense } from "react";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { HashRouter, Routes, Route } from "react-router-dom";
import { UserMenuAccessProvider } from "@/contexts/UserMenuAccessContext";
import { SocketProvider } from "@/contexts/SocketContext";
import { GlobalSearchProvider } from "@/context/GlobalSearchContext";
import { InboxPatientFilterProvider } from "@/context/InboxPatientFilterContext";
import { PatientsPatientFilterProvider } from "@/context/PatientsPatientFilterContext";
import { AppointmentsAdvancedFilterProvider } from "@/context/AppointmentsAdvancedFilterContext";
import { NetworksAdvancedFilterProvider } from "@/context/NetworksAdvancedFilterContext";
import { PaymentsAdvancedFilterProvider } from "@/context/PaymentsAdvancedFilterContext";
import { LabOrderAdvancedFilterProvider } from "@/context/LabOrderAdvancedFilterContext";
import { SalesReportFilterProvider } from "@/context/SalesReportFilterContext";
import { InventoryReportFilterProvider } from "@/context/InventoryReportFilterContext";
import { OpeningStockEntryFilterProvider } from "@/context/OpeningStockEntryFilterContext";
import { PurchaseReportFilterProvider } from "@/context/PurchaseReportFilterContext";
import { PurchaseReturnReportFilterProvider } from "@/context/PurchaseReturnReportFilterContext";
import { SalesReturnReportFilterProvider } from "@/context/SalesReturnReportFilterContext";
import { PaymentReportFilterProvider } from "@/context/PaymentReportFilterContext";
import { WhatsAppAdvancedFilterProvider } from "@/context/WhatsAppAdvancedFilterContext";
import { MenuAccessBoundary } from "@/components/routing/MenuAccessBoundary";
import { DefaultAppRedirect } from "@/components/routing/DefaultAppRedirect";
import { ProtectedRoute } from "@/components/routing/ProtectedRoute";
import { RouteErrorBoundary } from "@/components/routing/RouteErrorBoundary";
import { lazyWithRetry } from "@/lib/lazyWithRetry";

const Auth = lazyWithRetry(() => import("./pages/Auth"));
const Inbox = lazyWithRetry(() => import("./pages/Inbox"));
const Appointments = lazyWithRetry(() => import("./pages/Appointments"));
const Patients = lazyWithRetry(() => import("./pages/Patients"));
const Networks = lazyWithRetry(() => import("./pages/Networks"));
const CRM = lazyWithRetry(() => import("./pages/CRM"));
const DoctorRegistrationDetails = lazyWithRetry(() => import("./pages/DoctorRegistrationDetails"));
const DoctorRegistrationDashboard = lazyWithRetry(() => import("./pages/DoctorRegistrationDashboard"));
const DoctorAvailabilityDashboard = lazyWithRetry(() => import("./pages/DoctorAvailabilityDashboard"));
const NotFound = lazyWithRetry(() => import("./pages/NotFound"));
const PaymentSummary = lazyWithRetry(() => import("./pages/PaymentSummary"));
const CreateBill = lazyWithRetry(() => import("./pages/CreateBill"));
const ConsolidateBill = lazyWithRetry(() => import("./pages/ConsolidateBill"));
const Payments = lazyWithRetry(() => import("./pages/Payments"));
const LabOrder = lazyWithRetry(() => import("./pages/LabOrder"));
const PatientInsights = lazyWithRetry(() => import("./pages/PatientInsights"));
const SettingsPage = lazyWithRetry(() => import("./pages/SettingsPage"));
const HealthPackagesPage = lazyWithRetry(() => import("./pages/HealthPackagesPage"));
const ProductGroupsPage = lazyWithRetry(() => import("./pages/ProductGroupsPage"));
const ProductCatalogPage = lazyWithRetry(() => import("./pages/ProductCatalogPage"));
const UserRegistrationDetails = lazyWithRetry(() => import("./pages/UserRegistrationDetails"));
const OrganisationRegistrationDetails = lazyWithRetry(() => import("./pages/OrganisationRegistrationDetails"));
const SalesReportPage = lazyWithRetry(() => import("./pages/SalesReportPage"));
const PaymentReportPage = lazyWithRetry(() => import("./pages/PaymentReportPage"));
const InventoryReportPage = lazyWithRetry(() => import("./pages/InventoryReportPage"));
const SalesReturnReportPage = lazyWithRetry(() => import("./pages/SalesReturnReportPage"));
const PurchaseReturnReportPage = lazyWithRetry(() => import("./pages/PurchaseReturnReportPage"));
const PurchaseReportPage = lazyWithRetry(() => import("./pages/PurchaseReportPage"));
const OpeningStockEntryPage = lazyWithRetry(() => import("./pages/OpeningStockEntryPage"));
const StockAdjustmentPage = lazyWithRetry(() => import("./pages/StockAdjustmentPage"));
const StockAdjustmentDetailsPage = lazyWithRetry(() => import("./pages/StockAdjustmentDetailsPage"));
const LabWorklistDetails = lazyWithRetry(() => import("./pages/LabWorklistDetails"));
const Camp = lazyWithRetry(() => import("./pages/Camp"));
const CampRegistration = lazyWithRetry(() => import("./pages/CampRegistration"));
const CampConfiguration = lazyWithRetry(() => import("./pages/CampConfiguration"));
const WhatsApp = lazyWithRetry(() => import("./pages/WhatsApp"));
const MyProfilePage = lazyWithRetry(() => import("./pages/MyProfilePage"));

const queryClient = new QueryClient();

function RouteFallback() {
  return (
    <div className="flex min-h-[40vh] items-center justify-center text-sm text-muted-foreground">
      Loading…
    </div>
  );
}

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      {/* HashRouter: no basename — routes in #/…; public URL /app/hms/; assets under /app/hms/.
          v7_startTransition keeps the current screen visible while the next route chunk loads. */}
      <HashRouter future={{ v7_startTransition: true }}>
        <GlobalSearchProvider>
          <UserMenuAccessProvider>
            <RouteErrorBoundary>
            <Suspense fallback={<RouteFallback />}>
              <Routes>
                <Route path="/auth" element={<Auth />} />
                <Route element={<ProtectedRoute />}>
                  <Route element={<SocketProvider><MenuAccessBoundary /></SocketProvider>}>
                    <Route path="/" element={<DefaultAppRedirect />} />
                    <Route
                      path="/inbox"
                      element={
                        <InboxPatientFilterProvider>
                          <Inbox />
                        </InboxPatientFilterProvider>
                      }
                    />
                    <Route
                      path="/appointments"
                      element={
                        <AppointmentsAdvancedFilterProvider key="appointments">
                          <Appointments />
                        </AppointmentsAdvancedFilterProvider>
                      }
                    />
                    <Route
                      path="/todays-appointments"
                      element={
                        <AppointmentsAdvancedFilterProvider key="todays-appointments">
                          <Appointments forceTab="today" />
                        </AppointmentsAdvancedFilterProvider>
                      }
                    />
                    <Route
                      path="/patients"
                      element={
                        <PatientsPatientFilterProvider>
                          <Patients />
                        </PatientsPatientFilterProvider>
                      }
                    />
                    <Route
                      path="/networks"
                      element={
                        <NetworksAdvancedFilterProvider>
                          <Networks />
                        </NetworksAdvancedFilterProvider>
                      }
                    />
                    <Route path="/networks/doctor-registration" element={<DoctorRegistrationDetails />} />
                    <Route path="/doctor-registration" element={<DoctorRegistrationDashboard />} />
                    <Route path="/doctor-availability" element={<DoctorAvailabilityDashboard />} />
                    <Route path="/camp" element={<Camp />} />
                    <Route path="/camp/:code/register" element={<CampRegistration />} />
                    <Route path="/camp/:code/configure" element={<CampConfiguration />} />
                    <Route
                      path="/payments"
                      element={
                        <PaymentsAdvancedFilterProvider>
                          <Payments />
                        </PaymentsAdvancedFilterProvider>
                      }
                    />
                    <Route
                      path="/lab-order"
                      element={
                        <LabOrderAdvancedFilterProvider>
                          <LabOrder />
                        </LabOrderAdvancedFilterProvider>
                      }
                    />
                    <Route path="/reports/sales" element={<SalesReportFilterProvider><SalesReportPage /></SalesReportFilterProvider>} />
                    <Route path="/reports/payments" element={<PaymentReportFilterProvider><PaymentReportPage /></PaymentReportFilterProvider>} />
                    <Route path="/reports/inventory" element={<InventoryReportFilterProvider><InventoryReportPage /></InventoryReportFilterProvider>} />
                    <Route path="/reports/sales-return" element={<SalesReturnReportFilterProvider><SalesReturnReportPage /></SalesReturnReportFilterProvider>} />
                    <Route path="/reports/purchase-return" element={<PurchaseReturnReportFilterProvider><PurchaseReturnReportPage /></PurchaseReturnReportFilterProvider>} />
                    <Route path="/reports/purchase" element={<PurchaseReportFilterProvider><PurchaseReportPage /></PurchaseReportFilterProvider>} />
                    <Route path="/reports/opening-stock-entry" element={<OpeningStockEntryFilterProvider><OpeningStockEntryPage /></OpeningStockEntryFilterProvider>} />
                    <Route path="/lab-order/:workOrderGdid/result" element={<LabWorklistDetails />} />
                    <Route path="/payments/:appointmentId/create-bill" element={<CreateBill />} />
                    <Route path="/payments/:appointmentId/consolidate-bill" element={<ConsolidateBill />} />
                    <Route path="/payments/:appointmentId" element={<PaymentSummary />} />
                    <Route path="/patients/:id" element={<PatientInsights />} />
                    <Route path="/settings/health-packages" element={<HealthPackagesPage />} />
                    <Route path="/settings/product-groups" element={<ProductGroupsPage />} />
                    <Route path="/settings/product-catalog" element={<ProductCatalogPage />} />
                    <Route path="/settings/user-onboarding" element={<UserRegistrationDetails />} />
                    <Route
                      path="/settings/organisation-onboarding"
                      element={<OrganisationRegistrationDetails />}
                    />
                    <Route path="/settings/stock-adjustment" element={<StockAdjustmentPage />} />
                    <Route path="/settings/stock-adjustment/:processId" element={<StockAdjustmentDetailsPage />} />
                    <Route path="/settings/:section" element={<SettingsPage />} />
                    <Route path="/profile" element={<MyProfilePage />} />
                    {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
                    <Route path="/crm" element={<CRM />} />
                    <Route
                      path="/whatsapp"
                      element={
                        <WhatsAppAdvancedFilterProvider>
                          <WhatsApp />
                        </WhatsAppAdvancedFilterProvider>
                      }
                    />
                    <Route path="*" element={<NotFound />} />
                  </Route>
                </Route>
              </Routes>
            </Suspense>
            </RouteErrorBoundary>
          </UserMenuAccessProvider>
        </GlobalSearchProvider>
      </HashRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
