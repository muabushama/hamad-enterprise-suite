import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Boxes,
  Container,
  Layers,
  Package,
  Ruler,
  Scale,
  Weight,
} from "lucide-react";
import type { ShipmentStats } from "@/lib/container/shipmentMath";
import { fmtCbm, fmtKg, fmtNum } from "@/lib/container/units";

export function ShipmentDashboard({ stats }: { stats: ShipmentStats }) {
  const cards = [
    { label: "إجمالي المنتجات", value: fmtNum(stats.productCount), icon: Package },
    { label: "إجمالي القطع", value: fmtNum(stats.pieces), icon: Boxes },
    { label: "إجمالي الوزن", value: fmtKg(stats.totalWeightKg), icon: Weight },
    { label: "إجمالي CBM", value: fmtCbm(stats.totalCbm), icon: Layers },
    {
      label: "أكبر منتج",
      value: stats.largest ? `${stats.largest.name}` : "—",
      hint: stats.largest ? `${fmtCbm(stats.largest.cbm)} · ${stats.largest.dims}` : undefined,
      icon: Ruler,
    },
    {
      label: "أثقل منتج",
      value: stats.heaviest ? stats.heaviest.name : "—",
      hint: stats.heaviest ? fmtKg(stats.heaviest.weightKg) : undefined,
      icon: Scale,
    },
    {
      label: "عدد الحاويات المتوقع",
      value: stats.expectedContainers ? fmtNum(stats.expectedContainers) : "—",
      hint: stats.expectedContainerType?.name,
      icon: Container,
    },
  ];

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4 xl:grid-cols-7">
        {cards.map((c) => {
          const Icon = c.icon;
          return (
            <Card key={c.label}>
              <CardContent className="p-3">
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Icon className="h-3.5 w-3.5" />
                  {c.label}
                </div>
                <p className="mt-1 truncate text-sm font-bold" title={c.value}>
                  {c.value}
                </p>
                {c.hint && <p className="truncate text-[11px] text-muted-foreground">{c.hint}</p>}
              </CardContent>
            </Card>
          );
        })}
      </div>
      {stats.estimatedCount > 0 && (
        <Badge variant="secondary" className="text-[11px]">
          {stats.estimatedCount} صنف بأبعاد تقديرية — راجع بيانات الشحن أو استخدم Computer Vision لدقة أعلى
        </Badge>
      )}
    </div>
  );
}
