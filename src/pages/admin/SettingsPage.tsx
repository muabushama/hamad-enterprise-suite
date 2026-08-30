import { useRef, useState } from "react";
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
  UserCog, Edit, Plus, Container,
} from "lucide-react";
import { ContainerTypesManager } from "@/components/container3d/ContainerTypesManager";
import { LlmConnectionCard } from "@/components/ai/LlmConnectionCard";
import { toast } from "sonner";
import { printTable } from "@/lib/printUtils";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";
import { useAuth } from "@/hooks/useAuth";
import { loadHrStaff, saveHrStaff, type HrStaffRecord } from "@/lib/hrStaffStorage";
import { OWNER_ADMIN_EMAIL } from "@/lib/demoAuth";
import { loadAccountingGovernance, saveAccountingGovernance } from "@/lib/accountingGovernance";
import { loadSalesSettings, saveSalesSettings } from "@/lib/salesSettingsStorage";
import { loadAccounts } from "@/lib/accounts";
import { resetAllAccountingData, getAccountingSchemaVersion, ACCOUNTING_SCHEMA_VERSION } from "@/lib/accountingDataMigration";
import {
  downloadSystemBackup,
  importSystemBackupFromText,
  isSystemDataWiped,
  wipeAllSystemData,
  restoreDefaultSeedData,
} from "@/lib/systemDataBackup";
import { getCloudSyncStatus, hasCloudSync, pullCloudData, pushAllLocalData } from "@/lib/cloudSync";
import { ensureWorldCountriesPersisted } from "@/lib/originCountriesStorage";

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
  { id: "warehouse", name: "المخازن", description: "المخزون، الأرقام التسلسلية، الجرد، أذون الاستلام والصرف" },
  { id: "finance", name: "الحسابات والخزينة", description: "شجرة الحسابات، القيود، المصروفات، التقارير المالية" },
  { id: "hr", name: "الموارد البشرية", description: "الموظفين، الحضور، الرواتب، الإجازات" },
  { id: "maintenance", name: "الصيانة والدعم", description: "تذاكر الصيانة، خدمة العملاء" },
  { id: "legal", name: "الشؤون القانونية", description: "القضايا، الجلسات، الأرشفة" },
  { id: "assets", name: "الأصول والعقارات", description: "الأصول الثابتة، الإهلاك، العقارات" },
  { id: "admin", name: "الإدارة والنظام", description: "سجل التدقيق، الصلاحيات، الإعدادات" },
];

export default function SettingsPage() {
  const { isAdmin } = useAuth();
  const [hrStaff, setHrStaff] = useState<HrStaffRecord[]>(() => loadHrStaff());
  const [hrDialog, setHrDialog] = useState(false);
  const [hrEdit, setHrEdit] = useState<HrStaffRecord | null>(null);
  const [hrForm, setHrForm] = useState({ name: "", loginEmail: "", loginPassword: "" });
  const [hrDelete, setHrDelete] = useState<HrStaffRecord | null>(null);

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
  const [wipePassword, setWipePassword] = useState("");
  const [dataWiped, setDataWiped] = useState(() => isSystemDataWiped());
  const [cloudSyncStatus, setCloudSyncStatus] = useState(() => getCloudSyncStatus());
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

  const handleSystemWipe = () => {
    try {
      wipeAllSystemData(wipePassword);
      setDataWiped(true);
      setConfirmSystemWipe(false);
      setWipePassword("");
      toast.success("تم مسح كل بيانات السيستم. شجرة الحسابات فقط هي اللي فضلت. جارٍ إعادة التحميل...");
      setTimeout(() => window.location.reload(), 1200);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "تعذر مسح البيانات");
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
    localStorage.setItem(DEMO_DATA_KEY, "true");
    setDemoDataCleared(true);
    setConfirmClear(false);
    toast.success("تم مسح جميع البيانات التجريبية بنجاح. أعد تحميل الصفحة لتطبيق التغييرات.");
    setTimeout(() => window.location.reload(), 1500);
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

  const persistHr = (next: HrStaffRecord[]) => {
    setHrStaff(next);
    saveHrStaff(next);
  };

  const openAddHr = () => {
    setHrEdit(null);
    setHrForm({ name: "", loginEmail: "", loginPassword: "" });
    setHrDialog(true);
  };

  const openEditHr = (row: HrStaffRecord) => {
    setHrEdit(row);
    setHrForm({ name: row.name, loginEmail: row.loginEmail, loginPassword: "" });
    setHrDialog(true);
  };

  const saveHrAccount = () => {
    if (!hrForm.name.trim() || !hrForm.loginEmail.trim()) {
      toast.error("أدخل الاسم والبريد");
      return;
    }
    const emailLower = hrForm.loginEmail.trim().toLowerCase();
    if (emailLower === OWNER_ADMIN_EMAIL.toLowerCase()) {
      toast.error("لا يمكن استخدام بريد المدير لحساب HR");
      return;
    }
    const pwd = hrForm.loginPassword.trim();
    if (!hrEdit && !pwd) {
      toast.error("أدخل كلمة المرور للحساب الجديد");
      return;
    }
    const dup = hrStaff.some(
      (x) =>
        x.loginEmail.trim().toLowerCase() === emailLower &&
        (!hrEdit || x.id !== hrEdit.id)
    );
    if (dup) {
      toast.error("البريد مستخدم لحساب HR آخر");
      return;
    }
    if (hrEdit) {
      persistHr(
        hrStaff.map((x) =>
          x.id === hrEdit.id
            ? {
                ...x,
                name: hrForm.name.trim(),
                loginEmail: hrForm.loginEmail.trim(),
                loginPassword: pwd || x.loginPassword,
              }
            : x
        )
      );
      toast.success("تم تحديث حساب HR");
    } else {
      const id = `HR-${Date.now()}`;
      persistHr([
        {
          id,
          name: hrForm.name.trim(),
          loginEmail: hrForm.loginEmail.trim(),
          loginPassword: pwd,
        },
        ...hrStaff,
      ]);
      toast.success("تم إنشاء حساب HR");
    }
    setHrDialog(false);
    setHrEdit(null);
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
              حسابات موظفي الموارد البشرية
            </CardTitle>
            <CardDescription>
              أنشئ بريداً وكلمة مرور لكل موظف HR؛ عند تسجيل الدخول يرى قسم الموارد البشرية فقط
              (الموظفين، الحضور، الرواتب، الإجازات، الرسائل). التخزين محلي للوضع التجريبي.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex justify-end">
              <Button onClick={openAddHr}>
                <Plus className="h-4 w-4 ml-2" />
                إضافة حساب HR
              </Button>
            </div>
            <div className="rounded-lg border border-border overflow-hidden">
              <table className="w-full text-sm">
                <thead className="bg-muted/50">
                  <tr>
                    <th className="text-right p-2 font-medium">الاسم</th>
                    <th className="text-right p-2 font-medium">البريد</th>
                    <th className="text-right p-2 font-medium w-24">إجراءات</th>
                  </tr>
                </thead>
                <tbody>
                  {hrStaff.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="p-4 text-center text-muted-foreground">
                        لا توجد حسابات. أضف حساباً ليتمكن فريق HR من الدخول.
                      </td>
                    </tr>
                  ) : (
                    hrStaff.map((row) => (
                      <tr key={row.id} className="border-t border-border">
                        <td className="p-2">{row.name}</td>
                        <td className="p-2 font-mono text-xs" dir="ltr">
                          {row.loginEmail}
                        </td>
                        <td className="p-2">
                          <div className="flex gap-1">
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8"
                              onClick={() => openEditHr(row)}
                            >
                              <Edit className="h-4 w-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 text-destructive"
                              onClick={() => setHrDelete(row)}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}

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
            صدّر أو استورد نسخة احتياطية. البيانات السحابية محمية ولا تُمسح.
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
            <Button variant="outline" disabled title="البيانات محمية في السحابة ولا يمكن مسحها">
              <Trash2 className="h-4 w-4 ml-2" />
              مسح البيانات معطّل للحماية
            </Button>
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
            التصدير بيحفظ كل مفاتيح بيانات السيستم في ملف JSON. الاستيراد يستبدل البيانات الحالية.
            بعد المسح: استخدم «استعادة البيانات الافتراضية» لإرجاع العملاء والموردين والمخازن والبيانات التجريبية.
            بياناتك المخصصة بعد المسح لا ترجع إلا من نسخة احتياطية سبق تصديرها.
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

      <Dialog open={confirmSystemWipe} onOpenChange={setConfirmSystemWipe}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <AlertTriangle className="h-5 w-5" />
              مسح نهائي لكل بيانات السيستم
            </DialogTitle>
            <DialogDescription>
              الإجراء ده هيمسح كل بيانات السيستم المحفوظة نهائياً من هذا المتصفح (مبيعات، مشتريات، عملاء، موردين، مخزون، موظفين، قيود، تقارير...) مع الإبقاء على شجرة الحسابات فقط. قبل المسح يفضل تصدير نسخة احتياطية.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div>
              <Label>كلمة مرور المسح</Label>
              <Input
                type="password"
                dir="ltr"
                value={wipePassword}
                onChange={(e) => setWipePassword(e.target.value)}
                placeholder="أدخل كلمة المرور"
                onKeyDown={(e) => e.key === "Enter" && handleSystemWipe()}
              />
              <p className="text-xs text-muted-foreground mt-1">
                لن يتم تنفيذ المسح إلا بكلمة المرور الصحيحة.
              </p>
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button
              variant="outline"
              onClick={() => {
                setConfirmSystemWipe(false);
                setWipePassword("");
              }}
            >
              إلغاء
            </Button>
            <Button variant="destructive" onClick={handleSystemWipe}>
              مسح نهائي
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={hrDialog} onOpenChange={setHrDialog}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{hrEdit ? "تعديل حساب HR" : "حساب HR جديد"}</DialogTitle>
            <DialogDescription>
              {hrEdit
                ? "اترك كلمة المرور فارغة للإبقاء على الحالية."
                : "سيستخدم الموظف هذا البريد وكلمة المرور في شاشة تسجيل الدخول."}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div>
              <Label>الاسم</Label>
              <Input
                value={hrForm.name}
                onChange={(e) => setHrForm({ ...hrForm, name: e.target.value })}
              />
            </div>
            <div>
              <Label>البريد الإلكتروني للدخول</Label>
              <Input
                type="email"
                dir="ltr"
                className="font-mono"
                value={hrForm.loginEmail}
                onChange={(e) => setHrForm({ ...hrForm, loginEmail: e.target.value })}
              />
            </div>
            <div>
              <Label>كلمة المرور</Label>
              <Input
                type="password"
                dir="ltr"
                placeholder={hrEdit ? "فارغ = الإبقاء على القديمة" : ""}
                value={hrForm.loginPassword}
                onChange={(e) => setHrForm({ ...hrForm, loginPassword: e.target.value })}
              />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setHrDialog(false)}>
              إلغاء
            </Button>
            <Button onClick={saveHrAccount}>حفظ</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <DeleteConfirmDialog
        open={!!hrDelete}
        onOpenChange={(o) => {
          if (!o) setHrDelete(null);
        }}
        title="حذف حساب HR"
        description="هل تريد حذف هذا الحساب؟ لن يتمكن المستخدم من الدخول بعدها."
        onConfirm={() => {
          if (hrDelete) {
            persistHr(hrStaff.filter((x) => x.id !== hrDelete.id));
            toast.success("تم حذف الحساب");
            setHrDelete(null);
          }
        }}
      />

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
