import { useMemo, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Info } from "lucide-react";
import { Link } from "react-router-dom";
import {
  MEASUREMENT_SOURCE_LABEL,
  ORIENTATION_CODES,
  boxCbm,
  resolveProductBox,
  type CatalogProduct,
  type ProductMeasurementSource,
} from "@/lib/productCatalogStorage";
import {
  formatCmInput,
  fmtCbm,
  fmtDimsCm,
  parseCmInputToMm,
  parsePlainNumber,
} from "@/lib/container/units";

const ORIENTATION_LABEL: Record<string, string> = {
  LWH: "طول × عرض × ارتفاع (الأصلي)",
  LHW: "طول × ارتفاع × عرض",
  WLH: "عرض × طول × ارتفاع",
  WHL: "عرض × ارتفاع × طول",
  HLW: "ارتفاع × طول × عرض",
  HWL: "ارتفاع × عرض × طول",
};

/**
 * خانة رقمية كنص LTR — type=number في صفحات RTL يبلع التركيز بعد أول رقم.
 * المسودة تفضل ظاهرة طول ما الخانة فوكس حتى لو الأب أعاد الرسم.
 */
function DraftField({
  label,
  disabled,
  display,
  onText,
}: {
  label: string;
  disabled?: boolean;
  display: string;
  onText: (raw: string) => void;
}) {
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState(display);

  return (
    <div className="space-y-1.5">
      <Label className="text-xs">{label}</Label>
      <Input
        type="text"
        inputMode="decimal"
        dir="ltr"
        autoComplete="off"
        className="h-9"
        disabled={disabled}
        value={focused ? draft : display}
        onFocus={() => {
          setDraft(display);
          setFocused(true);
        }}
        onBlur={() => setFocused(false)}
        onChange={(e) => {
          const raw = e.target.value;
          setDraft(raw);
          onText(raw);
        }}
      />
    </div>
  );
}

function CmField({
  label,
  mm,
  onMmChange,
  disabled,
}: {
  label: string;
  mm?: number;
  onMmChange: (v: number | undefined) => void;
  disabled?: boolean;
}) {
  return (
    <DraftField
      label={label}
      disabled={disabled}
      display={formatCmInput(mm)}
      onText={(raw) => onMmChange(parseCmInputToMm(raw))}
    />
  );
}

function QtyField({
  label,
  value,
  onChange,
  disabled,
  integer,
}: {
  label: string;
  value?: number;
  onChange: (v: number | undefined) => void;
  disabled?: boolean;
  integer?: boolean;
}) {
  const display =
    value == null || !Number.isFinite(value)
      ? ""
      : integer
        ? String(Math.round(value))
        : String(value);
  return (
    <DraftField
      label={label}
      disabled={disabled}
      display={display}
      onText={(raw) => {
        const n = parsePlainNumber(raw);
        if (n == null) {
          onChange(undefined);
          return;
        }
        onChange(integer ? Math.round(n) : n);
      }}
    />
  );
}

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

  const orientations = product.allowedOrientations ?? [];
  const toggleOrientation = (code: string) => {
    const next = orientations.includes(code)
      ? orientations.filter((c) => c !== code)
      : [...orientations, code];
    set({ allowedOrientations: next.length ? next : undefined });
  };

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-lg font-extrabold text-zinc-950 dark:text-white">بيانات الشحن والتحميل</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={box.estimated ? "destructive" : "secondary"} className="text-[11px] font-bold">
            {box.estimated ? "أبعاد تقديرية" : "أبعاد مضبوطة"}
          </Badge>
          <Button asChild size="sm" variant="ghost" className="h-7 px-2 text-[11px] font-bold">
            <Link to="/containers/vision">قياس بالصورة أو الفيديو</Link>
          </Button>
        </div>
        <p className="text-sm font-bold text-zinc-900 dark:text-white">
          الأبعاد بالسنتيمتر لعبوة الشحن (الكرتونة) وليس القطعة. المحرك يحوّلها إلى مليمتر (1 سم = 10 مم)
          — لو تُركت فارغة، تُستنتج من الأبعاد القديمة أو CBM وتُعلَّم كتقديرية.
        </p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <CmField
            label="طول العبوة (سم)"
            mm={product.packLengthMm}
            onMmChange={(v) => set({ packLengthMm: v })}
          />
          <CmField
            label="عرض العبوة (سم)"
            mm={product.packWidthMm}
            onMmChange={(v) => set({ packWidthMm: v })}
          />
          <CmField
            label="ارتفاع العبوة (سم)"
            mm={product.packHeightMm}
            onMmChange={(v) => set({ packHeightMm: v })}
          />
          <QtyField
            label="وزن العبوة (كجم)"
            value={product.packWeightKg}
            onChange={(v) => set({ packWeightKg: v })}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/40 p-2 text-xs">
          <Info className="h-3.5 w-3.5 text-muted-foreground" />
          <span>
            المستخدم في المحرك: {fmtDimsCm(box.lengthMm, box.widthMm, box.heightMm)} · {fmtCbm(boxCbm(box))} ·{" "}
            {box.weightKg} كجم
          </span>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <QtyField
            label="عدد القطع في العبوة"
            value={product.piecesPerCarton}
            integer
            onChange={(v) => set({ piecesPerCarton: v })}
          />
          <CmField
            label="أقصى ارتفاع تكديس (سم)"
            mm={product.maxStackHeightMm}
            onMmChange={(v) => set({ maxStackHeightMm: v })}
            disabled={product.stackable === false}
          />
          <QtyField
            label="أقصى وزن فوق العبوة (كجم)"
            value={product.maxWeightAboveKg}
            disabled={product.stackable === false}
            onChange={(v) => set({ maxWeightAboveKg: v })}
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
          <QtyField
            label="ثقة القياس (%)"
            value={product.measurementConfidence}
            integer
            onChange={(v) => set({ measurementConfidence: v })}
          />
          <CmField
            label="هامش الخطأ (سم)"
            mm={product.measurementErrorMm}
            onMmChange={(v) => set({ measurementErrorMm: v })}
          />
        </div>
      </CardContent>
    </Card>
  );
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
