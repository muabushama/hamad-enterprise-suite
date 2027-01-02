-- Server reports, enforced KV write freeze, and KV archive protection.

CREATE TABLE IF NOT EXISTS public.erp_cutover_control (
  workspace_id text PRIMARY KEY,
  kv_writes_frozen boolean NOT NULL DEFAULT false,
  frozen_at timestamptz,
  frozen_reason text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.erp_cutover_control ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_cutover_control FORCE ROW LEVEL SECURITY;

CREATE POLICY erp_cutover_control_staff
  ON public.erp_cutover_control
  FOR SELECT TO authenticated
  USING (workspace_id = (SELECT public.erp_current_workspace()) AND (SELECT public.erp_is_staff()));

REVOKE ALL ON TABLE public.erp_cutover_control FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.erp_cutover_control TO authenticated;

CREATE OR REPLACE FUNCTION public.erp_set_kv_write_freeze(p_workspace text, p_frozen boolean, p_reason text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.erp_cutover_control (workspace_id, kv_writes_frozen, frozen_at, frozen_reason, updated_at)
  VALUES (p_workspace, p_frozen, CASE WHEN p_frozen THEN now() ELSE NULL END, p_reason, now())
  ON CONFLICT (workspace_id) DO UPDATE
    SET kv_writes_frozen = EXCLUDED.kv_writes_frozen,
        frozen_at = EXCLUDED.frozen_at,
        frozen_reason = EXCLUDED.frozen_reason,
        updated_at = now();
END;
$$;

REVOKE ALL ON FUNCTION public.erp_set_kv_write_freeze(text, boolean, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.erp_set_kv_write_freeze(text, boolean, text) TO postgres, service_role;

CREATE OR REPLACE FUNCTION public.erp_sync_kv_enforce_freeze()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  ws text := COALESCE(NEW.workspace_id, OLD.workspace_id);
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.erp_cutover_control c
    WHERE c.workspace_id = ws AND c.kv_writes_frozen
  ) THEN
    RAISE EXCEPTION 'erp_kv_write_frozen'
      USING ERRCODE = 'P0001';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS erp_sync_kv_freeze ON public.erp_sync_kv;
CREATE TRIGGER erp_sync_kv_freeze
  BEFORE INSERT OR UPDATE OR DELETE ON public.erp_sync_kv
  FOR EACH ROW
  EXECUTE FUNCTION public.erp_sync_kv_enforce_freeze();

CREATE TABLE IF NOT EXISTS public.erp_sync_kv_archive (
  workspace_id text NOT NULL,
  storage_key text NOT NULL,
  value text NOT NULL DEFAULT '',
  updated_at_ms bigint NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  archived_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, storage_key)
);

CREATE OR REPLACE FUNCTION public.erp_archive_sync_kv(p_workspace text)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  n integer;
BEGIN
  INSERT INTO public.erp_sync_kv_archive (workspace_id, storage_key, value, updated_at_ms, updated_at, archived_at)
  SELECT workspace_id, storage_key, value, updated_at_ms, updated_at, now()
  FROM public.erp_sync_kv
  WHERE workspace_id = p_workspace
  ON CONFLICT (workspace_id, storage_key) DO UPDATE
    SET value = EXCLUDED.value,
        updated_at_ms = EXCLUDED.updated_at_ms,
        updated_at = EXCLUDED.updated_at,
        archived_at = now();
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END;
$$;

REVOKE ALL ON FUNCTION public.erp_archive_sync_kv(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.erp_archive_sync_kv(text) TO postgres, service_role;

CREATE OR REPLACE FUNCTION public.erp_report_dashboard(p_workspace text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  IF p_workspace IS DISTINCT FROM public.erp_current_workspace() THEN
    RAISE EXCEPTION 'workspace mismatch';
  END IF;
  RETURN jsonb_build_object(
    'salesTotal', COALESCE((
      SELECT SUM(subtotal - discount) FROM public.erp_invoices
      WHERE workspace_id = p_workspace AND deleted_at IS NULL AND doc_kind = 'invoice'
    ), 0),
    'purchaseTotal', COALESCE((
      SELECT SUM(COALESCE(subtotal_egp, amount_egp, 0)) FROM public.erp_purchase_invoices
      WHERE workspace_id = p_workspace AND deleted_at IS NULL
    ), 0),
    'inventoryQty', COALESCE((
      SELECT SUM(qty) FROM public.erp_stock_lots
      WHERE workspace_id = p_workspace AND deleted_at IS NULL
    ), 0),
    'customers', COALESCE((
      SELECT COUNT(*) FROM public.erp_parties
      WHERE workspace_id = p_workspace AND kind = 'customer' AND deleted_at IS NULL
    ), 0),
    'employees', COALESCE((
      SELECT COUNT(*) FROM public.erp_employees
      WHERE workspace_id = p_workspace AND deleted_at IS NULL
    ), 0),
    'treasury', COALESCE((
      SELECT SUM(CASE
        WHEN COALESCE(tx_type, extra->>'type') IN ('in', 'receipt', 'inflow', 'وارد') THEN COALESCE(amount, 0)
        ELSE -COALESCE(amount, 0)
      END) FROM public.erp_treasury_transactions
      WHERE workspace_id = p_workspace AND deleted_at IS NULL
    ), 0)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.erp_report_profit_loss(p_workspace text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  sales numeric := 0;
  purchases numeric := 0;
  cogs numeric := 0;
  inventory_cost numeric := 0;
BEGIN
  IF p_workspace IS DISTINCT FROM public.erp_current_workspace() THEN
    RAISE EXCEPTION 'workspace mismatch';
  END IF;
  SELECT COALESCE(SUM(l.credit - l.debit), 0) INTO sales
  FROM public.erp_journal_lines l
  JOIN public.erp_journal_entries e ON e.workspace_id = l.workspace_id AND e.id = l.entry_id
  WHERE l.workspace_id = p_workspace AND e.status = 'posted' AND e.deleted_at IS NULL
    AND l.account_code LIKE '4%';
  SELECT COALESCE(SUM(l.debit - l.credit), 0) INTO purchases
  FROM public.erp_journal_lines l
  JOIN public.erp_journal_entries e ON e.workspace_id = l.workspace_id AND e.id = l.entry_id
  WHERE l.workspace_id = p_workspace AND e.status = 'posted' AND e.deleted_at IS NULL
    AND l.account_code LIKE '5%';
  SELECT COALESCE(SUM(l.debit - l.credit), 0) INTO cogs
  FROM public.erp_journal_lines l
  JOIN public.erp_journal_entries e ON e.workspace_id = l.workspace_id AND e.id = l.entry_id
  WHERE l.workspace_id = p_workspace AND e.status = 'posted' AND e.deleted_at IS NULL
    AND l.account_code LIKE '51%';
  SELECT COALESCE(SUM(lot.qty * COALESCE(p.last_purchase_price, 0)), 0) INTO inventory_cost
  FROM public.erp_stock_lots lot
  LEFT JOIN public.erp_products p
    ON p.workspace_id = lot.workspace_id
   AND (p.sku = lot.sku OR p.id = lot.product_id OR p.warehouse_sku = lot.sku)
   AND p.deleted_at IS NULL
  WHERE lot.workspace_id = p_workspace AND lot.deleted_at IS NULL;
  RETURN jsonb_build_object(
    'totalSalesExTax', sales,
    'totalPurchasesExTax', purchases,
    'cogs', cogs,
    'openingInventoryPurchase', inventory_cost,
    'closingInventoryPurchase', inventory_cost,
    'grossProfit', sales - cogs
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.erp_report_financial(p_workspace text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  IF p_workspace IS DISTINCT FROM public.erp_current_workspace() THEN
    RAISE EXCEPTION 'workspace mismatch';
  END IF;
  RETURN COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
      'code', x.account_code,
      'debit', x.debit,
      'credit', x.credit,
      'net', x.debit - x.credit
    ))
    FROM (
      SELECT l.account_code,
             SUM(l.debit) AS debit,
             SUM(l.credit) AS credit
      FROM public.erp_journal_lines l
      JOIN public.erp_journal_entries e
        ON e.workspace_id = l.workspace_id AND e.id = l.entry_id
      WHERE l.workspace_id = p_workspace
        AND e.status = 'posted'
        AND e.deleted_at IS NULL
      GROUP BY l.account_code
      ORDER BY l.account_code
    ) x
  ), '[]'::jsonb);
END;
$$;

REVOKE ALL ON FUNCTION public.erp_report_dashboard(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.erp_report_profit_loss(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.erp_report_financial(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.erp_report_dashboard(text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.erp_report_profit_loss(text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.erp_report_financial(text) TO authenticated, service_role;

CREATE INDEX IF NOT EXISTS erp_invoices_ws_date_idx
  ON public.erp_invoices (workspace_id, doc_date DESC)
  WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS erp_employees_ws_status_idx
  ON public.erp_employees (workspace_id, status)
  WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS erp_products_ws_name_idx
  ON public.erp_products (workspace_id, name_ar)
  WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS erp_parties_ws_kind_idx
  ON public.erp_parties (workspace_id, kind)
  WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS erp_attendance_ws_date_idx
  ON public.erp_attendance (workspace_id, session_date DESC)
  WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS erp_journal_entries_ws_status_idx
  ON public.erp_journal_entries (workspace_id, status, entry_date DESC)
  WHERE deleted_at IS NULL;
