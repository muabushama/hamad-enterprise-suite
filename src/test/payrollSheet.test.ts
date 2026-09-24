import { describe, expect, it, beforeEach } from "vitest";
import { n } from "@/lib/islamPayrollEngine";
import { recomputeNet, type PayrollStoredRow } from "@/lib/payrollStorage";
import {
  defaultPayrollSheetColumns,
  excelColumnLetter,
  hideOrRemovePayrollColumn,
  isPayrollCoreKey,
  loadPayrollSheetLayout,
  PAYROLL_SHEET_LAYOUT_KEY,
  payrollCellValue,
  payrollPatchFromCell,
  renamePayrollSheetColumn,
  savePayrollSheetLayout,
  statutoryFormulaFor,
  unhidePayrollSheetColumns,
  valueOverrideKey,
} from "@/lib/payrollSheetLayout";
import { mergeImportedPayrollSheet, payrollSheetToAoA, createBlankPayrollRow } from "@/lib/payrollSheetIo";

function sampleRow(extra?: Record<string, string>): PayrollStoredRow {
  return recomputeNet({
    id: "EMP-1",
    name: "موظف أ",
    code: "101",
    baseSalary: "3200",
    incentives: "0",
    deductions: "0",
    extraIncentive: "0",
    extraDeduction: "0",
    tax: "0",
    insurance: "0",
    net: "0",
    allowance1: "700",
    incentiveFixed: "1100",
    extra,
  });
}

describe("payroll spreadsheet layout", () => {
  beforeEach(() => {
    localStorage.removeItem(PAYROLL_SHEET_LAYOUT_KEY);
  });

  it("starts with core columns and keeps existing payroll values", () => {
    const cols = loadPayrollSheetLayout();
    expect(cols.some((c) => c.key === "net")).toBe(true);
    expect(cols.every((c) => !c.custom || !isPayrollCoreKey(c.key))).toBe(true);
    const row = sampleRow({ custom_note: "ملاحظة" });
    expect(payrollCellValue(row, { key: "name", label: "الاسم" })).toBe("موظف أ");
    expect(payrollCellValue(row, { key: "custom_note", label: "ملاحظة", custom: true })).toBe("ملاحظة");
    expect(n(row.net)).toBeGreaterThan(0);
  });

  it("hides system columns instead of deleting them", () => {
    const cols = hideOrRemovePayrollColumn(defaultPayrollSheetColumns(), "net");
    expect(cols.find((c) => c.key === "net")?.hidden).toBe(true);
    const custom = [...cols, { key: "custom_a", label: "مخصص", custom: true }];
    const removed = hideOrRemovePayrollColumn(custom, "custom_a");
    expect(removed.some((c) => c.key === "custom_a")).toBe(false);
    expect(unhidePayrollSheetColumns(cols).find((c) => c.key === "net")?.hidden).toBe(false);
  });

  it("merges xlsx-like values by code without dropping current rows", () => {
    const existing = [sampleRow({ custom_old: "keep" }), recomputeNet({
      id: "EMP-2",
      name: "موظف ب",
      code: "102",
      baseSalary: "2000",
      incentives: "0",
      deductions: "0",
      extraIncentive: "0",
      extraDeduction: "0",
      tax: "0",
      insurance: "0",
      net: "0",
    })];
    savePayrollSheetLayout([
      ...defaultPayrollSheetColumns(),
      { key: "custom_bonus", label: "عمود إضافي", custom: true },
    ]);
    const columns = loadPayrollSheetLayout();
    const aoa = [
      ["الكود", "الاسم", "الراتب الأساسي للعامل (صافي)", "عمود إضافي", "عمود جديد"],
      ["101", "موظف أ", "4000", "15", "نعم"],
    ];
    const merged = mergeImportedPayrollSheet(existing, columns, aoa);
    const a = merged.rows.find((r) => r.id === "EMP-1");
    const b = merged.rows.find((r) => r.id === "EMP-2");
    expect(a?.baseSalary).toBe("4000");
    expect(a?.extra?.custom_bonus).toBe("15");
    expect(a?.extra?.custom_old).toBe("keep");
    expect(b?.id).toBe("EMP-2");
    expect(merged.columns.some((c) => c.label === "عمود جديد" && c.custom)).toBe(true);
    expect(n(a?.net)).toBeGreaterThan(0);
    const exported = payrollSheetToAoA(merged.rows, merged.columns);
    expect(exported[0]).toContain("الاسم");
  });

  it("builds excel formulas from the live column order", () => {
    expect(excelColumnLetter(0)).toBe("A");
    expect(excelColumnLetter(25)).toBe("Z");
    expect(excelColumnLetter(26)).toBe("AA");
    const cols = defaultPayrollSheetColumns();
    const extra = statutoryFormulaFor("totalExtra", cols, 2);
    expect(extra?.startsWith("=")).toBe(true);
    expect(extra).toContain("2");
    const net = statutoryFormulaFor("net", cols, 3);
    expect(net).toMatch(/^=.+\-.+/);
  });

  it("renames core and custom column titles", () => {
    const cols = renamePayrollSheetColumn(defaultPayrollSheetColumns(), "net", "صافي اليد");
    expect(cols.find((c) => c.key === "net")?.label).toBe("صافي اليد");
    const withCustom = [...cols, { key: "custom_x", label: "قديم", custom: true }];
    const renamed = renamePayrollSheetColumn(withCustom, "custom_x", "جديد");
    expect(renamed.find((c) => c.key === "custom_x")?.label).toBe("جديد");
  });

  it("lets every column accept a typed value or formula", () => {
    const row = sampleRow();
    const extraCol = { key: "totalExtra", label: "إجمالي الإضافي", computed: true };
    const patched = payrollPatchFromCell(row, extraCol, "999");
    expect(patched?.totalExtra).toBe("999");
    expect(patched?.extra?.[valueOverrideKey("totalExtra")]).toBe("999");
    const kept = recomputeNet({ ...row, ...patched });
    expect(kept.totalExtra).toBe("999");

    const formulaPatch = payrollPatchFromCell(row, { key: "baseSalary", label: "أساسي" }, "=E2+F2");
    expect(formulaPatch?.extra?.__f_baseSalary).toBe("=E2+F2");
    expect(payrollCellValue({ ...row, ...formulaPatch }, { key: "baseSalary", label: "أساسي" })).toBe("=E2+F2");

    const cleared = payrollPatchFromCell(
      { ...row, extra: { [valueOverrideKey("totalExtra")]: "999" }, totalExtra: "999" },
      extraCol,
      "",
    );
    expect(cleared?.extra?.[valueOverrideKey("totalExtra")]).toBeUndefined();
    const restored = recomputeNet({ ...row, ...cleared, extra: cleared?.extra });
    expect(n(restored.totalExtra)).toBe(n(row.totalExtra));
  });

  it("creates a blank extra sheet row with a unique payrow id", () => {
    const a = createBlankPayrollRow("صف إضافي");
    const b = createBlankPayrollRow("صف إضافي");
    expect(a.id.startsWith("payrow_")).toBe(true);
    expect(b.id).not.toBe(a.id);
    expect(a.name).toBe("صف إضافي");
    expect(a.baseSalary).toBe("0");
  });
});
