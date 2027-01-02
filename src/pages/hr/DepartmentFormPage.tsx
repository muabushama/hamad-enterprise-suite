import { useEffect, useMemo, useState } from "react";
import { Link, useMatch, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FormCard } from "@/components/FormCard";
import { Checkbox } from "@/components/ui/checkbox";
import { ScrollArea } from "@/components/ui/scroll-area";
import { toast } from "sonner";
import {
  DEFAULT_DEPARTMENTS,
  loadDepartments,
  saveDepartments,
  flattenForSelect,
  type DepartmentNode,
} from "@/lib/departmentsStorage";
import {
  DEFAULT_EMPLOYEES,
  loadEmployees,
  saveEmployees,
  type StoredEmployee,
} from "@/lib/employeesStorage";

function newDeptId() {
  return `dept-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function descendantIds(nodes: DepartmentNode[], rootId: string): Set<string> {
  const out = new Set<string>();
  const stack = [rootId];
  while (stack.length) {
    const id = stack.pop()!;
    const kids = nodes.filter((n) => n.parentId === id);
    for (const k of kids) {
      if (!out.has(k.id)) {
        out.add(k.id);
        stack.push(k.id);
      }
    }
  }
  return out;
}

export default function DepartmentFormPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const parentFromUrl = searchParams.get("parentId") || "";

  const isNew = !!useMatch({ path: "/hr/employees/departments/new", end: true });
  const editMatch = useMatch({ path: "/hr/employees/departments/:deptId/edit", end: true });
  const deptId = editMatch?.params.deptId;

  const [name, setName] = useState("");
  const [responsibilities, setResponsibilities] = useState("");
  const [parentId, setParentId] = useState<string | null>(null);
  const [memberIds, setMemberIds] = useState<string[]>([]);
  const [ready, setReady] = useState(false);
  const [employees] = useState(() => loadEmployees(DEFAULT_EMPLOYEES));

  const blockedParentIds = useMemo(() => {
    if (!deptId) return new Set<string>();
    const all = loadDepartments(DEFAULT_DEPARTMENTS);
    const d = new Set<string>([deptId]);
    for (const x of descendantIds(all, deptId)) d.add(x);
    return d;
  }, [deptId]);

  const parentOptions = useMemo(() => {
    const all = loadDepartments(DEFAULT_DEPARTMENTS);
    return flattenForSelect(all).filter((o) => !blockedParentIds.has(o.id));
  }, [blockedParentIds]);

  useEffect(() => {
    const all = loadDepartments(DEFAULT_DEPARTMENTS);
    if (isNew) {
      setName("");
      setResponsibilities("");
      setParentId(parentFromUrl && all.some((n) => n.id === parentFromUrl) ? parentFromUrl : null);
      setMemberIds([]);
      setReady(true);
      return;
    }
    if (!deptId) {
      setReady(false);
      return;
    }
    const row = all.find((n) => n.id === deptId);
    if (!row) {
      toast.error("القسم غير موجود");
      navigate("/hr/employees/departments", { replace: true });
      return;
    }
    setName(row.name);
    setResponsibilities(row.responsibilities || "");
    setParentId(row.parentId);
    const emps = loadEmployees(DEFAULT_EMPLOYEES);
    setMemberIds(
      emps.filter((e) => e.departmentId === deptId || e.department === row.name).map((e) => e.id)
    );
    setReady(true);
  }, [isNew, deptId, navigate, parentFromUrl]);

  const handleSave = async () => {
    if (!name.trim()) {
      toast.error("أدخل اسم القسم");
      return;
    }
    const all = loadDepartments(DEFAULT_DEPARTMENTS);
    let savedId = deptId;
    if (isNew) {
      savedId = newDeptId();
      saveDepartments([...all, { id: savedId, name: name.trim(), parentId: parentId || null, responsibilities: responsibilities.trim() || undefined }]);
      toast.success("تم إضافة القسم");
    } else if (deptId) {
      let nextParent = parentId;
      if (nextParent === deptId) nextParent = null;
      saveDepartments(
        all.map((n) => (n.id === deptId ? { ...n, name: name.trim(), parentId: nextParent, responsibilities: responsibilities.trim() || undefined } : n))
      );
      toast.success("تم حفظ القسم");
    }

    if (savedId) {
      const emps = loadEmployees(DEFAULT_EMPLOYEES);
      const memberSet = new Set(memberIds);
      const nextEmps: StoredEmployee[] = emps.map((e) => {
        const wasIn = e.departmentId === savedId || e.department === name.trim();
        const nowIn = memberSet.has(e.id);
        if (nowIn) {
          return { ...e, departmentId: savedId!, department: name.trim() };
        }
        if (wasIn && !nowIn) {
          return { ...e, departmentId: undefined, department: "" };
        }
        return e;
      });
      const ok = await saveEmployees(nextEmps);
      if (!ok) {
        toast.error("تم حفظ القسم لكن تحديث الموظفين فشل");
        return;
      }
    }

    navigate("/hr/employees/departments");
  };

  if (!ready) {
    return <div className="py-16 text-center text-muted-foreground text-sm">جاري التحميل…</div>;
  }

  return (
    <div className="space-y-6 max-w-lg mx-auto pb-10">
      <Button variant="outline" size="sm" asChild>
        <Link to="/hr/employees/departments">
          <ArrowRight className="h-4 w-4 ml-1" />
          رجوع لهيكل الأقسام
        </Link>
      </Button>
      <div>
        <h1 className="text-2xl font-bold tracking-tight">
          {isNew ? (parentId ? "قسم فرعي جديد" : "قسم أساسي جديد") : "تعديل القسم"}
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          أضف القسم ثم عيّن العاملين عليه.
        </p>
      </div>
      <FormCard title="البيانات">
          <div>
            <Label>اسم القسم</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div>
            <Label>المسؤوليات التابعة</Label>
            <Textarea
              rows={3}
              value={responsibilities}
              onChange={(e) => setResponsibilities(e.target.value)}
              placeholder="مثال: استلام البضاعة، جرد المخزن، حركة الأذون"
            />
          </div>
          <div>
            <Label>القسم الأساسي (اختياري)</Label>
            <Select
              value={parentId ?? "__root__"}
              onValueChange={(v) => setParentId(v === "__root__" ? null : v)}
            >
              <SelectTrigger>
                <SelectValue placeholder="قسم أساسي" />
              </SelectTrigger>
              <SelectContent className="max-h-72">
                <SelectItem value="__root__">— قسم أساسي (بدون تابع) —</SelectItem>
                {parentOptions.map((o) => (
                  <SelectItem key={o.id} value={o.id}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>العاملون على القسم</Label>
            <ScrollArea className="h-52 rounded-md border p-3 mt-1">
              <div className="space-y-2">
                {employees.map((e) => (
                  <label key={e.id} className="flex items-center gap-2 text-sm cursor-pointer">
                    <Checkbox
                      checked={memberIds.includes(e.id)}
                      onCheckedChange={(c) => {
                        const on = c === true;
                        setMemberIds((prev) =>
                          on ? [...new Set([...prev, e.id])] : prev.filter((x) => x !== e.id)
                        );
                      }}
                    />
                    <span>
                      {e.name}
                      {e.position ? ` — ${e.position}` : ""}
                    </span>
                  </label>
                ))}
              </div>
            </ScrollArea>
          </div>
          <Button onClick={handleSave}>حفظ</Button>
      </FormCard>
    </div>
  );
}
