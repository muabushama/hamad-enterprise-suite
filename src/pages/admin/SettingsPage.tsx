import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { PageHeader } from "@/components/PageHeader";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import {
  Settings, Building2, Globe, DollarSign, Trash2, Database, Shield,
  Bell, Printer, Mail, Palette, Download, Upload, RefreshCw, AlertTriangle, CheckCircle,
  UserCog, Container,
} from "lucide-react";
import { ContainerTypesManager } from "@/components/container3d/ContainerTypesManager";
import { LlmConnectionCard } from "@/components/ai/LlmConnectionCard";
import { toast } from "sonner";
import { printTable } from "@/lib/printUtils";
import { useAuth } from "@/hooks/useAuth";
import { loadAccountingGovernance, saveAccountingGovernance } from "@/lib/accountingGovernance";
import { loadSalesSettings, saveSalesSettings } from "@/lib/salesSettingsStorage";
import { loadAccounts } from "@/lib/accounts";
import { resetAllAccountingData, getAccountingSchemaVersion, ACCOUNTING_SCHEMA_VERSION } from "@/lib/accountingDataMigration";
import {
  downloadSystemBackup,
  importSystemBackupFromText,
  isSystemDataWiped,
  wipeAllSystemData,
  wipeHrOperationalData,
  restoreDefaultSeedData,
} from "@/lib/systemDataBackup";
import { getCloudSyncStatus, hasCloudSync, pullCloudData, pushAllLocalData, pushEmptyHrKeys, pushEmptyOperationalKeys, flushCloudSyncNow } from "@/lib/cloudSync";
import { ensureWorldCountriesPersisted } from "@/lib/originCountriesStorage";
import { GoogleSheetsConnectCard } from "@/components/hr/GoogleSheetsConnectCard";
import { isDeviceBindEnforced, setDeviceBindEnforced } from "@/lib/deviceBindSettings";

const DEMO_DATA_KEY = "erp_demo_data_cleared";

function OperationAccountSelect({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (code: string) => void;
}) {
  const accounts = loadAccounts().filter((a) => a.isActive);
  return (
    <div>
      <Label>{label}</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger><SelectValue placeholder="اختر حساباً" /></SelectTrigger>
        <SelectContent className="max-h-72">
          {accounts.map((a) => (
            <SelectItem key={a.code} value={a.code}>
              {a.code} — {a.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

const modules = [
  { id: "sales", name: "المبيعات", description: "فواتير البيع، العملاء، عروض الأسعار، المرتجعات، الأقساط، الشيكات" },
  { id: "purchases", name: "المشتريات والاستيراد", description: "فواتير الشراء، الموردين، الشحنات، الجمارك، الاعتمادات، التكلفة الاستيرادية" },
  { id: "warehouse", name: "المخازن", description: "المخزون، الأرقام التسلسلية، الجرد، إذن فاتورة، أذون الاستلام والصرف" },
  { id: "finance", name: "الحسابات والخزينة", description: "شجرة الحسابات، القيود، المصروفات، التقارير المالية" },
  { id: "hr", name: "الموارد البشرية", description: "الموظفين، الحضور، الرواتب، الإجازات" },
  { id: "maintenance", name: "الصيانة والدعم", description: "تذاكر الصيانة، خدمة العملاء" },
  { id: "legal", name: "الشؤون القانونية", description: "القضايا، الجلسات، الأرشفة" },
  { id: "assets", name: "الأصول والعقارات", description: "الأصول الثابتة، الإهلاك، العقارات" },
  { id: "admin", name: "الإدارة والنظام", description: "سجل التدقيق، الصلاحيات، الإعدادات" },
];

export default function SettingsPage() {
  const { isAdmin } = useAuth();
  const navigate = useNavigate();

  const [companyName, setCompanyName] = useState("أبناء محمد التمنه");
  const [companyNameEn, setCompanyNameEn] = useState("Abnaa Mohamed El-Temna");
  const [commercialReg, setCommercialReg] = useState("CR-2024-55890");
  const [phone, setPhone] = useState("01012345678");
  const [email, setEmail] = useState("info@temna.com");
  const [address, setAddress] = useState("القاهرة - مدينة نصر");
  const [currency, setCurrency] = useState("EGP");
  const [language, setLanguage] = useState("ar");
  const [maxDiscountPct, setMaxDiscountPct] = useState(() => String(loadSalesSettings().maxDiscountPct));
  const [fiscalYearStart, setFiscalYearStart] = useState("01");
  const [autoBackup, setAutoBackup] = useState(true);
  const [emailNotifications, setEmailNotifications] = useState(true);
  const [smsNotifications, setSmsNotifications] = useState(false);
  const [darkMode, setDarkMode] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [confirmLoad, setConfirmLoad] = useState(false);
  const [demoDataCleared, setDemoDataCleared] = useState(() => localStorage.getItem(DEMO_DATA_KEY) === "true");
  const [governance, setGovernance] = useState(() => loadAccountingGovernance());
  const [confirmAccountingReset, setConfirmAccountingReset] = useState(false);
  const [confirmSystemWipe, setConfirmSystemWipe] = useState(false);
  const [confirmHrWipe, setConfirmHrWipe] = useState(false);
  const [dataWiped, setDataWiped] = useState(() => isSystemDataWiped());
  const [wiping, setWiping] = useState(false);
  const [cloudSyncStatus, setCloudSyncStatus] = useState(() => getCloudSyncStatus());
  const [deviceBindEnforce, setDeviceBindEnforce] = useState(() => isDeviceBindEnforced());
  const importFileRef = useRef<HTMLInputElement>(null);
  const accountingSchema = getAccountingSchemaVersion();

  const handleExportBackup = () => {
    downloadSystemBackup();
    toast.success("تم تصدير النسخة الاحتياطية بنجاح");
  };

  const handleImportBackupFile = async (file: File | null) => {
    if (!file) return;
    try {
      const text = await file.text();
      const backup = importSystemBackupFromText(text);
      await pushAllLocalData();
      toast.success(`تم استيراد النسخة الاحتياطية بتاريخ ${new Date(backup.exportedAt).toLocaleString("ar-EG")}. جارٍ إعادة التحميل...`);
      setTimeout(() => window.location.reload(), 1200);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "تعذر استيراد النسخة الاحتياطية");
    } finally {
      if (importFileRef.current) importFileRef.current.value = "";
    }
  };

  const handleCloudSyncNow = async () => {
    try {
      await pullCloudData(true);
      await pushAllLocalData();
      setCloudSyncStatus(getCloudSyncStatus());
      toast.success(hasCloudSync() ? "تمت إعادة المزامنة مع السحابة" : "المزامنة السحابية غير متاحة حالياً");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "تعذر المزامنة السحابية");
    }
  };

  const handleHrWipe = async () => {
    setWiping(true);
    try {
      wipeHrOperationalData();
      setConfirmHrWipe(false);
      await pushEmptyHrKeys();
      await flushCloudSyncNow();
      toast.success("اتصفّرت بيانات الموارد البشرية. جارٍ إعادة التحميل...");
      setTimeout(() => window.location.reload(), 800);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "تعذر تصفير بيانات الموارد البشرية");
      setWiping(false);
    }
  };

  const handleSystemWipe = async () => {
    setWiping(true);
    try {
      wipeAllSystemData();
      setDataWiped(true);
      setConfirmSystemWipe(false);
      await pushEmptyOperationalKeys();
      toast.success("تم تفريغ بيانات التشغيل. شجرة الحسابات والـ AI ومعادلات المرتبات موجودة. جارٍ إعادة التحميل...");
      setTimeout(() => window.location.reload(), 1200);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "تعذر مسح البيانات");
      setWiping(false);
    }
  };

  const handleResetAccountingData = () => {
    resetAllAccountingData();
    setGovernance(loadAccountingGovernance());
    setConfirmAccountingReset(false);
    toast.success("تم تحديث شجرة الحسابات والقيود وربط العمليات. جارٍ إعادة تحميل الصفحة...");
    setTimeout(() => window.location.reload(), 1200);
  };

  const handleClearDemoData = () => {
    wipeAllSystemData();
    setDemoDataCleared(true);
    setDataWiped(true);
    setConfirmClear(false);
    void pushEmptyOperationalKeys();
    toast.success("تم مسح بيانات التشغيل. شجرة الحسابات والـ AI ومعادلات المرتبات موجودة.");
    setTimeout(() => window.location.reload(), 1200);
  };

  const handleRestoreDefaultData = () => {
    const result = restoreDefaultSeedData();
    try {
      ensureWorldCountriesPersisted();
    } catch {
      /* ignore */
    }
    setDemoDataCleared(false);
    setDataWiped(false);
    setConfirmLoad(false);
    toast.success(
      `تم استعادة بيانات النظام الافتراضية (عملاء، موردين، مخازن…) — أُزيل ${result.removedEmptyKeys} مفتاح فارغ. جارٍ إعادة التحميل...`
    );
    setTimeout(() => window.location.reload(), 1200);
  };

  const handleLoadDemoData = () => {
    handleRestoreDefaultData();
  };

  const handleSaveSettings = () => {
    const nextGov = { ...governance, vatRate: 0 };
    saveAccountingGovernance(nextGov);
    setGovernance(nextGov);
    saveSalesSettings({
      vatPct: 0,
      maxDiscountPct: Number(maxDiscountPct) || 5,
    });
    toast.success("تم حفظ الإعدادات بنجاح");
  };

  return (
    <div className="space-y-6">
      <PageHeader title="إعدادات النظام" subtitle="التحكم الكامل في إعدادات النظام والبيانات" />

      {/* Company Info */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg"><Building2 className="h-5 w-5 text-primary" /> بيانات الشركة</CardTitle>
          <CardDescription>المعلومات الأساسية للشركة التي تظهر في التقارير والفواتير</CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div><Label>اسم الشركة (عربي)</Label><Input value={companyName} onChange={e => setCompanyName(e.target.value)} /></div>
          <div><Label>اسم الشركة (إنجليزي)</Label><Input value={companyNameEn} onChange={e => setCompanyNameEn(e.target.value)} /></div>
          <div><Label>السجل التجاري</Label><Input value={commercialReg} onChange={e => setCommercialReg(e.target.value)} /></div>
          <div><Label>الهاتف</Label><Input value={phone} onChange={e => setPhone(e.target.value)} /></div>
          <div><Label>البريد الإلكتروني</Label><Input type="email" value={email} onChange={e => setEmail(e.target.value)} /></div>
          <div className="md:col-span-2"><Label>العنوان</Label><Input value={address} onChange={e => setAddress(e.target.value)} /></div>
        </CardContent>
      </Card>

      {isAdmin && (
        <Card className="border-primary/20">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <UserCog className="h-5 w-5 text-primary" />
              حسابات وصلاحيات الموظفين
            </CardTitle>
            <CardDescription>
              بوابة الموظف (حضور وإجازات وراتب) وحسابات الموظفين الإداريين مع صلاحيات الوحدات تُدار من صفحة مستقلة.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button onClick={() => navigate("/admin/accounts")}>فتح صفحة الحسابات والصلاحيات</Button>
          </CardContent>
        </Card>
      )}

      {isAdmin ? <GoogleSheetsConnectCard returnTo="/admin/settings" /> : null}

      {/* Financial Settings */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg"><DollarSign className="h-5 w-5 text-primary" /> الإعدادات المالية</CardTitle>
          <CardDescription>العملة الأساسية والخصم والسنة المالية</CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <Label>العملة الأساسية</Label>
            <Select value={currency} onValueChange={setCurrency}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="EGP">جنيه مصري (EGP)</SelectItem>
                <SelectItem value="USD">دولار أمريكي (USD)</SelectItem>
                <SelectItem value="EUR">يورو (EUR)</SelectItem>
                <SelectItem value="SAR">ريال سعودي (SAR)</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>أقصى خصم مسموح % (للبائعين)</Label>
            <Input type="number" min={0} max={100} value={maxDiscountPct} onChange={e => setMaxDiscountPct(e.target.value)} />
          </div>
          <div>
            <Label>بداية السنة المالية (شهر)</Label>
            <Select value={fiscalYearStart} onValueChange={setFiscalYearStart}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {["01","02","03","04","05","06","07","08","09","10","11","12"].map(m => (
                  <SelectItem key={m} value={m}>{m === "01" ? "يناير" : m === "04" ? "أبريل" : m === "07" ? "يوليو" : m === "10" ? "أكتوبر" : `شهر ${m}`}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg"><Shield className="h-5 w-5 text-primary" /> الحوكمة المحاسبية المتقدمة</CardTitle>
          <CardDescription>ترابط العمليات بالحسابات + العملات المتعددة + Workflow الاعتماد + مراكز التكلفة</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <Label>العملة الأساسية</Label>
              <Input
                value={governance.baseCurrency}
                onChange={(e) => setGovernance({ ...governance, baseCurrency: e.target.value.toUpperCase() })}
              />
            </div>
            <OperationAccountSelect
              label="حساب فروق العملة (خسارة)"
              value={governance.operationMap.fxLoss}
              onChange={(code) => setGovernance({ ...governance, operationMap: { ...governance.operationMap, fxLoss: code, fxDiff: code } })}
            />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            <OperationAccountSelect
              label="الصندوق"
              value={governance.operationMap.cash}
              onChange={(code) => setGovernance({ ...governance, operationMap: { ...governance.operationMap, cash: code } })}
            />
            <OperationAccountSelect
              label="البنك"
              value={governance.operationMap.bank}
              onChange={(code) => setGovernance({ ...governance, operationMap: { ...governance.operationMap, bank: code } })}
            />
            <OperationAccountSelect
              label="العملاء"
              value={governance.operationMap.customers}
              onChange={(code) => setGovernance({ ...governance, operationMap: { ...governance.operationMap, customers: code } })}
            />
            <OperationAccountSelect
              label="الموردون"
              value={governance.operationMap.suppliers}
              onChange={(code) => setGovernance({ ...governance, operationMap: { ...governance.operationMap, suppliers: code } })}
            />
            <OperationAccountSelect
              label="المبيعات"
              value={governance.operationMap.salesRevenue}
              onChange={(code) => setGovernance({ ...governance, operationMap: { ...governance.operationMap, salesRevenue: code } })}
            />
            <OperationAccountSelect
              label="المشتريات"
              value={governance.operationMap.purchases}
              onChange={(code) => setGovernance({ ...governance, operationMap: { ...governance.operationMap, purchases: code } })}
            />
            <OperationAccountSelect
              label="المخزون الرئيسي"
              value={governance.operationMap.inventory}
              onChange={(code) => setGovernance({ ...governance, operationMap: { ...governance.operationMap, inventory: code } })}
            />
            <OperationAccountSelect
              label="تكلفة البضاعة المباعة"
              value={governance.operationMap.cogs}
              onChange={(code) => setGovernance({ ...governance, operationMap: { ...governance.operationMap, cogs: code } })}
            />
            <OperationAccountSelect
              label="الرواتب"
              value={governance.operationMap.payrollExpense}
              onChange={(code) => setGovernance({ ...governance, operationMap: { ...governance.operationMap, payrollExpense: code } })}
            />
            <OperationAccountSelect
              label="أجور مستحقة"
              value={governance.operationMap.payrollLiability}
              onChange={(code) => setGovernance({ ...governance, operationMap: { ...governance.operationMap, payrollLiability: code } })}
            />
            <OperationAccountSelect
              label="ضريبة كسب العمل"
              value={governance.operationMap.payrollIncomeTax}
              onChange={(code) => setGovernance({ ...governance, operationMap: { ...governance.operationMap, payrollIncomeTax: code } })}
            />
            <OperationAccountSelect
              label="تأمينات اجتماعية"
              value={governance.operationMap.payrollSiExpense}
              onChange={(code) => setGovernance({ ...governance, operationMap: { ...governance.operationMap, payrollSiExpense: code } })}
            />
            <OperationAccountSelect
              label="مساهمة أسر الشهداء"
              value={governance.operationMap.payrollMartyrs}
              onChange={(code) => setGovernance({ ...governance, operationMap: { ...governance.operationMap, payrollMartyrs: code } })}
            />
            <OperationAccountSelect
              label="الإهلاك"
              value={governance.operationMap.depreciation}
              onChange={(code) => setGovernance({ ...governance, operationMap: { ...governance.operationMap, depreciation: code } })}
            />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2 text-sm">
            <label className="flex items-center gap-2">
              <Switch
                checked={governance.roleWorkflow.requireReviewer}
                onCheckedChange={(v) => setGovernance({ ...governance, roleWorkflow: { ...governance.roleWorkflow, requireReviewer: v } })}
              />
              <span>يشترط مراجع</span>
            </label>
            <label className="flex items-center gap-2">
              <Switch
                checked={governance.roleWorkflow.requireApprover}
                onCheckedChange={(v) => setGovernance({ ...governance, roleWorkflow: { ...governance.roleWorkflow, requireApprover: v } })}
              />
              <span>يشترط معتمد</span>
            </label>
            <label className="flex items-center gap-2">
              <Switch
                checked={governance.roleWorkflow.creatorCanPost}
                onCheckedChange={(v) => setGovernance({ ...governance, roleWorkflow: { ...governance.roleWorkflow, creatorCanPost: v } })}
              />
              <span>المنشئ يرحّل مباشرة</span>
            </label>
          </div>
        </CardContent>
      </Card>

      {/* System Settings */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg"><Globe className="h-5 w-5 text-primary" /> إعدادات النظام</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <Label className="text-sm font-medium">اللغة الافتراضية</Label>
              <p className="text-xs text-muted-foreground">لغة الواجهة الأساسية</p>
            </div>
            <Select value={language} onValueChange={setLanguage}>
              <SelectTrigger className="w-48"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="ar">العربية</SelectItem>
                <SelectItem value="en">English</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <Separator />
          <div className="flex items-center justify-between">
            <div>
              <Label className="text-sm font-medium">ربط جهاز أندرويد واحد لكل موظف</Label>
              <p className="text-xs text-muted-foreground">معطّل حالياً حتى يستقر تبديل الهواتف. إعادة التعيين تبقى من بطاقة الموظف.</p>
            </div>
            <Switch
              checked={deviceBindEnforce}
              onCheckedChange={(v) => {
                setDeviceBindEnforce(v);
                setDeviceBindEnforced(v);
                toast.success(v ? "سيتم إنفاذ ربط الجهاز عند دخول الموظف" : "إنفاذ ربط الجهاز معطّل");
              }}
            />
          </div>
          <Separator />
          <div className="flex items-center justify-between">
            <div>
              <Label className="text-sm font-medium">نسخ احتياطي تلقائي</Label>
              <p className="text-xs text-muted-foreground">نسخ احتياطي يومي تلقائي للبيانات</p>
            </div>
            <Switch checked={autoBackup} onCheckedChange={setAutoBackup} />
          </div>
          <Separator />
          <div className="flex items-center justify-between">
            <div>
              <Label className="text-sm font-medium">إشعارات البريد الإلكتروني</Label>
              <p className="text-xs text-muted-foreground">إرسال إشعارات عبر البريد عند الأحداث المهمة</p>
            </div>
            <Switch checked={emailNotifications} onCheckedChange={setEmailNotifications} />
          </div>
          <Separator />
          <div className="flex items-center justify-between">
            <div>
              <Label className="text-sm font-medium">إشعارات SMS</Label>
              <p className="text-xs text-muted-foreground">إرسال رسائل نصية للتنبيهات العاجلة</p>
            </div>
            <Switch checked={smsNotifications} onCheckedChange={setSmsNotifications} />
          </div>
        </CardContent>
      </Card>

      {/* Modules */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg"><Shield className="h-5 w-5 text-primary" /> وحدات النظام</CardTitle>
          <CardDescription>الوحدات المفعّلة والمرتبطة ببعضها</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {modules.map(mod => (
              <div key={mod.id} className="border border-border rounded-lg p-3 flex items-start gap-3">
                <CheckCircle className="h-5 w-5 text-green-500 mt-0.5 shrink-0" />
                <div>
                  <div className="text-sm font-medium flex items-center gap-2">
                    {mod.name}
                    <Badge variant="secondary" className="text-[10px]">مفعّل</Badge>
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5">{mod.description}</p>
                </div>
              </div>
            ))}
          </div>
          <div className="mt-4 p-3 rounded-lg bg-muted/50 border border-border">
            <p className="text-xs text-muted-foreground">
              <strong>ملاحظة:</strong> جميع الوحدات مترابطة ومتكاملة. مثلاً: فاتورة البيع تُنشئ قيداً محاسبياً تلقائياً وتخصم من المخزون وتُحدّث رصيد العميل. الاعتماد المستندي يرتبط بحسابات التكلفة الاستيرادية وبالمخزن عند الاستلام.
            </p>
          </div>
        </CardContent>
      </Card>

      <LlmConnectionCard showSetup />

      <Card className="border-primary/30">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <Container className="h-5 w-5 text-primary" /> أنواع الحاويات
          </CardTitle>
          <CardDescription>
            أبعاد الحاويات الداخلية وفتحة الباب بالمليمتر والأوزان بالكيلوجرام — تُستخدم في محرك تحسين
            تحميل الحاويات. كل القيم قابلة للتعديل.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ContainerTypesManager />
        </CardContent>
      </Card>

      <Card className="border-primary/30">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg"><Database className="h-5 w-5 text-primary" /> قاعدة البيانات المحاسبية</CardTitle>
          <CardDescription>شجرة الحسابات الرقمية v3 — القيود اليومية وربط العمليات</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-xs text-muted-foreground">
            إصدار المخطط:{" "}
            <Badge variant={accountingSchema === ACCOUNTING_SCHEMA_VERSION ? "secondary" : "destructive"}>
              {accountingSchema ?? "غير مُهيّأ"}
            </Badge>
            {accountingSchema !== ACCOUNTING_SCHEMA_VERSION && " — يُنصح بإعادة الضبط"}
          </p>
          <Button variant="outline" onClick={() => setConfirmAccountingReset(true)}>
            <RefreshCw className="h-4 w-4 ml-2" />
            إعادة ضبط الشجرة والقيود (v3)
          </Button>
          <p className="text-xs text-muted-foreground">
            يستبدل الأكواد القديمة (مثل 1.1.1) بالشجرة الجديدة (1461، 142، 41…) ويعيد القيود التجريبية وربط العمليات.
          </p>
        </CardContent>
      </Card>

      <Card className="border-warning/40">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <Database className="h-5 w-5 text-primary" />
            النسخ الاحتياطي ومسح بيانات السيستم
          </CardTitle>
          <CardDescription>
            صدّر أو استورد نسخة احتياطية، أو امسح بيانات التشغيل لتسليم نظام فاضي للعميل.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm">حالة بيانات السيستم:</span>
            {dataWiped ? (
              <Badge variant="outline" className="text-destructive border-destructive">تم مسح البيانات نهائياً</Badge>
            ) : (
              <Badge variant="secondary">توجد بيانات محفوظة</Badge>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm">المزامنة السحابية:</span>
            {cloudSyncStatus.active ? (
              <Badge variant="outline" className="text-success border-success">
                تلقائية — {cloudSyncStatus.backend === "supabase" ? "لحظية" : "مباشرة كل ثانية"} — {cloudSyncStatus.workspace}
              </Badge>
            ) : (
              <Badge variant="outline" className="text-warning border-warning">غير متاحة — البيانات على هذا الجهاز فقط</Badge>
            )}
            <Button variant="ghost" size="sm" onClick={handleCloudSyncNow}>
              <RefreshCw className="h-4 w-4 ml-2" />
              إعادة مزامنة
            </Button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
            <Button variant="outline" onClick={handleExportBackup}>
              <Download className="h-4 w-4 ml-2" />
              تصدير نسخة احتياطية
            </Button>
            <Button variant="outline" onClick={() => importFileRef.current?.click()}>
              <Upload className="h-4 w-4 ml-2" />
              استيراد نسخة احتياطية
            </Button>
            <Button
              variant="default"
              onClick={() => setConfirmLoad(true)}
              disabled={!dataWiped && !demoDataCleared}
            >
              <RefreshCw className="h-4 w-4 ml-2" />
              استعادة البيانات الافتراضية
            </Button>
            <Button variant="destructive" onClick={() => setConfirmSystemWipe(true)}>
              <Trash2 className="h-4 w-4 ml-2" />
              مسح بيانات السيستم
            </Button>
            {isAdmin ? (
              <Button variant="destructive" onClick={() => setConfirmHrWipe(true)}>
                <Trash2 className="h-4 w-4 ml-2" />
                تصفير بيانات الموارد البشرية
              </Button>
            ) : null}
          </div>
          <input
            ref={importFileRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(e) => void handleImportBackupFile(e.target.files?.[0] ?? null)}
          />
          <div className="rounded-lg border border-warning/30 bg-warning/5 p-3 text-xs text-muted-foreground">
            <AlertTriangle className="h-3 w-3 inline ml-1" />
            المسح يفضي المبيعات والمشتريات والعملاء والمخزون والموظفين والقيود وكشوف المرتبات.
            يفضل شجرة الحسابات، إعدادات ومعادلات المرتبات، أنواع الحاويات، وربط الـ AI.
            «تصفير بيانات الموارد البشرية» يفضي الموظفين والحضور والإجازات والمرتبات فقط، ويفضّل ربط Google.
            بعد المسح استخدم «استعادة البيانات الافتراضية» فقط لو عايز ترجع البيانات التجريبية.
          </div>
        </CardContent>
      </Card>

      {/* Demo Data Management */}
      <Card className="border-destructive/30">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg text-destructive"><Database className="h-5 w-5" /> إدارة البيانات التجريبية</CardTitle>
          <CardDescription>مسح البيانات التجريبية أو إعادة تحميلها - هذا الإجراء يؤثر على جميع الأقسام</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm">حالة البيانات التجريبية:</span>
            {demoDataCleared || dataWiped ? (
              <Badge variant="outline" className="text-destructive border-destructive">
                {dataWiped ? "تم مسح السيستم — جاهز للاستعادة" : "تم المسح"}
              </Badge>
            ) : (
              <Badge variant="secondary">موجودة</Badge>
            )}
          </div>
          <div className="flex flex-wrap gap-3">
            <Button
              variant="destructive"
              onClick={() => setConfirmClear(true)}
              disabled={demoDataCleared || dataWiped}
            >
              <Trash2 className="h-4 w-4 ml-2" /> مسح جميع البيانات التجريبية
            </Button>
            <Button
              variant="outline"
              onClick={() => setConfirmLoad(true)}
              disabled={!demoDataCleared && !dataWiped}
            >
              <RefreshCw className="h-4 w-4 ml-2" /> إعادة تحميل البيانات التجريبية
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            <AlertTriangle className="h-3 w-3 inline ml-1" />
            المسح يُزيل بيانات التشغيل من الأقسام. لإرجاع العملاء والموردين والمخازن والبيانات الافتراضية اضغط
            «إعادة تحميل البيانات التجريبية» أو «استعادة البيانات الافتراضية».
          </p>
        </CardContent>
      </Card>

      {/* Save Button */}
      <div className="flex justify-start">
        <Button size="lg" onClick={handleSaveSettings} className="px-8">
          حفظ الإعدادات
        </Button>
      </div>

      {/* Confirm Clear Dialog */}
      <Dialog open={confirmClear} onOpenChange={setConfirmClear}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <AlertTriangle className="h-5 w-5" /> تأكيد مسح البيانات التجريبية
            </DialogTitle>
            <DialogDescription>
              سيتم مسح جميع البيانات التجريبية من كل أقسام النظام. هل أنت متأكد؟
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setConfirmClear(false)}>إلغاء</Button>
            <Button variant="destructive" onClick={handleClearDemoData}>تأكيد المسح</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={confirmHrWipe} onOpenChange={setConfirmHrWipe}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <AlertTriangle className="h-5 w-5" />
              تصفير بيانات الموارد البشرية
            </DialogTitle>
            <DialogDescription>
              هيتشال الموظفون والحضور والإجازات والمرتبات 1 و2. المبيعات والمخازن والحسابات تفضل.
              ربط Google وحسابات الدخول الإدارية تفضل.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setConfirmHrWipe(false)} disabled={wiping}>
              إلغاء
            </Button>
            <Button variant="destructive" onClick={() => void handleHrWipe()} disabled={wiping}>
              {wiping ? "جارٍ التصفير…" : "تأكيد التصفير"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={confirmSystemWipe} onOpenChange={setConfirmSystemWipe}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <AlertTriangle className="h-5 w-5" />
              مسح بيانات التشغيل
            </DialogTitle>
            <DialogDescription>
              هيتفضى العملاء والموردين والفواتير والمخزون والموظفين والحضور وكشوف المرتبات والقيود.
              هتفضل شجرة الحسابات، معادلات شيت المرتبات، أنواع الحاويات، وإعدادات الـ AI.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setConfirmSystemWipe(false)} disabled={wiping}>
              إلغاء
            </Button>
            <Button variant="destructive" onClick={() => void handleSystemWipe()} disabled={wiping}>
              {wiping ? "جارٍ المسح…" : "تأكيد المسح"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Confirm Accounting Reset */}
      <Dialog open={confirmAccountingReset} onOpenChange={setConfirmAccountingReset}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <AlertTriangle className="h-5 w-5" /> إعادة ضبط البيانات المحاسبية
            </DialogTitle>
            <DialogDescription>
              سيتم استبدال شجرة الحسابات والقيود اليومية وربط العمليات بالنسخة المعتمدة v3. القيود القديمة بأكواد منتهية (1.1.1) ستُحذف.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setConfirmAccountingReset(false)}>إلغاء</Button>
            <Button variant="destructive" onClick={handleResetAccountingData}>تأكيد إعادة الضبط</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Confirm Load Dialog */}
      <Dialog open={confirmLoad} onOpenChange={setConfirmLoad}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <RefreshCw className="h-5 w-5 text-primary" /> تأكيد استعادة البيانات الافتراضية
            </DialogTitle>
            <DialogDescription>
              سيتم إلغاء علم المسح وإعادة تحميل العملاء والموردين والمخازن والكتالوج والبيانات التجريبية الافتراضية.
              شجرة الحسابات تبقى كما هي. هل أنت متأكد؟
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setConfirmLoad(false)}>إلغاء</Button>
            <Button onClick={handleLoadDemoData}>تأكيد الاستعادة</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
