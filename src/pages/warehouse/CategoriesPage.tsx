import { useEffect, useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { Package, Printer, Trash2, ChevronDown } from "lucide-react";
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
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { printTable } from "@/lib/printUtils";
import {
  loadCategories,
  saveCategories,
  type CategoryLeaf,
} from "@/lib/categoriesStorage";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";

export default function CategoriesPage() {
  const [rows, setRows] = useState<CategoryLeaf[]>(() => loadCategories());
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    primary: "",
    sub1: "",
    sub2: "",
    color: "",
    notes: "",
    itemCount: "",
  });
  const [deleteCategoryId, setDeleteCategoryId] = useState<string | null>(null);

  useEffect(() => {
    saveCategories(rows);
  }, [rows]);

  const grouped = rows.reduce<Record<string, CategoryLeaf[]>>((acc, r) => {
    const k = r.primary || "بدون تصنيف أول";
    acc[k] = acc[k] ? [...acc[k], r] : [r];
    return acc;
  }, {});

  const handleAdd = () => {
    if (!form.primary.trim()) {
      toast.error("أدخل التصنيف الأول");
      return;
    }
    const id = `cat-${Date.now()}`;
    const itemCount = Math.max(0, Number(form.itemCount) || 0);
    setRows([
      {
        id,
        primary: form.primary.trim(),
        sub1: form.sub1.trim(),
        sub2: form.sub2.trim(),
        color: form.color.trim(),
        notes: form.notes.trim(),
        itemCount,
      },
      ...rows,
    ]);
    setOpen(false);
    setForm({
      primary: "",
      sub1: "",
      sub2: "",
      color: "",
      notes: "",
      itemCount: "",
    });
    toast.success("تمت إضافة التصنيف");
  };

  const tableColumns = [
    { key: "primary", label: "التصنيف الأول" },
    { key: "sub1", label: "تصنيف فرعي 1" },
    { key: "sub2", label: "تصنيف فرعي 2" },
    { key: "color", label: "لون" },
    {
      key: "notes",
      label: "إضافات أخرى",
      render: (v: string) => (
        <span className="text-xs text-muted-foreground line-clamp-2 max-w-[200px]">
          {v || "—"}
        </span>
      ),
    },
    { key: "itemCount", label: "عدد الأصناف" },
    {
      key: "actions",
      label: "",
      render: (_: unknown, row: CategoryLeaf) => (
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8 text-destructive"
          onClick={(e) => {
            e.stopPropagation();
            setDeleteCategoryId(row.id);
          }}
        >
          <Trash2 className="h-4 w-4" />
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="شجرة الأصناف"
        subtitle="تصنيف أول ← فرعي 1 ← فرعي 2، لون، وإضافات نصية مفتوحة"
        actionLabel="تصنيف جديد"
        onAction={() => setOpen(true)}
        onPrint={() =>
          printTable({ title: "شجرة الأصناف", columns: tableColumns, data: rows })
        }
      />

      <div className="grid gap-4">
        {Object.entries(grouped).map(([primary, list]) => (
          <Card key={primary}>
            <Collapsible defaultOpen>
              <CardHeader className="pb-2">
                <CollapsibleTrigger className="flex w-full items-center justify-between gap-2 text-right hover:opacity-90">
                  <CardTitle className="text-base font-semibold flex items-center gap-2">
                    <Package className="h-5 w-5 text-primary shrink-0" />
                    {primary}
                  </CardTitle>
                  <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
                </CollapsibleTrigger>
              </CardHeader>
              <CollapsibleContent>
                <CardContent className="pt-0">
                  <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                    {list.map((row) => (
                      <Card
                        key={row.id}
                        className="border-2 bg-muted/10 shadow-sm"
                      >
                        <CardHeader className="pb-2">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 space-y-1">
                              <p className="text-xs text-muted-foreground">فرعي 1</p>
                              <p className="font-semibold">{row.sub1 || "—"}</p>
                              <p className="text-xs text-muted-foreground">فرعي 2</p>
                              <p className="text-sm">{row.sub2 || "—"}</p>
                            </div>
                            {row.color?.trim() ? (
                              <Badge
                                variant="outline"
                                className="shrink-0 gap-1.5 py-1"
                                style={{ borderColor: row.color }}
                              >
                                <span
                                  className="h-3 w-3 rounded-full border"
                                  style={{ backgroundColor: row.color }}
                                />
                                {row.color}
                              </Badge>
                            ) : (
                              <span className="text-xs text-muted-foreground">بدون لون</span>
                            )}
                          </div>
                        </CardHeader>
                        <CardContent className="space-y-2 text-sm">
                          {row.notes?.trim() ? (
                            <p className="text-muted-foreground line-clamp-4">{row.notes}</p>
                          ) : (
                            <p className="text-xs text-muted-foreground italic">إضافات أخرى: —</p>
                          )}
                          <div className="flex items-center justify-between pt-1">
                            <span className="text-xs text-muted-foreground">أصناف تقريبية</span>
                            <span className="font-bold tabular-nums">{row.itemCount}</span>
                          </div>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="w-full text-destructive"
                            onClick={() => setDeleteCategoryId(row.id)}
                          >
                            حذف التصنيف
                          </Button>
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                </CardContent>
              </CollapsibleContent>
            </Collapsible>
          </Card>
        ))}
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>تصنيف جديد</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div>
              <Label>التصنيف الأول</Label>
              <Input
                value={form.primary}
                onChange={(e) =>
                  setForm({ ...form, primary: e.target.value })
                }
                placeholder="مثال: محركات كهربائية"
              />
            </div>
            <div>
              <Label>تصنيف فرعي 1</Label>
              <Input
                value={form.sub1}
                onChange={(e) => setForm({ ...form, sub1: e.target.value })}
              />
            </div>
            <div>
              <Label>تصنيف فرعي 2</Label>
              <Input
                value={form.sub2}
                onChange={(e) => setForm({ ...form, sub2: e.target.value })}
              />
            </div>
            <div>
              <Label>لون</Label>
              <Input
                value={form.color}
                onChange={(e) => setForm({ ...form, color: e.target.value })}
                placeholder="اختياري"
              />
            </div>
            <div>
              <Label>إضافات أخرى (نص حر)</Label>
              <Textarea
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                rows={4}
                placeholder="أي تفاصيل إضافية..."
              />
            </div>
            <div>
              <Label>عدد الأصناف (تقريبي)</Label>
              <Input
                type="number"
                min={0}
                value={form.itemCount}
                onChange={(e) =>
                  setForm({ ...form, itemCount: e.target.value })
                }
              />
            </div>
          </div>
          <DialogFooter>
            <Button onClick={handleAdd}>إضافة</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <DeleteConfirmDialog
        open={!!deleteCategoryId}
        onOpenChange={(o) => {
          if (!o) setDeleteCategoryId(null);
        }}
        title="تأكيد حذف التصنيف"
        description={
          deleteCategoryId
            ? `هل تريد حذف هذا السطر من شجرة الأصناف؟ (${rows.find((r) => r.id === deleteCategoryId)?.primary || ""})`
            : ""
        }
        onConfirm={() => {
          if (!deleteCategoryId) return;
          setRows((prev) => prev.filter((r) => r.id !== deleteCategoryId));
          toast.success("تم الحذف");
          setDeleteCategoryId(null);
        }}
      />
    </div>
  );
}
