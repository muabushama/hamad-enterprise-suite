import { useMemo, useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { loadWarehouses } from "@/lib/warehouses";
import {
  emptyLayout,
  generateRacks,
  layoutByWarehouse,
  loadLayouts,
  upsertLayout,
  type WarehouseLayout,
} from "@/lib/slotting/layoutStorage";
import { WarehouseViewer3D } from "@/components/slotting/WarehouseViewer3D";
import { buildFloorLayout, planFloors, planSummary } from "@/lib/slotting/mokhzan1Plan";

function toMm(value: number, unit: WarehouseLayout["unit"]): number {
  if (unit === "m") return Math.round(value * 1000);
  if (unit === "cm") return Math.round(value * 10);
  return Math.round(value);
}

export default function WarehouseSetupPage() {
  const warehouses = useMemo(() => loadWarehouses(), []);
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
  const [planFloorIndex, setPlanFloorIndex] = useState<number | null>(null);
  const [planLevels, setPlanLevels] = useState("3");
  const [planDepth, setPlanDepth] = useState("60");
  const [planAisle, setPlanAisle] = useState("90");

  const planOptions = () => ({
    levels: Math.max(1, Number(planLevels) || 3),
    rackDepthMm: Math.max(200, (Number(planDepth) || 60) * 10),
    aisleMm: Math.max(600, (Number(planAisle) || 90) * 10),
  });

  const importFloor = (index: number) => {
    const wh = warehouses.find((w) => w.id === warehouseId);
    if (!wh) {
      toast.error("اختر مخزناً أولاً");
      return;
    }
    const floor = planFloors().find((f) => f.index === index);
    if (!floor) return;
    const next = buildFloorLayout(wh.id, floor, planOptions());
    upsertLayout(next);
    setLayout(next);
    setPlanFloorIndex(index);
    toast.success(`تم استيراد الدور ${floor.name} — ${next.racks.length} رف`);
  };

  const importAllFloors = () => {
    const wh = warehouses.find((w) => w.id === warehouseId);
    if (!wh) {
      toast.error("اختر مخزناً أولاً");
      return;
    }
    const built = planFloors().map((f) => buildFloorLayout(wh.id, f, planOptions()));
    built.forEach((l) => upsertLayout(l));
    setLayout(built[0]);
    setPlanFloorIndex(0);
    toast.success(`تم استيراد ${built.length} أدوار — ${built.reduce((s, l) => s + l.racks.length, 0)} رف`);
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
            <CardTitle>مخزن 1 — من الرسم الهندسي</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-xs text-muted-foreground">
              الأدوار الثلاثة بأبعادها الحقيقية من المخطط المعماري. الجدران والمنور والسلالم مستوردة كما هي،
              والتسكين يتم داخل الغرف القابلة للتخزين فقط.
            </p>
            <div className="grid gap-2">
              {planSummary().map((s) => (
                <button
                  key={s.index}
                  type="button"
                  onClick={() => importFloor(s.index)}
                  className={`rounded-lg border px-3 py-2 text-right transition hover:border-primary/50 ${
                    planFloorIndex === s.index ? "border-primary bg-primary/5" : ""
                  }`}
                >
                  <p className="text-sm font-bold">الدور {s.floor}</p>
                  <p className="text-[11px] text-muted-foreground">
                    {s.widthM} × {s.depthM} م · مساحة {s.areaM2} م² · قابل للتخزين {s.usableM2} م² ·{" "}
                    {s.storableRooms} من {s.rooms} غرف
                  </p>
                </button>
              ))}
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <Label className="text-xs">مستويات الرف</Label>
                <Input type="number" min={1} value={planLevels} onChange={(e) => setPlanLevels(e.target.value)} />
              </div>
              <div>
                <Label className="text-xs">عمق الرف (سم)</Label>
                <Input type="number" min={20} value={planDepth} onChange={(e) => setPlanDepth(e.target.value)} />
              </div>
              <div>
                <Label className="text-xs">عرض الممر (سم)</Label>
                <Input type="number" min={60} value={planAisle} onChange={(e) => setPlanAisle(e.target.value)} />
              </div>
            </div>
            <Button variant="outline" onClick={() => importAllFloors()}>
              استيراد الأدوار الثلاثة للذكاء الاصطناعي
            </Button>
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
