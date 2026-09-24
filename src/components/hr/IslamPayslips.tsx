import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Printer, Download } from "lucide-react";
import { ERP_CLOUD_SYNC_EVENT } from "@/lib/cloudSync";
import { fmtMoney, n, parsePeriodKey } from "@/lib/islamPayrollEngine";
import { currentPeriodKey, islamFromPayrollRow, type PayrollStoredRow } from "@/lib/payrollStorage";
import type { CommissionStoredRow } from "@/lib/payrollIslamStorage";
import { payslipRowForEmployee } from "@/lib/payrollEmployeeSync";

export function printPayrollHtml(title: string, inner: string) {
  const pw = window.open("", "_blank");
  if (!pw) return;
  pw.document.write(`<!DOCTYPE html><html dir="rtl"><head><meta charset="utf-8"><title>${title}</title>
    <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;800&display=swap" rel="stylesheet">
    <style>
      *{box-sizing:border-box;margin:0;padding:0}
      body{font-family:Cairo,sans-serif;direction:rtl;padding:16px;color:#1a1a2e;background:#fff}
      table{width:100%;border-collapse:collapse;font-size:12px}
      th,td{border:1px solid #cbd5e1;padding:6px 8px}
      th{background:#f1f5f9;font-weight:700}
      .title{font-size:16px;font-weight:800;margin-bottom:8px}
      .grid2{display:grid;grid-template-columns:1fr 1fr;gap:16px}
      @media print{button{display:none!important}body{padding:0}}
    </style>
  </head><body>${inner}
    <div style="text-align:center;margin-top:16px"><button onclick="window.print()" style="background:#1a1a2e;color:#fff;border:0;padding:8px 24px;border-radius:8px;font-family:Cairo;cursor:pointer">طباعة</button></div>
  </body></html>`);
  pw.document.close();
}

function Line({ label, value, bold }: { label: string; value: string | number; bold?: boolean }) {
  return (
    <div className={`flex items-center justify-between gap-3 border-b py-1 text-xs ${bold ? "font-bold" : ""}`}>
      <span className="text-muted-foreground">{label}</span>
      <strong className="tabular-nums">{typeof value === "number" ? fmtMoney(value) : value}</strong>
    </div>
  );
}

export function SalaryPayslips({
  row,
  monthLabel,
  year,
}: {
  row: PayrollStoredRow;
  monthLabel: string;
  year: number;
}) {
  const c = islamFromPayrollRow(row);
  const leftTotal = c.workerSalary + c.totalExtra + c.namedExtra;
  const leftDeducted = c.withdrawals + c.debtRepayment + c.penaltyAbsenceValue + c.otherPenalty1 + c.otherPenalty2;
  const leftNet = leftTotal - leftDeducted;

  const rightEarn = c.grossDue + c.extraDailyBonus + c.monthlyReward + c.completionReward;
  const absenceValue = c.dailyWage * c.absenceDelayDays;
  const rightDeducted = absenceValue + c.otherPenalty1 + c.otherPenalty2 + c.insuranceAmount;
  const rightNet = rightEarn - rightDeducted;
  const rightAfterWd = rightNet - c.withdrawals - c.debtRepayment;

  const print = () => {
    printPayrollHtml(
      `بون الموظف — ${c.name}`,
      `<div class="title">بون الظاهر الموظف — ${c.name} — ${monthLabel} ${year}</div>
      <div class="grid2">
        <table>
          <tr><th colspan="2">البيان التفصيلي</th></tr>
          <tr><td>الكود</td><td>${c.code || row.id}</td></tr>
          <tr><td>الاسم</td><td>${c.name}</td></tr>
          <tr><td>الراتب الأساسي</td><td>${fmtMoney(c.workerSalary)}</td></tr>
          <tr><td>بدلات 1</td><td>${fmtMoney(c.allowances)}</td></tr>
          <tr><td>بدلات 2</td><td>${fmtMoney(c.workIncentive)}</td></tr>
          <tr><td>بدلات 3</td><td>${fmtMoney(c.monthlyReward)}</td></tr>
          <tr><td>بدلات 4</td><td>${fmtMoney(c.completionReward)}</td></tr>
          <tr><td>بدلات 5</td><td>${fmtMoney(c.extraDailyBonus)}</td></tr>
          <tr><td>إضافي آخر</td><td>${fmtMoney(c.namedExtra)}</td></tr>
          <tr><td>الإجمالي</td><td>${fmtMoney(leftTotal)}</td></tr>
          <tr><td>مسحوبات</td><td>${fmtMoney(c.withdrawals)}</td></tr>
          <tr><td>مديونية</td><td>${fmtMoney(c.debtRepayment)}</td></tr>
          <tr><td>عدد أيام الغياب</td><td>${c.absenceDelayDays}</td></tr>
          <tr><td>عدد أيام الجزاءات</td><td>${c.penaltyDays}</td></tr>
          <tr><td>قيمة أيام الجزاء والغياب</td><td>${fmtMoney(c.penaltyAbsenceValue)}</td></tr>
          <tr><td>قيمة جزاء 1</td><td>${fmtMoney(c.otherPenalty1)}</td></tr>
          <tr><td>قيمة جزاء 2</td><td>${fmtMoney(c.otherPenalty2)}</td></tr>
          <tr><td>إجمالي المستقطع</td><td>${fmtMoney(leftDeducted)}</td></tr>
          <tr><td>صافي الراتب</td><td>${fmtMoney(leftNet)}</td></tr>
        </table>
        <table>
          <tr><th colspan="2">الإجماليات</th></tr>
          <tr><td>إجمالي الراتب</td><td>${fmtMoney(c.grossDue)}</td></tr>
          <tr><td>ساعات العمل الإضافية</td><td>${fmtMoney(c.extraDailyBonus)}</td></tr>
          <tr><td>مكافآت إضافية</td><td>${fmtMoney(c.monthlyReward + c.completionReward)}</td></tr>
          <tr><td>الإجمالي</td><td>${fmtMoney(rightEarn)}</td></tr>
          <tr><td>غياب وإجازات</td><td>${fmtMoney(absenceValue)}</td></tr>
          <tr><td>جزاء آخر</td><td>${fmtMoney(c.otherPenalty1 + c.otherPenalty2)}</td></tr>
          <tr><td>التأمينات</td><td>${fmtMoney(c.insuranceAmount)}</td></tr>
          <tr><td>إجمالي المستقطع</td><td>${fmtMoney(rightDeducted)}</td></tr>
          <tr><td>صافي الراتب</td><td>${fmtMoney(rightNet)}</td></tr>
          <tr><td>مسحوبات</td><td>${fmtMoney(c.withdrawals)}</td></tr>
          <tr><td>مديونية</td><td>${fmtMoney(c.debtRepayment)}</td></tr>
          <tr><td>الصافي بعد المسحوبات</td><td>${fmtMoney(rightAfterWd)}</td></tr>
        </table>
      </div>`,
    );
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-bold">بون الظاهر الموظف — {row.name}</h3>
        <Button size="sm" variant="outline" onClick={print}>
          <Printer className="ml-1 h-4 w-4" />
          طباعة البون
        </Button>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border bg-card p-4">
          <p className="mb-2 text-xs font-semibold text-muted-foreground">الكود {c.code || row.id} — {c.name}</p>
          <Line label="الراتب الأساسي" value={c.workerSalary} />
          <Line label="بدلات 1" value={c.allowances} />
          <Line label="بدلات 2" value={c.workIncentive} />
          <Line label="بدلات 3" value={c.monthlyReward} />
          <Line label="بدلات 4" value={c.completionReward} />
          <Line label="بدلات 5" value={c.extraDailyBonus} />
          <Line label="إضافي آخر" value={c.namedExtra} />
          <Line label="الإجمالي" value={leftTotal} bold />
          <Line label="مسحوبات" value={c.withdrawals} />
          <Line label="مديونية" value={c.debtRepayment} />
          <Line label="عدد أيام الغياب" value={String(c.absenceDelayDays)} />
          <Line label="عدد أيام الجزاءات" value={String(c.penaltyDays)} />
          <Line label="قيمة أيام الجزاء والغياب" value={c.penaltyAbsenceValue} />
          <Line label="قيمة جزاء 1" value={c.otherPenalty1} />
          <Line label="قيمة جزاء 2" value={c.otherPenalty2} />
          <Line label="إجمالي المستقطع" value={leftDeducted} bold />
          <Line label="صافي الراتب" value={leftNet} bold />
          <p className="mt-2 text-left text-xs text-muted-foreground">
            {monthLabel} {year}
          </p>
        </div>
        <div className="rounded-xl border bg-card p-4">
          <p className="mb-2 text-xs font-semibold text-muted-foreground">الكود {c.code || row.id} — {c.name}</p>
          <Line label="إجمالي الراتب" value={c.grossDue} />
          <Line label="ساعات العمل الإضافية" value={c.extraDailyBonus} />
          <Line label="مكافآت إضافية" value={c.monthlyReward + c.completionReward} />
          <Line label="الإجمالي" value={rightEarn} bold />
          <Line label="غياب وإجازات" value={absenceValue} />
          <Line label="جزاء آخر" value={c.otherPenalty1 + c.otherPenalty2} />
          <Line label="التأمينات" value={c.insuranceAmount} />
          <Line label="إجمالي المستقطع" value={rightDeducted} bold />
          <Line label="صافي الراتب" value={rightNet} bold />
          <Line label="مسحوبات" value={c.withdrawals} />
          <Line label="مديونية" value={c.debtRepayment} />
          <Line label="الصافي بعد المسحوبات" value={rightAfterWd} bold />
          <div className="mt-3 border-t pt-2">
            <p className="mb-1 text-[10px] font-bold text-amber-700">استقطاعات لم تحسب على الراتب (يظهر للعامل)</p>
            <Line label="ضريبة الفترة" value={c.monthlyTax} />
            <Line label="مساهمة صندوق أسر الشهداء" value={c.martyrsWage} />
          </div>
          <p className="mt-2 text-left text-xs text-muted-foreground">
            {monthLabel} {year}
          </p>
        </div>
      </div>
    </div>
  );
}

const AR_MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];

/** جدولا البون لحساب موظف معيّن ببياناته */
export function EmployeeSalaryPayslips({
  employeeId,
  periodKey,
}: {
  employeeId: string;
  periodKey?: string;
}) {
  const key = periodKey || currentPeriodKey();
  const parsed = parsePeriodKey(key);
  const monthLabel = AR_MONTHS[parsed.monthIndex0] || "";
  const [row, setRow] = useState<PayrollStoredRow | undefined>(() => payslipRowForEmployee(employeeId, key));

  useEffect(() => {
    const refresh = () => setRow(payslipRowForEmployee(employeeId, key));
    refresh();
    window.addEventListener(ERP_CLOUD_SYNC_EVENT, refresh);
    return () => window.removeEventListener(ERP_CLOUD_SYNC_EVENT, refresh);
  }, [employeeId, key]);

  if (!employeeId || !row) {
    return (
      <p className="text-sm text-muted-foreground">لا يوجد بون مرتبات لهذا الموظف في {monthLabel} {parsed.year}.</p>
    );
  }

  return <SalaryPayslips row={row} monthLabel={monthLabel} year={parsed.year} />;
}

export function CommissionPayslip({
  row,
  monthLabel,
  year,
}: {
  row: CommissionStoredRow;
  monthLabel: string;
  year: number;
}) {
  const commission = n(row.commission);
  const deduction = n(row.adminDeduction);
  const net = commission - deduction;
  const print = () => {
    printPayrollHtml(
      `بون عمولة — ${row.name}`,
      `<div class="title">بون الظاهر الموظف — عمولة ${row.name} — ${monthLabel} ${year}</div>
      <table>
        <tr><td>الكود</td><td>${row.code}</td></tr>
        <tr><td>الاسم</td><td>${row.name}</td></tr>
        <tr><td>قيمة العمولة</td><td>${fmtMoney(commission)}</td></tr>
        <tr><td>خصم جزاء من قبل الإدارة</td><td>${fmtMoney(deduction)}</td></tr>
        <tr><td>الإجمالي</td><td>${fmtMoney(commission)}</td></tr>
        <tr><td>إجمالي المستقطع</td><td>${fmtMoney(deduction)}</td></tr>
        <tr><td>صافي الراتب</td><td>${fmtMoney(net)}</td></tr>
        ${row.deductionReason ? `<tr><td colspan="2">سبب الخصم: ${row.deductionReason}</td></tr>` : ""}
      </table>`,
    );
  };
  return (
    <div className="rounded-xl border bg-card p-4">
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-sm font-bold">بون الظاهر الموظف — {row.name}</h3>
        <Button size="sm" variant="outline" onClick={print}>
          <Printer className="ml-1 h-4 w-4" />
          طباعة
        </Button>
      </div>
      <Line label="الكود" value={row.code} />
      <Line label="الاسم" value={row.name} />
      <Line label="قيمة العمولة" value={commission} />
      <Line label="خصم جزاء من قبل الإدارة" value={deduction} />
      <Line label="الإجمالي" value={commission} bold />
      <Line label="إجمالي المستقطع" value={deduction} />
      {deduction <= 0 && row.deductionReason ? (
        <p className="py-2 text-xs text-amber-800">سبب الخصم: {row.deductionReason}</p>
      ) : null}
      {deduction <= 0 && !row.deductionReason ? (
        <p className="py-2 text-xs text-muted-foreground">في حالة عدم خصم يتم ظهور سبب الخصم كتابياً</p>
      ) : null}
      <Line label="صافي الراتب" value={net} bold />
      <p className="mt-2 text-left text-xs text-muted-foreground">
        {monthLabel} {year}
      </p>
    </div>
  );
}

export function EmployeeStatement({
  row,
  monthLabel,
  year,
  commissionNet,
}: {
  row: PayrollStoredRow;
  monthLabel: string;
  year: number;
  commissionNet?: number;
}) {
  const c = islamFromPayrollRow(row);
  const commission = commissionNet || 0;
  const download = () => {
    const payload = {
      employee: { code: c.code, name: c.name, jobTitle: c.jobTitle },
      period: `${monthLabel} ${year}`,
      earnings: {
        base: c.workerSalary,
        allowances: c.allowances,
        workIncentive: c.workIncentive,
        monthlyReward: c.monthlyReward,
        completionReward: c.completionReward,
        extraDailyBonus: c.extraDailyBonus,
        namedExtra: c.namedExtra,
        commission,
        grossDue: c.grossDue,
      },
      cashDeductions: {
        withdrawals: c.withdrawals,
        debt: c.debtRepayment,
        penaltyAbsence: c.penaltyAbsenceValue,
        other1: c.otherPenalty1,
        other2: c.otherPenalty2,
        total: c.totalDeducted,
      },
      statutory: {
        employeeSi: c.insuranceAmount,
        companySi: c.companyInsurance,
        monthlyTax: c.monthlyTax,
        martyrs: c.martyrsWage,
      },
      netPaid: c.netPaid,
      currency: "EGP",
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `payslip-${c.code || row.id}-${year}-${monthLabel}.json`;
    a.click();
  };
  const print = () => {
    printPayrollHtml(
      `كشف مرتب ${c.name}`,
      `<div class="title">كشف مرتب الموظف — ${c.name}</div>
      <p>${c.code || row.id} · ${c.jobTitle || ""} · ${monthLabel} ${year} · الجنيه المصري</p>
      <div class="grid2" style="margin-top:12px">
        <table>
          <tr><th colspan="2">الاستحقاقات</th></tr>
          <tr><td>الراتب الأساسي</td><td>${fmtMoney(c.workerSalary)}</td></tr>
          <tr><td>بدلات</td><td>${fmtMoney(c.allowances)}</td></tr>
          <tr><td>حافز عمل</td><td>${fmtMoney(c.workIncentive)}</td></tr>
          <tr><td>مكافآت</td><td>${fmtMoney(c.monthlyReward + c.completionReward)}</td></tr>
          <tr><td>إضافات</td><td>${fmtMoney(c.extraDailyBonus + c.namedExtra)}</td></tr>
          <tr><td>عمولة</td><td>${fmtMoney(commission)}</td></tr>
          <tr><td>إجمالي المستحق</td><td>${fmtMoney(c.grossDue)}</td></tr>
        </table>
        <table>
          <tr><th colspan="2">الاستقطاعات النقدية</th></tr>
          <tr><td>مسحوبات</td><td>${fmtMoney(c.withdrawals)}</td></tr>
          <tr><td>مديونية</td><td>${fmtMoney(c.debtRepayment)}</td></tr>
          <tr><td>غياب وتأخير وجزاءات</td><td>${fmtMoney(c.penaltyAbsenceValue)}</td></tr>
          <tr><td>جزاءات إضافية</td><td>${fmtMoney(c.otherPenalty1 + c.otherPenalty2)}</td></tr>
          <tr><td>إجمالي المستقطع</td><td>${fmtMoney(c.totalDeducted)}</td></tr>
        </table>
      </div>
      <table style="margin-top:12px">
        <tr><th colspan="2">بنود حسابات (لا تُخصم من المنصرف حسب النموذج)</th></tr>
        <tr><td>تأمينات العامل</td><td>${fmtMoney(c.insuranceAmount)}</td></tr>
        <tr><td>تأمينات الشركة</td><td>${fmtMoney(c.companyInsurance)}</td></tr>
        <tr><td>ضريبة كسب العمل</td><td>${fmtMoney(c.monthlyTax)}</td></tr>
        <tr><td>أسر الشهداء</td><td>${fmtMoney(c.martyrsWage)}</td></tr>
      </table>
      <p style="font-size:18px;font-weight:800;margin-top:16px">صافي الراتب المنصرف: ${fmtMoney(c.netPaid)} ج.م</p>`,
    );
  };
  return (
    <div className="rounded-xl border bg-card p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold">كشف مرتب الموظف</h3>
          <p className="text-xs text-muted-foreground">
            {c.code || row.id} — {c.name} — {c.jobTitle || "—"} — {monthLabel} {year} — EGP
          </p>
        </div>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={download}>
            <Download className="ml-1 h-4 w-4" />
            تحميل
          </Button>
          <Button size="sm" variant="outline" onClick={print}>
            <Printer className="ml-1 h-4 w-4" />
            طباعة / PDF
          </Button>
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <p className="mb-1 text-xs font-semibold">الاستحقاقات</p>
          <Line label="الراتب الأساسي" value={c.workerSalary} />
          <Line label="بدلات" value={c.allowances} />
          <Line label="حافز عمل" value={c.workIncentive} />
          <Line label="مكافآت" value={c.monthlyReward + c.completionReward} />
          <Line label="إضافات" value={c.extraDailyBonus + c.namedExtra} />
          <Line label="عمولة" value={commission} />
          <Line label="إجمالي المستحق" value={c.grossDue} bold />
        </div>
        <div>
          <p className="mb-1 text-xs font-semibold">الاستقطاعات النقدية</p>
          <Line label="مسحوبات" value={c.withdrawals} />
          <Line label="مديونية" value={c.debtRepayment} />
          <Line label="غياب / تأخير / جزاءات" value={c.penaltyAbsenceValue} />
          <Line label="جزاءات إضافية" value={c.otherPenalty1 + c.otherPenalty2} />
          <Line label="إجمالي المستقطع" value={c.totalDeducted} bold />
          <p className="mt-2 mb-1 text-xs font-semibold">للحسابات</p>
          <Line label="تأمينات العامل" value={c.insuranceAmount} />
          <Line label="تأمينات الشركة" value={c.companyInsurance} />
          <div className="mt-3 border-t pt-2">
            <p className="mb-1 text-[10px] font-bold text-amber-700">استقطاعات لم تحسب على الراتب (يظهر للعامل)</p>
            <Line label="ضريبة الفترة" value={c.monthlyTax} />
            <Line label="مساهمة صندوق أسر الشهداء" value={c.martyrsWage} />
          </div>
        </div>
      </div>
      <div className="rounded-lg bg-emerald-50 px-4 py-3 text-emerald-950">
        <p className="text-xs">صافي الراتب المنصرف (المبلغ من الخزينة)</p>
        <p className="text-2xl font-black tabular-nums">{fmtMoney(c.netPaid)} ج.م</p>
      </div>
    </div>
  );
}
