import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Sparkles, RefreshCw, Settings } from "lucide-react";
import { probeProvider, PROVIDER_LABEL, type ProviderStatus } from "@/lib/ai/provider";

const PROVIDER_HELP: Array<{ id: "openai" | "huggingface" | "gemini"; key: string; extra?: string }> = [
  { id: "openai", key: "OPENAI_API_KEY", extra: "اختياري: OPENAI_MODEL (الافتراضي gpt-4o-mini)" },
  { id: "huggingface", key: "HF_TOKEN أو HUGGINGFACE_API_KEY", extra: "اختياري: HF_MODEL (الافتراضي Qwen/Qwen2.5-7B-Instruct)" },
  { id: "gemini", key: "GEMINI_API_KEY", extra: "اختياري: GEMINI_MODEL" },
];

export function LlmConnectionCard({ showSetup = false }: { showSetup?: boolean }) {
  const [status, setStatus] = useState<ProviderStatus | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = async (force = true) => {
    setBusy(true);
    try {
      setStatus(await probeProvider(force));
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    void refresh(false);
  }, []);

  const activeLabel = status?.provider ? PROVIDER_LABEL[status.provider] : null;

  return (
    <Card className={showSetup ? "border-primary/30" : undefined}>
      <CardHeader className="pb-2">
        <CardTitle className={`flex items-center gap-1.5 ${showSetup ? "text-lg" : "text-sm"}`}>
          <Sparkles className={showSetup ? "h-5 w-5 text-primary" : "h-4 w-4"} />
          {showSetup ? "شات AI — ربط OpenAI أو Hugging Face" : "اتصال النموذج (LLM)"}
        </CardTitle>
        <CardDescription className={showSetup ? "text-sm" : "text-[11px]"}>
          الأرقام تتحسب محلياً من بيانات النظام. الموديل يصيغ الرد فقط ولا يغيّر رقم.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-[11px]">
        <div className="flex flex-wrap items-center gap-1.5">
          {status == null || busy ? (
            <Badge variant="outline">جاري فحص الاتصال…</Badge>
          ) : status.available && activeLabel ? (
            <Badge className="bg-emerald-600 hover:bg-emerald-600">متصل · {activeLabel}</Badge>
          ) : (
            <Badge variant="secondary">محرك محلي فقط — لا يوجد مفتاح</Badge>
          )}
          {status?.models && status.provider && (
            <span className="font-mono text-muted-foreground" dir="ltr">
              {status.models[status.provider]}
            </span>
          )}
        </div>

        <div className="grid gap-1">
          {PROVIDER_HELP.map((p) => {
            const on = Boolean(status?.providers?.[p.id]);
            return (
              <div key={p.id} className="flex items-center justify-between gap-2 rounded-md border px-2 py-1">
                <span>{PROVIDER_LABEL[p.id]}</span>
                <Badge variant={on ? "default" : "outline"} className="text-[10px]">
                  {on ? "مفعّل" : "غير مفعّل"}
                </Badge>
              </div>
            );
          })}
        </div>

        {showSetup && (
          <div className="space-y-1.5 rounded-md bg-muted/50 p-2 text-muted-foreground">
            <p>
              المفاتيح تُضاف في Vercel ← Project Settings ← Environment Variables ثم إعادة نشر. لا تُكتب في
              المتصفح ولا في الإعدادات المحلية.
            </p>
            <ul className="list-disc space-y-0.5 ps-4">
              {PROVIDER_HELP.map((p) => (
                <li key={p.id}>
                  <span className="font-mono" dir="ltr">
                    {p.key}
                  </span>
                  {p.extra ? ` — ${p.extra}` : ""}
                </li>
              ))}
              <li>
                اختياري:{" "}
                <span className="font-mono" dir="ltr">
                  AI_PROVIDER=auto|openai|huggingface|gemini
                </span>
              </li>
            </ul>
          </div>
        )}

        <div className="flex flex-wrap gap-1">
          <Button size="sm" variant="outline" className="h-7 gap-1 text-[11px]" onClick={() => void refresh(true)} disabled={busy}>
            <RefreshCw className="h-3 w-3" />
            إعادة الفحص
          </Button>
          {!showSetup && (
            <Button asChild size="sm" variant="ghost" className="h-7 gap-1 text-[11px]">
              <Link to="/admin/settings">
                <Settings className="h-3 w-3" />
                طريقة الربط
              </Link>
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
