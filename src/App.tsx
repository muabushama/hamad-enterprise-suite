import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Route, Routes, Navigate } from "react-router-dom";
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
import SalesInvoicesPage from "./pages/sales/SalesInvoicesPage";
import CustomersPage from "./pages/sales/CustomersPage";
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
import CategoriesPage from "./pages/warehouse/CategoriesPage";
import WarehouseManagementPage from "./pages/warehouse/WarehouseManagementPage";
import SerialNumbersPage from "./pages/warehouse/SerialNumbersPage";
import BOMPage from "./pages/warehouse/BOMPage";
import StocktakePage from "./pages/warehouse/StocktakePage";
import TreasuryPage from "./pages/finance/TreasuryPage";
import AccountsPage from "./pages/finance/AccountsPage";
import ExpensesPage from "./pages/finance/ExpensesPage";
import FinancialReportsPage from "./pages/finance/FinancialReportsPage";
import JournalEntriesPage from "./pages/finance/JournalEntriesPage";
import AccountsTreeMapPage from "./pages/finance/AccountsTreeMapPage";
import EmployeesPage from "./pages/hr/EmployeesPage";
import AttendancePage from "./pages/hr/AttendancePage";
import PayrollPage from "./pages/hr/PayrollPage";
import LeavesPage from "./pages/hr/LeavesPage";
import SupportTicketsPage from "./pages/support/SupportTicketsPage";
import RealEstatePage from "./pages/RealEstatePage";
import AssetsPage from "./pages/AssetsPage";
import MaintenancePage from "./pages/MaintenancePage";
import MessagesPage from "./pages/MessagesPage";
import JobCardsPage from "./pages/maintenance/JobCardsPage";
import LegalCasesPage from "./pages/legal/LegalCasesPage";
import AuditTrailPage from "./pages/admin/AuditTrailPage";
import SettingsPage from "./pages/admin/SettingsPage";

const queryClient = new QueryClient();

function ProtectedRoutes() {
  const { user, loading } = useAuth();
  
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

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  return (
    <AppLayout>
      <Routes>
        <Route path="/" element={<DashboardPage />} />
        {/* Sales */}
        <Route path="/sales/invoices" element={<SalesInvoicesPage />} />
        <Route path="/sales/customers" element={<CustomersPage />} />
        <Route path="/sales/quotes" element={<QuotesPage />} />
        <Route path="/sales/returns" element={<ReturnsPage />} />
        <Route path="/sales/installments" element={<InstallmentsPage />} />
        <Route path="/sales/checks" element={<ChecksPage />} />
        {/* Purchases */}
        <Route path="/purchases/invoices" element={<PurchaseInvoicesPage />} />
        <Route path="/purchases/suppliers" element={<SuppliersPage />} />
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
        <Route path="/warehouse/categories" element={<CategoriesPage />} />
        <Route path="/warehouse/management" element={<WarehouseManagementPage />} />
        <Route path="/warehouse/serials" element={<SerialNumbersPage />} />
        <Route path="/warehouse/bom" element={<BOMPage />} />
        <Route path="/warehouse/stocktake" element={<StocktakePage />} />
        {/* Finance */}
        <Route path="/finance/treasury" element={<TreasuryPage />} />
        <Route path="/finance/accounts" element={<AccountsPage />} />
        <Route path="/finance/expenses" element={<ExpensesPage />} />
        <Route path="/finance/reports" element={<FinancialReportsPage />} />
        <Route path="/finance/journal" element={<JournalEntriesPage />} />
        <Route path="/finance/treemap" element={<AccountsTreeMapPage />} />
        {/* HR */}
        <Route path="/hr/employees" element={<EmployeesPage />} />
        <Route path="/hr/attendance" element={<AttendancePage />} />
        <Route path="/hr/payroll" element={<PayrollPage />} />
        <Route path="/hr/leaves" element={<LeavesPage />} />
        {/* Support & Maintenance */}
        <Route path="/support/tickets" element={<SupportTicketsPage />} />
        <Route path="/maintenance/jobcards" element={<JobCardsPage />} />
        {/* Other */}
        <Route path="/realestate" element={<RealEstatePage />} />
        <Route path="/assets" element={<AssetsPage />} />
        <Route path="/maintenance" element={<MaintenancePage />} />
        <Route path="/messages" element={<MessagesPage />} />
        <Route path="/legal/cases" element={<LegalCasesPage />} />
        <Route path="/admin/audit" element={<AuditTrailPage />} />
        <Route path="/admin/settings" element={<SettingsPage />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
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
