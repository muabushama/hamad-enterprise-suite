import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";

const transfers = [
  { id: "TRF-001", item: "محرك كهربائي 5HP", from: "الدور 1 - باكية A-01", to: "الدور 3 - باكية C-05", qty: 10, date: "2026-03-28", by: "محمد أحمد" },
  { id: "TRF-002", item: "كابل نحاس 16mm", from: "الدور 3 - باكية C-02", to: "الدور 1 - باكية A-10", qty: 100, date: "2026-03-27", by: "علي حسن" },
];

const columns = [
  { key: "id", label: "رقم النقل" },
  { key: "item", label: "الصنف" },
  { key: "from", label: "من" },
  { key: "to", label: "إلى" },
  { key: "qty", label: "الكمية" },
  { key: "date", label: "التاريخ" },
  { key: "by", label: "بواسطة" },
];

export default function TransferPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="نقل البضاعة" subtitle="نقل البضاعة بين الأدوار والباكيات داخل المخزن" actionLabel="نقل جديد" onAction={() => {}} />
      <DataTable columns={columns} data={transfers} />
    </div>
  );
}
