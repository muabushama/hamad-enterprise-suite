import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { fmtMoney, n } from "@/lib/islamPayrollEngine";
import {
  type PayrollStoredRow,
} from "@/lib/payrollStorage";
import { recomputeAnnual, recomputeCommission, type AnnualBonusPool, type AnnualIncentiveRow, type CommissionStoredRow } from "@/lib/payrollIslamStorage";
import { isPayrollDemoId } from "@/lib/payrollDemoData";
import { Link } from "react-router-dom";
import {
  loadSalaryColumnLabels,
  saveSalaryColumnLabel,
  salaryColumnLabel,
  SALARY_COLUMN_HINTS,
} from "@/lib/payrollColumnLabels";
import { CommissionPayslip } from "@/components/hr/IslamPayslips";
import { OvertimeHelper } from "@/components/hr/OvertimeHelper";
import { PayrollSpreadsheet } from "@/components/hr/PayrollSpreadsheet";
import { visiblePayrollSheetColumns, isPayrollComputedKey, payrollPatchFromCell } from "@/lib/payrollSheetLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/hooks/useAuth";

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

function NameCell({
  id,
  name,
  canEdit,
  onChange,
}: {
  id: string;
  name: string;
  canEdit?: boolean;
  onChange?: (v: string) => void;
}) {
  return (
    <span className="flex min-w-[8rem] items-center gap-1 px-1 text-xs font-semibold">
      {canEdit ? <Cell text wide value={name} onChange={onChange} /> : name}
      {isPayrollDemoId(id) ? (
        <span className="rounded bg-amber-200 px-1 py-px text-[9px] font-bold text-amber-950">تجريبي</span>
      ) : (
        <Link
          to={`/hr/employees/${id}`}
          className="text-[10px] text-primary underline-offset-2 hover:underline"
          onClick={(e) => e.stopPropagation()}
        >
          الملف
        </Link>
      )}
    </span>
  );
}

function HeaderCell({
  colKey,
  computed,
  canEdit,
  labels,
  onLabel,
}: {
  colKey: string;
  computed?: boolean;
  canEdit: boolean;
  labels: Record<string, string>;
  onLabel: (key: string, value: string) => void;
}) {
  const label = salaryColumnLabel(colKey, labels);
  return (
    <Th hint={SALARY_COLUMN_HINTS[colKey]} computed={computed}>
      {canEdit ? <Cell text value={label} onChange={(v) => onLabel(colKey, v)} /> : label}
    </Th>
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
  onReplaceRows,
  canEdit,
  selectedId,
  onSelect,
  monthLabel,
  year,
  useGrid,
  periodKey,
  onSheetReset,
}: {
  rows: PayrollStoredRow[];
  onPatch: (id: string, patch: Partial<PayrollStoredRow>) => void;
  onReplaceRows?: (rows: PayrollStoredRow[]) => void;
  canEdit: boolean;
  selectedId: string | null;
  onSelect: (id: string) => void;
  monthLabel: string;
  year: number;
  useGrid?: boolean;
  periodKey?: string;
  onSheetReset?: () => void;
}) {
  const { isEmployeePortal } = useAuth();
  const [labels, setLabels] = useState(loadSalaryColumnLabels);
  const customCols = useMemo(() => visiblePayrollSheetColumns().filter((c) => c.custom), []);
  const onLabel = (key: string, value: string) => setLabels(saveSalaryColumnLabel(key, value));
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
      "paidTax",
      "taxDifference",
    ];
    const out: Record<string, string> = {};
    for (const k of keys) {
      out[k] = fmtMoney(rows.reduce((s, r) => s + n(r[k] as string), 0));
    }
    return out;
  }, [rows]);

  const patch = (row: PayrollStoredRow, field: keyof PayrollStoredRow, value: string) => {
    if (!canEdit) return;
    const next = payrollPatchFromCell(row, {
      key: String(field),
      label: String(field),
      computed: isPayrollComputedKey(String(field)),
    }, value);
    if (next) onPatch(row.id, next);
  };

  if (useGrid) {
    return (
      <div className="space-y-4">
        <PayrollSpreadsheet
          rows={rows}
          onPatch={onPatch}
          onReplaceRows={onReplaceRows}
          canEdit={canEdit}
          selectedId={selectedId}
          onSelect={onSelect}
          monthLabel={monthLabel}
          year={year}
          periodKey={periodKey}
          onSheetReset={onSheetReset}
        />
        {!isEmployeePortal ? <OvertimeHelper /> : null}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="overflow-auto rounded-xl border bg-card" style={{ maxHeight: "70vh" }}>
        <table className="w-max min-w-full border-collapse border border-slate-300">
          <thead>
            <tr>
              <HeaderCell colKey="code" canEdit={canEdit} labels={labels} onLabel={onLabel} />
              <HeaderCell colKey="name" canEdit={canEdit} labels={labels} onLabel={onLabel} />
              <HeaderCell colKey="jobTitle" canEdit={canEdit} labels={labels} onLabel={onLabel} />
              <HeaderCell colKey="insuredSalary" canEdit={canEdit} labels={labels} onLabel={onLabel} />
              <HeaderCell colKey="baseSalary" canEdit={canEdit} labels={labels} onLabel={onLabel} />
              <HeaderCell colKey="allowance1" canEdit={canEdit} labels={labels} onLabel={onLabel} />
              <HeaderCell colKey="incentiveFixed" canEdit={canEdit} labels={labels} onLabel={onLabel} />
              <HeaderCell colKey="bonuses" canEdit={canEdit} labels={labels} onLabel={onLabel} />
              <HeaderCell colKey="grants" canEdit={canEdit} labels={labels} onLabel={onLabel} />
              <HeaderCell colKey="overtimePay" canEdit={canEdit} labels={labels} onLabel={onLabel} />
              <HeaderCell colKey="totalExtra" computed canEdit={canEdit} labels={labels} onLabel={onLabel} />
              <HeaderCell colKey="totalSalaryAllowances" computed canEdit={canEdit} labels={labels} onLabel={onLabel} />
              <HeaderCell colKey="workRelated" canEdit={canEdit} labels={labels} onLabel={onLabel} />
              <HeaderCell colKey="withdrawals" canEdit={canEdit} labels={labels} onLabel={onLabel} />
              <HeaderCell colKey="debtRepayment" canEdit={canEdit} labels={labels} onLabel={onLabel} />
              <HeaderCell colKey="companyInsurance" canEdit={canEdit} labels={labels} onLabel={onLabel} />
              <HeaderCell colKey="martyrsWage" computed canEdit={canEdit} labels={labels} onLabel={onLabel} />
              <HeaderCell colKey="penaltyDays" canEdit={canEdit} labels={labels} onLabel={onLabel} />
              <HeaderCell colKey="absenceDelayDays" canEdit={canEdit} labels={labels} onLabel={onLabel} />
              <HeaderCell colKey="totalPenaltyAbsence" computed canEdit={canEdit} labels={labels} onLabel={onLabel} />
              <HeaderCell colKey="branchPenalty1" canEdit={canEdit} labels={labels} onLabel={onLabel} />
              <HeaderCell colKey="branchPenalty2" canEdit={canEdit} labels={labels} onLabel={onLabel} />
              <HeaderCell colKey="totalDeductedPlusExtra" computed canEdit={canEdit} labels={labels} onLabel={onLabel} />
              <HeaderCell colKey="net" computed canEdit={canEdit} labels={labels} onLabel={onLabel} />
              <HeaderCell colKey="monthlyPersonalExemption" computed canEdit={canEdit} labels={labels} onLabel={onLabel} />
              <HeaderCell colKey="insuranceAmount" canEdit={canEdit} labels={labels} onLabel={onLabel} />
              <HeaderCell colKey="monthlyTaxableBase" computed canEdit={canEdit} labels={labels} onLabel={onLabel} />
              <HeaderCell colKey="annualTaxableBase" computed canEdit={canEdit} labels={labels} onLabel={onLabel} />
              <HeaderCell colKey="annualTax" computed canEdit={canEdit} labels={labels} onLabel={onLabel} />
              <HeaderCell colKey="monthlyIncomeTax" computed canEdit={canEdit} labels={labels} onLabel={onLabel} />
              <HeaderCell colKey="paidTax" canEdit={canEdit} labels={labels} onLabel={onLabel} />
              <HeaderCell colKey="taxDifference" computed canEdit={canEdit} labels={labels} onLabel={onLabel} />
              {customCols.map((col) => (
                <Th key={col.key}>{col.label}</Th>
              ))}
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
                  <NameCell
                    id={row.id}
                    name={row.name}
                    canEdit={canEdit}
                    onChange={(v) => patch(row, "name", v)}
                  />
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
                  <Cell value={row.totalExtra || "0"} onChange={(v) => patch(row, "totalExtra", v)} readOnly={!canEdit} />
                </Td>
                <Td computed>
                  <Cell value={row.totalSalaryAllowances || "0"} onChange={(v) => patch(row, "totalSalaryAllowances", v)} readOnly={!canEdit} />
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
                  <Cell value={row.martyrsWage || "0"} onChange={(v) => patch(row, "martyrsWage", v)} readOnly={!canEdit} />
                </Td>
                <Td>
                  <Cell value={row.penaltyDays ?? ""} onChange={(v) => patch(row, "penaltyDays", v)} readOnly={!canEdit} />
                </Td>
                <Td>
                  <Cell value={row.absenceDelayDays ?? ""} onChange={(v) => patch(row, "absenceDelayDays", v)} readOnly={!canEdit} />
                </Td>
                <Td computed>
                  <Cell value={row.totalPenaltyAbsence || "0"} onChange={(v) => patch(row, "totalPenaltyAbsence", v)} readOnly={!canEdit} />
                </Td>
                <Td>
                  <Cell value={row.branchPenalty1 ?? ""} onChange={(v) => patch(row, "branchPenalty1", v)} readOnly={!canEdit} />
                </Td>
                <Td>
                  <Cell value={row.branchPenalty2 ?? ""} onChange={(v) => patch(row, "branchPenalty2", v)} readOnly={!canEdit} />
                </Td>
                <Td computed>
                  <Cell value={row.totalDeductedPlusExtra || "0"} onChange={(v) => patch(row, "totalDeductedPlusExtra", v)} readOnly={!canEdit} />
                </Td>
                <Td orange>
                  <Cell value={row.net} onChange={(v) => patch(row, "net", v)} readOnly={!canEdit} />
                </Td>
                <Td computed>
                  <Cell value={row.monthlyPersonalExemption || "0"} onChange={(v) => patch(row, "monthlyPersonalExemption", v)} readOnly={!canEdit} />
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
                  <Cell value={row.monthlyTaxableBase || "0"} onChange={(v) => patch(row, "monthlyTaxableBase", v)} readOnly={!canEdit} />
                </Td>
                <Td computed>
                  <Cell value={row.annualTaxableBase || "0"} onChange={(v) => patch(row, "annualTaxableBase", v)} readOnly={!canEdit} />
                </Td>
                <Td computed>
                  <Cell value={row.annualTax || "0"} onChange={(v) => patch(row, "annualTax", v)} readOnly={!canEdit} />
                </Td>
                <Td computed>
                  <Cell value={row.monthlyIncomeTax || "0"} onChange={(v) => patch(row, "monthlyIncomeTax", v)} readOnly={!canEdit} />
                </Td>
                <Td>
                  <Cell value={row.paidTax ?? "0"} onChange={(v) => patch(row, "paidTax", v)} readOnly={!canEdit} />
                </Td>
                <Td computed>
                  <Cell value={row.taxDifference || "0"} onChange={(v) => patch(row, "taxDifference", v)} readOnly={!canEdit} />
                </Td>
                {customCols.map((col) => (
                  <Td key={col.key}>
                    <Cell
                      text
                      value={row.extra?.[col.key] || ""}
                      onChange={(v) => {
                        const next = payrollPatchFromCell(row, col, v);
                        if (next) onPatch(row.id, next);
                      }}
                      readOnly={!canEdit}
                    />
                  </Td>
                ))}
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
                  "paidTax",
                  "taxDifference",
                ] as const
              ).map((k) => (
                <Td key={k} computed={true}>
                  <Cell readOnly value={totals[k]} />
                </Td>
              ))}
              {customCols.map((col) => (
                <Td key={col.key}>
                  <span />
                </Td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
      <p className="text-[11px] text-muted-foreground">
        التأمينات وأسر الشهداء وضريبة كسب العمل ظاهرة للحسابات ولا تُخصم من الصافي المنصرف (عمود X = L − W). الشهر التشغيلي 26 يوماً. حافز الأجر اليومي الزائد قيمة وليس ساعات.
      </p>
      {!isEmployeePortal ? <OvertimeHelper /> : null}
    </div>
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
