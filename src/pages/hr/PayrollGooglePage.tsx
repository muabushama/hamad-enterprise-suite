import { useEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { PageHeader } from "@/components/PageHeader";
import { PayrollSubnav } from "@/components/hr/PayrollSubnav";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { fmtMoney, n, parsePeriodKey, periodKeyOf } from "@/lib/islamPayrollEngine";
import { currentPeriodKey } from "@/lib/payrollStorage";
import { createPayrollJournal } from "@/lib/journalEntries";
import { settleDebtPeriod } from "@/lib/payrollIslamStorage";
import {
  googleConnectionStatus,
  googleSheetsOpenUrl,
  isGoogleAuthError,
  readGooglePayrollSpreadsheet,
} from "@/lib/googlePayrollApi";
import {
  ERP_GOOGLE_PAYROLL_EVENT,
  GOOGLE_PAYROLL_STATUS_LABEL,
  googlePayrollTotals,
  loadGooglePayrollRun,
  newerGooglePayrollRun,
  loadGooglePayrollSettings,
  saveGooglePayrollRun,
  transitionGooglePayroll,
  type GooglePayrollRun,
} from "@/lib/googlePayrollStorage";
import {
  attachRememberedSpreadsheet,
  cannotApproveWithFormulaErrors,
  googleSheetNeedsSync,
  importGooglePayrollXlsx,
  installGooglePayrollLiveSync,
  setGooglePayrollFocusPeriod,
  subscribeGooglePayrollLive,
  syncGooglePayrollPeriod,
  triggerGooglePayrollSync,
  clearGoogleLiveAuthPause,
} from "@/lib/googlePayrollSync";
import {
  GOOGLE_SHEET_TEXT_KEYS as TEXT_KEYS,
  displayGoogleSheetColumns,
  displaySheetCell as displayCell,
  sheetCellValue as sheetCell,
} from "@/lib/googlePayrollSheet";
import type { GoogleSyncPreview } from "@/lib/googlePayrollDiff";
import { ERP_PAYROLL_SYNC_LOG_EVENT, latestPayrollSyncLog } from "@/lib/payrollSyncLog";
import { useHrServerRefresh } from "@/lib/hrDirectFetch";
import { syncMissingEmployeesToGooglePayroll } from "@/lib/payrollEmployeeSync";
import { employeeSystemCode, loadEmployees, ERP_EMPLOYEES_CHANGED_EVENT } from "@/lib/employeesStorage";
import { employeeMatchesPayrollCode } from "@/lib/payrollRowMatch";

const AR_MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];
export default function PayrollGooglePage() {
  const { isEmployeePortal, isAdmin, displayEmail, employeeName, hrStaffName } = useAuth();
  const actor = employeeName || hrStaffName || displayEmail || "user";
  const navigate = useNavigate();
  const initial = parsePeriodKey(currentPeriodKey());
  const [month, setMonth] = useState(initial.monthIndex0);
  const [year, setYear] = useState(initial.year);
  const periodKey = periodKeyOf(year, month);
  const [run, setRun] = useState<GooglePayrollRun>(() => attachRememberedSpreadsheet(periodKey));
  const [busy, setBusy] = useState(false);
  const [connected, setConnected] = useState(loadGooglePayrollSettings().connected);
  const [preview, setPreview] = useState<GoogleSyncPreview | null>(null);
  const [paySource, setPaySource] = useState<"bank" | "cash">("bank");
  const [lastLog, setLastLog] = useState(() => latestPayrollSyncLog(periodKey));
  const xlsxRef = useRef<HTMLInputElement>(null);
  const [empTick, setEmpTick] = useState(0);
  const [searchParams] = useSearchParams();
  useHrServerRefresh(!isEmployeePortal);

  const reload = (key = periodKey) => {
    syncMissingEmployeesToGooglePayroll(key);
    setRun(attachRememberedSpreadsheet(key));
  };

  useEffect(() => {
    reload(periodKey);
    // المستمع بيقرا بس — الكتابة جوه الحدث كانت بتعمل استدعاء لا نهائي
    const refresh = () => {
      const loaded = loadGooglePayrollRun(periodKey);
      if (!loaded) return;
      setRun((prev) => (prev.periodKey !== periodKey ? loaded : newerGooglePayrollRun(prev, loaded) || loaded));
    };
    window.addEventListener(ERP_GOOGLE_PAYROLL_EVENT, refresh);
    const bumpEmployees = () => setEmpTick((t) => t + 1);
    window.addEventListener(ERP_EMPLOYEES_CHANGED_EVENT, bumpEmployees);
    const refreshLog = () => setLastLog(latestPayrollSyncLog(periodKey));
    refreshLog();
    window.addEventListener(ERP_PAYROLL_SYNC_LOG_EVENT, refreshLog);
    return () => {
      window.removeEventListener(ERP_GOOGLE_PAYROLL_EVENT, refresh);
      window.removeEventListener(ERP_EMPLOYEES_CHANGED_EVENT, bumpEmployees);
      window.removeEventListener(ERP_PAYROLL_SYNC_LOG_EVENT, refreshLog);
    };
  }, [periodKey]);

  useEffect(() => {
    void googleConnectionStatus().then((s) => {
      setConnected(s.connected);
      if (s.connected) clearGoogleLiveAuthPause();
    });
    const flag = searchParams.get("google");
    if (flag === "ok" || flag === "error") {
      navigate(`/hr/google-sheets?google=${flag}`, { replace: true });
    }
  }, []);

  useEffect(() => {
    installGooglePayrollLiveSync();
    setGooglePayrollFocusPeriod(periodKey);
    const linked = attachRememberedSpreadsheet(periodKey);
    setRun(linked);
    void (linked.spreadsheetId ? triggerGooglePayrollSync(periodKey, actor) : syncGooglePayrollPeriod(periodKey, actor));
    const stop = subscribeGooglePayrollLive((event) => {
      if (event.periodKey !== periodKey) return;
      if (event.run) setRun(event.run);
      if (event.preview?.changes.length) setPreview(event.preview);
    });
    return () => {
      stop();
      setGooglePayrollFocusPeriod("");
    };
  }, [periodKey, actor]);

  const totals = useMemo(() => googlePayrollTotals(run.rows), [run.rows]);
  const employees = useMemo(() => loadEmployees([]), [run.rows, empTick]);
  const sheetColumns = useMemo(() => displayGoogleSheetColumns(run), [run]);
  const displayCode = (row: GooglePayrollRun["rows"][number]) => {
    const emp =
      employees.find((item) => item.id === row.employeeId || item.id === row.id) ||
      employees.find((item) => employeeMatchesPayrollCode(item, row.code));
    return employeeSystemCode(emp) || row.employeeId || row.code;
  };

  if (isEmployeePortal) return <Navigate to="/hr/payroll" replace />;

  const wrap = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
      reload(periodKey);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const uploadXlsx = (file: File) =>
    wrap(async () => {
      const result = await importGooglePayrollXlsx(periodKey, await file.arrayBuffer(), actor);
      setPreview(result.preview);
      toast.success(`تم رفع الشيت وتسميع ${result.run.rows.length} موظف في المرتبات 1 والموظفين`);
    });

  const changeStatus = (next: GooglePayrollRun["status"]) =>
    wrap(async () => {
      if (next === "approved") {
        if (!run.spreadsheetId) throw new Error("اربط Google Sheet أولاً");
        if (cannotApproveWithFormulaErrors(run.rows)) throw new Error("توجد أخطاء معادلات في الشيت");
        const remote = await readGooglePayrollSpreadsheet(run.spreadsheetId, run.sheetTab, run.sheetId);
        if (remote.ok && googleSheetNeedsSync(run, remote.modifiedTime)) {
          throw new Error("يوجد تعديلات جديدة في Google Sheets لم تتم مزامنتها");
        }
        const current = transitionGooglePayroll(periodKey, "approved", actor, "اعتماد كشف 2");
        saveGooglePayrollRun({ ...current, journalRef: `PAYROLL2-${periodKey}` });
        createPayrollJournal({
          periodKey,
          grossTotal: totals.totalGross,
          netTotal: totals.totalNet,
          tax: totals.totalTaxes,
          employeeSi: totals.totalInsurance,
          martyrs: run.rows.reduce((s, r) => s + n(r.martyrsWage), 0),
          payFrom: "accrual",
          reference: `PAYROLL2-${periodKey}`,
        });
        toast.success("اعتُمد كشف رفع شيت المرتبات وتم تسميع الاستحقاق");
        return;
      }
      if (next === "paid") {
        if (run.status !== "approved") throw new Error("يجب الاعتماد قبل الصرف");
        const paidRows = run.rows.map((r) => ({
          ...r,
          paymentStatus: "Paid",
          paidAmount: r.net,
          remainingAmount: "0",
        }));
        const paid = transitionGooglePayroll(periodKey, "paid", actor, `صرف من ${paySource}`);
        saveGooglePayrollRun({
          ...paid,
          rows: paidRows,
          journalRef: `PAYROLL2-${periodKey}`,
        });
        createPayrollJournal({
          periodKey,
          grossTotal: totals.totalGross,
          netTotal: totals.totalNet,
          tax: totals.totalTaxes,
          employeeSi: totals.totalInsurance,
          martyrs: run.rows.reduce((s, r) => s + n(r.martyrsWage), 0),
          payFrom: paySource,
          reference: `PAYROLL2-${periodKey}`,
        });
        paidRows.forEach((r) => settleDebtPeriod(r.employeeId, periodKey, n(r.debtRepayment), r.name));
        toast.success("تم صرف المرتبات من النظام");
        return;
      }
      transitionGooglePayroll(periodKey, next, actor);
      toast.success(`الحالة: ${GOOGLE_PAYROLL_STATUS_LABEL[next]}`);
    });

  return (
    <div className="space-y-5">
      <PageHeader title="رفع شيت Excel للمرتبات والموظفين" subtitle="الشيت الكامل يظهر هنا بنفس عواميد Google — الربط من صفحة Google Sheet" />
      <PayrollSubnav />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi label="المستحق" value={fmtMoney(totals.totalGross)} />
        <Kpi label="الصافي" value={fmtMoney(totals.totalNet)} accent />
        <Kpi label="الضرائب + التأمين" value={`${fmtMoney(totals.totalTaxes)} / ${fmtMoney(totals.totalInsurance)}`} />
        <Kpi label="السلف" value={fmtMoney(totals.totalAdvances)} />
      </div>

      <div className="flex flex-wrap items-end gap-3 rounded-xl border bg-card p-3">
        <div>
          <Label className="text-xs">الشهر</Label>
          <select className="flex h-9 w-32 rounded-md border bg-background px-2 text-sm" value={month} onChange={(e) => setMonth(Number(e.target.value))}>
            {AR_MONTHS.map((label, i) => (
              <option key={label} value={i}>{label}</option>
            ))}
          </select>
        </div>
        <div>
          <Label className="text-xs">السنة</Label>
          <Input className="w-24" type="number" value={year} onChange={(e) => setYear(Number(e.target.value) || year)} />
        </div>
        <Badge>{GOOGLE_PAYROLL_STATUS_LABEL[run.status === "draft" ? "review" : run.status]}</Badge>
        <Badge variant={connected ? "default" : "secondary"}>{connected ? "Google متصل ✓" : "Google غير مربوط"}</Badge>
        <Badge variant="outline">{run.spreadsheetId ? (run.syncStatus === "PENDING" ? "جاري التسميع" : run.syncStatus) : "بانتظار الربط"}</Badge>
        {run.lastSyncAt ? <span className="text-xs text-muted-foreground">آخر تسميع: {new Date(run.lastSyncAt).toLocaleString("ar-EG")}</span> : null}
        {run.syncError ? <span className="text-xs font-medium text-destructive">تعذر التسميع: {run.syncError}</span> : null}
        {isGoogleAuthError(run.syncError) || !connected ? (
          <Button size="sm" variant="outline" asChild>
            <Link to="/hr/google-sheets">ربط Google Sheet</Link>
          </Button>
        ) : null}
        {lastLog ? (
          <span className={`text-xs ${lastLog.rejected ? "font-medium text-destructive" : "text-muted-foreground"}`}>
            آخر سجل: {lastLog.action} {lastLog.rejected ? "مرفوض" : ""} — {lastLog.detail || lastLog.source}
          </span>
        ) : null}
      </div>

      <div className="flex flex-wrap gap-2">
        <input
          ref={xlsxRef}
          type="file"
          accept=".xlsx,.xls"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void uploadXlsx(file);
            e.target.value = "";
          }}
        />
        <Button variant="outline" disabled={busy || run.status === "paid"} onClick={() => xlsxRef.current?.click()}>
          رفع شيت Excel
        </Button>
        {run.spreadsheetId ? (
          <>
            <Button variant="outline" asChild>
              <a href={run.spreadsheetUrl || googleSheetsOpenUrl(run.spreadsheetId)} target="_blank" rel="noreferrer">
                فتح الشيت المربوط
              </a>
            </Button>
            <Button disabled={busy} onClick={() => wrap(async () => {
              await triggerGooglePayrollSync(periodKey, actor);
              const latest = loadGooglePayrollRun(periodKey);
              if (latest?.syncError) throw new Error(latest.syncError);
              toast.success("اتسمع الشيت الكامل");
            })}>
              مزامنة الشيت
            </Button>
          </>
        ) : (
          <Button variant="outline" asChild>
            <Link to="/hr/google-sheets">ربط Google Sheet</Link>
          </Button>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        {run.status === "draft" || run.status === "review" ? (
          <Button size="sm" disabled={busy} onClick={() => changeStatus("approved")}>اعتماد المرتبات</Button>
        ) : null}
        {run.status === "approved" ? (
          <>
            <select className="flex h-9 rounded-md border bg-background px-2 text-sm" value={paySource} onChange={(e) => setPaySource(e.target.value as "bank" | "cash")}>
              <option value="bank">بنك</option>
              <option value="cash">خزنة</option>
            </select>
            <Button size="sm" disabled={busy} onClick={() => changeStatus("paid")}>صرف المرتبات</Button>
            {isAdmin ? <Button size="sm" variant="outline" onClick={() => changeStatus("review")}>إعادة فتح للتعديل</Button> : null}
          </>
        ) : null}
      </div>

      {preview ? (
        <Card>
          <CardContent className="pt-4 text-sm">
            <p>موظفين معدلين: {preview.modifiedEmployees} — صفوف جديدة: {preview.addedRows} — محذوفة من الكشف: {preview.removedRows}</p>
            <p>رواتب: {preview.salaryChanges} — مكافآت: {preview.bonusChanges} — خصومات: {preview.deductionChanges}</p>
            {preview.formulaErrors.length ? <p className="text-destructive">أخطاء معادلات: {preview.formulaErrors.join(" | ")}</p> : null}
          </CardContent>
        </Card>
      ) : null}

      {sheetColumns.length ? (
        <div className="overflow-auto rounded-xl border">
          <table className="w-max min-w-full text-sm">
            <thead className="bg-muted/50">
              <tr>
                {sheetColumns.map((col) => (
                  <th
                    key={col.key}
                    title={col.isYellow ? "عنوان أصفر — بيظهر للموظف في حسابه" : col.system ? "عمود السيستم — السيستم بس اللي بيكتب فيه" : undefined}
                    className={`whitespace-nowrap p-2 text-right align-bottom ${col.isYellow ? "bg-yellow-100 text-yellow-900" : ""} ${col.system ? "bg-sky-100 text-sky-900" : ""}`}
                  >
                    <span className="block text-[10px] font-normal text-muted-foreground">{col.letter}</span>
                    {col.header || col.key}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {run.rows.map((row) => (
                <tr key={row.payrollRowId || row.employeeId} className="border-t">
                  {sheetColumns.map((col) => (
                    <td
                      key={col.key}
                      className={`whitespace-nowrap p-2 ${TEXT_KEYS.has(col.key) ? "" : "tabular-nums"} ${col.system ? "bg-sky-50/60" : ""} ${col.key === "net" || col.key === "sys_final_net" ? "font-semibold" : ""}`}
                    >
                      {col.key === "code" ? displayCode(row) : displayCell(sheetCell(row, col.key), col.key)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="overflow-auto rounded-xl border">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="bg-muted/50">
              <tr>
                <th className="p-2 text-right">الكود</th>
                <th className="p-2 text-right">الاسم</th>
                <th className="p-2 text-right">أساسي</th>
                <th className="p-2 text-right">مكافآت</th>
                <th className="p-2 text-right">خصم</th>
                <th className="p-2 text-right">ضريبة</th>
                <th className="p-2 text-right">صافي</th>
                <th className="p-2 text-right">صرف</th>
              </tr>
            </thead>
            <tbody>
              {run.rows.map((row) => (
                <tr key={row.payrollRowId} className="border-t">
                  <td className="p-2">{displayCode(row)}</td>
                  <td className="p-2">{row.name}</td>
                  <td className="p-2 tabular-nums">{row.baseSalary}</td>
                  <td className="p-2 tabular-nums">{row.bonuses}</td>
                  <td className="p-2 tabular-nums">{row.totalDeductedPlusExtra}</td>
                  <td className="p-2 tabular-nums">{row.monthlyIncomeTax}</td>
                  <td className="p-2 tabular-nums font-semibold">{row.net}</td>
                  <td className="p-2">{!row.paymentStatus || row.paymentStatus === "مسودة" ? "غير مصروف" : row.paymentStatus}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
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
