import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { StatusBadge } from "@/components/StatusBadge";

const dispatches = [
  { id: "DSP-001", date: "2026-03-28", invoice: "INV-001", items: 12, preparedBy: "سامي خالد", approvedBy: "المدير", status: "completed" },
  { id: "DSP-002", date: "2026-03-27", invoice: "INV-002", items: 8, preparedBy: "محمد أحمد", approvedBy: "المدير", status: "pending" },
];

const columns = [
  { key: "id", label: "رقم الإذن" },
  { key: "date", label: "التاريخ" },
  { key: "invoice", label: "رقم الفاتورة" },
  { key: "items", label: "عدد الأصناف" },
  { key: "preparedBy", label: "التجهيز بواسطة" },
  { key: "approvedBy", label: "الاعتماد" },
  { key: "status", label: "الحالة", render: (v: string) => <StatusBadge status={v} /> },
];

export default function DispatchPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="أذون الصرف" subtitle="إدارة أذون صرف البضاعة من المخزن" actionLabel="إذن صرف جديد" onAction={() => {}} />
      <DataTable columns={columns} data={dispatches} />
    </div>
  );
}
