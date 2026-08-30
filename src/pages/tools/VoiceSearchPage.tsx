import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { PageHeader } from "@/components/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Mic, MicOff, Navigation, Volume2 } from "lucide-react";
import { VOICE_NAV_TARGETS, normalizeArabicVoiceInput } from "@/lib/voiceNavigation";
import { useVoiceNavigation } from "@/hooks/useVoiceNavigation";

export default function VoiceSearchPage() {
  const navigate = useNavigate();
  const [transcript, setTranscript] = useState("");
  const [lastMatch, setLastMatch] = useState<string | null>(null);

  const {
    supported,
    listening,
    interim,
    startListening,
    stopListening,
    navigateByVoice,
  } = useVoiceNavigation({
    onMatched: (title) => setLastMatch(title),
    onFinalTranscript: setTranscript,
    showListenToast: true,
  });

  const handleResult = (text: string) => {
    setTranscript(text);
    navigateByVoice(text);
  };

  return (
    <div className="space-y-6 max-w-3xl mx-auto">
      <PageHeader
        title="البحث الصوتي"
        subtitle="قل اسم الصفحة للانتقال إليها — مثل: شجرة الحسابات، الموظفين، الرسائل"
      />

      <Card className="border-primary/20">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <Volume2 className="h-5 w-5 text-primary" />
            الأمر الصوتي
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {!supported && (
            <p className="text-sm text-destructive">
              المتصفح الحالي لا يدعم Web Speech API. افتح النظام من Chrome أو Microsoft Edge على سطح المكتب.
            </p>
          )}

          <div className="flex flex-wrap gap-3">
            <Button
              size="lg"
              className="gap-2"
              onClick={listening ? stopListening : startListening}
              disabled={!supported}
              variant={listening ? "destructive" : "default"}
            >
              {listening ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
              {listening ? "إيقاف الاستماع" : "اضغط وتحدث"}
            </Button>
            {transcript && (
              <Button variant="outline" className="gap-2" onClick={() => handleResult(transcript)}>
                <Navigation className="h-4 w-4" />
                انتقل من النص الأخير
              </Button>
            )}
          </div>

          <div className="rounded-lg bg-muted/50 p-4 min-h-[80px]">
            <p className="text-xs text-muted-foreground mb-1">ما تم سماعه:</p>
            <p className="text-base font-medium">
              {interim || transcript || (listening ? "…" : "لم يُسجَّل شيء بعد")}
            </p>
            {lastMatch && (
              <p className="text-xs text-success mt-2">آخر انتقال: {lastMatch}</p>
            )}
          </div>

          {transcript && (
            <p className="text-xs text-muted-foreground">
              بعد التطبيع: {normalizeArabicVoiceInput(transcript)}
            </p>
          )}

          <p className="text-xs text-muted-foreground">
            يمكنك أيضاً استخدام أيقونة الميكروفون في الشريط العلوي من أي صفحة.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">أمثلة أوامر مدعومة</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap gap-2">
            {VOICE_NAV_TARGETS.slice(0, 18).map((t) => (
              <Badge
                key={t.path}
                variant="secondary"
                className="cursor-pointer hover:bg-primary/10"
                onClick={() => navigate(t.path)}
              >
                {t.title}
              </Badge>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
