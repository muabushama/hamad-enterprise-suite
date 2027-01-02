-- Hot-path indexes for hydrate/POS search and authorized realtime publication.

CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX IF NOT EXISTS erp_products_ws_updated_idx
  ON public.erp_products (workspace_id, updated_at DESC)
  WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS erp_invoices_ws_updated_idx
  ON public.erp_invoices (workspace_id, updated_at DESC)
  WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS erp_parties_ws_updated_idx
  ON public.erp_parties (workspace_id, updated_at DESC)
  WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS erp_stock_lots_ws_updated_idx
  ON public.erp_stock_lots (workspace_id, updated_at DESC)
  WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS erp_stock_movements_ws_updated_idx
  ON public.erp_stock_movements (workspace_id, created_at DESC);
CREATE INDEX IF NOT EXISTS erp_purchase_invoices_ws_updated_idx
  ON public.erp_purchase_invoices (workspace_id, updated_at DESC)
  WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS erp_employees_ws_updated_idx
  ON public.erp_employees (workspace_id, updated_at DESC)
  WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS erp_journal_entries_ws_updated_idx
  ON public.erp_journal_entries (workspace_id, updated_at DESC)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS erp_invoices_ws_pos_idx
  ON public.erp_invoices (workspace_id, channel, doc_kind, doc_date DESC)
  WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS erp_stock_movements_ws_sku_idx
  ON public.erp_stock_movements (workspace_id, sku, created_at DESC);
CREATE INDEX IF NOT EXISTS erp_stock_lots_ws_sku_idx
  ON public.erp_stock_lots (workspace_id, sku)
  WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS erp_stock_holds_ws_sku_idx
  ON public.erp_stock_holds (workspace_id, sku);
CREATE INDEX IF NOT EXISTS erp_invoice_lines_ws_invoice_idx
  ON public.erp_invoice_lines (workspace_id, invoice_id);

CREATE INDEX IF NOT EXISTS erp_products_name_ar_trgm_idx
  ON public.erp_products USING gin (name_ar gin_trgm_ops)
  WHERE name_ar IS NOT NULL;
CREATE INDEX IF NOT EXISTS erp_products_sku_trgm_idx
  ON public.erp_products USING gin (sku gin_trgm_ops)
  WHERE sku IS NOT NULL;
CREATE INDEX IF NOT EXISTS erp_products_warehouse_sku_trgm_idx
  ON public.erp_products USING gin (warehouse_sku gin_trgm_ops)
  WHERE warehouse_sku IS NOT NULL;
CREATE INDEX IF NOT EXISTS erp_product_barcodes_barcode_trgm_idx
  ON public.erp_product_barcodes USING gin (barcode gin_trgm_ops);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    CREATE PUBLICATION supabase_realtime;
  END IF;
END $$;

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'erp_products',
    'erp_product_barcodes',
    'erp_product_sale_units',
    'erp_product_prices',
    'erp_invoices',
    'erp_invoice_lines',
    'erp_stock_lots',
    'erp_stock_movements',
    'erp_stock_balances',
    'erp_stock_holds',
    'erp_checkout_commits',
    'erp_parties',
    'erp_purchase_invoices',
    'erp_purchase_invoice_lines',
    'erp_journal_entries',
    'erp_attendance',
    'erp_attendance_presence',
    'erp_notifications',
    'erp_payroll_runs',
    'erp_payroll_lines',
    'erp_employees'
  ] LOOP
    BEGIN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', t);
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
  END LOOP;
END $$;
