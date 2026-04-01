import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { StatusBadge } from "@/components/StatusBadge";

const tickets = [
  { id: "TKT-001", customer: "شركة النور", subject: "مشكلة في المنتج", priority: "عالية", assignedTo: "خدمة العملاء", date: "2026-03-28", status: "pending" },
  { id: "TKT-002", customer: "مؤسسة الأمل", subject: "تأخير في التسليم", priority: "متوسطة", assignedTo: "المخازن", date: "2026-03-27", status: "pending" },
  { id: "TKT-003", customer: "محلات السلام", subject: "طلب استبدال", priority: "منخفضة", assignedTo: "خدمة العملاء", date: "2026-03-25", status: "completed" },
];

const columns = [
  { key: "id", label: "رقم التذكرة" },
  { key: "customer", label: "العميل" },
  { key: "subject", label: "الموضوع" },
  { key: "priority", label: "الأولوية" },
  { key: "assignedTo", label: "مسند إلى" },
  { key: "date", label: "التاريخ" },
  { key: "status", label: "الحالة", render: (v: string) => <StatusBadge status={v} /> },
];

export default function SupportTicketsPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="خدمة العملاء" subtitle="إدارة شكاوى وطلبات العملاء" actionLabel="تذكرة جديدة" onAction={() => {}} />
      <DataTable columns={columns} data={tickets} />
    </div>
  );
}
