import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";

const payroll = [
  { id: "EMP-001", name: "أحمد محمد", baseSalary: "8,000", incentives: "1,500", deductions: "500", tax: "450", insurance: "320", net: "8,230" },
  { id: "EMP-002", name: "محمود حسن", baseSalary: "7,500", incentives: "1,000", deductions: "200", tax: "380", insurance: "300", net: "7,620" },
  { id: "EMP-003", name: "خالد أحمد", baseSalary: "9,000", incentives: "2,000", deductions: "0", tax: "550", insurance: "360", net: "10,090" },
  { id: "EMP-004", name: "سارة محمد", baseSalary: "8,500", incentives: "1,200", deductions: "300", tax: "470", insurance: "340", net: "8,590" },
];

const columns = [
  { key: "id", label: "الكود" },
  { key: "name", label: "الاسم" },
  { key: "baseSalary", label: "الراتب الأساسي" },
  { key: "incentives", label: "الحوافز" },
  { key: "deductions", label: "الخصومات" },
  { key: "tax", label: "الضرائب" },
  { key: "insurance", label: "التأمين" },
  { key: "net", label: "صافي الراتب (ج.م)" },
];

export default function PayrollPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="الرواتب" subtitle="حساب وإدارة رواتب الموظفين - الخصومات والحوافز والضرائب" />
      <DataTable columns={columns} data={payroll} />
    </div>
  );
}
