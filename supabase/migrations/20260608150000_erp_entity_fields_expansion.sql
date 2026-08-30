-- توسعة حقول الكيانات: الشيفتات المقسومة، البصمة الجغرافية لأماكن الحضور،
-- حقول الموظف الإضافية، حقول المنتج الموسعة، وجداول الوحدات والعلامات التجارية.

-- ── 1) الشيفت المقسوم إلى فترتين ──
ALTER TABLE public.hr_work_shifts
  ADD COLUMN IF NOT EXISTS is_split BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS start_time2 TIME,
  ADD COLUMN IF NOT EXISTS end_time2 TIME;

-- ── 2) البصمة الجغرافية + إعدادات الحضور لأماكن العمل ──
ALTER TABLE public.hr_work_locations
  ADD COLUMN IF NOT EXISTS address TEXT,
  ADD COLUMN IF NOT EXISTS lat TEXT,
  ADD COLUMN IF NOT EXISTS lng TEXT,
  ADD COLUMN IF NOT EXISTS radius_meters INTEGER NOT NULL DEFAULT 100
    CHECK (radius_meters BETWEEN 1 AND 5000),
  ADD COLUMN IF NOT EXISTS single_punch BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS notes TEXT;

-- ── 3) حقول الموظف الإضافية (البقية تُحفظ ضمن meta JSONB) ──
ALTER TABLE public.hr_employee_profiles
  ADD COLUMN IF NOT EXISTS national_id TEXT,
  ADD COLUMN IF NOT EXISTS birth_date DATE,
  ADD COLUMN IF NOT EXISTS gender TEXT CHECK (gender IN ('male', 'female')),
  ADD COLUMN IF NOT EXISTS governorate TEXT,
  ADD COLUMN IF NOT EXISTS address TEXT,
  ADD COLUMN IF NOT EXISTS bank_name TEXT,
  ADD COLUMN IF NOT EXISTS iban TEXT;

COMMENT ON COLUMN public.hr_employee_profiles.meta IS 'يحوي باقي حقول الموظف الموسعة (التواصل/السوشيال/الوصي/الطوارئ/الحقول المخصصة)';

-- ── 4) حقول المنتج الموسعة (التسعير/الضرائب/مخزون الافتتاح) ──
ALTER TABLE public.product_catalog_entries
  ADD COLUMN IF NOT EXISTS name_en TEXT,
  ADD COLUMN IF NOT EXISTS origin_country TEXT,
  ADD COLUMN IF NOT EXISTS barcode_type TEXT,
  ADD COLUMN IF NOT EXISTS preferred_unit TEXT,
  ADD COLUMN IF NOT EXISTS sub_category TEXT,
  ADD COLUMN IF NOT EXISTS sub_category2 TEXT,
  ADD COLUMN IF NOT EXISTS activity_branches TEXT,
  ADD COLUMN IF NOT EXISTS specs TEXT,
  ADD COLUMN IF NOT EXISTS not_for_sale BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS tax_applied BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS sales_tax_type TEXT,
  ADD COLUMN IF NOT EXISTS product_type TEXT NOT NULL DEFAULT 'single'
    CHECK (product_type IN ('single', 'variant', 'combo')),
  ADD COLUMN IF NOT EXISTS margin_pct NUMERIC(8,2),
  ADD COLUMN IF NOT EXISTS default_sale_price NUMERIC(18,2),
  ADD COLUMN IF NOT EXISTS default_purchase_price NUMERIC(18,2),
  ADD COLUMN IF NOT EXISTS price_tax_inclusive BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS price_wholesale NUMERIC(18,2),
  ADD COLUMN IF NOT EXISTS price_half_wholesale NUMERIC(18,2),
  ADD COLUMN IF NOT EXISTS price_quarter_wholesale NUMERIC(18,2),
  ADD COLUMN IF NOT EXISTS price_workshops NUMERIC(18,2),
  ADD COLUMN IF NOT EXISTS price_retail NUMERIC(18,2),
  ADD COLUMN IF NOT EXISTS opening_qty NUMERIC(14,3),
  ADD COLUMN IF NOT EXISTS opening_unit_cost NUMERIC(18,2),
  ADD COLUMN IF NOT EXISTS opening_date DATE,
  ADD COLUMN IF NOT EXISTS opening_note TEXT;

-- ── 5) جداول الوحدات والعلامات التجارية ──
CREATE TABLE IF NOT EXISTS public.product_units (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  short_name TEXT,
  allow_fractions BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.product_units ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.product_brands (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.product_brands ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='product_units' AND policyname='Admins manage product_units') THEN
    CREATE POLICY "Admins manage product_units" ON public.product_units FOR ALL
      USING (public.has_role(auth.uid(), 'admin'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='product_units' AND policyname='Managers read product_units') THEN
    CREATE POLICY "Managers read product_units" ON public.product_units FOR SELECT
      USING (public.has_role(auth.uid(), 'manager'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='product_brands' AND policyname='Admins manage product_brands') THEN
    CREATE POLICY "Admins manage product_brands" ON public.product_brands FOR ALL
      USING (public.has_role(auth.uid(), 'admin'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='product_brands' AND policyname='Managers read product_brands') THEN
    CREATE POLICY "Managers read product_brands" ON public.product_brands FOR SELECT
      USING (public.has_role(auth.uid(), 'manager'));
  END IF;
END $$;
