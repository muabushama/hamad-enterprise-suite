import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { StatusBadge } from "@/components/StatusBadge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

const customs = [
  { id: "CUS-001", shipment: "SHP-002", customsDuty: "45,000 ج.م", taxes: "28,000 ج.م", form4: "مكتمل", importCard: "2.5%", otherFees: "5,000 ج.م", total: "78,000 ج.م", status: "pending" },
  { id: "CUS-002", shipment: "SHP-003", customsDuty: "62,000 ج.م", taxes: "38,000 ج.م", form4: "مكتمل", importCard: "2.5%", otherFees: "8,000 ج.م", total: "108,000 ج.م", status: "completed" },
];

const columns = [
  { key: "id", label: "رقم الإفراج" },
  { key: "shipment", label: "رقم الشحنة" },
  { key: "customsDuty", label: "الرسوم الجمركية" },
  { key: "taxes", label: "الضرائب" },
  { key: "form4", label: "نموذج 4" },
  { key: "importCard", label: "نسبة البطاقة الاستيرادية" },
  { key: "otherFees", label: "مصاريف أخرى" },
  { key: "total", label: "الإجمالي" },
  { key: "status", label: "الحالة", render: (v: string) => <StatusBadge status={v} /> },
];

export default function CustomsPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="الجمارك والإفراج" subtitle="إدارة الإفراج الجمركي والضرائب ونموذج 4" actionLabel="إفراج جديد" onAction={() => {}} />
      <DataTable columns={columns} data={customs} />
    </div>
  );
}
