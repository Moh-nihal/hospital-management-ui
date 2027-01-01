import { useEffect } from 'react';
import { Search } from 'lucide-react';
import { useLocation } from 'react-router-dom';
import { useGlobalSearch } from '@/context/GlobalSearchContext';
import { useAppointmentsAdvancedFilterOptional } from '@/context/AppointmentsAdvancedFilterContext';
import { useInboxPatientFilterOptional } from '@/context/InboxPatientFilterContext';
import { usePatientsPatientFilterOptional } from '@/context/PatientsPatientFilterContext';
import { usePaymentsAdvancedFilterOptional } from '@/context/PaymentsAdvancedFilterContext';
import { useNetworksAdvancedFilterOptional } from '@/context/NetworksAdvancedFilterContext';
import AppointmentsAdvancedFilterDialog from '@/components/appointments/AppointmentsAdvancedFilterDialog';
import InboxPatientNameFilterDialog from '@/components/inbox/InboxPatientNameFilterDialog';
import NetworksAdvancedFilterDialog from '@/components/networks/NetworksAdvancedFilterDialog';
import PatientsAdvancedFilterDialog from '@/components/patients/PatientsAdvancedFilterDialog';
import PaymentsAdvancedFilterDialog from '@/components/payment/PaymentsAdvancedFilterDialog';
import { countAppointmentsAdvancedFiltersApplied } from '@/lib/appointmentsListWorkflow';
import { countNetworksAdvancedFiltersApplied } from '@/lib/networksListWorkflow';
import { countPaymentsAdvancedFiltersApplied } from '@/lib/paymentsListWorkflow';
import { countPatientAdvancedFiltersApplied } from '@/lib/inboxWorkflow';
import { useLabOrderAdvancedFilterOptional } from '@/context/LabOrderAdvancedFilterContext';
import LabOrderAdvancedFilterDialog from '@/components/laborder/LabOrderAdvancedFilterDialog';
import { useSalesReportFilterOptional } from '@/context/SalesReportFilterContext';
import SalesReportFilterDialog from '@/components/reports/SalesReportFilterDialog';
import PharmacySalesDetailsFilterDialog from '@/components/reports/PharmacySalesDetailsFilterDialog';
import PharmacyTaxCollectionFilterDialog from '@/components/reports/PharmacyTaxCollectionFilterDialog';
import WorkOrderSummaryFilterDialog from '@/components/reports/WorkOrderSummaryFilterDialog';
import WorkOrderDetailsFilterDialog from '@/components/reports/WorkOrderDetailsFilterDialog';
import ConsolidatedBillSummaryFilterDialog from '@/components/reports/ConsolidatedBillSummaryFilterDialog';
import { useInventoryReportFilterOptional } from '@/context/InventoryReportFilterContext';
import InventoryFilterDialog from '@/components/reports/InventoryFilterDialog';
import { useOpeningStockEntryFilterOptional } from '@/context/OpeningStockEntryFilterContext';
import OpeningStockEntryFilterDialog from '@/components/reports/OpeningStockEntryFilterDialog';
import { usePurchaseReportFilterOptional } from '@/context/PurchaseReportFilterContext';
import PurchaseSummaryFilterDialog from '@/components/reports/PurchaseSummaryFilterDialog';
import PurchaseDetailFilterDialog from '@/components/reports/PurchaseDetailFilterDialog';
import { usePurchaseReturnReportFilterOptional } from '@/context/PurchaseReturnReportFilterContext';
import PurchaseReturnSummaryFilterDialog from '@/components/reports/PurchaseReturnSummaryFilterDialog';
import PurchaseReturnDetailFilterDialog from '@/components/reports/PurchaseReturnDetailFilterDialog';
import { useSalesReturnReportFilterOptional } from '@/context/SalesReturnReportFilterContext';
import SalesReturnSummaryFilterDialog from '@/components/reports/SalesReturnSummaryFilterDialog';
import SalesReturnDetailFilterDialog from '@/components/reports/SalesReturnDetailFilterDialog';
import { usePaymentReportFilterOptional } from '@/context/PaymentReportFilterContext';
import PaymentRequestFilterDialog from '@/components/reports/PaymentRequestFilterDialog';
import PaymentCollectionFilterDialog from '@/components/reports/PaymentCollectionFilterDialog';
import { useWhatsAppAdvancedFilterOptional } from '@/context/WhatsAppAdvancedFilterContext';
import WhatsAppAdvancedFilterDialog from '@/components/whatsapp/WhatsAppAdvancedFilterDialog';
import { cn } from '@/lib/utils';

/** Small solid downward triangle (filled caret), matching classic search-bar filter affordance. */
function SearchBarCaretDown({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 10 6"
      width="10"
      height="6"
      aria-hidden
    >
      <path d="M0 0h10L5 6z" fill="currentColor" />
    </svg>
  );
}

const SearchBar = () => {
  const { query, setQuery } = useGlobalSearch();
  const location = useLocation();
  const appointmentsFilter = useAppointmentsAdvancedFilterOptional();
  const inboxFilter = useInboxPatientFilterOptional();
  const patientsFilter = usePatientsPatientFilterOptional();
  const paymentsFilter = usePaymentsAdvancedFilterOptional();
  const networksFilter = useNetworksAdvancedFilterOptional();
  const labOrderFilter = useLabOrderAdvancedFilterOptional();
  const salesReportFilter = useSalesReportFilterOptional();
  const inventoryReportFilter = useInventoryReportFilterOptional();
  const openingStockEntryFilter = useOpeningStockEntryFilterOptional();
  const purchaseReportFilter = usePurchaseReportFilterOptional();
  const purchaseReturnReportFilter = usePurchaseReturnReportFilterOptional();
  const salesReturnReportFilter = useSalesReturnReportFilterOptional();
  const paymentReportFilter = usePaymentReportFilterOptional();
  const whatsappFilter = useWhatsAppAdvancedFilterOptional();

  // Clear search when navigating to a different page
  useEffect(() => {
    setQuery('');
  }, [location.pathname, setQuery]);
  const showAppointmentsFilter = location.pathname === '/appointments' && appointmentsFilter != null;
  const showInboxPatientFilter = location.pathname === '/inbox' && inboxFilter != null;
  const showPatientsPatientFilter = location.pathname === '/patients' && patientsFilter != null;
  const showPaymentsFilter = location.pathname === '/payments' && paymentsFilter != null;
  const showNetworksFilter = location.pathname === '/networks' && networksFilter != null;
  const showLabOrderFilter = location.pathname === '/lab-order' && labOrderFilter != null;
  const showSalesReportFilter = location.pathname === '/reports/sales' && salesReportFilter != null;
  const showInventoryReportFilter = location.pathname === '/reports/inventory' && inventoryReportFilter != null;
  const showOpeningStockEntryFilter = location.pathname === '/reports/opening-stock-entry' && openingStockEntryFilter != null;
  const showPurchaseReportFilter = location.pathname === '/reports/purchase' && purchaseReportFilter != null;
  const showPurchaseReturnReportFilter = location.pathname === '/reports/purchase-return' && purchaseReturnReportFilter != null;
  const showSalesReturnReportFilter = location.pathname === '/reports/sales-return' && salesReturnReportFilter != null;
  const showPaymentReportFilter = location.pathname === '/reports/payments' && paymentReportFilter != null;
  const showWhatsAppFilter = location.pathname === '/whatsapp' && whatsappFilter != null && whatsappFilter.activeTab === 'log';
  const showPagePatientFilter =
    showAppointmentsFilter ||
    showInboxPatientFilter ||
    showPatientsPatientFilter ||
    showPaymentsFilter ||
    showNetworksFilter ||
    showLabOrderFilter ||
    showSalesReportFilter ||
    showInventoryReportFilter ||
    showOpeningStockEntryFilter ||
    showPurchaseReportFilter ||
    showPurchaseReturnReportFilter ||
    showSalesReturnReportFilter ||
    showPaymentReportFilter ||
    showWhatsAppFilter;
  const appliedPatientFilters = showAppointmentsFilter
    ? countAppointmentsAdvancedFiltersApplied(appointmentsFilter.advancedFilters)
    : showInboxPatientFilter
      ? countPatientAdvancedFiltersApplied(inboxFilter.advancedPatientFilters)
      : showPatientsPatientFilter
        ? countPatientAdvancedFiltersApplied(patientsFilter.advancedPatientFilters)
        : showPaymentsFilter
          ? countPaymentsAdvancedFiltersApplied(paymentsFilter.advancedFilters)
          : showNetworksFilter
            ? countNetworksAdvancedFiltersApplied(networksFilter.advancedFilters)
            : showLabOrderFilter
              ? (labOrderFilter.advancedFilters.orderStatus.trim() !== '' ? 1 : 0) +
              (labOrderFilter.advancedFilters.orderDateFrom.trim() !== '' && labOrderFilter.advancedFilters.orderDateTo.trim() !== '' ? 1 : 0)
              : showSalesReportFilter
                ? salesReportFilter.activeAppliedFilterCount
                : showInventoryReportFilter
                  ? inventoryReportFilter.appliedFilterCount
                  : showOpeningStockEntryFilter
                    ? openingStockEntryFilter.appliedFilterCount
                    : showPurchaseReportFilter
                      ? purchaseReportFilter.appliedFilterCount
                      : showPurchaseReturnReportFilter
                        ? purchaseReturnReportFilter.appliedFilterCount
                        : showSalesReturnReportFilter
                          ? salesReturnReportFilter.appliedFilterCount
                          : showPaymentReportFilter
                            ? paymentReportFilter.appliedFilterCount
                            : showWhatsAppFilter
                          ? whatsappFilter.appliedFilterCount
                          : 0;

  return (
    <div className="relative w-full max-w-md">
      <div className="relative flex items-center bg-white rounded-full h-9 pl-3 pr-1 border border-border/50 shadow-sm transition-shadow focus-within:shadow-md focus-within:ring-1 focus-within:ring-primary/20">
        <Search className="w-4 h-4 text-muted-foreground mr-2 shrink-0" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search here"
          autoComplete="off"
          className={cn(
            'flex-1 bg-transparent border-none outline-none text-sm placeholder:text-muted-foreground/70 min-w-0',
            showPagePatientFilter && 'pr-1',
          )}
        />
        {showNetworksFilter ? (
          <NetworksAdvancedFilterDialog
            defaultFilters={networksFilter.advancedFilters}
            onApply={networksFilter.setAdvancedFilters}
            trigger={
              <button
                type="button"
                className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded text-foreground hover:bg-muted/70 active:bg-muted"
                aria-label="Advanced search"
              >
                <SearchBarCaretDown className="text-foreground/90" />
                {appliedPatientFilters > 0 ? (
                  <span
                    className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-primary ring-2 ring-white"
                    aria-hidden
                  />
                ) : null}
              </button>
            }
          />
        ) : showPaymentsFilter ? (
          <PaymentsAdvancedFilterDialog
            defaultFilters={paymentsFilter.advancedFilters}
            onApply={paymentsFilter.setAdvancedFilters}
            trigger={
              <button
                type="button"
                className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded text-foreground hover:bg-muted/70 active:bg-muted"
                aria-label="Advanced search"
              >
                <SearchBarCaretDown className="text-foreground/90" />
                {appliedPatientFilters > 0 ? (
                  <span
                    className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-primary ring-2 ring-white"
                    aria-hidden
                  />
                ) : null}
              </button>
            }
          />
        ) : showAppointmentsFilter ? (
          <AppointmentsAdvancedFilterDialog
            defaultFilters={appointmentsFilter.advancedFilters}
            onApply={appointmentsFilter.setAdvancedFilters}
            hideDateFilter={appointmentsFilter.activeTab === 'today'}
            activeTab={appointmentsFilter.activeTab}
            trigger={
              <button
                type="button"
                className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded text-foreground hover:bg-muted/70 active:bg-muted"
                aria-label="Advanced search"
              >
                <SearchBarCaretDown className="text-foreground/90" />
                {appliedPatientFilters > 0 ? (
                  <span
                    className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-primary ring-2 ring-white"
                    aria-hidden
                  />
                ) : null}
              </button>
            }
          />
        ) : showInboxPatientFilter ? (
          <InboxPatientNameFilterDialog
            defaultFilters={inboxFilter.advancedPatientFilters}
            onApply={inboxFilter.setAdvancedPatientFilters}
            trigger={
              <button
                type="button"
                className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded text-foreground hover:bg-muted/70 active:bg-muted"
                aria-label="Advanced search"
              >
                <SearchBarCaretDown className="text-foreground/90" />
                {appliedPatientFilters > 0 ? (
                  <span
                    className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-primary ring-2 ring-white"
                    aria-hidden
                  />
                ) : null}
              </button>
            }
          />
        ) : showPatientsPatientFilter ? (
          <PatientsAdvancedFilterDialog
            defaultFilters={patientsFilter.advancedPatientFilters}
            onApply={(filters) => {
              patientsFilter.setAdvancedPatientFilters(filters);
            }}
            trigger={
              <button
                type="button"
                className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded text-foreground hover:bg-muted/70 active:bg-muted"
                aria-label="Advanced search"
              >
                <SearchBarCaretDown className="text-foreground/90" />
                {appliedPatientFilters > 0 ? (
                  <span
                    className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-primary ring-2 ring-white"
                    aria-hidden
                  />
                ) : null}
              </button>
            }
          />
        ) : showLabOrderFilter ? (
          <LabOrderAdvancedFilterDialog
            defaultFilters={labOrderFilter.advancedFilters}
            onApply={labOrderFilter.setAdvancedFilters}
            trigger={
              <button
                type="button"
                className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded text-foreground hover:bg-muted/70 active:bg-muted"
                aria-label="Advanced search"
              >
                <SearchBarCaretDown className="text-foreground/90" />
                {appliedPatientFilters > 0 ? (
                  <span
                    className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-primary ring-2 ring-white"
                    aria-hidden
                  />
                ) : null}
              </button>
            }
          />
        ) : showSalesReportFilter ? (
          salesReportFilter.activeTab === 'Pharmacy Sales Summary' ? (
            <SalesReportFilterDialog
              defaultFilters={salesReportFilter.pharmacySalesAdvancedFilters}
              onApply={(f) => {
                salesReportFilter.setPharmacySalesAdvancedFilters(f);
                salesReportFilter.setCurrentPage(1);
              }}
              trigger={
                <button type="button" className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded text-foreground hover:bg-muted/70 active:bg-muted" aria-label="Filter">
                  <SearchBarCaretDown className="text-foreground/90" />
                  {appliedPatientFilters > 0 ? <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-primary ring-2 ring-white" aria-hidden /> : null}
                </button>
              }
            />
          ) : salesReportFilter.activeTab === 'Pharmacy Sales Details' ? (
            <PharmacySalesDetailsFilterDialog
              defaultFilters={salesReportFilter.pharmacySalesDetailsAdvancedFilters}
              onApply={(f) => {
                salesReportFilter.setPharmacySalesDetailsAdvancedFilters(f);
                salesReportFilter.setCurrentPage(1);
              }}
              trigger={
                <button type="button" className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded text-foreground hover:bg-muted/70 active:bg-muted" aria-label="Filter">
                  <SearchBarCaretDown className="text-foreground/90" />
                  {appliedPatientFilters > 0 ? <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-primary ring-2 ring-white" aria-hidden /> : null}
                </button>
              }
            />
          ) : salesReportFilter.activeTab === 'Pharmacy Tax Collection' ? (
            <PharmacyTaxCollectionFilterDialog
              defaultFilters={salesReportFilter.pharmacyTaxCollectionAdvancedFilters}
              onApply={(f) => {
                salesReportFilter.setPharmacyTaxCollectionAdvancedFilters(f);
                salesReportFilter.setCurrentPage(1);
              }}
              trigger={
                <button type="button" className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded text-foreground hover:bg-muted/70 active:bg-muted" aria-label="Filter">
                  <SearchBarCaretDown className="text-foreground/90" />
                  {appliedPatientFilters > 0 ? <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-primary ring-2 ring-white" aria-hidden /> : null}
                </button>
              }
            />
          ) : salesReportFilter.activeTab === 'Work Order Summary' ? (
            <WorkOrderSummaryFilterDialog
              defaultFilters={salesReportFilter.woSummaryAdvancedFilters}
              onApply={(f) => {
                salesReportFilter.setWoSummaryAdvancedFilters(f);
                salesReportFilter.setCurrentPage(1);
              }}
              trigger={
                <button type="button" className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded text-foreground hover:bg-muted/70 active:bg-muted" aria-label="Filter">
                  <SearchBarCaretDown className="text-foreground/90" />
                  {appliedPatientFilters > 0 ? <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-primary ring-2 ring-white" aria-hidden /> : null}
                </button>
              }
            />
          ) : salesReportFilter.activeTab === 'Work Order Details' ? (
            <WorkOrderDetailsFilterDialog
              defaultFilters={salesReportFilter.woDetailsAdvancedFilters}
              onApply={(f) => {
                salesReportFilter.setWoDetailsAdvancedFilters(f);
                salesReportFilter.setCurrentPage(1);
              }}
              trigger={
                <button type="button" className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded text-foreground hover:bg-muted/70 active:bg-muted" aria-label="Filter">
                  <SearchBarCaretDown className="text-foreground/90" />
                  {appliedPatientFilters > 0 ? <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-primary ring-2 ring-white" aria-hidden /> : null}
                </button>
              }
            />
          ) : (
            <ConsolidatedBillSummaryFilterDialog
              defaultFilters={salesReportFilter.cbSummaryAdvancedFilters}
              onApply={(f) => {
                salesReportFilter.setCbSummaryAdvancedFilters(f);
                salesReportFilter.setCurrentPage(1);
              }}
              trigger={
                <button type="button" className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded text-foreground hover:bg-muted/70 active:bg-muted" aria-label="Filter">
                  <SearchBarCaretDown className="text-foreground/90" />
                  {appliedPatientFilters > 0 ? <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-primary ring-2 ring-white" aria-hidden /> : null}
                </button>
              }
            />
          )
        ) : showInventoryReportFilter ? (
          <InventoryFilterDialog
            defaultFilters={inventoryReportFilter.advancedFilters}
            onApply={(f) => {
              inventoryReportFilter.setAdvancedFilters(f);
              inventoryReportFilter.setCurrentPage(1);
            }}
            trigger={
              <button type="button" className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded text-foreground hover:bg-muted/70 active:bg-muted" aria-label="Filter">
                <SearchBarCaretDown className="text-foreground/90" />
                {appliedPatientFilters > 0 ? <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-primary ring-2 ring-white" aria-hidden /> : null}
              </button>
            }
          />
        ) : showOpeningStockEntryFilter ? (
          <OpeningStockEntryFilterDialog
            defaultFilters={openingStockEntryFilter.advancedFilters}
            onApply={(f) => {
              openingStockEntryFilter.setAdvancedFilters(f);
              openingStockEntryFilter.setCurrentPage(1);
            }}
            trigger={
              <button type="button" className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded text-foreground hover:bg-muted/70 active:bg-muted" aria-label="Filter">
                <SearchBarCaretDown className="text-foreground/90" />
                {appliedPatientFilters > 0 ? <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-primary ring-2 ring-white" aria-hidden /> : null}
              </button>
            }
          />
        ) : showPurchaseReportFilter ? (
          purchaseReportFilter.activeTab === 'Purchase Summary Report' ? (
            <PurchaseSummaryFilterDialog
              defaultFilters={purchaseReportFilter.summaryFilters}
              onApply={(f) => {
                purchaseReportFilter.setSummaryFilters(f);
                purchaseReportFilter.setCurrentPage(1);
              }}
              trigger={
                <button type="button" className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded text-foreground hover:bg-muted/70 active:bg-muted" aria-label="Filter">
                  <SearchBarCaretDown className="text-foreground/90" />
                  {appliedPatientFilters > 0 ? <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-primary ring-2 ring-white" aria-hidden /> : null}
                </button>
              }
            />
          ) : (
            <PurchaseDetailFilterDialog
              defaultFilters={purchaseReportFilter.detailFilters}
              onApply={(f) => {
                purchaseReportFilter.setDetailFilters(f);
                purchaseReportFilter.setCurrentPage(1);
              }}
              trigger={
                <button type="button" className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded text-foreground hover:bg-muted/70 active:bg-muted" aria-label="Filter">
                  <SearchBarCaretDown className="text-foreground/90" />
                  {appliedPatientFilters > 0 ? <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-primary ring-2 ring-white" aria-hidden /> : null}
                </button>
              }
            />
          )
        ) : showPurchaseReturnReportFilter ? (
          purchaseReturnReportFilter.activeTab === 'Purchase Return Summary' ? (
            <PurchaseReturnSummaryFilterDialog
              defaultFilters={purchaseReturnReportFilter.summaryFilters}
              onApply={(f) => {
                purchaseReturnReportFilter.setSummaryFilters(f);
                purchaseReturnReportFilter.setCurrentPage(1);
              }}
              trigger={
                <button type="button" className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded text-foreground hover:bg-muted/70 active:bg-muted" aria-label="Filter">
                  <SearchBarCaretDown className="text-foreground/90" />
                  {appliedPatientFilters > 0 ? <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-primary ring-2 ring-white" aria-hidden /> : null}
                </button>
              }
            />
          ) : (
            <PurchaseReturnDetailFilterDialog
              defaultFilters={purchaseReturnReportFilter.detailFilters}
              onApply={(f) => {
                purchaseReturnReportFilter.setDetailFilters(f);
                purchaseReturnReportFilter.setCurrentPage(1);
              }}
              trigger={
                <button type="button" className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded text-foreground hover:bg-muted/70 active:bg-muted" aria-label="Filter">
                  <SearchBarCaretDown className="text-foreground/90" />
                  {appliedPatientFilters > 0 ? <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-primary ring-2 ring-white" aria-hidden /> : null}
                </button>
              }
            />
          )
        ) : showSalesReturnReportFilter ? (
          salesReturnReportFilter.activeTab === 'Sales Return Summary' ? (
            <SalesReturnSummaryFilterDialog
              defaultFilters={salesReturnReportFilter.summaryFilters}
              onApply={(f) => {
                salesReturnReportFilter.setSummaryFilters(f);
                salesReturnReportFilter.setCurrentPage(1);
              }}
              trigger={
                <button type="button" className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded text-foreground hover:bg-muted/70 active:bg-muted" aria-label="Filter">
                  <SearchBarCaretDown className="text-foreground/90" />
                  {appliedPatientFilters > 0 ? <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-primary ring-2 ring-white" aria-hidden /> : null}
                </button>
              }
            />
          ) : (
            <SalesReturnDetailFilterDialog
              defaultFilters={salesReturnReportFilter.detailFilters}
              onApply={(f) => {
                salesReturnReportFilter.setDetailFilters(f);
                salesReturnReportFilter.setCurrentPage(1);
              }}
              trigger={
                <button type="button" className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded text-foreground hover:bg-muted/70 active:bg-muted" aria-label="Filter">
                  <SearchBarCaretDown className="text-foreground/90" />
                  {appliedPatientFilters > 0 ? <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-primary ring-2 ring-white" aria-hidden /> : null}
                </button>
              }
            />
          )
        ) : showPaymentReportFilter ? (
          paymentReportFilter.activeTab === 'Payment Request' ? (
            <PaymentRequestFilterDialog
              defaultFilters={paymentReportFilter.requestFilters}
              onApply={(f) => {
                paymentReportFilter.setRequestFilters(f);
                paymentReportFilter.setCurrentPage(1);
              }}
              trigger={
                <button type="button" className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded text-foreground hover:bg-muted/70 active:bg-muted" aria-label="Filter">
                  <SearchBarCaretDown className="text-foreground/90" />
                  {appliedPatientFilters > 0 ? <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-primary ring-2 ring-white" aria-hidden /> : null}
                </button>
              }
            />
          ) : (
            <PaymentCollectionFilterDialog
              defaultFilters={paymentReportFilter.collectionFilters}
              onApply={(f) => {
                paymentReportFilter.setCollectionFilters(f);
                paymentReportFilter.setCurrentPage(1);
              }}
              trigger={
                <button type="button" className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded text-foreground hover:bg-muted/70 active:bg-muted" aria-label="Filter">
                  <SearchBarCaretDown className="text-foreground/90" />
                  {appliedPatientFilters > 0 ? <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-primary ring-2 ring-white" aria-hidden /> : null}
                </button>
              }
            />
          )
        ) : showWhatsAppFilter ? (
          <WhatsAppAdvancedFilterDialog
            defaultFilters={whatsappFilter.advancedFilters}
            onApply={whatsappFilter.setAdvancedFilters}
            trigger={
              <button
                type="button"
                className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded text-foreground hover:bg-muted/70 active:bg-muted"
                aria-label="Advanced search"
              >
                <SearchBarCaretDown className="text-foreground/90" />
                {appliedPatientFilters > 0 ? (
                  <span
                    className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-primary ring-2 ring-white"
                    aria-hidden
                  />
                ) : null}
              </button>
            }
          />
        ) : null}
      </div>
    </div>
  );
};

export default SearchBar;
