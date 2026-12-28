import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, Pencil, Plus, Trash2 } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { printTable } from "@/lib/printUtils";
import {
  DEFAULT_WORK_LOCATIONS,
  loadWorkLocations,
  saveWorkLocations,
  workLocationKindLabel,
  type WorkLocation,
} from "@/lib/workLocationsStorage";
import { loadActivityBranches } from "@/lib/activityBranchesStorage";
import { DEFAULT_DEPARTMENTS, loadDepartments } from "@/lib/departmentsStorage";
import { loadEmployees } from "@/lib/employeesStorage";
import { loadWarehouses } from "@/lib/warehouses";
import { employeesInOrgScope, inventoryForWorkLocation } from "@/lib/orgScope";

export default function WorkLocationsPage() {
  const navigate = useNavigate();
  const [rows, setRows] = useState<WorkLocation[]>(() => loadWorkLocations(DEFAULT_WORK_LOCATIONS));
  const branches = useMemo(() => loadActivityBranches(), []);
  const departments = useMemo(() => loadDepartments(DEFAULT_DEPARTMENTS), []);
  const employees = useMemo(() => loadEmployees([]), [rows]);
  const warehouses = useMemo(() => loadWarehouses(), []);

  useEffect(() => {
    saveWorkLocations(rows);
  }, [rows]);

  const grouped = useMemo(() => {
    const byBranch = new Map<string, WorkLocation[]>();
    for (const loc of rows) {
      const key = loc.activityBranchId || "__none__";
      if (!byBranch.has(key)) byBranch.set(key, []);
      byBranch.get(key)!.push(loc);
    }
    const ordered = branches
      .map((b) => ({ branch: b, locations: byBranch.get(b.id) || [] }))
      .filter((g) => g.locations.length > 0);
    const orphans = byBranch.get("__none__") || [];
    if (orphans.length) ordered.push({ branch: { id: "", code: "—", name: "بدون فرع نشاط", location: "", isActive: true, warehouseIds: [] }, locations: orphans });
    return ordered;
  }, [rows, branches]);

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <PageHeader
        title="أماكن العمل"
        subtitle="سكّن كل مكتب أو محل تحت فرع النشاط، واربط المخزن من شاشة المخازن. عند فتح المكان تظهر العمالة والمستلزمات التابعة له فقط."
        actionLabel="مكان عمل جديد"
        onAction={() => navigate("/hr/locations/new")}
        onPrint={() =>
          printTable({
            title: "أماكن العمل والحضور",
            columns: [
              { key: "name", label: "الاسم" },
              { key: "kind", label: "النوع" },
              { key: "branch", label: "فرع النشاط" },
              { key: "warehouseRef", label: "المخزن" },
            ],
            data: rows.map((s) => ({
              name: s.name,
              kind: workLocationKindLabel(s.kind),
              branch: branches.find((b) => b.id === s.activityBranchId)?.name || "—",
              warehouseRef: s.warehouseRef || warehouses.find((w) => w.id === s.warehouseId)?.name || "—",
            })),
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
          <Link to="/warehouse/branches">فروع النشاط</Link>
        </Button>
        <Button variant="outline" size="sm" asChild>
          <Link to="/warehouse/management">إدارة المخازن</Link>
        </Button>
      </div>

      {grouped.length === 0 ? (
        <p className="text-sm text-muted-foreground">لا توجد أماكن عمل — أضف مكاناً وسكّنه تحت فرع النشاط.</p>
      ) : (
        grouped.map(({ branch, locations }) => (
          <div key={branch.id || "none"} className="space-y-3">
            <h2 className="text-base font-semibold">
              {branch.id ? `${branch.code} — ${branch.name}` : branch.name}
            </h2>
            {locations.map((s) => {
              const staff = employeesInOrgScope(
                { workLocationId: s.id },
                employees,
                { locations: rows, departments, warehouses },
              );
              const stock = s.kind === "warehouse" || s.warehouseId ? inventoryForWorkLocation(s) : [];
              const dept = departments.find((d) => d.id === s.departmentId);
              const wh = warehouses.find((w) => w.id === s.warehouseId);
              return (
                <Card key={s.id}>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-base flex flex-wrap items-center gap-2">
                      {s.name}
                      <Badge variant="secondary">{workLocationKindLabel(s.kind)}</Badge>
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <p className="text-xs text-muted-foreground">
                      {dept ? `القسم: ${dept.name}` : "بدون قسم"}
                      {wh ? ` — المخزن: ${wh.code} · ${wh.name}` : s.warehouseRef ? ` — مرجع: ${s.warehouseRef}` : ""}
                    </p>
                    <div>
                      <p className="text-sm font-medium mb-1">العمالة التابعة فقط</p>
                      {staff.length === 0 ? (
                        <p className="text-xs text-muted-foreground">لا يوجد موظف مسكّن هنا</p>
                      ) : (
                        <ul className="text-sm space-y-1">
                          {staff.map((e) => (
                            <li key={e.id}>
                              <Link className="text-primary underline" to={`/hr/employees/${e.id}`}>
                                {e.name}
                              </Link>
                              {e.position ? ` — ${e.position}` : ""}
                            </li>
                          ))}
                        </ul>
                      )}
                      <Button variant="link" className="px-0 h-auto text-xs" asChild>
                        <Link to={`/hr/employees?locationId=${encodeURIComponent(s.id)}`}>عرض في قائمة الموظفين</Link>
                      </Button>
                    </div>
                    {(s.kind === "warehouse" || s.warehouseId) && (
                      <div>
                        <p className="text-sm font-medium mb-1">مستلزمات المخزن التابعة فقط</p>
                        {stock.length === 0 ? (
                          <p className="text-xs text-muted-foreground">لا أصناف مربوطة بهذا المخزن</p>
                        ) : (
                          <ul className="text-sm space-y-1">
                            {stock.slice(0, 8).map((item) => (
                              <li key={item.id}>
                                {item.name} — {item.qty} {item.unit}
                              </li>
                            ))}
                            {stock.length > 8 ? <li className="text-muted-foreground">… و{stock.length - 8} أصناف</li> : null}
                          </ul>
                        )}
                      </div>
                    )}
                    <div className="flex flex-wrap gap-2">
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
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        ))
      )}
      <Button variant="outline" asChild>
        <Link to="/hr/locations/new">
          <Plus className="h-4 w-4 ml-1" />
          إضافة مكان عمل
        </Link>
      </Button>
    </div>
  );
}
