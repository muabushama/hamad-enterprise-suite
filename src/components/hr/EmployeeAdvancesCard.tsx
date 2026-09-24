import { useMemo, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { fmtMoney, n } from "@/lib/islamPayrollEngine";
import { loadEmployeeDebts } from "@/lib/payrollIslamStorage";
import {
  advanceStatusLabel,
  createAdvanceRequest,
  decideAdvanceRequest,
  loadAdvanceRequests,
  requestsForEmployee,
  type AdvanceRequest,
} from "@/lib/payrollAdvances";

export function EmployeeAdvancesCard({
  employeeId,
  employeeName,
  canRequest,
  canReview,
  actor,
}: {
  employeeId: string;
  employeeName: string;
  canRequest?: boolean;
  canReview?: boolean;
  actor?: string;
}) {
  const [tick, setTick] = useState(0);
  const [amount, setAmount] = useState("");
  const [installment, setInstallment] = useState("");
  const [reason, setReason] = useState("");
  const requests = useMemo(() => requestsForEmployee(employeeId), [employeeId, tick]);
  const debts = useMemo(
    () => loadEmployeeDebts().filter((d) => d.employeeId === employeeId),
    [employeeId, tick],
  );

  const submit = () => {
    if (n(amount) <= 0) {
      toast.error("أدخل مبلغ السلفة");
      return;
    }
    createAdvanceRequest({
      employeeId,
      employeeName,
      amount,
      monthlyInstallment: installment,
      reason,
    });
    setAmount("");
    setInstallment("");
    setReason("");
    setTick((t) => t + 1);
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
              <Input value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0" />
            </div>
            <div>
              <Label className="text-xs">قسط السداد الشهري</Label>
              <Input value={installment} onChange={(e) => setInstallment(e.target.value)} placeholder="اختياري" />
            </div>
            <div className="sm:col-span-2">
              <Label className="text-xs">السبب</Label>
              <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="سبب الطلب" />
            </div>
            <Button className="sm:col-span-2" type="button" onClick={submit}>
              طلب سلفة
            </Button>
          </div>
        ) : null}

        <div className="overflow-auto">
          <table className="w-full min-w-[640px] text-xs">
            <thead>
              <tr className="border-b text-right">
                <th className="p-1">التاريخ</th>
                <th className="p-1">المبلغ</th>
                <th className="p-1">القسط</th>
                <th className="p-1">من / إلى</th>
                <th className="p-1">الحالة</th>
                {canReview ? <th className="p-1">إجراء</th> : null}
              </tr>
            </thead>
            <tbody>
              {requests.length === 0 ? (
                <tr>
                  <td colSpan={canReview ? 6 : 5} className="p-3 text-muted-foreground">
                    لا توجد طلبات سلف
                  </td>
                </tr>
              ) : (
                requests.map((r) => (
                  <tr key={r.id} className="border-b">
                    <td className="p-1">{r.requestDate}</td>
                    <td className="p-1 font-semibold">{fmtMoney(n(r.amount))}</td>
                    <td className="p-1">{fmtMoney(n(r.monthlyInstallment))}</td>
                    <td className="p-1">
                      {r.startDate || "—"} → {r.endDate || "—"}
                    </td>
                    <td className="p-1">{advanceStatusLabel(r.status)}</td>
                    {canReview ? (
                      <td className="p-1">
                        {r.status === "pending" ? (
                          <div className="flex gap-1">
                            <Button
                              size="sm"
                              className="h-7 px-2"
                              onClick={() => {
                                decideAdvanceRequest(r.id, "approved", actor || "admin");
                                setTick((t) => t + 1);
                                toast.success("تم اعتماد السلفة وجدول السداد");
                              }}
                            >
                              اعتماد
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 px-2"
                              onClick={() => {
                                decideAdvanceRequest(r.id, "rejected", actor || "admin");
                                setTick((t) => t + 1);
                                toast.message("تم رفض الطلب");
                              }}
                            >
                              رفض
                            </Button>
                          </div>
                        ) : (
                          "—"
                        )}
                      </td>
                    ) : null}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {debts.length > 0 ? (
          <div className="space-y-1 text-xs">
            <p className="font-bold">جدول السداد الحالي</p>
            {debts.map((d) => (
              <p key={d.id} className="text-muted-foreground">
                سلفة {fmtMoney(n(d.total))} — قسط {fmtMoney(n(d.monthlyInstallment))} — متبقي{" "}
                {fmtMoney(Math.max(0, n(d.total) - n(d.paid)))} — السداد من {d.startDate || "—"} إلى {d.endDate || "—"}
              </p>
            ))}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

export function AdminAdvanceInbox({ actor, canEdit }: { actor: string; canEdit: boolean }) {
  const [tick, setTick] = useState(0);
  const pending = useMemo(() => loadAdvanceRequests().filter((r) => r.status === "pending"), [tick]);
  if (!pending.length) return null;
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm">طلبات سلف بانتظار الاعتماد ({pending.length})</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        {pending.map((r: AdvanceRequest) => (
          <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-2 text-xs">
            <div>
              <p className="font-bold">{r.employeeName}</p>
              <p className="text-muted-foreground">
                {fmtMoney(n(r.amount))} · قسط {fmtMoney(n(r.monthlyInstallment))} · {r.requestDate}
                {r.reason ? ` · ${r.reason}` : ""}
              </p>
            </div>
            {canEdit ? (
              <div className="flex gap-1">
                <Button
                  size="sm"
                  className="h-7"
                  onClick={() => {
                    decideAdvanceRequest(r.id, "approved", actor);
                    setTick((t) => t + 1);
                    toast.success(`تم اعتماد سلفة ${r.employeeName}`);
                  }}
                >
                  اعتماد
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7"
                  onClick={() => {
                    decideAdvanceRequest(r.id, "rejected", actor);
                    setTick((t) => t + 1);
                  }}
                >
                  رفض
                </Button>
              </div>
            ) : null}
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
