import { useMemo } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Container, Info } from "lucide-react";
import { Link } from "react-router-dom";
import {
  MEASUREMENT_SOURCE_LABEL,
  ORIENTATION_CODES,
  resolveProductBox,
  type CatalogProduct,
  type ProductMeasurementSource,
} from "@/lib/productCatalogStorage";
import { fmtCbm, fmtMeters } from "@/lib/container/units";

const ORIENTATION_LABEL: Record<string, string> = {
  LWH: "طول × عرض × ارتفاع (الأصلي)",
  LHW: "طول × ارتفاع × عرض",
  WLH: "عرض × طول × ارتفاع",
  WHL: "عرض × ارتفاع × طول",
  HLW: "ارتفاع × طول × عرض",
  HWL: "ارتفاع × عرض × طول",
};

/** قسم بيانات الشحن والتحميل داخل نموذج المنتج — يغذّي محرك تحميل الحاويات */
export function ProductShippingFields({
  product,
  onChange,
}: {
  product: CatalogProduct;
  onChange: (next: CatalogProduct) => void;
}) {
  const box = useMemo(() => resolveProductBox(product), [product]);
  const set = (patch: Partial<CatalogProduct>) => onChange({ ...product, ...patch });
  const numOrUndef = (v: string) => (v === "" ? undefined : Math.max(0, Number(v)));

  const orientations = product.allowedOrientations ?? [];
  const toggleOrientation = (code: string) => {
    const next = orientations.includes(code)
      ? orientations.filter((c) => c !== code)
      : [...orientations, code];
    set({ allowedOrientations: next.length ? next : undefined });
  };

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex flex-wrap items-center gap-2 text-lg">
          <Container className="h-5 w-5" />
          بيانات الشحن والتحميل
          <Badge variant={box.estimated ? "destructive" : "secondary"} className="text-[11px]">
            {box.estimated ? "أبعاد تقديرية" : "أبعاد مضبوطة"}
          </Badge>
          <Button asChild size="sm" variant="ghost" className="ms-auto h-7 px-2 text-[11px]">
            <Link to="/containers/vision">قياس بالصورة أو الفيديو</Link>
          </Button>
        </CardTitle>
        <p className="text-sm font-normal text-muted-foreground">
          الأبعاد بالمليمتر لعبوة الشحن (الكرتونة) وليس القطعة. محرك تحميل الحاويات يستخدم هذه القيم
          مباشرة — لو تُركت فارغة، تُستنتج من الأبعاد القديمة أو CBM وتُعلَّم كتقديرية.
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field
            label="طول العبوة (mm)"
            value={product.packLengthMm}
            onChange={(v) => set({ packLengthMm: v })}
          />
          <Field
            label="عرض العبوة (mm)"
            value={product.packWidthMm}
            onChange={(v) => set({ packWidthMm: v })}
          />
          <Field
            label="ارتفاع العبوة (mm)"
            value={product.packHeightMm}
            onChange={(v) => set({ packHeightMm: v })}
          />
          <Field
            label="وزن العبوة (كجم)"
            value={product.packWeightKg}
            step="0.1"
            onChange={(v) => set({ packWeightKg: v })}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/40 p-2 text-xs">
          <Info className="h-3.5 w-3.5 text-muted-foreground" />
          <span>
            المستخدم في المحرك: {fmtMeters(box.lengthMm)} × {fmtMeters(box.widthMm)} ×{" "}
            {fmtMeters(box.heightMm)} · {fmtCbm((box.lengthMm / 1000) * (box.widthMm / 1000) * (box.heightMm / 1000))} ·{" "}
            {box.weightKg} كجم
          </span>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field
            label="عدد القطع في العبوة"
            value={product.piecesPerCarton}
            onChange={(v) => set({ piecesPerCarton: v })}
          />
          <Field
            label="أقصى ارتفاع تكديس (mm)"
            value={product.maxStackHeightMm}
            onChange={(v) => set({ maxStackHeightMm: v })}
            disabled={product.stackable === false}
          />
          <Field
            label="أقصى وزن فوق العبوة (كجم)"
            value={product.maxWeightAboveKg}
            step="0.5"
            onChange={(v) => set({ maxWeightAboveKg: v })}
            disabled={product.stackable === false}
          />
          <div className="space-y-1.5">
            <Label className="text-xs">مصدر القياس</Label>
            <Select
              value={product.measurementSource ?? "manual"}
              onValueChange={(v) => set({ measurementSource: v as ProductMeasurementSource })}
            >
              <SelectTrigger className="h-9">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(MEASUREMENT_SOURCE_LABEL) as ProductMeasurementSource[]).map((s) => (
                  <SelectItem key={s} value={s}>
                    {MEASUREMENT_SOURCE_LABEL[s]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <Separator />

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Toggle
            label="قابل للتكديس"
            hint="يسمح بوضع منتجات فوقه"
            checked={product.stackable !== false}
            onChange={(v) => set({ stackable: v })}
          />
          <Toggle
            label="قابل للكسر"
            hint="يُوضع في مناطق آمنة ولا يتحمّل وزناً فوقه"
            checked={!!product.fragile}
            onChange={(v) => set({ fragile: v })}
          />
          <Toggle
            label="يبقى قائماً"
            hint="يمنع أي دوران يغيّر الاتجاه الرأسي"
            checked={!!product.keepUpright}
            onChange={(v) => set({ keepUpright: v })}
          />
          <Toggle
            label="مسموح بالدوران"
            hint="يسمح للمحرك باختبار كل الاتجاهات"
            checked={product.rotationAllowed !== false}
            onChange={(v) => set({ rotationAllowed: v })}
          />
        </div>

        {product.rotationAllowed !== false && (
          <div className="space-y-1.5">
            <Label className="text-xs">
              اتجاهات مسموح بها صريحة (اختياري — الافتراضي كل الاتجاهات المتوافقة)
            </Label>
            <div className="flex flex-wrap gap-1.5">
              {ORIENTATION_CODES.map((code) => (
                <Button
                  key={code}
                  type="button"
                  size="sm"
                  variant={orientations.includes(code) ? "default" : "outline"}
                  className="h-7 text-[11px]"
                  onClick={() => toggleOrientation(code)}
                  title={ORIENTATION_LABEL[code]}
                >
                  {code}
                </Button>
              ))}
            </div>
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <Field
            label="ثقة القياس (%)"
            value={product.measurementConfidence}
            onChange={(v) => set({ measurementConfidence: v })}
          />
          <Field
            label="هامش الخطأ (mm)"
            value={product.measurementErrorMm}
            onChange={(v) => set({ measurementErrorMm: v })}
          />
        </div>
      </CardContent>
    </Card>
  );

  function Field({
    label,
    value,
    onChange: onFieldChange,
    step,
    disabled,
  }: {
    label: string;
    value?: number;
    onChange: (v: number | undefined) => void;
    step?: string;
    disabled?: boolean;
  }) {
    return (
      <div className="space-y-1.5">
        <Label className="text-xs">{label}</Label>
        <Input
          type="number"
          min={0}
          step={step ?? "1"}
          className="h-9"
          disabled={disabled}
          value={value ?? ""}
          onChange={(e) => onFieldChange(numOrUndef(e.target.value))}
        />
      </div>
    );
  }
}

function Toggle({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div className="flex items-start justify-between gap-2 rounded-lg border p-2.5">
      <div className="min-w-0">
        <div className="text-sm font-medium">{label}</div>
        <div className="text-[11px] text-muted-foreground">{hint}</div>
      </div>
      <Switch checked={checked} onCheckedChange={onChange} />
    </div>
  );
}
