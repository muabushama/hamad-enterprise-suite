import { StatCard } from "@/components/StatCard";
import {
  DollarSign, ShoppingCart, Package, Users, TrendingUp, TrendingDown,
  Warehouse, FileText, ArrowUpLeft, ArrowDownLeft
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DataTable } from "@/components/DataTable";
import { StatusBadge } from "@/components/StatusBadge";

const recentInvoices = [
  { id: "INV-001", customer: "شركة النور للتجارة", amount: "45,000 ج.م", date: "2026-03-28", status: "paid" },
  { id: "INV-002", customer: "مؤسسة الأمل", amount: "128,500 ج.م", date: "2026-03-27", status: "partial" },
  { id: "INV-003", customer: "محلات السلام", amount: "32,000 ج.م", date: "2026-03-26", status: "unpaid" },
  { id: "INV-004", customer: "شركة المستقبل", amount: "89,200 ج.م", date: "2026-03-25", status: "paid" },
  { id: "INV-005", customer: "مصنع الإتقان", amount: "215,000 ج.م", date: "2026-03-24", status: "pending" },
];

const recentShipments = [
  { id: "SHP-001", supplier: "مورد صيني - Guangzhou", containers: 3, status: "shipped" },
  { id: "SHP-002", supplier: "مورد تركي - Istanbul", containers: 1, status: "customs" },
  { id: "SHP-003", supplier: "مورد هندي - Mumbai", containers: 2, status: "arrived" },
];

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

export default function DashboardPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="page-header">لوحة التحكم</h1>
        <p className="text-muted-foreground text-sm mt-1">نظرة عامة على النظام - أبناء محمد التمنه للاستيراد والتصدير</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard title="إجمالي المبيعات (الشهر)" value="1,250,000 ج.م" change="+12% من الشهر السابق" changeType="positive" icon={TrendingUp} iconColor="bg-success/10 text-success" />
        <StatCard title="إجمالي المشتريات (الشهر)" value="890,000 ج.م" change="-5% من الشهر السابق" changeType="negative" icon={ShoppingCart} iconColor="bg-info/10 text-info" />
        <StatCard title="عدد الأصناف" value="3,456" change="234 صنف جديد" changeType="neutral" icon={Package} iconColor="bg-warning/10 text-warning" />
        <StatCard title="العملاء النشطين" value="187" change="+8 عملاء جدد" changeType="positive" icon={Users} iconColor="bg-primary/10 text-primary" />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard title="رصيد الخزينة" value="2,340,000 ج.م" icon={DollarSign} iconColor="bg-success/10 text-success" />
        <StatCard title="فواتير غير مدفوعة" value="32" change="بقيمة 456,000 ج.م" changeType="negative" icon={FileText} iconColor="bg-destructive/10 text-destructive" />
        <StatCard title="شحنات قادمة" value="5" change="3 في الطريق" changeType="neutral" icon={Warehouse} iconColor="bg-info/10 text-info" />
        <StatCard title="الموظفين" value="45" icon={Users} iconColor="bg-primary/10 text-primary" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-lg font-semibold flex items-center gap-2">
              <ArrowUpLeft className="h-5 w-5 text-success" />
              آخر فواتير البيع
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <DataTable columns={invoiceCols} data={recentInvoices} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-lg font-semibold flex items-center gap-2">
              <ArrowDownLeft className="h-5 w-5 text-info" />
              آخر الشحنات
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <DataTable columns={shipmentCols} data={recentShipments} />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
