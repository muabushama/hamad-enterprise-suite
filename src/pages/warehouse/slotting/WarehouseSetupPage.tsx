import { useMemo, useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { loadWarehouses } from "@/lib/warehouses";
import { filterWarehousesByScope } from "@/lib/accessScope";
import { useAuth } from "@/hooks/useAuth";
import {
  emptyLayout,
  generateRacks,
  layoutByWarehouse,
  loadLayouts,
  replaceWarehouseLayouts,
  upsertLayout,
  type WarehouseLayout,
} from "@/lib/slotting/layoutStorage";
import { WarehouseViewer3D } from "@/components/slotting/WarehouseViewer3D";
import {
  WAREHOUSE_PLANS,
  buildPlanLayouts,
  guessWarehouseForPlan,
  planSummary,
  type WarehousePlan,
} from "@/lib/slotting/warehousePlans";

function toMm(value: number, unit: WarehouseLayout["unit"]): number {
  if (unit === "m") return Math.round(value * 1000);
  if (unit === "cm") return Math.round(value * 10);
  return Math.round(value);
}

export default function WarehouseSetupPage() {
  const { isAdmin, accessScope } = useAuth();
  const warehouses = useMemo(
    () => filterWarehousesByScope(loadWarehouses(), accessScope, isAdmin),
    [accessScope, isAdmin],
  );
  const [warehouseId, setWarehouseId] = useState(warehouses[0]?.id || "");
  const existing = warehouseId ? layoutByWarehouse(warehouseId) : undefined;
  const [unit, setUnit] = useState<WarehouseLayout["unit"]>("m");
  const [length, setLength] = useState("40");
  const [width, setWidth] = useState("25");
  const [height, setHeight] = useState("6");
  const [aisle, setAisle] = useState("1.2");
  const [rows, setRows] = useState("3");
  const [racksPerRow, setRacksPerRow] = useState("6");
  const [levels, setLevels] = useState("4");
  const [binsPerLevel, setBinsPerLevel] = useState("4");
  const [layout, setLayout] = useState<WarehouseLayout | null>(existing || null);
  const [planTargets, setPlanTargets] = useState<Record<string, string>>(() =>
    Object.fromEntries(WAREHOUSE_PLANS.map((p) => [p.id, guessWarehouseForPlan(p, warehouses)?.id || ""])),
  );
  const [preview, setPreview] = useState<{ planId: string; layouts: WarehouseLayout[]; floor: number } | null>(null);

  const previewPlan = (plan: WarehousePlan, floor: number) => {
    const layouts = buildPlanLayouts(planTargets[plan.id] || "preview", plan);
    setPreview({ planId: plan.id, layouts, floor });
    setLayout(layouts[floor] || layouts[0]);
  };

  const replaceWithPlan = (plan: WarehousePlan) => {
    const wh = warehouses.find((w) => w.id === planTargets[plan.id]);
    if (!wh) {
      toast.error(`اختر مخزن السيستم المقابل لـ ${plan.name}`);
      return;
    }
    const built = buildPlanLayouts(wh.id, plan);
    const { kept, moved } = replaceWarehouseLayouts(wh.id, built);
    setPreview({ planId: plan.id, layouts: built, floor: 0 });
    setLayout(built[0]);
    const racks = built.reduce((s, l) => s + l.racks.length, 0);
    toast.success(
      `${wh.name}: تم الاستبدال بـ ${built.length} دور و${racks} رف` +
        (kept || moved ? ` — ${kept} تسكين في مكانه و${moved} اتنقل لباكية فاضية` : ""),
    );
  };

  const create = () => {
    const wh = warehouses.find((w) => w.id === warehouseId);
    if (!wh) {
      toast.error("اختر مخزناً");
      return;
    }
    let next = emptyLayout(wh.id, wh.name);
    next = {
      ...next,
      unit,
      lengthMm: toMm(Number(length) || 0, unit),
      widthMm: toMm(Number(width) || 0, unit),
      heightMm: toMm(Number(height) || 0, unit),
      aisleMinMm: toMm(Number(aisle) || 0, unit),
      zones: [
        {
          id: "Z-A",
          name: "منطقة سريعة",
          x: 0,
          y: 0,
          lengthMm: toMm(Number(length) || 0, unit) / 2,
          widthMm: toMm(Number(width) || 0, unit),
          heightMm: toMm(Number(height) || 0, unit),
          allowedCategories: [],
          velocity: "A",
          policy: "FIFO",
        },
      ],
    };
    next = generateRacks({
      layout: next,
      zoneId: "Z-A",
      rows: Math.max(1, Number(rows) || 1),
      racksPerRow: Math.max(1, Number(racksPerRow) || 1),
      levels: Math.max(1, Number(levels) || 1),
      binsPerLevel: Math.max(1, Number(binsPerLevel) || 1),
      rackL: 2400,
      rackW: 800,
      rackGap: toMm(Number(aisle) || 1.2, unit),
      levelH: 1400,
    });
    upsertLayout(next);
    setLayout(next);
    toast.success("تم إنشاء المخزن ثلاثي الأبعاد");
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="إعداد المخزن للذكاء الاصطناعي"
        subtitle="الأبعاد بالمتر/سم/مم — توليد الرفوف والباكيات ثم إنشاء النموذج ثلاثي الأبعاد"
      />
      <div className="grid lg:grid-cols-2 gap-4">
        <Card>
          <CardHeader><CardTitle>الأبعاد والرفوف</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <div>
              <Label>المخزن</Label>
              <Select value={warehouseId} onValueChange={setWarehouseId}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {warehouses.map((w) => (
                    <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>وحدة الإدخال</Label>
              <Select value={unit} onValueChange={(v) => setUnit(v as WarehouseLayout["unit"])}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="m">متر</SelectItem>
                  <SelectItem value="cm">سنتيمتر</SelectItem>
                  <SelectItem value="mm">مليمتر</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div><Label>الطول</Label><Input type="number" value={length} onChange={(e) => setLength(e.target.value)} /></div>
              <div><Label>العرض</Label><Input type="number" value={width} onChange={(e) => setWidth(e.target.value)} /></div>
              <div><Label>الارتفاع</Label><Input type="number" value={height} onChange={(e) => setHeight(e.target.value)} /></div>
            </div>
            <div><Label>أدنى عرض ممر</Label><Input type="number" value={aisle} onChange={(e) => setAisle(e.target.value)} /></div>
            <div className="grid grid-cols-2 gap-2">
              <div><Label>صفوف الرفوف</Label><Input type="number" value={rows} onChange={(e) => setRows(e.target.value)} /></div>
              <div><Label>رفوف لكل صف</Label><Input type="number" value={racksPerRow} onChange={(e) => setRacksPerRow(e.target.value)} /></div>
              <div><Label>مستويات</Label><Input type="number" value={levels} onChange={(e) => setLevels(e.target.value)} /></div>
              <div><Label>باكيات للمستوى</Label><Input type="number" value={binsPerLevel} onChange={(e) => setBinsPerLevel(e.target.value)} /></div>
            </div>
            <Button onClick={create}>إنشاء المخزن ثلاثي الأبعاد</Button>
            <p className="text-xs text-muted-foreground">المخططات المحفوظة: {loadLayouts().length}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>المخازن من الرسومات الهندسية</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-xs text-muted-foreground">
              الحيطان والغرف والرفوف بأبعادها الحقيقية من المساقط والقطاعات. الاستبدال بيمسح تخطيطات المخزن المختار
              بس، والمنتجات المتسكنة بتفضل في نفس كود الباكية أو بتتنقل لأول باكية فاضية.
            </p>
            {WAREHOUSE_PLANS.map((plan) => {
              const summary = planSummary(plan);
              const racks = summary.reduce((s, f) => s + f.drawnRacks, 0);
              return (
                <div key={plan.id} className="space-y-2 rounded-lg border p-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-bold">{plan.name}</p>
                    <span className="text-[11px] text-muted-foreground">
                      {plan.floors.length} دور · {racks ? `${racks} رف مرسوم` : "رفوف تلقائية"}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {summary.map((s) => (
                      <button
                        key={s.index}
                        type="button"
                        onClick={() => previewPlan(plan, s.index)}
                        className={`rounded-md border px-2 py-1 text-right text-[11px] transition hover:border-primary/50 ${
                          preview?.planId === plan.id && preview.floor === s.index ? "border-primary bg-primary/5" : ""
                        }`}
                        title={`${s.widthM} × ${s.depthM} م · قابل للتخزين ${s.usableM2} م²`}
                      >
                        {s.floor} · {s.storableRooms} غرف
                      </button>
                    ))}
                  </div>
                  <div className="flex gap-2">
                    <Select
                      value={planTargets[plan.id] || undefined}
                      onValueChange={(v) => setPlanTargets((t) => ({ ...t, [plan.id]: v }))}
                    >
                      <SelectTrigger className="h-9 flex-1"><SelectValue placeholder="مخزن السيستم المقابل" /></SelectTrigger>
                      <SelectContent>
                        {warehouses.map((w) => (
                          <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Button size="sm" onClick={() => replaceWithPlan(plan)}>استبدال بالرسم الهندسي</Button>
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader><CardTitle>معاينة</CardTitle></CardHeader>
          <CardContent>
            {layout ? <WarehouseViewer3D layout={layout} showLabels className="h-[460px] rounded-lg border bg-[#eef2f6]" /> : <p className="text-sm text-muted-foreground">أنشئ المخطط أو استورد دوراً من الرسم الهندسي لعرضه.</p>}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
