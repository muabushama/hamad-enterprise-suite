import { useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Send, User } from "lucide-react";

const initialMessages = [
  { id: 1, from: "أحمد محمد", to: "المدير", text: "تم تسليم الشحنة SHP-003 بنجاح", time: "10:30", type: "received" },
  { id: 2, from: "المدير", to: "أحمد محمد", text: "ممتاز، يرجى إعداد تقرير الاستلام", time: "10:35", type: "sent" },
  { id: 3, from: "خالد أحمد", to: "المدير", text: "تم الانتهاء من الإفراج الجمركي للشحنة SHP-002", time: "11:00", type: "received" },
  { id: 4, from: "المدير", to: "خالد أحمد", text: "شكراً، يرجى تحديث البيانات في النظام", time: "11:05", type: "sent" },
];

const contacts = [
  { name: "أحمد محمد", dept: "المبيعات", online: true },
  { name: "محمود حسن", dept: "المخازن", online: true },
  { name: "خالد أحمد", dept: "المشتريات", online: false },
  { name: "سارة محمد", dept: "المحاسبة", online: true },
];

export default function MessagesPage() {
  const [messages, setMessages] = useState(initialMessages);
  const [newMsg, setNewMsg] = useState("");

  const handleSend = () => {
    if (!newMsg.trim()) return;
    setMessages([...messages, { id: messages.length + 1, from: "المدير", to: "أحمد محمد", text: newMsg, time: new Date().toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" }), type: "sent" }]);
    setNewMsg("");
  };

  return (
    <div className="space-y-6">
      <PageHeader title="الرسائل" subtitle="شات واتصال داخلي بين الموظفين" />
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 h-[600px]">
        <Card className="md:col-span-1 overflow-hidden">
          <div className="p-3 border-b border-border font-semibold text-sm">جهات الاتصال</div>
          <CardContent className="p-0">
            {contacts.map((c) => (
              <div key={c.name} className="flex items-center gap-3 p-3 hover:bg-muted/50 cursor-pointer transition-colors border-b border-border/50">
                <div className="relative">
                  <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center"><User className="h-5 w-5 text-primary" /></div>
                  <span className={`absolute bottom-0 left-0 w-3 h-3 rounded-full border-2 border-card ${c.online ? "bg-success" : "bg-muted-foreground"}`} />
                </div>
                <div>
                  <p className="text-sm font-medium">{c.name}</p>
                  <p className="text-xs text-muted-foreground">{c.dept}</p>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card className="md:col-span-2 flex flex-col overflow-hidden">
          <div className="p-3 border-b border-border font-semibold text-sm flex items-center gap-2">
            <User className="h-5 w-5 text-primary" />
            أحمد محمد - المبيعات
          </div>
          <CardContent className="flex-1 overflow-auto p-4 space-y-3">
            {messages.map((msg) => (
              <div key={msg.id} className={`flex ${msg.type === "sent" ? "justify-start" : "justify-end"}`}>
                <div className={`max-w-[70%] rounded-xl px-4 py-2 ${msg.type === "sent" ? "bg-primary text-primary-foreground" : "bg-muted"}`}>
                  <p className="text-sm">{msg.text}</p>
                  <p className={`text-xs mt-1 ${msg.type === "sent" ? "text-primary-foreground/60" : "text-muted-foreground"}`}>{msg.time}</p>
                </div>
              </div>
            ))}
          </CardContent>
          <div className="p-3 border-t border-border flex gap-2">
            <Input value={newMsg} onChange={e => setNewMsg(e.target.value)} placeholder="اكتب رسالة..." onKeyDown={e => e.key === "Enter" && handleSend()} className="flex-1" />
            <Button onClick={handleSend} size="icon"><Send className="h-4 w-4" /></Button>
          </div>
        </Card>
      </div>
    </div>
  );
}
