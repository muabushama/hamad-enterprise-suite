/**
 * طبقة التعلم المستمر لشات AI — تتعلّم من تفاعل المستخدم داخل النظام:
 * 1) توجيه الأسئلة: لو المستخدم صحّح نية سؤال، نحفظ بصمته ونستخدمها بعدها.
 * 2) التقييم: إعجاب/عدم إعجاب لكل إجابة يرفع أو يخفض ترتيب الاقتراحات.
 * 3) المفردات: كلمات المستخدم المتكررة تُضاف كمرادفات للنية الصحيحة.
 * مافيش تدريب موديل — التعلّم على بيانات النظام والتفاعل، ومحفوظ محلياً ويتزامن مع السحابة.
 */
import { markSystemDataActive } from "@/lib/systemDataBackup";
import { readBusinessRaw, writeBusinessRaw } from "@/lib/erpStore";

const KEY = "erp_ai_learning_v1";

export type AiFeedback = {
  id: string;
  at: string;
  question: string;
  normalized: string;
  intent: string;
  rating: "up" | "down";
  correctedIntent?: string;
  note?: string;
};

export type AiLearningState = {
  /** بصمة سؤال → نية مصححة */
  routes: Record<string, string>;
  /** كلمة → نية (مرادفات متعلّمة) */
  vocabulary: Record<string, string>;
  feedback: AiFeedback[];
  /** عدد مرات كل نية — يستخدم في ترتيب الاقتراحات */
  intentUsage: Record<string, number>;
  askedQuestions: Array<{ q: string; at: string; intent: string }>;
};

const EMPTY: AiLearningState = {
  routes: {},
  vocabulary: {},
  feedback: [],
  intentUsage: {},
  askedQuestions: [],
};

export const AI_LEARNING_EVENT = "erp-ai-learning-updated";

export function loadLearning(): AiLearningState {
  try {
    const raw = readBusinessRaw(KEY);
    if (!raw) return { ...EMPTY };
    const parsed = JSON.parse(raw) as Partial<AiLearningState>;
    return { ...EMPTY, ...parsed };
  } catch {
    return { ...EMPTY };
  }
}

function save(state: AiLearningState) {
  markSystemDataActive();
  localStorage.setItem(
    KEY,
    JSON.stringify({
      ...state,
      feedback: state.feedback.slice(0, 400),
      askedQuestions: state.askedQuestions.slice(0, 500),
    })
  );
  window.dispatchEvent(new Event(AI_LEARNING_EVENT));
}

/** بصمة السؤال: أهم الكلمات بعد التطبيع مرتبة أبجدياً */
export function questionFingerprint(normalized: string): string {
  const stop = new Set([
    "في","من","علي","الي","عن","هو","هي","ايه","اي","كام","ازاي","ليه","انا","احنا",
    "هل","ال","و","يا","ده","دي","دا","كل","بقي","بس","مع","لو","علشان","عشان",
  ]);
  return normalized
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length > 1 && !stop.has(w))
    .sort()
    .slice(0, 6)
    .join("|");
}

/** نية متعلّمة لسؤال (بصمة كاملة أو مفردة قوية) */
export function learnedRoute(normalized: string): string | null {
  const state = loadLearning();
  const fp = questionFingerprint(normalized);
  if (fp && state.routes[fp]) return state.routes[fp];
  for (const [word, intent] of Object.entries(state.vocabulary)) {
    if (word.length > 2 && normalized.includes(word)) return intent;
  }
  return null;
}

export function recordAsked(question: string, normalized: string, intent: string) {
  const state = loadLearning();
  state.intentUsage[intent] = (state.intentUsage[intent] ?? 0) + 1;
  state.askedQuestions.unshift({ q: question, at: new Date().toISOString(), intent });
  save(state);
}

/** إعجاب: يثبّت البصمة على نفس النية ويقوّي مفرداتها */
export function recordPositive(question: string, normalized: string, intent: string) {
  const state = loadLearning();
  const fp = questionFingerprint(normalized);
  if (fp) state.routes[fp] = intent;
  state.intentUsage[intent] = (state.intentUsage[intent] ?? 0) + 2;
  state.feedback.unshift({
    id: `FB-${Date.now().toString(36)}`,
    at: new Date().toISOString(),
    question,
    normalized,
    intent,
    rating: "up",
  });
  save(state);
}

/** عدم إعجاب مع تصحيح النية: يتعلّم التوجيه الصحيح ومفرداته */
export function recordCorrection(params: {
  question: string;
  normalized: string;
  intent: string;
  correctedIntent?: string;
  note?: string;
}) {
  const state = loadLearning();
  const fp = questionFingerprint(params.normalized);
  if (params.correctedIntent) {
    if (fp) state.routes[fp] = params.correctedIntent;
    // أطول كلمة في السؤال تُسجَّل كمرادف للنية الصحيحة
    const words = params.normalized.split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 3);
    const longest = words.sort((a, b) => b.length - a.length)[0];
    if (longest) state.vocabulary[longest] = params.correctedIntent;
    state.intentUsage[params.correctedIntent] = (state.intentUsage[params.correctedIntent] ?? 0) + 2;
  } else if (fp) {
    delete state.routes[fp];
  }
  state.feedback.unshift({
    id: `FB-${Date.now().toString(36)}`,
    at: new Date().toISOString(),
    question: params.question,
    normalized: params.normalized,
    intent: params.intent,
    rating: "down",
    correctedIntent: params.correctedIntent,
    note: params.note,
  });
  save(state);
}

export type LearningStats = {
  totalAsked: number;
  upCount: number;
  downCount: number;
  accuracyPct: number;
  learnedRoutes: number;
  learnedWords: number;
  topIntents: Array<{ intent: string; count: number }>;
  recentQuestions: Array<{ q: string; at: string; intent: string }>;
};

export function learningStats(): LearningStats {
  const s = loadLearning();
  const up = s.feedback.filter((f) => f.rating === "up").length;
  const down = s.feedback.filter((f) => f.rating === "down").length;
  const rated = up + down;
  return {
    totalAsked: s.askedQuestions.length,
    upCount: up,
    downCount: down,
    accuracyPct: rated ? (up / rated) * 100 : 0,
    learnedRoutes: Object.keys(s.routes).length,
    learnedWords: Object.keys(s.vocabulary).length,
    topIntents: Object.entries(s.intentUsage)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([intent, count]) => ({ intent, count })),
    recentQuestions: s.askedQuestions.slice(0, 12),
  };
}

export function resetLearning() {
  localStorage.removeItem(KEY);
  window.dispatchEvent(new Event(AI_LEARNING_EVENT));
}
