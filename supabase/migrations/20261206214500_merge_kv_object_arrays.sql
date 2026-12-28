-- Union-merge catalog/inventory/location arrays on update so a shorter
-- device push cannot drop products that already exist in the cloud.

CREATE OR REPLACE FUNCTION public.erp_jsonb_merge_object_arrays(old_txt text, new_txt text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
DECLARE
  old_arr jsonb;
  new_arr jsonb;
  rec jsonb;
  acc jsonb := '{}'::jsonb;
  id text;
  prev jsonb;
  ta numeric;
  tb numeric;
  out_arr jsonb := '[]'::jsonb;
  k text;
BEGIN
  BEGIN old_arr := old_txt::jsonb; EXCEPTION WHEN others THEN old_arr := '[]'::jsonb; END;
  BEGIN new_arr := new_txt::jsonb; EXCEPTION WHEN others THEN RETURN new_txt; END;
  IF jsonb_typeof(old_arr) IS DISTINCT FROM 'array' OR jsonb_typeof(new_arr) IS DISTINCT FROM 'array' THEN
    RETURN new_txt;
  END IF;

  FOR rec IN SELECT value FROM jsonb_array_elements(old_arr) AS t(value) LOOP
    id := coalesce(nullif(rec->>'id',''), rec->>'sku');
    IF id IS NULL THEN CONTINUE; END IF;
    acc := acc || jsonb_build_object(id, rec);
  END LOOP;

  FOR rec IN SELECT value FROM jsonb_array_elements(new_arr) AS t(value) LOOP
    id := coalesce(nullif(rec->>'id',''), rec->>'sku');
    IF id IS NULL THEN CONTINUE; END IF;
    prev := acc -> id;
    IF prev IS NULL THEN
      acc := acc || jsonb_build_object(id, rec);
    ELSE
      ta := coalesce(nullif(prev->>'updatedAtMs','')::numeric, 0);
      tb := coalesce(nullif(rec->>'updatedAtMs','')::numeric, 0);
      IF tb >= ta THEN
        acc := acc || jsonb_build_object(id, rec);
      END IF;
    END IF;
  END LOOP;

  FOR k IN SELECT jsonb_object_keys(acc) LOOP
    out_arr := out_arr || jsonb_build_array(acc -> k);
  END LOOP;
  RETURN out_arr::text;
END;
$$;

CREATE OR REPLACE FUNCTION public.erp_sync_kv_reject_empty_overwrite()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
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

  IF NEW.storage_key IN (
    'erp_product_catalog_v1',
    'erp_inventory_v1',
    'erp_product_locations_v1',
    'erp_stock_movements_v1',
    'erp_receipts_v1'
  ) AND btrim(COALESCE(OLD.value, '')) NOT IN ('', '[]', '{}', 'null') THEN
    NEW.value := public.erp_jsonb_merge_object_arrays(OLD.value, NEW.value);
  END IF;
  RETURN NEW;
END;
$$;
