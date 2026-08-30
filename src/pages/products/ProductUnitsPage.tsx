import { useEffect, useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Plus, Trash2, Edit } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  loadUnits,
  saveUnits,
  metaId,
  computePiecesPerUnit,
  formatInnerUnitsLabel,
  describePiecesAsUnits,
  isPieceUnit,
  type ProductUnit,
  type UnitInnerLink,
} from "@/lib/productMetaStorage";

const emptyForm = {
  name: "",
  shortName: "",
  piecesPerUnit: "1",
  innerUnits: [] as UnitInnerLink[],
  pairKind: "" as "" | "matched" | "mixed",
};

export default function ProductUnitsPage() {
  const [units, setUnits] = useState<ProductUnit[]>(() => loadUnits());
  const [form, setForm] = useState({ ...emptyForm });
  const [editItem, setEditItem] = useState<ProductUnit | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [innerPick, setInnerPick] = useState("");

  useEffect(() => {
    saveUnits(units);
  }, [units]);

  /** إعادة تحميل عند الرجوع للصفحة بعد تعديل من شاشة المنتج */
  useEffect(() => {
    const reload = () => {
      const fresh = loadUnits();
      setUnits((prev) =>
        JSON.stringify(prev) === JSON.stringify(fresh) ? prev : fresh
      );
    };
    const onVis = () => {
      if (document.visibilityState === "visible") reload();
    };
    window.addEventListener("focus", reload);
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("storage", reload);
    window.addEventListener("erp-units-changed", reload);
    return () => {
      window.removeEventListener("focus", reload);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("storage", reload);
      window.removeEventListener("erp-units-changed", reload);
    };
  }, []);

  const draftUnit = (overrides?: Partial<ProductUnit>): ProductUnit => ({
    id: editItem?.id || "DRAFT",
    name: form.name.trim() || "مسودة",
    shortName: form.shortName.trim(),
    piecesPerUnit: Math.max(1, Number(form.piecesPerUnit) || 1),
    innerUnits: form.innerUnits.length ? form.innerUnits : undefined,
    pairKind: form.pairKind === "matched" || form.pairKind === "mixed" ? form.pairKind : undefined,
    ...overrides,
  });

  const previewPieces = () => {
    const draft = draftUnit();
    const pool = editItem
      ? units.map((u) => (u.id === editItem.id ? draft : u))
      : [draft, ...units];
    return computePiecesPerUnit(draft, pool);
  };

  const addInnerUnit = (unitId: string) => {
    const u = units.find((x) => x.id === unitId);
    if (!u) return;
    if (editItem && u.id === editItem.id) {
      toast.error("لا يمكن إضافة الوحدة داخل نفسها");
      return;
    }
    if (form.innerUnits.some((i) => i.unitId === u.id || i.unitName === u.name)) {
      toast.error("الوحدة الداخلية مضافة بالفعل");
      return;
    }
    setForm((f) => ({
      ...f,
      innerUnits: [...f.innerUnits, { unitId: u.id, unitName: u.name, qty: 1 }],
    }));
    setInnerPick("");
  };

  const addUnit = () => {
    if (!form.name.trim()) {
      toast.error("أدخل اسم الوحدة");
      return;
    }
    if (units.some((u) => u.name.trim() === form.name.trim())) {
      toast.error("هذه الوحدة موجودة بالفعل");
      return;
    }
    const row: ProductUnit = {
      id: metaId("U"),
      name: form.name.trim(),
      shortName: form.shortName.trim(),
      piecesPerUnit: Math.max(1, Number(form.piecesPerUnit) || 1),
      innerUnits: form.innerUnits.length ? form.innerUnits : undefined,
      pairKind: form.pairKind === "matched" || form.pairKind === "mixed" ? form.pairKind : undefined,
    };
    row.piecesPerUnit = computePiecesPerUnit(row, [row, ...units]);
    setUnits([row, ...units]);
    setForm({ ...emptyForm });
    toast.success(`تمت إضافة «${form.name.trim()}»`);
  };

  const openEdit = (u: ProductUnit) => {
    setEditItem(u);
    setForm({
      name: u.name,
      shortName: u.shortName,
      piecesPerUnit: String(u.piecesPerUnit ?? 1),
      innerUnits: (u.innerUnits || []).map((i) => ({ ...i })),
      pairKind: u.pairKind || "",
    });
    setInnerPick("");
    setEditOpen(true);
  };

  const saveEdit = () => {
    if (!editItem) return;
    if (!form.name.trim()) {
      toast.error("أدخل اسم الوحدة");
      return;
    }
    const nextRow: ProductUnit = {
      ...editItem,
      name: form.name.trim(),
      shortName: form.shortName.trim(),
      piecesPerUnit: Math.max(1, Number(form.piecesPerUnit) || 1),
      innerUnits: form.innerUnits.length ? form.innerUnits : undefined,
      pairKind: form.pairKind === "matched" || form.pairKind === "mixed" ? form.pairKind : undefined,
    };
    const pool = units.map((u) => (u.id === editItem.id ? nextRow : u));
    nextRow.piecesPerUnit = computePiecesPerUnit(nextRow, pool);
    setUnits(pool.map((u) => (u.id === editItem.id ? nextRow : u)));
    setEditOpen(false);
    setEditItem(null);
    setForm({ ...emptyForm });
    toast.success("تم تعديل الوحدة وربط الوحدات الداخلية");
  };

  const InnerUnitsEditor = (
    <div className="rounded-lg border border-primary/25 bg-primary/5 p-3 space-y-3">
      <div>
        <Label className="text-sm font-semibold">وحدات داخلية (مربوطة)</Label>
        <p className="text-[11px] text-muted-foreground mt-0.5">
          مثال: كرتونة تحتوي 12 دستة، والدستة تحتوي 12 قطعة — العدد الكلي يُحسب تلقائياً.
        </p>
      </div>
      {form.innerUnits.length > 0 && (
        <div className="space-y-2">
          {form.innerUnits.map((inner, idx) => (
            <div
              key={`${inner.unitId || inner.unitName}-${idx}`}
              className="flex flex-wrap items-end gap-2 rounded-md border bg-background p-2"
            >
              <div className="flex-1 min-w-[8rem]">
                <Label className="text-xs">الوحدة الداخلية</Label>
                <Input className="h-9 bg-muted" value={inner.unitName} readOnly />
              </div>
              <div className="w-24">
                <Label className="text-xs">العدد</Label>
                <Input
                  type="number"
                  min={1}
                  className="h-9"
                  value={inner.qty}
                  onChange={(e) => {
                    const qty = Math.max(1, Number(e.target.value) || 1);
                    setForm((f) => ({
                      ...f,
                      innerUnits: f.innerUnits.map((x, i) => (i === idx ? { ...x, qty } : x)),
                    }));
                  }}
                />
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-9 w-9 text-destructive"
                onClick={() =>
                  setForm((f) => ({
                    ...f,
                    innerUnits: f.innerUnits.filter((_, i) => i !== idx),
                  }))
                }
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          ))}
        </div>
      )}
      <div className="flex flex-wrap gap-2 items-end">
        <div className="flex-1 min-w-[10rem]">
          <Label className="text-xs">إضافة وحدة داخلية</Label>
          <Select
            value={innerPick || undefined}
            onValueChange={(v) => {
              setInnerPick(v);
              addInnerUnit(v);
            }}
          >
            <SelectTrigger>
              <SelectValue placeholder="اختر وحدة…" />
            </SelectTrigger>
            <SelectContent>
              {units
                .filter((u) => !editItem || u.id !== editItem.id)
                .filter(
                  (u) =>
                    !form.innerUnits.some((i) => i.unitId === u.id || i.unitName === u.name)
                )
                .map((u) => (
                  <SelectItem key={u.id} value={u.id}>
                    {u.name} (= {u.piecesPerUnit} قطعة)
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      <p className="text-xs text-primary font-medium">
        الإجمالي المحسوب: {previewPieces().toLocaleString("ar-EG")} قطعة
      </p>
    </div>
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="إضافة الوحدات"
        subtitle="الاسم · وحدات داخلية بعددها · الكل مربوط ببعضه ويُحسب تلقائياً"
      />

      <Card className="max-w-2xl">
        <CardHeader>
          <CardTitle className="text-lg">إضافة وحدة جديدة</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label>الاسم</Label>
              <Input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="مثال: كرتونة"
              />
            </div>
            <div>
              <Label>اسم مختصر</Label>
              <Input
                value={form.shortName}
                onChange={(e) => setForm({ ...form, shortName: e.target.value })}
                placeholder="ك"
              />
            </div>
          </div>
          {InnerUnitsEditor}
          {(form.name.trim() === "جوز" || form.pairKind) && (
            <div>
              <Label>نوع الجوز</Label>
              <Select
                value={form.pairKind || "mixed"}
                onValueChange={(v) => setForm({ ...form, pairKind: v as "matched" | "mixed" })}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="mixed">غير متناسق (يمين+شمال)</SelectItem>
                  <SelectItem value="matched">متناسق (يمين+يمين أو شمال+شمال)</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}
          {!form.innerUnits.length && (
            <div>
              <Label>تحتوي على كام قطعة؟ (إن لم تضف وحدات داخلية)</Label>
              <Input
                type="number"
                min={1}
                value={form.piecesPerUnit}
                onChange={(e) => setForm({ ...form, piecesPerUnit: e.target.value })}
                placeholder="مثال: 12"
              />
              {Number(form.piecesPerUnit) > 1 && (
                <p className="text-xs text-primary mt-1">
                  = {describePiecesAsUnits(Number(form.piecesPerUnit) || 0, units) || `${form.piecesPerUnit} قطعة`}
                </p>
              )}
            </div>
          )}
          <Button onClick={addUnit}>
            <Plus className="h-4 w-4 ml-1" />
            إضافة وحدة
          </Button>
        </CardContent>
      </Card>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 max-w-4xl">
        {units.length === 0 ? (
          <p className="text-sm text-muted-foreground col-span-full">لا توجد وحدات مسجّلة</p>
        ) : (
          units.map((u) => (
            <Card key={u.id}>
              <CardContent className="flex items-start justify-between p-4 gap-2">
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-medium">{u.name}</span>
                    {u.shortName && (
                      <Badge variant="outline" className="text-xs">
                        {u.shortName}
                      </Badge>
                    )}
                  </div>
                  <p className="text-sm text-muted-foreground">{formatInnerUnitsLabel(u)}</p>
                  {u.pairKind && (
                    <p className="text-[11px] text-muted-foreground">
                      الجوز: {u.pairKind === "matched" ? "متناسق" : "غير متناسق"}
                    </p>
                  )}
                  {(u.innerUnits || []).length > 0 && (
                    <ul className="text-[11px] text-muted-foreground space-y-0.5 mt-1">
                      {u.innerUnits!.map((i, idx) => (
                        <li key={`${i.unitName}-${idx}`}>
                          ← {i.qty} × {i.unitName}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                <div className="flex shrink-0">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    onClick={() => openEdit(u)}
                  >
                    <Edit className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 text-destructive"
                    disabled={isPieceUnit(u)}
                    title={isPieceUnit(u) ? "وحدة القطعة أساس لا تُحذف" : "حذف"}
                    onClick={() => {
                      if (isPieceUnit(u)) {
                        toast.error("لا يمكن حذف وحدة القطعة — هي وحدة الأساس");
                        return;
                      }
                      setUnits(units.filter((x) => x.id !== u.id));
                      toast.success("تم الحذف");
                    }}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))
        )}
      </div>

      <Dialog
        open={editOpen}
        onOpenChange={(v) => {
          setEditOpen(v);
          if (!v) {
            setEditItem(null);
            setForm({ ...emptyForm });
            setInnerPick("");
          }
        }}
      >
        <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>تعديل الوحدة</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div>
              <Label>الاسم</Label>
              <Input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </div>
            <div>
              <Label>اسم مختصر</Label>
              <Input
                value={form.shortName}
                onChange={(e) => setForm({ ...form, shortName: e.target.value })}
              />
            </div>
            {InnerUnitsEditor}
            {(form.name.trim() === "جوز" || form.pairKind) && (
              <div>
                <Label>نوع الجوز</Label>
                <Select
                  value={form.pairKind || "mixed"}
                  onValueChange={(v) => setForm({ ...form, pairKind: v as "matched" | "mixed" })}
                >
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="mixed">غير متناسق (يمين+شمال)</SelectItem>
                    <SelectItem value="matched">متناسق (يمين+يمين أو شمال+شمال)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}
            {!form.innerUnits.length && (
              <div>
                <Label>تحتوي على كام قطعة؟</Label>
                <Input
                  type="number"
                  min={1}
                  value={form.piecesPerUnit}
                  onChange={(e) => setForm({ ...form, piecesPerUnit: e.target.value })}
                />
              </div>
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setEditOpen(false)}>
              إلغاء
            </Button>
            <Button type="button" onClick={saveEdit}>
              حفظ
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
