import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { StatCard } from "@/components/StatCard";
import { Building2, DollarSign, TrendingUp } from "lucide-react";

const properties = [
  { id: "RE-001", name: "مخزن رئيسي - المنطقة الصناعية", type: "مخزن", rent: "25,000 ج.م/شهر", area: "500 م²", status: "مستأجر" },
  { id: "RE-002", name: "مكتب إداري - وسط البلد", type: "مكتب", rent: "15,000 ج.م/شهر", area: "150 م²", status: "مستأجر" },
  { id: "RE-003", name: "مخزن فرعي - العاشر", type: "مخزن", rent: "18,000 ج.م/شهر", area: "350 م²", status: "ملك" },
];

const columns = [
  { key: "id", label: "كود" },
  { key: "name", label: "الاسم" },
  { key: "type", label: "النوع" },
  { key: "area", label: "المساحة" },
  { key: "rent", label: "الإيجار" },
  { key: "status", label: "الحالة" },
];

export default function RealEstatePage() {
  return (
    <div className="space-y-6">
      <PageHeader title="إدارة العقارات" subtitle="إدارة العقارات والمخازن والمصاريف المرتبطة" actionLabel="عقار جديد" onAction={() => {}} />
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard title="إجمالي العقارات" value="3" icon={Building2} iconColor="bg-primary/10 text-primary" />
        <StatCard title="إجمالي الإيجارات" value="58,000 ج.م/شهر" icon={DollarSign} iconColor="bg-warning/10 text-warning" />
        <StatCard title="المساحة الإجمالية" value="1,000 م²" icon={TrendingUp} iconColor="bg-info/10 text-info" />
      </div>
      <DataTable columns={columns} data={properties} />
    </div>
  );
}
