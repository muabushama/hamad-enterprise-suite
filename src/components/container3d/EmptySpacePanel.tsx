import { useMemo } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { PackageSearch } from "lucide-react";
import type { ContainerLoad, ShipmentLine } from "@/lib/container/engineTypes";
import { findProductsForSpace, type AnalyzedSpace } from "@/lib/container/emptySpace";
import { fmtCbm, fmtKg, fmtNum, fmtPct } from "@/lib/container/units";

type Analysis = {
  spaces: AnalyzedSpace[];
  totalEmptyCbm: number;
  usableEmptyCbm: number;
  unusableEmptyCbm: number;
};

const CLASS_STYLE: Record<AnalyzedSpace["klass"], string> = {
  large: "border-success/50 bg-success/5",
  medium: "border-warning/50 bg-warning/5",
  small: "border-muted",
  unusable: "border-muted opacity-70",
};

export function EmptySpacePanel({
  load,
  lines,
  analysis,
  selectedSpace,
  onSelectSpace,
  onPlace,
}: {
  load: ContainerLoad;
  lines: ShipmentLine[];
  analysis: Analysis;
  selectedSpace: AnalyzedSpace | null;
  onSelectSpace: (space: AnalyzedSpace) => void;
  onPlace?: (space: AnalyzedSpace, productId: string, orientation: string, qty: number) => void;
}) {
  const suggestions = useMemo(() => {
    if (!selectedSpace) return [];
    return findProductsForSpace({
      space: selectedSpace,
      candidates: lines,
      container: load.container,
      currentWeightKg: load.totalWeightKg,
      currentCargoCbm: load.cargoCbm,
      supported: selectedSpace.supported,
    });
  }, [selectedSpace, lines, load]);

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm">تحليل المساحة الفارغة</CardTitle>
        <p className="text-xs text-muted-foreground">
          إجمالي الفراغ {fmtCbm(analysis.totalEmptyCbm)} — قابل للاستغلال {fmtCbm(analysis.usableEmptyCbm)} · غير قابل{" "}
          {fmtCbm(analysis.unusableEmptyCbm)}
        </p>
      </CardHeader>
      <CardContent className="space-y-2">
        <ScrollArea className="h-40">
          <div className="space-y-1 pe-2">
            {analysis.spaces.length === 0 && (
              <p className="py-6 text-center text-xs text-muted-foreground">لا توجد فراغات مكعبة معتبرة</p>
            )}
            {analysis.spaces.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => onSelectSpace(s)}
                className={`w-full rounded-md border p-2 text-right text-xs transition ${CLASS_STYLE[s.klass]} ${
                  selectedSpace?.id === s.id ? "ring-2 ring-primary" : ""
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium">{s.label}</span>
                  <Badge variant="outline" className="text-[10px]">
                    {fmtCbm(s.cbm)} · {fmtPct(s.sharePct)}
                  </Badge>
                </div>
                <p className="text-[11px] text-muted-foreground" dir="ltr">
                  {Math.round(s.l)} × {Math.round(s.w)} × {Math.round(s.h)} mm @ X{Math.round(s.x)} Y{Math.round(s.y)} Z
                  {Math.round(s.z)}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  {s.supported ? `مسنودة (${fmtPct(s.supportRatio * 100)})` : "غير مسنودة — لا يمكن الوضع فيها مباشرة"}
                </p>
              </button>
            ))}
          </div>
        </ScrollArea>

        {selectedSpace && (
          <div className="rounded-md border p-2">
            <p className="flex items-center gap-1 text-xs font-semibold">
              <PackageSearch className="h-3.5 w-3.5" />
              منتجات مناسبة لهذا المكان
            </p>
            {suggestions.length === 0 ? (
              <p className="mt-1 text-[11px] text-muted-foreground">
                لا يوجد صنف من أصناف الشحنة يناسب هذا الفراغ بالاتجاهات والقيود المسموحة.
              </p>
            ) : (
              <ul className="mt-1 space-y-1">
                {suggestions.map((s) => (
                  <li key={`${s.line.productId}-${s.orientation}`} className="rounded border p-1.5 text-[11px]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium">{s.line.name}</span>
                      <Badge className="text-[10px]">{fmtNum(s.count)} قطعة</Badge>
                    </div>
                    <p className="text-muted-foreground">
                      اتجاه {s.orientation} ({Math.round(s.itemL)}×{Math.round(s.itemW)}×{Math.round(s.itemH)} mm) · وزن{" "}
                      {fmtKg(s.totalWeightKg)} · امتلاء الفراغ {fmtPct(s.spaceFillPct)} · تحسين الاستغلال +
                      {fmtPct(s.utilizationGainPct)}
                    </p>
                    {!s.fitsThroughDoor && (
                      <p className="text-destructive">تحذير: هذا الاتجاه لا يمر من فتحة الباب</p>
                    )}
                    {s.note && <p className="text-muted-foreground">{s.note}</p>}
                    {onPlace && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="mt-1 h-6 w-full text-[11px]"
                        onClick={() => onPlace(selectedSpace, s.line.productId, s.orientation, s.count)}
                      >
                        ضع المنتج هنا
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
