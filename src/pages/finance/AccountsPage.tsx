import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";

const accounts = [
  { id: "ACC-001", name: "الصندوق", type: "أصول متداولة", balance: "2,340,000 ج.م", lastUpdate: "2026-03-28" },
  { id: "ACC-002", name: "البنك الأهلي", type: "أصول متداولة", balance: "5,200,000 ج.م", lastUpdate: "2026-03-28" },
  { id: "ACC-003", name: "العملاء", type: "مدينون", balance: "1,850,000 ج.م", lastUpdate: "2026-03-28" },
  { id: "ACC-004", name: "الموردين", type: "دائنون", balance: "980,000 ج.م", lastUpdate: "2026-03-28" },
  { id: "ACC-005", name: "المخزون", type: "أصول متداولة", balance: "3,400,000 ج.م", lastUpdate: "2026-03-28" },
];

const columns = [
  { key: "id", label: "رقم الحساب" },
  { key: "name", label: "اسم الحساب" },
  { key: "type", label: "النوع" },
  { key: "balance", label: "الرصيد" },
  { key: "lastUpdate", label: "آخر تحديث" },
];

export default function AccountsPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="الحسابات" subtitle="شجرة الحسابات والأرصدة" actionLabel="حساب جديد" onAction={() => {}} />
      <DataTable columns={columns} data={accounts} />
    </div>
  );
}
