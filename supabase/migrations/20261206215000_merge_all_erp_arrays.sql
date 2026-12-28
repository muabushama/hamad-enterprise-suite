-- Union-merge every erp_* JSON array on update (not only catalog).

CREATE OR REPLACE FUNCTION public.erp_sync_kv_reject_empty_overwrite()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  old_json jsonb;
  new_json jsonb;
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
  RETURN NEW;
END;
$$;
