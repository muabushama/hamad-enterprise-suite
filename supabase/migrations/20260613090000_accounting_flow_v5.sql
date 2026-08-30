-- ترقية تدفق المحاسبة (v5):
--  * فصل حساب المردودات والخصومات (42) إلى مردودات مبيعات (421) وخصم مسموح به (422)
--  * وسم الطرف على القيود (عميل/مورد) لدفاتر الأستاذ
--  * جداول العملاء والموردين وحركات المخزون

-- 1) فصل 42 إلى 421/422 وإضافة رصيد افتتاحي للصندوق يقابله أرباح مرحلة
UPDATE public.chart_of_accounts
  SET name = 'مردودات وخصومات مبيعات (مدين)'
  WHERE code = '42';

INSERT INTO public.chart_of_accounts (code, name, main_section, statement, is_locked, is_hidden, opening_balance)
VALUES
  ('421', 'مردودات مبيعات', 'revenue', 'income', true, false, 0),
  ('422', 'خصم مسموح به', 'revenue', 'income', true, false, 0)
ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name, statement = EXCLUDED.statement;

UPDATE public.chart_of_accounts SET opening_balance = 2000000 WHERE code = '1461';
UPDATE public.chart_of_accounts SET opening_balance = 2000000 WHERE code = '23';

UPDATE public.chart_of_accounts SET schema_version = 'numeric-v5'
  WHERE code IN ('1', '2', '3', '4', '5');

-- 2) أعمدة الطرف على قيود اليومية (إن وُجد الجدول)
ALTER TABLE IF EXISTS public.journal_entries
  ADD COLUMN IF NOT EXISTS party_type TEXT CHECK (party_type IN ('customer', 'supplier')),
  ADD COLUMN IF NOT EXISTS party_id TEXT,
  ADD COLUMN IF NOT EXISTS party_name TEXT;

CREATE INDEX IF NOT EXISTS idx_journal_entries_party ON public.journal_entries(party_type, party_id);

-- 3) جدول العملاء
CREATE TABLE IF NOT EXISTS public.customers (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  type TEXT,
  category TEXT,
  phone TEXT,
  email TEXT,
  currency TEXT DEFAULT 'EGP',
  tax_number TEXT,
  commercial_reg TEXT,
  opening_balance NUMERIC(18,2) NOT NULL DEFAULT 0,
  credit_limit NUMERIC(18,2),
  salesperson TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  data JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 4) جدول الموردين
CREATE TABLE IF NOT EXISTS public.suppliers (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  country TEXT,
  phone TEXT,
  email TEXT,
  currency TEXT DEFAULT 'USD',
  tax_number TEXT,
  commercial_reg TEXT,
  opening_balance NUMERIC(18,2) NOT NULL DEFAULT 0,
  credit_limit NUMERIC(18,2),
  status TEXT NOT NULL DEFAULT 'active',
  data JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 5) حركات المخزون (كارت الصنف)
CREATE TABLE IF NOT EXISTS public.stock_movements (
  id TEXT PRIMARY KEY,
  sku TEXT NOT NULL,
  product_name TEXT,
  movement_date DATE NOT NULL DEFAULT now(),
  ref_type TEXT NOT NULL CHECK (ref_type IN ('purchase_invoice', 'sales_invoice', 'adjustment', 'opening')),
  ref_id TEXT,
  qty_in NUMERIC(18,2) NOT NULL DEFAULT 0,
  qty_out NUMERIC(18,2) NOT NULL DEFAULT 0,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_stock_movements_sku ON public.stock_movements(sku);

ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_movements ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'customers' AND policyname = 'customers_all') THEN
    CREATE POLICY customers_all ON public.customers FOR ALL USING (true) WITH CHECK (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'suppliers' AND policyname = 'suppliers_all') THEN
    CREATE POLICY suppliers_all ON public.suppliers FOR ALL USING (true) WITH CHECK (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'stock_movements' AND policyname = 'stock_movements_all') THEN
    CREATE POLICY stock_movements_all ON public.stock_movements FOR ALL USING (true) WITH CHECK (true);
  END IF;
END $$;
