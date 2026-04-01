import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { StatCard } from "@/components/StatCard";
import {
  DollarSign, ShoppingCart, Package, Users, TrendingUp, TrendingDown,
  Warehouse, FileText, ArrowUpLeft, ArrowDownLeft
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DataTable } from "@/components/DataTable";
import { StatusBadge } from "@/components/StatusBadge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";

const recentInvoices = [
  { id: "INV-001", customer: "شركة النور للتجارة", amount: "45,000 ج.م", date: "2026-03-28", status: "paid", items: 12, type: "جملة", salesperson: "أحمد محمد" },
  { id: "INV-002", customer: "مؤسسة الأمل", amount: "128,500 ج.م", date: "2026-03-27", status: "partial", items: 25, type: "نصف جملة", salesperson: "محمود علي" },
  { id: "INV-003", customer: "محلات السلام", amount: "32,000 ج.م", date: "2026-03-26", status: "unpaid", items: 8, type: "قطاعي", salesperson: "أحمد محمد" },
  { id: "INV-004", customer: "شركة المستقبل", amount: "89,200 ج.م", date: "2026-03-25", status: "paid", items: 45, type: "جملة الجملة", salesperson: "خالد حسن" },
  { id: "INV-005", customer: "مصنع الإتقان", amount: "215,000 ج.م", date: "2026-03-24", status: "pending", items: 60, type: "ورش", salesperson: "محمود علي" },
];

const recentShipments = [
  { id: "SHP-001", supplier: "مورد صيني - Guangzhou", containers: 3, status: "shipped", origin: "الصين", eta: "2026-04-15", shippingCost: "8,500 USD", shippingType: "FOB" },
  { id: "SHP-002", supplier: "مورد تركي - Istanbul", containers: 1, status: "customs", origin: "تركيا", eta: "2026-04-02", shippingCost: "3,200 EUR", shippingType: "CIF" },
  { id: "SHP-003", supplier: "مورد هندي - Mumbai", containers: 2, status: "arrived", origin: "الهند", eta: "2026-03-28", shippingCost: "5,800 USD", shippingType: "EX WORK" },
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
  const [selectedInvoice, setSelectedInvoice] = useState<any>(null);
  const [selectedShipment, setSelectedShipment] = useState<any>(null);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="page-header">لوحة التحكم</h1>
        <p className="text-muted-foreground text-sm mt-1">نظرة عامة على النظام - أبناء محمد التمنه للاستيراد والتصدير</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard title="إجمالي المبيعات (الشهر)" value="1,250,000 ج.م" change="+12% من الشهر السابق" changeType="positive" icon={TrendingUp} iconColor="bg-success/10 text-success" onClick={() => navigate("/sales/invoices")} />
        <StatCard title="إجمالي المشتريات (الشهر)" value="890,000 ج.م" change="-5% من الشهر السابق" changeType="negative" icon={ShoppingCart} iconColor="bg-info/10 text-info" onClick={() => navigate("/purchases/invoices")} />
        <StatCard title="عدد الأصناف" value="3,456" change="234 صنف جديد" changeType="neutral" icon={Package} iconColor="bg-warning/10 text-warning" onClick={() => navigate("/warehouse/inventory")} />
        <StatCard title="العملاء النشطين" value="187" change="+8 عملاء جدد" changeType="positive" icon={Users} iconColor="bg-primary/10 text-primary" onClick={() => navigate("/sales/customers")} />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard title="رصيد الخزينة" value="2,340,000 ج.م" icon={DollarSign} iconColor="bg-success/10 text-success" onClick={() => navigate("/finance/treasury")} />
        <StatCard title="فواتير غير مدفوعة" value="32" change="بقيمة 456,000 ج.م" changeType="negative" icon={FileText} iconColor="bg-destructive/10 text-destructive" onClick={() => navigate("/sales/invoices")} />
        <StatCard title="شحنات قادمة" value="5" change="3 في الطريق" changeType="neutral" icon={Warehouse} iconColor="bg-info/10 text-info" onClick={() => navigate("/purchases/shipments")} />
        <StatCard title="الموظفين" value="45" icon={Users} iconColor="bg-primary/10 text-primary" onClick={() => navigate("/hr/employees")} />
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
            <DataTable columns={invoiceCols} data={recentInvoices} onRowClick={(row) => setSelectedInvoice(row)} />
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
            <DataTable columns={shipmentCols} data={recentShipments} onRowClick={(row) => setSelectedShipment(row)} />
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
  );
}
