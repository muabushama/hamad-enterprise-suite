import { useEffect, useMemo, useState } from "react";
import { Navigate } from "react-router-dom";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/PageHeader";
import { FormCard } from "@/components/FormCard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAuth } from "@/hooks/useAuth";
import type { TaskBehavior } from "@/lib/hrTasksStorage";
import { MindMapTree, type MindMapNodeData } from "@/components/MindMapTree";
import {
  loadTaskCategories,
  saveTaskCategories,
  nextTaskCategoryId,
  TASK_BEHAVIOR_LABELS,
  TASK_CATEGORIES_CHANGED_EVENT,
  childrenOfTaskCategory,
  dropTaskCategoryBranch,
  descendantTaskCategoryIds,
  flattenTaskCategoriesForSelect,
  type TaskCategoryRow,
} from "@/lib/taskCategoriesStorage";

export default function TaskCategoriesPage() {
  const { isAdmin, isHrStaff, isEmployeePortal } = useAuth();
  const [rows, setRows] = useState<TaskCategoryRow[]>(() => loadTaskCategories());
  const [editId, setEditId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [behavior, setBehavior] = useState<TaskBehavior>("general");
  const [active, setActive] = useState(true);
  const [parentId, setParentId] = useState<string | null>(null);

  useEffect(() => {
    const reload = () => setRows(loadTaskCategories());
    window.addEventListener(TASK_CATEGORIES_CHANGED_EVENT, reload);
    window.addEventListener("erp-cloud-data-updated", reload);
    return () => {
      window.removeEventListener(TASK_CATEGORIES_CHANGED_EVENT, reload);
      window.removeEventListener("erp-cloud-data-updated", reload);
    };
  }, []);

  if (isEmployeePortal || !(isAdmin || isHrStaff)) return <Navigate to="/hr/tasks" replace />;

  const blockedParentIds = useMemo(() => {
    if (!editId) return new Set<string>();
    return descendantTaskCategoryIds(rows, editId);
  }, [editId, rows]);

  const parentOptions = useMemo(
    () => flattenTaskCategoriesForSelect(rows).filter((o) => !blockedParentIds.has(o.id)),
    [rows, blockedParentIds],
  );

  const persist = (next: TaskCategoryRow[]) => {
    saveTaskCategories(next);
    setRows(loadTaskCategories());
  };

  const reset = () => {
    setEditId(null);
    setName("");
    setBehavior("general");
    setActive(true);
    setParentId(null);
  };

  const startChild = (parent: TaskCategoryRow) => {
    setEditId(null);
    setName("");
    setBehavior(parent.behavior);
    setActive(true);
    setParentId(parent.id);
  };

  const startEdit = (row: TaskCategoryRow) => {
    setEditId(row.id);
    setName(row.name);
    setBehavior(row.behavior);
    setActive(row.active !== false);
    setParentId(row.parentId || null);
  };

  const save = () => {
    const trimmed = name.trim();
    if (!trimmed) {
      toast.error("اسم التصنيف مطلوب");
      return;
    }
    const current = loadTaskCategories();
    const pid = parentId || null;
    if (current.some((r) => r.name === trimmed && (r.parentId || null) === pid && r.id !== editId)) {
      toast.error("التصنيف موجود بالفعل تحت نفس الأب");
      return;
    }
    const next = editId
      ? current.map((r) =>
          r.id === editId ? { ...r, name: trimmed, behavior, active, parentId: pid } : r,
        )
      : [...current, { id: nextTaskCategoryId(current), name: trimmed, behavior, active, parentId: pid }];
    persist(next);
    toast.success(editId ? "تم تعديل التصنيف" : "تمت إضافة التصنيف");
    reset();
  };

  const removeBranch = (id: string) => {
    persist(dropTaskCategoryBranch(loadTaskCategories(), id));
    if (editId === id) reset();
    toast.success("تم الحذف");
  };

  const mindRoots = useMemo(() => {
    const known = new Set(rows.map((n) => n.id));
    const build = (node: TaskCategoryRow, depth: number): MindMapNodeData => {
      const kids = childrenOfTaskCategory(rows, node.id);
      const isRoot = depth === 0;
      return {
        id: node.id,
        title: node.name,
        subtitle: [
          node.id,
          TASK_BEHAVIOR_LABELS[node.behavior] || node.behavior,
          node.active === false ? "معطّل" : "نشط",
        ].join(" · "),
        badge: kids.length || undefined,
        tone: isRoot ? "category" : "subcategory",
        defaultExpanded: true,
        actions: (
          <div className="flex flex-wrap gap-1 justify-center">
            <Button type="button" variant="outline" size="sm" onClick={() => startEdit(node)}>
              تعديل
            </Button>
            <Button type="button" variant="secondary" size="sm" onClick={() => startChild(node)}>
              <Plus className="h-4 w-4 ml-1" />
              تصنيف فرعي
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="text-destructive"
              onClick={() => removeBranch(node.id)}
              title="حذف التصنيف وجميع فروعه"
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        ),
        children: kids.map((child) => build(child, depth + 1)),
      };
    };
    const roots = childrenOfTaskCategory(rows, null);
    const orphans = rows.filter((n) => n.parentId && !known.has(n.parentId));
    return [...roots, ...orphans].map((n) => build(n, n.parentId ? 1 : 0));
  }, [rows]);

  return (
    <div className="space-y-6 pb-10">
      <PageHeader
        title="أنواع المهام وتصنيفها"
        subtitle="شجرة التصنيفات زي هيكل الأقسام — أضف نوعاً أساسياً أو تصنيفاً فرعياً، وتظهر في فورم إسناد المهمة"
        actionLabel="تصنيف أساسي جديد"
        onAction={reset}
      />

      <FormCard title={editId ? `تعديل ${editId}` : parentId ? "تصنيف فرعي جديد" : "تصنيف أساسي جديد"}>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Label>اسم التصنيف</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="مثال: نقل مخازن، جرد، صيانة" />
          </div>
          <div>
            <Label>يتبع</Label>
            <Select value={parentId || "root"} onValueChange={(v) => setParentId(v === "root" ? null : v)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="root">تصنيف أساسي (جذر)</SelectItem>
                {parentOptions.map((o) => (
                  <SelectItem key={o.id} value={o.id}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>سلوك المهمة</Label>
            <Select value={behavior} onValueChange={(v) => setBehavior(v as TaskBehavior)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(TASK_BEHAVIOR_LABELS) as TaskBehavior[]).map((b) => (
                  <SelectItem key={b} value={b}>
                    {TASK_BEHAVIOR_LABELS[b]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-center gap-2">
            <Switch checked={active} onCheckedChange={setActive} />
            <Label>نشط</Label>
          </div>
        </div>
        <div className="flex gap-2 mt-4">
          <Button onClick={save}>{editId ? "حفظ" : "إضافة"}</Button>
          <Button variant="outline" onClick={reset}>
            إلغاء
          </Button>
        </div>
      </FormCard>

      <MindMapTree
        roots={mindRoots}
        emptyMessage="لا توجد تصنيفات — أضف تصنيفاً أساسياً"
        minHeight="56vh"
      />
    </div>
  );
}
