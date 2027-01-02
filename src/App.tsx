import { lazy, Suspense, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Route, Routes, Navigate, useLocation } from "react-router-dom";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AppLayout } from "@/components/AppLayout";
import { ThemeProvider } from "@/hooks/useTheme";
import { NotificationsProvider } from "@/hooks/useNotifications";
import { AuthProvider, useAuth } from "@/hooks/useAuth";
import LoginPage from "./pages/LoginPage";
import HomeScreenPage from "./pages/HomeScreenPage";
import { firstAllowedStaffPath, staffCanAccessPath } from "./lib/permissions";
import { isMobileShellPath, isTemnaMobileApp } from "./lib/mobileAppShell";
import { PageModuleSkeleton } from "@/components/erp-loading";
import { useErpQueryBridge, useEnsureDomains } from "@/lib/db/queries";
import { domainsForPath } from "@/lib/db/routeDomains";

const NotFound = lazy(() => import("./pages/NotFound.tsx"));
const DashboardPage = lazy(() => import("./pages/DashboardPage"));
const SalesInvoicesPage = lazy(() => import("./pages/sales/SalesInvoicesPage"));
const CustomersPage = lazy(() => import("./pages/sales/CustomersPage"));
const PromissoryNotesPage = lazy(() => import("./pages/sales/PromissoryNotesPage"));
const QuotesPage = lazy(() => import("./pages/sales/QuotesPage"));
const ReturnsPage = lazy(() => import("./pages/sales/ReturnsPage"));
const InstallmentsPage = lazy(() => import("./pages/sales/InstallmentsPage"));
const ChecksPage = lazy(() => import("./pages/sales/ChecksPage"));
const PurchaseInvoicesPage = lazy(() => import("./pages/purchases/PurchaseInvoicesPage"));
const PurchaseInvoiceKindRedirect = lazy(() =>
  import("./pages/purchases/PurchaseInvoicesPage").then((m) => ({ default: m.PurchaseInvoiceKindRedirect })),
);
const SuppliersPage = lazy(() => import("./pages/purchases/SuppliersPage"));
const ShipmentsPage = lazy(() => import("./pages/purchases/ShipmentsPage"));
const CustomsPage = lazy(() => import("./pages/purchases/CustomsPage"));
const LCsPage = lazy(() => import("./pages/purchases/LCsPage"));
const LandedCostPage = lazy(() => import("./pages/purchases/LandedCostPage"));
const CurrencyPage = lazy(() => import("./pages/purchases/CurrencyPage"));
const InventoryPage = lazy(() => import("./pages/warehouse/InventoryPage"));
const ReceiptsPage = lazy(() => import("./pages/warehouse/ReceiptsPage"));
const GoodsReceiptsPage = lazy(() => import("./pages/warehouse/GoodsReceiptsPage"));
const DispatchPage = lazy(() => import("./pages/warehouse/DispatchPage"));
const TransferPage = lazy(() => import("./pages/warehouse/TransferPage"));
const WarehouseManagementPage = lazy(() => import("./pages/warehouse/WarehouseManagementPage"));
const ItemCardPage = lazy(() => import("./pages/warehouse/ItemCardPage"));
const PendingSalesPage = lazy(() => import("./pages/sales/PendingSalesPage"));
const PosDiscountRequestsPage = lazy(() => import("./pages/sales/PosDiscountRequestsPage"));
const CustomerLedgerPage = lazy(() => import("./pages/sales/CustomerLedgerPage"));
const SupplierLedgerPage = lazy(() => import("./pages/purchases/SupplierLedgerPage"));
const ProductFormPage = lazy(() => import("./pages/warehouse/ProductFormPage"));
const AllProductsPage = lazy(() => import("./pages/products/AllProductsPage"));
const ProductOriginsPage = lazy(() => import("./pages/products/ProductOriginsPage"));
const ProductCategoriesPage = lazy(() => import("./pages/products/ProductCategoriesPage"));
const ProductBrandsPage = lazy(() => import("./pages/products/ProductBrandsPage"));
const SalesGroupsPage = lazy(() => import("./pages/products/SalesGroupsPage"));
const ProductPlacementPage = lazy(() => import("./pages/warehouse/ProductPlacementPage"));
const ActivityBranchesPage = lazy(() => import("./pages/warehouse/ActivityBranchesPage"));
const ProductTreePage = lazy(() => import("./pages/warehouse/ProductTreePage"));
const ProductDetailCardPage = lazy(() => import("./pages/products/ProductDetailCardPage"));
const ProductCardSelectPage = lazy(() => import("./pages/products/ProductCardSelectPage"));
const StocktakePage = lazy(() => import("./pages/warehouse/StocktakePage"));
const TreasuryPage = lazy(() => import("./pages/finance/TreasuryPage"));
const FinanceAccountsPage = lazy(() => import("./pages/finance/AccountsPage"));
const ExpensesPage = lazy(() => import("./pages/finance/ExpensesPage"));
const FinancialReportsPage = lazy(() => import("./pages/finance/FinancialReportsPage"));
const JournalEntriesPage = lazy(() => import("./pages/finance/JournalEntriesPage"));
const AccountsTreeMapPage = lazy(() => import("./pages/finance/AccountsTreeMapPage"));
const EmployeesPage = lazy(() => import("./pages/hr/EmployeesPage"));
const EmployeeFormPage = lazy(() => import("./pages/hr/EmployeeFormPage"));
const EmployeeDetailPage = lazy(() => import("./pages/hr/EmployeeDetailPage"));
const DepartmentsPage = lazy(() => import("./pages/hr/DepartmentsPage"));
const AttendancePage = lazy(() => import("./pages/hr/AttendancePage"));
const AttendanceTodayPage = lazy(() => import("./pages/hr/AttendanceTodayPage"));
const PayrollPage = lazy(() => import("./pages/hr/PayrollPage"));
const PayrollGooglePage = lazy(() => import("./pages/hr/PayrollGooglePage"));
const GoogleSheetsLinkPage = lazy(() => import("./pages/hr/GoogleSheetsLinkPage"));
const PayrollCommissionPage = lazy(() => import("./pages/hr/PayrollCommissionPage"));
const PayrollAnnualPage = lazy(() => import("./pages/hr/PayrollAnnualPage"));
const PayrollReportsPage = lazy(() => import("./pages/hr/PayrollReportsPage"));
const PayrollDebtsPage = lazy(() => import("./pages/hr/PayrollDebtsPage"));
const LeavesPage = lazy(() => import("./pages/hr/LeavesPage"));
const TasksPage = lazy(() => import("./pages/hr/TasksPage"));
const AttendanceFormPage = lazy(() => import("./pages/hr/AttendanceFormPage"));
const ShiftsPage = lazy(() => import("./pages/hr/ShiftsPage"));
const ShiftFormPage = lazy(() => import("./pages/hr/ShiftFormPage"));
const WorkLocationsPage = lazy(() => import("./pages/hr/WorkLocationsPage"));
const WorkLocationFormPage = lazy(() => import("./pages/hr/WorkLocationFormPage"));
const LeavePolicyPage = lazy(() => import("./pages/hr/LeavePolicyPage"));
const LeaveFormPage = lazy(() => import("./pages/hr/LeaveFormPage"));
const HolidaysPolicyPage = lazy(() => import("./pages/hr/HolidaysPolicyPage"));
const HolidayPeriodFormPage = lazy(() => import("./pages/hr/HolidayPeriodFormPage"));
const DepartmentFormPage = lazy(() => import("./pages/hr/DepartmentFormPage"));
const TaskFormPage = lazy(() => import("./pages/hr/TaskFormPage"));
const TaskDetailPage = lazy(() => import("./pages/hr/TaskDetailPage"));
const TaskCategoriesPage = lazy(() => import("./pages/hr/TaskCategoriesPage"));
const KpisPage = lazy(() => import("./pages/hr/KpisPage"));
const KpiEmployeeDetailPage = lazy(() => import("./pages/hr/KpiEmployeeDetailPage"));
const SupportTicketsPage = lazy(() => import("./pages/support/SupportTicketsPage"));
const SuggestionsPage = lazy(() => import("./pages/support/SuggestionsPage"));
const ContractsPage = lazy(() => import("./pages/legal/ContractsPage"));
const CommercialReportsPage = lazy(() => import("./pages/finance/CommercialReportsPage"));
const VoiceSearchPage = lazy(() => import("./pages/tools/VoiceSearchPage"));
const RealEstatePage = lazy(() => import("./pages/RealEstatePage"));
const AssetsPage = lazy(() => import("./pages/AssetsPage"));
const MaintenancePage = lazy(() => import("./pages/MaintenancePage"));
const MessagesPage = lazy(() => import("./pages/MessagesPage"));
const JobCardsPage = lazy(() => import("./pages/maintenance/JobCardsPage"));
const LegalCasesPage = lazy(() => import("./pages/legal/LegalCasesPage"));
const AuditTrailPage = lazy(() => import("./pages/admin/AuditTrailPage"));
const SettingsPage = lazy(() => import("./pages/admin/SettingsPage"));
const AdminAccountsPage = lazy(() => import("./pages/admin/AccountsPage"));
const ProductUnitsPage = lazy(() => import("./pages/products/ProductUnitsPage"));
const SupplierGroupsPage = lazy(() => import("./pages/parties/SupplierGroupsPage"));
const CustomerSuppliersPage = lazy(() => import("./pages/parties/CustomerSuppliersPage"));
const CustomerSupplierLedgerPage = lazy(() => import("./pages/parties/CustomerSupplierLedgerPage"));
const PosCustomersPage = lazy(() => import("./pages/parties/PosCustomersPage"));
const OpeningStockPage = lazy(() => import("./pages/parties/OpeningStockPage"));
const PosPage = lazy(() => import("./pages/pos/PosPage"));
const PaymentPlansPage = lazy(() => import("./pages/finance/PaymentPlansPage"));
const WarehouseSetupPage = lazy(() => import("./pages/warehouse/slotting/WarehouseSetupPage"));
const ContainerDashboardPage = lazy(() => import("./pages/containers/ContainerDashboardPage"));
const LoadingShipmentsPage = lazy(() => import("./pages/containers/LoadingShipmentsPage"));
const NewOptimizationPage = lazy(() => import("./pages/containers/NewOptimizationPage"));
const ContainerTypesPage = lazy(() => import("./pages/containers/ContainerTypesPage"));
const ManualLoadingPage = lazy(() => import("./pages/containers/ManualLoadingPage"));
const AiLoadingPage = lazy(() => import("./pages/containers/AiLoadingPage"));
const OptimizationResultsPage = lazy(() => import("./pages/containers/OptimizationResultsPage"));
const CandidateProductsPage = lazy(() => import("./pages/containers/CandidateProductsPage"));
const ComputerVisionPage = lazy(() => import("./pages/containers/ComputerVisionPage"));
const LoadingReportsPage = lazy(() => import("./pages/containers/LoadingReportsPage"));
const AiAssistantPage = lazy(() => import("./pages/ai/AiAssistantPage"));
const AiInsightsPage = lazy(() => import("./pages/ai/AiInsightsPage"));

const queryClient = new QueryClient();

function ErpDataLayer() {
  useErpQueryBridge();
  const location = useLocation();
  useEnsureDomains(domainsForPath(location.pathname));
  return null;
}

function LazyFallback() {
  return (
    <div className="p-4 sm:p-6">
      <PageModuleSkeleton />
    </div>
  );
}

const EMPLOYEE_PORTAL_PATHS = [
  "/home",
  "/hr/attendance",
  "/hr/attendance/record",
  "/hr/leaves",
  "/hr/payroll",
  "/hr/tasks",
  "/hr/kpis",
  "/messages",
  "/tools/voice-search",
];

function pathAllowed(pathname: string, allowed: string[]) {
  return allowed.some(
    (p) => pathname === p || (p !== "/" && pathname.startsWith(p + "/"))
  );
}

function RoleRouteGuard({ children }: { children: ReactNode }) {
  const { isEmployeePortal, isHrPortal, loading, permissions, accessScope } = useAuth();
  const location = useLocation();
  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-muted-foreground">
        جاري فتح النظام…
      </div>
    );
  }
  if (isEmployeePortal) {
    if (location.pathname === "/") {
      return <Navigate to="/hr/attendance" replace />;
    }
    if (!pathAllowed(location.pathname, EMPLOYEE_PORTAL_PATHS)) {
      return <Navigate to="/hr/attendance" replace />;
    }
    return <>{children}</>;
  }
  if (isTemnaMobileApp()) {
    if (location.pathname === "/") {
      return <Navigate to="/home" replace />;
    }
    if (!isMobileShellPath(location.pathname)) {
      return <Navigate to="/home" replace />;
    }
    return <>{children}</>;
  }
  if (isHrPortal) {
    if (!staffCanAccessPath(location.pathname, permissions, accessScope)) {
      return <Navigate to={firstAllowedStaffPath(permissions, accessScope)} replace />;
    }
    return <>{children}</>;
  }
  return <>{children}</>;
}

function AdminOnlyRoute({ children }: { children: ReactNode }) {
  const { isAdmin, loading } = useAuth();
  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-muted-foreground">
        جاري فتح النظام…
      </div>
    );
  }
  if (!isAdmin) return <Navigate to="/" replace />;
  return <>{children}</>;
}

function ProtectedRoutes() {
  const { loading, isAuthenticated } = useAuth();
  
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center space-y-3">
          <div className="w-12 h-12 rounded-xl bg-primary flex items-center justify-center text-primary-foreground font-bold text-lg mx-auto animate-pulse">أ</div>
          <p className="text-muted-foreground text-sm">جاري التحميل...</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  return (
    <AppLayout>
      <RoleRouteGuard>
      <Suspense fallback={<LazyFallback />}>
      <Routes>
        <Route path="/" element={<DashboardPage />} />
        <Route path="/home" element={<HomeScreenPage />} />
        {/* Sales */}
        <Route path="/sales/invoices" element={<SalesInvoicesPage />} />
        <Route path="/sales/invoices/new" element={<SalesInvoicesPage />} />
        <Route path="/sales/invoices/:invoiceId/edit" element={<SalesInvoicesPage />} />
        <Route path="/sales/pending" element={<PendingSalesPage />} />
        <Route path="/sales/customers" element={<Navigate to="/parties/customers" replace />} />
        <Route path="/sales/customers/:id/ledger" element={<CustomerLedgerPage />} />
        <Route path="/sales/quotes" element={<QuotesPage />} />
        <Route path="/sales/returns" element={<ReturnsPage />} />
        <Route path="/sales/installments" element={<InstallmentsPage />} />
        <Route path="/sales/checks" element={<ChecksPage />} />
        <Route path="/sales/promissory-notes" element={<PromissoryNotesPage />} />
        <Route path="/sales/pos/invoices/new" element={<SalesInvoicesPage channel="pos" />} />
        <Route path="/sales/pos/invoices/:invoiceId/edit" element={<SalesInvoicesPage channel="pos" />} />
        <Route path="/sales/pos/invoices" element={<SalesInvoicesPage channel="pos" />} />
        <Route path="/sales/pos/discounts" element={<AdminOnlyRoute><PosDiscountRequestsPage /></AdminOnlyRoute>} />
        <Route path="/sales/pos/customers" element={<PosCustomersPage />} />
        <Route path="/sales/pos" element={<PosPage />} />
        {/* Parties */}
        <Route path="/parties/customers" element={<CustomersPage />} />
        <Route path="/parties/customers/:id/ledger" element={<CustomerLedgerPage />} />
        <Route path="/parties/suppliers" element={<SuppliersPage />} />
        <Route path="/parties/suppliers/:id/ledger" element={<SupplierLedgerPage />} />
        <Route path="/parties/customer-suppliers/:id/ledger" element={<CustomerSupplierLedgerPage />} />
        <Route path="/parties/customer-suppliers" element={<CustomerSuppliersPage />} />
        <Route path="/parties/supplier-groups" element={<SupplierGroupsPage />} />
        <Route path="/parties/pos-customers" element={<Navigate to="/sales/pos/customers" replace />} />
        <Route path="/parties/opening-stock" element={<OpeningStockPage />} />
        <Route path="/pos/new" element={<Navigate to="/sales/pos" replace />} />
        <Route path="/pos/:invoiceId/edit" element={<SalesInvoicesPage channel="pos" />} />
        <Route path="/pos" element={<Navigate to="/sales/pos" replace />} />
        {/* Products */}
        <Route path="/products/all" element={<AllProductsPage />} />
        <Route path="/products/new" element={<ProductFormPage />} />
        <Route path="/products/:productId/edit" element={<ProductFormPage />} />
        <Route path="/products/card" element={<ProductCardSelectPage />} />
        <Route path="/products/:productId/card" element={<ProductDetailCardPage />} />
        <Route path="/products/units" element={<ProductUnitsPage />} />
        <Route path="/products/brands" element={<ProductBrandsPage />} />
        <Route path="/products/origins" element={<ProductOriginsPage />} />
        <Route path="/products/categories" element={<ProductCategoriesPage />} />
        <Route path="/products/sales-groups" element={<SalesGroupsPage />} />
        <Route path="/products" element={<Navigate to="/products/all" replace />} />
        {/* Purchases */}
        <Route path="/purchases/invoices/local/new" element={<PurchaseInvoicesPage />} />
        <Route path="/purchases/invoices/import/new" element={<PurchaseInvoicesPage />} />
        <Route path="/purchases/invoices/local/:invoiceId/edit" element={<PurchaseInvoicesPage />} />
        <Route path="/purchases/invoices/import/:invoiceId/edit" element={<PurchaseInvoicesPage />} />
        <Route path="/purchases/invoices/local" element={<PurchaseInvoicesPage />} />
        <Route path="/purchases/invoices/import" element={<PurchaseInvoicesPage />} />
        <Route path="/purchases/invoices/new" element={<Navigate to="/purchases/invoices/local/new" replace />} />
        <Route path="/purchases/invoices/:invoiceId/edit" element={<PurchaseInvoiceKindRedirect />} />
        <Route path="/purchases/invoices" element={<Navigate to="/purchases/invoices/local" replace />} />
        <Route path="/purchases/suppliers" element={<Navigate to="/parties/suppliers" replace />} />
        <Route path="/purchases/suppliers/:id/ledger" element={<SupplierLedgerPage />} />
        <Route path="/purchases/shipments" element={<ShipmentsPage />} />
        <Route path="/purchases/customs" element={<CustomsPage />} />
        <Route path="/purchases/lcs" element={<LCsPage />} />
        <Route path="/purchases/landed-cost" element={<LandedCostPage />} />
        <Route path="/purchases/currency" element={<CurrencyPage />} />
        {/* Warehouse */}
        <Route path="/warehouse/inventory" element={<InventoryPage />} />
        <Route path="/warehouse/receipts" element={<ReceiptsPage />} />
        <Route path="/warehouse/goods-receipts" element={<GoodsReceiptsPage />} />
        <Route path="/warehouse/dispatch" element={<DispatchPage />} />
        <Route path="/warehouse/transfer" element={<TransferPage />} />
        <Route path="/warehouse/catalog/new" element={<ProductFormPage />} />
        <Route path="/warehouse/catalog/:productId/edit" element={<ProductFormPage />} />
        <Route path="/warehouse/catalog" element={<Navigate to="/products/all" replace />} />
        <Route path="/warehouse/categories" element={<Navigate to="/products/categories" replace />} />
        <Route path="/warehouse/units-brands" element={<Navigate to="/products/brands" replace />} />
        <Route path="/warehouse/item-card" element={<ItemCardPage />} />
        <Route path="/warehouse/item-card/:sku" element={<ItemCardPage />} />
        <Route path="/warehouse/management" element={<WarehouseManagementPage />} />
        <Route path="/warehouse/branches" element={<ActivityBranchesPage />} />
        <Route path="/products/branches" element={<Navigate to="/warehouse/branches" replace />} />
        <Route path="/warehouse/slotting-setup" element={<WarehouseSetupPage />} />
        <Route path="/warehouse/product-tree" element={<ProductTreePage />} />
        <Route path="/warehouse/placement" element={<ProductPlacementPage />} />
        <Route path="/warehouse/serials" element={<Navigate to="/warehouse/inventory" replace />} />
        <Route path="/stocktake" element={<StocktakePage />} />
        <Route path="/warehouse/stocktake" element={<Navigate to="/stocktake" replace />} />
        {/* Finance */}
        <Route path="/finance/treasury" element={<TreasuryPage />} />
        <Route path="/finance/accounts" element={<FinanceAccountsPage />} />
        <Route path="/finance/expenses" element={<ExpensesPage />} />
        <Route path="/finance/reports" element={<FinancialReportsPage />} />
        <Route path="/finance/commercial-reports" element={<CommercialReportsPage />} />
        <Route path="/finance/journal" element={<JournalEntriesPage />} />
        <Route path="/finance/payment-plans" element={<PaymentPlansPage />} />
        <Route path="/finance/treemap" element={<AccountsTreeMapPage />} />
        {/* HR */}
        <Route path="/hr/employees/shifts/new" element={<ShiftFormPage />} />
        <Route path="/hr/employees/shifts/:shiftId/edit" element={<ShiftFormPage />} />
        <Route path="/hr/employees/shifts" element={<ShiftsPage />} />
        <Route path="/hr/employees/departments/new" element={<DepartmentFormPage />} />
        <Route path="/hr/employees/departments/:deptId/edit" element={<DepartmentFormPage />} />
        <Route path="/hr/employees/departments" element={<DepartmentsPage />} />
        <Route path="/hr/employees/holidays/period/new" element={<HolidayPeriodFormPage />} />
        <Route path="/hr/employees/holidays/period/:periodId/edit" element={<HolidayPeriodFormPage />} />
        <Route path="/hr/employees/holidays" element={<HolidaysPolicyPage />} />
        <Route path="/hr/employees/new" element={<EmployeeFormPage />} />
        <Route path="/hr/employees/:employeeId/edit" element={<EmployeeFormPage />} />
        <Route path="/hr/employees/:employeeId" element={<EmployeeDetailPage />} />
        <Route path="/hr/employees" element={<EmployeesPage />} />
        <Route path="/hr/departments" element={<Navigate to="/hr/employees/departments" replace />} />
        <Route path="/hr/attendance/record/new" element={<AttendanceFormPage />} />
        <Route path="/hr/attendance/record/:recordId/edit" element={<AttendanceFormPage />} />
        <Route path="/hr/attendance/today" element={<AttendanceTodayPage />} />
        <Route path="/hr/attendance" element={<AttendancePage />} />
        <Route path="/hr/shifts" element={<Navigate to="/hr/employees/shifts" replace />} />
        <Route path="/hr/locations/new" element={<WorkLocationFormPage />} />
        <Route path="/hr/locations/:locationId/edit" element={<WorkLocationFormPage />} />
        <Route path="/hr/locations" element={<WorkLocationsPage />} />
        <Route path="/hr/leave-policy" element={<LeavePolicyPage />} />
        <Route path="/hr/leaves/new" element={<LeaveFormPage />} />
        <Route path="/hr/leaves/:leaveId/edit" element={<LeaveFormPage />} />
        <Route path="/hr/payroll/commission" element={<PayrollCommissionPage />} />
        <Route path="/hr/payroll/annual" element={<PayrollAnnualPage />} />
        <Route path="/hr/payroll/reports" element={<PayrollReportsPage />} />
        <Route path="/hr/debts" element={<PayrollDebtsPage />} />
        <Route path="/hr/google-sheets" element={<GoogleSheetsLinkPage />} />
        <Route path="/hr/payroll-2" element={<PayrollGooglePage />} />
        <Route path="/hr/payroll" element={<PayrollPage />} />
        <Route path="/hr/leaves" element={<LeavesPage />} />
        <Route path="/hr/tasks/new" element={<TaskFormPage />} />
        <Route path="/hr/tasks/:taskId/edit" element={<TaskFormPage />} />
        <Route path="/hr/tasks/:taskId" element={<TaskDetailPage />} />
        <Route path="/hr/tasks" element={<TasksPage />} />
        <Route path="/hr/task-categories" element={<TaskCategoriesPage />} />
        <Route path="/hr/kpis/:employeeId" element={<KpiEmployeeDetailPage />} />
        <Route path="/hr/kpis" element={<KpisPage />} />
        {/* Support & Maintenance */}
        <Route path="/support/tickets" element={<SupportTicketsPage />} />
        <Route path="/support/suggestions" element={<SuggestionsPage />} />
        <Route path="/maintenance/jobcards" element={<JobCardsPage />} />
        {/* Other */}
        <Route path="/realestate" element={<RealEstatePage />} />
        <Route path="/assets" element={<AssetsPage />} />
        <Route path="/maintenance" element={<MaintenancePage />} />
        <Route path="/messages" element={<MessagesPage />} />
        <Route path="/tools/voice-search" element={<VoiceSearchPage />} />
        <Route path="/legal/cases" element={<LegalCasesPage />} />
        <Route path="/legal/contracts" element={<ContractsPage />} />
        <Route path="/admin/audit" element={<AdminOnlyRoute><AuditTrailPage /></AdminOnlyRoute>} />
        <Route path="/admin/accounts" element={<AdminOnlyRoute><AdminAccountsPage /></AdminOnlyRoute>} />
        <Route path="/admin/settings" element={<AdminOnlyRoute><SettingsPage /></AdminOnlyRoute>} />
        {/* تحسين تحميل الحاويات */}
        <Route path="/containers" element={<ContainerDashboardPage />} />
        <Route path="/containers/shipments" element={<LoadingShipmentsPage />} />
        <Route path="/containers/new" element={<NewOptimizationPage />} />
        <Route path="/containers/shipments/:shipmentId/edit" element={<NewOptimizationPage />} />
        <Route path="/containers/types" element={<ContainerTypesPage />} />
        <Route path="/containers/manual" element={<ManualLoadingPage />} />
        <Route path="/containers/manual/:shipmentId" element={<ManualLoadingPage />} />
        <Route path="/containers/ai" element={<AiLoadingPage />} />
        <Route path="/containers/ai/:shipmentId" element={<AiLoadingPage />} />
        <Route path="/containers/results" element={<OptimizationResultsPage />} />
        <Route path="/containers/results/:shipmentId" element={<OptimizationResultsPage />} />
        <Route path="/containers/candidates" element={<CandidateProductsPage />} />
        <Route path="/containers/vision" element={<ComputerVisionPage />} />
        <Route path="/containers/reports" element={<LoadingReportsPage />} />
        {/* الذكاء الاصطناعي */}
        <Route path="/ai/assistant" element={<AiAssistantPage />} />
        <Route path="/ai/insights" element={<AiInsightsPage />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
      </Suspense>
      </RoleRouteGuard>
    </AppLayout>
  );
}

const App = () => (
  <ThemeProvider>
    <NotificationsProvider>
      <AuthProvider>
        <QueryClientProvider client={queryClient}>
          <TooltipProvider>
            <Toaster />
            <Sonner />
            <BrowserRouter>
              <ErpDataLayer />
              <Routes>
                <Route path="/login" element={<LoginPage />} />
                <Route path="/*" element={<ProtectedRoutes />} />
              </Routes>
            </BrowserRouter>
          </TooltipProvider>
        </QueryClientProvider>
      </AuthProvider>
    </NotificationsProvider>
  </ThemeProvider>
);

export default App;
