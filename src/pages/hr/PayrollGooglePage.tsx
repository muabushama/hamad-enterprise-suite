import { useEffect, useMemo, useRef, useState } from "react";
import { Navigate } from "react-router-dom";
import { PageHeader } from "@/components/PageHeader";
import { PayrollSubnav } from "@/components/hr/PayrollSubnav";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { fmtMoney, n, parsePeriodKey, periodKeyOf } from "@/lib/islamPayrollEngine";
import { currentPeriodKey } from "@/lib/payrollStorage";
import { createPayrollJournal } from "@/lib/journalEntries";
import { settleDebtPeriod } from "@/lib/payrollIslamStorage";
import { googleConnectionStatus, googleSheetsOpenUrl, parseGoogleSpreadsheetId, readGooglePayrollSpreadsheet } from "@/lib/googlePayrollApi";
import {
  ERP_GOOGLE_PAYROLL_EVENT,
  GOOGLE_PAYROLL_STATUS_LABEL,
  ensureGooglePayrollRun,
  googlePayrollTotals,
  isGooglePayrollLocked,
  loadGooglePayrollRun,
  newerGooglePayrollRun,
  loadGooglePayrollSettings,
  saveGooglePayrollRun,
  transitionGooglePayroll,
  type GooglePayrollRun,
} from "@/lib/googlePayrollStorage";
import {
  cannotApproveWithFormulaErrors,
  createPeriodGoogleSheet,
  googleSheetNeedsSync,
  importGooglePayrollXlsx,
  installGooglePayrollLiveSync,
  pullGooglePayroll,
  pushGooglePayroll,
  setGooglePayrollFocusPeriod,
  subscribeGooglePayrollLive,
  syncGooglePayrollPeriod,
  triggerGooglePayrollSync,
  twoWayGooglePayroll,
} from "@/lib/googlePayrollSync";
import type { GoogleFieldChange, GoogleSyncPreview } from "@/lib/googlePayrollDiff";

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
  const [conflicts, setConflicts] = useState<GoogleFieldChange[]>([]);
  const [choices, setChoices] = useState<Record<string, "system" | "google" | "ignore">>({});
  const [paySource, setPaySource] = useState<"bank" | "cash">("bank");
  const [linkId, setLinkId] = useState("");
  const xlsxRef = useRef<HTMLInputElement>(null);

  const reload = (key = periodKey) => setRun(ensureGooglePayrollRun(key));

  useEffect(() => {
    reload(periodKey);
    // المستمع بيقرا بس — الكتابة جوه الحدث كانت بتعمل استدعاء لا نهائي
    const refresh = () => {
      const loaded = loadGooglePayrollRun(periodKey);
      if (!loaded) return;
      setRun((prev) => (prev.periodKey !== periodKey ? loaded : newerGooglePayrollRun(prev, loaded) || loaded));
    };
    window.addEventListener(ERP_GOOGLE_PAYROLL_EVENT, refresh);
    return () => window.removeEventListener(ERP_GOOGLE_PAYROLL_EVENT, refresh);
  }, [periodKey]);

  useEffect(() => {
    void googleConnectionStatus().then((s) => setConnected(s.connected));
  }, []);

  useEffect(() => {
    installGooglePayrollLiveSync();
    setGooglePayrollFocusPeriod(periodKey);
    void syncGooglePayrollPeriod(periodKey, actor, { force: true });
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

  if (isEmployeePortal) return <Navigate to="/hr/payroll" replace />;

  const totals = useMemo(() => googlePayrollTotals(run.rows), [run.rows]);
  const locked = isGooglePayrollLocked(run.status);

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
      await triggerGooglePayrollSync(periodKey, actor);
      toast.success("تم إنشاء Google Sheet — أي حفظ فيه بيتسمع هنا فورًا");
    });

  const linkExisting = () =>
    wrap(async () => {
      const id = parseGoogleSpreadsheetId(linkId);
      if (!id) throw new Error("حط لينك الشيت من Google Sheets أو الـ ID. مثال: https://docs.google.com/spreadsheets/d/XXXX/edit");
      const remote = await readGooglePayrollSpreadsheet(id);
      if (!remote.ok) throw new Error(remote.error);
      saveGooglePayrollRun({
        ...run,
        status: run.status === "draft" ? "review" : run.status,
        spreadsheetId: id,
        spreadsheetUrl: remote.spreadsheetUrl || googleSheetsOpenUrl(id),
        spreadsheetTitle: remote.title,
        lastGoogleUpdate: remote.modifiedTime,
        lastSyncAt: new Date().toISOString(),
        syncStatus: "SYNCED",
      });
      await triggerGooglePayrollSync(periodKey, actor);
      toast.success("تم ربط الشيت وتسميع الأرقام فورًا");
    });

  const syncNow = () =>
    wrap(async () => {
      const result = await twoWayGooglePayroll(periodKey, actor);
      setPreview(result.preview);
      setConflicts(result.conflicts);
      if (result.conflicts.length && !result.applied) {
        toast.message("يوجد تعارض — اختر القيمة قبل التطبيق");
        return;
      }
      toast.success("تمت المزامنة في المرتبات 1 و 2");
    });

  const applyConflicts = () =>
    wrap(async () => {
      await pullGooglePayroll(periodKey, actor, { apply: true, choices });
      setConflicts([]);
      setPreview(null);
      toast.success("تم تطبيق اختيارات التعارض");
    });

  const forcePush = () => {
    if (!confirm("استبدال Google Sheet ببيانات النظام؟")) return;
    wrap(async () => {
      await pushGooglePayroll(periodKey, actor, true);
      toast.success("تم الرفع الإجباري");
    });
  };

  const forcePull = () => {
    if (!confirm("اعتماد بيانات Google Sheet في المرتبات 1 و 2؟")) return;
    wrap(async () => {
      const result = await pullGooglePayroll(periodKey, actor, { apply: true, force: true, preferGoogle: true });
      setPreview(result.preview);
      toast.success("اتسمع شيت Google في المرتبات 1 و 2");
    });
  };

  const uploadXlsx = (file: File) =>
    wrap(async () => {
      const result = await importGooglePayrollXlsx(periodKey, await file.arrayBuffer(), actor);
      setPreview(result.preview);
      await triggerGooglePayrollSync(periodKey, actor);
      toast.success(`تم رفع الشيت وتسميع ${result.run.rows.length} موظف في المرتبات 1 و 2`);
    });

  const changeStatus = (next: GooglePayrollRun["status"]) =>
    wrap(async () => {
      if (next === "approved") {
        if (!run.spreadsheetId) throw new Error("اربط Google Sheet أولاً");
        if (cannotApproveWithFormulaErrors(run.rows)) throw new Error("توجد أخطاء معادلات في الشيت");
        if (run.spreadsheetId) {
          const remote = await readGooglePayrollSpreadsheet(run.spreadsheetId);
          if (remote.ok && googleSheetNeedsSync(run, remote.modifiedTime)) {
            throw new Error("يوجد تعديلات جديدة في Google Sheets لم تتم مزامنتها");
          }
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
        if (run.spreadsheetId) await pushGooglePayroll(periodKey, actor, true);
        toast.success("تم صرف المرتبات من النظام وتحديث الشيت");
        return;
      }
      transitionGooglePayroll(periodKey, next, actor);
      toast.success(`الحالة: ${GOOGLE_PAYROLL_STATUS_LABEL[next]}`);
    });

  return (
    <div className="space-y-5">
      <PageHeader title="رفع شيت المرتبات" subtitle="ارفع شيت Excel أو اربط Google — البيانات تتسمع فورًا على الموظفين بالكود" />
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
        <Button
          variant="outline"
          disabled={busy || run.status === "paid"}
          onClick={() => xlsxRef.current?.click()}
        >
          رفع شيت Excel
        </Button>
        {!run.spreadsheetId ? (
          <>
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
            <Button variant="outline" disabled={busy || locked} onClick={() => wrap(async () => { await pullGooglePayroll(periodKey, actor, { apply: false }).then((r) => { setPreview(r.preview); setConflicts(r.conflicts); toast.message("معاينة التغييرات جاهزة"); }); })}>
              سحب من Google
            </Button>
            <Button variant="outline" disabled={busy || (locked && run.status !== "paid")} onClick={() => wrap(async () => { await pushGooglePayroll(periodKey, actor); toast.success("تم الرفع"); })}>
              رفع إلى Google
            </Button>
            {isAdmin ? (
              <>
                <Button variant="ghost" disabled={busy} onClick={forcePush}>استبدال الشيت بالنظام</Button>
                <Button variant="ghost" disabled={busy || run.status === "paid"} onClick={forcePull}>اعتماد بيانات Google</Button>
              </>
            ) : null}
          </>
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
            {preview.missingEmployeeIds.length ? <p className="text-destructive">صفوف غير مربوطة بموظف: {preview.missingEmployeeIds.join(", ")}</p> : null}
            {preview.formulaErrors.length ? <p className="text-destructive">أخطاء معادلات: {preview.formulaErrors.join(" | ")}</p> : null}
          </CardContent>
        </Card>
      ) : null}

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
                <td className="p-2">{row.code}</td>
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

      <p className="text-xs text-muted-foreground">
        احفظ في Google Sheets: الأرقام تتسمع فورًا في المرتبات 1 و 2. «رفع شيت Excel» يستبدل بيانات الفترة بالملف ويربط الموظفين بالكود. الصق لينك الشيت كامل للربط. الاعتماد والصرف للمحاسبة فقط.
      </p>

      <Dialog open={conflicts.length > 0} onOpenChange={(open) => !open && setConflicts([])}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>يوجد تعارض</DialogTitle>
          </DialogHeader>
          <div className="max-h-80 space-y-3 overflow-auto text-sm">
            {conflicts.map((c) => {
              const key = `${c.employeeId}:${c.field}`;
              return (
                <div key={key} className="rounded-md border p-2">
                  <p className="font-medium">{c.employeeId} / {c.field}</p>
                  <p>قيمة النظام: {c.systemValue}</p>
                  <p>قيمة Google Sheets: {c.googleValue}</p>
                  <select
                    className="mt-1 h-8 w-full rounded-md border bg-background px-2"
                    value={choices[key] || "google"}
                    onChange={(e) => setChoices((prev) => ({ ...prev, [key]: e.target.value as "system" | "google" | "ignore" }))}
                  >
                    <option value="system">استخدام قيمة النظام</option>
                    <option value="google">استخدام قيمة Google Sheets</option>
                    <option value="ignore">تجاهل</option>
                  </select>
                </div>
              );
            })}
          </div>
          <DialogFooter>
            <Button onClick={applyConflicts} disabled={busy}>تطبيق</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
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
