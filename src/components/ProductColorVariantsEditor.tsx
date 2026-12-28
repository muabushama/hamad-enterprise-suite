import { Plus, Trash2 } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { NamedPricesEditor } from "@/components/NamedPricesEditor";
import {
  emptyProductColor,
  seedNamedPricesIfEmpty,
  type ProductColorVariant,
} from "@/lib/productCatalogStorage";
import { toast } from "sonner";

type Group = { id: string; name: string };

type Props = {
  enabled: boolean;
  colors: ProductColorVariant[];
  groups: Group[];
  multiPrices?: boolean;
  onEnabledChange: (enabled: boolean) => void;
  onMultiPricesChange?: (enabled: boolean) => void;
  onChange: (colors: ProductColorVariant[]) => void;
  children?: ReactNode;
};

function colorSeed(multi: boolean): Partial<ProductColorVariant> | undefined {
  if (!multi) return undefined;
  return {
    multiSalePrices: true,
    multiPurchasePrices: true,
    salePrices: seedNamedPricesIfEmpty([], 0),
    purchasePrices: seedNamedPricesIfEmpty([], 0),
  };
}

export function ProductColorVariantsEditor({
  enabled,
  colors,
  groups,
  multiPrices,
  onEnabledChange,
  onMultiPricesChange,
  onChange,
  children,
}: Props) {
  const patch = (id: string, next: Partial<ProductColorVariant>) => {
    onChange(colors.map((row) => (row.id === id ? { ...row, ...next } : row)));
  };

  return (
    <div className="rounded-lg border p-3 space-y-3">
      <label className="flex items-center gap-2 text-sm font-semibold cursor-pointer">
        <Checkbox
          checked={enabled}
          onCheckedChange={(v) => {
            const on = !!v;
            onEnabledChange(on);
            if (on && colors.length === 0) onChange([emptyProductColor(colorSeed(!!multiPrices))]);
          }}
        />
        المنتج له أكثر من لون
      </label>
      {onMultiPricesChange ? (
        <label className="flex items-center gap-2 text-sm font-semibold cursor-pointer">
          <Checkbox
            checked={!!multiPrices}
            onCheckedChange={(v) => onMultiPricesChange(!!v)}
          />
          سعر شراء و بيع أو مالتي
        </label>
      ) : null}
      {enabled ? (
        <div className="space-y-3">
          {colors.map((color, index) => (
            <div key={color.id} className="rounded-md border bg-muted/20 p-3 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-semibold">لون {index + 1}{color.name ? ` — ${color.name}` : ""}</p>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 text-destructive"
                  title="حذف اللون"
                  onClick={() => onChange(colors.filter((row) => row.id !== color.id))}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
              <div className="grid sm:grid-cols-2 gap-2">
                <div>
                  <Label className="text-xs">اسم اللون <span className="text-destructive">*</span></Label>
                  <Input
                    value={color.name}
                    onChange={(e) => {
                      const name = e.target.value;
                      patch(color.id, {
                        name,
                        salePrices: (color.salePrices || []).map((r) => ({ ...r, color: name || undefined })),
                        purchasePrices: (color.purchasePrices || []).map((r) => ({ ...r, color: name || undefined })),
                      });
                    }}
                  />
                </div>
                <div>
                  <Label className="text-xs">كود اللون</Label>
                  <Input dir="ltr" value={color.sku ?? ""} onChange={(e) => patch(color.id, { sku: e.target.value || undefined })} />
                </div>
                <div>
                  <Label className="text-xs">باركود</Label>
                  <Input
                    dir="ltr"
                    value={color.barcode ?? ""}
                    onChange={(e) => patch(color.id, { barcode: e.target.value.replace(/\D/g, "") || undefined })}
                  />
                </div>
                <div>
                  <Label className="text-xs">الوزن</Label>
                  <Input value={color.weight ?? ""} onChange={(e) => patch(color.id, { weight: e.target.value || undefined })} />
                </div>
                <div>
                  <Label className="text-xs">كمية افتتاحية</Label>
                  <Input
                    type="number"
                    min={0}
                    value={color.openingQty ?? ""}
                    onChange={(e) => patch(color.id, { openingQty: e.target.value ? Number(e.target.value) : undefined })}
                  />
                </div>
              </div>
              <div>
                <Label className="text-xs">الوصف</Label>
                <Textarea
                  rows={2}
                  value={color.description ?? ""}
                  onChange={(e) => {
                    const description = e.target.value || undefined;
                    patch(color.id, {
                      description,
                      salePrices: (color.salePrices || []).map((r) => ({ ...r, description })),
                      purchasePrices: (color.purchasePrices || []).map((r) => ({ ...r, description })),
                    });
                  }}
                />
              </div>
              <div>
                <Label className="text-xs">صورة اللون</Label>
                <Input
                  type="file"
                  accept="image/*"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    try {
                      const { persistProductImage } = await import("@/lib/productImageUpload");
                      const url = await persistProductImage(file);
                      patch(color.id, { imageUrl: url });
                      toast.success("تم رفع صورة اللون");
                    } catch (err) {
                      toast.error((err as Error).message);
                    }
                    e.target.value = "";
                  }}
                />
                <Input
                  className="mt-2"
                  dir="ltr"
                  value={color.imageUrl?.startsWith("data:") ? "" : (color.imageUrl ?? "")}
                  onChange={(e) => patch(color.id, { imageUrl: e.target.value || undefined })}
                  placeholder="أو الصق رابط الصورة"
                />
                {color.imageUrl ? (
                  <img src={color.imageUrl} alt={color.name || "لون"} className="mt-2 h-20 w-20 object-cover rounded border" />
                ) : null}
              </div>
              {multiPrices ? (
              <div className="grid lg:grid-cols-2 gap-2">
                <NamedPricesEditor
                  compact
                  title="أسعار بيع هذا اللون"
                  enabled
                  hideEnabledToggle
                  presetColor={color.name}
                  presetDescription={color.description ?? ""}
                  prices={color.salePrices || []}
                  onEnabledChange={() => {}}
                  onChange={(salePrices) => patch(color.id, { multiSalePrices: true, salePrices })}
                />
                <NamedPricesEditor
                  compact
                  title="أسعار شراء هذا اللون"
                  enabled
                  hideEnabledToggle
                  presetColor={color.name}
                  presetDescription={color.description ?? ""}
                  prices={color.purchasePrices || []}
                  onEnabledChange={() => {}}
                  onChange={(purchasePrices) => patch(color.id, { multiPurchasePrices: true, purchasePrices })}
                />
              </div>
              ) : null}
              {multiPrices && groups.length ? (
                <div className="space-y-2">
                  <p className="text-xs font-semibold">مجموعات الأسعار لهذا اللون</p>
                  <div className="grid sm:grid-cols-2 gap-2">
                    {groups.map((g) => (
                      <div key={g.id} className="rounded-md border bg-background p-2 space-y-2">
                        <Label className="text-xs">{g.name}</Label>
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <Label className="text-[10px] text-muted-foreground">شراء</Label>
                            <Input
                              type="number"
                              min={0}
                              value={color.tierPurchasePrices?.[g.id] ?? ""}
                              onChange={(e) =>
                                patch(color.id, {
                                  tierPurchasePrices: {
                                    ...(color.tierPurchasePrices || {}),
                                    [g.id]: e.target.value ? Number(e.target.value) : 0,
                                  },
                                })
                              }
                            />
                          </div>
                          <div>
                            <Label className="text-[10px] text-muted-foreground">بيع</Label>
                            <Input
                              type="number"
                              min={0}
                              value={color.tierPrices?.[g.id] ?? ""}
                              onChange={(e) =>
                                patch(color.id, {
                                  tierPrices: {
                                    ...(color.tierPrices || {}),
                                    [g.id]: e.target.value ? Number(e.target.value) : 0,
                                  },
                                })
                              }
                            />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          ))}
          <Button type="button" variant="secondary" className="w-full" onClick={() => onChange([...colors, emptyProductColor(colorSeed(!!multiPrices))])}>
            <Plus className="h-4 w-4 ml-1" />
            إضافة لون
          </Button>
        </div>
      ) : null}
      {multiPrices ? children : null}
    </div>
  );
}
