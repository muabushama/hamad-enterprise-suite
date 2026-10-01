import { useEffect, useMemo, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import { fmtMoney, n, periodKeyOf } from "@/lib/islamPayrollEngine";
import { employeeSalaryAmount, loadEmployeeDebts } from "@/lib/payrollIslamStorage";
import { applyDebtInstallmentsToPayroll, currentPeriodKey, notifyPayrollAdvancesChanged } from "@/lib/payrollStorage";
import { ERP_CLOUD_SYNC_EVENT } from "@/lib/cloudSync";
import {
  advancePlanSummary,
  advanceStatusLabel,
  createAdvanceRequest,
  decideAdvanceRequest,
  endDateFromPlan,
  installmentFromPercent,
  loadAdvanceRequests,
  monthsCovered,
  requestsForEmployee,
  suggestMonthlyInstallment,
  updateAdvancePlan,
  type AdvanceDeductMode,
  type AdvanceRequest,
} from "@/lib/payrollAdvances";

export type AdvancePlanDraft = {
  months: string;
  installment: string;
  percent: string;
  startDate: string;
  endDate: string;
  deductFromSalary: boolean;
  deductMode: AdvanceDeductMode;
};

function emptyPlan(amount: number, salary: number): AdvancePlanDraft {
  const startDate = new Date().toISOString().slice(0, 10);
  return {
    months: "",
    installment: amount > 0 ? "" : "0",
    percent: salary > 0 ? "" : "",
    startDate,
    endDate: "",
    deductFromSalary: true,
    deductMode: "amount",
  };
}

function planFromRequest(r: AdvanceRequest, salary: number): AdvancePlanDraft {
  const months = String(r.months || "");
  const startDate = r.startDate || new Date().toISOString().slice(0, 10);
  return {
    months,
    installment:
      r.monthlyInstallment && n(r.monthlyInstallment) > 0
        ? r.monthlyInstallment
        : r.months
          ? suggestMonthlyInstallment(n(r.amount), r.months)
          : "",
    percent: r.percentOfSalary || (salary > 0 && n(r.monthlyInstallment) > 0 ? String(Math.round((n(r.monthlyInstallment) / salary) * 10000) / 100) : ""),
    startDate,
    endDate: r.endDate || (r.months ? endDateFromPlan(startDate, r.months) : ""),
    deductFromSalary: r.deductFromSalary !== false,
    deductMode: r.deductMode === "percent" ? "percent" : "amount",
  };
}

function draftToApproval(plan: AdvancePlanDraft) {
  return {
    months: Math.max(1, Math.floor(Number(plan.months) || (plan.startDate && plan.endDate ? monthsCovered(plan.startDate, plan.endDate) : 1))),
    monthlyInstallment: plan.installment,
    percentOfSalary: plan.percent,
    startDate: plan.startDate,
    endDate: plan.endDate || undefined,
    deductFromSalary: plan.deductFromSalary,
    deductMode: plan.deductMode,
  };
}

function validatePlan(plan: AdvancePlanDraft) {
  if (!plan.startDate) return "حدد تاريخ بداية السداد";
  const months = Number(plan.months);
  if ((!months || months < 1) && !plan.endDate) return "حدد عدد الأشهر أو تاريخ نهاية السداد";
  if (plan.endDate && plan.endDate < plan.startDate) return "تاريخ النهاية لازم يكون بعد البداية";
  if (!plan.deductFromSalary) return "";
  if (plan.deductMode === "percent") {
    if (n(plan.percent) <= 0) return "حدد نسبة الخصم من المرتب";
  } else if (n(plan.installment) <= 0) {
    return "حدد قيمة القسط الشهري";
  }
  return "";
}

function ApprovePlanFields({
  amount,
  salary,
  plan,
  setPlan,
}: {
  amount: number;
  salary: number;
  plan: AdvancePlanDraft;
  setPlan: (next: AdvancePlanDraft) => void;
}) {
  const monthsNum = Math.max(1, Math.floor(Number(plan.months) || 1));
  const computedPercent = plan.deductMode === "percent" ? installmentFromPercent(salary, n(plan.percent)) : plan.installment;
  const previewEnd = plan.endDate || (plan.months ? endDateFromPlan(plan.startDate, monthsNum) : "");

  return (
    <div className="space-y-2 rounded-lg border bg-muted/20 p-3">
      <p className="text-[11px] text-muted-foreground">
        الخطة دي لهذا الموظف وهذا الطلب فقط. الراتب الحالي {salary > 0 ? fmtMoney(salary) : "غير مسجّل"}.
      </p>
      <div className="flex items-center justify-between gap-3 rounded-md border bg-background px-3 py-2">
        <div>
          <Label className="text-xs">سحب القسط من المرتب</Label>
          <p className="text-[11px] text-muted-foreground">لو اتقفلت، السلفة تتقيد من غير خصم تلقائي</p>
        </div>
        <Switch checked={plan.deductFromSalary} onCheckedChange={(v) => setPlan({ ...plan, deductFromSalary: v })} />
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <div>
          <Label className="text-xs">عدد أشهر السداد</Label>
          <Input
            type="number"
            min={1}
            placeholder="مثال: 10"
            value={plan.months}
            onChange={(e) => {
              const months = e.target.value;
              const m = Math.max(1, Math.floor(Number(months) || 1));
              setPlan({
                ...plan,
                months,
                endDate: plan.startDate ? endDateFromPlan(plan.startDate, m) : plan.endDate,
                installment:
                  plan.deductMode === "amount" && n(amount) > 0 && Number(months) > 0
                    ? suggestMonthlyInstallment(amount, m)
                    : plan.installment,
              });
            }}
          />
        </div>
        <div>
          <Label className="text-xs">بداية السداد</Label>
          <Input
            type="date"
            dir="ltr"
            value={plan.startDate}
            onChange={(e) => {
              const startDate = e.target.value;
              setPlan({
                ...plan,
                startDate,
                endDate: plan.months ? endDateFromPlan(startDate, monthsNum) : plan.endDate,
              });
            }}
          />
        </div>
        <div>
          <Label className="text-xs">نهاية السداد</Label>
          <Input
            type="date"
            dir="ltr"
            value={plan.endDate}
            onChange={(e) => {
              const endDate = e.target.value;
              setPlan({
                ...plan,
                endDate,
                months: startAndEnd(plan.startDate, endDate) || plan.months,
              });
            }}
          />
        </div>
        <div>
          <Label className="text-xs">طريقة القسط</Label>
          <select
            className="h-9 w-full rounded-md border bg-background px-2 text-sm"
            value={plan.deductMode}
            onChange={(e) => setPlan({ ...plan, deductMode: e.target.value === "percent" ? "percent" : "amount" })}
          >
            <option value="amount">مبلغ ثابت شهرياً</option>
            <option value="percent">نسبة من مرتب الموظف</option>
          </select>
        </div>
        {plan.deductMode === "percent" ? (
          <div>
            <Label className="text-xs">النسبة من المرتب %</Label>
            <Input
              value={plan.percent}
              onChange={(e) => setPlan({ ...plan, percent: e.target.value })}
              placeholder="مثال: 15"
            />
            <p className="mt-1 text-[11px] text-muted-foreground">
              القسط ≈ {fmtMoney(n(computedPercent))} {salary > 0 ? `من ${fmtMoney(salary)}` : ""}
            </p>
          </div>
        ) : (
          <div>
            <Label className="text-xs">القسط الشهري</Label>
            <Input
              value={plan.installment}
              onChange={(e) => setPlan({ ...plan, installment: e.target.value })}
              placeholder="مثال: 1500"
            />
          </div>
        )}
      </div>
      <p className="text-[11px] font-medium">
        {plan.deductFromSalary
          ? `هيتخصم ${fmtMoney(n(plan.deductMode === "percent" ? computedPercent : plan.installment))} شهرياً من ${plan.startDate || "—"} إلى ${previewEnd || "—"}`
          : `هتتقيد السلفة من غير خصم من المرتب · ${plan.startDate || "—"} → ${previewEnd || "—"}`}
      </p>
    </div>
  );
}

function startAndEnd(startDate: string, endDate: string) {
  if (!startDate || !endDate || endDate < startDate) return "";
  return String(monthsCovered(startDate, endDate));
}

function refreshPayrollFromDebts(startDate: string, endDate?: string) {
  const periods = new Set<string>([currentPeriodKey()]);
  for (const iso of [startDate, endDate]) {
    if (!iso) continue;
    const d = new Date(`${iso}T12:00:00`);
    if (!Number.isNaN(d.getTime())) periods.add(periodKeyOf(d.getFullYear(), d.getMonth()));
  }
  for (const key of periods) applyDebtInstallmentsToPayroll(key, true);
  notifyPayrollAdvancesChanged();
}

export function EmployeeAdvancesCard({
  employeeId,
  employeeName,
  canRequest,
  canReview,
  actor,
  onChanged,
}: {
  employeeId: string;
  employeeName: string;
  canRequest?: boolean;
  canReview?: boolean;
  actor?: string;
  onChanged?: () => void;
}) {
  const [tick, setTick] = useState(0);
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const requests = useMemo(() => requestsForEmployee(employeeId), [employeeId, tick]);
  const debts = useMemo(
    () => loadEmployeeDebts().filter((d) => d.employeeId === employeeId && n(d.remaining) > 0),
    [employeeId, tick],
  );

  useEffect(() => {
    const refresh = () => setTick((t) => t + 1);
    window.addEventListener(ERP_CLOUD_SYNC_EVENT, refresh);
    window.addEventListener("erp-payroll-advances-updated", refresh);
    return () => {
      window.removeEventListener(ERP_CLOUD_SYNC_EVENT, refresh);
      window.removeEventListener("erp-payroll-advances-updated", refresh);
    };
  }, []);

  const bump = () => {
    setTick((t) => t + 1);
    onChanged?.();
  };

  const submit = () => {
    if (n(amount) <= 0) {
      toast.error("أدخل مبلغ السلفة");
      return;
    }
    createAdvanceRequest({
      employeeId,
      employeeName,
      amount,
      reason,
    });
    setAmount("");
    setReason("");
    bump();
    notifyPayrollAdvancesChanged();
    toast.success("تم إرسال طلب السلفة للإدارة");
  };

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm">السلف والمديونية</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {canRequest ? (
          <div className="grid gap-2 rounded-xl border bg-muted/30 p-3 sm:grid-cols-2">
            <div>
              <Label className="text-xs">مبلغ السلفة</Label>
              <Input value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="مثال: 15000" />
            </div>
            <div className="sm:col-span-2">
              <Label className="text-xs">السبب</Label>
              <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="سبب الطلب" />
            </div>
            <p className="sm:col-span-2 text-[11px] text-muted-foreground">
              الإدارة تعتمد أو ترفض، وتحدد لهذا الطلب فقط مدة السداد والتواريخ وهل يتخصم من المرتب بمبلغ أو نسبة.
            </p>
            <Button className="sm:col-span-2" type="button" onClick={submit}>
              طلب سلفة
            </Button>
          </div>
        ) : null}

        <div className="space-y-3">
          {requests.length === 0 ? (
            <p className="text-xs text-muted-foreground">لا توجد طلبات سلف</p>
          ) : (
            requests.map((r) => (
              <RequestCard
                key={r.id}
                request={r}
                canReview={!!canReview}
                actor={actor || "admin"}
                onChanged={bump}
              />
            ))
          )}
        </div>

        {debts.length > 0 ? (
          <div className="space-y-1 text-xs">
            <p className="font-bold">جدول السداد الحالي</p>
            {debts.map((d) => (
              <p key={d.id} className="text-muted-foreground">
                سلفة {fmtMoney(n(d.total))} —{" "}
                {d.deductFromSalary === false
                  ? "بدون خصم من المرتب"
                  : d.deductMode === "percent"
                    ? `خصم ${d.percentOfSalary || "0"}٪ من المرتب`
                    : `قسط ${fmtMoney(n(d.monthlyInstallment))} شهرياً`}{" "}
                — متبقي {fmtMoney(Math.max(0, n(d.total) - n(d.paid)))} — من {d.startDate || "—"} إلى {d.endDate || "—"}
              </p>
            ))}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

function RequestCard({
  request: r,
  canReview,
  actor,
  onChanged,
}: {
  request: AdvanceRequest;
  canReview: boolean;
  actor: string;
  onChanged: () => void;
}) {
  const salary = employeeSalaryAmount(r.employeeId, r.employeeName);
  const [plan, setPlan] = useState<AdvancePlanDraft>(() =>
    r.status === "pending" ? emptyPlan(n(r.amount), salary) : planFromRequest(r, salary),
  );
  const [editing, setEditing] = useState(r.status === "pending");

  const apply = (mode: "approve" | "update") => {
    const error = validatePlan(plan);
    if (error) {
      toast.error(error);
      return;
    }
    const payload = draftToApproval(plan);
    if (mode === "approve") decideAdvanceRequest(r.id, "approved", actor, payload);
    else updateAdvancePlan(r.id, actor, payload);
    refreshPayrollFromDebts(payload.startDate, payload.endDate);
    onChanged();
    setEditing(false);
    toast.success(mode === "approve" ? "تم اعتماد السلفة بجدول السداد الخاص بالموظف" : "تم تحديث جدول السداد لهذا الموظف");
  };

  return (
    <div className="space-y-2 rounded-lg border p-3 text-xs">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="font-bold">
            {fmtMoney(n(r.amount))} · {r.requestDate}
          </p>
          <p className="text-muted-foreground">{r.reason || "بدون سبب"}</p>
          {r.status === "approved" ? <p className="mt-1">{advancePlanSummary(r)}</p> : null}
        </div>
        <p className="font-semibold">{advanceStatusLabel(r.status)}</p>
      </div>
      {canReview && r.status === "pending" ? (
        <>
          <ApprovePlanFields amount={n(r.amount)} salary={salary} plan={plan} setPlan={setPlan} />
          <div className="flex gap-1">
            <Button size="sm" className="h-7 px-2" type="button" onClick={() => apply("approve")}>
              اعتماد
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-7 px-2"
              type="button"
              onClick={() => {
                decideAdvanceRequest(r.id, "rejected", actor);
                notifyPayrollAdvancesChanged();
                onChanged();
                toast.message("تم رفض الطلب");
              }}
            >
              رفض
            </Button>
          </div>
        </>
      ) : null}
      {canReview && r.status === "approved" ? (
        editing ? (
          <>
            <ApprovePlanFields amount={n(r.amount)} salary={salary} plan={plan} setPlan={setPlan} />
            <div className="flex gap-1">
              <Button size="sm" className="h-7 px-2" type="button" onClick={() => apply("update")}>
                حفظ الجدول
              </Button>
              <Button size="sm" variant="outline" className="h-7 px-2" type="button" onClick={() => setEditing(false)}>
                إلغاء
              </Button>
            </div>
          </>
        ) : (
          <Button size="sm" variant="outline" className="h-7 px-2" type="button" onClick={() => {
            setPlan(planFromRequest(r, salary));
            setEditing(true);
          }}>
            تعديل جدول هذا الموظف
          </Button>
        )
      ) : null}
    </div>
  );
}

export function AdminAdvanceInbox({
  actor,
  canEdit,
  onApproved,
}: {
  actor: string;
  canEdit: boolean;
  onApproved?: () => void;
}) {
  const [tick, setTick] = useState(0);
  const pending = useMemo(() => loadAdvanceRequests().filter((r) => r.status === "pending"), [tick]);
  const [plans, setPlans] = useState<Record<string, AdvancePlanDraft>>({});

  useEffect(() => {
    const refresh = () => setTick((t) => t + 1);
    window.addEventListener(ERP_CLOUD_SYNC_EVENT, refresh);
    window.addEventListener("erp-payroll-advances-updated", refresh);
    return () => {
      window.removeEventListener(ERP_CLOUD_SYNC_EVENT, refresh);
      window.removeEventListener("erp-payroll-advances-updated", refresh);
    };
  }, []);

  useEffect(() => {
    setPlans((prev) => {
      const next = { ...prev };
      for (const r of pending) {
        if (next[r.id]) continue;
        next[r.id] = emptyPlan(n(r.amount), employeeSalaryAmount(r.employeeId, r.employeeName));
      }
      return next;
    });
  }, [pending]);

  if (!pending.length) return null;

  const finishApprove = (r: AdvanceRequest, plan: AdvancePlanDraft) => {
    const error = validatePlan(plan);
    if (error) {
      toast.error(error);
      return;
    }
    const payload = draftToApproval(plan);
    decideAdvanceRequest(r.id, "approved", actor, payload);
    refreshPayrollFromDebts(payload.startDate, payload.endDate);
    setTick((t) => t + 1);
    onApproved?.();
    toast.success(`تم اعتماد سلفة ${r.employeeName} بجدول سداد خاص به`);
  };

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm">طلبات سلف بانتظار الاعتماد ({pending.length})</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {pending.map((r: AdvanceRequest) => {
          const salary = employeeSalaryAmount(r.employeeId, r.employeeName);
          const plan = plans[r.id] || emptyPlan(n(r.amount), salary);
          return (
            <div key={r.id} className="space-y-2 rounded-lg border p-3 text-xs">
              <div>
                <p className="font-bold">{r.employeeName}</p>
                <p className="text-muted-foreground">
                  مبلغ الطلب {fmtMoney(n(r.amount))} · {r.requestDate}
                  {r.reason ? ` · ${r.reason}` : ""}
                </p>
              </div>
              {canEdit ? (
                <>
                  <ApprovePlanFields
                    amount={n(r.amount)}
                    salary={salary}
                    plan={plan}
                    setPlan={(next) => setPlans((p) => ({ ...p, [r.id]: next }))}
                  />
                  <div className="flex gap-1">
                    <Button size="sm" className="h-7" type="button" onClick={() => finishApprove(r, plan)}>
                      اعتماد
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7"
                      type="button"
                      onClick={() => {
                        decideAdvanceRequest(r.id, "rejected", actor);
                        notifyPayrollAdvancesChanged();
                        setTick((t) => t + 1);
                      }}
                    >
                      رفض
                    </Button>
                  </div>
                </>
              ) : null}
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
