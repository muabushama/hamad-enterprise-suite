import { useEffect, useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { ChevronDown, ChevronLeft, Plus, Trash2, Package, Pencil } from "lucide-react";
import { toast } from "sonner";
import { printTable } from "@/lib/printUtils";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";
import {
  loadCategoryTree,
  saveCategoryTree,
  addCategoryChild,
  updateCategoryNode,
  removeCategoryNode,
  findCategoryNode,
  findParentCategory,
  composeCategoryCode,
  categoryCodeSegment,
  categoryCodeTaken,
  type CategoryNode,
  type CategoryNodeInput,
} from "@/lib/categoriesStorage";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";

const emptyForm = (): CategoryNodeInput & { allowSub: "yes" | "no" } => ({
  name: "",
  code: "",
  symbol: "",
  description: "",
  allowSub: "yes",
});

function CategoryBranch({
  node,
  depth,
  onAddChild,
  onEdit,
  onDelete,
}: {
  node: CategoryNode;
  depth: number;
  onAddChild: (parentId: string) => void;
  onEdit: (node: CategoryNode) => void;
  onDelete: (id: string) => void;
}) {
  const [open, setOpen] = useState(depth < 2);
  const hasChildren = node.children.length > 0;
  const canAddChild = node.allowSubcategory !== false;

  return (
    <div className="mr-3 border-r border-border/60 pr-3">
      <Collapsible open={open} onOpenChange={setOpen}>
        <div className="flex flex-wrap items-center gap-2 py-1.5">
          {hasChildren ? (
            <CollapsibleTrigger asChild>
              <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0">
                {open ? <ChevronDown className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
              </Button>
            </CollapsibleTrigger>
          ) : (
            <span className="w-7" />
          )}
          <Package className="h-4 w-4 text-primary shrink-0" />
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium text-sm">{node.name}</span>
              {node.code && (
                <Badge variant="outline" className="text-[10px] font-mono" dir="ltr">
                  كود: {node.code}
                </Badge>
              )}
              {node.symbol && node.symbol !== node.code && (
                <Badge variant="secondary" className="text-[10px] font-mono" dir="ltr">
                  رمز: {node.symbol}
                </Badge>
              )}
              <Badge variant={canAddChild ? "default" : "secondary"} className="text-[10px]">
                فرعي: {canAddChild ? "نعم" : "لا"}
              </Badge>
            </div>
            {node.description && (
              <p className="text-xs text-muted-foreground truncate">{node.description}</p>
            )}
          </div>
          {canAddChild && (
            <Button
              variant="outline"
              size="sm"
              className="h-7 text-xs"
              onClick={() => onAddChild(node.id)}
            >
              <Plus className="h-3 w-3 ml-1" />
              فرع
            </Button>
          )}
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7"
            onClick={() => onEdit(node)}
            title="تعديل"
          >
            <Pencil className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7 text-destructive"
            onClick={() => onDelete(node.id)}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
        {hasChildren && (
          <CollapsibleContent>
            {node.children.map((child) => (
              <CategoryBranch
                key={child.id}
                node={child}
                depth={depth + 1}
                onAddChild={onAddChild}
                onEdit={onEdit}
                onDelete={onDelete}
              />
            ))}
          </CollapsibleContent>
        )}
      </Collapsible>
    </div>
  );
}

export default function ProductCategoriesPage() {
  const [tree, setTree] = useState<CategoryNode[]>(() => loadCategoryTree());
  const [dialogOpen, setDialogOpen] = useState(false);
  const [parentId, setParentId] = useState<string | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm());
  const [codePrefix, setCodePrefix] = useState("");
  const [deleteId, setDeleteId] = useState<string | null>(null);

  useEffect(() => {
    saveCategoryTree(tree);
  }, [tree]);

  const openAddRoot = () => {
    setParentId(null);
    setEditId(null);
    setCodePrefix("");
    setForm(emptyForm());
    setDialogOpen(true);
  };

  const openAddChild = (pid: string) => {
    const parent = findCategoryNode(tree, pid);
    setParentId(pid);
    setEditId(null);
    setCodePrefix(parent?.code?.trim() || "");
    setForm(emptyForm());
    setDialogOpen(true);
  };

  const openEdit = (node: CategoryNode) => {
    const parent = findParentCategory(tree, node.id);
    const prefix = parent?.code?.trim() || "";
    setEditId(node.id);
    setParentId(null);
    setCodePrefix(prefix);
    setForm({
      name: node.name,
      code: categoryCodeSegment(prefix, node.code),
      symbol: node.symbol ?? "",
      description: node.description ?? "",
      allowSub: node.allowSubcategory === false ? "no" : "yes",
    });
    setDialogOpen(true);
  };

  const confirmSave = () => {
    if (!form.name.trim()) {
      toast.error("أدخل اسم الصنف");
      return;
    }
    const fullCode = composeCategoryCode(codePrefix, form.code ?? "");
    if (codePrefix && !categoryCodeSegment(codePrefix, fullCode)) {
      toast.error("اكتب كود الفرع");
      return;
    }
    if (fullCode && categoryCodeTaken(tree, fullCode, editId || undefined)) {
      toast.error("كود الصنف مستخدم في تصنيف آخر");
      return;
    }
    const payload: CategoryNodeInput = {
      name: form.name.trim(),
      code: fullCode || undefined,
      symbol: form.symbol?.trim() || undefined,
      description: form.description?.trim() || undefined,
      allowSubcategory: form.allowSub === "yes",
    };
    if (editId) {
      setTree(updateCategoryNode(tree, editId, payload));
      toast.success("تم تعديل الصنف");
    } else {
      setTree(addCategoryChild(tree, parentId, payload));
      toast.success(parentId ? "تمت إضافة الصنف الفرعي" : "تمت إضافة التصنيف الأساسي");
    }
    setDialogOpen(false);
  };

  const flatForPrint = (
    nodes: CategoryNode[],
    trail: string[] = []
  ): { path: string; code: string; symbol: string }[] => {
    const out: { path: string; code: string; symbol: string }[] = [];
    for (const n of nodes) {
      const next = [...trail, n.name];
      out.push({
        path: next.join(" ← "),
        code: n.code || "",
        symbol: n.symbol || "",
      });
      out.push(...flatForPrint(n.children, next));
    }
    return out;
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="شجرة الأصناف والمنتجات"
        subtitle="كود الصنف · الاسم · الرمز · الوصف · إضافة كتصنيف فرعي (نعم/لا)"
        actionLabel="صنف أساسي جديد"
        onAction={openAddRoot}
        onPrint={() =>
          printTable({
            title: "شجرة الأصناف",
            columns: [
              { key: "path", label: "المسار" },
              { key: "code", label: "كود الصنف" },
              { key: "symbol", label: "رمز الصنف" },
            ],
            data: flatForPrint(tree),
          })
        }
      />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">الشجرة</CardTitle>
          <p className="text-xs text-muted-foreground font-normal">
            كود الأب ثابت. مثال: 01 ثم فرع 02 يصبح 0102، والفرع تحته يكمل على 0102
          </p>
        </CardHeader>
        <CardContent>
          {tree.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-8">
              لا توجد تصنيفات — اضغط «صنف أساسي جديد»
            </p>
          ) : (
            tree.map((root) => (
              <CategoryBranch
                key={root.id}
                node={root}
                depth={0}
                onAddChild={openAddChild}
                onEdit={openEdit}
                onDelete={setDeleteId}
              />
            ))
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">نوع المنتج (عند إضافة منتج)</CardTitle>
        </CardHeader>
        <CardContent className="text-sm space-y-2 text-muted-foreground">
          <p>
            <span className="font-medium text-foreground">فردى</span> — منتج واحد عادي
          </p>
          <p>
            <span className="font-medium text-foreground">سعر شراء و بيع أو مالتي</span> — متباين /
            أسعار متعددة حسب المجموعات
          </p>
          <p>
            <span className="font-medium text-foreground">صنف يجمع من مجموعة أصناف</span> — تجميع
            (كومبو) من منتجات أخرى
          </p>
          <p className="text-xs">يُختار نوع المنتج من شاشة إضافة/تعديل المنتج.</p>
        </CardContent>
      </Card>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-md max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {editId
                ? "تعديل الصنف"
                : parentId
                  ? "إضافة كتصنيف فرعي"
                  : "صنف أساسي جديد"}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div>
              {codePrefix ? (
                <>
                  <Label>كود التصنيف الثابت</Label>
                  <div className="mt-1 flex items-center gap-2" dir="ltr">
                    <span className="shrink-0 rounded-lg border bg-muted px-3 py-2 font-mono text-sm">
                      {codePrefix}
                    </span>
                    <Input
                      dir="ltr"
                      className="font-mono"
                      value={form.code ?? ""}
                      onChange={(e) => setForm({ ...form, code: e.target.value.trimStart() })}
                      placeholder="كود الفرع، مثال: 02"
                      aria-label="كود الفرع"
                    />
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground" dir="ltr">
                    الكود الكامل: {composeCategoryCode(codePrefix, form.code ?? "") || codePrefix}
                  </p>
                </>
              ) : (
                <>
                  <Label>كود الصنف</Label>
                  <Input
                    dir="ltr"
                    className="font-mono"
                    value={form.code ?? ""}
                    onChange={(e) => setForm({ ...form, code: e.target.value })}
                    placeholder="مثال: 01"
                  />
                </>
              )}
            </div>
            <div>
              <Label>اسم الصنف</Label>
              <Input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="مثال: دراجه"
              />
            </div>
            <div>
              <Label>رمز الصنف</Label>
              <Input
                dir="ltr"
                value={form.symbol ?? ""}
                onChange={(e) => setForm({ ...form, symbol: e.target.value })}
                placeholder="رمز مختصر أو كود عرض"
              />
            </div>
            <div>
              <Label>الوصف</Label>
              <Textarea
                rows={2}
                value={form.description ?? ""}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
              />
            </div>
            <div>
              <Label>إضافة كتصنيف فرعي</Label>
              <Select
                value={form.allowSub}
                onValueChange={(v) => setForm({ ...form, allowSub: v as "yes" | "no" })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="yes">نعم — يمكن إضافة فروع تحته</SelectItem>
                  <SelectItem value="no">لا — بدون فروع</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button onClick={confirmSave}>{editId ? "حفظ" : "إضافة"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <DeleteConfirmDialog
        open={!!deleteId}
        onOpenChange={() => setDeleteId(null)}
        title="حذف الصنف"
        description="سيتم حذف هذا الصنف وجميع فروعه. هل أنت متأكد؟"
        onConfirm={() => {
          if (deleteId) {
            setTree(removeCategoryNode(tree, deleteId));
            toast.success("تم الحذف");
            setDeleteId(null);
          }
        }}
      />
    </div>
  );
}
