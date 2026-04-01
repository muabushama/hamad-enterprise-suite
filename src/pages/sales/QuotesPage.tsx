import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { StatusBadge } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { Eye } from "lucide-react";

const quotes = [
  { id: "Q-001", customer: "شركة النور", amount: "95,000 ج.م", date: "2026-03-28", validUntil: "2026-04-15", status: "pending" },
  { id: "Q-002", customer: "مؤسسة الأمل", amount: "250,000 ج.م", date: "2026-03-25", validUntil: "2026-04-10", status: "completed" },
  { id: "Q-003", customer: "محلات السلام", amount: "18,000 ج.م", date: "2026-03-20", validUntil: "2026-04-05", status: "cancelled" },
];

const columns = [
  { key: "id", label: "رقم العرض" },
  { key: "customer", label: "العميل" },
  { key: "amount", label: "المبلغ" },
  { key: "date", label: "التاريخ" },
  { key: "validUntil", label: "صالح حتى" },
  { key: "status", label: "الحالة", render: (v: string) => <StatusBadge status={v} /> },
  { key: "actions", label: "إجراءات", render: () => <Button variant="ghost" size="icon" className="h-8 w-8"><Eye className="h-4 w-4" /></Button> },
];

export default function QuotesPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="عروض الأسعار" subtitle="إدارة عروض الأسعار المقدمة للعملاء" actionLabel="عرض سعر جديد" onAction={() => {}} />
      <DataTable columns={columns} data={quotes} />
    </div>
  );
}
