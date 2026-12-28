CREATE TABLE IF NOT EXISTS public.erp_employee_devices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id text NOT NULL,
  public_key text NOT NULL,
  key_id text NOT NULL,
  device_model text,
  android_version text,
  first_ip text,
  last_ip text,
  registered_at timestamptz NOT NULL DEFAULT now(),
  last_login_at timestamptz,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'revoked'))
);

CREATE UNIQUE INDEX IF NOT EXISTS erp_employee_devices_one_active
  ON public.erp_employee_devices (employee_id)
  WHERE status = 'active';

CREATE INDEX IF NOT EXISTS erp_employee_devices_employee_idx
  ON public.erp_employee_devices (employee_id);

CREATE TABLE IF NOT EXISTS public.erp_device_challenges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id text NOT NULL,
  action text NOT NULL CHECK (action IN ('register', 'login')),
  nonce text NOT NULL,
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  public_key_thumbprint text
);

CREATE INDEX IF NOT EXISTS erp_device_challenges_employee_idx
  ON public.erp_device_challenges (employee_id, expires_at DESC);

CREATE TABLE IF NOT EXISTS public.erp_access_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id text,
  role text NOT NULL CHECK (role IN ('admin', 'hr', 'employee')),
  device_id uuid,
  refresh_token_hash text NOT NULL,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS erp_access_sessions_employee_idx
  ON public.erp_access_sessions (employee_id)
  WHERE revoked_at IS NULL;

ALTER TABLE public.erp_employee_devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_device_challenges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_access_sessions ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.erp_employee_devices FROM anon, authenticated;
REVOKE ALL ON TABLE public.erp_device_challenges FROM anon, authenticated;
REVOKE ALL ON TABLE public.erp_access_sessions FROM anon, authenticated;

REVOKE ALL ON TABLE public.erp_sync_kv FROM anon;

DROP POLICY IF EXISTS "erp_sync_kv_workspace_access" ON public.erp_sync_kv;
DROP POLICY IF EXISTS "erp_sync_kv_app_role_access" ON public.erp_sync_kv;

CREATE POLICY "erp_sync_kv_app_role_access"
  ON public.erp_sync_kv
  FOR ALL
  TO authenticated
  USING (
    workspace_id <> ''
    AND (
      COALESCE(auth.jwt()->>'app_role', '') IN ('admin', 'hr')
      OR (
        COALESCE(auth.jwt()->>'app_role', '') = 'employee'
        AND storage_key IN ('erp_attendance_v2', 'erp_attendance_presence_v1')
      )
    )
  )
  WITH CHECK (
    workspace_id <> ''
    AND storage_key LIKE 'erp\_%' ESCAPE '\'
    AND (
      COALESCE(auth.jwt()->>'app_role', '') IN ('admin', 'hr')
      OR (
        COALESCE(auth.jwt()->>'app_role', '') = 'employee'
        AND storage_key IN ('erp_attendance_v2', 'erp_attendance_presence_v1')
      )
    )
  );
