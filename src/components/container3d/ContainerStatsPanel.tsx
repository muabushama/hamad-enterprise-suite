import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { AlertTriangle, CheckCircle2, XCircle } from "lucide-react";
import type { ContainerLoad } from "@/lib/container/engineTypes";
import { validateContainerLoad } from "@/lib/container/validation";
import { fmtCbm, fmtDims, fmtKg, fmtPct } from "@/lib/container/units";

const DIST_LABEL: Record<string, string> = {
  balanced: "متوازن",
  review: "يحتاج مراجعة",
  bad: "توزيع غير مناسب",
};

export function ContainerStatsPanel({ load }: { load: ContainerLoad }) {
  const report = validateContainerLoad(load.blocks, load.container);
  const dist = load.weightDistribution;
  const unused = Math.max(0, load.containerCbm - load.cargoCbm);

  const statusColor =
    dist.status === "balanced" ? "text-success" : dist.status === "review" ? "text-warning" : "text-destructive";

  return (
    <div className="space-y-3">
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">تفاصيل الحاوية {load.index}</CardTitle>
          <p className="text-xs text-muted-foreground">
            {load.containerName} — {fmtDims(load.container.innerLengthMm, load.container.innerWidthMm, load.container.innerHeightMm)}
          </p>
        </CardHeader>
        <CardContent className="space-y-3 text-xs">
          <Row label="الوزن الإجمالي" value={fmtKg(load.totalWeightKg)} />
          <div>
            <div className="mb-1 flex justify-between">
              <span className="text-muted-foreground">استغلال الوزن</span>
              <strong>{fmtPct(load.weightUtilization)}</strong>
            </div>
            <Progress value={Math.min(100, load.weightUtilization)} className="h-2" />
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              من {fmtKg(load.container.maxPayloadKg)}
            </p>
          </div>

          <Row label="الحجم الإجمالي" value={fmtCbm(load.cargoCbm)} />
          <div>
            <div className="mb-1 flex justify-between">
              <span className="text-muted-foreground">استغلال المساحة</span>
              <strong>{fmtPct(load.volumeUtilization)}</strong>
            </div>
            <Progress value={Math.min(100, load.volumeUtilization)} className="h-2" />
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              من {fmtCbm(load.containerCbm)} · المساحة الفارغة {fmtCbm(unused)}
            </p>
          </div>

          <Row label="عدد المنتجات" value={String(load.productCount)} />
          <Row label="عدد القطع" value={load.pieces.toLocaleString("ar-EG")} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">توزيع الوزن ومركز الثقل</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-xs">
          <div className="grid grid-cols-3 gap-2 text-center">
            <Zone label="أمام" kg={dist.frontKg} />
            <Zone label="وسط" kg={dist.middleKg} />
            <Zone label="خلف" kg={dist.rearKg} />
          </div>
          <div className="grid grid-cols-2 gap-2 text-center">
            <Zone label="يمين" kg={dist.rightKg} />
            <Zone label="يسار" kg={dist.leftKg} />
          </div>
          <div className="rounded-md border p-2">
            <p className={`font-semibold ${statusColor}`}>{DIST_LABEL[dist.status]}</p>
            <p className="mt-0.5 text-muted-foreground">{dist.message}</p>
            <p className="mt-1 text-[11px] text-muted-foreground" dir="ltr">
              CoG: X {Math.round(dist.cog.x)} · Y {Math.round(dist.cog.y)} · Z {Math.round(dist.cog.z)} mm
            </p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-sm">
            التحقق من الخطة
            <Badge
              variant={report.status === "valid" ? "default" : report.status === "warning" ? "secondary" : "destructive"}
            >
              {report.status === "valid" ? "صالح" : report.status === "warning" ? "تحذير" : "غير صالح"}
            </Badge>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-1.5 text-xs">
          {report.checks.map((c) => (
            <div key={c.id} className="flex items-start gap-2 border-b pb-1.5 last:border-0">
              {c.status === "valid" ? (
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" />
              ) : c.status === "warning" ? (
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" />
              ) : (
                <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-destructive" />
              )}
              <div>
                <p className="font-medium">{c.label}</p>
                <p className="text-muted-foreground">{c.message}</p>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between border-b pb-1">
      <span className="text-muted-foreground">{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function Zone({ label, kg }: { label: string; kg: number }) {
  return (
    <div className="rounded-md border bg-muted/40 p-1.5">
      <p className="text-[11px] text-muted-foreground">{label}</p>
      <p className="font-semibold">{fmtKg(kg)}</p>
    </div>
  );
}
