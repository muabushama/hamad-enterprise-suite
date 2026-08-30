export type SpeechRecognitionInstance = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};

export type SpeechRecognitionEventLike = {
  results: {
    length: number;
    item: (i: number) => { isFinal: boolean; 0: { transcript: string } };
  };
};

type SpeechRecognitionCtor = new () => SpeechRecognitionInstance;

export function createSpeechRecognition(): SpeechRecognitionInstance | null {
  const w = window as Window & {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
  return Ctor ? new Ctor() : null;
}

export function isSpeechRecognitionSupported(): boolean {
  if (typeof window === "undefined") return false;
  const w = window as Window & {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
}

export type SpeechRecognizerOptions = {
  lang?: string;
  continuous?: boolean;
  interim?: boolean;
  onResult: (text: string, isFinal: boolean) => void;
  onEnd?: () => void;
  onError?: (error: string) => void;
};

/** غلاف مبسّط للتعرف على الكلام — يعيد null إن لم يدعمه المتصفح */
export function createSpeechRecognizer(opts: SpeechRecognizerOptions): {
  start: () => boolean;
  stop: () => void;
} | null {
  const recognition = createSpeechRecognition();
  if (!recognition) return null;
  recognition.lang = opts.lang ?? "ar-EG";
  recognition.continuous = opts.continuous ?? false;
  recognition.interimResults = opts.interim ?? true;
  recognition.onresult = (event) => {
    const { finalText, interimText } = parseSpeechResults(event);
    if (finalText) opts.onResult(finalText, true);
    else if (interimText) opts.onResult(interimText, false);
  };
  recognition.onerror = (event) => opts.onError?.(event.error);
  recognition.onend = () => opts.onEnd?.();

  return {
    start: () => {
      try {
        recognition.start();
        return true;
      } catch {
        return false;
      }
    },
    stop: () => {
      try {
        recognition.stop();
      } catch {
        /* تم الإيقاف بالفعل */
      }
    },
  };
}

export function parseSpeechResults(event: SpeechRecognitionEventLike): {
  finalText: string;
  interimText: string;
} {
  let finalText = "";
  let interimText = "";
  for (let i = 0; i < event.results.length; i++) {
    const part = event.results.item(i);
    const text = part[0]?.transcript ?? "";
    if (part.isFinal) finalText += text;
    else interimText += text;
  }
  return { finalText, interimText };
}
