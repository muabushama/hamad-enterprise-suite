-- GATED: do not apply to production until authorized.
-- Server-controlled revisions + atomic compare-and-swap so a full-array upsert
-- cannot drop concurrent creates/edits/deletes under the same storage key.
-- Direct table writes from clients are rejected; checkout writes bump revision.
-- Revert: drop erp_kv_cas, restore erp_kv_lock/erp_kv_set from
-- 20270101220000_erp_pos_checkout_atomic.sql and the trigger function from
-- 20270102140000_erp_sync_kv_payload_replace.sql, then drop column revision.

ALTER TABLE public.erp_sync_kv
  ADD COLUMN IF NOT EXISTS revision bigint NOT NULL DEFAULT 0;

CREATE OR REPLACE FUNCTION public.erp_sync_kv_reject_empty_overwrite()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  write_mode text;
  tomb_txt text;
  stripped text;
BEGIN
  write_mode := COALESCE(NULLIF(current_setting('erp.kv_write_mode', true), ''), '');
  -- Superuser/owner (migrations, checkout definer) may write. Clients must use CAS.
  IF current_user NOT IN ('postgres', 'supabase_admin', 'service_role')
     AND write_mode NOT IN ('cas', 'checkout') THEN
    RAISE EXCEPTION 'erp_kv_cas_required' USING ERRCODE = '42501';
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.storage_key IN (
      'erp_product_catalog_v1',
      'erp_inventory_v1',
      'erp_stock_movements_v1',
      'erp_employees_v1',
      'erp_customers_v1',
      'erp_suppliers_v1',
      'erp_product_locations_v1',
      'erp_receipts_v1',
      'erp_sales_invoice_rows_v1',
      'erp_pos_invoice_rows_v1',
      'erp_purchase_invoice_rows_v1'
    ) THEN
      IF btrim(COALESCE(NEW.value, '')) IN ('', '[]', '{}', 'null')
         AND btrim(COALESCE(OLD.value, '')) NOT IN ('', '[]', '{}', 'null') THEN
        SELECT kv.value INTO tomb_txt
        FROM public.erp_sync_kv kv
        WHERE kv.workspace_id = NEW.workspace_id
          AND kv.storage_key = 'erp_sync_tombstones_v1';
        stripped := public.erp_jsonb_strip_tombstoned_ids(
          NEW.storage_key,
          OLD.value,
          COALESCE(tomb_txt, '{}')
        );
        IF btrim(COALESCE(stripped, '')) NOT IN ('', '[]', '{}', 'null') THEN
          NEW.value := OLD.value;
          NEW.updated_at_ms := GREATEST(COALESCE(OLD.updated_at_ms, 0), COALESCE(NEW.updated_at_ms, 0));
          NEW.updated_at := COALESCE(OLD.updated_at, NEW.updated_at);
          NEW.revision := OLD.revision;
          RETURN NEW;
        END IF;
      END IF;
    END IF;

    IF NEW.storage_key IS DISTINCT FROM 'erp_sync_tombstones_v1' THEN
      SELECT kv.value INTO tomb_txt
      FROM public.erp_sync_kv kv
      WHERE kv.workspace_id = NEW.workspace_id
        AND kv.storage_key = 'erp_sync_tombstones_v1';
      IF tomb_txt IS NOT NULL THEN
        NEW.value := public.erp_jsonb_strip_tombstoned_ids(NEW.storage_key, NEW.value, tomb_txt);
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_erp_sync_kv_reject_empty_overwrite ON public.erp_sync_kv;
CREATE TRIGGER trg_erp_sync_kv_reject_empty_overwrite
  BEFORE INSERT OR UPDATE ON public.erp_sync_kv
  FOR EACH ROW
  EXECUTE FUNCTION public.erp_sync_kv_reject_empty_overwrite();

CREATE OR REPLACE FUNCTION public.erp_kv_lock(p_workspace text, p_key text)
RETURNS text
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v text;
BEGIN
  PERFORM set_config('erp.kv_write_mode', 'checkout', true);
  SELECT value INTO v
  FROM public.erp_sync_kv
  WHERE workspace_id = p_workspace AND storage_key = p_key
  FOR UPDATE;
  IF NOT FOUND THEN
    INSERT INTO public.erp_sync_kv (workspace_id, storage_key, value, updated_at_ms, revision)
    VALUES (p_workspace, p_key, '[]', (EXTRACT(EPOCH FROM clock_timestamp()) * 1000)::bigint, 0)
    ON CONFLICT (workspace_id, storage_key) DO NOTHING;
    SELECT value INTO v
    FROM public.erp_sync_kv
    WHERE workspace_id = p_workspace AND storage_key = p_key
    FOR UPDATE;
  END IF;
  RETURN COALESCE(v, '[]');
END;
$$;

CREATE OR REPLACE FUNCTION public.erp_kv_set(p_workspace text, p_key text, p_value jsonb)
RETURNS void
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  PERFORM set_config('erp.kv_write_mode', 'checkout', true);
  INSERT INTO public.erp_sync_kv (workspace_id, storage_key, value, updated_at_ms, updated_at, revision)
  VALUES (
    p_workspace,
    p_key,
    p_value::text,
    (EXTRACT(EPOCH FROM clock_timestamp()) * 1000)::bigint,
    clock_timestamp(),
    1
  )
  ON CONFLICT (workspace_id, storage_key) DO UPDATE
  SET value = EXCLUDED.value,
      updated_at_ms = EXCLUDED.updated_at_ms,
      updated_at = EXCLUDED.updated_at,
      revision = public.erp_sync_kv.revision + 1;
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
  PERFORM set_config('erp.kv_write_mode', 'cas', true);

  FOR rec IN
    SELECT value
    FROM jsonb_array_elements(COALESCE(p_rows, '[]'::jsonb)) AS t(value)
    ORDER BY
      CASE WHEN value->>'storage_key' = 'erp_sync_tombstones_v1' THEN 0 ELSE 1 END,
      value->>'storage_key'
  LOOP
    key := nullif(btrim(COALESCE(rec->>'storage_key', '')), '');
    IF key IS NULL OR key NOT LIKE 'erp\_%' ESCAPE '\' THEN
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

REVOKE ALL ON FUNCTION public.erp_kv_cas(text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.erp_kv_cas(text, jsonb) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.erp_kv_lock(text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.erp_kv_set(text, text, jsonb) FROM PUBLIC, anon, authenticated;

REVOKE INSERT, UPDATE ON TABLE public.erp_sync_kv FROM anon, authenticated;
GRANT SELECT ON TABLE public.erp_sync_kv TO anon, authenticated;
