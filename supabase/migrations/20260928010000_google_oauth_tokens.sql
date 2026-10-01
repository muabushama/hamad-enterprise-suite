CREATE TABLE IF NOT EXISTS public.google_oauth_tokens (
  workspace_id text PRIMARY KEY,
  email text,
  account_name text,
  refresh_token text,
  access_token text,
  access_expires_at timestamptz,
  connected_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.google_oauth_tokens ENABLE ROW LEVEL SECURITY;
