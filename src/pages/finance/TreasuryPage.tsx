import { PageHeader } from "@/components/PageHeader";
import { StatCard } from "@/components/StatCard";
import { DataTable } from "@/components/DataTable";
import { DollarSign, TrendingUp, TrendingDown, ArrowUpLeft, ArrowDownLeft } from "lucide-react";

const transactions = [
  { id: "TXN-001", type: "وارد", description: "تحصيل فاتورة INV-001", amount: "45,000 ج.م", date: "2026-03-28", by: "أحمد محمد" },
  { id: "TXN-002", type: "صادر", description: "مصاريف شحن SHP-002", amount: "15,000 ج.م", date: "2026-03-27", by: "المحاسب" },
  { id: "TXN-003", type: "وارد", description: "تحصيل فاتورة INV-004", amount: "89,200 ج.م", date: "2026-03-26", by: "أحمد محمد" },
  { id: "TXN-004", type: "صادر", description: "إيجار مخزن", amount: "25,000 ج.م", date: "2026-03-25", by: "المحاسب" },
  { id: "TXN-005", type: "صادر", description: "رواتب مارس", amount: "180,000 ج.م", date: "2026-03-25", by: "المدير المالي" },
];

const columns = [
  { key: "id", label: "رقم العملية" },
  { key: "type", label: "النوع", render: (v: string) => (
    <span className={`flex items-center gap-1 font-medium ${v === "وارد" ? "text-success" : "text-destructive"}`}>
      {v === "وارد" ? <ArrowDownLeft className="h-4 w-4" /> : <ArrowUpLeft className="h-4 w-4" />}
      {v}
    </span>
  )},
  { key: "description", label: "الوصف" },
  { key: "amount", label: "المبلغ" },
  { key: "date", label: "التاريخ" },
  { key: "by", label: "بواسطة" },
];

export default function TreasuryPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="الخزينة" subtitle="إدارة الخزينة والتدفقات النقدية" actionLabel="عملية جديدة" onAction={() => {}} />
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard title="رصيد الخزينة" value="2,340,000 ج.م" icon={DollarSign} iconColor="bg-success/10 text-success" />
        <StatCard title="الوارد (الشهر)" value="850,000 ج.م" icon={TrendingUp} iconColor="bg-info/10 text-info" />
        <StatCard title="الصادر (الشهر)" value="420,000 ج.م" icon={TrendingDown} iconColor="bg-warning/10 text-warning" />
      </div>
      <DataTable columns={columns} data={transactions} />
    </div>
  );
}
