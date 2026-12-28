import { useEffect, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { PageHeader } from "@/components/PageHeader";
import { PayrollSubnav } from "@/components/hr/PayrollSubnav";
import { GoogleSheetsConnectCard } from "@/components/hr/GoogleSheetsConnectCard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { parsePeriodKey, periodKeyOf } from "@/lib/islamPayrollEngine";
import { currentPeriodKey } from "@/lib/payrollStorage";
import {
  googleApiError,
  googleConnectionStatus,
  googleSheetsOpenUrl,
  parseGoogleSpreadsheetId,
  readGooglePayrollSpreadsheet,
} from "@/lib/googlePayrollApi";
import {
  ERP_GOOGLE_PAYROLL_EVENT,
  isWipedGoogleSpreadsheet,
  loadGooglePayrollRun,
  loadGooglePayrollSettings,
  newerGooglePayrollRun,
  rememberLinkedSpreadsheet,
  saveGooglePayrollRun,
  type GooglePayrollRun,
} from "@/lib/googlePayrollStorage";
import {
  appendMissingEmployeesToGoogleSheet,
  attachRememberedSpreadsheet,
  createPeriodGoogleSheet,
  installGooglePayrollLiveSync,
  setGooglePayrollFocusPeriod,
  subscribeGooglePayrollLive,
  triggerGooglePayrollSync,
} from "@/lib/googlePayrollSync";
import { useHrServerRefresh } from "@/lib/hrDirectFetch";

const AR_MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];

export default function GoogleSheetsLinkPage() {
  const { isEmployeePortal, displayEmail, employeeName, hrStaffName } = useAuth();
  const actor = employeeName || hrStaffName || displayEmail || "user";
  const initial = parsePeriodKey(currentPeriodKey());
  const [month, setMonth] = useState(initial.monthIndex0);
  const [year, setYear] = useState(initial.year);
  const periodKey = periodKeyOf(year, month);
  const monthLabel = AR_MONTHS[month] || "";
  const [run, setRun] = useState<GooglePayrollRun>(() => attachRememberedSpreadsheet(periodKey));
  const [busy, setBusy] = useState(false);
  const [linkId, setLinkId] = useState("");
  const [connected, setConnected] = useState(loadGooglePayrollSettings().connected);
  useHrServerRefresh(!isEmployeePortal);

  const reload = (key = periodKey) => setRun(attachRememberedSpreadsheet(key));

  useEffect(() => {
    reload(periodKey);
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
    const linked = attachRememberedSpreadsheet(periodKey);
    setRun(linked);
    if (linked.spreadsheetId) void triggerGooglePayrollSync(periodKey, actor);
    const stop = subscribeGooglePayrollLive((event) => {
      if (event.periodKey !== periodKey) return;
      if (event.run) setRun(event.run);
    });
    return () => {
      stop();
      setGooglePayrollFocusPeriod("");
    };
  }, [periodKey, actor]);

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
      if (!id) throw new Error("حط لينك الشيت من Google Sheets أو الـ ID");
      if (isWipedGoogleSpreadsheet(id)) throw new Error("الشيت ده اتمسح من النظام. أنشئ شيت جديد من ملف الموظفين.");
      const gid = Number(/[#&?]gid=(\d+)/.exec(linkId)?.[1]);
      const remote = await readGooglePayrollSpreadsheet(id);
      if (!remote.ok) throw new Error(googleApiError(remote));
      rememberLinkedSpreadsheet(id, { url: remote.spreadsheetUrl, title: remote.title });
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
      toast.success("تم ربط الشيت وتسميع الأرقام");
    });

  const syncNow = () =>
    wrap(async () => {
      await triggerGooglePayrollSync(periodKey, actor);
      const latest = loadGooglePayrollRun(periodKey);
      if (latest?.syncError) throw new Error(latest.syncError);
      const { added, deduped } = await appendMissingEmployeesToGoogleSheet(periodKey);
      const after = loadGooglePayrollRun(periodKey);
      if (after?.syncError) throw new Error(after.syncError);
      toast.success(
        added || deduped
          ? `تم توحيد السيستم والشيت${added ? ` — إضافة ${added} موظف للشيت` : ""}${deduped ? ` — حذف ${deduped} تكرار` : ""}`
          : "اتسمعت تعديلات الشيت والسيستم متطابق",
      );
    });

  return (
    <div className="space-y-5">
      <PageHeader
        title="ربط Google Sheet"
        subtitle="حساب Google وربط شيت الفترة شغل مستقل — رفع Excel للمرتبات والموظفين من الصفحة التانية"
      />
      <PayrollSubnav />

      <GoogleSheetsConnectCard returnTo="/hr/google-sheets" />

      <div className="flex flex-wrap items-end gap-3 rounded-xl border bg-card p-3">
        <div>
          <Label className="text-xs">شهر الشيت</Label>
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
        <Badge variant={run.spreadsheetId ? "default" : "secondary"}>
          {run.spreadsheetId ? "شيت الفترة مربوط" : "مفيش شيت مربوط للفترة"}
        </Badge>
        {run.spreadsheetTitle ? <span className="text-xs text-muted-foreground">{run.spreadsheetTitle}</span> : null}
      </div>

      {!run.spreadsheetId ? (
        <div className="flex flex-wrap gap-2">
          <Button disabled={busy || !connected} onClick={createSheet}>إنشاء Google Sheet تلقائياً</Button>
          <Input className="min-w-[18rem] flex-1" dir="ltr" placeholder="الصق لينك الشيت أو الـ ID" value={linkId} onChange={(e) => setLinkId(e.target.value)} />
          <Button variant="outline" disabled={busy || !connected} onClick={linkExisting}>ربط Google Sheet موجود</Button>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button asChild>
            <a href={run.spreadsheetUrl || googleSheetsOpenUrl(run.spreadsheetId)} target="_blank" rel="noreferrer">
              فتح في Google Sheets
            </a>
          </Button>
          <Button variant="outline" onClick={() => navigator.clipboard.writeText(run.spreadsheetUrl || googleSheetsOpenUrl(run.spreadsheetId!))}>
            نسخ الرابط
          </Button>
          <Button disabled={busy} onClick={syncNow}>مزامنة الآن</Button>
        </div>
      )}

      <p className="text-sm text-muted-foreground">
        بعد الربط استخدم{" "}
        <Link className="text-primary hover:underline" to="/hr/payroll-2">رفع شيت Excel للمرتبات والموظفين</Link>
        {" "}لاعتماد الصرف والعرض.
      </p>
    </div>
  );
}
