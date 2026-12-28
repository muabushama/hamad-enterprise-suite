import { useMemo, useState } from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { PageHeader } from "@/components/PageHeader";
import { PayrollDebtsPanel } from "@/components/hr/PayrollAdminPanels";
import { applyDebtInstallmentsToPayroll, currentPeriodKey } from "@/lib/payrollStorage";
import {
  advancePlanSummary,
  advanceStatusLabel,
  archiveAdvance,
  deleteAdvanceRequest,
  groupedAdvanceArchive,
} from "@/lib/payrollAdvances";
import { notifyPayrollAdvancesChanged } from "@/lib/payrollStorage";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { loadEmployeeDebts } from "@/lib/payrollIslamStorage";
import { fmtMoney, n } from "@/lib/islamPayrollEngine";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export default function PayrollDebtsPage() {
  const { isEmployeePortal, employeeName, hrStaffName, displayEmail } = useAuth();
  if (isEmployeePortal) return <Navigate to="/hr/payroll" replace />;
  const actor = employeeName || hrStaffName || displayEmail || "مدير النظام";
  const [tick, setTick] = useState(0);
  const collecting = useMemo(() => groupedAdvanceArchive("collecting"), [tick]);
  const collected = useMemo(() => groupedAdvanceArchive("collected"), [tick]);

  return (
    <div className="space-y-5">
      <PageHeader
        title="المديونيات والسلف"
        subtitle="طلبات السلف وجداول السداد وأرشيف التحصيل"
      />
      <Tabs defaultValue="inbox">
        <TabsList>
          <TabsTrigger value="inbox">الطلبات</TabsTrigger>
          <TabsTrigger value="collecting">
            أرشيف تحت التحصيل ({collecting.reduce((s, g) => s + g.advances.length, 0)})
          </TabsTrigger>
          <TabsTrigger value="collected">
            أرشيف تم التحصيل ({collected.reduce((s, g) => s + g.advances.length, 0)})
          </TabsTrigger>
        </TabsList>
        <TabsContent value="inbox" className="mt-4">
          <PayrollDebtsPanel
            canEdit
            actor={actor}
            onChanged={() => {
              applyDebtInstallmentsToPayroll(currentPeriodKey(), true);
              setTick((t) => t + 1);
            }}
          />
        </TabsContent>
        <TabsContent value="collecting" className="mt-4">
          <ArchiveGroups groups={collecting} actor={actor} onChanged={() => setTick((t) => t + 1)} />
        </TabsContent>
        <TabsContent value="collected" className="mt-4">
          <ArchiveGroups groups={collected} actor={actor} onChanged={() => setTick((t) => t + 1)} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function ArchiveGroups({
  groups,
  actor,
  onChanged,
}: {
  groups: ReturnType<typeof groupedAdvanceArchive>;
  actor: string;
  onChanged: () => void;
}) {
  const debts = loadEmployeeDebts();
  if (!groups.length) {
    return <p className="text-sm text-muted-foreground">لا توجد سجلات في هذا الأرشيف.</p>;
  }
  return (
    <div className="space-y-3">
      {groups.map((g) => (
        <Card key={g.employeeId}>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">{g.employeeName}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <div className="grid gap-2 rounded-lg border bg-amber-50/70 p-3 text-xs sm:grid-cols-3">
              <p>إجمالي الديون السابقة: <span className="font-bold">{fmtMoney(g.total)}</span></p>
              <p>المستقطع / المحصّل: <span className="font-bold">{fmtMoney(g.deducted)}</span></p>
              <p>المتبقي: <span className="font-bold">{fmtMoney(g.remaining)}</span></p>
            </div>
            {g.advances.map((r) => {
              const debt = debts.find((d) => d.id === r.debtId);
              return (
                <div key={r.id} className="rounded-md border p-3 text-xs space-y-1">
                  <p className="font-bold">{fmtMoney(n(r.amount))} · {r.requestDate}</p>
                  <p className="text-muted-foreground">{advanceStatusLabel(r.status)} · {advancePlanSummary(r)}</p>
                  <p>
                    مستقطع {fmtMoney(n(debt?.paid))} · متبقي {fmtMoney(Math.max(0, n(debt?.total) - n(debt?.paid)))}
                  </p>
                  <div className="flex flex-wrap gap-1 pt-1">
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7"
                      type="button"
                      onClick={() => {
                        archiveAdvance(r.id, actor, "collecting");
                        notifyPayrollAdvancesChanged();
                        onChanged();
                        toast.success("نُقلت إلى تحت التحصيل");
                      }}
                    >
                      تحت التحصيل
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7"
                      type="button"
                      onClick={() => {
                        archiveAdvance(r.id, actor, "collected");
                        notifyPayrollAdvancesChanged();
                        onChanged();
                        toast.success("نُقلت إلى تم التحصيل");
                      }}
                    >
                      تم التحصيل
                    </Button>
                    <Button
                      size="sm"
                      variant="destructive"
                      className="h-7"
                      type="button"
                      onClick={() => {
                        if (!window.confirm("حذف هذه السلفة؟")) return;
                        deleteAdvanceRequest(r.id, actor);
                        notifyPayrollAdvancesChanged();
                        onChanged();
                        toast.success("تم الحذف");
                      }}
                    >
                      حذف
                    </Button>
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
