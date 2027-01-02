-- GoTrue access tokens keep ERP claims in app_metadata. RLS helpers and
-- leftover policies must read those nested claims, not only top-level keys.

CREATE OR REPLACE FUNCTION public.erp_jwt_text(p_key text)
RETURNS text
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT NULLIF(btrim(COALESCE(
    (SELECT auth.jwt() ->> p_key),
    (SELECT auth.jwt() -> 'app_metadata' ->> p_key),
    ''
  )), '');
$$;

CREATE OR REPLACE FUNCTION public.erp_jwt_object(p_key text)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT COALESCE(
    CASE
      WHEN jsonb_typeof((SELECT auth.jwt() -> p_key)) = 'object'
        THEN (SELECT auth.jwt() -> p_key)
      ELSE NULL
    END,
    CASE
      WHEN jsonb_typeof((SELECT auth.jwt() -> 'app_metadata' -> p_key)) = 'object'
        THEN (SELECT auth.jwt() -> 'app_metadata' -> p_key)
      ELSE NULL
    END,
    '{}'::jsonb
  );
$$;

CREATE OR REPLACE FUNCTION public.erp_current_workspace()
RETURNS text
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT COALESCE(
    public.erp_jwt_text('workspace_id'),
    public.erp_jwt_text('workspace')
  );
$$;

CREATE OR REPLACE FUNCTION public.erp_current_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT COALESCE(public.erp_jwt_text('app_role'), '');
$$;

CREATE OR REPLACE FUNCTION public.erp_current_employee_id()
RETURNS text
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT COALESCE(public.erp_jwt_text('employee_id'), '');
$$;

CREATE OR REPLACE FUNCTION public.erp_current_staff_id()
RETURNS text
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT COALESCE(public.erp_jwt_text('staff_id'), '');
$$;

CREATE OR REPLACE FUNCTION public.erp_jwt_permissions()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT public.erp_jwt_object('permissions');
$$;

CREATE OR REPLACE FUNCTION public.erp_jwt_access_scope()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT public.erp_jwt_object('access_scope');
$$;

CREATE OR REPLACE FUNCTION public.erp_require_pos_checkout_auth()
RETURNS void
LANGUAGE plpgsql
STABLE
SET search_path = public
AS $$
BEGIN
  IF current_setting('role', true) IN ('postgres', 'service_role', 'supabase_admin') THEN
    RETURN;
  END IF;
  IF public.erp_current_role() NOT IN ('admin', 'hr') THEN
    RAISE EXCEPTION 'not authorized' USING ERRCODE = '42501';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.erp_require_kv_cas_auth(p_workspace text)
RETURNS text
LANGUAGE plpgsql
STABLE
SET search_path = public
AS $$
DECLARE
  sess_role text := COALESCE(NULLIF(current_setting('role', true), ''), '');
  app_role text := public.erp_current_role();
  jwt_ws text := public.erp_current_workspace();
  ws text := nullif(btrim(COALESCE(p_workspace, '')), '');
BEGIN
  IF sess_role IN ('postgres', 'service_role', 'supabase_admin') THEN
    RETURN 'admin';
  END IF;
  IF sess_role IS DISTINCT FROM 'authenticated' THEN
    RAISE EXCEPTION 'erp_kv_cas_auth_required' USING ERRCODE = '42501';
  END IF;
  IF app_role NOT IN ('admin', 'hr', 'employee') THEN
    RAISE EXCEPTION 'erp_kv_cas_auth_required' USING ERRCODE = '42501';
  END IF;
  IF ws IS NULL OR jwt_ws IS NULL OR jwt_ws IS DISTINCT FROM ws THEN
    RAISE EXCEPTION 'erp_kv_workspace_forbidden' USING ERRCODE = '42501';
  END IF;
  RETURN app_role;
END;
$$;

DROP POLICY IF EXISTS erp_stock_balances_read ON public.erp_stock_balances;
CREATE POLICY erp_stock_balances_read
  ON public.erp_stock_balances
  FOR SELECT TO authenticated
  USING (public.erp_current_role() IN ('admin', 'hr'));

DROP POLICY IF EXISTS erp_checkout_commits_read ON public.erp_checkout_commits;
CREATE POLICY erp_checkout_commits_read
  ON public.erp_checkout_commits
  FOR SELECT TO authenticated
  USING (public.erp_current_role() IN ('admin', 'hr'));

DROP POLICY IF EXISTS erp_sync_kv_app_role_access ON public.erp_sync_kv;
CREATE POLICY erp_sync_kv_app_role_access
  ON public.erp_sync_kv
  FOR ALL
  TO authenticated
  USING (
    workspace_id <> ''
    AND (
      public.erp_current_role() IN ('admin', 'hr')
      OR (
        public.erp_current_role() = 'employee'
        AND storage_key = ANY (ARRAY['erp_attendance_v2'::text, 'erp_attendance_presence_v1'::text])
      )
    )
  )
  WITH CHECK (
    workspace_id <> ''
    AND storage_key LIKE 'erp\_%' ESCAPE '\'
    AND (
      public.erp_current_role() IN ('admin', 'hr')
      OR (
        public.erp_current_role() = 'employee'
        AND storage_key = ANY (ARRAY['erp_attendance_v2'::text, 'erp_attendance_presence_v1'::text])
      )
    )
  );

GRANT EXECUTE ON FUNCTION public.erp_jwt_text(text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.erp_jwt_object(text) TO authenticated, service_role;
