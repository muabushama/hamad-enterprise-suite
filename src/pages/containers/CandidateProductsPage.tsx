import { useMemo, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Sparkles, PackageSearch, AlertTriangle, Weight, Box as BoxIcon } from "lucide-react";
import { useContainerModule } from "@/hooks/useContainerModule";
import { lineFromProduct } from "@/lib/container/shipmentMath";
import {
  analyzeEmptySpaces,
  findProductsForSpace,
  type AnalyzedSpace,
  type SpaceFitSuggestion,
} from "@/lib/container/emptySpace";
import { containerCbm, containerLabel } from "@/lib/container/containerTypesStorage";
import { fmtCbm, fmtKg, fmtMeters, fmtPct } from "@/lib/container/units";
import type { ContainerLoad, FreeSpace } from "@/lib/container/engineTypes";

type Mode = "container" | "plan_space";

export default function CandidateProductsPage() {
  const { catalog, activeTypes, plans, shipments } = useContainerModule();
  const [mode, setMode] = useState<Mode>("container");
  const [typeId, setTypeId] = useState<string>(activeTypes[0]?.id ?? "");
  const [planId, setPlanId] = useState<string>(plans[0]?.id ?? "");
  const [containerIdx, setContainerIdx] = useState(0);
  const [spaceId, setSpaceId] = useState<string>("");
  const [search, setSearch] = useState("");
  const [maxQty, setMaxQty] = useState("500");
  const [ran, setRan] = useState(false);

  const containerType = useMemo(
    () => activeTypes.find((t) => t.id === typeId) ?? activeTypes[0] ?? null,
    [activeTypes, typeId]
  );

  const plan = useMemo(() => plans.find((p) => p.id === planId) ?? null, [plans, planId]);

  const planLoad = useMemo<ContainerLoad | null>(
    () => plan?.result.containers[containerIdx] ?? null,
    [plan, containerIdx]
  );

  const spaces = useMemo<AnalyzedSpace[]>(() => {
    if (!planLoad) return [];
    return analyzeEmptySpaces(planLoad).spaces.filter((s) => s.klass !== "unusable");
  }, [planLoad]);

  const selectedSpace = useMemo(
    () => spaces.find((s) => s.id === spaceId) ?? spaces[0] ?? null,
    [spaces, spaceId]
  );

  /** الأصناف المرشحة من كتالوج النظام الحالي */
  const candidates = useMemo(() => {
    const q = search.trim().toLowerCase();
    const qty = Math.max(1, Number(maxQty) || 1);
    return catalog
      .filter((p) => {
        if (!q) return true;
        return (
          p.nameAr.toLowerCase().includes(q) ||
          (p.sku ?? "").toLowerCase().includes(q) ||
          (p.categoryPath ?? "").toLowerCase().includes(q) ||
          (p.brand ?? "").toLowerCase().includes(q)
        );
      })
      .map((p) => lineFromProduct(p, qty))
      .filter((l) => l.lengthMm > 0 && l.widthMm > 0 && l.heightMm > 0);
  }, [catalog, search, maxQty]);

  const target = useMemo<{
    space: FreeSpace;
    supported: boolean;
    currentWeightKg: number;
    currentCargoCbm: number;
    label: string;
  } | null>(() => {
    if (mode === "container") {
      if (!containerType) return null;
      return {
        space: {
          x: 0,
          y: 0,
          z: 0,
          l: containerType.innerLengthMm,
          w: containerType.innerWidthMm,
          h: containerType.innerHeightMm,
        },
        supported: true,
        currentWeightKg: 0,
        currentCargoCbm: 0,
        label: `حاوية فارغة — ${containerLabel(containerType)}`,
      };
    }
    if (!planLoad || !selectedSpace) return null;
    return {
      space: selectedSpace,
      supported: selectedSpace.supported,
      currentWeightKg: planLoad.totalWeightKg,
      currentCargoCbm: planLoad.cargoCbm,
      label: `${selectedSpace.id} — ${selectedSpace.label}`,
    };
  }, [mode, containerType, planLoad, selectedSpace]);

  const activeContainer = mode === "container" ? containerType : planLoad?.container ?? null;

  const suggestions = useMemo<SpaceFitSuggestion[]>(() => {
    if (!ran || !target || !activeContainer) return [];
    return findProductsForSpace({
      space: target.space,
      candidates,
      container: activeContainer,
      currentWeightKg: target.currentWeightKg,
      currentCargoCbm: target.currentCargoCbm,
      supported: target.supported,
      limit: 15,
    });
  }, [ran, target, activeContainer, candidates]);

  const shipmentName = (id?: string) => shipments.find((s) => s.id === id)?.name ?? id ?? "";

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold">المنتجات المرشحة</h1>
        <p className="text-sm text-muted-foreground">
          النظام يبحث فعلياً في منتجات النظام ويحسب لكل صنف أفضل اتجاه والكمية الممكنة والوزن وأثره على
          الاستغلال — مع احترام التكديس والهشاشة وفتحة الباب والحمولة المتبقية.
        </p>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">حدد الهدف</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant={mode === "container" ? "default" : "outline"}
              onClick={() => {
                setMode("container");
                setRan(false);
              }}
            >
              <BoxIcon className="me-1.5 h-4 w-4" />
              حاوية كاملة فارغة
            </Button>
            <Button
              size="sm"
              variant={mode === "plan_space" ? "default" : "outline"}
              onClick={() => {
                setMode("plan_space");
                setRan(false);
              }}
              disabled={!plans.length}
            >
              <PackageSearch className="me-1.5 h-4 w-4" />
              مساحة فارغة في خطة محفوظة
            </Button>
          </div>

          <div className="grid gap-3 md:grid-cols-3">
            {mode === "container" ? (
              <div className="space-y-1.5">
                <Label className="text-xs">نوع الحاوية</Label>
                <Select value={containerType?.id ?? ""} onValueChange={setTypeId}>
                  <SelectTrigger className="h-9">
                    <SelectValue placeholder="اختر الحاوية" />
                  </SelectTrigger>
                  <SelectContent>
                    {activeTypes.map((t) => (
                      <SelectItem key={t.id} value={t.id}>
                        {containerLabel(t)} — {fmtCbm(containerCbm(t))}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : (
              <>
                <div className="space-y-1.5">
                  <Label className="text-xs">الخطة</Label>
                  <Select
                    value={planId}
                    onValueChange={(v) => {
                      setPlanId(v);
                      setContainerIdx(0);
                      setSpaceId("");
                      setRan(false);
                    }}
                  >
                    <SelectTrigger className="h-9">
                      <SelectValue placeholder="اختر الخطة" />
                    </SelectTrigger>
                    <SelectContent>
                      {plans.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {shipmentName(p.shipmentId)} — {p.result.containers.length} حاوية
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">الحاوية</Label>
                  <Select
                    value={String(containerIdx)}
                    onValueChange={(v) => {
                      setContainerIdx(Number(v));
                      setSpaceId("");
                      setRan(false);
                    }}
                  >
                    <SelectTrigger className="h-9">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {(plan?.result.containers ?? []).map((c, i) => (
                        <SelectItem key={i} value={String(i)}>
                          حاوية {i + 1} — {containerLabel(c.container)} · استغلال{" "}
                          {fmtPct(c.volumeUtilization)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">المساحة الفارغة</Label>
                  <Select
                    value={selectedSpace?.id ?? ""}
                    onValueChange={(v) => {
                      setSpaceId(v);
                      setRan(false);
                    }}
                  >
                    <SelectTrigger className="h-9">
                      <SelectValue placeholder="اختر الفراغ" />
                    </SelectTrigger>
                    <SelectContent>
                      {spaces.map((s) => (
                        <SelectItem key={s.id} value={s.id}>
                          {s.id} — {fmtMeters(s.l)}×{fmtMeters(s.w)}×{fmtMeters(s.h)} · {fmtCbm(s.cbm)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </>
            )}

            <div className="space-y-1.5">
              <Label className="text-xs">بحث في المنتجات</Label>
              <Input
                className="h-9"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="الاسم / SKU / التصنيف / المورد"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">أقصى كمية متاحة للصنف</Label>
              <Input
                type="number"
                className="h-9"
                value={maxQty}
                onChange={(e) => setMaxQty(e.target.value)}
              />
            </div>
          </div>

          <Separator />
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="secondary" className="text-[11px]">
              {candidates.length} صنف بأبعاد صالحة
            </Badge>
            {target && (
              <Badge variant="outline" className="text-[11px]">
                الهدف: {target.label} · {fmtMeters(target.space.l)}×{fmtMeters(target.space.w)}×
                {fmtMeters(target.space.h)}
              </Badge>
            )}
            <Button className="ms-auto" onClick={() => setRan(true)} disabled={!target || !candidates.length}>
              <Sparkles className="me-1.5 h-4 w-4" />
              اقترح لي المنتجات المناسبة
            </Button>
          </div>
        </CardContent>
      </Card>

      {ran && !suggestions.length && (
        <Alert variant="destructive">
          <AlertTriangle className="h-4 w-4" />
          <AlertDescription>
            لا يوجد صنف يناسب هذا المكان بأبعاده الحالية. الفراغ{" "}
            {target ? `${fmtMeters(target.space.l)}×${fmtMeters(target.space.w)}×${fmtMeters(target.space.h)}` : ""}{" "}
            أصغر من أصغر صنف متاح، أو الحمولة المتبقية لا تسمح، أو الفراغ غير مسنود من أسفل.
          </AlertDescription>
        </Alert>
      )}

      {suggestions.length > 0 && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">أفضل المنتجات لهذا المكان</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="text-right">#</TableHead>
                    <TableHead className="text-right">المنتج</TableHead>
                    <TableHead className="text-right">الأبعاد بعد التدوير</TableHead>
                    <TableHead className="text-right">الاتجاه</TableHead>
                    <TableHead className="text-right">التوزيع</TableHead>
                    <TableHead className="text-right">الكمية</TableHead>
                    <TableHead className="text-right">الوزن</TableHead>
                    <TableHead className="text-right">امتلاء الفراغ</TableHead>
                    <TableHead className="text-right">زيادة الاستغلال</TableHead>
                    <TableHead className="text-right">الباب</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {suggestions.map((s, i) => (
                    <TableRow key={`${s.line.productId}-${s.orientation}`}>
                      <TableCell className="font-mono text-xs">{i + 1}</TableCell>
                      <TableCell>
                        <div className="text-sm font-medium">{s.line.name}</div>
                        <div className="text-[11px] text-muted-foreground">
                          {s.line.sku}
                          {s.line.fragile ? " · قابل للكسر" : ""}
                          {s.line.keepUpright ? " · يبقى قائماً" : ""}
                          {!s.line.stackable ? " · غير قابل للتكديس" : ""}
                        </div>
                        {s.note && <div className="text-[11px] text-amber-600">{s.note}</div>}
                      </TableCell>
                      <TableCell className="font-mono text-xs">
                        {s.itemL} × {s.itemW} × {s.itemH} mm
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className="font-mono text-[11px]">
                          {s.orientation}
                        </Badge>
                      </TableCell>
                      <TableCell className="font-mono text-xs">
                        {s.nx} × {s.ny} × {s.nz}
                      </TableCell>
                      <TableCell className="font-semibold">{s.count.toLocaleString("ar-EG")}</TableCell>
                      <TableCell className="text-xs">
                        <span className="inline-flex items-center gap-1">
                          <Weight className="h-3 w-3 text-muted-foreground" />
                          {fmtKg(s.totalWeightKg)}
                        </span>
                      </TableCell>
                      <TableCell>
                        <span
                          className={
                            s.spaceFillPct >= 70
                              ? "font-semibold text-emerald-600"
                              : s.spaceFillPct >= 40
                                ? "font-semibold text-amber-600"
                                : "text-muted-foreground"
                          }
                        >
                          {fmtPct(s.spaceFillPct)}
                        </span>
                      </TableCell>
                      <TableCell className="text-xs">+{fmtPct(s.utilizationGainPct)}</TableCell>
                      <TableCell>
                        {s.fitsThroughDoor ? (
                          <Badge className="bg-emerald-600 text-[11px] hover:bg-emerald-600">يمر</Badge>
                        ) : (
                          <Badge variant="destructive" className="text-[11px]">
                            يحتاج تدوير
                          </Badge>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <div className="border-t p-3 text-xs text-muted-foreground">
              أفضل ترشيح: يمكن إضافة {suggestions[0].count.toLocaleString("ar-EG")} وحدة من «
              {suggestions[0].line.name}» باتجاه {suggestions[0].orientation} بوزن{" "}
              {fmtKg(suggestions[0].totalWeightKg)} — يرفع الاستغلال بنسبة{" "}
              {fmtPct(suggestions[0].utilizationGainPct)} دون التأثير على استقرار التحميل.
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
