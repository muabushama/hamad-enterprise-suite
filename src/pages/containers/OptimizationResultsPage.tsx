import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FileDown, Sparkles, TrendingDown } from "lucide-react";
import { useContainerModule } from "@/hooks/useContainerModule";
import { PlanWorkspace } from "@/components/container3d/PlanWorkspace";
import type { OptimizationResult } from "@/lib/container/engineTypes";
import { STRATEGY_LABEL } from "@/lib/container/engineTypes";
import { fmtCbm, fmtKg, fmtNum, fmtPct } from "@/lib/container/units";
import type { StoredLoadingPlan } from "@/lib/container/loadPlanStorage";

export default function OptimizationResultsPage() {
  const navigate = useNavigate();
  const { shipmentId } = useParams();
  const [searchParams] = useSearchParams();
  const requestedPlanId = searchParams.get("plan");
  const { plans, activeTypes } = useContainerModule();

  const relevant = useMemo(
    () => (shipmentId ? plans.filter((p) => p.shipmentId === shipmentId) : plans),
    [plans, shipmentId]
  );

  const [planId, setPlanId] = useState<string>("");
  useEffect(() => {
    if (!relevant.length) {
      setPlanId("");
      return;
    }
    if (requestedPlanId && relevant.some((p) => p.id === requestedPlanId)) {
      setPlanId(requestedPlanId);
      return;
    }
    setPlanId((prev) => (relevant.some((p) => p.id === prev) ? prev : relevant[0].id));
  }, [relevant, requestedPlanId]);

  const plan = relevant.find((p) => p.id === planId);
  const [override, setOverride] = useState<OptimizationResult | null>(null);
  useEffect(() => setOverride(null), [planId]);

  const result = override ?? plan?.result ?? null;

  if (!plan || !result) {
    return (
      <div className="space-y-4">
        <h1 className="text-xl font-bold">نتائج التحسين</h1>
        <Card>
          <CardContent className="space-y-3 p-10 text-center">
            <p className="text-sm text-muted-foreground">لا توجد خطط محفوظة بعد.</p>
            <Button className="gap-1" onClick={() => navigate("/containers/new")}>
              <Sparkles className="h-4 w-4" />
              ابدأ تحسين تحميل جديد
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const baseline = plan.baselineContainers ?? result.containers.length;
  const saved = Math.max(0, baseline - result.containers.length);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold">نتائج التحسين — {plan.shipmentName}</h1>
          <p className="text-sm text-muted-foreground">
            استراتيجية {STRATEGY_LABEL[plan.strategy]} · {new Date(plan.createdAt).toLocaleString("ar-EG")}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {relevant.length > 1 && (
            <Select value={planId} onValueChange={setPlanId}>
              <SelectTrigger className="h-8 w-56 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {relevant.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.shipmentName} — {p.result.containers.length} حاوية (
                    {new Date(p.createdAt).toLocaleDateString("ar-EG")})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <Button size="sm" variant="outline" className="gap-1" onClick={() => navigate("/containers/reports")}>
            <FileDown className="h-4 w-4" />
            تقارير التحميل
          </Button>
        </div>
      </div>

      <div className="grid gap-2 md:grid-cols-4">
        <SummaryCard label="عدد الحاويات الحالي" value={fmtNum(baseline)} />
        <SummaryCard label="عدد الحاويات المقترح" value={fmtNum(result.containers.length)} highlight />
        <SummaryCard
          label="الوفر"
          value={saved > 0 ? `${fmtNum(saved)} حاوية` : "لا يوجد"}
          icon={saved > 0 ? <TrendingDown className="h-4 w-4 text-success" /> : undefined}
        />
        <SummaryCard
          label="إجمالي الشحنة"
          value={`${fmtKg(result.totalWeightKg)} · ${fmtCbm(result.totalCbm)}`}
        />
      </div>

      <PlanSummaryTable plan={plan} result={result} />

      <PlanWorkspace
        lines={plan.lines}
        containerTypes={activeTypes}
        result={result}
        strategy={plan.strategy}
        onApplyResult={setOverride}
        headerExtra={
          override ? (
            <Badge variant="secondary" className="text-[11px]">
              نتيجة معاد حسابها — لم تُحفظ
            </Badge>
          ) : undefined
        }
      />
    </div>
  );
}

function PlanSummaryTable({ plan, result }: { plan: StoredLoadingPlan; result: OptimizationResult }) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm">تفاصيل الحاويات</CardTitle>
      </CardHeader>
      <CardContent className="p-0">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-muted/60 text-right">
              <tr>
                <th className="p-2">#</th>
                <th className="p-2">النوع</th>
                <th className="p-2">الوزن</th>
                <th className="p-2">CBM</th>
                <th className="p-2">استغلال الوزن</th>
                <th className="p-2">استغلال المساحة</th>
                <th className="p-2">المنتجات</th>
                <th className="p-2">القطع</th>
                <th className="p-2">التحذيرات</th>
              </tr>
            </thead>
            <tbody>
              {result.containers.map((c) => (
                <tr key={c.index} className="border-b">
                  <td className="p-2 font-semibold">{c.index}</td>
                  <td className="p-2">{c.containerName}</td>
                  <td className="p-2">{fmtKg(c.totalWeightKg)}</td>
                  <td className="p-2">{fmtCbm(c.cargoCbm)}</td>
                  <td className="p-2">{fmtPct(c.weightUtilization)}</td>
                  <td className="p-2">{fmtPct(c.volumeUtilization)}</td>
                  <td className="p-2">{fmtNum(c.productCount)}</td>
                  <td className="p-2">{fmtNum(c.pieces)}</td>
                  <td className="p-2">
                    {c.warnings.length === 0 ? (
                      <Badge variant="secondary" className="text-[10px]">
                        بدون تحذيرات
                      </Badge>
                    ) : (
                      <ul className="space-y-0.5">
                        {c.warnings.map((w, i) => (
                          <li
                            key={i}
                            className={
                              w.level === "error"
                                ? "text-destructive"
                                : w.level === "warning"
                                  ? "text-warning"
                                  : "text-muted-foreground"
                            }
                          >
                            {w.message}
                          </li>
                        ))}
                      </ul>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="border-t p-2 text-[11px] text-muted-foreground">
          إجمالي الأصناف في الشحنة {fmtNum(plan.lines.length)} · القطع المحمّلة {fmtNum(result.loadedPieces)} من{" "}
          {fmtNum(result.totalPieces)}
        </p>
      </CardContent>
    </Card>
  );
}

function SummaryCard({
  label,
  value,
  highlight,
  icon,
}: {
  label: string;
  value: string;
  highlight?: boolean;
  icon?: React.ReactNode;
}) {
  return (
    <Card className={highlight ? "border-primary/50 bg-primary/5" : undefined}>
      <CardContent className="p-3">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className="mt-0.5 flex items-center gap-1 text-lg font-bold">
          {icon}
          {value}
        </p>
      </CardContent>
    </Card>
  );
}
