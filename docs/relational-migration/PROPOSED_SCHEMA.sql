-- =============================================================================
-- HAMAD ERP — PROPOSED RELATIONAL SCHEMA (PostgreSQL / Supabase)
-- =============================================================================
--
-- DO NOT APPLY TO PRODUCTION. Architecture review only.
--
-- Engine:    PostgreSQL (Supabase)
-- Workspace: eltemna-group
-- Project:   zqaujjvipypanhushgjw
-- Date:      2027-01-02
--
-- This script is the target model that replaces workspace-scoped JSON documents
-- in public.erp_sync_kv (133 keys, live 2027-01-02) with row tables whose
-- columns match the Vite storage modules. It is NOT a generic ERP schema.
--
-- Cutover (later, not this file):
--   1. Dual-write KV + tables
--   2. Freeze erp_sync_kv (keep the table)
--   3. Point screens at SQL
--   4. Drop erp_sync_kv in a later migration
--
-- Chart of accounts: ALTER in place. Becomes the live GL.
-- Seed numeric-v7 from src/lib/chartOfAccounts.ts in a later DATA migration
-- (comment only here). Live KV erp_accounts_v3 is [] ; browsers re-seed v7.
--
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 0. LEGACY UNUSED — leave in place, do not DROP in this review script
-- -----------------------------------------------------------------------------
-- These LIVE relations exist from Lovable / 2026-04–06 migrations. The Vite
-- client does not load them (screens read erp_* KV). Do not target them.
--
COMMENT ON TABLE public.employees IS
  'LEGACY UNUSED — Lovable HR. App uses KV erp_employees_v1 → erp_employees.';
COMMENT ON TABLE public.attendance IS
  'LEGACY UNUSED — Lovable attendance. App uses KV erp_attendance_v2 → erp_attendance.';
COMMENT ON TABLE public.leave_requests IS
  'LEGACY UNUSED — Lovable leaves. App uses KV erp_leaves_v1 → erp_leaves.';
COMMENT ON TABLE public.payroll IS
  'LEGACY UNUSED — Lovable payroll. App uses KV erp_payroll_* → erp_payroll_*.';
COMMENT ON TABLE public.customers IS
  'LEGACY UNUSED — App uses KV erp_customers_v1 → erp_parties (kind=customer). RLS USING(true) if GRANTed.';
COMMENT ON TABLE public.suppliers IS
  'LEGACY UNUSED — App uses KV erp_suppliers_v1 → erp_parties (kind=supplier).';
COMMENT ON TABLE public.stock_movements IS
  'LEGACY UNUSED — App uses KV erp_stock_movements_v1 → erp_stock_movements.';
COMMENT ON TABLE public.product_catalog_entries IS
  'LEGACY UNUSED — App uses KV erp_product_catalog_v1 → erp_products.';
COMMENT ON TABLE public.product_units IS
  'LEGACY UNUSED — App uses KV erp_product_units_v1 → erp_units.';
COMMENT ON TABLE public.product_brands IS
  'LEGACY UNUSED — App uses KV erp_product_brands_v2 → erp_brands.';
COMMENT ON TABLE public.hr_departments IS
  'LEGACY UNUSED — App uses KV erp_departments_v1 → erp_departments.';
COMMENT ON TABLE public.hr_work_shifts IS
  'LEGACY UNUSED — App uses KV erp_hr_shifts_v1 → erp_shifts.';
COMMENT ON TABLE public.hr_work_locations IS
  'LEGACY UNUSED — App uses KV erp_hr_work_locations_v1 → erp_work_locations.';
COMMENT ON TABLE public.hr_employee_profiles IS
  'LEGACY UNUSED — App uses KV erp_employees_v1 extra jsonb.';
COMMENT ON TABLE public.hr_attendance_sessions IS
  'LEGACY UNUSED — App uses KV erp_attendance_v2 → erp_attendance.';
COMMENT ON TABLE public.hr_task_definitions IS
  'LEGACY UNUSED — App uses KV erp_hr_tasks_v1 → erp_hr_tasks.';
COMMENT ON TABLE public.hr_task_assignees IS
  'LEGACY UNUSED — assignees live on erp_hr_tasks.extra / assignee_ids.';
COMMENT ON TABLE public.hr_policy_settings IS
  'LEGACY UNUSED — App uses KV erp_hr_policy_v1 → erp_hr_policy.';
COMMENT ON TABLE public.inventory_transfer_batches IS
  'LEGACY UNUSED — App uses KV erp_transfers_v1 → erp_transfers.';
COMMENT ON TABLE public.inventory_transfer_lines IS
  'LEGACY UNUSED — transfer lines are rows in erp_transfers.';
COMMENT ON TABLE public.conversations IS
  'LEGACY UNUSED — replaced by employee_chat_conversations (text participant ids).';
COMMENT ON TABLE public.messages IS
  'LEGACY UNUSED — replaced by employee_chat_messages.';
DO $$
BEGIN
  COMMENT ON TABLE public.journal_entries IS
    'LEGACY UNUSED (if exists) — no CREATE in repo. App uses KV erp_journal_entries_v3 → erp_journal_entries.';
EXCEPTION
  WHEN undefined_table THEN NULL;
END $$;
COMMENT ON TABLE public.role_permissions IS
  'LEGACY UNUSED — screens use useAuth + erp_hr_staff_accounts_v1.permissions.';

-- Keep erp_sync_kv during cutover. Freeze after dual-write, then drop later.
COMMENT ON TABLE public.erp_sync_kv IS
  'CUTOVER: keep during dual-write. Freeze after SQL is authoritative, then DROP in a later migration. Do not drop here.';

-- =============================================================================
-- 1. HELPERS (SECURITY INVOKER)
-- =============================================================================

CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA private TO postgres, service_role;

CREATE OR REPLACE FUNCTION public.erp_current_workspace()
RETURNS text
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT COALESCE(
    NULLIF((SELECT auth.jwt()->>'workspace_id'), ''),
    NULLIF((SELECT auth.jwt()->>'workspace'), ''),
    'eltemna-group'
  );
$$;

CREATE OR REPLACE FUNCTION public.erp_current_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT COALESCE(NULLIF((SELECT auth.jwt()->>'app_role'), ''), '');
$$;

CREATE OR REPLACE FUNCTION public.erp_current_employee_id()
RETURNS text
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT COALESCE(NULLIF((SELECT auth.jwt()->>'employee_id'), ''), '');
$$;

CREATE OR REPLACE FUNCTION public.erp_is_staff()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT public.erp_current_role() IN ('admin', 'hr');
$$;

CREATE OR REPLACE FUNCTION public.erp_is_employee()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT public.erp_current_role() = 'employee';
$$;

CREATE OR REPLACE FUNCTION public.erp_require_staff()
RETURNS void
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  IF current_setting('role', true) IN ('postgres', 'service_role', 'supabase_admin') THEN
    RETURN;
  END IF;
  IF NOT public.erp_is_staff() THEN
    RAISE EXCEPTION 'not authorized' USING ERRCODE = '42501';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.erp_require_workspace(p_workspace text)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  ws text := nullif(btrim(COALESCE(p_workspace, '')), '');
BEGIN
  IF ws IS NULL THEN
    ws := public.erp_current_workspace();
  END IF;
  IF current_setting('role', true) IN ('postgres', 'service_role', 'supabase_admin') THEN
    RETURN ws;
  END IF;
  IF ws IS DISTINCT FROM public.erp_current_workspace() THEN
    RAISE EXCEPTION 'workspace mismatch' USING ERRCODE = '42501';
  END IF;
  RETURN ws;
END;
$$;

CREATE OR REPLACE FUNCTION public.erp_set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.erp_forbid_hard_delete()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  RAISE EXCEPTION 'hard delete forbidden on %; set deleted_at on drafts only', TG_TABLE_NAME
    USING ERRCODE = 'P0001';
END;
$$;

CREATE OR REPLACE FUNCTION public.erp_forbid_delete_posted_journal()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  IF OLD.status = 'posted' THEN
    RAISE EXCEPTION 'posted journal entries cannot be deleted' USING ERRCODE = 'P0001';
  END IF;
  RAISE EXCEPTION 'hard delete forbidden on erp_journal_entries; set deleted_at on drafts'
    USING ERRCODE = 'P0001';
END;
$$;

CREATE OR REPLACE FUNCTION public.erp_forbid_delete_confirmed_invoice()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  IF OLD.confirmed THEN
    RAISE EXCEPTION 'confirmed invoices cannot be deleted' USING ERRCODE = 'P0001';
  END IF;
  RAISE EXCEPTION 'hard delete forbidden on erp_invoices; set deleted_at on drafts'
    USING ERRCODE = 'P0001';
END;
$$;

REVOKE ALL ON FUNCTION public.erp_current_workspace() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.erp_current_role() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.erp_current_employee_id() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.erp_is_staff() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.erp_is_employee() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.erp_require_staff() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.erp_require_workspace(text) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.erp_current_workspace() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.erp_current_role() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.erp_current_employee_id() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.erp_is_staff() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.erp_is_employee() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.erp_require_staff() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.erp_require_workspace(text) TO authenticated, service_role;

-- =============================================================================
-- 2. REUSE — ALTER existing operational tables (do not recreate)
-- =============================================================================

-- 2.1 erp_stock_balances — company-wide shared inventory PK (workspace_id, sku)
-- KV: derived from erp_stock_movements_v1 + erp_inventory_v1 + catalog openingQty
ALTER TABLE public.erp_stock_balances
  ALTER COLUMN qty TYPE numeric(18,4),
  ALTER COLUMN side_a TYPE numeric(18,4),
  ALTER COLUMN side_b TYPE numeric(18,4),
  ADD COLUMN IF NOT EXISTS updated_by text;

COMMENT ON TABLE public.erp_stock_balances IS
  'POS on-hand. PK (workspace_id, sku) — NO warehouse split. Matches live erp_pos_checkout. Writes via RPC only.';

-- 2.2 erp_stock_applied_movements — keep as-is (idempotent apply ledger)
COMMENT ON TABLE public.erp_stock_applied_movements IS
  'Idempotent movement apply. PK (workspace_id, movement_id). No client access.';

-- 2.3 erp_checkout_commits — keep as-is (POS idempotency)
COMMENT ON TABLE public.erp_checkout_commits IS
  'POS checkout idempotency. PK (workspace_id, idempotency_key). Writes via RPC only.';

-- 2.4 Device / session / OAuth — remain no-client (edge service_role only)
COMMENT ON TABLE public.erp_employee_devices IS
  'Device bind for erp-access. No client GRANT. Edge service_role only.';
COMMENT ON TABLE public.erp_device_challenges IS
  'Register/login nonces for erp-access. No client GRANT.';
COMMENT ON TABLE public.erp_access_sessions IS
  'Refresh sessions for erp-access. No client GRANT.';
COMMENT ON TABLE public.google_oauth_tokens IS
  'Google Sheets refresh tokens. PK workspace_id. Never in the browser. No client GRANT.';

-- 2.5 employee_chat_* — ADD workspace_id; replace USING(true) policies
ALTER TABLE public.employee_chat_conversations
  ADD COLUMN IF NOT EXISTS workspace_id text NOT NULL DEFAULT 'eltemna-group';

ALTER TABLE public.employee_chat_messages
  ADD COLUMN IF NOT EXISTS workspace_id text NOT NULL DEFAULT 'eltemna-group';

ALTER TABLE public.employee_chat_conversations
  DROP CONSTRAINT IF EXISTS employee_chat_participants_unique;

CREATE UNIQUE INDEX IF NOT EXISTS employee_chat_participants_ws_uk
  ON public.employee_chat_conversations (workspace_id, participant_a, participant_b);

CREATE INDEX IF NOT EXISTS employee_chat_conversations_ws_idx
  ON public.employee_chat_conversations (workspace_id);

CREATE INDEX IF NOT EXISTS employee_chat_messages_ws_idx
  ON public.employee_chat_messages (workspace_id);

DROP POLICY IF EXISTS employee_chat_conv_open ON public.employee_chat_conversations;
DROP POLICY IF EXISTS employee_chat_msg_open ON public.employee_chat_messages;
DROP POLICY IF EXISTS "employee_chat_conv_open" ON public.employee_chat_conversations;
DROP POLICY IF EXISTS "employee_chat_msg_open" ON public.employee_chat_messages;

ALTER TABLE public.employee_chat_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_chat_conversations FORCE ROW LEVEL SECURITY;
ALTER TABLE public.employee_chat_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_chat_messages FORCE ROW LEVEL SECURITY;

CREATE POLICY employee_chat_conv_staff
  ON public.employee_chat_conversations
  FOR ALL TO authenticated
  USING (
    workspace_id = (SELECT public.erp_current_workspace())
    AND (SELECT public.erp_is_staff())
  )
  WITH CHECK (
    workspace_id = (SELECT public.erp_current_workspace())
    AND (SELECT public.erp_is_staff())
  );

CREATE POLICY employee_chat_conv_participant
  ON public.employee_chat_conversations
  FOR ALL TO authenticated
  USING (
    workspace_id = (SELECT public.erp_current_workspace())
    AND (SELECT public.erp_is_employee())
    AND (
      participant_a = (SELECT public.erp_current_employee_id())
      OR participant_b = (SELECT public.erp_current_employee_id())
    )
  )
  WITH CHECK (
    workspace_id = (SELECT public.erp_current_workspace())
    AND (SELECT public.erp_is_employee())
    AND (
      participant_a = (SELECT public.erp_current_employee_id())
      OR participant_b = (SELECT public.erp_current_employee_id())
    )
  );

CREATE POLICY employee_chat_msg_staff
  ON public.employee_chat_messages
  FOR ALL TO authenticated
  USING (
    workspace_id = (SELECT public.erp_current_workspace())
    AND (SELECT public.erp_is_staff())
  )
  WITH CHECK (
    workspace_id = (SELECT public.erp_current_workspace())
    AND (SELECT public.erp_is_staff())
  );

CREATE POLICY employee_chat_msg_participant
  ON public.employee_chat_messages
  FOR ALL TO authenticated
  USING (
    workspace_id = (SELECT public.erp_current_workspace())
    AND (SELECT public.erp_is_employee())
    AND EXISTS (
      SELECT 1
      FROM public.employee_chat_conversations c
      WHERE c.id = employee_chat_messages.conversation_id
        AND c.workspace_id = employee_chat_messages.workspace_id
        AND (
          c.participant_a = (SELECT public.erp_current_employee_id())
          OR c.participant_b = (SELECT public.erp_current_employee_id())
        )
    )
  )
  WITH CHECK (
    workspace_id = (SELECT public.erp_current_workspace())
    AND (SELECT public.erp_is_employee())
    AND sender_id = (SELECT public.erp_current_employee_id())
    AND EXISTS (
      SELECT 1
      FROM public.employee_chat_conversations c
      WHERE c.id = conversation_id
        AND c.workspace_id = employee_chat_messages.workspace_id
        AND (
          c.participant_a = (SELECT public.erp_current_employee_id())
          OR c.participant_b = (SELECT public.erp_current_employee_id())
        )
    )
  );

COMMENT ON TABLE public.employee_chat_conversations IS
  'Staff chat. KV mirror erp_employee_chat_v1 is secondary. Participant ids are ERP employee ids, not auth.users.';
COMMENT ON TABLE public.employee_chat_messages IS
  'Staff chat messages. Replaced open USING(true) with JWT workspace + staff/participant policies.';

-- 2.6 user_roles / profiles — keep (Supabase Auth path only; not HAMAD JWT staff)
COMMENT ON TABLE public.user_roles IS
  'Supabase Auth path only (useAuth). Enum app_role is NOT the ERP JWT app_role (admin|hr|employee).';
COMMENT ON TABLE public.profiles IS
  'Auth trigger handle_new_user. Not a business loader.';

-- 2.7 chart_of_accounts — ALTER in place; becomes the live GL
ALTER TABLE public.chart_of_accounts
  ADD COLUMN IF NOT EXISTS workspace_id text NOT NULL DEFAULT 'eltemna-group';

ALTER TABLE public.chart_of_accounts
  ADD COLUMN IF NOT EXISTS statement text DEFAULT 'financial_position';

ALTER TABLE public.chart_of_accounts
  ADD COLUMN IF NOT EXISTS is_locked boolean NOT NULL DEFAULT false;

ALTER TABLE public.chart_of_accounts
  ADD COLUMN IF NOT EXISTS is_hidden boolean NOT NULL DEFAULT false;

ALTER TABLE public.chart_of_accounts
  ADD COLUMN IF NOT EXISTS opening_balance numeric(18,4) NOT NULL DEFAULT 0;

ALTER TABLE public.chart_of_accounts
  ALTER COLUMN opening_balance TYPE numeric(18,4);

ALTER TABLE public.chart_of_accounts
  ALTER COLUMN balance TYPE numeric(18,4);

DO $$
BEGIN
  ALTER TABLE public.chart_of_accounts DROP CONSTRAINT IF EXISTS chart_of_accounts_parent_code_fkey;
  ALTER TABLE public.chart_of_accounts DROP CONSTRAINT IF EXISTS chart_of_accounts_pkey;
EXCEPTION
  WHEN undefined_object THEN NULL;
END $$;

ALTER TABLE public.chart_of_accounts
  DROP CONSTRAINT IF EXISTS chart_of_accounts_pkey;

ALTER TABLE public.chart_of_accounts
  ADD CONSTRAINT chart_of_accounts_pkey PRIMARY KEY (workspace_id, code);

ALTER TABLE public.chart_of_accounts
  ADD CONSTRAINT chart_of_accounts_parent_fk
  FOREIGN KEY (workspace_id, parent_code)
  REFERENCES public.chart_of_accounts (workspace_id, code)
  ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS chart_of_accounts_parent_ws_idx
  ON public.chart_of_accounts (workspace_id, parent_code);

CREATE INDEX IF NOT EXISTS chart_of_accounts_ws_idx
  ON public.chart_of_accounts (workspace_id);

DROP POLICY IF EXISTS "Authenticated read chart_of_accounts" ON public.chart_of_accounts;
DROP POLICY IF EXISTS "Accountants manage chart_of_accounts" ON public.chart_of_accounts;

ALTER TABLE public.chart_of_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chart_of_accounts FORCE ROW LEVEL SECURITY;

CREATE POLICY chart_of_accounts_staff
  ON public.chart_of_accounts
  FOR ALL TO authenticated
  USING (
    workspace_id = (SELECT public.erp_current_workspace())
    AND (SELECT public.erp_is_staff())
  )
  WITH CHECK (
    workspace_id = (SELECT public.erp_current_workspace())
    AND (SELECT public.erp_is_staff())
  );

COMMENT ON TABLE public.chart_of_accounts IS
  'Live GL. KV erp_accounts_v3 (empty in prod) + client numeric-v7 seed. DATA MIGRATION LATER: seed numeric-v7. Do not seed in this review script.';

-- =============================================================================
-- 3. NEW TABLES — all workspace_id text NOT NULL DEFAULT 'eltemna-group'
--    PK (workspace_id, id) where id is the existing business string id
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 3.A ORG
-- -----------------------------------------------------------------------------

-- KV: erp_activity_branches_v1
CREATE TABLE public.erp_activity_branches (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  code text NOT NULL,
  name text NOT NULL,
  location text,
  notes text,
  is_active boolean NOT NULL DEFAULT true,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id),
  UNIQUE (workspace_id, code)
);

COMMENT ON TABLE public.erp_activity_branches IS
  'KV erp_activity_branches_v1. warehouseIds[] is the reverse of erp_warehouses.branch_id.';

-- KV: erp_warehouses_structure_v1 (rooms nested → erp_warehouse_nodes)
CREATE TABLE public.erp_warehouses (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  branch_id text,
  code text NOT NULL,
  name text NOT NULL,
  type text,
  location text,
  capacity numeric(18,4),
  used numeric(18,4),
  year integer,
  manager_name text,
  is_active boolean NOT NULL DEFAULT true,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id),
  UNIQUE (workspace_id, code),
  FOREIGN KEY (workspace_id, branch_id)
    REFERENCES public.erp_activity_branches (workspace_id, id)
    ON DELETE SET NULL
);

CREATE INDEX erp_warehouses_branch_fk_idx
  ON public.erp_warehouses (workspace_id, branch_id);

COMMENT ON TABLE public.erp_warehouses IS
  'KV erp_warehouses_structure_v1. Location tag only — stock_balances stay company-wide by SKU.';

CREATE TABLE public.erp_warehouse_nodes (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  warehouse_id text NOT NULL,
  parent_id text,
  node_type text NOT NULL CHECK (node_type IN ('room', 'bay', 'column', 'shelf', 'side')),
  name text NOT NULL,
  bay_kind text CHECK (bay_kind IN ('bay', 'side')),
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id),
  FOREIGN KEY (workspace_id, warehouse_id)
    REFERENCES public.erp_warehouses (workspace_id, id)
    ON DELETE CASCADE,
  FOREIGN KEY (workspace_id, parent_id)
    REFERENCES public.erp_warehouse_nodes (workspace_id, id)
    ON DELETE CASCADE
);

CREATE INDEX erp_warehouse_nodes_wh_fk_idx
  ON public.erp_warehouse_nodes (workspace_id, warehouse_id);
CREATE INDEX erp_warehouse_nodes_parent_fk_idx
  ON public.erp_warehouse_nodes (workspace_id, parent_id);

COMMENT ON TABLE public.erp_warehouse_nodes IS
  'Flattened rooms/bays/columns/shelves from erp_warehouses_structure_v1.rooms[].';

-- -----------------------------------------------------------------------------
-- 3.B CATALOG
-- -----------------------------------------------------------------------------

-- KV: erp_categories_tree_v2 (nested children flattened)
CREATE TABLE public.erp_categories (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  parent_id text,
  code text,
  name text NOT NULL,
  allow_subcategory boolean NOT NULL DEFAULT true,
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id),
  FOREIGN KEY (workspace_id, parent_id)
    REFERENCES public.erp_categories (workspace_id, id)
    ON DELETE SET NULL
);

CREATE INDEX erp_categories_parent_fk_idx
  ON public.erp_categories (workspace_id, parent_id);

COMMENT ON TABLE public.erp_categories IS
  'KV erp_categories_tree_v2. extra holds symbol, description, color, notes. Legacy erp_categories_tree_v1 unused.';

-- KV: erp_product_brands_v2 (nested children flattened)
CREATE TABLE public.erp_brands (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  parent_id text,
  name text NOT NULL,
  description text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id),
  FOREIGN KEY (workspace_id, parent_id)
    REFERENCES public.erp_brands (workspace_id, id)
    ON DELETE SET NULL
);

CREATE INDEX erp_brands_parent_fk_idx
  ON public.erp_brands (workspace_id, parent_id);

COMMENT ON TABLE public.erp_brands IS
  'KV erp_product_brands_v2. Tree nodes (type/model/series/variant) are rows with parent_id.';

-- KV: erp_product_units_v1
CREATE TABLE public.erp_units (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  name text NOT NULL,
  short_name text,
  pieces_per_unit numeric(18,4) NOT NULL DEFAULT 1,
  allow_fractions boolean NOT NULL DEFAULT false,
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id)
);

COMMENT ON TABLE public.erp_units IS
  'KV erp_product_units_v1. extra holds innerUnits, pairKind.';

-- KV: erp_origin_countries_v2
CREATE TABLE public.erp_origin_countries (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  code text,
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id)
);

COMMENT ON TABLE public.erp_origin_countries IS
  'KV erp_origin_countries_v2. Legacy v1 / deleted_v1 / migrated flag not tables.';

-- KV: erp_sales_groups_v2
CREATE TABLE public.erp_sales_groups (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  name text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  price_field text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id)
);

COMMENT ON TABLE public.erp_sales_groups IS
  'KV erp_sales_groups_v2. price_field is legacy; live prices are erp_product_prices.';

-- KV: erp_side_kinds_v1
CREATE TABLE public.erp_side_kinds (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  label_a text NOT NULL,
  label_b text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id)
);

COMMENT ON TABLE public.erp_side_kinds IS
  'KV erp_side_kinds_v1. Pair/side labels (left_right, front_back).';

-- KV: erp_product_catalog_v1
CREATE TABLE public.erp_products (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  sku text,
  warehouse_sku text,
  name_ar text NOT NULL,
  name_en text,
  category_id text,
  origin_country_id text,
  unit_id text,
  pack_kind text CHECK (pack_kind IN ('piece', 'pair', 'set')),
  pieces_per_unit numeric(18,4) DEFAULT 1,
  allow_split_sale boolean,
  set_pieces numeric(18,4),
  side_kind text,
  min_qty_alert numeric(18,4),
  product_type text CHECK (product_type IN ('single', 'variant', 'combo')),
  sale_mode text CHECK (sale_mode IN ('final', 'assembly')),
  show_in_sales boolean NOT NULL DEFAULT true,
  not_for_sale boolean NOT NULL DEFAULT false,
  default_sale_price numeric(18,4),
  last_purchase_price numeric(18,4),
  last_purchase_date date,
  opening_qty numeric(18,4),
  opening_unit_cost numeric(18,4),
  stock_entry_mode text CHECK (stock_entry_mode IN ('on_hand', 'via_purchase')),
  pending_placement boolean NOT NULL DEFAULT false,
  barcode_type text,
  description text,
  statement text,
  specs text,
  image_url text,
  image_url_2 text,
  pdf_url text,
  shipping jsonb NOT NULL DEFAULT '{}'::jsonb,
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id),
  FOREIGN KEY (workspace_id, category_id)
    REFERENCES public.erp_categories (workspace_id, id) ON DELETE SET NULL,
  FOREIGN KEY (workspace_id, origin_country_id)
    REFERENCES public.erp_origin_countries (workspace_id, id) ON DELETE SET NULL,
  FOREIGN KEY (workspace_id, unit_id)
    REFERENCES public.erp_units (workspace_id, id) ON DELETE SET NULL
);

CREATE UNIQUE INDEX erp_products_sku_uk
  ON public.erp_products (workspace_id, sku)
  WHERE sku IS NOT NULL AND deleted_at IS NULL;

CREATE INDEX erp_products_category_fk_idx
  ON public.erp_products (workspace_id, category_id);
CREATE INDEX erp_products_origin_fk_idx
  ON public.erp_products (workspace_id, origin_country_id);
CREATE INDEX erp_products_unit_fk_idx
  ON public.erp_products (workspace_id, unit_id);
CREATE INDEX erp_products_warehouse_sku_idx
  ON public.erp_products (workspace_id, warehouse_sku);

COMMENT ON TABLE public.erp_products IS
  'KV erp_product_catalog_v1. shipping jsonb = pack dims/weight/stack flags. extra = brandId, brandLinks, supplierId, branchIds, sideStock, color, model3dUrl, deprecated scalars. Images currently data-URLs in KV — migrate to erp_media.';
COMMENT ON COLUMN public.erp_products.shipping IS
  'packLengthMm, packWidthMm, packHeightMm, packWeightKg, piecesPerCarton, stackable, maxStackHeightMm, maxWeightAboveKg, fragile, keepUpright, rotationAllowed, allowedOrientations, measurementSource, cbm.';

CREATE TABLE public.erp_product_barcodes (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  product_id text NOT NULL,
  barcode text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, product_id, barcode),
  UNIQUE (workspace_id, barcode),
  FOREIGN KEY (workspace_id, product_id)
    REFERENCES public.erp_products (workspace_id, id) ON DELETE CASCADE
);

CREATE INDEX erp_product_barcodes_product_fk_idx
  ON public.erp_product_barcodes (workspace_id, product_id);

COMMENT ON TABLE public.erp_product_barcodes IS
  'KV erp_product_catalog_v1.barcodes[].';

-- supplier_id FK added after erp_parties
CREATE TABLE public.erp_product_suppliers (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  product_id text NOT NULL,
  supplier_id text,
  code_prefix text,
  product_code text,
  supplier_product_name text,
  origin_country text,
  is_primary boolean NOT NULL DEFAULT false,
  notes text,
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id),
  FOREIGN KEY (workspace_id, product_id)
    REFERENCES public.erp_products (workspace_id, id) ON DELETE CASCADE
);

CREATE INDEX erp_product_suppliers_product_fk_idx
  ON public.erp_product_suppliers (workspace_id, product_id);
CREATE INDEX erp_product_suppliers_supplier_idx
  ON public.erp_product_suppliers (workspace_id, supplier_id);

COMMENT ON TABLE public.erp_product_suppliers IS
  'KV CatalogProduct.supplierLinks[]. extra = unitIds.';

CREATE TABLE public.erp_product_sale_units (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  product_id text NOT NULL,
  unit_name text NOT NULL,
  pieces_per_unit numeric(18,4) NOT NULL DEFAULT 1,
  length_cm numeric(18,4),
  width_cm numeric(18,4),
  height_cm numeric(18,4),
  inner jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id),
  FOREIGN KEY (workspace_id, product_id)
    REFERENCES public.erp_products (workspace_id, id) ON DELETE CASCADE
);

CREATE INDEX erp_product_sale_units_product_fk_idx
  ON public.erp_product_sale_units (workspace_id, product_id);

COMMENT ON TABLE public.erp_product_sale_units IS
  'KV CatalogProduct.saleUnits[]. inner = SaleUnitInner[].';

CREATE TABLE public.erp_product_prices (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  product_id text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('sale', 'purchase')),
  source text NOT NULL CHECK (source IN ('named', 'tier', 'legacy')),
  group_id text,
  label text,
  amount numeric(18,4) NOT NULL DEFAULT 0,
  is_default boolean NOT NULL DEFAULT false,
  color text,
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id),
  FOREIGN KEY (workspace_id, product_id)
    REFERENCES public.erp_products (workspace_id, id) ON DELETE CASCADE,
  FOREIGN KEY (workspace_id, group_id)
    REFERENCES public.erp_sales_groups (workspace_id, id) ON DELETE SET NULL
);

CREATE INDEX erp_product_prices_product_fk_idx
  ON public.erp_product_prices (workspace_id, product_id);
CREATE INDEX erp_product_prices_group_fk_idx
  ON public.erp_product_prices (workspace_id, group_id);

COMMENT ON TABLE public.erp_product_prices IS
  'KV salePrices/purchasePrices (named), tierPrices/tierPurchasePrices (tier), priceRetail/Wholesale/… (legacy).';

CREATE TABLE public.erp_product_components (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  product_id text NOT NULL,
  component_product_id text,
  sku text,
  name text,
  qty numeric(18,4) NOT NULL DEFAULT 1,
  kind text NOT NULL CHECK (kind IN ('combo', 'assembly')),
  color text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id),
  FOREIGN KEY (workspace_id, product_id)
    REFERENCES public.erp_products (workspace_id, id) ON DELETE CASCADE,
  FOREIGN KEY (workspace_id, component_product_id)
    REFERENCES public.erp_products (workspace_id, id) ON DELETE SET NULL
);

CREATE INDEX erp_product_components_product_fk_idx
  ON public.erp_product_components (workspace_id, product_id);
CREATE INDEX erp_product_components_comp_fk_idx
  ON public.erp_product_components (workspace_id, component_product_id);

COMMENT ON TABLE public.erp_product_components IS
  'KV comboLines (kind=combo) and assemblyLines (kind=assembly).';

CREATE TABLE public.erp_product_colors (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  product_id text NOT NULL,
  name text NOT NULL,
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id),
  FOREIGN KEY (workspace_id, product_id)
    REFERENCES public.erp_products (workspace_id, id) ON DELETE CASCADE
);

CREATE INDEX erp_product_colors_product_fk_idx
  ON public.erp_product_colors (workspace_id, product_id);

COMMENT ON TABLE public.erp_product_colors IS
  'KV CatalogProduct.colorVariants[]. extra = sku, barcode, prices, imageUrl.';

CREATE TABLE public.erp_product_branch_stock (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  product_id text NOT NULL,
  branch_id text NOT NULL,
  qty numeric(18,4) NOT NULL DEFAULT 0,
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, product_id, branch_id),
  FOREIGN KEY (workspace_id, product_id)
    REFERENCES public.erp_products (workspace_id, id) ON DELETE CASCADE,
  FOREIGN KEY (workspace_id, branch_id)
    REFERENCES public.erp_activity_branches (workspace_id, id) ON DELETE CASCADE
);

CREATE INDEX erp_product_branch_stock_branch_fk_idx
  ON public.erp_product_branch_stock (workspace_id, branch_id);

COMMENT ON TABLE public.erp_product_branch_stock IS
  'KV CatalogProduct.branchStocks[] — opening distribution only, not live on-hand. extra = warehouseId(s).';

CREATE TABLE public.erp_media (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  owner_table text NOT NULL,
  owner_id text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('image', 'pdf', 'model3d')),
  url text NOT NULL,
  byte_size bigint,
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id)
);

CREATE INDEX erp_media_owner_idx
  ON public.erp_media (workspace_id, owner_table, owner_id);

COMMENT ON TABLE public.erp_media IS
  'Target for catalog imageUrl/pdfUrl/model3dUrl currently embedded as data-URLs in erp_product_catalog_v1 (~1.24M chars / 25 products).';

-- -----------------------------------------------------------------------------
-- 3.C PARTIES
-- -----------------------------------------------------------------------------

-- KV: erp_supplier_groups_v1
CREATE TABLE public.erp_supplier_groups (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  name text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id)
);

COMMENT ON TABLE public.erp_supplier_groups IS
  'KV erp_supplier_groups_v1.';

-- KV: erp_customers_v1 + erp_suppliers_v1 + erp_customer_suppliers_v1
CREATE TABLE public.erp_parties (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('customer', 'supplier', 'hybrid')),
  name text NOT NULL,
  status text,
  phone text,
  phone2 text,
  email text,
  category text,
  type text,
  salesperson text,
  currency text,
  opening_balance numeric(18,4) NOT NULL DEFAULT 0,
  wallet_balance numeric(18,4) NOT NULL DEFAULT 0,
  credit_limit numeric(18,4),
  tax_number text,
  commercial_reg text,
  code_prefix text,
  next_product_seq integer,
  group_id text,
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id),
  FOREIGN KEY (workspace_id, group_id)
    REFERENCES public.erp_supplier_groups (workspace_id, id) ON DELETE SET NULL
);

CREATE INDEX erp_parties_group_fk_idx
  ON public.erp_parties (workspace_id, group_id);
CREATE INDEX erp_parties_kind_idx
  ON public.erp_parties (workspace_id, kind);

COMMENT ON TABLE public.erp_parties IS
  'KV erp_customers_v1 (kind=customer), erp_suppliers_v1 (kind=supplier), erp_customer_suppliers_v1 (kind=hybrid). extra = addresses, banks, mapsUrl, customFields, brandIds, unitIds, dealMethod.';
COMMENT ON COLUMN public.erp_parties.opening_balance IS
  'Stored opening; live balance = opening + journal lines, not a cached SQL balance column.';

ALTER TABLE public.erp_product_suppliers
  ADD CONSTRAINT erp_product_suppliers_supplier_fk
  FOREIGN KEY (workspace_id, supplier_id)
  REFERENCES public.erp_parties (workspace_id, id)
  ON DELETE SET NULL;

-- -----------------------------------------------------------------------------
-- 3.D INVENTORY
-- -----------------------------------------------------------------------------

-- KV: erp_inventory_v1
CREATE TABLE public.erp_stock_lots (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  product_id text,
  sku text NOT NULL,
  warehouse_id text,
  room text,
  bay text,
  col text,
  shelf text,
  qty numeric(18,4) NOT NULL DEFAULT 0,
  unit text,
  lot_ref text,
  received_at date,
  sale_price numeric(18,4),
  min_qty numeric(18,4),
  status text,
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id),
  FOREIGN KEY (workspace_id, product_id)
    REFERENCES public.erp_products (workspace_id, id) ON DELETE SET NULL,
  FOREIGN KEY (workspace_id, warehouse_id)
    REFERENCES public.erp_warehouses (workspace_id, id) ON DELETE SET NULL
);

CREATE INDEX erp_stock_lots_sku_idx
  ON public.erp_stock_lots (workspace_id, sku);
CREATE INDEX erp_stock_lots_product_fk_idx
  ON public.erp_stock_lots (workspace_id, product_id);
CREATE INDEX erp_stock_lots_warehouse_fk_idx
  ON public.erp_stock_lots (workspace_id, warehouse_id);

COMMENT ON TABLE public.erp_stock_lots IS
  'KV erp_inventory_v1. Location tags; on-hand authority is erp_stock_balances (workspace, sku).';

-- KV: erp_stock_movements_v1
CREATE TABLE public.erp_stock_movements (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  sku text NOT NULL,
  product_id text,
  product_name text,
  moved_on date NOT NULL,
  ref_type text,
  ref_id text,
  qty_in numeric(18,4) NOT NULL DEFAULT 0,
  qty_out numeric(18,4) NOT NULL DEFAULT 0,
  warehouse_id text,
  room text,
  bay text,
  col text,
  shelf text,
  sale_price numeric(18,4),
  note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id),
  CHECK (qty_in >= 0 AND qty_out >= 0),
  CHECK (NOT (qty_in = 0 AND qty_out = 0)),
  CHECK (deleted_at IS NULL),
  FOREIGN KEY (workspace_id, product_id)
    REFERENCES public.erp_products (workspace_id, id) ON DELETE SET NULL,
  FOREIGN KEY (workspace_id, warehouse_id)
    REFERENCES public.erp_warehouses (workspace_id, id) ON DELETE SET NULL
);

CREATE INDEX erp_stock_movements_sku_idx
  ON public.erp_stock_movements (workspace_id, sku);
CREATE INDEX erp_stock_movements_product_fk_idx
  ON public.erp_stock_movements (workspace_id, product_id);
CREATE INDEX erp_stock_movements_warehouse_fk_idx
  ON public.erp_stock_movements (workspace_id, warehouse_id);
CREATE INDEX erp_stock_movements_ref_idx
  ON public.erp_stock_movements (workspace_id, ref_type, ref_id);
CREATE INDEX erp_stock_movements_date_idx
  ON public.erp_stock_movements (workspace_id, moved_on);

COMMENT ON TABLE public.erp_stock_movements IS
  'KV erp_stock_movements_v1. Writes via RPC only. AFTER INSERT applies to erp_stock_balances via erp_stock_applied_movements. Hard-delete forbidden.';

-- KV: erp_sales_stock_holds_v1 (POS carts; discount prefix POSDISC-)
CREATE TABLE public.erp_stock_holds (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  session_id text NOT NULL,
  line_id text,
  sku text NOT NULL,
  product_name text,
  qty numeric(18,4) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id)
);

CREATE INDEX erp_stock_holds_sku_idx
  ON public.erp_stock_holds (workspace_id, sku);
CREATE INDEX erp_stock_holds_session_idx
  ON public.erp_stock_holds (workspace_id, session_id);

COMMENT ON TABLE public.erp_stock_holds IS
  'KV erp_sales_stock_holds_v1. POS cart holds; session_id POSDISC-* = extra-discount holds (currently the synced subset).';

-- KV: erp_goods_receipts_v1
CREATE TABLE public.erp_goods_receipts (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  status text,
  received_on date,
  warehouse_name text,
  purchase_invoice_id text,
  warehouse_manager text,
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id)
);

COMMENT ON TABLE public.erp_goods_receipts IS
  'KV erp_goods_receipts_v1. extra = employees[], invoiceVoucherId, purchaseInvoiceRef.';

CREATE TABLE public.erp_goods_receipt_lines (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  receipt_id text NOT NULL,
  sku text,
  qty numeric(18,4) NOT NULL DEFAULT 0,
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id),
  FOREIGN KEY (workspace_id, receipt_id)
    REFERENCES public.erp_goods_receipts (workspace_id, id) ON DELETE CASCADE
);

CREATE INDEX erp_goods_receipt_lines_receipt_fk_idx
  ON public.erp_goods_receipt_lines (workspace_id, receipt_id);

COMMENT ON TABLE public.erp_goods_receipt_lines IS
  'KV erp_goods_receipts_v1.lines[]. extra = allocations[], name, unit, invoiceQty, productId.';

-- KV: erp_receipts_v1
CREATE TABLE public.erp_receipts (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  doc_date date,
  status text,
  supplier_id text,
  warehouse text,
  room text,
  bay text,
  col text,
  shelf text,
  purchase_invoice_ref text,
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id),
  FOREIGN KEY (workspace_id, supplier_id)
    REFERENCES public.erp_parties (workspace_id, id) ON DELETE SET NULL
);

CREATE INDEX erp_receipts_supplier_fk_idx
  ON public.erp_receipts (workspace_id, supplier_id);

COMMENT ON TABLE public.erp_receipts IS
  'KV erp_receipts_v1. extra = countryOfOrigin, serialRef, productId, qty, receivedBy, warehouseManager.';

-- KV: erp_transfers_v1
CREATE TABLE public.erp_transfers (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  doc_date date,
  sku text,
  qty numeric(18,4) NOT NULL DEFAULT 0,
  from_warehouse text,
  from_room text,
  from_bay text,
  from_col text,
  from_shelf text,
  to_warehouse text,
  to_room text,
  to_bay text,
  to_col text,
  to_shelf text,
  by text,
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id)
);

CREATE INDEX erp_transfers_sku_idx
  ON public.erp_transfers (workspace_id, sku);

COMMENT ON TABLE public.erp_transfers IS
  'KV erp_transfers_v1. extra = item, permitStatus, transferOrderId, handedBy/receivedBy employee ids.';

-- KV: erp_dispatch_v1 (empty in prod)
CREATE TABLE public.erp_dispatch (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id)
);

COMMENT ON TABLE public.erp_dispatch IS
  'KV erp_dispatch_v1 — module exists, currently empty in production.';

-- KV: erp_serials_v1 (empty; serials redirected to inventory)
CREATE TABLE public.erp_serials (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id)
);

COMMENT ON TABLE public.erp_serials IS
  'KV erp_serials_v1 — empty; module redirected to inventory. extra = chassisNo, motorNo, batteryExpiry, product, status.';

-- KV: erp_warehouse_layouts_v1 (slotting geometry is genuinely flexible JSONB)
CREATE TABLE public.erp_warehouse_layouts (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  warehouse_id text,
  name text,
  dims jsonb NOT NULL DEFAULT '{}'::jsonb,
  racks jsonb NOT NULL DEFAULT '[]'::jsonb,
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id),
  FOREIGN KEY (workspace_id, warehouse_id)
    REFERENCES public.erp_warehouses (workspace_id, id) ON DELETE SET NULL
);

CREATE INDEX erp_warehouse_layouts_warehouse_fk_idx
  ON public.erp_warehouse_layouts (workspace_id, warehouse_id);

COMMENT ON TABLE public.erp_warehouse_layouts IS
  'KV erp_warehouse_layouts_v1. dims/racks/doors/zones/obstacles stay JSONB (CAD-ish geometry).';

-- KV: erp_product_locations_v1
CREATE TABLE public.erp_product_locations (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  layout_id text,
  product_id text,
  sku text,
  bin_id text,
  qty numeric(18,4) NOT NULL DEFAULT 0,
  reason text,
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id),
  FOREIGN KEY (workspace_id, layout_id)
    REFERENCES public.erp_warehouse_layouts (workspace_id, id) ON DELETE SET NULL,
  FOREIGN KEY (workspace_id, product_id)
    REFERENCES public.erp_products (workspace_id, id) ON DELETE SET NULL
);

CREATE INDEX erp_product_locations_layout_fk_idx
  ON public.erp_product_locations (workspace_id, layout_id);
CREATE INDEX erp_product_locations_product_fk_idx
  ON public.erp_product_locations (workspace_id, product_id);
CREATE INDEX erp_product_locations_sku_idx
  ON public.erp_product_locations (workspace_id, sku);

COMMENT ON TABLE public.erp_product_locations IS
  'KV erp_product_locations_v1. Placement. erp_location_history_v1 stays in extra or a later table.';

-- KV: erp_slotting_plans_v1
CREATE TABLE public.erp_slotting_plans (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  layout_id text,
  status text,
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id),
  FOREIGN KEY (workspace_id, layout_id)
    REFERENCES public.erp_warehouse_layouts (workspace_id, id) ON DELETE SET NULL
);

CREATE INDEX erp_slotting_plans_layout_fk_idx
  ON public.erp_slotting_plans (workspace_id, layout_id);

COMMENT ON TABLE public.erp_slotting_plans IS
  'KV erp_slotting_plans_v1. extra = mode, score, placements. erp_slotting_rules_v1 empty — keep in extra if needed.';

-- -----------------------------------------------------------------------------
-- 3.E SALES / POS / PURCHASE
-- -----------------------------------------------------------------------------

-- KV: erp_sales_invoice_rows_v1 + erp_pos_invoice_rows_v1 + erp_quotes_v1 + erp_pending_sales_v1
-- Commercial duplicates erp_sales_invoices_v1 collapse here.
CREATE TABLE public.erp_invoices (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  channel text NOT NULL CHECK (channel IN ('sales', 'pos')),
  doc_kind text NOT NULL DEFAULT 'invoice' CHECK (doc_kind IN ('invoice', 'quote', 'pending')),
  party_id text,
  party_name text,
  type text,
  doc_date date,
  status text,
  confirmed boolean NOT NULL DEFAULT false,
  subtotal numeric(18,4) NOT NULL DEFAULT 0,
  discount numeric(18,4) NOT NULL DEFAULT 0,
  discount_pct numeric(18,4),
  tax numeric(18,4) NOT NULL DEFAULT 0,
  total numeric(18,4) NOT NULL DEFAULT 0,
  amount_display text,
  paid_amount numeric(18,4) NOT NULL DEFAULT 0,
  credit_amount numeric(18,4) NOT NULL DEFAULT 0,
  overpay_amount numeric(18,4) NOT NULL DEFAULT 0,
  payment_method text,
  tendered_amount numeric(18,4),
  change_amount numeric(18,4),
  salesperson text,
  branch text,
  warehouse text,
  preparation_status text,
  preparation_task_id text,
  is_return boolean NOT NULL DEFAULT false,
  original_invoice_id text,
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id),
  CHECK (deleted_at IS NULL OR confirmed = false),
  FOREIGN KEY (workspace_id, party_id)
    REFERENCES public.erp_parties (workspace_id, id) ON DELETE SET NULL,
  FOREIGN KEY (workspace_id, original_invoice_id)
    REFERENCES public.erp_invoices (workspace_id, id) ON DELETE SET NULL
);

CREATE INDEX erp_invoices_doc_date_idx
  ON public.erp_invoices (workspace_id, doc_date);
CREATE INDEX erp_invoices_party_fk_idx
  ON public.erp_invoices (workspace_id, party_id);
CREATE INDEX erp_invoices_original_fk_idx
  ON public.erp_invoices (workspace_id, original_invoice_id);
CREATE INDEX erp_invoices_channel_kind_idx
  ON public.erp_invoices (workspace_id, channel, doc_kind);

COMMENT ON TABLE public.erp_invoices IS
  'KV erp_sales_invoice_rows_v1 (channel=sales), erp_pos_invoice_rows_v1 (channel=pos), erp_quotes_v1 (doc_kind=quote), erp_pending_sales_v1 (doc_kind=pending). Commercial erp_sales_invoices_v1 is a duplicate summary — do not create a second table. Confirmed writes via RPC.';

CREATE TABLE public.erp_invoice_lines (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  invoice_id text NOT NULL,
  line_no integer NOT NULL DEFAULT 0,
  product_id text,
  sku text,
  name text,
  qty numeric(18,4) NOT NULL DEFAULT 0,
  unit text,
  unit_price numeric(18,4) NOT NULL DEFAULT 0,
  line_total numeric(18,4) NOT NULL DEFAULT 0,
  discount numeric(18,4) NOT NULL DEFAULT 0,
  cost_price numeric(18,4),
  side text,
  color_id text,
  warehouse text,
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id),
  FOREIGN KEY (workspace_id, invoice_id)
    REFERENCES public.erp_invoices (workspace_id, id) ON DELETE CASCADE,
  FOREIGN KEY (workspace_id, product_id)
    REFERENCES public.erp_products (workspace_id, id) ON DELETE SET NULL
);

CREATE INDEX erp_invoice_lines_invoice_fk_idx
  ON public.erp_invoice_lines (workspace_id, invoice_id);
CREATE INDEX erp_invoice_lines_product_fk_idx
  ON public.erp_invoice_lines (workspace_id, product_id);

COMMENT ON TABLE public.erp_invoice_lines IS
  'KV invoiceItems[]. extra = selectedSalePriceId, note, discountPct, sideKind, colorName, piecesPerUnit.';

-- Quotes are invoices with doc_kind=quote. No erp_quotes table.

-- KV: erp_sales_returns_rows_v1 (+ commercial erp_sales_returns_v1 duplicate)
CREATE TABLE public.erp_sales_returns (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  invoice_id text,
  party_id text,
  sku text,
  qty numeric(18,4) NOT NULL DEFAULT 0,
  amount numeric(18,4) NOT NULL DEFAULT 0,
  reason text,
  status text,
  doc_date date,
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id),
  FOREIGN KEY (workspace_id, invoice_id)
    REFERENCES public.erp_invoices (workspace_id, id) ON DELETE SET NULL,
  FOREIGN KEY (workspace_id, party_id)
    REFERENCES public.erp_parties (workspace_id, id) ON DELETE SET NULL
);

CREATE INDEX erp_sales_returns_invoice_fk_idx
  ON public.erp_sales_returns (workspace_id, invoice_id);
CREATE INDEX erp_sales_returns_party_fk_idx
  ON public.erp_sales_returns (workspace_id, party_id);

COMMENT ON TABLE public.erp_sales_returns IS
  'KV erp_sales_returns_rows_v1. Commercial erp_sales_returns_v1 is a duplicate summary.';

-- KV: erp_purchase_invoice_rows_v1 (commercial erp_purchase_invoices_v1 duplicate)
CREATE TABLE public.erp_purchase_invoices (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  supplier_id text,
  supplier_name text,
  doc_date date,
  currency text,
  exchange_rate numeric(18,4),
  amount_foreign numeric(18,4),
  subtotal_egp numeric(18,4) NOT NULL DEFAULT 0,
  discount numeric(18,4) NOT NULL DEFAULT 0,
  tax numeric(18,4) NOT NULL DEFAULT 0,
  amount_egp numeric(18,4) NOT NULL DEFAULT 0,
  shipping_type text,
  status text,
  paid_amount numeric(18,4) NOT NULL DEFAULT 0,
  confirmed boolean NOT NULL DEFAULT false,
  invoice_kind text,
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id),
  CHECK (deleted_at IS NULL OR confirmed = false),
  FOREIGN KEY (workspace_id, supplier_id)
    REFERENCES public.erp_parties (workspace_id, id) ON DELETE SET NULL
);

CREATE INDEX erp_purchase_invoices_supplier_fk_idx
  ON public.erp_purchase_invoices (workspace_id, supplier_id);
CREATE INDEX erp_purchase_invoices_doc_date_idx
  ON public.erp_purchase_invoices (workspace_id, doc_date);

COMMENT ON TABLE public.erp_purchase_invoices IS
  'KV erp_purchase_invoice_rows_v1. extra = supplierIds[], statement, branchId, mapsUrl, discountEGP. Confirmed writes via RPC.';

CREATE TABLE public.erp_purchase_invoice_lines (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  invoice_id text NOT NULL,
  product_id text,
  sku text,
  name text,
  qty numeric(18,4) NOT NULL DEFAULT 0,
  unit_price numeric(18,4) NOT NULL DEFAULT 0,
  warehouse_id text,
  room text,
  bay text,
  col text,
  shelf text,
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id),
  FOREIGN KEY (workspace_id, invoice_id)
    REFERENCES public.erp_purchase_invoices (workspace_id, id) ON DELETE CASCADE,
  FOREIGN KEY (workspace_id, product_id)
    REFERENCES public.erp_products (workspace_id, id) ON DELETE SET NULL,
  FOREIGN KEY (workspace_id, warehouse_id)
    REFERENCES public.erp_warehouses (workspace_id, id) ON DELETE SET NULL
);

CREATE INDEX erp_purchase_invoice_lines_invoice_fk_idx
  ON public.erp_purchase_invoice_lines (workspace_id, invoice_id);
CREATE INDEX erp_purchase_invoice_lines_product_fk_idx
  ON public.erp_purchase_invoice_lines (workspace_id, product_id);
CREATE INDEX erp_purchase_invoice_lines_warehouse_fk_idx
  ON public.erp_purchase_invoice_lines (workspace_id, warehouse_id);

COMMENT ON TABLE public.erp_purchase_invoice_lines IS
  'KV purchase items[]. extra ONLY for duplicated product-master fields (saleUnits, prices, imageUrl, comboLines, brandLinks). Do not normalize those as products on the line.';

-- KV: erp_purchase_returns_rows_v1 (empty)
CREATE TABLE public.erp_purchase_returns (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id)
);

COMMENT ON TABLE public.erp_purchase_returns IS
  'KV erp_purchase_returns_rows_v1 — currently empty. extra = invoiceId, supplier, items[], amount.';

-- KV: erp_pos_discount_requests_v1 (empty)
CREATE TABLE public.erp_pos_discount_requests (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  status text,
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id)
);

COMMENT ON TABLE public.erp_pos_discount_requests IS
  'KV erp_pos_discount_requests_v1. extra = invoice, items, customer, holdSessionId, discount, requestedBy.';

-- Thin import/finance docs matching KV fields in extra
CREATE TABLE public.erp_shipments (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id)
);
COMMENT ON TABLE public.erp_shipments IS 'KV erp_shipments_v1.';

CREATE TABLE public.erp_customs (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id)
);
COMMENT ON TABLE public.erp_customs IS 'KV erp_customs_v1 — empty in production.';

CREATE TABLE public.erp_lcs (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id)
);
COMMENT ON TABLE public.erp_lcs IS 'KV erp_lcs_v1 — letters of credit, empty in production.';

CREATE TABLE public.erp_landed_costs (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id)
);
COMMENT ON TABLE public.erp_landed_costs IS 'KV erp_landed_cost_calcs_v1 — empty in production.';

-- KV: erp_promissory_notes_v1
CREATE TABLE public.erp_promissory_notes (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  number text,
  party_id text,
  party_kind text,
  amount numeric(18,4) NOT NULL DEFAULT 0,
  collected_amount numeric(18,4) NOT NULL DEFAULT 0,
  issue_date date,
  due_date date,
  status text,
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id),
  FOREIGN KEY (workspace_id, party_id)
    REFERENCES public.erp_parties (workspace_id, id) ON DELETE SET NULL
);

CREATE INDEX erp_promissory_notes_party_fk_idx
  ON public.erp_promissory_notes (workspace_id, party_id);

COMMENT ON TABLE public.erp_promissory_notes IS
  'KV erp_promissory_notes_v1. extra = guarantor, invoiceId, bankName, collectionChannel, notes.';

-- KV: erp_installments_v1 (sales installment docs — distinct from payment plans)
CREATE TABLE public.erp_installments (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id)
);

COMMENT ON TABLE public.erp_installments IS
  'KV erp_installments_v1 (sales installment plans). Distinct from erp_payment_plans.';

-- KV: erp_checks_v1 (empty)
CREATE TABLE public.erp_checks (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id)
);

COMMENT ON TABLE public.erp_checks IS
  'KV erp_checks_v1 — empty in production.';

ALTER TABLE public.erp_goods_receipts
  ADD CONSTRAINT erp_goods_receipts_pinv_fk
  FOREIGN KEY (workspace_id, purchase_invoice_id)
  REFERENCES public.erp_purchase_invoices (workspace_id, id)
  ON DELETE SET NULL;

CREATE INDEX erp_goods_receipts_pinv_fk_idx
  ON public.erp_goods_receipts (workspace_id, purchase_invoice_id);

-- -----------------------------------------------------------------------------
-- 3.F FINANCE
-- -----------------------------------------------------------------------------

-- KV: erp_journal_entries_v3
CREATE TABLE public.erp_journal_entries (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  entry_date date NOT NULL,
  description text,
  reference text,
  reference_type text,
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'in_review', 'approved', 'posted')),
  party_type text,
  party_id text,
  party_name text,
  currency text,
  exchange_rate numeric(18,4),
  cost_center text,
  created_by text,
  posted_by text,
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id),
  CHECK (deleted_at IS NULL OR status <> 'posted'),
  FOREIGN KEY (workspace_id, party_id)
    REFERENCES public.erp_parties (workspace_id, id) ON DELETE SET NULL
);

CREATE INDEX erp_journal_entries_date_idx
  ON public.erp_journal_entries (workspace_id, entry_date);
CREATE INDEX erp_journal_entries_party_fk_idx
  ON public.erp_journal_entries (workspace_id, party_id);
CREATE INDEX erp_journal_entries_ref_idx
  ON public.erp_journal_entries (workspace_id, reference_type, reference);

COMMENT ON TABLE public.erp_journal_entries IS
  'KV erp_journal_entries_v3. Posted rows cannot be deleted (CHECK + BEFORE DELETE). extra = reviewedBy, approvedBy.';

CREATE TABLE public.erp_journal_lines (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  entry_id text NOT NULL,
  line_no integer NOT NULL DEFAULT 0,
  account_code text NOT NULL,
  account_name text,
  debit numeric(18,4) NOT NULL DEFAULT 0,
  credit numeric(18,4) NOT NULL DEFAULT 0,
  description text,
  cost_center text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, id),
  CHECK (debit >= 0 AND credit >= 0),
  CHECK (NOT (debit > 0 AND credit > 0)),
  FOREIGN KEY (workspace_id, entry_id)
    REFERENCES public.erp_journal_entries (workspace_id, id) ON DELETE CASCADE,
  FOREIGN KEY (workspace_id, account_code)
    REFERENCES public.chart_of_accounts (workspace_id, code) ON DELETE RESTRICT
);

CREATE INDEX erp_journal_lines_entry_fk_idx
  ON public.erp_journal_lines (workspace_id, entry_id);
CREATE INDEX erp_journal_lines_account_fk_idx
  ON public.erp_journal_lines (workspace_id, account_code);

COMMENT ON TABLE public.erp_journal_lines IS
  'KV JournalEntry.lines[]. Account FK is chart_of_accounts (workspace_id, code).';

-- KV: erp_treasury_transactions_v1
CREATE TABLE public.erp_treasury_transactions (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  tx_type text,
  description text,
  amount numeric(18,4) NOT NULL DEFAULT 0,
  tx_date date,
  pay_via text CHECK (pay_via IN ('cash', 'bank')),
  created_by text,
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id)
);

CREATE INDEX erp_treasury_transactions_date_idx
  ON public.erp_treasury_transactions (workspace_id, tx_date);

COMMENT ON TABLE public.erp_treasury_transactions IS
  'KV erp_treasury_transactions_v1. Live amount is often a formatted string ("1,000 ج.م") — store numeric here.';

-- KV: erp_expenses_v1 (empty)
CREATE TABLE public.erp_expenses (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id)
);

COMMENT ON TABLE public.erp_expenses IS
  'KV erp_expenses_v1 — empty in production.';

-- KV: erp_payment_plans_v1
CREATE TABLE public.erp_payment_plans (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  party_id text,
  party_kind text,
  total_amount numeric(18,4) NOT NULL DEFAULT 0,
  start_date date,
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id),
  FOREIGN KEY (workspace_id, party_id)
    REFERENCES public.erp_parties (workspace_id, id) ON DELETE SET NULL
);

CREATE INDEX erp_payment_plans_party_fk_idx
  ON public.erp_payment_plans (workspace_id, party_id);

COMMENT ON TABLE public.erp_payment_plans IS
  'KV erp_payment_plans_v1. extra = partyName, invoiceId, invoiceKind, openAccount, notes.';

CREATE TABLE public.erp_payment_plan_installments (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  plan_id text NOT NULL,
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id),
  FOREIGN KEY (workspace_id, plan_id)
    REFERENCES public.erp_payment_plans (workspace_id, id) ON DELETE CASCADE
);

CREATE INDEX erp_payment_plan_installments_plan_fk_idx
  ON public.erp_payment_plan_installments (workspace_id, plan_id);

COMMENT ON TABLE public.erp_payment_plan_installments IS
  'KV PaymentPlan.installments[]. extra = dueDate, amount, paidAmount, status, journalRef.';

-- KV: erp_accounting_audit_v1
CREATE TABLE public.erp_accounting_audit (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  at timestamptz NOT NULL DEFAULT now(),
  by text,
  action text,
  entity text,
  entity_id text,
  after jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, id)
);

CREATE INDEX erp_accounting_audit_at_idx
  ON public.erp_accounting_audit (workspace_id, at DESC);

COMMENT ON TABLE public.erp_accounting_audit IS
  'KV erp_accounting_audit_v1 (307 rows live). Append-only.';

-- KV: erp_ops_audit_v1
CREATE TABLE public.erp_ops_audit (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  at timestamptz NOT NULL DEFAULT now(),
  by text,
  action text,
  module text,
  summary text,
  record_id text,
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, id)
);

CREATE INDEX erp_ops_audit_at_idx
  ON public.erp_ops_audit (workspace_id, at DESC);

COMMENT ON TABLE public.erp_ops_audit IS
  'KV erp_ops_audit_v1. extra = before/after.';

-- KV: erp_accounting_closings_v1
CREATE TABLE public.erp_period_closings (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  close_date date NOT NULL,
  close_type text,
  balances jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id)
);

CREATE INDEX erp_period_closings_date_idx
  ON public.erp_period_closings (workspace_id, close_date);

COMMENT ON TABLE public.erp_period_closings IS
  'KV erp_accounting_closings_v1. Period lock for erp_post_journal.';

-- KV: erp_accounting_governance_v2
CREATE TABLE public.erp_accounting_governance (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  vat_rate numeric(18,4),
  base_currency text,
  settings jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id)
);

COMMENT ON TABLE public.erp_accounting_governance IS
  'KV erp_accounting_governance_v2. One row per workspace. settings = enabledCurrencies, operationMap, costCenters, roleWorkflow. Live VAT builders force 0.';

-- KV: erp_currency_rates_v1
CREATE TABLE public.erp_currency_rates (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  code text NOT NULL,
  name text,
  buy numeric(18,4),
  sell numeric(18,4),
  central numeric(18,4),
  last_update date,
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, code)
);

COMMENT ON TABLE public.erp_currency_rates IS
  'KV erp_currency_rates_v1. extra = nameEn, symbol, change.';

-- -----------------------------------------------------------------------------
-- 3.G HR
-- -----------------------------------------------------------------------------

-- KV: erp_departments_v1
CREATE TABLE public.erp_departments (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  parent_id text,
  name text NOT NULL,
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id),
  FOREIGN KEY (workspace_id, parent_id)
    REFERENCES public.erp_departments (workspace_id, id) ON DELETE SET NULL
);

CREATE INDEX erp_departments_parent_fk_idx
  ON public.erp_departments (workspace_id, parent_id);

COMMENT ON TABLE public.erp_departments IS
  'KV erp_departments_v1. extra = responsibilities.';

-- KV: erp_employees_v1 (auth source for erp-access)
CREATE TABLE public.erp_employees (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  name text NOT NULL,
  department_id text,
  position text,
  status text,
  join_date date,
  contract_end date,
  salary_amount numeric(18,4),
  salary_code text,
  short_name text,
  login_email text,
  login_password_hash text,
  activity_branch_id text,
  primary_work_location_id text,
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id),
  FOREIGN KEY (workspace_id, department_id)
    REFERENCES public.erp_departments (workspace_id, id) ON DELETE SET NULL,
  FOREIGN KEY (workspace_id, activity_branch_id)
    REFERENCES public.erp_activity_branches (workspace_id, id) ON DELETE SET NULL
);

CREATE INDEX erp_employees_department_fk_idx
  ON public.erp_employees (workspace_id, department_id);
CREATE INDEX erp_employees_branch_fk_idx
  ON public.erp_employees (workspace_id, activity_branch_id);
CREATE INDEX erp_employees_location_idx
  ON public.erp_employees (workspace_id, primary_work_location_id);

COMMENT ON TABLE public.erp_employees IS
  'KV erp_employees_v1. Password-hash source for erp-access. extra = family, overtime settings, custom fields, work_location_ids[], phones, bank, nationalId. Do not select login_password_hash from the Data API if a column grant can be avoided — keep in extra until edge-only view.';

-- KV: erp_attendance_v2
CREATE TABLE public.erp_attendance (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  employee_id text NOT NULL,
  session_date date NOT NULL,
  status text,
  check_in text,
  check_out text,
  work_location_id text,
  locations jsonb NOT NULL DEFAULT '{}'::jsonb,
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id),
  FOREIGN KEY (workspace_id, employee_id)
    REFERENCES public.erp_employees (workspace_id, id) ON DELETE CASCADE
);

CREATE INDEX erp_attendance_emp_date_idx
  ON public.erp_attendance (workspace_id, employee_id, session_date);
CREATE INDEX erp_attendance_date_idx
  ON public.erp_attendance (workspace_id, session_date);
CREATE INDEX erp_attendance_location_idx
  ON public.erp_attendance (workspace_id, work_location_id);

COMMENT ON TABLE public.erp_attendance IS
  'KV erp_attendance_v2. locations jsonb = checkInLocation/checkOutLocation. extra = breaks[], shiftId, holidayDouble, checkInAt. Employee JWT may write via erp_punch_attendance.';

-- KV: erp_attendance_presence_v1
CREATE TABLE public.erp_attendance_presence (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  employee_id text NOT NULL,
  session_id text,
  heartbeat_at timestamptz NOT NULL DEFAULT now(),
  work_location_id text,
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id),
  FOREIGN KEY (workspace_id, employee_id)
    REFERENCES public.erp_employees (workspace_id, id) ON DELETE CASCADE
);

CREATE INDEX erp_attendance_presence_emp_fk_idx
  ON public.erp_attendance_presence (workspace_id, employee_id);

COMMENT ON TABLE public.erp_attendance_presence IS
  'KV erp_attendance_presence_v1. Employee-allowed. extra = name, heartbeatAtMs.';

-- KV: erp_hr_leave_types_v1
CREATE TABLE public.erp_leave_types (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  name text NOT NULL,
  kind text,
  active boolean NOT NULL DEFAULT true,
  deducts_pay boolean NOT NULL DEFAULT false,
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id)
);

COMMENT ON TABLE public.erp_leave_types IS
  'KV erp_hr_leave_types_v1. extra = defaultUnits, employeeVisible, notes.';

-- KV: erp_leaves_v1
CREATE TABLE public.erp_leaves (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  employee_id text NOT NULL,
  type text,
  status text,
  from_date date,
  to_date date,
  days numeric(18,4),
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id),
  FOREIGN KEY (workspace_id, employee_id)
    REFERENCES public.erp_employees (workspace_id, id) ON DELETE CASCADE
);

CREATE INDEX erp_leaves_employee_fk_idx
  ON public.erp_leaves (workspace_id, employee_id);

COMMENT ON TABLE public.erp_leaves IS
  'KV erp_leaves_v1. extra = reason, payType, hours, fromTime/toTime, category, shiftId, workLocationIds.';

-- KV: erp_hr_shifts_v1
CREATE TABLE public.erp_shifts (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  name text NOT NULL,
  start_time text,
  end_time text,
  split jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id)
);

COMMENT ON TABLE public.erp_shifts IS
  'KV erp_hr_shifts_v1. split jsonb = {split, startTime2, endTime2}.';

-- KV: erp_hr_work_locations_v1
CREATE TABLE public.erp_work_locations (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  name text NOT NULL,
  kind text,
  lat text,
  lng text,
  radius_meters integer,
  activity_branch_id text,
  single_punch boolean,
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id),
  FOREIGN KEY (workspace_id, activity_branch_id)
    REFERENCES public.erp_activity_branches (workspace_id, id) ON DELETE SET NULL
);

CREATE INDEX erp_work_locations_branch_fk_idx
  ON public.erp_work_locations (workspace_id, activity_branch_id);

COMMENT ON TABLE public.erp_work_locations IS
  'KV erp_hr_work_locations_v1. extra = address, warehouseId, departmentId, notes. lat/lng stored as text matching the KV shape.';

ALTER TABLE public.erp_employees
  ADD CONSTRAINT erp_employees_primary_loc_fk
  FOREIGN KEY (workspace_id, primary_work_location_id)
  REFERENCES public.erp_work_locations (workspace_id, id)
  ON DELETE SET NULL;

ALTER TABLE public.erp_attendance
  ADD CONSTRAINT erp_attendance_location_fk
  FOREIGN KEY (workspace_id, work_location_id)
  REFERENCES public.erp_work_locations (workspace_id, id)
  ON DELETE SET NULL;

ALTER TABLE public.erp_attendance_presence
  ADD CONSTRAINT erp_attendance_presence_location_fk
  FOREIGN KEY (workspace_id, work_location_id)
  REFERENCES public.erp_work_locations (workspace_id, id)
  ON DELETE SET NULL;

-- KV: erp_hr_policy_v1
CREATE TABLE public.erp_hr_policy (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  settings jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id)
);

COMMENT ON TABLE public.erp_hr_policy IS
  'KV erp_hr_policy_v1. settings includes company_holidays, holidaySalaryMultiplier, weeklyPermissionHours.';

-- KV: erp_hr_staff_accounts_v1
CREATE TABLE public.erp_hr_staff_accounts (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  name text NOT NULL,
  login_email text,
  login_password_hash text,
  permissions jsonb NOT NULL DEFAULT '{}'::jsonb,
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id)
);

COMMENT ON TABLE public.erp_hr_staff_accounts IS
  'KV erp_hr_staff_accounts_v1. extra = accessScope. Passwords for erp-access — not for the browser.';

-- KV: erp_hr_task_categories_v1
CREATE TABLE public.erp_hr_task_categories (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  parent_id text,
  name text NOT NULL,
  behavior text,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id),
  FOREIGN KEY (workspace_id, parent_id)
    REFERENCES public.erp_hr_task_categories (workspace_id, id) ON DELETE SET NULL
);

CREATE INDEX erp_hr_task_categories_parent_fk_idx
  ON public.erp_hr_task_categories (workspace_id, parent_id);

COMMENT ON TABLE public.erp_hr_task_categories IS
  'KV erp_hr_task_categories_v1. behavior = general|warehouse_transfer|invoice_prep|delivery.';

-- KV: erp_hr_tasks_v1
CREATE TABLE public.erp_hr_tasks (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  title text,
  status text,
  assignee_id text,
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id),
  FOREIGN KEY (workspace_id, assignee_id)
    REFERENCES public.erp_employees (workspace_id, id) ON DELETE SET NULL
);

CREATE INDEX erp_hr_tasks_assignee_fk_idx
  ON public.erp_hr_tasks (workspace_id, assignee_id);

COMMENT ON TABLE public.erp_hr_tasks IS
  'KV erp_hr_tasks_v1. assignee_id is KV assigneeId (RLS). extra = members[], checklist, invoicePrep, transferLines, arrivals, approval.';

-- KV: erp_hr_kpi_reviews_v1
CREATE TABLE public.erp_hr_kpi_reviews (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  employee_id text,
  period_key text,
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id),
  FOREIGN KEY (workspace_id, employee_id)
    REFERENCES public.erp_employees (workspace_id, id) ON DELETE CASCADE
);

CREATE INDEX erp_hr_kpi_reviews_emp_fk_idx
  ON public.erp_hr_kpi_reviews (workspace_id, employee_id);

COMMENT ON TABLE public.erp_hr_kpi_reviews IS
  'KV erp_hr_kpi_reviews_v1. extra = scores, cuts, taskBonus.';

-- KV: erp_portal_logins_v1 (empty)
CREATE TABLE public.erp_portal_logins (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id)
);

COMMENT ON TABLE public.erp_portal_logins IS
  'KV erp_portal_logins_v1 — empty. extra = employeeId, loginEmail, loginPasswordHash. Used by erp-access.';

-- -----------------------------------------------------------------------------
-- 3.H PAYROLL (bounded — do not dump 22k sync log as business facts)
-- -----------------------------------------------------------------------------

-- KV: erp_payroll_runs_v1 (object keyed by period) + erp_payroll_v1 lines
CREATE TABLE public.erp_payroll_runs (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  period_key text NOT NULL,
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id),
  UNIQUE (workspace_id, period_key)
);

COMMENT ON TABLE public.erp_payroll_runs IS
  'KV erp_payroll_runs_v1. extra = status, settingsSnapshot, audit[], journalRef, paidAt. Do not store google live grid here.';

CREATE TABLE public.erp_payroll_lines (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  run_id text NOT NULL,
  employee_id text,
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id),
  FOREIGN KEY (workspace_id, run_id)
    REFERENCES public.erp_payroll_runs (workspace_id, id) ON DELETE CASCADE,
  FOREIGN KEY (workspace_id, employee_id)
    REFERENCES public.erp_employees (workspace_id, id) ON DELETE SET NULL
);

CREATE INDEX erp_payroll_lines_run_fk_idx
  ON public.erp_payroll_lines (workspace_id, run_id);
CREATE INDEX erp_payroll_lines_emp_fk_idx
  ON public.erp_payroll_lines (workspace_id, employee_id);

COMMENT ON TABLE public.erp_payroll_lines IS
  'KV erp_payroll_v1 / google live rows. extra = PayrollStoredRow fields (do not expand 50+ sheet columns).';

-- KV: erp_payroll_debts_v1
CREATE TABLE public.erp_payroll_debts (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id)
);

COMMENT ON TABLE public.erp_payroll_debts IS
  'KV erp_payroll_debts_v1.';

-- KV: erp_payroll_advance_requests_v1
CREATE TABLE public.erp_payroll_advances (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id)
);

COMMENT ON TABLE public.erp_payroll_advances IS
  'KV erp_payroll_advance_requests_v1.';

-- KV: erp_payroll_custom_items_v1
CREATE TABLE public.erp_payroll_custom_items (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id)
);

COMMENT ON TABLE public.erp_payroll_custom_items IS
  'KV erp_payroll_custom_items_v1.';

-- KV: erp_google_payroll_settings_v1 (WITHOUT tokens — tokens stay google_oauth_tokens)
CREATE TABLE public.erp_google_payroll_settings (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id)
);

COMMENT ON TABLE public.erp_google_payroll_settings IS
  'KV erp_google_payroll_settings_v1 connection flags WITHOUT tokens. Refresh tokens remain google_oauth_tokens (no-client).';

-- KV: erp_google_payroll_snapshots_v1
CREATE TABLE public.erp_google_payroll_snapshots (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  period_key text,
  at timestamptz,
  reason text,
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id)
);

CREATE INDEX erp_google_payroll_snapshots_period_idx
  ON public.erp_google_payroll_snapshots (workspace_id, period_key);

COMMENT ON TABLE public.erp_google_payroll_snapshots IS
  'KV erp_google_payroll_snapshots_v1. extra = rows, totals, spreadsheetId. Large; bound retention later.';

-- KV: erp_payroll_sync_log_v1 (22,901 rows / ~46% of KV)
CREATE TABLE public.erp_payroll_sync_events (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  at timestamptz NOT NULL DEFAULT now(),
  period_key text,
  action text,
  source text,
  detail text,
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, id)
);

CREATE INDEX erp_payroll_sync_events_at_idx
  ON public.erp_payroll_sync_events (workspace_id, at DESC);

COMMENT ON TABLE public.erp_payroll_sync_events IS
  'KV erp_payroll_sync_log_v1. DATA MIGRATION: copy only last N days (e.g. 14) of the 22901-row log. Do not import the full diary. Retention: drop rows older than N days.';

-- -----------------------------------------------------------------------------
-- 3.I OPS / LEGAL / CONTAINERS / PREFS
-- -----------------------------------------------------------------------------

-- KV: erp_notifications_v1
CREATE TABLE public.erp_notifications (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  type text,
  title text,
  message text,
  read boolean NOT NULL DEFAULT false,
  at timestamptz,
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id)
);

CREATE INDEX erp_notifications_at_idx
  ON public.erp_notifications (workspace_id, at DESC);

COMMENT ON TABLE public.erp_notifications IS
  'KV erp_notifications_v1 (758 live). Bound growth with retention later.';

-- KV: erp_company_profile_v1
CREATE TABLE public.erp_company_profile (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id)
);

COMMENT ON TABLE public.erp_company_profile IS
  'KV erp_company_profile_v1. extra = nameAr, nameEn, phone, email, address, taxNumber, logoUrl.';

CREATE TABLE public.erp_legal_cases (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  status text,
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id)
);
COMMENT ON TABLE public.erp_legal_cases IS 'KV erp_legal_cases_v2 — empty.';

CREATE TABLE public.erp_contracts (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  status text,
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id)
);
COMMENT ON TABLE public.erp_contracts IS 'KV erp_contracts_v1 — empty. erp_contract_renewal_alerts_sent is alert dedupe, not a table.';

CREATE TABLE public.erp_complaints (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  status text,
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id)
);
COMMENT ON TABLE public.erp_complaints IS 'KV erp_complaints_v1 — empty.';

CREATE TABLE public.erp_suggestions (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  status text,
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id)
);
COMMENT ON TABLE public.erp_suggestions IS 'KV erp_suggestions_v1 — empty.';

CREATE TABLE public.erp_maintenance_jobs (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  status text,
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id)
);
COMMENT ON TABLE public.erp_maintenance_jobs IS 'KV erp_maintenance_jobs_v2 / erp_maintenance_v1 — empty.';

CREATE TABLE public.erp_assets (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  status text,
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id)
);
COMMENT ON TABLE public.erp_assets IS 'KV erp_assets_v1 — empty.';

CREATE TABLE public.erp_real_estate (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  status text,
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id)
);
COMMENT ON TABLE public.erp_real_estate IS 'KV erp_real_estate_v1 — empty.';

-- KV: erp_container_types_v1
CREATE TABLE public.erp_container_types (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  name text,
  name_en text,
  inner_length_mm numeric(18,4),
  inner_width_mm numeric(18,4),
  inner_height_mm numeric(18,4),
  door_width_mm numeric(18,4),
  door_height_mm numeric(18,4),
  max_gross_weight_kg numeric(18,4),
  max_payload_kg numeric(18,4),
  rated_cbm numeric(18,4),
  is_active boolean NOT NULL DEFAULT true,
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id)
);

COMMENT ON TABLE public.erp_container_types IS
  'KV erp_container_types_v1. Dimensions from ContainerType.';

CREATE TABLE public.erp_container_shipments (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id)
);
COMMENT ON TABLE public.erp_container_shipments IS 'KV erp_container_shipments_v1.';

CREATE TABLE public.erp_container_plans (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  id text NOT NULL,
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id)
);
COMMENT ON TABLE public.erp_container_plans IS 'KV erp_container_plans_v1 — empty.';

-- KV: erp_ai_learning_v1 (local-capable; optional sync)
CREATE TABLE public.erp_ai_learning (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id)
);

COMMENT ON TABLE public.erp_ai_learning IS
  'KV erp_ai_learning_v1. Stays local-capable; this table is optional sync.';

-- KV: erp_mindmap_layout_v1 (UI pref)
CREATE TABLE public.erp_mindmap_layout (
  workspace_id text NOT NULL DEFAULT 'eltemna-group',
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id)
);

COMMENT ON TABLE public.erp_mindmap_layout IS
  'KV erp_mindmap_layout_v1 — UI pref (horizontal/vertical), optional sync.';

-- =============================================================================
-- 4. TRIGGERS
-- =============================================================================

-- 4.1 updated_at on all new tables that have the column
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'erp_activity_branches','erp_warehouses','erp_warehouse_nodes',
    'erp_categories','erp_brands','erp_units','erp_origin_countries',
    'erp_sales_groups','erp_side_kinds','erp_products','erp_product_suppliers',
    'erp_product_sale_units','erp_product_prices','erp_product_components',
    'erp_product_colors','erp_product_branch_stock','erp_media',
    'erp_parties','erp_supplier_groups',
    'erp_stock_lots','erp_stock_movements','erp_stock_holds',
    'erp_goods_receipts','erp_goods_receipt_lines','erp_receipts','erp_transfers',
    'erp_dispatch','erp_serials','erp_product_locations','erp_warehouse_layouts',
    'erp_slotting_plans',
    'erp_invoices','erp_invoice_lines','erp_sales_returns',
    'erp_purchase_invoices','erp_purchase_invoice_lines','erp_purchase_returns',
    'erp_pos_discount_requests','erp_shipments','erp_customs','erp_lcs','erp_landed_costs',
    'erp_promissory_notes','erp_installments','erp_checks',
    'erp_journal_entries','erp_journal_lines','erp_treasury_transactions','erp_expenses',
    'erp_payment_plans','erp_payment_plan_installments',
    'erp_accounting_audit','erp_ops_audit','erp_period_closings',
    'erp_accounting_governance','erp_currency_rates',
    'erp_departments','erp_employees','erp_attendance','erp_attendance_presence',
    'erp_leave_types','erp_leaves','erp_shifts','erp_work_locations','erp_hr_policy',
    'erp_hr_staff_accounts','erp_hr_tasks','erp_hr_task_categories','erp_hr_kpi_reviews',
    'erp_portal_logins',
    'erp_payroll_runs','erp_payroll_lines','erp_payroll_debts','erp_payroll_advances',
    'erp_payroll_custom_items','erp_google_payroll_settings','erp_google_payroll_snapshots',
    'erp_payroll_sync_events',
    'erp_notifications','erp_company_profile',
    'erp_legal_cases','erp_contracts','erp_complaints','erp_suggestions',
    'erp_maintenance_jobs','erp_assets','erp_real_estate',
    'erp_container_types','erp_container_shipments','erp_container_plans',
    'erp_ai_learning','erp_mindmap_layout'
  ] LOOP
    EXECUTE format(
      'CREATE TRIGGER %I BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.erp_set_updated_at()',
      t || '_set_updated_at', t
    );
  END LOOP;
END $$;

-- 4.2 Archival: posted/confirmed/movements cannot be hard-deleted
CREATE TRIGGER erp_stock_movements_no_delete
  BEFORE DELETE ON public.erp_stock_movements
  FOR EACH ROW EXECUTE FUNCTION public.erp_forbid_hard_delete();

CREATE TRIGGER erp_journal_entries_no_delete
  BEFORE DELETE ON public.erp_journal_entries
  FOR EACH ROW EXECUTE FUNCTION public.erp_forbid_delete_posted_journal();

CREATE TRIGGER erp_invoices_no_delete
  BEFORE DELETE ON public.erp_invoices
  FOR EACH ROW EXECUTE FUNCTION public.erp_forbid_delete_confirmed_invoice();

-- Soft-delete masters (hard DELETE forbidden; use deleted_at)
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'erp_activity_branches','erp_warehouses','erp_products','erp_parties',
    'erp_employees','erp_categories','erp_brands','erp_units'
  ] LOOP
    EXECUTE format(
      'CREATE TRIGGER %I BEFORE DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.erp_forbid_hard_delete()',
      t || '_no_delete', t
    );
  END LOOP;
END $$;

-- 4.3 AFTER INSERT on erp_stock_movements → apply to erp_stock_balances
-- Reuses erp_stock_applied_movements so POS checkout can pre-insert applied ids
-- and skip a second deduct (same pattern as 20270101220000).
CREATE OR REPLACE FUNCTION public.erp_stock_movements_apply_row()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  already boolean;
  new_qty numeric(18,4);
BEGIN
  IF NEW.deleted_at IS NOT NULL THEN
    RETURN NEW;
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.erp_stock_applied_movements a
    WHERE a.workspace_id = NEW.workspace_id AND a.movement_id = NEW.id
  ) INTO already;

  IF already THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.erp_stock_balances (workspace_id, sku, qty, side_a, side_b, updated_at)
  VALUES (NEW.workspace_id, NEW.sku, 0, 0, 0, now())
  ON CONFLICT (workspace_id, sku) DO NOTHING;

  UPDATE public.erp_stock_balances b
  SET qty = b.qty + NEW.qty_in - NEW.qty_out,
      updated_at = now()
  WHERE b.workspace_id = NEW.workspace_id AND b.sku = NEW.sku
  RETURNING qty INTO new_qty;

  IF new_qty < 0 THEN
    RAISE EXCEPTION 'INSUFFICIENT_STOCK:%:%:%:%', NEW.sku, new_qty + NEW.qty_out - NEW.qty_in, NEW.qty_out, NEW.product_name
      USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.erp_stock_applied_movements (
    workspace_id, movement_id, sku, qty_in, qty_out, ref_type, ref_id
  ) VALUES (
    NEW.workspace_id, NEW.id, NEW.sku, NEW.qty_in, NEW.qty_out, NEW.ref_type, NEW.ref_id
  )
  ON CONFLICT DO NOTHING;

  RETURN NEW;
END;
$$;

CREATE TRIGGER erp_stock_movements_apply
  AFTER INSERT ON public.erp_stock_movements
  FOR EACH ROW EXECUTE FUNCTION public.erp_stock_movements_apply_row();

-- =============================================================================
-- 5. RLS — enable + FORCE on all new erp_* tenant tables
--    staff (admin/hr): workspace match
--    employee: own attendance, presence, leaves, assigned tasks, chat
--    no anon access
-- =============================================================================

DO $$
DECLARE
  t text;
  staff_tables text[] := ARRAY[
    'erp_activity_branches','erp_warehouses','erp_warehouse_nodes',
    'erp_categories','erp_brands','erp_units','erp_origin_countries',
    'erp_sales_groups','erp_side_kinds','erp_products','erp_product_barcodes',
    'erp_product_suppliers','erp_product_sale_units','erp_product_prices',
    'erp_product_components','erp_product_colors','erp_product_branch_stock','erp_media',
    'erp_parties','erp_supplier_groups',
    'erp_stock_lots','erp_stock_movements','erp_stock_holds',
    'erp_goods_receipts','erp_goods_receipt_lines','erp_receipts','erp_transfers',
    'erp_dispatch','erp_serials','erp_product_locations','erp_warehouse_layouts',
    'erp_slotting_plans',
    'erp_invoices','erp_invoice_lines','erp_sales_returns',
    'erp_purchase_invoices','erp_purchase_invoice_lines','erp_purchase_returns',
    'erp_pos_discount_requests','erp_shipments','erp_customs','erp_lcs','erp_landed_costs',
    'erp_promissory_notes','erp_installments','erp_checks',
    'erp_journal_entries','erp_journal_lines','erp_treasury_transactions','erp_expenses',
    'erp_payment_plans','erp_payment_plan_installments',
    'erp_accounting_audit','erp_ops_audit','erp_period_closings',
    'erp_accounting_governance','erp_currency_rates',
    'erp_departments','erp_employees','erp_attendance','erp_attendance_presence',
    'erp_leave_types','erp_leaves','erp_shifts','erp_work_locations','erp_hr_policy',
    'erp_hr_staff_accounts','erp_hr_tasks','erp_hr_task_categories','erp_hr_kpi_reviews',
    'erp_portal_logins',
    'erp_payroll_runs','erp_payroll_lines','erp_payroll_debts','erp_payroll_advances',
    'erp_payroll_custom_items','erp_google_payroll_settings','erp_google_payroll_snapshots',
    'erp_payroll_sync_events',
    'erp_notifications','erp_company_profile',
    'erp_legal_cases','erp_contracts','erp_complaints','erp_suggestions',
    'erp_maintenance_jobs','erp_assets','erp_real_estate',
    'erp_container_types','erp_container_shipments','erp_container_plans',
    'erp_ai_learning','erp_mindmap_layout'
  ];
BEGIN
  FOREACH t IN ARRAY staff_tables LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_staff_all', t);
    EXECUTE format(
      $p$
      CREATE POLICY %I ON public.%I
        FOR ALL TO authenticated
        USING (
          workspace_id = (SELECT public.erp_current_workspace())
          AND (SELECT public.erp_is_staff())
        )
        WITH CHECK (
          workspace_id = (SELECT public.erp_current_workspace())
          AND (SELECT public.erp_is_staff())
        )
      $p$, t || '_staff_all', t
    );
  END LOOP;
END $$;

-- Tighten posted journal / confirmed invoice updates: drafts only from the client.
-- RPC (SECURITY DEFINER, postgres) bypasses RLS to post/confirm.
DROP POLICY IF EXISTS erp_journal_entries_staff_all ON public.erp_journal_entries;
CREATE POLICY erp_journal_entries_staff_select
  ON public.erp_journal_entries
  FOR SELECT TO authenticated
  USING (
    workspace_id = (SELECT public.erp_current_workspace())
    AND (SELECT public.erp_is_staff())
  );
CREATE POLICY erp_journal_entries_staff_insert
  ON public.erp_journal_entries
  FOR INSERT TO authenticated
  WITH CHECK (
    workspace_id = (SELECT public.erp_current_workspace())
    AND (SELECT public.erp_is_staff())
    AND status IN ('draft', 'in_review', 'approved')
  );
CREATE POLICY erp_journal_entries_staff_update
  ON public.erp_journal_entries
  FOR UPDATE TO authenticated
  USING (
    workspace_id = (SELECT public.erp_current_workspace())
    AND (SELECT public.erp_is_staff())
    AND status <> 'posted'
  )
  WITH CHECK (
    workspace_id = (SELECT public.erp_current_workspace())
    AND (SELECT public.erp_is_staff())
    AND status <> 'posted'
  );

DROP POLICY IF EXISTS erp_invoices_staff_all ON public.erp_invoices;
CREATE POLICY erp_invoices_staff_select
  ON public.erp_invoices
  FOR SELECT TO authenticated
  USING (
    workspace_id = (SELECT public.erp_current_workspace())
    AND (SELECT public.erp_is_staff())
  );
CREATE POLICY erp_invoices_staff_insert
  ON public.erp_invoices
  FOR INSERT TO authenticated
  WITH CHECK (
    workspace_id = (SELECT public.erp_current_workspace())
    AND (SELECT public.erp_is_staff())
    AND confirmed = false
  );
CREATE POLICY erp_invoices_staff_update
  ON public.erp_invoices
  FOR UPDATE TO authenticated
  USING (
    workspace_id = (SELECT public.erp_current_workspace())
    AND (SELECT public.erp_is_staff())
    AND confirmed = false
  )
  WITH CHECK (
    workspace_id = (SELECT public.erp_current_workspace())
    AND (SELECT public.erp_is_staff())
    AND confirmed = false
  );

DROP POLICY IF EXISTS erp_purchase_invoices_staff_all ON public.erp_purchase_invoices;
CREATE POLICY erp_purchase_invoices_staff_select
  ON public.erp_purchase_invoices
  FOR SELECT TO authenticated
  USING (
    workspace_id = (SELECT public.erp_current_workspace())
    AND (SELECT public.erp_is_staff())
  );
CREATE POLICY erp_purchase_invoices_staff_insert
  ON public.erp_purchase_invoices
  FOR INSERT TO authenticated
  WITH CHECK (
    workspace_id = (SELECT public.erp_current_workspace())
    AND (SELECT public.erp_is_staff())
    AND confirmed = false
  );
CREATE POLICY erp_purchase_invoices_staff_update
  ON public.erp_purchase_invoices
  FOR UPDATE TO authenticated
  USING (
    workspace_id = (SELECT public.erp_current_workspace())
    AND (SELECT public.erp_is_staff())
    AND confirmed = false
  )
  WITH CHECK (
    workspace_id = (SELECT public.erp_current_workspace())
    AND (SELECT public.erp_is_staff())
    AND confirmed = false
  );

-- Employee: own attendance / presence / leaves / assigned tasks. No inventory/invoices.
CREATE POLICY erp_attendance_employee_select
  ON public.erp_attendance
  FOR SELECT TO authenticated
  USING (
    workspace_id = (SELECT public.erp_current_workspace())
    AND (SELECT public.erp_is_employee())
    AND employee_id = (SELECT public.erp_current_employee_id())
  );

CREATE POLICY erp_attendance_presence_employee_select
  ON public.erp_attendance_presence
  FOR SELECT TO authenticated
  USING (
    workspace_id = (SELECT public.erp_current_workspace())
    AND (SELECT public.erp_is_employee())
    AND employee_id = (SELECT public.erp_current_employee_id())
  );

CREATE POLICY erp_leaves_employee_select
  ON public.erp_leaves
  FOR SELECT TO authenticated
  USING (
    workspace_id = (SELECT public.erp_current_workspace())
    AND (SELECT public.erp_is_employee())
    AND employee_id = (SELECT public.erp_current_employee_id())
  );

CREATE POLICY erp_hr_tasks_employee_select
  ON public.erp_hr_tasks
  FOR SELECT TO authenticated
  USING (
    workspace_id = (SELECT public.erp_current_workspace())
    AND (SELECT public.erp_is_employee())
    AND (
      assignee_id = (SELECT public.erp_current_employee_id())
      OR extra->'assigneeIds' ? (SELECT public.erp_current_employee_id())
      OR extra->'members' @> jsonb_build_array(jsonb_build_object('employeeId', (SELECT public.erp_current_employee_id())))
    )
  );

-- Existing operational tables: FORCE + wrap jwt in (select fn())
ALTER TABLE public.erp_stock_balances ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_stock_balances FORCE ROW LEVEL SECURITY;
ALTER TABLE public.erp_stock_applied_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_stock_applied_movements FORCE ROW LEVEL SECURITY;
ALTER TABLE public.erp_checkout_commits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_checkout_commits FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS erp_stock_balances_read ON public.erp_stock_balances;
CREATE POLICY erp_stock_balances_read
  ON public.erp_stock_balances
  FOR SELECT TO authenticated
  USING (
    workspace_id = (SELECT public.erp_current_workspace())
    AND (SELECT public.erp_is_staff())
  );

DROP POLICY IF EXISTS erp_checkout_commits_read ON public.erp_checkout_commits;
CREATE POLICY erp_checkout_commits_read
  ON public.erp_checkout_commits
  FOR SELECT TO authenticated
  USING (
    workspace_id = (SELECT public.erp_current_workspace())
    AND (SELECT public.erp_is_staff())
  );

-- Device / OAuth stay no-client
ALTER TABLE public.erp_employee_devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_employee_devices FORCE ROW LEVEL SECURITY;
ALTER TABLE public.erp_device_challenges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_device_challenges FORCE ROW LEVEL SECURITY;
ALTER TABLE public.erp_access_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_access_sessions FORCE ROW LEVEL SECURITY;
ALTER TABLE public.google_oauth_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.google_oauth_tokens FORCE ROW LEVEL SECURITY;

-- =============================================================================
-- 6. GRANTS — least privilege
--    authenticated SELECT/INSERT/UPDATE on master data and drafts
--    stock_movements / stock_balances / applied_movements / checkout_commits:
--      REVOKE writes (RPC only)
--    no anon
-- =============================================================================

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
    'erp_slotting_plans',
    'erp_invoices','erp_invoice_lines','erp_sales_returns',
    'erp_purchase_invoices','erp_purchase_invoice_lines','erp_purchase_returns',
    'erp_pos_discount_requests','erp_shipments','erp_customs','erp_lcs','erp_landed_costs',
    'erp_promissory_notes','erp_installments','erp_checks',
    'erp_journal_entries','erp_journal_lines','erp_treasury_transactions','erp_expenses',
    'erp_payment_plans','erp_payment_plan_installments',
    'erp_accounting_audit','erp_ops_audit','erp_period_closings',
    'erp_accounting_governance','erp_currency_rates',
    'erp_departments','erp_employees','erp_attendance','erp_attendance_presence',
    'erp_leave_types','erp_leaves','erp_shifts','erp_work_locations','erp_hr_policy',
    'erp_hr_staff_accounts','erp_hr_tasks','erp_hr_task_categories','erp_hr_kpi_reviews',
    'erp_portal_logins',
    'erp_payroll_runs','erp_payroll_lines','erp_payroll_debts','erp_payroll_advances',
    'erp_payroll_custom_items','erp_google_payroll_settings','erp_google_payroll_snapshots',
    'erp_payroll_sync_events',
    'erp_notifications','erp_company_profile',
    'erp_legal_cases','erp_contracts','erp_complaints','erp_suggestions',
    'erp_maintenance_jobs','erp_assets','erp_real_estate',
    'erp_container_types','erp_container_shipments','erp_container_plans',
    'erp_ai_learning','erp_mindmap_layout',
    'chart_of_accounts',
    'employee_chat_conversations','employee_chat_messages'
  ];
  rpc_write text[] := ARRAY[
    'erp_stock_balances','erp_stock_applied_movements','erp_stock_movements','erp_checkout_commits'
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

  -- applied movements: no client SELECT (matches live)
  REVOKE ALL ON TABLE public.erp_stock_applied_movements FROM PUBLIC, anon, authenticated;
END $$;

REVOKE ALL ON TABLE public.erp_employee_devices FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.erp_device_challenges FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.erp_access_sessions FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.google_oauth_tokens FROM PUBLIC, anon, authenticated;

-- =============================================================================
-- 7. RPCs — SECURITY DEFINER, auth check first, GRANT execute to authenticated
-- =============================================================================

-- Keep live signature. Rewrite body: write relational rows, STOP writing KV.
CREATE OR REPLACE FUNCTION public.erp_pos_checkout(
  p_workspace_id text,
  p_idempotency_key text,
  p_payload jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  ws text;
  idem text := nullif(btrim(COALESCE(p_idempotency_key, '')), '');
  existing public.erp_checkout_commits%ROWTYPE;
  invoice jsonb := p_payload->'invoice';
  v_invoice_id text;
  v_party_id text;
  v_party_name text;
  rec record;
  need_sku text;
  need_name text;
  need_qty numeric(18,4);
  need_side_a numeric(18,4);
  need_side_b numeric(18,4);
  cur_qty numeric(18,4);
  cur_a numeric(18,4);
  cur_b numeric(18,4);
  remaining jsonb := '[]'::jsonb;
  deducted int := 0;
  mv_id text;
  line jsonb;
  line_no int := 0;
  je jsonb;
  je_id text;
  jl jsonb;
  jl_no int;
  ts timestamptz := clock_timestamp();
  result jsonb;
  lot_left numeric(18,4);
  lot_take numeric(18,4);
  lot_row public.erp_stock_lots%ROWTYPE;
BEGIN
  PERFORM public.erp_require_staff();
  ws := public.erp_require_workspace(p_workspace_id);
  IF idem IS NULL THEN
    RAISE EXCEPTION 'workspace and idempotency key required' USING ERRCODE = '22023';
  END IF;
  v_invoice_id := nullif(invoice->>'id', '');
  IF v_invoice_id IS NULL THEN
    RAISE EXCEPTION 'invoice id required' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO existing
  FROM public.erp_checkout_commits
  WHERE workspace_id = ws AND idempotency_key = idem
  FOR UPDATE;
  IF FOUND THEN
    RETURN existing.response;
  END IF;

  SELECT * INTO existing
  FROM public.erp_checkout_commits
  WHERE workspace_id = ws AND invoice_id = v_invoice_id
  FOR UPDATE;
  IF FOUND THEN
    RETURN existing.response || jsonb_build_object('duplicate', true);
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.erp_stock_movements m
    WHERE m.workspace_id = ws AND m.ref_type = 'sales_invoice' AND m.ref_id = v_invoice_id
  ) THEN
    result := jsonb_build_object('ok', true, 'duplicate', true, 'invoice', invoice, 'remaining', '[]'::jsonb, 'deducted', 0);
    INSERT INTO public.erp_checkout_commits (workspace_id, idempotency_key, invoice_id, response)
    VALUES (ws, idem, v_invoice_id, result)
    ON CONFLICT (workspace_id, idempotency_key) DO NOTHING;
    RETURN result;
  END IF;

  v_party_id := nullif(COALESCE(p_payload->'customer'->>'id', invoice->>'customerId'), '');
  v_party_name := COALESCE(p_payload->'customer'->>'name', invoice->>'customer', '');

  INSERT INTO public.erp_invoices (
    workspace_id, id, channel, doc_kind, party_id, party_name, type, doc_date, status, confirmed,
    subtotal, discount, discount_pct, tax, total, amount_display, paid_amount, credit_amount,
    overpay_amount, payment_method, tendered_amount, change_amount, salesperson, branch, warehouse,
    extra, updated_at
  ) VALUES (
    ws, v_invoice_id, 'pos', 'invoice', v_party_id, v_party_name,
    invoice->>'type', COALESCE(NULLIF(invoice->>'date',''), CURRENT_DATE::text)::date,
    COALESCE(invoice->>'status', 'confirmed'), true,
    COALESCE((invoice->>'subtotal')::numeric, 0),
    COALESCE((invoice->>'discount')::numeric, 0),
    (invoice->>'discountPct')::numeric,
    COALESCE((invoice->>'tax')::numeric, 0),
    COALESCE((invoice->>'total')::numeric, (invoice->>'subtotal')::numeric, 0),
    invoice->>'amount',
    COALESCE((invoice->>'paidAmount')::numeric, 0),
    COALESCE((invoice->>'creditAmount')::numeric, 0),
    COALESCE((invoice->>'overpayAmount')::numeric, 0),
    invoice->>'paymentMethod',
    (invoice->>'tenderedAmount')::numeric,
    (invoice->>'changeAmount')::numeric,
    invoice->>'salesperson',
    invoice->>'branch',
    invoice->>'warehouse',
    invoice, ts
  )
  ON CONFLICT (workspace_id, id) DO UPDATE
    SET confirmed = true, status = EXCLUDED.status, extra = EXCLUDED.extra, updated_at = ts;

  FOR line IN SELECT value FROM jsonb_array_elements(COALESCE(p_payload->'items', invoice->'invoiceItems', '[]'::jsonb)) LOOP
    line_no := line_no + 1;
    INSERT INTO public.erp_invoice_lines (
      workspace_id, id, invoice_id, line_no, product_id, sku, name, qty, unit,
      unit_price, line_total, discount, cost_price, side, color_id, warehouse, extra
    ) VALUES (
      ws,
      COALESCE(nullif(line->>'id',''), v_invoice_id || '-L' || line_no),
      v_invoice_id, line_no,
      nullif(line->>'productId',''),
      COALESCE(line->>'sku', line->>'productId'),
      line->>'name',
      COALESCE((line->>'qty')::numeric, 0),
      COALESCE(line->>'unit', 'قطعة'),
      COALESCE((line->>'unitPrice')::numeric, (line->>'price')::numeric, 0),
      COALESCE((line->>'lineTotal')::numeric, (line->>'total')::numeric, 0),
      COALESCE((line->>'discount')::numeric, 0),
      (line->>'costPrice')::numeric,
      line->>'side',
      line->>'colorId',
      COALESCE(line->>'warehouse', invoice->>'warehouse'),
      line
    )
    ON CONFLICT (workspace_id, id) DO NOTHING;
  END LOOP;

  FOR rec IN
    SELECT
      COALESCE(nullif(e.line->>'sku',''), nullif(e.line->>'productId','')) AS sku,
      MIN(e.line->>'name') AS name,
      SUM(
        CASE WHEN e.line->>'side' = 'pair'
          THEN (COALESCE((e.line->>'qty')::numeric, 0) * COALESCE(e.ppu, 1) * 2)
          ELSE (COALESCE((e.line->>'qty')::numeric, 0) * COALESCE(e.ppu, 1))
        END
      ) AS pieces,
      SUM(CASE WHEN e.line->>'side' IN ('a', 'pair') THEN COALESCE((e.line->>'qty')::numeric, 0) ELSE 0 END) AS side_a,
      SUM(CASE WHEN e.line->>'side' IN ('b', 'pair') THEN COALESCE((e.line->>'qty')::numeric, 0) ELSE 0 END) AS side_b,
      MIN(e.line->>'productId') AS product_id
    FROM (
      SELECT
        line,
        COALESCE(
          NULLIF((line->>'piecesPerUnit')::numeric, 0),
          1
        ) AS ppu
      FROM jsonb_array_elements(COALESCE(p_payload->'items', invoice->'invoiceItems', '[]'::jsonb)) AS t(line)
      WHERE COALESCE((line->>'qty')::numeric, 0) > 0
    ) e
    GROUP BY 1
    ORDER BY 1
  LOOP
    need_sku := rec.sku;
    IF need_sku IS NULL THEN
      RAISE EXCEPTION 'line missing sku' USING ERRCODE = '22023';
    END IF;
    need_name := rec.name;
    need_qty := rec.pieces;
    need_side_a := rec.side_a;
    need_side_b := rec.side_b;

    INSERT INTO public.erp_stock_balances (workspace_id, sku, qty)
    VALUES (ws, need_sku, 0)
    ON CONFLICT (workspace_id, sku) DO NOTHING;

    SELECT qty, side_a, side_b INTO cur_qty, cur_a, cur_b
    FROM public.erp_stock_balances
    WHERE workspace_id = ws AND sku = need_sku
    FOR UPDATE;

    IF COALESCE(cur_qty, 0) + 0.001 < need_qty THEN
      RAISE EXCEPTION 'INSUFFICIENT_STOCK:%:%:%:%', need_sku, GREATEST(COALESCE(cur_qty, 0), 0), need_qty, need_name
        USING ERRCODE = 'P0001';
    END IF;
    IF need_side_a > 0 AND COALESCE(cur_a, 0) + 0.001 < need_side_a THEN
      RAISE EXCEPTION 'INSUFFICIENT_STOCK:%:%:%:%', need_sku, COALESCE(cur_a, 0), need_side_a, need_name
        USING ERRCODE = 'P0001';
    END IF;
    IF need_side_b > 0 AND COALESCE(cur_b, 0) + 0.001 < need_side_b THEN
      RAISE EXCEPTION 'INSUFFICIENT_STOCK:%:%:%:%', need_sku, COALESCE(cur_b, 0), need_side_b, need_name
        USING ERRCODE = 'P0001';
    END IF;

    UPDATE public.erp_stock_balances
    SET qty = GREATEST(0, qty - need_qty),
        side_a = GREATEST(0, side_a - need_side_a),
        side_b = GREATEST(0, side_b - need_side_b),
        updated_at = ts,
        updated_by = public.erp_current_employee_id()
    WHERE workspace_id = ws AND sku = need_sku;

    SELECT qty INTO cur_qty FROM public.erp_stock_balances WHERE workspace_id = ws AND sku = need_sku;
    remaining := remaining || jsonb_build_array(jsonb_build_object(
      'sku', need_sku, 'productId', rec.product_id, 'remaining', cur_qty
    ));

    deducted := deducted + 1;
    mv_id := 'SM-POS-' || v_invoice_id || '-' || deducted;

    INSERT INTO public.erp_stock_applied_movements (workspace_id, movement_id, sku, qty_in, qty_out, ref_type, ref_id)
    VALUES (ws, mv_id, need_sku, 0, need_qty, 'sales_invoice', v_invoice_id)
    ON CONFLICT DO NOTHING;

    INSERT INTO public.erp_stock_movements (
      workspace_id, id, sku, product_id, product_name, moved_on, ref_type, ref_id, qty_in, qty_out, note
    ) VALUES (
      ws, mv_id, need_sku, rec.product_id, need_name,
      COALESCE(NULLIF(invoice->>'date',''), CURRENT_DATE::text)::date,
      'sales_invoice', v_invoice_id, 0, need_qty, v_party_name
    );

    -- Decrement lots FIFO by received_at (location tags only; balances already updated)
    lot_left := need_qty;
    FOR lot_row IN
      SELECT * FROM public.erp_stock_lots
      WHERE workspace_id = ws AND sku = need_sku AND deleted_at IS NULL AND qty > 0
      ORDER BY received_at NULLS LAST, id
      FOR UPDATE
    LOOP
      EXIT WHEN lot_left <= 0;
      lot_take := LEAST(lot_row.qty, lot_left);
      UPDATE public.erp_stock_lots SET qty = qty - lot_take, updated_at = ts
      WHERE workspace_id = ws AND id = lot_row.id;
      lot_left := lot_left - lot_take;
    END LOOP;
  END LOOP;

  IF deducted = 0 THEN
    RAISE EXCEPTION 'أضف أصنافاً إلى السلة' USING ERRCODE = '22023';
  END IF;

  FOR je IN SELECT value FROM jsonb_array_elements(COALESCE(p_payload->'journals', '[]'::jsonb)) LOOP
    je_id := nullif(je->>'id', '');
    IF je_id IS NULL THEN CONTINUE; END IF;
    INSERT INTO public.erp_journal_entries (
      workspace_id, id, entry_date, description, reference, reference_type, status,
      party_type, party_id, party_name, currency, exchange_rate, created_by, posted_by, extra
    ) VALUES (
      ws, je_id,
      COALESCE(NULLIF(je->>'date',''), CURRENT_DATE::text)::date,
      je->>'description', COALESCE(je->>'reference', v_invoice_id),
      COALESCE(je->>'referenceType', 'sales_invoice'), 'posted',
      je->>'partyType', COALESCE(je->>'partyId', v_party_id), COALESCE(je->>'partyName', v_party_name),
      je->>'currency', (je->>'exchangeRate')::numeric,
      'pos', 'pos', je
    )
    ON CONFLICT (workspace_id, id) DO NOTHING;
    jl_no := 0;
    FOR jl IN SELECT value FROM jsonb_array_elements(COALESCE(je->'lines', '[]'::jsonb)) LOOP
      jl_no := jl_no + 1;
      INSERT INTO public.erp_journal_lines (
        workspace_id, id, entry_id, line_no, account_code, account_name, debit, credit, description
      ) VALUES (
        ws, je_id || '-L' || jl_no, je_id, jl_no,
        jl->>'accountCode', jl->>'accountName',
        COALESCE((jl->>'debit')::numeric, 0), COALESCE((jl->>'credit')::numeric, 0),
        jl->>'description'
      )
      ON CONFLICT (workspace_id, id) DO NOTHING;
    END LOOP;
  END LOOP;

  IF p_payload->'treasury' IS NOT NULL AND jsonb_typeof(p_payload->'treasury') = 'object' THEN
    INSERT INTO public.erp_treasury_transactions (
      workspace_id, id, tx_type, description, amount, tx_date, pay_via, created_by, extra
    ) VALUES (
      ws,
      COALESCE(nullif(p_payload->'treasury'->>'id',''), 'TX-' || v_invoice_id),
      COALESCE(p_payload->'treasury'->>'type', p_payload->'treasury'->>'tx_type', 'in'),
      p_payload->'treasury'->>'description',
      COALESCE(
        (p_payload->'treasury'->>'amount')::numeric,
        (invoice->>'paidAmount')::numeric,
        0
      ),
      COALESCE(NULLIF(p_payload->'treasury'->>'date',''), CURRENT_DATE::text)::date,
      CASE WHEN p_payload->'treasury'->>'payVia' IN ('cash','bank')
        THEN p_payload->'treasury'->>'payVia' ELSE 'cash' END,
      COALESCE(p_payload->'treasury'->>'by', 'نقطة البيع'),
      p_payload->'treasury'
    )
    ON CONFLICT (workspace_id, id) DO NOTHING;
  END IF;

  -- STOP writing KV (erp_kv_set removed on purpose).

  result := jsonb_build_object(
    'ok', true,
    'duplicate', false,
    'invoice', invoice,
    'remaining', remaining,
    'deducted', deducted,
    'kv_rows', '[]'::jsonb
  );

  INSERT INTO public.erp_checkout_commits (workspace_id, idempotency_key, invoice_id, response)
  VALUES (ws, idem, v_invoice_id, result);

  RETURN result;
END;
$$;

REVOKE ALL ON FUNCTION public.erp_pos_checkout(text, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.erp_pos_checkout(text, text, jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.erp_confirm_sales_invoice(
  p_workspace text,
  p_invoice_id text,
  p_payload jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  ws text;
  inv public.erp_invoices%ROWTYPE;
  line public.erp_invoice_lines%ROWTYPE;
  mv_id text;
  n int := 0;
BEGIN
  PERFORM public.erp_require_staff();
  ws := public.erp_require_workspace(p_workspace);

  SELECT * INTO inv
  FROM public.erp_invoices
  WHERE workspace_id = ws AND id = p_invoice_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'invoice not found' USING ERRCODE = 'P0002';
  END IF;
  IF inv.confirmed THEN
    RETURN jsonb_build_object('ok', true, 'duplicate', true, 'invoice_id', p_invoice_id);
  END IF;

  UPDATE public.erp_invoices
  SET confirmed = true,
      status = COALESCE(nullif(p_payload->>'status',''), 'confirmed'),
      extra = COALESCE(p_payload, extra),
      updated_at = now()
  WHERE workspace_id = ws AND id = p_invoice_id;

  FOR line IN
    SELECT * FROM public.erp_invoice_lines
    WHERE workspace_id = ws AND invoice_id = p_invoice_id AND deleted_at IS NULL
    ORDER BY line_no, id
  LOOP
    n := n + 1;
    mv_id := 'SM-SAL-' || p_invoice_id || '-' || n;
    INSERT INTO public.erp_stock_movements (
      workspace_id, id, sku, product_id, product_name, moved_on, ref_type, ref_id,
      qty_in, qty_out, note
    ) VALUES (
      ws, mv_id, COALESCE(line.sku, ''), line.product_id, line.name, inv.doc_date,
      'sales_invoice', p_invoice_id, 0,
      COALESCE(line.qty, 0), inv.party_name
    );
  END LOOP;

  RETURN jsonb_build_object('ok', true, 'invoice_id', p_invoice_id, 'movements', n);
END;
$$;

REVOKE ALL ON FUNCTION public.erp_confirm_sales_invoice(text, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.erp_confirm_sales_invoice(text, text, jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.erp_post_purchase_invoice(
  p_workspace text,
  p_invoice_id text,
  p_payload jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  ws text;
  inv public.erp_purchase_invoices%ROWTYPE;
  line public.erp_purchase_invoice_lines%ROWTYPE;
  mv_id text;
  n int := 0;
BEGIN
  PERFORM public.erp_require_staff();
  ws := public.erp_require_workspace(p_workspace);

  SELECT * INTO inv
  FROM public.erp_purchase_invoices
  WHERE workspace_id = ws AND id = p_invoice_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'purchase invoice not found' USING ERRCODE = 'P0002';
  END IF;
  IF inv.confirmed THEN
    RETURN jsonb_build_object('ok', true, 'duplicate', true, 'invoice_id', p_invoice_id);
  END IF;

  UPDATE public.erp_purchase_invoices
  SET confirmed = true,
      status = COALESCE(nullif(p_payload->>'status',''), 'confirmed'),
      extra = COALESCE(p_payload, extra),
      updated_at = now()
  WHERE workspace_id = ws AND id = p_invoice_id;

  FOR line IN
    SELECT * FROM public.erp_purchase_invoice_lines
    WHERE workspace_id = ws AND invoice_id = p_invoice_id AND deleted_at IS NULL
  LOOP
    n := n + 1;
    mv_id := 'SM-PUR-' || p_invoice_id || '-' || n;
    INSERT INTO public.erp_stock_movements (
      workspace_id, id, sku, product_id, product_name, moved_on, ref_type, ref_id,
      qty_in, qty_out, warehouse_id, room, bay, col, shelf
    ) VALUES (
      ws, mv_id, COALESCE(line.sku, ''), line.product_id, line.name, inv.doc_date,
      'purchase_invoice', p_invoice_id, COALESCE(line.qty, 0), 0,
      line.warehouse_id, line.room, line.bay, line.col, line.shelf
    );
  END LOOP;

  RETURN jsonb_build_object('ok', true, 'invoice_id', p_invoice_id, 'movements', n);
END;
$$;

REVOKE ALL ON FUNCTION public.erp_post_purchase_invoice(text, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.erp_post_purchase_invoice(text, text, jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.erp_receive_goods(
  p_workspace text,
  p_receipt_id text,
  p_payload jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  ws text;
  line jsonb;
  n int := 0;
  mv_id text;
  sku text;
  qty numeric(18,4);
BEGIN
  PERFORM public.erp_require_staff();
  ws := public.erp_require_workspace(p_workspace);

  INSERT INTO public.erp_goods_receipts (
    workspace_id, id, status, received_on, warehouse_name, purchase_invoice_id, warehouse_manager, extra
  ) VALUES (
    ws, p_receipt_id,
    COALESCE(p_payload->>'status', 'received'),
    COALESCE(NULLIF(p_payload->>'date',''), CURRENT_DATE::text)::date,
    p_payload->>'warehouseName',
    nullif(p_payload->>'purchaseInvoiceId',''),
    p_payload->>'warehouseManager',
    p_payload
  )
  ON CONFLICT (workspace_id, id) DO UPDATE
    SET status = EXCLUDED.status, extra = EXCLUDED.extra, updated_at = now();

  FOR line IN SELECT value FROM jsonb_array_elements(COALESCE(p_payload->'lines', '[]'::jsonb)) LOOP
    n := n + 1;
    sku := COALESCE(line->>'sku', line->>'productCode');
    qty := COALESCE((line->>'qty')::numeric, (line->>'invoiceQty')::numeric, 0);
    INSERT INTO public.erp_goods_receipt_lines (workspace_id, id, receipt_id, sku, qty, extra)
    VALUES (ws, p_receipt_id || '-L' || n, p_receipt_id, sku, qty, line)
    ON CONFLICT (workspace_id, id) DO UPDATE SET qty = EXCLUDED.qty, extra = EXCLUDED.extra;
    IF sku IS NOT NULL AND qty > 0 THEN
      mv_id := 'SM-GR-' || p_receipt_id || '-' || n;
      INSERT INTO public.erp_stock_movements (
        workspace_id, id, sku, product_name, moved_on, ref_type, ref_id, qty_in, qty_out, note
      ) VALUES (
        ws, mv_id, sku, line->>'name', CURRENT_DATE, 'goods_receipt', p_receipt_id, qty, 0, 'goods receipt'
      )
      ON CONFLICT (workspace_id, id) DO NOTHING;
    END IF;
  END LOOP;

  RETURN jsonb_build_object('ok', true, 'receipt_id', p_receipt_id, 'lines', n);
END;
$$;

REVOKE ALL ON FUNCTION public.erp_receive_goods(text, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.erp_receive_goods(text, text, jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.erp_post_journal(p_entry_id text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  ws text := public.erp_current_workspace();
  ent public.erp_journal_entries%ROWTYPE;
  debit_sum numeric(18,4);
  credit_sum numeric(18,4);
  cash_code text;
  cash_delta numeric(18,4);
  cash_bal numeric(18,4);
BEGIN
  PERFORM public.erp_require_staff();
  ws := public.erp_require_workspace(ws);

  SELECT * INTO ent
  FROM public.erp_journal_entries
  WHERE workspace_id = ws AND id = p_entry_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'journal entry not found' USING ERRCODE = 'P0002';
  END IF;
  IF ent.status = 'posted' THEN
    RETURN jsonb_build_object('ok', true, 'duplicate', true, 'entry_id', p_entry_id);
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.erp_period_closings c
    WHERE c.workspace_id = ws
      AND c.deleted_at IS NULL
      AND c.close_date >= ent.entry_date
      AND (
        (c.close_type = 'yearly' AND date_trunc('year', c.close_date) = date_trunc('year', ent.entry_date))
        OR (c.close_type = 'monthly' AND date_trunc('month', c.close_date) = date_trunc('month', ent.entry_date))
        OR (c.close_type = 'daily' AND c.close_date = ent.entry_date)
      )
  ) THEN
    RAISE EXCEPTION 'period locked' USING ERRCODE = 'P0001';
  END IF;

  SELECT COALESCE(SUM(debit),0), COALESCE(SUM(credit),0)
  INTO debit_sum, credit_sum
  FROM public.erp_journal_lines
  WHERE workspace_id = ws AND entry_id = p_entry_id;

  IF debit_sum <> credit_sum THEN
    RAISE EXCEPTION 'journal not balanced: debit % credit %', debit_sum, credit_sum
      USING ERRCODE = 'P0001';
  END IF;

  cash_code := COALESCE(
    (SELECT settings->'operationMap'->>'cash' FROM public.erp_accounting_governance WHERE workspace_id = ws),
    '1461'
  );

  SELECT COALESCE(SUM(debit - credit), 0) INTO cash_delta
  FROM public.erp_journal_lines
  WHERE workspace_id = ws AND entry_id = p_entry_id AND account_code = cash_code;

  SELECT COALESCE(opening_balance, 0) + COALESCE((
    SELECT SUM(l.debit - l.credit)
    FROM public.erp_journal_lines l
    JOIN public.erp_journal_entries e ON e.workspace_id = l.workspace_id AND e.id = l.entry_id
    WHERE l.workspace_id = ws AND l.account_code = cash_code AND e.status = 'posted' AND e.deleted_at IS NULL
  ), 0)
  INTO cash_bal
  FROM public.chart_of_accounts
  WHERE workspace_id = ws AND code = cash_code;

  IF COALESCE(cash_bal, 0) + cash_delta < -0.0001 THEN
    RAISE EXCEPTION 'cash cannot go negative' USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.erp_journal_entries
  SET status = 'posted',
      posted_by = COALESCE(public.erp_current_employee_id(), public.erp_current_role()),
      updated_at = now()
  WHERE workspace_id = ws AND id = p_entry_id;

  RETURN jsonb_build_object('ok', true, 'entry_id', p_entry_id, 'debit', debit_sum, 'credit', credit_sum);
END;
$$;

REVOKE ALL ON FUNCTION public.erp_post_journal(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.erp_post_journal(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.erp_adjust_stock(
  p_workspace text,
  p_sku text,
  p_qty_in numeric,
  p_qty_out numeric,
  p_note text DEFAULT NULL,
  p_payload jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  ws text;
  sku text := nullif(btrim(COALESCE(p_sku, '')), '');
  q_in numeric(18,4) := COALESCE(p_qty_in, 0);
  q_out numeric(18,4) := COALESCE(p_qty_out, 0);
  mv_id text;
BEGIN
  PERFORM public.erp_require_staff();
  ws := public.erp_require_workspace(p_workspace);
  IF sku IS NULL THEN
    RAISE EXCEPTION 'sku required' USING ERRCODE = '22023';
  END IF;
  IF q_in < 0 OR q_out < 0 OR (q_in = 0 AND q_out = 0) THEN
    RAISE EXCEPTION 'invalid qty' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.erp_stock_balances (workspace_id, sku, qty)
  VALUES (ws, sku, 0)
  ON CONFLICT (workspace_id, sku) DO NOTHING;

  PERFORM 1 FROM public.erp_stock_balances WHERE workspace_id = ws AND sku = sku FOR UPDATE;

  mv_id := COALESCE(nullif(p_payload->>'id',''), 'SM-ADJ-' || replace(gen_random_uuid()::text, '-', ''));

  INSERT INTO public.erp_stock_movements (
    workspace_id, id, sku, product_id, product_name, moved_on, ref_type, ref_id,
    qty_in, qty_out, warehouse_id, room, bay, col, shelf, note
  ) VALUES (
    ws, mv_id, sku,
    nullif(p_payload->>'productId',''),
    p_payload->>'productName',
    COALESCE(NULLIF(p_payload->>'date',''), CURRENT_DATE::text)::date,
    COALESCE(p_payload->>'refType', 'adjustment'),
    COALESCE(p_payload->>'refId', mv_id),
    q_in, q_out,
    nullif(p_payload->>'warehouseId',''),
    p_payload->>'room', p_payload->>'bay', p_payload->>'col', p_payload->>'shelf',
    COALESCE(p_note, p_payload->>'note')
  );

  RETURN jsonb_build_object('ok', true, 'movement_id', mv_id, 'sku', sku);
END;
$$;

REVOKE ALL ON FUNCTION public.erp_adjust_stock(text, text, numeric, numeric, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.erp_adjust_stock(text, text, numeric, numeric, text, jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.erp_punch_attendance(
  p_workspace text,
  p_payload jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  ws text;
  emp text;
  att_id text;
  sess date;
  role text;
BEGIN
  ws := public.erp_require_workspace(p_workspace);
  role := public.erp_current_role();
  emp := COALESCE(nullif(p_payload->>'employeeId',''), public.erp_current_employee_id());

  IF current_setting('role', true) NOT IN ('postgres', 'service_role', 'supabase_admin') THEN
    IF role NOT IN ('admin', 'hr', 'employee') THEN
      RAISE EXCEPTION 'not authorized' USING ERRCODE = '42501';
    END IF;
    IF role = 'employee' AND emp IS DISTINCT FROM public.erp_current_employee_id() THEN
      RAISE EXCEPTION 'not authorized' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF emp IS NULL THEN
    RAISE EXCEPTION 'employee id required' USING ERRCODE = '22023';
  END IF;

  att_id := COALESCE(nullif(p_payload->>'id',''), 'ATT-' || replace(gen_random_uuid()::text, '-', ''));
  sess := COALESCE(NULLIF(p_payload->>'date',''), CURRENT_DATE::text)::date;

  INSERT INTO public.erp_attendance (
    workspace_id, id, employee_id, session_date, status, check_in, check_out,
    work_location_id, locations, extra
  ) VALUES (
    ws, att_id, emp, sess,
    COALESCE(p_payload->>'status', 'present'),
    p_payload->>'checkIn',
    p_payload->>'checkOut',
    nullif(p_payload->>'workLocationId',''),
    COALESCE(p_payload->'locations', '{}'::jsonb),
    p_payload
  )
  ON CONFLICT (workspace_id, id) DO UPDATE
    SET check_in = COALESCE(EXCLUDED.check_in, public.erp_attendance.check_in),
        check_out = COALESCE(EXCLUDED.check_out, public.erp_attendance.check_out),
        status = COALESCE(EXCLUDED.status, public.erp_attendance.status),
        work_location_id = COALESCE(EXCLUDED.work_location_id, public.erp_attendance.work_location_id),
        extra = EXCLUDED.extra,
        updated_at = now();

  IF p_payload->>'heartbeatAt' IS NOT NULL OR p_payload->>'sessionId' IS NOT NULL THEN
    INSERT INTO public.erp_attendance_presence (
      workspace_id, id, employee_id, session_id, heartbeat_at, work_location_id, extra
    ) VALUES (
      ws,
      COALESCE(nullif(p_payload->>'presenceId',''), emp || ':' || sess::text),
      emp,
      COALESCE(p_payload->>'sessionId', att_id),
      now(),
      nullif(p_payload->>'workLocationId',''),
      p_payload
    )
    ON CONFLICT (workspace_id, id) DO UPDATE
      SET heartbeat_at = now(),
          session_id = EXCLUDED.session_id,
          work_location_id = EXCLUDED.work_location_id,
          extra = EXCLUDED.extra,
          updated_at = now();
  END IF;

  RETURN jsonb_build_object('ok', true, 'attendance_id', att_id, 'employee_id', emp);
END;
$$;

REVOKE ALL ON FUNCTION public.erp_punch_attendance(text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.erp_punch_attendance(text, jsonb) TO authenticated;

-- =============================================================================
-- 8. REVIEW NOTES (not executable data)
-- =============================================================================
-- DATA MIGRATION LATER (not this file):
--   * Seed chart_of_accounts numeric-v7 from src/lib/chartOfAccounts.ts
--     (live KV erp_accounts_v3 is empty; 37 journals already post against v7 codes).
--   * Flatten KV arrays into these tables; tombstones in erp_sync_tombstones_v1
--     become deleted_at.
--   * erp_payroll_sync_events: last N days only of 22901-row log.
--   * Catalog images: move data-URLs into Storage + erp_media.
--   * Dual-write, freeze erp_sync_kv, then drop KV in a later migration.
--
-- Intentionally NOT created (avoid extras / duplicates):
--   * erp_quotes — use erp_invoices.doc_kind = 'quote'
--   * commercial summary tables for sales/purchase/returns
--   * erp_location_history, erp_hr_task_notifications, payroll commission/annual
--     sheets, google live grid — keep out of the first cut or stay in extra
--
-- DO NOT APPLY TO PRODUCTION. Architecture review only.
-- =============================================================================
