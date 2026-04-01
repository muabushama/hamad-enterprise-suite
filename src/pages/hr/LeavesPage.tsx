import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { StatusBadge } from "@/components/StatusBadge";

const leaves = [
  { id: 1, name: "أحمد محمد", type: "سنوية", from: "2026-04-01", to: "2026-04-05", days: 5, status: "pending" },
  { id: 2, name: "سارة محمد", type: "مرضية", from: "2026-03-28", to: "2026-03-29", days: 2, status: "completed" },
  { id: 3, name: "عمر حسين", type: "سنوية", from: "2026-04-10", to: "2026-04-15", days: 6, status: "pending" },
];

const columns = [
  { key: "name", label: "الموظف" },
  { key: "type", label: "نوع الإجازة" },
  { key: "from", label: "من" },
  { key: "to", label: "إلى" },
  { key: "days", label: "عدد الأيام" },
  { key: "status", label: "الحالة", render: (v: string) => <StatusBadge status={v} /> },
];

export default function LeavesPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="الإجازات" subtitle="إدارة إجازات الموظفين - سنوية / مرضية" actionLabel="طلب إجازة" onAction={() => {}} />
      <DataTable columns={columns} data={leaves} />
    </div>
  );
}
