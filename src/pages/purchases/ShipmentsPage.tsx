import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { StatusBadge } from "@/components/StatusBadge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatCard } from "@/components/StatCard";
import { Boxes, Ship, FileCheck } from "lucide-react";

const shipments = [
  { id: "SHP-001", supplier: "Guangzhou Trading", origin: "الصين", containers: 3, currency: "USD", shippingCost: "8,500", status: "shipped", eta: "2026-04-15" },
  { id: "SHP-002", supplier: "Istanbul Metals", origin: "تركيا", containers: 1, currency: "EUR", shippingCost: "3,200", status: "customs", eta: "2026-04-02" },
  { id: "SHP-003", supplier: "Mumbai Exports", origin: "الهند", containers: 2, currency: "USD", shippingCost: "5,800", status: "arrived", eta: "2026-03-28" },
];

const columns = [
  { key: "id", label: "رقم الشحنة" },
  { key: "supplier", label: "المورد" },
  { key: "origin", label: "بلد المنشأ" },
  { key: "containers", label: "عدد الحاويات" },
  { key: "shippingCost", label: "تكلفة الشحن" },
  { key: "currency", label: "العملة" },
  { key: "eta", label: "تاريخ الوصول المتوقع" },
  { key: "status", label: "الحالة", render: (v: string) => <StatusBadge status={v} /> },
];

export default function ShipmentsPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="الشحنات" subtitle="تتبع وإدارة الشحنات الواردة" actionLabel="شحنة جديدة" onAction={() => {}} />
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard title="شحنات في الطريق" value="3" icon={Ship} iconColor="bg-info/10 text-info" />
        <StatCard title="بالجمارك" value="1" icon={FileCheck} iconColor="bg-warning/10 text-warning" />
        <StatCard title="إجمالي الحاويات" value="6" icon={Boxes} iconColor="bg-primary/10 text-primary" />
      </div>
      <DataTable columns={columns} data={shipments} />
    </div>
  );
}
