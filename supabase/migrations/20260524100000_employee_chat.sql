-- محادثات الموظفين (تعمل مع الدخول التجريبي بدون Supabase Auth)
CREATE TABLE IF NOT EXISTS public.employee_chat_conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  participant_a text NOT NULL,
  participant_b text NOT NULL,
  last_message text DEFAULT '',
  last_message_at timestamptz DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT employee_chat_participants_unique UNIQUE (participant_a, participant_b)
);

CREATE TABLE IF NOT EXISTS public.employee_chat_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES public.employee_chat_conversations(id) ON DELETE CASCADE,
  sender_id text NOT NULL,
  content text NOT NULL,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_employee_chat_msg_conv ON public.employee_chat_messages(conversation_id, created_at);

ALTER TABLE public.employee_chat_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_chat_messages ENABLE ROW LEVEL SECURITY;

CREATE POLICY "employee_chat_conv_open" ON public.employee_chat_conversations
  FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

CREATE POLICY "employee_chat_msg_open" ON public.employee_chat_messages
  FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.employee_chat_messages;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
