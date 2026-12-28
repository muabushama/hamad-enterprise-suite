-- Protect ERP KV from empty overwrites, tighten RLS, restore catalog from invoices.
-- Does not DELETE business rows.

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
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_erp_sync_kv_reject_empty_overwrite ON public.erp_sync_kv;
CREATE TRIGGER trg_erp_sync_kv_reject_empty_overwrite
  BEFORE UPDATE ON public.erp_sync_kv
  FOR EACH ROW
  EXECUTE FUNCTION public.erp_sync_kv_reject_empty_overwrite();

CREATE OR REPLACE FUNCTION public.erp_sync_kv_protect_nonempty_delete()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF OLD.storage_key IN (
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
  ) AND btrim(COALESCE(OLD.value, '')) NOT IN ('', '[]', '{}', 'null') THEN
    RETURN NULL;
  END IF;
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_erp_sync_kv_protect_nonempty_delete ON public.erp_sync_kv;
CREATE TRIGGER trg_erp_sync_kv_protect_nonempty_delete
  BEFORE DELETE ON public.erp_sync_kv
  FOR EACH ROW
  EXECUTE FUNCTION public.erp_sync_kv_protect_nonempty_delete();

DROP POLICY IF EXISTS erp_sync_kv_app_role_access ON public.erp_sync_kv;
CREATE POLICY erp_sync_kv_app_role_access
  ON public.erp_sync_kv
  FOR ALL
  TO authenticated
  USING (
    workspace_id <> ''
    AND (
      COALESCE((SELECT auth.jwt()) ->> 'app_role', '') = ANY (ARRAY['admin'::text, 'hr'::text])
      OR (
        COALESCE((SELECT auth.jwt()) ->> 'app_role', '') = 'employee'
        AND storage_key = ANY (ARRAY['erp_attendance_v2'::text, 'erp_attendance_presence_v1'::text])
      )
    )
  )
  WITH CHECK (
    workspace_id <> ''
    AND storage_key LIKE 'erp\_%' ESCAPE '\'
    AND (
      COALESCE((SELECT auth.jwt()) ->> 'app_role', '') = ANY (ARRAY['admin'::text, 'hr'::text])
      OR (
        COALESCE((SELECT auth.jwt()) ->> 'app_role', '') = 'employee'
        AND storage_key = ANY (ARRAY['erp_attendance_v2'::text, 'erp_attendance_presence_v1'::text])
      )
    )
  );

REVOKE ALL ON TABLE public.google_oauth_tokens FROM anon, authenticated;
DROP POLICY IF EXISTS google_oauth_tokens_no_client ON public.google_oauth_tokens;
CREATE POLICY google_oauth_tokens_no_client
  ON public.google_oauth_tokens
  FOR ALL
  TO anon, authenticated
  USING (false)
  WITH CHECK (false);

DROP POLICY IF EXISTS erp_access_sessions_no_client ON public.erp_access_sessions;
CREATE POLICY erp_access_sessions_no_client
  ON public.erp_access_sessions
  FOR ALL
  TO anon, authenticated
  USING (false)
  WITH CHECK (false);

DROP POLICY IF EXISTS erp_device_challenges_no_client ON public.erp_device_challenges;
CREATE POLICY erp_device_challenges_no_client
  ON public.erp_device_challenges
  FOR ALL
  TO anon, authenticated
  USING (false)
  WITH CHECK (false);

DROP POLICY IF EXISTS erp_employee_devices_no_client ON public.erp_employee_devices;
CREATE POLICY erp_employee_devices_no_client
  ON public.erp_employee_devices
  FOR ALL
  TO anon, authenticated
  USING (false)
  WITH CHECK (false);

WITH lines AS (
  SELECT 1 AS src, jsonb_array_elements(COALESCE(inv->'items', '[]'::jsonb)) AS it
  FROM public.erp_sync_kv kv,
       jsonb_array_elements(kv.value::jsonb) inv
  WHERE kv.workspace_id = 'eltemna-group'
    AND kv.storage_key = 'erp_purchase_invoice_rows_v1'
  UNION ALL
  SELECT 2, jsonb_array_elements(COALESCE(inv->'invoiceItems', inv->'items', '[]'::jsonb))
  FROM public.erp_sync_kv kv,
       jsonb_array_elements(kv.value::jsonb) inv
  WHERE kv.workspace_id = 'eltemna-group'
    AND kv.storage_key IN ('erp_sales_invoice_rows_v1', 'erp_pos_invoice_rows_v1', 'erp_quotes_v1')
),
norm AS (
  SELECT
    COALESCE(NULLIF(it->>'productId', ''), NULLIF(it->>'sku', ''), 'CAT-' || substr(md5(COALESCE(it->>'name', '')), 1, 10)) AS id,
    src,
    it
  FROM lines
  WHERE btrim(COALESCE(it->>'productId', it->>'sku', it->>'name', '')) <> ''
),
picked AS (
  SELECT DISTINCT ON (id) *
  FROM norm
  ORDER BY id, src ASC
),
built AS (
  SELECT jsonb_agg(
    jsonb_strip_nulls(
      jsonb_build_object(
        'id', id,
        'sku', COALESCE(NULLIF(it->>'sku', ''), id),
        'nameAr', COALESCE(NULLIF(it->>'name', ''), NULLIF(it->>'nameAr', ''), 'صنف'),
        'nameEn', COALESCE(NULLIF(it->>'nameEn', ''), ''),
        'barcode', COALESCE(it->>'barcode', ''),
        'barcodeType', COALESCE(NULLIF(it->>'barcodeType', ''), 'code128'),
        'description', COALESCE(it->>'description', ''),
        'productStatement', COALESCE(it->>'productStatement', ''),
        'categoryId', COALESCE(it->>'categoryId', ''),
        'categoryPath', COALESCE(it->>'categoryPath', ''),
        'brand', COALESCE(it->>'brand', ''),
        'brandId', COALESCE(it->>'brandId', ''),
        'brandPath', COALESCE(it->>'brandPath', ''),
        'originCountry', COALESCE(it->>'originCountry', ''),
        'productType', COALESCE(NULLIF(it->>'productType', ''), 'single'),
        'notForSale', CASE WHEN it->>'notForSale' IN ('true', 't', '1') THEN true ELSE false END,
        'showInSales', CASE WHEN it->>'showInSales' IN ('false', 'f', '0') THEN false ELSE true END,
        'salePrice', COALESCE(NULLIF(it->>'salePrice', '')::numeric, 0),
        'defaultPurchasePrice', COALESCE(
          NULLIF(it->>'defaultPurchasePrice', '')::numeric,
          NULLIF(it->>'unitPrice', '')::numeric,
          0
        ),
        'saleUnits', COALESCE(it->'saleUnits', '[]'::jsonb),
        'unitPiece', COALESCE(NULLIF(it->>'unitPiece', ''), 'قطعة'),
        'preferredUnit', COALESCE(NULLIF(it->>'preferredUnit', ''), 'قطعة'),
        'stockEntryMode', 'via_purchase',
        'updatedAtMs', (EXTRACT(EPOCH FROM now()) * 1000)::bigint
      )
    )
    ORDER BY id
  ) AS catalog
  FROM picked
)
UPDATE public.erp_sync_kv kv
SET value = built.catalog::text,
    updated_at_ms = (EXTRACT(EPOCH FROM now()) * 1000)::bigint,
    updated_at = now()
FROM built
WHERE kv.workspace_id = 'eltemna-group'
  AND kv.storage_key = 'erp_product_catalog_v1'
  AND btrim(COALESCE(kv.value, '')) IN ('', '[]', 'null')
  AND built.catalog IS NOT NULL
  AND jsonb_typeof(built.catalog) = 'array'
  AND jsonb_array_length(built.catalog) > 0;

UPDATE public.erp_sync_kv
SET value = jsonb_set(value::jsonb, '{erp_product_catalog_v1}', '{}'::jsonb, true)::text,
    updated_at_ms = (EXTRACT(EPOCH FROM now()) * 1000)::bigint,
    updated_at = now()
WHERE workspace_id = 'eltemna-group'
  AND storage_key = 'erp_sync_tombstones_v1'
  AND value::jsonb ? 'erp_product_catalog_v1';

UPDATE public.erp_sync_kv
SET value = (
  SELECT COALESCE(jsonb_agg(DISTINCT x ORDER BY x), '[]'::jsonb)::text
  FROM jsonb_array_elements_text(value::jsonb) AS x
),
    updated_at_ms = (EXTRACT(EPOCH FROM now()) * 1000)::bigint,
    updated_at = now()
WHERE workspace_id = 'eltemna-group'
  AND storage_key = 'erp_contract_renewal_alerts_sent'
  AND jsonb_typeof(value::jsonb) = 'array';
