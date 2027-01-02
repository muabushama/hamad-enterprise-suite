-- Period-bag and remaining singleton tables for payroll/Google live grids.
-- Isolated / gated: do not apply to production.

CREATE TABLE IF NOT EXISTS public.erp_google_payroll_runs (
  workspace_id text NOT NULL,
  id text NOT NULL,
  period_key text NOT NULL,
  status text,
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, id),
  UNIQUE (workspace_id, period_key)
);

COMMENT ON TABLE public.erp_google_payroll_runs IS
  'KV erp_google_payroll_v1 period bags. extra = GooglePayrollRun including rows.';

CREATE TABLE IF NOT EXISTS public.erp_google_payroll_live (
  workspace_id text NOT NULL,
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id)
);

COMMENT ON TABLE public.erp_google_payroll_live IS
  'KV erp_google_payroll_live_v1 map of period:employeeId -> row.';

CREATE TABLE IF NOT EXISTS public.erp_payroll_islam_settings (
  workspace_id text NOT NULL,
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id)
);

COMMENT ON TABLE public.erp_payroll_islam_settings IS
  'KV erp_payroll_islam_settings_v1.';

CREATE TABLE IF NOT EXISTS public.erp_payroll_sheet_removed (
  workspace_id text NOT NULL,
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id)
);

COMMENT ON TABLE public.erp_payroll_sheet_removed IS
  'KV erp_payroll_sheet_removed_v1 period -> removed ids.';

DO $$
DECLARE
  rec record;
BEGIN
  FOR rec IN
    SELECT * FROM (VALUES
      ('erp_google_payroll_runs','managePayroll'),
      ('erp_google_payroll_live','managePayroll'),
      ('erp_payroll_islam_settings','managePayroll'),
      ('erp_payroll_sheet_removed','managePayroll')
    ) AS t(table_name, perm)
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', rec.table_name);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', rec.table_name);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', rec.table_name || '_perm', rec.table_name);
    EXECUTE format(
      $p$
      CREATE POLICY %I ON public.%I
        FOR ALL TO authenticated
        USING (public.erp_ws_ok(workspace_id) AND public.erp_can(%L))
        WITH CHECK (public.erp_ws_ok(workspace_id) AND public.erp_can(%L))
      $p$,
      rec.table_name || '_perm', rec.table_name, rec.perm, rec.perm
    );
    EXECUTE format('GRANT SELECT, INSERT, UPDATE ON TABLE public.%I TO authenticated', rec.table_name);
    EXECUTE format('GRANT ALL ON TABLE public.%I TO service_role', rec.table_name);
  END LOOP;
END $$;

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'erp_google_payroll_runs','erp_google_payroll_live',
    'erp_payroll_islam_settings','erp_payroll_sheet_removed'
  ] LOOP
    EXECUTE format(
      'DROP TRIGGER IF EXISTS %I ON public.%I; CREATE TRIGGER %I BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.erp_set_updated_at()',
      t || '_set_updated_at', t, t || '_set_updated_at', t
    );
  END LOOP;
END $$;

DO $$
DECLARE
  t text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    CREATE PUBLICATION supabase_realtime;
  END IF;
  FOREACH t IN ARRAY ARRAY[
    'erp_payroll_runs','erp_payroll_lines','erp_google_payroll_runs',
    'erp_stock_holds','erp_attendance_presence'
  ] LOOP
    BEGIN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', t);
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
  END LOOP;
END $$;
