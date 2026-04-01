import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";

const expenses = [
  { id: "EXP-001", category: "إيجارات", description: "إيجار مخزن رئيسي", amount: "25,000 ج.م", date: "2026-03-25", by: "المحاسب" },
  { id: "EXP-002", category: "رواتب", description: "رواتب شهر مارس", amount: "180,000 ج.م", date: "2026-03-25", by: "المدير المالي" },
  { id: "EXP-003", category: "نقل", description: "مصاريف نقل بضاعة", amount: "8,500 ج.م", date: "2026-03-24", by: "المحاسب" },
  { id: "EXP-004", category: "صيانة", description: "صيانة سيارة نقل", amount: "3,200 ج.م", date: "2026-03-22", by: "المحاسب" },
];

const columns = [
  { key: "id", label: "رقم" },
  { key: "category", label: "التصنيف" },
  { key: "description", label: "الوصف" },
  { key: "amount", label: "المبلغ" },
  { key: "date", label: "التاريخ" },
  { key: "by", label: "بواسطة" },
];

export default function ExpensesPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="المصروفات" subtitle="إدارة المصروفات العامة والتشغيلية" actionLabel="مصروف جديد" onAction={() => {}} />
      <DataTable columns={columns} data={expenses} />
    </div>
  );
}
