-- ERP extensions: HR structure, attendance context, tasks, transfers, product catalog
-- Mirrors client-side localStorage keys for future Supabase sync.

-- Departments (hierarchical; client uses same logical model)
CREATE TABLE public.hr_departments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  parent_id UUID REFERENCES public.hr_departments(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.hr_departments ENABLE ROW LEVEL SECURITY;

-- Work shifts (name + time window)
CREATE TABLE public.hr_work_shifts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.hr_work_shifts ENABLE ROW LEVEL SECURITY;

-- Registered attendance / work locations (shop, warehouse, office…)
CREATE TABLE public.hr_work_locations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'other' CHECK (kind IN ('warehouse', 'shop', 'office', 'other')),
  warehouse_ref TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.hr_work_locations ENABLE ROW LEVEL SECURITY;

-- Denormalized ERP employee profile (links to client employee_code e.g. EMP-001)
CREATE TABLE public.hr_employee_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  erp_employee_id TEXT NOT NULL UNIQUE,
  department_id UUID REFERENCES public.hr_departments(id) ON DELETE SET NULL,
  marital_status TEXT,
  has_dependents BOOLEAN,
  family_members JSONB NOT NULL DEFAULT '[]'::jsonb,
  primary_work_location_id UUID REFERENCES public.hr_work_locations(id) ON DELETE SET NULL,
  default_attendance_location_id UUID REFERENCES public.hr_work_locations(id) ON DELETE SET NULL,
  shift_id UUID REFERENCES public.hr_work_shifts(id) ON DELETE SET NULL,
  assigned_warehouse_ref TEXT,
  meta JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.hr_employee_profiles ENABLE ROW LEVEL SECURITY;

CREATE TRIGGER hr_employee_profiles_updated_at
  BEFORE UPDATE ON public.hr_employee_profiles
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Attendance enriched (ERP employee id string)
CREATE TABLE public.hr_attendance_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  erp_employee_id TEXT NOT NULL,
  session_date DATE NOT NULL,
  check_in TIME,
  check_out TIME,
  work_location_id UUID REFERENCES public.hr_work_locations(id) ON DELETE SET NULL,
  shift_id UUID REFERENCES public.hr_work_shifts(id) ON DELETE SET NULL,
  holiday_double_pay BOOLEAN NOT NULL DEFAULT false,
  notes TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (erp_employee_id, session_date)
);
ALTER TABLE public.hr_attendance_sessions ENABLE ROW LEVEL SECURITY;

-- HR tasks with multi-assignee support
CREATE TABLE public.hr_task_definitions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  details TEXT DEFAULT '',
  task_type TEXT DEFAULT 'general',
  location_id UUID REFERENCES public.hr_work_locations(id) ON DELETE SET NULL,
  start_location_id UUID REFERENCES public.hr_work_locations(id) ON DELETE SET NULL,
  start_at TIMESTAMPTZ,
  end_at TIMESTAMPTZ,
  estimated_hours NUMERIC(8,2),
  status TEXT NOT NULL DEFAULT 'pending',
  assigned_by TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.hr_task_definitions ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.hr_task_assignees (
  task_id UUID NOT NULL REFERENCES public.hr_task_definitions(id) ON DELETE CASCADE,
  erp_employee_id TEXT NOT NULL,
  PRIMARY KEY (task_id, erp_employee_id)
);
ALTER TABLE public.hr_task_assignees ENABLE ROW LEVEL SECURITY;

-- Leave / payroll policy flags (singleton row id = 1)
CREATE TABLE public.hr_policy_settings (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  holiday_salary_multiplier NUMERIC(4,2) NOT NULL DEFAULT 2.0,
  leave_requires_hr_approval BOOLEAN NOT NULL DEFAULT true,
  max_pending_leave_requests INTEGER NOT NULL DEFAULT 50,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.hr_policy_settings ENABLE ROW LEVEL SECURITY;

INSERT INTO public.hr_policy_settings (id) VALUES (1)
ON CONFLICT (id) DO NOTHING;

-- Inventory transfer batch (one slip, many lines, HR handoff)
CREATE TABLE public.inventory_transfer_batches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_code TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL CHECK (kind IN ('internal', 'external')),
  handed_by_erp_id TEXT,
  received_by_erp_id TEXT,
  notes TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.inventory_transfer_batches ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.inventory_transfer_lines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id UUID NOT NULL REFERENCES public.inventory_transfer_batches(id) ON DELETE CASCADE,
  item_name TEXT NOT NULL,
  qty NUMERIC(14,3) NOT NULL,
  from_path JSONB NOT NULL DEFAULT '{}'::jsonb,
  to_path JSONB NOT NULL DEFAULT '{}'::jsonb,
  meta JSONB NOT NULL DEFAULT '{}'::jsonb
);
ALTER TABLE public.inventory_transfer_lines ENABLE ROW LEVEL SECURITY;

-- Product catalog (flat + JSON attributes; complements client tree)
CREATE TABLE public.product_catalog_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sku TEXT,
  warehouse_sku TEXT,
  name_ar TEXT NOT NULL,
  brand TEXT,
  unit_piece TEXT DEFAULT 'قطعة',
  unit_inner TEXT,
  unit_carton TEXT,
  supplier_codes JSONB NOT NULL DEFAULT '[]'::jsonb,
  barcodes JSONB NOT NULL DEFAULT '[]'::jsonb,
  min_qty_alert NUMERIC(14,3),
  image_url TEXT,
  pdf_url TEXT,
  description TEXT,
  sale_mode TEXT NOT NULL DEFAULT 'final' CHECK (sale_mode IN ('final', 'assembly')),
  assembly_spec JSONB,
  show_in_sales BOOLEAN NOT NULL DEFAULT true,
  category_path TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.product_catalog_entries ENABLE ROW LEVEL SECURITY;

CREATE TRIGGER product_catalog_entries_updated_at
  BEFORE UPDATE ON public.product_catalog_entries
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- RLS: admins full access (same pattern as employees)
CREATE POLICY "Admins manage hr_departments" ON public.hr_departments FOR ALL
  USING (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Managers read hr_departments" ON public.hr_departments FOR SELECT
  USING (public.has_role(auth.uid(), 'manager'));

CREATE POLICY "Admins manage hr_work_shifts" ON public.hr_work_shifts FOR ALL
  USING (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Admins manage hr_work_locations" ON public.hr_work_locations FOR ALL
  USING (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Managers read hr_work_locations" ON public.hr_work_locations FOR SELECT
  USING (public.has_role(auth.uid(), 'manager'));

CREATE POLICY "Admins manage hr_employee_profiles" ON public.hr_employee_profiles FOR ALL
  USING (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Managers read hr_employee_profiles" ON public.hr_employee_profiles FOR SELECT
  USING (public.has_role(auth.uid(), 'manager'));

CREATE POLICY "Admins manage hr_attendance_sessions" ON public.hr_attendance_sessions FOR ALL
  USING (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Managers read hr_attendance_sessions" ON public.hr_attendance_sessions FOR SELECT
  USING (public.has_role(auth.uid(), 'manager'));

CREATE POLICY "Admins manage hr_task_definitions" ON public.hr_task_definitions FOR ALL
  USING (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Managers read hr_task_definitions" ON public.hr_task_definitions FOR SELECT
  USING (public.has_role(auth.uid(), 'manager'));

CREATE POLICY "Admins manage hr_task_assignees" ON public.hr_task_assignees FOR ALL
  USING (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Admins manage hr_policy_settings" ON public.hr_policy_settings FOR ALL
  USING (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Managers read hr_policy_settings" ON public.hr_policy_settings FOR SELECT
  USING (public.has_role(auth.uid(), 'manager'));

CREATE POLICY "Admins manage inventory_transfer_batches" ON public.inventory_transfer_batches FOR ALL
  USING (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Warehouse manage inventory_transfer_batches" ON public.inventory_transfer_batches FOR ALL
  USING (public.has_role(auth.uid(), 'warehouse'));

CREATE POLICY "Admins manage inventory_transfer_lines" ON public.inventory_transfer_lines FOR ALL
  USING (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Warehouse manage inventory_transfer_lines" ON public.inventory_transfer_lines FOR ALL
  USING (public.has_role(auth.uid(), 'warehouse'));

CREATE POLICY "Admins manage product_catalog_entries" ON public.product_catalog_entries FOR ALL
  USING (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Managers read product_catalog" ON public.product_catalog_entries FOR SELECT
  USING (public.has_role(auth.uid(), 'manager'));

CREATE INDEX idx_hr_attendance_emp_date ON public.hr_attendance_sessions(erp_employee_id, session_date);
CREATE INDEX idx_transfer_lines_batch ON public.inventory_transfer_lines(batch_id);
