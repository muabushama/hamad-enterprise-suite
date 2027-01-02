-- Expand extra-jsonb placeholder modules to real columns matching TS types.
-- Adds migration/archive tables. Isolated / gated: do not apply to production.

DO $$
DECLARE
  c record;
BEGIN
  FOR c IN
    SELECT con.conname
    FROM pg_constraint con
    JOIN pg_class rel ON rel.oid = con.conrelid
    JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
    WHERE nsp.nspname = 'public'
      AND rel.relname = 'erp_stock_balances'
      AND con.contype = 'c'
  LOOP
    EXECUTE format('ALTER TABLE public.erp_stock_balances DROP CONSTRAINT IF EXISTS %I', c.conname);
  END LOOP;
END $$;

ALTER TABLE public.erp_stock_balances
  ALTER COLUMN qty TYPE numeric(18,4),
  ALTER COLUMN side_a TYPE numeric(18,4),
  ALTER COLUMN side_b TYPE numeric(18,4);

ALTER TABLE public.erp_employees
  ADD COLUMN IF NOT EXISTS department text,
  ADD COLUMN IF NOT EXISTS phone text,
  ADD COLUMN IF NOT EXISTS phone2 text,
  ADD COLUMN IF NOT EXISTS phone3 text,
  ADD COLUMN IF NOT EXISTS salary_display text,
  ADD COLUMN IF NOT EXISTS annual_leave_days numeric(18,4),
  ADD COLUMN IF NOT EXISTS overtime_month_days numeric(18,4),
  ADD COLUMN IF NOT EXISTS overtime_shift_hours numeric(18,4),
  ADD COLUMN IF NOT EXISTS overtime_after_hour numeric(18,4),
  ADD COLUMN IF NOT EXISTS marital_status text,
  ADD COLUMN IF NOT EXISTS has_dependents boolean,
  ADD COLUMN IF NOT EXISTS family_members jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS shift_id text,
  ADD COLUMN IF NOT EXISTS work_location_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS default_attendance_location_id text,
  ADD COLUMN IF NOT EXISTS assigned_warehouse_id text,
  ADD COLUMN IF NOT EXISTS floating_attendance boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS title text,
  ADD COLUMN IF NOT EXISTS email1 text,
  ADD COLUMN IF NOT EXISTS email2 text,
  ADD COLUMN IF NOT EXISTS facebook text,
  ADD COLUMN IF NOT EXISTS whatsapp text,
  ADD COLUMN IF NOT EXISTS wechat text,
  ADD COLUMN IF NOT EXISTS viber text,
  ADD COLUMN IF NOT EXISTS imo text,
  ADD COLUMN IF NOT EXISTS telegram text,
  ADD COLUMN IF NOT EXISTS twitter text,
  ADD COLUMN IF NOT EXISTS instagram text,
  ADD COLUMN IF NOT EXISTS youtube text,
  ADD COLUMN IF NOT EXISTS bank_account_holder text,
  ADD COLUMN IF NOT EXISTS iban text,
  ADD COLUMN IF NOT EXISTS bank_account_number text,
  ADD COLUMN IF NOT EXISTS bank_name text,
  ADD COLUMN IF NOT EXISTS bank_swift text,
  ADD COLUMN IF NOT EXISTS bank_branch text,
  ADD COLUMN IF NOT EXISTS birth_date date,
  ADD COLUMN IF NOT EXISTS gender text,
  ADD COLUMN IF NOT EXISTS governorate text,
  ADD COLUMN IF NOT EXISTS district text,
  ADD COLUMN IF NOT EXISTS address text,
  ADD COLUMN IF NOT EXISTS insurance_date date,
  ADD COLUMN IF NOT EXISTS insurance_number text,
  ADD COLUMN IF NOT EXISTS driving_license text,
  ADD COLUMN IF NOT EXISTS military_status text,
  ADD COLUMN IF NOT EXISTS insurance_status text,
  ADD COLUMN IF NOT EXISTS tax_status text,
  ADD COLUMN IF NOT EXISTS blood_type text,
  ADD COLUMN IF NOT EXISTS education text,
  ADD COLUMN IF NOT EXISTS guardian_name text,
  ADD COLUMN IF NOT EXISTS guardian_phone text,
  ADD COLUMN IF NOT EXISTS national_id text,
  ADD COLUMN IF NOT EXISTS spouse_name text,
  ADD COLUMN IF NOT EXISTS children_count text,
  ADD COLUMN IF NOT EXISTS emergency_name text,
  ADD COLUMN IF NOT EXISTS emergency_phone text,
  ADD COLUMN IF NOT EXISTS notes text,
  ADD COLUMN IF NOT EXISTS custom_fields jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS updated_at_ms bigint;

ALTER TABLE public.erp_hr_staff_accounts
  ADD COLUMN IF NOT EXISTS access_scope jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.erp_hr_tasks
  ADD COLUMN IF NOT EXISTS code text,
  ADD COLUMN IF NOT EXISTS details text,
  ADD COLUMN IF NOT EXISTS assignee_name text,
  ADD COLUMN IF NOT EXISTS assignee_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS assigned_by text,
  ADD COLUMN IF NOT EXISTS due_date date,
  ADD COLUMN IF NOT EXISTS priority text,
  ADD COLUMN IF NOT EXISTS location_id text,
  ADD COLUMN IF NOT EXISTS warehouse_id text,
  ADD COLUMN IF NOT EXISTS branch_id text,
  ADD COLUMN IF NOT EXISTS category_id text,
  ADD COLUMN IF NOT EXISTS task_type text,
  ADD COLUMN IF NOT EXISTS task_category text,
  ADD COLUMN IF NOT EXISTS members jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS checklist jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS approval jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS arrivals jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS invoice_id text,
  ADD COLUMN IF NOT EXISTS invoice_prep_snapshot jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS transfer_lines jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS activity_notes jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS received_at timestamptz,
  ADD COLUMN IF NOT EXISTS started_at timestamptz,
  ADD COLUMN IF NOT EXISTS completed_at timestamptz;

CREATE TABLE IF NOT EXISTS public.erp_hr_task_assignees (
  workspace_id text NOT NULL,
  task_id text NOT NULL,
  employee_id text NOT NULL,
  role text,
  PRIMARY KEY (workspace_id, task_id, employee_id),
  FOREIGN KEY (workspace_id, task_id)
    REFERENCES public.erp_hr_tasks (workspace_id, id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS public.erp_hr_task_notifications (
  workspace_id text NOT NULL,
  id text NOT NULL,
  task_id text,
  employee_id text,
  kind text,
  body text,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, id)
);

CREATE TABLE IF NOT EXISTS public.erp_hr_time_allowances (
  workspace_id text NOT NULL,
  id text NOT NULL,
  employee_id text,
  minutes numeric(18,4),
  reason text,
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id)
);

CREATE TABLE IF NOT EXISTS public.erp_performance_adjustments (
  workspace_id text NOT NULL,
  id text NOT NULL,
  employee_id text,
  amount numeric(18,4),
  reason text,
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id)
);

ALTER TABLE public.erp_leaves
  ADD COLUMN IF NOT EXISTS reason text,
  ADD COLUMN IF NOT EXISTS pay_type text,
  ADD COLUMN IF NOT EXISTS hours numeric(18,4),
  ADD COLUMN IF NOT EXISTS from_time text,
  ADD COLUMN IF NOT EXISTS to_time text,
  ADD COLUMN IF NOT EXISTS category text,
  ADD COLUMN IF NOT EXISTS shift_id text,
  ADD COLUMN IF NOT EXISTS work_location_ids jsonb NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.erp_dispatch
  ADD COLUMN IF NOT EXISTS doc_date date,
  ADD COLUMN IF NOT EXISTS invoice_id text,
  ADD COLUMN IF NOT EXISTS items_count integer,
  ADD COLUMN IF NOT EXISTS warehouse_name text,
  ADD COLUMN IF NOT EXISTS room_name text,
  ADD COLUMN IF NOT EXISTS bay_name text,
  ADD COLUMN IF NOT EXISTS column_name text,
  ADD COLUMN IF NOT EXISTS shelf_name text,
  ADD COLUMN IF NOT EXISTS prepared_by text,
  ADD COLUMN IF NOT EXISTS approval_date date,
  ADD COLUMN IF NOT EXISTS status text;

ALTER TABLE public.erp_serials
  ADD COLUMN IF NOT EXISTS sku text,
  ADD COLUMN IF NOT EXISTS chassis_no text,
  ADD COLUMN IF NOT EXISTS motor_no text,
  ADD COLUMN IF NOT EXISTS status text;

ALTER TABLE public.erp_shipments
  ADD COLUMN IF NOT EXISTS name text,
  ADD COLUMN IF NOT EXISTS status text,
  ADD COLUMN IF NOT EXISTS carrier text,
  ADD COLUMN IF NOT EXISTS tracking text,
  ADD COLUMN IF NOT EXISTS eta date,
  ADD COLUMN IF NOT EXISTS notes text;

ALTER TABLE public.erp_customs
  ADD COLUMN IF NOT EXISTS shipment_id text,
  ADD COLUMN IF NOT EXISTS declaration_no text,
  ADD COLUMN IF NOT EXISTS status text,
  ADD COLUMN IF NOT EXISTS amount numeric(18,4),
  ADD COLUMN IF NOT EXISTS notes text;

ALTER TABLE public.erp_lcs
  ADD COLUMN IF NOT EXISTS number text,
  ADD COLUMN IF NOT EXISTS bank text,
  ADD COLUMN IF NOT EXISTS amount numeric(18,4),
  ADD COLUMN IF NOT EXISTS currency text,
  ADD COLUMN IF NOT EXISTS status text,
  ADD COLUMN IF NOT EXISTS opened_on date,
  ADD COLUMN IF NOT EXISTS expiry date;

ALTER TABLE public.erp_landed_costs
  ADD COLUMN IF NOT EXISTS name text,
  ADD COLUMN IF NOT EXISTS purchase_invoice_id text,
  ADD COLUMN IF NOT EXISTS freight numeric(18,4) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS customs numeric(18,4) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS other numeric(18,4) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS total numeric(18,4) NOT NULL DEFAULT 0;

ALTER TABLE public.erp_goods_receipt_lines
  ADD COLUMN IF NOT EXISTS product_id text,
  ADD COLUMN IF NOT EXISTS name text,
  ADD COLUMN IF NOT EXISTS unit_cost numeric(18,4),
  ADD COLUMN IF NOT EXISTS cost_price numeric(18,4);

ALTER TABLE public.erp_purchase_returns
  ADD COLUMN IF NOT EXISTS invoice_id text,
  ADD COLUMN IF NOT EXISTS supplier_id text,
  ADD COLUMN IF NOT EXISTS sku text,
  ADD COLUMN IF NOT EXISTS qty numeric(18,4) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS amount numeric(18,4) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS status text,
  ADD COLUMN IF NOT EXISTS doc_date date;

ALTER TABLE public.erp_installments
  ADD COLUMN IF NOT EXISTS party_id text,
  ADD COLUMN IF NOT EXISTS invoice_id text,
  ADD COLUMN IF NOT EXISTS amount numeric(18,4),
  ADD COLUMN IF NOT EXISTS due_date date,
  ADD COLUMN IF NOT EXISTS status text,
  ADD COLUMN IF NOT EXISTS paid_amount numeric(18,4) NOT NULL DEFAULT 0;

ALTER TABLE public.erp_expenses
  ADD COLUMN IF NOT EXISTS category text,
  ADD COLUMN IF NOT EXISTS description text,
  ADD COLUMN IF NOT EXISTS amount numeric(18,4) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS amount_display text,
  ADD COLUMN IF NOT EXISTS doc_date date,
  ADD COLUMN IF NOT EXISTS pay_via text,
  ADD COLUMN IF NOT EXISTS created_by text;

ALTER TABLE public.erp_treasury_transactions
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'posted',
  ADD COLUMN IF NOT EXISTS finalized boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS amount_display text,
  ADD COLUMN IF NOT EXISTS party_id text,
  ADD COLUMN IF NOT EXISTS reference text;

ALTER TABLE public.erp_payroll_runs
  ADD COLUMN IF NOT EXISTS status text,
  ADD COLUMN IF NOT EXISTS settings_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS audit jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS journal_ref text,
  ADD COLUMN IF NOT EXISTS paid_at timestamptz;

ALTER TABLE public.erp_payroll_lines
  ADD COLUMN IF NOT EXISTS employee_name text,
  ADD COLUMN IF NOT EXISTS job_title text,
  ADD COLUMN IF NOT EXISTS base_salary numeric(18,4),
  ADD COLUMN IF NOT EXISTS incentives numeric(18,4),
  ADD COLUMN IF NOT EXISTS deductions numeric(18,4),
  ADD COLUMN IF NOT EXISTS tax numeric(18,4),
  ADD COLUMN IF NOT EXISTS insurance numeric(18,4),
  ADD COLUMN IF NOT EXISTS net numeric(18,4),
  ADD COLUMN IF NOT EXISTS cells jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.erp_payroll_debts
  ADD COLUMN IF NOT EXISTS employee_id text,
  ADD COLUMN IF NOT EXISTS amount numeric(18,4),
  ADD COLUMN IF NOT EXISTS remaining numeric(18,4),
  ADD COLUMN IF NOT EXISTS reason text,
  ADD COLUMN IF NOT EXISTS status text,
  ADD COLUMN IF NOT EXISTS doc_date date;

ALTER TABLE public.erp_payroll_advances
  ADD COLUMN IF NOT EXISTS employee_id text,
  ADD COLUMN IF NOT EXISTS amount numeric(18,4),
  ADD COLUMN IF NOT EXISTS status text,
  ADD COLUMN IF NOT EXISTS requested_at timestamptz,
  ADD COLUMN IF NOT EXISTS notes text;

ALTER TABLE public.erp_payroll_custom_items
  ADD COLUMN IF NOT EXISTS label text,
  ADD COLUMN IF NOT EXISTS kind text,
  ADD COLUMN IF NOT EXISTS amount numeric(18,4),
  ADD COLUMN IF NOT EXISTS employee_id text,
  ADD COLUMN IF NOT EXISTS period_key text;

CREATE TABLE IF NOT EXISTS public.erp_payroll_sheet_layout (
  workspace_id text NOT NULL,
  id text NOT NULL,
  layout jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, id)
);

CREATE TABLE IF NOT EXISTS public.erp_payroll_column_labels (
  workspace_id text NOT NULL,
  id text NOT NULL,
  labels jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, id)
);

CREATE TABLE IF NOT EXISTS public.erp_payroll_commissions (
  workspace_id text NOT NULL,
  id text NOT NULL,
  employee_id text,
  period_key text,
  amount numeric(18,4),
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id)
);

CREATE TABLE IF NOT EXISTS public.erp_payroll_annual_incentives (
  workspace_id text NOT NULL,
  id text NOT NULL,
  employee_id text,
  year integer,
  amount numeric(18,4),
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id)
);

CREATE TABLE IF NOT EXISTS public.erp_payroll_annual_pools (
  workspace_id text NOT NULL,
  id text NOT NULL,
  year integer,
  amount numeric(18,4),
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id)
);

ALTER TABLE public.erp_legal_cases
  ADD COLUMN IF NOT EXISTS case_number text,
  ADD COLUMN IF NOT EXISTS title text,
  ADD COLUMN IF NOT EXISTS party_name text,
  ADD COLUMN IF NOT EXISTS case_type text,
  ADD COLUMN IF NOT EXISTS filing_date date,
  ADD COLUMN IF NOT EXISTS description text,
  ADD COLUMN IF NOT EXISTS important_dates text,
  ADD COLUMN IF NOT EXISTS court_or_judge text,
  ADD COLUMN IF NOT EXISTS lawyer text,
  ADD COLUMN IF NOT EXISTS amount numeric(18,4),
  ADD COLUMN IF NOT EXISTS next_session date,
  ADD COLUMN IF NOT EXISTS procedures jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS documents jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS legal_notes text;

ALTER TABLE public.erp_contracts
  ADD COLUMN IF NOT EXISTS type text,
  ADD COLUMN IF NOT EXISTS title text,
  ADD COLUMN IF NOT EXISTS party_name text,
  ADD COLUMN IF NOT EXISTS first_party text,
  ADD COLUMN IF NOT EXISTS clauses text,
  ADD COLUMN IF NOT EXISTS signatures jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS linked_ref text,
  ADD COLUMN IF NOT EXISTS created_on date;

CREATE TABLE IF NOT EXISTS public.erp_contract_alert_log (
  workspace_id text NOT NULL,
  id text NOT NULL,
  employee_id text,
  sent_at timestamptz NOT NULL DEFAULT now(),
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  PRIMARY KEY (workspace_id, id)
);

ALTER TABLE public.erp_complaints
  ADD COLUMN IF NOT EXISTS customer_name text,
  ADD COLUMN IF NOT EXISTS customer_ref text,
  ADD COLUMN IF NOT EXISTS details text,
  ADD COLUMN IF NOT EXISTS department text,
  ADD COLUMN IF NOT EXISTS problem_type text,
  ADD COLUMN IF NOT EXISTS priority text,
  ADD COLUMN IF NOT EXISTS assigned_to text,
  ADD COLUMN IF NOT EXISTS resolution_plan text,
  ADD COLUMN IF NOT EXISTS customer_contact_at date,
  ADD COLUMN IF NOT EXISTS actions_taken text,
  ADD COLUMN IF NOT EXISTS closure_notes text,
  ADD COLUMN IF NOT EXISTS satisfaction_score numeric(18,4),
  ADD COLUMN IF NOT EXISTS attachments jsonb NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.erp_suggestions
  ADD COLUMN IF NOT EXISTS title text,
  ADD COLUMN IF NOT EXISTS submitter_type text,
  ADD COLUMN IF NOT EXISTS submitter_name text,
  ADD COLUMN IF NOT EXISTS content text,
  ADD COLUMN IF NOT EXISTS category text,
  ADD COLUMN IF NOT EXISTS reviewer_notes text,
  ADD COLUMN IF NOT EXISTS rejection_reason text;

ALTER TABLE public.erp_maintenance_jobs
  ADD COLUMN IF NOT EXISTS invoice_ref text,
  ADD COLUMN IF NOT EXISTS customer text,
  ADD COLUMN IF NOT EXISTS phone text,
  ADD COLUMN IF NOT EXISTS product text,
  ADD COLUMN IF NOT EXISTS product_code text,
  ADD COLUMN IF NOT EXISTS chassis_no text,
  ADD COLUMN IF NOT EXISTS fault_type text,
  ADD COLUMN IF NOT EXISTS maintenance_type text,
  ADD COLUMN IF NOT EXISTS technician text,
  ADD COLUMN IF NOT EXISTS warranty_status text,
  ADD COLUMN IF NOT EXISTS received_date date,
  ADD COLUMN IF NOT EXISTS completed_date date,
  ADD COLUMN IF NOT EXISTS appointment_at timestamptz,
  ADD COLUMN IF NOT EXISTS labor_hours numeric(18,4),
  ADD COLUMN IF NOT EXISTS labor_rate numeric(18,4),
  ADD COLUMN IF NOT EXISTS parts_cost numeric(18,4),
  ADD COLUMN IF NOT EXISTS discount numeric(18,4),
  ADD COLUMN IF NOT EXISTS charged_to_customer numeric(18,4),
  ADD COLUMN IF NOT EXISTS notes text,
  ADD COLUMN IF NOT EXISTS customer_approved boolean;

ALTER TABLE public.erp_assets
  ADD COLUMN IF NOT EXISTS name text,
  ADD COLUMN IF NOT EXISTS category text,
  ADD COLUMN IF NOT EXISTS value_amount numeric(18,4),
  ADD COLUMN IF NOT EXISTS value_display text,
  ADD COLUMN IF NOT EXISTS purchase_date date,
  ADD COLUMN IF NOT EXISTS depreciation_amount numeric(18,4),
  ADD COLUMN IF NOT EXISTS depreciation_display text;

ALTER TABLE public.erp_real_estate
  ADD COLUMN IF NOT EXISTS name text,
  ADD COLUMN IF NOT EXISTS type text,
  ADD COLUMN IF NOT EXISTS rent_display text,
  ADD COLUMN IF NOT EXISTS rent_amount numeric(18,4),
  ADD COLUMN IF NOT EXISTS area_display text,
  ADD COLUMN IF NOT EXISTS area_m2 numeric(18,4);

ALTER TABLE public.erp_container_shipments
  ADD COLUMN IF NOT EXISTS name text,
  ADD COLUMN IF NOT EXISTS source text,
  ADD COLUMN IF NOT EXISTS purchase_invoice_id text,
  ADD COLUMN IF NOT EXISTS supplier_id text,
  ADD COLUMN IF NOT EXISTS supplier_name text,
  ADD COLUMN IF NOT EXISTS notes text,
  ADD COLUMN IF NOT EXISTS last_plan_id text;

CREATE TABLE IF NOT EXISTS public.erp_container_shipment_lines (
  workspace_id text NOT NULL,
  id text NOT NULL,
  shipment_id text NOT NULL,
  product_id text,
  sku text,
  name text,
  qty numeric(18,4) NOT NULL DEFAULT 0,
  PRIMARY KEY (workspace_id, id),
  FOREIGN KEY (workspace_id, shipment_id)
    REFERENCES public.erp_container_shipments (workspace_id, id) ON DELETE CASCADE
);

ALTER TABLE public.erp_container_plans
  ADD COLUMN IF NOT EXISTS shipment_id text,
  ADD COLUMN IF NOT EXISTS shipment_name text,
  ADD COLUMN IF NOT EXISTS strategy text,
  ADD COLUMN IF NOT EXISTS mode text,
  ADD COLUMN IF NOT EXISTS baseline_containers integer,
  ADD COLUMN IF NOT EXISTS lines jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS result jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS notes text;

ALTER TABLE public.erp_ai_learning
  ADD COLUMN IF NOT EXISTS facts jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS examples jsonb NOT NULL DEFAULT '[]'::jsonb;

CREATE TABLE IF NOT EXISTS public.erp_location_history (
  workspace_id text NOT NULL,
  id text NOT NULL,
  product_id text,
  sku text,
  from_bin text,
  to_bin text,
  moved_at timestamptz NOT NULL DEFAULT now(),
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  PRIMARY KEY (workspace_id, id)
);

CREATE TABLE IF NOT EXISTS public.erp_slotting_rules (
  workspace_id text NOT NULL,
  id text NOT NULL,
  layout_id text,
  rule jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id)
);

CREATE TABLE IF NOT EXISTS public.erp_stocktake_sessions (
  workspace_id text NOT NULL,
  id text NOT NULL,
  doc_date date,
  status text,
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id)
);

CREATE TABLE IF NOT EXISTS public.erp_legacy_archive (
  workspace_id text NOT NULL,
  storage_key text NOT NULL,
  payload jsonb NOT NULL,
  archived_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, storage_key)
);

CREATE TABLE IF NOT EXISTS public.erp_migration_exceptions (
  id bigserial PRIMARY KEY,
  workspace_id text NOT NULL,
  source_key text NOT NULL,
  record_id text,
  reason text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.erp_migration_id_map (
  workspace_id text NOT NULL,
  source_key text NOT NULL,
  source_id text NOT NULL,
  table_name text NOT NULL,
  target_id text NOT NULL,
  PRIMARY KEY (workspace_id, source_key, source_id)
);

CREATE INDEX IF NOT EXISTS erp_migration_exceptions_ws_idx
  ON public.erp_migration_exceptions (workspace_id, source_key);

DROP TRIGGER IF EXISTS erp_invoice_lines_no_mutate_confirmed ON public.erp_invoice_lines;
CREATE TRIGGER erp_invoice_lines_no_mutate_confirmed
  BEFORE UPDATE OR DELETE ON public.erp_invoice_lines
  FOR EACH ROW EXECUTE FUNCTION public.erp_forbid_mutate_confirmed_invoice_line();

DROP TRIGGER IF EXISTS erp_journal_lines_no_mutate_posted ON public.erp_journal_lines;
CREATE TRIGGER erp_journal_lines_no_mutate_posted
  BEFORE UPDATE OR DELETE ON public.erp_journal_lines
  FOR EACH ROW EXECUTE FUNCTION public.erp_forbid_mutate_posted_journal_line();

DROP TRIGGER IF EXISTS erp_treasury_no_mutate_final ON public.erp_treasury_transactions;
CREATE TRIGGER erp_treasury_no_mutate_final
  BEFORE UPDATE OR DELETE ON public.erp_treasury_transactions
  FOR EACH ROW EXECUTE FUNCTION public.erp_forbid_mutate_final_treasury();

DROP TRIGGER IF EXISTS erp_applied_movements_no_mutate ON public.erp_stock_applied_movements;
CREATE TRIGGER erp_applied_movements_no_mutate
  BEFORE UPDATE OR DELETE ON public.erp_stock_applied_movements
  FOR EACH ROW EXECUTE FUNCTION public.erp_forbid_mutate_applied_movement();

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'erp_hr_task_notifications','erp_hr_time_allowances','erp_performance_adjustments',
    'erp_payroll_sheet_layout','erp_payroll_column_labels','erp_payroll_commissions',
    'erp_payroll_annual_incentives','erp_payroll_annual_pools','erp_contract_alert_log',
    'erp_location_history','erp_slotting_rules','erp_stocktake_sessions'
  ] LOOP
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name=t AND column_name='updated_at') THEN
      EXECUTE format(
        'DROP TRIGGER IF EXISTS %I ON public.%I; CREATE TRIGGER %I BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.erp_set_updated_at()',
        t || '_set_updated_at', t, t || '_set_updated_at', t
      );
    END IF;
  END LOOP;
END $$;
