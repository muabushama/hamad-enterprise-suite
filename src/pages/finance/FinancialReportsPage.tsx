import { useEffect, useMemo, useState } from "react";
import { ChartSkeleton, ErpHydrationGate, StatCardsSkeleton } from "@/components/erp-loading";
import { useErpLoadState } from "@/hooks/useErpLoadState";
import { ERP_CLOUD_SYNC_EVENT } from "@/lib/cloudSync";
import { PageHeader } from "@/components/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatCard } from "@/components/StatCard";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { BarChart3, TrendingUp, TrendingDown, DollarSign, ChevronLeft } from "lucide-react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { printTable } from "@/lib/printUtils";
import {
  getJournalEntries,
  syncMissingJournalsFromDocuments,
  JOURNAL_UPDATED_EVENT,
} from "@/lib/journalEntries";
import { getLatestClosing } from "@/lib/accountingGovernance";
import { loadAccounts, mainSectionLabels, type MainSection, type Account } from "@/lib/accounts";
import { loadCustomers, getCustomerOpening } from "@/lib/customersStorage";
import { loadSuppliers, getSupplierOpeningEgp } from "@/lib/suppliersStorage";
import { loadSalesInvoiceRows } from "@/lib/salesInvoicesStorage";
import { loadPurchaseInvoiceRows, loadPurchaseReturnRows } from "@/lib/purchaseInvoicesStorage";
import { useCachedErpRows, useErpReport } from "@/lib/db/queries";
import { readBusinessArray } from "@/lib/erpStore";

const SECTIONS: MainSection[] = ["assets", "equity", "liabilities", "revenue", "expenses"];

function fmt(n: number): string {
  return `${Math.round(n).toLocaleString("ar-EG")} ج.م`;
}

function parseMoney(value: string | number | undefined): number {
  if (typeof value === "number") return value;
  const normalized = String(value ?? "0")
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
    .replace(/[^\d.-]/g, "");
  return Number(normalized) || 0;
}

interface ReportRow {
  code: string;
  name: string;
  mainSection: MainSection;
  debit: number;
  credit: number;
  net: number;
}

interface StatementLine {
  code: string;
  name: string;
  value: number;
}

export default function FinancialReportsPage() {
  const serverFin = useErpReport<Array<{ code: string; debit: number; credit: number; net: number }>>("financial");
  const accounts = useCachedErpRows<Account>("erp_accounts_v3", loadAccounts());
  const [tick, setTick] = useState(0);
  useEffect(() => {
    syncMissingJournalsFromDocuments();
    const bump = () => setTick((t) => t + 1);
    window.addEventListener(JOURNAL_UPDATED_EVENT, bump);
    window.addEventListener(ERP_CLOUD_SYNC_EVENT, bump);
    bump();
    return () => {
      window.removeEventListener(JOURNAL_UPDATED_EVENT, bump);
      window.removeEventListener(ERP_CLOUD_SYNC_EVENT, bump);
    };
  }, []);
  const entries = useMemo(
    () => getJournalEntries().filter((e) => e.status === "posted"),
    [tick]
  );
  const { status, retry } = useErpLoadState({
    keys: ["erp_journal_entries_v3", "erp_accounts_v3", "erp_sales_invoice_rows_v1", "erp_purchase_invoice_rows_v1"],
    hasRows: entries.length > 0,
  });
  const [openStatement, setOpenStatement] = useState<null | "financial_position" | "income">(null);

  // حركة الحسابات من القيود المرحّلة
  const journalMap = useMemo(() => {
    if (Array.isArray(serverFin.data) && serverFin.data.length) {
      const map: Record<string, { debit: number; credit: number }> = {};
      for (const row of serverFin.data) {
        map[row.code] = { debit: Number(row.debit) || 0, credit: Number(row.credit) || 0 };
      }
      return map;
    }
    const map: Record<string, { debit: number; credit: number }> = {};
    entries.forEach((e) =>
      e.lines.forEach((l) => {
        const cur = map[l.accountCode] || { debit: 0, credit: 0 };
        cur.debit += l.debit;
        cur.credit += l.credit;
        map[l.accountCode] = cur;
      })
    );
    return map;
  }, [entries, serverFin.data]);

  // الرصيد الفعلي لكل حساب = الرصيد الافتتاحي + حركة القيود
  const accountRows: ReportRow[] = useMemo(() => {
    return accounts
      .map((a: Account) => {
        const j = journalMap[a.code] || { debit: 0, credit: 0 };
        const openDebit = a.nature === "debit" ? a.openingBalance || 0 : 0;
        const openCredit = a.nature === "credit" ? a.openingBalance || 0 : 0;
        const debit = j.debit + openDebit;
        const credit = j.credit + openCredit;
        return { code: a.code, name: a.name, mainSection: a.mainSection, debit, credit, net: debit - credit };
      })
      .filter((r) => r.debit !== 0 || r.credit !== 0);
  }, [accounts, journalMap]);

  const sums = useMemo(() => {
    const s = { assets: 0, equity: 0, liabilities: 0, revenue: 0, expenses: 0 } as Record<MainSection, number>;
    accountRows.forEach((r) => {
      if (r.mainSection === "assets") s.assets += r.net;
      else if (r.mainSection === "expenses") s.expenses += r.net;
      else s[r.mainSection] += -r.net; // طبيعة دائنة: credit - debit
    });
    return s;
  }, [accountRows]);

  const revenue = sums.revenue;
  const expenses = sums.expenses;
  const cashPosition = accountRows.filter((r) => r.code.startsWith("146")).reduce((s, r) => s + r.net, 0);

  const closing = getLatestClosing();
  const preCloseDiff = accountRows.reduce((s, r) => s + r.debit - r.credit, 0);
  const postCloseDiff = closing
    ? Object.values(closing.balances).reduce((s, r) => s + r.debit - r.credit, 0)
    : preCloseDiff;

  // صافي حركة الحساب (مدين − دائن) شاملاً الفروع
  const netByCode = (prefix: string) =>
    accountRows
      .filter((r) => r.code === prefix || r.code.startsWith(prefix))
      .reduce((s, r) => s + r.net, 0);
  const movementNetByCode = (prefix: string) =>
    Object.entries(journalMap)
      .filter(([code]) => code === prefix || code.startsWith(prefix))
      .reduce((sum, [, row]) => sum + row.debit - row.credit, 0);

  // بنود قائمة الدخل الهرمية (ظاهرة دائماً حتى لو صفر)
  const sales = -netByCode("41");
  const salesReturns = netByCode("421");
  const salesDiscount = netByCode("422");
  const otherRevenue = -netByCode("43");
  const fxGain = -netByCode("44");
  const netRevenue = sales - salesReturns - salesDiscount + otherRevenue + fxGain;

  const cogs = netByCode("51");
  const grossProfit = netRevenue - cogs;
  const sellingDistributionExpenses = netByCode("52");
  const adminGeneralExpenses = netByCode("53") + netByCode("54");
  const operatingExpenses = sellingDistributionExpenses + adminGeneralExpenses;
  const netIncomeHier = grossProfit - operatingExpenses;

  const statementLine = (label: string, value: number, opts?: { sub?: boolean; minus?: boolean }) => (
    <div
      className={`flex justify-between py-1.5 px-2 text-sm ${opts?.sub ? "font-bold border-t bg-muted/40" : ""}`}
    >
      <span>{label}</span>
      <span className="font-mono">{opts?.minus ? `(${fmt(value)})` : fmt(value)}</span>
    </div>
  );

  const alwaysVisiblePositionCodes = new Set(["142", "321"]);
  const activeLine = (line: StatementLine) =>
    alwaysVisiblePositionCodes.has(line.code) || Math.abs(line.value) > 0.001;
  const positionGroupTotal = (prefix: string, creditNature = false) => {
    const value = netByCode(prefix);
    return creditNature ? -value : value;
  };
  const partyTotals = useMemo(() => {
    const customerOpenings = loadCustomers().reduce((sum, c) => sum + -getCustomerOpening(c), 0);
    const supplierOpenings = loadSuppliers().reduce((sum, s) => sum + getSupplierOpeningEgp(s), 0);
    const customerAccountOpening = accounts
      .filter((a) => a.code === "142" || a.code.startsWith("142"))
      .reduce((sum, a) => sum + (a.openingBalance || 0), 0);
    const supplierAccountOpening = accounts
      .filter((a) => a.code === "321" || a.code.startsWith("321"))
      .reduce((sum, a) => sum + (a.openingBalance || 0), 0);

    const customerMovement = movementNetByCode("142");
    const supplierMovement = -movementNetByCode("321");

    const salesFallback = loadSalesInvoiceRows().reduce(
      (sum, inv) => sum + (inv.subtotal - inv.discount),
      0
    );
    const purchaseFallback = loadPurchaseInvoiceRows().reduce(
      (sum, inv) => sum + inv.subtotalEGP,
      0
    );
    const purchaseReturnsFallback = loadPurchaseReturnRows().reduce(
      (sum, row) => sum + row.amount,
      0
    );
    let salesReturnsFallback = 0;
    try {
      const rows = readBusinessArray<any>("erp_sales_returns_rows_v1", []);
      if (Array.isArray(rows)) {
        salesReturnsFallback = rows.reduce((sum, row) => sum + parseMoney(row.amount), 0);
      }
    } catch {
      salesReturnsFallback = 0;
    }

    // حساب المراقبة (142/321) وأرصدة الأطراف الافتتاحية يمثلان نفس المبلغ.
    // جمعهما كان يضاعف الرصيد الافتتاحي، فنأخذ حساب المراقبة إن وُجد.
    const customerOpening =
      Math.abs(customerAccountOpening) > 0.001 ? customerAccountOpening : customerOpenings;
    const supplierOpening =
      Math.abs(supplierAccountOpening) > 0.001 ? supplierAccountOpening : supplierOpenings;

    const customers = customerOpening + (Math.abs(customerMovement) > 0.001 ? customerMovement : salesFallback - salesReturnsFallback);
    const suppliers = supplierOpening + (Math.abs(supplierMovement) > 0.001 ? supplierMovement : purchaseFallback - purchaseReturnsFallback);
    return { customers, suppliers };
  }, [accounts, journalMap]);
  const customerTotal = partyTotals.customers;
  const supplierTotal = partyTotals.suppliers;

  const assetLines: StatementLine[] = [
    { code: "11", name: "الأصول الثابتة", value: positionGroupTotal("11") },
    { code: "141", name: "المخزون", value: positionGroupTotal("141") },
    { code: "142", name: "العملاء", value: customerTotal },
    { code: "143", name: "الضرائب - أرصدة مدينة", value: positionGroupTotal("143") },
    { code: "144", name: "أرصدة مدينة أخرى", value: positionGroupTotal("144") },
    { code: "145", name: "اعتمادات مستندية", value: positionGroupTotal("145") },
    { code: "146", name: "النقدية والبنوك", value: positionGroupTotal("146") },
  ].filter(activeLine);

  const liabilityLines: StatementLine[] = [
    { code: "31", name: "التزامات طويلة الأجل", value: positionGroupTotal("31", true) },
    { code: "321", name: "الموردون", value: supplierTotal },
    { code: "322", name: "الضرائب - أرصدة دائنة", value: positionGroupTotal("322", true) },
    { code: "323", name: "أرصدة دائنة أخرى", value: positionGroupTotal("323", true) },
  ].filter(activeLine);

  const equityLines: StatementLine[] = [
    { code: "21", name: "رأس المال", value: positionGroupTotal("21", true) },
    { code: "22", name: "احتياطيات", value: positionGroupTotal("22", true) },
    { code: "23", name: "أرباح مرحلة", value: positionGroupTotal("23", true) },
    { code: "24", name: "صافي ربح أو خسارة العام", value: positionGroupTotal("24", true) },
  ].filter(activeLine);

  const positionAssets = assetLines.reduce((sum, line) => sum + line.value, 0);
  const positionLiabilities = liabilityLines.reduce((sum, line) => sum + line.value, 0);
  const positionEquity = equityLines.reduce((sum, line) => sum + line.value, 0);

  const positionBlocks = [
    { key: "assets", title: "الأصول", total: positionAssets, rows: assetLines },
    { key: "liabilities", title: "الالتزامات", total: positionLiabilities, rows: liabilityLines },
    { key: "equity", title: "حقوق الملكية", total: positionEquity, rows: equityLines },
  ];

  return (
    <ErpHydrationGate
      status={status}
      onRetry={retry}
      skeleton={
        <div className="space-y-4">
          <StatCardsSkeleton count={4} />
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <ChartSkeleton />
            <ChartSkeleton />
          </div>
        </div>
      }
    >
    <div className="space-y-6">
      <PageHeader
        title="التقارير المالية"
        subtitle="قائمة المركز المالي وقائمة الدخل — تشمل أرصدة أول المدة والقيود المرحّلة"
        onPrint={() =>
          printTable({
            title: "التقارير المالية",
            columns: [
              { key: "section", label: "القسم" },
              { key: "code", label: "الرمز" },
              { key: "name", label: "البند" },
              { key: "value", label: "القيمة" },
            ],
            data: [
              ...assetLines.map((l) => ({ section: "أصول", code: l.code, name: l.name, value: fmt(l.value) })),
              ...liabilityLines.map((l) => ({ section: "التزامات", code: l.code, name: l.name, value: fmt(l.value) })),
              ...equityLines.map((l) => ({ section: "حقوق ملكية", code: l.code, name: l.name, value: fmt(l.value) })),
            ],
          })
        }
      />
      <Button variant="outline" asChild className="w-fit">
        <Link to="/finance/commercial-reports">تقارير المشتريات والمبيعات والربح والخسارة التفصيلية</Link>
      </Button>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard title="إجمالي الإيرادات (4)" value={fmt(revenue)} icon={TrendingUp} iconColor="bg-success/10 text-success" />
        <StatCard title="إجمالي المصروفات (5)" value={fmt(expenses)} icon={TrendingDown} iconColor="bg-destructive/10 text-destructive" />
        <StatCard title="صافي الربح" value={fmt(netIncomeHier)} icon={DollarSign} iconColor="bg-primary/10 text-primary" />
        <StatCard title="فروقات الميزان" value={fmt(preCloseDiff)} icon={BarChart3} iconColor="bg-info/10 text-info" />
      </div>

      {/* القائمتان القابلتان للنقر */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <button onClick={() => setOpenStatement("financial_position")} className="text-right">
          <Card className="hover:border-primary/50 transition-colors h-full">
            <CardContent className="p-5 space-y-2">
              <div className="flex items-center justify-between">
                <CardTitle className="text-lg">قائمة المركز المالي</CardTitle>
                <ChevronLeft className="h-5 w-5 text-muted-foreground" />
              </div>
              <p className="text-sm text-muted-foreground">الأصول − الالتزامات − حقوق الملكية</p>
              <p className="text-2xl font-bold font-mono">{fmt(positionAssets - positionLiabilities - positionEquity)}</p>
              <p className="text-xs text-muted-foreground">
                أصول: {fmt(positionAssets)} · التزامات: {fmt(positionLiabilities)} · حقوق ملكية: {fmt(positionEquity)}
              </p>
              <p className="text-xs text-primary">اضغط لعرض التفاصيل الكاملة ▾</p>
            </CardContent>
          </Card>
        </button>
        <button onClick={() => setOpenStatement("income")} className="text-right">
          <Card className="hover:border-primary/50 transition-colors h-full">
            <CardContent className="p-5 space-y-2">
              <div className="flex items-center justify-between">
                <CardTitle className="text-lg">قائمة الدخل</CardTitle>
                <ChevronLeft className="h-5 w-5 text-muted-foreground" />
              </div>
              <p className="text-sm text-muted-foreground">صافي الإيرادات − تكلفة البضاعة − المصروفات التشغيلية</p>
              <p className="text-2xl font-bold font-mono">{fmt(netIncomeHier)}</p>
              <p className="text-xs text-muted-foreground">
                مجمل الربح: {fmt(grossProfit)} · مصروفات تشغيلية: {fmt(operatingExpenses)}
              </p>
              <p className="text-xs text-primary">اضغط لعرض التفاصيل الكاملة ▾</p>
            </CardContent>
          </Card>
        </button>
      </div>

      <Card>
        <CardHeader><CardTitle className="text-lg">ملخص حسب التبويب الرئيسي</CardTitle></CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            {SECTIONS.map((sec) => (
              <div key={sec} className="rounded-lg border p-3 text-sm">
                <p className="text-muted-foreground text-xs">{mainSectionLabels[sec]}</p>
                <p className="font-semibold font-mono mt-1">{fmt(sums[sec])}</p>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <Card>
          <CardHeader><CardTitle className="text-lg">ميزان مراجعة فعلي (قبل/بعد الإقفال)</CardTitle></CardHeader>
          <CardContent>
            <div className="space-y-2 text-sm">
              <div className="flex justify-between"><span>فروقات قبل الإقفال</span><span className="font-semibold">{fmt(preCloseDiff)}</span></div>
              <div className="flex justify-between"><span>فروقات بعد الإقفال</span><span className="font-semibold">{fmt(postCloseDiff)}</span></div>
              <div className="text-xs text-muted-foreground">آخر إقفال: {closing ? `${closing.closeType} - ${closing.closeDate}` : "لا يوجد"}</div>
              <div className="max-h-72 overflow-auto rounded-lg border">
                <table className="w-full text-xs">
                  <thead className="bg-muted/50">
                    <tr>
                      <th className="p-2 text-right">كود</th>
                      <th className="p-2 text-right">الحساب</th>
                      <th className="p-2 text-right">مدين</th>
                      <th className="p-2 text-right">دائن</th>
                    </tr>
                  </thead>
                  <tbody>
                    {accountRows.map((r) => (
                      <tr key={r.code} className="border-t">
                        <td className="p-2">{r.code}</td>
                        <td className="p-2">{r.name}</td>
                        <td className="p-2">{Math.round(r.debit).toLocaleString("ar-EG")}</td>
                        <td className="p-2">{Math.round(r.credit).toLocaleString("ar-EG")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="text-lg">مؤشرات سريعة</CardTitle></CardHeader>
          <CardContent>
            <div className="space-y-3">
              <div className="rounded-lg border p-3 text-sm flex justify-between">
                <span>قائمة الدخل (صافي الإيرادات − تكلفة البضاعة − مصروفات التشغيل)</span>
                <span className="font-semibold">{fmt(netIncomeHier)}</span>
              </div>
              <div className="rounded-lg border p-3 text-sm flex justify-between">
                <span>المركز المالي (أصول − التزامات − حقوق ملكية)</span>
                <span className="font-semibold">{fmt(positionAssets - positionLiabilities - positionEquity)}</span>
              </div>
              <div className="rounded-lg border p-3 text-sm flex justify-between">
                <span>النقدية والبنوك (146)</span>
                <span className="font-semibold">{fmt(cashPosition)}</span>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* تقرير تفصيلي منبثق عند الضغط على القائمة */}
      <Dialog open={!!openStatement} onOpenChange={(v) => !v && setOpenStatement(null)}>
        <DialogContent className="sm:max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {openStatement === "financial_position" ? "قائمة المركز المالي — تفصيلي" : "قائمة الدخل — تفصيلي"}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-5">
            {openStatement === "income" ? (
              <div className="rounded-lg border overflow-hidden divide-y">
                <div className="bg-primary/10 font-bold px-2 py-2 text-sm">أولاً: صافي الإيرادات</div>
                {statementLine("مبيعات (41)", sales)}
                {statementLine("(−) مردودات مبيعات (421)", salesReturns, { minus: true })}
                {statementLine("(−) خصم مسموح به (422)", salesDiscount, { minus: true })}
                {statementLine("إيرادات متنوعة (43)", otherRevenue)}
                {statementLine("أرباح فروق عملة (44)", fxGain)}
                {statementLine("صافي الإيرادات", netRevenue, { sub: true })}

                <div className="bg-primary/10 font-bold px-2 py-2 text-sm">ثانياً: تكلفة البضاعة</div>
                {statementLine("(−) تكلفة البضاعة المباعة / المشتريات (51)", cogs, { minus: true })}
                {statementLine("مجمل الربح", grossProfit, { sub: true })}

                <div className="bg-primary/10 font-bold px-2 py-2 text-sm">ثالثاً: المصروفات التشغيلية</div>
                {statementLine("(−) مصروفات بيع وتوزيع (52)", sellingDistributionExpenses, { minus: true })}
                {statementLine("(−) مصروفات عمومية وإدارية (53 + 54)", adminGeneralExpenses, { minus: true })}
                {statementLine("إجمالي المصروفات التشغيلية", operatingExpenses, { sub: true })}

                <div className="bg-primary/20 font-bold px-2 py-2.5 flex justify-between">
                  <span>صافي الربح / (الخسارة)</span>
                  <span className="font-mono">{fmt(netIncomeHier)}</span>
                </div>
              </div>
            ) : (
              <>
                {positionBlocks.map((block) => {
                  return (
                    <div key={block.key} className="space-y-2">
                      <div className="flex items-center justify-between">
                        <h3 className="font-bold text-sm">{block.title}</h3>
                        <span className="font-mono font-semibold text-sm">{fmt(block.total)}</span>
                      </div>
                      <div className="rounded-lg border overflow-hidden">
                        <table className="w-full text-xs">
                          <thead className="bg-muted/50">
                            <tr>
                              <th className="p-2 text-right">كود</th>
                              <th className="p-2 text-right">الحساب</th>
                              <th className="p-2 text-right">الرصيد</th>
                            </tr>
                          </thead>
                          <tbody>
                            {block.rows.length === 0 ? (
                              <tr><td colSpan={3} className="p-3 text-center text-muted-foreground">لا توجد أرصدة</td></tr>
                            ) : (
                              block.rows.map((r) => (
                                <tr key={r.code} className="border-t">
                                  <td className="p-2 font-mono">{r.code}</td>
                                  <td className="p-2">{r.name}</td>
                                  <td className="p-2 font-mono">{fmt(r.value)}</td>
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  );
                })}

                <div className="rounded-lg border-2 border-primary/30 p-3 flex justify-between font-bold">
                  <span>إجمالي الأصول مقابل (الالتزامات + حقوق الملكية)</span>
                  <span className="font-mono">{fmt(positionAssets)} مقابل {fmt(positionLiabilities + positionEquity)}</span>
                </div>
              </>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
    </ErpHydrationGate>
  );
}
