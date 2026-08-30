-- ترقية شجرة الحسابات (v4): ربط القوائم المالية + قفل الحسابات الرئيسية + إخفاء + رصيد أول المدة

ALTER TABLE public.chart_of_accounts
  ADD COLUMN IF NOT EXISTS statement TEXT NOT NULL DEFAULT 'financial_position'
    CHECK (statement IN ('financial_position', 'income')),
  ADD COLUMN IF NOT EXISTS is_locked BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_hidden BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS opening_balance NUMERIC(18,2) NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_chart_of_accounts_statement ON public.chart_of_accounts(statement);

-- ربط كل تبويب رئيسي بالقائمة المالية الصحيحة (حسب ملف الإكسيل)
UPDATE public.chart_of_accounts
  SET statement = CASE
    WHEN main_section IN ('assets', 'liabilities', 'equity') THEN 'financial_position'
    ELSE 'income'
  END;

-- الجذور الخمسة حسابات رئيسية مقفولة
UPDATE public.chart_of_accounts
  SET is_locked = true, schema_version = 'numeric-v4'
  WHERE code IN ('1', '2', '3', '4', '5');

-- إخفاء الأصول غير الملموسة وأصول حق الانتفاع افتراضياً (مع إبقائها قابلة للإظهار)
UPDATE public.chart_of_accounts
  SET is_hidden = true
  WHERE code IN ('12', '121', '122', '123', '13', '133', '537', '538');

-- مثال رصيد أول المدة للآلات والمعدات يقابله رأس المال (إن وُجدت الحسابات)
UPDATE public.chart_of_accounts SET opening_balance = 28586839.87 WHERE code = '112';
UPDATE public.chart_of_accounts SET opening_balance = 28586839.87 WHERE code = '21';

COMMENT ON COLUMN public.chart_of_accounts.statement IS 'القائمة المالية: financial_position (مركز مالي) أو income (دخل)';
COMMENT ON COLUMN public.chart_of_accounts.is_locked IS 'حساب رئيسي ثابت — يُسمح فقط بإضافة فروع وإدخال رصيد';
COMMENT ON COLUMN public.chart_of_accounts.opening_balance IS 'رصيد أول المدة';
