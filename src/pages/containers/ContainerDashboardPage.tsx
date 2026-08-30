import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { toast } from "sonner";
import {
  Boxes,
  Sparkles,
  Container as ContainerIcon,
  Hand,
  ScanEye,
  FileDown,
  PackageSearch,
  TrendingDown,
  AlertTriangle,
  Weight,
  Ruler,
  Layers,
  Database,
} from "lucide-react";
import { useContainerModule } from "@/hooks/useContainerModule";
import { linesFromSelection, computeShipmentStats } from "@/lib/container/shipmentMath";
import { containerCbm, containerLabel } from "@/lib/container/containerTypesStorage";
import { fmtCbm, fmtKg, fmtMeters, fmtNum, fmtPct } from "@/lib/container/units";
import { totalUnusedCbm } from "@/lib/container/emptySpace";
import { DEMO_SHIPMENT_ID, demoProductsInstalled, installContainerDemoData } from "@/lib/container/demoData";

const QUICK_LINKS = [
  { to: "/containers/new", label: "تحسين تحميل جديد", icon: Sparkles, primary: true },
  { to: "/containers/shipments", label: "الشحنات", icon: Boxes },
  { to: "/containers/types", label: "الحاويات", icon: ContainerIcon },
  { to: "/containers/manual", label: "التحميل اليدوي", icon: Hand },
  { to: "/containers/ai", label: "التحميل بالذكاء الاصطناعي", icon: Sparkles },
  { to: "/containers/candidates", label: "المنتجات المرشحة", icon: PackageSearch },
  { to: "/containers/vision", label: "Computer Vision", icon: ScanEye },
  { to: "/containers/reports", label: "تقارير التحميل", icon: FileDown },
];

export default function ContainerDashboardPage() {
  const navigate = useNavigate();
  const { catalog, activeTypes, shipments, plans, refresh } = useContainerModule();
  const [installing, setInstalling] = useState(false);

  const latestPlan = useMemo(
    () => [...plans].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] ?? null,
    [plans]
  );

  /** إحصاءات آخر شحنة تم إنشاؤها — من نفس بيانات منتجات النظام */
  const latestShipment = useMemo(
    () => [...shipments].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] ?? null,
    [shipments]
  );

  const latestStats = useMemo(() => {
    if (!latestShipment) return null;
    const lines = linesFromSelection(
      latestShipment.lines.map((l) => ({ productId: l.productId, qty: l.qty })),
      catalog
    );
    if (!lines.length) return null;
    return computeShipmentStats(lines, activeTypes);
  }, [latestShipment, catalog, activeTypes]);

  const readiness = useMemo(() => {
    let withDims = 0;
    for (const p of catalog) {
      if (p.packLengthMm && p.packWidthMm && p.packHeightMm) withDims += 1;
    }
    return {
      total: catalog.length,
      withDims,
      pct: catalog.length ? (withDims / catalog.length) * 100 : 0,
    };
  }, [catalog]);

  const planKpis = latestPlan
    ? {
        containers: latestPlan.result.containers.length,
        baseline: latestPlan.baselineContainers ?? latestPlan.result.containers.length,
        volume: latestPlan.result.volumeUtilization,
        weight: latestPlan.result.weightUtilization,
        unused: totalUnusedCbm(latestPlan.result.containers),
        warnings: latestPlan.result.containers.reduce((s, c) => s + c.warnings.length, 0),
      }
    : null;

  const installDemo = () => {
    setInstalling(true);
    try {
      const shipment = installContainerDemoData();
      refresh();
      toast.success(`تم تثبيت ${shipment.lines.length} صنف تجريبي وإنشاء «${shipment.name}»`);
      navigate(`/containers/ai/${DEMO_SHIPMENT_ID}`);
    } finally {
      setInstalling(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">تحسين تحميل الحاويات</h1>
          <p className="text-sm text-muted-foreground">
            محرك تحميل حقيقي على منتجات النظام: يحسب الحجم والوزن، يختار أفضل حاوية، يقلّل عددها، ويحدد مكان
            واتجاه كل منتج داخل نموذج ثلاثي الأبعاد.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={installDemo} disabled={installing}>
            <Database className="me-1.5 h-4 w-4" />
            {demoProductsInstalled() ? "إعادة بناء الشحنة التجريبية" : "تثبيت شحنة تجريبية"}
          </Button>
          <Button size="lg" onClick={() => navigate("/containers/new")}>
            <Sparkles className="me-1.5 h-4 w-4" />
            تحسين تحميل جديد
          </Button>
        </div>
      </div>

      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi
          label="الشحنات"
          value={fmtNum(shipments.length)}
          hint={`${fmtNum(plans.length)} خطة محفوظة`}
          icon={<Boxes className="h-4 w-4" />}
        />
        <Kpi
          label="أنواع الحاويات المتاحة"
          value={fmtNum(activeTypes.length)}
          hint={activeTypes.map((t) => t.name).join(" · ")}
          icon={<ContainerIcon className="h-4 w-4" />}
        />
        <Kpi
          label="منتجات جاهزة للتحميل"
          value={`${fmtNum(readiness.withDims)} / ${fmtNum(readiness.total)}`}
          hint={`${fmtPct(readiness.pct)} لها أبعاد شحن مضبوطة`}
          icon={<Ruler className="h-4 w-4" />}
        />
        <Kpi
          label="آخر خطة"
          value={planKpis ? `${fmtNum(planKpis.containers)} حاوية` : "—"}
          hint={
            planKpis
              ? `استغلال حجم ${fmtPct(planKpis.volume)} · وزن ${fmtPct(planKpis.weight)}`
              : "لم يتم تشغيل المحرك بعد"
          }
          icon={<Layers className="h-4 w-4" />}
        />
      </div>

      {readiness.total > 0 && readiness.pct < 60 && (
        <Alert>
          <AlertTriangle className="h-4 w-4" />
          <AlertDescription className="text-xs">
            {fmtNum(readiness.total - readiness.withDims)} منتج بدون أبعاد شحن مضبوطة — المحرك يستنتج أبعاده من
            CBM أو الأبعاد القديمة وتُعلَّم كتقديرية. استخدم{" "}
            <Link to="/containers/vision" className="font-semibold underline">
              Computer Vision
            </Link>{" "}
            أو أدخلها في بطاقة المنتج للحصول على خطة موثوقة.
          </AlertDescription>
        </Alert>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="pb-2">
            <CardTitle className="text-base">
              {latestShipment ? `آخر شحنة — ${latestShipment.name}` : "لا توجد شحنات بعد"}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {latestStats && latestShipment ? (
              <>
                <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
                  <Mini label="الأصناف" value={fmtNum(latestStats.productCount)} />
                  <Mini label="القطع" value={fmtNum(latestStats.pieces)} />
                  <Mini label="الوزن" value={fmtKg(latestStats.totalWeightKg)} />
                  <Mini label="الحجم" value={fmtCbm(latestStats.totalCbm)} />
                </div>
                <div className="grid gap-2 text-xs md:grid-cols-3">
                  <div className="rounded-lg border p-2">
                    <div className="text-[11px] text-muted-foreground">أكبر منتج</div>
                    <div className="font-medium">{latestStats.largest?.name ?? "—"}</div>
                    <div className="text-[11px] text-muted-foreground">{latestStats.largest?.dims}</div>
                  </div>
                  <div className="rounded-lg border p-2">
                    <div className="text-[11px] text-muted-foreground">أثقل منتج</div>
                    <div className="font-medium">{latestStats.heaviest?.name ?? "—"}</div>
                    <div className="text-[11px] text-muted-foreground">
                      {latestStats.heaviest ? fmtKg(latestStats.heaviest.weightKg) : ""}
                    </div>
                  </div>
                  <div className="rounded-lg border p-2">
                    <div className="text-[11px] text-muted-foreground">الحاويات المتوقعة</div>
                    <div className="font-medium">
                      {fmtNum(latestStats.expectedContainers)}{" "}
                      {latestStats.expectedContainerType
                        ? `× ${containerLabel(latestStats.expectedContainerType)}`
                        : ""}
                    </div>
                    <div className="text-[11px] text-muted-foreground">تقدير سريع قبل تشغيل المحرك</div>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" onClick={() => navigate(`/containers/ai/${latestShipment.id}`)}>
                    <Sparkles className="me-1.5 h-4 w-4" />
                    تحميل بالذكاء الاصطناعي
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => navigate(`/containers/manual/${latestShipment.id}`)}
                  >
                    <Hand className="me-1.5 h-4 w-4" />
                    التحميل اليدوي
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => navigate(`/containers/results/${latestShipment.id}`)}
                  >
                    نتائج التحسين
                  </Button>
                </div>
              </>
            ) : (
              <div className="space-y-3 py-4 text-center">
                <p className="text-sm text-muted-foreground">
                  ابدأ بشحنة من فاتورة شراء أو مورد أو تصنيف أو اختيار يدوي — أو ثبّت الشحنة التجريبية لتشوف
                  المحرك شغال على أصناف ثقيلة وهشة وطويلة.
                </p>
                <div className="flex flex-wrap justify-center gap-2">
                  <Button size="sm" onClick={() => navigate("/containers/new")}>
                    <Sparkles className="me-1.5 h-4 w-4" />
                    تحسين تحميل جديد
                  </Button>
                  <Button size="sm" variant="outline" onClick={installDemo} disabled={installing}>
                    <Database className="me-1.5 h-4 w-4" />
                    {demoProductsInstalled() ? "إعادة بناء الشحنة التجريبية" : "تثبيت شحنة تجريبية"}
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">آخر خطة تحميل</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {latestPlan && planKpis ? (
              <>
                <div className="text-sm font-medium">{latestPlan.shipmentName}</div>
                <div className="space-y-2">
                  <Bar label="استغلال الحجم" value={planKpis.volume} />
                  <Bar label="استغلال الوزن" value={planKpis.weight} />
                </div>
                <div className="flex flex-wrap gap-1.5 text-[11px]">
                  <Badge variant="outline">{fmtNum(planKpis.containers)} حاوية</Badge>
                  {planKpis.baseline > planKpis.containers && (
                    <Badge className="gap-1 bg-emerald-600 hover:bg-emerald-600">
                      <TrendingDown className="h-3 w-3" />
                      وفر {planKpis.baseline - planKpis.containers}
                    </Badge>
                  )}
                  <Badge variant="secondary" className="gap-1">
                    <Weight className="h-3 w-3" />
                    {fmtKg(latestPlan.result.totalWeightKg)}
                  </Badge>
                  <Badge variant="secondary">غير مستغل {fmtCbm(planKpis.unused)}</Badge>
                  {planKpis.warnings > 0 && (
                    <Badge variant="destructive">{planKpis.warnings} تحذير</Badge>
                  )}
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  className="w-full"
                  onClick={() => navigate(`/containers/results?plan=${latestPlan.id}`)}
                >
                  عرض الخطة ثلاثية الأبعاد
                </Button>
              </>
            ) : (
              <p className="py-6 text-center text-sm text-muted-foreground">
                لا توجد خطط محفوظة — شغّل المحرك على أي شحنة وستظهر هنا.
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">أنواع الحاويات المفعّلة</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {activeTypes.map((t) => (
            <div key={t.id} className="rounded-lg border p-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold">{t.name}</span>
                <Badge variant="outline" className="text-[10px]">
                  {fmtCbm(containerCbm(t))}
                </Badge>
              </div>
              <div className="mt-1 space-y-0.5 text-[11px] text-muted-foreground">
                <div>
                  داخلي: {fmtMeters(t.innerLengthMm)} × {fmtMeters(t.innerWidthMm)} ×{" "}
                  {fmtMeters(t.innerHeightMm)}
                </div>
                <div>
                  الباب: {fmtMeters(t.doorWidthMm)} × {fmtMeters(t.doorHeightMm)}
                </div>
                <div>الحمولة: {fmtKg(t.maxPayloadKg)}</div>
              </div>
            </div>
          ))}
          {!activeTypes.length && (
            <p className="text-sm text-muted-foreground">
              لا توجد أنواع حاويات مفعّلة — افتح صفحة الحاويات وأضف نوعاً.
            </p>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {QUICK_LINKS.map((l) => (
          <Button
            key={l.to}
            asChild
            variant={l.primary ? "default" : "outline"}
            className="h-auto justify-start gap-2 py-3"
          >
            <Link to={l.to}>
              <l.icon className="h-4 w-4" />
              {l.label}
            </Link>
          </Button>
        ))}
      </div>
    </div>
  );
}

function Kpi({
  label,
  value,
  hint,
  icon,
}: {
  label: string;
  value: string;
  hint?: string;
  icon?: React.ReactNode;
}) {
  return (
    <Card>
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

function Mini({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border bg-muted/40 p-2">
      <div className="text-[11px] text-muted-foreground">{label}</div>
      <div className="text-base font-bold">{value}</div>
    </div>
  );
}

function Bar({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <div className="mb-1 flex justify-between text-[11px]">
        <span className="text-muted-foreground">{label}</span>
        <span className="font-semibold">{fmtPct(value)}</span>
      </div>
      <Progress value={Math.min(100, value)} className="h-1.5" />
    </div>
  );
}
