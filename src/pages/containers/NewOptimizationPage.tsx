import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Loader2,
  Minimize2,
  Package,
  Plus,
  Save,
  Search,
  Sparkles,
  Trash2,
} from "lucide-react";
import { toast } from "@/hooks/use-toast";
import { useContainerModule } from "@/hooks/useContainerModule";
import { useContainerOptimizer } from "@/hooks/useContainerOptimizer";
import { linesFromSelection, computeShipmentStats } from "@/lib/container/shipmentMath";
import { theoreticalMinContainers } from "@/lib/container/allocation";
import { STRATEGY_LABEL, type OptimizationStrategy } from "@/lib/container/engineTypes";
import {
  nextPlanId,
  nextShipmentId,
  savePlan,
  upsertLoadingShipment,
  loadLoadingShipments,
  type LoadingShipment,
} from "@/lib/container/loadPlanStorage";
import { loadPurchaseInvoiceRows } from "@/lib/purchaseInvoicesStorage";
import { loadSuppliers } from "@/lib/suppliersStorage";
import { ShipmentDashboard } from "@/components/container3d/ShipmentDashboard";
import { ContainerTypePicker } from "@/components/container3d/ContainerTypePicker";
import { installContainerDemoData } from "@/lib/container/demoData";
import { fmtCbm, fmtKg, fmtNum } from "@/lib/container/units";
import { resolveProductBox } from "@/lib/productCatalogStorage";

type Source = LoadingShipment["source"];
type Selection = { productId: string; qty: number };

const STRATEGIES: OptimizationStrategy[] = ["fast", "balanced", "accurate", "deep"];

export default function NewOptimizationPage() {
  const navigate = useNavigate();
  const { shipmentId } = useParams();
  const [params] = useSearchParams();
  const { catalog, activeTypes, refresh } = useContainerModule();
  const optimizer = useContainerOptimizer();

  const [source, setSource] = useState<Source>("manual");
  const [name, setName] = useState("");
  const [notes, setNotes] = useState("");
  const [purchaseInvoiceId, setPurchaseInvoiceId] = useState("");
  const [supplierId, setSupplierId] = useState("");
  const [categoryPath, setCategoryPath] = useState("");
  const [selection, setSelection] = useState<Selection[]>([]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [strategy, setStrategy] = useState<OptimizationStrategy>("balanced");
  const [forceTypeId, setForceTypeId] = useState<string>("");
  const [allowMixed, setAllowMixed] = useState(false);
  const [baseline, setBaseline] = useState<number>(0);

  const invoices = useMemo(() => loadPurchaseInvoiceRows(), []);
  const suppliers = useMemo(() => loadSuppliers(), []);
  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const p of catalog) if (p.categoryPath) set.add(p.categoryPath);
    return [...set].sort();
  }, [catalog]);

  const existingId = shipmentId || params.get("shipment") || "";

  useEffect(() => {
    if (!existingId) return;
    const row = loadLoadingShipments().find((s) => s.id === existingId);
    if (!row) return;
    setSource(row.source);
    setName(row.name);
    setNotes(row.notes ?? "");
    setPurchaseInvoiceId(row.purchaseInvoiceId ?? "");
    setSupplierId(row.supplierId ?? "");
    setCategoryPath(row.categoryPath ?? "");
    setSelection(row.lines.map((l) => ({ productId: l.productId, qty: l.qty })));
  }, [existingId]);

  const lines = useMemo(() => linesFromSelection(selection, catalog), [selection, catalog]);
  const stats = useMemo(() => computeShipmentStats(lines, activeTypes), [lines, activeTypes]);
  const theoMin = useMemo(
    () => (lines.length ? theoreticalMinContainers(lines, activeTypes) : 0),
    [lines, activeTypes]
  );

  useEffect(() => {
    if (!baseline && stats.expectedContainers) setBaseline(stats.expectedContainers);
  }, [stats.expectedContainers, baseline]);

  /* ملء الأصناف من المصدر المختار */
  const fillFromSource = () => {
    if (source === "purchase_invoice") {
      const inv = invoices.find((r) => r.id === purchaseInvoiceId);
      if (!inv?.items?.length) {
        toast({ title: "الفاتورة لا تحتوي أصنافاً", variant: "destructive" });
        return;
      }
      const map = new Map<string, number>();
      for (const it of inv.items) {
        const product =
          catalog.find((p) => p.id === it.productId) ||
          catalog.find((p) => (p.warehouseSku || p.sku) === it.sku) ||
          catalog.find((p) => p.nameAr === it.name);
        if (!product) continue;
        map.set(product.id, (map.get(product.id) ?? 0) + Math.max(1, Number(it.qty) || 0));
      }
      if (!map.size) {
        toast({ title: "لم يتم العثور على أصناف الفاتورة في الكتالوج", variant: "destructive" });
        return;
      }
      setSelection([...map].map(([productId, qty]) => ({ productId, qty })));
      if (!name) setName(`شحنة فاتورة ${inv.id} — ${inv.supplier}`);
      toast({ title: `تم جلب ${map.size} صنف من الفاتورة` });
      return;
    }
    if (source === "supplier") {
      const rows = catalog.filter((p) => p.supplierId === supplierId);
      if (!rows.length) {
        toast({ title: "لا توجد منتجات لهذا المورد", variant: "destructive" });
        return;
      }
      setSelection(rows.map((p) => ({ productId: p.id, qty: Math.max(1, Number(p.openingQty) || 10) })));
      const sup = suppliers.find((s) => s.id === supplierId);
      if (!name && sup) setName(`شحنة ${sup.name}`);
      toast({ title: `تم جلب ${rows.length} صنف` });
      return;
    }
    if (source === "category") {
      const rows = catalog.filter((p) => (p.categoryPath || "") === categoryPath);
      if (!rows.length) {
        toast({ title: "لا توجد منتجات في هذه المجموعة", variant: "destructive" });
        return;
      }
      setSelection(rows.map((p) => ({ productId: p.id, qty: Math.max(1, Number(p.openingQty) || 10) })));
      if (!name) setName(`شحنة ${categoryPath}`);
      toast({ title: `تم جلب ${rows.length} صنف` });
    }
  };

  const setQty = (productId: string, qty: number) =>
    setSelection((prev) => prev.map((s) => (s.productId === productId ? { ...s, qty } : s)));

  const remove = (productId: string) =>
    setSelection((prev) => prev.filter((s) => s.productId !== productId));

  const addProduct = (productId: string) =>
    setSelection((prev) =>
      prev.some((s) => s.productId === productId) ? prev : [...prev, { productId, qty: 10 }]
    );

  const persistShipment = (): LoadingShipment | null => {
    if (!lines.length) {
      toast({ title: "أضف أصنافاً أولاً", variant: "destructive" });
      return null;
    }
    const id = existingId || nextShipmentId();
    const supplier = suppliers.find((s) => s.id === supplierId);
    const row: LoadingShipment = {
      id,
      name: name.trim() || `شحنة ${id}`,
      createdAt: new Date().toISOString(),
      source,
      purchaseInvoiceId: source === "purchase_invoice" ? purchaseInvoiceId : undefined,
      supplierId: supplierId || undefined,
      supplierName: supplier?.name,
      categoryPath: source === "category" ? categoryPath : undefined,
      notes: notes.trim() || undefined,
      lines: lines.map((l) => ({ productId: l.productId, sku: l.sku, name: l.name, qty: l.qty })),
    };
    upsertLoadingShipment(row);
    refresh();
    return row;
  };

  const runOptimization = async (targetContainers?: number) => {
    const row = persistShipment();
    if (!row) return;
    if (!activeTypes.length) {
      toast({ title: "لا توجد أنواع حاويات مفعّلة", variant: "destructive" });
      return;
    }
    try {
      const result = await optimizer.run({
        lines,
        containerTypes: activeTypes,
        strategy,
        forceContainerTypeId: forceTypeId || undefined,
        targetContainers,
        allowMixedTypes: allowMixed,
      });
      const planId = nextPlanId();
      savePlan({
        id: planId,
        shipmentId: row.id,
        shipmentName: row.name,
        createdAt: new Date().toISOString(),
        strategy,
        mode: "ai",
        baselineContainers: baseline || stats.expectedContainers,
        lines,
        result,
      });
      upsertLoadingShipment({ ...row, lastPlanId: planId });
      refresh();
      toast({
        title: `تم التحسين — ${result.containers.length} حاوية`,
        description: `استغلال المساحة ${result.volumeUtilization.toFixed(1)}% · زمن الحساب ${result.elapsedMs} ms`,
      });
      navigate(`/containers/results/${row.id}`);
    } catch (err) {
      toast({
        title: "تعذر تشغيل التحسين",
        description: err instanceof Error ? err.message : undefined,
        variant: "destructive",
      });
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold">تحسين تحميل جديد</h1>
          <p className="text-sm text-muted-foreground">
            اختر مصدر الأصناف والكميات، ثم شغّل المحرك لبناء خطة التحميل الفعلية
          </p>
        </div>
        <div className="flex gap-1.5">
          <Button
            variant="outline"
            size="sm"
            className="gap-1"
            onClick={() => {
              const demo = installContainerDemoData();
              refresh();
              setSource("manual");
              setName(demo.name);
              setNotes(demo.notes ?? "");
              setSelection(demo.lines.map((l) => ({ productId: l.productId, qty: l.qty })));
              toast({ title: "تم تحميل الشحنة التجريبية" });
            }}
          >
            <Sparkles className="h-4 w-4" />
            شحنة تجريبية
          </Button>
          <Button variant="outline" size="sm" className="gap-1" onClick={() => persistShipment() && toast({ title: "تم حفظ الشحنة" })}>
            <Save className="h-4 w-4" />
            حفظ الشحنة
          </Button>
        </div>
      </div>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">مصدر الشحنة</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <Tabs value={source} onValueChange={(v) => setSource(v as Source)}>
            <TabsList className="grid w-full grid-cols-4">
              <TabsTrigger value="purchase_invoice" className="text-xs">فاتورة شراء</TabsTrigger>
              <TabsTrigger value="supplier" className="text-xs">مورد</TabsTrigger>
              <TabsTrigger value="category" className="text-xs">مجموعة منتجات</TabsTrigger>
              <TabsTrigger value="manual" className="text-xs">اختيار يدوي</TabsTrigger>
            </TabsList>
          </Tabs>

          <div className="grid gap-3 md:grid-cols-3">
            {source === "purchase_invoice" && (
              <div className="space-y-1">
                <Label className="text-xs">فاتورة الشراء</Label>
                <Select value={purchaseInvoiceId} onValueChange={setPurchaseInvoiceId}>
                  <SelectTrigger className="h-9">
                    <SelectValue placeholder="اختر فاتورة" />
                  </SelectTrigger>
                  <SelectContent>
                    {invoices.map((inv) => (
                      <SelectItem key={inv.id} value={inv.id}>
                        {inv.id} — {inv.supplier} ({inv.date})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            {(source === "supplier" || source === "purchase_invoice") && (
              <div className="space-y-1">
                <Label className="text-xs">المورد</Label>
                <Select value={supplierId} onValueChange={setSupplierId}>
                  <SelectTrigger className="h-9">
                    <SelectValue placeholder="اختر مورد" />
                  </SelectTrigger>
                  <SelectContent>
                    {suppliers.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            {source === "category" && (
              <div className="space-y-1">
                <Label className="text-xs">مجموعة المنتجات</Label>
                <Select value={categoryPath} onValueChange={setCategoryPath}>
                  <SelectTrigger className="h-9">
                    <SelectValue placeholder="اختر مجموعة" />
                  </SelectTrigger>
                  <SelectContent>
                    {categories.map((c) => (
                      <SelectItem key={c} value={c}>
                        {c}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <div className="space-y-1">
              <Label className="text-xs">اسم الشحنة</Label>
              <Input value={name} onChange={(e) => setName(e.target.value)} className="h-9" placeholder="مثال: شحنة يناير — الصين" />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">عدد الحاويات الحالي (قبل التحسين)</Label>
              <Input
                type="number"
                min={0}
                value={baseline}
                onChange={(e) => setBaseline(Math.max(0, Number(e.target.value) || 0))}
                className="h-9"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {source !== "manual" && (
              <Button size="sm" variant="secondary" className="gap-1" onClick={fillFromSource}>
                <Package className="h-4 w-4" />
                جلب الأصناف من المصدر
              </Button>
            )}
            <Button size="sm" variant="outline" className="gap-1" onClick={() => setPickerOpen(true)}>
              <Plus className="h-4 w-4" />
              إضافة منتجات
            </Button>
            {selection.length > 0 && (
              <Button size="sm" variant="ghost" className="gap-1 text-destructive" onClick={() => setSelection([])}>
                <Trash2 className="h-4 w-4" />
                تفريغ القائمة
              </Button>
            )}
          </div>

          <div className="space-y-1">
            <Label className="text-xs">ملاحظات</Label>
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} className="text-sm" />
          </div>
        </CardContent>
      </Card>

      {lines.length > 0 && (
        <>
          <ShipmentDashboard stats={stats} />

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">أصناف الشحنة والكميات</CardTitle>
              <p className="text-xs text-muted-foreground">
                CBM لكل قطعة يُحسب من أبعاد العبوة — أي تعديل في الكمية يعيد الحساب فوراً
              </p>
            </CardHeader>
            <CardContent className="p-0">
              <ScrollArea className="max-h-[420px]">
                <table className="w-full text-xs">
                  <thead className="sticky top-0 bg-muted/60">
                    <tr className="text-right">
                      <th className="p-2">الصنف</th>
                      <th className="p-2">الأبعاد (mm)</th>
                      <th className="p-2">وزن القطعة</th>
                      <th className="p-2">CBM للقطعة</th>
                      <th className="p-2">الكمية</th>
                      <th className="p-2">إجمالي الوزن</th>
                      <th className="p-2">إجمالي CBM</th>
                      <th className="p-2">قيود</th>
                      <th className="p-2"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {lines.map((l) => {
                      const u = stats.unitCbmBySku[l.sku] ?? 0;
                      return (
                        <tr key={l.productId} className="border-b">
                          <td className="p-2">
                            <p className="font-medium">{l.name}</p>
                            <p className="text-[11px] text-muted-foreground" dir="ltr">{l.sku}</p>
                          </td>
                          <td className="p-2" dir="ltr">
                            {Math.round(l.lengthMm)} × {Math.round(l.widthMm)} × {Math.round(l.heightMm)}
                          </td>
                          <td className="p-2">{fmtKg(l.weightKg)}</td>
                          <td className="p-2">{fmtCbm(u)}</td>
                          <td className="p-2">
                            <Input
                              type="number"
                              min={1}
                              value={l.qty}
                              onChange={(e) => setQty(l.productId, Math.max(1, Number(e.target.value) || 1))}
                              className="h-7 w-20 text-xs"
                            />
                          </td>
                          <td className="p-2 font-medium">{fmtKg(l.qty * l.weightKg)}</td>
                          <td className="p-2 font-medium">{fmtCbm(l.qty * u)}</td>
                          <td className="p-2">
                            <div className="flex flex-wrap gap-1">
                              {l.fragile && <Badge variant="destructive" className="text-[10px]">هش</Badge>}
                              {!l.stackable && <Badge variant="secondary" className="text-[10px]">لا تكديس</Badge>}
                              {l.keepUpright && <Badge variant="secondary" className="text-[10px]">اتجاه ثابت</Badge>}
                              {l.estimated && <Badge variant="outline" className="text-[10px]">تقديري</Badge>}
                            </div>
                          </td>
                          <td className="p-2">
                            <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => remove(l.productId)}>
                              <Trash2 className="h-3.5 w-3.5 text-destructive" />
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot className="bg-muted/40 font-semibold">
                    <tr>
                      <td className="p-2">الإجمالي</td>
                      <td className="p-2"></td>
                      <td className="p-2"></td>
                      <td className="p-2"></td>
                      <td className="p-2">{fmtNum(stats.pieces)} قطعة</td>
                      <td className="p-2">{fmtKg(stats.totalWeightKg)}</td>
                      <td className="p-2">{fmtCbm(stats.totalCbm)}</td>
                      <td className="p-2" colSpan={2}></td>
                    </tr>
                  </tfoot>
                </table>
              </ScrollArea>
            </CardContent>
          </Card>

          <ContainerTypePicker
            types={activeTypes}
            selectedId={forceTypeId}
            onSelect={(id) => setForceTypeId((prev) => (prev === id ? "" : id))}
            lines={lines}
            strategy={strategy}
            allowClear
          />

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">تشغيل المحرك</CardTitle>
              <p className="text-xs text-muted-foreground">
                أقل عدد نظري ممكن حسب الحجم والوزن: <strong>{fmtNum(theoMin)}</strong> حاوية
              </p>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex flex-wrap items-end gap-3">
                <div className="space-y-1">
                  <Label className="text-xs">استراتيجية التحسين</Label>
                  <div className="flex gap-1 rounded-md border p-0.5">
                    {STRATEGIES.map((s) => (
                      <Button
                        key={s}
                        size="sm"
                        variant={strategy === s ? "default" : "ghost"}
                        className="h-7 px-2 text-xs"
                        onClick={() => setStrategy(s)}
                      >
                        {STRATEGY_LABEL[s]}
                      </Button>
                    ))}
                  </div>
                </div>
                <div className="flex items-center gap-2 pb-1">
                  <Switch checked={allowMixed} onCheckedChange={setAllowMixed} />
                  <Label className="text-xs">السماح بخلط أنواع الحاويات</Label>
                </div>
                {forceTypeId && (
                  <Badge variant="secondary" className="mb-1 text-[11px]">
                    مقيّد بنوع: {activeTypes.find((t) => t.id === forceTypeId)?.name}
                  </Badge>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                <Button
                  className="gap-1"
                  disabled={optimizer.running}
                  onClick={() => runOptimization()}
                >
                  {optimizer.running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                  تحسين التحميل بالذكاء الاصطناعي
                </Button>
                <Button
                  variant="secondary"
                  className="gap-1"
                  disabled={optimizer.running}
                  onClick={() => runOptimization(Math.max(1, theoMin))}
                >
                  <Minimize2 className="h-4 w-4" />
                  تقليل عدد الحاويات
                </Button>
                {optimizer.running && (
                  <span className="self-center text-xs text-muted-foreground">{optimizer.progressLabel}</span>
                )}
              </div>
              {optimizer.error && <p className="text-xs text-destructive">{optimizer.error}</p>}
            </CardContent>
          </Card>
        </>
      )}

      <ProductPickerDialog
        open={pickerOpen}
        onOpenChange={setPickerOpen}
        selected={selection.map((s) => s.productId)}
        onAdd={addProduct}
      />
    </div>
  );
}

function ProductPickerDialog({
  open,
  onOpenChange,
  selected,
  onAdd,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  selected: string[];
  onAdd: (productId: string) => void;
}) {
  const { catalog } = useContainerModule();
  const [query, setQuery] = useState("");

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? catalog.filter(
          (p) =>
            (p.nameAr || "").toLowerCase().includes(q) ||
            (p.sku || "").toLowerCase().includes(q) ||
            (p.warehouseSku || "").toLowerCase().includes(q) ||
            (p.categoryPath || "").toLowerCase().includes(q)
        )
      : catalog;
    return list.slice(0, 300);
  }, [catalog, query]);

  const selectedSet = new Set(selected);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl" dir="rtl">
        <DialogHeader>
          <DialogTitle>إضافة منتجات للشحنة</DialogTitle>
        </DialogHeader>
        <div className="relative">
          <Search className="absolute end-2 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="بحث بالاسم أو الكود أو التصنيف…"
            className="pe-8"
          />
        </div>
        <ScrollArea className="h-[420px]">
          <div className="space-y-1 pe-2">
            {rows.map((p) => {
              const box = resolveProductBox(p);
              const inList = selectedSet.has(p.id);
              return (
                <div key={p.id} className="flex items-center gap-2 rounded-md border p-2 text-xs">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{p.nameAr}</p>
                    <p className="text-[11px] text-muted-foreground" dir="ltr">
                      {box.sku} · {Math.round(box.lengthMm)}×{Math.round(box.widthMm)}×{Math.round(box.heightMm)} mm ·{" "}
                      {box.weightKg} kg
                    </p>
                    {p.categoryPath && <p className="text-[11px] text-muted-foreground">{p.categoryPath}</p>}
                  </div>
                  {box.estimated && <Badge variant="outline" className="text-[10px]">أبعاد تقديرية</Badge>}
                  <Button
                    size="sm"
                    variant={inList ? "secondary" : "outline"}
                    className="h-7 text-xs"
                    disabled={inList}
                    onClick={() => onAdd(p.id)}
                  >
                    {inList ? "مضاف" : "إضافة"}
                  </Button>
                </div>
              );
            })}
            {rows.length === 0 && (
              <p className="py-10 text-center text-xs text-muted-foreground">لا توجد نتائج</p>
            )}
          </div>
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
}
