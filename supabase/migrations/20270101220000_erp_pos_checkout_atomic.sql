-- Authoritative POS checkout + shared inventory balances.
-- KV JSON remains the ERP document store. Balances + row locks prevent oversell
-- from concurrent POS devices and from other stock-writing KV upserts.

CREATE TABLE IF NOT EXISTS public.erp_stock_balances (
  workspace_id text NOT NULL,
  sku text NOT NULL,
  qty numeric NOT NULL DEFAULT 0 CHECK (qty >= 0),
  side_a numeric NOT NULL DEFAULT 0 CHECK (side_a >= 0),
  side_b numeric NOT NULL DEFAULT 0 CHECK (side_b >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, sku)
);

CREATE TABLE IF NOT EXISTS public.erp_stock_applied_movements (
  workspace_id text NOT NULL,
  movement_id text NOT NULL,
  sku text NOT NULL,
  qty_in numeric NOT NULL DEFAULT 0,
  qty_out numeric NOT NULL DEFAULT 0,
  ref_type text,
  ref_id text,
  PRIMARY KEY (workspace_id, movement_id)
);

CREATE INDEX IF NOT EXISTS erp_stock_applied_ref_idx
  ON public.erp_stock_applied_movements (workspace_id, ref_type, ref_id);

CREATE TABLE IF NOT EXISTS public.erp_checkout_commits (
  workspace_id text NOT NULL,
  idempotency_key text NOT NULL,
  invoice_id text NOT NULL,
  response jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, idempotency_key)
);

CREATE UNIQUE INDEX IF NOT EXISTS erp_checkout_commits_invoice_idx
  ON public.erp_checkout_commits (workspace_id, invoice_id);

ALTER TABLE public.erp_stock_balances ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_stock_applied_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_checkout_commits ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.erp_stock_balances FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.erp_stock_applied_movements FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.erp_checkout_commits FROM PUBLIC, anon, authenticated;

CREATE POLICY erp_stock_balances_read
  ON public.erp_stock_balances
  FOR SELECT TO authenticated
  USING (COALESCE(auth.jwt()->>'app_role', '') IN ('admin', 'hr'));

CREATE POLICY erp_checkout_commits_read
  ON public.erp_checkout_commits
  FOR SELECT TO authenticated
  USING (COALESCE(auth.jwt()->>'app_role', '') IN ('admin', 'hr'));

GRANT SELECT ON TABLE public.erp_stock_balances TO authenticated;
GRANT SELECT ON TABLE public.erp_checkout_commits TO authenticated;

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
  IF COALESCE(auth.jwt()->>'app_role', '') NOT IN ('admin', 'hr') THEN
    RAISE EXCEPTION 'not authorized' USING ERRCODE = '42501';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.erp_jsonb_text_array(src text)
RETURNS jsonb
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
DECLARE
  parsed jsonb;
BEGIN
  BEGIN parsed := src::jsonb; EXCEPTION WHEN others THEN RETURN '[]'::jsonb; END;
  IF jsonb_typeof(parsed) IS DISTINCT FROM 'array' THEN
    RETURN '[]'::jsonb;
  END IF;
  RETURN parsed;
END;
$$;

CREATE OR REPLACE FUNCTION public.erp_stock_alias_map(p_catalog jsonb)
RETURNS jsonb
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
DECLARE
  rec jsonb;
  canonical text;
  alias text;
  acc jsonb := '{}'::jsonb;
BEGIN
  IF jsonb_typeof(p_catalog) IS DISTINCT FROM 'array' THEN
    RETURN acc;
  END IF;
  FOR rec IN SELECT value FROM jsonb_array_elements(p_catalog) LOOP
    canonical := nullif(btrim(COALESCE(rec->>'warehouseSku', rec->>'sku', rec->>'id', '')), '');
    IF canonical IS NULL THEN CONTINUE; END IF;
    FOREACH alias IN ARRAY ARRAY[
      canonical,
      nullif(btrim(COALESCE(rec->>'warehouseSku','')), ''),
      nullif(btrim(COALESCE(rec->>'sku','')), ''),
      nullif(btrim(COALESCE(rec->>'id','')), '')
    ] LOOP
      IF alias IS NOT NULL THEN
        acc := acc || jsonb_build_object(alias, canonical) || jsonb_build_object(lower(alias), canonical);
      END IF;
    END LOOP;
  END LOOP;
  RETURN acc;
END;
$$;

CREATE OR REPLACE FUNCTION public.erp_canonical_sku(p_aliases jsonb, p_sku text, p_product_id text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
DECLARE
  raw text := nullif(btrim(COALESCE(p_sku, p_product_id, '')), '');
BEGIN
  IF raw IS NULL THEN RETURN NULL; END IF;
  RETURN COALESCE(p_aliases->>raw, p_aliases->>lower(raw), raw);
END;
$$;

CREATE OR REPLACE FUNCTION public.erp_kv_lock(p_workspace text, p_key text)
RETURNS text
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v text;
BEGIN
  SELECT value INTO v
  FROM public.erp_sync_kv
  WHERE workspace_id = p_workspace AND storage_key = p_key
  FOR UPDATE;
  IF NOT FOUND THEN
    INSERT INTO public.erp_sync_kv (workspace_id, storage_key, value, updated_at_ms)
    VALUES (p_workspace, p_key, '[]', (EXTRACT(EPOCH FROM clock_timestamp()) * 1000)::bigint)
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
  INSERT INTO public.erp_sync_kv (workspace_id, storage_key, value, updated_at_ms, updated_at)
  VALUES (
    p_workspace,
    p_key,
    p_value::text,
    (EXTRACT(EPOCH FROM clock_timestamp()) * 1000)::bigint,
    clock_timestamp()
  )
  ON CONFLICT (workspace_id, storage_key) DO UPDATE
  SET value = EXCLUDED.value,
      updated_at_ms = EXCLUDED.updated_at_ms,
      updated_at = EXCLUDED.updated_at;
END;
$$;

CREATE OR REPLACE FUNCTION public.erp_jsonb_upsert_by_id(p_old jsonb, p_rows jsonb)
RETURNS jsonb
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
DECLARE
  rec jsonb;
  id text;
  acc jsonb := '{}'::jsonb;
  k text;
  out_arr jsonb := '[]'::jsonb;
  src jsonb := COALESCE(p_old, '[]'::jsonb);
  extra jsonb := COALESCE(p_rows, '[]'::jsonb);
BEGIN
  IF jsonb_typeof(src) IS DISTINCT FROM 'array' THEN src := '[]'::jsonb; END IF;
  IF jsonb_typeof(extra) IS DISTINCT FROM 'array' THEN extra := '[]'::jsonb; END IF;
  FOR rec IN SELECT value FROM jsonb_array_elements(src) LOOP
    id := coalesce(nullif(rec->>'id',''), rec->>'sku');
    IF id IS NULL THEN CONTINUE; END IF;
    acc := acc || jsonb_build_object(id, rec);
  END LOOP;
  FOR rec IN SELECT value FROM jsonb_array_elements(extra) LOOP
    id := coalesce(nullif(rec->>'id',''), rec->>'sku');
    IF id IS NULL THEN CONTINUE; END IF;
    acc := acc || jsonb_build_object(id, rec);
  END LOOP;
  FOR k IN SELECT jsonb_object_keys(acc) LOOP
    out_arr := out_arr || jsonb_build_array(acc -> k);
  END LOOP;
  RETURN out_arr;
END;
$$;

CREATE OR REPLACE FUNCTION public.erp_stock_seed_sku(
  p_workspace text,
  p_sku text,
  p_aliases jsonb,
  p_movements jsonb,
  p_inventory jsonb,
  p_catalog jsonb
)
RETURNS void
LANGUAGE plpgsql
SET search_path = public
AS $$
#variable_conflict use_column
DECLARE
  qty numeric := 0;
  rec jsonb;
  sku text;
  has_move boolean := false;
BEGIN
  INSERT INTO public.erp_stock_balances (workspace_id, sku, qty)
  VALUES (p_workspace, p_sku, 0)
  ON CONFLICT (workspace_id, sku) DO NOTHING;

  FOR rec IN SELECT value FROM jsonb_array_elements(COALESCE(p_movements, '[]'::jsonb)) LOOP
    sku := public.erp_canonical_sku(p_aliases, rec->>'sku', rec->>'productId');
    IF sku IS DISTINCT FROM p_sku THEN CONTINUE; END IF;
    has_move := true;
    qty := qty + COALESCE((rec->>'qtyIn')::numeric, 0) - COALESCE((rec->>'qtyOut')::numeric, 0);
  END LOOP;

  IF NOT has_move THEN
    qty := 0;
    FOR rec IN SELECT value FROM jsonb_array_elements(COALESCE(p_inventory, '[]'::jsonb)) LOOP
      sku := public.erp_canonical_sku(p_aliases, COALESCE(rec->>'productCode', rec->>'id'), NULL);
      IF sku IS DISTINCT FROM p_sku THEN CONTINUE; END IF;
      qty := qty + COALESCE((rec->>'qty')::numeric, 0);
    END LOOP;
    IF qty <= 0 THEN
      FOR rec IN SELECT value FROM jsonb_array_elements(COALESCE(p_catalog, '[]'::jsonb)) LOOP
        sku := public.erp_canonical_sku(p_aliases, rec->>'warehouseSku', rec->>'id');
        IF sku IS DISTINCT FROM p_sku AND public.erp_canonical_sku(p_aliases, rec->>'sku', rec->>'id') IS DISTINCT FROM p_sku THEN
          CONTINUE;
        END IF;
        qty := GREATEST(qty, COALESCE((rec->>'openingQty')::numeric, 0));
      END LOOP;
    END IF;
  END IF;

  UPDATE public.erp_stock_balances
  SET qty = GREATEST(0, qty), updated_at = now()
  WHERE workspace_id = p_workspace AND sku = p_sku AND qty = 0 AND has_move IS NOT FALSE;
END;
$$;

CREATE OR REPLACE FUNCTION public.erp_stock_apply_movement_deltas()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  rec jsonb;
  movements jsonb;
  catalog jsonb;
  aliases jsonb;
  sku text;
  mid text;
  q_in numeric;
  q_out numeric;
  net numeric;
  cur numeric;
  side_a numeric;
  side_b numeric;
BEGIN
  IF NEW.storage_key IS DISTINCT FROM 'erp_stock_movements_v1' THEN
    RETURN NEW;
  END IF;

  movements := public.erp_jsonb_text_array(NEW.value);
  SELECT public.erp_jsonb_text_array(value) INTO catalog
  FROM public.erp_sync_kv
  WHERE workspace_id = NEW.workspace_id AND storage_key = 'erp_product_catalog_v1';
  aliases := public.erp_stock_alias_map(COALESCE(catalog, '[]'::jsonb));

  FOR rec IN
    SELECT value FROM jsonb_array_elements(movements) ORDER BY value->>'id'
  LOOP
    mid := nullif(rec->>'id', '');
    IF mid IS NULL THEN CONTINUE; END IF;
    IF EXISTS (
      SELECT 1 FROM public.erp_stock_applied_movements
      WHERE workspace_id = NEW.workspace_id AND movement_id = mid
    ) THEN
      CONTINUE;
    END IF;

    sku := public.erp_canonical_sku(aliases, rec->>'sku', rec->>'productId');
    IF sku IS NULL THEN CONTINUE; END IF;
    q_in := COALESCE((rec->>'qtyIn')::numeric, 0);
    q_out := COALESCE((rec->>'qtyOut')::numeric, 0);
    net := q_in - q_out;

    INSERT INTO public.erp_stock_balances (workspace_id, sku, qty)
    VALUES (NEW.workspace_id, sku, 0)
    ON CONFLICT (workspace_id, sku) DO NOTHING;

    PERFORM 1 FROM public.erp_stock_balances
    WHERE workspace_id = NEW.workspace_id AND sku = sku
    FOR UPDATE;

    SELECT qty, side_a, side_b INTO cur, side_a, side_b
    FROM public.erp_stock_balances
    WHERE workspace_id = NEW.workspace_id AND sku = sku;

    IF cur + net < -0.0001 THEN
      RAISE EXCEPTION 'INSUFFICIENT_STOCK:%:%:%', sku, GREATEST(cur, 0), q_out
        USING ERRCODE = 'P0001';
    END IF;

    UPDATE public.erp_stock_balances
    SET qty = GREATEST(0, cur + net),
        updated_at = now()
    WHERE workspace_id = NEW.workspace_id AND sku = sku;

    INSERT INTO public.erp_stock_applied_movements (
      workspace_id, movement_id, sku, qty_in, qty_out, ref_type, ref_id
    ) VALUES (
      NEW.workspace_id, mid, sku, q_in, q_out, rec->>'refType', rec->>'refId'
    );
  END LOOP;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS erp_stock_apply_movement_deltas_trg ON public.erp_sync_kv;
CREATE TRIGGER erp_stock_apply_movement_deltas_trg
  AFTER INSERT OR UPDATE OF value ON public.erp_sync_kv
  FOR EACH ROW
  WHEN (NEW.storage_key = 'erp_stock_movements_v1')
  EXECUTE FUNCTION public.erp_stock_apply_movement_deltas();

CREATE OR REPLACE FUNCTION public.erp_stock_seed_workspace(p_workspace text)
RETURNS void
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  movements jsonb;
  inventory jsonb;
  catalog jsonb;
  aliases jsonb;
  rec jsonb;
  sku text;
  nets jsonb := '{}'::jsonb;
  q_in numeric;
  q_out numeric;
  mid text;
BEGIN
  SELECT public.erp_jsonb_text_array(value) INTO movements FROM public.erp_sync_kv
    WHERE workspace_id = p_workspace AND storage_key = 'erp_stock_movements_v1';
  SELECT public.erp_jsonb_text_array(value) INTO inventory FROM public.erp_sync_kv
    WHERE workspace_id = p_workspace AND storage_key = 'erp_inventory_v1';
  SELECT public.erp_jsonb_text_array(value) INTO catalog FROM public.erp_sync_kv
    WHERE workspace_id = p_workspace AND storage_key = 'erp_product_catalog_v1';
  aliases := public.erp_stock_alias_map(COALESCE(catalog, '[]'::jsonb));

  FOR rec IN SELECT value FROM jsonb_array_elements(COALESCE(movements, '[]'::jsonb)) LOOP
    mid := nullif(rec->>'id', '');
    sku := public.erp_canonical_sku(aliases, rec->>'sku', rec->>'productId');
    IF sku IS NULL THEN CONTINUE; END IF;
    q_in := COALESCE((rec->>'qtyIn')::numeric, 0);
    q_out := COALESCE((rec->>'qtyOut')::numeric, 0);
    IF mid IS NOT NULL THEN
      INSERT INTO public.erp_stock_applied_movements (
        workspace_id, movement_id, sku, qty_in, qty_out, ref_type, ref_id
      ) VALUES (
        p_workspace, mid, sku, q_in, q_out, rec->>'refType', rec->>'refId'
      ) ON CONFLICT DO NOTHING;
    END IF;
    nets := jsonb_set(nets, ARRAY[sku], to_jsonb(COALESCE((nets->>sku)::numeric, 0) + q_in - q_out));
  END LOOP;

  FOR rec IN SELECT value FROM jsonb_array_elements(COALESCE(catalog, '[]'::jsonb)) LOOP
    sku := nullif(btrim(COALESCE(rec->>'warehouseSku', rec->>'sku', rec->>'id', '')), '');
    IF sku IS NULL THEN CONTINUE; END IF;
    IF nets ? sku THEN
      INSERT INTO public.erp_stock_balances (workspace_id, sku, qty)
      VALUES (p_workspace, sku, GREATEST(0, COALESCE((nets->>sku)::numeric, 0)))
      ON CONFLICT (workspace_id, sku) DO UPDATE
      SET qty = EXCLUDED.qty, updated_at = now()
      WHERE public.erp_stock_balances.qty = 0;
    ELSE
      PERFORM public.erp_stock_seed_sku(
        p_workspace, sku, aliases,
        COALESCE(movements, '[]'::jsonb),
        COALESCE(inventory, '[]'::jsonb),
        COALESCE(catalog, '[]'::jsonb)
      );
    END IF;
  END LOOP;
END;
$$;

CREATE OR REPLACE FUNCTION public.erp_inventory_apply_delta(
  p_inventory jsonb,
  p_sku text,
  p_aliases jsonb,
  p_delta numeric,
  p_meta jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
DECLARE
  rows jsonb := COALESCE(p_inventory, '[]'::jsonb);
  rec jsonb;
  idx int := 0;
  left_qty numeric := p_delta;
  sku text;
  take numeric;
  qty numeric;
  out_arr jsonb := '[]'::jsonb;
  changed boolean;
BEGIN
  IF jsonb_typeof(rows) IS DISTINCT FROM 'array' THEN
    rows := '[]'::jsonb;
  END IF;
  FOR rec IN SELECT value FROM jsonb_array_elements(rows) LOOP
    sku := public.erp_canonical_sku(p_aliases, COALESCE(rec->>'productCode', rec->>'id'), NULL);
    changed := false;
    IF sku = p_sku AND left_qty < 0 THEN
      qty := COALESCE((rec->>'qty')::numeric, 0);
      take := GREATEST(left_qty, -qty);
      IF take <> 0 THEN
        rec := jsonb_set(rec, '{qty}', to_jsonb(qty + take));
        rec := jsonb_set(rec, '{updatedAtMs}', to_jsonb((EXTRACT(EPOCH FROM clock_timestamp()) * 1000)::bigint));
        left_qty := left_qty - take;
        changed := true;
      END IF;
    END IF;
    out_arr := out_arr || jsonb_build_array(rec);
    idx := idx + 1;
  END LOOP;
  RETURN out_arr;
END;
$$;

CREATE OR REPLACE FUNCTION public.erp_pos_checkout(
  p_workspace_id text,
  p_idempotency_key text,
  p_payload jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  ws text := nullif(btrim(COALESCE(p_workspace_id, '')), '');
  idem text := nullif(btrim(COALESCE(p_idempotency_key, '')), '');
  existing public.erp_checkout_commits%ROWTYPE;
  catalog jsonb;
  aliases jsonb;
  movements jsonb;
  inventory jsonb;
  invoices jsonb;
  pos_invoices jsonb;
  journals jsonb;
  treasury jsonb;
  need_sku text;
  need_name text;
  need_qty numeric;
  need_side_a numeric;
  need_side_b numeric;
  pieces_per numeric;
  base_qty numeric;
  side text;
  unit_name text;
  rec record;
  cur_qty numeric;
  cur_a numeric;
  cur_b numeric;
  remaining jsonb := '[]'::jsonb;
  new_movements jsonb := '[]'::jsonb;
  new_journals jsonb := '[]'::jsonb;
  ts_ms bigint := (EXTRACT(EPOCH FROM clock_timestamp()) * 1000)::bigint;
  invoice jsonb := p_payload->'invoice';
  v_invoice_id text;
  mv_id text;
  deducted int := 0;
  result jsonb;
  kv_rows jsonb := '[]'::jsonb;
  k text;
  keys text[] := ARRAY[
    'erp_inventory_v1',
    'erp_journal_entries_v3',
    'erp_pos_invoice_rows_v1',
    'erp_product_catalog_v1',
    'erp_sales_invoice_rows_v1',
    'erp_stock_movements_v1',
    'erp_treasury_transactions_v1'
  ];
BEGIN
  PERFORM public.erp_require_pos_checkout_auth();
  IF ws IS NULL OR idem IS NULL THEN
    RAISE EXCEPTION 'workspace and idempotency key required' USING ERRCODE = '22023';
  END IF;
  v_invoice_id := nullif(invoice->>'id', '');
  IF v_invoice_id IS NULL THEN
    RAISE EXCEPTION 'invoice id required' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO existing
  FROM public.erp_checkout_commits
  WHERE workspace_id = ws AND idempotency_key = idem
  FOR UPDATE;
  IF FOUND THEN
    RETURN existing.response;
  END IF;

  SELECT * INTO existing
  FROM public.erp_checkout_commits
  WHERE workspace_id = ws AND invoice_id = v_invoice_id
  FOR UPDATE;
  IF FOUND THEN
    RETURN existing.response || jsonb_build_object('duplicate', true);
  END IF;

  FOREACH k IN ARRAY keys LOOP
    PERFORM public.erp_kv_lock(ws, k);
  END LOOP;

  catalog := public.erp_jsonb_text_array(public.erp_kv_lock(ws, 'erp_product_catalog_v1'));
  aliases := public.erp_stock_alias_map(catalog);
  movements := public.erp_jsonb_text_array(public.erp_kv_lock(ws, 'erp_stock_movements_v1'));
  inventory := public.erp_jsonb_text_array(public.erp_kv_lock(ws, 'erp_inventory_v1'));
  invoices := public.erp_jsonb_text_array(public.erp_kv_lock(ws, 'erp_sales_invoice_rows_v1'));
  pos_invoices := public.erp_jsonb_text_array(public.erp_kv_lock(ws, 'erp_pos_invoice_rows_v1'));
  journals := public.erp_jsonb_text_array(public.erp_kv_lock(ws, 'erp_journal_entries_v3'));
  treasury := public.erp_jsonb_text_array(public.erp_kv_lock(ws, 'erp_treasury_transactions_v1'));

  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(movements) m
    WHERE m.value->>'refType' = 'sales_invoice' AND m.value->>'refId' = v_invoice_id
  ) THEN
    result := jsonb_build_object(
      'ok', true,
      'duplicate', true,
      'invoice', invoice,
      'remaining', '[]'::jsonb,
      'deducted', 0,
      'kv_rows', '[]'::jsonb
    );
    INSERT INTO public.erp_checkout_commits (workspace_id, idempotency_key, invoice_id, response)
    VALUES (ws, idem, v_invoice_id, result)
    ON CONFLICT (workspace_id, idempotency_key) DO NOTHING;
    RETURN result;
  END IF;

  -- Aggregate needs by canonical SKU (sorted to lock in order).
  FOR rec IN
    SELECT
      public.erp_canonical_sku(aliases, e.line->>'sku', e.line->>'productId') AS sku,
      MIN(e.line->>'name') AS name,
      SUM(
        CASE WHEN e.line->>'side' = 'pair'
          THEN (COALESCE((e.line->>'qty')::numeric, 0) * COALESCE(e.ppu, 1) * 2)
          ELSE (COALESCE((e.line->>'qty')::numeric, 0) * COALESCE(e.ppu, 1))
        END
      ) AS pieces,
      SUM(CASE WHEN e.line->>'side' IN ('a', 'pair') THEN COALESCE((e.line->>'qty')::numeric, 0) ELSE 0 END) AS side_a,
      SUM(CASE WHEN e.line->>'side' IN ('b', 'pair') THEN COALESCE((e.line->>'qty')::numeric, 0) ELSE 0 END) AS side_b,
      MIN(e.line->>'productId') AS product_id
    FROM (
      SELECT
        line,
        COALESCE(
          NULLIF((line->>'piecesPerUnit')::numeric, 0),
          (
            SELECT NULLIF((u->>'piecesPerUnit')::numeric, 0)
            FROM jsonb_array_elements(COALESCE(line->'saleUnits', '[]'::jsonb)) u
            WHERE btrim(COALESCE(u->>'unitName', '')) = btrim(COALESCE(line->>'unit', 'قطعة'))
            LIMIT 1
          ),
          1
        ) AS ppu
      FROM jsonb_array_elements(COALESCE(p_payload->'items', '[]'::jsonb)) AS t(line)
      WHERE COALESCE((line->>'qty')::numeric, 0) > 0
    ) e
    GROUP BY 1
    ORDER BY 1
  LOOP
    need_sku := rec.sku;
    IF need_sku IS NULL THEN
      RAISE EXCEPTION 'line missing sku' USING ERRCODE = '22023';
    END IF;
    need_name := rec.name;
    need_qty := rec.pieces;
    need_side_a := rec.side_a;
    need_side_b := rec.side_b;

    INSERT INTO public.erp_stock_balances (workspace_id, sku, qty)
    VALUES (ws, need_sku, 0)
    ON CONFLICT (workspace_id, sku) DO NOTHING;

    PERFORM public.erp_stock_seed_sku(ws, need_sku, aliases, movements, inventory, catalog);

    SELECT qty, side_a, side_b INTO cur_qty, cur_a, cur_b
    FROM public.erp_stock_balances
    WHERE workspace_id = ws AND sku = need_sku
    FOR UPDATE;

    IF COALESCE(cur_qty, 0) + 0.001 < need_qty THEN
      RAISE EXCEPTION 'INSUFFICIENT_STOCK:%:%:%:%', need_sku, GREATEST(COALESCE(cur_qty, 0), 0), need_qty, need_name
        USING ERRCODE = 'P0001';
    END IF;
    IF need_side_a > 0 AND COALESCE(cur_a, 0) + 0.001 < need_side_a THEN
      RAISE EXCEPTION 'INSUFFICIENT_STOCK:%:%:%:%', need_sku, COALESCE(cur_a, 0), need_side_a, need_name
        USING ERRCODE = 'P0001';
    END IF;
    IF need_side_b > 0 AND COALESCE(cur_b, 0) + 0.001 < need_side_b THEN
      RAISE EXCEPTION 'INSUFFICIENT_STOCK:%:%:%:%', need_sku, COALESCE(cur_b, 0), need_side_b, need_name
        USING ERRCODE = 'P0001';
    END IF;

    UPDATE public.erp_stock_balances
    SET qty = GREATEST(0, qty - need_qty),
        side_a = GREATEST(0, side_a - need_side_a),
        side_b = GREATEST(0, side_b - need_side_b),
        updated_at = now()
    WHERE workspace_id = ws AND sku = need_sku;

    SELECT qty INTO cur_qty FROM public.erp_stock_balances WHERE workspace_id = ws AND sku = need_sku;
    remaining := remaining || jsonb_build_array(jsonb_build_object(
      'sku', need_sku,
      'productId', rec.product_id,
      'remaining', cur_qty
    ));

    deducted := deducted + 1;
    mv_id := 'SM-POS-' || v_invoice_id || '-' || deducted;
    new_movements := new_movements || jsonb_build_array(jsonb_build_object(
      'id', mv_id,
      'sku', need_sku,
      'productName', need_name,
      'date', COALESCE(invoice->>'date', CURRENT_DATE::text),
      'refType', 'sales_invoice',
      'refId', v_invoice_id,
      'qtyIn', 0,
      'qtyOut', need_qty,
      'updatedAtMs', ts_ms,
      'note', COALESCE(p_payload->'customer'->>'name', '')
    ));
    inventory := public.erp_inventory_apply_delta(inventory, need_sku, aliases, -need_qty, '{}'::jsonb);
  END LOOP;

  IF deducted = 0 THEN
    RAISE EXCEPTION 'أضف أصنافاً إلى السلة' USING ERRCODE = '22023';
  END IF;

  -- Mark applied ids first so the movements trigger does not double-deduct.
  INSERT INTO public.erp_stock_applied_movements (workspace_id, movement_id, sku, qty_in, qty_out, ref_type, ref_id)
  SELECT ws, m->>'id', m->>'sku', 0, COALESCE((m->>'qtyOut')::numeric, 0), 'sales_invoice', v_invoice_id
  FROM jsonb_array_elements(new_movements) m
  ON CONFLICT DO NOTHING;

  movements := public.erp_jsonb_upsert_by_id(movements, new_movements);
  invoices := public.erp_jsonb_upsert_by_id(invoices, jsonb_build_array(invoice || jsonb_build_object('channel', 'pos', 'updatedAtMs', ts_ms)));
  pos_invoices := public.erp_jsonb_upsert_by_id(pos_invoices, jsonb_build_array(invoice || jsonb_build_object('channel', 'pos', 'updatedAtMs', ts_ms)));
  new_journals := COALESCE(p_payload->'journals', '[]'::jsonb);
  journals := public.erp_jsonb_upsert_by_id(journals, new_journals);
  IF p_payload->'treasury' IS NOT NULL AND jsonb_typeof(p_payload->'treasury') = 'object' THEN
    treasury := public.erp_jsonb_upsert_by_id(treasury, jsonb_build_array(p_payload->'treasury'));
  END IF;

  PERFORM public.erp_kv_set(ws, 'erp_stock_movements_v1', movements);
  PERFORM public.erp_kv_set(ws, 'erp_inventory_v1', inventory);
  PERFORM public.erp_kv_set(ws, 'erp_product_catalog_v1', catalog);
  PERFORM public.erp_kv_set(ws, 'erp_sales_invoice_rows_v1', invoices);
  PERFORM public.erp_kv_set(ws, 'erp_pos_invoice_rows_v1', pos_invoices);
  PERFORM public.erp_kv_set(ws, 'erp_journal_entries_v3', journals);
  PERFORM public.erp_kv_set(ws, 'erp_treasury_transactions_v1', treasury);

  kv_rows := jsonb_build_array(
    jsonb_build_object('storage_key', 'erp_stock_movements_v1', 'value', movements::text, 'updated_at_ms', ts_ms),
    jsonb_build_object('storage_key', 'erp_inventory_v1', 'value', inventory::text, 'updated_at_ms', ts_ms),
    jsonb_build_object('storage_key', 'erp_product_catalog_v1', 'value', catalog::text, 'updated_at_ms', ts_ms),
    jsonb_build_object('storage_key', 'erp_sales_invoice_rows_v1', 'value', invoices::text, 'updated_at_ms', ts_ms),
    jsonb_build_object('storage_key', 'erp_pos_invoice_rows_v1', 'value', pos_invoices::text, 'updated_at_ms', ts_ms),
    jsonb_build_object('storage_key', 'erp_journal_entries_v3', 'value', journals::text, 'updated_at_ms', ts_ms),
    jsonb_build_object('storage_key', 'erp_treasury_transactions_v1', 'value', treasury::text, 'updated_at_ms', ts_ms)
  );

  result := jsonb_build_object(
    'ok', true,
    'duplicate', false,
    'invoice', invoice,
    'remaining', remaining,
    'deducted', deducted,
    'kv_rows', kv_rows
  );

  INSERT INTO public.erp_checkout_commits (workspace_id, idempotency_key, invoice_id, response)
  VALUES (ws, idem, v_invoice_id, result);

  RETURN result;
END;
$$;

REVOKE ALL ON FUNCTION public.erp_pos_checkout(text, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.erp_pos_checkout(text, text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.erp_require_pos_checkout_auth() TO authenticated;

DO $$
DECLARE
  ws text;
BEGIN
  FOR ws IN SELECT DISTINCT workspace_id FROM public.erp_sync_kv LOOP
    PERFORM public.erp_stock_seed_workspace(ws);
  END LOOP;
END $$;
