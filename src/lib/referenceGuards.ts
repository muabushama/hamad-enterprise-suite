/**
 * فحص المراجع قبل الحذف.
 *
 * البيانات مخزَّنة كمفاتيح localStorage منفصلة بلا مفاتيح أجنبية، فحذف سجل رئيسي
 * يترك سجلات تابعة تشير إلى معرّف غير موجود. هذه الدوال تُرجع وصفاً عربياً لكل
 * ارتباط قائم حتى تمنع الواجهة الحذف وتشرح السبب.
 */

type Row = Record<string, unknown>;

function readRows(key: string): Row[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) return parsed as Row[];
    // بعض المفاتيح تُخزَّن كخريطة فترات { "2026-09": { rows: [...] } }
    if (parsed && typeof parsed === "object") {
      return Object.values(parsed as Record<string, unknown>).flatMap((v) => {
        if (Array.isArray(v)) return v as Row[];
        const rows = (v as { rows?: unknown })?.rows;
        return Array.isArray(rows) ? (rows as Row[]) : [];
      });
    }
    return [];
  } catch {
    return [];
  }
}

function countMatching(key: string, match: (row: Row) => boolean): number {
  return readRows(key).filter(match).length;
}

function describe(label: string, count: number): string | null {
  return count > 0 ? `${count} ${label}` : null;
}

/** ارتباطات تمنع حذف موظف. */
export function employeeDeleteBlockers(employeeId: string): string[] {
  const idMatch = (field: string) => (r: Row) => r[field] === employeeId;
  return [
    describe("سجل حضور", countMatching("erp_attendance_v2", idMatch("employeeId"))),
    describe("صف مرتبات", countMatching("erp_payroll_v1", idMatch("id"))),
    describe("صف في دورات المرتبات", countMatching("erp_payroll_runs_v1", idMatch("id"))),
    describe("طلب إجازة", countMatching("erp_leaves_v1", idMatch("employeeId"))),
    describe("مهمة", countMatching("erp_hr_tasks_v1", idMatch("employeeId"))),
    describe("تقييم أداء", countMatching("erp_hr_kpi_reviews_v1", idMatch("employeeId"))),
  ].filter((x): x is string => x !== null);
}

/** ارتباطات تمنع حذف عميل. */
export function customerDeleteBlockers(customerId: string, customerName?: string): string[] {
  const name = customerName?.trim();
  const byParty = (r: Row) =>
    r.customerId === customerId ||
    r.partyId === customerId ||
    (!!name && (r.customerName === name || r.partyName === name || r.customer === name));
  return [
    describe("فاتورة بيع", countMatching("erp_sales_invoices_v1", byParty)),
    describe("قيد محاسبي", countMatching("erp_journal_entries_v3", byParty)),
    describe("شيك", countMatching("erp_checks_v1", byParty)),
    describe("قسط", countMatching("erp_installments_v1", byParty)),
  ].filter((x): x is string => x !== null);
}

/** ارتباطات تمنع حذف مورد. */
export function supplierDeleteBlockers(supplierId: string, supplierName?: string): string[] {
  const name = supplierName?.trim();
  const byParty = (r: Row) =>
    r.supplierId === supplierId ||
    r.partyId === supplierId ||
    (!!name && (r.supplierName === name || r.partyName === name || r.supplier === name));
  return [
    describe("فاتورة شراء", countMatching("erp_purchase_invoices_v1", byParty)),
    describe("قيد محاسبي", countMatching("erp_journal_entries_v3", byParty)),
    describe("شحنة", countMatching("erp_shipments_v1", byParty)),
  ].filter((x): x is string => x !== null);
}

/** ارتباطات تمنع حذف منتج. */
export function productDeleteBlockers(sku: string): string[] {
  const bySku = (r: Row) => r.sku === sku || r.productCode === sku || r.id === sku;
  const stockQty = readRows("erp_inventory_v1")
    .filter(bySku)
    .reduce((sum, r) => sum + (Number(r.qty) || 0), 0);
  return [
    stockQty > 0 ? `رصيد مخزون ${stockQty}` : null,
    describe("حركة مخزون", countMatching("erp_stock_movements_v1", bySku)),
  ].filter((x): x is string => x !== null);
}
