-- Permission-aware RLS. Admin full; HR from JWT PermissionMap; employee self-scope.
-- Isolated / gated: do not apply to production.

CREATE OR REPLACE FUNCTION public.erp_ws_ok(p_workspace text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT p_workspace IS NOT DISTINCT FROM (SELECT public.erp_current_workspace())
    AND (SELECT public.erp_current_workspace()) IS NOT NULL;
$$;

REVOKE ALL ON FUNCTION public.erp_ws_ok(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.erp_ws_ok(text) TO authenticated, service_role;

DO $$
DECLARE
  rec record;
  staff_perm text;
BEGIN
  FOR rec IN
    SELECT * FROM (VALUES
      ('erp_activity_branches','manageWarehouses'),
      ('erp_warehouses','manageWarehouses'),
      ('erp_warehouse_nodes','manageWarehouses'),
      ('erp_warehouse_layouts','manageWarehouses'),
      ('erp_product_locations','manageWarehouses'),
      ('erp_slotting_plans','manageWarehouses'),
      ('erp_slotting_rules','manageWarehouses'),
      ('erp_location_history','manageWarehouses'),
      ('erp_stock_lots','manageWarehouses'),
      ('erp_stock_holds','manageSales'),
      ('erp_receipts','manageWarehouses'),
      ('erp_goods_receipts','manageWarehouses'),
      ('erp_goods_receipt_lines','manageWarehouses'),
      ('erp_transfers','manageWarehouses'),
      ('erp_dispatch','manageWarehouses'),
      ('erp_serials','manageWarehouses'),
      ('erp_stocktake_sessions','manageWarehouses'),
      ('erp_categories','manageProducts'),
      ('erp_brands','manageProducts'),
      ('erp_units','manageProducts'),
      ('erp_origin_countries','manageProducts'),
      ('erp_sales_groups','manageProducts'),
      ('erp_side_kinds','manageProducts'),
      ('erp_products','manageProducts'),
      ('erp_product_barcodes','manageProducts'),
      ('erp_product_suppliers','manageProducts'),
      ('erp_product_sale_units','manageProducts'),
      ('erp_product_prices','manageProducts'),
      ('erp_product_components','manageProducts'),
      ('erp_product_colors','manageProducts'),
      ('erp_product_branch_stock','manageProducts'),
      ('erp_media','manageProducts'),
      ('erp_parties','manageParties'),
      ('erp_supplier_groups','manageParties'),
      ('erp_invoices','manageSales'),
      ('erp_invoice_lines','manageSales'),
      ('erp_sales_returns','manageSales'),
      ('erp_pos_discount_requests','manageSales'),
      ('erp_promissory_notes','manageSales'),
      ('erp_installments','manageSales'),
      ('erp_checks','manageSales'),
      ('erp_purchase_invoices','managePurchases'),
      ('erp_purchase_invoice_lines','managePurchases'),
      ('erp_purchase_returns','managePurchases'),
      ('erp_shipments','managePurchases'),
      ('erp_customs','managePurchases'),
      ('erp_lcs','managePurchases'),
      ('erp_landed_costs','managePurchases'),
      ('erp_journal_entries','manageFinance'),
      ('erp_journal_lines','manageFinance'),
      ('erp_treasury_transactions','manageFinance'),
      ('erp_expenses','manageFinance'),
      ('erp_payment_plans','manageFinance'),
      ('erp_payment_plan_installments','manageFinance'),
      ('erp_period_closings','manageFinance'),
      ('erp_accounting_governance','manageFinance'),
      ('erp_currency_rates','managePurchases'),
      ('erp_departments','manageDepartments'),
      ('erp_employees','manageEmployees'),
      ('erp_leave_types','manageLeaves'),
      ('erp_shifts','manageShifts'),
      ('erp_work_locations','manageLocations'),
      ('erp_hr_policy','managePolicy'),
      ('erp_hr_staff_accounts','manageEmployees'),
      ('erp_hr_task_categories','manageTasks'),
      ('erp_hr_kpi_reviews','managePerformance'),
      ('erp_hr_time_allowances','manageAttendance'),
      ('erp_performance_adjustments','managePerformance'),
      ('erp_portal_logins','manageEmployees'),
      ('erp_payroll_runs','managePayroll'),
      ('erp_payroll_lines','managePayroll'),
      ('erp_payroll_debts','managePayroll'),
      ('erp_payroll_advances','managePayroll'),
      ('erp_payroll_custom_items','managePayroll'),
      ('erp_payroll_sheet_layout','managePayroll'),
      ('erp_payroll_column_labels','managePayroll'),
      ('erp_payroll_commissions','managePayroll'),
      ('erp_payroll_annual_incentives','managePayroll'),
      ('erp_payroll_annual_pools','managePayroll'),
      ('erp_google_payroll_settings','managePayroll'),
      ('erp_google_payroll_snapshots','managePayroll'),
      ('erp_payroll_sync_events','managePayroll'),
      ('erp_notifications','manageEmployees'),
      ('erp_company_profile','manageEmployees'),
      ('erp_legal_cases','manageLegal'),
      ('erp_contracts','manageLegal'),
      ('erp_contract_alert_log','manageLegal'),
      ('erp_complaints','manageMaintenance'),
      ('erp_suggestions','manageMaintenance'),
      ('erp_maintenance_jobs','manageMaintenance'),
      ('erp_assets','manageAssets'),
      ('erp_real_estate','manageAssets'),
      ('erp_container_types','manageContainers'),
      ('erp_container_shipments','manageContainers'),
      ('erp_container_shipment_lines','manageContainers'),
      ('erp_container_plans','manageContainers'),
      ('erp_ai_learning','manageAi'),
      ('erp_mindmap_layout','manageAi'),
      ('chart_of_accounts','manageFinance')
    ) AS t(table_name, perm)
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', rec.table_name);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', rec.table_name);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', rec.table_name || '_staff_all', rec.table_name);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', rec.table_name || '_perm', rec.table_name);
    staff_perm := rec.perm;
    EXECUTE format(
      $p$
      CREATE POLICY %I ON public.%I
        FOR ALL TO authenticated
        USING (
          public.erp_ws_ok(workspace_id)
          AND public.erp_can(%L)
        )
        WITH CHECK (
          public.erp_ws_ok(workspace_id)
          AND public.erp_can(%L)
        )
      $p$,
      rec.table_name || '_perm', rec.table_name, staff_perm, staff_perm
    );
  END LOOP;
END $$;

DROP POLICY IF EXISTS chart_of_accounts_staff ON public.chart_of_accounts;

-- Attendance / presence / leaves / tasks: staff permission OR employee self
ALTER TABLE public.erp_attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_attendance FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS erp_attendance_staff_all ON public.erp_attendance;
DROP POLICY IF EXISTS erp_attendance_perm ON public.erp_attendance;
DROP POLICY IF EXISTS erp_attendance_staff ON public.erp_attendance;
DROP POLICY IF EXISTS erp_attendance_self ON public.erp_attendance;
CREATE POLICY erp_attendance_staff ON public.erp_attendance
  FOR ALL TO authenticated
  USING (public.erp_ws_ok(workspace_id) AND public.erp_can('manageAttendance'))
  WITH CHECK (public.erp_ws_ok(workspace_id) AND public.erp_can('manageAttendance'));
CREATE POLICY erp_attendance_self ON public.erp_attendance
  FOR ALL TO authenticated
  USING (
    public.erp_ws_ok(workspace_id)
    AND public.erp_is_employee()
    AND employee_id = public.erp_current_employee_id()
  )
  WITH CHECK (
    public.erp_ws_ok(workspace_id)
    AND public.erp_is_employee()
    AND employee_id = public.erp_current_employee_id()
  );

ALTER TABLE public.erp_attendance_presence ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_attendance_presence FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS erp_attendance_presence_staff_all ON public.erp_attendance_presence;
CREATE POLICY erp_attendance_presence_staff ON public.erp_attendance_presence
  FOR ALL TO authenticated
  USING (public.erp_ws_ok(workspace_id) AND public.erp_can('manageAttendance'))
  WITH CHECK (public.erp_ws_ok(workspace_id) AND public.erp_can('manageAttendance'));
CREATE POLICY erp_attendance_presence_self ON public.erp_attendance_presence
  FOR ALL TO authenticated
  USING (
    public.erp_ws_ok(workspace_id)
    AND public.erp_is_employee()
    AND employee_id = public.erp_current_employee_id()
  )
  WITH CHECK (
    public.erp_ws_ok(workspace_id)
    AND public.erp_is_employee()
    AND employee_id = public.erp_current_employee_id()
  );

ALTER TABLE public.erp_leaves ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_leaves FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS erp_leaves_staff_all ON public.erp_leaves;
DROP POLICY IF EXISTS erp_leaves_employee_select ON public.erp_leaves;
CREATE POLICY erp_leaves_staff ON public.erp_leaves
  FOR ALL TO authenticated
  USING (public.erp_ws_ok(workspace_id) AND public.erp_can('manageLeaves'))
  WITH CHECK (public.erp_ws_ok(workspace_id) AND public.erp_can('manageLeaves'));
CREATE POLICY erp_leaves_self ON public.erp_leaves
  FOR SELECT TO authenticated
  USING (
    public.erp_ws_ok(workspace_id)
    AND public.erp_is_employee()
    AND employee_id = public.erp_current_employee_id()
  );

ALTER TABLE public.erp_hr_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_hr_tasks FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS erp_hr_tasks_staff_all ON public.erp_hr_tasks;
DROP POLICY IF EXISTS erp_hr_tasks_employee_select ON public.erp_hr_tasks;
CREATE POLICY erp_hr_tasks_staff ON public.erp_hr_tasks
  FOR ALL TO authenticated
  USING (public.erp_ws_ok(workspace_id) AND public.erp_can('manageTasks'))
  WITH CHECK (public.erp_ws_ok(workspace_id) AND public.erp_can('manageTasks'));
CREATE POLICY erp_hr_tasks_self ON public.erp_hr_tasks
  FOR SELECT TO authenticated
  USING (
    public.erp_ws_ok(workspace_id)
    AND public.erp_is_employee()
    AND (
      assignee_id = public.erp_current_employee_id()
      OR assignee_ids ? public.erp_current_employee_id()
      OR members @> jsonb_build_array(jsonb_build_object('employeeId', public.erp_current_employee_id()))
    )
  );

ALTER TABLE public.erp_hr_task_assignees ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_hr_task_assignees FORCE ROW LEVEL SECURITY;
CREATE POLICY erp_hr_task_assignees_staff ON public.erp_hr_task_assignees
  FOR ALL TO authenticated
  USING (public.erp_ws_ok(workspace_id) AND public.erp_can('manageTasks'))
  WITH CHECK (public.erp_ws_ok(workspace_id) AND public.erp_can('manageTasks'));
CREATE POLICY erp_hr_task_assignees_self ON public.erp_hr_task_assignees
  FOR SELECT TO authenticated
  USING (public.erp_ws_ok(workspace_id) AND public.erp_is_employee() AND employee_id = public.erp_current_employee_id());

ALTER TABLE public.erp_hr_task_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_hr_task_notifications FORCE ROW LEVEL SECURITY;
CREATE POLICY erp_hr_task_notifications_staff ON public.erp_hr_task_notifications
  FOR ALL TO authenticated
  USING (public.erp_ws_ok(workspace_id) AND public.erp_can('manageTasks'))
  WITH CHECK (public.erp_ws_ok(workspace_id) AND public.erp_can('manageTasks'));
CREATE POLICY erp_hr_task_notifications_self ON public.erp_hr_task_notifications
  FOR SELECT TO authenticated
  USING (public.erp_ws_ok(workspace_id) AND public.erp_is_employee() AND employee_id = public.erp_current_employee_id());

-- Employee may read own employee directory row (no secrets columns)
CREATE POLICY erp_employees_self_select ON public.erp_employees
  FOR SELECT TO authenticated
  USING (public.erp_ws_ok(workspace_id) AND public.erp_is_employee() AND id = public.erp_current_employee_id());

-- Audit: insert-only for non-admin
ALTER TABLE public.erp_accounting_audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_accounting_audit FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS erp_accounting_audit_staff_all ON public.erp_accounting_audit;
CREATE POLICY erp_accounting_audit_select ON public.erp_accounting_audit
  FOR SELECT TO authenticated
  USING (public.erp_ws_ok(workspace_id) AND public.erp_can('manageFinance'));
CREATE POLICY erp_accounting_audit_insert ON public.erp_accounting_audit
  FOR INSERT TO authenticated
  WITH CHECK (public.erp_ws_ok(workspace_id) AND public.erp_can('manageFinance'));
CREATE POLICY erp_accounting_audit_admin_write ON public.erp_accounting_audit
  FOR UPDATE TO authenticated
  USING (public.erp_ws_ok(workspace_id) AND public.erp_is_admin())
  WITH CHECK (public.erp_ws_ok(workspace_id) AND public.erp_is_admin());

ALTER TABLE public.erp_ops_audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_ops_audit FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS erp_ops_audit_staff_all ON public.erp_ops_audit;
CREATE POLICY erp_ops_audit_select ON public.erp_ops_audit
  FOR SELECT TO authenticated
  USING (public.erp_ws_ok(workspace_id) AND public.erp_is_staff());
CREATE POLICY erp_ops_audit_insert ON public.erp_ops_audit
  FOR INSERT TO authenticated
  WITH CHECK (public.erp_ws_ok(workspace_id) AND public.erp_is_staff());

-- Chat: staff with messages permission, employee participant + sender identity
DROP POLICY IF EXISTS employee_chat_conv_staff ON public.employee_chat_conversations;
DROP POLICY IF EXISTS employee_chat_conv_participant ON public.employee_chat_conversations;
DROP POLICY IF EXISTS employee_chat_msg_staff ON public.employee_chat_messages;
DROP POLICY IF EXISTS employee_chat_msg_participant ON public.employee_chat_messages;

CREATE POLICY employee_chat_conv_staff ON public.employee_chat_conversations
  FOR ALL TO authenticated
  USING (public.erp_ws_ok(workspace_id) AND public.erp_can('manageMessages'))
  WITH CHECK (public.erp_ws_ok(workspace_id) AND public.erp_can('manageMessages'));
CREATE POLICY employee_chat_conv_participant ON public.employee_chat_conversations
  FOR ALL TO authenticated
  USING (
    public.erp_ws_ok(workspace_id)
    AND public.erp_is_employee()
    AND (
      participant_a = public.erp_current_employee_id()
      OR participant_b = public.erp_current_employee_id()
    )
  )
  WITH CHECK (
    public.erp_ws_ok(workspace_id)
    AND public.erp_is_employee()
    AND (
      participant_a = public.erp_current_employee_id()
      OR participant_b = public.erp_current_employee_id()
    )
  );
CREATE POLICY employee_chat_msg_staff ON public.employee_chat_messages
  FOR ALL TO authenticated
  USING (public.erp_ws_ok(workspace_id) AND public.erp_can('manageMessages'))
  WITH CHECK (public.erp_ws_ok(workspace_id) AND public.erp_can('manageMessages'));
CREATE POLICY employee_chat_msg_participant ON public.employee_chat_messages
  FOR SELECT TO authenticated
  USING (
    public.erp_ws_ok(workspace_id)
    AND public.erp_is_employee()
    AND EXISTS (
      SELECT 1 FROM public.employee_chat_conversations c
      WHERE c.id = employee_chat_messages.conversation_id
        AND c.workspace_id = employee_chat_messages.workspace_id
        AND (
          c.participant_a = public.erp_current_employee_id()
          OR c.participant_b = public.erp_current_employee_id()
        )
    )
  );
CREATE POLICY employee_chat_msg_participant_ins ON public.employee_chat_messages
  FOR INSERT TO authenticated
  WITH CHECK (
    public.erp_ws_ok(workspace_id)
    AND public.erp_is_employee()
    AND sender_id = public.erp_current_employee_id()
    AND EXISTS (
      SELECT 1 FROM public.employee_chat_conversations c
      WHERE c.id = conversation_id
        AND c.workspace_id = employee_chat_messages.workspace_id
        AND (
          c.participant_a = public.erp_current_employee_id()
          OR c.participant_b = public.erp_current_employee_id()
        )
    )
  );

-- Operational stock tables
ALTER TABLE public.erp_stock_balances ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_stock_balances FORCE ROW LEVEL SECURITY;
ALTER TABLE public.erp_stock_applied_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_stock_applied_movements FORCE ROW LEVEL SECURITY;
ALTER TABLE public.erp_checkout_commits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_checkout_commits FORCE ROW LEVEL SECURITY;
ALTER TABLE public.erp_stock_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_stock_movements FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS erp_stock_balances_read ON public.erp_stock_balances;
CREATE POLICY erp_stock_balances_read ON public.erp_stock_balances
  FOR SELECT TO authenticated
  USING (public.erp_ws_ok(workspace_id) AND (public.erp_can('manageWarehouses') OR public.erp_can('manageSales')));

DROP POLICY IF EXISTS erp_checkout_commits_read ON public.erp_checkout_commits;
CREATE POLICY erp_checkout_commits_read ON public.erp_checkout_commits
  FOR SELECT TO authenticated
  USING (public.erp_ws_ok(workspace_id) AND public.erp_can('manageSales'));

DROP POLICY IF EXISTS erp_stock_movements_staff_all ON public.erp_stock_movements;
CREATE POLICY erp_stock_movements_read ON public.erp_stock_movements
  FOR SELECT TO authenticated
  USING (public.erp_ws_ok(workspace_id) AND (public.erp_can('manageWarehouses') OR public.erp_can('manageSales')));

ALTER TABLE public.erp_legacy_archive ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_legacy_archive FORCE ROW LEVEL SECURITY;
CREATE POLICY erp_legacy_archive_admin ON public.erp_legacy_archive
  FOR SELECT TO authenticated
  USING (public.erp_ws_ok(workspace_id) AND public.erp_is_admin());

ALTER TABLE public.erp_migration_exceptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_migration_exceptions FORCE ROW LEVEL SECURITY;
CREATE POLICY erp_migration_exceptions_admin ON public.erp_migration_exceptions
  FOR SELECT TO authenticated
  USING (public.erp_ws_ok(workspace_id) AND public.erp_is_admin());

-- Device / OAuth stay no-client
ALTER TABLE public.erp_employee_devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_employee_devices FORCE ROW LEVEL SECURITY;
ALTER TABLE public.erp_device_challenges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_device_challenges FORCE ROW LEVEL SECURITY;
ALTER TABLE public.erp_access_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_access_sessions FORCE ROW LEVEL SECURITY;
ALTER TABLE public.google_oauth_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.google_oauth_tokens FORCE ROW LEVEL SECURITY;

DO $$
DECLARE
  t text;
  writable text[] := ARRAY[
    'erp_activity_branches','erp_warehouses','erp_warehouse_nodes',
    'erp_categories','erp_brands','erp_units','erp_origin_countries',
    'erp_sales_groups','erp_side_kinds','erp_products','erp_product_barcodes',
    'erp_product_suppliers','erp_product_sale_units','erp_product_prices',
    'erp_product_components','erp_product_colors','erp_product_branch_stock','erp_media',
    'erp_parties','erp_supplier_groups',
    'erp_stock_lots','erp_stock_holds',
    'erp_goods_receipts','erp_goods_receipt_lines','erp_receipts','erp_transfers',
    'erp_dispatch','erp_serials','erp_product_locations','erp_warehouse_layouts',
    'erp_slotting_plans','erp_slotting_rules','erp_location_history','erp_stocktake_sessions',
    'erp_invoices','erp_invoice_lines','erp_sales_returns',
    'erp_purchase_invoices','erp_purchase_invoice_lines','erp_purchase_returns',
    'erp_pos_discount_requests','erp_shipments','erp_customs','erp_lcs','erp_landed_costs',
    'erp_promissory_notes','erp_installments','erp_checks',
    'erp_journal_entries','erp_journal_lines','erp_expenses',
    'erp_payment_plans','erp_payment_plan_installments',
    'erp_accounting_audit','erp_ops_audit','erp_period_closings',
    'erp_accounting_governance','erp_currency_rates',
    'erp_departments','erp_employees','erp_attendance','erp_attendance_presence',
    'erp_leave_types','erp_leaves','erp_shifts','erp_work_locations','erp_hr_policy',
    'erp_hr_staff_accounts','erp_hr_tasks','erp_hr_task_categories','erp_hr_kpi_reviews',
    'erp_hr_task_assignees','erp_hr_task_notifications','erp_hr_time_allowances',
    'erp_performance_adjustments','erp_portal_logins',
    'erp_payroll_runs','erp_payroll_lines','erp_payroll_debts','erp_payroll_advances',
    'erp_payroll_custom_items','erp_google_payroll_settings','erp_google_payroll_snapshots',
    'erp_payroll_sync_events','erp_payroll_sheet_layout','erp_payroll_column_labels',
    'erp_payroll_commissions','erp_payroll_annual_incentives','erp_payroll_annual_pools',
    'erp_notifications','erp_company_profile',
    'erp_legal_cases','erp_contracts','erp_contract_alert_log','erp_complaints','erp_suggestions',
    'erp_maintenance_jobs','erp_assets','erp_real_estate',
    'erp_container_types','erp_container_shipments','erp_container_shipment_lines','erp_container_plans',
    'erp_ai_learning','erp_mindmap_layout',
    'chart_of_accounts',
    'employee_chat_conversations','employee_chat_messages'
  ];
  rpc_write text[] := ARRAY[
    'erp_stock_balances','erp_stock_applied_movements','erp_stock_movements','erp_checkout_commits',
    'erp_treasury_transactions'
  ];
BEGIN
  FOREACH t IN ARRAY writable LOOP
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE ON TABLE public.%I TO authenticated', t);
  END LOOP;
  FOREACH t IN ARRAY rpc_write LOOP
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated', t);
    EXECUTE format('GRANT SELECT ON TABLE public.%I TO authenticated', t);
  END LOOP;
  REVOKE ALL ON TABLE public.erp_stock_applied_movements FROM PUBLIC, anon, authenticated;
  REVOKE ALL ON TABLE public.erp_legacy_archive FROM PUBLIC, anon, authenticated;
  GRANT SELECT ON TABLE public.erp_legacy_archive TO authenticated;
  REVOKE ALL ON TABLE public.erp_migration_exceptions FROM PUBLIC, anon, authenticated;
  GRANT SELECT ON TABLE public.erp_migration_exceptions TO authenticated;
END $$;

REVOKE ALL ON TABLE public.erp_employee_devices FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.erp_device_challenges FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.erp_access_sessions FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.google_oauth_tokens FROM PUBLIC, anon, authenticated;

-- Draft-only client writes for confirmed/posted documents
CREATE OR REPLACE FUNCTION public.erp_guard_invoice_client_write()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  IF current_setting('role', true) IN ('postgres', 'service_role', 'supabase_admin')
     OR current_setting('erp.rpc_write', true) = 'on' THEN
    RETURN NEW;
  END IF;
  IF NEW.confirmed THEN
    RAISE EXCEPTION 'confirmed invoices are RPC-only' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS erp_invoices_draft_only ON public.erp_invoices;
CREATE TRIGGER erp_invoices_draft_only
  BEFORE INSERT OR UPDATE ON public.erp_invoices
  FOR EACH ROW EXECUTE FUNCTION public.erp_guard_invoice_client_write();

CREATE OR REPLACE FUNCTION public.erp_guard_journal_client_write()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  IF current_setting('role', true) IN ('postgres', 'service_role', 'supabase_admin')
     OR current_setting('erp.rpc_write', true) = 'on' THEN
    RETURN NEW;
  END IF;
  IF NEW.status = 'posted' THEN
    RAISE EXCEPTION 'posted journals are RPC-only' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS erp_journal_draft_only ON public.erp_journal_entries;
CREATE TRIGGER erp_journal_draft_only
  BEFORE INSERT OR UPDATE ON public.erp_journal_entries
  FOR EACH ROW EXECUTE FUNCTION public.erp_guard_journal_client_write();

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    CREATE PUBLICATION supabase_realtime;
  END IF;
END $$;

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'erp_invoices','erp_invoice_lines','erp_stock_movements','erp_stock_balances',
    'erp_journal_entries','erp_attendance','erp_notifications','erp_products',
    'erp_parties','erp_purchase_invoices'
  ] LOOP
    BEGIN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', t);
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
  END LOOP;
END $$;
