import { supabase } from "@/integrations/supabase/client";
import { sortParticipantPair } from "@/lib/chatIdentity";
import { readBusinessRaw, writeBusinessRaw } from "@/lib/erpStore";

/** جداول المحادثة قد لا تكون في types المولّدة بعد */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

const LOCAL_KEY = "erp_employee_chat_v1";
const CHANNEL_NAME = "erp-employee-chat";

export type EmployeeChatConversation = {
  id: string;
  participant_a: string;
  participant_b: string;
  last_message: string;
  last_message_at: string;
  other_id?: string;
  other_name?: string;
  unread_count?: number;
};

export type EmployeeChatMessage = {
  id: string;
  conversation_id: string;
  sender_id: string;
  content: string;
  read_at: string | null;
  created_at: string;
};

type LocalStore = {
  conversations: EmployeeChatConversation[];
  messages: EmployeeChatMessage[];
};

function readLocal(): LocalStore {
  try {
    const raw = readBusinessRaw(LOCAL_KEY);
    if (!raw) return { conversations: [], messages: [] };
    const parsed = JSON.parse(raw) as Partial<LocalStore> | null;
    return {
      conversations: Array.isArray(parsed?.conversations) ? parsed.conversations : [],
      messages: Array.isArray(parsed?.messages) ? parsed.messages : [],
    };
  } catch {
    return { conversations: [], messages: [] };
  }
}

function writeLocal(store: LocalStore) {
  void writeBusinessRaw(LOCAL_KEY, JSON.stringify(store));
  try {
    new BroadcastChannel(CHANNEL_NAME).postMessage({ type: "update" });
  } catch {
    /* ignore */
  }
}

function hasSupabase() {
  return Boolean(import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY);
}

export async function fetchConversations(
  meId: string,
  nameById: Record<string, string>
): Promise<EmployeeChatConversation[]> {
  if (hasSupabase()) {
    try {
      const { data, error } = await db
        .from("employee_chat_conversations")
        .select("*")
        .or(`participant_a.eq.${meId},participant_b.eq.${meId}`)
        .order("last_message_at", { ascending: false });

      if (!error && data) {
        const rows = data as unknown as EmployeeChatConversation[];
        return Promise.all(
          rows.map(async (c) => {
            const otherId = c.participant_a === meId ? c.participant_b : c.participant_a;
            const { count } = await db
              .from("employee_chat_messages")
              .select("*", { count: "exact", head: true })
              .eq("conversation_id", c.id)
              .neq("sender_id", meId)
              .is("read_at", null);
            return {
              ...c,
              other_id: otherId,
              other_name: nameById[otherId] || otherId,
              unread_count: count || 0,
            };
          })
        );
      }
    } catch {
      /* fallback local */
    }
  }

  const store = readLocal();
  return store.conversations
    .filter((c) => c.participant_a === meId || c.participant_b === meId)
    .map((c) => {
      const otherId = c.participant_a === meId ? c.participant_b : c.participant_a;
      const unread = store.messages.filter(
        (m) => m.conversation_id === c.id && m.sender_id !== meId && !m.read_at
      ).length;
      return {
        ...c,
        other_id: otherId,
        other_name: nameById[otherId] || otherId,
        unread_count: unread,
      };
    })
    .sort((a, b) => new Date(b.last_message_at).getTime() - new Date(a.last_message_at).getTime());
}

export async function fetchMessages(conversationId: string): Promise<EmployeeChatMessage[]> {
  if (hasSupabase()) {
    try {
      const { data, error } = await db
        .from("employee_chat_messages")
        .select("*")
        .eq("conversation_id", conversationId)
        .order("created_at", { ascending: true });
      if (!error && data) return data as unknown as EmployeeChatMessage[];
    } catch {
      /* local */
    }
  }
  return readLocal().messages.filter((m) => m.conversation_id === conversationId);
}

export async function markConversationRead(conversationId: string, meId: string) {
  const now = new Date().toISOString();
  if (hasSupabase()) {
    try {
      await db
        .from("employee_chat_messages")
        .update({ read_at: now })
        .eq("conversation_id", conversationId)
        .neq("sender_id", meId)
        .is("read_at", null);
    } catch {
      /* local */
    }
  }
  const store = readLocal();
  let changed = false;
  store.messages.forEach((m) => {
    if (m.conversation_id === conversationId && m.sender_id !== meId && !m.read_at) {
      m.read_at = now;
      changed = true;
    }
  });
  if (changed) writeLocal(store);
}

async function ensureConversation(
  meId: string,
  otherId: string
): Promise<EmployeeChatConversation> {
  const [a, b] = sortParticipantPair(meId, otherId);

  if (hasSupabase()) {
    try {
      const { data: existing } = await db
        .from("employee_chat_conversations")
        .select("*")
        .eq("participant_a", a)
        .eq("participant_b", b)
        .maybeSingle();

      if (existing) return existing as unknown as EmployeeChatConversation;

      const { data: created, error } = await db
        .from("employee_chat_conversations")
        .insert({ participant_a: a, participant_b: b, last_message: "", last_message_at: new Date().toISOString() })
        .select()
        .single();

      if (!error && created) return created as unknown as EmployeeChatConversation;
    } catch {
      /* local */
    }
  }

  const store = readLocal();
  let conv = store.conversations.find((c) => c.participant_a === a && c.participant_b === b);
  if (!conv) {
    conv = {
      id: `local-${a}-${b}`,
      participant_a: a,
      participant_b: b,
      last_message: "",
      last_message_at: new Date().toISOString(),
    };
    store.conversations.push(conv);
    writeLocal(store);
  }
  return conv;
}

export async function startConversation(
  meId: string,
  otherId: string
): Promise<EmployeeChatConversation> {
  return ensureConversation(meId, otherId);
}

export async function sendChatMessage(
  conversationId: string,
  senderId: string,
  content: string
): Promise<EmployeeChatMessage | null> {
  const trimmed = content.trim();
  if (!trimmed) return null;
  const now = new Date().toISOString();

  if (hasSupabase() && !conversationId.startsWith("local-")) {
    try {
      const { data: msg, error } = await db
        .from("employee_chat_messages")
        .insert({
          conversation_id: conversationId,
          sender_id: senderId,
          content: trimmed,
        })
        .select()
        .single();

      if (!error && msg) {
        await db
          .from("employee_chat_conversations")
          .update({ last_message: trimmed, last_message_at: now })
          .eq("id", conversationId);
        return msg as unknown as EmployeeChatMessage;
      }
    } catch {
      /* local */
    }
  }

  const store = readLocal();
  const message: EmployeeChatMessage = {
    id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    conversation_id: conversationId,
    sender_id: senderId,
    content: trimmed,
    read_at: null,
    created_at: now,
  };
  store.messages.push(message);
  const conv = store.conversations.find((c) => c.id === conversationId);
  if (conv) {
    conv.last_message = trimmed;
    conv.last_message_at = now;
  }
  writeLocal(store);
  return message;
}

export function subscribeChatUpdates(onUpdate: () => void): () => void {
  let channel: BroadcastChannel | null = null;
  try {
    channel = new BroadcastChannel(CHANNEL_NAME);
    channel.onmessage = () => onUpdate();
  } catch {
    /* ignore */
  }
  const interval = window.setInterval(onUpdate, 2500);

  let realtimeOff: (() => void) | null = null;
  if (hasSupabase()) {
    const sub = supabase
      .channel("employee-chat-realtime")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "employee_chat_messages" },
        () => onUpdate()
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "employee_chat_conversations" },
        () => onUpdate()
      )
      .subscribe();
    realtimeOff = () => {
      supabase.removeChannel(sub);
    };
  }

  return () => {
    if (channel) channel.close();
    window.clearInterval(interval);
    realtimeOff?.();
  };
}
