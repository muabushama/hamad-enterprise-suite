# Migration coverage manifest

Live inspect 2027-01-02, workspace `eltemna-group`, **133** `erp_sync_kv` keys, 8,371,697 chars.  
Detail mapping: [MIGRATION_MAPPING.md](./MIGRATION_MAPPING.md).  
Status: `pending` until ETL + domain cutover verify that key.

Legend: **live** = relational table; **archive** = `erp_legacy_archive` (not app queries); **pref** = browser only; **flag** = one-shot; **etl** = apply then retire; **secrets** = `private` schema.

| KV key | n | Target | Kind | Status |
|---|---:|---|---|---|
| erp_product_catalog_v1 | 25 | erp_products + children + erp_media | live | pending |
| erp_product_units_v1 | 23 | erp_units | live | pending |
| erp_product_brands_v2 | 5 | erp_brands | live | pending |
| erp_product_brands_v1 | 0 | skip (v2) | archive | pending |
| erp_categories_tree_v2 | 6 | erp_categories | live | pending |
| erp_categories_tree_v1 | 2 | skip (v2) | archive | pending |
| erp_origin_countries_v2 | 200 | erp_origin_countries | live | pending |
| erp_origin_countries_v1 | 4 | skip (v2) | archive | pending |
| erp_origin_countries_deleted_v1 | 1 | deleted_at | etl | pending |
| erp_origin_countries_v1_migrated | — | — | flag | pending |
| erp_side_kinds_v1 | 0 | erp_side_kinds | live | pending |
| erp_sales_groups_v2 | 13 | erp_sales_groups | live | pending |
| erp_sales_groups_v1 | 0 | skip | archive | pending |
| erp_products_all_view_v1 | — | — | pref | excluded |
| erp_inventory_v1 | 62 | erp_stock_lots | live | pending |
| erp_stock_movements_v1 | 41 | erp_stock_movements | live | pending |
| erp_sales_stock_holds_v1 | 21 | erp_stock_holds | live | pending |
| erp_warehouses_structure_v1 | 9 | erp_warehouses + nodes | live | pending |
| erp_activity_branches_v1 | 4 | erp_activity_branches | live | pending |
| erp_warehouse_layouts_v1 | 4 | erp_warehouse_layouts | live | pending |
| erp_product_locations_v1 | 13 | erp_product_locations | live | pending |
| erp_location_history_v1 | 1 | erp_location_history | live | pending |
| erp_slotting_plans_v1 | 1 | erp_slotting_plans | live | pending |
| erp_slotting_rules_v1 | 0 | erp_slotting_rules | live | pending |
| erp_receipts_v1 | 5 | erp_receipts | live | pending |
| erp_goods_receipts_v1 | 4 | erp_goods_receipts + lines | live | pending |
| erp_dispatch_v1 | 0 | erp_dispatch | live | pending |
| erp_transfers_v1 | 2 | erp_transfers | live | pending |
| erp_stocktake_v1 | 0 | erp_stocktake_sessions | live | pending |
| erp_serials_v1 | 0 | erp_serials | live | pending |
| erp_serials_seed_purged_v1 | — | — | flag | excluded |
| erp_sales_invoice_rows_v1 | 16 | erp_invoices channel=sales | live | pending |
| erp_pos_invoice_rows_v1 | 17 | erp_invoices channel=pos | live | pending |
| erp_sales_invoices_v1 | 49 | erp_legacy_archive | archive | pending |
| erp_pending_sales_v1 | 1 | erp_invoices doc_kind=pending | live | pending |
| erp_quotes_v1 | 5 | erp_invoices doc_kind=quote | live | pending |
| erp_sales_returns_rows_v1 | 5 | erp_sales_returns | live | pending |
| erp_sales_returns_v1 | 6 | erp_legacy_archive | archive | pending |
| erp_purchase_invoice_rows_v1 | 16 | erp_purchase_invoices + lines | live | pending |
| erp_purchase_invoices_v1 | 16 | erp_legacy_archive | archive | pending |
| erp_purchase_returns_rows_v1 | 0 | erp_purchase_returns | live | pending |
| erp_customers_v1 | 4 | erp_parties kind=customer | live | pending |
| erp_suppliers_v1 | 9 | erp_parties kind=supplier | live | pending |
| erp_customer_suppliers_v1 | 1 | erp_parties kind=hybrid | live | pending |
| erp_supplier_groups_v1 | 2 | erp_supplier_groups | live | pending |
| erp_installments_v1 | 1 | erp_installments | live | pending |
| erp_checks_v1 | 0 | erp_checks | live | pending |
| erp_promissory_notes_v1 | 1 | erp_promissory_notes | live | pending |
| erp_payment_plans_v1 | 1 | erp_payment_plans + installments | live | pending |
| erp_shipments_v1 | 1 | erp_shipments | live | pending |
| erp_customs_v1 | 0 | erp_customs | live | pending |
| erp_lcs_v1 | 0 | erp_letters_of_credit | live | pending |
| erp_landed_cost_calcs_v1 | 0 | erp_landed_costs | live | pending |
| erp_currency_rates_v1 | 1 | erp_currency_rates | live | pending |
| erp_pos_discount_requests_v1 | 0 | erp_pos_discount_requests | live | pending |
| erp_pos_walkin_removed_v1 | — | — | flag | etl |
| erp_accounts_v3 | 0 | chart_of_accounts seed v7 | live | pending |
| erp_accounts_schema | — | schema_version column | flag | excluded |
| erp_accounting_schema_version | — | schema_version column | flag | excluded |
| erp_journal_entries_v3 | 37 | erp_journal_entries + lines | live | pending |
| erp_treasury_transactions_v1 | 26 | erp_treasury_transactions | live | pending |
| erp_accounting_governance_v2 | 7 | erp_accounting_governance | live | pending |
| erp_accounting_closings_v1 | 1 | erp_period_closings | live | pending |
| erp_accounting_audit_v1 | 307 | erp_accounting_audit | live | pending |
| erp_ops_audit_v1 | 49 | erp_ops_audit | live | pending |
| erp_expenses_v1 | 0 | erp_expenses | live | pending |
| erp_employees_v1 | 20 | erp_employees + private.erp_auth_secrets | live+secrets | pending |
| erp_attendance_v2 | 223 | erp_attendance | live | pending |
| erp_attendance_presence_v1 | 10 | erp_attendance_presence | live | pending |
| erp_leaves_v1 | 11 | erp_leaves | live | pending |
| erp_hr_leave_types_v1 | 13 | erp_leave_types | live | pending |
| erp_hr_policy_v1 | 5 | erp_hr_policy | live | pending |
| erp_hr_shifts_v1 | 3 | erp_shifts | live | pending |
| erp_departments_v1 | 26 | erp_departments | live | pending |
| erp_hr_work_locations_v1 | 7 | erp_work_locations | live | pending |
| erp_hr_staff_accounts_v1 | 4 | erp_hr_staff_accounts + private secrets | live+secrets | pending |
| erp_hr_tasks_v1 | 24 | erp_hr_tasks + assignees | live | pending |
| erp_hr_task_categories_v1 | 5 | erp_hr_task_categories | live | pending |
| erp_hr_task_notifications_v1 | 115 | erp_hr_task_notifications | live | pending |
| erp_hr_kpi_reviews_v1 | 1 | erp_hr_kpi_reviews | live | pending |
| erp_hr_time_allowance_v1 | 1 | erp_hr_time_allowances | live | pending |
| erp_hr_purged_employee_ids_v1 | 3 | deleted_at on employees | etl | pending |
| erp_hr_reset_v20261001 | — | — | flag | excluded |
| erp_kpi_board_view_v1 | — | — | pref | excluded |
| erp_portal_logins_v1 | 0 | private.erp_auth_secrets | secrets | pending |
| erp_performance_adjustments_v1 | 0 | erp_performance_adjustments | live | pending |
| erp_payroll_v1 | 19 | erp_payroll_lines | live | pending |
| erp_payroll_runs_v1 | 5 | erp_payroll_runs | live | pending |
| erp_payroll_sync_log_v1 | 22901 | erp_payroll_sync_events (full history) | live | pending |
| erp_payroll_sheet_layout_v1 | 32 | erp_payroll_sheet_layout | live | pending |
| erp_payroll_sheet_removed_v1 | 5 | deleted_at payroll lines | etl | pending |
| erp_payroll_column_labels_v1 | 32 | erp_payroll_column_labels | live | pending |
| erp_payroll_live_employees_v1 | 2 | erp_legacy_archive | archive | pending |
| erp_payroll_commission_v2 | 5 | erp_payroll_commissions | live | pending |
| erp_payroll_commission_v1 | 0 | skip | archive | pending |
| erp_payroll_annual_incentives_v2 | 2 | erp_payroll_annual_incentives | live | pending |
| erp_payroll_annual_incentives_v1 | 0 | skip | archive | pending |
| erp_payroll_annual_pool_v1 | 0 | erp_payroll_annual_pools | live | pending |
| erp_payroll_custom_items_v1 | 1 | erp_payroll_custom_items | live | pending |
| erp_payroll_debts_v1 | 7 | erp_payroll_debts | live | pending |
| erp_payroll_advance_requests_v1 | 7 | erp_payroll_advances | live | pending |
| erp_payroll_auto_2026-08 | 0 | skip | flag | excluded |
| erp_payroll_auto_2026-09 | 0 | skip | flag | excluded |
| erp_payroll_auto_2026-10 | 0 | skip | flag | excluded |
| erp_payroll_auto_2026-11 | — | skip | flag | excluded |
| erp_payroll_auto_2026-12 | — | skip | flag | excluded |
| erp_payroll_auto_2027-01 | — | skip | flag | excluded |
| erp_google_payroll_v1 | 4 | erp_legacy_archive (period bags) | archive | pending |
| erp_google_payroll_snapshots_v1 | 12 | erp_google_payroll_snapshots | live | pending |
| erp_google_payroll_live_v1 | 161 | erp_legacy_archive | archive | pending |
| erp_google_payroll_audit_v1 | 12 | erp_payroll_sync_events | live | pending |
| erp_google_payroll_settings_v1 | 9 | erp_google_payroll_settings (no tokens) | live | pending |
| erp_google_payroll_wiped_sheets_v1 | 1 | — | flag | excluded |
| erp_google_payroll_reset_v20261003 | — | — | flag | excluded |
| erp_google_payroll_reset_push_v20261003 | — | — | flag | excluded |
| erp_salary_repair_v1 | — | — | flag | excluded |
| erp_employee_chat_v1 | 2 | employee_chat_* SQL is authority | archive | pending |
| erp_contracts_v1 | 0 | erp_contracts | live | pending |
| erp_contract_renewal_alerts_sent | 58 | erp_contract_alert_log | live | pending |
| erp_complaints_v1 | 0 | erp_complaints | live | pending |
| erp_suggestions_v1 | 0 | erp_suggestions | live | pending |
| erp_container_types_v1 | 6 | erp_container_types | live | pending |
| erp_container_shipments_v1 | 1 | erp_container_shipments + lines | live | pending |
| erp_container_plans_v1 | 0 | erp_container_plans | live | pending |
| erp_notifications_v1 | 758 | erp_notifications | live | pending |
| erp_legal_cases_v2 | 0 | erp_legal_cases | live | pending |
| erp_maintenance_jobs_v2 | 0 | erp_maintenance_jobs | live | pending |
| erp_maintenance_v1 | 0 | erp_maintenance_jobs | live | pending |
| erp_assets_v1 | 0 | erp_assets | live | pending |
| erp_real_estate_v1 | 0 | erp_real_estate | live | pending |
| erp_mindmap_layout_v1 | — | — | pref | excluded |
| erp_login_remember_v1 | 0 | — | pref | excluded |
| erp_sync_tombstones_v1 | 46 | deleted_at | etl | pending |

133 keys. Excluded prefs/flags are listed, not silent. Commercial summaries and bulky Google live grids are **archived**, not discarded.
