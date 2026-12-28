import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  Box,
  Boxes,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Footprints,
  Grid3X3,
  Hand,
  Layers,
  Lightbulb,
  Maximize2,
  Minimize2,
  Package,
  PieChart,
  Ruler,
  Search,
  Sparkles,
  Warehouse,
  Weight,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { StatCard } from "@/components/StatCard";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import {
  loadCatalog,
  saveCatalog,
  DEFAULT_CATALOG,
  catalogProductsPendingPlacement,
  markProductPlaced,
  resolveProductBox,
  catalogUnplacedQty,
} from "@/lib/productCatalogStorage";
import { loadWarehouses } from "@/lib/warehouses";
import { filterWarehousesByScope } from "@/lib/accessScope";
import { useAuth } from "@/hooks/useAuth";
import { buildPlanLayouts, guessPlanForWarehouse } from "@/lib/slotting/warehousePlans";
import {
  appendLocationHistory,
  findBin,
  layoutsByWarehouse,
  loadLocationHistory,
  loadProductLocations,
  loadSlottingPlans,
  saveProductLocations,
  saveSlottingPlans,
  type PlannedPlacement,
  type ProductLocation,
  type SlottingMode,
  type SlottingPlan,
  type WarehouseLayout,
} from "@/lib/slotting/layoutStorage";
import { rankBinsForItem } from "@/lib/slotting/optimizer";
import { useSlottingOptimizer } from "@/hooks/useSlottingOptimizer";
import { WarehouseViewer3D, type WarehouseViewPreset } from "@/components/slotting/WarehouseViewer3D";
import { WarehouseWalkthrough } from "@/components/slotting/WarehouseWalkthrough";
import { answerSlottingChat } from "@/lib/slotting/chatEngine";
import { polishAnswer } from "@/lib/ai/provider";
import { exportSlottingExcel, farFastItems, slottingAlerts } from "@/lib/slotting/reports";
import { receiveStock } from "@/lib/stockMovementsStorage";
import { recomputeWarehouseOccupancy } from "@/lib/warehouseOccupancy";
import type { ScoreItem } from "@/lib/slotting/scoring";
import {
  SLOTTING_TRIAL_SIZES,
  applyTrialSizeToItem,
  formatTrialSizeCm,
  loadTrialSizeId,
  saveTrialSizeId,
  trialSizeById,
  type TrialSizeId,
} from "@/lib/slotting/trialSizes";
import {
  binOccupancy,
  describeBinLocation,
  emptyBins,
  layoutKpis,
  occupiedBinIds,
} from "@/lib/slotting/locationLabels";
import { pickDistanceMm } from "@/lib/slotting/scoring";

function velocityForIndex(i: number, n: number): ScoreItem["velocity"] {
  if (n <= 1) return "B";
  const r = i / n;
  if (r < 0.2) return "A";
  if (r < 0.5) return "B";
  return "C";
}

function velocityLabel(v: ScoreItem["velocity"]) {
  if (v === "A") return "سريع";
  if (v === "C") return "بطيء";
  return "متوسط";
}

const MODE_OPTIONS: { value: SlottingMode; label: string }[] = [
  { value: "fast", label: "سريع" },
  { value: "balanced", label: "متوازن" },
  { value: "space", label: "أفضل مساحة" },
  { value: "picking", label: "أفضل تجهيز" },
  { value: "reorg", label: "إعادة تنظيم كاملة" },
];

const VIEW_PRESETS: { id: WarehouseViewPreset; label: string }[] = [
  { id: "iso", label: "منظور" },
  { id: "top", label: "علوي" },
  { id: "front", label: "أمامي" },
  { id: "side", label: "جانبي" },
];

const NAVY_PILL = "btn-section-gradient border-0 text-white hover:text-white";

function toolBtn(on: boolean) {
  return cn("h-8 rounded-full px-3 text-xs", on && NAVY_PILL);
}

function itemsFromPending(trialId: TrialSizeId): ScoreItem[] {
  const pending = catalogProductsPendingPlacement();
  const preset = trialSizeById(trialId);
  return pending.map((p, i) => {
    const box = resolveProductBox(p);
    const base: ScoreItem = {
      productId: p.id,
      sku: box.sku,
      name: box.name,
      lengthMm: box.lengthMm,
      widthMm: box.widthMm,
      heightMm: box.heightMm,
      weightKg: box.weightKg,
      fragile: box.fragile,
      category: p.categoryPath || p.categoryId,
      velocity: velocityForIndex(i, pending.length),
    };
    return preset ? applyTrialSizeToItem(base, preset) : base;
  });
}

export function SlottingWorkspace({ onRequestManual }: { onRequestManual?: () => void }) {
  const { isAdmin, accessScope } = useAuth();
  const warehouses = useMemo(
    () => filterWarehousesByScope(loadWarehouses(), accessScope, isAdmin),
    [accessScope, isAdmin],
  );
  const [warehouseId, setWarehouseId] = useState(warehouses[0]?.id || "");
  const [layoutTick, setLayoutTick] = useState(0);
  const selectedWarehouse = warehouses.find((w) => w.id === warehouseId);
  const floors: WarehouseLayout[] = useMemo(() => {
    if (!warehouseId) return [];
    const own = layoutsByWarehouse(warehouseId, [selectedWarehouse?.code || "", selectedWarehouse?.name || ""]);
    if (own.length) return own;
    const plan = guessPlanForWarehouse(selectedWarehouse);
    return plan ? buildPlanLayouts(warehouseId, plan) : [];
  }, [warehouseId, layoutTick, selectedWarehouse]);
  const [floorId, setFloorId] = useState<string | null>(null);
  const layout: WarehouseLayout | null = floors.find((l) => l.id === floorId && l.warehouseId === warehouseId) || floors[0] || null;
  const [walking, setWalking] = useState(false);
  const [locations, setLocations] = useState<ProductLocation[]>(() => loadProductLocations());
  useEffect(() => {
    const reload = () => setLocations(loadProductLocations());
    window.addEventListener("erp-product-locations-updated", reload);
    return () => window.removeEventListener("erp-product-locations-updated", reload);
  }, []);
  const [plan, setPlan] = useState<SlottingPlan | null>(null);
  const [before, setBefore] = useState<ProductLocation[] | null>(null);
  const [mode, setMode] = useState<SlottingMode>("balanced");
  const [trialSize, setTrialSize] = useState<TrialSizeId>(() => loadTrialSizeId());
  const items = useMemo(() => itemsFromPending(trialSize), [layoutTick, trialSize]);
  const [highlight, setHighlight] = useState<string | null>(null);
  const [selected, setSelected] = useState<ScoreItem | null>(null);
  const [best5, setBest5] = useState<ReturnType<typeof rankBinsForItem>>([]);
  const [chatQ, setChatQ] = useState("");
  const [chatA, setChatA] = useState("");
  const [heatmap, setHeatmap] = useState(false);
  const [view, setView] = useState<WarehouseViewPreset>("iso");
  const [hideWalls, setHideWalls] = useState(false);
  const [showLabels, setShowLabels] = useState(true);
  const [measure, setMeasure] = useState(false);
  const [search, setSearch] = useState("");
  const [fullscreen, setFullscreen] = useState(false);
  const viewerWrap = useRef<HTMLDivElement>(null);
  const opt = useSlottingOptimizer();

  const pending = catalogProductsPendingPlacement();
  const catalog = useMemo(() => loadCatalog(DEFAULT_CATALOG), [layoutTick]);
  const alerts = slottingAlerts(layout, locations, pending.length);
  const activePreset = trialSizeById(trialSize);
  const occ = useMemo(() => occupiedBinIds(plan?.placements, locations), [plan, locations]);
  const kpis = layout ? layoutKpis(layout, occ, locations, pending.length) : null;
  const locInfo = layout && highlight ? describeBinLocation(layout, highlight) : null;
  const empties = layout ? emptyBins(layout, occ).slice(0, 5) : [];
  const history = useMemo(() => loadLocationHistory().slice(0, 6), [layoutTick, locations, plan]);
  const fastNames = layout ? farFastItems(layout, locations) : [];

  const filteredItems = items.filter((it) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return it.name.toLowerCase().includes(q) || it.sku.toLowerCase().includes(q);
  });

  const binContents = highlight
    ? [
        ...locations.filter((l) => l.binId === highlight),
        ...(plan?.placements.filter((p) => p.binId === highlight && !locations.some((l) => l.productId === p.productId)) || []),
      ]
    : [];

  const chooseTrial = (id: TrialSizeId) => {
    setTrialSize(id);
    saveTrialSizeId(id);
    setPlan(null);
    setSelected(null);
    setBest5([]);
    const preset = trialSizeById(id);
    toast.success(
      preset
        ? `تم تحميل المقاس «${preset.label}» (${formatTrialSizeCm(preset)}) على منتجاتك للتجربة`
        : "سيستخدم الذكاء الاصطناعي أبعاد بطاقة المنتج"
    );
  };

  const saveTrialOnProducts = () => {
    const preset = trialSizeById(trialSize);
    if (!preset) {
      toast.error("اختر مقاساً تجريبياً أولاً");
      return;
    }
    const pendingRows = catalogProductsPendingPlacement();
    if (!pendingRows.length) {
      toast.error("لا توجد منتجات بانتظار التسكين");
      return;
    }
    const ids = new Set(pendingRows.map((p) => p.id));
    const next = loadCatalog(DEFAULT_CATALOG).map((p) =>
      ids.has(p.id)
        ? {
            ...p,
            packLengthMm: preset.lengthMm,
            packWidthMm: preset.widthMm,
            packHeightMm: preset.heightMm,
            packWeightKg: preset.weightKg,
            measurementSource: "manual" as const,
            measurementConfidence: 60,
          }
        : p
    );
    saveCatalog(next);
    setLayoutTick((t) => t + 1);
    toast.success(`حُفظ المقاس «${preset.label}» على ${pendingRows.length} منتجاً بانتظار التسكين`);
  };

  const runAuto = async () => {
    if (!layout) {
      toast.error("أنشئ مخطط المخزن من إعداد الذكاء الاصطناعي أولاً");
      return;
    }
    if (!items.length) {
      toast.error("لا توجد منتجات بانتظار التسكين");
      return;
    }
    setBefore(loadProductLocations());
    const next = await opt.run({ layout, items, mode });
    setPlan(next);
    toast.success(`خطة جاهزة: ${next.placements.length} موضع — راجع ثم اعتمد`);
  };

  const applyPlan = (placements: PlannedPlacement[], status: SlottingPlan["status"] = "approved") => {
    if (!layout || !plan) return;
    const now = new Date().toISOString();
    const nextLoc: ProductLocation[] = placements.map((p) => {
      const cat = loadCatalog(DEFAULT_CATALOG).find((c) => c.id === p.productId);
      return {
        id: `PL-${p.productId}-${p.binId}`,
        productId: p.productId,
        sku: p.sku,
        name: p.name,
        layoutId: layout.id,
        binId: p.binId,
        qty: Math.max(1, cat ? catalogUnplacedQty(cat) || 1 : 1),
        reason: p.reasons[0],
        updatedAt: now,
      };
    });
    const warehouse = loadWarehouses().find((w) => w.id === layout.warehouseId || w.name === layout.name);
    for (const loc of nextLoc) {
      const found = findBin(layout, loc.binId);
      receiveStock({
        sku: loc.sku,
        productName: loc.name,
        qty: loc.qty,
        refType: "opening",
        refId: `SLOT-${plan.id}`,
        note: `تسكين ${found?.bin.code || loc.binId}`,
        warehouseId: warehouse?.code || warehouse?.id || layout.warehouseId,
        warehouseName: warehouse?.name || layout.name,
        shelfName: found?.bin.code,
        columnName: found?.rack.code,
        roomName: found?.rack.zoneId,
      });
      markProductPlaced(loc.productId);
      appendLocationHistory({
        id: `LH-${Date.now().toString(36)}-${loc.productId}`,
        productId: loc.productId,
        sku: loc.sku,
        toBinId: loc.binId,
        qty: loc.qty,
        reason: loc.reason || "اعتماد خطة تسكين",
        at: now,
      });
    }
    const merged = [...nextLoc, ...locations.filter((l) => !nextLoc.some((n) => n.productId === l.productId))];
    saveProductLocations(merged);
    setLocations(merged);
    window.dispatchEvent(new Event("erp-product-locations-updated"));
    recomputeWarehouseOccupancy();
    const approved = { ...plan, status, placements };
    saveSlottingPlans([approved, ...loadSlottingPlans().filter((p) => p.id !== plan.id)]);
    setPlan(approved);
    setLayoutTick((t) => t + 1);
    toast.success("تم اعتماد الخطة وتحديث المواقع والمخزون");
  };

  const pickProduct = (it: ScoreItem) => {
    setSelected(it);
    if (layout) {
      const ranked = rankBinsForItem(layout, it, { usedMm3: {}, usedKg: {} }, mode, 5);
      setBest5(ranked);
      if (ranked[0]) setHighlight(ranked[0].binId);
    }
  };

  const ask = async () => {
    const local = answerSlottingChat(chatQ, {
      layout,
      items,
      locations: locations.map((l) => ({ productId: l.productId, binId: l.binId })),
    });
    setChatA(local.text + (local.bullets?.length ? "\n" + local.bullets.join("\n") : ""));
    try {
      const polished = await polishAnswer(chatQ, {
        intent: "help",
        text: local.text,
        bullets: local.bullets,
        confidence: 90,
        sources: local.toolsUsed,
      });
      if (polished.text) setChatA(polished.text + (local.bullets?.length ? "\n" + local.bullets.join("\n") : ""));
    } catch {
      /* المحرك المحلي يكفي */
    }
  };

  const toggleFullscreen = () => {
    const el = viewerWrap.current;
    if (!el) return;
    if (!document.fullscreenElement) {
      void el.requestFullscreen();
      setFullscreen(true);
    } else {
      void document.exitFullscreen();
      setFullscreen(false);
    }
  };

  const occStats = locInfo
    ? binOccupancy(
        locInfo.bin,
        binContents.length,
        binContents.reduce((s, x) => s + ("weightKg" in x ? Number((x as PlannedPlacement).weightKg) || 1 : 1), 0)
      )
    : null;

  const measureText =
    measure && layout && locInfo
      ? `${Math.round(pickDistanceMm(layout, locInfo.bin) / 10) / 100} م من باب المخزن إلى الرف ${locInfo.rackCode} باكية ${String(locInfo.bayIndex).padStart(2, "0")}`
      : null;

  return (
    <div className="space-y-5">
      <Card className="border-border/70 shadow-[0_8px_30px_rgba(15,40,80,0.05)]">
        <CardContent className="space-y-4 p-4 sm:p-5">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <div className="space-y-1.5">
              <Label>المخزن</Label>
              <Select
                value={warehouseId}
                onValueChange={(id) => {
                  setWarehouseId(id);
                  setFloorId(null);
                  setHighlight(null);
                  setPlan(null);
                  setBefore(null);
                  setSelected(null);
                  setBest5([]);
                  setWalking(false);
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="اختر المخزن" />
                </SelectTrigger>
                <SelectContent>
                  {warehouses.map((w) => (
                    <SelectItem key={w.id} value={w.id}>
                      {w.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>أسلوب التسكين</Label>
              <Select value={mode} onValueChange={(v) => setMode(v as SlottingMode)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {MODE_OPTIONS.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-end gap-2 sm:col-span-2">
              {layout && (
                <Button variant="outline" className="rounded-full" onClick={() => exportSlottingExcel(layout, locations)}>
                  <FileSpreadsheet className="h-4 w-4" />
                  إكسل
                </Button>
              )}
              <Button variant="secondary" className="rounded-full" asChild>
                <Link to="/warehouse/slotting-setup">إعداد المخزن ثلاثي الأبعاد</Link>
              </Button>
              {plan && (
                <Badge variant="secondary" className="rounded-full px-3 py-1">
                  درجة الخطة {plan.score.toFixed(1)}
                </Badge>
              )}
            </div>
          </div>
          {alerts.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {alerts.slice(0, 3).map((a) => (
                <Badge key={a.id} variant={a.severity === "danger" ? "destructive" : "secondary"} className="rounded-full">
                  {a.text}
                </Badge>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {kpis && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
          <StatCard title="الوزن الإجمالي" value={`${Math.round(kpis.weightKg).toLocaleString("ar-EG")} كجم`} icon={Weight} />
          <StatCard title="الباكيات" value={kpis.bins.toLocaleString("ar-EG")} change={`${kpis.racks} رف`} changeType="neutral" icon={Grid3X3} />
          <StatCard title="الرفوف / المستويات" value={kpis.shelves.toLocaleString("ar-EG")} icon={Layers} />
          <StatCard title="المساحة المستخدمة" value={`${kpis.usedPct}%`} change={`متاح ${kpis.freePct}%`} changeType="neutral" icon={PieChart} />
          <StatCard title="القطع" value={kpis.pieces.toLocaleString("ar-EG")} icon={Package} />
          <StatCard title="المنتجات" value={kpis.products.toLocaleString("ar-EG")} change={`${kpis.pendingCount} بانتظار التسكين`} changeType="neutral" icon={Boxes} />
        </div>
      )}

      <Card className="border-border/70 shadow-[0_8px_30px_rgba(15,40,80,0.05)]">
        <CardContent className="space-y-3 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-sm font-bold">مقاسات تجريبية للذكاء الاصطناعي</p>
              <p className="text-xs text-muted-foreground">اختَر مقاساً للتجربة دون تغيير بيانات المنتج إلا إذا حفظته</p>
            </div>
            {activePreset && (
              <Button size="sm" variant="outline" className="rounded-full" onClick={saveTrialOnProducts}>
                حفظ المقاس على المنتجات المنتظرة
              </Button>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => chooseTrial("product")}
              className={cn(
                "rounded-2xl border px-4 py-3 text-right text-sm transition-all",
                trialSize === "product"
                  ? "border-primary bg-primary/5 text-foreground shadow-[0_8px_18px_rgba(37,99,235,0.12)]"
                  : "border-border/70 bg-white hover:bg-sky-50 dark:bg-card",
              )}
            >
              <div className="font-semibold">أبعاد المنتج</div>
              <div className="text-[11px] text-muted-foreground">من بطاقة الصنف</div>
            </button>
            {SLOTTING_TRIAL_SIZES.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => chooseTrial(s.id)}
                className={cn(
                  "rounded-2xl border px-4 py-3 text-right text-sm transition-all",
                  trialSize === s.id
                    ? "border-primary bg-primary/5 text-foreground shadow-[0_8px_18px_rgba(37,99,235,0.12)]"
                    : "border-border/70 bg-white hover:bg-sky-50 dark:bg-card",
                )}
              >
                <div className="font-semibold">
                  {s.label} <span className="text-[10px] font-normal text-muted-foreground">تحميل</span>
                </div>
                <div className="font-mono text-[11px] text-muted-foreground" dir="ltr">
                  {formatTrialSizeCm(s)}
                </div>
              </button>
            ))}
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 xl:grid-cols-[minmax(280px,340px)_minmax(0,1fr)_minmax(280px,340px)]">
        <Card className="overflow-hidden border-border/70 shadow-[0_8px_30px_rgba(15,40,80,0.05)]">
          <CardContent className="flex h-full flex-col gap-4 p-4">
            <div className="flex items-center justify-between">
              <p className="text-sm font-bold">قائمة المنتجات</p>
              <Badge variant="secondary" className="rounded-full">{pending.length}</Badge>
            </div>
            <div className="relative">
              <Search className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input className="pr-9" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="بحث بالاسم أو الكود" />
            </div>
            <div className="max-h-[380px] space-y-2 overflow-y-auto pe-1">
              {filteredItems.map((it) => {
                const cat = catalog.find((p) => p.id === it.productId);
                const qty = cat ? catalogUnplacedQty(cat) : 1;
                const on = selected?.productId === it.productId;
                return (
                  <button
                    key={it.productId}
                    type="button"
                    onClick={() => pickProduct(it)}
                    className={cn(
                      "flex w-full gap-3 rounded-2xl border p-3 text-right text-xs transition-colors",
                      on ? "border-primary bg-primary/5 shadow-[0_8px_18px_rgba(37,99,235,0.08)]" : "border-border/70 bg-white hover:bg-sky-50 dark:bg-card",
                    )}
                  >
                    {cat?.imageUrl ? (
                      <img src={cat.imageUrl} alt="" className="h-12 w-12 rounded-xl object-cover" />
                    ) : (
                      <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-sky-50 text-sky-600">
                        <Package className="h-5 w-5" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="truncate font-semibold text-sm">{it.name}</div>
                      <div className="font-mono text-[11px] text-muted-foreground" dir="ltr">{it.sku}</div>
                      <div className="flex flex-wrap items-center gap-1 text-[11px] text-muted-foreground">
                        <span>{qty.toLocaleString("ar-EG")} قطعة</span>
                        <span>·</span>
                        <span dir="ltr">{it.lengthMm / 10}×{it.widthMm / 10}×{it.heightMm / 10} سم</span>
                        <span>·</span>
                        <span>{it.weightKg} كجم</span>
                        <Badge variant="secondary" className="rounded-full px-2 py-0 text-[10px]">{velocityLabel(it.velocity)}</Badge>
                      </div>
                    </div>
                  </button>
                );
              })}
              {!filteredItems.length && (
                <div className="rounded-2xl border border-dashed py-10 text-center text-sm text-muted-foreground">
                  لا توجد منتجات بانتظار التسكين
                </div>
              )}
            </div>
            <div className="mt-auto space-y-2 border-t pt-3">
              <Button className={cn("w-full rounded-full", NAVY_PILL)} onClick={() => void runAuto()} disabled={opt.running}>
                <Sparkles className="h-4 w-4" />
                {opt.running ? opt.progressLabel : "تسكين تلقائي بالذكاء الاصطناعي"}
              </Button>
              <Button variant="outline" className="w-full rounded-full" onClick={() => onRequestManual?.()}>
                <Hand className="h-4 w-4" />
                تسكين يدوي
              </Button>
              {plan?.status === "draft" && (
                <Button variant="secondary" className={cn("w-full rounded-full", NAVY_PILL)} onClick={() => applyPlan(plan.placements)}>
                  اعتماد الخطة
                </Button>
              )}
              {plan?.status === "approved" && (
                <Button variant="outline" className="w-full rounded-full" onClick={() => applyPlan(plan.placements, "revised")}>
                  مراجعة الخطة
                </Button>
              )}
            </div>
            <div className="space-y-2 rounded-2xl bg-sky-50/70 p-3 dark:bg-sky-950/20">
              <p className="text-xs font-semibold text-slate-600">آخر العمليات</p>
              {history.map((h) => (
                <p key={h.id} className="text-xs text-muted-foreground">
                  تسكين {h.sku} → {h.toBinId} · {h.qty}
                </p>
              ))}
              {!history.length && <p className="text-xs text-muted-foreground">لا عمليات بعد</p>}
            </div>
          </CardContent>
        </Card>

        <div ref={viewerWrap} className="flex min-h-[560px] flex-col overflow-hidden rounded-2xl border border-border/70 bg-[#eef2f6] shadow-[0_8px_30px_rgba(15,40,80,0.05)]">
          <div className="space-y-2 border-b bg-white/90 px-4 py-3 dark:bg-background/90">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-bold">مخطط المخزن ثلاثي الأبعاد</p>
                {floors.length > 1 &&
                  floors.map((f) => (
                    <Button
                      key={f.id}
                      size="sm"
                      variant={layout?.id === f.id ? "ghost" : "outline"}
                      className={toolBtn(layout?.id === f.id)}
                      onClick={() => { setFloorId(f.id); setHighlight(null); }}
                    >
                      {f.floorName || f.name}
                    </Button>
                  ))}
              </div>
              <div className="flex flex-wrap gap-1">
                {layout && (
                  <Button size="sm" className={cn("rounded-full", NAVY_PILL)} onClick={() => setWalking(true)} title="تمشّى جوه المخزن">
                    <Footprints className="h-4 w-4" /> تمشّى جوه المخزن
                  </Button>
                )}
                <Button size="sm" variant="outline" className="rounded-full" onClick={toggleFullscreen} title="ملء الشاشة">
                  {fullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
                </Button>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {VIEW_PRESETS.map((preset) => (
                <Button
                  key={preset.id}
                  size="sm"
                  variant={view === preset.id ? "ghost" : "outline"}
                  className={toolBtn(view === preset.id)}
                  onClick={() => setView(preset.id)}
                >
                  {preset.label}
                </Button>
              ))}
              <span className="mx-1 hidden h-4 w-px bg-border sm:inline-block" />
              <Button size="sm" variant={showLabels ? "ghost" : "outline"} className={toolBtn(showLabels)} onClick={() => setShowLabels((v) => !v)} title="التسميات">
                <Box className="h-4 w-4" /> التسميات
              </Button>
              <Button size="sm" variant={hideWalls ? "outline" : "ghost"} className={toolBtn(!hideWalls)} onClick={() => setHideWalls((v) => !v)} title="الحوائط">
                {hideWalls ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />} الحوائط
              </Button>
              <Button size="sm" variant={measure ? "ghost" : "outline"} className={toolBtn(measure)} onClick={() => setMeasure((v) => !v)} title="قياس">
                <Ruler className="h-4 w-4" /> قياس
              </Button>
              <Button size="sm" variant={heatmap ? "ghost" : "outline"} className={toolBtn(heatmap)} onClick={() => setHeatmap((v) => !v)}>
                خريطة الحرارة
              </Button>
            </div>
          </div>
          {layout ? (
            <WarehouseViewer3D
              key={`${warehouseId}:${layout.id}`}
              layout={layout}
              placements={plan?.placements}
              locations={locations}
              highlightBinId={highlight}
              heatmap={heatmap}
              showLabels={showLabels}
              hideWalls={hideWalls}
              view={view}
              onBinClick={(id) => setHighlight(id)}
              className="min-h-0 flex-1 bg-[#eef2f6]"
            />
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-sm text-muted-foreground">
              <Warehouse className="h-12 w-12 opacity-40" />
              لا يوجد مخطط ثلاثي الأبعاد بعد
              <Button size="sm" className={cn("rounded-full", NAVY_PILL)} asChild>
                <Link to="/warehouse/slotting-setup">إنشاء المخزن ثلاثي الأبعاد</Link>
              </Button>
            </div>
          )}
          {measureText && (
            <div className="border-t bg-white px-4 py-2 text-xs font-semibold text-primary">{measureText}</div>
          )}
          <div className="flex flex-wrap gap-4 border-t bg-white/90 px-4 py-2 text-[11px] text-muted-foreground">
            <span>المخزن ← المنطقة ← الرف ← المستوى ← الباكية ← الجانب</span>
            <span className="inline-flex items-center gap-1"><i className="inline-block h-2.5 w-2.5 rounded-sm bg-blue-500" /> مشغول</span>
            <span className="inline-flex items-center gap-1"><i className="inline-block h-2.5 w-2.5 rounded-sm bg-slate-300" /> فارغ</span>
            <span className="inline-flex items-center gap-1"><i className="inline-block h-2.5 w-2.5 rounded-sm bg-green-500" /> محدّد</span>
          </div>
        </div>

        <Card className="overflow-hidden border-border/70 shadow-[0_8px_30px_rgba(15,40,80,0.05)]">
          <CardContent className="space-y-4 p-4 text-sm">
            <p className="font-bold">تفاصيل الموقع المحدد</p>
            {locInfo ? (
              <div className="space-y-3">
                <p className="text-xl font-extrabold tracking-tight">رف {locInfo.rackCode}</p>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <Meta label="المنطقة" value={locInfo.zoneName} />
                  <Meta label="المستوى" value={`${locInfo.levelLetter} (${locInfo.levelIndex})`} />
                  <Meta label="الباكية" value={String(locInfo.bayIndex).padStart(2, "0")} />
                  <Meta label="الجانب" value={locInfo.side} />
                </div>
                <p className="font-mono text-[11px] text-muted-foreground" dir="ltr">{locInfo.code}</p>
                <p className="text-xs text-muted-foreground">
                  {locInfo.bin.lengthMm / 10}×{locInfo.bin.widthMm / 10}×{locInfo.bin.heightMm / 10} سم · أقصى وزن {locInfo.bin.maxWeightKg} كجم
                </p>
                {occStats && (
                  <div className="space-y-2 rounded-2xl bg-sky-50/70 p-3 dark:bg-sky-950/20">
                    <div className="flex justify-between text-[11px]"><span>الوزن المستخدم</span><span>{occStats.weightPct}%</span></div>
                    <Progress value={occStats.weightPct} />
                    <div className="flex justify-between text-[11px]"><span>الحجم المستخدم</span><span>{occStats.volPct}%</span></div>
                    <Progress value={occStats.volPct} />
                  </div>
                )}
                <div className="space-y-1">
                  <p className="text-xs font-semibold">المحتويات</p>
                  {binContents.map((c, i) => (
                    <p key={`${c.name}-${i}`} className="rounded-xl bg-muted/40 px-2 py-1.5 text-xs">{c.name} · {c.qty}</p>
                  ))}
                  {!binContents.length && <p className="text-xs text-muted-foreground">باكية فارغة — جاهزة للتسكين</p>}
                </div>
              </div>
            ) : (
              <div className="rounded-2xl border border-dashed p-4 text-xs leading-6 text-muted-foreground">
                اضغط باكية في المخطط الثلاثي لعرض الرف والمستوى والجانب
              </div>
            )}
            {selected && (
              <div className="space-y-2 border-t pt-3">
                <p className="text-xs font-semibold">أفضل 5 أماكن لـ {selected.name}</p>
                {best5.map((b, i) => {
                  const d = layout ? describeBinLocation(layout, b.binId) : null;
                  return (
                    <button
                      key={b.binId}
                      type="button"
                      className="block w-full rounded-xl border border-border/70 p-2 text-right text-[11px] hover:bg-sky-50"
                      onClick={() => setHighlight(b.binId)}
                    >
                      {i + 1}. رف {d?.rackCode} · مستوى {d?.levelLetter} · باكية {String(d?.bayIndex || "").padStart(2, "0")} · جانب {d?.side} — {b.score.toFixed(1)}
                    </button>
                  );
                })}
              </div>
            )}
            {before && plan && (
              <p className="text-[11px] text-muted-foreground">قبل: {before.length} موقع · بعد: {plan.placements.length} موضع</p>
            )}
            <div className="space-y-2 border-t pt-3">
              <p className="text-xs font-semibold">مساعد التسكين</p>
              <div className="flex gap-2">
                <Input value={chatQ} onChange={(e) => setChatQ(e.target.value)} placeholder="أفضل مكان / المساحات الفارغة" />
                <Button size="sm" className={cn("rounded-full", NAVY_PILL)} onClick={() => void ask()}>اسأل</Button>
              </div>
              {chatA && <pre className="max-h-32 overflow-auto whitespace-pre-wrap rounded-xl bg-muted/40 p-2 text-[11px] text-muted-foreground">{chatA}</pre>}
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <Card className="border-border/70 shadow-[0_8px_30px_rgba(15,40,80,0.05)]">
          <CardContent className="p-4">
            <p className="mb-3 text-sm font-bold">استخدام المساحة</p>
            <div className="mx-auto h-28 w-28 rounded-full" style={{ background: `conic-gradient(hsl(var(--primary)) ${kpis?.usedPct || 0}%, hsl(var(--muted)) 0)` }} />
            <p className="mt-3 text-center text-sm font-bold">{kpis?.usedPct || 0}% مستخدم</p>
          </CardContent>
        </Card>
        <Card className="border-border/70 shadow-[0_8px_30px_rgba(15,40,80,0.05)]">
          <CardContent className="space-y-2 p-4">
            <p className="flex items-center gap-2 text-sm font-bold"><Zap className="h-4 w-4 text-orange-500" /> أسرع المنتجات حركة</p>
            {items.filter((i) => i.velocity === "A").slice(0, 5).map((i) => (
              <p key={i.productId} className="rounded-xl bg-muted/40 px-2 py-1.5 text-xs">{i.name} · سريع</p>
            ))}
            {fastNames.slice(0, 3).map((n) => (
              <p key={n} className="text-[11px] text-muted-foreground">{n} بعيد عن منطقة التجهيز</p>
            ))}
            {!items.some((i) => i.velocity === "A") && <p className="text-xs text-muted-foreground">لا بيانات حركة بعد</p>}
          </CardContent>
        </Card>
        <Card className="border-border/70 shadow-[0_8px_30px_rgba(15,40,80,0.05)]">
          <CardContent className="space-y-2 p-4">
            <p className="flex items-center gap-2 text-sm font-bold"><Grid3X3 className="h-4 w-4 text-sky-600" /> أكبر المساحات الفارغة</p>
            {empties.map((b) => {
              const d = layout ? describeBinLocation(layout, b.id) : null;
              return (
                <button key={b.id} type="button" className="block w-full rounded-xl bg-muted/40 px-2 py-1.5 text-right text-xs hover:bg-sky-50 hover:text-primary" onClick={() => setHighlight(b.id)}>
                  رف {d?.rackCode} · باكية {String(d?.bayIndex || 0).padStart(2, "0")} · جانب {d?.side}
                </button>
              );
            })}
            {!empties.length && <p className="text-xs text-muted-foreground">لا مساحات فارغة ظاهرة</p>}
          </CardContent>
        </Card>
        <Card className="border-border/70 shadow-[0_8px_30px_rgba(15,40,80,0.05)]">
          <CardContent className="space-y-2 p-4">
            <p className="flex items-center gap-2 text-sm font-bold"><Lightbulb className="h-4 w-4 text-violet-600" /> تحسينات مقترحة من الذكاء الاصطناعي</p>
            {alerts.slice(0, 4).map((a) => (
              <p key={a.id} className="rounded-xl bg-muted/40 px-2 py-1.5 text-xs">{a.text}</p>
            ))}
            {selected && best5[0] && (
              <p className="text-xs">انقل «{selected.name}» إلى رف {describeBinLocation(layout!, best5[0].binId)?.rackCode} أقرب لمنطقة التجهيز</p>
            )}
            {!alerts.length && !(selected && best5[0]) && <p className="text-xs text-muted-foreground">لا اقتراحات حالياً</p>}
          </CardContent>
        </Card>
      </div>
      {walking && layout && (
        <WarehouseWalkthrough
          layout={layout}
          locations={locations}
          placements={plan?.placements}
          floors={floors}
          onFloorChange={(id) => { setFloorId(id); setHighlight(null); }}
          onClose={() => setWalking(false)}
        />
      )}
    </div>
  );
}

function Meta({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-sky-50/80 px-3 py-2 dark:bg-sky-950/20">
      <p className="text-[10px] text-muted-foreground">{label}</p>
      <p className="font-semibold">{value}</p>
    </div>
  );
}
