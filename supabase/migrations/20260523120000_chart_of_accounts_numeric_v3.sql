-- شجرة الحسابات المعتمدة (ترقيم رقمي v3: 1 أصول، 2 حقوق ملكية، 3 التزامات، 4 إيرادات، 5 مصروفات)

CREATE TABLE IF NOT EXISTS public.chart_of_accounts (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  name_en TEXT DEFAULT '',
  main_section TEXT NOT NULL CHECK (main_section IN ('assets', 'equity', 'liabilities', 'revenue', 'expenses')),
  parent_code TEXT REFERENCES public.chart_of_accounts(code) ON DELETE SET NULL,
  account_type TEXT NOT NULL DEFAULT 'asset',
  nature TEXT NOT NULL DEFAULT 'debit' CHECK (nature IN ('debit', 'credit')),
  balance NUMERIC(18,2) NOT NULL DEFAULT 0,
  is_system_account BOOLEAN NOT NULL DEFAULT false,
  system_role TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  account_category TEXT DEFAULT 'general',
  cost_center TEXT DEFAULT 'عام',
  notes TEXT DEFAULT '',
  schema_version TEXT NOT NULL DEFAULT 'numeric-v3',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_chart_of_accounts_parent ON public.chart_of_accounts(parent_code);
CREATE INDEX IF NOT EXISTS idx_chart_of_accounts_section ON public.chart_of_accounts(main_section);

ALTER TABLE public.chart_of_accounts ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated read chart_of_accounts"
  ON public.chart_of_accounts FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "Accountants manage chart_of_accounts"
  ON public.chart_of_accounts FOR ALL
  USING (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'accountant'));

-- إعادة ضبط: حذف الأكواد القديمة (تحتوي نقطة) ثم إدراج الجذور الخمسة
DELETE FROM public.chart_of_accounts WHERE code LIKE '%.%' OR schema_version IS DISTINCT FROM 'numeric-v3';

INSERT INTO public.chart_of_accounts (code, name, name_en, main_section, parent_code, account_type, nature, schema_version)
VALUES
  ('1', 'الأصول', 'Assets', 'assets', NULL, 'asset', 'debit', 'numeric-v3'),
  ('2', 'حقوق الملكية', 'Equity', 'equity', NULL, 'equity', 'credit', 'numeric-v3'),
  ('3', 'الالتزامات', 'Liabilities', 'liabilities', NULL, 'liability', 'credit', 'numeric-v3'),
  ('4', 'الإيرادات', 'Revenue', 'revenue', NULL, 'revenue', 'credit', 'numeric-v3'),
  ('5', 'المصروفات', 'Expenses', 'expenses', NULL, 'admin_expense', 'debit', 'numeric-v3')
ON CONFLICT (code) DO UPDATE SET
  name = EXCLUDED.name,
  name_en = EXCLUDED.name_en,
  main_section = EXCLUDED.main_section,
  parent_code = EXCLUDED.parent_code,
  account_type = EXCLUDED.account_type,
  nature = EXCLUDED.nature,
  schema_version = EXCLUDED.schema_version,
  updated_at = now();

COMMENT ON TABLE public.chart_of_accounts IS 'دليل الحسابات — استورد الباقي من public/chart-of-accounts-v3.json عبر لوحة Supabase أو سكربت المزامنة';
