import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { StatusBadge } from "@/components/StatusBadge";

const returns = [
  { id: "RET-001", invoice: "INV-002", customer: "مؤسسة الأمل", amount: "5,000 ج.م", date: "2026-03-28", reason: "عيب صناعة", status: "completed" },
  { id: "RET-002", invoice: "INV-004", customer: "شركة المستقبل", amount: "12,000 ج.م", date: "2026-03-25", reason: "خطأ في الطلب", status: "pending" },
];

const columns = [
  { key: "id", label: "رقم المرتجع" },
  { key: "invoice", label: "رقم الفاتورة" },
  { key: "customer", label: "العميل" },
  { key: "amount", label: "المبلغ" },
  { key: "reason", label: "السبب" },
  { key: "date", label: "التاريخ" },
  { key: "status", label: "الحالة", render: (v: string) => <StatusBadge status={v} /> },
];

export default function ReturnsPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="المرتجعات" subtitle="إدارة مرتجعات المبيعات" actionLabel="مرتجع جديد" onAction={() => {}} />
      <DataTable columns={columns} data={returns} />
    </div>
  );
}
