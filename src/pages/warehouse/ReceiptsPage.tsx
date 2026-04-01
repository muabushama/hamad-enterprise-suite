import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { StatusBadge } from "@/components/StatusBadge";

const receipts = [
  { id: "REC-001", date: "2026-03-28", supplier: "Guangzhou Trading", items: 5, receivedBy: "محمد أحمد", warehouseManager: "خالد إبراهيم", status: "completed" },
  { id: "REC-002", date: "2026-03-25", supplier: "Istanbul Metals", items: 3, receivedBy: "علي حسن", warehouseManager: "خالد إبراهيم", status: "pending" },
];

const columns = [
  { key: "id", label: "رقم الإذن" },
  { key: "date", label: "التاريخ" },
  { key: "supplier", label: "المورد" },
  { key: "items", label: "عدد الأصناف" },
  { key: "receivedBy", label: "مستلم البضاعة" },
  { key: "warehouseManager", label: "مسؤول المخزن" },
  { key: "status", label: "الحالة", render: (v: string) => <StatusBadge status={v} /> },
];

export default function ReceiptsPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="أذون الاستلام" subtitle="إدارة أذون استلام البضاعة بالمخزن" actionLabel="إذن استلام جديد" onAction={() => {}} />
      <DataTable columns={columns} data={receipts} />
    </div>
  );
}
