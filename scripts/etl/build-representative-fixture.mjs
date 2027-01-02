/** Synthetic full-module snapshot for isolated cutover tests. No production PII. */
import fs from "node:fs";
import path from "node:path";

const products = Array.from({ length: 24 }, (_, i) => ({
  id: `P-${i + 1}`,
  sku: `SKU-${i + 1}`,
  warehouseSku: `SKU-${i + 1}`,
  nameAr: `صنف ${i + 1}`,
  openingQty: 10 + i,
  barcodes: [`BC-${i + 1}`],
  saleUnits: [{ id: `SU-${i + 1}`, name: "قطعة", piecesPerUnit: 1 }],
}));

const invoices = Array.from({ length: 18 }, (_, i) => ({
  id: `INV-${String(i + 1).padStart(3, "0")}`,
  customer: `عميل ${i + 1}`,
  subtotal: 100 + i,
  discount: 0,
  confirmed: i % 2 === 0,
  date: "2026-06-15",
  invoiceItems: [
    {
      productId: `P-${(i % 24) + 1}`,
      sku: `SKU-${(i % 24) + 1}`,
      name: `صنف ${(i % 24) + 1}`,
      qty: 1,
      price: 100 + i,
    },
  ],
}));

const employees = Array.from({ length: 12 }, (_, i) => ({
  id: `EMP-${i + 1}`,
  name: `موظف ${i + 1}`,
  position: i % 2 ? "محاسب" : "مخزني",
  status: "active",
  loginEmail: i === 0 ? "a@b.c" : undefined,
  loginPasswordHash: i === 0 ? "abc" : undefined,
  nickname: i === 0 ? "أبو علي" : undefined,
}));

const rows = [
  { storage_key: "erp_sync_tombstones_v1", value: JSON.stringify({ "GONE-1": 1 }) },
  { storage_key: "erp_sales_invoices_v1", value: JSON.stringify(invoices.map((row) => ({ id: row.id, amount: String(row.subtotal) }))) },
  { storage_key: "erp_origin_countries_v2", value: JSON.stringify([{ id: "EG", code: "EG", name: "مصر" }]) },
  { storage_key: "erp_product_units_v1", value: JSON.stringify([{ id: "U-1", name: "قطعة" }]) },
  { storage_key: "erp_product_catalog_v1", value: JSON.stringify(products) },
  { storage_key: "erp_sales_invoice_rows_v1", value: JSON.stringify(invoices.slice(0, 12)) },
  { storage_key: "erp_pos_invoice_rows_v1", value: JSON.stringify(invoices.slice(12).map((row) => ({ ...row, customer: `عميل POS ${row.id}` }))) },
  { storage_key: "erp_customers_v1", value: JSON.stringify(Array.from({ length: 10 }, (_, i) => ({ id: `C-${i + 1}`, name: `عميل ${i + 1}`, phone: "01000000000" }))) },
  { storage_key: "erp_suppliers_v1", value: JSON.stringify(Array.from({ length: 6 }, (_, i) => ({ id: `S-${i + 1}`, name: `مورد ${i + 1}` }))) },
  {
    storage_key: "erp_stock_movements_v1",
    value: JSON.stringify([
      ...products.map((p, i) => ({ id: `SM-IN-${i + 1}`, sku: p.sku, qtyIn: 8, qtyOut: 0, date: "2026-01-01" })),
      ...invoices.slice(0, 8).map((inv, i) => ({ id: `SM-OUT-${i + 1}`, sku: inv.invoiceItems[0].sku, qtyIn: 0, qtyOut: 1, date: "2026-06-15", refType: "sales", refId: inv.id })),
    ]),
  },
  {
    storage_key: "erp_inventory_v1",
    value: JSON.stringify(products.map((p) => ({ id: `LOT-${p.id}`, productCode: p.sku, sku: p.sku, qty: 7 }))),
  },
  { storage_key: "erp_employees_v1", value: JSON.stringify(employees) },
  {
    storage_key: "erp_attendance_v2",
    value: JSON.stringify(employees.map((emp, i) => ({ id: `ATT-${i + 1}`, employeeId: emp.id, date: "2026-06-15", status: "present" }))),
  },
  {
    storage_key: "erp_journal_entries_v3",
    value: JSON.stringify(
      invoices.slice(0, 8).map((inv) => ({
        id: `JE-${inv.id}`,
        date: "2026-06-15",
        description: `بيع ${inv.id}`,
        reference: inv.id,
        referenceType: "sales_invoice",
        status: "posted",
        lines: [
          { accountCode: "142", accountName: "عملاء", debit: inv.subtotal, credit: 0 },
          { accountCode: "41", accountName: "مبيعات", debit: 0, credit: inv.subtotal },
        ],
      })),
    ),
  },
  {
    storage_key: "erp_purchase_invoice_rows_v1",
    value: JSON.stringify(
      Array.from({ length: 6 }, (_, i) => ({
        id: `PINV-${i + 1}`,
        supplier: `مورد ${i + 1}`,
        supplierId: `S-${i + 1}`,
        date: "2026-05-01",
        confirmed: true,
        subtotalEGP: 50 + i,
        items: [{ sku: `SKU-${i + 1}`, name: `صنف ${i + 1}`, qty: 2, price: 25 }],
      })),
    ),
  },
  {
    storage_key: "erp_treasury_transactions_v1",
    value: JSON.stringify([
      { id: "TX-1", type: "in", description: "تحصيل", amount: "1,000", date: "2026-06-15", payVia: "cash" },
      { id: "TX-2", type: "out", description: "صرف", amount: "200", date: "2026-06-16", payVia: "bank" },
    ]),
  },
  { storage_key: "erp_departments_v1", value: JSON.stringify([{ id: "D-1", name: "حسابات" }, { id: "D-2", name: "مخزن" }]) },
  { storage_key: "erp_payroll_sync_log_v1", value: JSON.stringify([{ id: "L1", at: "2020-01-01" }, { id: "L2", at: "2027-01-01" }]) },
  {
    storage_key: "erp_payroll_runs_v1",
    value: JSON.stringify({
      "2026-06": {
        periodKey: "2026-06",
        status: "draft",
        rows: employees.map((emp) => ({ id: emp.id, name: emp.name, baseSalary: "1000", net: "900" })),
      },
    }),
  },
  {
    storage_key: "erp_google_payroll_v1",
    value: JSON.stringify({
      "2026-06": { periodKey: "2026-06", status: "review", rows: employees.map((emp) => ({ id: emp.id, employeeId: emp.id })) },
    }),
  },
  { storage_key: "erp_accounts_v3", value: "[]" },
  { storage_key: "erp_shipments_v1", value: JSON.stringify([{ id: "SH-1", supplier: "مورد 1", containers: 2, status: "in_transit" }]) },
];

const out = path.join(process.cwd(), "scripts", "etl", "fixtures", "representative-snapshot.json");
fs.writeFileSync(out, JSON.stringify({ rows }, null, 2));
console.log(`wrote ${out} keys=${rows.length}`);
