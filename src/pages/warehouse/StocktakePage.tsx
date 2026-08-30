import { useMemo, useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { StatCard } from "@/components/StatCard";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { ClipboardList, CheckCircle, AlertTriangle, Eye, Printer, PlayCircle } from "lucide-react";
import { toast } from "sonner";
import { printTable } from "@/lib/printUtils";
import { Textarea } from "@/components/ui/textarea";
import { useWarehouseStructure } from "@/hooks/useWarehouseStructure";
import { usePersistentRows } from "@/hooks/usePersistentRows";
import {
  applyStocktakeAdjustments,
  inventoryInStocktakeScope,
  type StocktakeLine,
} from "@/lib/inventorySync";

type StocktakeRow = {
  id: string;
  type: string;
  warehouse: string;
  /** فارغ = جرد كامل للمخزن */
  scopeRoom?: string;
  scopeBay?: string;
  scopeColumn?: string;
  scopeShelf?: string;
  date: string;
  dueDate?: string;
  committee: string;
  supervisor?: string;
  totalItems: number;
  matched: number;
  surplus: number;
  deficit: number;
  status: string;
  notes: string;
};

const initialCounts: StocktakeRow[] = [];

const typeLabels: Record<string, string> = {
  periodic: "دوري",
  surprise: "مفاجئ",
  full: "كامل",
  partial: "جزئي",
};
const statusLabels: Record<string, string> = {
  planned: "مخطط",
  in_progress: "جاري",
  completed: "مكتمل",
  approved: "معتمد",
};

function scopeLabel(r: StocktakeRow) {
  if (!r.scopeRoom?.trim()) return "المخزن بالكامل";
  return [
    r.scopeRoom,
    r.scopeBay?.trim() || "—",
    r.scopeColumn?.trim() || "—",
    r.scopeShelf?.trim() || "—",
  ].join(" ← ");
}

export default function StocktakePage() {
  const warehouses = useWarehouseStructure();
  const warehouseNames = useMemo(() => warehouses.map((w) => w.name), [warehouses]);
  const [counts, setCounts] = usePersistentRows<StocktakeRow>("erp_stocktake_v1", initialCounts);
  const [viewItem, setViewItem] = useState<StocktakeRow | null>(null);
  const [reconcileOpen, setReconcileOpen] = useState(false);
  const [reconcileTarget, setReconcileTarget] = useState<StocktakeRow | null>(null);
  const [countLines, setCountLines] = useState<StocktakeLine[]>([]);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    type: "periodic",
    warehouse: "",
    scopeRoom: "",
    scopeBay: "",
    scopeColumn: "",
    scopeShelf: "",
    date: "",
    dueDate: "",
    committee: "",
    supervisor: "",
    notes: "",
  });

  const defaultWarehouse = warehouseNames[0] ?? "";
  const formWh = warehouses.find((w) => w.name === form.warehouse);
  const formRoom = formWh?.rooms.find((r) => r.name === form.scopeRoom);
  const formBay = formRoom?.bays.find((b) => b.name === form.scopeBay);
  const formColumn = formBay?.columns.find((c) => c.name === form.scopeColumn);
  const shelfOptionsForScope = useMemo(() => {
    if (!formBay?.columns?.length) return [];
    if (!form.scopeColumn.trim()) {
      return formBay.columns.flatMap((c) =>
        c.slots.map((s) => ({ key: `${c.id}-${s.id}`, name: s.name }))
      );
    }
    return (formColumn?.slots ?? []).map((s) => ({ key: s.id, name: s.name }));
  }, [formBay, form.scopeColumn, formColumn]);

  const columns = [
    { key: "id", label: "رقم الجرد" },
    {
      key: "type",
      label: "النوع",
      render: (v: string) => <Badge variant="outline">{typeLabels[v]}</Badge>,
    },
    { key: "warehouse", label: "المخزن المجرد" },
    {
      key: "scope",
      label: "نطاق الجرد",
      render: (_: unknown, row: StocktakeRow) => (
        <span className="text-xs text-muted-foreground">{scopeLabel(row)}</span>
      ),
    },
    { key: "date", label: "تاريخ البدء" },
    {
      key: "dueDate",
      label: "موعد الانتهاء",
      render: (_: unknown, row: StocktakeRow) => row.dueDate || "—",
    },
    { key: "totalItems", label: "إجمالي الأصناف" },
    {
      key: "matched",
      label: "مطابق",
      render: (v: number) => <span className="text-green-600">{v}</span>,
    },
    {
      key: "deficit",
      label: "عجز",
      render: (v: number) =>
        v > 0 ? <span className="text-red-600">{v}</span> : "0",
    },
    {
      key: "surplus",
      label: "فائض",
      render: (v: number) =>
        v > 0 ? <span className="text-blue-600">{v}</span> : "0",
    },
    {
      key: "status",
      label: "الحالة",
      render: (v: string) => (
        <Badge
          variant={
            v === "completed" ? "secondary" : v === "approved" ? "default" : "outline"
          }
        >
          {statusLabels[v]}
        </Badge>
      ),
    },
    {
      key: "actions",
      label: "",
      render: (_: unknown, row: StocktakeRow) => (
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8"
          onClick={(e) => {
            e.stopPropagation();
            setViewItem(row);
          }}
        >
          <Eye className="h-4 w-4" />
        </Button>
      ),
    },
  ];

  const handleSave = () => {
    if (!form.warehouse) {
      toast.error("اختر المخزن المراد جرده");
      return;
    }
    const startDate = form.date || new Date().toISOString().split("T")[0];
    setCounts([
      {
        id: `SC-${String(counts.length + 1).padStart(3, "0")}`,
        type: form.type,
        warehouse: form.warehouse,
        scopeRoom: form.scopeRoom.trim() || undefined,
        scopeBay: form.scopeBay.trim() || undefined,
        scopeColumn: form.scopeColumn.trim() || undefined,
        scopeShelf: form.scopeShelf.trim() || undefined,
        date: startDate,
        dueDate: form.dueDate.trim() || undefined,
        committee: form.committee,
        supervisor: form.supervisor.trim() || undefined,
        notes: form.notes,
        totalItems: 0,
        matched: 0,
        surplus: 0,
        deficit: 0,
        status: "planned",
      },
      ...counts,
    ]);
    setOpen(false);
    toast.success("تم إنشاء أمر الجرد للمخزن المحدد");
  };

  const openReconcile = (row: StocktakeRow) => {
    if (row.status === "approved") {
      toast.info("الجرد معتمد بالفعل");
      return;
    }
    const items = inventoryInStocktakeScope(row.warehouse, {
      roomName: row.scopeRoom,
      bayName: row.scopeBay,
      columnName: row.scopeColumn,
      shelfName: row.scopeShelf,
    });
    setReconcileTarget(row);
    setCountLines(
      items.map((it) => ({
        sku: it.productCode || it.id,
        productName: it.name,
        systemQty: it.qty || 0,
        countedQty: it.qty || 0,
      }))
    );
    setReconcileOpen(true);
    if (row.status === "planned") {
      setCounts((prev) =>
        prev.map((c) =>
          c.id === row.id ? { ...c, status: "in_progress", totalItems: items.length } : c
        )
      );
    }
  };

  const doApproveStocktake = () => {
    if (!reconcileTarget) return;
    if (!countLines.length) {
      toast.error("لا توجد أصناف في نطاق الجرد");
      return;
    }
    try {
      const result = applyStocktakeAdjustments(
        reconcileTarget.id,
        reconcileTarget.warehouse,
        countLines,
        {
          bayName: reconcileTarget.scopeBay,
          shelfName: reconcileTarget.scopeShelf,
        }
      );
      setCounts((prev) =>
        prev.map((c) =>
          c.id === reconcileTarget.id
            ? {
                ...c,
                status: "approved",
                totalItems: result.totalItems,
                matched: result.matched,
                surplus: result.surplus,
                deficit: result.deficit,
              }
            : c
        )
      );
      toast.success(
        `تم اعتماد الجرد: ${result.matched} مطابق، فائض ${result.surplus}، عجز ${result.deficit}`
      );
      setReconcileOpen(false);
      setReconcileTarget(null);
      setCountLines([]);
      if (viewItem?.id === reconcileTarget.id) {
        setViewItem(null);
      }
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="الجرد"
        subtitle="مسار القائمة: /stocktake — اربط أمر الجرد بالمخزن واختيارياً بغرفة/باكية/عمود/رف؛ طابق النتائج مع «المخزون» وسجّل عجزاً وفائضاً."
        actionLabel="جرد جديد"
        onAction={() => {
          if (!warehouseNames.length) {
            toast.error("لا توجد مخازن. أضف مخزناً أولاً من «إدارة المخازن».");
            return;
          }
          setForm({
            type: "periodic",
            warehouse: defaultWarehouse,
            scopeRoom: "",
            scopeBay: "",
            scopeColumn: "",
            scopeShelf: "",
            date: new Date().toISOString().split("T")[0],
            dueDate: "",
            committee: "",
            supervisor: "",
            notes: "",
          });
          setOpen(true);
        }}
        onPrint={() => printTable({ title: "الجرد", columns, data: counts })}
      />

      <Card className="border-primary/20 bg-primary/5">
        <CardContent className="pt-4 text-sm text-muted-foreground space-y-2">
          <p>
            <strong className="text-foreground">أين الجرد؟</strong> من القائمة الجانبية:
            قسم <strong className="text-foreground">الجرد</strong> في القائمة الرئيسية.
            المسار:{" "}
            <span className="font-mono text-xs" dir="ltr">
              /stocktake
            </span>
          </p>
          <p>
            كل سطر في الجدول هو <strong className="text-foreground">عملية جرد</strong>{" "}
            مرتبطة بـ <strong className="text-foreground">مخزن محدد</strong> يختاره عند
            الإنشاء.
          </p>
          <p>
            <strong className="text-foreground">كيف يدخل الجرد؟</strong> اضغط «جرد جديد»،
            اختر نوع الجرد والمخزن والتاريخ ولجنة الجرد، ثم أنشئ الأمر. عملياً تُقارن
            الكميات الفعلية على الأرض مع ما هو مسجل في شاشة{" "}
            <strong className="text-foreground">المخزون</strong> لنفس المخزن (مخزن ←
            غرفة ← باكية ← عمود ← رف). إذا احتجت نقل بضاعة بين مواقع قبل أو بعد الجرد، استخدم{" "}
            <strong className="text-foreground">نقل البضاعة</strong> من نفس مجموعة
            المخازن.
          </p>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard
          title="عمليات جرد"
          value={String(counts.length)}
          icon={ClipboardList}
          iconColor="bg-primary/10 text-primary"
        />
        <StatCard
          title="مكتمل"
          value={String(counts.filter((c) => c.status === "completed").length)}
          icon={CheckCircle}
          iconColor="bg-success/10 text-success"
        />
        <StatCard
          title="إجمالي العجز"
          value={String(counts.reduce((s, c) => s + c.deficit, 0))}
          icon={AlertTriangle}
          iconColor="bg-destructive/10 text-destructive"
        />
      </div>
      <DataTable columns={columns} data={counts} onRowClick={(row) => setViewItem(row)} />

      <Dialog open={!!viewItem} onOpenChange={() => setViewItem(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>تفاصيل الجرد - {viewItem?.id}</DialogTitle>
          </DialogHeader>
          {viewItem && (
            <div className="space-y-2 py-4">
              {Object.entries({
                "رقم الجرد": viewItem.id,
                النوع: typeLabels[viewItem.type],
                "المخزن المجرد": viewItem.warehouse,
                "نطاق الجرد": scopeLabel(viewItem),
                "تاريخ البدء": viewItem.date,
                "موعد الانتهاء": viewItem.dueDate || "—",
                "لجنة الجرد": viewItem.committee || "—",
                "مشرف الجرد": viewItem.supervisor || "—",
                "إجمالي الأصناف": viewItem.totalItems,
                مطابق: viewItem.matched,
                عجز: viewItem.deficit,
                فائض: viewItem.surplus,
                الحالة: statusLabels[viewItem.status],
                ملاحظات: viewItem.notes || "—",
              }).map(([k, v]) => (
                <div
                  key={k}
                  className="flex justify-between border-b border-border/50 pb-1.5"
                >
                  <span className="text-sm text-muted-foreground">{k}</span>
                  <span className="text-sm font-medium">{String(v)}</span>
                </div>
              ))}
            </div>
          )}
          {viewItem && viewItem.status !== "approved" && (
            <DialogFooter>
              <Button onClick={() => openReconcile(viewItem)}>
                <PlayCircle className="h-4 w-4 ml-1" />
                تنفيذ واعتماد الجرد
              </Button>
            </DialogFooter>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={reconcileOpen} onOpenChange={(v) => { setReconcileOpen(v); if (!v) { setReconcileTarget(null); setCountLines([]); } }}>
        <DialogContent className="sm:max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>اعتماد الجرد - {reconcileTarget?.id}</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            أدخل الكمية الفعلية المعدودة لكل صنف. سيتم تعديل المخزون تلقائياً عند الاعتماد.
          </p>
          {countLines.length === 0 ? (
            <p className="py-6 text-center text-muted-foreground">لا توجد أصناف مسجلة في نطاق الجرد المحدد.</p>
          ) : (
            <div className="space-y-2 py-2 max-h-[50vh] overflow-y-auto">
              {countLines.map((line, idx) => {
                const diff = line.countedQty - line.systemQty;
                return (
                  <div key={line.sku} className="grid grid-cols-12 gap-2 items-center border rounded-md p-2 text-sm">
                    <div className="col-span-5 font-medium truncate" title={line.productName}>{line.productName}</div>
                    <div className="col-span-2 text-muted-foreground text-xs">{line.sku}</div>
                    <div className="col-span-2 text-center">نظام: {line.systemQty}</div>
                    <div className="col-span-2">
                      <Input
                        type="number"
                        min={0}
                        value={line.countedQty}
                        onChange={(e) => {
                          const v = Math.max(0, Number(e.target.value) || 0);
                          setCountLines((prev) =>
                            prev.map((l, i) => (i === idx ? { ...l, countedQty: v } : l))
                          );
                        }}
                      />
                    </div>
                    <div className={`col-span-1 text-xs text-center ${diff > 0 ? "text-blue-600" : diff < 0 ? "text-red-600" : "text-green-600"}`}>
                      {diff === 0 ? "✓" : diff > 0 ? `+${diff}` : diff}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setReconcileOpen(false)}>إلغاء</Button>
            <Button onClick={doApproveStocktake} disabled={!countLines.length}>
              <CheckCircle className="h-4 w-4 ml-1" />
              اعتماد وتطبيق على المخزون
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>أمر جرد جديد</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div>
              <Label>نوع الجرد</Label>
              <Select
                value={form.type}
                onValueChange={(v) => setForm({ ...form, type: v })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(typeLabels).map(([k, v]) => (
                    <SelectItem key={k} value={k}>
                      {v}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>المخزن المراد جرده</Label>
              <Select
                value={form.warehouse}
                onValueChange={(v) =>
                  setForm({
                    ...form,
                    warehouse: v,
                    scopeRoom: "",
                    scopeBay: "",
                    scopeColumn: "",
                    scopeShelf: "",
                  })
                }
              >
                <SelectTrigger>
                  <SelectValue placeholder="اختر المخزن" />
                </SelectTrigger>
                <SelectContent>
                  {warehouseNames.map((name) => (
                    <SelectItem key={name} value={name}>
                      {name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <p className="text-xs text-muted-foreground">
              نطاق اختياري: اترك الحقول التالية فارغة لجرد المخزن بالكامل، أو حدد غرفة ثم باكية ثم عموداً (أو «كل الأعمدة») ثم رفاً لجرد جزئي.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <Label>غرفة</Label>
                <Select
                  value={form.scopeRoom || "__all__"}
                  onValueChange={(v) =>
                    setForm({
                      ...form,
                      scopeRoom: v === "__all__" ? "" : v,
                      scopeBay: "",
                      scopeColumn: "",
                      scopeShelf: "",
                    })
                  }
                >
                  <SelectTrigger>
                    <SelectValue placeholder="كل الغرف" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__all__">كل الغرف</SelectItem>
                    {formWh?.rooms.map((r) => (
                      <SelectItem key={r.id} value={r.name}>
                        {r.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>باكية</Label>
                <Select
                  value={form.scopeBay || "__all__"}
                  onValueChange={(v) =>
                    setForm({
                      ...form,
                      scopeBay: v === "__all__" ? "" : v,
                      scopeColumn: "",
                      scopeShelf: "",
                    })
                  }
                  disabled={!form.scopeRoom}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="كل الباكيات" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__all__">كل الباكيات</SelectItem>
                    {formRoom?.bays.map((b) => (
                      <SelectItem key={b.id} value={b.name}>
                        {b.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>عمود</Label>
                <Select
                  value={form.scopeColumn || "__all__"}
                  onValueChange={(v) =>
                    setForm({
                      ...form,
                      scopeColumn: v === "__all__" ? "" : v,
                      scopeShelf: "",
                    })
                  }
                  disabled={!form.scopeBay}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="كل الأعمدة" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__all__">كل الأعمدة</SelectItem>
                    {(formBay?.columns ?? []).map((c) => (
                      <SelectItem key={c.id} value={c.name}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>رف</Label>
                <Select
                  value={form.scopeShelf || "__all__"}
                  onValueChange={(v) =>
                    setForm({
                      ...form,
                      scopeShelf: v === "__all__" ? "" : v,
                    })
                  }
                  disabled={!form.scopeBay}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="كل الرفوف" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__all__">كل الرفوف</SelectItem>
                    {shelfOptionsForScope.map((s) => (
                      <SelectItem key={s.key} value={s.name}>
                        {s.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label>تاريخ بدء الجرد</Label>
                <Input
                  type="date"
                  value={form.date}
                  onChange={(e) => setForm({ ...form, date: e.target.value })}
                />
              </div>
              <div>
                <Label>موعد انتهاء متوقع</Label>
                <Input
                  type="date"
                  value={form.dueDate}
                  onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
                />
              </div>
            </div>
            <div>
              <Label>لجنة الجرد</Label>
              <Input
                value={form.committee}
                onChange={(e) => setForm({ ...form, committee: e.target.value })}
                placeholder="أسماء أعضاء اللجنة"
              />
            </div>
            <div>
              <Label>مشرف / مسؤول الجرد</Label>
              <Input
                value={form.supervisor}
                onChange={(e) => setForm({ ...form, supervisor: e.target.value })}
                placeholder="اسم المشرف"
              />
            </div>
            <div>
              <Label>ملاحظات وتعليمات ميدانية</Label>
              <Textarea
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                rows={3}
                placeholder="أدوات العد، قوائم مرجعية من المخزون، إلخ"
              />
            </div>
          </div>
          <DialogFooter>
            <Button onClick={handleSave} disabled={!warehouseNames.length}>
              إنشاء
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
