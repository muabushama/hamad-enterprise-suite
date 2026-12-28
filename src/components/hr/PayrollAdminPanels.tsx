import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "sonner";
import {
  loadCustomPayrollItems,
  loadEmployeeDebts,
  loadPayrollIslamSettings,
  saveCustomPayrollItems,
  saveEmployeeDebts,
  savePayrollIslamSettings,
  type CustomPayrollItem,
  type EmployeeDebt,
  type IslamPayrollSettings,
} from "@/lib/payrollIslamStorage";
import { ERP_EMPLOYEES_CHANGED_EVENT, loadEmployees } from "@/lib/employeesStorage";
import { fmtMoney, n, type TaxBracket } from "@/lib/islamPayrollEngine";
import { isPayrollDemoId } from "@/lib/payrollDemoData";
import { AdminAdvanceInbox } from "@/components/hr/EmployeeAdvancesCard";
import { archiveAdvance, deleteAdvanceRequest, loadAdvanceRequests } from "@/lib/payrollAdvances";
import { notifyPayrollAdvancesChanged } from "@/lib/payrollStorage";
import { logOps } from "@/lib/opsAudit";

export function PayrollSettingsPanel({
  onSaved,
  canEdit,
}: {
  onSaved: () => void;
  canEdit: boolean;
}) {
  const [s, setS] = useState<IslamPayrollSettings>(() => loadPayrollIslamSettings());

  const save = () => {
    savePayrollIslamSettings(s);
    toast.success("تم حفظ إعدادات المرتبات");
    onSaved();
  };

  const patchBracket = (id: string, patch: Partial<TaxBracket>) => {
    setS({
      ...s,
      taxBrackets: s.taxBrackets.map((b) => (b.id === id ? { ...b, ...patch } : b)),
    });
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">الإعدادات القانونية — حد التأمين والنسب قابلة للتعديل؛ معادلات الكشف مقفولة</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-3">
          <Field label="الحد الأدنى التأميني" value={s.insuredMin} onChange={(v) => setS({ ...s, insuredMin: n(v) })} disabled={!canEdit} />
          <Field
            label="نسبة تأمينات العامل"
            value={s.employeeSiRate}
            onChange={(v) => setS({ ...s, employeeSiRate: n(v) })}
            disabled={!canEdit}
            hint="مثال 0.11"
          />
          <Field
            label="نسبة تأمينات الشركة"
            value={s.companySiRate}
            onChange={(v) => setS({ ...s, companySiRate: n(v) })}
            disabled={!canEdit}
            hint="مثال 0.1875 — 0 يعني يدوي"
          />
          <Field
            label="الإعفاء الشخصي السنوي"
            value={s.personalExemptionAnnual}
            onChange={(v) => setS({ ...s, personalExemptionAnnual: n(v) })}
            disabled={!canEdit}
          />
          <Field
            label="أسر الشهداء لكل 10000"
            value={s.martyrsPer10000}
            onChange={(v) => setS({ ...s, martyrsPer10000: n(v) })}
            disabled={!canEdit}
          />
          <div>
            <Label className="text-xs">طريقة حساب أيام الشهر</Label>
            <select
              className="mt-1 flex h-9 w-full rounded-md border bg-background px-2 text-sm"
              value={s.workDaysMode}
              disabled={!canEdit}
              onChange={(e) => {
                const mode = e.target.value as IslamPayrollSettings["workDaysMode"];
                setS({
                  ...s,
                  workDaysMode: mode,
                  workDays: mode === "fixed30" ? 30 : mode === "fixed26" ? 26 : s.workDays,
                });
              }}
            >
              <option value="fixed26">26 يوماً</option>
              <option value="fixed30">30 يوماً</option>
              <option value="custom">عدد مخصص</option>
              <option value="actual">أيام العمل الفعلية من الحضور</option>
            </select>
          </div>
          <Field label="عدد الأيام (إن كان مخصصاً)" value={s.workDays} onChange={(v) => setS({ ...s, workDays: n(v) })} disabled={!canEdit} />
          <Field
            label="ساعات اليوم للتأخير"
            value={s.delayHoursPerDay}
            onChange={(v) => setS({ ...s, delayHoursPerDay: n(v) })}
            disabled={!canEdit}
          />
          <Field
            label="تقسيم المنحة السنوية (أشهر)"
            value={s.annualSplitMonths}
            onChange={(v) => setS({ ...s, annualSplitMonths: n(v) })}
            disabled={!canEdit}
          />
          <Field
            label="نسبة الصرف خلال 12 شهراً"
            value={s.annualRetention}
            onChange={(v) => setS({ ...s, annualRetention: n(v) })}
            disabled={!canEdit}
            hint="0.85 في النموذج"
          />
          <label className="flex items-center gap-2 text-xs sm:col-span-3">
            <input
              type="checkbox"
              checked={s.applyPerformanceToAnnual}
              disabled={!canEdit}
              onChange={(e) => setS({ ...s, applyPerformanceToAnnual: e.target.checked })}
            />
            ضرب المنحة السنوية في معدل الأداء %
          </label>
          <label className="flex items-center gap-2 text-xs sm:col-span-3">
            <input
              type="checkbox"
              checked={s.netSalaryInput !== false}
              disabled={!canEdit}
              onChange={(e) => setS({ ...s, netSalaryInput: e.target.checked })}
            />
            الراتب المدخل صافٍ في اليد — حساب التأمين والضريبة بمعادلة عكسية (عرض منفصل بدون خصمهما من المنصرف)
          </label>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">شرائح ضريبة كسب العمل</CardTitle>
        </CardHeader>
        <CardContent className="overflow-auto">
          <table className="w-full min-w-[640px] text-xs">
            <thead>
              <tr className="border-b text-right">
                <th className="p-1">من (أكبر من)</th>
                <th className="p-1">إلى</th>
                <th className="p-1">النسبة</th>
                <th className="p-1">قيمة ثابتة</th>
                <th className="p-1">أساس الزيادة</th>
              </tr>
            </thead>
            <tbody>
              {s.taxBrackets.map((b) => (
                <tr key={b.id} className="border-b">
                  <td className="p-1">
                    <Input disabled={!canEdit} value={b.from} onChange={(e) => patchBracket(b.id, { from: n(e.target.value) })} />
                  </td>
                  <td className="p-1">
                    <Input disabled={!canEdit} value={b.to ?? ""} onChange={(e) => patchBracket(b.id, { to: n(e.target.value) || undefined })} />
                  </td>
                  <td className="p-1">
                    <Input disabled={!canEdit} value={b.rate} onChange={(e) => patchBracket(b.id, { rate: n(e.target.value) })} />
                  </td>
                  <td className="p-1">
                    <Input disabled={!canEdit} value={b.base} onChange={(e) => patchBracket(b.id, { base: n(e.target.value) })} />
                  </td>
                  <td className="p-1">
                    <Input disabled={!canEdit} value={b.excessFrom} onChange={(e) => patchBracket(b.id, { excessFrom: n(e.target.value) })} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-[11px] text-muted-foreground">
            الضريبة = القيمة الثابتة + (الوعاء − أساس الزيادة) × النسبة، لأول شريحة يكون الوعاء أكبر من حدها.
          </p>
        </CardContent>
      </Card>
      {canEdit ? <Button onClick={save}>حفظ الإعدادات</Button> : null}
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  disabled,
  hint,
}: {
  label: string;
  value: number;
  onChange: (v: string) => void;
  disabled?: boolean;
  hint?: string;
}) {
  return (
    <div>
      <Label className="text-xs">{label}</Label>
      <Input type="number" step="any" min={0} disabled={disabled} value={value} onChange={(e) => onChange(e.target.value)} />
      {hint ? <p className="text-[11px] text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

export function PayrollCustomItemsPanel({ canEdit, onChanged }: { canEdit: boolean; onChanged: () => void }) {
  const [items, setItems] = useState<CustomPayrollItem[]>(() => loadCustomPayrollItems());
  const employees = loadEmployees([]);

  const persist = (next: CustomPayrollItem[]) => {
    setItems(next);
    saveCustomPayrollItems(next);
    onChanged();
  };

  const add = () => {
    persist([
      ...items,
      {
        id: `CI-${Date.now()}`,
        name: "بدل جديد",
        kind: "addition",
        entersInsurance: false,
        entersTax: true,
        monthly: true,
        amountMode: "fixed",
        defaultAmount: "0",
        applyTo: "all",
        employeeIds: [],
        active: true,
      },
    ]);
  };

  return (
    <Card>
      <CardHeader className="pb-2 flex-row items-center justify-between">
        <CardTitle className="text-sm">إضافات واستقطاعات مخصصة</CardTitle>
        {canEdit ? (
          <Button size="sm" onClick={add}>
            بند جديد
          </Button>
        ) : null}
      </CardHeader>
      <CardContent className="space-y-3">
        {items.length === 0 ? <p className="text-xs text-muted-foreground">لا توجد بنود مخصصة.</p> : null}
        {items.map((item) => (
          <div key={item.id} className="grid gap-2 rounded-lg border p-3 sm:grid-cols-4">
            <Input disabled={!canEdit} value={item.name} onChange={(e) => persist(items.map((i) => (i.id === item.id ? { ...i, name: e.target.value } : i)))} />
            <select
              className="h-9 rounded-md border bg-background px-2 text-sm"
              disabled={!canEdit}
              value={item.kind}
              onChange={(e) => persist(items.map((i) => (i.id === item.id ? { ...i, kind: e.target.value as CustomPayrollItem["kind"] } : i)))}
            >
              <option value="addition">إضافة</option>
              <option value="deduction">استقطاع</option>
            </select>
            <Input
              disabled={!canEdit}
              value={item.defaultAmount}
              onChange={(e) => persist(items.map((i) => (i.id === item.id ? { ...i, defaultAmount: e.target.value } : i)))}
            />
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <label>
                <input
                  type="checkbox"
                  checked={item.entersTax}
                  disabled={!canEdit}
                  onChange={(e) => persist(items.map((i) => (i.id === item.id ? { ...i, entersTax: e.target.checked } : i)))}
                />{" "}
                يدخل الضريبة
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={item.entersInsurance}
                  disabled={!canEdit}
                  onChange={(e) => persist(items.map((i) => (i.id === item.id ? { ...i, entersInsurance: e.target.checked } : i)))}
                />{" "}
                يدخل التأمين
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={item.active}
                  disabled={!canEdit}
                  onChange={(e) => persist(items.map((i) => (i.id === item.id ? { ...i, active: e.target.checked } : i)))}
                />{" "}
                نشط
              </label>
            </div>
            <select
              className="h-9 rounded-md border bg-background px-2 text-sm sm:col-span-2"
              disabled={!canEdit}
              value={item.applyTo}
              onChange={(e) => persist(items.map((i) => (i.id === item.id ? { ...i, applyTo: e.target.value as CustomPayrollItem["applyTo"] } : i)))}
            >
              <option value="all">كل الموظفين</option>
              <option value="selected">موظفون محددون</option>
            </select>
            {item.applyTo === "selected" ? (
              <select
                multiple
                className="h-20 rounded-md border bg-background px-2 text-xs sm:col-span-2"
                disabled={!canEdit}
                value={item.employeeIds}
                onChange={(e) =>
                  persist(
                    items.map((i) =>
                      i.id === item.id ? { ...i, employeeIds: Array.from(e.target.selectedOptions).map((o) => o.value) } : i,
                    ),
                  )
                }
              >
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.name}
                  </option>
                ))}
              </select>
            ) : null}
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

export function PayrollDebtsPanel({ canEdit, actor = "admin", onChanged }: { canEdit: boolean; actor?: string; onChanged?: () => void }) {
  const [rows, setRows] = useState<EmployeeDebt[]>(() => loadEmployeeDebts().filter((d) => !isPayrollDemoId(d.employeeId)));
  const [employees, setEmployees] = useState(() => loadEmployees([]));
  const requests = loadAdvanceRequests();

  useEffect(() => {
    const refresh = () => {
      setEmployees(loadEmployees([]));
      setRows(loadEmployeeDebts().filter((d) => !isPayrollDemoId(d.employeeId)));
    };
    window.addEventListener(ERP_EMPLOYEES_CHANGED_EVENT, refresh);
    window.addEventListener("erp-payroll-advances-updated", refresh);
    return () => {
      window.removeEventListener(ERP_EMPLOYEES_CHANGED_EVENT, refresh);
      window.removeEventListener("erp-payroll-advances-updated", refresh);
    };
  }, []);

  const persist = (next: EmployeeDebt[], summary?: string) => {
    setRows(next);
    saveEmployeeDebts(next);
    if (summary) {
      logOps({
        module: "السلف",
        action: "تعديل",
        recordId: "debts",
        by: actor,
        summary,
      });
    }
    onChanged?.();
  };

  return (
    <div className="space-y-4">
    <AdminAdvanceInbox
      actor={actor}
      canEdit={canEdit}
      onApproved={() => {
        setRows(loadEmployeeDebts().filter((d) => !isPayrollDemoId(d.employeeId)));
        onChanged?.();
      }}
    />
    <Card>
      <CardHeader className="pb-2 flex-row items-center justify-between">
        <CardTitle className="text-sm">المديونيات والسلف</CardTitle>
        {canEdit ? (
          <Button
            size="sm"
            onClick={() => {
              const e = employees[0];
              if (!e) {
                toast.error("أضف موظفين أولاً");
                return;
              }
              persist(
                [
                  ...rows,
                  {
                    id: `DB-${Date.now()}`,
                    employeeId: e.id,
                    employeeName: e.name,
                    total: "0",
                    paid: "0",
                    monthlyInstallment: "0",
                    remaining: "0",
                    startDate: "",
                    endDate: "",
                  },
                ],
                `إضافة مديونية يدوية لـ ${e.name}`,
              );
            }}
          >
            مديونية جديدة
          </Button>
        ) : null}
      </CardHeader>
      <CardContent className="overflow-auto">
        <table className="w-full min-w-[900px] text-xs">
          <thead>
            <tr className="border-b text-right">
              <th className="p-1">الموظف</th>
              <th className="p-1">الإجمالي</th>
              <th className="p-1">المسدد</th>
              <th className="p-1">القسط الشهري</th>
              <th className="p-1">المتبقي</th>
              <th className="p-1">من</th>
              <th className="p-1">إلى</th>
              <th className="p-1">إجراءات</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((d) => {
              const linked = requests.find((r) => r.debtId === d.id || (r.employeeId === d.employeeId && r.status === "approved"));
              const editable = canEdit;
              return (
              <tr key={d.id} className="border-b">
                <td className="p-1">
                  <select
                    className="h-8 w-full rounded border bg-background"
                    disabled={!editable}
                    value={d.employeeId}
                    onChange={(e) => {
                      const emp = employees.find((x) => x.id === e.target.value);
                      persist(rows.map((r) => (r.id === d.id ? { ...r, employeeId: e.target.value, employeeName: emp?.name || "" } : r)));
                    }}
                  >
                    {employees.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.name}
                      </option>
                    ))}
                  </select>
                </td>
                {(["total", "paid", "monthlyInstallment"] as const).map((k) => (
                  <td key={k} className="p-1">
                    <Input
                      disabled={!editable}
                      value={d[k]}
                      onChange={(e) => persist(rows.map((r) => (r.id === d.id ? { ...r, [k]: e.target.value } : r)))}
                    />
                  </td>
                ))}
                <td className="p-1 font-semibold">{fmtMoney(Math.max(0, n(d.total) - n(d.paid)))}</td>
                <td className="p-1">
                  <Input type="date" disabled={!editable} value={d.startDate} onChange={(e) => persist(rows.map((r) => (r.id === d.id ? { ...r, startDate: e.target.value } : r)))} />
                </td>
                <td className="p-1">
                  <Input type="date" disabled={!editable} value={d.endDate} onChange={(e) => persist(rows.map((r) => (r.id === d.id ? { ...r, endDate: e.target.value } : r)))} />
                </td>
                <td className="p-1">
                  {canEdit ? (
                    <div className="flex flex-col gap-1">
                      {linked ? (
                        <>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7"
                            type="button"
                            onClick={() => {
                              archiveAdvance(linked.id, actor, "collecting");
                              notifyPayrollAdvancesChanged();
                              persist(loadEmployeeDebts().filter((x) => !isPayrollDemoId(x.employeeId)));
                              toast.success("نُقلت إلى أرشيف تحت التحصيل");
                            }}
                          >
                            تحت التحصيل
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7"
                            type="button"
                            onClick={() => {
                              archiveAdvance(linked.id, actor, "collected");
                              notifyPayrollAdvancesChanged();
                              persist(loadEmployeeDebts().filter((x) => !isPayrollDemoId(x.employeeId)));
                              toast.success("نُقلت إلى أرشيف تم التحصيل");
                            }}
                          >
                            تم التحصيل
                          </Button>
                          <Button
                            size="sm"
                            variant="destructive"
                            className="h-7"
                            type="button"
                            onClick={() => {
                              if (!window.confirm("حذف السلفة والمديونية؟")) return;
                              deleteAdvanceRequest(linked.id, actor);
                              notifyPayrollAdvancesChanged();
                              persist(loadEmployeeDebts().filter((x) => !isPayrollDemoId(x.employeeId)), `حذف مديونية ${d.employeeName}`);
                              toast.success("تم الحذف");
                            }}
                          >
                            حذف
                          </Button>
                        </>
                      ) : (
                        <Button
                          size="sm"
                          variant="destructive"
                          className="h-7"
                          type="button"
                          onClick={() => {
                            persist(rows.filter((x) => x.id !== d.id), `حذف مديونية ${d.employeeName}`);
                          }}
                        >
                          حذف
                        </Button>
                      )}
                    </div>
                  ) : null}
                </td>
              </tr>
              );
            })}
          </tbody>
        </table>
      </CardContent>
    </Card>
    </div>
  );
}
