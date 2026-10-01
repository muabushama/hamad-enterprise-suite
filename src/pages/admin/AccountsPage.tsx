import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { PageHeader } from "@/components/PageHeader";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Edit, KeyRound, Plus, Shield, Trash2, UserCog } from "lucide-react";
import { toast } from "sonner";
import { OWNER_ADMIN_EMAIL, accountHasLogin, hashAccountPassword } from "@/lib/demoAuth";
import { DEFAULT_EMPLOYEES, loadEmployees, saveEmployees, type StoredEmployee } from "@/lib/employeesStorage";
import { loadPortalLogins, normalizeLoginId, removePortalLogin, upsertPortalLogin } from "@/lib/portalLogins";
import { employeeAccountLabel } from "@/lib/payrollEmployeeEnsure";
import { ERP_CLOUD_SYNC_EVENT } from "@/lib/cloudSync";
import { ERP_PAYROLL_CHANGED_EVENT, subscribePayrollLive } from "@/lib/payrollStorage";
import { loadHrStaff, saveHrStaff, type HrStaffRecord } from "@/lib/hrStaffStorage";
import {
  PERMISSION_GROUPS,
  PERMISSION_LABELS,
  countGranted,
  defaultHrPermissions,
  emptyPermissions,
  normalizePermissions,
  type PermissionKey,
  type PermissionMap,
} from "@/lib/permissions";

function emailUsed(
  email: string,
  opts: { ignoreEmployeeId?: string; ignoreStaffId?: string }
) {
  const e = normalizeLoginId(email);
  if (!e) return false;
  if (e === OWNER_ADMIN_EMAIL.toLowerCase()) return "admin";
  const emp = loadEmployees(DEFAULT_EMPLOYEES).find(
    (x) => normalizeLoginId(x.loginEmail || "") === e && x.id !== opts.ignoreEmployeeId
  );
  if (emp) return "employee";
  const staff = loadHrStaff().find(
    (x) => x.loginEmail.trim().toLowerCase() === e && x.id !== opts.ignoreStaffId
  );
  if (staff) return "staff";
  return null;
}

function PermissionPicker({
  value,
  onChange,
}: {
  value: PermissionMap;
  onChange: (next: PermissionMap) => void;
}) {
  const toggle = (key: PermissionKey, checked: boolean) => {
    onChange({ ...value, [key]: checked });
  };
  const setGroup = (keys: PermissionKey[], checked: boolean) => {
    const next = { ...value };
    for (const key of keys) next[key] = checked;
    onChange(next);
  };

  return (
    <div className="space-y-4 max-h-[55vh] overflow-y-auto pe-1">
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" variant="outline" onClick={() => onChange(emptyPermissions(true))}>
          تحديد الكل
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={() => onChange(emptyPermissions(false))}>
          إلغاء الكل
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={() => onChange(defaultHrPermissions())}>
          صلاحيات HR الافتراضية
        </Button>
      </div>
      {PERMISSION_GROUPS.map((group) => {
        const allOn = group.keys.every((k) => value[k]);
        return (
          <div key={group.title} className="rounded-lg border p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-semibold">{group.title}</p>
              <Button type="button" size="sm" variant="ghost" onClick={() => setGroup(group.keys, !allOn)}>
                {allOn ? "إلغاء المجموعة" : "تحديد المجموعة"}
              </Button>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              {group.keys.map((key) => (
                <label key={key} className="flex items-center gap-2 text-sm cursor-pointer">
                  <Checkbox checked={value[key] === true} onCheckedChange={(c) => toggle(key, c === true)} />
                  <span>{PERMISSION_LABELS[key]}</span>
                </label>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default function AccountsPage() {
  const navigate = useNavigate();
  const [employees, setEmployees] = useState<StoredEmployee[]>(() => loadEmployees(DEFAULT_EMPLOYEES));
  const [staff, setStaff] = useState<HrStaffRecord[]>(() => loadHrStaff());

  useEffect(() => {
    const refresh = () => setEmployees(loadEmployees(DEFAULT_EMPLOYEES));
    window.addEventListener(ERP_CLOUD_SYNC_EVENT, refresh);
    window.addEventListener(ERP_PAYROLL_CHANGED_EVENT, refresh);
    const unsub = subscribePayrollLive(refresh);
    return () => {
      window.removeEventListener(ERP_CLOUD_SYNC_EVENT, refresh);
      window.removeEventListener(ERP_PAYROLL_CHANGED_EVENT, refresh);
      unsub();
    };
  }, []);

  const [empDialog, setEmpDialog] = useState(false);
  const [empTargetId, setEmpTargetId] = useState("");
  const [empEmail, setEmpEmail] = useState("");
  const [empPassword, setEmpPassword] = useState("");
  const [empClear, setEmpClear] = useState<StoredEmployee | null>(null);

  const [staffDialog, setStaffDialog] = useState(false);
  const [staffEdit, setStaffEdit] = useState<HrStaffRecord | null>(null);
  const [staffForm, setStaffForm] = useState({ name: "", loginEmail: "", loginPassword: "" });
  const [staffPerms, setStaffPerms] = useState<PermissionMap>(defaultHrPermissions());
  const [staffDelete, setStaffDelete] = useState<HrStaffRecord | null>(null);

  const persistEmployees = (next: StoredEmployee[]) => {
    setEmployees(next);
    if (!saveEmployees(next)) {
      toast.message("حساب الدخول اتحفظ. قائمة الموظفين كبيرة وممكن التخزين المحلي يكون ممتلئ.");
    }
  };
  const persistStaff = (next: HrStaffRecord[]) => {
    setStaff(next);
    saveHrStaff(next);
  };

  const portalIds = useMemo(() => new Set(loadPortalLogins().map((x) => x.employeeId)), [employees]);
  const withLogin = useMemo(
    () => employees.filter((e) => accountHasLogin(e) || portalIds.has(e.id)),
    [employees, portalIds]
  );
  const withoutLogin = useMemo(
    () => employees.filter((e) => !accountHasLogin(e) && !portalIds.has(e.id)),
    [employees, portalIds]
  );

  const openEmpAccount = (row?: StoredEmployee) => {
    const first = row ?? withoutLogin[0];
    setEmpTargetId(first?.id ?? "");
    setEmpEmail(row?.loginEmail || first?.loginEmail || first?.salaryCode || first?.id || "");
    setEmpPassword("");
    setEmpDialog(true);
  };

  const saveEmpAccount = async () => {
    if (!empTargetId) {
      toast.error("اختر موظفاً");
      return;
    }
    const email = normalizeLoginId(empEmail);
    if (!email) {
      toast.error("أدخل بريد الدخول أو كود الموظف");
      return;
    }
    const used = emailUsed(email, { ignoreEmployeeId: empTargetId });
    if (used === "admin") {
      toast.error("لا يمكن استخدام بريد المدير العام");
      return;
    }
    if (used) {
      toast.error("البريد مستخدم لحساب آخر");
      return;
    }
    const current = employees.find((x) => x.id === empTargetId);
    if (!current) return;
    const pwd = empPassword.trim();
    if (!pwd && !current.loginPassword && !current.loginPasswordHash) {
      toast.error("أدخل كلمة المرور للحساب الجديد");
      return;
    }
    let hash = current.loginPasswordHash;
    if (pwd) {
      try {
        hash = await hashAccountPassword(pwd);
      } catch {
        toast.error("تعذر حفظ كلمة المرور على هذا المتصفح");
        return;
      }
    }
    if (!hash) {
      toast.error("أدخل كلمة المرور للحساب الجديد");
      return;
    }
    const next = employees.map((x) =>
      x.id === empTargetId
        ? {
            ...x,
            loginEmail: email,
            loginPassword: undefined,
            loginPasswordHash: hash,
          }
        : x,
    );
    upsertPortalLogin({
      employeeId: empTargetId,
      employeeName: current.name,
      loginEmail: email,
      loginPasswordHash: hash,
    });
    persistEmployees(next);
    toast.success("تم حفظ حساب بوابة الموظف — ادخل بالبريد أو كود الموظف وكلمة المرور");
    setEmpDialog(false);
  };

  const openAddStaff = () => {
    setStaffEdit(null);
    setStaffForm({ name: "", loginEmail: "", loginPassword: "" });
    setStaffPerms(defaultHrPermissions());
    setStaffDialog(true);
  };

  const openEditStaff = (row: HrStaffRecord) => {
    setStaffEdit(row);
    setStaffForm({ name: row.name, loginEmail: row.loginEmail, loginPassword: "" });
    setStaffPerms(normalizePermissions(row.permissions));
    setStaffDialog(true);
  };

  const saveStaffAccount = async () => {
    if (!staffForm.name.trim() || !staffForm.loginEmail.trim()) {
      toast.error("أدخل الاسم والبريد");
      return;
    }
    const emailLower = staffForm.loginEmail.trim().toLowerCase();
    const used = emailUsed(staffForm.loginEmail, { ignoreStaffId: staffEdit?.id });
    if (used === "admin") {
      toast.error("لا يمكن استخدام بريد المدير العام");
      return;
    }
    if (used) {
      toast.error("البريد مستخدم لحساب آخر");
      return;
    }
    const pwd = staffForm.loginPassword.trim();
    if (!staffEdit && !pwd) {
      toast.error("أدخل كلمة المرور للحساب الجديد");
      return;
    }
    if (countGranted(staffPerms) === 0) {
      toast.error("فعّل صلاحية واحدة على الأقل");
      return;
    }
    const newHash = pwd ? await hashAccountPassword(pwd) : undefined;
    if (staffEdit) {
      persistStaff(
        staff.map((x) =>
          x.id === staffEdit.id
            ? {
                ...x,
                name: staffForm.name.trim(),
                loginEmail: staffForm.loginEmail.trim(),
                loginPassword: newHash ? "" : x.loginPassword,
                loginPasswordHash: newHash ?? x.loginPasswordHash,
                permissions: staffPerms,
              }
            : x
        )
      );
      toast.success("تم تحديث حساب الموظف الإداري");
    } else {
      persistStaff([
        {
          id: `HR-${Date.now()}`,
          name: staffForm.name.trim(),
          loginEmail: staffForm.loginEmail.trim(),
          loginPassword: "",
          loginPasswordHash: newHash,
          permissions: staffPerms,
        },
        ...staff,
      ]);
      toast.success("تم إنشاء حساب الموظف الإداري");
    }
    setStaffDialog(false);
    setStaffEdit(null);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="حسابات وصلاحيات الموظفين"
        subtitle="بوابة الموظف للحضور والإجازات، وحسابات الموظفين الإداريين مع صلاحيات الوحدات"
      />

      <Tabs defaultValue="staff" dir="rtl">
        <TabsList className="h-auto flex-wrap">
          <TabsTrigger value="staff">حسابات إدارية وصلاحيات</TabsTrigger>
          <TabsTrigger value="portal">بوابة الموظف</TabsTrigger>
        </TabsList>

        <TabsContent value="staff" className="mt-4 space-y-4">
          <Card className="border-primary/20">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <Shield className="h-5 w-5 text-primary" />
                موظف إداري (مبيعات / مخزن / HR / مالية…)
              </CardTitle>
              <CardDescription>
                أنشئ بريداً وكلمة مرور ثم حدّد الوحدات المسموحة. عند الدخول يرى فقط الشاشات المفعّلة.
                إعدادات النظام وسجل التدقيق تبقى للمدير العام فقط.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex justify-end">
                <Button onClick={openAddStaff}>
                  <Plus className="h-4 w-4 ml-2" />
                  إضافة حساب إداري
                </Button>
              </div>
              <div className="rounded-lg border overflow-hidden">
                <table className="w-full text-sm">
                  <thead className="bg-muted/50">
                    <tr>
                      <th className="text-right p-2 font-medium">الاسم</th>
                      <th className="text-right p-2 font-medium">البريد</th>
                      <th className="text-right p-2 font-medium">الصلاحيات</th>
                      <th className="text-right p-2 font-medium w-24">إجراءات</th>
                    </tr>
                  </thead>
                  <tbody>
                    {staff.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="p-4 text-center text-muted-foreground">
                          لا توجد حسابات إدارية. أضف حساباً وحدّد صلاحياته.
                        </td>
                      </tr>
                    ) : (
                      staff.map((row) => {
                        const perms = normalizePermissions(row.permissions);
                        const granted = countGranted(perms);
                        return (
                          <tr key={row.id} className="border-t">
                            <td className="p-2">{row.name}</td>
                            <td className="p-2 font-mono text-xs" dir="ltr">
                              {row.loginEmail}
                            </td>
                            <td className="p-2">
                              <Badge variant="secondary">{granted} وحدة</Badge>
                            </td>
                            <td className="p-2">
                              <div className="flex gap-1">
                                <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => openEditStaff(row)}>
                                  <Edit className="h-4 w-4" />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-8 w-8 text-destructive"
                                  onClick={() => setStaffDelete(row)}
                                >
                                  <Trash2 className="h-4 w-4" />
                                </Button>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="portal" className="mt-4 space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <UserCog className="h-5 w-5 text-primary" />
                حسابات بوابة الموظف
              </CardTitle>
              <CardDescription>
                الموظف يدخل بنفس البريد وكلمة المرور ويرى حضوره وإجازاته وراتبه ومهامه فقط.
                يمكن أيضاً تعيين الحساب من بطاقة الموظف في الموارد البشرية.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap justify-end gap-2">
                <Button variant="outline" onClick={() => navigate("/hr/employees")}>
                  قائمة الموظفين
                </Button>
                <Button onClick={() => openEmpAccount()} disabled={employees.length === 0}>
                  <KeyRound className="h-4 w-4 ml-2" />
                  تعيين حساب دخول
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                لديهم حساب: {withLogin.length} — بدون حساب: {withoutLogin.length}
              </p>
              <div className="rounded-lg border overflow-hidden">
                <table className="w-full text-sm">
                  <thead className="bg-muted/50">
                    <tr>
                      <th className="text-right p-2 font-medium">الموظف</th>
                      <th className="text-right p-2 font-medium">القسم</th>
                      <th className="text-right p-2 font-medium">بريد الدخول</th>
                      <th className="text-right p-2 font-medium">الحالة</th>
                      <th className="text-right p-2 font-medium w-24">إجراءات</th>
                    </tr>
                  </thead>
                  <tbody>
                    {employees.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="p-4 text-center text-muted-foreground">
                          لا يوجد موظفون. أضفهم أولاً من الموارد البشرية.
                        </td>
                      </tr>
                    ) : (
                      employees.map((row) => {
                        const ok = accountHasLogin(row);
                        return (
                          <tr key={row.id} className="border-t">
                            <td className="p-2">{employeeAccountLabel(row)}</td>
                            <td className="p-2 text-muted-foreground">{row.department}</td>
                            <td className="p-2 font-mono text-xs" dir="ltr">
                              {row.loginEmail || "—"}
                            </td>
                            <td className="p-2">
                              <Badge variant={ok ? "secondary" : "outline"}>{ok ? "حساب مفعّل" : "بدون دخول"}</Badge>
                            </td>
                            <td className="p-2">
                              <div className="flex gap-1">
                                <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => openEmpAccount(row)}>
                                  <KeyRound className="h-4 w-4" />
                                </Button>
                                {ok && (
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    className="h-8 w-8 text-destructive"
                                    onClick={() => setEmpClear(row)}
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </Button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <Dialog open={empDialog} onOpenChange={setEmpDialog}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>حساب بوابة الموظف</DialogTitle>
            <DialogDescription>
              الدخول يفتح شاشات الموظف فقط: حضور، إجازات، راتب، مهام، رسائل.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div>
              <Label>الموظف</Label>
              <Select
                value={empTargetId}
                onValueChange={(id) => {
                  setEmpTargetId(id);
                  const picked = employees.find((x) => x.id === id);
                  if (picked) setEmpEmail(picked.loginEmail || picked.salaryCode || picked.id);
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="اختر موظفاً" />
                </SelectTrigger>
                <SelectContent className="max-h-72">
                  {employees.map((e) => (
                    <SelectItem key={e.id} value={e.id}>
                      {employeeAccountLabel(e)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>بريد الدخول</Label>
              <Input
                type="text"
                inputMode="email"
                dir="ltr"
                className="font-mono"
                autoComplete="username"
                placeholder="email@company.com أو EMP-011"
                value={empEmail}
                onChange={(e) => setEmpEmail(e.target.value)}
              />
            </div>
            <div>
              <Label>كلمة المرور</Label>
              <Input
                type="password"
                dir="ltr"
                placeholder={accountHasLogin(employees.find((x) => x.id === empTargetId)) ? "فارغ = الإبقاء" : ""}
                value={empPassword}
                onChange={(e) => setEmpPassword(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setEmpDialog(false)}>
              إلغاء
            </Button>
            <Button onClick={saveEmpAccount}>حفظ</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={staffDialog} onOpenChange={setStaffDialog}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{staffEdit ? "تعديل حساب إداري" : "حساب إداري جديد"}</DialogTitle>
            <DialogDescription>
              {staffEdit
                ? "اترك كلمة المرور فارغة للإبقاء على الحالية، وعدّل الصلاحيات حسب الحاجة."
                : "سيستخدم الموظف هذا البريد وكلمة المرور في شاشة تسجيل الدخول."}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label>الاسم</Label>
                <Input value={staffForm.name} onChange={(e) => setStaffForm({ ...staffForm, name: e.target.value })} />
              </div>
              <div>
                <Label>بريد الدخول</Label>
                <Input
                  type="email"
                  dir="ltr"
                  className="font-mono"
                  value={staffForm.loginEmail}
                  onChange={(e) => setStaffForm({ ...staffForm, loginEmail: e.target.value })}
                />
              </div>
              <div className="sm:col-span-2">
                <Label>كلمة المرور</Label>
                <Input
                  type="password"
                  dir="ltr"
                  placeholder={staffEdit ? "فارغ = الإبقاء على القديمة" : ""}
                  value={staffForm.loginPassword}
                  onChange={(e) => setStaffForm({ ...staffForm, loginPassword: e.target.value })}
                />
              </div>
            </div>
            <div>
              <Label className="mb-2 block">الصلاحيات</Label>
              <PermissionPicker value={staffPerms} onChange={setStaffPerms} />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setStaffDialog(false)}>
              إلغاء
            </Button>
            <Button onClick={saveStaffAccount}>حفظ</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <DeleteConfirmDialog
        open={!!staffDelete}
        onOpenChange={(o) => {
          if (!o) setStaffDelete(null);
        }}
        title="حذف الحساب الإداري"
        description="هل تريد حذف هذا الحساب؟ لن يتمكن المستخدم من الدخول بعدها."
        onConfirm={() => {
          if (staffDelete) {
            persistStaff(staff.filter((x) => x.id !== staffDelete.id));
            toast.success("تم حذف الحساب");
            setStaffDelete(null);
          }
        }}
      />

      <DeleteConfirmDialog
        open={!!empClear}
        onOpenChange={(o) => {
          if (!o) setEmpClear(null);
        }}
        title="إيقاف حساب بوابة الموظف"
        description="سيتم حذف بريد الدخول وكلمة المرور. بيانات الموظف تبقى كما هي."
        onConfirm={() => {
          if (empClear) {
            removePortalLogin(empClear.id);
            persistEmployees(
              employees.map((x) =>
                x.id === empClear.id ? { ...x, loginEmail: undefined, loginPassword: undefined, loginPasswordHash: undefined } : x
              )
            );
            toast.success("تم إيقاف حساب الدخول");
            setEmpClear(null);
          }
        }}
      />
    </div>
  );
}
