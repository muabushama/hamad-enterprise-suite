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
import NotFound from "./pages/NotFound.tsx";
import LoginPage from "./pages/LoginPage";

import DashboardPage from "./pages/DashboardPage";
import HomeScreenPage from "./pages/HomeScreenPage";
import SalesInvoicesPage from "./pages/sales/SalesInvoicesPage";
import CustomersPage from "./pages/sales/CustomersPage";
import PromissoryNotesPage from "./pages/sales/PromissoryNotesPage";
import QuotesPage from "./pages/sales/QuotesPage";
import ReturnsPage from "./pages/sales/ReturnsPage";
import InstallmentsPage from "./pages/sales/InstallmentsPage";
import ChecksPage from "./pages/sales/ChecksPage";
import PurchaseInvoicesPage from "./pages/purchases/PurchaseInvoicesPage";
import SuppliersPage from "./pages/purchases/SuppliersPage";
import ShipmentsPage from "./pages/purchases/ShipmentsPage";
import CustomsPage from "./pages/purchases/CustomsPage";
import LCsPage from "./pages/purchases/LCsPage";
import LandedCostPage from "./pages/purchases/LandedCostPage";
import CurrencyPage from "./pages/purchases/CurrencyPage";
import InventoryPage from "./pages/warehouse/InventoryPage";
import ReceiptsPage from "./pages/warehouse/ReceiptsPage";
import DispatchPage from "./pages/warehouse/DispatchPage";
import TransferPage from "./pages/warehouse/TransferPage";
import WarehouseManagementPage from "./pages/warehouse/WarehouseManagementPage";
import SerialNumbersPage from "./pages/warehouse/SerialNumbersPage";
import ItemCardPage from "./pages/warehouse/ItemCardPage";
import PendingSalesPage from "./pages/sales/PendingSalesPage";
import CustomerLedgerPage from "./pages/sales/CustomerLedgerPage";
import SupplierLedgerPage from "./pages/purchases/SupplierLedgerPage";
import ProductFormPage from "./pages/warehouse/ProductFormPage";
import AllProductsPage from "./pages/products/AllProductsPage";
import ProductOriginsPage from "./pages/products/ProductOriginsPage";
import ProductCategoriesPage from "./pages/products/ProductCategoriesPage";
import ProductBrandsPage from "./pages/products/ProductBrandsPage";
import SalesGroupsPage from "./pages/products/SalesGroupsPage";
import ProductPlacementPage from "./pages/warehouse/ProductPlacementPage";
import ActivityBranchesPage from "./pages/warehouse/ActivityBranchesPage";
import ProductTreePage from "./pages/warehouse/ProductTreePage";
import ProductDetailCardPage from "./pages/products/ProductDetailCardPage";
import ProductCardSelectPage from "./pages/products/ProductCardSelectPage";
import StocktakePage from "./pages/warehouse/StocktakePage";
import TreasuryPage from "./pages/finance/TreasuryPage";
import FinanceAccountsPage from "./pages/finance/AccountsPage";
import ExpensesPage from "./pages/finance/ExpensesPage";
import FinancialReportsPage from "./pages/finance/FinancialReportsPage";
import JournalEntriesPage from "./pages/finance/JournalEntriesPage";
import AccountsTreeMapPage from "./pages/finance/AccountsTreeMapPage";
import EmployeesPage from "./pages/hr/EmployeesPage";
import EmployeeFormPage from "./pages/hr/EmployeeFormPage";
import EmployeeDetailPage from "./pages/hr/EmployeeDetailPage";
import DepartmentsPage from "./pages/hr/DepartmentsPage";
import AttendancePage from "./pages/hr/AttendancePage";
import AttendanceTodayPage from "./pages/hr/AttendanceTodayPage";
import PayrollPage from "./pages/hr/PayrollPage";
import PayrollGooglePage from "./pages/hr/PayrollGooglePage";
import PayrollCommissionPage from "./pages/hr/PayrollCommissionPage";
import PayrollAnnualPage from "./pages/hr/PayrollAnnualPage";
import PayrollReportsPage from "./pages/hr/PayrollReportsPage";
import PayrollDebtsPage from "./pages/hr/PayrollDebtsPage";
import LeavesPage from "./pages/hr/LeavesPage";
import TasksPage from "./pages/hr/TasksPage";
import AttendanceFormPage from "./pages/hr/AttendanceFormPage";
import ShiftsPage from "./pages/hr/ShiftsPage";
import ShiftFormPage from "./pages/hr/ShiftFormPage";
import WorkLocationsPage from "./pages/hr/WorkLocationsPage";
import WorkLocationFormPage from "./pages/hr/WorkLocationFormPage";
import LeavePolicyPage from "./pages/hr/LeavePolicyPage";
import LeaveFormPage from "./pages/hr/LeaveFormPage";
import HolidaysPolicyPage from "./pages/hr/HolidaysPolicyPage";
import HolidayPeriodFormPage from "./pages/hr/HolidayPeriodFormPage";
import DepartmentFormPage from "./pages/hr/DepartmentFormPage";
import TaskFormPage from "./pages/hr/TaskFormPage";
import KpisPage from "./pages/hr/KpisPage";
import KpiEmployeeDetailPage from "./pages/hr/KpiEmployeeDetailPage";
import SupportTicketsPage from "./pages/support/SupportTicketsPage";
import SuggestionsPage from "./pages/support/SuggestionsPage";
import ContractsPage from "./pages/legal/ContractsPage";
import CommercialReportsPage from "./pages/finance/CommercialReportsPage";
import VoiceSearchPage from "./pages/tools/VoiceSearchPage";
import RealEstatePage from "./pages/RealEstatePage";
import AssetsPage from "./pages/AssetsPage";
import MaintenancePage from "./pages/MaintenancePage";
import MessagesPage from "./pages/MessagesPage";
import JobCardsPage from "./pages/maintenance/JobCardsPage";
import LegalCasesPage from "./pages/legal/LegalCasesPage";
import AuditTrailPage from "./pages/admin/AuditTrailPage";
import SettingsPage from "./pages/admin/SettingsPage";
import AdminAccountsPage from "./pages/admin/AccountsPage";
import { firstAllowedStaffPath, staffCanAccessPath } from "./lib/permissions";
import ProductUnitsPage from "./pages/products/ProductUnitsPage";
import SupplierGroupsPage from "./pages/parties/SupplierGroupsPage";
import CustomerSuppliersPage from "./pages/parties/CustomerSuppliersPage";
import CustomerSupplierLedgerPage from "./pages/parties/CustomerSupplierLedgerPage";
import PosCustomersPage from "./pages/parties/PosCustomersPage";
import OpeningStockPage from "./pages/parties/OpeningStockPage";
import PosPage from "./pages/pos/PosPage";
import PaymentPlansPage from "./pages/finance/PaymentPlansPage";
import WarehouseSetupPage from "./pages/warehouse/slotting/WarehouseSetupPage";

/* تحسين تحميل الحاويات + الذكاء الاصطناعي — تحميل متأخر لعدم إثقال الحزمة الرئيسية بمكتبات 3D */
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

function LazyFallback() {
  return (
    <div className="flex min-h-[60vh] items-center justify-center text-sm text-muted-foreground">
      جاري تحميل الوحدة…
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
  const { isEmployeePortal, isHrPortal, loading, permissions } = useAuth();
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
      return <Navigate to="/home" replace />;
    }
    if (!pathAllowed(location.pathname, EMPLOYEE_PORTAL_PATHS)) {
      return <Navigate to="/home" replace />;
    }
    return <>{children}</>;
  }
  if (isHrPortal) {
    if (!staffCanAccessPath(location.pathname, permissions)) {
      return <Navigate to={firstAllowedStaffPath(permissions)} replace />;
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
        <Route path="/purchases/invoices/new" element={<PurchaseInvoicesPage />} />
        <Route path="/purchases/invoices/:invoiceId/edit" element={<PurchaseInvoicesPage />} />
        <Route path="/purchases/invoices" element={<PurchaseInvoicesPage />} />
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
        <Route path="/warehouse/serials" element={<SerialNumbersPage />} />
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
        <Route path="/hr/payroll-2" element={<PayrollGooglePage />} />
        <Route path="/hr/payroll" element={<PayrollPage />} />
        <Route path="/hr/leaves" element={<LeavesPage />} />
        <Route path="/hr/tasks/new" element={<TaskFormPage />} />
        <Route path="/hr/tasks/:taskId/edit" element={<TaskFormPage />} />
        <Route path="/hr/tasks" element={<TasksPage />} />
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
