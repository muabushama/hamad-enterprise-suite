import { useMemo, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  TrendingUp,
  TrendingDown,
  AlertTriangle,
  RefreshCw,
  Wallet,
  Boxes,
  Users,
  Truck,
} from "lucide-react";
import { AnswerChart, AnswerTable } from "@/components/ai/AnswerCharts";
import { buildSystemSnapshot } from "@/lib/ai/systemIndex";
import { detectAnomalies, monthLabelAr, projectProfit } from "@/lib/ai/forecast";

const EGP = (v: number) => `${Math.round(v).toLocaleString("ar-EG")} ج.م`;
const PCT = (v: number) => `${v.toFixed(1)}%`;
const NUM = (v: number) => Math.round(v).toLocaleString("ar-EG");

export default function AiInsightsPage() {
  const [horizon, setHorizon] = useState("3");
  const [version, setVersion] = useState(0);

  const snap = useMemo(() => buildSystemSnapshot(version > 0), [version]);
  const t = snap.totals;

  const projection = useMemo(() => {
    const month = new Date().toISOString().slice(0, 7);
    const seed = (rows: typeof snap.monthly.sales, fallback: number) =>
      rows.length ? rows : fallback ? [{ month, value: fallback }] : [];
    return projectProfit({
      monthlySales: seed(snap.monthly.sales, t.salesTotal),
      monthlyPurchases: seed(snap.monthly.purchases, t.purchasesTotal),
      monthlyProfit: seed(snap.monthly.profit, t.grossProfit),
      horizon: Number(horizon),
    });
  }, [snap, horizon, t.salesTotal, t.purchasesTotal, t.grossProfit]);

  const anomalies = useMemo(() => detectAnomalies(snap.monthly.sales), [snap]);

  const salesChart = useMemo(
    () => ({
      kind: "line" as const,
      title: "المبيعات: فعلي مقابل متوقع",
      series: [
        { name: "فعلي", key: "فعلي" },
        { name: "متوقع", key: "متوقع" },
      ],
      data: [
        ...projection.salesForecast.history.map((p) => ({
          month: monthLabelAr(p.month),
          فعلي: Math.round(p.value),
        })),
        ...projection.salesForecast.points.map((p) => ({
          month: monthLabelAr(p.month),
          متوقع: Math.round(p.value),
        })),
      ],
    }),
    [projection]
  );

  const profitChart = useMemo(
    () => ({
      kind: "line" as const,
      title: "الربح: فعلي مقابل متوقع",
      series: [
        { name: "فعلي", key: "فعلي" },
        { name: "متوقع", key: "متوقع" },
      ],
      data: [
        ...projection.profitForecast.history.map((p) => ({
          month: monthLabelAr(p.month),
          فعلي: Math.round(p.value),
        })),
        ...projection.profitForecast.points.map((p) => ({
          month: monthLabelAr(p.month),
          متوقع: Math.round(p.value),
        })),
      ],
    }),
    [projection]
  );

  const topProducts = useMemo(
    () => snap.products.filter((p) => p.revenue > 0).slice(0, 12),
    [snap]
  );

  const hasData = t.salesCount > 0 || t.purchasesCount > 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">تحليلات وتوقعات AI</h1>
          <p className="text-sm text-muted-foreground">
            تحليل بيانات النظام الفعلية وتوقع المبيعات والأرباح والخسائر — بطريقة الحساب ونسبة الثقة معلنة
            لكل رقم.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Select value={horizon} onValueChange={setHorizon}>
            <SelectTrigger className="h-9 w-36">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="1">توقع شهر</SelectItem>
              <SelectItem value="3">توقع 3 شهور</SelectItem>
              <SelectItem value="6">توقع 6 شهور</SelectItem>
              <SelectItem value="12">توقع سنة</SelectItem>
            </SelectContent>
          </Select>
          <Button variant="outline" onClick={() => setVersion((v) => v + 1)}>
            <RefreshCw className="me-1.5 h-4 w-4" />
            تحديث
          </Button>
        </div>
      </div>

      {!hasData ? (
        <Alert>
          <AlertTriangle className="h-4 w-4" />
          <AlertDescription>
            مفيش فواتير بيع أو شراء في النظام — التحليل والتوقع محتاج بيانات فعلية. أول ما تدخل فواتير،
            الأرقام هتظهر هنا تلقائياً.
          </AlertDescription>
        </Alert>
      ) : (
        <>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <Kpi
              label="إجمالي المبيعات"
              value={EGP(t.salesTotal)}
              hint={`${NUM(t.salesCount)} فاتورة`}
              icon={<TrendingUp className="h-4 w-4" />}
            />
            <Kpi
              label="الربح الإجمالي"
              value={EGP(t.grossProfit)}
              hint={`هامش ${PCT(t.grossMarginPct)}`}
              icon={t.grossProfit >= 0 ? <TrendingUp className="h-4 w-4" /> : <TrendingDown className="h-4 w-4" />}
              tone={t.grossProfit >= 0 ? "good" : "bad"}
            />
            <Kpi
              label="المستحق على العملاء"
              value={EGP(t.receivable)}
              hint={`تحصيل ${EGP(t.collections)}`}
              icon={<Wallet className="h-4 w-4" />}
            />
            <Kpi
              label="المطلوب للموردين"
              value={EGP(t.payable)}
              hint={`مشتريات ${EGP(t.purchasesTotal)}`}
              icon={<Truck className="h-4 w-4" />}
            />
            <Kpi
              label="قيمة المخزون"
              value={EGP(t.stockValue)}
              hint={`${NUM(t.stockQty)} وحدة`}
              icon={<Boxes className="h-4 w-4" />}
            />
            <Kpi
              label="العملاء والموردين"
              value={`${NUM(t.customerCount)} / ${NUM(t.supplierCount)}`}
              hint={`${NUM(t.productCount)} منتج`}
              icon={<Users className="h-4 w-4" />}
            />
            <Kpi
              label="المرتجعات"
              value={EGP(t.salesReturns)}
              hint={t.salesTotal > 0 ? `${PCT((t.salesReturns / t.salesTotal) * 100)} من المبيعات` : ""}
              icon={<TrendingDown className="h-4 w-4" />}
            />
            <Kpi
              label="أصناف تحتاج انتباه"
              value={`${NUM(snap.lowStock.length)} / ${NUM(snap.deadStock.length)}`}
              hint="ناقصة / راكدة"
              icon={<AlertTriangle className="h-4 w-4" />}
            />
          </div>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">التوقع المالي</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <Badge variant="outline">{projection.salesForecast.methodLabel}</Badge>
                <Badge variant="secondary">ثقة المبيعات {projection.salesForecast.confidence}%</Badge>
                <Badge variant="secondary">ثقة الربح {projection.profitForecast.confidence}%</Badge>
                <Badge variant={projection.salesForecast.slope >= 0 ? "default" : "destructive"}>
                  الاتجاه {projection.salesForecast.slope >= 0 ? "صاعد" : "هابط"}{" "}
                  {PCT(Math.abs(projection.salesForecast.growthPct))} شهرياً
                </Badge>
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-muted-foreground">جودة مطابقة الاتجاه (R²)</span>
                  <span className="font-semibold">{PCT(projection.salesForecast.r2 * 100)}</span>
                </div>
                <Progress value={projection.salesForecast.r2 * 100} className="h-1.5" />
              </div>

              <Alert variant={projection.breakevenNote.startsWith("تحذير") ? "destructive" : "default"}>
                <AlertTriangle className="h-4 w-4" />
                <AlertDescription className="text-xs">{projection.breakevenNote}</AlertDescription>
              </Alert>

              {projection.salesForecast.notes.length > 0 && (
                <ul className="space-y-0.5 text-[11px] text-muted-foreground">
                  {projection.salesForecast.notes.map((n, i) => (
                    <li key={i}>• {n}</li>
                  ))}
                </ul>
              )}

              <div className="grid gap-3 lg:grid-cols-2">
                <AnswerChart spec={salesChart} />
                <AnswerChart spec={profitChart} />
              </div>

              {projection.months.length > 0 && (
                <AnswerTable
                  spec={{
                    title: "تفصيل التوقع الشهري",
                    columns: ["الشهر", "مبيعات متوقعة", "مشتريات متوقعة", "ربح متوقع", "الهامش"],
                    rows: projection.months.map((m) => [
                      monthLabelAr(m.month),
                      EGP(m.sales),
                      EGP(m.purchases),
                      EGP(m.profit),
                      PCT(m.marginPct),
                    ]),
                  }}
                />
              )}
            </CardContent>
          </Card>

          {anomalies.length > 0 && (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">شهور خارج المعتاد</CardTitle>
              </CardHeader>
              <CardContent className="space-y-1.5">
                {anomalies.map((a) => (
                  <div
                    key={a.month}
                    className="flex items-center justify-between rounded-lg border p-2 text-xs"
                  >
                    <span className="font-medium">{monthLabelAr(a.month)}</span>
                    <span>{EGP(a.value)}</span>
                    <Badge variant={a.kind === "spike" ? "default" : "destructive"} className="text-[10px]">
                      {a.kind === "spike" ? "أعلى" : "أقل"} من المتوسط {PCT(Math.abs(a.deviationPct))}
                    </Badge>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}

          {topProducts.length > 0 && (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">ربحية الأصناف</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <AnswerChart
                  spec={{
                    kind: "bar",
                    title: "أعلى الأصناف إيراداً",
                    series: [
                      { name: "الإيراد", key: "الإيراد" },
                      { name: "الربح", key: "الربح" },
                    ],
                    data: topProducts.map((p) => ({
                      month: p.name,
                      الإيراد: Math.round(p.revenue),
                      الربح: Math.round(p.profit),
                    })),
                  }}
                />
                <AnswerTable
                  spec={{
                    title: "تفصيل الأصناف",
                    columns: ["المنتج", "SKU", "مبيع", "إيراد", "ربح", "هامش", "رصيد"],
                    rows: topProducts.map((p) => [
                      p.name,
                      p.sku,
                      NUM(p.qtySold),
                      EGP(p.revenue),
                      EGP(p.profit),
                      p.revenue > 0 ? PCT((p.profit / p.revenue) * 100) : "—",
                      NUM(p.stockQty),
                    ]),
                  }}
                />
              </CardContent>
            </Card>
          )}
        </>
      )}
    </div>
  );
}

function Kpi({
  label,
  value,
  hint,
  icon,
  tone,
}: {
  label: string;
  value: string;
  hint?: string;
  icon?: React.ReactNode;
  tone?: "good" | "bad";
}) {
  return (
    <Card
      className={
        tone === "bad" ? "border-destructive/40" : tone === "good" ? "border-emerald-500/40" : undefined
      }
    >
      <CardContent className="p-3">
        <div className="flex items-center justify-between text-muted-foreground">
          <span className="text-xs">{label}</span>
          {icon}
        </div>
        <div className="mt-0.5 text-lg font-bold">{value}</div>
        {hint && <div className="truncate text-[11px] text-muted-foreground">{hint}</div>}
      </CardContent>
    </Card>
  );
}
