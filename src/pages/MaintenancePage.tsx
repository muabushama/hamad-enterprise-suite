import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { StatusBadge } from "@/components/StatusBadge";

const maintenance = [
  { id: "MNT-001", asset: "سيارة نقل هيونداي", type: "صيانة دورية", cost: "3,200 ج.م", date: "2026-03-22", nextDate: "2026-06-22", status: "completed" },
  { id: "MNT-002", asset: "رافعة شوكية", type: "إصلاح طارئ", cost: "8,500 ج.م", date: "2026-03-20", nextDate: "-", status: "completed" },
  { id: "MNT-003", asset: "مكيفات المخزن", type: "صيانة دورية", cost: "2,000 ج.م", date: "2026-04-01", nextDate: "2026-07-01", status: "pending" },
];

const columns = [
  { key: "id", label: "رقم" },
  { key: "asset", label: "الأصل" },
  { key: "type", label: "نوع الصيانة" },
  { key: "cost", label: "التكلفة" },
  { key: "date", label: "التاريخ" },
  { key: "nextDate", label: "الصيانة القادمة" },
  { key: "status", label: "الحالة", render: (v: string) => <StatusBadge status={v} /> },
];

export default function MaintenancePage() {
  return (
    <div className="space-y-6">
      <PageHeader title="إدارة الصيانة" subtitle="جدولة ومتابعة صيانة الأصول والمعدات" actionLabel="طلب صيانة" onAction={() => {}} />
      <DataTable columns={columns} data={maintenance} />
    </div>
  );
}
