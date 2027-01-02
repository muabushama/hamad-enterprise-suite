-- GATED: do not apply to production until authorized.
-- Harden erp_kv_cas: SECURITY DEFINER must not run as an anonymous
-- workspace-wide write. Callers need an ERP JWT (authenticated), a matching
-- workspace claim, and the same key permissions as erp_sync_kv RLS.
-- Checkout-protected stock/financial keys stay admin/hr-only so employees
-- and anonymous clients cannot bypass erp_pos_checkout.
-- Revert: restore erp_kv_cas + grants from 20270102150000_erp_sync_kv_cas.sql.

CREATE OR REPLACE FUNCTION public.erp_kv_cas_key_allowed(p_role text, p_key text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT
    CASE
      WHEN p_key IS NULL OR p_key NOT LIKE 'erp\_%' ESCAPE '\' THEN false
      WHEN p_role IN ('admin', 'hr') THEN true
      WHEN p_role = 'employee'
        AND p_key IN ('erp_attendance_v2', 'erp_attendance_presence_v1') THEN true
      ELSE false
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
  claims jsonb := COALESCE(auth.jwt(), '{}'::jsonb);
  app_role text := COALESCE(claims->>'app_role', '');
  jwt_ws text := nullif(btrim(COALESCE(claims->>'workspace_id', claims->>'workspace', '')), '');
  ws text := nullif(btrim(COALESCE(p_workspace, '')), '');
BEGIN
  -- Session role, not current_user: this runs inside SECURITY DEFINER as owner.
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

CREATE OR REPLACE FUNCTION public.erp_kv_cas(p_workspace text, p_rows jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  ws text := nullif(btrim(COALESCE(p_workspace, '')), '');
  app_role text;
  rec jsonb;
  key text;
  payload text;
  expected bigint;
  ts_ms bigint;
  kv public.erp_sync_kv%ROWTYPE;
  committed jsonb := '[]'::jsonb;
  conflicts jsonb := '[]'::jsonb;
  new_rev bigint;
BEGIN
  IF ws IS NULL THEN
    RAISE EXCEPTION 'workspace required' USING ERRCODE = '22023';
  END IF;
  app_role := public.erp_require_kv_cas_auth(ws);

  -- Reject unauthorized keys before any row lock or payload is returned.
  FOR rec IN
    SELECT value
    FROM jsonb_array_elements(COALESCE(p_rows, '[]'::jsonb)) AS t(value)
  LOOP
    key := nullif(btrim(COALESCE(rec->>'storage_key', '')), '');
    IF key IS NULL THEN
      CONTINUE;
    END IF;
    IF NOT public.erp_kv_cas_key_allowed(app_role, key) THEN
      RAISE EXCEPTION 'erp_kv_cas_forbidden' USING ERRCODE = '42501';
    END IF;
  END LOOP;

  PERFORM set_config('erp.kv_write_mode', 'cas', true);

  FOR rec IN
    SELECT value
    FROM jsonb_array_elements(COALESCE(p_rows, '[]'::jsonb)) AS t(value)
    ORDER BY
      CASE WHEN value->>'storage_key' = 'erp_sync_tombstones_v1' THEN 0 ELSE 1 END,
      value->>'storage_key'
  LOOP
    key := nullif(btrim(COALESCE(rec->>'storage_key', '')), '');
    IF key IS NULL OR NOT public.erp_kv_cas_key_allowed(app_role, key) THEN
      CONTINUE;
    END IF;
    payload := COALESCE(rec->>'value', '');
    expected := COALESCE(NULLIF(rec->>'expected_revision', '')::bigint, 0);
    ts_ms := COALESCE(NULLIF(rec->>'updated_at_ms', '')::bigint, (EXTRACT(EPOCH FROM clock_timestamp()) * 1000)::bigint);

    SELECT * INTO kv
    FROM public.erp_sync_kv
    WHERE workspace_id = ws AND storage_key = key
    FOR UPDATE;

    IF NOT FOUND THEN
      IF expected IS DISTINCT FROM 0 THEN
        conflicts := conflicts || jsonb_build_array(jsonb_build_object(
          'storage_key', key,
          'value', '[]',
          'updated_at_ms', 0,
          'revision', 0
        ));
        CONTINUE;
      END IF;
      INSERT INTO public.erp_sync_kv (workspace_id, storage_key, value, updated_at_ms, updated_at, revision)
      VALUES (ws, key, payload, ts_ms, clock_timestamp(), 1)
      RETURNING * INTO kv;
      committed := committed || jsonb_build_array(jsonb_build_object(
        'storage_key', kv.storage_key,
        'value', kv.value,
        'updated_at_ms', kv.updated_at_ms,
        'revision', kv.revision
      ));
      CONTINUE;
    END IF;

    IF kv.revision IS DISTINCT FROM expected THEN
      conflicts := conflicts || jsonb_build_array(jsonb_build_object(
        'storage_key', kv.storage_key,
        'value', kv.value,
        'updated_at_ms', kv.updated_at_ms,
        'revision', kv.revision
      ));
      CONTINUE;
    END IF;

    new_rev := kv.revision + 1;
    UPDATE public.erp_sync_kv
    SET value = payload,
        updated_at_ms = ts_ms,
        updated_at = clock_timestamp(),
        revision = new_rev
    WHERE workspace_id = ws AND storage_key = key
    RETURNING * INTO kv;

    committed := committed || jsonb_build_array(jsonb_build_object(
      'storage_key', kv.storage_key,
      'value', kv.value,
      'updated_at_ms', kv.updated_at_ms,
      'revision', kv.revision
    ));
  END LOOP;

  RETURN jsonb_build_object('ok', true, 'committed', committed, 'conflicts', conflicts);
END;
$$;

REVOKE ALL ON FUNCTION public.erp_kv_cas_key_allowed(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.erp_kv_cas_key_allowed(text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.erp_require_kv_cas_auth(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.erp_require_kv_cas_auth(text) TO authenticated;

REVOKE ALL ON FUNCTION public.erp_kv_cas(text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.erp_kv_cas(text, jsonb) TO authenticated;

REVOKE SELECT, INSERT, UPDATE, DELETE ON TABLE public.erp_sync_kv FROM anon;
GRANT SELECT ON TABLE public.erp_sync_kv TO authenticated;
