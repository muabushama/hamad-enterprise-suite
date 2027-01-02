import { useMemo, useRef, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { toast } from "sonner";
import {
  Camera,
  Video,
  Box as BoxIcon,
  Save,
  Loader2,
  Trash2,
  AlertTriangle,
  CheckCircle2,
  Ruler,
} from "lucide-react";
import { ImageMeasureCanvas } from "@/components/vision/ImageMeasureCanvas";
import {
  SCALE_REFERENCES,
  VIEW_LABEL,
  combineViews,
  describeMeasurement,
  extractVideoFrames,
  measureModel3d,
  measureView,
  mmPerPixelFromReference,
  model3dToResult,
  type DetectionResult,
  type MeasurementResult,
  type MeasurementView,
  type Point,
  type ScaleReferenceId,
  type ViewMeasurement,
} from "@/lib/vision/measurement";
import {
  loadCatalog,
  saveCatalog,
  resolveProductBox,
  type CatalogProduct,
} from "@/lib/productCatalogStorage";
import { fmtKg } from "@/lib/container/units";
import { useCatalog } from "@/lib/db/queries";

type Slot = {
  view: MeasurementView;
  fileName: string;
  src: string;
  detection: DetectionResult | null;
  reference: [Point, Point] | null;
  referenceId: ScaleReferenceId;
  customMm: number;
};

const VIEW_ORDER: MeasurementView[] = ["front", "side", "top"];

function refRealMm(slot: Slot): number {
  if (slot.referenceId === "custom") return slot.customMm;
  return SCALE_REFERENCES.find((r) => r.id === slot.referenceId)?.realMm ?? 0;
}

export default function ComputerVisionPage() {
  const [slots, setSlots] = useState<Slot[]>([]);
  const [result, setResult] = useState<MeasurementResult | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const catalogQuery = useCatalog();
  const catalog = (catalogQuery.data?.rows as CatalogProduct[] | undefined) ?? loadCatalog();
  const [targetId, setTargetId] = useState<string>("");
  const [weightKg, setWeightKg] = useState<string>("");
  const imageInput = useRef<HTMLInputElement>(null);
  const videoInput = useRef<HTMLInputElement>(null);
  const modelInput = useRef<HTMLInputElement>(null);

  const mmPerPixelFor = (slot: Slot): number => {
    if (!slot.reference) return 0;
    return mmPerPixelFromReference(slot.reference[0], slot.reference[1], refRealMm(slot));
  };

  const hydratedCatalog = catalog;
  const target = useMemo(() => hydratedCatalog.find((p) => p.id === targetId) ?? null, [hydratedCatalog, targetId]);
  const targetBox = useMemo(() => (target ? resolveProductBox(target) : null), [target]);

  /* ------------------------------ رفع الصور ------------------------------ */
  const addImages = (files: FileList | null) => {
    if (!files?.length) return;
    const additions: Slot[] = [];
    Array.from(files).forEach((file, idx) => {
      const view = VIEW_ORDER[Math.min(slots.length + idx, VIEW_ORDER.length - 1)];
      additions.push({
        view,
        fileName: file.name,
        src: URL.createObjectURL(file),
        detection: null,
        reference: null,
        referenceId: "a4_long",
        customMm: 0,
      });
    });
    setSlots((prev) => [...prev, ...additions]);
    setResult(null);
  };

  /* ------------------------------ رفع الفيديو ------------------------------ */
  const addVideo = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    setBusy("جاري استخراج إطارات الفيديو…");
    try {
      const frames = await extractVideoFrames(file, 3);
      setSlots((prev) => [
        ...prev,
        ...frames.map((f, i) => ({
          view: VIEW_ORDER[Math.min(i, VIEW_ORDER.length - 1)],
          fileName: `${file.name} — ثانية ${f.time.toFixed(1)}`,
          src: f.dataUrl,
          detection: null,
          reference: null,
          referenceId: "a4_long" as ScaleReferenceId,
          customMm: 0,
        })),
      ]);
      setResult(null);
      toast.success(`تم استخراج ${frames.length} إطار — حدّد مرجع القياس في كل إطار`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "تعذر قراءة الفيديو");
    } finally {
      setBusy(null);
    }
  };

  /* ------------------------------ موديل 3D ------------------------------ */
  const addModel = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    setBusy("جاري قراءة الموديل ثلاثي الأبعاد…");
    try {
      const m = await measureModel3d(file);
      const r = model3dToResult(m);
      setResult(r);
      toast.success(`أبعاد الموديل: ${describeMeasurement(r)}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "تعذر قراءة الموديل");
    } finally {
      setBusy(null);
    }
  };

  /* ------------------------------ الحساب ------------------------------ */
  const compute = () => {
    const views: ViewMeasurement[] = [];
    for (const slot of slots) {
      if (!slot.detection) continue;
      const mmpp = mmPerPixelFor(slot);
      if (!mmpp) {
        // بدون مرجع: نستخدم مقياساً افتراضياً يجعل أكبر ضلع 500 mm ونعلن أنها تقديرية
        const fallback = 500 / Math.max(slot.detection.box.width, slot.detection.box.height);
        views.push(
          measureView({
            view: slot.view,
            detection: slot.detection,
            mmPerPixel: fallback,
            hasReference: false,
            sourceName: slot.fileName,
          })
        );
        continue;
      }
      views.push(
        measureView({
          view: slot.view,
          detection: slot.detection,
          mmPerPixel: mmpp,
          hasReference: true,
          sourceName: slot.fileName,
        })
      );
    }

    if (!views.length) {
      toast.error("لم يتم اكتشاف المنتج في أي صورة — جرّب خلفية أوضح أو عدّل حساسية العزل");
      return;
    }

    const source = views.length >= 3 ? "scan_3d" : views.length >= 2 ? "ai_video" : "ai_image";
    const r = combineViews(views, source);
    if (!r) {
      toast.error("تعذر حساب الأبعاد من الصور المرفوعة");
      return;
    }
    setResult(r);
    toast.success(describeMeasurement(r));
  };

  /* ------------------------------ الحفظ في المنتج ------------------------------ */
  const applyToProduct = () => {
    if (!result) return;
    if (!target) {
      toast.error("اختر المنتج الذي سيتم تحديث أبعاده");
      return;
    }
    const w = Number(weightKg);
    const rows = hydratedCatalog.map((p) =>
      p.id === target.id
        ? {
            ...p,
            packLengthMm: result.lengthMm,
            packWidthMm: result.widthMm,
            packHeightMm: result.heightMm,
            packWeightKg: Number.isFinite(w) && w > 0 ? w : p.packWeightKg,
            measurementSource: result.source,
            measurementConfidence: result.confidence,
            measurementErrorMm: result.errorMm,
          }
        : p
    );
    saveCatalog(rows);
    toast.success(`تم تحديث أبعاد «${target.nameAr}» — ${describeMeasurement(result)}`);
  };

  const removeSlot = (i: number) => {
    setSlots((prev) => prev.filter((_, idx) => idx !== i));
    setResult(null);
  };

  const withReferenceCount = slots.filter((s) => mmPerPixelFor(s) > 0).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">Computer Vision — قياس أبعاد المنتجات</h1>
          <p className="text-sm text-muted-foreground">
            هذه الطبقة تفهم المنتج وتقدّر أبعاده فقط. قرار مكان المنتج والحاوية والاتجاه يتخذه محرك التحسين.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => imageInput.current?.click()} disabled={!!busy}>
            <Camera className="me-1.5 h-4 w-4" />
            صور
          </Button>
          <Button variant="outline" onClick={() => videoInput.current?.click()} disabled={!!busy}>
            <Video className="me-1.5 h-4 w-4" />
            فيديو
          </Button>
          <Button variant="outline" onClick={() => modelInput.current?.click()} disabled={!!busy}>
            <BoxIcon className="me-1.5 h-4 w-4" />
            موديل 3D
          </Button>
        </div>
      </div>

      <input
        ref={imageInput}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          addImages(e.target.files);
          e.target.value = "";
        }}
      />
      <input
        ref={videoInput}
        type="file"
        accept="video/*"
        className="hidden"
        onChange={(e) => {
          void addVideo(e.target.files);
          e.target.value = "";
        }}
      />
      <input
        ref={modelInput}
        type="file"
        accept=".glb,.gltf,.obj,.stl,.ply"
        className="hidden"
        onChange={(e) => {
          void addModel(e.target.files);
          e.target.value = "";
        }}
      />

      {busy && (
        <Alert>
          <Loader2 className="h-4 w-4 animate-spin" />
          <AlertDescription>{busy}</AlertDescription>
        </Alert>
      )}

      {slots.length === 0 && !result && (
        <Card>
          <CardContent className="space-y-3 p-6 text-sm text-muted-foreground">
            <p className="font-semibold text-foreground">إزاي تقيس صح؟</p>
            <ol className="list-inside list-decimal space-y-1.5">
              <li>حطّ ورقة A4 أو مسطرة جانب المنتج في نفس مستوى الوجه المصوَّر.</li>
              <li>صوّر المنتج على خلفية بلون مختلف عنه — كل ما التباين زاد، العزل بقى أدق.</li>
              <li>ارفع 3 صور: أمامية وجانبية وعلوية، للحصول على الأبعاد الثلاثة بثقة عالية.</li>
              <li>ارسم خط المرجع بنقرتين على طرفي الورقة/المسطرة في كل صورة.</li>
              <li>لو رفعت موديل GLB/GLTF/OBJ/STL/PLY، الأبعاد تُستخرج مباشرة بدقة شبه كاملة.</li>
            </ol>
            <p className="flex items-center gap-1.5 text-amber-600">
              <AlertTriangle className="h-4 w-4" />
              صورة واحدة بدون مرجع قياس = أبعاد تقديرية فقط، وسيظهر هامش الخطأ بوضوح.
            </p>
          </CardContent>
        </Card>
      )}

      {slots.length > 0 && (
        <Tabs defaultValue="0" className="space-y-3" dir="rtl">
          <div className="flex flex-wrap items-center gap-2">
            <TabsList className="flex-wrap">
              {slots.map((s, i) => (
                <TabsTrigger key={i} value={String(i)} className="text-xs">
                  {VIEW_LABEL[s.view].split(" ")[0]} {i + 1}
                  {mmPerPixelFor(s) > 0 ? " ✓" : ""}
                </TabsTrigger>
              ))}
            </TabsList>
            <Badge variant={withReferenceCount ? "default" : "destructive"} className="text-[11px]">
              {withReferenceCount} من {slots.length} بمرجع قياس
            </Badge>
            <Button size="sm" className="ms-auto" onClick={compute}>
              <Ruler className="me-1.5 h-4 w-4" />
              احسب الأبعاد
            </Button>
          </div>

          {slots.map((slot, i) => (
            <TabsContent key={i} value={String(i)}>
              <Card>
                <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
                  <CardTitle className="text-sm">{slot.fileName}</CardTitle>
                  <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => removeSlot(i)}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </CardHeader>
                <CardContent className="grid gap-4 lg:grid-cols-[1fr_240px]">
                  <ImageMeasureCanvas
                    src={slot.src}
                    mmPerPixel={mmPerPixelFor(slot)}
                    onDetection={(d) =>
                      setSlots((prev) => prev.map((s, idx) => (idx === i ? { ...s, detection: d } : s)))
                    }
                    onReferenceChange={(pts) =>
                      setSlots((prev) => prev.map((s, idx) => (idx === i ? { ...s, reference: pts } : s)))
                    }
                  />
                  <div className="space-y-3">
                    <div className="space-y-1.5">
                      <Label className="text-xs">نوع المنظر</Label>
                      <Select
                        value={slot.view}
                        onValueChange={(v) =>
                          setSlots((prev) =>
                            prev.map((s, idx) => (idx === i ? { ...s, view: v as MeasurementView } : s))
                          )
                        }
                      >
                        <SelectTrigger className="h-9">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {VIEW_ORDER.map((v) => (
                            <SelectItem key={v} value={v}>
                              {VIEW_LABEL[v]}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1.5">
                      <Label className="text-xs">مرجع القياس</Label>
                      <Select
                        value={slot.referenceId}
                        onValueChange={(v) =>
                          setSlots((prev) =>
                            prev.map((s, idx) =>
                              idx === i ? { ...s, referenceId: v as ScaleReferenceId } : s
                            )
                          )
                        }
                      >
                        <SelectTrigger className="h-9">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {SCALE_REFERENCES.map((r) => (
                            <SelectItem key={r.id} value={r.id}>
                              {r.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    {slot.referenceId === "custom" && (
                      <div className="space-y-1.5">
                        <Label className="text-xs">طول المرجع الحقيقي (mm)</Label>
                        <Input
                          type="number"
                          className="h-9"
                          value={slot.customMm || ""}
                          onChange={(e) =>
                            setSlots((prev) =>
                              prev.map((s, idx) =>
                                idx === i ? { ...s, customMm: Number(e.target.value) } : s
                              )
                            )
                          }
                        />
                      </div>
                    )}

                    <Separator />
                    {slot.detection ? (
                      <div className="space-y-1 text-xs">
                        <div className="flex justify-between">
                          <span className="text-muted-foreground">Bounding Box</span>
                          <span className="font-mono">
                            {Math.round(slot.detection.box.width)} × {Math.round(slot.detection.box.height)} px
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-muted-foreground">مقياس التحويل</span>
                          <span className="font-mono">
                            {mmPerPixelFor(slot) ? `${mmPerPixelFor(slot).toFixed(3)} mm/px` : "—"}
                          </span>
                        </div>
                        {mmPerPixelFor(slot) > 0 && (
                          <div className="flex justify-between font-semibold">
                            <span>الأبعاد المقيسة</span>
                            <span className="font-mono">
                              {Math.round(slot.detection.box.width * mmPerPixelFor(slot))} ×{" "}
                              {Math.round(slot.detection.box.height * mmPerPixelFor(slot))} mm
                            </span>
                          </div>
                        )}
                      </div>
                    ) : (
                      <p className="text-xs text-amber-600">
                        لم يتم اكتشاف المنتج — عدّل حساسية العزل أو استخدم خلفية أوضح.
                      </p>
                    )}
                  </div>
                </CardContent>
              </Card>
            </TabsContent>
          ))}
        </Tabs>
      )}

      {result && (
        <Card className="border-primary/40">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              {result.estimated ? (
                <AlertTriangle className="h-4 w-4 text-amber-500" />
              ) : (
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              )}
              نتيجة القياس
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
              {[
                { label: "الطول", value: `${result.lengthMm} mm` },
                { label: "العرض", value: `${result.widthMm} mm` },
                { label: "الارتفاع", value: `${result.heightMm} mm` },
                { label: "الثقة", value: `${result.confidence}%` },
                { label: "هامش الخطأ", value: `± ${result.errorMm} mm` },
              ].map((s) => (
                <div key={s.label} className="rounded-lg border bg-muted/40 p-3">
                  <div className="text-[11px] text-muted-foreground">{s.label}</div>
                  <div className="text-lg font-bold">{s.value}</div>
                </div>
              ))}
            </div>

            {result.estimated && (
              <Alert variant="destructive">
                <AlertTriangle className="h-4 w-4" />
                <AlertDescription>
                  الأبعاد تقديرية — لا يوجد مرجع قياس. النتيجة{" "}
                  {result.lengthMm} ± {result.errorMm} mm. حدّد مرجعاً (A4 / مسطرة / ماركر) للحصول على قياس
                  موثوق.
                </AlertDescription>
              </Alert>
            )}

            <ul className="space-y-1 text-xs text-muted-foreground">
              {result.notes.map((n, i) => (
                <li key={i}>• {n}</li>
              ))}
            </ul>

            <Separator />
            <div className="grid gap-3 md:grid-cols-[1fr_180px_auto] md:items-end">
              <div className="space-y-1.5">
                <Label className="text-xs">حفظ الأبعاد في منتج</Label>
                <Select value={targetId} onValueChange={setTargetId}>
                  <SelectTrigger className="h-9">
                    <SelectValue placeholder="اختر المنتج" />
                  </SelectTrigger>
                  <SelectContent>
                    {hydratedCatalog.slice(0, 400).map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.nameAr} — {p.sku ?? p.id}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">وزن الكرتونة (كجم) — اختياري</Label>
                <Input
                  type="number"
                  step="0.1"
                  className="h-9"
                  value={weightKg}
                  onChange={(e) => setWeightKg(e.target.value)}
                  placeholder={targetBox ? String(targetBox.weightKg) : "0"}
                />
              </div>
              <Button onClick={applyToProduct} disabled={!targetId}>
                <Save className="me-1.5 h-4 w-4" />
                حفظ في المنتج
              </Button>
            </div>

            {targetBox && (
              <p className="text-xs text-muted-foreground">
                الأبعاد الحالية للمنتج: {targetBox.lengthMm} × {targetBox.widthMm} × {targetBox.heightMm} mm ·
                الوزن {fmtKg(targetBox.weightKg)} · المصدر{" "}
                {target?.measurementSource ?? "غير محدد"}
              </p>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
