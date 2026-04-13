
-- 1. Create app_role enum
CREATE TYPE public.app_role AS ENUM ('admin', 'manager', 'accountant', 'warehouse', 'sales_rep', 'employee');

-- 2. Profiles table
CREATE TABLE public.profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL UNIQUE,
  full_name TEXT NOT NULL DEFAULT '',
  full_name_en TEXT DEFAULT '',
  avatar_url TEXT DEFAULT '',
  phone TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

-- 3. User roles table
CREATE TABLE public.user_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  role app_role NOT NULL DEFAULT 'employee',
  UNIQUE(user_id, role)
);
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

-- 4. Role permissions table
CREATE TABLE public.role_permissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  role app_role NOT NULL,
  module TEXT NOT NULL,
  screen TEXT NOT NULL,
  can_view BOOLEAN NOT NULL DEFAULT false,
  can_create BOOLEAN NOT NULL DEFAULT false,
  can_edit BOOLEAN NOT NULL DEFAULT false,
  can_delete BOOLEAN NOT NULL DEFAULT false,
  can_print BOOLEAN NOT NULL DEFAULT false,
  can_approve BOOLEAN NOT NULL DEFAULT false,
  UNIQUE(role, module, screen)
);
ALTER TABLE public.role_permissions ENABLE ROW LEVEL SECURITY;

-- 5. Employees table
CREATE TABLE public.employees (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  employee_code TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  full_name_en TEXT DEFAULT '',
  department TEXT NOT NULL DEFAULT 'عام',
  job_title TEXT NOT NULL DEFAULT 'موظف',
  hire_date DATE NOT NULL DEFAULT CURRENT_DATE,
  base_salary NUMERIC(12,2) NOT NULL DEFAULT 0,
  allowances NUMERIC(12,2) NOT NULL DEFAULT 0,
  phone TEXT DEFAULT '',
  email TEXT DEFAULT '',
  national_id TEXT DEFAULT '',
  address TEXT DEFAULT '',
  emergency_contact TEXT DEFAULT '',
  bank_account TEXT DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT true,
  notes TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.employees ENABLE ROW LEVEL SECURITY;

-- 6. Attendance table
CREATE TABLE public.attendance (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID REFERENCES public.employees(id) ON DELETE CASCADE NOT NULL,
  date DATE NOT NULL DEFAULT CURRENT_DATE,
  check_in TIMESTAMPTZ,
  check_out TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'present' CHECK (status IN ('present', 'absent', 'late', 'leave', 'holiday')),
  notes TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(employee_id, date)
);
ALTER TABLE public.attendance ENABLE ROW LEVEL SECURITY;

-- 7. Leave requests table
CREATE TABLE public.leave_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID REFERENCES public.employees(id) ON DELETE CASCADE NOT NULL,
  leave_type TEXT NOT NULL DEFAULT 'annual' CHECK (leave_type IN ('annual', 'sick', 'emergency', 'unpaid', 'other')),
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  days INTEGER NOT NULL DEFAULT 1,
  reason TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  approved_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.leave_requests ENABLE ROW LEVEL SECURITY;

-- 8. Payroll table
CREATE TABLE public.payroll (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID REFERENCES public.employees(id) ON DELETE CASCADE NOT NULL,
  month INTEGER NOT NULL CHECK (month BETWEEN 1 AND 12),
  year INTEGER NOT NULL,
  base_salary NUMERIC(12,2) NOT NULL DEFAULT 0,
  allowances NUMERIC(12,2) NOT NULL DEFAULT 0,
  overtime_hours NUMERIC(6,2) NOT NULL DEFAULT 0,
  overtime_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  bonuses NUMERIC(12,2) NOT NULL DEFAULT 0,
  deductions NUMERIC(12,2) NOT NULL DEFAULT 0,
  late_deductions NUMERIC(12,2) NOT NULL DEFAULT 0,
  absence_deductions NUMERIC(12,2) NOT NULL DEFAULT 0,
  insurance NUMERIC(12,2) NOT NULL DEFAULT 0,
  taxes NUMERIC(12,2) NOT NULL DEFAULT 0,
  net_salary NUMERIC(12,2) NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'calculated', 'approved', 'paid')),
  paid_at TIMESTAMPTZ,
  notes TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(employee_id, month, year)
);
ALTER TABLE public.payroll ENABLE ROW LEVEL SECURITY;

-- 9. Security definer function for role check
CREATE OR REPLACE FUNCTION public.has_role(_user_id UUID, _role app_role)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id AND role = _role
  )
$$;

-- 10. Function to get employee_id for current user
CREATE OR REPLACE FUNCTION public.get_my_employee_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT id FROM public.employees WHERE user_id = auth.uid() LIMIT 1
$$;

-- 11. Auto-create profile on signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (user_id, full_name)
  VALUES (NEW.id, COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.email));
  RETURN NEW;
END;
$$;

CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 12. Updated_at trigger function
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public;

CREATE TRIGGER update_profiles_updated_at BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_employees_updated_at BEFORE UPDATE ON public.employees FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_leave_requests_updated_at BEFORE UPDATE ON public.leave_requests FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 13. RLS Policies

-- Profiles: users see own, admins see all
CREATE POLICY "Users view own profile" ON public.profiles FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Admins view all profiles" ON public.profiles FOR SELECT USING (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Users update own profile" ON public.profiles FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Admins manage profiles" ON public.profiles FOR ALL USING (public.has_role(auth.uid(), 'admin'));

-- User roles: only admins
CREATE POLICY "Admins manage roles" ON public.user_roles FOR ALL USING (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Users view own roles" ON public.user_roles FOR SELECT USING (auth.uid() = user_id);

-- Role permissions: admins manage, all authenticated read
CREATE POLICY "Anyone can view permissions" ON public.role_permissions FOR SELECT TO authenticated USING (true);
CREATE POLICY "Admins manage permissions" ON public.role_permissions FOR ALL USING (public.has_role(auth.uid(), 'admin'));

-- Employees: admins/managers full, employee sees self
CREATE POLICY "Admins manage employees" ON public.employees FOR ALL USING (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Managers view employees" ON public.employees FOR SELECT USING (public.has_role(auth.uid(), 'manager'));
CREATE POLICY "Employee views self" ON public.employees FOR SELECT USING (auth.uid() = user_id);

-- Attendance: admins full, employee sees own
CREATE POLICY "Admins manage attendance" ON public.attendance FOR ALL USING (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Employee views own attendance" ON public.attendance FOR SELECT USING (employee_id = public.get_my_employee_id());
CREATE POLICY "Employee records own attendance" ON public.attendance FOR INSERT WITH CHECK (employee_id = public.get_my_employee_id());

-- Leave requests: admins full, employee manages own
CREATE POLICY "Admins manage leaves" ON public.leave_requests FOR ALL USING (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Employee views own leaves" ON public.leave_requests FOR SELECT USING (employee_id = public.get_my_employee_id());
CREATE POLICY "Employee creates own leave" ON public.leave_requests FOR INSERT WITH CHECK (employee_id = public.get_my_employee_id());

-- Payroll: admins/accountants manage, employee sees own
CREATE POLICY "Admins manage payroll" ON public.payroll FOR ALL USING (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Accountants manage payroll" ON public.payroll FOR ALL USING (public.has_role(auth.uid(), 'accountant'));
CREATE POLICY "Employee views own payroll" ON public.payroll FOR SELECT USING (employee_id = public.get_my_employee_id());

-- 14. Seed default permissions for admin role (full access to everything)
INSERT INTO public.role_permissions (role, module, screen, can_view, can_create, can_edit, can_delete, can_print, can_approve) VALUES
('admin', 'sales', 'invoices', true, true, true, true, true, true),
('admin', 'sales', 'customers', true, true, true, true, true, true),
('admin', 'sales', 'quotes', true, true, true, true, true, true),
('admin', 'sales', 'returns', true, true, true, true, true, true),
('admin', 'sales', 'installments', true, true, true, true, true, true),
('admin', 'sales', 'checks', true, true, true, true, true, true),
('admin', 'purchases', 'invoices', true, true, true, true, true, true),
('admin', 'purchases', 'suppliers', true, true, true, true, true, true),
('admin', 'purchases', 'shipments', true, true, true, true, true, true),
('admin', 'purchases', 'customs', true, true, true, true, true, true),
('admin', 'purchases', 'lcs', true, true, true, true, true, true),
('admin', 'purchases', 'landed-cost', true, true, true, true, true, true),
('admin', 'purchases', 'currency', true, true, true, true, true, true),
('admin', 'warehouse', 'inventory', true, true, true, true, true, true),
('admin', 'warehouse', 'management', true, true, true, true, true, true),
('admin', 'warehouse', 'serials', true, true, true, true, true, true),
('admin', 'warehouse', 'bom', true, true, true, true, true, true),
('admin', 'warehouse', 'stocktake', true, true, true, true, true, true),
('admin', 'finance', 'treasury', true, true, true, true, true, true),
('admin', 'finance', 'accounts', true, true, true, true, true, true),
('admin', 'finance', 'expenses', true, true, true, true, true, true),
('admin', 'finance', 'journal', true, true, true, true, true, true),
('admin', 'finance', 'reports', true, true, true, true, true, true),
('admin', 'hr', 'employees', true, true, true, true, true, true),
('admin', 'hr', 'attendance', true, true, true, true, true, true),
('admin', 'hr', 'payroll', true, true, true, true, true, true),
('admin', 'hr', 'leaves', true, true, true, true, true, true),
('admin', 'maintenance', 'jobcards', true, true, true, true, true, true),
('admin', 'legal', 'cases', true, true, true, true, true, true),
('admin', 'admin', 'audit', true, true, true, true, true, true),
('admin', 'admin', 'settings', true, true, true, true, true, true),
-- Employee: can only view own HR data
('employee', 'hr', 'attendance', true, true, false, false, false, false),
('employee', 'hr', 'leaves', true, true, false, false, false, false),
('employee', 'hr', 'payroll', true, false, false, false, true, false),
-- Accountant: finance + payroll
('accountant', 'finance', 'treasury', true, true, true, false, true, true),
('accountant', 'finance', 'accounts', true, true, true, false, true, false),
('accountant', 'finance', 'expenses', true, true, true, true, true, true),
('accountant', 'finance', 'journal', true, true, true, false, true, false),
('accountant', 'finance', 'reports', true, false, false, false, true, false),
('accountant', 'hr', 'payroll', true, true, true, false, true, true),
-- Warehouse: inventory management
('warehouse', 'warehouse', 'inventory', true, true, true, false, true, false),
('warehouse', 'warehouse', 'management', true, true, true, false, true, false),
('warehouse', 'warehouse', 'serials', true, true, true, false, true, false),
('warehouse', 'warehouse', 'bom', true, true, true, false, true, false),
('warehouse', 'warehouse', 'stocktake', true, true, true, false, true, true),
-- Sales rep: sales only
('sales_rep', 'sales', 'invoices', true, true, true, false, true, false),
('sales_rep', 'sales', 'customers', true, true, true, false, true, false),
('sales_rep', 'sales', 'quotes', true, true, true, false, true, false),
('sales_rep', 'sales', 'returns', true, true, false, false, true, false);
