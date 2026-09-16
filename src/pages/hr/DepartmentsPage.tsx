import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, Plus, Trash2 } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { printTable } from "@/lib/printUtils";
import {
  DEFAULT_DEPARTMENTS,
  loadDepartments,
  saveDepartments,
  type DepartmentNode,
} from "@/lib/departmentsStorage";

export default function DepartmentsPage() {
  const navigate = useNavigate();
  const [nodes, setNodes] = useState<DepartmentNode[]>(() => loadDepartments(DEFAULT_DEPARTMENTS));

  useEffect(() => {
    saveDepartments(nodes);
  }, [nodes]);

  const byParent = useMemo(() => {
    const m = new Map<string | null, DepartmentNode[]>();
    for (const n of nodes) {
      const k = n.parentId;
      if (!m.has(k)) m.set(k, []);
      m.get(k)!.push(n);
    }
    for (const arr of m.values()) {
      arr.sort((a, b) => a.name.localeCompare(b.name, "ar"));
    }
    return m;
  }, [nodes]);

  const removeBranch = (id: string) => {
    const toDrop = new Set<string>();
    const stack = [id];
    while (stack.length) {
      const cur = stack.pop()!;
      if (toDrop.has(cur)) continue;
      toDrop.add(cur);
      const kids = nodes.filter((n) => n.parentId === cur);
      for (const k of kids) stack.push(k.id);
    }
    setNodes((prev) => prev.filter((n) => !toDrop.has(n.id)));
    toast.success("تم الحذف");
  };

  const renderLevel = (parentId: string | null, depth: number) => {
    const list = byParent.get(parentId) ?? [];
    return (
      <ul className={depth ? "mr-4 mt-2 space-y-2 border-r border-border pr-3" : "space-y-3"}>
        {list.map((n) => (
          <li key={n.id} className="rounded-lg border bg-card p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-medium min-w-0">{n.name}</p>
              <div className="flex flex-wrap gap-1 shrink-0">
                <Button type="button" variant="outline" size="sm" asChild>
                  <Link to={`/hr/employees/departments/${n.id}/edit`}>تعديل</Link>
                </Button>
                <Button type="button" variant="secondary" size="sm" asChild>
                  <Link to={`/hr/employees/departments/new?parentId=${encodeURIComponent(n.id)}`}>
                    <Plus className="h-4 w-4 ml-1" />
                    قسم فرعي
                  </Link>
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="text-destructive"
                  onClick={() => removeBranch(n.id)}
                  title="حذف القسم وجميع فروعه"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </div>
            {renderLevel(n.id, depth + 1)}
          </li>
        ))}
      </ul>
    );
  };

  return (
    <div className="space-y-6 pb-10">
      <PageHeader
        title="هيكل الأقسام"
        subtitle="القسم الأساسي والقسم الفرعي — الإضافة والتعديل في صفحة كاملة."
        actionLabel="قسم أساسي جديد"
        onAction={() => navigate("/hr/employees/departments/new")}
        onPrint={() =>
          printTable({
            title: "هيكل الأقسام",
            columns: [
              { key: "name", label: "الاسم" },
              { key: "parent", label: "القسم الأساسي" },
            ],
            data: nodes.map((n) => ({
              name: n.name,
              parent: nodes.find((p) => p.id === n.parentId)?.name || "—",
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
      </div>
      {renderLevel(null, 0)}
      {nodes.length === 0 && (
        <p className="text-sm text-muted-foreground text-center py-8 border border-dashed rounded-lg">
          لا توجد أقسام — أضف قسمًا أساسيًا
        </p>
      )}
      <Button variant="outline" onClick={() => navigate("/hr/employees/departments/new")}>
        <Plus className="h-4 w-4 ml-1" />
        إضافة قسم أساسي (صفحة كاملة)
      </Button>
    </div>
  );
}
