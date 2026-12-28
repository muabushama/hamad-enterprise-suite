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
import { loadEmployees } from "@/lib/employeesStorage";
import { employeesInOrgScope } from "@/lib/orgScope";
import { MindMapTree, type MindMapNodeData } from "@/components/MindMapTree";

function childrenOf(nodes: DepartmentNode[], parentId: string | null) {
  return nodes
    .filter((n) => n.parentId === parentId)
    .sort((a, b) => a.name.localeCompare(b.name, "ar"));
}

export default function DepartmentsPage() {
  const navigate = useNavigate();
  const [nodes, setNodes] = useState<DepartmentNode[]>(() => loadDepartments(DEFAULT_DEPARTMENTS));
  const employees = useMemo(() => loadEmployees([]), [nodes]);

  useEffect(() => {
    saveDepartments(nodes);
  }, [nodes]);

  const removeBranch = (id: string) => {
    const toDrop = new Set<string>();
    const stack = [id];
    while (stack.length) {
      const cur = stack.pop()!;
      if (toDrop.has(cur)) continue;
      toDrop.add(cur);
      for (const k of nodes.filter((n) => n.parentId === cur)) stack.push(k.id);
    }
    setNodes((prev) => prev.filter((n) => !toDrop.has(n.id)));
    toast.success("تم الحذف");
  };

  const mindRoots = useMemo(() => {
    const known = new Set(nodes.map((n) => n.id));
    const build = (node: DepartmentNode, depth: number): MindMapNodeData => {
      const kids = childrenOf(nodes, node.id);
      const isRoot = depth === 0;
      const staff = employeesInOrgScope({ departmentId: node.id }, employees, { departments: nodes });
      const names = staff.slice(0, 3).map((e) => e.name).join(" · ");
      return {
        id: node.id,
        title: node.name,
        subtitle: [
          isRoot ? "قسم أساسي" : "قسم فرعي",
          node.responsibilities ? node.responsibilities.slice(0, 48) : "",
          staff.length ? `${staff.length} موظف${names ? ` — ${names}` : ""}` : "بدون عمالة",
        ].filter(Boolean).join(" · "),
        badge: staff.length || kids.length || undefined,
        tone: isRoot ? "department" : "subdepartment",
        href: `/hr/employees?departmentId=${encodeURIComponent(node.id)}`,
        defaultExpanded: true,
        actions: (
          <div className="flex flex-wrap gap-1 justify-center">
            <Button type="button" variant="outline" size="sm" asChild>
              <Link to={`/hr/employees?departmentId=${encodeURIComponent(node.id)}`}>العمالة</Link>
            </Button>
            <Button type="button" variant="outline" size="sm" asChild>
              <Link to={`/hr/employees/departments/${node.id}/edit`}>تعديل</Link>
            </Button>
            <Button type="button" variant="secondary" size="sm" asChild>
              <Link to={`/hr/employees/departments/new?parentId=${encodeURIComponent(node.id)}`}>
                <Plus className="h-4 w-4 ml-1" />
                قسم فرعي
              </Link>
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="text-destructive"
              onClick={() => removeBranch(node.id)}
              title="حذف القسم وجميع فروعه"
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        ),
        children: kids.map((child) => build(child, depth + 1)),
      };
    };

    const roots = childrenOf(nodes, null);
    const orphans = nodes.filter((n) => n.parentId && !known.has(n.parentId));
    return [...roots, ...orphans].map((n) => build(n, n.parentId ? 1 : 0));
  }, [nodes, employees]);

  return (
    <div className="space-y-6 pb-10">
      <PageHeader
        title="هيكل الأقسام"
        subtitle="حدد الإدارات والأقسام ومسؤولياتها. عند فتح القسم تظهر العمالة التابعة له فقط."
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

      <MindMapTree
        roots={mindRoots}
        emptyMessage="لا توجد أقسام — أضف قسمًا أساسيًا"
        minHeight="56vh"
      />
    </div>
  );
}
