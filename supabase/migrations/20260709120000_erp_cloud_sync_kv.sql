-- تخزين سحابي موحّد لكل مفاتيح erp_* (مزامنة بين الأجهزة)
CREATE TABLE IF NOT EXISTS public.erp_sync_kv (
  workspace_id text NOT NULL,
  storage_key text NOT NULL,
  value text NOT NULL DEFAULT '',
  updated_at_ms bigint NOT NULL DEFAULT (EXTRACT(EPOCH FROM now()) * 1000)::bigint,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, storage_key)
);

CREATE INDEX IF NOT EXISTS erp_sync_kv_updated_idx ON public.erp_sync_kv (workspace_id, updated_at_ms DESC);

ALTER TABLE public.erp_sync_kv ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "erp_sync_kv_anon_all" ON public.erp_sync_kv;
CREATE POLICY "erp_sync_kv_anon_all" ON public.erp_sync_kv
  FOR ALL
  USING (true)
  WITH CHECK (true);

ALTER TABLE public.erp_sync_kv REPLICA IDENTITY FULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'erp_sync_kv'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.erp_sync_kv;
  END IF;
END $$;
