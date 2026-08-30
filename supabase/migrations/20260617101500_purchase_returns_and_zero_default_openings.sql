-- Purchase returns and clean opening balances (numeric-v6):
--  * Add purchase returns account 514 under COGS/purchases as a contra expense.
--  * Remove only legacy default opening balances that were seeded for demo balancing.

ALTER TABLE IF EXISTS public.chart_of_accounts
  ADD COLUMN IF NOT EXISTS report_group TEXT,
  ADD COLUMN IF NOT EXISTS report_sort INTEGER;

INSERT INTO public.chart_of_accounts (code, name, main_section, statement, is_locked, is_hidden, opening_balance, report_group, report_sort)
VALUES ('514', 'مردودات مشتريات', 'expenses', 'income', true, false, 0, 'cogs', 14)
ON CONFLICT (code) DO UPDATE
  SET name = EXCLUDED.name,
      main_section = EXCLUDED.main_section,
      statement = EXCLUDED.statement,
      is_locked = EXCLUDED.is_locked,
      is_hidden = EXCLUDED.is_hidden,
      report_group = EXCLUDED.report_group,
      report_sort = EXCLUDED.report_sort;

UPDATE public.chart_of_accounts
  SET opening_balance = 0
  WHERE (code = '112' AND opening_balance = 28586839.87)
     OR (code = '21' AND opening_balance = 28586839.87)
     OR (code = '1461' AND opening_balance = 2000000)
     OR (code = '23' AND opening_balance = 2000000);

UPDATE public.chart_of_accounts
  SET schema_version = 'numeric-v6'
  WHERE code IN ('1', '2', '3', '4', '5');

ALTER TABLE IF EXISTS public.stock_movements
  DROP CONSTRAINT IF EXISTS stock_movements_ref_type_check;

ALTER TABLE IF EXISTS public.stock_movements
  ADD CONSTRAINT stock_movements_ref_type_check
  CHECK (ref_type IN ('purchase_invoice', 'purchase_return', 'sales_invoice', 'sales_return', 'adjustment', 'opening'));

