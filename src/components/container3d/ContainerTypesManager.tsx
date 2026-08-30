import { useEffect, useMemo, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Plus, RotateCcw, Save, Trash2 } from "lucide-react";
import { toast } from "@/hooks/use-toast";
import {
  containerCbm,
  DEFAULT_CONTAINER_TYPES,
  loadContainerTypes,
  nextContainerTypeId,
  saveContainerTypes,
  type ContainerType,
} from "@/lib/container/containerTypesStorage";
import { fmtCbm, fmtDims, fmtKg } from "@/lib/container/units";

const EMPTY: ContainerType = {
  id: "",
  name: "",
  nameEn: "",
  innerLengthMm: 5898,
  innerWidthMm: 2350,
  innerHeightMm: 2350,
  doorWidthMm: 2337,
  doorHeightMm: 2261,
  maxGrossWeightKg: 30480,
  maxPayloadKg: 28130,
  isActive: true,
};

export function ContainerTypesManager({ compact = false }: { compact?: boolean }) {
  const [rows, setRows] = useState<ContainerType[]>([]);
  const [editing, setEditing] = useState<ContainerType | null>(null);

  useEffect(() => {
    setRows(loadContainerTypes());
  }, []);

  const persist = (next: ContainerType[]) => {
    setRows(next);
    saveContainerTypes(next);
  };

  const totals = useMemo(
    () => ({
      active: rows.filter((r) => r.isActive !== false).length,
      all: rows.length,
    }),
    [rows]
  );

  const submit = () => {
    if (!editing) return;
    if (!editing.name.trim()) {
      toast({ title: "اسم النوع مطلوب", variant: "destructive" });
      return;
    }
    if (editing.doorWidthMm > editing.innerWidthMm || editing.doorHeightMm > editing.innerHeightMm) {
      toast({
        title: "فتحة الباب أكبر من المقطع الداخلي",
        description: "راجع عرض وارتفاع الباب — لا يمكن أن يتجاوزا الأبعاد الداخلية.",
        variant: "destructive",
      });
      return;
    }
    const id = editing.id || nextContainerTypeId(rows);
    const record = { ...editing, id };
    const exists = rows.some((r) => r.id === id);
    persist(exists ? rows.map((r) => (r.id === id ? record : r)) : [...rows, record]);
    setEditing(null);
    toast({ title: "تم حفظ نوع الحاوية" });
  };

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
        <div>
          <CardTitle className="text-sm">أنواع الحاويات</CardTitle>
          <p className="text-xs text-muted-foreground">
            {totals.active} نوع مفعّل من {totals.all}
          </p>
        </div>
        <div className="flex gap-1.5">
          <Button size="sm" variant="outline" className="h-8 gap-1 text-xs" onClick={() => { persist(DEFAULT_CONTAINER_TYPES); toast({ title: "تمت استعادة الأنواع الافتراضية" }); }}>
            <RotateCcw className="h-3.5 w-3.5" />
            استعادة الافتراضي
          </Button>
          <Button size="sm" className="h-8 gap-1 text-xs" onClick={() => setEditing({ ...EMPTY })}>
            <Plus className="h-3.5 w-3.5" />
            نوع جديد
          </Button>
        </div>
      </CardHeader>
      <CardContent className="p-0">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="text-right">النوع</TableHead>
                <TableHead className="text-right">الأبعاد الداخلية</TableHead>
                <TableHead className="text-right">فتحة الباب</TableHead>
                <TableHead className="text-right">السعة</TableHead>
                <TableHead className="text-right">الحمولة القصوى</TableHead>
                {!compact && <TableHead className="text-right">الوزن الإجمالي</TableHead>}
                <TableHead className="text-right">مفعّل</TableHead>
                <TableHead className="text-right"></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((t) => (
                <TableRow key={t.id}>
                  <TableCell>
                    <p className="font-medium">{t.name}</p>
                    {t.nameEn && (
                      <p className="text-[11px] text-muted-foreground" dir="ltr">
                        {t.nameEn}
                      </p>
                    )}
                    {t.notes && <p className="text-[11px] text-muted-foreground">{t.notes}</p>}
                  </TableCell>
                  <TableCell className="text-xs">
                    {fmtDims(t.innerLengthMm, t.innerWidthMm, t.innerHeightMm)}
                    <p className="text-[11px] text-muted-foreground" dir="ltr">
                      {t.innerLengthMm} × {t.innerWidthMm} × {t.innerHeightMm} mm
                    </p>
                  </TableCell>
                  <TableCell className="text-xs">
                    {(t.doorWidthMm / 1000).toFixed(3)} × {(t.doorHeightMm / 1000).toFixed(3)} م
                  </TableCell>
                  <TableCell className="text-xs">{fmtCbm(containerCbm(t))}</TableCell>
                  <TableCell className="text-xs">{fmtKg(t.maxPayloadKg)}</TableCell>
                  {!compact && <TableCell className="text-xs">{fmtKg(t.maxGrossWeightKg)}</TableCell>}
                  <TableCell>
                    <Switch
                      checked={t.isActive !== false}
                      onCheckedChange={(v) =>
                        persist(rows.map((r) => (r.id === t.id ? { ...r, isActive: v } : r)))
                      }
                    />
                  </TableCell>
                  <TableCell>
                    <div className="flex gap-1">
                      <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setEditing(t)}>
                        تعديل
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-7 w-7"
                        onClick={() => {
                          persist(rows.filter((r) => r.id !== t.id));
                          toast({ title: "تم حذف النوع" });
                        }}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-destructive" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
              {rows.length === 0 && (
                <TableRow>
                  <TableCell colSpan={8} className="py-8 text-center text-xs text-muted-foreground">
                    لا توجد أنواع حاويات — أضف نوعاً أو استعد الافتراضي
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      </CardContent>

      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-w-2xl" dir="rtl">
          <DialogHeader>
            <DialogTitle>{editing?.id ? "تعديل نوع حاوية" : "نوع حاوية جديد"}</DialogTitle>
          </DialogHeader>
          {editing && (
            <div className="grid gap-3 md:grid-cols-2">
              <Field label="الاسم بالعربية">
                <Input value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
              </Field>
              <Field label="الاسم بالإنجليزية">
                <Input
                  dir="ltr"
                  value={editing.nameEn ?? ""}
                  onChange={(e) => setEditing({ ...editing, nameEn: e.target.value })}
                />
              </Field>
              <NumField
                label="الطول الداخلي (mm)"
                value={editing.innerLengthMm}
                onChange={(v) => setEditing({ ...editing, innerLengthMm: v })}
                hint={`${(editing.innerLengthMm / 1000).toFixed(3)} م`}
              />
              <NumField
                label="العرض الداخلي (mm)"
                value={editing.innerWidthMm}
                onChange={(v) => setEditing({ ...editing, innerWidthMm: v })}
                hint={`${(editing.innerWidthMm / 1000).toFixed(3)} م`}
              />
              <NumField
                label="الارتفاع الداخلي (mm)"
                value={editing.innerHeightMm}
                onChange={(v) => setEditing({ ...editing, innerHeightMm: v })}
                hint={`${(editing.innerHeightMm / 1000).toFixed(3)} م`}
              />
              <NumField
                label="السعة المعلنة (م³) — اختياري"
                value={editing.ratedCbm ?? 0}
                onChange={(v) => setEditing({ ...editing, ratedCbm: v > 0 ? v : undefined })}
                hint={`المحسوبة: ${fmtCbm(
                  (editing.innerLengthMm / 1000) * (editing.innerWidthMm / 1000) * (editing.innerHeightMm / 1000)
                )}`}
              />
              <NumField
                label="عرض فتحة الباب (mm)"
                value={editing.doorWidthMm}
                onChange={(v) => setEditing({ ...editing, doorWidthMm: v })}
              />
              <NumField
                label="ارتفاع فتحة الباب (mm)"
                value={editing.doorHeightMm}
                onChange={(v) => setEditing({ ...editing, doorHeightMm: v })}
              />
              <NumField
                label="الحمولة القصوى (كجم)"
                value={editing.maxPayloadKg}
                onChange={(v) => setEditing({ ...editing, maxPayloadKg: v })}
              />
              <NumField
                label="الوزن الإجمالي الأقصى (كجم)"
                value={editing.maxGrossWeightKg}
                onChange={(v) => setEditing({ ...editing, maxGrossWeightKg: v })}
              />
              <Field label="ملاحظات">
                <Input
                  value={editing.notes ?? ""}
                  onChange={(e) => setEditing({ ...editing, notes: e.target.value })}
                />
              </Field>
              <div className="flex items-center gap-2 pt-6">
                <Switch
                  checked={editing.isActive !== false}
                  onCheckedChange={(v) => setEditing({ ...editing, isActive: v })}
                />
                <Label className="text-xs">مفعّل للاستخدام في التحسين</Label>
              </div>
              <div className="md:col-span-2">
                <Badge variant="secondary" className="text-[11px]">
                  السعة الفعلية المستخدمة في المحرك:{" "}
                  {fmtCbm(
                    editing.ratedCbm && editing.ratedCbm > 0
                      ? editing.ratedCbm
                      : (editing.innerLengthMm / 1000) *
                          (editing.innerWidthMm / 1000) *
                          (editing.innerHeightMm / 1000)
                  )}
                </Badge>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)}>
              إلغاء
            </Button>
            <Button onClick={submit} className="gap-1">
              <Save className="h-4 w-4" />
              حفظ
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <Label className="text-xs">{label}</Label>
      {children}
    </div>
  );
}

function NumField({
  label,
  value,
  onChange,
  hint,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  hint?: string;
}) {
  return (
    <div className="space-y-1">
      <Label className="text-xs">{label}</Label>
      <Input
        type="number"
        min={0}
        value={value}
        onChange={(e) => onChange(Math.max(0, Number(e.target.value) || 0))}
      />
      {hint && <p className="text-[11px] text-muted-foreground">{hint}</p>}
    </div>
  );
}
