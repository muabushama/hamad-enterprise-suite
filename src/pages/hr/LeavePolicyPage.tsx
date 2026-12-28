import { useMemo, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { logOps } from "@/lib/opsAudit";
import { useAuth } from "@/hooks/useAuth";
import {
  DEFAULT_LEAVE_TYPES,
  loadLeaveTypes,
  persistLeaveTypes,
  removeLeaveType,
  nextLeaveTypeId,
  type LeaveTypeDef,
  type LeaveTypeKind,
} from "@/lib/leaveTypesStorage";

const KIND_LABELS: Record<LeaveTypeKind, string> = {
  leave: "إجازة",
  early_leave: "إذن",
  lateness: "إذن",
};

const emptyForm = (): Omit<LeaveTypeDef, "id"> => ({
  name: "",
  kind: "leave",
  deductsPay: false,
  defaultUnits: 1,
  notes: "",
  active: true,
  employeeVisible: false,
});

export default function LeavePolicyPage() {
  const { employeeName, hrStaffName, displayEmail } = useAuth();
  const actor = employeeName || hrStaffName || displayEmail || "admin";
  const [rows, setRows] = useState<LeaveTypeDef[]>(() => loadLeaveTypes(DEFAULT_LEAVE_TYPES));
  const [open, setOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm());

  const grouped = useMemo(() => {
    const order: LeaveTypeKind[] = ["leave", "early_leave", "lateness"];
    return order.map((kind) => ({
      kind,
      label: KIND_LABELS[kind],
      items: rows.filter((r) => r.kind === kind),
    }));
  }, [rows]);

  const openNew = (kind: LeaveTypeKind = "leave") => {
    setEditId(null);
    setForm({ ...emptyForm(), kind });
    setOpen(true);
  };

  const openEdit = (row: LeaveTypeDef) => {
    setEditId(row.id);
    setForm({
      name: row.name,
      kind: row.kind,
      deductsPay: !!row.deductsPay,
      defaultUnits: row.defaultUnits ?? 1,
      notes: row.notes ?? "",
      active: row.active,
      employeeVisible: !!row.employeeVisible,
    });
    setOpen(true);
  };

  const handleSave = () => {
    if (!form.name.trim()) {
      toast.error("أدخل اسم النوع");
      return;
    }
    if (editId) {
      const next = rows.map((r) =>
        r.id === editId
          ? {
              ...r,
              name: form.name.trim(),
              kind: form.kind,
              deductsPay: form.deductsPay,
              defaultUnits: Number(form.defaultUnits) || 1,
              notes: form.notes?.trim() || undefined,
              active: form.active,
              employeeVisible: !!form.employeeVisible,
            }
          : r
      );
      persistLeaveTypes(next);
      setRows(loadLeaveTypes([]));
      logOps({ module: "أنواع الإجازات", action: "تعديل", recordId: editId, by: actor, summary: `تعديل نوع ${form.name.trim()}` });
      toast.success("تم حفظ النوع");
    } else {
      const id = nextLeaveTypeId(rows);
      persistLeaveTypes([
        ...rows,
        {
          id,
          name: form.name.trim(),
          kind: form.kind,
          deductsPay: form.deductsPay,
          defaultUnits: Number(form.defaultUnits) || 1,
          notes: form.notes?.trim() || undefined,
          active: form.active,
          employeeVisible: !!form.employeeVisible,
        },
      ]);
      setRows(loadLeaveTypes([]));
      logOps({ module: "أنواع الإجازات", action: "إضافة", recordId: id, by: actor, summary: `إضافة نوع ${form.name.trim()}` });
      toast.success("تمت إضافة النوع");
    }
    setOpen(false);
  };

  const remove = (id: string) => {
    setRows(removeLeaveType(id, rows));
    toast.success("تم الحذف");
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="أنواع الإجازات والأذون"
        subtitle="أضف يدوياً أنواع الإجازات والأذون بكل التفاصيل"
        actionLabel="إضافة نوع"
        onAction={() => openNew("leave")}
      />

      {grouped.map((g) => (
        <Card key={g.kind}>
          <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
            <CardTitle className="text-base">{g.label}</CardTitle>
            <Button type="button" size="sm" variant="outline" onClick={() => openNew(g.kind)}>
              <Plus className="h-4 w-4 ml-1" />
              إضافة
            </Button>
          </CardHeader>
          <CardContent className="space-y-2">
            {g.items.length === 0 && (
              <p className="text-sm text-muted-foreground">لا توجد أنواع بعد.</p>
            )}
            {g.items.map((r) => (
              <div
                key={r.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3"
              >
                <div className="min-w-0">
                  <p className="font-medium">
                    {r.name}
                    {!r.active && (
                      <span className="text-xs text-muted-foreground mr-2">(غير نشط)</span>
                    )}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {r.deductsPay ? "يخصم من الراتب" : "بدون خصم"} — وحدات افتراضية:{" "}
                    {r.defaultUnits ?? 1}
                    {r.employeeVisible ? " — يظهر للموظف" : " — للإدارة فقط"}
                    {r.notes ? ` — ${r.notes}` : ""}
                  </p>
                </div>
                <div className="flex gap-1">
                  <Button type="button" size="sm" variant="outline" onClick={() => openEdit(r)}>
                    تعديل
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="text-destructive"
                    onClick={() => remove(r.id)}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      ))}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{editId ? "تعديل النوع" : "نوع جديد"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div>
              <Label>الاسم</Label>
              <Input
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="مثال: إجازة طارئة"
              />
            </div>
            <div>
              <Label>التصنيف</Label>
              <Select
                value={form.kind}
                onValueChange={(v) => setForm((f) => ({ ...f, kind: v as LeaveTypeKind }))}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(KIND_LABELS) as LeaveTypeKind[]).map((k) => (
                    <SelectItem key={k} value={k}>
                      {KIND_LABELS[k]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>وحدات افتراضية (أيام/ساعات)</Label>
              <Input
                type="number"
                min={0}
                step={0.5}
                value={form.defaultUnits ?? 1}
                onChange={(e) =>
                  setForm((f) => ({ ...f, defaultUnits: Number(e.target.value) || 0 }))
                }
              />
            </div>
            <div className="flex items-center justify-between gap-2">
              <Label>يخصم من الراتب</Label>
              <Switch
                checked={!!form.deductsPay}
                onCheckedChange={(v) => setForm((f) => ({ ...f, deductsPay: v }))}
              />
            </div>
            <div className="flex items-center justify-between gap-2">
              <Label>يظهر للموظف</Label>
              <Switch
                checked={!!form.employeeVisible}
                onCheckedChange={(v) => setForm((f) => ({ ...f, employeeVisible: v }))}
              />
            </div>
            <div className="flex items-center justify-between gap-2">
              <Label>نشط</Label>
              <Switch
                checked={form.active}
                onCheckedChange={(v) => setForm((f) => ({ ...f, active: v }))}
              />
            </div>
            <div>
              <Label>ملاحظات / تفاصيل</Label>
              <Textarea
                rows={2}
                value={form.notes ?? ""}
                onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
              />
            </div>
          </div>
          <DialogFooter>
            <Button onClick={handleSave}>حفظ</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
