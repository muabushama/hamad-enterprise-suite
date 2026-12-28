import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Plus, Trash2, Star } from "lucide-react";
import { useState } from "react";
import {
  ensureSingleDefaultNamedPrices,
  newNamedPriceId,
  setDefaultNamedPrice,
  type NamedPrice,
} from "@/lib/productCatalogStorage";

/** يسمح بأرقام عشرية أثناء الكتابة (نقطة واحدة فقط) */
function cleanAmountText(raw: string): string {
  const only = raw.replace(/[^\d.]/g, "");
  const [head, ...rest] = only.split(".");
  return rest.length ? `${head}.${rest.join("")}` : head;
}

type Props = {
  title: string;
  enabled: boolean;
  onEnabledChange: (v: boolean) => void;
  prices: NamedPrice[];
  onChange: (next: NamedPrice[]) => void;
  /** حقل المبلغ الواحد عند تعطيل التعدد */
  singleLabel?: string;
  singleValue?: number | "";
  onSingleChange?: (v: number | undefined) => void;
  compact?: boolean;
  /** نص تفعيل التعدد */
  enabledLabel?: string;
  /** إخفاء تشيك بوكس التفعيل (لما المالتي مفروض من نوع المنتج) */
  hideEnabledToggle?: boolean;
  /** لون/وصف ثابت من كارت اللون فوق */
  presetColor?: string;
  presetDescription?: string;
};

export function NamedPricesEditor({
  title,
  enabled,
  onEnabledChange,
  prices,
  onChange,
  singleLabel,
  singleValue,
  onSingleChange,
  compact,
  enabledLabel = "سعر شراء و بيع أو مالتي",
  hideEnabledToggle,
  presetColor,
  presetDescription,
}: Props) {
  const rows = ensureSingleDefaultNamedPrices(prices);
  const [amountDrafts, setAmountDrafts] = useState<Record<string, string>>({});

  const withPresets = (row: NamedPrice): NamedPrice => ({
    ...row,
    color: presetColor !== undefined ? presetColor || undefined : row.color,
    description: presetDescription !== undefined ? presetDescription || undefined : row.description,
  });

  const updateRow = (id: string, patch: Partial<NamedPrice>) => {
    onChange(
      ensureSingleDefaultNamedPrices(
        rows.map((r) => withPresets(r.id === id ? { ...r, ...patch } : r))
      )
    );
  };

  return (
    <div className={`rounded-lg border p-3 space-y-2 ${compact ? "bg-background" : "bg-card"}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Label className="text-sm font-semibold">{title}</Label>
        {hideEnabledToggle ? null : (
          <label className="flex items-center gap-2 text-xs cursor-pointer">
            <Checkbox checked={enabled} onCheckedChange={(v) => onEnabledChange(!!v)} />
            {enabledLabel}
          </label>
        )}
      </div>

      {!enabled ? (
        singleLabel != null && onSingleChange ? (
          <div>
            <Label className="text-xs">{singleLabel}</Label>
            <Input
              type="number"
              min={0}
              value={singleValue ?? ""}
              onChange={(e) =>
                onSingleChange(e.target.value ? Number(e.target.value) : undefined)
              }
            />
          </div>
        ) : null
      ) : (
        <div className="space-y-2">
          {rows.map((r) => (
            <div key={r.id} className="rounded-md border bg-muted/20 p-2 space-y-1.5">
              <div className="grid grid-cols-12 gap-1.5 items-end">
                <div className="col-span-4 sm:col-span-3">
                  <Label className="text-[10px] text-muted-foreground">النوع / التسمية</Label>
                  <Input
                    className="h-9"
                    value={r.label}
                    placeholder="جملة / نص جملة…"
                    onChange={(e) => updateRow(r.id, { label: e.target.value })}
                  />
                </div>
                <div className="col-span-4 sm:col-span-2">
                  <Label className="text-[10px] text-muted-foreground">فئة / نوع إضافي</Label>
                  <Input
                    className="h-9"
                    value={r.priceType || ""}
                    placeholder="اختياري"
                    onChange={(e) => updateRow(r.id, { priceType: e.target.value })}
                  />
                </div>
                <div className="col-span-4 sm:col-span-2">
                  <Label className="text-[10px] text-muted-foreground">اللون</Label>
                  <Input
                    className={`h-9 ${presetColor !== undefined ? "bg-muted" : ""}`}
                    value={presetColor !== undefined ? presetColor : (r.color || "")}
                    readOnly={presetColor !== undefined}
                    onChange={(e) => updateRow(r.id, { color: e.target.value })}
                  />
                </div>
                <div className="col-span-6 sm:col-span-3">
                  <Label className="text-[10px] text-muted-foreground">المبلغ</Label>
                  <Input
                    className="h-9"
                    type="text"
                    inputMode="decimal"
                    value={amountDrafts[r.id] ?? (r.amount ? String(r.amount) : "")}
                    onChange={(e) => {
                      const text = cleanAmountText(e.target.value);
                      setAmountDrafts((d) => ({ ...d, [r.id]: text }));
                      updateRow(r.id, { amount: Math.max(0, Number(text) || 0) });
                    }}
                    onBlur={() =>
                      setAmountDrafts((d) => {
                        const next = { ...d };
                        delete next[r.id];
                        return next;
                      })
                    }
                  />
                </div>
                <div className="col-span-4 sm:col-span-1">
                  <Button
                    type="button"
                    variant={r.isDefault ? "default" : "outline"}
                    size="sm"
                    className="h-9 w-full gap-1 text-[10px] px-1"
                    title="جعله الافتراضي"
                    onClick={() => onChange(setDefaultNamedPrice(rows, r.id))}
                  >
                    <Star className={`h-3 w-3 ${r.isDefault ? "fill-current" : ""}`} />
                  </Button>
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-9 w-9 text-destructive"
                    onClick={() =>
                      onChange(ensureSingleDefaultNamedPrices(rows.filter((x) => x.id !== r.id)))
                    }
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
              <div>
                <Label className="text-[10px] text-muted-foreground">الوصف</Label>
                <Input
                  className={`h-9 ${presetDescription !== undefined ? "bg-muted" : ""}`}
                  value={presetDescription !== undefined ? presetDescription : (r.description || "")}
                  readOnly={presetDescription !== undefined}
                  onChange={(e) => updateRow(r.id, { description: e.target.value })}
                />
              </div>
            </div>
          ))}
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="gap-1"
            onClick={() =>
              onChange(
                ensureSingleDefaultNamedPrices([
                  ...rows,
                  withPresets({
                    id: newNamedPriceId(),
                    label: "",
                    amount: 0,
                    isDefault: rows.length === 0,
                  }),
                ])
              )
            }
          >
            <Plus className="h-3.5 w-3.5" />
            إضافة سعر
          </Button>
          {rows.length === 0 && (
            <p className="text-[11px] text-muted-foreground">أضف سعرين أو أكثر وعيّن الافتراضي بنجمة.</p>
          )}
        </div>
      )}
    </div>
  );
}
