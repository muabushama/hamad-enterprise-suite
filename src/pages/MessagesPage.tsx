import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { useAuth } from "@/hooks/useAuth";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Send, Search, MessageSquarePlus, Check, CheckCheck, ArrowRight } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";
import { Skeleton } from "@/components/ui/skeleton";
import { format, isToday, isYesterday } from "date-fns";
import { ar } from "date-fns/locale";
import {
  getChatParticipantFromAuth,
  listChatContacts,
  type ChatParticipant,
} from "@/lib/chatIdentity";
import {
  fetchConversations,
  fetchMessages,
  markConversationRead,
  sendChatMessage,
  startConversation,
  subscribeChatUpdates,
  type EmployeeChatConversation,
  type EmployeeChatMessage,
} from "@/lib/employeeChatService";

function formatTime(dateStr: string) {
  const d = new Date(dateStr);
  if (isToday(d)) return format(d, "hh:mm a", { locale: ar });
  if (isYesterday(d)) return "أمس " + format(d, "hh:mm a", { locale: ar });
  return format(d, "dd/MM hh:mm a", { locale: ar });
}

function getInitials(name: string) {
  return name?.split(" ").map((w) => w[0]).join("").slice(0, 2) || "؟";
}

export default function MessagesPage() {
  const {
    demoSession,
    user,
    displayEmail,
    employeeId,
    employeeName,
    hrStaffName,
  } = useAuth();

  const me = useMemo(
    () =>
      getChatParticipantFromAuth({
        demoSession,
        userId: user?.id,
        displayEmail,
        employeeId,
        employeeName,
        hrStaffName,
      }),
    [demoSession, user?.id, displayEmail, employeeId, employeeName, hrStaffName]
  );

  const contacts = useMemo(
    () => (me ? listChatContacts(me.id) : []),
    [me]
  );

  const nameById = useMemo(() => {
    const map: Record<string, string> = {};
    if (me) map[me.id] = me.name;
    contacts.forEach((c) => {
      map[c.id] = c.name;
    });
    return map;
  }, [me, contacts]);

  const [conversations, setConversations] = useState<EmployeeChatConversation[]>([]);
  const [activeConv, setActiveConv] = useState<EmployeeChatConversation | null>(null);
  const [messages, setMessages] = useState<EmployeeChatMessage[]>([]);
  const [newMsg, setNewMsg] = useState("");
  const [search, setSearch] = useState("");
  const [showNewChat, setShowNewChat] = useState(false);
  const [userSearch, setUserSearch] = useState("");
  const [sending, setSending] = useState(false);
  const [showMobileChat, setShowMobileChat] = useState(false);
  const [loading, setLoading] = useState(true);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, []);

  const reloadConversations = useCallback(async () => {
    if (!me) return;
    const rows = await fetchConversations(me.id, nameById);
    setConversations(rows);
    setLoading(false);
  }, [me, nameById]);

  useEffect(() => {
    if (!me) {
      setLoading(false);
      return;
    }
    reloadConversations();
    return subscribeChatUpdates(() => {
      reloadConversations();
      if (activeConv) {
        fetchMessages(activeConv.id).then(setMessages);
      }
    });
  }, [me, reloadConversations, activeConv?.id]);

  useEffect(() => {
    if (!activeConv || !me) return;
    (async () => {
      const data = await fetchMessages(activeConv.id);
      setMessages(data);
      await markConversationRead(activeConv.id, me.id);
      setTimeout(scrollToBottom, 100);
      reloadConversations();
    })();
  }, [activeConv, me, scrollToBottom, reloadConversations]);

  const handleSend = async () => {
    if (!newMsg.trim() || !activeConv || !me || sending) return;
    setSending(true);
    const content = newMsg.trim();
    setNewMsg("");

    const sent = await sendChatMessage(activeConv.id, me.id, content);
    if (!sent) {
      toast.error("فشل إرسال الرسالة");
      setNewMsg(content);
    } else {
      setMessages((prev) => [...prev, sent]);
      setActiveConv((c) =>
        c ? { ...c, last_message: content, last_message_at: sent.created_at } : c
      );
      reloadConversations();
      setTimeout(scrollToBottom, 80);
    }
    setSending(false);
    inputRef.current?.focus();
  };

  const openChatWith = async (contact: ChatParticipant) => {
    if (!me) return;
    const conv = await startConversation(me.id, contact.id);
    const enriched: EmployeeChatConversation = {
      ...conv,
      other_id: contact.id,
      other_name: contact.name,
    };
    setActiveConv(enriched);
    setShowNewChat(false);
    setShowMobileChat(true);
    reloadConversations();
  };

  const selectConversation = (conv: EmployeeChatConversation) => {
    setActiveConv(conv);
    setShowMobileChat(true);
  };

  const filteredConversations = conversations.filter(
    (c) => !search || c.other_name?.includes(search)
  );

  const filteredContacts = contacts.filter(
    (u) => !userSearch || u.name.includes(userSearch) || u.subtitle?.includes(userSearch)
  );

  if (!me) {
    return (
      <Card className="p-8 text-center text-muted-foreground">
        <p>سجّل الدخول كموظف أو مدير أو HR لاستخدام المحادثات.</p>
      </Card>
    );
  }

  return (
    <div className="h-[calc(100vh-8rem)]">
      <div className="grid grid-cols-1 md:grid-cols-12 gap-0 h-full rounded-xl overflow-hidden border border-border bg-card">
        <div className={`md:col-span-4 lg:col-span-3 border-l border-border flex flex-col ${showMobileChat ? "hidden md:flex" : "flex"}`}>
          <div className="p-4 border-b border-border flex items-center justify-between">
            <div>
              <h2 className="font-bold text-lg">المحادثات</h2>
              <p className="text-xs text-muted-foreground">{me.name}</p>
            </div>
            <Button variant="ghost" size="icon" onClick={() => setShowNewChat(true)} title="محادثة جديدة">
              <MessageSquarePlus className="h-5 w-5" />
            </Button>
          </div>

          <div className="p-3 border-b border-border">
            <div className="relative">
              <Search className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="بحث في المحادثات..."
                className="pr-9"
              />
            </div>
          </div>

          <ScrollArea className="flex-1">
            {loading ? (
              <div className="space-y-3 p-4" aria-busy="true">
                {Array.from({ length: 5 }).map((_, i) => (
                  <div key={i} className="flex items-center gap-3">
                    <Skeleton className="h-11 w-11 rounded-full" />
                    <div className="flex-1 space-y-2">
                      <Skeleton className="h-4 w-2/3" />
                      <Skeleton className="h-3 w-full" />
                    </div>
                  </div>
                ))}
              </div>
            ) : filteredConversations.length === 0 ? (
              <div className="p-8 text-center text-muted-foreground text-sm">
                <MessageSquarePlus className="h-10 w-10 mx-auto mb-3 opacity-40" />
                <p>لا توجد محادثات</p>
                <Button variant="link" onClick={() => setShowNewChat(true)} className="mt-2 text-primary">
                  ابدأ محادثة جديدة
                </Button>
              </div>
            ) : (
              filteredConversations.map((conv) => (
                <div
                  key={conv.id}
                  onClick={() => selectConversation(conv)}
                  className={`flex items-center gap-3 p-3 cursor-pointer transition-colors border-b border-border/40 hover:bg-muted/50 ${activeConv?.id === conv.id ? "bg-muted/70" : ""}`}
                >
                  <Avatar className="h-11 w-11 shrink-0">
                    <AvatarFallback className="bg-primary/10 text-primary font-semibold text-sm">
                      {getInitials(conv.other_name || "")}
                    </AvatarFallback>
                  </Avatar>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between">
                      <p className="font-semibold text-sm truncate">{conv.other_name || "مستخدم"}</p>
                      <span className="text-[11px] text-muted-foreground shrink-0">
                        {formatTime(conv.last_message_at)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between mt-0.5">
                      <p className="text-xs text-muted-foreground truncate max-w-[180px]">
                        {conv.last_message || "لا توجد رسائل بعد"}
                      </p>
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

        <div className={`md:col-span-8 lg:col-span-9 flex flex-col ${!showMobileChat ? "hidden md:flex" : "flex"}`}>
          {activeConv ? (
            <>
              <div className="p-3 border-b border-border flex items-center gap-3">
                <Button variant="ghost" size="icon" className="md:hidden" onClick={() => setShowMobileChat(false)}>
                  <ArrowRight className="h-5 w-5" />
                </Button>
                <Avatar className="h-10 w-10">
                  <AvatarFallback className="bg-primary/10 text-primary font-semibold">
                    {getInitials(activeConv.other_name || "")}
                  </AvatarFallback>
                </Avatar>
                <div>
                  <p className="font-semibold text-sm">{activeConv.other_name}</p>
                  <p className="text-xs text-muted-foreground">محادثة داخلية</p>
                </div>
              </div>

              <ScrollArea className="flex-1 p-4">
                <div className="space-y-3 max-w-3xl mx-auto">
                  {messages.map((msg, i) => {
                    const isMine = msg.sender_id === me.id;
                    const showDate =
                      i === 0 ||
                      format(new Date(msg.created_at), "yyyy-MM-dd") !==
                        format(new Date(messages[i - 1].created_at), "yyyy-MM-dd");
                    return (
                      <div key={msg.id}>
                        {showDate && (
                          <div className="text-center my-4">
                            <span className="bg-muted text-muted-foreground text-[11px] px-3 py-1 rounded-full">
                              {isToday(new Date(msg.created_at))
                                ? "اليوم"
                                : isYesterday(new Date(msg.created_at))
                                  ? "أمس"
                                  : format(new Date(msg.created_at), "dd MMMM yyyy", { locale: ar })}
                            </span>
                          </div>
                        )}
                        <div className={`flex ${isMine ? "justify-start" : "justify-end"}`}>
                          <div
                            className={`max-w-[75%] rounded-2xl px-4 py-2.5 shadow-sm ${isMine ? "bg-primary text-primary-foreground rounded-bl-md" : "bg-muted rounded-br-md"}`}
                          >
                            <p className="text-sm leading-relaxed whitespace-pre-wrap">{msg.content}</p>
                            <div className={`flex items-center gap-1 mt-1 ${isMine ? "justify-start" : "justify-end"}`}>
                              <span
                                className={`text-[10px] ${isMine ? "text-primary-foreground/60" : "text-muted-foreground"}`}
                              >
                                {format(new Date(msg.created_at), "hh:mm a", { locale: ar })}
                              </span>
                              {isMine &&
                                (msg.read_at ? (
                                  <CheckCheck className="h-3.5 w-3.5 text-primary-foreground/60" />
                                ) : (
                                  <Check className="h-3.5 w-3.5 text-primary-foreground/40" />
                                ))}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                  <div ref={messagesEndRef} />
                </div>
              </ScrollArea>

              <div className="p-3 border-t border-border">
                <div className="flex gap-2 max-w-3xl mx-auto">
                  <Input
                    ref={inputRef}
                    value={newMsg}
                    onChange={(e) => setNewMsg(e.target.value)}
                    placeholder="اكتب رسالة..."
                    onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && handleSend()}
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
                <Button variant="outline" onClick={() => setShowNewChat(true)}>
                  محادثة جديدة
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>

      <Dialog open={showNewChat} onOpenChange={setShowNewChat}>
        <DialogContent className="max-w-md" dir="rtl">
          <DialogHeader>
            <DialogTitle>محادثة جديدة — موظفين وإدارة</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <Input
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              placeholder="ابحث بالاسم أو القسم..."
            />
            <ScrollArea className="h-[300px]">
              {filteredContacts.length === 0 ? (
                <p className="text-center text-muted-foreground text-sm py-8">لا توجد نتائج</p>
              ) : (
                filteredContacts.map((u) => (
                  <div
                    key={u.id}
                    onClick={() => openChatWith(u)}
                    className="flex items-center gap-3 p-3 rounded-lg hover:bg-muted/50 cursor-pointer transition-colors"
                  >
                    <Avatar className="h-10 w-10">
                      <AvatarFallback className="bg-primary/10 text-primary font-semibold text-sm">
                        {getInitials(u.name)}
                      </AvatarFallback>
                    </Avatar>
                    <div>
                      <p className="font-medium text-sm">{u.name}</p>
                      {u.subtitle && <p className="text-xs text-muted-foreground">{u.subtitle}</p>}
                    </div>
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
