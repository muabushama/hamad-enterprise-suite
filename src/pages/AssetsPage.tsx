import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { StatusBadge } from "@/components/StatusBadge";

const assets = [
  { id: "AST-001", name: "سيارة نقل هيونداي", category: "سيارات", value: "450,000 ج.م", purchaseDate: "2024-01-15", depreciation: "90,000 ج.م", status: "active" },
  { id: "AST-002", name: "رافعة شوكية", category: "معدات", value: "280,000 ج.م", purchaseDate: "2023-06-01", depreciation: "70,000 ج.م", status: "active" },
  { id: "AST-003", name: "أجهزة كمبيوتر (10)", category: "أجهزة", value: "150,000 ج.م", purchaseDate: "2025-01-01", depreciation: "30,000 ج.م", status: "active" },
];

const columns = [
  { key: "id", label: "كود" },
  { key: "name", label: "الأصل" },
  { key: "category", label: "التصنيف" },
  { key: "value", label: "القيمة" },
  { key: "purchaseDate", label: "تاريخ الشراء" },
  { key: "depreciation", label: "الإهلاك" },
  { key: "status", label: "الحالة", render: (v: string) => <StatusBadge status={v} /> },
];

export default function AssetsPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="الأصول الثابتة" subtitle="إدارة الأصول الثابتة والإهلاك" actionLabel="أصل جديد" onAction={() => {}} />
      <DataTable columns={columns} data={assets} />
    </div>
  );
}
