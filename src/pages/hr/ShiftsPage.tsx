import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, Pencil, Plus, Trash2 } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { toast } from "sonner";
import { printTable } from "@/lib/printUtils";
import { DEFAULT_SHIFTS, loadShifts, saveShifts, type WorkShift } from "@/lib/shiftsStorage";

export default function ShiftsPage() {
  const navigate = useNavigate();
  const [rows, setRows] = useState<WorkShift[]>(() => loadShifts(DEFAULT_SHIFTS));

  useEffect(() => {
    saveShifts(rows);
  }, [rows]);

  const remove = (id: string) => {
    setRows((prev) => prev.filter((x) => x.id !== id));
    toast.success("تم حذف الشيفت");
  };

  return (
    <div className="space-y-6 max-w-2xl mx-auto pb-10">
      <PageHeader
        title="الشيفتات"
        subtitle="تعريف أوقات الدوام؛ يُختار الشيفت لكل موظف من نموذج الموظف."
        actionLabel="شيفت جديد"
        onAction={() => navigate("/hr/employees/shifts/new")}
        onPrint={() =>
          printTable({
            title: "الشيفتات",
            columns: [
              { key: "name", label: "الاسم" },
              { key: "startTime", label: "من" },
              { key: "endTime", label: "إلى" },
            ],
            data: rows,
          })
        }
      />
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" asChild>
          <Link to="/hr/employees">
            <ArrowRight className="h-4 w-4 ml-1" />
            الموظفين
          </Link>
        </Button>
        <Button variant="outline" size="sm" asChild>
          <Link to="/hr/attendance">الحضور</Link>
        </Button>
      </div>
      <div className="space-y-3">
        {rows.map((s) => (
          <Card key={s.id}>
            <CardContent className="pt-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-medium">{s.name}</p>
                <p className="text-sm text-muted-foreground" dir="ltr">
                  {s.startTime} — {s.endTime}
                </p>
              </div>
              <div className="flex gap-1">
                <Button variant="outline" size="sm" asChild>
                  <Link to={`/hr/employees/shifts/${s.id}/edit`}>
                    <Pencil className="h-4 w-4 ml-1" />
                    تعديل
                  </Link>
                </Button>
                <Button variant="ghost" size="icon" className="text-destructive" type="button" onClick={() => remove(s.id)}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
      <Button variant="outline" asChild>
        <Link to="/hr/employees/shifts/new">
          <Plus className="h-4 w-4 ml-1" />
          إضافة شيفت (صفحة كاملة)
        </Link>
      </Button>
    </div>
  );
}
