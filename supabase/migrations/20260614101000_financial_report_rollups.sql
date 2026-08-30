-- Financial report rollups:
--  * Income statement shows COGS separately, then rolls operating expenses into two owner-facing lines.
--  * Financial position shows major account totals (customers, suppliers, inventory, cash/banks) without party detail.

ALTER TABLE IF EXISTS public.chart_of_accounts
  ADD COLUMN IF NOT EXISTS report_group TEXT,
  ADD COLUMN IF NOT EXISTS report_sort INTEGER;

UPDATE public.chart_of_accounts
  SET statement = 'income',
      main_section = 'expenses',
      report_group = 'cogs',
      report_sort = 10
  WHERE code = '51' OR code LIKE '51%';

UPDATE public.chart_of_accounts
  SET statement = 'income',
      main_section = 'expenses',
      report_group = 'selling_distribution_expenses',
      report_sort = 20
  WHERE code = '52' OR code LIKE '52%';

UPDATE public.chart_of_accounts
  SET statement = 'income',
      main_section = 'expenses',
      report_group = 'admin_general_expenses',
      report_sort = 30
  WHERE code = '53' OR code LIKE '53%' OR code = '54' OR code LIKE '54%';

UPDATE public.chart_of_accounts
  SET statement = 'income',
      main_section = 'revenue',
      report_group = CASE
        WHEN code = '41' OR code LIKE '41%' THEN 'sales'
        WHEN code = '421' OR code LIKE '421%' THEN 'sales_returns'
        WHEN code = '422' OR code LIKE '422%' THEN 'sales_discount'
        WHEN code = '43' OR code LIKE '43%' THEN 'other_revenue'
        WHEN code = '44' OR code LIKE '44%' THEN 'fx_gain'
        ELSE report_group
      END,
      report_sort = CASE
        WHEN code = '41' OR code LIKE '41%' THEN 1
        WHEN code = '421' OR code LIKE '421%' THEN 2
        WHEN code = '422' OR code LIKE '422%' THEN 3
        WHEN code = '43' OR code LIKE '43%' THEN 4
        WHEN code = '44' OR code LIKE '44%' THEN 5
        ELSE report_sort
      END
  WHERE code LIKE '4%';

UPDATE public.chart_of_accounts
  SET statement = 'financial_position',
      report_group = CASE
        WHEN code = '11' OR code LIKE '11%' THEN 'fixed_assets'
        WHEN code = '141' OR code LIKE '141%' THEN 'inventory'
        WHEN code = '142' OR code LIKE '142%' THEN 'customers'
        WHEN code = '143' OR code LIKE '143%' THEN 'tax_debit'
        WHEN code = '144' OR code LIKE '144%' THEN 'other_debit_balances'
        WHEN code = '145' OR code LIKE '145%' THEN 'letters_of_credit'
        WHEN code = '146' OR code LIKE '146%' THEN 'cash_and_banks'
        WHEN code = '31' OR code LIKE '31%' THEN 'long_term_liabilities'
        WHEN code = '321' OR code LIKE '321%' THEN 'suppliers'
        WHEN code = '322' OR code LIKE '322%' THEN 'tax_credit'
        WHEN code = '323' OR code LIKE '323%' THEN 'other_credit_balances'
        WHEN code = '21' OR code LIKE '21%' THEN 'capital'
        WHEN code = '22' OR code LIKE '22%' THEN 'reserves'
        WHEN code = '23' OR code LIKE '23%' THEN 'retained_earnings'
        WHEN code = '24' OR code LIKE '24%' THEN 'current_year_profit_loss'
        ELSE report_group
      END
  WHERE code LIKE '1%' OR code LIKE '2%' OR code LIKE '3%';

