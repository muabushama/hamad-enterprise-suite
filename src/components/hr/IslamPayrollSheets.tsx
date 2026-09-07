import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { fmtMoney, n } from "@/lib/islamPayrollEngine";
import {
  recomputeNet,
  type PayrollStoredRow,
} from "@/lib/payrollStorage";
import { recomputeAnnual, recomputeCommission, type AnnualBonusPool, type AnnualIncentiveRow, type CommissionStoredRow } from "@/lib/payrollIslamStorage";
import { isPayrollDemoId } from "@/lib/payrollDemoData";
import { CommissionPayslip, SalaryPayslips } from "@/components/hr/IslamPayslips";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

function isNumericDraft(s: string) {
  return s === "" || /^-?[\d٠-٩۰-۹]*[.,٫]?\d*$/.test(s.trim());
}

function Cell({
  value,
  onChange,
  readOnly,
  text,
  wide,
  title,
}: {
  value: string;
  onChange?: (v: string) => void;
  readOnly?: boolean;
  text?: boolean;
  wide?: boolean;
  title?: string;
}) {
  const [draft, setDraft] = useState(value ?? "");
  const focusedRef = useRef(false);

  useEffect(() => {
    if (!focusedRef.current) setDraft(value ?? "");
  }, [value]);

  return (
    <input
      title={title}
      readOnly={readOnly}
      value={draft}
      onFocus={() => {
        focusedRef.current = true;
        setDraft(value ?? "");
      }}
      onChange={(e) => {
        const next = e.target.value;
        if (!text && !isNumericDraft(next)) return;
        setDraft(next);
        onChange?.(next);
      }}
      onBlur={() => {
        focusedRef.current = false;
        onChange?.(draft);
      }}
      className={cn(
        "h-7 w-full bg-transparent px-1 text-[11px] outline-none",
        wide ? "min-w-[7rem]" : "min-w-[4.25rem]",
        text ? "text-right" : "text-left tabular-nums",
        readOnly ? "bg-amber-50/80 font-semibold" : "focus:bg-background",
      )}
    />
  );
}

function NameCell({ id, name }: { id: string; name: string }) {
  return (
    <span className="flex min-w-[8rem] items-center gap-1 px-1 text-xs font-semibold">
      {name}
      {isPayrollDemoId(id) ? (
        <span className="rounded bg-amber-200 px-1 py-px text-[9px] font-bold text-amber-950">تجريبي</span>
      ) : null}
    </span>
  );
}

function Th({ children, hint, computed }: { children: ReactNode; hint?: string; computed?: boolean }) {
  return (
    <th
      title={hint}
      className={cn(
        "sticky top-0 z-10 whitespace-nowrap border border-slate-300 px-1 py-2 text-right text-[10px] font-bold leading-tight",
        computed ? "bg-amber-100" : "bg-slate-100",
      )}
    >
      {children}
    </th>
  );
}

function Td({ children, computed, orange }: { children: ReactNode; computed?: boolean; orange?: boolean }) {
  return (
    <td
      className={cn(
        "border border-slate-300 px-0.5 py-0.5",
        computed && "bg-amber-50/70",
        orange && "bg-orange-50/80",
      )}
    >
      {children}
    </td>
  );
}

export function IslamSalarySheet({
  rows,
  onPatch,
  canEdit,
  selectedId,
  onSelect,
  monthLabel,
  year,
}: {
  rows: PayrollStoredRow[];
  onPatch: (id: string, patch: Partial<PayrollStoredRow>) => void;
  canEdit: boolean;
  selectedId: string | null;
  onSelect: (id: string) => void;
  monthLabel: string;
  year: number;
}) {
  const selected = rows.find((r) => r.id === selectedId) || rows[0];
  const totals = useMemo(() => {
    const keys: Array<keyof PayrollStoredRow> = [
      "insuredSalary",
      "baseSalary",
      "allowance1",
      "incentiveFixed",
      "bonuses",
      "grants",
      "overtimePay",
      "totalExtra",
      "totalSalaryAllowances",
      "workRelated",
      "withdrawals",
      "debtRepayment",
      "companyInsurance",
      "martyrsWage",
      "penaltyDays",
      "absenceDelayDays",
      "totalPenaltyAbsence",
      "branchPenalty1",
      "branchPenalty2",
      "totalDeductedPlusExtra",
      "net",
      "monthlyPersonalExemption",
      "employeeSiShare",
      "monthlyTaxableBase",
      "annualTaxableBase",
      "annualTax",
      "monthlyIncomeTax",
    ];
    const out: Record<string, string> = {};
    for (const k of keys) {
      out[k] = fmtMoney(rows.reduce((s, r) => s + n(r[k] as string), 0));
    }
    return out;
  }, [rows]);

  const patch = (row: PayrollStoredRow, field: keyof PayrollStoredRow, value: string) => {
    if (!canEdit) return;
    const next: Partial<PayrollStoredRow> = { [field]: value };
    if (field === "allowance1") {
      next.allowance2 = "0";
      next.allowance3 = "0";
      next.allowance4 = "0";
    }
    onPatch(row.id, next);
  };

  return (
    <div className="space-y-4">
      <div className="overflow-auto rounded-xl border bg-card" style={{ maxHeight: "70vh" }}>
        <table className="w-max min-w-full border-collapse border border-slate-300">
          <thead>
            <tr>
              <Th hint="الكود">الكود</Th>
              <Th>الاسم</Th>
              <Th>الوظيفة</Th>
              <Th hint="يُعدَّل عند تغير الحد الأدنى التأميني">الراتب الأساسي التأميني</Th>
              <Th hint="الراتب الصافي في اليد — التأمين والضريبة يُحسبان عكسياً للعرض">الراتب الأساسي للعامل (صافي)</Th>
              <Th hint="حسب القيمة المراد الوصول لها للمرتب">بدلات</Th>
              <Th hint="حسب القيمة المراد الوصول لها للمرتب">حافز عمل</Th>
              <Th hint="حسب القيمة المراد الوصول لها للمرتب">مكافأة شهرية</Th>
              <Th hint="حسب القيمة المراد الوصول لها للمرتب">مكافأة إتمام أعمال</Th>
              <Th hint="تُضاف كقيمة وليس عدد ساعات">حافز أجر يومي زائد</Th>
              <Th computed hint="F+G+H+I+J">إجمالي الإضافي</Th>
              <Th computed hint="E+K — الراتب المستحق (الضريبة لا تُخصم هنا)">الراتب المستحق</Th>
              <Th hint="بالقيمة — يُزاد للصافي (يُطرح في المستقطع)">إضافي باسم العامل</Th>
              <Th hint="المسحوبات الشهرية إن وجدت">مسحوبات</Th>
              <Th hint="قسط سداد سلفة/مديونية">سداد مديونية</Th>
              <Th hint="لا تُخصم من راتب الموظف">تأمينات</Th>
              <Th computed hint="إجمالي المستحق × 5 / 10000">أسر الشهداء</Th>
              <Th hint="أيام جزاء على أساس 26 يوم">عدد الجزاءات</Th>
              <Th hint="أيام غياب وتأخير — الشهر 26 يوماً">عدد أيام الغياب والتأخيرات</Th>
              <Th computed hint="(L/26)×R + (L/26)×S">إجمالي قيمة الجزاء والغياب</Th>
              <Th hint="بالقيمة">جزاء آخر 1</Th>
              <Th hint="بالقيمة">جزاء آخر 2</Th>
              <Th computed hint="N+O+T+U+V−M">إجمالي المستقطع + الإضافي</Th>
              <Th computed hint="L−W القيمة المنصرفة من الخزينة">الصافي المنصرف</Th>
              <Th computed hint="20000÷12">الإعفاء الشخصي الشهري</Th>
              <Th hint="إن فُرغ = التأميني × 11%">مبلغ التأمين</Th>
              <Th computed hint="L−Y−Z">وعاء الفترة</Th>
              <Th computed hint="الوعاء × 12">وعاء سنوي</Th>
              <Th computed>الضريبة السنوية</Th>
              <Th computed hint="السنوية ÷ 12">ضريبة كسب العمل الشهرية</Th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr
                key={row.id}
                className={cn("hover:bg-muted/30", selectedId === row.id && "bg-primary/5")}
                onClick={() => onSelect(row.id)}
              >
                <Td>
                  <Cell text value={row.code || ""} onChange={(v) => patch(row, "code", v)} readOnly={!canEdit} />
                </Td>
                <Td>
                  <NameCell id={row.id} name={row.name} />
                </Td>
                <Td>
                  <Cell text wide value={row.jobTitle || ""} onChange={(v) => patch(row, "jobTitle", v)} readOnly={!canEdit} />
                </Td>
                <Td>
                  <Cell value={row.insuredSalary ?? ""} onChange={(v) => patch(row, "insuredSalary", v)} readOnly={!canEdit} />
                </Td>
                <Td>
                  <Cell value={row.baseSalary ?? ""} onChange={(v) => patch(row, "baseSalary", v)} readOnly={!canEdit} />
                </Td>
                <Td>
                  <Cell value={row.allowance1 ?? ""} onChange={(v) => patch(row, "allowance1", v)} readOnly={!canEdit} />
                </Td>
                <Td>
                  <Cell value={row.incentiveFixed ?? ""} onChange={(v) => patch(row, "incentiveFixed", v)} readOnly={!canEdit} />
                </Td>
                <Td>
                  <Cell value={row.bonuses ?? ""} onChange={(v) => patch(row, "bonuses", v)} readOnly={!canEdit} />
                </Td>
                <Td>
                  <Cell value={row.grants ?? ""} onChange={(v) => patch(row, "grants", v)} readOnly={!canEdit} />
                </Td>
                <Td>
                  <Cell value={row.overtimePay ?? ""} onChange={(v) => patch(row, "overtimePay", v)} readOnly={!canEdit} />
                </Td>
                <Td computed>
                  <Cell readOnly value={row.totalExtra || "0"} />
                </Td>
                <Td computed>
                  <Cell readOnly value={row.totalSalaryAllowances || "0"} />
                </Td>
                <Td>
                  <Cell value={row.workRelated ?? ""} onChange={(v) => patch(row, "workRelated", v)} readOnly={!canEdit} />
                </Td>
                <Td>
                  <Cell value={row.withdrawals ?? ""} onChange={(v) => patch(row, "withdrawals", v)} readOnly={!canEdit} />
                </Td>
                <Td>
                  <Cell value={row.debtRepayment ?? ""} onChange={(v) => patch(row, "debtRepayment", v)} readOnly={!canEdit} />
                </Td>
                <Td orange>
                  <Cell value={row.companyInsurance ?? ""} onChange={(v) => patch(row, "companyInsurance", v)} readOnly={!canEdit} />
                </Td>
                <Td computed>
                  <Cell readOnly value={row.martyrsWage || "0"} />
                </Td>
                <Td>
                  <Cell value={row.penaltyDays ?? ""} onChange={(v) => patch(row, "penaltyDays", v)} readOnly={!canEdit} />
                </Td>
                <Td>
                  <Cell value={row.absenceDelayDays ?? ""} onChange={(v) => patch(row, "absenceDelayDays", v)} readOnly={!canEdit} />
                </Td>
                <Td computed>
                  <Cell readOnly value={row.totalPenaltyAbsence || "0"} />
                </Td>
                <Td>
                  <Cell value={row.branchPenalty1 ?? ""} onChange={(v) => patch(row, "branchPenalty1", v)} readOnly={!canEdit} />
                </Td>
                <Td>
                  <Cell value={row.branchPenalty2 ?? ""} onChange={(v) => patch(row, "branchPenalty2", v)} readOnly={!canEdit} />
                </Td>
                <Td computed>
                  <Cell readOnly value={row.totalDeductedPlusExtra || "0"} />
                </Td>
                <Td orange>
                  <Cell readOnly value={row.net} />
                </Td>
                <Td computed>
                  <Cell readOnly value={row.monthlyPersonalExemption || "0"} />
                </Td>
                <Td>
                  {n(row.insuredSalary) <= 0 ? (
                    <Cell readOnly value="—" title="التأميني صفر — حصة العامل ملغاة" />
                  ) : (
                    <Cell
                      value={row.insuranceAmount ?? row.employeeSiShare ?? ""}
                      onChange={(v) => patch(row, "insuranceAmount", v)}
                      readOnly={!canEdit}
                      title="فارغ = التأميني × 11% — أو معادلة عكسية من الصافي"
                    />
                  )}
                </Td>
                <Td computed>
                  <Cell readOnly value={row.monthlyTaxableBase || "0"} />
                </Td>
                <Td computed>
                  <Cell readOnly value={row.annualTaxableBase || "0"} />
                </Td>
                <Td computed>
                  <Cell readOnly value={row.annualTax || "0"} />
                </Td>
                <Td computed>
                  <Cell readOnly value={row.monthlyIncomeTax || "0"} />
                </Td>
              </tr>
            ))}
            <tr className="bg-slate-50 font-bold">
              <Td>
                <span />
              </Td>
              <Td>
                <span className="px-1 text-xs">الإجمالي</span>
              </Td>
              <Td>
                <span />
              </Td>
              {(
                [
                  "insuredSalary",
                  "baseSalary",
                  "allowance1",
                  "incentiveFixed",
                  "bonuses",
                  "grants",
                  "overtimePay",
                  "totalExtra",
                  "totalSalaryAllowances",
                  "workRelated",
                  "withdrawals",
                  "debtRepayment",
                  "companyInsurance",
                  "martyrsWage",
                  "penaltyDays",
                  "absenceDelayDays",
                  "totalPenaltyAbsence",
                  "branchPenalty1",
                  "branchPenalty2",
                  "totalDeductedPlusExtra",
                  "net",
                  "monthlyPersonalExemption",
                  "employeeSiShare",
                  "monthlyTaxableBase",
                  "annualTaxableBase",
                  "annualTax",
                  "monthlyIncomeTax",
                ] as const
              ).map((k) => (
                <Td key={k} computed={true}>
                  <Cell readOnly value={totals[k]} />
                </Td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
      <p className="text-[11px] text-muted-foreground">
        التأمينات وأسر الشهداء وضريبة كسب العمل ظاهرة للحسابات ولا تُخصم من الصافي المنصرف (عمود X = L − W). الشهر التشغيلي 26 يوماً. حافز الأجر اليومي الزائد قيمة وليس ساعات.
      </p>
      <OvertimeHelper />
      {selected ? <SalaryPayslips row={recomputeNet(selected)} monthLabel={monthLabel} year={year} /> : null}
    </div>
  );
}

function OvertimeHelper() {
  const [monthly, setMonthly] = useState("12000");
  const m = n(monthly);
  const daily = m / 30;
  const hourly = daily / 11;
  const perMinute = hourly / 60;
  const value120 = perMinute * 120;
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm">محول الوقت الإضافي (30 يوماً × وردية 11 ساعة — الإضافي بعد الساعة 12)</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-3 sm:grid-cols-5">
        <div>
          <Label className="text-xs">مرتب شهري مرجعي</Label>
          <Input value={monthly} onChange={(e) => setMonthly(e.target.value)} />
        </div>
        <div>
          <Label className="text-xs">يومي ÷ 30</Label>
          <Input readOnly className="bg-amber-50" value={fmtMoney(daily)} />
        </div>
        <div>
          <Label className="text-xs">ساعة ÷ 11</Label>
          <Input readOnly className="bg-amber-50" value={fmtMoney(hourly)} />
        </div>
        <div>
          <Label className="text-xs">÷ 60 (دقيقة)</Label>
          <Input readOnly className="bg-amber-50" value={fmtMoney(perMinute, 4)} />
        </div>
        <div>
          <Label className="text-xs">× 120 دقيقة</Label>
          <Input readOnly className="bg-amber-50 font-semibold" value={fmtMoney(value120)} />
        </div>
      </CardContent>
    </Card>
  );
}

export function IslamCommissionSheet({
  rows,
  onPatch,
  canEdit,
  selectedId,
  onSelect,
  monthLabel,
  year,
}: {
  rows: CommissionStoredRow[];
  onPatch: (id: string, patch: Partial<CommissionStoredRow>) => void;
  canEdit: boolean;
  selectedId: string | null;
  onSelect: (id: string) => void;
  monthLabel: string;
  year: number;
}) {
  const selected = rows.find((r) => r.id === selectedId) || rows[0];
  const totals = {
    commission: fmtMoney(rows.reduce((s, r) => s + n(r.commission), 0)),
    adminDeduction: fmtMoney(rows.reduce((s, r) => s + n(r.adminDeduction), 0)),
    net: fmtMoney(rows.reduce((s, r) => s + n(r.net), 0)),
  };
  return (
    <div className="space-y-4">
      <p className="text-sm font-semibold">نموذج عمولة</p>
      <div className="overflow-auto rounded-xl border bg-card">
        <table className="w-full min-w-[720px] border-collapse text-xs">
          <thead>
            <tr>
              <Th>الكود</Th>
              <Th>الاسم</Th>
              <Th>الوظيفة</Th>
              <Th hint="يكتبها الموظف المختص">قيمة العمولة</Th>
              <Th hint="خصم من قبل الإدارة">قيمة خصم من قبل الإدارة</Th>
              <Th computed hint="D−E المنصرف للخزينة">الصافي المنصرف</Th>
              <Th>سبب الخصم (إن لم يُخصم مبلغ)</Th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr
                key={row.id}
                className={cn("hover:bg-muted/30", selectedId === row.id && "bg-primary/5")}
                onClick={() => onSelect(row.id)}
              >
                <Td>
                  <Cell text value={row.code} onChange={(v) => onPatch(row.id, { code: v })} readOnly={!canEdit} />
                </Td>
                <Td>
                  <NameCell id={row.id} name={row.name} />
                </Td>
                <Td>
                  <Cell text wide value={row.jobTitle} onChange={(v) => onPatch(row.id, { jobTitle: v })} readOnly={!canEdit} />
                </Td>
                <Td>
                  <Cell value={row.commission} onChange={(v) => onPatch(row.id, { commission: v })} readOnly={!canEdit} />
                </Td>
                <Td>
                  <Cell value={row.adminDeduction} onChange={(v) => onPatch(row.id, { adminDeduction: v })} readOnly={!canEdit} />
                </Td>
                <Td computed>
                  <Cell readOnly value={row.net} />
                </Td>
                <Td>
                  <Cell
                    text
                    wide
                    value={row.deductionReason}
                    onChange={(v) => onPatch(row.id, { deductionReason: v })}
                    readOnly={!canEdit}
                  />
                </Td>
              </tr>
            ))}
            <tr className="bg-slate-50 font-bold">
              <Td>
                <span />
              </Td>
              <Td>
                <span className="px-1">الإجمالي</span>
              </Td>
              <Td>
                <span />
              </Td>
              <Td computed>
                <Cell readOnly value={totals.commission} />
              </Td>
              <Td computed>
                <Cell readOnly value={totals.adminDeduction} />
              </Td>
              <Td computed>
                <Cell readOnly value={totals.net} />
              </Td>
              <Td>
                <span />
              </Td>
            </tr>
          </tbody>
        </table>
      </div>
      {selected ? (
        <CommissionPayslip row={recomputeCommission(selected)} monthLabel={monthLabel} year={year} />
      ) : null}
    </div>
  );
}

export function IslamAnnualSheet({
  pool,
  onPool,
  rows,
  onPatch,
  canEdit,
}: {
  pool: AnnualBonusPool;
  onPool: (patch: Partial<AnnualBonusPool>) => void;
  rows: AnnualIncentiveRow[];
  onPatch: (id: string, patch: Partial<AnnualIncentiveRow>) => void;
  canEdit: boolean;
}) {
  const totals = {
    bonus: fmtMoney(rows.reduce((s, r) => s + n(r.bonusAmount), 0)),
    share: fmtMoney(rows.reduce((s, r) => s + n(r.monthlyShare), 0)),
    payout: fmtMoney(rows.reduce((s, r) => s + n(r.twelveMonthPayout), 0)),
  };
  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">حوافز / منح / مكافآت وأرباح سنوية</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-4">
          <div>
            <Label className="text-xs">تحسب على معدل الأداء (أساس)</Label>
            <Input
              value={pool.performanceBase}
              readOnly={!canEdit}
              onChange={(e) => onPool({ performanceBase: e.target.value })}
            />
          </div>
          <div>
            <Label className="text-xs">قيمة المنحة / المكافأة</Label>
            <Input
              value={pool.bonusAmount}
              readOnly={!canEdit}
              onChange={(e) => onPool({ bonusAmount: e.target.value })}
            />
          </div>
          <div>
            <Label className="text-xs">الحصة الشهرية = القيمة ÷ 6</Label>
            <Input readOnly className="bg-amber-50 font-semibold" value={pool.monthlyShare} />
          </div>
          <div>
            <Label className="text-xs">خلال 12 شهراً = الحصة × 85%</Label>
            <Input readOnly className="bg-amber-50 font-semibold" value={pool.twelveMonthPayout} />
          </div>
        </CardContent>
      </Card>

      <div className="overflow-auto rounded-xl border bg-card">
        <table className="w-full min-w-[800px] border-collapse text-xs">
          <thead>
            <tr>
              <Th>الكود</Th>
              <Th>الاسم</Th>
              <Th>الوظيفة</Th>
              <Th hint="تحسب على معدل الأداء">معدل الأداء %</Th>
              <Th>قيمة المنحة / المكافأة</Th>
              <Th computed hint="القيمة ÷ 6">الحصة الشهرية</Th>
              <Th computed hint="الحصة × 85% تُصرف خلال 12 شهراً">خلال 12 شهراً</Th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const live = recomputeAnnual(row);
              return (
                <tr key={row.id} className="hover:bg-muted/30">
                  <Td>
                    <Cell text value={row.code} onChange={(v) => onPatch(row.id, { code: v })} readOnly={!canEdit} />
                  </Td>
                  <Td>
                    <NameCell id={row.id} name={row.name} />
                  </Td>
                  <Td>
                    <Cell text wide value={row.jobTitle} onChange={(v) => onPatch(row.id, { jobTitle: v })} readOnly={!canEdit} />
                  </Td>
                  <Td>
                    <Cell
                      value={row.performanceRate}
                      onChange={(v) => onPatch(row.id, { performanceRate: v })}
                      readOnly={!canEdit}
                    />
                  </Td>
                  <Td>
                    <Cell value={row.bonusAmount} onChange={(v) => onPatch(row.id, { bonusAmount: v })} readOnly={!canEdit} />
                  </Td>
                  <Td computed>
                    <Cell readOnly value={live.monthlyShare} />
                  </Td>
                  <Td computed>
                    <Cell readOnly value={live.twelveMonthPayout} />
                  </Td>
                </tr>
              );
            })}
            <tr className="bg-slate-50 font-bold">
              <Td>
                <span />
              </Td>
              <Td>
                <span className="px-1">الإجمالي</span>
              </Td>
              <Td>
                <span />
              </Td>
              <Td>
                <span />
              </Td>
              <Td computed>
                <Cell readOnly value={totals.bonus} />
              </Td>
              <Td computed>
                <Cell readOnly value={totals.share} />
              </Td>
              <Td computed>
                <Cell readOnly value={totals.payout} />
              </Td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
