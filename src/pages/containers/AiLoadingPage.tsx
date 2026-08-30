import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Loader2, Minimize2, Plus, Save, Sparkles } from "lucide-react";
import { toast } from "@/hooks/use-toast";
import { useContainerModule } from "@/hooks/useContainerModule";
import { useContainerOptimizer } from "@/hooks/useContainerOptimizer";
import { computeShipmentStats, linesFromSelection } from "@/lib/container/shipmentMath";
import { theoreticalMinContainers } from "@/lib/container/allocation";
import { STRATEGY_LABEL, type OptimizationResult, type OptimizationStrategy } from "@/lib/container/engineTypes";
import {
  latestPlanForShipment,
  nextPlanId,
  savePlan,
  upsertLoadingShipment,
} from "@/lib/container/loadPlanStorage";
import { ShipmentDashboard } from "@/components/container3d/ShipmentDashboard";
import { ContainerTypePicker } from "@/components/container3d/ContainerTypePicker";
import { PlanWorkspace } from "@/components/container3d/PlanWorkspace";
import { fmtNum } from "@/lib/container/units";

const STRATEGIES: OptimizationStrategy[] = ["fast", "balanced", "accurate", "deep"];

export default function AiLoadingPage() {
  const navigate = useNavigate();
  const { shipmentId } = useParams();
  const { shipments, catalog, activeTypes, refresh } = useContainerModule();
  const optimizer = useContainerOptimizer();

  const [selectedId, setSelectedId] = useState(shipmentId ?? "");
  const [strategy, setStrategy] = useState<OptimizationStrategy>("balanced");
  const [forceTypeId, setForceTypeId] = useState("");
  const [allowMixed, setAllowMixed] = useState(false);
  const [result, setResult] = useState<OptimizationResult | null>(null);

  useEffect(() => {
    if (!selectedId && shipments.length) setSelectedId(shipments[0].id);
  }, [shipments, selectedId]);

  const shipment = useMemo(() => shipments.find((s) => s.id === selectedId), [shipments, selectedId]);

  const lines = useMemo(
    () =>
      shipment
        ? linesFromSelection(
            shipment.lines.map((l) => ({ productId: l.productId, qty: l.qty })),
            catalog
          )
        : [],
    [shipment, catalog]
  );

  const stats = useMemo(() => computeShipmentStats(lines, activeTypes), [lines, activeTypes]);
  const theoMin = useMemo(
    () => (lines.length ? theoreticalMinContainers(lines, activeTypes) : 0),
    [lines, activeTypes]
  );

  /* عند تغيير الشحنة نحمّل آخر خطة محفوظة إن وُجدت */
  useEffect(() => {
    if (!selectedId) {
      setResult(null);
      return;
    }
    const plan = latestPlanForShipment(selectedId);
    setResult(plan?.result ?? null);
    if (plan?.strategy) setStrategy(plan.strategy);
  }, [selectedId]);

  const run = async (targetContainers?: number) => {
    if (!shipment || !lines.length) {
      toast({ title: "اختر شحنة تحتوي أصنافاً", variant: "destructive" });
      return;
    }
    if (!activeTypes.length) {
      toast({ title: "لا توجد أنواع حاويات مفعّلة", variant: "destructive" });
      return;
    }
    try {
      const res = await optimizer.run({
        lines,
        containerTypes: activeTypes,
        strategy,
        forceContainerTypeId: forceTypeId || undefined,
        targetContainers,
        allowMixedTypes: allowMixed,
      });
      setResult(res);
      toast({
        title: `تم بناء الخطة — ${res.containers.length} حاوية`,
        description: `استغلال المساحة ${res.volumeUtilization.toFixed(1)}% · ${res.elapsedMs} ms`,
      });
    } catch (err) {
      toast({
        title: "تعذر تشغيل التحسين",
        description: err instanceof Error ? err.message : undefined,
        variant: "destructive",
      });
    }
  };

  const persist = () => {
    if (!shipment || !result) return;
    const planId = nextPlanId();
    savePlan({
      id: planId,
      shipmentId: shipment.id,
      shipmentName: shipment.name,
      createdAt: new Date().toISOString(),
      strategy,
      mode: "ai",
      baselineContainers: stats.expectedContainers,
      lines,
      result,
    });
    upsertLoadingShipment({ ...shipment, lastPlanId: planId });
    refresh();
    toast({ title: "تم حفظ الخطة" });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold">التحميل بالذكاء الاصطناعي</h1>
          <p className="text-sm text-muted-foreground">
            المحرك يجرب كل الاتجاهات المسموحة والتكديس والوزن والمساحات ثم يبني أفضل خطة تحميل
          </p>
        </div>
        <Button size="sm" variant="outline" className="gap-1" onClick={() => navigate("/containers/new")}>
          <Plus className="h-4 w-4" />
          شحنة جديدة
        </Button>
      </div>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">إعدادات التحسين</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid gap-3 md:grid-cols-3">
            <div className="space-y-1">
              <Label className="text-xs">الشحنة</Label>
              <Select value={selectedId} onValueChange={setSelectedId}>
                <SelectTrigger className="h-9">
                  <SelectValue placeholder="اختر شحنة" />
                </SelectTrigger>
                <SelectContent>
                  {shipments.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.name} ({s.lines.length} صنف)
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">نوع الحاوية</Label>
              <Select value={forceTypeId || "auto"} onValueChange={(v) => setForceTypeId(v === "auto" ? "" : v)}>
                <SelectTrigger className="h-9">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="auto">اختيار تلقائي بالذكاء الاصطناعي</SelectItem>
                  {activeTypes.map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">استراتيجية التحسين</Label>
              <div className="flex gap-1 rounded-md border p-0.5">
                {STRATEGIES.map((s) => (
                  <Button
                    key={s}
                    size="sm"
                    variant={strategy === s ? "default" : "ghost"}
                    className="h-7 flex-1 px-1 text-xs"
                    onClick={() => setStrategy(s)}
                  >
                    {STRATEGY_LABEL[s]}
                  </Button>
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <Switch checked={allowMixed} onCheckedChange={setAllowMixed} />
              <Label className="text-xs">السماح بخلط أنواع الحاويات</Label>
            </div>
            <Badge variant="secondary" className="text-[11px]">
              أقل عدد نظري: {fmtNum(theoMin)} حاوية
            </Badge>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button className="gap-1" disabled={optimizer.running || !lines.length} onClick={() => run()}>
              {optimizer.running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
              تحميل تلقائي بالذكاء الاصطناعي
            </Button>
            <Button
              variant="secondary"
              className="gap-1"
              disabled={optimizer.running || !lines.length}
              onClick={() => run(Math.max(1, theoMin))}
            >
              <Minimize2 className="h-4 w-4" />
              تقليل عدد الحاويات
            </Button>
            {result && (
              <Button variant="outline" className="gap-1" onClick={persist}>
                <Save className="h-4 w-4" />
                حفظ الخطة
              </Button>
            )}
            {optimizer.running && (
              <span className="self-center text-xs text-muted-foreground">{optimizer.progressLabel}</span>
            )}
          </div>
          {optimizer.error && <p className="text-xs text-destructive">{optimizer.error}</p>}
        </CardContent>
      </Card>

      {lines.length > 0 && <ShipmentDashboard stats={stats} />}

      <ContainerTypePicker
        types={activeTypes}
        selectedId={forceTypeId}
        onSelect={setForceTypeId}
        lines={lines}
        strategy={strategy}
        allowClear
      />

      {result && (
        <PlanWorkspace
          lines={lines}
          containerTypes={activeTypes}
          result={result}
          strategy={strategy}
          onApplyResult={setResult}
          headerExtra={
            <Button size="sm" variant="outline" className="h-7 gap-1 text-xs" onClick={persist}>
              <Save className="h-3.5 w-3.5" />
              حفظ
            </Button>
          }
        />
      )}

      {!result && lines.length > 0 && !optimizer.running && (
        <Card>
          <CardContent className="p-10 text-center text-sm text-muted-foreground">
            اضغط «تحميل تلقائي بالذكاء الاصطناعي» لبناء الخطة وعرضها في العارض ثلاثي الأبعاد
          </CardContent>
        </Card>
      )}
    </div>
  );
}
