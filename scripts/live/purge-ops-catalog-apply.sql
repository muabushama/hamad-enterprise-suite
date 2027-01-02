DO $$
DECLARE
  t text;
  tables text[] := ARRAY[
    'erp_invoice_lines',
    'erp_pos_discount_requests',
    'erp_invoices',
    'erp_sales_returns',
    'erp_purchase_invoice_lines',
    'erp_purchase_invoices',
    'erp_stock_holds',
    'erp_stock_applied_movements',
    'erp_stock_movements',
    'erp_stock_lots',
    'erp_stock_balances',
    'erp_checkout_commits',
    'erp_product_locations',
    'erp_goods_receipt_lines',
    'erp_goods_receipts',
    'erp_receipts',
    'erp_dispatch',
    'erp_transfers',
    'erp_serials',
    'erp_product_components',
    'erp_promissory_notes',
    'erp_payment_plan_installments',
    'erp_payment_plans',
    'erp_journal_lines',
    'erp_journal_entries',
    'erp_treasury_transactions',
    'erp_parties',
    'erp_products'
  ];
BEGIN
  FOREACH t IN ARRAY tables LOOP
    BEGIN
      EXECUTE format('ALTER TABLE public.%I ENABLE TRIGGER USER', t);
    EXCEPTION WHEN undefined_table OR insufficient_privilege THEN
      NULL;
    END;
  END LOOP;

  FOREACH t IN ARRAY tables LOOP
    BEGIN
      EXECUTE format('ALTER TABLE public.%I DISABLE TRIGGER USER', t);
    EXCEPTION WHEN undefined_table THEN
      NULL;
    END;
  END LOOP;

  DELETE FROM public.erp_invoice_lines WHERE workspace_id = 'eltemna-group';
  DELETE FROM public.erp_pos_discount_requests WHERE workspace_id = 'eltemna-group';
  DELETE FROM public.erp_invoices WHERE workspace_id = 'eltemna-group';
  DELETE FROM public.erp_sales_returns WHERE workspace_id = 'eltemna-group';
  DELETE FROM public.erp_purchase_invoice_lines WHERE workspace_id = 'eltemna-group';
  DELETE FROM public.erp_purchase_invoices WHERE workspace_id = 'eltemna-group';
  DELETE FROM public.erp_stock_holds WHERE workspace_id = 'eltemna-group';
  DELETE FROM public.erp_stock_applied_movements WHERE workspace_id = 'eltemna-group';
  DELETE FROM public.erp_stock_movements WHERE workspace_id = 'eltemna-group';
  DELETE FROM public.erp_stock_lots WHERE workspace_id = 'eltemna-group';
  DELETE FROM public.erp_stock_balances WHERE workspace_id = 'eltemna-group';
  DELETE FROM public.erp_checkout_commits WHERE workspace_id = 'eltemna-group';
  DELETE FROM public.erp_product_locations WHERE workspace_id = 'eltemna-group';
  DELETE FROM public.erp_goods_receipt_lines WHERE workspace_id = 'eltemna-group';
  DELETE FROM public.erp_goods_receipts WHERE workspace_id = 'eltemna-group';
  DELETE FROM public.erp_receipts WHERE workspace_id = 'eltemna-group';
  DELETE FROM public.erp_dispatch WHERE workspace_id = 'eltemna-group';
  DELETE FROM public.erp_transfers WHERE workspace_id = 'eltemna-group';
  DELETE FROM public.erp_serials WHERE workspace_id = 'eltemna-group';
  DELETE FROM public.erp_product_components WHERE workspace_id = 'eltemna-group';
  DELETE FROM public.erp_promissory_notes WHERE workspace_id = 'eltemna-group';
  DELETE FROM public.erp_payment_plan_installments WHERE workspace_id = 'eltemna-group';
  DELETE FROM public.erp_payment_plans WHERE workspace_id = 'eltemna-group';
  DELETE FROM public.erp_journal_lines
   WHERE workspace_id = 'eltemna-group'
     AND entry_id IN (
       SELECT id FROM public.erp_journal_entries
        WHERE workspace_id = 'eltemna-group'
          AND (
            party_id IS NOT NULL
            OR extra ? 'invoiceId'
            OR coalesce(extra->>'kind','') ~* 'sale|pos|purchase|cogs|invoice'
            OR coalesce(reference,'') ~* '^(POS|INV|PINV|SR|PR)-'
          )
     );
  DELETE FROM public.erp_journal_entries
   WHERE workspace_id = 'eltemna-group'
     AND (
       party_id IS NOT NULL
       OR extra ? 'invoiceId'
       OR coalesce(extra->>'kind','') ~* 'sale|pos|purchase|cogs|invoice'
       OR coalesce(reference,'') ~* '^(POS|INV|PINV|SR|PR)-'
     );
  DELETE FROM public.erp_treasury_transactions
   WHERE workspace_id = 'eltemna-group'
     AND (
       extra ? 'invoiceId'
       OR coalesce(description,'') ~* 'POS-|فاتورة نقطة|نقطة البيع'
     );
  DELETE FROM public.erp_parties WHERE workspace_id = 'eltemna-group';
  DELETE FROM public.erp_products WHERE workspace_id = 'eltemna-group';

  INSERT INTO public.erp_parties (workspace_id, id, kind, name, status, type, extra)
  VALUES ('eltemna-group', 'POS-WALKIN', 'customer', 'عميل نقدي', 'active', 'B2C', '{"source":"pos"}'::jsonb)
  ON CONFLICT (workspace_id, id) DO UPDATE SET name = EXCLUDED.name, deleted_at = NULL;

  FOREACH t IN ARRAY tables LOOP
    BEGIN
      EXECUTE format('ALTER TABLE public.%I ENABLE TRIGGER USER', t);
    EXCEPTION WHEN undefined_table OR insufficient_privilege THEN
      NULL;
    END;
  END LOOP;
EXCEPTION WHEN OTHERS THEN
  FOREACH t IN ARRAY tables LOOP
    BEGIN
      EXECUTE format('ALTER TABLE public.%I ENABLE TRIGGER USER', t);
    EXCEPTION WHEN undefined_table OR insufficient_privilege THEN
      NULL;
    END;
  END LOOP;
  RAISE;
END $$;
