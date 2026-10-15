import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Printer, Download } from "lucide-react";
import { ERP_CLOUD_SYNC_EVENT } from "@/lib/cloudSync";
import { fmtMoney, n, parsePeriodKey } from "@/lib/islamPayrollEngine";
import { currentPeriodKey, ERP_PAYROLL_CHANGED_EVENT, islamFromPayrollRow, subscribePayrollLive, type PayrollStoredRow } from "@/lib/payrollStorage";
import { ERP_GOOGLE_PAYROLL_EVENT, loadLatestLinkedGoogleRun, type GooglePayrollRow } from "@/lib/googlePayrollStorage";
import { displaySheetCell, sheetCellValue } from "@/lib/googlePayrollSheet";
import type { CommissionStoredRow } from "@/lib/payrollIslamStorage";
import { payslipRowForEmployee } from "@/lib/payrollEmployeeSync";
import { salaryColumnLabel } from "@/lib/payrollColumnLabels";
import {
  isPayrollTextKey,
  payrollCellDisplayValue,
  visiblePayrollSheetColumns,
  type PayrollSheetColumn,
} from "@/lib/payrollSheetLayout";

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

type SheetPayslipLine = { key: string; label: string; value: string | number; bold?: boolean };

function sheetFieldValue(row: PayrollStoredRow, col: PayrollSheetColumn, columns: PayrollSheetColumn[]): string | number {
  const raw = payrollCellDisplayValue(row, col, columns);
  if (isPayrollTextKey(col.key)) return raw || "";
  return n(raw);
}

function payslipLinesFromSheet(row: PayrollStoredRow): SheetPayslipLine[] {
  const google = loadLatestLinkedGoogleRun(row.periodKey);
  if (google?.sheetColumns?.length) {
    return google.sheetColumns
      .filter((col) => col.key && !col.identity)
      .map((col) => {
        const raw = sheetCellValue(row as GooglePayrollRow, col.key);
        const shown = displaySheetCell(raw, col.key);
        return {
          key: col.key,
          label: col.header || col.key,
          value: shown || raw || "—",
          bold: col.key === "net" || col.key === "sys_final_net" || col.key === "totalSalaryAllowances",
        };
      });
  }
  const columns = visiblePayrollSheetColumns();
  const seen = new Set<string>();
  const lines: SheetPayslipLine[] = [];
  for (const col of columns) {
    if (seen.has(col.key)) continue;
    if (col.key === "allowance2" || col.key === "allowance3" || col.key === "allowance4") continue;
    seen.add(col.key);
    const label = col.key === "allowance1" ? "بدلات" : col.label || salaryColumnLabel(col.key);
    const value = sheetFieldValue(row, col, columns);
    const bold = col.key === "net" || col.key === "totalSalaryAllowances" || col.key === "totalDeductedPlusExtra";
    lines.push({ key: col.key, label, value, bold });
  }
  return lines;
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
  const lines = payslipLinesFromSheet(row);
  const mid = Math.ceil(lines.length / 2);
  const left = lines.slice(0, mid);
  const right = lines.slice(mid);
  const code = String(row.code || row.id);
  const name = String(row.name || "");

  const print = () => {
    const table = (items: SheetPayslipLine[]) =>
      items
        .map((item) => {
          const shown = typeof item.value === "number" ? fmtMoney(item.value) : item.value;
          return `<tr><td>${item.label}</td><td>${shown}</td></tr>`;
        })
        .join("");
    printPayrollHtml(
      `بون الموظف — ${name}`,
      `<div class="title">بون الظاهر الموظف — ${name} — ${monthLabel} ${year}</div>
      <div class="grid2">
        <table>
          <tr><th colspan="2">من شيت المرتبات</th></tr>
          ${table(left)}
        </table>
        <table>
          <tr><th colspan="2">من شيت المرتبات</th></tr>
          ${table(right)}
        </table>
      </div>`,
    );
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-bold">بون الظاهر الموظف — {name}</h3>
        <Button size="sm" variant="outline" onClick={print}>
          <Printer className="ml-1 h-4 w-4" />
          طباعة البون
        </Button>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        {[left, right].map((group, index) => (
          <div key={index} className="rounded-xl border bg-card p-4">
            <p className="mb-2 text-xs font-semibold text-muted-foreground">
              الكود {code} — {name}
            </p>
            {group.map((item) => (
              <Line key={item.key} label={item.label} value={item.value} bold={item.bold} />
            ))}
            <p className="mt-2 text-left text-xs text-muted-foreground">
              {monthLabel} {year}
            </p>
          </div>
        ))}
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
    window.addEventListener(ERP_PAYROLL_CHANGED_EVENT, refresh);
    window.addEventListener(ERP_GOOGLE_PAYROLL_EVENT, refresh);
    window.addEventListener("storage", refresh);
    document.addEventListener("visibilitychange", refresh);
    const unsubLive = subscribePayrollLive(refresh);
    return () => {
      window.removeEventListener(ERP_CLOUD_SYNC_EVENT, refresh);
      window.removeEventListener(ERP_PAYROLL_CHANGED_EVENT, refresh);
      window.removeEventListener(ERP_GOOGLE_PAYROLL_EVENT, refresh);
      window.removeEventListener("storage", refresh);
      document.removeEventListener("visibilitychange", refresh);
      unsubLive();
    };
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
