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
