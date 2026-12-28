-- After union-merge, drop rows whose ids are in erp_sync_tombstones_v1
-- so deletes from one device stay deleted on the cloud.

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
  old_json jsonb;
  new_json jsonb;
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

  IF NEW.storage_key LIKE 'erp\_%' ESCAPE '\'
     AND NEW.storage_key IS DISTINCT FROM 'erp_sync_tombstones_v1'
     AND btrim(COALESCE(OLD.value, '')) NOT IN ('', '[]', '{}', 'null') THEN
    BEGIN old_json := OLD.value::jsonb; EXCEPTION WHEN others THEN old_json := NULL; END;
    BEGIN new_json := NEW.value::jsonb; EXCEPTION WHEN others THEN new_json := NULL; END;
    IF jsonb_typeof(old_json) = 'array' AND jsonb_typeof(new_json) = 'array' THEN
      NEW.value := public.erp_jsonb_merge_object_arrays(OLD.value, NEW.value);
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
