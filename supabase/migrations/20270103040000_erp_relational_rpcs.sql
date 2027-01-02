-- Canonical stock layer + complete financial RPCs. Isolated / gated.

CREATE OR REPLACE FUNCTION public.erp_begin_rpc_write()
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  PERFORM set_config('erp.rpc_write', 'on', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.erp_canonical_stock_id(p_workspace text, p_sku_or_product_id text)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  raw text := nullif(btrim(COALESCE(p_sku_or_product_id, '')), '');
  found text;
BEGIN
  IF raw IS NULL THEN
    RETURN NULL;
  END IF;
  SELECT COALESCE(NULLIF(btrim(p.warehouse_sku), ''), NULLIF(btrim(p.sku), ''), p.id)
    INTO found
  FROM public.erp_products p
  WHERE p.workspace_id = p_workspace
    AND p.deleted_at IS NULL
    AND (
      p.id = raw OR p.sku = raw OR p.warehouse_sku = raw
      OR lower(p.id) = lower(raw) OR lower(COALESCE(p.sku, '')) = lower(raw)
      OR lower(COALESCE(p.warehouse_sku, '')) = lower(raw)
    )
  ORDER BY CASE
    WHEN p.id = raw THEN 0
    WHEN p.warehouse_sku = raw THEN 1
    WHEN p.sku = raw THEN 2
    ELSE 3
  END
  LIMIT 1;
  RETURN COALESCE(found, raw);
END;
$$;

CREATE OR REPLACE FUNCTION public.erp_product_stock_factors(p_workspace text, p_canonical text, p_side text)
RETURNS TABLE(pieces_per_unit numeric, pair_factor numeric, product_id text, product_name text)
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  SELECT
    COALESCE(NULLIF(p.pieces_per_unit, 0), 1)::numeric,
    CASE
      WHEN p.pack_kind = 'pair' AND COALESCE(p_side, '') = 'pair' THEN 2::numeric
      ELSE 1::numeric
    END,
    p.id,
    COALESCE(p.name_ar, p.name_en, p.id)
  FROM public.erp_products p
  WHERE p.workspace_id = p_workspace
    AND p.deleted_at IS NULL
    AND public.erp_canonical_stock_id(p_workspace, COALESCE(p.warehouse_sku, p.sku, p.id)) = p_canonical
  LIMIT 1;
  IF NOT FOUND THEN
    pieces_per_unit := 1;
    pair_factor := 1;
    product_id := NULL;
    product_name := p_canonical;
    RETURN NEXT;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.erp_lock_and_apply_stock(
  p_workspace text,
  p_sku_or_product_id text,
  p_qty_in numeric,
  p_qty_out numeric,
  p_side_a numeric,
  p_side_b numeric,
  p_movement_id text,
  p_ref_type text,
  p_ref_id text,
  p_product_name text,
  p_note text,
  p_reject_negative boolean DEFAULT true
)
RETURNS numeric
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  canonical text;
  cur_qty numeric(18,4);
  cur_a numeric(18,4);
  cur_b numeric(18,4);
  new_qty numeric(18,4);
  qin numeric(18,4) := COALESCE(p_qty_in, 0);
  qout numeric(18,4) := COALESCE(p_qty_out, 0);
  sa numeric(18,4) := COALESCE(p_side_a, 0);
  sb numeric(18,4) := COALESCE(p_side_b, 0);
BEGIN
  canonical := public.erp_canonical_stock_id(p_workspace, p_sku_or_product_id);
  IF canonical IS NULL THEN
    RAISE EXCEPTION 'line missing sku' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.erp_stock_balances AS b (workspace_id, sku, qty, side_a, side_b, updated_at)
  VALUES (p_workspace, canonical, 0, 0, 0, now())
  ON CONFLICT (workspace_id, sku) DO NOTHING;

  SELECT b.qty, b.side_a, b.side_b
    INTO cur_qty, cur_a, cur_b
  FROM public.erp_stock_balances b
  WHERE b.workspace_id = p_workspace AND b.sku = canonical
  FOR UPDATE;

  new_qty := COALESCE(cur_qty, 0) + qin - qout;
  IF p_reject_negative AND new_qty < -0.0001 THEN
    RAISE EXCEPTION 'INSUFFICIENT_STOCK:%:%:%:%', canonical, COALESCE(cur_qty, 0), qout, p_product_name
      USING ERRCODE = 'P0001';
  END IF;
  IF p_reject_negative AND sa > 0 AND COALESCE(cur_a, 0) + 0.0001 < sa THEN
    RAISE EXCEPTION 'INSUFFICIENT_STOCK:%:%:%:%', canonical, COALESCE(cur_a, 0), sa, p_product_name
      USING ERRCODE = 'P0001';
  END IF;
  IF p_reject_negative AND sb > 0 AND COALESCE(cur_b, 0) + 0.0001 < sb THEN
    RAISE EXCEPTION 'INSUFFICIENT_STOCK:%:%:%:%', canonical, COALESCE(cur_b, 0), sb, p_product_name
      USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.erp_stock_balances b
  SET qty = COALESCE(b.qty, 0) + qin - qout,
      side_a = COALESCE(b.side_a, 0) + CASE WHEN qin > 0 THEN sa ELSE 0 END - CASE WHEN qout > 0 THEN sa ELSE 0 END,
      side_b = COALESCE(b.side_b, 0) + CASE WHEN qin > 0 THEN sb ELSE 0 END - CASE WHEN qout > 0 THEN sb ELSE 0 END,
      updated_at = now()
  WHERE b.workspace_id = p_workspace AND b.sku = canonical
  RETURNING b.qty INTO new_qty;

  INSERT INTO public.erp_stock_applied_movements (
    workspace_id, movement_id, sku, qty_in, qty_out, ref_type, ref_id
  ) VALUES (
    p_workspace, p_movement_id, canonical, qin, qout, p_ref_type, p_ref_id
  )
  ON CONFLICT DO NOTHING;

  INSERT INTO public.erp_stock_movements (
    workspace_id, id, sku, product_id, product_name, moved_on, ref_type, ref_id, qty_in, qty_out, note
  ) VALUES (
    p_workspace, p_movement_id, canonical, NULL, p_product_name, CURRENT_DATE, p_ref_type, p_ref_id, qin, qout, p_note
  );

  RETURN new_qty;
END;
$$;

CREATE OR REPLACE FUNCTION public.erp_account_lookup(p_workspace text, p_code text)
RETURNS TABLE(account_code text, account_name text)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT c.code, c.name
  FROM public.chart_of_accounts c
  WHERE c.workspace_id = p_workspace AND c.code = p_code
  UNION ALL
  SELECT p_code, p_code
  WHERE NOT EXISTS (
    SELECT 1 FROM public.chart_of_accounts c
    WHERE c.workspace_id = p_workspace AND c.code = p_code
  )
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.erp_gov_code(p_workspace text, p_key text, p_fallback text)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  mapped text;
BEGIN
  SELECT NULLIF(btrim(g.settings->'operationMap'->>p_key), '')
    INTO mapped
  FROM public.erp_accounting_governance g
  WHERE g.workspace_id = p_workspace
  LIMIT 1;
  RETURN COALESCE(mapped, p_fallback);
END;
$$;

CREATE OR REPLACE FUNCTION public.erp_post_journal_internal(
  p_workspace text,
  p_id text,
  p_date date,
  p_description text,
  p_reference text,
  p_reference_type text,
  p_party_type text,
  p_party_id text,
  p_party_name text,
  p_lines jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  line jsonb;
  n int := 0;
  debit_sum numeric(18,4) := 0;
  credit_sum numeric(18,4) := 0;
  acc_code text;
  acc_name text;
BEGIN
  PERFORM public.erp_begin_rpc_write();
  IF p_lines IS NULL OR jsonb_typeof(p_lines) IS DISTINCT FROM 'array' OR jsonb_array_length(p_lines) = 0 THEN
    RAISE EXCEPTION 'empty journal' USING ERRCODE = '22023';
  END IF;
  FOR line IN SELECT value FROM jsonb_array_elements(p_lines) LOOP
    n := n + 1;
    debit_sum := debit_sum + COALESCE((line->>'debit')::numeric, 0);
    credit_sum := credit_sum + COALESCE((line->>'credit')::numeric, 0);
    acc_code := nullif(btrim(COALESCE(line->>'accountCode', line->>'account_code', '')), '');
    IF acc_code IS NULL THEN
      RAISE EXCEPTION 'journal line missing account' USING ERRCODE = '22023';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.chart_of_accounts c
      WHERE c.workspace_id = p_workspace AND c.code = acc_code
    ) THEN
      RAISE EXCEPTION 'unknown account %', acc_code USING ERRCODE = '22023';
    END IF;
  END LOOP;
  IF abs(debit_sum - credit_sum) > 0.009 THEN
    RAISE EXCEPTION 'unbalanced journal % != %', debit_sum, credit_sum USING ERRCODE = '22023';
  END IF;
  IF debit_sum = 0 THEN
    RAISE EXCEPTION 'empty journal' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.erp_journal_entries (
    workspace_id, id, entry_date, description, reference, reference_type, status,
    party_type, party_id, party_name, created_by, posted_by
  ) VALUES (
    p_workspace, p_id, p_date, p_description, p_reference, p_reference_type, 'posted',
    p_party_type, p_party_id, p_party_name, COALESCE(public.erp_current_employee_id(), 'rpc'), 'rpc'
  )
  ON CONFLICT (workspace_id, id) DO NOTHING;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  n := 0;
  FOR line IN SELECT value FROM jsonb_array_elements(p_lines) LOOP
    n := n + 1;
    acc_code := COALESCE(line->>'accountCode', line->>'account_code');
    SELECT a.account_name INTO acc_name FROM public.erp_account_lookup(p_workspace, acc_code) a;
    INSERT INTO public.erp_journal_lines (
      workspace_id, id, entry_id, line_no, account_code, account_name, debit, credit, description
    ) VALUES (
      p_workspace, p_id || '-L' || n, p_id, n, acc_code, acc_name,
      COALESCE((line->>'debit')::numeric, 0), COALESCE((line->>'credit')::numeric, 0),
      line->>'description'
    )
    ON CONFLICT (workspace_id, id) DO NOTHING;
  END LOOP;
END;
$$;

CREATE OR REPLACE FUNCTION public.erp_jl(p_code text, p_name text, p_debit numeric, p_credit numeric, p_desc text DEFAULT NULL)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT jsonb_build_object(
    'accountCode', p_code,
    'accountName', p_name,
    'debit', COALESCE(p_debit, 0),
    'credit', COALESCE(p_credit, 0),
    'description', p_desc
  );
$$;

CREATE OR REPLACE FUNCTION public.erp_sale_stock_pieces(p_workspace text, p_line jsonb)
RETURNS TABLE(canonical text, pieces numeric, side_a numeric, side_b numeric, product_name text)
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  raw text := COALESCE(p_line->>'sku', p_line->>'productId', p_line->>'product_id');
  can text;
  ppu numeric := 1;
  pack text;
  qty numeric := COALESCE((p_line->>'qty')::numeric, 0);
  side text := COALESCE(p_line->>'side', '');
BEGIN
  can := public.erp_canonical_stock_id(p_workspace, raw);
  SELECT COALESCE(NULLIF(p.pieces_per_unit, 0), 1), p.pack_kind, COALESCE(p.name_ar, p_line->>'name')
    INTO ppu, pack, product_name
  FROM public.erp_products p
  WHERE p.workspace_id = p_workspace AND p.deleted_at IS NULL
    AND public.erp_canonical_stock_id(p_workspace, COALESCE(p.warehouse_sku, p.sku, p.id)) = can
  LIMIT 1;
  ppu := COALESCE(ppu, 1);
  canonical := can;
  pieces := qty * ppu * CASE WHEN pack = 'pair' AND side = 'pair' THEN 2 ELSE 1 END;
  side_a := CASE WHEN side IN ('a', 'pair') THEN qty ELSE 0 END;
  side_b := CASE WHEN side IN ('b', 'pair') THEN qty ELSE 0 END;
  product_name := COALESCE(product_name, p_line->>'name', can);
  RETURN NEXT;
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
  ws text;
  idem text := nullif(btrim(COALESCE(p_idempotency_key, '')), '');
  invoice jsonb;
  v_invoice_id text;
  existing jsonb;
  line jsonb;
  rec record;
  deducted int := 0;
  remaining jsonb := '[]'::jsonb;
  new_qty numeric;
  mv_id text;
  customers text; sales text; discount_acc text; cogs_acc text; inv_acc text; cash_acc text; bank_acc text;
  cust_name text; cust_code text;
  subtotal numeric(18,4); discount numeric(18,4); net numeric(18,4); paid numeric(18,4); cogs_amt numeric(18,4) := 0;
  sale_lines jsonb := '[]'::jsonb;
  pay_via text;
  ts timestamptz := now();
  v_party_id text;
  v_party_name text;
  line_no int := 0;
BEGIN
  PERFORM public.erp_require_permission('manageSales');
  PERFORM public.erp_begin_rpc_write();
  ws := public.erp_require_workspace(p_workspace_id);
  IF idem IS NULL THEN
    RAISE EXCEPTION 'idempotency key required' USING ERRCODE = '22023';
  END IF;

  SELECT c.response INTO existing
  FROM public.erp_checkout_commits c
  WHERE c.workspace_id = ws AND c.idempotency_key = idem;
  IF existing IS NOT NULL THEN
    RETURN existing;
  END IF;

  invoice := COALESCE(p_payload->'invoice', p_payload);
  v_invoice_id := nullif(btrim(COALESCE(invoice->>'id', '')), '');
  IF v_invoice_id IS NULL THEN
    RAISE EXCEPTION 'invoice id required' USING ERRCODE = '22023';
  END IF;
  v_party_id := nullif(invoice->>'customerId', '');
  v_party_name := COALESCE(invoice->>'customer', invoice->>'party_name', '');
  subtotal := COALESCE((invoice->>'subtotal')::numeric, 0);
  discount := COALESCE((invoice->>'discount')::numeric, 0);
  net := subtotal - discount;
  paid := COALESCE((invoice->>'paidAmount')::numeric, 0);
  pay_via := CASE WHEN invoice->>'paymentMethod' = 'cash' THEN 'cash' ELSE 'bank' END;

  INSERT INTO public.erp_invoices (
    workspace_id, id, channel, doc_kind, party_id, party_name, type, doc_date, status, confirmed,
    subtotal, discount, discount_pct, tax, total, amount_display, paid_amount, credit_amount, overpay_amount,
    payment_method, tendered_amount, change_amount, salesperson, branch, warehouse, extra, updated_at
  ) VALUES (
    ws, v_invoice_id, 'pos', 'invoice', v_party_id, v_party_name, invoice->>'type',
    COALESCE(NULLIF(invoice->>'date','')::date, CURRENT_DATE),
    COALESCE(invoice->>'status', 'confirmed'), true,
    subtotal, discount, (invoice->>'discountPct')::numeric, 0, net, invoice->>'amount',
    paid, COALESCE((invoice->>'creditAmount')::numeric, 0), COALESCE((invoice->>'overpayAmount')::numeric, 0),
    invoice->>'paymentMethod', (invoice->>'tenderedAmount')::numeric, (invoice->>'changeAmount')::numeric,
    invoice->>'salesperson', invoice->>'branch', invoice->>'warehouse', invoice, ts
  )
  ON CONFLICT (workspace_id, id) DO UPDATE
    SET confirmed = true, status = EXCLUDED.status, extra = EXCLUDED.extra, updated_at = ts;

  FOR line IN SELECT value FROM jsonb_array_elements(COALESCE(p_payload->'items', invoice->'invoiceItems', '[]'::jsonb)) LOOP
    line_no := line_no + 1;
    INSERT INTO public.erp_invoice_lines (
      workspace_id, id, invoice_id, line_no, product_id, sku, name, qty, unit,
      unit_price, line_total, discount, cost_price, side, color_id, warehouse, extra
    ) VALUES (
      ws, COALESCE(nullif(line->>'id',''), v_invoice_id || '-L' || line_no),
      v_invoice_id, line_no, nullif(line->>'productId',''),
      public.erp_canonical_stock_id(ws, COALESCE(line->>'sku', line->>'productId')),
      line->>'name', COALESCE((line->>'qty')::numeric, 0), COALESCE(line->>'unit', 'قطعة'),
      COALESCE((line->>'unitPrice')::numeric, (line->>'price')::numeric, 0),
      COALESCE((line->>'lineTotal')::numeric, (line->>'total')::numeric, 0),
      COALESCE((line->>'discount')::numeric, 0), (line->>'costPrice')::numeric,
      line->>'side', line->>'colorId', COALESCE(line->>'warehouse', invoice->>'warehouse'), line
    )
    ON CONFLICT (workspace_id, id) DO NOTHING;
    cogs_amt := cogs_amt + COALESCE((line->>'costPrice')::numeric, 0) * COALESCE((line->>'qty')::numeric, 0);
  END LOOP;

  FOR rec IN
    SELECT s.canonical, SUM(s.pieces) AS pieces, SUM(s.side_a) AS side_a, SUM(s.side_b) AS side_b, MIN(s.product_name) AS product_name
    FROM jsonb_array_elements(COALESCE(p_payload->'items', invoice->'invoiceItems', '[]'::jsonb)) t(line)
    CROSS JOIN LATERAL public.erp_sale_stock_pieces(ws, t.line) s
    WHERE COALESCE((t.line->>'qty')::numeric, 0) > 0
    GROUP BY s.canonical
    ORDER BY s.canonical
  LOOP
    deducted := deducted + 1;
    mv_id := 'SM-POS-' || v_invoice_id || '-' || deducted;
    new_qty := public.erp_lock_and_apply_stock(
      ws, rec.canonical, 0, rec.pieces, rec.side_a, rec.side_b,
      mv_id, 'sales_invoice', v_invoice_id, rec.product_name, v_party_name, true
    );
    remaining := remaining || jsonb_build_array(jsonb_build_object('sku', rec.canonical, 'remaining', new_qty));
  END LOOP;

  IF deducted = 0 THEN
    RAISE EXCEPTION 'أضف أصنافاً إلى السلة' USING ERRCODE = '22023';
  END IF;

  customers := public.erp_gov_code(ws, 'customers', '142');
  sales := public.erp_gov_code(ws, 'salesRevenue', '41');
  discount_acc := public.erp_gov_code(ws, 'salesDiscount', '422');
  cogs_acc := public.erp_gov_code(ws, 'cogs', '51');
  inv_acc := public.erp_gov_code(ws, 'inventory', '1411');
  cash_acc := public.erp_gov_code(ws, 'cash', '1461');
  bank_acc := public.erp_gov_code(ws, 'bank', '1462');
  SELECT a.account_name INTO cust_name FROM public.erp_account_lookup(ws, customers) a;
  SELECT a.account_code INTO cust_code FROM public.erp_account_lookup(ws, customers) a;

  sale_lines := jsonb_build_array(
    public.erp_jl(customers, cust_name, net, 0, invoice->>'statement'),
    public.erp_jl(sales, (SELECT account_name FROM public.erp_account_lookup(ws, sales)), 0, subtotal, NULL)
  );
  IF discount > 0 THEN
    sale_lines := sale_lines || public.erp_jl(discount_acc, (SELECT account_name FROM public.erp_account_lookup(ws, discount_acc)), discount, 0, NULL);
  END IF;
  PERFORM public.erp_post_journal_internal(
    ws, 'JE-' || v_invoice_id || '-SALE', COALESCE(NULLIF(invoice->>'date','')::date, CURRENT_DATE),
    'فاتورة بيع - ' || v_party_name, v_invoice_id, 'sales_invoice', 'customer', v_party_id, v_party_name, sale_lines
  );
  IF cogs_amt > 0 THEN
    PERFORM public.erp_post_journal_internal(
      ws, 'JE-' || v_invoice_id || '-COGS', COALESCE(NULLIF(invoice->>'date','')::date, CURRENT_DATE),
      'تكلفة بضاعة نقطة بيع ' || v_invoice_id, v_invoice_id, 'cogs', 'customer', v_party_id, v_party_name,
      jsonb_build_array(
        public.erp_jl(cogs_acc, (SELECT account_name FROM public.erp_account_lookup(ws, cogs_acc)), cogs_amt, 0, NULL),
        public.erp_jl(inv_acc, (SELECT account_name FROM public.erp_account_lookup(ws, inv_acc)), 0, cogs_amt, NULL)
      )
    );
  END IF;
  IF paid > 0 THEN
    PERFORM public.erp_post_journal_internal(
      ws, 'JE-' || v_invoice_id || '-PAY', COALESCE(NULLIF(invoice->>'date','')::date, CURRENT_DATE),
      'تحصيل من عميل - ' || v_party_name, 'PAY-' || v_invoice_id, 'receipt', 'customer', v_party_id, v_party_name,
      jsonb_build_array(
        public.erp_jl(CASE WHEN pay_via = 'cash' THEN cash_acc ELSE bank_acc END,
          (SELECT account_name FROM public.erp_account_lookup(ws, CASE WHEN pay_via = 'cash' THEN cash_acc ELSE bank_acc END)),
          paid, 0, 'تحصيل نقطة بيع ' || v_invoice_id),
        public.erp_jl(customers, cust_name, 0, paid, NULL)
      )
    );
    INSERT INTO public.erp_treasury_transactions (
      workspace_id, id, tx_type, description, amount, tx_date, pay_via, created_by, status, finalized, extra
    ) VALUES (
      ws, COALESCE(nullif(p_payload->'treasury'->>'id',''), 'TXN-' || v_invoice_id),
      'وارد', 'تحصيل نقطة بيع ' || v_invoice_id, paid,
      COALESCE(NULLIF(invoice->>'date','')::date, CURRENT_DATE), pay_via, 'pos', 'posted', true,
      COALESCE(p_payload->'treasury', '{}'::jsonb)
    )
    ON CONFLICT (workspace_id, id) DO NOTHING;
  END IF;

  existing := jsonb_build_object(
    'ok', true, 'duplicate', false, 'invoice', invoice, 'remaining', remaining,
    'deducted', deducted, 'kv_rows', '[]'::jsonb
  );
  INSERT INTO public.erp_checkout_commits (workspace_id, idempotency_key, invoice_id, response)
  VALUES (ws, idem, v_invoice_id, existing);
  RETURN existing;
END;
$$;

CREATE OR REPLACE FUNCTION public.erp_confirm_sales_invoice(p_workspace text, p_invoice_id text, p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  ws text;
  inv public.erp_invoices%ROWTYPE;
  rec record;
  deducted int := 0;
  mv_id text;
  customers text; sales text; discount_acc text; cogs_acc text; inv_acc text;
  cogs_amt numeric(18,4) := 0;
  sale_lines jsonb;
BEGIN
  PERFORM public.erp_require_permission('manageSales');
  PERFORM public.erp_begin_rpc_write();
  ws := public.erp_require_workspace(p_workspace);

  UPDATE public.erp_invoices i
  SET confirmed = true, status = 'confirmed', channel = COALESCE(i.channel, 'sales'), updated_at = now()
  WHERE i.workspace_id = ws AND i.id = p_invoice_id
  RETURNING * INTO inv;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'invoice not found' USING ERRCODE = 'P0002';
  END IF;

  FOR rec IN
    SELECT s.canonical, SUM(s.pieces) pieces, SUM(s.side_a) side_a, SUM(s.side_b) side_b, MIN(s.product_name) product_name,
           SUM(COALESCE(l.cost_price, 0) * COALESCE(l.qty, 0)) line_cogs
    FROM public.erp_invoice_lines l
    CROSS JOIN LATERAL public.erp_sale_stock_pieces(ws, to_jsonb(l) || jsonb_build_object('productId', l.product_id, 'sku', l.sku)) s
    WHERE l.workspace_id = ws AND l.invoice_id = inv.id AND l.qty > 0
    GROUP BY s.canonical
    ORDER BY s.canonical
  LOOP
    deducted := deducted + 1;
    mv_id := 'SM-SAL-' || inv.id || '-' || deducted;
    PERFORM public.erp_lock_and_apply_stock(ws, rec.canonical, 0, rec.pieces, rec.side_a, rec.side_b, mv_id, 'sales_invoice', inv.id, rec.product_name, inv.party_name, true);
    cogs_amt := cogs_amt + COALESCE(rec.line_cogs, 0);
  END LOOP;

  customers := public.erp_gov_code(ws, 'customers', '142');
  sales := public.erp_gov_code(ws, 'salesRevenue', '41');
  discount_acc := public.erp_gov_code(ws, 'salesDiscount', '422');
  cogs_acc := public.erp_gov_code(ws, 'cogs', '51');
  inv_acc := public.erp_gov_code(ws, 'inventory', '1411');
  sale_lines := jsonb_build_array(
    public.erp_jl(customers, (SELECT account_name FROM public.erp_account_lookup(ws, customers)), inv.total, 0, NULL),
    public.erp_jl(sales, (SELECT account_name FROM public.erp_account_lookup(ws, sales)), 0, inv.subtotal, NULL)
  );
  IF inv.discount > 0 THEN
    sale_lines := sale_lines || public.erp_jl(discount_acc, (SELECT account_name FROM public.erp_account_lookup(ws, discount_acc)), inv.discount, 0, NULL);
  END IF;
  PERFORM public.erp_post_journal_internal(ws, 'JE-' || inv.id || '-SALE', COALESCE(inv.doc_date, CURRENT_DATE),
    'فاتورة بيع - ' || COALESCE(inv.party_name, ''), inv.id, 'sales_invoice', 'customer', inv.party_id, inv.party_name, sale_lines);
  IF cogs_amt > 0 THEN
    PERFORM public.erp_post_journal_internal(ws, 'JE-' || inv.id || '-COGS', COALESCE(inv.doc_date, CURRENT_DATE),
      'تكلفة بضاعة ' || inv.id, inv.id, 'cogs', 'customer', inv.party_id, inv.party_name,
      jsonb_build_array(
        public.erp_jl(cogs_acc, (SELECT account_name FROM public.erp_account_lookup(ws, cogs_acc)), cogs_amt, 0, NULL),
        public.erp_jl(inv_acc, (SELECT account_name FROM public.erp_account_lookup(ws, inv_acc)), 0, cogs_amt, NULL)
      ));
  END IF;
  RETURN jsonb_build_object('ok', true, 'id', inv.id, 'deducted', deducted);
END;
$$;

CREATE OR REPLACE FUNCTION public.erp_post_purchase_invoice(p_workspace text, p_invoice_id text, p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  ws text;
  inv public.erp_purchase_invoices%ROWTYPE;
  suppliers text; clearing text;
  net numeric(18,4);
BEGIN
  PERFORM public.erp_require_permission('managePurchases');
  PERFORM public.erp_begin_rpc_write();
  ws := public.erp_require_workspace(p_workspace);
  UPDATE public.erp_purchase_invoices p
  SET status = 'posted', confirmed = true, extra = COALESCE(p_payload, p.extra), updated_at = now()
  WHERE p.workspace_id = ws AND p.id = p_invoice_id
  RETURNING * INTO inv;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'purchase invoice not found' USING ERRCODE = 'P0002';
  END IF;
  net := COALESCE(inv.amount_egp, inv.subtotal_egp, 0) - COALESCE(inv.discount, 0);
  suppliers := public.erp_gov_code(ws, 'suppliers', '321');
  clearing := public.erp_gov_code(ws, 'purchases', '511');
  PERFORM public.erp_post_journal_internal(
    ws, 'JE-' || inv.id || '-PUR', COALESCE(inv.doc_date, CURRENT_DATE),
    'فاتورة شراء - ' || COALESCE(inv.supplier_name, ''), inv.id, 'purchase_invoice', 'supplier', inv.supplier_id, inv.supplier_name,
    jsonb_build_array(
      public.erp_jl(clearing, (SELECT account_name FROM public.erp_account_lookup(ws, clearing)), net, 0, NULL),
      public.erp_jl(suppliers, (SELECT account_name FROM public.erp_account_lookup(ws, suppliers)), 0, net, NULL)
    )
  );
  RETURN jsonb_build_object('ok', true, 'id', inv.id);
END;
$$;

CREATE OR REPLACE FUNCTION public.erp_receive_goods(p_workspace text, p_receipt_id text, p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  ws text;
  rec record;
  n int := 0;
  mv_id text;
  inv_acc text; purch_acc text;
  amt numeric(18,4) := 0;
BEGIN
  PERFORM public.erp_require_permission('manageWarehouses');
  PERFORM public.erp_begin_rpc_write();
  ws := public.erp_require_workspace(p_workspace);
  UPDATE public.erp_goods_receipts g
  SET status = 'received', extra = COALESCE(p_payload, g.extra), updated_at = now()
  WHERE g.workspace_id = ws AND g.id = p_receipt_id;
  FOR rec IN
    SELECT l.*, public.erp_canonical_stock_id(ws, COALESCE(l.sku, l.product_id)) can
    FROM public.erp_goods_receipt_lines l
    WHERE l.workspace_id = ws AND l.receipt_id = p_receipt_id AND l.qty > 0
    ORDER BY l.sku
  LOOP
    n := n + 1;
    mv_id := 'SM-GR-' || p_receipt_id || '-' || n;
    PERFORM public.erp_lock_and_apply_stock(ws, rec.can, rec.qty, 0, 0, 0, mv_id, 'goods_receipt', p_receipt_id, rec.name, NULL, false);
    amt := amt + COALESCE(rec.qty, 0) * COALESCE(rec.unit_cost, rec.cost_price, 0);
  END LOOP;
  inv_acc := public.erp_gov_code(ws, 'inventory', '1411');
  purch_acc := public.erp_gov_code(ws, 'purchases', '511');
  IF amt > 0 THEN
    PERFORM public.erp_post_journal_internal(
      ws, 'JE-' || p_receipt_id || '-GR', CURRENT_DATE, 'استلام بضاعة ' || p_receipt_id, p_receipt_id, 'goods_receipt',
      NULL, NULL, NULL,
      jsonb_build_array(
        public.erp_jl(inv_acc, (SELECT account_name FROM public.erp_account_lookup(ws, inv_acc)), amt, 0, NULL),
        public.erp_jl(purch_acc, (SELECT account_name FROM public.erp_account_lookup(ws, purch_acc)), 0, amt, NULL)
      )
    );
  END IF;
  RETURN jsonb_build_object('ok', true, 'id', p_receipt_id, 'moved', n);
END;
$$;

CREATE OR REPLACE FUNCTION public.erp_post_sales_return(p_workspace text, p_return_id text, p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  ws text;
  r public.erp_sales_returns%ROWTYPE;
  can text;
  customers text; ret_acc text;
  amt numeric(18,4);
BEGIN
  PERFORM public.erp_require_permission('manageSales');
  PERFORM public.erp_begin_rpc_write();
  ws := public.erp_require_workspace(p_workspace);
  UPDATE public.erp_sales_returns s
  SET status = 'posted', extra = COALESCE(p_payload, s.extra), updated_at = now()
  WHERE s.workspace_id = ws AND s.id = p_return_id
  RETURNING * INTO r;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'sales return not found' USING ERRCODE = 'P0002';
  END IF;
  can := public.erp_canonical_stock_id(ws, r.sku);
  IF can IS NOT NULL AND COALESCE(r.qty, 0) > 0 THEN
    PERFORM public.erp_lock_and_apply_stock(ws, can, r.qty, 0, 0, 0, 'SM-SRET-' || r.id, 'sales_return', r.id, r.id, NULL, false);
  END IF;
  amt := COALESCE(r.amount, 0);
  customers := public.erp_gov_code(ws, 'customers', '142');
  ret_acc := public.erp_gov_code(ws, 'salesReturns', '421');
  IF amt > 0 THEN
    PERFORM public.erp_post_journal_internal(
      ws, 'JE-' || r.id || '-SRET', COALESCE(r.doc_date, CURRENT_DATE), 'مرتجع مبيعات', r.id, 'sales_return',
      'customer', r.party_id, NULL,
      jsonb_build_array(
        public.erp_jl(ret_acc, (SELECT account_name FROM public.erp_account_lookup(ws, ret_acc)), amt, 0, NULL),
        public.erp_jl(customers, (SELECT account_name FROM public.erp_account_lookup(ws, customers)), 0, amt, NULL)
      )
    );
  END IF;
  RETURN jsonb_build_object('ok', true, 'id', r.id);
END;
$$;

CREATE OR REPLACE FUNCTION public.erp_post_purchase_return(p_workspace text, p_return_id text, p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  ws text;
  r public.erp_purchase_returns%ROWTYPE;
  suppliers text; inv_acc text;
  amt numeric(18,4);
BEGIN
  PERFORM public.erp_require_permission('managePurchases');
  PERFORM public.erp_begin_rpc_write();
  ws := public.erp_require_workspace(p_workspace);
  UPDATE public.erp_purchase_returns p
  SET status = 'posted', extra = COALESCE(p_payload, p.extra), updated_at = now()
  WHERE p.workspace_id = ws AND p.id = p_return_id
  RETURNING * INTO r;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'purchase return not found' USING ERRCODE = 'P0002';
  END IF;
  IF COALESCE(r.qty, 0) > 0 THEN
    PERFORM public.erp_lock_and_apply_stock(ws, COALESCE(r.sku, r.id), 0, r.qty, 0, 0, 'SM-PRET-' || r.id, 'purchase_return', r.id, r.id, NULL, true);
  END IF;
  amt := COALESCE(r.amount, 0);
  suppliers := public.erp_gov_code(ws, 'suppliers', '321');
  inv_acc := public.erp_gov_code(ws, 'inventory', '1411');
  IF amt > 0 THEN
    PERFORM public.erp_post_journal_internal(
      ws, 'JE-' || r.id || '-PRET', COALESCE(r.doc_date, CURRENT_DATE), 'مرتجع مشتريات', r.id, 'purchase_return',
      'supplier', r.supplier_id, NULL,
      jsonb_build_array(
        public.erp_jl(suppliers, (SELECT account_name FROM public.erp_account_lookup(ws, suppliers)), amt, 0, NULL),
        public.erp_jl(inv_acc, (SELECT account_name FROM public.erp_account_lookup(ws, inv_acc)), 0, amt, NULL)
      )
    );
  END IF;
  RETURN jsonb_build_object('ok', true, 'id', r.id);
END;
$$;

CREATE OR REPLACE FUNCTION public.erp_post_payment_or_receipt(p_workspace text, p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  ws text;
  kind text := COALESCE(p_payload->>'kind', 'receipt');
  amt numeric(18,4) := COALESCE((p_payload->>'amount')::numeric, 0);
  pay_via text := CASE WHEN p_payload->>'payVia' = 'cash' THEN 'cash' ELSE 'bank' END;
  cash_acc text; bank_acc text; party_acc text; tx_id text;
  debit_code text; credit_code text;
BEGIN
  PERFORM public.erp_require_permission('manageFinance');
  PERFORM public.erp_begin_rpc_write();
  ws := public.erp_require_workspace(p_workspace);
  IF amt <= 0 THEN
    RAISE EXCEPTION 'amount required' USING ERRCODE = '22023';
  END IF;
  cash_acc := public.erp_gov_code(ws, 'cash', '1461');
  bank_acc := public.erp_gov_code(ws, 'bank', '1462');
  party_acc := CASE WHEN p_payload->>'partyType' = 'supplier'
    THEN public.erp_gov_code(ws, 'suppliers', '321')
    ELSE public.erp_gov_code(ws, 'customers', '142') END;
  tx_id := COALESCE(nullif(p_payload->>'id',''), 'TX-' || replace(gen_random_uuid()::text, '-', ''));
  IF kind = 'payment' THEN
    debit_code := party_acc;
    credit_code := CASE WHEN pay_via = 'cash' THEN cash_acc ELSE bank_acc END;
  ELSE
    debit_code := CASE WHEN pay_via = 'cash' THEN cash_acc ELSE bank_acc END;
    credit_code := party_acc;
  END IF;
  PERFORM public.erp_post_journal_internal(
    ws, 'JE-' || tx_id, COALESCE(NULLIF(p_payload->>'date','')::date, CURRENT_DATE),
    COALESCE(p_payload->>'description', kind), tx_id, kind,
    p_payload->>'partyType', p_payload->>'partyId', p_payload->>'partyName',
    jsonb_build_array(
      public.erp_jl(debit_code, (SELECT account_name FROM public.erp_account_lookup(ws, debit_code)), amt, 0, NULL),
      public.erp_jl(credit_code, (SELECT account_name FROM public.erp_account_lookup(ws, credit_code)), 0, amt, NULL)
    )
  );
  INSERT INTO public.erp_treasury_transactions (
    workspace_id, id, tx_type, description, amount, tx_date, pay_via, created_by, status, finalized, party_id, extra
  ) VALUES (
    ws, tx_id, CASE WHEN kind = 'payment' THEN 'صادر' ELSE 'وارد' END,
    COALESCE(p_payload->>'description', kind), amt, COALESCE(NULLIF(p_payload->>'date','')::date, CURRENT_DATE),
    pay_via, COALESCE(public.erp_current_employee_id(), 'rpc'), 'posted', true, p_payload->>'partyId', p_payload
  );
  RETURN jsonb_build_object('ok', true, 'id', tx_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.erp_post_treasury(p_workspace text, p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN public.erp_post_payment_or_receipt(p_workspace, p_payload);
END;
$$;

CREATE OR REPLACE FUNCTION public.erp_adjust_stock(p_workspace text, p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  ws text;
  sku text;
  qty numeric(18,4);
  mv_id text;
  qin numeric(18,4) := 0;
  qout numeric(18,4) := 0;
BEGIN
  PERFORM public.erp_require_permission('manageWarehouses');
  PERFORM public.erp_begin_rpc_write();
  ws := public.erp_require_workspace(p_workspace);
  sku := public.erp_canonical_stock_id(ws, COALESCE(p_payload->>'sku', p_payload->>'productId'));
  qty := COALESCE((p_payload->>'qty')::numeric, 0);
  IF qty = 0 THEN
    RAISE EXCEPTION 'qty required' USING ERRCODE = '22023';
  END IF;
  IF qty > 0 THEN qin := qty; ELSE qout := abs(qty); END IF;
  mv_id := COALESCE(nullif(p_payload->>'movementId',''), 'SM-ADJ-' || replace(gen_random_uuid()::text, '-', ''));
  PERFORM public.erp_lock_and_apply_stock(
    ws, sku, qin, qout, 0, 0, mv_id, 'adjustment', COALESCE(p_payload->>'refId', mv_id),
    p_payload->>'name', p_payload->>'note', qout > 0
  );
  RETURN jsonb_build_object('ok', true, 'id', mv_id, 'sku', sku);
END;
$$;

CREATE OR REPLACE FUNCTION public.erp_transfer_stock(p_workspace text, p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  ws text;
  sku text;
  qty numeric(18,4);
  mv_id text;
BEGIN
  PERFORM public.erp_require_permission('manageWarehouses');
  PERFORM public.erp_begin_rpc_write();
  ws := public.erp_require_workspace(p_workspace);
  sku := public.erp_canonical_stock_id(ws, p_payload->>'sku');
  qty := COALESCE((p_payload->>'qty')::numeric, 0);
  mv_id := COALESCE(nullif(p_payload->>'id',''), 'TR-' || replace(gen_random_uuid()::text, '-', ''));
  INSERT INTO public.erp_transfers (workspace_id, id, extra, doc_date)
  VALUES (ws, mv_id, p_payload, COALESCE(NULLIF(p_payload->>'date','')::date, CURRENT_DATE))
  ON CONFLICT (workspace_id, id) DO UPDATE SET extra = EXCLUDED.extra;
  -- Company-wide shared stock: location tags only, no balance split.
  RETURN jsonb_build_object('ok', true, 'id', mv_id, 'sku', sku, 'qty', qty);
END;
$$;

CREATE OR REPLACE FUNCTION public.erp_post_journal(p_workspace text, p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  ws text;
  jid text;
BEGIN
  PERFORM public.erp_require_permission('manageFinance');
  PERFORM public.erp_begin_rpc_write();
  ws := public.erp_require_workspace(p_workspace);
  jid := COALESCE(nullif(p_payload->>'id',''), 'JE-' || replace(gen_random_uuid()::text, '-', ''));
  PERFORM public.erp_post_journal_internal(
    ws, jid, COALESCE(NULLIF(p_payload->>'date','')::date, CURRENT_DATE),
    p_payload->>'description', COALESCE(p_payload->>'reference', jid),
    COALESCE(p_payload->>'referenceType', 'manual'),
    p_payload->>'partyType', p_payload->>'partyId', p_payload->>'partyName',
    COALESCE(p_payload->'lines', '[]'::jsonb)
  );
  RETURN jsonb_build_object('ok', true, 'id', jid);
END;
$$;

CREATE OR REPLACE FUNCTION public.erp_reverse_journal(p_workspace text, p_entry_id text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  ws text;
  lines jsonb;
  rev_id text;
BEGIN
  PERFORM public.erp_require_permission('manageFinance');
  PERFORM public.erp_begin_rpc_write();
  ws := public.erp_require_workspace(p_workspace);
  SELECT jsonb_agg(jsonb_build_object(
    'accountCode', l.account_code, 'accountName', l.account_name,
    'debit', l.credit, 'credit', l.debit
  ) ORDER BY l.line_no)
  INTO lines
  FROM public.erp_journal_lines l
  WHERE l.workspace_id = ws AND l.entry_id = p_entry_id;
  rev_id := p_entry_id || '-REV';
  PERFORM public.erp_post_journal_internal(
    ws, rev_id, CURRENT_DATE, 'عكس قيد ' || p_entry_id, p_entry_id, 'adjustment',
    NULL, NULL, NULL, lines
  );
  RETURN jsonb_build_object('ok', true, 'id', rev_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.erp_punch_attendance(p_workspace text, p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  ws text;
  emp text;
  rid text;
BEGIN
  ws := public.erp_require_workspace(p_workspace);
  IF public.erp_is_employee() THEN
    emp := public.erp_current_employee_id();
    IF emp IS NULL OR emp = '' THEN
      RAISE EXCEPTION 'not authorized' USING ERRCODE = '42501';
    END IF;
  ELSE
    PERFORM public.erp_require_permission('manageAttendance');
    emp := COALESCE(p_payload->>'employeeId', public.erp_current_employee_id());
  END IF;
  rid := COALESCE(nullif(p_payload->>'id',''), 'ATT-' || emp || '-' || to_char(now(), 'YYYYMMDD'));
  INSERT INTO public.erp_attendance (
    workspace_id, id, employee_id, session_date, status, check_in, check_out, work_location_id, extra
  ) VALUES (
    ws, rid, emp, COALESCE(NULLIF(p_payload->>'date','')::date, CURRENT_DATE),
    COALESCE(p_payload->>'status', 'present'), p_payload->>'checkIn', p_payload->>'checkOut',
    p_payload->>'workLocationId', p_payload
  )
  ON CONFLICT (workspace_id, id) DO UPDATE
    SET check_in = COALESCE(EXCLUDED.check_in, public.erp_attendance.check_in),
        check_out = COALESCE(EXCLUDED.check_out, public.erp_attendance.check_out),
        extra = EXCLUDED.extra,
        updated_at = now()
    WHERE public.erp_attendance.employee_id = emp;
  RETURN jsonb_build_object('ok', true, 'id', rid, 'employee_id', emp);
END;
$$;

REVOKE ALL ON FUNCTION public.erp_begin_rpc_write() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.erp_lock_and_apply_stock(text, text, numeric, numeric, numeric, numeric, text, text, text, text, text, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.erp_post_journal_internal(text, text, date, text, text, text, text, text, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.erp_canonical_stock_id(text, text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.erp_pos_checkout(text, text, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.erp_confirm_sales_invoice(text, text, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.erp_post_purchase_invoice(text, text, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.erp_receive_goods(text, text, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.erp_post_sales_return(text, text, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.erp_post_purchase_return(text, text, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.erp_post_payment_or_receipt(text, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.erp_post_treasury(text, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.erp_adjust_stock(text, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.erp_transfer_stock(text, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.erp_post_journal(text, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.erp_reverse_journal(text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.erp_punch_attendance(text, jsonb) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.erp_pos_checkout(text, text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.erp_confirm_sales_invoice(text, text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.erp_post_purchase_invoice(text, text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.erp_receive_goods(text, text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.erp_post_sales_return(text, text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.erp_post_purchase_return(text, text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.erp_post_payment_or_receipt(text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.erp_post_treasury(text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.erp_adjust_stock(text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.erp_transfer_stock(text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.erp_post_journal(text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.erp_reverse_journal(text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.erp_punch_attendance(text, jsonb) TO authenticated;
