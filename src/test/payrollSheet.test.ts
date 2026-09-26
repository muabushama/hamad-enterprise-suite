import { describe, expect, it, beforeEach } from "vitest";
import { n } from "@/lib/islamPayrollEngine";
import {
  clearPayrollSheet,
  loadPayroll,
  loadPayrollSheetRemoved,
  recomputeNet,
  restorePayrollSheetRows,
  type PayrollStoredRow,
} from "@/lib/payrollStorage";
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
  columnFormulaPreview,
  columnFormulaToExcel,
  parseColumnFormula,
  stringifyColumnFormula,
  withColumnFormula,
  shiftExcelFormulaRows,
  shiftExcelFormulaCols,
  excelColumnIndex,
  appendFormulaAddress,
  appendFormulaOperator,
  formulaForApplyScope,
  repairStuckCellRefs,
  isValidExcelFormula,
  appendFormulaToken,
  excelRangeRef,
  formulaReferencesCoords,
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

  it("builds a column formula from names and expands it per row", () => {
    const cols = defaultPayrollSheetColumns();
    const tokens = parseColumnFormula("baseSalary|+|incentiveFixed|-|withdrawals");
    expect(columnFormulaPreview(tokens, cols)).toContain("+");
    const row2 = columnFormulaToExcel(tokens, cols, 2);
    const row3 = columnFormulaToExcel(tokens, cols, 3);
    expect(row2?.startsWith("=")).toBe(true);
    expect(row2).toContain("2");
    expect(row3).toContain("3");
    expect(row2).not.toBe(row3);
    const saved = withColumnFormula(cols, "net", stringifyColumnFormula(tokens));
    expect(saved.find((col) => col.key === "net")?.columnFormula).toBe("baseSalary|+|incentiveFixed|-|withdrawals");
    const shown = payrollCellValue(sampleRow(), saved.find((col) => col.key === "net")!, saved, 1);
    expect(shown.startsWith("=")).toBe(true);
    expect(shown).toContain("2");
  });

  it("shifts excel formula rows like fill-down", () => {
    expect(shiftExcelFormulaRows("=E2+F2", 2, 5)).toBe("=E5+F5");
    expect(shiftExcelFormulaRows("=$E$2+F2", 2, 4)).toBe("=$E$2+F4");
    expect(shiftExcelFormulaRows("=SUM(A1:A3)", 1, 2)).toBe("=SUM(A2:A4)");
  });

  it("builds a formula from clicked cells and operator buttons only", () => {
    expect(appendFormulaAddress("", "D5")).toBe("=D5");
    expect(appendFormulaAddress("=D5", "E5")).toBe("=E5");
    expect(appendFormulaOperator("=E5", "+")).toBe("=E5+");
    expect(appendFormulaAddress("=E5+", "F5")).toBe("=E5+F5");
    expect(appendFormulaOperator("=E5+", "-")).toBe("=E5-");
    expect(appendFormulaOperator("=E5+F5", "%")).toBe("=E5+F5%");
    expect(appendFormulaOperator("=", "+")).toBe("=");
    expect(appendFormulaOperator("=", "-")).toBe("=-");
    expect(excelColumnIndex("A")).toBe(0);
    expect(excelColumnIndex("Z")).toBe(25);
    expect(excelColumnIndex("AA")).toBe(26);
    expect(shiftExcelFormulaCols("=E5+F5", 3, 4)).toBe("=F5+G5");
    expect(shiftExcelFormulaCols("=$E5+F5", 3, 5)).toBe("=$E5+H5");
    expect(formulaForApplyScope("=E5+F5", { x: 3, y: 4 }, { x: 3, y: 6 }, "column")).toBe("=E7+F7");
    expect(formulaForApplyScope("=E5+F5", { x: 3, y: 4 }, { x: 5, y: 4 }, "row")).toBe("=G5+H5");
    expect(formulaForApplyScope("=E5+F5", { x: 3, y: 4 }, { x: 8, y: 9 }, "cell")).toBe("=E5+F5");
    expect(appendFormulaAddress("=AJ1", "AY1")).toBe("=AY1");
    expect(appendFormulaAddress("=AJ1+", "AY1")).toBe("=AJ1+AY1");
    expect(repairStuckCellRefs("=AJ1AY1")).toBe("=AJ1+AY1");
    expect(isValidExcelFormula("=AJ1AY1")).toBe(true);
    expect(isValidExcelFormula("=AJ1+")).toBe(false);
    expect(isValidExcelFormula("=AB")).toBe(false);
  });

  it("accepts excel functions and ranges like excel does", () => {
    expect(isValidExcelFormula("=SUM(E2:H2)")).toBe(true);
    expect(isValidExcelFormula("=ROUND(AVERAGE(E2:E9),2)")).toBe(true);
    expect(isValidExcelFormula('=IF(E2>F2,"زيادة","نقص")')).toBe(true);
    expect(isValidExcelFormula("=SUM(E2:H2")).toBe(false);
    expect(isValidExcelFormula('=IF(E2>1,"ناقص)')).toBe(false);
    expect(isValidExcelFormula("=SUM(E2:H2)+")).toBe(false);
    expect(isValidExcelFormula("=")).toBe(false);
  });

  it("keeps function names intact when filling formulas down or across", () => {
    expect(shiftExcelFormulaRows("=LOG10(A1)", 1, 2)).toBe("=LOG10(A2)");
    expect(shiftExcelFormulaCols("=LOG10(A1)", 0, 1)).toBe("=LOG10(B1)");
    expect(shiftExcelFormulaRows('=IF(A1>0,"A1","B2")', 1, 3)).toBe('=IF(A3>0,"A1","B2")');
    expect(shiftExcelFormulaRows("=SUM(E2:H2)", 2, 7)).toBe("=SUM(E7:H7)");
  });

  it("adds ranges and function tokens to the formula bar", () => {
    expect(excelRangeRef({ x: 4, y: 1 }, { x: 4, y: 1 })).toBe("E2");
    expect(excelRangeRef({ x: 4, y: 1 }, { x: 7, y: 1 })).toBe("E2:H2");
    expect(excelRangeRef({ x: 7, y: 5 }, { x: 4, y: 1 })).toBe("E2:H6");
    expect(appendFormulaToken("", "SUM(")).toBe("=SUM(");
    expect(appendFormulaAddress("=SUM(", "E2:H2")).toBe("=SUM(E2:H2");
    expect(appendFormulaAddress("=SUM(E2:H2", "E2:G2")).toBe("=SUM(E2:G2");
    expect(appendFormulaToken("=SUM(E2:H2", ")")).toBe("=SUM(E2:H2)");
  });

  it("detects self reference inside ranges", () => {
    expect(formulaReferencesCoords("=SUM(E2:H2)", 5, 1)).toBe(true);
    expect(formulaReferencesCoords("=SUM(E2:H2)", 5, 2)).toBe(false);
    expect(formulaReferencesCoords("=E2+F2", 4, 1)).toBe(true);
    expect(formulaReferencesCoords('=IF(A1>0,"E2","x")', 4, 1)).toBe(false);
  });

  it("replaces the whole sheet from an uploaded file's headers", () => {
    savePayrollSheetLayout(defaultPayrollSheetColumns());
    const aoa = [
      ["الكود", "الاسم", "الراتب الأساسي للعامل (صافي)", "بند خاص"],
      ["501", "موظف جديد", "5000", "abc"],
      ["502", "موظف تاني", "6000", "xyz"],
    ];
    const merged = mergeImportedPayrollSheet([sampleRow()], loadPayrollSheetLayout(), aoa, "replace");
    expect(merged.rows).toHaveLength(2);
    expect(merged.rows.some((r) => r.id === "EMP-1")).toBe(false);
    const visible = merged.columns.filter((c) => !c.hidden).map((c) => c.label);
    expect(visible.slice(0, 4)).toEqual(["الكود", "الاسم", "الراتب الأساسي للعامل (صافي)", "بند خاص"]);
    expect(merged.columns.some((c) => c.key === "net" && c.hidden)).toBe(true);
    expect(merged.rows[0].baseSalary).toBe("5000");
  });

  it("clears the whole period sheet and can restore employee rows", () => {
    localStorage.setItem(
      "erp_employees_v1",
      JSON.stringify([{ id: "EMP-9", name: "موظف تجربة", code: "909", baseSalary: "4000", status: "active" }]),
    );
    const key = "2026-01";
    expect(loadPayroll(key).some((r) => r.id === "EMP-9")).toBe(true);
    clearPayrollSheet(key);
    expect(loadPayrollSheetRemoved(key)).toContain("EMP-9");
    expect(loadPayroll(key)).toHaveLength(0);
    expect(loadPayroll("2026-02").some((r) => r.id === "EMP-9")).toBe(true);
    restorePayrollSheetRows(key);
    expect(loadPayroll(key).some((r) => r.id === "EMP-9")).toBe(true);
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
