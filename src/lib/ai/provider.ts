/**
 * طبقة المزوّد الهجينة: المحرك المحلي هو مصدر الأرقام دايماً،
 * والـLLM (OpenAI أو Hugging Face أو Gemini) يولّد صياغة الرد من الحقائق فقط.
 */
import { getErpAccessToken } from "@/integrations/supabase/client";
import { hydrateErpAccessToken } from "@/lib/erpAccessClient";
import type { Answer } from "@/lib/ai/questionEngine";

const STATUS_KEY = "erp_ai_provider_status_v1";

export type ProviderId = "openai" | "huggingface" | "gemini";

export type ProviderStatus = {
  available: boolean;
  provider?: ProviderId;
  providers?: { openai: boolean; huggingface: boolean; gemini: boolean };
  models?: { openai?: string; huggingface?: string; gemini?: string };
  checkedAt: number;
  reason?: string;
};

function readStatus(): ProviderStatus | null {
  try {
    const raw = sessionStorage.getItem(STATUS_KEY);
    return raw ? (JSON.parse(raw) as ProviderStatus) : null;
  } catch {
    return null;
  }
}

function writeStatus(s: ProviderStatus) {
  try {
    sessionStorage.setItem(STATUS_KEY, JSON.stringify(s));
  } catch {
    /* تجاهل */
  }
}

export function providerStatus(): ProviderStatus | null {
  return readStatus();
}

export const PROVIDER_LABEL: Record<ProviderId, string> = {
  openai: "OpenAI",
  huggingface: "Hugging Face",
  gemini: "Gemini",
};

function aiChatUrl() {
  const base = String(import.meta.env.VITE_SUPABASE_URL || "").replace(/\/$/, "");
  return `${base}/functions/v1/ai-chat`;
}

function erpAccessBearer() {
  return getErpAccessToken() || hydrateErpAccessToken({ resumeCloud: false })?.accessToken || "";
}

export function aiChatHeaders(json = false): Record<string, string> {
  const headers: Record<string, string> = {};
  if (json) headers["Content-Type"] = "application/json";
  const publishable = String(import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || "").trim();
  if (publishable) headers.apikey = publishable;
  const access = erpAccessBearer();
  if (access) headers.Authorization = `Bearer ${access}`;
  return headers;
}

/** يسأل السيرفر أي مزوّد مفعّل بدون كشف المفاتيح */
export async function probeProvider(force = false): Promise<ProviderStatus> {
  const cached = readStatus();
  if (!force && cached && Date.now() - cached.checkedAt < 45_000) return cached;

  try {
    const res = await fetch(aiChatUrl(), { method: "GET", headers: aiChatHeaders() });
    if (!res.ok) {
      const status: ProviderStatus = { available: false, checkedAt: Date.now(), reason: `http_${res.status}` };
      writeStatus(status);
      return status;
    }
    const data = (await res.json()) as {
      ok?: boolean;
      active?: ProviderId | null;
      providers?: ProviderStatus["providers"];
      models?: ProviderStatus["models"];
    };
    const status: ProviderStatus = {
      available: Boolean(data.active),
      provider: data.active ?? undefined,
      providers: data.providers,
      models: data.models,
      checkedAt: Date.now(),
      reason: data.active ? undefined : "no_provider_key",
    };
    writeStatus(status);
    return status;
  } catch {
    const status: ProviderStatus = { available: false, checkedAt: Date.now(), reason: "network" };
    writeStatus(status);
    return status;
  }
}

function answerFacts(answer: Answer): string[] {
  const facts = [...(answer.bullets ?? [])];
  if (answer.table) {
    facts.push(`جدول ${answer.table.title}: ${answer.table.columns.join(" | ")}`);
    for (const row of answer.table.rows.slice(0, 12)) facts.push(row.join(" | "));
  }
  if (answer.chart) facts.push(`رسم: ${answer.chart.title}`);
  facts.push(`مصادر البيانات: ${answer.sources.join("، ")}`);
  facts.push(`ثقة فهم السؤال: ${answer.confidence}%`);
  return facts;
}

/**
 * يولّد رد LLM من حقائق المحرك المحلي. لو المفتاح مش موجود أو السيرفر وقع،
 * تترجع صياغة المحرك كما هي — الشات يفضل شغال.
 */
export async function generateLlmReply(
  question: string,
  answer: Answer
): Promise<{ text: string; provider?: ProviderId }> {
  const cached = readStatus();
  if (cached && !cached.available && Date.now() - cached.checkedAt < 45_000) {
    return { text: answer.text };
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20_000);
    const res = await fetch(aiChatUrl(), {
      method: "POST",
      headers: aiChatHeaders(true),
      body: JSON.stringify({
        question,
        answer: answer.text,
        facts: answerFacts(answer),
        dialect: "eg",
        mode: "generate",
      }),
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!res.ok) {
      writeStatus({ available: false, checkedAt: Date.now(), reason: `http_${res.status}` });
      return { text: answer.text };
    }
    const data = (await res.json()) as {
      ok?: boolean;
      text?: string;
      provider?: ProviderId;
      error?: string;
    };
    if (!data.ok || !data.text) {
      writeStatus({
        available: false,
        provider: data.provider,
        checkedAt: Date.now(),
        reason: data.error,
      });
      return { text: answer.text };
    }
    writeStatus({ available: true, provider: data.provider, checkedAt: Date.now() });
    return { text: data.text, provider: data.provider };
  } catch {
    writeStatus({ available: false, checkedAt: Date.now(), reason: "network" });
    return { text: answer.text };
  }
}

/** توافق مع الاستدعاءات القديمة */
export async function polishAnswer(question: string, answer: Answer) {
  return generateLlmReply(question, answer);
}
