import { useMemo, useState } from "react";
import { DashboardSkeleton, ErpHydrationGate } from "@/components/erp-loading";
import { useErpDataRevision, useErpLoadState } from "@/hooks/useErpLoadState";
import { useErpReport } from "@/lib/db/queries";
import { useNavigate } from "react-router-dom";
import { StatCard } from "@/components/StatCard";
import { useAuth } from "@/hooks/useAuth";
import {
  DollarSign, ShoppingCart, Package, Users, TrendingUp, TrendingDown,
  Warehouse, FileText, ArrowUpLeft, ArrowDownLeft, UserCog, Calendar, UserCheck, MessageSquare
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DataTable } from "@/components/DataTable";
import { StatusBadge } from "@/components/StatusBadge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/PageHeader";
import { printTable } from "@/lib/printUtils";
import { loadSalesInvoiceRows } from "@/lib/salesInvoicesStorage";
import { loadPurchaseInvoiceRows } from "@/lib/purchaseInvoicesStorage";
import { loadInventory } from "@/lib/inventoryStorage";
import { loadCustomers } from "@/lib/customersStorage";
import { readBusinessArray } from "@/lib/erpStore";
import { DEFAULT_EMPLOYEES, loadEmployees } from "@/lib/employeesStorage";
import { getAccountCurrentBalanceRaw } from "@/lib/journalEntries";

const invoiceCols = [
  { key: "id", label: "رقم الفاتورة" },
  { key: "customer", label: "العميل" },
  { key: "amount", label: "المبلغ" },
  { key: "date", label: "التاريخ" },
  { key: "status", label: "الحالة", render: (v: string) => <StatusBadge status={v} /> },
];

const shipmentCols = [
  { key: "id", label: "رقم الشحنة" },
  { key: "supplier", label: "المورد" },
  { key: "containers", label: "عدد الحاويات" },
  { key: "status", label: "الحالة", render: (v: string) => <StatusBadge status={v} /> },
];

function DetailRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex justify-between items-center py-2 border-b border-border/50 last:border-0">
      <span className="text-sm text-muted-foreground">{label}</span>
      <span className="text-sm font-medium">{value}</span>
    </div>
  );
}

export default function DashboardPage() {
  const navigate = useNavigate();
  const { isHrPortal, hrStaffName } = useAuth();
  const [selectedInvoice, setSelectedInvoice] = useState<any>(null);
  const [selectedShipment, setSelectedShipment] = useState<any>(null);
  const revision = useErpDataRevision();
  const report = useErpReport<{
    salesTotal?: number;
    purchaseTotal?: number;
    inventoryQty?: number;
    customers?: number;
    employees?: number;
    treasury?: number;
  }>("dashboard");

  const dashboardData = useMemo(() => {
    const invoices = loadSalesInvoiceRows();
    const purchases = loadPurchaseInvoiceRows();
    const inventory = loadInventory();
    const customers = loadCustomers();
    const employees = loadEmployees(DEFAULT_EMPLOYEES);
    const shipments = readBusinessArray<any>("erp_shipments_v1", []);
    const salesTotal = Number(report.data?.salesTotal ?? invoices.reduce((sum, inv) => sum + (inv.subtotal - inv.discount), 0));
    const purchasesTotal = Number(report.data?.purchaseTotal ?? purchases.reduce((sum, inv) => sum + inv.subtotalEGP, 0));
    const unpaid = invoices.filter((inv) => inv.status === "unpaid" || inv.status === "partial");
    const unpaidTotal = unpaid.reduce((sum, inv) => sum + (inv.subtotal - inv.discount), 0);
    const treasury = Number(
      report.data?.treasury ??
        getAccountCurrentBalanceRaw("1461") +
          getAccountCurrentBalanceRaw("1462") +
          getAccountCurrentBalanceRaw("1463"),
    );
    return {
      invoices,
      recentInvoices: invoices.slice(0, 5).map((inv) => ({
        ...inv,
        amount: `${inv.amount} ج.م`,
      })),
      salesTotal,
      purchasesTotal,
      productCount: inventory.length,
      customerCount: customers.filter((c) => c.status !== "inactive").length,
      treasury,
      unpaidCount: unpaid.length,
      unpaidTotal,
      employeeCount: employees.length,
      recentShipments: Array.isArray(shipments) ? shipments.slice(0, 5) : [],
    };
  }, [revision, report.data]);

  const { status, retry } = useErpLoadState({
    keys: [
      "erp_sales_invoice_rows_v1",
      "erp_purchase_invoice_rows_v1",
      "erp_inventory_v1",
      "erp_customers_v1",
      "erp_employees_v1",
      "erp_shipments_v1",
      "erp_journal_entries_v3",
    ],
    hasRows:
      dashboardData.invoices.length > 0 ||
      dashboardData.productCount > 0 ||
      dashboardData.customerCount > 0 ||
      dashboardData.employeeCount > 0 ||
      dashboardData.recentShipments.length > 0,
  });

  if (isHrPortal) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="page-header">لوحة الموارد البشرية</h1>
          <p className="text-muted-foreground text-sm mt-1">
            مرحباً{hrStaffName ? `، ${hrStaffName}` : ""}. يمكنك الوصول لكل شاشات HR المعتمدة لحسابك من
            القائمة أو من البطاقات التالية.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard
            title="الموظفين"
            value="إدارة"
            icon={UserCog}
            iconColor="bg-primary/10 text-primary"
            onClick={() => navigate("/hr/employees")}
          />
          <StatCard
            title="الحضور والانصراف"
            value="تسجيل ومتابعة"
            icon={Calendar}
            iconColor="bg-info/10 text-info"
            onClick={() => navigate("/hr/attendance")}
          />
          <StatCard
            title="الرواتب"
            value="كشوف ومراجعة"
            icon={DollarSign}
            iconColor="bg-success/10 text-success"
            onClick={() => navigate("/hr/payroll-2")}
          />
          <StatCard
            title="الإجازات"
            value="طلبات واعتماد"
            icon={UserCheck}
            iconColor="bg-warning/10 text-warning"
            onClick={() => navigate("/hr/leaves")}
          />
        </div>
        <StatCard
          title="الرسائل"
          value="صندوق الوارد"
          icon={MessageSquare}
          iconColor="bg-muted text-muted-foreground"
          onClick={() => navigate("/messages")}
        />
      </div>
    );
  }

  return (
    <ErpHydrationGate status={status} onRetry={retry} skeleton={<DashboardSkeleton />}>
    <div className="space-y-6">
      <PageHeader
        title="لوحة التحكم"
        subtitle="نظرة عامة على النظام - أبناء محمد التمنه للاستيراد والتصدير"
        onPrint={() => printTable({ title: "آخر فواتير البيع", columns: invoiceCols, data: dashboardData.recentInvoices })}
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard title="إجمالي المبيعات (الشهر)" value={`${Math.round(dashboardData.salesTotal).toLocaleString("ar-EG")} ج.م`} change="من فواتير البيع الفعلية" changeType="neutral" icon={TrendingUp} iconColor="bg-success/10 text-success" onClick={() => navigate("/sales/invoices")} />
        <StatCard title="إجمالي المشتريات (الشهر)" value={`${Math.round(dashboardData.purchasesTotal).toLocaleString("ar-EG")} ج.م`} change="من فواتير الشراء الفعلية" changeType="neutral" icon={ShoppingCart} iconColor="bg-info/10 text-info" onClick={() => navigate("/purchases/invoices/local")} />
        <StatCard title="عدد الأصناف" value={dashboardData.productCount.toLocaleString("ar-EG")} change="من المخزون الفعلي" changeType="neutral" icon={Package} iconColor="bg-warning/10 text-warning" onClick={() => navigate("/warehouse/inventory")} />
        <StatCard title="العملاء النشطين" value={dashboardData.customerCount.toLocaleString("ar-EG")} change="من قائمة العملاء" changeType="neutral" icon={Users} iconColor="bg-primary/10 text-primary" onClick={() => navigate("/sales/customers")} />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard title="رصيد الخزينة" value={`${Math.round(dashboardData.treasury).toLocaleString("ar-EG")} ج.م`} icon={DollarSign} iconColor="bg-success/10 text-success" onClick={() => navigate("/finance/treasury")} />
        <StatCard title="فواتير غير مدفوعة" value={dashboardData.unpaidCount.toLocaleString("ar-EG")} change={`بقيمة ${Math.round(dashboardData.unpaidTotal).toLocaleString("ar-EG")} ج.م`} changeType={dashboardData.unpaidCount > 0 ? "negative" : "neutral"} icon={FileText} iconColor="bg-destructive/10 text-destructive" onClick={() => navigate("/sales/invoices")} />
        <StatCard title="شحنات قادمة" value={dashboardData.recentShipments.length.toLocaleString("ar-EG")} change="من بيانات الشحنات الفعلية" changeType="neutral" icon={Warehouse} iconColor="bg-info/10 text-info" onClick={() => navigate("/purchases/shipments")} />
        <StatCard title="الموظفين" value={dashboardData.employeeCount.toLocaleString("ar-EG")} icon={Users} iconColor="bg-primary/10 text-primary" onClick={() => navigate("/hr/employees")} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-lg font-semibold flex items-center justify-between">
              <span className="flex items-center gap-2"><ArrowUpLeft className="h-5 w-5 text-success" />آخر فواتير البيع</span>
              <span className="text-xs text-muted-foreground cursor-pointer hover:text-primary" onClick={() => navigate("/sales/invoices")}>عرض الكل ←</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <DataTable columns={invoiceCols} data={dashboardData.recentInvoices} onRowClick={(row) => setSelectedInvoice(row)} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-lg font-semibold flex items-center justify-between">
              <span className="flex items-center gap-2"><ArrowDownLeft className="h-5 w-5 text-info" />آخر الشحنات</span>
              <span className="text-xs text-muted-foreground cursor-pointer hover:text-primary" onClick={() => navigate("/purchases/shipments")}>عرض الكل ←</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <DataTable columns={shipmentCols} data={dashboardData.recentShipments} onRowClick={(row) => setSelectedShipment(row)} />
          </CardContent>
        </Card>
      </div>

      {/* Invoice Detail Dialog */}
      <Dialog open={!!selectedInvoice} onOpenChange={() => setSelectedInvoice(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FileText className="h-5 w-5 text-primary" />
              تفاصيل الفاتورة {selectedInvoice?.id}
            </DialogTitle>
          </DialogHeader>
          {selectedInvoice && (
            <div className="space-y-1 py-2">
              <DetailRow label="رقم الفاتورة" value={selectedInvoice.id} />
              <DetailRow label="العميل" value={selectedInvoice.customer} />
              <DetailRow label="المبلغ" value={<span className="font-bold text-primary">{selectedInvoice.amount}</span>} />
              <DetailRow label="نوع البيع" value={<Badge variant="outline">{selectedInvoice.type}</Badge>} />
              <DetailRow label="عدد الأصناف" value={selectedInvoice.items} />
              <DetailRow label="البائع" value={selectedInvoice.salesperson} />
              <DetailRow label="التاريخ" value={selectedInvoice.date} />
              <DetailRow label="الحالة" value={<StatusBadge status={selectedInvoice.status} />} />
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Shipment Detail Dialog */}
      <Dialog open={!!selectedShipment} onOpenChange={() => setSelectedShipment(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Warehouse className="h-5 w-5 text-info" />
              تفاصيل الشحنة {selectedShipment?.id}
            </DialogTitle>
          </DialogHeader>
          {selectedShipment && (
            <div className="space-y-1 py-2">
              <DetailRow label="رقم الشحنة" value={selectedShipment.id} />
              <DetailRow label="المورد" value={selectedShipment.supplier} />
              <DetailRow label="بلد المنشأ" value={selectedShipment.origin} />
              <DetailRow label="عدد الحاويات" value={selectedShipment.containers} />
              <DetailRow label="تكلفة الشحن" value={<span className="font-bold text-primary">{selectedShipment.shippingCost}</span>} />
              <DetailRow label="نوع الشحن" value={<Badge variant="outline">{selectedShipment.shippingType}</Badge>} />
              <DetailRow label="تاريخ الوصول المتوقع" value={selectedShipment.eta} />
              <DetailRow label="الحالة" value={<StatusBadge status={selectedShipment.status} />} />
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
    </ErpHydrationGate>
  );
}
