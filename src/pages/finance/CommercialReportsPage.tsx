import { useMemo } from "react";
import { ChartSkeleton, ErpHydrationGate } from "@/components/erp-loading";
import { useErpDataRevision, useErpLoadState } from "@/hooks/useErpLoadState";
import { PageHeader } from "@/components/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { buildProfitLossReport, buildPurchasesReport, buildSalesReport } from "@/lib/reportsEngine";
import { useErpReport } from "@/lib/db/queries";
import { printTable } from "@/lib/printUtils";

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between border-b border-border/40 py-2 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-mono font-medium">{value}</span>
    </div>
  );
}

export default function CommercialReportsPage() {
  const revision = useErpDataRevision();
  const serverPl = useErpReport<Record<string, number>>("profit_loss");
  const pl = useMemo(
    () => (serverPl.data && Object.keys(serverPl.data).length ? serverPl.data : buildProfitLossReport()) as ReturnType<typeof buildProfitLossReport>,
    [revision, serverPl.data],
  );
  const purchases = useMemo(() => buildPurchasesReport(), [revision]);
  const sales = useMemo(() => buildSalesReport(), [revision]);
  const { status, retry } = useErpLoadState({
    keys: ["erp_sales_invoice_rows_v1", "erp_purchase_invoice_rows_v1", "erp_journal_entries_v3"],
    hasRows: sales.count > 0 || purchases.count > 0,
  });
  const fmt = (n: number) => `${Math.round(n).toLocaleString("ar-EG")} ج.م`;

  return (
    <ErpHydrationGate
      status={status}
      onRetry={retry}
      skeleton={
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <ChartSkeleton />
          <ChartSkeleton />
        </div>
      }
    >
    <div className="space-y-6">
      <PageHeader
        title="تقارير المشتريات والمبيعات والأرباح"
        subtitle="تقارير تجارية تفصيلية — بدون تعديل شجرة الحسابات"
        onPrint={() =>
          printTable({
            title: "التقارير التجارية",
            columns: [
              { key: "label", label: "البند" },
              { key: "value", label: "القيمة" },
            ],
            data: [
              { label: "إجمالي المشتريات", value: fmt(purchases.totalPurchases) },
              { label: "مستحق دفع المشتريات", value: fmt(purchases.payableDue) },
              { label: "إجمالي المبيعات", value: fmt(sales.totalSales) },
              { label: "مستحق تحصيل المبيعات", value: fmt(sales.receivableDue) },
              { label: "صافي الدخل", value: fmt(pl.netIncome) },
            ],
          })
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader><CardTitle>تقارير المشتريات</CardTitle></CardHeader>
          <CardContent>
            <Row label="إجمالي المشتريات" value={fmt(purchases.totalPurchases)} />
            <Row label="المشتريات (شامل الضرائب)" value={fmt(purchases.totalWithTax)} />
            <Row label="مرتجع المشتريات المدفوع" value={fmt(purchases.totalReturnsPaid)} />
            <Row label="مستحق دفع المشتريات" value={fmt(purchases.payableDue)} />
            <p className="text-xs text-muted-foreground pt-2">{purchases.count} فاتورة شراء</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>تقارير المبيعات</CardTitle></CardHeader>
          <CardContent>
            <Row label="إجمالي المبيعات" value={fmt(sales.totalSales)} />
            <Row label="المبيعات (شامل الضرائب)" value={fmt(sales.totalWithTax)} />
            <Row label="مرتجع المبيعات المدفوع" value={fmt(sales.totalReturnsPaid)} />
            <Row label="مستحق تحصيل المبيعات" value={fmt(sales.receivableDue)} />
            <p className="text-xs text-muted-foreground pt-2">{sales.count} فاتورة بيع</p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader><CardTitle>تقرير الربح والخسارة (تفصيلي)</CardTitle></CardHeader>
        <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-x-8">
          <div>
            <p className="text-xs font-bold text-muted-foreground mb-2">المخزون والمشتريات</p>
            <Row label="مخزون أول المدة (شراء)" value={fmt(pl.openingInventoryPurchase)} />
            <Row label="مخزون أول المدة (بيع)" value={fmt(pl.openingInventorySale)} />
            <Row label="إجمالي المشتريات" value={fmt(pl.totalPurchasesExTax)} />
            <Row label="مخزون آخر المدة (شراء)" value={fmt(pl.closingInventoryPurchase)} />
            <Row label="رسوم شحن الشراء" value={fmt(pl.purchaseShippingFees)} />
            <Row label="مصاريف شراء إضافية" value={fmt(pl.purchaseExtraExpenses)} />
            <Row label="مرتجع المشتريات" value={fmt(pl.purchaseReturns)} />
            <Row label="خصم الشراء الكلي" value={fmt(pl.purchaseDiscountTotal)} />
          </div>
          <div>
            <p className="text-xs font-bold text-muted-foreground mb-2">المبيعات والمخزون</p>
            <Row label="مخزون آخر المدة (بيع)" value={fmt(pl.closingInventorySale)} />
            <Row label="إجمالي المبيعات" value={fmt(pl.totalSalesExTax)} />
            <Row label="إجمالي المخزون الحالي" value={fmt(pl.currentInventoryTotal)} />
            <Row label="رسوم شحن البيع" value={fmt(pl.salesShippingFees)} />
            <Row label="مصاريف بيع إضافية" value={fmt(pl.salesExtraExpenses)} />
            <Row label="مخزون مسترد" value={fmt(pl.recoveredInventory)} />
            <Row label="تخفيضات المبيعات" value={fmt(pl.salesDiscountTotal)} />
            <Row label="مكافآت العملاء" value={fmt(pl.customerRewards)} />
            <Row label="مرتجع المبيعات" value={fmt(pl.salesReturnsTotal)} />
          </div>
          <div className="md:col-span-2 border-t pt-3 mt-2">
            <Row label="صافي الدخل (من القيود 4/5)" value={fmt(pl.netIncome)} />
          </div>
        </CardContent>
      </Card>
    </div>
    </ErpHydrationGate>
  );
}
