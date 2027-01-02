-- GATED: do not apply to production until authorized.
-- Current BEFORE UPDATE trigger union-merges every erp_* JSON array with the
-- previous cloud value, then strips tombstones. That resurrects deleted ids
-- when the tombstone row is missing, late, or uses a different identifier,
-- and it keeps stale rows whose updatedAtMs is higher than the committed payload.
--
-- Reproduction (current function):
--   OLD = [{"id":"A"},{"id":"B"}]
--   NEW = [{"id":"A"}]
--   tombstones empty
--   stored result = [{"id":"A"},{"id":"B"}]  -- B comes back
--
-- This replacement keeps:
--   * reject of empty []/{} over a non-empty protected key
--   * wipe sentinel {"_wiped":true} as an intentional empty
--   * tombstone strip after the payload is accepted
-- and drops the array union so the committed payload is stored as-is.
--
-- Revert: restore public.erp_sync_kv_reject_empty_overwrite from
-- supabase/migrations/20261224190000_strip_tombstoned_ids_on_kv_merge.sql
-- Live probe on workspace authority-verify-20270102 (2027-01-02): pushing
-- [{"id":"A"}] over [{"id":"A"},{"id":"B"}] stored both rows, and a tombstone
-- for B did not strip it — production still union-merges and may lack strip.

CREATE OR REPLACE FUNCTION public.erp_jsonb_strip_tombstoned_ids(
  storage_key text,
  value_txt text,
  tombstones_txt text
)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
DECLARE
  arr jsonb;
  tombs jsonb;
  dead jsonb;
  rec jsonb;
  id text;
  out_arr jsonb := '[]'::jsonb;
BEGIN
  BEGIN arr := value_txt::jsonb; EXCEPTION WHEN others THEN RETURN value_txt; END;
  IF jsonb_typeof(arr) IS DISTINCT FROM 'array' THEN
    RETURN value_txt;
  END IF;
  BEGIN tombs := tombstones_txt::jsonb; EXCEPTION WHEN others THEN RETURN value_txt; END;
  IF jsonb_typeof(tombs) IS DISTINCT FROM 'object' THEN
    RETURN value_txt;
  END IF;
  dead := tombs -> storage_key;
  IF dead IS NULL OR jsonb_typeof(dead) IS DISTINCT FROM 'object' THEN
    RETURN value_txt;
  END IF;

  FOR rec IN SELECT value FROM jsonb_array_elements(arr) AS t(value) LOOP
    id := coalesce(nullif(rec->>'id',''), rec->>'sku', rec->>'code', rec->>'productId');
    IF id IS NOT NULL AND (dead ? id) THEN
      CONTINUE;
    END IF;
    out_arr := out_arr || jsonb_build_array(rec);
  END LOOP;
  RETURN out_arr::text;
END;
$$;

CREATE OR REPLACE FUNCTION public.erp_sync_kv_reject_empty_overwrite()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  tomb_txt text;
BEGIN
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
      NEW.value := OLD.value;
      NEW.updated_at_ms := GREATEST(COALESCE(OLD.updated_at_ms, 0), COALESCE(NEW.updated_at_ms, 0));
      NEW.updated_at := COALESCE(OLD.updated_at, NEW.updated_at);
      RETURN NEW;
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

  RETURN NEW;
END;
$$;
