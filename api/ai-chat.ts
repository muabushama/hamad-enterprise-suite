import type { VercelRequest, VercelResponse } from "@vercel/node";
import { rateLimit, requireApiToken } from "./_auth";

/**
 * DEPRECATED: الشات بقى على دالة Supabase `ai-chat` عشان الاستضافة على GoDaddy بدون Vercel.
 * الملف ده متساب للتوافق لو حد لسه بينشر على Vercel. المفاتيح ما تتكتبش في المتصفح.
 *
 * OPENAI_API_KEY / OPENAI_MODEL
 * HF_TOKEN أو HUGGINGFACE_API_KEY / HF_MODEL
 * GEMINI_API_KEY / GEMINI_MODEL
 * AI_PROVIDER = auto | openai | huggingface | gemini
 */

type Body = {
  question?: string;
  answer?: string;
  facts?: string[];
  dialect?: "eg" | "msa";
  mode?: "generate" | "polish";
};

type ProviderId = "openai" | "huggingface" | "gemini";

const SYSTEM_GENERATE = `أنت مساعد نظام ERP عربي اسمه «شات AI السيستم».
تولّد رداً واضحاً على سؤال المستخدم بالعامية المصرية الفصيحة المختلطة، اعتماداً على حقائق محسوبة من بيانات النظام فقط.

قواعد صارمة:
- ممنوع اختراع أو تعديل أي رقم أو اسم أو تاريخ غير موجود في الحقائق.
- لو المعلومة مش موجودة في الحقائق، قول إنها غير متوفرة في بيانات النظام واقترح سؤالاً أقرب.
- اذكر طريقة التوقع أو مصدر الرقم لو موجودة في الحقائق.
- الرد من 4 إلى 10 أسطر، مرتب ومباشر، بدون اعتذار أو مقدمات طويلة.`;

const SYSTEM_POLISH = `أنت مساعد نظام ERP عربي. أعد صياغة الإجابة المحسوبة بأسلوب واضح.
ممنوع تغيير أي رقم. لو معلومة غير موجودة قل إنها غير متوفرة. الرد بالعامية المصرية المختصرة.`;

function configuredProviders() {
  const openai = Boolean(process.env.OPENAI_API_KEY);
  const huggingface = Boolean(process.env.HF_TOKEN || process.env.HUGGINGFACE_API_KEY);
  const gemini = Boolean(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY);
  return { openai, huggingface, gemini };
}

function pickProvider(): ProviderId | null {
  const prefer = String(process.env.AI_PROVIDER || "auto").toLowerCase();
  const cfg = configuredProviders();
  if (prefer === "openai" && cfg.openai) return "openai";
  if ((prefer === "huggingface" || prefer === "hf") && cfg.huggingface) return "huggingface";
  if (prefer === "gemini" && cfg.gemini) return "gemini";
  if (cfg.openai) return "openai";
  if (cfg.huggingface) return "huggingface";
  if (cfg.gemini) return "gemini";
  return null;
}

async function callOpenAI(system: string, user: string): Promise<string | null> {
  const key = process.env.OPENAI_API_KEY || "";
  const r = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${key}`,
    },
    body: JSON.stringify({
      model: process.env.OPENAI_MODEL || "gpt-4o-mini",
      temperature: 0.3,
      max_tokens: 800,
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
    }),
  });
  if (!r.ok) throw new Error(`openai_${r.status}`);
  const data = (await r.json()) as { choices?: Array<{ message?: { content?: string } }> };
  return data.choices?.[0]?.message?.content?.trim() || null;
}

async function callHuggingFace(system: string, user: string): Promise<string | null> {
  const key = process.env.HF_TOKEN || process.env.HUGGINGFACE_API_KEY || "";
  const model = process.env.HF_MODEL || "Qwen/Qwen2.5-7B-Instruct";
  const r = await fetch("https://router.huggingface.co/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${key}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.3,
      max_tokens: 800,
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
    }),
  });
  if (!r.ok) throw new Error(`huggingface_${r.status}`);
  const data = (await r.json()) as { choices?: Array<{ message?: { content?: string } }> };
  return data.choices?.[0]?.message?.content?.trim() || null;
}

async function callGemini(system: string, user: string): Promise<string | null> {
  const key = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || "";
  const model = process.env.GEMINI_MODEL || "gemini-2.0-flash";
  const r = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: "user", parts: [{ text: user }] }],
        generationConfig: { temperature: 0.3, maxOutputTokens: 800 },
      }),
    }
  );
  if (!r.ok) throw new Error(`gemini_${r.status}`);
  const data = (await r.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  return data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("").trim() || null;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method === "GET") {
    const providers = configuredProviders();
    res.status(200).json({
      ok: true,
      providers,
      active: pickProvider(),
      models: {
        openai: process.env.OPENAI_MODEL || "gpt-4o-mini",
        huggingface: process.env.HF_MODEL || "Qwen/Qwen2.5-7B-Instruct",
        gemini: process.env.GEMINI_MODEL || "gemini-2.0-flash",
      },
    });
    return;
  }

  if (req.method !== "POST") {
    res.status(405).json({ ok: false, error: "method_not_allowed" });
    return;
  }
  // كل استدعاء يستهلك رصيد مزوّد الذكاء الاصطناعي على حساب المشروع
  if (!rateLimit(req, res, 20)) return;
  if (!requireApiToken(req, res)) return;

  const body = (req.body ?? {}) as Body;
  const question = String(body.question ?? "").slice(0, 2000);
  const localAnswer = String(body.answer ?? "").slice(0, 6000);
  const facts = Array.isArray(body.facts) ? body.facts.slice(0, 50).map((f) => String(f).slice(0, 500)) : [];
  const mode = body.mode === "polish" ? "polish" : "generate";

  if (!question) {
    res.status(400).json({ ok: false, error: "missing_question" });
    return;
  }

  const provider = pickProvider();
  if (!provider) {
    res.status(200).json({ ok: false, error: "no_provider_key" });
    return;
  }

  const system = mode === "polish" ? SYSTEM_POLISH : SYSTEM_GENERATE;
  const userPrompt =
    mode === "polish"
      ? `سؤال المستخدم: ${question}

الإجابة المحسوبة:
${localAnswer}

الحقائق:
${facts.map((f, i) => `${i + 1}. ${f}`).join("\n")}

أعد صياغة الإجابة بنفس الأرقام.`
      : `سؤال المستخدم: ${question}

تحليل النظام (حقائق ملزمة):
${localAnswer}

تفاصيل إضافية:
${facts.map((f, i) => `${i + 1}. ${f}`).join("\n") || "لا تفاصيل إضافية."}

ولّد الرد النهائي بالعربية اعتماداً على هذه الحقائق فقط.`;

  const cfg = configuredProviders();
  const order: ProviderId[] = [provider];
  for (const p of ["openai", "huggingface", "gemini"] as const) {
    if (cfg[p] && !order.includes(p)) order.push(p);
  }

  let lastError = "empty";
  for (const current of order) {
    try {
      const text =
        current === "openai"
          ? await callOpenAI(system, userPrompt)
          : current === "huggingface"
            ? await callHuggingFace(system, userPrompt)
            : await callGemini(system, userPrompt);
      if (text) {
        res.status(200).json({ ok: true, text, provider: current });
        return;
      }
      lastError = "empty";
    } catch (e) {
      lastError = e instanceof Error ? e.message : "unknown";
    }
  }

  res.status(200).json({ ok: false, provider, error: lastError });
}
