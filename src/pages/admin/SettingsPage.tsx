import { useState } from "react";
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
  Bell, Printer, Mail, Palette, Download, Upload, RefreshCw, AlertTriangle, CheckCircle
} from "lucide-react";
import { toast } from "sonner";
import { printTable } from "@/lib/printUtils";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";

const DEMO_DATA_KEY = "erp_demo_data_cleared";

const modules = [
  { id: "sales", name: "المبيعات", description: "فواتير البيع، العملاء، عروض الأسعار، المرتجعات، الأقساط، الشيكات" },
  { id: "purchases", name: "المشتريات والاستيراد", description: "فواتير الشراء، الموردين، الشحنات، الجمارك، الاعتمادات، التكلفة الاستيرادية" },
  { id: "warehouse", name: "المخازن والتجميع", description: "المخزون، الأرقام التسلسلية، BOM، الجرد، أذون الاستلام والصرف" },
  { id: "finance", name: "الحسابات والخزينة", description: "شجرة الحسابات، القيود، المصروفات، التقارير المالية" },
  { id: "hr", name: "الموارد البشرية", description: "الموظفين، الحضور، الرواتب، الإجازات" },
  { id: "maintenance", name: "الصيانة والدعم", description: "تذاكر الصيانة، خدمة العملاء" },
  { id: "legal", name: "الشؤون القانونية", description: "القضايا، الجلسات، الأرشفة" },
  { id: "assets", name: "الأصول والعقارات", description: "الأصول الثابتة، الإهلاك، العقارات" },
  { id: "admin", name: "الإدارة والنظام", description: "سجل التدقيق، الصلاحيات، الإعدادات" },
];

export default function SettingsPage() {
  const [companyName, setCompanyName] = useState("أبناء محمد التمنه");
  const [companyNameEn, setCompanyNameEn] = useState("Abnaa Mohamed El-Temna");
  const [taxNumber, setTaxNumber] = useState("123-456-789");
  const [commercialReg, setCommercialReg] = useState("CR-2024-55890");
  const [phone, setPhone] = useState("01012345678");
  const [email, setEmail] = useState("info@temna.com");
  const [address, setAddress] = useState("القاهرة - مدينة نصر");
  const [currency, setCurrency] = useState("EGP");
  const [language, setLanguage] = useState("ar");
  const [taxRate, setTaxRate] = useState("14");
  const [fiscalYearStart, setFiscalYearStart] = useState("01");
  const [autoBackup, setAutoBackup] = useState(true);
  const [emailNotifications, setEmailNotifications] = useState(true);
  const [smsNotifications, setSmsNotifications] = useState(false);
  const [darkMode, setDarkMode] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [confirmLoad, setConfirmLoad] = useState(false);
  const [demoDataCleared, setDemoDataCleared] = useState(() => localStorage.getItem(DEMO_DATA_KEY) === "true");

  const handleClearDemoData = () => {
    localStorage.setItem(DEMO_DATA_KEY, "true");
    setDemoDataCleared(true);
    setConfirmClear(false);
    toast.success("تم مسح جميع البيانات التجريبية بنجاح. أعد تحميل الصفحة لتطبيق التغييرات.");
    setTimeout(() => window.location.reload(), 1500);
  };

  const handleLoadDemoData = () => {
    localStorage.removeItem(DEMO_DATA_KEY);
    setDemoDataCleared(false);
    setConfirmLoad(false);
    toast.success("تم تحميل البيانات التجريبية بنجاح. أعد تحميل الصفحة لتطبيق التغييرات.");
    setTimeout(() => window.location.reload(), 1500);
  };

  const handleSaveSettings = () => {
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
          <div><Label>الرقم الضريبي</Label><Input value={taxNumber} onChange={e => setTaxNumber(e.target.value)} /></div>
          <div><Label>السجل التجاري</Label><Input value={commercialReg} onChange={e => setCommercialReg(e.target.value)} /></div>
          <div><Label>الهاتف</Label><Input value={phone} onChange={e => setPhone(e.target.value)} /></div>
          <div><Label>البريد الإلكتروني</Label><Input type="email" value={email} onChange={e => setEmail(e.target.value)} /></div>
          <div className="md:col-span-2"><Label>العنوان</Label><Input value={address} onChange={e => setAddress(e.target.value)} /></div>
        </CardContent>
      </Card>

      {/* Financial Settings */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg"><DollarSign className="h-5 w-5 text-primary" /> الإعدادات المالية</CardTitle>
          <CardDescription>العملة الأساسية ونسبة الضريبة والسنة المالية</CardDescription>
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
            <Label>نسبة ضريبة القيمة المضافة %</Label>
            <Input type="number" value={taxRate} onChange={e => setTaxRate(e.target.value)} />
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
              <strong>ملاحظة:</strong> جميع الوحدات مترابطة ومتكاملة. مثلاً: فاتورة البيع تُنشئ قيداً محاسبياً تلقائياً وتخصم من المخزون وتُحدّث رصيد العميل. الاعتماد المستندي يرتبط بحسابات التكلفة الاستيرادية وبالمخزون عند الاستلام.
            </p>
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
          <div className="flex items-center gap-2">
            <span className="text-sm">حالة البيانات التجريبية:</span>
            {demoDataCleared ? (
              <Badge variant="outline" className="text-destructive border-destructive">تم المسح</Badge>
            ) : (
              <Badge variant="secondary">موجودة</Badge>
            )}
          </div>
          <div className="flex flex-wrap gap-3">
            <Button variant="destructive" onClick={() => setConfirmClear(true)} disabled={demoDataCleared}>
              <Trash2 className="h-4 w-4 ml-2" /> مسح جميع البيانات التجريبية
            </Button>
            <Button variant="outline" onClick={() => setConfirmLoad(true)} disabled={!demoDataCleared}>
              <RefreshCw className="h-4 w-4 ml-2" /> إعادة تحميل البيانات التجريبية
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            <AlertTriangle className="h-3 w-3 inline ml-1" />
            مسح البيانات التجريبية سيُزيل كل البيانات من جميع الأقسام (المبيعات، المشتريات، المخازن، الحسابات، الموارد البشرية، إلخ).
            لن يمكن استرجاعها إلا بالضغط على "إعادة تحميل البيانات التجريبية".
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

      {/* Confirm Load Dialog */}
      <Dialog open={confirmLoad} onOpenChange={setConfirmLoad}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <RefreshCw className="h-5 w-5 text-primary" /> تأكيد تحميل البيانات التجريبية
            </DialogTitle>
            <DialogDescription>
              سيتم إعادة تحميل جميع البيانات التجريبية في كل الأقسام. هل أنت متأكد؟
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setConfirmLoad(false)}>إلغاء</Button>
            <Button onClick={handleLoadDemoData}>تأكيد التحميل</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
