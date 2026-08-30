import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Bot, Box, Loader2, Mic, MicOff, Send, User } from "lucide-react";
import { answerQuestion, CHAT_SUGGESTIONS, type ChatAnswer, type ChatContext } from "@/lib/container/chatEngine";
import { createSpeechRecognizer, isSpeechRecognitionSupported } from "@/lib/speechRecognition";
import type { OptimizationResult } from "@/lib/container/engineTypes";

type Message = {
  id: string;
  role: "user" | "assistant";
  text: string;
  bullets?: string[];
  answer?: ChatAnswer;
};

export function ContainerChat({
  context,
  onApplyResult,
  onFocusContainer,
  onShowPlan,
  className,
}: {
  context: ChatContext;
  onApplyResult?: (result: OptimizationResult) => void;
  onFocusContainer?: (index: number) => void;
  onShowPlan?: () => void;
  className?: string;
}) {
  const navigate = useNavigate();
  const [messages, setMessages] = useState<Message[]>([
    {
      id: "hello",
      role: "assistant",
      text: "أهلاً — أنا مساعد تحميل الحاويات. اسألني بالعامية عن الشحنة، تقليل الحاويات، أفضل حاوية، الفراغات، أو توزيع الوزن.",
      bullets: undefined,
    },
  ]);
  const [input, setInput] = useState("");
  const [thinking, setThinking] = useState(false);
  const [listening, setListening] = useState(false);
  const recognizerRef = useRef<ReturnType<typeof createSpeechRecognizer> | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = scrollRef.current?.querySelector("[data-radix-scroll-area-viewport]");
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, thinking]);

  useEffect(() => () => recognizerRef.current?.stop(), []);

  const send = (raw: string) => {
    const question = raw.trim();
    if (!question) return;
    setInput("");
    setMessages((m) => [...m, { id: `u-${Date.now()}`, role: "user", text: question }]);
    setThinking(true);

    // المحرك متزامن وقد يكون ثقيلاً — نؤجّله إطاراً حتى تُرسم رسالة المستخدم
    window.setTimeout(() => {
      let answer: ChatAnswer;
      try {
        answer = answerQuestion(question, context);
      } catch (err) {
        answer = {
          intent: "unknown",
          text: `حصلت مشكلة في الحساب: ${err instanceof Error ? err.message : "خطأ غير معروف"}`,
          toolsUsed: [],
        };
      }
      setMessages((m) => [
        ...m,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          text: answer.text,
          bullets: answer.bullets,
          answer,
        },
      ]);
      setThinking(false);

      for (const action of answer.actions ?? []) {
        if (action.kind === "apply_result" && onApplyResult) onApplyResult(action.result);
        if (action.kind === "focus_container" && onFocusContainer) onFocusContainer(action.index);
      }
    }, 40);
  };

  const toggleMic = () => {
    if (listening) {
      recognizerRef.current?.stop();
      setListening(false);
      return;
    }
    if (!isSpeechRecognitionSupported()) return;
    const rec = createSpeechRecognizer({
      lang: "ar-EG",
      interim: false,
      onResult: (text, isFinal) => {
        if (isFinal && text.trim()) {
          setListening(false);
          send(text);
        } else {
          setInput(text);
        }
      },
      onEnd: () => setListening(false),
      onError: () => setListening(false),
    });
    recognizerRef.current = rec;
    if (rec?.start()) setListening(true);
  };

  return (
    <Card className={className}>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-sm">
          <Bot className="h-4 w-4 text-primary" />
          مساعد تحميل الحاويات
          <Badge variant="secondary" className="text-[10px]">
            مبني على نتائج المحرك
          </Badge>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        <ScrollArea className="h-[300px] pe-2" ref={scrollRef}>
          <div className="space-y-2">
            {messages.map((m) => (
              <div key={m.id} className={`flex gap-2 ${m.role === "user" ? "flex-row-reverse" : ""}`}>
                <span
                  className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${
                    m.role === "user" ? "bg-primary/10" : "bg-muted"
                  }`}
                >
                  {m.role === "user" ? <User className="h-3.5 w-3.5" /> : <Bot className="h-3.5 w-3.5" />}
                </span>
                <div
                  className={`max-w-[85%] rounded-lg border p-2 text-xs ${
                    m.role === "user" ? "bg-primary/5" : "bg-card"
                  }`}
                >
                  <p className="whitespace-pre-wrap leading-relaxed">{m.text}</p>
                  {m.bullets && m.bullets.length > 0 && (
                    <ul className="mt-1.5 space-y-0.5 border-t pt-1.5">
                      {m.bullets.map((b, i) => (
                        <li key={i} className="flex gap-1 text-[11px] text-muted-foreground">
                          <span className="text-primary">•</span>
                          <span>{b}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                  {m.answer?.actions?.some((a) => a.kind === "show_plan_3d") && onShowPlan && (
                    <Button size="sm" variant="outline" className="mt-1.5 h-6 gap-1 text-[11px]" onClick={onShowPlan}>
                      <Box className="h-3 w-3" />
                      عرض الخطة ثلاثية الأبعاد
                    </Button>
                  )}
                  {m.answer?.actions
                    ?.filter((a) => a.kind === "open_route")
                    .map((a, i) =>
                      a.kind === "open_route" ? (
                        <Button
                          key={i}
                          size="sm"
                          variant="outline"
                          className="mt-1.5 h-6 text-[11px]"
                          onClick={() => navigate(a.route)}
                        >
                          {a.label}
                        </Button>
                      ) : null
                    )}
                  {m.answer && m.answer.toolsUsed.length > 0 && (
                    <p className="mt-1 text-[10px] text-muted-foreground" dir="ltr">
                      {m.answer.toolsUsed.join(" · ")}
                    </p>
                  )}
                </div>
              </div>
            ))}
            {thinking && (
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                بشغّل المحرك وأحسب…
              </div>
            )}
          </div>
        </ScrollArea>

        <div className="flex flex-wrap gap-1">
          {CHAT_SUGGESTIONS.slice(0, 5).map((s) => (
            <Button
              key={s}
              size="sm"
              variant="outline"
              className="h-6 px-2 text-[11px]"
              onClick={() => send(s)}
              disabled={thinking}
            >
              {s}
            </Button>
          ))}
        </div>

        <div className="flex gap-1.5">
          <Input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send(input);
              }
            }}
            placeholder="اسأل مثلاً: أقدر أحط الشحنة في حاويتين؟"
            className="h-9 text-xs"
            disabled={thinking}
          />
          {isSpeechRecognitionSupported() && (
            <Button
              size="icon"
              variant={listening ? "default" : "outline"}
              className="h-9 w-9 shrink-0"
              onClick={toggleMic}
              title="إدخال صوتي"
            >
              {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            </Button>
          )}
          <Button size="icon" className="h-9 w-9 shrink-0" onClick={() => send(input)} disabled={thinking}>
            <Send className="h-4 w-4" />
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
