import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AppLayout } from "@/components/AppLayout";
import { ThemeProvider } from "@/hooks/useTheme";
import { NotificationsProvider } from "@/hooks/useNotifications";
import NotFound from "./pages/NotFound.tsx";

import DashboardPage from "./pages/DashboardPage";
import SalesInvoicesPage from "./pages/sales/SalesInvoicesPage";
import CustomersPage from "./pages/sales/CustomersPage";
import QuotesPage from "./pages/sales/QuotesPage";
import ReturnsPage from "./pages/sales/ReturnsPage";
import PurchaseInvoicesPage from "./pages/purchases/PurchaseInvoicesPage";
import SuppliersPage from "./pages/purchases/SuppliersPage";
import ShipmentsPage from "./pages/purchases/ShipmentsPage";
import CustomsPage from "./pages/purchases/CustomsPage";
import InventoryPage from "./pages/warehouse/InventoryPage";
import ReceiptsPage from "./pages/warehouse/ReceiptsPage";
import DispatchPage from "./pages/warehouse/DispatchPage";
import TransferPage from "./pages/warehouse/TransferPage";
import CategoriesPage from "./pages/warehouse/CategoriesPage";
import WarehouseManagementPage from "./pages/warehouse/WarehouseManagementPage";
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

const queryClient = new QueryClient();

const App = () => (
  <ThemeProvider>
    <NotificationsProvider>
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <Toaster />
          <Sonner />
          <BrowserRouter>
            <AppLayout>
            <Routes>
              <Route path="/" element={<DashboardPage />} />
              <Route path="/sales/invoices" element={<SalesInvoicesPage />} />
              <Route path="/sales/customers" element={<CustomersPage />} />
              <Route path="/sales/quotes" element={<QuotesPage />} />
              <Route path="/sales/returns" element={<ReturnsPage />} />
              <Route path="/purchases/invoices" element={<PurchaseInvoicesPage />} />
              <Route path="/purchases/suppliers" element={<SuppliersPage />} />
              <Route path="/purchases/shipments" element={<ShipmentsPage />} />
              <Route path="/purchases/customs" element={<CustomsPage />} />
              <Route path="/warehouse/inventory" element={<InventoryPage />} />
              <Route path="/warehouse/receipts" element={<ReceiptsPage />} />
              <Route path="/warehouse/dispatch" element={<DispatchPage />} />
              <Route path="/warehouse/transfer" element={<TransferPage />} />
              <Route path="/warehouse/categories" element={<CategoriesPage />} />
              <Route path="/warehouse/management" element={<WarehouseManagementPage />} />
              <Route path="/finance/treasury" element={<TreasuryPage />} />
              <Route path="/finance/accounts" element={<AccountsPage />} />
              <Route path="/finance/expenses" element={<ExpensesPage />} />
              <Route path="/finance/reports" element={<FinancialReportsPage />} />
              <Route path="/finance/journal" element={<JournalEntriesPage />} />
              <Route path="/finance/treemap" element={<AccountsTreeMapPage />} />
              <Route path="/hr/employees" element={<EmployeesPage />} />
              <Route path="/hr/attendance" element={<AttendancePage />} />
              <Route path="/hr/payroll" element={<PayrollPage />} />
              <Route path="/hr/leaves" element={<LeavesPage />} />
              <Route path="/support/tickets" element={<SupportTicketsPage />} />
              <Route path="/realestate" element={<RealEstatePage />} />
              <Route path="/assets" element={<AssetsPage />} />
              <Route path="/maintenance" element={<MaintenancePage />} />
              <Route path="/messages" element={<MessagesPage />} />
              <Route path="*" element={<NotFound />} />
            </Routes>
            </AppLayout>
          </BrowserRouter>
        </TooltipProvider>
      </QueryClientProvider>
    </NotificationsProvider>
  </ThemeProvider>
);

export default App;
