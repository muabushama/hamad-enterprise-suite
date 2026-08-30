import { useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { BarChart3, Hand, Plus, Sparkles, Trash2 } from "lucide-react";
import { toast } from "@/hooks/use-toast";
import { useContainerModule } from "@/hooks/useContainerModule";
import { deleteLoadingShipment, latestPlanForShipment, type LoadingShipment } from "@/lib/container/loadPlanStorage";
import { computeShipmentStats, linesFromSelection } from "@/lib/container/shipmentMath";
import { installContainerDemoData } from "@/lib/container/demoData";
import { fmtCbm, fmtKg, fmtNum, fmtPct } from "@/lib/container/units";

const SOURCE_LABEL: Record<LoadingShipment["source"], string> = {
  purchase_invoice: "فاتورة شراء",
  supplier: "مورد",
  category: "مجموعة منتجات",
  manual: "اختيار يدوي",
};

export default function LoadingShipmentsPage() {
  const navigate = useNavigate();
  const { shipments, catalog, activeTypes, refresh } = useContainerModule();

  const rows = useMemo(
    () =>
      shipments.map((s) => {
        const lines = linesFromSelection(
          s.lines.map((l) => ({ productId: l.productId, qty: l.qty })),
          catalog
        );
        const stats = computeShipmentStats(lines, activeTypes);
        const plan = latestPlanForShipment(s.id);
        return { shipment: s, stats, plan };
      }),
    [shipments, catalog, activeTypes]
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold">شحنات التحميل</h1>
          <p className="text-sm text-muted-foreground">
            كل شحنة مرتبطة بأصناف النظام الحالية — الحسابات تُحدَّث تلقائياً مع أي تعديل في بيانات المنتج
          </p>
        </div>
        <div className="flex gap-1.5">
          <Button
            variant="outline"
            size="sm"
            className="gap-1"
            onClick={() => {
              installContainerDemoData();
              refresh();
              toast({ title: "تم إنشاء الشحنة التجريبية" });
            }}
          >
            <Sparkles className="h-4 w-4" />
            شحنة تجريبية
          </Button>
          <Button size="sm" className="gap-1" onClick={() => navigate("/containers/new")}>
            <Plus className="h-4 w-4" />
            تحسين تحميل جديد
          </Button>
        </div>
      </div>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">الشحنات ({fmtNum(rows.length)})</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="text-right">الشحنة</TableHead>
                  <TableHead className="text-right">المصدر</TableHead>
                  <TableHead className="text-right">الأصناف</TableHead>
                  <TableHead className="text-right">القطع</TableHead>
                  <TableHead className="text-right">الوزن</TableHead>
                  <TableHead className="text-right">CBM</TableHead>
                  <TableHead className="text-right">الخطة الأخيرة</TableHead>
                  <TableHead className="text-right"></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map(({ shipment, stats, plan }) => (
                  <TableRow key={shipment.id}>
                    <TableCell>
                      <p className="font-medium">{shipment.name}</p>
                      <p className="text-[11px] text-muted-foreground" dir="ltr">
                        {shipment.id} · {new Date(shipment.createdAt).toLocaleDateString("ar-EG")}
                      </p>
                    </TableCell>
                    <TableCell className="text-xs">
                      {SOURCE_LABEL[shipment.source]}
                      {shipment.supplierName && (
                        <p className="text-[11px] text-muted-foreground">{shipment.supplierName}</p>
                      )}
                    </TableCell>
                    <TableCell className="text-xs">{fmtNum(stats.productCount)}</TableCell>
                    <TableCell className="text-xs">{fmtNum(stats.pieces)}</TableCell>
                    <TableCell className="text-xs">{fmtKg(stats.totalWeightKg)}</TableCell>
                    <TableCell className="text-xs">{fmtCbm(stats.totalCbm)}</TableCell>
                    <TableCell className="text-xs">
                      {plan ? (
                        <div className="space-y-0.5">
                          <Badge className="text-[10px]">{plan.result.containers.length} حاوية</Badge>
                          <p className="text-[11px] text-muted-foreground">
                            استغلال {fmtPct(plan.result.volumeUtilization)}
                          </p>
                        </div>
                      ) : (
                        <span className="text-muted-foreground">لم تُحسب</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 gap-1 text-xs"
                          onClick={() => navigate(`/containers/ai/${shipment.id}`)}
                        >
                          <Sparkles className="h-3.5 w-3.5" />
                          تحميل AI
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 gap-1 text-xs"
                          onClick={() => navigate(`/containers/manual/${shipment.id}`)}
                        >
                          <Hand className="h-3.5 w-3.5" />
                          يدوي
                        </Button>
                        {plan && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 gap-1 text-xs"
                            onClick={() => navigate(`/containers/results/${shipment.id}`)}
                          >
                            <BarChart3 className="h-3.5 w-3.5" />
                            النتائج
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 text-xs"
                          onClick={() => navigate(`/containers/shipments/${shipment.id}/edit`)}
                        >
                          تعديل
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7"
                          onClick={() => {
                            deleteLoadingShipment(shipment.id);
                            refresh();
                            toast({ title: "تم حذف الشحنة" });
                          }}
                        >
                          <Trash2 className="h-3.5 w-3.5 text-destructive" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
                {rows.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={8} className="py-10 text-center text-sm text-muted-foreground">
                      لا توجد شحنات — ابدأ بـ«تحسين تحميل جديد» أو أنشئ شحنة تجريبية
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
