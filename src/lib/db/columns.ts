import tableColumns from "@/lib/db/table-columns.json";

export type TableColumnSpec = { columns: string[]; list: string[] };

export const TABLE_COLUMNS = tableColumns as Record<string, TableColumnSpec>;

export const SYSTEM_COLS = new Set([
  "workspace_id",
  "created_at",
  "updated_at",
  "deleted_at",
]);

export const CHILD_DOC_FIELDS = new Set([
  "children",
  "invoiceItems",
  "items",
  "lines",
  "rows",
  "barcodes",
  "saleUnits",
  "supplierLinks",
  "brandLinks",
  "prices",
  "comboLines",
  "assemblyLines",
  "salePrices",
  "purchasePrices",
  "tierPrices",
  "tierPurchasePrices",
  "colorVariants",
  "branchStocks",
]);

export type ChildSpec = {
  table: string;
  fk: string;
  fields: string[];
  mode?: "rows" | "barcodes" | "prices" | "components" | "warehouse_nodes" | "branch_stock";
};

export const POS_CATALOG_CHILD_TABLES = new Set([
  "erp_product_barcodes",
  "erp_product_sale_units",
  "erp_product_prices",
  "erp_product_colors",
]);

export const CHILD_TABLES: Record<string, ChildSpec[]> = {
  erp_invoices: [{ table: "erp_invoice_lines", fk: "invoice_id", fields: ["invoiceItems", "items"] }],
  erp_purchase_invoices: [{ table: "erp_purchase_invoice_lines", fk: "invoice_id", fields: ["items", "invoiceItems"] }],
  erp_journal_entries: [{ table: "erp_journal_lines", fk: "entry_id", fields: ["lines"] }],
  erp_goods_receipts: [{ table: "erp_goods_receipt_lines", fk: "receipt_id", fields: ["items", "lines"] }],
  erp_payroll_runs: [{ table: "erp_payroll_lines", fk: "run_id", fields: ["rows"] }],
  erp_warehouses: [{ table: "erp_warehouse_nodes", fk: "warehouse_id", fields: ["rooms"], mode: "warehouse_nodes" }],
  erp_products: [
    { table: "erp_product_barcodes", fk: "product_id", fields: ["barcodes"], mode: "barcodes" },
    { table: "erp_product_suppliers", fk: "product_id", fields: ["supplierLinks"] },
    { table: "erp_product_sale_units", fk: "product_id", fields: ["saleUnits"] },
    {
      table: "erp_product_prices",
      fk: "product_id",
      fields: ["salePrices", "purchasePrices", "tierPrices", "tierPurchasePrices"],
      mode: "prices",
    },
    { table: "erp_product_components", fk: "product_id", fields: ["comboLines", "assemblyLines"], mode: "components" },
    { table: "erp_product_colors", fk: "product_id", fields: ["colorVariants"] },
    { table: "erp_product_branch_stock", fk: "product_id", fields: ["branchStocks"], mode: "branch_stock" },
  ],
};

export const FIELD_ALIASES: Record<string, string> = {
  contractEndDate: "contract_end",
  contractEnd: "contract_end",
  loginEmail: "login_email",
  nameAr: "name_ar",
  nameEn: "name_en",
  qtyIn: "qty_in",
  qtyOut: "qty_out",
  partyId: "party_id",
  partyName: "party_name",
  customerId: "party_id",
  customer: "party_name",
  supplierId: "party_id",
  supplier: "party_name",
  docDate: "doc_date",
  date: "doc_date",
  joinDate: "join_date",
  salaryCode: "salary_code",
  shortName: "short_name",
  departmentId: "department_id",
  activityBranchId: "activity_branch_id",
  primaryWorkLocationId: "primary_work_location_id",
  defaultAttendanceLocationId: "default_attendance_location_id",
  assignedWarehouseId: "assigned_warehouse_id",
  workLocationIds: "work_location_ids",
  familyMembers: "family_members",
  customFields: "custom_fields",
  floatingAttendance: "floating_attendance",
  annualLeaveDays: "annual_leave_days",
  overtimeMonthDays: "overtime_month_days",
  overtimeShiftHours: "overtime_shift_hours",
  overtimeAfterHour: "overtime_after_hour",
  maritalStatus: "marital_status",
  hasDependents: "has_dependents",
  shiftId: "shift_id",
  updatedAtMs: "updated_at_ms",
  warehouseSku: "warehouse_sku",
  piecesPerUnit: "pieces_per_unit",
  packKind: "pack_kind",
  allowSplitSale: "allow_split_sale",
  setPieces: "set_pieces",
  minQtyAlert: "min_qty_alert",
  productType: "product_type",
  saleMode: "sale_mode",
  showInSales: "show_in_sales",
  notForSale: "not_for_sale",
  openingQty: "opening_qty",
  barcodeType: "barcode_type",
  imageUrl: "image_url",
  pdfUrl: "pdf_url",
  paidAmount: "paid_amount",
  paymentMethod: "payment_method",
  docKind: "doc_kind",
  accountCode: "account_code",
  accountName: "account_name",
  employeeId: "employee_id",
  employeeName: "employee_name",
  sessionDate: "session_date",
  checkIn: "check_in",
  checkOut: "check_out",
  periodKey: "period_key",
  runId: "run_id",
  baseSalary: "base_salary",
  jobTitle: "job_title",
  parentId: "parent_id",
  parentCode: "parent_code",
  mainSection: "main_section",
  accountType: "account_type",
  systemRole: "system_role",
  isHidden: "is_hidden",
  isLocked: "is_locked",
  openingBalance: "opening_balance",
  schemaVersion: "schema_version",
  isSystemAccount: "is_system_account",
  productCode: "product_code",
  warehouseCode: "warehouse_code",
  warehouseName: "warehouse_name",
  roomName: "room_name",
  bayName: "bay_name",
  shelfName: "shelf_name",
  columnName: "column_name",
  salePrice: "sale_price",
  costPrice: "cost_price",
  unitCost: "unit_cost",
  refType: "ref_type",
  refId: "ref_id",
  productName: "product_name",
  warehouseId: "warehouse_id",
};

export const DEFAULT_LIST_LIMIT: Record<string, number> = {
  erp_payroll_sync_log_v1: 40,
  erp_payroll_sync_events: 40,
  erp_notifications_v1: 100,
  erp_notifications: 100,
  erp_accounting_audit_v1: 100,
  erp_accounting_audit: 100,
  erp_hr_task_notifications_v1: 100,
  erp_hr_task_notifications: 100,
};

export function pkColumn(table: string): "id" | "code" {
  return table === "chart_of_accounts" || table === "erp_currency_rates" ? "code" : "id";
}

export function tableHas(table: string, col: string): boolean {
  return Boolean(TABLE_COLUMNS[table]?.columns.includes(col));
}

export function listSelect(table: string): string {
  const spec = TABLE_COLUMNS[table];
  if (!spec?.list?.length) return "*";
  const cols = spec.list.filter((c) => c !== "workspace_id");
  return cols.length ? cols.join(",") : "*";
}

export function detailSelect(table: string): string {
  const spec = TABLE_COLUMNS[table];
  if (!spec?.columns?.length) return "*";
  return spec.columns.filter((c) => c !== "workspace_id").join(",") || "*";
}

export function camelToSnake(key: string): string {
  if (FIELD_ALIASES[key]) return FIELD_ALIASES[key];
  return key.replace(/[A-Z]/g, (ch) => `_${ch.toLowerCase()}`);
}

export function moneyValue(raw: unknown): number | null {
  if (raw == null || raw === "") return null;
  if (typeof raw === "number" && Number.isFinite(raw)) return raw;
  const n = Number(
    String(raw)
      .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
      .replace(/٫/g, ".")
      .replace(/[٬,]/g, "")
      .replace(/[^\d.-]/g, ""),
  );
  return Number.isFinite(n) ? n : null;
}
