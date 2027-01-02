-- Idempotent stock/financial posting + private auth-secret RPCs.
-- Isolated / gated: do not apply to production.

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

  IF EXISTS (
    SELECT 1
    FROM public.erp_stock_applied_movements m
    WHERE m.workspace_id = p_workspace AND m.movement_id = p_movement_id
  ) THEN
    SELECT b.qty INTO new_qty
    FROM public.erp_stock_balances b
    WHERE b.workspace_id = p_workspace AND b.sku = canonical;
    RETURN COALESCE(new_qty, 0);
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
  )
  ON CONFLICT (workspace_id, id) DO NOTHING;

  RETURN new_qty;
END;
$$;

CREATE OR REPLACE FUNCTION public.erp_upsert_invoice_from_payload(
  p_workspace text,
  p_invoice_id text,
  p_payload jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  invoice jsonb;
  line jsonb;
  line_no int := 0;
  v_party_id text;
  v_party_name text;
  subtotal numeric(18,4);
  discount numeric(18,4);
  net numeric(18,4);
  paid numeric(18,4);
  channel text;
  doc_kind text;
BEGIN
  PERFORM public.erp_begin_rpc_write();
  invoice := COALESCE(p_payload->'invoice', p_payload);
  v_party_id := nullif(invoice->>'customerId', '');
  v_party_name := COALESCE(invoice->>'customer', invoice->>'party_name', '');
  subtotal := COALESCE((invoice->>'subtotal')::numeric, 0);
  discount := COALESCE((invoice->>'discount')::numeric, 0);
  net := subtotal - discount;
  paid := COALESCE((invoice->>'paidAmount')::numeric, 0);
  channel := COALESCE(nullif(invoice->>'channel',''), 'sales');
  doc_kind := COALESCE(nullif(invoice->>'docKind',''), 'invoice');

  INSERT INTO public.erp_invoices (
    workspace_id, id, channel, doc_kind, party_id, party_name, type, doc_date, status, confirmed,
    subtotal, discount, discount_pct, tax, total, amount_display, paid_amount, extra, updated_at
  ) VALUES (
    p_workspace, p_invoice_id, channel, doc_kind, v_party_id, v_party_name, invoice->>'type',
    COALESCE(NULLIF(invoice->>'date','')::date, CURRENT_DATE),
    COALESCE(invoice->>'status', 'draft'), false,
    subtotal, discount, (invoice->>'discountPct')::numeric, 0, net, invoice->>'amount', paid, invoice, now()
  )
  ON CONFLICT (workspace_id, id) DO UPDATE
    SET extra = EXCLUDED.extra,
        party_name = EXCLUDED.party_name,
        subtotal = EXCLUDED.subtotal,
        discount = EXCLUDED.discount,
        total = EXCLUDED.total,
        paid_amount = EXCLUDED.paid_amount,
        updated_at = now()
    WHERE public.erp_invoices.confirmed IS NOT TRUE;

  FOR line IN SELECT value FROM jsonb_array_elements(COALESCE(invoice->'invoiceItems', p_payload->'items', '[]'::jsonb)) LOOP
    line_no := line_no + 1;
    INSERT INTO public.erp_invoice_lines (
      workspace_id, id, invoice_id, line_no, product_id, sku, name, qty, unit,
      unit_price, line_total, discount, cost_price, extra
    ) VALUES (
      p_workspace, COALESCE(nullif(line->>'id',''), p_invoice_id || '-L' || line_no),
      p_invoice_id, line_no, nullif(line->>'productId',''),
      public.erp_canonical_stock_id(p_workspace, COALESCE(line->>'sku', line->>'productId')),
      line->>'name', COALESCE((line->>'qty')::numeric, 0), COALESCE(line->>'unit', 'قطعة'),
      COALESCE((line->>'unitPrice')::numeric, (line->>'price')::numeric, 0),
      COALESCE((line->>'lineTotal')::numeric, (line->>'total')::numeric, 0),
      COALESCE((line->>'discount')::numeric, 0), (line->>'costPrice')::numeric, line
    )
    ON CONFLICT (workspace_id, id) DO NOTHING;
  END LOOP;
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

  IF p_payload IS NOT NULL AND p_payload <> '{}'::jsonb THEN
    PERFORM public.erp_upsert_invoice_from_payload(ws, p_invoice_id, p_payload);
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.erp_stock_applied_movements m
    WHERE m.workspace_id = ws AND m.ref_id = p_invoice_id AND m.ref_type = 'sales_invoice'
  ) OR EXISTS (
    SELECT 1 FROM public.erp_journal_entries e
    WHERE e.workspace_id = ws AND e.id = 'JE-' || p_invoice_id || '-SALE'
  ) THEN
    UPDATE public.erp_invoices i
    SET confirmed = true, status = COALESCE(i.status, 'confirmed'), updated_at = now()
    WHERE i.workspace_id = ws AND i.id = p_invoice_id;
    RETURN jsonb_build_object('ok', true, 'id', p_invoice_id, 'duplicate', true);
  END IF;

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
  RETURN jsonb_build_object('ok', true, 'id', inv.id, 'deducted', deducted, 'duplicate', false);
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
  payload jsonb := COALESCE(p_payload, '{}'::jsonb);
BEGIN
  PERFORM public.erp_require_permission('managePurchases');
  PERFORM public.erp_begin_rpc_write();
  ws := public.erp_require_workspace(p_workspace);

  INSERT INTO public.erp_purchase_invoices (
    workspace_id, id, supplier_id, supplier_name, doc_date, status, confirmed,
    subtotal_egp, discount, amount_egp, extra, updated_at
  ) VALUES (
    ws, p_invoice_id, payload->>'supplierId', COALESCE(payload->>'supplier', payload->>'supplierName'),
    COALESCE(NULLIF(payload->>'date','')::date, CURRENT_DATE), 'draft', false,
    COALESCE((payload->>'subtotalEGP')::numeric, 0),
    COALESCE((payload->>'discountEGP')::numeric, (payload->>'discount')::numeric, 0),
    COALESCE((payload->>'amountEGP')::numeric, (payload->>'subtotalEGP')::numeric, 0),
    payload, now()
  )
  ON CONFLICT (workspace_id, id) DO UPDATE
    SET extra = EXCLUDED.extra, updated_at = now()
    WHERE public.erp_purchase_invoices.confirmed IS NOT TRUE;

  IF EXISTS (
    SELECT 1 FROM public.erp_journal_entries e
    WHERE e.workspace_id = ws AND e.id = 'JE-' || p_invoice_id || '-PUR'
  ) THEN
    UPDATE public.erp_purchase_invoices p
    SET status = 'posted', confirmed = true, updated_at = now()
    WHERE p.workspace_id = ws AND p.id = p_invoice_id;
    RETURN jsonb_build_object('ok', true, 'id', p_invoice_id, 'duplicate', true);
  END IF;

  UPDATE public.erp_purchase_invoices p
  SET status = 'posted', confirmed = true, extra = COALESCE(payload, p.extra), updated_at = now()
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
  RETURN jsonb_build_object('ok', true, 'id', inv.id, 'duplicate', false);
END;
$$;

CREATE OR REPLACE FUNCTION public.erp_lookup_auth_secret(p_workspace text, p_login text)
RETURNS TABLE(subject_type text, subject_id text, login_email text, password_hash text)
LANGUAGE sql
SECURITY DEFINER
SET search_path = private, public
AS $$
  SELECT s.subject_type, s.subject_id, s.login_email, s.password_hash
  FROM private.erp_auth_secrets s
  WHERE s.workspace_id = p_workspace
    AND (
      lower(COALESCE(s.login_email, '')) = lower(p_login)
      OR s.subject_id = p_login
    );
$$;

CREATE OR REPLACE FUNCTION public.erp_upsert_auth_secret(
  p_workspace text,
  p_subject_type text,
  p_subject_id text,
  p_login_email text,
  p_password_hash text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = private, public
AS $$
DECLARE
  ws text;
BEGIN
  PERFORM public.erp_require_permission('manageEmployees');
  ws := public.erp_require_workspace(p_workspace);
  IF p_subject_id IS NULL OR btrim(p_subject_id) = '' THEN
    RAISE EXCEPTION 'subject required' USING ERRCODE = '22023';
  END IF;
  INSERT INTO private.erp_auth_secrets (workspace_id, subject_type, subject_id, login_email, password_hash, extra)
  VALUES (ws, COALESCE(nullif(p_subject_type,''), 'employee'), p_subject_id, p_login_email, p_password_hash, '{}'::jsonb)
  ON CONFLICT (workspace_id, subject_type, subject_id) DO UPDATE
    SET login_email = COALESCE(EXCLUDED.login_email, private.erp_auth_secrets.login_email),
        password_hash = COALESCE(EXCLUDED.password_hash, private.erp_auth_secrets.password_hash);
  RETURN jsonb_build_object('ok', true);
END;
$$;

REVOKE ALL ON FUNCTION public.erp_upsert_invoice_from_payload(text, text, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.erp_lookup_auth_secret(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.erp_lookup_auth_secret(text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.erp_upsert_auth_secret(text, text, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.erp_confirm_sales_invoice(text, text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.erp_post_purchase_invoice(text, text, jsonb) TO authenticated;
