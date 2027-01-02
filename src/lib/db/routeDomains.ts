/** Targeted domain fetch per route — never the full ERP catalog. */
const PREFIX: Array<[string, string[]]> = [
  ["/", ["erp_sales_invoice_rows_v1", "erp_purchase_invoice_rows_v1", "erp_inventory_v1", "erp_customers_v1", "erp_employees_v1", "erp_shipments_v1", "erp_accounts_v3", "erp_journal_entries_v3"]],
  ["/sales/pos", ["erp_product_catalog_v1", "erp_inventory_v1", "erp_customers_v1", "erp_pos_invoice_rows_v1", "erp_sales_invoice_rows_v1", "erp_stock_movements_v1"]],
  ["/pos", ["erp_product_catalog_v1", "erp_inventory_v1", "erp_customers_v1", "erp_pos_invoice_rows_v1"]],
  ["/sales", ["erp_sales_invoice_rows_v1", "erp_customers_v1", "erp_quotes_v1", "erp_pending_sales_v1", "erp_sales_returns_rows_v1"]],
  ["/purchases", ["erp_purchase_invoice_rows_v1", "erp_suppliers_v1", "erp_currency_rates_v1", "erp_shipments_v1"]],
  ["/warehouse", ["erp_inventory_v1", "erp_product_catalog_v1", "erp_warehouses_structure_v1", "erp_activity_branches_v1", "erp_stock_movements_v1"]],
  ["/products", ["erp_product_catalog_v1", "erp_product_units_v1", "erp_product_brands_v2", "erp_categories_tree_v2"]],
  ["/finance", ["erp_journal_entries_v3", "erp_accounts_v3", "erp_treasury_transactions_v1", "erp_expenses_v1"]],
  ["/hr/employees", ["erp_employees_v1", "erp_departments_v1", "erp_activity_branches_v1", "erp_warehouses_structure_v1", "erp_hr_work_locations_v1"]],
  ["/hr/attendance", ["erp_attendance_v2", "erp_attendance_presence_v1", "erp_employees_v1", "erp_hr_work_locations_v1", "erp_hr_shifts_v1"]],
  ["/hr/payroll", ["erp_payroll_v1", "erp_payroll_runs_v1", "erp_employees_v1"]],
  ["/hr", ["erp_employees_v1", "erp_leaves_v1", "erp_hr_tasks_v1"]],
  ["/parties", ["erp_customers_v1", "erp_suppliers_v1", "erp_customer_suppliers_v1"]],
  ["/admin", ["erp_employees_v1", "erp_hr_staff_accounts_v1"]],
  ["/legal", ["erp_legal_cases_v2", "erp_contracts_v1"]],
  ["/support", ["erp_complaints_v1", "erp_suggestions_v1"]],
  ["/maintenance", ["erp_maintenance_v1"]],
  ["/assets", ["erp_assets_v1"]],
  ["/real-estate", ["erp_real_estate_v1"]],
];

export function domainsForPath(pathname: string): string[] {
  const hit = PREFIX.find(([prefix]) => {
    if (prefix === "/") return pathname === "/" || pathname === "";
    return pathname === prefix || pathname.startsWith(`${prefix}/`);
  });
  return hit ? hit[1] : [];
}
