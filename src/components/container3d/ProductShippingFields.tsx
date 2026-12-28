import { useMemo, useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Link } from "react-router-dom";
import { FormCard } from "@/components/FormCard";
import {
  MEASUREMENT_SOURCE_LABEL,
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
    <div>
      <Label>{label}</Label>
      <Input
        type="text"
        inputMode="decimal"
        dir="ltr"
        autoComplete="off"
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

  return (
    <FormCard title="بيانات الشحن والتحميل" defaultOpen>
      <div className="product-form-fields">
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Label>أبعاد العبوة</Label>
          <span className="text-[11px] text-muted-foreground">
            {box.estimated ? "أبعاد تقديرية" : "أبعاد مضبوطة"}
            {" · "}
            <Link to="/containers/vision" className="text-primary underline">
              قياس بالصورة أو الفيديو
            </Link>
          </span>
        </div>
        <div className="grid sm:grid-cols-2 gap-3">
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
        <p className="text-[11px] text-muted-foreground">
          المستخدم في المحرك: {fmtDimsCm(box.lengthMm, box.widthMm, box.heightMm)} · {fmtCbm(boxCbm(box))} ·{" "}
          {box.weightKg} كجم
        </p>
      </div>

      <div className="space-y-3">
        <Label>العبوة والتكديس</Label>
        <div className="grid sm:grid-cols-2 gap-3">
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
          <div>
            <Label>مصدر القياس</Label>
            <Select
              value={product.measurementSource ?? "manual"}
              onValueChange={(v) => set({ measurementSource: v as ProductMeasurementSource })}
            >
              <SelectTrigger>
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
      </div>

      <div className="space-y-2">
        <Label>خصائص التحميل</Label>
        <div className="grid sm:grid-cols-2 gap-2">
          <Flag
            label="قابل للتكديس"
            hint="يسمح بوضع منتجات فوقه"
            checked={product.stackable !== false}
            onChange={(v) => set({ stackable: v })}
          />
          <Flag
            label="قابل للكسر"
            hint="يُوضع في مناطق آمنة ولا يتحمّل وزناً فوقه"
            checked={!!product.fragile}
            onChange={(v) => set({ fragile: v })}
          />
          <Flag
            label="يبقى قائماً"
            hint="يمنع أي دوران يغيّر الاتجاه الرأسي"
            checked={!!product.keepUpright}
            onChange={(v) => set({ keepUpright: v })}
          />
          <Flag
            label="مسموح بالدوران"
            hint="يسمح للمحرك باختبار كل الاتجاهات"
            checked={product.rotationAllowed !== false}
            onChange={(v) => set({ rotationAllowed: v })}
          />
        </div>
      </div>

      </div>
    </FormCard>
  );
}

function Flag({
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
    <label className="flex items-start gap-2 rounded-md border p-2 cursor-pointer text-sm">
      <Checkbox className="mt-0.5" checked={checked} onCheckedChange={(v) => onChange(v === true)} />
      <span>
        <strong>{label}</strong>
        <span className="block text-xs text-muted-foreground">{hint}</span>
      </span>
    </label>
  );
}
