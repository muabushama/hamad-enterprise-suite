import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { StatusBadge } from "@/components/StatusBadge";
import { StatCard } from "@/components/StatCard";
import { UserCheck, Clock, AlertTriangle } from "lucide-react";

const attendance = [
  { id: 1, name: "أحمد محمد", department: "المبيعات", checkIn: "08:05", checkOut: "17:00", status: "active", date: "2026-03-28" },
  { id: 2, name: "محمود حسن", department: "المخازن", checkIn: "08:30", checkOut: "17:15", status: "active", date: "2026-03-28" },
  { id: 3, name: "خالد أحمد", department: "المشتريات", checkIn: "09:15", checkOut: "-", status: "pending", date: "2026-03-28" },
  { id: 4, name: "سارة محمد", department: "المحاسبة", checkIn: "-", checkOut: "-", status: "inactive", date: "2026-03-28" },
];

const columns = [
  { key: "name", label: "الاسم" },
  { key: "department", label: "القسم" },
  { key: "date", label: "التاريخ" },
  { key: "checkIn", label: "الحضور" },
  { key: "checkOut", label: "الانصراف" },
  { key: "status", label: "الحالة", render: (v: string) => <StatusBadge status={v === "active" ? "active" : v === "pending" ? "pending" : "inactive"} /> },
];

export default function AttendancePage() {
  return (
    <div className="space-y-6">
      <PageHeader title="الحضور والانصراف" subtitle="تسجيل ومتابعة حضور وانصراف الموظفين" />
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard title="حاضرون اليوم" value="38" icon={UserCheck} iconColor="bg-success/10 text-success" />
        <StatCard title="متأخرون" value="3" icon={Clock} iconColor="bg-warning/10 text-warning" />
        <StatCard title="غائبون" value="4" icon={AlertTriangle} iconColor="bg-destructive/10 text-destructive" />
      </div>
      <DataTable columns={columns} data={attendance} />
    </div>
  );
}
