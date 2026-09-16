import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, Pencil, Plus, Trash2 } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { toast } from "sonner";
import { printTable } from "@/lib/printUtils";
import {
  DEFAULT_WORK_LOCATIONS,
  loadWorkLocations,
  saveWorkLocations,
  type WorkLocation,
} from "@/lib/workLocationsStorage";

export default function WorkLocationsPage() {
  const navigate = useNavigate();
  const [rows, setRows] = useState<WorkLocation[]>(() => loadWorkLocations(DEFAULT_WORK_LOCATIONS));

  useEffect(() => {
    saveWorkLocations(rows);
  }, [rows]);

  return (
    <div className="space-y-6 max-w-3xl mx-auto">
      <PageHeader
        title="أماكن العمل والحضور"
        subtitle="مخازن، محلات، مكاتب — يختارها الموظف عند تسجيل الحضور"
        actionLabel="موقع جديد"
        onAction={() => navigate("/hr/locations/new")}
        onPrint={() =>
          printTable({
            title: "أماكن العمل والحضور",
            columns: [
              { key: "name", label: "الاسم" },
              { key: "kind", label: "النوع" },
              { key: "warehouseRef", label: "مرجع المخزن" },
            ],
            data: rows.map((s) => ({
              name: s.name,
              kind: s.kind === "warehouse" ? "مخزن" : s.kind === "shop" ? "محل" : s.kind === "office" ? "مكتب" : "أخرى",
              warehouseRef: s.warehouseRef || "—",
            })),
          })
        }
      />
      <Button variant="outline" size="sm" asChild>
        <Link to="/hr/employees">
          <ArrowRight className="h-4 w-4 ml-1" />
          الموظفين
        </Link>
      </Button>
      <div className="space-y-3">
        {rows.map((s) => (
          <Card key={s.id}>
            <CardContent className="pt-4 flex flex-wrap gap-3 items-center">
              <div className="flex-1 min-w-[14rem]">
                <p className="font-medium">{s.name}</p>
                <p className="text-xs text-muted-foreground">
                  النوع: {s.kind === "warehouse" ? "مخزن" : s.kind === "shop" ? "محل" : s.kind === "office" ? "مكتب" : "أخرى"}
                  {s.warehouseRef ? ` — مرجع مخزن: ${s.warehouseRef}` : ""}
                </p>
              </div>
              <Button variant="outline" size="sm" asChild>
                <Link to={`/hr/locations/${s.id}/edit`}>
                  <Pencil className="h-4 w-4 ml-1" />
                  تعديل
                </Link>
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="text-destructive"
                onClick={() => {
                  setRows((prev) => prev.filter((x) => x.id !== s.id));
                  toast.success("تم حذف الموقع");
                }}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </CardContent>
          </Card>
        ))}
      </div>
      <Button variant="outline" asChild>
        <Link to="/hr/locations/new">
        <Plus className="h-4 w-4 ml-1" />
        إضافة موقع
        </Link>
      </Button>
    </div>
  );
}
