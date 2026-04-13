import { useState, useEffect, useRef, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Send, Search, MessageSquarePlus, Check, CheckCheck, ArrowRight } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";
import { format, isToday, isYesterday } from "date-fns";
import { ar } from "date-fns/locale";

interface Profile {
  user_id: string;
  full_name: string;
  avatar_url: string | null;
}

interface Conversation {
  id: string;
  user1_id: string;
  user2_id: string;
  last_message: string;
  last_message_at: string;
  other_user?: Profile;
  unread_count?: number;
}

interface Message {
  id: string;
  conversation_id: string;
  sender_id: string;
  content: string;
  read_at: string | null;
  created_at: string;
}

function formatTime(dateStr: string) {
  const d = new Date(dateStr);
  if (isToday(d)) return format(d, "hh:mm a", { locale: ar });
  if (isYesterday(d)) return "أمس " + format(d, "hh:mm a", { locale: ar });
  return format(d, "dd/MM hh:mm a", { locale: ar });
}

function getInitials(name: string) {
  return name?.split(" ").map(w => w[0]).join("").slice(0, 2) || "؟";
}

export default function MessagesPage() {
  const { user } = useAuth();
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConv, setActiveConv] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [newMsg, setNewMsg] = useState("");
  const [search, setSearch] = useState("");
  const [showNewChat, setShowNewChat] = useState(false);
  const [allUsers, setAllUsers] = useState<Profile[]>([]);
  const [userSearch, setUserSearch] = useState("");
  const [sending, setSending] = useState(false);
  const [showMobileChat, setShowMobileChat] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, []);

  // Fetch conversations
  const fetchConversations = useCallback(async () => {
    if (!user) return;
    const { data: convs } = await supabase
      .from("conversations")
      .select("*")
      .or(`user1_id.eq.${user.id},user2_id.eq.${user.id}`)
      .order("last_message_at", { ascending: false });

    if (!convs) return;

    // Get other user profiles
    const otherIds = convs.map(c => c.user1_id === user.id ? c.user2_id : c.user1_id);
    const { data: profiles } = await supabase
      .from("profiles")
      .select("user_id, full_name, avatar_url")
      .in("user_id", otherIds);

    // Get unread counts
    const enriched = await Promise.all(convs.map(async (c) => {
      const otherProfile = profiles?.find(p => p.user_id === (c.user1_id === user.id ? c.user2_id : c.user1_id));
      const { count } = await supabase
        .from("messages")
        .select("*", { count: "exact", head: true })
        .eq("conversation_id", c.id)
        .neq("sender_id", user.id)
        .is("read_at", null);
      return { ...c, other_user: otherProfile, unread_count: count || 0 };
    }));

    setConversations(enriched);
  }, [user]);

  useEffect(() => { fetchConversations(); }, [fetchConversations]);

  // Fetch messages for active conversation
  useEffect(() => {
    if (!activeConv) return;
    const fetchMessages = async () => {
      const { data } = await supabase
        .from("messages")
        .select("*")
        .eq("conversation_id", activeConv.id)
        .order("created_at", { ascending: true });
      setMessages(data || []);
      setTimeout(scrollToBottom, 100);

      // Mark unread as read
      if (user) {
        await supabase
          .from("messages")
          .update({ read_at: new Date().toISOString() })
          .eq("conversation_id", activeConv.id)
          .neq("sender_id", user.id)
          .is("read_at", null);
      }
    };
    fetchMessages();
  }, [activeConv, user, scrollToBottom]);

  // Realtime subscription
  useEffect(() => {
    if (!activeConv) return;
    const channel = supabase
      .channel(`messages-${activeConv.id}`)
      .on("postgres_changes", {
        event: "INSERT",
        schema: "public",
        table: "messages",
        filter: `conversation_id=eq.${activeConv.id}`,
      }, (payload) => {
        const newMessage = payload.new as Message;
        setMessages(prev => {
          if (prev.find(m => m.id === newMessage.id)) return prev;
          return [...prev, newMessage];
        });
        setTimeout(scrollToBottom, 100);
        // Mark as read if from other user
        if (user && newMessage.sender_id !== user.id) {
          supabase.from("messages").update({ read_at: new Date().toISOString() }).eq("id", newMessage.id);
        }
      })
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, [activeConv, user, scrollToBottom]);

  // Realtime for conversation updates
  useEffect(() => {
    const channel = supabase
      .channel("conversations-updates")
      .on("postgres_changes", {
        event: "*",
        schema: "public",
        table: "conversations",
      }, () => { fetchConversations(); })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [fetchConversations]);

  // Send message
  const handleSend = async () => {
    if (!newMsg.trim() || !activeConv || !user || sending) return;
    setSending(true);
    const content = newMsg.trim();
    setNewMsg("");

    const { error } = await supabase.from("messages").insert({
      conversation_id: activeConv.id,
      sender_id: user.id,
      content,
    });

    if (error) {
      toast.error("فشل إرسال الرسالة");
      setNewMsg(content);
    } else {
      await supabase.from("conversations").update({
        last_message: content,
        last_message_at: new Date().toISOString(),
      }).eq("id", activeConv.id);
      fetchConversations();
    }
    setSending(false);
    inputRef.current?.focus();
  };

  // Start new conversation
  const startConversation = async (otherUserId: string) => {
    if (!user) return;
    // Check existing
    const { data: existing } = await supabase
      .from("conversations")
      .select("*")
      .or(`and(user1_id.eq.${user.id},user2_id.eq.${otherUserId}),and(user1_id.eq.${otherUserId},user2_id.eq.${user.id})`);

    if (existing && existing.length > 0) {
      const otherProfile = allUsers.find(u => u.user_id === otherUserId);
      setActiveConv({ ...existing[0], other_user: otherProfile });
      setShowNewChat(false);
      setShowMobileChat(true);
      return;
    }

    const { data, error } = await supabase.from("conversations").insert({
      user1_id: user.id,
      user2_id: otherUserId,
    }).select().single();

    if (error) { toast.error("فشل بدء المحادثة"); return; }

    const otherProfile = allUsers.find(u => u.user_id === otherUserId);
    setActiveConv({ ...data, other_user: otherProfile });
    setShowNewChat(false);
    setShowMobileChat(true);
    fetchConversations();
  };

  // Fetch all users for new chat
  useEffect(() => {
    if (!showNewChat || !user) return;
    (async () => {
      const { data } = await supabase
        .from("profiles")
        .select("user_id, full_name, avatar_url")
        .neq("user_id", user.id);
      setAllUsers(data || []);
    })();
  }, [showNewChat, user]);

  const filteredConversations = conversations.filter(c =>
    !search || c.other_user?.full_name?.includes(search)
  );

  const filteredUsers = allUsers.filter(u =>
    !userSearch || u.full_name?.includes(userSearch)
  );

  const selectConversation = (conv: Conversation) => {
    setActiveConv(conv);
    setShowMobileChat(true);
  };

  return (
    <div className="h-[calc(100vh-8rem)]">
      <div className="grid grid-cols-1 md:grid-cols-12 gap-0 h-full rounded-xl overflow-hidden border border-border bg-card">
        {/* Sidebar - Conversations List */}
        <div className={`md:col-span-4 lg:col-span-3 border-l border-border flex flex-col ${showMobileChat ? "hidden md:flex" : "flex"}`}>
          {/* Header */}
          <div className="p-4 border-b border-border flex items-center justify-between">
            <h2 className="font-bold text-lg">المحادثات</h2>
            <Button variant="ghost" size="icon" onClick={() => setShowNewChat(true)} title="محادثة جديدة">
              <MessageSquarePlus className="h-5 w-5" />
            </Button>
          </div>

          {/* Search */}
          <div className="p-3 border-b border-border">
            <div className="relative">
              <Search className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="بحث في المحادثات..."
                className="pr-9"
              />
            </div>
          </div>

          {/* Conversations */}
          <ScrollArea className="flex-1">
            {filteredConversations.length === 0 ? (
              <div className="p-8 text-center text-muted-foreground text-sm">
                <MessageSquarePlus className="h-10 w-10 mx-auto mb-3 opacity-40" />
                <p>لا توجد محادثات</p>
                <Button variant="link" onClick={() => setShowNewChat(true)} className="mt-2 text-primary">ابدأ محادثة جديدة</Button>
              </div>
            ) : (
              filteredConversations.map(conv => (
                <div
                  key={conv.id}
                  onClick={() => selectConversation(conv)}
                  className={`flex items-center gap-3 p-3 cursor-pointer transition-colors border-b border-border/40 hover:bg-muted/50 ${activeConv?.id === conv.id ? "bg-muted/70" : ""}`}
                >
                  <Avatar className="h-11 w-11 shrink-0">
                    <AvatarFallback className="bg-primary/10 text-primary font-semibold text-sm">
                      {getInitials(conv.other_user?.full_name || "")}
                    </AvatarFallback>
                  </Avatar>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between">
                      <p className="font-semibold text-sm truncate">{conv.other_user?.full_name || "مستخدم"}</p>
                      <span className="text-[11px] text-muted-foreground shrink-0">{formatTime(conv.last_message_at)}</span>
                    </div>
                    <div className="flex items-center justify-between mt-0.5">
                      <p className="text-xs text-muted-foreground truncate max-w-[180px]">{conv.last_message || "لا توجد رسائل بعد"}</p>
                      {(conv.unread_count ?? 0) > 0 && (
                        <span className="bg-primary text-primary-foreground text-[10px] rounded-full min-w-[20px] h-5 flex items-center justify-center px-1.5 font-bold shrink-0">
                          {conv.unread_count}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              ))
            )}
          </ScrollArea>
        </div>

        {/* Chat Area */}
        <div className={`md:col-span-8 lg:col-span-9 flex flex-col ${!showMobileChat ? "hidden md:flex" : "flex"}`}>
          {activeConv ? (
            <>
              {/* Chat Header */}
              <div className="p-3 border-b border-border flex items-center gap-3">
                <Button variant="ghost" size="icon" className="md:hidden" onClick={() => setShowMobileChat(false)}>
                  <ArrowRight className="h-5 w-5" />
                </Button>
                <Avatar className="h-10 w-10">
                  <AvatarFallback className="bg-primary/10 text-primary font-semibold">
                    {getInitials(activeConv.other_user?.full_name || "")}
                  </AvatarFallback>
                </Avatar>
                <div>
                  <p className="font-semibold text-sm">{activeConv.other_user?.full_name || "مستخدم"}</p>
                  <p className="text-xs text-muted-foreground">متصل</p>
                </div>
              </div>

              {/* Messages */}
              <ScrollArea className="flex-1 p-4">
                <div className="space-y-3 max-w-3xl mx-auto">
                  {messages.map((msg, i) => {
                    const isMine = msg.sender_id === user?.id;
                    const showDate = i === 0 || format(new Date(msg.created_at), "yyyy-MM-dd") !== format(new Date(messages[i - 1].created_at), "yyyy-MM-dd");
                    return (
                      <div key={msg.id}>
                        {showDate && (
                          <div className="text-center my-4">
                            <span className="bg-muted text-muted-foreground text-[11px] px-3 py-1 rounded-full">
                              {isToday(new Date(msg.created_at)) ? "اليوم" : isYesterday(new Date(msg.created_at)) ? "أمس" : format(new Date(msg.created_at), "dd MMMM yyyy", { locale: ar })}
                            </span>
                          </div>
                        )}
                        <div className={`flex ${isMine ? "justify-start" : "justify-end"}`}>
                          <div className={`max-w-[75%] rounded-2xl px-4 py-2.5 shadow-sm ${isMine ? "bg-primary text-primary-foreground rounded-bl-md" : "bg-muted rounded-br-md"}`}>
                            <p className="text-sm leading-relaxed whitespace-pre-wrap">{msg.content}</p>
                            <div className={`flex items-center gap-1 mt-1 ${isMine ? "justify-start" : "justify-end"}`}>
                              <span className={`text-[10px] ${isMine ? "text-primary-foreground/60" : "text-muted-foreground"}`}>
                                {format(new Date(msg.created_at), "hh:mm a", { locale: ar })}
                              </span>
                              {isMine && (
                                msg.read_at
                                  ? <CheckCheck className="h-3.5 w-3.5 text-primary-foreground/60" />
                                  : <Check className="h-3.5 w-3.5 text-primary-foreground/40" />
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                  <div ref={messagesEndRef} />
                </div>
              </ScrollArea>

              {/* Input */}
              <div className="p-3 border-t border-border">
                <div className="flex gap-2 max-w-3xl mx-auto">
                  <Input
                    ref={inputRef}
                    value={newMsg}
                    onChange={e => setNewMsg(e.target.value)}
                    placeholder="اكتب رسالة..."
                    onKeyDown={e => e.key === "Enter" && !e.shiftKey && handleSend()}
                    className="flex-1"
                    disabled={sending}
                  />
                  <Button onClick={handleSend} size="icon" disabled={sending || !newMsg.trim()}>
                    <Send className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center">
              <div className="text-center text-muted-foreground space-y-3">
                <MessageSquarePlus className="h-16 w-16 mx-auto opacity-30" />
                <p className="text-lg font-medium">اختر محادثة أو ابدأ واحدة جديدة</p>
                <Button variant="outline" onClick={() => setShowNewChat(true)}>محادثة جديدة</Button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* New Chat Dialog */}
      <Dialog open={showNewChat} onOpenChange={setShowNewChat}>
        <DialogContent className="max-w-md" dir="rtl">
          <DialogHeader>
            <DialogTitle>محادثة جديدة</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <Input
              value={userSearch}
              onChange={e => setUserSearch(e.target.value)}
              placeholder="ابحث عن مستخدم..."
            />
            <ScrollArea className="h-[300px]">
              {filteredUsers.length === 0 ? (
                <p className="text-center text-muted-foreground text-sm py-8">
                  {allUsers.length === 0 ? "لا يوجد مستخدمين آخرين" : "لا توجد نتائج"}
                </p>
              ) : (
                filteredUsers.map(u => (
                  <div
                    key={u.user_id}
                    onClick={() => startConversation(u.user_id)}
                    className="flex items-center gap-3 p-3 rounded-lg hover:bg-muted/50 cursor-pointer transition-colors"
                  >
                    <Avatar className="h-10 w-10">
                      <AvatarFallback className="bg-primary/10 text-primary font-semibold text-sm">
                        {getInitials(u.full_name)}
                      </AvatarFallback>
                    </Avatar>
                    <p className="font-medium text-sm">{u.full_name}</p>
                  </div>
                ))
              )}
            </ScrollArea>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
