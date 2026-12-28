import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { disconnectGoogleAccount, googleConnectionStatus, startGoogleOAuth } from "@/lib/googlePayrollApi";
import { loadGooglePayrollSettings, saveGooglePayrollSettings } from "@/lib/googlePayrollStorage";
import { clearGoogleLiveAuthPause } from "@/lib/googlePayrollSync";

export function GoogleSheetsConnectCard({ returnTo = "/hr/google-sheets" }: { returnTo?: string }) {
  const [params, setParams] = useSearchParams();
  const [busy, setBusy] = useState(false);
  const [settings, setSettings] = useState(loadGooglePayrollSettings);
  const [status, setStatus] = useState<Awaited<ReturnType<typeof googleConnectionStatus>> | null>(null);

  const refresh = async () => {
    const next = await googleConnectionStatus();
    setStatus(next);
    const merged = {
      ...loadGooglePayrollSettings(),
      connected: next.connected,
      email: next.email,
      accountName: next.accountName,
      connectedAt: next.connectedAt,
    };
    saveGooglePayrollSettings(merged);
    setSettings(merged);
  };

  useEffect(() => {
    void refresh();
    if (params.get("google") === "ok") {
      toast.success("تم ربط حساب Google");
      clearGoogleLiveAuthPause();
      params.delete("google");
      setParams(params, { replace: true });
    }
    if (params.get("google") === "error") {
      toast.error("فشل ربط حساب Google");
      params.delete("google");
      setParams(params, { replace: true });
    }
  }, []);

  const connect = async () => {
    setBusy(true);
    try {
      clearGoogleLiveAuthPause();
      const res = await startGoogleOAuth(`${window.location.origin}${returnTo}`);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      window.location.href = res.url;
    } finally {
      setBusy(false);
    }
  };

  const disconnect = async () => {
    setBusy(true);
    try {
      const res = await disconnectGoogleAccount();
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("تم إلغاء الربط");
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>ربط حساب Google</CardTitle>
        <CardDescription>ربط الحساب هنا مستقل عن رفع شيت Excel. التوكنات تُحفظ في الـ backend فقط.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={settings.connected ? "default" : "secondary"}>
            {settings.connected ? "متصل" : status?.configured === false ? "يحتاج إعداد Backend" : "غير متصل"}
          </Badge>
          {settings.email ? <span className="text-sm" dir="ltr">{settings.email}</span> : null}
        </div>
        {settings.accountName ? <p className="text-sm text-muted-foreground">{settings.accountName}</p> : null}
        {settings.connectedAt ? (
          <p className="text-xs text-muted-foreground">تاريخ الربط: {new Date(settings.connectedAt).toLocaleString("ar-EG")}</p>
        ) : null}
        {status?.error ? <p className="text-xs text-destructive">{status.error}</p> : null}
        {status?.configured === false ? (
          <p className="text-xs text-muted-foreground">
            أضف في أسرار Supabase: GOOGLE_CLIENT_ID و GOOGLE_CLIENT_SECRET و GOOGLE_OAUTH_REDIRECT و APP_URL ثم أعد نشر الدالة google-payroll.
          </p>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Button onClick={connect} disabled={busy}>
            {settings.connected ? "إعادة الاتصال" : "ربط حساب Google"}
          </Button>
          {settings.connected ? (
            <Button variant="outline" onClick={disconnect} disabled={busy}>
              إلغاء الربط
            </Button>
          ) : null}
        </div>
        <div className="flex items-center justify-between rounded-lg border p-3">
          <div>
            <Label>Auto Sync</Label>
            <p className="text-xs text-muted-foreground">كل {settings.autoSyncMinutes} دقائق إذا كانت الصفحة ظاهرة</p>
          </div>
          <Switch
            checked={settings.autoSync}
            onCheckedChange={(autoSync) => {
              const next = { ...settings, autoSync };
              saveGooglePayrollSettings(next);
              setSettings(next);
            }}
          />
        </div>
        <div>
          <Label>Google Payroll Template ID</Label>
          <Input
            dir="ltr"
            value={settings.templateSpreadsheetId || ""}
            onChange={(e) => {
              const next = { ...settings, templateSpreadsheetId: e.target.value.trim() };
              saveGooglePayrollSettings(next);
              setSettings(next);
            }}
            placeholder="اختياري — Spreadsheet ID للقالب"
          />
        </div>
      </CardContent>
    </Card>
  );
}
