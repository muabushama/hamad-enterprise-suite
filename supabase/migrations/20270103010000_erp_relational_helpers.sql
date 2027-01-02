-- Relational cutover helpers. Isolated / gated: do not apply to production yet.
-- Corrections vs review schema: no workspace fallback, private secrets, permission claims.

CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA private TO postgres, service_role;

-- Stubs so isolated Postgres can apply this pack without Lovable-era migrations.
CREATE TABLE IF NOT EXISTS public.chart_of_accounts (
  code text PRIMARY KEY,
  name text NOT NULL,
  name_en text DEFAULT '',
  main_section text NOT NULL CHECK (main_section IN ('assets', 'equity', 'liabilities', 'revenue', 'expenses')),
  parent_code text,
  account_type text NOT NULL DEFAULT 'asset',
  nature text NOT NULL DEFAULT 'debit' CHECK (nature IN ('debit', 'credit')),
  balance numeric(18,4) NOT NULL DEFAULT 0,
  is_system_account boolean NOT NULL DEFAULT false,
  system_role text,
  is_active boolean NOT NULL DEFAULT true,
  account_category text DEFAULT 'general',
  cost_center text DEFAULT 'عام',
  notes text DEFAULT '',
  schema_version text NOT NULL DEFAULT 'numeric-v7',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.employee_chat_conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  participant_a text NOT NULL,
  participant_b text NOT NULL,
  last_message text DEFAULT '',
  last_message_at timestamptz DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.employee_chat_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES public.employee_chat_conversations(id) ON DELETE CASCADE,
  sender_id text NOT NULL,
  content text NOT NULL,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.google_oauth_tokens (
  workspace_id text PRIMARY KEY,
  email text,
  account_name text,
  refresh_token text,
  access_token text,
  access_expires_at timestamptz,
  connected_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.erp_employee_devices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id text NOT NULL,
  public_key text NOT NULL,
  key_id text NOT NULL,
  device_model text,
  android_version text,
  first_ip text,
  last_ip text,
  registered_at timestamptz NOT NULL DEFAULT now(),
  last_login_at timestamptz,
  status text NOT NULL DEFAULT 'active'
);

CREATE TABLE IF NOT EXISTS public.erp_device_challenges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id text NOT NULL,
  action text NOT NULL,
  nonce text NOT NULL,
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  public_key_thumbprint text
);

CREATE TABLE IF NOT EXISTS public.erp_access_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id text,
  role text NOT NULL,
  device_id uuid,
  refresh_token_hash text NOT NULL,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid()
);

CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid()
);

CREATE OR REPLACE FUNCTION public.erp_current_workspace()
RETURNS text
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT NULLIF(btrim(COALESCE(
    (SELECT auth.jwt()->>'workspace_id'),
    (SELECT auth.jwt()->>'workspace'),
    ''
  )), '');
$$;

CREATE OR REPLACE FUNCTION public.erp_current_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT COALESCE(NULLIF(btrim((SELECT auth.jwt()->>'app_role')), ''), '');
$$;

CREATE OR REPLACE FUNCTION public.erp_current_employee_id()
RETURNS text
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT COALESCE(NULLIF(btrim((SELECT auth.jwt()->>'employee_id')), ''), '');
$$;

CREATE OR REPLACE FUNCTION public.erp_current_staff_id()
RETURNS text
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT COALESCE(NULLIF(btrim((SELECT auth.jwt()->>'staff_id')), ''), '');
$$;

CREATE OR REPLACE FUNCTION public.erp_is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT public.erp_current_role() = 'admin';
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

CREATE OR REPLACE FUNCTION public.erp_jwt_permissions()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT CASE
    WHEN jsonb_typeof((SELECT auth.jwt()->'permissions')) = 'object'
      THEN (SELECT auth.jwt()->'permissions')
    ELSE '{}'::jsonb
  END;
$$;

CREATE OR REPLACE FUNCTION public.erp_jwt_access_scope()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT CASE
    WHEN jsonb_typeof((SELECT auth.jwt()->'access_scope')) = 'object'
      THEN (SELECT auth.jwt()->'access_scope')
    ELSE '{}'::jsonb
  END;
$$;

CREATE OR REPLACE FUNCTION public.erp_hr_default_permissions()
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'manageEmployees', true,
    'manageDepartments', true,
    'manageShifts', true,
    'manageLocations', true,
    'manageAttendance', true,
    'manageLeaves', true,
    'managePolicy', true,
    'managePayroll', true,
    'manageTasks', true,
    'managePerformance', true,
    'manageMessages', true,
    'manageSales', false,
    'manageParties', false,
    'manageProducts', false,
    'managePurchases', false,
    'manageWarehouses', false,
    'manageFinance', false,
    'manageContainers', false,
    'manageAi', false,
    'manageMaintenance', false,
    'manageLegal', false,
    'manageAssets', false
  );
$$;

CREATE OR REPLACE FUNCTION public.erp_can(p_permission text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  role text := public.erp_current_role();
  perms jsonb;
BEGIN
  IF current_setting('role', true) IN ('postgres', 'service_role', 'supabase_admin') THEN
    RETURN true;
  END IF;
  IF role = 'admin' THEN
    RETURN true;
  END IF;
  IF role <> 'hr' THEN
    RETURN false;
  END IF;
  perms := public.erp_jwt_permissions();
  IF perms = '{}'::jsonb THEN
    perms := public.erp_hr_default_permissions();
  END IF;
  RETURN COALESCE((perms->>p_permission)::boolean, false);
END;
$$;

CREATE OR REPLACE FUNCTION public.erp_scope_allows(p_kind text, p_id text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  scope jsonb := public.erp_jwt_access_scope();
  key text;
  ids jsonb;
BEGIN
  IF public.erp_is_admin() THEN
    RETURN true;
  END IF;
  IF p_id IS NULL OR btrim(p_id) = '' THEN
    RETURN true;
  END IF;
  key := CASE p_kind
    WHEN 'warehouse' THEN 'warehouseIds'
    WHEN 'branch' THEN 'branchIds'
    WHEN 'location' THEN 'locationIds'
    WHEN 'department' THEN 'departmentIds'
    ELSE NULL
  END;
  IF key IS NULL THEN
    RETURN true;
  END IF;
  IF NOT (scope ? key) THEN
    RETURN true;
  END IF;
  ids := scope->key;
  IF jsonb_typeof(ids) IS DISTINCT FROM 'array' THEN
    RETURN true;
  END IF;
  RETURN ids @> to_jsonb(p_id);
END;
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

CREATE OR REPLACE FUNCTION public.erp_require_permission(p_permission text)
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
  IF NOT public.erp_can(p_permission) THEN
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
  claimed text := public.erp_current_workspace();
  ws text := nullif(btrim(COALESCE(p_workspace, '')), '');
BEGIN
  IF current_setting('role', true) IN ('postgres', 'service_role', 'supabase_admin') THEN
    IF ws IS NULL THEN
      RAISE EXCEPTION 'workspace required' USING ERRCODE = '22023';
    END IF;
    RETURN ws;
  END IF;
  IF claimed IS NULL THEN
    RAISE EXCEPTION 'workspace claim required' USING ERRCODE = '42501';
  END IF;
  IF ws IS NULL THEN
    RETURN claimed;
  END IF;
  IF ws IS DISTINCT FROM claimed THEN
    RAISE EXCEPTION 'workspace mismatch' USING ERRCODE = '42501';
  END IF;
  RETURN claimed;
END;
$$;

CREATE TABLE IF NOT EXISTS private.erp_auth_secrets (
  workspace_id text NOT NULL,
  subject_type text NOT NULL CHECK (subject_type IN ('employee', 'staff', 'portal')),
  subject_id text NOT NULL,
  login_email text,
  password_hash text,
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, subject_type, subject_id)
);

CREATE INDEX IF NOT EXISTS erp_auth_secrets_email_idx
  ON private.erp_auth_secrets (workspace_id, lower(login_email));

REVOKE ALL ON TABLE private.erp_auth_secrets FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE private.erp_auth_secrets TO postgres, service_role;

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

CREATE OR REPLACE FUNCTION public.erp_forbid_mutate_confirmed_invoice_line()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  confirmed boolean;
BEGIN
  IF current_setting('erp.rpc_write', true) = 'on' THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;
  SELECT i.confirmed INTO confirmed
  FROM public.erp_invoices i
  WHERE i.workspace_id = COALESCE(NEW.workspace_id, OLD.workspace_id)
    AND i.id = COALESCE(NEW.invoice_id, OLD.invoice_id);
  IF COALESCE(confirmed, false) THEN
    RAISE EXCEPTION 'confirmed invoice lines cannot be mutated' USING ERRCODE = 'P0001';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.erp_forbid_mutate_posted_journal_line()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  posted boolean;
BEGIN
  IF current_setting('erp.rpc_write', true) = 'on' THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;
  SELECT (e.status = 'posted') INTO posted
  FROM public.erp_journal_entries e
  WHERE e.workspace_id = COALESCE(NEW.workspace_id, OLD.workspace_id)
    AND e.id = COALESCE(NEW.entry_id, OLD.entry_id);
  IF COALESCE(posted, false) THEN
    RAISE EXCEPTION 'posted journal lines cannot be mutated' USING ERRCODE = 'P0001';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.erp_forbid_mutate_final_treasury()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  IF current_setting('erp.rpc_write', true) = 'on' THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'treasury transactions cannot be deleted' USING ERRCODE = 'P0001';
  END IF;
  IF OLD.status IN ('posted', 'final', 'confirmed') OR COALESCE(OLD.finalized, false) THEN
    RAISE EXCEPTION 'finalized treasury cannot be mutated' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.erp_forbid_mutate_applied_movement()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  RAISE EXCEPTION 'applied stock movements cannot be mutated' USING ERRCODE = 'P0001';
END;
$$;

REVOKE ALL ON FUNCTION public.erp_current_workspace() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.erp_current_role() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.erp_current_employee_id() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.erp_current_staff_id() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.erp_is_admin() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.erp_is_staff() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.erp_is_employee() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.erp_jwt_permissions() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.erp_jwt_access_scope() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.erp_can(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.erp_scope_allows(text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.erp_require_staff() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.erp_require_permission(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.erp_require_workspace(text) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.erp_current_workspace() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.erp_current_role() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.erp_current_employee_id() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.erp_current_staff_id() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.erp_is_admin() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.erp_is_staff() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.erp_is_employee() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.erp_jwt_permissions() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.erp_jwt_access_scope() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.erp_can(text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.erp_scope_allows(text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.erp_require_staff() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.erp_require_permission(text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.erp_require_workspace(text) TO authenticated, service_role;
