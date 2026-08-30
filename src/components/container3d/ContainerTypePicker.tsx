import { useMemo, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Check, Loader2, Maximize2, RotateCcw, Sparkles, Table2 } from "lucide-react";
import { containerCbm, type ContainerType } from "@/lib/container/containerTypesStorage";
import { compareContainerTypes } from "@/lib/container/allocation";
import type { OptimizationStrategy, ShipmentLine } from "@/lib/container/engineTypes";
import { fmtCbm, fmtKg, fmtNum, fmtPct } from "@/lib/container/units";
import { ContainerPreview3D, ContainerSilhouette, containerHullColor } from "@/components/container3d/ContainerModel3D";
import { ContainerCompareTable } from "@/components/container3d/ContainerCompareTable";

type Comparison = ReturnType<typeof compareContainerTypes>;

const m3 = (mm: number) => (mm / 1000).toFixed(3);

/**
 * شريط اختيار نوع الحاوية — كل نوع بمجسم ثلاثي الأبعاد حقيقي بأبعاده الفعلية
 * يمكن تدويره 360 درجة، مع الأبعاد والحمولة والسعة وفتحة الباب.
 */
export function ContainerTypePicker({
  types,
  selectedId,
  onSelect,
  lines,
  strategy = "balanced",
  title = "اختر نوع الحاوية",
  allowClear = false,
}: {
  types: ContainerType[];
  selectedId?: string;
  onSelect: (typeId: string) => void;
  /** أصناف الشحنة — تُستخدم لحساب أفضل حاوية فعلياً بالمحرك */
  lines?: ShipmentLine[];
  strategy?: OptimizationStrategy;
  title?: string;
  /** يعرض خيار «اختيار تلقائي» لإلغاء تقييد النوع */
  allowClear?: boolean;
}) {
  const [comparison, setComparison] = useState<Comparison | null>(null);
  const [running, setRunning] = useState(false);
  const [showTable, setShowTable] = useState(false);
  const [zoomType, setZoomType] = useState<ContainerType | null>(null);

  const canCompare = !!lines?.length && types.length > 0;

  const runCompare = () => {
    if (!canCompare) return;
    setRunning(true);
    // تأجيل بسيط ليظهر مؤشر التحميل قبل الحساب المتزامن
    setTimeout(() => {
      try {
        const rows = compareContainerTypes(lines!, types, strategy);
        setComparison(rows);
        if (rows[0]) onSelect(rows[0].type.id);
      } finally {
        setRunning(false);
      }
    }, 30);
  };

  const byId = useMemo(() => {
    const map = new Map<string, Comparison[number]>();
    for (const row of comparison ?? []) map.set(row.type.id, row);
    return map;
  }, [comparison]);
  const bestId = comparison?.[0]?.type.id;

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-3">
        <div>
          <CardTitle className="text-base">{title}</CardTitle>
          <p className="text-xs text-muted-foreground">
            الأبعاد الداخلية الحقيقية — اضغط أيقونة التكبير لتدوير الحاوية 360 درجة
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {allowClear && (
            <Button
              size="sm"
              variant={selectedId ? "outline" : "secondary"}
              className="h-8 gap-1 text-xs"
              onClick={() => onSelect("")}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              اختيار تلقائي
            </Button>
          )}
          <Button
            size="sm"
            variant="outline"
            className="h-8 gap-1 text-xs"
            onClick={() => setShowTable((v) => !v)}
          >
            <Table2 className="h-3.5 w-3.5" />
            مقارنة الحاويات
          </Button>
          <Button
            size="sm"
            className="h-8 gap-1 text-xs"
            disabled={!canCompare || running}
            onClick={runCompare}
            title={canCompare ? undefined : "اختر شحنة بأصناف أولاً"}
          >
            {running ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            اختر أفضل حاوية بالذكاء الاصطناعي
          </Button>
        </div>
      </CardHeader>

      <CardContent className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {types.map((t) => {
            const selected = selectedId === t.id;
            const row = byId.get(t.id);
            const isBest = t.id === bestId;
            return (
              <div
                key={t.id}
                role="button"
                tabIndex={0}
                onClick={() => onSelect(t.id)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSelect(t.id);
                  }
                }}
                className={`group relative overflow-hidden rounded-xl border-2 bg-card text-right transition-all ${
                  selected
                    ? "border-primary shadow-lg ring-2 ring-primary/20"
                    : "border-border hover:border-primary/50 hover:shadow-md"
                }`}
              >
                <div className="flex items-start justify-between gap-2 px-3 pt-2.5">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-bold leading-tight">{t.name}</div>
                    {t.nameEn && (
                      <div className="truncate text-[11px] text-muted-foreground" dir="ltr">
                        {t.nameEn}
                      </div>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    {isBest && <Badge className="h-5 px-1.5 text-[10px]">الأفضل</Badge>}
                    <span
                      className={`flex h-5 w-5 items-center justify-center rounded-full border-2 transition-colors ${
                        selected
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-muted-foreground/30"
                      }`}
                    >
                      {selected && <Check className="h-3 w-3" />}
                    </span>
                  </div>
                </div>

                <div className="relative h-32">
                  <ContainerSilhouette type={t} />
                  <Button
                    size="icon"
                    variant="secondary"
                    className="absolute bottom-1 left-1 h-6 w-6 opacity-0 transition-opacity group-hover:opacity-100"
                    title="عرض بحجم أكبر ودوران كامل"
                    onClick={(e) => {
                      e.stopPropagation();
                      setZoomType(t);
                    }}
                  >
                    <Maximize2 className="h-3 w-3" />
                  </Button>
                </div>

                <div className="space-y-1 border-t bg-muted/30 px-3 py-2 text-[11px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">الأبعاد الداخلية</span>
                    <span className="font-semibold" dir="ltr">
                      {m3(t.innerLengthMm)} × {m3(t.innerWidthMm)} × {m3(t.innerHeightMm)} م
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">الحمولة القصوى</span>
                    <span className="font-semibold">{fmtKg(t.maxPayloadKg)}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">السعة</span>
                    <span className="font-semibold">{fmtCbm(containerCbm(t))}</span>
                  </div>
                  {row && (
                    <>
                      <Separator className="my-1" />
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-muted-foreground">لشحنتك</span>
                        <span className="font-bold text-primary">
                          {fmtNum(row.containersNeeded)} حاوية · {fmtPct(row.volumeUtilization)}
                        </span>
                      </div>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {comparison?.[0] && (
          <p className="rounded-lg border bg-muted/40 p-2.5 text-xs">
            الأفضل لشحنتك: <strong>{comparison[0].type.name}</strong> بعدد{" "}
            {fmtNum(comparison[0].containersNeeded)} حاوية، استغلال مساحة{" "}
            {fmtPct(comparison[0].volumeUtilization)} واستغلال وزن{" "}
            {fmtPct(comparison[0].weightUtilization)}، والفراغ غير المستغل{" "}
            {fmtCbm(comparison[0].unusedCbm)}.
          </p>
        )}

        {showTable && (
          <ContainerCompareTable
            lines={lines ?? []}
            types={types}
            strategy={strategy}
            selectedTypeId={selectedId}
            onSelectType={onSelect}
          />
        )}
      </CardContent>

      <ContainerZoomDialog type={zoomType} onClose={() => setZoomType(null)} />
    </Card>
  );
}

/* ==================== نافذة العرض الكامل بدوران 360 ==================== */

function ContainerZoomDialog({
  type,
  onClose,
}: {
  type: ContainerType | null;
  onClose: () => void;
}) {
  const [openDoors, setOpenDoors] = useState(true);
  const [interior, setInterior] = useState(false);

  return (
    <Dialog open={!!type} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-4xl">
        {type && (
          <>
            <DialogHeader>
              <DialogTitle className="flex flex-wrap items-center gap-2">
                {type.name}
                {type.nameEn && (
                  <Badge variant="outline" className="text-[11px]" dir="ltr">
                    {type.nameEn}
                  </Badge>
                )}
              </DialogTitle>
              <DialogDescription>
                اسحب بالماوس للدوران 360 درجة، وبعجلة الماوس للتصغير والتكبير
              </DialogDescription>
            </DialogHeader>

            <div className="rounded-xl border bg-gradient-to-b from-muted/60 to-background">
              <ContainerPreview3D
                type={type}
                openDoors={openDoors}
                showInterior={interior}
                autoSpin={false}
                enableZoom
                className="h-[340px] w-full"
              />
            </div>

            <div className="flex flex-wrap items-center gap-4">
              <div className="flex items-center gap-2">
                <Switch checked={openDoors} onCheckedChange={setOpenDoors} />
                <Label className="text-xs">الأبواب مفتوحة</Label>
              </div>
              <div className="flex items-center gap-2">
                <Switch checked={interior} onCheckedChange={setInterior} />
                <Label className="text-xs">جدران شفافة (عرض الداخل)</Label>
              </div>
            </div>

            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              <Spec label="الطول الداخلي" value={`${m3(type.innerLengthMm)} م`} />
              <Spec label="العرض الداخلي" value={`${m3(type.innerWidthMm)} م`} />
              <Spec label="الارتفاع الداخلي" value={`${m3(type.innerHeightMm)} م`} />
              <Spec
                label="فتحة الباب"
                value={`${m3(type.doorWidthMm)} × ${m3(type.doorHeightMm)} م`}
              />
              <Spec label="السعة الداخلية" value={fmtCbm(containerCbm(type))} />
              <Spec label="الحمولة القصوى" value={fmtKg(type.maxPayloadKg)} />
              <Spec label="الوزن الإجمالي الأقصى" value={fmtKg(type.maxGrossWeightKg)} />
              <Spec
                label="لون الطلاء في المجسم"
                value={
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className="inline-block h-3 w-3 rounded-sm border"
                      style={{ background: containerHullColor(type) }}
                    />
                    {containerHullColor(type)}
                  </span>
                }
              />
              {type.notes && <Spec label="ملاحظات" value={type.notes} />}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function Spec({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="rounded-lg border p-2">
      <div className="text-[11px] text-muted-foreground">{label}</div>
      <div className="text-sm font-semibold">{value}</div>
    </div>
  );
}
