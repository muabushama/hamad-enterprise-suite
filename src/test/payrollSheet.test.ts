import { describe, expect, it, beforeEach } from "vitest";
import { n } from "@/lib/islamPayrollEngine";
import {
  clearPayrollSheet,
  loadPayroll,
  loadPayrollSheetRemoved,
  markPayrollRowsRemoved,
  recomputeNet,
  savePayroll,
  type PayrollStoredRow,
} from "@/lib/payrollStorage";
import { savePayrollRun } from "@/lib/payrollIslamStorage";
import {
  defaultPayrollSheetColumns,
  excelColumnLetter,
  hideOrRemovePayrollColumn,
  isPayrollCoreKey,
  loadPayrollSheetLayout,
  PAYROLL_SHEET_LAYOUT_KEY,
  payrollCellValue,
  payrollPatchFromCell,
  mergeGridValuesIntoPayrollRows,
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
  cellCoordsFromEventTarget,
  sanitizePayrollCellText,
  formulaForApplyScope,
  repairStuckCellRefs,
  isValidExcelFormula,
  appendFormulaToken,
  excelRangeRef,
  formulaReferencesCoords,
  evalExcelFormulaOnRow,
  payrollCellDisplayValue,
} from "@/lib/payrollSheetLayout";
import {
  mergeImportedPayrollSheet,
  payrollSheetToAoA,
  createBlankPayrollRow,
  parsePayrollXlsx,
  resolvePayrollHeaderKey,
} from "@/lib/payrollSheetIo";
import * as XLSX from "xlsx";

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
    const withTwo = [...cols, { key: "custom_old", label: "قديم", custom: true }, { key: "custom_new", label: "جديد", custom: true }];
    const lastCustom = [...withTwo].reverse().find((c) => c.custom);
    expect(lastCustom?.key).toBe("custom_new");
    expect(hideOrRemovePayrollColumn(withTwo, lastCustom!.key).some((c) => c.key === "custom_new")).toBe(false);
    expect(hideOrRemovePayrollColumn(withTwo, lastCustom!.key).some((c) => c.key === "custom_old")).toBe(true);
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

  it("keeps typed sheet edits when ending formula mode from the live grid", () => {
    const row = sampleRow();
    const cols = defaultPayrollSheetColumns().filter((c) => ["code", "name", "baseSalary", "allowance1"].includes(c.key));
    const grid = [
      [row.code || "", row.name, "4100", "900"],
    ];
    const next = mergeGridValuesIntoPayrollRows([row], cols, (x, y) => grid[y]?.[x] ?? "");
    expect(next[0].baseSalary).toBe("4100");
    expect(next[0].allowance1).toBe("900");
    expect(next[0].name).toBe(row.name);
    const withFormula = {
      ...row,
      extra: { __f_baseSalary: "=E2+F2" },
    };
    const kept = mergeGridValuesIntoPayrollRows([withFormula], cols, (x, y) =>
      cols[x]?.key === "baseSalary" ? "4100" : grid[y]?.[x] ?? "",
    );
    expect(kept[0].extra?.__f_baseSalary).toBe("=E2+F2");
    expect(kept[0].baseSalary).toBe(row.baseSalary);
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
    const cols = defaultPayrollSheetColumns();
    const materialized = recomputeNet({ ...row, extra: { __f_allowance1: "=1000+250" } });
    expect(n(materialized.allowance1)).toBe(1250);
    expect(n(evalExcelFormulaOnRow("=E2+F2", row, cols))).toBe(n(row.baseSalary) + n(row.allowance1));
    expect(n(evalExcelFormulaOnRow("=SUM(E2:F2)", row, cols))).toBe(n(row.baseSalary) + n(row.allowance1));
    expect(
      n(payrollCellDisplayValue({ ...row, ...formulaPatch }, { key: "totalExtra", label: "إجمالي" }, cols)),
    ).toBeGreaterThanOrEqual(0);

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
    expect(shown).toBe("4300");
  });

  it("never shows NaN for empty or broken computed cells", () => {
    expect(sanitizePayrollCellText("NaN", true)).toBe("0");
    expect(sanitizePayrollCellText("ليس رقمًا", true)).toBe("0");
    expect(sanitizePayrollCellText("١٬٦٦٦٫٥", true)).toBe("1666.5");
    const empty = payrollCellValue(
      { id: "x", name: "ف", code: "1", baseSalary: "", incentives: "", deductions: "", extraIncentive: "", extraDeduction: "", tax: "", insurance: "", net: "NaN" },
      { key: "net", label: "صافي", computed: true },
      defaultPayrollSheetColumns(),
      0,
    );
    expect(empty).toBe("0");
    expect(empty.toLowerCase()).not.toContain("nan");
    const patched = payrollPatchFromCell(sampleRow(), { key: "penaltyDays", label: "جزاء" }, "NaN");
    expect(patched?.penaltyDays).toBe("0");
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

  it("reads spreadsheet cell coordinates from a clicked td", () => {
    document.body.innerHTML = `
      <table>
        <thead><tr><td></td><td>A</td><td>B</td></tr></thead>
        <tbody>
          <tr><td>1</td><td data-x="4" data-y="1">100</td><td>200</td></tr>
        </tbody>
      </table>
    `;
    const marked = document.querySelector("td[data-x]") as HTMLTableCellElement;
    expect(cellCoordsFromEventTarget(marked)).toEqual({ x: 4, y: 1 });
    const fallback = document.querySelector("tbody tr td:last-child") as HTMLTableCellElement;
    expect(cellCoordsFromEventTarget(fallback)).toEqual({ x: 1, y: 0 });
    expect(cellCoordsFromEventTarget(document.querySelector("thead td"))).toBeNull();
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

  it("does not refill the sheet from the employee file after the user typed a few rows", () => {
    localStorage.setItem(
      "erp_employees_v1",
      JSON.stringify([
        { id: "EMP-9", name: "موظف تجربة", salaryCode: "909", salary: "4000", status: "active" },
        { id: "EMP-10", name: "موظف تاني", salaryCode: "010", salary: "2700", status: "active" },
      ]),
    );
    const key = "2026-01";
    savePayroll(
      [
        {
          id: "EMP-642750",
          name: "رفاعي محمد",
          code: "EMP-642750",
          baseSalary: "9500",
          incentives: "0",
          deductions: "0",
          extraIncentive: "0",
          extraDeduction: "0",
          tax: "0",
          insurance: "0",
          net: "9500",
        },
        {
          id: "EMP-642749",
          name: "محمد جمال",
          code: "EMP-642749",
          baseSalary: "12000",
          incentives: "0",
          deductions: "0",
          extraIncentive: "0",
          extraDeduction: "0",
          tax: "0",
          insurance: "0",
          net: "12000",
        },
      ],
      key,
    );
    const rows = loadPayroll(key).filter((r) => !r.isDemo);
    expect(rows).toHaveLength(2);
    expect(rows.some((r) => r.id === "EMP-9" || r.code === "010")).toBe(false);
  });

  it("clears the whole period sheet and does not bring employee-file rows back", () => {
    localStorage.setItem(
      "erp_employees_v1",
      JSON.stringify([{ id: "EMP-9", name: "موظف تجربة", code: "909", baseSalary: "4000", status: "active" }]),
    );
    const key = "2026-01";
    savePayroll(
      [
        {
          id: "EMP-9",
          name: "موظف تجربة",
          code: "909",
          baseSalary: "4000",
          incentives: "0",
          deductions: "0",
          extraIncentive: "0",
          extraDeduction: "0",
          tax: "0",
          insurance: "0",
          net: "4000",
        },
      ],
      key,
    );
    expect(loadPayroll(key).some((r) => r.id === "EMP-9")).toBe(true);
    clearPayrollSheet(key);
    expect(loadPayrollSheetRemoved(key)).toContain("EMP-9");
    expect(loadPayroll(key)).toHaveLength(0);
    expect(loadPayroll(key).some((r) => r.id === "EMP-9")).toBe(false);
    expect(loadPayroll("2026-02").some((r) => r.id === "EMP-9")).toBe(false);
  });

  it("maps islam-style excel headers to core payroll columns", () => {
    const cols = defaultPayrollSheetColumns();
    expect(resolvePayrollHeaderKey("كود الموظف", cols)).toBe("code");
    expect(resolvePayrollHeaderKey("الاجر الاساسي", cols)).toBe("baseSalary");
    expect(resolvePayrollHeaderKey("صافى الراتب", cols)).toBe("net");
    expect(resolvePayrollHeaderKey("ساعات غمل اضافيه", cols)).toBe("overtimePay");
    expect(resolvePayrollHeaderKey("وعاء السنة", cols)).toBe("annualTaxableBase");
  });

  it("reads a titled workbook with two tables and keeps formulas", () => {
    const aoa = [
      ["نموذج السداد الشهري لشهر يناير 2025"],
      ["اجمالي الاجور خلال الفترة", "", "", "ضريبة الفترة"],
      [],
      ["مسلسل", "كود الموظف", "الاسم", "الاجر التأميني", "ضريبة الفترة", "وعاء السنة"],
      [],
      ["1", "101", "علي حسن", "2700", "1142", "119781"],
      ["الاجمالي", "", "", "2700", "1142", "119781"],
      [],
      ["مسلسل", "كود الموظف", "الاسم", "الاجر الاساسي", "بدلات", "حوافز", "صافى الراتب"],
      [],
      ["1", "101", "علي حسن", "2700", "700", "1500", "=M11-X11"],
      ["الاجمالي", "", "", "5400", "1400", "3000", ""],
    ];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws["G11"].f = "M11-X11";
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "يناير");
    const buffer = XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
    const parsed = parsePayrollXlsx(buffer);
    const merged = mergeImportedPayrollSheet([], defaultPayrollSheetColumns(), parsed, "replace");
    expect(merged.rows).toHaveLength(1);
    expect(merged.rows[0].code).toBe("101");
    expect(merged.rows[0].name).toBe("علي حسن");
    expect(merged.rows[0].baseSalary).toBe("2700");
    expect(merged.rows[0].allowance1).toBe("700");
    expect(merged.rows[0].incentiveFixed).toBe("1500");
    expect(merged.rows[0].insuredSalary).toBe("2700");
    expect(merged.rows[0].monthlyIncomeTax).toBe("1142");
    expect(merged.rows[0].net === "10500" || String(merged.rows[0].extra?.__f_net || merged.rows[0].net).includes("M11")).toBe(true);
    expect(merged.columns.some((c) => c.key === "overtimePay" && c.hidden)).toBe(true);
  });

  it("creates a blank extra sheet row with a unique payrow id", () => {
    const a = createBlankPayrollRow("صف إضافي");
    const b = createBlankPayrollRow("صف إضافي");
    expect(a.id.startsWith("payrow_")).toBe(true);
    expect(b.id).not.toBe(a.id);
    expect(a.name).toBe("صف إضافي");
    expect(a.baseSalary).toBe("0");
  });

  it("hides tombstoned identities even when the payroll run is locked", () => {
    const key = "2026-01";
    savePayroll(
      [
        {
          id: "payrow_keep",
          name: "يبقى",
          code: "099",
          baseSalary: "1000",
          incentives: "0",
          deductions: "0",
          extraIncentive: "0",
          extraDeduction: "0",
          tax: "0",
          insurance: "0",
          net: "1000",
        },
        {
          id: "payrow_012",
          name: "محذوف",
          code: "012",
          baseSalary: "2700",
          incentives: "0",
          deductions: "0",
          extraIncentive: "0",
          extraDeduction: "0",
          tax: "0",
          insurance: "0",
          net: "2700",
        },
      ],
      key,
    );
    markPayrollRowsRemoved(key, ["payrow_012", "012"]);
    const runRows = [
      {
        id: "payrow_keep",
        name: "يبقى",
        code: "099",
        baseSalary: "1000",
        incentives: "0",
        deductions: "0",
        extraIncentive: "0",
        extraDeduction: "0",
        tax: "0",
        insurance: "0",
        net: "1000",
      },
      {
        id: "payrow_012",
        name: "محذوف",
        code: "012",
        baseSalary: "2700",
        incentives: "0",
        deductions: "0",
        extraIncentive: "0",
        extraDeduction: "0",
        tax: "0",
        insurance: "0",
        net: "2700",
      },
    ];
    savePayrollRun({ periodKey: key, status: "approved", rows: runRows, audit: [] });
    const rows = loadPayroll(key).filter((r) => !r.isDemo);
    expect(rows.some((r) => r.id === "payrow_012" || r.code === "012")).toBe(false);
    expect(rows.some((r) => r.id === "payrow_keep")).toBe(true);
  });
});
