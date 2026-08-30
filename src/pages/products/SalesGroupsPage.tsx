import { useEffect, useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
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
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Card, CardContent } from "@/components/ui/card";
import { Edit, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { printTable } from "@/lib/printUtils";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";
import {
  loadSalesGroups,
  saveSalesGroups,
  nextSalesGroupId,
  type SalesGroup,
} from "@/lib/salesGroupsStorage";

export default function SalesGroupsPage() {
  const [groups, setGroups] = useState<SalesGroup[]>(() => loadSalesGroups());
  const [open, setOpen] = useState(false);
  const [editItem, setEditItem] = useState<SalesGroup | null>(null);
  const [formName, setFormName] = useState("");
  const [deleteId, setDeleteId] = useState<string | null>(null);

  useEffect(() => {
    saveSalesGroups(groups);
  }, [groups]);

  const columns = [
    { key: "sortOrder", label: "#" },
    { key: "name", label: "طريقة البيع / المجموعة البيعية" },
    {
      key: "active",
      label: "نشط",
      render: (v: boolean) => (
        <Badge variant={v ? "default" : "secondary"}>{v ? "نعم" : "لا"}</Badge>
      ),
    },
    {
      key: "actions",
      label: "",
      render: (_: unknown, row: SalesGroup) => (
        <div className="flex gap-1">
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8"
            onClick={(e) => {
              e.stopPropagation();
              setEditItem(row);
              setFormName(row.name);
              setOpen(true);
            }}
          >
            <Edit className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 text-destructive"
            onClick={(e) => {
              e.stopPropagation();
              setDeleteId(row.id);
            }}
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      ),
    },
  ];

  const handleSave = () => {
    const name = formName.trim();
    if (!name) {
      toast.error("أدخل اسم طريقة البيع (مثال: جملة، قطاعي، VIP…)");
      return;
    }
    if (
      groups.some(
        (g) => g.name === name && (!editItem || g.id !== editItem.id)
      )
    ) {
      toast.error("طريقة البيع دي مسجّلة بالفعل");
      return;
    }
    if (editItem) {
      setGroups(
        groups.map((g) => (g.id === editItem.id ? { ...g, name } : g))
      );
      toast.success("تم تعديل طريقة البيع");
    } else {
      setGroups([
        ...groups,
        {
          id: nextSalesGroupId(groups),
          name,
          active: true,
          sortOrder: groups.length + 1,
        },
      ]);
      toast.success(`تمت إضافة طريقة البيع «${name}» — تظهر في المنتج والعميل والفاتورة`);
    }
    setOpen(false);
    setEditItem(null);
    setFormName("");
  };

  const toggleActive = (id: string, active: boolean) => {
    setGroups(groups.map((g) => (g.id === id ? { ...g, active } : g)));
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="المجموعات البيعية"
        subtitle="طرق البيع مفتوحة — أضف جملة، نصف جملة، قطاعي، ورش، أو أي طريقة جديدة تختارها. تظهر في تسعير المنتج واختيار العميل والفاتورة."
        actionLabel="طريقة بيع جديدة"
        onAction={() => {
          setEditItem(null);
          setFormName("");
          setOpen(true);
        }}
        onPrint={() => printTable({ title: "المجموعات البيعية", columns, data: groups })}
      />

      <Card className="border-primary/20 bg-primary/5 max-w-3xl">
        <CardContent className="pt-4 text-sm text-muted-foreground space-y-1">
          <p>
            اكتب اسم طريقة البيع بحرية (مثال: <strong className="text-foreground">عملاء خاصين</strong> أو{" "}
            <strong className="text-foreground">تصدير</strong>). بعدها هتظهر كحقل سعر في إضافة المنتج،
            وكخيار في العميل والفاتورة.
          </p>
        </CardContent>
      </Card>

      <DataTable
        columns={[
          columns[0],
          columns[1],
          columns[2],
          {
            key: "toggle",
            label: "تفعيل",
            render: (_: unknown, row: SalesGroup) => (
              <Switch
                checked={row.active}
                onCheckedChange={(v) => toggleActive(row.id, v)}
              />
            ),
          },
          columns[3],
        ]}
        data={groups}
      />

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {editItem ? "تعديل طريقة البيع" : "طريقة بيع جديدة"}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div>
              <Label>اسم طريقة البيع</Label>
              <Input
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                placeholder="مثال: جملة / نصف جملة / قطاعي / ورش / VIP"
                autoFocus
              />
              <p className="text-xs text-muted-foreground mt-1">
                تقدر تضيف أي اسم تحتاجه — مفيش قائمة مقفولة.
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button onClick={handleSave}>{editItem ? "حفظ" : "إضافة"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <DeleteConfirmDialog
        open={!!deleteId}
        onOpenChange={() => setDeleteId(null)}
        title="حذف طريقة البيع"
        description="هل تريد حذف طريقة البيع دي؟ الأسعار المرتبطة بيها في المنتجات تفضل محفوظة بس مش هتظهر في القوائم."
        onConfirm={() => {
          if (deleteId) {
            setGroups(groups.filter((g) => g.id !== deleteId));
            toast.success("تم الحذف");
            setDeleteId(null);
          }
        }}
      />
    </div>
  );
}
