import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";
import {
  Send,
  Mic,
  MicOff,
  ThumbsUp,
  ThumbsDown,
  Sparkles,
  Loader2,
  RefreshCw,
  Bot,
  User,
} from "lucide-react";
import { toast } from "sonner";
import {
  answerQuestion,
  normalizeAr,
  type Answer,
  type AnswerIntent,
} from "@/lib/ai/questionEngine";
import { buildSystemSnapshot, invalidateSystemSnapshot } from "@/lib/ai/systemIndex";
import { generateLlmReply, probeProvider, PROVIDER_LABEL, type ProviderStatus } from "@/lib/ai/provider";
import { AI_ASK_EVENT, sampleTrainingQuestions, TRAINING_COUNT } from "@/lib/ai/trainingCorpus";
import { recordAsked, recordCorrection, recordPositive } from "@/lib/ai/learning";
import { AnswerChart, AnswerTable } from "@/components/ai/AnswerCharts";
import { createSpeechRecognizer, isSpeechRecognitionSupported } from "@/lib/speechRecognition";

type Msg = {
  id: string;
  role: "user" | "assistant";
  text: string;
  answer?: Answer;
  polishedBy?: string;
  rated?: "up" | "down";
};

const CORE_STARTERS = [
  "إيه ملخص الشركة؟",
  "هتبقى المبيعات كام الشهر الجاي؟",
  "توقع أرباح 3 شهور",
  "إيه أفضل المنتجات مبيعاً؟",
  "مين عليه مديونية؟",
  "إيه الأصناف الناقصة؟",
];

const CORRECTION_OPTIONS: Array<{ intent: AnswerIntent; label: string }> = [
  { intent: "sales_summary", label: "المبيعات" },
  { intent: "profit_summary", label: "الأرباح" },
  { intent: "forecast_sales", label: "توقع المبيعات" },
  { intent: "forecast_profit", label: "توقع الأرباح" },
  { intent: "top_products", label: "أفضل المنتجات" },
  { intent: "top_customers", label: "أكبر العملاء" },
  { intent: "receivables", label: "مديونيات العملاء" },
  { intent: "payables", label: "مستحقات الموردين" },
  { intent: "inventory", label: "المخزون" },
  { intent: "low_stock", label: "الأصناف الناقصة" },
  { intent: "dead_stock", label: "المخزون الراكد" },
  { intent: "purchases_summary", label: "المشتريات" },
  { intent: "returns", label: "المرتجعات" },
  { intent: "anomalies", label: "الشهور الشاذة" },
];

export function SystemChatPanel({ compact = false }: { compact?: boolean }) {
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [correctFor, setCorrectFor] = useState<string | null>(null);
  const recognizerRef = useRef<{ start: () => boolean; stop: () => void } | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const voiceSupported = useMemo(() => isSpeechRecognitionSupported(), []);
  const [status, setStatus] = useState<ProviderStatus | null>(null);
  const [llmBusy, setLlmBusy] = useState(false);
  const [starters] = useState(() => {
    const extras = sampleTrainingQuestions(6).filter((q) => !CORE_STARTERS.includes(q));
    return [...CORE_STARTERS, ...extras].slice(0, 12);
  });

  useEffect(() => {
    void probeProvider().then(setStatus);
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, busy]);

  const ask = useCallback(async (question: string) => {
    const q = question.trim();
    if (!q || busy) return;
    setInput("");
    setBusy(true);
    const userMsg: Msg = { id: `u-${Date.now()}`, role: "user", text: q };
    setMessages((m) => [...m, userMsg]);

    try {
      const snapshot = buildSystemSnapshot();
      const answer = answerQuestion(q, snapshot);
      recordAsked(q, normalizeAr(q), answer.intent);

      const assistantId = `a-${Date.now()}`;
      setMessages((m) => [...m, { id: assistantId, role: "assistant", text: answer.text, answer }]);

      // صياغة أفضل من المزوّد لو متاح — الأرقام ثابتة كما هي
      setLlmBusy(true);
      const polished = await generateLlmReply(q, answer);
      setLlmBusy(false);
      if (polished.text !== answer.text) {
        setMessages((m) =>
          m.map((msg) =>
            msg.id === assistantId ? { ...msg, text: polished.text, polishedBy: polished.provider } : msg
          )
        );
        if (polished.provider) {
          setStatus((s) => ({
            available: true,
            provider: polished.provider,
            providers: s?.providers,
            models: s?.models,
            checkedAt: Date.now(),
          }));
        }
      }
    } catch (e) {
      setMessages((m) => [
        ...m,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          text: `حصلت مشكلة وأنا بحلّل البيانات: ${e instanceof Error ? e.message : "خطأ غير معروف"}`,
        },
      ]);
    } finally {
      setLlmBusy(false);
      setBusy(false);
    }
  }, [busy]);

  useEffect(() => {
    const onAsk = (event: Event) => {
      const question = (event as CustomEvent<string>).detail;
      if (question) void ask(question);
    };
    window.addEventListener(AI_ASK_EVENT, onAsk);
    return () => window.removeEventListener(AI_ASK_EVENT, onAsk);
  }, [ask]);

  const toggleVoice = () => {
    if (listening) {
      recognizerRef.current?.stop();
      setListening(false);
      return;
    }
    const rec = createSpeechRecognizer({
      lang: "ar-EG",
      continuous: false,
      interim: true,
      onResult: (text, isFinal) => {
        setInput(text);
        if (isFinal) {
          setListening(false);
          void ask(text);
        }
      },
      onEnd: () => setListening(false),
      onError: (err) => {
        setListening(false);
        if (err !== "aborted") toast.error(`مشكلة في الميكروفون: ${err}`);
      },
    });
    if (!rec) {
      toast.error("المتصفح مش بيدعم الإدخال الصوتي — استخدم Chrome أو Edge");
      return;
    }
    recognizerRef.current = rec;
    if (rec.start()) setListening(true);
  };

  const rate = (msg: Msg, rating: "up" | "down") => {
    if (!msg.answer) return;
    const question = [...messages].reverse().find((m) => m.role === "user")?.text ?? "";
    if (rating === "up") {
      recordPositive(question, normalizeAr(question), msg.answer.intent);
      toast.success("تم التعلّم — هربط السؤال ده بنفس التحليل مرة تانية");
      setMessages((m) => m.map((x) => (x.id === msg.id ? { ...x, rated: "up" } : x)));
    } else {
      setCorrectFor(msg.id);
    }
  };

  const applyCorrection = (msg: Msg, corrected: AnswerIntent) => {
    const question = [...messages].reverse().find((m) => m.role === "user")?.text ?? "";
    recordCorrection({
      question,
      normalized: normalizeAr(question),
      intent: msg.answer?.intent ?? "unknown",
      correctedIntent: corrected,
    });
    setCorrectFor(null);
    setMessages((m) => m.map((x) => (x.id === msg.id ? { ...x, rated: "down" } : x)));
    toast.success("اتعلمت التصحيح — بجاوب تاني بالتحليل الصح");
    void ask(question);
  };

  return (
    <div className="flex h-full flex-col gap-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge variant="secondary" className="gap-1 text-[11px]">
          <Sparkles className="h-3 w-3" />
          كل الأرقام محسوبة من بيانات النظام
        </Badge>
        {status?.available && status.provider ? (
          <Badge variant="outline" className="text-[11px]">
            الرد من {PROVIDER_LABEL[status.provider]}
          </Badge>
        ) : (
          <Badge variant="outline" className="text-[11px]">
            محرك محلي — أضف مفتاح OpenAI أو Hugging Face
          </Badge>
        )}
        <Button
          size="sm"
          variant="ghost"
          className="ms-auto h-7 gap-1 px-2 text-[11px]"
          onClick={() => {
            invalidateSystemSnapshot();
            buildSystemSnapshot(true);
            toast.success("تم تحديث فهرس بيانات النظام");
          }}
        >
          <RefreshCw className="h-3 w-3" />
          تحديث البيانات
        </Button>
      </div>

      <ScrollArea className={cn("flex-1 rounded-lg border bg-muted/20 p-3", compact ? "h-64" : "h-[420px]")}>
        {!messages.length && (
          <div className="space-y-3 py-4 text-center">
            <Bot className="mx-auto h-8 w-8 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">
              اسألني بالعامية عن أي حاجة في السيستم — مبيعات، أرباح، مخزون، عملاء، توقعات.
            </p>
            <div className="flex flex-wrap justify-center gap-1.5">
              {starters.map((s) => (
                <Button
                  key={s}
                  size="sm"
                  variant="outline"
                  className="h-7 text-[11px]"
                  onClick={() => void ask(s)}
                >
                  {s}
                </Button>
              ))}
            </div>
          </div>
        )}

        <div className="space-y-3">
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={cn("flex gap-2", msg.role === "user" ? "justify-start" : "justify-start")}
            >
              <div
                className={cn(
                  "mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full",
                  msg.role === "user" ? "bg-primary/15 text-primary" : "bg-emerald-600/15 text-emerald-700"
                )}
              >
                {msg.role === "user" ? <User className="h-3.5 w-3.5" /> : <Bot className="h-3.5 w-3.5" />}
              </div>
              <div className="min-w-0 flex-1 space-y-2">
                <div
                  className={cn(
                    "rounded-lg px-3 py-2 text-sm leading-relaxed",
                    msg.role === "user" ? "bg-primary/10" : "bg-card border"
                  )}
                >
                  {msg.text}
                </div>

                {msg.answer?.bullets?.length ? (
                  <ul className="space-y-0.5 text-xs text-muted-foreground">
                    {msg.answer.bullets.map((b, i) => (
                      <li key={i}>• {b}</li>
                    ))}
                  </ul>
                ) : null}

                {msg.answer?.chart && <AnswerChart spec={msg.answer.chart} />}
                {msg.answer?.table && <AnswerTable spec={msg.answer.table} />}

                {msg.role === "assistant" && msg.answer && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant="outline" className="text-[10px]">
                      ثقة الفهم {msg.answer.confidence}%
                    </Badge>
                    <Badge variant="outline" className="text-[10px]">
                      {msg.answer.sources.join(" · ")}
                    </Badge>
                    {msg.polishedBy && (
                      <Badge variant="secondary" className="text-[10px]">
                        صياغة {PROVIDER_LABEL[msg.polishedBy as keyof typeof PROVIDER_LABEL] ?? msg.polishedBy}
                      </Badge>
                    )}
                    <Button
                      size="icon"
                      variant={msg.rated === "up" ? "default" : "ghost"}
                      className="h-6 w-6"
                      onClick={() => rate(msg, "up")}
                    >
                      <ThumbsUp className="h-3 w-3" />
                    </Button>
                    <Button
                      size="icon"
                      variant={msg.rated === "down" ? "destructive" : "ghost"}
                      className="h-6 w-6"
                      onClick={() => rate(msg, "down")}
                    >
                      <ThumbsDown className="h-3 w-3" />
                    </Button>
                  </div>
                )}

                {correctFor === msg.id && (
                  <div className="space-y-1.5 rounded-lg border border-dashed p-2">
                    <p className="text-[11px] text-muted-foreground">
                      كنت عايز تعرف إيه بالظبط؟ اختيارك بيعلّم المساعد للمرات الجاية.
                    </p>
                    <div className="flex flex-wrap gap-1">
                      {CORRECTION_OPTIONS.map((o) => (
                        <Button
                          key={o.intent}
                          size="sm"
                          variant="outline"
                          className="h-6 text-[10px]"
                          onClick={() => applyCorrection(msg, o.intent)}
                        >
                          {o.label}
                        </Button>
                      ))}
                    </div>
                  </div>
                )}

                {msg.answer?.followUps?.length ? (
                  <div className="flex flex-wrap gap-1">
                    {msg.answer.followUps.map((f) => (
                      <Button
                        key={f}
                        size="sm"
                        variant="ghost"
                        className="h-6 border text-[10px]"
                        onClick={() => void ask(f)}
                      >
                        {f}
                      </Button>
                    ))}
                  </div>
                ) : null}
              </div>
            </div>
          ))}

          {busy && !llmBusy && (
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              بحلّل بيانات النظام…
            </div>
          )}
          {llmBusy && (
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              {status?.provider
                ? `جاري صياغة الرد من ${PROVIDER_LABEL[status.provider]}…`
                : "جاري صياغة الرد من النموذج…"}
            </div>
          )}
          <div ref={bottomRef} />
        </div>
      </ScrollArea>

      <form
        className="flex items-center gap-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          void ask(input);
        }}
      >
        <Input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={listening ? "بسمعك…" : "اسأل عن أي حاجة في السيستم"}
          className="h-9"
        />
        {voiceSupported && (
          <Button
            type="button"
            size="icon"
            variant={listening ? "destructive" : "outline"}
            className="h-9 w-9 shrink-0"
            onClick={toggleVoice}
            title="إدخال صوتي بالعامية المصرية"
          >
            {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
          </Button>
        )}
        <Button type="submit" size="icon" className="h-9 w-9 shrink-0" disabled={busy || !input.trim()}>
          <Send className="h-4 w-4" />
        </Button>
      </form>
    </div>
  );
}
