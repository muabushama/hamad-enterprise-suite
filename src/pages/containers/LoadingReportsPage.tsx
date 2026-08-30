import { useMemo, useRef, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toast } from "sonner";
import {
  FileText,
  FileSpreadsheet,
  FileDown,
  Loader2,
  Camera,
  Boxes,
  ExternalLink,
} from "lucide-react";
import { Link } from "react-router-dom";
import { useContainerModule } from "@/hooks/useContainerModule";
import { containerLabel } from "@/lib/container/containerTypesStorage";
import { fmtCbm, fmtKg, fmtPct } from "@/lib/container/units";
import { STRATEGY_LABEL } from "@/lib/container/engineTypes";
import {
  exportLoadingCsv,
  exportLoadingExcel,
  printLoadingReport,
  type ReportSnapshot,
} from "@/lib/container/loadingReport";
import { ContainerViewer, DEFAULT_VIEWER_SETTINGS, type ViewPreset } from "@/components/container3d/ContainerViewer";
import type { StoredLoadingPlan } from "@/lib/container/loadPlanStorage";

const SNAPSHOT_VIEWS: Array<{ view: ViewPreset; title: string }> = [
  { view: "iso", title: "منظور ثلاثي الأبعاد" },
  { view: "top", title: "منظر أعلى" },
];

export default function LoadingReportsPage() {
  const { plans, shipments } = useContainerModule();
  const [withImages, setWithImages] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [capture, setCapture] = useState<{
    plan: StoredLoadingPlan;
    containerIdx: number;
    viewIdx: number;
  } | null>(null);
  const captureRef = useRef<(() => string | null) | null>(null);

  const supplierOf = (plan: StoredLoadingPlan) =>
    shipments.find((s) => s.id === plan.shipmentId)?.supplierName ?? "";

  const sorted = useMemo(
    () => [...plans].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [plans]
  );

  /** يصوّر كل حاوية من منظورين ثم يفتح التقرير */
  const buildPdf = async (plan: StoredLoadingPlan) => {
    setBusyId(plan.id);
    const snapshots: ReportSnapshot[] = [];
    try {
      if (withImages) {
        for (let ci = 0; ci < plan.result.containers.length; ci++) {
          for (let vi = 0; vi < SNAPSHOT_VIEWS.length; vi++) {
            setCapture({ plan, containerIdx: ci, viewIdx: vi });
            await new Promise((r) => setTimeout(r, 420));
            const url = captureRef.current?.();
            if (url) {
              snapshots.push({
                title: `حاوية ${ci + 1} — ${SNAPSHOT_VIEWS[vi].title}`,
                dataUrl: url,
              });
            }
          }
        }
      }
      printLoadingReport({
        plan,
        snapshots,
        supplierName: supplierOf(plan),
        notes: plan.notes,
      });
      if (withImages && !snapshots.length) {
        toast.warning("تعذر تصوير المشهد ثلاثي الأبعاد — تم إنشاء التقرير بدون صور");
      }
    } finally {
      setCapture(null);
      setBusyId(null);
    }
  };

  const captureContainer = capture?.plan.result.containers[capture.containerIdx] ?? null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">تقارير التحميل</h1>
          <p className="text-sm text-muted-foreground">
            تقرير كامل لكل خطة: بيانات الشحنة والمورد والأصناف والكميات والوزن والحجم ونوع الحاوية وتوزيع
            المنتجات وترتيب التحميل والتحذيرات وصور الخطة ثلاثية الأبعاد.
          </p>
        </div>
        <div className="flex items-center gap-2 rounded-lg border px-3 py-2">
          <Camera className="h-4 w-4 text-muted-foreground" />
          <Label htmlFor="with-images" className="text-xs">
            إرفاق صور 3D في PDF
          </Label>
          <Switch id="with-images" checked={withImages} onCheckedChange={setWithImages} />
        </div>
      </div>

      {!sorted.length ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 p-10 text-center">
            <Boxes className="h-10 w-10 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">
              لا توجد خطط محفوظة بعد. ابدأ بتحسين تحميل جديد ثم احفظ الخطة ليظهر تقريرها هنا.
            </p>
            <Button asChild size="sm">
              <Link to="/containers/new">تحسين تحميل جديد</Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">الخطط المحفوظة ({sorted.length})</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="text-right">الشحنة</TableHead>
                    <TableHead className="text-right">التاريخ</TableHead>
                    <TableHead className="text-right">الاستراتيجية</TableHead>
                    <TableHead className="text-right">الحاويات</TableHead>
                    <TableHead className="text-right">القطع</TableHead>
                    <TableHead className="text-right">الوزن</TableHead>
                    <TableHead className="text-right">الحجم</TableHead>
                    <TableHead className="text-right">الاستغلال</TableHead>
                    <TableHead className="text-right">التصدير</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {sorted.map((plan) => {
                    const r = plan.result;
                    const saved =
                      plan.baselineContainers && plan.baselineContainers > r.containers.length
                        ? plan.baselineContainers - r.containers.length
                        : 0;
                    return (
                      <TableRow key={plan.id}>
                        <TableCell>
                          <div className="flex items-center gap-1.5 text-sm font-medium">
                            {plan.shipmentName || plan.id}
                            <Button asChild size="icon" variant="ghost" className="h-6 w-6">
                              <Link to={`/containers/results?plan=${plan.id}`}>
                                <ExternalLink className="h-3 w-3" />
                              </Link>
                            </Button>
                          </div>
                          <div className="text-[11px] text-muted-foreground">
                            {supplierOf(plan) || plan.id}
                          </div>
                        </TableCell>
                        <TableCell className="text-xs">
                          {new Date(plan.createdAt).toLocaleDateString("ar-EG")}
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline" className="text-[11px]">
                            {STRATEGY_LABEL[plan.strategy]}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <div className="text-sm font-semibold">{r.containers.length}</div>
                          <div className="text-[11px] text-muted-foreground">
                            {Array.from(new Set(r.containers.map((c) => containerLabel(c.container)))).join(
                              " + "
                            )}
                          </div>
                          {saved > 0 && (
                            <Badge className="mt-0.5 bg-emerald-600 text-[10px] hover:bg-emerald-600">
                              وفر {saved} حاوية
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell className="text-xs">{r.loadedPieces.toLocaleString("ar-EG")}</TableCell>
                        <TableCell className="text-xs">{fmtKg(r.totalWeightKg)}</TableCell>
                        <TableCell className="text-xs">{fmtCbm(r.totalCbm)}</TableCell>
                        <TableCell className="text-xs">
                          حجم {fmtPct(r.volumeUtilization)}
                          <br />
                          وزن {fmtPct(r.weightUtilization)}
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-wrap gap-1">
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 gap-1 px-2 text-[11px]"
                              disabled={busyId === plan.id}
                              onClick={() => void buildPdf(plan)}
                            >
                              {busyId === plan.id ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <FileText className="h-3 w-3" />
                              )}
                              PDF
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 gap-1 px-2 text-[11px]"
                              onClick={() => exportLoadingExcel(plan)}
                            >
                              <FileSpreadsheet className="h-3 w-3" />
                              Excel
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 gap-1 px-2 text-[11px]"
                              onClick={() => exportLoadingCsv(plan)}
                            >
                              <FileDown className="h-3 w-3" />
                              CSV
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
            <Separator />
            <p className="p-3 text-[11px] text-muted-foreground">
              تقرير PDF يُفتح في نافذة الطباعة — اختر «حفظ كـ PDF» من إعدادات الطباعة. صور 3D تُلتقط من نفس
              خطة المحرك بلا أي تعديل على المواضع.
            </p>
          </CardContent>
        </Card>
      )}

      {/* عارض مخفي لالتقاط صور الخطة — خارج الشاشة حتى لا يؤثر على التصميم */}
      {capture && captureContainer && (
        <div
          aria-hidden
          className="pointer-events-none fixed left-[-9999px] top-0"
          style={{ width: 900, height: 560 }}
        >
          <ContainerViewer
            container={captureContainer.container}
            blocks={captureContainer.blocks}
            settings={{
              ...DEFAULT_VIEWER_SETTINGS,
              view: SNAPSHOT_VIEWS[capture.viewIdx].view,
              wallMode: "transparent",
            }}
            captureRef={captureRef}
            className="h-[560px] w-[900px]"
          />
        </div>
      )}
    </div>
  );
}
