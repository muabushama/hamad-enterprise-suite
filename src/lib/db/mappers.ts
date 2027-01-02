import {
  CHILD_DOC_FIELDS,
  CHILD_TABLES,
  FIELD_ALIASES,
  SYSTEM_COLS,
  TABLE_COLUMNS,
  camelToSnake,
  moneyValue,
  pkColumn,
  tableHas,
} from "@/lib/db/columns";

const SKIP_DOC_FIELDS = new Set(CHILD_DOC_FIELDS);
for (const specs of Object.values(CHILD_TABLES)) {
  for (const spec of specs) {
    for (const field of spec.fields) SKIP_DOC_FIELDS.add(field);
  }
}

/** KV storage key → relational table (list documents). */

export const KV_TABLE: Record<string, string> = {
  erp_product_catalog_v1: "erp_products",
  erp_product_units_v1: "erp_units",
  erp_product_brands_v2: "erp_brands",
  erp_categories_tree_v2: "erp_categories",
  erp_origin_countries_v2: "erp_origin_countries",
  erp_sales_groups_v2: "erp_sales_groups",
  erp_side_kinds_v1: "erp_side_kinds",
  erp_inventory_v1: "erp_stock_lots",
  erp_stock_movements_v1: "erp_stock_movements",
  erp_sales_stock_holds_v1: "erp_stock_holds",
  erp_activity_branches_v1: "erp_activity_branches",
  erp_warehouses_structure_v1: "erp_warehouses",
  erp_warehouse_layouts_v1: "erp_warehouse_layouts",
  erp_product_locations_v1: "erp_product_locations",
  erp_location_history_v1: "erp_location_history",
  erp_slotting_plans_v1: "erp_slotting_plans",
  erp_slotting_rules_v1: "erp_slotting_rules",
  erp_receipts_v1: "erp_receipts",
  erp_goods_receipts_v1: "erp_goods_receipts",
  erp_dispatch_v1: "erp_dispatch",
  erp_transfers_v1: "erp_transfers",
  erp_stocktake_v1: "erp_stocktake_sessions",
  erp_serials_v1: "erp_serials",
  erp_customers_v1: "erp_parties",
  erp_suppliers_v1: "erp_parties",
  erp_customer_suppliers_v1: "erp_parties",
  erp_supplier_groups_v1: "erp_supplier_groups",
  erp_sales_invoice_rows_v1: "erp_invoices",
  erp_pos_invoice_rows_v1: "erp_invoices",
  erp_quotes_v1: "erp_invoices",
  erp_pending_sales_v1: "erp_invoices",
  erp_sales_returns_rows_v1: "erp_sales_returns",
  erp_purchase_invoice_rows_v1: "erp_purchase_invoices",
  erp_purchase_returns_rows_v1: "erp_purchase_returns",
  erp_installments_v1: "erp_installments",
  erp_checks_v1: "erp_checks",
  erp_promissory_notes_v1: "erp_promissory_notes",
  erp_payment_plans_v1: "erp_payment_plans",
  erp_shipments_v1: "erp_shipments",
  erp_customs_v1: "erp_customs",
  erp_lcs_v1: "erp_lcs",
  erp_landed_cost_calcs_v1: "erp_landed_costs",
  erp_currency_rates_v1: "erp_currency_rates",
  erp_pos_discount_requests_v1: "erp_pos_discount_requests",
  erp_accounts_v3: "chart_of_accounts",
  erp_journal_entries_v3: "erp_journal_entries",
  erp_treasury_transactions_v1: "erp_treasury_transactions",
  erp_accounting_closings_v1: "erp_period_closings",
  erp_accounting_audit_v1: "erp_accounting_audit",
  erp_ops_audit_v1: "erp_ops_audit",
  erp_expenses_v1: "erp_expenses",
  erp_employees_v1: "erp_employees",
  erp_attendance_v2: "erp_attendance",
  erp_attendance_presence_v1: "erp_attendance_presence",
  erp_leaves_v1: "erp_leaves",
  erp_hr_leave_types_v1: "erp_leave_types",
  erp_hr_shifts_v1: "erp_shifts",
  erp_departments_v1: "erp_departments",
  erp_hr_work_locations_v1: "erp_work_locations",
  erp_hr_staff_accounts_v1: "erp_hr_staff_accounts",
  erp_portal_logins_v1: "erp_portal_logins",
  erp_maintenance_v1: "erp_maintenance_jobs",
  erp_hr_tasks_v1: "erp_hr_tasks",
  erp_hr_task_categories_v1: "erp_hr_task_categories",
  erp_hr_task_notifications_v1: "erp_hr_task_notifications",
  erp_hr_kpi_reviews_v1: "erp_hr_kpi_reviews",
  erp_hr_time_allowance_v1: "erp_hr_time_allowances",
  erp_performance_adjustments_v1: "erp_performance_adjustments",
  erp_payroll_v1: "erp_payroll_lines",
  erp_payroll_runs_v1: "erp_payroll_runs",
  erp_payroll_sync_log_v1: "erp_payroll_sync_events",
  erp_payroll_commission_v2: "erp_payroll_commissions",
  erp_payroll_annual_incentives_v2: "erp_payroll_annual_incentives",
  erp_payroll_annual_pool_v1: "erp_payroll_annual_pools",
  erp_payroll_custom_items_v1: "erp_payroll_custom_items",
  erp_payroll_debts_v1: "erp_payroll_debts",
  erp_payroll_advance_requests_v1: "erp_payroll_advances",
  erp_google_payroll_v1: "erp_google_payroll_runs",
  erp_google_payroll_snapshots_v1: "erp_google_payroll_snapshots",
  erp_google_payroll_audit_v1: "erp_payroll_sync_events",
  erp_notifications_v1: "erp_notifications",
  erp_legal_cases_v2: "erp_legal_cases",
  erp_contracts_v1: "erp_contracts",
  erp_contract_renewal_alerts_sent: "erp_contract_alert_log",
  erp_complaints_v1: "erp_complaints",
  erp_suggestions_v1: "erp_suggestions",
  erp_maintenance_jobs_v2: "erp_maintenance_jobs",
  erp_assets_v1: "erp_assets",
  erp_real_estate_v1: "erp_real_estate",
  erp_container_types_v1: "erp_container_types",
  erp_container_shipments_v1: "erp_container_shipments",
  erp_container_plans_v1: "erp_container_plans",
};

export const TREE_TABLES = new Set(["erp_brands", "erp_categories"]);

export const SINGLETON_KEYS: Record<string, { table: string; payloadColumn: string }> = {
  erp_hr_policy_v1: { table: "erp_hr_policy", payloadColumn: "settings" },
  erp_accounting_governance_v2: { table: "erp_accounting_governance", payloadColumn: "settings" },
  erp_company_profile_v1: { table: "erp_company_profile", payloadColumn: "extra" },
  erp_google_payroll_settings_v1: { table: "erp_google_payroll_settings", payloadColumn: "extra" },
  erp_google_payroll_live_v1: { table: "erp_google_payroll_live", payloadColumn: "extra" },
  erp_payroll_islam_settings_v1: { table: "erp_payroll_islam_settings", payloadColumn: "extra" },
  erp_payroll_sheet_removed_v1: { table: "erp_payroll_sheet_removed", payloadColumn: "extra" },
};

/** Object keyed by period (not a JSON array). */
export const PERIOD_BAG_KEYS = new Set(["erp_payroll_runs_v1", "erp_google_payroll_v1"]);

/** Lines live under the parent period bag — do not upsert independently. */
export const CHILD_OWNED_KV_KEYS = new Set(["erp_payroll_v1"]);

/** One row per workspace, stored under a fixed id with a payload column. */
export const DOCUMENT_SINGLETON_KEYS: Record<string, { table: string; payloadColumn: string; id: string }> = {
  erp_payroll_sheet_layout_v1: { table: "erp_payroll_sheet_layout", payloadColumn: "layout", id: "default" },
  erp_payroll_column_labels_v1: { table: "erp_payroll_column_labels", payloadColumn: "labels", id: "default" },
};

export const PARTY_KIND: Record<string, "customer" | "supplier" | "hybrid"> = {
  erp_customers_v1: "customer",
  erp_suppliers_v1: "supplier",
  erp_customer_suppliers_v1: "hybrid",
};

export const INVOICE_FILTER: Record<string, { channel?: string; docKind?: string }> = {
  erp_sales_invoice_rows_v1: { channel: "sales", docKind: "invoice" },
  erp_pos_invoice_rows_v1: { channel: "pos", docKind: "invoice" },
  erp_quotes_v1: { channel: "sales", docKind: "quote" },
  erp_pending_sales_v1: { channel: "sales", docKind: "pending" },
};

export const SECRET_STRIP_KEYS = new Set(["erp_employees_v1", "erp_hr_staff_accounts_v1", "erp_portal_logins_v1"]);

export function rowToKvDocument(row: Record<string, unknown>): Record<string, unknown> {
  const extra = row.extra && typeof row.extra === "object" && !Array.isArray(row.extra)
    ? { ...(row.extra as Record<string, unknown>) }
    : {};
  const settings = row.settings && typeof row.settings === "object" && !Array.isArray(row.settings)
    ? { ...(row.settings as Record<string, unknown>) }
    : {};
  const doc: Record<string, unknown> = { ...settings, ...extra, id: row.id ?? row.code };
  for (const [key, value] of Object.entries(row)) {
    if (["workspace_id", "created_at", "updated_at", "deleted_at", "extra", "settings"].includes(key)) continue;
    if (value == null) continue;
    const camel = key.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());
    if (doc[camel] == null) doc[camel] = value;
  }
  return doc;
}

export function nestTree(docs: Record<string, unknown>[]): Record<string, unknown>[] {
  const byId = new Map<string, Record<string, unknown>>();
  for (const doc of docs) {
    const id = String(doc.id || "");
    if (!id) continue;
    byId.set(id, { ...doc, children: Array.isArray(doc.children) ? doc.children : [] });
  }
  const roots: Record<string, unknown>[] = [];
  for (const doc of byId.values()) {
    const parent = String(doc.parentId || "");
    if (parent && byId.has(parent)) {
      const parentDoc = byId.get(parent)!;
      const children = Array.isArray(parentDoc.children) ? parentDoc.children : [];
      children.push(doc);
      parentDoc.children = children;
    } else {
      roots.push(doc);
    }
  }
  return roots;
}

export function stripCredentialFields(rec: Record<string, unknown>): Record<string, unknown> {
  const { loginPassword, loginPasswordHash, password, passwordHash, ...rest } = rec;
  void loginPassword;
  void loginPasswordHash;
  void password;
  void passwordHash;
  return rest;
}

export function flattenTree(docs: Record<string, unknown>[], parentId: string | null = null): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  for (const doc of docs) {
    const children = Array.isArray(doc.children) ? (doc.children as Record<string, unknown>[]) : [];
    const { children: _c, ...rest } = doc;
    void _c;
    out.push(parentId ? { ...rest, parentId } : rest);
    if (children.length) out.push(...flattenTree(children, String(doc.id || "")));
  }
  return out;
}

const JSONB_OBJECT_COLS = new Set([
  "cells",
  "extra",
  "metadata",
  "shipping",
  "inner_units",
  "settings",
  "settings_snapshot",
]);
const JSONB_ARRAY_COLS = new Set(["family_members", "custom_fields", "audit"]);

function jsonColumnDefault(col: string): unknown {
  if (JSONB_ARRAY_COLS.has(col)) return [];
  if (JSONB_OBJECT_COLS.has(col)) return {};
  return null;
}

function firstNonEmpty(...vals: unknown[]): string {
  for (const value of vals) {
    if (value == null) continue;
    const text = String(value).trim();
    if (text) return text;
  }
  return "";
}

function applyRequiredFallbacks(
  table: string,
  rec: Record<string, unknown>,
  row: Record<string, unknown>,
  cols: Set<string>,
) {
  const dateText = firstNonEmpty(
    rec.date,
    rec.docDate,
    rec.doc_date,
    rec.entryDate,
    rec.entry_date,
    rec.sessionDate,
    rec.session_date,
    rec.movedOn,
    rec.moved_on,
  ).slice(0, 10);
  if (dateText) {
    for (const col of ["doc_date", "entry_date", "session_date", "moved_on"] as const) {
      if (cols.has(col) && (row[col] == null || row[col] === "")) row[col] = dateText;
    }
  }
  if (cols.has("name_ar") && (row.name_ar == null || row.name_ar === "")) {
    const nameAr = firstNonEmpty(rec.nameAr, rec.name_ar, rec.name, rec.nameEn, rec.name_en);
    if (nameAr) row.name_ar = nameAr;
  }
  if (cols.has("name") && (row.name == null || row.name === "")) {
    const name = firstNonEmpty(rec.name, rec.nameAr, rec.label, rec.title);
    if (name) row.name = name;
  }
  if (cols.has("unit_price") && row.unit_price == null) {
    row.unit_price = moneyValue(rec.unitPrice ?? rec.unit_price ?? rec.price ?? rec.salePrice) ?? 0;
  }
  if (cols.has("qty") && row.qty == null) {
    const qty = moneyValue(rec.qty ?? rec.quantity ?? rec.invoiceQty);
    if (qty != null) row.qty = qty;
  }
  if (cols.has("account_code") && (row.account_code == null || row.account_code === "")) {
    const account = rec.account;
    const code = firstNonEmpty(
      rec.accountCode,
      rec.account_code,
      account && typeof account === "object" ? (account as Record<string, unknown>).code : account,
    );
    if (code) row.account_code = code;
  }
  if (cols.has("account_name") && (row.account_name == null || row.account_name === "")) {
    const account = rec.account;
    const name = firstNonEmpty(
      rec.accountName,
      rec.account_name,
      account && typeof account === "object" ? (account as Record<string, unknown>).name : "",
    );
    if (name) row.account_name = name;
  }
  if (table === "erp_payroll_lines" && (row.employee_id == null || row.employee_id === "")) {
    const employeeId = firstNonEmpty(rec.employeeId, rec.employee_id, rec.id);
    if (employeeId) row.employee_id = employeeId;
  }
  if (cols.has("sku") && (row.sku == null || row.sku === "")) {
    const sku = firstNonEmpty(rec.sku, rec.productCode, rec.product_code);
    if (sku) row.sku = sku;
  }
  if (cols.has("unit_name") && (row.unit_name == null || row.unit_name === "")) {
    const unitName = firstNonEmpty(rec.unitName, rec.unit_name, rec.unit, rec.name);
    if (unitName) row.unit_name = unitName;
  }
  if (table === "erp_product_components" && (row.kind == null || row.kind === "")) {
    row.kind = firstNonEmpty(rec.kind, "combo");
  }
  if (table === "erp_invoices" && (row.channel == null || row.channel === "")) {
    row.channel = firstNonEmpty(rec.channel, String(rec.id || "").startsWith("POS") ? "pos" : "sales");
  }
  if (table === "erp_invoices" && (row.doc_kind == null || row.doc_kind === "")) {
    row.doc_kind = firstNonEmpty(rec.docKind, rec.doc_kind, rec.type, "invoice");
  }
  if (table === "erp_parties" && (row.kind == null || row.kind === "")) {
    row.kind = firstNonEmpty(rec.kind, rec.type, "customer");
  }
  if (table === "erp_stock_holds" && (row.session_id == null || row.session_id === "")) {
    const sessionId = firstNonEmpty(rec.sessionId, rec.session_id, rec.holdId, rec.cartId, rec.id);
    if (sessionId) row.session_id = sessionId;
  }
  if (table === "erp_goods_receipts") {
    if (!row.purchase_invoice_id) {
      row.purchase_invoice_id = firstNonEmpty(rec.purchaseInvoiceRef, rec.purchaseInvoiceId, rec.invoiceVoucherId, rec.invoiceId);
    }
    if (!row.received_on) {
      const received = firstNonEmpty(rec.receivedOn, rec.received_on, rec.date, rec.docDate);
      if (received) row.received_on = String(received).slice(0, 10);
    }
    if (!row.warehouse_name) row.warehouse_name = firstNonEmpty(rec.warehouseName, rec.warehouse);
    if (!row.warehouse_manager) row.warehouse_manager = firstNonEmpty(rec.warehouseManager, rec.managerName, "audit");
  }
  if (table === "erp_goods_receipt_lines") {
    const alloc = Array.isArray(rec.allocations)
      ? (rec.allocations as Array<{ qty?: unknown }>).reduce((sum, a) => sum + (Number(a.qty) || 0), 0)
      : 0;
    const derived = moneyValue(rec.qty ?? rec.invoiceQty ?? alloc);
    if (derived != null && (row.qty == null || Number(row.qty) === 0)) row.qty = derived;
    if (!row.sku) row.sku = firstNonEmpty(rec.sku, rec.productId);
    if (!row.name) row.name = firstNonEmpty(rec.name, rec.sku, rec.productId, "صنف");
  }
  if ((table === "erp_sales_returns" || table === "erp_purchase_returns") && Array.isArray(rec.items) && rec.items[0]) {
    const item = rec.items[0] as Record<string, unknown>;
    if (!row.sku) row.sku = firstNonEmpty(rec.sku, item.sku, item.productId);
    if (row.qty == null) row.qty = moneyValue(rec.qty ?? item.qty) ?? 0;
    if (row.amount == null) {
      row.amount = moneyValue(rec.amount ?? item.lineTotal ?? Number(item.qty || 0) * Number(item.price || item.unitPrice || 0)) ?? 0;
    }
    if (!row.invoice_id) row.invoice_id = firstNonEmpty(rec.invoiceId, rec.invoice_id);
  }
}

function coerceColumn(table: string, col: string, value: unknown): unknown {
  if (value == null) return jsonColumnDefault(col);
  if (JSONB_ARRAY_COLS.has(col) || JSONB_OBJECT_COLS.has(col) || col.endsWith("_ids")) {
    if (typeof value === "string" && !value.trim()) return jsonColumnDefault(col);
    return value;
  }
  if (col.endsWith("_amount") || col === "qty" || col === "qty_in" || col === "qty_out" || col === "debit" || col === "credit" || col === "subtotal" || col === "discount" || col === "tax" || col === "total" || col === "net" || col === "opening_qty" || col === "opening_balance" || col === "balance") {
    return moneyValue(value) ?? 0;
  }
  if (typeof value === "boolean" || typeof value === "number") return value;
  if (Array.isArray(value) || (typeof value === "object" && value)) return value;
  const text = String(value).trim();
  if (!text) return null;
  if (col.endsWith("_date") || col === "contract_end" || col === "join_date" || col === "doc_date" || col === "session_date") {
    return text.slice(0, 10);
  }
  return text;
}

export function documentToSqlRow(
  table: string,
  rec: Record<string, unknown>,
  workspace: string,
  opts?: { kind?: string; channel?: string; docKind?: string },
): Record<string, unknown> {
  const clean =
    table === "erp_employees" || table === "erp_hr_staff_accounts" || table === "erp_portal_logins"
      ? stripCredentialFields(rec)
      : rec;
  const cols = new Set(TABLE_COLUMNS[table]?.columns || []);
  const pk = pkColumn(table);
  const id = String(rec.id || rec.code || "");
  const row: Record<string, unknown> = { workspace_id: workspace };
  if (cols.has(pk)) row[pk] = id || rec[pk];
  if (opts?.kind && cols.has("kind")) row.kind = opts.kind;
  if (opts?.channel && cols.has("channel")) row.channel = opts.channel;
  if (opts?.docKind && cols.has("doc_kind")) row.doc_kind = opts.docKind;

  const extra: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(clean)) {
    if (key === "id" || SKIP_DOC_FIELDS.has(key)) continue;
    if (key === "code" && pk === "code") continue;
    const snake = FIELD_ALIASES[key] || camelToSnake(key);
    if (SYSTEM_COLS.has(snake)) continue;
    if (cols.has(snake)) {
      row[snake] = coerceColumn(table, snake, value);
    } else if (key === "salary" && cols.has("salary_display")) {
      row.salary_display = value == null ? null : String(value);
      if (cols.has("salary_amount")) row.salary_amount = moneyValue(value);
    } else if (key === "type" && cols.has("tx_type")) {
      row.tx_type = value;
    } else if (key === "amount" && cols.has("amount")) {
      row.amount = moneyValue(value) ?? 0;
      if (cols.has("amount_display") && typeof value === "string") row.amount_display = value;
    } else {
      extra[key] = value;
    }
  }
  if (table === "erp_warehouses" && Array.isArray(rec.rooms)) {
    extra.roomFloors = Object.fromEntries(
      (rec.rooms as Record<string, unknown>[])
        .map((room) => [String(room.id || ""), room.floor])
        .filter((entry) => entry[0] && entry[1] != null && entry[1] !== ""),
    );
  }
  if (tableHas(table, "extra")) row.extra = extra;
  if (cols.has("code") && (row.code == null || row.code === "")) {
    const fallback = String(rec.code || rec.id || id || "").trim();
    row.code = fallback || id;
  }
  if (table === "erp_payroll_lines" && (row.run_id == null || row.run_id === "")) {
    const runId = String(rec.runId || rec.periodKey || rec.period_key || "").trim();
    if (runId) row.run_id = runId;
  }
  applyRequiredFallbacks(table, rec, row, cols);
  for (const col of JSONB_OBJECT_COLS) {
    if (cols.has(col) && (row[col] == null || row[col] === "")) row[col] = {};
  }
  for (const col of JSONB_ARRAY_COLS) {
    if (cols.has(col) && row[col] == null) row[col] = [];
  }
  return row;
}

export function childrenOf(rec: Record<string, unknown>, fields: string[]): Record<string, unknown>[] {
  for (const field of fields) {
    const value = rec[field];
    if (Array.isArray(value)) return value as Record<string, unknown>[];
  }
  return [];
}

type WarehouseNodeSql = {
  workspace_id: string;
  id: string;
  warehouse_id: string;
  parent_id: string | null;
  node_type: "room" | "bay" | "column" | "shelf" | "side";
  name: string;
  bay_kind: "bay" | "side" | null;
  sort_order: number;
};

export function flattenWarehouseNodes(
  rec: Record<string, unknown>,
  warehouseId: string,
  workspace: string,
): WarehouseNodeSql[] {
  const rooms = Array.isArray(rec.rooms) ? (rec.rooms as Record<string, unknown>[]) : [];
  const out: WarehouseNodeSql[] = [];
  const push = (
    id: string,
    parentId: string | null,
    nodeType: WarehouseNodeSql["node_type"],
    name: string,
    sortOrder: number,
    bayKind: WarehouseNodeSql["bay_kind"] = null,
  ) => {
    out.push({
      workspace_id: workspace,
      id,
      warehouse_id: warehouseId,
      parent_id: parentId,
      node_type: nodeType,
      name: String(name || "").trim() || id,
      bay_kind: bayKind,
      sort_order: sortOrder,
    });
  };
  rooms.forEach((room, ri) => {
    const roomId = String(room.id || `${warehouseId}-room-${ri + 1}`);
    push(roomId, null, "room", String(room.name || ""), ri);
    const bays = Array.isArray(room.bays) ? (room.bays as Record<string, unknown>[]) : [];
    bays.forEach((bay, bi) => {
      const bayId = String(bay.id || `${roomId}-bay-${bi + 1}`);
      const kind = bay.bayKind === "side" || bay.bay_kind === "side" ? "side" : "bay";
      push(bayId, roomId, kind === "side" ? "side" : "bay", String(bay.name || ""), bi, kind);
      if (kind === "side") return;
      const columns = Array.isArray(bay.columns) ? (bay.columns as Record<string, unknown>[]) : [];
      columns.forEach((col, ci) => {
        const colId = String(col.id || `${bayId}-col-${ci + 1}`);
        push(colId, bayId, "column", String(col.name || ""), ci);
        const slots = Array.isArray(col.slots) ? (col.slots as Record<string, unknown>[]) : [];
        slots.forEach((slot, si) => {
          const slotId = String(slot.id || `${colId}-sh-${si + 1}`);
          push(slotId, colId, "shelf", String(slot.name || ""), si);
        });
      });
    });
  });
  return out;
}

export function nestWarehouseNodes(rows: Record<string, unknown>[]): Record<string, unknown>[] {
  const byId = new Map<string, Record<string, unknown>>();
  for (const row of rows) {
    const id = String(row.id || "");
    if (!id) continue;
    byId.set(id, { ...rowToKvDocument(row), children: [] as Record<string, unknown>[] });
  }
  const roots: Record<string, unknown>[] = [];
  for (const node of byId.values()) {
    const parentId = String(node.parentId || node.parent_id || "");
    const parent = parentId ? byId.get(parentId) : undefined;
    if (parent) (parent.children as Record<string, unknown>[]).push(node);
    else roots.push(node);
  }
  const sortNodes = (list: Record<string, unknown>[]) =>
    list.sort((a, b) => Number(a.sortOrder ?? a.sort_order ?? 0) - Number(b.sortOrder ?? b.sort_order ?? 0));
  const toSlot = (node: Record<string, unknown>) => ({
    id: String(node.id),
    name: String(node.name || ""),
    type: "number" as const,
  });
  const toColumn = (node: Record<string, unknown>) => ({
    id: String(node.id),
    name: String(node.name || ""),
    slots: sortNodes((node.children as Record<string, unknown>[]) || []).map(toSlot),
  });
  const toBay = (node: Record<string, unknown>) => ({
    id: String(node.id),
    name: String(node.name || ""),
    bayKind: (node.nodeType || node.node_type) === "side" || node.bayKind === "side" || node.bay_kind === "side" ? "side" : "bay",
    columns: sortNodes((node.children as Record<string, unknown>[]) || []).map(toColumn),
  });
  return sortNodes(roots)
    .filter((node) => String(node.nodeType || node.node_type) === "room")
    .map((room) => ({
      id: String(room.id),
      name: String(room.name || ""),
      bays: sortNodes((room.children as Record<string, unknown>[]) || []).map(toBay),
    }));
}
