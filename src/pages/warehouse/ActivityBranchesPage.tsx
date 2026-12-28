import { useEffect, useMemo, useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { MindMapTree, type MindMapNodeData } from "@/components/MindMapTree";
import { loadWorkLocations } from "@/lib/workLocationsStorage";
import { loadEmployees } from "@/lib/employeesStorage";
import { warehousesForActivityBranch } from "@/lib/orgScope";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { Edit, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";
import {
  loadActivityBranches,
  nextBranchId,
  nextBranchCode,
  saveBranchWithWarehouses,
  deleteBranchAndUnlink,
  ensureBranchWarehouseSync,
  activeActivityBranches,
  type ActivityBranch,
} from "@/lib/activityBranchesStorage";
import { loadWarehouses, type Warehouse } from "@/lib/warehouses";

export default function ActivityBranchesPage() {
  const [branches, setBranches] = useState<ActivityBranch[]>([]);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [open, setOpen] = useState(false);
  const [edit, setEdit] = useState<ActivityBranch | null>(null);
  const [form, setForm] = useState({
    code: "",
    name: "",
    location: "",
    notes: "",
    warehouseIds: [] as string[],
  });
  const [deleteItem, setDeleteItem] = useState<ActivityBranch | null>(null);

  const reload = () => {
    const synced = ensureBranchWarehouseSync();
    setBranches(synced.branches);
    setWarehouses(synced.warehouses);
  };

  useEffect(() => {
    reload();
    const onUpd = () => reload();
    window.addEventListener("erp-warehouses-updated", onUpd);
    window.addEventListener("erp-activity-branches-updated", onUpd);
    return () => {
      window.removeEventListener("erp-warehouses-updated", onUpd);
      window.removeEventListener("erp-activity-branches-updated", onUpd);
    };
  }, []);

  const openAdd = () => {
    setEdit(null);
    setForm({
      code: nextBranchCode(branches),
      name: "",
      location: "",
      notes: "",
      warehouseIds: [],
    });
    setOpen(true);
  };

  const openEdit = (row: ActivityBranch) => {
    setEdit(row);
    // مخازن الفرع = القائمة + أي مخزن branchId يشير لهذا الفرع
    const fromWh = warehouses.filter((w) => w.branchId === row.id).map((w) => w.id);
    const ids = [...new Set([...(row.warehouseIds || []), ...fromWh])];
    setForm({
      code: row.code,
      name: row.name,
      location: row.location || "",
      notes: row.notes || "",
      warehouseIds: ids,
    });
    setOpen(true);
  };

  const save = () => {
    if (!form.code.trim() || !form.name.trim()) {
      toast.error("أدخل كود الفرع والاسم");
      return;
    }
    const code = form.code.trim().toUpperCase();
    if (branches.some((b) => b.code.toUpperCase() === code && b.id !== edit?.id)) {
      toast.error("كود الفرع مستخدم بالفعل");
      return;
    }
    if (form.warehouseIds.length === 0) {
      toast.message("الفرع بدون مخازن حالياً — يمكنك ربطها لاحقاً من هنا أو من إدارة المخازن");
    }
    const row: ActivityBranch = {
      id: edit?.id || nextBranchId(branches),
      code,
      name: form.name.trim(),
      location: form.location.trim() || undefined,
      notes: form.notes.trim() || undefined,
      isActive: true,
      warehouseIds: form.warehouseIds,
    };
    const synced = saveBranchWithWarehouses(row, form.warehouseIds, branches, warehouses);
    setBranches(synced.branches);
    setWarehouses(synced.warehouses);
    toast.success(
      edit
        ? `تم التعديل — ${form.warehouseIds.length} مخزن تحت الفرع`
        : `تمت الإضافة — ${form.warehouseIds.length} مخزن تحت الفرع`
    );
    setOpen(false);
  };

  const orgTree = useMemo<MindMapNodeData[]>(() => {
    const locations = loadWorkLocations();
    const employees = loadEmployees();
    const active = activeActivityBranches(branches);
    return [
      {
        id: "org-root",
        title: "المؤسسة",
        tone: "root",
        defaultExpanded: true,
        children: active.map((branch) => {
          const whs = warehousesForActivityBranch(branch.id, branches, warehouses);
          const locs = locations.filter((l) => l.activityBranchId === branch.id);
          const assigned = employees.filter((e) => e.activityBranchId === branch.id);
          return {
            id: branch.id,
            title: `${branch.code} — ${branch.name}`,
            subtitle: branch.location,
            tone: "branch" as const,
            badge: assigned.length ? `${assigned.length} موظف` : undefined,
            defaultExpanded: true,
            children: [
              ...whs.map((w) => ({
                id: w.id,
                title: `${w.code} · ${w.name}`,
                tone: "warehouse" as const,
                children: (w.rooms || []).map((room) => ({
                  id: `${w.id}-${room.id || room.name}`,
                  title: room.name,
                  tone: "room" as const,
                })),
              })),
              ...locs.map((l) => ({
                id: l.id,
                title: l.name,
                subtitle: l.kind,
                tone: "leaf" as const,
              })),
            ],
          };
        }),
      },
    ];
  }, [branches, warehouses]);

  const columns = [
    { key: "code", label: "كود الفرع", render: (v: string) => <span className="font-mono" dir="ltr">{v}</span> },
    { key: "name", label: "اسم الفرع" },
    { key: "location", label: "الموقع", render: (v?: string) => v || "—" },
    {
      key: "warehouseIds",
      label: "المخازن التابعة",
      render: (_: unknown, row: ActivityBranch) => {
        const ids =
          row.warehouseIds.length > 0
            ? row.warehouseIds
            : warehouses.filter((w) => w.branchId === row.id).map((w) => w.id);
        return (
          <div className="flex flex-wrap gap-1 max-w-md">
            {ids.length === 0 ? (
              <span className="text-muted-foreground text-xs">لا مخازن — أضف من هنا أو من إدارة المخازن</span>
            ) : (
              <>
                <Badge variant="outline" className="text-[10px]">
                  {ids.length} مخزن
                </Badge>
                {ids.map((id) => {
                  const w = warehouses.find((x) => x.id === id);
                  return (
                    <Badge key={id} variant="secondary" className="text-xs">
                      {w ? `${w.code} · ${w.name}` : id}
                    </Badge>
                  );
                })}
              </>
            )}
          </div>
        );
      },
    },
    {
      key: "actions",
      label: "",
      render: (_: unknown, row: ActivityBranch) => (
        <div className="flex gap-1">
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8"
            onClick={(e) => {
              e.stopPropagation();
              openEdit(row);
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
              setDeleteItem(row);
            }}
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="فروع النشاط"
        subtitle="كل فرع يضم مكتبه ومخازنه. أضف المخازن من إدارة المخازن، وسكّن المكاتب وأماكن العمل من شاشة أماكن العمل."
        actionLabel="فرع جديد"
        onAction={openAdd}
      />
      <div>
        <h2 className="text-lg font-semibold mb-1">هيكل فروع النشاط</h2>
        <p className="text-xs text-muted-foreground mb-3">
          فرع نشاط ← مخازن ← غرف / أماكن عمل. الفروع غير النشطة تبقى في الجدول ولا تظهر في الشجرة.
        </p>
        <MindMapTree roots={orgTree} minHeight="48vh" />
      </div>
      <DataTable columns={columns} data={branches} />

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{edit ? "تعديل فرع النشاط" : "فرع نشاط جديد"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>كود الفرع</Label>
                <Input
                  dir="ltr"
                  className="font-mono"
                  value={form.code}
                  onChange={(e) => setForm({ ...form, code: e.target.value })}
                  placeholder="BR01"
                />
              </div>
              <div>
                <Label>اسم الفرع</Label>
                <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </div>
            </div>
            <div>
              <Label>الموقع</Label>
              <Input value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} />
            </div>
            <div>
              <Label>ملاحظات</Label>
              <Input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
            </div>
            <div>
              <Label>المخازن التابعة للفرع (تعدد)</Label>
              <p className="text-[11px] text-muted-foreground mb-1">
                تظهر المخازن غير المرتبطة بفرع آخر فقط، بالإضافة إلى مخازن هذا الفرع.
              </p>
              <div className="rounded-md border p-2 max-h-48 overflow-y-auto space-y-1 mt-1">
                {warehouses.length === 0 ? (
                  <p className="text-xs text-muted-foreground p-2">لا توجد مخازن — أضفها من إدارة المخازن أولاً</p>
                ) : (
                  warehouses
                    .filter((w) => {
                      const other = branches.find(
                        (b) => b.id !== edit?.id && (b.warehouseIds.includes(w.id) || w.branchId === b.id)
                      );
                      return !other || form.warehouseIds.includes(w.id);
                    })
                    .map((w) => {
                    const checked = form.warehouseIds.includes(w.id);
                    return (
                      <label key={w.id} className="flex items-center gap-2 text-sm cursor-pointer py-0.5">
                        <Checkbox
                          checked={checked}
                          onCheckedChange={(v) => {
                            const set = new Set(form.warehouseIds);
                            if (v) set.add(w.id);
                            else set.delete(w.id);
                            setForm({ ...form, warehouseIds: Array.from(set) });
                          }}
                        />
                        <span className="font-mono text-xs text-muted-foreground" dir="ltr">
                          {w.code}
                        </span>
                        <span className="flex-1">{w.name}</span>
                      </label>
                    );
                  })
                )}
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button onClick={save}>حفظ ومزامنة</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <DeleteConfirmDialog
        open={!!deleteItem}
        onOpenChange={(v) => !v && setDeleteItem(null)}
        title="حذف الفرع"
        description="هل تريد حذف فرع النشاط؟ المخازن تبقى بدون فرع."
        onConfirm={() => {
          if (!deleteItem) return;
          const synced = deleteBranchAndUnlink(deleteItem.id, branches, warehouses);
          setBranches(synced.branches);
          setWarehouses(synced.warehouses);
          setDeleteItem(null);
          toast.success("تم الحذف");
        }}
      />
    </div>
  );
}
