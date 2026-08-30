import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { isSpeechRecognitionSupported, matchVoiceNavigation } from "@/lib/voiceNavigation";
import {
  createSpeechRecognition,
  parseSpeechResults,
  type SpeechRecognitionInstance,
} from "@/lib/speechRecognition";

type Options = {
  onMatched?: (title: string) => void;
  onFinalTranscript?: (text: string) => void;
  showListenToast?: boolean;
};

export function useVoiceNavigation(options: Options = {}) {
  const { onMatched, onFinalTranscript, showListenToast = true } = options;
  const navigate = useNavigate();
  const supported = useMemo(() => isSpeechRecognitionSupported(), []);
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  const navigateByVoice = useCallback(
    (text: string) => {
      const match = matchVoiceNavigation(text);
      if (match) {
        onMatched?.(match.title);
        toast.success(`انتقال إلى: ${match.title}`);
        navigate(match.path);
        return true;
      }
      toast.error("لم أتعرف على الأمر. جرّب: «شجرة الحسابات» أو «الموظفين»");
      return false;
    },
    [navigate, onMatched]
  );

  const stopListening = useCallback(() => {
    recognitionRef.current?.stop();
    setListening(false);
    setInterim("");
  }, []);

  const startListening = useCallback(() => {
    const rec = createSpeechRecognition();
    if (!rec) {
      toast.error("المتصفح لا يدعم التعرف على الصوت. استخدم Chrome أو Edge.");
      return;
    }

    rec.lang = "ar-EG";
    rec.continuous = false;
    rec.interimResults = true;

    rec.onresult = (event) => {
      const { finalText, interimText } = parseSpeechResults(event);
      if (interimText) setInterim(interimText);
      if (finalText.trim()) {
        setInterim("");
        onFinalTranscript?.(finalText.trim());
        navigateByVoice(finalText);
      }
    };

    rec.onerror = (ev) => {
      setListening(false);
      setInterim("");
      if (ev.error !== "aborted") {
        toast.error(
          ev.error === "not-allowed"
            ? "اسمح باستخدام الميكروفون من إعدادات المتصفح"
            : "تعذّر التعرف على الصوت"
        );
      }
    };

    rec.onend = () => {
      setListening(false);
      setInterim("");
    };

    recognitionRef.current = rec;
    setListening(true);
    if (showListenToast) toast.message("استمع… قل اسم الصفحة");
    rec.start();
  }, [navigateByVoice, onFinalTranscript, showListenToast]);

  const toggleListening = useCallback(() => {
    if (listening) stopListening();
    else startListening();
  }, [listening, startListening, stopListening]);

  useEffect(() => () => recognitionRef.current?.abort(), []);

  return {
    supported,
    listening,
    interim,
    startListening,
    stopListening,
    toggleListening,
    navigateByVoice,
  };
}
