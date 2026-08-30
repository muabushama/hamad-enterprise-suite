import { useMemo, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Loader2, Sparkles } from "lucide-react";
import { containerCbm, type ContainerType } from "@/lib/container/containerTypesStorage";
import { compareContainerTypes } from "@/lib/container/allocation";
import type { OptimizationStrategy, ShipmentLine } from "@/lib/container/engineTypes";
import { fmtCbm, fmtDims, fmtKg, fmtNum, fmtPct } from "@/lib/container/units";

type Comparison = ReturnType<typeof compareContainerTypes>;

export function ContainerCompareTable({
  lines,
  types,
  strategy = "balanced",
  selectedTypeId,
  onSelectType,
}: {
  lines: ShipmentLine[];
  types: ContainerType[];
  strategy?: OptimizationStrategy;
  selectedTypeId?: string;
  onSelectType?: (typeId: string) => void;
}) {
  const [comparison, setComparison] = useState<Comparison | null>(null);
  const [running, setRunning] = useState(false);

  const canCompare = lines.length > 0 && types.length > 0;

  const runCompare = () => {
    if (!canCompare) return;
    setRunning(true);
    // تأجيل بسيط ليظهر مؤشر التحميل قبل الحساب المتزامن
    setTimeout(() => {
      try {
        setComparison(compareContainerTypes(lines, types, strategy));
      } finally {
        setRunning(false);
      }
    }, 30);
  };

  const bestId = useMemo(() => comparison?.[0]?.type.id, [comparison]);
  const byId = useMemo(() => {
    const map = new Map<string, Comparison[number]>();
    for (const row of comparison ?? []) map.set(row.type.id, row);
    return map;
  }, [comparison]);

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
        <div>
          <CardTitle className="text-sm">اختيار الحاوية</CardTitle>
          <p className="text-xs text-muted-foreground">
            قارن الأنواع المتاحة بالأبعاد والحمولة وفتحة الباب ونسبة الاستغلال الفعلية
          </p>
        </div>
        <Button size="sm" onClick={runCompare} disabled={!canCompare || running} className="gap-1">
          {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
          اختر أفضل حاوية بالذكاء الاصطناعي
        </Button>
      </CardHeader>
      <CardContent className="p-0">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="text-right">النوع</TableHead>
                <TableHead className="text-right">الأبعاد الداخلية</TableHead>
                <TableHead className="text-right">فتحة الباب</TableHead>
                <TableHead className="text-right">السعة</TableHead>
                <TableHead className="text-right">الحمولة</TableHead>
                <TableHead className="text-right">عدد الحاويات</TableHead>
                <TableHead className="text-right">استغلال المساحة</TableHead>
                <TableHead className="text-right">استغلال الوزن</TableHead>
                <TableHead className="text-right"></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {types.map((t) => {
                const row = byId.get(t.id);
                const isBest = t.id === bestId;
                return (
                  <TableRow key={t.id} className={selectedTypeId === t.id ? "bg-primary/5" : undefined}>
                    <TableCell className="font-medium">
                      <div className="flex items-center gap-1.5">
                        {t.name}
                        {isBest && <Badge className="text-[10px]">الأفضل</Badge>}
                      </div>
                      {t.nameEn && <p className="text-[11px] text-muted-foreground" dir="ltr">{t.nameEn}</p>}
                    </TableCell>
                    <TableCell className="text-xs">
                      {fmtDims(t.innerLengthMm, t.innerWidthMm, t.innerHeightMm)}
                    </TableCell>
                    <TableCell className="text-xs">
                      {(t.doorWidthMm / 1000).toFixed(3)} × {(t.doorHeightMm / 1000).toFixed(3)} م
                    </TableCell>
                    <TableCell className="text-xs">{fmtCbm(containerCbm(t))}</TableCell>
                    <TableCell className="text-xs">{fmtKg(t.maxPayloadKg)}</TableCell>
                    <TableCell className="text-xs font-semibold">
                      {row ? fmtNum(row.containersNeeded) : "—"}
                    </TableCell>
                    <TableCell className="text-xs">{row ? fmtPct(row.volumeUtilization) : "—"}</TableCell>
                    <TableCell className="text-xs">{row ? fmtPct(row.weightUtilization) : "—"}</TableCell>
                    <TableCell>
                      {onSelectType && (
                        <Button
                          size="sm"
                          variant={selectedTypeId === t.id ? "default" : "outline"}
                          className="h-7 text-xs"
                          onClick={() => onSelectType(t.id)}
                        >
                          {selectedTypeId === t.id ? "مختارة" : "اختيار"}
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
        {comparison && comparison[0] && (
          <p className="border-t p-3 text-xs text-muted-foreground">
            الأفضل: <strong className="text-foreground">{comparison[0].type.name}</strong> بعدد{" "}
            {fmtNum(comparison[0].containersNeeded)} حاوية واستغلال مساحة {fmtPct(comparison[0].volumeUtilization)}{" "}
            وفراغ غير مستغل {fmtCbm(comparison[0].unusedCbm)}.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
