import { useEffect, useMemo, useRef, useState } from "react";
import { Navigate } from "react-router-dom";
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
  googleApiError,
  googleConnectionStatus,
  googleSheetsOpenUrl,
  parseGoogleSpreadsheetId,
  readGooglePayrollSpreadsheet,
} from "@/lib/googlePayrollApi";
import {
  ERP_GOOGLE_PAYROLL_EVENT,
  GOOGLE_PAYROLL_STATUS_LABEL,
  ensureGooglePayrollRun,
  googlePayrollTotals,
  isGooglePayrollLocked,
  isWipedGoogleSpreadsheet,
  loadGooglePayrollRun,
  newerGooglePayrollRun,
  loadGooglePayrollSettings,
  saveGooglePayrollRun,
  transitionGooglePayroll,
  type GooglePayrollRow,
  type GooglePayrollRun,
} from "@/lib/googlePayrollStorage";
import {
  cannotApproveWithFormulaErrors,
  createPeriodGoogleSheet,
  googleSheetNeedsSync,
  importGooglePayrollXlsx,
  installGooglePayrollLiveSync,
  setGooglePayrollFocusPeriod,
  subscribeGooglePayrollLive,
  syncGooglePayrollPeriod,
  triggerGooglePayrollSync,
} from "@/lib/googlePayrollSync";
import { purgeRedSheetRows } from "@/lib/hrEmployeePurge";
import { GOOGLE_SHEET_TEXT_KEYS as TEXT_KEYS, displaySheetCell as displayCell, sheetCellValue as sheetCell } from "@/lib/googlePayrollSheet";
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
  const initial = parsePeriodKey(currentPeriodKey());
  const [month, setMonth] = useState(initial.monthIndex0);
  const [year, setYear] = useState(initial.year);
  const periodKey = periodKeyOf(year, month);
  const monthLabel = AR_MONTHS[month] || "";
  const [run, setRun] = useState<GooglePayrollRun>(() => ensureGooglePayrollRun(periodKey));
  const [busy, setBusy] = useState(false);
  const [connected, setConnected] = useState(loadGooglePayrollSettings().connected);
  const [preview, setPreview] = useState<GoogleSyncPreview | null>(null);
  const [paySource, setPaySource] = useState<"bank" | "cash">("bank");
  const [linkId, setLinkId] = useState("");
  const [lastLog, setLastLog] = useState(() => latestPayrollSyncLog(periodKey));
  const xlsxRef = useRef<HTMLInputElement>(null);
  const [empTick, setEmpTick] = useState(0);
  useHrServerRefresh(!isEmployeePortal);

  const reload = (key = periodKey) => {
    syncMissingEmployeesToGooglePayroll(key);
    setRun(ensureGooglePayrollRun(key));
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
    void googleConnectionStatus().then((s) => setConnected(s.connected));
  }, []);

  useEffect(() => {
    installGooglePayrollLiveSync();
    setGooglePayrollFocusPeriod(periodKey);
    void syncGooglePayrollPeriod(periodKey, actor);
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
  const sheetColumns = useMemo(() => (run.sheetColumns || []).filter((col) => !col.identity), [run.sheetColumns]);
  const redRows = run.redRows || [];
  const locked = isGooglePayrollLocked(run.status);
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

  const createSheet = () =>
    wrap(async () => {
      const settings = loadGooglePayrollSettings();
      await createPeriodGoogleSheet({
        periodKey,
        monthLabel,
        year,
        actor,
        duplicateFromId: settings.templateSpreadsheetId || undefined,
      });
      toast.success("تم إنشاء Google Sheet من ملف الموظفين");
    });

  const linkExisting = () =>
    wrap(async () => {
      const id = parseGoogleSpreadsheetId(linkId);
      if (!id) throw new Error("حط لينك الشيت من Google Sheets أو الـ ID. مثال: https://docs.google.com/spreadsheets/d/XXXX/edit");
      if (isWipedGoogleSpreadsheet(id)) throw new Error("الشيت ده اتمسح من النظام. أنشئ شيت جديد من ملف الموظفين.");
      const gid = Number(/[#&?]gid=(\d+)/.exec(linkId)?.[1]);
      const remote = await readGooglePayrollSpreadsheet(id);
      if (!remote.ok) throw new Error(googleApiError(remote));
      saveGooglePayrollRun({
        ...run,
        status: run.status === "draft" ? "review" : run.status,
        spreadsheetId: id,
        spreadsheetUrl: remote.spreadsheetUrl || googleSheetsOpenUrl(id),
        spreadsheetTitle: remote.title,
        sheetId: Number.isFinite(gid) && gid > 0 ? gid : run.sheetId,
        lastGoogleUpdate: remote.modifiedTime,
        lastSyncAt: new Date().toISOString(),
        syncStatus: "SYNCED",
      });
      await triggerGooglePayrollSync(periodKey, actor);
      toast.success("تم ربط الشيت وتسميع الأرقام فورًا");
    });

  const syncNow = () =>
    wrap(async () => {
      await triggerGooglePayrollSync(periodKey, actor);
      const latest = loadGooglePayrollRun(periodKey);
      if (latest?.syncError) throw new Error(latest.syncError);
      toast.success("اتسمع من الشيت في المرتبات وصفحة الموظفين");
    });

  const purgeRed = () => {
    const names = redRows.map((row) => `${row.name || "—"} (${row.code || row.employeeId})`).join("\n");
    if (!confirm(`حذف نهائي للموظفين دول من السيستم كله ومن الشيت؟ مش هيرجعوا تاني.\n\n${names}`)) return;
    wrap(async () => {
      const result = await purgeRedSheetRows(periodKey);
      const skipped = result.skipped.length ? ` — صفوف ما اتمسحتش من الشيت: ${result.skipped.length} (اتحركت أو اتغير لونها)` : "";
      toast.success(`اتحذف ${result.purged.length} موظف نهائي واتمسح ${result.deleted.length} صف من الشيت${skipped}`);
    });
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
        if (redRows.length) throw new Error("في صفوف حمرا في الشيت — احذفها نهائي الأول أو شيل اللون");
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
      <PageHeader title="رفع شيت المرتبات" subtitle="شيت Google هو المرجع — العواميد والمعادلات بتتقري زي ما هي وتتسمع على الموظفين بالكود" />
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
        {lastLog ? (
          <span className={`text-xs ${lastLog.rejected ? "font-medium text-destructive" : "text-muted-foreground"}`}>
            آخر سجل: {lastLog.action} {lastLog.rejected ? "مرفوض" : ""} — {lastLog.detail || lastLog.source}
          </span>
        ) : null}
      </div>

      <div className="flex flex-wrap gap-2">
        {!run.spreadsheetId ? (
          <>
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
            <Button disabled={busy || !connected} onClick={createSheet}>إنشاء Google Sheet تلقائياً</Button>
            <Input className="min-w-[18rem] flex-1" dir="ltr" placeholder="الصق لينك الشيت أو الـ ID" value={linkId} onChange={(e) => setLinkId(e.target.value)} />
            <Button variant="outline" disabled={busy || !connected} onClick={linkExisting}>ربط Google Sheet موجود</Button>
          </>
        ) : (
          <>
            <Button asChild>
              <a href={run.spreadsheetUrl || googleSheetsOpenUrl(run.spreadsheetId)} target="_blank" rel="noreferrer">
                فتح في Google Sheets
              </a>
            </Button>
            <Button variant="outline" onClick={() => navigator.clipboard.writeText(run.spreadsheetUrl || googleSheetsOpenUrl(run.spreadsheetId!))}>
              نسخ الرابط
            </Button>
            <Button disabled={busy || locked} onClick={syncNow}>مزامنة الآن</Button>
          </>
        )}
      </div>

      {redRows.length ? (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-900">
          <div className="flex-1 space-y-1">
            <p className="font-semibold">في {redRows.length} صف لونه أحمر في الشيت</p>
            <p className="text-xs">{redRows.map((row) => `${row.name || "—"} (${row.code || row.employeeId})`).join(" · ")}</p>
            <p className="text-xs">«حذف نهائي» بيشيلهم من الموظفين والمرتبات والحضور والإجازات والمهام والـ KPI والسلف وحساب الدخول، وبيمسح الصف من الشيت. لو اللون بالغلط شيله من الشيت بدل الحذف.</p>
          </div>
          {isAdmin ? (
            <Button variant="destructive" disabled={busy || run.status === "paid"} onClick={purgeRed}>حذف نهائي</Button>
          ) : (
            <span className="text-xs">الحذف النهائي للأدمن بس</span>
          )}
        </div>
      ) : null}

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
              {redRows.map((row) => (
                <tr key={`red-${row.sheetRow}`} className="border-t bg-red-50 text-red-900">
                  {sheetColumns.map((col, index) => (
                    <td key={col.key} className="whitespace-nowrap p-2">
                      {col.key === "code" ? row.code || row.employeeId : col.key === "name" ? row.name : index === sheetColumns.length - 1 ? "صف أحمر — في انتظار الحذف النهائي" : ""}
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

      <p className="text-xs text-muted-foreground">
        عدّل في Google Sheets: القيم والمعادلات بتتسمع فورًا في المرتبات وصفحات الموظفين. السيستم ما بيكتبش في الشيت غير في عواميده الـ 3 (اللون الأزرق): السلف، وخصومات/إضافات KPI، والصافي النهائي = «معامل حساب الاضافى» − السلف ± KPI. العواميد اللي عنوانها أصفر بتظهر للموظف في حسابه. الموظف الجديد من قسم الموظفين بيتضاف صف تحت آخر صف بنفس المعادلات.
      </p>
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
