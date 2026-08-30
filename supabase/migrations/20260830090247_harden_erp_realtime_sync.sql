-- Make the key/value store the canonical cross-device ERP state.
GRANT SELECT, INSERT, UPDATE ON TABLE public.erp_sync_kv TO anon, authenticated;

ALTER TABLE public.erp_sync_kv ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_sync_kv REPLICA IDENTITY FULL;

DROP POLICY IF EXISTS "erp_sync_kv_anon_all" ON public.erp_sync_kv;
DROP POLICY IF EXISTS "erp_sync_kv_workspace_access" ON public.erp_sync_kv;
CREATE POLICY "erp_sync_kv_workspace_access"
  ON public.erp_sync_kv
  FOR ALL
  TO anon, authenticated
  USING (workspace_id <> '')
  WITH CHECK (workspace_id <> '' AND storage_key LIKE 'erp\_%' ESCAPE '\');

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'erp_sync_kv'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.erp_sync_kv;
  END IF;
END $$;
