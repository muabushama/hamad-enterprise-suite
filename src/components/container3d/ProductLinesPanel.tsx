import { useMemo, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { AlertTriangle, ArrowUpNarrowWide, Search, Trash2 } from "lucide-react";
import type { ShipmentLine } from "@/lib/container/engineTypes";
import { productColor } from "@/components/container3d/palette";
import { fmtCbm, fmtKg, fmtNum } from "@/lib/container/units";
import { unitCbm } from "@/lib/container/shipmentMath";

type Props = {
  lines: ShipmentLine[];
  loadedBySku?: Record<string, number>;
  selectedProductId?: string | null;
  onSelect?: (productId: string) => void;
  onQtyChange?: (productId: string, qty: number) => void;
  onRemove?: (productId: string) => void;
  title?: string;
  actionLabel?: string;
  onAction?: (line: ShipmentLine) => void;
};

export function ProductLinesPanel({
  lines,
  loadedBySku,
  selectedProductId,
  onSelect,
  onQtyChange,
  onRemove,
  title = "المنتجات",
  actionLabel,
  onAction,
}: Props) {
  const [query, setQuery] = useState("");
  const [onlyPending, setOnlyPending] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return lines.filter((l) => {
      if (onlyPending && loadedBySku) {
        const loaded = loadedBySku[l.sku] ?? 0;
        if (loaded >= l.qty) return false;
      }
      if (!q) return true;
      return (
        l.name.toLowerCase().includes(q) ||
        l.sku.toLowerCase().includes(q) ||
        (l.categoryPath || "").toLowerCase().includes(q)
      );
    });
  }, [lines, query, onlyPending, loadedBySku]);

  return (
    <Card className="flex h-full flex-col">
      <CardHeader className="pb-2">
        <CardTitle className="text-sm">{title}</CardTitle>
        <div className="relative">
          <Search className="absolute end-2 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="بحث بالاسم أو الكود…"
            className="h-8 pe-7 text-xs"
          />
        </div>
        {loadedBySku && (
          <Button
            size="sm"
            variant={onlyPending ? "default" : "outline"}
            className="h-7 gap-1 text-xs"
            onClick={() => setOnlyPending((v) => !v)}
          >
            <ArrowUpNarrowWide className="h-3.5 w-3.5" />
            غير المحمّل فقط
          </Button>
        )}
      </CardHeader>
      <CardContent className="min-h-0 flex-1 p-0">
        <ScrollArea className="h-full max-h-[520px]">
          <div className="space-y-1.5 p-3 pt-0">
            {filtered.length === 0 && (
              <p className="py-8 text-center text-xs text-muted-foreground">لا توجد أصناف مطابقة</p>
            )}
            {filtered.map((l) => {
              const loaded = loadedBySku?.[l.sku] ?? 0;
              const pending = Math.max(0, l.qty - loaded);
              const selected = selectedProductId === l.productId;
              return (
                <div
                  key={l.productId}
                  role="button"
                  tabIndex={0}
                  onClick={() => onSelect?.(l.productId)}
                  onKeyDown={(e) => e.key === "Enter" && onSelect?.(l.productId)}
                  className={`rounded-lg border p-2 text-xs transition ${
                    selected ? "border-primary bg-primary/5" : "hover:bg-muted/50"
                  }`}
                >
                  <div className="flex items-start gap-2">
                    <span
                      className="mt-0.5 h-4 w-4 shrink-0 rounded"
                      style={{ background: productColor(l.productId, l.color) }}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{l.name}</p>
                      <p className="text-[11px] text-muted-foreground" dir="ltr">
                        {l.sku} · {Math.round(l.lengthMm)}×{Math.round(l.widthMm)}×{Math.round(l.heightMm)} mm
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        {fmtKg(l.weightKg)} / قطعة · {fmtCbm(unitCbm(l))} · إجمالي {fmtKg(l.qty * l.weightKg)}
                      </p>
                    </div>
                    {onRemove && (
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-6 w-6 shrink-0"
                        onClick={(e) => {
                          e.stopPropagation();
                          onRemove(l.productId);
                        }}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-destructive" />
                      </Button>
                    )}
                  </div>

                  <div className="mt-1.5 flex flex-wrap items-center gap-1">
                    {onQtyChange ? (
                      <Input
                        type="number"
                        min={1}
                        value={l.qty}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => onQtyChange(l.productId, Math.max(1, Number(e.target.value) || 1))}
                        className="h-6 w-16 text-xs"
                      />
                    ) : (
                      <Badge variant="secondary" className="text-[10px]">
                        {fmtNum(l.qty)} قطعة
                      </Badge>
                    )}
                    {loadedBySku && (
                      <Badge variant={pending === 0 ? "default" : "outline"} className="text-[10px]">
                        محمّل {fmtNum(loaded)} / متبقي {fmtNum(pending)}
                      </Badge>
                    )}
                    {l.fragile && (
                      <Badge variant="destructive" className="text-[10px]">
                        قابل للكسر
                      </Badge>
                    )}
                    {!l.stackable && (
                      <Badge variant="secondary" className="text-[10px]">
                        لا يُكدّس فوقه
                      </Badge>
                    )}
                    {l.keepUpright && (
                      <Badge variant="secondary" className="text-[10px]">
                        اتجاه ثابت
                      </Badge>
                    )}
                    {l.estimated && (
                      <Badge variant="outline" className="gap-0.5 text-[10px]">
                        <AlertTriangle className="h-3 w-3" />
                        أبعاد تقديرية
                      </Badge>
                    )}
                  </div>

                  {actionLabel && onAction && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="mt-1.5 h-6 w-full text-[11px]"
                      onClick={(e) => {
                        e.stopPropagation();
                        onAction(l);
                      }}
                    >
                      {actionLabel}
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
        </ScrollArea>
      </CardContent>
    </Card>
  );
}
