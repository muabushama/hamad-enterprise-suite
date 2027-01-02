import { useEffect, useMemo, useRef, useState } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, CardContent } from "@/components/ui/card";
import { RefreshCw, Wallet } from "lucide-react";
import { toast } from "sonner";
import { printTable } from "@/lib/printUtils";
import { ERP_CLOUD_SYNC_EVENT } from "@/lib/cloudSync";
import { useHrServerRefresh } from "@/lib/hrDirectFetch";
import { HR_OPERATIONAL_WIPED_EVENT } from "@/lib/systemDataBackup";
import { ERP_GOOGLE_PAYROLL_EVENT } from "@/lib/googlePayrollStorage";
import { ensureEmployeesFromPayrollRows } from "@/lib/payrollEmployeeEnsure";
import {
  currentPeriodKey,
  loadPayroll,
  loadStoredPayrollRows,
  payrollPeriodTotals,
  payrollPeriodJournalBreakdown,
  recomputeNet,
  savePayroll,
  isPayrollRestoreGuarded,
  isPayrollLocalEditFresh,
  dedupePayrollRowsByEmployee,
  syncPayrollFromHr,
  ERP_PAYROLL_CHANGED_EVENT,
  subscribePayrollLive,
  type PayrollStoredRow,
} from "@/lib/payrollStorage";
import {
  PAYROLL_STATUS_LABEL,
  isPayrollLocked,
  loadCommissions,
  loadPayrollRun,
  savePayrollRun,
  settleDebtPeriod,
  transitionPayrollRun,
  type PayrollRunStatus,
} from "@/lib/payrollIslamStorage";
import { fmtMoney, n, parsePeriodKey, periodKeyOf } from "@/lib/islamPayrollEngine";
import { createPayrollJournal } from "@/lib/journalEntries";
import { IslamSalarySheet } from "@/components/hr/IslamPayrollSheets";
import { linkPayrollRowToEmployee, payslipRowForEmployee } from "@/lib/payrollEmployeeSync";
import { EmployeeStatement, SalaryPayslips } from "@/components/hr/IslamPayslips";
import { EmployeeAdvancesCard, AdminAdvanceInbox } from "@/components/hr/EmployeeAdvancesCard";
import { EmployeeSalaryLedgerCard } from "@/components/hr/EmployeeSalaryLedgerCard";
import { EmployeeSheetColumnsCard } from "@/components/hr/EmployeeSheetColumnsCard";
import { PayrollCustomItemsPanel, PayrollSettingsPanel } from "@/components/hr/PayrollAdminPanels";
import { PayrollSubnav } from "@/components/hr/PayrollSubnav";
import { useErpSingleton } from "@/lib/db/queries";

const AR_MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];

export default function PayrollPage() {
  const location = useLocation();
  const { isEmployeePortal, employeeId, displayEmail, employeeName, hrStaffName, isAdmin } = useAuth();
  const actor = employeeName || hrStaffName || displayEmail || "user";
  const now = new Date();
  const initial = parsePeriodKey(currentPeriodKey());
  const [month, setMonth] = useState(initial.monthIndex0);
  const [year, setYear] = useState(initial.year);
  const periodKey = periodKeyOf(year, month);
  const payrollRuns = useErpSingleton<Record<string, { rows?: PayrollStoredRow[]; status?: string }>>("erp_payroll_runs_v1");
  const [payroll, setPayroll] = useState<PayrollStoredRow[]>(() => loadPayroll(periodKey));
  const [status, setStatus] = useState<PayrollRunStatus>(() => loadPayrollRun(periodKey)?.status || "draft");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [jobFilter, setJobFilter] = useState("");
  const [employeeFilter, setEmployeeFilter] = useState("");
  const [tab, setTab] = useState("sheet");
  const lastSavedRef = useRef("");
  const dirtyRef = useRef(false);
  useHrServerRefresh(!isEmployeePortal);

  const reload = (key = periodKey, fromStorageOnly = false) => {
    const next =
      isEmployeePortal || fromStorageOnly ? loadStoredPayrollRows(key) : loadPayroll(key);
    dirtyRef.current = false;
    lastSavedRef.current = next.map((r) => r.id).join("|");
    setPayroll(next);
    setStatus(loadPayrollRun(key)?.status || "draft");
  };

  useEffect(() => {
    if (payrollRuns.data) reload(periodKey, true);
  }, [payrollRuns.data, periodKey]);

  useEffect(() => {
    reload(periodKey);
    let timer: ReturnType<typeof setTimeout> | null = null;
    const refresh = (event?: Event, immediate = false) => {
      const eventType = event instanceof Event ? event.type : "";
      const wiped = eventType === HR_OPERATIONAL_WIPED_EVENT;
      if (!wiped && (dirtyRef.current || isPayrollRestoreGuarded())) return;
      const fromPayrollWrite =
        immediate || wiped || eventType === ERP_PAYROLL_CHANGED_EVENT || eventType === ERP_GOOGLE_PAYROLL_EVENT;
      if (!wiped && isPayrollLocalEditFresh() && !fromPayrollWrite) return;
      if (!wiped && !isEmployeePortal) {
        const el = document.activeElement;
        if (el instanceof HTMLElement && el.closest(".jexcel, .payroll-spreadsheet, .payroll-sheet-chrome, [role='dialog']")) return;
      }
      if (event instanceof StorageEvent && event.key && !event.key.startsWith("erp_payroll")) return;
      if (timer) clearTimeout(timer);
      const storageOnly = isEmployeePortal;
      if (immediate) {
        reload(periodKey, storageOnly);
        return;
      }
      timer = setTimeout(() => reload(periodKey, storageOnly), 80);
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    window.addEventListener(ERP_CLOUD_SYNC_EVENT, refresh);
    window.addEventListener(ERP_PAYROLL_CHANGED_EVENT, refresh);
    window.addEventListener(ERP_GOOGLE_PAYROLL_EVENT, refresh);
    window.addEventListener(HR_OPERATIONAL_WIPED_EVENT, refresh);
    window.addEventListener("storage", refresh);
    document.addEventListener("visibilitychange", onVisible);
    const unsubLive = subscribePayrollLive(() => refresh(undefined, true));
    return () => {
      if (timer) clearTimeout(timer);
      window.removeEventListener(ERP_CLOUD_SYNC_EVENT, refresh);
      window.removeEventListener(ERP_PAYROLL_CHANGED_EVENT, refresh);
      window.removeEventListener(ERP_GOOGLE_PAYROLL_EVENT, refresh);
      window.removeEventListener(HR_OPERATIONAL_WIPED_EVENT, refresh);
      window.removeEventListener("storage", refresh);
      document.removeEventListener("visibilitychange", onVisible);
      unsubLive();
    };
  }, [location.pathname, periodKey, isEmployeePortal]);

  useEffect(() => {
    if (isEmployeePortal || !dirtyRef.current) return;
    if (isPayrollLocked(status) || isPayrollRestoreGuarded()) return;
    const frame = window.requestAnimationFrame(() => {
      dirtyRef.current = false;
      savePayroll(payroll, periodKey);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [payroll, isEmployeePortal, status, periodKey]);

  const locked = isPayrollLocked(status);
  const canEdit = !isEmployeePortal && !locked;

  const visiblePayroll = useMemo(() => {
    let rows = payroll;
    if (isEmployeePortal && employeeId) {
      const mine = payslipRowForEmployee(employeeId, periodKey);
      rows = mine ? [mine] : [];
    }
    if (search.trim()) {
      const q = search.trim();
      rows = rows.filter((r) => (r.name + r.code + r.id).includes(q));
    }
    if (jobFilter) rows = rows.filter((r) => r.jobTitle === jobFilter);
    if (employeeFilter) rows = rows.filter((r) => r.id === employeeFilter);
    return rows;
  }, [payroll, isEmployeePortal, employeeId, periodKey, search, jobFilter, employeeFilter]);

  const jobs = useMemo(() => [...new Set(payroll.map((r) => r.jobTitle).filter(Boolean))] as string[], [payroll]);
  const monthLabel = AR_MONTHS[month] || "";
  const selected = visiblePayroll.find((r) => r.id === selectedId) || visiblePayroll[0];
  const payslipRow = useMemo(() => {
    if (isEmployeePortal && employeeId) return payslipRowForEmployee(employeeId, periodKey);
    if (selected) {
      const emp = selected.id;
      return payslipRowForEmployee(emp, periodKey) || selected;
    }
    return undefined;
  }, [selected, isEmployeePortal, employeeId, periodKey, payroll]);
  const totals = payrollPeriodTotals(visiblePayroll);
  const journalTotals = payrollPeriodJournalBreakdown(visiblePayroll);
  const taxTotal = visiblePayroll.reduce((s, r) => s + n(r.monthlyIncomeTax), 0);
  const siTotal = visiblePayroll.reduce((s, r) => s + n(r.companyInsurance), 0);
  const extraTotal = visiblePayroll.reduce((s, r) => s + n(r.totalExtra), 0);
  const commissionOfSelected = selected ? n(loadCommissions(periodKey).find((c) => c.id === selected.id)?.net) : 0;

  const changeStatus = (next: PayrollRunStatus) => {
    try {
      const run = transitionPayrollRun(periodKey, next, actor);
      if (next === "approved" || next === "paid") {
        payroll.forEach((r) => settleDebtPeriod(r.id, periodKey, n(r.debtRepayment), r.name));
      }
      setStatus(run.status);
      if (next === "approved") toast.success("اعتُمد الكشف وجُمدت إعدادات الفترة");
      else toast.success(`حالة الكشف: ${PAYROLL_STATUS_LABEL[next]}`);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const payFromBank = () => {
    if (status !== "approved") {
      toast.error("يجب اعتماد الكشف قبل الصرف من الخزينة");
      return;
    }
    if (totals.grossTotal <= 0) {
      toast.error("لا توجد مرتبات لصرفها");
      return;
    }
    try {
      const run = transitionPayrollRun(periodKey, "paid", actor, "صرف من البنك");
      createPayrollJournal({
        periodKey,
        grossTotal: journalTotals.grossTotal,
        netTotal: journalTotals.netTotal,
        tax: journalTotals.tax,
        employeeSi: journalTotals.employeeSi,
        companySi: journalTotals.companySi,
        martyrs: journalTotals.martyrs,
        payFrom: "bank",
      });
      payroll.forEach((r) => {
        settleDebtPeriod(r.id, periodKey, n(r.debtRepayment), r.name);
      });
      savePayrollRun({ ...run, journalRef: `PAYROLL-${periodKey}` });
      setStatus("paid");
      toast.success(`تم صرف المرتبات: صافي ${totals.netTotal.toLocaleString("ar-EG")} ج.م`);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const accrue = () => {
    if (status !== "approved" && status !== "paid") {
      toast.error("التسميع المحاسبي بعد الاعتماد");
      return;
    }
    try {
      createPayrollJournal({
        periodKey,
        grossTotal: journalTotals.grossTotal,
        netTotal: journalTotals.netTotal,
        tax: journalTotals.tax,
        employeeSi: journalTotals.employeeSi,
        companySi: journalTotals.companySi,
        martyrs: journalTotals.martyrs,
        payFrom: "accrual",
      });
      toast.success("تم تسميع الاستحقاق على الرواتب والتأمينات والضريبة");
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  if (!isEmployeePortal) return <Navigate to="/hr/payroll-2" replace />;

  return (
    <div className="space-y-5">
      <PageHeader
        title="راتبي"
        subtitle={undefined}
        onPrint={() =>
          printTable({
            title: `كشف المرتبات ${monthLabel} ${year}`,
            columns: [
              { key: "code", label: "الكود" },
              { key: "name", label: "الاسم" },
              { key: "jobTitle", label: "الوظيفة" },
              { key: "totalSalaryAllowances", label: "المستحق" },
              { key: "totalDeductedPlusExtra", label: "المستقطع" },
              { key: "net", label: "الصافي المنصرف" },
            ],
            data: visiblePayroll,
          })
        }
      />
      {!isEmployeePortal ? <PayrollSubnav /> : null}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi label="إجمالي المستحق" value={fmtMoney(totals.grossTotal)} />
        <Kpi label="الصافي المنصرف" value={fmtMoney(totals.netTotal)} accent />
        <Kpi label="الإضافي" value={fmtMoney(extraTotal)} />
        <Kpi label="ضريبة + تأمينات شركة" value={`${fmtMoney(taxTotal)} / ${fmtMoney(siTotal)}`} />
      </div>

      <div className="flex flex-wrap items-end gap-3 rounded-xl border bg-card p-3">
        <div>
          <Label className="text-xs">الشهر</Label>
          <select className="flex h-9 w-32 rounded-md border bg-background px-2 text-sm" value={month} onChange={(e) => setMonth(Number(e.target.value))}>
            {AR_MONTHS.map((label, i) => (
              <option key={label} value={i}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <Label className="text-xs">السنة</Label>
          <Input className="w-24" type="number" value={year} onChange={(e) => setYear(Number(e.target.value) || year)} />
        </div>
        <div>
          <Label className="text-xs">بحث بالكود أو الاسم</Label>
          <Input className="w-40" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <div>
          <Label className="text-xs">الموظف</Label>
          <select className="flex h-9 w-40 rounded-md border bg-background px-2 text-sm" value={employeeFilter} onChange={(e) => setEmployeeFilter(e.target.value)}>
            <option value="">الكل</option>
            {payroll.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <Label className="text-xs">الوظيفة</Label>
          <select className="flex h-9 w-36 rounded-md border bg-background px-2 text-sm" value={jobFilter} onChange={(e) => setJobFilter(e.target.value)}>
            <option value="">الكل</option>
            {jobs.map((j) => (
              <option key={j} value={j}>
                {j}
              </option>
            ))}
          </select>
        </div>
        <Badge variant={status === "paid" ? "default" : "secondary"}>{PAYROLL_STATUS_LABEL[status]}</Badge>
        {!isEmployeePortal ? (
          <div className="mr-auto flex flex-wrap gap-2">
            {canEdit ? (
              <>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setPayroll(syncPayrollFromHr(periodKey));
                    toast.success("تمت مزامنة الحضور والمديونية والحوافز والجزاءات");
                  }}
                >
                  <RefreshCw className="ml-1 h-4 w-4" />
                  مزامنة حضور ومديونية وحوافز
                </Button>
              </>
            ) : null}
            {status === "draft" ? <Button size="sm" onClick={() => changeStatus("review")}>إرسال للمراجعة</Button> : null}
            {status === "review" ? (
              <>
                <Button size="sm" variant="outline" onClick={() => changeStatus("draft")}>
                  إعادة لمسودة
                </Button>
                <Button size="sm" onClick={() => changeStatus("approved")}>
                  اعتماد
                </Button>
              </>
            ) : null}
            {status === "approved" || status === "paid" ? (
              <Button size="sm" variant="outline" onClick={accrue}>
                تسميع استحقاق
              </Button>
            ) : null}
            {isAdmin && (status === "approved" || status === "paid") ? (
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  const lockedLabel = status === "paid" ? "المصروف" : "المعتمد";
                  if (!window.confirm(`إعادة فتح الكشف ${lockedLabel} للتعديل؟`)) return;
                  changeStatus("review");
                }}
              >
                إعادة فتح للتعديل
              </Button>
            ) : null}
            {status === "approved" ? (
              <Button size="sm" onClick={payFromBank}>
                <Wallet className="ml-1 h-4 w-4" />
                صرف المرتبات
              </Button>
            ) : null}
            {status === "draft" || status === "review" ? (
              <Button size="sm" variant="ghost" onClick={() => changeStatus("cancelled")}>
                إلغاء
              </Button>
            ) : null}
            {status === "cancelled" ? <Button size="sm" onClick={() => changeStatus("draft")}>إعادة فتح</Button> : null}
          </div>
        ) : null}
      </div>

      <Tabs value={tab} onValueChange={setTab} dir="rtl">
        <TabsList className="flex h-auto flex-wrap">
          <TabsTrigger value="sheet">كشف المرتبات</TabsTrigger>
          {!isEmployeePortal ? <TabsTrigger value="settings">الإعدادات</TabsTrigger> : null}
          {!isEmployeePortal ? <TabsTrigger value="items">بنود مخصصة</TabsTrigger> : null}
        </TabsList>
        <TabsContent value="sheet" className="space-y-4">
          {isEmployeePortal ? (
            <>
              {employeeId ? (
                <>
                  <EmployeeSalaryLedgerCard employeeId={employeeId} periodKey={periodKey} />
                  <EmployeeSheetColumnsCard employeeId={employeeId} periodKey={periodKey} />
                </>
              ) : null}
              {payslipRow ? (
                <SalaryPayslips row={payslipRow} monthLabel={monthLabel} year={year} />
              ) : (
                <p className="text-sm text-muted-foreground">لا يوجد كشف مرتبات لك في {monthLabel} {year}.</p>
              )}
              {employeeId ? (
                <EmployeeAdvancesCard
                  employeeId={employeeId}
                  employeeName={employeeName || ""}
                  canRequest
                  actor={actor}
                />
              ) : null}
            </>
          ) : (
            <>
              <AdminAdvanceInbox actor={actor} canEdit={canEdit} onApproved={() => reload(periodKey)} />
              <IslamSalarySheet
                rows={visiblePayroll}
                canEdit={canEdit}
                useGrid
                selectedId={selectedId}
                onSelect={setSelectedId}
                monthLabel={monthLabel}
                year={year}
                periodKey={periodKey}
                onSheetReset={() => reload(periodKey)}
                onReplaceRows={(next) => {
                  if (locked) {
                    toast.error("الكشف معتمد — التعديل يُسجَّل بعد إعادة المراجعة");
                    return;
                  }
                  const recomputed = dedupePayrollRowsByEmployee(next.map((r) => recomputeNet(r, periodKey)));
                  dirtyRef.current = false;
                  ensureEmployeesFromPayrollRows(recomputed);
                  savePayroll(recomputed, periodKey);
                  setPayroll(recomputed);
                }}
                onPatch={(id, patch) => {
                  if (locked) {
                    toast.error("الكشف معتمد — التعديل يُسجَّل بعد إعادة المراجعة");
                    return;
                  }
                  setPayroll((prev) => {
                    dirtyRef.current = true;
                    const next = prev.map((r) => (r.id === id ? recomputeNet({ ...r, ...patch }, periodKey) : r));
                    const row = next.find((r) => r.id === id) || next.find((r) => r.code === patch.code);
                    if (row) {
                      ensureEmployeesFromPayrollRows([row]);
                      linkPayrollRowToEmployee(row, patch);
                    }
                    return next;
                  });
                }}
              />
              {payslipRow ? (
                <SalaryPayslips row={payslipRow} monthLabel={monthLabel} year={year} />
              ) : null}
              {selected ? (
                <EmployeeStatement row={selected} monthLabel={monthLabel} year={year} commissionNet={commissionOfSelected} />
              ) : null}
            </>
          )}
        </TabsContent>
        <TabsContent value="settings">
          <PayrollSettingsPanel canEdit={canEdit || (Boolean(isAdmin) && !locked)} onSaved={() => reload(periodKey)} />
        </TabsContent>
        <TabsContent value="items">
          <PayrollCustomItemsPanel canEdit={canEdit} onChanged={() => reload(periodKey)} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function Kpi({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <Card className={accent ? "border-emerald-200 bg-emerald-50/70" : ""}>
      <CardContent className="pt-4">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className="text-xl font-bold tabular-nums">{value}</p>
      </CardContent>
    </Card>
  );
}
