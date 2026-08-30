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
  loadSupplierGroups,
  saveSupplierGroups,
  nextSupplierGroupId,
  type SupplierGroup,
} from "@/lib/supplierGroupsStorage";

export default function SupplierGroupsPage() {
  const [groups, setGroups] = useState<SupplierGroup[]>(() => loadSupplierGroups());
  const [open, setOpen] = useState(false);
  const [editItem, setEditItem] = useState<SupplierGroup | null>(null);
  const [formName, setFormName] = useState("");
  const [deleteId, setDeleteId] = useState<string | null>(null);

  useEffect(() => {
    saveSupplierGroups(groups);
  }, [groups]);

  const columns = [
    { key: "sortOrder", label: "#" },
    { key: "name", label: "طريقة التوريد / مجموعة المورد" },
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
      render: (_: unknown, row: SupplierGroup) => (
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
      toast.error("أدخل اسم طريقة التوريد");
      return;
    }
    if (groups.some((g) => g.name === name && (!editItem || g.id !== editItem.id))) {
      toast.error("طريقة التوريد دي مسجّلة بالفعل");
      return;
    }
    if (editItem) {
      setGroups(groups.map((g) => (g.id === editItem.id ? { ...g, name } : g)));
      toast.success("تم تعديل طريقة التوريد");
    } else {
      setGroups([
        ...groups,
        {
          id: nextSupplierGroupId(groups),
          name,
          active: true,
          sortOrder: groups.length + 1,
        },
      ]);
      toast.success(`تمت إضافة طريقة التوريد «${name}»`);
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
        title="مجموعات الموردين"
        subtitle="طرق التوريد تظهر في فورم المورد (محلي، استيراد، كاش، آجل…)"
        actionLabel="طريقة توريد جديدة"
        onAction={() => {
          setEditItem(null);
          setFormName("");
          setOpen(true);
        }}
        onPrint={() => printTable({ title: "مجموعات الموردين", columns, data: groups })}
      />

      <Card className="border-primary/20 bg-primary/5 max-w-3xl">
        <CardContent className="pt-4 text-sm text-muted-foreground">
          اكتب اسم طريقة التوريد بحرية. بعدها تظهر كخيار في فورم المورد وعميل مورد.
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
            render: (_: unknown, row: SupplierGroup) => (
              <Switch checked={row.active} onCheckedChange={(v) => toggleActive(row.id, v)} />
            ),
          },
          columns[3],
        ]}
        data={groups}
      />

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{editItem ? "تعديل طريقة التوريد" : "طريقة توريد جديدة"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div>
              <Label>اسم طريقة التوريد</Label>
              <Input
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                placeholder="مثال: توريد محلي / استيراد / آجل شهري"
                autoFocus
              />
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
        title="حذف طريقة التوريد"
        description="هل تريد حذف طريقة التوريد دي؟"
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
